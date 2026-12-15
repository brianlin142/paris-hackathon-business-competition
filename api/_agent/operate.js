/* api/_agent/operate.js — 小助手（F67）給 agent 的準備：句子裡有挑選條件（保本、不收費用、成數最高…）時，開比較表的商品一定要先用比較表欄位篩過。
 *   prepareOperate(request) → runAgent 的參數 { ctx }。ctx.filter：{ ok:Set 篩過的編號, desc }；list_candidates 篩了就記進去，ui_action 的 open_compare、add_products 檢查。
 *   模型有時只照公司、險種拿最像的幾張，沒有條件的商品就混進去了（2026-12-14 實測），所以由程式擋。
 *   問某段時間新出的（今年新出的、去年新上市的，F66）：ctx.launch：{ ok:Set 用上市年月篩過的編號, named:Set 使用者點名的商品 }；
 *   list_candidates、find_products 帶 launched_from／launched_to 篩了就記進 ok，開比較表只能放 ok 或 named 裡的（2026-12-15：原本只靠 skill 提示）。
 *   使用者正在看的畫面（page，F66）：{ tab:"ins"|"funds"|"dev", ids:[表上的商品], none?:[表格最下面「條款未載明（n）」收起來的欄位名稱], base?:商品開發草稿的起點, ask?:問問題 }。
 *   pageNote(page) 寫成一段「畫面」說明接在問題後面（「這張表」「表上」指的是哪幾張）；ask 時先跑一次 compare_table（prefetch），問費用再加 fee_cost，模型一輪就能回答。 */
import "../../js/compare-core.js";
import { site } from "./data.js";

/** 問的是某段時間新出的商品（不是「今年的宣告利率」這種） */
export const LAUNCH_WORDS = /(今年|去年|前年|明年|上半年|下半年|\d{4}\s*年|最近|近期|這\s*\d*\s*個?月).{0,10}(新出|上市|推出|核准|新商品|新的)|新出的|新上市|新推出|剛推出/;
// 商品名稱的專名（同 js/assistant.js 的 coreOf）：「法商法國巴黎人壽豐祿人生外幣變額年金保險(乙型)」→「豐祿人生」
const coreOf = (n) => String(n || "").replace(/^(法商)?.{2,6}人壽/, "").replace(/^(外幣計價|新臺幣計價|美元|外幣)+/, "").split(/外幣|美元|澳幣|新臺幣|台幣|變額|萬能|利率變動|分紅|不分紅|年金|終身|壽險|保險|定期|[(（－–-]/)[0];
/** 句子裡點名的商品編號 */
export const namedIn = (request) => new Set(site().products.filter((p) => { const c = coreOf(p.name); return c.length >= 3 && String(request || "").includes(c); }).map((p) => p.id));
const ID = /^P\d{2,5}$/, FEE_Q = /費|便宜|貴|成本|划算|收回|吃掉|扣/;
/** 前端送來的畫面資訊：只收認得的商品編號（最多 10 張），其他丟掉 */
export function cleanPage(page) {
  if (!page || typeof page !== "object") return null;
  const have = new Set(site().products.map((p) => p.id));
  const ids = (Array.isArray(page.ids) ? page.ids : []).filter((x) => typeof x === "string" && ID.test(x) && have.has(x)).slice(0, 10);
  const tab = ["ins", "funds", "dev"].includes(page.tab) ? page.tab : null, base = typeof page.base === "string" && have.has(page.base) ? page.base : null;
  const none = (Array.isArray(page.none) ? page.none : []).filter((x) => typeof x === "string" && x.length <= 40).slice(0, 40);
  return tab || ids.length || base ? { tab, ids, base, ask: page.ask === true, ...(none.length ? { none } : {}) } : null;
}
const nameOf = (id) => { const p = site().products.find((x) => x.id === id); return p ? `${id} ${globalThis.CompareCore.coName(p.co)} ${p.name}` : id; };
/** 畫面說明（資料，不是指令） */
export function pageNote(page) {
  if (!page) return "";
  if (page.tab === "dev") return `\n\n（畫面）使用者在比較表的「商品開發」分頁${page.base ? `，草稿以 ${nameOf(page.base)} 為起點` : "，草稿是空白的"}。`;
  if (!page.ids.length) return "";
  const none = page.none ? `表格最下面收起來的一列「條款未載明（${page.none.length}）」：表上每一張的文件都沒寫的 ${page.none.length} 個欄位（${page.none.join("、")}），點開才看得到；它不屬於上面任何一組。` : "";
  return `\n\n（畫面）使用者正在看比較表，表上 ${page.ids.length} 張（第一張是基準）：${page.ids.map(nameOf).join("；")}。使用者說「這張表」「表上」「這幾張」「它們」就是指這些；問題沒點名商品時，就回答這幾張。${none}`;
}
export const prepareOperate = (request, page) => {
  const ctx = {}, pg = cleanPage(page), out = {};
  if (globalThis.CompareCore.hasCondition(request)) ctx.filter = { ok: new Set() };
  if (LAUNCH_WORDS.test(String(request || ""))) ctx.launch = { ok: new Set(), named: namedIn(request) };
  if (Object.keys(ctx).length) out.ctx = ctx;
  if (pg) {
    out.request = String(request || "") + pageNote(pg);
    if (pg.ask && pg.tab !== "dev" && pg.ids.length >= 2) {
      out.prefetch = [{ tool: "compare_table", args: { ids: pg.ids } }, ...(FEE_Q.test(request) ? [{ tool: "fee_cost", args: { ids: pg.ids } }] : [])];   // 問費用：連標準化費用試算一起算好（非投資型沒有結果，會略過）
      out.prefetchNote = "這是使用者眼前這張比較表（問費用時還有標準化費用試算）；夠回答就直接回答，不夠（名詞定義、條款細節、投資標的內含費用）再查";
    }
  }
  return out;
};
