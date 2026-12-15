#!/usr/bin/env python3
"""scripts/fund_links_cathay.py — 國泰人壽投資型保單的投資標的（F110），由 scripts/extract_fund_links.py 呼叫。

國泰的說明書每一份都是同一套版面（年金／壽險、外幣／台幣、有沒有委託投資帳戶都一樣），【投資標的揭露及簡介】分成幾節：
  一、投資標的說明：標的名稱表（全名｜簡稱）、投資機構表（管理機構｜在臺總代理人）、風險報酬等級表（RR、計價幣別、收益分配或撥回資產）
  二、投資標的基本資料：每檔一張卡片（簡稱當標題）：投資機構、基金種類、計價幣別、投資地區；委託投資帳戶另有委託報酬、撥回計畫
  （三、可投資子標的名單：委託投資帳戶裡的子基金／ETF，不是保單直接連結的標的，不收）
  …相關費用收取表：申購手續費、經理費、保管費、贖回手續費（表頭寫「每年(%)」）
  …自投資機構取得之報酬：投資機構｜通路服務費分成
  …投資標的規模、投資績效與風險係數：1／2／3 年累積報酬率、年化標準差
每張表都用「簡稱」，但排序不同（風險等級表依 RR 排），而且名稱一格常折成好幾行，所以：
  卡片的標題（置中的一兩行）是標的清單；其他表的名稱欄把每行接成一串，用清單裡的名稱從頭依序切開（拿掉「配息來源可能為本金」這類括號說明），
  再用 pdftotext -bbox 的座標把同一列的數字對上去。

用法（抽查）：python3 scripts/fund_links_cathay.py P528
"""
import json, re, sqlite3, subprocess, sys, unicodedata
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from extract_fund_links import CUR_CODE, columns, words_of   # noqa: E402

CUR_WORDS = sorted(CUR_CODE, key=len, reverse=True)
CN = "一二三四五六七八九十"
HEADS = [   # 大標 → 節（依序出現）
    ("intro", rf"^[{CN}]+、投資標的說明"), ("basic", rf"^[{CN}]+、投資標的基本資料"), ("subs", rf"^[{CN}]+、可投資子標的名單"),
    ("fee", rf"^[{CN}]+、.*相關費用收取表"), ("rebate", rf"^[{CN}]+、自投資機構取得之報酬"), ("perf", rf"^[{CN}]+、投資標的規模、投資績效"),
    ("end", rf"^[{CN}]+、投資標的之投資風險揭露"),
]
SUBSEC = re.compile(rf"^\([{CN}]+\)(一般投資標的|配息停泊標的|募集停泊標的|永續平台投資標的)")
NOTE_RE = re.compile(r"\([^()]*?(?:來源|本金|投資等級|非固定|保證|非屬|相關主題)[^()]*\)")   # 名稱後面的括號說明：不是名稱的一部分
NUM_RE = re.compile(r"^-?\d+(?:\.\d+)?$")
DIAG = defaultdict(list)   # 抽查用：名稱欄切不到的字、對不到名稱的列
NUM_COLS = ("y1", "y2", "y3", "since", "sd1", "sd2", "sd3", "sdsince")


# ---------- 字、行 ----------
def nfkc(s): return unicodedata.normalize("NFKC", s)


def tight(s):
    """比對用：去空白、統一括號與橫線、臺→台"""
    s = nfkc(s or "")
    s = re.sub(r"[‐‑‒–—―─－]", "-", s)
    return re.sub(r"\s+", "", s).replace("臺", "台").replace("＊", "*")


def key_of(s):
    """標的的比對鍵：去掉括號說明（配息來源可能為本金…）與 * 記號"""
    return NOTE_RE.sub("", tight(s)).replace("*", "")


def text_of(ws):
    """一行（或一格）的字依 x 接起來；英數字之間補空白"""
    s = ""
    for w in sorted(ws, key=lambda w: w[0]):
        t = w[4]
        if s and re.match(r"[A-Za-z0-9&(]", t[0]) and re.match(r"[A-Za-z0-9.,)%]", s[-1]): s += " "
        s += t
    return s


def cell_text(ws):
    """一格的字：先依行（y）再依 x 接起來"""
    rows = []
    for w in sorted(ws, key=lambda w: ((w[1] + w[3]) / 2, w[0])):
        if rows and abs((w[1] + w[3]) / 2 - rows[-1][0]) <= 4: rows[-1][1].append(w)
        else: rows.append([(w[1] + w[3]) / 2, [w]])
    return " ".join(text_of(r) for _, r in rows)


def lines_of(pages):
    """每頁的字 → 全部的行 [{pg, y, y1, ws}]（去掉頁首的商品名稱、頁尾的「本商品說明書僅供參考…」與頁碼）"""
    out = []
    for pg in sorted(pages):
        ws = [(a, b, c, d, nfkc(t)) for a, b, c, d, t in pages[pg]]
        foot = min([w[1] for w in ws if w[4].startswith("本商品說明書僅供參考")] or [1e9])
        ws = [w for w in ws if 40 < w[1] < foot - 1 and w[4].strip() and not (w[1] > foot - 12 and re.match(r"^\d+$", w[4]))]   # 頁碼
        cur = []
        for w in sorted(ws, key=lambda w: (w[1], w[0])):
            if cur and w[1] - cur[-1]["ws"][-1][1] <= 2.5: cur[-1]["ws"].append(w)   # 跟這一行最後一個字比（同一行的字高低差一點）
            else: cur.append({"pg": pg, "y": w[1], "ws": [w]})
        for l in cur:
            l["y1"] = max(w[3] for w in l["ws"])
            l["t"] = re.sub(r"\s+", "", text_of(l["ws"]))
        out += cur
    return out


def ln_text(l, x0=-1e9, x1=1e9):
    return text_of([w for w in l["ws"] if x0 <= (w[0] + w[2]) / 2 < x1])


def clean(s):
    if s is None: return None
    s = re.sub(r"\s+", " ", s).strip()
    s = re.sub(r"(?<=[一-鿿(),、:])\s+(?=[一-鿿(),、])", "", s)
    s = re.sub(r"(?<=[一-鿿])\s+(?=[(])|(?<=[)])\s+(?=[一-鿿])", "", s)
    return s or None


def roc_date(s):
    """115/2/28 → 2026-02-28"""
    m = re.search(r"(\d{2,3})/(\d{1,2})/(\d{1,2})", s or "")
    return f"{int(m.group(1)) + 1911}-{int(m.group(2)):02d}-{int(m.group(3)):02d}" if m else None


# ---------- 節 ----------
def sections(lines):
    """大標 → (起, 迄) 行號；子節（一般投資標的／配息停泊標的…）在各節裡另外找"""
    at, want = {}, 0
    for i, l in enumerate(lines):
        for j in range(want, len(HEADS)):
            if re.match(HEADS[j][1], l["t"]):
                at[HEADS[j][0]] = i; want = j + 1; break
    keys = [k for k, _ in HEADS if k in at]
    return {k: (at[k], at[keys[n + 1]] if n + 1 < len(keys) else len(lines)) for n, k in enumerate(keys)}


# ---------- 二、基本資料：卡片 ----------
FUND_HEAD = ("投資機構", "基金種類")
ACCT_HEAD = "型態、種類"
CARD_LABELS = {"投資機構": "manager", "基金種類": "kind", "計價幣別": "cur", "投資地區": "region", "核准發行總面額": "_face",
               "型態、種類": "kind", "成立日期": "_since", "清算門檻": "_floor"}


def is_card_head(l):
    ts = [w[4] for w in l["ws"]]
    return ("投資機構" in ts and "基金種類" in ts) or any(t.startswith(ACCT_HEAD) for t in ts)


def card_title(lines, i):
    """卡片表頭上面置中的一兩行（名稱＋括號說明）"""
    nxt = [l for l in lines[i + 1:i + 4]]
    xs = [w for l in [lines[i]] + nxt for w in l["ws"]]
    left, right = min(w[0] for w in xs), max(w[2] for w in xs)
    mid = (left + right) / 2
    out, prev = [], lines[i]
    for n in range(i - 1, max(-1, i - 5), -1):
        l = lines[n]
        x0, x1 = min(w[0] for w in l["ws"]), max(w[2] for w in l["ws"])
        if l["pg"] == prev["pg"] and prev["y"] - l["y"] > 24: break   # 換頁時：標題在上一頁的最後、表頭在這一頁的最前，不看間距
        if abs((x0 + x1) / 2 - mid) > 45 or (x1 - x0 > 0.92 * (right - left) and not l["t"].startswith("(")) or re.match(rf"^(\([{CN}]+\)|\d+\.|註)", l["t"]): break
        out.insert(0, l); prev = l
    return out


def lab_of(w):
    """卡片的標籤字 → 欄位；「核准發行總面額」常折成「核准發行總面／額」"""
    t = w[4]
    if t in CARD_LABELS: return CARD_LABELS[t]
    if t.startswith("核准發行總面"): return "_face"
    if t == "額": return "_frag"
    return None


def card_fields(lines, i, end):
    """標籤行（可能折成兩三行）與下面的值：值依 x 歸到最近的標籤。
    委託投資帳戶：「事業名稱」同一行左標籤右值；「收取之委託報酬或費用」的值是事業名稱下一行起、「最近一年因業務…」之前的右欄"""
    f, j = {}, i
    is_lab = lambda m: m["ws"] and all(lab_of(w) for w in m["ws"])
    while j < end:
        l, t = lines[j], lines[j]["t"]
        if t.startswith("事業名稱"):
            ws = [w for w in l["ws"] if not w[4].startswith("事業名稱")]
            if ws:
                f["manager"] = text_of(ws)
                vx, k, tr = min(w[0] for w in ws) - 5, j + 1, []
                while k < end and k < j + 6 and not re.match(r"^(最近一年|經理人簡介|基金經理人)", lines[k]["t"]):
                    tr += [w for w in lines[k]["ws"] if w[0] >= vx]; k += 1
                if tr: f["trust"] = cell_text(tr)
            j += 1; continue
        if re.match(r"^(基金經理人|經理人簡介|最近一年因業務|收益分配或撥回資產說明)", t) or (j > i and is_card_head(l)): break
        if not is_lab(l): j += 1; continue
        labs, k = [], j
        while k < end and is_lab(lines[k]) and lines[k]["y"] - lines[j]["y"] < 20:
            labs += [(lab_of(w), (w[0] + w[2]) / 2) for w in lines[k]["ws"] if lab_of(w) != "_frag"]; k += 1
        vals = defaultdict(list)
        while k < end and not is_lab(lines[k]) and not re.match(r"^(投資機構|事業名稱|收取之委託|基金經理人|經理人簡介|最近一年)", lines[k]["t"]):
            for w in lines[k]["ws"]:
                c = (w[0] + w[2]) / 2
                vals[min(labs, key=lambda x: abs(x[1] - c))[0]].append(w)
            k += 1
        for key, ws in vals.items():
            if key not in f: f[key] = cell_text(ws)
        j = k
    return f


def payout_plan(lines, i, end):
    """委託投資帳戶的「收益分配或撥回資產計畫」：(1) 那一段裡每一級的原文；頻率"""
    txt, on = [], False
    for l in lines[i:end]:
        t = l["t"]
        if re.match(r"^收益分配或撥回資產來源", t): on = True; continue
        if on and re.match(r"^(調整機制|收益分配或撥回資產給付方式)", t): break
        if on: txt.append(re.sub(r"\s+", "", text_of([w for w in l["ws"] if w[0] > 215 or not re.match(r"^收益分配或撥回資產計畫", w[4])])).replace("收益分配或撥回資產計畫", ""))
    plan = "".join(txt)
    if not plan: return None
    parts = re.split(r"\(\d\)", plan)
    first = parts[1] if len(parts) > 1 else parts[0]
    first = re.split(r"如下所示:|如下表:|如下:", first)[-1]
    first = re.sub(r"^每月每單位撥回資產金額依.*?決定[,,]?", "", first)
    tiers = [p.strip() for p in re.split(r"[;;。]|(?<=無撥回)(?=\d)|(?<=美元)(?=\d)|(?<=新台幣)(?=\d)|(?<=澳幣)(?=\d)", first) if re.search(r"淨值|NAV", p) and re.search(r"金額|則無|無撥回|不予|撥回率|年率", p) and re.search(r"\d", p)]
    amt = lambda t: max([float(x) for x in re.findall(r"(?:每單位|金額為?|年率|撥回率)\s*:?\s*(\d+(?:\.\d+)?)", t)] or [-1])
    top = max(range(len(tiers)), key=lambda k: (amt(tiers[k]), k)) if tiers else None   # 撥回最多的那一級
    freq = "雙週" if "雙週" in plan else "季" if "每季" in plan else "月" if "每月" in plan else None
    return {"tiers": tiers, "top": tiers[top] if tiers and amt(tiers[top]) >= 0 else None, "freq": freq}


def parse_cards(lines, a, b):
    cards, cat = [], "一般投資標的"
    heads = [i for i in range(a, b) if is_card_head(lines[i])]
    for n, i in enumerate(heads):
        end = heads[n + 1] if n + 1 < len(heads) else b
        title = card_title(lines, i)
        for l in lines[(heads[n - 1] if n else a):i]:
            m = SUBSEC.match(l["t"])
            if m: cat = m.group(1)
        if not title: continue
        raw = " ".join(text_of(l["ws"]) for l in title)
        f = card_fields(lines, i, end)
        managed = lines[i]["t"].startswith(ACCT_HEAD)
        c = {"key": key_of(raw), "name": clean(NOTE_RE.sub("", nfkc(raw).replace("＊", "").replace("*", ""))), "cat": cat, "managed": managed,
             "page": lines[i]["pg"], **f}
        if managed: c["_plan"] = payout_plan(lines, i, end)
        cards.append(c)
    return cards


# ---------- 名稱欄切列 ----------
def segment(name_lines, keys):
    """名稱欄的行（依序）接成一串，去掉括號說明，用 keys 從頭切：[(key, 第一行, 最後一行)]；切不到的字略過"""
    chars = []
    for li, l in name_lines:
        chars += [(c, li) for c in tight(l)]
    s = "".join(c for c, _ in chars)
    keep = [True] * len(s)
    for m in NOTE_RE.finditer(s):
        for k in range(m.start(), m.end()): keep[k] = False
    idx = [k for k in range(len(s)) if keep[k] and s[k] != "*"]
    s2 = "".join(s[k] for k in idx)
    ks = sorted(set(keys), key=len, reverse=True)
    segs, i, junk = [], 0, ""
    while i < len(s2):
        k = next((k for k in ks if s2.startswith(k, i)), None)
        if k:
            segs.append([k, idx[i]]); i += len(k)
        else:
            junk += s2[i]; i += 1
    out = []
    for n, (k, st) in enumerate(segs):
        en = (segs[n + 1][1] - 1) if n + 1 < len(segs) else len(s) - 1
        while n + 1 < len(segs) and en > st and chars[en][1] == chars[segs[n + 1][1]][1]: en -= 1
        out.append((k, chars[st][1], chars[max(st, en)][1]))
    return out, junk


def anchor_rows(lines, segs, anchors):
    """每個錨（數字那一行）對到哪一段名稱：錨的 y 落在那段名稱的第一行到最後一行之間（同一頁）；沒有就取最近的"""
    out = {}
    for ai, (li, y) in enumerate(anchors):
        pg = lines[li]["pg"]
        best, bd = None, 1e9
        for k, s0, s1 in segs:
            if lines[s0]["pg"] != pg and lines[s1]["pg"] != pg: continue
            top = lines[s0]["y"] if lines[s0]["pg"] == pg else 0
            bot = lines[s1]["y1"] if lines[s1]["pg"] == pg else 1e9
            d = 0 if top - 3 <= y <= bot + 3 else min(abs(y - top), abs(y - bot))
            if d < bd: best, bd = (k, s0, s1), d
        if best and bd < 12: out[ai] = best
    return out


def header_cols(l_list, specs):
    """表頭的幾行 → {欄: 中心 x}；specs：[(欄, 字的 regex)]，同一個 regex 出現幾次就依 x 排給幾欄"""
    ws = sorted([w for l in l_list for w in l["ws"]], key=lambda w: w[0])
    out, used = {}, set()
    for key, pat in specs:
        for w in ws:
            if id(w) in used or not re.search(pat, w[4]): continue
            out[key] = (w[0] + w[2]) / 2; used.add(id(w)); break
    return out


def cut_cols(cols, data_ws):
    keys, bounds = columns(list(cols.items()), data_ws)
    def col(w):
        c = (w[0] + w[2]) / 2
        return keys[sum(1 for b in bounds if c >= b)]
    return col


# ---------- 表：費用、績效、風險等級 ----------
def table_blocks(lines, a, b, is_head):
    """一節裡的表：每個表頭（續頁會重印）→ (表頭的行, 表身起, 表身迄)。表頭＝is_head 那一行連同上下緊貼的幾行；
    表身在下一個表頭、子節標題、註、資料日期前停"""
    heads = []
    for i in range(a, b):
        if not is_head(lines[i]) or (heads and i <= heads[-1][1]): continue
        h0 = i
        while h0 > a and lines[h0 - 1]["pg"] == lines[i]["pg"] and lines[i]["y"] - lines[h0 - 1]["y"] < 20 and not STOP.match(lines[h0 - 1]["t"]): h0 -= 1
        h1 = i
        while h1 + 1 < b and lines[h1 + 1]["pg"] == lines[i]["pg"] and lines[h1 + 1]["y"] - lines[h1]["y"] < 10 and not re.search(r"\d+\.\d+|無", lines[h1 + 1]["t"]): h1 += 1
        heads.append((h0, h1))
    out = []
    for n, (h0, h1) in enumerate(heads):
        nxt = heads[n + 1][0] if n + 1 < len(heads) else b
        j = h1 + 1
        while j < nxt and not STOP.match(lines[j]["t"]): j += 1
        out.append((lines[h0:h1 + 1], h1 + 1, j))
    return out


STOP = re.compile(rf"^(\([{CN}]+\)|註|資料日期|【|\d\.(?!\d)|(委託投資帳戶|共同基金|貨幣型基金|境內外基金|指數股票型基金)[:(]|\(相關資料)")


def parse_rowtable(lines, a, b, keys, is_head, specs, anchor_col, name_col="name", anchor_pat=r"^(無|--|-|-?\d[\d.,]*%?)$"):
    """費用表、績效表：回傳 {key: {欄: 文字, _page}}。錨＝anchor_col 那一欄的值（每列一個，在那一列的正中間）"""
    rows = {}
    merge_wrapped_numbers(lines, a, b)
    name_lines, anchors, cells = [], [], []   # 整節一起切名稱（跨頁的列，括號說明會折到下一頁）
    for hdr, t0, t1 in table_blocks(lines, a, b, is_head):
        cols = header_cols(hdr, specs)
        if anchor_col not in cols or name_col not in cols: continue
        body = list(range(t0, t1))
        col = cut_cols(cols, [w for i in body for w in lines[i]["ws"]])
        for i in body:
            nm = [w for w in lines[i]["ws"] if col(w) == name_col]
            if nm: name_lines.append((i, text_of(nm)))
            for w in lines[i]["ws"]:
                k = col(w)
                if k == anchor_col and re.match(anchor_pat, w[4]): anchors.append((i, (w[1] + w[3]) / 2))
                if k != name_col: cells.append((i, k, w))
    segs, junk = segment(name_lines, keys)
    hit = anchor_rows(lines, segs, anchors)
    if junk: DIAG["junk"].append((anchor_col, lines[a]["pg"], junk))
    for ai, (li, y) in enumerate(anchors):
        if ai not in hit: DIAG["noname"].append((anchor_col, lines[li]["pg"], round(y))); continue
        k = hit[ai][0]
        pg = lines[li]["pg"]
        got = defaultdict(list)
        for ci, ck, w in cells:   # 每個字歸到同一頁 y 最近的錨
            if lines[ci]["pg"] != pg: continue
            wy = (w[1] + w[3]) / 2
            near = min((abs(wy - ay), n) for n, (al, ay) in enumerate(anchors) if lines[al]["pg"] == pg)
            if near[1] == ai: got[ck].append(w)
        r = {ck: (cell_text(ws) if ck not in NUM_COLS else "".join(w[4] for w in sorted(ws, key=lambda w: w[1]))) for ck, ws in got.items()}
        r["_page"] = pg
        rows.setdefault(k, r)
    return rows


def parse_rr(lines, a, b, keys):
    """風險報酬等級表：{key: (RR, 收益分配或撥回資產 有／無, 頁)}；RR 一格跨好幾列時字印在那幾列的正中間"""
    out, last = {}, None
    name_lines, anchors, payo, rrs = [], [], [], []
    for hdr, t0, t1 in table_blocks(lines, a, b, lambda l: any(w[4] == "幣別" for w in l["ws"])):
        hw = [w for l in hdr for w in l["ws"]]
        cur = next((w for w in hw if w[4] in ("幣別", "計價")), None)
        if not cur or not any("投資標的名稱" in w[4] for w in hw): continue
        cx0, cx1 = cur[0] - 12, cur[2] + 12
        body = list(range(t0, t1))
        rr = [(i, w) for i in body for w in lines[i]["ws"] if re.match(r"^RR[1-5]$", w[4])]
        if not rr: continue
        rrs += rr
        nx0 = max(w[2] for _, w in rr) + 3
        for i in body:
            nm = [w for w in lines[i]["ws"] if w[0] >= nx0 - 1 and w[2] <= cx0 + 4]
            if nm: name_lines.append((i, text_of(nm)))
            cw = [w for w in lines[i]["ws"] if cx0 <= (w[0] + w[2]) / 2 <= cx1]
            if cw and (tight(text_of(cw)) in [tight(c) for c in CUR_WORDS] or re.match(r"^(新臺|新台)$", tight(text_of(cw)))):
                anchors.append((i, (cw[0][1] + cw[0][3]) / 2))
            pw = [w for w in lines[i]["ws"] if w[0] > cx1 and re.match(r"^(有|無)\**$", w[4])]
            if pw: payo.append((i, (pw[0][1] + pw[0][3]) / 2, pw[0][4].rstrip("*")))
    segs, junk = segment(name_lines, keys)
    hit = anchor_rows(lines, segs, anchors)
    if junk: DIAG["junk"].append(("rr", lines[a]["pg"], junk))
    DIAG["noname"] += [("rr", lines[li]["pg"], round(y)) for ai, (li, y) in enumerate(anchors) if ai not in hit]
    rows = []   # (key, 頁, 上緣, 下緣, 錨 y, 有無)
    for ai, (li, y) in enumerate(anchors):
        if ai not in hit: continue
        k, s0, s1 = hit[ai]
        pg = lines[li]["pg"]
        top = lines[s0]["y"] if lines[s0]["pg"] == pg else y
        bot = lines[s1]["y1"] if lines[s1]["pg"] == pg else y
        p = min([(abs(py - y), v) for pi, py, v in payo if lines[pi]["pg"] == pg] or [(99, None)])
        rows.append((k, pg, top, bot, y, p[1] if p[0] < 6 else None))
    # RR 分組：每頁依序，每個 RR 字是它那一組列（在這一頁的那一段）的正中間；頁首沒有字的幾列接上一頁最後一組
    for pg in sorted({r[1] for r in rows}):
        rs = sorted([r for r in rows if r[1] == pg], key=lambda r: r[4])
        labw = {(w[1] + w[3]) / 2: int(w[4][2]) for i, w in rrs if lines[i]["pg"] == pg}
        labs = sorted(labw)
        for r, lv in zip(rs, centered_groups([(r[2], r[3]) for r in rs], labs)):
            v = last if lv == "prev" else labw.get(lv)
            out.setdefault(r[0], (v, r[5], pg))
        if labs: last = labw[labs[-1]]
    return out


def centered_groups(rows, labs, lead=2.0, tol=8.0):
    """列（依序的 (上緣, 下緣)）切成連續的幾組，第 g 組的正中間對到第 g 個標籤（合併儲存格的字印在儲存格在這一頁那一段的正中間）。
    合併儲存格跨頁時，下一頁那一段沒有字：所以頁首可以留幾列屬於上一頁最後一個標籤（回傳 "prev"，每列扣 lead 分）；頁尾不留。
    回傳每列對到的標籤 y（或 "prev"）"""
    n, m = len(rows), len(labs)
    if not n: return []
    if not m: return ["prev"] * n
    if m > n: return [None] * n
    INF = float("inf")
    best = [[INF] * (n + 1) for _ in range(m + 1)]   # best[g][j]：前 g 組收在第 j 列之前
    back = [[None] * (n + 1) for _ in range(m + 1)]
    for j in range(n + 1): best[0][j] = lead * j
    for g in range(1, m + 1):
        for j in range(g, n + 1):
            for i in range(g - 1, j):
                if best[g - 1][i] == INF: continue
                c = best[g - 1][i] + abs((rows[i][0] + rows[j - 1][1]) / 2 - labs[g - 1])
                if c < best[g][j]: best[g][j], back[g][j] = c, i
    out, j = ["prev"] * n, n
    for g in range(m, 0, -1):
        i = back[g][j]
        ok = abs((rows[i][0] + rows[j - 1][1]) / 2 - labs[g - 1]) <= tol   # 對不準（差超過 tol pt）的一組不填
        for k in range(i, j): out[k] = labs[g - 1] if ok else None
        j = i
    return out


def merge_wrapped_numbers(lines, a, b):
    """數字折成兩行（「16.82」下一行「5123」、「-」下一行「10.42」）：接回一個字"""
    ws = [(i, w) for i in range(a, b) for w in lines[i]["ws"]]
    drop = set()
    for i, A in ws:
        if not (A[4] == "-" or re.match(r"^-?\d+\.\d+$", A[4])): continue
        for j, B in ws:
            if j <= i or lines[j]["pg"] != lines[i]["pg"] or not (8 < B[1] - A[1] < 17): continue
            if min(A[2], B[2]) - max(A[0], B[0]) < 0.4 * min(A[2] - A[0], B[2] - B[0]) and not (A[4] == "-" and A[0] >= B[0] - 1 and A[2] <= B[2] + 1): continue
            if (A[4] == "-" and re.match(r"^\d+(\.\d+)?$", B[4])) or (A[4] != "-" and re.match(r"^\d+$", B[4])):
                M = (min(A[0], B[0]), A[1], max(A[2], B[2]), B[3], A[4] + B[4])
                lines[i]["ws"] = [M if x is A else x for x in lines[i]["ws"]]
                drop.add((j, id(B)))
                break
    for j, Bid in drop:
        lines[j]["ws"] = [x for x in lines[j]["ws"] if id(x) != Bid]


# ---------- 投資機構表：管理機構 → 在臺總代理人（通路報酬要對到總代理人） ----------
COMPANY = re.compile(r"公司|Limited|Ltd|(?<![A-Z.])S\.A\.|GmbH|Management|Investors|Advisers|Advisors|B\.V\.|Inc\.|S\.à\s?r\.l|LLC|Fund", re.I)   # 地址折行不會有這些字
INST_RE = re.compile(r"(證券投資信託股份有限公司|證券投資顧問股份有限公司|有限公司|Advisors?)$")


def parse_agents(lines, a, b):
    """「投資機構如下表」：左欄管理機構、右欄在臺總代理人 → {管理機構(比對鍵): 代理人全名}。
    右欄的代理人是合併儲存格，字印在它那幾家（在這一頁的那一段）的正中間；頁首沒有代理人的幾家接上一頁最後一家。
    表可能跨頁、續頁不一定重印表頭（或重印成「經理機構/受委託投資機構」）"""
    out, i, last = {}, a, None
    while i < b:
        l = lines[i]
        if not ("管理機構" in l["t"] and "在臺總代理人" in l["t"]): i += 1; continue
        tel = [w[0] for m in lines[i + 1:min(b, i + 40)] for w in m["ws"] if w[4].startswith("電話:")]
        if not tel: i += 1; continue
        split = min(tel) - 3   # 右欄從「電話:」那一欄開始
        j, body = i + 1, []
        while j < b and not re.match(r"^(\(相關資料|◆|風險)", lines[j]["t"]) and not ("管理機構" in lines[j]["t"] and "在臺總代理人" in lines[j]["t"]):
            if re.match(r"^經理機構/?受委託投資機構$", lines[j]["t"]):
                if not any(w[0] >= split and re.search(r"有限公司$", w[4]) for m in lines[j + 1:j + 4] for w in m["ws"]): break   # 境內的「經理機構」表：不是這張表
            else: body.append(j)
            j += 1
        for pg in sorted({lines[k]["pg"] for k in body}):
            rows = [k for k in body if lines[k]["pg"] == pg]
            left = [(k, w) for k in rows for w in lines[k]["ws"] if w[0] < split]
            right = [(k, w) for k in rows for w in lines[k]["ws"] if w[0] >= split]
            # 右欄：代理人名稱＝不以 電話/網址/地址 開頭、以公司結尾的行
            ag, cur = [], None
            for jj in sorted({x[0] for x in right}):
                t = re.sub(r"\s+", "", text_of([w for k, w in right if k == jj]))
                if re.search(r"(股份有限公司|有限公司)$", t) and not re.match(r"^(電話|網址|地址)", t):
                    cur = [t, lines[jj]["y"], lines[jj]["y1"]]; ag.append(cur)
                elif cur: cur[2] = lines[jj]["y1"]
            # 左欄：一家＝名稱幾行＋「地址:」幾行；空一行、或地址之後出現公司名稱，就是下一家
            mg, cur, prev = [], None, None
            for jj in sorted({x[0] for x in left}):
                t = text_of([w for k, w in left if k == jj])
                if cur is None or lines[jj]["y"] - prev > 17.5 or (cur[3] and not t.replace(" ", "").startswith("地址:") and COMPANY.search(t)):
                    cur = [t, lines[jj]["y"], lines[jj]["y1"], t.replace(" ", "").startswith("地址:")]; mg.append(cur)
                else:
                    if t.replace(" ", "").startswith("地址:"): cur[3] = True
                    elif not cur[3] and not re.match(r"^\d", t): cur[0] += " " + t
                    cur[2] = lines[jj]["y1"]
                prev = lines[jj]["y"]
            labs = {(g[1] + g[2]) / 2: g[0] for g in ag}
            for (name, y0, y1, addr_only), lv in zip(mg, centered_groups([(m[1], m[2]) for m in mg], sorted(labs))):
                v = last if lv == "prev" else labs.get(lv)
                if v and not name.replace(" ", "").startswith("地址:"): out.setdefault(tight(name), v)
            if ag: last = ag[-1][0]
        i = j
    return out


def parse_rebates(lines, a, b):
    out = []
    for l in lines[a:b]:
        m = re.match(r"^(.{2,40}?(?:股份有限公司|有限公司|Advisors?|Advisor))(不多於[\d.]+%|無|[\d.]+%)$", l["t"])
        if m and not any(x["inst"] == m.group(1) for x in out):
            share = m.group(2).replace("不多於", "不多於 ")
            out.append({"inst": m.group(1), "share": share, "sponsor": None, "other": None, "page": l["pg"]})
    note_free = any(re.search(r"委託投資帳戶皆無收取通路服務費", l["t"]) for l in lines[a:b])
    return out, note_free


# ---------- 組起來 ----------
def pct(s, unit=True):
    """費用格照抄；表頭寫「(%)」的純數字補上 %；拿掉「※已由投資標的淨值中扣除…」與結尾句號"""
    if s is None: return None
    s = re.sub(r"\s+", " ", nfkc(s)).strip()
    s = re.split(r"\s*※", s)[0].strip().rstrip("。").strip()
    s = re.sub(r"(?<=[一-鿿,])\s+(?=[\d一-鿿])|(?<=\d)\s+(?=[一-鿿])", "", s)
    if not s: return None
    if unit and re.match(r"^(不多於|最高)?\s*\d+(?:\.\d+)?$", s): s = s.replace(" ", "") + "%"
    return s


def num(s):
    s = (s or "").replace(",", "").strip()
    return float(s) if NUM_RE.match(s) else None


def cur_code(s):
    t = tight(s or "").replace("台", "臺")
    for c in CUR_WORDS:
        if t == tight(c).replace("台", "臺"): return CUR_CODE[c]
    return None


def parse(pdf, db_pages, npages):
    pdf = Path(pdf)
    start = min([p for p, t in db_pages.items() if re.search(rf"^\s*[{CN}]+、\s*投資標的說明", t, re.M) and "投資標的揭露" in t] or
                [p for p, t in db_pages.items() if re.search(rf"^\s*[{CN}]+、\s*投資標的說明", t, re.M) and p > 5] or [0])
    if not start: return {"funds": [], "rebates": []}
    endp = max([p for p, t in db_pages.items() if re.search(rf"^\s*[{CN}]+、\s*投資標的之投資風險揭露", t, re.M)] or [npages])
    subs = [p for p, t in db_pages.items() if re.search(rf"^\s*[{CN}]+、\s*可投資子標的名單", t, re.M) and p >= start]
    fee_p = [p for p, t in db_pages.items() if re.search(rf"^\s*[{CN}]+、\s*\S*相關費用收取表", t, re.M) and p >= start]
    pages = {}
    if subs and fee_p and fee_p[0] > subs[0] + 1:   # 子標的名單常有幾十頁：跳過
        pages.update(words_of(pdf, start, subs[0]))
        pages.update(words_of(pdf, fee_p[0], endp))
    else:
        pages.update(words_of(pdf, start, endp))
    lines = lines_of(pages)
    sec = sections(lines)
    if "basic" not in sec: return {"funds": [], "rebates": []}
    cards = parse_cards(lines, *sec["basic"])
    keys = [c["key"] for c in cards]
    intro = sec.get("intro", (0, sec["basic"][0]))
    rr = parse_rr(lines, intro[0], intro[1], keys)
    agents = parse_agents(lines, *intro)
    fee_rows, perf_rows = {}, {}
    if "fee" in sec:
        fee_specs = [("name", r"投資標的名稱"), ("buy", r"^申購$|^手續費$"), ("mgmt", r"經理費"), ("custody", r"保管費"), ("redeem", r"^贖回$|^手續費$")]
        is_fee = lambda l: any(re.search(r"經理費每年", w[4]) for w in l["ws"])
        fee_rows = parse_rowtable(lines, *sec["fee"], keys, is_fee, fee_specs, "buy")
    if "perf" in sec:
        perf_specs = [("name", r"投資標的名稱|^投資標的$"), ("size", r"資產規模|^資產$|^規模$"), ("cur", r"^幣別$|^計價$"),
                      ("y1", r"^1$|^1年"), ("y2", r"^2$|^2年"), ("y3", r"^3$|^3年"), ("since", r"^成立$"),
                      ("sd1", r"^1$|^1年"), ("sd2", r"^2$|^2年"), ("sd3", r"^3$|^3年"), ("sdsince", r"^成立$")]
        is_perf = lambda l: any("投資績效" in w[4] for w in l["ws"])
        perf_rows = parse_rowtable(lines, *sec["perf"], keys, is_perf, perf_specs, "y1")
    perf_asof = None
    if "perf" in sec:
        for l in lines[sec["perf"][0]:sec["perf"][1]]:
            if "資料日期" in l["t"]: perf_asof = roc_date(l["t"].split("資料日期")[1]) or perf_asof
    rebates, acct_free = parse_rebates(lines, *sec["rebate"]) if "rebate" in sec else ([], False)
    by_inst = {tight(r["inst"]): r for r in rebates}

    funds, seen = [], {}
    for c in cards:
        k = c["key"]
        if k in seen:   # 同一檔在一般投資標的與停泊標的都有卡片：一列
            seen[k]["_cats"].add(c["cat"]); continue
        c["_cats"] = {c["cat"]}; seen[k] = c
    for c in seen.values():
        k = c["key"]
        kind = clean(c.get("kind"))
        if kind and kind.startswith("開放式、"): kind = kind[len("開放式、"):]
        t = "managed" if c["managed"] else "fund"   # 貨幣市場型基金是共同基金（有經理費、績效），不是保險公司的貨幣帳戶；種類寫「貨幣市場型」，跟台灣人壽的貨幣型基金一樣
        r = rr.get(k, (None, None, None))
        fe, pf = fee_rows.get(k, {}), perf_rows.get(k, {})
        mgr = clean(c.get("manager"))
        inst = by_inst.get(tight(mgr)) if mgr else None
        if not inst and mgr:
            ag = {v for k2, v in agents.items() if k2.startswith(tight(mgr)) or tight(mgr).startswith(k2)}
            if len(ag) == 1: inst = by_inst.get(tight(ag.pop()))
        if t == "managed" and acct_free: rebate_text = "通路服務費分成 無"
        elif inst: rebate_text = f"通路服務費分成 {inst['share']}"
        else: rebate_text = None
        cats = c["_cats"]
        note = None
        if "一般投資標的" not in cats and "永續平台投資標的" not in cats:
            note = "、".join(x for x in ("配息停泊標的", "募集停泊標的") if x in cats)
        f = {
            "name": c["name"], "type": t, "code": None,
            "manager": mgr, "region": clean(c.get("region")), "cur": cur_code(c.get("cur")) or cur_code(pf.get("cur")),
            "risk": r[0], "kind": kind if t != "money" else None,
            "fees": {"mgmt": pct(fe.get("mgmt")), "trust": pct(c.get("trust")) if t == "managed" else None, "custody": pct(fe.get("custody")), "acct": None,
                     "buy": pct(fe.get("buy")), "redeem": pct(fe.get("redeem")), "total": None},
            "ret": {"y1": num(pf.get("y1")), "y2": num(pf.get("y2")), "y3": num(pf.get("y3")), "sd": num(pf.get(SD_COL))},
            "stop_profit": None,
            "payout": None,
            "rebate_text": rebate_text,
            "note": note or None,
            "as_of": perf_asof if pf else None,
            "page": c["page"],
            "page_fees": fe.get("_page"),
        }
        if t == "money": f["content"] = None
        if t == "managed":
            plan = c.get("_plan") or {}
            if r[1] == "無": f["payout"] = {"has": False}
            elif plan.get("tiers"): f["payout"] = {"has": True, "rate_text": plan["top"], "tiers": plan["tiers"], "freq": plan.get("freq")}
            elif r[1] == "有": f["payout"] = {"has": True, "rate_text": None, "tiers": [], "freq": plan.get("freq")}
        funds.append(f)
    return {"funds": funds, "rebates": rebates}


SD_COL = "sd3"   # 年化標準差取「3 年」那一欄（說明書印 1、2、3 年與成立至今四欄）


if __name__ == "__main__":
    root = Path(__file__).resolve().parent.parent
    con = sqlite3.connect(root / "data/prospectus/prospectus.db")
    pid = sys.argv[1]
    sha, path, n = con.execute("select d.sha256, d.local_path, d.pages from product_docs pd join docs d on d.sha256 = pd.sha256 where pd.product_id = ?", (pid,)).fetchone()
    db_pages = dict(con.execute("select page, text from pages where sha256 = ?", (sha,)).fetchall())
    print(json.dumps(parse(root / path, db_pages, n), ensure_ascii=False, indent=1))
