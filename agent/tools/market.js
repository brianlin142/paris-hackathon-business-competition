/* agent/tools/market.js — 市場業績統計（F145，唯讀）：各公司每月初年度保費等價（FYPE）、全業界每月初年度保費（投資型／傳統型）、
 * 通路別、各公司每年保費收入。資料是 data/market/stats.json，計算跟商品頁「業績趨勢」同一份（js/market-stats.js）。
 * 單一商品的銷量不公開：問某張商品賣多少，回答要說只有公司層級的數字。編號：M-fyp（市場業績統計）。 */
import "../../js/market-stats.js";
import { market } from "../../api/_agent/data.js";

const MS = globalThis.MarketStats;
const CO = Object.keys(MS.CO_NAME);

export const market_stats = {
  name: "market_stats", readOnly: true,
  description: "壽險業的一手業績統計：某家公司每月的初年度保費等價（FYPE，保發中心速報；可選險別 life 人壽、annuity 年金、total 全部）、今年累計、市占、排名、每年保費收入；全業界每月初年度保費（投資型／傳統型）、壽險公會最新一期的通路別（壽險公司自己、銀行經代保代、傳統經代）、每年保費收入的來源別。問銷量、業績、市占、通路、FYP 時用。單一商品的銷量不公開，沒有商品層級的數字。",
  schema: { type: "object", additionalProperties: false, properties: {
    company: { type: "string", enum: CO, description: "公司代碼；不給就只回全業界" },
    line: { type: "string", enum: ["life", "annuity", "total"], description: "險別；不給就三種都回" },
    months: { type: "integer", minimum: 6, maximum: 72, description: "全業界每月資料取最近幾個月，預設 24" } } },
  run({ company, line, months }) {
    const s = market("stats");
    if (!s) return { error: "沒有市場業績統計（data/market/stats.json）", refs: [] };
    return Object.assign(MS.summary(s, { company, line, months }), { refs: ["M-fyp"] });
  },
};

export default [market_stats];
