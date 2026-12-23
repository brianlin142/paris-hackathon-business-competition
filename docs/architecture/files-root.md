# 目錄地圖：根目錄、`.claude/`、`.vscode/`、`assets/`、`data/`、`docs/`、`mock/`、`mock_data/`、`scripts/`、`server/`、`deploy/`

> [ARCHITECTURE.md](../../ARCHITECTURE.md) 第 2 節「目錄地圖」的一部分。每個資料夾一張表，第一欄是完整路徑（資料夾以 `/` 結尾），`scripts/check_architecture.py` 靠這欄比對 git 追蹤的每個檔案；只放資料的資料夾寫一列並標 `[整批]`，程式碼不能用 `[整批]`。小節編號沿用原本的 2.x。

### 2.1 根目錄

| 路徑 | 用途 | 重點 |
|---|---|---|
| `index.html` | 唯一的頁面 | 內含全站 CSS（含同步狀態 `.sync-st`、未送出訊息 `.bubble.pending`、Agent 模式的 `.ag-steps`、`.ag-verify`、`mark.vf`；比較表 `.cx-*`〔含格子側邊面板 `.cx-who`、`.cx-list`、`.cx-src-card`（2026-12-19 重排）、取位與來源面板 `.cx-info-sheet`、`.cx-rmode`、`.cx-basis`、`.cx-rules-dl`、`.cx-co-tbl`、`.cx-all-cos`〕、小助手 `.asst*`、字級 `html[data-fs]`、投影 `html.projecting`〔小助手 `.asst-fab`、`.asst` 照常顯示，放在「結束投影」右邊〕、列印 `html.print-cx`（A3 橫式））、頁首（`#nav`、搜尋、通知 `#bellBtn`、帳戶 `#userBtn`）、登入畫面、`#view`；最後依序載入所有 `<script>`（順序有依賴，見第 4 節 A1）；原版＋草案比較表的顏色 `--cx-draft-bg`、`--cx-draft-diff-bg`（淺色、深色主題各一組）與 `.cx-t .draft`、`.dd`、`.cx-chip.draft`、`.cx-add-h`，管理草稿視窗 `.pt-mg*`（F126、F127）；`js/position-drafts.js` 接在 `js/position-core.js` 後面載入；2026-12-18：`.cx-new`（新上市標記）、`.cx-xf`／`.cx-sec-h`（跨商品比較標的按鈕）、`.cx-fx-gh`／`.cx-fx-both`（跨商品清單分組、可連結的保單數）、`.pt-sum`／`.pt-sub`／`.pt-det`／`.pt-rh`／`.pt-nw`／`.pt-over`（規格定位總結列、費用明細、法規標籤）；精算用匯出：`.xp-t.xp-nowrap`、`.cx-exp-ft` 換行（F152） |
| `core.js` | 全站核心 `window.R` | 狀態 `window.S`（localStorage `radar-state-v1`，`R.save`、`R.reset`）；資料存取 `R.allNews`、`R.allProducts`、`R.news`、`R.prod`、`R.reg`、`R.co`、`R.coName`；編號換名稱（商品 F116、新聞與法規 F119）`R.refTitle(id)`、`R.refName(id)`、`R.refText(text)`（純文字用；網站導覽的 `[U-guide]` 拿掉不顯示，F182；`R.pidName`、`R.pidText` 是舊名字；`R.md` 用同一套，出處 `R.citeHTML` 顯示商品名稱、新聞與法規標題）；AI `R.AI`（`init`〔開站、登入、登出各問一次，只採用最後一次，F185〕、`run`〔`docs` 請伺服器先附條款段落，F84〕、`ready`〔連線檢查完的 Promise〕、`setCode`、`setModel`；`R.AI.version` 是伺服器回報的程式版本；`R.AI.providers` 供應商順序、`R.AI.last` 最近一次實際用的供應商與模型、`R.AI.providerLine()` 顯示在 AI 狀態與 AI 設定）；給 AI 的資料清單 `R.ctxNews`、`R.ctxProducts`、`R.ctxProductsShort`（精簡，F85）、`R.ctxCompanies`、`R.ctxRegs`；匯出 `R.exportXLSX`（`R.buildXLSX` 用 ExcelJS 排版，F91）、`R.previewXLSX`（先預覽再下載，比較表用，F94）、`R.exportPPTX`（目前沒有入口）、`R.saveFile`；彈窗 `R.openSheet`、`R.openTop`、`R.textModal`、`R.toast`；追蹤 `R.follow`、`R.unfollow`；通知 `R.notifications`、`R.renderBell`；留言 `R.collabBlock`；路由 `R.ROUTES`、`R.NAV`、`R.renderNav`、`R.route`、`R.go`、`R.param`；全站搜尋 `R.search`；`R.ROUTES.rates` 轉到 `#market?item=rates`；`R.buildXLSX` 的格子可以帶 `fill`（六碼色碼，草案欄底色用，F127），`R.previewXLSX` 照著畫底色；`R.buildXLSX` 的格子可以是公式 `{ f: "=…", v, fmt }`（有公式時 `calcProperties.fullCalcOnLoad`；文字結果也寫進快取值），工作表 `nowrap` 不換行（F149–F151）；格子 `sheet` 是跳到別張工作表的連結（先排好所有工作表名稱再寫）、工作表 `filter` 加自動篩選；`R.previewXLSX` 的 `sheet` 連結切換分頁（`data-xp-go`，不換網址）、`0.00##%` 格式照檔案顯示（F170）；`R.previewXLSX(檔名, sheets, { limit })` 每張只畫前 limit 列、標題旁的資訊圖示寫出總列數，表格照欄寬排、百分比格式照檔案顯示（F152） |
| `auth.js` | 登入、密碼、權限、個人帳戶資料 | `R.authBoot`（先打 `auth/status` 決定伺服器或本機模式）、`R.acct`（帳號讀寫的唯一入口）、`R.session`、`R.account`、`R.can`、`R.perm`、`R.logout`、`R.pwDialog`、`R.resetPw`、`R.applyTheme`、`R.applyPrefs`、`R.authToken`；本機模式密碼用 SHA-256；錯 5 次鎖 30 秒；頭像選單（`renderUser`）有外觀、語言、文字大小（F181，`R.setFontSize`，跟比較表同一個設定）、使用教學（`R.tour`）、登出；只有一個示範帳號（`DEMO_EMAIL`），不分職位（F184）；網址帶 `?demo` 時 `demoLogin()` 自動用示範帳號登入、進 `#` 指定的頁（預設商品資料庫），並拿掉 `?demo`（F185）；登入、登出後呼叫 `R.AI.init()`（F185）；登入成功後呼叫 `R.tourHint` |
| `boot.js` | 啟動與頂部工具列 | 通知與帳戶下拉面板、AI 設定視窗 `R.aiSheet`（顯示供應商順序與最近一次用的供應商）、語言切換 |
| `charts.js` | 手寫 SVG 圖表 | `R.lineChart`（`tipLabels`：說明框標題跟 x 軸標籤不同時用，F160）、`R.columns`、`R.hbar`、`R.scatter`、`R.rangePlot`、`R.spark`、`R.barsRef`、`R.tip`（tooltip；`show(html, x, y, fade)` 的 `fade` 淡入、`hide()` 淡出，圓框 i 用） |
| `data.js` | 網站資料集骨架 `window.RADAR_DATA` | `LINES`（`inv`／`par`／`mort`／`usd`）、`CATS`、`COMPANIES`、`TEAM`、`SOURCES`；原本的模擬 `PRODUCTS`、`NEWS`、`MARKET`、`RATES`、`FUNDS`、`IDEAS` 會被 `real-merge.js` 換掉 |
| `real-data.js` | 爬蟲匯出的真實資料 `window.REAL_DATA` | 自動產生，**不可手改**；快照 2026-10-26 12:49；欄位見 3.2 |
| `real-data-en.js` | 爬蟲資料的英文 `window.I18N_DATA_EN` | `tools/translate-data.mjs` 產生，對應快照 2026-10-19 15:52；譯文可手改，下次執行會保留 |
| `real-merge.js` | 把 `REAL_DATA` 併進 `RADAR_DATA` | 加入上架清單出現的公司、換掉商品／新聞／法規／市場／利率、清空投資標的；設定 `D.REAL`、`D.TODAY` |
| `real-db.js` | 用真實資料換掉 `MOCK_DB` 的每張表 | `products[].launch_date` 是上市日＝首次核准日（`p.approved`，F117）；清空 `bank_sales`、`customer_segments`、`premium_samples`、`fund_lineups`；以規則產生週報 `ai_reports`；覆寫 `API.getHome`、`ROLE_CONFIG[role].widgets`、`UI.renderMockBanner` |
| `views-intel.js` | 新聞動態 `#intel`、法規動態 `#regs`、情報詳細 | `R.ROUTES.intel`、`R.ROUTES.regs`、`R.openNews`、`R.openReg`、`R.newsRow`、`R.aiReadHTML`（AI 判讀區塊）、`R.normalizeNews`、`R.heat`（戰場熱度） |
| `views-product.js` | 商品規格工具與商品彈窗 | `R.SPEC`（規格欄位表）、`R.specVal`、`R.specShow`（支援 `DecimalRules` 指標與公司選項）、`R.openProduct`、`R.rateSummary`（宣告利率與異動幅經 `DecimalRules.formatMetric` 格式化）、`R.median`、`R.mdToSlides`；頁面本身在 `js/pages.js` |
| `views-market.js` | 市場數據 `#market`、競爭公司 `#companies` | `R.ROUTES.market`（分類 `premium`、`peers`、`rates`、`audience`、`yields`… 可收合、期間縮放、匯出 Excel；宣告利率、費用率中位數、公司 KPI 與匯出四分位數經 `DecimalRules` 統一取位）、`R.ROUTES.companies`、`R.marketItems`、`R.openCompany`（`coBrief` 與 KPI 經 `DecimalRules` 格式化）；英文：卡片、圖表標題、來源都經 `T`／`I18N.d`（`srcLink` 翻來源名稱），`place()` 把圖例的「台灣」寫成 Taiwan（字典裡「台灣」是台灣人壽）；「近 90 天新備查」用 `CompareCore.freshness()`（跟「新上市」標記同一個定義，F143）；「各公司宣告利率（36 個月）」卡 `id: "declared"`（F147）：`loadDeclared()` 進這一頁才讀 `API.declaredRates()`、`DeclaredRates.marketView()`，現售／全部切換、點公司到商品資料庫；「分紅保單紅利實現率」卡 `id: "dividend"`（F147）：`loadDividend()` 進這一頁才讀 `API.dividendRealization()`、`DividendRealization.marketView()`，公司依固定順序並列（不排名）、沒有分紅保單或還沒公布的公司列短標籤與原因，點公司展開商品近三個宣告年、點商品到商品頁，匯出兩張工作表；「銀行架上商品」卡 `id: "shelf"`（F148）：`BankShelf.marketView(R.REAL.shelf, 自家)`，九家銀行的官網列出張數、法巴、四種險種、其他、最多的保險公司、清單日期（只列精選或一部分的銀行有圓框 i），點銀行（`data-sbank`）展開那家的清單、對到的商品（`data-spid`）開商品頁，匯出兩張工作表；F183：投資型商品供給的「新核准」改「新推出」、匯出欄「最新備查日」 |
| `views-ai.js` | AI 研究助理 `#assistant` | `R.ROUTES.assistant`、`R.askAssistant`、`R.assistantRules`（回答規則：附資料編號、查不到直說，帶完整資料；聊天室 @AI 用）、`R.chatRules`（一般模式用，只帶商品資料，F85）、`R.pendingQ`；回答可匯出 Excel（格子經 `R.refText`，F116）；示範回覆、上下文摘要與比較表數值經 `DecimalRules` 格式化。一般模式 `askChat()` 帶 `docs`（這一題與前 5 題，F84）。F51「一般模式／Agent 模式」切換（`MODE_KEY` `radar-assistant-mode-v1`）：Agent 模式 `askAgent()` 呼叫 `window.API.agent`，邊收事件邊畫 `agentHTML()`（可收合的步驟 `.ag-steps`、`TOOL_LABEL` 工具中文名）、`mdAgent()`（查證不過的句子 `mark.vf` 標黃、`[M-…]` 用 `data-go` 到市場數據、`[K…]` 開 `ref_info` 的原文網址）、查證區 `.ag-verify`、追問；skill 選單來自 `window.API.agentInfo()`；沒連上即時 AI 或伺服器沒有 agent 時改用一般模式；F47、F48：`outputMD()` 依輸出格式（`research`、`brief`、`compare`、`reg_impact`）把 JSON 排成版面、`dataHTML()` 畫程式算的表（比較表 `tr.diff` 標不同的欄位、優先讀 `row.display`；受影響商品數與編號、各競品數量）、`exportRows()` 匯出 Excel（`data-agx`）；`SKILL_LABEL`、`FIELD_LABEL`；回答旁的小喇叭念出回答（F181，`R.sayBtn`）；F183：示範回答的追問改「法巴最近推出了哪些投資型商品？」 |
| `views-system.js` | 追蹤與通知 `#watch`、後台 `#admin`、AI 可信度 `#trust`、Demo 導覽 | `R.ROUTES.watch`、`R.ROUTES.admin`（頁首顯示目前版本 `R.AI.version`；分頁 N1 資料來源、N2 公司與戰場、N3 使用者與權限、N4（含「各供應商」表：次數、token、自動切換次數） AI 用量、N5 操作紀錄、N6 分類與標籤；限管理員）、`R.ROUTES.trust`（F181 起多「資料從哪裡來」表：來源、內容、方式、數量照載入的資料算；O5、O8 寫不拿來訓練與送 AI 前遮罩）、`R.tour`（7 步，F181：首頁、新聞、商品資料庫、比較表、商品開發、小助手、頭像選單；框在左下角，不蓋住小助手）、`R.tourHint`（這台電腦第一次登入時左下角問一句，記在 `radar-tour-v1`）；檔頭寫的「M 團隊協作」已搬到 `js/collab.js` |
| `data-live.js` | **停用**：舊版爬蟲匯出 `window.RADAR_LIVE` | 由 Market-Insight-Platform `web/export_radar.py` 產生（2026-10-05）；`index.html` 沒有載入 |
| `live.js` | **停用**：把 `RADAR_LIVE` 併進資料 | `index.html` 沒有載入 |
| `dev-server.js` | 本機開發伺服器 | `npm run dev`；路由與處理在 `server/app.js`（跟伺服器版共用，F52），這裡只決定開發設定：任一家 AI 有金鑰時直接呼叫（啟動時印出供應商順序），都沒有時把 `/api/ai` 轉發到 `AI_PROXY`（預設正式網址 `https://product-intel-radar.vercel.app`）；`ACCT_MEMORY=1` 可用；預設只聽 `127.0.0.1`（2026-12-02 起，原本聽所有介面）；不部署（`.vercelignore`） |
| `package.json` | Node 套件設定 | 名稱 `product-intel-radar`、`type: module`、`scripts.dev`、Node ≥20、相依 `@anthropic-ai/sdk`、`@vercel/blob`（2.9.0）；`scripts.test` 跑 CLAUDE.md 規則 6 的整套檢查；`scripts.start`：`node --env-file-if-exists=.env server/start.js`（伺服器版，F52） |
| `package-lock.json` | 套件鎖定檔 | npm 產生 |
| `vercel.json` | Vercel 設定 | `api/ai.js` 最長 300 秒、`includeFiles` 帶上 `real-data.js`、`data/prospectus/first-approved.js`、`data/market/bank-shelf.js`（F148）、`js/data-fixes.js`、`data/rag/*.br`（F84）；`api/agent.js` 最長 300 秒、`includeFiles` 帶上 `real-data.js`、`agent/**`、`js/*.js`（2026-12-19 起整個資料夾，原本逐檔列 `decimal-rules`、`compare-core`、`data-fixes`、`position-*`，加 `market-stats` 會超過 256 字）、`data/market/*.json`（市場資料，F145）、`data/tii/tii-status.json`（保發中心銷售狀態，F158）、`data/position*.json`（規格定位，F90、F101）、`data/compare-fields.json`、`data/compare-quotes.json`（比較表每一格的條款原文，小助手的底線用，F165）、`data/fund-links.json`（F110）、`data/clauses/*.json`、`data/prospectus/*.js*`（比較表與取位規則工具用；`first-approved.js` 是上市日，F117；`includeFiles` 每條最多 256 字，超過整個部署會失敗，所以用 `*.json`）、`data/clauses/text.json.br`（條款全文，F72）、`data/rag/*.br`（F82）；`api/rag.js` 最長 30 秒、`includeFiles` 帶上 `real-data.js`、`data/prospectus/first-approved.js`、`js/data-fixes.js`、`data/rag/*.br`；`api/pdf.js` 在香港機房（`regions: ["hkg1"]`，離台灣的保險公司網站近，F78），`includeFiles` 帶上這兩份 JSON、`data/pdf-hosted.json`（F69、F74）與 `data/web-pdf.json`（F121）；rewrites（順序有關係）：`/api/kb/:path*` → `/api/kb?p=`、`/api/v1/shared/:path*` → `/api/sync?p=`、`/api/v1/files/:path*` → `/api/files?p=`、`/api/v1/:path*` → `/api/acct?p=` |
| `.env.example` | 環境變數範本 | 29 個名稱分 7 組（AI 供應商、帳號與團隊共享、檔案儲存、知識庫、本機開發、伺服器版），每個名稱上面一行寫用途與申請位置，不寫值（同第 5 節）；`.env` 名稱跟它一樣；`tools/check_env.mjs` 從這裡讀名稱、分組與說明 |
| `.gitignore` | git 排除 | `node_modules/`、`.env*`（保留 `.env.example`）、`.vercel`、`__pycache__/`、`tools/screenshots/`、`kb/data/`（R16）、`kb/.venv/`（知識庫的 Python 虛擬環境）、`data/prospectus/pdf/`、`data/prospectus/prospectus.db`、`data/prospectus/cache/`、`data/prospectus/insinfo/`（說明書與觀測站附件原檔、資料庫、網頁快取只在本機）、`data/clauses/pdf/`（條款 PDF 原檔只在本機）、`data/web-pdf/`（商品 DM、官網 PDF 原檔只在本機，F121）、`data/market/cache/`（市場統計的網頁與 PDF 快取，F145）、`data/tii/pdf/`（保發中心費率表與商品內容說明原檔只在本機，F157） |
| `Dockerfile` | 伺服器版（ballast-server）的映像（F53） | `node:24-bookworm-slim`（官方 LTS，多架構）；`npm ci --omit=dev`；`ARG GIT_COMMIT_SHA` → `ENV`（F56）；`HOST=0.0.0.0`、`PORT=3000`；`USER node`；`CMD node server/start.js` |
| `.dockerignore` | 不進映像的檔案（F53、SV06） | `.env`、`.env.*`（保留 `.env.example`）、`node_modules/`、`kb/data/`、`kb/.venv/`、`.git/`、`.claude/`、`.vscode/`、`.vercel/`、`__pycache__/`、`tools/screenshots/`、`data/clauses/pdf/` |
| `.vercelignore` | 部署排除 | `.env*`、`dev-server.js`、`部署說明.md`、`.DS_Store`、`商品情報雷達_後端交接/`；`server/`、`deploy/`、`Dockerfile`、`.dockerignore`（伺服器版用的檔案） |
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

### 2.4a `data/`

| 路徑 | 用途 | 重點 |
|---|---|---|
| `data/` | 本 repo 自己產生的資料 | |
| `data/clauses/` | 條款 PDF 解析結果（`tools/extract_clauses.mjs` 產生，F68） | `pdf/` 不進 git |
| `data/clauses/clauses.json` | 給比較表讀的條款資料 `{商品編號: {url, status, pages, surrender, admin, pageOf}}` | 格式見 `data.md` 3.10；網頁（`js/api.js`）與 agent（`api/_agent/data.js`）都讀 |
| `data/clauses/quotes.json` | 比較表其他條款欄位的原文段落與螢光筆位置 `{商品編號: {欄位 key: {doc?, page, excerpt, hl?}}}`（F71） | 格式見 `data.md` 3.10；只有網頁（`js/api.js` `compareQuotes`）讀 |
| `data/compare-fields.json` | 比較表的值（條款、說明書、觀測站抓的，每個值帶文件與頁碼或分頁；F76、F79） | 格式見 `data.md` 3.11；`tools/extract_fields.mjs` 產生，不手改；網頁（`js/api.js`）與 agent（`api/_agent/data.js`）都讀 |
| `data/fund-links.json` | 每張投資型保單可以連結的投資標的與通路報酬（F110） | 格式見 `data.md` 3.15；`scripts/extract_fund_links.py` 產生，不手改；網頁（`js/api.js`）與 agent（`api/_agent/data.js`）都讀 |
| `data/market/` | 市場資料（F145 起）：公司層級與全業界的一手業績統計等 | `cache/`（網頁與 PDF 快取）不進 git |
| `data/market/stats.json` | 市場業績統計（F145）：各公司每月初年度保費等價（FYPE）、全業界每月初年度保費（投資型／傳統型）、每年保費收入來源別、各公司每年保費收入、壽險公會最新一期業績統計 | 格式見 `data.md` 3.16；`scripts/fetch_market_stats.py` 產生，不手改；網頁（`js/api.js` `marketStats`）與 agent（`api/_agent/data.js` `market("stats")`）都讀，計算在 `js/market-stats.js` |
| `data/insinfo-cv.json` | 觀測站解約金例表（F154）：89 張商品依性別、繳費年期、保險期間、期滿方式、含不含生存金、保額分組的保單價值準備金與解約金 | 格式見 `data.md` 3.9a；`scripts/export_cv_table.py` 產生，不手改；`js/api.js` 精算用匯出時才讀 |
| `data/market/managed-accounts.json` | 全委帳戶（F146）：五家保險公司投資標的平台的 345 個帳戶，代操機構、費用、成立日、最新淨值、含／不含撥回報酬、最近 12 次撥回、程式算的波動、最大跌幅、近 12 個月撥回率，`fund_keys` 對到 `fund-links.json` | 格式見 `data.md` 3.17；`scripts/fetch_managed_accounts.py` 產生，不手改；網頁（`js/api.js` `compareDocs` 的 `managed`）與 agent（`api/_agent/data.js` 的 `docs().managed`、`market("managed-accounts")`）都讀 |
| `data/market/managed-history.json` | 全委帳戶的完整撥回紀錄與每月淨值（F146） | 格式見 `data.md` 3.17；同一支程式產生；只有 agent 的 `managed_account` 讀（`market("managed-history")`） |
| `data/market/declared-rates.json` | 宣告利率歷史（F147）：12 家公司官網的利變商品與貨幣帳戶每月宣告利率，最近 36 個月（含停售商品），現售／停售與依據、幣別、調整 | 格式見 `data.md` 3.18；`scripts/fetch_declared_rates.py` 產生，不手改；網頁（`js/api.js` `declaredRates()`）與 agent（`market("declared-rates")`）讀 |
| `data/market/declared-rates-history.json` | 宣告利率 2022-01 起全部月份（F147） | 格式見 `data.md` 3.18；同一支程式產生；只有 agent 的 `declared_rates` 在 `history: true` 時讀 |
| `data/market/dividend-realization.json` | 分紅保單紅利實現率（F147）：10 家公司官網公布的各分紅商品歷年實現率、可分配紅利、分配予要保人之比率，原文年度寫法與換算依據；沒有分紅保單的公司與原因 | 格式見 `data.md` 3.19；`scripts/fetch_dividend_realization.py` 產生，不手改；網頁（`js/api.js` `dividendRealization()`）與 agent（`market("dividend-realization")`）讀 |
| `data/market/bank-shelf.js` | 中信、玉山、台新、星展、滙豐、渣打官網列出的保險商品（F148）：`globalThis.BANK_SHELF`，每家的範圍、清單日期、來源，每列的保險公司、商品、險種、幣別、清單頁 | 格式見 `data.md` 3.20；`scripts/fetch_bank_shelf.py` 產生，不要手改；在 `js/data-fixes.js` 之前載入 |
| `data/tii/` | 保發中心保險商品查詢資料庫（F157）：另一個 session 用瀏覽器抓的 | `pdf/` 不進 git |
| `data/tii/README.md` | 來源、各檔內容、沒對到的商品、怎麼重抓（要人輸入驗證碼） | |
| `data/tii/build_tii.py` | 把瀏覽器抓下來的清單與細節頁整理成兩個 JSON：`python3 data/tii/build_tii.py <清單.json> <細節.json> data/tii/tii-products.json` | 民國年轉西元（`roc2iso`）、附加條款拆名稱與編號（`riders`）、文件依檔名尾碼分類（`LAB`）；同一路徑寫 `tii-not-in-site.json` |
| `data/tii/tii-products.json` | 網站商品在保發中心的銷售狀態、版本、核備文號、附加條款、文件清單（373 張） | 格式見 `data.md` 3.9b；`js/data-fixes.js` 的 `STOPPED`（F157）照這裡的停售標示；`scripts/fetch_declared_rates.py` 也讀 |
| `data/tii/tii-not-in-site.json` | 保發中心未停售、網站沒收錄的 878 筆 | 格式見 `data.md` 3.9b |
| `data/tii/tii-status.json` | 保發中心銷售狀態、核備日期與文號的精簡版（F158）＋14 張費率表讀的年繳保費（F166），95 KB | 格式見 `data.md` 3.9b；`scripts/export_tii_status.py` 產生，不手改；比較表、商品頁（`js/api.js`）與 agent（`api/_agent/data.js`）都讀 |
| `data/market/raw/` | [整批] 保發中心 FYPE 速報的原檔 `FYPE_Report_YYYYMM.xls`（F145；網站只留最新一期，每月存一份才留得住歷史） | `scripts/fetch_market_stats.py` 寫、重建時全部讀 |
| `data/web-facts.json` | 商品 DM 與保險公司官網補的值（F93） | 格式見 `data.md` 3.11；人工整理、對過原文才寫進來；只有 `tools/extract_fields.mjs` 讀 |
| `data/positioning-fees.json` | 投資型的完整費用級距（保費費用、帳戶管理費、維護費、加值給付；F90） | 格式見 `data.md` 3.13；`tools/build_positioning.mjs` 產生，不手改；網頁（`js/api.js` `position*`）與商品開發 agent（`api/_agent/position.js`）讀 |
| `data/position-rule-texts.json` | 規格定位規則的條文原文（F101） | 格式見 `data.md` 3.14；只放人工逐字核對過的條文，Claude Code 不填；目前只有格式說明；`agent/tools/dev.js` 的 `dev_explain` 讀 |
| `data/compare-quotes.json` | 上面每個值的原文段落與螢光筆位置（F76、F80） | 格式見 `data.md` 3.11；只有網頁（`js/api.js` `compareQuotes`）讀，優先於 `data/clauses/quotes.json` |
| `data/clauses/text.json.br` | 條款全文（F72；`tools/clause_text.mjs` 產生） | 格式見 `data.md` 3.10；只有 agent（`api/_agent/clauses.js`）讀 |
| `data/pdf-hosted.json` | 放在網站檔案空間的保險公司 PDF `{"商品編號\|clause或prospectus": 網址}`（F74） | `tools/host_pdfs.mjs` 寫；`api/pdf.js` 讀 |
| `data/site-pdf.json` | 擋伺服器、檔案空間還沒有的 PDF，放在網站裡直接讀（F114）`{"商品編號\|clause或prospectus": 路徑}` | 人工放；格式見 `data.md`；只有 `js/compare.js` 讀 |
| `data/site-pdf/` | 上面那 52 份 PDF（`{商品編號}-{clause或prospectus}.pdf`、`web-{文件代號}.pdf`，[整批]）：F114、F121 的 15 份，F178 加台灣人壽說明書 17 份與擋伺服器的官網 DM | 跟保險公司官網原檔一樣 |
| `data/web-pdf.json` | 商品 DM、官網上的 PDF（F121）`{ _說明, docs: { 網址 sha1 前 12 碼: 原網址 }, hl: { 商品編號: { 欄位: 螢光筆 } } }` | `tools/web_pdf.mjs` 產生；`api/pdf.js`（`doc=web`）與 `js/compare.js` 讀；原檔在 `data/web-pdf/`（不進 git） |
| `data/hl-manual.json` | 人工核對過的螢光筆位置（F178）`{ _說明, quotes, web, cells }` | 格式見 `data.md`；`js/api.js` `compareQuotes()` 與 `js/compare.js` `webPdf()` 讀，蓋過自動算的 |
| `data/rag/` | 條款檢索的資料（`tools/build_rag.mjs` 產生，F81） | 格式見 `data.md` 3.12；只有 `api/_rag/search.js` 讀 |
| `data/rag/docs.json.br` | 文件清單、商品對照、章節標題 | |
| `data/rag/text.br` | 每一段的文字 | |
| `data/rag/index.br` | 關鍵字索引與段落出現的頁碼 | |
| `data/rag/ocr.json` | 2 份沒有文字層的凱基 PDF 的文字（OCR 後對著頁面改） | 建置時讀 |
| `data/prospectus/` | 商品說明書資料庫（`scripts/fetch_prospectus.py` 產生） | `pdf/`、`prospectus.db`、`cache/` 不進 git |
| `data/prospectus/README.md` | 欄位說明、怎麼重建、每家公司覆蓋率、找不到的原因 | |
| `data/prospectus/prospectus.json` | 給前端讀的索引 `{商品編號: {url, file, issue, filing, pages, status, note?, pageOf}}` | `status`：`ok`／`not_found`／`error`；`pageOf`：`{比較表欄位key: 說明書頁碼}` |
| `data/prospectus/manual_sources.json` | 人工找到的說明書網址 `{編號: {urls, source_page, code}}`（F93；F109 加國泰、富邦新收錄的 11 張） | `scripts/fetch_prospectus.py` 先試這裡的網址 |
| `data/prospectus/insinfo.json` | 觀測站索引：每個商品的代碼、狀態、核准日期、分頁、附件（F77） | `scripts/fetch_insinfo.py` 寫；格式見 `data/prospectus/README.md` |
| `data/clauses/insinfo.json` | 觀測站條款 PDF 索引 `{商品編號: 路徑}`（F77） | `scripts/fetch_insinfo.py --publish-clauses` 寫；`js/api.js` `compareDocs` 與 `api/_agent/data.js` `docs()` 讀，傳給 `docs.registryPdf`；`tools/extract_fields.mjs` 也讀這些 PDF（F79；官網條款抓不下來的富邦投資型 19 張也用這裡的，F88） |
| `data/clauses/insinfo/` | [整批] 沒有官網條款（或官網條款抓不下來，F88）的商品的條款 PDF，`{商品編號}.pdf`，與「保險商品成本分析」附件 `{商品編號}-cost.pdf`（F89），來源是保險業公開資訊觀測站（F77） | 網站靜態提供，欄頭「開啟條款原文」直接開 |
| `data/prospectus/first-approved.js` | 各商品的首次核准日＝上市日 `globalThis.FIRST_APPROVED = {商品編號: "YYYY-MM-DD"}`（F117） | `scripts/fetch_insinfo.py`（`--first-approved`，或重建 `insinfo.json` 時）寫，不要手改；`index.html` 在 `js/data-fixes.js` 之前載入，`api/_agent/data.js`、`tools/test_compare.mjs` import |
| `data/prospectus/insinfo-links.json` | 觀測站商品頁連結 `{商品編號: 網址}`（F77） | `scripts/fetch_insinfo.py` 寫；`js/api.js`、`api/_agent/data.js` 讀，只印在觀測站網頁上的值連到那一個分頁（F89） |
| `data/prospectus/field_keywords.json` | 比較表欄位 → 找頁碼的關鍵字 | 改了執行 `--build-only` 重算 `pageOf` |

### 2.5 `docs/`

| 路徑 | 用途 | 重點 |
|---|---|---|
| `docs/` | 計畫、正式版後端交接規格、處理完的變更文件、ARCHITECTURE 拆出來的細節 | 計畫寫在 `docs/plan-<主題>.md` |
| `docs/backend-spec.md` | 第 1 批：Supabase 資料表、列舉值、FastAPI 端點、偵測規則 | 未實作；前端 `js/api.js` 照這份的欄位 |
| `docs/auth-spec.md` | 第 2 批：帳號系統的資料表與 API | 未照這份用 Supabase 實作；實際用 `api/acct.js`＋Redis |
| `docs/plan-聊天與檔案同步.md` | F28–F32 的計畫：重現結果、做法、工程預設、限制 | 2026-11-27 |
| `docs/plan-部署改回Brian.md` | F33–F35 的計畫：程式、文件、要 Brian 在控制台做的事、限制 | 2026-11-27 |
| `docs/plan-知識庫與Agent.md` | F36–F51 的計畫：進度、已驗證的前提、各階段要新增的檔案、測試、工程預設、要 Brian 做的事 | 2026-11-27；F36 已完成 |
| `docs/plan-部署到ballast-server.md` | F52–F57 的計畫：進度、已確認的前提（ballast 伺服器文件、登入不用 cookie、上傳沒有回呼、本機 Docker 實測）、做法、第一次部署 | 2026-12-02 |
| `docs/plan-資料補齊.md` | F93 的缺口清單：補了什麼、還缺什麼、為什麼、去哪裡拿 | 2026-12-15；376 張商品的資料完整程度 |
| `docs/plan-比較表.md` | F58–F67 的計畫：步驟與進度、共用核心的資料模型、資料來源與類別、break-even 與取位的工程預設、spec 9 個待確認的工程預設、測試 CP01–CP10、限制 | 2026-12-11 |
| `docs/plan-相似商品工作台.md` | 相似商品工作台（F72）的計畫與決定 | |
| `docs/plan-條款檢索.md` | PDF 轉資料與條款檢索（F81–F85）的計畫、決定與評測 | |
| `docs/plan-商品開發AI-agent.md` | 商品開發分頁接 AI agent（F95–F108）的計畫：使用者的三個決定、整合時的判斷、步驟與進度、工程預設 | 2026-12-15 |
| `docs/demo-商品開發AI-agent.md` | 複賽影片的商品開發 AI 助手腳本：只展示試版本 → 逐項勾選確認 → AI 標記 → 上一步，起點 P402；錄影前的設定與考一題、出狀況時怎麼辦 | 2026-12-15 |
| `docs/研究需求-商品開發接AI-agent.md` | 交給研究 agent 的問題清單（Q1–Q11），研究結果在 `docs/changes/研究報告_20261215_商品開發AI-agent.md` | 2026-12-14 |
| `docs/plan-規格定位後端重做.md` | 規格定位後端重做的計畫、限制、跟規格不同的地方（F90） | |
| `docs/plan-商品上下架.md` | 商品上下架（F109）的計畫：對照的上架清單與來源、新收錄與移出的商品 | 2026-12-15 |
| `docs/plan-資料完整度.md` | 只留能完整建表的商品（F114）的計畫：缺格比例的算法、查證與補的資料、不收錄 13 張的原因 | 2026-12-15 |
| `docs/plan-業師1216修改.md` | 業師 12/16 網站建議（F136–F144）的計畫：變更文件編號與實際編號對照、程式位置、做法與工程預設、順序、待決定 | 2026-12-18 |
| `docs/plan-保發中心商品資料.md` | 保發中心商品資料（`data/tii/`）整合的計畫：資料內容、費率表分析、五個步驟（F157 已停售移出完成）、整合時的判斷 | |
| `docs/plan-精算用匯出改版.md` | 精算用匯出改版（F170）的計畫：研究依據、修改清單 A1–C3、改哪些檔案、測試 CP100–CP106、整合時的判斷 | 2026-12-20 |
| `docs/plan-精算用匯出.md` | 精算用匯出（F149–F155）的計畫：編號對照（變更文件 F145–F151 → F149–F155、R54 → R29）、資料從比較表哪裡來、改哪些檔案、IRR 繳費方式判斷、步驟、整合時的判斷 | 2026-12-19 |
| `docs/plan-商品頁圖表改版.md` | 商品頁圖表改版（F160–F164）的計畫：編號對照（變更文件 F157–F161 → F160–F164、R55 → R30）、版面規則四種情況、步驟、整合時的判斷（享富足乙型的數字是 USD 100,000 的結果、「查看全部標的」改側邊面板） | 2026-12-19 |
| `docs/plan-小助手快答.md` | 小助手快答與結論底線（F165）的計畫（2026-12-20 改成回答一律經過模型、程式只先備好比較表那一格）：程式快答的範圍、給付有沒有的判斷、模型路徑的回答規則、底線怎麼配原文、真模型與瀏覽器驗收數字、已知限制 | 2026-12-19 |
| `docs/plan-小助手只回答問題.md` | 小助手只回答問題（F173）的計畫：截圖那一句為什麼開了比較表、前端只剩問答、模型不能操作、程式先備好點名的商品／簡介規格／比較表／前面的對話、回答的寫法、驗收與已知限制 | 2026-12-20 |
| `docs/plan-資料擴充.md` | 資料擴充（F145–F148）的計畫：市場業績統計、投資型連結標的、官網資訊公開、銀保架上清單，共同原則與每項的來源、檔案、網站連動 | 2026-12-19 |
| `docs/plan-規格定位草案比較表.md` | 規格定位草案存檔與原版＋草案比較表（F125–F130）的計畫：步驟與檔案、存檔庫格式、欄位對照表、工程預設；附錄是既有畫面的口語文字清單（R26，等 Chris 看） | 2026-12-16 |
| `docs/plan-投資標的比較.md` | 投資標的比較（F110–F113）的計畫：步驟、抽取方法、資料格式、工程預設、測試 | 2026-12-15 |
| `docs/plan-商品說明書資料庫.md` | 商品說明書資料庫的計畫：存放結構、`prospectus.db` 資料表、去哪裡找、抓取規則 | 2026-12-11；從 main 2 複製過來 |
| `docs/功能建議_20261206.md` | Chris 提的三個功能建議：快捷鍵叫出的 agent 小對話框、比較表依業師 Andy 的細節調整、小數位數取法不同的痛點 | 2026-12-06；還不是 README 變更文件，未整合、未實作 |
| `docs/題庫-AI功能.md` | 小助手建立比較表、找相似商品、商品開發的考題與標準答案（O16–O44、S21–S46、D01–D32） | 2026-12-15 草稿，待 Brian 確認後才併進 `agent/eval/golden.jsonl`；附錄列出評分程式要補的寫法 |
| `docs/changes/` | 處理完的 README 變更文件與初始化指令 [整批] | 整合進 README 後從根目錄搬來（CLAUDE.md 第 1 條）；檔名不改；內容是當時的紀錄，不再修改 |
| `docs/architecture/` | ARCHITECTURE.md 拆出來的細節 | 由 `scripts/check_architecture.py` 一起檢查 |
| `docs/architecture/files-root.md` | 目錄地圖：根目錄、`.claude/`、`.vscode/`、`assets/`、`docs/`、`mock/`、`mock_data/`、`scripts/`、`server/`、`deploy/` | ARCHITECTURE 第 2 節的一部分 |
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
| `scripts/` | 文件檢查、伺服器版的更新腳本、商品說明書下載 | |
| `scripts/server_update.sh` | 伺服器版的更新（F54）：`scripts/server_update.sh [--no-pull]` | 在伺服器的 `~/product-intel-radar` 執行：等 Docker → `git pull --ff-only`（`--no-pull` 跳過）→ `export GIT_COMMIT_SHA` → `docker compose -f deploy/server/compose.yml build`（失敗時舊容器照常跑）→ `up -d` → 等 `running healthy`（`HEALTHY_WAIT_SECONDS` 120，工程預設）→ 打 `http://127.0.0.1:3200/api/ai` 確認版本等於這次的 commit；log `/tmp/product-intel-radar-server.log`；不印 `.env` |
| `scripts/fetch_prospectus.py` | 商品說明書資料庫：`python3 scripts/fetch_prospectus.py [--co cardif,…] [--only P777,…] [--no-find] [--refresh] [--reindex] [--build-only]` | `load_products()` 用 node 載入 `real-data.js` 與 `js/data-fixes.js`，讀套用後的 `products`（含 F109 新收錄、不含已下架；`fetch_insinfo.py` 共用）；各公司 finder（`find_cardif`：a211 系列頁的 `Vie_SPM_{代碼}.pdf`；`find_cathay`：商品頁的 `{代碼}_instruction.pdf`；`find_fubon`：公開資訊清單取商品代號→商品頁「保險商品說明書下載」；`find_kgi`：商品頁「商品說明書」＝`copy-of-copy-of-clause/`；`find_taiwanlife`：用 `manual_sources.json` 的網址，沒有的記官網已下架）；同網域間隔 2 秒、`robots.txt`、網頁快取 7 天；`pdftotext` 抽每頁文字，用前兩頁核對商品名稱、抽發行年月與文號；寫 `data/prospectus/prospectus.db`、`prospectus.json`（`pageOf` 依 `field_keywords.json` 預先算）；只用標準函式庫＋poppler |
| `scripts/fetch_insinfo.py` | 保險業公開資訊觀測站：`python3 scripts/fetch_insinfo.py [--co aia,…] [--only-match] [--no-files] [--all-files] [--publish-clauses] [--publish-costs [--converted <資料夾>]] [--first-approved] [--refresh] [--build-only]` | 共用 `fetch_prospectus.py` 的 `load_products`、`open_db`、`pdf_pages`；用名稱比對找商品代碼（`find_product`，對不到記 `not_found`／`ambiguous`；名稱不同、人工確認是同一張的在 `SAME`）→ 七個分頁寫進 `prospectus.db` 的 `insinfo_*` 表 → 附件；間隔 1.1 秒，網站拒絕就停；同一個商品代碼的檔案共用（`shared_file()`）；回「檔案不存在」的記 `error`；`BANK_CLAUSE` 是觀測站抓不到、改用銀行網站同一份條款的（P769）；輸出 `insinfo.json`、`insinfo-links.json` |
| `scripts/extract_fund_links.py` | 每張投資型保單可以連結的投資標的（F110）：`python3 scripts/extract_fund_links.py [--only P400,…] [--co cardif] [--check]`（全部約 2 分鐘） | 讀本機 `data/prospectus/prospectus.db`（找【投資標的揭露】的頁、通路報酬的頁）與同一份說明書 PDF 的 `pdftotext -bbox` 座標（依表頭切欄、依幣別欄切列）→ `data/fund-links.json`；`COMPANIES`（法巴、國泰、富邦、凱基、台灣人壽；法巴的版面在這個檔，其他家 `importlib` 載入 `fund_links_<公司>.py` 的 `parse()`）；續頁頂端的字接到上一頁最後一列（`_carry`）；`fix_regions()`；`parse_doc()`、`parse_table()`、`to_fund()`、`rebates()`、`rebate_for()`（品牌名只對到一家才填）；說明書沒印的一律 null |
| `scripts/fetch_managed_accounts.py` | 全委帳戶（F146）：`python3 scripts/fetch_managed_accounts.py [--offline] [--co 公司] [--only 代碼,…]`（全抓約 1.5 小時；快取在 `data/market/cache/managed/`） | `COMPANIES`：`moneydj("cardif")`（法巴 mcp01–04）、`taiwanlife()`（ta101–105）、`kgi()`（wfv01–04，績效表 th／td 一格對一格、N/A 存 null）、`fubon()`（`invest.fubonlife.com.tw/api/` JSON；同群組的別名代碼記 `alias_codes`）、`cathay()`（wfv01–04）；淨值走勢圖資料 `bcd_navs()`；`calc_nav()` 月報酬波動 ×√12、近一年最大跌幅（撥回加回）、`calc_payout()` 近 12 個月撥回率；`nkey()` NFKC 名稱（拿掉警語括號）、`link_funds()` 用代碼或名稱對 `fund-links.json`；寫主檔（撥回留 `PAY_KEEP`＝12 筆）與 `managed-history.json`；同網域間隔 1.2 秒、重試 3 次 |
| `scripts/fetch_declared_rates.py` | 宣告利率歷史（F147）：`python3 scripts/fetch_declared_rates.py [--offline] [--co 公司]`（全抓約 2 小時；快取在 `data/market/cache/rates/`） | `COMPANIES` 各公司的抓法（國泰、凱基、台灣、南山、富邦、新光＋原台新 PDF `skl_taishin()`／`pdf_rows()`、友邦、遠雄、全球、第一金、元大、法巴貨幣帳戶）、`NOT_COVERED`（合庫、安達、保誠、安聯與原因）、`keys()` 名稱比對、`tii_on_sale()` 讀 `data/tii/` 標現售／停售、`summary()`；寫 `data/market/declared-rates.json` 與 `declared-rates-history.json` |
| `scripts/fetch_dividend_realization.py` | 分紅保單紅利實現率（F147）：`python3 scripts/fetch_dividend_realization.py [--offline] [--co 公司,公司]`（全抓約 1.5 小時，凱基逐商品逐年期查詢最久；快取在 `data/market/cache/dividend/`） | `COMPANIES` 各公司的抓法：富邦（商品清單 `__NUXT_DATA__`＋各商品頁表格）、國泰（5 份 PDF 的格子表）、南山（商品 API＋逐年 PDF）、台灣人壽（一份 PDF 的總表）、凱基（`GetProductQueryInfo`／`GetProductData` 表單 POST，要頁面的驗證碼）、新光（一份 PDF，只有最新年）、安達（分紅專區 4 份 PDF）、保誠（紅利宣告頁的 PDF 連結，2025 起有實現率表）、元大（檔案清單 API＋各年 PDF 首頁總表）、法巴（各年度分紅宣告頁的表格）；`NOT_COVERED`（友邦、遠雄、第一金、合庫、安聯、全球與原文原因、短標籤）；`fetch()`（同網域間隔 1.2 秒、保誠 2 秒、重試 3 次、要 PDF 卻回 HTML 當失敗）、`Book`、`kind_entry`／`grid_entry`、`site_products()`（node 讀 `real-data.js`＋`js/data-fixes.js` 對本站編號）；從 `scripts/fetch_declared_rates.py` 借 `keys`、`tii_on_sale` |
| `scripts/fetch_bank_shelf.py` | 銀行架上商品（F148）：`python3 scripts/fetch_bank_shelf.py [--bank ctbc,esun,taishin,dbs,hsbc,sc] [--offline]` | 各家一個函式（`ctbc` 讀官網商品 JSON，對程式回 302 時讀瀏覽器存下來的 `data/market/cache/bank-shelf/ctbc-inslist.json`；其他讀 HTML）；`insurer_of()` 拆保險公司前綴、`line_of()`、`currency_of()`、`item()` 拆代碼與「m/d上架」、`NOT_PRODUCT` 不收條款附件、`dedupe()` 合併重複；跟舊檔合併保留 `first_seen`、消失的寫 `removed`；`fetch()` 不跟轉址（轉址就丟 `Blocked`，不繞過）、同網域間隔 1.2 秒、重試 3 次；快取 `data/market/cache/bank-shelf/`（不進 git） |
| `scripts/fetch_market_stats.py` | 市場業績統計（F145）：`python3 scripts/fetch_market_stats.py [--offline]`（約 1 分鐘；要 `soffice` 讀 xls、`pdftotext`） | 保發中心 FYPE 速報 xls（`fetch_fype()`，每期存進 `data/market/raw/`，月份合併、新的蓋舊的）、壽險互動式統計平台（`fetch_pivot()`：`LifeQuery.asp`／`LifeQueryI.asp` 月報依險別、`LifeQueryS.asp` 來源別年報；同一個 ASP session 送 Big5 表單、`?page=N` 翻頁）、公司別保費收入 PDF（`fetch_company_annual()`、`parse_co_pdf()`：公司名稱拆在上下行也認得）、壽險公會業績統計 PDF（`fetch_lia()`、`parse_lia()`）→ `data/market/stats.json`；`CO` 統計表名稱 → 公司代碼（含改名前的中國人壽、康健人壽）；同網域間隔 1.2 秒 |
| `scripts/export_tii_status.py` | 保發中心銷售狀態與核備文號（F158）、費率表的年繳保費（F166）：`python3 scripts/export_tii_status.py` | 讀 `data/tii/tii-products.json`，只留 `status`、`stop`、`appr_date`、`appr_no`、`tii_name` → `data/tii/tii-status.json`；F166：`PREMIUM` 設定（每張哪一頁、欄位順序、必有的表頭字）用 `pdftotext` 讀 `data/tii/pdf/Pxxx_C.pdf` 40 歲那一列 → `std_premium`，表頭或欄數對不上就停；沒有 PDF 時沿用上一次 |
| `scripts/export_cv_table.py` | 觀測站解約金例表（F154）：`python3 scripts/export_cv_table.py` | 讀本機 `prospectus.db` 的 `insinfo_cv_table`、`insinfo_products`；`EXCLUDE`（幣別待確認的 P680、P684、P752）不出；依條件分組、完全重複的列只留一列，同一條件印了兩種數字的商品記進 `ambiguous` 不出 → `data/insinfo-cv.json` |
| `scripts/fund_links_cathay.py` | 國泰的標的解析（F120） | `parse(pdf, db_pages, npages)` → `{funds, rebates}`；投資標的說明（名稱、代理人、RR 表）、每檔一張的基本資料卡、費用表、通路報酬、績效表，都用 `pdftotext -bbox` 座標；貨幣市場型基金算共同基金；`python3 scripts/fund_links_cathay.py P781` 印一張 |
| `scripts/fund_links_fubon.py` | 富邦的標的解析（F120） | 同上介面；「投資標的簡介」的總表（直排的型態、種類）、每檔一段的說明（管理機構、RR、ETF 指數與交易所）、全委帳戶段落（費用、提解分級、報酬）；費用表的申購、贖回 |
| `scripts/fund_links_kgi.py` | 凱基的標的解析（F120） | 同上介面；「投資機構收取之相關費用表」（無框線、垂直置中，依座標重組列）＋附件每檔的明細頁（標籤／值）；成立未滿一年的 1 年報酬不填 |
| `scripts/fund_links_taiwanlife.py` | 台灣人壽的標的解析（F120） | 同上介面；一覽表決定可連結的代號與類型、「投資標的揭露及簡介」每檔一段、費用表依代號對、全委批註的附表與撥回分級 |
| `scripts/check_architecture.py` | 檢查本文件跟 repo 一致 | 用 `git ls-files -z` 比對第 2 節第一欄；檢查 `[整批]` 資料夾沒有程式碼；檢查第 3 節寫到所有資料表與資料鍵；檢查 `.env`（`.env.example` 以外）與 `kb/data/` 沒被追蹤（EN01、R16）；目錄地圖的列從 ARCHITECTURE.md 第 2 節與 `docs/architecture/files-*.md` 讀，資料名稱在 ARCHITECTURE.md 與 `docs/architecture/*.md` 任一處出現就算（`arch_parts()`） |

### 2.13 `server/`

| 路徑 | 用途 | 重點 |
|---|---|---|
| `server/` | 網站的 Node HTTP 伺服器（F52）：本機開發與伺服器版共用 | 不部署到 Vercel（`.vercelignore`）；靜態檔不送出這個資料夾 |
| `server/app.js` | 路由與處理（唯一的路由清單） | `ROUTES`（`/api/v1/shared/` → `api/sync.js`、`/api/v1/files/` → `api/files.js`、`/api/v1/` → `api/acct.js`、`/api/kb/` → `api/kb.js`（只收 GET）、`/api/ai`、`/api/agent`（串流）、`/api/pdf`（只收 GET，F69）、`/api/rag`（只收 GET，F82）；對應 `vercel.json` 的 rewrites）、`MODULES`、`matchRoute()`、`createApp({ mode, root, aiProxy, trustProxy, modules })`（`GET /healthz` 回 `{ok:true}`、不碰外部服務；dev 模式才轉發 AI）、`publicUrl()`（`trustProxy` 時用 `X-Forwarded-Proto`／`-Host` 的第一個值，F55）、`blockedStatic()`（點開頭、`node_modules`、`api/`、`server/`、`kb/data/` 不送出）、`listen()`（`HOST` 預設 `127.0.0.1`、`PORT` 預設 3000） |
| `server/start.js` | 伺服器版（正式模式）的入口：`npm start` | 刪掉 `ACCT_MEMORY`；`createApp({ mode: "prod", trustProxy: TRUST_PROXY === "1" })`；啟動時印出版本、部署位置、AI 供應商、是否信任代理；SIGTERM／SIGINT 正常關閉 |

### 2.14 `deploy/`

| 路徑 | 用途 | 重點 |
|---|---|---|
| `deploy/` | 部署設定 | 不部署到 Vercel（`.vercelignore`） |
| `deploy/server/` | ballast-server 的設定（F53） | |
| `deploy/server/compose.yml` | 伺服器版的 compose | `name: product-intel-radar`；服務 `web`：`build`（context `../..`、`args.GIT_COMMIT_SHA`）、`image: product-intel-radar-web`、`env_file: ../../.env`、`environment`（`HOST=0.0.0.0`、`PORT=3000`、`DEPLOY_TARGET=server`）、`ports: 127.0.0.1:3200:3000`、`restart: unless-stopped`、`mem_limit: 512m`、`healthcheck`（`node -e fetch('/healthz')`，15 秒一次）；沒有 volume（資料在 Upstash、Blob）；不含 `ballast`（R18） |

### 2.15 `vendor/`

| 路徑 | 用途 | 重點 |
|---|---|---|
| `vendor/` | 網站裡自己放的第三方函式庫（F178） | 目前只有 pdf.js；不改內容 |
| `vendor/pdfjs/` | pdf.js 3.11.174（取自 npm `pdfjs-dist`，Apache-2.0） | `core.js` `R.LIB.pdf`／`pdfw` 與 `js/compare.js` `openDoc()` 用 |
| `vendor/pdfjs/pdf.min.js` | pdf.js 主程式 | 掛 `window.pdfjsLib`；原檔 |
| `vendor/pdfjs/pdf.worker.min.js` | pdf.js 的 worker | 原檔 |
| `vendor/pdfjs/LICENSE` | 授權 | Apache-2.0 |
| `vendor/pdfjs/cmaps/` | 中日韓字型對照表（[整批]） | 沒有它，沒內嵌對照表的 DM 只剩色塊、沒有字 |
| `vendor/pdfjs/standard_fonts/` | 標準字型（[整批]） | PDF 沒內嵌標準字型時用 |
