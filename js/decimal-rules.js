/* js/decimal-rules.js — 台灣壽險業 17 家公司 × 指標別小數位數與取位規則共用模組。
 * 不用打包工具：瀏覽器用 <script src="js/decimal-rules.js"> 載入成 window.DecimalRules；
 * Node 用 `import "../js/decimal-rules.js"` 後讀 globalThis.DecimalRules（檔案沒有 import／export）。
 *
 * 規則依據（2026-12 實地查核 17 家壽險官網、商品條款、DM 及金管會／壽險公會／投信投顧公會規範）：
 * - 台灣法規並未規定「台幣費率 2 位、外幣費率 4 位」；實務上費率／利率小數位依「指標類型 × 各公司揭露慣例」而定，幣別主要影響「金額」（台幣取整數元、外幣至分或依各公司 DM 慣例）。
 * - 兩種模式：
 *   1. "company"（預設）：依各公司官網／商品條款實際慣例，沒有公司例外者套用台灣業界標準。
 *   2. "unified"：統一比較基準（全體套用台灣業界標準 METRIC_DEFAULTS），方便跨公司對齊比較。
 */
(function (root) {
  "use strict";

  const MODES = { COMPANY: "company", UNIFIED: "unified" };

  const METHOD_NORM = {
    half_up: "half_up", "四捨五入": "half_up",
    floor: "floor", "無條件捨去": "floor",
    ceil: "ceil", "無條件進位": "ceil",
    int: "int", "整數": "int",
  };
  const METHOD_LABEL = {
    half_up: { zh: "四捨五入", en: "Round half-up" },
    floor: { zh: "無條件捨去", en: "Round down (floor)" },
    ceil: { zh: "無條件進位", en: "Round up (ceil)" },
    int: { zh: "整數", en: "Integer" },
  };
  const normMethod = (m) => METHOD_NORM[m] || "half_up";

  const CUR_LABEL = {
    TWD: { zh: "台幣", en: "TWD" },
    FX: { zh: "外幣", en: "FX" },
  };

  const METRIC_LABELS = {
    declared_rate: { zh: "宣告利率", en: "Declared rate" },
    predetermined_rate: { zh: "預定利率", en: "Predetermined rate" },
    front_fee: { zh: "前收費用率", en: "Front-end fee" },
    surrender_rate: { zh: "解約費率", en: "Surrender charge" },
    back_fee: { zh: "後收／管理費率", en: "Admin / back-end fee" },
    commission_rate: { zh: "佣金率", en: "Commission rate" },
    fund_rate: { zh: "投資標的費率／報酬", en: "Fund fee / return" },
    kpi_rate: { zh: "公司財務／繼續率指標", en: "Company KPI rate" },
    amount: { zh: "金額", en: "Amount" },
    years: { zh: "年度", en: "Years" },
  };

  const METRIC_DEFAULT_UNITS = {
    declared_rate: "%",
    predetermined_rate: "%",
    front_fee: "%",
    surrender_rate: "%",
    back_fee: "%",
    commission_rate: "%",
    fund_rate: "%",
    kpi_rate: "%",
    amount: "",
    years: "",
  };

  const DEFAULT_SOURCES = {
    declared_rate: {
      zh: "台灣壽險業宣告利率公告慣例（固定 2 位小數）",
      en: "Taiwan life insurance declared-rate disclosure convention (fixed 2 decimals)",
    },
    predetermined_rate: {
      zh: "台灣壽險業預定利率揭露慣例（固定 2 位小數）",
      en: "Taiwan life insurance predetermined-rate convention (fixed 2 decimals)",
    },
    front_fee: {
      zh: "台灣投資型商品條款保費費用率慣例（0–2 位去尾零）",
      en: "Taiwan ILP policy clause front-end fee convention (0–2 trimmed decimals)",
    },
    surrender_rate: {
      zh: "台灣壽險商品條款解約費用率慣例（0–2 位去尾零）",
      en: "Taiwan life policy clause surrender charge convention (0–2 trimmed decimals)",
    },
    back_fee: {
      zh: "台灣投資型帳戶管理／保管費慣例（最多 4 位去尾零，涵蓋月費率）",
      en: "Taiwan ILP account admin/custody fee convention (up to 4 trimmed decimals for monthly rates)",
    },
    commission_rate: {
      zh: "通路佣金率業界假設（0–2 位去尾零）",
      en: "Industry commission-rate assumption (0–2 trimmed decimals)",
    },
    fund_rate: {
      zh: "投信投顧公會（SITCA）基金績效與費用揭露標準（固定 2 位小數）",
      en: "SITCA fund fee and performance disclosure standard (fixed 2 decimals)",
    },
    kpi_rate: {
      zh: "人身保險業財務與業務指標公開揭露標準（固定 2 位小數）",
      en: "Taiwan life insurer financial/persistency KPI disclosure standard (fixed 2 decimals)",
    },
    amount: {
      zh: "台灣壽險金額慣例（台幣四捨五入至整數元、外幣結算至小數第 2 位）",
      en: "Taiwan insurance amount convention (TWD integer yuan, FX 2 decimal cents)",
    },
    years: {
      zh: "保單年度與年期採整數呈現",
      en: "Policy years and terms displayed as integers",
    },
  };

  // ---------- 台灣壽險業標準預設（指標 × 幣別類） ----------
  const METRIC_DEFAULTS = {
    declared_rate: {
      TWD: { digits: 2, minDigits: 2, method: "half_up" },
      FX: { digits: 2, minDigits: 2, method: "half_up" },
    },
    predetermined_rate: {
      TWD: { digits: 2, minDigits: 2, method: "half_up" },
      FX: { digits: 2, minDigits: 2, method: "half_up" },
    },
    front_fee: {
      TWD: { digits: 2, minDigits: 0, method: "half_up" },
      FX: { digits: 2, minDigits: 0, method: "half_up" },
    },
    surrender_rate: {
      TWD: { digits: 2, minDigits: 0, method: "half_up" },
      FX: { digits: 2, minDigits: 0, method: "half_up" },
    },
    back_fee: {
      TWD: { digits: 4, minDigits: 0, method: "half_up" },
      FX: { digits: 4, minDigits: 0, method: "half_up" },
    },
    commission_rate: {
      TWD: { digits: 2, minDigits: 0, method: "half_up" },
      FX: { digits: 2, minDigits: 0, method: "half_up" },
    },
    fund_rate: {
      TWD: { digits: 2, minDigits: 2, method: "half_up" },
      FX: { digits: 2, minDigits: 2, method: "half_up" },
    },
    kpi_rate: {
      TWD: { digits: 2, minDigits: 2, method: "half_up" },
      FX: { digits: 2, minDigits: 2, method: "half_up" },
    },
    amount: {
      TWD: { digits: 0, minDigits: 0, method: "half_up" },
      FX: { digits: 2, minDigits: 2, method: "half_up" },
    },
    years: {
      TWD: { digits: 0, minDigits: 0, method: "half_up" },
      FX: { digits: 0, minDigits: 0, method: "half_up" },
    },
  };

  // ---------- 17 家壽險公司小數位與取位設定檔 ----------
  const COMPANY_PROFILES = {
    cardif: {
      id: "cardif",
      nameZh: "法巴人壽",
      nameEn: "BNP Paribas Cardif",
      overrides: {
        surrender_rate: { digits: 2, minDigits: 0, nonZeroMinDigits: 1, method: "half_up" },
        back_fee: { digits: 4, minDigits: 0, nonZeroMinDigits: 4, method: "half_up" },
        amount: { FX: { digits: 0, minDigits: 0, method: "half_up" } },
      },
      summaryZh: "解約費率非零至少 1 位小數（如 7.0%、7.5%，必要時展開至 2 位如 0.98%）、0% 不補零；月帳戶管理費非零採 4 位小數（如 0.1458%）；外幣 DM／門檻金額取整數元。",
      summaryEn: "Non-zero surrender charges show at least 1 decimal (e.g. 7.0%, 7.5%, up to 2 like 0.98%) with 0% unpadded; non-zero monthly admin fees show 4 decimals (e.g. 0.1458%); FX DM/threshold amounts round to integer.",
      sourceZh: "法巴人壽官方商品條款（UL0046、UL0066、XL0092、XL0093、XA0028、UAN0048、滿福100／穩賺100）",
      sourceEn: "Cardif official policy clauses (UL0046, UL0066, XL0092, XL0093, XA0028, UAN0048, Manfu 100 / Wenzhuan 100)",
      extraNotesZh: "保費費用率依條款去尾零（如 2.5%、3%）；外幣保單管理費與 DM 試算表均以整數美元呈現（如美元 3 元／月）。",
      extraNotesEn: "Front-end fees trim trailing zeros (e.g. 2.5%, 3%); monthly FX policy fees and DM tables present integer USD (e.g. USD 3/mo).",
    },
    cathay: {
      id: "cathay",
      nameZh: "國泰人壽",
      nameEn: "Cathay Life",
      overrides: {
        back_fee: { digits: 4, minDigits: 0, nonZeroMinDigits: 1, method: "half_up" },
      },
      summaryZh: "帳戶管理／保單行政費非零至少 1 位、必要時保留至 4 位（如年費 1.2%、1.0%，月費 0.08%、0.042%，0% 不補零）；宣告利率固定 2 位小數；前收與解約費率去尾零。",
      summaryEn: "Account/policy admin fees show at least 1 decimal for non-zero values and up to 4 decimals when needed (e.g. annual 1.2%, 1.0%; monthly 0.08%, 0.042%; 0% unpadded); declared rates fixed 2 decimals; front-end and surrender fees trim trailing zeros.",
      sourceZh: "國泰人壽官網宣告利率、類全委月報（report_AFU043）及商品條款",
      sourceEn: "Cathay Life official rate tables, discretionary account monthly report (report_AFU043), and policy clauses",
      extraNotesZh: "法定預定附加費用率固定 1 位小數（如 15.1%、10.0%）；類全委撥回單位數計算至小數第 5 位、第 6 位無條件捨去；外幣年度試算表取整數，月給付取小數第 2 位。",
      extraNotesEn: "Statutory loading rates use fixed 1 decimal (e.g. 15.1%, 10.0%); discretionary payout units floor at 5 decimals (truncate 6th); FX annual tables use integers while monthly benefits use 2 decimals.",
    },
    fubon: {
      id: "fubon",
      nameZh: "富邦人壽",
      nameEn: "Fubon Life",
      overrides: {},
      summaryZh: "遵循台灣壽險業通行取位：宣告利率固定 2 位小數，前收與解約費率 0–2 位去尾零，台幣取整數、外幣結算至分（2 位）。",
      summaryEn: "Follows Taiwan industry defaults: declared rates fixed 2 decimals, front-end/surrender fees 0–2 trimmed decimals, TWD integer, FX 2 decimals.",
      sourceZh: "富邦人壽官網商品條款與宣告利率公告",
      sourceEn: "Fubon Life official policy clauses and declared rate disclosures",
      extraNotesZh: "投資型月定額撥回金額四捨五入至小數第 4 位，季加碼撥回至第 2 位；年金預定附加費用率採 2 位小數，其餘險種 1–2 位去尾零。",
      extraNotesEn: "Monthly fixed investment payouts round half-up to 4 decimals and quarterly bonus payouts to 2 decimals; annuity statutory loading uses 2 decimals while other lines trim to 1–2 decimals.",
    },
    kgi: {
      id: "kgi",
      nameZh: "凱基人壽",
      nameEn: "KGI Life",
      overrides: {},
      summaryZh: "遵循台灣壽險業通行取位：宣告利率固定 2 位小數，前收費用率 0–2 位去尾零（如 3.75%、1.5%），解約費率去尾零。",
      summaryEn: "Follows Taiwan industry defaults: declared rates fixed 2 decimals, front-end fees 0–2 trimmed decimals (e.g. 3.75%, 1.5%), surrender charges trimmed.",
      sourceZh: "凱基人壽官網宣告利率與商品條款（CNBUSVA、BNCTSVA，kgilife.com.tw）",
      sourceEn: "KGI Life official rate tables and clauses (CNBUSVA, BNCTSVA, kgilife.com.tw)",
      extraNotesZh: "類全委帳戶淨值（BNCTSVA）採 2 位小數；投資標的配置比例以 1% 整數為級距。",
      extraNotesEn: "Discretionary account NAV (BNCTSVA) displays 2 decimals; investment allocation ratios use 1% integer increments.",
    },
    taiwanlife: {
      id: "taiwanlife",
      nameZh: "台灣人壽",
      nameEn: "Taiwan Life",
      overrides: {},
      summaryZh: "遵循台灣壽險業通行取位：宣告利率固定 2 位小數（如 4.30%、4.38%），費率去尾零，外幣實付保費與給付精確至 2 位小數。",
      summaryEn: "Follows Taiwan industry defaults: declared rates fixed 2 decimals (e.g. 4.30%, 4.38%), fee rates trimmed, actual FX premiums/benefits to 2 decimals.",
      sourceZh: "台灣人壽官網商品條款、宣告利率與匯率公告（178.taiwanlife.com）",
      sourceEn: "Taiwan Life official policy clauses, declared rates, and FX rate table (178.taiwanlife.com)",
      extraNotesZh: "官網參考匯率固定 4 位小數（如 32.9580）；預定附加費用率採 2 位小數；文宣敘述金額四捨五入至整數。",
      extraNotesEn: "Official reference FX rates use fixed 4 decimals (e.g. 32.9580); statutory loading rates use 2 decimals; narrative DM amounts round to integer.",
    },
    nanshan: {
      id: "nanshan",
      nameZh: "南山人壽",
      nameEn: "Nan Shan Life",
      overrides: {},
      summaryZh: "遵循台灣壽險業通行取位：宣告利率固定 2 位小數（如 4.30%、2.74%），費率去尾零，台幣取整數、外幣結算 2 位。",
      summaryEn: "Follows Taiwan industry defaults: declared rates fixed 2 decimals (e.g. 4.30%, 2.74%), fee rates trimmed, TWD integer, FX 2 decimals.",
      sourceZh: "南山人壽官網宣告利率與商品揭露（nanshanlife.com.tw）",
      sourceEn: "Nan Shan Life official declared rate and product disclosures (nanshanlife.com.tw)",
      extraNotesZh: "預定附加費用率固定顯示至小數第 2 位（如 35.00%、20.47%）。",
      extraNotesEn: "Statutory loading rates display fixed 2 decimals (e.g. 35.00%, 20.47%).",
    },
    aia: {
      id: "aia",
      nameZh: "友邦人壽",
      nameEn: "AIA Taiwan",
      overrides: {},
      summaryZh: "遵循台灣壽險業通行取位：宣告利率固定 2 位小數，費率去尾零，台幣取整數、外幣 2 位小數。",
      summaryEn: "Follows Taiwan industry defaults: declared rates fixed 2 decimals, fee rates trimmed, TWD integer, FX 2 decimals.",
      sourceZh: "友邦人壽官網宣告利率與商品揭露（aia.com.tw）",
      sourceEn: "AIA Taiwan official declared rate and product disclosures (aia.com.tw)",
      extraNotesZh: "美元利變商品宣告利率與外幣金額皆依業界通行標準取至小數第 2 位。",
      extraNotesEn: "USD interest-sensitive declared rates and FX settlement amounts follow standard 2-decimal conventions.",
    },
    chubb: {
      id: "chubb",
      nameZh: "安達人壽",
      nameEn: "Chubb Life",
      overrides: {
        back_fee: { digits: 4, minDigits: 0, method: "half_up" },
      },
      summaryZh: "ETF／類全委保管及管理費最多保留至小數第 4 位並去尾零（如 0.0125%～0.1%）；宣告利率固定 2 位小數；其餘費率去尾零。",
      summaryEn: "ETF/discretionary custody and admin fees preserve up to 4 decimals trimming trailing zeros (e.g. 0.0125%–0.1%); declared rates fixed 2 decimals; other fees trimmed.",
      sourceZh: "安達人壽商品條款（新指標領航 va-zhi-biao-ling-hang-code.pdf、保單價值準備金說明）",
      sourceEn: "Chubb Life policy clauses (va-zhi-biao-ling-hang-code.pdf, policy reserve disclosure)",
      extraNotesZh: "月定額撥回金額四捨五入至小數第 4 位（如 0.0417 美元）；實收美元保費與給付精確至 2 位小數，DM 文字偶省略宣告利率尾零。",
      extraNotesEn: "Monthly fixed payouts round half-up to 4 decimals (e.g. USD 0.0417); actual USD premiums/benefits use 2 decimals while DM prose may trim trailing zero on declared rates.",
    },
    farglory: {
      id: "farglory",
      nameZh: "遠雄人壽",
      nameEn: "Farglory Life",
      overrides: {
        amount: { FX: { digits: 0, minDigits: 0, method: "half_up" } },
      },
      summaryZh: "外幣 DM 試算表與條款倍數金額四捨五入取至整數；宣告利率固定 2 位小數；費率去尾零。",
      summaryEn: "FX brochure tables and policy multiplier amounts round half-up to integer; declared rates fixed 2 decimals; fees trim trailing zeros.",
      sourceZh: "遠雄人壽官網公告與商品條款（BJ1 條款明載四捨五入取至整數，fglife.com.tw）",
      sourceEn: "Farglory Life official disclosures and clauses (BJ1 specifies rounding to integer, fglife.com.tw)",
      extraNotesZh: "預定附加費用率採 1–2 位小數去尾零（如 9.15%、6.7%、31%）；DM 文字偶省略宣告利率尾零。",
      extraNotesEn: "Statutory loading rates use 1–2 trimmed decimals (e.g. 9.15%, 6.7%, 31%); DM prose occasionally omits trailing zeros on declared rates.",
    },
    firstlife: {
      id: "firstlife",
      nameZh: "第一金人壽",
      nameEn: "First Life",
      overrides: {
        declared_rate: {
          TWD: { digits: 4, minDigits: 4, method: "half_up" },
          FX: { digits: 4, minDigits: 4, method: "half_up" },
        },
      },
      summaryZh: "宣告利率（台幣與外幣）官網統一固定顯示至小數第 4 位（如 2.1650%、4.3500%）；其餘費率依台灣壽險業通行慣例。",
      summaryEn: "Declared rates (both TWD and FX) are published to a fixed 4 decimals (e.g. 2.1650%, 4.3500%); other metrics follow Taiwan industry defaults.",
      sourceZh: "第一金人壽官網宣告利率查詢（ProductRateChange、AnnualRate，firstlife.com.tw）",
      sourceEn: "First Life official declared rate tables (ProductRateChange, AnnualRate, firstlife.com.tw)",
      extraNotesZh: "部分商品宣告利率確含第 3 位非零小數（如 2.1650%），固定 4 位呈現可避免截斷誤差。",
      extraNotesEn: "Certain products carry non-zero 3rd-decimal declared rates (e.g. 2.1650%), preserved at fixed 4 decimals to prevent truncation.",
    },
    skl: {
      id: "skl",
      nameZh: "新光人壽",
      nameEn: "Shin Kong Life",
      overrides: {
        amount: { FX: { digits: 2, minDigits: 2, method: "half_up" } },
      },
      summaryZh: "美元商品 DM 與試算表金額一律固定顯示至小數第 2 位並補零（如 20,738.00、550,000.00）；宣告利率固定 2 位小數。",
      summaryEn: "USD product brochures and illustration tables consistently display fixed 2 decimals with trailing zeros (e.g. 20,738.00, 550,000.00); declared rates fixed 2 decimals.",
      sourceZh: "新光人壽美元商品 DM 與試算表（美滿傳世、多美傳家）及官網宣告利率",
      sourceEn: "Shin Kong Life USD product brochures (Meiman Chuanshi, Duomei Chuanjia) and official rate tables",
      extraNotesZh: "包含併入後之原台新人壽商品，宣告利率維持固定 2 位小數。",
      extraNotesEn: "Includes post-merger former Taishin Life products; declared rates maintain fixed 2 decimals.",
    },
    tcblife: {
      id: "tcblife",
      nameZh: "合作金庫人壽",
      nameEn: "TCB Life",
      overrides: {
        amount: { FX: { digits: 0, minDigits: 0, method: "half_up" } },
      },
      summaryZh: "外幣商品 DM 試算表與門檻金額四捨五入至整數元；宣告利率固定 2 位小數；其餘費率依業界慣例。",
      summaryEn: "FX product brochure tables and thresholds round half-up to integer; declared rates fixed 2 decimals; other fees follow industry defaults.",
      sourceZh: "合作金庫人壽官網商品條款與 DM 試算表（my.tcb-life.com.tw）",
      sourceEn: "TCB Life official policy clauses and brochure illustrations (my.tcb-life.com.tw)",
      extraNotesZh: "實際外幣收付仍依幣別最小單位（美元至分）結算。",
      extraNotesEn: "Actual FX cash settlements still round to currency minor units (USD cents).",
    },
    transglobe: {
      id: "transglobe",
      nameZh: "全球人壽",
      nameEn: "TransGlobe Life",
      overrides: {
        back_fee: { digits: 4, minDigits: 0, nonZeroMinDigits: 1, method: "half_up" },
      },
      summaryZh: "帳戶管理／保管費非零至少 1 位、必要時保留至 4 位（如年費 1.0%、0.1%，0% 不補零）；宣告利率固定 2 位小數；其餘費率去尾零。",
      summaryEn: "Management/custody fees show at least 1 decimal for non-zero values and up to 4 decimals when needed (e.g. 1.0%, 0.1%; 0% unpadded); declared rates fixed 2 decimals; other fees trim trailing zeros.",
      sourceZh: "全球人壽官網商品條款與宣告利率公告（transglobe.com.tw）",
      sourceEn: "TransGlobe Life official policy clauses and declared rate disclosures (transglobe.com.tw)",
      extraNotesZh: "投資標的配置比例採 10% 整數級距。",
      extraNotesEn: "Investment allocation ratios use 10% integer increments.",
    },
    pru: {
      id: "pru",
      nameZh: "保誠人壽",
      nameEn: "Prudential Life Taiwan",
      overrides: {},
      summaryZh: "利變型宣告利率固定 2 位小數（如 3.00%），實際外幣給付計算至小數第 2 位；其餘費率依業界慣例。",
      summaryEn: "Interest-sensitive declared rates use fixed 2 decimals (e.g. 3.00%) and actual FX payouts compute to 2 decimals; other metrics follow industry defaults.",
      sourceZh: "保誠人壽官網利變年金與分紅公告（pcalife.com.tw/zh/public-info/annuity/、declare/）",
      sourceEn: "Prudential Life Taiwan official annuity and participating disclosures (pcalife.com.tw)",
      extraNotesZh: "分紅保單儲存生息利率公告固定 4 位小數（如 1.7500%）；美元 DM 試算表四捨五入至整數元，並明註實際給付計算至小數點後兩位；投資配置採 5% 整數級距。",
      extraNotesEn: "Participating dividend interest rates publish to fixed 4 decimals (e.g. 1.7500%); USD DM tables round to integer while noting actual payouts use 2 decimals; investment allocations use 5% steps.",
    },
    allianz: {
      id: "allianz",
      nameZh: "安聯人壽",
      nameEn: "Allianz Taiwan Life",
      overrides: {},
      summaryZh: "遵循台灣壽險業通行取位：保費與解約費率 0–2 位去尾零，投資標的費率／報酬依投信投顧公會標準固定 2 位小數。",
      summaryEn: "Follows Taiwan industry defaults: premium and surrender fees 0–2 trimmed decimals; fund fees/returns fixed 2 decimals per SITCA.",
      sourceZh: "安聯人壽投資型商品條款與銀行上架資料",
      sourceEn: "Allianz Taiwan Life investment-linked policy clauses and bank shelf disclosures",
      extraNotesZh: "投資標的配置比例允許 1 位小數（0.1% 級距），較同業常見的 1%～10% 整數級距更細。",
      extraNotesEn: "Investment allocation ratios allow 1 decimal (0.1% increments), finer than peers' 1%–10% integer steps.",
    },
    yuanta: {
      id: "yuanta",
      nameZh: "元大人壽",
      nameEn: "Yuanta Life",
      overrides: {},
      summaryZh: "遵循台灣壽險業通行取位：宣告利率固定 2 位小數，前收與解約費率去尾零，台幣取整數、外幣 2 位小數。",
      summaryEn: "Follows Taiwan industry defaults: declared rates fixed 2 decimals, front-end/surrender fees trimmed, TWD integer, FX 2 decimals.",
      sourceZh: "元大人壽官網公告與商品揭露（ec.yuantalife.com.tw）",
      sourceEn: "Yuanta Life official disclosures (ec.yuantalife.com.tw)",
      extraNotesZh: "預定附加費用率揭露採 2 位小數（如 9.65%、0.66%）。",
      extraNotesEn: "Statutory loading rates are disclosed to 2 decimals (e.g. 9.65%, 0.66%).",
    },
    taishin: {
      id: "taishin",
      nameZh: "台新人壽",
      nameEn: "Taishin Life",
      overrides: {},
      summaryZh: "遵循台灣壽險業通行取位：宣告利率固定 2 位小數，費率去尾零，台幣取整數、外幣 2 位小數。",
      summaryEn: "Follows Taiwan industry defaults: declared rates fixed 2 decimals, fee rates trimmed, TWD integer, FX 2 decimals.",
      sourceZh: "台新人壽官網宣告利率與商品揭露（現併入新光人壽）",
      sourceEn: "Taishin Life official rate and product disclosures (merged with Shin Kong Life)",
      extraNotesZh: "與新光人壽合併後，美元試算表依新光體系標準，宣告利率維持固定 2 位小數。",
      extraNotesEn: "Post-merger USD illustrations align with Shin Kong standards; declared rates remain fixed 2 decimals.",
    },
  };

  const COMPANY_ORDER = Object.keys(COMPANY_PROFILES);

  // ---------- 工具函式 ----------
  function curClass(currency) {
    if (!currency || currency === "—" || currency === "TWD" || currency === "新台幣" || currency === "台幣") return "TWD";
    if (currency === "FX") return "FX";
    return "FX";
  }

  // 十進位安全取位（避開 IEEE-754 1.005 這類浮點誤差；-0 轉成 0）
  function shift(x, e) {
    const [m, k = "0"] = String(x).split("e");
    return Number(m + "e" + (Number(k) + e));
  }

  function roundNum(value, digits, method = "half_up") {
    if (typeof value !== "number" || !isFinite(value)) return NaN;
    const m = normMethod(method);
    const d = m === "int" ? 0 : Math.max(0, Number(digits) || 0);
    const sg = value < 0 ? -1 : 1;
    const fn = m === "floor" ? Math.floor : m === "ceil" ? Math.ceil : Math.round;
    const out = sg * shift(fn(shift(Math.abs(value), d)), -d);
    return out === 0 ? 0 : out;
  }

  function ruleText(rule, lang = "zh") {
    if (!rule) return "";
    const isEn = lang === "en";
    const m = normMethod(rule.method);
    const ml = METHOD_LABEL[m] || METHOD_LABEL.half_up;
    const d = Math.max(0, Number(rule.digits) || 0);
    const minD = Math.max(0, Math.min(d, Number(rule.minDigits) || 0));
    const nzMinD = rule.nonZeroMinDigits != null ? Math.max(minD, Math.min(d, Number(rule.nonZeroMinDigits))) : null;

    if (d === 0) {
      if (rule.metric === "years" || m === "int") return isEn ? "Integer" : "取整數";
      return isEn ? `${ml.en} to integer` : `${ml.zh}至整數`;
    }
    if (minD === d) {
      return isEn
        ? `${ml.en} to ${d} decimal${d > 1 ? "s" : ""} (fixed)`
        : `${ml.zh}至小數第 ${d} 位（補零）`;
    }
    if (nzMinD != null && nzMinD > minD) {
      if (nzMinD === d) {
        return isEn
          ? `${ml.en} to ${d} decimals (non-zero fixed ${nzMinD}, 0 unpadded)`
          : `${ml.zh}至小數第 ${d} 位（非零固定 ${nzMinD} 位，0 去尾零）`;
      }
      return isEn
        ? `${ml.en} to up to ${d} decimals (min ${nzMinD} for non-zero, 0 unpadded)`
        : `${ml.zh}至小數第 ${d} 位（非零至少 ${nzMinD} 位，0 去尾零）`;
    }
    if (minD === 0) {
      return isEn
        ? `${ml.en} to up to ${d} decimal${d > 1 ? "s" : ""} (trim trailing zeros)`
        : `${ml.zh}至小數第 ${d} 位（去尾零）`;
    }
    return isEn
      ? `${ml.en} to ${minD}–${d} decimals`
      : `${ml.zh}至小數第 ${minD}–${d} 位`;
  }

  function scopeText(rule, lang = "zh") {
    if (!rule) return "";
    const isEn = lang === "en";
    const ml = METRIC_LABELS[rule.metric] || { zh: rule.metric || "數值", en: rule.metric || "Value" };
    const cc = rule.curClass === "FX" ? "FX" : "TWD";
    const base = rule.metric === "amount"
      ? (isEn ? `${ml.en} (${CUR_LABEL[cc].en})` : `${ml.zh}（${CUR_LABEL[cc].zh}）`)
      : (isEn ? ml.en : ml.zh);
    if (rule.isCompanyOverride) {
      const cn = isEn ? rule.companyNameEn : rule.companyNameZh;
      if (cn) return isEn ? `${cn} · ${base}` : `${cn}・${base}`;
    }
    return base;
  }

  function resolveRule(metric, opts = {}) {
    const o = opts || {};
    const mKey = METRIC_DEFAULTS[metric] ? metric : (metric === "rate" ? "front_fee" : metric);
    const mode = o.mode === MODES.UNIFIED ? MODES.UNIFIED : MODES.COMPANY;
    const cc = o.curClass ? (o.curClass === "FX" ? "FX" : "TWD") : curClass(o.currency);
    const defGroup = METRIC_DEFAULTS[mKey] || METRIC_DEFAULTS.front_fee;
    const base = defGroup[cc] || defGroup.TWD;

    const profile = o.company ? COMPANY_PROFILES[o.company] || null : null;
    let overrideSpec = null;
    if (mode === MODES.COMPANY && profile && profile.overrides && profile.overrides[mKey]) {
      const ov = profile.overrides[mKey];
      if (ov && (ov.TWD || ov.FX)) overrideSpec = ov[cc] || null;
      else if (ov && typeof ov === "object") overrideSpec = ov;
    }

    const isCompanyOverride = !!overrideSpec;
    const merged = isCompanyOverride ? Object.assign({}, base, overrideSpec) : base;
    const method = normMethod(merged.method);
    const digits = Math.max(0, Number(merged.digits) || 0);
    const minDigits = Math.max(0, Math.min(digits, Number(merged.minDigits) || 0));
    const nonZeroMinDigits = merged.nonZeroMinDigits != null
      ? Math.max(minDigits, Math.min(digits, Number(merged.nonZeroMinDigits)))
      : null;

    const defSrc = DEFAULT_SOURCES[mKey] || DEFAULT_SOURCES.front_fee;
    const rule = {
      metric: mKey,
      company: profile ? profile.id : (o.company || null),
      curClass: cc,
      mode,
      digits,
      minDigits,
      nonZeroMinDigits,
      method,
      isCompanyOverride,
      companyNameZh: profile ? profile.nameZh : null,
      companyNameEn: profile ? profile.nameEn : null,
      scopeZh: "",
      scopeEn: "",
      textZh: "",
      textEn: "",
      sourceZh: isCompanyOverride && profile ? profile.sourceZh : defSrc.zh,
      sourceEn: isCompanyOverride && profile ? profile.sourceEn : defSrc.en,
    };
    rule.scopeZh = scopeText(rule, "zh");
    rule.scopeEn = scopeText(rule, "en");
    rule.textZh = ruleText(rule, "zh");
    rule.textEn = ruleText(rule, "en");
    return rule;
  }

  function formatNumber(value, rule, opts = {}) {
    const r = rule || resolveRule("front_fee");
    const o = opts || {};
    const unit = o.unit == null ? "" : String(o.unit);
    const locale = o.locale || "zh-TW";
    if (value == null || value === "" || typeof value === "boolean") {
      return { value: null, rounded: null, text: "—", display: "—", rule: r };
    }
    const num = typeof value === "number" ? value : Number(value);
    if (!isFinite(num)) {
      return { value: null, rounded: null, text: "—", display: "—", rule: r };
    }

    const digits = Math.max(0, Number(r.digits) || 0);
    const rounded = roundNum(num, digits, r.method || "half_up");
    const minD = Math.max(0, Math.min(digits, Number(r.minDigits) || 0));
    const nzMinD = r.nonZeroMinDigits != null ? Math.max(minD, Math.min(digits, Number(r.nonZeroMinDigits))) : minD;
    const effMin = rounded === 0 ? minD : nzMinD;

    let [intPart, fracPart = ""] = rounded.toFixed(digits).split(".");
    while (fracPart.length > effMin && fracPart.endsWith("0")) {
      fracPart = fracPart.slice(0, -1);
    }
    const neg = intPart.startsWith("-");
    const absInt = neg ? intPart.slice(1) : intPart;
    const groupedInt = (neg ? "-" : "") + absInt.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    const text = fracPart ? groupedInt + "." + fracPart : groupedInt;

    const isEn = String(locale).toLowerCase().startsWith("en");
    let display;
    if (unit === "%") display = text + "%";
    else if (unit === "年") display = isEn ? `${text} yr` : `${text} 年`;
    else if (unit === "TWD") display = isEn ? `TWD ${text}` : `${text} 元`;
    else if (unit) display = `${unit} ${text}`;
    else display = text;

    return { value: num, rounded, text, display, rule: r };
  }

  function formatMetric(value, metric, opts = {}) {
    const o = opts || {};
    const rule = resolveRule(metric, o);
    const unit = o.unit !== undefined ? o.unit : (METRIC_DEFAULT_UNITS[rule.metric] || "");
    return formatNumber(value, rule, { unit, locale: o.locale }).display;
  }

  function listCompanyProfiles(companyIds) {
    if (!companyIds) return COMPANY_ORDER.map((id) => COMPANY_PROFILES[id]);
    const seen = new Set();
    const out = [];
    for (const id of companyIds) {
      if (id && !seen.has(id) && COMPANY_PROFILES[id]) {
        seen.add(id);
        out.push(COMPANY_PROFILES[id]);
      }
    }
    return out;
  }

  root.DecimalRules = {
    MODES,
    METHOD_LABEL,
    METRIC_LABELS,
    METRIC_DEFAULTS,
    COMPANY_PROFILES,
    COMPANY_ORDER,
    curClass,
    resolveRule,
    roundNum,
    formatNumber,
    formatMetric,
    ruleText,
    scopeText,
    listCompanyProfiles,
  };
})(typeof window !== "undefined" ? window : globalThis);
