/* js/compare-core.js — 比較表共用核心（F58）：網頁（經 js/api.js）、agent 工具（agent/tools/compare.js）、匯出都呼叫這裡，三邊的數字才會一樣。
 * 不用打包工具：瀏覽器用 <script> 載入成 window.CompareCore；Node 用 `import "../js/compare-core.js"` 後讀 globalThis.CompareCore（檔案沒有 import／export）。
 * 輸入是 real-data.js 的原始商品（REAL_DATA.products）；比較表的數字由程式產生，AI 不寫數字。
 *
 * 每一格是「格子」：{ value 原始值（不先四捨五入）, display 依取位規則的文字, unit, rounding:{method,digits}, source:{kind,kind_label,label,url,page,as_of}, missing }
 *   missing:true → value 是 null、display「條款未載明」（不是 0）。
 *   來源五類：gov 政府、assoc 公會、clause 公司條款／官網、assumption 假設、mock 模擬（R20：模擬與假設在畫面與匯出都要標示）。
 * 資料限制（docs/plan-比較表.md 2.2）：解約費率逐年用條款附表（data/clauses/clauses.json，tools/extract_clauses.mjs 產生）；
 *   沒有附表或解析不確定的商品，第 1 年＝條款載明的上限、第 2 年起是模擬；佣金率是假設；投資標的是模擬。
 *   後收費用（F70）也用條款附表：back_fee 每月費率逐年、back_fee_fixed 每月定額；讀不成一個數字的顯示「見條款」，不模擬。
 * 跳到 PDF（F68，spec 29a、29b）：opts.docs = { clauses, prospectus }；格子的 source 多帶 doc（"clause"／"prospectus"）、page，
 *   url 有頁碼時結尾是 #page=N；解約費用相關的格子另帶 excerpt（條款附表原文段落）。
 *   有 hl 時是原文段落在 PDF 上的螢光底位置 [{ page, rects:[[x0,y0,x1,y1] 0–1 比例] }]（F69，網頁內 PDF 檢視器用）。
 */
(function (root) {
  "use strict";
  const MAX = 10, MIN = 2, YEARS = 10;
  const MISSING_TEXT = "條款未載明";

  const KINDS = { gov: "政府", assoc: "公會", clause: "公司條款", assumption: "假設", mock: "模擬" };
  const WEAK = { gov: 0, assoc: 0, clause: 0, assumption: 1, mock: 2 };   // 推導值的來源取輸入裡最弱的
  const weakest = (...ks) => ks.filter(Boolean).sort((a, b) => WEAK[b] - WEAK[a])[0] || "clause";

  const COMPANIES = {
    cardif: ["法巴人壽", ["法巴", "法國巴黎", "巴黎人壽", "我們", "自家", "本公司"]], cathay: ["國泰人壽", ["國泰"]], fubon: ["富邦人壽", ["富邦"]],
    kgi: ["凱基人壽", ["凱基"]], taiwanlife: ["台灣人壽", ["台灣人壽", "台壽"]], nanshan: ["南山人壽", ["南山"]], aia: ["友邦人壽", ["友邦", "AIA"]],
    chubb: ["安達人壽", ["安達"]], farglory: ["遠雄人壽", ["遠雄"]], firstlife: ["第一金人壽", ["第一金"]], skl: ["新光人壽", ["新光"]],
    tcblife: ["合作金庫人壽", ["合庫", "合作金庫"]], transglobe: ["全球人壽", ["全球人壽"]], allianz: ["安聯人壽", ["安聯"]], pru: ["保誠人壽", ["保誠"]],
    taishin: ["台新人壽", ["台新"]], yuanta: ["元大人壽", ["元大"]],
  };
  const LINES = { inv: "投資型", par: "分紅", mort: "房貸壽險", usd: "美元利變／年金" };
  const LINE_ALIASES = { inv: ["投資型", "變額", "投資連結"], par: ["分紅"], mort: ["房貸"], usd: ["美元利變", "利變", "年金"] };
  const coName = (id) => (COMPANIES[id] || [id])[0];
  const isSelf = (p) => p && (p.co === "cardif");

  // ---------- 取位（統一由 js/decimal-rules.js 依公司 × 指標決定；支援 company / unified 模式） ----------
  const DR = () => root.DecimalRules;
  const METHOD_ZH = { half_up: "四捨五入", floor: "無條件捨去", ceil: "無條件進位", int: "整數" };
  const ROUNDING = DR() ? DR().METRIC_DEFAULTS : {
    declared_rate: { TWD: { digits: 2, minDigits: 2, method: "half_up" }, FX: { digits: 2, minDigits: 2, method: "half_up" } },
    predetermined_rate: { TWD: { digits: 2, minDigits: 2, method: "half_up" }, FX: { digits: 2, minDigits: 2, method: "half_up" } },
    front_fee: { TWD: { digits: 2, minDigits: 0, method: "half_up" }, FX: { digits: 2, minDigits: 0, method: "half_up" } },
    surrender_rate: { TWD: { digits: 2, minDigits: 0, method: "half_up" }, FX: { digits: 2, minDigits: 0, method: "half_up" } },
    back_fee: { TWD: { digits: 4, minDigits: 0, method: "half_up" }, FX: { digits: 4, minDigits: 0, method: "half_up" } },
    commission_rate: { TWD: { digits: 2, minDigits: 0, method: "half_up" }, FX: { digits: 2, minDigits: 0, method: "half_up" } },
    fund_rate: { TWD: { digits: 2, minDigits: 2, method: "half_up" }, FX: { digits: 2, minDigits: 2, method: "half_up" } },
    amount: { TWD: { digits: 0, minDigits: 0, method: "half_up" }, FX: { digits: 2, minDigits: 2, method: "half_up" } },
    years: { TWD: { digits: 0, minDigits: 0, method: "half_up" }, FX: { digits: 0, minDigits: 0, method: "half_up" } },
  };
  const curClass = (cur) => (DR() ? DR().curClass(cur) : (!cur || cur === "—" || cur === "TWD" ? "TWD" : "FX"));
  const ruleText = (r, lang = "zh") => {
    if (!r) return "";
    if (DR()) return DR().ruleText(r, lang);
    return r.method === "整數" || r.method === "int" ? "取整數" : `${METHOD_ZH[r.method] || r.method}至${r.digits ? `小數第 ${r.digits} 位` : "整數"}`;
  };
  // 十進位取位（避開 1.005 這類浮點誤差；相容舊呼叫 round(v, { method, digits })）
  const shift = (x, e) => { const [m, k = "0"] = String(x).split("e"); return Number(m + "e" + (Number(k) + e)); };
  const round = (v, r) => {
    if (DR()) return DR().roundNum(v, r && r.digits, r && r.method);
    const d = (r && r.digits) || 0, sg = v < 0 ? -1 : 1, m = r && r.method;
    const f = m === "無條件捨去" || m === "floor" ? Math.floor : m === "無條件進位" || m === "ceil" ? Math.ceil : Math.round;
    const out = sg * shift(f(shift(Math.abs(v), d)), -d);
    return out === 0 ? 0 : out;
  };
  const group3 = (s) => s.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  function resolveRule(metric, ctx) {
    const dr = DR();
    const cc = typeof ctx === "string" ? ctx : (ctx && ctx.cc) || "TWD";
    const company = ctx && typeof ctx === "object" ? ctx.co || null : null;
    const mode = ctx && typeof ctx === "object" && ctx.roundingMode === "unified" ? "unified" : "company";
    if (dr) return dr.resolveRule(metric, { company, curClass: cc, mode });
    const d = metric === "years" || (metric === "amount" && cc === "TWD") ? 0 : metric === "back_fee" ? 4 : 2;
    const minD = metric === "declared_rate" || metric === "predetermined_rate" || metric === "fund_rate" || (metric === "amount" && cc === "FX") ? d : 0;
    const method = metric === "years" ? "int" : "half_up";
    return {
      metric, company, curClass: cc, mode, digits: d, minDigits: minD, nonZeroMinDigits: null, method,
      isCompanyOverride: false, companyNameZh: company ? coName(company) : null, companyNameEn: null,
      scopeZh: metric, scopeEn: metric, textZh: d ? `四捨五入至小數第 ${d} 位` : "取整數", textEn: d ? `Round half-up to ${d} decimals` : "Integer",
      sourceZh: "", sourceEn: "",
    };
  }
  function roundingOf(rule) {
    return {
      method: rule.metric === "years" || rule.method === "int" ? "整數" : (METHOD_ZH[rule.method] || "四捨五入"),
      digits: rule.digits,
      minDigits: rule.minDigits,
      nonZeroMinDigits: rule.nonZeroMinDigits,
      scope: rule.scopeZh,
      scopeEn: rule.scopeEn,
      text: rule.textZh,
      textEn: rule.textEn,
    };
  }

  // ---------- 格子 ----------
  const source = (kind, label, o = {}) => ({ kind, kind_label: KINDS[kind], label, url: o.url || null, page: o.page == null ? null : o.page, as_of: o.as_of || null, doc: o.doc || null });
  const pageUrl = (url, page) => (url ? (page ? `${String(url).replace(/#.*$/, "")}#page=${page}` : url) : null);
  const SEE_TEXT = "見條款";   // 條款有寫、但條件太複雜讀不成一個數字（F70）：不猜，請看原文
  const missingCell = (unit, src, text) => ({ value: null, display: text || MISSING_TEXT, unit: unit || null, rounding: null, rule: null, source: src, missing: true });
  function numCell(value, metric, ctx, unit, src) {
    if (value == null || isNaN(value)) return missingCell(unit, src);
    const rule = resolveRule(metric, ctx);
    let display;
    if (DR()) {
      display = DR().formatNumber(value, rule, { unit }).display;
    } else {
      let [i, f = ""] = round(value, rule).toFixed(rule.digits).split(".");
      while (f.length > rule.minDigits && f.endsWith("0")) f = f.slice(0, -1);
      const n = group3(i) + (f ? "." + f : "");
      display = unit === "%" ? n + "%" : unit === "年" ? n + " 年" : unit === "TWD" ? n + " 元" : unit ? `${unit} ${n}` : n;
    }
    return { value, display, unit, rounding: roundingOf(rule), rule, source: src, missing: false };
  }
  const blank = (v) => v == null || v === "" || v === "—";
  const textCell = (value, src) => (blank(value) ? missingCell(null, src) : { value: String(value), display: String(value), unit: null, rounding: null, rule: null, source: src, missing: false });
  const ynCell = (b, src) => (b == null ? missingCell(null, src) : { value: b ? "有" : "無", display: b ? "有" : "無", unit: null, rounding: null, rule: null, source: src, missing: false });

  // ---------- 模擬與假設 ----------
  const hash = (s) => { let h = 2166136261; for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; } return h; };
  const rng = (seed) => { let h = seed || 1; return () => (h = (Math.imul(h, 1664525) + 1013904223) >>> 0) / 4294967296; };
  const r2 = (x) => (DR() ? DR().roundNum(x, 2, "half_up") : Math.round(x * 100) / 100);

  /** 解約費率逐年（第 1–10 年）：條款附表解析得出來（clause.surrender.kind 是 table 或 none）就用條款；
   *  否則第 1 年＝條款的上限（surrMax），第 2 年起依商品編號固定種子模擬 3–8 年遞減到 0。
   *  回傳 { rates[10], years 收取年限, free_from 第幾年起免收（10 年內沒有歸零為 null）, kinds[10], simulated, page?, excerpt?, hl? } 或 null（條款沒載明）。 */
  function surrenderSchedule(p, clause) {
    const fees = p.fees || {};
    const cs = clause && clause.surrender;
    if (cs && (cs.kind === "table" || cs.kind === "none") && Array.isArray(cs.rates) && cs.rates.length === YEARS && cs.rates.every((v) => typeof v === "number")) {
      const rates = cs.rates.slice(), n = rates.map((v) => v > 0).lastIndexOf(true) + 1;
      return { rates, years: n, free_from: n + 1 <= YEARS ? n + 1 : null, kinds: Array(YEARS).fill("clause"), simulated: false, from_table: true, page: cs.page || null, excerpt: cs.excerpt || null, hl: cs.hl || null };
    }
    if (p.surrMax == null) {
      if (fees.surrender === "無") return { rates: Array(YEARS).fill(0), years: 0, free_from: 1, kinds: Array(YEARS).fill("clause"), simulated: false };
      return null;
    }
    const s = r2(p.surrMax);
    if (s === 0) return { rates: Array(YEARS).fill(0), years: 0, free_from: 1, kinds: Array(YEARS).fill("clause"), simulated: false };
    const rnd = rng(hash(p.id));
    const N = 3 + Math.floor(rnd() * 6);              // 收取 3–8 年
    const hold = rnd() < 0.45 ? 1 + Math.floor(rnd() * 2) : 0; // 有的商品前 1–2 年維持上限再遞減
    const rates = [];
    for (let k = 0; k < YEARS; k++) {
      if (k >= N) rates.push(0);
      else if (k < hold) rates.push(s);
      else rates.push(r2((s * (N - k)) / (N - hold)));
    }
    rates[0] = s;
    const n = rates.map((v) => v > 0).lastIndexOf(true) + 1;   // 收取年限依最後的逐年費率算（很小的上限遞減後可能提早變 0）
    return { rates, years: n, free_from: n + 1 <= YEARS ? n + 1 : null, kinds: rates.map((_, k) => (k === 0 ? "clause" : "mock")), simulated: true };
  }

  /** 佣金率逐年（假設）：依繳費方式。躉繳、彈性繳、不定期繳 → 單筆型；有分期、年繳、月繳、定期繳 → 分期型；不知道時投資型當單筆型、其他當分期型。 */
  const COMMISSION = {
    single: { label: "單筆型（躉繳、彈性繳）", rates: [5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5] },
    regular: { label: "分期型（年繳、月繳、分期繳）", rates: [8, 3, 1.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5] },
  };
  const payKind = (p) => {
    const pay = String(p.pay || "");
    if (/分期|年繳|月繳|定期繳|季繳|半年繳/.test(pay.replace(/不定期繳/g, ""))) return "regular";
    if (/躉繳|彈性繳|不定期繳/.test(pay)) return "single";
    return p.line === "inv" ? "single" : "regular";
  };
  const commissionSchedule = (p) => { const k = payKind(p); return { kind: k, label: COMMISSION[k].label, rates: COMMISSION[k].rates.slice() }; };

  /** 後收費用（F70）：條款附表的保單管理費、保單行政費。回傳 { state, rates[10] 每月費率, fixed 文字, tiered, page, excerpt, hl } 或 null（沒有條款資料、費用表沒列這一項）。
   *  state：ok、see（有收但條件太複雜，不猜）。有分級時列最高一級（餘額最低、沒用網路服務），來源會寫明。 */
  const CUR_TEXT = { TWD: "元", USD: "美元", EUR: "歐元", GBP: "英鎊", CAD: "加幣", AUD: "澳幣", NZD: "紐幣", HKD: "港幣", JPY: "日圓", CNY: "人民幣", ZAR: "南非幣" };
  function adminFee(p, clause) {
    const a = clause && clause.admin;
    if (!a || a.kind === "absent") return null;
    const at = { tiered: !!a.tiered, page: a.page || null, excerpt: a.excerpt || null, hl: a.hl || null };
    if (a.kind === "unparsed" || !Array.isArray(a.rates) || a.rates.length !== YEARS) return Object.assign({ state: "see", rates: null, fixed: null }, at);
    const fx = a.fixed, am = fx && fx.amounts.length ? fx.amounts : null, own = am && (am.find(([c]) => c === p.cur) || am.find(([c]) => c === "USD") || am[0]);
    const cond = am ? [fx.years ? `前 ${fx.years} 年` : "", fx.waivable ? "達標免收" : ""].filter(Boolean).join("、") : "";
    return Object.assign({ state: "ok", rates: a.rates.slice(), fixed: own ? `${own[1]} ${CUR_TEXT[own[0]] || own[0]}${cond ? `（${cond}）` : ""}` : "不收" }, at);
  }

  const FORMULAS = {
    break_even: "第一個「累積解約費率 ≥ 累積佣金率」的保單年度；10 年內都沒有就是「10 年內未達」（工程預設，待精算定義）",
    surrender: "條款附表載明的逐年解約費用率",
    surrender_mock: "條款沒有逐年表或解析不確定的商品：第 1 年＝條款載明的上限，第 2 年起依商品編號固定種子模擬 3–8 年遞減到 0",
    commission: "依繳費方式的業界假設：單筆型第 1 年 5%、之後每年 0.5%；分期型第 1–3 年 8%、3%、1.5%，之後每年 0.5%",
  };
  /** break-even：第一個累積解約費率 ≥ 累積佣金率的年度（1 起算）；沒有回 null。 */
  function breakEven(surrender, commission) {
    let cs = 0, cc = 0;
    for (let k = 0; k < Math.min(surrender.length, commission.length); k++) {
      cs += surrender[k]; cc += commission[k];
      if (cs + 1e-9 >= cc) return k + 1;
    }
    return null;
  }

  // ---------- 保險商品的欄位 ----------
  // better：low 越低越有利、high 越高越有利、yes「有」比較有利、null 不比
  const lastVer = (p) => (p.versions || []).reduce((m, v) => (v && v.d && v.d > m ? v.d : m), "") || null;   // 目前條款的日期（最新版本）；上市日用第一版
  const clauseSrc = (p, meta) => source("clause", `${coName(p.co)}商品條款`, { url: p.src, as_of: lastVer(p) || (meta && meta.today) });
  const shelfSrc = (p, meta) => source("clause", "銀行官網上架清單", { url: p.src || null, as_of: meta && meta.today });
  const rateSrc = (p) => source("clause", `${coName(p.co)}官網宣告利率`, { url: p.rateSrc || null, as_of: p.declaredMonth || null });
  const baseSrc = (p, meta) => (p.line === "inv" ? clauseSrc(p, meta) : shelfSrc(p, meta));

  const INS_GROUPS = [
    { id: "basic", label: "基本資料", rows: [
      { key: "company", label: "公司", cell: (p, c) => textCell(coName(p.co), c.base) },
      { key: "product_type", label: "險種細類", cell: (p, c) => textCell(p.sub, c.base) },
      { key: "currency", label: "計價幣別", cell: (p, c) => textCell(p.cur, c.base) },
      { key: "pay", label: "繳費方式", cell: (p, c) => textCell(p.pay, c.base) },
      { key: "status", label: "銷售狀態", cell: (p, c) => textCell(p.status, c.base) },
      { key: "launch", label: "上市", cell: (p, c) => textCell(((p.versions || [])[0] || {}).d || p.launch, c.base) },
      { key: "banks", label: "上架銀行", cell: (p, c) => textCell((p.banks || []).join("、"), c.shelf) },
    ] },
    { id: "fees", label: "費用", rows: [
      { key: "front_fee", label: "前收費用率", unit: "%", better: "low", cell: (p, c) => numCell(p.premCharge, "front_fee", c, "%", c.base) },
      { key: "back_fee", label: "後收費用率（每月）", unit: "%", yearly: true, better: "low", cell: (p, c) => {
        if (!c.adm || !c.adm.rates) return missingCell("%", c.base, c.adm && SEE_TEXT);
        const s = admSrc(c), cells = c.adm.rates.map((v, k) => Object.assign(numCell(v, "back_fee", c, "%", s), { year: k + 1 }));
        return { value: c.adm.rates.slice(), display: cells.map((x) => x.display).join("／"), unit: "%", rounding: cells[0].rounding, rule: cells[0].rule, source: Object.assign({}, s), missing: false, cells };
      } },
      { key: "back_fee_fixed", label: "後收定額（每月）", cell: (p, c) => (c.adm && c.adm.fixed ? textCell(c.adm.fixed, admSrc(c)) : missingCell(null, c.base, c.adm && SEE_TEXT)) },
    ] },
    { id: "surrender", label: "解約與佣金（逐年）", rows: [
      { key: "surrender_years", label: "解約費用收取年限", unit: "年", better: "low", cell: (p, c) => (c.sur ? numCell(c.sur.years, "years", c, "年", src2(c, c.sur.simulated ? "mock" : "clause")) : missingCell("年", c.base)) },
      { key: "surrender_free_from", label: "免收解約費用", unit: "年", better: "low", cell: (p, c) => {
        if (!c.sur) return missingCell("年", c.base);
        const s = src2(c, c.sur.simulated ? "mock" : "clause");
        if (c.sur.free_from == null) return { value: null, rank_value: YEARS + 1, display: `${YEARS} 年內都收`, unit: "年", rounding: null, rule: null, source: s, missing: false };
        const yrRule = resolveRule("years", c);
        return { value: c.sur.free_from, display: `第 ${c.sur.free_from} 年起`, unit: "年", rounding: roundingOf(yrRule), rule: yrRule, source: s, missing: false };
      } },
      { key: "surrender_schedule", label: "解約費率", unit: "%", yearly: true, better: "low", cell: (p, c) => seriesCell(c.sur && c.sur.rates, c.sur && c.sur.kinds, c, "surrender") },
      { key: "commission_schedule", label: "佣金率", unit: "%", yearly: true, cell: (p, c) => seriesCell(c.com.rates, null, c, "commission") },
      { key: "break_even", label: "break-even 年度", unit: "年", better: "low", cell: (p, c) => {
        if (!c.sur) return missingCell("年", c.base);
        const y = breakEven(c.sur.rates, c.com.rates), k = weakest(c.sur.simulated ? "mock" : "clause", "assumption");
        const s = source(k, "程式計算", { as_of: c.meta && c.meta.today });
        if (y == null) return { value: null, rank_value: YEARS + 1, display: `${YEARS} 年內未達`, unit: "年", rounding: null, rule: null, source: s, missing: false, formula: FORMULAS.break_even };
        const yrRule = resolveRule("years", c);
        return { value: y, display: `第 ${y} 年`, unit: "年", rounding: roundingOf(yrRule), rule: yrRule, source: s, missing: false, formula: FORMULAS.break_even };
      } },
    ] },
    { id: "coverage", label: "保障", rows: [
      { key: "death_type", label: "身故給付型態", cell: (p, c) => textCell(p.deathType, c.base) },
      { key: "min_guarantee", label: "最低身故保證", better: "yes", cell: (p, c) => (blank(p.minGuar) ? missingCell(null, c.base) : textCell(p.minGuar, c.base)) },
      { key: "coverage", label: "給付項目", cell: (p, c) => textCell(p.coverage, c.base) },
    ] },
    { id: "other", label: "投資與其他", rows: [
      { key: "declared_rate", label: "宣告利率", unit: "%", better: "high", cell: (p, c) => numCell(p.declared, "declared_rate", c, "%", rateSrc(p)) },
      { key: "distribution", label: "提解／撥回", better: "yes", cell: (p, c) => ynCell(p.feat ? p.feat.dist : null, c.base) },
      { key: "bonus", label: "加值給付", better: "yes", cell: (p, c) => ynCell(p.feat ? p.feat.bonus : null, c.base) },
      { key: "withdrawal", label: "部分提領", better: "yes", cell: (p, c) => ynCell(p.feat ? p.feat.wd : null, c.base) },
    ] },
  ];
  /** 格子加上「跳到 PDF」的資訊（spec 29b）：條款（來源是公司條款、條款網址）優先用條款的頁碼；條款沒有頁碼時用說明書的頁碼；
   *  都沒有頁碼就開條款第 1 頁。模擬、假設的格子不連 PDF（逐年的小格子各自判斷）。source 物件可能共用，一律複製後再改。 */
  const SURR_KEYS = { surrender_years: 1, surrender_free_from: 1, surrender_schedule: 1, break_even: 1 };
  const ADMIN_KEYS = { back_fee: 1, back_fee_fixed: 1 };
  const admSrc = (c) => (c.adm.tiered ? Object.assign({}, c.base, { label: c.base.label + "（有分級，列最高一級）" }) : c.base);
  function docInfo(key, c) {
    if (ADMIN_KEYS[key] && c.adm) return Object.assign({ doc: "clause", page: c.adm.page, url: pageUrl(c.src, c.adm.page), excerpt: c.adm.excerpt }, c.adm.hl ? { hl: c.adm.hl } : {});
    const cp = c.clause && c.clause.pageOf && c.clause.pageOf[key], pp = c.pros && c.pros.pageOf && c.pros.pageOf[key];
    if (SURR_KEYS[key] && c.sur && c.sur.from_table) return Object.assign({ doc: "clause", page: c.sur.page, url: pageUrl(c.src, c.sur.page), excerpt: c.sur.excerpt }, c.sur.hl ? { hl: c.sur.hl } : {});
    if (cp && c.src) return { doc: "clause", page: cp, url: pageUrl(c.src, cp) };
    if (pp) return { doc: "prospectus", page: pp, url: pageUrl(c.pros.url, pp) };
    return c.src ? { doc: "clause", page: null, url: c.src } : null;
  }
  function withDoc(cell, key, c) {
    const d = c && docInfo(key, c); if (!d) return cell;
    // 條款的格子才連；break-even（程式計算）只有用了條款附表才連
    const put = (x) => { if (x.source.kind !== "clause" && !(x.source.label === "程式計算" && d.excerpt)) return x; x.source = Object.assign({}, x.source, d.excerpt ? d : { doc: d.doc, page: d.page, url: d.url }); return x; };
    if (cell.cells) cell.cells = cell.cells.map((x) => put(Object.assign({}, x)));
    return put(cell);
  }
  // 停利機制（has_stop_profit）不在保險商品比較表：移到投資標的比較（spec 第 21 條）；舊的 surrender_max_pct 由逐年費率取代
  function src2(c, kind) { return kind === "clause" ? c.base : source(kind, kind === "mock" ? "模擬（第 1 年取條款上限）" : "假設", { as_of: c.meta && c.meta.today }); }
  function seriesCell(rates, kinds, c, what) {
    if (!rates) return missingCell("%", c.base);
    const metric = what === "commission" ? "commission_rate" : "surrender_rate";
    const cells = rates.map((v, k) => {
      const kind = what === "commission" ? "assumption" : kinds[k];
      const s = kind === "clause" ? c.base : what === "commission" ? source("assumption", `佣金率假設：${c.com.label}`, { as_of: c.meta && c.meta.today }) : source("mock", "模擬（依商品編號固定種子）", { as_of: c.meta && c.meta.today });
      return Object.assign(numCell(v, metric, c, "%", s), { year: k + 1 });
    });
    const k = cells.reduce((a, x) => weakest(a, x.source.kind), "clause");
    return { value: rates.slice(), display: cells.map((x) => x.display).join("／"), unit: "%", rounding: cells[0].rounding, rule: cells[0].rule, source: Object.assign({}, k === "clause" ? c.base : cells.find((x) => x.source.kind === k).source), missing: false, cells };
  }

  // ---------- 投資標的（模擬資料，F62） ----------
  const FUND_TYPES = { fund: "共同基金", etf: "ETF", managed: "代操帳戶", money: "貨幣帳戶" };
  const F = (id, name, type, asset, region, cur, risk, expense, ret1y, ret3y, stop, rebate) => ({ id, name, type, asset, region, cur, risk, expense, ret1y, ret3y, stop, rebate });
  const FUNDS = [
    F("T01", "全球科技股票基金", "fund", "股票", "全球", "USD", 5, 1.75, 18.42, 11.37, null, 0.5),
    F("T02", "美國高收益債券基金", "fund", "債券", "美國", "USD", 3, 1.35, 7.86, 4.12, null, 0.6),
    F("T03", "亞太平衡收益基金", "fund", "平衡", "亞太", "USD", 4, 1.5, 9.31, 5.08, null, 0.45),
    F("T04", "台灣中小型股票基金", "fund", "股票", "台灣", "TWD", 5, 1.6, 22.15, 13.64, null, 0.4),
    F("T05", "全球投資等級債券基金", "fund", "債券", "全球", "USD", 2, 0.95, 4.73, 1.92, null, 0.35),
    F("T06", "台灣高股息 ETF", "etf", "股票", "台灣", "TWD", 4, 0.43, 15.28, 10.51, null, 0),
    F("T07", "美國 20 年期公債 ETF", "etf", "債券", "美國", "USD", 3, 0.15, -2.37, -6.84, null, 0),
    F("T08", "全球 ESG 永續 ETF", "etf", "股票", "全球", "USD", 4, 0.3, 13.62, 8.25, null, 0),
    F("T09", "美國標普 500 ETF", "etf", "股票", "美國", "USD", 4, 0.09, 21.04, 12.86, null, 0),
    F("T10", "穩健收益代操帳戶", "managed", "平衡", "全球", "USD", 3, 1.2, 6.94, 4.57, 8, 0.3),
    F("T11", "積極成長代操帳戶", "managed", "股票", "全球", "USD", 4, 1.4, 14.73, 8.92, 12, 0.3),
    F("T12", "月配息全權委託帳戶", "managed", "平衡", "全球", "TWD", 3, 1.3, 5.82, 3.66, 6, 0.25),
    F("T13", "台幣貨幣帳戶", "money", "貨幣", "台灣", "TWD", 1, 0, 1.35, 1.1, null, 0),
    F("T14", "美元貨幣帳戶", "money", "貨幣", "美國", "USD", 1, 0, 4.12, 3.48, null, 0),
    F("T15", "澳幣貨幣帳戶", "money", "貨幣", "澳洲", "AUD", 1, 0, 3.26, 2.71, null, 0),
    F("T16", "日圓貨幣帳戶", "money", "貨幣", "日本", "JPY", 1, 0, 0.12, 0.05, null, 0),
  ];
  const FUND_AS_OF = "2026-10-31";
  const fundSrc = () => source("mock", "模擬資料", { as_of: FUND_AS_OF });
  const FUND_GROUPS = [
    { id: "basic", label: "基本資料", rows: [
      { key: "type", label: "類型", cell: (f, c) => textCell(FUND_TYPES[f.type], c.base) },
      { key: "asset", label: "資產類別", cell: (f, c) => textCell(f.asset, c.base) },
      { key: "region", label: "投資區域", cell: (f, c) => textCell(f.region, c.base) },
      { key: "currency", label: "計價幣別", cell: (f, c) => textCell(f.cur, c.base) },
      { key: "risk", label: "風險等級", better: "low", cell: (f, c) => ({ value: f.risk, display: "RR" + f.risk, unit: null, rounding: null, rule: null, source: c.base, missing: false }) },
    ] },
    { id: "cost", label: "費用與退佣", rows: [
      { key: "expense", label: "費用率（年）", unit: "%", better: "low", cell: (f, c) => numCell(f.expense, "fund_rate", c, "%", c.base) },
      { key: "rebate", label: "退佣（給保險公司）", unit: "%", better: "high", cell: (f, c) => numCell(f.rebate, "fund_rate", c, "%", c.base) },
    ] },
    { id: "perf", label: "績效", rows: [
      { key: "ret1y", label: "近 1 年報酬", unit: "%", better: "high", cell: (f, c) => numCell(f.ret1y, "fund_rate", c, "%", c.base) },
      { key: "ret3y", label: "近 3 年年化報酬", unit: "%", better: "high", cell: (f, c) => numCell(f.ret3y, "fund_rate", c, "%", c.base) },
    ] },
    { id: "mech", label: "機制", rows: [
      { key: "stop_profit", label: "停利機制", better: "yes", cell: (f, c) => ({ value: f.stop == null ? "無" : "有", display: f.stop == null ? "無" : `有（報酬達 ${f.stop}%）`, unit: null, rounding: null, rule: null, source: c.base, missing: false }) },
    ] },
  ];

  // ---------- 比較：差異、▲▼、跟基準比 ----------
  const cmpVal = (cell) => (cell.missing ? null : cell.rank_value != null ? cell.rank_value : cell.value); // 「10 年內未達」這類排在最後
  function judge(row, ids, cells, baseId) {
    const vals = ids.map((id) => cmpVal(cells[id]));
    const known = vals.filter((v) => v != null).map((v) => JSON.stringify(v));
    row.differs = new Set(known).size > 1;
    row.best = []; row.worst = []; row.vs_base = {};
    if (!row.better || row.yearly) return row;
    const score = (v) => (v == null ? null : row.better === "yes" ? (v === "有" ? 1 : v === "無" ? 0 : null) : typeof v === "number" ? (row.better === "low" ? -v : v) : null);
    const sc = ids.map((id) => [id, score(cmpVal(cells[id]))]).filter(([, s]) => s != null);
    if (sc.length >= 2 && new Set(sc.map((x) => x[1])).size > 1) {
      const hi = Math.max(...sc.map((x) => x[1])), lo = Math.min(...sc.map((x) => x[1]));
      row.best = sc.filter((x) => x[1] === hi).map((x) => x[0]);
      row.worst = sc.filter((x) => x[1] === lo).map((x) => x[0]);
    }
    const b = baseId && sc.find((x) => x[0] === baseId);
    if (b) for (const [id, s] of sc) if (id !== baseId) row.vs_base[id] = s > b[1] ? "better" : s < b[1] ? "worse" : "same";
    return row;
  }

  const err = (code, message) => Object.assign(new Error(message), { code });
  function pickIds(ids, max) {
    if (ids != null && !Array.isArray(ids)) throw err("bad_request", "ids 要是編號的陣列");
    const out = [];
    for (const id of ids || []) if (id && !out.includes(id)) out.push(String(id));
    if (out.length < MIN || out.length > max) throw err("bad_request", `請選 ${MIN}–${max} 張`);
    return out;
  }

  /** 保險商品比較表。products：REAL_DATA.products；ids：商品編號；opts：{ meta（REAL_DATA.meta）, base（基準編號；預設第一張法巴商品）, pinSelf（法巴排最左，預設 true）, rule（相似規則物件或代碼）, roundingMode（"company" 預設｜"unified"）, max } */
  function build(products, ids, opts = {}) {
    const max = opts.max || MAX;
    ids = pickIds(ids, max);
    const byId = new Map((products || []).map((p) => [p.id, p]));
    const miss = ids.filter((id) => !byId.has(id));
    if (miss.length) throw err("not_found", "找不到商品 " + miss.join("、"));
    let ps = ids.map((id) => byId.get(id));
    if (opts.pinSelf !== false) ps = ps.filter(isSelf).concat(ps.filter((p) => !isSelf(p)));
    const meta = opts.meta || {};
    const roundingMode = opts.roundingMode === "unified" ? "unified" : "company";
    const baseId = opts.base && ps.some((p) => p.id === opts.base) ? opts.base : (ps.find(isSelf) || {}).id || null;
    const docs = opts.docs || {}, clauseOf = (id) => (docs.clauses && docs.clauses[id]) || null;
    const prosOf = (id) => { const x = docs.prospectus && docs.prospectus[id]; return x && x.status === "ok" && x.url ? x : null; };
    const ctx = new Map(ps.map((p) => [p.id, { co: p.co, cc: curClass(p.cur), roundingMode, base: baseSrc(p, meta), shelf: shelfSrc(p, meta), sur: surrenderSchedule(p, clauseOf(p.id)), com: commissionSchedule(p), adm: adminFee(p, clauseOf(p.id)), meta,
      clause: clauseOf(p.id), pros: prosOf(p.id), src: p.src || null }]));
    return assemble("insurance", ps.map((p) => ({ id: p.id, name: p.short && p.auto ? p.short : p.name, full_name: p.name, company: p.co, company_name: coName(p.co), line: p.line, line_name: LINES[p.line] || p.line,
      is_self: isSelf(p), cur_class: curClass(p.cur), src: p.src || null, as_of: lastVer(p) || meta.today || null, is_mock: false,
      docs: { clause: p.src || null, prospectus: (prosOf(p.id) || {}).url || null } })),
    INS_GROUPS, (row, p) => withDoc(row.cell(byId.get(p.id), ctx.get(p.id)), row.key, ctx.get(p.id)), baseId, opts, meta, roundingMode);
  }

  /** 投資標的比較表（模擬資料）。ids：T01…；opts 同 build。 */
  function buildFunds(ids, opts = {}) {
    ids = pickIds(ids, opts.max || MAX);
    const byId = new Map(FUNDS.map((f) => [f.id, f]));
    const miss = ids.filter((id) => !byId.has(id));
    if (miss.length) throw err("not_found", "找不到投資標的 " + miss.join("、"));
    const fs = ids.map((id) => byId.get(id));
    const roundingMode = opts.roundingMode === "unified" ? "unified" : "company";
    const baseId = opts.base && ids.includes(opts.base) ? opts.base : null;
    return assemble("funds", fs.map((f) => ({ id: f.id, name: f.name, full_name: f.name, company: null, company_name: FUND_TYPES[f.type], type: f.type, is_self: false, cur_class: curClass(f.cur), src: null, as_of: FUND_AS_OF, is_mock: true })),
      FUND_GROUPS, (row, x) => row.cell(byId.get(x.id), { co: null, cc: curClass(byId.get(x.id).cur), roundingMode, base: fundSrc() }), baseId, opts, { today: FUND_AS_OF }, roundingMode);
  }

  function assemble(kind, items, GROUPS, cellOf, baseId, opts, meta, roundingMode = "company") {
    const ids = items.map((x) => x.id), kinds = new Set(), scopes = new Map();
    const groups = GROUPS.map((g) => ({ id: g.id, label: g.label, rows: g.rows.map((def) => {
      const cells = {};
      for (const it of items) {
        const c = cellOf(def, it); cells[it.id] = c; kinds.add(c.source.kind);
        for (const x of c.cells || [c]) {
          if (x.rule) {
            if (!scopes.has(x.rule.scopeZh)) {
              scopes.set(x.rule.scopeZh, {
                scope: x.rule.scopeZh,
                scopeEn: x.rule.scopeEn,
                text: x.rule.textZh,
                textEn: x.rule.textEn,
                metric: x.rule.metric,
                company: x.rule.isCompanyOverride ? x.rule.company : null,
                isCompanyOverride: !!x.rule.isCompanyOverride,
                sourceZh: x.rule.sourceZh,
                sourceEn: x.rule.sourceEn,
              });
            }
          } else if (x.rounding && x.rounding.scope && !scopes.has(x.rounding.scope)) {
            scopes.set(x.rounding.scope, { scope: x.rounding.scope, text: x.rounding.text || ruleText(x.rounding) });
          }
        }
      }
      return judge({ key: def.key, label: def.label, unit: def.unit || null, better: def.better || null, yearly: !!def.yearly, cells }, ids, cells, baseId);
    }) }));
    const rule = opts.rule ? (typeof opts.rule === "string" ? (kind === "funds" ? FUND_RULES : RULES)[opts.rule] || null : opts.rule) : null;
    const companyRules = kind === "insurance" && DR() ? DR().listCompanyProfiles(items.map((p) => p.company)) : [];
    return {
      kind, products: items, groups, base_id: baseId, years: YEARS,
      differing_fields: groups.flatMap((g) => g.rows.filter((r) => r.differs).map((r) => r.key)),
      similarity_rule: rule ? { id: rule.id, name: rule.name, text: ruleDescribe(rule) } : null,
      rounding_mode: roundingMode,
      rounding_rules: [...scopes.values()],
      company_rules: companyRules,
      source_kinds: [...kinds].sort((a, b) => WEAK[a] - WEAK[b]).map((k) => ({ kind: k, label: KINDS[k] })),
      as_of: meta.snapshot_at || meta.today || null,
      formulas: kind === "insurance" ? Object.assign({}, FORMULAS) : {},
    };
  }

  // ---------- 「相似」規則（F65；具體條件是工程預設，spec 待確認 2） ----------
  // 條件值 true＝跟基準商品相同；字串／陣列＝指定值（自訂分類用）
  const RULES = {
    pm: { id: "pm", role: "pm", name: "商品規格", criteria: { line: true, sub: true, cur: true, pay: true } },
    actuary: { id: "actuary", role: "actuary", name: "精算", criteria: { line: true, sub: true, cur: true } },
    marketing: { id: "marketing", role: "marketing", name: "行銷", criteria: { line: true, status: true } },
    channel: { id: "channel", role: "channel", name: "通路", criteria: { line: true, banks: true, segment: true } },   // spec 46：同銀行上架、同客群（基準沒有客群資料時不比）
    investment: { id: "investment", role: "investment", name: "投資型商品", criteria: { line: true, sub: true, cur: true } },
    exec: { id: "exec", role: "exec", name: "主管", criteria: { line: true, onePerCompany: true } },
  };
  const CRIT_LABEL = { line: "險種", sub: "險種細類", cur: "幣別", pay: "繳費方式", status: "銷售狀態", banks: "上架銀行", segment: "客群", company: "公司", onePerCompany: "每家公司一張", asset: "資產類別", risk: "風險等級", type: "類型" };
  const CUR_NAME = { TWD: "台幣", FX: "外幣" };
  function ruleDescribe(rule) {
    const c = rule.criteria || {};
    return Object.entries(c).filter(([, v]) => v != null && v !== false && !(Array.isArray(v) && !v.length)).map(([k, v]) => {
      if (k === "onePerCompany") return CRIT_LABEL[k];
      if (v === true) return `同${CRIT_LABEL[k]}`;
      const vs = [].concat(v).map((x) => (k === "line" ? LINES[x] || x : k === "cur" ? CUR_NAME[x] || x : k === "company" ? coName(x) : x));
      return `${CRIT_LABEL[k]}：${vs.join("、")}`;
    }).join("、");
  }
  const tokens = (s) => String(s || "").split(/[／、,，/]/).map((x) => x.trim()).filter((x) => x && x !== "—");
  const overlap = (a, b) => { const B = new Set(b); return a.some((x) => B.has(x)); };
  const payClass = (x) => (/躉繳/.test(x) ? "躉繳" : /彈性|不定期/.test(x) ? "彈性" : "分期");
  const payTokens = (p) => tokens(p.pay).map(payClass);
  function matches(p, base, c) {
    const one = (k, v, f) => (v === true ? (base ? f(base) : null) : v);
    for (const [k, v] of Object.entries(c)) {
      if (v == null || v === false || (Array.isArray(v) && !v.length) || k === "onePerCompany") continue;   // 空陣列＝不限（跟 ruleDescribe 一致）
      if (k === "line") { const want = one(k, v, (b) => b.line); if (want != null && ![].concat(want).includes(p.line)) return false; }
      else if (k === "cur") { const want = one(k, v, (b) => curClass(b.cur)); if (want != null && ![].concat(want).map(curClass).includes(curClass(p.cur))) return false; }
      // 基準商品這個欄位沒資料（「—」）時不比，不然一張都挑不到
      else if (k === "sub") { if (v === true) { const bt = base ? tokens(base.sub) : []; if (bt.length && !overlap(tokens(p.sub), bt)) return false; } else if (!overlap(tokens(p.sub), [].concat(v))) return false; }
      else if (k === "pay") { if (v === true) { const bt = base ? payTokens(base) : []; if (bt.length && !overlap(payTokens(p), bt)) return false; } else if (!overlap(payTokens(p), [].concat(v).map(payClass))) return false; }
      else if (k === "status") { const want = one(k, v, (b) => b.status); if (want != null && ![].concat(want).includes(p.status)) return false; }
      else if (k === "banks") { const want = v === true ? (base && base.banks && base.banks.length ? base.banks : null) : [].concat(v); if (want != null && !overlap(p.banks || [], want)) return false; }
      else if (k === "segment") { const bs = v === true ? (base ? tokens(base.segment) : []) : [].concat(v); if (bs.length && !overlap(tokens(p.segment), bs)) return false; }
      else if (k === "company") { if (![].concat(v).includes(p.co)) return false; }
    }
    return true;
  }
  const dist = (p, base) => {
    if (!base) return 0;
    const d = (a, b, span) => (a == null || b == null ? 0.5 : Math.min(1, Math.abs(a - b) / span));
    return d(p.premCharge, base.premCharge, 5) + d(p.surrMax, base.surrMax, 8) + d(p.declared, base.declared, 1) + (p.cur === base.cur ? 0 : 0.3);
  };

  /** 依相似規則找商品。products：REAL_DATA.products；opts：{ base 基準編號, rule 規則物件或角色代碼, limit（含基準，預設 8，上限 MAX）, companies（只挑這些公司，基準以外）}。
   *  回傳 { rule:{id,name,text}, base_id, ids, total }：基準排第一（沒有基準時法巴排前面），每家公司最多 ⌈limit/3⌉ 張（每家一張的規則就一張）。 */
  function similar(products, opts = {}) {
    const rule = typeof opts.rule === "string" ? RULES[opts.rule] : opts.rule || RULES.pm;
    if (!rule) throw err("bad_request", "沒有這個相似規則：" + opts.rule);
    const limit = Math.max(MIN, Math.min(opts.limit || 8, MAX));
    const base = opts.base ? (products || []).find((p) => p.id === opts.base) : null;
    if (opts.base && !base) throw err("not_found", "找不到商品 " + opts.base);
    const c = rule.criteria || {};
    let cand = (products || []).filter((p) => (!base || p.id !== base.id) && matches(p, base, c) && (!opts.companies || !opts.companies.length || opts.companies.includes(p.co)));
    const total = cand.length;
    cand = cand.map((p) => ({ p, d: dist(p, base) })).sort((a, b) => (isSelf(b.p) - isSelf(a.p)) * (base ? 0 : 1) || a.d - b.d || String(a.p.id).localeCompare(String(b.p.id)));
    const perCo = c.onePerCompany ? 1 : Math.ceil(limit / 3), count = {}, out = base ? [base.id] : [];
    if (base) count[base.co] = isSelf(base) && !c.onePerCompany ? perCo - 1 : 1;   // 基準是法巴時，法巴其他同類商品最多再放 1 張，其餘留給競品
    // 有指定公司時，先讓每家都至少有一張
    if (opts.companies && opts.companies.length) for (const co of opts.companies) { const x = cand.find((y) => y.p.co === co && !out.includes(y.p.id)); if (x && out.length < limit) { out.push(x.p.id); count[co] = (count[co] || 0) + 1; } }
    for (const { p } of cand) {
      if (out.length >= limit) break;
      if (out.includes(p.id) || (count[p.co] || 0) >= perCo) continue;
      out.push(p.id); count[p.co] = (count[p.co] || 0) + 1;
    }
    return { rule: { id: rule.id || "custom", name: rule.name, text: ruleDescribe(rule) }, base_id: base ? base.id : null, ids: out, total };
  }
  const ruleForRole = (role) => RULES[role] || RULES.pm;

  // 投資標的的「相似」（spec 47：同資產類別、同風險等級）。條件值 true＝跟基準相同
  const FUND_RULES = {
    "f:ar": { id: "f:ar", role: "investment", name: "同資產類別＋同風險等級", criteria: { asset: true, risk: true } },
    "f:asset": { id: "f:asset", name: "同資產類別", criteria: { asset: true } },
    "f:risk": { id: "f:risk", name: "同風險等級", criteria: { risk: true } },
    "f:type": { id: "f:type", name: "同類型", criteria: { type: true } },
  };
  /** 依規則找相似的投資標的。opts：{ base 基準編號（必填）, rule 規則編號或物件, limit（含基準，預設 8） }。回傳 { rule, base_id, ids, total }：基準排第一，其餘依風險等級、費用率、幣別接近的排前面。 */
  function similarFunds(opts = {}) {
    const rule = typeof opts.rule === "string" ? FUND_RULES[opts.rule] : opts.rule || FUND_RULES["f:ar"];
    if (!rule) throw err("bad_request", "沒有這個相似規則：" + opts.rule);
    const base = FUNDS.find((f) => f.id === opts.base);
    if (!base) throw err(opts.base ? "not_found" : "bad_request", opts.base ? "找不到投資標的 " + opts.base : "要給基準標的");
    const limit = Math.max(MIN, Math.min(opts.limit || 8, MAX)), c = rule.criteria || {};
    const cand = FUNDS.filter((f) => f.id !== base.id && Object.entries(c).every(([k, v]) => !v || (v === true ? f[k] === base[k] : [].concat(v).includes(f[k]))));
    const d = (f) => Math.abs(f.risk - base.risk) + Math.abs(f.expense - base.expense) + (f.cur === base.cur ? 0 : 0.3) + (f.type === base.type ? 0 : 0.2);
    const ids = [base.id].concat(cand.sort((a, b) => d(a) - d(b) || a.id.localeCompare(b.id)).slice(0, limit - 1).map((f) => f.id));
    return { rule: { id: rule.id || "custom", name: rule.name, text: ruleDescribe(rule) }, base_id: base.id, ids, total: cand.length };
  }

  // ---------- 匯出（F64）：原始值、單位、取位規則、來源 ----------
  /** 回傳 R.exportXLSX 用的 sheets：比較表（原始數值）、逐年、來源、說明。opts：{ title, rule, exported_at } */
  function exportSheets(table, opts = {}) {
    const ps = table.products, names = ps.map((p) => `${p.company_name}｜${p.name}`);
    const raw = (c) => (c.missing ? c.display : c.value == null || Array.isArray(c.value) || typeof c.value === "string" ? c.display : c.value);   // 數字寫原始值，文字寫顯示文字（例如「有（報酬達 8%）」）
    const ruleOf = (row) => {
      const cells = ps.map((p) => row.cells[p.id]).filter((x) => x.rule || x.rounding);
      if (!cells.length) return "";
      const rs = [...new Set(cells.map((x) => (x.rule ? `${x.rule.scopeZh}：${x.rule.textZh}` : `${x.rounding.scope || ""}：${x.rounding.text || ruleText(x.rounding)}`)))];
      return rs.join("；");
    };
    const main = [["分組", "欄位", "單位", "取位規則", ...names]];
    const yearly = [["項目", "保單年度", "單位", ...names]];
    const src = [["商品", "欄位", "來源類別", "來源", "網址", "頁碼", "資料日期"]];
    for (const g of table.groups) for (const row of g.rows) {
      if (row.yearly) {
        main.push([g.label, row.label, row.unit || "", ruleOf(row), ...ps.map((p) => (row.cells[p.id].missing ? row.cells[p.id].display : "見「逐年」工作表"))]);
        for (let k = 0; k < table.years; k++) yearly.push([row.label, k + 1, row.unit || "", ...ps.map((p) => { const c = row.cells[p.id]; return c.missing ? c.display : c.cells[k].value; })]);
      } else main.push([g.label, row.label, row.unit || "", ruleOf(row), ...ps.map((p) => raw(row.cells[p.id]))]);
      for (const p of ps) {
        const c = row.cells[p.id];
        for (const x of c.cells || [c]) src.push([`${p.company_name}｜${p.name}`, row.label + (x.year ? ` 第 ${x.year} 年` : ""), x.source.kind_label, x.source.label, x.source.url || "", x.source.page == null ? "" : x.source.page, x.source.as_of || ""]);
      }
    }
    const modeLabel = table.rounding_mode === "unified" ? "統一比較基準（台灣壽險業標準）" : "依各公司條款／官網慣例";
    const note = [["項目", "內容"], ["比較表", opts.title || (table.kind === "funds" ? "投資標的比較" : "保險商品比較")], ["資料日期", table.as_of || ""], ["匯出時間", opts.exported_at || ""],
      ["相似規則", table.similarity_rule ? `${table.similarity_rule.name}（${table.similarity_rule.text}）` : "手動選擇"],
      ["取位模式", modeLabel],
      ...table.rounding_rules.map((r) => ["取位規則：" + r.scope, r.text]),
      ...(table.company_rules || []).map((cp) => [`公司慣例：${cp.nameZh}`, `${cp.summaryZh}（來源：${cp.sourceZh}）`]),
      ["數值", "比較表工作表寫原始數值（沒有四捨五入）；畫面依取位規則顯示"],
      ["來源類別", table.source_kinds.map((k) => k.label).join("、")],
      ...(table.source_kinds.some((k) => k.kind === "mock" || k.kind === "assumption") ? [["模擬與假設", "來源類別是「模擬」「假設」的數字不是真實資料，不能當真實資料引用（R20）"]] : []),
      ...Object.entries(table.formulas || {}).map(([k, v]) => [{ break_even: "break-even 公式", surrender: "解約費率逐年", surrender_mock: "解約費率逐年（模擬）", commission: "佣金率逐年" }[k] || k, v])];
    return [{ name: "比較表", rows: main }].concat(table.kind === "insurance" ? [{ name: "逐年", rows: yearly }] : []).concat([{ name: "來源", rows: src }, { name: "說明", rows: note }]);
  }

  /** 給 agent 的精簡版：每列只有顯示文字與來源類別，模型看得懂、不會太長。 */
  function compact(table) {
    return {
      kind: table.kind, as_of: table.as_of, base_id: table.base_id, similarity_rule: table.similarity_rule,
      rounding_mode: table.rounding_mode, rounding_rules: table.rounding_rules,
      products: table.products.map((p) => ({ id: p.id, company: p.company_name, name: p.name, is_self: p.is_self })),
      rows: table.groups.flatMap((g) => g.rows.map((r) => ({ group: g.label, field: r.label, differs: r.differs, best: r.best, worst: r.worst,
        values: Object.fromEntries(table.products.map((p) => { const c = r.cells[p.id]; return [p.id, c.source.kind === "clause" ? c.display + (/有分級/.test(c.source.label) ? "（有分級，這是最高一級）" : "") : `${c.display}（${c.source.kind_label}）`]; })) }))),
      differing_fields: table.differing_fields, formulas: table.formulas,
    };
  }

  /** 從一句話找公司代碼與險種（小助手與 agent 共用）。 */
  function findCompanies(text) {
    const s = String(text || ""), out = [];
    for (const [id, [name, al]] of Object.entries(COMPANIES)) if ([name].concat(al).some((a) => s.includes(a))) out.push(id);
    return out;
  }
  function findLine(text) {
    const s = String(text || "");
    for (const [id, al] of Object.entries(LINE_ALIASES)) if (al.some((a) => s.includes(a))) return id;
    return null;
  }

  root.CompareCore = {
    MAX, MIN, YEARS, MISSING_TEXT, KINDS, COMPANIES, LINES, ROUNDING, FORMULAS, COMMISSION, RULES, FUNDS, FUND_TYPES, CRIT_LABEL,
    curClass, round, coName, surrenderSchedule, commissionSchedule, adminFee, breakEven, build, buildFunds, similar, similarFunds, FUND_RULES, ruleForRole, ruleDescribe, matches,
    exportSheets, compact, findCompanies, findLine,
  };
})(typeof window !== "undefined" ? window : globalThis);
