#!/usr/bin/env python3
"""scripts/extract_fund_links.py — 每張投資型保單可以連結的投資標的（F110），輸出 data/fund-links.json。

資料只來自商品說明書（README R21）：
- 哪一頁是哪一類標的：data/prospectus/prospectus.db 的逐頁文字（找【投資標的揭露】起的頁）。
- 表格的欄：同一份 PDF（docs.local_path）用 `pdftotext -bbox` 取每個字的座標，依表頭切欄、依「幣別」欄的幣別字切列。
  說明書的表格一格常折成好幾行，純文字版的欄會錯位，所以表格要看座標。
- 通路報酬：prospectus.db 的逐頁文字（「通路報酬」那一頁的「投資機構 不多於 1.0% …」）。

第一階段（README 第 8 節待決定 3，工程預設）：只做法巴的範本；其他公司的版面不同，還沒做的不出現在檔案裡（不猜）。
說明書沒印的欄位一律 null，畫面顯示「條款未載明」；不推估、不從別張保單代替。

輸出：{ _meta, P…: { as_of, rebates:[{inst, share, sponsor, other, page}], funds:[[標的鍵, 頁碼(, 費用表頁碼)]] }, _funds: { 標的鍵: 標的 } }
  同一檔標的常出現在幾十張保單（同一份批註條款），每檔只存一次（_funds），不然檔案 18 MB。標的鍵＝"F"＋內容的 sha1 前 10 碼。

用法：python3 scripts/extract_fund_links.py [--only P400,P436] [--co cardif] [--check]
  --check：只印抽到的數量，不寫檔。
"""
import argparse, hashlib, html, importlib, json, re, sqlite3, subprocess, sys
from collections import Counter, defaultdict
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent))
DB = ROOT / "data/prospectus/prospectus.db"
OUT = ROOT / "data/fund-links.json"
COMPANIES = ["cardif", "cathay", "fubon", "kgi", "taiwanlife"]   # 有說明書的五家；法巴的版面在這個檔，其他家各一個 scripts/fund_links_<公司>.py

CUR = "美元|新臺幣|新台幣|歐元|澳幣|南非幣|人民幣|日圓|日幣|英鎊|加幣|紐幣|港幣|瑞士法郎|新加坡幣"
CUR_RE = re.compile(rf"^(?:{CUR})$")
CUR_CODE = {"美元": "USD", "新臺幣": "TWD", "新台幣": "TWD", "歐元": "EUR", "澳幣": "AUD", "南非幣": "ZAR", "人民幣": "CNY", "日圓": "JPY", "日幣": "JPY",
            "英鎊": "GBP", "加幣": "CAD", "紐幣": "NZD", "港幣": "HKD", "瑞士法郎": "CHF", "新加坡幣": "SGD"}

# 「投資標的簡介-○○」的小標 → 標的類型（沿用 CompareCore.FUND_TYPES 的鍵）
def section_of(title):
    if "管理機構名稱" in title: return "end"
    if "指數股票型" in title: return "etf"
    if "貨幣帳戶" in title: return "money"
    if "投資帳戶" in title: return "managed"
    if "證券投資信託基金" in title or "共同信託基金" in title: return "fund"
    return "other"   # 例如普通公司債：不在四類裡，不收

ACCT_HEAD = re.compile(r"^\([一二三四五六七八九十]+\)(法國巴黎人壽.+?投資帳戶\(委託.+?運用操作\))")
def lines_of(ws):
    """把字依行接起來：[(y, 文字)]"""
    out = []
    for w in sorted(ws, key=lambda w: (w[1], w[0])):
        if out and abs(out[-1][0] - w[1]) <= 2.5: out[-1][1].append(w)
        else: out.append([w[1], [w]])
    return [(y, join(l)) for y, l in out]
HEADING = re.compile(r"^[一二三四五六七八九十]+、投資標的簡介[-－–]")

# 表頭的字 → 欄位（依序比對，先比到的算）
LABELS = [
    ("note", r"連結說明"), ("code", r"代號$|代碼$"), ("name", r"標的名稱|帳戶名稱|^投資標的$"),
    ("region", r"地區"), ("kind", r"種類|^投資內容"), ("face", r"總面額"), ("size", r"規模"),
    ("cur", r"幣別"), ("custodian", r"保管銀行"), ("lawsuit", r"訴訟"), ("fee_trust", r"委託報酬"), ("fee_mgmt", r"經理費"),
    ("fee_buy", r"申購"), ("fee_custody", r"保管費"), ("fee_acct", r"管理費"), ("fee_redeem", r"贖回"),
    ("payout", r"^提減|^\(?撥回"), ("payout_extra", r"^加碼"),
    ("index", r"追蹤指數"), ("exchange", r"交易所"), ("y1", r"^1$|^1年"), ("y2", r"^2$|^2年"), ("y3", r"^3$|^3年"),
    ("sd", r"標準|風險係"), ("risk", r"等級"), ("bio", r"經理人簡介|經理人"), ("penalty", r"最近二年"),
    ("manager", r"管理機構$|^管理機構|公司名稱|所屬公司"), ("nav", r"單位淨值"), ("div", r"是否配息"),
]
NUM = re.compile(r"^-?\d+(?:\.\d+)?$")
CODE_RE = re.compile(r"^[A-Z]{2,4}\d{2,4}$")


def words_of(pdf, first, last):
    """每頁的字：{page: [(x0, y0, x1, y1, text)]}"""
    out = subprocess.run(["pdftotext", "-f", str(first), "-l", str(last), "-bbox", str(pdf), "-"], capture_output=True, text=True, check=True).stdout
    pages, n = {}, first - 1
    for part in out.split("<page ")[1:]:
        n += 1
        pages[n] = [(float(a), float(b), float(c), float(d), html.unescape(t)) for a, b, c, d, t in
                    re.findall(r'<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">(.*?)</word>', part)]
    return pages


def join(ws):
    """把一格的字依行、再依 x 接起來；英數字中間補空白"""
    ws = sorted(ws, key=lambda w: (w[1], w[0]))
    lines = []
    for w in ws:
        if lines and abs(lines[-1][0] - w[1]) <= 2.5: lines[-1][1].append(w)
        else: lines.append([w[1], [w]])
    s = ""
    for _, l in lines:
        for w in sorted(l, key=lambda w: w[0]):
            t = w[4]
            if s and re.match(r"[A-Za-z0-9&(]", t[0]) and re.match(r"[A-Za-z0-9.,)%]", s[-1]): s += " "
            s += t
    return s.strip()


def columns(labels, data_words):
    """表頭的欄（依 x 排好）→ 每兩欄之間的分界：取兩個表頭中心之間、資料字最寬的空隙的中點"""
    cs = sorted(labels, key=lambda c: c[1])
    bounds = []
    for (fa, ca), (fb, cb) in zip(cs, cs[1:]):
        segs = sorted((max(w[0], ca), min(w[2], cb)) for w in data_words if w[2] > ca and w[0] < cb and not (w[0] <= ca and w[2] >= cb))
        best, at, cur = 0, (ca + cb) / 2, ca
        for a, b in segs:
            if a - cur > best: best, at = a - cur, (cur + a) / 2
            cur = max(cur, b)
        if cb - cur > best: at = (cur + cb) / 2
        bounds.append(at)
    return [c[0] for c in cs], bounds


def header_of(ws, hy):
    """表頭：幣別那個字上 26pt、下 12pt 內、符合表頭字的字。回傳 [(欄位, 中心x)]、表頭底
    不算表頭的行：有超過 100pt 寬的字（說明文字、網址）、或幣別欄已經有幣別（第一列資料）"""
    h = next(w for w in ws if abs(w[1] - hy) < 0.5 and re.search(r"幣別$", w[4]))
    lines = defaultdict(list)
    for w in ws:
        if hy - 26 <= w[1] <= hy + 12: lines[round(w[1])].append(w)
    bad = {y for y, l in lines.items() if any(w[2] - w[0] > 100 for w in l) or any(CUR_RE.match(w[4]) and w[0] < h[2] + 15 and w[2] > h[0] - 15 for w in l)}
    near = [w for y, l in lines.items() if y not in bad for w in l if not re.search(r"\d{4}[./]\d{1,2}|資料來源|日期截至", w[4])]
    # 同一欄的表頭字常拆成好幾個字：x 有重疊的併成一格
    cells = []
    for w in sorted(near, key=lambda w: w[0]):
        for c in cells:
            ov = min(w[2], c[2]) - max(w[0], c[0])
            if ov > 0.4 * min(w[2] - w[0], c[2] - c[0]): c[0], c[2] = min(c[0], w[0]), max(c[2], w[2]); c[3].append(w); break
        else: cells.append([w[0], w[1], w[2], [w]])
    out, used, bottom = [], set(), hy
    for c in cells:
        text = join(c[3]).replace(" ", "")
        for key, pat in LABELS:
            if key in used: continue
            if re.search(pat, text) or (key in ("y1", "y2", "y3") and re.match(rf"^{key[1]}年", text)):
                own = [w for w in c[3] if re.search(pat, w[4])]   # 表頭格併到別行的字時，用符合的那個字的位置
                x0, x1 = (min(w[0] for w in own), max(w[2] for w in own)) if own else (c[0], c[2])
                out.append((key, (x0 + x1) / 2)); used.add(key); bottom = max(bottom, max(w[3] for w in c[3])); break
    return out, bottom


NOTE_WORDS = ("配息", "本金", "投資等級", "撥回", "資產", "高風險", "本基金", "基金之")


def note_x(cells):
    """整張表的說明小欄從哪個 x 開始（標的名稱右邊的括號說明：配息來源可能為本金…）；每一列都一樣，所以整張表一起找。
    候選：從「(」開始、在那一格左緣右邊 30pt 以上的字，寫的是配息、本金這類說明，或同一格有好幾行從同一個 x 開始。沒有就回 None"""
    xs = []
    for ws in cells:
        if not ws: continue
        left = min(w[0] for w in ws)
        for w in ws:
            if w[0] <= left + 30: continue
            g = [v for v in ws if abs(v[0] - w[0]) < 3]
            if (w[4][:1] in "(（" and (any(k in w[4] for k in NOTE_WORDS) or len(g) >= 2)) or (len(g) >= 2 and any(k in join(g) for k in NOTE_WORDS + ("可能為",))):
                xs.append(w[0])
    if not xs: return None
    xs.sort()
    return xs[len(xs) // 2] - 3   # 取中位數（偶爾有一列的字剛好對齊，不影響）


def parse_table(ws, labels, top, bottom, page):
    """一張表（同一頁的一段）→ 每一列 {欄位: 文字}"""
    keys, bounds = columns(labels, [w for w in ws if top <= w[1] <= bottom])
    ci = keys.index("cur")
    lo = bounds[ci - 1] if ci else -1e9
    hi = bounds[ci] if ci < len(bounds) else 1e9
    # 列的錨：幣別欄的幣別字（「新臺幣」常折成「新臺」「幣」兩行，上下相鄰的先接起來）
    cw = sorted([w for w in ws if top <= w[1] <= bottom and lo <= (w[0] + w[2]) / 2 < hi], key=lambda w: w[1])
    groups = []
    for w in cw:
        if groups and w[1] - groups[-1][-1][1] < 10 and not CUR_RE.match(join(groups[-1])): groups[-1].append(w)
        else: groups.append([w])
    anchors = [(g[0][0], sum(w[1] for w in g) / len(g), g[-1][2], g[-1][3], join(g).replace(" ", "")) for g in groups if CUR_RE.match(join(g).replace(" ", ""))]
    # 牆：比 100pt 寬、而且從幣別欄左邊開始的字（表格下面的說明文字、下一張表），列不跨過去
    walls = sorted(w[1] for w in ws if w[2] - w[0] > 120 and w[0] < lo)
    rows, first_y0 = [], None
    for i, a in enumerate(anchors):
        # 第一列、最後一列沒有鄰居：用跟鄰居一樣的半高，最多 28pt（續頁頂端常有上一頁那一列折過來的字）
        y0 = (anchors[i - 1][1] + a[1]) / 2 if i else a[1] - min((anchors[1][1] - a[1]) / 2 if len(anchors) > 1 else 28, 28)
        y1 = (a[1] + anchors[i + 1][1]) / 2 if i + 1 < len(anchors) else a[1] + min((a[1] - anchors[i - 1][1]) / 2 if i else 28, 28)
        y0, y1 = max(y0, top, *[y + 1 for y in walls if y < a[1] - 2]), min(y1, bottom, *[y - 1 for y in walls if y > a[1] + 2])
        if first_y0 is None: first_y0 = y0
        cells = defaultdict(list)
        for w in ws:
            if not (y0 <= w[1] < y1): continue
            cx = (w[0] + w[2]) / 2
            k = sum(1 for b in bounds if cx >= b)
            cells[keys[k]].append(w)
        if "code" in cells:   # 代號欄只放代號；分界偏右時名稱的字會掉進來，搬回名稱欄
            cells["name"] += [w for w in cells["code"] if not CODE_RE.match(w[4])]
            cells["code"] = [w for w in cells["code"] if CODE_RE.match(w[4])]
        row = {"page": page, "_y": a[1], "cur": a[4], "_cells": cells}
        for k, l in cells.items():
            if k not in ("cur", "name"): row[k] = join(l)
        rows.append(row)
    x0 = note_x([r["_cells"].get("name", []) for r in rows])
    for r in rows:
        l = r.pop("_cells").get("name", [])
        r["name"] = join([w for w in l if x0 is None or w[0] < x0])
        if x0 is not None and any(w[0] >= x0 for w in l): r["name_note"] = join([w for w in l if w[0] >= x0])
    # 續頁頂端、第一列上面的字：上一頁最後一列折過來的（名稱「…發展基」＋「金…」、地區「全球(投」＋「資海外)」）。呼叫的人決定要不要接
    if rows and first_y0 is not None:
        top_wall = max([y + 1 for y in walls if y < first_y0] + [top])
        cw = defaultdict(list)
        for w in ws:
            if top_wall <= w[1] < first_y0 and w[2] - w[0] <= 100:
                k = keys[sum(1 for b in bounds if (w[0] + w[2]) / 2 >= b)]
                if k == "name" and x0 is not None and w[0] >= x0: continue
                cw[k].append(w)
        rows[0]["_carry"] = {k: join(l) for k, l in cw.items() if k in CARRY and join(l)}
    return rows


CARRY = ("name", "region", "kind", "manager", "fee_mgmt", "fee_custody", "fee_trust", "fee_acct", "fee_buy", "fee_redeem")


def acct_key(name):
    """投資帳戶的比對鍵：帳戶名稱（去掉「法國巴黎人壽」）、委託誰、後綴（月撥現／轉投入／累積…）"""
    n = norm(fund_name(name, None)[0]).replace("法國巴黎人壽", "")
    m = re.match(r"(.*?)投資帳?戶?\(委託(.*?)運用操作\)-?(.*)$", n)
    return (m.group(1), m.group(2), m.group(3)) if m else (n,)
def norm(s): return re.sub(r"[\s＊*]", "", (s or "").replace("（", "(").replace("）", ")").replace("－", "-"))
def num(s):
    s = (s or "").replace(",", "").strip()
    return float(s) if NUM.match(s) else None
def clean(s): return re.sub(r"\s+", " ", s).strip() if s else None
def asof(s):
    m = re.search(r"日期截至\s*(\d{4})\s*[./／年-]\s*(\d{1,2})\s*[./／月-]\s*(\d{1,2})", s.replace(" ", "")) if s else None
    return f"{m.group(1)}-{int(m.group(2)):02d}-{int(m.group(3)):02d}" if m else None
def risk(s):
    m = re.search(r"RR\s*([1-5])", s or "")
    return int(m.group(1)) if m else None
def date_in(ws):
    """「日期截至 2026.02.28」：日期常是另一個字、高度差一點，找同一行右邊最近的日期"""
    for w in ws:
        if "日期截至" not in w[4]: continue
        d = asof(w[4][w[4].index("日期截至"):])
        if d: return d
        right = sorted([v for v in ws if abs(v[1] - w[1]) < 4 and v[0] >= w[2] - 1], key=lambda v: v[0])[:2]
        d = asof("日期截至" + "".join(v[4] for v in right))
        if d: return d
    return None
NOTE_RE = re.compile(r"\s*[(（][^()（）]*(?:配息來源|本金|撥回|投資等級|高風險|收益平準金)[^()（）]*[)）]\s*")   # 「(月配息)」是級別名稱，不是說明
def fund_name(s, code):
    """名稱：拿掉括號說明（配息來源可能為本金…）；代號折進名稱的（投資帳DMA124戶）拿出來"""
    s = (clean(s) or "").replace("＊", "").replace("*", "")
    m = None if code else re.search(r"\s*([A-Z]{2,4}\d{2,4})\s*", s)
    if m: code, s = m.group(1), s[:m.start()] + s[m.end():]
    s = NOTE_RE.sub("", s)
    s = re.sub(r"(?<=[\u4e00-\u9fff)）]) (?=[(（\u4e00-\u9fff])", "", s)
    return s.strip(), code
def manager(s):
    """管理機構：拿掉括號裡的地址（台北市…）"""
    s = clean(s)
    if not s: return None
    s = re.sub(r"\s*[(（](?:台北|臺北|新北|台中|臺中|高雄|桃園|新竹)[^)）]*[)）]?", "", s.replace(" ", "") if re.search(r"[\u4e00-\u9fff]", s) else s)
    s = s.strip()
    if s.count(")") > s.count("("): s = s.rstrip(")")
    return s or None
def pct(s):
    """費用格照抄（「0.10%」「不多於 0.7%」「無」）；空的回 None；拿掉註腳記號（(註二)）"""
    s = clean(re.sub(r"[(（]註[一二三四五六七八九十\d]+[)）]", "", s or ""))
    return s.replace(" ", "") if s else None


def parse_doc(pdf, first, last, db_pages):
    """一份說明書 → 標的清單"""
    pages = words_of(pdf, first, last)
    sec, sec_asof, tmpl = None, None, {}      # tmpl：上一頁同一節的表頭（續頁沒有表頭）
    funds, intro, risk_of, pending_codes, head = [], {}, {}, [], None
    for pg in sorted(pages):
        ws = [w for w in pages[pg] if not re.match(r"^第\d+頁", w[4])]
        foot = min([w[1] for w in pages[pg] if re.match(r"^第\d+頁|^第$", w[4])] or [1e9])
        ws = [w for w in ws if w[1] < foot - 1]
        heads = sorted([(w[1], section_of(w[4])) for w in ws if HEADING.match(w[4])])
        cuts = [(0, sec)] + heads
        for j, (y0, s) in enumerate(cuts):
            y1 = cuts[j + 1][0] if j + 1 < len(cuts) else foot
            if j > 0: sec, sec_asof, tmpl = s, None, {}
            if sec not in ("fund", "etf", "managed", "money"): continue
            part = [w for w in ws if y0 <= w[1] < y1]
            d = date_in(part)
            if d: sec_asof = d
            hdr = sorted([w for w in part if re.search(r"幣別$", w[4]) and w[2] - w[0] < 60], key=lambda w: w[1])
            spans = []
            if tmpl and (not hdr or hdr[0][1] - y0 > 40): spans.append((tmpl["labels"], y0, hdr[0][1] - 34 if hdr else y1, j == 0))
            for k, h in enumerate(hdr):
                labels, hb = header_of(part, h[1])
                spans.append((labels, hb + 1, (hdr[k + 1][1] - 34) if k + 1 < len(hdr) else y1, False))
            events = []   # 依 y 排：介紹的小標、介紹表的列、RR 字（投資帳戶的風險等級在它的介紹表下面那張表，對到上一張介紹表的代號）
            if sec == "managed":
                for y, t in lines_of(part):
                    m = ACCT_HEAD.match(t.replace(" ", ""))
                    closed = re.search(r"本標的於.*?不提供新契約連結", t.replace(" ", ""))
                    if m: events.append((y, "head", (m.group(1), closed.group(0) if closed else None, [])))
                    elif "NAV" in t and re.search(r"每單位資產提減\(撥回\)(?:金額|年率)", t): events.append((y, "tier", re.sub(r"\s+", "", t)))
            for labels, top, bottom, cont in spans:
                keys = {k for k, _ in labels}
                if "cur" not in keys or "name" not in keys: continue
                tmpl = {"labels": labels}
                kind = "intro" if "code" in keys else sec
                for r in parse_table(part, labels, top, bottom, pg):
                    carry = r.pop("_carry", None)
                    if cont and carry and kind != "intro" and funds and funds[-1]["page"] == pg - 1 and funds[-1]["_type"] == sec:
                        prev = funds[-1]   # 續頁（沒有表頭）頂端：接到上一頁最後一列
                        for k, v in carry.items():
                            o = prev.get(k) or ""
                            prev[k] = o + (" " if o and re.match(r"[A-Za-z0-9&(]", v) and re.match(r"[A-Za-z0-9.,)%]", o[-1]) else "") + v
                    if not r.get("name"): continue
                    r["_as_of"] = sec_asof
                    if kind == "intro":
                        r["name"], r["code"] = fund_name(r["name"], clean(r.get("code")))
                        events.append((r["_y"], "intro", r))
                    else:
                        r["_type"] = sec; funds.append(r)
            if sec == "managed":
                events += [(w[1], "rr", int(w[4][2])) for w in part if re.match(r"^RR[1-5]$", w[4])]
                for _, k, v in sorted(events, key=lambda e: e[0]):
                    if k == "head": head = v
                    elif k == "tier":
                        if head: head[2].append(v)
                    elif k == "intro":   # 名稱：介紹表的格子常折亂，用小標的帳戶名稱＋這一列的後綴（月撥現、轉投入、累積…）
                        if head:
                            suf = re.search(r"-(月撥現|雙週撥現|季撥現|月撥回|撥現|轉投入|累積)", norm(v["name"]))
                            v["name"] = head[0] + (f"-{suf.group(1)}" if suf else "")
                            if head[1]: v["note"] = head[1]
                            v["_tiers"] = head[2]   # 同一個小標底下的撥回分級（這張說明書把分級寫在各帳戶的介紹裡）
                        intro[v.get("code") or norm(v["name"])] = v
                        if v.get("code"): pending_codes.append(v["code"])
                    elif pending_codes:
                        for c in pending_codes: risk_of[c] = v
                        pending_codes = []
    # 投資帳戶：介紹表（有代號）是清單；總表的績效、委託報酬、地區用名稱對上去。總表對不到介紹表的列不收（法巴每個投資帳戶都有介紹表）
    out = [r for r in funds if r["_type"] != "managed"]
    summary = [r for r in funds if r["_type"] == "managed"]
    if not intro: out += summary
    else:
        by = {}
        for r in summary: by.setdefault(acct_key(r["name"]), r)
        for x in intro.values():
            m = by.get(acct_key(x["name"]))
            r = dict(m or {}, **{k: v for k, v in x.items() if v and k not in ("page", "_y")}, _type="managed")
            r["name"] = m["name"] if m else x["name"]
            r["page"], r["page_fees"] = (m or x)["page"], x["page"]
            out.append(r)
    payout = payout_rules(db_pages)
    fs = [f for f in (to_fund(r, risk_of, payout) for r in out) if f["name"]]
    fix_regions(fs)
    return fs


SUFFIX = "(投資海外)"
def fix_regions(fs):
    """投資區域：旁邊的說明小欄（配息來源可能為本金…）擠進來的、或「(投資海外)」折行沒接到的，用同一份說明書乾淨的區域修；修不了的不填（不猜）"""
    ok = {f["region"] for f in fs if f["region"] and not re.search(r"本金|配息|撥回|投資等級", f["region"]) and f["region"].count("(") == f["region"].count(")")}
    for f in fs:
        r = f["region"]
        if not r or r in ok: continue
        if re.search(r"本金|配息|撥回|投資等級", r):
            hit = sorted((x for x in ok if x in r), key=len)
            f["region"] = hit[-1] if hit else None
        else:
            cut = next((i for i in range(1, len(SUFFIX)) if r.endswith(SUFFIX[:i])), None)   # 「全球(投」：只補「(投資海外)」這幾個字
            if cut and r[:-cut] + SUFFIX in ok: f["region"] = r[:-cut] + SUFFIX


def payout_rules(db_pages):
    """（註三）提減(撥回)投資資產機制：代號 → 原文（每月基準日之 NAV… 一行一級）"""
    text = "\n".join(t for _, t in sorted(db_pages.items()))
    out = {}
    for m in re.finditer(r"代號\s*([A-Z]{2,4}\d{2,4}(?:\s*[、,]\s*[A-Z]{2,4}\d{2,4})*)\s*\n(.*?)(?=\n\s*代號\s*[A-Z]{2,4}\d|\(註[四五六]\)|（註[四五六]）|$)", text, re.S):
        tiers = [re.sub(r"\s+", "", l) for l in m.group(2).split("\n") if "NAV" in l and re.search(r"每單位資產提減\(撥回\)(?:金額|年率)", l)]
        freq = "月" if re.search(r"每月", m.group(2)) else None
        for code in re.findall(r"[A-Z]{2,4}\d{2,4}", m.group(1)):
            if code not in out: out[code] = {"tiers": tiers, "freq": freq}
    return out


def to_fund(r, risk_of, payout):
    t = r["_type"]
    name, code = fund_name(r["name"], clean(r.get("code")))
    f = {
        "name": name,
        "type": t,
        "code": code,
        "manager": manager(r.get("manager")),
        "region": clean(r.get("region")),
        "cur": CUR_CODE.get(clean(r.get("cur")), clean(r.get("cur"))),
        "risk": risk(r.get("risk")) or (risk_of.get(code) if code else None),
        "kind": clean(r.get("kind")) if t != "money" else None,
        "fees": {"mgmt": pct(r.get("fee_mgmt")), "trust": pct(r.get("fee_trust")), "custody": pct(r.get("fee_custody")), "acct": pct(r.get("fee_acct")),
                 "buy": pct(r.get("fee_buy")), "redeem": pct(r.get("fee_redeem")), "total": None},
        "ret": {"y1": num(r.get("y1")), "y2": num(r.get("y2")), "y3": num(r.get("y3")), "sd": num(r.get("sd"))},
        "stop_profit": None,     # 法巴的說明書沒有任何標的寫停利機制
        "payout": None,
        "rebate_text": None,
        "note": clean(r.get("note")) if r.get("note") and clean(r.get("note")) != "無" else None,
        "page": r["page"],
        "page_fees": r.get("page_fees"),
        "as_of": r.get("_as_of"),
    }
    if t == "etf": f.update({"index": clean(r.get("index")), "exchange": clean(r.get("exchange"))})
    if t == "money": f["content"] = clean(r.get("kind"))
    if t == "managed":
        has = clean(r.get("payout"))
        p = (payout.get(code) if code else None) or ({"tiers": r["_tiers"], "freq": "雙週" if "雙週" in name else "月" if any("每月" in t for t in r["_tiers"]) else None} if r.get("_tiers") else None)
        if has == "無": f["payout"] = {"has": False}
        elif p and p["tiers"]: f["payout"] = {"has": True, "rate_text": p["tiers"][-1], "tiers": p["tiers"], "freq": p["freq"]}
        elif has == "有": f["payout"] = {"has": True, "rate_text": None, "tiers": [], "freq": None}
    return f


# ---------- 通路報酬 ----------
INST = r"[一-鿿A-Za-z()（）]{2,14}?(?:投信|投顧|證券投資信託股份有限公司|證券投資顧問股份有限公司|資產管理股份有限公司)"
REBATE_LINE = re.compile(rf"({INST})\s+(不多於\s*[\d.]+\s*%|[\d.]+\s*%(?:\s*[~～至-]\s*[\d.]+\s*%)?|無)(?:\s+(\S+))?(?:\s+(\S+))?")


def rebates(db_pages):
    """通路報酬揭露：[{inst, share, sponsor, other, page}]（照抄原文）"""
    out = []
    for pg, t in sorted(db_pages.items()):
        if "通路報酬" not in t and not out: continue
        if out and "通路報酬" not in t and pg > out[-1]["page"] + 1: break
        for line in t.split("\n"):
            for m in REBATE_LINE.finditer(line):
                inst = re.sub(r"\s+", "", m.group(1))
                if any(x["inst"] == inst for x in out): continue
                out.append({"inst": inst, "share": re.sub(r"\s+", " ", m.group(2)), "sponsor": m.group(3), "other": m.group(4), "page": pg})
    return out


# 投資機構簡稱 → 標的名稱或管理機構裡會出現的字（只用說明書上看得到的品牌名，對不到就不填）
BRAND = {"中信": ["中國信託", "中信"], "富盛": ["高盛", "富盛"], "法巴": ["法國巴黎", "法巴", "BNP"], "貝萊德": ["貝萊德", "iShares", "BlackRock", "安碩"],
         "摩根": ["摩根", "JPMorgan", "JPM"], "合庫": ["合作金庫", "合庫"], "PGIM": ["保德信", "PGIM"], "瑞銀": ["瑞銀", "UBS"], "柏瑞": ["柏瑞", "PineBridge"],
         "富蘭克林": ["富蘭克林", "Franklin"], "鋒裕匯理": ["鋒裕", "Amundi"], "路博邁": ["路博邁", "Neuberger"], "聯博": ["聯博", "AllianceBernstein", "ALLIANCEBERNSTEIN"]}


def rebate_for(f, table):
    if f["type"] == "money": return None   # 貨幣帳戶是保險公司自己的帳戶，沒有通路報酬
    hay = re.sub(r"法商法國巴黎人壽保險股份有限公司台灣分公司|法國巴黎人壽", "", f"{f['name']} {f.get('manager') or ''}")   # 保險公司自己的名字不算投資機構（不然「法巴」會對到每個投資帳戶）
    hits = []
    for r in table:
        short = re.sub(r"(證券投資信託股份有限公司|證券投資顧問股份有限公司|資產管理股份有限公司|投信|投顧)$", "", r["inst"])
        if any(k in hay for k in BRAND.get(short, [short])): hits.append(r)
    names = {h["inst"] for h in hits}
    if len(names) != 1: return None
    h = hits[0]
    return f"通路服務費分成{h['share'].replace('不多於 ', '不多於').replace('不多於', '不多於 ')}"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", help="只做這些商品編號，逗號分隔")
    ap.add_argument("--co", help="只做這家公司（預設 " + ",".join(COMPANIES) + "）")
    ap.add_argument("--check", action="store_true", help="只印結果，不寫檔")
    a = ap.parse_args()
    con = sqlite3.connect(DB)
    cos = a.co.split(",") if a.co else COMPANIES
    rows = con.execute(f"select pd.product_id, pd.co, d.sha256, d.local_path, d.pages from product_docs pd join docs d on d.sha256 = pd.sha256 "
                       f"where pd.status = 'ok' and pd.co in ({','.join('?' * len(cos))}) order by pd.product_id", cos).fetchall()
    if a.only: rows = [r for r in rows if r[0] in set(a.only.split(","))]
    out = json.loads(OUT.read_text()) if OUT.exists() and a.only else {}
    out["_meta"] = {"built_at": date.today().isoformat(), "from": "data/prospectus/prospectus.db＋說明書 PDF（pdftotext -bbox）", "companies": cos}
    cache, report = {}, Counter()
    pool = dict(out.get("_funds") or {})
    for pid, co, sha, path, npages in rows:
        if sha not in cache:
            db_pages = dict(con.execute("select page, text from pages where sha256 = ?", (sha,)).fetchall())
            first = min([p for p, t in db_pages.items() if "投資標的揭露" in t and "【" in t] or [0])
            if co != "cardif":   # 其他家的版面各自一個模組：parse(pdf, db_pages, npages) → {funds, rebates}
                try:
                    mod = importlib.import_module(f"fund_links_{co}")
                    data = mod.parse(ROOT / path, db_pages, npages) if path and (ROOT / path).exists() else None
                    cache[sha] = (data, None if data and data["funds"] else "本機沒有 PDF" if not data else "表格抽不到")
                except subprocess.CalledProcessError:
                    cache[sha] = (None, "pdftotext 失敗")
            elif not first or not path or not (ROOT / path).exists():
                cache[sha] = (None, "沒有【投資標的揭露】" if not first else "本機沒有 PDF")
            else:
                try:
                    fs = parse_doc(ROOT / path, first, npages, db_pages)
                    rb = rebates(db_pages)
                    for f in fs: f["rebate_text"] = rebate_for(f, rb)
                    cache[sha] = ({"funds": fs, "rebates": rb}, None if fs else "表格抽不到")
                except subprocess.CalledProcessError as e:
                    cache[sha] = (None, "pdftotext 失敗")
        data, why = cache[sha]
        if not data or not data["funds"]:
            out.pop(pid, None); report[why] += 1
            print(f"{pid} {co}：{why}", file=sys.stderr); continue
        fs = data["funds"]
        dates = [f["as_of"] for f in fs if f["as_of"]]
        refs = []
        for f in fs:   # 同一檔標的常出現在很多張保單（同一份批註條款）：每檔只存一次，保單裡放 [標的鍵, 頁碼(, 費用表頁碼)]
            body = {k: v for k, v in f.items() if k not in ("page", "page_fees")}
            key = "F" + hashlib.sha1(json.dumps(body, ensure_ascii=False, sort_keys=True).encode()).hexdigest()[:10]
            if any(r[0] == key for r in refs): continue   # 同一張保單裡每一欄都一樣的列（說明書在經理人介紹表又印一次）：只算一檔
            pool[key] = body
            refs.append([key, f["page"]] + ([f["page_fees"]] if f.get("page_fees") and f["page_fees"] != f["page"] else []))
        out[pid] = {"as_of": max(dates) if dates else None, "rebates": data["rebates"], "funds": refs}
        report["ok"] += 1
        c = Counter(f["type"] for f in fs)
        print(f"{pid} {co}：共同基金 {c['fund']}、ETF {c['etf']}、全委帳戶 {c['managed']}、貨幣帳戶 {c['money']}；通路報酬 {len(data['rebates'])} 家")
    print(dict(report), file=sys.stderr)
    if not a.check:
        pids = sorted(k for k in out if k.startswith("P"))
        used = {r[0] for pid in pids for r in out[pid]["funds"]}
        doc = {"_meta": out["_meta"], **{k: out[k] for k in pids}, "_funds": {k: pool[k] for k in sorted(used)}}
        OUT.write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")) + "\n")
        print(f"寫入 {OUT.relative_to(ROOT)}（{len(pids)} 張保單、{len(used)} 檔標的）", file=sys.stderr)


if __name__ == "__main__":
    main()
