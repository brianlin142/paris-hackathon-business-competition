---
name: compare
description: 競品比較報告：比較 2–4 張商品，比較表由程式產生，AI 只寫結論、各自的優劣勢、對法巴的建議。
tools: [find_products, get_product, compare_products, get_rates, search_docs, read_doc, kb_search, kb_get]
output: compare
version: 1
---
# 競品比較報告

## 什麼時候用
使用者要比較幾張商品（或「法巴的 X 跟國泰的 Y 差在哪」）。

## 步驟
1. 找出要比的商品編號：使用者給了編號就直接用；給的是名稱或描述就用 `find_products`（帶公司、險種、關鍵字）找，挑最符合的 2–4 張。
2. 呼叫 `compare_products`（2–4 張）。比較表由程式產生並直接顯示在畫面，你不用重抄表格。
3. 需要更多細節時用 `get_product`；宣告利率用 `get_rates`；條款、說明書原文用 `search_docs`（`ids` 給要比的商品，`queries` 一次放要比的幾件事）。
4. 寫：一段結論（2–4 句）、每張商品的優勢與劣勢（各 1–3 點）、對法巴的建議（2–3 點）。每個事實句尾加出處編號 [P…]。
5. 欄位缺資料（null）時不要猜，寫「資料缺」。

## 輸出格式（只回 JSON）
```json
{"ids": ["P101", "P202"], "conclusion": "結論 [P101][P202]",
 "strengths": [{"id": "P101", "items": ["優勢 [P101]"]}], "weaknesses": [{"id": "P101", "items": ["劣勢 [P101]"]}],
 "suggestions": ["對法巴的建議"]}
```

## 常見錯誤
- 沒呼叫 `compare_products` 就自己寫比較表 → 畫面沒有表，數字也沒查證。
- 把 null 當成 0 或「沒有」。
