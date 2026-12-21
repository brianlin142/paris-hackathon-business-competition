#!/usr/bin/env python3
"""銀行官網的保險商品架上清單（F148）→ data/market/bank-shelf.js（globalThis.BANK_SHELF）

既有的華南、兆豐、永豐在 real-data.js 的 shelf（insurance-intel 爬蟲）。這裡補六家，各家放的方式不同：

  b_ctbc     中國信託  /content/twrbo/setting/insdata.inslist.json：保險頁面讀的同一份清單（insName、insCategory、insCompany、mainLink）
                       對程式回 302 驗證頁，不繞過：用瀏覽器打開保險頁、把這份 JSON 存成 data/market/cache/bank-shelf/ctbc-inslist.json
  b_esun     玉山      /zh-tw/personal/insurance/product/<分類>：每家保險公司一張表（商品名稱、條款、DM）
  b_taishin  台新      /TSB/personal/insurance/product/<分類>/：商品卡片標題；頁面寫明「本行精選商品，非包含架上銷售所有商品」
  b_dbs      星展      壽險（利變、投資型、分紅）頁只有介紹、沒有商品名稱（「歡迎親臨本行各分行」）；只收電銷專區與保險產品頁列出的產險商品
  b_hsbc     滙豐      /insurance/ 的「保險產品總覽」（分類標題＋商品列）
  b_sc       渣打      /tw/insurance/<分類>/：商品卡片（保誠人壽承保），卡片的「了解更多」是商品說明 PDF

scope：full＝官網列出的完整清單；featured＝銀行自己說是精選；partial＝只列一部分（星展）。
險種 line 照既有三家：名稱有變額或分類是投資型 → inv；名稱有分紅或銀行放在分紅分類 → par；分類是房貸壽險 → mort；外幣的利率變動型 → usd；其他 null。
幣別只照名稱寫（美元、澳幣、日圓、人民幣、外幣），名稱沒寫就留空，不推定台幣。
上下架：跟上次的檔比，新出現的記 first_seen（今天），不見的記 removed（今天），舊的列留著。

用法：
  python3 scripts/fetch_bank_shelf.py              # 全部（快取在 data/market/cache/bank-shelf/，1 天內不重抓）
  python3 scripts/fetch_bank_shelf.py --bank esun  # 只抓一家，其他照上次
  python3 scripts/fetch_bank_shelf.py --offline    # 只用快取重建
規則：同網域間隔 ≥1.2 秒、重試 3 次；robots.txt 都沒擋這些頁；網站擋就停，不繞過。
"""
import argparse
import datetime as dt
from html import unescape
import json
import os
import re
import sys
import time
import unicodedata
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "market", "bank-shelf.js")
CACHE = os.path.join(ROOT, "data", "market", "cache", "bank-shelf")
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36"
OFFLINE = False
_last = {}


class Blocked(Exception):
    pass


def fetch(url, cache_name, max_age_h=24):
    """抓網頁（有快取）。被導去驗證頁（3xx）就丟 Blocked，不重試、不繞過。"""
    path = os.path.join(CACHE, cache_name)
    if os.path.exists(path) and (OFFLINE or time.time() - os.path.getmtime(path) < max_age_h * 3600):
        return open(path, encoding="utf-8").read()
    if OFFLINE:
        return None
    host = urllib.parse.urlparse(url).netloc

    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, *a, **k):
            return None

    opener = urllib.request.build_opener(NoRedirect)
    for attempt in range(3):
        wait = 1.2 - (time.time() - _last.get(host, 0))
        if wait > 0:
            time.sleep(wait)
        _last[host] = time.time()
        try:
            with opener.open(urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "*/*"}), timeout=60) as r:
                raw = r.read().decode("utf-8", "replace")
            os.makedirs(CACHE, exist_ok=True)
            with open(path, "w", encoding="utf-8") as f:
                f.write(raw)
            return raw
        except urllib.error.HTTPError as e:
            if 300 <= e.code < 400:
                raise Blocked(f"{url} 回 {e.code}（導去 {e.headers.get('Location', '?')[:60]}）")
            print(f"  ! {url} {e}（第 {attempt + 1} 次）", file=sys.stderr)
        except Exception as e:  # noqa: BLE001
            print(f"  ! {url} {e}（第 {attempt + 1} 次）", file=sys.stderr)
        time.sleep(3 * (attempt + 1))
    return None


def text(s):
    s = unescape(re.sub(r"<[^>]+>", "", s or ""))
    return re.sub(r"\s+", " ", unicodedata.normalize("NFKC", s).replace(" ", " ")).strip()


# ---------------- 保險公司與險種 ----------------
INSURERS = [("法商法國巴黎人壽", "cardif", "法國巴黎人壽"), ("英屬百慕達商友邦人壽", "aia", "友邦人壽"), ("英屬百慕達商安達人壽", "chubb", "安達人壽"),
            ("法國巴黎人壽", "cardif", "法國巴黎人壽"), ("法巴人壽", "cardif", "法國巴黎人壽"), ("安聯人壽", "allianz", "安聯人壽"), ("保誠人壽", "pru", "保誠人壽"),
            ("安達人壽", "chubb", "安達人壽"), ("友邦人壽", "aia", "友邦人壽"), ("國泰人壽", "cathay", "國泰人壽"), ("富邦人壽", "fubon", "富邦人壽"),
            ("台新人壽", "taishin", "台新人壽"), ("凱基人壽", "kgi", "凱基人壽"), ("第一金人壽", "firstlife", "第一金人壽"), ("元大人壽", "yuanta", "元大人壽"),
            ("南山人壽", "nanshan", "南山人壽"), ("台灣人壽", "taiwanlife", "台灣人壽"), ("新光人壽", "skl", "新光人壽"), ("全球人壽", "transglobe", "全球人壽"),
            ("合作金庫人壽", "tcblife", "合作金庫人壽"), ("遠雄人壽", "farglory", "遠雄人壽"), ("玉山人壽", None, "玉山人壽"), ("三商美邦人壽", None, "三商美邦人壽"),
            ("中國信託產物", None, "中國信託產物"), ("中國信託產險", None, "中國信託產物"), ("旺旺友聯產險", None, "旺旺友聯產物"), ("旺旺友聯產物", None, "旺旺友聯產物"),
            ("泰安產物", None, "泰安產物"), ("泰安產險", None, "泰安產物"), ("安達產物", None, "安達產物"), ("安達產險", None, "安達產物"),
            ("新光產物", None, "新光產物"), ("新光產險", None, "新光產物"), ("明台產物", None, "明台產物"), ("新安東京海上產險", None, "新安東京海上產物"),
            ("富邦產物", None, "富邦產物"), ("富邦產險", None, "富邦產物")]


def insurer_of(s):
    """'台灣人壽保險公司'、'台灣人壽超美利…' → (co, 公司名, 去掉公司名的商品名)"""
    s = text(s)
    for pre, co, name in INSURERS:
        if s.startswith(pre):
            rest = re.sub(r"^(保險)?(股份有限)?公司", "", s[len(pre):]).strip()
            return co, name, rest
    return None, None, s


def line_of(product, category):
    if "變額" in product or "投資型" in (category or ""):
        return "inv"
    if ("分紅" in product and "不分紅" not in product) or "分紅" in (category or ""):   # 保誠的分紅商品名稱沒有「分紅」，銀行把它放在分紅分類
        return "par"
    if "房貸" in (category or ""):
        return "mort"
    if "利率變動" in product and currency_of(product):
        return "usd"
    return None


def currency_of(product):
    for k, v in (("美元", "美元"), ("澳幣", "澳幣"), ("日圓", "日圓"), ("日幣", "日圓"), ("人民幣", "人民幣"), ("歐元", "歐元"), ("外幣", "外幣")):
        if k in product:
            return v
    return None


CODE = re.compile(r"\s*[(（]\s*([A-Z][A-Z0-9]{2,})\s*[)）]\s*$")   # 名稱尾端的險種代碼（滙豐）


def item(co, insurer, product, category, url=None, page=None):
    product = text(product)
    code = None
    m = CODE.search(product)
    if m:
        code, product = m.group(1), product[:m.start()].strip()
    product = re.sub(r"\s+(?=[(（])", "", product)
    listed = re.search(r"[(（](\d{1,2}/\d{1,2})上架[)）]", product)   # 中信在名稱後面加「(2/21上架)」：是上架日的註記，不是商品名稱
    if listed:
        product = (product[:listed.start()] + product[listed.end():]).strip()
    out = {"co": co, "insurer": insurer, "product": product, "line": line_of(product, category), "category": category, "currency": currency_of(product)}
    if code:
        out["code"] = code
    if listed:
        out["listed"] = listed.group(1)
    if url:
        out["url"] = url
    if page:   # 列出這張商品的銀行官網頁面（比較表「上架銀行」的出處）
        out["page"] = page
    return out


# ---------------- 各家 ----------------
def ctbc():
    base = "https://www.ctbcbank.com"
    src = [{"title": "中國信託銀行 保險產品介紹", "url": base + "/twrbo/zh_tw/ins_index/ins_product/ins_life.html"}]
    page = {"A00": "ins_index", "A01": "ins_index/ins_product/ins_life", "A02": "ins_index/ins_product/ins_inv", "A03": "ins_index/ins_product/ins_medical",
            "A04": "ins_index/ins_product/ins_deposit", "A06": "ins_index/ins_product/ins_other_index/ins_other_elderly", "A07": "ins_index/ins_product/ins_other_index/ins_other_mini",
            "A08": "ins_index/ins_product/ins_other_index/ins_other_others", "A09": "ins_index/ins_product/ins_house"}
    cat = {"A00": "熱門產品", "A01": "壽險保障保險", "A02": "投資型保險", "A03": "意外/醫療保險", "A04": "分紅保險", "A06": "高齡化保險", "A07": "微型保險", "A08": "其他保險", "A09": "房貸壽險"}
    path = os.path.join(CACHE, "ctbc-inslist.json")
    raw, as_of = None, None
    try:
        raw = fetch(base + "/content/twrbo/setting/insdata.inslist.json", "ctbc-inslist.json", max_age_h=24)
    except Blocked as e:
        print(f"  中信 {e}；用瀏覽器存的檔", file=sys.stderr)
    if raw is None and os.path.exists(path):
        raw = open(path, encoding="utf-8").read()
    if not raw:
        raise SystemExit("中信：沒有 data/market/cache/bank-shelf/ctbc-inslist.json（用瀏覽器打開保險頁，把 insdata.inslist.json 存到這裡）")
    as_of = dt.date.fromtimestamp(os.path.getmtime(path)).isoformat()
    out = []
    for x in json.loads(raw)["insurances"]:
        co, name, rest = insurer_of(x["insName"])
        if not name:
            co, name, _ = insurer_of(x.get("insCompany", ""))
            rest = text(x["insName"])
        cats = [cat.get(c, c) for c in x.get("insCategory") or []]
        link = x.get("mainLink") or ""
        pg = next((page[c] for c in x.get("insCategory") or [] if c in page), None)
        out.append(item(co, name or text(x.get("insCompany")), rest, "、".join(cats) or None, base + link if link.startswith("/") else (link or None),
                        f"{base}/twrbo/zh_tw/{pg}.html" if pg else None))
    return {"id": "b_ctbc", "name": "中國信託銀行", "scope": "full", "as_of": as_of, "sources": src, "items": out}


def esun():
    base = "https://www.esunbank.com"
    cats = [("ins_life", "壽險保障型保險"), ("ins_endowment", "增額/還本/年金保險"), ("investment", "投資型保險"), ("ins_health-and-accident", "健康/意外保險"),
            ("ins_mortgage-life", "房貸壽險"), ("ins_mini", "高齡/微型/小額保險")]
    out, src = [], []
    for slug, cname in cats:
        url = f"{base}/zh-tw/personal/insurance/product/{slug}"
        src.append({"title": f"玉山銀行 {cname}", "url": url})
        h = fetch(url, f"esun-{slug}.html")
        if not h:
            raise SystemExit(f"玉山：{url} 抓不到")
        # 每家保險公司：<h3 class="subTitle h3">公司</h3> 後面一張 greenHeadTable
        for m in re.finditer(r'<h3 class="subTitle[^"]*">(.*?)</h3>(.*?)</table>', h, re.S):
            co, name, _ = insurer_of(m.group(1))
            for tr in re.findall(r"<tr>(.*?)</tr>", m.group(2), re.S):
                tds = re.findall(r"<td[^>]*>(.*?)</td>", tr, re.S)
                if not tds or not text(tds[0]):
                    continue
                links = [re.search(r'href="([^"]+)"', t) for t in tds[1:]]
                dm = links[-1].group(1) if links and links[-1] else (links[0].group(1) if links and links[0] else None)
                out.append(item(co, name or text(m.group(1)), tds[0], cname, urllib.parse.urljoin(base, dm) if dm else None, url))
    return {"id": "b_esun", "name": "玉山銀行", "scope": "full", "sources": src, "items": out}


def taishin():
    base = "https://www.taishinbank.com.tw"
    cats = [("investment-insurance", "投資型保險"), ("Interest-Sensitive-Insurance", "利率變動型保險"), ("protection-oriented-product", "保障型保險"),
            ("with-profits-policy", "分紅保險"), ("health-insurance-and-accident-insurance", "健康/意外險"), ("mortgage-life-insurance", "房貸壽險"), ("digital-insurance", "數位保險")]
    out, src = [], []
    for slug, cname in cats:
        url = f"{base}/TSB/personal/insurance/product/{slug}/"
        src.append({"title": f"台新銀行 {cname}", "url": url})
        h = fetch(url, f"taishin-{slug}.html")
        if not h:
            raise SystemExit(f"台新：{url} 抓不到")
        for t in re.findall(r'<div[^>]*class="editor-title"[^>]*>\s*<h[23][^>]*>(.*?)</h[23]>', h, re.S):
            co, name, rest = insurer_of(t)
            if not name:   # 「1.什麼是意外險」這種說明標題
                continue
            out.append(item(co, name, rest, cname, None, url))
    return {"id": "b_taishin", "name": "台新銀行", "scope": "featured", "note": "官網寫明「以上商品為本行精選商品，非包含架上銷售所有商品」",
            "sources": src, "items": out}


def dbs():
    base = "https://www.dbs.com.tw"
    src = [{"title": "星展銀行 電銷專區", "url": base + "/personal-zh/insurance/telemarketing/default.page"},
           {"title": "星展銀行 銀行保險", "url": base + "/personal-zh/insurance/wealth/default.page"}]
    out = []
    h = fetch(src[0]["url"], "dbs-telemarketing.html")
    if not h:
        raise SystemExit("星展：電銷專區抓不到")
    for t in re.findall(r'<h3[^>]*><a href="/personal-zh/insurance/telemarketing/[^"]+"><div[^>]*>(.*?)</div></a></h3>', h, re.S):
        co, name, rest = insurer_of(t)
        out.append(item(co, name, re.sub(r"\s*附約$", "附約", rest), "電銷專區", None, src[0]["url"]))
    h = fetch(src[1]["url"], "dbs-wealth.html")
    for t in re.findall(r'<h3[^>]*><a href="/personal-zh/insurance/[^"]+"><div[^>]*>(.*?)</div></a></h3>', h or "", re.S):
        co, name, rest = insurer_of(t)
        if name:   # 「利率變動型保險商品」這類只有介紹的分類不是商品
            out.append(item(co, name, rest, "銀行保險", None, src[1]["url"]))
    return {"id": "b_dbs", "name": "星展銀行", "scope": "partial",
            "note": "官網的利率變動型、投資型、分紅保險頁只有介紹、沒有商品名稱（請洽分行）；這裡只有電銷專區與保險產品頁列出的產險商品",
            "sources": src, "items": out}


def hsbc():
    url = "https://www.hsbc.com.tw/insurance/"
    h = fetch(url, "hsbc-insurance.html")
    if not h:
        raise SystemExit("滙豐：保險頁抓不到")
    seg = h[h.find("保險產品總覽"):]
    seg = seg[:seg.find("聯絡我們")] if "聯絡我們" in seg else seg
    out, cname = [], None
    for m in re.finditer(r'<h3 class="heading[^"]*"[^>]*>(.*?)</h3>|<h4[^>]*class="dropdown-text[^"]*"[^>]*>(.*?)</h4>', seg, re.S):
        if m.group(1):
            cname = text(m.group(1))
            continue
        co, name, rest = insurer_of(m.group(2))
        # 「豐收人生 變額萬能壽險/外幣變額萬能壽險/變額年金保險/外幣變額年金保險」是同一系列四張，拆開
        sm = re.fullmatch(r"(\S+)\s+((?:[^/]+/)+[^/]+)", rest)
        names = [sm.group(1) + x.strip() for x in sm.group(2).split("/")] if sm else [rest]
        out += [item(co, name, n, cname, None, url) for n in names]
    return {"id": "b_hsbc", "name": "滙豐銀行", "scope": "full", "sources": [{"title": "滙豐(台灣) 保險產品總覽", "url": url}], "items": out}


def sc():
    base = "https://www.sc.com"
    cats = [("par", "分紅保險"), ("ilp", "投資型保險"), ("tl", "定期壽險"), ("mrta", "房貸壽險"), ("hnp", "健康傷害保險"), ("mirco", "微型保險"),
            ("aging", "高齡化保險"), ("pf", "保費融資專區")]
    out, src = [], []
    for slug, cname in cats:
        url = f"{base}/tw/insurance/{slug}/"
        src.append({"title": f"渣打銀行 {cname}", "url": url})
        h = fetch(url, f"sc-{slug}.html")
        if not h:
            raise SystemExit(f"渣打：{url} 抓不到")
        for c in re.findall(r'<div class="card-content">(.*?)<div class="card-tag-link">(.*?)</div>\s*</div>', h, re.S):
            t = re.search(r'<div class="card-title">(.*?)</div>', c[0], re.S)
            if not t:
                continue
            first = re.search(r'<div class="card-desc">\s*<p>(.*?)</p>', c[0], re.S)
            sub = text(first.group(1)) if first else ""
            name = text(t.group(1))
            if sub.startswith("(") and sub.split(")")[0] + ")" not in name:   # 「(定期給付型)」是名稱的一部分，寫在下一行
                name += sub.split(")")[0] + ")"
            link = re.search(r'href="([^"]+\.pdf)"', c[1])
            # 合作夥伴是保誠人壽（各頁注意事項：「本行合作之保誠人壽保險股份有限公司承保發單」）；產險在 /gi/ 頁，那頁沒有商品卡片
            out.append(item("pru", "保誠人壽", name, cname, urllib.parse.urljoin(base, link.group(1)) if link else None, url))
    return {"id": "b_sc", "name": "渣打銀行", "scope": "full", "sources": src, "items": out}


BANKS = {"ctbc": ctbc, "esun": esun, "taishin": taishin, "dbs": dbs, "hsbc": hsbc, "sc": sc}


NOT_PRODUCT = re.compile(r"投資標的批註條款|附加條款$|標的一覽表$")   # 玉山把投資標的批註條款、附加條款、標的一覽表也列在商品表：是契約的附件或標的清單，不是單獨賣的商品


def dedupe(items):
    """同一張商品在好幾個分類都出現：留一列，分類合併。"""
    seen = {}
    for it in items:
        if NOT_PRODUCT.search(it["product"]):
            continue
        it["product"] = re.sub(r"(附約(?:[(（]\d+[)）])?)條款$", r"\1", it["product"])   # 「關心豁免保險費附約(96)條款」是附約的條款連結，附約本身是商品
        k = (it["insurer"], re.sub(r"[()（）\s\-－–—]", "", it["product"]))
        if k in seen:
            a = seen[k]
            for c in (it.get("category") or "").split("、"):
                if c and c not in (a.get("category") or "").split("、"):
                    a["category"] = (a["category"] + "、" + c) if a.get("category") else c
            a["line"] = a["line"] or it["line"]
            a.setdefault("url", it.get("url"))
        else:
            seen[k] = dict(it)
    return list(seen.values())


def load_old():
    if not os.path.exists(OUT):
        return {}
    t = open(OUT, encoding="utf-8").read()
    return {b["id"]: b for b in json.loads(t[t.index("{"):t.rindex("}") + 1])["banks"]}


def main():
    global OFFLINE
    ap = argparse.ArgumentParser()
    ap.add_argument("--bank", choices=list(BANKS))
    ap.add_argument("--offline", action="store_true")
    a = ap.parse_args()
    OFFLINE = a.offline
    today = dt.date.today().isoformat()
    old = load_old()
    banks = []
    for k, fn in BANKS.items():
        bid = "b_" + k
        if a.bank and a.bank != k and bid in old:
            banks.append(old[bid])
            continue
        b = fn()
        b.setdefault("as_of", today)
        prev = {(i["insurer"], i["product"]): i for i in (old.get(bid) or {}).get("items", [])}
        items = []
        for it in dedupe(b["items"]):
            p = prev.pop((it["insurer"], it["product"]), None)
            it["first_seen"] = p["first_seen"] if p and not p.get("removed") else b["as_of"]
            it["removed"] = None
            items.append(it)
        for p in prev.values():   # 上次有、這次不見：記下架日，列留著
            p["removed"] = p.get("removed") or b["as_of"]
            items.append(p)
        live = [i for i in items if not i["removed"]]
        by = {}
        for i in live:
            by[i["co"] or i["insurer"]] = by.get(i["co"] or i["insurer"], 0) + 1
        b.update(count=len(live), by_company=by, items=items)
        banks.append({k2: b[k2] for k2 in ("id", "name", "scope", "note", "as_of", "sources", "count", "by_company", "items") if k2 in b})
        print(f"{b['name']}：{len(live)} 張（{b['scope']}）{'；' + b['note'] if b.get('note') else ''}")
    body = ",\n".join(
        "{" + ", ".join(f"{json.dumps(k)}: {json.dumps(v, ensure_ascii=False)}" for k, v in b.items() if k != "items")
        + ', "items": [\n' + ",\n".join("  " + json.dumps(i, ensure_ascii=False) for i in b["items"]) + "\n]}" for b in banks)
    with open(OUT, "w", encoding="utf-8") as f:
        f.write("/* data/market/bank-shelf.js — 自動產生（scripts/fetch_bank_shelf.py），不要手改。\n"
                " * 六家銀行官網的保險商品架上清單（F148）；網頁在 js/data-fixes.js 之前載入、agent 也 import，併進 REAL_DATA.shelf。 */\n"
                f'globalThis.BANK_SHELF = {{"generated_by": "scripts/fetch_bank_shelf.py", "banks": [\n{body}\n]}};\n')
    print(f"寫好 {OUT}")


if __name__ == "__main__":
    main()
