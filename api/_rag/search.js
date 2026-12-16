/* api/_rag/search.js — 全部條款、說明書、觀測站文件的檢索（F82）。資料在 data/rag/（tools/build_rag.mjs 產生），線上與本機都有，不連外部服務。
 *   search(q, opts)：一句話（口語、簡體、英文都可以）→ 最相關的段落，帶商品編號、文件、頁碼、章節。
 *   read(id, opts)：一份文件的目錄，或某一章節、某幾頁的全文。
 * 排名：關鍵字 BM25（中文兩字一組）＋保險用語對照（lexicon.js）取前 CAND 段 → 再看整個詞有沒有連在一起、標題對不對、問題的每一部分有沒有都講到。
 * 同樣的段落只回一次，並列出哪些商品都這樣寫。 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { brotliDecompressSync } from "node:zlib";
import { site } from "../_agent/data.js";
import { COMPANIES, CONCEPTS, LIMITS, STOP } from "./lexicon.js";
import { norm, squash, toTrad, tokens } from "./text.js";

const DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "data/rag");
export const DEFAULT_K = 6, MAX_K = 20, MAX_IDS = 15, CAND = 400, MAX_CHARS = 700;   // 工程預設
const K1 = 1.2, B = 0.6, W_HEAD = 2.2;                                  // BM25：標題裡的詞比內文重
export const TYPES = { clause: "保單條款", prospectus: "商品說明書", filing: "觀測站文件" };

let _ix = null;
const load = (f) => brotliDecompressSync(readFileSync(resolve(DIR, f)));
/** 第一次用到時載入（約 0.2 秒），之後留在記憶體。 */
export function index() {
  if (_ix) return _ix;
  const meta = JSON.parse(load("docs.json.br").toString("utf8")), raw = load("index.br"), u32 = (o) => raw.readUInt32LE(o);
  const nTerms = u32(0), nChunks = u32(4), nPost = u32(8), part = []; let o = 12;
  while (o < raw.length) { const n = u32(o); part.push([o + 4, n]); o += 4 + n; }
  const ints = ([at, n], count) => { const out = new Uint32Array(count); let i = at; const end = at + n; for (let k = 0; i < end; k++) { let v = 0, s = 0, b; do { b = raw[i++]; v |= (b & 127) << s; s += 7; } while (b & 128); out[k] = v >>> 0; } return out; };
  const list = raw.toString("utf8", part[0][0], part[0][0] + part[0][1]).split("\n"), df = ints(part[1], nTerms), start = new Uint32Array(nTerms + 1), terms = new Map();
  for (let i = 0; i < nTerms; i++) { terms.set(list[i], i); start[i + 1] = start[i] + df[i]; }
  const lens = new Uint16Array(nChunks); for (let i = 0; i < nChunks; i++) lens[i] = raw.readUInt16LE(part[2][0] + i * 2);
  const post = ints(part[4], nPost), texts = load("text.br").toString("utf8").split("\u0000");
  let avg = 0; for (const n of lens) avg += n; avg /= nChunks;
  // 段落出現在哪些文件、第幾頁
  const seq = ints(part[3], part[3][1]), docs = meta.docs.map((d, i) => ({ ...d, i, chunks: [] })), occ = Array.from({ length: nChunks }, () => []); let s = 0;
  for (const d of docs) { const n = seq[s++]; let c = 0, p = 0; for (let k = 0; k < n; k++) { const z = seq[s++]; c += z & 1 ? -((z + 1) >> 1) : z >> 1; p += seq[s++]; const brk = seq[s++]; d.chunks.push(c); occ[c].push({ d, page: p, brk, at: k }); } }
  const byProduct = new Map(); for (const d of docs) for (const id of d.ids) byProduct.set(id, [...(byProduct.get(id) || []), d]);
  _ix = { meta, terms, start, post, lens, avg, texts, heads: meta.heads, docs, occ, byProduct, n: nChunks };
  return _ix;
}
export const available = () => { try { index(); return true; } catch { return false; } };
const cache = new Map();
/** 第 i 段 → { head, text, sh, sq }（sh、sq 是拿掉空白的標題與內文，比對用）。 */
export function chunk(i) {
  let c = cache.get(i); if (c) return c;
  const t = index().texts[i], at = t.indexOf("\u0001"), head = index().heads[+t.slice(0, at)], text = t.slice(at + 1);
  c = { head, text, sh: squash(head).toLowerCase(), sq: squash(text).toLowerCase() };
  if (cache.size > 20000) cache.clear(); cache.set(i, c); return c;
}

// ---------- 看懂問題 ----------
// 商品名稱＝公司＋專名（寶富利）＋險種（外幣變額年金保險(乙型)）。專名：拿掉開頭的公司與幣別，切到第一個險種用語為止；
// 不能整個名稱一起刪險種用語，「寶富利變額」會被看成有「利變」。簡轉繁會把「金采」變成「金採」，所以名稱也要轉。
const CO_HEAD = /^(?:法商法國巴黎人壽|[一-鿿]{2,5}人壽)/, CUR_HEAD = /^(?:外幣計價|新臺幣計價|美元|外幣)+/;
const KIND = /外幣|美元|澳幣|人民幣|新臺幣|台幣|變額|萬能|利率變動|不?分紅|年金|終身|壽險|保險|增額|定期|養老|還本|[一二三四五六七八九十]年期?|意外|傷害|房貸|遞減|平準|[(（－–-]/;
// 專名後面跟著的險種用語：從要查的內容裡拿掉。「年金最晚幾歲」「分紅怎麼算」的年金、分紅是問題，不拿掉
const TAIL = "(?:外幣計價|外幣|美元|新臺幣|台幣|變額年金|變額萬能|變額|萬能壽險|壽險|年金保險|利率變動型|不?分紅(?=終身|養老|還本|保險|壽險)|終身|養老|還本|定期給付型|定期|保險|附約|[(（][^)）]*[)）]|[－–-])*";
const FX = /外幣|美元|美金|澳幣|人民幣/, TW = /[台臺]幣/;
export const SPLIT = /[、,，;；。:：?？!！/\n]|和|與|跟|以及|還有|vs/i;   // 一串商品名稱、一串要查的事，從這裡切開
let _names = null;
const names = () => (_names = _names || site().products.map((p) => { const full = squash(toTrad(norm(p.name))).toLowerCase(), bare = full.replace(CO_HEAD, "").replace(CUR_HEAD, ""), at = bare.search(KIND); return { id: p.id, co: p.co, line: p.line, full, bare, core: at < 0 ? bare : bare.slice(0, at) }; }));
const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export const resetNames = () => { _names = null; };
const nameOf = (id) => { const p = site().products.find((x) => x.id === id); return p ? { id, company: (COMPANIES.find(([c]) => c === p.co) || [p.co])[0], name: p.short || p.name } : { id }; };

/** 一句話 → { q, rest, ids, unknown, companies, phrases, concepts }：認出商品名稱／編號（unknown 是沒有這張的編號）、公司，其他是要找的內容。 */
export function parse(q) {
  const text = toTrad(norm(q)), flat = squash(text).toLowerCase(), all = names(), known = new Set(all.map((p) => p.id));
  const codes = [...new Set([...text.matchAll(/(?<![A-Za-z0-9])P\d{2,6}(?!\d)/gi)].map((m) => m[0].toUpperCase()))], unknown = codes.filter((id) => !known.has(id));
  let ids = codes.filter((id) => known.has(id)), rest = text.replace(/(?<![A-Za-z0-9])P\d{2,6}(?!\d)/gi, " ");
  const companies = COMPANIES.filter(([, re]) => re.test(text)).map(([c]) => c);
  const hit = all.filter((p) => p.core.length >= 3 && flat.includes(p.core)), taken = [], spots = [];   // spots：專名在句子裡的位置，長的先認（「好利滿滿」裡的「好利」不算）
  for (const c of [...new Set(hit.map((p) => p.core))].sort((x, y) => y.length - x.length)) for (let i = flat.indexOf(c); i >= 0; i = flat.indexOf(c, i + c.length)) if (!taken.some(([a, b]) => i < b && i + c.length > a)) { taken.push([i, i + c.length]); spots.push([i, c]); }
  spots.sort((x, y) => x[0] - y[0]); const many = new Set(spots.map(([, c]) => c)).size + ids.length > 1;
  for (const [k, [i, c]] of spots.entries()) {   // 同一個專名有好幾張（外幣／台幣、年金／壽險、甲乙型）：照問題裡的字縮小，沒講就全部留著
    let left = hit.filter((p) => p.core === c); const mine = companies.length ? left.filter((p) => companies.includes(p.co)) : left;
    if (mine.length) left = mine; else if (!many) continue;   // 講了公司卻對不上：只有一個名稱時當作不是在講這張
    const keep = (f) => { const a = left.filter(f); if (a.length) left = a; };
    // 寫了好幾個名稱時，只看這個名稱前後的字，不看別張的「外幣」「年金」
    const tail = flat.slice(i, spots[k + 1] ? spots[k + 1][0] : undefined), own = c + tail.slice(c.length).split(SPLIT)[0], around = spots.length > 1 ? flat.slice(k ? spots[k - 1][0] + spots[k - 1][1].length : 0, i).split(SPLIT).at(-1) + " " + own.slice(c.length) : flat.split(c).join(" ");
    if (FX.test(around)) keep((p) => FX.test(p.full)); else if (TW.test(around) || /^(?:變額|萬能)/.test(own.slice(c.length))) keep((p) => !FX.test(p.full));
    const whole = Math.max(0, ...left.filter((p) => own.startsWith(p.bare)).map((p) => p.bare.length)); if (whole > c.length) keep((p) => p.bare.length === whole && own.startsWith(p.bare));   // 寫了全名
    for (const w of ["年金", "萬能", "壽險", "甲型", "乙型"]) if (around.includes(w)) keep((p) => p.full.includes(w));
    ids.push(...left.map((p) => p.id).filter((id) => !ids.includes(id)));
    rest = squash(rest).replace(new RegExp(esc(c) + TAIL, "gi"), " ");
  }
  for (const [c, re] of COMPANIES) if (companies.includes(c)) rest = rest.replace(new RegExp(re.source, "gi"), " ");
  const concepts = CONCEPTS.filter(([re]) => re.test(rest)).map(([, t]) => t.map((x) => squash(x).toLowerCase()));
  const phrases = [...new Set(rest.replace(STOP, " ").split(/[^一-鿿A-Za-z0-9.%]+/).map((x) => squash(x).toLowerCase()).filter((x) => x.length >= 2))];
  return { q: text, rest, ids, unknown, companies, phrases, concepts };
}

// ---------- 排名 ----------
/** 允許的文件 → 段落遮罩；沒有限制回 null。 */
function scopeOf(ix, { ids, companies, line, doc }) {
  if (!ids && !(companies && companies.length) && !line && !doc) return null;
  let ok = ids ? new Set(ids) : null;
  if ((companies && companies.length) || line) { const f = names().filter((p) => (!companies || !companies.length || companies.includes(p.co)) && (!line || p.line === line) && (!ok || ok.has(p.id))); ok = new Set(f.map((p) => p.id)); }
  const mask = new Uint8Array(ix.n), types = doc ? [].concat(doc) : null;
  for (const d of ix.docs) if ((!types || types.includes(d.type)) && (!ok || d.ids.some((id) => ok.has(id)))) for (const c of d.chunks) mask[c] = 1;
  return { mask, ids: ok, types };
}

function bm25(ix, weights, mask) {
  const score = new Float32Array(ix.n), touched = [];
  for (const [t, w] of weights) {
    const ti = ix.terms.get(t); if (ti == null) continue;
    const a = ix.start[ti], b = ix.start[ti + 1], idf = Math.log(1 + (ix.n - (b - a) + 0.5) / (b - a + 0.5)) * w;
    let c = 0;
    for (let k = a; k < b; k++) { const v = ix.post[k]; c += v >>> 6; if (mask && !mask[c]) continue;
      const tf = (v & 15) + W_HEAD * ((v >> 4) & 3); if (!score[c]) touched.push(c);
      score[c] += idf * tf * (K1 + 1) / (tf + K1 * (1 - B + B * ix.lens[c] / ix.avg)); }
  }
  return touched.map((c) => [c, score[c]]).sort((x, y) => y[1] - x[1] || x[0] - y[0]).slice(0, CAND);
}
const count = (s, w) => { let n = 0; for (let i = s.indexOf(w); i >= 0 && n < 4; i = s.indexOf(w, i + w.length)) n++; return n; };
// 問「多少、幾次、上限」時，關鍵詞後面緊跟著數字的段落（費用表、寫死的上限）比只講定義、流程的更可能是答案
const ASK_NUM = /多少|幾|率|費用|成本|上限|下限|最高|最低|最短|最長|最多|最少|最快|範圍|限制|門檻|金額|何時|什麼時候|多久|多老|歲|要錢|手續費|%|趴|成數/;
const NUM = /\d|百分之|[二三四五六七八九十百千萬]+(?:次|年|歲|日|元|個月|成|分之|%)/;
function numNear(sq, words) { let best = 0; for (const w of words) for (let i = sq.indexOf(w), n = 0; i >= 0 && n < 6; i = sq.indexOf(w, i + w.length), n++) { const at = sq.slice(i + w.length, i + w.length + 70).search(NUM); if (at >= 0) best = Math.max(best, at < 30 ? 1 : 0.6); } return best; }
/** 「最短幾年」→ 關鍵詞後面有沒有「不得低於」這種寫法。 */
function limitNear(sq, words, lim) { for (const w of words) for (let i = sq.indexOf(w), n = 0; i >= 0 && n < 6; i = sq.indexOf(w, i + w.length), n++) { const s = sq.slice(i + w.length, i + w.length + 60); if (lim.some((x) => s.includes(x))) return 1; } return 0; }
const FUND = /投信|基金|etf|經理人|彭博/gi;

export function rank(p, scope) {
  const ix = index(), w = new Map(), add = (t, x) => w.set(t, Math.max(w.get(t) || 0, x));
  for (const t of tokens(p.phrases.join(" "))) add(t, 1);
  for (const c of p.concepts) c.forEach((x, i) => tokens(x).forEach((t) => add(t, i === 0 ? 0.8 : i < 3 ? 0.5 : 0.3)));
  if (!w.size) for (const t of tokens(p.rest)) add(t, 1);
  const cand = bm25(ix, w, scope && scope.mask); if (!cand.length) return [];
  const top = cand[0][1], wantFund = /基金|標的|經理|投信|etf/i.test(p.rest), ask = ASK_NUM.test(p.rest), lim = LIMITS.filter(([re]) => re.test(p.rest)).flatMap(([, t]) => t);
  return cand.map(([i, s]) => {
    const c = chunk(i); let x = s / top, got = 0;
    for (const f of p.phrases) { const h = c.sh.includes(f), n = count(c.sq, f); if (h || n) got++; x += (h ? 0.35 : 0) + (n ? 0.2 + 0.04 * n : 0) * Math.min(1.5, f.length / 4); }
    for (const t of p.concepts) { let best = 0, any = 0; t.forEach((y, k) => { const d = 1 - k * 0.12; if (c.sh.includes(y)) best = Math.max(best, 0.5 * d); const n = count(c.sq, y); if (n) any = Math.max(any, (0.22 + 0.05 * n) * d); }); if (best || any) got++; x += best + any; }
    const need = p.phrases.length + p.concepts.length; if (need > 1) x += 0.5 * got / need;
    if (ask) { x += 0.6 * numNear(c.sq, [...p.phrases, ...p.concepts.flatMap((t) => t.slice(0, 2))]); if (/費用表|費用一覽|費用揭露|收取之相關費用|成本表/.test(c.sh)) x += 0.15; }
    if (lim.length) x += 0.45 * limitNear(c.sq, p.concepts.flatMap((t) => t.slice(0, 2)), lim);
    if (!wantFund && (c.sq.match(FUND) || []).length > 6) x *= 0.6;       // 投資標的清單：沒問標的時排後面
    return [i, x];
  }).sort((a, b) => b[1] - a[1] || a[0] - b[0]);
}

// ---------- 組結果 ----------
/** 段落太長時，留下最像答案的那一截（在句子或列的開頭切）：不同的關鍵詞越多越好；問數字時，數字要跟關鍵詞一起在這一截裡。 */
function clip(c, p, max) {
  if (c.text.length <= max) return { text: c.text, at: 0 };
  const parts = c.text.split(/(?<=\n)|(?<=[。;；])(?!\n)/), sq = parts.map((l) => squash(l).toLowerCase()), keys = [...new Set([...p.phrases, ...p.concepts.flat()])].filter((k) => c.sq.includes(k));
  const main = [...new Set([...p.phrases, ...p.concepts.flatMap((t) => t.slice(0, 4))])].filter((k) => k.length > 1 && c.sq.includes(k)), ask = ASK_NUM.test(p.rest), val = sq.map((s) => keys.reduce((n, k) => n + (s.includes(k) ? 1 : 0), 0));
  let best = [0, 0], bs = -1;
  for (let a = 0; a < parts.length; a++) {
    let n = 0, v = 0, b = a; while (b < parts.length && n + parts[b].length <= max) { n += parts[b].length; v += val[b++]; }
    if (b > a) { const w = sq.slice(a, b).join(""), x = 0.1 * v + keys.reduce((m, k) => m + (w.includes(k) ? Math.min(1.5, k.length / 4) : 0), 0) + (ask ? 2.5 * numNear(w, main) : 0); if (x > bs + 1e-9) { bs = x; best = [a, b]; } }
    if (b >= parts.length) break;
  }
  if (best[1] === best[0]) return { text: c.text.slice(0, max), at: 0 };
  return { text: parts.slice(...best).join("").replace(/\n$/, ""), at: sq.slice(0, best[0]).join("").length };
}
const pageOf = (o, at) => (o.brk && at >= o.brk ? o.page + 1 : o.page);
/** 在段落裡最先出現的關鍵詞在哪（跨頁時用來決定頁碼）。 */
const firstAt = (c, p, from) => { for (const k of [...p.phrases, ...p.concepts.flat()]) { const i = c.sq.indexOf(k, from); if (i >= 0) return i; } return from; };

function row(i, s, p, scope, max) {
  const ix = index(), c = chunk(i), o = ix.occ[i].filter((x) => !scope || ((!scope.types || scope.types.includes(x.d.type)) && (!scope.ids || x.d.ids.some((id) => scope.ids.has(id)))));
  const order = { clause: 0, filing: 1, prospectus: 2 }; o.sort((a, b) => order[a.d.type] - order[b.d.type] || a.d.i - b.d.i);
  const at = [], seen = new Set(); for (const x of o) for (const id of x.d.ids) if ((!scope || !scope.ids || scope.ids.has(id)) && !seen.has(id)) { seen.add(id); at.push({ id, o: x }); }
  if (!at.length) at.push({ id: null, o: o[0] });
  const t = clip(c, p, max), f = at[0], d = f.o.d;
  return { ref: f.id, ...(f.id ? nameOf(f.id) : {}), doc: d.type, doc_title: d.title, page: pageOf(f.o, firstAt(c, p, t.at)), section: c.head || null, text: t.text, score: Math.round(s * 1000) / 1000, chunk: i,
    ...(at.length > 1 ? { same_count: at.length - 1, same: at.slice(1, 9).map((x) => ({ id: x.id, doc: x.o.d.type, page: pageOf(x.o, firstAt(c, p, t.at)) })) } : {}) };
}

const gram = (s) => { const g = new Set(); for (let i = 0; i + 4 <= s.length; i += 2) g.add(s.slice(i, i + 4)); return g; };
/** 兩段幾乎一樣（只差幾個字、金額）：同一張商品不重複給。 */
const near = (a, b) => { if (!a.size || !b.size) return false; let n = 0; for (const x of a) if (b.has(x)) n++; return n / Math.min(a.size, b.size) > 0.85; };

/** 檢索。opts：{ k, ids（只查這幾張）, companies, line, doc（clause｜prospectus｜filing，可以是陣列）, per（每張商品幾段；給 ids 或問題裡有商品名稱時，每張都會有）, chars }
 *  → { ok, ms, scope:{ ids, companies }, results:[{ ref, name, doc, page, section, text, score, same… }] } */
export function search(q, { k = DEFAULT_K, ids, companies, line, doc, per, chars = MAX_CHARS } = {}) {
  const t0 = performance.now(), ix = index(), p = parse(q);
  const useIds = ids && ids.length ? ids : p.ids.length ? p.ids : null, useCo = companies && companies.length ? companies : useIds ? null : p.companies;
  const n = Math.max(1, Math.min(MAX_K, Number(k) || DEFAULT_K)), results = [], used = new Set();
  const take = (scope, limit, perProduct) => {
    const cnt = new Map(), grams = []; let got = 0;
    for (const [i, s] of rank(p, scope)) {
      if (got >= limit) break;
      if (used.has(i)) {   // 前面的商品已經給過一字不差的同一段：記在那一段的 same，這張也算有了
        const prev = scope && scope.ids && results.find((r) => r.chunk === i), me = prev && row(i, s, p, scope, chars);
        if (me && me.ref && me.ref !== prev.ref) { (prev.same ||= []).push({ id: me.ref, doc: me.doc, page: me.page }); prev.same_count = prev.same.length; grams.push(gram(chunk(i).sq)); got++; }
        continue;
      }
      const r = row(i, s, p, scope, chars); if (perProduct && (cnt.get(r.ref) || 0) >= perProduct) continue;
      const g = gram(chunk(i).sq); if (grams.some((x) => near(g, x))) continue;
      grams.push(g); used.add(i); cnt.set(r.ref, (cnt.get(r.ref) || 0) + 1); results.push(r); got++;
    }
  };
  if (useIds && useIds.length > 1 && useIds.length <= MAX_IDS) {   // 每張商品都要有；照名次輪流排（每張的第 1 段、每張的第 2 段…），截斷時才不會漏掉後面的商品
    const each = per || Math.max(1, Math.floor(n / useIds.length)), turn = [];
    for (const id of useIds) { if (!per && results.some((r) => r.ref === id || (r.same || []).some((x) => x.id === id))) continue; const from = results.length; take(scopeOf(ix, { ids: [id], line, doc }), each); results.slice(from).forEach((r, i) => turn.push([i, r])); }
    results.splice(0, results.length, ...turn.sort((a, b) => a[0] - b[0]).map(([, r]) => r));
  }
  else if (!useIds && useCo && useCo.length > 1) {   // 問兩家以上：每家都要有，一樣輪流排
    const each = Math.max(1, Math.ceil(n / useCo.length)), turn = [];
    for (const co of useCo) { const from = results.length; take(scopeOf(ix, { companies: [co], line, doc }), each, per || 2); results.slice(from).forEach((r, i) => turn.push([i, r])); }
    results.splice(0, results.length, ...turn.sort((a, b) => a[0] - b[0]).map(([, r]) => r).slice(0, Math.max(n, useCo.length)));
  }
  else take(scopeOf(ix, { ids: useIds, companies: useCo, line, doc }), n, useIds ? 0 : per || 2);
  const missing = (useIds || []).filter((id) => !ix.byProduct.has(id));
  return { ok: true, ms: Math.round((performance.now() - t0) * 10) / 10, scope: { ids: useIds || [], companies: useCo || [] }, ...(missing.length ? { no_document: missing } : {}), results };
}

/** 讀一份文件。只給 id：這張商品有哪些文件與目錄；section（條號、標題關鍵字）或 page（1–3 頁）：那一部分的全文。 */
export function read(id, { doc, section, page, pages = 1, max = 7000 } = {}) {
  const ix = index(), ds = (ix.byProduct.get(id) || []).filter((d) => !doc || d.type === doc); if (!ds.length) return { error: `${id} 沒有收錄${doc ? TYPES[doc] : "文件"}` };
  const list = (d) => d.chunks.map((c, k) => ({ c, o: ix.occ[c].find((o) => o.d === d && o.at === k) }));
  if (page) { const d = ds[0], part = list(d).filter(({ o }) => o.page < page + pages && o.page + (o.brk ? 1 : 0) >= page); if (!part.length) return { error: `${TYPES[d.type]}只有 ${d.pages} 頁` }; return out(d, part, page); }
  if (section) {
    const key = squash(toTrad(norm(section))).toLowerCase(), no = key.match(/^第?([一二三四五六七八九十百零〇\d]+)條?/);
    for (const test of [(h) => h.includes(key), (h) => no && h.includes(`第${no[1]}條`)]) for (const d of ds) { const part = list(d).filter(({ c }) => test(chunk(c).sh)); if (part.length) return out(d, part, part[0].o.page); }
    return { error: `找不到「${section}」`, documents: toc(ds) };
  }
  return { ...nameOf(id), documents: toc(ds) };
  function toc(a) { return a.map((d) => { const s = []; for (const { c, o } of list(d)) { const h = chunk(c).head; if (h && (!s.length || s.at(-1).section !== h)) s.push({ section: h, page: o.page }); } return { doc: d.type, title: d.title, pages: d.pages, sections: s.slice(0, 80) }; }); }
  function out(d, part, pg) { let text = "", h = null, cut = false; for (const { c } of part) { const x = chunk(c), add = (x.head !== h && x.head ? `\n## ${x.head}\n` : "\n") + x.text; h = x.head; if (text.length + add.length > max) { cut = true; break; } text += add; } return { ...nameOf(id), doc: d.type, doc_title: d.title, total_pages: d.pages, page: pg, text: text.trim(), ...(cut ? { truncated: true } : {}) }; }
}
