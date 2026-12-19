# 計畫：精算用匯出（F149–F155）

> 來源：`docs/changes/README變更_20261219_精算用匯出.md`（業師 2026-12-19 意見，Chris 決定做「長表＋寬表＋說明書範例 IRR」）。12/24 17:00 交件；P0（F149–F153）做完再碰 P1（F154、F155）。

## 1. 編號

變更文件寫 F145–F151、R54；寫的時候 README 最大是 F144，但同一天資料擴充用掉 F145–F148，所以全部往後挪 4 號。原則：README 的原則到 R28（R53、R54 是規格定位規則的另一套編號），所以用 R29。

| 變更文件 | README | 內容 |
|---|---|---|
| F145 | F149 | 精算用長表（CSV、Excel） |
| F146 | F150 | 逐項寬表 |
| F147 | F151 | 說明書範例 IRR（含公式） |
| F148 | F152 | 比較表匯出視窗加「精算用」 |
| F149 | F153 | #products 直接匯出 |
| F150 | F154 | 觀測站解約金例表進長表（P1） |
| F151 | F155 | 小助手聽得懂「精算用」（P1） |
| R54 | R29 | 精算用匯出只放純數字 |

測試用 `tools/test_compare.mjs` 的 CP60–CP69（CP55–CP59 留給資料擴充）。

## 2. 資料從哪裡來

全部從比較表那一份 table（`CompareCore.build()`／`API.compareTable()`）來，不另寫取值：

- 一般格子：`cell.value`（原始值，沒有取位）、`cell.display`（原文）、`cell.source`（文件、頁碼、文號、日期、網址）。
- 逐年：`cell.cells[{ year, value }]`（解約費率、帳戶管理費）。
- 解約費率分型、依繳費次數：格子另外帶 `plans`（`[{ name, rates[10] }]`）、`pay`（`[[次數, 費率]]`），原本只有拼好的文字。
- 保險成本：格子另外帶 `ages`（`[[年齡, 男, 女]]`，compare-fields.json 的 `coi.ages`），長表與寬表出整張表，不是畫面選的那一個年齡。
- 說明書範例：`av_ratio` 格子的 `cells[{ scenario, year, paid, av, cv }]` 與 `detail` 的「範例條件」。

## 3. 程式

| 檔案 | 改什麼 |
|---|---|
| `core.js` | `R.buildXLSX()`：格子 `{ f: "=公式", v: 算好的值, fmt }` 寫成 Excel 公式（`{ formula, result }`），workbook 設 `calcProperties.fullCalcOnLoad`；`R.previewXLSX(filename, sheets, { limit })`：每張工作表只畫前 `limit` 列，標題旁的資訊圖示寫「預覽前 300 列，下載的檔案包含全部 {n} 列」 |
| `js/compare-core.js` | `coiCell` 帶 `ages`、`surrenderCell` 帶 `plans`／`pay`；新增純函式 `actuarialRows(table, opts)`、`actuarialSheets(table, opts)`（長表、寬表_解約費率、寬表_帳戶管理費、寬表_保險成本_男／女、IRR、IRR_現金流、欄位說明）、`actuarialCSV(table, opts)`、`illustrationIRR(cell)`（繳費方式判斷與 IRR 數值） |
| `js/api.js` | `actuarialExport(table, opts)` → sheets；`actuarialCSV(table, opts)` → 文字；`compareTable` 收 `min`（#products 勾 1 張也能建表） |
| `js/compare.js` | `openExport()` 底部多「匯出精算用 Excel」（主要）、「匯出長表 CSV」（文字按鈕）；`exportAs("actuarial"｜"csv", keys)`；投資標的表不出現 |
| `js/pages.js` | #products 標題列「匯出精算資料（n）」，勾 1 張以上可以按 → 建表（全部欄位）→ 精算用 Excel 預覽 |
| `js/i18n-en.js` | 新的介面文字、表頭 |
| `js/assistant.js`（P1） | 「匯出給精算」「匯出長表」「要 CSV」→ 精算用格式 |
| `scripts/export_cv_table.py`（P1） | `prospectus.db` 的 `insinfo_cv_table` → `data/insinfo-cv.json` |

## 4. IRR 繳費方式判斷（只看文件印的）

| 情況 | 數量（2026-12-19） | 怎麼判斷 | 公式 |
|---|---|---|---|
| 躉繳 | 225 | 每個年度的 `paid` 都一樣 | `=(解約金/累計已繳)^(1/保單年度)-1`，引用同列格子 |
| 每年繳 X，繳 n 年 | 2（P465、P467） | 解析「範例條件」；每個印出來的年度 `paid` = X × min(年度, n) | 「IRR_現金流」一列，`=IRR(範圍)` |
| 每年繳 X（沒寫年數） | 6（P577–P579、P584、P586、P587） | 每個印出來的年度 `paid` = X × 年度（整合時的判斷，見第 6 節） | 同上 |
| 每月繳 X，繳 n 年 | 2（P446、P447） | 每個印出來的年度 `paid` = X × 12 × min(年度, n) | 「IRR_現金流」以月為一格，`=(1+IRR(範圍))^12-1` |
| 其他（「第 1 年繳 X，5 年共 Y」） | 25 | — | 不算，說明寫「說明書未印出逐年繳費金額」 |

保費在年初（月初）繳，解約金是該保單年度年末的值。驗算：P400 0% 第 5 年 → (48570/50000)^(1/5) − 1 ≈ −0.579%。

## 5. 步驟（做完一項跑 `node tools/test_compare.mjs`，在 PROGRESS 打勾）

1. [x] `R.buildXLSX()` 公式格子＋`fullCalcOnLoad`（CP60）
2. [x] `actuarialRows()`：每種格子各一個案例（CP61）
3. [x] `actuarialSheets()`、`actuarialCSV()`：長表、寬表、欄位說明（CP62、CP63）
4. [x] IRR 判斷與公式（CP64：P400 驗算、每年繳、每月繳、無法判斷）
5. [x] 比較表視窗兩顆按鈕（F152，CP65）
6. [x] #products 按鈕（F153，CP66）
7. [x] （P1）F154 觀測站解約金例表（CP68）、F155 小助手（CP67）
8. [x] README、ARCHITECTURE（`docs/architecture/files-js.md`、`files-root.md`、`data.md`）、PROGRESS

## 6. 整合時的判斷

- 編號往後挪 4 號；原則用 R29（見第 1 節）。
- 「每年繳 X」沒寫繳費年數的 6 張：條件寫明每年繳同樣金額，而且每個印出來的年度累計已繳都等於 X × 年度，就照每年等額繳算到那個年度（沒有用到沒印出來的數字）；有一個年度不符就不算。列進 README 待決定，Chris 不同意就改成不算。
- 寬表只列有逐年數字的商品（條款未載明、依繳費次數的只在長表），「欄位說明」寫明。
- F154：「方案」多放保險期間（P677 有多種保險期間）；完全重複的列只留一列；同一條件印了兩種數字的 6 張與幣別待確認的 3 張先不出（R21）。例表只在 89 張商品有，其他商品沒有這兩種列。
