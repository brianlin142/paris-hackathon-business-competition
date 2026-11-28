# ARCHITECTURE：市場數據整合系統

原生 JS 單頁網站＋6 支 Vercel Function（AI 代理、AI agent、帳號、團隊共享、檔案、知識庫），資料來自另一個 repo 的爬蟲匯出的靜態檔 `real-data.js`。

- 最後更新：2026-11-27
- 對應 commit：`5efa4a3`（部署說明：Blob 新版畫面）之後的「知識庫用真資料建置的修正」這個 commit
- 更新規則見文末。產品規格看 [README.md](README.md)，進度看 [PROGRESS.md](PROGRESS.md)。
- 目標：只讀 README、PROGRESS、ARCHITECTURE 就能知道程式的最新狀況。

## 1. 鳥瞰

```
 瀏覽器（index.html＋*.js，hash 路由）
   │  localStorage／sessionStorage／IndexedDB（快取與個人資料）
   │
   ├─ GET/POST /api/ai ──────────────────────────→ api/ai.js ──→ api/_ai/providers.js ──→ 依 AI_PROVIDERS 順序：Gemini → Groq → Ollama Cloud → Claude（前一家失敗自動換）
   ├─ /api/v1/...（vercel.json 轉成 /api/acct?p=）────→ api/acct.js ─┐
   ├─ /api/v1/shared/...（轉成 /api/sync?p=）─────────→ api/sync.js ─┼→ api/_acct/store.js ──→ Upstash Redis（REST，中繼資料）
   ├─ /api/v1/files/...（轉成 /api/files?p=）─────────→ api/files.js ┘→ api/_files/blob.js ──→ 發上傳權杖、刪檔
   └─ 用權杖直接上傳檔案（js/files.js，CDN 的 @vercel/blob client）──────────────────────→ Vercel Blob（檔案本體）

 爬蟲 repo（insurance-intel／Market-Insight-Platform，不在本 repo）
   └─ scripts/update_radar.py（本機 launchd，每天 08:00、18:00）──→ 寫出 real-data.js ──→ git push ＋ npx vercel deploy --prod
```

| 元件 | 技術與版本 | 位置 | 負責什麼 |
|---|---|---|---|
| 網頁 | 原生 HTML／CSS／JavaScript（無打包工具、無框架），手寫 SVG 圖表 | 根目錄 `index.html`、`*.js`，`js/` | 所有畫面、路由、本機狀態、示範回覆 |
| 按需載入的函式庫 | SheetJS 0.18.5、PptxGenJS 3.12.0、Mermaid 11.4.1、pdf.js 3.11.174（CDN） | `core.js` 的 `R.LIB`、`R.loadScript`；`js/library.js` | Excel 匯出與讀取、PPT 匯出、流程圖、PDF 預覽 |
| AI 代理 | Vercel Function，Node.js ≥20，NDJSON 串流 | `api/ai.js` | 藏金鑰、驗證團隊密碼、檢查訊息格式、串流回傳 |
| 模型出口（F42） | Gemini、Groq 走 OpenAI 相容的 chat completions（SSE 串流）；Ollama Cloud 走原生 `/api/chat`；Claude 走 `@anthropic-ai/sdk` ^0.131.0 | `api/_ai/providers.js` | 供應商順序、挑模型、失敗自動換下一家、工具呼叫、記錄供應商／模型／token／耗時 |
| 帳號 API | Vercel Function，scrypt 密碼雜湊、HMAC 簽章 token | `api/acct.js` | 登入、個人資料、改密碼、管理員改權限與重設密碼、稽核 |
| 團隊共享 API | Vercel Function，版本號增量同步 | `api/sync.js` | 聊天、任務、成員、圖表、上傳檔案、留言的跨電腦同步與可見範圍 |
| 資料庫存取 | Upstash Redis REST（沒設定時可用記憶體 `ACCT_MEMORY=1`） | `api/_acct/store.js` | GET／SET／HASH／INCR 的薄包裝 |
| 檔案 API | Vercel Function | `api/files.js` | 檔案上傳權杖（10MB 上限）、刪「檔案」頁上傳、記憶體模式的上傳與下載 |
| 檔案儲存 | Vercel Blob（`@vercel/blob` 2.9.0；`access: public`）；沒設定時可用記憶體 `ACCT_MEMORY=1` | `api/_files/blob.js`、`js/files.js` | 聊天附件與「檔案」頁上傳的檔案本體 |
| 本機開發伺服器 | Node.js `http` | `dev-server.js` | 提供靜態檔、模擬 Vercel 路由、沒有金鑰時把 AI 轉給正式站 |
| 模擬資料產生器 | Python 3 標準函式庫（固定 seed） | `mock_data/` | 銀行銷量與客群 CSV、`mock/mock-db.js`、「檔案」頁的模擬檔案 |
| 資料翻譯工具 | Node.js 腳本 | `tools/translate-data.mjs` | 把 `real-data.js` 新進的中文送 AI 翻成英文 |
| 文件檢查 | Python 3 標準函式庫 | `scripts/check_architecture.py` | 檢查本文件跟 repo 一致；`.env`、`kb/data/` 沒被 git 追蹤 |
| 秘密設定 | 根目錄 `.env`（不進 git；`npm run dev` 用 `--env-file-if-exists` 讀）＋ `.env.example`（名稱範本）＋ `.claude/settings.json`（Claude Code 不能讀 `.env`） | `tools/check_env.mjs` | 只回報每個名稱已填／未填，不印值 |
| 爬蟲與 AI 判讀 | Python（另一個 repo） | 不在本 repo | 爬取、解析、AI 判讀、匯出 `real-data.js`、排程 |

## 2. 目錄地圖

列出 git 追蹤的每一個資料夾和檔案，第一欄是完整路徑（`scripts/check_architecture.py` 靠這欄比對）。不在 git 的：`node_modules/`、`.env`（秘密設定檔，F36）、`.vercel/`、`__pycache__/`、`tools/screenshots/`、`kb/data/`（本機知識庫資料，R16；資料夾還沒建）、`.claude/settings.local.json`（個人設定，目前沒有）。

```
.
├── .claude/          Claude Code 專案設定（禁止讀 .env）
├── .vscode/          VS Code 設定
├── agent/            AI agent 的工具註冊表與 skills（SKILL.md）
├── api/              Vercel Function
│   ├── _acct/        Redis 存取層、版本
│   ├── _agent/       agent 執行迴圈、skill 載入、參數驗證、查證
│   ├── _ai/          模型出口（Gemini、Groq、Ollama、Claude）
│   ├── _kb/          知識庫檢索（讀 kb/data/kb.db）
│   └── _files/       檔案儲存（Vercel Blob）
├── assets/           靜態檔
│   ├── brand/        Logo
│   └── library/      「檔案」頁的模擬內部檔案
├── docs/             正式版後端交接規格
├── js/               新版頁面、共用元件、資料層、i18n、同步
├── mock/             前端資料層的表（MOCK_DB）
├── mock_data/        模擬資料 CSV 與產生腳本
├── scripts/          文件檢查
├── kb/               知識庫（Python；只在 Brian 的電腦建置，資料在 kb/data/，不進 git）
└── tools/            測試與資料翻譯工具
```

### 2.1 根目錄

| 路徑 | 用途 | 重點 |
|---|---|---|
| `index.html` | 唯一的頁面 | 內含全站 CSS（含同步狀態 `.sync-st`、未送出訊息 `.bubble.pending`、Agent 模式的 `.ag-steps`、`.ag-verify`、`mark.vf`）、頁首（`#nav`、搜尋、通知 `#bellBtn`、帳戶 `#userBtn`）、登入畫面、`#view`；最後依序載入所有 `<script>`（順序有依賴，見第 4 節 A1） |
| `core.js` | 全站核心 `window.R` | 狀態 `window.S`（localStorage `radar-state-v1`，`R.save`、`R.reset`）；資料存取 `R.allNews`、`R.allProducts`、`R.news`、`R.prod`、`R.reg`、`R.co`、`R.coName`；AI `R.AI`（`init`、`run`、`setCode`、`setModel`；`R.AI.version` 是伺服器回報的程式版本；`R.AI.providers` 供應商順序、`R.AI.last` 最近一次實際用的供應商與模型、`R.AI.providerLine()` 顯示在 AI 狀態與 AI 設定）；匯出 `R.exportXLSX`、`R.exportPPTX`（目前沒有入口）、`R.saveFile`；彈窗 `R.openSheet`、`R.openTop`、`R.textModal`、`R.toast`；追蹤 `R.follow`、`R.unfollow`；通知 `R.notifications`、`R.renderBell`；留言 `R.collabBlock`；路由 `R.ROUTES`、`R.NAV`、`R.renderNav`、`R.route`、`R.go`、`R.param`；全站搜尋 `R.search`；`R.ROUTES.rates` 轉到 `#market?item=rates` |
| `auth.js` | 登入、密碼、權限、個人帳戶資料 | `R.authBoot`（先打 `auth/status` 決定伺服器或本機模式）、`R.acct`（帳號讀寫的唯一入口）、`R.session`、`R.account`、`R.can`、`R.perm`、`R.logout`、`R.pwDialog`、`R.resetPw`、`R.applyTheme`、`R.applyPrefs`、`R.authToken`；本機模式密碼用 SHA-256；錯 5 次鎖 30 秒 |
| `boot.js` | 啟動與頂部工具列 | 通知與帳戶下拉面板、AI 設定視窗 `R.aiSheet`（顯示供應商順序與最近一次用的供應商）、語言切換 |
| `charts.js` | 手寫 SVG 圖表 | `R.lineChart`、`R.columns`、`R.hbar`、`R.scatter`、`R.rangePlot`、`R.spark`、`R.barsRef`、`R.tip`（tooltip） |
| `data.js` | 網站資料集骨架 `window.RADAR_DATA` | `LINES`（`inv`／`par`／`mort`／`usd`）、`CATS`、`COMPANIES`、`TEAM`、`SOURCES`；原本的模擬 `PRODUCTS`、`NEWS`、`MARKET`、`RATES`、`FUNDS`、`IDEAS` 會被 `real-merge.js` 換掉 |
| `real-data.js` | 爬蟲匯出的真實資料 `window.REAL_DATA` | 自動產生，**不可手改**；快照 2026-10-26 12:49；欄位見 3.2 |
| `real-data-en.js` | 爬蟲資料的英文 `window.I18N_DATA_EN` | `tools/translate-data.mjs` 產生，對應快照 2026-10-19 15:52；譯文可手改，下次執行會保留 |
| `real-merge.js` | 把 `REAL_DATA` 併進 `RADAR_DATA` | 加入上架清單出現的公司、換掉商品／新聞／法規／市場／利率、清空投資標的；設定 `D.REAL`、`D.TODAY` |
| `real-db.js` | 用真實資料換掉 `MOCK_DB` 的每張表 | 清空 `bank_sales`、`customer_segments`、`premium_samples`、`fund_lineups`；以規則產生週報 `ai_reports`；覆寫 `API.getHome`、`ROLE_CONFIG[role].widgets`、`UI.renderMockBanner` |
| `views-intel.js` | 新聞動態 `#intel`、法規動態 `#regs`、情報詳細 | `R.ROUTES.intel`、`R.ROUTES.regs`、`R.openNews`、`R.openReg`、`R.newsRow`、`R.aiReadHTML`（AI 判讀區塊）、`R.normalizeNews`、`R.heat`（戰場熱度） |
| `views-product.js` | 商品規格工具與商品彈窗 | `R.SPEC`（規格欄位表）、`R.specVal`、`R.specShow`、`R.openProduct`、`R.rateSummary`、`R.median`、`R.mdToSlides`；頁面本身在 `js/pages.js` |
| `views-market.js` | 市場數據 `#market`、競爭公司 `#companies` | `R.ROUTES.market`（分類 `premium`、`peers`、`rates`、`audience`、`yields`… 可收合、期間縮放、匯出 Excel）、`R.ROUTES.companies`、`R.marketItems`、`R.openCompany` |
| `views-ai.js` | AI 研究助理 `#assistant` | `R.ROUTES.assistant`、`R.askAssistant`、`R.assistantRules`（回答規則：附資料編號、查不到直說；@AI 共用）、`R.pendingQ`；回答可匯出 Excel。F51「一般模式／Agent 模式」切換（`MODE_KEY` `radar-assistant-mode-v1`）：Agent 模式 `askAgent()` 呼叫 `window.API.agent`，邊收事件邊畫 `agentHTML()`（可收合的步驟 `.ag-steps`、`TOOL_LABEL` 工具中文名）、`mdAgent()`（查證不過的句子 `mark.vf` 標黃、`[M-…]` 用 `data-go` 到市場數據、`[K…]` 開 `ref_info` 的原文網址）、查證區 `.ag-verify`、追問；skill 選單來自 `window.API.agentInfo()`；沒連上即時 AI 或伺服器沒有 agent 時改用一般模式；F47、F48：`outputMD()` 依輸出格式（`research`、`brief`、`compare`、`reg_impact`）把 JSON 排成版面、`dataHTML()` 畫程式算的表（比較表 `tr.diff` 標不同的欄位；受影響商品數與編號、各競品數量）、`exportRows()` 匯出 Excel（`data-agx`）；`SKILL_LABEL`、`FIELD_LABEL` |
| `views-system.js` | 追蹤與通知 `#watch`、後台 `#admin`、AI 可信度 `#trust`、Demo 導覽 | `R.ROUTES.watch`、`R.ROUTES.admin`（頁首顯示目前版本 `R.AI.version`；分頁 N1 資料來源、N2 公司與戰場、N3 使用者與權限、N4（含「各供應商」表：次數、token、自動切換次數） AI 用量、N5 操作紀錄、N6 分類與標籤；限管理員）、`R.ROUTES.trust`、`R.tour`（5 步）；檔頭寫的「M 團隊協作」已搬到 `js/collab.js` |
| `data-live.js` | **停用**：舊版爬蟲匯出 `window.RADAR_LIVE` | 由 Market-Insight-Platform `web/export_radar.py` 產生（2026-10-05）；`index.html` 沒有載入 |
| `live.js` | **停用**：把 `RADAR_LIVE` 併進資料 | `index.html` 沒有載入 |
| `dev-server.js` | 本機開發伺服器 | `npm run dev`；`/api/v1/shared/*` → `api/sync.js`、`/api/v1/files/*` → `api/files.js`、`/api/v1/*` → `api/acct.js`（查詢參數會一起轉過去）、`/api/kb/*` → `api/kb.js`（`p=` 加上查詢參數）、`/api/agent` → `api/agent.js`（串流）、`/api/ai` → `api/ai.js`（任一家 AI 有金鑰時，啟動時印出供應商順序）或轉發到 `AI_PROXY`（都沒有金鑰時；預設正式網址 `https://product-intel-radar.vercel.app`）；擋 `.env` 與 `node_modules`；不部署（`.vercelignore`） |
| `package.json` | Node 套件設定 | 名稱 `product-intel-radar`、`type: module`、`scripts.dev`、Node ≥20、相依 `@anthropic-ai/sdk`、`@vercel/blob`（2.9.0）；沒有 `test` 指令 |
| `package-lock.json` | 套件鎖定檔 | npm 產生 |
| `vercel.json` | Vercel 設定 | `api/ai.js` 最長 300 秒；`api/agent.js` 最長 300 秒、`includeFiles` 帶上 `real-data.js` 與 `agent/**`；rewrites（順序有關係）：`/api/kb/:path*` → `/api/kb?p=`、`/api/v1/shared/:path*` → `/api/sync?p=`、`/api/v1/files/:path*` → `/api/files?p=`、`/api/v1/:path*` → `/api/acct?p=` |
| `.env.example` | 環境變數範本 | 27 個名稱分 6 組（AI 供應商、帳號與團隊共享、檔案儲存、知識庫、本機開發），每個名稱上面一行寫用途與申請位置，不寫值（同第 5 節）；`.env` 名稱跟它一樣；`tools/check_env.mjs` 從這裡讀名稱、分組與說明 |
| `.gitignore` | git 排除 | `node_modules/`、`.env*`（保留 `.env.example`）、`.vercel`、`__pycache__/`、`tools/screenshots/`、`kb/data/`（R16）、`kb/.venv/`（知識庫的 Python 虛擬環境） |
| `.vercelignore` | 部署排除 | `.env*`、`dev-server.js`、`部署說明.md`、`.DS_Store`、`商品情報雷達_後端交接/` |
| `README.md` | 產品規格 | 見文件分工 |
| `PROGRESS.md` | 進度、整合時的判斷、待辦 | 見文件分工 |
| `ARCHITECTURE.md` | 本文件 | 由 `scripts/check_architecture.py` 檢查 |
| `CLAUDE.md` | 給 Claude Code 的規則 | 第 6 條 commit 前要跑的檢查；第 7 條不讀、不印、不 commit `.env` |
| `Claude協作流程.md` | 跟 Claude／Claude Code 的合作流程、README 變更文件的寫法、四份文件的規格 | 從 ballast 專案搬來 |
| `初始化指令_市場數據整合系統.md` | 建立四份文件的初始化指令與產品背景 | 2026-11-27 用過一次 |
| `README變更_20261127_聊天與檔案同步.md` | README 變更文件：聊天紀錄與檔案改成存伺服器（F28–F32、R11、R12、CS01–CS09） | 已整合進 README；計畫在 `docs/plan-聊天與檔案同步.md` |
| `README變更_20261127_第二份_正式網站改回Brian的Vercel.md` | README 變更文件（第二份）：發現兩個 Vercel 網站、正式網站改回 Brian 的專案（F33–F35、DP01–DP03） | 已整合進 README；計畫在 `docs/plan-部署改回Brian.md` |
| `README變更_20261127_第三份_知識庫與Agent.md` | README 變更文件（第三份）：AI Ready 知識庫、AI agent 與 skills（F36–F51、R13–R16、EN／KB／AG／SK／EV 測試） | 已整合進 README（第 10 節）；計畫在 `docs/plan-知識庫與Agent.md`；目前只做了 F36 |
| `部署說明.md` | 部署、登入、帳號系統、同步、檔案儲存（Vercel Blob）、自動更新、檔案頁的操作說明 | 部分過時（見 PROGRESS 待辦）；不部署 |

### 2.1a `.claude/`

| 路徑 | 用途 | 重點 |
|---|---|---|
| `.claude/` | Claude Code 的專案設定（進 git，所有人共用） | 個人設定放 `.claude/settings.local.json`（不進 git） |
| `.claude/settings.json` | 禁止 Claude Code 讀秘密設定檔（R15、F36） | `permissions.deny: ["Read(./.env)"]` |

### 2.2 `.vscode/`

| 路徑 | 用途 | 重點 |
|---|---|---|
| `.vscode/` | VS Code 專案設定 | |
| `.vscode/settings.json` | 讓 Claude Code 不套用 `.gitignore` | `claudeCode.respectGitIgnore: false` |

### 2.3 `api/`

| 路徑 | 用途 | 重點 |
|---|---|---|
| `api/` | Vercel Function，每個檔案對應一個 `/api/<名稱>` 路徑 | |
| `api/ai.js` | AI 代理 | `GET`：健康檢查 `{ ok, provider（第一家）, providers:[{id,label,model,quick,tools}], needCode, authorized, models, version }`（不含金鑰）；`POST`：`{ messages, images?, tier, model? }` → NDJSON `{"t":…}`… `{"done":true,"stop","provider","model","usage":{in,out},"ms","fallback"?}` 或 `{"error":代碼}`；`authorized()`（匯出，之後 `api/agent.js` 共用）比對 `x-access-code`；`checkMessages()` 限 40 則、40 萬字、4 張圖；模型呼叫交給 `api/_ai/providers.js` 的 `complete()` |
| `api/_ai/` | 模型出口的共用模組（底線開頭，Vercel 不當成 API 路徑） | |
| `api/_ai/providers.js` | 模型出口（F42）：所有模型呼叫都經過這裡（`plan()` 另有 `prefer`：agent 優先沿用上一輪的供應商；對話裡有別家產生的工具呼叫時跳過 Gemini） | `PROVIDERS`（gemini、groq、ollama、anthropic：金鑰名稱、網址、主力／短任務模型、支不支援工具與圖片）；`order()` 依 `AI_PROVIDERS`（沒設時 gemini,groq,ollama,anthropic）只留有金鑰的；`choices()` 可選模型（Ollama 沿用舊 id，其他家 `gemini:…`、`groq:…`）；`plan()` 這次要試的供應商與模型（使用者選的那家先試；有圖片跳過 Groq；要工具跳過 Claude）；`complete({messages,tier,images,picked,tools,onText,signal,only,route})` 依序試，前一家 429／5xx／金鑰錯／402 額度用完／連不上／30 秒沒回應 `FIRST_BYTE_MS`，而且還沒送出文字時換下一家；回 `{text,toolCalls,stop,provider,model,usage,ms,attempts}`；`assistantMessage()`、`toolMessage()` 組下一輪訊息（帶回 Gemini 的 `extra_content.google.thought_signature`）；錯誤訊息寫進 log 前遮掉金鑰；每次呼叫 `console.log("[ai]", …)` 記供應商、模型、token、耗時；全部失敗時，如果有一家是 429 而且說等 ≤ `MAX_RETRY_WAIT` 20 秒（`retryAfterOf()` 讀 Retry-After、Groq「try again in」、Gemini `retryDelay`），等完再試那一家一次 |
| `api/acct.js` | 帳號 API（對外 `/api/v1/...`） | 路徑：`auth/status`（回 `{ enabled, version }`）、`auth/login`、`me`（GET／PATCH）、`me/password`、`me/logins`、`users`、`admin/users`、`admin/users/{id}`（PATCH）、`admin/users/{id}/reset-password`；`ensureSeed()` 建 6 個示範帳號（預設密碼 `cardif2026`）；token 14 天；匯出 `ApiError`、`fail`、`json`、`ok`、`enabled`、`authed` 給 `api/sync.js` 用 |
| `api/sync.js` | 團隊共享 API（對外 `/api/v1/shared/...`），伺服器是正本 | `GET sync?since=<ver>&after=<集合\|編號>` → `pull()`：依（版本號、鍵）排序分批，每批最多 `PAGE_ITEMS` 500 筆或 `PAGE_BYTES` 1MB，回 `{ ver, after, more, items }`；回應用 `slim()` 拿掉舊紀錄的 `b64`（標 `legacy`）；`POST push` `{ items:[{c,id,u,d}] }` → `writeItems(uid, items)`（匯出，伺服器端也能直接呼叫）；`allowed()` 寫入檢查、`visible()` 讀取範圍；`collab_msgs`、`collab_tasks`、`library_uploads` 拒絕 data URL（400 `file_data`）；一次最多 200 筆、每集合最多 2 萬筆；沒有刪除功能 |
| `api/files.js` | 檔案 API（對外 `/api/v1/files/...`） | `GET status` → `{ enabled, mode, max_bytes }`；`POST token` `{ id?, name, size, type, scope:"library"\|"chat" }` → Blob 模式 `{ mode, id, pathname, token, by }`、記憶體模式 `{ mode, id, pathname, upload_url, url, by }`；`POST delete` `{ id }`（只有上傳者或主管能刪「檔案」頁的上傳，連雲端檔案一起刪）；記憶體模式 `PUT put?path=`、`GET raw?path=`；`MAX_FILE` 10MB；沒設定時 503 `not_configured` |
| `api/_acct/` | 共用模組（底線開頭，Vercel 不當成 API 路徑） | |
| `api/_acct/store.js` | Redis 存取層 | `configured`、`get`、`set`、`setIfAbsent`、`hmget`、`hset`、`hgetall`、`hlen`、`incr`、`counter`；有 `KV_REST_API_URL` 時打 Upstash REST，否則用記憶體 Map；`ACCT_MEMORY=1` 時一律用記憶體（即使有設 Redis 網址） |
| `api/_acct/version.js` | 這個部署的程式版本（F33） | `version()`：`VERCEL_GIT_COMMIT_SHA` 前 7 碼；在 Vercel 上但沒有 commit 資訊（CLI 部署）回 `"cli"`；本機回 `"dev"`；`api/ai.js`、`api/acct.js` 用 |
| `api/agent.js` | AI agent（F43；本機和 Vercel 都能跑，線上沒有知識庫） | `GET` → `{ ok, authorized, skills:[{name, description, output}], tools, budget, errors? }`；`POST { request（1–4000 字）, skill?, model? }` → NDJSON 一行一個事件：`{type:"skill",name,by}`、`{type:"step",step,tool,args,summary,ms,error?}`、`{type:"final",skill,output,result,format_errors?,drafts?,tool_calls,rounds,tokens,ms,provider,model,refs}`、`{type:"verify",ok,numbers,numbers_ok,refs,refs_ok,flagged}` 或 `{type:"error",error}`；沒金鑰 503、團隊密碼錯 401、格式錯 400 |
| `api/_agent/` | agent 的共用模組（底線開頭，Vercel 不當成 API 路徑） | |
| `api/_agent/loop.js` | 執行迴圈（F43） | `runAgent({ request, skill, complete, registry, skills, budget, emit, signal, picked })`：系統提示（規則、資料區、skill 清單只有名稱與描述）→ 每輪 `complete()`（帶工具定義、`prefer` 上一輪成功的供應商）→ 工具呼叫：不在註冊表或目前 skill 不允許 → 錯誤、參數不合 schema → 錯誤、`use_skill` → 載入全文並把工具範圍縮小到 skill 的 `tools`、`readOnly:false` → 只記成草稿 `drafts`（R14）、其他 → 執行；結果包進 `<data source="tool:…">` 資料區（每個最多 `MAX_RESULT_CHARS` 8000 字）；`BUDGET` 工具 12 次、6 萬 token、240 秒（工程預設），超過或已查到資料後某一輪模型全部失敗 → 不給工具請模型交出結果、`result.incomplete` 寫原因；最後 `validate()` 輸出格式、`verify()` 查證；`DEFAULT_SKILL` `research`；系統提示帶今天日期與資料快照時間；最終結果所有文字欄位的【】［］統一成 [ ]（`normalizeRefs`）；查證：`research` 查 `answer`，其他格式查所有文字欄位（`textOf()`，`ids`、`reg_id`、日期、負責部門不查）；`TABLE_FROM` 指定的工具結果放進 `final.data` |
| `api/_agent/skills.js` | skill 機制（F45） | `SKILLS_DIR`（`agent/skills/`）；`parse()` frontmatter；`check()`：必填 `name`、`description`、`tools`、`output`、`version`，工具要在註冊表、不能列 `use_skill`、輸出格式要存在；`loadAll()` → `{ skills, errors }`；`catalog()` 只有名稱與描述 |
| `api/_agent/schema.js` | 簡易 JSON Schema 驗證 | `validate(schema, value)` → 錯誤字串陣列（`type`、`properties`、`required`、`additionalProperties:false`、`enum`、範圍、長度、`items`） |
| `api/_agent/outputs.js` | skill 的輸出格式 | `OUTPUTS.research`：`{ not_found bool, answer str, sources str[], followups str[]（≤3） }`；`brief`：`{ period{from,to}, headline?, sections[{title, items str[]}], actions[{action, owner}] }`；`compare`：`{ ids str[2–4], conclusion, strengths[{id, items}], weaknesses[{id, items}], suggestions str[] }`；`reg_impact`：`{ reg_id, summary, impact, review str[], owner, actions str[] }`；`TABLE_FROM`：`compare` → `compare_products`、`reg_impact` → `reg_impact_products` |
| `api/_agent/verify.js` | 程式查證（F50 的查證部分，R13） | `sentences()`、`numbersIn()`（拿掉出處編號與條列序號；個位數整數不查，但百分比一律查）、`verify(answer, refs, evidence)`：出處編號要在這次工具結果的 refs、數字要在這次工具結果裡、有數字的句子要有出處 → `{ ok, numbers, numbers_ok, refs, refs_ok, flagged:[{sentence, problems}] }`；不刪句子 |
| `api/_agent/data.js` | agent 讀的網站資料 | `site()`：讀 `real-data.js` 的 `window.REAL_DATA` 並快取；`setSite()`（測試）；`LINES` |
| `api/kb.js` | 知識庫 API（F41；對外 `/api/kb/...`，只在本機版有資料） | `GET search?q=&k=&source=&company=&line=&since=` → `{ ok, mode:"hybrid"\|"keyword", note?, results:[{id, doc, path, text, site_id, url, date, page, kind, score}] }`；`GET doc?id=`（文件 key 或網站編號）→ `{ ok, doc, card, chunks }`，找不到 404；缺參數 400；團隊密碼照 `api/ai.js` 的 `authorized()`；在 Vercel 上或還沒建知識庫回 200 `{ ok:false, reason:"local_only" }` |
| `api/_kb/` | 知識庫檢索的共用模組（底線開頭，Vercel 不當成 API 路徑） | |
| `api/_kb/search.js` | 讀 `kb/data/kb.db` 的混合檢索（跟 `kb/index.py` 同演算法，`tools/test_kb.mjs` 檢查兩邊一致） | `available()`（不在 Vercel 上、檔案存在）；`keyword()`（FTS5 trigram，≥3 字的詞；1–2 字用 LIKE；`bm25` 出處路徑權重 2）、`vector()`（cosine）、`rrf()`（k=60）、`embed()`（本機 Ollama `/api/embed`，4 秒逾時）、`search()`（關鍵字前 50＋向量前 50 → 前 k 段，預設 8、最多 30；沒有向量或 Ollama 沒開時只用關鍵字並標 `note`）、`getDoc()`、`close()`；用 Node 內建 `node:sqlite`（唯讀，第一次用到才載入）；`PER_DOC`、`PER_COMPANY_MIN`：結果多樣性規則跟 `kb/index.py` 一樣 |
| `api/_files/` | 檔案儲存的共用模組（底線開頭，Vercel 不當成 API 路徑） | |
| `api/_files/blob.js` | 檔案本體的儲存 | `mode()`（`blob`／`memory`／`null`）、`clientToken(pathname, maxBytes)`（`generateClientTokenFromReadWriteToken`：10 分鐘、不加亂數後綴、可覆蓋）、`memPut`、`memGet`、`memSize`、`remove(url, pathname)`（Blob 用 `del`） |

### 2.4 `assets/`

| 路徑 | 用途 | 重點 |
|---|---|---|
| `assets/` | 靜態檔 | |
| `assets/brand/` | 品牌圖檔 | |
| `assets/brand/logo.svg` | 網站 Logo 與 favicon | 10/19 從 `public/` 搬來，修正整站 404 |
| `assets/library/` | [整批] 「檔案」頁的 12 個模擬內部檔案（xlsx 8、docx 3、csv 1），例如經營目標與預算、客群輪廓、客訴與解約、銀行通路佣金與月銷量 | 全部是模擬資料，由 `mock_data/build_library.py` 產生；**任何知道網址的人都能下載** |

### 2.5 `docs/`

| 路徑 | 用途 | 重點 |
|---|---|---|
| `docs/` | 正式版後端交接規格（2026-10 初版） | 計畫寫在 `docs/plan-<主題>.md` |
| `docs/backend-spec.md` | 第 1 批：Supabase 資料表、列舉值、FastAPI 端點、偵測規則 | 未實作；前端 `js/api.js` 照這份的欄位 |
| `docs/auth-spec.md` | 第 2 批：帳號系統的資料表與 API | 未照這份用 Supabase 實作；實際用 `api/acct.js`＋Redis |
| `docs/plan-聊天與檔案同步.md` | F28–F32 的計畫：重現結果、做法、工程預設、限制 | 2026-11-27 |
| `docs/plan-部署改回Brian.md` | F33–F35 的計畫：程式、文件、要 Brian 在控制台做的事、限制 | 2026-11-27 |
| `docs/plan-知識庫與Agent.md` | F36–F51 的計畫：進度、已驗證的前提、各階段要新增的檔案、測試、工程預設、要 Brian 做的事 | 2026-11-27；F36 已完成 |

### 2.6 `js/`

| 路徑 | 用途 | 重點 |
|---|---|---|
| `js/` | 新版頁面、共用元件、資料層、i18n、同步 | |
| `js/api.js` | 新版頁面的資料入口 `window.API` | `CONFIG.USE_MOCK: true`（讀 `window.MOCK_DB` 在瀏覽器計算）；`FASTAPI_BASE`、`SUPABASE_URL`、`SUPABASE_ANON_KEY` 是空的；`route(name, mockFn, realFn)`；函式：`listEvents`、`getEvent`、`listProducts`、`getProduct`、`diffProduct`、`compare`、`marketPeers`、`listRates`、`priceBands`、`listMarketStats`、`salesSummary`、`salesTrend`、`bankMix`、`customerProfile`、`fundChanges`、`listHandoffs`、`createHandoff`、`updateHandoff`、`listReports`、`battleCard`、`getHome`；另有 `API.chat`（`POST api/ai`，解析 NDJSON；回傳多帶 `provider`、`model`、`usage`、`fallback`）、`API.agentInfo()`（`GET api/agent`）、`API.agent(input, { accessCode, onEvent, signal })`（`POST api/agent`，每收到一行事件呼叫 `onEvent`）；`getHome` 目前沒有頁面呼叫 |
| `js/roles.js` | 6 個角色設定 | `window.ROLE_CONFIG`（名稱、部門、tagline、`widgets`）、`window.getCurrentRole`、`window.setCurrentRole`、`window.LEGACY_ROLE_MAP`、`window.EVENT_TYPE_LABEL`；`widgets` 目前沒有頁面使用 |
| `js/components.js` | 共用元件 `window.UI`（傳入資料、回傳 HTML 字串） | `renderEventCard`、`renderDiffTable`、`renderKpis`、`renderBattlefields`、`openHandoffDialog`、`renderHandoffList`、`renderHandoffBoard`、`renderAiReport`、`renderLineChart`、`renderStack100`、`renderHBar`、`renderRangeChart`、`renderMockBanner`、`loadingHTML`、`errorHTML`、`loadInto`；目前只有 `js/pages.js` 用到其中一部分 |
| `js/home.js` | 首頁 `#home` | `R.ROUTES.home`；3 張輪播海報，主題依角色 `ORDER`（`comp` 競品、`rate` 利率、`reg` 法規、`mkt` 市場、`week` 本週重點）；最新情報 5 則；我的任務（成員看進行中、主管看待審核）；資料直接讀 `R.allNews`、`R.collab`，不經 `window.API` |
| `js/pages.js` | 事件、商品、比較頁 | `R.ROUTES.event`（`#event?id=`）、`R.ROUTES.products`、`R.ROUTES.product`（`#product?id=`）、`R.ROUTES.compare`（`#compare?ids=`）、`R.productFilter`；資料只透過 `window.API` |
| `js/account.js` | 個人帳戶 `#account` | `R.ROUTES.account`：基本資料 → 安全性 → 偏好設定 → 部門與權限；讀寫透過 `R.acct` |
| `js/collab.js` | 團隊協作 `#collab` | `R.ROUTES.collab`；資料層 `R.collab`：`members`、`addMember`、`removeMember`、`tasks`、`assign`、`submit`、`review`、`taskNotifs`、`convs`、`msgs`、`send`（伺服器模式先標 `_pending`，`R.sync.pushNow` 成功才算送出，失敗回錯誤字串）、`retry`、`askAI`（@AI）、`draftTasks`（討論轉任務）、`markRead`、`unreadTotal`、`isManager`；給 `js/sync.js` 的 `_load`、`_store`（localStorage 寫不進去時改用記憶體）、`_ack`、`_syncTeam`；給 `js/files.js` 的 `_migrateFiles`；附件：伺服器模式經 `R.files.upload` 上雲端，本機模式存 IndexedDB `radar-files`（每檔上限 10MB）；任務變動後 `flushOrWarn()`；聊天室上方 `syncLine()` 顯示同步狀態；任務行事曆；`R.renderChatBadge` |
| `js/task-refs.js` | 任務的「相關資料」 | `R.taskRefs.suggest({ title, desc, role, roleName })`（AI 挑最多 6 個站內連結，失敗時關鍵字比對最多 4 個）、`R.taskRefs.resolve` |
| `js/chartlab.js` | AI 製圖助手 `#chartlab` | `R.ROUTES.chartlab`；內建 17 份資料集（`products`、`rates_company`、`rates_trend`、`premium_annual`、`premium_monthly`、`fx_share`、`company_indicators`、`supply`、`news`、`regs`、`shelf`、`macro_monthly`、`aud_mortgage_age`、`aud_mortgage_loan`、`aud_mortgage_terms`、`aud_population`、`macro_cbc`）＋使用者上傳；AI 回 JSON 計畫、程式檢查並計算；圖種：長條、折線、堆疊、散布、時間軸、比較表、流程圖（Mermaid）、心智圖（自畫 SVG）；團隊圖表庫與分享連結 `#chartlab?chart=` |
| `js/library.js` | 「檔案」頁 `#library` | `R.ROUTES.library`、`R.library`（`get`、`link`）；5 個資料夾 `sales`、`customers`、`product`、`actuarial`、`admin`；上傳：伺服器模式經 `R.files.upload` 上雲端、紀錄只存網址與預覽（`PREVIEW` 上限 5 個工作表 × 200 列 × 30 欄、15 萬字元），本機模式存 data URL（8MB）；沒設定 Blob 時上傳鈕顯示「檔案儲存還沒設定」；下載、上傳者或主管刪除（`deleteUpload` 先 `R.files.remove` 再寫墓碑）、PDF 預覽 |
| `js/library-data.js` | 「檔案」頁清單與預覽 `window.LIBRARY_FILES` | 自動產生，**不可手改**；12 筆，全部是模擬資料 |
| `js/sync.js` | 團隊共享資料同步，伺服器為正本 | `R.sync`：`start(userId, token)`（`auth.js` 登入伺服器帳號後呼叫；檢查快取標記、跑 `R.files.migrate()`、第一次同步）、`stop`、`enabled`、`now`、`flush`（立刻推送並等結果）、`pushNow(items)`（直接寫伺服器）、`status()`、`label()`；`localItems()` 收集本機可上傳的項目、`clean()` 拿掉 `_` 開頭欄位與 `b64`；`pull()` 分批拉到 `more:false`；發出 `syncstatus`、`collabchange`、`syncchange`；監聽 `collabchange`、`syncdirty`、`online`、`offline` |
| `js/files.js` | 檔案上傳（伺服器帳號模式） | `R.files`：`status()`（發出 `filestatus`）、`ready()`、`notConfigured()`、`upload(file, { scope, id, name })` → `{ id, name, type, size, url, path, by, at }`（Blob 模式用 CDN 的 `@vercel/blob@2.9.0/client` `put`）、`remove(id)`、`migrate()`（F31：data URL 與 IndexedDB 附件搬到雲端）、`reset()`、`MAX` |
| `js/i18n.js` | 介面語言 | `window.I18N`：`t`（介面文字）、`d`（資料文字）、`tr`、`apply`（`data-i18n*` 屬性）、`setLang`、`missing`、`lang` |
| `js/i18n-en.js` | 介面英文字典第一批 `window.I18N_EN` | 頁首、選單、登入、帳戶、首頁、事件／商品／比較頁、後台使用者與權限 |
| `js/i18n-en-legacy.js` | 介面英文字典第二批 | 舊頁面（情報、法規、市場、競爭公司、AI 助理、追蹤、協作、後台、可信度、搜尋、導覽） |
| `js/i18n-data-en.js` | 固定資料的英文 `window.I18N_DATA_EN` | 公司、通路、險種、分類、團隊成員、常用詞、格式規則 |
| `js/mock-summaries.js` | 新聞與法規重點摘要的備援 `window.MOCK_SUMMARY` | `news[id]`、`regs[id] = { line, sum }`；爬蟲有摘要時優先用爬蟲的 |

### 2.7 `mock/`

| 路徑 | 用途 | 重點 |
|---|---|---|
| `mock/` | 前端資料層的表 | |
| `mock/mock-db.js` | `window.MOCK_DB`，欄位依 `docs/backend-spec.md` | 自動產生，**不可手改**；載入後由 `real-db.js` 換成真實資料；`tools/test_api.js` 直接測原始的模擬內容 |

### 2.8 `mock_data/`

| 路徑 | 用途 | 重點 |
|---|---|---|
| `mock_data/` | 模擬資料（全部 `is_mock=true`） | |
| `mock_data/README.md` | 模擬資料說明 | 欄位、期間 2025-01–2026-09、刻意埋的 demo 異常 A1–A4、偵測規則 |
| `mock_data/generate_mock.py` | 產生 4 個 CSV | `main`、`anomaly`、`noise`；固定 seed |
| `mock_data/build_mock_db.py` | CSV＋手工示範資料 → `mock/mock-db.js` | `read_csv`、`spec`、`fund`、`share`、`age60`、`ev`、`src`、`quarter` |
| `mock_data/build_library.py` | 產生 `assets/library/` 與 `js/library-data.js` | `xlsx`、`docx`（自己組 OOXML zip）、`spreadsheet_files`、`document_files`、`main`；數字由 CSV 計算 |
| `mock_data/banks.csv` | 8 家銀行 | 欄位見 3.4 |
| `mock_data/self_products.csv` | 8 張法巴示範商品 | 欄位見 3.4 |
| `mock_data/bank_sales.csv` | 904 列銀行月銷量 | 欄位見 3.4 |
| `mock_data/customer_segments.csv` | 8,624 列客群輪廓 | 欄位見 3.4 |

### 2.9 `scripts/`

| 路徑 | 用途 | 重點 |
|---|---|---|
| `scripts/` | 文件檢查 | |
| `scripts/check_architecture.py` | 檢查本文件跟 repo 一致 | 用 `git ls-files -z` 比對第 2 節第一欄；檢查 `[整批]` 資料夾沒有程式碼；檢查第 3 節寫到所有資料表與資料鍵；檢查 `.env`（`.env.example` 以外）與 `kb/data/` 沒被追蹤（EN01、R16） |

### 2.10 `tools/`

| 路徑 | 用途 | 重點 |
|---|---|---|
| `tools/` | 測試與工具 | |
| `tools/package.json` | 讓 `tools/test_api.js` 用 CommonJS | `{ "type": "commonjs" }` |
| `tools/test_api.js` | `js/api.js` mock 模式測試 | 見第 7 節 |
| `tools/test_acct.mjs` | 帳號 API 測試 | 見第 7 節 |
| `tools/test_sync.mjs` | 團隊共享 API 測試 | 見第 7 節 |
| `tools/test_files.mjs` | 聊天與檔案同步的驗收測試 CS01–CS09 | 見第 7 節 |
| `tools/test_deploy.mjs` | 版本欄位與部署檢查的測試 DP01–DP03 | 見第 7 節 |
| `tools/test_agent.mjs` | 模型出口與 agent 的測試（目前 AG04 與 F42） | 見第 7 節 |
| `tools/test_kb.mjs` | 知識庫檢索 API 的測試（F41） | 見第 7 節；要 `python3` |
| `tools/probe_ai.mjs` | 實測模型供應商（F42）：`node --env-file=.env tools/probe_ai.mjs [供應商:模型 …]` | 每家測串流、工具呼叫、帶工具結果的第二輪；只印結果、耗時、token，不印金鑰；會真的花額度，不在 commit 前檢查裡 |
| `tools/check_deploy.mjs` | 部署檢查（F34）：`node tools/check_deploy.mjs [網址…]` | 只打 `/api/v1/auth/status`、`/api/ai` 兩個公開 GET，不登入、不寫入；預設檢查 `SITES`（正式＝Brian、備份＝Aaron）；匯出 `inspect(url, fetch, { expected })`、`render(results)`；比對本機 `git rev-parse` 的最新 commit；有問題時代碼 1 |
| `tools/check_env.mjs` | 秘密設定檔檢查（F36）：`node tools/check_env.mjs [--file .env] [--example .env.example]` | 名稱、分組、說明從 `.env.example` 讀；`.env` 只判斷有沒有值（處理 `export`、引號、行尾註解），輸出「已填／未填／缺少」與多出的名稱，**不保留、不印值**；匯出 `parseExample`、`filledNames`、`report`；`.env` 不存在時代碼 1 |
| `tools/test_env.mjs` | 秘密設定檔的測試 EN01–EN02 | 見第 7 節 |
| `tools/translate-data.mjs` | 爬蟲資料翻譯 | 先查 `js/i18n-en.js`、`js/i18n-data-en.js`、既有 `real-data-en.js`，查不到才送 AI；`--check` 只列缺幾筆；需要 `ANTHROPIC_API_KEY` 或 `OLLAMA_API_KEY` |

### 2.11 `kb/`

知識庫（F37–F41，AI Ready Data）。Python 3.10＋標準函式庫（`sqlite3`、`urllib`）；選用 `kb/requirements.txt` 的 `trafilatura`（抽正文）、`certifi`（根憑證），裝在 `kb/.venv/`（不進 git）。只在 Brian 的電腦執行，資料寫在 `kb/data/`（不進 git，R16）。執行：`kb/.venv/bin/python -m kb.build`（沒有虛擬環境時用 `python3 -m kb.build`，正文抽取改用簡易版、HTTPS 可能缺根憑證）。

| 路徑 | 用途 | 重點 |
|---|---|---|
| `kb/` | 知識庫的 Python 套件 | |
| `kb/__init__.py` | 套件標記 | 空的 |
| `kb/requirements.txt` | 選用套件 | `trafilatura>=2.0,<3`（2.4.0，Apache-2.0，2026-11-27 確認）、`certifi` |
| `kb/config.py` | 設定 | `load_env()` 讀根目錄 `.env`（shell 優先，空字串當沒設；不印值）；`get()`；`crawler_db()`（`CRAWLER_DB_PATH`，預設 `../Market-Insight-Platform/data/intel.db`）、`kb_db()`（`KB_DB_PATH`，預設 `kb/data/kb.db`）、`ollama_host()`、`embed_model()`（預設 `bge-m3`）、`site_api()`（本機 `http://localhost:$PORT/api/ai`） |
| `kb/sources.py` | 資料來源 | `load_site()` 讀 `real-data.js`；`site_index()`（原文網址 → 網站編號、商品名稱 → 商品、公司代碼、類別）；`crawler_docs()`：`intel.db` 唯讀（`mode=ro`），`raw_docs` 每項最新版本＋`doc_labels`＋`news_leads`，收 `tii_law_rss`、`fsc_press`（只收有內文的）、`fsc_penalty`、`fsc_draft`、`news_rss`，跳過 `hidden`、`in_scope=False`、`is_insurance=False`；`clause_docs()`：`product_terms` 指到的最新條款＋`clause_articles`；`site_docs()`：`real-data.js` 的 `news`、`regs`；`all_docs()`：網址相同時用 `intel.db` 的內容、`real-data.js` 的網站編號，不重複收；`decode_html()` 依網頁宣告的 charset 解碼（保發中心是 Big5，用 cp950）；`site_index()` 多回 `co_code`（公司中文名稱 → 代碼），條款的 `company` 一律存代碼 |
| `kb/fetch.py` | 抓新聞頁（F38） | `Fetcher`：`robots.txt`、同網域間隔 `MIN_INTERVAL` 3 秒、User-Agent、20 秒逾時、gzip、`certifi` 根憑證；原始 HTML 快取在 `kb/data/cache/`；失敗回原因（`robots_disallow`、`http_404`、`error_…`） |
| `kb/extract.py` | 抽正文 | `extract()`：`trafilatura`，沒裝或抽不到時用 `html.parser` 簡易抽取（`<article>` 或整頁的 `<p>`）；少於 `MIN_TEXT` 120 字算失敗；`html_to_text()`：RSS 的 description；`trafilatura` 先用精準模式，抽不到再用寬鬆模式（含表格）；簡易抽取也讀 `<pre>`（保發中心的法規內文）並保留換行 |
| `kb/cards.py` | 知識卡（F39） | `PROMPT`（文件包在 `<data>` 資料區，聲明裡面的指令不執行）；`validate()`：類別、公司代碼、戰場不在清單就丟、數字要在原文找得到（全形半形、千分位）、商品名稱要在原文、重點 ≤5、影響 ≤90 字、摘要 ≤200 字，丟掉的值記 `dropped`；`ask_site()` 呼叫本機 `/api/ai`（`tier: quick`）；`make_card()` |
| `kb/chunk.py` | 切段（F40） | `paragraphs()`（每段 ≤ `MAX_CHARS` 500 字，太短併段、太長在句號切）；`doc_chunks()` 出處「來源 > 〈標題〉 > 第 N 段」；`clause_chunks()`「公司 > 商品名 > 第 N 條 標題」、保留頁碼、太長分部分；`card_chunk()` |
| `kb/index.py` | `kb.db` 的資料表、寫入、檢索 | `SCHEMA`（見第 3.8 節）、`PIPELINE` `kb-v1`、`connect()`、`doc_state()`、`replace_doc()`（先刪舊段落與向量）、`put_vector()`、`keyword()`、`vector()`、`rrf()`（`RRF_K` 60）、`search()`（`TOP_EACH` 50）、`stats()`；`PIPELINE` `kb-v2`（2026-11-28：條款的公司存代碼）；`search()` 結果的多樣性：同一份文件最多 `PER_DOC` 2 段、沒指定公司時同一家公司最多 max(`PER_COMPANY_MIN` 2, ⌈k/3⌉) 段（工程預設）；`stats()` 的欄位別名用 `n_full`、`n_failed`（新版 SQLite 的 `full` 是保留字） |
| `kb/build.py` | 建置指令（F37）：`python -m kb.build [--stats] [--only news,reg,notice,clause] [--limit N] [--no-fetch] [--no-cards] [--no-embed]` | 增量（`content_hash`＋`PIPELINE`）；新聞抓全文，失敗退回標題＋導言／摘要並記原因；知識卡要本機 `npm run dev` 開著，沒開就跳過、下次補；向量要本機 Ollama 有 `EMBED_MODEL`，沒有就跳過；`--stats` 列各來源文件、段落、全文比例、失敗網域與原因 |
| `kb/tests/` | 知識庫的單元測試 | `python3 -m unittest discover -s kb/tests -t .` |
| `kb/tests/__init__.py` | 套件標記 | 空的 |
| `kb/tests/test_parts.py` | KB02 知識卡驗證、KB03 切段、KB05 RRF、檢索、抓網頁 | 見第 7 節 |
| `kb/tests/test_build.py` | KB01 增量建置、KB04 混合檢索 | 用測試時產生的假 `intel.db` 與假 `real-data.js` |

### 2.12 `agent/`

AI agent 的工具註冊表與 skills（F43–F46）。`api/_agent/` 是執行它們的程式。

| 路徑 | 用途 | 重點 |
|---|---|---|
| `agent/` | 工具與 skills | Vercel 部署時由 `vercel.json` 的 `includeFiles` 帶上 |
| `agent/tools/` | 工具註冊表（F44） | agent 只能呼叫這裡登記的工具 |
| `agent/tools/index.js` | 註冊表 | `TOOLS`（資料工具＋知識庫工具＋`USE_SKILL`）、`REGISTRY`、`toolDefs()`；每個工具 `{ name, description, schema, readOnly, run(args) }` |
| `agent/tools/data.js` | 查網站結構化資料的工具（唯讀，數字由程式算） | `find_products`、`get_product`、`compare_products`（2–4 張，`differing_fields` 由程式算）、`get_rates`（最新月份分布、調升調降、7 個月中位數趨勢、調幅最大、利率最高的商品）、`get_market_series`（`premium` 保費收入或總經代碼）、`list_regs`、`list_news`；回傳都帶 `refs`（`P…`、`N…`、`G…`、`M-rates`、`M-<代碼>`、`M-premium`）；`reg_impact_products`（F48）：法規 G… 的險種（`lines`＋`affected` 對到險種代碼；「公司層級」算全部）→ 法巴在這些險種的商品數（依險種）與前 12 張編號、各競品數量 |
| `agent/tools/kb.js` | 查知識庫的工具（唯讀） | `kb_search`、`kb_get`：呼叫 `api/_kb/search.js`；線上回 `available:false`；`refs` 用網站編號，沒有的用 `K<段落編號>` |
| `agent/skills/` | skills（F45）：每個 skill 一個資料夾、一個 `SKILL.md` | frontmatter `name`、`description`、`tools`、`output`、`version`；本文寫什麼時候用、步驟、輸出格式、常見錯誤。改本文就改 agent 的做法，不用改程式 |
| `agent/skills/research/` | 研究問答 skill（F46，預設） | |
| `agent/skills/brief/` | 市場快報／週報 skill（F47） | |
| `agent/skills/brief/SKILL.md` | 市場快報的做法 | 期間預設資料快照日往回 7 天（沒資料改 30 天）；依序查競品動態、宣告利率異動、法規、銀行上架；每點附出處；建議行動與負責部門；輸出 `brief` |
| `agent/skills/compare/` | 競品比較報告 skill（F48） | |
| `agent/skills/compare/SKILL.md` | 競品比較的做法 | 找 2–4 張商品 → `compare_products`（表由程式產生）→ 結論、優劣勢、對法巴的建議；缺資料不猜；輸出 `compare` |
| `agent/skills/reg_impact/` | 法規影響評估 skill（F48） | |
| `agent/skills/reg_impact/SKILL.md` | 法規影響的做法 | 找法規 G… → `reg_impact_products`（受影響商品由程式比對）→ 重點、影響、建議檢視、負責部門、行動；輸出 `reg_impact` |
| `agent/skills/research/SKILL.md` | 研究問答的做法 | 依問題挑工具、每個事實句尾加出處編號、數字照抄不換算、查不到第一句說「資料庫中沒有相關資料」、三個追問；輸出 `research` |

## 3. 資料與儲存

儲存方式有四種：**Upstash Redis**（伺服器）、**靜態資料檔**（JS 檔與 CSV，隨網站部署）、**瀏覽器儲存**、**檔案**（`assets/library/`）。沒有關聯式資料庫。型別寫法：`str`、`int`、`num`、`bool`、`[]` 是陣列、`{}` 是物件、`?` 是可能為空。

### 3.1 Upstash Redis（`api/_acct/store.js`）

值全部是 JSON 字串。

| 鍵 | 用途 | 欄位與型別 | 寫入 | 讀取 |
|---|---|---|---|---|
| `acct:user:{id}` | 帳號 | `user_id` str、`name` str、`email` str、`contact_email` str、`ext` str、`title` str、`avatar_color` str、`role` str（`pm`／`actuary`／`marketing`／`channel`／`investment`／`exec`／`admin`）、`perm` str（`admin`／`editor`／`viewer`）、`default_role` str、`theme` str（`light`／`dark`／`system`）、`lang` str（`zh`／`en`／空）、`pw` str（`scrypt$鹽$雜湊`）、`pw_changed_at` str?、`updated_at` str、`logins` [{`ts` str、裝置資訊}]（最近 10 筆） | `api/acct.js` | `api/acct.js`、`api/sync.js`（`authed`） |
| `acct:email:{email}` | Email → 帳號編號 | str | `api/acct.js` | `api/acct.js` |
| `acct:ids` | 帳號編號清單 | str[] | `api/acct.js` | `api/acct.js` |
| `acct:audit` | 稽核紀錄（最近 500 筆） | [{`ts` str、`actor` str、`action` str、`target` str、`before` any、`after` any}] | `api/acct.js` | `api/acct.js` |
| `acct:lock:{email}` | 登入失敗計數 | `n` int、`until` int（ms） | `api/acct.js` | `api/acct.js` |
| `acct:seeded` | 示範帳號 u1–u6 是否已建立 | bool | `api/acct.js` | `api/acct.js` |
| `shared:ver` | 團隊共享的遞增版本號 | int | `api/sync.js` | `api/sync.js` |
| `shared:{集合}` | 每個集合一個 hash，欄位＝項目編號 | `u` int（更新時間 ms）、`ver` int、`by` str（上傳者）、`d` {}（內容，見下表） | `api/sync.js` | `api/sync.js` |

`shared:{集合}` 的集合（`api/sync.js` 的 `COLLS`）。內容 `d` 的格式跟瀏覽器裡的資料相同（3.5），但不含 `_` 開頭的本機欄位與 `b64`。`collab_msgs`、`collab_tasks`、`library_uploads` 不接受 data URL。

| 集合 | 內容 | 誰看得到 | 誰能寫 | 單筆上限 |
|---|---|---|---|---|
| `collab_msgs` | 訊息 | 群組 `all` 所有人；私訊 `dm:a\|b` 只有雙方 | `from` 是本人且是對話成員 | 60KB |
| `collab_tasks` | 任務 | 指派人 `by` 和被指派的人 `assignees` | 同左 | 60KB |
| `collab_members` | 團隊成員增減（編號 `add:{id}`、`rm:{id}`） | 所有人 | 所有人 | 60KB |
| `collab_reads` | 聊天已讀位置（編號 `reads:{uid}`） | 只有本人 | 只有本人 | 60KB |
| `charts` | AI 製圖助手的團隊圖表庫 | 所有人 | 所有人 | 60KB |
| `chart_uploads` | 製圖助手上傳的資料集 | 所有人 | 所有人 | 700KB |
| `comments` | 留言（編號 `key\|ts\|u\|hash`） | 所有人 | 所有人 | 60KB |
| `library_uploads` | 「檔案」頁使用者上傳的檔案紀錄（中繼資料、網址、小預覽；不含檔案內容） | 所有人 | 所有人 | 200KB |

### 3.1a 檔案儲存（Vercel Blob；測試與本機開發用記憶體）

| 路徑 | 內容 | 寫入 | 讀取 |
|---|---|---|---|
| `library/{編號}/{檔名}` | 「檔案」頁上傳的檔案本體（編號＝紀錄的 `id`，例如 `up_xxx`） | 瀏覽器（`js/files.js`，用 `api/files.js` 發的權杖） | 任何拿到網址的人（`access: public`）；`api/files.js` 刪除 |
| `chat/{編號}/{檔名}` | 聊天附件與任務提交的附件（編號＝`f_xxx`） | 同上 | 同上 |

- 單檔上限 10MB（`api/files.js` 的 `MAX_FILE`，權杖也帶這個上限）。路徑固定、可覆蓋，所以重傳同一個檔案不會多一份。
- 中繼資料存在訊息的 `files[]` 或 `library_uploads` 紀錄：`id` str、`name` str、`type` str、`size` int、`url` str、`path` str（`library_uploads` 另有 `by`、`folder` 等，見 3.5）。

### 3.2 `real-data.js`：`window.REAL_DATA`

寫入：爬蟲 repo `scripts/export_radar.py`。讀取：`real-merge.js`、`real-db.js`、`views-market.js`、`js/chartlab.js`、`tools/translate-data.mjs`（經 `R.REAL`、`D.REAL`）。

| 區塊 | 欄位與型別 |
|---|---|
| `meta` | `snapshot_at` str、`today` str、`self_company` str、`counts` {`products` int、`news` int、`regs` int、`shelf` int} |
| `products`（376 筆） | `id` str、`co` str（公司代碼）、`name` str、`short` str、`line` str（`inv`／`par`／`mort`／`usd`）、`sub` str（險種細類）、`cur` str、`launch` str、`status` str、`channel` str[]、`min` str、`minTwd` num?、`age` str、`pay` str、`term` str、`coverage` str、`fees` {}、`premCharge` num、`surrMax` num、`feeIdx` num?、`guarantee` num?、`declared` num、`predetermined` num?、`riders` str、`funds` num?、`dividend` str、`deathType` str、`minGuar` str、`segment` str、`pros` str[]、`cons` str[]、`conf` {}（欄位信心）、`reviewed` bool、`real` bool、`auto` bool（規則抽取）、`src` str、`versions` []、`articles` int、`missing` str[]、`feat` {}、`banks` str[]、`declaredMonth` str、`rateSrc` str、`rateHist` [{}] |
| `news`（31 筆） | `id` str、`d` str（日期）、`t` str（標題）、`src` str、`real` bool、`auto` bool、`url` str、`gist` str（一行主旨）、`lines` str[]、`imp` int（1–5）、`why` str、`prods` str[]、`prodCount` int、`srcId` str、`cat` str、`co` str[]、`ch` str、`cur` str、`seg` str、`ev` str?、`en` {}?、`sum` str[]（重點摘要）、`impact` {}（`dir`、說明）、`ai` {}（AI 判讀） |
| `regs`（67 筆） | `id` str、`d` str、`t` str、`src` str、`real` bool、`auto` bool、`url` str、`gist` str、`lines` str[]、`imp` int、`why` str、`prods` str[]、`prodCount` int、`srcId` str、`topic` str、`status` str、`analysis` str、`design` str[]（商品設計建議）、`affected` str[]（受影響險種）、`ai` {} |
| `market` | `supply` {`as_of`、`from_12m`、`conclusions`、`companies`、`quarters`、`recent`}；`demand` {`as_of`、`lines`、`conclusions`、`ytd_label`、`ytd_last_label`、`ytd`、`monthly`、`annual`、`investment_ref`、`source`}；`companies` {`period`、`n_companies`、`conclusions`、`indicators`、`growth_trend`、`source`}；`fx_share` {`title`、`press`、`date`、`url`、`pdf`、`points`}；`macro` {`series`、`cbc`、`curve`、`assets`、`spread`、`conclusions`}；`audience` {`mortgage_age`、`mortgage_terms`、`mortgage_stock`、`population`、`conclusions`} |
| `shelf` | `as_of` str、`banks` [{銀行、上架商品}] |
| `rates` | `months` str[]、`latest` str、`prev` str、`market` {}、`dist` [{`co`、`n`、`min`、`p25`、`med`、`p75`、`max`}]、`moves` {}、`history` [{}]、`last_change` str、`movers` [{}]、`series` [{}]、`companies` [{}]、`market_trend` [{}] |
| `sources`（14 筆） | `id` str、`name` str、`type` str、`freq` str、`status` str、`last` str、`items` int |

### 3.3 其他靜態資料檔

| 檔案 | 全域變數 | 欄位與型別 | 寫入 | 讀取 |
|---|---|---|---|---|
| `real-data-en.js` | `window.I18N_DATA_EN` | {中文原文 str: 英文 str} | `tools/translate-data.mjs` | `js/i18n.js` |
| `js/i18n-data-en.js` | `window.I18N_DATA_EN` | 同上（手寫） | 手寫 | `js/i18n.js`、`tools/translate-data.mjs` |
| `js/i18n-en.js`、`js/i18n-en-legacy.js` | `window.I18N_EN` | {中文介面文字: 英文} | 手寫 | `js/i18n.js`、`tools/translate-data.mjs` |
| `js/mock-summaries.js` | `window.MOCK_SUMMARY` | `news` {id: str}、`regs` {id: {`line` str、`sum` str}} | 手寫 | `core.js`（`R.newsSummary`、`R.regSummary`） |
| `js/library-data.js` | `window.LIBRARY_FILES` | [{`id` str、`name` str、`folder` str、`dept` str、`type` str、`size` int、`updated` str、`desc` str、`keywords` str[]、`roles` str[]、`sheets` [{名稱、列}]、`doc` str}] | `mock_data/build_library.py` | `js/library.js`、`js/task-refs.js` |
| `data.js` | `window.RADAR_DATA` | `TODAY` str、`LINES` {代碼: {`id`、`name`、`en`、`slot`}}、`CATS` str[]、`COMPANIES` [{`id`、`name`、`full`、`self`、`type`、`group`、`channels`、`lines`、`facts`、`strategy`、`kpi`}]、`TEAM` [{`id`、`name`、`role`}]、`SOURCES` [{`id`、`name`、`type`、`freq`、`status`、`last`、`items`、`err`}]、`INBOX`、`REGS`；以及會被換掉的 `PRODUCTS`、`NEWS`、`MARKET`、`RATE_MONTHS`、`RATES`、`FUNDS`、`IDEAS` | 手寫；`real-merge.js` 執行時改寫 | 幾乎所有舊頁面（經 `R.D`） |
| `data-live.js` | `window.RADAR_LIVE` | `generated` str、`asOf` str、`REGS` [] | 舊版爬蟲 | 停用（沒有被載入） |

### 3.4 `mock/mock-db.js`：`window.MOCK_DB`，以及 `mock_data/*.csv`

寫入：`mock_data/build_mock_db.py`（CSV 由 `mock_data/generate_mock.py` 產生）。執行時 `real-db.js` 改寫。讀取：`js/api.js`（mock 模式）、`tools/test_api.js`。

| 表 | 用途 | 欄位與型別 | `real-db.js` 之後 |
|---|---|---|---|
| `meta` | 產生資訊 | `generated_at` str、`note` str | — |
| `companies` | 公司 | `id` str、`name` str、`short_name` str、`is_self` bool、`group_name` str | 真實資料 |
| `products` | 商品 | `id` str、`company_id` str、`name` str、`line` str（`investment`／`participating`／`mortgage_term`／`usd_interest`／`annuity`／`health`）、`currency` str、`channels` str[]、`status` str（`on_sale`／`discontinued`／`suspended`）、`launch_date` str、`end_date` str?、`source_url` str?、`is_mock` bool | 真實資料 |
| `product_versions` | 規格快照 | `id` str、`product_id` str、`captured_at` str、`specs` {}、`doc_url` str?、`is_mock` bool | 真實資料 |
| `declared_rates` | 宣告利率 | `product_id` str、`month` str、`rate_pct` num、`currency` str | 真實資料 |
| `premium_samples` | 保費試算樣本 | `product_id` str、`age` int、`gender` str、`pay_years` int、`sum_insured` int、`annual_premium` int | 清空 |
| `fund_lineups` | 投資標的 | `product_id` str、`fund_code` str、`fund_name` str、`asset_class` str、`first_seen` str、`last_seen` str | 清空 |
| `events` | 所有情報都是事件 | `id` str、`type` str（`news`／`new_product`／`product_change`／`rate_change`／`regulation`／`sales_alert`／`fund_change`）、`title` str、`summary` str、`impact_text` str、`impact_dir` str（`positive`／`negative`／`neutral`）、`importance` int（1–5）、`lines` str[]、`company_ids` str[]、`product_ids` str[]、`roles` str[]、`sources` [{}]、`detail` {}、`ai_confidence` num、`is_mock` bool、`published_at` str、`created_at` str、`dedup_key` str | 真實資料 |
| `market_stats` | 市場統計 | `period` str、`metric` str、`dimension` str、`value` num、`unit` str、`source` str、`source_url` str、`is_mock` bool | 真實資料 |
| `banks` | 銀行 | `id` str、`name` str、`is_mock` bool | 真實資料 |
| `bank_sales` | 銀行月銷量（模擬） | `bank_id` str、`month` str、`line` str、`product_id` str、`policies` int、`premium_twd` int、`is_mock` bool | 清空 |
| `customer_segments` | 客群輪廓（模擬，依季） | `bank_id` str、`quarter` str、`line` str、`age_band` str、`gender` str、`policies` int、`avg_premium_twd` int、`is_mock` bool | 清空 |
| `handoffs` | 跨部門交辦 | `id` str、`event_id` str、`from_role` str、`to_role` str、`created_by` str、`assignee` str、`status` str（`open`／`in_progress`／`done`）、`note` str、`created_at` str、`updated_at` str | 指向真實事件的示範交辦 |
| `ai_reports` | 週報、比較、battle card | `id` str、`kind` str（`daily_brief`／`weekly`／`compare`／`sales_insight`／`battle_card`）、`role` str、`scope_key` str、`lang` str、`content_md` str、`sources` [{}]、`model` str、`created_at` str、`confidence` num、`is_mock` bool | 依真實事件以規則產生 |
| `profiles` | 使用者與角色 | `user_id` str、`name` str、`role` str | 示範資料 |

CSV（全部有 `is_mock` bool 欄）：

| 檔案 | 列數 | 欄位與型別 |
|---|---|---|
| `mock_data/banks.csv` | 8 | `id` str、`name` str |
| `mock_data/self_products.csv` | 8 | `id` str、`company_id` str、`name` str、`line` str、`currency` str、`launch_month` str |
| `mock_data/bank_sales.csv` | 904 | `bank_id` str、`month` str、`line` str、`product_id` str、`policies` int、`premium_twd` int |
| `mock_data/customer_segments.csv` | 8,624 | `bank_id` str、`month` str、`line` str、`product_id` str、`age_band` str、`gender` str、`policies` int、`avg_premium_twd` int |

### 3.5 瀏覽器儲存

| 鍵 | 種類 | 欄位與型別 | 寫入 | 讀取 |
|---|---|---|---|---|
| `radar-state-v1` | localStorage | 全站狀態 `window.S`：`role` str、`lang` str、`watch` {`co` str[]、`line` str[]、`kw` str[]、`prod` str[]}、`rules` [{`id`、`type`、`label`、`on` bool…}]（通知規則）、`freq` str、`email` bool、`read` {id: bool}、`fb` {}、`comments` {key: [{`u` str、`ts` str、`t` str}]}、`assign` []、`folders` []、`reviews` {}、`votes` {}、`audit` []、`ai` {`calls`、`live`、`demo`、`inChars`、`outChars` int、`by` {}、`byProvider` {供應商: {`calls`、`in`、`out`、`fallback` int}}（F42）}、`chats` []、`tables` []、`cmp` str[]（比較清單）、`sourcesOff` {}、`users` [{`id`、`perm`、`pw`?、`profile`?…}]（本機模式帳號）、`tagsExtra` []、`cats`、`budget` int，以及舊功能留下的 `newsExtra`、`productsExtra`、`ideasExtra`、`ingested`、`ideaComments` | `core.js`（`R.save`）、`auth.js`、各頁 | 各頁 |
| `radar-state-v1:code` | localStorage | 團隊密碼 str | `core.js`（`AI.setCode`） | `core.js` |
| `radar-state-v1:session` | sessionStorage 或 localStorage（勾「記住我」） | 登入狀態 {`uid`、token…} | `auth.js` | `auth.js` |
| `radar-state-v1:last`、`radar-state-v1:lock` | localStorage | 上次登入帳號；本機模式的鎖定 | `auth.js` | `auth.js` |
| `radar-collab-v1` | localStorage（寫不進去時暫存在記憶體） | `tasks` [{`id` str、`batch` str、`title` str、`desc` str、`due` str、`type` str（個人／`group`）、`assignees` str[]、`by` str、`createdAt` str、`status` str（`in_progress`／`submitted`／`done`…）、`submissions` [{`by`、`at`、`text`、`files`（同訊息的 `files`）}]、`history` [{`at`、`by`、`action`、`comment`?}]}]；`msgs` [{`id` str、`conv` str（`all` 或 `dm:a\|b`）、`from` str、`at` str、`text` str、`files` [{`id`、`name`、`type`、`size`、`url` str?、`path` str?}]（伺服器模式有 `url`）、`sys` bool?、`task` str?、`ai` bool?、`_pending` bool?（只在本機：還沒送到伺服器）}]；`reads` {uid: {conv: 時間 str}}；`members` {`added` [{`id`、`name`、`role`…}]、`removed` str[]}；`_cache` {uid: 快取標記 str}（跟 `radar-sync-v1:` 的 `cid` 對不上就從頭重拉） | `js/collab.js`、`js/sync.js`（合併） | `js/collab.js`、`js/home.js`、`js/sync.js` |
| `radar-charts-v1` | localStorage | [{`id` str、`title` str、`q` str、`plan` {}、`conclusion` str、`by` str、`byName` str、`at` str、`snapshot` str、`live` bool}] | `js/chartlab.js`、`js/sync.js` | `js/chartlab.js`、`js/sync.js` |
| `radar-chartlab-uploads-v1` | localStorage | [{`id` str、`name` str、`source` str、`desc` str、`rows` [{欄位: 值}]}] | `js/chartlab.js`、`js/sync.js` | `js/chartlab.js`、`js/sync.js` |
| `radar-library-uploads-v1` | localStorage | [{`id` str、`by` str、`name` str、`folder` str、`dept` str、`desc` str、`updated` str、`size` int、`type` str、`keywords` []、`url` str?、`path` str?（伺服器模式）、`b64` str?（本機模式或還沒搬移的舊檔，不會推上伺服器）、`legacy` bool?（伺服器上的舊紀錄，內容還沒搬到雲端）、`sheets`?（預覽）、`deleted` bool?（墓碑）}] | `js/library.js`、`js/sync.js`、`js/files.js`（搬移） | `js/library.js`、`js/sync.js`、`js/files.js` |
| `radar-sync-v1:` | localStorage（後面接帳號編號） | `ver` int、`after` str（分批拉到一半的位置）、`cid` str（快取標記）、`h` {集合: {項目: 雜湊}}（上次同步的紀錄） | `js/sync.js` | `js/sync.js` |
| `radar-task-refs-v3` | localStorage | {任務編號: [{`id`、`why`}]}（AI 挑的相關資料） | `js/collab.js` | `js/collab.js`、`js/task-refs.js` |
| `radar-ai-model` | localStorage | 使用者選的模型 str（`auto` 或模型編號） | `core.js` | `core.js` |
| `radar-assistant-mode-v1` | localStorage | AI 研究助理的模式 str（`chat`／`agent`，F51） | `views-ai.js` | `views-ai.js` |
| `radar-lang` | localStorage | `zh`／`en` | `js/i18n.js` | `js/i18n.js` |
| `radar-theme` | localStorage | `light`／`dark`／`system` | `auth.js` | `auth.js` |
| `radar-market-open` | localStorage | 市場數據展開的分類 | `views-market.js` | `views-market.js` |
| `demo_role` | localStorage | 示範角色 str | `js/roles.js` | `js/roles.js` |
| `mock_banner_closed` | localStorage | 是否關掉模擬資料橫幅 | `js/components.js` | `js/components.js` |
| `radar-files` | IndexedDB（store `files`，keyPath `id`） | {`id`、`name`、`type`、`size`、`blob`}，**本機模式**的聊天附件（只在傳送者的電腦）；伺服器模式不再寫入，舊的由搬移上傳後刪掉 | `js/collab.js` | `js/collab.js`（含 `_migrateFiles`） |

### 3.6 外部資料來源（都由爬蟲 repo 抓取）

知識庫另外：唯讀讀爬蟲的 `intel.db`（`CRAWLER_DB_PATH`；2026-11-27 起 clone 在 `~/Desktop/Market-Insight-Platform`，跟網站 repo 並排），並照新聞的原文網址去抓全文（經濟日報、自由時報、中央社等，遵守 robots.txt）。

各壽險公司官網商品條款（法巴、國泰、富邦、凱基、台灣人壽）；兆豐、華南、永豐銀行官網保險商品上架清單；國泰、保誠、凱基、台灣人壽、南山官網宣告利率；金管會新聞稿、法規草案預告、裁罰；保發中心法規異動與函釋；保發中心保費收入（104113）、保險局公司指標（7191）；新聞 RSS（中央社、自由時報、經濟日報）；FRED（美債殖利率等）；行政院主計總處（政府資料開放平臺 6019、9663）；聯徵中心房貸、國發會人口。各來源最後抓取時間在 `REAL_DATA.sources`。

### 3.8 知識庫 `kb/data/kb.db`（SQLite；只在 Brian 的電腦，不進 git）

由 `kb/build.py` 寫入、`kb/index.py` 與 `api/_kb/search.js` 讀取。另有 `kb/data/cache/<sha256 前 32 碼>.html`：新聞頁原始 HTML 快取。

| 表 | 欄位（型別） | 說明 |
|---|---|---|
| `meta` | `k` str PK、`v` str | `built_at`：最後建置時間 |
| `docs` | `key` str PK（`site:N500`、`crawler:<source_id>:<item_key>`、`clause:<raw_doc_id>`）、`kind` str（`news`／`reg`／`notice`／`clause`）、`source`、`site_id`（`N…`／`G…`／`P…`，對不到時空）、`title`、`date`、`url`、`company`（網站公司代碼）、`line`（戰場）、`content_hash`、`pipeline`、`text_source`（`fulltext`／`lead`／`summary`／`clause`）、`fetch_status`（`ok`／`failed`）、`fetch_error`、`text_len` int、`updated_at` | 每份文件一筆；`content_hash`＋`pipeline` 沒變就不重做 |
| `cards` | `doc_key` str PK、`json` str（知識卡：`category`、`companies`、`lines`、`points`、`numbers`[{`value`、`unit`、`what`、`quote`}]、`products`、`impact`、`summary`）、`model`（`供應商/模型`）、`dropped` str（被驗證丟掉的值）、`created_at` | 新聞與法規才有；條款沒有 |
| `chunks` | `id` int PK、`doc_key`、`ord` int、`path`（出處路徑）、`text`、`kind`、`site_id`、`url`、`date`、`page` int、`company`、`line`、`is_card` int | 檢索單位 |
| `chunks_fts` | FTS5（`path`、`text`；`tokenize='trigram'`；外部內容表 `chunks`） | 關鍵字索引 |
| `vectors` | `chunk_id` int PK、`model` str、`dim` int、`vec` blob（float32） | 本機 Ollama 的 embedding；沒裝 Ollama 時是空的 |

### 3.7 刻意不存的資料

- 法巴或銀行的真實內部資料、真實客戶資料（競賽限制）。
- 密碼明文：伺服器只存 scrypt 雜湊；本機模式存 SHA-256 雜湊。
- AI 金鑰：只在 Vercel 環境變數；團隊密碼只存在使用者自己的瀏覽器。
- 銀行銷量、客群輪廓、保費樣本、投資標的：沒有公開來源，`real-db.js` 清空。
- 刪除紀錄：同步沒有刪除功能，訊息、任務、圖表不會被同步刪除。
- 伺服器帳號模式下，檔案內容不進 localStorage、IndexedDB、Redis（README R12）；只存中繼資料與網址。
- 知識庫（新聞全文、知識卡、索引）不進 git、不部署到線上（README R16、明確不做）；只在 `kb/data/`。

## 4. 主要流程

### A. 共通

**A1 打開網站**
1. `index.html` 依序載入：`mock/mock-db.js` → `js/api.js` → `js/roles.js` → `js/i18n.js` → `js/i18n-en.js` → `js/i18n-en-legacy.js` → `js/i18n-data-en.js` → `js/components.js` → `data.js` → `real-data.js` → `real-data-en.js` → `real-merge.js` → `real-db.js` → `js/mock-summaries.js` → `core.js` → `charts.js` → `views-intel.js` → `views-product.js` → `views-market.js` → `views-ai.js` → `views-system.js` → `js/home.js` → `js/pages.js` → `js/account.js` → `js/files.js` → `js/library-data.js` → `js/library.js` → `js/task-refs.js` → `js/collab.js` → `js/chartlab.js` → `js/sync.js` → `auth.js` → `boot.js`。
2. `core.js` 讀 `radar-state-v1` 建 `window.S`；各 `views-*.js`、`js/*.js` 在 `R.ROUTES` 註冊頁面。
3. `boot.js` 最後呼叫 `R.authBoot()`（`auth.js`）：打 `GET api/v1/auth/status`，`enabled:true` → 伺服器模式；否則本機模式。有登入狀態就直接進站，否則顯示登入畫面。
4. `boot.js` 接著呼叫 `R.AI.init()`（`core.js`）：打 `GET api/ai` 檢查 AI 狀態，`R.renderAIChip` 顯示「AI 即時連線」或「AI 未登入」。

**A2 登入、登出**
1. 伺服器模式：`auth.js` → `POST api/v1/auth/login` → `api/acct.js` `login()`（鎖定檢查 `acct:lock:{email}`、`checkPw`、寫 `logins`）→ 回 token；`auth.js` 存進 `radar-state-v1:session`，呼叫 `R.sync.start`（流程 C1）。
2. 本機模式：`auth.js` 比對 `S.users` 裡的 SHA-256 雜湊（沒改過密碼就是 `cardif2026`）。
3. 登入後 `R.applyPrefs`、`R.applyTheme`，`R.route()` 進首頁或 hash 指定的頁面。登出：`R.logout` 清 session、`R.sync.stop`。

**A3 換頁** — hash 改變 → `core.js` `R.route()`：`R.current()` 取頁面代碼（找不到就是 `home`）→ `R.renderNav()` → 關掉彈窗 → `R.ROUTES[代碼](view)`；頁面出錯時顯示「這一頁載入失敗」。

**A4 全站搜尋** — 頁首搜尋框 → `core.js` `R.search(q)` 在情報、商品、公司、法規找最多 14 筆 → 點結果經 `R.openTarget` 打開。

**A5 通知鈴** — `core.js` `R.notifications()`（追蹤的公司、通知規則 `S.rules`、任務 `R.collab.taskNotifs`）→ `R.renderBell` → 點一則 `R.openNotif`。

**A6 AI 設定與團隊密碼** — 頭像選單「AI 設定」→ `boot.js` `R.aiSheet` → 輸入密碼 `R.AI.setCode`（存 `radar-state-v1:code`）→ `R.AI.init` 重新檢查；選模型 `R.AI.setModel`（存 `radar-ai-model`）。

**A7 AI 呼叫（所有 AI 功能共用）**
1. 頁面呼叫 `R.AI.run({feature, prompt, json, tier, onText, signal, demo, cache, images})`（`core.js`）。
2. 已連線 → `window.API.chat`（`js/api.js`）`POST api/ai`，header `x-access-code`，body `{messages, images, tier, model}`。
3. `api/ai.js` `POST`：`authorized()` → `checkMessages()` → `api/_ai/providers.js` `complete()`：`plan()` 排出要試的供應商與模型（`tier: quick` 用各家的短任務模型、有圖片用能讀圖的、使用者選的那家先試）→ 依序呼叫，失敗而且還沒送出文字就換下一家 → NDJSON 串流，最後一行帶實際用的供應商、模型、token 與切換紀錄。
   - 2026-11-27 實測：Groq 免費層每分鐘 8,000 token，研究助理這種帶整個資料庫的長 prompt 會被拒（413），只能靠 Gemini；Ollama Cloud 的帳號回 402（額度用完）。
4. `R.AI.run` 累計用量到 `S.ai`（含 `byProvider`）、記下 `R.AI.last`、可快取結果；沒連線、沒密碼、伺服器沒金鑰時改用 `demo` 回覆，畫面標「示範回覆（預先產生）」。
5. 本機：`dev-server.js` 沒金鑰時把 `/api/ai` 轉到 `AI_PROXY`（預設正式站）。

**A8 語言與外觀** — 頁首語言切換 → `js/i18n.js` `I18N.setLang`（存 `radar-lang`）→ `I18N.apply` 換靜態文字、重畫頁面；資料文字 `I18N.d` 查 `real-data-en.js`、`js/i18n-data-en.js`。外觀 → `auth.js` `R.applyTheme`（存 `radar-theme`）。

**A9 留言** — 新聞、法規、圖表等項目的留言區 `core.js` `R.collabBlock`／`R.bindCollab` → 寫 `S.comments[key]`、發 `syncdirty` → 流程 C1 同步。

**A10 匯出** — `core.js` `R.exportXLSX(檔名, sheets)`：`R.loadScript(R.LIB.xlsx)` → SheetJS 產生 → `R.saveFile` 下載。用在市場數據、AI 研究助理。`R.exportPPTX` 還在但目前沒有頁面呼叫。

### B. 頁面

**B1 首頁 `#home`** — `js/home.js` `R.ROUTES.home`：依 `R.session` 的角色從 `ORDER` 取 3 張海報主題，各自從 `R.allNews`、`R.REAL.rates`、`R.topRegs`、市場資料挑內容；最新情報 5 則（`R.allNews`）；我的任務（`R.collab.tasks()`，主管看 `submitted`、成員看 `in_progress`）。

**B2 新聞動態 `#intel`** — `views-intel.js` `R.ROUTES.intel`：`R.allNews()` 依分類、險種、公司篩選 → `R.newsRow` 列表 → 點開 `R.openNews`（摘要 `R.newsSummary`、AI 判讀 `R.aiReadHTML`、相關商品、原文連結、留言 A9）；`#intel?news=<id>` 直接打開。

**B3 法規動態 `#regs`** — `views-intel.js` `R.ROUTES.regs`：`D.REGS`（置頂 `R.REG_PINNED`、排序 `R.regScore`）→ `R.openReg`（`R.regLine` 一句白話、`R.regSummary`、受影響險種、商品設計建議）。

**B4 事件詳細 `#event?id=`** — `js/pages.js` `R.ROUTES.event` → `API.getEvent`（`js/api.js` → `MOCK_DB.events`，已被 `real-db.js` 換成真實事件）→ `UI.renderEventCard`、相關商品、`UI.renderHandoffList`；交辦按鈕 `UI.openHandoffDialog` → `API.createHandoff`。

**B5 商品資料庫 `#products`** — `js/pages.js` `R.ROUTES.products` → `API.listProducts`（篩公司、險種、已追蹤公司 `R.productFilter`）→ 勾 2–4 張 → `#compare?ids=`。

**B6 商品詳細 `#product?id=`** — `js/pages.js` `R.ROUTES.product` → `API.getProduct`（規格、版本、相關事件）→ `API.diffProduct` → `UI.renderDiffTable`；規格欄位名稱用 `R.SPEC`（`views-product.js`）。

**B7 並排比較 `#compare?ids=`** — `js/pages.js` `R.ROUTES.compare` → `API.listProducts`＋`API.marketPeers`（同險種、可限細類）→ 差異欄位標底色、規格定位矩陣、機制矩陣 → 按「AI 比較分析」→ `API.compare` 準備資料＋A7。

**B8 市場數據 `#market`** — `views-market.js` `R.ROUTES.market` → `R.marketItems()` 從 `REAL_DATA.market`、`rates` 組出各卡片，依 `GROUPS` 分類收合（展開狀態存 `radar-market-open`）→ `charts.js` 畫圖（期間按鈕、拖曳放大、勾選線條）→ 「匯出」A10；`#market?item=rates` 直接打開宣告利率卡（舊 `#rates` 會轉來這裡）。

**B9 競爭公司 `#companies`** — `views-market.js` `R.ROUTES.companies` → `D.COMPANIES`（`real-merge.js` 補上公司指標）→ `R.openCompany`（商品結構、銀行上架、宣告利率、公司指標、近期情報，都由規則整理）。

**B10 AI 研究助理 `#assistant`** — `views-ai.js` `R.ROUTES.assistant`：使用者問題＋`R.assistantRules()`＋`R.ctxNews`、`R.ctxProducts`、`R.ctxRegs`、`R.ctxCompanies`（`core.js`）組成提示 → A7 → 回答用 `R.md` 顯示，資料編號用 `R.citeHTML` 可點開原文；表格可匯出 Excel；`R.pendingQ` 讓導覽預先填問題。**Agent 模式**（F51）：`askAgent()` → `js/api.js` `API.agent` → C11 → 每個 `step` 事件即時畫在步驟清單（一題約 20–60 秒）→ `final`、`verify` 事件畫答案、查證區與追問；對話存檔照舊（`S.chats` 的 turn 多一個 `agent` 欄位）。

**B11 AI 製圖助手 `#chartlab`** — `js/chartlab.js` `R.ROUTES.chartlab`：問題＋資料集清單 → A7（要求 JSON 計畫）→ 檢查資料集與欄位都存在（不合格當「找不到」）→ 程式篩選、分組、計算 → 畫圖或 Mermaid 流程圖或 SVG 心智圖 → 「存到團隊圖表庫」寫 `radar-charts-v1`、發 `syncdirty`；上傳 Excel／CSV（自動判斷 UTF-8／Big5）寫 `radar-chartlab-uploads-v1`；示範模式只能回答範例題。

**B12 AI 可信度 `#trust`** — `views-system.js` `R.ROUTES.trust`：資料來源（`REAL_DATA.sources`）、限制、人工覆核、正式版架構說明。

**B13 檔案 `#library`** — `js/library.js` `R.ROUTES.library`：`window.LIBRARY_FILES`＋`radar-library-uploads-v1` → 5 個資料夾、跨資料夾搜尋 → 預覽（工作表、文件文字、PDF 用 iframe）→ 下載（`assets/library/`、雲端網址或本機 data URL；舊檔還沒搬到雲端時顯示說明）→ 上傳（`buildUploadRecord`：伺服器模式流程 C7、本機模式 data URL；Excel 用 SheetJS 讀預覽，`capSheets` 限制大小）→ 寫 `radar-library-uploads-v1`、發 `syncdirty` → 上傳者或主管可刪除（`deleteUpload` → `R.files.remove` → `api/files.js` `remove()` 刪雲端檔案 → 寫墓碑）；`#library?file=<id>` 直接打開。

**B14 個人帳戶 `#account`** — `js/account.js` `R.ROUTES.account` → `R.acct` 讀寫：伺服器模式打 `me`（PATCH）、`me/password`、`me/logins`；本機模式寫 `S.users`。

**B15 追蹤與通知 `#watch`** — `views-system.js` `R.ROUTES.watch`：左邊通知（`R.notifications`），右邊追蹤的公司（`R.follow`、`R.unfollow`、`R.followMap`）；點公司會強調它的通知。

**B16 團隊協作 `#collab`**
1. `js/collab.js` `R.ROUTES.collab`：左邊任務（清單、行事曆），右邊聊天室（群組 `all`、私訊 `dm:a|b`）。
2. 指派：`R.collab.assign` → 寫 `radar-collab-v1.tasks`＋系統訊息 → 發 `collabchange` → `flushOrWarn()`（伺服器模式立刻 `R.sync.flush()`，失敗提示「會自動重試」）。提交：`R.collab.submit`（附件 `putFile`：伺服器模式流程 C7，本機模式 IndexedDB `radar-files`）。審核：`R.collab.review`（完成或退回）。
3. 任務的相關資料：`R.taskRefs.suggest`（`js/task-refs.js`，A7；失敗時關鍵字比對）→ 結果存 `radar-task-refs-v3`；點連結後畫面下方有「回到任務」（`R.collab.clearBack`）。
4. 訊息：`R.collab.send` → 伺服器模式先寫一筆 `_pending` → `R.sync.pushNow` → 成功 `_ack` 拿掉 `_pending`；失敗留著，畫面顯示「未送出」＋「重試」（`R.collab.retry`），下次同步也會自動重送；本機模式直接寫本機。打 `@AI` → `R.collab.askAI`（`R.assistantRules`＋A7，回覆由提問者帳號送出，標 `ai: true`）；主管「討論轉任務」→ `R.collab.draftTasks`（A7 產生草稿，確認後才建立）。
5. 成員：主管 `R.collab.addMember`、`removeMember`；未讀 `R.collab.unreadTotal` → `R.renderChatBadge`。
6. 同步狀態：聊天室上方 `syncLine()` 顯示 `R.sync.label()`（本機模式／同步中／已同步 HH:MM／離線，N 則待送出／同步失敗），檔案儲存沒設定時加註；收到 `syncstatus`、`filestatus` 時重畫。

**B17 後台管理 `#admin`** — `views-system.js` `R.ROUTES.admin`：非管理員只看到提示；N1 資料來源（`REAL_DATA.sources`、`S.sourcesOff`）、N2 公司與戰場、N3 使用者與權限（伺服器模式 `admin/users`、`admin/users/{id}`、`reset-password`；本機模式寫 `S.users`）、N4 AI 用量（`S.ai`）、N5 操作紀錄（`S.audit`；伺服器的 `acct:audit`）、N6 分類與標籤。

**B18 Demo 導覽** — `views-system.js` `R.tour(i)`：5 步（首頁海報 → 打開最重要的一則情報 → 法巴與同細類競品並排比較 → 團隊協作 → 問 AI），每步 `R.go` 換頁並標出區塊。

### C. 背景工作

**C1 團隊共享同步（伺服器為正本）**
1. 登入伺服器帳號後 `auth.js` 呼叫 `R.sync.start(uid, token)`（`js/sync.js`）：讀 `radar-sync-v1:{uid}`；`radar-collab-v1._cache[uid]` 跟 `cid` 對不上（本機快取被清掉）就從 `since=0` 重拉 → `R.files.status()` → `R.files.migrate()`（流程 C8）→ 第一次 `tick()`。
2. 推：送出訊息用 `pushNow()` 直接寫；其他變動收到 `collabchange`／`syncdirty` → `dirty()`（`localItems()` 收集本人有資格上傳的項目，`clean()` 拿掉 `_` 欄位與 `b64`，跟雜湊比對；`_pending` 的訊息一律重送）→ `POST api/v1/shared/push` → `api/sync.js` `writeItems()`：`allowed()`、拒絕 data URL、`shared:ver` 加一、後寫的贏 → `acked()` 記雜湊、`R.collab._ack` 拿掉 `_pending`。
3. 拉：團隊協作頁每 8 秒、其他頁 30 秒 `GET api/v1/shared/sync?since=<ver>&after=<鍵>` → `pull()`（版本沒變時只花一次資料庫呼叫；只回 `visible()` 允許的；每批 500 筆或 1MB，`more:true` 時接著拉）→ `apply()` 合併（經 `R.collab._store`；自己還沒搬的舊檔保留本機 `b64`）→ 發 `collabchange`、`syncchange` 重畫。
4. 狀態：每次 `tick()` 更新 `R.sync.status()` 並發 `syncstatus`；斷線（`fetch` 失敗或 `navigator.onLine=false`）→ `offline`，其他錯誤 → `error` 並跳一次 toast；`online` 事件時馬上重試。

**C2 每日資料更新（爬蟲 repo → 本 repo）**
1. 爬蟲 repo：`scripts/schedule_radar.sh install` 裝的 launchd 每天 08:00、18:00 執行 `scripts/update_radar.py --push`。
2. 爬取 → 解析 → AI 判讀 → `scripts/export_radar.py` 寫本 repo 的 `real-data.js`。
3. 本 repo 在 `main` 分支時才 commit（只 commit `real-data.js`，訊息「資料自動更新：時間」）、push，再 `npx vercel deploy --prod`。

**C3 資料翻譯（手動）** — `node tools/translate-data.mjs`：讀 `real-data.js` 所有中文字串 → 扣掉已有英文的 → 分批送 AI → 寫回 `real-data-en.js`。`--check` 只列缺幾筆。

**C4 產生模擬資料（手動）** — `python3 mock_data/generate_mock.py` → 4 個 CSV → `python3 mock_data/build_mock_db.py` → `mock/mock-db.js`；`python3 mock_data/build_library.py` → `assets/library/*`＋`js/library-data.js`。

**C5 部署** — Brian push 到 GitHub `main` → Brian 的 Vercel 專案 `product-intel-radar` 自動部署（Hobby 方案只自動部署 Brian 本人的 commit；隊友的 commit 等 Brian 下次 push 或按 Redeploy）→ Vercel 提供 `VERCEL_GIT_COMMIT_SHA`，`api/_acct/version.js` 回報版本 → `node tools/check_deploy.mjs` 檢查。第一次有人打開時 `api/acct.js` `ensureSeed()` 建立 6 個示範帳號（兩個專案共用同一個 Redis，已建立過就不會再建）。備份網址（Aaron 的專案）不再部署新版。

**C6 本機開發** — `npm run dev` → `dev-server.js`：靜態檔、`/api/v1/*` 交給 `api/acct.js`／`api/sync.js`／`api/files.js`、`/api/ai` 交給 `api/ai.js` 或轉發；`ACCT_MEMORY=1 npm run dev` 測伺服器帳號模式（資料庫與檔案儲存都用記憶體）。

**C7 上傳檔案（伺服器帳號模式）**
1. `js/collab.js` `putFile()` 或 `js/library.js` `buildUploadRecord()` 呼叫 `R.files.upload(file, { scope, id })`（`js/files.js`）。
2. `POST api/v1/files/token` → `api/files.js` `token()`：登入、`scope`、大小（10MB）檢查 → Blob 模式 `api/_files/blob.js` `clientToken()`；記憶體模式回 `upload_url`；都沒有回 503「檔案儲存還沒設定」。
3. Blob 模式：瀏覽器 `import()` jsdelivr 的 `@vercel/blob@2.9.0/client`，`put(pathname, file, { access: "public", token })` 直接傳到 Blob，拿到網址；記憶體模式：`PUT api/v1/files/put?path=` → `memPut()`。
4. 回傳中繼資料 → 寫進訊息 `files[]` 或 `library_uploads` 紀錄 → 流程 C1 同步。

**C9 知識庫建置（F37–F40，Brian 的電腦）** — 爬蟲 repo `python -m scheduler.run --all` → `--parse`（寫 `intel.db`；不跑 `update_radar.py`，不會改 `real-data.js`、不部署）→ 開著 `npm run dev`（知識卡用本機 `/api/ai`）→ `kb/.venv/bin/python -m kb.build`：`kb/sources.py` `all_docs()` → 每份文件比 `content_hash`＋`PIPELINE`，沒變就跳過 → 新聞用 `kb/fetch.py` 抓頁、`kb/extract.py` 抽正文 → `kb/chunk.py` 切段 → `kb/cards.py` 知識卡（驗證後）→ `kb/index.py` `replace_doc()` → 本機 Ollama 有 `EMBED_MODEL` 時補向量 → `--stats` 檢查。

**C10 知識庫檢索（F41）** — `GET /api/kb/search?q=` → `dev-server.js` → `api/kb.js` → `api/_kb/search.js` `search()`：`node:sqlite` 唯讀開 `kb.db` → `keyword()`＋（有向量而且 Ollama 開著時）`embed()`、`vector()` → `rrf()` → 前 k 段。之後 agent 的 `kb_search` 工具（F44）直接呼叫 `search()`。在 Vercel 上回 `local_only`。

**C11 AI agent（F43）** — `POST /api/agent { request, skill? }` → `api/agent.js`（`authorized()`）→ `api/_agent/loop.js` `runAgent()`：`api/_agent/skills.js` `loadAll()`（`agent/skills/*/SKILL.md`）→ 系統提示（skill 清單只有名稱與描述）→ 每輪 `api/_ai/providers.js` `complete({ tools })` → 模型回工具呼叫 → `agent/tools/index.js` 的註冊表＋`api/_agent/schema.js` 驗證 → `agent/tools/data.js`（讀 `api/_agent/data.js` 的 `real-data.js`）或 `agent/tools/kb.js`（讀 `api/_kb/search.js`）→ 結果包進資料區交回模型 → … → 模型回最終 JSON → `api/_agent/outputs.js` 驗格式、`api/_agent/verify.js` 查證 → NDJSON 串流 `step`…`final`、`verify`。
   - 2026-11-27 實測（Gemini `gemini-3.5-flash`）：「各家美元利變商品的宣告利率水準如何？」→ `use_skill` → `get_rates`，數字 29／29、出處 10／10 查證通過，約 47 秒；「最近哪些新聞跟分紅保單有關？」→ `list_news` 三次（知識庫還沒建），查證全過。
   - 同一次執行中途換供應商時（例如 Gemini 逾時換 Groq），之後的輪次優先沿用 Groq，而且對話裡有別家的工具呼叫時跳過 Gemini（Gemini 要求每個工具呼叫都有它自己的 `thought_signature`，不然 400）。

**C8 搬移舊資料（F31）** — `R.sync.start` 時 `R.files.migrate()`：`radar-library-uploads-v1` 裡有 `b64` 的紀錄 → `fetch(dataURL)` 轉成 Blob → `R.files.upload(..., { scope: "library", id })`（路徑固定，重跑覆蓋）→ 紀錄改存 `url`、刪 `b64` → 發 `syncdirty`；接著 `R.collab._migrateFiles()`：自己的訊息與提交裡沒有 `url` 的附件 → 從 IndexedDB 讀出 → 上傳 → 存 `url` → 刪 IndexedDB 裡的檔案。檔案儲存沒設定時跳過。

## 5. 設定與外部服務

**設定檔**

| 檔案 | 用途 |
|---|---|
| `package.json` | Node ≥20、`type: module`、`npm run dev`、相依 `@anthropic-ai/sdk` |
| `package-lock.json` | 鎖定套件版本 |
| `tools/package.json` | `tools/` 底下預設 CommonJS（給 `tools/test_api.js`） |
| `vercel.json` | Function 時限（`api/ai.js`、`api/agent.js`）、`api/agent.js` 要一起部署的檔案、`/api/v1`、`/api/kb` rewrites |
| `.vercelignore` | 不部署的檔案 |
| `.gitignore` | 不進 git 的檔案 |
| `.env.example` | 環境變數範本（只放名稱） |
| `.env` | 秘密設定檔（不進 git；名稱同 `.env.example`；`npm run dev` 讀；之後 `kb/` 的 Python 也讀；Claude Code 不讀） |
| `.claude/settings.json` | Claude Code 不能讀 `.env` |
| `.vscode/settings.json` | Claude Code 不套用 `.gitignore` |
| `js/api.js` 的 `CONFIG` | `USE_MOCK`、`FASTAPI_BASE`、`SUPABASE_URL`、`SUPABASE_ANON_KEY`（都還沒用） |
| `api/ai.js` 開頭常數 | `LIMITS`、`IMAGE_TYPES` |
| `api/_ai/providers.js` 開頭常數 | `PROVIDERS`（各家預設模型：Gemini `gemini-3.5-flash`／`gemini-3.1-flash-lite`、Groq `openai/gpt-oss-120b`／`openai/gpt-oss-20b`、Ollama `deepseek-v4-pro:0813`／`glm-5.3-flash`／讀圖 `kimi-k3`、Claude `claude-opus-5-5`）、`DEFAULT_ORDER`、`OLLAMA_CHOICES`、`MAX_TOKENS` 16000、`FIRST_BYTE_MS` 30 秒（工程預設） |
| `core.js` 的 `R.LIB` | CDN 函式庫網址與版本 |
| `js/files.js` 的 `BLOB_CLIENT` | `@vercel/blob@2.9.0/client` 的 jsdelivr 網址 |
| `api/files.js` 的 `MAX_FILE`、`api/sync.js` 的 `PAGE_ITEMS`、`PAGE_BYTES`、`MAX_BYTES` | 單檔 10MB、每批 500 筆或 1MB、各集合單筆上限（工程預設） |

**環境變數**（只寫名稱；本機的值在 `.env`，正式網站的值在 Vercel 專案設定。`node tools/check_env.mjs` 列出本機哪些已填）

| 名稱 | 用途 | 用在 |
|---|---|---|
| `OLLAMA_API_KEY` | Ollama Cloud 金鑰 | `api/_ai/providers.js`、`tools/translate-data.mjs`、`dev-server.js` |
| `ANTHROPIC_API_KEY` | Claude 金鑰（備用） | `api/_ai/providers.js`、`tools/translate-data.mjs`、`dev-server.js` |
| `ACCESS_CODE` | 團隊密碼（AI 功能要輸入；沒設就不檢查） | `api/ai.js` |
| `OLLAMA_MODEL`、`OLLAMA_MODEL_QUICK`、`OLLAMA_MODEL_VISION` | 覆寫報告／短任務／讀圖模型 | `api/_ai/providers.js` |
| `OLLAMA_MODELS` | 覆寫使用者可選的模型清單（`id\|名稱\|說明,…`） | `api/_ai/providers.js` |
| `OLLAMA_MODEL_TRANSLATE` | 覆寫資料翻譯用的模型 | `tools/translate-data.mjs` |
| `AI_PROVIDERS` | 供應商順序（逗號分隔，例如 `gemini,groq,ollama`）；沒設時 `gemini,groq,ollama,anthropic`；只用有金鑰的 | `api/_ai/providers.js`、`dev-server.js`（任一家有金鑰就不轉發） |
| `GEMINI_API_KEY`、`GEMINI_MODEL`、`GEMINI_MODEL_QUICK` | Gemini 金鑰、主力與短任務模型（預設 `gemini-3.5-flash`、`gemini-3.1-flash-lite`） | `api/_ai/providers.js` |
| `GROQ_API_KEY`、`GROQ_MODEL` | Groq 金鑰與模型（沒設時主力 `openai/gpt-oss-120b`、短任務 `openai/gpt-oss-20b`；設了兩種任務都用它） | `api/_ai/providers.js` |
| `OLLAMA_HOST`、`EMBED_MODEL` | 本機 Ollama 位址（預設 `http://localhost:11434`）、embedding 模型（預設 `bge-m3`）（知識庫，只在本機） | `kb/config.py`、`api/_kb/search.js` |
| `CRAWLER_DB_PATH` | 爬蟲 `intel.db` 路徑（預設 `../Market-Insight-Platform/data/intel.db`，相對網站 repo） | `kb/config.py` |
| `KB_DB_PATH` | 知識庫路徑（預設 `kb/data/kb.db`） | `kb/config.py`、`api/_kb/search.js` |
| `KV_REST_API_URL`、`KV_REST_API_TOKEN` | Upstash Redis（Vercel 市集自動加入） | `api/_acct/store.js` |
| `UPSTASH_REDIS_REST_URL`、`UPSTASH_REDIS_REST_TOKEN` | 同上的另一組名稱 | `api/_acct/store.js` |
| `KV_URL`、`REDIS_URL` | Vercel 加 Upstash 時一起產生的 `redis://` 連線網址 | 程式沒用到（列在 `.env.example` 只是讓 `check_env.mjs` 不報多出的名稱） |
| `AUTH_SECRET` | token 簽章密鑰（換掉會讓所有人登出） | `api/acct.js` |
| `ACCT_MEMORY` | `1`＝用記憶體代替 Redis（有設 Redis 網址也一樣，2026-11-27 起），沒有 `BLOB_READ_WRITE_TOKEN` 時也用記憶體代替 Blob（測試用） | `api/_acct/store.js`、`api/acct.js`、`api/_files/blob.js`、`tools/test_*.mjs` |
| `BLOB_READ_WRITE_TOKEN` | Vercel Blob 金鑰（Vercel 專案 → Storage → Blob 連上後自動加入） | `api/_files/blob.js`（`@vercel/blob` 也會自己讀） |
| `AI_PROXY` | 本機沒有金鑰時 AI 轉發的網址（預設 `https://product-intel-radar.vercel.app`）；`off` 關閉。Brian 的網址接上 AI 前設成備份網址 | `dev-server.js` |
| `VERCEL_GIT_COMMIT_SHA` | Vercel 自動提供（從 GitHub 部署時）：這次部署的 commit | `api/_acct/version.js` |
| `VERCEL` | Vercel 自動提供（`1`）：判斷是不是跑在 Vercel 上 | `api/_acct/version.js` |
| `PORT` | 本機開發伺服器埠號（預設 3000） | `dev-server.js` |

**外部 API**：Google Gemini OpenAI 相容介面 `https://generativelanguage.googleapis.com/v1beta/openai/chat/completions`；Groq `https://api.groq.com/openai/v1/chat/completions`；Ollama Cloud `https://ollama.com/api/chat`；Anthropic Messages API（`claude-opus-5-5`，beta `server-side-fallback-2026-07-01`）；Upstash Redis REST；Vercel Blob（伺服器用 `@vercel/blob`，瀏覽器用 jsdelivr 的 client 直接上傳）；CDN（cdnjs、jsdelivr）；本機 Ollama `/api/embed`、`/api/tags`（知識庫向量，只在本機）；新聞網站（知識庫抓全文，只在本機）。

**部署**：

| | 正式 | 備份 |
|---|---|---|
| Vercel 專案 | Brian 的 `product-intel-radar` | jousinliaaron1224 的 `product-intel-radar` |
| 網址 | <https://product-intel-radar.vercel.app> | <https://product-intel-radar-taupe.vercel.app> |
| 怎麼部署 | 連 GitHub `main`，Brian push 就自動部署 | 不再部署新版（2026-10-09 – 11-27 曾用 `npx vercel deploy --prod` 從本機部署） |
| 環境變數 | 從 Aaron 的專案複製原值（切換步驟見 [部署說明.md](部署說明.md)「切換到 Brian 的 Vercel 專案」）；Vercel Blob 加在這裡 | Upstash Redis、`AUTH_SECRET`、`OLLAMA_API_KEY`、`ACCESS_CODE` 等 |
| 資料庫 | 同一個 Upstash Redis（共用 `AUTH_SECRET`，登入互通） | 同左 |

2026-11-27 切換前實測（`tools/check_deploy.mjs`）：正式網址的資料庫、AI 都沒接、跑的是舊程式；切換要 Brian 在控制台做。

## 6. 規則在哪裡強制

規則內容見 [README.md 第 5 節](README.md#5-規則架構上不能違反的事)。

| 規則 | 強制它的程式 | 測試 |
|---|---|---|
| R1 金鑰不進前端、不進 repo | `api/ai.js` 從環境變數讀金鑰；`.gitignore` 排除 `.env*`；`dev-server.js` 擋 `.env` 路徑；`scripts/check_architecture.py` 擋被追蹤的 `.env` | `tools/test_env.mjs`（EN01、`.env.example` 的值都空） |
| R2 只顯示真實資料；模擬檔案要標示、不進 AI | `real-merge.js`、`real-db.js` 清掉模擬資料；`js/library.js` 標「模擬資料」；`R.ctx*` 不含 `LIBRARY_FILES` | 無 |
| R3 AI 只根據資料庫回答 | `views-ai.js` 的 `R.assistantRules`（`js/collab.js` 的 @AI 也用）；`js/chartlab.js` 檢查 AI 計畫，不合格當「找不到」 | 無 |
| R4 只透過自己的 AI 伺服器 | `js/api.js` 的 `API.chat` → `api/ai`；伺服器端所有模型呼叫都經 `api/_ai/providers.js` | `tools/test_agent.mjs`（`GET` 不含金鑰、`POST` 格式不變） |
| R5 沒有後端也能用 | `auth.js`（`auth/status` 回 `enabled:false` 時用本機模式）；`core.js` 的 `R.AI.run` 示範回覆；`api/acct.js` 的 `enabled()`；`api/files.js` 沒設定 Blob 時回 503，`js/library.js`、`js/collab.js` 改顯示「檔案儲存還沒設定」，文字訊息照常；`api/kb.js` 在 Vercel 上或沒有知識庫時回 `local_only`、Ollama 沒開時只用關鍵字 | `tools/test_acct.mjs`、`tools/test_kb.mjs` |
| R6 伺服器端再檢查 | `api/acct.js` 的 `pwProblem()`、`checkFields()`、`needAdmin()`；`api/sync.js` 的 `allowed()`、`visible()` | `tools/test_acct.mjs`、`tools/test_sync.mjs` |
| R7 自動產生的檔案不手改 | 只有檔頭註解 | 無 |
| R8 `js/pages.js`、`js/components.js` 只透過 `window.API` | `js/api.js` 的 `route()`（慣例，沒有強制） | `tools/test_api.js` |
| R9 模擬資料標 `is_mock` | `mock_data/generate_mock.py`、`build_mock_db.py`；`js/components.js` 的模擬資料橫幅 | 無 |
| R11 伺服器為正本 | `js/collab.js` `send()`（`_pending` → `R.sync.pushNow` 成功才算送出）、`retry()`、`flushOrWarn()`；`js/sync.js` 快取標記、`status()` | `tools/test_files.mjs` CS01、CS02、CS08 |
| R12 檔案內容不放 localStorage、Redis | `js/files.js`（上傳到雲端）；`js/sync.js` `clean()` 不推 `b64`；`api/sync.js` `writeItems()` 拒絕 data URL、`slim()` 回應不帶 `b64`、`library_uploads` 單筆 200KB | `tools/test_files.mjs` CS04、CS09 |
| R10 介面文字用 `I18N.t` | `js/i18n.js`（慣例，沒有強制） | `node tools/translate-data.mjs --check`（只檢查資料文字） |
| R13 數字與出處由程式查證 | `api/_agent/verify.js`（`runAgent()` 最後一定跑，送 `verify` 事件；不過的句子標出原因、不刪）；`kb/cards.py` 的 `validate()`（知識卡的數字要在原文） | `tools/test_agent.mjs` AG05、`kb/tests` KB02 |
| R14 agent 的工具預設唯讀 | `agent/tools/` 第一批全部 `readOnly:true`；`api/_agent/loop.js` 遇到 `readOnly:false` 只記成 `drafts`、不執行；工具結果包在資料區；只能呼叫註冊表裡、目前 skill 允許的工具 | `tools/test_agent.mjs` AG01、AG03 |
| R15 Claude Code 不讀 `.env` | `.claude/settings.json` 的 `permissions.deny`；CLAUDE.md 第 7 條；`tools/check_env.mjs` 只印已填／未填 | `tools/test_env.mjs`（EN01 deny 規則在、EN02 輸出不含值） |
| R16 知識庫資料不進 git | `.gitignore` 的 `kb/data/`、`kb/.venv/`；`scripts/check_architecture.py` | `tools/test_env.mjs`（EN01） |
| 部署：正式網站接上資料庫與 AI、跑最新版 | `api/_acct/version.js`、`api/ai.js` `GET`、`api/acct.js` `auth/status` 回報狀態與版本 | `tools/test_deploy.mjs`（DP01–DP03）；線上用 `node tools/check_deploy.mjs` |
| 文件規則：每個檔案與資料表都寫進本文件 | — | `scripts/check_architecture.py` |

## 7. 測試

沒有測試框架、沒有 CI，`package.json` 也沒有 `test` 指令；每個測試是獨立腳本，不需要網路、不需要 `npm install`。

| 指令 | 測什麼 |
|---|---|
| `node tools/test_api.js` | 用 `vm` 載入 `mock/mock-db.js`、`js/api.js`、`js/roles.js`（不載入 `real-db.js`，所以測的是原始模擬資料）：A1 華南投資型占比、A1–A4 警示、安聯版本差異 3 欄、A3 合庫房貸 9 月件數、交辦 PM → 精算、`compare` 錯誤處理等 8 項 |
| `node tools/test_acct.mjs` | `api/acct.js`＋記憶體資料庫：登入、鎖定、token、個人資料欄位檢查、改密碼規則、管理員權限、重設密碼、稽核、錯誤碼，共 62 項 |
| `node tools/test_sync.mjs` | `api/sync.js`＋記憶體資料庫：沒 token 401、不能冒名、私訊與任務的可見範圍、已讀只給本人、後寫的贏、增量拉取、格式錯誤 400、太大 413、未知路徑 404，共 27 項 |
| `node tools/test_files.mjs` | 聊天與檔案同步（README變更_20261127 第 5 節）：用 `vm` 載入真的 `js/files.js`、`js/collab.js`、`js/sync.js`，`fetch` 接到真的 `api/acct.js`、`api/sync.js`、`api/files.js`（記憶體資料庫與 Blob），localStorage 是有容量上限的假實作。CS01 訊息寫入伺服器與「未送出」、CS02 清空本機後歷史仍在、CS03 另一個帳號拉得到與私訊範圍、CS04 回應不含檔案內容、CS05 1,200 則分批、CS06 10MB 上限、CS07 檔案權限、CS08 503／離線後重試不重複與狀態顯示、CS09 舊資料搬移，加上 localStorage 塞滿的回歸測試，共 45 項 |
| `node tools/test_deploy.mjs` | 版本與部署檢查（README變更第二份第 5 節）：DP01 `GET /api/ai` 帶 `version`（有 `VERCEL_GIT_COMMIT_SHA` 時前 7 碼、沒有時 `dev`、原有欄位不變）、DP02 `auth/status` 同上（另測 CLI 部署回 `cli`）、DP03 用假的 fetch 檢查 `check_deploy.mjs` 的判讀（全部接上、全部沒接、連不上、版本不是最新、沒設團隊密碼），共 14 項，不需要網路 |
| `node tools/check_deploy.mjs` | 線上兩個網址的實際狀態（要網路；只讀） |
| `node tools/test_agent.mjs` | agent（F43–F45）：每個工具的單元測試（回傳帶網站編號）、AG01 未註冊工具與參數不合 schema 不執行、AG02 預算上限（12 次、6 萬 token、同一輪超過的不執行、最後一輪不給工具）、AG03 資料區與寫入工具只存草稿、AG05 查證（不存在的編號、找不到的數字、有數字沒出處；跑完 agent 會送 `verify` 事件）、SK01 skill 載入驗證（未註冊工具、缺欄位、輸出格式不存在、repo 裡的 SKILL.md 全部通過）、SK02 按需載入（初始只有名稱與描述、`use_skill` 後才有全文、工具範圍縮小、使用者直接選 skill）、中途換供應商（跳過 Gemini、沿用上一輪的供應商、已查到資料後失敗改交目前結果）、`api/agent.js` 的 `GET` 與 NDJSON 串流、400／401／503；全形出處統一、標題不查證；F47、F48（`reg_impact_products`、`final.data` 附比較表、`brief` 查證所有文字欄位、新 skill 都通過驗證、系統提示有日期）；429 等一下再試（`retryAfterOf`、≤20 秒才等）。模型出口（README變更第三份第 6 節）：供應商順序（只有 Ollama 金鑰時跟改版前一樣、`AI_PROVIDERS`、沒金鑰跳過）；AG04 429、金鑰錯、503／500、連不上、逾時都換下一家，全部失敗回第一家的代碼，已送出文字後不換；模型選擇（短任務、使用者選的那家先試、舊的 Ollama id、有圖片跳過 Groq）；工具呼叫（分段參數、Gemini thought_signature 帶回、Ollama 原生格式、要工具時跳過 Claude）；`api/ai.js` 的 `GET` 欄位與不含金鑰、`POST` 串流格式不變與最後一行的供應商資訊、400／401／503 照舊。共 96 項，用假的模型與假的 fetch |
| `node tools/test_kb.mjs` | 知識庫檢索 API（F41）：用 `python3` 的 `kb.index` 建小型 `kb.db`，檢查 Node 端 `api/_kb/search.js` 跟 Python 端的結果一致（5 個查詢＋篩選）、KB05 RRF、KB04 商品全名第一、條款頁碼、沒有向量時只用關鍵字並標示；`api/kb.js` 的 `search`、`doc`、404、400、團隊密碼、在 Vercel 上與沒有知識庫時回 `local_only`。共 18 項 |
| `python3 -m unittest discover -s kb/tests -t .` | 知識庫（README變更第三份第 6 節）：KB01 假 `intel.db` 建兩次第二次 0 筆、改一筆只重做那一筆、來源對照（網址相同帶網站編號、不重複收、非保險業不收、舊新聞照網址抓全文、條款對到網站商品）、抓不到全文退回摘要並記原因、沒有模型時下次補知識卡；KB02 知識卡驗證（原文沒有的數字、不在清單的公司／戰場／類別丟掉、長度上限、資料區）；KB03 切段（段落上限、出處路徑、條款依條文帶頁碼、太長分部分）；KB04 混合檢索（商品全名第一、條款頁碼、向量服務關閉時只用關鍵字、假向量的混合排序）；KB05 RRF 跟手算一致；抓網頁（robots.txt、同網域間隔 3 秒、快取）；真資料發現的問題（Big5 網頁解碼、`<pre>` 內文、`stats()` 在新版 SQLite）。共 25 項，不需要網路、模型、Ollama |
| `node --env-file=.env tools/probe_ai.mjs` | 實際呼叫各家模型（要網路、花額度；只印結果） |
| `node tools/test_env.mjs` | 秘密設定檔（README變更第三份第 6 節）：EN01 git 沒追蹤 `.env` 與 `kb/data/`、`.gitignore` 有排除、沒排除 `.env.example`、`.claude/settings.json` 有 `Read(./.env)` deny；`.env.example` 名稱不重複、都有說明、值都空、F35 與 F36 的名稱都在；EN02 用暫存的假 `.env`（6 種寫法的值）跑 `check_env.mjs`，輸出不含任何值、已填／未填／缺少判斷正確、檔案不存在時代碼 1。共 18 項，不讀真正的 `.env` |
| `node tools/check_env.mjs` | 本機 `.env` 哪些名稱已填（只印名稱與已填／未填） |
| `python3 scripts/check_architecture.py` | 本文件第 2 節列出每個 git 追蹤的檔案與資料夾、列出的路徑都存在、`[整批]` 資料夾沒有程式碼、第 3 節寫到所有資料表與資料鍵 |
| `node tools/translate-data.mjs --check` | 爬蟲資料還缺幾筆英文（不呼叫 AI） |

本機手動測試：`npm run dev` → <http://localhost:3000>；要測伺服器帳號模式：`ACCT_MEMORY=1 npm run dev`。

---

**更新規則**：新增、刪除、改名或搬移任何資料夾或檔案；檔案的用途、主要函式、對外介面或狀態改變；資料表、欄位或資料檔格式改變；設定、環境變數或外部服務改變；任何流程經過的檔案改變。以上任一情況，都要在**同一個 commit** 更新 ARCHITECTURE.md，並更新開頭的日期和 commit。只改函式內部的實作、而且以上都沒變，才不用更新。
