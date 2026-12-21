/* agent/tools/market.js — 市場業績統計（F145，唯讀）：各公司每月初年度保費等價（FYPE）、全業界每月初年度保費（投資型／傳統型）、
 * 通路別、各公司每年保費收入。資料是 data/market/stats.json，計算跟商品頁「業績趨勢」同一份（js/market-stats.js）。
 * 單一商品的銷量不公開：問某張商品賣多少，回答要說只有公司層級的數字。編號：M-fyp（市場業績統計）。
 * managed_account（F146）：全委帳戶（類全委）的平台資料 data/market/managed-accounts.json：代操機構、費用、淨值、含／不含撥回報酬、撥回紀錄、程式算的撥回率與波動。編號：M-acct。
 * declared_rates（F147）：各公司官網宣告利率最近 36 個月（data/market/declared-rates.json，含停售商品；2022 年起的在 declared-rates-history.json），
 *   計算跟商品頁「宣告利率歷史」、市場數據「各公司宣告利率」同一份（js/declared-rates.js）。編號：M-declared。
 * dividend_realization（F147）：各公司官網公布的分紅保單紅利實現率（data/market/dividend-realization.json），計算跟商品頁「紅利實現率」、
 *   市場數據「分紅保單紅利實現率」同一份（js/dividend-realization.js）。依法規不比較公司或商品優劣：只並列原文數字。編號：M-dividend。
 * bank_shelf（F148）：9 家銀行官網列出的保險商品（REAL_DATA.shelf，js/data-fixes.js 併進 data/market/bank-shelf.js 的六家），
 *   計算跟市場數據「銀行架上商品」同一份（js/bank-shelf.js）。張數是官網列出的商品，不是銷量。編號：M-shelf。 */
import "../../js/market-stats.js";
import "../../js/declared-rates.js";
import "../../js/dividend-realization.js";
import "../../js/bank-shelf.js";
import "../../js/decimal-rules.js";
import { market, site } from "../../api/_agent/data.js";

const MS = globalThis.MarketStats;
const CO = Object.keys(MS.CO_NAME);

export const market_stats = {
  name: "market_stats", readOnly: true,
  description: "壽險業的一手業績統計：某家公司每月的初年度保費等價（FYPE，保發中心速報；可選險別 life 人壽、annuity 年金、total 全部）、今年累計、市占、排名、每年保費收入；全業界每月初年度保費（投資型／傳統型）、壽險公會最新一期的通路別（壽險公司自己、銀行經代保代、傳統經代）、每年保費收入的來源別。問銷量、業績、市占、通路、FYP 時用。單一商品的銷量不公開，沒有商品層級的數字。",
  schema: { type: "object", additionalProperties: false, properties: {
    company: { type: "string", enum: CO, description: "公司代碼；不給就只回全業界" },
    line: { type: "string", enum: ["life", "annuity", "total"], description: "險別；不給就三種都回" },
    months: { type: "integer", minimum: 6, maximum: 72, description: "全業界每月資料取最近幾個月，預設 24" } } },
  run({ company, line, months }) {
    const s = market("stats");
    if (!s) return { error: "沒有市場業績統計（data/market/stats.json）", refs: [] };
    return Object.assign(MS.summary(s, { company, line, months }), { refs: ["M-fyp"] });
  },
};

// ---------- 全委帳戶（F146） ----------
const SHORT = (n) => String(n || "").replace(/[（(][*※]?(?:全權委託帳戶之|投資帳戶之|本全權委託帳戶|本投資帳戶|撥回率或|本投資標的|本標的)[^）)]*[）)]/g, "").replace(/[*※]/g, "").trim();
const NK = (s) => String(s || "").normalize("NFKC").replace(/\s+/g, "").toLowerCase();
const SPAN = (col) => String(col).replace(/\(%\)$/, "").replace(/^近/, "");
const at = (a, which, span) => { const P = a.perf; if (!P || !P[which]) return null; const i = P.cols.findIndex((x) => SPAN(x) === span); return i < 0 ? null : P[which][i]; };
const CO_NAMES = { cardif: "法國巴黎人壽", cathay: "國泰人壽", fubon: "富邦人壽", kgi: "凱基人壽", taiwanlife: "台灣人壽" };
const SORT = { payout: (a) => a.calc && a.calc.payout ? a.calc.payout.yield_12m : null, ret1: (a) => at(a, "with", "一年"), ret3: (a) => at(a, "with", "三年"), vol: (a) => a.calc ? a.calc.vol_3y : null, fee: (a) => parseFloat(a.fee_mgmt) || null };
const payRow = (r) => ({ 日期: r[0], 基準日淨值: r[3], 每單位金額: r[4], 新增單位: r[6], 年化撥回率: r[5] });
/** 每年的撥回次數與每單位合計（完整紀錄 data/market/managed-history.json；主檔只留最近 12 筆） */
function byYear(k, a) {
  const P = market("managed-history"), rows = (P && P.payouts && P.payouts[k]) || a.payouts || [], y = {};
  for (const r of rows) { const yr = String(r[0] || "").slice(0, 4); if (!yr) continue; const o = (y[yr] ||= { 年: yr, 次數: 0, 每單位合計: 0 }); o.次數++; if (r[4] != null) o.每單位合計 = Math.round((o.每單位合計 + r[4]) * 1e6) / 1e6; }
  return Object.values(y).sort((p, q) => q.年.localeCompare(p.年));
}
/** 一個帳戶給模型看的樣子：數字照抄或程式算好（撥回率、波動、最大跌幅標「試算」） */
function card(a, full) {
  const o = { 代碼: a.code, 公司: CO_NAMES[a.co] || a.co, 名稱: SHORT(a.name), 代操機構: a.manager, 幣別: a.cur, 風險等級: a.risk, 經理費: a.fee_mgmt, 保管費: a.fee_custody,
    成立日: a.inception, 最新淨值: a.nav_last ? `${a.nav_last[1]}（${a.nav_last[0]}）` : null, 撥回方式: a.payout_method || a.income_type || null, 撥回頻率: a.payout_freq,
    "近1年報酬_含撥回(%)": at(a, "with", "一年"), "近1年報酬_不含撥回(%)": at(a, "without", "一年"), "近3年報酬_含撥回(%)": at(a, "with", "三年"), "近3年報酬_不含撥回(%)": at(a, "without", "三年"),
    "近12個月撥回率_試算(%)": a.calc && a.calc.payout ? a.calc.payout.yield_12m : null, 近12個月撥回次數: a.calc && a.calc.payout ? a.calc.payout.n_12m : null,
    "近3年波動_試算(%)": a.calc ? a.calc.vol_3y : null, "近1年最大跌幅_試算(%)": a.calc ? a.calc.mdd_1y : null, 平台公布標準差: a.sd || (a.sd_group != null ? { 年化: a.sd_group } : null),
    來源: a.source && a.source.url };
  if (full) Object.assign(o, { 全名: a.name, 經理人: a.pm, 投資範圍: a.scope, 類型: a.kind, 撥回規則: a.payout_rule_text || a.payout_rule || null, 撥回計算方式: a.payout_calc_text || null,
    最近撥回: (a.payouts || []).slice(-12).reverse().map(payRow), 撥回總筆數: a.payouts_n, 連結保單: (a.policies || []).slice(0, 30), 文件: a.docs });
  for (const k of Object.keys(o)) if (o[k] == null || (Array.isArray(o[k]) && !o[k].length)) delete o[k];
  return o;
}
export const managed_account = {
  name: "managed_account", readOnly: true,
  description: "全委帳戶（類全委、委託投信代操的投資帳戶）的一手資料，來源是保險公司投資標的平台（法巴、國泰、富邦、凱基、台灣人壽）：代操機構、經理費與保管費、成立日、最新淨值、近 1／3 年報酬（含撥回與不含撥回，照抄平台）、近 12 個月撥回率與次數、近 3 年波動、近 1 年最大跌幅（後三項是程式試算）、撥回紀錄、連結的保單。可以用名稱關鍵字或代碼找，或依撥回率、報酬、波動、經理費排序。",
  schema: { type: "object", additionalProperties: false, properties: {
    query: { type: "string", description: "帳戶名稱關鍵字、代操機構（例如 安聯、聯博）或代碼（例如 DMA009）；可以空白" },
    company: { type: "string", enum: Object.keys(CO_NAMES), description: "只看這家保險公司" },
    sort: { type: "string", enum: Object.keys(SORT), description: "payout 撥回率、ret1 近 1 年含撥回報酬、ret3 近 3 年含撥回報酬、vol 近 3 年波動、fee 經理費；高到低（vol、fee 低到高）" },
    limit: { type: "integer", minimum: 1, maximum: 20, description: "最多回幾個，預設 8" } } },
  run({ query, company, sort, limit = 8 }) {
    const M = market("managed-accounts");
    if (!M || !M.accounts) return { error: "沒有全委帳戶資料（data/market/managed-accounts.json）", refs: [] };
    let xs = Object.values(M.accounts);
    if (company) xs = xs.filter((a) => a.co === company);
    if (query && query.trim()) {
      const ws = query.trim().split(/\s+/).map(NK);
      xs = xs.filter((a) => { const h = NK([a.code, ...(a.alias_codes || []), a.name, a.manager, a.group_name].join(" ")); return ws.every((w) => h.includes(w)); });
    }
    const total = xs.length;
    if (sort) { const f = SORT[sort], asc = sort === "vol" || sort === "fee"; xs = xs.filter((a) => f(a) != null).sort((a, b) => (asc ? f(a) - f(b) : f(b) - f(a))); }
    const n = Math.min(limit, 20), out = xs.slice(0, n);
    const keyOf = new Map(Object.entries(M.accounts).map(([k, a]) => [a, k]));
    return { total, shown: out.length, accounts: out.map((a) => (out.length === 1 ? Object.assign(card(a, true), { 每年撥回: byYear(keyOf.get(a), a) }) : card(a, out.length <= 2))), note: "報酬照抄平台；撥回率＝近 12 個月每單位撥回合計÷最新淨值、波動＝近 36 個月月報酬標準差×√12、最大跌幅含撥回，三者都是程式試算。撥回率不等於報酬率。", built: M._meta && M._meta.built, refs: ["M-acct"] };
  },
};

// ---------- 宣告利率歷史（F147） ----------
const DRM = globalThis.DeclaredRates;
const RCO = Object.keys(DRM.CO_NAME);
const DEC = globalThis.DecimalRules;
const pc = (x, co) => (x == null ? null : DEC ? DEC.formatMetric(x, "declared_rate", { company: co, mode: co ? undefined : "unified" }) : `${x}%`);   // 宣告利率固定 2 位小數（網站同一套取位）
function rateCard(v, n, hist) {
  const months = v.months, vals = v.values, from = Math.max(0, months.length - n);
  const series = [];
  for (let i = from; i < months.length; i++) if (vals[i] != null) series.push({ 月份: months[i], 宣告利率: vals[i] });
  const older = hist ? Object.entries(hist.rates || {}).filter(([m]) => m < months[0]).map(([m, x]) => ({ 月份: m, 宣告利率: x })) : [];
  return {
    公司: v.company, 官網商品名稱: v.name, 代碼: v.code, 類別: v.kind || "利率變動型", 幣別: v.cur_name, 銷售狀態: v.status || "未載明",
    銷售狀態依據: v.status_from === "官網" ? "官網標示" : v.status_from === "保發中心" ? "保險事業發展中心商品資料庫（名稱比對未停售商品）" : "未載明",
    最新宣告利率: pc(v.latest, v.co), 最新月份: v.latest_month, 最新月份仍在宣告: v.declaring,
    [`近${months.length}個月最低`]: pc(v.min, v.co), [`近${months.length}個月最高`]: pc(v.max, v.co), 調整次數: v.changes.length,
    調整紀錄: v.changes.slice(-12).map((c) => ({ 月份: c.month, 由: pc(c.from, v.co), 調為: pc(c.to, v.co) })),
    [`近${n}個月`]: series, ...(older.length ? { 更早月份: older } : {}),
    ...(v.bonus ? { 加值利率: v.bonus.map((x, i) => (x == null ? null : { 月份: months[i], 加值利率: x })).filter(Boolean).slice(-n) } : {}),
    來源: v.source ? v.source.url : null,
  };
}
export const declared_rates = {
  name: "declared_rates", readOnly: true,
  description: "各公司官網公布的利率變動型商品（利變壽險、利變年金、萬能壽險）與貨幣帳戶的每月宣告利率，最近 36 個月，含停售商品，並標示現售／停售。"
    + "可以查某張商品的宣告利率歷史與每次調整（query 給商品名稱或代碼，或 product_id 給網站商品編號）、某家公司各幣別的中位數與現售／停售張數（只給 company）、"
    + "全市場某幣別各公司中位數排名（都不給）。history=true 時多回 2022 年起的更早月份。問宣告利率、利變、調升調降、停售商品利率時用。",
  schema: { type: "object", additionalProperties: false, properties: {
    query: { type: "string", description: "商品名稱的一部分或官網險種代碼" },
    product_id: { type: "string", pattern: "^P\\d+$", description: "網站商品編號（P…），用名稱對到官網宣告利率" },
    company: { type: "string", enum: RCO, description: "公司代碼" },
    status: { type: "string", enum: ["現售", "停售"], description: "只看現售或停售" },
    currency: { type: "string", enum: ["USD", "TWD", "AUD", "CNY", "JPY", "EUR", "FX"], description: "幣別（FX＝名稱只寫外幣）；市場排名預設 USD" },
    months: { type: "integer", minimum: 1, maximum: 36, description: "每張商品回最近幾個月，預設 12" },
    history: { type: "boolean", description: "要不要多回 2022 年起、36 個月以前的月份" },
    limit: { type: "integer", minimum: 1, maximum: 20, description: "最多回幾張商品，預設 8" } } },
  run({ query, product_id, company, status, currency, months = 12, history = false, limit = 8 }) {
    const D = market("declared-rates");
    if (!D) return { error: "沒有宣告利率資料（data/market/declared-rates.json）", refs: [] };
    const meta = D._meta, nc = meta.not_covered || {}, refs = ["M-declared"];
    const H = history ? market("declared-rates-history") : null;
    const histOf = (co, key) => (H && H.companies[co] && H.companies[co].products[key]) || null;
    const base = { 資料月份: `${meta.months[0]}～${meta.months[meta.months.length - 1]}`, 資料說明: "各公司官網宣告利率頁的一手資料（年利率 %）；現售／停售依官網標示或保險事業發展中心商品資料庫；幣別依官網或商品名稱判斷" };
    if (company && nc[company]) return Object.assign(base, { 公司: nc[company].name, 未收錄原因: nc[company].reason, refs });
    if (product_id) {
      const p = (site().products || []).find((x) => x.id === product_id);
      if (!p) return Object.assign(base, { error: `網站沒有商品 ${product_id}`, refs });
      if (nc[p.co]) return Object.assign(base, { 商品: p.name, 公司: nc[p.co].name, 未收錄原因: nc[p.co].reason, refs: refs.concat(p.id) });
      const v = DRM.productView(D, p.co, p.name);
      if (!v) return Object.assign(base, { 商品: p.name, 結果: "官網宣告利率頁找不到這張商品（可能不是利率變動型商品，或官網名稱不同）", refs: refs.concat(p.id) });
      return Object.assign(base, { 網站商品: p.name, 宣告利率: rateCard(v, months, histOf(p.co, v.key)), refs: refs.concat(p.id) });
    }
    if (query || status) {
      const hits = DRM.search(D, { q: query, co: company, status, cur: currency });
      hits.sort((a, b) => (b.p.status === "現售") - (a.p.status === "現售") || (b.p.declaring === true) - (a.p.declaring === true));
      const out = hits.slice(0, limit).map((h) => rateCard(DRM.view(D, h.co, h.key, h.p), hits.length <= 2 ? months : Math.min(months, 6), hits.length <= 2 ? histOf(h.co, h.key) : null));
      return Object.assign(base, { 符合張數: hits.length, 列出: out.length, 商品: out, refs });
    }
    if (company) {
      const cv = DRM.companyView(D, company);
      if (!cv) return Object.assign(base, { error: `宣告利率資料沒有 ${DRM.CO_NAME[company] || company}`, refs });
      const n = cv.months.length;
      return Object.assign(base, { 公司: cv.name, 最新月份: cv.latest, 商品張數: cv.count.all, 現售: cv.count.current, 停售: cv.count.stopped, 未載明狀態: cv.count.unknown,
        最新月份仍在宣告: cv.count.declaring, 貨幣帳戶: cv.count.money, 本月調升: cv.moves.up, 本月調降: cv.moves.down, 本月持平: cv.moves.same,
        各幣別: cv.series.filter((x) => !currency || x.cur === currency).map((x) => ({ 幣別: x.cur_name, 張數: x.products, 最新月中位數: pc(x.med[n - 1], company), 最新月現售中位數: pc(x.med_current[n - 1], company),
          最新月宣告張數: x.n[n - 1], 每月中位數: cv.months.map((m, i) => ({ 月份: m, 中位數: x.med[i], 現售中位數: x.med_current[i] })).slice(-months) })),
        來源: cv.source ? cv.source.url : null, refs });
    }
    const mv = DRM.marketView(D, currency || "USD");
    return Object.assign(base, { 幣別: mv.cur_name, 最新月份: mv.latest_month, 現售中位數: pc(mv.market_med_current), 現售張數: mv.market_n_current, 全部中位數: pc(mv.market_med), 全部張數: mv.market_n, 最高: pc(mv.market_max),
      各公司: mv.companies.map((c) => ({ 公司: c.name, 現售中位數: c.latest_current == null ? (c.count.unknown ? "未載明（沒有現售／停售資料）" : null) : pc(c.latest_current), 全部中位數: pc(c.latest), 最低: pc(c.min), 最高: pc(c.max), 宣告張數: c.latest_n, 本月調升: c.moves.up, 本月調降: c.moves.down })),
      未收錄: Object.values(nc).map((x) => `${x.name}：${x.reason}`), 說明: `最新月宣告張數少於 ${mv.min_n} 張的公司不列（中位數不穩）；跨公司比較統一取 2 位小數`, refs });
  },
};

const DV = globalThis.DividendRealization;
const DCO = DV.ORDER;
const ent = (e) => (!e ? null : e.grid && e.n > 1 && e.min != null ? `${e.text}（原表 ${e.n} 格的最低–最高）` : e.text);
const kname = (k) => (/實現率$/.test(k) ? k : `${k}實現率`);
function divCard(v, years, cells) {
  const ys = v.years.slice(0, years);
  return {
    公司: v.company, 官網商品名稱: v.name, 代碼: v.code, 幣別: v.cur_name, 銷售狀態: v.status || "未載明", ...(v.book ? { 分紅帳簿: v.book } : {}), ...(v.status_from ? { 銷售狀態依據: v.status_from === "官網" ? "官網原文的銷售期間" : "保發中心商品資料庫的未停售名單" } : {}), ...(v.sale ? { 銷售說明: v.sale } : {}), ...(v.pid ? { 網站商品編號: v.pid } : {}),
    最新實現率: v.latest ? { 宣告年: v.latest.decl, 官網年度: v.latest.label, [v.latest.main ? kname(v.latest.main) : "年度紅利實現率"]: ent(v.latest.annual) } : "官網尚未公布數字（所有保單都還沒到第一次發紅利的時間，或原文寫不適用）",
    有數字的年度數: v.n_years,
    各年度: ys.map((y) => ({ 宣告年: y.decl, 官網年度: y.label, ...(y.applies ? { 適用期間: y.applies } : {}), ...(y.declared ? { 宣告日: y.declared } : {}),
      ...(y.kinds ? Object.fromEntries(Object.entries(y.kinds).map(([k, e]) => [kname(k), ent(e)])) : { 年度紅利實現率: ent(y.annual), ...(y.terminal ? { 終期紅利實現率: ent(y.terminal) } : {}) }),
      ...(y.grid ? { 原表格式: y.grid } : {}), ...(y.ratio != null ? { 分配予要保人之比率: `${y.ratio}%` } : {}), ...(y.distributable ? { 可分配紅利: y.distributable.text } : {}) })),
    ...(cells && ys[0] && ys[0].grid ? { 最新年原表各格: (v._raw || []).slice(0, 80) } : {}),
    ...(v.notes ? { 其他說明: v.notes } : {}), ...(v.note ? { 備註: v.note } : {}),
    年度換算: v.source ? v.source.year_rule : null, 來源: v.url || (v.source ? v.source.url : null),
  };
}
export const dividend_realization = {
  name: "dividend_realization", readOnly: true,
  description: "各公司官網公布的分紅保單紅利實現率（實際宣告紅利÷銷售時建議書的最可能紅利／中分紅），含停售的舊分紅商品，每張商品列各年度原文數字、分配予要保人之比率、可分配紅利。"
    + "可以查某張商品的歷年實現率（query 給商品名稱或代碼，或 product_id 給網站商品編號）、某家公司全部分紅商品（只給 company）、各公司公布概況與沒有分紅保單的公司（都不給）。"
    + "問分紅保單、紅利實現率、中分紅、紅利宣告、某公司分紅保單近幾年表現時用。依法規不得拿實現率比較公司或商品優劣，也不能當作未來紅利的保證：回答只並列數字。",
  schema: { type: "object", additionalProperties: false, properties: {
    query: { type: "string", description: "商品名稱的一部分或官網險種代碼" },
    product_id: { type: "string", pattern: "^P\\d+$", description: "網站商品編號（P…）" },
    company: { type: "string", enum: DCO, description: "公司代碼" },
    status: { type: "string", enum: ["現售", "停售"], description: "只看現售或停售" },
    years: { type: "integer", minimum: 1, maximum: 10, description: "每張商品回最近幾個宣告年，預設 3" },
    cells: { type: "boolean", description: "格子表（國泰、凱基依年齡、性別、保單年度列）要不要回最新年的原表各格" },
    limit: { type: "integer", minimum: 1, maximum: 30, description: "最多回幾張商品，預設 10" } } },
  run({ query, product_id, company, status, years = 3, cells = false, limit = 10 }) {
    const D = market("dividend-realization");
    if (!D) return { error: "沒有紅利實現率資料（data/market/dividend-realization.json）", refs: [] };
    const meta = D._meta, nc = meta.not_covered || {}, refs = ["M-dividend"];
    const base = { 資料說明: "各公司官網公布的分紅保單紅利實現率原文（%）；宣告年＝宣告後開始適用的西元年，官網年度是原文寫法；依法規實現率不能作為未來紅利的保證，也不得用來比較公司或商品優劣", 資料日期: meta.built.slice(0, 10) };
    const card = (co, key, p) => { const v = DV.view(D, co, key, p); if (cells) { const y = Object.keys(p.years).sort().pop(); const raw = y && (p.years[y].annual || {}).cells; v._raw = raw ? raw.map((c) => ({ ...c, rate: undefined })) : []; } return divCard(v, years, cells); };
    if (company && nc[company]) return Object.assign(base, { 公司: nc[company].name, 結果: nc[company].reason, 來源: nc[company].url, refs });
    if (product_id) {
      const p = (site().products || []).find((x) => x.id === product_id);
      if (!p) return Object.assign(base, { error: `網站沒有商品 ${product_id}`, refs });
      const v = DV.productView(D, p.co, p.name, p.id);
      if (!v) return Object.assign(base, { 商品: p.name, 結果: `紅利實現率資料沒有${DV.CO_NAME[p.co] || p.co}（可能不是分紅商品）`, refs: refs.concat(p.id) });
      if (!v.listed) return Object.assign(base, { 商品: p.name, 公司: v.company, 結果: v.not_covered ? v.not_covered.reason : `${v.company}官網的紅利實現率揭露沒有列這張商品`, 來源: (v.source && v.source.url) || (v.not_covered && v.not_covered.url) || null, refs: refs.concat(p.id) });
      const f = DV.find(D, p.co, p.name, p.id);
      return Object.assign(base, { 網站商品: p.name, 紅利實現率: card(p.co, f.key, f.p), refs: refs.concat(p.id) });
    }
    if (query || status) {
      const hits = DV.search(D, { q: query, co: company, status });
      hits.sort((a, b) => (!!b.p.latest - !!a.p.latest) || ((b.p.status === "現售") - (a.p.status === "現售")));
      return Object.assign(base, { 符合張數: hits.length, 列出: Math.min(limit, hits.length), 商品: hits.slice(0, limit).map((h) => card(h.co, h.key, h.p)), refs });
    }
    if (company) {
      const cv = DV.companyView(D, company);
      if (!cv) return Object.assign(base, { error: `紅利實現率資料沒有 ${DV.CO_NAME[company] || company}`, refs });
      const ps = cv.list.slice().sort((a, b) => (!!b.latest - !!a.latest) || ((b.status === "現售") - (a.status === "現售")));
      return Object.assign(base, { 公司: cv.name, 揭露商品: cv.products, 有數字: cv.with_rate, 尚無數字: cv.not_yet, 最新宣告年: cv.latest, 有數字的宣告年: cv.years,
        最新年最低: cv.min == null ? null : `${cv.min}%`, 最新年最高: cv.max == null ? null : `${cv.max}%`,
        最新年分布: { 低於100: cv.dist.below, 等於100: cv.dist.at, 高於100: cv.dist.above, 各格有高有低: cv.dist.mixed },
        商品: ps.slice(0, limit).map((p) => divCard(p, years, false)), 列出: Math.min(limit, ps.length), 年度換算: cv.source ? cv.source.year_rule : null, ...(cv.source && cv.source.history ? { 歷史範圍: cv.source.history } : {}), 來源: cv.source ? cv.source.url : null, refs });
    }
    const mv = DV.marketView(D);
    return Object.assign(base, { 最新宣告年: mv.latest, 揭露商品: mv.products, 有數字: mv.with_rate,
      各公司: mv.companies.map((c) => ({ 公司: c.name, 揭露商品: c.products, 有數字: c.with_rate, 最新宣告年: c.latest, 最新年最低: c.min == null ? null : `${c.min}%`, 最新年最高: c.max == null ? null : `${c.max}%`,
        最新年低於100: c.dist.below, 最新年等於100: c.dist.at, 最新年高於100: c.dist.above, 有數字的宣告年: c.years, 來源: c.source ? c.source.url : null })),
      沒有分紅保單: mv.not_covered.filter((x) => x.label === "沒有分紅保單").map((x) => `${x.name}：${x.reason}`), 尚未公布: mv.not_covered.filter((x) => x.label !== "沒有分紅保單").map((x) => `${x.name}：${x.reason}`), 說明: "公司依固定順序列出，不是排名", refs });
  },
};

const BS = globalThis.BankShelf;
export const bank_shelf = {
  name: "bank_shelf", readOnly: true,
  description: "9 家銀行（華南、兆豐、永豐、中國信託、玉山、台新、星展、滙豐、渣打）官網列出的保險商品清單。"
    + "可以查某家銀行架上有哪些商品、各險種幾張、哪些保險公司最多（bank）；某家保險公司在哪些銀行上架、各幾張（company）；某張商品在哪些銀行（product_id 或 query）；"
    + "都不給回各銀行概況。問銀行通路、銀行貨架、哪家銀行在賣、上架銀行時用。張數只是官網列出的商品，不是銷量；台新只列精選商品，星展的壽險商品不公開。",
  schema: { type: "object", additionalProperties: false, properties: {
    bank: { type: "string", description: "銀行名稱，例如「玉山」「中國信託銀行」" },
    company: { type: "string", enum: Object.keys(BS.CO_NAME), description: "保險公司代碼" },
    product_id: { type: "string", pattern: "^P\\d+$", description: "網站商品編號（P…）" },
    query: { type: "string", description: "商品名稱的一部分" },
    line: { type: "string", enum: ["inv", "par", "usd", "mort"], description: "險種：inv 投資型、par 分紅、usd 利變壽險、mort 房貸壽險" },
    limit: { type: "integer", minimum: 1, maximum: 60, description: "最多列幾張商品，預設 30" } } },
  run({ bank, company, product_id, query, line, limit = 30 }) {
    const sh = site().shelf;
    if (!sh || !sh.banks) return { error: "沒有銀行架上清單", refs: [] };
    const refs = ["M-shelf"], scope = (b) => (b.scope === "full" ? null : b.note || b.scope_label);
    const base = { 資料說明: "各銀行官網列出的保險商品；張數是官網列出的商品，不是銷量，也不一定是架上全部商品" };
    const card = (i) => ({ 銀行: i.bank, 保險公司: i.insurer, 商品: i.product, 險種: i.line_name || i.category, 幣別: i.currency, ...(i.pid ? { 網站商品: i.pid } : {}) });
    if (product_id || query) {
      const hits = BS.search(sh, { pid: product_id, q: query, co: company, line, bank });
      const banks = [...new Set(hits.map((h) => h.bank))];
      return Object.assign(base, { 符合: hits.length, 上架銀行: banks, 商品: hits.slice(0, limit).map(card), refs: refs.concat([...new Set(hits.map((h) => h.pid).filter(Boolean))]) });
    }
    if (bank) {
      const bv = BS.bankView(sh, bank);
      if (!bv) return Object.assign(base, { error: `沒有「${bank}」的清單；有的銀行：${sh.banks.map((b) => b.name).join("、")}`, refs });
      const items = bv.items.filter((i) => (!company || i.co === company) && (!line || i.line === line));
      return Object.assign(base, { 銀行: bv.name, 清單日期: bv.as_of, ...(scope(bv) ? { 範圍: scope(bv) } : {}), 官網列出: bv.count,
        各險種: Object.fromEntries(Object.entries(bv.lines).map(([k, n]) => [BS.LINE_NAME[k], n]).concat([["其他", bv.other]])),
        各保險公司: bv.companies.map((c) => `${c.name} ${c.n} 張`), 符合: items.length, 列出: Math.min(limit, items.length),
        商品: items.slice(0, limit).map((i) => card(Object.assign({ bank: bv.name }, i))), 來源: (bv.sources || []).map((x) => x.url), refs: refs.concat([...new Set(items.slice(0, limit).map((i) => i.pid).filter(Boolean))]) });
    }
    if (company) {
      const cv = BS.companyView(sh, company), hits = line ? BS.search(sh, { co: company, line }) : null;
      return Object.assign(base, { 公司: cv.name, 上架銀行數: cv.banks.length, 官網列出: cv.total, 各銀行: cv.banks.map((r) => `${r.bank} ${r.n} 張`),
        ...(hits ? { 險種: BS.LINE_NAME[line], 符合: hits.length, 商品: hits.slice(0, limit).map(card) } : {}), refs });
    }
    const mv = BS.marketView(sh, "cardif");
    return Object.assign(base, { 銀行數: mv.banks.length, 官網共列出: mv.total, 法巴上架銀行數: mv.self_banks, 法巴上架張數: mv.self_items, 最新清單日期: mv.as_of,
      各銀行: mv.banks.map((b) => ({ 銀行: b.name, 官網列出: b.count, 法巴: b.self, 投資型: b.lines.inv, 分紅: b.lines.par, 利變壽險: b.lines.usd, 房貸壽險: b.lines.mort, 其他: b.other,
        最多的保險公司: b.companies.slice(0, 3).map((c) => `${c.name} ${c.n} 張`), 清單日期: b.as_of, ...(scope(b) ? { 範圍: scope(b) } : {}) })), 說明: "依官網列出張數排序", refs });
  },
};

export default [market_stats, managed_account, declared_rates, dividend_realization, bank_shelf];
