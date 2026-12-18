/* agent/tools/docs.js — 查全部條款、商品說明書、觀測站文件的工具（F82，唯讀，線上也有）：search_docs、read_doc。檢索在 api/_rag/search.js。
 * ctx.scope（相似商品工作台的候選範圍）有給時，只在範圍內找，而且預設只找條款：工作台的原文查證（findQuote）比對的是條款全文。 */
import { search, read } from "../../api/_rag/search.js";
import { site } from "../../api/_agent/data.js";

const BUDGET = 11500;   // 一次回給模型的字數上限：依名次裝滿就停，不切斷 JSON
const DOC = { type: "string", enum: ["clause", "prospectus", "filing"] };
const known = (id) => site().products.some((p) => p.id === id);

export const search_docs = {
  name: "search_docs", readOnly: true, hideRefs: true, maxChars: 14000,
  description: "在全部商品的保單條款、商品說明書、觀測站文件裡找原文段落（語意與關鍵字，毫秒級）。queries 一次放 1–5 件要查的事，每件寫成一個短句，用條款用語最準（例如「各保單年度解約費用率」「部分提領免費次數」「年金給付開始日最晚幾歲」）。知道商品編號就給 ids（每張都會回）；不知道時可以把商品名稱寫在 query 裡，或用 companies、line 縮小。每段有商品編號 ref、文件 doc（type：clause 條款、prospectus 說明書、filing 觀測站）、頁碼 page、章節 section；same_ids 是條文一字不差的其他商品。",
  schema: { type: "object", additionalProperties: false, required: ["queries"], properties: {
    queries: { type: "array", minItems: 1, maxItems: 5, items: { type: "string", minLength: 2, maxLength: 200 } }, ids: { type: "array", maxItems: 10, items: { type: "string" } },
    companies: { type: "array", maxItems: 13, items: { type: "string" } }, line: { type: "string", enum: ["inv", "par", "mort", "usd"] }, doc: DOC, k: { type: "integer", minimum: 1, maximum: 10 } } },
  run({ queries, ids, companies, line, doc, k }, ctx) {
    if (ctx && ctx.kind === "funds") return { error: "投資標的沒有條款，用 list_candidates", refs: [] };
    if (ctx && ctx.scope && !doc) doc = "clause";
    const bad = (ids || []).filter((id) => !known(id) || (ctx && ctx.scope && !ctx.scope.includes(id) && id !== ctx.base));
    if (bad.length) return { error: "沒有這些商品或不在候選範圍：" + bad.join("、"), refs: [] };
    const scope = ids && ids.length ? ids : ctx && ctx.scope ? [ctx.base, ...ctx.scope].filter(Boolean) : undefined, n = k || (queries.length > 2 ? 3 : 5), noDoc = new Set();
    const found = queries.map((q) => { const r = search(q, { ids: scope, companies, line, doc, k: ids && ids.length > 1 ? Math.max(n, ids.length) : n, chars: 520 }); (r.no_document || []).forEach((x) => noDoc.add(x)); return r.results; });
    // 各題輪流放，裝滿就停；同一段只放一次
    const results = [], at = new Map(); let size = 0, left = 0;
    for (let i = 0; i < Math.max(...found.map((f) => f.length)); i++) for (let j = 0; j < found.length; j++) {
      const x = found[j][i]; if (!x) continue;
      const key = x.chunk + "|" + x.ref; if (at.has(key)) { at.get(key).query.push(j + 1); continue; }
      const row = { ref: x.ref, company: x.company, name: x.name, doc: x.doc_title, type: x.doc, page: x.page, section: x.section, text: x.text, query: [j + 1], ...(x.same_count ? { same_count: x.same_count, same_ids: x.same.map((s) => s.id) } : {}) };
      const len = JSON.stringify(row).length; if (size + len > BUDGET) { left++; continue; }
      size += len; at.set(key, row); results.push(row);
    }
    const refs = [...new Set(results.flatMap((r) => [r.ref, ...(r.same_ids || [])]).filter(Boolean))];
    return { total: results.length, results, ...(left ? { omitted: left } : {}), ...(noDoc.size ? { no_document: [...noDoc] } : {}), ...(results.length ? {} : { message: "找不到相關段落，換成條款用語再查一次" }), refs };
  },
};

export const read_doc = {
  name: "read_doc", readOnly: true, maxChars: 9000,
  description: "讀一張商品的條款或說明書原文。只給 id：回有哪些文件與章節目錄（頁碼）；給 section（條號「第二十條」或標題關鍵字「解約費用」）：那一部分的全文；給 doc 與 page：從那一頁起 1–3 頁。search_docs 的段落不夠完整時才用。",
  schema: { type: "object", additionalProperties: false, required: ["id"], properties: { id: { type: "string" }, doc: DOC, section: { type: "string", minLength: 2, maxLength: 60 }, page: { type: "integer", minimum: 1 }, pages: { type: "integer", minimum: 1, maximum: 3 } } },
  run({ id, doc, section, page, pages }, ctx) {
    if (!known(id) || (ctx && ctx.scope && !ctx.scope.includes(id) && id !== ctx.base)) return { error: "沒有這張商品或不在候選範圍：" + id, refs: [] };
    return { ...read(id, { doc, section, page, pages }), refs: [id] };
  },
};

export default [search_docs, read_doc];
