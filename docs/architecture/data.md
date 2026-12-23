# 資料與儲存

> [ARCHITECTURE.md](../../ARCHITECTURE.md) 第 3 節的完整內容：每個 Redis 鍵、Blob 路徑、資料檔、瀏覽器儲存、知識庫資料表的欄位與型別，以及寫入與讀取的程式。小節編號沿用原本的 3.x。

儲存方式有四種：**Upstash Redis**（伺服器）、**靜態資料檔**（JS 檔與 CSV，隨網站部署）、**瀏覽器儲存**、**檔案**（`assets/library/`）。沒有關聯式資料庫。型別寫法：`str`、`int`、`num`、`bool`、`[]` 是陣列、`{}` 是物件、`?` 是可能為空。

### 3.1 Upstash Redis（`api/_acct/store.js`）

值全部是 JSON 字串。

| 鍵 | 用途 | 欄位與型別 | 寫入 | 讀取 |
|---|---|---|---|---|
| `acct:user:{id}` | 帳號 | `user_id` str、`name` str、`email` str、`contact_email` str、`ext` str、`title` str、`avatar_color` str、`role` str（`pm`／`actuary`／`marketing`／`channel`／`investment`／`exec`／`admin`）、`perm` str（`admin`／`editor`／`viewer`）、`default_role` str、`theme` str（`light`／`dark`／`system`）、`lang` str（`zh`／`en`／空）、`pw` str（`scrypt$鹽$雜湊`）、`pw_changed_at` str?、`updated_at` str、`logins` [{`ts` str、裝置資訊}]（最近 10 筆）、`disabled` bool?（停用的示範帳號 u2–u6，不能登入，F184） | `api/acct.js` | `api/acct.js`、`api/sync.js`（`authed`） |
| `acct:email:{email}` | Email → 帳號編號 | str | `api/acct.js` | `api/acct.js` |
| `acct:ids` | 帳號編號清單 | str[] | `api/acct.js` | `api/acct.js` |
| `acct:audit` | 稽核紀錄（最近 500 筆） | [{`ts` str、`actor` str、`action` str、`target` str、`before` any、`after` any}] | `api/acct.js` | `api/acct.js` |
| `acct:lock:{email}` | 登入失敗計數 | `n` int、`until` int（ms） | `api/acct.js` | `api/acct.js` |
| `acct:seeded` | 示範帳號是否已建立 | bool | `api/acct.js` | `api/acct.js` |
| `acct:solo` | 是否已經只留一個示範帳號（舊資料庫的 u2–u6 停用過了，F184） | bool | `api/acct.js` | `api/acct.js` |
| `shared:ver` | 團隊共享的遞增版本號 | int | `api/sync.js` | `api/sync.js` |
| `shared:{集合}` | 每個集合一個 hash，欄位＝項目編號 | `u` int（更新時間 ms）、`ver` int、`by` str（上傳者）、`d` {}（內容，見下表） | `api/sync.js` | `api/sync.js` |

`shared:{集合}` 的集合（`api/sync.js` 的 `COLLS`）。內容 `d` 的格式跟瀏覽器裡的資料相同（3.5），但不含 `_` 開頭的本機欄位與 `b64`。`collab_msgs`、`collab_tasks`、`library_uploads` 不接受 data URL。

| 集合 | 內容 | 誰看得到 | 誰能寫 | 單筆上限 |
|---|---|---|---|---|
| `collab_msgs` | 訊息 | 群組 `all` 所有人；私訊 `dm:a\|b` 只有雙方 | `from` 是本人且是對話成員 | 60KB |
| `collab_tasks` | 任務 | 指派人 `by` 和被指派的人 `assignees` | 同左 | 60KB |
| `collab_members` | 團隊成員增減（編號 `add:{id}`、`rm:{id}`） | 所有人 | 所有人 | 60KB |
| `collab_reads` | 聊天已讀位置（編號 `reads:{uid}`） | 只有本人 | 只有本人 | 60KB |
| `charts` | AI 製圖助手的團隊圖表庫 | 所有人 | 所有人 | 60KB |
| `chart_uploads` | 製圖助手上傳的資料集 | 所有人 | 所有人 | 700KB |
| `comments` | 留言（編號 `key\|ts\|u\|hash`） | 所有人 | 所有人 | 60KB |
| `library_uploads` | 「檔案」頁使用者上傳的檔案紀錄（中繼資料、網址、小預覽；不含檔案內容） | 所有人 | 所有人 | 200KB |
| `compare_cats` | （停用，F72：前端不再讀寫，伺服器仍收）比較表的自訂分類（F65；`radar-compare-cats-v1` 的每一筆，刪除是墓碑 `deleted:true`） | 所有人 | 所有人（要有 `name` 與 `criteria`） | 60KB |

### 3.1a 檔案儲存（Vercel Blob；測試與本機開發用記憶體）

| 路徑 | 內容 | 寫入 | 讀取 |
|---|---|---|---|
| `library/{編號}/{檔名}` | 「檔案」頁上傳的檔案本體（編號＝紀錄的 `id`，例如 `up_xxx`） | 瀏覽器（`js/files.js`，用 `api/files.js` 發的權杖） | 任何拿到網址的人（`access: public`）；`api/files.js` 刪除 |
| `chat/{編號}/{檔名}` | 聊天附件與任務提交的附件（編號＝`f_xxx`） | 同上 | 同上 |

- 單檔上限 10MB（`api/files.js` 的 `MAX_FILE`，權杖也帶這個上限）。路徑固定、可覆蓋，所以重傳同一個檔案不會多一份。
- 中繼資料存在訊息的 `files[]` 或 `library_uploads` 紀錄：`id` str、`name` str、`type` str、`size` int、`url` str、`path` str（`library_uploads` 另有 `by`、`folder` 等，見 3.5）。

### 3.2 `real-data.js`：`window.REAL_DATA`

抽錯的值由 `js/data-fixes.js` 在載入後更正（F73）：`feat.dist`（連同 `dividend`、`pros`）、`premCharge`（連同 `feat.front`、`fees.front`、`cons`）、`src`（爬蟲沒抓到條款網址的法巴 8 張）、`cur`（P769 記成台幣，改成美元）。商品上下架（F109）也在這裡：新收錄的商品加進 `products`（帶 `added` {`list`、`title`、`url`、`as_of`}：在哪份清單看到；投資型的 `coverage`、`pay`、`age`、`min`、`fees`、`premCharge`、`surrMax`、`dividend`、`deathType`、`minGuar`、`feat`、`pros`、`cons` 是從條款全文、`clauses.json`、`compare-fields.json` 推出來的，爬蟲沒跑過這幾張），只在一家銀行上架、那家下架的移到新的區塊 `retired`（同商品欄位，`status` 改「已下架」，加 `retired` {`date`、`why`、`list`、`title`、`url`、`as_of`}；編號不再用）；保發中心每一版都標示停售的 16 張（F157，`STOPPED`）也移到 `retired`（`status` 改「已停售」，`retired` {`date` 停售日、`why`、`title`、`url`、`as_of`}）；查不到現售或缺格超過兩成、補不到的（F114）移到 `dropped`（同商品欄位，`status` 改「不收錄」，加 `dropped` {`date`、`why`}；編號不再用），`banks` 拿掉下架的銀行，`shelf` 加新上架的列、下架的列寫 `removed`，並重算 `shelf.banks[].count`、`by_company` 與 `meta.counts.products`、`shelf`。另外六家銀行的清單（F148，`data/market/bank-shelf.js`，見 3.20）也在這裡併進 `shelf.banks`（原本三家在前），對到的商品 `banks` 接上那家銀行、`pros` 改「N 家銀行上架」、加 `bankSrc` {`bank`、`url` 清單頁、`as_of`}（比較表「上架銀行」的出處），`sources` 加一筆 `bank_shelf_more`。直接讀檔的程式要自己呼叫 `DATA_FIXES.apply(data)`；`kb/`、`tools/translate-data.mjs` 沒有用到這些欄位，不套用。

寫入：爬蟲 repo `scripts/export_radar.py`。讀取：`real-merge.js`、`real-db.js`、`views-market.js`、`js/chartlab.js`、`tools/translate-data.mjs`（經 `R.REAL`、`D.REAL`）。

| 區塊 | 欄位與型別 |
|---|---|
| `meta` | `snapshot_at` str、`today` str、`self_company` str、`counts` {`products` int、`news` int、`regs` int、`shelf` int} |
| `products`（檔案 376 筆；套用 data-fixes 後 368 筆：加 23、下架 2、不收錄 13、已停售 16） | `id` str、`co` str（公司代碼）、`name` str、`short` str、`line` str（`inv`／`par`／`mort`／`usd`）、`sub` str（險種細類）、`cur` str、`launch` str、`status` str、`channel` str[]、`min` str、`minTwd` num?、`age` str、`pay` str、`term` str、`coverage` str、`fees` {}、`premCharge` num、`surrMax` num、`feeIdx` num?、`guarantee` num?、`declared` num、`predetermined` num?、`riders` str、`funds` num?、`dividend` str、`deathType` str、`minGuar` str、`segment` str、`pros` str[]、`cons` str[]、`conf` {}（欄位信心）、`reviewed` bool、`real` bool、`auto` bool（規則抽取）、`src` str、`versions` []、`articles` int、`missing` str[]、`feat` {}、`banks` str[]、`declaredMonth` str、`rateSrc` str、`rateHist` [{}] |
| `news`（31 筆） | `id` str、`d` str（日期）、`t` str（標題）、`src` str、`real` bool、`auto` bool、`url` str、`gist` str（一行主旨）、`lines` str[]、`imp` int（1–5）、`why` str、`prods` str[]、`prodCount` int、`srcId` str、`cat` str、`co` str[]、`ch` str、`cur` str、`seg` str、`ev` str?、`en` {}?、`sum` str[]（重點摘要）、`impact` {}（`dir`、說明）、`ai` {}（AI 判讀） |
| `regs`（67 筆） | `id` str、`d` str、`t` str、`src` str、`real` bool、`auto` bool、`url` str、`gist` str、`lines` str[]、`imp` int、`why` str、`prods` str[]、`prodCount` int、`srcId` str、`topic` str、`status` str、`analysis` str、`design` str[]（商品設計建議）、`affected` str[]（受影響險種）、`ai` {} |
| `market` | `supply` {`as_of`、`from_12m`、`conclusions`、`companies`、`quarters`、`recent`}；`demand` {`as_of`、`lines`、`conclusions`、`ytd_label`、`ytd_last_label`、`ytd`、`monthly`、`annual`、`investment_ref`、`source`}；`companies` {`period`、`n_companies`、`conclusions`、`indicators`、`growth_trend`、`source`}；`fx_share` {`title`、`press`、`date`、`url`、`pdf`、`points`}；`macro` {`series`、`cbc`、`curve`、`assets`、`spread`、`conclusions`}；`audience` {`mortgage_age`、`mortgage_terms`、`mortgage_stock`、`population`、`conclusions`} |
| `shelf` | `as_of` str、`banks` [{`id`、`name`、`count`、`by_company`、`items` [{`co`、`insurer`、`product`、`line`、`category`、`currency`、`first_seen`、`removed`、`baseline`}]}]；套用 data-fixes 後多六家（F148），這六家另有 `scope`、`note`、`as_of`、`sources`，列有 `code`、`listed`、`url`、`page`、`pid`（對到的本站商品） |
| `retired`（只在套用 data-fixes 後有，F109） | 已下架（F109）、已停售（F157）而移出的商品（欄位同 `products`，另有 `retired` {}） |
| `dropped`（只在套用 data-fixes 後有，F114） | 不收錄的 13 張：沒有條款，或缺格超過兩成、沒有公開來源補（欄位同 `products`，另有 `dropped` {`date`、`why`}） |
| `rates` | `months` str[]、`latest` str、`prev` str、`market` {}、`dist` [{`co`、`n`、`min`、`p25`、`med`、`p75`、`max`}]、`moves` {}、`history` [{}]、`last_change` str、`movers` [{}]、`series` [{}]、`companies` [{}]、`market_trend` [{}] |
| `sources`（14 筆） | `id` str、`name` str、`type` str、`freq` str、`status` str、`last` str、`items` int |

### 3.3 其他靜態資料檔

| 檔案 | 全域變數 | 欄位與型別 | 寫入 | 讀取 |
|---|---|---|---|---|
| `real-data-en.js` | `window.I18N_DATA_EN` | {中文原文 str: 英文 str} | `tools/translate-data.mjs` | `js/i18n.js` |
| `js/i18n-data-en.js` | `window.I18N_DATA_EN` | 同上（手寫） | 手寫 | `js/i18n.js`、`tools/translate-data.mjs` |
| `js/i18n-en.js`、`js/i18n-en-legacy.js` | `window.I18N_EN` | {中文介面文字: 英文} | 手寫 | `js/i18n.js`、`tools/translate-data.mjs` |
| `js/mock-summaries.js` | `window.MOCK_SUMMARY` | `news` {id: str}、`regs` {id: {`line` str、`sum` str}} | 手寫 | `core.js`（`R.newsSummary`、`R.regSummary`） |
| `js/library-data.js` | `window.LIBRARY_FILES` | [{`id` str、`name` str、`folder` str、`dept` str、`type` str、`size` int、`updated` str、`desc` str、`keywords` str[]、`roles` str[]、`sheets` [{名稱、列}]、`doc` str}] | `mock_data/build_library.py` | `js/library.js`、`js/task-refs.js` |
| `data.js` | `window.RADAR_DATA` | `TODAY` str、`LINES` {代碼: {`id`、`name`、`en`、`slot`}}、`CATS` str[]、`COMPANIES` [{`id`、`name`、`full`、`self`、`type`、`group`、`channels`、`lines`、`facts`、`strategy`、`kpi`}]、`TEAM` [{`id`、`name`、`role`}]、`SOURCES` [{`id`、`name`、`type`、`freq`、`status`、`last`、`items`、`err`}]、`INBOX`、`REGS`；以及會被換掉的 `PRODUCTS`、`NEWS`、`MARKET`、`RATE_MONTHS`、`RATES`、`FUNDS`、`IDEAS` | 手寫；`real-merge.js` 執行時改寫 | 幾乎所有舊頁面（經 `R.D`） |
| `data-live.js` | `window.RADAR_LIVE` | `generated` str、`asOf` str、`REGS` [] | 舊版爬蟲 | 停用（沒有被載入） |

### 3.4 `mock/mock-db.js`：`window.MOCK_DB`，以及 `mock_data/*.csv`

寫入：`mock_data/build_mock_db.py`（CSV 由 `mock_data/generate_mock.py` 產生）。執行時 `real-db.js` 改寫。讀取：`js/api.js`（mock 模式）、`tools/test_api.js`。

| 表 | 用途 | 欄位與型別 | `real-db.js` 之後 |
|---|---|---|---|
| `meta` | 產生資訊 | `generated_at` str、`note` str | — |
| `companies` | 公司 | `id` str、`name` str、`short_name` str、`is_self` bool、`group_name` str | 真實資料 |
| `products` | 商品 | `id` str、`company_id` str、`name` str、`line` str（`investment`／`participating`／`mortgage_term`／`usd_interest`／`annuity`／`health`）、`currency` str、`channels` str[]、`status` str（`on_sale`／`discontinued`／`suspended`）、`launch_date` str（上市日＝首次核准日 YYYY-MM-DD，F117）、`end_date` str?、`source_url` str?、`is_mock` bool | 真實資料 |
| `product_versions` | 規格快照 | `id` str、`product_id` str、`captured_at` str、`specs` {}、`doc_url` str?、`is_mock` bool | 真實資料 |
| `declared_rates` | 宣告利率 | `product_id` str、`month` str、`rate_pct` num、`currency` str | 真實資料 |
| `premium_samples` | 保費試算樣本 | `product_id` str、`age` int、`gender` str、`pay_years` int、`sum_insured` int、`annual_premium` int | 清空 |
| `fund_lineups` | 投資標的 | `product_id` str、`fund_code` str、`fund_name` str、`asset_class` str、`first_seen` str、`last_seen` str | 清空 |
| `events` | 所有情報都是事件 | `id` str、`type` str（`news`／`new_product`／`product_change`／`rate_change`／`regulation`／`sales_alert`／`fund_change`）、`title` str、`summary` str、`impact_text` str、`impact_dir` str（`positive`／`negative`／`neutral`）、`importance` int（1–5）、`lines` str[]、`company_ids` str[]、`product_ids` str[]、`roles` str[]、`sources` [{}]、`detail` {}、`ai_confidence` num、`is_mock` bool、`published_at` str、`created_at` str、`dedup_key` str | 真實資料 |
| `market_stats` | 市場統計 | `period` str、`metric` str、`dimension` str、`value` num、`unit` str、`source` str、`source_url` str、`is_mock` bool | 真實資料 |
| `banks` | 銀行 | `id` str、`name` str、`is_mock` bool | 真實資料 |
| `bank_sales` | 銀行月銷量（模擬） | `bank_id` str、`month` str、`line` str、`product_id` str、`policies` int、`premium_twd` int、`is_mock` bool | 清空 |
| `customer_segments` | 客群輪廓（模擬，依季） | `bank_id` str、`quarter` str、`line` str、`age_band` str、`gender` str、`policies` int、`avg_premium_twd` int、`is_mock` bool | 清空 |
| `handoffs` | 跨部門交辦 | `id` str、`event_id` str、`from_role` str、`to_role` str、`created_by` str、`assignee` str、`status` str（`open`／`in_progress`／`done`）、`note` str、`created_at` str、`updated_at` str | 指向真實事件的示範交辦 |
| `ai_reports` | 週報、比較、battle card | `id` str、`kind` str（`daily_brief`／`weekly`／`compare`／`sales_insight`／`battle_card`）、`role` str、`scope_key` str、`lang` str、`content_md` str、`sources` [{}]、`model` str、`created_at` str、`confidence` num、`is_mock` bool | 依真實事件以規則產生 |
| `profiles` | 使用者與角色 | `user_id` str、`name` str、`role` str | 示範資料 |

CSV（全部有 `is_mock` bool 欄）：

| 檔案 | 列數 | 欄位與型別 |
|---|---|---|
| `mock_data/banks.csv` | 8 | `id` str、`name` str |
| `mock_data/self_products.csv` | 8 | `id` str、`company_id` str、`name` str、`line` str、`currency` str、`launch_month` str |
| `mock_data/bank_sales.csv` | 904 | `bank_id` str、`month` str、`line` str、`product_id` str、`policies` int、`premium_twd` int |
| `mock_data/customer_segments.csv` | 8,624 | `bank_id` str、`month` str、`line` str、`product_id` str、`age_band` str、`gender` str、`policies` int、`avg_premium_twd` int |

### 3.5 瀏覽器儲存

| 鍵 | 種類 | 欄位與型別 | 寫入 | 讀取 |
|---|---|---|---|---|
| `radar-state-v1` | localStorage | 全站狀態 `window.S`：`role` str、`lang` str、`watch` {`co` str[]、`line` str[]、`kw` str[]、`prod` str[]}、`rules` [{`id`、`type`、`label`、`on` bool…}]（通知規則）、`freq` str、`email` bool、`read` {id: bool}、`fb` {}、`comments` {key: [{`u` str、`ts` str、`t` str}]}、`assign` []、`folders` []、`reviews` {}、`votes` {}、`audit` []、`ai` {`calls`、`live`、`demo`、`inChars`、`outChars` int、`by` {}、`byProvider` {供應商: {`calls`、`in`、`out`、`fallback` int}}（F42）}、`chats` []、`tables` []、`cmp` str[]（比較清單）、`sourcesOff` {}、`users` [{`id`、`perm`、`pw`?、`profile`?…}]（本機模式帳號）、`tagsExtra` []、`cats`、`budget` int，以及舊功能留下的 `newsExtra`、`productsExtra`、`ideasExtra`、`ingested`、`ideaComments` | `core.js`（`R.save`）、`auth.js`、各頁 | 各頁 |
| `radar-state-v1:code` | localStorage | 團隊密碼 str | `core.js`（`AI.setCode`） | `core.js` |
| `radar-state-v1:session` | sessionStorage 或 localStorage（勾「記住我」） | 登入狀態 {`uid`、token…} | `auth.js` | `auth.js` |
| `radar-state-v1:last`、`radar-state-v1:lock` | localStorage | 上次登入帳號；本機模式的鎖定 | `auth.js` | `auth.js` |
| `radar-collab-v1` | localStorage（寫不進去時暫存在記憶體） | `tasks` [{`id` str、`batch` str、`title` str、`desc` str、`due` str、`type` str（個人／`group`）、`assignees` str[]、`by` str、`createdAt` str、`status` str（`in_progress`／`submitted`／`done`…）、`submissions` [{`by`、`at`、`text`、`files`（同訊息的 `files`）}]、`history` [{`at`、`by`、`action`、`comment`?}]}]；`msgs` [{`id` str、`conv` str（`all` 或 `dm:a\|b`）、`from` str、`at` str、`text` str、`files` [{`id`、`name`、`type`、`size`、`url` str?、`path` str?}]（伺服器模式有 `url`）、`sys` bool?、`task` str?、`ai` bool?、`_pending` bool?（只在本機：還沒送到伺服器）}]；`reads` {uid: {conv: 時間 str}}；`members` {`added` [{`id`、`name`、`role`…}]、`removed` str[]}；`_cache` {uid: 快取標記 str}（跟 `radar-sync-v1:` 的 `cid` 對不上就從頭重拉） | `js/collab.js`、`js/sync.js`（合併） | `js/collab.js`、`js/home.js`、`js/sync.js` |
| `radar-charts-v1` | localStorage | [{`id` str、`title` str、`q` str、`plan` {}、`conclusion` str、`by` str、`byName` str、`at` str、`snapshot` str、`live` bool}] | `js/chartlab.js`、`js/sync.js` | `js/chartlab.js`、`js/sync.js` |
| `radar-chartlab-uploads-v1` | localStorage | [{`id` str、`name` str、`source` str、`desc` str、`rows` [{欄位: 值}]}] | `js/chartlab.js`、`js/sync.js` | `js/chartlab.js`、`js/sync.js` |
| `radar-library-uploads-v1` | localStorage | [{`id` str、`by` str、`name` str、`folder` str、`dept` str、`desc` str、`updated` str、`size` int、`type` str、`keywords` []、`url` str?、`path` str?（伺服器模式）、`b64` str?（本機模式或還沒搬移的舊檔，不會推上伺服器）、`legacy` bool?（伺服器上的舊紀錄，內容還沒搬到雲端）、`sheets`?（預覽）、`deleted` bool?（墓碑）}] | `js/library.js`、`js/sync.js`、`js/files.js`（搬移） | `js/library.js`、`js/sync.js`、`js/files.js` |
| `radar-sync-v1:` | localStorage（後面接帳號編號） | `ver` int、`after` str（分批拉到一半的位置）、`cid` str（快取標記）、`h` {集合: {項目: 雜湊}}（上次同步的紀錄） | `js/sync.js` | `js/sync.js` |
| `radar-task-refs-v3` | localStorage | {任務編號: [{`id`、`why`}]}（AI 挑的相關資料） | `js/collab.js` | `js/collab.js`、`js/task-refs.js` |
| `radar-ai-model` | localStorage | 使用者選的模型 str（`auto` 或模型編號） | `core.js` | `core.js` |
| `radar-assistant-mode-v1` | localStorage | AI 研究助理的模式 str（`chat`／`agent`，F51） | `views-ai.js` | `views-ai.js` |
| `radar-font-v1` | localStorage | 字級 str（`s`／`m`／`l`，F63；套在 `html[data-fs]`） | `js/compare.js`（`R.setFontSize`） | `js/compare.js` |
| `radar-tour-v1` | localStorage | 這台電腦看過導覽或按過「不用了」 str（`"1"`，F181）；沒有時登入後左下角問一句 | `views-system.js`（`R.tour`、`R.tourHint`） | `views-system.js` |
| `radar-asst-size-v1` | localStorage | 小助手的視窗大小 str（`small`／`big`，F122；套在 `.asst.big`） | `js/assistant.js`（`setSize`） | `js/assistant.js` |
| `radar-compare-cats-v1` | localStorage（伺服器帳號模式經團隊同步，集合 `compare_cats`） | （停用，F72：不再讀寫，舊資料不刪）比較表的自訂分類 [{`id` str、`name` str、`criteria` {`line`、`cur`、`pay`、`banks` str 或 null、`company` str[] 或 null}、`by` str?（建立者帳號）、`u` int（更新時間 ms）、`deleted` bool?（墓碑）}]（F62） | `js/compare.js`（`R.compareCats`）、`js/sync.js` | `js/compare.js`、`js/sync.js` |
| `radar-compare-wb-v1` | localStorage | 相似商品工作台最近 20 次 [{`id` str、`kind` `insurance`／`funds`、`base` str、`same` str[]、`need` str（打的字）、`text` str（相似條件，顯示與匯出用）、`rows` [{`label`, `cells` {編號: {`status`, `value`?, `quote`?, `page`?}}}]、`u` int}]（F72） | `js/workbench.js` | `js/workbench.js`、`js/compare.js`（`R.workbenchSaved`） |
| `radar-position-drafts-v1` | localStorage | 商品開發分頁存的草稿。2026-12-16 起（F125）：`{version: 2, drafts: [{`id` str、`name` str（預設「草案A」，改過名就是使用者的名稱）、`letter` str（A、B…Z、AA）、`at` str（ISO）、`type` `VA`／`VUL`／`VL`、`base_id` str 或 null、`patch` {}（跟 `PositionCore.applyPatch()` 同一種）、`scenario` {`premium`、`currency`、`r` 投資報酬率（0.03＝3%）、`hold` 持有年數（1–10）、`age`、`sum_insured`}}], next_letter: {原版編號或 `_blank`: 下一個字母的序號}}`；沒有上限、刪掉的字母不再用。F108 的舊格式（上面那種物件的陣列，新的在前、同名覆蓋）讀進來時由 `PositionDrafts.parse()` 依存檔時間補字母，下次存檔就寫成新格式；`r`、`hold` 是 F124 加的，舊草稿沒有時用 0%、10 年 | `js/position.js`（經 `js/position-drafts.js`） | `js/position.js`、`js/compare.js`（`R.positionDrafts()`）、`js/assistant.js` |
| `radar-compare-coi-v1` | localStorage | 比較表保險成本那一列的年齡、性別 JSON `{ age, sex: "m"｜"f" }`（F135；沒有＝45 歲男） | `js/compare.js` | `js/compare.js` |
| `radar-compare-rounding-v1` | localStorage | 比較表的小數位數取位模式 str（`company` 依各公司標示規則〔預設〕／`unified` 統一比較基準） | `js/compare.js` | `js/compare.js` |
| `radar-lang` | localStorage | `zh`／`en` | `js/i18n.js` | `js/i18n.js` |
| `radar-theme` | localStorage | `light`／`dark`／`system` | `auth.js` | `auth.js` |
| `radar-market-open` | localStorage | 市場數據展開的分類 | `views-market.js` | `views-market.js` |
| `demo_role` | localStorage | 示範角色 str | `js/roles.js` | `js/roles.js` |
| `mock_banner_closed` | localStorage | 是否關掉模擬資料橫幅 | `js/components.js` | `js/components.js` |
| `radar-files` | IndexedDB（store `files`，keyPath `id`） | {`id`、`name`、`type`、`size`、`blob`}，**本機模式**的聊天附件（只在傳送者的電腦）；伺服器模式不再寫入，舊的由搬移上傳後刪掉 | `js/collab.js` | `js/collab.js`（含 `_migrateFiles`） |

### 3.6 外部資料來源（都由爬蟲 repo 抓取）

知識庫另外：唯讀讀爬蟲的 `intel.db`（`CRAWLER_DB_PATH`；2026-11-27 起 clone 在 `~/Desktop/Market-Insight-Platform`，跟網站 repo 並排），並照新聞的原文網址去抓全文（經濟日報、自由時報、中央社等，遵守 robots.txt）。

各壽險公司官網商品條款（法巴、國泰、富邦、凱基、台灣人壽）；兆豐、華南、永豐銀行官網保險商品上架清單；國泰、保誠、凱基、台灣人壽、南山官網宣告利率；金管會新聞稿、法規草案預告、裁罰；保發中心法規異動與函釋；保發中心保費收入（104113）、保險局公司指標（7191）；新聞 RSS（中央社、自由時報、經濟日報）；FRED（美債殖利率等）；行政院主計總處（政府資料開放平臺 6019、9663）；聯徵中心房貸、國發會人口。各來源最後抓取時間在 `REAL_DATA.sources`。

### 3.7 刻意不存的資料

- 法巴或銀行的真實內部資料、真實客戶資料（競賽限制）。
- 密碼明文：伺服器只存 scrypt 雜湊；本機模式存 SHA-256 雜湊。
- AI 金鑰：只在 Vercel 環境變數；團隊密碼只存在使用者自己的瀏覽器。
- 銀行銷量、客群輪廓、保費樣本、投資標的：沒有公開來源，`real-db.js` 清空。
- 刪除紀錄：同步沒有刪除功能，訊息、任務、圖表不會被同步刪除。
- 伺服器帳號模式下，檔案內容不進 localStorage、IndexedDB、Redis（README R12）；只存中繼資料與網址。
- 知識庫（新聞全文、知識卡、索引）不進 git、不部署到線上（README R16、明確不做）；只在 `kb/data/`。

### 3.8 知識庫 `kb/data/kb.db`（SQLite；只在 Brian 的電腦，不進 git）

由 `kb/build.py` 寫入、`kb/index.py` 與 `api/_kb/search.js` 讀取。另有 `kb/data/cache/<sha256 前 32 碼>.html`：新聞頁原始 HTML 快取。

| 表 | 欄位（型別） | 說明 |
|---|---|---|
| `meta` | `k` str PK、`v` str | `built_at`：最後建置時間 |
| `docs` | `key` str PK（`site:N500`、`crawler:<source_id>:<item_key>`、`clause:<raw_doc_id>`）、`kind` str（`news`／`reg`／`notice`／`clause`）、`source`、`site_id`（`N…`／`G…`／`P…`，對不到時空）、`title`、`date`、`url`、`company`（網站公司代碼）、`line`（戰場）、`content_hash`、`pipeline`、`text_source`（`fulltext`／`lead`／`summary`／`clause`）、`fetch_status`（`ok`／`failed`）、`fetch_error`、`text_len` int、`updated_at` | 每份文件一筆；`content_hash`＋`pipeline` 沒變就不重做 |
| `cards` | `doc_key` str PK、`json` str（知識卡：`category`、`companies`、`lines`、`points`、`numbers`[{`value`、`unit`、`what`、`quote`}]、`products`、`impact`、`summary`）、`model`（`供應商/模型`）、`dropped` str（被驗證丟掉的值）、`created_at` | 新聞與法規才有；條款沒有 |
| `chunks` | `id` int PK、`doc_key`、`ord` int、`path`（出處路徑）、`text`、`kind`、`site_id`、`url`、`date`、`page` int、`company`、`line`、`is_card` int | 檢索單位 |
| `chunks_fts` | FTS5（`path`、`text`；`tokenize='trigram'`；外部內容表 `chunks`） | 關鍵字索引 |
| `vectors` | `chunk_id` int PK、`model` str、`dim` int、`vec` blob（float32） | 本機 Ollama 的 embedding；沒裝 Ollama 時是空的 |

### 3.9 商品說明書 `data/prospectus/prospectus.db`（SQLite；只在本機，不進 git）

`scripts/fetch_prospectus.py` 產生；給前端的精簡版是 `data/prospectus/prospectus.json`（進 git），格式見 `data/prospectus/README.md`。

| 資料表 | 欄位 | 重點 |
|---|---|---|
| `docs` | `sha256` PK、`co`、`title`（第一頁商品名稱）、`issue_ym`（發行年月，民國，如 `115-07`）、`filing_no`（備查／核准文號）、`doc_url`、`source_page`、`local_path`、`bytes`、`pages`、`fetched_at` | 一份說明書一列；同一份對多個商品只存一次 |
| `product_docs` | `product_id` PK（`real-data.js` 的 `P…`）、`co`、`product_name`、`sha256`（找不到時空）、`status`（`ok`／`not_found`／`error`）、`note`（找不到的原因）、`checked_at` | |
| `pages` | `sha256`、`page`、`text` | 每頁全文（`pdftotext -layout`） |
| `pages_fts` | FTS5（`text`；`sha256`、`page` 不索引；`tokenize='trigram'`） | 全文搜尋；3 字以上的詞 |
| `fetches` | `url` PK、`sha256`、`note`、`fetched_at` | 抓過的 PDF 網址，重跑時不重抓 |

觀測站的表（F77；`scripts/fetch_insinfo.py` 產生，來源是保險業公開資訊觀測站，值照網頁印）：

| 資料表 | 欄位 | 重點 |
|---|---|---|
| `insinfo_products` | `product_id` PK、`co`、`uid`（公司統一編號）、`proc`（觀測站商品代碼）、`ins_name`、`line_type`（險別）、`first_filing_date`、`first_filing_no`、`last_filing_date`、`last_filing_no`、`status`（`ok`／`not_found`／`ambiguous`／`error`）、`note`、`fetched_at` | 對不到時 `note` 列候選 |
| `insinfo_sections` | `product_id`＋`section`（1、2、3、5、6、7、8）PK、`text`、`html`、`fetched_at` | 每個分頁的正文與原 HTML 片段 |
| `insinfo_cv_table` | `product_id`＋`seq` PK、`sum_insured`、`currency`、`sex`、`condition`、`pay_period`、`term`、`pay_pattern`、`basis`（含／不含生存金）、`age`、`policy_year`、`reserve`、`surrender_value`，與 `*_raw` 原字串 | 保單價值準備金與解約金例表 |
| `insinfo_loading` | `product_id`＋`seq` PK、`age`、`loading_text`、`group_text`、`high_sa_text`、`is_minmax` | 預定附加費用率，原文字不拆 |
| `insinfo_files` | `product_id`＋`section`＋`link_id` PK、`label`、`file_name`、`sha256`、`local_path`、`bytes`、`status`（`ok`／`pending`／`error`／`skipped_generic`／`skipped_have_clause`）、`note`、`fetched_at` | PDF、Word 全文另存 `docs`、`pages`、`pages_fts`（`docs.title` 開頭「觀測站附件」） |

進 git 的：`data/prospectus/insinfo.json`（索引）、`insinfo-links.json`（`{編號: 商品頁網址}`）、`data/clauses/insinfo.json`（`{編號: "data/clauses/insinfo/P741.pdf"}`，沒有官網條款的商品，加上官網條款抓不下來的富邦投資型 19 張，F88）。同一個資料夾的 `{編號}-cost.pdf` 是「保險商品成本分析」附件（F89），不進索引，`compare-fields.json` 的 `doc: "cost"` 直接用這個路徑。附件是 Word 的 44 份是轉檔（P688、P707、P792、P794–P796 是 F114 轉的）：LibreOffice 無介面模式用 fontconfig 找字型、不套設定檔的字型替換表，所以 (1) `--convert-to fodt`，(2) 把 .fodt 裡的新細明體、細明體、標楷體等字型名稱直接換成 Songti TC、Heiti TC，(3) 用 `FONTCONFIG_FILE` 指到一份列了 `/System/Library/Fonts`、`/System/Library/Fonts/Supplemental` 的 fonts.conf，再 `--convert-to pdf`（少一步中文都會整片空白，轉完一定要看畫面、`pdffonts` 要看到中文字型），再用 `fetch_insinfo.py --publish-costs --converted <資料夾>` 放進來；只有公式、沒有比值表的不放。

### 3.9a 觀測站解約金例表 `data/insinfo-cv.json`（進 git；F154）

`python3 scripts/export_cv_table.py` 從本機 `prospectus.db` 的 `insinfo_cv_table`、`insinfo_products` 產生；不手改。超過 2 MB 要改成依商品拆檔（現在 0.4 MB）。

```
{ "_meta": { generated_by, source, products, rows, excluded: [幣別待確認的商品], ambiguous: [同一條件印了兩種數字的商品] },
  "P677": { url（觀測站分頁）, as_of（最近一次備查日，沒有就是第一次）,
    groups: [ { sex, pay_period, term, pay_pattern, basis, sum_insured, currency, condition, rows: [[age, policy_year, reserve, surrender_value], …] } ] } }
```

- 值照觀測站印的；同一個條件、年齡、保單年度完全重複的列只留一列；印了兩種數字的商品整張不出（`ambiguous`）。
- 讀的程式：`js/api.js` `cvTable()`（匯出時才讀）→ `js/compare-core.js` `actuarialRows(table, { cv })`、`actuarialSheets()` 的「欄位說明」。長表的「數值幣別」把 `currency`（「新台幣」等）換成 ISO 代碼（F170）。

### 3.9b 保發中心商品資料 `data/tii/`（JSON 進 git；PDF 只在本機；F157）

另一個 session 用瀏覽器從保險事業發展中心「保險商品查詢資料庫」（https://insprod.tii.org.tw/ ，要人輸入驗證碼）抓的，`data/tii/build_tii.py` 整理；說明與重抓方法見 `data/tii/README.md`。日期由民國年轉西元，沒載明的是 null。

```
tii-products.json
{ "meta": { source, fetched_at, total_life_products_in_tii, matched, unmatched: [編號], notes },
  "products": { "P400": { tii_id, tii_name, status（未停售／已停售：每一版都停售才算）, first_sale, latest_sale, stop, appr_date, appr_no, company, match_note,
      versions: [{ tii_id, name, sale, stop }]（新到舊）, riders: [{ name, tii_id }], files: { 商品內容說明｜保單條款｜要保書｜費率表｜理賠文件｜簽署人員名冊: [{ file, open2_id }] } } } }

tii-not-in-site.json
{ "meta": { note }, "products": [{ tii_id, name, sale }] }   // 未停售、網站沒收錄的投資型／分紅／利變（含重複版本）

tii-status.json（scripts/export_tii_status.py 從 tii-products.json 產生；F158）
{ "_meta": { generated_by, title, url, as_of, products }, "P400": { status, stop, appr_date, appr_no, tii_name,
    std_premium?: { value, display, unit, detail, formula?, doc: "tii", age, terms: [{ term, m, f }] } } }   // F166
```

- `pdf/`：`Pxxx_C.pdf`（費率表）、`Pxxx_F.pdf`（商品內容說明），同一張對到兩個編號時寫成 `P689_P690_C.pdf`；`manifest.tsv` 對照保發中心原檔名。
- `tii-status.json` 的讀者：`js/api.js` `compareDocs()`（比較表 `tii_status`、`tii_filing` 兩列）與 `mockGetProduct()`（商品頁）、`api/_agent/data.js` `docs().tii`（`compare_table`、`get_product`）。
- `std_premium`（F166）：比較表文件（`compare-fields.json`）沒有年繳保費的 14 張傳統型，從費率表 `pdf/Pxxx_C.pdf` 讀 40 歲那一列（P701、P702 的表從 50 歲起，讀 50 歲）；格式跟 `compare-fields.json` 的欄位一樣。`terms` 是每萬元保額的男女保費（每千元的表已 ×10）；標題是最短的分期繳年期（沒有才用躉繳）的男性；房貸壽險 P677 讀平準型躉繳，`value` 換成每百萬保額。`js/compare-core.js` `withTii()` 只在文件沒有時補上，文件有的不蓋；`get_product` 的 `tii.std_premium` 帶 `display`、`detail`。本機沒有 PDF 時腳本沿用上一次的值。
- 讀的程式：`js/data-fixes.js` 的 `STOPPED` 照 `status` 寫成清單（不在執行時讀這個檔）；`tools/test_compare.mjs` CP69 核對清單跟檔案一致；`scripts/fetch_declared_rates.py`（F147）讀兩個檔判斷現售。欄位名稱不改。

### 3.10 條款資料 `data/clauses/clauses.json`、`data/clauses/quotes.json`（進 git；F68、F71）

`tools/extract_clauses.mjs` 從條款 PDF（`data/clauses/pdf/`，不進 git）產生。網頁 `js/api.js` 與 agent `api/_agent/data.js` 讀它，傳給 `CompareCore.build(…, { docs: { clauses, prospectus } })`。

```
{ "_meta": { generated, tool, products, pdf, tables, none },
  "P400": { url（條款網址）, status: "ok"|"not_pdf"|"no_text", note?, pages,
            surrender: { kind: "table"|"none"|"unparsed", page, rates[10]|null, rule: "vertical"|"horizontal"|null, excerpt, note?,
                         hl?: [{ page, rects: [[x0, y0, x1, y1]] }], sub?: { "y1": hl } } | null,
            admin?: { kind: "table"|"fixed"|"none"|"absent"|"unparsed", page, rates[10]|null, tiered, fixed, excerpt?, hl? },
            pageOf: { 比較表欄位 key: 條款頁碼 } } }
```

- `surrender.kind`：`table` 解析出逐年費率（第 1–10 年都有數字）；`none` 條款寫「解約費用 無」（逐年 0）；`unparsed` 找到段落但不採用（第 1 年跟爬蟲的上限不同、或爬蟲有上限但條款寫無），比較表照舊模擬。
- 不解析的表（只給頁碼與段落，或什麼都不給）：超額保費帳戶、依繳費次數收、A／B 型分開列。
- `hl`（F69、F80）：螢光筆要畫的字在 PDF 上的位置（那一格的數字或關鍵詞，不是整段），每頁一組方框，一筆一個，座標是頁寬、頁高的 0–1 比例（左上角起算），頁是 `page` 或下一頁；原文裡對不到就沒有 `hl`。`sub`（F80）：小格編號 → 同樣格式，解約費率是 `y1`–`y10`。兩者各寫在同一列。
- `admin`（F70）：後收費用 `{kind, page, rates[10]|null, tiered, fixed|null, excerpt?, hl?}`。`rates` 是每月費率（%）；`fixed` 是 `{amounts: [[幣別, 金額]…], waivable（達門檻免收）, years（只收前幾年，沒限制是 null）}`；`tiered` 是有分級，`rates`、`fixed` 列最高一級。`kind`：`table` 有逐年費率；`fixed` 只有定額（`rates` 全 0）；`none` 條款寫「無」；`absent` 費用表沒列這一項（沒有 `excerpt`）；`unparsed` 有收但條件太複雜，不猜。找不到費用表就沒有 `admin`。
- `pageOf`：條文標題（`第 N 條`）對到的欄位：`withdrawal`、`death_type`、`min_guarantee`、`coverage`、`distribution`、`bonus`、`pay`；有附表時 `surrender_years`、`surrender_free_from`、`surrender_schedule`、`break_even` 是附表那頁。
- 2026-12-12：268 個有條款網址的商品，248 份是 PDF（富邦 20 個網址是網頁）；205 張逐年表＋30 個「無」，另由 8 個 agent 逐頁對過 PDF 原文（235 個正確、1 個 A／B 型改成不解析）。2026-12-13 補法巴 8 張後是 276 個網址、256 份 PDF、211 張逐年表＋32 個「無」。
- `data/clauses/text.json.br`（F72，進 git）：brotli 壓縮的 JSON `{ _meta: { generated, products, registry }, 編號: [第 1 頁文字, 第 2 頁文字, …] }`；368 份，其中 112 份沒有官網條款，用觀測站的條款 PDF（`data/clauses/insinfo.json`；跟比較表的出處開同一份，頁碼才對得上）；文字 NFKC、頁尾拿掉。

`data/clauses/quotes.json`（F71）：其他條款欄位的原文段落，同一支工具產生，只有網頁讀（`API.compareQuotes()`）。一個商品一列。

```
{ "_meta": { generated, tool, products, quotes, from_prospectus },
  "P400": { 比較表欄位 key: { doc?: "prospectus", page, excerpt, hl?: [{ page, rects }] } } }
```

- 欄位 key：`company`、`product_type`、`launch`、`currency`、`pay`、`death_type`、`min_guarantee`、`coverage`、`distribution`、`bonus`、`withdrawal`、`front_fee`。沒有 `doc` 是條款；`doc: "prospectus"` 是說明書（條款找不到才用）。`hl` 同上。
- `data/pdf-hosted.json`（F74）：`{"P635|clause": Blob 網址}`，放在網站檔案空間的 PDF，253 份：台灣人壽條款 32、富邦說明書原檔 10、壓小的說明書 211（F78，網址有 `/slim/`；法巴 123、國泰 48、凱基 33、富邦 7）；`tools/host_pdfs.mjs` 寫、`api/pdf.js` 讀。不收錄的商品（F114）從這裡拿掉，檔案空間裡的檔沒刪。
- `data/site-pdf.json`（F114）：`{"_說明", "P784|clause": "data/site-pdf/P784-clause.pdf"}`，保險公司擋伺服器、檔案空間還沒有的 13 份（富邦 P784–P787 條款與說明書、P578、P586 說明書，台壽 P788、P790、P791 條款），檔案放在 `data/site-pdf/`，跟官網原檔一樣；`js/compare.js` 的檢視器先看這裡（預先讀條款時也先看，在這裡的就不去要，F178），直接讀、不經 `/api/pdf`。上傳到檔案空間後可以拿掉。F178 起共 52 份：加台灣人壽說明書 17 份（正式網站抓不到、回 502）與擋伺服器的官網 DM，鍵是 `<文件代號>|web`。
- `data/web-pdf.json`（F121）：`{ _說明, docs: { "<網址 sha1 前 12 碼>": 原網址（不含 #） }, hl: { 商品編號: { 欄位 key: [{ page, rects: [[x0,y0,x1,y1]…] }] } } }`。`tools/web_pdf.mjs` 從 `data/compare-fields.json` 的 doc "web" 格子產生，只列內容是 PDF 的網址（94 份；台灣人壽、富邦網站擋 Vercel，不列）；`api/pdf.js` 的 `doc=web` 只送這裡的網址；`js/compare.js` 點 DM、官網格子時用 `docs` 找編號、`hl` 畫螢光筆。台灣人壽 P635、P640 的說明書另外放進 `data/site-pdf.json`（F121）。
- `data/hl-manual.json`（F178）：`{ _說明, quotes: { 編號: { 欄位: { doc, page, hl?, sub? } } }, web: { 編號: { 欄位: [{ page, rects }] } }, cells: { 編號: { 欄位: { web: 文件代號, hl } } } }`，人工核對過的螢光筆：`quotes` 蓋過 `compare-quotes.json`（1,388 個說明書情境格、逐年帳戶管理費等），`web` 蓋過 `web-pdf.json` 的 `hl`（135 張商品的 DM 格），`cells` 是條款沒寫、改開 DM 的格子（8 張新台幣商品的幣別）。`rects` 是 0–1 比例，照原樣畫、不放大成整句。重跑 `extract_fields.mjs` 或 `web_pdf.mjs` 後，數值或 DM 換了的格子要重新核對。
- 段落裡要寫到那一格的值才有；沒有這個 key 就是沒有原文可以點。商品改了值要重跑。

### 3.11 比較表的值 `data/compare-fields.json`、`data/compare-quotes.json`（進 git；F76、F79）

`node tools/extract_fields.mjs` 產生。投資型讀本機的條款與說明書 PDF（不進 git），本機沒有條款的用 `data/clauses/insinfo/` 那一份（`clauseFile()`）；非投資型（F79）讀 `data/clauses/insinfo/` 的條款 PDF（進 git）與本機 `prospectus.db` 的 `insinfo_*` 表，沒有資料庫時沿用上次的值。不手改；條款改版或規則改了要重跑。

```
{ "_meta": { generated_by, products, clause_docs, prospectus_docs, counts, trad_products, trad_counts, conflicts: { 編號: [{ key, clause, clause_page, prospectus, prospectus_page }] } },
  "P400": { 欄位 key: { display, value?, unit?, detail?: [[標籤, 文字]], formula?, rates?: [10 年], plans?: [{ name, rates }], pay?: [[繳費次數, 費率]], cells?, cond?, row?: { y, nth }, doc: "clause"｜"prospectus"｜"cost"｜"registry"｜"web", page?, sec?, basis?, title?, url?, as_of? } } }
```

- F183：`loss_y1` 照舊存「第 1 年損耗」（`value`、`display`、`formula` 都是損耗），比較表顯示時才換成「第 1 年保本率」（`js/compare-core.js` `keepCell`）。`leverage`＝保障 ÷ 累積保費：DM 範例（`doc: "web"`）年繳的公式是「基本保額 X ÷ 累積保費（年繳保費 Y × N 年 ＝ Z）」，投資型說明書範例是「繳費期滿（第 N 年）身故給付 X ÷ 累計已繳保費 Y」或「範例每年持續繳費，看第 10 年：…」；`row` 是那一列、第幾個同樣的身故給付數字（0% 情境那一格），只給畫線用。

- 欄位 key 跟比較表的列一樣。沒有這個 key＝文件沒寫、讀不準，或兩份文件不一樣（在 `conflicts`），畫面顯示「條款未載明」。文件寫明不收、不提供的是 `display: "無"`；給付類在條款與說明書都沒有的是 `display: "未提供"`（`value: 0`）；`basis` 是這兩種的依據：`explicit` 文件明寫、`absent_in_full_clause` 完整文件裡沒有這一項。`surrender_schedule` 只存 `rates`／`plans`／`pay`，沒有 `display`，畫面的字由 `js/compare-core.js` `surrenderCell()` 寫。
- 非投資型（F79）：`doc: "registry"` 是觀測站的法定揭露，`sec` 是分頁號（成本分析等附件在第 1 頁），沒有 `page`；`find` 是那一個分頁裡要標亮的字（已編碼的文字片段，第一個是欄名），`docSrc()` 接成 `insinfo-links.json` 的網址＋`#:~:text=…`；`doc: "cost"`（F89）是觀測站附件「保險商品成本分析」PDF `data/clauses/insinfo/{編號}-cost.pdf`，`page` 是第幾頁；`basis: "absent_in_full_clause"` 在非投資型是完整條款裡沒有這一項給付或選擇權，沒有 `page`，`compare-quotes.json` 也沒有這一格。
- `doc: "web"`（F93）：商品 DM 或保險公司官網的值，`title` 是來源名稱、`url` 網址、`page` PDF 頁碼、`as_of` 日期；`compare-quotes.json` 沒有這一格，側邊面板放「打開商品 DM」或「打開官網頁面」。`_meta.web_values` 是格數。投資型 `declared_rate` 的 `basis: "absent_in_full_clause"` 是條款與說明書都沒有貨幣帳戶。
- 來源檔 `data/web-facts.json`：`{ sources: { 編號: { title, url, as_of, read? } }, no_account: [商品編號], facts: { 商品編號: { 欄位 key: { display, value?, detail?, src, page?, override? } } }, examples: { 商品編號: { src, example: { who, term, pay, sa 保額, premium 保費, page, more? }, par?: { y10, y20, low10, low20 身故總額, rates: [最可能, 較低], page, note? }, cv1? 第 1 年解約金, ratio?: { who, term, y: { 年度: 比值% }, rate 計息利率, page } } } }`。`read: true`＝文件沒印日期，`as_of` 是讀取日。`override`：只有條款寫「依公司網站公告」，或高保額折扣只有觀測站第 7 節附加費用率表高保額欄的「無」時才換掉（那一欄講附加費用率的算法，不是有沒有保費折扣；F147）。高保額折扣的 `detail` 第一列是「依據」（保額、保費、表定年繳保費、年化保費…），之後每級一列（「7 年期 USD 1萬–2萬」→「1%」，下限含、上限不含），DM 有印合併折扣上限的另一列。
- `nonmed_limit`（F147）：免體檢上限，`detail` 每個年齡段一列；投資型讀說明書（`value` 是第一段的金額，新臺幣元），房貸壽險讀 DM。投資型的 `discount` 是高保費折減（保費費用率或帳戶管理費依繳費金額分級；`display` 是費率最低那一級的門檻與費率，`detail` 每級一列、其他幣別的門檻各一列），沒有 `value`（非投資型的 `discount.value` 是最高折扣 %）。
- `coi.ages`（F135）：條款保險成本表逐歲的 `[年齡, 男, 女]`，已換成每月每萬元淨危險保額（`value`、`detail` 照舊是 45 歲男與 35／45／55 歲）；比較表選別的年齡、性別時從這裡查。
- `av_ratio.cells`：`[{ label: "0%", values: [{ year, av 帳戶價值, cv 解約金, paid 累計已繳保費 }] }]`，只有說明書印的情境，年度 1、3、5、10；`cond` 是範例的年齡、性別、保費。
- `plans`（A／B 型）、`pay`（依繳費次數）用在解約費率不是單一逐年表的商品。
- `funds`（F88）：連結投資標的的種類，`display` 用「・」連接，只有「共同基金、ETF、全委帳戶、債券、結構型商品、其他（詳見批註條款）」這幾種；`detail` 的「另有」是暫放用的貨幣帳戶，「投資標的清單」是批註條款名稱。`coverage`：投資型只有 `real-data.js` 沒填時才有，是條款封面的給付項目；`code`：富邦、凱基等印在頁首或封面的商品代碼。
- `data/compare-quotes.json`：`{ 編號: { 欄位 key: { doc, page, excerpt, hl, sub? } } }`，格式同 `quotes.json`；`sub` 是小格的位置：解約費率 `y1`–`y10`、帳戶價值比 `情境|年`（例如 `0%|5`）（F80）；「未提供」又沒有字可以指的沒有 `hl`，畫面不放連結，每個值都有一段（「未提供」除外）；觀測站的是 `{ doc: "registry", sec, excerpt }`。

### 3.12 條款檢索 `data/rag/`（進 git；F81）

`node tools/build_rag.mjs` 產生，`api/_rag/search.js` `index()` 讀。不手改；有新 PDF 或改了切段規則要重跑。`.br` 都是 brotli 壓縮。一段約 420 字；內容一樣的段落只存一次。

- `docs.json.br`：JSON，`docs`（每份文件：檔案、標題、種類 `clause`／`prospectus`／`filing`、頁數、對應的商品編號 `ids`，對不到商品的是空的）與 `heads`（章節標題清單）。
- `text.br`：每段一筆，用 `\u0000` 分開；一筆是「標題在 `heads` 的位置」＋`\u0001`＋內文。
- `index.br`：開頭三個 uint32（詞數、段數、索引筆數），之後五塊，每塊前面是 uint32 長度：詞（換行分開）、每個詞出現在幾段、每段長度（uint16）、每份文件依序有哪些段落與頁碼、每個詞的段落清單。整數用 varint。
- `ocr.json`：沒有文字層的 PDF 的文字，手動維護，是建置的輸入。

### 3.13 規格定位的費用級距 `data/positioning-fees.json`（進 git；F90）

`node tools/build_positioning.mjs` 產生，讀本機條款 PDF。比較表只存最高一級，試算要整張表，所以另外存。不手改。

```
{ "_meta": {…},
  "P400": { load: { tiers: { USD｜TWD｜…｜"*": [[保費下限, %], …] }, installments: 分幾個月收, target?: true, doc, page },
            acct: { tiers: { 幣別: [[保費下限, [第 1–10 年每月 %]], …] }, note?, doc, page },
            maint: { amount: { 幣別: 每月金額 }, waive: { 幣別: 免收門檻 }, step?, from_year, to_year, note?, doc, page },
            bonus: { items: [{ type: "avg_av"｜"month_av"｜"fixed", from｜at, to?, rate｜tiers }], note?, doc, page }, issues?: { 項目: 為什麼沒讀 },
            example_zero?: { keys: ["load"｜"acct"｜"maint"], doc, page } } }
```

- `"*"` 是不分幣別。沒有某個 key＝條款沒寫或讀不準，試算時列為缺資料，不當 0。例外是 `example_zero`：說明書 0% 報酬的範例證明沒有收的項目（README R22），目前 10 張；`doc`、`page` 是範例的出處。使用者在草稿改了那一項，就不再用這個。
- 草稿不存檔，沒有新的資料表或 localStorage 鍵（2026-12-15 起可以存草稿：localStorage `radar-position-drafts-v1`，F108；2026-12-16 起改成草案A、B…與匯出入檔，F125–F130）。

### 3.14 規則條文原文 `data/position-rule-texts.json`（進 git；F101）

```
{ "_說明": "…", "R26": { "text": "條文原文", "source_url": "…", "checked_by": "姓名", "checked_at": "YYYY-MM-DD" } }
```

- 只放人工逐字對照官方頁面核對過的條文；Claude Code 不填、不設 `verified:true`。沒有的規則，畫面只放條文連結。
- 商品開發 agent 的 `dev_explain`（`focus:"rule"`）讀；伺服器不存草稿，紀錄只寫遮罩後的內容到 log（`[dev-agent]`）。

### 3.15 投資標的 `data/fund-links.json`（進 git；F110）

`python3 scripts/extract_fund_links.py` 產生（讀本機 `prospectus.db` 與說明書 PDF，兩者都不進 git）。不手改；說明書改版或腳本改了要重跑。有說明書的五家：法巴 125 張（P480 的表格抽不到，不在檔案裡）、國泰 55、富邦 24、凱基 39、台灣人壽 19（F120）；6,222 檔不同的標的。

```
{ "_meta": { built_at, from, companies },
  "P400": { as_of: "2026-02-28", rebates: [{ inst, share, sponsor, other, page }], funds: [[標的鍵, 頁碼(, 費用表頁碼)]] },
  "_funds": { "F0123456789": { name, type: "fund"｜"etf"｜"managed"｜"money", code, manager, region, cur, risk, kind, fees: { mgmt, trust, custody, acct, buy, redeem, total },
      ret: { y1, y2, y3, sd }, stop_profit: null, payout: { has, rate_text, tiers, freq }｜null, rebate_text, note, as_of, index?, exchange?, content? } } }
```

- 同一檔標的常出現在幾十張保單（同一份批註條款），每檔只存一次（`_funds`，鍵＝"F"＋內容的 sha1 前 10 碼）；保單裡只放鍵與那張說明書的頁碼。全部攤開會超過 25 MB，這樣 5.2 MB（gzip 0.76 MB）。
- 值都照抄說明書：費用是原文字串（「1.70%」「不多於0.7%」「無」），報酬與標準差是數字（五家印的都是累積報酬）；沒印的是 null，畫面顯示「條款未載明」（貨幣帳戶沒印的寫「不適用」）。`stop_profit` 五家的說明書都沒寫，全部 null。`content`：貨幣帳戶的投資內容；`note`：國泰的停泊標的、台灣人壽 112-06-30 前才能選的帳戶等說明。
- `rebates` 是「通路報酬揭露」那一頁的每一家投資機構（照抄）；`rebate_text` 是標的名稱或管理機構只對到一家時，那一家的通路服務費分成，對不到或對到好幾家就是 null。
- `payout`（全委帳戶）：`has` 是介紹表的「撥回 有／無」，`tiers` 是每一級的原文（最後一級最高），`freq` 是「月」「雙週」等。比較表「類全委撥回／再投入」（F136，`CompareCore.payoutSide()`）先看名稱（轉投入、累積、不撥回…算再投入；撥現、撥回、提解、月配…算撥回），名稱看不出來才看 `has`，都沒有算未載明。
- 跨商品標的比較（F137）：同一檔＝`name` NFKC、去空白後相同（貨幣帳戶加公司代碼，不跨公司併）；比較表網址的 `xf=保單:標的鍵,…`（`保單:標的鍵` 是清單第一張有它的保單那一份；別張保單的鍵也認得，`alts`）。
- 讀的程式：`js/compare-core.js` `fundLinks()`（網頁經 `js/api.js`、agent 經 `api/_agent/data.js`）。

### 3.16 市場業績統計 `data/market/stats.json`（進 git；F145）

`python3 scripts/fetch_market_stats.py` 產生（`--offline` 不連網、用 `data/market/raw/` 與快取重建）；不手改。全部是公司層級或全業界的一手統計，**單一商品的銷量不公開，沒有收**。

```
{ "meta": { built, note },
  "fype_monthly": { title, unit: "新臺幣元", basis, source: { name, url, page, made, files, note }, months: ["2026-01", …],
      lines: { life, accident, health, annuity, total },
      series: { "_market"｜公司代碼｜統計表名稱: { name, id｜null, life: [每月], accident, health, annuity, total } } },
  "industry_fyp_monthly": { unit: "百萬元", basis, source: { name, url, valid }, months, all: { life, accident, health, annuity }, inv: { life, annuity }, trad: { life, annuity } },
  "channel_annual": { unit: "百萬元", basis, source, years, columns: ["保費收入合計", "保險業務員", "保險代理人", …], lines: { life｜…: { "2025": { 欄: 值 } } } },
  "company_premium_annual": { unit: "千元", basis, source, years, companies: { 代碼｜名稱: { name, id, years: { "2025": { life, accident, health, annuity, individual, group, total } } } } },
  "liaroc_latest": { period: { roc_year, year, to_month }, fyp: { columns, trad, inv, total: [本期, 去年同期, 成長率] }, channel_fyp: { columns, rows: { 保費收入, 比率（％）, 個人壽險, … } }, source } }
```

- `fype_monthly`：保發中心「人壽保險業初年度保費等價標準統計速報表」（https://pivot.tii.org.tw/lifesta/FYPE_Report.xls）。FYPE＝躉繳與彈性繳保費以 10% 計、定期繳 100%，跟壽險公會新聞稿的「初年度保費」不同。網站只留最新一期（當年 1 月到最近一個月），所以每期原檔存進 `data/market/raw/`，重建時月份合併、新的蓋舊的。17 家以外的公司（臺銀、三商美邦、宏泰、中華郵政）用統計表名稱當鍵；`_market` 是全業界合計。2026-11 那期 21 家、2026-01 至 11 月。
- `industry_fyp_monthly`：保發中心「壽險互動式統計資訊查詢平台」的業務統計與投資型業務統計（月報、依險別、首年度保費收入），2021-01 起；公開版沒有公司別；`trad`＝`all`−`inv`。
- `channel_annual`：同一個平台的「來源別保費收入」（年報，保費收入合計，不分初年度），2021 起。銀行保險多經「保險代理人」。
- `company_premium_annual`：保發中心「人壽保險業公司別保費收入（一）」PDF（`https://www.tii.org.tw/report_test/4040/PDF4040_{年}.pdf`），2019 起；個人險加團體險。改名前的名稱對到現在的代碼（中國人壽 → kgi、康健人壽 → chubb）。
- `liaroc_latest`：壽險公會「壽險業業績統計」最新一期（`https://www.lia-roc.org.tw/attachments/490/download`；robots.txt 只擋 `/storage/`），初年度保費的傳統型／投資型與來源別（壽險公司本身、銀行經代保代、傳統經代），不含非保險合約。
- 讀的程式：`js/market-stats.js`（網頁經 `js/api.js` `marketStats()`、agent 經 `api/_agent/data.js` `market("stats")`）。

### 3.17 全委帳戶 `data/market/managed-accounts.json`、`managed-history.json`（進 git；F146）

`python3 scripts/fetch_managed_accounts.py` 產生（`--offline` 只用 `data/market/cache/managed/` 的快取）；不手改。來源是說明書印的「最新資訊」網址：法巴、國泰、台灣人壽、凱基的投資標的平台（MoneyDJ 代管）、富邦投資型保險專區（JSON API）。

```
managed-accounts.json
{ "_meta": { built, note, payout_cols: ["基準日", "資產撥回日", "實際分配日", "基準日淨值", "每單位撥回金額", "年化撥回率", "新增單位"], payouts_keep: 12, companies, n, linked, missing: [] },
  "accounts": { "公司:代碼": {
      co, code, alias_codes?, name, group?, group_name?, income_type?, risk, cur, status, manager, kind, scope, type, fee_mgmt, fee_custody, inception, pm, docs: { 文件名: 網址 }, policies: [保單名稱],
      payout_method, payout_freq, payout_unit, payout_rule?, payout_rule_text?, payout_calc_text?,
      payouts: [[基準日, 撥回日, 分配日, 淨值, 每單位金額, 年化撥回率, 新增單位], …最近 12 筆], payouts_n,
      perf: { cols: ["一年(%)", …], with: [含撥回], without: [不含撥回], labels, as_of? }, sd?, sd_group?,
      calc: { nav_from, nav_n, vol_1y, vol_3y, mdd_1y, payout: { n_12m, sum_12m, yield_12m, last } },
      nav_last: [日期, 淨值], source: { name, url, nav?, perf?, payout? }, fund_keys: [fund-links.json 的標的鍵] } } }

managed-history.json
{ "_meta": { built, payout_cols, monthly }, "payouts": { "公司:代碼": [完整撥回紀錄] }, "monthly": { "公司:代碼": [[月底淨值日, 淨值], …最近 60 個月] } }
```

- `perf`、`sd`（台灣人壽公布的標準差）、`sd_group`（富邦群組年化標準差）照抄平台；`perf.cols` 各家寫法不同（「近一年(%)」「一年(%)」），用的時候拿掉「近」與「(%)」比對；成立未滿那個期間是 null（凱基寫 N/A）。法巴平台的「資產撥回前／後」存成 `with`／`without`。
- `calc` 是程式算的：`vol_1y`／`vol_3y`＝月報酬（月底淨值＋當月每單位撥回）÷ 上月底淨值 − 1 的標準差 × √12（完整月份、最近 12／36 個月，少 1 個月也算）；`mdd_1y`＝近一年每日淨值（撥回日加回每單位撥回）的最大跌幅；`payout.yield_12m`＝近 12 個月每單位撥回合計 ÷ 最新淨值。平台公布的標準差算法不同，兩個都留。單位數撥回（凱基、富邦部分帳戶）的 `每單位金額` 是 null、`新增單位` 有值，不算撥回率。
- 富邦同一群組的別名代碼（年金商品用的另一個代碼，平台回 `data: null`）記在群組第一個代碼的 `alias_codes`。
- `fund_keys`：說明書（`fund-links.json`）的全委帳戶用代碼或 NFKC 名稱（拿掉「（全權委託帳戶之資產撥回機制來源可能為本金）」等警語、各種破折號當成一樣）對到；富邦也用群組名稱對。2026-12-19：727 個說明書標的鍵對到 711 個。
- 讀的程式：`js/compare-core.js` `managedOf()`、`MANAGED_ROWS`（網頁經 `js/api.js` `compareDocs()`、agent 比較表工具經 `api/_agent/data.js` `docs()`）；`agent/tools/market.js` `managed_account`。

### 3.18 宣告利率歷史 `data/market/declared-rates.json`、`declared-rates-history.json`（進 git；F147）

`python3 scripts/fetch_declared_rates.py` 產生（`--offline` 只用 `data/market/cache/rates/` 的快取；`--co 公司` 只抓一家再跟舊檔合併）；不手改。來源是 12 家公司官網的宣告利率頁（`COMPANIES`；網址記在各公司的 `source`），原台新人壽商品（併入新光）是新光官網的每月 PDF（`pdftotext -bbox` 依欄位座標讀表）。

```
declared-rates.json（網頁與小助手讀；只留最近 36 個月有值的商品）
{ "_meta": { built, start: "2022-01", latest, months: ["2024-01", …, "2026-12"], note, status_basis, cur_basis, history_file,
             companies: [代碼…], missing: ["taiwanlife 2024-04：第 8 頁讀不到", …], not_covered: { 代碼: { name, reason } },
             summary: { usd, twd, count: { 代碼: { 現售, 停售, 未知, 貨幣帳戶, 宣告中 } } } },
  "companies": { 代碼: { name, source: { name, url, api?, also? }, n, n_all, latest,
    products: { 商品鍵: { name, code, kind, cur, status: "現售"|"停售"|null, status_from: "官網"|"保發中心"|null, last, declaring, v: [對齊 months 的 %｜null], bonus?: [同上] } } } } }
declared-rates-history.json（只有小助手 history=true 時讀）：同樣的公司與商品，但 rates 是 { "YYYY-MM": % }，從 2022-01 起全部月份。
```

- 值照抄官網（年利率 %），null＝那個月官網沒有這張商品的宣告。商品鍵是官網險種代碼；沒有代碼的用名稱；新光的原台新商品是 `TS|代碼`，指標變額型的換算年利率另存 `TS|代碼|IVL`；法巴是投資型保單的貨幣帳戶（`MADI|幣別`，kind＝貨幣帳戶）。
- `status`：官網自己標示的（新光的停賣日、全球人壽名稱的「停售商品」、富邦有印幣別的列）記 `status_from: "官網"`；其餘用名稱對保發中心商品資料庫（`data/tii/tii-products.json` 未停售＋`tii-not-in-site.json`）：對得到是現售、對不到是停售，記 `status_from: "保發中心"`（名稱先 NFKC、拿掉公司前綴、括號與尾巴帶英文字母的代碼，第二層再拿掉「增額」、「壽險」當成「保險」）；貨幣帳戶與保發中心沒有清單的公司（元大）是 null。
- `cur`：官網有印的用官網；其餘依名稱的幣別字樣，只寫「外幣」的記 FX，都沒寫的當新臺幣（`cur_basis` 寫明不是官網欄位）。
- `not_covered`：合作金庫人壽（官網利率看板的 API 對程式回 Access Denied，不繞過）、安達、保誠、安聯（官網沒有利變商品的宣告利率表）。
- 讀的程式：`js/declared-rates.js`（網頁經 `js/api.js` `declaredRates()`：商品頁「宣告利率歷史」、市場數據「各公司宣告利率（36 個月）」、精算用 Excel 的「宣告利率歷史」工作表〔`actuarialExport` 帶 `rates`，F170〕；agent 經 `api/_agent/data.js` `market("declared-rates")`／`market("declared-rates-history")`：`agent/tools/market.js` `declared_rates`）。

### 3.19 分紅保單紅利實現率 `data/market/dividend-realization.json`（進 git；F147）

`python3 scripts/fetch_dividend_realization.py` 產生（`--offline` 只用 `data/market/cache/dividend/` 的快取；`--co 公司,公司` 只抓這幾家再跟舊檔合併）；不手改。來源是 10 家公司官網資訊公開的「分紅保單紅利」與分紅專區（`COMPANIES`；網址記在各公司的 `source`）。

```
{ "_meta": { built, note, companies: [代碼…], missing: ["kgi：… 查詢回 403", …],
             not_covered: { 代碼: { name, label: "沒有分紅保單"|"尚未公布實現率", reason（原文引句）, url } } },
  "companies": { 代碼: { name, source: { name, url, api?, file?, year_rule, doc_date?, not_yet?, history? }, n, n_rate, latest,
    products: { 商品鍵: { name, code?, cur, status: "現售"|"停售"|null, status_from?, pid?, book?, url?, sale?, notes?, note?, latest?,
      years: { 宣告年（西元）: { label（原文年度寫法）, annual?, terminal?, kinds?: { 原文種類: 值 }, main?, distributable?: { text, value, unit },
                              ratio?, applies?, declared?, grid?, types?, url? } } } } } } }
值 = { text（原文，例如 "105%"、"不適用"）, rate? }，或格子表 { cells: [{ 年期/年齡/性別/保單年度… , text, rate? }], n, min, max, rate?, other? }
```

- 年度鍵 `decl`＝宣告後開始適用的西元年；各公司原文寫法不同（富邦、南山、台灣人壽、元大寫「保單分紅年度 Y」→ Y+1；國泰民國 Y → Y+1+1911；凱基、安達、新光寫的是宣告年 → Y+1911；保誠、法巴直接寫宣告年度），換算依據逐家寫在 `source.year_rule`，原文留在 `label`。南山、元大的換算是推論（文件沒寫適用區間），`year_rule` 有註明。
- `annual`＝年度紅利（或該公司主要的那一種，`main` 記原文種類名稱，例如保誠的「累積年度紅利分紅實現率」、法巴的「增額分紅保額」）；`kinds` 是原文列出的每一種；國泰、凱基、保誠的原表依年期、投保年齡、性別、保單年度一格一格列，存在 `cells`，`min`／`max` 是各格的最低最高。
- `distributable` 照原文金額與單位（南山「約77.3百萬」、新光「66,758 千元」、法巴「新台幣4萬元」）；`ratio` 是分配予要保人之比率（%）。
- `status`：官網原文寫了銷售截止日、「停售」或「迄今」的照原文（保誠的「本險銷售期間為…」、新光的註，`status_from: "官網"`，原句存在 `sale`）；其餘名稱對保發中心「未停售」清單（同 3.18，`status_from: "保發中心"`）；保發中心沒有清單的公司（元大）是 null。`url`：沒有商品頁的用最新一年的原檔網址。`pid`：名稱對到本站商品（`real-data.js` 加 `js/data-fixes.js` 之後）才有。
- `not_covered`：友邦、遠雄、第一金、合庫、全球（官網原文寫沒有分紅保單）、安聯（只有一張分紅商品，第四保單年度起才分紅，還沒有實現率揭露）。
- 只有最新一年的：新光（官網只放最新一份，舊檔名 404）、國泰（檔名固定、每年覆蓋）；網際網路檔案館都沒有舊年度，寫在 `source.history`。凱基有兩張商品的查詢回 403，照規則不重試、不繞過，記在 `_meta.missing`。
- 讀的程式：`js/dividend-realization.js`（網頁經 `js/api.js` `dividendRealization()`：商品頁「紅利實現率」、市場數據「分紅保單紅利實現率」；agent 經 `api/_agent/data.js` `market("dividend-realization")`：`agent/tools/market.js` `dividend_realization`）。依法規，實現率不能當作未來紅利的保證，也不得拿來比較公司或商品優劣；三處都只並列原文，公司依固定順序（`ORDER`）列出。

### 3.20 六家銀行的架上清單 `data/market/bank-shelf.js`（進 git；F148）

`python3 scripts/fetch_bank_shelf.py` 產生（`--bank ctbc,esun,…` 只抓這幾家；`--offline` 只用 `data/market/cache/bank-shelf/` 的快取，快取一天內不重抓）；不手改。是 JS 不是 JSON：跟 `data/prospectus/first-approved.js` 一樣在 `js/data-fixes.js` 之前載入（`index.html`、`api/_agent/data.js`、`tools/test_compare.mjs`），`vercel.json` 的 `api/ai.js`、`api/rag.js` 列在 `includeFiles`，`api/agent.js` 由 `data/market/*.js*` 帶上。

```
globalThis.BANK_SHELF = { generated_by, banks: [
  { id: "b_ctbc"|"b_esun"|"b_taishin"|"b_dbs"|"b_hsbc"|"b_sc", name, scope: "full"|"featured"|"partial", note?（官網原文或沒收的原因）,
    as_of, sources: [{ title, url }], count（沒下架的列數）, by_company: { 公司代碼或保險公司名: 張數 },
    items: [{ co（本站公司代碼，沒有的 null）, insurer, product, code?（名稱後的代碼）, listed?（中信「m/d上架」）, line: "inv"|"par"|"usd"|"mort"|null,
              category（銀行的分類，多個用「、」接）, currency（只看名稱：美元、澳幣、日圓、人民幣、歐元、外幣，其他 null）, url?（條款或 DM）, page（清單頁）, first_seen, removed }] } ] }
```

- `scope`：台新 `featured`（官網寫只列精選商品）、星展 `partial`（壽險商品名稱沒公開，只有電銷與產險）；其他 `full`。
- 套用 data-fixes 後每列可能多 `pid`：同公司、名稱去掉公司前綴與括號標點後一模一樣的商品；對不到時再去掉「定期給付型」比一次，只在剛好一張時採用。
- 讀的程式：`js/data-fixes.js` `bankShelf()`；`js/bank-shelf.js`（`globalThis.BankShelf`：`marketView`、`bankView`、`findBank`、`search`、`companyView`）給市場數據「銀行架上商品」卡（`views-market.js`）與 agent `bank_shelf`（`agent/tools/market.js`）；`js/position-core.js` `statusOf` 用它判斷現售（S1）。

## 規格定位草稿檔（F129，2026-12-16）

「管理草稿」視窗匯出的檔案，檔名 `規格定位草稿_YYYYMMDD-HHmm.json`，只在使用者電腦之間搬，網站不存：

```json
{ "format": "radar-position-drafts", "version": 1, "exported_at": "ISO 時間", "drafts": [ { "id", "name", "letter", "at", "type", "base_id", "patch", "scenario" } ] }
```

`drafts[]` 每一筆跟 localStorage `radar-position-drafts-v1` 的 `drafts[]` 一樣。匯入（`PositionDrafts.importFile()`）時給新 `id`、字母照這台的計數器重排（預設名稱跟著換）、改過名而且同一個原版已有同名的加「(2)」；`format` 不對或 `drafts` 不是陣列就整份不收（「檔案格式不符」）。
