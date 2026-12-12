# 商品說明書資料庫（`data/prospectus/`）

`real-data.js` 的每個商品，對應官網公開的「保險商品說明書」PDF。計畫見 [docs/plan-商品說明書資料庫.md](../../docs/plan-商品說明書資料庫.md)；比較表怎麼用它見 [docs/changes/spec-比較表功能.md](../../docs/changes/spec-比較表功能.md)「點一下跳到 PDF」。

## 檔案

| 路徑 | 內容 | 進 git？ |
|---|---|---|
| `prospectus.json` | 給前端讀的索引（格式見下） | 是 |
| `field_keywords.json` | 比較表欄位 → 在說明書裡找頁碼用的關鍵字 | 是 |
| `README.md` | 本檔 | 是 |
| `pdf/{公司代碼}/{檔名}.pdf` | 說明書原檔；同一份對多個商品只存一份（sha256 去重） | 否 |
| `prospectus.db` | SQLite：`docs`、`product_docs`、`pages`＋`pages_fts`、`fetches`（欄位見 `docs/architecture/data.md` 3.9） | 否 |
| `cache/` | 抓過的官網網頁（7 天內重跑不重抓） | 否 |

## `prospectus.json` 格式

```json
{
  "P400": {
    "url": "https://life.cardif.com.tw/documents/418719/461863/Vie_SPM_XA0092.pdf",
    "file": "data/prospectus/pdf/cardif/Vie_SPM_XA0092.pdf",
    "issue": "115-07",
    "filing": "巴黎壽字第1150001599號",
    "pages": 26,
    "status": "ok",
    "pageOf": { "front_fee": 3, "surrender_schedule": 3, "coverage": 2 }
  },
  "P676": { "url": null, "file": null, "issue": null, "filing": null, "pages": null,
            "status": "not_found", "note": "找不到的原因", "pageOf": {} }
}
```

- `url`：官網原檔網址（比較表預設開這個）。`file`：本機副本（不進 git，只有本機版能開）。
- `issue`：發行年月（民國年-月）。`filing`：說明書第一頁的第一個備查／核准文號（主約的）。`pages`：總頁數。
- `status`：`ok`（找到且第一頁商品名稱對得上）、`not_found`（沒找到，`note` 寫原因）、`error`（抓到的檔案不是說明書或名稱對不上）。
- `pageOf`：`{比較表欄位 key: 頁碼}`，依 `field_keywords.json` 的關鍵字在每頁全文找，取第一個命中、而且不是封面或目錄的頁；找不到的欄位不列（前端就開第 1 頁）。

## 怎麼重建

需要 python3（只用標準函式庫）和 poppler（`pdftotext`、`pdfinfo`；macOS：`brew install poppler`）。

```bash
python3 scripts/fetch_prospectus.py                 # 全部公司；可重跑、增量（抓過的網頁 7 天內、PDF 以網址記錄，都不重抓）
python3 scripts/fetch_prospectus.py --co cardif     # 只跑一家（可逗號分隔）
python3 scripts/fetch_prospectus.py --reindex       # 重新抽已下載 PDF 的文字、發行年月、文號
python3 scripts/fetch_prospectus.py --build-only    # 不連網：改了 field_keywords.json 後重算 pageOf
```

規則：同網域間隔 ≥2 秒、遵守 `robots.txt`、只抓公開檔案、不登入；網站擋的記原因跳過。全部重抓約 1 小時、1.5 GB 上下。

## 各公司去哪裡找

| 公司 | 位置 | 對應方式 |
|---|---|---|
| 法巴 `cardif` | `https://life.cardif.com.tw/a211` 投資型商品專區 → 每個系列的「商品說明書」頁（`investment-product-content?contentId=…`）→ 每個商品一份 `Vie_SPM_{商品代碼}.pdf` | 商品代碼取自條款網址（`XA0092_Provision.pdf` → `XA0092`）；專區沒列的，試同資料夾的 `Vie_SPM_{代碼}.pdf` |
| 國泰 `cathay` | 商品頁 `official/products/{類別}/{代碼}.html` 的「商品說明書」＝ `{代碼}_instruction.pdf` | 代碼取自條款網址；沒有條款網址的用各類別列表的商品名稱比對 |
| 富邦 `fubon` | 「公開資訊／保險商品」清單（`/life/investor/public-info1?c=commodity`）取商品代號 → 商品頁（`/life/product/personal/investing/{代號}` 等）的「保險商品說明書下載」 | 名稱比對取代號 |
| 凱基 `kgi` | 商品頁 `product-overview/personal/investment/{代碼}` 的「商品說明書」（`…/copy-of-copy-of-clause/…/{代碼}.pdf`） | 代碼取自條款網址；傳統型用商品頁標題比對 |
| 台灣人壽 `taiwanlife` | 商品頁由前端程式呼叫 `portal-api` 取得文件清單 | 從這台電腦呼叫會被網站防火牆拒絕（Request Rejected），瀏覽器開商品頁也只顯示 Not Found，先跳過 |
| 其他 8 家 | — | `real-data.js` 沒有條款網址，多為銀行通路商品，還沒建規則 |

## 覆蓋率（2026-12-12 執行結果）

| 公司 | 找到／總數 | 投資型 找到／總數 | 說明書檔案 | 大小 |
|---|---|---|---|---|
| 法巴 `cardif` | 118 / 135 | 118 / 128 | 118 | 900 MB |
| 台灣人壽 `taiwanlife` | 0 / 55 | 0 / 41 | 0 | 0 MB |
| 國泰 `cathay` | 48 / 51 | 48 / 48 | 48 | 185 MB |
| 凱基 `kgi` | 38 / 49 | 38 / 39 | 38 | 199 MB |
| 富邦 `fubon` | 18 / 45 | 18 / 20 | 18 | 29 MB |
| 南山 `nanshan` | 0 / 8 | 0 / 0 | 0 | 0 MB |
| 新光（台新） `skl` | 0 / 8 | 0 / 0 | 0 | 0 MB |
| 全球 `transglobe` | 0 / 7 | 0 / 0 | 0 | 0 MB |
| 第一金 `firstlife` | 0 / 5 | 0 / 0 | 0 | 0 MB |
| 友邦 `aia` | 0 / 4 | 0 / 0 | 0 | 0 MB |
| 安達 `chubb` | 0 / 4 | 0 / 0 | 0 | 0 MB |
| 合庫 `tcblife` | 0 / 3 | 0 / 0 | 0 | 0 MB |
| 遠雄 `farglory` | 0 / 2 | 0 / 0 | 0 | 0 MB |
| **合計** | **222 / 376** | **222 / 276** | **222** | **1313 MB** |

資料庫全部檔案（含核對不過的）236 份、1354 MB；pageOf 有值的商品 222

- 「說明書檔案」只算核對通過的。這次找到的都是一張商品一份說明書（法巴系列頁雖然一頁列 4 張，實際是每張各一份 `Vie_SPM_{代碼}.pdf`）。
- `prospectus.db` 約 1 GB（凱基說明書附上全部投資標的，一份 800 多頁）；`pdf/` 約 1.3 GB。兩者都只在本機。
- 投資型商品依法一定有說明書，找到 222／276；傳統型（利變、分紅、房貸壽險）官網多半只放條款與 DM，100 張都沒找到。
- 法巴、國泰、凱基、富邦的投資型幾乎全找到；台灣人壽整家被擋（見上表），其他 8 家 `real-data.js` 只有傳統型、沒有條款網址。

## 保險業公開資訊觀測站（`insinfo_*`，2026-12-12）

來源：[金管會保險局保險業公開資訊觀測站](https://ins-info.ib.gov.tw)，政府資料開放授權條款第 1 版，使用時要註明出處（網站頁尾另寫不得作為商業使用）。只存網站印出來的值。

| 路徑 | 內容 | 進 git？ |
|---|---|---|
| `insinfo.json` | `{商品編號: {proc, uid, status, note?, name, url_base, line_type, filing: {first, last}, sections, cv_rows, files}}`；`url_base` 的 `{n}` 換成分頁號 | 是 |
| `insinfo-links.json` | `{商品編號: 觀測站商品頁}` | 是 |
| `data/clauses/insinfo/`、`data/clauses/insinfo.json` | 沒有官網條款的 93 張的條款 PDF 與索引，網站直接開（F77） | 是 |
| `insinfo/{公司代碼}/` | 下載的附件原檔 | 否 |
| `prospectus.db` 的 `insinfo_products`、`insinfo_sections`、`insinfo_cv_table`、`insinfo_loading`、`insinfo_files` | 欄位見 `docs/architecture/data.md` 3.9；附件全文也在 `docs`、`pages`、`pages_fts`（`title` 開頭是「觀測站附件」） | 否 |

分頁號（沒有 4）：1 基本資訊、2 承保範圍與不保事項、3 保單紅利、5 保單價值準備金與解約金（例表）、6 職業拒保、7 預定附加費用率、8 理賠申請。

```bash
python3 scripts/fetch_insinfo.py                   # 全部；可重跑，接著沒做完的（分頁約 1 小時、附件約 40 分鐘）
python3 scripts/fetch_insinfo.py --co kgi,aia      # 只跑這幾家；另有 --only-match、--no-files、--refresh
python3 scripts/fetch_insinfo.py --all-files       # 補下載預設跳過的附件
python3 scripts/fetch_insinfo.py --build-only      # 不連網，用快取重新解析
python3 scripts/fetch_insinfo.py --publish-clauses # 不連網，更新 data/clauses/insinfo/
```

| 公司 | 對到／總數 | 有例表 | 附件 已下載／列出 |
|---|---|---|---|
| 法巴 `cardif` | 127 / 135 | 5 | 144 / 1139 |
| 國泰 `cathay` | 51 / 51 | 3 | 9 / 222 |
| 富邦 `fubon` | 39 / 45 | 18 | 114 / 387 |
| 凱基 `kgi` | 49 / 49 | 10 | 71 / 453 |
| 台灣人壽 `taiwanlife` | 55 / 55 | 14 | 92 / 518 |
| 南山 `nanshan` | 8 / 8 | 8 | 24 / 72 |
| 友邦 `aia` | 4 / 4 | 4 | 39 / 39 |
| 安達 `chubb` | 3 / 4 | 3 | 10 / 31 |
| 遠雄 `farglory` | 2 / 2 | 2 | 6 / 20 |
| 第一金 `firstlife` | 5 / 5 | 0 | 15 / 50 |
| 新光（台新） `skl` | 8 / 8 | 8 | 27 / 83 |
| 合庫 `tcblife` | 3 / 3 | 3 | 9 / 30 |
| 全球 `transglobe` | 6 / 7 | 6 | 18 / 60 |
| **合計** | **360 / 376** | **84** | **578 / 3104** |

- 附件只下載每張商品自己的（契約條款、成本分析、紅利公式、保價金與解約金公式），不重複 402 份、103.5 MB。公司通用文件記 `skipped_generic`；本機已有官網條款的記 `skipped_have_clause`（沒有核對是不是同一版）。
- 找不到同名：法巴 P436、P437、P446、P447、P514–P517；富邦 P583、P688、P690、P696、P706、P707；安達 P747。P769 記 `ambiguous`：觀測站的「神力盈多福」條款沒有「美元」，不是同一張。
- 用例表前要看的：`basis` 有 70 張是「不含生存金」、14 張是「含生存金」；`currency` 照網頁印，P680、P684、P752 名稱是美元或外幣、例表卻印「新台幣」；投資型多半沒有例表，第一金 5 張只給公式檔。
- `line_type` 空白的是網站沒填（法巴、國泰、凱基、安達、全球等）。

## 找不到的原因（歸類）

| 原因 | 商品數 |
|---|---|
| 台灣人壽：官網防火牆拒絕，說明書連結拿不到（`blocked`） | 55 |
| 其他 8 家：沒有條款網址、多為銀行通路傳統型，還沒建規則 | 41 |
| 富邦（15）、凱基（9）傳統型：官網商品頁只放條款與 DM，沒有說明書 | 24 |
| 法巴傳統型與附約（7 張）、沒有條款網址的投資型（8 張）：官網專區沒有列 | 15 |
| 富邦：找到商品代號但官網沒有商品頁（可能停賣或只在通路銷售） | 7 |
| 富邦：高資產客戶限定商品，公開清單沒有 | 4 |
| 國泰美元利變 3 張：商品頁沒有說明書連結，推得的固定路徑也抓不到 | 3 |
| 富邦「美富紅運分紅壽險」、凱基「美利華」：官網找不到同名商品 | 2 |
| 法巴「保利達」：固定路徑 HTTP 403；「超越極限」：專區沒列、固定路徑抓不到 | 2 |
| 凱基「享鑽年年變額年金保險(112)」：官網商品頁掛的說明書其實是「鑫鑽年年」（`error`） | 1 |
| 合計 | 154（153 張 `not_found`＋1 張 `error`；加上找到的 222＝376） |

## 找不到的清單


| 商品 | 公司 | 狀態 | 原因 |
|---|---|---|---|
| P404 法商法國巴黎人壽保利達外幣變額年金保險(乙型) | 法巴 | not_found | HTTP 403：https://life.cardif.com.tw/documents/418719/461863/Vie_SPM_XVN002.pdf |
| P436 法商法國巴黎人壽新年年富足外幣變額年金保險(乙型) | 法巴 | not_found | 沒有條款網址，投資型商品專區也沒有同名商品的說明書 |
| P437 法商法國巴黎人壽新年年富足變額年金保險 | 法巴 | not_found | 沒有條款網址，投資型商品專區也沒有同名商品的說明書 |
| P446 法商法國巴黎人壽期滿鑫喜外幣變額萬能壽險 | 法巴 | not_found | 沒有條款網址，投資型商品專區也沒有同名商品的說明書 |
| P447 法商法國巴黎人壽期滿鑫喜變額萬能壽險 | 法巴 | not_found | 沒有條款網址，投資型商品專區也沒有同名商品的說明書 |
| P497 法商法國巴黎人壽超越極限外幣變額年金保險(乙型) | 法巴 | not_found | 投資型商品專區沒有列這個商品（可能已停賣或改版），依條款代碼推得的固定路徑也抓不到 |
| P514 法商法國巴黎人壽鑫好富足外幣變額年金保險(乙型) | 法巴 | not_found | 沒有條款網址，投資型商品專區也沒有同名商品的說明書 |
| P515 法商法國巴黎人壽鑫好富足外幣變額萬能壽險 | 法巴 | not_found | 沒有條款網址，投資型商品專區也沒有同名商品的說明書 |
| P516 法商法國巴黎人壽鑫好富足變額年金保險 | 法巴 | not_found | 沒有條款網址，投資型商品專區也沒有同名商品的說明書 |
| P517 法商法國巴黎人壽鑫好富足變額萬能壽險 | 法巴 | not_found | 沒有條款網址，投資型商品專區也沒有同名商品的說明書 |
| P578 富邦人壽外幣計價真福利變額年金保險 | 富邦 | not_found | 找到商品代號 VCDF，但官網找不到這個代號的商品頁（可能已停賣或只在通路銷售） |
| P586 富邦人壽真福利變額年金保險 | 富邦 | not_found | 找到商品代號 VCDT，但官網找不到這個代號的商品頁（可能已停賣或只在通路銷售） |
| P604 凱基人壽享鑽年年變額年金保險(112) | 凱基 | error | 下載到的說明書第一頁商品名稱對不上 |
| P635 台灣人壽保富人生外幣變額年金保險 | 台灣人壽 | not_found | blocked：官網商品資料 API 被網站防火牆拒絕（Request Rejected），商品頁也打不開，說明書連結拿不到 |
| P636 台灣人壽信鑫滿滿外幣變額年金保險 | 台灣人壽 | not_found | blocked：官網商品資料 API 被網站防火牆拒絕（Request Rejected），商品頁也打不開，說明書連結拿不到 |
| P637 台灣人壽信鑫滿滿外幣變額萬能壽險 | 台灣人壽 | not_found | blocked：官網商品資料 API 被網站防火牆拒絕（Request Rejected），商品頁也打不開，說明書連結拿不到 |
| P638 台灣人壽信鑫滿滿變額年金保險 | 台灣人壽 | not_found | blocked：官網商品資料 API 被網站防火牆拒絕（Request Rejected），商品頁也打不開，說明書連結拿不到 |
| P639 台灣人壽信鑫滿滿變額萬能壽險 | 台灣人壽 | not_found | blocked：官網商品資料 API 被網站防火牆拒絕（Request Rejected），商品頁也打不開，說明書連結拿不到 |
| P640 台灣人壽富盈人生變額年金保險 | 台灣人壽 | not_found | blocked：官網商品資料 API 被網站防火牆拒絕（Request Rejected），商品頁也打不開，說明書連結拿不到 |
| P641 台灣人壽年年好鑫2外幣變額年金保險 | 台灣人壽 | not_found | blocked：官網商品資料 API 被網站防火牆拒絕（Request Rejected），商品頁也打不開，說明書連結拿不到 |
| P642 台灣人壽年年好鑫2變額年金保險 | 台灣人壽 | not_found | blocked：官網商品資料 API 被網站防火牆拒絕（Request Rejected），商品頁也打不開，說明書連結拿不到 |
| P643 台灣人壽新好薪G變額年金保險 | 台灣人壽 | not_found | blocked：官網商品資料 API 被網站防火牆拒絕（Request Rejected），商品頁也打不開，說明書連結拿不到 |
| P644 台灣人壽新富享人生變額萬能壽險 | 台灣人壽 | not_found | blocked：官網商品資料 API 被網站防火牆拒絕（Request Rejected），商品頁也打不開，說明書連結拿不到 |
| P645 台灣人壽新績優GOOD變額年金保險 | 台灣人壽 | not_found | blocked：官網商品資料 API 被網站防火牆拒絕（Request Rejected），商品頁也打不開，說明書連結拿不到 |
| P646 台灣人壽新鑫樂活外幣變額年金保險 | 台灣人壽 | not_found | blocked：官網商品資料 API 被網站防火牆拒絕（Request Rejected），商品頁也打不開，說明書連結拿不到 |
| P647 台灣人壽新鑫樂活變額年金保險 | 台灣人壽 | not_found | blocked：官網商品資料 API 被網站防火牆拒絕（Request Rejected），商品頁也打不開，說明書連結拿不到 |
| P648 台灣人壽臻滿億2外幣變額年金保險 | 台灣人壽 | not_found | blocked：官網商品資料 API 被網站防火牆拒絕（Request Rejected），商品頁也打不開，說明書連結拿不到 |
| P649 台灣人壽臻滿億2外幣變額萬能壽險 | 台灣人壽 | not_found | blocked：官網商品資料 API 被網站防火牆拒絕（Request Rejected），商品頁也打不開，說明書連結拿不到 |
| P650 台灣人壽臻滿億2變額年金保險 | 台灣人壽 | not_found | blocked：官網商品資料 API 被網站防火牆拒絕（Request Rejected），商品頁也打不開，說明書連結拿不到 |
| P651 台灣人壽臻滿億2變額萬能壽險 | 台灣人壽 | not_found | blocked：官網商品資料 API 被網站防火牆拒絕（Request Rejected），商品頁也打不開，說明書連結拿不到 |
| P652 台灣人壽臻鑽75變額萬能壽險 | 台灣人壽 | not_found | blocked：官網商品資料 API 被網站防火牆拒絕（Request Rejected），商品頁也打不開，說明書連結拿不到 |
| P653 台灣人壽臻鑽年年外幣變額年金保險 | 台灣人壽 | not_found | blocked：官網商品資料 API 被網站防火牆拒絕（Request Rejected），商品頁也打不開，說明書連結拿不到 |
| P654 台灣人壽臻鑽年年變額年金保險 | 台灣人壽 | not_found | blocked：官網商品資料 API 被網站防火牆拒絕（Request Rejected），商品頁也打不開，說明書連結拿不到 |
| P655 台灣人壽臻鑽旺旺外幣變額年金保險 | 台灣人壽 | not_found | blocked：官網商品資料 API 被網站防火牆拒絕（Request Rejected），商品頁也打不開，說明書連結拿不到 |
| P656 台灣人壽臻鑽旺旺外幣變額萬能壽險 | 台灣人壽 | not_found | blocked：官網商品資料 API 被網站防火牆拒絕（Request Rejected），商品頁也打不開，說明書連結拿不到 |
| P657 台灣人壽臻鑽旺旺變額年金保險 | 台灣人壽 | not_found | blocked：官網商品資料 API 被網站防火牆拒絕（Request Rejected），商品頁也打不開，說明書連結拿不到 |
| P658 台灣人壽臻鑽旺旺變額萬能壽險 | 台灣人壽 | not_found | blocked：官網商品資料 API 被網站防火牆拒絕（Request Rejected），商品頁也打不開，說明書連結拿不到 |
| P659 台灣人壽臻鑽發發外幣變額年金保險 | 台灣人壽 | not_found | blocked：官網商品資料 API 被網站防火牆拒絕（Request Rejected），商品頁也打不開，說明書連結拿不到 |
| P660 台灣人壽臻鑽發發外幣變額萬能壽險 | 台灣人壽 | not_found | blocked：官網商品資料 API 被網站防火牆拒絕（Request Rejected），商品頁也打不開，說明書連結拿不到 |
| P661 台灣人壽臻鑽發發變額年金保險 | 台灣人壽 | not_found | blocked：官網商品資料 API 被網站防火牆拒絕（Request Rejected），商品頁也打不開，說明書連結拿不到 |
| P662 台灣人壽臻鑽發發變額萬能壽險 | 台灣人壽 | not_found | blocked：官網商品資料 API 被網站防火牆拒絕（Request Rejected），商品頁也打不開，說明書連結拿不到 |
| P663 台灣人壽臻鑽盈盈外幣變額年金保險 | 台灣人壽 | not_found | blocked：官網商品資料 API 被網站防火牆拒絕（Request Rejected），商品頁也打不開，說明書連結拿不到 |
| P664 台灣人壽臻鑽盈盈外幣變額萬能壽險 | 台灣人壽 | not_found | blocked：官網商品資料 API 被網站防火牆拒絕（Request Rejected），商品頁也打不開，說明書連結拿不到 |
| P665 台灣人壽臻鑽盈盈變額年金保險 | 台灣人壽 | not_found | blocked：官網商品資料 API 被網站防火牆拒絕（Request Rejected），商品頁也打不開，說明書連結拿不到 |
| P666 台灣人壽臻鑽盈盈變額萬能壽險 | 台灣人壽 | not_found | blocked：官網商品資料 API 被網站防火牆拒絕（Request Rejected），商品頁也打不開，說明書連結拿不到 |
| P667 台灣人壽鑫福滿載外幣變額壽險 | 台灣人壽 | not_found | blocked：官網商品資料 API 被網站防火牆拒絕（Request Rejected），商品頁也打不開，說明書連結拿不到 |
| P668 台灣人壽鑫豐收外幣變額年金保險 | 台灣人壽 | not_found | blocked：官網商品資料 API 被網站防火牆拒絕（Request Rejected），商品頁也打不開，說明書連結拿不到 |
| P669 台灣人壽鑫豐收外幣變額萬能壽險 | 台灣人壽 | not_found | blocked：官網商品資料 API 被網站防火牆拒絕（Request Rejected），商品頁也打不開，說明書連結拿不到 |
| P670 台灣人壽鑫豐收變額年金保險 | 台灣人壽 | not_found | blocked：官網商品資料 API 被網站防火牆拒絕（Request Rejected），商品頁也打不開，說明書連結拿不到 |
| P671 台灣人壽鑫豐收變額萬能壽險 | 台灣人壽 | not_found | blocked：官網商品資料 API 被網站防火牆拒絕（Request Rejected），商品頁也打不開，說明書連結拿不到 |
| P672 台灣人壽鑫采100外幣變額年金保險 | 台灣人壽 | not_found | blocked：官網商品資料 API 被網站防火牆拒絕（Request Rejected），商品頁也打不開，說明書連結拿不到 |
| P673 台灣人壽鑫采100外幣變額萬能壽險 | 台灣人壽 | not_found | blocked：官網商品資料 API 被網站防火牆拒絕（Request Rejected），商品頁也打不開，說明書連結拿不到 |
| P674 台灣人壽鑫采100變額年金保險 | 台灣人壽 | not_found | blocked：官網商品資料 API 被網站防火牆拒絕（Request Rejected），商品頁也打不開，說明書連結拿不到 |
| P675 台灣人壽鑫采100變額萬能壽險 | 台灣人壽 | not_found | blocked：官網商品資料 API 被網站防火牆拒絕（Request Rejected），商品頁也打不開，說明書連結拿不到 |
| P676 放心保倍一年定期意外傷害保險附約 | 法巴 | not_found | 沒有條款網址；官網只列投資型與保障型商品，這張（多為銀行通路的傳統型）沒有公開說明書 |
| P677 活力成家定期壽險 | 法巴 | not_found | 沒有條款網址；官網只列投資型與保障型商品，這張（多為銀行通路的傳統型）沒有公開說明書 |
| P678 福氣保倍三年定期意外傷害保險附約 | 法巴 | not_found | 沒有條款網址；官網只列投資型與保障型商品，這張（多為銀行通路的傳統型）沒有公開說明書 |
| P679 珍美鴻運外幣分紅終身壽險(定期給付型) | 法巴 | not_found | 沒有條款網址；官網只列投資型與保障型商品，這張（多為銀行通路的傳統型）沒有公開說明書 |
| P680 美吉鴻運外幣分紅終身壽險(定期給付型) | 法巴 | not_found | 沒有條款網址；官網只列投資型與保障型商品，這張（多為銀行通路的傳統型）沒有公開說明書 |
| P681 豐收雙享終身保險(定期給付型) | 法巴 | not_found | 沒有條款網址；官網只列投資型與保障型商品，這張（多為銀行通路的傳統型）沒有公開說明書 |
| P682 鴻運滿億分紅終身保險(定期給付型) | 法巴 | not_found | 沒有條款網址；官網只列投資型與保障型商品，這張（多為銀行通路的傳統型）沒有公開說明書 |
| P683 美智守護利率變動型美元終身保險（定期給付型） | 國泰 | not_found | 官網商品頁（https://www.cathaylife.com.tw/official/content/cathaylife-official/zh-tw/cathaylife/products/life-caring/wcj.html）沒有說明書連結；依代碼推得的固定路徑也抓不到（多半沒有這份檔案） |
| P684 美添增鑫利率變動型美元終身壽險 | 國泰 | not_found | 官網商品頁（https://www.cathaylife.com.tw/official/content/cathaylife-official/zh-tw/cathaylife/products/life-caring/wq6wq7wq8.html）沒有說明書連結；依代碼推得的固定路徑也抓不到（多半沒有這份檔案） |
| P685 萬美富利率變動型美元終身壽險(定期給付型) | 國泰 | not_found | 官網商品頁（https://www.cathaylife.com.tw/official/content/cathaylife-official/zh-tw/cathaylife/products/life-caring/wuz.html）沒有說明書連結；依代碼推得的固定路徑也抓不到（多半沒有這份檔案） |
| P686 富美優利外幣分紅終身保險 | 富邦 | not_found | 官網商品頁（https://www.fubon.com/life/product/selling/bank/PFX）只放條款、DM，沒有商品說明書 |
| P687 富貴長紅分紅終身壽險 | 富邦 | not_found | 官網商品頁（https://www.fubon.com/life/product/selling/bank/PAA）只放條款、DM，沒有商品說明書 |
| P688 尊榮傳世外幣分紅終身壽險(高資產客戶限定) | 富邦 | not_found | 官網「公開資訊／保險商品」清單找不到同名商品代號（高資產客戶限定商品不公開） |
| P689 尊榮紅富外幣分紅終身壽險 | 富邦 | not_found | 官網商品頁（https://www.fubon.com/life/product/personal/life-refund/PFP）只放條款、DM，沒有商品說明書 |
| P690 尊榮紅富外幣分紅終身壽險(高資產客戶限定) | 富邦 | not_found | 官網「公開資訊／保險商品」清單找不到同名商品代號（高資產客戶限定商品不公開） |
| P691 智富紅運外幣分紅終身壽險 | 富邦 | not_found | 官網商品頁（https://www.fubon.com/life/product/personal/life-refund/PFK）只放條款、DM，沒有商品說明書 |
| P692 活利優退分紅終身保險 | 富邦 | not_found | 找到商品代號 PALA/PALB/PALC，但官網找不到這個代號的商品頁（可能已停賣或只在通路銷售） |
| P693 紅運多多分紅終身保險 | 富邦 | not_found | 官網商品頁（https://www.fubon.com/life/product/personal/long-term-saving/PAG）只放條款、DM，沒有商品說明書 |
| P694 美富優退外幣分紅終身保險 | 富邦 | not_found | 官網商品頁（https://www.fubon.com/life/product/personal/long-term-saving/PF55-PF60-PF65）只放條款、DM，沒有商品說明書 |
| P695 美富紅盈外幣分紅終身壽險 | 富邦 | not_found | 官網商品頁（https://www.fubon.com/life/product/personal/life-refund/PFJ）只放條款、DM，沒有商品說明書 |
| P696 美富紅運分紅壽險 | 富邦 | not_found | 官網「公開資訊／保險商品」清單找不到同名商品代號 |
| P697 美富紅運外幣分紅終身壽險 | 富邦 | not_found | 官網商品頁（https://www.fubon.com/life/product/personal/life-refund/PFA）只放條款、DM，沒有商品說明書 |
| P698 美滿長紅外幣分紅終身壽險 | 富邦 | not_found | 官網商品頁（https://www.fubon.com/life/product/personal/life-refund/PFU）只放條款、DM，沒有商品說明書 |
| P699 花漾年華外幣分紅終身保險 | 富邦 | not_found | 找到商品代號 PFLA/PFLB/PFLC/PFLD，但官網找不到這個代號的商品頁（可能已停賣或只在通路銷售） |
| P700 華富紅運分紅終身壽險 | 富邦 | not_found | 官網商品頁（https://www.fubon.com/life/product/selling/bank/PAH）只放條款、DM，沒有商品說明書 |
| P701 超享優退分紅終身保險 | 富邦 | not_found | 官網商品頁（https://www.fubon.com/life/product/selling/bank/PAM）只放條款、DM，沒有商品說明書 |
| P702 超美優退外幣分紅終身保險 | 富邦 | not_found | 官網商品頁（https://www.fubon.com/life/product/selling/bank/PFS）只放條款、DM，沒有商品說明書 |
| P703 金馬優退外幣分紅終身保險 | 富邦 | not_found | 找到商品代號 PFYA/PFYB/PFYC/PFYD/PFYE/PFYF/PFYG/PFYH，但官網找不到這個代號的商品頁（可能已停賣或只在通路銷售） |
| P704 雙美紅運外幣分紅終身保險 | 富邦 | not_found | 官網商品頁（https://www.fubon.com/life/product/personal/long-term-saving/PFE）只放條款、DM，沒有商品說明書 |
| P705 富美鴻旺外幣利率變動型終身壽險 | 富邦 | not_found | 官網商品頁（https://www.fubon.com/life/product/personal/life-refund/FBU）只放條款、DM，沒有商品說明書 |
| P706 富美鴻旺外幣利率變動型終身壽險(高資產客戶限定) | 富邦 | not_found | 官網「公開資訊／保險商品」清單找不到同名商品代號（高資產客戶限定商品不公開） |
| P707 富美鴻運外幣利率變動型終身壽險(高資產客戶限定) | 富邦 | not_found | 官網「公開資訊／保險商品」清單找不到同名商品代號（高資產客戶限定商品不公開） |
| P708 美利大運外幣利率變動型終身壽險 | 富邦 | not_found | 官網商品頁（https://www.fubon.com/life/product/personal/life-refund/FBO）只放條款、DM，沒有商品說明書 |
| P709 華富美溢外幣利率變動型終身壽險 | 富邦 | not_found | 找到商品代號 FAS，但官網找不到這個代號的商品頁（可能已停賣或只在通路銷售） |
| P710 金滿富利利率變動型年金保險(甲型) | 富邦 | not_found | 找到商品代號 SAU，但官網找不到這個代號的商品頁（可能已停賣或只在通路銷售） |
| P711 恆給利分紅終身保險－定期給付型 | 凱基 | not_found | 官網商品頁（https://www.kgilife.com.tw/zh-tw/product-overview/personal/life-refund/appkpl）只放條款、DM，沒有商品說明書 |
| P712 愛美利美元分紅養老保險－定期給付型 | 凱基 | not_found | 官網商品頁（https://www.kgilife.com.tw/zh-tw/product-overview/personal/life-refund/appmpl）只放條款、DM，沒有商品說明書 |
| P713 紅利美滿美元分紅終身壽險–定期給付 | 凱基 | not_found | 官網商品頁（https://www.kgilife.com.tw/zh-tw/product-overview/personal/life-refund/appqpl）只放條款、DM，沒有商品說明書 |
| P714 享美鑫美元利率變動型終身壽險-定期給付型 | 凱基 | not_found | 官網商品頁（https://www.kgilife.com.tw/zh-tw/product-overview/personal/life-refund/apoupl）只放條款、DM，沒有商品說明書 |
| P715 傳富久安美元利率變動型終身壽險-定期給付型 | 凱基 | not_found | 官網商品頁（https://www.kgilife.com.tw/zh-tw/product-overview/personal/life-refund/apowpl）只放條款、DM，沒有商品說明書 |
| P716 幸福美滿美元利率變動型終身壽險-定期給付型 | 凱基 | not_found | 官網商品頁（https://www.kgilife.com.tw/zh-tw/product-overview/personal/life-refund/apovpl）只放條款、DM，沒有商品說明書 |
| P717 美利成臻美元利率變動型終身壽險–定期給付型 | 凱基 | not_found | 官網商品頁（https://www.kgilife.com.tw/zh-tw/product-overview/personal/life-refund/appdpl）只放條款、DM，沒有商品說明書 |
| P718 美利盛世美元利率變動型終身壽險-定期給付型 | 凱基 | not_found | 官網商品頁（https://www.kgilife.com.tw/zh-tw/product-overview/personal/life-refund/apoepl）只放條款、DM，沒有商品說明書 |
| P719 美利華美元利率變動型終身壽險–定期給付型 | 凱基 | not_found | 官網商品列表找不到同名商品 |
| P720 金豐盛美元利率變動型終身保險-定期給付型 | 凱基 | not_found | 官網商品頁（https://www.kgilife.com.tw/zh-tw/product-overview/personal/life-refund/appgpl）只放條款、DM，沒有商品說明書 |
| P721 吉享紅分紅終身還本保險 | 台灣人壽 | not_found | blocked：官網商品資料 API 被網站防火牆拒絕（Request Rejected），商品頁也打不開，說明書連結拿不到 |
| P722 珍豐收美元分紅終身壽險 | 台灣人壽 | not_found | blocked：官網商品資料 API 被網站防火牆拒絕（Request Rejected），商品頁也打不開，說明書連結拿不到 |
| P723 美世長紅美元分紅終身壽險 | 台灣人壽 | not_found | blocked：官網商品資料 API 被網站防火牆拒絕（Request Rejected），商品頁也打不開，說明書連結拿不到 |
| P724 美紅勝利美元分紅終身壽險 | 台灣人壽 | not_found | blocked：官網商品資料 API 被網站防火牆拒絕（Request Rejected），商品頁也打不開，說明書連結拿不到 |
| P725 美紅吉利美元分紅終身壽險 | 台灣人壽 | not_found | blocked：官網商品資料 API 被網站防火牆拒絕（Request Rejected），商品頁也打不開，說明書連結拿不到 |
| P726 美紅富利美元分紅終身壽險 | 台灣人壽 | not_found | blocked：官網商品資料 API 被網站防火牆拒絕（Request Rejected），商品頁也打不開，說明書連結拿不到 |
| P727 美紅旺美元分紅終身壽險 | 台灣人壽 | not_found | blocked：官網商品資料 API 被網站防火牆拒絕（Request Rejected），商品頁也打不開，說明書連結拿不到 |
| P728 美紅齊旺美元分紅終身壽險 | 台灣人壽 | not_found | blocked：官網商品資料 API 被網站防火牆拒絕（Request Rejected），商品頁也打不開，說明書連結拿不到 |
| P729 臻威豐美元分紅終身壽險 | 台灣人壽 | not_found | blocked：官網商品資料 API 被網站防火牆拒絕（Request Rejected），商品頁也打不開，說明書連結拿不到 |
| P730 吉美世美元利率變動型終身壽險 | 台灣人壽 | not_found | blocked：官網商品資料 API 被網站防火牆拒絕（Request Rejected），商品頁也打不開，說明書連結拿不到 |
| P731 旺美勝美元利率變動型終身壽險 | 台灣人壽 | not_found | blocked：官網商品資料 API 被網站防火牆拒絕（Request Rejected），商品頁也打不開，說明書連結拿不到 |
| P732 美鑫永旺美元利率變動型終身壽險 | 台灣人壽 | not_found | blocked：官網商品資料 API 被網站防火牆拒絕（Request Rejected），商品頁也打不開，說明書連結拿不到 |
| P733 美鑫美利美元利率變動型終身壽險 | 台灣人壽 | not_found | blocked：官網商品資料 API 被網站防火牆拒絕（Request Rejected），商品頁也打不開，說明書連結拿不到 |
| P734 臻得美美元利率變動型終身壽險 | 台灣人壽 | not_found | blocked：官網商品資料 API 被網站防火牆拒絕（Request Rejected），商品頁也打不開，說明書連結拿不到 |
| P735 吉保倍美元利率變動型終身壽險(定期給付型) | 南山 | not_found | 資料庫沒有這家公司的條款網址，尚未建立找說明書的規則（目前只做有條款網址的 5 家；這幾張多為銀行通路商品，官網搜尋找不到公開說明書） |
| P736 好享保美元利率變動型終身保險(定期給付型) | 南山 | not_found | 資料庫沒有這家公司的條款網址，尚未建立找說明書的規則（目前只做有條款網址的 5 家；這幾張多為銀行通路商品，官網搜尋找不到公開說明書） |
| P737 御利臻藏美元利率變動型終身壽險(定期給付型) | 南山 | not_found | 資料庫沒有這家公司的條款網址，尚未建立找說明書的規則（目前只做有條款網址的 5 家；這幾張多為銀行通路商品，官網搜尋找不到公開說明書） |
| P738 御利臻鑽美元利率變動型終身壽險（定期給付型） | 南山 | not_found | 資料庫沒有這家公司的條款網址，尚未建立找說明書的規則（目前只做有條款網址的 5 家；這幾張多為銀行通路商品，官網搜尋找不到公開說明書） |
| P739 滿福保美元利率變動型終身壽險（定期給付型） | 南山 | not_found | 資料庫沒有這家公司的條款網址，尚未建立找說明書的規則（目前只做有條款網址的 5 家；這幾張多為銀行通路商品，官網搜尋找不到公開說明書） |
| P740 美年佳利美元利率變動型還本終身保險（定期給付型） | 南山 | not_found | 資料庫沒有這家公司的條款網址，尚未建立找說明書的規則（目前只做有條款網址的 5 家；這幾張多為銀行通路商品，官網搜尋找不到公開說明書） |
| P741 美滿雙鑽美元利率變動型增額終身壽險(定期給付型) | 南山 | not_found | 資料庫沒有這家公司的條款網址，尚未建立找說明書的規則（目前只做有條款網址的 5 家；這幾張多為銀行通路商品，官網搜尋找不到公開說明書） |
| P742 豐傳保倍美元利率變動型終身壽險（定期給付型） | 南山 | not_found | 資料庫沒有這家公司的條款網址，尚未建立找說明書的規則（目前只做有條款網址的 5 家；這幾張多為銀行通路商品，官網搜尋找不到公開說明書） |
| P743 傳璽永富美元利率變動型終身壽險 | 友邦 | not_found | 資料庫沒有這家公司的條款網址，尚未建立找說明書的規則（目前只做有條款網址的 5 家；這幾張多為銀行通路商品，官網搜尋找不到公開說明書） |
| P744 富利優沛美元利率變動型還本終身保險 | 友邦 | not_found | 資料庫沒有這家公司的條款網址，尚未建立找說明書的規則（目前只做有條款網址的 5 家；這幾張多為銀行通路商品，官網搜尋找不到公開說明書） |
| P745 鍾愛一生美元利率變動型還本終身保險 | 友邦 | not_found | 資料庫沒有這家公司的條款網址，尚未建立找說明書的規則（目前只做有條款網址的 5 家；這幾張多為銀行通路商品，官網搜尋找不到公開說明書） |
| P746 鑫柑保倍美元利率變動型終身保險 | 友邦 | not_found | 資料庫沒有這家公司的條款網址，尚未建立找說明書的規則（目前只做有條款網址的 5 家；這幾張多為銀行通路商品，官網搜尋找不到公開說明書） |
| P747 保築感定期保險 | 安達 | not_found | 資料庫沒有這家公司的條款網址，尚未建立找說明書的規則（目前只做有條款網址的 5 家；這幾張多為銀行通路商品，官網搜尋找不到公開說明書） |
| P748 保築感定期壽險 | 安達 | not_found | 資料庫沒有這家公司的條款網址，尚未建立找說明書的規則（目前只做有條款網址的 5 家；這幾張多為銀行通路商品，官網搜尋找不到公開說明書） |
| P749 美利紅美元分紅終身壽險 | 安達 | not_found | 資料庫沒有這家公司的條款網址，尚未建立找說明書的規則（目前只做有條款網址的 5 家；這幾張多為銀行通路商品，官網搜尋找不到公開說明書） |
| P750 超美得美元利率變動型終身壽險 | 安達 | not_found | 資料庫沒有這家公司的條款網址，尚未建立找說明書的規則（目前只做有條款網址的 5 家；這幾張多為銀行通路商品，官網搜尋找不到公開說明書） |
| P751 傳富美樂富美元利率變動型終身壽險 | 遠雄 | not_found | 資料庫沒有這家公司的條款網址，尚未建立找說明書的規則（目前只做有條款網址的 5 家；這幾張多為銀行通路商品，官網搜尋找不到公開說明書） |
| P752 傳富萬豪美元利率變動型終身壽險 | 遠雄 | not_found | 資料庫沒有這家公司的條款網址，尚未建立找說明書的規則（目前只做有條款網址的 5 家；這幾張多為銀行通路商品，官網搜尋找不到公開說明書） |
| P753 第一美富美元利率變動型終身壽險 | 第一金 | not_found | 資料庫沒有這家公司的條款網址，尚未建立找說明書的規則（目前只做有條款網址的 5 家；這幾張多為銀行通路商品，官網搜尋找不到公開說明書） |
| P754 第一美盛美元利率變動型終身壽險 | 第一金 | not_found | 資料庫沒有這家公司的條款網址，尚未建立找說明書的規則（目前只做有條款網址的 5 家；這幾張多為銀行通路商品，官網搜尋找不到公開說明書） |
| P755 美利贏家美元利率變動型終身壽險 | 第一金 | not_found | 資料庫沒有這家公司的條款網址，尚未建立找說明書的規則（目前只做有條款網址的 5 家；這幾張多為銀行通路商品，官網搜尋找不到公開說明書） |
| P756 美勝傳家美元利率變動型終身壽險 | 第一金 | not_found | 資料庫沒有這家公司的條款網址，尚未建立找說明書的規則（目前只做有條款網址的 5 家；這幾張多為銀行通路商品，官網搜尋找不到公開說明書） |
| P757 美緻光亮美元利率變動型終身壽險 | 第一金 | not_found | 資料庫沒有這家公司的條款網址，尚未建立找說明書的規則（目前只做有條款網址的 5 家；這幾張多為銀行通路商品，官網搜尋找不到公開說明書） |
| P758 台新雙盈分紅還本終身保險 | 新光（台新） | not_found | 資料庫沒有這家公司的條款網址，尚未建立找說明書的規則（目前只做有條款網址的 5 家；這幾張多為銀行通路商品，官網搜尋找不到公開說明書） |
| P759 美鴻世代美元分紅終身壽險 | 新光（台新） | not_found | 資料庫沒有這家公司的條款網址，尚未建立找說明書的規則（目前只做有條款網址的 5 家；這幾張多為銀行通路商品，官網搜尋找不到公開說明書） |
| P760 美鴻添富美元分紅終身壽險 | 新光（台新） | not_found | 資料庫沒有這家公司的條款網址，尚未建立找說明書的規則（目前只做有條款網址的 5 家；這幾張多為銀行通路商品，官網搜尋找不到公開說明書） |
| P761 美利臻心利率變動型美元終身保險 | 新光（台新） | not_found | 資料庫沒有這家公司的條款網址，尚未建立找說明書的規則（目前只做有條款網址的 5 家；這幾張多為銀行通路商品，官網搜尋找不到公開說明書） |
| P762 美滿傳世利率變動型美元終身壽險 | 新光（台新） | not_found | 資料庫沒有這家公司的條款網址，尚未建立找說明書的規則（目前只做有條款網址的 5 家；這幾張多為銀行通路商品，官網搜尋找不到公開說明書） |
| P763 美鑽長青外幣利率變動型終身壽險(定期給付型) | 新光（台新） | not_found | 資料庫沒有這家公司的條款網址，尚未建立找說明書的規則（目前只做有條款網址的 5 家；這幾張多為銀行通路商品，官網搜尋找不到公開說明書） |
| P764 華美臻鑫利率變動型美元終身保險 | 新光（台新） | not_found | 資料庫沒有這家公司的條款網址，尚未建立找說明書的規則（目前只做有條款網址的 5 家；這幾張多為銀行通路商品，官網搜尋找不到公開說明書） |
| P765 鑫好美利率變動型美元終身壽險 | 新光（台新） | not_found | 資料庫沒有這家公司的條款網址，尚未建立找說明書的規則（目前只做有條款網址的 5 家；這幾張多為銀行通路商品，官網搜尋找不到公開說明書） |
| P766 合家幸福定期壽險 | 合庫 | not_found | 資料庫沒有這家公司的條款網址，尚未建立找說明書的規則（目前只做有條款網址的 5 家；這幾張多為銀行通路商品，官網搜尋找不到公開說明書） |
| P767 真美多多美元利率變動型終身壽險-定期給付型 | 合庫 | not_found | 資料庫沒有這家公司的條款網址，尚未建立找說明書的規則（目前只做有條款網址的 5 家；這幾張多為銀行通路商品，官網搜尋找不到公開說明書） |
| P768 真美豐華美元利率變動型終身壽險-定期給付型 | 合庫 | not_found | 資料庫沒有這家公司的條款網址，尚未建立找說明書的規則（目前只做有條款網址的 5 家；這幾張多為銀行通路商品，官網搜尋找不到公開說明書） |
| P769 神力盈多福利率變動型美元終身壽險(定額給付型) | 全球 | not_found | 資料庫沒有這家公司的條款網址，尚未建立找說明書的規則（目前只做有條款網址的 5 家；這幾張多為銀行通路商品，官網搜尋找不到公開說明書） |
| P770 神力美添旺利率變動型美元終身壽險(定額給付型) | 全球 | not_found | 資料庫沒有這家公司的條款網址，尚未建立找說明書的規則（目前只做有條款網址的 5 家；這幾張多為銀行通路商品，官網搜尋找不到公開說明書） |
| P771 美滿智富利率變動型美元終身壽險(定額給付型) | 全球 | not_found | 資料庫沒有這家公司的條款網址，尚未建立找說明書的規則（目前只做有條款網址的 5 家；這幾張多為銀行通路商品，官網搜尋找不到公開說明書） |
| P772 美鑫恆盈利率變動型美元終身壽險（定額給付型） | 全球 | not_found | 資料庫沒有這家公司的條款網址，尚未建立找說明書的規則（目前只做有條款網址的 5 家；這幾張多為銀行通路商品，官網搜尋找不到公開說明書） |
| P773 豪美樂利利率變動型美元終身壽險(定額給付型) | 全球 | not_found | 資料庫沒有這家公司的條款網址，尚未建立找說明書的規則（目前只做有條款網址的 5 家；這幾張多為銀行通路商品，官網搜尋找不到公開說明書） |
| P774 金滿益利率變動型美元終身壽險(定額給付型) | 全球 | not_found | 資料庫沒有這家公司的條款網址，尚未建立找說明書的規則（目前只做有條款網址的 5 家；這幾張多為銀行通路商品，官網搜尋找不到公開說明書） |
| P775 金美美利多利率變動型美元還本終身保險(定額給付型) | 全球 | not_found | 資料庫沒有這家公司的條款網址，尚未建立找說明書的規則（目前只做有條款網址的 5 家；這幾張多為銀行通路商品，官網搜尋找不到公開說明書） |
