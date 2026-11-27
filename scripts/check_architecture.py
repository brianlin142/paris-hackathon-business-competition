#!/usr/bin/env python3
"""檢查 ARCHITECTURE.md 跟 repo 是否一致。在專案根目錄執行：python3 scripts/check_architecture.py

1. 目錄：第二層以內的每個資料夾都寫在 ARCHITECTURE.md 第 2 節的樹裡；樹裡寫到的資料夾都還存在。
2. 資料表與資料鍵：下面這些名稱都要出現在 ARCHITECTURE.md 的反引號裡（`名稱`）。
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
DOC = os.path.join(ROOT, "ARCHITECTURE.md")
# 不列進目錄地圖的資料夾（git、套件、build 產物、工具設定）
EXCLUDE = {".git", "node_modules", ".venv", ".vercel", "__pycache__", ".claude", "tools/screenshots"}


def read(path):
    with open(os.path.join(ROOT, path), encoding="utf-8") as f:
        return f.read()


def excluded(d):
    parts = d.split("/")
    return any(p in EXCLUDE for p in parts) or d in EXCLUDE


def actual_dirs():
    """第二層以內、沒被 .gitignore 排除的資料夾。有 git 時用 git 判斷，沒有時直接掃描。"""
    files = None
    try:
        out = subprocess.run(["git", "-c", "core.quotepath=off", "ls-files", "--cached", "--others", "--exclude-standard", "-z"],
                             cwd=ROOT, capture_output=True, check=True)
        files = [f for f in out.stdout.decode("utf-8").split("\0") if f]
    except (OSError, subprocess.CalledProcessError):
        pass
    dirs = set()
    if files is not None:
        for f in files:
            if not os.path.exists(os.path.join(ROOT, f)):   # 已刪除但還沒 commit 的檔案
                continue
            parts = f.split("/")[:-1]
            for i in range(1, min(len(parts), 2) + 1):
                dirs.add("/".join(parts[:i]))
    else:
        for top in os.listdir(ROOT):
            if os.path.isdir(os.path.join(ROOT, top)):
                dirs.add(top)
                for sub in os.listdir(os.path.join(ROOT, top)):
                    if os.path.isdir(os.path.join(ROOT, top, sub)):
                        dirs.add(top + "/" + sub)
    return {d for d in dirs if not excluded(d)}


def section(text, num):
    m = re.search(r"^## %d\..*?$(.*?)(?=^## |\Z)" % num, text, re.S | re.M)
    return m.group(1) if m else ""


def documented_dirs(text):
    """解析第 2 節第一個程式碼區塊裡的樹：每層縮排 4 個字元，資料夾名稱以 / 結尾。"""
    sec = section(text, 2)
    m = re.search(r"```[^\n]*\n(.*?)```", sec, re.S)
    if not m:
        return None
    dirs, stack = set(), []
    for line in m.group(1).splitlines():
        lm = re.match(r"^((?:│   |    )*)(?:├── |└── )(\S+?)/(?:\s|$)", line)
        if not lm:
            continue
        depth = len(lm.group(1)) // 4
        stack = stack[:depth] + [lm.group(2)]
        dirs.add("/".join(stack))
    return dirs


def js_object_keys(path, var):
    src = read(path)
    i = src.index("window.%s" % var)
    start = src.index("{", i)
    obj, _ = json.JSONDecoder().raw_decode(src[start:])
    return list(obj.keys())


def data_names():
    names = {}
    sync = read("api/sync.js")
    m = re.search(r"const COLLS = \[(.*?)\]", sync)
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
    front = [f for f in os.listdir(ROOT) if f.endswith(".js")] + ["js/" + f for f in os.listdir(os.path.join(ROOT, "js")) if f.endswith(".js")]
    for f in sorted(front):
        src = read(f)
        for p in pats:
            for k in re.findall(p, src):
                names.setdefault(k, f + " 的瀏覽器儲存鍵")
    return names


def main():
    if not os.path.exists(DOC):
        print("找不到 ARCHITECTURE.md")
        return 1
    text = read("ARCHITECTURE.md")
    problems = []

    doc_dirs = documented_dirs(text)
    if doc_dirs is None:
        problems.append("ARCHITECTURE.md 第 2 節找不到目錄樹（程式碼區塊）")
        doc_dirs = set()
    have = actual_dirs()
    for d in sorted(have - doc_dirs):
        problems.append("資料夾沒寫進 ARCHITECTURE.md 第 2 節：%s/" % d)
    for d in sorted(doc_dirs - have):
        problems.append("ARCHITECTURE.md 第 2 節寫到的資料夾不存在：%s/" % d)

    spans = re.findall(r"`([^`\n]+)`", text)
    for name, where in sorted(data_names().items()):
        if not any(s == name or s.startswith(name) for s in spans):
            problems.append("沒寫進 ARCHITECTURE.md：`%s`（%s）" % (name, where))

    if problems:
        print("ARCHITECTURE.md 跟 repo 不一致：")
        for p in problems:
            print("  -", p)
        return 1
    print("OK：%d 個資料夾、%d 個資料表與資料鍵都寫在 ARCHITECTURE.md" % (len(have), len(data_names())))
    return 0


if __name__ == "__main__":
    sys.exit(main())
