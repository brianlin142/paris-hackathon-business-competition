# PROGRESS

> **發生了**什麼。產品規格看 [README.md](README.md)，程式結構看 [ARCHITECTURE.md](ARCHITECTURE.md)。

## 現在

- **現在在做什麼**：2026-12-12 完成比較表依險種動態出列與只填文件值（F76），並完成台灣 17 家壽險公司小數位數與取位規則實地查核與全站套用（`js/decimal-rules.js`、`#compare` 雙模式切換與 17 家規則對照表、商品／市場／首頁／AI 助理／製圖助手一致化）。之前：2026-12-11 依 Chris 的比較表規格（`docs/changes/spec-比較表功能.md`）改版比較表、加小助手（F58–F67）**已完成**，計畫與步驟在 `docs/plan-比較表.md`；9 個待確認用工程預設，等 Chris 與精算確認（README 第 8 節）。之前的 ballast-server 部署（F52–F57）本機部分已完成，伺服器上部署待 Brian。
- **已經完成的大項**：聊天與檔案存伺服器（F28–F32）；正式網站改回 Brian 的 Vercel（F33–F35，2026-11-28 切換完成，聊天同步正常）；秘密設定檔、模型出口、知識庫、agent、Agent 模式介面、三個 skill（F36–F48、F51；知識庫 2026-11-28 用真資料建好）。
- **下一步**：
  1. 上伺服器部署並驗收（`部署說明.md`「ballast-server」）；Brian 填伺服器的 `.env`。
  2. **AI 額度要決定**（README 待決定）：免費層撐不住 agent（Gemini 免費額度用完、Groq 每分鐘 8,000 token、Ollama 沒額度）。決定後再做知識卡（約 150 份，每份一次 AI）與 F47、F48 的 demo 題。
  3. 本機裝 Ollama＋`bge-m3`（知識庫向量檢索）；伺服器要不要也跑見 README 待決定。
  4. 還沒做：F49（製圖、Excel、任務交辦 skill）、F50 評測；README 的【待確認】（demo 主線等）。
  5. 2026-12-05 複賽工作坊（至少半數組員出席）；2026-12-07 – 12-24 複賽收件。

## 紀錄（新的在上）

### 2026-12-13 台灣人壽、富邦的 PDF 上傳到網站檔案空間（F74 完成）
- 使用者拿到 Brian 給的 Blob 金鑰，要求上傳並部署。`tools/host_pdfs.mjs` 從使用者的電腦上傳 59 份（43.1 MB，台灣人壽條款 41、富邦說明書 18），再用 `--base` 逐份下載比對，內容都跟本機一樣。`data/pdf-hosted.json` 由空的變成 59 筆。程式沒有改。
- 金鑰只在執行那一次用環境變數帶入，沒有寫進 `.env` 或 repo。它曾經貼在對話裡，建議 Brian 換一把（換了不影響已經上傳的 PDF，網址是公開的）。

### 2026-12-13 非投資型商品的比較表填上值（F79）
- 使用者：「資料應該齊了，把空缺的都補一下」。分紅、利變壽險、利變年金、房貸壽險 100 張，原本專屬欄位幾乎全是「條款未載明」。
- 做法：新增 `tools/fields_trad.mjs`，讀觀測站的條款 PDF（`data/clauses/insinfo/`）與本機 `prospectus.db` 的法定揭露（例表、預定附加費用率、成本分析、紅利公式），接進 `tools/extract_fields.mjs`。93 張填了 1,770 格；分紅、利變壽險、房貸三種一起比時，「條款未載明」從 2,284 格剩 629 格。投資型 266 張的值一個都沒變。
- 剩下沒值的：投保年齡、最低保額、年繳保費、身故總額、分紅實現率、免體檢上限這些文件沒印（在 DM、要保書規則或費率表）；P688、P690、P696、P706、P707、P747、P769 觀測站查不到；P689、P698 條款 PDF 抽不出字，只填觀測站有的。
- 整合時的判斷：
  - 規格的「（解約金＋已領）÷ 已繳保費」「解約總額 ÷ 已繳保費」「第 6 年末保價金 ÷ 保費」改成「第 10 年解約金比值（計息）」。拿得到的是法定成本分析表，解約金與保費兩邊都加計 1.75% 利息，照舊名寫會讓人以為是單純相除。key 不變；年期不同不能直接比，所以不標最有利。
  - 保本年由同一張表換回不計利息的金額，表只印第 1–5、10、15、20 年，所以寫範圍（例「第 6–10 年」），判斷不出來的寫「第 N 年仍未回本」；分紅的含可能紅利，不是保證。
  - 完整條款裡沒有這一項給付或選擇權寫「未提供」；費用、限制、利率沒提到的照舊「條款未載明」。
  - 台幣商品的「外幣收付」改成「不適用」；名稱沒寫「還本」但條款有生存金的，也出還本起始、還本比率。
- 抽查：隨機 30 格對原文都一致；無頭 Chrome 看過分紅、利變、房貸各一張表，條款連結停在對的頁、有螢光底。
- 測試：`tools/test_compare.mjs` 加 CP25，CP21 改成也檢查觀測站的出處。

### 2026-12-13 大份說明書第一次開更快（F78）
- F78 上線後在正式網站量（無頭 Chrome，沒有先讀）：條款 0.6–2 秒，國泰 P533 與凱基 P633 的大檔 2–3 秒；但法巴的大份說明書第一次開 8–22 秒（有快取後 0.7–1.7 秒）。原因是分成十幾段抓，每次總有幾段卡 5–7 秒，其他段約 1 秒。
- 做法：每段由 512KB 改成 1.5MB（次數減半）；`api/pdf.js` 的 `hedged()` 在 1.2 秒沒回應時再問一次，先成功的先用。網址多帶 `kb`，已經開著的舊網頁不會拿到切法不同的段落（會顯示「開原檔」，重新整理就好）。
- 驗證（本機、直接向保險公司抓、沒有快取）：法巴 P423、P424、P412、P420 為 2.8–5.1 秒；國泰 P533 約 11 秒（這次國泰網站本身慢）。第 100 頁的畫面看過，內容正確。正式網站要推上去後再量。

### 2026-12-12 小助手開的比較表跟直接打開的一樣（F66、F59）
- 使用者回報：用小助手拉出來的表，長得跟一般打開的不一樣。畫表格的程式是同一支，差別有三個，都改了：
  - 對話框蓋住表格右下角 → 打開比較表後自動收起，結果改在底下的提示說，按「繼續問」回到對話。其他指令（只看差異、加入公司…）對話框照舊開著。
  - 小助手挑商品只看險種，外幣跟台幣、年金跟萬能壽險混在一張表 → 改成跟直接打開比較表同一套（同細類、同幣別類）。「把我們的投資型跟國泰、富邦同類的拉出來比」從 43 列 122 格未載明變成 31 列 38 格。
  - 資料少的險種整列都是「條款未載明」→ 每張都沒有值的列收進最下面的「條款未載明的 N 個欄位」，點了展開；所有比較表都一樣。美元利變從 26 列變 5 列。匯出不變。
- 美元利變 55 張目前只有官網公告的 4–6 個值，條款 PDF 已經有了（F77），但各欄位的值還沒從裡面抽出來，所以表還是短的。
- 測試：`tools/test_compare.mjs` CP11 加 4 項。

### 2026-12-12 PDF 開很久、打不開（F78）
- 使用者回報：點「條款原文」不是打不開就是一直「載入中」。在正式網站量到四個原因：
  1. 每次部署後快取清空，第一個點的人要等伺服器（美東）向台灣的保險公司抓完整份，3–8 秒。
  2. 說明書 222 份裡 113 份超過 4.4MB（Vercel 回應上限），一定打不開。
  3. 台灣人壽、富邦（F74 還沒上傳）要空等 10 秒才失敗。
  4. 檢視器要把每一頁都讀過一次才畫出第一頁。
- 做法：`api/pdf.js` 加 `part` 分段、改在香港機房、抓不到的公司直接回 `blocked`；`js/compare.js` 先畫要看的那一頁、表格畫好與開面板時先讀、最多等 30 秒。
- 驗證（無頭 Chrome，PDF 直接向保險公司抓、沒有快取）：點開格子 1 秒後再點連結，條款 0.03 秒、P633 說明書（9.3MB、841 頁）0.5 秒；完全沒先讀時條款約 1 秒，最大的 P511（18MB）9–11 秒。測試加 CP23。
- 台灣人壽、富邦在正式網站先改成點了直接開原檔（沒有螢光底）；要在網站裡看，仍然等 Brian 上傳（F74）。

### 2026-12-12 條款原文直接開 PDF；觀測站資料進資料庫（F77）
- 使用者覺得觀測站商品頁太難用，要點一下就開 PDF（同意把條款 PDF 放進 repo，會永久留在 git 歷史）。沒有官網條款的 93 張：觀測站條款 PDF 放 `data/clauses/insinfo/`（42.8 MB，逐份核對前三頁有商品名稱），索引 `data/clauses/insinfo.json`。
- 更正：上一則說台灣人壽官網條款「打不開」不對。41 份實測都能在瀏覽器直接開；打不開的只有「點格子跳到那一頁」（伺服器去抓會逾時，F74）。所以 41 張改回官網 PDF。
- `scripts/fetch_insinfo.py` 抓完 376 張：對到 360、查不到同名 15（P583 有官網條款）、P769 不是同一張（條款全文沒有「美元」）。七個分頁、例表 26,903 列（84 張）、預定附加費用率 360 張、附件 402 份 103.5 MB，存在本機 `prospectus.db`。覆蓋率見 `data/prospectus/README.md`。
- 沒下載的附件：公司通用文件 2,278 個、已有官網條款的 248 個（沒有核對是不是同一版）；`--all-files` 會補。
- 驗證：例表與附加費用率 360 張用另一套解析器跟網頁比對，零差異；另外抽 5 張跟即時網頁比對。過程中修掉內文的「<」被當成標籤而截斷的問題。
- 整合時的判斷：觀測站的 `robots.txt` 回「存取拒絕」頁、讀不到規則；資料採政府資料開放授權條款第 1 版（要註明出處），但頁尾另寫「不得作為商業使用」。正式商用前要確認。

### 2026-12-12 比較表「一鍵清空」後回商品資料庫
- 使用者要求：在比較表按「一鍵清空」，改成回到商品資料庫重新勾選（原本停在比較表的空白畫面）。「復原」照樣回到原本那張表。
- 空白畫面（`#compare?new=1`）保留給舊連結，畫面上沒有按鈕會到。
- 無頭 Chrome 實測：清空、復原、重新勾選後並排比較、上一頁，都正常。

### 2026-12-12 原文段落的方框改成連結（F69、F71、F72）
- 使用者覺得原文方框難看。格子側邊面板、工作台的 AI 理由、本機知識庫段落三處都改成一個「條款原文」或「說明書原文」底線連結，點了照舊開 PDF 到那一頁、畫螢光底。
- 本機知識庫找到的段落，只有同一張商品的才放連結（以前會列出別張商品的段落）。
- 驗證：無頭 Chrome 把 `#compare?ids=P400,P528,P596,P579` 的 172 格全部點過，106 格有連結、沒有方框；兩種文件、工作台、「AI 讀條款」、知識庫（AI 與知識庫用假回應）的連結都開到正確頁碼。

### 2026-12-12 比較表與商品資料庫加「一鍵清空」
- 使用者要求：重開一張比較表時要一張一張刪，很麻煩。商品資料庫的「並排比較」旁邊（有勾選才出現）與比較表商品區右上角都加「一鍵清空」；兩邊一起清。
- 清空後是空白畫面：中間一個搜尋框，挑滿 2 張就出表（`#compare?new=1`；原本不滿 2 張會自動帶 8 張同類商品，直接開 `#compare` 照舊）。
- 不跳確認視窗，底下的提示有「復原」（`R.toast` 多一個可選的按鈕）。
- 無頭 Chrome 實測：勾選、清空、復原、重挑、移除、切到商品開發再切回、直接開 `#compare`，都沒有錯誤；淺色、深色、手機寬度看過畫面。

### 2026-12-12 比較表的條款原文連到觀測站（F77）
- 使用者回報很多商品連不到條款原文。原因：欄頭連結只看 `real-data.js` 的 `src`，376 張有 108 張沒有（傳統型 100、法巴投資型 8）；台灣人壽 41 張有網址但正式網站打不開。
- 新增 `scripts/fetch_insinfo.py`（觀測站抓取，資料庫部分還在跑）與 `data/prospectus/insinfo-links.json`（360 張的觀測站商品頁）。`js/compare-core.js` 的 `products[].docs` 加 `registry`，`js/compare.js` 優先用它。
- 108 張補上 93 張，剩 15 張「尚未收錄」：法巴 P436、P437、P446、P447、P514–P517，富邦 P688、P690、P696、P706、P707，安達 P747（都查不到同名），全球 P769（觀測站那張是新台幣版）。
- 測試：`tools/test_compare.mjs` 加 CP22。

### 2026-12-12 台灣 17 家壽險公司小數位數規則研究與全站套用
- **背景與法規／同業查核**：原本 `js/compare-core.js` 的工程預設把外幣商品的所有費率一律補到 4 位小數（例如 `7.5%` → `7.5000%`、`4.35%` → `4.3500%`），且各頁面顯示小數位不一致。實地查核金管會／壽險公會／投信投顧公會規範（`law.lia-roc.org.tw` FL026720／FL040352／FL075254、SITCA 揭露標準）與全站 17 家壽險公司官網、條款與 DM（`life.cardif.com.tw`、`firstlife.com.tw`、`pcalife.com.tw`、`cathaylife.com.tw`、`kgilife.com.tw`、`life.chubb.com`、`178.taiwanlife.com`、`nanshanlife.com.tw`、`transglobe.com.tw`、`fglife.com.tw`、`aia.com.tw`、`my.tcb-life.com.tw`、`ec.yuantalife.com.tw` 等）：
  - 台灣法規並未規定「台幣費率 2 位、外幣費率 4 位」；實務上費率／利率精度取決於**指標類型 × 公司揭露慣例**，幣別主要影響**金額**（台幣四捨五入至整數元、外幣多至小數第 2 位分或依各公司 DM 慣例）。
  - 台灣業界標準：宣告／預定利率固定 2 位補零（台幣與外幣相同）；前收／解約／佣金費率最多 2 位去尾零；後收／月管理與保管費最多 4 位去尾零（保留 `0.1458%`、`0.0125%`、`0.08%`、`0.042%`）；投資標的費率與報酬率依 SITCA 固定 2 位補零；公司財務／繼續率 KPI 固定 2 位。
  - 驗證到的公司差異：法巴人壽（非零解約費率 1 位補零如 `7.0%`、零值為 `0%`、月帳戶管理費非零 4 位如 `0.1458%`）、第一金人壽（宣告利率台幣／外幣皆固定 4 位如 `2.1650%`、`4.3500%`）、保誠人壽（利變宣告 2 位、分紅儲存生息 4 位、美元 DM 試算整數而實際給付 2 位）、新光人壽（美元 DM 金額固定 2 位補 `.00`）、國泰人壽（帳戶／保單行政費非零至少 1 位並保留月費至 4 位如 `1.0%`、`0.08%`、`0.042%`，預定附加費用率固定 1 位、類全委撥回單位數小數第 5 位無條件捨去）、安達／富邦（月定額撥回 4 位四捨五入；安達保管費至 4 位）等。
- **共用規則引擎與核心整合**：
  - 新增 `js/decimal-rules.js`（瀏覽器 `window.DecimalRules`／Node `globalThis.DecimalRules`），內建 10 種指標預設（`METRIC_DEFAULTS`）、全站 17 家公司完整設定檔（`COMPANY_PROFILES`，含中英文摘要、出處與補充備註）、十進位安全取位（`roundNum`）與雙模式：`company`（預設，依各公司標示規則）及 `unified`（統一台灣業界比較基準）。
  - `js/compare-core.js`、`js/api.js`、`agent/tools/compare.js`、`agent/tools/data.js` 整合 `DecimalRules`（與 F76 分層／文件取數及 F68–F74 並存），支援 `roundingMode`（agent `compare_table` 支援 `rounding_mode`），每格保留原始未取位 `value` 並附 `c.rule`、`T.rounding_mode`、`T.rounding_rules`、`T.company_rules`。
- **全站畫面套用與介面**：
  - 比較表（`js/compare.js`、`index.html`、`js/i18n-en.js`）：維持主表乾淨不加常駐說明列；在「取位與來源」面板加入雙模式切換（存 localStorage `radar-compare-rounding-v1`）、當表公司規則對照表及可展開的全站 17 家公司標示規則；點格子側邊面板與 A3 列印頁尾顯示取位依據標籤（公司慣例／台灣業界標準／統一比較基準）與官方出處，補齊英文翻譯。
  - 全站一致化：套用到 `js/components.js`（`UI.SPEC_METRIC`、`UI.specValue`、`UI.renderDiffTable`）、`js/pages.js`（商品詳細頁附規則 tooltip 與一行公司規則 `.note`、商品開發工具改用統一取位與 `step="0.01"`）、`views-product.js`、`views-market.js`（宣告利率、費用中位數、公司 KPI、匯出四分位數消除浮點插值尾數）、`js/home.js`、`views-ai.js`、`js/chartlab.js`（保留整數計數與 3 位小數 `macro_cbc`）。
- **測試與文件**：新增 `tools/test_decimal_rules.mjs`（DR01–DR25 共 25 項），更新 `tools/test_compare.mjs`（219 項），並更新 `ARCHITECTURE.md` 與 `docs/architecture/*.md`（`scripts/check_architecture.py` 通過）。

### 2026-12-12 比較表的列照險種出現，只填文件印的值（F76）
- 依 `docs/changes/spec-比較表功能_20261212完整版.md` 改：分層（共通、投資型、利變壽險、分紅、利變年金、房貸壽險、醫療／健康、資金效率與風險）、投資型的 `applies_to`（va／life／all）、保費結構 `premium_structure`、b–g 節的新列與格式、j 節的測試（README F76、R21）。
- 新增 `tools/extract_fields.mjs`（規則在 `tools/fields_fees.mjs`、`tools/fields_terms.mjs`）→ `data/compare-fields.json`（值）、`data/compare-quotes.json`（原文段落與螢光底）。266 張、5,862 個值，每個都有文件與頁碼；條款與說明書都抓，兩邊不一樣就不填（23 格）。spec b–d 節點名的 22 張逐格對過，不一樣的只有 P561、P590（見下）與待人工核對的 P625 借款成數。
- 拿掉：佣金率、break-even、模擬的解約費率、投資標的分頁與小助手入口（程式保留）。
- 驗證：`tools/test_compare.mjs` 213 項（改寫 CP02、CP03、CP05、CP12、CP15，新增 CP20、CP21）；帳戶管理費逐年值跟 `clauses.json` 另一支解析程式讀到的一樣；無頭 Chrome 看過變額年金、變額萬能、混險種、分紅、10 張並排、英文介面、點格子開 PDF。
- 整合時的判斷：
  - spec c 節寫 P561 最低比率「繳費時檢查」，條款原文是變更保額時；P590 範例停效年齡 spec 只寫 83，說明書甲型 76、乙型 83：都以文件為準。
  - 逐年的列收合時原本寫「第 1 年 → 第 10 年」（`9a70f96`），spec c 節改成「第 1 年 X%，收 N 年」，照 spec。
  - 費用一覽表沒有「保費費用」這一項、全文也沒提到 → 寫「無」；帳戶管理費或保單維護費只列其中一種時，另一種寫「條款未載明」。
  - `real-data.js` 的加值給付、部分提領、撥回，只有「有」才採用；「沒有」不算文件寫明，顯示「條款未載明」。
  - 這次沒做：銷售通路類型、標準化總費用、IRR（spec 有列、j 節沒列，也沒有資料）；試算工作台、自然語言建表、基準差額、滑過提示框、標的視窗。

### 2026-12-12 小整理：`npm test`、過期的檔頭說明
- `package.json` 加 `npm test`，一個指令跑完 commit 前的全部檢查；新增測試時要同時改這裡和 CLAUDE.md 規則 6。
- 「資料庫」頁早已改名「檔案」，`js/library.js`、`js/library-data.js`、`mock_data/` 的說明跟著改；`js/roles.js`、`views-intel.js` 過期的註解改成現況。只改註解，網頁行為不變。
- `.gitignore` 合併重複的 `.env`、`.vercel` 規則，加 `.DS_Store`。

### 2026-12-12 AI 多接一家 NVIDIA（F75）
- 原因：Gemini 免費方案每天只有 20 次主力模型，Groq 一分鐘 8,000 token 裝不下條款。使用者給了 NVIDIA 金鑰，要求試小模型。
- 用工作台的真題比較 5 個模型：`thinkingmachines/inkling-2-mini` 一題 21–52 秒、挑 3–8 張、引用幾乎都查證通過，採用；nemotron 120B、glm-5.3-flash、minimax-m3.1-flash 常想超過 60 秒；nemotron bolt 會編原文。
- `api/_ai/providers.js` 加 `nvidia`（Gemini 後、Groq 前）、`reasoning_effort: low`；換到別家時拿掉 Gemini 的簽章。工作台順序：主要模型 → 短任務備援 → Groq 最後；一次呼叫最多 60 秒（`totalMs`），卡住就換。
- skill：問「最高、最低」時先看完全部候選的數字（修前會漏掉借款上限 60% 的商品）。「條款沒寫」多查列名的關鍵詞（修前 P412 的自動撥回被誤標成沒寫）。
- **待辦（Brian）**：在 Vercel 專案 → Settings → Environment Variables 加 `NVIDIA_API_KEY`，再重新部署；如果有設 `AI_PROVIDERS`，要加上 `nvidia`。加之前正式網站照舊用 Gemini → Groq。

### 2026-12-12 比較表拿掉紅綠小三角形
- 使用者回饋：格子前面的 ▲▼ 意義不明，刪掉。左上角切換「跟法巴比／最有利／最不利」的按鈕只管三角形，一起刪（`js/compare.js`、`index.html`、`js/i18n-en.js`）。`js/compare-core.js` 的 `best`、`worst`、`vs_base` 保留，agent 還在用。

### 2026-12-12 比較表欄頭的選單滑鼠移開就收起來
- 使用者回饋：「開啟條款原文」「尋找相似商品」跳出來後，滑鼠移開不會消失。原因是點過之後焦點留在欄頭，`:focus-within` 讓它一直開著。`index.html` 改用 `:has(:focus-visible)`：滑鼠點過留下的焦點不算，鍵盤 Tab 照樣打得開。無頭 Chrome 實測修正前後。

### 2026-12-12 比較表逐年的列收合時改寫數字
- 使用者回饋：後收費用率、解約費率、佣金率收合時的 10 個灰色小格沒人看得懂，費用是 0 就直接寫數字。`js/compare.js` 的 `heat` 換成 `span`：每年都一樣（含都是 0）只寫一個數字，不一樣寫「第 1 年 → 第 10 年」的費率；`index.html` 刪掉 `.cx-heat` 樣式。展開後的逐年格子不變。
- 整合時的判斷：`docs/changes/spec-比較表功能.md` 本機有一版補寫「依職位的相似規則」，但 F72 已經拿掉那套規則，以程式為準，沒有合進去。

### 2026-12-12 抓不到的保險公司 PDF 放到網站檔案空間（F74，等 Brian 上傳）
- F71、F73 上線後在正式網站抽查：法巴、國泰、凱基的 PDF 正常；**台灣人壽 41 張**從 Vercel 連過去逾時（F69 的解約費用跳轉上線後就這樣，當時沒發現），**富邦 18 張**官網回「異常行為阻擋」。兩家的原文段落看得到，跳轉會顯示「這份 PDF 沒辦法在這裡打開」。不去繞過富邦的防護。
- 使用者選擇放到網站的檔案空間（Vercel Blob），不放 GitHub（repo 公開，放了會留在歷史紀錄裡）。
- 完成：`tools/host_pdfs.mjs`（`--list` 只列、預設上傳、`--remove` 全刪）、`data/pdf-hosted.json`（現在是空的）、`api/pdf.js` 先讀檔案空間、CP19（5 項，合併 F72 後共 192 項全過）。
- 試過不用搬檔案的辦法，都不行：台灣人壽不准別的網站讀取或嵌入 PDF；`api/pdf.js` 改在香港機房執行也一樣逾時（`f9c08f8`，已還原），推論它只收台灣的連線。
- 不用等 Brian 的另一條路：PDF 放在任何一個 Vercel Blob 都可以（跟「檔案」頁的上傳無關，不會混在一起）。使用者在自己有權限的專案開 Public Blob，從控制台上傳，再用 `node tools/host_pdfs.mjs --base 公開網址` 核對並寫 `data/pdf-hosted.json`，不用金鑰。
- **待辦（等 Brian；2026-12-13 已完成，見上面的紀錄）**：使用者沒有正式專案的權限。PDF 打包成 `insurer-pdf.zip` 給 Brian，他在自己的電腦上傳並 push（步驟在 `部署說明.md`「檔案儲存」），金鑰不用給別人。上線後確認 P635、P579。
- 凱基 P633 的說明書 9.3 MB，超過 Vercel 函式一次能回應的大小，這一格只能「開原檔」，這次沒有處理。

### 2026-12-12 相似商品工作台（F72，取代 F65 依職位的相似規則）
- 使用者要求：不要再依職位分相似商品；欄頭商品名稱滑鼠移上去出現「開啟條款原文」「尋找相似商品」；後者打開工作台，勾選屬性或打字（agent 讀全部條文判斷）都能做出比較表；「相似」選單與分享拿掉；投資標的也要有。計畫 `docs/plan-相似商品工作台.md`，分支 `feature/similar-workbench`。
- 核心 `js/compare-core.js` 加 `attrList()`、`sameAs()`、`withExtra()`；拿掉 `RULES`、`FUND_RULES`、`ruleForRole`。新檔 `js/workbench.js`。
- 條款全文：`tools/clause_text.mjs` → `data/clauses/text.json.br`（248 份，13.1 MB 壓成 215 KB）。在 248 份裡搜一次約 0.2 秒。
- agent：工具 `list_candidates`、`search_clauses`、`read_clause`，skill `similar`，`api/_agent/similar.js` 準備與查證；執行迴圈加 `ctx`、`finish`、工具自己的 `maxChars`。
- 驗證：CP06、CP14 改寫，加 CP17（假模型走完整條路）；無頭 Chrome 走過只勾選、打字＋勾選、只打字直接建表、投資標的、英文介面、點原文開 PDF 有螢光底，沒有錯誤。
- 用真的 Gemini 試 5 題（保證身故、撥回＋復效、保單借款、投資標的、失能豁免）與瀏覽器 2 題，都能做出結果；依結果改了：
  - `api/_ai/providers.js` 的舊 bug：Gemini 一次呼叫多個工具時只有第一個帶簽章，程式誤認成別家的，把 Gemini 排除（所有 agent 都受影響）。
  - 工作台加 `backup`：`gemini-3.5-flash` 限流或沒回應時，同一步改用 `gemini-3.1-flash-lite`；逾時過的模型這次不再試。
  - 「條款沒寫」也由程式查證（`rows[].terms` 在全文找不到才算），不然顯示「未能查證」；查證沒過時請模型修正一次。
  - `read_clause` 收「條號＋標題」整串；skill 要求一次呼叫多個工具、符合的多挑幾張。
- **待辦**：測試用的 Gemini 金鑰是免費方案，`gemini-3.5-flash` 每分鐘 5 次、每天 20 次，`gemini-3.1-flash-lite` 每分鐘 15 次；工作台一次要 3–8 次。測試大多是 flash-lite 回答的，挑的張數偏少（2–4 張）。金鑰開付費後品質與張數要再看一次。

### 2026-12-12 更正爬蟲抽錯的值（F73）
- F71 把原文放到每一格後，發現有的值跟條款不一樣；使用者同意更正。`real-data.js` 不能手改（下次匯出會蓋掉），所以新增 `js/data-fixes.js`，網頁、agent、`tools/extract_clauses.mjs` 讀完資料後套用。
- 「提解／撥回」「無」→「有」149 張（法巴 110、凱基 39）：248 份條款 PDF 逐張比對條文內文，寫到提減(撥回)或資產提減的才改。只寫「收益分配」的（法巴 8 張、台灣人壽 3 張）與沒有這一條的（台灣人壽 2 張）維持「無」，跟爬蟲對其他公司的標準一樣。
- 前收費用率：富邦年年吉祥（P583）15% → 60%，說明書第 21 頁，目標保險費第 1 年的費率。
- `quotes.json` 重新產生：提解／撥回的原文改成列到真的寫提減／撥回的那一段。`tools/test_compare.mjs` 加 CP18（10 項），共 167 項全過。
- 使用者同意後再改：富邦 18 張的「提解／撥回」「無」→「有」（逐張讀說明書，都有「投資標的提解的運作」並註明保單條款第幾條；P578、P586 找不到說明書，維持「無」）；前收費用率 P579 富邦外幣計價真豐利 4% → 5%、P463 法巴繽紛人生 1.5% → 3%。共 170 筆更正。
- 沒有前收原文的商品也查過，沒有其他抽錯的；富邦 6 張寫「本公司未另外收取」，補上原文。
- **待辦**：爬蟲 repo（insurance-intel）的規則要加認「提減」「資產提減」「提解的運作」，前收要取最高一級；修好後這裡的更正會自動不再生效，可以刪。
- 編號 F72、CP17 由另一個工作階段（相似商品工作台）使用。

### 2026-12-12 比較表其他條款欄位也能點原文跳到 PDF（F71）
- 使用者要求：提解／撥回這類格子也要像解約費用一樣，點一下跳到 PDF 那一段。在獨立的 worktree、分支 `feature/cell-quotes` 上做。
- 新增 `tools/clause_quotes.mjs`（每個欄位怎麼找原文），`tools/extract_clauses.mjs` 多產生 `data/clauses/quotes.json`：266 個商品、2,822 段，其中 97 段來自說明書（F73 後是 2,849 段、123 段）（主要是富邦，條款網址不是 PDF）。`clauses.json` 重新產生後沒有變。
- 原則：段落裡要寫到那一格的值（費率數字、幣別、日期…）才給，對不上就不給。國泰前收 48 張裡 22 張是 0%、條款沒有保費費用那一段，所以沒有原文。
- 網頁：`API.compareQuotes()` 另外讀 `quotes.json`（1.1 MB，gzip 約 123 KB），表格畫完先讀好，點格子不用等。
- `tools/test_compare.mjs` 加 CP16（13 項），共 156 項全過。無頭 Chrome 實測 5 家各點格子，跳到的頁碼都對，看過其中幾張的螢光底位置。
- 發現的資料問題見上一則（F73）。

### 2026-12-12 比較表的後收費用接上條款附表（F70，spec 13）
- 使用者要求把 `docs/spec-比較表功能.md` 照步驟做完、不要跟另一個 Claude 工作階段撞到。對照後步驟 0–12 都做完了，缺的是 spec 13「前收、後收分成兩欄」的後收：376 張全部是「條款未載明」。在獨立的 worktree、分支 `feature/back-fee` 上做，沒有動主資料夾裡未 commit 的檔案。
- `tools/extract_clauses.mjs` 加 `findAdmin()`：先找附表的費用一覽表，再取「保單管理費」「保單行政費」。國泰不叫管理費，叫「保單行政費」，只找「管理費」會把國泰當成沒收。248 份 PDF：逐年費率 128、只有定額 63、寫「無」29、費用表沒列 24、條件太複雜 4（台灣人壽 P668–P671 依保單張數與繳費額收）。
- 核對：128 張逐年表用另一種方法（原文裡百分比出現的順序）比對，115 張直接一致；其餘 13 張是分級表與國字「百分之零點零八」，看過原文都正確。224 段原文都有螢光底位置。重新產生後，`clauses.json` 原有欄位沒有變。
- `back_fee` 的鍵不變，改成逐年列、標籤改「後收費用率（每月）」；新增 `back_fee_fixed`「後收定額（每月）」。每月費率台幣也取 4 位（0.0167% 取 2 位會變 0.02%）。
- `tools/test_compare.mjs` 加 CP15（17 項），共 143 項全過。無頭 Chrome 實測 7 張並排：展開逐年、點台灣人壽 P657 →「條款原文」停在第 9 頁、管理費整段是螢光底；英文介面也看過。
- 要 Chris 或精算確認：分級商品列最高一級對不對；後收兩列要不要再加一個合計（例如 10 年合計）方便排 ▲▼。

### 2026-12-12 比較表欄頭商品名稱點了開條款原文
- 使用者要求：點欄頭的商品名稱開條款原文、滑過提示「點擊開啟條款原文」。`js/compare.js` 加 `nameCell`：有 `p.docs.clause`（`real-data.js` 的 `src`）時是新分頁連結＋`title`；沒有時是一般文字、`title`「尚未收錄條款原文」。原本連到 `#product?id=` 的商品頁連結改掉。`js/i18n-en.js` 加兩個字串。
- spec 29a 與「點一下跳到 PDF」同步。

### 2026-12-12 比較表側邊面板拿掉「打開 PDF 第 N 頁」按鈕
- 使用者要求：側邊面板最上方的「打開條款／說明書 PDF 第 N 頁」「打開 PDF」按鈕刪掉。`js/compare.js` 刪 `openBtn` 與它的點擊事件，`index.html` 刪只給它用的 `.cx-acts` 樣式，`js/i18n-en.js` 刪兩個字串。
- 格子的 `source.doc`、`source.page`、`source.url`（`#page=N`）資料不變；有「條款原文」段落時，點段落仍在網站裡開 PDF 翻到那一頁（F69）。
- `docs/changes/spec-比較表功能.md` 的 29b、「點一下跳到 PDF」、測試同步改成已移除。
- 整合時的判斷：交辦說「欄頭的條款／說明書小連結保留」，但它們在 a25a47b 已依使用者要求拿掉，這次沒有加回。

### 2026-12-12 商品說明書資料庫（說明書 PDF 索引）
- 照 `docs/plan-商品說明書資料庫.md` 新增 `scripts/fetch_prospectus.py`：從官網找「保險商品說明書」PDF、用第一頁商品名稱核對、抽發行年月與文號、每頁全文進 `prospectus.db`（`pages_fts`），預先算比較表欄位的頁碼（`pageOf`，關鍵字在 `data/prospectus/field_keywords.json`）。
- 結果 222／376（法巴 118／135、國泰 48／51、凱基 38／49、富邦 18／45；台灣人壽官網防火牆擋、其他 8 家沒有條款網址，都是 0）；236 份 PDF、約 1.35 GB 只在本機。逐家覆蓋率與找不到的原因見 `data/prospectus/README.md`。
- 只有 `data/prospectus/prospectus.json`（比較表 F68 讀它）、`README.md`、`field_keywords.json` 進 git；`pdf/`、`prospectus.db`、`cache/` 在 `.gitignore`。
- `docs/changes/spec-比較表功能.md` 補上 29a、29b、「點一下跳到 PDF」小節、測試一條、待確認第 10 條。
- 整合時的判斷：spec 寫欄頭商品名下有「條款」「說明書」連結，但程式已依使用者要求拿掉（a25a47b），以程式為準，spec 那行加註；說明書頁碼目前只在條款沒有頁碼時才用（F68 的做法）。

### 2026-12-12 比較表欄頭拿掉「條款」「說明書」按鈕
- 使用者要求：欄頭商品名稱下的「條款」「說明書」兩個按鈕拿掉。`js/compare.js` 刪 `docLinks`，`index.html` 刪 `.cx-docs`／`.cx-doc` 樣式（含投影、列印的隱藏規則），`js/i18n-en.js` 刪不再用到的「尚未收錄」。
- 商品的 `docs` 資料、側邊面板的「打開條款／說明書 PDF 第 N 頁」、條款原文、小助手都不變；PDF 改從側邊面板打開。

### 2026-12-12 「相似」補上 spec 46、47（F65）
- 使用者要求處理 spec 裡「相似商品」那一段（`docs/spec-比較表功能.md` 第 45–52 條）。對照後 45、48–52 已經做了（F65），缺兩條：
  - 46 通路「同一家銀行上架、同客群」：只有同銀行。`CompareCore.RULES.channel` 加 `segment`（客群）；`real-data.js` 376 個商品只有 4 個有客群（「高資產客戶」），基準沒有客群資料時不比，不然一張都挑不到。
  - 47 標的「同資產類別、同風險等級」：投資標的分頁沒有相似規則。新增 `CompareCore.FUND_RULES`（`f:ar` 同資產類別＋同風險等級、`f:asset`、`f:risk`、`f:type`）與 `similarFunds()`；投資標的分頁也有「相似」下拉，以第一檔為基準換一組；`#compare?tab=funds&rule=f:ar`。投資標的是 16 檔模擬資料，有的組合只剩自己（例如平衡型 RR4），這時跟保險商品一樣提示「沒有符合這個分類的商品」。agent 的 `similar_products` 加 `kind: "funds"`、`fund_rule`。
- spec 待確認 2（各職位的具體條件）還是工程預設，等 Chris 決定。
- `tools/test_compare.mjs` 加 CP14（7 項），共 126 項全過。無頭 Chrome 實測：投資標的分頁選「同資產類別＋同風險等級」→ 台灣高股息 ETF、全球 ESG 永續 ETF、美國標普 500 ETF、積極成長代操帳戶（都是股票、RR4）；ⓘ 裡寫出用了哪個規則；切回保險商品不會帶到投資標的的規則。

### 2026-12-12 條款原文在網站裡開 PDF、畫螢光底（F69）
- 使用者看完 F68 的 demo：側邊面板的「怎麼來的」拿掉；「條款原文」點一下要直接跳到 PDF 那一頁，並把那一段畫起來。
- 瀏覽器內建的 PDF 檢視器只吃 `#page=N`，沒辦法畫螢光底，所以改在網站裡用 pdf.js（`R.LIB.pdf`，本來就有）開。保險公司的 PDF 不能跨網域讀，加 `api/pdf.js` 轉送（只送 `clauses.json`、`prospectus.json` 記的檔，不收任意網址）；第 7 支 Vercel Function。
- 螢光底位置：`tools/extract_clauses.mjs` 用 `pdftotext -raw -bbox` 拿每個字的座標，把原文段落一列一列在字串流裡依序找，找到的字合成每一列的方框（0–1 比例），寫進 `surrender.hl`。236 段裡 235 段每個字都對到、1 段（P546）85%；頁尾、別欄的字不會被畫到。數字陣列改成寫在一列，檔案 280KB（gzip 36KB）。
- 「怎麼來的」只拿掉解約費率、佣金率那兩個（說明本來就在 ⓘ），break-even 的「公式」留著——使用者指的是「怎麼來的」。
- `tools/test_compare.mjs` 加 CP13（8 項），共 119 項全過。無頭 Chrome 實測：P400 點「條款原文」→ 檢視器停在第 6 頁、附表標題與每一年那一列是螢光底（10 個方框）；Esc 只關檢視器、側邊面板還在。

### 2026-12-12 條款 PDF：真的逐年解約費率、點格子跳到那一頁（F68）
- 使用者要求先做解約費率，順便做「點一下跳到 PDF」。`tools/extract_clauses.mjs` 下載 268 個有條款網址的商品（248 份是 PDF；富邦 20 個網址回網頁），`pdftotext` 後 NFKC 正規化（凱基的 PDF 用相容字，例如「度」是 U+FA01）。
- 解析：直式（`1 7.5%`、`第 4 年(含)以後 0%`、`1~2 4%`、中文數字區間）與橫式（`保單年度 1 2 3 4 5+`／`解約費用率 13% …`）、表跨頁、頁尾插進表格；年度要從 1 開始連續、沒歸零又沒寫「以後」就不猜。超額保費帳戶、依繳費次數、A／B 型不解析。結果 205 張逐年表＋30 個「無」；每張表第 1 年都等於爬蟲記的上限。
- 對抗式檢查：8 個 agent 各自重讀 PDF 那幾頁比對 236 筆，235 筆正確；1 筆（P640 台灣人壽）有 A／B 型兩張表，改成不解析。
- 跟模擬比：206 張表裡 172 張收取年限跟模擬不同，模擬平均多 1.7 年；法巴的條款平均收 4.3 年，模擬是 5.5 年（例如 P400 條款收 3 年，模擬是 8 年）——模擬讓自家商品看起來比較差。
- 跳到 PDF 照 `docs/spec-比較表功能.md`「點一下跳到 PDF」（29a、29b，另一個 Claude 工作階段在做說明書資料庫 `data/prospectus/`，兩邊分工：它不改 `js/compare-core.js`、`js/compare.js`，這邊只讀 `prospectus.json`、不動它的檔案，它的文件改動不在這次 commit）：欄頭「條款」「說明書」連結；側邊面板最上方「打開條款／說明書 PDF 第 N 頁」；解約費用格子附附表原文。
- `tools/test_compare.mjs` 加 CP12（19 項），共 111 項全過。無頭 Chrome 實測：P400 收取年限 3 年、按鈕連到 `#page=6`、附表原文；凱基 P596 部分提領連到說明書第 7 頁；P634（依繳費次數）照舊標「模擬」、沒有按鈕。
- 另外：2026-12-11、12 這邊 push 的 commit 都自動部署到正式網站，README「隊友的 commit 只有 Brian push 才上線」不對，已改。

### 2026-12-11 開始做比較表（F58–F67）
- 使用者回饋（demo 後）：點「解約費率」展開時畫面跳走，展開後的漸層色不要。原因是每次重畫整張表，表格自己的捲動位置歸零（實測按下去那一列往下跳 500px）。改成重畫時保留表格與頁面的捲動位置，並讓按的那一列留在原位；展開後的逐年格子改成一般顏色（法巴欄照樣是法巴的底色），無頭 Chrome 實測：展開、收合前後那一列位置都不變。接著收合時的 10 個小格也不做漸層：一般灰色，有收費（佣金）的年度填滿、沒有的留空。
- 使用者要求照 `spec-比較表功能.md`（2026-12-09 Chris 的規格草稿，Aaron 從 GitHub 網頁上傳到根目錄）實作。先把本機 `main` rebase 到 GitHub 上的那個上傳 commit（`519b975`）。
- 整合進 README：第 0 節現況快照、第 3 節 F58–F67（F06 註明由 F59 改版）、第 5 節 R20、第 7、8 節、新的第 11 節「比較表」。計畫在 `docs/plan-比較表.md`。spec 搬到 `docs/changes/`（檔名不改）。
- 這台電腦沒有爬蟲資料庫（`~/Desktop/Market-Insight-Platform`）也沒有知識庫（`kb/data/`）：逐年解約費率（第 2 年起）、佣金率沒有真實來源，照 spec 的來源五類用模擬與假設並標示（R20）。
- **步驟 1–7 完成**（共用核心、資料層、比較表頁、投資標的、agent 工具與 `operate` skill）：
  - `js/compare-core.js`：網頁、agent、匯出共用一份計算；`tools/test_compare.mjs` CP01–CP10 共 70 項全過。
  - 對抗式檢查（多個 agent 各自找錯、再各自反駁）找到 10 個問題，都修好並補測試：主管規則同一家挑到兩張、基準沒有上架銀行時通路規則挑不到、繳費方式是「—」時只剩基準、自訂分類空陣列變成全部排除、自訂的繳費方式與幣別比不到、負數四捨五入、極小極大數字變 NaN、收取年限跟逐年費率不一致、匯出漏掉停利門檻、資料日期用了第一版而不是最新版。
- **步驟 8、6（團隊同步）完成**：
  - `js/assistant.js` 小助手：⌘K／Ctrl+K 或右下角按鈕；規則解析 `parse()` 先做（`tools/test_compare.mjs` CP11，共 82 項全過（修完檢查發現的問題後 92 項）），解析不了才問 agent（skill `operate`）、照 `final.actions` 做；語音用瀏覽器的語音辨識（zh-TW，有支援才顯示麥克風）。無頭 Chrome 實測：開比較表、跳到解約費率、加入凱基 2 張、換精算規則、同業銷量回「資料庫沒有這項資料」、Esc 關閉後停在原頁；這台電腦沒有 AI 金鑰，agent 那條只測到「這句我還不會」的退路。
  - 自訂分類經團隊同步（`compare_cats`）：`tools/test_sync.mjs` 加 2 項（29 項全過）；本機兩個帳號實測：pm 存的分類，精算登入後在「相似」選單看得到。
  - 驗收：字級「大」重新整理後還是大；列印成 PDF 是 A3 橫式（1191×842 pt）。實測時修了：深色主題列印時法巴欄字看不見（列印一律用淺色）、英文模式「全球」「台灣」被翻成公司名（格子的資料文字改用自己的對照、不經全站自動翻譯）、全部缺資料的逐年列展開成一排「—」、匯出選單每次重畫多掛一個監聽。
  - 對抗式檢查（兩個角度各自找錯、每個發現再由另一個 agent 試著反駁）確認 13 個問題，都修好、規則解析的部分補進 CP11（92 項全過）：麥克風按了就出錯（`I18N.lang` 是屬性不是函式）、關掉對話框後 agent 的動作照樣執行、連續問兩題時第一題把第二題的取消鈕拿走、關對話框時講到一半的話還會被執行、「幫我們…」的「我們」被當成法巴（移除時連法巴一起拿掉、「我們想看身故保障」變成換一張表）、「加值」的「加」被當成加入、「字體大小調小」反而放大、「不用投影了」反而進投影、「最低身故保證」跳到身故給付型態、網址沒變（同一句再說一次、換成同樣的規則）時空等 12 秒才回「已完成」、換規則找不到商品時仍回成功、投資標的分頁說「加入某家」把保險商品塞進投資標的表、自訂分類第一次上傳用現在時間會蓋掉同事後來的刪除（改用分類自己的時間）。被反駁、沒改的：任何人都能改別人的分類（設計就是團隊共用，跟圖表庫一樣）、切換語言後格子不重畫（切換語言本來就整頁重畫）。
  - 英文介面：比較表與小助手的文字補進 `js/i18n-en.js`（「中」原本就是 Medium，字級按鈕跟著用 Small／Medium／Large）。
  - 無頭 Chrome 截圖檢查（深色、淺色、只看差異、逐年展開、側邊面板、投資標的、投影、手機、新增分類）後修了：法巴欄的逐年熱度色被蓋掉、每格重複的「模擬」標籤（改成整列標在列名、整張表標在左上角）、「加入」選單在右邊時把整頁撐寬、每次重畫多掛一個點擊監聽、切到投資標的後保險商品的標示方式被改掉、手機上商品名稱把刪除鈕擠出去、投影模式的「結束投影」看不清楚。

### 2026-12-02 網站加部署到 ballast-server（Vercel 保留）
- 依 `docs/changes/README變更_20261202_部署到ballast-server.md` 整合進 README（第 0 節現況快照與兩邊的角色表、第 3 節 F52–F57、第 4 節部署列、第 5 節 R17–R19、第 7、8 節），計畫在 `docs/plan-部署到ballast-server.md`，步驟寫進 `部署說明.md`「ballast-server」。整合完的變更文件搬到 `docs/changes/`。
- 動手前讀了 ballast repo 的 `docs/server.md`（`5840b76`，跟 GitHub 同步）：port（ballast 用 3000／3100／8000／5432 與 443／8443）、唯讀 deploy key、不在伺服器改程式、溫度、記憶體都跟變更文件**沒有衝突**。
- 程式：
  - `server/app.js`：路由與處理（唯一的路由清單、`/healthz`、靜態檔不送出點開頭、`api/`、`server/`、`kb/data/`、`node_modules`）；`dev-server.js` 改用它；新增 `server/start.js`（`npm start`，正式模式）。
  - `api/_acct/version.js`：`GIT_COMMIT_SHA` 與 `deploy()`；`/api/ai`、`auth/status` 多回 `deploy`。
  - `Dockerfile`、`.dockerignore`、`deploy/server/compose.yml`、`scripts/server_update.sh`；`.vercelignore` 排除這些；`.env.example` 加 `HOST`、`TRUST_PROXY`（本機 `.env` 用 `>>` 只追加名稱）。
  - `tools/check_deploy.mjs`：加伺服器網址（連不到不算問題）、部署位置、正式與伺服器版本比對（R19）。
- 測試：新增 `tools/test_server.mjs`（SV01–SV07 等 31 項）全過；既有測試全過。
- 本機實測：`npm run dev`、`npm start` 都正常（`/healthz`、`auth/status`、`/api/ai`）；Docker 29.10.1 用 `--platform linux/amd64` 建置 13 秒、映像 86 MB、`node` 使用者、沒有 `.env`／`kb/data`／`.git`，容器啟動後 `version` 等於本機 commit、`deploy: server`、閒置記憶體約 80 MB。

### 2026-12-02 整理檔案
- Brian 要求：舊的變更做完要整理檔案，並給了另一個專案（ballast）的 ARCHITECTURE 當參考（看完已刪除，沒進 git）。
- 處理完的變更文件（11-27 的三份）與初始化指令搬到 `docs/changes/`（`git mv`，檔名不改）；其他文件裡的路徑一起改。之後的變更文件整合完也搬進去（CLAUDE.md 第 1 條、`Claude協作流程.md` 第 2 節）。
- 照參考專案的做法，ARCHITECTURE.md 只留總覽：第 2 節的逐檔地圖拆成 `docs/architecture/files-root.md`、`files-api-agent.md`、`files-js.md`、`files-kb-tools.md`，第 3 節搬到 `docs/architecture/data.md`；小節編號不變，其他文件寫的「ARCHITECTURE 第 5 節」等照樣對得到。ARCHITECTURE.md 從約 10 萬字元降到約 3 萬。
- `scripts/check_architecture.py` 改成連拆出去的文件一起檢查。

### 2026-11-28 正式網站切換完成；知識庫用真資料建置
- **push 到 GitHub**（`26d4379`），Brian 的 Vercel 專案自動部署成功。Brian 在 Vercel 加了環境變數（Redis、`AUTH_SECRET`、Gemini、Groq、團隊密碼）與 Vercel Blob（Public、勾選 read-write token），Redeploy 後 `tools/check_deploy.mjs`：帳號資料庫 ✓、AI ✓（gemini → groq）、團隊密碼 ✓、版本 ✓。**Brian 確認聊天室同步正常，看得到過去（Aaron 網址）的聊天紀錄**。`/api/agent` 線上可用（4 個 skill、11 個工具）。
- Vercel 新版的 Blob 建立畫面預設 Private、預設不產生 `BLOB_READ_WRITE_TOKEN` → `部署說明.md` 補上要選 Public、要勾 read-write token、不要按「Revoke Token」。
- **爬蟲**：上一個工作階段結束時被中斷，除了總經指標都抓完（富邦條款出錯）；補跑 `--parse`：條文 10,574 條、商品 265 張、新聞與法規分類 132 筆、0 失敗。
- **知識庫第一次用真資料建置**（`kb/.venv/bin/python -m kb.build --no-cards`）：382 份文件（條款 257、法規 100、新聞 18、其他 7）、11,998 段；新聞全文 18／18。
- 真資料發現並修正：
  - 保發中心的法規頁是 **Big5**，當 UTF-8 讀會亂碼，50 則全部抽不到正文 → 依網頁宣告的 charset 解碼；內文放在 `<pre>` 裡 → 抽取改成精準模式抽不到再放寬、簡易抽取也讀 `<pre>`。50 則全部抽到。重建時只重做這 50 則（增量建置正常）。
  - `--stats` 在知識庫虛擬環境的新版 SQLite 出錯（`full` 是保留字）→ 改欄位別名。
  - 查「解約費用」前 8 名都被很長的附表占走、而且只有兩三家 → 檢索加多樣性：同一份文件最多 2 段、同一家公司最多 ⌈k/3⌉ 段（Python 與 Node 一致）；條款的公司改存代碼（`PIPELINE` 升到 `kb-v2`，全部重建）。
  - 爬蟲把條款最後一條之後的附表全部併成一段、用第一個附表的標題命名（例如費用表被標成「完全失能表」）：內容是對的、出處標題不準。爬蟲 repo 不改（README 明確不做），記在待辦。
- 實測：38／38 個商品全名查詢第一名就是那張商品；「解約費用」找得到台灣、國泰、法巴的條款與頁碼（k=12 時四家都有；指定凱基時找得到它的「第 15 條 契約的終止」）。
- 還沒做：知識卡（約 150 份，每份一次 AI；等額度）、向量（本機沒有 Ollama）。

### 2026-11-27 市場快報、競品比較、法規影響 skill（F47、F48）；免費額度不夠
- 新增 skill `agent/skills/brief`（市場快報／週報）、`compare`（競品比較報告）、`reg_impact`（法規影響評估）與輸出格式（`api/_agent/outputs.js`）；新工具 `reg_impact_products`（依法規的險種用程式比對法巴與競品的商品數）。
- 畫面由程式渲染（`views-ai.js` 的 `outputMD()`、`dataHTML()`）：週報分段＋建議行動表；比較表直接用 `compare_products` 的結果（不同的欄位標底色、缺資料寫「資料缺」不當 0）；法規影響顯示程式算的受影響商品數與可點的編號。三種都能匯出 Excel。
- agent 的系統提示加今天日期與資料快照時間（資料停在 2026-10-26，「最近一週」要從快照日往回算）；查證涵蓋所有文字欄位。
- 測試 `tools/test_agent.mjs` 96 項全過。
- **無頭 Chrome 實測**：競品比較「比較國泰和凱基宣告利率最高的美元利變商品」跑通（比較表、結論、優劣勢、建議；查證數字 3／3、出處 32／32；約 60 秒，中途等 Groq 的每分鐘額度）。市場快報、法規影響都在最後一輪碰到額度上限，沒產出結果。
- **發現：免費額度撐不住 agent**。Gemini 免費額度今天用完（429「exceeded your current quota」）；Groq 每分鐘 8,000 token，agent 一輪約 2,000–4,000 token；Ollama Cloud 沒有額度（402）。已加「全部 429 而且供應商說 20 秒內可以再試 → 等完再試一次」，但只能緩解。**複賽 demo 前要決定付費方案**（README 待決定）。

### 2026-11-27 Agent 模式介面（F51）；本機 .env 連到正式資料庫的保護
- AI 研究助理頁加「一般模式／Agent 模式」切換（記在 localStorage `radar-assistant-mode-v1`）與 skill 選單；Agent 模式即時顯示每一步（可收合）、答案（查證不過的句子標黃）、查證區、可點的出處（`P…`、`N…`、`G…` 開原文，`M-…` 到市場數據，`K…` 開知識庫段落的原文網址）、追問。`js/api.js` 加 `API.agent`、`API.agentInfo`；`dev-server.js` 加 `/api/agent`（之前本機沒轉，介面會退回一般模式）。英文字串補進 `js/i18n-en.js`。
- **無頭 Chrome 實測**（本機 `npm run dev`，shell 把 Redis 與團隊密碼設成空的，不碰正式資料庫）：問「各家美元利變商品的宣告利率水準如何？」→ 載入研究問答 → 查宣告利率 → 答案 14 個出處都可點，查證數字 38／38、出處 14／14，約 20 秒（這次 Gemini 失敗、由 Groq 回答）。
- 實測發現：Groq 的模型會把出處寫成全形【M-rates】，查證認不得 → 最終答案先把【】［］統一成 [ ]；Markdown 標題裡的日期不查證。
- Brian 把 Redis、`AUTH_SECRET` 填進本機 `.env`：本機 `npm run dev` 現在連到正式的團隊資料庫。發現 `ACCT_MEMORY=1` 原本擋不住（有 Redis 網址就用 Redis）→ 改成 `ACCT_MEMORY=1` 一律用記憶體（`api/_acct/store.js`）。`.env` 多出的 `KV_URL`、`REDIS_URL`（Vercel 自動產生、程式沒用）補進 `.env.example`。**正式網站要接資料庫，還是要把這些值加到 Brian 的 Vercel 專案**（本機 `.env` 不會上傳）。

### 2026-11-27 AI agent（F43–F46）
- 新增 `api/agent.js`（`GET` 列 skill 與工具、`POST` NDJSON 串流每一步、最終結果、查證）、`api/_agent/`（`loop.js` 執行迴圈、`skills.js` skill 機制、`schema.js` 參數驗證、`outputs.js` 輸出格式、`verify.js` 查證、`data.js` 讀 `real-data.js`）、`agent/tools/`（10 個唯讀工具與註冊表）、`agent/skills/research/SKILL.md`（研究問答，預設）。`vercel.json` 加 `api/agent.js` 的時限與 `includeFiles`。
- 測試 `tools/test_agent.mjs` 擴充到 85 項（每個工具、AG01–AG03、AG05、SK01、SK02、中途換供應商、`api/agent.js`），全過。
- **Gemini 實測**（`.env` 的金鑰）：「各家美元利變商品的宣告利率水準如何？」→ 載入 research → `get_rates`，答案每句有出處，查證數字 29／29、出處 10／10；「最近哪些新聞跟分紅保單有關？」→ `list_news`（知識庫還沒建，自動改用其他工具），查證全過。F43 的做好定義達成。
- **實測發現並修正**：同一次 agent 中途換供應商會失敗（Gemini 要求工具呼叫帶它自己的 `thought_signature`；Groq 的模型試著呼叫不存在的工具「JSON」）。改成沿用上一輪的供應商、對話有別家的工具呼叫時跳過 Gemini、已查到資料後某一輪失敗就請模型交出目前結果。
- 爬蟲第一輪還在跑（2026-11-27 21:00 左右在抓銀行上架，華南銀行重試中）。

### 2026-11-27 知識庫程式（F37–F41）；自己跑一次爬蟲
- Brian 決定自己 clone 爬蟲 repo 跑一次。Claude Code clone 到 `~/Desktop/Market-Insight-Platform`（跟網站 repo 並排：爬蟲本來就假設網站在旁邊，放進網站 repo 裡會變成 repo 套 repo、容易誤 commit），在背景跑 `scheduler.run --all` 與 `--parse`，只寫爬蟲自己的 `intel.db`；**沒有跑 `update_radar.py`**（會改 `real-data.js`、會部署到 Aaron 的專案）。宣告利率第一次要回補 12 個月，整輪要一段時間。
- 舊新聞：RSS 抓不回來 → 知識庫從 `real-data.js` 的原文網址抓全文（10 則都有網址）。
- 新增 `kb/`（設定、來源、抓網頁、抽正文、知識卡、切段、索引與檢索、建置指令 `python -m kb.build`）、`api/kb.js`＋`api/_kb/search.js`（`/api/kb/search`、`/api/kb/doc`；Vercel 上回 `local_only`）；`dev-server.js`、`vercel.json` 加 `/api/kb/*`；`.gitignore` 加 `kb/.venv/`。
- 抽正文選 `trafilatura` 2.4.0（Apache-2.0，`pip show` 確認），裝在 `kb/.venv`。
- 測試：`kb/tests`（KB01–KB05 等 22 項）、`tools/test_kb.mjs`（18 項，含 Node 與 Python 檢索結果一致）全過；加進 CLAUDE.md 第 6 條。
- 還沒做：用真資料建置與 `--stats`（等爬蟲跑完）、向量（本機沒有 Ollama）。

### 2026-11-27 F42 模型出口：Gemini、Groq、自動切換、工具呼叫
- 新增 `api/_ai/providers.js`：所有模型呼叫都經過這裡。依 `AI_PROVIDERS`（沒設時 gemini,groq,ollama,anthropic，只用有金鑰的）依序試；429、5xx、金鑰錯、402、連不上、30 秒沒回應，而且還沒送出文字時換下一家。Gemini、Groq 用 OpenAI 相容介面，Ollama 用原生 `/api/chat`，都支援工具呼叫；Claude 沿用 SDK、暫不支援工具。每次呼叫在 log 記供應商、模型、token、耗時，錯誤訊息遮掉金鑰。
- `api/ai.js` 改用它，前端的請求與串流格式不變；`GET` 多回 `providers`，`models` 列出各家可選模型（Ollama 的舊 id 不變）；`POST` 最後一行多帶 `provider`、`model`、`usage`、`ms`、`fallback`。只有 Ollama 金鑰的正式網站行為跟以前一樣。
- 前端：`js/api.js` 的 `API.chat` 回傳供應商資訊；`core.js` 記 `R.AI.last`、`S.ai.byProvider`，AI 狀態的提示與 AI 設定視窗顯示「供應商順序」和「最近一次」用的；後台 AI 用量多「各供應商」表；錯誤訊息加「額度用完」「太久沒回應」；英文補進 `js/i18n-en.js`。
- `dev-server.js` 任一家有金鑰就不轉發、啟動時印出順序；`tools/check_deploy.mjs` 顯示供應商順序。
- 新增 `tools/probe_ai.mjs`（實測各家，只印結果）與 `tools/test_agent.mjs`（AG04＋模型出口，36 項全過，假的 fetch）。
- **實測**（Brian 的金鑰，結果表在 `docs/plan-知識庫與Agent.md` 3.1）：
  - Gemini `gemini-3.5-flash`、`gemini-3.1-flash-lite` 串流、工具呼叫、第二輪都可用，設為預設。`gemini-flash-latest`、`3.8-flash` 當天 503，`2.5-flash` 已 404。
  - Groq 兩個模型都可用，但免費層每分鐘 8,000 token，6 萬字的 prompt 回 413。
  - Ollama Cloud 回 402（帳號沒額度）。
  - 本機 `npm run dev` 端對端：研究助理式的問題由 Gemini 回答；把 Gemini 金鑰蓋成錯的值，自動換 Groq 並標示切換原因。F42 的做好定義達成。

### 2026-11-27 開始做知識庫、AI agent 與 skills
- 依 `docs/changes/README變更_20261127_第三份_知識庫與Agent.md` 整合進 README：F36–F51 加進第 3 節（F25 改成「規格見 F37–F49」、F26 註明 F42 還沒做）、技術選擇加 AI agent 與知識庫兩列、規則 R13–R16、明確不做、待決定；第 2、3 節的設計與驗收測試、demo 腳本、開發順序放進新的第 10 節「AI agent 設計」。計畫在 `docs/plan-知識庫與Agent.md`。
- **先確認的前提**：
  - Node 24.14.1 內建 `node:sqlite`（SQLite 3.51.2）與 Python 3.10.7 的 `sqlite3`（SQLite 3.37.2）都能用 FTS5 trigram，實測中文查詢可用 → F41 決定用 `node:sqlite`。
  - 本機 Ollama 沒安裝；爬蟲的 `intel.db` 在這台電腦找不到 → 都列進 README 待決定，請 Brian 準備。
  - 原本沒有 `.env`；既有程式讀環境變數都把空字串當沒設，值全空的 `.env` 不會改變行為（實測 `npm run dev` 照舊，`/.env` 回 403）。
- **F36 秘密設定檔（完成）**：
  - 新增 `.env`（不進 git、權限 600，25 個名稱、值全空；建立後 Claude Code 不再讀它）。
  - `.env.example` 改成 6 組 25 個名稱，每個一行用途與申請位置。
  - 新增 `.claude/settings.json`（`permissions.deny: Read(./.env)`）、`tools/check_env.mjs`（只列已填／未填）、`tools/test_env.mjs`（EN01、EN02 等 18 項全過）。
  - `scripts/check_architecture.py` 多檢查 `.env`、`kb/data/` 沒被追蹤；`.gitignore` 加 `kb/data/`；CLAUDE.md 加第 7 條、第 6 條加 `test_env.mjs`。

### 2026-11-27 發現有兩個 Vercel 網站；正式網站改回 Brian 的專案
- 依 `docs/changes/README變更_20261127_第二份_正式網站改回Brian的Vercel.md` 整合進 README（現況快照、技術選擇的部署列、F33–F35、明確不做、待決定），計畫在 `docs/plan-部署改回Brian.md`。
- **切換前實測**（`node tools/check_deploy.mjs`，只打公開的 GET）：
  - Brian 的網址：帳號資料庫沒接上（本機模式）、AI 沒接上（示範模式）、回應沒有版本欄位（舊程式），共 3 項問題。
  - Aaron 的網址：資料庫與 AI（ollama、6 個模型、要團隊密碼）都正常，只有版本不明（也是 F33 之前的程式）。
  - 跟 README 變更第 1 節一致。
- 改動：
  - 新增 `api/_acct/version.js` 的 `version()`，`api/ai.js` 的 `GET`、`api/acct.js` 的 `auth/status` 多回 `version`（F33）；`core.js` 記下 `R.AI.version`，後台管理頁首顯示「目前版本」。
  - 新增部署檢查 `tools/check_deploy.mjs`（F34）與測試 `tools/test_deploy.mjs`（DP01–DP03，14 項全過）。
  - `dev-server.js` 的 AI 轉發預設改成 Brian 的網址；`.env.example` 列出全部 14 個環境變數名稱與用途；README、`部署說明.md`、ARCHITECTURE 的正式網址改成 Brian 的，加上切換清單（F35）。
  - `部署說明.md` 的 Vercel Blob 改成加在 Brian 的專案；順便把上一份變更時跑錯位置的「測試：test_sync.mjs」搬回團隊共享一節。

### 2026-11-27 聊天紀錄與檔案改成存伺服器
- 依 `docs/changes/README變更_20261127_聊天與檔案同步.md` 整合進 README（F28–F32、R11、R12、明確不做、待決定；F13、F14 狀態），計畫在 `docs/plan-聊天與檔案同步.md`。
- **查到的實際原因**（本機用真的 `api/sync.js`＋記憶體資料庫模擬；線上的 Function log 沒查到，見整合時的判斷）：
  1. 「檔案」頁的上傳以 data URL 存進 localStorage：3 個 1.4MB 的檔案就用掉 5.87M 字元，超過瀏覽器約 5M 字元的上限 → `js/collab.js` 的 `store()` 寫入失敗只跳 toast，訊息沒存進本機，`js/sync.js` 從 localStorage 讀要上傳的東西，所以也沒送到伺服器。**別人的檔案經同步合併進來時，也會塞滿其他人的 localStorage**，所以一個人上傳大檔，全隊的聊天都會壞。
  2. 新電腦第一次同步（`since=0`）要一次拿全部，回應 5.60MB，超過 Vercel Function 回應上限 4.5MB；`tick()` 把錯誤吞掉，畫面看不出來。
  3. 聊天附件本來就只在 IndexedDB（已知）。
  4. 另外發現：`dev-server.js` 轉給 `api/sync.js`、`api/acct.js` 時會丟掉網址的查詢參數（`since=`），本機開發時每次同步都從頭拉。一起修掉。
- 改動：
  - 伺服器：新增 `api/files.js`（上傳權杖、刪除、記憶體模式的上傳與下載）與 `api/_files/blob.js`（Vercel Blob／記憶體）；`api/sync.js` 分批回應（500 筆或 1MB）、回應不帶 `b64`、拒絕 data URL、抽出 `writeItems()` 給伺服器端直接寫入；`vercel.json` 加 `/api/v1/files/*`；`package.json` 加 `@vercel/blob` 2.9.0。
  - 前端：新增 `js/files.js`（上傳、刪除、搬移舊資料）；`js/sync.js` 改成伺服器為正本（`pushNow`、`flush`、分批拉、快取被清掉時重拉、同步狀態）；`js/collab.js` 送出訊息等伺服器確認、未送出可重試、附件上雲端、localStorage 滿了改用記憶體、聊天室上方顯示同步狀態；`js/library.js` 上傳到雲端、預覽限制大小、刪除時一併刪雲端檔案、沒設定 Blob 時顯示「檔案儲存還沒設定」。
  - 測試：新增 `tools/test_files.mjs`（CS01–CS09 加 localStorage 塞滿的回歸測試，45 項全過）；既有 `test_sync.mjs`（27 項）、`test_acct.mjs`（62 項）、`test_api.js` 全過；`ACCT_MEMORY=1` 本機伺服器實測上傳、下載、同步 API 正常；Blob 模式的上傳權杖用假金鑰離線產生，內容正確。
  - 文件：`部署說明.md` 加 Blob 設定步驟（後來改成加在 Brian 的專案，見上一筆）；`.env.example` 加 `BLOB_READ_WRITE_TOKEN`；英文字串補進 `js/i18n-en.js`；ARCHITECTURE、CLAUDE.md 同步更新。

### 2026-11-27 初始化文件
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
| 2026-12-12 | spec 29a：比較表欄頭放「條款 PDF」「說明書 PDF」連結 | 使用者 2026-12-12 要求拿掉（`a25a47b`） | 以程式為準，不照 spec 補回；條款原文點欄頭商品名稱打開（`bc68d09`） |
| 2026-12-11 | spec 開頭：「還不是 README 變更文件，不要照 CLAUDE.md 規則 1 直接整合或實作」，最後有 9 個待確認 | 使用者 2026-12-11 明確要求照 spec 實作 | 照做；9 個待確認用工程預設（`docs/plan-比較表.md` 第 3 節），README 第 8 節列為待決定。spec 檔名不是 `README變更_…` 格式，整合後照樣搬到 `docs/changes/`（檔名不改） |
| 2026-12-11 | spec：每個數字標來源，含「模擬」「假設」 | README R2「網站只顯示真實資料，沒有真實來源的地方留空」 | 新增 R20：比較表的模擬與假設數字一定要標示（斜體＋標籤，匯出也寫），當成 R2 在比較表的例外；後收費用沒有資料就照 R2 寫「條款未載明」，不模擬 |
| 2026-12-11 | spec：逐年解約費率、佣金率逐年 | `real-data.js` 只有解約費用上限 `surrMax`、前置費用 `premCharge`；沒有逐年表、沒有佣金、沒有管理費（`fees.admin` 376 張全是「—」） | 第 1 年＝條款的上限（條款），第 2 年起模擬（依商品編號固定種子，3–8 年遞減）；佣金率用依繳費方式的假設表；之後有條款附表的真值時取代 |
| 2026-12-12 | F65、CLAUDE.md 規則 4：舊鍵不刪 | 使用者要求拿掉自訂分類與分享 | 前端不再讀寫 `radar-compare-cats-v1` 與同步集合 `compare_cats`；伺服器仍收、舊資料不刪，文件標停用。舊連結的 `rule=`、`cat=` 會被忽略，商品照樣顯示 |
| 2026-12-11 | spec：表頭或頁尾列出取位規則；比較表上看得到相似規則 | 使用者 2026-12-11：介面要美觀，不要加任何小字、副標題、extra notes | 取位規則、來源、公式放在點格子的側邊面板與「取位與來源」面板、匯出檔與列印頁尾；相似規則顯示成工具列上的選單（不是說明文字） |
| 2026-12-11 | spec 實作決策：產生比較表資料做成一個共用函式，網頁、agent、匯出都呼叫 | 網頁是不打包的 `<script>`，agent 是 Node ESM | `js/compare-core.js` 不用 import／export，掛在 `globalThis.CompareCore`；瀏覽器用 `<script>`、Node 用 side-effect import。頁面經 `js/api.js` 的 `API.compareTable` 呼叫它（R8） |
| 2026-12-11 | 計畫步驟 2：`API.compareRules` | 相似規則的名稱與條件就在 `CompareCore.RULES`，網頁直接讀 | 沒做 `API.compareRules`；另加 `API.fundsTable`、`API.compareCatalog`（挑商品清單）、`API.compareExport`（Excel 工作表） |
| 2026-12-11 | spec 使用情境 37：「只看解約費用」 | README F66 驗收只寫「只看差異」 | 小助手把「只看〈欄位〉」當成跳到那一列（逐年的順便展開、閃一下），「只看差異」才是切換只看差異；沒有做「只顯示某一組欄位」的篩選 |
| 2026-12-11 | F66 範例「把我們的美元利變跟國泰、富邦同類的拉出來比」 | `real-data.js` 裡法巴沒有美元利變（險種 `usd`）商品 | 照資料打開國泰、富邦的同類商品，小助手另外說「法巴人壽沒有這類商品」，不硬塞其他險種的法巴商品（README 明確不做跨險種比較） |
| 2026-12-12 | `docs/spec-比較表功能.md`「點一下跳到 PDF」：條款頁碼從知識庫 `clause_chunks` 的 `page_start` 找 | 這台電腦沒有知識庫（`kb/data/`）；條款 PDF 都在官網公開 | 直接下載條款 PDF 解析（`tools/extract_clauses.mjs`），頁碼與逐年費率預先寫進 `data/clauses/clauses.json`；有知識庫的電腦之後可以改用知識庫，格式不變 |
| 2026-11-27 | 後端有 Supabase＋FastAPI 規劃，現況【待確認】 | 沒有接：`js/api.js` 是 `USE_MOCK: true`，`FASTAPI_BASE` 等設定是空的；帳號改用 Upstash Redis 實作 | README F27 標「未完成」，列入待決定 |
| 2026-11-27 | 報告中心（中英週報、匯出 PPT／Excel）、商品機會雷達是主要功能 | 2026-10-25 從介面移除；`R.exportPPTX` 與 `real-db.js` 的週報資料還在，但沒有入口；Excel 匯出仍在市場數據與 AI 研究助理 | README F21、F22 標「已移除」 |
| 2026-11-27 | 商品與公司數量請從資料檔統計 | `real-data.js`（快照 2026-10-26）：376 張商品、13 家公司（法巴 135 張） | 寫進 README 第 3 節 |
| 2026-11-27 | demo 主線從「安聯推出首張分紅保單」警示開始 | 網站只顯示真實資料後，這則模擬警示已不在資料裡；現行導覽步驟不同 | README 第 2 節照背景寫，並註明現況，列為【待確認】 |
| 2026-11-27 | 銀行銷量與客群輪廓是模擬資料 | 模擬 CSV 還在 `mock_data/`，但 `real-db.js` 把 `bank_sales`、`customer_segments` 清空，網站不顯示 | README F23 標「未完成」 |
| 2026-11-27 | 每日爬蟲，launchd 排程 | 最後一次自動更新 commit 是 2026-10-26 | README F20 標「已完成」，排程是否還在跑列為【待確認】 |
| 2026-11-27 | 初始化指令寫「至少有 `backend-spec.md`、`auth-spec.md`」 | 兩份在 `docs/` | 照實際位置連結 |
| 2026-11-27 | `Claude協作流程.md` 寫初始化指令在 `claude/` 資料夾 | 在 repo 根目錄，而且有一份內容相同的 `(1)` 副本 | 不移動；Brian 同意後刪掉 `(1)` 副本，其餘一起 commit |
| 2026-11-27 | `js/roles.js` 檔頭寫「首頁依 `ROLE_CONFIG[role].widgets` 排版」、`js/api.js` 檔頭寫「所有頁面只能呼叫 `window.API`」 | 首頁 `js/home.js` 直接讀 `R.allNews`、`R.collab`，沒有呼叫 `API.getHome`，也沒用 `widgets`；只有 `js/pages.js`、`js/components.js` 經過 `window.API` | 以程式為準：README R8 改成只約束 `js/pages.js`、`js/components.js`；ARCHITECTURE 照實寫；註解沒改，列入待辦 |
| 2026-12-02 | ballast-server F55：「登入 cookie 在 https 下加 `Secure`；有檢查來源（Origin／CORS）的地方，允許的來源加入伺服器網址（`ALLOWED_ORIGINS`）」 | 登入**不用 cookie**：`auth.js` 把 token 存在 localStorage／sessionStorage、用 `Authorization: Bearer` 帶；程式裡沒有 `Set-Cookie`，也沒有檢查 Origin 的地方 | 不加 `ALLOWED_ORIGINS`（沒有對象）；只做 `TRUST_PROXY=1` 時信任 `X-Forwarded-Proto`／`-Host`（處理函式看到對外的 https 網址）。SV04 改成測「代理標頭的信任與否」與「登入回應沒有 `Set-Cookie`」 |
| 2026-12-02 | ballast-server F57：「如果依賴 Blob 的上傳完成回呼，改成前端呼叫自己的 API」（推論） | F29 沒有用回呼：瀏覽器拿 `api/files.js` 的權杖直接上傳，中繼資料經同步 API 寫回 | 程式不用改；部署後實測兩邊互傳 |
| 2026-12-02 | ballast-server 第 6 節第 6 步：伺服器 `.env` 填 `HOST=0.0.0.0` | `deploy/server/compose.yml` 的 `environment` 已經固定 `HOST=0.0.0.0`（優先於 `env_file`） | `.env` 的 `HOST` 可以留空；`部署說明.md` 照這樣寫 |
| 2026-12-02 | ballast-server F54：「舊容器在新的起來之前不刪」 | 單一容器的 compose 沒辦法「新的 healthy 才關舊的」（要另外的代理或第二個容器） | 先 `build` 再 `up -d`：建置失敗時舊容器照常跑（做好的定義的情境）；建置成功但新容器起不來時網站會停，腳本以代碼 1 結束並說明。記在計畫的限制 |
| 2026-12-02 | ballast-server F52：`HOST` 預設 `127.0.0.1`（伺服器版） | `npm run dev` 原本聽所有網路介面（同一個區網的人連得到，也連得到本機 `kb/data/`） | 共用 `server/app.js` 後兩邊都預設只聽 `127.0.0.1`；本機要讓別台連時設 `HOST=0.0.0.0` |
| 2026-12-02 | CLAUDE.md 第 4 條：既有檔名、資料夾名不改名 | Brian 要求整理檔案：處理完的變更文件搬進 `docs/changes/` | 第 4 條是為了不讓編號與引用失效：搬的是處理完的紀錄文件，檔名不改，只換資料夾，引用的路徑一起改；程式、測試、資料鍵不動 |
| 2026-11-27 | 第三份 F43：「工具結果包在資料區再交給模型」、F45 skill「不能新增工具、不能擴權」 | `use_skill` 載入的是 repo 裡自己寫的 SKILL.md，不是外部內容 | `use_skill` 的結果不包資料區（它是做法說明，要照做）；其他工具結果一律包。載入 skill 後工具範圍縮小到 skill 的 `tools`，也不再提供 `use_skill`（一次執行只用一個 skill） |
| 2026-11-27 | 第三份 F50：「每個數字要出現在這次的工具結果或原文」 | 條列序號（1. 2. 3.）、「3 家」這類小數量也是數字，全部要求會大量誤報 | 個位數整數不查，百分比一律查（工程預設）；記在 `api/_agent/verify.js` 檔頭，評測（F50）時再看誤報與漏報 |
| 2026-11-27 | 第三份第 3 節：知識庫只讀爬蟲 `intel.db` | 爬蟲 RSS 只有最新幾十則，`intel.db` 沒有 10 月的舊新聞；網站的 `real-data.js` 有 | 知識庫加第二個來源 `real-data.js`（舊新聞照原文網址抓全文）；同一則兩邊都有時用 `intel.db` 的內容、`real-data.js` 的網站編號 |
| 2026-11-27 | 第三份 F39：知識卡由 AI 整理（沒寫怎麼呼叫） | F42「所有模型呼叫都經過同一個出口」 | `kb/cards.py` 呼叫本機 `npm run dev` 的 `/api/ai`，不在 Python 直接呼叫供應商；沒開時跳過、下次補 |
| 2026-11-27 | 第三份 F42：推論「Gemini、Groq、Ollama 都有 OpenAI 相容介面，可以寫一個共用的客戶端」 | 實測 Gemini、Groq 的相容介面可用；Gemini 3 的工具呼叫要把 `thought_signature` 帶回下一輪，不然 400。Ollama 既有程式用原生 `/api/chat`（也支援工具） | Gemini、Groq 共用 OpenAI 相容客戶端（帶回 `extra_content`）；Ollama 維持原生介面，訊息格式在 `providers.js` 轉換 |
| 2026-11-27 | 第三份 F42：「依 `AI_PROVIDERS` 順序」 | 沒設 `AI_PROVIDERS` 時要有預設；正式網站現在只有 Ollama 金鑰 | 沒設時 gemini,groq,ollama,anthropic，只用有金鑰的：只有 Ollama 金鑰時跟改版前一樣，填了 Gemini 金鑰就用 Gemini（符合做好的定義） |
| 2026-11-27 | 第三份 F42：「遇到 429 或錯誤自動換下一個」 | 已經串流出一半文字才出錯時，換下一家會讓畫面上的文字重複 | 只有還沒送出任何文字時才換；送出後出錯就回錯誤（跟以前一樣讓使用者重試） |
| 2026-11-27 | 第三份 F42：「記錄供應商、模型、token、耗時，餵給後台 AI 用量（F16）」 | 後台 AI 用量是每個瀏覽器自己統計（`S.ai`），伺服器沒有存用量 | 伺服器把這些資訊放在串流最後一行，前端記進 `S.ai.byProvider` 顯示；伺服器端只寫 log（Vercel Function log），不另外存 |
| 2026-11-27 | 第三份第 6 節：不需要網路的測試「加進 CLAUDE.md 第 6 條」；F36：「寫進 CLAUDE.md 規則」 | CLAUDE.md 第 6 條是 commit 前要跑的指令 | `test_env.mjs` 加進第 6 條；不讀 `.env` 的規則新增為第 7 條，既有編號不動 |
| 2026-11-27 | 第二份 F35 的紀錄寫「`.env.example` 列出全部 14 個環境變數」 | 實際列了 12 個（14 是把 Vercel 自動提供的 `VERCEL`、`VERCEL_GIT_COMMIT_SHA` 也算進去） | 第三份 F36 合併後是 25 個：F35 的 12 個＋第三份 10 個＋程式已在用但沒列的 `OLLAMA_MODEL_TRANSLATE`、`ACCT_MEMORY`、`PORT`；ARCHITECTURE 的數字一起改 |
| 2026-11-27 | 第三份 F36 的名稱表只列 AI 與知識庫 | `.env` 也是本機開發讀的檔，帳號、Blob 的名稱（`KV_REST_API_URL`、`AUTH_SECRET`、`BLOB_READ_WRITE_TOKEN`）也會被讀 | `.env` 與 `.env.example` 名稱一致，都列；說明寫「本機通常留空（填了本機就會連到正式資料庫）」 |
| 2026-11-27 | 第三份 F36：「`kb/` 的 Python 程式讀同一個 `.env`」 | `kb/` 還不存在 | F37 建 `kb/config.py` 時做（自己解析 `.env`，不印值），計畫第 4 節 |
| 2026-11-27 | 第三份 F41：讀 SQLite 用 `node:sqlite` 或 Python 小服務，由 Claude Code 決定（推論，先確認 FTS5 trigram 可用） | 實測 Node 24.14.1 的 `node:sqlite` 可以建 trigram 表並查中文 | 用 `node:sqlite`，`dev-server.js` 一個程序就好；它在 Node 24 仍是實驗性、會印警告，記在計畫的限制 |
| 2026-11-27 | 第二份 F33：沒有 `VERCEL_GIT_COMMIT_SHA` 時回 `"dev"` | 用 `npx vercel deploy` 從本機部署（Aaron 的專案）也沒有這個變數，回 `"dev"` 會被誤認成本機開發 | 加一種情況：在 Vercel 上（`VERCEL=1`）但沒有 commit 資訊時回 `"cli"`；本機仍回 `"dev"`，DP01、DP02 照文件的條件測 |
| 2026-11-27 | 第二份 F35：「README、`部署說明.md`、ARCHITECTURE 的正式網址改成 Brian 的」 | `docs/changes/README變更_20261127_聊天與檔案同步.md` 也寫了 Aaron 的網址 | 變更文件是當時的紀錄，不改；`git grep taupe` 剩下的是備份網址的說明、`.env.example` 的切換提示、`tools/check_deploy.mjs` 的備份網址，以及這份紀錄 |
| 2026-11-27 | README 變更第 2 節：先在線上網站重現（兩個瀏覽器、看 Vercel Function log） | 線上登入示範帳號被 Claude Code 的權限擋下，Vercel log 也沒有權限 | 改在本機用真的 `api/sync.js`＋記憶體資料庫重現，原因 1、2 都成立；線上 log 留到部署後驗證（下一步 2） |
| 2026-11-27 | README 變更第 6 節：前端「可能需要 `@vercel/blob` 的 client upload」 | Vercel Function 的請求上限是 4.5MB，10MB 的檔案不能經過 Function 轉傳 | 瀏覽器用 jsdelivr 的 `@vercel/blob@2.9.0/client/+esm` 直接傳到 Blob，`api/files.js` 只發權杖；維持不需要打包工具。CDN 的 client 只確認過能下載與匯出 `put`，還沒在真的 Blob 上試 |
| 2026-11-27 | F29：「前端不再把檔案內容寫進 localStorage 或 IndexedDB」 | 本機模式（沒設資料庫）沒有伺服器可以放檔案 | 照 README 變更「本機模式維持原本行為（R5）」：只有伺服器帳號模式改用雲端；本機模式仍用 data URL 與 IndexedDB。R12 加註 |
| 2026-11-27 | F31：搬移「這台電腦還沒上傳的檔案和訊息」 | 伺服器上已有的舊紀錄（含 data URL）只有上傳者的瀏覽器有內容 | 伺服器回應一律拿掉 `b64`；上傳者下次登入時搬到雲端。搬之前別人看得到檔名，但下載處顯示「還沒搬到雲端」。Blob 路徑固定為 `scope/編號/檔名`，重跑或別台電腦再搬都會覆蓋同一份 |
| 2026-11-27 | 初始化指令的 ARCHITECTURE 規格（樹狀到第二層、只列重要檔案） | Brian 後來給的新版規格要列出每個檔案、每個欄位 | 以新版為準重寫 ARCHITECTURE，並同步 `Claude協作流程.md` |

## 待辦

初始化時發現、但這次沒改的問題（這次只新增文件和檢查）：

- [ ] **示範帳號公開可登入**：預設密碼 `cardif2026` 寫在 `api/acct.js` 與 `部署說明.md`，正式網址上任何人都能用 `exec@radar.demo`（管理員）登入。複賽影片與公開展示前要決定要不要換密碼。
- [ ] **`assets/library/` 沒有權限控管**：任何知道網址的人都能下載。現在是模擬檔案；放真實檔案前要改成登入後才能取得。
- [ ] `data-live.js`、`live.js` 沒有被 `index.html` 載入（舊版爬蟲 Market-Insight-Platform 的匯出），是停用的程式。依規則不刪不改名，要不要標停用或移除請決定。
- [ ] `R.exportPPTX`（`core.js`）與 `real-db.js` 的週報在報告中心移除後沒有入口；（`views-intel.js` 的 `heat` 註解 2026-12-12 已改；`R.heat` 也沒有呼叫端。）
- [ ] `部署說明.md` 部分過時：仍以 Claude 為主要模型、`ANTHROPIC_API_KEY` 為必要步驟、費用估算用 Claude 價格；現在 Ollama Cloud 優先。
- [x] `.env.example` 只列 `OLLAMA_API_KEY`、`ACCESS_CODE`：2026-11-27 補齊（F35、F36），現在 25 個名稱。
- [ ] 每日自動更新（爬蟲 repo 的 `update_radar.py`）還沒串 `node tools/translate-data.mjs`，新資料不會自動有英文。
- [x] 聊天室附件只存在傳送者的電腦（IndexedDB），別人打不開：2026-11-27 改存雲端（F29），線上要等 Vercel Blob 開好。
- [ ] Vercel Blob 還沒開（加在 Brian 的專案）；開好後要在線上驗證 Blob 模式的上傳（CDN 的 client `put`）、PDF 預覽（跨網域 iframe）、下載。
- [ ] 檔案網址是公開的（`access: public`），簡報的「限制與風險」要寫；正式版要改私有儲存＋限時連結。
- [ ] **切換到 Brian 的 Vercel 專案**（要 Brian 在控制台做，清單見 `部署說明.md`）：跟 Aaron 私訊要環境變數的名稱和值。
- [ ] **爬蟲 repo（jousinliAaron1224/Market-Insight-Platform）要配合改**：每日自動更新現在會 `vercel deploy` 到 Aaron 的專案（`config/sources.yaml` 的 `radar.vercel_deploy: true`），`.env.example` 的 `AI_PROXY_URL` 也指向 Aaron 的網址。切換後要改（做法見 README 待決定「爬蟲每日更新的 `real-data.js` 怎麼上線」）。最後一次自動更新是 2026-10-26，排程可能已經沒在跑。
- [x] ~~隊友的 commit 只有 Brian push 或按 Redeploy 時才會上線（Hobby 方案）~~ 2026-12-11、12 實測隊友的 commit 也自動部署。
- [ ] `tools/test_files.mjs` 沒有測 IndexedDB 附件的搬移（Node 沒有 IndexedDB），要在瀏覽器手動測一次。
- [ ] `api/sync.js` 的 `pull()` 每次仍讀出所有集合（`hgetall`），伺服器上舊的大型 `library_uploads`（含 b64）在搬移前還是會被讀出來再丟掉；資料量變大時要改成依版本號索引。
- [ ] 模型抽象層：`api/ai.js` 的 Ollama 網址寫死為 `https://ollama.com/api/chat`，要換成地端模型還不行。
- [ ] 沒有 CI；目前靠 CLAUDE.md 規則在 commit 前手動執行（2026-12-12 加了 `npm test`，一次跑完）。
- [x] （2026-12-12 已改）「資料庫」已改名「檔案」，但 `js/library.js`、`js/library-data.js`、`mock_data/README.md`、`部署說明.md` 的說明文字還寫「資料庫頁」。
- [ ] 首頁改版後沒在用的程式：`API.getHome`（`js/api.js`、`real-db.js` 覆寫）、`ROLE_CONFIG[role].widgets`（`js/roles.js`），以及 `js/components.js` 裡 `renderKpis`、`renderBattlefields`、`renderHandoffBoard`、`renderAiReport`、`renderStack100`、`renderHBar`、`renderRangeChart`、`renderLineChart`、`renderMockBanner` 等沒有頁面呼叫；`js/api.js` 的檔頭說明跟現況不符（`js/roles.js` 的 2026-12-12 已改）。要不要標停用請決定。
- [ ] `views-system.js` 檔頭還寫「M 團隊協作」，實際在 `js/collab.js`。
- [ ] `scripts/check_architecture.py` 只看 git 追蹤的檔案，新檔案要先 `git add` 才會被檢查到。
- [x] `.gitignore` 有重複的 `.env` 規則（不影響功能）：2026-12-12 已合併。
- [ ] `package.json` 的 `engines` 寫 Node ≥20（伺服器版的映像用 Node 24），但 `npm run dev` 的 `--env-file-if-exists` 要 Node ≥22.9，F41 的 `node:sqlite` 要 ≥22.13（推論，依 Node 版本紀錄）；做 F41 時一起改。
- [ ] **ballast repo 要配合改**（不從這個 repo 改，提醒 Brian）：`docs/server.md` 的已佔用 port 加 `127.0.0.1:3200`（product-intel-radar）與 tailnet HTTPS `9443`；README 第 11 節「其他專案要不要放這台」改成「已決定：可以，2026-12-02 放了 product-intel-radar」。
- [ ] Tailscale 存取規則：隊友加入 tailnet 時，grants 要加 `tcp:9443`（Brian 在 Tailscale 網站操作）。
- [ ] ballast-server 重開機測試（Brian 同意時才做）：`sudo reboot` 後網站自己回來。
- [ ] 本機 Ollama＋`bge-m3` 還沒裝（知識庫的向量檢索要用）；`.env` 金鑰與爬蟲資料已經有了（2026-11-28）。
- [ ] 爬蟲的條款解析把附表併成一段、用第一個附表的標題命名，知識庫的出處標題因此不準（例如費用表標成「完全失能表」）；要改的話在爬蟲 repo 的 `parsers/clause_pdf.py`（README 明確不做：不改爬蟲 repo，要做先跟 Brian 確認）。
- [ ] 富邦的條款這次沒抓到（爬蟲 `company_fubon_products` 出錯），知識庫沒有富邦條款。
- [x] 根目錄的 `初始化指令_市場數據整合系統 (1).md` 是重複副本：2026-11-27 已刪除。
