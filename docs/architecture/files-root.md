# 目錄地圖：根目錄、`.claude/`、`.vscode/`、`assets/`、`docs/`、`mock/`、`mock_data/`、`scripts/`

> [ARCHITECTURE.md](../../ARCHITECTURE.md) 第 2 節「目錄地圖」的一部分。每個資料夾一張表，第一欄是完整路徑（資料夾以 `/` 結尾），`scripts/check_architecture.py` 靠這欄比對 git 追蹤的每個檔案；只放資料的資料夾寫一列並標 `[整批]`，程式碼不能用 `[整批]`。小節編號沿用原本的 2.x。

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
| `ARCHITECTURE.md` | 程式現在長怎樣（總覽、流程、設定、規則、測試） | 逐檔地圖與資料細節拆在 `docs/architecture/`；由 `scripts/check_architecture.py` 一起檢查 |
| `CLAUDE.md` | 給 Claude Code 的規則 | 第 6 條 commit 前要跑的檢查；第 7 條不讀、不印、不 commit `.env` |
| `Claude協作流程.md` | 跟 Claude／Claude Code 的合作流程、README 變更文件的寫法、四份文件的規格 | 從 ballast 專案搬來 |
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
| `docs/` | 計畫、正式版後端交接規格、處理完的變更文件、ARCHITECTURE 拆出來的細節 | 計畫寫在 `docs/plan-<主題>.md` |
| `docs/backend-spec.md` | 第 1 批：Supabase 資料表、列舉值、FastAPI 端點、偵測規則 | 未實作；前端 `js/api.js` 照這份的欄位 |
| `docs/auth-spec.md` | 第 2 批：帳號系統的資料表與 API | 未照這份用 Supabase 實作；實際用 `api/acct.js`＋Redis |
| `docs/plan-聊天與檔案同步.md` | F28–F32 的計畫：重現結果、做法、工程預設、限制 | 2026-11-27 |
| `docs/plan-部署改回Brian.md` | F33–F35 的計畫：程式、文件、要 Brian 在控制台做的事、限制 | 2026-11-27 |
| `docs/plan-知識庫與Agent.md` | F36–F51 的計畫：進度、已驗證的前提、各階段要新增的檔案、測試、工程預設、要 Brian 做的事 | 2026-11-27；F36 已完成 |
| `docs/changes/` | 處理完的 README 變更文件與初始化指令 [整批] | 整合進 README 後從根目錄搬來（CLAUDE.md 第 1 條）；檔名不改；內容是當時的紀錄，不再修改 |
| `docs/architecture/` | ARCHITECTURE.md 拆出來的細節 | 由 `scripts/check_architecture.py` 一起檢查 |
| `docs/architecture/files-root.md` | 目錄地圖：根目錄、`.claude/`、`.vscode/`、`assets/`、`docs/`、`mock/`、`mock_data/`、`scripts/`、`deploy/` | ARCHITECTURE 第 2 節的一部分 |
| `docs/architecture/files-api-agent.md` | 目錄地圖：`api/`、`agent/` | ARCHITECTURE 第 2 節的一部分 |
| `docs/architecture/files-js.md` | 目錄地圖：`js/` | ARCHITECTURE 第 2 節的一部分 |
| `docs/architecture/files-kb-tools.md` | 目錄地圖：`kb/`、`tools/` | ARCHITECTURE 第 2 節的一部分 |
| `docs/architecture/data.md` | 資料與儲存：每個 Redis 鍵、Blob 路徑、資料檔、瀏覽器儲存、知識庫的欄位與型別 | ARCHITECTURE 第 3 節 |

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
| `scripts/check_architecture.py` | 檢查本文件跟 repo 一致 | 用 `git ls-files -z` 比對第 2 節第一欄；檢查 `[整批]` 資料夾沒有程式碼；檢查第 3 節寫到所有資料表與資料鍵；檢查 `.env`（`.env.example` 以外）與 `kb/data/` 沒被追蹤（EN01、R16）；目錄地圖的列從 ARCHITECTURE.md 第 2 節與 `docs/architecture/files-*.md` 讀，資料名稱在 ARCHITECTURE.md 與 `docs/architecture/*.md` 任一處出現就算（`arch_parts()`） |
