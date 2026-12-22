/* agent/tools/index.js — 工具註冊表（F43、F44）：agent 只能呼叫這裡登記的工具。
 * 每個工具 { name, description, schema（JSON Schema）, readOnly, run(args, ctx) }。第一批全部唯讀；
 * 會寫入的工具（之後 F49 任務交辦）要 readOnly:false，執行迴圈不會直接執行它，只產生草稿等使用者按確認（R14）。
 * use_skill 由執行迴圈處理（載入 agent/skills/<名稱>/SKILL.md 的全文）。 */
import data from "./data.js";
import kb from "./kb.js";
import compare from "./compare.js";
import clauses from "./clauses.js";
import docs from "./docs.js";
import dev from "./dev.js";
import numbers from "./numbers.js";
import market from "./market.js";
import guide from "./guide.js";

export const USE_SKILL = {
  name: "use_skill", readOnly: true,
  description: "載入某個 skill（做法說明書）的全文；做某一類產出前先載入它，照裡面的步驟做。",
  schema: { type: "object", additionalProperties: false, required: ["name"], properties: { name: { type: "string" } } },
};

export const TOOLS = [...data, ...kb, ...compare, ...clauses, ...docs, ...dev, ...numbers, ...market, ...guide, USE_SKILL];
export const REGISTRY = new Map(TOOLS.map((t) => [t.name, t]));
export const toolDefs = (names) => TOOLS.filter((t) => !names || names.includes(t.name)).map((t) => ({ name: t.name, description: t.description, schema: t.schema }));
