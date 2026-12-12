/* api/_agent/clauses.js — 條款全文（F72）：data/clauses/text.json.br（tools/clause_text.mjs 產生），線上與本機都有。
 * 搜尋與查證都先拿掉空白再比（PDF 換行會把詞切開），再用 map 對回原文位置；給模型看的文字保留空白，表格「1 7.5%」才不會黏成 17.5%。 */
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { brotliDecompressSync } from "node:zlib";

const FILE = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "data/clauses/text.json.br");
let _all = null; const cache = new Map();
const all = () => { if (!_all) { try { _all = JSON.parse(brotliDecompressSync(readFileSync(FILE)).toString("utf8")); } catch { _all = {}; } } return _all; };
export const setTexts = (x) => { _all = x; cache.clear(); };   // 測試用
export const hasText = (id) => id !== "_meta" && Array.isArray(all()[id]);

const WS = /\s/;
export const squash = (s) => String(s == null ? "" : s).normalize("NFKC").replace(/\s+/g, "");
const HEAD = /(?:^|\n)\s*第\s*([一二三四五六七八九十百零〇\d]+(?:\s*條\s*之\s*[一二三四五六七八九十\d]+)?)\s*條?[ \t]*([^\n]{0,40})/g;

/** 一份條款：{ raw, sq, map（sq 第 i 個字在 raw 的位置）, starts（每頁在 raw 的開頭）, arts:[{ no, title, at, page }] }；沒有全文回 null。 */
export function doc(id) {
  if (!hasText(id)) return null;
  if (cache.has(id)) return cache.get(id);
  const pages = all()[id], starts = []; let raw = "";
  for (const p of pages) { starts.push(raw.length); raw += p + "\n"; }
  const map = new Uint32Array(raw.length); let sq = "", n = 0;
  for (let i = 0; i < raw.length; i++) if (!WS.test(raw[i])) { map[n++] = i; sq += raw[i]; }
  const d = { id, raw, sq, map, starts, arts: [] };
  for (const m of raw.matchAll(HEAD)) {
    if (!/條/.test(m[0].slice(0, m[0].length - m[2].length))) continue;          // 「第一保單年度」這類不是條號
    const no = squash(m[1]), at = m.index + (m[0].startsWith("\n") ? 1 : 0);
    if (/^[、,，及至或規之第項款所約]/.test(m[2])) continue;                       // 換行剛好落在「第二十條約定…」
    const before = raw.slice(0, at).trimEnd().split("\n").pop() || "";            // 標題在條號同一列，或上一列
    const title = m[2].trim().length >= 2 && m[2].trim().length <= 30 && !/[。;；]/.test(m[2]) ? m[2].trim() : before.length <= 30 && !/[。;；:：]$/.test(before) ? before.trim() : "";
    d.arts.push({ no, title, at, page: pageAt(d, at) });
  }
  if (cache.size > 300) cache.clear();
  cache.set(id, d);
  return d;
}
export function pageAt(d, at) { let p = 1; for (let i = 0; i < d.starts.length; i++) if (d.starts[i] <= at) p = i + 1; return p; }
export function articleAt(d, at) { let a = null; for (const x of d.arts) { if (x.at > at) break; a = x; } return a; }

/** 原文有沒有這段話（不管空白、全半形）。中間用「…」省略的，每一段都要找到。回傳 { page } 或 null。 */
export function findQuote(id, quote) {
  const d = doc(id); if (!d) return null;
  const parts = squash(String(quote || "").replace(/…+|\.{3,}|⋯+/g, "\u0001")).split("\u0001").map((s) => s.replace(/^[「『"'“]+|[」』"'”]+$/g, "")).filter(Boolean);
  if (!parts.length || parts.join("").length < 6 || parts.some((s) => s.length < 4)) return null;
  let first = null, from = 0;
  for (const s of parts) { const i = d.sq.indexOf(s, from); if (i < 0) return null; if (first == null) first = d.map[i]; from = i + s.length; }
  return { page: pageAt(d, first) };
}

/** 在一份條款裡找詞。terms 每一個可以寫「甲|乙」（任一）；all＝每一個詞都要有。回傳 { count, passages:[{ page, article, text }] } 或 null。 */
export function searchDoc(id, terms, { all: every = false, per = 1, chars = 140 } = {}) {
  const d = doc(id); if (!d) return null;
  const groups = terms.map((t) => String(t).split("|").map(squash).filter(Boolean)).filter((g) => g.length);
  const hits = [];
  for (let g = 0; g < groups.length; g++) {
    let n = 0;
    for (const w of groups[g]) for (let i = d.sq.indexOf(w); i >= 0; i = d.sq.indexOf(w, i + w.length)) { hits.push({ g, i }); n++; }
    if (every && !n) return null;
  }
  if (!hits.length) return null;
  hits.sort((a, b) => a.i - b.i);
  // 一段裡出現愈多種詞愈前面；首頁的給付項目、警語只是提到名稱，條文裡的優先
  const win = hits.map((h) => { const near = hits.filter((x) => x.i >= h.i && x.i < h.i + chars), at = d.map[h.i], a = articleAt(d, at), ti = a ? squash(a.title) : "";
    return { i: h.i, at, score: new Set(near.map((x) => x.g)).size * 3 + Math.min(near.length, 4) * 0.5 + (a ? 2 : 0) + (ti && groups.some((g) => g.some((w) => ti.includes(w))) ? 3 : 0) }; }).sort((a, b) => b.score - a.score || a.i - b.i);
  const out = [];
  for (const w of win) {
    if (out.length >= per) break;
    if (out.some((x) => Math.abs(x.i - w.i) < chars)) continue;
    const s = d.map[Math.max(0, w.i - Math.round(chars * 0.25))], e = d.map[Math.min(d.sq.length - 1, w.i + Math.round(chars * 0.75))] + 1, a = articleAt(d, w.at);
    out.push({ i: w.i, page: pageAt(d, w.at), article: a ? `第${a.no}條 ${a.title}`.trim() : null, text: d.raw.slice(s, e).replace(/\s*\n\s*/g, " ") });
  }
  return { count: hits.length, passages: out.map(({ i, ...x }) => x) };
}
