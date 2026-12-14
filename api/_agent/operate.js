/* api/_agent/operate.js — 小助手（F67）給 agent 的準備：句子裡有挑選條件（保本、不收費用、成數最高…）時，開比較表的商品一定要先用比較表欄位篩過。
 *   prepareOperate(request) → runAgent 的參數 { ctx }。ctx.filter：{ ok:Set 篩過的編號, desc }；list_candidates 篩了就記進去，ui_action 的 open_compare、add_products 檢查。
 *   模型有時只照公司、險種拿最像的幾張，沒有條件的商品就混進去了（2026-12-14 實測），所以由程式擋。 */
import "../../js/compare-core.js";
export const prepareOperate = (request) => (globalThis.CompareCore.hasCondition(request) ? { ctx: { filter: { ok: new Set() } } } : {});
