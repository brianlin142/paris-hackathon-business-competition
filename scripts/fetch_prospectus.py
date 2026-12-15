#!/usr/bin/env python3
"""商品說明書資料庫：從各公司官網找「保險商品說明書」PDF，下載、抽文字、建索引。

計畫見 docs/plan-商品說明書資料庫.md；欄位說明與覆蓋率見 data/prospectus/README.md。

用法：
  python3 scripts/fetch_prospectus.py               # 全部公司（可重跑、增量：抓過的網頁與 PDF 不重抓）
  python3 scripts/fetch_prospectus.py --co cardif   # 只跑一家
  python3 scripts/fetch_prospectus.py --only P777,P778 --no-find  # 只跑這幾張、只用 manual_sources.json 的網址（官網頁卡住時，F109）
  python3 scripts/fetch_prospectus.py --refresh     # 網頁快取過期重抓（PDF 仍用 sha256 去重）
  python3 scripts/fetch_prospectus.py --build-only  # 不連網，只用已下載的 PDF 重建 db／json

輸出（data/prospectus/）：
  pdf/{co}/{檔名}.pdf   說明書原檔（不進 git）
  prospectus.db         SQLite：docs、product_docs、pages＋pages_fts、fetches（不進 git）
  prospectus.json       {商品編號: {url, file, issue, filing, pages, status, pageOf}}（進 git）
  cache/                網頁快取（不進 git）

規則：同網域間隔 ≥2 秒、遵守 robots.txt、只抓公開檔案、不登入；網站擋的記 blocked 跳過。
需要：python3（標準函式庫）、poppler 的 pdftotext／pdfinfo。
"""
import argparse
import datetime as dt
import hashlib
import html as htmlmod
import json
import os
import re
import sqlite3
import subprocess
import sys
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
import urllib.robotparser

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "prospectus")
PDF_DIR = os.path.join(OUT, "pdf")
CACHE = os.path.join(OUT, "cache")
DB_PATH = os.path.join(OUT, "prospectus.db")
JSON_PATH = os.path.join(OUT, "prospectus.json")
FIELDS_PATH = os.path.join(OUT, "field_keywords.json")
MANUAL_PATH = os.path.join(OUT, "manual_sources.json")
REAL_DATA = os.path.join(ROOT, "real-data.js")

UA = "Mozilla/5.0 (compatible; product-intel-radar-prospectus/1.0)"
DELAY = 2.0
HTML_TTL_DAYS = 7

CO_PREFIX = {
    "cardif": ["法商法國巴黎人壽保險股份有限公司台灣分公司", "法商法國巴黎人壽"],
    "cathay": ["國泰人壽"], "fubon": ["富邦人壽"], "kgi": ["凱基人壽"], "taiwanlife": ["台灣人壽"],
    "nanshan": ["南山人壽"], "aia": ["友邦人壽", "AIA"], "chubb": ["安達人壽"], "farglory": ["遠雄人壽"],
    "firstlife": ["第一金人壽"], "skl": ["新光人壽", "台新人壽"], "tcblife": ["合作金庫人壽"], "transglobe": ["全球人壽"],
}


def log(*a):
    print(*a, file=sys.stderr, flush=True)


def now():
    return dt.datetime.now().strftime("%Y-%m-%d %H:%M:%S")


# ---------------------------------------------------------------- 讀商品
def load_products():
    """real-data.js 套上 js/data-fixes.js 之後的商品（跟網頁看到的一樣：含補的條款網址、F109 新收錄的商品，不含已下架的）。需要 node。"""
    js = ("const vm=require('vm'),fs=require('fs'),c={window:{}};vm.createContext(c);"
          "for(const f of process.argv.slice(1))vm.runInContext(fs.readFileSync(f,'utf8'),c);"
          "process.stdout.write(JSON.stringify(c.window.REAL_DATA.products))")
    out = subprocess.run(["node", "-e", js, REAL_DATA, os.path.join(ROOT, "js", "data-fixes.js")], capture_output=True, text=True, check=True).stdout
    return json.loads(out)


# ---------------------------------------------------------------- HTTP（禮貌抓取）
class _HttpsRedirect(urllib.request.HTTPRedirectHandler):
    """有些官網（富邦）會把 https 轉址到 http://；這裡一律改回 https（本機環境擋 80 埠，而且 https 才安全）。"""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if newurl.startswith("http://"):
            newurl = "https://" + newurl[len("http://"):]
        return super().redirect_request(req, fp, code, msg, headers, newurl)


OPENER = urllib.request.build_opener(_HttpsRedirect)


class Fetcher:
    def __init__(self, offline=False, refresh=False):
        self.offline, self.refresh = offline, refresh
        self.last = {}
        self.robots = {}
        os.makedirs(os.path.join(CACHE, "html"), exist_ok=True)

    def _wait(self, host):
        t = self.last.get(host)
        if t is not None:
            d = DELAY - (time.time() - t)
            if d > 0:
                time.sleep(d)
        self.last[host] = time.time()

    def allowed(self, url):
        p = urllib.parse.urlsplit(url)
        base = f"{p.scheme}://{p.netloc}"
        if base not in self.robots:
            rp = urllib.robotparser.RobotFileParser()
            try:
                self._wait(p.netloc)
                req = urllib.request.Request(base + "/robots.txt", headers={"User-Agent": UA})
                with OPENER.open(req, timeout=30) as r:
                    rp.parse(r.read().decode("utf-8", "ignore").splitlines())
            except Exception:
                rp.parse([])  # 沒有 robots.txt＝不限制
            self.robots[base] = rp
        return self.robots[base].can_fetch(UA, url)

    def get(self, url, binary=False):
        """回傳 (bytes|None, final_url, note)。note 非空代表失敗原因。"""
        if self.offline:
            return None, url, "offline"
        if not self.allowed(url):
            return None, url, "robots.txt 不允許"
        host = urllib.parse.urlsplit(url).netloc
        self._wait(host)
        req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Language": "zh-TW,zh;q=0.9"})
        for attempt in range(3):
            try:
                with OPENER.open(req, timeout=90) as r:
                    body = r.read()
                    final = r.geturl()
                break
            except urllib.error.HTTPError as e:
                return None, url, f"HTTP {e.code}"
            except Exception as e:  # noqa: BLE001 連線被拒、逾時：等一下再試，最多 3 次
                if attempt == 2:
                    return None, url, f"連線失敗：{type(e).__name__}"
                time.sleep(10 * (attempt + 1))
                self.last[host] = time.time()
        if not binary and b"Request Rejected" in body[:400]:
            return None, final, "blocked（網站防火牆拒絕）"
        return body, final, ""

    def page(self, url):
        """抓 HTML（有快取）。回傳 (text|None, final_url, note)。"""
        key = hashlib.sha1(url.encode()).hexdigest()
        path = os.path.join(CACHE, "html", key + ".html")
        meta = path + ".json"
        if os.path.exists(path) and os.path.exists(meta):
            m = json.load(open(meta, encoding="utf-8"))
            age = time.time() - os.path.getmtime(path)
            if self.offline or not self.refresh or age < HTML_TTL_DAYS * 86400:
                return open(path, encoding="utf-8").read(), m["final"], m.get("note", "")
        if self.offline:
            return None, url, "offline"
        body, final, note = self.get(url)
        text = body.decode("utf-8", "ignore") if body else ""
        if body is not None:
            open(path, "w", encoding="utf-8").write(text)
            json.dump({"url": url, "final": final, "note": note, "at": now()}, open(meta, "w", encoding="utf-8"), ensure_ascii=False)
        return (text if body is not None else None), final, note


# ---------------------------------------------------------------- HTML 小工具
def strip_tags(s):
    s = re.sub(r"<script.*?</script>|<style.*?</style>", " ", s, flags=re.S | re.I)
    return " ".join(htmlmod.unescape(re.sub(r"<[^>]+>", " ", s)).split())


def anchors(html, base):
    for m in re.finditer(r"<a\b([^>]*)>(.*?)</a>", html, re.S | re.I):
        hm = re.search(r'href\s*=\s*"([^"]+)"', m.group(1)) or re.search(r"href\s*=\s*'([^']+)'", m.group(1))
        if not hm:
            continue
        href = htmlmod.unescape(hm.group(1)).strip()
        yield urllib.parse.urljoin(base, href), strip_tags(m.group(2)), m.start()


def labeled_pdf_links(html, base, label="說明書", window=400):
    """找標成「…說明書」的 PDF 連結：看連結文字，或連結前面一小段文字的最後一個標籤。"""
    out = []
    for url, text, pos in anchors(html, base):
        if ".pdf" not in url.lower() and "/files/" not in url.lower() and "/File/" not in url:
            continue
        before = strip_tags(html[max(0, pos - window):pos])
        tail = before[-24:]
        hit = label in text or (label in tail and not re.search(r"(條款|DM|摘要|附件)\s*$", tail.split(label)[-1]))
        if hit and "標的" not in text and "附件" not in text and "友善" not in text and "操作指南" not in text:
            out.append(url)
    seen, res = set(), []
    for u in out:
        k = u.split("#")[0]
        if k not in seen:
            seen.add(k)
            res.append(k)
    return res


def page_title(html):
    m = re.search(r"<title[^>]*>(.*?)</title>", html or "", re.S | re.I)
    return strip_tags(m.group(1)) if m else ""


# ---------------------------------------------------------------- 名稱比對
def norm(s):
    # NFKC：PDF 常用「相容表意字」（例如 U+F98E 年、U+F90A 金），外觀一樣但字碼不同，先轉回一般字
    s = unicodedata.normalize("NFKC", htmlmod.unescape(s or ""))
    s = s.replace("（", "(").replace("）", ")").replace("－", "-").replace("–", "-").replace("—", "-")
    s = s.replace("【", "(").replace("】", ")")
    return re.sub(r"\s+", "", s)


def core_name(p):
    n = norm(p["name"])
    for pre in CO_PREFIX.get(p["co"], []):
        if n.startswith(pre):
            n = n[len(pre):]
    return n


def name_variants(p):
    n = core_name(p)
    vs = [n]
    m = re.match(r"^(.*?)(\([^()]*\))+$", n)
    if m and len(m.group(1)) >= 6:
        stripped = m.group(1)
        # 「(乙型)」「(V1)」「(定期給付型)」這類型別要保留；只拿掉通路註記
        if not re.search(r"\((甲|乙|丙|丁)型\)|\(V\d\)", n):
            vs.append(stripped)
    vs2 = []
    for v in vs:
        vs2.append(v)
        v3 = re.sub(r"[-]?定期給付(型)?$", "(定期給付型)", v)
        if v3 != v:
            vs2.append(v3)
    return list(dict.fromkeys(vs2))


def name_in_text(p, text):
    """商品名稱是否出現在文字裡（前面不能緊接著別的商品名用字，避免「享富足」誤中「新享富足」）。"""
    t = norm(text)
    allowed_before = tuple(CO_PREFIX.get(p["co"], [])) + ("人壽", "公司")
    for v in name_variants(p):
        start = 0
        while True:
            i = t.find(v, start)
            if i < 0:
                break
            before = t[max(0, i - 12):i]
            ch = before[-1:] if before else ""
            if not ch or not re.match(r"[一-鿿]", ch) or before.endswith(allowed_before) or ch in "司壽":
                after = t[i + len(v):i + len(v) + 12]
                # 後面緊接著「(乙型)」這類型別就是別張商品；「(BBDPSIL)」這種英數商品代號不算
                if not after.startswith("(") or v.endswith(")") or re.match(r"\([A-Za-z0-9]+\)", after):
                    return v
            start = i + 1
    return None


# ---------------------------------------------------------------- PDF
def pdf_pages(path):
    try:
        out = subprocess.run(["pdftotext", "-layout", "-enc", "UTF-8", path, "-"], capture_output=True, timeout=180).stdout
    except Exception:  # noqa: BLE001
        return []
    pages = unicodedata.normalize("NFKC", out.decode("utf-8", "ignore")).split("\f")
    if pages and not pages[-1].strip():
        pages = pages[:-1]
    return pages


def pdf_npages(path, fallback):
    try:
        out = subprocess.run(["pdfinfo", path], capture_output=True, timeout=60).stdout.decode("utf-8", "ignore")
        m = re.search(r"^Pages:\s+(\d+)", out, re.M)
        if m:
            return int(m.group(1))
    except Exception:  # noqa: BLE001
        pass
    return fallback


ROC = r"(?:中華民國|民國)?\s*(\d{2,3})\s*[年./-]\s*(\d{1,2})\s*月?"


def parse_meta(pages):
    head = "\n".join(pages[:3])
    flat = re.sub(r"[ \t]+", " ", head)
    issue = None
    m = re.search(r"發行(?:年月|日期)\s*[：:]?\s*" + ROC, flat)
    if not m:
        m = re.search(r"(?:中華民國|民國)\s*(\d{2,3})\s*年\s*(\d{1,2})\s*月\s*(?:發行|版)", flat)
    if m:
        issue = f"{int(m.group(1))}-{int(m.group(2)):02d}"
    filing = None
    m = re.search(r"([一-鿿]{1,8}(?:\(\d+\))?[一-鿿]{0,4}字第\s*[0-9A-Za-z]+\s*號)", flat.replace("（", "(").replace("）", ")"))
    if m:
        filing = re.sub(r"^日(?=[金台])", "", re.sub(r"\s+", "", m.group(1)))  # 「…月…日台壽字第…號」的「日」不是文號
    return issue, filing


def is_prospectus(pages):
    head = norm("".join(pages[:2]))
    return "說明書" in head


# ---------------------------------------------------------------- 各公司「去哪裡找」
# finder(products, fx) → {product_id: [(pdf_url, source_page, note)]}，以及全公司共用的候選 [(pdf_url, source_page)]
def code_from_src(src):
    if not src:
        return None
    m = re.search(r"/([A-Za-z0-9_]+?)(?:_Provision)?\.pdf", src)
    return m.group(1) if m else None


def find_cardif(prods, fx):
    per, pool, notes = {}, [], {}
    base = "https://life.cardif.com.tw/a211"
    html, final, note = fx.page(base)
    content_pages = []
    if html:
        content_pages = sorted(set(re.findall(r"investment-product-content\?contentId=-?\d+", html)))
    for cp in content_pages:
        url = "https://life.cardif.com.tw/" + cp
        h, f, n = fx.page(url)
        if not h:
            continue
        for u, text, pos in anchors(h, f):
            if "Vie_SPM_" in u:
                pool.append((u.split("#")[0], url))
    pool = list(dict.fromkeys(pool))
    known = {re.search(r"Vie_SPM_([A-Za-z0-9]+)\.pdf", u).group(1): (u, s) for u, s in pool if re.search(r"Vie_SPM_([A-Za-z0-9]+)\.pdf", u)}
    for p in prods:
        code = code_from_src(p.get("src"))
        if code and code in known:
            per[p["id"]] = [known[code]]
        elif code:
            # 系列頁沒列（例如新上市還沒上專區）→ 試同一資料夾的固定檔名
            per[p["id"]] = [(f"https://life.cardif.com.tw/documents/418719/461863/Vie_SPM_{code}.pdf", "（依條款代碼推得的固定路徑）")]
            notes[p["id"]] = "投資型商品專區沒有列這個商品（可能已停賣或改版），依條款代碼推得的固定路徑也抓不到"
        else:
            notes[p["id"]] = ("沒有條款網址，投資型商品專區也沒有同名商品的說明書" if p["line"] == "inv"
                              else "沒有條款網址；官網只列投資型與保障型商品，這張（多為銀行通路的傳統型）沒有公開說明書")
    return per, pool, notes


CATHAY_CATS = ["investment-va", "investment-vl", "investment-vul", "investment-unit-linked", "savings-refund", "life-caring", "oiu"]


def find_cathay(prods, fx):
    per, pool, notes = {}, [], {}
    listing = {}  # code → (name, cat)
    for cat in CATHAY_CATS:
        url = f"https://www.cathaylife.com.tw/official/content/cathaylife-official/zh-tw/cathaylife/products/{cat}"
        h, f, n = fx.page(url)
        if not h:
            continue
        for u, text, pos in anchors(h, f):
            m = re.search(rf"/products/{cat}/([a-z0-9_]+)\.html", u)
            if m and text:
                listing.setdefault(m.group(1), (text, cat))
    for p in prods:
        cands = []
        code = code_from_src(p.get("src"))
        cat = None
        if code:
            m = re.search(r"/products/([a-z-]+)/[A-Za-z0-9_]+\.pdf", p["src"])
            cat = m.group(1) if m else None
            cands.append((code.lower(), cat))
        for c, (nm, ct) in listing.items():
            if name_in_text(p, nm) and (c, ct) not in cands:
                cands.append((c, ct))
        found = []
        for c, ct in cands:
            if not ct:
                continue
            page = f"https://www.cathaylife.com.tw/official/content/cathaylife-official/zh-tw/cathaylife/products/{ct}/{c}.html"
            h, f, n = fx.page(page)
            links = [u for u in (labeled_pdf_links(h, f) if h else []) if "_instruction" in u or "說明書" in u] or (labeled_pdf_links(h, f) if h else [])
            links = links or ([u for u, t, _ in anchors(h, f) if "_instruction" in u] if h else [])
            for u in links:
                found.append((u, page))
            if not links:
                # 商品頁沒列 → 試固定檔名
                found.append((f"https://www.cathaylife.com.tw/official/content/dam/cathaylife-official/files/products/{ct}/{c.upper()}_instruction.pdf", "（依條款代碼推得的固定路徑）"))
                notes[p["id"]] = f"官網商品頁（{page}）沒有說明書連結；依代碼推得的固定路徑也抓不到（多半沒有這份檔案）"
        if found:
            per[p["id"]] = list(dict.fromkeys(found))
        elif not code:
            notes[p["id"]] = "官網商品列表找不到同名商品"
    return per, pool, notes


FUBON_CATS = ["personal/investing", "selling/Cross-channel", "personal/long-term-saving", "personal/life-refund", "selling/bank", "personal/annuity", "personal/retirement"]


def find_fubon(prods, fx):
    per, pool, notes = {}, [], {}
    pub = "https://www.fubon.com/life/investor/public-info1?c=commodity"
    h, f, n = fx.page(pub)
    codes = {}
    if h:
        for item in nuxt_lists(h):
            for b in (item.get("templateJson") or {}).get("block1s") or []:
                nm = b.get("fileName") or ""
                for c in b.get("hookedProductCode") or []:
                    codes.setdefault(norm(nm), set()).add(c)
    for p in prods:
        cs = set()
        for key, v in codes.items():
            pp = dict(p)
            if core_name(p) == key.replace("富邦人壽", "") or norm(p["name"]) == key:
                cs |= v
        if not cs:
            notes[p["id"]] = "官網「公開資訊／保險商品」清單找不到同名商品代號" + ("（高資產客戶限定商品不公開）" if "高資產" in p["name"] else "")
            continue
        found, pages_seen = [], []
        for c in sorted(cs):
            slug = c.replace("/", "")
            for cat in FUBON_CATS:
                page = f"https://www.fubon.com/life/product/{cat}/{slug}"
                hh, ff, nn = fx.page(page)
                if not hh or "not_found" in ff:
                    continue
                pages_seen.append(ff)
                for u in labeled_pdf_links(hh, ff):
                    found.append((u, page))
                if found:
                    break
        if found:
            per[p["id"]] = list(dict.fromkeys(found))
        elif pages_seen:
            notes[p["id"]] = f"官網商品頁（{pages_seen[0]}）只放條款、DM，沒有商品說明書"
        else:
            notes[p["id"]] = f"找到商品代號 {'/'.join(sorted(cs))}，但官網找不到這個代號的商品頁（可能已停賣或只在通路銷售）"
    return per, pool, notes


def nuxt_lists(h):
    m = re.search(r'<script[^>]*id="__NUXT_DATA__"[^>]*>(.*?)</script>', h, re.S)
    if not m:
        return []
    arr = json.loads(m.group(1))
    memo = {}

    def r(i):
        if i in memo:
            return memo[i]
        v = arr[i]
        if isinstance(v, list):
            if v and isinstance(v[0], str) and v[0] in ("ShallowReactive", "Reactive", "Ref", "ShallowRef"):
                out = r(v[1]) if len(v) > 1 else None
            elif v and isinstance(v[0], str) and v[0] in ("Set", "Map", "Date", "RegExp", "undefined", "NaN", "Infinity", "-Infinity", "BigInt", "null", "EmptyRef", "EmptyShallowRef"):
                out = None
            else:
                memo[i] = out = []
                out.extend(r(x) for x in v)
                return out
        elif isinstance(v, dict):
            memo[i] = out = {}
            for k, x in v.items():
                out[k] = r(x)
            return out
        else:
            out = v
        memo[i] = out
        return out

    d = r(0)
    res = []
    for k, v in ((d or {}).get("data") or {}).items():
        if k.startswith("node-lists-") and isinstance(v, dict):
            res.extend(((v.get("data") or {}).get("contentLists")) or [])
    return res


KGI_CATS = ["life-refund", "annuity-assurance"]


def find_kgi(prods, fx):
    per, pool, notes = {}, [], {}
    titles = None

    def kgi_titles():
        out = {}
        for cat in KGI_CATS:
            url = f"https://www.kgilife.com.tw/zh-tw/product-overview/personal/{cat}"
            h, f, n = fx.page(url)
            if not h:
                continue
            for u, t, _ in anchors(h, f):
                if re.search(rf"/product-overview/personal/{cat}/[a-z0-9-]+$", u):
                    hh, ff, nn = fx.page(u)
                    if hh:
                        out[u] = (page_title(hh), hh, ff)
        return out

    for p in prods:
        found = []
        code = code_from_src(p.get("src"))
        if code:
            m = re.search(r"/product-overview/personal/([a-z-]+)/clause/([a-z0-9-]+)/", p["src"])
            cat = m.group(1) if m else "investment"
            page = f"https://www.kgilife.com.tw/zh-tw/product-overview/personal/{cat}/{code.lower()}"
            h, f, n = fx.page(page)
            if h:
                found += [(u, page) for u in labeled_pdf_links(h, f)]
            if not found and m:
                found.append((p["src"].replace("/clause/", "/copy-of-copy-of-clause/"), "（依條款網址推得的固定路徑）"))
        else:
            if titles is None:
                titles = kgi_titles()
            matched = []
            for u, (t, hh, ff) in titles.items():
                if name_in_text(p, re.split(r"｜| - ", t)[0]):
                    matched.append(u)
                    found += [(x, u) for x in labeled_pdf_links(hh, ff)]
            if not found:
                notes[p["id"]] = (f"官網商品頁（{matched[0]}）只放條款、DM，沒有商品說明書" if matched
                                  else "官網商品列表找不到同名商品")
        if found:
            per[p["id"]] = list(dict.fromkeys(found))
    return per, pool, notes


def find_none(reason):
    def f(prods, fx):
        return {}, [], {p["id"]: reason for p in prods}
    return f


def find_taiwanlife(prods, fx):
    # 說明書網址記在 manual_sources.json（商品頁 /product/{類別}/{代碼} 上的 portal-api/File 連結）。
    # 這裡只寫沒有登錄的原因：投資型的商品頁 2026-12-14 已下架（轉到 /not-found），傳統型依規定沒有說明書。
    notes = {p["id"]: "官網沒有這張的商品頁（2026-12-14 查：已下架，轉到 Not Found），說明書連結拿不到" if p.get("line") == "inv"
             else "傳統型商品沒有保險商品說明書" for p in prods}
    return {}, [], notes


FINDERS = {
    "cardif": find_cardif,
    "cathay": find_cathay,
    "fubon": find_fubon,
    "kgi": find_kgi,
    "taiwanlife": find_taiwanlife,
}
NO_SRC_REASON = "資料庫沒有這家公司的條款網址，尚未建立找說明書的規則（目前只做有條款網址的 5 家；這幾張多為銀行通路商品，官網搜尋找不到公開說明書）"


# ---------------------------------------------------------------- 資料庫
SCHEMA = """
CREATE TABLE IF NOT EXISTS docs(
  sha256 TEXT PRIMARY KEY, co TEXT, title TEXT, issue_ym TEXT, filing_no TEXT,
  doc_url TEXT, source_page TEXT, local_path TEXT, bytes INT, pages INT, fetched_at TEXT);
CREATE TABLE IF NOT EXISTS product_docs(
  product_id TEXT PRIMARY KEY, co TEXT, product_name TEXT, sha256 TEXT, status TEXT, note TEXT, checked_at TEXT);
CREATE TABLE IF NOT EXISTS pages(sha256 TEXT, page INT, text TEXT, PRIMARY KEY(sha256, page));
CREATE VIRTUAL TABLE IF NOT EXISTS pages_fts USING fts5(text, sha256 UNINDEXED, page UNINDEXED, tokenize='trigram');
CREATE TABLE IF NOT EXISTS fetches(url TEXT PRIMARY KEY, sha256 TEXT, note TEXT, fetched_at TEXT);
"""


def open_db():
    os.makedirs(OUT, exist_ok=True)
    db = sqlite3.connect(DB_PATH, timeout=120)
    db.executescript(SCHEMA)
    return db


def safe_name(url):
    tail = urllib.parse.unquote(urllib.parse.urlsplit(url).path.rstrip("/").split("/")[-1])
    if tail.lower() in ("open",) or not tail:
        tail = urllib.parse.unquote(urllib.parse.urlsplit(url).path.rstrip("/").split("/")[-2])
    tail = re.sub(r"[^\w.\-一-鿿]", "_", tail)
    if not tail.lower().endswith(".pdf"):
        tail += ".pdf"
    return tail[:120]


def fetch_doc(db, fx, co, url, source_page):
    """下載一份 PDF（已抓過就用舊的）。回傳 (sha256|None, note)。"""
    row = db.execute("SELECT sha256, note FROM fetches WHERE url=?", (url,)).fetchone()
    if row and row[0]:
        return row[0], ""
    if row and fx.offline:
        return None, row[1]
    body, final, note = fx.get(url, binary=True)
    if body is None or not body.startswith(b"%PDF"):
        note = note or "不是 PDF（可能是錯誤頁或需要登入）"
        db.execute("INSERT OR REPLACE INTO fetches VALUES(?,?,?,?)", (url, None, note, now()))
        db.commit()
        return None, note
    sha = hashlib.sha256(body).hexdigest()
    have = db.execute("SELECT local_path FROM docs WHERE sha256=?", (sha,)).fetchone()
    if not have:
        d = os.path.join(PDF_DIR, co)
        os.makedirs(d, exist_ok=True)
        fn = safe_name(final or url)
        path = os.path.join(d, fn)
        if os.path.exists(path) and hashlib.sha256(open(path, "rb").read()).hexdigest() != sha:
            path = os.path.join(d, f"{os.path.splitext(fn)[0]}_{sha[:8]}.pdf")
        open(path, "wb").write(body)
        index_doc(db, sha, co, url, source_page, path, len(body))
    db.execute("INSERT OR REPLACE INTO fetches VALUES(?,?,?,?)", (url, sha, "", now()))
    db.commit()
    return sha, ""


def index_doc(db, sha, co, url, source_page, path, nbytes):
    pages = pdf_pages(path)
    npages = pdf_npages(path, len(pages))
    issue, filing = parse_meta(pages)
    title = first_title(pages)
    db.execute("INSERT OR REPLACE INTO docs VALUES(?,?,?,?,?,?,?,?,?,?,?)",
               (sha, co, title, issue, filing, url, source_page, os.path.relpath(path, ROOT), nbytes, npages, now()))
    db.execute("DELETE FROM pages WHERE sha256=?", (sha,))
    db.execute("DELETE FROM pages_fts WHERE sha256=?", (sha,))
    for i, t in enumerate(pages, 1):
        db.execute("INSERT INTO pages VALUES(?,?,?)", (sha, i, t))
        db.execute("INSERT INTO pages_fts(text, sha256, page) VALUES(?,?,?)", (t, sha, i))


def first_title(pages):
    for line in (pages[0] if pages else "").splitlines():
        s = norm(line)
        if 6 <= len(s) <= 60 and re.search(r"(保險|壽險)(\(.*\))?$", s) and "公司" not in s[-4:]:
            return s
    return None


# ---------------------------------------------------------------- 欄位 → 頁碼
def load_field_keywords():
    return json.load(open(FIELDS_PATH, encoding="utf-8"))["fields"]


def page_of(db, sha, fields):
    rows = db.execute("SELECT page, text FROM pages WHERE sha256=? ORDER BY page", (sha,)).fetchall()
    pages = [(p, norm(t)) for p, t in rows]
    out = {}
    for key, kws in fields.items():
        hit = None
        for kw in kws:
            k = norm(kw)
            cands = [p for p, t in pages if k in t]
            # 跳過封面（第 1 頁）和目錄頁，除非只有它們命中
            good = [p for p in cands if p != 1 and "目錄" not in dict(pages)[p][:200]]
            pick = (good or cands or [None])[0]
            if pick is not None and (hit is None or pick < hit):
                hit = pick
            if good:
                break
        if hit is not None:
            out[key] = hit
    return out


# ---------------------------------------------------------------- 主流程
def run(args):
    products = load_products()
    if args.co:
        wanted = set(args.co.split(","))
        todo = [p for p in products if p["co"] in wanted]
    else:
        todo = products
    if args.only:
        only = set(args.only.split(","))
        todo = [p for p in todo if p["id"] in only]
    fx = Fetcher(offline=args.build_only, refresh=args.refresh)
    db = open_db()
    manual = json.load(open(MANUAL_PATH, encoding="utf-8")) if os.path.exists(MANUAL_PATH) else {}
    manual = {k: v for k, v in manual.items() if not k.startswith("_")}

    if args.reindex:
        for sha, co, url, sp, path, nb in db.execute("SELECT sha256, co, doc_url, source_page, local_path, bytes FROM docs "
                                                  "WHERE COALESCE(title, '') NOT LIKE '觀測站附件%'").fetchall():  # 觀測站附件由 fetch_insinfo.py 管
            if os.path.exists(os.path.join(ROOT, path)):
                index_doc(db, sha, co, url, sp, os.path.join(ROOT, path), nb)
        db.commit()
        log("已重新抽取所有說明書的文字與發行年月、文號")

    by_co = {}
    for p in todo:
        by_co.setdefault(p["co"], []).append(p)

    for co, prods in by_co.items():
        log(f"== {co}：{len(prods)} 個商品")
        finder = FINDERS.get(co, find_none(NO_SRC_REASON))
        try:
            per, pool, notes = finder(prods, fx) if not (fx.offline or args.no_find) else ({}, [], {})
        except Exception as e:  # noqa: BLE001
            log(f"   {co} 找連結時出錯：{e}")
            per, pool, notes = {}, [], {p["id"]: f"error：找連結時出錯 {type(e).__name__}" for p in prods}
        for pid, m in manual.items():
            if any(p["id"] == pid for p in prods):
                per.setdefault(pid, [])
                per[pid] = [(u, m.get("source_page", "（手動指定）")) for u in m.get("urls", [])] + per[pid]
        for p in prods:
            pid = p["id"]
            if fx.offline:
                old = db.execute("SELECT sha256,status,note FROM product_docs WHERE product_id=?", (pid,)).fetchone()
                if old and old[0]:
                    verify_and_store(db, p, [old[0]], "")
                continue
            cands = per.get(pid, [])
            code = (code_from_src(p.get("src")) or "").lower()
            if code:  # 網址裡就有這張商品代碼的排前面（凱基有商品頁掛錯檔的情形）
                cands = sorted(cands, key=lambda c: code not in c[0].lower())
            shas, errs = [], []
            for url, src_page in cands:
                sha, note = fetch_doc(db, fx, co, url, src_page)
                if sha:
                    shas.append(sha)
                else:
                    errs.append(f"{note}：{url}")
            for url, src_page in pool:  # 公司共用候選：用名稱比對
                if per.get(pid):
                    break
                sha, note = fetch_doc(db, fx, co, url, src_page)
                if sha:
                    shas.append(sha)
            reason = notes.get(pid) or ("；".join(errs[:2]) if errs else ("找不到說明書連結" if not cands else ""))
            verify_and_store(db, p, shas, reason, pool_only=not cands)
            db.commit()  # 每個商品就 commit，不要在下一次下載時還握著寫入鎖（多家同時跑時會互卡）
        db.commit()

    build_json(db, products)
    report(db, products)


def verify_and_store(db, p, shas, reason, pool_only=False):
    pid = p["id"]
    best, why = None, reason
    for sha in dict.fromkeys(shas):
        rows = db.execute("SELECT text FROM pages WHERE sha256=? ORDER BY page LIMIT 3", (sha,)).fetchall()
        pages = [r[0] for r in rows]
        if not is_prospectus(pages):
            why = "下載到的 PDF 不是商品說明書（前兩頁沒有「說明書」字樣）"
            continue
        if not name_in_text(p, "\n".join(pages[:2])):
            why = "下載到的說明書第一頁商品名稱對不上"
            continue
        best = sha
        break
    if not best and pool_only:
        why = reason or "公司說明書清單裡沒有同名商品"  # 只拿全公司清單比名稱：比不到＝沒找到，不算錯
    if best:
        db.execute("INSERT OR REPLACE INTO product_docs VALUES(?,?,?,?,?,?,?)", (pid, p["co"], p["name"], best, "ok", "", now()))
    else:
        status = "error" if why and (why.startswith("下載到的") or why.startswith("error")) else "not_found"
        db.execute("INSERT OR REPLACE INTO product_docs VALUES(?,?,?,?,?,?,?)", (pid, p["co"], p["name"], None, status, why or "找不到說明書", now()))


def build_json(db, products):
    fields = load_field_keywords()
    out = {}
    docs = {r[0]: r for r in db.execute("SELECT sha256, doc_url, local_path, issue_ym, filing_no, pages FROM docs")}
    pages_cache = {}
    for p in products:
        r = db.execute("SELECT sha256, status, note FROM product_docs WHERE product_id=?", (p["id"],)).fetchone()
        if not r:
            out[p["id"]] = {"url": None, "file": None, "issue": None, "filing": None, "pages": None, "status": "not_checked", "pageOf": {}}
            continue
        sha, status, note = r
        if sha and sha in docs:
            d = docs[sha]
            if sha not in pages_cache:
                pages_cache[sha] = page_of(db, sha, fields)
            out[p["id"]] = {"url": d[1], "file": d[2], "issue": d[3], "filing": d[4], "pages": d[5], "status": "ok", "pageOf": pages_cache[sha]}
        else:
            out[p["id"]] = {"url": None, "file": None, "issue": None, "filing": None, "pages": None, "status": status, "note": note, "pageOf": {}}
    json.dump(out, open(JSON_PATH, "w", encoding="utf-8"), ensure_ascii=False, indent=1, sort_keys=True)
    log(f"寫入 {os.path.relpath(JSON_PATH, ROOT)}：{len(out)} 筆")


def report(db, products):
    tot = {}
    for p in products:
        tot.setdefault(p["co"], [0, 0])[1] += 1
    for co, n in db.execute("SELECT co, COUNT(*) FROM product_docs WHERE status='ok' GROUP BY co"):
        if co in tot:
            tot[co][0] = n
    ndocs, nbytes = db.execute("SELECT COUNT(*), COALESCE(SUM(bytes),0) FROM docs").fetchone()
    log("覆蓋率（找到／總數）：")
    for co, (a, b) in sorted(tot.items(), key=lambda x: -x[1][1]):
        log(f"  {co:12s} {a:4d} / {b}")
    log(f"說明書檔案 {ndocs} 份，共 {nbytes / 1048576:.1f} MB")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--co", help="只跑這幾家（逗號分隔公司代碼）")
    ap.add_argument("--only", help="只跑這幾張（逗號分隔商品編號，例如 P777,P778）")
    ap.add_argument("--no-find", action="store_true", help="不爬官網頁，只用 manual_sources.json 的網址（官網頁很慢或卡住時）")
    ap.add_argument("--refresh", action="store_true", help="網頁快取超過 7 天就重抓")
    ap.add_argument("--reindex", action="store_true", help="重新抽取已下載 PDF 的文字與發行年月、文號")
    ap.add_argument("--build-only", action="store_true", help="不連網，只用已下載的 PDF 重建")
    run(ap.parse_args())
