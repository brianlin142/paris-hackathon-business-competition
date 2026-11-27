---
name: brief
description: 市場快報／週報：整理一段期間（預設資料快照日往回 7 天）的競品動態、宣告利率異動、法規、銀行通路上架，各附出處，結尾給建議行動與負責部門。
tools: [list_news, list_regs, get_rates, find_products, get_market_series, kb_search, kb_get]
output: brief
version: 1
---
# 市場快報／週報

## 什麼時候用
使用者要「週報」「快報」「這週（這個月）市場有什麼變化」這類整理，不是單一問題。

## 步驟
1. 決定期間：使用者有指定就照指定；沒有就用資料快照日期往回 7 天（系統提示有快照日期）。如果 7 天內幾乎沒有資料，改成往回 30 天，並在 headline 說明。
2. 依序查（每項至少查一次）：
   - 競品動態：`list_news`（`since` 設期間起點；類別「公司策略」「競品新商品」）。
   - 宣告利率異動：`get_rates`（看 moves、movers、median_trend）。
   - 法規：`list_regs`（`since` 設期間起點）。
   - 銀行通路上架：`list_news`（類別「通路動態」）。
   - 需要細節時用 `kb_search`（只在本機版）。
3. 每一段整理 1–5 點，每點一句、句尾加出處編號（[N…]、[G…]、[M-rates]、[P…]）。沒有資料的段落寫一點「期間內沒有相關資料」，不要硬湊。
4. 結尾 2–4 個建議行動，每個寫建議負責部門（例如 商品開發、精算、行銷、通路、法遵、投資型商品）。

## 輸出格式（只回 JSON）
```json
{"period": {"from": "YYYY-MM-DD", "to": "YYYY-MM-DD"}, "headline": "一句話總結",
 "sections": [{"title": "競品動態", "items": ["… [N500]"]}, {"title": "宣告利率異動", "items": ["… [M-rates]"]}, {"title": "法規", "items": ["… [G100]"]}, {"title": "銀行通路上架", "items": ["… [N900]"]}],
 "actions": [{"action": "建議做什麼", "owner": "負責部門"}]}
```

## 常見錯誤
- 用今天往回算 7 天：資料快照比今天舊，會查不到東西。要用快照日期。
- 數字自己算（例如「平均調升 0.1%」）→ 查證會標黃；只寫工具結果裡有的數字。
