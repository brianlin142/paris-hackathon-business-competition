/* tools/extract_fields.mjs — 條款與商品說明書 PDF → data/compare-fields.json（比較表的值；投資型 F76，非投資型 F79）
 *                            與 data/compare-quotes.json（每個值的原文段落與螢光筆位置 hl；逐年、情境小格的在 sub）
 *
 *   node tools/extract_fields.mjs             讀已下載的 PDF，全部重新產生
 *   node tools/extract_fields.mjs P400 P529   只印這幾張的結果，不寫檔（核對用）
 *   node tools/extract_fields.mjs P640 --write  只重新產生這幾張、寫回檔案，其他商品與 _meta 照舊
 *
 * 輸入：real-data.js 的投資型商品；條款 data/clauses/pdf/（tools/extract_clauses.mjs 下載）、說明書 data/prospectus/pdf/（data/prospectus/prospectus.json）。PDF 不進 git。
 *       非投資型（分紅、利變壽險、利變年金、房貸）：條款 data/clauses/insinfo/（進 git）、觀測站揭露 data/prospectus/prospectus.db（scripts/fetch_insinfo.py，不進 git）；
 *       沒有資料庫時，非投資型沿用上次產生的值，只更新投資型。
 *       商品 DM 與官網補的值：data/web-facts.json（tools/web_facts.mjs 合併，doc:"web"；F93）。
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
import { TWINS, noAccount, webFields } from "./web_facts.mjs";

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
  nonmed_limit: T.nonmedLimit, discount: T.premiumTier,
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
const KEEP = ["value", "display", "unit", "detail", "rates", "plans", "pay", "cells", "cond", "formula", "basis", "ages", "row"];   // row：保障槓桿看的那一列 { y, nth }，畫線用（F183）   // basis：「無」「未提供」的依據，explicit 文件明寫、absent_in_full_clause 完整文件裡沒有這一項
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
    // 保障槓桿：身故給付 ÷ 累計已繳保費（0% 情境），看繳費期滿那一年（F183；原本用第 1 年，分期繳的分母只有一年的保費，會高估）。
    // 第 1 年印的身故給付要和範例文字寫的基本保額對得上（甲型＝基本保額；保額加帳戶價值的＝兩者相加；門檻法則撐高的 ≥ 基本保額）
    const base = ill.said && (ill.said.sa || ill.said.pct * ill.paid1 / 100), d = ill.death1, L = ill.lev;
    if (!/年金/.test(p.sub) && d && ill.paid1 && (!base || d >= base - 1) && L && L.death / L.paid < 400) {
      const x = r1(L.death / L.paid), how = L.y === 1 ? `範例第 1 年身故給付 ${n(L.death)} ÷ 已繳保費 ${n(L.paid)}` : L.open ? `範例每年持續繳費，看第 ${L.y} 年：身故給付 ${n(L.death)} ÷ 累計已繳保費 ${n(L.paid)}` : `繳費期滿（第 ${L.y} 年）身故給付 ${n(L.death)} ÷ 累計已繳保費 ${n(L.paid)}`;
      put("leverage", "prospectus", { ...ill, b: Math.max(ill.b, L.b) }, { value: x, display: `${n(x)} 倍`, unit: "倍", cells: null, detail: [...(base ? [["範例基本保額", n(Math.round(base))]] : []), ...(L.y > 1 ? [["看哪一年", L.open ? `第 ${L.y} 年（範例每年持續繳費）` : `第 ${L.y} 年（繳費期滿）`]] : [])], formula: `${how} ＝ ${n(x)} 倍（0% 情境）`, row: L.nth != null ? { y: L.y, nth: L.nth } : null });
    }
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
const WRITE = process.argv.includes("--write");   // 給編號時：寫回這幾張（不給只印）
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
    const file = resolve(ROOT, `data/clauses/insinfo/${p.id}.pdf`); if (!reg[p.id]) continue;
    if (!existsSync(file)) {   // 觀測站的條款附件抓不到（P688、P707）：只用觀測站網頁上的揭露
      const r = readTrad(p, null, reg[p.id]), q = {}; fields[p.id] = r.fields; quotes[p.id] = q;
      for (const [k, s] of Object.entries(r.spans)) { const find = registryFind(k, s.sec, r.fields[k], reg[p.id].html[s.sec]); if (find) r.fields[k].find = find; q[k] = { doc: "registry", sec: s.sec, excerpt: cut(s.excerpt) }; }
      continue;
    }
    const pages = pagesOf(file, "raw").map((t) => unmisread(p.id, t)), r = readTrad(p, new Doc(pages, "clause"), reg[p.id]); fields[p.id] = r.fields;
    const cost = resolve(ROOT, `data/clauses/insinfo/${p.id}-cost.pdf`), files = { clause: { file, pages }, cost: existsSync(cost) ? { file: cost, pages: pagesOf(cost, "raw"), alt: ["plain", "layout"].map((m) => pagesOf(cost, m)) } : null };   // 成本分析附件（F89）
    if (only.length) { console.log(`\n${p.id} ${p.name}`); for (const [k, f] of Object.entries(r.fields)) console.log(`  ${k.padEnd(19)} ${f.display || JSON.stringify(f.rates)}  〔${f.basis ? "條款全文沒有" : f.doc === "clause" ? `條款 p${f.page}` : `觀測站 ${f.sec}`}〕`); if (!WRITE) continue; }
    const memo = {}, words = (f, a, b, raw) => (memo[[f, a, b, raw]] = memo[[f, a, b, raw]] || unmisreadWords(p.id, wordsOf(f, a, b, raw))), q = {};
    for (const [k, s] of Object.entries(r.spans)) {
      const ex = cut(s.excerpt), x = s.kind === "registry" && pdfPlace(p.id, k, r.fields[k], files, reg[p.id], marksOn, words);
      if (x) { const f = r.fields[k]; delete f.sec; Object.assign(f, { doc: x.doc, page: x.page }); q[k] = { ...x, excerpt: cut(x.excerpt) }; continue; }   // PDF 上印著同一個值：出處改成那一頁（F89）
      if (s.kind === "registry") { const find = registryFind(k, s.sec, r.fields[k], reg[p.id].html[s.sec]); if (find) r.fields[k].find = find; q[k] = { doc: "registry", sec: s.sec, excerpt: ex }; continue; }   // 只印在觀測站網頁上：連到那個分頁、標亮那幾個字
      q[k] = { doc: "clause", page: s.page, excerpt: ex, ...penOf(file, pages.length, k, r.fields[k], s, words) };
    }
    quotes[p.id] = q;
  }
  for (const [id, twin] of Object.entries(TWINS)) if (fields[id] && fields[twin]) { const { code } = fields[id]; fields[id] = { ...structuredClone(fields[twin]), ...(code ? { code } : {}) }; const qc = (quotes[id] || {}).code; quotes[id] = { ...structuredClone(quotes[twin]), ...(qc ? { code: qc } : {}) }; }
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
    if (only.length) { console.log(`\n${p.id} ${p.name}`); for (const [k, f] of Object.entries(r.fields)) console.log(`  ${k.padEnd(19)} ${f.display || JSON.stringify(f.rates || f.plans || f.pay)}  〔${f.doc === "clause" ? "條款" : "說明書"} p${f.page}〕`); for (const c of r.conflicts) console.log("  矛盾", JSON.stringify(c)); if (!WRITE) continue; }
    const memo = {}, q = {};
    for (const [k, s] of Object.entries(r.spans)) {
      const file = files[s.kind], words = (f, a, b, raw) => (memo[[f, a, b, raw]] = memo[[f, a, b, raw]] || wordsOf(f, a, b, raw)), ex = cut(s.excerpt);
      q[k] = { doc: s.kind, page: s.page, excerpt: ex, ...penOf(file, pages[s.kind].length, k, r.fields[k], s, words) };   // 「未提供」又沒有哪幾個字可以指的沒有 hl，畫面不放連結
    }
    quotes[p.id] = q;
  }
  const trad = await tradAll(data, only), W = JSON.parse(readFileSync(resolve(ROOT, "data/web-facts.json"), "utf8")); let webN = 0;
  for (const p of data.products) {   // 條款、說明書、觀測站沒寫的，用商品 DM 與官網補（F93）；沒有原文段落，所以不寫 quotes
    if (only.length && !only.includes(p.id)) continue; const all = p.line === "inv" ? out : trad.fields, f = (all[p.id] = all[p.id] || {});
    for (const k of Object.keys(f)) if (f[k].doc === "web" || f[k].basis === "absent_in_full_clause" && k === "declared_rate") delete f[k];   // 沿用上次產生的檔案時，先拿掉上次補的
    const w = { ...noAccount(p, W, f), ...webFields(p, W, f, globalThis.CompareCore.layerOf(p)) }; Object.assign(f, w); webN += Object.values(w).filter((x) => x.doc === "web").length;
    for (const k of Object.keys(w)) { const q = p.line === "inv" ? quotes : trad.quotes; if (q[p.id]) delete q[p.id][k]; }
    if (only.length) for (const [k, x] of Object.entries(w)) console.log(`  ${p.id} ${k.padEnd(19)} ${x.display}  〔${x.title || "條款與說明書都沒有"}${x.page ? ` p${x.page}` : ""}〕`);
  }
  const dump = (o) => "{\n" + Object.entries(o).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(",\n") + "\n}\n";
  if (only.length && WRITE) {   // 給編號＋--write：只把這幾張寫回檔案，其他商品與 _meta 照舊（2026-12-20，全部重跑會跟現有檔案不一致時用）
    const F0 = JSON.parse(readFileSync(OUT, "utf8")), Q0 = JSON.parse(readFileSync(QUOTES, "utf8")), done = [];
    for (const id of only) { const f = out[id] || trad.fields[id]; if (!f) continue; F0[id] = f; const q = quotes[id] || trad.quotes[id]; if (q) Q0[id] = q; else delete Q0[id]; done.push(id); }
    writeFileSync(OUT, dump(F0)); writeFileSync(QUOTES, dump(Q0)); console.log(`只更新 ${done.join("、") || "（沒有）"}`); return;
  }
  if (only.length) return;
  const meta = { generated_by: "tools/extract_fields.mjs", products: Object.keys(out).length, clause_docs: docsN[0], prospectus_docs: docsN[1], counts: count, trad_products: Object.keys(trad.fields).length, trad_counts: trad.counts, web_values: webN, conflicts };
  // 已停售移出清單的商品（F157，data.retired）：保留上次產生的值，舊的比較連結與測試還用得到
  const F0 = existsSync(OUT) ? JSON.parse(readFileSync(OUT, "utf8")) : {}, Q0 = existsSync(QUOTES) ? JSON.parse(readFileSync(QUOTES, "utf8")) : {};
  for (const p of data.retired || []) if (F0[p.id] && !out[p.id] && !trad.fields[p.id]) { (p.line === "inv" ? out : trad.fields)[p.id] = F0[p.id]; if (Q0[p.id]) (p.line === "inv" ? quotes : trad.quotes)[p.id] = Q0[p.id]; }
  writeFileSync(OUT, dump({ _meta: meta, ...out, ...trad.fields })); writeFileSync(QUOTES, dump({ _meta: { generated_by: "tools/extract_fields.mjs" }, ...quotes, ...trad.quotes }));
  console.log(`寫好 ${Object.keys(out).length} 張（條款 ${docsN[0]}、說明書 ${docsN[1]}）、非投資型 ${Object.keys(trad.fields).length} 張；DM 與官網補的 ${webN} 格；矛盾 ${Object.values(conflicts).flat().length} 格`); console.log(count);
}
/** 原文段落最多 700 字，整列取 */
const cut = (s) => { let o = ""; for (const l of s.split("\n")) { if (o && o.length + l.length > 700) break; o += (o ? "\n" : "") + l.slice(0, 700); } return o; };
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
