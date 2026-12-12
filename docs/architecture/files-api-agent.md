# 目錄地圖：`api/`（Vercel Function）、`agent/`（工具與 skills）

> [ARCHITECTURE.md](../../ARCHITECTURE.md) 第 2 節「目錄地圖」的一部分。每個資料夾一張表，第一欄是完整路徑（資料夾以 `/` 結尾），`scripts/check_architecture.py` 靠這欄比對 git 追蹤的每個檔案；只放資料的資料夾寫一列並標 `[整批]`，程式碼不能用 `[整批]`。小節編號沿用原本的 2.x。

### 2.3 `api/`

| 路徑 | 用途 | 重點 |
|---|---|---|
| `api/` | Vercel Function，每個檔案對應一個 `/api/<名稱>` 路徑 | |
| `api/ai.js` | AI 代理 | `GET`：健康檢查 `{ ok, provider（第一家）, providers:[{id,label,model,quick,tools}], needCode, authorized, models, version, deploy }`（不含金鑰）；`POST`：`{ messages, images?, tier, model? }` → NDJSON `{"t":…}`… `{"done":true,"stop","provider","model","usage":{in,out},"ms","fallback"?}` 或 `{"error":代碼}`；`authorized()`（匯出，之後 `api/agent.js` 共用）比對 `x-access-code`；`checkMessages()` 限 40 則、40 萬字、4 張圖；模型呼叫交給 `api/_ai/providers.js` 的 `complete()` |
| `api/_ai/` | 模型出口的共用模組（底線開頭，Vercel 不當成 API 路徑） | |
| `api/_ai/providers.js` | 模型出口（F42）：所有模型呼叫都經過這裡（`plan()` 另有 `prefer`：agent 優先沿用上一輪的供應商；對話裡有別家產生的工具呼叫時跳過 Gemini，並行呼叫只要有一個帶簽章就算 Gemini 的；`backup`：同一家的短任務模型當備援、`avoid`：不再試的「供應商:模型」，F72） | `PROVIDERS`（gemini、nvidia、groq、ollama、anthropic：金鑰名稱、網址、主力／短任務模型、支不支援工具與圖片）；`order()` 依 `AI_PROVIDERS`（沒設時 gemini,nvidia,groq,ollama,anthropic）只留有金鑰的；`choices()` 可選模型（Ollama 沿用舊 id，其他家 `gemini:…`、`groq:…`）；`plan()` 這次要試的供應商與模型（使用者選的那家先試；有圖片跳過 Groq；要工具跳過 Claude）；`complete({messages,tier,images,picked,tools,onText,signal,only,route,totalMs})` 依序試，前一家 429／5xx／金鑰錯／402 額度用完／連不上／30 秒沒回應 `FIRST_BYTE_MS`，而且還沒送出文字時換下一家（`totalMs`：開始回應後整段的時限，工作台用 `CALL_MS` 60 秒，F75）；回 `{text,toolCalls,stop,provider,model,usage,ms,attempts}`；`assistantMessage()`、`toolMessage()` 組下一輪訊息（帶回 Gemini 的 `extra_content.google.thought_signature`）；錯誤訊息寫進 log 前遮掉金鑰；每次呼叫 `console.log("[ai]", …)` 記供應商、模型、token、耗時；全部失敗時，如果有一家是 429 而且說等 ≤ `MAX_RETRY_WAIT` 20 秒（`retryAfterOf()` 讀 Retry-After、Groq「try again in」、Gemini `retryDelay`），等完再試那一家一次 |
| `api/acct.js` | 帳號 API（對外 `/api/v1/...`） | 路徑：`auth/status`（回 `{ enabled, version, deploy }`）、`auth/login`、`me`（GET／PATCH）、`me/password`、`me/logins`、`users`、`admin/users`、`admin/users/{id}`（PATCH）、`admin/users/{id}/reset-password`；`ensureSeed()` 建 6 個示範帳號（預設密碼 `cardif2026`）；token 14 天；匯出 `ApiError`、`fail`、`json`、`ok`、`enabled`、`authed` 給 `api/sync.js` 用 |
| `api/sync.js` | 團隊共享 API（對外 `/api/v1/shared/...`），伺服器是正本 | `GET sync?since=<ver>&after=<集合\|編號>` → `pull()`：依（版本號、鍵）排序分批，每批最多 `PAGE_ITEMS` 500 筆或 `PAGE_BYTES` 1MB，回 `{ ver, after, more, items }`；回應用 `slim()` 拿掉舊紀錄的 `b64`（標 `legacy`）；`POST push` `{ items:[{c,id,u,d}] }` → `writeItems(uid, items)`（匯出，伺服器端也能直接呼叫）；`allowed()` 寫入檢查、`visible()` 讀取範圍；`collab_msgs`、`collab_tasks`、`library_uploads` 拒絕 data URL（400 `file_data`）；`compare_cats`（比較表的自訂分類）要有 `name` 與 `criteria`；一次最多 200 筆、每集合最多 2 萬筆；沒有刪除功能 |
| `api/files.js` | 檔案 API（對外 `/api/v1/files/...`） | `GET status` → `{ enabled, mode, max_bytes }`；`POST token` `{ id?, name, size, type, scope:"library"\|"chat" }` → Blob 模式 `{ mode, id, pathname, token, by }`、記憶體模式 `{ mode, id, pathname, upload_url, url, by }`；`POST delete` `{ id }`（只有上傳者或主管能刪「檔案」頁的上傳，連雲端檔案一起刪）；記憶體模式 `PUT put?path=`、`GET raw?path=`；`MAX_FILE` 10MB；沒設定時 503 `not_configured` |
| `api/_acct/` | 共用模組（底線開頭，Vercel 不當成 API 路徑） | |
| `api/_acct/store.js` | Redis 存取層 | `configured`、`get`、`set`、`setIfAbsent`、`hmget`、`hset`、`hgetall`、`hlen`、`incr`、`counter`；有 `KV_REST_API_URL` 時打 Upstash REST，否則用記憶體 Map；`ACCT_MEMORY=1` 時一律用記憶體（即使有設 Redis 網址） |
| `api/_acct/version.js` | 這個部署的程式版本（F33）與部署位置（F56） | `version()`：`VERCEL_GIT_COMMIT_SHA` 或 `GIT_COMMIT_SHA`（伺服器版建置時傳入）前 7 碼；在 Vercel 上但沒有 commit 資訊（CLI 部署）回 `"cli"`；都沒有回 `"dev"`；`deploy()`：`VERCEL=1` → `"vercel"`、`DEPLOY_TARGET=server` → `"server"`、其他 → `"dev"`；`api/ai.js`、`api/acct.js` 用 |
| `api/agent.js` | AI agent（F43；本機和 Vercel 都能跑，線上沒有知識庫） | `GET` → `{ ok, authorized, skills:[{name, description, output}], tools, budget, errors? }`；`POST { request（1–4000 字）, skill?, model? }`（skill `similar` 改給 `input: { kind, base, same[], text, lang? }`，經 `prepare()`，F72） → NDJSON 一行一個事件：`{type:"skill",name,by}`、`{type:"step",step,tool,args,summary,ms,error?}`、`{type:"final",skill,output,result,format_errors?,drafts?,tool_calls,rounds,tokens,ms,provider,model,refs}`、`{type:"verify",ok,numbers,numbers_ok,refs,refs_ok,flagged}` 或 `{type:"error",error}`；沒金鑰 503、團隊密碼錯 401、格式錯 400 |
| `api/_agent/` | agent 的共用模組（底線開頭，Vercel 不當成 API 路徑） | |
| `api/_agent/loop.js` | 執行迴圈（F43） | `runAgent({ request, skill, complete, registry, skills, budget, emit, signal, picked, ctx, finish, backup })`：系統提示（規則、資料區、skill 清單只有名稱與描述）→ 每輪 `complete()`（帶工具定義、`prefer` 上一輪成功的供應商）→ 工具呼叫：不在註冊表或目前 skill 不允許 → 錯誤、參數不合 schema → 錯誤、`use_skill` → 載入全文並把工具範圍縮小到 skill 的 `tools`、`readOnly:false` → 只記成草稿 `drafts`（R14）、其他 → 執行；結果包進 `<data source="tool:…">` 資料區（每個最多 `MAX_RESULT_CHARS` 8000 字，工具可以用 `maxChars` 自己訂）；`BUDGET` 工具 12 次、6 萬 token、240 秒（工程預設），超過或已查到資料後某一輪模型全部失敗 → 不給工具請模型交出結果、`result.incomplete` 寫原因；最後 `validate()` 輸出格式、`verify()` 查證；`DEFAULT_SKILL` `research`；系統提示帶今天日期與資料快照時間；最終結果所有文字欄位的【】［］統一成 [ ]（`normalizeRefs`）；查證：`research` 查 `answer`，其他格式查所有文字欄位（`textOf()`，`ids`、`reg_id`、日期、負責部門不查）；`TABLE_FROM` 指定的工具結果放進 `final.data`；工具結果帶 `ui_action` 時收集成 `final.actions`（F65，網頁照著做）；`operate` 輸出不是 JSON 時用原文當 `reply`；`ctx` 傳給每個工具（候選範圍，F72）；`finish(result, evidence)` 取代 `verify()` 做這種產出自己的查證，格式不對時先請模型重寫一次 |
| `api/_agent/skills.js` | skill 機制（F45） | `SKILLS_DIR`（`agent/skills/`）；`parse()` frontmatter；`check()`：必填 `name`、`description`、`tools`、`output`、`version`，工具要在註冊表、不能列 `use_skill`、輸出格式要存在；`loadAll()` → `{ skills, errors }`；`catalog()` 只有名稱與描述 |
| `api/_agent/schema.js` | 簡易 JSON Schema 驗證 | `validate(schema, value)` → 錯誤字串陣列（`type`、`properties`、`required`、`additionalProperties:false`、`enum`、範圍、長度、`items`） |
| `api/_agent/outputs.js` | skill 的輸出格式 | `OUTPUTS.research`：`{ not_found bool, answer str, sources str[], followups str[]（≤3） }`；`brief`：`{ period{from,to}, headline?, sections[{title, items str[]}], actions[{action, owner}] }`；`compare`：`{ ids str[2–4], conclusion, strengths[{id, items}], weaknesses[{id, items}], suggestions str[] }`；`reg_impact`：`{ reg_id, summary, impact, review str[], owner, actions str[] }`；`operate`：`{ reply str, not_found bool? }`（F65）；`similar`：`{ understood, picks[{id, reason, quote?}]（≤9）, rows[{label, cells[{id, value, quote}]}]（≤6） }`（F72）；`TABLE_FROM`：`compare` → `compare_products`、`reg_impact` → `reg_impact_products` |
| `api/_agent/verify.js` | 程式查證（F50 的查證部分，R13） | `sentences()`、`numbersIn()`（拿掉出處編號與條列序號；個位數整數不查，但百分比一律查）、`verify(answer, refs, evidence)`：出處編號要在這次工具結果的 refs、數字要在這次工具結果裡、有數字的句子要有出處 → `{ ok, numbers, numbers_ok, refs, refs_ok, flagged:[{sentence, problems}] }`；不刪句子 |
| `api/_agent/data.js` | agent 讀的網站資料 | `site()`：讀 `real-data.js` 的 `window.REAL_DATA`、套用 `js/data-fixes.js` 的更正（F73）並快取；`docs()`：讀 `data/clauses/clauses.json`、`data/prospectus/prospectus.json`、`data/compare-fields.json`（比較表工具用，F68、F76；檔案不在就是 null）；`setSite()`（測試）；`LINES` |
| `api/_agent/clauses.js` | 條款全文（F72） | 讀 `data/clauses/text.json.br`；`doc(id)`（全文、拿掉空白的版本與位置對照、每頁開頭、條號與標題）、`searchDoc()`（段落、頁碼、條號；標題對得上的條文優先）、`findQuote(id, quote)`（逐字查證，不管空白與全半形，回頁碼）、`hasText()` |
| `api/_agent/similar.js` | 相似商品工作台的準備與查證（F72） | `prepare(input)` → `{ request, ctx{kind, base, scope}, budget, backup, finish }`，輸入不對丟 `bad_request`；`BUDGET_SIMILAR` 24 次、40 萬 token、220 秒；`finish()`：範圍外的商品不收、引用原文查不到的拿掉、數字要在原文裡、「條款沒寫」要用 `rows[].terms` 加列名的關鍵詞 `labelTerms()` 在全文找不到才算（沒過的由 `loop.js` 請模型修正一次）；每格 `status` 是 `ok`、`absent`、`see`、`unverified`、`no_clause`；`numsOf()` 國字與阿拉伯數字視為一樣 |
| `api/kb.js` | 知識庫 API（F41；對外 `/api/kb/...`，只在本機版有資料） | `GET search?q=&k=&source=&company=&line=&since=` → `{ ok, mode:"hybrid"\|"keyword", note?, results:[{id, doc, path, text, site_id, url, date, page, kind, score}] }`；`GET doc?id=`（文件 key 或網站編號）→ `{ ok, doc, card, chunks }`，找不到 404；缺參數 400；團隊密碼照 `api/ai.js` 的 `authorized()`；在 Vercel 上或還沒建知識庫回 200 `{ ok:false, reason:"local_only" }` |
| `api/pdf.js` | 條款／說明書 PDF 轉送（F69；對外 `/api/pdf`，比較表的 PDF 檢視器用） | `GET ?id=P400&doc=clause\|prospectus` → `application/pdf`（`cache-control: public, s-maxage=604800`）；`target(id, doc)` 只認 `data/clauses/clauses.json`、`data/prospectus/prospectus.json` 裡 `status` 是 ok 的網址（不收任意網址；編號要是 `P` 加數字）；本機有 `data/clauses/pdf/<id>.pdf` 或說明書的 `file` 就直接讀，沒有時先看 `data/pdf-hosted.json`（F74，只收 Vercel Blob 的網址），再向保險公司網站抓（20 秒、要是 PDF、上限 4.4MB）；不在清單上 404、抓不到 502。不檢查團隊密碼（檔案本來就公開） |
| `api/_kb/` | 知識庫檢索的共用模組（底線開頭，Vercel 不當成 API 路徑） | |
| `api/_kb/search.js` | 讀 `kb/data/kb.db` 的混合檢索（跟 `kb/index.py` 同演算法，`tools/test_kb.mjs` 檢查兩邊一致） | `available()`（不在 Vercel 上、檔案存在）；`keyword()`（FTS5 trigram，≥3 字的詞；1–2 字用 LIKE；`bm25` 出處路徑權重 2）、`vector()`（cosine）、`rrf()`（k=60）、`embed()`（本機 Ollama `/api/embed`，4 秒逾時）、`search()`（關鍵字前 50＋向量前 50 → 前 k 段，預設 8、最多 30；沒有向量或 Ollama 沒開時只用關鍵字並標 `note`）、`getDoc()`、`close()`；用 Node 內建 `node:sqlite`（唯讀，第一次用到才載入）；`PER_DOC`、`PER_COMPANY_MIN`：結果多樣性規則跟 `kb/index.py` 一樣 |
| `api/_files/` | 檔案儲存的共用模組（底線開頭，Vercel 不當成 API 路徑） | |
| `api/_files/blob.js` | 檔案本體的儲存 | `mode()`（`blob`／`memory`／`null`）、`clientToken(pathname, maxBytes)`（`generateClientTokenFromReadWriteToken`：10 分鐘、不加亂數後綴、可覆蓋）、`memPut`、`memGet`、`memSize`、`remove(url, pathname)`（Blob 用 `del`） |

### 2.12 `agent/`

AI agent 的工具註冊表與 skills（F43–F46）。`api/_agent/` 是執行它們的程式。

| 路徑 | 用途 | 重點 |
|---|---|---|
| `agent/` | 工具與 skills | Vercel 部署時由 `vercel.json` 的 `includeFiles` 帶上 |
| `agent/tools/` | 工具註冊表（F44） | agent 只能呼叫這裡登記的工具 |
| `agent/tools/index.js` | 註冊表 | `TOOLS`（資料工具＋知識庫工具＋比較表工具＋條款工具＋`USE_SKILL`，共 17 個）、`REGISTRY`、`toolDefs()`；每個工具 `{ name, description, schema, readOnly, maxChars?, run(args, ctx) }` |
| `agent/tools/data.js` | 查網站結構化資料的工具（唯讀，數字由程式算） | `find_products`、`get_product`、`compare_products`（2–4 張，`differing_fields` 由程式算）、`get_rates`（最新月份分布、調升調降、7 個月中位數趨勢、調幅最大、利率最高的商品）、`get_market_series`（`premium` 保費收入或總經代碼）、`list_regs`、`list_news`；回傳都帶 `refs`（`P…`、`N…`、`G…`、`M-rates`、`M-<代碼>`、`M-premium`）；`reg_impact_products`（F48）：法規 G… 的險種（`lines`＋`affected` 對到險種代碼；「公司層級」算全部）→ 法巴在這些險種的商品數（依險種）與前 12 張編號、各競品數量 |
| `agent/tools/kb.js` | 查知識庫的工具（唯讀） | `kb_search`、`kb_get`：呼叫 `api/_kb/search.js`；線上回 `available:false`；`refs` 用網站編號，沒有的用 `K<段落編號>` |
| `agent/tools/compare.js` | 比較表工具（唯讀，F65） | `compare_table`（2–10 張，結果最長 16,000 字；呼叫 `js/compare-core.js` 的 `build`（帶 `docs()`，條款附表的逐年解約費率跟網頁一樣）／`buildFunds`，回 `compact` 版＋`refs`）、`similar_products`（`base`＋要相同的屬性 `same`，或險種、幣別、公司，F72）、`ui_action`（回 `{ui_action, message}`，不改資料：`open_compare`、`add_products`、`remove_products`、`only_diff`、`font`、`projection`、`export`、`go`；`api/_agent/loop.js` 收集成 `final.actions`，由網頁執行）。投資標的（`kind: "funds"`）的程式留著，但不寫進說明與 schema（模擬資料，F76） |
| `agent/tools/clauses.js` | 工作台的工具（唯讀，F72） | `list_candidates`（候選與結構化欄位，投資標的也用）、`search_clauses`（在候選的條款全文找詞，「甲\|乙」同義詞，每張回段落、頁碼、條號）、`read_clause`（條文目錄、一條、一頁）；範圍是 `ctx.scope`，沒有 ctx 時是全部商品 |
| `agent/skills/` | skills（F45）：每個 skill 一個資料夾、一個 `SKILL.md` | frontmatter `name`、`description`、`tools`、`output`、`version`；本文寫什麼時候用、步驟、輸出格式、常見錯誤。改本文就改 agent 的做法，不用改程式 |
| `agent/skills/research/` | 研究問答 skill（F46，預設） | |
| `agent/skills/brief/` | 市場快報／週報 skill（F47） | |
| `agent/skills/brief/SKILL.md` | 市場快報的做法 | 期間預設資料快照日往回 7 天（沒資料改 30 天）；依序查競品動態、宣告利率異動、法規、銀行上架；每點附出處；建議行動與負責部門；輸出 `brief` |
| `agent/skills/compare/` | 競品比較報告 skill（F48） | |
| `agent/skills/compare/SKILL.md` | 競品比較的做法 | 找 2–4 張商品 → `compare_products`（表由程式產生）→ 結論、優劣勢、對法巴的建議；缺資料不猜；輸出 `compare` |
| `agent/skills/operate/` | 操作網頁的小助手 skill（F65） | |
| `agent/skills/operate/SKILL.md` | 小助手的做法 | 工具 `find_products`、`similar_products`、`compare_table`、`ui_action`、`get_rates`；把口語指令拆成 `ui_action`；資料庫沒有的資料（例如同業銷量）回 `not_found: true`、說「資料庫沒有這項資料」；輸出 `operate` `{reply, not_found}` |
| `agent/skills/reg_impact/` | 法規影響評估 skill（F48） | |
| `agent/skills/reg_impact/SKILL.md` | 法規影響的做法 | 找法規 G… → `reg_impact_products`（受影響商品由程式比對）→ 重點、影響、建議檢視、負責部門、行動；輸出 `reg_impact` |
| `agent/skills/research/SKILL.md` | 研究問答的做法 | 依問題挑工具、每個事實句尾加出處編號、數字照抄不換算、查不到第一句說「資料庫中沒有相關資料」、三個追問；輸出 `research` |
| `agent/skills/similar/` | 相似商品工作台 skill（F72） | |
| `agent/skills/similar/SKILL.md` | 找相似商品的做法 | 解讀需求 → 看基準怎麼寫 → 換同義詞搜尋候選 → 挑最多 9 張 → 把同一個性質逐張並排；原文逐字照抄；輸出 `similar` |
