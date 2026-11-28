"""kb/sources.py — 知識庫的資料來源（F37）。

兩個來源，產生同樣格式的文件 dict：
  1. 爬蟲的 intel.db（唯讀，file:…?mode=ro）：保發中心法規、金管會新聞稿／裁罰／草案、新聞 RSS、條款條文。
  2. 網站的 real-data.js：既有的新聞與法規（含 10 月以來 RSS 已經沒有的舊新聞），帶網站編號 N…／G…。
同一份文件兩邊都有時（原文網址相同），用 intel.db 的內容、real-data.js 的網站編號，不重複收。
文件 dict：key、kind（news／reg／notice／clause）、source、site_id、title、date、url、company、line、
          content_hash（來源內容的雜湊）、text（已知的文字）、needs_fetch（新聞要抓全文）、articles（條款）。
"""
import hashlib
import json
import re
import sqlite3
from pathlib import Path

from .extract import extract, html_to_text

REG_SOURCES = ("tii_law_rss", "fsc_press", "fsc_penalty", "fsc_draft")
NEWS_SOURCES = ("news_rss",)
SOURCE_NAME = {"tii_law_rss": "保發中心法規", "fsc_press": "金管會新聞稿", "fsc_penalty": "金管會裁罰", "fsc_draft": "金管會法規草案預告", "news_rss": "新聞"}


def sha(*parts):
    return hashlib.sha256("\x1f".join(str(p or "") for p in parts).encode("utf-8")).hexdigest()


def norm_url(u):
    return re.sub(r"[#].*$", "", (u or "").strip()).rstrip("/")


def norm_name(s):
    return re.sub(r"[\s（）()　]", "", s or "")


# ---------- 網站的 real-data.js ----------
def load_site(path):
    t = Path(path).read_text(encoding="utf-8")
    i, j = t.index("{"), t.rindex("}")
    return json.loads(t[i:j + 1])


def site_index(site):
    by_url = {}
    for kind, items in (("news", site.get("news", [])), ("reg", site.get("regs", []))):
        for x in items:
            if x.get("url"):
                by_url.setdefault(norm_url(x["url"]), x["id"])
    products = {norm_name(p["name"]): p for p in site.get("products", [])}
    companies = {p["co"] for p in site.get("products", [])}
    # 公司名稱 → 代碼（爬蟲的條款用中文名稱，網站用代碼）：宣告利率表的名稱＋常見的五家
    co_code = {d["name"]: d["co"] for d in (site.get("rates") or {}).get("dist", []) if d.get("name")}
    co_code.update({"法商法國巴黎人壽": "cardif", "國泰人壽": "cathay", "富邦人壽": "fubon", "台灣人壽": "taiwanlife", "凱基人壽": "kgi"})
    categories = sorted({n.get("cat") for n in site.get("news", []) if n.get("cat")} | {"法規監理"})
    return {"by_url": by_url, "products": products, "companies": companies, "categories": categories, "co_code": co_code}


def _flat(v):
    if isinstance(v, str):
        return [v]
    if isinstance(v, dict):
        return [x for k in ("text",) for x in _flat(v.get(k))]
    if isinstance(v, list):
        return [y for x in v for y in _flat(x)]
    return []


def site_docs(site):
    out = []
    for n in site.get("news", []):
        kind = "news" if n.get("src") == "新聞" else "reg" if "金管會" in (n.get("src") or "") else "notice"
        parts = [n.get("t"), n.get("gist")] + _flat(n.get("sum")) + _flat(n.get("why")) + _flat(n.get("impact"))
        text = "\n".join(p for p in parts if p and not p.startswith("來源："))
        out.append({"key": "site:" + n["id"], "kind": kind, "source": n.get("src"), "site_id": n["id"], "title": n.get("t"), "date": n.get("d"),
                    "url": n.get("url"), "company": (n.get("co") or [None])[0], "line": (n.get("lines") or [None])[0],
                    "content_hash": sha(text, n.get("url")), "text": text, "text_source": "summary", "needs_fetch": kind == "news" and bool(n.get("url"))})
    for g in site.get("regs", []):
        parts = [g.get("t"), g.get("gist"), g.get("analysis"), g.get("design")] + _flat(g.get("why"))
        text = "\n".join(p for p in parts if isinstance(p, str) and p)
        out.append({"key": "site:" + g["id"], "kind": "reg", "source": g.get("src"), "site_id": g["id"], "title": g.get("t"), "date": g.get("d"),
                    "url": g.get("url"), "company": None, "line": (g.get("lines") or [None])[0],
                    "content_hash": sha(text, g.get("url")), "text": text, "text_source": "summary", "needs_fetch": False})
    return out


# ---------- 爬蟲的 intel.db ----------
def open_crawler(path):
    return sqlite3.connect("file:%s?mode=ro" % Path(path).as_posix(), uri=True)


def _latest_raw(db, sources):
    q = """SELECT r.id, r.source_id, r.item_key, r.url, r.doc_type, r.raw_path, r.meta, r.content_hash, r.fetched_at
           FROM raw_docs r JOIN (SELECT source_id, item_key, MAX(version) v FROM raw_docs WHERE source_id IN (%s) GROUP BY 1, 2) m
             ON m.source_id = r.source_id AND m.item_key = r.item_key AND m.v = r.version""" % ",".join("?" * len(sources))
    return db.execute(q, sources).fetchall()


def _labels(db):
    try:
        return {r[0]: {"title": r[1], "published_at": r[2], "hidden": r[3], "impact": r[4]}
                for r in db.execute("SELECT raw_doc_id, title, published_at, hidden, impact FROM doc_labels")}
    except sqlite3.OperationalError:
        return {}


def _leads(db):
    try:
        return {(r[0], r[1]): r[2] for r in db.execute("SELECT source_id, item_key, lead_text FROM news_leads")}
    except sqlite3.OperationalError:
        return {}


CHARSET = re.compile(rb"""charset\s*=\s*["']?([A-Za-z0-9_-]+)""", re.I)
CODEC = {"big5": "cp950", "big5-hkscs": "big5hkscs", "gb2312": "gbk"}   # 台灣舊網站常見 Big5；cp950 相容性比較好


def decode_html(raw):
    """原始 HTML 位元組 → 文字：依網頁宣告的 charset（例如保發中心是 Big5），沒宣告就用 UTF-8。"""
    m = CHARSET.search(raw[:4096])
    enc = m.group(1).decode("ascii").lower() if m else "utf-8"
    try:
        return raw.decode(CODEC.get(enc, enc), errors="replace")
    except LookupError:
        return raw.decode("utf-8", errors="replace")


def _raw_text(base, row):
    p = base / row["raw_path"]
    if not p.exists():
        return ""
    if row["doc_type"] == "html":
        t, _ = extract(decode_html(p.read_bytes()), row["url"])
        return t
    if row["doc_type"] in ("rss_item", "list_row"):
        try:
            j = json.loads(p.read_text(encoding="utf-8"))
        except ValueError:
            return ""
        return html_to_text(j.get("description") or "") if isinstance(j, dict) else ""
    return ""


def crawler_docs(path, idx):
    """法規、金管會、新聞。跳過解析層標成隱藏的（非保險業、公關稿）與爬蟲標成不相關的。"""
    db = open_crawler(path)
    db.row_factory = sqlite3.Row
    base = Path(path).parent
    labels, leads = _labels(db), _leads(db)
    out = []
    for r in _latest_raw(db, REG_SOURCES + NEWS_SOURCES):
        if r["doc_type"] == "list_row":   # 金管會新聞稿只有列表、沒有抓內文的（範圍外）
            continue
        meta = json.loads(r["meta"] or "{}")
        lab = labels.get(r["id"], {})
        if lab.get("hidden") or str(meta.get("in_scope")) == "False" or str(meta.get("is_insurance")) == "False":
            continue
        kind = "news" if r["source_id"] in NEWS_SOURCES else "reg"
        title = lab.get("title") or meta.get("title") or meta.get("detail_title")
        date = (lab.get("published_at") or meta.get("published_at") or "")[:10] or None
        if kind == "news":
            text, ts = "\n".join(x for x in (title, leads.get((r["source_id"], r["item_key"]))) if x), "lead"
        else:
            text, ts = _raw_text(base, r), "fulltext"
            if not text:
                text, ts = title or "", "summary"
        out.append({"key": "crawler:%s:%s" % (r["source_id"], r["item_key"]), "kind": kind, "source": meta.get("source_name") or SOURCE_NAME.get(r["source_id"], r["source_id"]),
                    "site_id": idx["by_url"].get(norm_url(r["url"])), "title": title, "date": date, "url": r["url"], "company": None, "line": None,
                    "content_hash": sha(r["content_hash"], text), "text": text, "text_source": ts, "needs_fetch": kind == "news"})
    db.close()
    return out


def clause_docs(path, idx):
    """每個商品的最新條款（product_terms 指到的版本），條文來自 clause_articles。"""
    db = open_crawler(path)
    db.row_factory = sqlite3.Row
    out = []
    try:
        rows = db.execute("""SELECT t.company, t.name, t.line, t.currency, t.clause_raw_doc_id, t.clause_url, r.content_hash
                             FROM product_terms t JOIN raw_docs r ON r.id = t.clause_raw_doc_id WHERE t.clause_raw_doc_id IS NOT NULL""").fetchall()
    except sqlite3.OperationalError:
        rows = []
    for t in rows:
        arts = [dict(a) for a in db.execute("""SELECT kind, article_no, title, text, page_start FROM clause_articles WHERE raw_doc_id = ? ORDER BY seq""", (t["clause_raw_doc_id"],))]
        if not arts:
            continue
        p = idx["products"].get(norm_name(t["name"]))
        out.append({"key": "clause:%s" % t["clause_raw_doc_id"], "kind": "clause", "source": "%s 條款" % t["company"], "site_id": p["id"] if p else None,
                    "title": t["name"], "product": t["name"], "company": p["co"] if p else idx.get("co_code", {}).get(t["company"], t["company"]), "company_name": t["company"],
                    "line": p.get("line") if p else None, "date": None, "url": t["clause_url"], "content_hash": t["content_hash"],
                    "articles": arts, "text_source": "clause", "needs_fetch": False})
    db.close()
    return out


def all_docs(crawler_path, site, only=None):
    """→ (文件清單, 對照表, 說明)。intel.db 不存在時只用 real-data.js。"""
    idx = site_index(site)
    notes = []
    docs = []
    if crawler_path and Path(crawler_path).exists():
        docs += crawler_docs(crawler_path, idx) + clause_docs(crawler_path, idx)
    else:
        notes.append("找不到爬蟲資料庫 %s，只用網站的 real-data.js" % crawler_path)
    covered = {d["site_id"] for d in docs if d.get("site_id")}
    docs += [d for d in site_docs(site) if d["site_id"] not in covered]
    if only:
        docs = [d for d in docs if d["kind"] in only]
    return docs, idx, notes
