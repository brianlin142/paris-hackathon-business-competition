#!/usr/bin/env python3
"""scripts/fund_links_fubon.py — 富邦人壽（fubon）說明書的投資標的（F110），給 scripts/extract_fund_links.py 呼叫。

parse(pdf, db_pages, npages) → {"funds": [...], "rebates": [...]}（欄位見 extract_fund_links.py 的 to_fund）。

富邦的說明書只有一種版面（24 份都一樣），「四、投資標的簡介」分三段：
- 投資標的說明一：總表（座標）。基金型態、種類是直書的合併格；投資標的、投資地區／地理分佈、基金規模、
  投資績效（一年（或成立至今）、二年、三年，累積報酬 %）、風險係數（年化標準差 %，一年、二年、三年）、計價幣別。
  只有全委帳戶的商品，這張表只列貨幣帳戶、專屬帳戶。
- 投資標的說明二：逐檔文字介紹，依「1.開放型基金／2.指數股票型基金／3.主動式交易所交易基金／4.貨幣帳戶及專屬帳戶」分節、
  每節依管理機構（投信、總代理）分組，每檔「◎ 名稱」。管理機構、ETF 的追蹤指數與交易所、風險等級（投資風險那段寫的 RR）從這裡來。
- 投資標的說明三（只有全委帳戶的商品是說明二）【全權委託投資帳戶】：逐帳戶文字介紹（『帳戶名稱』），
  管理事業、種類、範圍、風險等級、幣別、費用、提解（撥回）表、績效、年化標準差都在這段。
費用：基金、ETF 沒有逐檔的經理費；本公司收的申購手續費、贖回費用、帳戶管理費在「三、費用表」依標的類型寫一次（照抄）。
通路報酬：「(三)通路報酬」那張表（投資機構、通路服務費分成）。

用法（抽查）：python3 scripts/fund_links_fubon.py P577
"""
import re, sqlite3, sys, unicodedata
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from extract_fund_links import words_of, join, CUR_RE, CUR_CODE, NOTE_RE, num, clean, pct  # noqa: E402

CUR_WORDS = sorted(CUR_CODE, key=len, reverse=True)


def nf(s):
    return unicodedata.normalize("NFKC", s or "")


def key_of(name):
    """名稱比對鍵：拿掉括號說明、空白、星號，全形轉半形，英文小寫"""
    s = re.sub(r"[\s*＊]", "", nf(name))
    s = NOTE2.sub("", NOTE_RE.sub("", s)).replace("–", "-").replace("—", "-").replace("－", "-")
    return s.lower()


NOTE2 = re.compile(r"\s*\((?:本基金|本子基金|基金之|基金並無)[^()]*\)")   # 名稱後面的括號說明（本基金採匯率避險、基金之配息來源…）
CJK = "　-〿一-鿿＀-￯"


def fund_name(s):
    """名稱：拿掉括號說明（配息來源可能為本金…）、註記星號；中文旁邊的空白拿掉，英數字之間的空白留一個"""
    s = clean(nf(s)) or ""
    s = s.replace("*", "")
    s = re.sub(rf"\s+(?=[{CJK}])|(?<=[{CJK}])\s+", "", s)
    s = NOTE2.sub("", NOTE_RE.sub("", s))
    s = re.sub(r"\s*-\s*", "-", s)
    return s.strip()


def join_words(ws):
    """一格的字：依行、再依 x 接起來，字和字之間放一個空白（中文旁邊的空白在 fund_name 拿掉）"""
    ws = sorted(ws, key=lambda w: ((w[1] + w[3]) / 2, w[0]))
    lines = []
    for w in ws:
        c = (w[1] + w[3]) / 2
        if lines and abs(lines[-1][0] - c) <= 2.5: lines[-1][1].append(w)
        else: lines.append([c, [w]])
    return " ".join(w[4] for _, l in lines for w in sorted(l, key=lambda w: w[0]))


# ---------- 逐頁文字（db）：去掉頁首兩行 ----------
HEAD_LINE = re.compile(r"^\s*(?:[A-Z]{3,5}\d{7}\s+\d+/\d+|商品代號[:：]\S*)\s*$")


def doc_lines(db_pages):
    out = []
    for pg in sorted(db_pages):
        for l in nf(db_pages[pg]).split("\n"):
            if HEAD_LINE.match(l): continue
            out.append((pg, l.rstrip()))
    return out


def find_line(lines, pat, start=0):
    r = re.compile(pat)
    for i in range(start, len(lines)):
        if r.search(lines[i][1]): return i
    return None


# ---------- 說明一：總表（座標） ----------
HDR_WORD = re.compile(r"^(?:一年|二年|三年|\(或成|立至|今\)|一|二|三|年|型|種|態|類|地|區|基金|投|資|投資|計價|幣別|地理分佈|地理|分佈|投資地區|基金規模|"
                      r"投資標的|發行/總代理|/管理機構|名稱及地址|風險係數|投資績效.*|\(年化標準差.*|年化標準差|\(%\)|%\)|型種|態類)$")


def runs(chars):
    """直書的字（同一欄、依 y 排）→ 連續的一段一段：[(y0, y1, 文字)]"""
    out = []
    for w in sorted(chars, key=lambda w: (w[1], w[0])):
        if out and abs(w[1] - out[-1][2][-1][1]) < 1: continue   # 粗體是同一個字印兩次（x 錯開一點）：只留一個
        if out and w[1] - out[-1][1] < 3: out[-1][1] = max(out[-1][1], w[3]); out[-1][2].append(w)
        else: out.append([w[1], w[3], [w]])
    return [(a, b, "".join(nf(x[4]) for x in l)) for a, b, l in out]


def line_groups(ws):
    """一欄的字 → 行：[(中心 y, 上緣, 下緣, [字])]"""
    out = []
    for w in sorted(ws, key=lambda w: ((w[1] + w[3]) / 2, w[0])):
        c = (w[1] + w[3]) / 2
        if out and abs(out[-1][0] - c) <= 2.5: out[-1][3].append(w); out[-1][2] = max(out[-1][2], w[3])
        else: out.append([c, w[1], w[3], [w]])
    return out


def centered_partition(lines, anchors):
    """表格的格子都上下置中：依序替每個錨（幣別字的中心）挑一段連續的行，讓這段的中心最接近錨。回傳 [[行]]"""
    out, s = [], 0
    for i, a in enumerate(anchors):
        nxt = anchors[i + 1] if i + 1 < len(anchors) else 1e9
        cands = []
        for j in range(s, len(lines)):
            if lines[j][0] >= nxt - 1: break
            cands.append(j)
        best, bn = 7.0, 0   # 一行都不拿的成本：半行高
        for n in range(1, len(cands) + 1):
            m = sum(lines[j][0] for j in cands[:n]) / n
            if abs(m - a) < best - 1e-6: best, bn = abs(m - a), n
        # 錨上面還沒分到的行一定屬於這一列（上一列已經結束）
        forced = sum(1 for j in cands if lines[j][0] < a - 1)
        bn = max(bn, forced) if bn or forced else 0
        out.append([lines[j] for j in cands[:bn]])
        s += bn
    return out


def bounds_of(cols, ws):
    """欄的中心 → 分界：兩欄中心之間，資料字覆蓋最少（最寬的空隙）的位置"""
    cols = sorted(cols, key=lambda c: c[1])
    bounds = []
    for (ka, ca), (kb, cb) in zip(cols, cols[1:]):
        segs = sorted((max(w[0], ca), min(w[2], cb)) for w in ws if w[2] > ca and w[0] < cb and not (w[0] <= ca and w[2] >= cb))
        best, at, cur = 0, (ca + cb) / 2, ca
        for a, b in segs:
            if a - cur > best: best, at = a - cur, (cur + a) / 2
            cur = max(cur, b)
        if cb - cur > best: at = (cur + cb) / 2
        bounds.append(at)
    return [k for k, _ in cols], bounds


def table_page(ws, pg):
    """說明一的一頁 → 列：[{name, region, y1…sd3, cur, type_label, kind_label, page}]"""
    ws = [(w[0], w[1], w[2], w[3], nf(w[4])) for w in ws if w[1] > 70]
    cur_h = [w for w in ws if w[4] == "幣別"]
    if not cur_h: return []
    ch = min(cur_h, key=lambda w: w[1])
    hy = ch[1]
    hdr = [w for w in ws if hy - 45 <= w[1] <= hy + 40 and HDR_WORD.match(w[4].replace(" ", ""))]
    hb = max(w[3] for w in hdr)
    foot = min([w[1] for w in ws if w[1] > hb and re.match(r"^(數據資料|資料來源|資料日期|\(二\)|\(三\)|註)", w[4])] or [1e9])
    data = [w for w in ws if hb < w[1] < foot]
    cx = lambda w: (w[0] + w[2]) / 2
    left = sorted([w for w in hdr if w[4] in ("型", "種", "地") and w[0] < 110], key=lambda w: w[0])   # 型態、種類、（地區）：直書的窄欄
    cols = [({"型": "vtype", "種": "vkind", "地": "vregion"}[w[4]], cx(w)) for w in left]
    nm = [w for w in hdr if w[4] == "投資標的"]
    if not nm: return []
    cols.append(("name", cx(nm[0])))
    rg = [w for w in hdr if re.match(r"^(投資地區|地理分佈|地理|分佈)$", w[4]) and w[0] > nm[0][2]]
    if rg: cols.append(("region", cx(min(rg, key=lambda w: w[1]))))
    sz = [w for w in hdr if w[4] == "基金規模"]
    if sz: cols.append(("size", cx(sz[0])))
    yrs = sorted([w for w in hdr if re.match(r"^(一年|二年|三年|一|二|三)$", w[4]) and w[0] > nm[0][2]], key=lambda w: w[0])
    # 一年那欄的表頭是「一年（或成立至今）」：同一欄裡上下好幾個字，x 有重疊的算一欄
    ycols = []
    for w in yrs:
        if ycols and min(w[2], ycols[-1][2]) - max(w[0], ycols[-1][0]) > 0: continue
        ycols.append(w)
    for k, w in zip(["y1", "y2", "y3", "sd1", "sd2", "sd3"], ycols): cols.append((k, cx(w)))
    cols.append(("cur", cx(ch)))
    mg = [w for w in hdr if w[4] in ("發行/總代理", "/管理機構", "名稱及地址")]
    if mg: cols.append(("mgr", cx(mg[0])))
    # 直書的合併格：同一段字常在左邊印好幾份（x 差一格寬），看得到的是在表頭那一欄的那份。
    # 依 x 分成一串一串；種類＝最靠近「種」的那串，它的複本（同 y 同字）從型態欄拿掉；型態＝剩下最靠近「型」的那串
    vx = max([w[2] for w in left] or [0]) + 3
    vchars = [w for w in data if w[2] <= vx and len(w[4]) <= 2]
    data = [w for w in data if not (w[2] <= vx and len(w[4]) <= 2)]
    strands = defaultdict(list)
    for w in vchars: strands[round(w[0] * 2) / 2].append(w)
    def nearest(h, pool):
        best = min(pool, key=lambda x: abs((x + 5) - cx(h)), default=None)
        return best if best is not None and abs((best + 5) - cx(h)) < 9 else None
    vcols = {}
    for k, ch_ in (("vkind", "種"), ("vtype", "型")):
        h = next((w for w in left if w[4] == ch_), None)
        if not h: continue
        x = nearest(h, list(strands))
        if x is None: continue
        vcols[k] = strands.pop(x)
        if k == "vkind":
            sig = {(round(w[1], 1), w[4]) for w in vcols[k]}
            strands = defaultdict(list, {x2: [w for w in l if (round(w[1], 1), w[4]) not in sig] for x2, l in strands.items()})
            strands = defaultdict(list, {x2: l for x2, l in strands.items() if l})
    keys, bounds = bounds_of(cols, data)
    col_of = lambda w: keys[sum(1 for b in bounds if cx(w) >= b)]
    by = defaultdict(list)
    for w in data: by[col_of(w)].append(w)
    by["vtype"], by["vkind"] = vcols.get("vtype", []), vcols.get("vkind", [])
    # 列的錨：幣別欄的幣別字（「新臺幣」折行時上下接起來）
    cw = sorted(by["cur"], key=lambda w: w[1])
    groups = []
    for w in cw:
        if groups and w[1] - groups[-1][-1][3] < 6 and not CUR_RE.match("".join(x[4] for x in groups[-1])): groups[-1].append(w)
        else: groups.append([w])
    anchors = [(sum((x[1] + x[3]) / 2 for x in g) / len(g), "".join(x[4] for x in g), g) for g in groups if CUR_RE.match("".join(x[4] for x in g))]
    if not anchors: return []
    ay = [a[0] for a in anchors]
    rows = [{"page": pg, "_y": a[0], "cur": a[1], "_top": min(x[1] for x in a[2]), "_bot": max(x[3] for x in a[2])} for a in anchors]
    for k in ("name", "region", "size", "vregion"):
        parts = centered_partition(line_groups(by[k]), ay)
        for r, part in zip(rows, parts):
            ws_ = [w for l in part for w in l[3]]
            if k in ("name", "region"):   # 一格裡的行：中文直接接起來，英數字之間補空白
                r[k] = join_words(ws_) if ws_ else None
                if k == "region" and ws_: r["_region_lines"] = [join(l[3]) for l in part]
            if ws_:
                r["_top"] = min(r["_top"], min(w[1] for w in ws_)); r["_bot"] = max(r["_bot"], max(w[3] for w in ws_))
    for k in ("y1", "y2", "y3", "sd1", "sd2", "sd3"):
        for r in rows:
            t = [w for w in by[k] if abs((w[1] + w[3]) / 2 - r["_y"]) < 5]
            r[k] = "".join(w[4] for w in sorted(t, key=lambda w: w[0])) if t else None
    # 直書的基金型態、種類：合併格的字在那一組列的上下正中間；每頁各印一次。
    # 列和列的分界在兩列內容之間的空隙裡（哪裡不知道：合併格的字比列高時，最後一列會被撐高），所以用區間算
    n = len(rows)
    page_bot = foot if foot < 1e9 else max(w[3] for w in ws) + 2
    gaps = [(hb, rows[0]["_top"])] + [(rows[i - 1]["_bot"], rows[i]["_top"]) for i in range(1, n)] + [(rows[-1]["_bot"], page_bot)]
    for k, out in (("vtype", "type_label"), ("vkind", "kind_label")):
        labels = [l for l in runs(by[k]) if len(l[2]) >= 2 or l[1] - l[0] > 15]
        s = 0
        for y0, y1, text in labels:
            c = (y0 + y1) / 2
            best = None
            for e in range(s + 1, n + 1):
                t_lo, t_hi = gaps[s][0], min(gaps[s][1], y0 + 3)
                b_lo, b_hi = max(gaps[e][0], y1 - 3), gaps[e][1]
                if t_lo > t_hi + 0.5 or b_lo > b_hi + 0.5: continue   # 字放不進這幾列
                lo, hi = (t_lo + b_lo) / 2, (t_hi + b_hi) / 2
                err = 0 if lo <= c <= hi else min(abs(c - lo), abs(c - hi))
                cand = (err, abs((lo + hi) / 2 - c), e)
                if best is None or cand < best: best = cand
            if best is None or best[0] > 6: continue   # 對不齊就不填（不猜）
            for i in range(s, best[2]): rows[i][out] = text
            s = best[2]
    return rows


def table_one(pdf, first, last):
    pages = words_of(pdf, first, last)
    rows = []
    for pg in sorted(pages): rows += table_page(pages[pg], pg)
    return rows


# ---------- 說明二：逐檔介紹（文字） ----------
SUB = re.compile(r"^\s*\d\.\s*(開放型基金|指數股票型基金|主動式交易所交易基金|貨幣帳戶及專屬帳戶)[:：]?\s*$")
MGR_LINE = re.compile(r"^\s*([^\s◎◼⚫・(].{1,60}?(?:股份有限公司|Advisors|Advisers|Inc\.?|Limited|LLC|Ltd\.?|Management))\s*(?:[(].*)?$")
SUB_TYPE = {"開放型基金": "fund", "指數股票型基金": "etf", "主動式交易所交易基金": "etf", "貨幣帳戶及專屬帳戶": "money"}
RISK_RE = re.compile(r"(?:風險(?:報酬|收益)(?:等級)?|投資風險)[^。]{0,30}?(?:屬|為|:)\s*RR\s*([1-5])(?!\s*[-~～至、])")


def narrative(lines, i0, i1):
    """說明二 → {比對鍵: {name, type, manager, index, exchange, risk, page}}；貨幣帳戶、專屬帳戶另外抓"""
    out, sec, sub, mgr, cur = {}, None, None, None, None
    i = i0
    while i < i1:
        pg, l = lines[i]
        m = SUB.match(l)
        if m: sec, sub, mgr, cur = SUB_TYPE[m.group(1)], m.group(1), None, None; i += 1; continue
        t = l.strip()
        if sec and not t.startswith("◎") and not t.startswith("◼") and "。" not in t:
            mm = MGR_LINE.match(l)
            # 管理機構的小標：下面兩行內就是「◎ 標的名稱」（地址折行的那行除外），而且縮排不比 ◎ 深
            nxt = [x[1] for x in lines[i + 1:i + 4] if x[1].strip()][:2]
            at = next((x for x in nxt if x.strip().startswith("◎")), None)
            if mm and at is not None and not nxt[0].strip().startswith("◼") and len(l) - len(l.lstrip()) <= len(at) - len(at.lstrip()):
                mgr = mm.group(1).strip(); i += 1; continue
        if t.startswith("◎") and sec in ("fund", "etf"):
            name = [t[1:].strip()]
            j = i + 1
            while j < i1 and len(name) < 6:
                x = lines[j][1].strip()
                if not x:   # 空行（換頁）：括號還沒關才接下去
                    if nf(" ".join(name)).count("(") > nf(" ".join(name)).count(")"): j += 1; continue
                    break
                if x.startswith(("◼", "◎")) or re.match(r"^(?:本基金|本子基金|基金進行|基金配息|本基金某些)", x): break
                name.append(x); j += 1
            while j < i1 and not lines[j][1].strip().startswith(("◼", "◎")) and j - i < 8: j += 1
            raw = re.split(r"\s*◼|\s投資目標[:：]", " ".join(name))[0]
            cur = {"name": fund_name(raw), "type": sec, "manager": mgr, "index": None, "exchange": None, "active": sub == "主動式交易所交易基金", "page": pg, "_text": []}
            out.setdefault(key_of(raw), cur)
            i = j; continue
        if cur is not None:
            cur["_text"].append(t)
            if t.startswith("◼追蹤標的指數"):   # 指數名稱折行：接到下一個 ◼ 為止
                more = []
                for x in lines[i + 1:i + 3]:
                    if not x[1].strip() or x[1].strip().startswith(("◼", "◎")): break
                    more.append(x[1].strip())
                cur["index"] = clean(re.sub(r"^◼追蹤標的指數[:：]\s*", "", " ".join([t] + more)))
            mx = re.match(r"^◼(?:掛牌交易所/股票交易代號|掛牌交易所|股票交易代號)[:：]\s*(.+)$", t)
            if mx and "交易所" in t.split(":", 1)[0]: cur["exchange"] = clean(mx.group(1).split("/")[0])   # 「NASDAQ /IBB」：斜線後面是代號
        i += 1
    for v in out.values():
        txt = "".join(v.pop("_text"))
        rr = {int(x) for x in RISK_RE.findall(txt)}   # 投資風險那段寫的「風險報酬等級屬 RR3」；寫了兩個不同的就不填
        v["risk"] = rr.pop() if len(rr) == 1 else None
    return out


def money_info(lines, i0, i1):
    """貨幣帳戶、專屬帳戶：{名稱鍵: {content, manager, page}}"""
    out = {}
    names = []
    for i in range(i0, i1):
        pg, l = lines[i]
        m = re.match(r"^\s*(?:[一二三四五六七八九十]+、)?\s*(\S+(?:貨幣帳戶|專屬帳戶))[:：]?\s*$", l)
        if m and not re.search(r"說明|簡介|宣告利率|費用|管理機構", m.group(1)): names.append((i, pg, m.group(1)))
    for k, (i, pg, name) in enumerate(names):
        end = names[k + 1][0] if k + 1 < len(names) else i1
        blk = [l for _, l in lines[i:end]]
        tools = mgr = None
        for j, l in enumerate(blk):
            if re.search(r"\d\.投資工具及標的", l):
                tools = next((x.strip() for x in blk[j + 1:] if x.strip()), None)
            if re.search(r"\d\.(?:貨幣|專屬)帳戶之運用及管理機構", l):
                mgr = next((x.strip() for x in blk[j + 1:] if x.strip()), None)
        txt = "".join(x.strip() for x in blk)
        calc = re.search(r"係以(宣告利率方式依日單利月複利計算)", txt)
        content = "；".join(x for x in [("以" + calc.group(1)) if calc else None, f"投資工具及標的：{tools}" if tools else None] if x) or None
        out.setdefault(key_of(name), {"content": content, "manager": mgr if mgr and "公司" in mgr else None, "page": pg})
    return out


# ---------- 說明三：全權委託投資帳戶（文字） ----------
TIER_ROW = re.compile(r"([\d.]+\s*元\s*\((?:含|不含)\)(?:\s*-\s*[\d.]+\s*元\s*\((?:含|不含)\))?\s*(?:以上|以下))\s+([\d.]+\s*元|不提解|無加碼提解)")


def tiers_of(block):
    """提解表 → 一級一行的文字：「每單位淨資產價值10.4元(不含)以上:每單位提解金額:0.14167美元」"""
    txt = "\n".join(block)
    m = re.search(r"提解計畫及提解調整機制(.*?)(?:\(2\)委託投資資產採|\(2\)每單位提解|3\.提解給付方式)", txt, re.S)
    if not m: return []
    seg = m.group(1)
    out, bonus, unit = [], False, None
    for l in seg.split("\n"):
        u = re.search(r"每單位提解金額\((美元|新臺幣|澳幣|歐元|日圓|人民幣|南非幣)\)", l)
        if u: unit = u.group(1)
        if re.search(r"B\.\s*加碼提解", l): bonus = True
        for r in TIER_ROW.finditer(l):
            nav = re.sub(r"\s+", "", r.group(1))
            amt = re.sub(r"\s+", "", r.group(2))
            if amt.endswith("元"):
                v = amt[:-1]
                s = f"每單位淨資產價值{nav}:每單位{'另加碼' if bonus else ''}提解金額:{v}{unit or ''}"
            else:
                s = f"每單位淨資產價值{nav}:{amt}"
            if bonus: s = "加碼提解:" + s
            if s not in out: out.append(s)
    return out


def managed(lines, i0, i1):
    heads = []
    for i in range(i0, i1):
        l = lines[i][1].strip()
        if l.startswith("『富邦人壽"):
            h = l + (lines[i + 1][1].strip() if i + 1 < i1 else "")
            m = re.match(r"『(.+?)』", h)
            if m: heads.append((i, m.group(1)))
    out = []
    for k, (i, name) in enumerate(heads):
        end = heads[k + 1][0] if k + 1 < len(heads) else i1
        blk = [l for _, l in lines[i:end]]
        pages = [p for p, _ in lines[i:end]]
        txt = "\n".join(blk)
        one = re.sub(r"\s*\n\s*", "", txt)

        def g(pat, s=one):
            m = re.search(pat, s)
            return m.group(1).strip() if m else None
        fee_i = next((j for j, l in enumerate(blk) if "各項費用彙整" in l), None)
        kind = g(r"委託投資種類[:：]\s*(.+?)(?=\d+\.)")
        region = g(r"委託投資範圍[:：]\s*(.+?)(?=\d+\.)")
        cur = g(r"計價幣別[:：]\s*(.+?)(?=\d+\.)")
        rk = g(r"(?:本投資帳戶之風險等級|風險收益等級|風險報酬等級)[:：]\s*RR\s*([1-5])")

        def row4(label):
            j = next((j for j, l in enumerate(blk) if label in l), None)
            if j is None: return None
            for l in blk[j + 1:j + 7]:
                m = re.match(r"^\s*([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s*$", l)
                if m: return [num(x) for x in m.groups()]
            return None
        perf, sd = row4("本投資帳戶投資績效"), row4("本投資帳戶風險係數")
        ev = re.search(r"評估期間[:：][^~～\n]*[~～]\s*(\d{4})/(\d{1,2})/(\d{1,2})", txt)
        tiers = tiers_of(blk)
        freq = g(r"提解頻率[:：]\s*每(月|季|雙週)")
        has = bool(tiers) or bool(re.search(r"提解金額|撥回", txt))
        base = [t for t in tiers if not t.startswith("加碼") and "金額:" in t]
        top = max(base, key=lambda t: float(re.search(r"金額:([\d.]+)", t).group(1))) if base else None
        mg = g(r"投資管理事業名稱[:：]\s*(.+?)(?:\(以下簡稱|\d+\.投資管理事業地址)")
        f = {
            "name": fund_name(name), "type": "managed", "code": None,
            "manager": mg,
            "region": (region.split(";")[-1].strip() or None) if region else None,   # 「投資國內外;全球」：分號後面是地區
            "cur": CUR_CODE.get(cur, cur) if cur else None,
            "risk": int(rk) if rk else None,
            "kind": re.sub(r"全權委託投資帳戶$", "", kind) if kind else None,
            "fees": {"mgmt": pct(g(r"經理費\s*委託投資資產淨資產價值之\s*([\d.]+\s*%)")),
                     "trust": pct(g(r"年度委託報酬\s*\(([^()]*?[\d.]+\s*%)\)")),
                     "custody": pct(g(r"以固定年費率\s*([\d.]+\s*%)")),
                     "acct": None, "buy": None, "redeem": None, "total": None},
            "ret": {"y1": perf[0] if perf else None, "y2": perf[1] if perf else None, "y3": perf[2] if perf else None, "sd": sd[0] if sd else None},
            "stop_profit": None,
            "payout": ({"has": True, "rate_text": top, "tiers": tiers, "freq": freq} if has else {"has": False}),
            "rebate_text": None, "note": None,
            "as_of": f"{ev.group(1)}-{int(ev.group(2)):02d}-{int(ev.group(3)):02d}" if ev else None,
            "page": pages[0], "page_fees": pages[fee_i] if fee_i is not None and pages[fee_i] != pages[0] else None,
        }
        out.append(f)
    return out


# ---------- 費用表（本公司收取的申購、贖回、帳戶管理費，依標的類型） ----------
TYPE_PREFIX = {"開放型基金": "fund", "指數股票型基金": "etf", "主動式交易所交易基金": "aetf", "全權委託投資帳戶": "managed", "貨幣帳戶及專屬帳戶": "money"}
TYPE_ORDER = ["fund", "etf", "aetf", "managed", "money"]
PREFIX_RE = re.compile(r"^(開放型基金|指數股票型基金|主動式交易所交易基金|全權委託投資帳戶|貨幣帳戶及專屬帳戶)[:：](.*)$")


def fee_table(pdf, pg):
    """費用表那一頁 → {(類型, 費用): 文字}，費用＝buy／redeem／acct，文字照抄（之後 fee_for 再挑）。
    右欄一格裡依標的類型各寫一句（開放型基金：…。指數股票型基金：…。）：類型的順序重來、或中間夾一句沒有類型的，就是下一格；
    每一格對到左欄的小標（1.申購手續費、4.贖回費用、7.帳戶管理費…，小標在格子的上下正中間）"""
    ws = [(w[0], w[1], w[2], w[3], nf(w[4])) for w in words_of(pdf, pg, pg)[pg]]
    starts = [w for w in ws if PREFIX_RE.match(w[4])]
    if not starts: return {}
    x0 = min(w[0] for w in starts) - 2
    right = [w for w in ws if w[0] >= x0]
    left = [w for w in ws if w[2] <= x0 + 2 and w[1] > 70]
    # 左欄的小標：「1.申購手續費」可能拆成好幾個字、折成兩行（「1. 申 購 手 續」「費」）
    sub = [w for w in left if re.match(r"^\d\.", w[4])]
    labels = []
    if sub:
        sx = min(w[0] for w in sub) - 3
        for c, top, bot, l in line_groups([w for w in left if w[0] >= sx]):
            t = "".join(w[4] for w in sorted(l, key=lambda w: w[0])).replace(" ", "")
            if re.match(r"^\d\.", t): labels.append([c, c, t])
            elif labels and c - labels[-1][1] < 16 and "、" not in t: labels[-1][1] = c; labels[-1][2] += t
    labels = [((a + b) / 2, re.sub(r"^\d\.", "", t)) for a, b, t in labels]
    # 右欄依行接起來，再依「。」切成一句一句：(上緣 y, 下緣 y, 句子)
    sents, buf, by = [], "", None
    for c, top, bot, l in line_groups(right):
        t = join(l)
        if PREFIX_RE.match(t.replace(" ", "")) and buf.strip():   # 一行從標的類型開始：前面沒有句號也算新的一句
            sents.append((by, c, buf)); buf = ""
        if not buf.strip(): by = c
        buf += t
        while "。" in buf:
            a, buf = buf.split("。", 1)
            sents.append((by, c, a)); by = c
    runs_, cur = [], []
    for y0, y1, st in sents:
        m = PREFIX_RE.match(st.replace(" ", ""))
        t = TYPE_PREFIX[m.group(1)] if m else None
        if cur and (t is None or TYPE_ORDER.index(t) <= TYPE_ORDER.index(cur[-1][2])): runs_.append(cur); cur = []
        if t: cur.append((y0, y1, t, m.group(2)))
    if cur: runs_.append(cur)
    out = {}
    for r in runs_:
        top, bot = r[0][0], r[-1][1]
        inside = [l for l in labels if top - 4 <= l[0] <= bot + 4]
        pool = inside or [l for l in labels if abs(l[0] - (top + bot) / 2) < 30]
        if not pool: continue
        lab = min(pool, key=lambda l: abs(l[0] - (top + bot) / 2))[1]
        fk = "buy" if "申購" in lab else "redeem" if "贖回" in lab else "acct" if "帳戶管理" in lab else None
        if not fk: continue
        for _, _, t, text in r: out.setdefault((t, fk), text)
    return out


def fee_for(text, cur):
    """一類標的的費用 → 這一檔（國內/新臺幣計價、國外/外幣計價分開寫的，依幣別挑）"""
    if not text: return None
    parts = re.split(r"[;；]", text)
    if len(parts) > 1 or re.search(r"國內|國外", text):
        want = "國內" if cur == "TWD" else "國外"
        hit = [p for p in parts if want in p]
        if not hit: return None
        text = hit[0]
    m = re.search(r"每次收取\s*([\d.]+%)", text)
    if m: return m.group(1)
    m = re.search(r"每月收取\s*([\d.]+%)", text)
    if m: return f"每月收取{m.group(1)}"
    if "未另外收取" in text: return "本公司未另外收取"
    return None


# ---------- 通路報酬 ----------
SHARE = r"(不多於\s*[\d.]+\s*%|[\d.]+\s*%|無)"


def rebates(db_pages):
    out = []
    for pg in sorted(db_pages):
        t = nf(db_pages[pg])
        if "通路報酬" not in t or "投資機構" not in t: continue
        lines = t.split("\n")
        i0 = next((i for i, l in enumerate(lines) if "編號" in l and "投資機構" in l), None)
        if i0 is None: continue
        pend = None
        for l in lines[i0 + 1:]:
            s = l.strip()
            if not s: continue
            if s.startswith("註") or s.startswith("範例"): break
            if re.fullmatch(r"分成", s): continue
            m = re.match(rf"^(?:\d+\s+)?(.*?)\s*{SHARE}?\s*$", s)
            inst, share = re.sub(r"\s+", " ", m.group(1)).strip(), m.group(2)
            inst = re.sub(r"^\d+\s*$", "", inst)
            if inst.startswith("委託"):
                pend = {"inst": inst, "share": share, "sponsor": None, "other": None, "page": pg}; out.append(pend)
            elif inst == "全權委託投資帳戶" and pend:
                pend["inst"] += inst
                if share and not pend["share"]: pend["share"] = share
            elif not inst and share and pend and not pend["share"]:
                pend["share"] = share
            elif inst and share:
                out.append({"inst": inst.replace(" ", "") if re.search(r"[一-鿿]", inst) else inst, "share": re.sub(r"\s+", " ", share), "sponsor": None, "other": None, "page": pg})
        if out: break
    for r in out:
        if r["share"]: r["share"] = re.sub(r"不多於\s*", "不多於 ", r["share"]).replace(" %", "%")
    return [r for r in out if r["share"]]


def short_inst(manager):
    if not manager: return None
    m = re.match(r"^(.+?)證券投資信託股份有限公司", manager)
    if m: return m.group(1) + "投信"
    m = re.match(r"^(.+?)證券投資顧問股份有限公司", manager)
    if m: return m.group(1) + "投顧"
    return manager


def rebate_for(f, table):
    s = short_inst(f.get("manager"))
    if not s: return None
    hits = []
    for r in table:
        inst = r["inst"]
        if f["type"] == "managed":
            if inst == f"委託{s}全權委託投資帳戶": hits.append(r)
        elif not inst.startswith("委託"):
            base = re.sub(r"\(.*?\)", "", inst).strip()
            if inst == s or (re.match(r"[A-Za-z]", base) and s.replace(" ", "").lower().startswith(base.replace(" ", "").lower())): hits.append(r)
    if len({h["inst"] for h in hits}) != 1: return None
    return f"通路服務費分成 {hits[0]['share']}" if hits[0]["share"] != "無" else "通路服務費分成 無"


# ---------- 主流程 ----------
def parse(pdf, db_pages, npages):
    lines = doc_lines(db_pages)
    i1 = find_line(lines, r"投資標的說明一")
    if i1 is None: return {"funds": [], "rebates": rebates(db_pages)}
    heads = [i for i in range(i1, len(lines)) if re.search(r"投資標的說明[一二三]", lines[i][1])]
    iend = find_line(lines, r"^\s*五\s*、\s*風險揭露", i1) or len(lines)
    secs = []
    for k, i in enumerate(heads):
        title = lines[i][1] + (lines[i + 1][1] if i + 1 < len(lines) else "")
        secs.append((i, heads[k + 1] if k + 1 < len(heads) else iend, "managed" if re.search(r"【全權委託投資帳戶】", title) else "other"))
    # 說明一的表：從標題那頁到「數據資料日期」那頁
    p_first = lines[i1][0]
    d = find_line(lines, r"數據資料日期", i1)
    p_last = lines[d][0] if d is not None else p_first
    as_of = None
    if d is not None:
        m = re.search(r"數據資料日期[:：]\s*(\d{4})/(\d{1,2})/(\d{1,2})", lines[d][1])
        if m: as_of = f"{m.group(1)}-{int(m.group(2)):02d}-{int(m.group(3)):02d}"
    rows = table_one(pdf, p_first, p_last)
    nar, money = {}, {}
    for a, b, kind in secs:
        if kind == "other":
            nar.update(narrative(lines, a, b))
            money.update(money_info(lines, a, b))
    # 費用表
    fees_pg = next((p for p in sorted(db_pages) if re.search(r"三\s*、\s*費用表", nf(db_pages[p])) and "收費標準" in nf(db_pages[p]).replace(" ", "")), None)
    if fees_pg is None:
        fees_pg = next((p for p in sorted(db_pages) if "本公司收取之相關費用一覽表" in nf(db_pages[p])), None)
    ft = {}
    if fees_pg:
        ft = fee_table(pdf, fees_pg)
        if fees_pg + 1 in db_pages and fees_pg + 1 < p_first and re.search(r"(?:申購手續|贖回費|帳戶管理)", nf(db_pages[fees_pg + 1]).replace(" ", "")):   # 費用表跨頁
            ft.update({k: v for k, v in fee_table(pdf, fees_pg + 1).items() if k not in ft})
    mfee = None
    for p in sorted(db_pages):
        t = nf(db_pages[p])
        if re.search(r"貨幣帳戶及專屬帳戶所收取之費用|專屬帳戶所收取之費用", t):
            m = re.search(r"富邦人壽\s+(不多於\s*[\d.]+\s*%)", t)
            if m: mfee = re.sub(r"\s+", "", m.group(1))
            break

    funds, seen = [], set()
    parse.norows = []
    used = set()
    for r in rows:
        nm = fund_name(r.get("name") or "")
        if not nm: continue
        k = key_of(r["name"])
        is_money = bool(re.search(r"(貨幣帳戶|專屬帳戶)$", nm))
        info = nar.get(k)
        if info is None and not is_money:
            cand = [x for x in nar if len(x) >= 8 and len(k) >= 8 and (x.startswith(k) or k.startswith(x))]
            if len(cand) == 1: info = nar[cand[0]]; k = cand[0]
        if info: used.add(k)
        elif not is_money: parse.norows.append(nm)
        tl = (r.get("type_label") or "")
        if is_money: t = "money"
        elif info: t = info["type"]
        elif re.search(r"指數股票型|交易所交易", tl): t = "etf"
        elif "開放型" in tl: t = "fund"
        else: t = None
        if t is None: continue
        cur = CUR_CODE.get(r["cur"], r["cur"])
        reg = None
        if r.get("region") and t != "money":
            rl = r.get("_region_lines") or []
            txt = "".join(x.replace(" ", "") if not re.search(r"[A-Za-z]", x) else x for x in rl)
            m = re.match(r"^(投資海內外|投資國內外|投資海外|投資國外|投資國內|投資)(.*)$", txt)
            reg = clean(m.group(2)) if m and m.group(2) else clean(txt)
            reg = reg.rstrip("。") if reg else reg
        f = {
            "name": nm, "type": t, "code": None,
            "manager": (info or {}).get("manager") if t != "money" else ((money.get(key_of(nm)) or {}).get("manager") or None),
            "region": reg,
            "cur": cur,
            "risk": (info or {}).get("risk") if t != "money" else None,
            "kind": clean(r.get("kind_label")) if t != "money" and r.get("kind_label") else None,
            "fees": {"mgmt": None, "trust": None, "custody": None, "acct": None, "buy": None, "redeem": None, "total": None},
            "ret": {"y1": num(r.get("y1")), "y2": num(r.get("y2")), "y3": num(r.get("y3")), "sd": num(r.get("sd1"))},
            "stop_profit": None, "payout": None, "rebate_text": None, "note": None,
            "as_of": as_of if t != "money" else None,
            "page": r["page"], "page_fees": None,
        }
        if t in ("fund", "etf"):
            tk = "fund" if t == "fund" else "aetf" if (info and info["active"]) or re.search(r"主動式", nm) else "etf"
            for fk in ("buy", "redeem", "acct"):
                f["fees"][fk] = fee_for(ft.get((tk, fk)), cur)
            if any(f["fees"][x] for x in ("buy", "redeem", "acct")): f["page_fees"] = fees_pg
        if t == "etf":
            f["index"] = (info or {}).get("index")
            f["exchange"] = (info or {}).get("exchange")
        if t == "money":
            mi = money.get(key_of(nm)) or {}
            f["content"] = mi.get("content")
            if mfee: f["fees"]["mgmt"] = f"經理費及保管費{mfee}"   # 說明書：「經理費及保管費 不多於 1%」
        sig = (f["name"], f["cur"], f["type"])
        if sig in seen: continue
        seen.add(sig)
        funds.append(f)
    for a, b, kind in secs:
        if kind == "managed":
            for f in managed(lines, a, b):
                if ft.get(("managed", "acct")): f["fees"]["acct"] = fee_for(ft[("managed", "acct")], f["cur"])
                sig = (f["name"], f["cur"], f["type"])
                if sig in seen: continue
                seen.add(sig); funds.append(f)
    rb = rebates(db_pages)
    for f in funds: f["rebate_text"] = rebate_for(f, rb)
    parse.unmatched = [v["name"] for k, v in nar.items() if k not in used]
    return {"funds": funds, "rebates": rb}


if __name__ == "__main__":
    import json
    ROOT = Path(__file__).resolve().parent.parent
    con = sqlite3.connect(ROOT / "data/prospectus/prospectus.db")
    pid = sys.argv[1]
    sha, path, npages = con.execute("select d.sha256, d.local_path, d.pages from product_docs pd join docs d on d.sha256 = pd.sha256 where pd.product_id = ?", (pid,)).fetchone()
    db_pages = dict(con.execute("select page, text from pages where sha256 = ?", (sha,)).fetchall())
    data = parse(ROOT / path, db_pages, npages)
    print(json.dumps(data, ensure_ascii=False, indent=1))
    if getattr(parse, "unmatched", None): print("說明二對不到總表：", parse.unmatched, file=sys.stderr)
