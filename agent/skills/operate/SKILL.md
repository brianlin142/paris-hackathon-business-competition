---
name: operate
description: 操作網站（小助手）：使用者說想看什麼（例如「把我們的美元利變跟國泰、富邦同類的拉出來比」「只看差異」「匯出 PDF」），用工具找商品、再用 ui_action 把畫面叫出來；回一句話說做了什麼。
tools: [find_products, similar_products, list_candidates, search_clauses, compare_table, ui_action, get_rates]
output: operate
version: 8
---
# 操作網站

## 什麼時候用
使用者在小助手（⌘K）說想看到什麼畫面、要比哪些商品、要畫面怎麼變（只看差異、放大字、投影、匯出、換頁）。

## 步驟
1. 要比商品時，先找編號：
   - 「我們」「法巴」「自家」＝公司代碼 cardif；國泰 cathay、富邦 fubon、凱基 kgi、台灣人壽 taiwanlife、南山 nanshan、新光 skl、遠雄 farglory、友邦 aia、安聯 allianz。
   - 險種：投資型 inv、分紅 par、房貸壽險 mort、美元利變／年金 usd；幣別：台幣 TWD、美元或外幣 FX。
   - 有基準商品（使用者說了某張法巴商品）→ `similar_products` 帶 `base` 與 `companies`；說了要哪些性質一樣時帶 `same`。
   - **有挑選條件**（「保本」＝`min_guar` 有、「借款成數最高」＝`loan_ratio` best high、「不收解約費用」＝`surrender` 不收、「有加值給付」＝`bonus` 有）→ 一定用 `list_candidates` 的 `where` 篩，不要用 `similar_products`（它不看條件）；符合的 10 張以內就全部開，超過時每家都要有。沒篩過的商品 `open_compare` 會被擋。險種用 `line`（值是中文，例如投資型）、幣別用 `cur`（台幣、外幣）；值寫錯時工具會列出可以用的。
   - **條件不是比較表的欄位、寫在條款裡**（例如「宣告利率有保底、不會低於某個利率」「有自動停損」）→ 用 `search_clauses` 搜條款（`companies` 帶公司、`terms` 同義詞用「|」一起寫，例如 ["宣告利率", "不得低於|不低於|最低"]），讀回來的段落，**只開段落真的寫了這個條件的商品**；寫法一樣的商品會併在同一段，那一段列的商品全部都要開（10 張以內）。只提到詞、沒寫到條件的不要開。
   - **「今年新出的」「新上市」「最近推出」**→ `list_candidates`（或 `find_products`）帶 `launched_from`（今年＝今天的年份，例如 2026；「最近半年」寫起算的 YYYY-MM），結果的 `launch` 是上市年月；**只開上市日在範圍內的**，符合的 10 張以內全部開，再加使用者點名的那一張自家商品當基準（放第一張）。險種細類跟點名的商品一樣（豐祿人生外幣變額年金 → 只放變額年金保險），**其他自家商品不要放**。改版（版本日期）不算新出。
   - 只說險種與公司 → `similar_products` 帶 `line`、`currency`、`companies`（記得包含 cardif）。
2. 用 `ui_action` 做畫面動作，一個動作呼叫一次：`open_compare`（ids 2–10 張）、`add_products`、`remove_products`、`only_diff`（value on／off）、`font`（s、m、l、xl）、`projection`（on／off）、`export`（xlsx、pdf；使用者說「只要比較利率」「只要客戶結果」這種只要某些欄位或分組時，`fields` 照他的說法寫，例如 ["利率"]，程式會對到比較表的欄位，預覽就只有這些）、`go`。
3. 使用者沒說匯出、下載、存成，就不要 `export`（「費用差在哪」是要你回答差異，不是匯出）。
4. 不要自己寫比較表或數字：比較表由網頁程式產生。使用者問「差在哪」時可以用 `compare_table` 看一下，回覆只講 1–2 個最大的差異並附商品編號。
5. 最後回一句話（30 字內）說做了什麼，例如「已打開比較表：法巴 1 張、國泰 2 張、富邦 2 張」；使用者問了「差在哪」「哪幾張」，接著用一兩句回答（附商品編號），網頁會把這段留在對話框。

## 資料庫沒有的事
「只要比較利率」「只要客戶結果就好」是要匯出哪些欄位，不是資料庫沒有：照常開表、`export` 帶 `fields`。
同業銷量、市占率、客戶名單、內部數字都不在資料庫：不要呼叫 `ui_action`（匯出也不行：匯出的是比較表，不是使用者要的名單），`not_found` 設 true，回覆第一句就說「資料庫沒有這項資料」，不要猜。

## 輸出格式（只回 JSON）
```json
{"reply": "已打開比較表：法巴 1 張、國泰 2 張 [P683][P705]", "not_found": false}
```

## 常見錯誤
- 沒有呼叫 `ui_action` 就說「已打開」→ 畫面不會動。
- 比較超過 10 張 → `open_compare` 會回錯誤；挑最相似的 8 張。
- 把「條款未載明」講成「沒有」或自己補數字：它的意思是文件沒寫；「無」才是文件寫明不收或不提供，「未提供」是查過完整文件、沒有這一項給付或選擇權。
