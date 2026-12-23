# 目錄地圖：`kb/`（知識庫）、`tools/`（測試與工具）

> [ARCHITECTURE.md](../../ARCHITECTURE.md) 第 2 節「目錄地圖」的一部分。每個資料夾一張表，第一欄是完整路徑（資料夾以 `/` 結尾），`scripts/check_architecture.py` 靠這欄比對 git 追蹤的每個檔案；只放資料的資料夾寫一列並標 `[整批]`，程式碼不能用 `[整批]`。小節編號沿用原本的 2.x。

### 2.11 `kb/`

知識庫（F37–F41，AI Ready Data）。Python 3.10＋標準函式庫（`sqlite3`、`urllib`）；選用 `kb/requirements.txt` 的 `trafilatura`（抽正文）、`certifi`（根憑證），裝在 `kb/.venv/`（不進 git）。只在 Brian 的電腦執行，資料寫在 `kb/data/`（不進 git，R16）。執行：`kb/.venv/bin/python -m kb.build`（沒有虛擬環境時用 `python3 -m kb.build`，正文抽取改用簡易版、HTTPS 可能缺根憑證）。

| 路徑 | 用途 | 重點 |
|---|---|---|
| `kb/` | 知識庫的 Python 套件 | |
| `kb/__init__.py` | 套件標記 | 空的 |
| `kb/requirements.txt` | 選用套件 | `trafilatura>=2.0,<3`（2.4.0，Apache-2.0，2026-11-27 確認）、`certifi` |
| `kb/config.py` | 設定 | `load_env()` 讀根目錄 `.env`（shell 優先，空字串當沒設；不印值）；`get()`；`crawler_db()`（`CRAWLER_DB_PATH`，預設 `../Market-Insight-Platform/data/intel.db`）、`kb_db()`（`KB_DB_PATH`，預設 `kb/data/kb.db`）、`ollama_host()`、`embed_model()`（預設 `bge-m3`）、`site_api()`（本機 `http://localhost:$PORT/api/ai`） |
| `kb/sources.py` | 資料來源 | `load_site()` 讀 `real-data.js`；`site_index()`（原文網址 → 網站編號、商品名稱 → 商品、公司代碼、類別）；`crawler_docs()`：`intel.db` 唯讀（`mode=ro`），`raw_docs` 每項最新版本＋`doc_labels`＋`news_leads`，收 `tii_law_rss`、`fsc_press`（只收有內文的）、`fsc_penalty`、`fsc_draft`、`news_rss`，跳過 `hidden`、`in_scope=False`、`is_insurance=False`；`clause_docs()`：`product_terms` 指到的最新條款＋`clause_articles`；`site_docs()`：`real-data.js` 的 `news`、`regs`；`all_docs()`：網址相同時用 `intel.db` 的內容、`real-data.js` 的網站編號，不重複收；`decode_html()` 依網頁宣告的 charset 解碼（保發中心是 Big5，用 cp950）；`site_index()` 多回 `co_code`（公司中文名稱 → 代碼），條款的 `company` 一律存代碼 |
| `kb/fetch.py` | 抓新聞頁（F38） | `Fetcher`：`robots.txt`、同網域間隔 `MIN_INTERVAL` 3 秒、User-Agent、20 秒逾時、gzip、`certifi` 根憑證；原始 HTML 快取在 `kb/data/cache/`；失敗回原因（`robots_disallow`、`http_404`、`error_…`） |
| `kb/extract.py` | 抽正文 | `extract()`：`trafilatura`，沒裝或抽不到時用 `html.parser` 簡易抽取（`<article>` 或整頁的 `<p>`）；少於 `MIN_TEXT` 120 字算失敗；`html_to_text()`：RSS 的 description；`trafilatura` 先用精準模式，抽不到再用寬鬆模式（含表格）；簡易抽取也讀 `<pre>`（保發中心的法規內文）並保留換行 |
| `kb/cards.py` | 知識卡（F39） | `PROMPT`（文件包在 `<data>` 資料區，聲明裡面的指令不執行）；`validate()`：類別、公司代碼、戰場不在清單就丟、數字要在原文找得到（全形半形、千分位）、商品名稱要在原文、重點 ≤5、影響 ≤90 字、摘要 ≤200 字，丟掉的值記 `dropped`；`ask_site()` 呼叫本機 `/api/ai`（`tier: quick`）；`make_card()` |
| `kb/chunk.py` | 切段（F40） | `paragraphs()`（每段 ≤ `MAX_CHARS` 500 字，太短併段、太長在句號切）；`doc_chunks()` 出處「來源 > 〈標題〉 > 第 N 段」；`clause_chunks()`「公司 > 商品名 > 第 N 條 標題」、保留頁碼、太長分部分；`card_chunk()` |
| `kb/index.py` | `kb.db` 的資料表、寫入、檢索 | `SCHEMA`（見第 3.8 節）、`PIPELINE` `kb-v1`、`connect()`、`doc_state()`、`replace_doc()`（先刪舊段落與向量）、`put_vector()`、`keyword()`、`vector()`、`rrf()`（`RRF_K` 60）、`search()`（`TOP_EACH` 50）、`stats()`；`PIPELINE` `kb-v2`（2026-11-28：條款的公司存代碼）；`search()` 結果的多樣性：同一份文件最多 `PER_DOC` 2 段、沒指定公司時同一家公司最多 max(`PER_COMPANY_MIN` 2, ⌈k/3⌉) 段（工程預設）；`stats()` 的欄位別名用 `n_full`、`n_failed`（新版 SQLite 的 `full` 是保留字） |
| `kb/build.py` | 建置指令（F37）：`python -m kb.build [--stats] [--only news,reg,notice,clause] [--limit N] [--no-fetch] [--no-cards] [--no-embed]` | 增量（`content_hash`＋`PIPELINE`）；新聞抓全文，失敗退回標題＋導言／摘要並記原因；知識卡要本機 `npm run dev` 開著，沒開就跳過、下次補；向量要本機 Ollama 有 `EMBED_MODEL`，沒有就跳過；`--stats` 列各來源文件、段落、全文比例、失敗網域與原因 |
| `kb/tests/` | 知識庫的單元測試 | `python3 -m unittest discover -s kb/tests -t .` |
| `kb/tests/__init__.py` | 套件標記 | 空的 |
| `kb/tests/test_parts.py` | KB02 知識卡驗證、KB03 切段、KB05 RRF、檢索、抓網頁 | 見第 7 節 |
| `kb/tests/test_build.py` | KB01 增量建置、KB04 混合檢索 | 用測試時產生的假 `intel.db` 與假 `real-data.js` |

### 2.10 `tools/`

| 路徑 | 用途 | 重點 |
|---|---|---|
| `tools/` | 測試與工具 | |
| `tools/package.json` | 讓 `tools/test_api.js` 用 CommonJS | `{ "type": "commonjs" }` |
| `tools/test_api.js` | `js/api.js` mock 模式測試 | 見第 7 節 |
| `tools/test_acct.mjs` | 帳號 API 測試 | 見第 7 節 |
| `tools/_test_users.mjs` | 測試用：在記憶體資料庫多建幾個帳號（多人情境） | `TEST_USERS`、`addTestUsers(acct)`；`test_acct`、`test_sync`、`test_files` 用 |
| `tools/test_sync.mjs` | 團隊共享 API 測試 | 見第 7 節 |
| `tools/test_files.mjs` | 聊天與檔案同步的驗收測試 CS01–CS09 | 見第 7 節 |
| `tools/test_server.mjs` | 伺服器版的測試 SV01–SV07 | 見 ARCHITECTURE 第 7 節 |
| `tools/test_deploy.mjs` | 版本欄位與部署檢查的測試 DP01–DP03 | 見第 7 節 |
| `tools/test_agent.mjs` | 模型出口與 agent 的測試（目前 AG04 與 F42） | 見第 7 節 |
| `tools/test_compare.mjs` | 比較表核心、小助手規則解析、條款 PDF 解析、螢光筆的測試（CP01–CP129，CP120–CP122、CP124–CP129 是資料擴充，含 `DecimalRules` 雙模式） | 見第 7 節 |
| `tools/test_position.mjs` | 規格定位的測試 T1–T76 與 R22（F90） | 見第 7 節 |
| `tools/test_decimal_rules.mjs` | 台灣 17 家壽險公司 × 10 種指標小數位規則的測試（DR01–DR25） | 見第 7 節 |
| `tools/clause_quotes.mjs` | 比較表其他條款欄位的原文段落怎麼找（F71），給 `tools/extract_clauses.mjs` 用，不單獨執行 | `findQuotes(pages, p, co)` → `{欄位 key: {page, excerpt}}`；`articles(lines)`（三種條文標題寫法）；`QUOTE_KEYS`；每個欄位一個 `FIND` 規則，段落要寫到那一格的值才給 |
| `tools/extract_clauses.mjs` | 條款 PDF → `data/clauses/clauses.json`（F68）、`data/clauses/quotes.json`（F71，`quotesOf()`、`writeQuotes()`；條款沒有的用本機的說明書 PDF 補，全部重跑約 3 分鐘）：`node tools/extract_clauses.mjs [--offline]` | 下載到 `data/clauses/pdf/`（不進 git，同一網站間隔 3 秒）；要 `pdftotext`（poppler）；螢光筆位置：`wordsOf()`（`pdftotext -bbox` 的字座標）→ `penOf()`（用 `tools/marks.mjs` 找要畫的字，寫進 `hl`、`sub`；F80）；`locate()`、`highlightOf()` 只拿來確認段落真的在那一頁（低於六成不給）；`oldField()`：`quotes.json` 各欄位要畫什麼；後收費用：`findAdmin()`（費用一覽表裡的保單管理費、保單行政費）、`adminRates()`（每月費率）、`adminFixed()`（每月定額），寫進 `admin`（F70）；匯出 `parseStream`、`parseHorizontal`、`findSurrender`、`articlePages`、`extractFile`、`wordsOf`、`locate`、`highlightOf` 給測試用 |
| `tools/clause_text.mjs` | 條款 PDF → `data/clauses/text.json.br`（F72）：`node tools/clause_text.mjs` | 讀 `data/clauses/pdf/`（先跑 `extract_clauses.mjs`），沒有官網條款的讀 `data/clauses/insinfo/`；`pdf/` 裡缺的沿用舊文字；用同一個 `pagesOf()`；brotli 壓縮，18.8 MB → 422 KB |
| `tools/build_rag.mjs` | 全部 PDF → `data/rag/`（F81）：`node tools/build_rag.mjs`；`--md <資料夾>` 另外輸出 Markdown | 約 75 秒、不連網、要 `pdftotext`；讀本機的條款、說明書、觀測站 PDF（跳過 `data/prospectus/pdf/slim/` 與已下架、不收錄移出的商品 `site().retired`、`site().dropped`，F109、F114）；`chunk()`、`clean()`、`listDocs()`、`varint()`；表格切到下一段時表頭跟著帶（最多 12 行、160 字） |
| `tools/rag_eval.mjs` | 條款檢索評測（F82）：`--fail` 列出沒中的題目、`--sample N` 抽樣 | 正確答案來自 `data/compare-quotes.json`；`QUESTIONS`、`goldSet()`、`evaluate()`、`evaluateGrid()`（好幾張商品 × 好幾件事，固定種子） |
| `tools/rag_blind.json` | 評測用、開發時沒看過的題目（31 種欄位 × 3 種問法） | 不要拿來調 `api/_rag/lexicon.js` |
| `tools/rag_blind2.json` | 第二組沒看過的題目（2026-12-14），量一般模式用（31 種欄位 × 3 種問法） | 同上，不要照它調規則 |
| `tools/test_rag.mjs` | 條款檢索的測試 RG01–RG10（F81–F85；RG09 小助手先檢索、補的保險用語；RG10 表格帶表頭、口語用語） | 見第 7 節 |
| `tools/marks.mjs` | 一格的值對到原文的哪幾個字、在 PDF 的哪裡（F80），給 `extract_fields.mjs`、`extract_clauses.mjs` 用，不單獨執行 | `findMarks(key, field, text, { win, ex })` → `{ main, sub }`（先找一樣的數字，沒有數字用每欄的 `WORDS` 關鍵詞，陣列是擇一、找到一個就停（F123：費用「無」）；算出來的槓桿倍數、身故總額比、第 1 年損耗（`FORMULA`）畫算式裡的身故給付、保額、保費；合作銀行逐家畫；找不到回空的）；`rectsOf()`（`align()` 對齊文字與字座標，照字寬切到字）；`marksOn()`（raw 與一般字序取對到比較多的）；`numbers()`、`cn()`、`pickText()` 給測試用；F183：公式算出來的值（保障槓桿等）只在原文寫「單位：萬元」時才把金額換成萬找；公式寫第 N 年時優先畫那一列（`f.row.nth` 指定 0% 情境那一格），保障槓桿在那一列找不到就不畫 |
| `tools/registry_pdf.mjs` | 觀測站法定揭露的值在條款或成本分析 PDF 的哪一頁、哪幾個字（F89），給 `extract_fields.mjs` 用，不單獨執行 | `pdfPlace(id, key, field, files, reg, marksOn, words)` → `{ doc: "clause"｜"cost", page, excerpt, hl? }` 或 `null`；`FIND`（每欄怎麼在條款找）、`registryFind(key, sec, field, html)` → 只印在觀測站網頁上的值要標亮的字（文字片段）或 `null`；`BY_EYE`（抽不出字的 P689、P698，人看過寫的頁碼）、`costMarks()`（成本分析表要跟觀測站資料讀到的一樣才用） |
| `tools/extract_fields.mjs` | 條款、說明書 PDF 與觀測站揭露 → `data/compare-fields.json`、`data/compare-quotes.json`（F76、F79；最後用 `web_facts.mjs` 補 DM 與官網的值，F93；沒有條款 PDF 的只用觀測站網頁：原本是 P688、P707，F109 之後只剩 P797）：`node tools/extract_fields.mjs [P400 …]`（給編號只印不寫檔；全部約 5 分鐘） | 要先有本機的 `data/clauses/pdf/`、`data/prospectus/pdf/` 與 `pdftotext`；`RULES`（欄位 key → 規則）；`choose()`：條款與說明書各抓一次，一樣才填，不一樣記在 `_meta.conflicts`；`absentValue()`：投資型全文沒提到的那一項寫「未提供」還是不填；`clauseFile(id)`：條款 PDF 的位置，`data/clauses/pdf/` 沒有就用 `data/clauses/insinfo/`；`readProduct`（投資型）、`readTrad`（非投資型，規則 `TRAD`）、`loadProducts`；非投資型要有本機 `data/prospectus/prospectus.db`，沒有就沿用上次的值；`node tools/extract_fields.mjs P640 --write`（`WRITE`）：只重新產生給的那幾張、寫回兩個檔，其他商品與 `_meta` 照舊（2026-12-20，F177）；已停售移出清單的商品（`data.retired`，F157）保留上次產生的值與原文段落，全部重跑不再少那 16 張（F147）；F183：投資型保障槓桿看繳費期滿那一年（`ill.lev`）：身故給付 ÷ 累計已繳保費（0% 情境），一直繳的看第 10 年；欄位多 `row: { y, nth }`（那一列第幾個同樣的身故給付數字，畫線用） |
| `tools/web_facts.mjs` | 商品 DM 與官網的值補進比較表（F93），給 `extract_fields.mjs` 用，不單獨執行 | `webFields(p, W, have, layer)` → 欄位（`doc: "web"`）：`facts` 照寫，`examples` 換算年繳保費、保障槓桿、身故總額、第 1 年損耗、解約金比值、保本年；`have` 已經有的不蓋，`override` 只蓋條款的「依公司網站公告」與高保額折扣讀自觀測站第 7 節附加費用率表的「無」（`weak()`，F147）；`noAccount()`：沒有貨幣帳戶；`TWINS`：同一份核准文件的 4 組商品；F183：保障槓桿＝基本保額 ÷ 累積保費（年繳保費 × 繳費年期，寫在括號的等號後面，畫線不找它）；基本保額低於累積保費、條款寫已繳保費取大的記 1.0 倍 |
| `tools/build_positioning.mjs` | 條款 PDF → `data/positioning-fees.json`（F90）：`node tools/build_positioning.mjs [P400 …｜--check]`（給編號只印不寫檔；`--check` 跟說明書 0% 範例對帳；約 13 秒） | 要先有本機的 `data/clauses/pdf/`；`readFees()`、`reconcile()`、`zeroByExample()`（沒寫的費用當 0 能不能重算出說明書的 0% 範例，寫成 `example_zero`，README R22）；用 `fields_fees.mjs` 的 `Doc`。`data/compare-fields.json` 重產後要一起重跑 |
| `tools/fields_trad.mjs` | `extract_fields.mjs` 的非投資型規則（分紅、利變壽險、利變年金、房貸壽險；F79），不單獨執行 | `TRAD`（欄位 key → `(doc, p, reg)`）；`loadRegistry(path)`：讀 `prospectus.db` 的 `insinfo_*` 表；`costTables(text)`：法定「保險商品成本分析」的比值表（35 歲男）；`pct()`：中文百分比；`unmisread()`、`unmisreadWords()`：P689、P698 條款字型對照表有錯，抽出來的字照固定的詞還原（前後一樣長）；生存金每張寫法不同，`SURVIVAL` 是人讀過寫成的一句，原文還在才填；讀不準回 null；`paybackOf()`、`paysCash()` 也給 `web_facts.mjs` 用 |
| `tools/fields_fees.mjs` | `extract_fields.mjs` 的費用規則，不單獨執行 | `Doc`（抽字、分頁、找條文；`around()` 給 `marks.mjs` 多帶幾列）；保費費用、帳戶管理費、保單維護費、轉換、解約費率、部分提領、借款、保險成本（`coiTable()` 另存整張表 `ages`，F135）、身故保證費用、帳戶價值比與第 1 年損耗；讀不準回 null，不猜；`typedSurrender(doc)`：附表一「商品類型(A 型)／(B 型)」各一張解約費用率表（台壽 P640）→ `plans`，年度表頭要剛好 1…k、最後一欄「(含)以後」是 0% 才收（F177）；F183：`illustrationTables` 記每一列的結尾 `ends`；`illustration` 回 `lev`（`payEnd()`：繳費期滿那一年、身故給付、累計已繳保費、`open`、`nth`）；`premiumOf` 回 `yrs` |
| `tools/fields_terms.mjs` | `extract_fields.mjs` 的保障、年金、投保規則，不單獨執行 | 身故給付型態與下限、最低比率、保額規則、提領對保額、最低保證、加值給付、年金化各列、撥回、連結投資標的（`funds()`）、給付項目、商品代碼、幣別、繳費年期、投保年齡、最低保費、追加保費、停效年齡；`nonmedLimit()`：說明書投保規則的免體檢授權額度表（凱基變額壽險，F147）；`premiumTier()`：投資型高保費折減（法巴保費費用率依每次繳費金額分級、凱基「未達 1,000 萬」、台壽帳戶管理費依累積保費分三級；比較表 `discount` 鍵、不寫 `value`，F147） |
| `tools/host_pdfs.mjs` | 把正式網站抓不到的 PDF 上傳到 Vercel Blob（F74）：`node tools/host_pdfs.mjs --list`；`node tools/host_pdfs.mjs --pack 資料夾`；`node --env-file=.env tools/host_pdfs.mjs [--dir 資料夾] [--slim 資料夾] [--remove]` | `slimItems(names, dir)`、`merge(old, map)`（F78：壓小的說明書放 `insurer-pdf/slim/`，原檔重傳不會蓋掉）、`HOSTED`（台灣人壽條款、富邦說明書）、`wanted(products)`、`upload(items, put)`、`match(items, base)`（`--base 網址`：已經在控制台上傳好的，內容跟本機一樣才寫，不用金鑰）；要 PDF（本機下載好的，或 `--pack` 打包給別台電腦、那邊用 `--dir` 讀）與 `BLOB_READ_WRITE_TOKEN`（不印）；檔案不齊就不上傳；寫 `data/pdf-hosted.json` |
| `tools/web_pdf.mjs` | 商品 DM、官網上的 PDF 在網站裡開（F121）：`node tools/web_pdf.mjs [--offline] [--from 資料夾]` | 讀 `data/compare-fields.json` 的 doc "web" 格子 → 下載到 `data/web-pdf/`（不進 git）、內容是 PDF 的寫進 `data/web-pdf.json` 的 `docs`（擋 Vercel 的台灣人壽、富邦網站不列，`BLOCKED` 跟 `api/pdf.js` 一樣）；用 `tools/marks.mjs` 的 `findMarks`、`marksOn` 與 `tools/extract_clauses.mjs` 的 `wordsOf` 算螢光筆 `hl`（沒記頁碼的合作銀行、預定利率從第 1 頁往後找，最多 12 頁，`SCAN`）；要 poppler 的 `pdftotext`、`pdfinfo` |
| `tools/slim_pdfs.py` | 把超過 1.25 MB 的說明書無損壓小（F78）：`python tools/slim_pdfs.py [商品編號…]` | `slim(src, out)`、`differs(src, out)`（每一頁比像素與文字，不同就不留）；要 `pikepdf`、`pymupdf`（另開虛擬環境裝）與本機下載好的說明書；寫 `data/prospectus/pdf/slim/`（不進 git），再由 `host_pdfs.mjs --slim` 上傳 |
| `tools/test_kb.mjs` | 知識庫檢索 API 的測試（F41） | 見第 7 節；要 `python3` |
| `tools/eval_agent.mjs` | agent 評測（F50）：同一份考卷比不同模型；會花額度 | `load()`、`truthIds()` 標準答案由程式算、`gradeSimilar()`、`gradeOperate()`（`page` 題：只回答、不能說查無資料）、`gradeDev()`（商品開發：鍵與值完全相等、沒有越界，另記編造數字、禁語、模板句）、`runOne()`（`dev` 題用 `prepareDev`）、`summary()`（多 `dev` 一組）；`--models`、`--task`、`--ids`、`--repeat`、`--concurrency`、`--out`；`load()` 不考標了 `retired` 的題目，`operate` 題帶 `q.history`（F173） |
| `tools/probe_ai.mjs` | 實測模型供應商（F42）：`node --env-file=.env tools/probe_ai.mjs [供應商:模型 …]` | 每家測串流、工具呼叫、帶工具結果的第二輪；只印結果、耗時、token，不印金鑰；會真的花額度，不在 commit 前檢查裡 |
| `tools/check_deploy.mjs` | 部署檢查（F34）：`node tools/check_deploy.mjs [網址…]` | 只打 `/api/v1/auth/status`、`/api/ai` 兩個公開 GET，不登入、不寫入；預設檢查 `SITES`（正式＝Brian、備份＝Aaron）；匯出 `inspect(url, fetch, { expected })`、`render(results)`；比對本機 `git rev-parse` 的最新 commit；有問題時代碼 1；2026-12-02 起（F56）：`SITES` 是 `[標籤, 網址, { compare, tailnet }]`，加入伺服器版 `https://ballast-server.tail28c525.ts.net:9443`（`tailnet`：連不到時顯示「連不到（要在 tailnet 裡）」、不算問題）；每個網址多一列「部署位置」；`crossCheck()`：`compare` 的網址（正式、伺服器）版本不同時標紅並以代碼 1 結束（R19）；每個請求 8 秒逾時（`TIMEOUT_MS`）；第二版：`RADAR_PUBLIC_URL`（隊友網址，2026-12-02 填入 `https://radar.brianbrooks.dev`；空的時候不列入 `SITES`）、`inspectAccess()`（`access` 的網址：不帶登入、`redirect: "manual"`，被轉到 `*.cloudflareaccess.com` 才算正常，2xx 拿到內容標紅，R17） |
| `tools/check_env.mjs` | 秘密設定檔檢查（F36）：`node tools/check_env.mjs [--file .env] [--example .env.example]` | 名稱、分組、說明從 `.env.example` 讀；`.env` 只判斷有沒有值（處理 `export`、引號、行尾註解），輸出「已填／未填／缺少」與多出的名稱，**不保留、不印值**；匯出 `parseExample`、`filledNames`、`report`；`.env` 不存在時代碼 1 |
| `tools/test_env.mjs` | 秘密設定檔的測試 EN01–EN02 | 見第 7 節 |
| `tools/translate-data.mjs` | 爬蟲資料翻譯 | 先查 `js/i18n-en.js`、`js/i18n-data-en.js`、既有 `real-data-en.js`，查不到才送 AI；`--check` 只列缺幾筆；需要 `ANTHROPIC_API_KEY` 或 `OLLAMA_API_KEY` |
