# 模擬資料說明（銀行銷量／客戶輪廓）

**全部都是模擬資料**（每列 `is_mock=true`），不代表法巴或任何銀行的真實業績。前端讀到 `is_mock=true` 時，要顯示「模擬資料」標籤。

重新產生（在專案根目錄執行，固定 seed，結果一致）：

1. `python3 mock_data/generate_mock.py` → 產生 4 個 CSV
2. `python3 mock_data/build_mock_db.py` → 把 CSV ＋示範事件、商品、利率等組成 `mock/mock-db.js`（前端載入用）

3. `python3 mock_data/build_library.py` → 產生「資料庫」頁的模擬內部檔案（`assets/library/`）和清單 `js/library-data.js`，只用標準函式庫

## 檔案

| 檔案 | 列數 | 欄位 |
|---|---|---|
| banks.csv | 8 | id, name, is_mock |
| self_products.csv | 8 | id, company_id, name, line, currency, launch_month, is_mock |
| bank_sales.csv | 904 | bank_id, month, line, product_id, policies, premium_twd, is_mock |
| customer_segments.csv | 8,624 | bank_id, month, line, product_id, age_band, gender, policies, avg_premium_twd, is_mock |

- 期間：2025-01 到 2026-09，以月為單位
- 金額：新台幣元，美元商品以 1 USD = 31 TWD 換算
- `line` 的列舉值：investment／participating／mortgage_term／usd_interest／annuity／health
- 已加入季節性：1 月開門紅、6 月和 12 月衝刺、2 月春節淡季
- 各險種的成長趨勢呼應公開市場資料：2026 年 1–9 月年金險年增約 98%，美元利變型約 32%

## 刻意埋的 demo 異常（後端的偵測邏輯要能抓到）

| 代號 | 銀行 | 現象 | 對應 demo 故事 | 用哪個角色看 |
|---|---|---|---|---|
| A1 | 華南銀行 | 投資型的保費占比從 2026/06 的 47.3% 降到 09 的 27.7% | 競品推出分紅保單，搶走同一批客戶 → 產生 sales_alert ＋ AI 建議動作 | 通路、行銷、主管 |
| A2 | 永豐銀行 | 2026/08 新分紅商品上市後，分紅險件數從 7 月 22 件升到 9 月 109 件 | 新品在這家銀行特別成功，可以複製到其他銀行 | 行銷、商品 PM |
| A3 | 合作金庫 | 房貸壽險件數從 2026/08 的 160 件降到 09 的 106 件（月減 34%） | 競品推出更便宜的房貸壽險 → PM 轉給精算評估 | 通路 → PM → 精算 |
| A4 | 全體 | 2026/05 高資產投資型上市後，投資型買家 60 歲以上的比例從 23.1% 升到 30.6% | 客群往高資產、退休族移動 | 通路（客戶輪廓） |

建議的偵測規則：某家銀行某個險種的保費占比，**3 個月內變動 ≥ 10 個百分點**，或件數**月增減 ≥ 30%**，就產生一則 `sales_alert` 事件。
