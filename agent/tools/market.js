/* agent/tools/market.js — 市場業績統計（F145，唯讀）：各公司每月初年度保費等價（FYPE）、全業界每月初年度保費（投資型／傳統型）、
 * 通路別、各公司每年保費收入。資料是 data/market/stats.json，計算跟商品頁「業績趨勢」同一份（js/market-stats.js）。
 * 單一商品的銷量不公開：問某張商品賣多少，回答要說只有公司層級的數字。編號：M-fyp（市場業績統計）。
 * managed_account（F146）：全委帳戶（類全委）的平台資料 data/market/managed-accounts.json：代操機構、費用、淨值、含／不含撥回報酬、撥回紀錄、程式算的撥回率與波動。編號：M-acct。 */
import "../../js/market-stats.js";
import { market } from "../../api/_agent/data.js";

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

export default [market_stats, managed_account];
