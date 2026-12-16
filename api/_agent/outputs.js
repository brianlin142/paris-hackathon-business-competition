/* api/_agent/outputs.js — skill 的輸出格式（SKILL.md 的 output 欄位指到這裡的名稱）。AI 只回 JSON，版面由前端程式依格式渲染（views-ai.js）。
 * TABLE_FROM：這種輸出要附上哪個工具的結果（由程式算的表），執行迴圈放在 final.data。 */
import { WHERE } from "./fields.js";
const str = { type: "string" }, strs = { type: "array", items: str };
export const OUTPUTS = {
  research: {
    type: "object", required: ["not_found", "answer", "sources", "followups"],
    properties: { not_found: { type: "boolean" }, answer: { type: "string", minLength: 1 }, sources: strs, followups: { type: "array", maxItems: 3, items: str } },
  },
  brief: { // F47 市場快報／週報
    type: "object", required: ["period", "sections", "actions"],
    properties: {
      period: { type: "object", required: ["from", "to"], properties: { from: str, to: str } },
      headline: str,
      sections: { type: "array", minItems: 1, items: { type: "object", required: ["title", "items"], properties: { title: str, items: strs } } },
      actions: { type: "array", items: { type: "object", required: ["action", "owner"], properties: { action: str, owner: str } } },
      not_found: { type: "boolean" },
    },
  },
  compare: { // F48 競品比較報告（比較表由 compare_products 程式產生）
    type: "object", required: ["ids", "conclusion", "strengths", "weaknesses", "suggestions"],
    properties: {
      ids: { type: "array", minItems: 2, maxItems: 4, items: str }, conclusion: str,
      strengths: { type: "array", items: { type: "object", required: ["id", "items"], properties: { id: str, items: strs } } },
      weaknesses: { type: "array", items: { type: "object", required: ["id", "items"], properties: { id: str, items: strs } } },
      suggestions: strs,
    },
  },
  operate: { // F67 操作網站：動作由 ui_action 工具產生、執行迴圈收進 final.actions；AI 只寫一句回覆
    type: "object", required: ["reply"],
    properties: { reply: { type: "string", minLength: 1 }, not_found: { type: "boolean" } },
  },
  similar: { // F72 相似商品工作台：挑哪些商品、條款裡並排比的性質；引用的原文與數字由 api/_agent/similar.js 查證
    type: "object", required: ["understood", "picks", "rows"],
    properties: {
      understood: { type: "string", minLength: 1 }, not_found: { type: "boolean" },
      criteria: { type: ["object", "null"], properties: { where: WHERE, companies: strs, not_companies: strs } },   // 照比較表欄位挑的條件，程式會重算一次
      picks: { type: "array", maxItems: 9, items: { type: "object", required: ["id", "reason"], properties: { id: str, reason: str, quote: { type: ["string", "null"] } } } },
      rows: { type: "array", maxItems: 6, items: { type: "object", required: ["label", "cells"], properties: { label: str, terms: { type: ["array", "null"], items: str },
        cells: { type: "array", items: { type: "object", required: ["id"], properties: { id: str, value: { type: ["string", "null"] }, quote: { type: ["string", "null"] } } } } } } },
    },
  },
  product_dev: { // F95 商品開發分頁的側欄：版本表、提議卡由工具結果畫（final.versions、final.proposals），AI 只寫一句話、追問或引用
    type: "object", required: ["mode", "reply"],
    properties: {
      mode: { type: "string", enum: ["answer", "versions", "propose", "ask", "refuse", "review"] },
      reply: { type: "string", minLength: 1, maxLength: 400 },
      ask: { type: ["object", "null"], properties: { question: str, options: { type: "array", maxItems: 4, items: str } } },
      proposal_id: { type: ["string", "null"] }, version_ids: { type: ["array", "null"], items: str },
      quotes: { type: ["array", "null"], maxItems: 6, items: { type: "object", required: ["ref", "text"], properties: { ref: str, page: { type: ["integer", "null"] }, text: str } } },
      questions: { type: ["array", "null"], maxItems: 12, items: { type: "object", required: ["ref", "text"], properties: { ref: str, text: { type: "string", maxLength: 160 } } } },   // F105 挑毛病：ref 是 dev_review 的 Q 編號
      not_found: { type: "boolean" },
    },
  },
  reg_impact: { // F48 法規影響評估（受影響商品由 reg_impact_products 程式比對）
    type: "object", required: ["reg_id", "summary", "impact", "review", "owner", "actions"],
    properties: { reg_id: str, summary: str, impact: str, review: strs, owner: str, actions: strs },
  },
};
export const TABLE_FROM = { compare: "compare_products", reg_impact: "reg_impact_products" };
