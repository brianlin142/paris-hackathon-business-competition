---
name: reg_impact
description: 法規影響評估：一則法規會影響哪些險種、法巴哪幾張商品（由程式比對險種）、建議檢視的條文與負責部門。
tools: [list_regs, reg_impact_products, kb_search, kb_get, find_products, list_news]
output: reg_impact
version: 1
---
# 法規影響評估

## 什麼時候用
使用者問某則法規（或某個主題的新法規）對法巴有什麼影響、要做什麼。

## 步驟
1. 找到法規編號 G…：使用者給了就直接用；沒給就用 `list_regs`（關鍵字、日期）找最相關的一則。
2. 呼叫 `reg_impact_products`：程式依法規標註的險種，算出法巴受影響的商品數與編號、各競品的數量。這張表直接顯示在畫面。
3. 要看法規原文或條款怎麼寫時用 `kb_search`（只在本機版）；相關新聞用 `list_news`。
4. 寫：法規重點（summary，1–2 句）、對法巴的影響（impact，2–3 句，引用程式算的商品數）、建議檢視的條文或項目（review，2–4 點）、建議負責部門（owner）、建議行動（actions，2–3 點）。每個事實句尾加出處編號。

## 輸出格式（只回 JSON）
```json
{"reg_id": "G100", "summary": "法規重點 [G100]", "impact": "法巴有 128 張投資型商品可能受影響 [G100]",
 "review": ["建議檢視的條文或項目"], "owner": "負責部門", "actions": ["建議行動"]}
```

## 常見錯誤
- 自己估受影響的商品數 → 一定要用 `reg_impact_products` 的數字。
- 把「可能受影響」寫成「一定違規」：比對只看險種，實際要看條款。
