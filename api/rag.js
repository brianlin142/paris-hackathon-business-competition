/* api/rag.js — 條款、說明書、觀測站文件的檢索 API（F82，線上與本機都有）
 *   GET /api/rag?q=&k=&ids=P400,P528&company=cardif,cathay&line=inv&doc=clause|prospectus|filing → { ok, ms, scope, results:[{ ref, name, doc, page, section, text, score, same… }] }
 *   GET /api/rag?id=P400                                        → 這張商品的文件與目錄
 *   GET /api/rag?id=P400&section=解約費用  或 &doc=clause&page=6&pages=1 → 那一部分的全文
 * 跟 /api/ai 一樣檢查團隊密碼（x-access-code）或登入 token（F185）。 */
import { authorized } from "./ai.js";
import { read, search, TYPES } from "./_rag/search.js";

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const bad = (message) => json({ ok: false, error: "bad_request", message }, 400);

export async function GET(req) {
  if (!authorized(req)) return json({ ok: false, error: "unauthorized" }, 401);
  const u = new URL(req.url), g = (k) => (u.searchParams.get(k) || "").trim() || undefined, list = (k) => (g(k) ? g(k).split(",").map((x) => x.trim()).filter(Boolean) : undefined);
  const doc = g("doc"), q = g("q"), id = g("id");
  if (doc && !TYPES[doc]) return bad("doc 要是 clause、prospectus 或 filing");
  try {
    if (id) { const r = read(id, { doc, section: g("section"), page: Number(g("page")) || undefined, pages: Math.min(3, Number(g("pages")) || 1) }); return json({ ok: !r.error, ...r }, r.error ? 404 : 200); }
    if (!q || q.length > 400) return bad("q 要 1–400 字");
    return json(search(q, { k: g("k"), ids: list("ids"), companies: list("company"), line: g("line"), doc }));
  } catch (e) { console.error("[rag]", e); return json({ ok: false, error: "rag_error" }, 500); }
}
