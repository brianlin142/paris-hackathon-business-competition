"""KB01 增量建置、KB04 混合檢索（用測試時產生的小型假 intel.db 與假的 real-data.js；不需要網路、模型、Ollama）。
執行：python3 -m unittest discover -s kb/tests -t .
"""
import json
import os
import sqlite3
import tempfile
import unittest
from argparse import Namespace
from pathlib import Path

from kb import build, index

CRAWLER_SCHEMA = """
CREATE TABLE raw_docs (id INTEGER PRIMARY KEY, source_id TEXT, item_key TEXT, version INTEGER, content_hash TEXT, raw_path TEXT,
  fetched_at TEXT, url TEXT, doc_type TEXT, meta TEXT);
CREATE TABLE doc_labels (raw_doc_id INTEGER PRIMARY KEY, source_id TEXT, item_key TEXT, title TEXT, published_at TEXT, categories TEXT,
  impact TEXT, reasons TEXT, hidden INTEGER, classifier TEXT, labeled_at TEXT);
CREATE TABLE news_leads (source_id TEXT, item_key TEXT, raw_doc_id INTEGER, lead_text TEXT, created_at TEXT, expires_at TEXT);
CREATE TABLE product_terms (company TEXT, name TEXT, line TEXT, currency TEXT, status TEXT, clause_raw_doc_id INTEGER, clause_url TEXT, updated_at TEXT);
CREATE TABLE clause_articles (raw_doc_id INTEGER, seq INTEGER, kind TEXT, article_no INTEGER, title TEXT, text TEXT, page_start INTEGER, page_end INTEGER, text_hash TEXT);
"""

SITE = {"meta": {}, "products": [
    {"id": "P101", "co": "fubon", "name": "富邦美利富美元利率變動型終身壽險", "line": "usd"},
    {"id": "P202", "co": "cathay", "name": "國泰鑫利美元利率變動型終身壽險", "line": "usd"}],
    "news": [
        {"id": "N500", "d": "2026-10-19", "t": "壽險業調升宣告利率", "src": "新聞", "url": "https://news.example.com/old-1", "sum": ["多家壽險調升宣告利率"], "cat": "宣告利率", "co": [], "lines": ["usd"]},
        {"id": "N510", "d": "2026-11-20", "t": "金管會新聞稿：外幣保單", "src": "金管會新聞稿", "url": "https://fsc.example.gov/p1", "sum": ["外幣保單銷售"], "cat": "法規監理", "co": [], "lines": []}],
    "regs": [{"id": "G100", "d": "2026-09-01", "t": "死亡給付最低比率", "src": "保發中心法規", "url": "https://law.example.org/g100", "gist": "投資型最低比率", "lines": ["inv"]}]}

NEWS_HTML = "<html><body><nav>選單</nav><article>" + "".join("<p>第%d段：國泰人壽與富邦人壽本週調整美元利率變動型商品的宣告利率，業者表示將持續觀察市場利率變化與客戶需求，並強化銀行通路的銷售管理。</p>" % i for i in range(3)) + "</article></body></html>"


class FakeFetcher:
    def __init__(self, pages):
        self.pages, self.calls = pages, []

    def get(self, url):
        self.calls.append(url)
        return (self.pages[url], None) if url in self.pages else (None, "http_404")


def make_crawler(root):
    data = root / "data"
    (data / "raw").mkdir(parents=True)
    db = sqlite3.connect(data / "intel.db")
    db.executescript(CRAWLER_SCHEMA)
    def raw(i, sid, key, url, dtype, body, meta, ver=1, chash=None):
        p = "raw/%s_%s_%d.%s" % (sid, key, ver, "html" if dtype == "html" else "json")
        (data / p).write_text(body, encoding="utf-8")
        db.execute("INSERT INTO raw_docs VALUES (?,?,?,?,?,?,?,?,?,?)", (i, sid, key, ver, chash or "h%d" % i, p, "2026-11-27", url, dtype, json.dumps(meta, ensure_ascii=False)))
    raw(1, "tii_law_rss", "a1", "https://law.example.org/g100", "html", "<html><article><p>" + "人壽保險商品死亡給付對保單價值準備金之最低比率規範修正，投資型保險商品應符合新比率。" * 4 + "</p></article></html>", {"title": "死亡給付最低比率"})
    raw(2, "fsc_draft", "d1", "https://fsc.example.gov/d1", "rss_item", json.dumps({"description": "<div>預告修正保險業辦理外匯業務管理辦法草案。<br/>陳述意見期間三十日。</div>"}, ensure_ascii=False), {"title": "外匯業務草案", "is_insurance": True, "published_at": "2026-11-01T00:00:00+08:00"})
    raw(3, "fsc_draft", "d2", "https://fsc.example.gov/d2", "rss_item", json.dumps({"description": "銀行業草案"}), {"title": "銀行草案", "is_insurance": False})
    raw(4, "news_rss", "n1", "https://news.example.com/new-1", "rss_item", "{}", {"title": "國泰富邦調整宣告利率"})
    raw(5, "company_fubon_products", "c1", "https://fubon.example.com/clause.pdf", "pdf", "%PDF", {})
    db.execute("INSERT INTO doc_labels VALUES (1,'tii_law_rss','a1','死亡給付最低比率','2026-09-01','[]','high','[]',0,'rules-v1','x')")
    db.execute("INSERT INTO news_leads VALUES ('news_rss','n1',4,'業者調整美元保單利率','x','y')")
    db.execute("INSERT INTO product_terms VALUES ('富邦人壽','富邦美利富美元利率變動型終身壽險','usd','USD','on_sale',5,'https://fubon.example.com/clause.pdf','x')")
    arts = [(0, "preamble", None, None, "富邦美利富美元利率變動型終身壽險", 1), (1, "article", 20, "解約費用", "要保人終止契約時，本公司依附表收取解約費用。", 7), (2, "article", 21, "保單借款", "要保人得申請保單借款。", 8)]
    for seq, kind, no, title, text, page in arts:
        db.execute("INSERT INTO clause_articles VALUES (5,?,?,?,?,?,?,?,?)", (seq, kind, no, title, text, page, page, "x"))
    db.commit()
    db.close()
    return data / "intel.db"


class KB01Incremental(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        root = Path(self.tmp.name)
        self.crawler = make_crawler(root)
        self.site = root / "real-data.js"
        self.site.write_text("window.REAL_DATA = " + json.dumps(SITE, ensure_ascii=False) + ";", encoding="utf-8")
        os.environ["KB_DB_PATH"] = str(root / "kb" / "kb.db")
        self.fetcher = FakeFetcher({"https://news.example.com/new-1": NEWS_HTML, "https://news.example.com/old-1": NEWS_HTML.replace("本週", "上個月")})
        self.asked = []

    def tearDown(self):
        os.environ.pop("KB_DB_PATH", None)
        self.tmp.cleanup()

    def args(self, **kw):
        a = dict(stats=False, only=None, limit=None, no_fetch=False, no_cards=False, no_embed=True, fast=True, site=str(self.site), crawler=str(self.crawler))
        a.update(kw)
        return Namespace(**a)

    def ask(self, prompt):
        self.asked.append(prompt)
        return json.dumps({"category": "宣告利率", "companies": ["fubon", "zzz"], "lines": ["usd"], "points": ["調整宣告利率"],
                           "numbers": [{"value": "99.9", "unit": "%", "what": "原文沒有"}], "impact": "要注意", "summary": "摘要"}, ensure_ascii=False), "fake", "m"

    def build(self, **kw):
        return build.build(self.args(**kw), ask=self.ask, fetcher=self.fetcher, out=lambda *a: None)

    def db(self):
        return index.connect(Path(os.environ["KB_DB_PATH"]))

    def test_second_run_adds_nothing(self):
        st1 = self.build()
        self.assertGreater(st1.get("new", 0), 0)
        st2 = self.build()
        self.assertEqual(st2.get("new", 0) + st2.get("updated", 0), 0, st2)
        self.assertEqual(st2["skipped"], st1["new"])

    def test_changed_item_is_the_only_one_redone(self):
        self.build()
        con = sqlite3.connect(self.crawler)
        con.execute("UPDATE raw_docs SET content_hash='changed' WHERE id=2")
        con.commit()
        con.close()
        n = len(self.asked)
        st = self.build()
        self.assertEqual(st.get("updated", 0), 1, st)
        self.assertEqual(st.get("new", 0), 0)
        self.assertEqual(len(self.asked) - n, 1, "只有改的那份重做知識卡")

    def test_sources_mapping_and_filters(self):
        self.build()
        db = self.db()
        keys = {r["key"]: dict(r) for r in db.execute("SELECT * FROM docs")}
        self.assertNotIn("crawler:fsc_draft:d2", keys, "非保險業的草案不收")
        self.assertEqual(keys["crawler:tii_law_rss:a1"]["site_id"], "G100", "原文網址相同 → 帶網站編號")
        self.assertNotIn("site:G100", keys, "intel.db 已經有的不重複收 real-data.js 那份")
        self.assertIn("site:N500", keys, "RSS 已經沒有的舊新聞從 real-data.js 收")
        self.assertEqual(keys["site:N500"]["text_source"], "fulltext", "舊新聞照網址抓全文")
        self.assertEqual(keys["crawler:news_rss:n1"]["text_source"], "fulltext")
        self.assertEqual(keys["clause:5"]["site_id"], "P101", "條款依商品名稱對到網站商品")
        self.assertEqual(keys["clause:5"]["company"], "fubon")
        self.assertEqual(keys["site:N510"]["fetch_status"], None, "金管會新聞稿不當新聞抓")
        card = json.loads(db.execute("SELECT json FROM cards WHERE doc_key='crawler:news_rss:n1'").fetchone()[0])
        self.assertEqual(card["companies"], ["fubon"], "知識卡驗證：不在清單的公司丟掉")
        self.assertEqual(card["numbers"], [], "知識卡驗證：原文沒有的數字丟掉")
        self.assertFalse(db.execute("SELECT 1 FROM cards WHERE doc_key='clause:5'").fetchone(), "條款不做知識卡")
        db.close()

    def test_fetch_failure_falls_back_and_is_recorded(self):
        self.fetcher.pages.pop("https://news.example.com/old-1")
        self.build()
        db = self.db()
        r = db.execute("SELECT * FROM docs WHERE key='site:N500'").fetchone()
        self.assertEqual(r["fetch_status"], "failed")
        self.assertEqual(r["fetch_error"], "http_404")
        self.assertEqual(r["text_source"], "summary")
        self.assertTrue(db.execute("SELECT 1 FROM chunks WHERE doc_key='site:N500'").fetchone(), "退回用標題＋摘要，仍可檢索")
        db.close()

    def test_without_ai_cards_are_filled_later(self):
        a = self.args(no_cards=True)
        build.build(a, ask=None, fetcher=self.fetcher, out=lambda *a: None)
        db = self.db()
        self.assertEqual(db.execute("SELECT COUNT(*) FROM cards").fetchone()[0], 0)
        db.close()
        st = self.build()
        self.assertGreater(st.get("cards", 0), 0, "下次有模型時補做知識卡")
        db = self.db()
        self.assertTrue(db.execute("SELECT 1 FROM chunks WHERE is_card=1").fetchone())
        db.close()


class KB04HybridOnBuiltIndex(unittest.TestCase):
    def test_product_name_first_and_clause_pages(self):
        t = KB01Incremental("test_second_run_adds_nothing")
        t.setUp()
        try:
            t.build(no_cards=False)
            db = t.db()
            r = index.search(db, "富邦美利富美元利率變動型終身壽險")
            self.assertEqual(r["results"][0]["site_id"], "P101")
            r = index.search(db, "解約費用")
            self.assertEqual(r["results"][0]["path"], "富邦人壽 > 富邦美利富美元利率變動型終身壽險 > 第 20 條 解約費用")
            self.assertEqual(r["results"][0]["page"], 7)
            self.assertEqual(index.search(db, "解約費用", embed=lambda q: (_ for _ in ()).throw(OSError("down")), model="bge-m3")["mode"], "keyword")
            db.close()
        finally:
            t.tearDown()


if __name__ == "__main__":
    unittest.main()
