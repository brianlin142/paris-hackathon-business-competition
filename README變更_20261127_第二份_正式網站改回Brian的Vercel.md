# README 變更（第二份）：正式網站改回 Brian 的 Vercel 專案（2026-11-27）

> 給 Claude Code：本文件是增量，沒提到的地方維持原樣；跟現有內容衝突時以本文件為準。
> 1. 第 1、2 節整合進 README 第 0 節「現況快照」和第 4 節「技術選擇」的部署那一列；第 4 節的功能加進 README 第 3 節（編號接在 F32 後面）；第 7、8 節分別併進 README 第 7、8 節。
> 2. 程式跟本文件不一致時，以程式為準，並記進 PROGRESS 的「整合時的判斷」。
> 3. 已經在用的編號、檔名、資料夾名、環境變數名稱都不改；本文件只新增。
> 4. 計畫寫在 `docs/plan-部署改回Brian.md`，照計畫接著做；做完或遇到問題再停下來問我。
> 5. 在 PROGRESS 記錄「2026-11-27 發現有兩個 Vercel 網站；正式網站改回 Brian 的專案」。
> 6. 改到環境變數和部署方式，同一個 commit 要更新 ARCHITECTURE.md 第 5 節。
> 7. 這份和第一份（`README變更_20261127_聊天與檔案同步.md`）是兩件獨立的事，可以先做這份，也可以交錯做。

## 1. 發生了什麼（2026-11-27 Claude 實測線上網址）

我們有**兩個** Vercel 網站，部署的是同一個 GitHub repo，但設定完全不同。之前團隊裡沒有人發現：

| | Brian 的專案（舊網址） | Aaron（jousinliaaron1224）的專案 |
|---|---|---|
| 網址 | https://product-intel-radar.vercel.app | https://product-intel-radar-taupe.vercel.app |
| `GET /api/v1/auth/status` | `enabled: false`（沒接 Redis，帳號是本機模式） | `enabled: true` |
| `GET /api/ai` | `ok: false`，回應沒有 `provider` 欄位 | `ok: true`、`provider: "ollama"`、需要團隊密碼、6 個模型 |
| 程式版本 | 推論是**舊版**：現在的 `api/ai.js` 一定會回傳 `provider` 欄位，舊網址沒有，代表很久沒重新部署 | 新版（用 `npx vercel deploy --prod` 從本機部署） |
| 設定 | 沒有任何環境變數（推論） | Upstash Redis、`AUTH_SECRET`、`OLLAMA_API_KEY`、`ACCESS_CODE`，可能還有其他 |

原因（`部署說明.md` 第 132 行）：Vercel 免費的 Hobby 方案只會部署專案擁有者本人的 commit，隊友推上 GitHub 的版本被擋，所以團隊改用 Aaron 的專案、從本機部署。Brian 的專案就停在舊版。

## 2. 決定

- **正式網站改回 Brian 的專案（product-intel-radar.vercel.app）**。之後主要是 Brian 用 Claude Code 改程式，push 就自動部署；Blob、排程、環境變數也由 Brian 自己在控制台加。
- **不搬資料**：把 Aaron 專案的環境變數**原值**複製到 Brian 的專案，兩個網站就會連到**同一個** Upstash Redis，帳號、聊天、任務、圖表庫原樣接上。沿用同一個 `AUTH_SECRET`，大家的登入不會失效。
- **Aaron 的專案不刪、不再部署新版**，留著當備份（連同一個資料庫，開錯網址也看得到同樣的資料）。
- 切換前，本機開發照舊：`npm run dev` 會把 AI 請求轉給 Aaron 的網址（需要團隊密碼），帳號用 `ACCT_MEMORY=1`。開發 AI agent 不需要等切換完成。

## 3. 切換步驟（Brian 在 Vercel 控制台手動做；Claude Code 把這份清單寫進 `部署說明.md`）

1. 跟 Aaron 要環境變數的**名稱和值**（私訊，不貼在群組或 repo）：
   - `KV_REST_API_URL`、`KV_REST_API_TOKEN`（Redis；Vercel Storage 分頁或 Upstash 控制台找得到）
   - `AUTH_SECRET`
   - `OLLAMA_API_KEY`（如果被設成 Sensitive 看不到，就到 ollama.com 重新產生一把）
   - `ACCESS_CODE`（團隊密碼）
   - 他的專案裡其他的環境變數（例如 `OLLAMA_MODEL`、`OLLAMA_MODELS`、`ANTHROPIC_API_KEY`），全部列出來
2. Brian 的 Vercel → 專案 → Settings → Environment Variables，逐一加入，環境勾 Production（Preview 要不要也勾見第 8 節）。
3. 確認專案有連到 GitHub repo `brianlin142/paris-hackathon-business-competition` 的 `main` 分支，push 會自動部署。
4. push 一次（或在 Deployments 按 Redeploy）。
5. 用 F34 的檢查指令確認：`enabled: true`、`ok: true`，版本是最新的 commit。
6. 第一份變更文件的 Vercel Blob 加在 **Brian 的專案**。
7. 通知隊友：以後用 product-intel-radar.vercel.app。

## 4. 功能

| # | 功能 | 優先 | 做好的定義 |
|---|---|---|---|
| F33 | **網站回報自己的版本**：`GET /api/ai` 和 `GET /api/v1/auth/status` 多回傳 `version`（Vercel 自動提供的 `VERCEL_GIT_COMMIT_SHA` 前 7 碼；本機開發回傳 `"dev"`）。後台管理（F16）也顯示目前版本。只新增欄位，既有欄位不變。 | P0 | 打開 `/api/ai`，看到的 `version` 跟 GitHub 上最新的 commit 一樣；`node tools/test_api.js`、`test_acct.mjs` 照常全過 |
| F34 | **部署檢查指令** `node tools/check_deploy.mjs [網址…]`：預設同時檢查兩個網址，列出帳號資料庫是否接上、AI 是否接上與供應商、需要團隊密碼與否、版本。有問題的那項標紅並說明要去設定什麼（例如「缺 `KV_REST_API_URL`／`AUTH_SECRET`」）。只讀，不登入、不寫入。 | P0 | 切換前跑：Brian 網址顯示資料庫和 AI 都沒接；切換後跑：兩個網址都正常，版本列出 |
| F35 | **文件與預設值改成新網址**：README、`部署說明.md`、ARCHITECTURE 的正式網址改成 Brian 的；`dev-server.js` 的 AI 轉發預設網址改成 Brian 的網址。`.env.example` 補齊所有環境變數**名稱**（`KV_REST_API_URL`、`KV_REST_API_TOKEN`、`AUTH_SECRET`、`OLLAMA_API_KEY`、`OLLAMA_MODEL`、`OLLAMA_MODEL_QUICK`、`OLLAMA_MODEL_VISION`、`OLLAMA_MODELS`、`ANTHROPIC_API_KEY`、`ACCESS_CODE`、`AI_PROXY`，第一份文件的 `BLOB_READ_WRITE_TOKEN`），每個一行說明用途，不寫值。 | P0 | `grep -rn taupe` 只剩「備份網址」的說明；`dev-server.js` 可以用 `AI_PROXY` 改回 Aaron 的網址 |

**`dev-server.js` 改預設網址的時機**：先改程式，但在 PROGRESS 註明「Brian 的網址接上 AI 之前，本機開發要在 `.env` 設 `AI_PROXY=https://product-intel-radar-taupe.vercel.app`」，並寫進 `部署說明.md`。

## 5. 驗收測試（新編號）

| 測試 ID | 測試名稱 | 通過條件 |
|---|---|---|
| DP01 | ai 健康檢查帶版本 | 設 `VERCEL_GIT_COMMIT_SHA=abcdef123456` 時，`GET /api/ai` 回傳 `version: "abcdef1"`；沒設時回傳 `"dev"`；原有欄位都還在 |
| DP02 | auth/status 帶版本 | 同 DP01，對 `GET /api/v1/auth/status` |
| DP03 | 檢查指令判讀 | 用假的 fetch 餵兩種回應（全部接上／全部沒接），`check_deploy.mjs` 的輸出分別是全正常、列出缺少的設定；不需要網路 |

DP01、DP02 加進現有的測試檔或新檔都可以；新檔的話一併加進 CLAUDE.md 第 6 條。

## 6. 隊友那邊要配合的（不在這個 repo，Claude Code 只要寫進 PROGRESS 的待辦）

- **爬蟲 repo**（jousinliAaron1224/Market-Insight-Platform）的每日自動更新現在會 `vercel deploy` 到 Aaron 的專案（`config/sources.yaml` 的 `radar.vercel_deploy: true`），`.env.example` 的 `AI_PROXY_URL` 也指向 Aaron 的網址。切換後要改，做法見第 8 節。最後一次自動更新是 2026-10-26，排程可能已經沒在跑。
- 跟 Aaron 拿第 3 節的環境變數。

## 7. 明確不做

- 搬移或複製 Redis 裡的資料（兩個網站共用同一個資料庫，不需要搬）。
- 刪除 Aaron 的 Vercel 專案或他的 Upstash 資料庫。
- 升級 Vercel Pro（每人每月收費）來加協作者。

## 8. 待決定

- **隊友的 commit 怎麼上線**：Hobby 方案只自動部署 Brian 本人的 commit。工程預設：隊友推到 GitHub，等 Brian 下一次 push 或在控制台按 Redeploy 時一起上線。
- **爬蟲每日更新的 `real-data.js` 怎麼上線**（爬蟲的 commit 也會被擋）。候選做法（都是推論，還沒驗證）：
  - Brian 的專案開一個 Vercel Deploy Hook，爬蟲 push 完呼叫它觸發部署。
  - 之後 AI agent 需要雲端排程時，改用 Vercel Cron，順便取代 Aaron 那台 Mac 上的排程。
- **Redis 之後要不要換成 Brian 自己的**：比賽期間共用 Aaron 的就好；他如果刪掉，兩個網站都會壞。
- Preview 環境要不要也設環境變數（設了的話，每個分支的預覽網址也會連到正式資料庫）。
