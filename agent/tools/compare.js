/* agent/tools/compare.js — 比較表與操作網站的工具（F67，全部唯讀）。
 *   compare_table：呼叫共用核心 js/compare-core.js（F58），跟網頁、匯出同一份數字；2–10 張。
 *   similar_products：依要跟基準相同的屬性（F72，CompareCore.sameAs）或險種、幣別、公司找商品；投資標的也可以。
 *   ui_action：操作網站的動作（開比較表、加入／移除、只看差異、字體、投影、匯出、換頁）。只回傳動作描述（ui_action 欄位），
 *              執行迴圈收進 final.actions，由前端照做；只改網址參數與設定，不改資料（R14），所以算唯讀。 */
import "../../js/compare-core.js";
import { site, docs } from "../../api/_agent/data.js";

const CC = globalThis.CompareCore;
const products = () => site().products;
const exists = (id) => products().some((p) => p.id === id) || CC.FUNDS.some((f) => f.id === id);
const err = (e) => ({ error: e.message || String(e), refs: [] });

export const compare_table = {
  name: "compare_table", readOnly: true,
  description: "產生比較表（2–10 張，程式算的；跟網頁上的比較表同一份數字）：費用（前收、後收每月費率逐年、後收每月定額；「見條款」是條件太複雜、沒有單一數字）、解約費用收取年限與逐年費率、佣金率、break-even、保障、機制。kind=funds 時比投資標的（T01…，模擬資料）。每格附來源類別（條款、模擬、假設）。",
  schema: { type: "object", additionalProperties: false, required: ["ids"], properties: {
    ids: { type: "array", minItems: 2, maxItems: CC.MAX, items: { type: "string" } }, kind: { type: "string", enum: ["insurance", "funds"] }} },
  run({ ids, kind = "insurance" }) {
    try {
      const t = kind === "funds" ? CC.buildFunds(ids) : CC.build(products(), ids, { meta: site().meta, docs: docs() });
      return { table: CC.compact(t), refs: t.products.map((p) => p.id) };
    } catch (e) { return err(e); }
  },
};

export const similar_products = {
  name: "similar_products", readOnly: true,
  description: "找同類商品放進比較表。給 base（基準商品編號，通常是法巴的那張）時，same 是要跟基準相同的屬性（line 險種、sub 細類、cur 幣別、pay 繳費方式、front 前收、surrender 解約費用年限、death 身故型態、min_guar 最低身故保證、dist 撥回、bonus 加值給付、withdrawal 部分提領、banks 上架銀行；省略＝險種、細類、幣別）；沒有 base 時用 line（inv、par、mort、usd）、currency（TWD 或 FX 外幣）、companies（公司代碼）篩選。回傳商品編號（基準或法巴排第一）。投資標的（kind=funds 或 base 是 T 開頭）base 必填，same 可用 type 類型、asset 資產類別、risk 風險等級、region 區域、cur 幣別、stop 停利、rebate 退佣（省略＝資產類別、風險等級）。",
  schema: { type: "object", additionalProperties: false, properties: {
    base: { type: "string" }, same: { type: "array", maxItems: 12, items: { type: "string" } }, line: { type: "string", enum: Object.keys(CC.LINES) }, currency: { type: "string", enum: ["TWD", "FX"] },
    companies: { type: "array", items: { type: "string" } }, limit: { type: "integer", minimum: 2, maximum: CC.MAX }, kind: { type: "string", enum: ["insurance", "funds"] } } },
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
  open_funds: "打開投資標的比較（ids 可省略）",
  add_products: "在目前的比較表加入商品（ids）",
  remove_products: "從目前的比較表移除商品（ids 或 company 公司代碼）",
  only_diff: "只看有差異的欄位（value on／off）",
  font: "字體大小（value：s 小、m 中、l 大、xl 投影）",
  projection: "投影模式（value on／off）",
  export: "匯出（format：xlsx 或 pdf）",
  go: "換頁（page：home、intel、regs、market、products、companies、assistant、chartlab、library、collab）",
};
const PAGES = ["home", "intel", "regs", "market", "products", "companies", "assistant", "chartlab", "library", "collab", "watch", "account"];
export const ui_action = {
  name: "ui_action", readOnly: true,
  description: "操作網站畫面（不改資料）。action：" + Object.entries(ACTIONS).map(([k, v]) => `${k}＝${v}`).join("；") + "。每個動作呼叫一次；結果會顯示給使用者看。",
  schema: { type: "object", additionalProperties: false, required: ["action"], properties: {
    action: { type: "string", enum: Object.keys(ACTIONS) }, ids: { type: "array", maxItems: CC.MAX, items: { type: "string" } }, company: { type: "string" },
    value: { type: "string", enum: ["on", "off", "s", "m", "l", "xl"] }, format: { type: "string", enum: ["xlsx", "pdf"] }, page: { type: "string", enum: PAGES } } },
  run(a) {
    const ids = a.ids || [], bad = ids.filter((id) => !exists(id));
    if (bad.length) return { error: "找不到商品 " + bad.join("、"), refs: [] };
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
