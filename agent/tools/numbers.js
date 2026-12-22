/* agent/tools/numbers.js — 網站上的數字怎麼算（小助手回答「這個數字怎麼來的」，F66）。全部唯讀、由程式算，跟畫面同一套程式。
 *   number_method：網站上每一種算出來的數字的算法（名稱對到 METHODS；常數從 PositionCore.CONFIG、CompareCore.FORMULAS 讀，改設定時說明跟著變）。
 *   table_cell：比較表一格的來龍去脈：原始值、顯示值、取位規則、算式（formula）、出處（文件、頁碼、原文）、最好／最差、跟基準比。
 *   market_position：商品開發分頁「市場位置」那一欄：全距（最低、最高是哪幾張）、中位數、中間一半、高於／相同／低於、條款未載明的有幾個、各系列的值；
 *     每年持有成本另外拆項（同 fee_cost 的 costParts），說明最低、最高那幾張是哪一項造成的。草稿的修改（patch）不送進來（R24：草稿只走白名單供應商），
 *     只用起點商品、險種、試算保費與幣別重算；草稿改過時不給草稿本身的值。
 *   draft_impact：草稿跟原版（起點）比改了哪幾項、每一項的市場位置怎麼變、費用試算怎麼變、法規檢核、最接近的競品、改動成本與連帶要看的規格（PositionCore.impact）。
 *     草稿從 ctx.draft 讀（商品開發 agent；小助手只在白名單供應商時放進去，R24）。cost.every_year：持有 1–10 年每一年解約被扣的錢與差額（外幣保單另給換算回試算幣別的差）。
 *   impactAnswer(問題, 草稿)：沒有白名單供應商時小助手直接回這段（不經模型）：yearIn() 認第幾年、TOPIC 認問的是錢、市場位置、法規、最接近的競品、取捨或改動成本，
 *     第一句回答那件事、再說理由，沒問的不寫；問得籠統時先一句總結，再接 impactText(結果) 的全部細節。 */
import "../../js/decimal-rules.js";
import "../../js/compare-core.js";
import { site, docs, quotes } from "../../api/_agent/data.js";
import { market, PC, draftOf, scenarioOf } from "../../api/_agent/position.js";
import { costParts, shortOf } from "./compare.js";
import { labelOf as keyLabel, show as keyShow, currentOf, tierOf, linksFor } from "./dev.js";

const CC = globalThis.CompareCore;
const products = () => site().products;
const err = (e) => ({ error: e.message || String(e), refs: [] });
const fmt = (n) => Math.round(n).toLocaleString("en-US");

// ---------- 算法說明 ----------
/** 每一種數字：names 使用者可能的叫法（第一個是畫面上的名稱）、where 在哪裡看得到、how 怎麼算（由程式常數組成） */
export function methods() {
  const C = PC().CONFIG, R = C.riy, [t1, t2, t3] = C.min_n_tiers, F = CC.FORMULAS, W = C.group_weights;
  return [
    { names: ["每年持有成本", "每年持有成本（持有 N 年後解約）", "持有成本", "每年費用率", "標準化費用", "費用率", "RIY", "每年費用率（10 年）", "每年費用率（1 年）"], where: "商品開發分頁「費用」第一列（由下方費用明細算出的總結列）、市場位置；小助手的費用試算（fee_cost）",
      how: `同一套標準化試算：躉繳一筆保費（商品開發分頁用畫面上方的試算保費與幣別，預設 TWD 1,500,000；商品沒有這個幣別時先換成美元或它有的幣別，依網站的匯率），帳戶毛報酬 ${R.r * 100}%，持有 N 年、在第 N 保單年度末解約（N＝${R.curve.join("、")}），逐月模擬：每個保單週月日先扣保費費用、保單維護費、帳戶管理費（帳戶價值 × 每月費率），再成長；解約時再扣解約費用（帳戶價值 × 當年度解約費率）；有載明費率的加值給付加回帳戶。每年持有成本＝1 −（第 N 年末解約金 ÷ 保費）^(1/N)（報酬率不是 0% 時是「報酬率 − 扣費後的年化報酬率」），意思是持有 N 年、平均每年被這些費用吃掉幾 %，不是那一年收的費率。只算條款費用表寫的費用；不含投資標的淨值內含的費用（基金經理費、類全委帳戶管理費、通路服務費）、保險成本、身故保證費用、匯率變動。條款沒寫某項費用的商品不試算（畫面寫「無法試算」）；例外是說明書 0% 報酬的範例驗算確認那項費用沒收（R22），才當 0。` },
    { names: ["負的每年持有成本", "持有成本是負的", "負的每年費用率", "費用率是負的", "負值", "負數"], where: "每年持有成本、市場全距",
      how: "每年持有成本是負的，表示持有 N 年後的解約金比保費還多：0% 報酬下錢只會被費用扣少，會變多只有加值給付（例如每個保單週年日給前 12 個月平均帳戶價值的某個 %）。加值給付比保費費用、帳戶管理費、保單維護費、解約費用加起來還多時就是負的。哪一張、哪一項造成的，用 market_position（商品開發分頁）或 fee_cost 的 parts 看；加值給付在 parts 裡是負的。加值給付的錢通常也來自商品收的費用，原文寫在條款的加值給付條。" },
    { names: ["加值給付", "加值給付金", "回饋金"], where: "每年持有成本的試算、比較表「保障與給付」",
      how: "試算只算條款寫了費率的加值給付：avg_av 型＝第幾個保單週年日起，每個週年日給前 12 個月（扣費後）帳戶價值平均 × 費率；month_av 型＝第幾個週年日起每個週月日給前一個月帳戶價值 × 費率；fixed 型＝某個週年日依平均帳戶價值的門檻給固定金額。週年日給的算在下一年度，所以第 N 年末解約拿不到第 N 個週年日那一筆。只寫「有」、沒有費率的不計入（畫面的圓框 i 會寫「加值給付沒有載明費率，未計入」）。" },
    { names: ["市場全距", "全距", "變額年金險類市場全距", "變額萬能險類市場全距", "變額壽險險類市場全距"], where: "商品開發分頁「市場位置」那一欄，滑鼠移到長條上出現",
      how: `同險種競品系列裡，這一欄有值的最低到最高（含兩端）。競品＝法巴以外的公司；同一家、同險種、名稱只差幣別或甲乙型的商品算同一個系列，系列用跟草稿同幣別、最近核備的那張代表；費用用系列裡第一張算得出來的。只看寬口徑：銀行上架清單上有的（S1），或最近 ${C.recent_years} 年內有核備的（S2）；草稿起點那個系列不算。金額欄（保單維護費、最低保費）只跟同幣別的比。最低、最高是哪一張，用 market_position 查。` },
    { names: ["最低", "最高", "中位數", "中間一半"], where: "點市場位置那一格打開的視窗",
      how: `都是同一群競品系列裡、這一欄有值的那些：有值的系列 ${t1} 個以上才算最低、中位數、最高；${t3} 個以上才算中間一半（第 25 到第 75 百分位）。百分位用 Excel PERCENTILE.INC 的算法（排序後線性內插）。有值的不到 ${t2} 個時，改成逐一列出每個系列的值，長條只畫高於／相同／低於。` },
    { names: ["高於", "相同", "低於", "市場位置", "高於 n", "低於 n"], where: "商品開發分頁「市場位置」的長條",
      how: "從草稿看出去：「高於 32」＝草稿的值比 32 個競品系列高（費用欄位高＝比較貴）；「相同」＝數值一樣（只容許電腦計算的極小誤差）；「低於」＝草稿比它們低。只算這一欄有值的系列；沒值的另外算在「無法試算」或「條款未載明」。" },
    { names: ["各公司中位數", "各系列"], where: "點市場位置那一格打開的視窗",
      how: `有值的系列 ${t2} 個以上：每家公司自己那幾個系列的中位數，由低到高排；不到 ${t2} 個：逐一列出每個系列（公司｜商品名稱）的值。` },
    { names: ["無法試算", "條款未載明", "條款未載明 n 個系列", "資料不足"], where: "市場位置的視窗、每年持有成本那一格",
      how: "市場位置視窗裡「無法試算 n 個系列」（每年持有成本）或「條款未載明 n 個系列」（其他欄位）＝同險種競品系列裡，這一欄算不出來或文件沒寫的有幾個，後面依公司分。每年持有成本算不出來的原因寫在圓框 i：缺保費費用率、帳戶管理費、保單維護費、解約費用其中哪幾項（條款費用表沒寫、說明書範例也驗不出來），或費用表跟說明書的級距不一致、等商品端確認。不會把沒寫的當 0。" },
    { names: ["保費費用率", "保費費用率（最高一級）", "前收費用"], where: "商品開發分頁「費用」",
      how: "草稿那一欄：保費費用率有分級時寫最低到最高（例如 1–3%），試算時用試算保費落在的那一級。市場位置比的是每個系列的最高一級（通常是保費最低那一級）。" },
    { names: ["帳戶管理費（10 年合計）", "帳戶管理費", "帳管"], where: "商品開發分頁「費用」",
      how: "條款寫的是每月按帳戶價值收幾 %（可能逐年不同）；這一列是前 10 年每月費率加總 × 12，例如每月 0.1% 收 5 年＝6%。只是費率加總，不是收了多少錢；實際被吃掉多少看每年持有成本。" },
    { names: ["解約費用率（逐年）", "解約費用（第 1 年）", "解約費用收取年數", "解約費用收幾年", "解約費率"], where: "商品開發分頁「費用明細」、比較表「解約與提領」",
      how: `解約費用率＝第 N 保單年度解約要扣帳戶價值的幾 %；商品開發分頁那一格逐年寫（例如 3%／2%／1%（第 1–3 年），超過 6 年只寫前 3 年和共幾年，展開看每一年），市場位置只比第 1 年的費率；收取年數＝解約費率大於 0 的最後一個保單年度（${F.surrender_schedule}）。` },
    { names: ["保單維護費（每月）", "保單維護費", "維護費"], where: "商品開發分頁「費用」、比較表「費用」",
      how: "條款寫的每月固定金額（依幣別）；保費或帳戶價值到某個門檻免收的，試算時照試算保費判斷。市場位置只跟同幣別的系列比。" },
    { names: ["最接近的競品", "相似商品", "顯示相似商品"], where: "商品開發分頁打開「顯示相似商品」",
      how: `用改良的 Gower 距離挑最像的 ${C.nearest} 個競品系列：費用、保證與給付、幣別、其他四組各占 ${W.cost * 100}%（組內每個欄位平分）；數字欄先換成在市場裡的排名位置（0 到 1）再相減，類別欄一樣算 0、不一樣算 1，幣別這種集合用 Jaccard 距離；只算兩邊都有值的欄位，兩邊都有值的權重要占 ${C.gower_min_coverage * 100}% 以上才列入。距離小的在前。` },
    { names: ["法規", "新觸發的法規", "觸發的規則"], where: "商品開發分頁最下面「法規」、影響視窗",
      how: "程式依研究報告整理的規則表（R1–R54）逐條檢查草稿的規格與試算情境（年齡、保額、保費）：觸發／未觸發／缺資料，附條號與連結；條文還沒人工核對的規則只當提醒。不下「合不合法」的結論。" },
    { names: ["影響", "改了什麼", "市場位置（高於／相同／低於）"], where: "商品開發分頁改了格子之後的「影響」視窗",
      how: "同一個試算情境，改之前、改之後各算一次：改了哪些格子、每年持有成本（持有 1／3／5／10 年後解約）從多少變多少、哪些欄位的高於／相同／低於變了、新觸發與不再觸發的法規、最接近的競品換了誰。" },
    { names: ["尚缺 n 欄", "去填費用"], where: "商品開發分頁每年持有成本那一格",
      how: "草稿還缺幾項才能試算（保費費用率、帳戶管理費、解約費用、保單維護費、試算保費），按了跳到要填的那一格。" },
    { names: ["帳戶價值 ÷ 已繳保費", "帳戶價值比"], where: "比較表「客戶結果」",
      how: `${F.av_ratio}。格子的圓框 i 有那張的算式與範例條件（例如 60 歲男性、躉繳 USD 3 萬）；用 table_cell 查。` },
    { names: ["第 1 年損耗"], where: "比較表（非投資型與投資型）", how: F.loss_y1 },
    { names: ["保險成本"], where: "比較表", how: F.coi },
    { names: ["第 10 年解約金比值（計息）", "保本年"], where: "比較表（利變、分紅）",
      how: "（解約金＋已領生存金與可能紅利）÷ 應繳保費，兩邊都加計 1.75% 利息，35 歲男性（表上沒有時用最接近的年齡，格子有註明）；資料是各公司依法揭露的「保險商品成本分析」，可能紅利不是保證。保本年由同一張表換算。" },
    { names: ["最好", "最差", "▲", "▼", "綠色", "紅色", "跟基準比"], where: "比較表每一列",
      how: "每一列有「越低越好／越高越好／有比較好」的設定（費用越低越好、借款成數越高越好…），有值的至少 2 張而且不全一樣時，最好的、最差的標出來；逐年的列不比。跟基準比＝每張跟第一欄（基準商品）比是更好、更差還是一樣。文件沒寫的格子不參加比較。" },
    { names: ["小數位數", "取位", "四捨五入"], where: "比較表右上角「取位與來源」",
      how: "格子存的是文件上的原始數值，顯示時照規則取位：預設依各公司自己文件的標示慣例（例如解約費率四捨五入到小數第 2 位、去尾零），也可以切成統一比較基準。每一格用了哪條規則，用 table_cell 查。" },
    { names: ["只顯示差異"], where: "比較表", how: "只留表上各張不一樣的列（文字格連顯示文字一起比）；每張都一樣的收到「每張商品都一樣的項目」，每張都沒寫的收到最下面「條款未載明（n）」。" },
    // ---------- 首頁、市場數據、競爭公司、商品頁（數字的值用 get_rates、get_market_series、list_news、list_regs、find_products 查） ----------
    { names: ["近 90 天競品新推出商品", "競品動態"], where: "首頁「競品動態」海報",
      how: "情報裡類別是「競品新商品」、日期在資料日期往前 90 天內的，每則依它的公司加上張數（情報寫了幾張就加幾張，沒寫就算 1）；公司由多到少取前 4 家，大數字是這 4 家的合計，不是全部。資料日期是網站資料的日期，不是今天。" },
    { names: ["宣告利率市場中位數", "美元利變宣告利率", "各公司中位數介於", "最近一次調整"], where: "首頁「金融市場」海報、市場數據「美元利變宣告利率」",
      how: "爬蟲每月抓各公司官網公告的美元利率變動型商品宣告利率：市場中位數＝當月有公告的全部商品的中位數（括號是張數）；各公司中位數＝每家自己的中位數，「介於」是各公司中位數的最低到最高；趨勢線只用 7 個月都有公告的商品（固定樣本）；最近一次調整＝市場中位數最後一次變動的月份。用 get_rates 查。" },
    { names: ["近 30 天法規異動", "法規政策"], where: "首頁「法規政策」海報",
      how: "法規動態裡日期在資料日期往前 30 天內的則數；圖是最近 6 個月每月幾則。頭條挑重要性、關鍵字與新舊加權最高的一則（排除財產保險）。" },
    { names: ["近 7 天新情報與壽險相關法規", "本週重點"], where: "首頁「本週重點」海報（主管角色）", how: "資料日期往前 7 天內的情報則數，加上標題沒有「財產保險」的法規則數。" },
    { names: ["人身保險業保費收入", "比去年同期", "保費收入成長", "成長最快的是"], where: "首頁「市場數據」海報、市場數據「人身保險業保費收入」",
      how: "壽險公會統計的今年累計保費收入（億元）：大數字是「合計」那一列，比去年同期是合計的年增 %；成長最快的是合計以外年增最高的險種；圖上每個險種的年增與占比。用 get_market_series 的 ytd 查。" },
    { names: ["各險種每月保費收入", "比去年同月"], where: "市場數據", how: "最新一個月的人身保險業保費收入合計（億元，整數）與比去年同月的年增 %；get_market_series 的 premium。" },
    { names: ["歷年保費收入"], where: "市場數據", how: "每年全年保費收入（含續期，億元）與年增 %；「以來最高」只看 2014 年以後。get_market_series 的 annual。" },
    { names: ["外幣保單占比", "外幣保單占新契約保費"], where: "市場數據", how: "金管會新聞稿：每年同一段月份累計的外幣保單新契約保費 ÷ 全部新契約保費；去年同期是前一年同一段月份；台幣＝100 − 外幣。get_market_series 的 fx_share。" },
    { names: ["通路結構", "銀行通路占比"], where: "市場數據", how: "新聞（壽險公會統計）報導的新契約保費通路占比（業務員、銀行、保經代），網站只照抄，沒有自己算。" },
    { names: ["投資型商品供給", "銷售中投資型商品", "近 12 個月新推出"], where: "市場數據", how: "各公司官網條款列為銷售中的投資型商品張數；排名依銷售中張數由多到少；近 12 個月新推出＝備查日在一年內的張數。get_market_series 的 supply。" },
    { names: ["保費收入變動率", "13 個月繼續率", "繼續率", "排第"], where: "市場數據、競爭公司", how: "保險業公開資訊觀測站「壽險財務業務指標」：每家公司的值、在幾家中的排名與業界中位數都是公開資料，網站只排序與取位。get_market_series 的 peers。" },
    { names: ["宣告利率與美債利差", "利差"], where: "市場數據", how: "當月美元利變宣告利率的市場中位數 − 美國 10 年期公債殖利率（百分點，負的表示宣告利率比較低）。get_market_series 的 spread。" },
    { names: ["10 年減 2 年利差", "殖利率曲線"], where: "市場數據", how: "美國公債 10 年期殖利率 − 2 年期（百分點）；一年前也照同樣算。get_market_series 的 curve。" },
    { names: ["一個月升", "一年升", "一個月降", "一年降", "貶值", "升值"], where: "市場數據的總經卡片",
      how: "最新值 − 一個月前（或一年前）的值；美元兌新台幣另算變動 %＝（最新 − 一年前）÷ 一年前 × 100：數字變大＝一美元換到更多新台幣＝美元升值、新台幣貶值，網站寫成「新台幣貶值 x%」（x 就是這個變動 %）。回答時直接說「新台幣一年貶值 x%（美元兌新台幣從 a 到 b）」，不要說「美元兌新台幣是升值」。get_market_series 的 change_vs_1m、change_vs_1y、pct_change_vs_1y。" },
    { names: ["主要資產報酬與波動", "近一年報酬", "年化波動", "最大跌幅", "區間起點＝100"], where: "市場數據", how: "爬蟲用每日價格算好的近一年報酬、今年以來報酬、年化波動、一年最大跌幅；圖把每個資產換成區間第一個值＝100。get_market_series 的 assets。" },
    { names: ["免前置費用", "投資型條款機制", "免收前置費用", "前置費用中位數", "解約費用上限中位數"], where: "市場數據「投資型條款機制」",
      how: "每家公司資料庫裡的投資型商品：免收前置費用的占比（整數 %）、有提解／撥回、停利機制、加值給付的占比；前置費用與解約費用上限是有值的那些取中位數。" },
    { names: ["房貸借款人", "新承做房貸", "有房貸的人"], where: "市場數據", how: "金融聯合徵信中心公開資料：每個年齡層占新承做人數的比例、平均房貸金額、核貸成數，與存量借款人數。get_market_series 的 mortgage。" },
    { names: ["商品張數", "銀行通路", "近期情報"], where: "競爭公司", how: "資料庫裡這家公司各險種的商品張數；銀行通路＝上架銀行去重後的家數；近期情報＝提到這家公司的全部情報則數（沒有限定時間）；「近 90 天新備查」數的是備查日在今天往前 90 天內的商品（跟商品資料庫、比較表的「新上市」標記同一個定義）。" },
    { names: ["商品頁每年持有成本", "持有成本曲線", "每年持有成本曲線"], where: "商品頁左上「每年持有成本」（F160）",
      how: "跟商品開發分頁同一套每年持有成本（見「每年持有成本」）：商品頁預設躉繳 TWD 1,500,000、帳戶毛報酬 0%，畫持有 1～10 年後解約的每年持有成本，大數字是持有 10 年後解約；試算條件與不含的費用寫在大數字旁的圓框 i。不能調條件，要調去商品開發分頁。非投資型商品沒有這張圖；條款缺費用的寫「無法試算：條款未載明…」，不畫圖。" },
    { names: ["投資標的組成"], where: "商品頁「投資標的組成」（F161）",
      how: "依說明書可連結的投資標的計數：標的類型（共同基金、ETF、全委帳戶、貨幣帳戶）、風險等級（RR1～RR5，發行機構或保險公司沒揭露的列未載明）、計價幣別（前 5 種，其餘併成其他）。只是檔數與占比，不含報酬與費用；沒有標的資料的商品不顯示。" },
    { names: ["業績趨勢", "公司業績", "初年度保費等價", "銷量趨勢", "市占率"], where: "商品頁下方「公司業績」（F162；原「業績趨勢」F145；2026-12-19 前是模擬的「銷量趨勢」，已拿掉）", how: "是公司＋險別全部商品合計，非單一商品銷量。單一商品的銷量不公開，這裡是公司層級：這家公司在商品同一險別（險種名稱有「年金」算年金保險，其他算人壽保險）的每月初年度保費等價（保發中心速報，躉繳與彈性繳以 10% 計）；市占＝今年累計 ÷ 全業界今年累計；排名＝今年累計在速報表各公司中的名次。另一個分頁是全業界每月初年度保費，傳統型＝全部 − 投資型。數字用 market_stats 查。" },
    { names: ["費用試算", "fee_cost", "小助手的費用試算"], where: "小助手回答費用問題時",
      how: "跟商品開發分頁同一套每年持有成本，但預設躉繳 USD 100,000（使用者給保費、幣別就用使用者的）；parts 是只收那一項時的每年持有成本，加值給付是全部減掉沒有加值給付（負的）。各項之間會互相影響，加起來約等於全部。" },
  ];
}
const norm = (s) => String(s || "").normalize("NFKC").replace(/[\s（）()「」『』：:，,。？?！!、]/g, "").toLowerCase();
/** 一段文字裡提到的算法（長的名稱先對；一個算法只回一次） */
export function methodsIn(text, max = 4) {
  const t = norm(text), hit = [];
  for (const m of methods()) { const n = m.names.map(norm).filter((x) => x.length >= 2 && t.includes(x)).sort((a, b) => b.length - a.length)[0]; if (n) hit.push([n.length, m]); }
  return hit.sort((a, b) => b[0] - a[0]).slice(0, max).map(([, m]) => m);
}

export const number_method = {
  name: "number_method", readOnly: true, maxChars: 8000,
  description: "網站上算出來的數字是怎麼算的（程式的算法，跟畫面同一套）：每年持有成本（使用者也可能說每年費用率、標準化費用；回答一律用每年持有成本）與它為什麼會是負的、加值給付怎麼算進去、市場全距、最低／中位數／最高／中間一半、高於／相同／低於、各公司中位數、無法試算、帳戶管理費（10 年合計）、解約費用收取年數、最接近的競品、法規、影響、帳戶價值 ÷ 已繳保費、第 1 年損耗、第 10 年解約金比值、最好／最差、取位、只顯示差異、小助手的費用試算；首頁海報、市場數據卡片（保費收入、外幣保單占比、投資型商品供給、同業排名、利差、殖利率曲線、匯率變動、資產報酬、房貸）、競爭公司、商品頁的數字。name 寫畫面上的名稱或使用者的說法；對不到時回所有可查的名稱。只說算法；某一張的數字用 table_cell（比較表）或 market_position（商品開發分頁）。",
  schema: { type: "object", additionalProperties: false, required: ["name"], properties: { name: { type: "string", maxLength: 200 } } },
  run({ name }) {
    const l = methodsIn(name);
    if (!l.length) return { error: "沒有這個名稱的算法", available: methods().map((m) => m.names[0]), refs: [] };
    return { methods: l.map((m) => ({ name: m.names[0], where: m.where, how: m.how })), refs: ["M-calc"] };
  },
};

// ---------- 比較表的一格 ----------
const pick = (o, ks) => Object.fromEntries(ks.filter((k) => o[k] != null && o[k] !== "").map((k) => [k, o[k]]));
// 那一格的條款原文（data/compare-quotes.json，已逐格對過 PDF）：模型看得到原文那一句；api/_agent/loop.js 拿它畫回答的底線
const quoteOf = (id, key) => { const q = ((quotes() || {})[id] || {})[key]; return q && q.excerpt ? { excerpt: q.excerpt, ...(q.page ? { doc: q.doc || "clause", page: q.page } : {}) } : {}; };
export const table_cell = {
  name: "table_cell", readOnly: true, maxChars: 9000,
  description: "比較表某一列（field 寫畫面上的列名或欄位鍵，例如「帳戶價值 ÷ 已繳保費」「解約費率」「保費費用」）在每張商品的來龍去脈：顯示值、原始值、算式（formula，程式算的列才有）、範例條件、逐年值、取位規則、出處（文件、頁碼、核准文號、原文）；加上這一列的最好、最差與跟基準比。使用者問「這個數字怎麼來的」「97.5% 是怎麼算的」「為什麼顯示 7%」時用。",
  schema: { type: "object", additionalProperties: false, required: ["ids", "field"], properties: { ids: { type: "array", minItems: 1, maxItems: CC.MAX, items: { type: "string" } }, field: { type: "string", maxLength: 40 } } },
  run({ ids, field }) {
    try {
      const have = ids.filter((id) => products().some((p) => p.id === id)), t = CC.build(products(), have, { meta: site().meta, docs: docs(), min: 1, keepSame: true });   // 一張也可以查；keepSame：每張都一樣的列也留著（一張商品時一定一樣）
      const rows = t.groups.flatMap((g) => g.rows.map((r) => ({ g: g.label, r }))), f = norm(field);
      const hit = rows.find((x) => x.r.key === field) || rows.find((x) => norm(x.r.label) === f) || rows.find((x) => norm(x.r.label).includes(f) || f.includes(norm(x.r.label)));
      if (!hit) return { error: "表上沒有這一列", fields: rows.map((x) => x.r.label), refs: [] };
      const { r } = hit, name = (id) => shortOf(products().find((p) => p.id === id) || { name: id });
      const cells = have.map((id) => {
        const c = r.cells[id] || {}, s = c.source || {};
        if (c.na) return { id, name: name(id), display: c.display || "不適用" };
        if (c.missing) return { id, name: name(id), display: c.display || CC.MISSING_TEXT, why: "條款、說明書與官網公告都沒有印出這個值，或兩份文件寫的不一樣；沒有推估" };
        return { id, name: name(id), display: c.display, value: c.value, ...pick(c, ["formula", "tag"]), ...(c.detail ? { detail: Object.fromEntries(c.detail) } : {}), ...(c.cells ? { by_year: Object.fromEntries(c.cells.map((x) => [`${x.scenario ? `報酬 ${x.scenario}・` : ""}第 ${x.year} 年`, x.display])) } : {}),
          ...(c.rounding && c.rounding.text ? { rounding: c.rounding.text } : c.rounding ? { rounding: `${c.rounding.method}到小數第 ${c.rounding.digits} 位` } : {}),
          source: { ...pick(s, ["kind_label", "label", "doc", "page", "as_of", "filing", "excerpt"]), ...quoteOf(id, r.key) } };
      });
      return { field: r.label, key: r.key, group: hit.g, better: { low: "越低越好", high: "越高越好", yes: "有比較好" }[r.better] || "不比高低", formula: (CC.FORMULAS[r.key] || null), best: r.best.map(name), worst: r.worst.map(name),
        vs_base: Object.fromEntries(Object.entries(r.vs_base || {}).map(([id, v]) => [name(id), { better: "比基準好", worse: "比基準差", same: "跟基準一樣" }[v]])), base: name(t.base_id), cells, refs: have };
    } catch (e) { return err(e); }
  },
};

// ---------- 商品開發分頁的市場位置 ----------
// 畫面上的名稱（js/position.js 的 LABEL 與 PositionCore.FIELDS）→ 欄位鍵
const PAGE_LABEL = { riy10: "每年持有成本（持有 10 年後解約）", riy1: "每年持有成本（持有 1 年後解約）", front_load_max: "保費費用率", acct_fee_total: "帳戶管理費（10 年合計）", surrender_y1: "解約費用率（逐年）", surrender_years: "解約費用收取年數", maint_fee: "保單維護費（每月）", vul_paid_minus_withdrawn_floor: "身故給付不低於已繳保費", annuity_start_year: "最早開始領年金", issue_age_max: "最高投保年齡", free_switches: "每年免費轉換" };
// 舊的列名（F138、F139 改名前）：使用者照舊的叫法問也對得到
const PAGE_ALIAS = { riy10: ["每年費用率（10 年）", "標準化費用（持有 10 年，每年）"], riy1: ["每年費用率（1 年）", "標準化費用（第 1 年就解約）"], surrender_y1: ["解約費用（第 1 年）"] };
const labelOf = (f) => PAGE_LABEL[f.key] || f.label;
export function fieldOf(text) {
  const t = norm(text), F = PC().FIELDS;
  const exact = F.find((f) => f.key === text || norm(labelOf(f)) === t || norm(f.label) === t || (PAGE_ALIAS[f.key] || []).some((x) => norm(x) === t));
  if (exact) return exact;
  if (/解約費用.{0,2}第1年/.test(t)) return F.find((f) => f.key === "surrender_y1");
  if (/持有成本|(?<!解約|保費|附加|管理)費用率|標準化費用|riy/i.test(t)) return F.find((f) => f.key === (/1年|第1年|一年/.test(t) ? "riy1" : "riy10"));
  return F.map((f) => [f, [labelOf(f), f.label].map(norm).filter((n) => t.includes(n) || n.includes(t)).sort((a, b) => b.length - a.length)[0]]).filter(([, n]) => n).sort((a, b) => b[1].length - a[1].length).map(([f]) => f)[0] || null;
}
const show = (f, v, cur) => (v == null ? null : v === true ? "有" : v === false ? "無" : Array.isArray(v) ? v.join("、") || "無" : f.unit === "ratio" ? (v * 100).toFixed(2) + "%" : f.unit === "%" ? +(+v).toFixed(3) + "%" : f.unit === "年" ? `${v} 年` : f.unit === "歲" ? `${v} 歲` : f.unit === "次" ? `${v} 次` : f.unit === "money" ? `${cur || ""} ${(+v).toLocaleString("en-US")}`.trim() : String(v));
const years = (a) => { const n = (a || []).map((v) => v > 0).lastIndexOf(true) + 1; return n ? a.slice(0, n).map((v) => +(+v).toFixed(4) + "%").join("、") + `（收 ${n} 年）` : "不收"; };
const DOC = { clause: "條款", prospectus: "說明書", registry: "公開資訊觀測站" };
const at = (x) => (x && x.doc ? `${DOC[x.doc] || x.doc}${x.page ? ` 第 ${x.page} 頁` : ""}` : null);
/** 一張的費用試算拆項與用到的費率（說明最低、最高是怎麼來的） */
function costStory(r, sc) {
  const c = costParts(r, sc);
  if (!c.computable) return { cannot: c.missing_labels, ...(r.hold && Object.keys(r.hold).length ? { on_hold: Object.values(r.hold) } : {}) };
  const i = c.input, fe = r.fees || {}, bonus = (i.bonus || []).map((b) => (b.type === "avg_av" ? `第 ${b.from} 個保單週年日起${b.to ? `到第 ${b.to} 個` : ""}，每個週年日給前 12 個月平均帳戶價值的 ${b.rate}%` : b.type === "month_av" ? `第 ${b.from} 個週年日起每月給帳戶價值的 ${b.rate}%` : `第 ${b.at} 個週年日依平均帳戶價值給固定金額`));
  const acct = [...new Set(i.acct_by_year || [])], fixed = [...new Set(i.fixed_by_year || [])], sur = (PC().val(r.cells.surrender_by_year) || []);
  return { trial: `躉繳 ${c.currency} ${fmt(c.premium)}`, cost_per_year_pct: Object.fromEntries(Object.entries(c.riy).map(([y, v]) => [`持有${y}年`, +(v * 100).toFixed(2)])), parts: c.parts,
    fees_used: { 保費費用率: `${i.load_pct}%${i.load_installments > 1 ? `（分 ${i.load_installments} 個月收）` : ""}${at(fe.load) ? `（${at(fe.load)}）` : ""}`, 帳戶管理費: acct.length === 1 && !acct[0] ? "0" : `每月 ${(i.acct_by_year || []).join("、")}%`, 保單維護費: fixed.length === 1 && !fixed[0] ? "0" : `每月 ${(i.fixed_by_year || []).join("、")}（${c.currency}）`, 解約費率: years(sur), ...(bonus.length ? { 加值給付: bonus.join("；") + (at(fe.bonus) ? `（${at(fe.bonus)}）` : "") } : {}) },
    ...(c.notes.length ? { notes: c.notes } : {}) };
}

export const market_position = {
  name: "market_position", readOnly: true, maxChars: 12000,
  description: "商品開發分頁「市場位置」那一欄的數字是怎麼來的（程式重算，跟畫面同一套）：field 寫畫面上的列名（每年持有成本（持有 10 年後解約）、保費費用率、帳戶管理費（10 年合計）、解約費用率（逐年，市場位置比第 1 年）、保單維護費（每月）、最高投保年齡…）。回比較範圍（競品幾個系列、不含法巴與起點那個系列）、有值幾個、條款未載明／無法試算幾個（依公司）、最低與最高是哪幾張、中位數、中間一半、各系列由低到高（太多時只給兩端各 5 個）、起點商品的值與高於／相同／低於。每年持有成本另外給最低、最高那幾張的拆項（parts：只收那一項時的費用率，加值給付是負的）與用到的費率、頁碼。type、premium、currency、base 沒給時照使用者眼前的畫面。",
  schema: { type: "object", additionalProperties: false, required: ["field"], properties: {
    field: { type: "string", maxLength: 40 }, type: { type: "string", enum: ["VA", "VUL", "VL"] }, base: { type: "string" }, premium: { type: "number", minimum: 1000 }, currency: { type: "string", enum: ["TWD", "USD", "EUR", "AUD", "JPY", "CNY"] } } },
  run(a, ctx) {
    try {
      const dr = ctx && ctx.draft, pg = (ctx && ctx.page) || (dr ? { base: dr.base_id, type: dr.type, premium: (dr.scenario || {}).premium, currency: (dr.scenario || {}).currency, r: (dr.scenario || {}).r, hold: (dr.scenario || {}).hold, edited: Object.keys(dr.patch || {}).length > 0 } : {}), m = market(), P = PC(), f = fieldOf(a.field);
      if (!f) return { error: "商品開發分頁沒有這一列", fields: P.FIELDS.map(labelOf), refs: [] };
      const baseId = a.base || pg.base || null, base = baseId && m.byId.get(baseId);
      if (baseId && !base) return { error: "起點不是投資型商品", refs: [] };
      const type = base ? base.product_type : a.type || pg.type || "VA", sc = { premium: a.premium || pg.premium || 1500000, currency: a.currency || pg.currency || "TWD", r: P.rateOf(pg), hold: P.holdOf(pg) };
      const draft = base ? P.draftFrom(m, base.id) : P.blankDraft(type), r = P.evaluate(m, draft, sc), x = r.fields.find((q) => q.key === f.key);
      if (!x) return { error: `${P.TYPES[type]}沒有「${labelOf(f)}」這一列`, refs: [] };
      const s = x.peers, fx = Object.assign({ fx: m.fx }, sc), cur = r.side.currency, val = (v) => show(f, v, cur);
      // 每個競品系列的值（跟 evaluate 同一份：scopeOf → unitOf → f.get）
      const baseKey = base && [base.company, base.product_type, base.stem].join("|");
      const units = P.scopeOf(m, type).filter((q) => q.series_id !== baseKey && !q.is_own).map((q) => P.unitOf(q, fx, cur)).filter((u) => !f.cur || (cur && u.currency === cur));
      const rows = units.map((u) => ({ u, v: f.get(u) })).filter((q) => q.v !== undefined).sort((p, q) => p.v - q.v);
      const one = (q) => ({ id: q.u.cost_id && /^riy/.test(f.key) ? q.u.cost_id : q.u.id, company: CC.coName(q.u.s.company), name: q.u.s.name, value: val(q.v) });
      const ends = (v) => rows.filter((q) => Math.abs(q.v - v) <= 1e-9);
      const out = {
        field: f.key === "riy10" ? `每年持有成本（持有 ${sc.hold} 年後解約）` : labelOf(f), type: P.TYPES[type], as_of: r.as_of, trial: /^riy/.test(f.key) ? `躉繳 ${sc.currency} ${fmt(sc.premium)}、帳戶 ${+(sc.r * 100).toFixed(4)}% 報酬、第 ${f.key === "riy1" ? 1 : sc.hold} 年末解約` : undefined,
        scope: `${P.TYPES[type]}的競品系列 ${s.n} 個（法巴以外；同公司、同險種、名稱只差幣別或甲乙型的算一個系列；銀行上架或近 ${P.CONFIG.recent_years} 年有核備；不含起點那個系列${f.cur ? `；金額只跟 ${cur || "同幣別"} 的比` : ""}）`,
        known: s.n_known, [f.key.startsWith("riy") ? "cannot_compute" : "not_stated"]: s.n - s.n_known, ...(s.n > s.n_known ? { missing_by_company: Object.fromEntries(Object.entries(s.missing_by_company).map(([c, n]) => [CC.coName(c), n])) } : {}),
        range: rows.length ? `${val(rows[0].v)} – ${val(rows[rows.length - 1].v)}` : null,
        lowest: rows.length ? ends(rows[0].v).map(one) : [], highest: rows.length ? ends(rows[rows.length - 1].v).map(one) : [],
        ...(s.median != null ? { median: val(s.median) } : {}), ...(s.q1 != null ? { middle_half: `${val(s.q1)} – ${val(s.q3)}` } : {}),
        ...(rows.length <= 12 ? { series_low_to_high: rows.map(one) } : { lowest_5: rows.slice(0, 5).map(one), highest_5: rows.slice(-5).reverse().map(one) }),
        notes: s.notes.length ? s.notes : undefined,
      };
      if (pg.edited) out.draft = "草稿改過了，草稿本身的值以畫面為準（這裡只用起點商品重算市場，市場的數字跟畫面一樣）";
      else if (base) { const p = s.position || s.position_few; out.start = { name: shortOf(products().find((p) => p.id === base.id) || base), value: val(x.draft) ?? "無法試算或條款未載明", ...(p ? { 高於: p.below, 相同: p.equal, 低於: p.above, meaning: `起點比 ${p.below} 個系列高、跟 ${p.equal} 個一樣、比 ${p.above} 個低` } : {}) }; }
      if (/^riy/.test(f.key) && rows.length) {
        const pickR = (q) => m.byId.get(q.u.cost_id), seen = new Set(), take = (l) => l.filter((q) => !seen.has(q.u.cost_id) && seen.add(q.u.cost_id)).slice(0, 2);
        out.why = Object.fromEntries([...take(ends(rows[0].v)).map((q) => ["最低：" + q.u.s.name, costStory(pickR(q), fx)]), ...take(ends(rows[rows.length - 1].v)).map((q) => ["最高：" + q.u.s.name, costStory(pickR(q), fx)])]);
        if (base) out.why["起點：" + base.name] = costStory(base, fx);
      }
      const refs = [...new Set([...out.lowest, ...out.highest].map((q) => q.id).concat(base ? [base.id] : []))];
      return Object.assign(JSON.parse(JSON.stringify(out)), { refs });
    } catch (e) { return err(e); }
  },
};

// ---------- 草稿改了什麼、有什麼影響 ----------
/** 持有 1–10 年每一年解約：原版、草稿被扣的錢與每年持有成本（同 PositionCore.evaluate 的草稿試算） */
function everyYear(base, draft, sc, m) {
  const P = PC(), at = (d, N) => { const s2 = { ...sc, hold: N, fx: m.fx }, set = P.val(d.cells.currencies) || []; return P.costOf({ fees: d.fees, surrender: P.val(d.cells.surrender_by_year), currencies: set.length ? set : [s2.currency], hold: d.hold, as_of: d.as_of, product_type: d.product_type }, s2); };
  const out = {};
  for (let N = 1; N <= 10; N++) {
    const a = at(base, N), b = at(draft, N); if (!a.computable || !b.computable || !a.riy || !b.riy) continue;
    const x = a.cost_amount[N], y = b.cost_amount[N], d = Math.round(y) - Math.round(x), sg = d > 0 ? "+" : d < 0 ? "-" : "", tw = b.currency !== sc.currency && b.premium ? (v) => (v / b.premium) * sc.premium : null;
    out[`持有${N}年`] = { 原版: fmt(x), 草稿: fmt(y), 差: sg + fmt(Math.abs(d)), ...(tw ? { [`差_${sc.currency}`]: sg + fmt(Math.abs(tw(y - x))) } : {}), 每年持有成本: { 原版: +(a.riy[N] * 100).toFixed(2), 草稿: +(b.riy[N] * 100).toFixed(2) } };
  }
  return out;
}
const flatPatch = (p) => Object.entries(p || {}).flatMap(([k, v]) => (k === "rules" && v && typeof v === "object" ? Object.keys(v).map((rk) => "rules." + rk) : [k]));
const TIER = { low: "低", mid: "中（費用表、說明書範例與試算要重算）", high: "高（說明書、試算與送審方式都要重做）", never: "不主動建議修改" };
// 改了這一項，要一起看哪些法規檢核（規則的條文名稱或說明裡有這些字）
const RULE_WORDS = { loan_ratio: /借款/, loan_notice_pct: /借款/, surrender_by_year: /解約/, premium_load_pct: /保費費用|附加費用|五類費用/, premium_load_tiers: /保費費用|附加費用|五類費用/, acct_fee_by_year: /管理費|五類費用/, maint_fee: /維護費|五類費用/, bonus: /加值/, gmdb_va: /保證/, "rules.cooling_off_days": /撤銷/, vul_paid_minus_withdrawn_floor: /身故|最低比率/, annuity_start_year: /年金開始/, annuity_default_age: /年金開始/, currencies: /外幣|新臺幣/, issue_age_max: /年齡/ };
const RESULT = { triggered: "觸發", no_data: "缺資料、還不能檢核", not_triggered: "檢核過、沒觸發" };
const BETTER = { higher_is_better: "越高對保戶越好", lower_is_better: "越低對保戶越好" };
// 改這一項在設計上的取捨（一般的商品設計考量，不含數字）
const TRADE = {
  loan_ratio: "借款成數提高，保戶可借的額度變多、資金調度更有彈性；公司的保單放款部位變大，借款本息接近帳戶價值時的通知與停效處理要跟著看。",
  surrender_by_year: "解約費用收的年數變短或費率變低，早期解約對保戶比較便宜；公司用解約費用回收前期成本（佣金、通路費用）的期間跟著變短。",
  premium_load_pct: "保費費用率提高，一開始投入帳戶的錢變少，短期與長期持有的費用都增加；降低則相反，前期成本要從其他費用回收。",
  premium_load_tiers: "保費費用率提高，一開始投入帳戶的錢變少，短期與長期持有的費用都增加；降低則相反，前期成本要從其他費用回收。",
  acct_fee_by_year: "帳戶管理費每月從帳戶價值扣，持有越久累積越多，對長期持有的費用影響最大。",
  maint_fee: "保單維護費是固定金額，保費越小占比越高；免收門檻會影響小額保單的費用。",
  bonus: "加值給付讓長期持有的費用率下降；給付的錢多半來自商品收的其他費用，條款要寫明來源。",
  gmdb_va: "加最低身故保證，保戶多一層保障；公司要收保證費用、準備保證的成本，送審方式也不同。",
};
/** 草稿跟原版比改了哪幾項：[{ key, label, from, to }]（值用商品開發分頁的寫法） */
export function changesOf(state) {
  const { base, draft } = draftOf(state);
  return flatPatch(state.patch).map((k) => ({ key: k, label: keyLabel(k), from: keyShow(k, currentOf(base, k)), to: keyShow(k, currentOf(draft, k)) })).filter((c) => c.from !== c.to);
}
const countsOf = (x) => { const p = x && (x.peers.position || x.peers.position_few); return p ? { 高於: p.below, 相同: p.equal, 低於: p.above } : null; };
const said = (c) => (c ? `比 ${c.高於} 個系列高、跟 ${c.相同} 個一樣、比 ${c.低於} 個低` : null);
export const draft_impact = {
  name: "draft_impact", readOnly: true, maxChars: 14000,
  description: "商品開發分頁：使用者的草稿跟原版（起點商品）比改了哪幾項（原版 → 草稿），以及影響：每一項在競品裡的位置怎麼變（有值幾個、最低／中位數／最高／中間一半、改前改後高於／相同／低於幾個、越高或越低對保戶越好）、費用試算怎麼變（持有 1／3／5／10 年後解約的每年持有成本與費用金額，原版 → 草稿）、法規檢核（新觸發、解除、跟這幾項有關的規則與還缺的資料）、最接近的競品怎麼變、改動成本、連帶要看的規格。全部由程式算，跟畫面同一套。問「我改的會有什麼影響」「這樣改好不好」時先呼叫。",
  schema: { type: "object", additionalProperties: false, properties: { year: { type: "integer", minimum: 1, maximum: 10, description: "使用者問第幾年解約時帶這個年數，費用另外算這一年" } } },
  run(a, ctx) {
    try {
      const st0 = ctx && ctx.draft, st = st0 && a && a.year ? { ...st0, scenario: { ...(st0.scenario || {}), hold: a.year } } : st0;
      if (!st || (!st.base_id && !st.type)) return { error: "沒有草稿的修改（使用者不在商品開發分頁，或草稿的修改沒有送來）", refs: [] };
      const m = market(), P = PC(), sc0 = scenarioOf(st), sc = { ...sc0, premium: sc0.premium || 1500000 }, { base, draft } = draftOf(st), baseRec = st.base_id && m.byId.get(st.base_id);
      const changes = changesOf(st);
      const start = baseRec ? shortOf(products().find((p) => p.id === baseRec.id) || baseRec) : `空白草稿（${P.TYPES[draft.product_type]}）`;
      if (!changes.length) return { start, changes: [], note: "草稿跟原版一樣，沒有改", refs: ["D0"] };
      const im = P.impact(m, base, draft, sc), A = im.after, B = im.before, cur = A.side.currency, F = (k) => P.FIELDS.find((f) => f.key === k);
      const fieldPos = (k) => {
        const f = F(k), xa = A.fields.find((x) => x.key === k), xb = B.fields.find((x) => x.key === k); if (!f || !xa) return null;
        const s = xa.peers, v = (x) => show(f, x, cur), ca = countsOf(xa), cb = countsOf(xb);
        const mk = f.kind === "number" ? { series: s.n, known: s.n_known, [/^riy/.test(k) ? "cannot_compute" : "not_stated"]: s.n - s.n_known, ...(s.min != null ? { lowest: v(s.min), median: v(s.median), highest: v(s.max) } : {}), ...(s.q1 != null ? { middle_half: `${v(s.q1)} – ${v(s.q3)}` } : {}) }
          : f.kind === "binary" ? { series: s.n, 有: s.yes, 無: s.no, 未載明: s.unknown } : { series: s.n };
        return { field: k === "riy10" ? `每年持有成本（持有 ${A.cost.hold || P.holdOf(sc)} 年後解約）` : labelOf(f), from: xb ? v(xb.draft) ?? "空白" : null, to: v(xa.draft) ?? "空白", ...(BETTER[f.better] ? { better: BETTER[f.better] } : {}), market: mk,
          ...(cb ? { before: cb } : {}), ...(ca ? { after: ca } : {}), ...(cb || ca ? { meaning: [cb && `原版${said(cb)}`, ca && `草稿${said(ca)}`].filter(Boolean).join("；") } : {}) };
      };
      const moved = im.fields.filter((x) => !/^riy/.test(x.key)).map((x) => fieldPos(x.key)).filter(Boolean);
      const keys = changes.map((c) => c.key), words = keys.map((k) => RULE_WORDS[k]).filter(Boolean);
      const related = (A.rules ? A.rules.results : []).filter((x) => words.some((re) => re.test(x.article + x.message))).map((x) => ({ id: x.id, article: x.article, result: RESULT[x.result] || x.result, message: x.message, ...(x.need && x.need.length ? { need: x.need } : {}), verified: x.verified === true }));
      const pct2 = (x) => (x == null ? null : +(x * 100).toFixed(2));
      const cost = im.cost.riy ? { trial: `躉繳 ${im.cost.currency} ${fmt(A.cost.premium)}${im.cost.currency !== sc.currency ? `（${sc.currency} ${fmt(sc.premium)} 換算）` : ""}、帳戶 ${+((im.cost.r || 0) * 100).toFixed(4)}% 報酬`, label: A.cost.label,
        per_year_pct: Object.fromEntries(Object.entries(im.cost.riy).map(([y, x]) => [`持有${y}年`, { 原版: pct2(x.from), 草稿: pct2(x.to), 差: +(pct2(x.to) - pct2(x.from)).toFixed(2) }])),
        amount: Object.fromEntries(Object.entries(im.cost.amount).map(([y, x]) => { const d = x.to - x.from, tw = im.cost.currency !== sc.currency && A.cost.premium ? (v) => v / A.cost.premium * sc.premium : null;
          return [`持有${y}年`, { 原版: fmt(x.from), 草稿: fmt(x.to), 差: (d > 0 ? "+" : d < 0 ? "-" : "") + fmt(Math.abs(d)), ...(tw ? { [`差_${sc.currency}`]: (d > 0 ? "+" : d < 0 ? "-" : "") + fmt(Math.abs(tw(d))) } : {}) }]; })),
        every_year: everyYear(base, draft, sc, m),
        amount_note: "金額＝躉繳保費 − 第 N 年末解約拿回的錢（這段期間被扣掉的費用合計）；差是草稿減原版，負的表示客戶少付", currency: im.cost.currency, home_currency: sc.currency, market: fieldPos("riy10") }
        : { cannot: true, before: B.cost.missing_labels || null, after: A.cost.missing_labels || null };
      const sim = (r) => r.similar.list.map((x) => ({ name: x.name, similarity_pct: Math.round((1 - x.distance) * 100) }));
      const out = { start, type: A.type_name, as_of: A.as_of, series: A.market.peers, scope: `${A.type_name}的競品 ${A.market.peers} 個系列（法巴以外；不含起點那個系列；銀行上架或近 ${P.CONFIG.recent_years} 年有核備）`,
        changes: changes.map((c) => ({ ...c, cost_to_change: TIER[tierOf(c.key)] || null, in_market: Boolean(F(c.key) || ({ surrender_by_year: 1, acct_fee_by_year: 1, premium_load_pct: 1, premium_load_tiers: 1 })[c.key]) })),
        market: moved, cost,
        rules: { new: im.rules.new.map((x) => ({ id: x.id, article: x.article, message: x.message })), cleared: im.rules.cleared.map((x) => ({ id: x.id, article: x.article, message: x.message })), related },
        similar: { before: sim(B), after: sim(A) }, links: linksFor(keys), ...(keys.some((k) => TRADE[k]) ? { trade_offs: Object.fromEntries(keys.filter((k) => TRADE[k]).map((k) => [keyLabel(k), TRADE[k]])) } : {}), not_counted: "試算不含投資標的淨值內含的費用、保險成本與身故保證費用" };
      const refs = ["D0", ...new Set([...out.rules.new, ...out.rules.cleared, ...related].map((x) => x.id)), ...new Set([...B.similar.list, ...A.similar.list].map((x) => x.id))];
      return Object.assign(JSON.parse(JSON.stringify(out)), { refs: [...new Set(refs)] });
    } catch (e) { return err(e); }
  },
};
// ---------- 問改動的影響：先回答問的那一件事（F132，2026-12-16 使用者要求：第一句就回答問題，再說理由，跟問題無關的不寫） ----------
const CN_Y = { 一: 1, 二: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
/** 問題裡的第幾年（1–10），沒有回 null */
export function yearIn(q) {
  const m = String(q || "").normalize("NFKC").match(/(?:第|持有|滿|放)\s*(10|[1-9]|十|[一二兩三四五六七八九])\s*(?:個保單)?年|(10|[1-9]|十|[一二兩三四五六七八九])\s*年(?:後|內|末)?(?:就)?解約/);
  const v = m && (m[1] || m[2]), n = v == null ? null : CN_Y[v] || +v;
  return n >= 1 && n <= 10 ? n : null;
}
const TOPIC = { money: /多少錢|少付|多付|少繳|多繳|省|便宜|貴|拿回|領回|損失|划算|差多少|扣|費用率|費用會|花多少/, market: /市場|競品|同業|排名|位置|中位數|最高|最低|別家|其他公司/, rules: /法規|檢核|規定|送審|示範條款|違反|觸發/, similar: /最接近|相似|最像|像哪/, trade: /取捨|好處|壞處|代價|優缺點|好不好|值不值|對保戶|對公司/, effort: /改動成本|要改哪些|文件|說明書|工作量|麻煩/ };
const COST_KEYS = ["premium_load_pct", "premium_load_tiers", "acct_fee_by_year", "surrender_by_year", "maint_fee", "maint_fee_waiver", "bonus"];
/** 第 n 年的費用為什麼變：每一項費用修改在這一年的值 */
function costWhy(st, n, r) {
  const { base, draft } = draftOf(st), out = [], cost = r.changes.filter((c) => COST_KEYS.includes(c.key)), other = r.changes.filter((c) => !COST_KEYS.includes(c.key));
  for (const c of cost) {
    if (c.key === "surrender_by_year") { const a = (currentOf(base, c.key) || [])[n - 1] || 0, b = (currentOf(draft, c.key) || [])[n - 1] || 0, k = (currentOf(draft, c.key) || []).map((x) => x > 0).lastIndexOf(true) + 1; out.push(a === b ? `第 ${n} 年的解約費率沒變（${b}%），改的是其他年度` : `第 ${n} 年的解約費率原版 ${a}%、草稿 ${b}%${!b && k ? `（草稿的解約費用只收 ${k} 年）` : ""}`); }
    else out.push(`${c.label} ${c.from} → ${c.to}`);
  }
  return { cost: out, other: other.map((c) => c.label) };
}
const sign = (s) => String(s).replace(/^[+-]/, "");
function moneyAnswer(r, st, n) {
  const c = r.cost, a = c.every_year && c.every_year[`持有${n}年`];
  if (!a) return [`草稿無法試算第 ${n} 年解約的費用${c.after && c.after.length ? `：缺${c.after.join("、")}` : ""}。`];
  const tw = a[`差_${c.home_currency}`], cur = c.currency, why = costWhy(st, n, r), p = a.每年持有成本;
  const first = a.差 === "0" ? `第 ${n} 年末解約，客戶付的費用不變：原版、草稿都是 ${cur} ${a.草稿}。` : `第 ${n} 年末解約，客戶${a.差.startsWith("-") ? "少付" : "多付"} ${cur} ${sign(a.差)}${tw ? `（約 ${c.home_currency} ${sign(tw)}）` : ""}：原版這段期間被扣 ${cur} ${a.原版}，草稿 ${cur} ${a.草稿}。`;
  return [first,
    `原因：${why.cost.length ? why.cost.join("；") : "這次沒有改費用"}；換算成每年持有成本是 ${p.原版}% → ${p.草稿}%。${why.other.length ? `${why.other.join("、")}的修改不影響這個試算。` : ""}`,
    `試算條件：${c.trial}、第 ${n} 年末解約；不含投資標的淨值內含的費用、保險成本與身故保證費用。`];
}
/** 沒問第幾年：持有 1–10 年哪幾年的費用變了 */
function moneyAll(r, st) {
  const c = r.cost, ys = Object.entries(c.every_year || {}).map(([y, a]) => [+y.replace(/\D/g, ""), a]), moved = ys.filter(([, a]) => a.差 !== "0"), same = ys.filter(([, a]) => a.差 === "0").map(([y]) => y), cur = c.currency;
  const span = (l) => l.reduce((g, y) => { const last = g[g.length - 1]; if (last && y === last[1] + 1) last[1] = y; else g.push([y, y]); return g; }, []).map(([a, b]) => (b - a >= 2 ? `${a}–${b}` : a === b ? `${a}` : `${a}、${b}`)).join("、");
  if (!ys.length) return [`草稿無法試算費用${c.after && c.after.length ? `：缺${c.after.join("、")}` : ""}。`];
  if (!moved.length) return [`費用不變：持有 1–10 年任何一年解約，原版跟草稿被扣的錢都一樣。`, `試算條件：${c.trial}。`];
  const each = moved.map(([y, a]) => { const tw = a[`差_${c.home_currency}`]; return `持有 ${y} 年解約${a.差.startsWith("-") ? "少付" : "多付"} ${cur} ${sign(a.差)}${tw ? `（約 ${c.home_currency} ${sign(tw)}）` : ""}`; });
  const why = moved.map(([y]) => costWhy(st, y, r).cost.join("；")), other = costWhy(st, moved[0][0], r).other;
  return [`${each.join("、")}${same.length ? `；持有 ${span(same)} 年解約不變` : ""}。`,
    `原因：${[...new Set(why)].join("；")}；每年持有成本 ${moved.map(([y, a]) => `持有 ${y} 年 ${a.每年持有成本.原版}% → ${a.每年持有成本.草稿}%`).join("、")}。${other.length ? `${other.join("、")}的修改不影響費用。` : ""}`,
    `試算條件：${c.trial}；不含投資標的淨值內含的費用、保險成本與身故保證費用。`];
}
const posWord = (x, known) => (!x ? "" : x.高於 === 0 && x.相同 === 0 ? `比 ${known} 個都低` : x.低於 === 0 && x.相同 === 0 ? `比 ${known} 個都高` : `比 ${x.高於} 個高、跟 ${x.相同} 個一樣、比 ${x.低於} 個低`);
const marketLine = (x) => `${x.field} ${x.from} → ${x.to}：在有值的 ${x.market.known ?? x.market.series} 個競品系列裡，原版${posWord(x.before, x.market.known)}，草稿${posWord(x.after, x.market.known)}${x.market.median ? `（中位數 ${x.market.median}）` : ""}${x.better ? `；${x.better}` : ""}。`;
const rulesLines = (r) => { const rl = r.rules, msg = (x) => x.message.replace(/。$/, ""); return [...rl.new.map((x) => `新觸發 ${x.article}：${msg(x)}。`), ...rl.cleared.map((x) => `不再觸發 ${x.article}：${msg(x)}。`), ...rl.related.filter((x) => x.result !== "觸發" && x.need).map((x) => `${x.article}還不能檢核，缺${x.need.join("、")}。`)]; };
/** 問改動的影響：第一句回答問的事，再說理由；沒問到的不寫。問得籠統（「會有什麼影響」）時先給一句總結，再列細節 */
export function impactAnswer(q, st) {
  const n = yearIn(q), r = draft_impact.run(n ? { year: n } : {}, { draft: st });
  if (r.error || !r.changes.length) return impactText(r);
  const t = Object.keys(TOPIC).filter((k) => TOPIC[k].test(q)), L = [];
  if (!t.includes("money") && (n || (/費用|成本/.test(q) && !t.length))) t.push("money");
  // 問題點名了某一欄（「借款成數排第幾」）：市場位置只回那一欄
  const named = r.market.filter((x) => [x.field, x.field.replace(/^(保單|每年)/, ""), ...x.field.split(/收取|（/)].some((w) => w.length >= 2 && q.includes(w)));
  if (named.length) r.market = named;
  if (!t.length) {   // 籠統的問題：一句總結，再列細節
    const c = r.cost, moved = Object.entries(c.every_year || {}).filter(([, x]) => x.差 !== "0"), nr = r.rules.new.length;
    const head = [moved.length ? `持有 ${moved.map(([y]) => y.replace(/\D/g, "")).join("、")} 年解約的費用會變（${moved.map(([y, x]) => `持有 ${y.replace(/\D/g, "")} 年${x.差.startsWith("-") ? "少付" : "多付"} ${c.currency} ${sign(x.差)}，每年持有成本 ${x.每年持有成本.原版}% → ${x.每年持有成本.草稿}%`).join("；")}），其他年數不變` : c.every_year ? "費用試算不變" : "",
      ...r.market.map((x) => `${x.field}變成${posWord(x.after, x.market.known) ? `在競品裡${posWord(x.after, x.market.known)}` : x.to}`), nr ? `法規檢核新觸發 ${nr} 條` : "法規檢核沒有新觸發"].filter(Boolean);
    return [`主要影響：${head.join("；")}。`, "", impactText(r)].join("\n");
  }
  const N = n || (r.cost.per_year_pct ? +Object.keys(r.cost.per_year_pct).map((y) => +y.replace(/\D/g, "")).sort((a, b) => b - a)[0] : 10);
  if (t.includes("money")) L.push(...(n || !r.cost.per_year_pct ? moneyAnswer(r, st, N) : moneyAll(r, st)));
  if (t.includes("market")) { L.push(...(r.market.length ? r.market.map(marketLine) : ["這次改的欄位在市場位置那一欄沒有可比的資料。"])); L.push(`（範圍：${r.scope}；資料日期 ${r.as_of}）`); }
  if (t.includes("rules")) { const x = rulesLines(r); L.push(r.rules.new.length ? x[0] : "這次的修改沒有讓法規檢核新觸發任何規則。", ...x.slice(r.rules.new.length ? 1 : 0)); }
  if (t.includes("similar")) { const nb = r.similar.before.map((x) => x.name), na = r.similar.after.map((x) => x.name), add = na.filter((x) => !nb.includes(x)), gone = nb.filter((x) => !na.includes(x)); L.push(add.length || gone.length ? `最接近的競品變了：${add.length ? `多了${add.join("、")}` : ""}${add.length && gone.length ? "；" : ""}${gone.length ? `少了${gone.join("、")}` : ""}。` : `最接近的競品沒變：${na.join("、")}。`); }
  if (t.includes("trade")) L.push(r.trade_offs ? Object.values(r.trade_offs).join("") : "網站沒有這幾項改動的取捨說明。");
  if (t.includes("effort")) L.push(...r.changes.filter((x) => x.cost_to_change).map((x) => `${x.label}：改動成本${x.cost_to_change}。`), ...r.links.map((l) => `改${keyLabel(l.when)}要一起看${l.look.filter((x) => !/^R\d+$/.test(x)).join("、")}：${l.note.replace(/\bR\d+[：:、，]?\s*/g, "")}。`));
  return L.join("\n");
}

/** draft_impact 的結果寫成一段話（沒有白名單供應商時小助手直接回這段，不經模型；數字全部照結果抄） */
export function impactText(r) {
  if (!r || r.error) return r && r.error ? r.error : "";
  if (!r.changes.length) return `草稿跟原版（${r.start}）一樣，還沒有改。`;
  const L = [`草稿跟原版（${r.start}）比，改了 ${r.changes.length} 項：${r.changes.map((c) => `${c.label} ${c.from} → ${c.to}`).join("；")}。`];
  const c = r.cost;
  if (c.per_year_pct) {
    const ys = Object.entries(c.per_year_pct), moved = ys.filter(([, x]) => x.差 !== 0);
    L.push(`\n費用（${c.trial}，持有 N 年後解約的每年持有成本）：${moved.length ? ys.map(([y, x]) => `${y.replace("持有", "持有 ").replace("年", " 年")} ${x.原版}% → ${x.草稿}%`).join("、") : `每年持有成本不變（${ys.map(([y, x]) => `${y.replace("持有", "持有 ").replace("年", " 年")} ${x.草稿}%`).join("、")}）`}。`);
    const cm = c.market, cheap = (x) => `${x.高於} 個比它便宜、${x.相同} 個一樣、${x.低於} 個比它貴`;
    if (cm && cm.after) L.push(cm.from === cm.to ? `${cm.field}沒變（${cm.to}），在可以試算的 ${cm.market.known} 個競品系列裡位置不變：${cheap(cm.after)}（中位數 ${cm.market.median}）。` : `${cm.field} ${cm.from} → ${cm.to}，在可以試算的 ${cm.market.known} 個競品系列裡，原版 ${cheap(cm.before)}；草稿 ${cheap(cm.after)}（中位數 ${cm.market.median}）。`);
  } else L.push(`\n費用：草稿無法試算${c.after && c.after.length ? `（缺${c.after.join("、")}）` : ""}。`);
  if (r.market.length) {
    L.push(`\n市場位置（${r.type}競品 ${r.series} 個系列，資料日期 ${r.as_of}）：`);
    for (const x of r.market) {
      const mk = x.market, rng = mk.lowest != null ? `有值的 ${mk.known} 個裡最低 ${mk.lowest}、中位數 ${mk.median}、最高 ${mk.highest}` : mk.有 != null ? `有 ${mk.有} 個、無 ${mk.無} 個、未載明 ${mk.未載明} 個` : "";
      L.push(`・${x.field} ${x.from} → ${x.to}：${[rng, x.meaning, x.better].filter(Boolean).join("；")}。`);
    }
  }
  const rl = r.rules, msg = (x) => x.message.replace(/。$/, ""), rs = [...rl.new.map((x) => `新觸發 ${x.article}：${msg(x)}`), ...rl.cleared.map((x) => `不再觸發 ${x.article}：${msg(x)}`), ...rl.related.filter((x) => x.result !== "觸發").map((x) => `${x.article}（${x.result}${x.need ? `，缺${x.need.join("、")}` : ""}）`)];
  L.push(`\n法規檢核：${rs.length ? rs.join("；") : "這次的修改沒有讓任何規則新觸發或解除"}。`);
  const nb = r.similar.before.map((x) => x.name), na = r.similar.after.map((x) => x.name), add = na.filter((n) => !nb.includes(n)), gone = nb.filter((n) => !na.includes(n));
  if (add.length || gone.length) L.push(`\n最接近的競品：${add.length ? `多了${add.join("、")}` : ""}${add.length && gone.length ? "；" : ""}${gone.length ? `少了${gone.join("、")}` : ""}。`);
  if (r.trade_offs) L.push(`\n設計上的取捨：${Object.values(r.trade_offs).join("")}`);
  const tiers = r.changes.filter((x) => x.cost_to_change).map((x) => `${x.label} ${x.cost_to_change}`);
  if (tiers.length) L.push(`\n改動成本（文件、試算要跟著改的程度）：${tiers.join("；")}。`);
  for (const l of r.links) L.push(`改${keyLabel(l.when)}要一起看${l.look.filter((x) => !/^R\d+$/.test(x)).join("、")}：${l.note.replace(/\bR\d+[：:、，]?\s*/g, "")}。`);
  L.push(`試算${r.not_counted.replace("試算", "")}。`);
  return L.join("\n");   // 段落之間空一行（對話框是 white-space: pre-line）
}

export default [number_method, table_cell, market_position, draft_impact];
