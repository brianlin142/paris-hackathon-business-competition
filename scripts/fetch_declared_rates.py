#!/usr/bin/env python3
"""各公司官網的宣告利率歷史（F147）→ data/market/declared-rates.json

real-data.js 的 rates 只有 5 家、7 個月、只到現售；這裡從各公司宣告利率頁背後的 API 抓每個月、每張商品（含停售、仍在宣告的）的宣告利率，
從 START（預設 2022-01）到最新一個月。

來源（都是官網「宣告利率」頁自己用的 API，不用登入）：
  cathay      國泰  GET  /cathaylifeins/api/DTODBHZ6/getAllByJoinZ5            一次給全部歷史（民國年）
  kgi         凱基  POST /api/client/DeclareInterestList/GetData               清單（每頁 30）；isOIU=true 是 OIU
                    POST /api/client/DeclareInterestHistory/GetData            每張商品的歷史（每頁 30 個月）
  taiwanlife  台壽  POST /portal-api/Rate {rate_type:"A", year, month, page_no} 每月一頁 10 筆
  nanshan     南山  GET  /nanshanlife/portal-api/DeclaredRate/List?year=&month=&page=   每月一頁 10 筆（民國年，Content-Type 要 application/json）
其他公司見 COMPANIES；抓不到的寫在 _meta.missing。

現售／停售：官網不分；用保發中心商品資料庫（data/tii/，另一個 session 抓的）的「未停售」名單比對名稱，對到算現售、
其餘算停售（status_basis 寫明），沒有保發中心資料的公司是 null。

用法：
  python3 scripts/fetch_declared_rates.py                 # 全部（約 1.5 小時；快取在 data/market/cache/rates/）
  python3 scripts/fetch_declared_rates.py --co kgi        # 只抓一家，跟既有的檔合併
  python3 scripts/fetch_declared_rates.py --offline       # 只用快取重建
規則：只存官網印出來的值；同網域間隔 ≥1.2 秒、重試 3 次。
"""
import argparse
from html import unescape
import datetime as dt
import json
import os
import re
import subprocess
import sys
import time
import unicodedata
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "market", "declared-rates.json")            # 網站與小助手：最近 WINDOW 個月，值對齊 _meta.months
OUT_HIST = os.path.join(ROOT, "data", "market", "declared-rates-history.json")  # 2022-01 起全部，{YYYY-MM: 值}
WINDOW = 36
CACHE = os.path.join(ROOT, "data", "market", "cache", "rates")
TII = os.path.join(ROOT, "data", "tii")
START = "2022-01"
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36"
OFFLINE = False
_last = {}


def get(url, cache_name, body=None, form=None, headers=None, max_age_h=20):
    """抓網頁（有快取）。body＝JSON POST、form＝表單 POST。回傳文字或 None。"""
    path = os.path.join(CACHE, cache_name)
    if os.path.exists(path) and (OFFLINE or time.time() - os.path.getmtime(path) < max_age_h * 3600):
        return open(path, encoding="utf-8").read()
    if OFFLINE:
        return None
    host = urllib.parse.urlparse(url).netloc
    hd = {"User-Agent": UA, "Accept": "application/json, text/plain, */*"}
    data = None
    if body is not None:
        data = json.dumps(body).encode()
        hd["Content-Type"] = "application/json"
    elif form is not None:
        data = urllib.parse.urlencode(form).encode()
        hd["Content-Type"] = "application/x-www-form-urlencoded; charset=UTF-8"
        hd["X-Requested-With"] = "XMLHttpRequest"
    hd.update(headers or {})
    for attempt in range(3):
        wait = 1.2 - (time.time() - _last.get(host, 0))
        if wait > 0:
            time.sleep(wait)
        _last[host] = time.time()
        try:
            req = urllib.request.Request(url, headers=hd, data=data)
            with urllib.request.urlopen(req, timeout=40) as r:
                txt = r.read().decode("utf-8", "replace")
            os.makedirs(os.path.dirname(path), exist_ok=True)
            with open(path, "w", encoding="utf-8") as f:
                f.write(txt)
            return txt
        except Exception as e:  # noqa: BLE001
            print(f"  ! {url} {e}（第 {attempt + 1} 次）", file=sys.stderr)
            time.sleep(3 * (attempt + 1))
    return None


def jget(*a, **k):
    t = get(*a, **k)
    try:
        return json.loads(t) if t else None
    except ValueError:
        return None


def months(start=START, end=None):
    """START 到 end（含）的 'YYYY-MM' 清單；end 預設這個月。"""
    end = end or dt.date.today().strftime("%Y-%m")
    y, m = map(int, start.split("-"))
    out = []
    while f"{y:04d}-{m:02d}" <= end:
        out.append(f"{y:04d}-{m:02d}")
        m += 1
        if m > 12:
            y, m = y + 1, 1
    return out


def ym(y, m):
    """民國或西元年＋月 → 'YYYY-MM'"""
    y, m = int(y), int(m)
    if y < 1911:
        y += 1911
    return f"{y:04d}-{m:02d}"


def num(s):
    if s is None:
        return None
    s = str(s).replace("%", "").replace(",", "").strip()
    if s in ("", "-", "--", "－"):
        return None
    try:
        return round(float(s), 4)
    except ValueError:
        return None


def nkey(name):
    """名稱比對用：NFKC、去空白與括號裡的代碼、去公司名前綴的寫法差異。"""
    s = unicodedata.normalize("NFKC", name or "")
    s = re.sub(r"【[^】]*】|\[[^\]]*\]", "", s)
    s = re.sub(r"\((?:險別代號|代碼)?[:：]?(?=[^)]*[A-Z])[A-Z0-9／/_\-、 ]+\)$", "", s)   # 尾端的險種代碼（要有英文字母；「(104)」「(109)」是不同商品，不能去）
    return re.sub(r"\s+", "", s)


class Book:
    """一家公司的結果：products[key] = {name, code?, kind?, rates: {YYYY-MM: rate}, bonus?: {YYYY-MM: rate}}"""

    def __init__(self, co):
        self.co, self.products = co, {}

    def add(self, key, name, month, rate, code=None, kind=None, bonus=None):
        if rate is None or month < START:
            return
        p = self.products.setdefault(key, {"name": name, "rates": {}})
        if code and not p.get("code"):
            p["code"] = code
        if kind and not p.get("kind"):
            p["kind"] = kind
        p["rates"][month] = rate
        if bonus is not None:
            p.setdefault("bonus", {})[month] = bonus


# ---------------- 國泰 ----------------
def cathay():
    b = Book("cathay")
    url = "https://www.cathaylife.com.tw/cathaylifeins/api/DTODBHZ6/getAllByJoinZ5"
    d = jget(url, "cathay/all.json")
    if not d or d.get("returnCode") != 0:
        return b, ["cathay：宣告利率 API 讀不到"]
    kinds = {"001": "利變壽險", "011": "利變年金", "018": "萬能壽險"}
    for x in d["data"]:
        b.add(x["prod_id"], x["prod_name"], ym(x["declare_year"], x["declare_month"]), num(x.get("rate_m")),
              code=x["prod_id"], kind=kinds.get(x.get("prod_classify")), bonus=num(x.get("rate_q")))
    b.source = {"name": "國泰人壽官網宣告利率", "url": "https://www.cathaylife.com.tw/cathaylife/services/rate", "api": url}
    return b, []


# ---------------- 凱基 ----------------
def kgi():
    b, miss = Book("kgi"), []
    base = "https://www.kgilife.com.tw/api/client"
    qs = "?sc_lang=zh-TW&sc_site=kgil-zh-tw"
    plans = {}
    for oiu in ("false", "true"):
        page, total = 1, 1
        while page <= total:
            d = jget(f"{base}/DeclareInterestList/GetData{qs}", f"kgi/list-{oiu}-{page}.json", form={"isOIU": oiu, "page": page, "searchTxt": ""})
            if not d:
                miss.append(f"kgi：清單第 {page} 頁讀不到（OIU={oiu}）")
                break
            total = d.get("PageTotal") or 1
            for x in d.get("InterestData") or []:
                plans[(x["PlanCode"], x.get("ProdType") or "")] = (x["PlanName"], oiu == "true")
            page += 1
    start = START.replace("-", "/") + "/01"
    end = dt.date.today().strftime("%Y/%m/%d")
    for i, ((code, ptype), (name, oiu)) in enumerate(sorted(plans.items())):
        print(f"  kgi {i + 1}/{len(plans)} {code}", file=sys.stderr)
        page, total = 1, 1
        while page <= total:
            d = jget(f"{base}/DeclareInterestHistory/GetData{qs}", f"kgi/hist-{code}-{ptype or '_'}-{page}.json",
                     form={"isModalInit": "true" if page == 1 else "false", "page": page, "planCode": code, "prodType": ptype, "StartDate": start, "EndDate": end})
            if not d:
                miss.append(f"kgi {code}：歷史讀不到")
                break
            total = d.get("PageTotal") or 1
            for x in d.get("InterestData") or []:
                y, m = x["DecalreYM"].split("/")
                b.add(f"{code}|{ptype}" if ptype else code, x["PlanName"], ym(y, m), num(x.get("InterestRate")), code=code,
                      kind="OIU" if oiu else None, bonus=num(x.get("InterestRateAdd")))
            page += 1
    b.source = {"name": "凱基人壽官網宣告利率", "url": "https://www.kgilife.com.tw/zh-tw/product-overview/interest/declare-interest", "api": f"{base}/DeclareInterestHistory/GetData"}
    return b, miss


# ---------------- 台灣人壽 ----------------
def taiwanlife():
    b, miss = Book("taiwanlife"), []
    url = "https://www.taiwanlife.com/portal-api/Rate"
    for mo in months():
        y, m = mo.split("-")
        page, total = 1, 1
        while page <= total:
            d = jget(url, f"taiwanlife/{mo}-{page}.json", body={"item_serno": None, "rate_type": "A", "page_no": page, "subtype": None, "year": y, "month": m},
                     max_age_h=20 if mo >= months()[-2] else 24 * 365)
            if not d:
                miss.append(f"taiwanlife {mo}：第 {page} 頁讀不到")
                break
            total = (d.get("page_info") or {}).get("total_page_size") or 1
            for x in d.get("datas") or []:
                yy, mm = x["date"].split("/")
                b.add(str(x["item_serno"]), x["item_name"], ym(yy, mm), num(x.get("rate")))
            page += 1
        print(f"  taiwanlife {mo}（{total} 頁）", file=sys.stderr)
    b.source = {"name": "台灣人壽官網宣告利率", "url": "https://www.taiwanlife.com/investment-rate-interest-rate", "api": url}
    return b, miss


# ---------------- 南山 ----------------
def nanshan():
    b, miss = Book("nanshan"), []
    base = "https://www.nanshanlife.com.tw/nanshanlife/portal-api/DeclaredRate/List"
    for mo in months():
        y, m = mo.split("-")
        roc = int(y) - 1911
        page, total = 1, 1
        while page <= total:
            d = jget(f"{base}?productId=-1&productType=-1&page={page}&year={roc}&month={int(m)}", f"nanshan/{mo}-{page}.json",
                     headers={"Content-Type": "application/json"}, max_age_h=20 if mo >= months()[-2] else 24 * 365)
            if not d:
                miss.append(f"nanshan {mo}：第 {page} 頁讀不到")
                break
            total = (d.get("page_Info") or {}).get("total_page_size") or 1
            for x in d.get("datas") or []:
                yy, mm = x["date"].split("/")
                mc = re.search(r"【([A-Z0-9]+)】(?!.*【)", x["name"])
                b.add(nkey(x["name"]) + ("|" + mc.group(1) if mc else ""), x["name"], ym(yy, mm), num(x.get("rate")),
                      code=mc.group(1) if mc else None, kind="OIU" if "【OIU】" in x["name"] else None)
            page += 1
        print(f"  nanshan {mo}（{total} 頁）", file=sys.stderr)
    b.source = {"name": "南山人壽官網宣告利率", "url": "https://www.nanshanlife.com.tw/nanshanlife/service-rate-1", "api": base}
    return b, miss


# ---------------- 富邦 ----------------
def fubon():
    """POST /life/api/v1/node/search-rates {nodeId:267, productTemplate, page(從 0), size(最多 2000), startYear…（民國）}；
    每類一個 productTemplate。利變年金的列有 status（新契約／舊契約，宣告利率可能不同），放進商品鍵。"""
    b, miss = Book("fubon"), []
    url = "https://www.fubon.com/life/api/v1/node/search-rates"
    tpl = {"D3-1-G": "利變壽險", "D3-1-B": "萬能壽險", "D3-1-D": "利變年金", "D3-1-F": "投資型年金（年金化）", "D3-1-H": "OIU", "D3-1-A": "貨幣帳戶"}
    sy, sm = START.split("-")
    today = dt.date.today()
    for t, kind in tpl.items():
        page, total = 0, 1
        while page < total:
            d = jget(url, f"fubon/{t}-{page}.json", body={"nodeId": 267, "productTemplate": t, "page": page, "size": 2000, "itemName": None, "item": None,
                                                          "startYear": str(int(sy) - 1911), "startMonth": str(int(sm)), "endYear": str(today.year - 1911), "endMonth": str(today.month)})
            data = (d or {}).get("data")
            if not data:
                miss.append(f"fubon {kind}：第 {page + 1} 頁讀不到")
                break
            total = data.get("totalPages") or 1
            for x in data.get("rateList") or []:
                yy, mm = x["date"].split("/")
                st = x.get("status") if x.get("status") not in (None, "", "-") else None
                k = f"{x['item']}|{st}" if st else x["item"]
                b.add(k, x["itemName"], ym(yy, mm), num(x.get("rate")), code=x["item"], kind=kind)
                if x.get("currency") and k in b.products:   # 只有投資型年金（年金化）那一類有印幣別
                    b.products[k]["cur_site"] = {"NTD": "TWD"}.get(x["currency"], x["currency"])
                if st:
                    b.products[f"{x['item']}|{st}"]["contract"] = st
            page += 1
        print(f"  fubon {kind}（{total} 頁）", file=sys.stderr)
    b.source = {"name": "富邦人壽官網保險利率查詢", "url": "https://www.fubon.com/life/product/quick/interest-rate?c=life-change", "api": url}
    return b, miss


# ---------------- 新光 ----------------
def skl():
    """清單：GET /sklife_web/jsp/SklifeRate.jsp?action=rate（現售）／historicalrate（停售，含停賣日期）&pageSize=&page=；
    每張商品：DeclaredInterestInfo.jsp?product=&ProductSN=&year=西元年（回該年 12 個月，N/A＝當月未銷售或尚未宣告；year 清單在第一次回應裡）。
    官網印開賣、停賣日期，現售／停售直接用（sale_status_from: "官網"）。原台新人壽的商品在「非原新光商品利率」頁，另抓。"""
    b, miss = Book("skl"), []
    base = "https://www.skl.com.tw/sklife_web/jsp"
    roc = lambda s: (lambda m: f"{int(m.group(1)) + 1911:04d}-{m.group(2)}-{m.group(3)}" if m else None)(re.match(r"(\d{2,3})\.(\d{2})\.(\d{2})", s or ""))
    items = {}
    for act in ("rate", "historicalrate"):
        page, total = 1, 1
        while page <= total:
            d = jget(f"{base}/SklifeRate.jsp?action={act}&year=&pageSize=500&page={page}", f"skl/list-{act}-{page}.json")
            if not d:
                miss.append(f"skl：{act} 清單第 {page} 頁讀不到")
                break
            total = (d.get("pageInfo") or {}).get("totalPage") or 1
            for r in d.get("content") or []:
                row = {c["displayText"]: c for c in r["row"]}
                link = row["商品名稱"].get("link") or ""
                q = dict(urllib.parse.parse_qsl(link.lstrip("?")))
                if not q.get("product"):
                    continue
                items[(q["product"], q.get("ProductSN", ""))] = {"name": row["商品名稱"]["value"], "codes": (row.get("核心系統險種代號") or {}).get("value"),
                                                                  "start": roc((row.get("開賣日期") or {}).get("value")), "stop": roc((row.get("停賣日期") or {}).get("value"))}
            page += 1
    first_year = int(START[:4])
    for i, ((prod, sn), it) in enumerate(sorted(items.items())):
        print(f"  skl {i + 1}/{len(items)} {prod}", file=sys.stderr)
        key = f"{prod}|{sn}"
        d = jget(f"{base}/DeclaredInterestInfo.jsp?type=&product={prod}&ProductSN={sn}&year=", f"skl/{prod}-{sn}.json")
        if not d or not d.get("content"):
            miss.append(f"skl {prod}：宣告利率讀不到")
            continue
        c0 = d["content"][0]
        years = sorted(int(y["key"]) for y in c0.get("year") or [] if int(y["key"]) >= first_year)
        pages = [c0] + [((jget(f"{base}/DeclaredInterestInfo.jsp?type=&product={prod}&ProductSN={sn}&year={y}", f"skl/{prod}-{sn}-{y}.json",
                               max_age_h=20 if y >= dt.date.today().year - 1 else 24 * 365) or {}).get("content") or [{}])[0] for y in years if y != dt.date.today().year]
        for c in pages:
            for r in c.get("datas") or []:
                if "row" not in r:
                    continue
                v = {x["displayText"]: x["value"] for x in r["row"]}
                yy, mm = v["宣告年月"].split("/")
                b.add(key, it["name"], ym(yy, mm), num(v.get("利率")), code=prod)
        if key in b.products:
            b.products[key].update({"codes": it["codes"], "sale": [it["start"], it["stop"]]})
            b.products[key]["sale_status"] = "停售" if it["stop"] and it["stop"] <= dt.date.today().isoformat() else "現售"
    miss += skl_taishin(b)
    b.source = {"name": "新光人壽官網各項利率", "url": "https://www.skl.com.tw/91d9af4914.html", "api": f"{base}/DeclaredInterestInfo.jsp",
                "also": {"name": "非原新光商品利率（原台新人壽商品宣告利率 PDF）", "url": TS_PAGE}}
    return b, miss


TS_PAGE = "https://www.skl.com.tw/1cc841ac17.html"
TS_LABEL = {"宣告利率(年利率)%": None, "換算宣告年利率%": "指標變額型（換算年利率）"}   # 月利率、市場價值調整係數不收


def get_pdf(url, cache_name):
    """下載 PDF 到快取（二進位），回本機路徑或 None。"""
    path = os.path.join(CACHE, cache_name)
    if os.path.exists(path) and (OFFLINE or time.time() - os.path.getmtime(path) < 20 * 3600):
        return path
    if OFFLINE:
        return None
    host = urllib.parse.urlparse(url).netloc
    wait = 1.2 - (time.time() - _last.get(host, 0))
    if wait > 0:
        time.sleep(wait)
    _last[host] = time.time()
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=60) as r:
            data = r.read()
    except Exception as e:  # noqa: BLE001
        print(f"  ! {url} {e}", file=sys.stderr)
        return None
    if not data.startswith(b"%PDF"):
        return None
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as f:
        f.write(data)
    return path


def pdf_rows(path):
    """pdftotext -bbox 的字（含座標）依頁、依列分組 → [[(xMin, xMax, 字), …], …]（由上而下、由左而右）。"""
    html = subprocess.run(["pdftotext", "-bbox", path, "-"], capture_output=True, text=True).stdout
    out = []
    for pg in html.split("<page ")[1:]:
        ws = [(float(a), float(b_), (float(c) + float(d)) / 2, unescape(t)) for a, c, b_, d, t in
              re.findall(r'<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">(.*?)</word>', pg)]
        ws.sort(key=lambda w: (w[2], w[0]))
        line, y = [], None
        for w in ws:
            if y is not None and abs(w[2] - y) > 3:
                out.append(sorted((a, b_, t) for a, b_, _, t in line))
                line = []
            if not line:
                y = w[2]
            line.append(w)
        if line:
            out.append(sorted((a, b_, t) for a, b_, _, t in line))
    return out


def skl_taishin(b):
    """新光官網「非原新光商品利率」頁的兩份 PDF（當年度、2025 年 12 月以前），表格：Num 商品名稱 Product 標籤 1～12 月。
    一張商品有兩條序列（如 SPIA/VA＋MVA）時，名稱印在兩列中間那行。商品鍵加 TS| 前綴，保發中心比對用「台新人壽」名單。"""
    miss = []
    page = get(TS_PAGE, "taishin/page.html", max_age_h=20) or ""
    links = []
    for href in re.findall(r'href="\s*([^"]+?\.pdf)\s*"', page):
        u = urllib.parse.unquote(href)
        if "台新人壽各商品" in u:
            links.append(urllib.parse.quote(urllib.parse.urljoin(TS_PAGE, u), safe=":/()?=&_.-"))
    if not links:
        return ["skl 原台新人壽商品：找不到宣告利率 PDF 連結"]
    for i, u in enumerate(dict.fromkeys(links)):   # 頁面順序：當年度在前
        path = get_pdf(u, f"taishin/{i}.pdf")
        if not path:
            miss.append(f"skl 原台新人壽商品：{urllib.parse.unquote(u.rsplit('/', 1)[-1])} 下載失敗")
            continue
        rows = pdf_rows(path)
        label_re = re.compile(r"^(宣告利率\(年利率\)%|宣告月利率%|換算宣告年利率%|市場價值調整係數宣告)$")
        num_re = re.compile(r"^-?\d+(?:\.\d+)?%?$")
        blocks = []   # 每個表頭一塊：{months, rows:[(name, code, label, [(x 中心, 值)])]}
        for j, ws in enumerate(rows):
            hm = [(re.match(r"(\d{4})年(\d{1,2})月$", w[2]), w) for w in ws]
            hm = [(m, w) for m, w in hm if m]
            if len(hm) >= 2:
                blocks.append({"months": [ym(m.group(1), m.group(2)) for m, _ in hm], "rows": []})
                continue
            li = next((k for k, w in enumerate(ws) if label_re.match(w[2])), None)
            if li is None or li == 0 or not blocks:
                continue
            code = ws[li - 1][2]
            head = [w[2] for w in ws[:li - 1]]
            name = head[1] if len(head) >= 2 and head[0].isdigit() else None
            if not name:   # 名稱在上一列或下一列（一張商品兩條序列時）
                for k in (j - 1, j + 1, j - 2, j + 2):
                    t = [w[2] for w in rows[k]] if 0 <= k < len(rows) else []
                    if len(t) == 2 and t[0].isdigit():
                        name = t[1]
                        break
            toks = [((w[0] + w[1]) / 2, w[2]) for w in ws[li + 1:] if num_re.match(w[2])]
            blocks[-1]["rows"].append((name, code, ws[li][2], toks))
        last = {}   # 欄數 → 上一頁的欄位置（各頁版面相同）
        for bl in blocks:
            mos = bl["months"]
            full = [r[3] for r in bl["rows"] if len(r[3]) == len(mos)]
            if full:
                anchors = last[len(mos)] = [sorted(r[i][0] for r in full)[len(full) // 2] for i in range(len(mos))]   # 各欄中位數位置
            elif len(mos) in last:   # 這一頁沒有整列都有值的商品：用前一頁同欄數的位置
                anchors = last[len(mos)]
            else:
                if any(r[3] for r in bl["rows"]):
                    miss.append(f"skl 原台新人壽商品：{mos[0][:4]} 年有一頁對不到欄位")
                continue
            gap = (anchors[-1] - anchors[0]) / max(len(anchors) - 1, 1)
            for name, code, label, toks in bl["rows"]:
                if not name or label not in TS_LABEL:
                    continue
                kind = TS_LABEL[label]
                key = f"TS|{code}" + ("|IVL" if kind else "")
                for x, v in toks:
                    i = min(range(len(anchors)), key=lambda c: abs(anchors[c] - x))
                    if abs(anchors[i] - x) <= gap / 2:
                        b.add(key, name, mos[i], num(v), code=code, kind=kind or "原台新人壽商品")
                if key in b.products:
                    b.products[key]["tii_co"] = "taishin"
    return miss


# ---------------- 友邦 ----------------
def aia():
    """POST /zh-tw/api.CreditRate（表單 product_code=&year=&month=&pageindex=）→ datas[{productCode, productName, rateCode, rateTime, rateValue}]，每頁 10 筆。"""
    b, miss = Book("aia"), []
    url = "https://www.aia.com.tw/zh-tw/api.CreditRate"
    for mo in months():
        y, m = mo.split("-")
        page, total = 1, 1
        while page <= total:
            d = jget(url, f"aia/{mo}-{page}.json", form={"product_code": "", "year": y, "month": int(m), "pageindex": page},
                     max_age_h=20 if mo >= months()[-2] else 24 * 365)
            if not d or not d.get("success"):
                miss.append(f"aia {mo}：第 {page} 頁讀不到")
                break
            total = (d.get("supplyData") or {}).get("pageCount") or 1
            for x in d.get("datas") or []:
                yy, mm = x["rateTime"].split("/")[:2]
                b.add(x.get("rateCode") or x["productCode"], x["productName"], ym(yy, mm), num(x.get("rateValue")), code=x["productCode"])
            page += 1
    b.source = {"name": "友邦人壽官網宣告利率", "url": "https://www.aia.com.tw/zh-tw/help-and-support/interest-rate", "api": url}
    return b, miss


# ---------------- 遠雄 ----------------
def farglory():
    """POST /showInterestRateDate.html（表單 QryYear＝民國年、QryMonth）→ interestRates[{planCode3, planDesc, rateCode, year, month, interestRates, loanRates}]，一個月一次拿完。"""
    b, miss = Book("farglory"), []
    url = "https://www.fglife.com.tw/showInterestRateDate.html"
    ref = {"Referer": "https://www.fglife.com.tw/IRTableA.html"}
    for mo in months():
        y, m = mo.split("-")
        d = jget(url, f"farglory/{mo}.json", form={"QryYear": int(y) - 1911, "QryMonth": int(m)}, headers=ref,
                 max_age_h=20 if mo >= months()[-2] else 24 * 365)
        if not d or "interestRates" not in d:
            miss.append(f"farglory {mo}：讀不到")
            continue
        for x in d["interestRates"]:
            b.add(x.get("rateCode") or x["planCode3"], x["planDesc"], ym(x["year"], x["month"]), num(x.get("interestRates")), code=x["planCode3"])
    b.source = {"name": "遠雄人壽官網利率專區", "url": "https://www.fglife.com.tw/IRTableA.html", "api": url}
    return b, miss


# ---------------- 全球 ----------------
TG_KEY = "d64c8a19669945759fbfdf336263929a"   # 2026-12 官網 js/config.js 的 sessionKey（MediaAPI key），每次先重讀


def transglobe():
    """POST /api/mediaAPI {API_ID:"98cd…", session_key, params:[{year},{month}]} → datas[{code, name, year, month, rate, rateType}]。
    rateType 2＝宣告利率、10＝分期定額保險金利率（只收 2）。名稱尾端「-停售商品」是官網自己標的停售，記成 sale_status。"""
    b, miss = Book("transglobe"), []
    url = "https://www.transglobe.com.tw/api/mediaAPI"
    cfg = get("https://www.transglobe.com.tw/js/config.js", "transglobe/config.js", max_age_h=20) or ""
    m = re.search(r"sessionKey\s*=\s*'([0-9a-f]{32})'", cfg)
    key = m.group(1) if m else TG_KEY
    stopped = set()
    for mo in months():
        y, mm = mo.split("-")
        d = jget(url, f"transglobe/{mo}.json", body={"API_ID": "98cd795c40564bcfad2605653b9046c3", "session_key": key,
                                                     "params": [{"year": y}, {"month": mm}]},
                 headers={"Referer": "https://www.transglobe.com.tw/other-interestrate.html"},
                 max_age_h=20 if mo >= months()[-2] else 24 * 365)
        if not d or d.get("isSuccess") != "Y":
            miss.append(f"transglobe {mo}：{(d or {}).get('errorMessage') or '讀不到'}")
            continue
        for x in d.get("datas") or []:
            if (x.get("rateType") or "").strip() != "2":
                continue
            name = x["name"].strip()
            if name.endswith("-停售商品"):
                name = name[: -len("-停售商品")]
                stopped.add(x["code"])
            pc = re.search(r"\(([A-Z0-9/]+)\)$", name)
            b.add(x["code"], name, ym(x["year"], x["month"]), num(x.get("rate")), code=pc.group(1) if pc else x["code"])
    for k in stopped & set(b.products):
        b.products[k]["sale_status"] = "停售"
    b.source = {"name": "全球人壽官網宣告利率", "url": "https://www.transglobe.com.tw/other-interestrate.html", "api": url}
    return b, miss


# ---------------- 第一金 ----------------
def firstlife():
    """商品清單在 /FirstWeb/ProductRateChange 頁面裡的 {"text": "名稱 代號", "value": "代號"}；
    每張 GET /FirstWeb/ProductRateChange/{代號}/{起YYYYMM}/{迄YYYYMM} → [{date(毫秒，台北時間月初), name, rate}]。"""
    b, miss = Book("firstlife"), []
    base = "https://www.firstlife.com.tw/FirstWeb/ProductRateChange"
    page = get(base, "firstlife/list.html", max_age_h=20) or ""
    opts = re.findall(r'\{"text":\s*"([^"]+)",\s*"value":\s*"([^"]+)"\}', page)
    opts = [(t, v) for t, v in opts if re.search(r"[\u4e00-\u9fff]", t)]   # 同一頁還有年、月下拉選單（純數字），只留商品
    if not opts:
        return b, ["firstlife：頁面裡找不到商品清單"]
    lo, hi = START.replace("-", ""), months()[-1].replace("-", "")
    for i, (text, code) in enumerate(opts, 1):
        print(f"  firstlife {i}/{len(opts)} {code}", file=sys.stderr)
        d = jget(f"{base}/{code}/{lo}/{hi}", f"firstlife/{code}.json", max_age_h=20)
        if d is None:
            miss.append(f"firstlife {code}：讀不到")
            continue
        name = re.sub(r"\s+" + re.escape(code) + r"$", "", text).strip()
        for x in d:
            t = dt.datetime.fromtimestamp(x["date"] / 1000, dt.timezone(dt.timedelta(hours=8)))
            b.add(code, x.get("name") or name, f"{t.year:04d}-{t.month:02d}", num(x.get("rate")), code=code)
    b.source = {"name": "第一金人壽官網利率變動型商品宣告利率", "url": base, "api": base + "/{代號}/{起}/{迄}"}
    return b, miss


# ---------------- 元大 ----------------
def yuanta():
    """GET /api/api/interest-rate → result[{Year, Month, Rate, ContractId, Contract}]，一次拿完全部歷史（官網 Nuxt 頁面用的同一支）。"""
    b = Book("yuanta")
    url = "https://www.yuantalife.com.tw/api/api/interest-rate"
    d = jget(url, "yuanta/interest-rate.json", max_age_h=20)
    if not d or not isinstance(d.get("result"), list):
        return b, ["yuanta：讀不到"]
    for x in d["result"]:
        code = (x.get("ContractId") or "").strip()
        b.add(code, (x.get("Contract") or "").strip(), ym(x["Year"], x["Month"]), num(x.get("Rate")), code=code)
    b.source = {"name": "元大人壽官網宣告利率", "url": "https://www.yuantalife.com.tw/products/investment-center/rate?tab=declared", "api": url}
    return b, []


# ---------------- 法巴 ----------------
def cardif():
    """法巴沒有現售的利變商品；官網「利率看板 > 歷史利率查詢」只有貨幣帳戶宣告利率（投資型保單的貨幣帳戶，依幣別）。
    POST /B2B/InterestsRate/SearchRateRecord（表單 RateType=MADI、CurSys=空白＝全部幣別、ReferenceDate=YYYY/MM、ShowPageIndex）→ ResponseData[{CurSys, Rate, ReferenceStartDate}]。"""
    b, miss = Book("cardif"), []
    url = "https://my.cardif.com.tw/B2B/InterestsRate/SearchRateRecord"
    for mo in months():
        page, total = 1, 1
        while page <= total:
            d = jget(url, f"cardif/{mo}-{page}.json",
                     form={"RateType": "MADI", "CurSys": "", "ReferenceDate": mo.replace("-", "/"), "ShowPageIndex": page, "TagType": 1},
                     max_age_h=20 if mo >= months()[-2] else 24 * 365)
            if not d or not d.get("ExecuteResult"):
                miss.append(f"cardif {mo}：第 {page} 頁讀不到")
                break
            total = (d.get("PageInfo") or {}).get("TotalPage") or 0
            for x in d.get("ResponseData") or []:
                cur = (x.get("CurSys") or "").strip()
                start = (x.get("ReferenceStartDate") or mo.replace("-", "/")).split("/")
                b.add(f"MADI|{cur}", f"貨幣帳戶宣告利率（{cur}）", ym(start[0], start[1]), num(x.get("Rate")), code=cur, kind="貨幣帳戶")
            page += 1
    b.source = {"name": "法國巴黎人壽利率看板（歷史利率查詢）", "url": "https://my.cardif.com.tw/B2B/InterestsRate/Index", "api": url}
    return b, miss


COMPANIES = {"cathay": cathay, "kgi": kgi, "taiwanlife": taiwanlife, "nanshan": nanshan, "fubon": fubon, "skl": skl, "aia": aia,
             "farglory": farglory, "transglobe": transglobe, "firstlife": firstlife, "yuanta": yuanta, "cardif": cardif}
CO_NAME = {"cathay": "國泰人壽", "kgi": "凱基人壽", "taiwanlife": "台灣人壽", "nanshan": "南山人壽", "fubon": "富邦人壽", "skl": "新光人壽",
           "aia": "友邦人壽", "chubb": "安達人壽", "farglory": "遠雄人壽", "firstlife": "第一金人壽", "tcblife": "合作金庫人壽",
           "transglobe": "全球人壽", "pru": "保誠人壽", "allianz": "安聯人壽", "yuanta": "元大人壽", "cardif": "法巴人壽", "taishin": "台新人壽"}


# ---------------- 現售／停售（保發中心商品資料庫） ----------------
PREFIX = [("法商法國巴黎人壽", "cardif"), ("英屬百慕達商友邦人壽", "aia"), ("友邦人壽", "aia"), ("英屬百慕達商安達人壽", "chubb"), ("安達人壽", "chubb"),
          ("國泰人壽", "cathay"), ("凱基人壽", "kgi"), ("中國人壽", "kgi"), ("台灣人壽", "taiwanlife"), ("南山人壽", "nanshan"), ("富邦人壽", "fubon"), ("新光人壽", "skl"),
          ("遠雄人壽", "farglory"), ("第一金人壽", "firstlife"), ("合作金庫人壽", "tcblife"), ("合庫人壽", "tcblife"), ("全球人壽", "transglobe"),
          ("保誠人壽", "pru"), ("安聯人壽", "allianz"), ("元大人壽", "yuanta"), ("台新人壽", "taishin")]


def short(n):
    """比對現售用的名稱：去公司名、去「(第N次部分變更)」、NFKC、去空白與代碼。"""
    s = nkey(n)
    s = re.sub(r"[(（]第[0-9一二三四五六七八九十]+次部分變更[)）]", "", s)
    for pre, _co in PREFIX:
        if s.startswith(pre):
            return s[len(pre):]
    return re.sub(r"^.{0,12}?人壽", "", s)


def keys(n):
    """比對現售的兩層鍵：①去括號、破折號、空白（「(定期給付型)」＝「-定期給付型」）；②再把「增額」拿掉、「壽險」當「保險」
    （官網與保發中心對同一張商品的寫法差異，如凱基「終身壽險」／保發中心「終身保險」）。商品名號（品牌名）仍須相同。"""
    k1 = re.sub(r"[()（）\[\]【】\-－—–_\s、,，]", "", short(n))
    return k1, k1.replace("增額", "").replace("壽險", "保險")


def tii_on_sale():
    """回 {公司代碼: set(short 名稱)}（保發中心標示「未停售」的）；沒有資料回 None。"""
    try:
        site = json.load(open(os.path.join(TII, "tii-products.json"), encoding="utf-8"))
        other = json.load(open(os.path.join(TII, "tii-not-in-site.json"), encoding="utf-8"))
    except (OSError, ValueError):
        return None
    names = {}
    def co_of(n):
        n = nkey(n)
        return next((co for pre, co in PREFIX if n.startswith(pre)), None)
    for p in (site.get("products") or {}).values():
        if p.get("status") == "未停售":
            for v in p.get("versions") or [{"name": p.get("tii_name")}]:
                if v.get("name") and co_of(v["name"]):
                    names.setdefault(co_of(v["name"]), set()).update(keys(v["name"]))
    for p in other.get("products") or []:
        if p.get("name") and co_of(p["name"]):
            names.setdefault(co_of(p["name"]), set()).update(keys(p["name"]))
    return names


# 沒收進來的公司與原因（2026-12-19 逐家查過官網）
NOT_COVERED = {
    "tcblife": "合作金庫人壽官網利率看板的查詢介面（/api/rate/declared-rate）對程式存取回應 Access Denied；依規則不繞過，只能到官網手動查詢",
    "chubb": "安達人壽官網只公布當月投資型保單貨幣帳戶宣告利率，沒有利率變動型商品的宣告利率歷史",
    "pru": "保誠人壽以分紅保單為主，保發中心資料庫沒有現售的利率變動型商品，官網也沒有宣告利率歷史頁",
    "allianz": "安聯人壽以投資型保單為主，保發中心資料庫沒有現售的利率變動型商品",
}


CUR_WORDS = [("美元", "USD"), ("美金", "USD"), ("澳幣", "AUD"), ("澳元", "AUD"), ("人民幣", "CNY"), ("日圓", "JPY"), ("日幣", "JPY"), ("日元", "JPY"),
             ("歐元", "EUR"), ("英鎊", "GBP"), ("紐幣", "NZD"), ("加幣", "CAD"), ("港幣", "HKD"), ("南非幣", "ZAR"), ("外幣", "FX")]   # FX＝名稱只寫「外幣」，幣別未載明
CUR_CODE = {"US$": "USD", "NT$": "TWD", "AUD": "AUD", "CAD": "CAD", "CNY": "CNY", "EUR": "EUR", "GBP": "GBP", "HKD": "HKD", "JPY": "JPY", "NZD": "NZD", "ZAR": "ZAR",
            "USD": "USD", "TWD": "TWD", "RMB": "CNY"}


def cur_of(p):
    if p.get("cur_site"):
        return p.pop("cur_site")
    if p.get("kind") == "貨幣帳戶":
        c = (p.get("code") or "").strip().upper()
        return CUR_CODE.get(c) or next((v for w, v in CUR_WORDS if w in p["name"]), None) or ("TWD" if "臺幣" in p["name"] or "台幣" in p["name"] else None)
    return next((v for w, v in CUR_WORDS if w in p["name"]), "TWD")


def med(xs):
    xs = sorted(xs)
    n = len(xs)
    return None if not n else round(xs[n // 2] if n % 2 else (xs[n // 2 - 1] + xs[n // 2]) / 2, 4)


def summary(slim, win):
    """市場頁用：各公司每月宣告利率中位數（美元、新臺幣利變商品，不含貨幣帳戶），與現售／停售張數。"""
    out = {"usd": {}, "twd": {}, "count": {}}
    for co, c in slim.items():
        ps = [p for p in c["products"].values() if p.get("kind") != "貨幣帳戶"]
        for key, cur in (("usd", "USD"), ("twd", "TWD")):
            g = [p for p in ps if p.get("cur") == cur]
            if g:
                out[key][co] = {"med": [med([p["v"][i] for p in g if p["v"][i] is not None]) for i in range(len(win))],
                                "n": [sum(1 for p in g if p["v"][i] is not None) for i in range(len(win))]}
        out["count"][co] = {"現售": sum(1 for p in ps if p.get("status") == "現售"), "停售": sum(1 for p in ps if p.get("status") == "停售"),
                            "未知": sum(1 for p in ps if not p.get("status")), "貨幣帳戶": len(c["products"]) - len(ps),
                            "宣告中": sum(1 for p in ps if p.get("declaring"))}
    return out


def main():
    global OFFLINE
    ap = argparse.ArgumentParser()
    ap.add_argument("--offline", action="store_true")
    ap.add_argument("--co", default="")
    args = ap.parse_args()
    OFFLINE = args.offline
    old = {}
    if os.path.exists(OUT):
        old = json.load(open(OUT, encoding="utf-8")).get("companies", {})
    out, missing = dict(old) if args.co else {}, []
    for co, fn in COMPANIES.items():
        if args.co and co not in args.co.split(","):
            continue
        book, miss = fn()
        missing += miss
        out[co] = {"name": CO_NAME[co], "source": getattr(book, "source", None), "products": book.products}
    tii = tii_on_sale()
    all_m = sorted({m for c in out.values() for p in c["products"].values() for m in p["rates"]})
    latest = all_m[-1] if all_m else None
    for co, c in out.items():
        for p in c["products"].values():
            on = tii.get(p.pop("tii_co", None) or co) if tii else None
            p["rates"] = dict(sorted(p["rates"].items()))
            if p.get("bonus"):
                p["bonus"] = dict(sorted(p["bonus"].items()))
            p["last"] = max(p["rates"])
            p["declaring"] = p["last"] == latest
            if p.get("kind") == "貨幣帳戶":   # 投資型保單的貨幣帳戶利率，不是一張商品，沒有現售／停售
                p["status"] = None
            elif p.get("sale_status"):   # 官網自己標示的停售（新光的開賣／停賣日期、全球的「停售商品」）
                p["status"], p["status_from"] = p.pop("sale_status"), "官網"
            else:
                p["status"] = None if on is None else ("現售" if any(k in on for k in keys(p["name"])) else "停售")
                if on is not None:
                    p["status_from"] = "保發中心"
        c["n"] = len(c["products"])
        c["latest"] = max((p["last"] for p in c["products"].values()), default=None)
    meta = {
        "built": dt.datetime.now().strftime("%Y-%m-%d %H:%M"), "start": START, "latest": latest,
        "note": "各公司官網宣告利率頁的一手資料（%）。rates＝{YYYY-MM: 宣告利率}；bonus＝特定年度加值利率（有印才有）；declaring＝最新一個月還在宣告；"
                "kind＝官網的商品分類（貨幣帳戶＝投資型保單的貨幣帳戶利率，依幣別）；"
                "status＝現售／停售：官網自己標示的（新光的開賣／停賣日期、全球的「停售商品」）status_from＝官網，"
                "其餘依保發中心商品資料庫「未停售」名單比對名稱，status_from＝保發中心；兩者都沒有是 null。",
        "status_basis": "保發中心保險商品查詢資料庫（data/tii/，2026-12-19 抓取）" if tii else None,
        "companies": sorted(out), "missing": missing,
        "not_covered": {co: {"name": CO_NAME[co], "reason": r} for co, r in NOT_COVERED.items() if co not in out},
    }
    for c in out.values():
        for p in c["products"].values():
            p["cur"] = cur_of(p)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT_HIST, "w", encoding="utf-8") as f:
        json.dump({"_meta": meta, "companies": out}, f, ensure_ascii=False, separators=(",", ":"))
    win = months(end=latest)[-WINDOW:] if latest else []
    slim = {}
    for co, c in out.items():
        ps = {}
        for k, p in c["products"].items():
            v = [p["rates"].get(m) for m in win]
            if not any(x is not None for x in v):
                continue   # 最近 36 個月都沒有宣告（早就停止宣告的停售商品）只留在歷史檔
            q = {x: p[x] for x in ("name", "code", "kind", "cur", "status", "status_from", "sale", "last", "declaring", "codes") if p.get(x) is not None}
            q["v"] = v
            if p.get("bonus"):
                q["bonus"] = [p["bonus"].get(m) for m in win]
            ps[k] = q
        slim[co] = {"name": c["name"], "source": c["source"], "n": len(ps), "n_all": c["n"], "latest": c["latest"], "products": ps}
    smeta = dict(meta, months=win, history_file="data/market/declared-rates-history.json",
                 cur_basis="cur＝幣別：官網有印幣別的用官網（富邦投資型年金、各家貨幣帳戶）；其餘依商品名稱（有「美元」「澳幣」「人民幣」「日圓」等字樣），名稱只寫「外幣」的記 FX（幣別未載明），都沒寫的當新臺幣。名稱判斷不是官網欄位。",
                 summary=summary(slim, win))
    smeta["note"] = meta["note"].replace("rates＝{YYYY-MM: 宣告利率}", "v＝對齊 _meta.months 的宣告利率（null＝當月沒有宣告），完整 2022 年起的資料在 history_file")
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump({"_meta": smeta, "companies": slim}, f, ensure_ascii=False, separators=(",", ":"))
    n = sum(c["n"] for c in out.values())
    print(f"宣告利率 {len(out)} 家、{n} 張商品，{START}～{latest}；歷史 {os.path.getsize(OUT_HIST) // 1024} KB、"
          f"網站用 {sum(c['n'] for c in slim.values())} 張 {os.path.getsize(OUT) // 1024} KB")
    for m in missing:
        print("  缺：", m)


if __name__ == "__main__":
    main()
