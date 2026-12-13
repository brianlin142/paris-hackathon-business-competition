# 計畫：比較表（F58–F67）

> 來源：`docs/changes/spec-比較表功能.md`（2026-12-09 Chris 的 10 項比較表功能規格草稿，2026-12-11 使用者要求照它實作）。規格本身寫「還不是 README 變更文件」、最後有 9 個待確認；使用者明確要求開始實作，所以待確認的地方先用**工程預設**（第 3 節），全部記進 PROGRESS「整合時的判斷」，之後可以改。
> 產品規格整合在 README 第 3 節 F58–F67、R20、第 11 節。

## 1. 進度

| 步驟 | 內容 | 狀態 |
|---|---|---|
| 0 | 文件：README、PROGRESS、本計畫；spec 搬到 `docs/changes/` | 完成（`2bac177`） |
| 1 | 共用核心 `js/compare-core.js`（格子物件、取位、來源、逐年費率、break-even、差異、▲▼、相似規則、投資標的）＋ `tools/test_compare.mjs`（CP01–CP10） | 完成（`7591517`） |
| 2 | `js/api.js` 加 `API.compareTable`、`API.fundsTable`、`API.similarProducts`、`API.compareCatalog`、`API.compareExport`（規則直接讀 `CompareCore.RULES`，沒做原本列的 `API.compareRules`）；比較頁改版（`js/compare.js`，路由仍是 `#compare`） | 完成（`7591517`） |
| 3 | 點格子的側邊面板（來源、條款原文、取位、資料日期、break-even 圖） | 完成（`7591517`） |
| 4 | 字體四段、投影模式、A3 列印、匯出 Excel／PDF | 完成（`7591517`） |
| 5 | 投資標的比較（模擬資料，`#compare?tab=funds`） | 完成（`7591517`） |
| 6 | （停用，由步驟 14 取代）「相似」規則與自訂分類（存瀏覽器、分享連結、團隊同步 `compare_cats`） | 完成（分類與分享連結 `7591517`；團隊同步 `compare_cats` 下一個 commit） |
| 7 | agent 工具 `compare_table`、`similar_products`、`ui_action`；skill `operate`；執行迴圈把動作放進 `final.actions` | 完成（`7591517`） |
| 8 | 小助手 `js/assistant.js`：⌘K／Ctrl+K、打字與語音、規則解析優先、解析不了才問 agent | 完成 |
| 9 | 無頭 Chrome 實測、文件收尾、commit 並 push | 完成 |
| 10 | 條款 PDF：真的逐年解約費率、條文頁碼、點格子跳到 PDF 那一頁（F68，`tools/extract_clauses.mjs`、`data/clauses/clauses.json`、CP12） | 完成（2026-12-12） |
| 11 | 條款原文在網站裡開 PDF、畫螢光底；側邊面板拿掉「怎麼來的」（F69，`api/pdf.js`、`clauses.json` 的 `surrender.hl`、CP13） | 完成（2026-12-12） |
| 12 | 「相似」補上 spec 46、47：通路同客群、投資標的的相似規則（`FUND_RULES`、`similarFunds()`、CP14） | 完成（2026-12-12） |
| 13 | 後收費用：條款附表的保單管理費、保單行政費（F70，`findAdmin()`、`clauses.json` 的 `admin`、`back_fee` 改逐年、新增 `back_fee_fixed`、CP15） | 完成（2026-12-12） |
| 14 | 其他條款欄位的原文段落與螢光底（F71，`tools/clause_quotes.mjs`、`data/clauses/quotes.json`、`API.compareQuotes`、CP16） | 完成（2026-12-12） |
| 15 | 更正爬蟲抽錯的提解／撥回與前收費用率（F73，`js/data-fixes.js`、CP18） | 完成（2026-12-12） |
| 16 | 相似商品工作台（F72，取代步驟 6、12；計畫見 [plan-相似商品工作台.md](plan-相似商品工作台.md)） | 完成（2026-12-12） |
| 17 | 台灣人壽、富邦的 PDF 放到網站檔案空間（F74，`tools/host_pdfs.mjs`、`data/pdf-hosted.json`、CP19） | 完成（2026-12-13 上傳 59 份） |
| 18 | 列照險種出現、只填文件印的值（F76，`docs/changes/spec-比較表功能_20261212完整版.md`；`tools/extract_fields.mjs`、`data/compare-fields.json`、`data/compare-quotes.json`、CP20、CP21）。第 2 節的模擬、佣金率、break-even 寫法已停用 | 完成 |
| 19 | PDF 開得快：分段抓、先畫要看的那一頁、先讀（F78，`api/pdf.js` 的 `part`、`js/compare.js` 的 `loadPdf()`、CP23） | 完成（2026-12-12） |
| 20 | 非投資型的值：觀測站條款 PDF＋法定揭露（F79，`tools/fields_trad.mjs`、CP25） | 完成（2026-12-13） |

## 2. 做法

### 2.1 一個共用函式（spec「實作決策」）

`js/compare-core.js` 不用打包工具：瀏覽器用 `<script>` 載入（`window.CompareCore`），Node 用 `import "../../js/compare-core.js"` 後讀 `globalThis.CompareCore`（檔案沒有 import／export，`type: module` 下照樣執行）。輸入是 `real-data.js` 的原始商品（`REAL_DATA.products`），網頁（經 `js/api.js`）、agent 工具、匯出都呼叫 `CompareCore.build(products, ids, opts)`，三邊數字一樣。

輸出：

```
{ kind, products:[{id,name,company,company_name,is_self,cur_class,src,as_of,is_mock}],
  groups:[{id,label,rows:[{key,label,unit,better,yearly?,cells:{[id]:格子},differs,best:[ids],worst:[ids],vs_base:{[id]:"better"|"worse"|"same"}}]}],
  differing_fields, base_id, similarity_rule, rounding_rules, source_kinds, as_of, years, formulas }
格子 = { value（原始值）, display, unit, rounding:{method,digits}, source:{kind,label,url,page,as_of}, missing, note? }
```

- `missing:true` 的格子 `display` 一律「條款未載明」，`value` 是 `null`（不是 0）。
- 推導出來的值（收取年限、break-even）來源類別取輸入裡最弱的（模擬 > 假設 > 條款）。
- `differs`：比原始值，缺資料的不算；`best`／`worst`：依欄位的 `better`（low／high；沒有方向的欄位不標）；`vs_base`：跟基準欄（預設第一張法巴商品）比。

### 2.2 資料從哪來（這台電腦沒有爬蟲資料庫與知識庫）

| 欄位 | 來源 | 類別 |
|---|---|---|
| 前收費用率 | `premCharge`（條款規則抽取） | 公司條款 |
| 後收費用率（每月）、後收定額（每月） | 2026-12-12 起用條款附表（`clauses.json` 的 `admin`，F70）；分級的列最高一級；條件太複雜的顯示「見條款」。之前讀 `fees.admin`，376 張全部是「—」 | 公司條款；缺 →「條款未載明」 |
| 解約費率第 1 年 | `surrMax`（條款載明的最高費率） | 公司條款 |
| 解約費率第 2–10 年、收取年限、第 N 年起免收 | 2026-12-12 起用條款附表（`data/clauses/clauses.json`，F68）；沒有附表或解析不確定的才以第 1 年為起點、用商品編號當種子模擬（3–8 年遞減） | 公司條款／模擬 |
| 佣金率逐年 | 依繳費方式（躉繳／彈性繳、分期繳）的業界假設表 | 假設 |
| break-even 年度 | 程式算（公式見 2.3） | 跟著輸入：模擬 |
| 宣告利率 | `declared`（官網宣告利率） | 公司條款（官網公告） |
| 投資標的（基金、ETF、代操、貨幣帳戶） | 核心內建的 16 筆模擬資料，名稱不用真實品牌 | 模擬 |

條款寫「無」解約費用的（`fees.surrender === "無"`）逐年全 0、收取年限 0，類別是公司條款。

### 2.3 break-even（工程預設，待精算定義；2026-12-12 停用，F76）

spec 待確認 5 的候選公式：**第一個「累積解約費率 ≥ 累積佣金率」的保單年度**；10 年內都沒有就顯示「10 年內未達」。公式文字放在 `CompareCore.FORMULAS.break_even`，點格子時顯示。

### 2.4 取位（工程預設，待 Chris 與精算確認）

`CompareCore.ROUNDING`：費率台幣四捨五入到小數第 2 位、外幣第 4 位；金額台幣到元、外幣到分；年度到整數。幣別類：`cur === "TWD"` 是台幣，其他（含多幣別）是外幣。

### 2.5 介面原則

- 不加小字、副標題、說明文字（使用者 2026-12-11 要求）；來源、取位、公式都放在點格子的側邊面板與匯出檔。
- 模擬／假設的格子：斜體＋「模擬」「假設」標籤（R20），這是標籤不是說明。
- 法巴欄固定在最左（欄位名稱之後），表頭與這兩欄捲動時固定。

### 2.6 小助手

規則解析（`js/assistant.js` 的 `parse()`）處理常見指令：開比較表（公司、險種、幣別）、加入／移除公司、只看差異、字體、投影、匯出、打開相似商品工作台、問資料庫沒有的事（同業銷量）。解析不了才呼叫 agent（skill `operate`）；沒連 AI 時回覆「這句我還不會」並列出能說的話。agent 的動作工具只回傳動作描述，前端照做，只改網址參數與設定，不改資料（R14）。

## 3. 工程預設（spec 待確認的 9 題）

| # | 題目 | 工程預設 |
|---|---|---|
| 1 | 上限 8 或 10 張 | 上限 10（`CompareCore.MAX`），版面以 8 張為一屏設計 |
| 2 | ~~各職位的「相似」規則~~ | 2026-12-12 起由使用者在工作台自己定義（F72） |
| 3 | 投資標的資料來源 | 模擬（標示），之後換投信投顧公會資料 |
| 4 | 規格定位留不留 | 保留，移到比較頁的「商品開發」分頁 |
| 5 | break-even 公式 | 2.3 |
| 6 | 取位位數 | 2.4 |
| 7 | 「退佣」指什麼 | 兩個都做：保險商品是佣金率，投資標的是基金公司給保險公司的退佣 |
| 8 | 快捷鍵 | ⌘K（Mac）／Ctrl+K |
| 9 | demo 主打 | 不在程式決定；建議主打「會議上馬上比＋每個數字說得出來源」 |

（2026-12-12：這張表之前被誤改成每列都寫「完成（commit）」，照 `2bac177` 的原文改回來。）

## 4. 測試

`tools/test_compare.mjs`（新編號 CP01–CP10，不需要網路）：

| ID | 測什麼 |
|---|---|
| CP01 | 取位：同一個值在台幣與外幣商品下 `display` 不同，`value` 不變 |
| CP02 | 解約費用：逐年陣列 → 收取年限、第 N 年起免收 |
| CP03 | break-even：給定逐年佣金率與解約費率，年度正確；10 年內未達 |
| CP04 | 缺資料標 `missing`、`value` 是 null、顯示「條款未載明」 |
| CP05 | 每一格都有來源類別；模擬的一定標 `mock` |
| CP06 | 找同類：條件都符合、法巴排第一；依職位的規則已拿掉 |
| CP07 | 2–10 張都能產生；1 張、11 張、不存在的編號回清楚的錯誤 |
| CP08 | 差異欄位、▲▼、跟基準欄比 |
| CP09 | 投資標的比較：欄位、來源都是模擬、退佣 |
| CP10 | agent 工具 `compare_table`、`similar_products`、`ui_action` 與 skill `operate` 通過驗證；執行迴圈把動作放進 `final.actions` |
| CP15 | 後收費用：各公司寫法的解析、分級、定額、「無」／沒列／讀不出來分開；核心取位、來源、匯出；真資料 |
| CP11–CP14 | 小助手規則解析；條款附表與頁碼；PDF 螢光底與轉送；投資標的找同類 |
| CP16 | 其他條款欄位的原文：三種條文寫法、對不上值就不給、`quotes.json` 的頁碼、螢光底、PDF 清單、前收費率與幣別 |
| CP17 | 相似商品工作台：勾選、條款搜尋與閱讀、原文與數字查證、AI 讀條款那一組、整條 agent 路 |
| CP18 | 爬蟲資料的更正：只動名單上的、爬蟲修好就不再改、網頁與 agent 一樣 |
| CP19 | 檔案空間的 PDF：要放哪些、上傳、不是 PDF 不傳、`/api/pdf` 先讀檔案空間 |

畫面（熱度格、投影、點格子、快捷鍵）用本機無頭 Chrome 實測。

### F76 的測試

- CP20 分層：每個險種出現哪些列、不出現哪些列；混險種；不適用與缺資料分開；險種細類每張一樣時不出列；保費結構只看文件。
- CP21 真資料：每個值有文件、頁碼、原文；兩份文件矛盾不填；帳戶價值比固定 0% 情境；保險成本換算；沒有模擬與假設；英文介面翻得完整。
- CP25 非投資型（F79）：93 張有值、7 張沒有；「未提供」只用在給付與選擇權；條款與觀測站的連結；成本分析表讀 35 歲男；看不懂就不填。
- CP23 PDF 分段：接起來跟原檔一樣、檔案換過、參數不對、防護頁不快取、抓不到的公司直接回、兩邊分段大小一樣。

## 5. 限制

- 2026-12-12（F76）起保險商品比較表沒有模擬與假設，下面提到模擬的句子是之前的做法。
- 逐年解約費率：2026-12-12 起從條款 PDF 附表抽真值（F68，235 個商品）；富邦（網址不是 PDF）、沒有條款網址的 108 個商品、解析不確定的表照舊模擬。佣金率沒有公開來源，是假設。
- 後收費用（F70）：沒有條款 PDF 的商品是「條款未載明」；身故保證費用、保險成本依年齡與性別收，沒有放進比較表；台灣人壽 P653、P654 繳滿兩次年繳保費可免第 4 年管理費，表上列的是沒有減免的費率。
- 條款原文段落：2026-12-12 起（F68–F71）正式網站也看得到（解約、後收費用在 `clauses.json`，其他欄位在 `quotes.json`）；兩份都沒有的格子，本機版才會再找知識庫。
- PDF 用瀏覽器列印（A3 橫式），由使用者存成 PDF。
