/* api/pdf.js — 條款／說明書 PDF 轉送（F69：比較表在網站裡開 PDF、畫螢光底）
 *   GET /api/pdf?id=P400&doc=clause|prospectus  → application/pdf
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
const err = (status, error) => new Response(JSON.stringify({ ok: false, error }), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const pdf = (buf) => new Response(buf, { status: 200, headers: { "content-type": "application/pdf", "cache-control": "public, max-age=86400, s-maxage=604800", "x-content-type-options": "nosniff" } });
const isPdf = (b) => b && b.length > 1000 && b.subarray(0, 4).toString() === "%PDF";

let _hosted = null;
const hostedMap = () => { if (!_hosted) { try { _hosted = JSON.parse(readFileSync(resolve(ROOT, "data/pdf-hosted.json"), "utf8")); } catch { _hosted = {}; } } return _hosted; };
export const setHosted = (m) => { _hosted = m; };   // 測試用
const hosted = (id, doc) => { const u = hostedMap()[`${id}|${doc}`]; return /^https:\/\/[a-z0-9.-]+\.blob\.vercel-storage\.com\//i.test(u || "") ? u : null; };

/** id + doc → { url, local }（local 是本機可能有的檔）；不在清單上回 null。 */
export function target(id, doc) {
  if (!/^P\d{1,5}$/.test(id || "") || !["clause", "prospectus"].includes(doc)) return null;
  const d = docs();
  if (doc === "prospectus") {
    const x = d.prospectus && d.prospectus[id];
    return x && x.status === "ok" && x.url ? { url: x.url, local: x.file && /^data\/prospectus\/pdf\/[^.][^]*\.pdf$/i.test(x.file) && !x.file.includes("..") ? resolve(ROOT, x.file) : null } : null;
  }
  const x = d.clauses && d.clauses[id];
  return x && x.status === "ok" && x.url ? { url: x.url, local: resolve(ROOT, "data/clauses/pdf", id + ".pdf") } : null;
}

export async function GET(req) {
  const u = new URL(req.url), id = u.searchParams.get("id"), doc = u.searchParams.get("doc") || "clause", t = target(id, doc);
  if (!t) return err(404, "not_found");
  if (t.local) { try { const b = await readFile(t.local); if (isPdf(b)) return pdf(b); } catch {} }
  const from = hosted(id, doc) || t.url;
  try {
    const up = await fetch(from, { headers: { "user-agent": "Mozilla/5.0 (compatible; product-intel-radar)" }, redirect: "follow", signal: AbortSignal.timeout(20000) });
    if (!up.ok) return err(502, "upstream_" + up.status);
    const b = Buffer.from(await up.arrayBuffer());
    if (b.length > MAX) return err(502, "too_large");
    return isPdf(b) ? pdf(b) : err(502, "not_pdf");
  } catch (e) {
    console.error("[pdf]", from, e.message);
    return err(502, "upstream_error");
  }
}
