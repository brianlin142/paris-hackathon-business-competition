/* api/_agent/operate.js — 小助手（F67）給 agent 的準備：句子裡有挑選條件（保本、不收費用、成數最高…）時，開比較表的商品一定要先用比較表欄位篩過。
 *   prepareOperate(request) → runAgent 的參數 { ctx }。ctx.filter：{ ok:Set 篩過的編號, desc }；list_candidates 篩了就記進去，ui_action 的 open_compare、add_products 檢查。
 *   模型有時只照公司、險種拿最像的幾張，沒有條件的商品就混進去了（2026-12-14 實測），所以由程式擋。
 *   問某段時間新出的（今年新出的、去年新上市的，F66）：ctx.launch：{ ok:Set 用備查年月篩過的編號, named:Set 使用者點名的商品 }；
 *   list_candidates、find_products 帶 launched_from／launched_to 篩了就記進 ok，開比較表只能放 ok 或 named 裡的（2026-12-15：原本只靠 skill 提示）。
 *   使用者正在看的畫面（page，F66）：{ tab:"ins"|"funds"|"dev", ids:[表上的商品], none?:[表格最下面「條款未載明（n）」收起來的欄位名稱], base?:商品開發草稿的起點, ask?:問問題 }。
 *   pageNote(page) 寫成一段「畫面」說明接在問題後面（「這張表」「表上」指的是哪幾張）；ask 時先跑一次 compare_table（prefetch），問費用再加 fee_cost，模型一輪就能回答。
 *   商品開發分頁另外收 type、premium、currency、r、hold、edited；ctx.page 給 market_position 用。草稿的修改（patch，F132）照 R24：白名單有可用的供應商、又沒有個資時，
 *   去識別化後只走白名單（out.mask、out.route），ctx.draft 給 draft_impact，畫面說明列出改了哪幾項（原版 → 草稿），問改動的影響（CHANGE_Q）先跑 draft_impact；
 *   白名單沒有可用的供應商時修改不送模型：問改動的影響就由程式直接回答（out.direct ＝ impactAnswer(問題, 草稿)：第一句回答問的那件事，再說理由，沒問的不寫；api/agent.js 不呼叫模型），其他問題照舊只說「草稿改過了」。
 *   表上有草案欄（F127，page.drafts：[{ name, base, changes:[{ field, from, to }] }]）：草案是使用者自己設計的方案，畫面說明寫明不是市場商品、不可放進市場統計；
 *   送模型前照 F102 去識別化（api/_agent/mask.js，草案名稱也當代號登記）、只走白名單供應商（R24，api/_agent/dev.js 的 routeFor）；白名單沒有可用的模型或含個資時，草案不送。
 *   問數字怎麼來的（HOW_Q）：比較表上問到某一列 → 先跑 table_cell；商品開發分頁問市場位置（DEV_Q）→ 先跑 market_position；對得到算法名稱 → 先跑 number_method。
 *   問比較表某一格的事實也一律問模型（2026-12-20 使用者要求：回答都要經過模型；F165 的程式快答已刪除）。
 *   問條款、說明書寫什麼（api/_rag/plan.js 的 docsPrefetch）→ 先跑 search_docs，範圍是表上的商品（商品開發分頁是草稿的起點；問題點名的優先）。 */
import "../../js/compare-core.js";
import { site, docs } from "./data.js";
import { methodsIn, fieldOf, changesOf, impactAnswer, yearIn } from "../../agent/tools/numbers.js";
import { makeMask, pii } from "./mask.js";
import { routeFor } from "./dev.js";
import { docsPrefetch } from "../_rag/plan.js";

// 商品名稱的專名（同 js/assistant.js 的 coreOf）：「法商法國巴黎人壽豐祿人生外幣變額年金保險(乙型)」→「豐祿人生」
const coreOf = (n) => String(n || "").replace(/^(法商)?.{2,6}人壽/, "").replace(/^(外幣計價|新臺幣計價|美元|外幣)+/, "").split(/外幣|美元|澳幣|新臺幣|台幣|變額|萬能|利率變動|分紅|不分紅|年金|終身|壽險|保險|定期|[(（－–-]/)[0];
/** 問的是某段時間新出的商品（不是「今年的宣告利率」這種） */
export const LAUNCH_WORDS = /(今年|去年|前年|明年|上半年|下半年|\d{4}\s*年|最近|近期|這\s*\d*\s*個?月).{0,10}(新出|上市|推出|核准|新商品|新的)|新出的|新上市|新推出|剛推出/;
/** 句子裡點名的商品編號 */
export const namedIn = (request) => new Set(site().products.filter((p) => { const c = coreOf(p.name); return c.length >= 3 && String(request || "").includes(c); }).map((p) => p.id));
const ID = /^P\d{2,5}$/, FEE_Q = /費|便宜|貴|成本|划算|收回|吃掉|扣/;
// 問數字怎麼來的；商品開發分頁問市場位置
const HOW_Q = /怎麼(算|來|計算|得|會)|算出|算法|公式|計算方式|依據|根據什麼|從哪|哪裡來|哪來|什麼意思|代表什麼|是什麼|為什麼|為何|負的|負值|負數|-\s*\d/;
const DEV_Q = /全距|市場位置|最低|最高|中位數|中間一半|高於|低於|相同|費用率|持有成本|無法試算|幾個系列/;
// 商品開發分頁問草稿改動的影響（F132）
const CHANGE_Q = /改|影響|草稿|草案|這樣|調整|變動|差別|差多少|會怎樣|好不好|問題|風險|取捨|代價|值得|結果/;
// 問比較表某一格的事實（借款成數、第幾年解約費率、免費轉換幾次、有沒有長照…）：先跑 table_cell 給模型那一格與條款原文（2026-12-20：回答一律由模型寫，程式只備資料）
const FACT_ROWS = [
  { key: "gmdb_fee", re: /身故保證費|保證費用|GMDB\s*費/i },
  { key: "min_guarantee", re: /最低身故保證|保證最低身故|身故保證|身故.{0,4}保本/, not: /費/ },
  { key: "loan_ratio", re: /保(?:險)?單借款|借款成數|質借|借(?:多少|幾成|到)/, not: /利率|利息/ },
  { key: "surrender_schedule", re: /解約費(?:用)?率?|(?:解約|退保).{0,8}(?:扣|收|費)/, not: /部分提領/ },
  { key: "withdrawal", re: /部分提領|部份提領|提領.{0,4}(?:費|手續)/ },
  { key: "switch_fee", re: /(?:投資標的|標的|基金)轉換|換(?:基金|標的)|免費轉換/, not: /保單轉換|契約轉換|幣別/ },
  { key: "front_fee", re: /保費費用|前置費用?|前收費用?|附加費用/ },
  { key: "account_fee", re: /帳戶管理費|保單管理費/ },
  { key: "maint_fee", re: /保單維護費|維護費/ },
  { key: "topup", re: /追加|增額保(?:險)?費|超額保(?:險)?費/ },
  { key: "min_amount", re: /最低(?:保費|保額|投保|保險費)|保(?:險)?費下限|起投/ },
  { key: "issue_age", re: /投保年齡|承保年齡|幾歲.{0,4}(?:可以|能)?(?:買|投保)/ },
  { key: "annuity_min_accum", re: /年金累積期間|累積期|最(?:快|早).{0,8}(?:開始)?領(?:年金|錢)|(?:放|等).{0,4}幾年.{0,8}領/ },
  { key: "annuity_age", re: /年金化年齡|年金給付開始日|最晚.{0,6}(?:開始)?領年金|年金化/, not: /累積期|最快|最早/ },
  { key: "annuity_max_age", re: /最高給付年齡|領到幾歲|領到.{0,3}(?:多老|幾歲)/, not: /開始日|開始領|年金化/ },
  { key: "annuity_guarantee", re: /保證期間|保證期|保證領/ },
  { key: "coverage", re: /長照|長期照|重大疾病|重疾|特定傷病|豁免|失能|住院|醫療|手術|癌/ },
];
const factRow = (q) => (FACT_ROWS.find((f) => f.re.test(q) && !(f.not && f.not.test(q))) || {}).key || null;
/** 問題裡提到比較表的哪一列（最長的列名優先） */
function rowIn(q, ids) {
  try {
    const t = globalThis.CompareCore.build(site().products, ids, { meta: site().meta, docs: docs() }), n = (x) => String(x).normalize("NFKC").replace(/\s/g, ""), s = n(q);
    return t.groups.flatMap((g) => g.rows.map((r) => String(r.label))).filter((l) => n(l).length >= 2 && s.includes(n(l))).sort((a, b) => b.length - a.length)[0] || null;
  } catch { return null; }
}
/** 商品開發分頁草稿的修改（F132）：要是物件、不太大、套得上起點；不合格就不收 */
function patchOf(page, base) {
  const p = page.patch;
  if (!p || typeof p !== "object" || Array.isArray(p) || !Object.keys(p).length || JSON.stringify(p).length > 20000) return {};
  try { changesOf({ type: page.type || "VA", base_id: base, patch: p }); return { patch: p }; } catch { return {}; }
}
/** 前端送來的畫面資訊：只收認得的商品編號（最多 10 張），其他丟掉 */
export function cleanPage(page) {
  if (!page || typeof page !== "object") return null;
  const have = new Set(site().products.map((p) => p.id));
  const ids = (Array.isArray(page.ids) ? page.ids : []).filter((x) => typeof x === "string" && ID.test(x) && have.has(x)).slice(0, 10);
  const tab = ["ins", "funds", "dev"].includes(page.tab) ? page.tab : null, base = typeof page.base === "string" && have.has(page.base) ? page.base : null;
  const none = (Array.isArray(page.none) ? page.none : []).filter((x) => typeof x === "string" && x.length <= 40).slice(0, 40);
  // 商品開發分頁：只收險種、試算保費與幣別、試算條件（投資報酬率 r、持有年數 hold，F124）、改過沒有（草稿的修改不送：R24 草稿只走白名單供應商）
  const dev = tab === "dev" ? { ...(["VA", "VUL", "VL"].includes(page.type) ? { type: page.type } : {}), ...(Number.isFinite(page.premium) && page.premium >= 1000 && page.premium <= 1e10 ? { premium: page.premium } : {}), ...(["TWD", "USD", "EUR", "AUD", "JPY", "CNY"].includes(page.currency) ? { currency: page.currency } : {}), ...(Number.isFinite(page.r) && page.r >= -0.5 && page.r <= 0.5 ? { r: page.r } : {}), ...(Number.isInteger(page.hold) && page.hold >= 1 && page.hold <= 10 ? { hold: page.hold } : {}), ...(page.edited === true ? { edited: true } : {}), ...(page.edited === true ? patchOf(page, base) : {}) } : {};
  const str = (x, n) => (typeof x === "string" ? x.slice(0, n) : x == null ? "" : String(x).slice(0, n));
  const drafts = tab === "ins" && Array.isArray(page.drafts) ? page.drafts.filter((d) => d && typeof d === "object" && typeof d.name === "string" && Array.isArray(d.changes)).slice(0, 9)
    .map((d) => ({ name: str(d.name, 40), base: typeof d.base === "string" && have.has(d.base) ? d.base : null, changes: d.changes.filter((c) => c && typeof c.field === "string").slice(0, 30).map((c) => ({ field: str(c.field, 40), from: str(c.from, 80), to: str(c.to, 80) })) })) : [];
  return tab || ids.length || base ? { tab, ids, base, ask: page.ask === true, ...(none.length ? { none } : {}), ...dev, ...(drafts.length ? { drafts } : {}) } : null;
}
/** 草案欄的說明（F127）：草案不是市場上的商品 */
function draftNote(page) {
  if (!page.drafts || !page.drafts.length) return "";
  const one = (d) => `「${d.name}」（原版 ${d.base ? nameOf(d.base) : "表上第一張"}）：${d.changes.length ? d.changes.map((c) => `${c.field} ${c.from || "—"} → ${c.to}`).join("；") : "沒有改過的欄位"}`;
  return `\n表上另有 ${page.drafts.length} 欄草案，是使用者自己設計的方案，不是市場上的商品：不可當成市場商品描述，不可放進市場統計、排名或「市場上有幾張」的計算。草案沒改的欄位沿用原版。${page.drafts.map(one).join("\n")}`;
}
const nameOf = (id) => { const p = site().products.find((x) => x.id === id); return p ? `${id} ${globalThis.CompareCore.coName(p.co)} ${p.name}` : id; };
/** 畫面說明（資料，不是指令） */
export function pageNote(page) {
  if (!page) return "";
  if (page.tab === "dev") return `\n\n（畫面）使用者在比較表的「商品開發」分頁${page.base ? `，草稿以 ${nameOf(page.base)} 為起點` : `，草稿是空白的${page.type ? `（${{ VA: "變額年金", VUL: "變額萬能", VL: "變額壽險" }[page.type]}）` : ""}`}${page.premium ? `，試算保費 ${page.currency || "TWD"} ${page.premium.toLocaleString("en-US")}` : ""}${page.r != null || page.hold != null ? `，試算條件：投資報酬率 ${+((page.r || 0) * 100).toFixed(4)}%、持有 ${page.hold || 10} 年後解約` : ""}${page.changes ? `；草稿跟原版比改了 ${page.changes.length} 項：${page.changes.map((c) => `${c.label} ${c.from} → ${c.to}`).join("；")}。問改動的影響先看 draft_impact` : page.edited ? "；草稿改過了（改了什麼不會送來）" : ""}。畫面上「市場位置」那一欄的數字用 market_position 查。`;
  if (!page.ids.length) return "";
  const none = page.none ? `表格最下面收起來的一列「條款未載明（${page.none.length}）」：表上每一張的文件都沒寫的 ${page.none.length} 個欄位（${page.none.join("、")}），點開才看得到；它不屬於上面任何一組。` : "";
  return `\n\n（畫面）使用者正在看比較表，表上 ${page.ids.length} 張（第一張是基準）：${page.ids.map(nameOf).join("；")}。使用者說「這張表」「表上」「這幾張」「它們」就是指這些；問題沒點名商品時，就回答這幾張。${none}${draftNote(page)}`;
}
export const prepareOperate = (request, page) => {
  const ctx = {}, pg = cleanPage(page), out = {};
  if (globalThis.CompareCore.hasCondition(request)) ctx.filter = { ok: new Set() };
  if (LAUNCH_WORDS.test(String(request || ""))) ctx.launch = { ok: new Set(), named: namedIn(request) };
  if (Object.keys(ctx).length) out.ctx = ctx;
  const pre = [], q = String(request || "");
  if (pg && pg.drafts) {   // 草案（F127、R24）：去識別化＋白名單供應商；做不到就不送草案
    const route = routeFor().route, text = JSON.stringify(pg.drafts);
    if (route.length && !pii(text)) { out.mask = makeMask({ products: site().products, terms: pg.drafts.map((d) => d.name).filter((n) => !/^草案[A-Z]+$/.test(n)) }); out.route = route; }
    else delete pg.drafts;
  }
  if (pg && pg.patch) {   // 草稿的修改（F132、R24）：去識別化＋白名單供應商；做不到就不送，問改動的影響由程式直接回答
    const route = routeFor().route, draft = { type: pg.type || (pg.base ? null : "VA"), base_id: pg.base, patch: pg.patch, scenario: { premium: pg.premium, currency: pg.currency, r: pg.r, hold: pg.hold } };
    if (route.length && !pii(JSON.stringify(pg.patch))) { out.mask = makeMask({ products: site().products }); out.route = route; (out.ctx = out.ctx || {}).draft = draft; pg.changes = changesOf(draft); }
    else if (pg.ask && CHANGE_Q.test(q)) out.direct = impactAnswer(q, draft);   // 第一句回答問的事（第 5 年解約少付多少、借款成數排第幾…），再說理由，沒問的不寫
    delete pg.patch;
  }
  if (pg) {
    out.request = q + pageNote(pg);
    (out.ctx = out.ctx || {}).page = pg;
    if (pg.ask && pg.tab !== "dev" && pg.ids.length >= 2) {
      pre.push({ tool: "compare_table", args: { ids: pg.ids } }, ...(FEE_Q.test(q.replace(/(已繳|累計|應繳|躉繳|追加)?保費(?!費用)/g, "")) ? [{ tool: "fee_cost", args: { ids: pg.ids } }] : []));   // 問費用：連每年持有成本試算一起算好（非投資型沒有結果，會略過）
      const row = HOW_Q.test(q) && rowIn(q, pg.ids); if (row) pre.push({ tool: "table_cell", args: { ids: pg.ids, field: row } });   // 問某一列的數字怎麼來的
    }
    if (pg.ask && pg.changes && CHANGE_Q.test(q)) pre.push({ tool: "draft_impact", args: yearIn(q) ? { year: yearIn(q) } : {} });
    if (pg.ask && pg.tab === "dev" && DEV_Q.test(q)) { const f = fieldOf(q); pre.push({ tool: "market_position", args: { field: f ? f.key : "riy10" } }); }
  }
  const factIds = pg ? (pg.tab === "dev" || !pg.ask ? [] : pg.ids) : [...namedIn(q)].slice(0, 10), fact = factIds.length && !(out.ctx && out.ctx.launch) ? factRow(q) : null;
  if (fact && !pre.some((x) => x.tool === "table_cell")) pre.push({ tool: "table_cell", args: { ids: factIds, field: fact } });
  if ((!pg || pg.ask) && HOW_Q.test(q) && methodsIn(q).length) pre.push({ tool: "number_method", args: { name: q.slice(0, 200) } });   // 問「怎麼算的」：算法先查好
  // 問條款、說明書寫什麼（「有沒有豁免保費」「保單借款可以借幾次」）：先照表上的商品找好原文段落（2026-12-18；原本要模型自己決定查不查）
  const docsAt = pg ? (pg.tab === "dev" ? (pg.base ? [pg.base] : []) : pg.ids) : [], docSteps = (!pg || pg.ask) && !out.direct && !(out.ctx && out.ctx.launch) ? docsPrefetch(q, docsAt) : [];
  pre.push(...docSteps);
  if (pre.length) { out.prefetch = pre; out.prefetchNote = "這是程式算好的資料（使用者眼前的畫面、算法" + (fact ? "；table_cell 是比較表那一格，數字已逐格對過條款，source.excerpt 是條款原文：回答照條款的寫法說，出處寫商品編號，不要說「比較表」「這格」" : "") + "）" + (docSteps.length ? "，search_docs 是照這個問題先找好的條款、說明書原文（只是最相關的幾段：條款內容以原文為準，沒找到的不能說「沒有」）" : "") + "；夠回答就直接回答，不夠（名詞定義、條款細節、投資標的內含費用）再查。回答：第一句是結論，查一個事實 80 字內、一般問題 150 字內，商品寫簡稱"; }
  return out;
};
