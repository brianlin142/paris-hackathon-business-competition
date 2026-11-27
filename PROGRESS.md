# PROGRESS

> **發生了**什麼。產品規格看 [README.md](README.md)，程式結構看 [ARCHITECTURE.md](ARCHITECTURE.md)。

## 現在

- **現在在做什麼**：2026-11-27 初始化四份文件（README、PROGRESS、ARCHITECTURE、CLAUDE）與 `scripts/check_architecture.py`，沒有改既有程式。
- **下一步**：
  1. Brian 回覆 README 裡的【待確認】，特別是 AI agent 要做的具體任務、複賽 demo 主線、週報要不要放回。
  2. 依回覆寫第一份 README 變更文件（複賽版本），交給 Claude Code 實作。
  3. 2026-12-05 複賽工作坊（至少半數組員出席）；2026-12-07 – 12-24 複賽收件。

## 紀錄（新的在上）

### 2026-11-27
- 初始化文件：新增 `README.md`、`PROGRESS.md`、`ARCHITECTURE.md`、`CLAUDE.md`、`scripts/check_architecture.py`（檢查目錄與資料表都寫進 ARCHITECTURE.md）。
- 現有測試全部通過：`tools/test_api.js`、`tools/test_acct.mjs`（62 項）、`tools/test_sync.mjs`（27 項）。
- 依新版文件規格（ARCHITECTURE 不限長度、要完整）補齊：ARCHITECTURE 第 2 節改成每個資料夾一張表、列出 git 追蹤的全部 83 個檔案；第 3 節寫出每張表與資料檔的欄位、型別、寫入與讀取的程式；第 4 節改成涵蓋全部頁面與背景工作（A1–A10、B1–B18、C1–C6）；第 5 節列出每個設定檔；第 7 節寫出每個測試檔測什麼。
- `scripts/check_architecture.py` 改用 `git ls-files -z` 逐檔比對目錄地圖第一欄，並檢查 `[整批]` 資料夾裡沒有程式碼。
- CLAUDE.md 的更新規則、README 第 9 節、`Claude協作流程.md` 第 1、3 節同步成新版規格。
- 修正：首頁 `js/home.js` 沒有經過 `window.API`（見整合時的判斷），README 規則 R8 改寫成實際範圍。

### 2026-11-20
- 初賽公告：通過，進入複賽。（不在 git）

### 2026-11-06
- 初賽收件（`docs/backend-spec.md` 的時程寫「初賽 11/6」）。（不在 git）

### 2026-11-02
- 新增「資料庫」頁（模擬內部檔案，`mock_data/build_library.py` 產生），改用 5 個資料夾整理、跨資料夾搜尋；本機上傳與刪除、同步上限提高到 2MB；下載按鈕、主管可刪除上傳檔案、PDF 預覽。最後導覽列與頁面改名為「檔案」，避免和商品資料庫混淆。
- 團隊協作接上 AI：聊天室 @AI 回答、主管把討論轉成任務草稿；任務行事曆；任務的「相關資料」由 AI 從整個網站挑選，可一鍵回到任務。
- AI 製圖助手範例按鈕只留兩個。

### 2026-10-26
- 折線圖三條線以上可勾選要看哪幾條；AI 製圖助手心智圖的概念題改用一般知識畫。
- 最後一次資料自動更新（快照 12:49）。之後 git 沒有自動更新紀錄。

### 2026-10-25
- 帳號系統改成伺服器端（Vercel Function＋Upstash Redis；scrypt、簽章 token、管理員權限、稽核、登入紀錄），沒設資料庫時退回本機模式。
- 聊天、任務、成員、圖表庫、圖表留言跨電腦同步（`api/sync.js`＋`js/sync.js`）。
- 本機開發不需要 AI 金鑰：`dev-server.js` 把 AI 請求轉給已部署網站。
- 移除「商品機會雷達」與「報告中心」；AI 研究助理的「存成比較表」改成直接匯出 Excel。
- 「利率」頁併入市場數據；商品資料庫併入「市場」選單。市場數據改成分類收合，新增公債殖利率、匯率、物價與薪資、信用與風險、資產報酬；圖表可縮放。

### 2026-10-19
- 市場數據新增總體經濟指標與目標客群；AI 製圖助手可用這些資料。
- 情報週報改成固定範本（AI 只回 JSON，章節與數據由程式產生）。
- 英文版：資料內容與改版後的頁面都翻成英文（`tools/translate-data.mjs`、`real-data-en.js`）。
- 心智圖改成自己畫的 SVG；頭像選單新增「AI 設定」；修正整站 404（Logo 移到 `assets/`）；主選單調整。

### 2026-10-16
- 新增 AI 製圖助手（時間軸、心智圖、CSV 自動判斷編碼、流程圖）。

### 2026-10-15
- AI 代理可用 Ollama Cloud（有 `OLLAMA_API_KEY` 時優先）；AI 判讀顯示、團隊密碼、使用者自選模型。
- 並排比較新增「規格定位」與「機制矩陣」；AI 比較改成按鈕觸發。

### 2026-10-09 – 10-13
- 部署改用 jousinliaaron1224 的 Vercel 專案（CLI 部署）。
- 情報動態、詳細頁、法規頁、首頁事件卡顯示一行主旨；版面配置調整。

### 2026-10-07
- 網站只顯示爬蟲的真實資料：拿掉模擬商品、模擬新聞與模擬數字。

### 2026-10-06
- 個人帳戶（個人資料、安全性、偏好、我的活動）、新密碼規則、深色模式、後台改部門角色；中英文切換兩批。
- 後端交接第 2 批：帳號系統規格 `docs/auth-spec.md`。

### 2026-10-05
- 新版資料層：後端規格 `docs/backend-spec.md`、模擬資料腳本與 `mock/mock-db.js`、`js/api.js`、6 個角色、共用元件、角色首頁、事件與商品頁改用 API。
- 接上 insurance-intel 的真實資料（投資型條款、法規、主管機關情報、市場數據）。
- 修復登入介面，新增 `auth.js`。

### 2026-10-04
- Initial commit（由 Claude Artifact 版改成可獨立部署的網站）。

## 整合時的判斷

初始化時，「產品背景」（依 11/3 前後的程式碼與企劃書整理）跟程式不一致的地方，一律以程式為準：

| 日期 | 產品背景寫的 | 程式現況 | 處理 |
|---|---|---|---|
| 2026-11-27 | 後端有 Supabase＋FastAPI 規劃，現況【待確認】 | 沒有接：`js/api.js` 是 `USE_MOCK: true`，`FASTAPI_BASE` 等設定是空的；帳號改用 Upstash Redis 實作 | README F27 標「未完成」，列入待決定 |
| 2026-11-27 | 報告中心（中英週報、匯出 PPT／Excel）、商品機會雷達是主要功能 | 2026-10-25 從介面移除；`R.exportPPTX` 與 `real-db.js` 的週報資料還在，但沒有入口；Excel 匯出仍在市場數據與 AI 研究助理 | README F21、F22 標「已移除」 |
| 2026-11-27 | 商品與公司數量請從資料檔統計 | `real-data.js`（快照 2026-10-26）：376 張商品、13 家公司（法巴 135 張） | 寫進 README 第 3 節 |
| 2026-11-27 | demo 主線從「安聯推出首張分紅保單」警示開始 | 網站只顯示真實資料後，這則模擬警示已不在資料裡；現行導覽步驟不同 | README 第 2 節照背景寫，並註明現況，列為【待確認】 |
| 2026-11-27 | 銀行銷量與客群輪廓是模擬資料 | 模擬 CSV 還在 `mock_data/`，但 `real-db.js` 把 `bank_sales`、`customer_segments` 清空，網站不顯示 | README F23 標「未完成」 |
| 2026-11-27 | 每日爬蟲，launchd 排程 | 最後一次自動更新 commit 是 2026-10-26 | README F20 標「已完成」，排程是否還在跑列為【待確認】 |
| 2026-11-27 | 初始化指令寫「至少有 `backend-spec.md`、`auth-spec.md`」 | 兩份在 `docs/` | 照實際位置連結 |
| 2026-11-27 | `Claude協作流程.md` 寫初始化指令在 `claude/` 資料夾 | 在 repo 根目錄，而且有一份內容相同的 `(1)` 副本 | 不移動；Brian 同意後刪掉 `(1)` 副本，其餘一起 commit |
| 2026-11-27 | `js/roles.js` 檔頭寫「首頁依 `ROLE_CONFIG[role].widgets` 排版」、`js/api.js` 檔頭寫「所有頁面只能呼叫 `window.API`」 | 首頁 `js/home.js` 直接讀 `R.allNews`、`R.collab`，沒有呼叫 `API.getHome`，也沒用 `widgets`；只有 `js/pages.js`、`js/components.js` 經過 `window.API` | 以程式為準：README R8 改成只約束 `js/pages.js`、`js/components.js`；ARCHITECTURE 照實寫；註解沒改，列入待辦 |
| 2026-11-27 | 初始化指令的 ARCHITECTURE 規格（樹狀到第二層、只列重要檔案） | Brian 後來給的新版規格要列出每個檔案、每個欄位 | 以新版為準重寫 ARCHITECTURE，並同步 `Claude協作流程.md` |

## 待辦

初始化時發現、但這次沒改的問題（這次只新增文件和檢查）：

- [ ] **示範帳號公開可登入**：預設密碼 `cardif2026` 寫在 `api/acct.js` 與 `部署說明.md`，正式網址上任何人都能用 `exec@radar.demo`（管理員）登入。複賽影片與公開展示前要決定要不要換密碼。
- [ ] **`assets/library/` 沒有權限控管**：任何知道網址的人都能下載。現在是模擬檔案；放真實檔案前要改成登入後才能取得。
- [ ] `data-live.js`、`live.js` 沒有被 `index.html` 載入（舊版爬蟲 Market-Insight-Platform 的匯出），是停用的程式。依規則不刪不改名，要不要標停用或移除請決定。
- [ ] `R.exportPPTX`（`core.js`）與 `real-db.js` 的週報在報告中心移除後沒有入口；`views-intel.js` 的 `heat` 註解還寫「報告中心的週報會用到」。
- [ ] `部署說明.md` 部分過時：仍以 Claude 為主要模型、`ANTHROPIC_API_KEY` 為必要步驟、費用估算用 Claude 價格；現在 Ollama Cloud 優先。
- [ ] `.env.example` 只列 `OLLAMA_API_KEY`、`ACCESS_CODE`；`ANTHROPIC_API_KEY`、`AUTH_SECRET`、`KV_REST_API_URL`、`KV_REST_API_TOKEN`、`OLLAMA_MODEL*`、`AI_PROXY` 等名稱沒列（清單見 ARCHITECTURE 第 5 節）。
- [ ] 每日自動更新（爬蟲 repo 的 `update_radar.py`）還沒串 `node tools/translate-data.mjs`，新資料不會自動有英文。
- [ ] 聊天室附件只存在傳送者的電腦（IndexedDB），別人打不開。
- [ ] 模型抽象層：`api/ai.js` 的 Ollama 網址寫死為 `https://ollama.com/api/chat`，要換成地端模型還不行。
- [ ] `package.json` 沒有 `test` 指令，也沒有 CI；目前靠 CLAUDE.md 規則在 commit 前手動執行。
- [ ] 「資料庫」已改名「檔案」，但 `js/library.js`、`js/library-data.js`、`mock_data/README.md`、`部署說明.md` 的說明文字還寫「資料庫頁」。
- [ ] 首頁改版後沒在用的程式：`API.getHome`（`js/api.js`、`real-db.js` 覆寫）、`ROLE_CONFIG[role].widgets`（`js/roles.js`），以及 `js/components.js` 裡 `renderKpis`、`renderBattlefields`、`renderHandoffBoard`、`renderAiReport`、`renderStack100`、`renderHBar`、`renderRangeChart`、`renderLineChart`、`renderMockBanner` 等沒有頁面呼叫；`js/roles.js`、`js/api.js` 的檔頭說明跟現況不符。要不要標停用請決定。
- [ ] `views-system.js` 檔頭還寫「M 團隊協作」，實際在 `js/collab.js`。
- [ ] `scripts/check_architecture.py` 只看 git 追蹤的檔案，新檔案要先 `git add` 才會被檢查到。
- [ ] `.gitignore` 有重複的 `.env` 規則（不影響功能）。
- [x] 根目錄的 `初始化指令_市場數據整合系統 (1).md` 是重複副本：2026-11-27 已刪除。
