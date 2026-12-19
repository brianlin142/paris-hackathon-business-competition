#!/usr/bin/env python3
"""市場業績統計（F145）：把壽險業「各公司 × 險別 × 月」的初年度保費等一手統計抓進 data/market/stats.json，取代商品頁的模擬銷量。

單一商品的銷量不公開，這裡全部是公司層級或全業界的數字：
  1. 各公司每月初年度保費等價（FYPE）  保發中心精算統計「初年度保費等價標準統計速報表」https://pivot.tii.org.tw/lifesta/FYPE_Report.xls
     網站只留最新一期（當年 1 月到最近一個月），每月更新；每次抓到的原檔存進 data/market/raw/，月份合併不覆蓋舊的。
     FYPE＝躉繳與彈性保費以 10% 計、定期繳以 100% 計（保發中心定義），跟壽險公會新聞稿的「初年度保費」口徑不同。
  2. 全業界每月初年度保費，依險別、投資型與否  保發中心「壽險互動式統計資訊查詢平台」https://pivot.tii.org.tw/lifesta/
     （公開版沒有公司別；傳統型＝全部 − 投資型）
  3. 全業界每年保費收入的來源別（業務員、代理人、經紀人、直效、網路…）  同一個平台的「來源別保費收入」
  4. 各公司每年保費收入（依險別）  保發中心「人壽保險業公司別保費收入」https://www.tii.org.tw/report_test/4040/PDF4040_{年}.pdf
  5. 壽險公會最新一期業績統計（年初到最近一個月；傳統型／投資型、通路別）  https://www.lia-roc.org.tw/attachments/490/download
     公會 robots.txt 只擋 /storage/，/attachments/ 可以抓。

用法：
  python3 scripts/fetch_market_stats.py           # 全部重抓，寫 data/market/stats.json
  python3 scripts/fetch_market_stats.py --offline # 不連網，用 data/market/raw/ 與快取重建
規則：只存來源印出來的值；每個區塊記來源網址、製表日期、單位與口徑。同網域間隔 ≥1 秒。
"""
import argparse
import csv
import glob
import html as htmlmod
import http.cookiejar
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, "data", "market")
RAW = os.path.join(OUT_DIR, "raw")           # 進 git：來源會消失的原檔（FYPE 速報每月覆蓋）
CACHE = os.path.join(OUT_DIR, "cache")       # 不進 git：其他網頁與 PDF 的快取
OUT = os.path.join(OUT_DIR, "stats.json")
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36"
DELAY = 1.2
PIVOT = "https://pivot.tii.org.tw/lifesta/"
FYPE_URL = PIVOT + "FYPE_Report.xls"
CO_PDF = "https://www.tii.org.tw/report_test/4040/PDF4040_{y}.pdf"
LIA_URL = "https://www.lia-roc.org.tw/attachments/490/download"

# 統計表的公司名稱 → 網站的公司代碼（17 家；其他公司留名稱、代碼 null，算市占時仍然要用）
CO = {
    "法國巴黎人壽": "cardif", "國泰人壽": "cathay", "富邦人壽": "fubon", "凱基人壽": "kgi", "台灣人壽": "taiwanlife",
    "南山人壽": "nanshan", "友邦人壽": "aia", "安達國際人壽": "chubb", "遠雄人壽": "farglory", "第一金人壽": "firstlife",
    "新光人壽": "skl", "合作金庫人壽": "tcblife", "全球人壽": "transglobe", "保誠人壽": "pru", "安聯人壽": "allianz",
    "元大人壽": "yuanta", "台新人壽": "taishin",
    "中國人壽": "kgi", "康健人壽": "chubb",   # 改名前的名稱（中國人壽 2023 改名凱基、康健人壽改名安達國際）
}
LINES = {"人壽保險": "life", "傷害保險": "accident", "健康保險": "health", "年金保險": "annuity", "勞退年金": "pension", "小計": "total"}

_last = {}


def polite(host):
    t = _last.get(host, 0)
    wait = DELAY - (time.time() - t)
    if wait > 0:
        time.sleep(wait)
    _last[host] = time.time()


def opener():
    jar = http.cookiejar.CookieJar()
    op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
    op.addheaders = [("User-Agent", UA)]
    return op


def get(op, url, data=None, referer=None):
    polite(urllib.parse.urlparse(url).netloc)
    req = urllib.request.Request(url, data=data)
    if referer:
        req.add_header("Referer", referer)
    with op.open(req, timeout=90) as r:
        return r.read()


def num(s):
    s = s.strip().replace(",", "")
    if s in ("", "－", "-", "—"):
        return 0
    return float(s)


def ym(y, m):
    return "%04d-%02d" % (int(y), int(m))


# ---------- 1. 各公司每月 FYPE ----------
def fype_csv(xls):
    """LibreOffice 把 xls 轉成 csv（只有一張工作表）。"""
    soffice = shutil.which("soffice") or shutil.which("libreoffice")
    if not soffice:
        raise SystemExit("需要 LibreOffice（soffice）才能讀 FYPE 速報的 xls")
    tmp = tempfile.mkdtemp()
    subprocess.run([soffice, "--headless", "--convert-to", "csv:Text - txt - csv (StarCalc):44,34,76,1", "--outdir", tmp, xls],
                   check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=180)
    out = glob.glob(os.path.join(tmp, "*.csv"))
    if not out:
        raise SystemExit("xls 轉 csv 失敗：" + xls)
    with open(out[0], encoding="utf-8") as f:
        rows = list(csv.reader(f))
    shutil.rmtree(tmp, ignore_errors=True)
    return rows


def parse_fype(rows):
    """回傳 {made, months:{'2026-01': {公司名: {life,accident,health,annuity,pension,total}}}}；「合計」列不收（由月份加總）。"""
    made = None
    for r in rows[:3]:
        for c in r:
            m = re.search(r"製表日期：(\d{4})/(\d{1,2})/(\d{1,2})", c)
            if m:
                made = "%s-%02d-%02d" % (m.group(1), int(m.group(2)), int(m.group(3)))
    head = next(i for i, r in enumerate(rows) if r and r[0].strip() == "年度")
    names = [c.strip() for c in rows[head][3:] if c.strip()]
    months, y, mo = {}, None, None
    for r in rows[head + 1:]:
        if len(r) < 4:
            continue
        if r[0].strip():
            y = r[0].strip()
        if r[1].strip():
            mo = r[1].strip()
        line = LINES.get(re.sub(r"\s", "", r[2]))
        if not line or not y or not mo or not mo.isdigit():
            continue
        k = ym(y, mo)
        bucket = months.setdefault(k, {})
        for name, v in zip(names, r[3:]):
            bucket.setdefault(name, {})[line] = round(num(v))
    return {"made": made, "months": months}


def fetch_fype(op, offline):
    os.makedirs(RAW, exist_ok=True)
    if not offline:
        data = get(op, FYPE_URL)
        if not data.startswith(b"\xd0\xcf\x11\xe0"):
            raise SystemExit("FYPE 速報不是 xls（網站改版？）")
        tmp = os.path.join(RAW, "_latest.xls")
        with open(tmp, "wb") as f:
            f.write(data)
        p = parse_fype(fype_csv(tmp))
        last = max(p["months"])
        dst = os.path.join(RAW, "FYPE_Report_%s.xls" % last.replace("-", ""))
        os.replace(tmp, dst)
        print("FYPE 速報：%s（製表 %s）→ %s" % (last, p["made"], os.path.relpath(dst, ROOT)))
    merged, made, files = {}, {}, []
    for path in sorted(glob.glob(os.path.join(RAW, "FYPE_Report_*.xls"))):   # 舊的先、新的後：同一個月以後來的速報為準
        p = parse_fype(fype_csv(path))
        for k, v in p["months"].items():
            merged[k] = v
            made[k] = p["made"]
        files.append(os.path.basename(path))
    if not merged:
        raise SystemExit("data/market/raw/ 沒有 FYPE 速報")
    months = sorted(merged)
    names = []
    for k in months:
        for n in merged[k]:
            if n not in names:
                names.append(n)
    series = {}
    for n in names:
        key = "_market" if n == "全業界合計" else (CO.get(n) or n)
        s = {"name": n, "id": CO.get(n)}
        for line in ("life", "accident", "health", "annuity", "total"):
            s[line] = [merged[k].get(n, {}).get(line) for k in months]
        series[key] = s
    return {
        "title": "各公司每月初年度保費等價（FYPE）",
        "unit": "新臺幣元",
        "basis": "初年度保費等價標準（First Year Premium Equivalent）：躉繳與彈性繳保費以 10% 計、定期繳以 100% 計；跟壽險公會新聞稿的「初年度保費」口徑不同",
        "source": {"name": "財團法人保險事業發展中心「人壽保險業初年度保費等價標準統計速報表」", "url": FYPE_URL,
                   "page": "https://www.tii.org.tw/tii/actuarial/actuarial3/", "made": made.get(months[-1]), "files": files,
                   "note": "資料來源為各公司每月保費收入速報；公司修正歷史資料時速報不會更新"},
        "months": months,
        "lines": {"life": "人壽保險", "accident": "傷害保險", "health": "健康保險", "annuity": "年金保險", "total": "小計"},
        "series": series,
    }


# ---------- 2、3. 互動式統計平台（全業界） ----------
def pivot_form(fields):
    return urllib.parse.urlencode(fields, encoding="big5").encode("ascii")


def pivot_base(rd, y1="2021", y2="2026", m1="202101", m2="202612"):
    return [("RD_11_11", rd), ("select_y1", y1), ("select_y2", y2), ("select_m1", m1), ("select_m2", m2),
            ("select_p1", m1), ("select_p2", m2), ("select_prm", "1000,百萬元"), ("select_clm", "1,千元"), ("select_amt", "1,萬元"),
            ("select_cnt", "1,件"), ("select_pagesize", "40"), ("select_InsKnd", "0"), ("select_InsCod", "0"),
            ("select_IndGrp", "0"), ("select_Country", "0"), ("RB_Company", "1")]


def pivot_rows(op, form_page, result_page, fields):
    """送出查詢、翻完每一頁，回傳 (表頭, 列) 與有效資料期間。"""
    q = get(op, PIVOT + form_page).decode("big5", "replace")
    m = re.search(r"有效資料:\s*(\d{4,6})\s*-\s*(\d{4,6})", re.sub(r"<[^>]+>", " ", q))
    valid = (m.group(1), m.group(2)) if m else None
    page = get(op, PIVOT + result_page, pivot_form(fields), referer=PIVOT + form_page).decode("big5", "replace")
    if "資料庫已中斷連結" in page:
        raise SystemExit("互動式統計平台：連線逾時（%s）" % result_page)
    pages = [page]
    m = re.search(r"共(\d+)頁", page)
    for i in range(2, int(m.group(1)) + 1 if m else 1):
        pages.append(get(op, PIVOT + result_page + "?page=%d" % i).decode("big5", "replace"))
    head, rows = None, []
    for p in pages:
        for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", p, re.S | re.I):
            cells = [htmlmod.unescape(re.sub(r"<[^>]+>", "", c)).replace("\xa0", " ").strip() for c in re.findall(r"<t[dh][^>]*>(.*?)</t[dh]>", tr, re.S | re.I)]
            if not cells:
                continue
            if "年度" in cells and head is None:
                head = cells[cells.index("年度"):]
                cut = next((i for i, c in enumerate(head) if re.fullmatch(r"\d+", c)), len(head))   # 表頭跟第一列在同一個 <tr>
                head = head[:cut]
            elif cells[0].rstrip(".").strip().isdigit() and len(cells) > 2 and re.fullmatch(r"\d{4}", cells[1]):
                rows.append(cells[1:])
    return head, rows, valid


def line_key(s):
    s = re.sub(r"^\d-", "", s.strip())
    return {"人壽保險": "life", "投資型人壽保險": "life", "傷害保險": "accident", "健康保險": "health", "年金保險": "annuity", "變額年金保險": "annuity"}.get(s, s)


def fetch_pivot(op):
    # 全部商品，月報，依險別
    _, rows, valid = pivot_rows(op, "LifeQuery.asp", "LifeResult.asp", pivot_base("2") + [("CB_32_14", "1"), ("CB_33_11", "1")])
    allm = {}
    for y, mo, ln, v in [r[:4] for r in rows]:
        allm.setdefault(ym(y, mo), {})[line_key(ln)] = num(v)
    _, rows, _ = pivot_rows(op, "LifeQueryI.asp", "LifeResultI.asp", pivot_base("2") + [("CB_32_14", "1"), ("CB_33_11", "1")])
    inv = {}
    for y, mo, ln, v in [r[:4] for r in rows]:
        inv.setdefault(ym(y, mo), {})[line_key(ln)] = num(v)
    months = sorted(allm)
    def col(src, k):
        return [src.get(m, {}).get(k) for m in months]
    monthly = {
        "title": "全業界每月初年度保費（傳統型／投資型）",
        "unit": "百萬元",
        "basis": "首年度保費收入；投資型含變額年金；傳統型＝全部 − 投資型（同一個平台的兩個查詢相減）",
        "source": {"name": "財團法人保險事業發展中心「壽險互動式統計資訊查詢平台」業務統計查詢、投資型業務統計", "url": PIVOT + "DQPFrame.htm",
                   "valid": "%s–%s" % valid if valid else None},
        "months": months,
        "all": {k: col(allm, k) for k in ("life", "accident", "health", "annuity")},
        "inv": {k: col(inv, k) for k in ("life", "annuity")},
    }
    monthly["trad"] = {k: [(a - b) if a is not None and b is not None else None for a, b in zip(monthly["all"][k], monthly["inv"][k])] for k in ("life", "annuity")}
    # 來源別（年報，保費收入合計）
    head, rows, valid_s = pivot_rows(op, "LifeQueryS.asp", "LifeResultS.asp", pivot_base("1", y1="2015", y2="2026") + [("CB_32_14", "1"), ("CB_33_11", "1")])
    cols = head[2:] if head else []
    years = sorted({r[0] for r in rows})
    chan = {}
    for r in rows:
        y, ln, vals = r[0], line_key(r[1]), [num(v) for v in r[2:]]
        chan.setdefault(ln, {})[y] = dict(zip(cols, vals))
    channel = {
        "title": "全業界每年保費收入來源別",
        "unit": "百萬元",
        "basis": "保費收入合計（初年度＋續年度），依招攬來源；銀行保險多經「保險代理人」（銀行兼營保代）",
        "source": {"name": "財團法人保險事業發展中心「壽險互動式統計資訊查詢平台」來源別保費收入", "url": PIVOT + "DQPFrame.htm",
                   "valid": "%s–%s" % valid_s if valid_s else None},
        "years": years, "columns": cols, "lines": chan,
    }
    return monthly, channel


# ---------- 4. 各公司每年保費收入 ----------
def pdf_text(path):
    return subprocess.run(["pdftotext", "-layout", path, "-"], capture_output=True, text=True, check=True).stdout


NUMTOK = r"(?:[\d,]+|－)"


def parse_co_pdf(text):
    """「人壽保險業公司別保費收入（一）」：11 欄（個人險 人壽／傷害／健康／年金／小計、團體險 同、總計）。
    公司名稱可能拆在數字列的上一行與下一行（例：「法 國 巴 黎」／數字／「人 壽」）。"""
    lines = text.split("\n")
    out = {}
    def zh(s):
        return re.sub(r"[^一-鿿]", "", s)
    for i, ln in enumerate(lines):
        m = re.match(r"^\s*([一-鿿 ]*?)\s*((?:" + NUMTOK + r"\s+){10}" + NUMTOK + r")\s*[A-Za-z ]*$", ln)
        if not m:
            continue
        vals = re.split(r"\s+", m.group(2).strip())
        name = zh(m.group(1))
        if not name:
            prev = next((zh(lines[j]) for j in range(i - 1, max(i - 3, -1), -1) if zh(lines[j]) and not re.search(r"\d", lines[j])), "")
            nxt = next((zh(lines[j]) for j in range(i + 1, min(i + 3, len(lines))) if zh(lines[j]) and not re.search(r"\d", lines[j])), "")
            name = prev + (nxt if len(prev + nxt) <= 8 else "")
        if name in ("本國小計", "外商小計", "合計"):
            name = {"合計": "全業界合計"}.get(name, name)
        v = [num(x) for x in vals]
        out[name] = {"life": v[0] + v[5], "accident": v[1] + v[6], "health": v[2] + v[7], "annuity": v[3] + v[8],
                     "individual": v[4], "group": v[9], "total": v[10]}
    return out


def fetch_company_annual(op, offline, years):
    os.makedirs(os.path.join(CACHE, "tii4040"), exist_ok=True)
    data, got = {}, []
    for y in years:
        path = os.path.join(CACHE, "tii4040", "PDF4040_%d.pdf" % y)
        if not os.path.exists(path) and not offline:
            try:
                b = get(op, CO_PDF.format(y=y))
            except Exception as e:
                print("  %d 年公司別保費：%s" % (y, e))
                continue
            if not b.startswith(b"%PDF"):
                continue
            with open(path, "wb") as f:
                f.write(b)
        if not os.path.exists(path):
            continue
        rows = parse_co_pdf(pdf_text(path))
        if rows:
            data[str(y)] = rows
            got.append(y)
    companies = {}
    for y, rows in data.items():
        for name, v in rows.items():
            key = "_market" if name == "全業界合計" else (CO.get(name) or name)
            c = companies.setdefault(key, {"name": name, "id": CO.get(name), "years": {}})
            c["years"][y] = {k: round(x) for k, x in v.items()}
    return {
        "title": "各公司每年保費收入（依險別）",
        "unit": "千元",
        "basis": "保費收入（初年度＋續年度），個人險加團體險；投資型商品併在人壽保險、年金保險",
        "source": {"name": "財團法人保險事業發展中心「人壽保險業公司別保費收入（一）」", "url": CO_PDF.format(y="{年}"),
                   "page": "https://www.tii.org.tw/tii/actuarial/actuarial3/report/index.html?category=54"},
        "years": [str(y) for y in got],
        "companies": companies,
    }


# ---------- 5. 壽險公會最新一期業績統計 ----------
def parse_lia(text):
    t = re.sub(r"[ 　]+", " ", text)
    m = re.search(r"(\d{3}) 年 ?1\s*[~～-]\s*(\d{1,2}) 月壽險業績統計", t)
    period = {"roc_year": int(m.group(1)), "year": int(m.group(1)) + 1911, "to_month": int(m.group(2))} if m else {}
    out = {"period": period}
    # 初年度保費收入來源別統計表（不含非保險合約）
    seg = re.search(r"初年度保費收入來源別統計表\s*\n(.*?)個人傷害、健康[^\n]*", t, re.S)
    if seg:
        block = seg.group(0)
        rows = {}
        for lab in ("保費收入", "比率（％）", "個人壽險", "個人年金", "投資型保險", "個人傷害、健康"):
            mm = re.search(re.escape(lab) + r"\s+([\d,.]+)\s+([\d,.]+)\s+([\d,.]+)\s+([\d,.]+)", block)
            if mm:
                rows[lab] = [float(x.replace(",", "")) for x in mm.groups()]
        out["channel_fyp"] = {"columns": ["壽險公司本身行銷體系", "銀行經代保代通路", "傳統經紀人、代理人", "合計"], "rows": rows,
                              "unit": "百萬元（比率列是 %）", "basis": "初年度保費收入，不含非保險合約"}
    seg = re.search(r"保費收入統計表\s*\n(.*?)總\s*計[^\n]*", t, re.S)
    if seg:
        block = seg.group(0)
        def first(lab):   # 表的第一段是初年度（「初年度」三個字印在傳統型那列的下一行）
            mm = re.search(lab + r"\s+([\d,]+)\s+([\d,]+)\s+(-?[\d.]+)", block)
            return [float(x.replace(",", "")) for x in mm.groups()] if mm else None
        out["fyp"] = {"columns": ["本期", "去年同期", "成長率（%）"], "unit": "百萬元",
                      "trad": first("傳統型"), "inv": first("投資型"), "total": first(r"小\s*計"),
                      "basis": "初年度保費收入，不含非保險合約"}
    return out


def fetch_lia(op, offline):
    os.makedirs(os.path.join(CACHE, "liaroc"), exist_ok=True)
    path = os.path.join(CACHE, "liaroc", "latest.pdf")
    if not offline:
        b = get(op, LIA_URL)
        if b.startswith(b"%PDF"):
            with open(path, "wb") as f:
                f.write(b)
    if not os.path.exists(path):
        return None
    out = parse_lia(pdf_text(path))
    out["title"] = "壽險公會最新一期業績統計"
    out["source"] = {"name": "中華民國人壽保險商業同業公會「壽險業業績統計」", "url": LIA_URL,
                     "page": "https://www.lia-roc.org.tw/?catg_id=10"}
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--offline", action="store_true")
    a = ap.parse_args()
    op = opener()
    os.makedirs(OUT_DIR, exist_ok=True)
    old = {}
    if os.path.exists(OUT):
        with open(OUT, encoding="utf-8") as f:
            old = json.load(f)
    res = {"meta": {"built": time.strftime("%Y-%m-%d"), "note": "公司層級與全業界的一手統計；單一商品的銷量不公開，沒有收"}}
    res["fype_monthly"] = fetch_fype(op, a.offline)
    if a.offline:
        res["industry_fyp_monthly"], res["channel_annual"] = old.get("industry_fyp_monthly"), old.get("channel_annual")
    else:
        res["industry_fyp_monthly"], res["channel_annual"] = fetch_pivot(op)
    this_year = int(time.strftime("%Y"))
    res["company_premium_annual"] = fetch_company_annual(op, a.offline, range(2019, this_year))
    res["liaroc_latest"] = fetch_lia(op, a.offline) or old.get("liaroc_latest")
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(res, f, ensure_ascii=False, separators=(",", ":"))
    f = res["fype_monthly"]
    print("FYPE：%d 個月（%s–%s）、%d 家；全業界月資料 %d 個月；公司別年資料 %s；公會 %s" % (
        len(f["months"]), f["months"][0], f["months"][-1], len(f["series"]) - 1,
        len((res["industry_fyp_monthly"] or {}).get("months", [])), ",".join(res["company_premium_annual"]["years"]),
        (res["liaroc_latest"] or {}).get("period")))


if __name__ == "__main__":
    main()
