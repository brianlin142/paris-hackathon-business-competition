# 計畫：正式網站改回 Brian 的 Vercel 專案

> 來源：`docs/changes/README變更_20261127_第二份_正式網站改回Brian的Vercel.md`（F33–F35、DP01–DP03）。進度記在 [PROGRESS.md](../PROGRESS.md)。

## 1. 程式（Claude Code 做）

1. **F33 版本欄位**：新增 `api/_acct/version.js` 的 `version()`：`VERCEL_GIT_COMMIT_SHA` 前 7 碼，沒有就回 `"dev"`。
   - `api/ai.js` 的 `GET` 與 `api/acct.js` 的 `auth/status` 多回 `version`（只新增欄位）。
   - `core.js` 的 `R.AI.init` 記下 `AI.version`；後台管理（`views-system.js`）頁首顯示「目前版本」。
2. **F34 部署檢查** `tools/check_deploy.mjs`：只打兩個公開的 GET（`/api/v1/auth/status`、`/api/ai`），不登入、不寫入。
   - 匯出 `inspect(url, fetch)`、`render(results)` 給測試用；直接執行時預設檢查兩個網址。
   - 每一項列出「正常／有問題＋要去設定什麼」；有本機 git 時，順便比對版本是不是本機最新的 commit。有問題時以代碼 1 結束。
3. **F35 網址與範本**：`dev-server.js` 的 AI 轉發預設改成 `https://product-intel-radar.vercel.app`（`AI_PROXY` 可以改回 Aaron 的）；`.env.example` 列出全部環境變數名稱與用途。
4. **測試** `tools/test_deploy.mjs`（DP01–DP03），加進 CLAUDE.md 第 6 條。

## 2. 文件

- README：現況快照、技術選擇的部署列、F33–F35、明確不做、待決定。
- `部署說明.md`：正式網址改成 Brian 的；新增「切換到 Brian 的專案」清單（README 變更第 3 節）；Vercel Blob 改成加在 Brian 的專案；本機開發在 Brian 的網址接上 AI 前要設 `AI_PROXY`。
- ARCHITECTURE 第 2、5、7 節；PROGRESS（含隊友要配合的待辦）。

## 3. 要 Brian 在控制台做的（Claude Code 做不到）

照 `部署說明.md`「切換到 Brian 的 Vercel 專案」：跟 Aaron 拿環境變數 → 加到 Brian 的專案 → 確認連 GitHub `main` → 部署 → `node tools/check_deploy.mjs` 確認 → Blob 加在 Brian 的專案 → 通知隊友。

## 4. 限制

- `check_deploy.mjs` 只看得到公開的健康檢查，看不到環境變數本身；「缺哪個設定」是從回應推出來的。
- 部署前，Brian 的網址跑的是舊程式，沒有 `version` 欄位，檢查會標「版本不明」。
