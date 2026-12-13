/* agent/tools/clauses.js — 相似商品工作台的工具（F72，全部唯讀）：list_candidates、search_clauses、read_clause。
 * 執行迴圈把這次的範圍放在 ctx（api/_agent/similar.js）：{ kind, base, scope:[編號] }；使用者勾的條件已經先篩過，工具不會跑出範圍。沒有 ctx 時範圍是全部商品。
 * maxChars：這個工具的結果交給模型的上限（條款段落比一般結果長）。 */
import "../../js/compare-core.js";
import { site, docs } from "../../api/_agent/data.js";
import { doc, hasText, searchDoc, squash } from "../../api/_agent/clauses.js";

const CC = globalThis.CompareCore;
const ids = (ctx) => (ctx && ctx.scope) || site().products.map((p) => p.id);
const label = (p) => ({ id: p.id, company: CC.coName(p.co), name: p.short || p.name });
const specs = (p) => Object.fromEntries(CC.attrList([p], { base: p.id, docs: docs() }).filter((a) => a.available).map((a) => [a.label, a.value]));
const pool = (ctx) => { const m = new Map(site().products.map((p) => [p.id, p])); return ids(ctx).map((id) => m.get(id)).filter(Boolean); };
const known = (ctx, id) => site().products.some((p) => p.id === id) && (!ctx || !ctx.scope || ctx.scope.includes(id) || ctx.base === id);

export const list_candidates = {
  name: "list_candidates", readOnly: true, maxChars: 14000,
  description: "列出這次可以挑的候選（使用者勾選的條件已經篩過），帶結構化欄位（跟工作台的勾選項目同一份：險種、幣別、最低保費、各項費用、解約與提領、保障、年金化、利率與紅利…，沒有資料的不列；clause 是有沒有條款全文）。可再用 line、currency、companies、query（名稱關鍵字）縮小；一次最多 50 張，太長會少回幾張並給 next_offset，用 offset 看後面的。投資標的也用這個。",
  schema: { type: "object", additionalProperties: false, properties: { line: { type: "string", enum: Object.keys(CC.LINES) }, currency: { type: "string", enum: ["TWD", "FX"] },
    companies: { type: "array", items: { type: "string" } }, query: { type: "string", maxLength: 40 }, has_clause: { type: "boolean" }, offset: { type: "integer", minimum: 0 }, limit: { type: "integer", minimum: 1, maximum: 50 } } },
  run({ line, currency, companies, query, has_clause, offset = 0, limit = 30 }, ctx) {
    if (ctx && ctx.kind === "funds") {
      const fs = CC.FUNDS.filter((f) => ctx.scope.includes(f.id) && (!query || f.name.includes(query)));
      return { total: fs.length, note: "投資標的是模擬資料", products: fs.map((f) => ({ ...f, type: CC.FUND_TYPES[f.type] })), refs: fs.map((f) => f.id) };
    }
    const hit = pool(ctx).filter((p) => (!line || p.line === line) && (!currency || CC.curClass(p.cur) === currency) && (!companies || !companies.length || companies.includes(p.co)) && (!query || p.name.includes(query)) && (has_clause == null || hasText(p.id) === has_clause));
    const rows = []; let n = 0;   // 依字數裝滿就停（不切斷 JSON）
    for (const p of hit.slice(offset, offset + limit)) { const r = { ...label(p), clause: hasText(p.id), ...specs(p) }; n += JSON.stringify(r).length + 1; if (n > 13000) break; rows.push(r); }
    const next = offset + rows.length;
    return { total: hit.length, offset, products: rows, ...(next < hit.length ? { next_offset: next } : {}), refs: rows.map((r) => r.id) };
  },
};

export const search_clauses = {
  name: "search_clauses", readOnly: true, maxChars: 16000,
  description: "在候選商品的條款全文裡找詞，每張商品回傳最相關的段落、頁碼、條號。terms 每個詞可以寫「甲|乙」表示任一個（同義詞要一起寫，例如「保證|最低給付」）；match=all 表示每個詞都要有。ids 可只查幾張（例如並排比較時給 10 張、chars 給 400）。without 是有條款但沒出現這些詞的張數。",
  schema: { type: "object", additionalProperties: false, required: ["terms"], properties: { terms: { type: "array", minItems: 1, maxItems: 8, items: { type: "string", minLength: 2, maxLength: 60 } }, match: { type: "string", enum: ["any", "all"] },
    ids: { type: "array", maxItems: 40, items: { type: "string" } }, per: { type: "integer", minimum: 1, maximum: 4 }, chars: { type: "integer", minimum: 60, maximum: 600 }, offset: { type: "integer", minimum: 0 } } },
  run({ terms, match = "any", ids: only, per = 1, chars = 140, offset = 0 }, ctx) {
    if (ctx && ctx.kind === "funds") return { error: "投資標的沒有條款，用 list_candidates", refs: [] };
    const bad = (only || []).filter((id) => !known(ctx, id));
    if (bad.length) return { error: "不在候選範圍：" + bad.join("、"), refs: [] };
    const base = ctx && ctx.base ? site().products.filter((p) => p.id === ctx.base) : [];
    const list = only && only.length ? only.map((id) => site().products.find((p) => p.id === id)) : base.concat(pool(ctx).filter((p) => p.id !== (ctx && ctx.base)));
    const withText = list.filter((p) => hasText(p.id)), hit = [];
    for (const p of withText) { const r = searchDoc(p.id, terms, { all: match === "all", per, chars }); if (r) hit.push({ ...label(p), hits: r.count, passages: r.passages }); }
    // 依字數裝滿就停（不切斷 JSON）；用 offset 看後面的
    const rows = []; let n = 0;
    for (const h of hit.slice(offset)) { n += JSON.stringify(h).length + 1; if (n > 14500) break; rows.push(h); }
    return { total: hit.length, offset, without: withText.length - hit.length, no_clause: list.length - withText.length, products: rows, ...(offset + rows.length < hit.length ? { next_offset: offset + rows.length, more_ids: hit.slice(offset + rows.length).map((h) => h.id) } : {}), refs: rows.map((h) => h.id) };
  },
};

export const read_clause = {
  name: "read_clause", readOnly: true, maxChars: 9000,
  description: "讀一張商品的條款原文。只給 id：回條文目錄（條號、標題、頁碼）；給 article（條號「二十」或標題關鍵字「保單借款」）：回那一條全文；給 page：回那一頁起的全文（pages 1–3 頁，附表常在最後幾頁）。",
  schema: { type: "object", additionalProperties: false, required: ["id"], properties: { id: { type: "string" }, article: { type: "string", minLength: 1, maxLength: 80 }, page: { type: "integer", minimum: 1 }, pages: { type: "integer", minimum: 1, maximum: 3 } } },
  run({ id, article, page, pages = 1 }, ctx) {
    if (!known(ctx, id)) return { error: "不在候選範圍：" + id, refs: [] };
    const d = doc(id), p = site().products.find((x) => x.id === id);
    if (!d) return { error: `${id} 沒有收錄條款全文`, refs: [] };
    const CAP = 7500, n = d.starts.length, cut = (s) => (s.length > CAP ? s.slice(0, CAP) : s);
    if (article) {
      const k = squash(article).replace(/^第|條$/g, ""), m = k.match(/^([〇零一二三四五六七八九十百\d]+(?:條之[一二三四五六七八九十\d]+)?)條?(.+)$/);   // 也收整串「二十二 標題」（模型常照目錄抄）
      let i = d.arts.findIndex((a) => a.no === k || (k.length >= 2 && squash(a.title).includes(k)));
      if (i < 0 && m) i = d.arts.findIndex((a) => a.no === m[1]);
      if (i < 0) return { error: `找不到「${article}」這一條`, articles: d.arts.map((a) => `第${a.no}條 ${a.title}`), refs: [id] };
      const a = d.arts[i], text = d.raw.slice(a.at, (d.arts[i + 1] || { at: d.raw.length }).at);
      return { ...label(p), article: `第${a.no}條 ${a.title}`, page: a.page, text: cut(text), ...(text.length > CAP ? { truncated: true, note: "這一條太長，後面用 page 讀" } : {}), refs: [id] };
    }
    if (page) {
      if (page > n) return { error: `只有 ${n} 頁`, refs: [id] };
      const text = d.raw.slice(d.starts[page - 1], d.starts[page - 1 + pages] || d.raw.length);
      return { ...label(p), page, total_pages: n, text: cut(text), ...(text.length > CAP ? { truncated: true } : {}), refs: [id] };
    }
    return { ...label(p), total_pages: n, articles: d.arts.map((a) => ({ no: a.no, title: a.title, page: a.page })), refs: [id] };
  },
};

export default [list_candidates, search_clauses, read_clause];
