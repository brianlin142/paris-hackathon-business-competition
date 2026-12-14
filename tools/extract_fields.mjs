/* tools/extract_fields.mjs — 條款與商品說明書 PDF → data/compare-fields.json（比較表的值；投資型 F76，非投資型 F79）
 *                            與 data/compare-quotes.json（每個值的原文段落與螢光筆位置 hl；逐年、情境小格的在 sub）
 *
 *   node tools/extract_fields.mjs             讀已下載的 PDF，全部重新產生
 *   node tools/extract_fields.mjs P400 P529   只印這幾張的結果，不寫檔（核對用）
 *
 * 輸入：real-data.js 的投資型商品；條款 data/clauses/pdf/（tools/extract_clauses.mjs 下載）、說明書 data/prospectus/pdf/（data/prospectus/prospectus.json）。PDF 不進 git。
 *       非投資型（分紅、利變壽險、利變年金、房貸）：條款 data/clauses/insinfo/（進 git）、觀測站揭露 data/prospectus/prospectus.db（scripts/fetch_insinfo.py，不進 git）；
 *       沒有資料庫時，非投資型沿用上次產生的值，只更新投資型。
 * 原則（比較表規格「資料填寫原則」）：只寫文件上印出來的值；同一條規則在條款與說明書各讀一次，兩份都讀到時要一樣，不一樣就不寫、記在 _meta.conflicts；
 * 讀不到的不寫，比較表顯示「條款未載明」。規則在 tools/fields_fees.mjs、tools/fields_terms.mjs、tools/fields_trad.mjs（非投資型）。輸出格式見 docs/architecture/data.md。 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import vm from "node:vm";
import "../js/data-fixes.js";
import "../js/compare-core.js";
import { pagesOf, penOf, wordsOf } from "./extract_clauses.mjs";
import { marksOn } from "./marks.mjs";
import { pdfPlace, registryFind } from "./registry_pdf.mjs";
import { NONE, NOT_OFFERED, Doc, frontFee, surrenderFee, switchFee, withdrawalFee, accountFee, maintFee, coiTable, illustration } from "./fields_fees.mjs";
import * as T from "./fields_terms.mjs";
import { TRAD, loadRegistry, unmisread, unmisreadWords } from "./fields_trad.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = resolve(ROOT, "data/compare-fields.json"), QUOTES = resolve(ROOT, "data/compare-quotes.json");
const SAME = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** 比較表欄位 key → 規則。值的格式：{ value, display, detail, … }；規則回傳的 v 只用來比對兩份文件 */
export const RULES = {
  code: T.productCode, coverage: T.coverage, currency: T.currencies, pay_term: T.payTerm, issue_age: T.issueAge, min_amount: T.minAmount, coverage_end: T.coverageEnd,
  front_fee: frontFee, account_fee: accountFee, maint_fee: maintFee, coi: coiTable, switch_fee: switchFee,
  surrender_schedule: surrenderFee, withdrawal: withdrawalFee, loan_ratio: T.loanRatio, topup: T.topup,
  death_type: T.deathType, death_floor: T.deathFloor, corridor_mode: T.corridorMode, withdrawal_sa: T.withdrawalSa, sa_rule: T.saRule, lapse_age: T.lapseAge,
  min_guarantee: (d, p) => T.minGuaranteeVA(d, p) || T.minGuaranteeLife(d, p), gmdb_fee: T.gmdbFee, bonus: T.bonus,
  annuity_min_accum: T.annuityMinAccum, annuity_age: T.annuityAge, annuity_guarantee: T.annuityGuarantee, annuity_cap: T.annuityCap, annuity_adjust: T.annuityAdjust,
  annuity_remainder: T.annuityRemainder, annuity_freq: T.annuityFreq, annuity_max_age: T.annuityMaxAge, account_rule: T.accountRule, payout: T.payout, funds: T.funds,
};
/** 規則回傳 absent:true ＝ 全文沒提到這一項（不是文件明寫「無」）。給付類：完整條款裡沒有 → 「未提供」；費用類、限制類，或文件不齊 → 不填（畫面是「條款未載明」） */
const BENEFITS = { min_guarantee: /保證最低身故|最低身故保證|身故保證|保證身故/, bonus: /加值給付|加值回饋(?!金之投入)|忠誠|(?<!加值)回饋金/ };   // 「加值回饋金之投入」是凱基 P606、P607 匯率條款的通用文字
/** 「未提供」要條款、說明書都查過（批註條款印在說明書裡，只有條款不算完整）；說明書提到但規則讀不出來的也不寫。
 *  身故保證費用跟著最低身故保證走：保證是「未提供」，費用就是「無（無此保證）」。回傳 null ＝ 不填。 */
export function absentValue(key, kind, r, docs, fields) {
  const basis = "absent_in_full_clause";
  if (key === "gmdb_fee") { const g = fields.min_guarantee; return g && g.basis === basis ? { value: 0, display: "無（無此保證）", basis } : null; }
  if (!BENEFITS[key] || kind !== "clause" || !docs.prospectus) return null;
  return (r.prospectus && r.prospectus.absent) || !BENEFITS[key].test(docs.prospectus.t) ? { value: 0, display: NOT_OFFERED, basis } : null;
}
/** 兩份文件的結果選一個（一份明寫、一份沒提到時用明寫的那份）：{ x, kind }、{ conflict } 或 null */
export function choose(c, q) {
  if (c && q && c.v != null && q.v != null && !SAME(c.v, q.v)) return { conflict: true };
  const kind = c && (c.v == null || (c.absent && !q?.absent)) && q && q.v != null ? "prospectus" : c ? "clause" : q ? "prospectus" : null;
  return kind && { x: kind === "clause" ? c : q, kind };
}
const KEEP = ["value", "display", "unit", "detail", "rates", "plans", "pay", "cells", "cond", "formula", "basis"];   // basis：「無」「未提供」的依據，explicit 文件明寫、absent_in_full_clause 完整文件裡沒有這一項
/** 一張商品 → { fields, spans（原文位置）, conflicts } */
export function readProduct(p, docs) {
  const fields = {}, spans = {}, conflicts = [];
  const put = (key, kind, x, extra = {}) => {   // x.at：頁首的字（富邦商品代號）不在 doc.t 裡，規則自己給頁碼與原文
    const at = x.at || docs[kind].span(x.a, Math.max(x.b, x.a + 1)), f = {}; for (const k of KEEP) { const v = k in extra ? extra[k] : x[k]; if (v != null && !(Array.isArray(v) && !v.length)) f[k] = v; }
    fields[key] = Object.assign(f, { doc: kind, page: at.page }); spans[key] = { kind, page: at.page, excerpt: at.excerpt, ...(x.at ? {} : { ctx: docs[kind].around(x.a, Math.max(x.b, x.a + 1)) }) };
  };
  // real-data 只寫「FX」的外幣商品：先從文件找幣別，後面的金額才知道是哪一種
  const fx = /^FX$/.test(p.cur) ? ["clause", "prospectus"].map((k) => docs[k] && RULES.currency(docs[k], p)).find(Boolean) : null;
  const q = { ...p, cur: fx ? fx.v.join("／") : p.cur };
  for (const [key, fn] of Object.entries(RULES)) {
    if (key === "currency" && !fx) continue;
    const r = {}; for (const k of ["clause", "prospectus"]) if (docs[k]) r[k] = fn(docs[k], q);
    const w = choose(r.clause, r.prospectus); if (!w) continue;
    if (w.conflict) { conflicts.push({ key, clause: r.clause.display || r.clause.v, clause_page: docs.clause.span(r.clause.a, r.clause.b).page, prospectus: r.prospectus.display || r.prospectus.v, prospectus_page: docs.prospectus.span(r.prospectus.a, r.prospectus.b).page }); continue; }
    const no = w.x.absent ? absentValue(key, w.kind, r, docs, fields) : w.x.display === NONE ? { basis: "explicit" } : {}; if (!no) continue;
    if (key === "gmdb_fee" && w.x.absent) { const g = fields.min_guarantee; fields[key] = { ...no, doc: g.doc, page: g.page }; spans[key] = spans.min_guarantee; continue; }   // 原文段落用最低身故保證那一段
    put(key, w.kind, w.x, no);
  }
  // 部分提領的最低金額放在同一列的細節
  for (const k of ["clause", "prospectus"]) { const m = docs[k] && T.withdrawalMin(docs[k], q); if (m && fields.withdrawal) { fields.withdrawal.detail = [...(fields.withdrawal.detail || []), ...m.detail.map(([a, b]) => [a, `${b}（${k === "clause" ? "條款" : "說明書"} p.${docs[k].span(m.a, m.b).page}）`])]; break; } }
  // 範例情境表：帳戶價值 ÷ 已繳保費、第 1 年損耗（固定用 0% 情境）
  const sur = docs.prospectus && (surrenderFee(docs.prospectus) || (docs.clause && surrenderFee(docs.clause))), ill = sur && illustration(docs.prospectus, { ...q, sur });
  if (ill) {
    const r1 = (x) => Math.round(x * 10) / 10, n = (x) => x.toLocaleString("en-US");
    put("av_ratio", "prospectus", ill, { value: ill.av5, display: `${r1(ill.av5).toFixed(1)}%`, unit: "%", formula: `第 5 年帳戶價值 ${n(ill.z5[0])} ÷ 累計已繳保費 ${n(ill.paid5)} ＝ ${r1(ill.av5).toFixed(1)}%` });
    put("loss_y1", "prospectus", ill, { value: ill.l1, display: `${r1(ill.l1).toFixed(1)}%`, unit: "%", cells: null, formula: `1 − 第 1 年解約金 ${n(ill.z1[1])} ÷ 已繳保費 ${n(ill.paid1)} ＝ ${r1(ill.l1).toFixed(1)}%` });
  }
  return { fields, spans, conflicts };
}
/** 非投資型一張商品 → { fields, spans }。來源三種：條款（page）、觀測站（doc:"registry"、sec 分頁號）、條款全文沒有這一項給付（basis:"absent_in_full_clause"，沒有頁碼） */
export function readTrad(p, doc, reg) {
  const fields = {}, spans = {}, q = { ...p, _layer: globalThis.CompareCore.layerOf(p) };
  for (const [key, fn] of Object.entries(TRAD)) {
    const x = fn(doc, q, reg); if (!x) continue;
    const f = {}; for (const k of KEEP) { const v = x[k]; if (v != null && !(Array.isArray(v) && !v.length)) f[k] = v; }
    if (x.absent) { fields[key] = Object.assign(f, { doc: "clause", basis: "absent_in_full_clause" }); continue; }
    if (x.sec) { fields[key] = Object.assign(f, { doc: "registry", sec: x.sec }); spans[key] = { kind: "registry", sec: x.sec, excerpt: x.excerpt }; continue; }
    const at = x.at || doc.span(x.a, Math.max(x.b, x.a + 1)); fields[key] = Object.assign(f, { doc: "clause", page: at.page }); spans[key] = { kind: "clause", page: at.page, excerpt: at.excerpt, ...(x.at ? {} : { ctx: doc.around(x.a, Math.max(x.b, x.a + 1)) }) };
  }
  return { fields, spans };
}

/** 條款 PDF：官網抓下來的；抓不到的（富邦投資型）用觀測站的那一份（scripts/fetch_insinfo.py --publish-clauses） */
export const clauseFile = (id) => [`data/clauses/pdf/${id}.pdf`, `data/clauses/insinfo/${id}.pdf`].map((f) => resolve(ROOT, f)).find((f) => existsSync(f)) || resolve(ROOT, `data/clauses/pdf/${id}.pdf`);
export function loadProducts() {
  const ctx = { window: {} }; vm.createContext(ctx); vm.runInContext(readFileSync(resolve(ROOT, "real-data.js"), "utf8"), ctx);
  const data = JSON.parse(JSON.stringify(ctx.window.REAL_DATA)); globalThis.DATA_FIXES.apply(data); return data;
}

/** 非投資型全部商品 → { fields, quotes, counts }；沒有觀測站資料庫時沿用上次產生的 */
async function tradAll(data, only) {
  const list = data.products.filter((p) => p.line !== "inv" && (!only.length || only.includes(p.id))), fields = {}, quotes = {}, counts = {}; if (!list.length) return { fields, quotes, counts };
  const reg = await loadRegistry(resolve(ROOT, "data/prospectus/prospectus.db"));
  if (!reg) {
    console.warn("沒有 data/prospectus/prospectus.db：非投資型沿用上次產生的值（要更新先跑 scripts/fetch_insinfo.py）"); if (only.length) return { fields, quotes, counts };
    const F0 = JSON.parse(readFileSync(OUT, "utf8")), Q0 = JSON.parse(readFileSync(QUOTES, "utf8")); for (const p of list) { if (F0[p.id]) fields[p.id] = F0[p.id]; if (Q0[p.id]) quotes[p.id] = Q0[p.id]; }
  } else for (const p of list) {
    const file = resolve(ROOT, `data/clauses/insinfo/${p.id}.pdf`); if (!existsSync(file) || !reg[p.id]) continue;
    const pages = pagesOf(file, "raw").map((t) => unmisread(p.id, t)), r = readTrad(p, new Doc(pages, "clause"), reg[p.id]); fields[p.id] = r.fields;
    const cost = resolve(ROOT, `data/clauses/insinfo/${p.id}-cost.pdf`), files = { clause: { file, pages }, cost: existsSync(cost) ? { file: cost, pages: pagesOf(cost, "raw"), alt: ["plain", "layout"].map((m) => pagesOf(cost, m)) } : null };   // 成本分析附件（F89）
    if (only.length) { console.log(`\n${p.id} ${p.name}`); for (const [k, f] of Object.entries(r.fields)) console.log(`  ${k.padEnd(19)} ${f.display || JSON.stringify(f.rates)}  〔${f.basis ? "條款全文沒有" : f.doc === "clause" ? `條款 p${f.page}` : `觀測站 ${f.sec}`}〕`); continue; }
    const memo = {}, words = (f, a, b, raw) => (memo[[f, a, b, raw]] = memo[[f, a, b, raw]] || unmisreadWords(p.id, wordsOf(f, a, b, raw))), q = {};
    for (const [k, s] of Object.entries(r.spans)) {
      const ex = cut(s.excerpt), x = s.kind === "registry" && pdfPlace(p.id, k, r.fields[k], files, reg[p.id], marksOn, words);
      if (x) { const f = r.fields[k]; delete f.sec; Object.assign(f, { doc: x.doc, page: x.page }); q[k] = { ...x, excerpt: cut(x.excerpt) }; continue; }   // PDF 上印著同一個值：出處改成那一頁（F89）
      if (s.kind === "registry") { const find = registryFind(k, s.sec, r.fields[k], reg[p.id].html[s.sec]); if (find) r.fields[k].find = find; q[k] = { doc: "registry", sec: s.sec, excerpt: ex }; continue; }   // 只印在觀測站網頁上：連到那個分頁、標亮那幾個字
      q[k] = { doc: "clause", page: s.page, excerpt: ex, ...penOf(file, pages.length, k, r.fields[k], s, words) };
    }
    quotes[p.id] = q;
  }
  for (const f of Object.values(fields)) for (const k of Object.keys(f)) counts[k] = (counts[k] || 0) + 1;
  return { fields, quotes, counts };
}

async function main() {
  const only = process.argv.slice(2).filter((x) => /^P\d+$/.test(x)), data = loadProducts(), pros = JSON.parse(readFileSync(resolve(ROOT, "data/prospectus/prospectus.json"), "utf8"));
  const list = data.products.filter((p) => p.line === "inv" && (!only.length || only.includes(p.id))), out = {}, quotes = {}, conflicts = {}, count = {}; let docsN = [0, 0];
  for (const p of list) {
    const files = { clause: clauseFile(p.id), prospectus: pros[p.id] && pros[p.id].status === "ok" && pros[p.id].file ? resolve(ROOT, pros[p.id].file) : null }, docs = {}, pages = {};
    for (const k of ["clause", "prospectus"]) if (files[k] && existsSync(files[k])) { pages[k] = pagesOf(files[k], "raw"); if (pages[k].join("").replace(/\s/g, "").length > 500) docs[k] = new Doc(pages[k], k); }
    if (!docs.clause && !docs.prospectus) continue;
    docsN = [docsN[0] + !!docs.clause, docsN[1] + !!docs.prospectus];
    const r = readProduct(p, docs); out[p.id] = r.fields; if (r.conflicts.length) conflicts[p.id] = r.conflicts;
    for (const k of Object.keys(r.fields)) count[k] = (count[k] || 0) + 1;
    if (only.length) { console.log(`\n${p.id} ${p.name}`); for (const [k, f] of Object.entries(r.fields)) console.log(`  ${k.padEnd(19)} ${f.display || JSON.stringify(f.rates || f.plans || f.pay)}  〔${f.doc === "clause" ? "條款" : "說明書"} p${f.page}〕`); for (const c of r.conflicts) console.log("  矛盾", JSON.stringify(c)); continue; }
    const memo = {}, q = {};
    for (const [k, s] of Object.entries(r.spans)) {
      const file = files[s.kind], words = (f, a, b, raw) => (memo[[f, a, b, raw]] = memo[[f, a, b, raw]] || wordsOf(f, a, b, raw)), ex = cut(s.excerpt);
      q[k] = { doc: s.kind, page: s.page, excerpt: ex, ...penOf(file, pages[s.kind].length, k, r.fields[k], s, words) };   // 「未提供」又沒有哪幾個字可以指的沒有 hl，畫面不放連結
    }
    quotes[p.id] = q;
  }
  const trad = await tradAll(data, only); if (only.length) return;
  const meta = { generated_by: "tools/extract_fields.mjs", products: Object.keys(out).length, clause_docs: docsN[0], prospectus_docs: docsN[1], counts: count, trad_products: Object.keys(trad.fields).length, trad_counts: trad.counts, conflicts };
  const dump = (o) => "{\n" + Object.entries(o).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(",\n") + "\n}\n";
  writeFileSync(OUT, dump({ _meta: meta, ...out, ...trad.fields })); writeFileSync(QUOTES, dump({ _meta: { generated_by: "tools/extract_fields.mjs" }, ...quotes, ...trad.quotes }));
  console.log(`寫好 ${Object.keys(out).length} 張（條款 ${docsN[0]}、說明書 ${docsN[1]}）、非投資型 ${Object.keys(trad.fields).length} 張；矛盾 ${Object.values(conflicts).flat().length} 格`); console.log(count);
}
/** 原文段落最多 700 字，整列取 */
const cut = (s) => { let o = ""; for (const l of s.split("\n")) { if (o && o.length + l.length > 700) break; o += (o ? "\n" : "") + l.slice(0, 700); } return o; };
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
