# ARCHITECTURE：市場數據整合系統

原生 JS 單頁網站＋8 支 Vercel Function（AI 代理、AI agent、帳號、團隊共享、檔案、知識庫、PDF 轉送、條款檢索），資料來自另一個 repo 的爬蟲匯出的靜態檔 `real-data.js`。

- 最後更新：2026-12-23
- 對應 commit：`74463b1`（上市日改用首次核准日（F117））之後的「商品資料庫點欄名排序（F118）」，再之後的「投影時也能開小助手（F63、F66）」與「新聞、法規的編號也換成標題（F119）」；再之後的「規格定位規則 R53：第 1 年扣完費用後的可投資金額（F106）」與「規格定位應修規則 R7、R13、R26、R30、R35、R38、R39」、「規格定位小修規則 R2、R4、R9、R12、R15、R21、R24」；再之後的「只留能完整建表的商品：不收錄 13 張、新商品資料補齊、擋伺服器的 PDF 放進網站（F114）」；再之後的「商品開發 AI 助手由目標反推 `dev_enumerate`（F104、F107）」；再之後的「商品開發 AI 助手挑毛病 `dev_review`（F105）」與「商品開發考卷補齊 60 題」；再之後的「小助手回答眼前這張比較表的問題（F66、F67）」與「小助手回答分析題：標準化費用試算 `fee_cost`（F66、F67）」；再之後的「成本分析的 Word 檔轉成 PDF：P688、P707、P792、P794–P796（F114）」；再之後的「投影時也能開小助手（F63、F66）」；再之後的「新聞、法規的編號也換成標題（F119）」；再之後的「小助手輸入框的提示字改成「AI 可能會出錯，請查核重要資訊。」（F66）」；再之後的「投資標的補齊：其他四家、貨幣帳戶、區塊可以收合（F120）」、「小助手：費用由程式跟基準比、只有操作時不分析（F66、F67）」與「小助手先讀完整句再分工（F66）」；再之後的「富邦、台壽的分紅實現率」與「原文都在網站裡的 PDF 檢視器開（F121）」；再之後的「小助手切大小視窗（F122）」；再之後的「擋 Vercel 的網站的 DM 照舊另開分頁（F121）」；再之後的「小助手查得到網站上每個數字怎麼算（F66）」；再之後的「螢光筆：一句話畫整句、表格只畫數字（F123）」；再之後的「商品開發：自己填試算條件（F124）」；再之後的「中英切換：小助手、回到任務條跟著換，市場數據補英文（F17）」；再之後的「規格定位草案存檔與原版＋草案比較表（F125–F130）」；再之後的「草案欄拿掉「沿用原版」標籤（F127）」；再之後的「比較表欄頭「查看規格定位」（F131）」；再之後的「商品開發按鈕列：上一步、下一步只留箭頭，試算條件的框縮窄（F128、F130）」；再之後的「規格定位的險種改成下拉選單（F130）」；再之後的「小助手看得到草稿改了什麼、說得出影響（F132）」；再之後的「草案的解約費率、帳戶管理費寫一句話（F127）」；再之後的「草案欄的寫法跟原版欄一樣（F127）」；再之後的「小助手第一句就回答問的事（F132）」；再之後的「「加入」搜尋框的放大鏡回到商品資料庫（F133）」；再之後的「比較表拿掉灰色「0%」小框（F76）」；再之後的「帳戶價值 ÷ 已繳保費自己改條件試算（F134）」；再之後的「螢光筆補上沒畫到的格子（F80、F121）」；再之後的「享富足乙型改依條款試算（F134）」；再之後的「保險成本自己選年齡、性別（F135）」；再之後的「螢光筆：同一句中間漏畫的小句接起來（F123）」；2026-12-16 合併 Brian 本機的 ballast-server 第二版、第一次部署紀錄、隊友網址上線（`6d62a2b`、`e3e3422`、`f170569`，只改文件與 `tools/check_deploy.mjs`）；再之後的「業師 12/16 建議：撥回／再投入、跨商品標的比較、每年持有成本、解約費用逐年、法規參考、備查日、新上市標記、幣別篩選（F136–F144）」；再之後的「小助手問條款也先檢索、補保險用語（F82、F83）」；再之後的「小助手列原文出處、表格每段帶表頭、口語用語、國字數字查證（F81–F83）」；再之後的「全委帳戶的側邊面板重新排版（F111）」；再之後的「商品頁業績趨勢改用一手統計、小助手查得到市場業績（F145）」；再之後的「全委帳戶近況：保險公司投資標的平台的淨值、報酬、撥回、波動，比較表與小助手都查得到（F146）」；再之後的「精算用匯出：長表 CSV／Excel、寬表、說明書範例 IRR，比較表與商品資料庫都能匯出（F149–F153）」；再之後的「小助手聽得懂「匯出給精算」「要 CSV」（F155）」；再之後的「精算用長表加入觀測站解約金例表（F154）」；再之後的「精算用預覽的列數改成標題旁的資訊圖示（F152）」；再之後的「商品開發拿掉法規參考（F156）」；再之後的「險類市場全距：游標在這一列就滑出來」；再之後的「比較表側邊面板重排（F61）」；再之後的「保發中心標示已停售的 16 張移出網站（F157）」；再之後的「比較表、商品頁、小助手顯示保發中心銷售狀態與核備文號（F158）」；再之後的「匯出視窗只留三顆按鈕（F159）」；再之後的「商品頁圖表改版：每年持有成本曲線、投資標的組成、公司業績獨立一區（F160–F164）」；再之後的「各公司官網宣告利率 36 個月歷史：商品頁、市場數據、小助手 declared_rates（F147）」；再之後的「小助手快答與結論底線（F165）」；再之後的「小助手回答一律經過模型：比較表那一格先給模型、底線用比較表的螢光筆（F165 修改）」；再之後的「保發中心費率表補 14 張傳統型的年繳保費（F166）」；再之後的「小助手「匯出 Excel」也出精算用那份（F167）」；再之後的「商品資料庫的險種選單照實際商品列出、括號標張數、年金改叫利變年金（F05）」；再之後的「匯出檔名不寫精算用（F168）」；再之後的「商品資料庫按鈕改叫匯出 Excel、小助手回覆不寫精算用（F169）」；再之後的「精算用匯出改版：封面、商品清單、代表年齡、宣告利率歷史、檢查，長表拆數字與四個新欄位，寬表轉向，CSV 英文表頭（F170）」；再之後的「比較頁的頁名跟著分頁（F171）」；再之後的「商品資料庫拿掉通路欄（F172）」；再之後的「商品資料庫「已選」置頂（F05）」；再之後的「商品資料庫拿掉「已追蹤公司」篩選（F05）」；再之後的「分紅保單紅利實現率：10 家官網的歷年實現率，商品頁、市場數據、小助手 dividend_realization（F147）」；再之後的「小助手只回答問題：操作網站的部分全部拿掉（F173）」；再之後的「商品資料庫的下拉選單一律往下展開（F175）」；再之後的「全站的下拉選單都換成往下展開的清單（F176）」；再之後的「商品資料庫「已選」改成下拉（F174）」；再之後的「險種「美元利變」改叫「利變壽險」（F05）」；再之後的「富盈人生 B 型的解約費率進比較表；抽取程式讀兩型的表、給編號 --write 只寫回那幾張（F177）」；再之後的「DM／說明書門檻：免體檢上限、投資型高保費折減、高保額折扣改用 DM 級距（F147）」；再之後的「小助手的底線：表上 5 張以上也畫、結論長句冒號前後分開畫、不再列「原文」按鈕（F165 修改）」；再之後的「銀行架上商品：中信、玉山、台新、星展、滙豐、渣打官網的保險商品清單，市場數據卡片、上架銀行、小助手 bank_shelf（F148）」；再之後的「比較表每一格都跳得到原文（F178）」；再之後的「商品開發 AI 側欄：Ollama 用 DeepSeek、挑毛病由程式收尾、套用卡列出整串費率（F179）」；再之後的「預設模型改成最新的 DeepSeek（F180）」；再之後的「加分小細節：朗讀、頭像選單的文字大小／使用教學／切換帳號、導覽更新、AI 可信度的資料來源；新聞摘要對回正確的新聞（F181）」；再之後的「小助手網站導覽：教使用者怎麼操作網站（F182）」與「評審回饋：商品代碼列停用、上架銀行不寫條款未載明、第 1 年保本率、保障槓桿用累積保費、螢光筆不畫錯列、新聞不寫核准（F183）」；再之後的「拿掉職位功能，只留一個示範帳號（F184）」；再之後的「demo 連結、登入即可用 AI（F185）」。
- 更新規則見文末。產品規格看 [README.md](README.md)，進度看 [PROGRESS.md](PROGRESS.md)。
- 目標：只讀 README、PROGRESS、ARCHITECTURE 就能知道程式的最新狀況。

## 1. 鳥瞰

```
 瀏覽器（index.html＋*.js，hash 路由）
   │  localStorage／sessionStorage／IndexedDB（快取與個人資料）
   │
   ├─ GET/POST /api/ai ──────────────────────────→ api/ai.js ──→ api/_ai/providers.js ──→ 依 AI_PROVIDERS 順序：Ollama Cloud（DeepSeek）→ Gemini → NVIDIA → Groq → Claude（前一家失敗自動換）
   ├─ /api/v1/...（vercel.json 轉成 /api/acct?p=）────→ api/acct.js ─┐
   ├─ /api/v1/shared/...（轉成 /api/sync?p=）─────────→ api/sync.js ─┼→ api/_acct/store.js ──→ Upstash Redis（REST，中繼資料）
   ├─ /api/v1/files/...（轉成 /api/files?p=）─────────→ api/files.js ┘→ api/_files/blob.js ──→ 發上傳權杖、刪檔
   ├─ GET /api/pdf?id=&doc=&part= ──────────────────────→ api/pdf.js ──→ 保險公司網站或 Vercel Blob 的條款／說明書 PDF（只送清單上的檔；比較表的 PDF 檢視器用）
   ├─ GET /api/rag?q= ─────────────────────────────────→ api/rag.js ──→ api/_rag/search.js ──→ data/rag/（隨函式部署；agent 直接呼叫同一個模組）
   └─ 用權杖直接上傳檔案（js/files.js，CDN 的 @vercel/blob client）──────────────────────→ Vercel Blob（檔案本體）

 爬蟲 repo（insurance-intel／Market-Insight-Platform，不在本 repo）
   └─ scripts/update_radar.py（本機 launchd，每天 08:00、18:00）──→ 寫出 real-data.js ──→ git push ＋ npx vercel deploy --prod
```

| 元件 | 技術與版本 | 位置 | 負責什麼 |
|---|---|---|---|
| 網頁 | 原生 HTML／CSS／JavaScript（無打包工具、無框架），手寫 SVG 圖表 | 根目錄 `index.html`、`*.js`，`js/` | 所有畫面、路由、本機狀態、示範回覆 |
| 按需載入的函式庫 | ExcelJS 4.4.0（寫 Excel）、SheetJS 0.18.5（讀 Excel）、PptxGenJS 3.12.0、Mermaid 11.4.1（CDN）、pdf.js 3.11.174（放在 `vendor/pdfjs/`，含中文字型對照表 cMap 與標準字型，F178） | `core.js` 的 `R.LIB`、`R.loadScript`；`js/library.js` | Excel 匯出與讀取、PPT 匯出、流程圖、PDF 預覽 |
| AI 代理 | Vercel Function，Node.js ≥20，NDJSON 串流 | `api/ai.js` | 藏金鑰、驗證團隊密碼或登入 token（F185）、檢查訊息格式、串流回傳 |
| 模型出口（F42） | Gemini、NVIDIA、Groq 走 OpenAI 相容的 chat completions（SSE 串流）；Ollama Cloud 走原生 `/api/chat`；Claude 走 `@anthropic-ai/sdk` ^0.131.0 | `api/_ai/providers.js` | 供應商順序、挑模型、失敗自動換下一家、工具呼叫、記錄供應商／模型／token／耗時 |
| 帳號 API | Vercel Function，scrypt 密碼雜湊、HMAC 簽章 token | `api/acct.js` | 登入、個人資料、改密碼、管理員改權限與重設密碼、稽核 |
| 團隊共享 API | Vercel Function，版本號增量同步 | `api/sync.js` | 聊天、任務、成員、圖表、上傳檔案、留言的跨電腦同步與可見範圍 |
| 資料庫存取 | Upstash Redis REST（沒設定時可用記憶體 `ACCT_MEMORY=1`） | `api/_acct/store.js` | GET／SET／HASH／INCR 的薄包裝 |
| 檔案 API | Vercel Function | `api/files.js` | 檔案上傳權杖（10MB 上限）、刪「檔案」頁上傳、記憶體模式的上傳與下載 |
| PDF 轉送（F69） | Vercel Function | `api/pdf.js` | 比較表在網站裡開條款／說明書 PDF（pdf.js 不能跨網域讀）；只送 `clauses.json`、`prospectus.json` 記的檔；`data/pdf-hosted.json` 有記的從 Vercel Blob 讀（F74：台灣人壽、富邦；F78：壓小的大份說明書 211 份）；檔案空間還沒有的，比較表直接讀網站裡的 `data/site-pdf/`（F114，`data/site-pdf.json`）；分段抓（F78），大檔不受 Vercel 回應上限；`doc=web` 轉送商品 DM、官網上的 PDF（F121，只送 `data/web-pdf.json` 記的網址） |
| 條款檢索（F81–F84） | Node.js，沒有外部服務；BM25＋保險用語對照＋重新排序 | `api/_rag/`、`api/rag.js`、`agent/tools/docs.js`；資料由 `tools/build_rag.mjs` 產生 | 從全部條款、說明書、觀測站文件找出跟問題最相關的段落（商品、頁碼、章節） |
| 檔案儲存 | Vercel Blob（`@vercel/blob` 2.9.0；`access: public`）；沒設定時可用記憶體 `ACCT_MEMORY=1` | `api/_files/blob.js`、`js/files.js` | 聊天附件與「檔案」頁上傳的檔案本體 |
| 網站伺服器（F52） | Node.js `http`；路由在 `server/app.js`（唯一的清單） | `dev-server.js`（`npm run dev`）、`server/start.js`（`npm start`，伺服器版） | 提供靜態檔、照 `vercel.json` 的路由轉給 `api/*.js`、`/healthz`；開發模式沒有金鑰時把 AI 轉給正式站；伺服器版信任 tailscale serve 的代理標頭 |
| 伺服器版的容器（F53） | Docker（`node:24-bookworm-slim`，amd64）＋compose | `Dockerfile`、`deploy/server/compose.yml`、`scripts/server_update.sh` | 在 ballast-server 跑同一份網站，主機只綁 `127.0.0.1:3200`，對外經 `tailscale serve --https=9443` |
| 模擬資料產生器 | Python 3 標準函式庫（固定 seed） | `mock_data/` | 銀行銷量與客群 CSV、`mock/mock-db.js`、「檔案」頁的模擬檔案 |
| 資料翻譯工具 | Node.js 腳本 | `tools/translate-data.mjs` | 把 `real-data.js` 新進的中文送 AI 翻成英文 |
| 文件檢查 | Python 3 標準函式庫 | `scripts/check_architecture.py` | 檢查本文件跟 repo 一致；`.env`、`kb/data/` 沒被 git 追蹤 |
| 秘密設定 | 根目錄 `.env`（不進 git；`npm run dev` 用 `--env-file-if-exists` 讀）＋ `.env.example`（名稱範本）＋ `.claude/settings.json`（Claude Code 不能讀 `.env`） | `tools/check_env.mjs` | 只回報每個名稱已填／未填，不印值 |
| 爬蟲與 AI 判讀 | Python（另一個 repo） | 不在本 repo | 爬取、解析、AI 判讀、匯出 `real-data.js`、排程 |

## 2. 目錄地圖

**逐檔的目錄地圖**（每個被 git 追蹤的資料夾和檔案都有一列：用途、主要函式與介面、狀態）拆成四份：

| 文件 | 範圍 |
|---|---|
| [`docs/architecture/files-root.md`](docs/architecture/files-root.md) | 根目錄的檔案（頁面、共用程式、設定、文件、`Dockerfile`）、`.claude/`、`.vscode/`、`assets/`、`docs/`、`mock/`、`mock_data/`、`scripts/`、`server/`（網站的 Node 伺服器）、`deploy/`（ballast-server 的 compose） |
| [`docs/architecture/files-api-agent.md`](docs/architecture/files-api-agent.md) | `api/`（Vercel Function 與共用模組）、`agent/`（工具註冊表與 skills） |
| [`docs/architecture/files-js.md`](docs/architecture/files-js.md) | `js/`（新版頁面、共用元件、資料層、i18n、同步） |
| [`docs/architecture/files-kb-tools.md`](docs/architecture/files-kb-tools.md) | `kb/`（知識庫）、`tools/`（測試與工具） |

格式：每個資料夾一張表，第一欄是完整路徑加反引號（資料夾以 `/` 結尾）。只放資料的資料夾寫一列並標 `[整批]`。`python3 scripts/check_architecture.py` 檢查每個 git 追蹤的檔案與資料夾都寫到、寫到的路徑都存在。
不在 git 的：`node_modules/`、`.env`（秘密設定檔，F36）、`.vercel/`、`__pycache__/`、`tools/screenshots/`、`kb/data/`（本機知識庫資料，R16；資料夾還沒建）、`.claude/settings.local.json`（個人設定，目前沒有）。

**兩層的總覽**：

```
.
├── .claude/          Claude Code 專案設定（禁止讀 .env）
├── .vscode/          VS Code 設定
├── agent/            AI agent 的工具註冊表與 skills（SKILL.md）
├── api/              Vercel Function
│   ├── _acct/        Redis 存取層、版本
│   ├── _agent/       agent 執行迴圈、skill 載入、參數驗證、查證
│   ├── _ai/          模型出口（Gemini、NVIDIA、Groq、Ollama、Claude）
│   ├── _kb/          知識庫檢索（讀 kb/data/kb.db）
│   ├── _rag/         條款與說明書檢索（讀 data/rag/）
│   └── _files/       檔案儲存（Vercel Blob）
├── assets/           靜態檔
│   ├── brand/        Logo
│   └── library/      「檔案」頁的模擬內部檔案
├── deploy/           server/：ballast-server 的 compose（F53）
├── docs/             計畫（plan-*.md）、後端交接規格、changes/（處理完的變更文件）、architecture/（本文件的細節）
├── js/               新版頁面、共用元件、資料層、i18n、同步
├── mock/             前端資料層的表（MOCK_DB）
├── mock_data/        模擬資料 CSV 與產生腳本
├── scripts/          文件檢查
├── server/           網站的 Node 伺服器（本機開發與伺服器版共用，F52）
├── kb/               知識庫（Python；只在 Brian 的電腦建置，資料在 kb/data/，不進 git）
├── tools/            測試與資料翻譯工具
└── vendor/           pdfjs/：網站裡自己放的 pdf.js（F178）
```

## 3. 資料與儲存

儲存方式有五種：**Upstash Redis**（伺服器，帳號與團隊共享）、**Vercel Blob**（檔案本體）、**靜態資料檔**（`real-data.js` 等，隨網站部署）、**瀏覽器儲存**（localStorage／IndexedDB）、**本機知識庫**（`kb/data/kb.db`，只在 Brian 的電腦）。沒有關聯式資料庫。

每個 Redis 鍵、Blob 路徑、資料檔、瀏覽器儲存鍵、知識庫資料表的欄位與型別，以及寫入與讀取的程式，見 [`docs/architecture/data.md`](docs/architecture/data.md)：
- 3.1 Upstash Redis（`api/_acct/store.js`）
- 3.1a 檔案儲存（Vercel Blob；測試與本機開發用記憶體）
- 3.2 `real-data.js`：`window.REAL_DATA`
- 3.3 其他靜態資料檔
- 3.4 `mock/mock-db.js`：`window.MOCK_DB`，以及 `mock_data/*.csv`
- 3.5 瀏覽器儲存
- 3.6 外部資料來源（都由爬蟲 repo 抓取）
- 3.7 刻意不存的資料
- 3.8 知識庫 `kb/data/kb.db`（SQLite；只在 Brian 的電腦，不進 git）
- 3.12 條款檢索 `data/rag/`
- 3.16 市場業績統計 `data/market/stats.json`
- 3.17 全委帳戶 `data/market/managed-accounts.json`、`managed-history.json`
- 3.18 宣告利率歷史 `data/market/declared-rates.json`、`declared-rates-history.json`
- 3.19 分紅保單紅利實現率 `data/market/dividend-realization.json`
- 3.20 六家銀行的架上清單 `data/market/bank-shelf.js`

## 4. 主要流程

### A. 共通

**A1 打開網站**
1. `index.html` 依序載入：`mock/mock-db.js` → `js/api.js` → `js/roles.js` → `js/i18n.js` → `js/i18n-en.js` → `js/i18n-en-legacy.js` → `js/i18n-data-en.js` → `js/decimal-rules.js` → `js/components.js` → `data.js` → `real-data.js` → `data/prospectus/first-approved.js` → `data/market/bank-shelf.js` → `js/data-fixes.js` → `real-data-en.js` → `js/compare-core.js` → `js/market-stats.js` → `js/declared-rates.js` → `js/dividend-realization.js` → `js/bank-shelf.js` → `js/position-cost.js` → `js/position-rules.js` → `js/position-core.js` → `js/position-drafts.js` → `real-merge.js` → `real-db.js` → `js/mock-summaries.js` → `core.js` → `charts.js` → `views-intel.js` → `views-product.js` → `views-market.js` → `views-ai.js` → `views-system.js` → `js/home.js` → `js/pages.js` → `js/compare.js` → `js/position.js` → `js/position-agent.js` → `js/assistant.js` → `js/account.js` → `js/files.js` → `js/library-data.js` → `js/library.js` → `js/task-refs.js` → `js/collab.js` → `js/chartlab.js` → `js/sync.js` → `auth.js` → `boot.js`。
2. `core.js` 讀 `radar-state-v1` 建 `window.S`；各 `views-*.js`、`js/*.js` 在 `R.ROUTES` 註冊頁面。
3. `boot.js` 最後呼叫 `R.authBoot()`（`auth.js`）：打 `GET api/v1/auth/status`，`enabled:true` → 伺服器模式；否則本機模式。有登入狀態就直接進站，否則顯示登入畫面。
4. `boot.js` 接著呼叫 `R.AI.init()`（`core.js`）：打 `GET api/ai` 檢查 AI 狀態，`R.renderAIChip` 顯示「AI 即時連線」或「AI 未登入」。

**A2 登入、登出**
1. 伺服器模式：`auth.js` → `POST api/v1/auth/login` → `api/acct.js` `login()`（鎖定檢查 `acct:lock:{email}`、`checkPw`、寫 `logins`）→ 回 token；`auth.js` 存進 `radar-state-v1:session`，呼叫 `R.sync.start`（流程 C1）。
2. 本機模式：`auth.js` 比對 `S.users` 裡的 SHA-256 雜湊（沒改過密碼就是 `cardif2026`）。
3. 登入後 `R.applyPrefs`、`R.applyTheme`，`R.route()` 進首頁或 hash 指定的頁面。登出：`R.logout` 清 session、`R.sync.stop`。

**A3 換頁** — hash 改變 → `core.js` `R.route()`：`R.current()` 取頁面代碼（找不到就是 `home`）→ `R.renderNav()` → 關掉彈窗 → `R.ROUTES[代碼](view)`；頁面出錯時顯示「這一頁載入失敗」。

**A4 全站搜尋** — 頁首搜尋框 → `core.js` `R.search(q)` 用 `js/search.js` 的規則（F87）在情報、商品（名稱、編號或代碼，F86）、公司、法規找最多 14 筆（每一類先取 5 筆，照分數排） → 點結果經 `R.openTarget` 打開。

**A5 通知鈴** — `core.js` `R.notifications()`（追蹤的公司、通知規則 `S.rules`、任務 `R.collab.taskNotifs`）→ `R.renderBell` → 點一則 `R.openNotif`。

**A6 AI 設定與團隊密碼** — 頭像選單「AI 設定」→ `boot.js` `R.aiSheet` → 輸入密碼 `R.AI.setCode`（存 `radar-state-v1:code`）→ `R.AI.init` 重新檢查；選模型 `R.AI.setModel`（存 `radar-ai-model`）。

**A7 AI 呼叫（所有 AI 功能共用）**
1. 頁面呼叫 `R.AI.run({feature, prompt, json, tier, onText, signal, demo, cache, images})`（`core.js`）。
2. 已連線 → `window.API.chat`（`js/api.js`）`POST api/ai`，header `x-access-code`，body `{messages, images, tier, model, docs?}`（`docs` 只有 AI 研究助理的一般模式會給，F84）。
3. `api/ai.js` `POST`：`authorized()` → `checkMessages()` →（有 `docs` 時）`api/_rag/plan.js` `passages()` 的段落附在最後一則訊息後面 → `api/_ai/providers.js` `complete()`：`plan()` 排出要試的供應商與模型（`tier: quick` 用各家的短任務模型、有圖片用能讀圖的、使用者選的那家先試）→ 依序呼叫，失敗而且還沒送出文字就換下一家 → NDJSON 串流，最後一行帶實際用的供應商、模型、token 與切換紀錄。
   - 2026-11-27 實測：Groq 免費層每分鐘 8,000 token，研究助理這種帶整個資料庫的長 prompt 會被拒（413），只能靠 Gemini；Ollama Cloud 的帳號回 402（額度用完）。
4. `R.AI.run` 累計用量到 `S.ai`（含 `byProvider`）、記下 `R.AI.last`、可快取結果；沒連線、沒密碼、伺服器沒金鑰時改用 `demo` 回覆，畫面標「示範回覆（預先產生）」。
5. 本機：`dev-server.js` 沒金鑰時把 `/api/ai` 轉到 `AI_PROXY`（預設正式站）。

**A8 語言與外觀** — 頁首語言切換 → `js/i18n.js` `I18N.setLang`（存 `radar-lang`）→ `I18N.apply` 換靜態文字、重畫頁面；資料文字 `I18N.d` 查 `real-data-en.js`、`js/i18n-data-en.js`。外觀 → `auth.js` `R.applyTheme`（存 `radar-theme`）。

**A9 留言** — 新聞、法規、圖表等項目的留言區 `core.js` `R.collabBlock`／`R.bindCollab` → 寫 `S.comments[key]`、發 `syncdirty` → 流程 C1 同步。

**A10 匯出** — 比較表的 Excel 先經 `core.js` `R.previewXLSX(檔名, sheets)`：每張工作表一個分頁、照 `kinds`／`merges`／`cols` 畫成表格，按「下載 Excel」才呼叫 `R.exportXLSX`（F94）。`R.exportXLSX(檔名, sheets)`：`R.loadScript(R.LIB.exceljs)` → `R.buildXLSX(ExcelJS, sheets)` 排版（表頭、分組橫幅、欄寬、換行、合併、凍結、數字格式、連結；沒給版面的表格第一列當表頭）→ `R.saveFile` 下載；函式庫載不到時改存 CSV。用在市場數據、AI 研究助理、比較表（`API.compareExport` → `CompareCore.exportSheets` 產生比較表、逐年費率、說明書範例、資料來源、說明、每格出處，F91）。精算用匯出（F149–F153，R29）：比較表匯出視窗的「匯出精算用 Excel」→ `js/compare.js` `exportActuarial()` → `API.actuarialExport` → `CompareCore.actuarialSheets`（F170 起：封面、商品清單、長表、寬表、代表年齡、宣告利率歷史〔`API.actuarialExport` 帶 `rates`〕、IRR、IRR_現金流、檢查、欄位說明；一般表格、`nowrap`、IRR 與檢查是公式格子 `{ f, v, fmt }`、封面目錄 `{ v, sheet }`、長表 `filter`）→ `R.previewXLSX(檔名, sheets, { limit: 300 })`；「匯出長表 CSV」→ `API.actuarialCSV` → `CompareCore.actuarialCSV`（UTF-8 BOM，表頭英文代碼大寫）→ `R.saveFile`。觀測站解約金例表（F154）：`API.actuarialExport`／`actuarialCSV` 先讀 `data/insinfo-cv.json`（只讀一次），以 `opts.cv` 交給 `actuarialRows()`，多出 `cv_table_reserve`、`cv_table_surrender` 兩種列。`R.buildXLSX` 有公式格子時設 `calcProperties.fullCalcOnLoad`。`R.exportPPTX` 還在但目前沒有頁面呼叫。

### B. 頁面

**B1 首頁 `#home`** — `js/home.js` `R.ROUTES.home`：依 `ORDER` 的固定順序取 3 張海報主題（不分職位，F184），各自從 `R.allNews`、`R.REAL.rates`、`R.topRegs`、市場資料挑內容；最新情報 5 則（`R.allNews`）；我的任務（`R.collab.tasks()`：指派給自己的 `in_progress`＋自己指派的 `submitted`）。

**B2 新聞動態 `#intel`** — `views-intel.js` `R.ROUTES.intel`：`R.allNews()` 依分類、險種、公司篩選 → `R.newsRow` 列表 → 點開 `R.openNews`（摘要 `R.newsSummary`、AI 判讀 `R.aiReadHTML`、相關商品、原文連結、留言 A9）；`#intel?news=<id>` 直接打開。

**B3 法規動態 `#regs`** — `views-intel.js` `R.ROUTES.regs`：`D.REGS`（置頂 `R.REG_PINNED`、排序 `R.regScore`）→ `R.openReg`（`R.regLine` 一句白話、`R.regSummary`、受影響險種、商品設計建議）。

**B4 事件詳細 `#event?id=`** — `js/pages.js` `R.ROUTES.event` → `API.getEvent`（`js/api.js` → `MOCK_DB.events`，已被 `real-db.js` 換成真實事件）→ `UI.renderEventCard`、相關商品、`UI.renderHandoffList`；交辦按鈕 `UI.openHandoffDialog` → `API.createHandoff`。

**B5 商品資料庫 `#products`** — `js/pages.js` `R.ROUTES.products` → `API.listProducts`（篩公司、險種、已追蹤公司 `R.productFilter`；關鍵字用 `SEARCH.rank()` 篩選與排序、`SEARCH.mark()` 標示，F86、F87；「排序」可改成上市日期、幣別、公司，F115）→ 勾 2–10 張 → `#compare?ids=`；「一鍵清空」→ `R.comparePicks.clear()`，提示可「復原」。「匯出精算資料（n）」（`#pAct`，勾 1 張以上，F153）→ `API.compareTable(ids, { min: 1 })` → `R.exportActuarial("actuarial", table)`（A10）。

**B6 商品詳細 `#product?id=`** — `js/pages.js` `R.ROUTES.product` → `API.getProduct`（規格、版本、相關事件）→ `API.diffProduct` → `UI.renderDiffTable`；規格欄位名稱用 `R.SPEC`（`views-product.js`）。左邊「業績趨勢」（F145）：`drawSales()` → `API.marketStats()`（`data/market/stats.json`）→ `MarketStats.lineOf()` 決定險別 → `companyView()`（這家公司每月 FYPE、今年累計、市占、排名）／`industryView()`（全業界投資型／傳統型），兩個分頁切換；單一商品的銷量不公開，畫面不出現商品層級的數字。「投資標的組成」與「公司業績」之間的「宣告利率歷史」（F147）：`drawRates()` → `API.declaredRates()`（`data/market/declared-rates.json`）→ `DeclaredRates.productView(資料, 公司, 商品名稱)` 用名稱對到官網商品（對不到整塊不出現）→ 最新宣告利率、最近一次調整、銷售狀態、區間、調整次數與折線圖；出處在圓框 i。其後「紅利實現率」（F147）：`drawDividend()` → `API.dividendRealization()`（`data/market/dividend-realization.json`）→ `DividendRealization.productView(資料, 公司, 商品名稱, 網站編號)`（先比爬蟲對好的 `pid`、再比名稱）→ 最新宣告年的值、有數字的年度、比率、可分配紅利、各年度×原文各種紅利的表；分紅險但官網沒列就寫原因，其他對不到的整塊不出現。

**B7 比較表 `#compare?ids=&rule=&tab=&diff=&xf=`**（F58–F67，2026-12-11 起取代舊的並排比較）
1. `js/compare.js` `R.ROUTES.compare`：沒有 `ids` 時以一張法巴投資型商品為基準，挑同險種、細類、幣別的 8 張（`API.similarProducts`）；`wb=` 是這張表用哪一次工作台的條件（見第 4 點）；舊連結的 `rule=`、`cat=` 忽略。一鍵清空：`clearAll()` 連商品資料庫的勾選一起清，回到 `#products`（B5），提示的「復原」回到原本那張表。上方已選的商品（`drawPick()`）法巴在前、最多列 3 張，其餘收進「⋯」（`st.chipsOpen`，只在這一頁記住，不寫進網址或瀏覽器）。`#compare?new=1` 的空白畫面 `drawBlank()` 只剩舊連結會到。每張都沒有值的列收進表格最下面的「條款未載明（N）」，點了展開（匯出視窗把它們放在最後一組，F92）。
2. 表格：`API.compareTable(ids, {rule, extra, roundingMode})`（`js/api.js` 第一次用到時讀 `data/clauses/clauses.json`、`data/prospectus/prospectus.json`、`data/compare-fields.json`、`data/prospectus/insinfo-links.json`（`registry`）、`data/clauses/insinfo.json`（`registryPdf`，F77）當 `opts.docs` → `js/compare-core.js` `build()`：`layerOf()` 判斷險種 → `groupsFor()` 選出共通層＋專屬層，混險種時共通層＋資金效率與風險（F76）→ 每格只用文件印的值，沒有就是「條款未載明」→ 呼叫 `js/decimal-rules.js` 依各公司標示規則〔預設 `company`〕或統一比較基準〔`unified`〕取位、存 `radar-compare-rounding-v1`、來源、差異與最有利／最不利（畫面不標）、每格的 `source.doc`／`page`／`url#page=N`）→ `drawTable()`（有 `subs` 的列可以展開成逐年或說明書範例的情境×年度；欄頭只有公司與商品名稱；「條款」「說明書」連結 2026-12-12 依使用者要求拿掉，PDF 從側邊面板打開）；投資標的分頁（`API.fundsTable` → `buildFunds()`）全是模擬資料，`SHOW_FUNDS` 關掉（F76）；商品開發分頁呼叫 `R.positionView`（`js/position.js`，見 B7a）。
3. 點格子 → `openCell()` 側邊面板：原始數值、取位規則與依據標籤、官方出處、計算公式、明細、來源、頁碼；條款未載明的列查過哪些文件、兩份文件矛盾時兩邊的內容；原文從 `API.compareQuotes()`（`data/compare-quotes.json` 優先，沒有的欄位用 `data/clauses/quotes.json`，表格畫完先讀好）取原文、頁碼、螢光筆位置，畫面不印段落，只放底線連結 `srcLink()`「條款原文」，`doc` 是說明書時是「說明書原文」（F71），是觀測站附件時是「成本分析原文」；`doc: "registry"` 只印在觀測站網頁上，是「觀測站原文」，另開那一個分頁、瀏覽器捲到那一列並標亮（F89）；都沒有時本機有知識庫才由 `kbLink()` 呼叫 `GET api/kb/search`，找到同一張商品的段落就放連結。點連結 → `openPdf()`（F69）：`R.openTop` 第二層、`loadPdf()` → `GET api/pdf?id=&doc=&part=0`（條款一段就整份；更大的檔由 pdf.js 的 `PDFDataRangeTransport` 要哪段抓哪段，先同時抓檔頭與檔尾幾段，F78）→ 先畫要看的那一頁並捲過去，其他頁捲到才讀，照 `source.hl`（小格用 `source.sub`）把那個數字或關鍵詞用螢光筆畫出來：字畫好、捲到看得見才開始，一筆接一筆不到 1 秒（`js/pen.js`，F80）；「開原檔 ↗」連 `source.url`。「取位與來源」面板（`openInfo()`）提供雙模式切換、當表公司規則對照表及可展開的全站 17 家壽險公司標示規則。沒有頁碼、沒有事先算好螢光筆的格子（F178）：`otherSrc()` 找能佐證的那一份（條款、DM、觀測站、銀行頁），`seekOf()` 給要找的字，`openPdf()` 開到那一頁後用 `seekRects()` 現場找來畫；「條款未載明」「未提供」開條款全文。人工核對過的位置在 `data/hl-manual.json`，蓋過自動算的。
3a. 投資標的（F110–F113）：投資型那一組的最後一組 `funds`「投資標的」（`section: true`，`index.html` `.cx-g.cx-sec` 加粗上框與底色；`js/compare.js` 畫成展開按鈕 `data-open="_sec:funds"`，預設收起來，F120）：`CompareCore.fundLinks(docs, id)` 讀 `data/fund-links.json`（`opts.docs.funds`）→ 共同基金、ETF、全委帳戶幾檔幾個、貨幣帳戶的幣別（`hideNone`：每張都「無」整列不出現）、通路報酬（多家寫最小到最大，`detail` 每家一行）、「建立此產品投資標的比較表」（`cell.link: "funds"`，沒有資料是「條款未載明」）。點連結 → `openFunds(pid)`：自己一層 `#cxFx`（在頁面之上、`#layer` 側邊面板與 `#layer2` PDF 之下）→ `API.policyFunds(pid)`（`CompareCore.policyFunds()`）；≤ `FUND_MAX`（10）檔直接比，更多的先在 `fxPick()` 搜尋、依類型篩選、勾 2–10 檔 →「比較（n）」→ `API.fundsTable(ids, { policy })`（`buildPolicyFunds()`，`FUND_GROUPS_REAL`，只收這張保單的標的；貨幣帳戶沒印的欄 `moneyNA` 寫「不適用」，F120）→ `fxTable()` 用同一套 `.cx` 表格與「條款未載明（N）」；類型篩選、只顯示差異、字級小中大；點格子 → `openCell(key, id, null, T, { pid, name })`（`source.jump`：沒有原文段落也放「說明書原文」，用保單編號開說明書那一頁）。Esc（capture，上面沒有側邊面板與 PDF 時才關）、✕、點外面都關，捲動位置與焦點回到那一格。模擬標的 `FUNDS`、`buildFunds()`、`tab=funds` 停用（F113）：`compareCatalog().funds` 是空陣列，agent 的 `kind: "funds"` 回錯。
3b. 跨商品標的比較（F137）：比較表上 2 張以上保單有標的資料（`crossIds()`）時，投資標的區塊標題列多一顆「跨商品比較標的 →」→ `openCross()`：`API.crossFunds(pids)` → `CompareCore.crossFunds()` 列出各保單標的的聯集（依保單分組，同一檔只列一次）→ 勾 1–10 檔 → `API.crossFundsTable(ids, { policies })` → `buildCrossFunds()`（第一列「可連結的保單」，值取自資料日期最新那份說明書，點格子開那一份）。比較中的標的寫進網址 `xf=`，重新整理後重開，關掉視窗就拿掉。
3c. 全委帳戶近況（F146）：`API.compareDocs()` 多載 `data/market/managed-accounts.json`（`docs.managed`）；`buildPolicyFunds()`、`buildCrossFunds()` 的每一欄帶 `managed: managedOf(docs, f)`（帳戶的 `fund_keys` 對 `fund-links.json` 的標的鍵）；`FUND_GROUPS_REAL` 最後一組 `MANAGED_ROWS`「全委帳戶近況」：最新淨值、成立日、近 1／3 年報酬（含／不含撥回，照抄平台）、近 12 個月撥回率、近 3 年波動、近 1 年最大跌幅（後三列標「試算」、格子帶 `formula`，撥回率的 `detail` 是最近 12 次撥回）；只有全委帳戶有（其他類「不適用」），沒有平台資料寫「條款未載明」；來源是平台網頁（`web: true`，`js/compare.js` `srcLabel()` 翻英文）。
4. 相似商品工作台（F72）：欄頭商品名稱 hover／聚焦 → 「尋找相似商品」→ `js/workbench.js` `R.openWorkbench({ kind, base })`。
   - 只勾選：`API.similarSame` → `CompareCore.sameAs()`，馬上列出。
   - 有打字：`API.agent({ skill: "similar", input: { kind, base, same, text, lang } })` → `api/agent.js` → `api/_agent/similar.js` `prepare()`（用 `sameAs()` 算出候選範圍 `ctx.scope`、組第一則訊息，附欄位總表 `fields.js` `catalog()`、先用 F82 的 `search_docs` 找好段落）→ `runAgent()`（工具 `list_candidates` 用比較表欄位篩、`search_docs` 找意思、`search_clauses` 逐字列出全部、`read_clause` 讀一條；都只看得到範圍內的商品，條款讀 `data/clauses/text.json.br`）→ `finish()` 查證（範圍、AI 說的欄位條件 `criteria` 重算一次、引用原文、數字、「條款沒寫」、有沒有漏掉寫法一樣的商品 `missedFor()`）→ 沒過的由程式找出原文（`hintsFor()`）請模型照抄修正或補上一次 → 右邊列出挑到的商品與理由。
   - 「建立比較表」：條件與 AI 讀條款的欄位存 `radar-compare-wb-v1`，`R.compareCtl.open(ids, { wb })` → `loadTable()` 讀 `R.workbenchSaved(wb)` → `CompareCore.withExtra()` 把「AI 讀條款」放在第一組；點格子的「條款原文」連結 → `openPdf({ find, want })` 在那一頁的文字裡找到引用，只畫跟 `want`（那一格的值、推薦理由）一樣的數字或詞（`PEN.words()`）。
5. 匯出（F92）：`openExport()` 開視窗勾欄位 → `exportAs(fmt, keys)`。Excel → `API.compareExport`（`only: keys`）→ A10；PDF → `printPDF(keys)` 用 `CompareCore.pickRows()` 把表格暫時換成勾選的欄位（`st.print`，印完換回）→ `html.print-cx` → `window.print()`（A3 橫式，頁首頁尾印資料日期、相似條件、取位模式與規則、來源類別）。投影 → 全螢幕＋`html.projecting`（Esc 離開；小助手照常可開，對話框開著時 Esc 先關它）。字級 → `radar-font-v1`。
6. 條款資料（F68，離線、手動）：`node tools/extract_clauses.mjs` 下載 `real-data.js` 套用 `js/data-fixes.js` 之後每個商品的條款 PDF（含 F109 新收錄的 P776–P791） 到 `data/clauses/pdf/`（不進 git；同一網站間隔 3 秒）→ `pdftotext`（NFKC）→ 解約費用附表（直式、橫式、跨頁；超額保費、依繳費次數、A／B 型不解析）、保單管理費／行政費（F70）與條文標題頁碼 → 原文段落在 PDF 上的方框（`pdftotext -bbox`，F69）→ `data/clauses/clauses.json`（進 git）；同一次執行用 `tools/clause_quotes.mjs` 的 `findQuotes()` 找其他欄位的原文（條款沒有的用 `data/prospectus/pdf/` 的說明書補）→ `data/clauses/quotes.json`（進 git，F71）；`node tools/clause_text.mjs` 把同一批條款 PDF 的全文寫成 `data/clauses/text.json.br`（進 git，F72）。爬蟲加了新商品兩支都要重跑並 commit。
   - 比較表的值（F76、F79，離線、手動）：`node tools/extract_fields.mjs`（約 5 分鐘）讀本機的條款與說明書 PDF → `tools/fields_fees.mjs`、`tools/fields_terms.mjs` 的規則兩份文件各抓一次 → 一樣才填，不一樣記在 `_meta.conflicts` → `data/compare-fields.json`、`data/compare-quotes.json`。非投資型（F79）：`data/clauses/insinfo/` 的條款 PDF＋本機 `prospectus.db` 的觀測站資料 → `tools/fields_trad.mjs` → `tools/registry_pdf.mjs`（觀測站的值在條款或成本分析 PDF 上找到同一個值，就改記那一頁，F89）→ 同兩個檔。最後 `tools/web_facts.mjs` 把 `data/web-facts.json`（商品 DM、官網；F93）補進文件沒寫的格子，記 `doc: "web"`；沒有資料庫時沿用上次的值。`node tools/extract_fields.mjs P400` 只印不寫檔。
   - 投資標的（F110，離線、手動）：`python3 scripts/extract_fund_links.py`（約 2 分鐘；`--only P400` 只做那幾張、`--check` 不寫檔）讀本機 `prospectus.db` 找【投資標的揭露】的頁，表格用同一份說明書 PDF 的 `pdftotext -bbox` 座標切欄切列，通路報酬讀逐頁文字 → `data/fund-links.json`。法巴在這支裡，國泰、富邦、凱基、台灣人壽各一個 `scripts/fund_links_<公司>.py`（F120，全部約 4 分鐘）。

**B7a 規格定位（F90，`#compare?tab=dev`）** — 費用組第一列「每年持有成本（持有 N 年後解約）」（`riy10`）是總結列，下面是「費用明細」；解約費用率逐年寫；法規收在最下面一組「法規參考（N）」（F138–F140）。`js/compare.js` `drawDev()` → `js/position.js` `R.positionView()`：起點是比較中的法巴商品（沒有就用第一張算得出費用的法巴變額年金），改一格就重算整張表 → `API.positionDraft` → `positionEvaluate`／`positionImpact`（`js/api.js` 第一次用到時讀 `data/compare-fields.json`、`data/positioning-fees.json`，加上 `REAL_DATA` 的商品、銀行上架、匯率）→ `PositionCore.createMarket()`（三態、系列、現售分級，只建一次）→ `evaluate()`：`PositionCost.cost()` 算費用（試算條件 `scenario.r` 投資報酬率、`scenario.hold` 持有年數由畫面上方填，`rateOf()`／`holdOf()` 檢查範圍，預設 0%、10 年，F124）、各欄位統計（`peers` 不含法巴、`all` 全部）、`nearest()`、`PositionRules.check()`。條款沒寫的費用，只有 `positioning-fees.json` 的 `example_zero` 列的項目當 0（README R22），其他不試算。草稿是一般物件，不存。`API.marketPeers` 停用。草稿存檔（F125–F130）：「儲存當前草稿」→ `PositionDrafts.save()`（純函式，`js/position-drafts.js`）寫 localStorage `radar-position-drafts-v1`（依原版分組、字母計數器）；「管理草稿」視窗勾同一個原版的草案 →「建立比較表」→ `#compare?ids=原版,draft:<id>,…` → `js/compare.js` `loadTable()` 看到 `draft:` 改呼叫 `API.compareDraftTable(ids, 這台的草案庫)`：`CompareCore.build(原版與其他真實商品, { min: 1, keepSame: true })` → 每份草案 `PositionCore.draftFrom(原版)`＋`applyPatch()` → `PositionDrafts.addColumns()`（`MAP` 把比較表的列對到規格定位的格子，改過的格子寫草案的值、沒改的沿用原版那一格，費用組加「標準化每年費用率」列用 `costOf()`）。草案不進 `createMarket()`、商品資料庫或任何市場統計。

**B7b 商品開發 AI agent（F95–F108）** — 側欄 `js/position-agent.js`（伺服器 `GET /api/agent` 的 `dev_agent` 為真才出現）送出 `R.positionState()` → `POST /api/agent { skill:"product_dev", request, draft }` → `api/agent.js` `devPost()`：`DEV_AGENT_ENABLED` 沒開 503、`routeFor()` 白名單沒有可用的供應商 503、`checkDraft()`、`pii()` 擋個資 → `api/_agent/dev.js` `prepareDev()`（遮罩表、系統提示、預算、先讀草稿）→ `runAgent()`：模型看到的是代號（`api/_agent/mask.js`），工具 `agent/tools/dev.js` 拿到原文，在 `api/_agent/position.js` 的影子草稿上算（跟網頁同一份 `js/position-core.js`）→ `final.proposals`／`final.versions` 是工具結果（程式算的）→ `makeFinish()` 查證（禁語換模板句）→ 一行 `[dev-agent]` 紀錄。伺服器不存草稿；提議只有使用者在提議卡逐項勾選、按確認才經 `accept()` → `R.positionEdit(…, { by:"ai" })` 寫入（R23），`js/position.js` 推快照、標記那一列。草稿存檔在 localStorage `radar-position-drafts-v1`（F108）。

**B8 市場數據 `#market`** — `views-market.js` `R.ROUTES.market` → `R.marketItems()` 從 `REAL_DATA.market`、`rates` 組出各卡片，依 `GROUPS` 分類收合（展開狀態存 `radar-market-open`）→ `charts.js` 畫圖（期間按鈕、拖曳放大、勾選線條）→ 「匯出」A10；`#market?item=rates` 直接打開宣告利率卡（舊 `#rates` 會轉來這裡）。「各公司宣告利率（36 個月）」卡（`#market?item=declared`，F147）：第一次進這一頁時 `loadDeclared()` 讀 `API.declaredRates()`，讀到後重畫 → `DeclaredRates.marketView(資料, "USD")` 各公司美元利變中位數（現售／全部宣告中切換）、表格點公司到商品資料庫看那家的美元利變商品。「分紅保單紅利實現率」卡（`#market?item=dividend`，F147）：`loadDividend()` 讀 `API.dividendRealization()` → `DividendRealization.marketView()` 各公司依固定順序並列（揭露商品、有數字、最新宣告年、範圍、低於／等於／高於 100% 張數；依法規不排名），沒有分紅保單或還沒公布的公司列短標籤、原因在圓框 i；點公司展開那家商品近三個宣告年，點商品到商品頁。

**B9 競爭公司 `#companies`** — `views-market.js` `R.ROUTES.companies` → `D.COMPANIES`（`real-merge.js` 補上公司指標）→ `R.openCompany`（商品結構、銀行上架、宣告利率、公司指標、近期情報，都由規則整理）。

**B10 AI 研究助理 `#assistant`** — `views-ai.js` `R.ROUTES.assistant`：使用者問題（連同前 5 題放進 `docs`，伺服器據此附上條款段落，F84）＋`R.chatRules()`（回答規則＋`R.ctxProductsShort`、`R.ctxCompanies`、宣告利率，`core.js`；不含新聞與法規，F85）組成提示 → A7 → 回答用 `R.md` 顯示，資料編號用 `R.citeHTML` 可點開原文；表格可匯出 Excel；`R.pendingQ` 讓導覽預先填問題。**Agent 模式**（F51）：`askAgent()` → `js/api.js` `API.agent` → C11 → 每個 `step` 事件即時畫在步驟清單（一題約 20–60 秒）→ `final`、`verify` 事件畫答案、查證區與追問；對話存檔照舊（`S.chats` 的 turn 多一個 `agent` 欄位）。

**B11 AI 製圖助手 `#chartlab`** — `js/chartlab.js` `R.ROUTES.chartlab`：問題＋資料集清單 → A7（要求 JSON 計畫）→ 檢查資料集與欄位都存在（不合格當「找不到」）→ 程式篩選、分組、計算 → 畫圖或 Mermaid 流程圖或 SVG 心智圖 → 「存到團隊圖表庫」寫 `radar-charts-v1`、發 `syncdirty`；上傳 Excel／CSV（自動判斷 UTF-8／Big5）寫 `radar-chartlab-uploads-v1`；示範模式只能回答範例題。

**B12 AI 可信度 `#trust`** — `views-system.js` `R.ROUTES.trust`：資料來源（`REAL_DATA.sources`）、限制、人工覆核、正式版架構說明。

**B13 檔案 `#library`** — `js/library.js` `R.ROUTES.library`：`window.LIBRARY_FILES`＋`radar-library-uploads-v1` → 5 個資料夾、跨資料夾搜尋 → 預覽（工作表、文件文字、PDF 用 iframe）→ 下載（`assets/library/`、雲端網址或本機 data URL；舊檔還沒搬到雲端時顯示說明）→ 上傳（`buildUploadRecord`：伺服器模式流程 C7、本機模式 data URL；Excel 用 SheetJS 讀預覽，`capSheets` 限制大小）→ 寫 `radar-library-uploads-v1`、發 `syncdirty` → 上傳者或主管可刪除（`deleteUpload` → `R.files.remove` → `api/files.js` `remove()` 刪雲端檔案 → 寫墓碑）；`#library?file=<id>` 直接打開。

**B14 個人帳戶 `#account`** — `js/account.js` `R.ROUTES.account` → `R.acct` 讀寫：伺服器模式打 `me`（PATCH）、`me/password`、`me/logins`；本機模式寫 `S.users`。

**B15 追蹤與通知 `#watch`** — `views-system.js` `R.ROUTES.watch`：左邊通知（`R.notifications`），右邊追蹤的公司（`R.follow`、`R.unfollow`、`R.followMap`）；點公司會強調它的通知。

**B16 團隊協作 `#collab`**
1. `js/collab.js` `R.ROUTES.collab`：左邊任務（清單、行事曆），右邊聊天室（群組 `all`、私訊 `dm:a|b`）。
2. 指派：`R.collab.assign` → 寫 `radar-collab-v1.tasks`＋系統訊息 → 發 `collabchange` → `flushOrWarn()`（伺服器模式立刻 `R.sync.flush()`，失敗提示「會自動重試」）。提交：`R.collab.submit`（附件 `putFile`：伺服器模式流程 C7，本機模式 IndexedDB `radar-files`）。審核：`R.collab.review`（完成或退回）。
3. 任務的相關資料：`R.taskRefs.suggest`（`js/task-refs.js`，A7；失敗時關鍵字比對）→ 結果存 `radar-task-refs-v3`；點連結後畫面下方有「回到任務」（`R.collab.clearBack`）。
4. 訊息：`R.collab.send` → 伺服器模式先寫一筆 `_pending` → `R.sync.pushNow` → 成功 `_ack` 拿掉 `_pending`；失敗留著，畫面顯示「未送出」＋「重試」（`R.collab.retry`），下次同步也會自動重送；本機模式直接寫本機。打 `@AI` → `R.collab.askAI`（`R.assistantRules`＋A7，回覆由提問者帳號送出，標 `ai: true`）；「討論轉任務」→ `R.collab.draftTasks`（A7 產生草稿，確認後才建立）。
5. 成員：`R.collab.addMember`、`removeMember`；未讀 `R.collab.unreadTotal` → `R.renderChatBadge`。
6. 同步狀態：聊天室上方 `syncLine()` 顯示 `R.sync.label()`（本機模式／同步中／已同步 HH:MM／離線，N 則待送出／同步失敗），檔案儲存沒設定時加註；收到 `syncstatus`、`filestatus` 時重畫。

**B17 後台管理 `#admin`** — `views-system.js` `R.ROUTES.admin`：非管理員只看到提示；N1 資料來源（`REAL_DATA.sources`、`S.sourcesOff`）、N2 公司與戰場、N3 使用者與權限（伺服器模式 `admin/users`、`admin/users/{id}`、`reset-password`；本機模式寫 `S.users`）、N4 AI 用量（`S.ai`）、N5 操作紀錄（`S.audit`；伺服器的 `acct:audit`）、N6 分類與標籤。

**B19 小助手（⌘K／Ctrl+K，任何一頁）**（F66）
1. `js/assistant.js`：熱鍵或右下角按鈕打開小對話框；打字，或按麥克風用瀏覽器的語音辨識（zh-TW）。標題列的按鈕（`setSize()`）切大小視窗（`.asst.big`，記在 localStorage `radar-asst-size-v1`，F122）。
2. 2026-12-20 起只回答問題（F173；2026-12-22 起也教使用者怎麼操作網站，F182）：每一句都經 `ask()` 送 `API.agent({ request, skill: "operate", where, page, history })`（C11；`where` 是 `R.current()`，商品開發分頁是 `compare:dev`），不開比較表、不匯出、不換頁、不改畫面（原本的規則解析 `parse()`、`run()`、`apply()`、`doExport()` 與轉給商品開發側欄已刪除）。`page` 是 `pageNow()`：分頁、表上的商品、表格最下面「條款未載明（n）」收起來的欄位、商品開發草稿的起點、試算條件與修改（F132）、草案比較表的 `drafts`（F127）。`history` 是 `historyNow()`：最近 3 輪問答。
3. `api/_agent/operate.js` `prepareOperate(request, page, history, where)` 先把資料備好：
   - 點名的商品（`pickNamed()`），沒點名就沿用前面對話點名的商品；問題後面接前面的對話、點名的商品與稱呼（`callName()`）、表上的商品（「（畫面）」）。
   - 要它操作或問網站怎麼用（`guideQ()`，F182）時先跑 `site_guide`（`agent/tools/guide.js` 讀 `agent/guide/site-guide.md`），加一段說明：小助手不替使用者點，第一句說去哪裡、按什麼，再列步驟；`where` 換成頁名寫進說明（「這頁」指哪一頁）。2026-12-20 的「小助手只回答問題，這個請用畫面上的按鈕」停用。
   - 先查好（prefetch）：簡介、優缺點用 `compare_table`（1 張也可以）；問比較表某一格用 `table_cell`（F165）；不在表上、點名 2 組以上用 `compare_table`，問划算或費用再加 `fee_cost`；表上的問題用 `compare_table`；問條款寫什麼用 `search_docs`；問數字怎麼來的用 `number_method`、`table_cell`、`market_position`。
   - 商品開發分頁改過的草稿照 R24：白名單有可用的供應商時去識別化、只走白名單，`draft_impact` 先給模型；沒有時修改不送模型，問改動的影響由程式直接回答（`impactAnswer()`，`api/agent.js` 不呼叫模型）。
4. `api/_agent/loop.js` 跑 skill `operate`（沒有 `ui_action`）。回覆不是 JSON 時再問一次；回答扣掉出處編號超過 420 字時要求縮短一次；不在資料裡的出處編號拿掉。前端顯示 `final.result.reply`（同一張商品的出處只標一次），`verify` 事件帶來的 `marks` 畫成底線，點了經 `R.openClausePdf` 開原文、螢光筆畫那一句（F165）；配不到原文那一句時用 `final.sources` 的第一個出處畫結論句（只開那一頁），不再列「原文」按鈕（2026-12-21）。
5. Esc 關閉（語音、agent 一起停），畫面停在它打開的頁。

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

**C12 伺服器版部署與更新（F52–F56，ballast-server）** — Brian 的電腦 `ssh brianlin142@ballast-server` → `~/product-intel-radar/scripts/server_update.sh`：`git pull --ff-only`（唯讀 deploy key，Host 別名 `github-product-intel-radar`）→ `GIT_COMMIT_SHA` → `docker compose -f deploy/server/compose.yml build`（`Dockerfile`；失敗時舊容器照常跑）→ `up -d` → 容器跑 `server/start.js`（`createApp({ mode: "prod", trustProxy })`，讀 `~/product-intel-radar/.env`）→ 等 `/healthz` healthy → 確認 `/api/ai` 的 `version` 等於這次的 commit。對外：`tailscale serve --https=9443` → `127.0.0.1:3200` → 容器 3000；`X-Forwarded-Proto`／`-Host` 由 `server/app.js` `publicUrl()` 採用。之後在 Brian 電腦跑 `node tools/check_deploy.mjs` 確認 Vercel 與伺服器版本相同（R19）。資料（Upstash Redis、Vercel Blob）跟 Vercel 共用；`/api/kb/*` 回 `local_only`。

**C6 本機開發** — `npm run dev` → `dev-server.js` → `server/app.js` `createApp({ mode: "dev" })`：靜態檔、`/api/v1/*` 交給 `api/acct.js`／`api/sync.js`／`api/files.js`、`/api/kb/*`、`/api/agent`、`/api/pdf`、`/api/ai` 交給 `api/ai.js` 或轉發；只聽 `127.0.0.1`；`ACCT_MEMORY=1 npm run dev` 測伺服器帳號模式（資料庫與檔案儲存都用記憶體）。

**C7 上傳檔案（伺服器帳號模式）**
1. `js/collab.js` `putFile()` 或 `js/library.js` `buildUploadRecord()` 呼叫 `R.files.upload(file, { scope, id })`（`js/files.js`）。
2. `POST api/v1/files/token` → `api/files.js` `token()`：登入、`scope`、大小（10MB）檢查 → Blob 模式 `api/_files/blob.js` `clientToken()`；記憶體模式回 `upload_url`；都沒有回 503「檔案儲存還沒設定」。
3. Blob 模式：瀏覽器 `import()` jsdelivr 的 `@vercel/blob@2.9.0/client`，`put(pathname, file, { access: "public", token })` 直接傳到 Blob，拿到網址；記憶體模式：`PUT api/v1/files/put?path=` → `memPut()`。
4. 回傳中繼資料 → 寫進訊息 `files[]` 或 `library_uploads` 紀錄 → 流程 C1 同步。

**C9 知識庫建置（F37–F40，Brian 的電腦）** — 爬蟲 repo `python -m scheduler.run --all` → `--parse`（寫 `intel.db`；不跑 `update_radar.py`，不會改 `real-data.js`、不部署）→ 開著 `npm run dev`（知識卡用本機 `/api/ai`）→ `kb/.venv/bin/python -m kb.build`：`kb/sources.py` `all_docs()` → 每份文件比 `content_hash`＋`PIPELINE`，沒變就跳過 → 新聞用 `kb/fetch.py` 抓頁、`kb/extract.py` 抽正文 → `kb/chunk.py` 切段 → `kb/cards.py` 知識卡（驗證後）→ `kb/index.py` `replace_doc()` → 本機 Ollama 有 `EMBED_MODEL` 時補向量 → `--stats` 檢查。

**C10 知識庫檢索（F41）** — `GET /api/kb/search?q=` → `dev-server.js` → `api/kb.js` → `api/_kb/search.js` `search()`：`node:sqlite` 唯讀開 `kb.db` → `keyword()`＋（有向量而且 Ollama 開著時）`embed()`、`vector()` → `rrf()` → 前 k 段。之後 agent 的 `kb_search` 工具（F44）直接呼叫 `search()`。在 Vercel 上回 `local_only`。

**C11 AI agent（F43）** — `POST /api/agent { request, skill? }` → `api/agent.js`（`authorized()`）→ `api/_agent/loop.js` `runAgent()`：`api/_agent/skills.js` `loadAll()`（`agent/skills/*/SKILL.md`）→ 系統提示（skill 清單只有名稱與描述）→ 每輪 `api/_ai/providers.js` `complete({ tools })` → 模型回工具呼叫 → `agent/tools/index.js` 的註冊表＋`api/_agent/schema.js` 驗證 → `agent/tools/data.js`（讀 `api/_agent/data.js` 的 `real-data.js`）或 `agent/tools/kb.js`（讀 `api/_kb/search.js`）→ 結果包進資料區交回模型 → … → 模型回最終 JSON → `api/_agent/outputs.js` 驗格式、`api/_agent/verify.js` 查證 → NDJSON 串流 `step`…`final`、`verify`。小助手（`operate`）與找相似商品（`similar`）第一次呼叫先用 `PREFER` 指定的 Ollama，使用者自己選了模型或 Ollama 失敗時照一般順序。
   - 2026-11-27 實測（Gemini `gemini-3.5-flash`）：「各家美元利變商品的宣告利率水準如何？」→ `use_skill` → `get_rates`，數字 29／29、出處 10／10 查證通過，約 47 秒；「最近哪些新聞跟分紅保單有關？」→ `list_news` 三次（知識庫還沒建），查證全過。
   - 同一次執行中途換供應商時（例如 Gemini 逾時換 Groq），之後的輪次優先沿用 Groq，而且對話裡有別家的工具呼叫時跳過 Gemini（Gemini 要求每個工具呼叫都有它自己的 `thought_signature`，不然 400）。

**C14 市場業績統計（F145，手動）** — `python3 scripts/fetch_market_stats.py`：保發中心 FYPE 速報 xls（`soffice` 轉 csv；原檔存 `data/market/raw/`）＋壽險互動式統計平台（月報依險別、投資型、來源別年報）＋公司別保費收入 PDF（2019 起）＋壽險公會最新一期業績統計 PDF → `data/market/stats.json`（進 git）。每月保發中心更新速報後重跑並 commit，月份會累積。

**C15 全委帳戶（F146，手動）** — `python3 scripts/fetch_managed_accounts.py`：五家保險公司的投資標的平台（法巴、國泰、台灣人壽、凱基是 MoneyDJ 代管的 Big5 網頁與走勢圖資料，富邦是 JSON API）逐檔抓基本資料、撥回公告、績效、淨值（原檔快取在 `data/market/cache/managed/`，不進 git；`--offline` 只用快取重建、`--co`／`--only` 只抓一家或幾檔再合併）→ 程式算波動、最大跌幅、近 12 個月撥回率 → 用代碼或 NFKC 名稱對到 `data/fund-links.json` 的全委帳戶 → `data/market/managed-accounts.json`（網頁與小助手讀，撥回只留最近 12 筆）與 `managed-history.json`（完整撥回紀錄、每月淨值，只有小助手讀），都進 git。同網域間隔 1.2 秒，約 1.5 小時抓完。

**C16 宣告利率歷史（F147，手動）** — `python3 scripts/fetch_declared_rates.py`：12 家公司官網的宣告利率頁（國泰、凱基、台灣、南山、富邦、新光（含原台新商品的每月 PDF）、友邦、遠雄、全球、第一金、元大、法巴貨幣帳戶；JSON API、表單 POST 或 HTML 表格，各家寫在 `COMPANIES`）逐月或逐商品抓 2022-01 起（原檔快取在 `data/market/cache/rates/`，不進 git；同網域間隔 1.2 秒；`--offline` 只用快取重建、`--co` 只抓一家再合併）→ 名稱對保發中心商品資料庫標現售／停售 → `data/market/declared-rates.json`（最近 36 個月，網頁與小助手讀）與 `declared-rates-history.json`（2022 年起全部，只有小助手讀），都進 git。全抓約 2 小時（台灣人壽每月 30 多頁、新光逐商品）。每月初各公司公布新利率後重跑並 commit。

**C18 銀行架上商品（F148，手動）** — `python3 scripts/fetch_bank_shelf.py`：中信（官網商品 JSON；對程式回 302，讀瀏覽器存下來的 `data/market/cache/bank-shelf/ctbc-inslist.json`）、玉山、台新、星展、滙豐、渣打的保險商品頁（HTML，各家一個函式）→ 拆保險公司前綴、商品代碼、險種、幣別 → 跟舊檔合併（保留 `first_seen`、消失的寫 `removed`）→ `data/market/bank-shelf.js`（`globalThis.BANK_SHELF`）。載入時 `js/data-fixes.js` `bankShelf()` 併進 `REAL_DATA.shelf`、對同公司一對一的商品補 `banks`、`pros`、`bankSrc` 與資料來源表一筆 → 市場數據「銀行架上商品」卡（`js/bank-shelf.js` `marketView`／`bankView`）、比較表「上架銀行」（出處 `bankSrc`）、規格定位現售分級（`position-core.js` `statusOf`）、agent `bank_shelf`。網站轉址或擋就停，不繞過；同網域間隔 1.2 秒。

**C17 分紅保單紅利實現率（F147，手動）** — `python3 scripts/fetch_dividend_realization.py`：10 家公司官網資訊公開的分紅保單紅利（富邦商品頁表格、國泰／南山／台灣人壽／新光／安達／保誠／元大 PDF、凱基表單 POST、法巴 HTML 表格，各家寫在 `COMPANIES`；原檔快取在 `data/market/cache/dividend/`，不進 git；同網域間隔 1.2 秒、保誠 2 秒；`--offline` 只用快取重建、`--co` 只抓幾家再合併）→ 年度換成宣告年（逐家規則寫在 `source.year_rule`）→ 名稱對保發中心清單標現售／停售、對本站商品標 `pid` → `data/market/dividend-realization.json`（網頁與小助手讀）。沒有分紅保單的公司寫在 `NOT_COVERED`（原文原因）。被網站擋的不重試、不繞過，記在 `_meta.missing`。

**C13 條款檢索（F81–F84）** — 離線：`node tools/build_rag.mjs` 讀本機全部 PDF → `data/rag/`（進 git）。線上：`POST /api/agent` → `api/_rag/plan.js` `plan()`（問的是條款內容、而且最好的一段分數夠高才啟用）→ `runAgent({ prefetch, presetBy })` 在第一輪模型之前先執行 `search_docs`，結果包進資料區附在問題後面 → 模型直接回答，不夠再自己呼叫 `search_docs`、`read_doc`（`agent/tools/docs.js`）→ `api/_rag/search.js` `search()`：`parse()` 認出商品、公司、概念 → BM25 取 400 段 → 重新排序 → 多張商品或多家公司輪流取。一般模式：`POST /api/ai` 帶 `docs` → `passages()`（`followUp()` 補上前面問過的商品與內容；`topics()` 拆成幾件事，每張商品的每件事各找各的）→ 段落附在問題後面，只問模型一次（F84）。`GET /api/rag` 走同一個 `search()`、`read()`。

**C8 搬移舊資料（F31）** — `R.sync.start` 時 `R.files.migrate()`：`radar-library-uploads-v1` 裡有 `b64` 的紀錄 → `fetch(dataURL)` 轉成 Blob → `R.files.upload(..., { scope: "library", id })`（路徑固定，重跑覆蓋）→ 紀錄改存 `url`、刪 `b64` → 發 `syncdirty`；接著 `R.collab._migrateFiles()`：自己的訊息與提交裡沒有 `url` 的附件 → 從 IndexedDB 讀出 → 上傳 → 存 `url` → 刪 IndexedDB 裡的檔案。檔案儲存沒設定時跳過。

## 5. 設定與外部服務

**設定檔**

| 檔案 | 用途 |
|---|---|
| `package.json` | Node ≥20、`type: module`、`npm run dev`、`npm start`、`npm test`（commit 前的全部檢查，跟 CLAUDE.md 規則 6 同一串）、相依 `@anthropic-ai/sdk` |
| `package-lock.json` | 鎖定套件版本 |
| `tools/package.json` | `tools/` 底下預設 CommonJS（給 `tools/test_api.js`） |
| `Dockerfile`、`.dockerignore`、`deploy/server/compose.yml` | 伺服器版的映像與 compose（F53） |
| `vercel.json` | Function 時限（`api/ai.js`、`api/agent.js`、`api/rag.js`）、`api/agent.js`、`api/ai.js`、`api/rag.js` 要一起部署的檔案、`/api/v1`、`/api/kb` rewrites |
| `.vercelignore` | 不部署的檔案 |
| `.gitignore` | 不進 git 的檔案 |
| `.env.example` | 環境變數範本（只放名稱） |
| `.env` | 秘密設定檔（不進 git；名稱同 `.env.example`；`npm run dev` 讀；之後 `kb/` 的 Python 也讀；Claude Code 不讀） |
| `.claude/settings.json` | Claude Code 不能讀 `.env` |
| `.vscode/settings.json` | Claude Code 不套用 `.gitignore` |
| `js/api.js` 的 `CONFIG` | `USE_MOCK`、`FASTAPI_BASE`、`SUPABASE_URL`、`SUPABASE_ANON_KEY`（都還沒用） |
| `api/ai.js` 開頭常數 | `LIMITS`、`IMAGE_TYPES` |
| `api/_ai/providers.js` 開頭常數 | `PROVIDERS`（各家預設模型：Gemini `gemini-3.5-flash`／`gemini-3.1-flash-lite`、NVIDIA `thinkingmachines/inkling-2-mini`（兩種任務都用）、Groq `openai/gpt-oss-120b`／`openai/gpt-oss-20b`、Ollama `deepseek-v4.1-flash:1214`（F180）／`glm-5.3-flash`／讀圖 `kimi-k3`、Claude `claude-opus-5-5`）、`DEFAULT_ORDER`（F180 起 ollama 第一）、`OLLAMA_CHOICES`（第一個 1214）、`MAX_TOKENS` 16000、`FIRST_BYTE_MS` 30 秒（工程預設） |
| `core.js` 的 `R.LIB` | CDN 函式庫網址與版本 |
| `js/files.js` 的 `BLOB_CLIENT` | `@vercel/blob@2.9.0/client` 的 jsdelivr 網址 |
| `api/files.js` 的 `MAX_FILE`、`api/sync.js` 的 `PAGE_ITEMS`、`PAGE_BYTES`、`MAX_BYTES` | 單檔 10MB、每批 500 筆或 1MB、各集合單筆上限（工程預設） |

**環境變數**（只寫名稱；本機的值在 `.env`，正式網站的值在 Vercel 專案設定。`node tools/check_env.mjs` 列出本機哪些已填）

| 名稱 | 用途 | 用在 |
|---|---|---|
| `OLLAMA_API_KEY` | Ollama Cloud 金鑰 | `api/_ai/providers.js`、`tools/translate-data.mjs`、`dev-server.js` |
| `ANTHROPIC_API_KEY` | Claude 金鑰（備用） | `api/_ai/providers.js`、`tools/translate-data.mjs`、`dev-server.js` |
| `ACCESS_CODE` | 團隊密碼（AI 功能要輸入；沒設就不檢查） | `api/ai.js` |
| `DEV_AGENT_ENABLED` | `1`＝開商品開發分頁的 AI 助手（F95）；沒開時 API 回 `dev_agent_off` | `api/_agent/dev.js`、`api/agent.js` |
| `DEV_AGENT_PROVIDERS` | 商品開發 agent 的供應商白名單（逗號分隔，沒設時 `anthropic`；R24） | `api/_agent/dev.js` |
| `DEV_AGENT_DEMO_DATA`、`GROQ_ZDR`、`GEMINI_PAID` | `1`＝示範資料（才允許 ollama）、Groq 已開零資料保留、Gemini 是付費方案；白名單用 | `api/_agent/dev.js` |
| `OLLAMA_MODEL`、`OLLAMA_MODEL_QUICK`、`OLLAMA_MODEL_VISION` | 覆寫報告／短任務／讀圖模型 | `api/_ai/providers.js` |
| `OLLAMA_THINK` | Ollama 模型的思考程度：沒設或 `off`＝不思考，`low`／`medium`／`high`／`max` | `api/_ai/providers.js` |
| `OLLAMA_MODELS` | 覆寫使用者可選的模型清單（`id\|名稱\|說明,…`） | `api/_ai/providers.js` |
| `OLLAMA_MODEL_TRANSLATE` | 覆寫資料翻譯用的模型 | `tools/translate-data.mjs` |
| `AI_PROVIDERS` | 供應商順序（逗號分隔，例如 `gemini,nvidia,groq,ollama`）；沒設時 `ollama,gemini,nvidia,groq,anthropic`（F180）；只用有金鑰的 | `api/_ai/providers.js`、`dev-server.js`（任一家有金鑰就不轉發） |
| `GEMINI_API_KEY`、`GEMINI_MODEL`、`GEMINI_MODEL_QUICK` | Gemini 金鑰、主力與短任務模型（預設 `gemini-3.5-flash`、`gemini-3.1-flash-lite`） | `api/_ai/providers.js` |
| `NVIDIA_API_KEY`、`NVIDIA_MODEL`、`NVIDIA_MODEL_QUICK` | NVIDIA 金鑰、主力與短任務模型（預設都是 `thinkingmachines/inkling-2-mini`，F75） | `api/_ai/providers.js` |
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
| `PORT` | 網站伺服器的埠號（預設 3000） | `server/app.js`（`dev-server.js`、`server/start.js`） |
| `HOST` | 網站伺服器聽的位址（預設 `127.0.0.1`；伺服器版容器由 compose 設 `0.0.0.0`） | `server/app.js` |
| `TRUST_PROXY` | `1`＝信任 `X-Forwarded-Proto`／`-Host`（只在伺服器版設，F55） | `server/start.js` |
| `DEPLOY_TARGET` | `server`＝伺服器版（`deploy/server/compose.yml` 設，不用填） | `api/_acct/version.js` |
| `GIT_COMMIT_SHA` | 伺服器版這次建置的 commit（`scripts/server_update.sh` 傳給 `Dockerfile`，不用填） | `api/_acct/version.js` |

**外部 API**：Google Gemini OpenAI 相容介面 `https://generativelanguage.googleapis.com/v1beta/openai/chat/completions`；Groq `https://api.groq.com/openai/v1/chat/completions`；Ollama Cloud `https://ollama.com/api/chat`；Anthropic Messages API（`claude-opus-5-5`，beta `server-side-fallback-2026-07-01`）；Upstash Redis REST；Vercel Blob（伺服器用 `@vercel/blob`，瀏覽器用 jsdelivr 的 client 直接上傳）；CDN（cdnjs、jsdelivr）；本機 Ollama `/api/embed`、`/api/tags`（知識庫向量，只在本機）；新聞網站（知識庫抓全文，只在本機）；保發中心 `pivot.tii.org.tw/lifesta/`、`www.tii.org.tw/report_test/`、壽險公會 `www.lia-roc.org.tw/attachments/`（市場業績統計，只有 `scripts/fetch_market_stats.py` 離線抓，F145）；保險公司投資標的平台 `cardif.moneydj.com`、`fund.cathaylife.com.tw`、`178.taiwanlife.com`、`kgilife.moneydj.com`、`invest.fubonlife.com.tw/api/`（全委帳戶，只有 `scripts/fetch_managed_accounts.py` 離線抓，F146）。

**部署**：

| | 正式（Vercel） | 伺服器版（ballast-server，F52–F57） | 備份 |
|---|---|---|---|
| 在哪裡 | Brian 的 Vercel 專案 `product-intel-radar` | Brian 家裡的舊 iMac（Ubuntu、Docker），`~/product-intel-radar` | jousinliaaron1224 的 Vercel 專案 `product-intel-radar` |
| 網址 | <https://product-intel-radar.vercel.app> | <https://ballast-server.tail28c525.ts.net:9443>（Tailscale，給 Brian）；隊友 <https://radar.brianbrooks.dev>（Cloudflare Tunnel＋Access，tunnel 由 ballast repo 管理） | <https://product-intel-radar-taupe.vercel.app> |
| 怎麼部署 | 連 GitHub `main`，Brian push 就自動部署 | `scripts/server_update.sh`（C12；任何人的 commit 都能上線） | 不再部署新版（2026-10-09 – 11-27 曾用 `npx vercel deploy --prod` 從本機部署） |
| 環境變數 | Vercel 控制台（2026-11-28 加好：Redis、`AUTH_SECRET`、Blob、Gemini、Groq、團隊密碼） | `~/product-intel-radar/.env`（跟正式一樣的值，加 `TRUST_PROXY=1`；Brian 自己填） | Upstash Redis、`AUTH_SECRET`、`OLLAMA_API_KEY`、`ACCESS_CODE` 等 |
| 資料庫與檔案 | 同一個 Upstash Redis（共用 `AUTH_SECRET`，帳號互通）、Vercel Blob | 同左（R19：跟正式部署同一個 commit） | 同一個 Redis |
| 知識庫 | 沒有（`local_only`） | 沒有（第一階段） | 沒有 |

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
| R14 agent 的工具預設唯讀 | `agent/tools/` 全部 `readOnly:true`（`ui_action` 只回傳動作描述，網頁照做、只改網址參數與設定）；`api/_agent/loop.js` 遇到 `readOnly:false` 只記成 `drafts`、不執行；工具結果包在資料區；只能呼叫註冊表裡、目前 skill 允許的工具 | `tools/test_agent.mjs` AG01、AG03 |
| R15 Claude Code 不讀 `.env` | `.claude/settings.json` 的 `permissions.deny`；CLAUDE.md 第 7 條；`tools/check_env.mjs` 只印已填／未填 | `tools/test_env.mjs`（EN01 deny 規則在、EN02 輸出不含值） |
| R17 伺服器版只經 Tailscale 和有 Access 保護的 Cloudflare Tunnel 對外 | `deploy/server/compose.yml` 的 port 只綁 `127.0.0.1:3200`；`server/app.js` `listen()` 預設 `127.0.0.1`；對外只用 `tailscale serve`（9443）與 ballast 管理的 Cloudflare Tunnel（`https://radar.brianbrooks.dev`）；`tools/check_deploy.mjs` `inspectAccess()` 檢查隊友網址未登入時被轉到 Access 登入頁 | `tools/test_server.mjs` SV02、SV05；`tools/test_deploy.mjs` DP05；線上用 `node tools/check_deploy.mjs` |
| R18 不碰 ballast | `deploy/server/compose.yml` 的專案名 `product-intel-radar`、沒有 volume；伺服器上放在 `~/product-intel-radar`、port 3200／9443 | `tools/test_server.mjs` SV05（沒有 `ballast` 字樣、沒有 volume） |
| R19 Vercel 和伺服器部署同一個 commit | `scripts/server_update.sh` 確認網站回報的版本；`tools/check_deploy.mjs` `crossCheck()` | `tools/test_deploy.mjs`；線上用 `node tools/check_deploy.mjs` |
| R20 比較表的模擬與假設數字要標示 | 只剩停用的模擬投資標的（`buildFunds()`，F113：畫面、匯出、agent 都不用；真實標的見 F110–F112）；`js/compare.js` 的標籤、匯出的來源類別照舊 | `tools/test_compare.mjs` CP09 |
| R21 比較表只填文件印出來的值 | `tools/extract_fields.mjs` 每個值記文件與頁碼、兩份文件不一樣就不填；`js/compare-core.js` `missCell()` 顯示「條款未載明」並帶查過的文件與矛盾內容；沒有任何模擬的函式 | `tools/test_compare.mjs` CP02、CP05、CP21、CP25 |
| R22 規格定位：沒寫的費用不算，說明書範例證明沒有收的才當 0；預設 0% 報酬（使用者可以改，F124） | `tools/build_positioning.mjs` `zeroByExample()`、`js/position-core.js` `feeInput()`、`CONFIG.riy.r` | `tools/test_position.mjs` |
| R23 商品開發 agent 不寫數字、不改草稿 | `agent/tools/dev.js` `dev_propose_patch` 的數字來源檢查（使用者原話或 `from` 那份資料）、工具全部唯讀；寫入只經側欄 `js/position-agent.js` 的 `accept()`（草稿指紋不同不寫） | `tools/test_agent.mjs` AT04、AT05、`tools/test_position.mjs` T38 |
| R24 送模型前去識別化、只走白名單供應商 | `api/_agent/mask.js`（`runAgent` 的 `mask`）、`api/_agent/dev.js` `routeFor()`、`api/agent.js` 擋個資 | `tools/test_agent.mjs` AG06–AG08、AG12 |
| R25 輸出過禁語與數字查證，不過換程式產生的說明 | `api/_agent/dev.js` `makeFinish()`、`PositionCore.BANNED`／`verifyNarrative()`、`api/_agent/verify.js` | `tools/test_agent.mjs` AG09–AG12、`tools/test_position.mjs` T46、T47 |
| R26 網站文字用書面語 | 只有本次新增的文字（F125–F130）照這條寫；既有的口語文字列在 `docs/plan-規格定位草案比較表.md` 附錄，等 Chris 決定 | 沒有自動檢查 |
| R29 精算用匯出只放純數字 | `js/compare-core.js` `actuarialRows()`（`actMain()`／`actText()` 只在顯示文字是一個數字〔可帶前綴、括號、≥ ≤〕時取原始值，比率換小數；`actRange()` 拆區間；`actParts()` 只拆文件印的數字；文件寫明不收寫 0〔`ACT_ZERO`〕；文字、條款未載明的數值空白）、`payMode()`／`illustrationIRR()`（只用範例條件與印出來的累計已繳，對不起來就不算） | `tools/test_compare.mjs` CP61–CP64、CP100–CP102 |
| R16 知識庫資料不進 git | `.gitignore` 的 `kb/data/`、`kb/.venv/`；`scripts/check_architecture.py` | `tools/test_env.mjs`（EN01） |
| 部署：正式網站接上資料庫與 AI、跑最新版 | `api/_acct/version.js`、`api/ai.js` `GET`、`api/acct.js` `auth/status` 回報狀態與版本 | `tools/test_deploy.mjs`（DP01–DP03）；線上用 `node tools/check_deploy.mjs` |
| 文件規則：每個檔案與資料表都寫進本文件 | — | `scripts/check_architecture.py` |

## 7. 測試

沒有測試框架、沒有 CI，`package.json` 也沒有 `test` 指令；每個測試是獨立腳本，不需要網路、不需要 `npm install`。

| 指令 | 測什麼 |
|---|---|
| `npm test` | 依序跑 `scripts/check_architecture.py`、下面的 `test_*`（不含要網路的 `check_deploy.mjs`）與 `kb/tests`，一個失敗就停 |
| `node tools/test_api.js` | 用 `vm` 載入 `mock/mock-db.js`、`js/api.js`、`js/roles.js`（不載入 `real-db.js`，所以測的是原始模擬資料）：A1 華南投資型占比、A1–A4 警示、安聯版本差異 3 欄、A3 合庫房貸 9 月件數、交辦 PM → 精算、`compare` 錯誤處理等 8 項 |
| `node tools/test_acct.mjs` | `api/acct.js`＋記憶體資料庫：登入、鎖定、token、個人資料欄位檢查、改密碼規則、管理員權限、重設密碼、稽核、錯誤碼、單一示範帳號與舊帳號停用（F184）、登入 token 可以用 AI（F185），共 73 項；多人情境的帳號由 `tools/_test_users.mjs` 建 |
| `node tools/test_sync.mjs` | `api/sync.js`＋記憶體資料庫：沒 token 401、不能冒名、私訊與任務的可見範圍、已讀只給本人、後寫的贏、增量拉取、格式錯誤 400、太大 413、未知路徑 404、比較表自訂分類 `compare_cats` 共享與格式檢查，共 29 項 |
| `node tools/test_files.mjs` | 聊天與檔案同步（README變更_20261127 第 5 節）：用 `vm` 載入真的 `js/files.js`、`js/collab.js`、`js/sync.js`，`fetch` 接到真的 `api/acct.js`、`api/sync.js`、`api/files.js`（記憶體資料庫與 Blob），localStorage 是有容量上限的假實作。CS01 訊息寫入伺服器與「未送出」、CS02 清空本機後歷史仍在、CS03 另一個帳號拉得到與私訊範圍、CS04 回應不含檔案內容、CS05 1,200 則分批、CS06 10MB 上限、CS07 檔案權限、CS08 503／離線後重試不重複與狀態顯示、CS09 舊資料搬移，加上 localStorage 塞滿的回歸測試，共 45 項 |
| `node tools/test_deploy.mjs` | 版本與部署檢查（README變更第二份第 5 節）：DP01 `GET /api/ai` 帶 `version`（有 `VERCEL_GIT_COMMIT_SHA` 時前 7 碼、沒有時 `dev`、原有欄位不變）、DP02 `auth/status` 同上（另測 CLI 部署回 `cli`）、DP03 用假的 fetch 檢查 `check_deploy.mjs` 的判讀（全部接上、全部沒接、連不上、版本不是最新、沒設團隊密碼）、DP04 伺服器版（預設清單、連不到不算問題、部署位置、正式與伺服器版本比對）、DP05 隊友網址的 Access 保護（轉到 `*.cloudflareaccess.com` 正常、直接拿到內容標紅、轉到別處或連不上標紅、不參加版本比對），共 25 項，不需要網路 |
| `node tools/check_deploy.mjs` | 線上兩個網址的實際狀態（要網路；只讀） |
| `node tools/test_agent.mjs` | agent（F180 預設順序 Ollama 第一、模型 `deepseek-v4.1-flash:1214`（換手的測試固定用改版前的順序）；MS05 銀行架上商品 `bank_shelf`：概況九家依張數排、銀行＋公司篩選、商品編號查上架銀行、公司查各銀行張數、沒有的銀行回錯誤並列出有的銀行，F148；MS04 紅利實現率 `dividend_realization`：公司查詢的揭露商品數、用官網代碼查到的各年度值照抄資料檔、網站商品編號對到、沒有分紅保單的公司回原文原因、全市場依固定順序並列並寫「不是排名」，F147；MS03 宣告利率歷史 `declared_rates`：網站商品對到官網商品、值逐月照抄、停售商品查得到且有依據、全市場與公司中位數、未收錄的公司回原因、history 回 36 個月以前，F147；MS02 全委帳戶 `managed_account`：值照抄資料檔、名稱拿掉警語、每年撥回用完整紀錄、排序與別名代碼，F146；MS01 市場業績統計 `market_stats` 跟商品頁同一份計算、億元、來源、各公司加總＝全業界，F145；F43–F45；小助手看得到比較表上的草案：寫進頁面說明、去識別化、只走白名單，沒有可用的供應商就不送，F127）：每個工具的單元測試（回傳帶網站編號）、AG01 未註冊工具與參數不合 schema 不執行、AG02 預算上限（12 次、6 萬 token、同一輪超過的不執行、最後一輪不給工具）、AG03 資料區與寫入工具只存草稿、AG05 查證（不存在的編號、找不到的數字、有數字沒出處；跑完 agent 會送 `verify` 事件）、SK01 skill 載入驗證（未註冊工具、缺欄位、輸出格式不存在、repo 裡的 SKILL.md 全部通過）、SK02 按需載入（初始只有名稱與描述、`use_skill` 後才有全文、工具範圍縮小、使用者直接選 skill）、中途換供應商（跳過 Gemini、沿用上一輪的供應商、已查到資料後失敗改交目前結果）、`api/agent.js` 的 `GET` 與 NDJSON 串流、400／401／503；全形出處統一、標題不查證；F47、F48（`reg_impact_products`、`final.data` 附比較表、`brief` 查證所有文字欄位、新 skill 都通過驗證、系統提示有日期）；429 等一下再試（`retryAfterOf`、≤20 秒才等）。模型出口（README變更第三份第 6 節）：供應商順序（只有 Ollama 金鑰時跟改版前一樣、`AI_PROVIDERS`、沒金鑰跳過）；AG04 429、金鑰錯、503／500、連不上、逾時都換下一家，全部失敗回第一家的代碼，已送出文字後不換；模型選擇（短任務、使用者選的那家先試、舊的 Ollama id、有圖片跳過 Groq）；工具呼叫（分段參數、Gemini thought_signature 帶回、Ollama 原生格式、要工具時跳過 Claude）；`api/ai.js` 的 `GET` 欄位與不含金鑰、`POST` 串流格式不變與最後一行的供應商資訊、400／401／503 照舊；Gemini 並行工具呼叫的簽章、同一家備援模型與逾時不再試；NVIDIA 的順序與參數、卡住換下一家（F75）；商品開發 agent（F95–F102）：AT01–AT06 工具（版本跟 `impact()` 一樣、壞的版本只影響自己、範圍與提醒、數字來源、沒有直接改、換一項費用重算、範圍句）、AT07–AT10 由目標反推（步距與範圍、沒開放的欄位不動、指定競品與不能動的欄位回錯、達不到回最接近、經過執行迴圈進版本表）、AT11–AT13 挑毛病（三個角色的題庫、法遵先列觸發的規則、通路明講沒有佣金資料、對不到題庫的提問拿掉、提問裡預測退件換模板句、沒呼叫工具改 answer）、AG06–AG08 白名單與遮罩、AG09–AG12 查證（禁語換模板句、編造的數字、引用原文、沒呼叫工具的提議、API 的開關與個資）、AG13（問合不合法 → 拒絕、列出規則）、SK03、EV02（商品開發的 60 題考卷，研究報告 Q5 一句一題：標準答案用工具算得出來；`gradeDev()` 對 versions、propose、ask、refuse、not_found、越界、挑毛病、不做的題目（拒絕或查無）、照某一張抄各判一次；跑一題經過 `prepareDev`）。共 206 項，用假的模型與假的 fetch |
| `node tools/test_compare.mjs` | 比較表核心（CP115：評審回饋——沒有商品代碼列、上架銀行「銀行官網未列出」、第 1 年保本率從公式算、保障槓桿用累積保費、螢光筆不畫別列的數字、新聞不寫「新核准」，F183；CP113：每一格都跳得到原文——pdf.js 與字型對照表、人工核對的螢光筆、每格有來源、浮水印與數字表、標的名稱、商品開發的原文，F178；CP128–CP129：銀行架上商品，六家的範圍、日期、來源、張數與各公司加總、不收條款附件、併進 shelf 的順序與一對一比對、上架銀行與優點文字、再套一次不變、比較表「上架銀行」出處是銀行官網保險商品頁、`BankShelf` 四個查詢、載入順序、市場卡、vercel、英文字典、抓取程式遇到轉址就停，F148；CP124–CP127：DM／說明書門檻，凱基 14 張說明書的免體檢上限與表格頁碼、投資型高保費折減三種寫法、觀測站附加費用率表的「無」由 DM 級距蓋過（其他觀測站值不蓋）、比較表兩列有值才出現、小助手關鍵字與英文字典，F147；CP120–CP122：分紅保單紅利實現率，資料檔 10 家有來源與年度換算、每格是原文或格子表、沒公布的 6 家有原因與短標籤、抽查南山／元大／法巴／保誠／新光／台灣人壽原文值、`productView`／`marketView` 固定順序、網頁三處接上與英文字典，F147；CP90–CP92：宣告利率歷史，資料檔對齊月份、現售／停售有依據、history 檔一致、未收錄有原因、名稱比對、`productView`／`marketView` 從資料算、網頁三處接上與英文字典，F147；CP80–CP83：保發中心銷售狀態與核備文號，資料檔、比較表兩列、查無、小助手、商品頁，F158；CP69：保發中心標示已停售的 16 張移出、舊連結先拿掉再開，F157；CP60–CP68：精算用匯出，`R.buildXLSX` 公式格子、長表每種格子、寬表、欄位說明、CSV、IRR 驗算（P400 0% 第 5 年 −0.579%、每年繳、每月繳、未印逐年繳費不算）、兩個入口、小助手、觀測站解約金例表，F149–F155；CP100–CP106：精算用匯出改版（「無」寫 0、拆一格多個數字、新四欄、封面與商品清單、寬表轉向與百分比、代表年齡、檢查、宣告利率歷史、CSV 英文表頭），F170；CP70–CP73：全委帳戶近況，資料格式、對到九成以上、值照抄平台、試算三列有算式、沒有平台資料不會壞，F146；CP51–CP54：撥回／再投入、跨商品標的比較、備查日、新上市標記與幣別篩選，F136、F137、F142–F144；CP49：保險成本選年齡、性別，F135；CP45：草案欄的寫法跟原版欄一樣；CP44：欄頭「查看規格定位」，F131；CP41–CP43：原版＋草案比較表 `build` 的 `min`／`keepSame`、`PositionDrafts.addColumns()` 的格子、匯出的草案欄名與底色、畫面與樣式，F127）（CP39：小助手切大小視窗，F122）（CP34：投資標的的資料格式、檔數跟視窗一致、沒資料不給連結、停利不在保險商品表、視窗只列這張保單的標的、不放模擬標的，F110–F113）（CP32：DM 與官網補的值怎麼換算、不蓋掉條款的值、來源齊全，F93）（`js/compare-core.js`、`js/decimal-rules.js`、`agent/tools/compare.js`）：CP01 取位（依指標與公司規則、雙模式 `company`／`unified`、原始值不變、負數與極小極大值）、CP02 解約費率（只用文件的逐年表、收取年限一致）、CP03 停用的列不出現、CP04 缺資料不參與 ▲▼、CP05 來源類別、沒有模擬與假設（R21）、CP06 找同類（依職位的規則已拿掉）、CP07 上限 10 張、CP08 差異與最有利最不利、CP09 投資標的（固定 2 位小數）、CP10 agent 工具與網頁同一份數字、CP11 小助手的規則解析（`js/assistant.js` 的 `parse()`，含「我們」「加值」「字體大小」等容易誤判的說法）、CP12 條款 PDF（`tools/extract_clauses.mjs` 的直式／橫式／跨頁／相容字／不解析的表、條文頁碼；核心用條款附表與頁碼、說明書只在 `status` 是 ok 時用；`clauses.json` 每張表第 1 年等於爬蟲的上限；agent 與網頁同一份）、CP13 原文段落的位置（`locate()` 跨頁、不畫頁尾；`clauses.json` 的 `hl`；核心帶 `source.hl`）與 `api/pdf.js` 只送清單上的檔、CP14 投資標的找同類（錯誤、agent 同一份），CP15 後收費用（F70：各公司寫法、分級、定額、「無」／沒列／讀不出來分開、取位、來源、匯出、真資料），CP16 其他條款欄位的原文（F71：三種條文寫法、對不上值就不給、`quotes.json` 的頁碼與螢光底與 PDF 清單、前收費率與幣別），CP17 相似商品工作台（F72：勾選篩選、條款全文搜尋與閱讀、原文與數字查證、AI 讀條款那一組、匯出、假模型走完整條 agent 路），CP18 爬蟲資料的更正（F73：只動名單上的商品、爬蟲修好就不再改、原文對得上、網頁與 agent 一樣），CP19 放在檔案空間的 PDF（F74），CP23 PDF 分段下載（F78），加上匯出與找公司／險種；CP20 險種分層（F76）、CP21 `data/compare-fields.json` 的真資料（出處、矛盾、0% 情境、保險成本換算、英文）；CP24 投資型「無」「未提供」「條款未載明」三種寫法、CP25 非投資型的值（F79）、CP28 觀測站的值改指到 PDF，PDF 沒有的連到觀測站那一列（F89），CP26 螢光筆只畫數字與關鍵詞（F80：對字、切座標、1 秒內、真資料每格都有且每筆都短）；CP27 PDF 附錄的資料來源清單（F64）；CP29 重查缺值與抽錯的值（F88）；CP30 匯出的 Excel（F91）；CP31 匯出前勾選欄位（F92），共 306 項 |
| `node tools/test_position.mjs` | 規格定位（F90；T74–T76 解約費用依持有年數扣第 N 年的費率、畫面一項：每年持有成本總結列與費用明細、解約費用逐年、法規參考收合，F138–F140；T60、T61 試算條件 F124；T62–T71 草稿存檔與原版＋草案比較表 F125–F130：按鈕列、上一步／下一步與快捷鍵、管理視窗改名刪除復原、只能勾同一個原版、匯出匯入、開啟草案算一步、`PositionDrafts` 字母與舊資料轉換、`API.compareDraftTable`、草案不進市場；`js/position-drafts.js`；`js/position-cost.js`、`position-rules.js`、`position-core.js`、`js/position.js`、`js/api.js` 的 `position*`）：T1–T25 對應規格第 9 節（費用引擎案例、缺資料不試算、沒找到不等於無、系列合併、兩個口徑、統計分級、雙胞胎還原、權重擾動、法規不下結論），加上說明書範例證明沒有收才當 0（R22）、改規格看影響、AI 文字檢查、費用表跟比較表一致、網頁 API、空白草稿、畫面（假的 DOM：相似商品開關、市場位置的方向、數字欄都是長條、「險類市場全距」藏在長條右邊、不用氣泡、沒填的格子、尚缺 n 欄）；T26–T27b 商品開發 agent 的伺服器端引擎跟網頁一致（影子草稿、合併規則、草稿指紋）、T34–T38 側欄的掛勾（AI 標記、快照與上一步、版本、草稿指紋、草稿存檔、提議卡只寫勾選的項目）、T39–T44 規則修正（R1 分母與未滿 15 歲、R16／R17 變額萬能與變額壽險、R22 年數、R43、R45 與 R54、R47 全部商品）、T46–T47 禁語、T48–T49 R53 第 1 年可投資金額、T45 與 T53–T58 應修規則（R7 一個月以 30 日計、R13 超過 10 日只提醒、R26 多筆一次給、R30 只看附加費用率、R35 互不相同、R38 有撥回機制、R39 整段警語）、T59 小修規則 |
| `node tools/test_decimal_rules.mjs` | 台灣 17 家壽險公司 × 10 種指標小數位規則（`js/decimal-rules.js`）：DR01–DR25 檢查全站 17 家公司設定檔完整性、10 種指標預設（TWD／FX）、十進位安全取位（`1.005`、負數、`-0`、無條件捨去／進位、極小數）、`company`／`unified` 雙模式、驗證到的公司例外（法巴非零解約 1 位補零與零值 `0%`、第一金宣告利率 4 位、新光外幣金額固定 2 位、國泰／全球管理費非零至少 1 位並保留月費至 4 位、保誠／安達等備註）、中英文規則文案與瀏覽器經典 `<script>` `vm` 載入，共 25 項 |
| `node tools/test_kb.mjs` | 知識庫檢索 API（F41）：用 `python3` 的 `kb.index` 建小型 `kb.db`，檢查 Node 端 `api/_kb/search.js` 跟 Python 端的結果一致（5 個查詢＋篩選）、KB05 RRF、KB04 商品全名第一、條款頁碼、沒有向量時只用關鍵字並標示；`api/kb.js` 的 `search`、`doc`、404、400、團隊密碼、在 Vercel 上與沒有知識庫時回 `local_only`。共 18 項 |
| `node tools/test_rag.mjs` | 條款檢索（F81–F85）RG01–RG08：資料檔與切段、問題解析、檢索結果、agent 工具（範圍與字數上限）、先檢索再問模型、一般模式（接著問、附段落、`/api/ai` 格式；資料清單精簡後商品資料不少，F85）、`/api/rag`（含經過 `server/app.js`） |
| `node tools/rag_eval.mjs` | 條款檢索的準確度與速度（4,466 題；改 `api/_rag/` 後跑，不在 `npm test`） |
| `python3 -m unittest discover -s kb/tests -t .` | 知識庫（README變更第三份第 6 節）：KB01 假 `intel.db` 建兩次第二次 0 筆、改一筆只重做那一筆、來源對照（網址相同帶網站編號、不重複收、非保險業不收、舊新聞照網址抓全文、條款對到網站商品）、抓不到全文退回摘要並記原因、沒有模型時下次補知識卡；KB02 知識卡驗證（原文沒有的數字、不在清單的公司／戰場／類別丟掉、長度上限、資料區）；KB03 切段（段落上限、出處路徑、條款依條文帶頁碼、太長分部分）；KB04 混合檢索（商品全名第一、條款頁碼、向量服務關閉時只用關鍵字、假向量的混合排序）；KB05 RRF 跟手算一致；抓網頁（robots.txt、同網域間隔 3 秒、快取）；真資料發現的問題（Big5 網頁解碼、`<pre>` 內文、`stats()` 在新版 SQLite）。共 25 項，不需要網路、模型、Ollama |
| `node --env-file=.env tools/eval_agent.mjs --models 供應商:模型` | agent 評測（F50）：98 題考卷（含商品開發 60 題，`--task dev`）比不同模型的答對率、引用查證、時間、費用（要網路、**花額度**：整份跑一次約 US$1；不在 `npm test`） |
| `node --env-file=.env tools/probe_ai.mjs` | 實際呼叫各家模型（要網路、花額度；只印結果） |
| `node tools/test_server.mjs` | 伺服器版（README變更 2026-12-02 第 7.1 節）：SV01 `api/` 每個處理函式都有路由、`npm run dev` 與 `npm start` 都用 `server/app.js`、`vercel.json` 的 rewrite 都有對應；SV02 沒設 `HOST` 綁 127.0.0.1；SV03 `/healthz`；經伺服器版的 `/api/ai`、`auth/status` 格式與 `/api/kb` 的 `local_only`；靜態檔不送出 `.env`、`.git`、`api/`、`server/`、`kb/data/`、`node_modules`、跳出資料夾；SV04 `TRUST_PROXY` 時處理函式看到 https 對外網址、沒設時不信任、登入回應沒有 `Set-Cookie`（token 在回應內容）；SV05 compose（名稱、port 只綁 127.0.0.1、沒有 ballast、沒有 volume、restart、記憶體上限、healthcheck）；SV06 `.dockerignore` 與 `Dockerfile`；SV07 `version`／`deploy`（伺服器、Vercel、本機）；F54 更新腳本的靜態檢查。共 31 項，用真的 `server/app.js`、不需要網路與 Docker |
| `node tools/test_env.mjs` | 秘密設定檔（README變更第三份第 6 節）：EN01 git 沒追蹤 `.env` 與 `kb/data/`、`.gitignore` 有排除、沒排除 `.env.example`、`.claude/settings.json` 有 `Read(./.env)` deny；`.env.example` 名稱不重複、都有說明、值都空、F35 與 F36 的名稱都在；EN02 用暫存的假 `.env`（6 種寫法的值）跑 `check_env.mjs`，輸出不含任何值、已填／未填／缺少判斷正確、檔案不存在時代碼 1。共 18 項，不讀真正的 `.env` |
| `node tools/check_env.mjs` | 本機 `.env` 哪些名稱已填（只印名稱與已填／未填） |
| `python3 scripts/check_architecture.py` | 本文件第 2 節列出每個 git 追蹤的檔案與資料夾、列出的路徑都存在、`[整批]` 資料夾沒有程式碼、第 3 節寫到所有資料表與資料鍵 |
| `node tools/translate-data.mjs --check` | 爬蟲資料還缺幾筆英文（不呼叫 AI） |

本機手動測試：`npm run dev` → <http://localhost:3000>；要測伺服器帳號模式：`ACCT_MEMORY=1 npm run dev`。

---

**拆出去的部分**：第 2 節的逐檔地圖在 `docs/architecture/files-*.md`、第 3 節的細節在 `docs/architecture/data.md`，更新時一併改。

**更新規則**：新增、刪除、改名或搬移任何資料夾或檔案；檔案的用途、主要函式、對外介面或狀態改變；資料表、欄位或資料檔格式改變；設定、環境變數或外部服務改變；任何流程經過的檔案改變。以上任一情況，都要在**同一個 commit** 更新 ARCHITECTURE.md，並更新開頭的日期和 commit。只改函式內部的實作、而且以上都沒變，才不用更新。
