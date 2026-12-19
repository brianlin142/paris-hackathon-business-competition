#!/usr/bin/env python3
"""投資型保單連結的全委帳戶（類全委）一手資料（F146）→ data/market/managed-accounts.json

說明書（F110，data/fund-links.json）只有當時印的費用與介紹；這裡補保險公司投資標的平台上每天更新的：
代操投信、經理人、成立日、管理費與保管費、每月淨值、波動、績效（含撥回／不含撥回）、每一次資產撥回（基準日、淨值、每單位金額、年化撥回率）。

來源（說明書印的「最新資訊」網址）：
  cardif  法巴  https://cardif.moneydj.com/  MoneyDJ 代管的投資標的平台：
          清單 /w/query/result/djjson/SearchMcpJSON.djjson?P1=cardif…（Big5 JSON）
          每一檔 /w/mcp/mcp01.djhtm?a=代碼（基本資料）、mcp02_代碼_0_起_迄.djhtm（每日淨值）、mcp03（績效）、mcp04（資產撥回公告）
其他公司見 COMPANIES；抓不到的寫在 _meta.missing。

用法：
  python3 scripts/fetch_managed_accounts.py               # 抓全部（法巴 112 檔約 10 分鐘），網頁快取在 data/market/cache/managed/
  python3 scripts/fetch_managed_accounts.py --offline     # 只用快取重建
  python3 scripts/fetch_managed_accounts.py --only DMA009 # 只抓這幾檔（測試）
規則：只存來源印出來的值；算出來的（波動、近 12 個月撥回率、月底淨值）另放 calc，並寫明算法。同網域間隔 ≥1.2 秒。
"""
import argparse
import datetime as dt
import html as htmlmod
import json
import math
import os
import re
import sys
import time
import unicodedata
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "market", "managed-accounts.json")
OUT_HIST = os.path.join(ROOT, "data", "market", "managed-history.json")   # 完整撥回紀錄＋每月淨值（只有小助手讀）
PAY_KEEP = 12   # 主檔（網頁也載入）每個帳戶留最近幾筆撥回
CACHE = os.path.join(ROOT, "data", "market", "cache", "managed")
FUND_LINKS = os.path.join(ROOT, "data", "fund-links.json")
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36"
DELAY = 1.2
NAV_FROM = "2019-01-01"
TODAY = dt.date.today()

_last = {}
OFFLINE = False


def polite(host):
    wait = DELAY - (time.time() - _last.get(host, 0))
    if wait > 0:
        time.sleep(wait)
    _last[host] = time.time()


def get(url, cache_name, enc="big5", max_age_h=20, body=None):
    """抓網頁（有快取就用快取；快取超過 max_age_h 小時才重抓）。回傳字串；抓不到回 None。"""
    path = os.path.join(CACHE, cache_name)
    if os.path.exists(path) and (OFFLINE or time.time() - os.path.getmtime(path) < max_age_h * 3600):
        return open(path, "rb").read().decode(enc, "replace")
    if OFFLINE:
        return None
    host = url.split("/")[2]
    for attempt in range(3):
        polite(host)
        try:
            hd = {"User-Agent": UA, "Accept-Language": "zh-TW,zh;q=0.9"}
            if body is not None:
                hd.update({"Content-Type": "application/json", "Origin": "https://" + host})
            req = urllib.request.Request(url, headers=hd, data=json.dumps(body).encode() if body is not None else None)
            with urllib.request.urlopen(req, timeout=60) as r:
                b = r.read()
            os.makedirs(os.path.dirname(path), exist_ok=True)
            open(path, "wb").write(b)
            return b.decode(enc, "replace")
        except Exception as e:  # noqa: BLE001
            print(f"  ! {url} {e}（第 {attempt + 1} 次）", file=sys.stderr)
            time.sleep(3 * (attempt + 1))
    return None


def txt(s):
    s = re.sub(r"<br\s*/?>", "\n", s or "")
    s = re.sub(r"<[^>]+>", "", s)
    return re.sub(r"[ \t\r]+", " ", htmlmod.unescape(s)).strip()


def num(s):
    s = (s or "").replace(",", "").replace("%", "").strip()
    try:
        return float(s)
    except ValueError:
        return None


def nkey(name):
    """名稱比對用：NFKC、拿掉警語括號（「（全權委託帳戶之資產撥回機制來源可能為本金）」「（撥回率或撥回金額非固定）」「（本投資標的於…）」）、
    結尾 * ※、各種破折號當成同一個、去空白。"""
    s = unicodedata.normalize("NFKC", name or "")
    s = re.sub(r"\((?:[^()]*?(?:撥回機制|撥回率或|本投資標的|本標的|不提供新契約|僅適用)[^()]*)\)", "", s)
    s = re.sub(r"[*※]", "", s)
    s = re.sub(r"[－—─–‐-]", "-", s)
    return re.sub(r"\s+", "", s)


def th_td(html):
    """<th>標籤</th><td>值</td> 的表格 → dict"""
    out = {}
    for m in re.finditer(r"<th[^>]*>(.*?)</th>\s*<td[^>]*>(.*?)</td>", html, re.S):
        out[re.sub(r"\s+", "", txt(m.group(1)))] = m.group(2)
    return out


def rows(html):
    """<tbody> 裡每一列 → [[格子文字…]]"""
    out = []
    for body in re.findall(r"<tbody>(.*?)</tbody>", html, re.S):
        for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", body, re.S):
            cells = [txt(c) for c in re.findall(r"<td[^>]*>(.*?)</td>", tr, re.S)]
            if cells:
                out.append(cells)
    return out


def bcd_navs(raw):
    """MoneyDJ 走勢圖資料（.djbcd）：「日期,日期,… 淨值,淨值,…」→ [(YYYY-MM-DD, nav)] 由舊到新"""
    if not raw or raw.lstrip().startswith("<"):
        return []
    parts = raw.strip().split(" ")
    if len(parts) < 2:
        return []
    xs, ys = parts[0].split(","), parts[1].split(",")
    out = set()
    for d, v in zip(xs, ys):
        if re.match(r"^\d{8}$", d) and num(v):
            out.add((f"{d[:4]}-{d[4:6]}-{d[6:]}", num(v)))
    return sorted(out)


# ---------------- 算出來的值（calc） ----------------

def calc_nav(navs, payouts):
    """navs: [(YYYY-MM-DD, nav)] 由舊到新；payouts: [{ex: 資產撥回日, amt}]。
    波動 vol_1y／vol_3y＝月報酬（月底淨值＋當月每單位撥回）÷上月底淨值−1 的標準差 × √12（%），只用完整月份、最近 12／36 個月；
    mdd_1y＝近一年每日淨值（撥回日把每單位撥回金額加回去）的最大跌幅（%）；monthly＝每月最後一個淨值日的淨值。"""
    if not navs:
        return None
    add, add_m = {}, {}
    for p in payouts or []:
        if p.get("ex") and p.get("amt") is not None:
            add[p["ex"]] = add.get(p["ex"], 0) + p["amt"]
            add_m[p["ex"][:7]] = add_m.get(p["ex"][:7], 0) + p["amt"]
    monthly = {}
    for d, v in navs:
        monthly[d[:7]] = (d, v)
    ks = sorted(monthly)
    last_day = dt.date.fromisoformat(navs[-1][0])
    if (last_day + dt.timedelta(days=5)).month == last_day.month:   # 最後一個月還沒過完
        ks_full = ks[:-1]
    else:
        ks_full = ks
    mret = [(monthly[b][1] + add_m.get(b, 0)) / monthly[a][1] - 1 for a, b in zip(ks_full, ks_full[1:]) if monthly[a][1]]

    def vol(n):
        xs = mret[-n:]
        if len(xs) < n - 1:   # 一年的日淨值只湊得出 11 個完整月報酬時也算
            return None
        m = sum(xs) / len(xs)
        return round(math.sqrt(sum((x - m) ** 2 for x in xs) / (len(xs) - 1)) * math.sqrt(12) * 100, 2)

    since = (last_day - dt.timedelta(days=365)).isoformat()
    idx, peak, worst = 1.0, 1.0, 0.0
    for (d0, v0), (d1, v1) in zip(navs, navs[1:]):
        if d1 <= since or not v0:
            continue
        idx *= (v1 + add.get(d1, 0)) / v0
        peak = max(peak, idx)
        worst = min(worst, idx / peak - 1)
    return {"vol_1y": vol(12), "vol_3y": vol(36), "mdd_1y": round(worst * 100, 2),
            "monthly": [[k, monthly[k][1]] for k in ks][-60:]}


def calc_payout(payouts, last_nav):
    """近 12 個月撥回合計 ÷ 最新淨值（%）、近 12 個月次數、最近一次。"""
    if not payouts:
        return None
    last = max(p["base"] for p in payouts)
    since = (dt.date.fromisoformat(last) - dt.timedelta(days=365)).isoformat()
    xs = [p for p in payouts if p["base"] > since and p.get("amt") is not None]
    s = sum(p["amt"] for p in xs)
    return {"n_12m": len(xs), "sum_12m": round(s, 6),
            "yield_12m": round(s / last_nav * 100, 2) if last_nav else None,
            "last": max(payouts, key=lambda p: p["base"])}


# ---------------- MoneyDJ 代管平台（法巴） ----------------

def moneydj(co, host, list_p1, only=None):
    base = f"https://{host}"
    raw = get(f"{base}/w/query/result/djjson/SearchMcpJSON.djjson?P1={list_p1}&P2=False&P3=False&P4=False&P5=0", f"{co}/list.json", max_age_h=6)
    if not raw:
        return {}, [f"{co}：投資帳戶清單抓不到"]
    lst = json.loads(raw)["ResultSet"]["Result"]
    out, miss = {}, []
    for i, r in enumerate(lst):
        code = r["V1"].strip()
        if only and code not in only:
            continue
        print(f"  {co} {i + 1}/{len(lst)} {code}", file=sys.stderr)
        a = {"co": co, "code": code, "name": r["V2"].strip(), "risk": r["V3"], "cur": r["V4"], "status": r["V5"],
             "nav_last": [r["V6"].replace("/", "-"), num(r["V8"])]}
        h1 = get(f"{base}/w/mcp/mcp01.djhtm?a={code}", f"{co}/{code}-01.html")
        if not h1:
            miss.append(f"{co} {code}：基本資料抓不到")
            continue
        kv = th_td(h1)
        a.update({"manager": txt(kv.get("受委託投資管理公司")), "kind": txt(kv.get("委託投資種類")), "scope": txt(kv.get("委託投資範圍")),
                  "type": txt(kv.get("標的類型")), "fee_mgmt": txt(kv.get("管理費(%)")), "fee_custody": txt(kv.get("保管費")),
                  "inception": txt(kv.get("成立日期")).replace("/", "-") or None, "pm": txt(kv.get("經理人")) or None})
        if a["fee_mgmt"] and not a["fee_mgmt"].endswith("%") and num(a["fee_mgmt"]) is not None:
            a["fee_mgmt"] += "%"
        docs = {}
        for href, label in re.findall(r'<a href="([^"]+)"[^>]*>([^<]+)</a>', kv.get("文件下載", "")):
            docs[label.strip()] = href if href.startswith("http") else base + href
        a["docs"] = docs
        # 資產撥回公告
        h4 = get(f"{base}/w/mcp/mcp04.djhtm?a={code}", f"{co}/{code}-04.html")
        pays = []
        if h4:
            kv4 = th_td(h4)
            a["payout_method"] = txt(kv4.get("資產撥回方式")) or None
            a["payout_freq"] = txt(kv4.get("資產撥回頻率")) or None
            unit = re.search(r"每單位資產撥回<br>金額\(([^)]+)\)", h4)
            for c in rows(h4):
                if len(c) >= 6 and re.match(r"\d{4}/\d\d/\d\d", c[0]):
                    pays.append({"base": c[0].replace("/", "-"), "ex": c[1].replace("/", "-"), "paid": c[2].replace("/", "-"),
                                 "nav": num(c[3]), "amt": num(c[4]), "rate": c[5] or None})
                elif len(c) >= 5 and re.match(r"\d{4}/\d\d/\d\d", c[0]):   # 轉投入：新增單位
                    pays.append({"base": c[0].replace("/", "-"), "ex": c[1].replace("/", "-"), "paid": c[2].replace("/", "-"),
                                 "nav": num(c[3]), "units": num(c[4])})
            a["payout_unit"] = unit.group(1) if unit else None
            # 轉投入的欄名不同：看表頭
            if pays and "新增單位" in h4 and not unit:
                for p in pays:
                    if "amt" in p:
                        p["units"] = p.pop("amt")
        pays.sort(key=lambda p: p["base"])
        a["payouts"] = pays
        # 績效
        h3 = get(f"{base}/w/mcp/mcp03.djhtm?a={code}", f"{co}/{code}-03.html")
        if h3:
            cols = [txt(c) for c in re.findall(r"<th[^>]*number-state[^>]*>(.*?)</th>", h3, re.S)]
            perf = {}
            for c in rows(h3):
                if c and c[0] in ("資產撥回前", "資產撥回後"):
                    perf[c[0]] = [num(x) for x in c[1:]]
            # 平台的「資產撥回前」＝含撥回的報酬（公式 1）、「資產撥回後」＝只看淨值（公式 2）
            a["perf"] = {"cols": cols, "with": perf.get("資產撥回前"), "without": perf.get("資產撥回後"),
                         "labels": ["資產撥回前", "資產撥回後"]} if perf else None
        # 每日淨值（2019 起）
        h2 = get(f"{base}/w/mcp/mcp02_{code}_0_{NAV_FROM}_{TODAY.isoformat()}.djhtm", f"{co}/{code}-02.html")
        navs = []
        if h2:
            for d, v in re.findall(r"(\d{4}/\d\d/\d\d)</td>\s*<td[^>]*>([\d.]+)</td>", h2):
                navs.append((d.replace("/", "-"), float(v)))
        navs = sorted(set(navs))
        cn = calc_nav(navs, [p for p in pays if "amt" in p])
        cp = calc_payout([p for p in pays if "amt" in p], navs[-1][1] if navs else a["nav_last"][1])
        a["calc"] = {"nav_from": navs[0][0] if navs else None, "nav_n": len(navs), **(cn or {}), "payout": cp}
        a["payouts"] = [[p["base"], p["ex"], p["paid"], p["nav"], p.get("amt"), p.get("rate"), p.get("units")] for p in pays]
        a["source"] = {"name": "法國巴黎人壽投資標的平台（MoneyDJ）", "url": f"{base}/w/mcp/mcp01.djhtm?a={code}",
                       "nav": f"{base}/w/mcp/mcp02.djhtm?a={code}", "perf": f"{base}/w/mcp/mcp03.djhtm?a={code}",
                       "payout": f"{base}/w/mcp/mcp04.djhtm?a={code}"}
        out[f"{co}:{code}"] = a
    return out, miss


# ---------------- 台灣人壽（MoneyDJ 代管，178.taiwanlife.com） ----------------

def roc(d):
    """115/12/01 → 2026-12-01；2014/8/26 → 2014-08-26"""
    m = re.match(r"(\d{2,4})/(\d{1,2})/(\d{1,2})", (d or "").strip())
    if not m:
        return None
    y = int(m.group(1))
    y = y + 1911 if y < 1000 else y
    return f"{y:04d}-{int(m.group(2)):02d}-{int(m.group(3)):02d}"


def taiwanlife(only=None):
    co, base = "taiwanlife", "https://178.taiwanlife.com"
    raw = get(f"{base}/w/djjson/CtbclifeSearchJSONNEW.djjson?P1=ctbclife&P2=False&P3=False&P4=0&P5=0&LIST=DA", f"{co}/list.json", max_age_h=6)
    if not raw:
        return {}, [f"{co}：全委帳戶清單抓不到"]
    lst = [r for r in json.loads(raw)["ResultSet"]["Result"] if r.get("V2") and r["V2"] != "-"]
    out, miss = {}, []
    for i, r in enumerate(lst):
        code = r["V2"].strip()
        if only and code not in only:
            continue
        print(f"  {co} {i + 1}/{len(lst)} {code}", file=sys.stderr)
        q = f"a=ctbclife&b={code}&std="
        a = {"co": co, "code": code, "name": r["V3"].strip(), "risk": r.get("V28") if r.get("V28") != "-" else None,
             "cur": r.get("V26"), "status": None, "nav_last": [roc(r["V1"]), num(r.get("V18"))]}
        h1 = get(f"{base}/w/wta/ta101.djhtm?{q}", f"{co}/{code}-101.html")
        if not h1:
            miss.append(f"{co} {code}：基本資料抓不到")
            continue
        kv = th_td(h1)
        fees = txt(kv.get("經理費/保管費(%)")).split("/")
        pm = txt(kv.get("經理人"))
        a.update({"manager": (r.get("V7") if r.get("V7") not in (None, "-") else None), "kind": txt(kv.get("商品類型")) or None,
                  "scope": txt(kv.get("投資區域")) or None, "type": "全委帳戶",
                  "fee_mgmt": (fees[0].strip() + "%") if fees and num(fees[0]) is not None else None,
                  "fee_custody": (fees[1].strip() + "%") if len(fees) > 1 and num(fees[1]) is not None else None,
                  "inception": roc(txt(kv.get("成立日期"))), "pm": re.sub(r"^姓名[:：]", "", pm) or None,
                  "aum": txt(kv.get("目前規模")).replace("\u3000", " ") or None, "custodian": txt(kv.get("保管機構")) or None})
        a["docs"] = {lab.strip(): base + path for path, lab in re.findall(r"gogogo\('([^']+)'\);\">(?:&nbsp;)?([^<]+)</A>", h1, re.I)}
        sub = re.search(r"href='(/savefile/[^']+)'", h1)
        if sub:
            a["docs"]["投資子標的"] = base + sub.group(1)
        prods = re.findall(r"(台灣人壽[^<\n]*?保險[^<\n]*?)(?:<|\n)", h1)
        a["policies"] = sorted({txt(x).strip() for x in prods})[:80]
        # 資產撥回
        h5 = get(f"{base}/w/wta/ta105.djhtm?{q}", f"{co}/{code}-105.html")
        pays = []
        if h5:
            for c in rows(h5):
                if len(c) >= 4 and roc(c[0]) and "撥回" in c[1]:
                    pays.append({"base": roc(c[0]), "ex": roc(c[0]), "paid": None, "nav": None, "amt": num(c[2]), "rate": None})
            if pays:
                a["payout_unit"] = next((c[3] for c in rows(h5) if len(c) >= 4 and roc(c[0])), None)
        a["payout_freq"] = txt(kv.get("配息方式")) or None
        a["payout_method"] = None
        pays.sort(key=lambda p: p["base"])
        # 績效與標準差
        h3 = get(f"{base}/w/wta/ta103.djhtm?{q}", f"{co}/{code}-103.html")
        if h3:
            t3 = re.sub(r"\s+", " ", txt(re.sub(r"<script.*?</script>", "", h3, flags=re.S)))
            m = re.search(r"投資績效\(%\) ((?:\S+ ){8})含資產撥回 ((?:\S+ ){8})不含資產撥回 ((?:\S+ ){8})", t3 + " ")
            sd = re.search(r"標準差\(%\) 一年 兩年 三年 (\S+) (\S+) (\S+)", t3)
            if m:
                a["perf"] = {"cols": [x + "(%)" for x in m.group(1).split()], "with": [num(x) for x in m.group(2).split()],
                             "without": [num(x) for x in m.group(3).split()], "labels": ["含資產撥回", "不含資產撥回"]}
            if sd:
                a["sd"] = {"一年": num(sd.group(1)), "兩年": num(sd.group(2)), "三年": num(sd.group(3))}
        # 每日淨值
        h2 = get(f"{base}/w/wta/ta102_ctbclife_{code}_0_{NAV_FROM}_{TODAY.isoformat()}.djhtm", f"{co}/{code}-102.html")
        navs = []
        if h2:
            for d, v in re.findall(r"(\d{4}/\d\d?/\d\d?)</td>\s*<td[^>]*>([\d.]+)</td>", h2):
                navs.append((roc(d), float(v)))
        navs = sorted(set(navs))
        cn = calc_nav(navs, pays)
        cp = calc_payout(pays, navs[-1][1] if navs else a["nav_last"][1])
        a["calc"] = {"nav_from": navs[0][0] if navs else None, "nav_n": len(navs), **(cn or {}), "payout": cp}
        a["payouts"] = [[p["base"], p["ex"], p["paid"], p["nav"], p.get("amt"), p.get("rate"), None] for p in pays]
        a["source"] = {"name": "台灣人壽投資標的平台（MoneyDJ）", "url": f"{base}/w/wta/ta101.djhtm?{q}",
                       "nav": f"{base}/w/wta/ta102.djhtm?{q}", "perf": f"{base}/w/wta/ta103.djhtm?{q}",
                       "payout": f"{base}/w/wta/ta105.djhtm?{q}"}
        out[f"{co}:{code}"] = a
    return out, miss


# ---------------- 凱基人壽（MoneyDJ 代管，kgilife.moneydj.com「類全委標的查詢」） ----------------

def kgi(only=None):
    co, base = "kgi", "https://kgilife.moneydj.com"
    h0 = get(f"{base}/w/wf/wfv/wfv01.djhtm", f"{co}/list.html", max_age_h=6)
    if not h0:
        return {}, [f"{co}：類全委標的清單抓不到"]
    sel = re.search(r'<select name="selFV".*?</select>', h0, re.S | re.I)
    lst, seen = [], set()
    for code, name in re.findall(r'<option value="([^"]+)"[^>]*>([^<]+)</option>', sel.group(0) if sel else "", re.I):
        if code not in seen:
            seen.add(code)
            lst.append((code.strip(), txt(name)))
    out, miss = {}, []
    for i, (code, short) in enumerate(lst):
        if only and code not in only:
            continue
        print(f"  {co} {i + 1}/{len(lst)} {code}", file=sys.stderr)
        h1 = get(f"{base}/w/wf/wfv/wfv01.djhtm?a={code}", f"{co}/{code}-01.html")
        if not h1:
            miss.append(f"{co} {code}：基本資料抓不到")
            continue
        kv = th_td(h1)
        g = lambda k: txt(kv.get(k)) or None   # noqa: E731
        name = g("標的名稱") or short
        pm = g("經理人") or ""
        a = {"co": co, "code": code, "name": name, "risk": None, "cur": g("計價幣別"), "status": None,
             "manager": g("投資管理機構名稱"), "kind": None, "scope": g("投資區域"), "type": g("標的類型"),
             "fee_mgmt": g("經理費"), "fee_custody": g("保管費"), "inception": (g("成立日期") or "").replace("/", "-") or None,
             "pm": None if pm.startswith("請參閱") else re.sub(r"\(經理人如有異動.*$", "", pm).strip() or None,
             "aum": g("資產規模"), "custodian": g("保管機構"), "strategy": g("投資策略"), "holdings": g("投資標的")}
        rk = re.search(r"風險等級</th>\s*<td[^>]*>([^<]+)<", h1)
        a["risk"] = rk.group(1).strip() if rk else None
        a["policies"] = sorted({n for _c, n in re.findall(r"getPDUrl\('([^']*)','([^']+)'\)", h1)})
        mp = re.search(r'openFVPaper\("([^"]+)"\)', h1)
        a["docs"] = {"月報": base + mp.group(1)} if mp else {}
        # 收益分配／資產提減
        h4 = get(f"{base}/w/wf/wfv/wfv04.djhtm?a={code}", f"{co}/{code}-04.html")
        pays = []
        for c in rows(h4 or ""):
            if len(c) >= 4 and re.match(r"\d{4}/\d\d/\d\d", c[0]):
                d = c[0].replace("/", "-")
                p = {"base": d, "ex": d, "paid": None, "nav": None, "amt": None, "rate": None}
                if "單位" in c[1] or "比例" in c[1]:
                    p["units"] = num(c[2])
                else:
                    p["amt"] = num(c[2])
                p["kind"] = c[1]
                pays.append(p)
        pays.sort(key=lambda p: p["base"])
        a["payout_unit"] = next((c[3] for c in rows(h4 or "") if len(c) >= 4), None)
        a["payout_freq"] = None
        a["payout_method"] = "現金撥回" if "現金撥回" in name else ("單位撥回" if "單位撥回" in name else None)
        # 績效
        h3 = get(f"{base}/w/wf/wfv/wfv03.djhtm?a={code}", f"{co}/{code}-03.html")
        if h3:
            # 每段（<h4>含／不含資產撥回(提減)績效</h4>）底下幾個表格，th 與 td 一格對一格；N/A（成立未滿那個期間）存 null，不能跳過，不然後面的值會錯位
            secs = re.split(r"<h4[^>]*>", h3)
            def block(label):
                for sec in secs[1:]:
                    head = txt(sec.split("</h4>", 1)[0])
                    if label not in head or (not label.startswith("不") and "不含" in head):
                        continue
                    body = sec.split("</h4>", 1)[1] if "</h4>" in sec else sec
                    cols, vals = [], []
                    for tb in re.findall(r"<table.*?</table>", body, flags=re.S | re.I):
                        ths = [re.sub(r"\s+", "", txt(x)).replace("報酬率(%)", "(%)") for x in re.findall(r"<th(?:\s[^>]*)?>(.*?)</th>", tb, flags=re.S | re.I)]
                        tds = [re.sub(r"\s+", "", txt(x)) for x in re.findall(r"<td(?:\s[^>]*)?>(.*?)</td>", tb, flags=re.S | re.I)]
                        if not ths or not all(x.endswith("(%)") for x in ths):   # 績效表之後的附註等表格
                            continue
                        if len(ths) != len(tds):
                            return None, None
                        cols += [x if x.endswith("(%)") else x + "(%)" for x in ths]
                        vals += [num(x) if re.match(r"^-?[\d.,]+$", x) else None for x in tds]
                    return cols, vals
                return None, None
            c1, v1 = block("不含資產撥回(提減)")
            c2, v2 = block("含資產撥回(提減)")
            if c1 and v1:
                a["perf"] = {"cols": c1, "with": v2 if c2 == c1 else None, "without": v1,
                             "labels": ["含資產撥回(提減)績效", "不含資產撥回(提減)績效"]}
        # 淨值：表格只給一年，走勢圖資料（BCDFVNavList）從成立日起
        navs = bcd_navs(get(f"{base}/w/bcd/BCDFVNavList.djbcd?fid={code}&bDate={NAV_FROM}&eDate={TODAY.isoformat()}", f"{co}/{code}-bcd.txt"))
        cash = [p for p in pays if p.get("amt") is not None]
        cn = calc_nav(navs, cash)
        a["nav_last"] = list(navs[-1]) if navs else None
        cp = calc_payout(cash, navs[-1][1] if navs else None)
        a["calc"] = {"nav_from": navs[0][0] if navs else None, "nav_n": len(navs), **(cn or {}), "payout": cp}
        a["payouts"] = [[p["base"], p["ex"], p["paid"], p["nav"], p.get("amt"), p.get("rate"), p.get("units")] for p in pays]
        a["source"] = {"name": "凱基人壽投資型保險專區（MoneyDJ）", "url": f"{base}/w/wf/wfv/wfv01.djhtm?a={code}",
                       "nav": f"{base}/w/wf/wfv/wfv02.djhtm?a={code}", "perf": f"{base}/w/wf/wfv/wfv03.djhtm?a={code}",
                       "payout": f"{base}/w/wf/wfv/wfv04.djhtm?a={code}"}
        out[f"{co}:{code}"] = a
    return out, miss


# ---------------- 富邦人壽（invest.fubonlife.com.tw 的 JSON API） ----------------

def fubon(only=None):
    co, base = "fubon", "https://invest.fubonlife.com.tw"
    raw = get(f"{base}/api/asset/diaCenter/getAssets", f"{co}/list.json", enc="utf-8", max_age_h=6, body={})
    if not raw:
        return {}, [f"{co}：全委帳戶清單抓不到"]
    groups = json.loads(raw).get("data") or []
    out, miss, aliases = {}, [], []
    n = sum(len(g.get("codes") or []) for g in groups)
    i = 0
    for g in groups:
        for c in g.get("codes") or []:
            i += 1
            code = c["assetFbCode"].strip()
            if only and code not in only:
                continue
            print(f"  {co} {i}/{n} {code}", file=sys.stderr)
            rng = {"assetFbCode": code, "startDate": NAV_FROM.replace("-", "/"), "endDate": TODAY.strftime("%Y/%m/%d")}
            def api(ep, tag):
                r = get(f"{base}/api/discretionary/{ep}", f"{co}/{code}-{tag}.json", enc="utf-8", body=rng)
                try:
                    return json.loads(r).get("data") if r else None
                except ValueError:
                    return None
            info = api("getDiscretionaryInfo", "info") or {}
            if not info:
                # 同一群組的別名代碼（年金商品用的另一個代碼，平台回 data:null）：記在群組裡第一個抓得到的代碼下，不算缺
                aliases.append((g, code))
                continue
            fees = (info.get("managementAndCustodianFee") or "").split("/")
            a = {"co": co, "code": code, "name": info.get("accountName") or g.get("assetChName"),
                 "group": g.get("optionFbCode"), "group_name": g.get("assetChName"), "income_type": c.get("incomeType"),
                 "risk": info.get("riskLevel"), "cur": info.get("pricingCurrency"), "status": None,
                 "manager": info.get("companyName"), "kind": info.get("investmentType"), "scope": info.get("investmentRegion"),
                 "type": "全權委託投資帳戶", "fee_mgmt": fees[0].strip() if fees and fees[0].strip() else None,
                 "fee_custody": fees[1].strip() if len(fees) > 1 else None,
                 "inception": roc(re.sub(r"民國(\d+)年(\d+)月(\d+)日.*", r"\1/\2/\3", info.get("investmentStartDate") or "")),
                 "pm": None, "sd_group": num(g.get("annualizedSD"))}
            a["docs"] = {f["fileName"]: base + f["filePath"] for f in info.get("files") or [] if f.get("filePath")}
            a["policies"] = sorted({x["name"] for x in (info.get("insurancesOnSale") or []) + (info.get("insurancesOffSale") or [])})
            meth = api("diaCenter/getDiaDividendMethod", "method") or {}
            a["payout_method"] = meth.get("method") or None
            a["payout_freq"] = meth.get("frequency") or None
            a["payout_rule"] = {k: meth.get(k) for k in ("baseDay", "effectiveDay", "paymentDay") if meth.get(k)} or None
            pays = []
            for d in api("getDiscretionaryDividends", "div") or []:
                dd = (d.get("redemptionDate") or "").replace("/", "-")
                if dd:
                    pays.append({"base": dd, "ex": dd, "paid": None, "nav": None, "amt": d.get("redemptionAmount"), "rate": None})
            pays.sort(key=lambda p: p["base"])
            pf = api("getDiscretionaryPerformanceList", "perf") or {}
            keys = [("Ytd", "今年以來(%)"), ("1Month", "一個月(%)"), ("3Month", "三個月(%)"), ("6Month", "六個月(%)"),
                    ("1Year", "一年(%)"), ("2Year", "二年(%)"), ("3Year", "三年(%)"), ("5Year", "五年(%)")]
            if pf:
                w = [num(str(pf.get(f"return{k}WithDividend"))) for k, _ in keys] + [num(str(pf.get("sinceInceptionReturnWithDividend")))]
                wo = [num(str(pf.get(f"return{k}WithoutDividend"))) for k, _ in keys] + [num(str(pf.get("sinceInceptionReturnWithoutDividend")))]
                a["perf"] = {"cols": [l for _, l in keys] + ["成立以來(%)"], "with": w, "without": wo,
                             "labels": ["含資產撥回", "不含資產撥回"], "as_of": (pf.get("dateWithDividend") or "").replace("/", "-")}
            navs = sorted(set(((x.get("date") or "").replace("/", "-"), num(x.get("nav"))) for x in api("getDiscretionaryNavs", "nav") or [] if x.get("date") and num(x.get("nav"))))
            cash = [p for p in pays if p.get("amt") is not None]
            cn = calc_nav(navs, cash)
            a["nav_last"] = list(navs[-1]) if navs else None
            cp = calc_payout(cash, navs[-1][1] if navs else None)
            a["calc"] = {"nav_from": navs[0][0] if navs else None, "nav_n": len(navs), **(cn or {}), "payout": cp}
            a["payouts"] = [[p["base"], p["ex"], p["paid"], p["nav"], p.get("amt"), p.get("rate"), None] for p in pays]
            a["source"] = {"name": "富邦人壽投資型保險專區", "url": f"{base}/funds/overview/DIA/{g.get('optionCompany')}/{code}"}
            out[f"{co}:{code}"] = a
    for g, code in aliases:
        host = next((out[f"{co}:{c['assetFbCode'].strip()}"] for c in g.get("codes") or [] if f"{co}:{c['assetFbCode'].strip()}" in out), None)
        if host:
            host.setdefault("alias_codes", []).append(code)
        else:
            miss.append(f"{co} {code}：基本資料抓不到")
    return out, miss


# ---------------- 國泰人壽（MoneyDJ 代管，fund.cathaylife.com.tw） ----------------

def cathay(only=None):
    co, base = "cathay", "https://fund.cathaylife.com.tw"
    raw = get(f"{base}/w/query/result/djjson/SearchJSON.djjson?P1=cathlife&P2=False&P3=False&P4=False&P5=0&m=0&Change=1&T=1-FV", f"{co}/list.json", max_age_h=6)
    if not raw:
        return {}, [f"{co}：委託投資帳戶清單抓不到"]
    lst = json.loads(raw)["ResultSet"]["Result"]
    out, miss = {}, []
    for i, r in enumerate(lst):
        code = (r.get("V29") or r.get("V40") or "").strip()
        if not code or (only and code not in only):
            continue
        print(f"  {co} {i + 1}/{len(lst)} {code}", file=sys.stderr)
        h1 = get(f"{base}/w/wfv/wfv01.djhtm?a={code}", f"{co}/{code}-01.html")
        if not h1:
            miss.append(f"{co} {code}：基本資料抓不到")
            continue
        kv = th_td(h1)
        g = lambda k: txt(kv.get(k)) or None   # noqa: E731
        fee = g("經理費(%)")
        a = {"co": co, "code": code, "name": g("標的名稱") or txt(r.get("V3")), "risk": g("風險報酬等級"), "cur": g("幣別") or r.get("V26"),
             "status": None, "manager": g("投資機構"), "kind": None, "scope": None, "type": g("標的類型"),
             "fee_mgmt": (fee + "%") if fee and num(fee) is not None else fee, "fee_custody": None,
             "inception": g("成立日期"), "pm": None,
             "payout_method": g("撥回資產方式"), "payout_freq": g("撥回資產頻率"),
             "payout_rule_text": g("撥回資產規則"), "payout_calc_text": g("撥回資產計算方式")}
        a["docs"] = {lab.strip(): url.split("#")[0] for url, lab in re.findall(r'data-param="([^"]+)"[^>]*>([^<]+)</a>', h1)}
        pol = re.search(r"相關保險商品(.*?)</table>", h1, re.S)
        sec = (pol.group(1) if pol else "").replace("<已停售/暫時停止銷售>", "（停售）")
        a["policies"] = sorted({txt(x) for x in re.findall(r'<div class="col-md-6 col-xs-12">(.*?)</div>', sec, re.S) if txt(x)})
        # 撥回資產狀況
        h4 = get(f"{base}/w/wfv/wfv04.djhtm?a={code}", f"{co}/{code}-04.html")
        pays = []
        for c in rows(h4 or ""):
            if len(c) >= 4 and re.match(r"\d{4}-\d\d-\d\d", c[0]):
                p = {"base": c[0], "ex": c[0], "paid": None, "nav": None, "amt": None, "rate": None, "kind": c[1]}
                if "單位" in c[1]:
                    p["units"] = num(c[2])
                else:
                    p["amt"] = num(c[2])
                pays.append(p)
        pays.sort(key=lambda p: p["base"])
        a["payout_unit"] = next((c[3] for c in rows(h4 or "") if len(c) >= 4 and re.match(r"\d{4}-", c[0])), None)
        # 績效
        h3 = get(f"{base}/w/wfv/wfv03.djhtm?a={code}", f"{co}/{code}-03.html")
        if h3:
            t3 = re.sub(r"\s+", " ", txt(re.sub(r"<script.*?</script>|<select.*?</select>", "", h3, flags=re.S | re.I)))
            m = re.search(r"報酬率 ((?:\S+ ){9})不含資產撥回 ?((?:\S+ ){9})含資產撥回 ?((?:\S+ ){9})", t3 + " ")
            if m:
                a["perf"] = {"cols": [x + "(%)" for x in m.group(1).split()], "with": [num(x) for x in m.group(3).split()],
                             "without": [num(x) for x in m.group(2).split()], "labels": ["含資產撥回", "不含資產撥回"]}
        navs = bcd_navs(get(f"{base}/w/bcd/fvBCDNavList.djbcd?a={code}&b=0&c={NAV_FROM}&d={TODAY.isoformat()}", f"{co}/{code}-bcd.txt"))
        cash = [p for p in pays if p.get("amt") is not None]
        cn = calc_nav(navs, cash)
        a["nav_last"] = list(navs[-1]) if navs else None
        cp = calc_payout(cash, navs[-1][1] if navs else None)
        a["calc"] = {"nav_from": navs[0][0] if navs else None, "nav_n": len(navs), **(cn or {}), "payout": cp}
        a["payouts"] = [[p["base"], p["ex"], p["paid"], p["nav"], p.get("amt"), p.get("rate"), p.get("units")] for p in pays]
        a["source"] = {"name": "國泰人壽投資標的專區（MoneyDJ）", "url": f"{base}/w/wfv/wfv01.djhtm?a={code}",
                       "nav": f"{base}/w/wfv/wfv02.djhtm?a={code}", "perf": f"{base}/w/wfv/wfv03.djhtm?a={code}",
                       "payout": f"{base}/w/wfv/wfv04.djhtm?a={code}"}
        out[f"{co}:{code}"] = a
    return out, miss


COMPANIES = {
    "cardif": lambda only: moneydj("cardif", "cardif.moneydj.com", "cardif", only),
    "taiwanlife": taiwanlife,
    "kgi": kgi,
    "fubon": fubon,
    "cathay": cathay,
}


def link_funds(accounts):
    """跟 data/fund-links.json 的全委帳戶對起來：法巴用代碼，其他用名稱（nkey）。回傳 {帳戶鍵: [標的鍵…]}"""
    try:
        fl = json.load(open(FUND_LINKS, encoding="utf-8"))
    except FileNotFoundError:
        return {}
    by_code, by_name = {}, {}
    for k, a in accounts.items():
        for c in [a["code"]] + a.get("alias_codes", []):
            by_code.setdefault((a["co"], c), k)
        by_name.setdefault(nkey(a["name"]), k)
    for k, a in accounts.items():   # 富邦：說明書寫群組名（不分現金／單位數撥回），對到群組的第一個代碼（現金撥回）
        if a.get("group_name"):
            by_name.setdefault(nkey(a["group_name"]), k)
    links = {}
    for fk, f in fl.get("_funds", {}).items():
        if f.get("type") != "managed":
            continue
        k = None
        if f.get("code"):
            for co in COMPANIES:
                k = k or by_code.get((co, f["code"].strip()))
        k = k or by_name.get(nkey(f.get("name")))
        if k:
            links.setdefault(k, []).append(fk)
    return links


def main():
    global OFFLINE
    ap = argparse.ArgumentParser()
    ap.add_argument("--offline", action="store_true")
    ap.add_argument("--only", default="")
    ap.add_argument("--co", default="")
    args = ap.parse_args()
    OFFLINE = args.offline
    only = set(x.strip() for x in args.only.split(",") if x.strip()) or None
    old = {}
    if os.path.exists(OUT):
        old = json.load(open(OUT, encoding="utf-8")).get("accounts", {})
        if os.path.exists(OUT_HIST):   # 主檔只留最近的撥回、沒有每月淨值，從歷史檔放回來再合併
            h = json.load(open(OUT_HIST, encoding="utf-8"))
            for k, rows in h.get("payouts", {}).items():
                if k in old:
                    old[k]["payouts"] = rows
            for k, ms in h.get("monthly", {}).items():
                if k in old and old[k].get("calc") is not None:
                    old[k]["calc"]["monthly"] = ms
    accounts, missing = dict(old) if (only or args.co) else {}, []
    for co, fn in COMPANIES.items():
        if args.co and co != args.co:
            continue
        got, miss = fn(only)
        accounts.update(got)
        missing += miss
    links = link_funds(accounts)
    for k, a in accounts.items():
        a["fund_keys"] = sorted(links.get(k, []))
    meta = {
        "built": dt.datetime.now().strftime("%Y-%m-%d %H:%M"),
        "note": "全委帳戶（類全委）的一手資料，來源是保險公司投資標的平台；calc 是程式算的：vol_1y／vol_3y＝月報酬（月底淨值＋當月每單位撥回）標準差×√12（%，完整月份、最近 12／36 個月）、mdd_1y＝近一年最大跌幅（含撥回，%）、payout.yield_12m＝近 12 個月每單位撥回合計÷最新淨值（%）、每月淨值與完整撥回紀錄在 managed-history.json，這裡的 payouts 只留最近 12 筆（payouts_n＝全部筆數）。perf 照抄平台：with＝含撥回的報酬（法巴平台叫「資產撥回前」）、without＝只看淨值（「資產撥回後」）；sd 是平台公布的標準差（台灣人壽），跟 calc 的波動算法不同、照抄。",
        "payout_cols": ["基準日", "資產撥回日", "實際分配日", "基準日淨值", "每單位撥回金額", "年化撥回率", "新增單位"],
        "companies": sorted({a["co"] for a in accounts.values()}),
        "n": len(accounts), "linked": sum(1 for a in accounts.values() if a["fund_keys"]),
        "missing": missing,
    }
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    # 完整撥回紀錄與每月淨值另存 managed-history.json（只有小助手讀）；主檔（網頁也載入）每個帳戶只留最近 PAY_KEEP 筆撥回，payouts_n 是全部筆數
    full = {k: a.get("payouts") or [] for k, a in sorted(accounts.items())}
    monthly = {k: (a.get("calc") or {}).get("monthly") or [] for k, a in sorted(accounts.items())}
    slim = {}
    for k, a in sorted(accounts.items()):
        b = dict(a)
        b["payouts_n"] = len(full[k])
        b["payouts"] = full[k][-PAY_KEEP:]
        if b.get("calc") is not None:
            b["calc"] = {x: y for x, y in b["calc"].items() if x != "monthly"}
        slim[k] = b
    meta["payouts_keep"] = PAY_KEEP
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump({"_meta": meta, "accounts": slim}, f, ensure_ascii=False, separators=(",", ":"))
    with open(OUT_HIST, "w", encoding="utf-8") as f:
        json.dump({"_meta": {"built": meta["built"], "payout_cols": meta["payout_cols"], "monthly": "每月最後一個淨值日 [日期, 淨值]，最近 60 個月"},
                   "payouts": full, "monthly": monthly}, f, ensure_ascii=False, separators=(",", ":"))
    print(f"全委帳戶 {meta['n']} 檔（{', '.join(meta['companies'])}），對到說明書標的 {meta['linked']} 檔；"
          f"{os.path.getsize(OUT) // 1024} KB＋歷史 {os.path.getsize(OUT_HIST) // 1024} KB")
    for m in missing:
        print("  缺：", m)


if __name__ == "__main__":
    main()
