/* api/_agent/similar.js — 相似商品工作台（F72）給 agent 的準備與查證。
 *   prepare({ kind, base, same, text, lang })：驗證輸入；用共用核心把勾選的條件先篩成候選範圍（agent 的工具跑不出這個範圍）；組出第一則訊息。
 *     回傳 runAgent 的參數 { request, ctx, budget, backup, finish }。
 *   finish(result, evidence)：程式查證（R13）——商品要在候選範圍；引用的原文要真的在那張條款裡（頁碼由程式找，不用 AI 給的）；
 *     比較內容裡的數字要在引用的原文裡；不過的不當事實顯示（status：ok、absent 條款沒寫、see 見條款、unverified 未能查證、no_clause 沒收錄全文）。 */
import "../../js/compare-core.js";
import { site, docs } from "./data.js";
import { doc, findQuote, hasText, searchDoc } from "./clauses.js";

const CC = globalThis.CompareCore;
export const BUDGET_SIMILAR = { toolCalls: 24, tokens: 400000, ms: 220000 };   // 工程預設：讀條款比一般問答多；時間留給最後寫答案（Vercel 上限 300 秒）
export const MAX_TEXT = 1000;
const LIST_MAX = 120;
const bad = (m) => Object.assign(new Error(m), { code: "bad_request" });

export function prepare(input) {
  const { kind = "insurance", base, same = [], text, lang } = input || {};
  if (!["insurance", "funds"].includes(kind)) throw bad("kind 要是 insurance 或 funds");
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
    `候選 ${r.total} ${kind === "funds" ? "檔" : "張"}${r.total > LIST_MAX ? `（下面是最接近基準的 ${LIST_MAX} 張，其他用 list_candidates、search_clauses 找得到）` : ""}：\n${r.ids.slice(0, LIST_MAX).map((id) => line(byId.get(id))).join("\n")}`,
  ].join("\n\n");
  const scope = r.ids;
  return { request, ctx: { kind, base, scope }, budget: BUDGET_SIMILAR, backup: true, finish: (res, evidence) => finish(res, { kind, base, scope, evidence: request + "\n" + (evidence || "") }) };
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
  const t = String(s || "").normalize("NFKC").replace(PCT, (_, x) => ` ${cn(x)}% `).replace(/(\d),(?=\d{3})/g, "$1").replace(/(\d+(?:\.\d+)?)\s*(萬|億)/g, (_, n, u) => String(+(Number(n) * (u === "萬" ? 1e4 : 1e8)).toFixed(4)));
  const out = (t.match(/\d+(?:\.\d+)?/g) || []).map(Number);
  for (const m of t.match(CJK) || []) out.push(cn(m));
  return out;
}
// 只查 AI 寫的阿拉伯數字與「百分之…」：國字「一」常是「一定」「一次」，不當數字
const claimed = (s) => numsOf(String(s || "").normalize("NFKC").replace(PCT, (_, x) => ` ${cn(x)}% `).replace(CJK, " "));
const numbersOk = (value, source) => { const have = new Set(numsOf(source)); return claimed(value).every((n) => have.has(n)); };

// 列名本身的關鍵詞也要查（「自動撥回機制」→ 撥回）：模型給的說法可能太窄
const GENERIC = /自動|機制|條件|方式|規則|規定|期限|期間|費用|費率|比例|金額|上限|下限|門檻|處理|程序|影響|給付|主動|最高|最低|次數|時點|範圍|有無|[^\p{Script=Han}]+/gu;
export const labelTerms = (label) => String(label || "").normalize("NFKC").split(GENERIC).filter((x) => x && x.length >= 2);
const NONE = /^(無|沒有|未提及|未載明|條款未載明|條款沒寫|none|no|n\/a|not (stated|mentioned|specified))[。.]?$/i;
export function finish(res, { kind, base, scope, evidence }) {
  const arr = (x) => (Array.isArray(x) ? x.filter((y) => y && typeof y === "object") : []);
  if (!res || !Array.isArray(res.picks)) return { result: { understood: "", not_found: true, failed: true, picks: [], rows: [] }, check: { ok: false, flagged: [{ problem: "模型沒有照格式回答" }] } };   // 重寫一次還是不對
  const inScope = new Set(scope), seen = new Set(), flagged = [];
  const picks = [];
  for (const x of arr(res.picks).slice(0, 9)) {
    if (!inScope.has(x.id) || seen.has(x.id)) { if (!seen.has(x.id) && x.id !== base) flagged.push({ id: x.id, problem: "不在候選範圍" }); continue; }
    seen.add(x.id);
    const q = kind === "funds" ? null : x.quote && findQuote(x.id, x.quote);
    if (x.quote && !q && kind !== "funds") flagged.push({ id: x.id, problem: "引用的原文不在條款裡" });
    const ok = numbersOk(x.reason, `${x.quote && q ? x.quote : ""}\n${evidence}`);
    if (!ok) flagged.push({ id: x.id, problem: "理由的數字查不到" });
    picks.push({ id: x.id, reason: String(x.reason || ""), ...(q ? { quote: String(x.quote).trim(), page: q.page } : {}), ...(ok ? {} : { number_unverified: true }) });
  }
  const ids = [base].concat(picks.map((x) => x.id)), rows = [];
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
        if (!gone) flagged.push({ id, problem: `「${r.label}」說條款沒寫，但沒有查證過` });
        continue;
      }
      const q = c.quote && findQuote(id, c.quote);
      if (!q) { cells[id] = { status: "unverified" }; flagged.push({ id, problem: `「${r.label}」引用的原文不在條款裡` }); continue; }
      const ok = numbersOk(value, c.quote);
      if (!ok) flagged.push({ id, problem: `「${r.label}」的數字不在引用的原文裡` });
      cells[id] = { status: ok ? "ok" : "see", ...(ok ? { value } : {}), quote: String(c.quote).trim(), page: q.page };
    }
    if (Object.values(cells).some((c) => c.status === "ok" || c.status === "see")) rows.push({ label: String(r.label || "").trim().slice(0, 20), cells });
  }
  return { result: { understood: String(res.understood || ""), not_found: !picks.length, picks, rows, ...(res.incomplete ? { incomplete: res.incomplete } : {}) }, check: { ok: !flagged.length, flagged } };
}
