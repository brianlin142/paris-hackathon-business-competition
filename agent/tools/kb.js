/* agent/tools/kb.js — 查知識庫的工具（F44，唯讀）：kb_search、kb_get。知識庫只在本機版；線上回 local_only，agent 改用其他工具（R5）。
 * 回傳的 refs：有網站編號用網站編號（N…、G…、P…），沒有的用 K<段落編號>。 */
import { search, getDoc } from "../../api/_kb/search.js";

export const kb_search = {
  name: "kb_search", readOnly: true,
  description: "在知識庫（新聞全文、法規全文、條款條文、知識卡）裡做混合檢索，回傳最相關的段落、出處路徑、編號、日期、頁碼。只在本機版有資料。",
  schema: { type: "object", additionalProperties: false, required: ["q"], properties: {
    q: { type: "string", minLength: 1, maxLength: 200 }, k: { type: "integer", minimum: 1, maximum: 15 },
    source: { type: "string", enum: ["news", "reg", "notice", "clause"] }, company: { type: "string" }, line: { type: "string", enum: ["inv", "par", "mort", "usd"] },
    since: { type: "string", description: "YYYY-MM-DD" } } },
  async run(a) {
    const r = await search(a.q, { k: a.k || 8, source: a.source, company: a.company, line: a.line, since: a.since });
    if (!r.ok) return { available: false, message: r.message || "知識庫只在本機版", refs: [] };
    const results = r.results.map((x) => ({ ref: x.site_id || "K" + x.id, path: x.path, text: x.text, date: x.date, page: x.page, url: x.url, kind: x.kind }));
    return { available: true, mode: r.mode, ...(r.note ? { note: r.note } : {}), results, refs: [...new Set(results.map((x) => x.ref))] };
  },
};

export const kb_get = {
  name: "kb_get", readOnly: true,
  description: "取知識庫裡一份文件的全文段落與知識卡（用網站編號，或 kb_search 給的文件編號）。",
  schema: { type: "object", additionalProperties: false, required: ["id"], properties: { id: { type: "string" } } },
  async run({ id }) {
    const r = await getDoc(id);
    if (!r.ok) return r.reason === "local_only" ? { available: false, message: r.message, refs: [] } : { error: "知識庫沒有 " + id, refs: [] };
    const ref = r.doc.site_id || id;
    return { doc: r.doc, card: r.card, chunks: r.chunks.slice(0, 20).map((c) => ({ path: c.path, text: c.text, page: c.page })), refs: [ref] };
  },
};

export default [kb_search, kb_get];
