/* agent/tools/numbers.js — 網站上的數字怎麼算（小助手回答「這個數字怎麼來的」，F66）。全部唯讀、由程式算，跟畫面同一套程式。
 *   number_method：網站上每一種算出來的數字的算法（名稱對到 METHODS；常數從 PositionCore.CONFIG、CompareCore.FORMULAS 讀，改設定時說明跟著變）。
 *   table_cell：比較表一格的來龍去脈：原始值、顯示值、取位規則、算式（formula）、出處（文件、頁碼、原文）、最好／最差、跟基準比。
 *   market_position：商品開發分頁「市場位置」那一欄：全距（最低、最高是哪幾張）、中位數、中間一半、高於／相同／低於、條款未載明的有幾個、各系列的值；
 *     每年費用率另外拆項（同 fee_cost 的 costParts），說明最低、最高那幾張是哪一項造成的。草稿的修改（patch）不送進來（R24：草稿只走白名單供應商），
 *     只用起點商品、險種、試算保費與幣別重算；草稿改過時不給草稿本身的值。 */
import "../../js/decimal-rules.js";
import "../../js/compare-core.js";
import { site, docs } from "../../api/_agent/data.js";
import { market, PC } from "../../api/_agent/position.js";
import { costParts, shortOf } from "./compare.js";

const CC = globalThis.CompareCore;
const products = () => site().products;
const err = (e) => ({ error: e.message || String(e), refs: [] });
const fmt = (n) => Math.round(n).toLocaleString("en-US");

// ---------- 算法說明 ----------
/** 每一種數字：names 使用者可能的叫法（第一個是畫面上的名稱）、where 在哪裡看得到、how 怎麼算（由程式常數組成） */
export function methods() {
  const C = PC().CONFIG, R = C.riy, [t1, t2, t3] = C.min_n_tiers, F = CC.FORMULAS, W = C.group_weights;
  return [
    { names: ["每年費用率", "標準化費用", "費用率", "RIY", "每年費用率（10 年）", "每年費用率（1 年）"], where: "商品開發分頁「費用」第一列、市場位置；小助手的費用試算（fee_cost）",
      how: `同一套標準化試算：躉繳一筆保費（商品開發分頁用畫面上方的試算保費與幣別，預設 TWD 1,500,000；商品沒有這個幣別時先換成美元或它有的幣別，依網站的匯率），帳戶毛報酬 ${R.r * 100}%，持有 N 年、在第 N 保單年度末解約（N＝${R.curve.join("、")}），逐月模擬：每個保單週月日先扣保費費用、保單維護費、帳戶管理費（帳戶價值 × 每月費率），再成長；解約時再扣解約費用（帳戶價值 × 當年度解約費率）；有載明費率的加值給付加回帳戶。每年費用率＝1 −（第 N 年末解約金 ÷ 保費）^(1/N)，意思是持有 N 年、平均每年被這些費用吃掉幾 %，不是那一年收的費率。只算條款費用表寫的費用；不含投資標的淨值內含的費用（基金經理費、類全委帳戶管理費、通路服務費）、保險成本、身故保證費用、匯率變動。條款沒寫某項費用的商品不試算（畫面寫「無法試算」）；例外是說明書 0% 報酬的範例驗算確認那項費用沒收（R22），才當 0。` },
    { names: ["負的每年費用率", "費用率是負的", "負值", "負數"], where: "每年費用率、市場全距",
      how: "每年費用率是負的，表示持有 N 年後的解約金比保費還多：0% 報酬下錢只會被費用扣少，會變多只有加值給付（例如每個保單週年日給前 12 個月平均帳戶價值的某個 %）。加值給付比保費費用、帳戶管理費、保單維護費、解約費用加起來還多時就是負的。哪一張、哪一項造成的，用 market_position（商品開發分頁）或 fee_cost 的 parts 看；加值給付在 parts 裡是負的。加值給付的錢通常也來自商品收的費用，原文寫在條款的加值給付條。" },
    { names: ["加值給付", "加值給付金", "回饋金"], where: "每年費用率的試算、比較表「保障與給付」",
      how: "試算只算條款寫了費率的加值給付：avg_av 型＝第幾個保單週年日起，每個週年日給前 12 個月（扣費後）帳戶價值平均 × 費率；month_av 型＝第幾個週年日起每個週月日給前一個月帳戶價值 × 費率；fixed 型＝某個週年日依平均帳戶價值的門檻給固定金額。週年日給的算在下一年度，所以第 N 年末解約拿不到第 N 個週年日那一筆。只寫「有」、沒有費率的不計入（畫面的圓框 i 會寫「加值給付沒有載明費率，未計入」）。" },
    { names: ["市場全距", "全距", "變額年金險類市場全距", "變額萬能險類市場全距", "變額壽險險類市場全距"], where: "商品開發分頁「市場位置」那一欄，滑鼠移到長條上出現",
      how: `同險種競品系列裡，這一欄有值的最低到最高（含兩端）。競品＝法巴以外的公司；同一家、同險種、名稱只差幣別或甲乙型的商品算同一個系列，系列用跟草稿同幣別、最近核備的那張代表；費用用系列裡第一張算得出來的。只看寬口徑：銀行上架清單上有的（S1），或最近 ${C.recent_years} 年內有核備的（S2）；草稿起點那個系列不算。金額欄（保單維護費、最低保費）只跟同幣別的比。最低、最高是哪一張，用 market_position 查。` },
    { names: ["最低", "最高", "中位數", "中間一半"], where: "點市場位置那一格打開的視窗",
      how: `都是同一群競品系列裡、這一欄有值的那些：有值的系列 ${t1} 個以上才算最低、中位數、最高；${t3} 個以上才算中間一半（第 25 到第 75 百分位）。百分位用 Excel PERCENTILE.INC 的算法（排序後線性內插）。有值的不到 ${t2} 個時，改成逐一列出每個系列的值，長條只畫高於／相同／低於。` },
    { names: ["高於", "相同", "低於", "市場位置", "高於 n", "低於 n"], where: "商品開發分頁「市場位置」的長條",
      how: "從草稿看出去：「高於 32」＝草稿的值比 32 個競品系列高（費用欄位高＝比較貴）；「相同」＝數值一樣（只容許電腦計算的極小誤差）；「低於」＝草稿比它們低。只算這一欄有值的系列；沒值的另外算在「無法試算」或「條款未載明」。" },
    { names: ["各公司中位數", "各系列"], where: "點市場位置那一格打開的視窗",
      how: `有值的系列 ${t2} 個以上：每家公司自己那幾個系列的中位數，由低到高排；不到 ${t2} 個：逐一列出每個系列（公司｜商品名稱）的值。` },
    { names: ["無法試算", "條款未載明", "條款未載明 n 個系列", "資料不足"], where: "市場位置的視窗、每年費用率那一格",
      how: "市場位置視窗裡「無法試算 n 個系列」（每年費用率）或「條款未載明 n 個系列」（其他欄位）＝同險種競品系列裡，這一欄算不出來或文件沒寫的有幾個，後面依公司分。每年費用率算不出來的原因寫在圓框 i：缺保費費用率、帳戶管理費、保單維護費、解約費用其中哪幾項（條款費用表沒寫、說明書範例也驗不出來），或費用表跟說明書的級距不一致、等商品端確認。不會把沒寫的當 0。" },
    { names: ["保費費用率", "保費費用率（最高一級）", "前收費用"], where: "商品開發分頁「費用」",
      how: "草稿那一欄：保費費用率有分級時寫最低到最高（例如 1–3%），試算時用試算保費落在的那一級。市場位置比的是每個系列的最高一級（通常是保費最低那一級）。" },
    { names: ["帳戶管理費（10 年合計）", "帳戶管理費", "帳管"], where: "商品開發分頁「費用」",
      how: "條款寫的是每月按帳戶價值收幾 %（可能逐年不同）；這一列是前 10 年每月費率加總 × 12，例如每月 0.1% 收 5 年＝6%。只是費率加總，不是收了多少錢；實際被吃掉多少看每年費用率。" },
    { names: ["解約費用（第 1 年）", "解約費用收取年數", "解約費用收幾年", "解約費率"], where: "商品開發分頁「費用」、比較表「解約與提領」",
      how: `第 1 年＝第 1 保單年度解約要扣帳戶價值的幾 %；收取年數＝解約費率大於 0 的最後一個保單年度（${F.surrender_schedule}）。` },
    { names: ["保單維護費（每月）", "保單維護費", "維護費"], where: "商品開發分頁「費用」、比較表「費用」",
      how: "條款寫的每月固定金額（依幣別）；保費或帳戶價值到某個門檻免收的，試算時照試算保費判斷。市場位置只跟同幣別的系列比。" },
    { names: ["最接近的競品", "相似商品", "顯示相似商品"], where: "商品開發分頁打開「顯示相似商品」",
      how: `用改良的 Gower 距離挑最像的 ${C.nearest} 個競品系列：費用、保證與給付、幣別、其他四組各占 ${W.cost * 100}%（組內每個欄位平分）；數字欄先換成在市場裡的排名位置（0 到 1）再相減，類別欄一樣算 0、不一樣算 1，幣別這種集合用 Jaccard 距離；只算兩邊都有值的欄位，兩邊都有值的權重要占 ${C.gower_min_coverage * 100}% 以上才列入。距離小的在前。` },
    { names: ["法規", "新觸發的法規", "觸發的規則"], where: "商品開發分頁最下面「法規」、影響視窗",
      how: "程式依研究報告整理的規則表（R1–R54）逐條檢查草稿的規格與試算情境（年齡、保額、保費）：觸發／未觸發／缺資料，附條號與連結；條文還沒人工核對的規則只當提醒。不下「合不合法」的結論。" },
    { names: ["影響", "改了什麼", "市場位置（高於／相同／低於）"], where: "商品開發分頁改了格子之後的「影響」視窗",
      how: "同一個試算情境，改之前、改之後各算一次：改了哪些格子、每年費用率 1／3／5／10 年從多少變多少、哪些欄位的高於／相同／低於變了、新觸發與不再觸發的法規、最接近的競品換了誰。" },
    { names: ["尚缺 n 欄", "去填費用"], where: "商品開發分頁每年費用率那一格",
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
    { names: ["近 90 天競品新核准商品", "競品動態"], where: "首頁「競品動態」海報",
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
    { names: ["投資型商品供給", "銷售中投資型商品", "近 12 個月新核准"], where: "市場數據", how: "各公司官網條款列為銷售中的投資型商品張數；排名依銷售中張數由多到少；近 12 個月新核准＝核准日在一年內的張數。get_market_series 的 supply。" },
    { names: ["保費收入變動率", "13 個月繼續率", "繼續率", "排第"], where: "市場數據、競爭公司", how: "保險業公開資訊觀測站「壽險財務業務指標」：每家公司的值、在幾家中的排名與業界中位數都是公開資料，網站只排序與取位。get_market_series 的 peers。" },
    { names: ["宣告利率與美債利差", "利差"], where: "市場數據", how: "當月美元利變宣告利率的市場中位數 − 美國 10 年期公債殖利率（百分點，負的表示宣告利率比較低）。get_market_series 的 spread。" },
    { names: ["10 年減 2 年利差", "殖利率曲線"], where: "市場數據", how: "美國公債 10 年期殖利率 − 2 年期（百分點）；一年前也照同樣算。get_market_series 的 curve。" },
    { names: ["一個月升", "一年升", "一個月降", "一年降", "貶值", "升值"], where: "市場數據的總經卡片",
      how: "最新值 − 一個月前（或一年前）的值；美元兌新台幣另算變動 %＝（最新 − 一年前）÷ 一年前 × 100：數字變大＝一美元換到更多新台幣＝美元升值、新台幣貶值，網站寫成「新台幣貶值 x%」（x 就是這個變動 %）。回答時直接說「新台幣一年貶值 x%（美元兌新台幣從 a 到 b）」，不要說「美元兌新台幣是升值」。get_market_series 的 change_vs_1m、change_vs_1y、pct_change_vs_1y。" },
    { names: ["主要資產報酬與波動", "近一年報酬", "年化波動", "最大跌幅", "區間起點＝100"], where: "市場數據", how: "爬蟲用每日價格算好的近一年報酬、今年以來報酬、年化波動、一年最大跌幅；圖把每個資產換成區間第一個值＝100。get_market_series 的 assets。" },
    { names: ["免前置費用", "投資型條款機制", "免收前置費用", "前置費用中位數", "解約費用上限中位數"], where: "市場數據「投資型條款機制」",
      how: "每家公司資料庫裡的投資型商品：免收前置費用的占比（整數 %）、有提解／撥回、停利機制、加值給付的占比；前置費用與解約費用上限是有值的那些取中位數。" },
    { names: ["房貸借款人", "新承做房貸", "有房貸的人"], where: "市場數據", how: "金融聯合徵信中心公開資料：每個年齡層占新承做人數的比例、平均房貸金額、核貸成數，與存量借款人數。get_market_series 的 mortgage。" },
    { names: ["商品張數", "銀行通路", "近期情報"], where: "競爭公司", how: "資料庫裡這家公司各險種的商品張數；銀行通路＝上架銀行去重後的家數；近期情報＝提到這家公司的全部情報則數（沒有限定時間）；「近 90 天新核准」數的是狀態為「新上市」的商品。" },
    { names: ["新契約件數", "銷量趨勢"], where: "商品頁「銷量趨勢」", how: "這是模擬數據（畫面有標示），依商品編號產生的示範數字，不是真實銷量，不能引用。" },
    { names: ["費用試算", "fee_cost", "小助手的費用試算"], where: "小助手回答費用問題時",
      how: "跟商品開發分頁同一套每年費用率，但預設躉繳 USD 100,000（使用者給保費、幣別就用使用者的）；parts 是只收那一項時的每年費用率，加值給付是全部減掉沒有加值給付（負的）。各項之間會互相影響，加起來約等於全部。" },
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
  description: "網站上算出來的數字是怎麼算的（程式的算法，跟畫面同一套）：每年費用率（標準化費用）與它為什麼會是負的、加值給付怎麼算進去、市場全距、最低／中位數／最高／中間一半、高於／相同／低於、各公司中位數、無法試算、帳戶管理費（10 年合計）、解約費用收取年數、最接近的競品、法規、影響、帳戶價值 ÷ 已繳保費、第 1 年損耗、第 10 年解約金比值、最好／最差、取位、只顯示差異、小助手的費用試算；首頁海報、市場數據卡片（保費收入、外幣保單占比、投資型商品供給、同業排名、利差、殖利率曲線、匯率變動、資產報酬、房貸）、競爭公司、商品頁的數字。name 寫畫面上的名稱或使用者的說法；對不到時回所有可查的名稱。只說算法；某一張的數字用 table_cell（比較表）或 market_position（商品開發分頁）。",
  schema: { type: "object", additionalProperties: false, required: ["name"], properties: { name: { type: "string", maxLength: 200 } } },
  run({ name }) {
    const l = methodsIn(name);
    if (!l.length) return { error: "沒有這個名稱的算法", available: methods().map((m) => m.names[0]), refs: [] };
    return { methods: l.map((m) => ({ name: m.names[0], where: m.where, how: m.how })), refs: ["M-calc"] };
  },
};

// ---------- 比較表的一格 ----------
const pick = (o, ks) => Object.fromEntries(ks.filter((k) => o[k] != null && o[k] !== "").map((k) => [k, o[k]]));
export const table_cell = {
  name: "table_cell", readOnly: true, maxChars: 9000,
  description: "比較表某一列（field 寫畫面上的列名，例如「帳戶價值 ÷ 已繳保費」「解約費率」「保費費用」）在每張商品的來龍去脈：顯示值、原始值、算式（formula，程式算的列才有）、範例條件、逐年值、取位規則、出處（文件、頁碼、核准文號、原文）；加上這一列的最好、最差與跟基準比。使用者問「這個數字怎麼來的」「97.5% 是怎麼算的」「為什麼顯示 7%」時用。",
  schema: { type: "object", additionalProperties: false, required: ["ids", "field"], properties: { ids: { type: "array", minItems: 1, maxItems: CC.MAX, items: { type: "string" } }, field: { type: "string", maxLength: 40 } } },
  run({ ids, field }) {
    try {
      const have = ids.filter((id) => products().some((p) => p.id === id)), t = CC.build(products(), have.length >= 2 ? have : have.concat(have), { meta: site().meta, docs: docs() });
      const rows = t.groups.flatMap((g) => g.rows.map((r) => ({ g: g.label, r }))), f = norm(field);
      const hit = rows.find((x) => norm(x.r.label) === f) || rows.find((x) => norm(x.r.label).includes(f) || f.includes(norm(x.r.label)));
      if (!hit) return { error: "表上沒有這一列", fields: rows.map((x) => x.r.label), refs: [] };
      const { r } = hit, name = (id) => shortOf(products().find((p) => p.id === id) || { name: id });
      const cells = have.map((id) => {
        const c = r.cells[id] || {}, s = c.source || {};
        if (c.na) return { id, name: name(id), display: c.display || "不適用" };
        if (c.missing) return { id, name: name(id), display: c.display || CC.MISSING_TEXT, why: "條款、說明書與官網公告都沒有印出這個值，或兩份文件寫的不一樣；沒有推估" };
        return { id, name: name(id), display: c.display, value: c.value, ...pick(c, ["formula", "tag"]), ...(c.detail ? { detail: Object.fromEntries(c.detail) } : {}), ...(c.cells ? { by_year: Object.fromEntries(c.cells.map((x) => [`${x.scenario ? `報酬 ${x.scenario}・` : ""}第 ${x.year} 年`, x.display])) } : {}),
          ...(c.rounding && c.rounding.text ? { rounding: c.rounding.text } : c.rounding ? { rounding: `${c.rounding.method}到小數第 ${c.rounding.digits} 位` } : {}),
          source: pick(s, ["kind_label", "label", "page", "as_of", "filing", "excerpt"]) };
      });
      return { field: r.label, group: hit.g, better: { low: "越低越好", high: "越高越好", yes: "有比較好" }[r.better] || "不比高低", formula: (CC.FORMULAS[r.key] || null), best: r.best.map(name), worst: r.worst.map(name),
        vs_base: Object.fromEntries(Object.entries(r.vs_base || {}).map(([id, v]) => [name(id), { better: "比基準好", worse: "比基準差", same: "跟基準一樣" }[v]])), base: name(t.base_id), cells, refs: have };
    } catch (e) { return err(e); }
  },
};

// ---------- 商品開發分頁的市場位置 ----------
// 畫面上的名稱（js/position.js 的 LABEL 與 PositionCore.FIELDS）→ 欄位鍵
const PAGE_LABEL = { riy10: "每年費用率（10 年）", riy1: "每年費用率（1 年）", front_load_max: "保費費用率", acct_fee_total: "帳戶管理費（10 年合計）", surrender_y1: "解約費用（第 1 年）", surrender_years: "解約費用收取年數", maint_fee: "保單維護費（每月）", vul_paid_minus_withdrawn_floor: "身故給付不低於已繳保費", annuity_start_year: "最早開始領年金", issue_age_max: "最高投保年齡", free_switches: "每年免費轉換" };
const labelOf = (f) => PAGE_LABEL[f.key] || f.label;
export function fieldOf(text) {
  const t = norm(text), F = PC().FIELDS;
  const exact = F.find((f) => f.key === text || norm(labelOf(f)) === t || norm(f.label) === t);
  if (exact) return exact;
  if (/費用率|標準化費用|riy/i.test(t)) return F.find((f) => f.key === (/1年|第1年|一年/.test(t) ? "riy1" : "riy10"));
  return F.map((f) => [f, [labelOf(f), f.label].map(norm).filter((n) => t.includes(n) || n.includes(t)).sort((a, b) => b.length - a.length)[0]]).filter(([, n]) => n).sort((a, b) => b[1].length - a[1].length).map(([f]) => f)[0] || null;
}
const show = (f, v, cur) => (v == null ? null : f.unit === "ratio" ? (v * 100).toFixed(2) + "%" : f.unit === "%" ? +(+v).toFixed(3) + "%" : f.unit === "年" ? `${v} 年` : f.unit === "歲" ? `${v} 歲` : f.unit === "次" ? `${v} 次` : f.unit === "money" ? `${cur || ""} ${(+v).toLocaleString("en-US")}`.trim() : String(v));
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
  description: "商品開發分頁「市場位置」那一欄的數字是怎麼來的（程式重算，跟畫面同一套）：field 寫畫面上的列名（每年費用率（10 年）、保費費用率、帳戶管理費（10 年合計）、解約費用（第 1 年）、保單維護費（每月）、最高投保年齡…）。回比較範圍（競品幾個系列、不含法巴與起點那個系列）、有值幾個、條款未載明／無法試算幾個（依公司）、最低與最高是哪幾張、中位數、中間一半、各系列由低到高（太多時只給兩端各 5 個）、起點商品的值與高於／相同／低於。每年費用率另外給最低、最高那幾張的拆項（parts：只收那一項時的費用率，加值給付是負的）與用到的費率、頁碼。type、premium、currency、base 沒給時照使用者眼前的畫面。",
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
        field: f.key === "riy10" ? `每年費用率（${sc.hold} 年）` : labelOf(f), type: P.TYPES[type], as_of: r.as_of, trial: /^riy/.test(f.key) ? `躉繳 ${sc.currency} ${fmt(sc.premium)}、帳戶 ${+(sc.r * 100).toFixed(4)}% 報酬、第 ${f.key === "riy1" ? 1 : sc.hold} 年末解約` : undefined,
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

export default [number_method, table_cell, market_position];
