# CLAUDE.md

產品規格看 [README.md](README.md)，進度看 [PROGRESS.md](PROGRESS.md)，程式結構看 [ARCHITECTURE.md](ARCHITECTURE.md)。README 變更文件的寫法見 [Claude協作流程.md](Claude協作流程.md)。

## 規則

1. **收到 README 變更文件**（`README變更_YYYYMMDD_主題.md`）：整合進 README → 更新 PROGRESS → 計畫寫在 `docs/plan-<主題>.md` → 接著實作。只有做完不知道下一步，或遇到問題時，才停下來問。
2. **程式跟文件衝突時，以程式為準**，並記進 PROGRESS 的「整合時的判斷」。
3. **改到結構時，同一個 commit 要更新 ARCHITECTURE.md**，並更新開頭的日期和 commit。結構指：新增、刪除、改名或搬移資料夾或重要檔案；資料表、欄位或資料檔格式改變；新增外部服務或環境變數；主要流程經過的檔案改變。只改函式內部的邏輯，不用更新。
4. **既有的編號、檔名、資料夾名不改名**（功能 F##、規則 R##、測試、角色代碼、localStorage 鍵、Redis 鍵…）；要改就新增，舊的標為停用。
5. **不在 repo 裡放金鑰**；環境變數只在 `.env.example` 放名稱。
6. **每次 commit 前執行**（沒有 CI）：

```bash
python3 scripts/check_architecture.py
node tools/test_api.js && node tools/test_acct.mjs && node tools/test_sync.mjs
```
