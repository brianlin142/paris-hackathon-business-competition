# 計畫：聊天紀錄與檔案的跨電腦同步

> 來源：`docs/changes/README變更_20261127_聊天與檔案同步.md`（F28–F32、R11、R12、測試 CS01–CS09）。進度記在 [PROGRESS.md](../PROGRESS.md)。

## 1. 重現結果（2026-11-27）

線上網站的 Function log 沒查（線上登入示範帳號被權限擋下，見 PROGRESS），改在本機用真的 `api/sync.js`（記憶體資料庫）模擬：

- A 在「檔案」頁上傳 3 個 1.4MB 的 PDF → 每筆 data URL 約 1.87M 字元，`api/sync.js` 都收（單筆上限 2,097,152 字元）。
- B（新電腦）第一次 `sync?since=0`：回應 **5.60MB**，超過 Vercel Function 的回應上限 4.5MB。線上會失敗，`js/sync.js` 的 `tick()` 吞掉錯誤，B 永遠拉不到東西（**原因 2 成立**）。
- A 自己這台：3 個檔案在 `radar-library-uploads-v1` 已用 5.87M 字元，超過瀏覽器約 5M 字元的 localStorage 上限。`js/collab.js` 的 `store()` 寫入失敗只跳 toast，訊息沒存進本機；`js/sync.js` 的 `localItems()` 從 localStorage 讀，所以訊息也沒送到伺服器（**原因 1 成立**）。
- 另外發現：別人的檔案經 `pull()` 合併進來時，也會塞滿**其他人**的 localStorage（`apply()` 寫 `radar-library-uploads-v1`），所以一個人上傳大檔，全隊的聊天都會壞。
- 原因 3（聊天附件只在 IndexedDB）是已知限制。

## 2. 做法

### 伺服器
1. **新增 `api/files.js`**（對外 `/api/v1/files/...`，`vercel.json` 加 rewrite，`dev-server.js` 加路由）：
   - `GET status` → `{ enabled, mode, max_bytes }`
   - `POST token` `{ id?, name, size, type, scope: "library"|"chat" }` → 登入檢查、大小檢查（10MB，工程預設）→ Blob 模式回 `{ mode:"blob", pathname, token }`（`generateClientTokenFromReadWriteToken`，10 分鐘有效、`allowOverwrite`、不加亂數後綴，路徑 `scope/id/檔名`，重跑不會多一份）；記憶體模式回 `{ mode:"memory", upload_url }`。
   - 記憶體模式（`ACCT_MEMORY=1` 而且沒有 `BLOB_READ_WRITE_TOKEN`）：`PUT put?path=` 收檔、`GET raw?path=` 下載。
   - `POST delete` `{ id }` → 只有上傳者或主管能刪「檔案」頁的上傳；刪 Blob 裡的檔案。
   - 沒有 `BLOB_READ_WRITE_TOKEN`（也不是記憶體模式）時回 503 `not_configured`。
2. **新增 `api/_files/blob.js`**：Blob 與記憶體兩種實作的薄包裝（`configured`、`mode`、`clientToken`、`memPut`、`memGet`、`remove`）。
3. **`api/sync.js`**：
   - `pull()` 分批：依（版本號、集合、編號）排序，每批最多 500 筆或 1MB（工程預設），回 `{ ver, after, more }`；前端帶 `since` 與 `after` 接著拉。
   - 回應不含檔案內容：`library_uploads` 拿掉 `b64`。
   - 寫入時拒絕 data URL（R12）；`library_uploads` 單筆上限從 2MB 降到 200KB（只放中繼資料和預覽）。
   - 把寫入邏輯抽成 `writeItems(uid, items)` 並匯出，之後 AI agent 可以在伺服器端直接寫（README 變更第 8 節）。

### 前端
4. **新增 `js/files.js`**：`R.files`：`status`、`upload(file, { scope, id })`（Blob 模式用 CDN 載入 `@vercel/blob@2.9.0` 的 client `put`）、`remove(id)`、`migrate()`（F31）。
5. **`js/sync.js`**：
   - 聊天資料改經 `R.collab._load()`／`_store()`（記憶體優先，localStorage 只當快取；寫不進去時照樣同步）。
   - `pushNow(items)`：送出訊息時直接寫伺服器，成功才算送出。`flush()`：任務等變動立刻推送。
   - `_` 開頭的欄位只留在本機（例如 `_pending`）；`library_uploads` 推送時拿掉 `b64`。
   - `pull()` 迴圈拉到 `more:false`。本機快取被清掉時（快取標記對不上）自動從 `since=0` 重拉。
   - 狀態 `R.sync.status()` 與 `syncstatus` 事件：本機模式、同步中、已同步、離線（N 則待送出）、錯誤；錯誤不再默默吞掉。
6. **`js/collab.js`**：送出訊息先標 `_pending`，伺服器成功才拿掉；失敗顯示「未送出」與「重試」。附件在伺服器模式上傳到 Blob（訊息只存中繼資料與網址），本機模式維持 IndexedDB。聊天室上方顯示同步狀態（F32）。
7. **`js/library.js`**：伺服器模式上傳到 Blob、紀錄只存網址與預覽（預覽限制大小）；沒設定 Blob 時上傳鈕顯示「檔案儲存還沒設定」；刪除時一併刪 Blob。本機模式維持 data URL。
8. **搬移（F31）**：登入伺服器帳號後先跑 `R.files.migrate()`，把本機的 data URL 檔案與 IndexedDB 附件傳到 Blob，成功後刪掉本機內容；沒設定 Blob 時跳過，但本機的檔案內容不再推上伺服器。

### 測試與文件
9. **新增 `tools/test_files.mjs`**（CS01–CS09）：用 `vm` 載入真的 `js/collab.js`、`js/sync.js`、`js/files.js`，`fetch` 直接接到 `api/*.js`（記憶體資料庫＋記憶體 Blob），localStorage 用有容量上限的假實作。加進 CLAUDE.md 第 6 條。
10. `部署說明.md`：Vercel Blob 的設定步驟（請 Aaron 在他的帳號操作）。`.env.example` 加 `BLOB_READ_WRITE_TOKEN`。ARCHITECTURE 第 2–7 節同步更新。

## 3. 工程預設（要跟 Brian 討論）

| 項目 | 預設 |
|---|---|
| 檔案儲存 | Vercel Blob，`access: public`（網址難猜但知道就能下載） |
| 單檔上限 | 10MB |
| 單次同步回應 | 500 筆或 1MB |
| 上傳權杖有效期 | 10 分鐘 |
| 「檔案」頁紀錄單筆上限 | 200KB（含預覽） |
| Excel／CSV 預覽 | 每個工作表最多 200 列、30 欄，最多 5 個工作表，總長度超過 150KB 就不存預覽 |

## 4. 限制

- 沒有真的 Vercel Blob 環境可以測：Blob 模式的上傳（CDN 的 client `put`）只能等 Aaron 開好 Blob 後在線上驗證；測試用記憶體實作。
- 舊版上傳（data URL）在 Blob 設定好、上傳者的瀏覽器跑過搬移之前，別人下載不到。
