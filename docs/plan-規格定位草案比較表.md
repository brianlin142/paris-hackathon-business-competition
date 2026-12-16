# 計畫：規格定位草案存檔與「原版＋草案」比較表（F125–F130）

依據：[docs/changes/README變更_20261215_規格定位草案比較表.md](changes/README變更_20261215_規格定位草案比較表.md)（Chris 2026-12-15 逐題決定）。

> 編號：變更文件寫「從 F124 起」，但 F124 已經是「商品開發：自己填試算條件」（commit `e93ec2d`），所以全部往後一號：文件的 F124→**F125**、F125→**F126**、F126→**F127**、F127→**F128**、F128→**F129**、F129→**F130**。新原則是 **R26**（README 第 5 節原本到 R25）。

## 1. 要做什麼

在「商品開發」分頁從一張現有商品（原版）開始改規格，按「儲存當前草稿」存成草案A、B、C…；「管理草稿」視窗勾選同一個原版的幾份草案，按「建立比較表」，比較表就是「原版＋草案A＋草案B…」並排：草案欄淺黃、改過的格子深黃粗體。草案只存在這台電腦的瀏覽器，可以匯出、匯入草稿檔。草案不進任何市場計算。

## 2. 步驟與檔案

| # | 步驟 | 檔案 | 測試 |
|---|---|---|---|
| 1 | 存檔資料層（純函式）：字母計數器、舊資料補字母、未檢測到更動、改名、刪除與復原、匯出入格式 | 新檔 `js/position-drafts.js`（`window.PositionDrafts`） | T69 |
| 2 | 上一步／下一步（F128）：`S.ai.redo`、`SNAPS = 50`、快捷鍵；試算條件、開啟草案、回到原版都算一步 | `js/position.js` | T35、T63、T64 |
| 3 | 按鈕列整理（F130）：拿掉看影響（`openImpact` 刪除，`PositionCore.impact()` 照舊給 `positionImpact` 用）、版本（`snapsMenu`／`jump`）、草稿存檔下拉（`draftsMenu`）；還原→回到原版；放進比較表→加入比較表 | `js/position.js`、`js/i18n-en.js` | T62 |
| 4 | 儲存當前草稿（F125）＋右下角提示（`R.toast`，帶「管理草稿」） | `js/position.js` | T37 |
| 5 | 管理草稿視窗（F126）＋匯出入（F129） | `js/position.js`、`index.html`（`.pt-mg*` 樣式） | T65–T68 |
| 6 | 欄位對照與 `draft:` 欄（F127）：`API.compareDraftTable`、`PositionDrafts.addColumns`、比較表畫草案欄、「加入」的「我的草案」、在規格定位開啟、Excel 底色、小助手 | `js/api.js`、`js/compare-core.js`（`build` 的 `min`、`keepSame`；匯出底色）、`js/compare.js`、`core.js`（`buildXLSX` 的 `fill`）、`js/assistant.js`、`api/_agent/operate.js`、`index.html` | T70、T71、CP41–CP43、test_agent 小助手草案 |
| 7 | 測試、實際打開網站走一次驗收（變更文件第 10 節） | `tools/test_position.mjs`、`tools/test_compare.mjs`、`tools/test_agent.mjs` | 全部 |

## 3. 設計

### 3.1 存檔庫（localStorage `radar-position-drafts-v1`，鍵名不改）

```json
{ "version": 2, "drafts": [ { "id": "d…", "name": "草案A", "letter": "A", "at": "ISO 時間", "type": "VA", "base_id": "P402", "patch": {}, "scenario": {} } ], "next_letter": { "P402": 1, "_blank": 0 } }
```

- 組＝`base_id`；空白起點是 `_blank`（分組標題「空白草稿」）。字母＝`max(next_letter[組], 這組最大字母＋1)`，刪除不倒退。
- F108 的舊格式是陣列：`parse()` 讀進來時依存檔時間舊到新補字母，名稱保留。
- 未檢測到更動：`patch` 是空的，或 `patch`＋`scenario` 跟這組最新（存檔時間最晚）的一份完全一樣（鍵排序後比）。

### 3.2 比較表的草案欄

- 網址 `#compare?ids=P402,draft:<id>,draft:<id>`；`compare.js` 看到 `draft:` 就呼叫 `API.compareDraftTable(ids, 這台的草案, …)`。
- 原版只有 1 張真實商品也要能建表：`CompareCore.build(…, { min: 1, keepSame: true })`（`keepSame`：「每張都一樣就整列不出現」的列也留著，不然草案改了最低身故保證會看不到）。
- 每個草案欄：`base = PositionCore.draftFrom(原版)`、`after = applyPatch(base, patch)`；比較表每一列用 `PositionDrafts.MAP`（比較表列 key → 規格定位的格子與費用表）判斷改過沒有：
  - 改過：寫草案的值（`textOf()`），`source.kind = "draft"`（草案自填），`draft: "changed"`；草稿空白寫「未填」（`draft: "blank"`）。
  - 沒改、或比較表有規格定位沒有的列：沿用原版那一格（`draft: "same"`），畫面加「沿用原版」標籤，點了看原版的來源。
- 「標準化每年費用率（持有 1／3／5／10 年）」：放在費用組第一列，只在有草案時出現；0% 報酬、保費與幣別用各草案存檔時的 `scenario`，原版與其他真實商品用第一份草案的；跟規格定位同一個 `PositionCore.costOf`。
- 欄的順序：原版最左（不是法巴也一樣），草案依字母，讀不到的草案在草案之後，再來是使用者另外加的真實商品。

### 3.3 欄位對照（`PositionDrafts.MAP`）

| 比較表的列 | 規格定位 |
|---|---|
| 保費費用 `front_fee` | `front_load_max`＋費用表 `load` |
| 帳戶管理費 `account_fee` | `acct_by_year`＋`acct` |
| 解約費率 `surrender_schedule` | `surrender_by_year` |
| 保單維護費 `maint_fee` | `maint_fee`＋`maint`（含免收門檻） |
| 加值給付 `bonus` | `bonus`＋`bonus` |
| 最低身故保證 `min_guarantee` | `gmdb_va`、`vul_paid_minus_withdrawn_floor` |
| 身故給付型態 `death_type` | `db_types` |
| 幣別 `currency` | `currencies` |
| 繳費年期 `pay_term` | `premium_mode` |
| 最低保費／保額 `min_amount` | `min_premium` |
| 投保年齡 `issue_age` | `issue_age_max` |
| 保單借款成數 `loan_ratio` | `loan_ratio` |
| 轉換 `switch_fee` | `free_switches` |
| 最短累積期 `annuity_min_accum` | `annuity_start_year` |
| 年金化年齡 `annuity_age` | `annuity_default_age` |
| 保險期間 `coverage_end` | `coverage_end_age` |
| 部分提領 `withdrawal` | `withdrawal_min`、`withdrawal_remain` |
| 追加保費 `topup` | `topup_min` |
| 身故保證費用 `gmdb_fee` | `gmdb_fee` |
| （新增）標準化每年費用率 `draft_riy` | `riy1`、`riy10` 用的 `costOf` |

對照不到、不自己發明新列的：`load_structure`（費用型態）、`payout_method`、`rules.*`（法規檢核用的資料）、`annuity_change_days`、`loan_notice_pct`（記在 PROGRESS）。

### 3.4 小助手（F127 的最後一點）

`js/assistant.js` 的 `pageNow()` 帶 `drafts: [{ name, base, changes:[{ field, from, to }] }]`（只送改過的格子）。`api/_agent/operate.js`：`cleanPage()` 只收形狀對的；`pageNote()` 寫明「草案是使用者自己設計的方案，不是市場上的商品，不可當成市場商品描述、不可放進市場統計」；有草案時照 R24 只走白名單供應商（`routeFor()`）並去識別化（`makeMask()`，使用者改過的草案名稱也當代號登記）；白名單沒有可用的模型或含個資時，草案不送。

## 4. 工程預設（變更文件第 8 節，問 Chris）

- 草案欄淺黃 `#fffbea`、改過的格子 `#fdefb2`（CSS 變數 `--cx-draft-bg`、`--cx-draft-diff-bg`；深色主題 `#262212`／`#4a3c10`）。
- 原版＋草案的總欄數上限 10（跟比較表一樣）。
- 上一步／下一步最多 50 步。

## 附錄：既有畫面的口語文字（R26，等 Chris 看過再改）

本次新增的文字都照 R26 寫。以下是既有畫面上偏口語的文字，**還沒改**：

| 位置 | 現在的文字 | 建議 |
|---|---|---|
| 規格定位 | 草稿填的規格還太少，找不到相似商品。多填幾項就會出現。 | 已填規格不足，無法找出相似商品；請補充規格。 |
| 規格定位 | 空白是還沒決定，先不比，也不會當成「無」或 0。 | 空白表示尚未決定，不納入比較，亦不視為「無」或 0。 |
| 規格定位 | 條文還沒跟原文核對，先當提醒 | 條文尚未與原文核對，僅供提醒 |
| 規格定位 | 第 {n} 個月就因為扣費用完而停效 | 第 {n} 個月因費用扣抵而停效 |
| 規格定位 | 投資報酬率請填 -50 到 50／持有年數請填 1 到 10 | 投資報酬率須介於 -50 至 50／持有年數須介於 1 至 10 |
| 規格定位 | 已收錄 {n} 家公司，還沒收錄：{x}。 | 已收錄 {n} 家公司，尚未收錄：{x}。 |
| 規格定位 | 數字看的是在市場上的排名差多少，差越遠扣越多；選項不同就把那一項扣完。 | 數值依市場排名差距扣分，差距越大扣分越多；選項不同者該項全扣。 |
| 比較表 | 這幾張的欄位都一樣／這幾檔的欄位都一樣 | 所選商品的欄位皆相同 |
| 比較表 | 已經 10 張了，先移除幾張再加 | 已達 10 張上限，請先移除再加入 |
| 小助手 | 這張表沒有這個欄位 | 此比較表無此欄位 |
| 比較表 | 這份 PDF 沒辦法在這裡打開 | 此 PDF 無法於網站內開啟 |
| 小助手 | 這句我還不會，可以這樣說： | 無法辨識此指令，可參考以下說法： |
| 小助手 | AI 沒有回應，先照字面做了一部分 | AI 未回應，已依字面執行部分指令 |
| 工作台 | 說說你覺得什麼叫相似 | 請描述相似的條件 |
| 協作 | 還沒有訊息，打聲招呼吧 | 尚無訊息 |
| 協作 | 訊息還沒送出：{e}／還沒送到伺服器，會自動重試 | 訊息未送出：{e}／尚未送達伺服器，將自動重試 |
| 協作 | {who} 已提交，等你審核 | {who} 已提交，待審核 |
| 檔案 | 檔案儲存還沒設定，暫時不能傳附件（文字訊息照常傳送） | 檔案儲存尚未設定，暫無法傳送附件（文字訊息不受影響） |
| 帳戶 | 你還在使用預設密碼，建議盡快修改。 | 目前使用預設密碼，請盡快修改。 |
| 帳戶 | 你還沒有追蹤任何公司 | 尚未追蹤任何公司 |

（用 `grep` 掃 `t("…")` 裡的「了、吧、你、還、這張、這幾、多填…」找到的，不是完整清單；AI 回答的內容不在 R26 的範圍。）
