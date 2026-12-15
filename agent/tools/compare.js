/* agent/tools/compare.js — 比較表與操作網站的工具（F67，全部唯讀）。
 *   compare_table：呼叫共用核心 js/compare-core.js（F58），跟網頁、匯出同一份數字；2–10 張。
 *   similar_products：依要跟基準相同的屬性（F72，CompareCore.sameAs）或險種、幣別、公司找商品。
 *   投資標的 16 檔都是模擬資料（F76）：kind=funds 的程式留著，但不寫進工具說明與 schema，模型不會用到。
 *   ui_action：操作網站的動作（開比較表、加入／移除、只看差異、字體、投影、匯出、換頁）。只回傳動作描述（ui_action 欄位），
 *              執行迴圈收進 final.actions，由前端照做；只改網址參數與設定，不改資料（R14），所以算唯讀。 */
import "../../js/decimal-rules.js";
import "../../js/compare-core.js";
import { site, docs } from "../../api/_agent/data.js";

const CC = globalThis.CompareCore;
const products = () => site().products;
const exists = (id) => products().some((p) => p.id === id) || CC.FUNDS.some((f) => f.id === id);
const SAME = CC.ATTR_KEYS.map((a) => `${a.key} ${a.label}`).join("、");   // 可以要求相同的屬性，跟工作台同一份（F72）
const err = (e) => ({ error: e.message || String(e), refs: [] });

export const compare_table = {
  name: "compare_table", readOnly: true, maxChars: 16000,
  description: "產生比較表（2–10 張，程式算的；跟網頁上的比較表同一份數字）。列照險種出現：同一險種＝共通欄位＋該險種專屬欄位（投資型有帳戶價值比、保費費用、帳戶管理費、保單維護費、保險成本、解約費率、部分提領、身故保障、年金化…），不同險種混在一起＝共通欄位＋資金效率與風險。值都是條款、商品說明書、官網公告印出來的；「條款未載明」＝文件沒寫或兩份文件不一致，不要猜；「無」＝文件寫明不收或不提供；「未提供」＝查過完整文件，沒有這一項給付或選擇權；「不適用」＝這個險種沒有這個欄位；not_stated_for_all 是每張都沒載明的欄位。可選 rounding_mode（company 依各公司慣例，預設；unified 統一基準）。",
  schema: { type: "object", additionalProperties: false, required: ["ids"], properties: {
    ids: { type: "array", minItems: 2, maxItems: CC.MAX, items: { type: "string" } }, rounding_mode: { type: "string", enum: ["company", "unified"] } } },
  run({ ids, kind = "insurance", rounding_mode }) {
    try {
      const t = kind === "funds" ? CC.buildFunds(ids, { roundingMode: rounding_mode }) : CC.build(products(), ids, { meta: site().meta, docs: docs(), roundingMode: rounding_mode });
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
      if (kind === "funds" || /^T\d+$/.test(base || "")) {
        const r = CC.sameAs(null, { kind: "funds", base, same: same || ["asset", "risk"] }), ids = [r.base_id].concat(r.ids).slice(0, limit);
        const rows = ids.map((id) => CC.FUNDS.find((f) => f.id === id)).map((f) => ({ id: f.id, name: f.name, type: CC.FUND_TYPES[f.type], asset: f.asset, risk: f.risk, currency: f.cur }));
        return { criteria: r.text, base_id: r.base_id, total: r.total, ids, funds: rows, refs: ids.slice() };
      }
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
  export: "匯出（format：xlsx 或 pdf；fields：使用者說只要某些欄位或分組時，照他的說法寫，例如 [\"利率\"]、[\"客戶結果\"]，程式對到比較表的欄位）",
  go: "換頁（page：home、intel、regs、market、products、companies、assistant、chartlab、library、collab）",
};
const PAGES = ["home", "intel", "regs", "market", "products", "companies", "assistant", "chartlab", "library", "collab", "watch", "account"];
export const ui_action = {
  name: "ui_action", readOnly: true,
  description: "操作網站畫面（不改資料）。action：" + Object.entries(ACTIONS).map(([k, v]) => `${k}＝${v}`).join("；") + "。每個動作呼叫一次；結果會顯示給使用者看。",
  schema: { type: "object", additionalProperties: false, required: ["action"], properties: {
    action: { type: "string", enum: Object.keys(ACTIONS) }, ids: { type: "array", maxItems: CC.MAX, items: { type: "string" } }, company: { type: "string" },
    value: { type: "string", enum: ["on", "off", "s", "m", "l", "xl"] }, format: { type: "string", enum: ["xlsx", "pdf"] }, fields: { type: "array", maxItems: 12, items: { type: "string", maxLength: 20 } }, page: { type: "string", enum: PAGES } } },
  run(a, ctx) {
    const ids = a.ids || [], bad = ids.filter((id) => !exists(id));
    if (bad.length) return { error: "找不到商品 " + bad.join("、"), refs: [] };
    const out = ctx && ctx.filter && ["open_compare", "add_products"].includes(a.action) ? ids.filter((id) => !ctx.filter.ok.has(id)) : [];
    if (out.length) return { error: `${out.join("、")} 不在篩過的商品裡：使用者有挑選條件，先用 list_candidates 的 where 把條件篩出來（例如保本＝min_guar 有、不收解約費用＝surrender 不收）；欄位裡沒有的條件（例如宣告利率有保底）用 search_clauses 搜條款，再開符合的那幾張`, refs: [] };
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

export default [compare_table, similar_products, ui_action];
