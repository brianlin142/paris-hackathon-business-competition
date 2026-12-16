#!/usr/bin/env python3
"""觀測站資料：把金管會保險局「保險業公開資訊觀測站」每個商品的法定揭露資料抓進 prospectus.db。

來源 https://ins-info.ib.gov.tw （政府資料開放授權條款第 1 版，使用時要註明出處）。欄位與覆蓋率見 data/prospectus/README.md。

用法：
  python3 scripts/fetch_insinfo.py                # 全部公司（可重跑、增量：對到的商品、抓過的網頁與附件不重抓）
  python3 scripts/fetch_insinfo.py --co kgi,aia   # 只跑這幾家
  python3 scripts/fetch_insinfo.py --only-match   # 只找商品代碼，不抓分頁和附件
  python3 scripts/fetch_insinfo.py --no-files     # 抓分頁，不下載附件
  python3 scripts/fetch_insinfo.py --all-files    # 補下載預設跳過的附件（公司通用文件、已有官網條款的）
  python3 scripts/fetch_insinfo.py --refresh      # 忽略快取，重新比對、重抓網頁與附件
  python3 scripts/fetch_insinfo.py --publish-clauses  # 不連網，把沒有官網條款的商品的條款 PDF 放進網站（data/clauses/insinfo/）
  python3 scripts/fetch_insinfo.py --publish-costs    # 不連網，把「保險商品成本分析」PDF 附件放進同一個資料夾（{編號}-cost.pdf）
  python3 scripts/fetch_insinfo.py --build-only   # 不連網，用快取的網頁重新解析、重寫 insinfo.json

輸出（data/prospectus/）：
  prospectus.db      insinfo_products、insinfo_sections、insinfo_cv_table、insinfo_loading、insinfo_files；
                     附件全文進原有的 docs、pages、pages_fts
  insinfo/{co}/      附件原檔（不進 git）
  insinfo.json       {商品編號: {proc, uid, status, …}}（進 git）
  insinfo-links.json {商品編號: 觀測站商品頁網址}，比較表欄頭用（進 git）
  cache/insinfo/     網頁快取（不進 git）

規則：只存網站印出來的值；對不到記 not_found、無法唯一決定記 ambiguous（note 列候選），不拿別張代替。
同網域間隔 ≥1 秒；網站擋（Request Rejected）就停下來，不繞過。
"""
import argparse
import hashlib
import html as htmlmod
import http.cookiejar
import json
import os
import re
import shutil
import subprocess
import sys
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import fetch_prospectus as fp  # noqa: E402  共用讀商品、資料庫、抽 PDF 文字

BASE = "https://ins-info.ib.gov.tw/"
OUT = fp.OUT
FILE_DIR = os.path.join(OUT, "insinfo")
CACHE = os.path.join(OUT, "cache", "insinfo")
JSON_PATH = os.path.join(OUT, "insinfo.json")
LINKS_PATH = os.path.join(OUT, "insinfo-links.json")
APPROVED_PATH = os.path.join(OUT, "first-approved.js")
PUB_DIR = os.path.join(fp.ROOT, "data", "clauses", "insinfo")
PUB_JSON = PUB_DIR + ".json"
DELAY = 1.1
SECTIONS = (1, 2, 3, 5, 6, 7, 8)  # 網址 life5-1-{n}.aspx 的 n（網站沒有 4）
MAX_LIST_PAGES = 60

UIDS = {
    "cardif": ["16094897"], "cathay": ["03374707"], "fubon": ["27935073"], "kgi": ["03434016"],
    "taiwanlife": ["03557017"], "nanshan": ["11456006"], "aia": ["23826519"],
    "chubb": ["53023050", "27927257"], "farglory": ["84703052"], "firstlife": ["28426962"],
    "skl": ["70789634", "03458902"], "tcblife": ["28990860"], "transglobe": ["70817744"],
}

SCHEMA = """
CREATE TABLE IF NOT EXISTS insinfo_products(
  product_id TEXT PRIMARY KEY, co TEXT, uid TEXT, proc TEXT, ins_name TEXT, line_type TEXT,
  first_filing_date TEXT, first_filing_no TEXT, last_filing_date TEXT, last_filing_no TEXT,
  status TEXT, note TEXT, fetched_at TEXT);
CREATE TABLE IF NOT EXISTS insinfo_sections(
  product_id TEXT, section INT, text TEXT, html TEXT, fetched_at TEXT, PRIMARY KEY(product_id, section));
CREATE TABLE IF NOT EXISTS insinfo_cv_table(
  product_id TEXT, seq INT, sum_insured TEXT, currency TEXT, sex TEXT, condition TEXT,
  pay_period TEXT, term TEXT, pay_pattern TEXT, basis TEXT, age INT, policy_year INT, reserve NUM, surrender_value NUM,
  age_raw TEXT, policy_year_raw TEXT, reserve_raw TEXT, surrender_value_raw TEXT, PRIMARY KEY(product_id, seq));
CREATE TABLE IF NOT EXISTS insinfo_loading(
  product_id TEXT, seq INT, age TEXT, loading_text TEXT, group_text TEXT, high_sa_text TEXT, is_minmax INT,
  PRIMARY KEY(product_id, seq));
CREATE TABLE IF NOT EXISTS insinfo_files(
  product_id TEXT, section INT, link_id TEXT, label TEXT, file_name TEXT, sha256 TEXT, local_path TEXT,
  bytes INT, status TEXT, note TEXT, fetched_at TEXT, PRIMARY KEY(product_id, section, link_id));
"""


class Blocked(Exception):
    """網站拒絕存取：整批停下來。"""


# ---------------------------------------------------------------- HTTP
class Site:
    def __init__(self):
        self.last = 0.0
        self.n = 0
        self.fails = 0
        self.reset()

    def reset(self):
        self.op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))

    def req(self, url, data=None):
        """回傳 (bytes, headers)。連線失敗重試 3 次；連續 5 個網址都失敗或被拒絕就丟 Blocked。"""
        body = urllib.parse.urlencode(data).encode() if data is not None else None
        for attempt in range(3):
            d = DELAY - (time.time() - self.last)
            if d > 0:
                time.sleep(d)
            try:
                self.n += 1
                r = urllib.request.Request(url, data=body, headers={"User-Agent": fp.UA, "Accept-Language": "zh-TW,zh;q=0.9"})
                with self.op.open(r, timeout=90) as resp:
                    out, hd = resp.read(), resp.headers
                self.last = time.time()
                break
            except urllib.error.HTTPError as e:
                self.last = time.time()
                if e.code in (403, 429):
                    raise Blocked(f"HTTP {e.code}：{url[:120]}")
                err = f"HTTP {e.code}"
            except Exception as e:  # noqa: BLE001
                self.last = time.time()
                err = f"連線失敗：{type(e).__name__}"
            if attempt == 2:
                self.fails += 1
                if self.fails >= 5:
                    raise Blocked(f"連續失敗：{err}")
                raise OSError(err)
            time.sleep(10 * (attempt + 1))
        if b"Request Rejected" in out[:600] or "存取拒絕".encode() in out[:6000]:
            raise Blocked(f"網站拒絕存取：{url[:120]}")
        self.fails = 0
        return out, hd

    def html(self, url, data=None):
        return self.req(url, data)[0].decode("utf-8", "ignore")


def hidden(h):
    return {n: htmlmod.unescape(v) for n, v in
            re.findall(r'<input type="hidden" name="(__[A-Z]+)"[^>]*? value="([^"]*)"', h)}


# ---------------------------------------------------------------- HTML 小工具
def clean(s):
    """HTML 片段 → 純文字（保留換行）。"""
    s = re.sub(r"(?s)<!--.*?-->|<(script|style)\b.*?</\1>", "", s)
    s = re.sub(r"<(?![/!]?[a-zA-Z-])", "&lt;", s)  # 內文寫的「基本保額<12萬」不是標籤
    s = re.sub(r"(?i)</?br\s*/?>|</(p|div|tr|li|h\d|table|td|th)>", "\n", s)
    s = htmlmod.unescape(re.sub(r"<[^>]+>", "", s)).replace("\xa0", " ")
    s = re.sub(r"[ \t\r]+", " ", s)
    return re.sub(r"\s*\n\s*", "\n", s).strip()


def one(s):
    return re.sub(r"\s+", " ", clean(s)).strip()


def content(h):
    """主內容片段：「內容 開始」到「回上頁」按鈕。"""
    a = h.find("<!--內容 開始-->")
    if a < 0:
        return ""
    z = h.find('<div id="button">', a)
    if z < 0:
        z = h.find('<section class="link">', a)
    return h[a:z if z > 0 else None]


def rows_of(frag):
    """最內層 <tr> 的每格 HTML。"""
    for m in re.finditer(r"(?is)<tr\b[^>]*>((?:(?!<tr\b).)*?)</tr>", frag):
        yield re.findall(r"(?is)<t[dh]\b[^>]*>(.*?)</t[dh]>", m.group(1))


def num(s):
    t = re.sub(r"[,\s]", "", unicodedata.normalize("NFKC", s or ""))
    if re.fullmatch(r"-?\d+", t):
        return int(t)
    return float(t) if re.fullmatch(r"-?\d+\.\d+", t) else None


# ---------------------------------------------------------------- 名稱比對
PREFIX = {
    "cardif": ["法商法國巴黎人壽保險股份有限公司台灣分公司", "法商法國巴黎人壽", "法國巴黎人壽"],
    "kgi": ["凱基人壽", "中國人壽"], "chubb": ["安達國際人壽", "安達人壽", "康健人壽"], "aia": ["友邦人壽", "AIA"],
    "skl": ["新光人壽", "台新人壽", "新光", "保德信國際人壽"], "firstlife": ["第一金人壽", "第一金"],
    "tcblife": ["合作金庫人壽", "合庫人壽"],
}
GENERIC = r"(外幣|美元|澳幣|人民幣|新[台臺]幣|變額|利率變動|分紅|還本|增額|終身|定期|養老|年金|萬能|壽險|保險|附約|一年期|三年)"


# 銀行上架清單的名稱和觀測站寫法不同、逐張核對過是同一張的：{商品編號: (觀測站商品代碼, 依據)}（F93）
SAME = {
    "P688": ("209131MZ1A05223B11Z10000000", "「(高資產客戶限定)」是銀行清單加的字，觀測站只有這一張「尊榮傳世」"),
    "P690": ("209131MZ1A04623B11Z10000000", "「(高資產客戶限定)」是銀行清單加的字；DM（商品代號 PFP）註明限高資產客戶"),
    "P696": ("209131MZ1A03523B11Z10000000", "兆豐的 DM（商品代號 PFA）封面是「美富紅運外幣分紅終身壽險」"),
    "P706": ("209131MA1A08423B11Z10000000", "「(高資產客戶限定)」是銀行清單加的字；DM（商品代號 FBU）註明限高資產客戶"),
    "P707": ("209131MA1A08123B11Z10000000", "「(高資產客戶限定)」是銀行清單加的字；DM（商品代號 FBS）註明限高資產客戶"),
    "P747": ("256131MZ1A00722A11Z10000002", "華南清單寫「定期保險」；安達只有一張「保築感」"),
    "P769": ("264131MA4BQWW23A11Z100000", "兆豐清單多寫「美元」；兆豐與彰銀的 DM（QWW）封面沒有，保額與保費都是新臺幣"),
}


def key(co, name):
    """比對用：NFKC、去公司名、去括號標點空白、臺→台。括號裡的字留著（甲型／乙型、高資產客戶限定）。"""
    s = unicodedata.normalize("NFKC", htmlmod.unescape(name or "")).replace("臺", "台")
    s = re.sub(r"[\W_]+", "", s)
    for pre in sorted(PREFIX.get(co, fp.CO_PREFIX.get(co, [])), key=len, reverse=True):
        if s.startswith(pre):
            return s[len(pre):]
    return s


def loose(k):
    """放寬：不看幣別字、「定期／定額給付（型）」的寫法。只有唯一時才用，並且要跟例表幣別核對。"""
    return re.sub(r"定[期額]給付型?$", "", re.sub(r"美元|外幣|新台幣", "", k))


def keyword(co, name):
    s = unicodedata.normalize("NFKC", name)
    for pre in sorted(PREFIX.get(co, fp.CO_PREFIX.get(co, [])), key=len, reverse=True):
        if s.startswith(pre):
            s = s[len(pre):]
            break
    s = re.split(r"[\s()\-–—]", s.strip())[0]
    m = re.search(GENERIC, s)
    return s[:m.start()] if m and m.start() >= 2 else s[:6]


def list_rows(h):
    out = []
    for cells in rows_of(h):
        row = " ".join(cells)
        c = re.search(r'lbProductCode"[^>]*>([^<]*)<', row)
        n = re.search(r'_Label4"[^>]*>([^<]*)<', row)
        if c and n:
            out.append((htmlmod.unescape(c.group(1)).strip(), htmlmod.unescape(n.group(1)).strip()))
    return out


class Lister:
    """一家公司（一個統一編號）的商品查詢；同一關鍵字只查一次，結果存快取。"""

    def __init__(self, site, uid, refresh):
        self.site, self.uid = site, uid
        self.url = f"{BASE}customer/Life_Layout.aspx?UID={uid}"
        self.form = None
        self.path = os.path.join(CACHE, f"list_{uid}.json")
        self.mem = {}
        if not refresh and os.path.exists(self.path):
            self.mem = {k: [tuple(x) for x in v] for k, v in json.load(open(self.path, encoding="utf-8")).items()}

    def query(self, kw):
        if kw in self.mem:
            return self.mem[kw]
        if self.form is None:
            self.site.reset()
            self.form = hidden(self.site.html(self.url))
        h = self.site.html(self.url, {**self.form, "ctl00$MainContent$txtProductCode": "",
                                      "ctl00$MainContent$txtKeyWord": kw, "ctl00$MainContent$btnQuery": "查詢"})
        rows = list_rows(h)
        m = re.search(r"共\s*(\d+)\s*頁", h)
        for pg in range(2, min(int(m.group(1)) if m else 1, MAX_LIST_PAGES) + 1):
            rows += list_rows(self.site.html(f"{BASE}customer/Life_Layout.aspx?Page={pg}&UID={self.uid}"))
        self.mem[kw] = list(dict.fromkeys(rows))
        os.makedirs(CACHE, exist_ok=True)
        json.dump(self.mem, open(self.path, "w", encoding="utf-8"), ensure_ascii=False, indent=0)
        return self.mem[kw]


def find_product(p, listers, site, refresh):
    """回傳 dict(status, uid, proc, name, note)。"""
    co, k = p["co"], key(p["co"], p["name"])
    near = []
    for ls in listers:
        kw = keyword(co, p["name"])
        rows = ls.query(kw)
        same = [r for r in rows if r[0] == SAME.get(p["id"], ("",))[0]]
        if same:
            return {"status": "ok", "uid": ls.uid, "proc": same[0][0], "name": same[0][1],
                    "note": f"觀測站寫「{same[0][1]}」：{SAME[p['id']][1]}"}
        if not rows and len(kw) > 3:
            rows = ls.query(kw[:3])
        exact = [r for r in rows if key(co, r[1]) == k]
        how = ""
        if not exact:
            exact = [r for r in rows if loose(key(co, r[1])) == loose(k)]
            how = "名稱寫法不同"
        if len(exact) > 1:
            exact, why = narrow(p, exact, ls.uid, site, refresh)
            how = "；".join(x for x in (how, why) if x)
        if len(exact) == 1:
            note = how if not how.startswith("名稱") else f"{how}：觀測站寫「{exact[0][1]}」"
            return {"status": "ok", "uid": ls.uid, "proc": exact[0][0], "name": exact[0][1], "note": note}
        if exact:
            return {"status": "ambiguous", "uid": ls.uid, "proc": None, "name": None,
                    "note": "候選：" + "；".join(f"{c} {n}" for c, n in exact)}
        near += [f"{c} {n}" for c, n in rows]
    note = f"用「{keyword(co, p['name'])}」查不到同名商品" + (f"；相近：{'；'.join(near[:12])}" if near else "")
    return {"status": "not_found", "uid": None, "proc": None, "name": None, "note": note}


def narrow(p, cands, uid, site, refresh):
    """同名多筆：用條款網址裡的商品代碼、或爬蟲記的備查文號，跟觀測站基本資訊頁核對。"""
    code = (fp.code_from_src(p.get("src")) or "").lower()
    hit = [c for c in cands if code and code == c[0].lower()]
    if len(hit) == 1:
        return hit, f"同名 {len(cands)} 筆，用商品代碼 {hit[0][0]} 決定"
    nos = set(re.findall(r"第\s*(\d{6,})\s*號", json.dumps(p.get("versions") or [], ensure_ascii=False)))
    if nos:
        hit = [c for c in cands if nos & set(re.findall(r"\d{6,}", " ".join(
            v for f, v in basic(get_page(site, uid, c[0], 1, refresh)).items() if "文號" in f)))]
        if len(hit) == 1:
            return hit, f"同名 {len(cands)} 筆，用備查文號決定"
    return cands, ""


# ---------------------------------------------------------------- 商品分頁
def page_url(uid, proc, n):
    return f"{BASE}customer/life5-1-{n}.aspx?UID={uid}&proc={urllib.parse.quote(proc)}"


def cache_path(uid, proc, n):
    return os.path.join(CACHE, uid, re.sub(r"[^\w.-]", "_", proc), f"{n}.html")


def get_page(site, uid, proc, n, refresh=False):
    path = cache_path(uid, proc, n)
    if os.path.exists(path) and not refresh:
        return open(path, encoding="utf-8").read()
    if site is None:
        return ""
    h = site.html(page_url(uid, proc, n))
    if "內容 開始" not in h:
        raise OSError("網頁沒有主內容")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    open(path, "w", encoding="utf-8").write(h)
    return h


def basic(h):
    """基本資訊頁 {欄名: 值}。"""
    out = {}
    for cells in rows_of(content(h)):
        if len(cells) == 2:
            out.setdefault(re.sub(r"\s+", "", one(cells[0])), one(cells[1]))
    return out


def body_text(h):
    """分頁正文：拿掉頁首（公司、路徑、標題、商品代碼與名稱）。"""
    t = clean(content(h))
    i = t.find("商品名稱")
    return t[i:].split("\n", 2)[2] if i >= 0 and t[i:].count("\n") >= 2 else ("" if i >= 0 else t)


def cv_rows(h):
    out, head = [], {}
    for cells in rows_of(content(h)):
        v = [one(c) for c in cells]
        if len(v) == 2 and "例表" in v[0] and "保險金額" in v[0]:
            sa = re.sub(r"^.*?保險金額\s*[:：]\s*", "", v[0]).strip()
            m = re.match(r"([^\d\s]+)\s*(.*)$", sa)
            sx = re.match(r"(男性|女性)\s*(?:\(\s*(.*?)\s*\))?\s*$", v[1])
            head = {"sa": m.group(2) if m else sa, "cur": m.group(1) if m else None,
                    "sex": sx.group(1) if sx else v[1], "cond": sx.group(2) if sx else None, "basis": None}
        elif len(v) == 7 and head and v[4] == "年度":
            b = [re.sub(r"\s", "", "".join(re.findall(r"\((.*?)\)", x))) for x in v[5:]]
            head["basis"] = b[0] if b[0] == b[1] else "／".join(b)  # 欄名括號裡的「含生存金」「不含生存金」，照印
        elif len(v) == 7 and head and re.search(r"\d", v[4]):
            age, yr = re.search(r"\d+", v[3]), re.search(r"\d+", v[4])
            out.append((head["sa"], head["cur"], head["sex"], head["cond"], v[0], v[1], v[2], head["basis"],
                        int(age.group()) if age else None, int(yr.group()), num(v[5]), num(v[6]), v[3], v[4], v[5], v[6]))
    return out


def loading_rows(h):
    out, on = [], False
    for cells in rows_of(content(h)):
        if len(cells) != 4:
            continue
        v = [clean(c) for c in cells]
        if v[0] == "年齡":
            on = True
        elif on and any(v):
            out.append((v[0], v[1], v[2], v[3], int("最低" in v[0])))
    return out


def links(h):
    """附件 [(控制項名稱, 欄名, 檔名)]；沒有檔名的連結代表沒有附件。"""
    out = []
    for cells in rows_of(content(h)):
        for i, c in enumerate(cells):
            for t, name in re.findall(r"""(?is)<a\b[^>]*__doPostBack\((?:&#39;|')([^'&]+)(?:&#39;|')[^>]*>(.*?)</a>""", c):
                if one(name):
                    out.append((t, one(cells[0]) if i else "", one(name)))
    return out


def store_pages(db, site, p, r, refresh):
    """抓（或讀快取）七個分頁並寫進資料庫。"""
    pid, uid, proc = p["id"], r["uid"], r["proc"]
    hs = {n: get_page(site, uid, proc, n, refresh) for n in SECTIONS}
    if not all(hs.values()):
        return "快取沒有完整的分頁"
    b = basic(hs[1])
    if b.get("商品代碼") != proc:
        return f"基本資訊頁的商品代碼對不上：{b.get('商品代碼')}"
    cv = cv_rows(hs[5])
    if "名稱寫法不同" in r["note"] and "美元" in p["name"] and "美元" not in r["name"]:
        curs = {x[1] for x in cv}
        if curs != {"美元"}:
            return f"觀測站名稱沒有「美元」，例表幣別也無法確認（{'、'.join(sorted(map(str, curs))) or '沒有例表'}）"
    at = fp.now()
    g = lambda a, c: next((v for f, v in b.items() if f.startswith(a) and f.endswith(c)), None) or None  # noqa: E731
    with db:
        db.execute("INSERT OR REPLACE INTO insinfo_products VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
                   (pid, p["co"], uid, proc, b.get("商品名稱") or r["name"], b.get("險別"), g("初次送審", "日期"), g("初次送審", "文號"),
                    g("最近一次核准", "日期"), g("最近一次核准", "文號"), "ok", r["note"], at))
        for t in ("insinfo_sections", "insinfo_cv_table", "insinfo_loading"):
            db.execute(f"DELETE FROM {t} WHERE product_id=?", (pid,))
        for n, h in hs.items():
            db.execute("INSERT INTO insinfo_sections VALUES(?,?,?,?,?)", (pid, n, body_text(h), content(h), at))
        db.executemany(f"INSERT INTO insinfo_cv_table VALUES({','.join('?' * 18)})", [(pid, i, *x) for i, x in enumerate(cv, 1)])
        db.executemany("INSERT INTO insinfo_loading VALUES(?,?,?,?,?,?,?)",
                       [(pid, i, *x) for i, x in enumerate(loading_rows(hs[7]), 1)])
        for n, h in hs.items():
            for t, label, name in links(h):
                db.execute("INSERT OR IGNORE INTO insinfo_files VALUES(?,?,?,?,?,?,?,?,?,?,?)",
                           (pid, n, t, label, name, None, None, None, "pending", "", None))
    return ""


# ---------------------------------------------------------------- 附件
def doc_pages(path, ext):
    if ext == ".pdf":
        return fp.pdf_pages(path)
    if ext in (".doc", ".docx", ".rtf") and shutil.which("textutil"):  # macOS 內建；沒有就只存原檔
        r = subprocess.run(["textutil", "-convert", "txt", "-stdout", path], capture_output=True, timeout=60)
        t = unicodedata.normalize("NFKC", r.stdout.decode("utf-8", "ignore"))
        return [t] if t.strip() else []
    return []


TWIN = "同一個觀測站商品代碼，沿用另一個編號下載的那一份"
REUSED = "同公司同欄同檔名，前兩份下載內容相同，沿用同一份（沒有逐張下載）"


def shared_file(db, uid, label, name, proc=None):
    """同公司共用的附件（例如理賠程序）：已從兩張以上商品實際下載、內容都一樣，就沿用，不再跟網站要。
    同一個觀測站商品代碼（兩個編號是同一張商品，見 SAME）：另一個編號下載過的直接沿用。"""
    twin = db.execute("SELECT f.sha256, f.local_path, f.bytes FROM insinfo_files f JOIN insinfo_products p USING(product_id) "
                      "WHERE p.uid=? AND p.proc=? AND f.label=? AND f.file_name=? AND f.status='ok' LIMIT 1", (uid, proc, label, name)).fetchone()
    if twin:
        return (*twin, TWIN)
    got = db.execute("SELECT f.sha256, f.local_path, f.bytes FROM insinfo_files f JOIN insinfo_products p USING(product_id) "
                     "WHERE p.uid=? AND f.label=? AND f.file_name=? AND f.status='ok' AND f.note<>?",
                     (uid, label, name, REUSED)).fetchall()
    return (*got[0], REUSED) if len(got) >= 2 and len({g[0] for g in got}) == 1 else None


CORE = re.compile(r"契約條款|成本分析|保單紅利|保單價值準備金")  # 每張商品自己的附件；其他是全公司通用文件
CLAUSE_DIR = os.path.join(fp.ROOT, "data", "clauses", "pdf")


def skip_reason(p, label, all_files):
    """不下載的附件回傳 (status, local_path, note)；要下載回傳 None。"""
    if all_files:
        return None
    if not CORE.search(label):
        return "skipped_generic", None, "公司通用文件，先不下載（--all-files 會補）"
    path = os.path.join(CLAUSE_DIR, p["id"] + ".pdf")
    if "契約條款" in label and os.path.exists(path):
        return "skipped_have_clause", os.path.relpath(path, fp.ROOT), "已有官網條款 PDF，沒有下載觀測站這份、也沒核對是否同一版"
    return None


def store_files(db, site, p, r, refresh, all_files=False):
    """照網站按鈕的流程：POST 分頁 → 回應裡 window.open 的下載網址 → GET。"""
    pid, co, uid, proc = p["id"], p["co"], r["uid"], r["proc"]
    todo = db.execute("SELECT section, link_id, label, file_name FROM insinfo_files WHERE product_id=?"
                      + ("" if refresh else " AND status<>'ok'") + " ORDER BY section, link_id", (pid,)).fetchall()
    forms = {}
    for n, t, label, name in todo:
        page = page_url(uid, proc, n)
        skip = skip_reason(p, label, all_files)
        if skip:
            with db:
                db.execute("UPDATE insinfo_files SET status=?, local_path=?, note=?, fetched_at=? WHERE product_id=? AND section=? "
                           "AND link_id=? AND status<>'ok'", (*skip, fp.now(), pid, n, t))
            continue
        same = None if refresh else shared_file(db, uid, label, name, proc)
        if same:
            with db:
                db.execute("UPDATE insinfo_files SET sha256=?, local_path=?, bytes=?, status='ok', note=?, fetched_at=? "
                           "WHERE product_id=? AND section=? AND link_id=?", (*same, fp.now(), pid, n, t))
            continue
        sha = path = size = None
        note = ""
        try:
            if n not in forms:
                forms[n] = hidden(site.html(page))
            h = site.html(page, {**forms[n], "__EVENTTARGET": t})
            m = re.search(r"window\.open\('([^']+)'", h)
            url = urllib.parse.urljoin(page, m.group(1)) if m else ""
            if not url.startswith(BASE):
                raise ValueError("網站沒有給下載網址" if not url else f"下載網址不在觀測站：{url[:80]}")
            body, hd = site.req(url)
            if not body or (b"<html" in body[:500].lower() and "octet" not in (hd.get("Content-Type") or "")):
                raise ValueError("下載到空檔或網頁，不是附件")
            if len(body) < 1000 and "不存在" in body.decode("utf-8", "ignore"):   # 檔案伺服器出狀況時回一句「檔案[…]不存在!」，狀態碼還是 200（F93）
                raise ValueError("網站說檔案不存在，之後重跑")
            sha, size = hashlib.sha256(body).hexdigest(), len(body)
            path = save(db, co, p, label, name, page, body, sha)
        except (OSError, ValueError) as e:
            note = str(e)
        with db:
            db.execute("UPDATE insinfo_files SET sha256=?, local_path=?, bytes=?, status=?, note=?, fetched_at=? "
                       "WHERE product_id=? AND section=? AND link_id=?",
                       (sha, path, size, "ok" if sha else "error", note, fp.now(), pid, n, t))


def save(db, co, p, label, name, page, body, sha):
    """存檔並把全文寫進 docs、pages、pages_fts；同一份（sha256）只存一次。回傳相對路徑。"""
    have = db.execute("SELECT local_path FROM insinfo_files WHERE sha256=? AND local_path IS NOT NULL LIMIT 1", (sha,)).fetchone()
    if have and os.path.exists(os.path.join(fp.ROOT, have[0])):
        return have[0]
    ext = ".pdf" if body.startswith(b"%PDF") else os.path.splitext(name)[1].lower()
    d = os.path.join(FILE_DIR, co)
    os.makedirs(d, exist_ok=True)
    stem = re.sub(r"[^\w.\-]", "_", os.path.splitext(name)[0])[:60].lstrip(".") or "file"
    path = os.path.join(d, f"{stem}_{sha[:8]}{re.sub(r'[^.a-z0-9]', '', ext)}")
    open(path, "wb").write(body)
    rel = os.path.relpath(path, fp.ROOT)
    if not db.execute("SELECT 1 FROM docs WHERE sha256=?", (sha,)).fetchone():  # 官網說明書已經有同一份就不動它
        pages = doc_pages(path, ext)
        if pages:
            title = f"觀測站附件｜{label or '附件'}｜{name}（{p['name']}）"
            with db:
                db.execute("INSERT INTO docs VALUES(?,?,?,?,?,?,?,?,?,?,?)",
                           (sha, co, title, None, None, None, page, rel, len(body),
                            fp.pdf_npages(path, len(pages)) if ext == ".pdf" else len(pages), fp.now()))
                for i, t in enumerate(pages, 1):
                    db.execute("INSERT OR REPLACE INTO pages VALUES(?,?,?)", (sha, i, t))
                    db.execute("INSERT INTO pages_fts(text, sha256, page) VALUES(?,?,?)", (t, sha, i))
    return rel


# ---------------------------------------------------------------- 主流程
def mark(db, p, status, note, uid=None):
    with db:
        db.execute("INSERT OR REPLACE INTO insinfo_products VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
                   (p["id"], p["co"], uid, None, None, None, None, None, None, None, status, note, fp.now()))
        for t in ("insinfo_sections", "insinfo_cv_table", "insinfo_loading", "insinfo_files"):
            db.execute(f"DELETE FROM {t} WHERE product_id=?", (p["id"],))


def known(db, pid):
    r = db.execute("SELECT status, uid, proc, ins_name, note FROM insinfo_products WHERE product_id=?", (pid,)).fetchone()
    return dict(zip(("status", "uid", "proc", "name", "note"), r)) if r else None


def run(args):
    products = fp.load_products()
    cos = args.co.split(",") if args.co else list(UIDS)
    bad = [c for c in cos if c not in UIDS]
    if bad:
        sys.exit(f"沒有這個公司代碼：{bad}")
    db = fp.open_db()
    db.executescript(SCHEMA)
    site = None if args.build_only else Site()
    t0 = time.time()
    try:
        for co in cos:
            prods = [p for p in products if p["co"] == co]
            fp.log(f"== {co}：{len(prods)} 個商品（{time.time() - t0:.0f} 秒，{site.n if site else 0} 次請求）")
            listers = [Lister(site, u, args.refresh) for u in UIDS[co]]
            for p in prods:
                run_one(db, site, p, listers, args)
            fp.log(f"   {co} 完成：" + "、".join(f"{s} {n}" for s, n in db.execute(
                "SELECT status, COUNT(*) FROM insinfo_products WHERE co=? GROUP BY status", (co,))))
            build_json(db, products)
    except Blocked as e:
        fp.log(f"!! 停止：{e}。已完成的都在資料庫裡，之後重跑會接著做。")
        build_json(db, products)
        sys.exit(2)
    build_json(db, products)
    report(db, products)
    fp.log(f"{time.time() - t0:.0f} 秒，{site.n if site else 0} 次請求")


def run_one(db, site, p, listers, args):
    r = known(db, p["id"])
    try:
        if site is None:
            if r and r["status"] == "ok":
                err = store_pages(db, None, p, r, False)
                if err:
                    fp.log(f"   {p['id']} {err}")
            return
        if args.refresh or not r or r["status"] != "ok":
            r = find_product(p, listers, site, args.refresh)
            if r["status"] != "ok":
                fp.log(f"   {p['id']} {p['name']}：{r['status']} {r['note'][:300]}")
                mark(db, p, r["status"], r["note"], r["uid"])
                return
            if args.only_match:
                fp.log(f"   {p['id']} {p['name']} → {r['proc']} {r['name']} {r['note']}")
                return
        if args.only_match:
            return
        have = db.execute("SELECT COUNT(*) FROM insinfo_sections WHERE product_id=?", (p["id"],)).fetchone()[0]
        if args.refresh or have < len(SECTIONS):
            err = store_pages(db, site, p, r, args.refresh)
            if err:
                fp.log(f"   {p['id']} {p['name']}：{err}")
                mark(db, p, "ambiguous" if "幣別" in err else "error", err + f"；候選：{r['proc']} {r['name']}", r["uid"])
                return
        if not args.no_files:
            store_files(db, site, p, r, args.refresh, args.all_files)
    except OSError as e:
        fp.log(f"   {p['id']} {p['name']}：{e}")
        if not (r and r["status"] == "ok" and db.execute("SELECT 1 FROM insinfo_sections WHERE product_id=?", (p["id"],)).fetchone()):
            mark(db, p, "error", str(e))


def build_json(db, products):
    out = {}
    for p in products:
        r = db.execute("SELECT uid, proc, ins_name, line_type, first_filing_date, first_filing_no, last_filing_date, last_filing_no, "
                       "status, note FROM insinfo_products WHERE product_id=?", (p["id"],)).fetchone()
        if not r:
            out[p["id"]] = {"proc": None, "uid": None, "status": "not_checked"}
            continue
        e = {"proc": r[1], "uid": r[0], "status": r[8]}
        if r[9]:
            e["note"] = r[9]
        if r[8] == "ok":
            e.update(name=r[2], url_base=page_url(r[0], r[1], "{n}"), line_type=r[3],
                     filing={"first": {"date": r[4], "no": r[5]}, "last": {"date": r[6], "no": r[7]}},
                     sections=[s for s, t in db.execute("SELECT section, text FROM insinfo_sections WHERE product_id=? ORDER BY section", (p["id"],)) if t.strip()],
                     cv_rows=db.execute("SELECT COUNT(*) FROM insinfo_cv_table WHERE product_id=?", (p["id"],)).fetchone()[0],
                     files=[{"section": s, "label": la, "name": n, "file": f} for s, la, n, f in db.execute(
                         "SELECT section, label, file_name, local_path FROM insinfo_files WHERE product_id=? AND status='ok' ORDER BY section, link_id", (p["id"],))])
        out[p["id"]] = e
    with open(JSON_PATH, "w", encoding="utf-8") as f:
        f.write("{\n" + ",\n".join(f"{json.dumps(k)}: {json.dumps(v, ensure_ascii=False)}" for k, v in sorted(out.items())) + "\n}\n")
    links = {k: v["url_base"].replace("{n}", "1") for k, v in sorted(out.items()) if v["status"] == "ok"}
    with open(LINKS_PATH, "w", encoding="utf-8") as f:
        json.dump(links, f, ensure_ascii=False, indent=0)
        f.write("\n")
    write_first_approved(products)


def first_approved(e, versions):
    """觀測站「初次送審核准、核備或備查日期」→ YYYY-MM-DD（上市日，F117）。
    日期的年份跟同一行文號的民國年對不上、條款第一版的日期對得上時，用條款的日期（P462：日期寫 2025/1/16，文號 1150000001 是民國 115 年）。"""
    m = re.match(r"(\d{4})\D(\d{1,2})\D(\d{1,2})", (e.get("date") or "").strip())
    if not m:
        return None
    d = f"{m[1]}-{int(m[2]):02d}-{int(m[3]):02d}"
    roc = re.search(r"第\s*(\d{3})\d{4,}\s*號", e.get("no") or "")
    v = ((versions or [{}])[0] or {}).get("d") or ""
    if roc and int(m[1]) - 1911 != int(roc[1]) and v[:4] == str(int(roc[1]) + 1911):
        return v
    return d


def write_first_approved(products):
    """js 檔 data/prospectus/first-approved.js：{編號: 首次核准日}，網頁在 js/data-fixes.js 之前載入、agent 也 import，全站的上市日用這一份（F117）。"""
    with open(JSON_PATH, encoding="utf-8") as f:
        info = json.load(f)
    out, fixed = {}, []
    for p in products:
        e = info.get(p["id"]) or {}
        if e.get("status") != "ok":
            continue
        d = first_approved((e.get("filing") or {}).get("first") or {}, p.get("versions"))
        if not d:
            continue
        if d != first_approved((e.get("filing") or {}).get("first") or {}, None):
            fixed.append(p["id"])
        out[p["id"]] = d
    with open(APPROVED_PATH, "w", encoding="utf-8") as f:
        f.write("/* data/prospectus/first-approved.js — 自動產生（scripts/fetch_insinfo.py），不要手改。\n"
                " * 各商品的首次核准日＝上市日（保險業公開資訊觀測站「初次送審核准、核備或備查日期」，F117）。 */\n"
                "globalThis.FIRST_APPROVED = {\n" + ",\n".join(f"{json.dumps(k)}: {json.dumps(v)}" for k, v in sorted(out.items())) + "\n};\n")
    fp.log(f"首次核准日 {len(out)} 張；日期跟文號年份對不上、改用條款日期：{'、'.join(fixed) or '無'}")


# 觀測站的條款附件抓不到（網站說檔案不存在）、但銀行網站放了同一份現行條款的：核對過名稱與備查文號，PDF 已放在 data/clauses/insinfo/
BANK_CLAUSE = {"P769": "https://www.esunbank.com/zh-tw/-/media/ESUNBANK/Files/insurance/product/life/global/SHENLIYINGDUOFU/2___.pdf",
               # F109：115-11-16 才備查，觀測站還沒有附件；永豐銀行上架頁的「商品條款」，名稱與台壽字第1152320185號對過
               "P797": "https://bank.sinopac.com/upload/sinopac/spbtBookMark/1a239b3ca4900000ace0.pdf"}


def publish_clauses(db, products):
    """沒有官網條款網址、或官網條款抓不到（clauses.json 的 not_pdf：富邦投資型）的商品：把觀測站的條款 PDF 放到 data/clauses/insinfo/{編號}.pdf（進 git，網站直接開），寫索引。
    PDF 前三頁要看得到商品名稱才放；看不到的列出來，不放。"""
    out, bad, total = {}, [], 0
    with open(os.path.join(fp.ROOT, "data", "clauses", "clauses.json"), encoding="utf-8") as f:
        clauses = json.load(f)
    os.makedirs(PUB_DIR, exist_ok=True)
    for p in products:
        if p.get("src") and clauses.get(p["id"], {}).get("status") != "not_pdf":
            continue
        rows = db.execute("SELECT f.sha256, f.local_path, p.ins_name FROM insinfo_files f JOIN insinfo_products p USING(product_id) "
                          "WHERE product_id=? AND f.label LIKE '%契約條款%' AND f.status='ok'", (p["id"],)).fetchall()
        if len(rows) != 1 and p["id"] in BANK_CLAUSE and os.path.exists(os.path.join(PUB_DIR, p["id"] + ".pdf")):
            out[p["id"]] = f"data/clauses/insinfo/{p['id']}.pdf"
            continue
        if len(rows) != 1:
            bad.append(f"{p['id']} 條款檔 {len(rows)} 份")
            continue
        sha, path, name = rows[0]
        text = "".join(r[0] for r in db.execute("SELECT text FROM pages WHERE sha256=? ORDER BY page LIMIT 3", (sha,)))
        body = open(os.path.join(fp.ROOT, path), "rb").read()
        if not body.startswith(b"%PDF") or key(p["co"], name) not in re.sub(r"[\W_]+", "", unicodedata.normalize("NFKC", text)).replace("臺", "台"):
            bad.append(f"{p['id']} {name}：不是 PDF 或前三頁沒有商品名稱（{path}）")
            continue
        shutil.copyfile(os.path.join(fp.ROOT, path), os.path.join(PUB_DIR, p["id"] + ".pdf"))
        out[p["id"]] = f"data/clauses/insinfo/{p['id']}.pdf"
        total += len(body)
    with open(PUB_JSON, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=0)
        f.write("\n")
    fp.log(f"放進網站 {len(out)} 份，{total / 1048576:.1f} MB；沒放 {len(bad)} 張")
    for b in bad:
        fp.log("  " + b)


def publish_costs(db, products, converted=None):
    """「保險商品成本分析」附件放到 data/clauses/insinfo/{編號}-cost.pdf（進 git，比較表直接開，F89）。
    只放有條款 PDF 的非房貸商品（房貸壽險的比較表不用這份）。附件是 Word 的，用 converted 資料夾裡轉好的
    {編號}-cost.pdf（LibreOffice 轉檔，做法見 docs/architecture/data.md）；沒轉的、只有公式沒有比值表的列出來，不放。"""
    with open(PUB_JSON, encoding="utf-8") as f:
        have = json.load(f)
    n, total, word, empty = 0, 0, [], []
    for p in products:
        if p["id"] not in have or p.get("line") == "mort":
            continue
        rows = db.execute("SELECT local_path FROM insinfo_files WHERE product_id=? AND label LIKE '%成本分析%' AND status='ok'", (p["id"],)).fetchall()
        if len(rows) != 1:
            continue
        with open(os.path.join(fp.ROOT, rows[0][0]), "rb") as f:
            body = f.read()
        if not body.startswith(b"%PDF"):
            pdf = os.path.join(converted or "", p["id"] + "-cost.pdf")
            if not converted or not os.path.exists(pdf):
                word.append(p["id"])
                continue
            text = subprocess.run(["pdftotext", "-raw", pdf, "-"], capture_output=True, check=True).stdout.decode()
            if len(re.findall(r"\d%|\b0\.\d\d\b", text)) < 5:   # 公式那段只會出現一次 1.75%
                empty.append(p["id"])
                continue
            with open(pdf, "rb") as f:
                body = f.read()
        with open(os.path.join(PUB_DIR, p["id"] + "-cost.pdf"), "wb") as f:
            f.write(body)
        n, total = n + 1, total + len(body)
    fp.log(f"成本分析放進網站 {n} 份，{total / 1048576:.1f} MB；Word 沒轉、沒放 {len(word)} 張：{'、'.join(word)}；只有公式、沒放 {len(empty)} 張：{'、'.join(empty)}")


def report(db, products):
    q = lambda s, *a: db.execute(s, a).fetchone()[0]  # noqa: E731
    fp.log("公司  對到／總數  例表商品  附件已下載／列出")
    for co in UIDS:
        n = sum(p["co"] == co for p in products)
        fp.log(f"  {co:12s} {q('SELECT COUNT(*) FROM insinfo_products WHERE co=? AND status=?', co, 'ok'):4d} / {n:<4d}"
               f" {q('SELECT COUNT(DISTINCT c.product_id) FROM insinfo_cv_table c JOIN insinfo_products p USING(product_id) WHERE p.co=?', co):4d}"
               f" {q('SELECT COUNT(*) FROM insinfo_files f JOIN insinfo_products p USING(product_id) WHERE p.co=? AND f.status=?', co, 'ok'):5d}"
               f" / {q('SELECT COUNT(*) FROM insinfo_files f JOIN insinfo_products p USING(product_id) WHERE p.co=?', co)}")
    n, b = db.execute("SELECT COUNT(*), COALESCE(SUM(b),0) FROM (SELECT MAX(bytes) b FROM insinfo_files WHERE status='ok' GROUP BY sha256)").fetchone()
    fp.log(f"不重複附件 {n} 份，{b / 1048576:.1f} MB")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--co", help="只跑這幾家（逗號分隔公司代碼）")
    ap.add_argument("--only-match", action="store_true", help="只找商品代碼")
    ap.add_argument("--no-files", action="store_true", help="不下載附件")
    ap.add_argument("--all-files", action="store_true", help="連公司通用文件和已有官網條款的附件也下載")
    ap.add_argument("--refresh", action="store_true", help="忽略快取，全部重抓")
    ap.add_argument("--build-only", action="store_true", help="不連網，用快取重新解析")
    ap.add_argument("--publish-clauses", action="store_true", help="不連網，把沒有官網條款的商品的條款 PDF 放進 data/clauses/insinfo/")
    ap.add_argument("--first-approved", action="store_true", help="不連網，從 insinfo.json 重寫 data/prospectus/first-approved.js")
    ap.add_argument("--publish-costs", action="store_true", help="不連網，把「保險商品成本分析」的 PDF 附件放進 data/clauses/insinfo/")
    ap.add_argument("--converted", help="--publish-costs 用：Word 附件轉好的 PDF 放在哪個資料夾（{編號}-cost.pdf）")
    a = ap.parse_args()
    if a.first_approved:
        write_first_approved(fp.load_products())
    elif a.publish_costs:
        publish_costs(fp.open_db(), fp.load_products(), a.converted)
    elif a.publish_clauses:
        publish_clauses(fp.open_db(), fp.load_products())
    else:
        run(a)
