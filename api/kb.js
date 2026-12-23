/* api/kb.js — 知識庫 API（F41，只在本機版有資料）
 *   GET /api/kb/search?q=&k=&source=&company=&line=&since=  → { ok, mode, results }
 *   GET /api/kb/doc?id=                                      → { ok, doc, card, chunks }
 * 在 Vercel 上或還沒建知識庫時回 { ok:false, reason:"local_only" }（200，讓 agent 改用其他工具，R5）。
 * 跟 /api/ai 一樣檢查團隊密碼（x-access-code）或登入 token（F185）。 */
import { authorized } from "./ai.js";
import { search, getDoc } from "./_kb/search.js";

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });

export async function GET(req) {
  if (!authorized(req)) return json({ ok: false, error: "unauthorized" }, 401);
  const u = new URL(req.url), p = (u.searchParams.get("p") || "").replace(/^\/+|\/+$/g, "");
  try {
    if (p === "search") {
      const q = (u.searchParams.get("q") || "").trim();
      if (!q) return json({ ok: false, error: "bad_request", message: "缺少 q" }, 400);
      const opt = (k) => u.searchParams.get(k) || undefined;
      return json(await search(q, { k: opt("k"), source: opt("source"), company: opt("company"), line: opt("line"), since: opt("since") }));
    }
    if (p === "doc") {
      const id = (u.searchParams.get("id") || "").trim();
      if (!id) return json({ ok: false, error: "bad_request", message: "缺少 id" }, 400);
      const r = await getDoc(id);
      return json(r, r.reason === "not_found" ? 404 : 200);
    }
    return json({ ok: false, error: "not_found" }, 404);
  } catch (e) {
    console.error("[kb]", e);
    return json({ ok: false, error: "kb_error" }, 500);
  }
}
