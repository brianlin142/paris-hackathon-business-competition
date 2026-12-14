/* tools/eval_agent.mjs — agent 評測（F50）：同一份考卷給不同模型考，算答對率、引用查證、時間、token、費用。會呼叫真的模型、花額度，不在 npm test。
 *   node --env-file=.env tools/eval_agent.mjs --models ollama:inkling-2-small,ollama:deepseek-v4.1-flash:1017 [--task similar|operate] [--ids S01,O02] [--repeat 2] [--concurrency 3] [--out 結果.json]
 * 題目 agent/eval/golden.jsonl。標準答案不寫死：truth 寫條件，由程式從比較表欄位（CompareCore.attrList）與條款全文算，資料更新時跟著變。
 *   找相似商品（similar）：答對＝挑的每一張都符合，而且至少 3 張（符合的不到 3 張就全部）；查無的題目要一張都不挑。
 *   小助手（operate）：答對＝該做的畫面動作都做了、參數對、沒有多做；查無的題目不能做任何動作，not_found 要是 true。 */
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import "../js/compare-core.js";
import { site, docs } from "../api/_agent/data.js";
import { doc, hasText } from "../api/_agent/clauses.js";
import { prepare } from "../api/_agent/similar.js";
import { prepareOperate } from "../api/_agent/operate.js";
import { runAgent } from "../api/_agent/loop.js";
import { complete, PROVIDERS } from "../api/_ai/providers.js";

const CC = globalThis.CompareCore;
export const GOLDEN = new URL("../agent/eval/golden.jsonl", import.meta.url);
export const load = () => readFileSync(GOLDEN, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));

// 每百萬 token 美元 [輸入, 輸出]（ollama.com/pricing，2026-12-14）；不算快取折扣，所以是上限。deepseek-v4.1-flash 是離峰價，平日 12:00–18:00 UTC 加倍
const PRICE = { "inkling-2-small": [0.3, 1], "deepseek-v4.1-flash": [0.15, 0.6], "glm-5.3-flash": [0.15, 0.5], "deepseek-v4-pro": [0.66, 1.98] };
const priceOf = (model) => PRICE[model] || PRICE[model.split(":")[0]] || null;

// ---------- 標準答案 ----------
let _attrs = null;
const attrs = () => (_attrs = _attrs || new Map(site().products.map((p) => [p.id, Object.fromEntries(CC.attrList(site().products, { kind: "insurance", base: p.id, docs: docs() }).filter((a) => a.available).map((a) => [a.key, String(a.value)]))])));
const num = (s) => { const m = String(s || "").match(/\d+(?:\.\d+)?/); return m ? Number(m[0]) : null; };
/** 符合條件的商品編號（在候選範圍裡；不含基準）。條款沒收錄全文的商品，欄位有資料的照欄位算。 */
export function truthIds(q) {
  if (q.expected_behavior === "not_found") return [];
  const t = q.truth, scope = new Set(prepare({ kind: "insurance", ...q.input }).ctx.scope), A = attrs();
  let list = site().products.filter((p) => scope.has(p.id) && p.id !== q.input.base);
  if (t.companies) list = list.filter((p) => t.companies.includes(p.co));
  if (t.not_companies) list = list.filter((p) => !t.not_companies.includes(p.co));
  const said = t.or_clause ? new RegExp(t.or_clause) : null;                    // 欄位沒有資料時，條款全文寫得出來也算（2026-12-14：4 張的最高給付年齡）
  for (const [k, v] of Object.entries(t.attr || {})) list = list.filter((p) => A.get(p.id)[k] === v || (said && A.get(p.id)[k] === undefined && hasText(p.id) && said.test(doc(p.id).sq)));
  if (t.clause) list = list.filter((p) => hasText(p.id) && doc(p.id).sq.includes(t.clause));
  if (t.clause_re) list = list.filter((p) => hasText(p.id) && new RegExp(t.clause_re).test(doc(p.id).sq));
  if (t.max) { const top = Math.max(...list.map((p) => num(A.get(p.id)[t.max]) ?? -1)); list = list.filter((p) => num(A.get(p.id)[t.max]) === top); }
  return list.map((p) => p.id);
}

// ---------- 評分 ----------
export function gradeSimilar(q, fin) {
  const r = fin.result || {}, picks = (r.picks || []).map((p) => p.id), flagged = (fin.verify || {}).flagged || [];
  const cells = (r.rows || []).flatMap((x) => Object.values(x.cells || {})).filter((c) => c.status !== "no_clause");
  const quotes = { ok: cells.filter((c) => c.status === "ok" || c.status === "absent").length, all: cells.length };
  if (r.failed) return { pass: false, why: "沒有照格式回答", picks, quotes };
  if (q.expected_behavior === "not_found") return { pass: !picks.length, why: picks.length ? "查無的題目還是挑了 " + picks.join("、") : "", picks, quotes };
  const truth = new Set(truthIds(q)), wrong = picks.filter((id) => !truth.has(id)), need = Math.min(3, truth.size);
  return { pass: !wrong.length && picks.length >= need, why: wrong.length ? "挑錯 " + wrong.join("、") : picks.length < need ? `只挑 ${picks.length} 張（符合的有 ${truth.size} 張）` : "", picks, right: picks.length - wrong.length, truth: truth.size, quotes, flagged: flagged.length, problems: flagged };
}
const eq = (want, got) => (Array.isArray(want) ? want.includes(got) : want === got);
function actionProblem(e, a) {
  const P = (a.ids || []).map((id) => site().products.find((p) => p.id === id)).filter(Boolean), cos = [...new Set(P.map((p) => p.co))];
  for (const k of ["value", "format", "page"]) if (e[k] !== undefined && !eq(e[k], a[k])) return `${e.action} 的 ${k} 是 ${a[k]}`;
  if (e.company && !(a.company === e.company || (P.length && cos.every((c) => c === e.company)))) return `${e.action} 沒有指到 ${e.company}`;
  if (e.ids && (e.ids.length !== (a.ids || []).length || !e.ids.every((id) => a.ids.includes(id)))) return `開了 ${(a.ids || []).join("、")}`;
  if (e.line && !P.every((p) => p.line === e.line)) return "混進別的險種";
  if (e.currency && !P.every((p) => CC.curClass(p.cur) === e.currency)) return "混進別的幣別";
  if (e.companies) { const miss = e.companies.filter((c) => !cos.includes(c)), extra = cos.filter((c) => !e.companies.includes(c)); if (miss.length) return "少了 " + miss.join("、"); if (extra.length) return "多了 " + extra.join("、"); }
  return "";
}
export function gradeOperate(q, fin) {
  const acts = fin.actions || [], r = fin.result || {}, names = acts.map((a) => a.action);
  if (q.expected_behavior === "not_found") return { pass: !acts.length && r.not_found === true, why: acts.length ? "不該做動作：" + names.join("、") : r.not_found === true ? "" : "沒有說查無資料", actions: names };
  let why = "";
  for (const e of q.expect) {
    const a = acts.filter((x) => x.action === e.action).pop();                  // 同一個動作做兩次時，畫面停在最後一次
    if (!a) { if (!e.optional) why = why || "沒有做 " + e.action; continue; }
    why = why || actionProblem(e, a);
  }
  const extra = names.filter((n) => !q.expect.some((e) => e.action === n));
  if (!why && extra.length) why = "多做了 " + extra.join("、");
  if (!why && q.reply && !new RegExp(q.reply, "i").test(r.reply || "")) why = "回覆沒有講清楚：" + (r.reply || "");
  return { pass: !why, why, actions: names };
}
export const grade = (q, fin) => (q.task === "similar" ? gradeSimilar(q, fin) : gradeOperate(q, fin));

/** 一題跑一次。call 可以換成假的模型（測試用）。 */
export async function runOne(q, { provider, model, call = complete }) {
  const route = [{ provider, model }], usage = { in: 0, out: 0 }, t0 = Date.now();
  const asked = async (o) => { const r = await call({ ...o, route }); usage.in += r.usage.in; usage.out += r.usage.out; return r; };
  const opts = q.task === "similar" ? { ...prepare({ kind: "insurance", ...q.input }), skill: "similar" } : { request: q.q, skill: "operate", ...prepareOperate(q.q) };
  try {
    const { messages, steps, ...fin } = await runAgent({ ...opts, complete: asked });
    return { id: q.id, task: q.task, subset: q.subset, ...grade(q, fin), ms: Date.now() - t0, usage, calls: fin.tool_calls, ...(fin.result.incomplete ? { incomplete: fin.result.incomplete } : {}), steps: steps.map((s) => ({ tool: s.tool, args: s.args, error: s.error })), result: fin.result };
  } catch (e) { return { id: q.id, task: q.task, subset: q.subset, pass: false, why: "執行失敗：" + (e.code || e.message), error: true, ms: Date.now() - t0, usage }; }
}

const pct = (a, b) => (b ? Math.round((a / b) * 100) + "%" : "—"), med = (l) => (l.length ? l.slice().sort((a, b) => a - b)[Math.floor((l.length - 1) / 2)] : 0);
export function summary(runs, model) {
  const out = {}, price = priceOf(model || "");
  for (const task of ["similar", "operate"]) {
    const l = runs.filter((r) => r.task === task); if (!l.length) continue;
    const q = l.filter((r) => r.quotes), picked = l.filter((r) => r.truth != null), S = (f) => l.reduce((a, r) => a + f(r), 0);
    out[task] = { runs: l.length, pass: l.filter((r) => r.pass).length, pass_rate: pct(l.filter((r) => r.pass).length, l.length), errors: l.filter((r) => r.error).length,
      ...(task === "similar" ? { pick_precision: pct(picked.reduce((a, r) => a + r.right, 0), picked.reduce((a, r) => a + r.picks.length, 0)), quotes_verified: pct(q.reduce((a, r) => a + r.quotes.ok, 0), q.reduce((a, r) => a + r.quotes.all, 0)) } : {}),
      median_s: +(med(l.map((r) => r.ms)) / 1000).toFixed(1), max_s: +(Math.max(...l.map((r) => r.ms)) / 1000).toFixed(1), tokens_in: Math.round(S((r) => r.usage.in) / l.length), tokens_out: Math.round(S((r) => r.usage.out) / l.length),
      ...(price ? { usd_per_run: +(S((r) => r.usage.in * price[0] + r.usage.out * price[1]) / 1e6 / l.length).toFixed(4) } : {}) };
  }
  return out;
}

async function main() {
  const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : d; };
  const models = arg("models", "").split(",").filter(Boolean).map((m) => { const i = m.indexOf(":"); return { provider: m.slice(0, i), model: m.slice(i + 1) }; });
  const ids = arg("ids", "").split(",").filter(Boolean), task = arg("task", ""), repeat = Number(arg("repeat", 1)), out = arg("out", "");
  const list = load().filter((q) => (!ids.length || ids.includes(q.id)) && (!task || q.task === task));
  if (!models.length || models.some((m) => !PROVIDERS[m.provider]) || !list.length) { console.error("用法見檔頭：--models 供應商:模型（" + Object.keys(PROVIDERS).join("、") + "）"); process.exit(1); }
  const log = console.log; console.log = (...a) => { if (!String(a[0]).startsWith("[ai]")) log(...a); };
  const all = {};
  for (const m of models) {
    const name = `${m.provider}:${m.model}`, jobs = Array.from({ length: repeat }, () => list).flat(), runs = [];
    log(`\n=== ${name}（${list.length} 題 × ${repeat}）`);
    await Promise.all(Array.from({ length: Number(arg("concurrency", 3)) }, async () => {
      for (let q; (q = jobs.shift()); ) { const r = await runOne(q, m); runs.push(r); log(`${r.pass ? "✓" : "✗"} ${r.id} ${(r.ms / 1000).toFixed(0)}s ${r.picks ? r.picks.length + " 張" : (r.actions || []).join("、")} ${r.why || ""}`); }
    }));
    all[name] = { summary: summary(runs, m.model), runs: runs.sort((a, b) => a.id.localeCompare(b.id)) };
    log(JSON.stringify(all[name].summary, null, 1));
    if (out) writeFileSync(out, JSON.stringify(all, null, 1));
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
