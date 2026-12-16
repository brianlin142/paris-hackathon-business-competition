/* agent/tools/clauses.js — 相似商品工作台的工具（F72，全部唯讀）：list_candidates、search_clauses、read_clause。
 * list_candidates 可以用比較表的欄位篩（where，api/_agent/fields.js），比大小、有沒有的需求一次就篩完，不用讀條款。
 * search_clauses 把一字不差的段落合併（各家條款大量重複：查「保單借款」255 張其實只有 62 種寫法，7.6 萬字 → 約 1 萬字）。
 * 小助手（skill operate）也用 list_candidates、search_clauses：ctx.filter 記下篩過、搜過的商品，開比較表只能開這些。
 * 執行迴圈把這次的範圍放在 ctx（api/_agent/similar.js）：{ kind, base, scope:[編號] }；使用者勾的條件已經先篩過，工具不會跑出範圍。沒有 ctx 時範圍是全部商品。
 * maxChars：這個工具的結果交給模型的上限（條款段落比一般結果長）。 */
import "../../js/compare-core.js";
import { site } from "../../api/_agent/data.js";
import { LAUNCH, LAUNCH_TO, launchedSince, markLaunch, launchOf } from "./data.js";
import { doc, hasText, searchDoc, squash } from "../../api/_agent/clauses.js";
import { FIELDS, select, valuesOf, WHERE } from "../../api/_agent/fields.js";

const CC = globalThis.CompareCore;
const ids = (ctx) => (ctx && ctx.scope) || site().products.map((p) => p.id);
const label = (p) => ({ id: p.id, company: CC.coName(p.co), name: p.short || p.name });
const LINE = Object.entries(CC.LINES).flat();   // 模型有時給代碼、有時給中文名稱，都收
const COS = { type: "array", maxItems: 20, items: { type: "string" } };
// 公司：代碼或名稱都收（模型常寫「新光人壽」）
const coIds = (list) => list && list.flatMap((c) => (CC.COMPANIES[c] ? [c] : CC.findCompanies(String(c)).length ? CC.findCompanies(String(c)) : [c]));
const byCompany = (list) => { const o = {}; for (const p of list) (o[CC.coName(p.co)] = o[CC.coName(p.co)] || []).push(p.id); return o; };
const pool = (ctx) => { const m = new Map(site().products.map((p) => [p.id, p])); return ids(ctx).map((id) => m.get(id)).filter(Boolean); };
const known = (ctx, id) => site().products.some((p) => p.id === id) && (!ctx || !ctx.scope || ctx.scope.includes(id) || ctx.base === id);

export const list_candidates = {
  name: "list_candidates", readOnly: true, hideRefs: true, maxChars: 9000,
  description: `用比較表的欄位篩候選（程式篩的，值都核對過出處）。where 每項 { field, is:[值], not:[值], min, max, best:"high"|"low" }，全部都要符合；best＝其他條件篩完後最高或最低的那一群，值寫欄位總表裡的原文。companies、not_companies 是公司代碼（cardif 法巴、cathay 國泰、fubon 富邦、kgi 凱基、taiwanlife 台灣人壽、nanshan 南山）。launched_from＝上市年月在這之後、launched_to＝在這之前（「今年新出的」from 寫今年 YYYY；「去年新出的」from、to 都寫去年）。回傳符合的張數、每家幾張、商品清單（帶上市年月 launch、用到的欄位；fields 可以多帶最多 8 個欄位）；no_data 是其他條件都符合、但這個欄位沒資料的。欄位：${[...FIELDS].map(([k, l]) => `${k} ${l}`).join("、")}。投資標的不用給 where。`,
  schema: { type: "object", additionalProperties: false, properties: { where: WHERE, companies: COS, not_companies: COS, query: { type: "string", maxLength: 40 }, launched_from: LAUNCH, launched_to: LAUNCH_TO, cur: { type: "string" }, sub: { type: "string" }, line: { type: "string", enum: LINE }, fields: { type: "array", maxItems: 40, items: { type: "string" } },
    offset: { type: "integer", minimum: 0 }, limit: { type: "integer", minimum: 1, maximum: 50 } } },
  run({ where = [], line, companies, not_companies, query, launched_from, launched_to, cur, sub, fields = [], offset = 0, limit = 30 }, ctx) {
    where = [...where, ...(cur ? [{ field: "cur", is: [cur] }] : []), ...(sub ? [{ field: "sub", is: [sub] }] : [])];   // 模型常把幣別、細類寫在外面
    if (ctx && ctx.kind === "funds") {
      const fs = CC.FUNDS.filter((f) => ctx.scope.includes(f.id) && (!query || f.name.includes(query)));
      return { total: fs.length, note: "投資標的是模擬資料", products: fs.map((f) => ({ ...f, type: CC.FUND_TYPES[f.type] })), refs: fs.map((f) => f.id) };
    }
    const all = pool(ctx).filter((p) => (!query || p.name.includes(query)) && launchedSince(p, launched_from, launched_to) && (!line || p.line === line || CC.LINES[p.line] === line)), byId = new Map(all.map((p) => [p.id, p]));
    let r; try { r = select(all.map((p) => p.id), { where, companies: coIds(companies), not_companies: coIds(not_companies) }); } catch (e) { return { error: e.message, refs: [] }; }
    const keys = [...new Set([...where.map((w) => w.field), ...fields.filter((f) => FIELDS.has(f)).slice(0, 8)])], rows = []; let n = 0, hit = r.ids.map((id) => byId.get(id));
    if (offset === 0) { const turn = new Map(), k = new Map(hit.map((p) => { const i = turn.get(p.co) || 0; turn.set(p.co, i + 1); return [p.id, i]; })); hit = hit.map((p, i) => [k.get(p.id), i, p]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2]); }   // 各公司輪流排，截斷時每家都看得到
    for (const p of hit.slice(offset, offset + limit)) { const v = valuesOf(p.id), x = { ...label(p), launch: launchOf(p), ...Object.fromEntries(keys.filter((y) => v[y] != null).map((y) => [FIELDS.get(y), v[y]])) }; n += JSON.stringify(x).length + 1; if (n > 7000) break; rows.push(x); }
    const next = offset + rows.length;
    if (ctx && ctx.filter && where.some((w) => !["line", "sub", "cur"].includes(w.field))) r.ids.forEach((id) => ctx.filter.ok.add(id));   // 小助手：記下篩過的（api/_agent/operate.js）
    markLaunch(ctx, r.ids, launched_from, launched_to);
    return { total: r.ids.length, ...(r.text ? { conditions: r.text } : {}), by_company: Object.fromEntries(Object.entries(byCompany(hit)).map(([c, l]) => [c, l.length])), products: rows, ...(next < hit.length ? { next_offset: next } : {}),
      ...(r.unknown.length ? { no_data: { total: r.unknown.length, ids: r.unknown.slice(0, 12) } } : {}), refs: rows.map((x) => x.id) };
  },
};

export const search_clauses = {
  name: "search_clauses", readOnly: true, hideRefs: true, maxChars: 12000,
  description: "在候選商品的條款全文裡逐字找詞，列出「全部」有寫的商品；寫法一字不差的合併成一段，products 是這樣寫的商品（依公司）。terms 每個詞可以寫「甲|乙」表示任一個（同義詞要一起寫，例如「保證|最低給付」）；不支援萬用字元。match=all 表示每個詞都要有。ids 可只查幾張。without 是有條款但沒出現這些詞的張數。要找意思、不確定條款用什麼詞時用 search_docs。",
  schema: { type: "object", additionalProperties: false, required: ["terms"], properties: { terms: { type: "array", minItems: 1, maxItems: 8, items: { type: "string", minLength: 2, maxLength: 200 } }, match: { type: "string", enum: ["any", "all"] },
    ids: { type: "array", maxItems: 40, items: { type: "string" } }, companies: COS, per: { type: "integer", minimum: 1, maximum: 10 }, chars: { type: "integer", minimum: 60, maximum: 600 }, offset: { type: "integer", minimum: 0 } } },
  run({ terms, match = "any", ids: only, companies, per = 1, chars = 140, offset = 0 }, ctx) {
    companies = coIds(companies);
    if (ctx && ctx.kind === "funds") return { error: "投資標的沒有條款，用 list_candidates", refs: [] };
    const bad = (only || []).filter((id) => !known(ctx, id));
    if (bad.length) return { error: "不在候選範圍：" + bad.join("、"), refs: [] };
    const base = ctx && ctx.base ? site().products.filter((p) => p.id === ctx.base) : [];
    const list = only && only.length ? only.map((id) => site().products.find((p) => p.id === id)) : base.concat(pool(ctx).filter((p) => p.id !== (ctx && ctx.base) && (!companies || !companies.length || companies.includes(p.co))));
    const withText = list.filter((p) => hasText(p.id)), groups = new Map(); let hit = 0;
    for (const p of withText) {
      const r = searchDoc(p.id, terms, { all: match === "all", per: Math.min(per, 4), chars }); if (!r) continue; hit++;
      for (const x of r.passages) { const k = squash(x.text); if (!groups.has(k)) groups.set(k, { x, list: [] }); if (!groups.get(k).list.includes(p)) groups.get(k).list.push(p); }
    }
    // 依字數裝滿就停（不切斷 JSON）；用 offset 看後面的
    const rows = [], all = [...groups.values()], refs = new Set(); let n = 0;
    for (const g of all.slice(offset)) { const row = { products: byCompany(g.list), ...(g.x.article ? { article: g.x.article } : {}), text: g.x.text }; n += JSON.stringify(row).length + 1; if (n > 10500) break; rows.push(row); g.list.forEach((p) => refs.add(p.id)); }
    if (ctx && ctx.filter) refs.forEach((id) => ctx.filter.ok.add(id));   // 小助手：條件寫在條款裡（宣告利率保底…），搜過的也算篩過（api/_agent/operate.js）
    return { total: hit, without: withText.length - hit, no_clause: list.length - withText.length, passages: rows, ...(offset + rows.length < all.length ? { next_offset: offset + rows.length, left: all.length - offset - rows.length } : {}), refs: [...refs] };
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
