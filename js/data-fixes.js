/* js/data-fixes.js — 爬蟲資料的更正（F73）：real-data.js 是自動產生、不能手改，抽錯的值在這裡改。
 * 網頁在 real-data.js 之後載入這支，直接改 window.REAL_DATA；agent（api/_agent/data.js）與工具讀完檔後呼叫 globalThis.DATA_FIXES.apply(data)。
 * 沒有 import／export，瀏覽器與 Node 共用（同 js/compare-core.js）。
 *
 * 每一筆都對過條款或說明書原文。用商品全名找商品；只有「現在的值還是抽錯的那個值」才改，爬蟲修好或條款改版後這裡自動不再生效。 */
(function (root) {
  "use strict";
  // 提解／撥回：條款有這一條，但爬蟲不認得「提減」「提解的運作」的寫法，記成沒有。2026-12-12 逐張比對條文，內文都寫到提減(撥回)或資產提減。
  const DIST = {
    // 法巴：「投資標的之收益分配或提減(撥回)投資資產」（110 張）
    "法商法國巴黎人壽": [
      "享富足外幣變額年金保險(乙型)",
      "享富足外幣變額萬能壽險",
      "享富足變額年金保險",
      "享富足變額萬能壽險",
      "價值大師外幣變額年金保險(乙型)",
      "價值大師外幣變額萬能壽險",
      "價值大師變額年金保險",
      "價值大師變額萬能壽險",
      "元氣滿滿外幣變額萬能壽險",
      "元氣滿滿變額萬能壽險",
      "元滿福氣外幣變額萬能壽險",
      "元滿福氣變額萬能壽險",
      "好利成彰外幣變額年金保險(乙型)",
      "好利成彰外幣變額萬能壽險",
      "好利成彰變額年金保險",
      "好利成彰變額萬能壽險",
      "好利滿滿外幣變額年金保險(乙型)",
      "好利滿滿外幣變額萬能壽險",
      "好利滿滿變額年金保險",
      "好利滿滿變額萬能壽險",
      "寶富利外幣變額年金保險(乙型)",
      "寶富利外幣變額萬能壽險",
      "寶富利變額年金保險",
      "寶富利變額萬能壽險",
      "新好富利外幣變額年金保險(乙型)",
      "新好富利外幣變額萬能壽險",
      "新好富利變額年金保險",
      "新好富利變額萬能壽險",
      "新滿威利外幣變額年金保險(乙型)",
      "新滿威利外幣變額萬能壽險",
      "新滿威利變額年金保險",
      "新滿威利變額萬能壽險",
      "新滿富足外幣變額年金保險(乙型)",
      "新滿富足外幣變額萬能壽險",
      "新滿富足變額年金保險",
      "新滿富足變額萬能壽險",
      "滿福100外幣變額年金保險(乙型)",
      "滿福100外幣變額萬能壽險",
      "滿福100變額年金保險",
      "滿福100變額萬能壽險",
      "滿鑫100外幣變額年金保險(乙型)",
      "滿鑫100外幣變額萬能壽險",
      "滿鑫100變額年金保險",
      "滿鑫100變額萬能壽險",
      "滿鑫欣喜外幣變額年金保險(乙型)",
      "滿鑫欣喜外幣變額萬能壽險",
      "滿鑫欣喜變額年金保險",
      "滿鑫欣喜變額萬能壽險",
      "繽紛人生外幣變額年金保險(乙型)",
      "繽紛人生外幣變額萬能壽險",
      "繽紛人生變額年金保險",
      "繽紛人生變額萬能壽險",
      "華利年年外幣變額年金保險(乙型)",
      "華利年年外幣變額萬能壽險",
      "華利年年變額年金保險",
      "華利年年變額萬能壽險",
      "華利滿滿外幣變額年金保險(乙型)",
      "華利滿滿外幣變額萬能壽險",
      "華利滿滿變額年金保險",
      "華利滿滿變額萬能壽險",
      "華利滿載外幣變額年金保險(乙型)",
      "華利滿載外幣變額萬能壽險",
      "華利滿載變額年金保險",
      "華利滿載變額萬能壽險",
      "豐利旺旺來外幣變額年金保險(乙型)",
      "豐利旺旺來外幣變額萬能壽險",
      "豐利旺旺來變額年金保險",
      "豐利旺旺來變額萬能壽險",
      "豐收富利外幣變額年金保險(乙型)",
      "豐收富利外幣變額萬能壽險",
      "豐收富利變額年金保險",
      "豐收富利變額萬能壽險",
      "豐祿人生外幣變額年金保險(乙型)",
      "豐祿人生外幣變額萬能壽險",
      "豐祿人生變額年金保險",
      "豐祿人生變額萬能壽險",
      "財富滿滿外幣變額年金保險(乙型)",
      "財富滿滿外幣變額萬能壽險",
      "財富滿滿變額年金保險",
      "財富滿滿變額萬能壽險",
      "超級達人外幣變額年金保險(乙型)",
      "超級達人外幣變額萬能壽險",
      "超級達人變額年金保險",
      "超級達人變額萬能壽險",
      "金好享利外幣變額年金保險(乙型)",
      "金好享利外幣變額萬能壽險",
      "金好享利變額年金保險",
      "金好享利變額萬能壽險",
      "金色榮耀外幣變額年金保險(乙型)",
      "金色榮耀外幣變額萬能壽險",
      "金色榮耀變額年金保險",
      "金色榮耀變額萬能壽險",
      "金采年華外幣變額年金保險(乙型)",
      "金采年華外幣變額萬能壽險",
      "金采年華變額年金保險",
      "金采年華變額萬能壽險",
      "鑫動100外幣變額年金保險(乙型)",
      "鑫動100外幣變額萬能壽險",
      "鑫動100變額年金保險",
      "鑫動100變額萬能壽險",
      "鑫富優利外幣變額年金保險(乙型)",
      "鑫富優利外幣變額萬能壽險",
      "鑫富優利變額年金保險",
      "鑫富優利變額萬能壽險",
      "鑫滿意足外幣變額年金保險(乙型)",
      "鑫滿意足外幣變額萬能壽險",
      "鑫滿意足變額年金保險",
      "鑫滿意足變額萬能壽險",
      "零極限變額年金保險",
      "零極限變額萬能壽險",
    ],
    // 凱基：「投資標的之收益分配或資產提減」（39 張）
    "凱基人壽": [
      "一生傳富外幣變額壽險",
      "一生傳富外幣變額年金保險",
      "一生傳富變額壽險",
      "一生傳富變額年金保險",
      "世紀贏家外幣變額壽險",
      "世紀贏家外幣變額年金保險",
      "世紀贏家變額壽險",
      "世紀贏家變額年金保險",
      "享鑽年年變額年金保險(112)",
      "凱富人生變額壽險",
      "基鑫高照外幣變額年金保險",
      "基鑫高照變額年金保險",
      "招財進保外幣變額壽險",
      "招財進保外幣變額年金保險",
      "招財進保變額壽險",
      "招財進保變額年金保險",
      "新豐利月增外幣變額壽險",
      "新豐利月增外幣變額年金保險",
      "新豐利月增變額壽險",
      "新豐利月增變額年金保險",
      "智富三贏變額年金保險(104)",
      "步步穩盈外幣變額壽險",
      "步步穩盈外幣變額年金保險",
      "步步穩盈變額壽險",
      "步步穩盈變額年金保險",
      "活利鑫動變額壽險",
      "活利鑫動變額年金保險",
      "美好時光外幣變額年金保險(112)",
      "美好時光變額年金保險(112)",
      "鑫收益外幣變額壽險(112)",
      "鑫收益外幣變額年金保險(112)",
      "鑫收益變額壽險(112)",
      "鑫收益變額年金保險(112)",
      "鑫旺九九外幣變額壽險(112)",
      "鑫旺九九外幣變額年金保險(112)",
      "鑫旺九九變額壽險(112)",
      "鑫旺九九變額年金保險(112)",
      "鑫鑫向榮變額壽險(112)",
      "鑫鑽年年變額年金保險(112)",
    ],
    // 富邦：沒有條款 PDF，依說明書「投資標的（之收益分配或）提解的運作」，裡面註明保單條款第幾條；18 張逐張讀過。
    // 真福利、外幣計價真福利找不到說明書，沒有改（18 張）
    "富邦人壽": [
      "外幣計價富利人生變額年金保險(V1)",
      "外幣計價真吉利變額年金保險",
      "外幣計價真豐利變額年金保險",
      "外幣計價鑫富一生變額壽險",
      "外幣計價鑫富一生變額年金保險",
      "富利人生變額年金保險(V1)",
      "年年吉祥變額萬能壽險",
      "真吉利變額年金保險",
      "真好利變額年金保險",
      "真豐利變額年金保險",
      "金富裕變額壽險",
      "金富裕變額年金保險",
      "鑫享人生變額壽險",
      "鑫享人生變額年金保險",
      "鑫富一生變額壽險",
      "鑫富一生變額年金保險",
      "鑫鑽一生變額壽險",
      "鑫鑽一生變額年金保險",
    ],
  };
  // 前收費用率：分級或逐年的取最高一級（其他商品也是這樣）。was 是爬蟲的值。
  const FRONT = [
    { name: "富邦人壽年年吉祥變額萬能壽險", was: 15, now: 60 },   // 說明書附表一：目標保險費第 1 年 60%、第 2 年 35%、第 3 年 25%、第 4–5 年 15%、第 6 年起 0%
    { name: "富邦人壽外幣計價真豐利變額年金保險", was: 4, now: 5 },   // 說明書附表一：依保費金額 5%、4%、3%、2%
    { name: "法商法國巴黎人壽繽紛人生變額萬能壽險", was: 1.5, now: 3 },   // 條款附表：依保費金額 3%、2.76%、2.52%、2.25%、2.04%、1.8%、1.5%
  ];
  // 商品名稱：兆豐的上架清單多寫了「美元」。DM（QWW）封面與觀測站都是「神力盈多福利率變動型終身壽險(定額給付型)」，以新臺幣收付（F93，更正 F88 把幣別改成美元）
  const NAME = [{ name: "神力盈多福利率變動型美元終身壽險(定額給付型)", now: "神力盈多福利率變動型終身壽險(定額給付型)" }];
  // 條款網址：爬蟲沒抓到，法巴官網有。2026-12-12 逐份打開，封面的商品全名都對得上。scripts/fetch_prospectus.py 也讀這一段（一行一張，格式不要改）。
  const SRC = {
    "法商法國巴黎人壽新年年富足外幣變額年金保險(乙型)": "https://life.cardif.com.tw/documents/418719/462100/XAN0079_Provision.pdf",
    "法商法國巴黎人壽新年年富足變額年金保險": "https://life.cardif.com.tw/documents/418719/462100/UAN0079_Provision.pdf",
    "法商法國巴黎人壽期滿鑫喜外幣變額萬能壽險": "https://life.cardif.com.tw/documents/418719/462100/XL0076_Provision.pdf",
    "法商法國巴黎人壽期滿鑫喜變額萬能壽險": "https://life.cardif.com.tw/documents/418719/462100/UL0076_Provision.pdf",
    "法商法國巴黎人壽鑫好富足外幣變額年金保險(乙型)": "https://life.cardif.com.tw/documents/418719/462100/XA0073_Provision.pdf",
    "法商法國巴黎人壽鑫好富足外幣變額萬能壽險": "https://life.cardif.com.tw/documents/418719/462100/XL0073_Provision.pdf",
    "法商法國巴黎人壽鑫好富足變額年金保險": "https://life.cardif.com.tw/documents/418719/462100/UA0073_Provision.pdf",
    "法商法國巴黎人壽鑫好富足變額萬能壽險": "https://life.cardif.com.tw/documents/418719/462100/UL0073_Provision.pdf",
  };
  const WORD = "提解／撥回";

  // ---------- 商品上下架（F109）：2026-12-15 對過各公司官網法定揭露的商品清單、兆豐與永豐的上架清單（清單與證據見 docs/plan-商品上下架.md） ----------
  // 清單出處：key 用在下面每一張的 list
  const LISTS = {
    kgi: { title: "凱基人壽 保險商品之文號及日期（投資型保險）", url: "https://www.kgilife.com.tw/zh-tw/-/media/files/kgil/footer/corp/publicinfo/piinsurance-products/date_ilp.pdf", as_of: "2026-11-01" },
    cathay: { title: "國泰人壽 資訊公開 保險商品之文號及日期（投資型商品）", url: "https://www.cathaylife.com.tw/official/content/dam/cathaylife-official/files/laws-policies/public-info/insurance/product/Investment.pdf", as_of: "2026-12-03" },
    fubon: { title: "富邦人壽 公開資訊 保險商品（契約條款）", url: "https://www.fubon.com/life/investor/public-info1?c=commodity", as_of: "2026-12-11" },
    taiwanlife: { title: "台灣人壽 保險商品之文號及日期", url: "https://www.taiwanlife.com/portal-api/File/10904", as_of: "2026-11-17" },
    mega: { title: "兆豐銀行 保險商品", url: "https://www.megabank.com.tw/personal/wealth/insurance/product-type", as_of: "2026-12-14" },
    sinopac: { title: "永豐銀行 人身保險商品", url: "https://bank.sinopac.com/sinopacBT/personal/insurance/product/life.html", as_of: "2026-12-14" },
  };
  // 已在賣、還沒收錄：[編號, 公司（也是清單的 key）, 全名, 險種, 幣別, 條款網址, 核准或備查日, 文號]。投資型的費用與機制由條款抽取（tools/extract_fields.mjs）
  const INV = [
    ["P776", "kgi", "凱基人壽一生致富變額壽險", "變額壽險", "TWD", "https://www.kgilife.com.tw/zh-tw/-/media/files/kgil/product-overview/personal/investment/clause/ilpl/abdtsil.pdf", "2026-11-01", "凱壽商二字第1153000191號"],
    ["P777", "cathay", "國泰人壽月月享溢變額壽險", "變額壽險", "TWD", "https://www.cathaylife.com.tw/official/content/dam/cathaylife-official/files/products/investment-vl/EQA.pdf", "2026-11-16", "國壽字第1150110004號"],
    ["P778", "cathay", "國泰人壽月月享溢變額年金保險", "變額年金保險", "TWD", "https://www.cathaylife.com.tw/official/content/dam/cathaylife-official/files/products/investment-va/EQB.pdf", "2026-11-16", "國壽字第1150110005號"],
    ["P779", "cathay", "國泰人壽月月泰富變額壽險", "變額壽險", "TWD", "https://www.cathaylife.com.tw/official/content/dam/cathaylife-official/files/products/investment-vl/FQA.pdf", "2026-11-16", "國壽字第1150110007號"],
    ["P780", "cathay", "國泰人壽月月泰富變額年金保險", "變額年金保險", "TWD", "https://www.cathaylife.com.tw/official/content/dam/cathaylife-official/files/products/investment-va/FQB.pdf", "2026-11-16", "國壽字第1150110006號"],
    ["P781", "cathay", "國泰人壽iFund變額年金保險", "變額年金保險", "TWD", "https://www.cathaylife.com.tw/official/content/dam/cathaylife-official/files/products/investment-va/SAA.pdf", "2021-09-02", "國壽字第1100090002號"],
    ["P782", "cathay", "國泰人壽新好基利外幣變額年金保險", "變額年金保險", "FX", "https://www.cathaylife.com.tw/official/content/dam/cathaylife-official/files/products/investment-va/WC2.pdf", "2023-02-20", "國壽字第1120020002號"],
    ["P783", "cathay", "國泰人壽月月永溢外幣變額年金保險", "變額年金保險", "FX", "https://www.cathaylife.com.tw/official/content/dam/cathaylife-official/files/products/investment-va/ESD.pdf", "2025-03-27", "國壽字第1140030002號"],
    ["P784", "fubon", "富邦人壽真鑫富變額壽險", "變額壽險", "TWD", "https://www.fubon.com/life/cms/publish/407/20261211/template/20261211_529fbdaa3bf143c9bd05d5b50cb2cd34.pdf", "2026-12-11", "富壽商精字第1150003570號"],
    ["P785", "fubon", "富邦人壽外幣計價真鑫富變額壽險", "變額壽險", "FX", "https://www.fubon.com/life/cms/publish/407/20261211/template/20261211_39c60547b99b47af9c325200541a8b20.pdf", "2026-12-11", "富壽商精字第1150003684號"],
    ["P786", "fubon", "富邦人壽真吉富變額壽險", "變額壽險", "TWD", "https://www.fubon.com/life/cms/publish/407/20261211/template/20261211_2b877d2750104327a35334018edf3ff2.pdf", "2026-12-11", "富壽商精字第1150003558號"],
    ["P787", "fubon", "富邦人壽外幣計價真吉富變額壽險", "變額壽險", "FX", "https://www.fubon.com/life/cms/publish/407/20261211/template/20261211_4ff1504db03346b9b45e36991b828d9d.pdf", "2026-12-11", "富壽商精字第1150001735號"],
    ["P788", "taiwanlife", "台灣人壽臻鑽滿滿變額年金保險", "變額年金保險", "TWD", "https://www.taiwanlife.com/portal-api/File/26418", "2026-09-30", "台壽字第1152330131號"],
    ["P789", "taiwanlife", "台灣人壽臻鑽滿滿外幣變額年金保險", "變額年金保險", "USD", "https://www.taiwanlife.com/portal-api/File/26419", "2026-09-30", "台壽字第1152330132號"],
    ["P790", "taiwanlife", "台灣人壽臻鑽滿滿變額萬能壽險", "變額萬能壽險", "TWD", "https://www.taiwanlife.com/portal-api/File/26420", "2026-09-30", "台壽字第1152330133號"],
    ["P791", "taiwanlife", "台灣人壽臻鑽滿滿外幣變額萬能壽險", "變額萬能壽險", "USD", "https://www.taiwanlife.com/portal-api/File/26421", "2026-09-30", "台壽字第1152330134號"],
  ];
  // 銀行新上架、在收錄範圍（分紅、美元利變、房貸壽險）：[編號, 公司, 名稱（照銀行清單，不含公司名）, 戰場, 險種, 幣別, 銀行, 清單]
  // 新收投資型商品的給付項目、費用與機制（F109）：爬蟲沒跑過這幾張，從條款全文（data/clauses/text.json.br）、
  // clauses.json 的解約費用表、compare-fields.json 的值推出來，寫法跟爬蟲一樣。提解／撥回用「條款寫到提解、撥回或提減」（跟更正後的 275 張比，265 張一樣）；
  // 富邦 P784–P787 的解約費用是附表一「第 1 年:2%…」這種寫法，extract_clauses 解析不到，看條款第 14–15 頁寫的；國泰費用一覽表沒有保費費用這一項的當作免收。
  // [給付項目, 繳費方式, 投保年齡, 最低保費, 前置費用 %, 解約費用最高 %, 提解／撥回, 加值給付, 最低身故保證, 部分提領, 身故給付, 最低保證, 年金保證期間]
  const DETAIL = {
    P776: ["祝壽保險金、身故保險金、喪葬費用保險金、完全失能保險金、返還保單帳戶價值", "躉繳目標＋超額", "15–80 歲", "目標 NT$30萬", 0, 15, true, false, true, true, "乙型（保額＋帳戶）／戊型（保額・帳戶・已繳−提領取大，扣撥回）", "有", null],
    P777: ["祝壽保險金、身故保險金、喪葬費用保險金、完全失能保險金、加值給付、返還保單帳戶價值", "躉繳", "18–80 歲", "NT$30萬", 2.8, 5, true, true, false, true, "單一型（保額＋帳戶）", "無", null],
    P778: ["加值給付、年金給付、返還保單帳戶價值", "躉繳", "0–74 歲", "NT$30萬", 2.8, 5, true, true, false, true, "返還保單帳戶價值（年金型）", "無", "5、10、15、20"],
    P779: ["祝壽保險金、身故保險金、喪葬費用保險金、完全失能保險金、加值給付、返還保單帳戶價值", "躉繳", "15–80 歲", "NT$30萬", 0, 6, true, true, false, true, "單一型（保額・帳戶取大）", "無", null],
    P780: ["加值給付、年金給付、返還保單帳戶價值", "躉繳", "0–74 歲", "NT$30萬", 0, 6, true, true, false, true, "返還保單帳戶價值（年金型）", "無", "5、10、15、20"],
    P781: ["年金給付、返還保單帳戶價值", "—", "—", "—", 1, 0, true, false, false, true, "返還保單帳戶價值（年金型）", "無", "5、10、15、20"],
    P782: ["年金給付、加值給付、返還保單帳戶價值", "定期 2 年（年繳）", "0–74 歲", "USD 5,000", 0, 9, true, true, false, true, "返還保單帳戶價值（年金型）", "無", "5、10、15、20"],
    P783: ["加值給付、年金給付、返還保單帳戶價值", "躉繳", "0–74 歲", "USD 1萬", 0, 5, true, true, false, true, "返還保單帳戶價值（年金型）", "無", "5、10、15、20"],
    P784: ["祝壽保險金、身故保險金、喪葬費用保險金、完全失能保險金、返還保單帳戶價值", "躉繳", "≤ 80 歲", "—", 5, 2, true, false, false, true, "甲型（保額・帳戶取大）／乙型（保額＋帳戶）", "無", null],
    P785: ["祝壽保險金、身故保險金、喪葬費用保險金、完全失能保險金、返還保單帳戶價值", "躉繳", "≤ 80 歲", "—", 5, 2, true, false, false, true, "甲型（保額・帳戶取大）／乙型（保額＋帳戶）", "無", null],
    P786: ["祝壽保險金、身故保險金、喪葬費用保險金、完全失能保險金、返還保單帳戶價值", "躉繳", "≤ 80 歲", "—", 1.5, 1, true, false, false, true, "甲型（保額・帳戶取大）／乙型（保額＋帳戶）", "無", null],
    P787: ["祝壽保險金、身故保險金、喪葬費用保險金、完全失能保險金、返還保單帳戶價值", "躉繳", "≤ 80 歲", "—", 1.5, 1, true, false, false, true, "甲型（保額・帳戶取大）／乙型（保額＋帳戶）", "無", null],
    P788: ["年金給付、返還保單帳戶價值", "彈性繳", "—", "—", 0, 13, true, false, false, true, "返還保單帳戶價值（年金型）", "—", "20"],
    P789: ["年金給付、返還保單帳戶價值", "彈性繳", "—", "—", 0, 13, true, false, false, true, "返還保單帳戶價值（年金型）", "—", "20"],
    P790: ["身故保險金、喪葬費用保險金、完全失能保險金、祝壽保險金、返還保單帳戶價值", "彈性繳", "—", "—", 0, 13, true, false, true, true, "甲型（保額・帳戶取大）／戊型（保額・帳戶×最低比率・已繳−提領取大）", "有", null],
    P791: ["身故保險金、喪葬費用保險金、完全失能保險金、祝壽保險金、返還保單帳戶價值", "彈性繳", "—", "—", 0, 13, true, false, true, true, "甲型（保額・帳戶取大）／戊型（保額・帳戶×最低比率・已繳−提領取大）", "有", null]
  };
  const SHELF_NEW = [
    ["P792", "tcblife", "美保堅利美元利率變動型終身壽險", "usd", "終身型保險", "USD", "兆豐銀行", "mega"],
    ["P793", "kgi", "紅利幸福美元分紅終身壽險-定期給付型", "par", "終身型保險", "USD", "兆豐銀行", "mega"],
    ["P794", "fubon", "金享優退外幣分紅終身保險", "par", "終身型保險", "USD", "兆豐銀行", "mega"],
    ["P795", "cardif", "鴻運滿滿分紅終身保險(定期給付型)", "par", "分紅", "TWD", "永豐銀行", "sinopac"],
    ["P796", "fubon", "永富紅運外幣分紅終身壽險", "par", "終身壽險", "USD", "永豐銀行", "sinopac"],
    ["P797", "taiwanlife", "威豐傳世美元分紅終身壽險", "par", "終身壽險", "USD", "永豐銀行", "sinopac"],
    ["P798", "nanshan", "鑫福保美元利率變動型終身壽險（定期給付型）", "usd", "終身壽險", "USD", "永豐銀行", "sinopac"],
  ];
  // 已下架：只在這家銀行上架，銀行清單已經沒有 → 移出商品清單、改放 data.retired（編號不再使用）
  const OFF = [
    { name: "豐收雙享終身保險(定期給付型)", bank: "永豐銀行", list: "sinopac" },
    { name: "臻威豐美元分紅終身壽險", bank: "永豐銀行", list: "sinopac" },
  ];
  // 不收錄（F114，使用者 2026-12-15：只留查得到、能完整建表的）：沒有條款，或扣掉結構列後缺格超過兩成、又沒有公開來源補得到 → 移出商品清單、改放 data.dropped（編號不再使用）
  const DROP_DATE = "2026-12-15";
  const TW = "台灣人壽官網沒有這張的商品頁（2026-12-14 查），拿不到保險商品說明書；條款沒寫的格子超過兩成，沒有其他公開來源";
  // 缺格比例 = 條款未載明的格子 ÷ 這張險種的列數，不算上架銀行、帳戶規則、宣告利率、年金給付頻率與投資標的區塊（大多數商品都缺，不是這張的問題）
  const DROP = {
    P583: "條款 PDF 查不到（公開資訊觀測站與富邦人壽官網都沒有），比較表建不起來",
    P404: "法巴官網的說明書擋自動下載（HTTP 403），條款沒寫的格子 7/29（投保年齡、保費門檻、保單帳戶價值等），沒有其他公開來源",
    P497: "法巴官網投資型商品專區已經沒有這張，拿不到說明書；條款沒寫的格子 6/29（投保年齡、保費門檻、保單帳戶價值等），沒有其他公開來源",
    P643: TW + "：缺 11/29 格",
    P644: TW + "：缺 6/29 格",
    P645: TW + "：缺 11/29 格",
    P649: TW + "：缺 8/29 格",
    P651: TW + "：缺 8/29 格",
    P667: TW + "：缺 8/29 格",
    P668: TW + "：缺 6/29 格",
    P669: TW + "：缺 7/28 格",
    P671: TW + "：缺 7/29 格",
    P789: TW + "：缺 6/29 格",
  };
  // 已停售（F157，使用者 2026-12-19：停售的全部拿掉）：保發中心「保險商品查詢資料庫」這張商品的每一版都標示停售（data/tii/tii-products.json 的 status、stop）
  // → 移出商品清單、改放 data.retired（編號不再使用）；[編號, 停售日]
  const TII = { title: "保險事業發展中心 保險商品查詢資料庫", url: "https://insprod.tii.org.tw/", as_of: "2026-12-19" };
  const STOPPED = [
    ["P436", "2026-07-01"], ["P437", "2026-07-01"], ["P446", "2025-12-31"], ["P447", "2025-12-31"], ["P514", "2026-07-01"], ["P515", "2026-07-01"], ["P516", "2026-07-01"], ["P517", "2026-07-01"],
    ["P636", "2026-11-20"], ["P637", "2026-11-20"], ["P638", "2026-11-20"], ["P639", "2026-11-20"], ["P687", "2025-12-31"], ["P692", "2025-12-31"], ["P698", "2025-12-31"], ["P699", "2025-12-31"],
  ];
  // 其中一家銀行下架、別家還在：上架銀行拿掉那一家
  const BANK_OFF = [
    { name: "美富紅運外幣分紅終身壽險", bank: "永豐銀行", list: "sinopac" },
    { name: "滿福保美元利率變動型終身壽險（定期給付型）", bank: "永豐銀行", list: "sinopac" },
  ];
  // 上架清單本身（REAL_DATA.shelf）：新上架的列加進去、下架的列寫 removed（日期是我們看到清單的那天）
  const SHELF_ADD = {
    b_mega: [
      ["tcblife", "合作金庫人壽", "美保堅利美元利率變動型終身壽險", "usd", "終身型保險", "美元"],
      ["tcblife", "合作金庫人壽", "日利鑫旺日圓利率變動型終身壽險-定期給付型", null, "終身型保險", "日圓"],
      ["nanshan", "南山人壽", "御利臻鑫美元養老保險(定期給付型)", null, "養老保險", "美元"],
      ["kgi", "凱基人壽", "紅利幸福美元分紅終身壽險-定期給付型", "par", "終身型保險", "美元"],
      ["fubon", "富邦人壽", "金享優退外幣分紅終身保險", "par", "終身型保險", "美元"],
      ["pru", "保誠人壽", "美好相傳外幣終身壽險(定期給付型)", null, "終身型保險", "美元"],
      ["pru", "保誠人壽", "新美保相傳外幣終身壽險(定期給付型)", null, "終身型保險", "美元"],
      ["pru", "保誠人壽", "新榮世一生外幣終身壽險(定期給付型)", null, "終身型保險", "美元"],
      ["farglory", "遠雄人壽", "美滿優固利美元養老保險", null, "養老保險", "美元"],
    ],
    b_sinopac: [
      ["cardif", "法國巴黎人壽", "鴻運滿滿分紅終身保險(定期給付型)", "par", "分紅", null],
      ["fubon", "富邦人壽", "永富紅運外幣分紅終身壽險", "par", "終身壽險", null],
      ["taiwanlife", "台灣人壽", "威豐傳世美元分紅終身壽險", "par", "終身壽險", null],
      ["nanshan", "南山人壽", "鑫福保美元利率變動型終身壽險（定期給付型）", "usd", "終身壽險", null],
    ],
  };
  const SHELF_OFF = { b_sinopac: ["滿福保美元利率變動型終身壽險（定期給付型）", "臻威豐美元分紅終身壽險", "美富紅運外幣分紅終身壽險", "豐收雙享終身保險(定期給付型)"] };
  const SEEN = "2026-12-14";
  const ver = (d, no) => [{ d, c: (/金管/.test(no) ? "核准" : "備查") + "（" + no + "）" }];
  const listed = (k) => Object.assign({ list: k }, LISTS[k]);
  function invRecord([id, co, name, sub, cur, src, d, no]) {
    const short = name.replace(/^(凱基人壽|國泰人壽|富邦人壽|台灣人壽)/, "");
    return { id, co, name, short, line: "inv", sub, cur, launch: d.slice(0, 7), status: d >= "2026-09-01" ? "新上市" : "銷售中", channel: [],
      min: "—", minTwd: null, age: "—", pay: "—", term: "—", coverage: "—", fees: { front: "—", admin: "—", surrender: "—" }, premCharge: null, surrMax: null, feeIdx: null,
      guarantee: null, declared: null, predetermined: null, riders: "—", funds: null, dividend: "—", deathType: "—", minGuar: "—", segment: "—", pros: [], cons: [], conf: {},
      reviewed: false, real: true, auto: true, src, versions: ver(d, no), articles: null, missing: [], added: listed(co), ...detail(id) };
  }
  function detail(id) {
    const x = DETAIL[id]; if (!x) return {};
    const [coverage, pay, age, min, front, surr, dist, bonus, minG, wd, deathType, minGuar, guar] = x;
    const pros = [front === 0 && "條款載明免收前置費用", wd && "可部分提領", dist && "有" + WORD, bonus && "有加值給付", minG && "有最低身故保證", guar && `年金保證期間 ${guar} 年`].filter(Boolean);
    const cons = [surr > 0 && `解約費用最高 ${surr}%`, front > 0 && `前置費用 ${front}%`].filter(Boolean);
    return { coverage, pay, age, min, premCharge: front, surrMax: surr, deathType, minGuar, pros, cons,
      fees: { front: front == null ? "—" : front === 0 ? "0%（免收）" : front + "%", admin: "—", surrender: surr == null ? "—" : surr > 0 ? `最高 ${surr}%` : "無" },
      dividend: [dist && WORD, bonus && "加值給付"].filter(Boolean).join("、") || "—", feat: { front, surr, dist, stop: false, bonus, minG, wd } };
  }
  function shelfRecord([id, co, name, line, sub, cur, bank, list]) {
    return { id, co, name, short: name, line, sub, cur, launch: "—", status: "銷售中", channel: ["銀行"], banks: [bank], min: "—", minTwd: null, age: "—", pay: "—", term: "終身",
      coverage: "—", fees: { front: "—", admin: "—", surrender: "—" }, premCharge: null, surrMax: null, feeIdx: null, guarantee: null, declared: null, declaredMonth: null, rateSrc: null,
      rateHist: null, predetermined: null, riders: "—", funds: null, dividend: "—", segment: "—", pros: [`1 家銀行上架（${bank}）`],
      cons: ["銀行上架清單只有商品名稱與險種，費用、保費門檻、投保年齡請看條款"], conf: {}, reviewed: true, real: true, auto: false, shelf: true, src: null, versions: [], missing: [], added: listed(list) };
  }
  function lineup(data, done) {
    const ps = data.products, seen = ps.concat(data.retired || [], data.dropped || []), ids = new Set(seen.map((p) => p.id)), names = new Set(seen.map((p) => p.name));   // 移出過的不再加回來
    for (const r of INV.map(invRecord).concat(SHELF_NEW.map(shelfRecord))) {
      if (ids.has(r.id) || names.has(r.name)) continue;
      ps.push(r); ids.add(r.id); names.add(r.name); done.push({ id: r.id, field: "added", was: null, now: r.name });
    }
    for (const o of OFF) {
      const i = ps.findIndex((p) => p.name === o.name && (p.banks || []).join() === o.bank);
      if (i < 0) continue;
      const [p] = ps.splice(i, 1);
      p.status = "已下架"; p.retired = Object.assign({ date: SEEN, why: `${o.bank}的上架清單已經沒有這張，它也只在${o.bank}上架` }, listed(o.list));
      (data.retired = data.retired || []).push(p); done.push({ id: p.id, field: "retired", was: "銷售中", now: "已下架" });
    }
    for (const [id, why] of Object.entries(DROP)) {
      const i = ps.findIndex((p) => p.id === id);
      if (i < 0) continue;
      const [p] = ps.splice(i, 1), was = p.status;
      p.status = "不收錄"; p.dropped = { date: DROP_DATE, why };
      (data.dropped = data.dropped || []).push(p); done.push({ id, field: "dropped", was, now: "不收錄" });
    }
    for (const [id, d] of STOPPED) {
      const i = ps.findIndex((p) => p.id === id);
      if (i < 0) continue;
      const [p] = ps.splice(i, 1), was = p.status;
      p.status = "已停售"; p.retired = Object.assign({ date: d, why: `保險事業發展中心的保險商品查詢資料庫標示已停售（停售日 ${d}）` }, TII);
      (data.retired = data.retired || []).push(p); done.push({ id, field: "stopped", was, now: "已停售" });
    }
    for (const o of BANK_OFF) {
      const p = ps.find((x) => x.name === o.name);
      if (!p || !(p.banks || []).includes(o.bank)) continue;
      const was = p.banks.join("、"); p.banks = p.banks.filter((b) => b !== o.bank);
      p.pros = (p.pros || []).map((x) => (/家銀行上架/.test(x) ? `${p.banks.length} 家銀行上架（${p.banks.join("、")}）` : x));
      done.push({ id: p.id, field: "banks", was, now: p.banks.join("、") });
    }
    const sh = data.shelf;
    if (sh && sh.banks) {
      for (const b of sh.banks) {
        const off = new Set(SHELF_OFF[b.id] || []), have = new Set(b.items.map((it) => it.product));
        for (const it of b.items) if (off.has(it.product) && !it.removed) it.removed = SEEN;
        for (const [co, insurer, product, line, category, currency] of SHELF_ADD[b.id] || []) {
          if (have.has(product)) continue;
          b.items.push({ co, insurer, product, line, category, currency, first_seen: SEEN, removed: null, baseline: false });
        }
        const live = b.items.filter((it) => !it.removed);
        b.count = live.length; b.by_company = {};
        for (const it of live) { const k = it.co || it.insurer; b.by_company[k] = (b.by_company[k] || 0) + 1; }
      }
      if (data.meta && data.meta.counts) data.meta.counts.shelf = sh.banks.reduce((n, b) => n + b.count, 0);
    }
    if (sh && sh.banks) bankShelf(data, done);
    if (data.meta && data.meta.counts) data.meta.counts.products = ps.length;
  }

  // 另外六家銀行的架上清單（F148）：data/market/bank-shelf.js（scripts/fetch_bank_shelf.py）在這支之前載入。
  // 併進 data.shelf.banks，再把每家銀行（含既有三家）架上的商品對到資料庫的商品，補進 p.banks：
  // 同一家公司、名稱去公司名與括號標點後相同；對不到時再去掉「定期給付型」（銀行常省略），而且只對到一張才算。
  const PRE = /^(法商法國巴黎人壽|法國巴黎人壽|法巴人壽|英屬百慕達商友邦人壽|友邦人壽|英屬百慕達商安達人壽|安達人壽|國泰人壽|凱基人壽|中國人壽|台灣人壽|南山人壽|富邦人壽|新光人壽|遠雄人壽|第一金人壽|合作金庫人壽|全球人壽|保誠人壽|安聯人壽|元大人壽|台新人壽)/;
  const nameKey = (s) => String(s || "").normalize("NFKC").replace(PRE, "").replace(/[()（）\[\]【】\-－—–_\s、,，]/g, "");
  const looseKey = (s) => nameKey(s).replace(/定期給付型/g, "");
  function bankShelf(data, done) {
    const B = root.BANK_SHELF || globalThis.BANK_SHELF, sh = data.shelf;
    const have = new Set(sh.banks.map((b) => b.id));
    for (const b of (B && B.banks) || []) if (!have.has(b.id)) sh.banks.push(JSON.parse(JSON.stringify(b)));
    const exact = new Map(), loose = new Map();
    const put = (m, k, p) => (m.get(k) || m.set(k, []).get(k)).push(p);
    for (const p of data.products) { put(exact, p.co + "|" + nameKey(p.name), p); put(loose, p.co + "|" + looseKey(p.name), p); }
    for (const b of sh.banks) for (const it of b.items) {
      if (it.removed || !it.co) continue;
      const hit = exact.get(it.co + "|" + nameKey(it.product)) || loose.get(it.co + "|" + looseKey(it.product)) || [];
      if (hit.length !== 1) continue;
      const p = hit[0];
      it.pid = p.id;
      if (it.page && !p.bankSrc) p.bankSrc = { bank: b.name, url: it.page, as_of: b.as_of || null };   // 比較表「上架銀行」的出處：第一家有網址的銀行頁面
      if ((p.banks || []).includes(b.name)) continue;
      const was = (p.banks || []).join("、");
      p.banks = (p.banks || []).concat(b.name);
      p.pros = (p.pros || []).map((x) => (/家銀行上架/.test(x) ? `${p.banks.length} 家銀行上架（${p.banks.join("、")}）` : x));
      done.push({ id: p.id, field: "banks", was, now: p.banks.join("、") });
    }
    if (data.meta && data.meta.counts) data.meta.counts.shelf = sh.banks.reduce((n, b) => n + b.count, 0);
    const add = ((B && B.banks) || []).filter((b) => !have.has(b.id));
    if (add.length && Array.isArray(data.sources) && !data.sources.some((s) => s.id === "bank_shelf_more"))
      data.sources.push({ id: "bank_shelf_more", name: "銀行官網保險商品列表（中信、玉山、台新、星展、滙豐、渣打）", type: "銀行官網", freq: "手動執行（scripts/fetch_bank_shelf.py）",
        status: "ok", last: add.map((b) => b.as_of).sort().pop(), items: add.reduce((n, b) => n + b.count, 0) });
  }

  /** 直接改 data.products，回傳改了哪些 [{ id, field, was, now }]；重複呼叫不會再改。 */
  function apply(data) {
    const done = [], ps = (data && data.products) || [], byName = new Map(ps.map((p) => [p.name, p]));
    for (const [co, names] of Object.entries(DIST)) for (const n of names) {
      const p = byName.get(co + n);
      if (!p || !p.feat || p.feat.dist !== false) continue;
      p.feat.dist = true;
      p.dividend = !p.dividend || p.dividend === "—" ? WORD : p.dividend.includes(WORD) ? p.dividend : WORD + "、" + p.dividend;
      const pros = (p.pros || []).filter((x) => x !== "條款未見特殊機制" && x !== "有" + WORD), at = pros.indexOf("可部分提領") + 1;
      pros.splice(at || pros.length, 0, "有" + WORD); p.pros = pros;
      done.push({ id: p.id, field: "distribution", was: false, now: true });
    }
    for (const f of FRONT) {
      const p = byName.get(f.name);
      if (!p || p.premCharge !== f.was) continue;
      const a = f.was + "%", b = f.now + "%";
      p.premCharge = f.now;
      if (p.feat) p.feat.front = f.now;
      if (p.fees && p.fees.front === a) p.fees.front = b;
      p.cons = (p.cons || []).map((x) => (x === "前置費用 " + a ? "前置費用 " + b : x));
      done.push({ id: p.id, field: "front_fee", was: f.was, now: f.now });
    }
    for (const f of NAME) {
      const p = byName.get(f.name);
      if (!p) continue;
      p.name = f.now; if (p.short) p.short = p.short.replace("美元", ""); done.push({ id: p.id, field: "name", was: f.name, now: f.now });
    }
    for (const [n, url] of Object.entries(SRC)) {
      const p = byName.get(n);
      if (!p || p.src) continue;
      p.src = url; done.push({ id: p.id, field: "src", was: null, now: url });
    }
    if (data && data.products && data.shelf) lineup(data, done);   // 上下架只對完整的爬蟲資料（有銀行貨架）做，測試用的假資料不動
    // 新商品的用字（F183）：保險業的「核准」是專有名詞（跟備查、核備是不同的審查方式），爬蟲寫的「新核准 N 張」改成「推出 N 張」，來源說明拿掉「與核准文號」
    const word = (x) => (typeof x === "string" ? x.replace(/新核准/g, "推出").replace(/商品條款與核准文號/g, "商品條款") : x);
    for (const n of (data && data.news) || []) { n.t = word(n.t); if (Array.isArray(n.sum)) n.sum = n.sum.map(word); }   // 只是用字，不記進 done（done 是商品欄位的更正）
    const sup = data && data.market && data.market.supply; if (sup && Array.isArray(sup.conclusions)) sup.conclusions = sup.conclusions.map(word);
    // 備查日（F117；2026-12-18 前叫上市日、首次核准日，F142）：data/prospectus/first-approved.js（觀測站）要先載入；觀測站查不到的商品用條款第一版的日期
    const FA = root.FIRST_APPROVED || globalThis.FIRST_APPROVED || {};
    for (const p of ps) { const d = FA[p.id] || ((p.versions || [])[0] || {}).d || null; if (d && p.approved !== d) p.approved = d; }
    return done;
  }
  root.DATA_FIXES = { apply };
  if (root.REAL_DATA) apply(root.REAL_DATA);
})(typeof window !== "undefined" ? window : globalThis);
