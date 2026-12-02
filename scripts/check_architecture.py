#!/usr/bin/env python3
"""檢查 ARCHITECTURE.md 跟 repo 是否一致。在專案根目錄執行：python3 scripts/check_architecture.py

1. 目錄地圖（第 2 節表格的第一欄，格式 | `路徑` | 用途 | 重點 |）：
   - git 追蹤的每個檔案（`git ls-files -z`，中文檔名不會變成跳脫字元）和它所在的每一層資料夾都要列出；
     資料夾寫成 `路徑/`。用途欄標 [整批] 的資料夾，裡面的檔案可以不列。
   - 第一欄寫到的路徑都要存在。
   - [整批] 資料夾裡不能有程式碼檔。
   - `.env`（`.env.example` 以外）和 `kb/data/` 底下的檔案不能被 git 追蹤（EN01、R16）。
2. 資料表與資料鍵：下面這些名稱都要出現在 ARCHITECTURE.md 的反引號裡。
   - api/sync.js 的 COLLS（Redis 的團隊共享集合）
   - api/acct.js、api/sync.js 用到的 Redis 鍵前綴（"acct:..."、"shared:..."）
   - mock/mock-db.js 的每張表（window.MOCK_DB 的第一層）
   - real-data.js 的每個區塊（window.REAL_DATA 的第一層）
   - 前端程式裡的 localStorage／IndexedDB 鍵（xxx_KEY = "..."、localStorage.getItem("...")、indexedDB.open("...")）
有問題時列出來並以代碼 1 結束；全部一致時印出 OK。只用標準函式庫。
"""
import json
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CODE_EXT = {".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx", ".py", ".sh", ".html", ".css"}
BATCH = "[整批]"


def read(path):
    with open(os.path.join(ROOT, path), encoding="utf-8") as f:
        return f.read()


def tracked_files():
    out = subprocess.run(["git", "ls-files", "-z"], cwd=ROOT, capture_output=True, check=True)
    files = [f for f in out.stdout.decode("utf-8").split("\0") if f]
    return [f for f in files if os.path.exists(os.path.join(ROOT, f))]   # 已刪除但還沒 commit 的不算


def section(text, num):
    m = re.search(r"^## %d\..*?$(.*?)(?=^## |\Z)" % num, text, re.S | re.M)
    return m.group(1) if m else ""


ARCH_DIR = "docs/architecture"   # ARCHITECTURE.md 拆出去的細節（2026-12-02）：files-*.md 是第 2 節的逐檔地圖，data.md 是第 3 節


def arch_parts():
    """docs/architecture/*.md → {檔名: 內容}。"""
    d = os.path.join(ROOT, ARCH_DIR)
    if not os.path.isdir(d):
        return {}
    return {n: read(os.path.join(ARCH_DIR, n)) for n in sorted(os.listdir(d)) if n.endswith(".md")}


def map_rows(text, parts=None):
    """第 2 節（含 docs/architecture/files-*.md）表格每一列的第一欄路徑 → 整列文字。"""
    rows = {}
    src = section(text, 2) + "\n" + "\n".join(v for k, v in (parts or {}).items() if k.startswith("files-"))
    for line in src.splitlines():
        m = re.match(r"^\|\s*`([^`]+)`\s*\|", line)
        if m:
            rows[m.group(1)] = line
    return rows


def js_object_keys(path, var):
    src = read(path)
    start = src.index("{", src.index("window.%s" % var))
    obj, _ = json.JSONDecoder().raw_decode(src[start:])
    return list(obj.keys())


def data_names():
    names = {}
    m = re.search(r"const COLLS = \[(.*?)\]", read("api/sync.js"))
    for c in re.findall(r'"([^"]+)"', m.group(1) if m else ""):
        names[c] = "api/sync.js COLLS"
    for path in ("api/acct.js", "api/sync.js"):
        for k in re.findall(r'"((?:acct|shared):[a-z_]*:?)"', read(path)):
            names[k] = path + " 的 Redis 鍵"
    for k in js_object_keys("mock/mock-db.js", "MOCK_DB"):
        names[k] = "mock/mock-db.js 的表"
    for k in js_object_keys("real-data.js", "REAL_DATA"):
        names[k] = "real-data.js 的區塊"
    pats = [r'\b[A-Z_]*KEY\s*=\s*"([^"]+)"', r'localStorage\.(?:get|set|remove)Item\(\s*"([^"]+)"', r'indexedDB\.open\(\s*"([^"]+)"']
    front = sorted([f for f in os.listdir(ROOT) if f.endswith(".js")] + ["js/" + f for f in os.listdir(os.path.join(ROOT, "js")) if f.endswith(".js")])
    for f in front:
        src = read(f)
        for p in pats:
            for k in re.findall(p, src):
                names.setdefault(k, f + " 的瀏覽器儲存鍵")
    return names


def main():
    if not os.path.exists(os.path.join(ROOT, "ARCHITECTURE.md")):
        print("找不到 ARCHITECTURE.md")
        return 1
    text = read("ARCHITECTURE.md")
    arch = arch_parts()
    problems = []

    rows = map_rows(text, arch)
    if not rows:
        problems.append("ARCHITECTURE.md 第 2 節與 docs/architecture/files-*.md 找不到 | `路徑` | 用途 | 重點 | 格式的表格")
    batch = {p.rstrip("/") + "/" for p, line in rows.items() if p.endswith("/") and BATCH in line}
    in_batch = lambda f: any(f.startswith(b) for b in batch)

    files = tracked_files()
    need = set()
    for f in files:
        parts = f.split("/")
        for i in range(1, len(parts)):
            need.add("/".join(parts[:i]) + "/")
        if not in_batch(f):
            need.add(f)
        elif os.path.splitext(f)[1].lower() in CODE_EXT:
            problems.append("[整批] 資料夾裡有程式碼檔，要單獨列出並移出 [整批]：%s" % f)
    # EN01／R16：秘密設定檔與知識庫資料不能進 git
    for f in files:
        name = f.rsplit("/", 1)[-1]
        if (name == ".env" or name.startswith(".env.")) and f != ".env.example":
            problems.append("秘密設定檔被 git 追蹤，要 git rm --cached：%s" % f)
        if f.startswith("kb/data/"):
            problems.append("知識庫資料被 git 追蹤（R16），要 git rm --cached：%s" % f)
    for p in sorted(need - set(rows)):
        problems.append("沒寫進目錄地圖（docs/architecture/files-*.md）：`%s`" % p)
    for p in sorted(rows):
        if not os.path.exists(os.path.join(ROOT, p.rstrip("/"))):
            problems.append("ARCHITECTURE.md 第 2 節寫到的路徑不存在：`%s`" % p)

    spans = re.findall(r"`([^`\n]+)`", text + "\n" + "\n".join(arch.values()))
    names = data_names()
    for name, where in sorted(names.items()):
        if not any(s == name or s.startswith(name) for s in spans):
            problems.append("沒寫進 ARCHITECTURE.md：`%s`（%s）" % (name, where))

    if problems:
        print("ARCHITECTURE.md 跟 repo 不一致：")
        for p in problems:
            print("  -", p)
        return 1
    print("OK：%d 個 git 檔案、%d 列目錄地圖（%d 個 [整批] 資料夾）、%d 個資料表與資料鍵都對得上" % (len(files), len(rows), len(batch), len(names)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
