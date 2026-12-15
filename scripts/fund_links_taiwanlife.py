#!/usr/bin/env python3
"""scripts/fund_links_taiwanlife.py — 台灣人壽說明書的投資標的（F110），由 scripts/extract_fund_links.py 呼叫。

台灣人壽每份說明書的版面都一樣（保富人生年金 97 頁、批註條款（十四）100 頁、批註條款（九）（十）（十五）1700 頁上下）：
1. 哪些標的可以連結：投資標的一覽表（保單的「附表六之一～三」或批註條款的「附表二之一～三」；全委批註的「附表二之一」「附表二之二」）。
   每一列一行裡有「代號 幣別 種類」，用逐頁文字的正規式抓；小標決定類型（共同基金／指數股票型基金(ETF)／貨幣型基金／資金停泊帳戶／委託投資帳戶）。
2. 每檔的資料：「十一、投資標的揭露及簡介」裡每檔一段（標題列最後是「(代號)」），基本資料是「欄名 值」一行一欄，用逐頁文字。
3. 費用：「【投資標的發行或經理機構收取之費用】」的表格，一格折成好幾行，用 `pdftotext -bbox` 的座標切欄、依代號切列。
   全委帳戶另外用全委批註條款的「附表二：投資標的簡介及相關費用表」（有每一個帳戶的經理費、保管費、資產撥回機制）。
4. 通路報酬：「通路報酬揭露」那幾頁的「投資機構 不多於 1.00% 未達兩佰萬 未達一佰萬」。
說明書沒印的欄位一律 None；不推估、不從別張保單代替。

用法：python3 scripts/fund_links_taiwanlife.py P652   # 印出這張保單抽到的 JSON（抽查用）
"""
import json, re, sqlite3, subprocess, sys
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from extract_fund_links import CUR, CUR_CODE, words_of, join, columns, clean, num  # noqa: E402

CODE = r"(?:[A-Z]{1,2}\d{3,5}|[A-Z]{3}\d{2})"   # F311、DB001、CF158、E002、A001、M022、XFL01（「A10 美元」這類級別名稱不算）
CODE_ALPHA = r"[A-Z]{3,4}"   # 少數標的代號只有英文字（IEF、JPGB）：一覽表裡要緊接著幣別才算
CODE_RE = re.compile(rf"^(?:{CODE}|{CODE_ALPHA})$")
CUR_ALT = CUR + "|新臺"   # 「新臺幣」常折成「新臺」「幣」
FOOT = re.compile(r"台灣人壽保險股份有限公司\s+地址|客戶服務專線|Control No|^\s*第\s*\d+\s*頁")
# 名稱後面的括號說明（配息來源可能為本金…）：只拿掉以這些字開頭的括號，「(美元)」「(總報酬穩定配息)」這類級別名稱留著
NOTE_RE = re.compile(r"\s*[(（]\s*(?:本?基金|本全權委託|撥回率|本帳戶|本子基金|本 ?ETF)[^()（）]*[)）]\s*")


# ---------- 逐頁文字 ----------
def doc_lines(db_pages):
    """[(頁, 行)]：去掉頁尾（公司地址、客服專線、Control No、第 N 頁）"""
    out = []
    for pg, t in sorted(db_pages.items()):
        for l in (t or "").split("\n"):
            if not FOOT.search(l): out.append((pg, l.rstrip()))
    return out


def nospace(s): return re.sub(r"\s+", "", s or "")


def name_clean(s):
    """名稱：接起來、拿掉 ※ 與說明括號；中文之間的空白拿掉，英數之間留一個"""
    s = re.sub(r"\s+", " ", s or "").replace("※", "").replace("＊", "").strip()
    prev = None
    while prev != s: prev, s = s, NOTE_RE.sub("", s)
    s = re.sub(r"(?<=[\u3000-\u9fff\uff00-\uffef()]) (?=[\u3000-\u9fff\uff00-\uffef()])", "", s)
    s = re.sub(r"(?<=[\u3000-\u9fff\uff00-\uffef]) (?=[()])|(?<=[()]) (?=[\u3000-\u9fff\uff00-\uffef])", "", s)
    s = re.sub(r"\(\s*\)$", "", s)
    return s.strip() or None


def roc_date(s):
    m = re.search(r"資料日期截至\s*(\d{2,4})\s*[/.年]\s*(\d{1,2})\s*[/.月]\s*(\d{1,2})", s or "")
    if not m: return None
    y = int(m.group(1)); y = y + 1911 if y < 1000 else y
    return f"{y}-{int(m.group(2)):02d}-{int(m.group(3)):02d}"


# ---------- 1. 投資標的一覽表 ----------
LIST_HEAD = re.compile(r"附表[二六]之[一二三四五六七八九][:：]\s*(共同基金|指數股票型基金|貨幣型基金|資金停泊帳戶)|【第[一二三]類投資標的[:：](委託投資帳戶|資金停泊帳戶)】|【附表二之([一二三])】")
TYPE_OF = {"共同基金": "fund", "指數股票型基金": "etf", "貨幣型基金": "fund", "資金停泊帳戶": "money", "委託投資帳戶": "managed"}
ROW_RE = re.compile(rf"(?<![A-Za-z0-9(（&])(?:({CODE})(?![A-Za-z0-9)）])(?:\s+({CUR_ALT})幣?(?:\s+(\S+?型))?(?=\s|$))?|({CODE_ALPHA})\s+({CUR_ALT})幣?(?:\s+(\S+?型))?(?=\s|$))")
ROW_OK = re.compile(rf"{CUR_ALT}|配息|配權|資金停泊帳戶|\d%")   # 一覽表的列：同一行還有幣別、是否配息（有幾列印成「月配權」）或費率（新臺幣常折成兩行，幣別不一定在同一行）


def parse_list(L):
    """{代號: {type, cur, kind, page, sub, note}}：只看一覽表那一段（到「投資標的說明書」封面或「十一、投資標的揭露」為止）"""
    out, sec, sub, on, money_kind = {}, None, None, False, False
    for pg, l in L:
        s = l.strip()
        if re.search(r"投資標的一覽表|投資標的簡介及相關費用表", s): on = True
        if re.search(r"^十一、\s*投資標的揭露|^投資型商品投資標的說明書|^附件一$", s): on = False
        if not on: continue
        m = LIST_HEAD.search(nospace(s))
        if m:
            if m.group(1): sec, sub, money_kind = TYPE_OF[m.group(1)], None, m.group(1) == "貨幣型基金"
            elif m.group(2): sec, sub, money_kind = TYPE_OF[m.group(2)], None, False
            elif m.group(3) and sec == "managed": sub = m.group(3)
            elif m.group(3) and sub is None and sec != "managed": sub = None
            continue
        if sec is None: continue
        if not ROW_OK.search(l): continue
        for r in ROW_RE.finditer(l):
            code, cur, kind = (r.group(1), r.group(2), r.group(3)) if r.group(1) else (r.group(4), r.group(5), r.group(6))
            if not cur:   # 代號跟幣別中間隔著名稱：同一行後面單獨的幣別字（前後不是中文字，「台灣人壽美元資金停泊帳戶」裡的美元不算）
                m = re.search(rf"(?<![\u4e00-\u9fff])({CUR})(?![\u4e00-\u9fff])", l[r.end():])
                cur = m.group(1) if m else None
            if cur == "新臺": cur = "新臺幣"
            if code in out: out[code]["subs"].add(sub); continue
            out[code] = {"type": sec, "cur": cur, "kind": kind, "page": pg, "subs": {sub}, "money_fund": money_kind}
    return out


# ---------- 2. 每檔的介紹 ----------
HEAD_CODE = re.compile(rf"\(\s*({CODE}|{CODE_ALPHA})\s*\)\s*$")
LABEL_START = re.compile(r"^(投資目標|選定理由|基本資料|基金種類|計價幣別|風險等級|投資區域|核准發行|總面額|資產規模|是否配息|持股狀況|基金公司|管理機構|經理人|投資績效|帳戶之設立|一、帳戶性質|TAIWAN)")
NUMROW = re.compile(r"^[\s\d.\-－–%]+$")


def detail_blocks(L, listed):
    """「十一、投資標的揭露及簡介」到「附件一」：{代號: {name, page, lines:[(頁,行)], sec, as_of}}"""
    start = next((i for i, (_, l) in enumerate(L) if re.match(r"^\s*十一、\s*投資標的揭露", l)), None)
    if start is None: return {}
    end = next((i for i in range(start, len(L)) if re.match(r"^\s*(附件一\s*$|⚫\s*【投資標的發行或經理機構收取之費用】)", L[i][1])), len(L))
    heads, sec, as_of = [], None, None
    for i in range(start, end):
        l = L[i][1]
        m = re.search(r"⚫\s*【(共同基金及指數股票型基金|共同基金|指數股票型基金|全權委託投資帳戶|資金停泊帳戶)】", l)
        if m: sec = m.group(1); heads.append((i, None, sec, as_of)); continue
        d = roc_date(l)
        if d: as_of = d
        m = HEAD_CODE.search(l)
        if m and m.group(1) in listed and not LABEL_START.match(l.strip()): heads.append((i, m.group(1), sec, as_of))
    out = {}
    for k, (i, code, sec, as_of) in enumerate(heads):
        if code is None or code in out: continue
        j = heads[k + 1][0] if k + 1 < len(heads) else end
        # 名稱：標題列（拿掉代號）加上面連著的置中行（最多 3 行），遇到空行、數字列、編號說明就停
        parts = [HEAD_CODE.sub("", L[i][1]).strip()]
        n = i - 1
        while n > start and len(parts) < 4:
            t = L[n][1]
            if not t.strip() or NUMROW.match(t) or re.match(r"^\s*(\d+\.|[一二三四五六七八九十]+、|⚫|【|\(\d+\)|註|下表)", t) or LABEL_START.match(t.strip()) \
                    or re.search(r"\S\s{3,}\S", t.strip()) or (len(t) - len(t.lstrip()) < 3 and not t.lstrip().startswith(("(", "（"))) or re.search(r"[。:：]|年化標準差|1\s*年\s+2\s*年|資料如下", t):
                break
            parts.insert(0, t.strip()); n -= 1
        out[code] = {"name": name_clean(" ".join(parts)), "page": L[i][0], "lines": L[i:j], "sec": sec, "as_of": as_of}
    return out


def field(lines, label, cont=False):
    """「欄名 值」：同一行欄名後面的字；cont=True 時接著收沒有欄名、縮排的續行"""
    for k, (_, l) in enumerate(lines):
        m = re.match(rf"^\s*{label}\s*(.*)$", l)
        if not m: continue
        v = [m.group(1).strip()]
        if cont:
            for _, t in lines[k + 1:k + 3]:
                s = t.strip()
                if not s or LABEL_START.match(s) or re.match(r"^(地址|網址|電話|\(總代理\))", s) or len(t) - len(t.lstrip()) < 6: break
                v.append(s)
        return re.sub(r"\s+", " ", " ".join(x for x in v if x)).strip() or None
    return None


def company(lines, label):
    """「基金公司 名稱:…」「管理機構 名稱:…」：名稱可能折到下一行（到「地址:」為止）"""
    for k, (_, l) in enumerate(lines):
        if not re.match(rf"^\s*{label}", l) or "名稱" not in l: continue
        v = [l.split("名稱", 1)[1].lstrip(":：").strip()]
        for _, t in lines[k + 1:k + 3]:
            s = t.strip()
            if re.match(r"^(\(總代理\)\s*)?(地址|網址)", s) or not s or LABEL_START.match(s): break
            v.append(s)
        s = re.sub(r"\s+", " ", " ".join(v)).strip()
        return re.sub(r"(?<=[^\x00-\x7f]) (?=[^\x00-\x7f])", "", s) or None
    return None


def risk_of(lines):
    """風險等級：「風險等級 RR3」，或 RR3 印在欄名的上一行／下一行（欄名上下置中）"""
    for k, (_, l) in enumerate(lines):
        if not re.match(r"^\s*風險等級", l): continue
        for _, t in [lines[k]] + lines[max(0, k - 1):k] + lines[k + 1:k + 2]:
            m = re.search(r"(?:^|\s|風險等級)RR\s*([1-5])\b", t)
            if m: return m
        return None
    return None


DASH = ("-", "－", "–", "—", "─", "N/A", "--")


def tokens(s, n=None):
    """一列數字：「-」「─」＝沒有資料；「- 8.34」是負數（負號後面有空白）：要湊成 n 欄時，把空白最少的「- 數字」接起來"""
    parts = [(m.group(0), m.start(), m.end()) for m in re.finditer(r"\S+", s)]
    if not parts or not all(re.match(r"^(-?\d+(?:\.\d+)?|N/A|--|[-－–—─])$", x) for x, _, _ in parts): return None
    if n and len(parts) > n:
        cand = sorted((parts[i + 1][1] - parts[i][2], i) for i in range(len(parts) - 1) if parts[i][0] in ("-", "－", "–") and re.match(r"^\d", parts[i + 1][0]))
        merge = {i for _, i in cand[:len(parts) - n]}
        out, skip = [], False
        for i, (x, _, _) in enumerate(parts):
            if skip: skip = False; continue
            if i in merge: out.append("-" + parts[i + 1][0]); skip = True
            else: out.append(x)
        parts = [(x, 0, 0) for x in out]
    return [None if x in DASH else num(x.replace("－", "-").replace("–", "-")) for x, _, _ in parts]


def perf_fund(lines):
    """共同基金/ETF：「投資績效(%) … 年化標準差(%)」「1年 2年 3年 1年 2年 3年」下一行 6 個數字（「-」＝沒有）"""
    for k, (_, l) in enumerate(lines):
        if not re.search(r"1\s*年\s+2\s*年\s+3\s*年\s+1\s*年\s+2\s*年\s+3\s*年", l): continue
        for _, t in [x for x in lines[k + 1:k + 8] if x[1].strip()][:2]:
            v = tokens(t.strip(), 6)
            if v and len(v) == 6: return {"y1": v[0], "y2": v[1], "y3": v[2], "sd": v[5]}
        return None
    return None


def perf_managed(lines):
    """全委帳戶：「投資績效(撥回前)／(含資產撥回) 1年 2年 3年 成立至今」「年化標準差(撥回前)」；用撥回前（含撥回）的，跟基金的含息報酬同一個意思"""
    r, s = None, None
    for _, l in lines:
        t = nospace(l)
        m = re.match(r"^投資績效(?:\((?:撥回前|含資產撥回)\))?(?=[-\d])", t)
        if m and r is None: r = tokens(re.sub(r"^\s*投資績效\s*(\((撥回前|含資產撥回)\))?", "", l).strip(), 4)
        m = re.match(r"^年化標準差(?:\((?:撥回前|含資產撥回)\))?(?=[-\d])", t)
        if m and s is None: s = tokens(re.sub(r"^\s*年化標準差\s*(\((撥回前|含資產撥回)\))?", "", l).strip(), 4)
    if not r and not s: return None
    r = r if r and len(r) >= 3 else [None] * 3
    s = s if s and len(s) >= 3 else [None] * 3
    return {"y1": r[0], "y2": r[1], "y3": r[2], "sd": s[2]}


# ---------- 3. 費用表（座標） ----------
FEE_LABELS = [("seq", r"^序$"), ("code", r"代號$"), ("name", r"^投資標的名稱$|基金名稱$|^投資標的名稱"), ("company", r"所屬公司"), ("warn", r"^警語$"), ("cur", r"^幣別$"),
              ("payout", r"^資產撥回機制"), ("buy", r"^申購"), ("mgmt", r"^經理費"), ("custody", r"^保管費"), ("redeem", r"^贖回"), ("short", r"^短線")]


def foot_y(ws):
    return min([w[1] for w in ws if re.match(r"^(地址[:：]|客戶服務專線|Control$|第\d+頁)", w[4])] or [1e9]) - 2


def line_groups(ws):
    """字 → 行：[(top, bottom, [字])]"""
    out = []
    for w in sorted(ws, key=lambda w: (w[1], w[0])):
        if out and abs(out[-1][0] - w[1]) <= 3: out[-1][2].append(w); out[-1][1] = max(out[-1][1], w[3])
        else: out.append([w[1], w[3], [w]])
    return out


def split_rows(cols, anchors):
    """整張表一起切列：列與列之間的界線每一欄都一樣（表格的橫線），而每一格的字都以那一列的代號為中心上下置中。
    界線只放在某一行的上緣；在所有界線組合裡（動態規劃）挑「每一欄每一格的中心離代號最近」的。
    第一條界線上面的行＝上一頁最後一列折過來的字。回傳 {欄: (每列的字, 第一列上面的字)}"""
    k = len(anchors)
    lines = {c: line_groups(ws) for c, ws in cols.items()}
    raw = sorted(g[0] for ls in lines.values() for g in ls)
    if not raw: return {c: ([[] for _ in anchors], []) for c in cols}
    tops = []   # 不同欄同一行的上緣差一兩點：3 點內併成一個（取最上面的）
    for t in raw:
        if not tops or t - tops[-1][-1] > 3: tops.append([t])
        else: tops[-1].append(t)
    tops = [g[0] for g in tops]
    hs = sorted(g[1] - g[0] for ls in lines.values() for g in ls)
    h = hs[len(hs) // 2]
    gap = 0.3 * h
    end = max(g[1] for ls in lines.values() for g in ls) + 1
    # 候選界線：第 i 條界線（第 i 列的上緣）在 (c[i-1]+gap, c[i]-?) 之間的行上緣；第 0 條可以是最上面，第 k 條是表底
    cand = []
    for i in range(k + 1):
        lo = anchors[i - 1] + gap if i else -1e9
        hi = anchors[i] - gap if i < k else 1e9
        cs = [t - 0.5 for t in tops if lo < t < hi]
        if i == 0: cs = [tops[0] - 0.5] + cs
        if i == k: cs = [end]
        cand.append(sorted(set(cs)) or [None])

    # 幣別、費用欄每一列都有字：哪一列切成空的要罰（有的表的保管費印在格子上緣、剛好在兩列代號中間）
    full = [ls for c, ls in lines.items() if c in ("cur", "buy", "mgmt", "custody", "redeem") and len(ls) >= k]
    empty = (1.5 * h) ** 2

    def row_cost(i, a, b):
        c, s = anchors[i], 0.0
        for ls in lines.values():
            g = [x for x in ls if a <= x[0] < b]
            if g: s += ((g[0][0] + max(x[1] for x in g)) / 2 - c) ** 2
            elif any(ls is x for x in full): s += empty
        return s
    INF = float("inf")
    f = [{y: (0.0 if y is not None else INF, None) for y in cand[0]}]
    for i in range(k):
        nxt = {}
        for b in cand[i + 1]:
            best = (INF, None)
            for a, (v, _) in f[i].items():
                if v == INF or a is None or b is None or b <= a: continue
                if not (a < anchors[i] < b): continue
                w = v + row_cost(i, a, b)
                if w < best[0]: best = (w, a)
            nxt[b] = best
        f.append(nxt)
    b = min(f[k], key=lambda y: f[k][y][0])
    if f[k][b][0] == INF:   # 切不出來（不應發生）：退回逐欄的切法
        return {c: assign(ws, anchors) for c, ws in cols.items()}
    bounds = [b]
    for i in range(k, 0, -1): bounds.insert(0, f[i][bounds[0]][1])
    out = {}
    for c, ls in lines.items():
        rows = [[w for g in ls if bounds[i] <= g[0] < bounds[i + 1] for w in g[2]] for i in range(k)]
        out[c] = (rows, [w for g in ls if g[0] < bounds[0] for w in g[2]])
    return out


def assign(ws, anchors):
    """一欄的字分給各列：格子的字以代號為中心上下置中，所以把這一欄的行切成連續的幾段（可以是空的），每段的中心盡量貼近它那列的代號，
    而且不跨過上下兩列的代號（動態規劃）。對不上任何一列的行可以不收（每行罰一個固定值）：第一列上面不收的行是上一頁最後一列折過來的字。
    回傳 (每列的字, 第一列上面沒收的字)"""
    ls = line_groups(ws)
    n, k = len(ls), len(anchors)
    if not n or not k: return [[] for _ in anchors], [w for g in ls for w in g[2]]
    h = sorted(g[1] - g[0] for g in ls)[n // 2]
    D, gap = (2 * h) ** 2, 0.3 * h   # gap：格子的字離別列代號的中心至少這麼遠（別列代號那一行的字一定是別列的）
    INF = float("inf")
    f = [[INF] * (n + 1) for _ in range(k + 1)]
    back = [[None] * (n + 1) for _ in range(k + 1)]
    for j in range(n + 1): f[0][j], back[0][j] = j * D, ("drop",)
    for i in range(1, k + 1):
        c, lo, hi = anchors[i - 1], anchors[i - 2] + gap if i > 1 else -1e9, anchors[i] - gap if i < k else 1e9
        for j in range(n + 1):
            best, arg = f[i - 1][j], ("empty",)
            if j and f[i][j - 1] + D < best: best, arg = f[i][j - 1] + D, ("drop",)
            for m in range(j - 1, -1, -1):
                if ls[m][0] <= lo: break
                if ls[j - 1][1] >= hi or f[i - 1][m] == INF: continue
                v = f[i - 1][m] + ((ls[m][0] + ls[j - 1][1]) / 2 - c) ** 2
                if v < best: best, arg = v, ("take", m)
            f[i][j], back[i][j] = best, arg
    out, j, i = [[] for _ in anchors], n, k
    while i > 0:
        b = back[i][j]
        if b[0] == "empty": i -= 1
        elif b[0] == "drop": j -= 1
        else: out[i - 1] = [w for g in ls[b[1]:j] for w in g[2]]; j = b[1]; i -= 1
    return out, [w for g in ls[:j] for w in g[2]]


def header_cols(ws, y0, y1):
    """表頭（y0～y1 之間的字）→ [(欄位, 中心 x)]"""
    cells = [w for w in ws if y0 - 1 <= w[1] <= y1]
    out, used = [], set()
    for key, pat in FEE_LABELS:
        hit = [w for w in cells if re.search(pat, w[4])]
        if key == "name": hit = [w for w in hit if "所屬公司" not in w[4]]
        if not hit or key in used: continue
        w = hit[0]
        out.append((key, (w[0] + w[2]) / 2)); used.add(key)
    return out


def table_rows(pages, want_code=True):
    """費用表的每一列：[{代號, 欄位: 文字, page}]；表頭用「幣別」那個字找（上下 40pt 內有「經理費」「代號」）"""
    rows, prev = [], None   # prev：上一頁最後一列（這一頁表頭下面、第一列上面的字是它折過來的）
    for pg in sorted(pages):
        ws = pages[pg]
        fy = foot_y(ws)
        ws = [w for w in ws if w[1] < fy]
        heads = sorted([w for w in ws if w[4] == "幣別"], key=lambda w: w[1])
        last = None
        for hi, h in enumerate(heads):
            near = [w for w in ws if abs(w[1] - h[1]) < 40]
            if not any(w[4].startswith("經理費") for w in near) or not any(re.search(r"代號$", w[4]) for w in near): continue
            hdr = [w for w in near if re.search(r"代號$|名稱$|^警語$|^幣別$|^申購|^經理費|^保管費|^贖回|^短線|所屬公司|^投資標$|^投資$|^標的$|^的代號$|^序$|^號$|^費$|^費用$|^\(每年\)|^\(註\d\)$|^資產撥回機制|^投資標的$", w[4])]
            top, bottom = min(w[1] for w in hdr), max(w[3] for w in hdr)
            labels = header_cols(ws, top, bottom)
            keys = {k for k, _ in labels}
            if "code" not in keys or "cur" not in keys: continue
            end = heads[hi + 1][1] - 40 if hi + 1 < len(heads) else fy
            body = [w for w in ws if bottom + 1 < w[1] < end]
            # 牆：表格下面的註解（(註)、註 1、1. …、※…）從左邊開始，表格到這裡為止
            code_x = dict(labels)["code"]
            walls = [g[0] for g in line_groups([w for w in body if w[0] < code_x + 30]) if re.match(r"^[(（]?註|^\d+[.、]|^※|^⚫", join(g[2]))]
            if walls: body = [w for w in body if w[1] < min(walls) - 1]
            keys_x, bounds = columns(labels, body)
            col = defaultdict(list)
            for w in body:
                cx = (w[0] + w[2]) / 2
                col[keys_x[sum(1 for b in bounds if cx >= b)]].append(w)
            anchors = sorted([w for w in col["code"] if CODE_RE.match(w[4])], key=lambda w: w[1])
            if not anchors: continue
            ys = [(a[1] + a[3]) / 2 for a in anchors]
            per = split_rows({k: v for k, v in col.items() if k != "code"}, ys)
            if hi == 0 and prev:
                for k, (_, pre) in per.items():
                    if pre and k in prev: prev[k] = (prev[k] or "") + join(pre)
            for i, a in enumerate(anchors):
                r = {"code": a[4], "page": pg}
                for k, (groups, _) in per.items(): r[k] = join(groups[i]) or None
                rows.append(r)
                last = r
        prev = last
    return rows


def fee_text(s):
    """費用格照抄；拿掉註腳記號、空白"""
    s = re.sub(r"[(（]註\s*[一二三四五六七八九十\d]+[)）]", "", s or "")
    s = re.sub(r"\s+", "", s)
    return s or None


# ---------- 全委帳戶的資產撥回 ----------
def payout_of(text, cur_word):
    """一段資產撥回說明 → {has, rate_text, tiers, freq}；分級照抄（NAV ≧ 9 0.04167），rate_text 用最高那一級，寫成「金額:0.04167美元」「年率:5.52%」"""
    t = re.sub(r"[ \t]+", " ", text or "")
    flat = nospace(text)
    if not flat: return None
    if re.search(r"資產撥回計畫無$|^無$", flat): return {"has": False}
    unit = re.search(r"撥回金額\s*\(?\s*\(?(美元|新臺幣|澳幣|歐元|人民幣)", flat)
    unit = unit.group(1) if unit else cur_word
    tiers = []
    for s in fix_tiers([l.strip() for l in t.split("\n")]):
        m = re.search(r"((?:[\d.]+\s*>\s*)?(?:NAV|單位淨值)\s*[≧≥<>]=?\s*[\d.]+)(?:\s+(\d*\.\d+)|\s*(無|不進行資產撥回))\s*$", s)
        if m: tiers.append(f"{re.sub(r'\s+', '', m.group(1))} {m.group(2) or m.group(3)}")
    rate = None
    m = re.search(r"×([\d.]+%)\(年化資產撥回率\)|年化資產撥回率([\d.]+%)|前述年化資產撥回率(?:(?!分別)[^。])*?為([\d.]+%)。", flat.replace("x", "×"))
    if m: rate = f"年化資產撥回率 年率:{m.group(1) or m.group(2) or m.group(3)}"
    elif tiers:
        top = next((x for x in tiers if re.search(r"\s[\d.]+$", x)), None)
        if top: rate = f"{top.split()[0]} 每單位撥回金額:{top.split()[1]}{unit or ''}"
    else:   # 固定金額：只看定期撥回那一段（不定期撥回的「每單位撥回資產金額美元 0.1 元」不算）
        reg = re.sub(r"\(\d\)\.?(?:每月)?不(?:定期|固定比率資產)撥回.*?(?=\(1\)|$)", "", flat)
        m = re.search(r"每單位撥回(?:資產)?金額(?:為|以)?(美元|新臺幣|澳幣)([\d.]+)元", reg)
        if m: rate = f"每單位撥回金額:{m.group(2)}{m.group(1)}"
    freq = "雙週" if "雙週" in flat else "季" if re.search(r"每季", flat) else "月" if re.search(r"每月", flat) else None
    return {"has": True, "rate_text": rate, "tiers": tiers, "freq": freq}


def fix_tiers(ls):
    """分級表折行的列接回一行：「10.3>NAV≧0.04167」「9」→「10.3>NAV≧9 0.04167」；「10.25>單位淨值」「0.033167」「≧8」→「10.25>單位淨值≧8 0.033167」"""
    out, i = [], 0
    while i < len(ls):
        s = re.sub(r"\s+", "", ls[i])
        m = re.match(r"^([\d.]+>(?:NAV|單位淨值)≧)(\d*\.\d+)$", s)
        if m and i + 1 < len(ls) and re.match(r"^\d+(?:\.\d+)?$", ls[i + 1].strip()):
            out.append(f"{m.group(1)}{ls[i + 1].strip()} {m.group(2)}"); i += 2; continue
        m = re.match(r"^([\d.]+>(?:NAV|單位淨值))$", s)
        if m and i + 2 < len(ls):
            nx = [re.sub(r"\s+", "", x) for x in ls[i + 1:i + 3]]
            ge = next((x for x in nx if re.match(r"^≧[\d.]+$", x)), None)
            val = next((x for x in nx if re.match(r"^\d*\.\d+$", x)), None)
            if ge and val: out.append(f"{m.group(1)}{ge} {val}"); i += 3; continue
        out.append(ls[i]); i += 1
    return out


def payout_notes(pages):
    """全委批註的「註3：資產撥回金額計算」：{名稱鍵: 那一格的文字}。左欄是帳戶名稱、右欄是計算方式；一個名稱到下一個名稱之間的右欄字算這個帳戶的"""
    out = {}
    for pg in sorted(pages):
        ws = pages[pg]
        fy = foot_y(ws)
        ws = [w for w in ws if w[1] < fy]
        hd = next((w for w in ws if w[4] == "投資標的名稱"), None)
        calc = next((w for w in ws if w[4].startswith("資產撥回金額計算") or w[4] == "資產撥回條件"), None)
        if not hd or not calc or abs(hd[1] - calc[1]) > 5: continue
        body = [w for w in ws if w[1] > hd[3] + 1]
        split = columns([("name", (hd[0] + hd[2]) / 2), ("calc", (calc[0] + calc[2]) / 2)], body)[1][0]
        walls = [g[0] for g in line_groups([w for w in body if w[0] < split]) if re.match(r"^註\s*\d|^※表示", join(g[2]))]
        if walls: body = [w for w in body if w[1] < min(walls) - 1]
        # 左欄的名稱：一行一行接，名稱結尾是「非固定)」（後面可能再一行「※」）或「(美元)」這類；遇到「台灣人壽」「富蘭克林華美」「東方匯理」開頭就是下一個帳戶
        names = []
        for g in line_groups([w for w in body if w[0] < split]):
            s = join(g[2])
            starts = re.match(r"^(台灣人壽|富蘭克林華美|東方匯理|聯博|安聯)", nospace(s))
            if names and not starts and not names[-1]["closed"] or (names and s.strip() in ("※",) and names[-1]["closed"] and not names[-1]["star"]):
                names[-1]["text"] += s; names[-1]["bottom"] = g[1]
                if s.strip() == "※": names[-1]["star"] = True
            else:
                names.append({"text": s, "top": g[0], "bottom": g[1], "closed": False, "star": False})
            names[-1]["closed"] = bool(re.search(r"非固定\s*\)\s*※?$", nospace(names[-1]["text"])))
        if not names: continue
        ys = [(n["top"] + n["bottom"]) / 2 for n in names]
        groups, _ = assign([w for w in body if w[0] >= split], ys)
        for n, g in zip(names, groups):
            key = nospace(name_clean(n["text"]) or "")
            if key: out[key] = (out.get(key, "") + "\n" + "\n".join(join(l[2]) for l in line_groups(g))).strip()
    return out


# ---------- 4. 通路報酬 ----------
REBATE = re.compile(r"^\s*(\S{2,30}?(?:股份有限公司|分公司))\s*(不多於\s*[\d.]+\s*%|[\d.]+\s*%|無)\s+(\S+)\s+(\S+)\s*$")


def rebates(db_pages):
    out, seen = [], set()
    pgs = [p for p, t in sorted(db_pages.items()) if "通路報酬揭露" in (t or "")]
    if not pgs: return out
    for pg in range(pgs[0], pgs[0] + 6):
        for l in (db_pages.get(pg) or "").split("\n"):
            m = REBATE.match(l)
            if not m or m.group(1) in seen: continue
            seen.add(m.group(1))
            out.append({"inst": m.group(1), "share": re.sub(r"\s+", " ", m.group(2)).replace("不多於", "不多於 ").replace("  ", " "),
                        "sponsor": m.group(3), "other": m.group(4), "page": pg})
    return out


# ---------- 主程式 ----------
def page_range(L, start_pat, end_pat):
    s = next((pg for pg, l in L if re.search(start_pat, l)), None)
    if s is None: return None
    e = next((pg for pg, l in L if pg > s and re.search(end_pat, l)), None)
    return s, (e or s)


def parse(pdf, db_pages, npages):
    L = doc_lines(db_pages)
    listed = parse_list(L)
    if not listed: return {"funds": [], "rebates": rebates(db_pages)}
    det = detail_blocks(L, listed)

    # 費用表：【投資標的發行或經理機構收取之費用】到通路報酬（或【投資標的之投資風險揭露】）
    fees, mtable, notes = {}, {}, {}
    rng = page_range(L, r"⚫\s*【投資標的發行或經理機構收取之費用】", r"通路報酬揭露|【投資標的之投資風險揭露】|假設保戶投資配置之淨保險費")
    if rng:
        for r in table_rows(words_of(pdf, rng[0], rng[1])):
            fees.setdefault(r["code"], r)
    # 全委批註的費用表與註3（資產撥回金額計算）
    rng = page_range(L, r"【第一類投資標的[:：]委託投資帳戶】", r"【第二類投資標的|投資型商品投資標的說明書")
    if rng:
        pages = words_of(pdf, rng[0], rng[1])
        for r in table_rows(pages):
            mtable.setdefault(r["code"], r)
        notes = payout_notes(pages)

    rb = rebates(db_pages)
    by_inst = {r["inst"]: r for r in rb}
    funds = []
    for code, x in listed.items():
        t = x["type"]
        d = det.get(code) or {}
        ls = d.get("lines") or []
        fr = fees.get(code) or {}
        mt = mtable.get(code) or {}
        name = d.get("name") or name_clean(mt.get("name")) or name_clean(fr.get("name"))
        if not name: continue
        agent = company(ls, "基金公司")
        mgr = company(ls, "管理機構")
        if mgr and "銀行" in mgr and agent: mgr = agent   # 少數國內基金的「管理機構」欄印成保管銀行：用同一段的基金公司
        mgr = mgr or agent or field(ls, "事業名稱") or name_clean(mt.get("company"))
        if t == "money":
            m = re.search(r"運用及管理機構為(\S+?公司)", nospace("".join(l for _, l in ls)))
            mgr = m.group(1) if m else None
        rk = risk_of(ls)
        cur = x["cur"] or field(ls, "計價幣別") or nospace(mt.get("cur") or fr.get("cur")) or None
        kind_d = field(ls, "基金種類")
        kind = (x["kind"] or kind_d) if t == "etf" else (kind_d or x["kind"])
        if t == "money": kind = None
        f = {
            "name": name, "type": t, "code": code,
            "manager": mgr,
            "region": re.sub(r"\s*/\s*", "/", field(ls, "投資區域", cont=True) or "").replace(" (", "(") or None,
            "cur": CUR_CODE.get(cur, cur),
            "risk": int(rk.group(1)) if rk else None,
            "kind": kind,
            "fees": {"mgmt": None, "trust": None, "custody": None, "acct": None, "buy": None, "redeem": None, "total": None},
            "ret": {"y1": None, "y2": None, "y3": None, "sd": None},
            "stop_profit": None,     # 台灣人壽的說明書沒有任何標的寫停利機制
            "payout": None,
            "rebate_text": None,
            "note": None,
            "page": d.get("page") or x["page"],
            "page_fees": None,
            "as_of": d.get("as_of"),
        }
        src = mt if t == "managed" and mt else fr
        if src:
            f["fees"].update({"mgmt": fee_text(src.get("mgmt")), "custody": fee_text(src.get("custody")),
                              "buy": fee_text(src.get("buy")), "redeem": fee_text(src.get("redeem"))})
            f["page_fees"] = src["page"]
        if t == "managed":
            if not mt and fr: f["page_fees"] = fr["page"]
            flat = nospace("".join(l for _, l in ls))
            m = re.search(r"委託投資帳戶淨資產之不高於[^\d]{0,8}?([\d.]+%?(?:\(年費率\))?)", flat)
            f["fees"]["trust"] = "不高於" + m.group(1) if m else None
            p = perf_managed(ls)
        else:
            p = perf_fund(ls)
        if p: f["ret"] = p
        if t == "etf":
            idx = field(ls, "追蹤標的", cont=False)
            f["index"] = idx
            f["exchange"] = field(ls, "掛牌交易", cont=False)
        if t == "money":
            flat = nospace("".join(l for _, l in ls))
            parts = [m.group(0) for m in [re.search(r"本帳戶以宣告利率之方式[^。]*。", flat), re.search(r"本帳戶之資產運用為[^。]*。", flat)] if m]
            f["content"] = "".join(parts) or None
            f["as_of"] = None   # 資金停泊帳戶沒有績效數字
        if t == "managed":
            mech = nospace(mt.get("payout") or "")
            note_txt = notes.get(nospace(name)) or next((v for k, v in notes.items() if k and (k in nospace(name) or nospace(name) in k)), None)
            plan = None
            if ls:
                txt = "\n".join(l for _, l in ls)
                m = re.search(r"回計畫(.*?)(?:\n\s*調\s*整\s*機\s*制|\Z)", txt, re.S)
                plan = m.group(1) if m else None
            if mech == "無" or (plan is not None and re.match(r"^\s*無\s*$", plan.split("\n")[0])):
                f["payout"] = {"has": False}
            else:
                po = payout_of(plan, cur) if plan else None
                if not po or not (po.get("tiers") or po.get("rate_text")):
                    po2 = payout_of(note_txt, cur) if note_txt else None
                    if po2 and (po2.get("tiers") or po2.get("rate_text")) or not po: po = po2 or po
                if mech and not po: po = {"has": True, "rate_text": None, "tiers": [], "freq": None}
                if po and po.get("has") and not po.get("freq") and mech:
                    po["freq"] = "月" if "每月" in mech else "季" if "每季" in mech else None
                f["payout"] = po
            if x["subs"] == {"一"}:
                f["note"] = "本標的僅適用要保書申請日期為中華民國112年6月30日（不含）以前的契約"
        if x.get("money_fund"):
            f["note"] = "本公司僅接受貨幣型基金贖回，不受理申購或轉入之申請"
        if t != "managed":
            inst = by_inst.get(agent) or by_inst.get(mgr)
            if inst: f["rebate_text"] = f"通路服務費分成{inst['share'].replace('不多於 ', '不多於').replace('不多於', '不多於 ')}" if inst["share"] != "無" else "通路服務費分成 無"
        funds.append(f)
    return {"funds": funds, "rebates": rb}


if __name__ == "__main__":
    ROOT = Path(__file__).resolve().parent.parent
    con = sqlite3.connect(ROOT / "data/prospectus/prospectus.db")
    pid = sys.argv[1] if len(sys.argv) > 1 else "P635"
    sha, path, n = con.execute("select d.sha256, d.local_path, d.pages from product_docs pd join docs d on d.sha256 = pd.sha256 where pd.product_id = ?", (pid,)).fetchone()
    db_pages = dict(con.execute("select page, text from pages where sha256 = ?", (sha,)).fetchall())
    print(json.dumps(parse(ROOT / path, db_pages, n), ensure_ascii=False, indent=1))
