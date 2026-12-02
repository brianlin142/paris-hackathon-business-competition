# 計畫：AI Ready 知識庫、AI agent 與 skills（F36–F51）

> 依據 `docs/changes/README變更_20261127_第三份_知識庫與Agent.md`（已整合進 README 第 3、5、7、8、10 節）。2026-11-27 起草。
> 標「工程預設」的數字要跟 Brian 討論；標「推論」的地方先驗證再用。

## 0. 進度

| 階段 | 功能 | 狀態 |
|---|---|---|
| 1 | F36 秘密設定檔 | **已完成**（2026-11-27）：等 Brian 在 `.env` 填金鑰 |
| 2 | F42 模型出口（Gemini、Groq、供應商順序、工具呼叫） | **已完成**（2026-11-27）：本機實測與 AG04 通過；正式網站要加 `GEMINI_API_KEY` |
| 3 | F37–F41 知識庫 | 程式與測試完成（KB01–KB05：Python 22 項、Node 18 項）；爬蟲第一輪跑完後用真資料建置 |
| 4 | F43–F45 agent 迴圈、工具、skill 機制 | **已完成**（2026-11-27）：85 項測試通過；Gemini 實測兩題通過 |
| 5 | F46–F48 skills | F46 研究問答完成；F47、F48 的 skill、輸出格式、程式渲染完成，實測卡在免費額度 |
| 6 | F50 查證與評測 | 題目由 Claude Code 擬，Brian 確認 |
| 7 | F51 介面 | **已完成**（2026-11-27，無頭 Chrome 實測） |
| 8 | F49 製圖、Excel、任務交辦 skill | 任務交辦依賴 F28（已完成） |

## 1. 已驗證的前提（2026-11-27，Brian 的電腦）

| 項目 | 結果 | 影響 |
|---|---|---|
| Node | v24.14.1；內建 `node:sqlite` 的 SQLite 3.51.2，**FTS5 trigram 可用**（實測建表＋中文 3 字查詢） | F41 用 `node:sqlite`，不另外開 Python 服務。`node:sqlite` 在 Node 24 仍標實驗性，啟動時會印一行警告 |
| Python | 3.10.7；`sqlite3` 的 SQLite 3.37.2，**FTS5 trigram 可用**（3.34 起支援） | F37–F40 只用標準函式庫就能建索引 |
| Ollama（本機） | **沒有安裝** | 向量檢索先不做；F41 照規格「Ollama 沒開時只用關鍵字檢索並標示」 |
| 爬蟲 `intel.db` | **這台電腦找不到**（Spotlight 搜不到，桌面也沒有爬蟲 repo） | 要 Brian 提供（README 第 8 節）；在那之前用測試資料 |
| `.env` | 原本不存在 | F36 新建，值全空 |
| 既有程式讀環境變數 | 全部用 `\|\|` 或真假值判斷，空字串等於沒設 | `.env` 值全空時行為不變（實測 `npm run dev`：`auth/status`、AI 轉發照舊，`/.env` 回 403） |

## 2. F36 秘密設定檔（已完成）

- `.env`（新建，不進 git，權限 600）：跟 `.env.example` 同樣 25 個名稱、同樣的說明，值全空。**Claude Code 建立後就不再讀它。**
- `.env.example`：第二份 F35 的 12 個名稱＋第三份的 10 個（`AI_PROVIDERS`、`GEMINI_API_KEY`、`GEMINI_MODEL`、`GEMINI_MODEL_QUICK`、`GROQ_API_KEY`、`GROQ_MODEL`、`OLLAMA_HOST`、`EMBED_MODEL`、`CRAWLER_DB_PATH`、`KB_DB_PATH`）＋程式已在用但沒列的 3 個（`OLLAMA_MODEL_TRANSLATE`、`ACCT_MEMORY`、`PORT`）。依用途分 6 組，每個名稱上面一行寫用途和去哪裡申請。
- `.claude/settings.json`（新建，進 git）：`permissions.deny: ["Read(./.env)"]`。
- `tools/check_env.mjs`：名稱、分組、說明從 `.env.example` 讀，`.env` 只判斷有沒有值（處理 `export`、引號、行尾註解，跟 Node `--env-file` 一致），輸出「已填／未填／缺少」，不保留也不印值。
- `tools/test_env.mjs`：EN01（git 沒追蹤 `.env`、`kb/data/`；`.gitignore` 有排除；deny 規則在）、EN02（假的 `.env` 帶 6 種寫法的值，輸出不含任何值、判斷正確），另檢查 `.env.example` 名稱不重複、都有說明、值都空、第二份與第三份的名稱都在。不讀真正的 `.env`。
- `scripts/check_architecture.py`：多檢查 `.env`、`kb/data/` 沒被追蹤（EN01、R16）。
- `.gitignore` 加 `kb/data/`；CLAUDE.md 加第 7 條（不讀 `.env`），第 6 條加 `node tools/test_env.mjs`。

## 3. F42 模型出口

- 新增 `api/_ai/providers.js`：一個 OpenAI 相容的 chat completions 客戶端（`messages`、`tools`、`stream`），三家的網址：
  - Gemini：`https://generativelanguage.googleapis.com/v1beta/openai/`（推論：Google 文件寫支援 tools 與串流，**要用真金鑰驗證**）。
  - Groq：`https://api.groq.com/openai/v1/`。
  - Ollama Cloud：沿用既有的 `/api/chat` 原生介面（它也支援 `tools`）；OpenAI 相容的 `/v1/` 是推論，驗證後再決定要不要統一。
  - Claude：沿用既有的 Anthropic SDK 呼叫。
- 順序：`AI_PROVIDERS`（例如 `gemini,groq,ollama`），只取有金鑰的；**沒設時維持現在的行為**（有 Ollama 金鑰用 Ollama，否則 Claude），所以不會影響正式網站。
- 換下一家的條件：HTTP 429、5xx、連線失敗、逾時；400（內容太長）不換。結果帶 `provider`、`model`、`usage`（token）、`ms`。前端 `R.AI.run` 把它記進後台「AI 用量」（F16，目前是每個瀏覽器自己統計），多一欄「各供應商」。
- `GET /api/ai` 健康檢查多回 `providers`（順序與各家有沒有金鑰，不含金鑰）。
- 驗證工具 `tools/probe_ai.mjs`：每家送一個很短的請求（含一個假工具），只印「能不能連、支不支援工具呼叫、串流、耗時」，不印金鑰。**Brian 填完金鑰後先跑它。**
- 測試 AG04：假的 fetch 讓第一家回 429 → 換第二家，結果標示實際供應商。

### 3.1 實測結果（2026-11-27，`tools/probe_ai.mjs`；Brian 的 `.env` 金鑰）

| 供應商 · 模型 | 串流 | 工具呼叫 | 第二輪（帶工具結果） | 備註 |
|---|---|---|---|---|
| Gemini · `gemini-3.5-flash` | ✓ | ✓ | ✓ | **主力預設** |
| Gemini · `gemini-3.1-flash-lite` | ✓ | ✓ | ✓ | **短任務預設** |
| Gemini · `gemini-flash-lite-latest` | ✓ | ✓ | ✓ | 別名，背後的模型會變，不用 |
| Gemini · `gemini-flash-latest`、`gemini-3.8-flash` | ✗ | ✗ | — | 當天 503「high demand」；等很久都不回 → 加 30 秒逾時換下一家 |
| Gemini · `gemini-2.5-flash` | ✗ | ✗ | — | 404（已下架） |
| Groq · `openai/gpt-oss-120b`、`openai/gpt-oss-20b` | ✓ | ✓ | ✓ | 免費層每分鐘 8,000 token：6 萬字的 prompt 回 413（研究助理這種長 prompt 用不了） |
| Ollama Cloud · `deepseek-v4-pro:0813`、`glm-5.3-flash` | ✗ | ✗ | — | 402「Add usage credits or subscribe」：這把金鑰的帳號沒有額度 |

- 推論驗證：Gemini 的 OpenAI 相容介面**支援 tools 與串流**，但 Gemini 3 的工具呼叫會帶 `extra_content.google.thought_signature`，下一輪要原樣送回，否則 400。`assistantMessage()` 會帶回去。
- 端對端（`npm run dev`＋真的 `POST /api/ai`）：研究助理式的問題由 Gemini 回答；用 shell 把 `GEMINI_API_KEY` 蓋成錯的值，自動換 Groq，`done` 那一行帶 `fallback: [{provider:"gemini", code:"server_auth"}]`。log 裡沒有金鑰。
- 6 萬字的 prompt：Gemini `gemini-3.5-flash` 正常（輸入 52,516 token）。

## 4. F37–F41 知識庫（`kb/`，Python 3 標準函式庫為主）

| 檔案 | 做什麼 |
|---|---|
| `kb/config.py` | 讀根目錄 `.env`（自己解析，不用 python-dotenv）；只提供值給程式，**不印值**；`--check` 只列名稱有沒有值 |
| `kb/sources.py` | 以唯讀模式（`file:...?mode=ro`）打開 `CRAWLER_DB_PATH`，讀新聞、法規、金管會、條款。**資料表名稱要等拿到 `intel.db` 才能確認**（推論：爬蟲的 `export_radar.py` 匯出 `real-data.js` 用的就是這些表） |
| `kb/fetch.py` | 抓新聞頁：同網域間隔 ≥3 秒、`urllib.robotparser`、User-Agent 沿用爬蟲；原始 HTML 快取在 `kb/data/cache/` |
| `kb/extract.py` | 抽正文：優先 `trafilatura`（推論：1.8 版起改成 Apache-2.0，**安裝時用 `pip show` 確認授權**），沒裝就用標準函式庫 `html.parser` 的簡易抽取（取 `<article>`／最長的段落群） |
| `kb/cards.py` | 知識卡：呼叫模型出口（本機 `npm run dev` 的 `/api/ai`，讓所有模型呼叫都經同一個出口），只收 JSON；程式驗證公司代碼（`real-data.js` 的公司清單）、戰場值、每個數字在原文找得到 |
| `kb/chunk.py` | 切段：新聞與法規依段落、上限約 500 字；條款依「第 N 條」切、保留頁碼；段首加出處路徑；知識卡也是一段 |
| `kb/index.py` | `kb.db` 的表：`docs`（來源編號、網站編號、網址、日期、內容雜湊、管線版本、狀態、失敗原因）、`cards`、`chunks`、`chunks_fts`（FTS5 trigram）、`vectors`（float32 陣列存 BLOB，有 Ollama 才建） |
| `kb/build.py` | `python3 -m kb.build [--stats] [--limit N] [--only news\|regs\|clauses]`：增量（來源編號＋內容雜湊＋管線版本），可重跑 |
| `kb/eval.py` | F50 的檢索評測 |
| `kb/tests/` | KB01–KB05，用測試時才產生的假 `intel.db`，不需要網路與模型 |

- trigram 的限制：少於 3 個字的查詢詞 FTS5 找不到 → 1–2 字的詞改用 `LIKE`。
- 檢索服務：`api/kb.js`＋`api/_kb/search.js`（Node，`node:sqlite` 動態載入），`dev-server.js` 加 `/api/kb/*`。在 Vercel 上（`VERCEL=1`）或 `kb.db` 不存在時回 `{ ok:false, reason:"local_only", message:"知識庫只在本機版" }`。RRF：`score = Σ 1/(60 + 名次)`。
- 新聞全文只存在 `kb/data/`（R16、README 明確不做的著作權決定）。

### 4.1 實際做法（2026-11-27）

- **爬蟲資料**：Brian 決定自己跑。爬蟲 repo clone 到 `~/Desktop/Market-Insight-Platform`（跟網站 repo 並排；兩個專案原本就這樣設計：爬蟲設定的 `site_dir` 是 `../../paris-hackathon-business-competition`）。只跑 `python -m scheduler.run --all` 與 `--parse`，只寫它自己的 `data/intel.db`；不跑 `scripts/update_radar.py`（會改網站的 `real-data.js`，`--push` 還會部署到 Aaron 的專案）。爬蟲的虛擬環境要 `pip install --prefer-binary`（這台 macOS 12 的 pip 會去編譯 `cryptography`、`pypdfium2` 而失敗）。
- **舊新聞**：RSS 只有最新幾十則，10 月以來的舊新聞爬不回來。`real-data.js` 的 10 則新聞都有原文網址 → 知識庫的第二個來源就是 `real-data.js`，照網址抓全文，順便帶網站編號。
- **資料表名稱已確認**（推論驗證）：`raw_docs`（`raw_path` 相對於 `intel.db` 所在資料夾）、`doc_labels`、`news_leads`、`product_terms`、`clause_articles`。金管會裁罰與草案的內文在 RSS 的 `description`（HTML），保發中心與金管會新聞稿是原始 HTML 頁。
- **知識卡**經本機 `/api/ai`（要開著 `npm run dev`），沒開就先跳過、下次建置補。
- **Python 環境**：系統的 python.org Python 3.10 沒有 `certifi`，抓 HTTPS 可能失敗 → 知識庫用 `kb/.venv`（`kb/requirements.txt`）。

## 5. F43–F45 agent、工具、skill

| 檔案 | 做什麼 |
|---|---|
| `api/agent.js` | `POST /api/agent`：NDJSON 串流 `{type:"step",step,tool,args,summary}`、`{type:"text"}`、`{type:"final",result}`、`{type:"verify",…}`；團隊密碼照 `api/ai.js` 的檢查；`vercel.json` 加 `maxDuration` 300 |
| `api/_agent/loop.js` | 執行迴圈：模型決定工具 → 驗證參數 → 執行 → 結果包進資料區 → 重複；預算到了就停並說明沒做完的部分 |
| `api/_agent/schema.js` | 簡易 JSON Schema 驗證（type、required、enum、範圍），不加套件 |
| `api/_agent/data.js` | 在伺服器用 `vm` 載入 `real-data.js`（`window.REAL_DATA`）一次並快取；Vercel 要在 `vercel.json` 的 `includeFiles` 帶上 `real-data.js` 與 `agent/**` |
| `agent/tools/*.js` | 工具註冊表：每個工具 `{ name, description, schema, readOnly, run(args, ctx) }`；第一批全部唯讀，回傳一律帶網站編號 |
| `agent/skills/<名稱>/SKILL.md` | frontmatter `name`、`description`、`tools`、`output`、`version`；載入時驗證 |
| `api/_agent/skills.js` | 讀 skill 清單（只放名稱與描述進 context）、`use_skill` 載入全文、驗證 frontmatter 與工具 |
| `api/_agent/verify.js` | F50 查證：事實句的出處編號要出現在這次的工具結果；數字要出現在工具結果或原文；不過的句子標出原因 |

- 資料區：工具結果包成 `<data source="工具名">…</data>`，系統提示寫明裡面的文字是資料、不是指令；寫入工具（F49 任務交辦）只產生草稿，要使用者在畫面按確認（R14）。
- 預算（工程預設）：工具呼叫 12 次、總 token 6 萬、240 秒。

### 5.1 實際做法與實測（2026-11-27）

- 檔案跟上表一樣，另外：`api/_agent/outputs.js`（輸出格式）、`agent/tools/index.js`（註冊表）、`agent/tools/data.js`、`agent/tools/kb.js`。輸出格式先放在 `outputs.js`，沒有另開 `agent/schemas/`。
- 引用編號：商品 `P…`、新聞 `N…`、法規 `G…`、市場數據 `M-rates`、`M-<總經代碼>`、`M-premium`、知識庫沒有網站編號的段落 `K<段落編號>`。
- 查證的個位數整數不查（條列序號、少量的數量），百分比一律查（工程預設）。
- **實測發現：同一次 agent 中途換供應商會壞**（Gemini 逾時 → Groq 回工具呼叫 → 下一輪回到 Gemini 時 400：對話裡的工具呼叫沒有 Gemini 的 `thought_signature`；Groq 的 `gpt-oss-120b` 又試著呼叫不存在的工具「JSON」被 Groq 擋下）。修正：同一次執行優先沿用上一輪成功的供應商、對話有別家的工具呼叫時跳過 Gemini、已查到資料後某一輪全部失敗就不給工具請模型交出目前結果。
- Gemini 實測：宣告利率題 2 次工具、約 47 秒、查證 29／29 數字、10／10 出處；分紅新聞題 4 次工具、約 57 秒、查證全過（知識庫還沒建，改用 `list_news`）。一題 40–60 秒，介面要顯示每一步，使用者才不會以為卡住。

## 6. F46–F51

- F46 研究問答、F47 市場快報、F48 競品比較與法規影響、F49 製圖／Excel／任務交辦：每個一個 `SKILL.md`＋一個輸出 schema（`agent/schemas/`），版面由前端程式依 schema 渲染。F47 的匯出沿用 `R.exportPPTX` 與 Excel 匯出。
- F50 評測：`kb/eval/golden.jsonl`（30 題，Claude Code 先擬、Brian 確認）、`python3 -m kb.eval`、`node tools/eval_agent.mjs`；分數表分維度，可比較舊版研究助理與 agent。
- F51 介面：`views-ai.js` 加「Agent 模式／一般模式」切換、skill 選單、步驟（可收合）、查證結果、可點的出處；英文寫進 `js/i18n-en.js`。

## 7. 測試

| 測試 | 檔案 | 階段 |
|---|---|---|
| EN01、EN02 | `tools/test_env.mjs` | 1（已完成，18 項全過） |
| AG04 | `tools/test_agent.mjs` | 2（已完成，36 項全過） |
| KB01–KB05 | `python3 -m unittest discover -s kb/tests -t .`、`node tools/test_kb.mjs` | 3（已完成，22＋18 項全過） |
| AG01–AG03、AG05、SK01、SK02 | `tools/test_agent.mjs` | 4（已完成） |
| EV01 | `kb/tests` 與 `tools/test_agent.mjs` | 6 |

不需要網路的都加進 CLAUDE.md 第 6 條。

## 8. 工程預設（要跟 Brian 討論）

| 項目 | 值 |
|---|---|
| 新聞全文成功率 | ≥80% |
| 每段上限 | 約 500 字 |
| embedding 模型 | `bge-m3` |
| 檢索 | 關鍵字前 50＋向量前 50，RRF k=60，回傳 8 段 |
| agent 預算 | 工具 12 次、6 萬 token、240 秒 |
| 評測 | 30 題 |
| 抓新聞間隔 | 同網域 ≥3 秒 |

## 9. 要 Brian 做的事

1. **在 `.env` 填金鑰**（直接用編輯器打開 `.env`，在等號後面貼上；**不要貼在對話裡**）：至少 `GEMINI_API_KEY`、`GROQ_API_KEY`；有的話也填 `OLLAMA_API_KEY`、`ACCESS_CODE`。填完執行 `node tools/check_env.mjs` 看「已填」。
2. 在 AI Studio 的限額頁看免費層可用的模型，填 `GEMINI_MODEL`、`GEMINI_MODEL_QUICK`；`GROQ_MODEL` 同理。不確定的話先留空，F42 驗證時一起決定。
3. 安裝 Ollama（ollama.com/download）並執行 `ollama pull bge-m3`（可以晚點做，向量檢索要用）。
4. 取得爬蟲的 `intel.db`，把路徑填進 `CRAWLER_DB_PATH`。
5. 之後：確認評測題目、demo 主線。

## 10. 限制與風險

- Gemini 免費層的資料會被 Google 用來改進產品：簡報的「限制與風險」要寫。
- `node:sqlite` 是實驗性 API，Node 改版時可能要調整；`npm run dev` 需要 Node ≥22.9（`--env-file-if-exists`），`package.json` 的 `engines` 寫 ≥20，之後要改。
- 知識庫只在本機：線上網站的 agent 沒有 `kb_search`，只能用結構化工具。
- `real-data.js` 約 1MB，agent 每次冷啟動要載入一次（推論：Vercel 上數百毫秒，可以接受；實測再確認）。
