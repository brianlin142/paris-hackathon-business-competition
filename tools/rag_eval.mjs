/* tools/rag_eval.mjs — 檢索準不準、快不快（F82）：node tools/rag_eval.mjs [--fail] [--sample N]
 * 標準答案：比較表每一格的原文出處（data/compare-quotes.json，已逐格對過 PDF）。問「某商品的某件事」，前 k 段裡有沒有那一段原文。
 *   dev：調整排名時看的問法；held：第二組口語問法，後來也看過、拿來補 lexicon.js。
 *   blind：由沒看過對照表的另一個 agent 寫的 3 種問法（tools/rag_blind.json：商品經理、銀行業務、一般客戶）；不要照著它改規則，不然分數就沒有意義。
 *   blind2：2026-12-14 另外出的一組（tools/rag_blind2.json），只用來量一般模式，同樣不要照著它改規則。
 * 只算保守的命中：同一張商品、而且段落真的包含那段原文（60% 以上的字串一樣）；別處寫了同樣意思的不算。 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { site } from "../api/_agent/data.js";
import { index, search } from "../api/_rag/search.js";
import { searchDoc, hasText } from "../api/_agent/clauses.js";
import { squash } from "../api/_rag/text.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const QUESTIONS = {   // 欄位：[dev 問法, held 問法（口語）, 舊工具 search_clauses 最好的用詞（比較用）]
  front_fee: ["保費費用率是多少", "我繳的錢一開始會先被扣掉幾趴", "保費費用"], account_fee: ["帳戶管理費用每月收多少", "每個月會從帳戶扣走百分之幾", "帳戶管理費|保單管理費"],
  maint_fee: ["保單維護費用每月多少錢", "每月固定要付多少行政費", "保單維護費|保單行政費|保單管理費"], switch_fee: ["投資標的轉換費用與免費次數", "換基金要錢嗎 一年可以換幾次", "投資標的轉換費"],
  surrender_schedule: ["各保單年度的解約費用率", "第二年就不想要了會被扣多少", "解約費用率|解約費用"], withdrawal: ["部分提領費用怎麼收", "中途領一些錢出來要付多少手續費", "部分提領費用|部分提領"],
  loan_ratio: ["保單借款可借金額上限", "拿這張去週轉最多能借幾成", "保險單借款|保單借款"], min_guarantee: ["保證最低身故給付", "人走了至少能拿回多少", "身故保證|最低身故|返還保單帳戶價值"],
  gmdb_fee: ["身故保證費用率", "那個死亡保證要另外收多少", "身故保證費用"], bonus: ["加值給付的條件與比率", "放久了公司會不會多給獎金", "加值給付"],
  annuity_min_accum: ["年金累積期間最短幾年", "最快放幾年後才能開始領年金", "年金累積期間|年金給付開始日"], annuity_age: ["年金給付開始日的年齡限制", "幾歲以前一定要開始領年金", "年金給付開始日"],
  annuity_guarantee: ["年金保證期間幾年", "領年金領到一半過世剩下的怎麼辦", "保證期間"], annuity_cap: ["每年領取年金金額上限", "年金一年最多可以領多少錢", "年金金額"],
  annuity_adjust: ["年金金額的調整係數怎麼算", "第二年以後領的年金會變嗎", "調整係數"], annuity_max_age: ["年金最高給付到幾歲", "年金可以領到多老", "保險年齡"],
  payout: ["提減撥回投資資產的給付方式", "帳戶配息會直接給現金嗎", "撥回|提減|收益分配"], coverage_end: ["契約滿期日是幾歲", "這張保障到什麼時候結束", "滿期日|滿期"],
  coi: ["保險成本表每萬元淨危險保額費率", "年紀大了每個月保障的成本會變多貴", "保險成本"], death_type: ["身故給付甲型乙型的差別", "死了是賠保額還是連帳戶一起賠", "甲型|乙型"],
  death_floor: ["保單帳戶價值的最低比率門檻", "保額跟帳戶的錢要維持幾倍", "最低比率"], withdrawal_sa: ["部分提領後保險金額是否減少", "領錢出來保額會跟著變少嗎", "減少|部分提領"],
  predetermined_rate: ["預定利率是多少", "這張當初設定的利率幾趴", "預定利率"], reduced_paidup: ["減額繳清保險", "不想再繳了可是想留著保障", "減額繳清"],
  installment_option: ["保險金分期定期給付", "理賠金可以不要一次全拿嗎", "分期定期"],
  maturity_benefit: ["滿期或祝壽保險金", "一直活著到最後可以領多少", "祝壽保險金|滿期保險金"], death_calc: ["身故保險金計算方式", "人過世的時候賠多少怎麼算", "身故保險金"],
  bonus_basis: ["增值回饋分享金怎麼計算", "宣告利率比較高的時候多賺的怎麼分給我", "增值回饋分享金"], dividend_option: ["增值回饋分享金的給付方式選擇", "回饋的錢可以領現金還是抵保費", "增值回饋分享金"],
  par_dividend_option: ["保單紅利給付方式", "分紅可以怎麼領", "紅利"], min_amount: ["最低投保保險費", "最少要準備多少錢才能買", "保險費"], topup: ["增額保險費限制", "之後還可以再丟錢進去嗎 有沒有限制", "增額保險費|超額保險費"],
  issue_age: ["投保年齡範圍", "幾歲的人才能買", "投保年齡|承保年齡"],
};
const NONE = /^(?:無|未提供|不|沒有|—|條款未載明)/;
const squ = (s) => squash(s).toLowerCase();
const grams = (s) => { const g = []; for (let i = 0; i + 5 <= s.length; i++) g.push(s.slice(i, i + 5)); return g; };
export function goldSet() {
  const q = JSON.parse(readFileSync(resolve(ROOT, "data/compare-quotes.json"), "utf8")), v = JSON.parse(readFileSync(resolve(ROOT, "data/compare-fields.json"), "utf8")), out = [];
  for (const p of site().products) for (const [f, qs] of Object.entries(QUESTIONS)) { const x = (q[p.id] || {})[f]; if (!x || !["clause", "prospectus"].includes(x.doc) || squ(x.excerpt).length < 12) continue; const c = (v[p.id] || {})[f];
    if (!c || NONE.test(c.display || "") || /absent/.test(c.basis || "")) continue;   /* 這張沒有這項（值是「無」）：出處是別的句子，不能當標準答案 */
    out.push({ id: p.id, name: p.short || p.name, co: p.co, f, qs, doc: x.doc, page: x.page, g: grams(squ(x.excerpt)) }); }
  return out;
}
const hit = (text, g) => { const t = squ(text); let n = 0; for (const x of g) if (t.includes(x)) n++; return n / g.length >= 0.6; };
const J = (rel) => { try { return JSON.parse(readFileSync(resolve(ROOT, rel), "utf8")); } catch { return {}; } };
const pct = (a, q) => [...a].sort((x, y) => x - y)[Math.floor((a.length - 1) * q)];

/** → { n, r1, r3, r5, mrr, p50, p95, chars, by } */
export function evaluate(gold, ask) {
  let r1 = 0, r3 = 0, r5 = 0, mrr = 0, chars = 0; const ms = [], by = {};
  for (const c of gold) { const t = performance.now(), texts = ask(c); ms.push(performance.now() - t); chars += texts.join("").length;
    const i = texts.findIndex((x) => hit(x, c.g)), b = (by[c.f] ||= { n: 0, r1: 0, r5: 0 }); b.n++; if (i >= 0 && i < 5) { r5++; b.r5++; mrr += 1 / (i + 1); } if (i >= 0 && i < 3) r3++; if (i === 0) { r1++; b.r1++; } }
  const n = gold.length; return { n, r1: r1 / n, r3: r3 / n, r5: r5 / n, mrr: mrr / n, p50: pct(ms, 0.5), p95: pct(ms, 0.95), chars: Math.round(chars / n), by };
}
/** 一次問好幾張商品、好幾件事（「比較 P400、P528：解約費用、借款成數」）：每張 × 每件事算一格，附給模型的段落裡有沒有那一格的原文。固定種子，每次同一批題目。
 *  ask(q) → { text } 或 null；words(c) → 那一格的問法。→ { n 格數, ok, full 全部都有的題數比例, chars, ms } */
export function evaluateGrid(gold, ask, words, { products = [2, 3, 4], fields = [2, 3, 4, 5], rounds = 40, named = false } = {}) {
  let seed = 20261214, n = 0, ok = 0, full = 0, t = 0, chars = 0; const rnd = (k) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * k); }, ms = [], miss = {};
  const by = new Map(); for (const c of gold) if (words(c)) by.set(c.id, (by.get(c.id) || new Map()).set(c.f, c)); const all = [...by.keys()];
  for (const np of products) for (const nf of fields) for (let r = 0, guard = 0; r < rounds && guard < 5000; guard++) {
    const ids = []; while (ids.length < np) { const id = all[rnd(all.length)]; if (!ids.includes(id)) ids.push(id); }
    const common = [...by.get(ids[0]).keys()].filter((f) => ids.every((id) => by.get(id).has(f))); if (common.length < nf) continue;
    const fs = []; while (fs.length < nf) { const f = common[rnd(common.length)]; if (!fs.includes(f)) fs.push(f); } r++;
    const cell = (id, f) => by.get(id).get(f), q = `請比較 ${ids.map((id) => (named ? cell(id, fs[0]).name : id)).join("、")}，列成表格：${fs.map((f) => words(cell(ids[0], f)).replace(/[?？]$/, "")).join("、")}`;
    const t0 = performance.now(), a = ask(q); ms.push(performance.now() - t0); const seg = a ? a.text.split(/\n\n(?=\[P)/) : []; chars += a ? a.text.length : 0; let got = 0;
    for (const id of ids) for (const f of fs) { n++; if (seg.some((x) => x.includes(`[${id}]`) && hit(x, cell(id, f).g))) { ok++; got++; } else miss[f] = (miss[f] || 0) + 1; }
    t++; if (got === np * nf) full++;
  }
  return { n, t, ok: ok / n, full: full / t, chars: Math.round(chars / t), p50: pct(ms, 0.5), p95: pct(ms, 0.95), miss };
}
const P = (x) => (x * 100).toFixed(1) + "%";
const line = (name, r) => console.log(`${name.padEnd(30)} 前1名 ${P(r.r1)}  前3名 ${P(r.r3)}  前5名 ${P(r.r5)}  MRR ${r.mrr.toFixed(3)}  中位 ${r.p50.toFixed(1)}ms  p95 ${r.p95.toFixed(1)}ms  每題 ${r.chars} 字`);

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const t0 = performance.now(); index(); console.log(`載入索引 ${(performance.now() - t0).toFixed(0)}ms`);
  const i = process.argv.indexOf("--sample"), all = goldSet(), step = i > 0 ? Math.max(1, Math.floor(all.length / +process.argv[i + 1])) : 1, gold = all.filter((_, k) => k % step === 0);
  console.log(`${gold.length} 題（${new Set(gold.map((c) => c.id)).size} 張商品 × ${Object.keys(QUESTIONS).length} 種問題）`);
  const rag = (w, named) => (c) => search(named ? `${c.name} ${c.qs[w]}` : c.qs[w], { k: 5, ...(named ? {} : { ids: [c.id] }) }).results.filter((r) => r.ref === c.id || (r.same || []).some((s) => s.id === c.id)).map((r) => r.section + "\n" + r.text);
  const cl = gold.filter((c) => hasText(c.id));
  line("舊：search_clauses（專業用詞）", evaluate(cl, (c) => { const r = searchDoc(c.id, [c.qs[2]], { per: 5, chars: 400 }); return r ? r.passages.map((p) => p.text) : []; }));
  line("舊：search_clauses（口語）", evaluate(cl, (c) => { const r = searchDoc(c.id, c.qs[1].split(" "), { per: 5, chars: 400 }); return r ? r.passages.map((p) => p.text) : []; }));
  const dev = evaluate(gold, rag(0, false)); line("新：dev 問法", dev); const held = evaluate(gold, rag(1, false)); line("新：held 口語", held);
  const bq = J("tools/rag_blind.json"); for (const [w, n] of [[0, "商品經理"], [1, "銀行業務"], [2, "一般客戶"]]) { const g = gold.filter((c) => bq[c.f]); if (g.length) { const r = evaluate(g, (c) => rag(0, false)({ ...c, qs: [bq[c.f][w]] })); line(`新：blind ${n}`, r); } }
  line("新：dev，商品名寫在句子裡", evaluate(gold, rag(0, true)));
  // 一般模式實際附給模型的段落（api/_rag/plan.js passages()）：原文在不在裡面、沒附的比例、附錯商品的比例
  const { passages } = await import("../api/_rag/plan.js");
  const J2 = J("tools/rag_blind2.json");
  for (const [file, n] of [["tools/rag_blind.json", "blind（看過錯題）"], ["tools/rag_blind2.json", "blind2（不要照它改）"]]) { const q = J(file); for (const [how, lead] of [["編號", (c) => c.id], ["商品名", (c) => c.name]]) {
    let t = 0, ok = 0, none = 0, wrong = 0; for (const c of gold) for (const x of q[c.f] || []) { t++; const r = passages(`${lead(c)} ${x}`); if (!r) none++; else { if (!r.text.includes(`[${c.id}]`)) wrong++; if (hit(r.text, c.g)) ok++; } }
    if (t) console.log(`一般模式 ${n} ${how}：${t} 題，附到原文 ${P(ok / t)}，沒附 ${P(none / t)}，沒有那張商品 ${P(wrong / t)}`); } }
  for (const [n, words] of [["dev 問法", (c) => c.qs[0]], ["blind2 商品經理", (c) => (J2[c.f] || [])[0]], ["blind2 銀行業務", (c) => (J2[c.f] || [])[1]]]) for (const named of [false, true]) {
    const g = evaluateGrid(gold, (q) => passages(q), words, { named });
    console.log(`一般模式 好幾張 × 好幾件 ${n}${named ? "（商品名）" : ""}：${g.t} 題 ${g.n} 格，附到原文 ${P(g.ok)}，整題都有 ${P(g.full)}，每題 ${g.chars} 字，中位 ${g.p50.toFixed(1)}ms p95 ${g.p95.toFixed(1)}ms`); }
  if (process.argv.includes("--fail")) { console.log("\n各欄位（題數｜dev 前1／前5｜held 前1／前5）"); for (const [f, b] of Object.entries(dev.by).sort((a, b) => a[1].r5 / a[1].n - b[1].r5 / b[1].n)) console.log(`  ${f.padEnd(20)} ${String(b.n).padStart(4)}  ${P(b.r1 / b.n)}／${P(b.r5 / b.n)}   ${P(held.by[f].r1 / b.n)}／${P(held.by[f].r5 / b.n)}`); }
}
