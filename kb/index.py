"""kb/index.py — 知識庫檔案 kb.db 的資料表、寫入與混合檢索（F40、F41）。

索引兩種：
  1. SQLite FTS5 trigram 關鍵字索引（中文不用斷詞；少於 3 個字的詞 FTS5 找不到，改用 LIKE）。
  2. 向量：本機 Ollama 的 EMBED_MODEL 產生，float32 存 BLOB，查詢時逐筆算 cosine（規模小，不用向量資料庫）。
合併用 RRF：score = Σ 1 / (k + 名次)，k = 60。
Node 端（api/_kb/search.js）照同樣的表與演算法讀，兩邊的結果要一致。
"""
import array
import json
import math
import re
import sqlite3
from datetime import datetime, timezone

PIPELINE = "kb-v2"   # 管線版本：切段、知識卡規則改了就加 1，下次建置全部重做（v2 2026-11-28：條款的公司一律存代碼）
RRF_K = 60           # 工程預設
TOP_EACH = 50        # 關鍵字、向量各取前 50（工程預設）
PER_DOC = 2          # 同一份文件最多回幾段（2026-11-28 真資料：條款附表很長，會把前幾名都占走；工程預設）
PER_COMPANY_MIN = 2  # 沒指定公司時，同一家公司最多 max(2, ⌈k/3⌉) 段，讓「各家」都排得上（工程預設）

SCHEMA = """
CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT);
-- 每份文件一筆：key 是來源編號（例如 site:N500、crawler:news_rss:xxx、clause:123）
CREATE TABLE IF NOT EXISTS docs (
  key TEXT PRIMARY KEY, kind TEXT NOT NULL, source TEXT, site_id TEXT, title TEXT, date TEXT, url TEXT,
  company TEXT, line TEXT, content_hash TEXT NOT NULL, pipeline TEXT NOT NULL,
  text_source TEXT,            -- fulltext | lead | summary | clause
  fetch_status TEXT, fetch_error TEXT, text_len INTEGER, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS cards (doc_key TEXT PRIMARY KEY, json TEXT NOT NULL, model TEXT, dropped TEXT, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS chunks (
  id INTEGER PRIMARY KEY, doc_key TEXT NOT NULL, ord INTEGER NOT NULL, path TEXT NOT NULL, text TEXT NOT NULL,
  kind TEXT, site_id TEXT, url TEXT, date TEXT, page INTEGER, company TEXT, line TEXT, is_card INTEGER DEFAULT 0
);
CREATE INDEX IF NOT EXISTS ix_chunks_doc ON chunks (doc_key);
CREATE VIRTUAL TABLE IF NOT EXISTS chunks_fts USING fts5(path, text, content='chunks', content_rowid='id', tokenize='trigram');
CREATE TABLE IF NOT EXISTS vectors (chunk_id INTEGER PRIMARY KEY, model TEXT NOT NULL, dim INTEGER NOT NULL, vec BLOB NOT NULL);
"""


def now():
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def connect(path):
    path.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(str(path))
    db.row_factory = sqlite3.Row
    db.executescript(SCHEMA)
    return db


def doc_state(db, key):
    r = db.execute("SELECT content_hash, pipeline FROM docs WHERE key=?", (key,)).fetchone()
    return (r["content_hash"], r["pipeline"]) if r else None


def replace_doc(db, doc, chunks, card=None, dropped=None, model=None):
    """寫入一份文件：先刪掉舊的段落與向量，再寫新的。"""
    key = doc["key"]
    old = [r[0] for r in db.execute("SELECT id FROM chunks WHERE doc_key=?", (key,))]
    for cid in old:
        row = db.execute("SELECT path, text FROM chunks WHERE id=?", (cid,)).fetchone()
        db.execute("INSERT INTO chunks_fts(chunks_fts, rowid, path, text) VALUES('delete', ?, ?, ?)", (cid, row["path"], row["text"]))
        db.execute("DELETE FROM vectors WHERE chunk_id=?", (cid,))
    db.execute("DELETE FROM chunks WHERE doc_key=?", (key,))
    db.execute("""INSERT OR REPLACE INTO docs (key, kind, source, site_id, title, date, url, company, line, content_hash, pipeline,
                  text_source, fetch_status, fetch_error, text_len, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
               (key, doc["kind"], doc.get("source"), doc.get("site_id"), doc.get("title"), doc.get("date"), doc.get("url"),
                doc.get("company"), doc.get("line"), doc["content_hash"], PIPELINE, doc.get("text_source"),
                doc.get("fetch_status"), doc.get("fetch_error"), doc.get("text_len"), now()))
    if card is not None:
        db.execute("INSERT OR REPLACE INTO cards (doc_key, json, model, dropped, created_at) VALUES (?,?,?,?,?)",
                   (key, json.dumps(card, ensure_ascii=False), model, json.dumps(dropped or [], ensure_ascii=False), now()))
    for c in chunks:
        cur = db.execute("""INSERT INTO chunks (doc_key, ord, path, text, kind, site_id, url, date, page, company, line, is_card)
                            VALUES (?,?,?,?,?,?,?,?,?,?,?,?)""",
                         (key, c["ord"], c["path"], c["text"], doc["kind"], doc.get("site_id"), doc.get("url"), doc.get("date"),
                          c.get("page"), doc.get("company"), doc.get("line"), 1 if c.get("is_card") else 0))
        db.execute("INSERT INTO chunks_fts(rowid, path, text) VALUES (?, ?, ?)", (cur.lastrowid, c["path"], c["text"]))


def put_vector(db, chunk_id, model, vec):
    a = array.array("f", vec)
    db.execute("INSERT OR REPLACE INTO vectors (chunk_id, model, dim, vec) VALUES (?,?,?,?)", (chunk_id, model, len(a), a.tobytes()))


def chunks_without_vector(db, model):
    return db.execute("""SELECT c.id, c.path, c.text FROM chunks c LEFT JOIN vectors v ON v.chunk_id=c.id AND v.model=?
                         WHERE v.chunk_id IS NULL ORDER BY c.id""", (model,)).fetchall()


# ---------- 檢索 ----------
def terms(q):
    """查詢字串 → 詞（空白、標點分開）。"""
    return [t for t in re.split(r"[\s,，。、；;：:？?！!「」『』（）()\"']+", q or "") if t]


def _filters(f):
    where, args = [], []
    for col in ("kind", "company", "line"):
        if f.get(col):
            where.append("c.%s = ?" % col)
            args.append(f[col])
    if f.get("since"):
        where.append("c.date >= ?")
        args.append(f["since"])
    return where, args


def keyword(db, q, limit=TOP_EACH, **f):
    """關鍵字檢索 → [chunk_id]（依 bm25）。≥3 字的詞用 FTS5，1–2 字的詞用 LIKE 再過濾。"""
    ts = terms(q)
    if not ts:
        return []
    long_, short = [t for t in ts if len(t) >= 3], [t for t in ts if len(t) < 3]
    where, args = _filters(f)
    if long_:
        match = " OR ".join('"%s"' % t.replace('"', '""') for t in long_)
        sql = "SELECT c.id FROM chunks_fts JOIN chunks c ON c.id = chunks_fts.rowid WHERE chunks_fts MATCH ?"
        sql_args = [match]
        for t in short:
            sql += " AND (c.text LIKE ? OR c.path LIKE ?)"
            sql_args += ["%" + t + "%"] * 2
        sql += "".join(" AND " + w for w in where) + " ORDER BY bm25(chunks_fts, 2.0, 1.0) LIMIT ?"
        return [r[0] for r in db.execute(sql, sql_args + args + [limit])]
    # 全部都是短詞：LIKE，命中越多詞越前面
    score = " + ".join("((c.text LIKE ?) + (c.path LIKE ?))" for _ in short)
    sql = "SELECT c.id, (%s) AS s FROM chunks c WHERE (%s) > 0" % (score, score)
    sql_args = []
    for t in short:
        sql_args += ["%" + t + "%"] * 2
    sql_args = sql_args + sql_args
    sql += "".join(" AND " + w for w in where) + " ORDER BY s DESC, c.id LIMIT ?"
    return [r[0] for r in db.execute(sql, sql_args + args + [limit])]


def cosine(a, b):
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a)) or 1.0
    nb = math.sqrt(sum(y * y for y in b)) or 1.0
    return dot / (na * nb)


def vector(db, qvec, model, limit=TOP_EACH, **f):
    """向量檢索 → [chunk_id]（依 cosine）。"""
    where, args = _filters(f)
    sql = "SELECT v.chunk_id, v.vec FROM vectors v JOIN chunks c ON c.id=v.chunk_id WHERE v.model=?" + "".join(" AND " + w for w in where)
    scored = []
    for r in db.execute(sql, [model] + args):
        a = array.array("f")
        a.frombytes(r["vec"])
        scored.append((cosine(qvec, a), r["chunk_id"]))
    scored.sort(key=lambda x: (-x[0], x[1]))
    return [cid for _, cid in scored[:limit]]


def rrf(*rankings, k=RRF_K):
    """多組排名 → [(id, score)]，score = Σ 1/(k + 名次)，名次從 1 開始；同分依 id 排序。"""
    score = {}
    for ranking in rankings:
        for i, cid in enumerate(ranking):
            score[cid] = score.get(cid, 0.0) + 1.0 / (k + i + 1)
    return sorted(score.items(), key=lambda x: (-x[1], x[0]))


def search(db, q, k=8, embed=None, model=None, **f):
    """混合檢索。embed(q) → 向量；沒有（Ollama 沒開）時只用關鍵字，回應標 mode。"""
    kw = keyword(db, q, **f)
    mode, vec = "keyword", []
    if embed is not None:
        try:
            qv = embed(q)
            if qv:
                vec = vector(db, qv, model, **f)
                mode = "hybrid"
        except Exception as e:  # 向量服務不能用 → 只用關鍵字
            mode = "keyword"
    out = []
    per_doc, per_co = {}, {}
    co_cap = None if f.get("company") else max(PER_COMPANY_MIN, -(-k // 3))   # 沒指定公司時，同一家公司最多 ⌈k/3⌉ 段
    for cid, s in rrf(kw, vec):
        if len(out) >= k:
            break
        r = db.execute("SELECT * FROM chunks WHERE id=?", (cid,)).fetchone()
        if per_doc.get(r["doc_key"], 0) >= PER_DOC:
            continue
        if co_cap and r["company"] and per_co.get(r["company"], 0) >= co_cap:
            continue
        per_doc[r["doc_key"]] = per_doc.get(r["doc_key"], 0) + 1
        if r["company"]:
            per_co[r["company"]] = per_co.get(r["company"], 0) + 1
        out.append({"id": cid, "doc": r["doc_key"], "path": r["path"], "text": r["text"], "site_id": r["site_id"], "url": r["url"],
                    "date": r["date"], "page": r["page"], "kind": r["kind"], "score": round(s, 6)})
    return {"mode": mode, "results": out}


def stats(db):
    rows = db.execute("""SELECT kind, source, COUNT(*) n, SUM(text_source='fulltext') n_full, SUM(fetch_status='failed') n_failed
                         FROM docs GROUP BY kind, source ORDER BY kind, source""").fetchall()
    chunks = dict(db.execute("SELECT d.source, COUNT(*) FROM chunks c JOIN docs d ON d.key=c.doc_key GROUP BY d.source").fetchall())
    return rows, chunks
