/* tools/build_positioning.mjs — 規格定位的費用表（F90）：條款與說明書 PDF → data/positioning-fees.json
 *
 *   node tools/build_positioning.mjs             重新產生（先跑過 node tools/extract_fields.mjs）
 *   node tools/build_positioning.mjs P400 P655   只印這幾張，不寫檔
 *   node tools/build_positioning.mjs --check     拿已產生的檔案跟說明書 0% 範例對帳，差超過 ±0.1% 的列出來（不改值）
 *
 * 比較表的 data/compare-fields.json 只記「0–2.5%」「最高 0.1667%」這種範圍；算費用要知道哪個保費適用哪一級，所以從同一段原文再把級距讀出來。
 * 只收讀得確定的：級數對得上、費率由高到低、最高一級等於比較表的值；不符合就寫進 issues、不填值（規格定位會回「無法試算」）。
 * 輸出格式見 docs/architecture/data.md 3.13。 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { pagesOf } from "./extract_clauses.mjs";
import { CUR, CURS, Doc, feeItem, feeTable, mainCur, num } from "./fields_fees.mjs";
import { clauseFile, loadProducts } from "./extract_fields.mjs";
import "../js/position-cost.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), ".."), OUT = resolve(ROOT, "data/positioning-fees.json");
const AMT = "(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d+)?萬?", PCT = "\\d+(?:\\.\\d+)?";
const ALL = "*";   // 不分幣別
/** 金額沒寫幣別時是哪一種：real-data 只寫「FX」的看文件抓到的幣別；都不知道是「?」，算的時候對不到，不會拿錯幣別的門檻來用 */
const curOf = (p, f) => { if (p.cur !== "FX") return mainCur(p); const l = f.currency ? f.currency.display.split("／") : []; return l.includes("USD") ? "USD" : l[0] || "?"; };

/** 一段文字裡的金額 → [[幣別, 數字]…]；幣別寫在前面或後面都認，沒寫的用 cur */
function amounts(s, cur) {
  s = s.replace(new RegExp(`(${AMT})\\(含\\)~未滿(${AMT})(${CURS})`, "g"), "$1$3$2$3");   // 「66,600(含)~未滿 166,600 美元」兩個數字都是美元
  const out = [], re = new RegExp(`(${CURS})?(${AMT})(?![\\d.,]*%)(?:元)?(${CURS})?`, "g");
  for (const m of s.matchAll(re)) out.push([m[3] && !m[1] ? CUR[m[3]] : m[1] ? CUR[m[1]] : cur, num(m[2])]);
  return out;
}
/** 門檻（由低到高）＋費率（由高到低）→ [[下限, 費率]…]。floor：第一級寫成「1 萬~2 萬」，1 萬是最低保費、不是級距 */
function ladder(values, rates, floor) {
  const v = [...new Set(values)].sort((a, b) => a - b); if (floor && v.length === rates.length) v.shift();
  if (v.length !== rates.length - 1 || !v.every((x) => x > 0)) return null;
  return rates.map((r, i) => [i ? v[i - 1] : 0, r]);
}
const falling = (r) => r.every((x, i) => !i || x < r[i - 1]);

/** 保費費用 → { tiers:{幣別:[[保費下限, %]…]}, installments, target } 或 { issue } */
function frontTiers(p, f, body, raw) {
  const installments = /分為十二次收取/.test(body) ? 12 : 1, t = f.display.match(/^目標 (\d+(?:\.\d+)?)/);
  if (t) return { tiers: { [ALL]: [[0, +t[1]]] }, installments: 1, target: true };   // 目標保費：躉繳情境整筆視為目標保費、用第 1 年的費率
  if (!/–/.test(f.display)) return { tiers: { [ALL]: [[0, f.value]] }, installments };
  const cur = p.main, tiers = {};
  const grid = body.match(new RegExp(`((?:${PCT}%){2,})(?:[^%\\d]{0,24}?)(?=(?:${CURS})未達)([\\s\\S]*)`));
  if (grid) {   // 法巴：第一列是費率，下面每個幣別一列門檻
    const rates = grid[1].split("%").filter(Boolean).map(Number);
    for (const part of grid[2].split(new RegExp(`(?=(?:${CURS})未達)`))) { const c = part.match(new RegExp(`^(${CURS})`)); if (!c) continue; const l = ladder([...part.matchAll(/\d[\d,]*/g)].map((m) => num(m[0])), rates); if (l) tiers[CUR[c[1]]] = l; }
    if (!falling(rates)) return { issue: "費率不是由高到低" };
    return Object.keys(tiers).length ? { tiers, installments } : { issue: "級距讀不確定" };
  }
  const parts = raw.replace(/註\s*\d?\s*[:：][\s\S]*$/, "").split(new RegExp(`(${PCT})\\s*%`)), rates = parts.filter((_, i) => i % 2).map(Number), segs = parts.filter((_, i) => !(i % 2)).slice(0, -1).map((s) => s.replace(/\s+(?=\d)/g, " ").replace(/(?<!\d)\s+|\s+(?!\d)/g, ""));   // 數字之間的空白留著，才不會黏成一個
  if (/目標保險費保費費用率超額保險費保費費用率/.test(body)) { rates.splice(1, 1); segs.splice(1, 1); }   // 凱基：第一列右邊那個是超額保費
  if (/有效契約客戶/.test(body)) return { issue: "費率依是否為有效契約客戶而不同" };
  if (/A型|B型/.test(body)) return { issue: "A 型與 B 型費率不同" };
  if (!falling(rates)) return { issue: "費率不是由高到低" };
  const head = segs[0].search(/\d|未達|未滿/), cols = [...segs[0].slice(0, head).matchAll(new RegExp(CURS, "g"))].map((m) => CUR[m[0]]), at = segs.map((s, i) => amounts(i ? s : s.slice(head), cur));
  if (cols.length > 1) {   // 各幣別並排成幾欄：每一列的數字平均分給各欄
    if (at.some((r) => r.length % cols.length)) return { issue: "級距讀不確定" };
    cols.forEach((c, k) => { const l = ladder(at.flatMap((r) => r.slice((k * r.length) / cols.length, ((k + 1) * r.length) / cols.length).map((x) => x[1])), rates); if (l) tiers[c] = l; });
  } else for (const c of new Set(at.flat().map((x) => x[0]))) { const own = at.map((r) => r.filter((x) => x[0] === c).map((x) => x[1])), l = ladder(own.flat(), rates, new Set(own[0]).size === 2); if (l) tiers[cols.length ? cols[0] : c] = l; }
  return Object.keys(tiers).length ? { tiers, installments } : { issue: "級距讀不確定" };
}

/** 帳戶管理費 → { tiers:{幣別:[[保費下限, [10 年]]…]}, note? } 或 { issue } */
function accountTiers(p, f, doc) {
  const one = { tiers: { [ALL]: [[0, f.rates]] } }; if (!f.rates) return { issue: "沒有逐年費率" };
  const a = feeTable(doc), t = doc.t.slice(a ? a.a : 0, a ? a.b : undefined), n = f.rates.filter((x) => x > 0).length, tiers = {}, cur = p.main;
  const put = (c, l) => { if (l && l.every(([min, r], i) => r.length === 10 && r.every((x) => x >= 0) && (!i || min > l[i - 1][0]) && (i || JSON.stringify(r) === JSON.stringify(f.rates)))) tiers[c] = l; };
  const spread = (cols) => (cols.length >= 10 ? cols.slice(0, 10) : Array.from({ length: 10 }, (_, y) => cols[Math.min(y, cols.length - 1)]));
  let m;
  if (/保單行政費率如下表:保單年度檢核是否完成開通/.test(t)) return { ...one, note: "以未開通網路服務計" };
  if ((m = [...t.matchAll(new RegExp(`(${CURS})未達(${AMT})元者((?:${PCT}%){2,})達(${AMT})\\(含\\)元者((?:${PCT}%){2,})`, "g"))]).length) {   // 法巴：第 1~2、3、4 年以後三欄
    for (const x of m) { const hi = x[3].split("%").filter(Boolean).map(Number), lo = x[5].split("%").filter(Boolean).map(Number); put(CUR[x[1]], [[0, f.rates], [num(x[4]), f.rates.map((r) => lo[hi.indexOf(r)] ?? NaN)]]); }
  } else if ((m = t.match(new RegExp(`帳戶管理費用率(${PCT})%(${PCT})%收取帳戶管理費用當時`)))) {   // 法巴：每年一樣、依保費兩級
    for (const x of t.matchAll(new RegExp(`(${CURS})未達(${AMT})元者達(${AMT})\\(含\\)元以上者`, "g"))) put(CUR[x[1]], [[0, f.rates], [num(x[3]), f.rates.map((r) => (r > 0 ? +m[2] : 0))]]);
  } else if ((m = [...t.matchAll(new RegExp(`(i{1,3})\\.((?:(?!每月費用率).)*?)保單年度12345\\(含\\)以後每月費用率((?:${PCT}%){5})`, "g"))]).length) {   // 台壽：i.／ii.／iii. 各一張表
    const rows = m.map((x) => spread(x[3].split("%").filter(Boolean).map(Number))), all = m.flatMap((x) => amounts(x[2], cur));
    for (const c of new Set(all.map((x) => x[0]))) { const v = [...new Set(all.filter((x) => x[0] === c).map((x) => x[1]))].sort((x, y) => x - y); if (v.length === rows.length - 1) put(c, rows.map((r, i) => [i ? v[i - 1] : 0, r])); }
  } else if ((m = t.match(new RegExp(`總繳保險費-總部分提領金額未達(${AMT})(${AMT})\\(含\\)~(${AMT}?)(\\3)\\(含\\)以上((?:第\\d年(?:及以後)?(?:每月${PCT}%)+)+)`)))) {   // 國泰：保單行政費三級
    const ys = [...m[5].matchAll(new RegExp(`第(\\d)年(?:及以後)?((?:每月${PCT}%)+)`, "g"))].map((x) => x[2].match(new RegExp(PCT, "g")).map(Number));
    put(cur, [0, num(m[2]), num(m[3])].map((v, k) => [v, spread(ys.map((r) => (r.length === 3 ? r[k] : r[0])))]));
  } else if ((m = [...t.matchAll(new RegExp(`(${AMT})\\((?:不含|含)\\)(以內|以上)[:：]第1-(\\d)年[:：](${PCT})%/月,第\\d年起[:：]0%`, "g"))]).length > 1) {   // 富邦
    put(cur, m.map((x) => [x[2] === "以內" ? 0 : num(x[1]), Array.from({ length: 10 }, (_, y) => (y < +x[3] ? +x[4] : 0))]));
  } else if (!/–/.test(f.display) && (!/最高/.test(f.display) || new RegExp(`保單年度帳戶管理費用率1${PCT}%2${PCT}%`).test(t))) return one;
  return Object.keys(tiers).length ? { tiers } : /–|最高/.test(f.display) ? { issue: "分級讀不確定" } : one;
}

/** 保單維護費 → { amount:{幣別: 每月}, waive:{幣別: 保費門檻}, step?, from_year, to_year, note? } */
function maint(p, f, doc) {
  if (!f.value) return { amount: { [ALL]: 0 }, waive: {}, from_year: 1, to_year: null };
  const list = (f.detail || []).find((d) => d[0] === "各幣別每月"), codes = [...new Set(Object.values(CUR))].join("|"), toCode = (s) => s.replace(/NT\$/g, "TWD ");
  const amount = {}, waive = {}; for (const m of toCode(list ? list[1] : f.display.split("／月")[0]).matchAll(new RegExp(`(${codes}) ([\\d.,]+)`, "g"))) amount[m[1]] = num(m[2]);
  const cur = Object.keys(amount).includes(p.main) ? p.main : Object.keys(amount)[0], free = f.display.match(/滿 ([\d.,]+) ?(萬)?免收/), step = f.display.match(/，([\d.,]+) ?(萬)?以上 (?:NT\$|[A-Z]{3} )([\d.]+)/);
  const n = (a, w) => num(a) * (w ? 1e4 : 1);
  if (free) {
    waive[cur] = n(free[1], free[2]);
    const g = doc.t.match(new RegExp(`高保費優惠標準((?:(?:${CURS})[\\d,]+\\(含\\)以上)+)`)); if (g) for (const m of g[1].matchAll(new RegExp(`(${CURS})([\\d,]+)\\(含\\)以上`, "g"))) waive[CUR[m[1]]] = num(m[2]);
    const o = doc.t.match(new RegExp(`後之餘額達((?:或?(?:${CURS})${AMT}元){2,})者`)); if (o) for (const [c, v] of amounts(o[1], cur)) waive[c] = v;
    if (waive[cur] !== n(free[1], free[2])) return { issue: "免收門檻兩處寫的不一樣" };
  }
  const to = f.display.match(/收 (\d+) 年/), note = /電子通知免收/.test(f.display) ? "以未申請電子通知計" : /符合條件免收/.test(f.display) ? "以不符合免收條件計" : null;
  if (/符合條件免收/.test(f.display)) { const o = doc.t.match(new RegExp(`後之餘額達((?:或?(?:${CURS})${AMT}元)+)者`)); if (o) for (const [c, v] of amounts(o[1], cur)) waive[c] = v; }
  return { amount, waive, ...(step && { step: { [cur]: [n(step[1], step[2]), num(step[3])] } }), from_year: /第 1 年免收/.test(f.display) ? 2 : 1, to_year: to ? +to[1] : null, ...(note && !Object.keys(waive).length && { note }) };
}

/** 加值給付 → { items:[js/position-cost.js 的格式；fixed 的 tiers 依幣別], note? }；只收「看持有年數與帳戶價值」的，其他不計入並說明 */
function bonus(p, f) {
  const d = f.display, items = []; let m;
  if (!f.value) return { items };
  if (/目標保費/.test(d)) return { items, note: "加值給付依目標保費繳費情況給，未計入" };
  if (p.id === "P532") return { items, note: "加值給付以繳足定期保費為條件，未計入" };
  if ((m = d.match(/^第 (\d+) 年一次 /))) {
    const cur = p.main, n = (s) => num(s.replace(/[^\d.,萬]/g, "")), tiers = (f.detail || []).map(([a, b]) => [n(a.split("≥")[1] || ""), n(b)]);
    return tiers.length && tiers.flat().every((x) => x > 0) ? { items: [{ type: "fixed", at: +m[1], tiers: { [cur]: tiers } }] } : { issue: "加值給付條件讀不確定" };
  }
  for (const s of d.replace(/（.*?）/g, "").split("，")) {
    if ((m = s.match(/^第 (\d+)(?:–(\d+))? 年(起)?(每年|每月)? ?([\d.]+)%$/))) items.push({ type: m[4] === "每月" ? "month_av" : "avg_av", from: +m[1], to: m[2] ? +m[2] : m[3] ? null : +m[1], rate: +m[5] });
    else return { issue: "加值給付條件讀不確定" };
  }
  return { items, ...(/（/.test(d) && { note: "加值給付用沒有續繳的比例" }) };
}

/** 一張商品 → { load, acct, maint, bonus, issues } */
export function readFees(p, f, docs) {
  p = { ...p, main: curOf(p, f) };
  const out = {}, issues = {}, put = (key, field, x) => { if (x.issue) issues[key] = x.issue; else out[key] = { ...x, doc: field.doc, page: field.page || null }; };
  const of = (x) => docs[x.doc] || docs.clause || docs.prospectus;
  if (f.front_fee) { const d = of(f.front_fee), tb = d && feeTable(d), it = tb && feeItem(d, tb, /保費費用/); const h = !it && d && d.find(/1\.保費費用保費費用為.*?(?=2\.身故保證費用)/), at = it || h; put("load", f.front_fee, frontTiers(p, f.front_fee, at ? d.t.slice(at.a, at.b).split(/註\d?[:：]/)[0] : "", at ? d.raw(at.a, at.b) : "")); }
  if (f.account_fee) put("acct", f.account_fee, accountTiers(p, f.account_fee, of(f.account_fee)));
  if (f.maint_fee) put("maint", f.maint_fee, maint(p, f.maint_fee, of(f.maint_fee)));
  if (f.bonus) put("bonus", f.bonus, bonus(p, f.bonus));
  if (out.load) { const hi = Math.max(...Object.values(out.load.tiers).map((t) => t[0][1])); if (hi !== f.front_fee.value && !out.load.target) { delete out.load; issues.load = "最高一級跟比較表不一樣"; } }
  return Object.assign(out, Object.keys(issues).length ? { issues } : {});
}

/** 說明書的範例條件：躉繳、0% 情境 → { premium, cur }；分期的不對帳 */
const exampleOf = (f) => { const m = ((f.av_ratio || {}).cond || "").match(/躉繳 (NT\$|[A-Z]{3} )([\d,.]+)(萬)?$/); return m && { cur: m[1] === "NT$" ? "TWD" : m[1].trim(), premium: num(m[2]) * (m[3] ? 1e4 : 1) }; };
const tierAt = (t, P) => t.filter(([min]) => P >= min).pop()[1];
const byCur = (o, c) => (o[c] !== undefined ? o[c] : o[ALL]);
/** 費用表＋保費＋幣別 → js/position-cost.js 的輸入；缺的列在 missing。js/position-core.js 的 feeInput 做同一件事，這裡只給對帳用 */
export function reconcile(fields, fees) {
  const rows = [];
  for (const [id, x] of Object.entries(fees)) {
    if (id === "_meta") continue; const f = fields[id] || {}, ex = exampleOf(f); if (!ex || !x.load || !x.acct || !x.maint || !(f.surrender_schedule || {}).rates) continue;
    if (f.coi || f.coverage_end || !f.gmdb_fee || f.gmdb_fee.value) continue;   // 有保險成本或身故保證費用的，範例包含這些錢，不能直接比
    const { cur, premium } = ex, load = byCur(x.load.tiers, cur), acct = byCur(x.acct.tiers, cur), amt = byCur(x.maint.amount, cur); if (!load || !acct || amt == null) continue;
    const st = x.maint.step && x.maint.step[cur], fee = premium >= (x.maint.waive[cur] || Infinity) ? 0 : st && premium >= st[0] ? st[1] : amt;
    const input = { premium, load_pct: tierAt(load, premium), load_installments: x.load.installments, acct_by_year: tierAt(acct, premium), surrender_by_year: f.surrender_schedule.rates,
      fixed_by_year: Array.from({ length: 10 }, (_, y) => (y + 1 >= x.maint.from_year && (!x.maint.to_year || y < x.maint.to_year) ? fee : 0)),
      bonus: ((x.bonus || {}).items || []).map((b) => (b.type === "fixed" ? { ...b, tiers: b.tiers[cur] || [] } : b)) };
    const zero = (f.av_ratio.cells || []).find((c) => c.label === "0%"); if (!zero) continue;
    for (const v of zero.values.filter((v) => v.paid === premium)) { const s = globalThis.PositionCost.simulate(input, { N: v.year }); if (s.lapsed) continue; rows.push({ id, year: v.year, av: v.av, got: s.av[v.year], diff: s.av[v.year] / v.av - 1, input }); }
  }
  return rows;
}

/** 文件沒寫某項費用，但把它當 0 算出來的每一年都跟說明書 0% 範例一樣（±0.1%，而且要對到第 10 年）→ { keys, doc, page }；對不上、或費用讀不準的回 null。
 * 這是規格「沒寫不能當 0」唯一的例外（使用者 2026-12-14 決定），只給規格定位用，比較表照樣顯示「條款未載明」 */
export function zeroByExample(id, f, x, conflicts) {
  const KEY = { load: "front_fee", acct: "account_fee", maint: "maint_fee" }, keys = Object.keys(KEY).filter((k) => !x[k]);
  if (!keys.length || !f.av_ratio || x.issues || keys.some((k) => f[KEY[k]] || (conflicts || []).some((c) => c.key === KEY[k]))) return null;
  const none = { load: { tiers: { "*": [[0, 0]] }, installments: 1 }, acct: { tiers: { "*": [[0, Array(10).fill(0)]] } }, maint: { amount: { "*": 0 }, waive: {}, from_year: 1, to_year: null } };
  const rows = reconcile({ [id]: f }, { [id]: { ...x, ...Object.fromEntries(keys.map((k) => [k, none[k]])) } });
  return rows.some((r) => r.year === 10) && rows.every((r) => Math.abs(r.diff) <= 0.001) ? { keys, doc: f.av_ratio.doc, page: f.av_ratio.page || null } : null;
}

function main() {
  const only = process.argv.slice(2).filter((x) => /^P\d+$/.test(x)), J = (f) => JSON.parse(readFileSync(resolve(ROOT, f), "utf8")), fields = J("data/compare-fields.json");
  const report = (fees) => {
    const rows = reconcile(fields, fees), ids = [...new Set(rows.map((r) => r.id))], bad = ids.map((id) => rows.filter((r) => r.id === id).sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff))[0]).filter((r) => Math.abs(r.diff) > 0.001);
    console.log(`跟說明書 0% 範例對帳：${ids.length} 張，${ids.length - bad.length} 張差距在 ±0.1% 內`); for (const b of bad) console.log(`  ${b.id} 第 ${b.year} 年：說明書 ${b.av}、算出 ${b.got.toFixed(1)}（${(b.diff * 100).toFixed(2)}%）`);
  };
  if (process.argv.includes("--check")) return report(J("data/positioning-fees.json"));
  const pros = J("data/prospectus/prospectus.json"), products = loadProducts().products.filter((p) => p.line === "inv" && (!only.length || only.includes(p.id))), out = {}, issues = {};
  for (const p of products) {
    const f = fields[p.id]; if (!f) continue;
    const need = new Set(["front_fee", "account_fee", "maint_fee"].map((k) => f[k] && f[k].doc).filter(Boolean)), files = { clause: clauseFile(p.id), prospectus: pros[p.id] && pros[p.id].file ? resolve(ROOT, pros[p.id].file) : null }, docs = {};
    for (const k of need) if (files[k] && existsSync(files[k])) docs[k] = new Doc(pagesOf(files[k], "raw"), k);
    if (!docs.clause && !docs.prospectus) continue;
    const x = readFees(p, f, docs), zero = zeroByExample(p.id, f, x, (fields._meta.conflicts || {})[p.id]); if (zero) x.example_zero = zero; out[p.id] = x; if (x.issues) issues[p.id] = x.issues;
    if (only.length) console.log(p.id, p.name, JSON.stringify(x, null, 1));
  }
  if (only.length) return;
  writeFileSync(OUT, "{\n" + Object.entries({ _meta: { generated_by: "tools/build_positioning.mjs", products: Object.keys(out).length }, ...out }).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(",\n") + "\n}\n");
  console.log(`寫好 ${Object.keys(out).length} 張；讀不確定的 ${Object.keys(issues).length} 張`); for (const [id, v] of Object.entries(issues)) console.log("  " + id, JSON.stringify(v));
  const zeros = Object.entries(out).filter(([, x]) => x.example_zero); console.log(`由說明書 0% 範例確認沒收的：${zeros.length} 張 ${zeros.map(([id, x]) => id + " " + x.example_zero.keys.join("、")).join("；")}`);
  report(out);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
