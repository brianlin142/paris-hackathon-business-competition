# CLAUDE.md

產品規格看 [README.md](README.md)，進度看 [PROGRESS.md](PROGRESS.md)，程式結構看 [ARCHITECTURE.md](ARCHITECTURE.md)。README 變更文件的寫法與四份文件的規格見 [Claude協作流程.md](Claude協作流程.md)。

## 規則

1. **收到 README 變更文件**（`README變更_YYYYMMDD_主題.md`，放在根目錄）：整合進 README → 更新 PROGRESS → 計畫寫在 `docs/plan-<主題>.md` → 接著實作。整合完的變更文件搬到 `docs/changes/`（檔名不改）。只有做完不知道下一步，或遇到問題時，才停下來問。
2. **程式跟文件衝突時，以程式為準**，並記進 PROGRESS 的「整合時的判斷」。
3. **改到程式時，同一個 commit 要更新 ARCHITECTURE.md**（逐檔的目錄地圖在 `docs/architecture/files-*.md`、資料與儲存在 `docs/architecture/data.md`），並更新開頭的日期和 commit。要更新的情況：新增、刪除、改名或搬移任何資料夾或檔案；檔案的用途、主要函式、對外介面或狀態改變；資料表、欄位或資料檔格式改變；設定、環境變數或外部服務改變；任何流程經過的檔案改變。只改函式內部的實作、而且以上都沒變，才不用更新。
4. **既有的編號、檔名、資料夾名不改名**（功能 F##、規則 R##、測試、角色代碼、localStorage 鍵、Redis 鍵…）；要改就新增，舊的標為停用。
5. **不在 repo 裡放金鑰**；環境變數只在 `.env.example` 放名稱。
6. **每次 commit 前執行**（沒有 CI；新檔案要先 `git add` 才會被檢查到）：

```bash
python3 scripts/check_architecture.py
node tools/test_api.js && node tools/test_acct.mjs && node tools/test_sync.mjs && node tools/test_files.mjs && node tools/test_deploy.mjs && node tools/test_env.mjs && node tools/test_agent.mjs && node tools/test_kb.mjs && node tools/test_rag.mjs && node tools/test_server.mjs && node tools/test_decimal_rules.mjs && node tools/test_compare.mjs && node tools/test_position.mjs
python3 -m unittest discover -s kb/tests -t .
```

7. **不讀、不印、不 commit `.env`**（README R15）：真正的值在根目錄的 `.env`，只有 Brian 填。要知道設定好了沒，只能執行 `node tools/check_env.mjs`（只列名稱與已填／未填）；不能用 Read、`cat`、`grep`、`source` 或任何會顯示內容的方式打開它，也不要請 Brian 把值貼在對話裡。`.claude/settings.json` 的 `permissions.deny` 擋 `Read(./.env)`。要新增名稱時，在 `.env.example` 加，再請 Brian 照著加進 `.env`（或用 `>>` 只追加名稱，不讀原內容）。`kb/data/` 是本機知識庫資料，也不進 git（R16）。
