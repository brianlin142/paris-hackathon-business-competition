/* agent/tools/data.js — 查網站結構化資料的工具（F44，全部唯讀）。數字由程式從 real-data.js 算出來，回傳一律帶網站編號（refs）。
 * 編號：商品 P…、新聞 N…、法規 G…、市場數據 M-<項目>（例如 M-rates、M-ust10、M-premium）。 */
import "../../js/decimal-rules.js";
import { site, LINES, docs } from "../../api/_agent/data.js";

const DR = globalThis.DecimalRules;
const LINE_ENUM = Object.keys(LINES);
const short = (s, n = 160) => (s && String(s).length > n ? String(s).slice(0, n) + "…" : s);
const coName = (co) => {
  if (DR && DR.COMPANY_PROFILES[co]) return DR.COMPANY_PROFILES[co].nameZh;
  const r = (site().rates.dist || []).find((d) => d.co === co);
  return r ? r.name : co;
};
const fmtMetric = (val, metric, p) => (val == null || isNaN(val) ? null : DR ? DR.formatMetric(val, metric, { company: p && p.co, currency: p && p.cur }) : String(val));
const productRow = (p) => ({ id: p.id, company: p.co, name: p.name, line: p.line, line_name: LINES[p.line] || p.line, currency: p.cur, status: p.status, launch: launchOf(p),
  ...(p.declared != null ? { declared_rate: p.declared, declared_rate_display: fmtMetric(p.declared, "declared_rate", p), declared_month: p.declaredMonth } : {}), ...(p.banks && p.banks.length ? { banks: p.banks } : {}) });
const match = (text, q) => !q || String(text || "").includes(q);
// 備查年月（YYYY-MM）＝觀測站登記的備查日的年月（p.approved，js/data-fixes.js 填，F117；沒有的用 p.launch）：「今年新出的」（F66）。2026-12-18 起畫面與工具說明都叫「備查」，不叫「上市」（F142，R27）；鍵名 launch、launched_from 不改
export const launchOf = (p) => (p.approved ? p.approved.slice(0, 7) : /^\d{4}-\d\d/.test(p.launch || "") ? p.launch : null);
export const LAUNCH = { type: "string", pattern: "^\\d{4}(-\\d{2})?$", description: "備查年月在這之後（含），YYYY 或 YYYY-MM" };
export const LAUNCH_TO = { type: "string", pattern: "^\\d{4}(-\\d{2})?$", description: "備查年月在這之前（含），YYYY 或 YYYY-MM；「去年新出的」from、to 都寫去年" };
/** 備查年月在 from 之後、to 之前（都含；to 寫 YYYY 時整年都算） */
export const launchedSince = (p, from, to) => { const l = String(launchOf(p) || ""); return (!from || l >= from) && (!to || (!!l && l.slice(0, to.length) <= to)); };
/** 小助手問某段時間新出的：記下用備查年月篩過的（api/_agent/operate.js） */
export const markLaunch = (ctx, ids, from, to) => { if (ctx && ctx.launch && (from || to)) ids.forEach((id) => ctx.launch.ok.add(id)); };

export const find_products = {
  name: "find_products", readOnly: true,
  description: "依公司代碼、險種（inv 投資型、par 分紅、mort 房貸壽險、usd 利變壽險／年金）、幣別、關鍵字、備查年月篩選商品，回傳商品編號 P… 與基本欄位（launch 是備查年月：保險公司向保險局報備的年月，不是實際開賣日；回答時一律寫「備查日」）。「今年新出的」＝launched_from 寫今年（YYYY）；「去年新出的」＝launched_from、launched_to 都寫去年。",
  schema: { type: "object", additionalProperties: false, properties: {
    company: { type: "string", description: "公司代碼，例如 cardif、cathay、fubon" }, line: { type: "string", enum: LINE_ENUM },
    currency: { type: "string", description: "例如 USD、TWD" }, query: { type: "string", description: "商品名稱關鍵字" }, launched_from: LAUNCH, launched_to: LAUNCH_TO,
    limit: { type: "integer", minimum: 1, maximum: 30 } } },
  run({ company, line, currency, query, launched_from, launched_to, limit = 15 }, ctx) {
    const all = site().products.filter((p) => (!company || p.co === company) && (!line || p.line === line) && (!currency || String(p.cur || "").includes(currency)) && match(p.name, query) && launchedSince(p, launched_from, launched_to));
    markLaunch(ctx, all.map((p) => p.id), launched_from, launched_to);
    const rows = all.slice(0, limit).map(productRow);
    return { total: all.length, shown: rows.length, products: rows, refs: rows.map((r) => r.id) };
  },
};

const DETAIL = ["id", "co", "name", "line", "sub", "cur", "launch", "approved", "status", "channel", "banks", "min", "age", "pay", "term", "coverage", "fees", "premCharge", "surrMax", "guarantee", "declared", "declaredMonth", "rateHist", "predetermined", "riders", "dividend", "deathType", "minGuar", "segment", "pros", "cons", "src"];
export const get_product = {
  name: "get_product", readOnly: true,
  description: "取一張商品的詳細規格（商品編號 P…）。",
  schema: { type: "object", additionalProperties: false, required: ["id"], properties: { id: { type: "string" } } },
  run({ id }) {
    const p = site().products.find((x) => x.id === id);
    if (!p) return { error: "找不到商品 " + id, refs: [] };
    const out = {};
    for (const k of DETAIL) if (p[k] != null && p[k] !== "—") out[k] = p[k];
    // 費用摘要的原始寫法（「—」「最高 0%」）模型會照抄（2026-12-20 實測）：改成話
    if (out.fees && typeof out.fees === "object") out.fees = Object.fromEntries(Object.entries(out.fees).map(([k, v]) => [k, v === "—" || v == null ? "文件未載明" : /^最高\s*0(?:\.0+)?\s*%$/.test(String(v)) ? "不收" : v]));
    out.company_name = coName(p.co);
    out.line_name = LINES[p.line] || p.line;
    const formatted = {};
    if (p.declared != null) formatted.declared_rate = fmtMetric(p.declared, "declared_rate", p);
    if (p.predetermined != null) formatted.predetermined_rate = fmtMetric(p.predetermined, "predetermined_rate", p);
    if (p.premCharge != null) formatted.front_fee = fmtMetric(p.premCharge, "front_fee", p);
    if (p.surrMax != null) formatted.surrender_max = fmtMetric(p.surrMax, "surrender_rate", p);
    if (Object.keys(formatted).length) out.formatted = formatted;
    if (DR && DR.COMPANY_PROFILES[p.co]) out.decimal_rule_summary = DR.COMPANY_PROFILES[p.co].summaryZh;
    // 保發中心銷售狀態、核備日期與文號（F158）：照保發中心；沒對到這張就不給
    const T = docs().tii, t = T && T[p.id];
    if (t) out.tii = { status: t.status, approval_no: t.appr_no, approval_date: t.appr_date, tii_name: t.tii_name, source: T._meta.title, as_of: T._meta.as_of,
      ...(t.std_premium ? { std_premium: { display: t.std_premium.display, detail: t.std_premium.detail } } : {}) };   // 費率表讀的年繳保費（F166，只有文件沒寫的商品才有）
    return { product: out, refs: [p.id] };
  },
};

const COMPARE = [["company", (p) => coName(p.co)], ["line", (p) => LINES[p.line] || p.line], ["currency", (p) => p.cur], ["status", (p) => p.status],
  ["channel", (p) => (p.channel || []).join("、")], ["min_premium", (p) => p.min], ["issue_age", (p) => p.age], ["pay", (p) => p.pay], ["term", (p) => p.term],
  ["declared_rate", (p) => p.declared, "declared_rate"], ["premium_charge", (p) => p.premCharge, "front_fee"], ["surrender_max", (p) => p.surrMax, "surrender_rate"], ["death_type", (p) => p.deathType], ["guarantee", (p) => p.guarantee]];
export const compare_products = {
  name: "compare_products", readOnly: true,
  description: "並排比較 2–4 張商品；比較表與「哪些欄位不同」由程式算。",
  schema: { type: "object", additionalProperties: false, required: ["ids"], properties: { ids: { type: "array", minItems: 2, maxItems: 4, items: { type: "string" } } } },
  run({ ids }) {
    const ps = ids.map((id) => site().products.find((x) => x.id === id));
    const missing = ids.filter((id, i) => !ps[i]);
    if (missing.length) return { error: "找不到商品 " + missing.join("、"), refs: [] };
    const blank = (v) => v == null || v === "—" || v === "";
    const rows = COMPARE.map(([field, f, metric]) => {
      const values = Object.fromEntries(ps.map((p) => [p.id, blank(f(p)) ? null : f(p)]));
      const known = Object.values(values).filter((v) => v != null).map(String);
      const row = { field, values, differs: new Set(known).size > 1, missing: Object.values(values).filter((v) => v == null).length };
      if (metric) row.display = Object.fromEntries(ps.map((p) => [p.id, values[p.id] == null ? null : fmtMetric(values[p.id], metric, p)]));
      return row;
    });
    return { products: ps.map((p) => ({ id: p.id, company: coName(p.co), name: p.name })), table: rows, differing_fields: rows.filter((r) => r.differs).map((r) => r.field), refs: ids.slice() };
  },
};

export const get_rates = {
  name: "get_rates", readOnly: true,
  description: "美元利率變動型商品的宣告利率：各公司最新月份的分布（最低、四分位、中位數、最高）、與上月相比調升／調降張數、7 個月中位數趨勢、調幅最大的商品。可指定公司代碼。",
  schema: { type: "object", additionalProperties: false, properties: { company: { type: "string" } } },
  run({ company }) {
    const R = site().rates;
    const pick = (arr) => (company ? (arr || []).filter((x) => x.co === company) : arr || []);
    const products = site().products.filter((p) => p.declared != null && (!company || p.co === company))
      .sort((a, b) => b.declared - a.declared).slice(0, 8)
      .map((p) => ({ id: p.id, company: p.co, name: p.name, declared_rate: p.declared, declared_rate_display: fmtMetric(p.declared, "declared_rate", p), month: p.declaredMonth }));
    return {
      unit: "%", latest_month: R.latest, previous_month: R.prev, months: R.months, market: R.market, last_change_month: R.last_change || null,
      company_median_range: (R.dist || []).length ? { lowest: Math.min(...R.dist.map((d) => d.med)), highest: Math.max(...R.dist.map((d) => d.med)) } : null,
      distribution: pick(R.dist), moves: company ? { [company]: (R.moves || {})[company] } : R.moves,
      median_trend: pick(R.series).map((s) => ({ company: s.co, label: s.label, values: s.v })), movers: pick(R.movers).slice(0, 8),
      top_products: products, note: "趨勢只用 7 個月都有公告的商品（固定樣本）",
      refs: ["M-rates"].concat(products.map((p) => p.id)),
    };
  },
};

const macro = () => site().market.macro.series;
const r2 = (x, d = 2) => (x == null ? null : +(+x).toFixed(d)), peak = (a, k) => a.reduce((m, x) => (x[k] > m[k] ? x : m), a[0]);
// 市場數據頁的其他卡片（不是逐月序列）：跟 views-market.js 同一份資料、同一個算法（最高、排名、差距由程式算好）
const BLOCKS = {
  ytd: ["今年累計保費收入（各險種）", () => { const d = site().market.demand; return { period: d.ytd_label, last_period: d.ytd_last_label, unit: "億元", rows: d.ytd, how: "大數字是「合計」那一列的今年累計（this）；比去年同期＝growth（%）；占比＝share（%）。資料由爬蟲整理壽險公會統計" }; }],
  annual: ["歷年保費收入", () => { const a = site().market.demand.annual.filter((x) => x.year >= 2014), l = a[a.length - 1], pk = peak(a, "total"); return { unit: "億元（含續期）", latest: { year: l.year, total: l.total, yoy: l.yoy }, peak_since_2014: { year: pk.year, total: pk.total }, rows: a.map((x) => ({ year: x.year, total: x.total, yoy: x.yoy })) }; }],
  fx_share: ["外幣保單占新契約保費比率", () => { const f = site().market.fx_share, a = f.points, pk = peak(a, "fx"); return { source: f.press, date: f.date, latest: a[a.length - 1], same_period_last_year: a[a.length - 2] || null, years: a.length, peak: pk, how: "同一段月份（例如 1–7 月）累計的外幣保單新契約保費 ÷ 全部新契約保費；台幣占比＝100 − 外幣", points: a }; }],
  supply: ["投資型商品供給", () => { const s = site().market.supply, top = s.companies.slice().sort((a, b) => b.on_sale - a.on_sale); return { as_of: s.as_of, new_since: s.from_12m, how: "銷售中＝各公司官網條款列為銷售中的投資型商品張數；近 12 個月新推出＝備查日在 new_since 之後的張數；排名依銷售中張數由多到少", companies: top.map((c, i) => ({ rank: i + 1, company: coName(c.co), on_sale: c.on_sale, families: c.families, foreign: c.foreign, new_12m: c.new_12m, new_families_12m: c.new_families_12m, latest_approval: c.latest_approval })) }; }],
  peers: ["保費收入變動率、13 個月繼續率（同業）", () => { const c = site().market.companies; return { period: c.period, n_companies: c.n_companies, source: c.source, how: "壽險公會公開的同業指標（每家公司的值、在幾家中的排名、業界中位數），網站只排序與取位", indicators: c.indicators.map((i) => ({ name: i.name, desc: i.desc, higher_is_better: i.higher_good, median: i.median, n: i.n, values: Object.fromEntries(Object.entries(i.values).map(([co, v]) => [coName(co), v])) })) }; }],
  spread: ["宣告利率與美債利差", () => { const a = site().market.macro.spread; return { how: "宣告利率＝當月美元利變宣告利率的市場中位數；利差＝宣告利率 − 美國 10 年期公債殖利率（百分點）", latest: a[a.length - 1], monthly: a.slice(-24) }; }],
  curve: ["美國公債殖利率曲線", () => { const c = site().market.macro.curve, y = (n) => c.points.find((p) => p.y === n); return { date: c.date, points: c.points, spread_10y_2y: { now: r2(y(10).now - y(2).now), one_year_ago: r2(y(10).y1 - y(2).y1) }, how: "10 年減 2 年利差＝10 年期殖利率 − 2 年期（百分點）" }; }],
  cbc: ["台灣央行利率", () => { const c = site().market.macro.cbc, st = c.steps || []; return { source: c.source, latest: st[st.length - 1], previous: st[st.length - 2], columns: ["生效日", "重貼現率", "擔保放款融通利率", "短期融通利率"], steps: st.slice(-8) }; }],
  assets: ["主要資產報酬與波動", () => ({ how: "近一年報酬、今年以來報酬、年化波動、一年最大跌幅由爬蟲用每日價格算好；圖上「區間起點＝100」是把每個資產換成區間第一個值＝100", assets: site().market.macro.assets.map((a) => ({ name: a.name, latest: a.latest, ret_1y: a.ret_1y, ret_ytd: a.ret_ytd, vol_1y: a.vol_1y, mdd_1y: a.mdd_1y })) })],
  mortgage: ["房貸借款人（年齡、成數、存量）", () => { const a = site().market.audience; return { age: a.mortgage_age && { ...a.mortgage_age, monthly: undefined }, terms: a.mortgage_terms, stock: a.mortgage_stock, population: a.population && a.population.national }; }],
};
export const get_market_series = {
  name: "get_market_series", readOnly: true,
  description: "市場數據頁的資料：key 用 premium（人身保險業每月保費收入，依險種，億元）、ytd（今年累計保費收入）、annual（歷年保費收入與 2014 年以來最高）、fx_share（外幣保單占比）、supply（投資型商品供給與排名）、peers（保費收入變動率、13 個月繼續率的同業排名與中位數）、spread（宣告利率與美債利差）、curve（殖利率曲線與 10 年減 2 年利差）、cbc（台灣央行利率）、assets（主要資產報酬與波動）、mortgage（房貸借款人）或總經指標代碼（例如 ust10 美國 10 年期公債殖利率、fed 聯準會利率、usdtwd 美元兌新台幣、tw10、us_cpi…；會附上跟一個月前、一年前差多少，change 是相減、pct_change 是變動 %）。不給 key 時列出可用的代碼。",
  schema: { type: "object", additionalProperties: false, properties: { key: { type: "string" }, months: { type: "integer", minimum: 1, maximum: 120 } } },
  run({ key, months = 24 }) {
    if (!key) return { keys: [{ key: "premium", name: "人身保險業保費收入（依險種，每月）" }].concat(Object.entries(BLOCKS).map(([k, [name]]) => ({ key: k, name })), Object.entries(macro()).map(([k, s]) => ({ key: k, name: s.name, unit: s.unit }))), refs: [] };
    if (BLOCKS[key]) { try { return JSON.parse(JSON.stringify({ name: BLOCKS[key][0], ...BLOCKS[key][1](), refs: ["M-" + key] })); } catch (e) { return { error: "這項資料讀不到：" + (e.message || e), refs: [] }; } }
    if (key === "premium") {
      const d = site().market.demand;
      return { name: "人身保險業保費收入", unit: "億元", source: d.source, lines: d.lines, conclusions: d.conclusions, monthly: (d.monthly || []).slice(-months), refs: ["M-premium"] };
    }
    const s = macro()[key];
    if (!s) return { error: "沒有這個代碼：" + key + "（不給 key 可以列出全部）", refs: [] };
    const v = (x) => (Array.isArray(x) ? x[1] : x && typeof x === "object" ? x.v ?? x.value : x), L = v(s.latest), M = v(s.m1), Y = v(s.y1);
    return { name: s.name, unit: s.unit, source: s.source, page: s.page, latest: s.latest, one_month_ago: s.m1, one_year_ago: s.y1,
      ...(typeof L === "number" && typeof M === "number" ? { change_vs_1m: r2(L - M, 4) } : {}), ...(typeof L === "number" && typeof Y === "number" ? { change_vs_1y: r2(L - Y, 4), pct_change_vs_1y: Y ? r2(((L - Y) / Y) * 100, 2) : null } : {}),
      monthly: (s.monthly || []).slice(-months), refs: ["M-" + key] };
  },
};

const since = (d, s) => !s || String(d || "") >= s;
export const list_regs = {
  name: "list_regs", readOnly: true,
  description: "法規動態（保發中心法規、金管會草案等）清單，可依日期（YYYY-MM-DD 之後）、險種、關鍵字篩選；回傳法規編號 G…、一句話說明、影響。",
  schema: { type: "object", additionalProperties: false, properties: { since: { type: "string" }, line: { type: "string", enum: LINE_ENUM }, query: { type: "string" }, limit: { type: "integer", minimum: 1, maximum: 30 } } },
  run({ since: s, line, query, limit = 12 }) {
    const all = site().regs.filter((g) => since(g.d, s) && (!line || (g.lines || []).includes(line)) && (match(g.t, query) || match(g.gist, query) || match(g.analysis, query)))
      .sort((a, b) => String(b.d).localeCompare(String(a.d)));
    const rows = all.slice(0, limit).map((g) => ({ id: g.id, date: g.d, title: g.t, source: g.src, gist: g.gist, importance: g.imp, lines: g.lines, affected: g.affected, analysis: short(g.analysis, 200), url: g.url }));
    return { total: all.length, regs: rows, refs: rows.map((r) => r.id) };
  },
};

export const list_news = {
  name: "list_news", readOnly: true,
  description: "新聞與情報動態（新聞、金管會新聞稿與裁罰、宣告利率異動、新推出商品、銀行上架）清單，可依日期、公司代碼、險種、類別、關鍵字篩選；回傳情報編號 N…。",
  schema: { type: "object", additionalProperties: false, properties: { since: { type: "string" }, company: { type: "string" }, line: { type: "string", enum: LINE_ENUM }, category: { type: "string" }, query: { type: "string" }, limit: { type: "integer", minimum: 1, maximum: 30 } } },
  run({ since: s, company, line, category, query, limit = 12 }) {
    const all = site().news.filter((n) => since(n.d, s) && (!company || (n.co || []).includes(company)) && (!line || (n.lines || []).includes(line)) && (!category || n.cat === category)
      && (match(n.t, query) || match(n.gist, query) || match((n.sum || []).join(" "), query))).sort((a, b) => String(b.d).localeCompare(String(a.d)));
    const rows = all.slice(0, limit).map((n) => ({ id: n.id, date: n.d, title: n.t, source: n.src, category: n.cat, companies: n.co, lines: n.lines, importance: n.imp, gist: n.gist, summary: (n.sum || []).filter((x) => !String(x).startsWith("來源：")).map((x) => short(x, 160)), impact: n.impact && short(n.impact.text, 160), url: n.url }));
    return { total: all.length, news: rows, refs: rows.map((r) => r.id) };
  },
};

// 法規 → 受影響的險種 → 法巴（自家）與各競品在這些險種的商品數（由程式比對，F48）
const AFFECTED_LINE = { "投資型": "inv", "分紅": "par", "房貸壽險": "mort", "美元利變・年金": "usd", "利變壽險・年金": "usd" };   // 法規資料裡還是舊名
export const reg_impact_products = {
  name: "reg_impact_products", readOnly: true,
  description: "給一則法規編號 G…：依它影響的險種，列出法巴（cardif）在這些險種的商品數與商品編號，以及各競品的商品數（由程式比對險種）。",
  schema: { type: "object", additionalProperties: false, required: ["reg_id"], properties: { reg_id: { type: "string" } } },
  run({ reg_id }) {
    const g = site().regs.find((x) => x.id === reg_id);
    if (!g) return { error: "找不到法規 " + reg_id, refs: [] };
    const lines = [...new Set([...(g.lines || []), ...(g.affected || []).map((a) => AFFECTED_LINE[a]).filter(Boolean)])];
    const companyWide = (g.affected || []).includes("公司層級");
    const ps = site().products.filter((p) => companyWide || lines.includes(p.line));
    const own = ps.filter((p) => p.co === "cardif");
    const byCo = {};
    for (const p of ps) byCo[p.co] = (byCo[p.co] || 0) + 1;
    const ownByLine = {};
    for (const p of own) ownByLine[p.line] = (ownByLine[p.line] || 0) + 1;
    const sample = own.slice(0, 12).map((p) => ({ id: p.id, name: p.name, line: p.line }));
    return {
      reg: { id: g.id, date: g.d, title: g.t, gist: g.gist, affected: g.affected, lines, status: g.status, topic: g.topic, analysis: g.analysis, design: g.design, url: g.url },
      company_wide: companyWide, lines: lines.map((l) => ({ line: l, name: LINES[l] })),
      cardif: { total: own.length, by_line: ownByLine, sample }, competitors: Object.entries(byCo).filter(([co]) => co !== "cardif").sort((a, b) => b[1] - a[1]).map(([co, n]) => ({ company: co, products: n })),
      note: "依法規標註的險種比對網站商品資料；實際是否受影響要看條款與要保規則",
      refs: [g.id].concat(sample.map((p) => p.id)),
    };
  },
};

export default [find_products, get_product, compare_products, get_rates, get_market_series, list_regs, list_news, reg_impact_products];
