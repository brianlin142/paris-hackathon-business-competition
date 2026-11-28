"""kb/build.py — 知識庫建置指令（F37）：python3 -m kb.build [選項]

  （沒有選項）     增量建置：只處理新的或內容變了的文件（來源內容雜湊＋管線版本），可以重跑
  --stats          列出各來源的文件數、段落數、全文比例、失敗原因（不建置）
  --only K[,K]     只處理某幾類：news、reg、notice、clause
  --limit N        最多處理 N 份（試跑用）
  --no-fetch       不抓新聞全文（用標題＋導言／摘要）
  --no-cards       不做知識卡（不呼叫模型）
  --no-embed       不產生向量
  --site PATH      網站資料檔（預設 real-data.js）

知識卡經過本機網站的模型出口：要先開著 npm run dev。沒開時自動跳過知識卡，下次建置再補。
向量要本機 Ollama 與 EMBED_MODEL；沒開時跳過，檢索只用關鍵字。
"""
import argparse
import json
import sys
import time
import urllib.error
import urllib.request
from collections import Counter
from urllib.parse import urlsplit

from . import cards, chunk, config, index
from .extract import extract
from .fetch import Fetcher
from .sources import all_docs, load_site

CARD_KINDS = ("news", "reg")
CARD_PAUSE = 2.0      # 兩張知識卡之間等幾秒（免費層的每分鐘次數；工程預設）
EMBED_BATCH = 16


def say(*a):
    print(*a, flush=True)


def site_ai_ok(url):
    try:
        with urllib.request.urlopen(url, timeout=3) as r:
            return json.loads(r.read()).get("ok") is True
    except Exception:
        return False


def ollama_embedder(host, model):
    def embed_many(texts):
        body = json.dumps({"model": model, "input": texts}).encode()
        req = urllib.request.Request(host + "/api/embed", data=body, headers={"content-type": "application/json"})
        with urllib.request.urlopen(req, timeout=120) as r:
            return json.loads(r.read())["embeddings"]
    return embed_many


def ollama_ok(host, model):
    try:
        with urllib.request.urlopen(host + "/api/tags", timeout=2) as r:
            names = [m.get("name", "") for m in json.loads(r.read()).get("models", [])]
        return any(n == model or n.startswith(model + ":") for n in names), names
    except Exception:
        return False, None


def full_text(doc, fetcher):
    """新聞抓全文：成功 → (全文, "fulltext", None)；失敗 → (原本的文字, 原本的來源, 原因)。"""
    html, why = fetcher.get(doc.get("url"))
    if html:
        t, how = extract(html, doc.get("url"))
        if t:
            return (doc.get("title") or "") + "\n\n" + t, "fulltext", None
        why = "extract_failed"
    return doc.get("text") or doc.get("title") or "", doc.get("text_source"), why


def build(args, ask=None, fetcher=None, embed_many=None, out=say):
    """建置；測試時傳入假的 ask（模型）、fetcher、embed_many。回傳統計 dict。"""
    db = index.connect(config.kb_db())
    site = load_site(args.site)
    docs, idx, notes = all_docs(args.crawler, site, only=set(args.only.split(",")) if args.only else None)
    for n in notes:
        out("注意：" + n)
    allowed = {"companies": idx["companies"], "categories": idx["categories"]}
    fetcher = fetcher or Fetcher(config.data_dir() / "cache")
    if ask is None and not args.no_cards:
        url = config.site_api()
        if site_ai_ok(url):
            code = config.get("ACCESS_CODE")
            ask = lambda p: cards.ask_site(p, url, code)
        else:
            out("注意：%s 沒有回應（先 npm run dev），這次不做知識卡，下次建置再補" % url)
    st = Counter()
    todo = [d for d in docs if index.doc_state(db, d["key"]) != (d["content_hash"], index.PIPELINE)]
    st["skipped"] = len(docs) - len(todo)
    if args.limit:
        todo = todo[: args.limit]
    out("文件 %d 份：要處理 %d、沒變 %d" % (len(docs), len(todo), st["skipped"]))
    for i, d in enumerate(todo, 1):
        is_new = index.doc_state(db, d["key"]) is None
        if d["kind"] == "clause":
            chunks = chunk.clause_chunks(d, d["articles"])
            d["text_len"] = sum(len(a.get("text") or "") for a in d["articles"])
        else:
            text, ts = d.get("text") or "", d.get("text_source")
            if d.get("needs_fetch") and not args.no_fetch:
                text, ts, why = full_text(d, fetcher)
                d["fetch_status"], d["fetch_error"] = ("ok", None) if why is None else ("failed", why)
                st["fetch_ok" if why is None else "fetch_failed"] += 1
            d["text_source"], d["text_len"] = ts, len(text)
            d["_text"] = text
            chunks = chunk.doc_chunks(d, text)
        card = dropped = model = None
        if ask and d["kind"] in CARD_KINDS and d.get("_text"):
            try:
                card, dropped, model = cards.make_card(d, d["_text"], allowed, ask)
                chunks.append(dict(chunk.card_chunk(d, card, len(chunks)), is_card=True))
                st["cards"] += 1
                if CARD_PAUSE and not getattr(args, "fast", False):
                    time.sleep(CARD_PAUSE)
            except Exception as e:
                st["card_failed"] += 1
                out("  知識卡失敗（%s）：%s" % (d["key"], str(e)[:80]))
        index.replace_doc(db, d, chunks, card=card, dropped=dropped, model=model)
        db.commit()
        st["new" if is_new else "updated"] += 1
        if i % 10 == 0 or i == len(todo):
            out("  %d／%d" % (i, len(todo)))
    # 補知識卡：之前因為網站沒開而沒做的
    if ask and not args.limit:
        missing = db.execute("SELECT d.* FROM docs d LEFT JOIN cards c ON c.doc_key = d.key WHERE c.doc_key IS NULL AND d.kind IN ('news','reg')").fetchall()
        for r in missing:
            text = "\n".join(x["text"] for x in db.execute("SELECT text FROM chunks WHERE doc_key=? AND is_card=0 ORDER BY ord", (r["key"],)))
            d = dict(r)
            try:
                card, dropped, model = cards.make_card(d, text, allowed, ask)
            except Exception:
                st["card_failed"] += 1
                continue
            n = db.execute("SELECT COUNT(*) FROM chunks WHERE doc_key=?", (r["key"],)).fetchone()[0]
            c = dict(chunk.card_chunk(d, card, n), is_card=True)
            cur = db.execute("INSERT INTO chunks (doc_key, ord, path, text, kind, site_id, url, date, page, company, line, is_card) VALUES (?,?,?,?,?,?,?,?,?,?,?,1)",
                             (r["key"], c["ord"], c["path"], c["text"], r["kind"], r["site_id"], r["url"], r["date"], None, r["company"], r["line"]))
            db.execute("INSERT INTO chunks_fts(rowid, path, text) VALUES (?, ?, ?)", (cur.lastrowid, c["path"], c["text"]))
            db.execute("INSERT OR REPLACE INTO cards (doc_key, json, model, dropped, created_at) VALUES (?,?,?,?,?)",
                       (r["key"], json.dumps(card, ensure_ascii=False), model, json.dumps(dropped, ensure_ascii=False), index.now()))
            db.commit()
            st["cards"] += 1
            if CARD_PAUSE and not getattr(args, "fast", False):
                time.sleep(CARD_PAUSE)
    # 向量
    if not args.no_embed:
        model = config.embed_model()
        if embed_many is None:
            ok, names = ollama_ok(config.ollama_host(), model)
            if ok:
                embed_many = ollama_embedder(config.ollama_host(), model)
            else:
                out("注意：本機 Ollama %s（%s），這次不產生向量，檢索只用關鍵字" % ("沒開或沒安裝" if names is None else "沒有 " + model, config.ollama_host()))
        if embed_many:
            rows = index.chunks_without_vector(db, model)
            for k in range(0, len(rows), EMBED_BATCH):
                batch = rows[k:k + EMBED_BATCH]
                vecs = embed_many([r["path"] + "\n" + r["text"] for r in batch])
                for r, v in zip(batch, vecs):
                    index.put_vector(db, r["id"], model, v)
                db.commit()
                st["vectors"] += len(batch)
    db.execute("INSERT OR REPLACE INTO meta (k, v) VALUES ('built_at', ?)", (index.now(),))
    db.commit()
    db.close()
    out("完成：新增 %d、更新 %d、沒變 %d；新聞全文 成功 %d／失敗 %d；知識卡 %d（失敗 %d）；向量 %d" % (
        st["new"], st["updated"], st["skipped"], st["fetch_ok"], st["fetch_failed"], st["cards"], st["card_failed"], st["vectors"]))
    return dict(st)


def print_stats(out=say):
    p = config.kb_db()
    if not p.exists():
        out("還沒有知識庫：%s（先執行 python3 -m kb.build）" % p)
        return 1
    db = index.connect(p)
    rows, chunks = index.stats(db)
    out("知識庫：%s" % p)
    out("%-8s %-22s %6s %6s %8s %6s" % ("類別", "來源", "文件", "段落", "全文", "失敗"))
    for r in rows:
        out("%-8s %-22s %6d %6d %8s %6d" % (r["kind"], (r["source"] or "")[:22], r["n"], chunks.get(r["source"], 0), "%d" % (r["n_full"] or 0), r["n_failed"] or 0))
    news = db.execute("SELECT COUNT(*) n, SUM(text_source='fulltext') f FROM docs WHERE kind='news'").fetchone()
    if news["n"]:
        out("新聞全文比例：%d／%d（%.0f%%；目標 80%%，工程預設）" % (news["f"] or 0, news["n"], 100.0 * (news["f"] or 0) / news["n"]))
    fails = db.execute("SELECT url, fetch_error FROM docs WHERE fetch_status='failed'").fetchall()
    if fails:
        c = Counter((urlsplit(r["url"] or "").netloc, r["fetch_error"]) for r in fails)
        out("抓不到全文（網域、原因、份數）：")
        for (host, why), n in c.most_common():
            out("  %-30s %-20s %d" % (host, why, n))
    n_cards = db.execute("SELECT COUNT(*) FROM cards").fetchone()[0]
    n_vec = db.execute("SELECT COUNT(*) FROM vectors").fetchone()[0]
    n_chunks = db.execute("SELECT COUNT(*) FROM chunks").fetchone()[0]
    out("知識卡 %d 張；段落 %d；向量 %d" % (n_cards, n_chunks, n_vec))
    built = db.execute("SELECT v FROM meta WHERE k='built_at'").fetchone()
    out("最後建置：%s" % (built[0] if built else "—"))
    db.close()
    return 0


def parser():
    ap = argparse.ArgumentParser(prog="python3 -m kb.build", description="建置知識庫（F37）")
    ap.add_argument("--stats", action="store_true")
    ap.add_argument("--only")
    ap.add_argument("--limit", type=int)
    ap.add_argument("--no-fetch", action="store_true")
    ap.add_argument("--no-cards", action="store_true")
    ap.add_argument("--no-embed", action="store_true")
    ap.add_argument("--fast", action="store_true", help=argparse.SUPPRESS)
    ap.add_argument("--site", default=str(config.ROOT / "real-data.js"))
    ap.add_argument("--crawler", default=None, help=argparse.SUPPRESS)
    return ap


def main(argv=None):
    args = parser().parse_args(argv)
    if args.stats:
        return print_stats()
    args.crawler = args.crawler or str(config.crawler_db())
    build(args)
    return 0


if __name__ == "__main__":
    sys.exit(main())
