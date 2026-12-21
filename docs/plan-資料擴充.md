# 計畫：資料擴充（F145–F148）

使用者 2026-12-19：資料缺漏要補完整，整理成小助手查得到的資料，並跟網站連動；慢慢做，抓不到的要多試幾條路再放棄。保發中心商品資料庫（總帳）由另一個 session 做，這裡不碰；新的資料都用公司代碼與商品名稱當鍵，對方補進來的商品自然接得上。

## 共同原則

- 新資料放 `data/market/`（`vercel.json` 的 agent `includeFiles` 已含 `data/market/*.json`），每個值帶來源網址、文件、頁碼或分頁、資料日期（R21）。
- 網頁經 `js/api.js`、agent 經 `api/_agent/data.js`，計算放共用模組（像 `js/market-stats.js`），兩邊數字一樣。
- agent 拿到的金額先換好單位（億元、%），查證器（`api/_agent/verify.js`）要求數字逐字出現在工具結果。
- 抓網頁：同網域至少間隔 1 秒、遵守 robots.txt、原檔快取在不進 git 的 `cache/`；需要驗證碼的網站不硬抓，記下來。

## F145 市場業績統計（完成）

見 PROGRESS 2026-12-19。每月保發中心更新 FYPE 速報後重跑 `scripts/fetch_market_stats.py` 並 commit。

## F146 投資型連結標的的一手資料（完成）

見 PROGRESS 2026-12-19 第二段。來源改用保險公司投資標的平台（投信投顧公會與基金資訊觀測站沒有各保險公司帳戶的撥回與淨值）；平台資料更新時重跑 `scripts/fetch_managed_accounts.py`（約 1.5 小時）並 commit。以下是原本的步驟：

1. 盤點 `data/fund-links.json` 的全委帳戶（`type: "managed"`）：名稱、代操投信、幣別，數量與公司分布。
2. 找來源：投信投顧公會（SITCA）的全權委託投資帳戶資料、各保險公司的投資標的／淨值頁（法巴、國泰、富邦、凱基、台灣人壽…）、基金資訊觀測站；先確認哪個有撥回紀錄、淨值歷史、費用。
3. 寫 `scripts/fetch_managed_accounts.py` → `data/market/managed-accounts.json`：`{ 帳戶鍵: { name, insurer, manager, cur, fees, payouts[{ date, rate }], nav[{ date, nav }], source } }`，用 NFKC 名稱對到 `fund-links.json` 的標的鍵。
4. 網站：比較表全委帳戶的面板與跨商品標的比較加撥回率、波動；agent 工具 `managed_account`。

## F147 保險公司官網資訊公開

1. 宣告利率歷史：`REAL_DATA.rates` 只有 7 個月、只到現售；找各公司「宣告利率」公開頁（含停售商品）抓 24–36 個月 → `data/market/declared-rates.json`。
   - **完成（2026-12-19）**，見 PROGRESS。各公司的抓法（`scripts/fetch_declared_rates.py` `COMPANIES`）：國泰 JSON API（全部月份一次）、凱基逐商品 API、台灣人壽逐月 HTML 表格（每月 30 多頁）、南山逐月分頁、富邦逐月 API（投資型年金有印幣別）、新光逐商品（有開賣／停賣日）＋原台新商品每月 PDF、友邦 `api.CreditRate` 表單 POST、遠雄 `showInterestRateDate.html` 表單 POST、全球 `mediaAPI`（session_key 從官網 `js/config.js` 讀）、第一金逐商品 API、元大一次回全部歷史、法巴貨幣帳戶依幣別。
   - 抓不到的：合作金庫人壽 `/api/rate/declared-rate` 對程式回 Access Denied（規則：網站擋就停，不繞過）；安達只有貨幣帳戶的當月利率、保誠與安聯沒有利變商品，記在 `_meta.not_covered`。
   - 維護：每月初各公司公布新利率後重跑（約 2 小時；`--co` 只補一家），commit 兩個 json。
2. 分紅保單紅利實現率：各公司資訊公開的「分紅保險商品紅利實現率」表 → `data/market/dividend-realization.json`。
   - **完成（2026-12-20）**，見 PROGRESS。16 家逐家看過資訊公開與分紅專區：10 家有公布（`scripts/fetch_dividend_realization.py` `COMPANIES`）：富邦商品清單 `__NUXT_DATA__`＋各商品頁表格、國泰 5 份 PDF 的格子表、南山 `ParticipatingDividendProduct` API（要 `Content-Type: application/json`）＋逐年 PDF、台灣人壽一份 PDF 的三年總表、凱基 `GetProductQueryInfo`／`GetProductData` 表單 POST（頁面的驗證碼，逐商品×年期×年度）、新光一份 PDF（只有最新年）、安達分紅專區 4 份 PDF、保誠紅利宣告頁的 PDF（2025 起才有實現率表）、元大檔案清單 API＋各年 PDF 首頁總表（112 起才有實現率欄）、法巴各年度分紅宣告頁的表格。
   - 沒有的：友邦、遠雄、第一金、合庫、全球官網原文寫沒有分紅保單；安聯只有一張分紅商品（第四保單年度起才分紅），還沒有實現率揭露。記在 `_meta.not_covered`（原文原因＋短標籤）。
   - 抓不到的：新光舊年度的檔名 404、國泰檔名固定每年覆蓋，網際網路檔案館都沒有舊年度；凱基有兩張商品的查詢回 403，依規則不重試、不繞過。
   - 年度：各家寫法不同（保單分紅年度、紅利宣告年度、民國或西元），統一換成宣告後開始適用的西元年 `decl`，原文留在 `label`，逐家依據寫在 `source.year_rule`。
   - 維護：每年 5 月各公司宣告新年度後重跑（凱基逐商品查詢最久，全抓約 1.5 小時；`--co` 只補幾家），commit json。
3. DM／說明書門檻（高保費折減、最低保費、免體檢額度）：先從已有的 `data/prospectus/prospectus.db` 與 `data/web-pdf/` 用關鍵字找頁，再對原文寫進來。
   - **完成（2026-12-20）**，見 PROGRESS。免體檢：說明書「免體檢授權額度」表只有凱基變額壽險有（`fields_terms.mjs` `nonmedLimit()`），DM 只有房貸壽險印；其他公司的核保規則要登入業務平台才看得到，不寫推估值。投資型高保費折減：條款與說明書的三種表（`premiumTier()`）。非投資型：觀測站第 7 節附加費用率表的「無」不是有沒有折扣，逐張對 DM 投保規則寫進 `data/web-facts.json`（`override: true`）。
   - 維護：DM 換新版時頁碼會跑（兆豐同一網址換檔），重跑 `node tools/web_pdf.mjs` 後看「有螢光筆」格數有沒有掉；新商品照 `data/web-facts.json` 的寫法補級距（每級一列、第一列寫依據）。
4. 網站：商品頁與比較表的對應列；agent 工具查得到。

## F148 銀保通路架上清單

1. 逐家看中信、國泰世華、台北富邦、玉山、台新、星展、滙豐、渣打的保險商品頁（有的要 JS 才出現，用瀏覽器看網路請求找 API）。
2. 寫 `scripts/fetch_bank_shelf.py` → `data/market/bank-shelf.json`，格式跟 `REAL_DATA.shelf.banks[]` 一樣（`{ id, name, count, by_company, items[{ co, insurer, product, line, currency }] }`），網頁與 agent 讀的時候併進既有三家。
3. 網站：市場頁銀行通路、商品頁「哪些銀行在賣」。
4. **六家完成（2026-12-21）**，見 PROGRESS。實際做法：檔案改成 `data/market/bank-shelf.js`（`globalThis.BANK_SHELF`，跟 `first-approved.js` 一樣在 `js/data-fixes.js` 之前載入、agent 也 import），由 data-fixes 併進 `REAL_DATA.shelf` 並補商品的上架銀行；市場數據「銀行架上商品」卡（`js/bank-shelf.js`）；小助手 `bank_shelf`。中信對程式回 302，改讀瀏覽器存下來的同一份 JSON；台新只列精選、星展只列產險與電銷，標在 `scope`、`note`。國泰世華、台北富邦待做。
   - 維護：每月重跑 `python3 scripts/fetch_bank_shelf.py`（快取一天內不重抓；中信先用瀏覽器打開 `https://www.ctbcbank.com/content/twrbo/setting/insdata.inslist.json` 存到 `data/market/cache/bank-shelf/ctbc-inslist.json`），commit 產出的 js；新出現的對不到的商品不會自動新增。

## AI 可檢索

每份新資料都有 agent 工具或併進既有工具；文件型的（DM、紅利實現率說明）考慮加進 `tools/build_rag.mjs`。
