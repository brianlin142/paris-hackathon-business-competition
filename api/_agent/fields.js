/* api/_agent/fields.js — 用比較表的欄位篩商品（F72）：值跟工作台勾選項目同一份（CompareCore.attrList），已經逐格核對過出處，所以「借最多」「不收解約費用」這類需求不用讀條款。
 *   catalog(ids)：這些商品有哪些欄位、每個值幾張（給模型看的總表）。
 *   select(ids, { where, companies, not_companies })：篩選；工具（list_candidates）與最後的查證（similar.js finish）用同一個函式。
 * where 每一項 { field, is:[值], not:[值], min, max, best:"high"|"low" }，全部都要符合；best 在其他條件都篩完之後才比。 */
import "../../js/compare-core.js";
import { site, docs } from "./data.js";

const CC = globalThis.CompareCore;
export const FIELDS = new Map(CC.ATTR_KEYS.map((a) => [a.key, a.label]));
const _v = new Map(); let _for = null;
/** 一張商品的欄位：{ key: 值 }，沒有資料的不列。 */
export function valuesOf(id) {
  if (_for !== site()) { _v.clear(); _for = site(); }
  if (!_v.has(id)) _v.set(id, Object.fromEntries(CC.attrList(site().products, { kind: "insurance", base: id, docs: docs() }).filter((a) => a.available).map((a) => [a.key, String(a.value)])));
  return _v.get(id);
}
const parts = (v) => [v, ...v.split("、")];
/** 值裡的數字（比大小用）：「不收」「免收」「無」是 0；「超過 8%」比 8% 大一點。看不出數字回 null。 */
export function numOf(v) {
  if (v == null) return null; if (/^(不收|免收|無|不收費|無費用)$/.test(v)) return 0;
  const m = v.replace(/(\d),(?=\d{3})/g, "$1").match(/\d+(?:\.\d+)?/g); if (!m) return null;
  const n = Math.max(...m.map(Number)) * (/萬/.test(v) ? 1e4 : 1); return /^超過/.test(v) ? n * 1.001 : n;
}

/** 欄位總表，一個欄位一行：「loan_ratio 保單借款成數：最高 50%（108）、最高 20%（64）…｜沒資料 22」。每張都沒有資料的不列。 */
export function catalog(ids, { values = 8 } = {}) {
  const out = [];
  for (const [key, label] of FIELDS) {
    const n = new Map(); let none = 0;
    for (const id of ids) { const v = valuesOf(id)[key]; if (v == null) none++; else for (const x of new Set(v.split("、"))) n.set(x, (n.get(x) || 0) + 1); }
    if (!n.size) continue;
    const list = [...n].sort((a, b) => b[1] - a[1]);
    out.push(`${key} ${label}：${list.slice(0, values).map(([v, c]) => `${v}（${c}）`).join("、")}${list.length > values ? `…共 ${list.length} 種` : ""}${none ? `｜沒資料 ${none}` : ""}`);
  }
  return out.join("\n");
}

const bad = (m) => Object.assign(new Error(m), { code: "bad_request" });
/** → { ids（符合的，順序不變）, unknown（別的條件都符合、只是有欄位沒資料的）, text }。欄位或值寫錯會丟 bad_request，訊息列出可以用的值。 */
export function select(ids, { where = [], companies, not_companies } = {}) {
  const co = new Map(site().products.map((p) => [p.id, p.co])), text = [];
  let pool = ids.filter((id) => (!companies || !companies.length || companies.includes(co.get(id))) && !(not_companies || []).includes(co.get(id)));
  if (companies && companies.length) text.push("公司：" + companies.map(CC.coName).join("、"));
  if (not_companies && not_companies.length) text.push("排除：" + not_companies.map(CC.coName).join("、"));
  const considered = pool.length, unknown = new Set(), val = (id, w) => valuesOf(id)[w.field];
  const keep = (w, f) => { pool = pool.filter((id) => { const v = val(id, w); if (v == null) unknown.add(id); return v == null || f(v); }); };
  for (const w of where) {
    const label = FIELDS.get(w.field); if (!label) throw bad(`沒有欄位 ${w.field}（可用：${[...FIELDS].map(([k, l]) => k + " " + l).join("、")}）`);
    const have = new Set(ids.flatMap((id) => (valuesOf(id)[w.field] ? parts(valuesOf(id)[w.field]) : [])));
    if (!have.size) throw bad(`候選都沒有「${label}」的資料，改查條款`);
    // 只寫了開頭、而且只對到一個值時照收（「變額年金」→「變額年金保險」）
    const fix = (l) => l && l.map((v) => { if (have.has(v)) return v; const m = [...have].filter((x) => String(x).startsWith(v)); return m.length === 1 ? m[0] : v; });
    if (w.is) w.is = fix(w.is); if (w.not) w.not = fix(w.not);
    for (const v of [...(w.is || []), ...(w.not || [])]) if (!have.has(v)) throw bad(`「${label}」沒有「${v}」這個值，可用：${[...have].slice(0, 20).join("、")}`);
    if (!(w.is || w.not || w.min != null || w.max != null || w.best)) throw bad(`「${label}」要給 is、not、min、max 或 best`);
    if (w.field === "min_amount" && (w.min != null || w.max != null || w.best)) throw bad("最低保費是分級、幣別也不同，用 is 選級距");
    if (w.is && w.is.length) { keep(w, (v) => parts(v).some((x) => w.is.includes(x))); text.push(`${label}：${w.is.join("或")}`); }
    if (w.not && w.not.length) { keep(w, (v) => !parts(v).some((x) => w.not.includes(x))); text.push(`${label}不是${w.not.join("、")}`); }
    if (w.min != null) { keep(w, (v) => numOf(v) != null && numOf(v) >= w.min); text.push(`${label} ≥ ${w.min}`); }
    if (w.max != null) { keep(w, (v) => numOf(v) != null && numOf(v) <= w.max); text.push(`${label} ≤ ${w.max}`); }
  }
  for (const w of where.filter((x) => x.best)) {
    const label = FIELDS.get(w.field), ns = pool.filter((id) => !unknown.has(id)).map((id) => numOf(val(id, w))).filter((n) => n != null);
    if (!ns.length) throw bad(`「${label}」比不出大小`);
    const top = Math[w.best === "low" ? "min" : "max"](...ns); let shown = "";
    keep(w, (v) => numOf(v) === top && ((shown = shown || v), true)); text.push(`${label}${w.best === "low" ? "最低" : "最高"}（${shown}）`);
  }
  return { ids: pool.filter((id) => !unknown.has(id)), unknown: pool.filter((id) => unknown.has(id)), considered, text: text.join("；") };
}

export const WHERE = { type: "array", maxItems: 6, items: { type: "object", additionalProperties: false, required: ["field"], properties: {
  field: { type: "string" }, is: { type: "array", maxItems: 12, items: { type: "string" } }, not: { type: "array", maxItems: 12, items: { type: "string" } }, min: { type: "number" }, max: { type: "number" }, best: { type: "string", enum: ["high", "low"] } } } };
