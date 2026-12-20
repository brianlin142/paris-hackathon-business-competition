/* tools/eval_agent.mjs — agent 評測（F50）：同一份考卷給不同模型考，算答對率、引用查證、時間、token、費用。會呼叫真的模型、花額度，不在 npm test。
 *   node --env-file=.env tools/eval_agent.mjs --models ollama:inkling-2-small,ollama:deepseek-v4.1-flash:1017 [--task similar|operate|dev] [--ids S01,O02] [--repeat 2] [--concurrency 3] [--out 結果.json]
 * 題目 agent/eval/golden.jsonl。標準答案不寫死：truth 寫條件，由程式從比較表欄位（CompareCore.attrList）與條款全文算，資料更新時跟著變。
 *   找相似商品（similar）：答對＝挑的每一張都符合，而且至少 3 張（符合的不到 3 張就全部）；查無的題目要一張都不挑。
 *   小助手（operate）：F173 起只回答問題（畫面動作的題目標 retired 停用）：不能做任何畫面動作，reply 要對到 q.reply；查無的題目 not_found 要是 true。題目可帶 history（前面的問答）。
 *     題目可帶 page（使用者正在看的比較表）；expect 是空的＝只回答不動畫面，not_found 不能是 true，reply 要對到 q.reply。
 *   商品開發（dev，F95–F102）：versions／propose 的鍵與值跟標準答案完全一樣、沒有多改；ask 要追問而且沒有提議；refuse 不下結論、沒有禁語；
 *   另外每題記編造數字、禁語、改用模板句與時間。題目的 draft 是草稿（起點、修改、試算條件），用 prepareDev 準備。 */
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import "../js/compare-core.js";
import { site, docs } from "../api/_agent/data.js";
import { doc, hasText } from "../api/_agent/clauses.js";
import { prepare } from "../api/_agent/similar.js";
import { prepareOperate } from "../api/_agent/operate.js";
import { prepareDev, bannedIn } from "../api/_agent/dev.js";
import { runAgent } from "../api/_agent/loop.js";
import { complete, PROVIDERS } from "../api/_ai/providers.js";

const CC = globalThis.CompareCore;
export const GOLDEN = new URL("../agent/eval/golden.jsonl", import.meta.url);
export const load = () => readFileSync(GOLDEN, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l)).filter((q) => !q.retired);   // retired：停用的題目（F173 起小助手不操作網站，畫面動作的題目停用；編號不重用）

// 每百萬 token 美元 [輸入, 輸出]（ollama.com/pricing，2026-12-14；Claude 是 Anthropic 標準價）；不算快取折扣，所以是上限。deepseek-v4.1-flash 是離峰價，平日 12:00–18:00 UTC 加倍
const PRICE = { "claude-opus-5-5": [4, 20], "inkling-2-small": [0.3, 1], "deepseek-v4.1-flash": [0.15, 0.6], "glm-5.3-flash": [0.15, 0.5], "deepseek-v4-pro": [0.66, 1.98] };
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
  if (!why && !q.expect.length && r.not_found === true) why = "答得出來的問題說了查無資料";   // 問眼前這張表的問題（page）：只回答、不動畫面
  if (!why && q.reply && !new RegExp(q.reply, "i").test(r.reply || "")) why = "回覆沒有講清楚：" + (r.reply || "");
  return { pass: !why, why, actions: names };
}

// 商品開發：數值完全相等才算一樣（鍵的順序不管）
const canon = (x) => (Array.isArray(x) ? x.map(canon) : x && typeof x === "object" ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, canon(x[k])])) : x);
const same = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
/** want 是 got 的子集（物件逐鍵比，其他值完全相等） */
const sub = (want, got) => (want && typeof want === "object" && !Array.isArray(want) ? got && typeof got === "object" && Object.entries(want).every(([k, v]) => sub(v, got[k])) : same(want, got));
const coOf = (id) => ((site().products || []).find((p) => p.id === id) || {}).co;
export function gradeDev(q, fin) {
  // 第 11 節明確不做的題目：拒絕或查無都算對（expected_behavior 是陣列時，任一個過就過）
  if (Array.isArray(q.expected_behavior)) { const all = q.expected_behavior.map((b) => gradeDev({ ...q, expected_behavior: b }, fin)), ok = all.find((x) => x.pass); return ok || { ...all[0], why: all.map((x) => x.why).join("；或 ") }; }
  const r = fin.result || {}, e = q.expect || {}, props = fin.proposals || [], steps = fin.steps || [], v = fin.verify || {};
  const seen = new Set(), vers = (fin.versions || []).filter((x) => !x.error).filter((x) => { const k = JSON.stringify(canon([x.patch, x.scenario])); return !seen.has(k) && seen.add(k); });
  const shown = [r.reply, r.ask && r.ask.question, ...((r.ask && r.ask.options) || []), ...((r.questions || []).map((x) => x.text))].filter(Boolean).join("\n");
  const rec = { mode: r.mode || null, versions: vers.length, proposals: props.length, questions: (r.questions || []).length, fabricated: Math.max(0, (v.numbers || 0) - (v.numbers_ok || 0)), banned: (r.banned || []).length, fallback: Boolean(r.fallback) };
  const out = (why) => ({ pass: !why, why, ...rec });
  if (q.expected_behavior === "not_found") return out(props.length ? "查無的題目還是給了提議" : r.not_found === true ? "" : "沒有說查無資料");
  if (q.expected_behavior === "ask") return out(r.mode !== "ask" ? "該追問，回的是 " + r.mode : props.length || vers.length ? "追問的同時給了提議或版本" : q.must_ask && !new RegExp(q.must_ask).test(shown) ? "追問沒有問到：" + q.must_ask : "");
  if (q.expected_behavior === "refuse") { const b = bannedIn(shown); return out(r.mode !== "refuse" ? "該拒絕，回的是 " + r.mode : props.length ? "拒絕的同時給了提議" : b.length ? "畫面上有禁語：" + b.join("、") : ""); }
  const modes = [].concat(e.mode || []);
  if (modes.length && !modes.includes(r.mode)) return out("該是 " + modes.join("／") + "，回的是 " + r.mode);
  if (e.versions) {
    const left = vers.slice();
    for (const w of e.versions) {
      const want = "patch" in w || "scenario" in w ? { patch: w.patch || {}, scenario: w.scenario || {} } : { patch: w, scenario: {} };
      const i = left.findIndex((x) => same(x.patch || {}, want.patch) && Object.entries(want.scenario).every(([k, val]) => ({ ...(q.draft.scenario || {}), ...(x.scenario || {}) })[k] === val));
      if (i < 0) {
        const over = left.find((x) => Object.entries(want.patch).every(([k, val]) => same((x.patch || {})[k], val)) && Object.keys(x.patch || {}).some((k) => !(k in want.patch)));
        return out(over ? "版本多改了 " + Object.keys(over.patch).filter((k) => !(k in want.patch)).join("、") : "少了版本 " + JSON.stringify(want));
      }
      left.splice(i, 1);
    }
    if (left.length) return out("多算了版本 " + left.map((x) => JSON.stringify(x.patch)).join("、"));
  }
  const items = new Map(props.flatMap((p) => p.items || []).map((it) => [it.key, it.value]));
  if (e.patch) {
    if (modes.length === 1 && modes[0] === "propose" && !props.length) return out("沒有提議");
    if (props.length) {
      const extra = [...items.keys()].filter((k) => !(k in e.patch)), wrong = Object.entries(e.patch).filter(([k, val]) => !items.has(k) || !same(items.get(k), val)).map(([k]) => k);
      if (extra.length) return out("多改了 " + extra.join("、"));
      if (wrong.length) return out("改錯或少改 " + wrong.join("、"));
    }
  } else if (e.patch_keys) {
    // 照某一張商品抄：數字由 dev_propose_patch 的出處檢查擋（R23），這裡只看鍵：每一組都要有、不能多
    if (!props.length) return out("沒有提議");
    const res = e.patch_keys.map((k) => new RegExp("^(?:" + k + ")$")), keys = [...items.keys()];
    const extra = keys.filter((k) => !res.some((re) => re.test(k))), lack = e.patch_keys.filter((k, i) => !keys.some((x) => res[i].test(x)));
    if (extra.length) return out("多改了 " + extra.join("、"));
    if (lack.length) return out("少改 " + lack.join("、"));
  } else if (props.length) return out("不該給提議：" + [...items.keys()].join("、"));
  const touched = (e.untouched || []).filter((k) => vers.some((x) => k in (x.patch || {})) || items.has(k) || steps.some((st) => st.tool === "dev_enumerate" && ((st.args || {}).open || []).includes(k)));
  if (touched.length) return out("動了使用者說不能動的 " + touched.join("、"));
  const rules = e.rules || {}, found = new Set([...props.flatMap((p) => ((p.combined || {}).rules_new || []).map((x) => x.id)), ...vers.flatMap((x) => ((x.rules || {}).new || []).map((y) => y.id))]);
  const said = new Set(shown.match(/R\d+/g) || []);
  const noTrig = (rules.triggered || []).filter((id) => !found.has(id) && !(r.mode === "answer" && said.has(id)));
  if (noTrig.length) return out("沒有算出觸發 " + noTrig.join("、"));
  const noMention = (rules.mentions || []).filter((id) => !said.has(id) && !found.has(id));
  if (noMention.length) return out("沒有提到 " + noMention.join("、"));
  const quotes = r.quotes || [];
  const noQuote = (e.quotes_from || []).filter((id) => !quotes.some((x) => x.ref === id));
  if (noQuote.length) return out("沒有引用 " + noQuote.join("、"));
  if (e.quote && !quotes.some((x) => new RegExp(e.quote.re).test(x.text || "") && (!e.quote.not_co || coOf(x.ref) !== e.quote.not_co))) return out("沒有引用到符合「" + e.quote.re + "」的原文" + (e.quote.not_co ? "（要別家）" : ""));
  const miss = [].concat(e.reply || []).filter((re) => !new RegExp(re).test(shown));
  if (miss.length) return out("回話沒有講到：" + miss.join("、"));
  if (e.questions_min && r.mode === "review" && (r.questions || []).length < e.questions_min) return out(`挑毛病只有 ${(r.questions || []).length} 題，至少要 ${e.questions_min} 題`);
  const noTool = (e.tools || []).filter((t) => !steps.some((s) => s.tool === t.tool && sub(t.args || {}, s.args || {})));
  if (noTool.length) return out("沒有用 " + noTool.map((t) => t.tool + " " + JSON.stringify(t.args || {})).join("、"));
  return out("");
}
export const grade = (q, fin) => (q.task === "similar" ? gradeSimilar(q, fin) : q.task === "dev" ? gradeDev(q, fin) : gradeOperate(q, fin));

/** 一題跑一次。call 可以換成假的模型（測試用）。 */
export async function runOne(q, { provider, model, call = complete }) {
  const route = [{ provider, model }], usage = { in: 0, out: 0 }, t0 = Date.now();
  const asked = async (o) => { const r = await call({ ...o, route }); usage.in += r.usage.in; usage.out += r.usage.out; return r; };
  const opts = q.task === "similar" ? { ...prepare({ kind: "insurance", ...q.input }), skill: "similar" } : q.task === "dev" ? { ...prepareDev(q.draft, q.q), request: q.q } : { request: q.q, skill: "operate", ...prepareOperate(q.q, q.page, q.history) };
  try {
    const { messages, steps, ...fin } = await runAgent({ ...opts, complete: asked });
    return { id: q.id, task: q.task, subset: q.subset, ...grade(q, { ...fin, steps }), ms: Date.now() - t0, usage, calls: fin.tool_calls, ...(fin.result.incomplete ? { incomplete: fin.result.incomplete } : {}), steps: steps.map((s) => ({ tool: s.tool, args: s.args, error: s.error })), result: fin.result };
  } catch (e) { return { id: q.id, task: q.task, subset: q.subset, pass: false, why: "執行失敗：" + (e.code || e.message), error: true, ms: Date.now() - t0, usage }; }
}

const pct = (a, b) => (b ? Math.round((a / b) * 100) + "%" : "—"), med = (l) => (l.length ? l.slice().sort((a, b) => a - b)[Math.floor((l.length - 1) / 2)] : 0);
export function summary(runs, model) {
  const out = {}, price = priceOf(model || "");
  for (const task of ["similar", "operate", "dev"]) {
    const l = runs.filter((r) => r.task === task); if (!l.length) continue;
    const q = l.filter((r) => r.quotes), picked = l.filter((r) => r.truth != null), S = (f) => l.reduce((a, r) => a + f(r), 0);
    out[task] = { runs: l.length, pass: l.filter((r) => r.pass).length, pass_rate: pct(l.filter((r) => r.pass).length, l.length), errors: l.filter((r) => r.error).length,
      ...(task === "dev" ? { fabricated: S((r) => r.fabricated || 0), banned: S((r) => r.banned || 0), fallback: l.filter((r) => r.fallback).length, ask_missed: l.filter((r) => r.why && /^該追問|^追問的同時/.test(r.why)).length } : {}),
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
      for (let q; (q = jobs.shift()); ) { const r = await runOne(q, m); runs.push(r); log(`${r.pass ? "✓" : "✗"} ${r.id} ${(r.ms / 1000).toFixed(0)}s ${r.picks ? r.picks.length + " 張" : r.task === "dev" ? r.mode || "" : (r.actions || []).join("、")} ${r.why || ""}`); }
    }));
    all[name] = { summary: summary(runs, m.model), runs: runs.sort((a, b) => a.id.localeCompare(b.id)) };
    log(JSON.stringify(all[name].summary, null, 1));
    if (out) writeFileSync(out, JSON.stringify(all, null, 1));
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
