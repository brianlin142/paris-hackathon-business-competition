# 計畫：「商品開發」分頁接上 AI agent（F95–F108）

- 依據：[README 變更 2026-12-15](changes/README變更_20261215_商品開發AI-agent.md)（以下稱「變更文件」）、[研究報告](changes/研究報告_20261215_商品開發AI-agent.md)（題號 Q1–Q11）、[研究需求](研究需求-商品開發接AI-agent.md)。
- 時程：2026-12-22 第一階段凍結；2026-12-24 17:00 複賽收件；2027-01-19 決賽前做完第二階段。
- 做不完時的底線：P1-1 到 P1-5 做完就能 demo（試版本＋提議卡＋標記與上一步）。之後依序是 E 解釋、F 查原文、G-lite。

## 1. 使用者 2026-12-15 的決定（跟變更文件不同的地方，以這三條為準）

1. **複賽影片只展示一個最出色的功能。** 變更文件 5.1 的 demo 主線有 6 段；改成只拍「一次試好幾個版本 → 從版本表勾選套用 → 格子出現 AI 標記 → 上一步」。其他功能照做，但不進影片。
2. **agent 對草稿的改動，一律要人逐一勾選欄位、按確認。** 變更文件的 `direct`（明確的 1–2 格直接改）不做：`dev_propose_patch` 不回 `direct`，前端沒有自動套用。T32、T37 改成驗證「不會自動套用」。
3. **加上草稿存檔，簡潔、清楚、好用。** 變更文件寫「草稿只在瀏覽器記憶體，不存檔」；改成可以存在這台電腦的瀏覽器（localStorage 鍵 `radar-position-drafts-v1`），不上傳伺服器、不跟別人共用、不拿去訓練，所以公平法的「跨公司共用」風險不變。功能編號 F108。

## 2. 其他整合時的判斷

- 功能編號：F94 已被「Excel 先預覽再下載」用掉，變更文件的 F94–F106 全部往後一號，成為 F95–F107。規則 R23–R25 沒有被用過，照用。
- Anthropic 在網站的模型出口原本不支援工具呼叫（`api/_ai/providers.js` 寫「Claude 目前不支援工具」），而變更文件的白名單預設只有 `anthropic`。所以先替 Claude 補上工具呼叫；它仍然不加入其他 agent 的自動輪替（避免其他功能突然開始用付費的 Claude），只有指定 `route` 時才用。
- `docs/題庫-AI功能.md` 另外有商品開發題 D01–D32（2026-12-15 草稿，等 Brian 確認）。這次照變更文件用 PD 編號加進考卷，不動那份題庫。
- 變更文件說 T28–T33 若容易跟 `test_position.mjs` 的 T 混淆就改編號：工具測試放在 `tools/test_agent.mjs`，編號用 AT01–AT06。

## 3. 步驟與進度

| 步 | 內容 | 狀態 |
|---|---|---|
| P1-0 | 跑一次全部測試當基準；確認 `complete()` 收 `route` | 完成（`route` 已支援；基準見 PROGRESS） |
| P1-1 | 伺服器端規格定位引擎 `api/_agent/position.js`（與瀏覽器共用 `PositionCore.marketInputs()`）；T26、T27 | 完成（加 T27b：合併規則、指紋跟瀏覽器一樣） |
| P1-2 | Claude 工具呼叫；去識別化 `api/_agent/mask.js`；`runAgent` 加 `mask`、`route`、`system`；修 `picks` 寫死；`routeFor()`；AG06–AG08 | 完成 |
| P1-3 | 工具 `agent/tools/dev.js`：`dev_draft_state`、`dev_try_versions`、`dev_propose_patch`、`dev_explain`；AT01–AT06 | 完成 |
| P1-4 | skill `product_dev`、輸出格式、`api/_agent/dev.js`（`prepareDev`、`finish`）、`api/agent.js`；AG09–AG12、SK03 | 完成（禁語 T46、T47 一起做；`data/position-rule-texts.json` 空檔提前在這步建；紀錄 `[dev-agent]` 已寫） |
| P1-5 | 側欄 `js/position-agent.js`、提議卡（逐項勾選＋確認）、AI 標記、快照與上一步、草稿存檔（F108）；T34–T38 | 完成（⌘K 小助手在商品開發分頁把改規格的話轉給側欄；本機沒有 `.env`，還沒用真的模型看過） |
| P1-6 | E 與 G-lite 接上側欄；`data/position-rule-texts.json`（空檔）；Q9 必修規則 R1、R16、R17、R22、R43、R45、R47；AG13、T39–T45 | 完成（規則每條一個 commit；R45 拆出新規則 R54；T45 屬於應修的 R7，留到第二階段；`data/position-rule-texts.json` 在 P1-4 已建） |
| P1-7 | 考卷 20 題、`gradeDev()`、紀錄與開關、`docs/demo-商品開發AI-agent.md` | 完成（EV02；紀錄 `[dev-agent]` 與開關在 P1-4、P1-5 已做；考卷還沒用真的模型跑：本機沒有 `.env`） |

### 第二階段（使用者 2026-12-15 要求接著做）

順序：先做規則（不用模型、好驗證），再做要模型的 F104、F105，最後補考卷。

| 步 | 做什麼 | 狀態 |
|---|---|---|
| P2-3 | 規格定位規則 R53：第 1 年扣完費用後的可投資金額（F106）；T48、T49 | 完成 |
| P2-4 | 應修 R7、R13、R26、R30、R35、R38、R39；小修 R2、R4、R9、R12、R15、R21、R23、R24（變更文件第 8 節）；T45 與各自的測試 | 完成（應修 T45、T53–T58；小修 T59；R23 維持變額萬能、變額壽險） |
| P2-1 | 工具 `dev_enumerate`：由目標反推，程式在步距與範圍內列舉、人挑（F104）；T50–T52 | 完成（測試編號用 AT07–AT10；考卷加 PD14、PD16、PD19） |
| P2-2 | 挑毛病：`product_dev` 加 mode `review`，程式先組題庫，AI 只改寫成提問（F105） | 完成：`dev_review`（主管、法遵、通路三個角色）、`makeFinish` 拿掉對不到題庫的提問、禁語加「預測審查結果」、側欄列成編號清單、skill 第 4 版、AT11–AT13、PD47–PD50 |
| P2-5 | 考卷補齊 60 題（變更文件 9.1 格式；第 11 節明確不做的題目，預期是 refuse 或 not_found） | 完成（題目）：PD1–PD60 一句一題。`--repeat 3` 對照 9.3 要有 `ANTHROPIC_API_KEY` 才能跑，還沒跑 |
| P2-6 | 紀錄存伺服器 | 不做：等變更文件第 12 節第 4 點的決定，先照工程預設（只寫伺服器 log＋瀏覽器下載，第一階段已做） |

## 4. 工程預設（之後跟 Brian 討論）

- 預算：工具 6 次、4 萬 token、30 秒。變更文件寫 2 萬，但每一輪都重送整段對話（系統提示＋skill 約 3 千 token、先讀的草稿約 4 千），2 萬只夠兩輪，改 4 萬。
- 有禁語時立刻換成模板句，不等修正：預算或時間用完時 `runAgent` 不會再請模型修，禁語就會留在畫面上。模型修好了（修正那一輪沒有禁語），才換回模型的回話。
- 先讀草稿（`prefetch` `dev_draft_state`）：省一輪模型呼叫；算在 6 次工具裡。
- `product_dev` 不列在自動選 skill 的清單（`catalog: no`），只有商品開發分頁指定時才用。
- 白名單：`DEV_AGENT_PROVIDERS` 沒設時是 `anthropic`；Claude 用 `claude-opus-5-5`、effort `low`（側欄要快；考卷跑過再調）。
- 步距、範圍、改動成本分級、連動提示：照變更文件第 7 節，放 `PositionCore.CONFIG.dev`。
- 存檔：不設上限（每份只存起點、修改與試算條件，幾 KB）。

## 5. 限制

- 考卷要呼叫真的模型、花額度，不在每次 commit 的測試清單裡；要 Brian 在 `.env` 填好金鑰後才能跑。
- `data/position-rule-texts.json` 的條文原文要人工核對後由人填，Claude Code 不填；規則一律維持 `verified:false`。
