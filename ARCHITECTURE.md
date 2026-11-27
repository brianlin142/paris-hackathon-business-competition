# ARCHITECTURE：市場數據整合系統

原生 JS 單頁網站＋3 支 Vercel Function（AI 代理、帳號、團隊共享），資料來自另一個 repo 的爬蟲匯出的靜態檔 `real-data.js`。

- 最後更新：2026-11-27
- 對應 commit：`c0eae5e`（本文件依這個 commit 的程式寫成）
- 更新規則見文末。產品規格看 [README.md](README.md)，進度看 [PROGRESS.md](PROGRESS.md)。

## 1. 鳥瞰

```
 瀏覽器（index.html＋*.js，hash 路由）
   │  localStorage／sessionStorage／IndexedDB（快取與個人資料）
   │
   ├─ GET/POST /api/ai ───────────────→ api/ai.js ──→ Ollama Cloud（優先）／Anthropic Claude（備用）
   ├─ /api/v1/...（vercel.json 轉成 /api/acct?p=）→ api/acct.js ─┐
   └─ /api/v1/shared/...（轉成 /api/sync?p=）──→ api/sync.js ───┴→ api/_acct/store.js ──→ Upstash Redis（REST）

 爬蟲 repo（insurance-intel／Market-Insight-Platform，不在本 repo）
   └─ scripts/update_radar.py（本機 launchd，每天 08:00、18:00）──→ 產生 real-data.js ──→ git push ＋ npx vercel deploy --prod
```

| 元件 | 技術與版本 | 位置 |
|---|---|---|
| 網頁 | 原生 HTML／CSS／JavaScript（無打包工具），手寫 SVG 圖表 | 根目錄 `index.html`、`*.js`，`js/` |
| 按需載入的函式庫 | SheetJS 0.18.5、PptxGenJS 3.12.0、Mermaid 11.4.1、pdf.js 3.11.174（CDN） | `core.js` 的 `R.LIB`、`js/library.js` |
| AI 代理 | Vercel Function，Node.js ≥20，`@anthropic-ai/sdk` ^0.131.0，NDJSON 串流 | `api/ai.js` |
| 帳號 API | Vercel Function，scrypt 密碼雜湊、HMAC 簽章 token | `api/acct.js` |
| 團隊共享 API | Vercel Function，版本號增量同步 | `api/sync.js` |
| 資料庫存取 | Upstash Redis REST（沒設定時可用記憶體 `ACCT_MEMORY=1`） | `api/_acct/store.js` |
| 本機開發伺服器 | Node.js `http`，模擬 Vercel 的路由，沒有金鑰時把 AI 轉給正式站 | `dev-server.js` |
| 模擬資料產生器 | Python 3 標準函式庫 | `mock_data/` |
| 資料翻譯工具 | Node.js 腳本，呼叫 AI | `tools/translate-data.mjs` |
| 爬蟲與 AI 判讀 | Python（另一個 repo） | 不在本 repo |

## 2. 目錄地圖

排除 `.git/`、`node_modules/`、`.vercel/`、`__pycache__/`、`tools/screenshots/`（都在 `.gitignore`）。下面的樹由 `scripts/check_architecture.py` 檢查。

```
.
├── .vscode/              VS Code 設定（讓 Claude Code 不套用 .gitignore）
├── api/                  Vercel Function：ai.js（AI 代理）、acct.js（帳號）、sync.js（團隊共享）
│   └── _acct/            Redis 存取層 store.js（底線開頭，Vercel 不當成 API 路徑）
├── assets/               靜態檔
│   ├── brand/            logo.svg
│   └── library/          「檔案」頁的 12 個模擬內部檔案（xlsx、docx、csv），任何人知道網址都能下載
├── docs/                 正式版後端（Supabase＋FastAPI）交接規格：backend-spec.md、auth-spec.md
├── js/                   新版頁面、共用元件、資料層、i18n、同步
├── mock/                 mock-db.js（window.MOCK_DB，前端資料層的表；由 real-db.js 換成真實資料）
├── mock_data/            模擬資料 CSV 與產生腳本（Python），README.md 說明 demo 異常 A1–A4
├── scripts/              文件檢查：check_architecture.py
└── tools/                測試（test_*.js／.mjs）與資料翻譯工具 translate-data.mjs
```

**重要檔案**

| 檔案 | 用途 |
|---|---|
| `index.html` | 唯一的頁面：CSS、頁首、登入畫面，以及所有 `<script>` 的載入順序（順序有依賴，見第 4 節流程 A） |
| `core.js` | 全站核心 `window.R`：狀態（localStorage `radar-state-v1`）、工具、AI（`R.AI.run`）、匯出（`R.exportXLSX`、`R.exportPPTX`）、路由 `R.ROUTES`、主選單 `R.NAV`、全站搜尋 |
| `auth.js` | 登入、密碼、權限、個人帳戶資料 `R.acct`；伺服器模式或本機模式 |
| `boot.js` | 啟動、頂部工具列（通知、帳戶選單、AI 設定） |
| `charts.js` | 手寫 SVG 圖表與 tooltip |
| `data.js` | `window.RADAR_DATA` 骨架：公司名單、險種、分類、團隊成員 |
| `real-data.js` | 爬蟲 repo 自動產生的真實資料 `window.REAL_DATA`（約 1MB），**不可手改** |
| `real-data-en.js` | `tools/translate-data.mjs` 產生的資料英文 `window.I18N_DATA_EN`，譯文可手改 |
| `real-merge.js` | 把 `REAL_DATA` 併進 `RADAR_DATA`，拿掉所有模擬商品、新聞、數字 |
| `real-db.js` | 把 `MOCK_DB` 的每張表換成真實資料（新版頁面讀這個） |
| `views-intel.js` | 新聞動態 `#intel`、法規動態 `#regs`、情報詳細 |
| `views-product.js` | 商品資料庫舊版元件、商品詳細、競品比較（`#rates` 已轉到市場數據） |
| `views-market.js` | 市場數據 `#market`、競爭公司 `#companies` |
| `views-ai.js` | AI 研究助理 `#assistant` |
| `views-system.js` | 追蹤與通知 `#watch`、後台管理 `#admin`、AI 可信度 `#trust`、Demo 導覽 `R.tour` |
| `js/api.js` | 新版頁面唯一的資料入口 `window.API`；`USE_MOCK: true`（讀 `MOCK_DB`），預留 Supabase／FastAPI |
| `js/roles.js` | 6 個角色的設定 `window.ROLE_CONFIG` |
| `js/components.js` | 共用元件 `window.UI`（事件卡、KPI、戰場燈號、交辦、AI 報告） |
| `js/home.js` | 首頁 `#home` |
| `js/pages.js` | `#event`、`#products`、`#product`、`#compare` |
| `js/account.js` | 個人帳戶 `#account` |
| `js/collab.js` | 團隊協作 `#collab`，資料層 `R.collab` |
| `js/task-refs.js` | 任務的「相關資料」（AI 挑站內連結，退回關鍵字比對） |
| `js/chartlab.js` | AI 製圖助手 `#chartlab` |
| `js/library.js`、`js/library-data.js` | 「檔案」頁 `#library`；清單由 `mock_data/build_library.py` 產生 |
| `js/sync.js` | 團隊共享資料的背景同步 `R.sync` |
| `js/i18n.js`、`js/i18n-en.js`、`js/i18n-en-legacy.js`、`js/i18n-data-en.js` | 介面語言與英文字典 |
| `js/mock-summaries.js` | 新聞與法規重點摘要的備援文字（爬蟲有摘要時優先用爬蟲的） |
| `dev-server.js` | 本機開發伺服器（`npm run dev`，不部署，`.vercelignore`） |
| `vercel.json` | `/api/v1/shared/*` → `api/sync`、`/api/v1/*` → `api/acct`；`api/ai.js` 最長 300 秒 |
| `data-live.js`、`live.js` | **停用**：舊版爬蟲（Market-Insight-Platform `web/export_radar.py`）的匯出與合併，`index.html` 沒有載入 |
| `部署說明.md` | 部署、登入、帳號系統、同步、自動更新的操作說明（不部署） |

## 3. 資料與儲存

儲存方式有四種：**Upstash Redis**（伺服器）、**靜態資料檔**（JS 檔，隨網站部署）、**瀏覽器儲存**、**檔案**（`assets/library/`）。沒有關聯式資料庫。

### 3.1 Upstash Redis（`api/_acct/store.js`）

值全部是 JSON 字串。

| 鍵 | 用途 | 重要欄位 | 由誰寫入 |
|---|---|---|---|
| `acct:user:{id}` | 帳號 | `user_id`、`name`、`email`、`role`、`perm`、`pw`（scrypt 雜湊）、`logins[]`（最近 10 筆）、偏好 | `api/acct.js` |
| `acct:email:{email}` | Email → 帳號編號 | — | `api/acct.js` |
| `acct:ids` | 帳號編號清單 | — | `api/acct.js` |
| `acct:audit` | 稽核紀錄（最近 500 筆） | `ts`、`actor`、`action`、`target`、`before`、`after` | `api/acct.js` |
| `acct:lock:{email}` | 登入失敗計數與鎖定 | `n`、`until` | `api/acct.js` |
| `acct:seeded` | 示範帳號 u1–u6 是否已建立 | — | `api/acct.js` |
| `shared:ver` | 團隊共享的遞增版本號 | — | `api/sync.js` |
| `shared:{集合}` | 每個集合一個 hash，欄位＝項目編號 | `u`（更新時間 ms）、`ver`、`by`、`d`（內容） | `api/sync.js` |

`shared:{集合}` 的集合（`api/sync.js` 的 `COLLS`）：

| 集合 | 內容 | 誰看得到 | 單筆上限 |
|---|---|---|---|
| `collab_msgs` | 群組與私訊訊息 | 群組所有人；私訊只有雙方 | 60KB |
| `collab_tasks` | 任務（指派、提交、退回） | 指派人和被指派的人 | 60KB |
| `collab_members` | 團隊成員 | 所有人 | 60KB |
| `collab_reads` | 聊天已讀位置 | 只有本人 | 60KB |
| `charts` | AI 製圖助手的團隊圖表庫 | 所有人 | 60KB |
| `chart_uploads` | 製圖助手上傳的 Excel／CSV 資料集 | 所有人 | 700KB |
| `comments` | 新聞等項目與圖表的留言 | 所有人 | 60KB |
| `library_uploads` | 「檔案」頁使用者上傳的檔案 | 所有人 | 2MB |

### 3.2 靜態資料檔

| 檔案 | 全域變數 | 內容 | 由誰產生 |
|---|---|---|---|
| `real-data.js` | `window.REAL_DATA` | 見下表 | 爬蟲 repo `scripts/export_radar.py`（經 `update_radar.py`） |
| `real-data-en.js` | `window.I18N_DATA_EN` | 爬蟲資料的英文（key＝中文原文） | `tools/translate-data.mjs` |
| `data.js` | `window.RADAR_DATA` | 公司、險種（`inv`／`par`／`mort`／`usd`）、分類、團隊成員 | 手寫 |
| `mock/mock-db.js` | `window.MOCK_DB` | 依 `docs/backend-spec.md` 的資料表（見下表） | `mock_data/build_mock_db.py` |
| `js/library-data.js` | `window.LIBRARY_FILES` | 「檔案」頁的清單與預覽 | `mock_data/build_library.py` |
| `mock_data/*.csv` | — | `banks.csv`、`self_products.csv`、`bank_sales.csv`、`customer_segments.csv`（全部 `is_mock=true`） | `mock_data/generate_mock.py` |
| `data-live.js` | `window.RADAR_LIVE` | 停用（沒有被載入） | 舊版爬蟲 |

`window.REAL_DATA` 的區塊（快照 2026-10-26 12:49）：

| 區塊 | 內容 |
|---|---|
| `meta` | `snapshot_at`、`today`、`self_company`、`counts` |
| `products` | 376 張商品（`id`、`co`、`name`、`line`、`sub`、`cur`、`launch`、`status`…） |
| `news` | 新聞與爬蟲比對產生的情報 |
| `regs` | 法規異動、函釋、草案預告 |
| `market` | `supply`、`demand`、`companies`、`fx_share`、`macro`、`audience` |
| `shelf` | 銀行上架清單 |
| `rates` | 各公司宣告利率 |
| `sources` | 資料來源與最後抓取時間（後台「資料來源」用） |

`window.MOCK_DB` 的表（`real-db.js` 執行後的內容）：

| 表 | 用途 | `real-db.js` 之後 |
|---|---|---|
| `meta` | 產生時間 | — |
| `companies` | 公司 | 真實資料 |
| `products` | 商品 | 真實資料 |
| `product_versions` | 商品規格快照 `specs` | 真實資料 |
| `declared_rates` | 宣告利率序列 | 真實資料 |
| `events` | 所有情報都是事件（`type`、`importance`、`roles[]`、`sources`、`is_mock`） | 真實資料 |
| `market_stats` | 市場統計 | 真實資料 |
| `banks` | 銀行 | 真實資料 |
| `bank_sales` | 銀行月銷量（模擬） | 清空 |
| `customer_segments` | 客群輪廓（模擬） | 清空 |
| `premium_samples` | 保費試算樣本 | 清空 |
| `fund_lineups` | 投資標的清單 | 清空 |
| `handoffs` | 跨部門交辦 | 指向真實事件的示範交辦 |
| `ai_reports` | 週報、比較、battle card | 依真實事件以規則產生 |
| `profiles` | 使用者與角色 | 示範資料 |

### 3.3 瀏覽器儲存

| 鍵 | 種類 | 內容 | 寫入的程式 |
|---|---|---|---|
| `radar-state-v1` | localStorage | 全站狀態（收藏、留言、稽核、AI 用量、本機帳號）；`:code` 團隊密碼、`:last`、`:lock` | `core.js`、`auth.js` |
| `radar-state-v1:session` | sessionStorage／localStorage | 登入狀態（沒勾「記住我」時放 sessionStorage） | `auth.js` |
| `radar-collab-v1` | localStorage | 團隊協作的訊息、任務、成員（同步的快取） | `js/collab.js` |
| `radar-charts-v1` | localStorage | 製圖助手圖表庫與留言 | `js/chartlab.js` |
| `radar-chartlab-uploads-v1` | localStorage | 製圖助手上傳的資料集 | `js/chartlab.js` |
| `radar-library-uploads-v1` | localStorage | 「檔案」頁上傳的檔案 | `js/library.js` |
| `radar-sync-v1:` | localStorage | 同步版本號與上次同步的紀錄（依帳號） | `js/sync.js` |
| `radar-task-refs-v3` | localStorage | 任務「相關資料」的 AI 結果快取 | `js/collab.js`（`js/task-refs.js` 用） |
| `radar-ai-model` | localStorage | 使用者選的模型 | `core.js` |
| `radar-lang` | localStorage | 介面語言 | `js/i18n.js` |
| `radar-theme` | localStorage | 淺色／深色 | `auth.js` |
| `radar-market-open` | localStorage | 市場數據展開了哪些分類 | `views-market.js` |
| `demo_role` | localStorage | 示範角色切換 | `js/roles.js` |
| `mock_banner_closed` | localStorage | 是否關掉模擬資料橫幅 | `js/components.js` |
| `radar-files` | IndexedDB | 聊天室附件檔案（**只在傳送者的電腦**） | `js/collab.js` |

### 3.4 外部資料來源（都由爬蟲 repo 抓取）

各壽險公司官網商品條款（法巴、國泰、富邦、凱基、台灣人壽）；兆豐、華南、永豐銀行官網保險商品上架清單；國泰、保誠、凱基、台灣人壽、南山官網宣告利率；金管會新聞稿、法規草案預告、裁罰；保發中心法規異動與函釋；保發中心保費收入（104113）、保險局公司指標（7191）；新聞 RSS（中央社、自由時報、經濟日報）；FRED（美債殖利率等）；行政院主計總處（政府資料開放平臺 6019、9663）；聯徵中心房貸、國發會人口。

### 3.5 刻意不存的資料

- 法巴或銀行的真實內部資料、真實客戶資料（競賽限制）。
- 密碼明文：伺服器只存 scrypt 雜湊；本機模式存 SHA-256 雜湊。
- AI 金鑰：只在 Vercel 環境變數；團隊密碼只存在使用者自己的瀏覽器。
- 銀行銷量、客群輪廓、保費樣本、投資標的：沒有公開來源，`real-db.js` 清空。

## 4. 主要流程

**A. 打開網站到看到首頁**
1. `index.html` 依序載入：`mock/mock-db.js` → `js/api.js` → `js/roles.js` → `js/i18n*.js` → `js/components.js` → `data.js` → `real-data.js` → `real-data-en.js` → `real-merge.js`（真實資料併進 `RADAR_DATA`）→ `real-db.js`（真實資料換掉 `MOCK_DB`）→ `js/mock-summaries.js` → `core.js` → `charts.js` → `views-*.js` → `js/home.js` … `js/sync.js` → `auth.js` → `boot.js`。
2. `auth.js` 呼叫 `GET api/v1/auth/status`（`vercel.json` 轉到 `api/acct.js`）：`enabled:true` 走伺服器帳號，否則本機模式。
3. 登入後 `core.js` 的 `R.route()` 依 hash 呼叫 `R.ROUTES[頁面]`；首頁是 `js/home.js` 的 `R.ROUTES.home`，透過 `window.API.getHome(role)`（`js/api.js`）取資料。

**B. 每日資料更新（爬蟲 repo → 網站）**
1. 爬蟲 repo：`scripts/schedule_radar.sh` 安裝的 launchd 每天 08:00、18:00 執行 `scripts/update_radar.py --push`。
2. 爬取 → 解析 → AI 判讀 → `scripts/export_radar.py` 寫出本 repo 的 `real-data.js`。
3. 本 repo 在 `main` 分支時才 commit（只 commit `real-data.js`）、push，再 `npx vercel deploy --prod`。
4. 英文：手動執行 `node tools/translate-data.mjs`，寫進 `real-data-en.js`（自動更新還沒串這一步）。

**C. AI 呼叫**
1. 頁面呼叫 `R.AI.run({feature, prompt, tier, …})`（`core.js`）。
2. 已連線時經 `window.API.chat`（`js/api.js`）`POST api/ai`，header 帶 `x-access-code`（團隊密碼）。
3. `api/ai.js`：`authorized()` 驗證團隊密碼 → `buildMessages()` 檢查格式 → 有 `OLLAMA_API_KEY` 走 `ollamaStream()`（依 `tier` 或使用者選的模型挑模型，有圖片時用讀圖模型），否則用 Anthropic SDK 串流 → 回傳 NDJSON。
4. 沒連線、沒密碼或伺服器沒有金鑰時，`R.AI.run` 改用各功能的示範回覆。
5. 本機：`dev-server.js` 沒有金鑰時把 `/api/ai` 轉給正式站。

**D. 團隊共享同步**
1. `js/collab.js`、`js/chartlab.js`、`js/library.js` 寫 localStorage，發出 `collabchange`／`syncdirty` 事件。
2. `js/sync.js` 比對上次同步的紀錄，把有變的項目 `POST api/v1/shared/push`（轉到 `api/sync.js` 的 `push()`）；伺服器用 `allowed()` 檢查不能冒名，後寫的贏。
3. 定期 `GET api/v1/shared/sync?since=<ver>`（團隊協作頁 8 秒、其他頁 30 秒）→ `pull()` 只回 `visible()` 允許的項目 → 合併進本機並重畫畫面。

**E. 並排比較**
1. `#products`（`js/pages.js`）勾 2–4 張 → `#compare?ids=…`。
2. `window.API` 取商品與 `marketPeers`（`js/api.js`，資料是 `real-db.js` 換過的 `MOCK_DB`）→ 差異欄位標底色、規格定位與機制矩陣。
3. 按「AI 比較分析」才呼叫流程 C。

## 5. 設定與外部服務

**環境變數**（只寫名稱；`.env.example` 只列了前兩個）

| 名稱 | 用途 | 用在 |
|---|---|---|
| `OLLAMA_API_KEY` | Ollama Cloud 金鑰（設了就優先用 Ollama） | `api/ai.js`、`tools/translate-data.mjs` |
| `ACCESS_CODE` | 團隊密碼（AI 功能要輸入） | `api/ai.js` |
| `ANTHROPIC_API_KEY` | Claude 金鑰（備用） | `api/ai.js`、`tools/translate-data.mjs` |
| `OLLAMA_MODEL`、`OLLAMA_MODEL_QUICK`、`OLLAMA_MODEL_VISION` | 覆寫報告／短任務／讀圖模型 | `api/ai.js` |
| `OLLAMA_MODELS` | 覆寫使用者可選的模型清單（`id\|名稱\|說明,…`） | `api/ai.js` |
| `KV_REST_API_URL`、`KV_REST_API_TOKEN`（或 `UPSTASH_REDIS_REST_URL`、`UPSTASH_REDIS_REST_TOKEN`） | Upstash Redis | `api/_acct/store.js` |
| `AUTH_SECRET` | token 簽章密鑰 | `api/acct.js` |
| `ACCT_MEMORY` | `1`＝用記憶體代替 Redis（測試用） | `api/_acct/store.js`、`api/acct.js` |
| `AI_PROXY` | 本機沒有金鑰時 AI 轉發的網址；`off` 關閉 | `dev-server.js` |
| `PORT` | 本機開發伺服器埠號（預設 3000） | `dev-server.js` |

**外部 API**：Ollama Cloud `https://ollama.com/api/chat`；Anthropic Messages API（模型 `claude-opus-5-5`，`server-side-fallback-2026-07-01` beta）；Upstash Redis REST；CDN（cdnjs、jsdelivr）。

**部署**：Vercel 專案 `product-intel-radar`（jousinliaaron1224 的帳號），網址 <https://product-intel-radar-taupe.vercel.app>。用 `npx vercel deploy --prod` 從本機部署（Hobby 方案不能加協作者）。`.vercelignore` 排除 `dev-server.js`、`部署說明.md`、`.env*`。詳細步驟見 [部署說明.md](部署說明.md)。

## 6. 規則在哪裡強制

規則內容見 [README.md 第 5 節](README.md#5-規則架構上不能違反的事)。

| 規則 | 強制它的程式 | 測試 |
|---|---|---|
| R1 金鑰不進前端、不進 repo | `api/ai.js` 從環境變數讀金鑰；`.gitignore` 排除 `.env*`；`dev-server.js` 擋 `.env` 路徑 | 無 |
| R2 只顯示真實資料；模擬檔案要標示、不進 AI | `real-merge.js`、`real-db.js` 清掉模擬資料；`js/library.js` 標「模擬資料」 | 無 |
| R3 AI 只根據資料庫回答 | `views-ai.js` 的 `RULES()`（`R.assistantRules`，`js/collab.js` 的 @AI 也用）；`js/chartlab.js` 檢查 AI 計畫，不合格當「找不到」 | 無 |
| R4 只透過自己的 AI 伺服器 | `js/api.js` 的 `chat` → `api/ai` | 無 |
| R5 沒有後端也能用 | `auth.js`（`auth/status` 回 `enabled:false` 時用本機模式）；`core.js` 的 `R.AI.run` 示範回覆；`api/acct.js` 的 `enabled()` | `tools/test_acct.mjs` |
| R6 伺服器端再檢查 | `api/acct.js` 的 `pwProblem()`、`checkFields()`、`needAdmin()`；`api/sync.js` 的 `allowed()`、`visible()` | `tools/test_acct.mjs`、`tools/test_sync.mjs` |
| R7 自動產生的檔案不手改 | 只有檔頭註解 | 無 |
| R8 新版頁面只透過 `window.API` | `js/api.js` 的 `route()`（慣例，沒有強制） | `tools/test_api.js` |
| R9 模擬資料標 `is_mock` | `mock_data/generate_mock.py`、`build_mock_db.py`；`js/components.js` 的模擬資料橫幅 | 無 |
| R10 介面文字用 `I18N.t` | `js/i18n.js`（慣例，沒有強制） | 無 |
| 文件規則：目錄與資料表都寫進本文件 | — | `scripts/check_architecture.py` |

## 7. 測試

沒有測試框架、沒有 CI，`package.json` 也沒有 `test` 指令；每個測試是獨立的 Node 腳本，不需要網路、不需要 `npm install`。

| 指令 | 測什麼 |
|---|---|
| `node tools/test_api.js` | `js/api.js` 在 mock 模式下的輸出 |
| `node tools/test_acct.mjs` | 帳號 API 的錯誤碼與驗收項目（記憶體資料庫，62 項） |
| `node tools/test_sync.mjs` | 團隊共享的權限與同步規則（記憶體資料庫，27 項） |
| `python3 scripts/check_architecture.py` | 本文件的目錄地圖與第 3 節是否跟 repo 一致 |
| `node tools/translate-data.mjs --check` | 還缺幾筆英文（不呼叫 AI） |

本機手動測試：`npm run dev` → <http://localhost:3000>；要測伺服器帳號模式：`ACCT_MEMORY=1 npm run dev`。

---

**更新規則**：新增、刪除、改名或搬移資料夾或重要檔案；資料表、欄位或資料檔格式改變；新增外部服務或環境變數；主要流程經過的檔案改變。以上任一情況，都要在**同一個 commit** 更新 ARCHITECTURE.md，並更新開頭的日期和 commit。只改函式內部的邏輯，不用更新。
