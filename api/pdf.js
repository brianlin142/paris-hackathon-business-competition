/* api/pdf.js — 條款／說明書 PDF 轉送（F69：比較表在網站裡開 PDF、畫螢光底）
 *   GET /api/pdf?id=P400&doc=clause|prospectus            → 整份 application/pdf（超過 MAX 回 too_large）
 *   GET /api/pdf?id=<12 碼>&doc=web                         → 商品 DM、官網上的 PDF（F121，只送 data/web-pdf.json 記的網址）
 *   GET /api/pdf?id=…&doc=…&part=0                         → 第一段（HEAD 位元組），x-pdf-size 是整份大小
 *   GET /api/pdf?id=…&doc=…&part=k&size=整份大小&kb=1536    → 第 k 段（每段 PART）；大小跟第一段不一樣回 409（檔案換過）。
 *     kb 是每段幾 KB，跟 PART 不同回 400：瀏覽器與 CDN 會留著舊的段落，以後改 PART 時網址才會跟著變，不會拿到舊的。
 * 分段是給檢視器用的（F78）：大檔只抓要看的那幾頁，也不受 Vercel 4.5 MB 上限。段落編號放在網址裡，CDN 才會快取（帶 Range 標頭的請求不快取）。
 * 只送 data/clauses/clauses.json 與 data/prospectus/prospectus.json 裡記的那一份（不收任意網址）。
 * 本機有下載好的檔（data/clauses/pdf/<id>.pdf、說明書的 file 欄）就直接讀；沒有（Vercel 上）時，放在網站檔案空間的（data/pdf-hosted.json，F74）從那裡讀，
 * 其他的向保險公司網站抓，交給 CDN 快取。
 * 為什麼要轉送：瀏覽器裡的 pdf.js 不能跨網域讀保險公司的檔案。 */
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { docs } from "./_agent/data.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const MAX = 4.4 * (1 << 20);   // Vercel 函式回應上限 4.5 MB；超過就請使用者開原檔
export const HEAD = 1280 * 1024, PART = 1536 * 1024, HEDGE = 1200;   // 第一段放得下每一份條款（最大 1.2 MB）；js/compare.js 的 PDF_HEAD、PDF_PART 要一樣
// 正式網站（Vercel）連不到的：台灣人壽逾時、富邦擋自動抓取（F74）。沒放到檔案空間的直接回 blocked，不讓使用者空等 10 秒
const BLOCKED = /^https:\/\/www\.(taiwanlife|fubon)\.com\//i;
const UA = { "user-agent": "Mozilla/5.0 (compatible; product-intel-radar)" };
const CACHE = "public, max-age=604800, s-maxage=2592000";
const err = (status, error) => new Response(JSON.stringify({ ok: false, error }), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const pdf = (buf) => new Response(buf, { status: 200, headers: { "content-type": "application/pdf", "cache-control": CACHE, "x-content-type-options": "nosniff" } });
/** 第 k 段的範圍 [起, 迄)。 */
export const span = (k) => (k === 0 ? [0, HEAD] : [HEAD + (k - 1) * PART, HEAD + k * PART]);
const piece = (buf, size) => new Response(buf, { status: 200, headers: { "content-type": "application/octet-stream", "cache-control": CACHE, "x-content-type-options": "nosniff", "x-pdf-size": String(size) } });
const isPdf = (b) => b && b.length > 1000 && b.subarray(0, 4).toString() === "%PDF";

let _hosted = null;
const hostedMap = () => { if (!_hosted) { try { _hosted = JSON.parse(readFileSync(resolve(ROOT, "data/pdf-hosted.json"), "utf8")); } catch { _hosted = {}; } } return _hosted; };
export const setHosted = (m) => { _hosted = m; };   // 測試用
const hosted = (id, doc) => { const u = hostedMap()[`${id}|${doc}`]; return /^https:\/\/[a-z0-9.-]+\.blob\.vercel-storage\.com\//i.test(u || "") ? u : null; };

let _web = null;
const webDocs = () => { if (!_web) { try { _web = JSON.parse(readFileSync(resolve(ROOT, "data/web-pdf.json"), "utf8")).docs || {}; } catch { _web = {}; } } return _web; };
export const setWeb = (m) => { _web = m; };   // 測試用
/** id + doc → { url, local }（local 是本機可能有的檔）；不在清單上回 null。
 *  doc "web"（F121）：商品 DM、官網上的 PDF，id 是 data/web-pdf.json docs 的編號（網址 sha1 前 12 碼）；本機檔在 data/web-pdf/（tools/web_pdf.mjs 下載，不進 git）。 */
export function target(id, doc) {
  if (doc === "web") { const u = /^[0-9a-f]{12}$/.test(id || "") && webDocs()[id]; return u ? { url: u, local: resolve(ROOT, "data/web-pdf", id + ".pdf") } : null; }
  if (!/^P\d{1,5}$/.test(id || "") || !["clause", "prospectus"].includes(doc)) return null;
  const d = docs();
  if (doc === "prospectus") {
    const x = d.prospectus && d.prospectus[id];
    return x && x.status === "ok" && x.url ? { url: x.url, local: x.file && /^data\/prospectus\/pdf\/[^.][^]*\.pdf$/i.test(x.file) && !x.file.includes("..") ? resolve(ROOT, x.file) : null } : null;
  }
  const x = d.clauses && d.clauses[id];
  return x && x.status === "ok" && x.url ? { url: x.url, local: resolve(ROOT, "data/clauses/pdf", id + ".pdf") } : null;
}

/** 有時候某一個連線會卡住 5 秒以上、其他的 1 秒內就回來（2026-12-13 在法巴的說明書量到）：HEDGE 毫秒沒回應或失敗就再問一次，先成功的先用，最多兩次。 */
async function hedged(run, wait = HEDGE) {
  const ctl = [new AbortController(), new AbortController()]; let timer, done = false;
  const go = (i) => run(ctl[i].signal).then((r) => { if (!done) { done = true; ctl[1 - i].abort(); } return r; });   // 先成功的留著，取消另一個
  const first = go(0), second = new Promise((res, rej) => {
    let asked = false; const again = () => { clearTimeout(timer); if (asked || done) return; asked = true; go(1).then(res, rej); };
    timer = setTimeout(again, wait); first.then(() => clearTimeout(timer), again);
  });
  try { return await Promise.any([first, second]); } catch (e) { throw e.errors ? e.errors[0] : e; }
}
/** 從網址抓第 k 段 → { buf, size }；對方不支援分段（回 200 整份）就自己切。 */
async function fetchPart(from, k, signal) {
  const [a, b] = span(k);
  const up = await fetch(from, { headers: { ...UA, range: `bytes=${a}-${b - 1}` }, redirect: "follow", signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]) });
  if (!up.ok) throw new Error("upstream_" + up.status);
  const buf = Buffer.from(await up.arrayBuffer());
  if (up.status !== 206) return { buf: buf.subarray(a, b), size: buf.length };
  const m = /^bytes (\d+)-\d+\/(\d+)$/.exec(up.headers.get("content-range") || "");
  if (!m || +m[1] !== a) throw new Error("bad_range");
  return { buf, size: +m[2] };
}
async function getPart(id, doc, t, k, want) {
  const send = ({ buf, size }) => {
    if (k === 0 && !isPdf(buf)) return err(502, "not_pdf");
    if (k > 0 && size !== want) return err(409, "changed");
    return buf.length === Math.min(span(k)[1], size) - span(k)[0] ? piece(buf, size) : err(502, "short");
  };
  if (t.local) { try { const b = await readFile(t.local); if (isPdf(b)) return send({ buf: b.subarray(...span(k)), size: b.length }); } catch {} }
  const own = hosted(id, doc);
  if (!own && process.env.VERCEL && BLOCKED.test(t.url)) return err(502, "blocked");
  try { return send(await hedged((signal) => fetchPart(own || t.url, k, signal))); } catch (e) { console.error("[pdf]", own || t.url, "part", k, e.message); return err(502, "upstream_error"); }
}

export async function GET(req) {
  const u = new URL(req.url), id = u.searchParams.get("id"), doc = u.searchParams.get("doc") || "clause", t = target(id, doc);
  if (!t) return err(404, "not_found");
  if (u.searchParams.has("part")) {
    const k = +u.searchParams.get("part"), want = +u.searchParams.get("size");
    if (!Number.isInteger(k) || k < 0 || (k > 0 && !(Number.isInteger(want) && span(k)[0] < want && +u.searchParams.get("kb") === PART / 1024))) return err(400, "bad_part");
    return getPart(id, doc, t, k, want);
  }
  if (t.local) { try { const b = await readFile(t.local); if (isPdf(b)) return pdf(b); } catch {} }
  const own = hosted(id, doc), from = own || t.url;
  if (!own && process.env.VERCEL && BLOCKED.test(t.url)) return err(502, "blocked");
  try {
    const up = await fetch(from, { headers: UA, redirect: "follow", signal: AbortSignal.timeout(20000) });
    if (!up.ok) return err(502, "upstream_" + up.status);
    const b = Buffer.from(await up.arrayBuffer());
    if (b.length > MAX) return err(502, "too_large");
    return isPdf(b) ? pdf(b) : err(502, "not_pdf");
  } catch (e) {
    console.error("[pdf]", from, e.message);
    return err(502, "upstream_error");
  }
}
