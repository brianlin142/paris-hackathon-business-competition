/* api/_agent/position.js — 伺服器端的規格定位引擎（F95）：商品開發 agent 的工具在這裡算數字，跟瀏覽器（js/api.js 的 position*）用同一份 js/position-core.js。
 *   market()：第一次用到時建一次市場並快取（參數由 PositionCore.marketInputs() 組，跟瀏覽器同一個函式）。
 *   draftOf({ type, base_id, patch })：從起點重建草稿；shadow(state, extra)：在影子草稿上多套一份修改，回傳 impact()，不碰使用者的草稿。
 *   merge(patch, extra)：跟畫面的 edit() 同一套合併規則（保費費用率單一值與分級互斥、rules 合併）。hashOf(state)：草稿的指紋（PositionCore.stateHash）。
 * 草稿狀態 state：{ type, base_id, patch, scenario:{ premium, currency, r 投資報酬率, hold 持有年數（F124）, age, sum_insured } }，由前端每次整份送來；伺服器不存草稿。 */
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import "../../js/position-cost.js";
import "../../js/position-rules.js";
import "../../js/position-core.js";
import { site, docs } from "./data.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const PC = () => globalThis.PositionCore;
const readJSON = (rel) => { try { return JSON.parse(readFileSync(resolve(ROOT, rel), "utf8")); } catch { return null; } };

let _m = null;
export function market() {
  if (!_m) {
    const fields = docs().fields, fees = readJSON("data/positioning-fees.json");
    if (!fields || !fees) throw Object.assign(new Error("讀不到規格定位的資料（data/compare-fields.json、data/positioning-fees.json）"), { code: "data_missing" });
    _m = PC().createMarket(PC().marketInputs(site(), fields, fees));
  }
  return _m;
}
export const setMarket = (m) => { _m = m; };

/** 跟 js/position.js 的 edit() 同一套：premium_load_pct 與 premium_load_tiers 互斥，rules 合併 */
export function merge(patch, extra) {
  const out = JSON.parse(JSON.stringify(patch || {})), { rules, ...o } = extra || {};
  if ("premium_load_pct" in o) delete out.premium_load_tiers;
  if ("premium_load_tiers" in o) delete out.premium_load_pct;
  Object.assign(out, JSON.parse(JSON.stringify(o)));
  if (rules) out.rules = Object.assign({}, out.rules, rules);
  return out;
}
export const scenarioOf = (state) => { const s = (state && state.scenario) || {}; return { premium: s.premium || null, currency: s.currency || "TWD", ...(s.r != null && Number.isFinite(+s.r) ? { r: +s.r } : {}), ...(s.hold != null && Number.isFinite(+s.hold) ? { hold: +s.hold } : {}), age: s.age ?? null, sum_insured: s.sum_insured ?? null }; };

/** → { base 起點, draft 目前的草稿 }；patch 不合格丟 { code:"bad_patch" } */
export function draftOf(state) {
  const m = market(), base = state.base_id ? PC().draftFrom(m, state.base_id) : PC().blankDraft(state.type || "VA");
  return { base, draft: PC().applyPatch(base, state.patch || {}) };
}
export const evaluateState = (state) => PC().evaluate(market(), draftOf(state).draft, scenarioOf(state));

/** 影子草稿：目前的草稿再套 extra（scenario 可以另外換保費與幣別），回傳 impact(目前, 影子)，外加 patch（合併後的整份修改） */
export function shadow(state, extra, scenario) {
  const { base, draft } = draftOf(state), patch = merge(state.patch, extra), after = PC().applyPatch(base, patch), sc = Object.assign(scenarioOf(state), scenario || {});
  return Object.assign(PC().impact(market(), draft, after, sc), { patch, after_draft: after, scenario: sc });
}
export const hashOf = (state) => PC().stateHash({ type: state.type, base_id: state.base_id, patch: state.patch, scenario: scenarioOf(state) });
