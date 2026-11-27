/* api/_agent/outputs.js — skill 的輸出格式（SKILL.md 的 output 欄位指到這裡的名稱）。版面由前端程式依格式渲染（AI 只回 JSON）。 */
export const OUTPUTS = {
  research: {
    type: "object", required: ["not_found", "answer", "sources", "followups"],
    properties: {
      not_found: { type: "boolean" },
      answer: { type: "string", minLength: 1 },
      sources: { type: "array", items: { type: "string" } },
      followups: { type: "array", maxItems: 3, items: { type: "string" } },
    },
  },
};
