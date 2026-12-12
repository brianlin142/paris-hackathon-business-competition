/* agent/tools/compare.js — 比較表與操作網站的工具（F67，全部唯讀）。
 *   compare_table：呼叫共用核心 js/compare-core.js（F58），跟網頁、匯出同一份數字；2–10 張。
 *   similar_products：依「相似」規則（F65）找商品；投資標的用 CompareCore.similarFunds（spec 47）。
 *   ui_action：操作網站的動作（開比較表、加入／移除、只看差異、字體、投影、匯出、換規則、換頁）。只回傳動作描述（ui_action 欄位），
 *              執行迴圈收進 final.actions，由前端照做；只改網址參數與設定，不改資料（R14），所以算唯讀。 */
import "../../js/decimal-rules.js";
import "../../js/compare-core.js";
import { site, docs } from "../../api/_agent/data.js";

const CC = globalThis.CompareCore;
const products = () => site().products;
const exists = (id) => products().some((p) => p.id === id) || CC.FUNDS.some((f) => f.id === id);
const ROLES = Object.keys(CC.RULES);
const err = (e) => ({ error: e.message || String(e), refs: [] });

export const compare_table = {
  name: "compare_table", readOnly: true,
  description: "產生比較表（2–10 張，程式算的；跟網頁上的比較表同一份數字）：費用（前收、後收每月費率逐年、後收每月定額；「見條款」是條件太複雜、沒有單一數字）、解約費用收取年限與逐年費率、佣金率、break-even、保障、機制。kind=funds 時比投資標的（T01…，模擬資料）。每格附來源類別（條款、模擬、假設），可選 rounding_mode（company 依各公司慣例，預設；unified 統一基準）。",
  schema: { type: "object", additionalProperties: false, required: ["ids"], properties: {
    ids: { type: "array", minItems: 2, maxItems: CC.MAX, items: { type: "string" } }, kind: { type: "string", enum: ["insurance", "funds"] }, rule: { type: "string", enum: ROLES }, rounding_mode: { type: "string", enum: ["company", "unified"] } } },
  run({ ids, kind = "insurance", rule, rounding_mode }) {
    try {
      const t = kind === "funds" ? CC.buildFunds(ids, { rule, roundingMode: rounding_mode }) : CC.build(products(), ids, { meta: site().meta, rule, docs: docs(), roundingMode: rounding_mode });
      return { table: CC.compact(t), refs: t.products.map((p) => p.id) };
    } catch (e) { return err(e); }
  },
};

export const similar_products = {
  name: "similar_products", readOnly: true,
  description: "找「相似」的商品放進比較表。給 base（基準商品編號，通常是法巴的那張）就用角色的相似規則（pm 商品規格、actuary 精算、marketing 行銷、channel 通路、investment 投資型、exec 主管每家一張）；沒有 base 時用 line（inv、par、mort、usd）、currency（TWD 或 FX 外幣）、companies（公司代碼）篩選。回傳商品編號（法巴排第一）。投資標的（kind=funds 或 base 是 T 開頭）：fund_rule 是 f:ar 同資產類別＋同風險等級（預設）、f:asset、f:risk、f:type，base 必填。",
  schema: { type: "object", additionalProperties: false, properties: {
    base: { type: "string" }, rule: { type: "string", enum: ROLES }, line: { type: "string", enum: Object.keys(CC.LINES) }, currency: { type: "string", enum: ["TWD", "FX"] },
    companies: { type: "array", items: { type: "string" } }, limit: { type: "integer", minimum: 2, maximum: CC.MAX },
    kind: { type: "string", enum: ["insurance", "funds"] }, fund_rule: { type: "string", enum: Object.keys(CC.FUND_RULES) } } },
  run({ base, rule, line, currency, companies, limit, kind, fund_rule }) {
    try {
      if (kind === "funds" || /^T\d+$/.test(base || "")) {   // 投資標的（spec 47）：base 必填，預設同資產類別＋同風險等級
        const r = CC.similarFunds({ base, rule: fund_rule || "f:ar", limit });
        const rows = r.ids.map((id) => CC.FUNDS.find((f) => f.id === id)).map((f) => ({ id: f.id, name: f.name, type: CC.FUND_TYPES[f.type], asset: f.asset, risk: f.risk, currency: f.cur }));
        return { rule: r.rule, base_id: r.base_id, total: r.total, ids: r.ids, funds: rows, refs: r.ids.slice() };
      }
      const custom = !base ? { name: "條件篩選", criteria: { line: line || null, cur: currency || null, company: companies && companies.length ? companies : null } } : null;
      const r = CC.similar(products(), { base, rule: custom || rule || "pm", companies: base ? companies : null, limit });
      const rows = r.ids.map((id) => products().find((p) => p.id === id)).map((p) => ({ id: p.id, company: CC.coName(p.co), name: p.name, line: p.line, currency: p.cur }));
      return { rule: r.rule, base_id: r.base_id, total: r.total, ids: r.ids, products: rows, refs: r.ids.slice() };
    } catch (e) { return err(e); }
  },
};

const ACTIONS = {
  open_compare: "打開比較表（ids 2–10 張；可帶 rule）",
  open_funds: "打開投資標的比較（ids 可省略）",
  add_products: "在目前的比較表加入商品（ids）",
  remove_products: "從目前的比較表移除商品（ids 或 company 公司代碼）",
  only_diff: "只看有差異的欄位（value on／off）",
  font: "字體大小（value：s 小、m 中、l 大、xl 投影）",
  projection: "投影模式（value on／off）",
  export: "匯出（format：xlsx 或 pdf）",
  set_rule: "換相似規則（rule：角色代碼）",
  go: "換頁（page：home、intel、regs、market、products、companies、assistant、chartlab、library、collab）",
};
const PAGES = ["home", "intel", "regs", "market", "products", "companies", "assistant", "chartlab", "library", "collab", "watch", "account"];
export const ui_action = {
  name: "ui_action", readOnly: true,
  description: "操作網站畫面（不改資料）。action：" + Object.entries(ACTIONS).map(([k, v]) => `${k}＝${v}`).join("；") + "。每個動作呼叫一次；結果會顯示給使用者看。",
  schema: { type: "object", additionalProperties: false, required: ["action"], properties: {
    action: { type: "string", enum: Object.keys(ACTIONS) }, ids: { type: "array", maxItems: CC.MAX, items: { type: "string" } }, company: { type: "string" },
    value: { type: "string", enum: ["on", "off", "s", "m", "l", "xl"] }, rule: { type: "string", enum: ROLES }, format: { type: "string", enum: ["xlsx", "pdf"] }, page: { type: "string", enum: PAGES } } },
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
      set_rule: () => need(a.rule, "set_rule 要給 rule"),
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
