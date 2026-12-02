# 目錄地圖：`js/`（新版頁面、共用元件、資料層、i18n、同步）

> [ARCHITECTURE.md](../../ARCHITECTURE.md) 第 2 節「目錄地圖」的一部分。每個資料夾一張表，第一欄是完整路徑（資料夾以 `/` 結尾），`scripts/check_architecture.py` 靠這欄比對 git 追蹤的每個檔案；只放資料的資料夾寫一列並標 `[整批]`，程式碼不能用 `[整批]`。小節編號沿用原本的 2.x。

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
