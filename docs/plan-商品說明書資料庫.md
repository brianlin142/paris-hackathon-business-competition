# 計畫：商品說明書資料庫（2026-12-11）

目標：`real-data.js` 的 376 個商品，每個都要有對應的「保險商品說明書」（範例：法商法國巴黎人壽享富足變額年金保險，發行年月 115 年 07 月，26 頁）。現在只有條款網址（`products[].src`），沒有說明書。

## 存放結構（全部在 `data/prospectus/`）

| 路徑 | 內容 | 進 git？ |
|---|---|---|
| `data/prospectus/pdf/{公司代碼}/{檔名}.pdf` | 說明書原檔；同一份說明書對多個商品時只存一份（用 sha256 去重） | 否（約 1GB，加進 `.gitignore`） |
| `data/prospectus/prospectus.db` | SQLite 資料庫（見下） | 否 |
| `data/prospectus/prospectus.json` | 給前端讀的索引：{商品編號: {url, file, issue, filing, pages, status}} | 是 |
| `data/prospectus/README.md` | 欄位說明、怎麼重建 | 是 |
| `scripts/fetch_prospectus.py` | 下載與建庫腳本（可重跑、增量） | 是 |

### `prospectus.db` 資料表

`docs`：一份說明書一列
- `sha256` TEXT PK、`co` TEXT、`title` TEXT（PDF 第一頁商品名稱）、`issue_ym` TEXT（發行年月，如 115-07）、`filing_no` TEXT（備查文號）、`doc_url` TEXT、`source_page` TEXT（從哪個官網頁面找到）、`local_path` TEXT、`bytes` INT、`pages` INT、`fetched_at` TEXT

`product_docs`：商品對說明書
- `product_id` TEXT（real-data.js 的 P…）、`co`、`product_name`、`sha256` TEXT?（沒找到時空）、`status` TEXT（`ok`／`not_found`／`error`／`not_applicable`）、`note` TEXT、`checked_at` TEXT

`pages`：全文（給知識庫與 AI 查詢用）
- `sha256`、`page` INT、`text` TEXT；另建 FTS5 虛擬表 `pages_fts`

## 找說明書的地方
1. 各公司官網的商品頁（法巴：`https://life.cardif.com.tw/a211` 投資型商品專區每個系列有「商品說明書」連結；其他公司在「商品資訊」或「公開資訊／商品資訊揭露」）。
2. 條款網址 `src` 同一個資料夾或同一頁常常也放說明書。
3. 投資型商品一定有說明書；傳統型（利變、分紅、房貸壽險）有些公司叫「商品說明書」或「保險商品說明書」，找不到就記 `not_found` 並寫原因。

## 規則
- 每個網域間隔 ≥2 秒、遵守 robots.txt；只下載公開檔案。
- 下載後確認是 PDF（開頭 `%PDF`），用第一頁文字核對商品名稱，對不上記 `error`。
- 不改 `real-data.js`；網站之後讀 `prospectus.json`。
