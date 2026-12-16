#!/usr/bin/env python3
"""產生「檔案」頁的模擬內部檔案（全部是模擬資料，不代表法巴或任何銀行的真實數據）。

在專案根目錄執行：python3 mock_data/build_library.py
輸出：assets/library/ 裡的 xlsx、docx、csv，以及前端用的清單與預覽 js/library-data.js。
只用標準函式庫，固定 seed，重跑結果一致。銷量與客群數字由 bank_sales.csv、customer_segments.csv 計算，所以和 demo 異常（見 README）一致。
"""
import csv
import io
import json
import random
import re
import zipfile
from collections import defaultdict
from pathlib import Path
from xml.sax.saxutils import escape

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "mock_data"
OUT = ROOT / "assets" / "library"
NOTE = "模擬資料，僅供系統展示，不代表公司或任何銀行的實際數據。"
STAMP = (2026, 10, 20, 9, 0, 0)  # 固定 zip 內的時間，重跑時檔案不變
LINES = {"investment": "投資型", "participating": "分紅", "mortgage_term": "房貸壽險", "usd_interest": "美元利變", "annuity": "年金", "health": "健康險"}

# 「檔案」頁的資料夾（名稱在 js/library.js）
FOLDER_OF = {"bank_sales": "sales", "commission": "sales", "customers": "customers", "campaigns": "customers", "complaints": "customers",
             "products": "product", "proposal": "product", "pricing": "actuarial", "funds": "actuarial", "targets": "admin", "minutes": "admin", "compliance": "admin"}

random.seed(20261102)


def read_csv(name):
    with open(SRC / name, encoding="utf-8") as f:
        return list(csv.DictReader(f))


BANKS = read_csv("banks.csv")
SALES = read_csv("bank_sales.csv")
SEGMENTS = read_csv("customer_segments.csv")
PRODUCTS = read_csv("self_products.csv")
BANK_NAME = {b["id"]: b["name"] for b in BANKS}
MONTHS = sorted({r["month"] for r in SALES})
Q3 = ["2026-07", "2026-08", "2026-09"]
Y2026 = [m for m in MONTHS if m.startswith("2026")]


# ---------- 檔案格式 ----------
def zip_bytes(parts):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for name, data in parts:
            info = zipfile.ZipInfo(name, STAMP)
            info.compress_type = zipfile.ZIP_DEFLATED
            z.writestr(info, data)
    return buf.getvalue()


def col_name(i):
    s = ""
    i += 1
    while i:
        i, r = divmod(i - 1, 26)
        s = chr(65 + r) + s
    return s


def width(v):
    return sum(2 if ord(c) > 127 else 1 for c in str(v))


def sheet_xml(rows):
    """第 1 列是模擬資料說明、第 3 列是標題（粗體），之後是資料"""
    full = [[NOTE], []] + rows
    cols = max(len(r) for r in rows)
    widths = [min(40, max(10, max((width(r[i]) for r in rows if i < len(r)), default=10) + 2)) for i in range(cols)]
    out = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols>']
    out += [f'<col min="{i + 1}" max="{i + 1}" width="{w}" customWidth="1"/>' for i, w in enumerate(widths)]
    out.append("</cols><sheetData>")
    for ri, row in enumerate(full, 1):
        out.append(f'<row r="{ri}">')
        style = ' s="1"' if ri == 3 else ""
        for ci, v in enumerate(row):
            ref = f"{col_name(ci)}{ri}"
            if isinstance(v, (int, float)):
                out.append(f'<c r="{ref}"{style}><v>{v}</v></c>')
            else:
                out.append(f'<c r="{ref}"{style} t="inlineStr"><is><t xml:space="preserve">{escape(str(v))}</t></is></c>')
        out.append("</row>")
    out.append("</sheetData></worksheet>")
    return "".join(out)


def xlsx(sheets):
    n = len(sheets)
    ct = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
    ct += "".join(f'<Override PartName="/xl/worksheets/sheet{i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' for i in range(n)) + "</Types>"
    rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'
    wb = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'
    wb += "".join(f'<sheet name="{escape(s["name"])}" sheetId="{i + 1}" r:id="rId{i + 1}"/>' for i, s in enumerate(sheets)) + "</sheets></workbook>"
    wbr = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    wbr += "".join(f'<Relationship Id="rId{i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet{i + 1}.xml"/>' for i in range(n))
    wbr += f'<Relationship Id="rId{n + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'
    styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs></styleSheet>'
    parts = [("[Content_Types].xml", ct), ("_rels/.rels", rels), ("xl/workbook.xml", wb), ("xl/_rels/workbook.xml.rels", wbr), ("xl/styles.xml", styles)]
    parts += [(f"xl/worksheets/sheet{i + 1}.xml", sheet_xml(s["rows"])) for i, s in enumerate(sheets)]
    return zip_bytes(parts)


def docx(blocks):
    def para(text, bold=False, size=None):
        props = ("<w:b/>" if bold else "") + (f'<w:sz w:val="{size}"/>' if size else "")
        return f'<w:p><w:r><w:rPr>{props}</w:rPr><w:t xml:space="preserve">{escape(text)}</w:t></w:r></w:p>'

    def table(rows):
        cols = max(len(r) for r in rows)
        grid = "".join('<w:gridCol w:w="2400"/>' for _ in range(cols))
        border = "".join(f'<w:{e} w:val="single" w:sz="4" w:space="0" w:color="999999"/>' for e in ("top", "left", "bottom", "right", "insideH", "insideV"))
        body = "".join("<w:tr>" + "".join(f'<w:tc><w:tcPr><w:tcW w:w="2400" w:type="dxa"/></w:tcPr>{para(str(c), bold=i == 0)}</w:tc>' for c in r) + "</w:tr>" for i, r in enumerate(rows))
        return f'<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/><w:tblBorders>{border}</w:tblBorders></w:tblPr><w:tblGrid>{grid}</w:tblGrid>{body}</w:tbl>{para("")}'

    body = [para(NOTE, size=18)]
    for kind, v in blocks:
        if kind == "title":
            body.append(para(v, bold=True, size=36))
        elif kind == "h":
            body.append(para(v, bold=True, size=26))
        elif kind == "li":
            body.append(para("・" + v))
        elif kind == "table":
            body.append(table(v))
        else:
            body.append(para(v))
    doc = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' + "".join(body) + "</w:body></w:document>"
    ct = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'
    rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'
    return zip_bytes([("[Content_Types].xml", ct), ("_rels/.rels", rels), ("word/document.xml", doc)])


def doc_md(blocks):
    """同一份內容給網頁預覽（R.md）"""
    out = []
    for kind, v in blocks:
        if kind == "title":
            out.append("# " + v)
        elif kind == "h":
            out.append("## " + v)
        elif kind == "li":
            out.append("- " + v)
        elif kind == "table":
            out.append("| " + " | ".join(map(str, v[0])) + " |")
            out.append("|" + "---|" * len(v[0]))
            out += ["| " + " | ".join(map(str, r)) + " |" for r in v[1:]]
            out.append("")
        else:
            out.append(v)
            out.append("")
    return "\n".join(out)


# ---------- 由銷量資料計算 ----------
def sales_pivot(value):
    """回傳 月份 × 銀行 的表；value(該銀行該月的資料列) 算出數字"""
    idx = defaultdict(list)
    for r in SALES:
        idx[(r["month"], r["bank_id"])].append(r)
    rows = [["月份"] + [b["name"] for b in BANKS]]
    for m in MONTHS:
        rows.append([m] + [value(idx[(m, b["id"])]) for b in BANKS])
    return rows


def premium_m(rows):
    return round(sum(int(r["premium_twd"]) for r in rows) / 1e6, 1)


def inv_share(rows):
    total = sum(int(r["premium_twd"]) for r in rows)
    inv = sum(int(r["premium_twd"]) for r in rows if r["line"] == "investment")
    return round(inv / total * 100, 1) if total else 0


def policies(line):
    return lambda rows: sum(int(r["policies"]) for r in rows if r["line"] == line)


def age_share_investment():
    idx = defaultdict(lambda: defaultdict(int))
    for r in SEGMENTS:
        if r["line"] == "investment":
            idx[r["month"]][r["age_band"]] += int(r["policies"])
    ages = ["20-29", "30-39", "40-49", "50-59", "60+"]
    rows = [["月份"] + [a + "(%)" for a in ages]]
    for m in MONTHS:
        total = sum(idx[m].values()) or 1
        rows.append([m] + [round(idx[m][a] / total * 100, 1) for a in ages])
    return rows


def age_by_line_q3():
    idx = defaultdict(lambda: defaultdict(int))
    for r in SEGMENTS:
        if r["month"] in Q3:
            idx[r["line"]][r["age_band"]] += int(r["policies"])
    ages = ["20-29", "30-39", "40-49", "50-59", "60+"]
    rows = [["險種"] + [a + "(%)" for a in ages] + ["件數"]]
    for line, name in LINES.items():
        total = sum(idx[line].values())
        if total:
            rows.append([name] + [round(idx[line][a] / total * 100, 1) for a in ages] + [total])
    return rows


def avg_premium_q3():
    idx = defaultdict(lambda: [0, 0])
    for r in SALES:
        if r["month"] in Q3:
            idx[(r["bank_id"], r["line"])][0] += int(r["premium_twd"])
            idx[(r["bank_id"], r["line"])][1] += int(r["policies"])
    rows = [["銀行"] + list(LINES.values())]
    for b in BANKS:
        row = [b["name"]]
        for line in LINES:
            p, n = idx[(b["id"], line)]
            row.append(round(p / n / 10000, 1) if n else "—")
        rows.append(row)
    return rows


def targets():
    actual = defaultdict(int)
    for r in SALES:
        if r["month"] in Y2026:
            actual[r["line"]] += int(r["premium_twd"])
    rate = {"investment": 1.28, "participating": 1.42, "mortgage_term": 1.31, "usd_interest": 1.36, "annuity": 1.20, "health": 1.75}
    rows = [["險種", "2026 全年目標(百萬元)", "1–9 月實績(百萬元)", "達成率(%)"]]
    for line, name in LINES.items():
        a = actual[line] / 1e6
        t = max(5, round(a * rate[line]))  # 健康險 9 月才上市，目標不用實績推算
        rows.append([name, t, round(a, 1), round(a / t * 100, 1)])
    return rows


def complaints_csv():
    reasons = {"解約": ["資金需求", "投資績效不如預期", "保費負擔", "轉買其他商品"], "客訴": ["銷售說明不清楚", "撥回金額疑問", "匯率損失", "理賠速度"]}
    rows = [["案件編號", "日期", "銀行", "商品", "類型", "原因", "處理狀態", "is_mock"]]
    products = [p["name"] for p in PRODUCTS]
    dates = []
    for m, days in (("2026-07", 31), ("2026-08", 31), ("2026-09", 30)):
        dates += [f"{m}-{random.randint(1, days):02d}" for _ in range(20)]
    for i, d in enumerate(sorted(dates), 1):
        kind = random.choice(["解約", "解約", "客訴"])
        rows.append([f"C{i:04d}", d, random.choice(BANKS)["name"], random.choice(products), kind, random.choice(reasons[kind]), random.choice(["已結案", "已結案", "處理中"]), "true"])
    return rows


# ---------- 檔案內容 ----------
def spreadsheet_files():
    return [
        dict(id="bank_sales", name="銀行通路月銷量彙總_2025-2026.xlsx", dept="通路", updated="2026-10-08", roles=["channel", "pm", "exec"],
             desc="8 家合作銀行每月保費、投資型占比，以及分紅與房貸壽險件數。",
             keywords=["銷量", "保費", "業績", "銀行", "通路", "占比", "件數", "華南", "合作金庫", "合庫", "永豐", "彰化", "兆豐", "遠東", "星展", "渣打", "下滑", "上架"],
             sheets=[dict(name="月度保費(百萬元)", rows=sales_pivot(premium_m)), dict(name="投資型保費占比(%)", rows=sales_pivot(inv_share)),
                     dict(name="分紅件數", rows=sales_pivot(policies("participating"))), dict(name="房貸壽險件數", rows=sales_pivot(policies("mortgage_term")))]),
        dict(id="customers", name="客群輪廓分析_2025-2026.xlsx", dept="行銷", updated="2026-10-10", roles=["marketing", "channel", "pm"],
             desc="投資型買家年齡占比走勢、各險種年齡分布、各銀行平均保費。",
             keywords=["客群", "客戶", "年齡", "輪廓", "高資產", "退休", "買家", "目標客", "平均保費"],
             sheets=[dict(name="投資型買家年齡占比", rows=age_share_investment()), dict(name="各險種年齡分布_2026Q3", rows=age_by_line_q3()), dict(name="平均保費_2026Q3(萬元)", rows=avg_premium_q3())]),
        dict(id="products", name="自家商品清單與上市時程.xlsx", dept="商品", updated="2026-09-30", roles=["pm", "channel", "marketing"],
             desc="自家商品的險種、幣別、上市月份、目標客群與負責窗口。",
             keywords=["商品", "自家", "上市", "新品", "分紅", "投資型", "房貸壽險", "利變", "年金", "健康", "規格"],
             sheets=[dict(name="商品清單", rows=[["商品", "險種", "幣別", "上市月份", "目標客群", "主要通路", "負責窗口"]] + [[p["name"], LINES[p["line"]], p["currency"], p["launch_month"], c, "銀行保險", o] for p, c, o in zip(PRODUCTS,
                 ["退休規劃族", "高資產客戶", "穩健累積族", "穩健累積族", "房貸戶", "美元資產族", "退休規劃族", "房貸戶"], ["商品一組", "商品一組", "商品二組", "商品二組", "商品三組", "商品二組", "商品二組", "商品三組"])])]),
        dict(id="pricing", name="精算定價假設_美元利變與分紅_2026Q3.xlsx", dept="精算", updated="2026-10-05", roles=["actuary", "pm"],
             desc="各商品定價假設，以及宣告利率變動對利差與新契約價值的敏感度。",
             keywords=["定價", "精算", "假設", "利率", "宣告利率", "利差", "敏感度", "美元利變", "分紅", "實現率", "新契約價值", "費用率"],
             sheets=[dict(name="定價假設", rows=[["商品", "預定利率(%)", "投資報酬假設(%)", "費用率(%)", "脫退率_第1年(%)", "目標利潤率(%)"],
                                                 ["美元利變終身壽險A（模擬）", 2.25, 4.60, 6.5, 4.0, 5.5], ["美元分紅終身壽險A（模擬）", 2.00, 4.40, 7.0, 3.5, 6.0],
                                                 ["美元分紅終身壽險B（模擬，2026H2新品）", 2.00, 4.55, 6.8, 3.5, 6.2], ["美元利變年金A（模擬）", 1.75, 4.30, 4.5, 5.0, 3.8], ["房貸壽險A（模擬）", 1.50, 2.20, 12.0, 6.0, 9.0]]),
                     dict(name="宣告利率敏感度", rows=[["宣告利率變動(bp)", "美元利變_利差(bp)", "美元利變_新契約價值指數", "年金_利差(bp)", "年金_新契約價值指數"]] + [[bp, 235 - bp, round(100 - bp * 0.32, 1), 255 - bp, round(100 - bp * 0.24, 1)] for bp in (-50, -25, 0, 25, 50)])]),
        dict(id="commission", name="銀行通路佣金與合作條件_2026.xlsx", dept="通路", updated="2026-08-20", roles=["channel", "pm", "exec"],
             desc="各銀行分險種佣金率、合約到期日與主推商品上架席次。",
             keywords=["佣金", "手續費", "合約", "合作條件", "銀行", "通路", "上架", "席次", "理專", "獎勵", "競賽"],
             sheets=[dict(name="佣金率(%)", rows=[["銀行"] + list(LINES.values())] + [[b["name"]] + [round(base + i * 0.1, 1) for base in (4.5, 6.0, 15.0, 6.5, 2.5, 18.0)] for i, b in enumerate(BANKS)]),
                     dict(name="合作條件", rows=[["銀行", "合約到期日", "主推上架席次", "季度獎勵門檻(百萬元)", "窗口單位"]] + [[b["name"], f"2027-{(i % 12) + 1:02d}-30", 2 + i % 3, 80 + i * 20, "銀行保險部"] for i, b in enumerate(BANKS)])]),
        dict(id="funds", name="投資標的績效與撥回率_2026Q3.xlsx", dept="投資", updated="2026-10-12", roles=["investment", "pm", "actuary"],
             desc="投資型商品連結標的的報酬、撥回率、費用率與風險等級。",
             keywords=["投資標的", "基金", "績效", "報酬", "撥回", "提解", "風險", "連結標的", "投資型", "ETF", "全委"],
             sheets=[dict(name="標的績效", rows=[["標的（模擬）", "類型", "今年以來(%)", "近一年(%)", "年化撥回率(%)", "費用率(%)", "風險等級"]] + [[n, ty, y, o, d, f, r] for n, ty, y, o, d, f, r in [
                 ("全球股票基金甲", "股票型", 9.4, 14.2, 0, 1.5, "RR4"), ("全球平衡基金乙", "平衡型", 5.8, 8.1, 4.5, 1.3, "RR3"), ("美元投資級債基金丙", "債券型", 3.2, 5.6, 5.0, 0.9, "RR2"),
                 ("高收益債基金丁", "債券型", 4.9, 8.8, 7.0, 1.2, "RR3"), ("亞洲科技基金戊", "股票型", 15.3, 21.7, 0, 1.7, "RR5"), ("目標到期債基金己", "債券型", 2.7, 4.9, 4.0, 0.7, "RR2"),
                 ("多重資產收益基金庚", "多重資產", 4.4, 7.0, 6.0, 1.4, "RR3"), ("全委代操帳戶辛", "全委", 6.1, 9.3, 5.5, 1.6, "RR3")]])]),
        dict(id="campaigns", name="行銷活動成效追蹤_2026.xlsx", dept="行銷", updated="2026-10-01", roles=["marketing", "channel"],
             desc="今年各行銷活動的預算、名單數、成交件數與每件成本。",
             keywords=["行銷活動", "行銷文宣", "活動", "廣告", "成效", "預算", "名單", "話術", "說明會", "DM", "轉換"],
             sheets=[dict(name="活動成效", rows=[["活動", "期間", "通路", "預算(萬元)", "名單數", "成交件數", "每件成本(元)"]] + [[n, p, c, b, l, s, round(b * 10000 / s)] for n, p, c, b, l, s in [
                 ("開門紅美元利變專案", "2026-01～02", "銀行保險", 320, 4200, 610), ("退休規劃講座", "2026-03～04", "銀行保險", 120, 1500, 145), ("高資產投資型上市", "2026-05～06", "私人銀行", 260, 680, 96),
                 ("年中衝刺理專競賽", "2026-06", "銀行保險", 180, 2600, 390), ("房貸族保障專案", "2026-07～08", "房貸通路", 90, 3100, 420), ("分紅新品上市", "2026-08～09", "銀行保險", 240, 2300, 305)]])]),
        dict(id="targets", name="2026年度經營目標與預算.xlsx", dept="管理", updated="2026-10-15", roles=["exec", "pm"],
             desc="各險種全年保費目標與 1–9 月達成率，以及各部門預算使用狀況。",
             keywords=["目標", "預算", "達成率", "經營", "KPI", "年度", "實績", "週報", "月報", "報告"],
             sheets=[dict(name="險種目標與達成", rows=targets()), dict(name="部門預算(萬元)", rows=[["部門", "全年預算", "1–9 月使用", "使用率(%)"]] + [[n, b, u, round(u / b * 100, 1)] for n, b, u in [("商品", 800, 590), ("精算", 450, 310), ("通路", 1500, 1180), ("行銷", 1200, 950), ("投資", 600, 410)]])]),
    ]


def document_files():
    return [
        dict(id="minutes", name="競品對策會議紀錄_2026-10.docx", dept="商品", updated="2026-10-15", roles=["pm", "actuary", "channel", "marketing", "exec"],
             desc="討論華南投資型占比下滑、合庫房貸壽險件數下降的會議決議與待辦。",
             keywords=["會議", "紀錄", "競品", "對策", "決議", "華南", "合庫", "合作金庫", "房貸壽險", "下滑", "分紅"],
             blocks=[("title", "競品對策會議紀錄"), ("p", "日期：2026-10-15　與會：商品、精算、通路、行銷、主管"),
                     ("h", "一、觀察"),
                     ("li", "華南銀行投資型保費占比從 6 月的 47.3% 降到 9 月的 27.7%，同期競品分紅新品上架。"),
                     ("li", "合作金庫房貸壽險件數 9 月月減 34%（160 件 → 106 件），疑似競品費率較低。"),
                     ("li", "永豐銀行分紅新品表現突出，7 月 22 件到 9 月 109 件。"),
                     ("h", "二、決議"),
                     ("li", "精算評估房貸壽險費率調整空間，兩週內提出試算。"),
                     ("li", "通路向華南了解上架與理專動向，整理競品話術。"),
                     ("li", "行銷評估把永豐的分紅銷售做法複製到其他銀行。"),
                     ("h", "三、待辦"),
                     ("table", [["項目", "負責部門", "期限"], ["房貸壽險費率試算", "精算", "2026-10-29"], ["華南通路訪談", "通路", "2026-10-24"], ["永豐做法整理", "行銷", "2026-10-31"]])]),
        dict(id="proposal", name="投資型新商品提案書範本.docx", dept="商品", updated="2026-06-18", roles=["pm", "actuary", "investment"],
             desc="新商品提案的固定章節：市場機會、商品設計、費用、通路與風險。",
             keywords=["提案", "範本", "新商品", "開發", "投資型", "商品設計", "企劃", "簡報", "費用結構"],
             blocks=[("title", "投資型新商品提案書（範本）"), ("p", "提案部門：　　　　提案日期：　　　　預計上市：　　　　"),
                     ("h", "一、市場機會"), ("p", "目標客群、市場規模、主要競品與缺口。請附資料來源。"),
                     ("h", "二、商品設計"), ("li", "幣別、繳費方式、最低保費與投保年齡"), ("li", "給付設計：身故、提解／撥回、加值給付"), ("li", "連結標的組合與風險等級"),
                     ("h", "三、費用結構"), ("table", [["費用項目", "本提案", "主要競品"], ["前置費用", "", ""], ["保單管理費", "", ""], ["解約費用", "", ""]]),
                     ("h", "四、通路與銷售"), ("p", "主推銀行、預估件數、佣金與教育訓練安排。"),
                     ("h", "五、風險與法遵"), ("p", "主要風險、對應措施，並附法遵檢核清單。")]),
        dict(id="compliance", name="法遵檢核清單_投資型與外幣保單.docx", dept="法遵", updated="2026-07-22", roles=["pm", "marketing", "channel", "exec"],
             desc="商品上市與行銷文宣送審前的內部檢核項目。",
             keywords=["法遵", "法規", "合規", "檢核", "送審", "文宣", "外幣", "高齡", "風險揭露", "金管會", "審查"],
             blocks=[("title", "法遵檢核清單：投資型與外幣保單"), ("p", "內部檢核範例，實際要求請以主管機關最新規定與法遵部門意見為準。"),
                     ("h", "商品設計"), ("li", "費用揭露是否完整、計算範例是否正確"), ("li", "連結標的風險等級與目標客群是否相符"), ("li", "外幣保單是否清楚說明匯率風險"),
                     ("h", "銷售流程"), ("li", "是否完成客戶適合度評估"), ("li", "高齡客戶是否有額外的說明與確認程序"), ("li", "理專是否完成教育訓練"),
                     ("h", "行銷文宣"), ("li", "不得保證收益，歷史績效需附警語"), ("li", "撥回金額不得暗示為投資收益"), ("li", "送審版本與對外版本是否一致")]),
    ]


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    manifest = []

    def add(meta, filename, data, **preview):
        (OUT / filename).write_bytes(data)
        kw = {k: meta[k] for k in ("id", "dept", "updated", "desc", "keywords", "roles")}
        manifest.append(dict(kw, folder=FOLDER_OF[meta["id"]], name=filename, type=filename.rsplit(".", 1)[1], size=len(data), **preview))

    for f in spreadsheet_files():
        for s in f["sheets"]:
            assert len(s["name"]) <= 31 and not re.search(r"[\\/*?:\[\]]", s["name"]), s["name"]
        add(f, f["name"], xlsx(f["sheets"]), sheets=f["sheets"])
    for f in document_files():
        add(f, f["name"], docx(f["blocks"]), doc=doc_md(f["blocks"]))

    rows = complaints_csv()
    buf = io.StringIO()
    csv.writer(buf, lineterminator="\n").writerows(rows)
    add(dict(id="complaints", dept="法遵", updated="2026-10-03", roles=["channel", "marketing", "pm"],
             desc="第三季解約與客訴案件明細：銀行、商品、原因與處理狀態。",
             keywords=["客訴", "解約", "申訴", "糾紛", "脫退", "撥回", "明細", "服務"]),
        "客訴與解約明細_2026Q3.csv", ("﻿" + buf.getvalue()).encode("utf-8"), sheets=[dict(name="案件明細", rows=rows)])

    manifest.sort(key=lambda f: f["updated"], reverse=True)
    js = "/* js/library-data.js — 「檔案」頁的檔案清單與預覽。由 mock_data/build_library.py 產生，請不要手動修改。全部是模擬資料。 */\nwindow.LIBRARY_FILES = " + json.dumps(manifest, ensure_ascii=False, separators=(",", ":")) + ";\n"
    (ROOT / "js" / "library-data.js").write_text(js, encoding="utf-8")
    print(f"{len(manifest)} 個檔案 → {OUT.relative_to(ROOT)}；js/library-data.js {len(js.encode()) // 1024} KB")


if __name__ == "__main__":
    main()
