#!/usr/bin/env python3
"""各公司官網公布的分紅保單紅利實現率（F147）→ data/market/dividend-realization.json

依「人身保險業辦理分紅人壽保險商品業務應注意事項」第七點，有賣分紅保單的公司每年宣告紅利後，要在官網公布
可分配紅利、分配予要保人之比率與紅利實現率（＝實際發放紅利 ÷ 銷售時建議書的最可能紅利）。各家放的位置與格式都不同：

  fubon       富邦  分紅相關資訊頁 /life/product/quick/dividendproduct/<slug>（伺服器端產生，__NUXT_DATA__ 裡的 HTML 表格）
                    一張商品一頁：年度保單紅利、終期保單紅利…，新商品 3 年、舊商品 10 年
  cathay      國泰  資訊公開 → 分紅保單資訊揭露，5 份 PDF（都是停售的舊商品）；實現率依年期×投保年齡×性別×保單年度一格一格列，
                    只有最新一個分紅年度有（112 年起才揭露實現率）
  nanshan     南山  GET /nanshanlife/portal-api/ParticipatingDividendProduct → 每張商品每年一份 PDF，說明欄「紅利實現率為 60%」
  taiwanlife  台壽  資訊公開 → 分紅保單紅利，一份 PDF，前面是 112～114 年度的總表（每列一張商品）
  kgi         凱基  分紅保單專區查詢表單：POST /api/client/ParticipatingPolicy/GetProductQueryInfo（繳費年期、宣告年度）
                    與 GetProductData（要頁面上的表單驗證碼）→ HTML，依紅利種類×投保年齡×保單年度列實現率
  skl         新光  資訊公開 → 分紅保單紅利，一份 PDF（只有最新一年，舊版檔名已下架）
  chubb       安達  分紅專區頁連到的「分紅保單紅利揭露」PDF，一張商品一份，紅利宣告年度 113～115
友邦、遠雄、第一金、全球的資訊公開寫明沒有分紅保單（NOT_COVERED，附原文）。

年度：各家寫法不同（富邦「保單分紅年度 2025」＝2026 年 6 月起適用；新光「民國 115 年」＝115 年 5 月起適用；凱基「紅利宣告年度 115」）。
統一成 宣告年＝宣告後開始適用的西元年，換算依據寫在各公司 source.year_rule，原文寫法留在每年的 label。

用法：
  python3 scripts/fetch_dividend_realization.py               # 全部（凱基逐一查詢，約 30 分鐘；快取在 data/market/cache/dividend/）
  python3 scripts/fetch_dividend_realization.py --co kgi      # 只抓一家，跟既有的檔合併
  python3 scripts/fetch_dividend_realization.py --offline     # 只用快取重建
規則：只存官網印出來的值；同網域間隔 ≥1.2 秒、重試 3 次；網站擋就停，不繞過。
"""
import argparse
import datetime as dt
from html import unescape
import http.cookiejar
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
OUT = os.path.join(ROOT, "data", "market", "dividend-realization.json")
CACHE = os.path.join(ROOT, "data", "market", "cache", "dividend")
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36"
OFFLINE = False
_last = {}
_jar = http.cookiejar.CookieJar()
_opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(_jar))

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fetch_declared_rates import CO_NAME, keys, nkey, tii_on_sale  # noqa: E402  （名稱比對、保發中心現售名單共用）


GAP = {"www.pcalife.com.tw": 2.0}   # 保誠同時抓太快會回 429


def fetch(url, cache_name, form=None, headers=None, binary=False, max_age_h=20 * 24):
    """抓網頁或檔案（有快取；紅利一年才更新一次，快取預設 20 天）。form＝表單 POST。回傳文字／bytes 或 None。"""
    path = os.path.join(CACHE, cache_name)
    if os.path.exists(path) and (OFFLINE or time.time() - os.path.getmtime(path) < max_age_h * 3600):
        return open(path, "rb").read() if binary else open(path, encoding="utf-8").read()
    if OFFLINE:
        return None
    host = urllib.parse.urlparse(url).netloc
    hd = {"User-Agent": UA, "Accept": "*/*"}
    data = None
    if form is not None:
        data = urllib.parse.urlencode(form).encode()
        hd["Content-Type"] = "application/x-www-form-urlencoded; charset=UTF-8"
        hd["X-Requested-With"] = "XMLHttpRequest"
    hd.update(headers or {})
    for attempt in range(3):
        wait = GAP.get(host, 1.2) - (time.time() - _last.get(host, 0))
        if wait > 0:
            time.sleep(wait)
        _last[host] = time.time()
        try:
            with _opener.open(urllib.request.Request(url, headers=hd, data=data), timeout=60) as r:
                raw = r.read()
            if binary and not raw.startswith(b"%PDF"):   # 被限流時（429／503）有的網站仍回 200，內容是 HTML
                raise ValueError("回應不是 PDF")
            os.makedirs(os.path.dirname(path), exist_ok=True)
            with open(path, "wb") as f:
                f.write(raw)
            return raw if binary else raw.decode("utf-8", "replace")
        except Exception as e:  # noqa: BLE001
            print(f"  ! {url} {e}（第 {attempt + 1} 次）", file=sys.stderr)
            time.sleep(3 * (attempt + 1))
    return None


def pdf_text(cache_name):
    path = os.path.join(CACHE, cache_name)
    return subprocess.run(["pdftotext", "-layout", path, "-"], capture_output=True, text=True).stdout if os.path.exists(path) else ""


def pct(s):
    """'105%' → 105；'>100%' → None（文字照存）；'不適用'、'NA' → None"""
    m = re.fullmatch(r"\s*(\d+(?:\.\d+)?)\s*%\s*", s or "")
    return float(m.group(1)) if m else None


def roc(y):
    y = int(y)
    return y + 1911 if y < 1911 else y


def clean(s):
    return re.sub(r"\s+", "", unicodedata.normalize("NFKC", s or ""))


class Book:
    """一家公司的結果：products[key] = {name, code?, cur?, book?, url?, years: {decl: {...}}}"""

    def __init__(self, co, source):
        self.co, self.source, self.products, self.missing = co, source, {}, []

    def year(self, key, name, decl, **kw):
        p = self.products.setdefault(key, {"name": name, "years": {}})
        y = p["years"].setdefault(str(decl), {})
        for k, v in kw.items():
            if v is not None:
                y[k] = v
        return p, y


def kind_entry(text, extra=None):
    """一種紅利一年的值：{rate, text}（rate 是數字；不適用／>100% 只有 text）"""
    e = {"text": text}
    v = pct(text)
    if v is not None:
        e["rate"] = v
    if extra:
        e.update(extra)
    return e


def grid_entry(cells):
    """一格一格的實現率 → {min, max, n, cells}（cells 是原表的每一格）"""
    vals = [c["rate"] for c in cells if c.get("rate") is not None]
    e = {"cells": cells, "n": len(cells)}
    if vals:
        e["min"], e["max"] = min(vals), max(vals)
        if e["min"] == e["max"]:
            e["rate"] = e["min"]
    texts = sorted({c["text"] for c in cells if c.get("rate") is None})
    if texts:
        e["other"] = texts
    return e


# ---------------- 富邦 ----------------
FB_BASE = "https://www.fubon.com/life/product/quick/dividendproduct"


def nuxt(html):
    m = re.search(r'id="__NUXT_DATA__"[^>]*>(.*?)</script>', html or "", re.S)
    if not m:
        return []
    return json.loads(m.group(1))


def html_cells(t):
    rows = []
    for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", t, re.S):
        rows.append([clean(unescape(re.sub(r"<[^>]+>", "", td))) for td in re.findall(r"<t[dh][^>]*>(.*?)</t[dh]>", tr, re.S)])
    return rows


def fubon():
    b = Book("fubon", {"name": "富邦人壽 分紅相關資訊", "url": f"{FB_BASE}?c=rate1",
                       "year_rule": "富邦頁面注意事項：保單分紅年度 Y 年的紅利實現率適用保單週年日在 (Y+1) 年 6 月 1 日至 (Y+2) 年 5 月 31 日的保單，宣告年＝Y+1"})
    d = nuxt(fetch(f"{FB_BASE}?c=rate1", "fubon/list.html"))
    R = lambda v: d[v] if isinstance(v, int) and v < len(d) else v  # noqa: E731
    items = [{k: R(v) for k, v in x.items()} for x in d if isinstance(x, dict) and set(x) >= {"productCode", "productName", "slug"}]
    if not items:
        b.missing.append("fubon：清單頁沒有讀到商品")
        return b
    for it in items:
        slug, url = it["slug"], f"{FB_BASE}/{it['slug']}"
        dd = nuxt(fetch(url, f"fubon/{slug}.html"))
        RR = lambda v: dd[v] if isinstance(v, int) and v < len(dd) else v  # noqa: E731
        secs = [x for x in dd if isinstance(x, dict) and "content_1" in x and "productCode" in x]
        key = f"fubon|{slug}"
        p = b.products.setdefault(key, {"name": it["productName"], "code": it["productCode"].replace(" ", ""), "url": url, "years": {}})
        notes = []
        for s in secs:
            title = clean(RR(s.get("title")) or "").rstrip("：:")
            html = RR(s["content_1"]) or ""
            rows = html_cells(html)
            yr = next((r for r in rows if r and r[0] == "保單分紅年度"), None)
            rt = next((r for r in rows if r and r[0].startswith("紅利實現率")), None)
            if not (yr and rt):
                txt = clean(unescape(re.sub(r"<[^>]+>", "", html)))
                if txt:
                    notes.append(f"{title}：{txt}")
                continue
            kind = "annual" if "年度" in title else "terminal" if "終期" in title else None
            for y, v in zip(yr[1:], rt[1:]):
                if not re.fullmatch(r"\d{4}", y):
                    continue
                decl = int(y) + 1
                yy = p["years"].setdefault(str(decl), {"label": f"保單分紅年度 {y}"})
                yy.setdefault("kinds", {})[title] = kind_entry(v)
                if kind == "annual":
                    yy["annual"] = yy["kinds"][title]
                elif kind == "terminal":
                    yy["terminal"] = yy["kinds"][title]
        if notes:
            p["notes"] = notes
        if not p["years"]:
            b.missing.append(f"fubon：{it['productName']} 頁面沒有實現率表")
    return b


# ---------------- 國泰 ----------------
CT_PAGE = "https://www.cathaylife.com.tw/official/laws-policies/public-info/info-insurance"
CT_BASE = "https://www.cathaylife.com.tw/official/content/dam/cathaylife-official/files/laws-policies/public-info/insurance/participating-policy/"
CT_FILES = [("Jinjiafu.pdf", "國泰人壽金佳福分紅保單"), ("Jinjiahong.pdf", "國泰人壽金佳鴻分紅保單"),
            ("After_2006.pdf", "國泰人壽幸福一生分紅保單(95/01/01以後投保)"), ("Before2006.pdf", "國泰人壽幸福一生分紅保單(95/01/01以前投保)"),
            ("Dajidali.pdf", "幸福人壽大吉大利分紅保單")]


def cathay():
    b = Book("cathay", {"name": "國泰人壽 資訊公開 → 保險商品 → 分紅保單資訊揭露", "url": CT_PAGE,
                        "year_rule": "國泰文件：「本公司發單年度與分紅年度皆指該年度 5 月 1 日至次年度之 4 月 30 日」，保單分紅年度 Y（民國）的紅利於 Y+1 年 5 月 1 日起給付，宣告年＝Y+1+1911"})
    b.source["history"] = "官網的 PDF 檔名固定、每年覆蓋，只有最新宣告年；網際網路檔案館只有 2026 年 8 月的存檔（同一版）"
    page = fetch(CT_PAGE, "cathay/page.html") or ""
    for fn, label in CT_FILES:
        url = CT_BASE + fn
        if not fetch(url, f"cathay/{fn}", binary=True):
            b.missing.append(f"cathay：{fn} 下載失敗")
            continue
        t = pdf_text(f"cathay/{fn}")
        if fn not in page and page:
            b.missing.append(f"cathay：{fn} 已不在資訊公開頁上（仍可下載）")
        name = re.search(r"\n\s*\d+\.\s*(\S+?)於\s*\d+\s*年", t)
        maint = re.search(r"維護日期：\s*民國\s*(\d+)\s*年\s*(\d+)\s*月\s*(\d+)\s*日", t)
        key = f"cathay|{fn[:-4]}"
        p = b.products.setdefault(key, {"name": label, "url": url, "years": {}})
        if name:
            p["product"] = name.group(1)
        if maint:
            p["doc_date"] = f"{roc(maint.group(1))}-{int(maint.group(2)):02d}-{int(maint.group(3)):02d}"
        sec2 = t.split("二、", 1)[1].split("三、", 1)[0] if "二、" in t else ""
        fy = re.search(r"保單分紅年度：\s*(\d+)\s*年", sec2)
        if not fy:
            b.missing.append(f"cathay：{fn} 找不到保單分紅年度")
            continue
        y = int(fy.group(1))
        if "紅利實現率" not in sec2:   # 112 年以前的文件只有紅利金額（金佳福、金佳鴻停在 105、101 年）
            p["note"] = f"文件最新的保單分紅年度是 {y} 年，只有紅利金額；國泰自 112 年起才揭露紅利實現率"
            continue
        yy = p["years"].setdefault(str(y + 1 + 1911), {"label": f"保單分紅年度 {y} 年"})
        amt = re.search(r"可分配紅利為\s*([\d,]+)\s*元", sec2)
        if amt:
            yy["distributable"] = {"text": f"{amt.group(1)} 元", "value": int(amt.group(1).replace(",", "")), "unit": "元"}
        ratio = re.search(r"分配予要保人比例：\s*(\d+)%", sec2)
        if ratio:
            yy["ratio"] = int(ratio.group(1))
        part = sec2.split("紅利實現率", 1)[1] if "紅利實現率" in sec2 else ""
        cells = []
        for blk in re.split(r"年期：", part)[1:]:
            term = re.match(r"\s*(\d+)\s*年期", blk)
            ages = re.findall(r"(\d+)\s*歲", blk.split("\n性別")[0] if "性別" in blk else blk[:300])
            if not term or not ages:
                continue
            for m in re.finditer(r"^\s*(\d+)\s*\((\d+)\s*年\)\s+(.+)$", blk, re.M):
                vals = re.findall(r">?\d+%|不適用|-", m.group(3))
                if len(vals) != 2 * len(ages):
                    continue
                for i, v in enumerate(vals):
                    c = {"term": f"{term.group(1)}年期", "age": int(ages[i // 2]), "sex": "男" if i % 2 == 0 else "女",
                         "py": int(m.group(1)), "issue": f"{m.group(2)}年", "text": v}
                    if pct(v) is not None:
                        c["rate"] = pct(v)
                    cells.append(c)
        if cells:
            yy["annual"] = grid_entry(cells)
            yy["grid"] = "年期×投保年齡×性別×保單年度（發單年度）"
        else:
            b.missing.append(f"cathay：{fn} {y} 年沒有讀到實現率表")
    return b


# ---------------- 南山 ----------------
NS_API = "https://www.nanshanlife.com.tw/nanshanlife/portal-api/ParticipatingDividendProduct"
NS_PAGE = "https://www.nanshanlife.com.tw/nanshanlife/about-public-info-product"
NS_FROM = 112   # 112 年度起才有紅利實現率（之前的檔只有紅利金額）


def nanshan():
    b = Book("nanshan", {"name": "南山人壽 資訊公開 → 保險商品 → 分紅保單紅利", "url": NS_PAGE, "api": NS_API,
                         "year_rule": "南山文件只寫「保單分紅年度：Y」與資料日期 Y 年 12 月 31 日（會計年度，曆年制），紅利於次年宣告，宣告年＝Y+1+1911（文件未載明適用區間，依會計年度推定）"})
    js = fetch(NS_API, "nanshan/products.json", headers={"Content-Type": "application/json", "Accept": "application/json"})
    try:
        prods = json.loads(js)["datas"]
    except (TypeError, ValueError, KeyError):
        b.missing.append("nanshan：商品清單 API 沒有回應")
        return b
    for x in prods:
        key = f"nanshan|{x['id']}"
        p = b.products.setdefault(key, {"name": x["name"], "years": {}})
        for yf in x.get("year_files") or []:
            y = int(yf["year"])
            if y < NS_FROM:
                continue
            fid = yf["files"].rsplit("/", 1)[-1]
            if not fetch(yf["files"], f"nanshan/{fid}.pdf", binary=True, headers={"Content-Type": "application/json"}):
                b.missing.append(f"nanshan：{x['name']} {y} 年檔案下載失敗")
                continue
            t = pdf_text(f"nanshan/{fid}.pdf")
            yy = p["years"].setdefault(str(y + 1 + 1911), {"label": f"保單分紅年度：{y}", "url": yf["files"]})
            cur = re.search(r"幣別：\s*(\S+)", t)
            if cur:
                p["cur_text"] = cur.group(1)
            kinds = sorted(set(re.findall(r"紅利類別：\s*(\S+)", t)))
            if kinds:
                yy["types"] = kinds
            flat = clean(t)   # clean() 做 NFKC：全形「，」會變半形「,」
            m = re.search(r"(\d+)年度可分配紅利(?:盈餘)?約為([\d.,]*\d)(百萬|千元|萬|元)?[^,，。]*?[,，]分配予要保人比率為(\d+)%[,，]紅利實現率為([^。,，]+?)。", flat)
            if m:
                yy["distributable"] = {"text": f"約{m.group(2)}{m.group(3) or ''}", "value": float(m.group(2).replace(",", "")), "unit": m.group(3) or ""}
                yy["ratio"] = int(m.group(4))
                yy["annual"] = kind_entry(m.group(5))
            else:
                m2 = re.search(r"紅利實現率為([^。,，]+?)。", flat)
                if m2:
                    yy["annual"] = kind_entry(m2.group(1))
                else:
                    b.missing.append(f"nanshan：{x['name']} {y} 年沒有讀到紅利實現率")
    return b


# ---------------- 台灣人壽 ----------------
TL_PAGE = "https://www.taiwanlife.com/AboutUs-public-info-info-insurance"
TL_FILE = "https://www.taiwanlife.com/portal-api/File/25417"


def taiwanlife():
    b = Book("taiwanlife", {"name": "台灣人壽 資訊公開 → 保險商品 → 分紅保單紅利", "url": TL_PAGE, "file": TL_FILE,
                            "year_rule": "台壽總表註1：保單分紅年度 Y（民國）的紅利分配適用區間為 Y+1 年 1 月 1 日起（台幣／外幣分紅(114)帳為 Y+1 年 6 月 1 日起），宣告年＝Y+1+1911"})
    if not fetch(TL_FILE, "taiwanlife/dividend.pdf", binary=True):
        b.missing.append("taiwanlife：分紅保單紅利 PDF 下載失敗")
        return b
    t = pdf_text("taiwanlife/dividend.pdf")
    maint = re.search(r"維護日期：\s*(\d+)/(\d+)/(\d+)", t)
    if maint:
        b.source["doc_date"] = f"{roc(maint.group(1))}-{maint.group(2)}-{maint.group(3)}"
    blocks = re.split(r"保單分紅年度\s*:\s*(\d+)\s*年", t)
    for i in range(1, len(blocks), 2):
        y, body = int(blocks[i]), blocks[i + 1]
        if "紅利實現率" not in body[:1500]:
            break   # 總表之後是各商品的紅利金額表
        body = body.split("各分紅人壽保險商品資訊")[0]
        unit = re.search(r"\((新台幣千元|[^)]*元)\)", body)
        notes = re.findall(r"註\d\s*:\s*(.+?)(?=\n註\d|\Z)", body, re.S)
        for m in re.finditer(r"^\s*(\d+)\s+(\S+?帳)\s+\(([^)]+)\)(\S+?)\s+([\d,]+|NA|-)\s+(\d+)%\s+(\S+)\s*$", body, re.M):
            codes = m.group(3).replace(" ", "")
            key = f"taiwanlife|{codes.split('/')[0]}"
            p = b.products.setdefault(key, {"name": m.group(4), "code": codes, "book": m.group(2), "years": {}})
            yy = p["years"].setdefault(str(y + 1 + 1911), {"label": f"保單分紅年度 : {y}年"})
            if m.group(5) not in ("NA", "-"):
                yy["distributable"] = {"text": f"{m.group(5)} 千元", "value": int(m.group(5).replace(",", "")), "unit": unit.group(1) if unit else "新台幣千元"}
            yy["ratio"] = int(m.group(6))
            yy["annual"] = kind_entry(m.group(7))
        if notes and str(y + 1 + 1911) not in b.source.setdefault("notes", {}):
            b.source["notes"][str(y + 1 + 1911)] = [re.sub(r"\s+", "", n) for n in notes]
    if not b.products:
        b.missing.append("taiwanlife：PDF 總表沒有讀到任何一列")
    return b


# ---------------- 凱基 ----------------
KG_PAGE = "https://www.kgilife.com.tw/zh-tw/Product-Overview/Participating-Policy/Participating-Policy-Declared-Interest"
KG_API = "https://www.kgilife.com.tw/api/client/ParticipatingPolicy/"
KG_Q = "?sc_lang=zh-TW&sc_site=kgil-zh-tw"
KG_FROM = 112   # 宣告年度 112 起（之前的也有，但實現率揭露自 112 年起才是法定項目；要更早改這裡）


def kgi_parse(html):
    """GetProductData 的 HTML → [(紅利種類, 投保年齡, 保單年度, 實現率文字, 宣告日)]"""
    out = []
    tabs = re.findall(r'<a[^>]*class="tab[ "][^>]*data-target="(Tab_div_\d+)"[^>]*>\s*<h3[^>]*>([^<]+)</h3>', html)
    names = {k: v.strip() for k, v in tabs}
    parts = re.split(r'<div class="tab_content"[^>]*role="(Tab_div_\d+)"[^>]*>', html)
    for i in range(1, len(parts), 2):
        kind, body = names.get(parts[i], parts[i]), parts[i + 1]
        ages = [a.strip() for a in re.findall(r'<h3 class="tab__title">\s*(\d+歲)\s*</h3>', body)]
        blocks = re.split(r"紅利宣告日：", body)[1:]
        for j, blk in enumerate(blocks):
            day = re.match(r"\s*([^<]+?)\s*<", blk)
            age = ages[j] if j < len(ages) else None
            for tb in re.findall(r"<tbody>(.*?)</tbody>", blk, re.S):
                for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", tb, re.S):   # 資料列帶 class（<tr class="h-69">）
                    tds = [clean(unescape(re.sub(r"<[^>]+>", "", x))) for x in re.findall(r"<td[^>]*>(.*?)</td>", tr, re.S)]
                    if len(tds) >= 2 and re.fullmatch(r"\d+", tds[0]) and ("%" in tds[1] or tds[1] in ("不適用", "-")):
                        out.append((kind, age, int(tds[0]), tds[1], day.group(1).replace(" ", "") if day else None))
    note = re.search(r"本商品於(\d+)年紅利宣告年度可分配紅利金額為([^，。<]+)，分配予要保人之比例為(\d+)%", re.sub(r"\s+", "", html))
    return out, note


def kgi():
    b = Book("kgi", {"name": "凱基人壽 分紅保單專區 → 紅利宣告", "url": KG_PAGE, "api": KG_API + "GetProductData",
                     "year_rule": "凱基分紅保單專區：每一會計年度終了（12 月 31 日）計算，於次年 5 月 1 日宣告，適用保單週年日在宣告當年 5 月 1 日至次年 4 月 30 日的保單；"
                                  "查詢表單的年度是「紅利宣告年度」Y（民國），宣告年＝Y+1911"})
    page = fetch(KG_PAGE, "kgi/page.html", max_age_h=0 if not OFFLINE else 10 ** 6) or ""
    tok = re.search(r'name="__RequestVerificationToken"[^>]*value="([^"]+)"', page)
    items = re.findall(r'class="dropdown-item"[^>]*data-value="([^"]+)"[^>]*data-prod-type="([^"]+)"', page)
    if not items:
        b.missing.append("kgi：查詢頁沒有讀到商品清單")
        return b
    for name, typ in dict.fromkeys(items):
        name = unescape(name)
        safe = re.sub(r"[^\w]", "_", name)
        qi = fetch(KG_API + "GetProductQueryInfo" + KG_Q, f"kgi/q_{safe}.json", form={"type": typ, "productName": name})
        try:
            q = json.loads(qi)
        except (TypeError, ValueError):
            b.missing.append(f"kgi：{name} 查不到繳費年期與宣告年度")
            continue
        key = f"kgi|{name}"
        p = b.products.setdefault(key, {"name": name, "years": {}, "type": typ})
        p["pay_terms"] = q.get("PaymentTermList") or []
        for yr in q.get("DeclaredYearList") or []:
            if int(yr) < KG_FROM:
                continue
            for term in q.get("PaymentTermList") or []:
                cn = f"kgi/d_{safe}_{term}_{yr}.html"
                if not OFFLINE and not os.path.exists(os.path.join(CACHE, cn)) and not tok:
                    b.missing.append("kgi：查詢頁沒有表單驗證碼")
                    return b
                html = fetch(KG_API + "GetProductData" + KG_Q, cn,
                             form={"type": typ, "productName": name, "paymentTerm": term, "declaredYear": yr,
                                   "__RequestVerificationToken": tok.group(1) if tok else ""}, headers={"Referer": KG_PAGE})
                if not html:
                    continue
                rows, note = kgi_parse(html)
                if not rows:
                    continue
                yy = p["years"].setdefault(str(int(yr) + 1911), {"label": f"紅利宣告年度 {yr}"})
                day = next((r[4] for r in rows if r[4]), None)
                if day:
                    yy["declared"] = day
                for kind, age, py, txt, _d in rows:
                    if "比率表" in kind:   # 英式分紅的「分紅保額比率表」是 X%／Y%／Z% 比率，不是實現率
                        continue
                    c = {"pay": f"{term}年", "age": age, "py": py, "text": txt}
                    if pct(txt) is not None:
                        c["rate"] = pct(txt)
                    yy.setdefault("_cells", {}).setdefault(kind, []).append(c)
                if note:
                    ny = str(int(note.group(1)) + 1911)
                    p["years"].setdefault(ny, {"label": f"紅利宣告年度 {note.group(1)}"})
                    amt = note.group(2)
                    num = re.search(r"([\d.,]+)(百萬|千|萬)?元", amt)
                    p["years"][ny]["distributable"] = {"text": amt, "value": float(num.group(1).replace(",", "")) if num else None, "unit": (num.group(2) or "") + "元" if num else ""}
                    p["years"][ny]["ratio"] = int(note.group(3))
        for yy in p["years"].values():
            cells = yy.pop("_cells", None)
            if not cells:
                continue
            yy["kinds"] = {k: grid_entry(v) for k, v in cells.items()}
            yy["grid"] = "繳費年期×投保年齡×保單年度"
            main = next((k for k in ("年度紅利", "增額分紅保額") if k in yy["kinds"]), None)
            if main:
                yy["annual"] = yy["kinds"][main]
                if main != "年度紅利":
                    yy["main"] = main
        p["years"] = {k: v for k, v in p["years"].items() if v.get("kinds") or v.get("distributable")}
    return b


# ---------------- 新光 ----------------
SK_PAGE = "https://www.skl.com.tw/65732b6f14.html"
SK_FILE = "https://www.skl.com.tw/sklife_resource/leap_do/dataOpenInfo/product/%E5%88%86%E7%B4%85%E4%BF%9D%E5%96%AE%E7%B4%85%E5%88%A9_202604.pdf"


def skl():
    b = Book("skl", {"name": "新光人壽 資訊公開 → 保險商品 → 分紅保單紅利", "url": SK_PAGE, "file": SK_FILE,
                     "year_rule": "新光分紅商品專區：經董事會核定後在每年 4 月 30 日前宣告，適用下個紅利年度（5 月 1 日至隔年 4 月 30 日）；文件的「保單分紅年度：民國 Y 年」即宣告年，宣告年＝Y+1911"})
    b.source["history"] = "官網只放最新一年的檔（檔名帶年月），舊年度的檔名回 404，網際網路檔案館也沒有存檔，所以只有最新宣告年"
    if not fetch(SK_FILE, "skl/dividend.pdf", binary=True):
        b.missing.append("skl：分紅保單紅利 PDF 下載失敗（檔名含年月，可能已換新版，請到資訊公開頁確認）")
        return b
    t = pdf_text("skl/dividend.pdf")
    maint = re.search(r"資料日期：\s*(\d+)\s*年\s*(\d+)\s*月", t)
    if maint:
        b.source["doc_date"] = f"{roc(maint.group(1))}-{int(maint.group(2)):02d}"
    pending = re.search(r"故無相關訊息揭露：(.+?)\n\s*\n\s*\n", t, re.S)
    if pending:
        b.source["not_yet"] = [clean(x) for x in re.findall(r"-\s*(.+)", pending.group(1))]
    for blk in re.split(r"（\s*[一二三四五六七八九十○〇]+(?:\s*[一二三四五六七八九十○〇])*\s*）\s*險\s*種\s*名\s*稱\s*：", t)[1:]:
        name = clean(blk.split("\n", 1)[0])
        code = re.search(r"\(([A-Z0-9/]+)\)$", name)
        y = re.search(r"保單分紅年度：\s*民國\s*(\d+)\s*年", blk)
        if not y:
            continue
        key = f"skl|{code.group(1) if code else name}"
        p = b.products.setdefault(key, {"name": re.sub(r"\([A-Z0-9/]+\)$", "", name), "code": code.group(1) if code else None, "years": {}})
        if not p["code"]:
            p.pop("code")
        sale = [m.group(0) for m in (re.search(r"本險於[^。]+。", clean(blk)), re.search(r"本表適用於[^。]+。", clean(blk))) if m]
        if sale:
            p["sale"] = "".join(sale).replace(",", "，")   # 原文的註；同名商品（富貴長紅 SX／SY…）靠這句區分
        yy = p["years"].setdefault(str(roc(y.group(1))), {"label": f"保單分紅年度：民國 {y.group(1)} 年"})
        amt = re.search(r"可分配紅利盈餘：\s*([\d,]+)\s*(千元|元)", blk)
        if amt:
            yy["distributable"] = {"text": f"{amt.group(1)} {amt.group(2)}", "value": int(amt.group(1).replace(",", "")), "unit": amt.group(2)}
        ratio = re.search(r"分配予要保人之比率：\s*(\d+)%", blk)
        if ratio:
            yy["ratio"] = int(ratio.group(1))
        rates = re.findall(r"紅利實現率：\s*([^\s]+)", blk)
        if rates:
            yy["annual"] = kind_entry(rates[0])
            if len(set(rates)) > 1:
                yy["all"] = rates
    if not b.products:
        b.missing.append("skl：PDF 沒有讀到任何商品")
    return b


# ---------------- 安達 ----------------
CB_PAGE = "https://life.chubb.com/tw-zh/products/protection/participating-insurance.html"
CB_HOST = "https://life.chubb.com"


def chubb():
    b = Book("chubb", {"name": "安達人壽 分紅專區 → 分紅保單紅利揭露", "url": CB_PAGE,
                       "year_rule": "安達文件的欄位是「紅利宣告年度」Y（民國），下一列適用日期為 Y.05 起（如 115 → 115.05-116.04），宣告年＝Y+1911"})
    page = fetch(CB_PAGE, "chubb/page.html") or ""
    links = sorted(set(re.findall(r'href="(/content/dam/[^"]*par-dividend[^"]*\.pdf)"', page)))
    if not links:
        b.missing.append("chubb：分紅專區頁沒有讀到「分紅保單紅利揭露」PDF")
    for href in links:
        fn = href.rsplit("/", 1)[-1]
        url = CB_HOST + href
        if not fetch(url, f"chubb/{fn}", binary=True):
            b.missing.append(f"chubb：{fn} 下載失敗")
            continue
        t = pdf_text(f"chubb/{fn}")
        name = re.search(r"險種名稱：\s*(\S+)", t)
        yrs = re.search(r"紅利宣告年度\s+([\d\s]+)\n", t)
        if not (name and yrs):
            b.missing.append(f"chubb：{fn} 讀不到險種名稱或年度")
            continue
        years = yrs.group(1).split()
        app = re.search(r"適用日期\s+(.+)", t)
        apps = app.group(1).split() if app else []
        rt = re.search(r"紅利實現率\s+(.+)", t)
        rates = rt.group(1).split() if rt else []
        ratio = re.search(r"分配予要保人\s*\n\s*(.+?)\n\s*之比率", t)
        ratios = ratio.group(1).split() if ratio else []
        kind = re.search(r"紅利類別：\s*(\S+)", t)
        p = b.products.setdefault(f"chubb|{fn[:-4]}", {"name": name.group(1), "url": url, "years": {}})
        if kind:
            p["types"] = [kind.group(1)]
        for i, y in enumerate(years):
            yy = p["years"].setdefault(str(roc(y)), {"label": f"紅利宣告年度 {y}"})
            if i < len(apps):
                yy["applies"] = apps[i]
            if i < len(rates):
                yy["annual"] = kind_entry(rates[i])
            if i < len(ratios) and pct(ratios[i]) is not None:
                yy["ratio"] = int(pct(ratios[i]))
        amt = re.search(r"本商品於(\d+)紅利宣告年度之可分配紅利為([\d.,]+)(萬)?(美元|元)", t)
        if amt:
            p["years"].setdefault(str(roc(amt.group(1))), {})["distributable"] = {
                "text": f"{amt.group(2)}{amt.group(3) or ''}{amt.group(4)}", "value": float(amt.group(2).replace(",", "")), "unit": f"{amt.group(3) or ''}{amt.group(4)}"}
    return b


# ---------------- 保誠 ----------------
PC_PAGE = "https://www.pcalife.com.tw/zh/public-info/bonus/"
PC_HOST = "https://www.pcalife.com.tw"
PC_FROM = 2025   # 2025 紅利宣告年度起的檔才有紅利實現率表（之前只有紅利金額）


def pru():
    b = Book("pru", {"name": "保誠人壽 資訊公開 → 分紅保單紅利宣告", "url": PC_PAGE,
                     "year_rule": "保誠檔案依紅利宣告年度分資料夾（2026＝紅利宣告日 115/05/01，有效期間 115/05/01 至 116/04/30），宣告年＝宣告年度（西元）"})
    page = fetch(PC_PAGE, "pru/page.html") or ""
    links = []
    for m in re.finditer(r'<a[^>]*href="([^"]*/public-info/bonus/(\d{4})/([^"/]+)\.pdf)"[^>]*>(.*?)</a>', page, re.S):
        href, yr, fn, txt = m.group(1), int(m.group(2)), m.group(3), clean(unescape(re.sub(r"<[^>]+>", "", m.group(4))))
        if yr >= PC_FROM:
            links.append((yr, fn, href if href.startswith("http") else PC_HOST + href, txt))
    links = list(dict.fromkeys(links))
    if not links:
        b.missing.append("pru：分紅保單紅利宣告頁沒有讀到 PDF 連結")
        return b
    for yr, fn, url, label in links:
        if not fetch(url, f"pru/{yr}_{fn}.pdf", binary=True):
            b.missing.append(f"pru：{yr} {fn} 下載失敗")
            continue
        t = pdf_text(f"pru/{yr}_{fn}.pdf")
        code = fn.split("_")[0]
        p = b.products.setdefault(f"pru|{code}", {"name": label or clean(t.split("\n", 1)[0]), "code": code, "years": {}})
        cur = re.search(r"幣別：\s*(\S+)", t)
        if cur:
            p["cur_text"] = cur.group(1)
        sale = re.search(r"本險銷售期間為[^。]+。", clean(t))
        if sale:
            p["sale"] = sale.group(0).replace(",", "，")
        yy = p["years"].setdefault(str(yr), {"label": f"{yr} 紅利宣告年度", "url": url})
        day = re.search(r"紅利有效期間：\s*(\S+)\s*至\s*(\S+)", t)
        if day:
            yy["applies"] = f"{day.group(1)}–{day.group(2)}"
        flat = clean(t)
        amt = re.search(r"本商品於\d+紅利宣告年度之可分配紅利(?:盈餘)?為([^。]+?)。", flat)
        if amt:
            num = re.search(r"([\d.,]+)(萬|千|百萬)?(元|美元)", amt.group(1))
            yy["distributable"] = {"text": amt.group(1), "value": float(num.group(1).replace(",", "")) if num else None, "unit": (num.group(2) or "") + num.group(3) if num else ""}
        ratio = re.search(r"分配予要保人之比例為(\d+)%", flat)
        if ratio:
            yy["ratio"] = int(ratio.group(1))
        sec = t.split("紅利實現率表", 1)[1].split("說明事項", 1)[0] if "紅利實現率表" in t else ""
        cells, kind, issue, term, ages = {}, None, None, None, []
        for line in sec.split("\n"):
            ln = line.strip()
            if not ln:
                continue
            m = re.match(r"發單年度：(.+)", ln)
            if m:
                issue = clean(m.group(1))
                continue
            m = re.match(r"繳費年期：(.+)", ln)
            if m:
                term = clean(m.group(1))
                continue
            if ln.endswith("實現率") and "%" not in ln:
                kind = clean(ln)
                continue
            if "投保年齡" in ln:
                ages = re.findall(r"(\d+)歲", ln.replace(" ", ""))
                continue
            m = re.match(r"(\d+)\s+((?:\d+%|不適用|-)(?:\s+(?:\d+%|不適用|-))*)$", ln)
            if m and kind:
                vals = m.group(2).split()
                for i, v in enumerate(vals):
                    c = {"issue": issue, "pay": term, "py": int(m.group(1)), "text": v}
                    if ages and len(vals) == 2 * len(ages):
                        c["age"], c["sex"] = int(ages[i // 2]), "男" if i % 2 == 0 else "女"
                    if pct(v) is not None:
                        c["rate"] = pct(v)
                    cells.setdefault(kind, []).append(c)
        if cells:
            prev = yy.get("_cells", {})
            for k, v in cells.items():
                prev.setdefault(k, []).extend(v)
            yy["_cells"] = prev
    for p in b.products.values():
        for yy in p["years"].values():
            cells = yy.pop("_cells", None)
            if not cells:
                continue
            yy["kinds"] = {k: grid_entry(v) for k, v in cells.items()}
            yy["grid"] = "發單年度×繳費年期×投保年齡×性別×保單年度末"
            main = next((k for k in yy["kinds"] if "年度紅利" in k), None) or next(iter(yy["kinds"]))
            yy["annual"] = yy["kinds"][main]
            yy["main"] = main
    return b


# ---------------- 元大 ----------------
YT_API = "https://www.yuantalife.com.tw/api/api/companyinfoitem/A9FDF6DC-065D-4C35-8468-6BD519631972"
YT_PAGE = "https://www.yuantalife.com.tw/about/overview/"
YT_FROM = 112   # 112 年度起的檔才有紅利實現率欄


def yuanta():
    b = Book("yuanta", {"name": "元大人壽 資訊公開 → 保險商品 → 分紅保單重要資訊揭露", "url": YT_PAGE, "api": YT_API,
                        "year_rule": "元大檔案是「第 Y 年度分紅保單紅利資訊揭露」，明細寫「保單分紅年度：Y」（民國）；同富邦、國泰，保單分紅年度 Y 的紅利於 Y+1 年宣告適用，宣告年＝Y+1+1911（推論：官網最新一份是 114，已過 2026 年 5 月的宣告；官網 API 的 year 欄是 Y+1911）"})
    js = fetch(YT_API, "yuanta/files.json", headers={"Accept": "application/json"})
    try:
        files = json.loads(js)["result"][0]["pdfList"]
    except (TypeError, ValueError, KeyError, IndexError):
        b.missing.append("yuanta：檔案清單 API 沒有回應")
        return b
    for f in files:
        path = f.get("pdfPath") or ""
        m = re.search(r"\((\d{2,3})\)", path)
        if not m or int(m.group(1)) < YT_FROM:
            continue
        y = int(m.group(1))
        url = urllib.parse.quote(path.replace(":443", ""), safe=":/()")
        if not fetch(url, f"yuanta/{y}.pdf", binary=True):
            b.missing.append(f"yuanta：{y} 年度檔案下載失敗")
            continue
        t = pdf_text(f"yuanta/{y}.pdf")
        head = t.split("(一)", 1)[0]
        unit = re.search(r"單位：\s*(\S+)", head)
        for r in re.finditer(r"^\s*(\S+?)\(([A-Z0-9]+)\)\s+([\d,]+)\s+(\d+)%\s+(\S+)\s*$", head, re.M):
            p = b.products.setdefault(f"yuanta|{r.group(2)}", {"name": r.group(1), "code": r.group(2), "years": {}})
            yy = p["years"].setdefault(str(y + 1 + 1911), {"label": f"保單分紅年度 {y}", "url": url})
            u = unit.group(1) if unit else "新台幣元"
            yy["distributable"] = {"text": f"{u[:-1]}{r.group(3)}{u[-1]}", "value": int(r.group(3).replace(",", "")), "unit": u}
            yy["ratio"] = int(r.group(4))
            yy["annual"] = kind_entry(r.group(5))
    if not b.products:
        b.missing.append("yuanta：總表沒有讀到任何一列")
    return b


# ---------------- 法巴 ----------------
CD_PAGE = "https://life.cardif.com.tw/zh-TW/annual-announcement"


def cardif():
    b = Book("cardif", {"name": "法巴人壽 各年度分紅宣告", "url": CD_PAGE,
                        "year_rule": "法巴頁面備註：紅利實現率適用於保單週年日為該年 5 月 1 日起至隔年 4 月 30 日止之保單；欄位「宣告年度」Y（西元），宣告年＝Y"})
    page = fetch(CD_PAGE, "cardif/page.html") or ""
    parts = re.split(r'<div class="tab tab\d+">\s*<p>([^<]+)</p>', page)
    for i in range(1, len(parts), 2):
        name, body = clean(unescape(parts[i])), parts[i + 1]
        name = re.sub(r"^法商法國巴黎人壽", "", name)
        tabs = {k: clean(unescape(v)) for k, v in re.findall(r'href="#(tab\d+)"[^>]*>([^<]+)</a>', body)}
        panes = re.split(r'<div class="tab-pane[^"]*" id="(tab\d+)"', body)
        p = None
        for j in range(1, len(panes), 2):
            kind = tabs.get(panes[j], panes[j])
            rows = html_cells(panes[j + 1].split("</table>", 1)[0])
            yr = next((r for r in rows if r and r[0] == "宣告年度"), None)
            if not yr:
                continue
            p = p or b.products.setdefault(f"cardif|{name}", {"name": name, "years": {}})
            rt = next((r for r in rows if r and r[0].startswith("紅利實現率")), [])
            am = next((r for r in rows if r and r[0].startswith("可分配紅利")), [])
            ra = next((r for r in rows if r and r[0].startswith("分配予要保人")), [])
            unit = re.search(r"\(([^)]+)\)", am[0]) if am else None
            for k, y in enumerate(yr[1:], 1):
                if not re.fullmatch(r"\d{4}", y):
                    continue
                yy = p["years"].setdefault(y, {"label": f"宣告年度 {y}"})
                if k < len(rt):
                    yy.setdefault("kinds", {})[kind] = kind_entry(rt[k])
                if k < len(am) and re.fullmatch(r"[\d.,]+", am[k]):
                    u = re.match(r"(新台幣|新臺幣|美元|澳幣|人民幣)?(.*)", unit.group(1) if unit else "")
                    yy["distributable"] = {"text": f"{u.group(1) or ''}{am[k]}{u.group(2)}", "value": float(am[k].replace(",", "")), "unit": unit.group(1) if unit else ""}
                if k < len(ra) and pct(ra[k]) is not None:
                    yy["ratio"] = int(pct(ra[k]))
        if p:
            for yy in p["years"].values():
                ks = yy.get("kinds") or {}
                main = next((k for k, e in ks.items() if e.get("rate") is not None), None) or next(iter(ks), None)
                if main:
                    yy["annual"], yy["main"] = ks[main], main
    if not b.products:
        b.missing.append("cardif：各年度分紅宣告頁沒有讀到表格")
    return b


COMPANIES = {"fubon": fubon, "cathay": cathay, "nanshan": nanshan, "taiwanlife": taiwanlife, "kgi": kgi, "skl": skl, "chubb": chubb,
             "pru": pru, "yuanta": yuanta, "cardif": cardif}

# 沒收進來的公司與原因（2026-12-20 逐家查過官網資訊公開；引號內是官網文件原文）
NOT_COVERED = {
    "aia": {"label": "沒有分紅保單", "reason": "沒有分紅保單：資訊公開「保單紅利之計算公式、相關說明及分紅保單紅利」寫「本公司銷售商品皆為不分紅保單，不參加紅利分配，並無紅利給付項目。」",
            "url": "https://www.aia.com.tw/zh-tw/about-aia/info-declaration"},
    "farglory": {"label": "沒有分紅保單", "reason": "沒有分紅保單：資訊公開 5-5「保單紅利之計算公式、相關說明及分紅保單紅利」（111 年 3 月 18 日修訂）寫「目前本公司尚無分紅保險單。」",
                 "url": "https://www.fglife.com.tw/InfoCo_findByKind.html"},
    "firstlife": {"label": "沒有分紅保單", "reason": "沒有分紅保單：資訊公開保險商品文件（115 年 9 月更新）的「分紅保單紅利」寫「本公司現無銷售分紅保單，故不適用。」",
                  "url": "https://www.firstlife.com.tw/FirstWeb/information/detail_201.html"},
    "tcblife": {"label": "沒有分紅保單", "reason": "沒有分紅保單：資訊公開「保單紅利之計算公式、相關說明及分紅保單紅利」寫「本公司尚無提供分紅保單。」，2026/11/11 維護的商品清單也沒有分紅商品",
                "url": "https://my.tcb-life.com.tw/public-info"},
    "allianz": {"label": "尚未公布實現率", "reason": "還沒有紅利實現率：資訊公開「保單紅利之計算公式及相關說明」（2026/12/18 維護）只列一張分紅商品（滙紅享富外幣終身壽險(定額給付型)，第 4 保單年度起才分配紅利），官網沒有分紅保單紅利或實現率的揭露項目",
                "url": "https://es.allianz.com.tw/customer/companyInfo/publicInfo/viewdoc.aspx?UCODE=0404"},
    "transglobe": {"label": "沒有分紅保單", "reason": "沒有分紅保單：資訊公開「分紅保單資訊揭露」（資料日期 115.03.27）寫「本公司迄今尚無有效之分紅保單，故無任何分紅保單之分紅資訊。」",
                   "url": "https://www.transglobe.com.tw/about-opendata.html"},
}


CUR_WORDS = [("美元", "USD"), ("美金", "USD"), ("澳幣", "AUD"), ("人民幣", "CNY"), ("外幣", "FX")]


def cur_of(p):
    t = p.get("cur_text") or ""
    if t in ("台幣", "新台幣", "新臺幣"):
        return "TWD"
    if "美元" in t:
        return "USD"
    return next((v for w, v in CUR_WORDS if w in p["name"]), "TWD")


def site_products():
    """real-data.js 的商品（id、公司、名稱）＋ data-fixes 加的，給名稱對照用。"""
    try:
        out = subprocess.run(["node", "-e", """
globalThis.window=globalThis;require('./real-data.js');try{require('./js/data-fixes.js');DATA_FIXES.apply(REAL_DATA)}catch(e){}
console.log(JSON.stringify(REAL_DATA.products.map(p=>({id:p.id,co:p.co,name:p.name,line:p.line}))))"""], cwd=ROOT, capture_output=True, text=True, timeout=60).stdout
        return json.loads(out)
    except (ValueError, subprocess.SubprocessError, OSError):
        return []


def status_doc(sale):
    """官網原文的銷售期間 → 現售／停售；沒寫清楚回 None（保誠「…至114年3月31日。」「…迄今。」、新光「…停售。」）"""
    if not sale:
        return None
    if "迄今" in sale or "至今" in sale:
        return "現售"
    if "停售" in sale:
        return "停售"
    m = re.search(r"至(\d+)年(\d+)月(\d+)日", sale)
    if m and dt.date(int(m.group(1)) + 1911, int(m.group(2)), int(m.group(3))) < dt.date.today():
        return "停售"
    return None


def latest_rate(p):
    for decl in sorted(p["years"], reverse=True):
        a = p["years"][decl].get("annual")
        if a and (a.get("rate") is not None or a.get("min") is not None):
            return decl, a
    return None, None


def main():
    global OFFLINE
    ap = argparse.ArgumentParser()
    ap.add_argument("--offline", action="store_true")
    ap.add_argument("--co", default="")
    args = ap.parse_args()
    OFFLINE = args.offline
    old = {}
    if args.co and os.path.exists(OUT):
        old = json.load(open(OUT, encoding="utf-8")).get("companies", {})
    out, missing = dict(old), []
    for co, fn in COMPANIES.items():
        if args.co and co not in args.co.split(","):
            continue
        print(f"→ {co}", file=sys.stderr)
        book = fn()
        missing += book.missing
        out[co] = {"name": CO_NAME.get(co, co), "source": book.source, "products": book.products}
    tii = tii_on_sale()
    site = site_products()
    by_co = {}
    for sp in site:
        for k in keys(sp["name"]):
            by_co.setdefault(sp["co"], {}).setdefault(k, sp["id"])
    for co, c in out.items():
        on = (tii or {}).get(co)
        for p in c["products"].values():
            p["cur"] = cur_of(p)
            p.pop("cur_text", None)
            p["years"] = dict(sorted(p["years"].items()))
            ks = keys(p["name"])
            pid = next((by_co.get(co, {}).get(k) for k in ks if by_co.get(co, {}).get(k)), None)
            if pid:
                p["pid"] = pid
            doc = status_doc(p.get("sale"))
            if doc:   # 官網原文寫了截止日或「迄今」就照原文
                p["status"], p["status_from"] = doc, "官網"
            elif on is not None:
                p["status"], p["status_from"] = ("現售" if any(k in on for k in ks) else "停售"), "保發中心"
            else:
                p["status"] = None
            decl, a = latest_rate(p)
            if decl:
                p["latest"] = decl
            if not p.get("url"):
                last = next((p["years"][d].get("url") for d in sorted(p["years"], reverse=True) if p["years"][d].get("url")), None)
                if last:
                    p["url"] = last
        c["n"] = len(c["products"])
        c["n_rate"] = sum(1 for p in c["products"].values() if p.get("latest"))
        c["latest"] = max((p["latest"] for p in c["products"].values() if p.get("latest")), default=None)
    meta = {
        "built": dt.datetime.now().strftime("%Y-%m-%d %H:%M"),
        "note": "各公司官網公布的分紅保單紅利實現率（%）＝實際宣告（發放）紅利 ÷ 銷售時建議書的最可能紅利（中分紅）。"
                "years 以 decl（宣告後開始適用的西元年）為鍵，label 是原文的年度寫法，換算依據在各公司 source.year_rule；"
                "annual＝年度紅利、terminal＝終期紅利、kinds＝原文的各種紅利；rate＝單一數字，min／max＋cells＝原表一格一格列（國泰、凱基）；"
                "text 是原文（不適用＝所有保單都還沒到第一次發紅利的時間）；distributable＝可分配紅利（原文金額與單位）、ratio＝分配予要保人之比率（%）。"
                "pid＝本站商品編號（名稱對到才有）；status：官網原文寫了銷售截止日或「迄今」的照原文（status_from＝官網），其餘依保發中心「未停售」名單比對名稱（status_from＝保發中心）。"
                "依法規，紅利實現率不能作為未來紅利的保證，也不得拿來比較不同公司或商品的優劣；本檔只並列原文數字。",
        "companies": sorted(out), "missing": missing,
        "not_covered": {co: dict(r, name=CO_NAME.get(co, co)) for co, r in NOT_COVERED.items() if co not in out},
    }
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump({"_meta": meta, "companies": out}, f, ensure_ascii=False, separators=(",", ":"))
    n = sum(c["n"] for c in out.values())
    print(f"紅利實現率 {len(out)} 家、{n} 張商品（有實現率 {sum(c['n_rate'] for c in out.values())} 張），{os.path.getsize(OUT) // 1024} KB")
    for co, c in out.items():
        print(f"  {co:11s} {c['n']:4d} 張，有數字 {c['n_rate']:4d}，最新 {c['latest']}，對到本站 {sum(1 for p in c['products'].values() if p.get('pid'))}")
    for m in missing:
        print("  缺：", m)


if __name__ == "__main__":
    main()
