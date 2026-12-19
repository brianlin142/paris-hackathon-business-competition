#!/usr/bin/env python3
"""scripts/export_cv_table.py — 觀測站「保單價值準備金與解約金」例表 → data/insinfo-cv.json（F154，精算用長表）。

讀 data/prospectus/prospectus.db 的 insinfo_cv_table（scripts/fetch_insinfo.py 抓的）與 insinfo_products（觀測站分頁網址、備查日：最近一次備查，沒有就是第一次），
依商品分組，只留數字欄位與條件欄位；值照觀測站印的，不推估。prospectus.db 不進 git，所以網頁讀這份 JSON（匯出時才讀，js/api.js）。
幣別待確認的商品（EXCLUDE）先不出；同一個條件（性別、繳費年期、保險期間、年齡、保單年度…）印了不同數字的商品（觀測站的表有一個區分欄位沒抓到）
也整張不出（R21：對不起來的不填），一模一樣重複印的只留一筆；網頁的「欄位說明」寫明。

格式：{ "_meta": { generated_by, source, products, rows, excluded, ambiguous }, "P729": { url, as_of, groups: [
  { sex, pay_period, term, pay_pattern, basis, sum_insured, currency, condition, rows: [[年齡, 保單年度, 保單價值準備金, 解約金], …] } ] } }
用法：python3 scripts/export_cv_table.py（寫完印檔案大小；超過 2 MB 要改成依商品拆檔，見 docs/plan-精算用匯出.md）
"""
import json
import os
import sqlite3
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DB = os.path.join(ROOT, "data", "prospectus", "prospectus.db")
OUT = os.path.join(ROOT, "data", "insinfo-cv.json")
EXCLUDE = ["P680", "P684", "P752"]   # 幣別待確認（README F154）
TAB = "https://ins-info.ib.gov.tw/customer/life5-1-5.aspx?UID={uid}&proc={proc}"   # 觀測站的「保單價值準備金與解約金」分頁


def ymd(s):
    """觀測站的「2025/1/1」→「2025-01-01」"""
    try:
        y, m, d = str(s).split("/")
        return f"{int(y):04d}-{int(m):02d}-{int(d):02d}"
    except ValueError:
        return s or None


def num(v):
    """整數就寫整數（JSON 小一點）；其他照原值"""
    return int(v) if isinstance(v, float) and v.is_integer() else v


def main():
    if not os.path.exists(DB):
        sys.exit(f"找不到 {DB}（先跑 scripts/fetch_insinfo.py）")
    db = sqlite3.connect(DB)
    prod = {r[0]: r[1:] for r in db.execute("SELECT product_id, uid, proc, COALESCE(last_filing_date, first_filing_date) FROM insinfo_products")}
    keys = ("sex", "pay_period", "term", "pay_pattern", "basis", "sum_insured", "currency", "condition")
    out, n, seen, clash = {}, 0, {}, set()
    q = f"SELECT product_id, {', '.join(keys)}, age, policy_year, reserve, surrender_value FROM insinfo_cv_table ORDER BY product_id, seq"
    for r in db.execute(q):
        pid = r[0]
        if pid in EXCLUDE:
            continue
        cond, (age, year, reserve, sv) = dict(zip(keys, r[1:9])), r[9:]
        if age is None or year is None or reserve is None or sv is None:
            continue   # 觀測站沒印的格子不出（2026-12-19 檢查：沒有）
        k = (pid,) + tuple(cond[x] for x in keys) + (age, year)
        if k in seen:
            if seen[k] != (reserve, sv):
                clash.add(pid)   # 同一個條件兩個數字：分不出是哪一種，整張不出
            continue             # 一模一樣重複印的：只留一筆
        seen[k] = (reserve, sv)
        if pid not in out:
            uid, proc, filed = prod.get(pid, (None, None, None))
            out[pid] = {"url": TAB.format(uid=uid, proc=proc) if uid and proc else None, "as_of": ymd(filed) if filed else None, "groups": []}
        gs = out[pid]["groups"]
        if not gs or any(gs[-1][k] != cond[k] for k in keys):
            gs.append(dict(cond, rows=[]))
        gs[-1]["rows"].append([age, year, num(reserve), num(sv)])
        n += 1
    for pid in clash:
        n -= sum(len(g["rows"]) for g in out.pop(pid)["groups"])
    meta = {"generated_by": "scripts/export_cv_table.py", "source": "data/prospectus/prospectus.db insinfo_cv_table",
            "products": len(out), "rows": n, "excluded": EXCLUDE, "ambiguous": sorted(clash)}
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(dict({"_meta": meta}, **out), f, ensure_ascii=False, separators=(",", ":"))
    size = os.path.getsize(OUT)
    print(f"寫入 {os.path.relpath(OUT, ROOT)}：{len(out)} 張、{n} 列、{size / 1024 / 1024:.2f} MB" + ("（超過 2 MB，要改成依商品拆檔）" if size > 2 * 1024 * 1024 else ""))


if __name__ == "__main__":
    main()
