/* agent/tools/compare.js — 比較表與操作網站的工具（F67，全部唯讀）。
 *   compare_table：呼叫共用核心 js/compare-core.js（F58），跟網頁、匯出同一份數字；2–10 張。
 *   similar_products：依要跟基準相同的屬性（F72，CompareCore.sameAs）或險種、幣別、公司找商品。
 *   投資標的 16 檔模擬資料停用（F113）：kind=funds、T01–T16 一律回錯，不會出現在回答裡。真實標的在保險商品表的「投資標的」組（F111）。
 *   fee_cost：投資型商品的每年持有成本試算（跟商品開發分頁同一套 js/position-core.js costOf()），再把每項收費各吃掉多少拆開（小助手回答「是真的便宜，還是錢從別的地方收回來」）。
 *   ui_action：操作網站的動作（開比較表、加入／移除、只看差異、字體、投影、匯出、換頁）。只回傳動作描述（ui_action 欄位），
 *              執行迴圈收進 final.actions，由前端照做；只改網址參數與設定，不改資料（R14），所以算唯讀。 */
import "../../js/decimal-rules.js";
import "../../js/compare-core.js";
import { site, docs } from "../../api/_agent/data.js";
import { market, PC } from "../../api/_agent/position.js";

const CC = globalThis.CompareCore;
const products = () => site().products;
const exists = (id) => products().some((p) => p.id === id);
const NO_MOCK = { error: "投資標的的模擬資料已停用（F113）", refs: [] };
const SAME = CC.ATTR_KEYS.map((a) => `${a.key} ${a.label}`).join("、");   // 可以要求相同的屬性，跟工作台同一份（F72）
const err = (e) => ({ error: e.message || String(e), refs: [] });

export const compare_table = {
  name: "compare_table", readOnly: true, maxChars: 16000,
  description: "產生比較表（2–10 張，程式算的；只給 1 張＝那張商品的完整規格；跟網頁上的比較表同一份數字）。列照險種出現：同一險種＝共通欄位＋該險種專屬欄位（投資型有帳戶價值比、保費費用、帳戶管理費、保單維護費、保險成本、解約費率、部分提領、身故保障、年金化…），不同險種混在一起＝共通欄位＋資金效率與風險。值都是條款、商品說明書、官網公告印出來的；「條款未載明」＝文件沒寫或兩份文件不一致，不要猜；「無」＝文件寫明不收或不提供；「未提供」＝查過完整文件，沒有這一項給付或選擇權；「不適用」＝這個險種沒有這個欄位；not_stated_for_all 是每張都沒載明的欄位。可選 rounding_mode（company 依各公司慣例，預設；unified 統一基準）。",
  schema: { type: "object", additionalProperties: false, required: ["ids"], properties: {
    ids: { type: "array", minItems: 1, maxItems: CC.MAX, items: { type: "string" } }, rounding_mode: { type: "string", enum: ["company", "unified"] } } },
  run({ ids, kind = "insurance", rounding_mode }) {
    try {
      if (kind === "funds") return NO_MOCK;
      const one = new Set(ids).size === 1;   // 一張：那張商品的完整規格（簡介用，2026-12-20）；每張都一樣才隱藏的列也留著
      const t = CC.build(products(), ids, { meta: site().meta, docs: docs(), roundingMode: rounding_mode, ...(one ? { min: 1, keepSame: true } : {}) });
      return { table: CC.compact(t), refs: t.products.map((p) => p.id) };
    } catch (e) { return err(e); }
  },
};

export const similar_products = {
  name: "similar_products", readOnly: true,
  description: `找同類商品放進比較表。給 base（基準商品編號，通常是法巴的那張）時，same 是要跟基準相同的屬性（${SAME}；那張商品沒有資料的不能用；省略＝險種、細類、幣別）；沒有 base 時用 line（inv、par、mort、usd）、currency（TWD 或 FX 外幣）、companies（公司代碼）篩選。回傳商品編號（基準或法巴排第一）。`,
  schema: { type: "object", additionalProperties: false, properties: {
    base: { type: "string" }, same: { type: "array", maxItems: CC.ATTR_KEYS.length, items: { type: "string" } }, line: { type: "string", enum: Object.keys(CC.LINES) }, currency: { type: "string", enum: ["TWD", "FX"] },
    companies: { type: "array", items: { type: "string" } }, limit: { type: "integer", minimum: 2, maximum: CC.MAX } } },
  run({ base, same, line, currency, companies, limit = 8, kind }) {
    try {
      if (kind === "funds" || /^T\d+$/.test(base || "")) return NO_MOCK;
      let r;
      if (base && same) {
        const x = CC.sameAs(products(), { base, same, docs: docs() }), co = new Map(products().map((p) => [p.id, p.co]));
        r = { rule: { text: x.text }, base_id: x.base_id, total: x.total, ids: [x.base_id].concat(companies && companies.length ? x.ids.filter((id) => companies.includes(co.get(id))) : x.picked).slice(0, limit) };
      } else r = CC.similar(products(), { base, rule: base ? undefined : { name: "條件篩選", criteria: { line: line || null, cur: currency || null, company: companies && companies.length ? companies : null } }, companies: base ? companies : null, limit });
      const rows = r.ids.map((id) => products().find((p) => p.id === id)).map((p) => ({ id: p.id, company: CC.coName(p.co), name: p.name, line: p.line, currency: p.cur }));
      return { criteria: r.rule.text, base_id: r.base_id, total: r.total, ids: r.ids, products: rows, refs: r.ids.slice() };
    } catch (e) { return err(e); }
  },
};

const ACTIONS = {
  open_compare: "打開比較表（ids 2–10 張）",
  add_products: "在目前的比較表加入商品（ids）",
  remove_products: "從目前的比較表移除商品（ids 或 company 公司代碼）",
  only_diff: "只看有差異的欄位（value on／off）",
  font: "字體大小（value：s 小、m 中、l 大、xl 投影）",
  projection: "投影模式（value on／off）",
  export: "匯出（format：xlsx 或 pdf；保險商品比較表的 xlsx 就是精算用那份 Excel，跟匯出視窗的「匯出 Excel」一樣；使用者說要給精算、長表時用 actuarial（精算用 Excel），說要 CSV 時用 csv；fields：使用者說只要某些欄位或分組時，照他的說法寫，例如 [\"利率\"]、[\"客戶結果\"]，程式對到比較表的欄位）",
  go: "換頁（page：home、intel、regs、market、products、companies、assistant、chartlab、library、collab）",
};
const PAGES = ["home", "intel", "regs", "market", "products", "companies", "assistant", "chartlab", "library", "collab", "watch", "account"];
// 標準化試算拆項：只留一項收費時每年吃掉幾個百分點（各項之間會互相影響，加起來約等於全部）
const PARTS = [["load", "保費費用", (f, x) => (f.load_pct = x.load_pct)], ["acct", "帳戶管理費", (f, x) => (f.acct_by_year = x.acct_by_year)], ["maint", "保單維護費", (f, x) => (f.fixed_by_year = x.fixed_by_year)],
  ["surrender", "解約費用", (f, x) => (f.surrender_by_year = x.surrender_by_year)]];
const pct2 = (x) => (x == null ? null : +(x * 100).toFixed(2));
const riyPct = (riy) => riy && Object.fromEntries(Object.entries(riy).map(([y, v]) => [`持有${y}年`, pct2(v)]));   // 持有 N 年、平均每年吃掉幾 %（不是第 N 年收的費率：模型曾把它讀成「收到第 10 年」）
// 商品簡稱：「豐祿人生外幣變額年金保險(乙型)」→「豐祿人生(乙型)」（回答裡寫這個，不寫公司全名）
const shortOf = (p) => String(p.short || p.name).replace(/(外幣|美元|新臺幣|台幣)?(變額|利率變動型)?(年金|萬能壽|壽|終身壽)?(保險)?/g, "") || p.short || p.name;
/** 一張投資型商品（market().byId 的紀錄）的標準化試算，加上拆項 parts（只收那一項時的每年持有成本；加值給付是全部減掉沒有加值給付）。
 *  sc：{ premium, currency, fx }。商品開發分頁的市場位置（agent/tools/numbers.js）也用這個，數字跟畫面同一套 */
export function costParts(r, sc) {
  const P = PC(), Cost = globalThis.PositionCost, c = P.recordCost(r, sc);
  if (!c.computable) return c;
  const inp = P.feeInput(r.fees || {}, P.val(r.cells.surrender_by_year), c.premium, c.currency, r.hold).input, zero = { premium: inp.premium, load_pct: 0, load_installments: inp.load_installments, acct_by_year: [0], fixed_by_year: [0], surrender_by_year: [0], bonus: [] };
  const o = { N: P.CONFIG.riy.N, curve: P.CONFIG.riy.curve }, parts = {};
  for (const [, label, put] of PARTS) { const f = Object.assign({}, zero); put(f, inp); const x = Cost.cost(f, o); if (!x.riy) parts[label] = "扣到失效"; else if (Object.values(x.riy).some((v) => Math.abs(v) > 1e-9)) parts[label] = riyPct(x.riy); }
  if ((inp.bonus || []).length) { const all = Cost.cost(inp, o), no = Cost.cost(Object.assign({}, inp, { bonus: [] }), o); if (all.riy && no.riy) parts["加值給付"] = Object.fromEntries(Object.keys(all.riy).map((y) => [`持有${y}年`, pct2(all.riy[y] - no.riy[y])])); }
  return Object.assign({}, c, { parts, input: inp });
}
export { shortOf, riyPct, pct2 };

export const fee_cost = {
  name: "fee_cost", readOnly: true, maxChars: 9000,
  description: "投資型商品的每年持有成本試算（程式算，跟商品開發分頁「每年持有成本」同一套）：躉繳一筆（預設 USD 10 萬）、帳戶 0% 報酬，持有 1／3／5／10 年後解約，平均每年被條款寫的收費吃掉幾 %（cost_per_year_pct，愈低愈便宜；是持有那麼久的平均，不是那一年收的費率）；parts 是只收那一項時的同一個數字（保費費用、帳戶管理費、保單維護費、解約費用；加值給付是負的；沒收的項目不列）。比較基準 base（預設表上第一張法巴商品）：vs_base 是程式比好的「持有幾年比基準便宜、幾年比較貴」，cheaper_than_base 是至少一種持有年數比基準便宜的商品——「比我們便宜的」照這兩個說，不要自己比。費用表不全的商品回 missing（缺哪一項）。這個試算不含：投資標的淨值內含的費用（基金經理費、類全委帳戶管理費、通路服務費）、保險成本、身故保證費用——要回答「錢從哪裡收回來」，再看 compare_table 的投資標的組（通路報酬、類全委撥回）、保障與給付組，或用 search_docs 找說明書。",
  schema: { type: "object", additionalProperties: false, required: ["ids"], properties: { ids: { type: "array", minItems: 1, maxItems: CC.MAX, items: { type: "string" } },
    premium: { type: "number", minimum: 1000 }, currency: { type: "string", enum: ["USD", "TWD", "EUR", "AUD", "JPY", "CNY"] }, base: { type: "string" } } },
  run({ ids, premium = 100000, currency = "USD", base }) {
    try {
      const m = market(), sc = { premium, currency, fx: m.fx }, out = [], refs = [];
      for (const id of ids) {
        const p = products().find((x) => x.id === id), r = m.byId.get(id);
        if (!p) { out.push({ id, error: "找不到商品" }); continue; }
        if (!r) { out.push({ id, name: p.name, error: "只有投資型商品能試算費用" }); continue; }
        refs.push(id);
        const c = costParts(r, sc);
        if (!c.computable) { out.push({ id, company: CC.coName(p.co), name: shortOf(p), missing: c.missing_labels }); continue; }
        out.push({ id, company: CC.coName(p.co), name: shortOf(p), currency: c.currency, premium: c.premium, cost_per_year_pct: riyPct(c.riy), parts: c.parts, ...(c.notes.length ? { notes: c.notes } : {}), _riy: c.riy });
      }
      // 跟基準比：每種持有年數各比一次（差不到 0.01 個百分點算一樣）
      const b = out.find((x) => x.id === base) || out.find((x) => x._riy && (products().find((p) => p.id === x.id) || {}).co === "cardif") || out.find((x) => x._riy), cheaper = [];
      for (const x of out) {
        if (!b || x === b || !x._riy) continue;
        const ys = Object.keys(b._riy).filter((y) => y in x._riy), lo = ys.filter((y) => x._riy[y] < b._riy[y] - 1e-4), hi = ys.filter((y) => x._riy[y] > b._riy[y] + 1e-4), list = (a) => a.join("、");
        x.vs_base = [lo.length && `持有 ${list(lo)} 年比${b.name}便宜`, hi.length && `持有 ${list(hi)} 年比${b.name}貴`, ys.length - lo.length - hi.length && "其他持有年數一樣"].filter(Boolean).join("；");
        if (lo.length) cheaper.push(x.id);
      }
      out.forEach((x) => delete x._riy);
      return { scenario: `躉繳 ${currency} ${premium.toLocaleString("en-US")}、帳戶 0% 報酬、第 N 年末解約`, ...(b ? { base: b.id, base_name: b.name, cheaper_than_base: cheaper } : {}), not_included: "投資標的淨值內含費用（含類全委帳戶管理費、通路服務費）、保險成本、身故保證費用、匯率變動", products: out, refs };
    } catch (e) { return err(e); }
  },
};

export const ui_action = {
  name: "ui_action", readOnly: true,
  description: "操作網站畫面（不改資料）。action：" + Object.entries(ACTIONS).map(([k, v]) => `${k}＝${v}`).join("；") + "。每個動作呼叫一次；結果會顯示給使用者看。",
  schema: { type: "object", additionalProperties: false, required: ["action"], properties: {
    action: { type: "string", enum: Object.keys(ACTIONS) }, ids: { type: "array", maxItems: CC.MAX, items: { type: "string" } }, company: { type: "string" },
    value: { type: "string", enum: ["on", "off", "s", "m", "l", "xl"] }, format: { type: "string", enum: ["xlsx", "pdf", "actuarial", "csv"] }, fields: { type: "array", maxItems: 12, items: { type: "string", maxLength: 20 } }, page: { type: "string", enum: PAGES } } },
  run(a, ctx) {
    const ids = a.ids || [], bad = ids.filter((id) => !exists(id));
    if (bad.length) return { error: "找不到商品 " + bad.join("、"), refs: [] };
    const out = ctx && ctx.filter && ["open_compare", "add_products"].includes(a.action) ? ids.filter((id) => !ctx.filter.ok.has(id)) : [];
    if (out.length) return { error: `${out.join("、")} 不在篩過的商品裡：使用者有挑選條件，先用 list_candidates 的 where 把條件篩出來（例如保本＝min_guar 有、不收解約費用＝surrender 不收）；欄位裡沒有的條件（例如宣告利率有保底）用 search_clauses 搜條款，再開符合的那幾張`, refs: [] };
    const late = ctx && ctx.launch && ["open_compare", "add_products"].includes(a.action) ? ids.filter((id) => !ctx.launch.ok.has(id) && !ctx.launch.named.has(id)) : [];
    if (late.length) return { error: `${late.join("、")} 不在依備查時間篩過的商品裡：使用者問的是某段時間新出的，先用 list_candidates（或 find_products）帶 launched_from／launched_to 篩出來，再開符合的；使用者點名的商品可以直接放`, refs: [] };
    const need = (cond, msg) => (cond ? null : { error: msg, refs: [] });
    const chk = {
      open_compare: () => need(ids.length >= CC.MIN && ids.length <= CC.MAX, `open_compare 要 ${CC.MIN}–${CC.MAX} 張`),
      add_products: () => need(ids.length >= 1, "add_products 要給 ids"),
      remove_products: () => need(ids.length || a.company, "remove_products 要給 ids 或 company"),
      only_diff: () => need(["on", "off"].includes(a.value), "only_diff 的 value 要 on 或 off"),
      projection: () => need(["on", "off"].includes(a.value), "projection 的 value 要 on 或 off"),
      font: () => need(["s", "m", "l", "xl"].includes(a.value), "font 的 value 要 s、m、l、xl"),
      export: () => need(a.format, "export 要給 format"),
      go: () => need(a.page, "go 要給 page"),
    }[a.action];
    const problem = chk && chk();
    if (problem) return problem;
    const act = Object.fromEntries(Object.entries(a).filter(([, v]) => v != null));
    if (a.action === "only_diff" || a.action === "projection") act.value = a.value === "on";
    return { ui_action: act, message: "已交給畫面執行：" + ACTIONS[a.action], refs: ids.slice() };
  },
};

export default [compare_table, similar_products, fee_cost, ui_action];
