#!/usr/bin/env python3
"""保發中心銷售狀態與核備文號的精簡版（F158）＋費率表的年繳保費（F166）：python3 scripts/export_tii_status.py

讀 data/tii/tii-products.json（約 1 MB，含版本、附加條款、文件清單），只留比較表、商品頁、小助手要顯示的欄位，
寫 data/tii/tii-status.json（網頁每次開比較表都會讀，所以要小）。值照保發中心，沒有的是 null。

F166：網站沒有年繳保費的傳統型商品，從保發中心的費率表 data/tii/pdf/Pxxx_C.pdf（不進 git）讀 40 歲的那一列，
寫成 std_premium（格式跟 data/compare-fields.json 一樣，doc "tii"）。各公司的表排法不同，所以每張商品一份 PREMIUM 設定：
哪一頁、那一列的數字依序是哪個繳費年期的男或女、那一頁一定要有的表頭字（對不上就停下來，不猜）。
本機沒有 PDF 或 pdftotext 時，沿用上一次 tii-status.json 裡的 std_premium。
"""
import json
import os
import re
import shutil
import subprocess
import unicodedata

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "data", "tii", "tii-products.json")
OUT = os.path.join(ROOT, "data", "tii", "tii-status.json")
PDF = os.path.join(ROOT, "data", "tii", "pdf")

# 每張：age 讀哪一歲（表上沒有 40 歲的寫表上最小的年齡）；rows：[頁, 那一列的欄位, 那一頁要有的表頭字]
# 欄位 (繳費年期, "m"/"f")，None 是夾在中間的年齡欄；scale 是換成每萬元保額要乘的數（每千元的表 ×10）
# mortgage：房貸壽險，比較表那一層寫每百萬保額；plan 是讀哪一種保額型態與繳法；show 是 detail 只列哪幾個年期
P677_TERMS = list(range(5, 31)) + [35, 40]
PREMIUM = {
    "P677": {"age": 40, "mortgage": True, "plan": "平準型・躉繳", "show": ["5 年期", "10 年期", "20 年期", "30 年期"], "rows": [
        [1, [(f"{n} 年期", "m") for n in P677_TERMS], ["平準型", "躉繳-男性", "每萬元保額"]],
        [2, [(f"{n} 年期", "f") for n in P677_TERMS], ["平準型", "躉繳-女性", "每萬元保額"]]]},
    "P688": {"age": 40, "rows": [[1, [("躉繳", "m"), ("躉繳", "f")], ["躉繳", "每萬美元保額"]]]},
    "P700": {"age": 40, "rows": [[1, [("3 年期", "m"), ("3 年期", "f")], ["3年期", "每萬元保額"]],
                                 [2, [("6 年期", "m"), ("6 年期", "f")], ["6年期", "每萬元保額"]]]},
    "P701": {"age": 50, "rows": [[1, [("3 年期", "m"), ("3 年期", "f"), ("6 年期", "m"), ("6 年期", "f")], ["3年期", "6年期", "每萬元保額"]]]},
    "P702": {"age": 50, "rows": [[1, [("3 年期", "m"), ("3 年期", "f"), ("6 年期", "m"), ("6 年期", "f")], ["3年期", "6年期", "每萬美元保額"]]]},
    "P709": {"age": 40, "rows": [[1, [("6 年期", "m"), ("6 年期", "f")], ["6年", "每萬美元保額"]]]},
    "P719": {"age": 40, "rows": [[1, [("6 年期", "m"), ("8 年期", "m"), None, ("6 年期", "f"), ("8 年期", "f")], ["男性", "女性", "6年期", "8年期", "保額：1萬美元"]]]},
    "P744": {"age": 40, "scale": 10, "rows": [[1, [("3 年期", "m"), ("3 年期", "f"), ("6 年期", "m"), ("6 年期", "f"), ("12 年期", "m"), ("12 年期", "f")], ["3年期", "6年期", "12年期", "每千元基本保額"]]]},
    "P746": {"age": 40, "scale": 10, "rows": [[1, [("6 年期", "m"), ("6 年期", "f"), ("10 年期", "m"), ("10 年期", "f"), ("20 年期", "m"), ("20 年期", "f")], ["6年期", "10年期", "20年期", "每千元基本保額"]]]},
    "P750": {"age": 40, "rows": [[1, [("7 年期", "m"), ("7 年期", "f"), ("10 年期", "m"), ("10 年期", "f")], ["7年期", "10年期", "每萬元保險金額"]]]},
    "P755": {"age": 40, "rows": [[1, [("躉繳", "m"), ("躉繳", "f")], ["躉繳", "每萬元基本保險金額"]],
                                 [2, [("2 年期", "m"), ("2 年期", "f")], ["二年期繳", "每萬元基本保險金額"]]]},
    "P761": {"age": 40, "rows": [[2, [("6 年期", "m"), ("8 年期", "m")], ["（男性）", "P6UIDE", "P8UIDE", "每萬元基本保險金額"]],
                                 [4, [("6 年期", "f"), ("8 年期", "f")], ["（女性）", "P6UIDE", "P8UIDE", "每萬元基本保險金額"]]]},
    "P762": {"age": 40, "rows": [[1, [("躉繳", "m"), ("躉繳", "f"), ("2 年期", "m"), ("2 年期", "f")], ["躉繳", "2年繳", "每萬元基本保險金額"]]]},
    "P764": {"age": 40, "rows": [[1, [("3 年期", "m"), ("3 年期", "f")], ["三年繳", "每萬元基本保險金額"]]]},
}
UNIT_TEXT = {"P744": "美元／每千元基本保額", "P746": "美元／每千元基本保額"}
NUM = re.compile(r"\d[\d,]*(?:\.\d+)?")
BASIS = ["依據", "保發中心費率表的表定保費，未扣保費折扣"]


def pdf_pages(pid):
    """Pxxx_C.pdf 的文字，一頁一個字串（pdftotext -layout）"""
    names = [n for n in os.listdir(PDF) if n.endswith("_C.pdf") and pid in re.findall(r"P\d+", n)]
    if not names:
        raise SystemExit(f"{pid}：data/tii/pdf/ 沒有費率表")
    txt = subprocess.run(["pdftotext", "-layout", os.path.join(PDF, names[0]), "-"], capture_output=True, text=True, check=True).stdout
    return unicodedata.normalize("NFKC", txt).split("\f")   # 有些表的「年」「利」是相容字（U+F98E…）


def read_premium(pid, spec):
    """照 PREMIUM 設定讀那一歲的列 → [{term, m, f}]，每萬元保額；表頭、欄數、年齡對不上就停"""
    pages, terms = pdf_pages(pid), {}
    for page, cols, heads in spec["rows"]:
        text = pages[page - 1]
        flat = re.sub(r"\s+", "", text)
        miss = [h for h in heads if re.sub(r"\s+", "", unicodedata.normalize("NFKC", h)) not in flat]
        if miss:
            raise SystemExit(f"{pid} 第 {page} 頁沒有表頭「{'、'.join(miss)}」：表的排法變了，請重看 PREMIUM 設定")
        rows = [NUM.findall(l) for l in text.splitlines() if re.match(rf"\s*{spec['age']}\s", l)]
        rows = [r for r in rows if len(r) == len(cols) + 1]
        if len(rows) != 1:
            raise SystemExit(f"{pid} 第 {page} 頁 {spec['age']} 歲、{len(cols)} 欄的列有 {len(rows)} 個：請重看 PREMIUM 設定")
        for col, v in zip(cols, rows[0][1:]):
            if col is None:
                if int(v) != spec["age"]:
                    raise SystemExit(f"{pid} 第 {page} 頁中間的年齡欄是 {v}，不是 {spec['age']}")
                continue
            terms.setdefault(col[0], {"term": col[0]})[col[1]] = round(float(v.replace(",", "")) * spec.get("scale", 1), 6)
    out = list(terms.values())
    for t in out:
        if "m" not in t or "f" not in t:
            raise SystemExit(f"{pid} {t['term']} 少了男或女")
    return out


def money(cur, v):
    s = f"{v:,.0f}" if float(v).is_integer() else f"{v:,.2f}".rstrip("0").rstrip(".")
    return f"NT${s}" if cur == "TWD" else f"{cur} {s}"


def std_premium(pid, spec, terms, cur):
    """比較表「年繳保費」格（跟 compare-fields.json 同格式，doc "tii"）：最短的分期繳年期（沒有才用躉繳）的男性當標題，各年期男女放 detail"""
    age, first = spec["age"], next((t for t in terms if t["term"] != "躉繳"), terms[0])
    shown = [t for t in terms if t["term"] in spec["show"]] if spec.get("show") else terms
    if spec.get("mortgage"):   # 房貸壽險：躉繳，比較表那一層是每百萬保額
        first = terms[0]
        v = round(first["m"] * 100, 6)
        return {"value": v, "display": f"{money(cur, v)}（{first['term']}{spec['plan']}，{age} 歲男）", "unit": "每百萬保額",
                "detail": [[f"{age} 歲・{t['term']}（每萬元保額）", f"男 {money(cur, t['m'])}／女 {money(cur, t['f'])}"] for t in shown] + [BASIS],
                "formula": f"每萬元保額 {first['m']:,.0f} × 100 ＝ {v:,.0f}", "doc": "tii", "age": age, "terms": terms}
    d = {"value": first["m"], "display": f"{money(cur, first['m'])}（{age} 歲男・{first['term']}，每萬元保額）", "unit": "每萬元保額",
         "detail": [[f"{age} 歲・{t['term']}", f"男 {money(cur, t['m'])}／女 {money(cur, t['f'])}"] for t in shown]
         + ([["原文單位", UNIT_TEXT[pid]]] if pid in UNIT_TEXT else [])
         + ([["年齡", f"費率表從 {age} 歲起"]] if age != 40 else []) + [BASIS],
         "doc": "tii", "age": age, "terms": terms}
    if spec.get("scale", 1) != 1:
        d["formula"] = f"原文每千元 {first['m'] / spec['scale']:g} × {spec['scale']} ＝ {first['m']:,g}"
    return d


def main():
    d = json.load(open(SRC, encoding="utf-8"))
    meta, products = d["meta"], d["products"]
    old = json.load(open(OUT, encoding="utf-8")) if os.path.exists(OUT) else {}
    can_read = bool(os.path.isdir(PDF) and shutil.which("pdftotext"))
    txt = open(os.path.join(ROOT, "real-data.js"), encoding="utf-8").read()   # 幣別照網站的商品資料
    cur = {p["id"]: p.get("cur") for p in json.loads(txt[txt.index("{"):txt.rindex("}") + 1])["products"]}
    out = {
        "_meta": {
            "generated_by": "scripts/export_tii_status.py",
            "title": "保險事業發展中心 保險商品查詢資料庫",
            "url": "https://insprod.tii.org.tw/",
            "as_of": meta.get("fetched_at"),
            "products": len(products),
        }
    }
    n = 0
    for pid, p in sorted(products.items()):
        out[pid] = {
            "status": p.get("status"),          # 未停售／已停售（每一版都停售才算已停售）
            "stop": p.get("stop"),
            "appr_date": p.get("appr_date"),    # 最新一版的核備日期
            "appr_no": p.get("appr_no"),        # 最新一版的核備文號
            "tii_name": p.get("tii_name"),      # 保發中心的商品名稱（最新一版，含「第 N 次部分變更」）
        }
        if pid in PREMIUM:
            if can_read:
                out[pid]["std_premium"] = std_premium(pid, PREMIUM[pid], read_premium(pid, PREMIUM[pid]), cur[pid])
            elif (old.get(pid) or {}).get("std_premium"):
                out[pid]["std_premium"] = old[pid]["std_premium"]
            n += "std_premium" in out[pid]
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
        f.write("\n")
    how = "讀費率表" if can_read else "沒有 PDF，沿用上一次"
    print(f"寫入 {os.path.relpath(OUT, ROOT)}：{len(products)} 張、年繳保費 {n} 張（{how}）、{os.path.getsize(OUT) / 1024:.0f} KB")


if __name__ == "__main__":
    main()
