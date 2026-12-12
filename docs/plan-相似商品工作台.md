# 計畫：相似商品工作台（F72）

2026-12-12 使用者要求：不再依職位分相似商品，改成使用者自己定義。規格見 `docs/changes/spec-比較表功能.md`「相似商品工作台」。

## 步驟

| # | 做什麼 | 狀態 |
|---|---|---|
| 1 | 核心：`attrList()`（可以勾的屬性）、`sameAs()`（勾選篩選）、`withExtra()`（AI 讀條款那一組）；拿掉 `RULES`、`FUND_RULES`、`ruleForRole` | 完成 |
| 2 | 條款全文檔 `data/clauses/text.json.br`（`tools/clause_text.mjs`，248 份、215 KB），隨 `api/agent.js` 部署 | 完成 |
| 3 | agent 工具 `list_candidates`、`search_clauses`、`read_clause`；範圍由 `ctx.scope` 鎖在勾選結果裡 | 完成 |
| 4 | skill `similar`、輸出格式、`api/_agent/similar.js`（準備與查證） | 完成 |
| 5 | 欄頭兩個按鈕、`js/workbench.js`、投資標的分頁；拿掉「相似」選單、自訂分類、分享、同步 | 完成 |
| 6 | CP17 測試、無頭 Chrome 走完整流程（中、英文） | 完成 |
| 7 | 用真的 AI 試幾題，依結果調 `agent/skills/similar/SKILL.md`、加備援模型與修正一次 | 完成（2026-12-12，7 題；多數由 flash-lite 回答，見 PROGRESS） |

## 決定與理由

- **條款全文放進 git**：正式網站沒有知識庫（F41 只在本機），agent 讀不到條款。各家條款重複的段落很多，13 MB 用 brotli 壓完 215 KB，直接隨函式部署最簡單。條款是保險公司公開的文件，不是 R16 的 `kb/data/`。
- **勾選由程式篩、agent 只在範圍內找**：勾選是明確條件，不交給模型判斷。
- **agent 的內容由程式查證**（R13）：原文逐字比對（不管空白、全半形）、頁碼由程式找、數字要在引用的原文裡（國字與阿拉伯數字視為一樣）。「條款沒寫」沒辦法證明，照 agent 說的顯示「條款未載明」。
- **預算另外訂**：讀條款比一般問答多，工具 24 次、40 萬 token、220 秒；Vercel 上限 300 秒，留時間寫最後的答案。格式不對時請模型重寫一次。
- **結果存在瀏覽器** `radar-compare-wb-v1`（最近 20 次），網址帶 `wb=`。別人打開同一個網址看得到同一批商品，看不到「AI 讀條款」那一組。
- **舊鍵不刪**（CLAUDE.md 規則 4）：`radar-compare-cats-v1`、同步集合 `compare_cats` 標為停用，伺服器仍收，前端不再讀寫。

## 已知限制

- 128 張商品沒有條款全文（沒有條款 PDF），agent 只看得到結構化欄位。
- 投資標的是模擬資料，沒有條款，所以沒有「AI 讀條款」那一組。
- 爬蟲加了新商品，要重跑 `node tools/extract_clauses.mjs`、`node tools/clause_text.mjs` 並 commit。
