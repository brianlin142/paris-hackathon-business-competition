#!/usr/bin/env python3
"""保發中心銷售狀態與核備文號的精簡版（F158）：python3 scripts/export_tii_status.py

讀 data/tii/tii-products.json（約 1 MB，含版本、附加條款、文件清單），只留比較表、商品頁、小助手要顯示的欄位，
寫 data/tii/tii-status.json（網頁每次開比較表都會讀，所以要小）。值照保發中心，沒有的是 null。
"""
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "data", "tii", "tii-products.json")
OUT = os.path.join(ROOT, "data", "tii", "tii-status.json")


def main():
    d = json.load(open(SRC, encoding="utf-8"))
    meta, products = d["meta"], d["products"]
    out = {
        "_meta": {
            "generated_by": "scripts/export_tii_status.py",
            "title": "保險事業發展中心 保險商品查詢資料庫",
            "url": "https://insprod.tii.org.tw/",
            "as_of": meta.get("fetched_at"),
            "products": len(products),
        }
    }
    for pid, p in sorted(products.items()):
        out[pid] = {
            "status": p.get("status"),          # 未停售／已停售（每一版都停售才算已停售）
            "stop": p.get("stop"),
            "appr_date": p.get("appr_date"),    # 最新一版的核備日期
            "appr_no": p.get("appr_no"),        # 最新一版的核備文號
            "tii_name": p.get("tii_name"),      # 保發中心的商品名稱（最新一版，含「第 N 次部分變更」）
        }
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
        f.write("\n")
    print(f"寫入 {os.path.relpath(OUT, ROOT)}：{len(products)} 張、{os.path.getsize(OUT) / 1024:.0f} KB")


if __name__ == "__main__":
    main()
