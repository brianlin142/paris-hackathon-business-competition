/* api/_agent/similar.js — 相似商品工作台（F72）給 agent 的準備與查證。
 *   prepare({ kind, base, same, text, lang })：驗證輸入；用共用核心把勾選的條件先篩成候選範圍（agent 的工具跑不出這個範圍）；組出第一則訊息。
 *     第一則訊息帶欄位總表（這個範圍裡每個欄位有哪些值、各幾張，fields.js），並先用 F82 的檢索找好段落（prefetch），少一到兩輪來回。
 *     回傳 runAgent 的參數 { request, ctx, budget, backup, prefetch, finish }。
 *   finish(result, evidence)：程式查證（R13）——商品要在候選範圍；引用的原文要真的在那張條款裡（頁碼由程式找，不用 AI 給的）；
 *     AI 寫的 criteria（欄位條件）由程式重算一次，不符合的商品拿掉（check.dropped）；比較內容裡的數字要在引用的原文裡；不過的不當事實顯示（status：ok、absent 條款沒寫、see 見條款、unverified 未能查證、no_clause 沒收錄全文）。 */
import "../../js/compare-core.js";
import { site, docs } from "./data.js";
import { doc, findQuote, hasText, searchDoc, squash } from "./clauses.js";
import { catalog, select } from "./fields.js";
import { available, search } from "../_rag/search.js";

const CC = globalThis.CompareCore;
export const BUDGET_SIMILAR = { toolCalls: 20, tokens: 200000, ms: 220000 };   // 工程預設：讀條款比一般問答多；時間留給最後寫答案（Vercel 上限 300 秒）
export const MAX_TEXT = 1000;
const LIST_MAX = 40, NEAREST = 12;   // 候選不多就全部列出來；多的只列最接近的幾張，其他用工具篩
// 「不要國泰」拿去檢索會變成只找國泰，先拿掉；「不要按比例縮水」是需求本身，留著
const withoutCompanies = (s) => s.replace(/(?:不要|不含|不看|排除|扣掉|除了)[^，。,；;、]*/g, (m) => (CC.findCompanies(m).length || /自家|本公司|我們/.test(m) ? " " : m));
const bad = (m) => Object.assign(new Error(m), { code: "bad_request" });
const EXCLUDE = /(?:不要|不含|不看|排除|扣掉|除了)[^，。,；;、]*/g;
/** 需求裡排除的公司（「不要自家商品」→ 法巴）與只看的公司；有沒有漏的檢查不會補這些公司的商品。 */
export function companyLimits(need) {
  const s = String(need || ""), not = new Set();
  for (const m of s.match(EXCLUDE) || []) { for (const c of CC.findCompanies(m)) not.add(c); if (/自家|本公司|我們/.test(m)) not.add("cardif"); }
  const only = /只(?:看|要|找|比)/.test(s) ? CC.findCompanies(s.replace(EXCLUDE, " ")) : [];
  return { not, only: new Set(only) };
}

export function prepare(input) {
  const { kind = "insurance", base, same = [], text, lang } = input || {};
  if (kind === "funds") throw bad("投資標的的模擬資料已停用（F113）");
  if (kind !== "insurance") throw bad("kind 要是 insurance");
  if (typeof base !== "string" || !Array.isArray(same) || !same.every((x) => typeof x === "string")) throw bad("要給 base 與 same");
  const need = typeof text === "string" ? text.trim() : "";
  if (!need || need.length > MAX_TEXT) throw bad(`需求要 1–${MAX_TEXT} 字`);
  const products = site().products, r = CC.sameAs(products, { kind, base, same, docs: docs() });   // base、same 不對會丟 not_found／bad_request
  if (!r.total) throw bad("沒有符合勾選條件的商品");
  const byId = new Map((kind === "funds" ? CC.FUNDS : products).map((p) => [p.id, p])), b = byId.get(base);
  const name = (p) => (kind === "funds" ? p.name : `${CC.coName(p.co)}｜${p.short || p.name}`);
  const specs = CC.attrList(products, { kind, base, docs: docs() }).filter((a) => a.available).map((a) => `${a.label}：${a.value}`).join("；");
  const line = (p) => (kind === "funds" ? `${p.id}｜${p.name}｜${CC.FUND_TYPES[p.type]}｜${p.asset}｜${p.region}｜${p.cur}｜RR${p.risk}｜費用率 ${p.expense}%｜近 1 年 ${p.ret1y}%｜近 3 年 ${p.ret3y}%｜停利 ${p.stop == null ? "無" : p.stop + "%"}｜退佣 ${p.rebate}%`
    : `${p.id}｜${name(p)}｜${CC.LINES[p.line]}｜${p.sub}｜${CC.curClass(p.cur) === "TWD" ? "台幣" : "外幣"}｜${hasText(p.id) ? "有條款" : "沒條款"}`);
  const d = kind === "funds" ? null : doc(base);
  const request = [
    `基準${kind === "funds" ? "投資標的（模擬資料）" : "商品"}：${kind === "funds" ? line(b) : `${base}｜${name(b)}\n${specs}`}`,
    ...(d ? [`基準商品的條文目錄：${d.arts.map((a) => `${a.no} ${a.title}（p.${a.page}）`).join("、")}`] : []),
    `使用者勾選（程式已經篩過，候選都符合）：${r.text || "沒有勾選"}`,
    `使用者的需求：「${need}」`,
    ...(lang === "en" ? ["介面是英文：understood、reason、label、value 用英文寫；quote 照抄條款原文，不要翻譯。"] : []),
    `候選 ${r.total} ${kind === "funds" ? "檔" : "張"}${r.total > LIST_MAX ? `（這裡只列最接近基準的 ${NEAREST} 張，其他用工具找）` : ""}：\n${r.ids.slice(0, r.total > LIST_MAX ? NEAREST : LIST_MAX).map((id) => line(byId.get(id))).join("\n")}`,
    ...(kind === "funds" ? [] : [`欄位總表（候選在比較表上的值與張數，已核對過出處；list_candidates 的 where 用這裡的欄位代碼與值）：\n${catalog(r.ids)}`]),
  ].join("\n\n");
  const scope = r.ids;
  const q = withoutCompanies(need).trim().slice(0, 200);
  const prefetch = kind === "funds" || q.length < 2 || !available() ? [] : [{ tool: "search_docs", args: { queries: [q], k: 5 } }, ...(hasText(base) ? [{ tool: "search_docs", args: { queries: [q], ids: [base], k: 2 } }] : [])];
  return { request, ctx: { kind, base, scope }, budget: BUDGET_SIMILAR, backup: true, prefetch, prefetchNote: "只是先找好的幾段，不是全部符合的商品", finish: (res, evidence) => finish(res, { kind, base, scope, need: q, ask: need, evidence: request + "\n" + (evidence || "") }) };
}

// ---------- 數字查證：國字與阿拉伯數字視為一樣（百分之五＝5%、第三年＝第 3 年） ----------
const D = { 〇: 0, 零: 0, 一: 1, 壹: 1, 二: 2, 兩: 2, 貳: 2, 三: 3, 參: 3, 四: 4, 肆: 4, 五: 5, 伍: 5, 六: 6, 陸: 6, 七: 7, 柒: 7, 八: 8, 捌: 8, 九: 9, 玖: 9 }, U = { 十: 10, 拾: 10, 百: 100, 佰: 100, 千: 1000, 仟: 1000 };
const CJK = /[〇零一壹二兩貳三參四肆五伍六陸七柒八捌九玖十拾百佰千仟萬億]+(?:點[〇零一二三四五六七八九]+)?/g;
function cn(s) {
  const [int, dec] = s.split("點"); let total = 0, sec = 0, n = 0;
  if (/^[〇零一二三四五六七八九]{2,}$/.test(int)) total = Number([...int].map((c) => D[c]).join(""));
  else { for (const c of int) { if (c in D) n = D[c]; else if (c in U) { sec += (n || 1) * U[c]; n = 0; } else { total = (total + sec + n || 1) * (c === "萬" ? 1e4 : 1e8); sec = n = 0; } } total += sec + n; }
  return dec ? Number(total + "." + [...dec].map((c) => D[c]).join("")) : total;
}
const PCT = /百分之([〇零一二三四五六七八九十百點]+)/g;                        // 先換掉，不然「百」會被當成 100
export function numsOf(s) {
  const t = String(s || "").normalize("NFKC").replace(/○/g, "〇").replace(PCT, (_, x) => ` ${cn(x)}% `).replace(/(\d),(?=\d{3})/g, "$1").replace(/(\d+(?:\.\d+)?)\s*(萬|億)/g, (_, n, u) => String(+(Number(n) * (u === "萬" ? 1e4 : 1e8)).toFixed(4)));
  const out = (t.match(/\d+(?:\.\d+)?/g) || []).map(Number);
  for (const m of t.match(CJK) || []) out.push(cn(m));
  return out;
}
// 只查 AI 寫的阿拉伯數字與「百分之…」：國字「一」常是「一定」「一次」，不當數字
const claimed = (s) => numsOf(String(s || "").normalize("NFKC").replace(/○/g, "〇").replace(PCT, (_, x) => ` ${cn(x)}% `).replace(CJK, " "));
const numbersOk = (value, source) => { const have = new Set(numsOf(source)); return claimed(value).every((n) => have.has(n)); };

// 列名本身的關鍵詞也要查（「自動撥回機制」→ 撥回）：模型給的說法可能太窄
const GENERIC = /自動|機制|條件|方式|規則|規定|期限|期間|費用|費率|比例|金額|上限|下限|門檻|處理|程序|影響|給付|主動|最高|最低|次數|時點|範圍|有無|是否|怎麼|計算|調整|以後|之後|後|前|時|[^\p{Script=Han}]+/gu;
export const labelTerms = (label) => String(label || "").normalize("NFKC").split(GENERIC).filter((x) => x && x.length >= 2);
/** 沒過的格子 → 程式替它把那張商品的原文找出來，修正時給模型照抄（沒有原文可抄，模型只會再編一次）。一樣的段落合併，總長不超過 max 字。 */
export function hintsFor(list, need = "", max = 7000) {
  const out = new Map(); let size = 0;
  try {
    for (const { id, label, terms } of list) {
const look = (q, k) => search(q, { ids: [id], doc: "clause", k, chars: 320 }).results;
      const r = [...(need ? look(`${need} ${label}`, 1) : []), ...look([label, ...terms.join("|").split("|").slice(0, 3)].join(" "), need ? 1 : 2)];   // 用需求原話與 AI 的說法各找一次
      for (const x of r) { const k = squash(x.text); if (out.has(k)) { const h = out.get(k); if (!h.ids.includes(id)) h.ids.push(id); continue; } if (size + x.text.length > max) continue; size += x.text.length; out.set(k, { ids: [id], section: x.section, text: x.text }); }
    }
  } catch (e) { console.error("[rag]", e.message); }
  return [...out.values()].map((h) => `[${h.ids.join("、")}] ${h.section || ""}\n${h.text}`).join("\n\n");
}
// ---------- 有沒有漏：同樣的寫法 ----------
export const MAX_PICKS = 9;
const SEG = /[,，、;；:：。()（）「」『』【】\[\]0-9０-９〇零一二三四五六七八九十百第條項款之]+/;   // 條號、項款常不一樣（第十五條第一項第一款），切掉再比
const segsOf = (quote) => squash(quote).split(SEG).filter((x) => x.length >= 6);
/** 這張條款有沒有同一段話：切成片段，八成以上的字找得到就算。回傳 { at（sq 位置）} 或 null */
function sameWording(id, segs) {
  const d = doc(id); if (!d) return null;
  let have = 0, all = 0, at = -1, best = 0;
  for (const g of segs) { all += g.length; const i = d.sq.indexOf(g); if (i >= 0) { have += g.length; if (g.length > best) { best = g.length; at = i; } } }   // 原文從最長的那一片取
  return all >= 16 && have / all >= 0.8 ? { at } : null;
}
/** 挑到的商品引用的原文，範圍裡還有哪些商品也這樣寫、卻沒列出來。太常見的句子（超過 9 張）不算特徵，不查。 */
export function missedFor(picks, { scope, base, ask, skip = [] }) {
  const lim = companyLimits(ask), seen = new Set([base, ...picks.map((x) => x.id), ...skip]), co = new Map(site().products.map((p) => [p.id, p.co]));
  const pool = scope.filter((id) => !seen.has(id) && hasText(id) && !lim.not.has(co.get(id)) && (!lim.only.size || lim.only.has(co.get(id))));
  const out = new Map();
  for (const p of picks) {
    const segs = p.quote ? segsOf(p.quote) : []; if (!segs.length) continue;
    const hit = []; for (const id of pool) { const m = sameWording(id, segs); if (m) hit.push({ id, at: m.at }); if (hit.length > MAX_PICKS) break; }
    if (hit.length > MAX_PICKS) continue;
    for (const h of hit) if (!out.has(h.id)) out.set(h.id, { id: h.id, like: p.id, at: h.at });
  }
  const list = [...out.values()];
  return picks.length + list.length <= MAX_PICKS ? list : [];   // 符合的超過 9 張，本來就只挑一部分
}
const passageAt = (id, at, chars = 320) => { const d = doc(id); const a = d.map[Math.max(0, at - 70)], b = d.map[Math.min(d.sq.length - 1, at + chars)]; return d.raw.slice(a, b + 1).replace(/\s+/g, " ").trim(); };

const NONE = /^(無|沒有|未提及|未載明|條款未載明|條款沒寫|none|no|n\/a|not (stated|mentioned|specified))[。.]?$/i;
const NOT_MATCH = /(不|未)(完全)?符合.{0,4}(需求|條件|要求)|[跟與和](使用者的?)?需求.{0,8}(不同|不符|相反)/;   // AI 自己都說不符合，還是放進來湊數
export function finish(res, { kind, base, scope, evidence, need, ask }) {
  const arr = (x) => (Array.isArray(x) ? x.filter((y) => y && typeof y === "object") : []);
  if (!res || !Array.isArray(res.picks)) return { result: { understood: "", not_found: true, failed: true, picks: [], rows: [] }, check: { ok: false, flagged: [{ problem: "模型沒有照格式回答" }] } };   // 重寫一次還是不對
  const inScope = new Set(scope), seen = new Set(), flagged = [], dropped = [];
  // AI 說「照這些欄位挑」：程式重算，不符合的拿掉。欄位沒資料的，有引用到條款原文才留
  let rule = null; const c0 = kind === "funds" ? null : res.criteria;
  if (c0 && typeof c0 === "object" && ((c0.where || []).length || (c0.companies || []).length || (c0.not_companies || []).length)) {
    try { const r = select(scope, c0); rule = { ok: new Set(r.ids), unknown: new Set(r.unknown), text: r.text }; } catch (e) { flagged.push({ problem: "criteria 寫錯：" + e.message }); }
  }
  const picks = [];
  for (const x of arr(res.picks).slice(0, MAX_PICKS)) {
    if (!inScope.has(x.id) || seen.has(x.id)) { if (!seen.has(x.id) && x.id !== base) flagged.push({ id: x.id, problem: "不在候選範圍" }); continue; }
    seen.add(x.id);
    const q = kind === "funds" ? null : x.quote && findQuote(x.id, x.quote);
    if (x.quote && !q && kind !== "funds") flagged.push({ id: x.id, problem: "引用的原文不在條款裡" });
    if (rule && !rule.ok.has(x.id) && !(rule.unknown.has(x.id) && q)) { dropped.push(x.id); continue; }
    if (NOT_MATCH.test(String(x.reason || ""))) { dropped.push(x.id); continue; }
    const ok = numbersOk(x.reason, `${x.quote && q ? x.quote : ""}\n${evidence}`);
    if (!ok) flagged.push({ id: x.id, problem: "理由的數字查不到" });
    picks.push({ id: x.id, reason: String(x.reason || ""), ...(q ? { quote: String(x.quote).trim(), page: q.page } : {}), ...(ok ? {} : { number_unverified: true }) });
  }
  if (dropped.length && !picks.length) flagged.push({ problem: `挑的商品都不符合${rule ? `criteria（${rule.text}）或` : ""}使用者的需求：${dropped.join("、")}` });
  const ids = [base].concat(picks.map((x) => x.id)), rows = [], redo = [];
  for (const r of kind === "funds" ? [] : arr(res.rows).slice(0, 6)) {
    const terms = (Array.isArray(r.terms) ? r.terms : []).map(String).filter((t) => t.trim().length >= 2);
    const by = new Map(arr(r.cells).map((c) => [c.id, c])), cells = {};
    for (const id of ids) {
      const c = by.get(id);
      if (!hasText(id)) { cells[id] = { status: "no_clause" }; continue; }
      if (!c) continue;                                                        // agent 沒比這一張：畫面顯示「未比對」
      const value = String(c.value || "").trim();
      if (!value || NONE.test(value)) {                                        // 「條款沒寫」也要查證：這個性質的說法在全文裡一個都找不到才算，不然是 AI 沒讀到
        const gone = terms.length > 0 && !searchDoc(id, terms.concat(labelTerms(r.label)));
        cells[id] = { status: gone ? "absent" : "unverified" };
        if (!gone) redo.push({ id, label: String(r.label || ""), terms }), flagged.push({ id, problem: `「${r.label}」說條款沒寫，但沒有查證過` });
        continue;
      }
      const q = c.quote && findQuote(id, c.quote);
      if (!q) { cells[id] = { status: "unverified" }; redo.push({ id, label: String(r.label || ""), terms }); flagged.push({ id, problem: `「${r.label}」引用的原文不在條款裡` }); continue; }
      const ok = numbersOk(value, c.quote);
      if (!ok) redo.push({ id, label: String(r.label || ""), terms }), flagged.push({ id, problem: `「${r.label}」的數字不在引用的原文裡` });
      cells[id] = { status: ok ? "ok" : "see", ...(ok ? { value } : {}), quote: String(c.quote).trim(), page: q.page };
    }
    if (Object.values(cells).some((c) => c.status === "ok" || c.status === "see")) rows.push({ label: String(r.label || "").trim().slice(0, 20), cells });
  }
  const missed = kind === "funds" ? [] : missedFor(picks, { scope, base, ask: ask || need, skip: dropped });
  for (const m of missed) flagged.push({ id: m.id, problem: `條款跟 ${m.like} 引用的那段幾乎一樣，卻沒有列出：符合需求就加進 picks（quote 從下面原文抄，rows 也補這一張），不符合就不用加`, missed: true });
  const extra = () => missed.map((m) => `[${m.id}]（寫法同 ${m.like}）\n${passageAt(m.id, m.at)}`).join("\n\n");
  const hints = redo.length || missed.length ? { hints: () => [redo.length ? hintsFor(redo, need) : "", extra()].filter(Boolean).join("\n\n") } : {};
  return { result: { understood: String(res.understood || ""), not_found: !picks.length, picks, rows, ...(res.incomplete ? { incomplete: res.incomplete } : {}) }, check: { ok: !flagged.length, flagged, ...(dropped.length ? { dropped } : {}), ...(missed.length ? { missed: missed.map((m) => m.id) } : {}) }, ...hints };
}
