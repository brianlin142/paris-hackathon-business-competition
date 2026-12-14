# 3-1 市場數據整合系統（原「商品情報雷達」）｜後端資料與 API 規格（給後端隊友）

更新：2026/10/05　｜　狀態：初版，前後端確認後就照這份開工

## 已確定的決策
- **角色共 6 個**，名稱採用法巴的真實部門名：商品 PM（商品行銷部）／精算（精算數理部）／行銷（商品行銷部・企業創新暨公關部）／通路（業務發展部）／投資型商品（投資型商品暨通路行政部）／主管（總經理室）
- **資料存取用混合式**：單純讀列表的資料，前端直接用 supabase-js 讀資料表（RLS 設成登入者只能讀）；AI、彙總計算、上傳、爬蟲則走隊友寫的 **Python FastAPI**
- **資料庫用 Supabase**（Postgres＋Auth）。寫入只能由 FastAPI 用 service role 執行，前端不能直接寫（handoffs 例外，見下方）
- **假資料**：銀行銷量與客戶輪廓已經產生好了，放在 mock_data/ 資料夾（共 4 個 CSV ＋產生腳本＋README）

## 核心設計：所有情報都是「事件」
新聞、競品新商品、商品變動、利率調整、法規、銷量異常，全部存進 `events` 表。每個角色的首頁＝同一條事件流換個篩選條件＋這個角色專屬的小工具。前端只要做一個事件卡元件。

## 各角色的首頁與後端責任
| 角色 | 首頁功能 | 用到的資料表 | 後端要做的事 |
|---|---|---|---|
| 商品 PM | 競品動態流、規格庫＋版本差異、並排比較、法規影響、轉給精算 | events, products, product_versions, handoffs | 新聞爬蟲＋AI 打分；手工建 20–30 張競品的規格；`POST /compare` |
| 精算 | 宣告利率趨勢與異動、費用率對照、市場價格區間、交辦收件匣 | declared_rates, product_versions, premium_samples, handoffs | 宣告利率爬蟲（各公司官網）；變動超過門檻 → 產生 rate_change 事件 |
| 行銷 | 重大競品摘要（重要度 ≥ 4）、市場數據（真）、各銀行銷量（假）＋AI 解讀、週報 | events, market_stats, bank_sales, ai_reports | 匯入壽險公會統計；`/sales/summary`；CSV 上傳 |
| 通路 | 銀行上架對照、一頁比較卡（battle card）、銀行險種偏好警示、客戶輪廓 | bank_shelf, bank_sales, customer_segments, ai_reports | 偵測占比變化 → 產生 sales_alert ＋ AI 建議動作；產生 battle card |
| 投資型商品 | 競品投資標的新增／下架、類全委撥回率 | fund_lineups, events | 爬各公司官網的標的清單，並比對差異 |
| 主管 | KPI、本週 Top 5、跨部門交辦狀態、中英週報 | 全部 | 排程產生每日摘要和週報，存進 ai_reports |

**偵測規則**：某家銀行某個險種的保費占比，3 個月內變動 ≥ 10 個百分點，或件數月增減 ≥ 30% → 產生 sales_alert 事件。宣告利率變動 ≥ 0.1 個百分點 → 產生 rate_change 事件。

## 資料表
```
companies         id, name, short_name, is_self, group_name
products          id, company_id, name, line, currency, channels[], status, launch_date, end_date, source_url, is_mock
product_versions  id, product_id, captured_at, specs(jsonb), doc_url, is_mock
declared_rates    product_id, month, rate_pct, currency
premium_samples   product_id, age, gender, pay_years, sum_insured, annual_premium
fund_lineups      product_id, fund_code, fund_name, asset_class, first_seen, last_seen
events            id, type, title, summary, impact_text, impact_dir, importance(1-5), lines[], company_ids[],
                  product_ids[], roles[], sources(jsonb), detail(jsonb), ai_confidence, is_mock,
                  published_at, created_at, dedup_key(unique)
market_stats      period, metric, dimension, value, unit, source
banks             id, name, is_mock
bank_shelf        bank_id, product_id, first_seen, last_seen
bank_sales        bank_id, month, line, product_id, policies, premium_twd, is_mock
customer_segments bank_id, month, line, product_id, age_band, gender, policies, avg_premium_twd, is_mock
handoffs          id, event_id, from_role, to_role, created_by, assignee, status(open|in_progress|done), note, created_at, updated_at
ai_reports        id, kind(daily_brief|weekly|compare|sales_insight|battle_card), role, scope_key, lang, content_md,
                  sources(jsonb), model, created_at
profiles          user_id, name, role
```
- `events.roles[]`：AI 打分時順便判斷「哪些角色該看到這則」，首頁直接用 `roles @> '{pm}'` 篩選
- `handoffs`：前端可以直接 insert 和 update（RLS 限制只能改 `to_role` 是自己角色的那幾筆），省掉一支 API

## 列舉值（前後端共用）
- `line`：investment／participating／mortgage_term／usd_interest／annuity／health
- `role`：pm／actuary／marketing／channel／investment／exec／admin
- `event.type`：news／new_product／product_change／rate_change／regulation／sales_alert／fund_change
- `impact_dir`：positive／negative／neutral

## API 約定（FastAPI）
- 路徑統一用 `/api/v1/...`，欄位一律用 **snake_case**（跟 Supabase 一致）
- 成功回傳 `{ "data": ..., "meta": { "total", "next_cursor", "updated_at" } }`；失敗回傳 `{ "error": { "code", "message" } }`
- 時間用 ISO 8601 並帶 `+08:00`；金額用整數元；利率用 `rate_pct: 2.75`
- 所有 AI 產出都要帶 `sources[]`、`confidence`、`generated_at`；所有假資料都帶 `is_mock: true`
- 驗證：前端在 header 帶 `Authorization: Bearer <supabase access token>`，FastAPI 驗證 JWT 後，到 profiles 查出 role
- CORS：允許前端在 Vercel 上的網域
- 現有的 Vercel `api/ai.js` 要嘛搬進 FastAPI，要嘛暫時保留，兩邊都可以，但要統一回傳格式

### 端點（只放需要後端計算的；單純讀列表的由前端直接查資料表）
```
GET  /api/v1/home?role=pm        → { role, kpis[], highlights[], widgets{} }（highlights＝AI 挑出的 Top 5）
GET  /api/v1/products/:id        → 商品＋versions[]＋latest_specs＋相關 events
GET  /api/v1/products/:id/diff?from=&to=   → [{ field, from, to }]
POST /api/v1/compare             { product_ids: [] } → AI 比較報告（有快取）
GET  /api/v1/market/peers?line=&product_type=   同險種（可限險種細類）銷售中商品＋各自最新 specs；原本給「規格定位」用（前端 API.marketPeers）；2026-12-14 起沒有頁面使用，停用
GET  /api/v1/rates?line=         → 每張商品一條序列 [{ product_id, company_name, points[{month, rate_pct}], latest, change_pct_pt }]
GET  /api/v1/price-bands?line=   → [{ line, profile, min, median, max, self_premium, samples[] }]
GET  /api/v1/sales/summary?group_by=bank,line&from=&to=  → [{ bank_id, bank_name, line, policies, premium_twd, yoy_pct }]
GET  /api/v1/sales/trend?bank_id=&line=    → [{ month, policies, premium_twd, mom_pct }]
GET  /api/v1/banks/:id/mix?months=6        → { bank_name, series[{ month, shares{line: pct} }], alerts[] }
GET  /api/v1/customers/profile?bank_id=&line= → [{ quarter, policies, female_pct, age_pct{} }]
GET  /api/v1/funds/changes?since=          → { added[], removed[], by_asset_class{} }
POST /api/v1/sales/insight       { scope } → AI 解讀（快取在 ai_reports）
POST /api/v1/uploads/sales       multipart CSV（欄位同 bank_sales.csv）
GET  /api/v1/battle-card?self=&rival=      → 一頁比較卡（快取）
POST /api/v1/reports/generate    { kind, role, lang } → 週報／摘要
POST /api/v1/ai/chat             研究助理（回答要附 sources）
```

**回傳格式的標準答案**：前端的 `js/api.js` 在 mock 模式下已經把每支 API 的回傳結構實作出來了，後端照著 mock 版的輸出回傳，就能直接對接。

### 事件格式範例
```json
{
  "id": "evt_0192",
  "type": "new_product",
  "title": "安聯人壽推出首張分紅保單",
  "summary": "三行摘要…",
  "impact": { "text": "與法巴 2026 下半年分紅新品正面競爭", "direction": "negative", "lines": ["participating"] },
  "importance": 5,
  "roles": ["pm", "actuary", "marketing", "exec"],
  "companies": [{ "id": "allianz", "name": "安聯人壽" }],
  "product_ids": ["prd_1203"],
  "sources": [{ "title": "工商時報", "url": "https://…", "published_at": "2026-07-01T08:00:00+08:00" }],
  "ai": { "confidence": 0.82, "generated_at": "2026-07-01T09:10:00+08:00" },
  "is_mock": false
}
```

## 時程建議（初賽 11/6）
1. **第 1 週**：建好 Supabase 資料表＋匯入 mock_data；FastAPI 先讓每支 API 回傳寫死的範例 JSON → 前端可以直接開工
2. **第 2 週**：新聞爬蟲＋AI 打分寫進 events；手工建 20–30 張競品商品；宣告利率爬蟲
3. **第 3 週**：銷量彙總、警示偵測、battle card、比較報告
4. **第 4 週**：週報排程、主管首頁，然後錄 demo 影片

## 刻意不做（初賽階段）
- 條款 PDF 自動比對：改用手工建版本
- 真實客戶資料：只用去識別化後的模擬彙總資料
- AI 定價：只給「市場價格區間參考」，不給費率

## 第 2 批：帳號系統（2026/10/06 追加）
個人帳戶、密碼、登入紀錄、管理員修改部門角色與重設密碼的資料表與 API，見 `docs/auth-spec.md`（交接資料夾：`商品情報雷達_後端交接_第2批`）。前端目前把帳號資料存在瀏覽器，讀寫集中在 `auth.js` 的 `R.acct`；接上後端時只換 `R.acct` 的實作。
