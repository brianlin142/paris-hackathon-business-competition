#!/usr/bin/env python3
"""scripts/fund_links_kgi.py — 凱基人壽說明書的投資標的（F110），給 scripts/extract_fund_links.py 呼叫：parse(pdf, db_pages, npages) → {funds, rebates}。

凱基的說明書分兩部分：
- 本文「二、投資機構收取之相關費用表」：這張保單能連結的標的清單（每張保單不同），有名稱、種類、申購手續費、經理費、保管費、贖回手續費；
  ETF 那張表多一欄「基金帳戶管理費」。這張表決定這張保單有哪些標的。
- 「投資標的附件」：每檔標的一頁（或幾頁）的介紹，有計價幣別、風險收益等級、投資區域、管理機構、績效、年化標準差；
  全權委託帳戶另有委託報酬、資產撥回（提減）機制；ETF 有追蹤指數、掛牌交易所。附件是同一份 PDF 的一部分，用名稱對到費用表的列。
  大本的附件（群組 1～9 共用）列了好幾百檔，大多不是這張保單能連結的，只用費用表裡有的。
- 通路報酬：本文「通路報酬」那一頁的表（投資機構、通路服務費分成、贊助、其他報酬）。

表格沒有框線、一格折成好幾行，而且每一格都是垂直置中：同一列每一欄的中心一樣高。列用這個切（見 rows_of）。
說明書沒印的一律 None；不推估、不從別張保單代替。

用法：python3 scripts/fund_links_kgi.py P596   印出這張保單抽到的 JSON（抽查用）
"""
import json, re, sqlite3, sys, unicodedata
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from extract_fund_links import CUR, CUR_CODE, columns, words_of as _words_of  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
DB = ROOT / "data/prospectus/prospectus.db"
CUR_ANY = re.compile(rf"({CUR})")
DATE = r"(\d{4})\s*[/.]\s*(\d{1,2})\s*[/.]\s*(\d{1,2})"


# ---------- 共用 ----------
def nfkc(s):
    """說明書用了相容字（例如 U+F90A「金」）和全形英數字：一律轉成一般的字"""
    return unicodedata.normalize("NFKC", s) if s else s


def words_of(pdf, first, last):
    return {p: [(a, b, c, d, nfkc(t)) for a, b, c, d, t in ws] for p, ws in _words_of(pdf, first, last).items()}


def nsp(s):
    return re.sub(r"\s+", "", s or "")


def norm(s):
    """比對用：去空白、全形半形括號與破折號統一、羅馬數字"""
    s = nsp(nfkc(s)).replace("（", "(").replace("）", ")").replace("－", "-").replace("–", "-").replace("—", "-").replace("─", "-").replace("‐", "-").replace("‑", "-").replace("Ⅲ", "III").replace("Ⅱ", "II").replace("Ⅰ", "I")
    s = s.replace("＆", "&").replace("，", ",").replace("：", ":").replace("％", "%").replace("～", "~").replace("＋", "+").replace("／", "/").replace("︰", ":")
    return s.upper()


def text_of(ws):
    """一格的字 → 每一行的文字。同一行的字之間有空隙（>1.5pt）、而且有一邊是英數字時補空白（中文字之間的空隙是排版的，不補）"""
    out = []
    for _, _, l in line_groups(ws):
        s, prev = "", None
        for w in sorted(l, key=lambda w: w[0]):
            t = w[4]
            if s and (w[0] - prev[2] > 1.5 and (re.match(r"[A-Za-z0-9&(%]", t[0]) or re.match(r"[A-Za-z0-9.,)%:]", s[-1])) or
                      re.match(r"[A-Za-z0-9&(]", t[0]) and re.match(r"[A-Za-z0-9.,)%]", s[-1])): s += " "
            s += t; prev = w
        out.append(s)
    return out


def join_lines(lines):
    """多行接成一段：中文接中文不加空白，其他補一個空白"""
    s = ""
    for t in lines:
        t = t.strip()
        if not t: continue
        if s and not (re.match(r"[\u3000-\u9fff\uff00-\uffef（）、，。：；「」]", t[0]) and re.match(r"[\u3000-\u9fff\uff00-\uffef（）、，。：；「」]", s[-1])) \
                and not (s[-1] in "-－(（/" or t[0] in ")）-－/,，、"):
            s += " "
        s += t
    return re.sub(r"\s+", " ", s).strip()


def line_groups(ws, tol=4):
    """把字分成行：[(y0, y1, [字])]（用字的中心，中英文字的 yMin 不一樣高）"""
    out = []
    for w in sorted(ws, key=lambda w: ((w[1] + w[3]) / 2, w[0])):
        c = (w[1] + w[3]) / 2
        if out and abs((out[-1][0] + out[-1][1]) / 2 - c) <= tol:
            out[-1][0], out[-1][1] = min(out[-1][0], w[1]), max(out[-1][1], w[3]); out[-1][2].append(w)
        else: out.append([w[1], w[3], [w]])
    return out


def strip_page(ws):
    """去掉頁尾（頁碼、「本保險商品說明書應與…合併使用」）"""
    foot = [w[1] for w in ws if re.match(r"^本保險商品說明書應與", w[4]) or re.fullmatch(r"-?\d{1,3}-?", w[4]) and w[1] > 700
            and not any(v is not w and abs(v[1] - w[1]) < 4 for v in ws)]   # 頁碼：自己一行的數字（「摩根新興 35 基金」的 35 不算）
    cut = min(foot) if foot else 1e9
    return [w for w in ws if w[1] < cut - 1]


# ---------- 名稱 ----------
# 名稱後面的括號說明（不屬於名稱）：配息來源、非投資等級、ESG 聲明、撥回機制…
NOTE_KW = r"暫停交易|暫停申購|配息來源|本金|投資等級|高風險|保證收益|撥回機制|撥回率|撥回金額|收益平準金|環境、?社會|治理相關|ESG相關|主題基金|主題之|144A|私募|得投資於|有相當比重|一定比重|^本基金|^基金之|^基金有|^基金配息"
NOTE_PAREN = re.compile(r"[(（]([^()（）]*)[)）]")


def split_name(raw):
    """名稱（照印的，留英數字間的空白）→ (名稱, 說明[])：括號裡是說明文字的拿掉，「※」「*」註記拿掉"""
    s = re.sub(r"\s+", " ", (raw or "").replace("※", "").replace("＊", "").replace("*", "")).strip()
    notes = []
    while True:
        hit = next((m for m in NOTE_PAREN.finditer(s) if re.search(NOTE_KW, nsp(m.group(1)))), None)
        if not hit: break
        notes.append(nsp(hit.group(1))); s = s[:hit.start()] + " " + s[hit.end():]
    # 沒關上的括號說明（右括號折到別格）
    m = re.search(r"[(（]\s*(?:本基金|基金之|基金有|全權委託帳戶之)[^()（）]*$", s)
    if m: notes.append(nsp(m.group(0)[1:])); s = s[:m.start()]
    s = re.sub(r"\s+", " ", s).strip()
    s = re.sub(r"(?<=[\u4e00-\u9fff)）]) (?=[(（\u4e00-\u9fff])|(?<=[(（]) | (?=[)）])", "", s)
    return s, notes


def key_of(raw):
    return norm(split_name(raw)[0])


# ---------- 費用表 ----------
FEE_LABELS = [("name", r"名稱"), ("kind", r"種類|類別"), ("buy", r"申購"), ("redeem", r"贖回"), ("mgmt", r"經理費"), ("custody", r"保管費"), ("acct", r"帳戶管|管理費")]


HEAD_FRAG = re.compile(r"申購手?|贖回手?|手續費?|續費|費|手|基金帳戶管?|帳戶管|管理費|理費|投資標的(?:名稱|種類|類別)?|名稱|種類|類別|經理費|保管費")


def fee_header(ws, y):
    """「經理費」那個字所在的表頭（上下 14pt）→ [(欄位, 中心x)]、表頭底"""
    ok = lambda w: w[2] - w[0] < 120 and not re.search(r"單位|^\(|註", w[4])
    near = [w for w in ws if y - 16 <= (w[1] + w[3]) / 2 <= y + 16 and ok(w)]
    # 表頭字疊成好幾行（「贖回／手續／費」）：上下緊貼（<7pt）、x 重疊的字也算表頭
    grew = True
    while grew:
        grew = False
        for w in ws:
            if w in near or not ok(w) or not HEAD_FRAG.fullmatch(nsp(w[4])): continue
            if any(min(w[2], v[2]) - max(w[0], v[0]) > 0 and (0 <= w[1] - v[3] < 7 or 0 <= v[1] - w[3] < 7) for v in near):
                near.append(w); grew = True
    cells = []
    for w in sorted(near, key=lambda w: w[0]):
        for c in cells:
            ov = min(w[2], c[2]) - max(w[0], c[0])
            if ov > 0.3 * min(w[2] - w[0], c[2] - c[0]): c[0], c[2] = min(c[0], w[0]), max(c[2], w[2]); c[3].append(w); break
        else: cells.append([w[0], w[1], w[2], [w]])
    out, used, bottom = [], set(), y
    for c in cells:
        t = nsp("".join(w[4] for w in sorted(c[3], key=lambda w: (w[1], w[0]))))
        # 「投資標的名稱」「投資標的種類」拆成「投資標的」＋「種類」兩行的：用下一行的字判斷
        for key, pat in FEE_LABELS:
            if key in used: continue
            if re.search(pat, t):
                out.append((key, (c[0] + c[2]) / 2)); used.add(key); bottom = max(bottom, max(w[3] for w in c[3])); break
        else:
            if t == "投資標的" or t.startswith("投資標的") and "name" not in used and "種類" not in t:
                pass
    # 「投資標的名稱」常是一個字；「投資標的」＋「種類」兩行併成一格時 t＝"投資標的種類"
    if "name" not in used:
        # 名稱欄沒有表頭字（只寫「投資標的名稱」在左邊）：用最左邊的格
        lefts = [c for c in cells if "名稱" in "".join(w[4] for w in c[3])]
        if lefts: out.append(("name", (lefts[0][0] + lefts[0][2]) / 2))
    return out, bottom


def rows_of(ws, keys, bounds, top, bottom):
    """表格的字（top～bottom）→ 每一列 {欄位: [字]}。
    每一格垂直置中：先把各欄的行合成「原子」（重疊的行併在一起），再由上往下取最少的原子，
    讓名稱欄和至少兩個費用欄都在裡面、而且各欄的中心一樣高（差 4pt 內）。"""
    col_lines = []
    for w in ws:
        if not (top <= (w[1] + w[3]) / 2 <= bottom): continue
        cx = (w[0] + w[2]) / 2
        k = keys[sum(1 for b in bounds if cx >= b)]
        col_lines.append((k, w))
    lines = []   # (y0, y1, key, [字])
    by = defaultdict(list)
    for k, w in col_lines: by[k].append(w)
    for k, l in by.items():
        for y0, y1, g in line_groups(l): lines.append((y0, y1, k, g))
    lines.sort(key=lambda l: l[0])
    atoms = []
    for l in lines:
        if atoms and l[0] < atoms[-1][1] - 0.5: atoms[-1][1] = max(atoms[-1][1], l[1]); atoms[-1][2].append(l)
        else: atoms.append([l[0], l[1], [l]])
    fee_keys = {"buy", "redeem", "mgmt", "custody", "acct"}
    def fits(i, j, loose):
        cols = defaultdict(list)
        for a in atoms[i:j + 1]:
            for l in a[2]: cols[l[2]].append(l)
        if "name" not in cols or len(fee_keys & set(cols)) < 2: return False
        cn = (min(l[0] for l in cols["name"]) + max(l[1] for l in cols["name"])) / 2
        off = sorted(abs((min(l[0] for l in v) + max(l[1] for l in v)) / 2 - cn) for v in cols.values())
        if not loose: return off[-1] <= 4
        return off[-2] <= 4 and off[-1] <= 12   # 偶爾有一欄沒置中（富邦貨幣市場基金的贖回手續費）：容許一欄差到 12pt

    rows, i = [], 0
    while i < len(atoms):
        best = None
        for loose in (False, True):
            best = next((j for j in range(i, min(len(atoms), i + 40)) if fits(i, j, loose)), None)
            if best is not None: break
        if best is None:   # 對不齊：這一個原子丟掉（表頭殘字、表外說明）
            i += 1; continue
        cells = defaultdict(list)
        for a in atoms[i:best + 1]:
            for l in a[2]: cells[l[2]] += l[3]
        rows.append({"_y": atoms[i][0], "_y1": atoms[best][1], **cells})
        i = best + 1
    return rows


def fee_pages(db_pages):
    """費用表的頁：從「投資機構收取之相關費用表」那頁起，連續有「經理費」「保管費」表頭的頁"""
    start = [p for p, t in sorted(db_pages.items()) if re.search(r"投資機構收取之相關費用表", t)]
    if not start: return []
    out = [start[0]]
    p = start[0] + 1
    while p in db_pages and "經理費" in db_pages[p] and "保管費" in db_pages[p] and "附件" not in db_pages[p][:200]:
        out.append(p); p += 1
    return out


def parse_fee_table(pdf, pages):
    if not pages: return []
    words = words_of(pdf, pages[0], pages[-1])
    out = []
    for pg in pages:
        ws = strip_page(words[pg])
        heads = sorted([w for w in ws if nsp(w[4]) == "經理費"], key=lambda w: w[1])
        # 表的結束：註、※、(二) 小標、很寬的說明行
        stops = sorted(w[1] for w in ws if re.match(r"^(註|※|\([一二三四五六七八九十]\)|（[一二三四五六七八九十]）|[一二三四五六七八九十]、)", w[4]) or (w[2] - w[0] > 300))
        for k, h in enumerate(heads):
            labels, hb = fee_header(ws, (h[1] + h[3]) / 2)
            ks = {key for key, _ in labels}
            if "name" not in ks or "mgmt" not in ks: continue
            nxt = heads[k + 1][1] - 30 if k + 1 < len(heads) else 1e9
            end = min([s for s in stops if s > hb + 2] + [nxt, 1e9])
            body = [w for w in ws if hb + 1 < (w[1] + w[3]) / 2 < end]
            keys, bounds = columns(labels, body)
            # 這張表上面最近的小標（(二) 指數股票型基金…）
            sec = [w for w in ws if w[1] < h[1] and re.match(r"^\([一二三四五六七八九十]\)", w[4])]
            sec_t = " ".join(w[4] for w in sec if abs(w[1] - max(s[1] for s in sec)) < 3) if sec else ""
            for r in rows_of(body, keys, bounds, hb + 1, end):
                row = {"page": pg, "_sec": sec_t}
                for key in keys:
                    if r.get(key): row[key] = text_of(r[key])
                out.append(row)
    return out


# ---------- 附件：每檔一頁的介紹 ----------
def detail_starts(db_pages, after):
    """附件裡每檔標的介紹的第一頁：頁首幾行有序號（1～3 位數字），下面接「投資標的（種類）」或貨幣帳戶的「選定理由」"""
    out = []
    for p, t in sorted(db_pages.items()):
        if p <= after: continue
        ls = [l for l in t.split("\n") if l.strip()][:10]
        if not any(re.match(r"^\s*\d{1,3}(\s|$)", l) for l in ls[:4]): continue
        if not any(re.match(r"^\s*(投資標的|選定理由)", l) or "投資標的種類" in l or "選定理由" in l for l in ls): continue
        out.append(p)
    return out


LABEL_RE = re.compile(r"投資標的種類|投資標的|種類|成立日期|成立|日期|計價幣別|計價|幣別|風險|收益|等級|核准發行|總面額|資產規模|資產|規模|收益分配|投資區域|"
                      r"投資|區域|年期|分配|投資年期|配息前已扣除|行政管理費用|投資目標|投資標的類型|追蹤標的指數|掛牌交易所|基金經理/|管理機構|總代理人|保管銀行|"
                      r"投資管理機構|保管|銀行|選定理由|性質|資產運用|投資風險|收取之委託報酬或費|用每年\(%\)|受委託經營全?|權委託投資事|業名稱|全權委託投|資事業名稱|"
                      r"發行管理公司/地址|發行管理公司網址|經理人|學/經歷|投資策略|投資範圍|風險類別|資產撥回前|已扣除行政|管理費用|基金經理人|代理投資|經理人")


def find_label(ws, pat):
    """標籤：一個字整個符合 pat，或同一欄上下 2～3 個字接起來符合（「投資」＋「區域」）。回傳 (x0, y0, x1, y1, 第一個字)"""
    for w in ws:
        if re.fullmatch(pat, nsp(w[4])): return (w[0], w[1], w[2], w[3], w)
    cols = sorted(ws, key=lambda w: (w[1], w[0]))
    for a in cols:
        if not nsp(a[4]).startswith(pat[:2]): continue   # pat 的前兩個字都是一般的字
        stack, t = [a], nsp(a[4])
        for _ in range(2):
            c = stack[-1]
            nxt = [b for b in cols if min(b[2], c[2]) - max(b[0], c[0]) > 0.5 * min(b[2] - b[0], c[2] - c[0]) and 0 < b[1] - c[1] < 22 and b is not c]
            if not nxt: break
            b = min(nxt, key=lambda b: b[1]); stack.append(b); t += nsp(b[4])
            if re.fullmatch(pat, t):
                return (min(w[0] for w in stack), a[1], max(w[2] for w in stack), stack[-1][3], a)
    return None


def cell_right(ws, box, y0, y1):
    """標籤右邊那一格的行：x 從標籤右緣到同一列右邊的下一個標籤，行的中心在 y0～y1"""
    cy = (box[1] + box[3]) / 2
    right = min([w[0] for w in ws if w[0] > box[2] + 5 and LABEL_RE.fullmatch(nsp(w[4])) and abs((w[1] + w[3]) / 2 - cy) < 10] + [1e9])
    sel = [w for w in ws if w[0] >= box[2] - 1 and w[0] < right - 2 and y0 <= (w[1] + w[3]) / 2 <= y1]
    return [l for l in text_of(sel) if l.strip()]


def label_value(ws, pat, win=13):
    b = find_label(ws, pat)
    if not b: return None
    cy = (b[1] + b[3]) / 2
    ls = cell_right(ws, b, cy - win, cy + win)
    return join_lines(ls) or None


ADDR = re.compile(r"^(地址|[(（]|\d)|[市縣]\S*[區鄉鎮路街]|[路街]\S*號|\d+\s*樓|^Tel|^電話")


def org_value(ws, pat, above=17, below=17, aligned=False):
    """管理機構這類欄：標籤右邊的格，取第一個不是地址的行"""
    b = find_label(ws, pat)
    if not b: return None
    if aligned:   # 好幾行的標籤（基金經理/管理機構）：值的第一行跟標籤第一行一樣高
        y0, y1 = b[1] - 3, b[3] + 3
    else:
        cy = (b[1] + b[3]) / 2
        y0, y1 = cy - above, cy + below
    lines = [re.sub(r"^公司\s*[:：]\s*", "", l.strip()) for l in cell_right(ws, b, y0, y1)]
    for i, l in enumerate(lines):
        if not l or ADDR.search(l) and not re.search(r"(公司|Ltd|Limited|Inc|S\.A|GmbH|LLC|N\.V|B\.V|plc|S\.à)", l, re.I): continue
        if re.search(r"訴訟|^--?$|^無$|^The Exchange|^有限公司$|,$", l): continue
        if not re.search(r"[\u4e00-\u9fff]", l) and "," in l and not re.search(r"(Ltd|Limited|Inc|S\.A|GmbH|LLC|N\.V|B\.V|plc|S\.à|Management|Advisors|Company)", l, re.I): continue
        # 括號沒關（名稱折到下一行）：接下一行
        if l.count("(") > l.count(")") and i + 1 < len(lines) and not ADDR.search(lines[i + 1]):
            l = l + " " + lines[i + 1]
        l = re.split(r"\s*(?=地址)|(?<=公司)\s*(?=[台臺]北市|新北市|高雄市|[台臺]中市|香港)|\s+(?=[台臺]北市|新北市|高雄市|[台臺]中市|香港)"
                     r"|[(（](?=[台臺]北市|新北市|高雄市|[台臺]中市)|(?<=\))\s*(?=\d+[A-Z]?,\s)|\s+(?=\d+[A-Z]?,\s)", l)[0].strip()
        return l or None
    if aligned:   # 值的第一行比標籤高一行（宏利）：往上多看一行
        return _org_up(ws, b, cell_right)
    return None


def _org_up(ws, b, cell_right):
    """標籤那幾行全是地址：值的名稱在標籤上一行"""
    for l in cell_right(ws, b, b[1] - 15, b[1] - 1):
        l = l.strip()
        if l and not ADDR.search(l): return l
    return None


def parse_details(pdf, db_pages, starts, npages):
    """每檔介紹 → {norm(名稱): 資料}。一檔常跨好幾頁（標籤可能在第二頁）：把這幾頁的字接起來，每頁往下錯開 1000pt"""
    if not starts: return {}
    last = min(npages, max(db_pages))
    words = words_of(pdf, starts[0], last)
    out = {}
    ends = starts[1:] + [last + 1]
    for s, e in zip(starts, ends):
        pages = list(range(s, min(e, s + 15)))
        ws = [(a, b + 1000 * i, c, d + 1000 * i, t) for i, p in enumerate(pages) for a, b, c, d, t in strip_page(words.get(p, []))]
        text = "\n".join(db_pages.get(p, "") for p in pages)
        d = detail_one(ws, text)
        if not d or not d.get("name"): continue
        d["page"] = s
        out.setdefault(key_of(d["name"]), d)
    return out


def detail_one(ws, text):
    """一檔的介紹（幾頁的字＋文字）→ 資料"""
    d = {}
    first = [w for w in ws if w[1] < 1000]
    is_money = "選定理由" in text[:800]
    # 名稱：頁首到第一個標籤之前的字，去掉左邊的序號；貨幣帳戶只有序號那一行
    stop = min([w[1] for w in first if re.match(r"^(投資標的|選定理由|開放式|計價|主動式交易所|指數股票型)", nsp(w[4]))] + [1e9])
    head = [w for w in first if w[1] < stop - 2 and not (re.fullmatch(r"\d{1,3}", w[4]) and w[0] < 100)]
    if is_money:
        num = [w for w in first if re.fullmatch(r"\d{1,3}", w[4]) and w[0] < 100]
        head = [w for w in head if num and abs((w[1] + w[3]) / 2 - (num[0][1] + num[0][3]) / 2) < 5]
    d["name"] = join_lines(text_of(head)) if head else None
    d["money"] = is_money
    # 幣別：「計價幣別」標籤那一列的幣別字（ETF 頁的成立日期和幣別有時黏成一個字：2000/07/25美元）
    cur = None
    b = find_label(first, r"計價幣別")
    if b:
        cy = (b[1] + b[3]) / 2
        cands = [w for w in first if re.search(rf"(?:{CUR})$", w[4]) and abs((w[1] + w[3]) / 2 - cy) < 10]
        if cands:
            w = min(cands, key=lambda w: abs(w[0] - b[2]))
            cur = re.findall(CUR, w[4])[-1]
    d["cur"] = CUR_CODE.get(cur, cur) if cur else None
    # 風險收益等級：頁首區的 RR 字
    rr = sorted([w for w in first if re.fullmatch(r"RR[1-5]", nsp(w[4]))], key=lambda w: w[1])
    d["risk"] = int(nsp(rr[0][4])[2]) if rr else None
    d["region"] = label_value(ws, r"投資區域", 13)
    if d["region"] and re.search(r"[\u4e00-\u9fff]", d["region"]): d["region"] = re.sub(r"(?<=[^A-Za-z0-9]) | (?=[^A-Za-z0-9])", "", d["region"])
    d["manager"] = (org_value(ws, r"基金經理/管理機構", aligned=True) or org_value(ws, r"基金經理/", aligned=True) or org_value(ws, r"受委託經營全?權委託投資事業名稱", aligned=True)
                    or org_value(ws, r"發行管理公司/地址") or org_value(ws, r"投資管理機構", 17, 17))
    if is_money and not re.search(r"公司$", d["manager"] or ""):
        m = re.search(r"凱基人壽保險股份\s*\S*\s*有限公司", text)
        d["manager"] = "凱基人壽保險股份有限公司" if m else None
    d["agent"] = org_value(ws, r"總代理人", 17, 17)
    d["index"] = label_value(ws, r"追蹤標的指數", 10)
    d["exchange"] = label_value(ws, r"掛牌交易所", 10)
    t = label_value(ws, r"收取之委託報酬或費用每年\(%\)", 30)
    m = re.search(r"(?:不多於|不超過|最高)?\s*[\d.]+\s*%", t or "")
    d["trust"] = re.sub(r"\s+%", "%", m.group(0).strip()) if m else None
    d["content"] = label_value(ws, r"宣告利率與有效期間", 13) if is_money else None
    if "全權委託" in text[:600]:
        d["payout"] = payout_of(text, label_value(first, r"收益分配", 10), cur)
    d.update(perf_of(text))
    return d


# ---------- 全權委託帳戶的資产撥回（提減） ----------
SIDE_LABEL = re.compile(r"^\s*(收益分配\s*/|資產提減內\s*容?|資產撥回|\(提減\)內容說|容說明|說明|明)(?=\s{2,}|\s*$)")
TIER = re.compile(r"^((?:[\d.]+\s*[≦<≤]=?\s*)?(?:基準日淨值|觀察期間(?:任一日)?淨值)\s*(?:[≧≥>]=?|<=?|≦)\s*[\d.]+)\s*(.*)$")


def payout_block(text):
    """「收益分配／資產提減內容說明」那一段（到「範例」前）：去掉左邊的標籤字、頁碼"""
    m = re.search(r"資產撥回\(提減\)金額之計算|提減收益總金額之計算方式|收益分配方式說明", text)
    if not m: return None
    end = text.find("範例", m.end())
    lines = []
    for l in text[m.start():end if end > 0 else m.end() + 3000].split("\n"):
        l = SIDE_LABEL.sub(lambda x: " " * len(x.group(0)), l)
        if not l.strip() or re.fullmatch(r"\s*-?\d{1,3}-?\s*", l): continue
        lines.append(l.rstrip())
    return lines


def payout_of(text, has_text, cur_word):
    """全權委託帳戶 → {has, rate_text, tiers, freq}。分級照抄（基準日淨值 >= 10.3 0.0583）；rate_text 用最高一級，
    寫成「金額:0.0583美元」或「年率:12%」讓比較表顯示得出來；沒有分級表的（年提減率 6%）照抄那一句"""
    if has_text and re.fullmatch(r"無|不分配|無資產撥回.*", nsp(has_text)): return {"has": False}
    lines = payout_block(text)
    if not lines:
        return {"has": True, "rate_text": None, "tiers": [], "freq": None} if has_text and re.search(r"撥回|提減|配", has_text) else None
    flat = nsp("".join(lines))
    unit = re.search(r"金額\s*\(?\s*(美元|新臺幣|新台幣|台幣|澳幣|歐元)", "".join(lines))
    unit = unit.group(1) if unit else cur_word
    ind = lambda l: len(l) - len(l.lstrip())
    tiers, top = [], None
    idx = [i for i, l in enumerate(lines) if TIER.match(l.strip()) and not re.search(r"若|以每月", l)]
    for i in idx:
        cond, val = TIER.match(lines[i].strip()).groups()
        if not val.strip():   # 值折在上下幾行（「以下列兩者較高者計算: 1. … 2. …」）
            up, j = [], i - 1
            while j >= 0 and j not in idx and ind(lines[j]) > ind(lines[i]): up.insert(0, lines[j].strip()); j -= 1
            down, j = [], i + 1
            while j < len(lines) and j not in idx and ind(lines[j]) > ind(lines[i]): down.append(lines[j].strip()); j += 1
            val = join_lines(up + down)
        cond, val = re.sub(r"\s+", "", cond), re.sub(r"\s+", " ", val).strip()
        tiers.append(f"{cond} {val}".strip())
        if cond.startswith("觀察期間") or re.search(r"不撥回|無資產撥回|無提減", val): continue
        lo = re.match(r"([\d.]+)[≦<≤]", cond) or re.search(r"(?:[≧≥>]=?)([\d.]+)$", cond)
        lo = float(lo.group(1)) if lo else 0
        m = re.search(r"×\s*([\d.]+)\s*%\s*÷\s*12", val)
        rt = f"{cond} 年率:{m.group(1)}%" if m else f"{cond} 每單位撥回金額:{val}{unit or ''}" if re.fullmatch(r"\d*\.\d+", val) else f"{cond} {val}"
        if top is None or lo > top[0]: top = (lo, rt)
    rate = top[1] if top else None
    if not tiers:   # 沒有分級表：照抄規則那一句
        prose = re.sub(r"\s+", " ", join_lines([l.strip() for l in lines]))
        sents = [x for x in re.split(r"。", prose) if re.search(r"可提減之?金額|撥回率\(年率\)|撥回\(提減\)率計算", x)]
        tiers = [re.sub(r"^.*?(?:計算方式|金額之計算)\s*[:：]\s*", "", x) for x in sents[:2]]
        tiers = [re.sub(r"^\s*(?:[(（]?\d[)）]|[一二三四五六七八九十]、)\s*", "", x).strip() + "。" for x in tiers]
        m = re.search(r"年提減率([\d.]+)%", flat)
        rate = f"年提減率 年率:{m.group(1)}%" if m else (tiers[0] if tiers else None)
    freq = "雙週" if "雙週" in flat else "季" if "每季" in flat else "月" if "每月" in flat else None
    return {"has": True, "rate_text": rate, "tiers": tiers, "freq": freq}


def perf_of(text):
    """績效表：1年 2年 3年（累積報酬，%）、年化標準差；全權委託帳戶用「含資產撥回(提減)」那組"""
    out = {"y1": None, "y2": None, "y3": None, "sd": None, "as_of": None}
    m = re.search(r"(?:基金績效表|投資績效)\s*\(%\)[\s\S]{0,400}?1\s*年\s+2\s*年\s+3\s*年[^\n]*\n\s*([^\n]+)", text)
    if m:
        nums = re.findall(r"-?\d+(?:\.\d+)?|N/?A|--|-(?=\s|$)", m.group(1))
        def f(x):
            try: return float(x)
            except ValueError: return None
        if len(nums) >= 9:   # 含撥回 1/2/3、未含撥回 1/2/3、標準差 1/2/3
            out.update(y1=f(nums[0]), y2=f(nums[1]), y3=f(nums[2]), sd=f(nums[8]))
        elif len(nums) >= 6:
            out.update(y1=f(nums[0]), y2=f(nums[1]), y3=f(nums[2]), sd=f(nums[5]))
    m = re.search(r"(?:基金績效表|投資績效)\s*\(%\)[\s\S]{0,600}?(?:統計日期|資料來源)[\s\S]{0,200}?" + DATE, text) or re.search(r"統計日期[\s\S]{0,200}?" + DATE, text)
    if m: out["as_of"] = f"{m.group(1)}-{int(m.group(2)):02d}-{int(m.group(3)):02d}"
    # 成立未滿一年：1 年那一欄是成立以來的績效，不是近一年 → 不填
    if re.search(r"(?:基金績效表|投資績效)\s*\(%\)[\s\S]{0,900}?成立未滿(?:一|1)年", text):
        out.update(y1=None, sd=None if out["y2"] is None and out["y3"] is None else out["sd"])
        out["_young"] = True
    return out


# ---------- 通路報酬 ----------
REBATE_ROW = re.compile(r"^\s*(\S.*?)\s+(不多於\s*[\d.]+\s*%|[\d.]+\s*%(?:\s*[~～至-]\s*[\d.]+\s*%)?|無)\s+(未達\S+|無|\S+)\s+(未達\S+|無|\S+)\s*$")


def rebates_of(db_pages):
    out = []
    for pg, t in sorted(db_pages.items()):
        if "通路報酬如下" not in t: continue
        on = False
        for line in t.split("\n"):
            if re.search(r"投資機構\s*$|^\s*投資機構\s", line) and not on: on = True; continue
            if not on: continue
            if re.match(r"^\s*(註|範例)", line): break
            m = REBATE_ROW.match(line)
            if not m: continue
            inst = re.sub(r"\s+(?=[一-鿿])|(?<=[一-鿿])\s+", "", m.group(1).strip())
            if any(r["inst"] == inst for r in out): continue
            out.append({"inst": inst, "share": re.sub(r"\s+", " ", m.group(2)).strip(), "sponsor": m.group(3), "other": m.group(4), "page": pg})
        if out: break
    return out


SUFFIX = r"(證券投資信託股份有限公司|證券投資顧問股份有限公司|投資信託股份有限公司|資產管理有限公司|資產管理股份有限公司|股份有限公司|有限公司)$"


def rebate_for(f, table, managed_none):
    if f["type"] == "money": return None
    if f["type"] == "managed" and managed_none: return "通路服務費分成 無"
    cands = [norm(x) for x in (f.get("_agent"), f.get("manager")) if x]
    if not cands or not table: return None
    hits = [r for r in table if norm(r["inst"]) in cands]
    if not hits:
        for r in table:
            short = re.sub(SUFFIX, "", norm(r["inst"]))
            if len(short) >= 2 and any(c.startswith(short) for c in cands): hits.append(r)
        if len(hits) > 1:   # 「富蘭克林華美」比「富蘭克林」準：只留最長的
            L = max(len(re.sub(SUFFIX, "", norm(h["inst"]))) for h in hits)
            hits = [h for h in hits if len(re.sub(SUFFIX, "", norm(h["inst"]))) == L]
    if len({h["inst"] for h in hits}) != 1: return None
    return "通路服務費分成 " + re.sub(r"\s+%", "%", hits[0]["share"])


# ---------- 組起來 ----------
def type_of(kind, name, sec):
    k = nsp(kind)
    if "全權委託" in k: return "managed"
    if re.search(r"貨幣帳戶|停泊帳戶", k) or re.search(r"(貨幣|停泊)帳戶$", nsp(name)): return "money"
    if re.search(r"指數股票型|交易所交易基金", k) or "指數股票型" in sec and "基金" in k: return "etf"
    if "基金" in k: return "fund"
    return None


def fee(lines):
    s = join_lines(lines or [])
    s = re.sub(r"\s+%", "%", s)
    return s or None


def parse(pdf, db_pages, npages):
    db_pages = {p: nfkc(t) for p, t in db_pages.items()}
    fp = fee_pages(db_pages)
    rows = parse_fee_table(pdf, fp)
    att = [p for p, t in sorted(db_pages.items()) if "投資標的附件" in t and "風險告知" in t and (not fp or p > fp[-1])]
    starts = detail_starts(db_pages, att[0]) if att else []
    det = parse_details(pdf, db_pages, starts, npages) if rows else {}
    rb = rebates_of(db_pages)
    renames, change_items = changes_of(db_pages)
    managed_none = any(re.search(r"本商品皆無自全權委託投資業務事業代為運用與管理專設帳簿資產收取通路服務費分成", t) for t in db_pages.values())
    funds, seen = [], set()
    for r in rows:
        raw = join_lines(r.get("name", []))
        kind = join_lines(r.get("kind", []))
        t = type_of(kind, raw, r.get("_sec", ""))
        if not t: continue
        name, notes = split_name(raw)
        key = norm(name)
        if key in seen: continue
        seen.add(key)
        d = find_detail(key, det, renames)
        f = {
            "name": name, "code": None, "type": t,
            "manager": d.get("manager") if d else None,
            "region": d.get("region") if d else None,
            "cur": d.get("cur") if d else None,
            "risk": d.get("risk") if d else None,
            "kind": kind or None if t != "money" else None,
            "fees": {"mgmt": fee(r.get("mgmt")), "trust": None, "custody": fee(r.get("custody")), "acct": fee(r.get("acct")),
                     "buy": fee(r.get("buy")), "redeem": fee(r.get("redeem")), "total": None},
            "ret": {k: (d.get(k) if d else None) for k in ("y1", "y2", "y3", "sd")},
            "stop_profit": None, "payout": d.get("payout") if d and t == "managed" else None, "rebate_text": None,
            "note": "；".join(x for x in [*(n for n in notes + (split_name(d["name"])[1] if d else []) if re.search(r"暫停|清算|下架", n)), note_for(key, change_items)] if x) or None, "as_of": d.get("as_of") if d else None,
            "page": r["page"], "page_fees": None,
            "_agent": d.get("agent") if d else None, "_detail_page": d.get("page") if d else None,
        }
        if d: f["page"], f["page_fees"] = d["page"], r["page"]
        if t == "managed": f["fees"]["trust"] = d.get("trust") if d else None
        if t == "etf": f.update(index=d.get("index") if d else None, exchange=d.get("exchange") if d else None)
        if t == "money": f["content"] = d.get("content") if d else None
        funds.append(f)
    for f in funds:
        f["rebate_text"] = rebate_for(f, rb, managed_none)
    funds = [{k: v for k, v in f.items() if not k.startswith("_")} for f in funds]
    return {"funds": funds, "rebates": rb}


def loose(k):
    """再寬一點的比對鍵：拿掉括號字元（附件有時寫「股(美元)」、費用表寫「股美元」）"""
    return re.sub(r"[()\[\]「」]", "", k).replace("證券投資信託基金", "基金")


def small_diff(a, b):
    """兩個名稱只差 1～2 個中文字（「增長基金」／「增長型基金」）：不能差在數字、英文字、幣別"""
    import difflib
    ops = [op for op in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes() if op[0] != "equal"]
    diff = "".join(a[i1:i2] + b[j1:j2] for _, i1, i2, j1, j2 in ops)
    return 0 < len(diff) <= 2 and not re.search(r"[A-Za-z0-9]|元|幣|圓|鎊|累|配|息|避險|對沖", diff)


def find_detail(key, det, renames):
    """費用表的名稱 → 附件那一檔（原名稱、附件註明的新名稱都試）：名稱一樣 → 去括號後一樣 → 只差一兩個中文字
    → 一邊多了「-級別」後綴。每一步都要唯一才算"""
    keys = [k for k in (key, renames.get(key)) if k]
    for k in keys:
        if k in det: return det[k]
    for test in (lambda a, b: a == b, small_diff, lambda a, b: a.startswith(b + "-") or b.startswith(a + "-")):
        for k in keys:
            hits = [v for dk, v in det.items() if test(loose(dk), loose(k))]
            if len(hits) == 1: return hits[0]
    return None


def changes_of(db_pages):
    """附件的【標的異動資訊】：更名對照 {舊鍵: 新鍵}、每一條原文 [(引號裡的名稱鍵, 原文)]"""
    renames, items = {}, []
    for t in db_pages.values():
        if "標的異動資訊" not in t: continue
        body = t[t.index("標的異動資訊"):]
        for it in re.split(r"\n\s*[\uf0ab•■◆]\s*", "\n" + body)[1:]:
            it = re.sub(r"\s*\n\s*", "", it).strip()
            it = re.sub(r"\s+(?=[。,，、」])|(?<=[「])\s+", "", re.split(r"\s{3,}\d+\s*$", it)[0])
            m = re.match(r"「(.+?)」\s*自\s*[\d/]+\s*起將?更名為「(.+?)」", it)
            if m: renames[key_of(m.group(1))] = key_of(m.group(2))
            if m and key_of(m.group(1)) == key_of(m.group(2)): continue   # 只是拿掉名稱後的說明
            if not re.search(r"暫停|清算|下架|恢復申購|更名|移轉|終止|合併|關閉|停止", it): continue   # 新增警語之類的不算
            for q in re.findall(r"「([^「」]+)」", it.split("起")[0]):
                items.append((key_of(q), it))
        break
    return renames, items


def note_for(key, items):
    """標的異動：引號裡的名稱是這一檔（或這一檔的系列名稱）的那一條"""
    hits = [it for k, it in items if k == key or loose(k) == loose(key) or (len(k) >= 6 and key.startswith(k) and "更名" not in it)]
    return "；".join(dict.fromkeys(hits)) or None


def main():
    pid = sys.argv[1]
    con = sqlite3.connect(DB)
    sha, path, npages = con.execute("select d.sha256, d.local_path, d.pages from product_docs pd join docs d on d.sha256 = pd.sha256 where pd.product_id = ?", (pid,)).fetchone()
    db_pages = dict(con.execute("select page, text from pages where sha256 = ?", (sha,)).fetchall())
    out = parse(ROOT / path, db_pages, npages)
    print(json.dumps(out, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
