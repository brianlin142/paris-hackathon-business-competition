/* agent/tools/guide.js — 網站使用導覽（唯讀，F182）：小助手教使用者怎麼操作網站（在哪裡、按哪個按鈕、流程），不替使用者操作。
 * 內容在 agent/guide/site-guide.md：每個「## 標題」是一節，「關鍵字：」那一行給比對用。
 *   sections() → [{ title, keys:[…], body }]；findGuide(query, n) → 最相關的 n 節（沒對到或問整體導覽時第一節是「網站導覽：整體」）。
 *   site_guide({ query }) → { sections:[{ title, text }], refs:["U-guide"] }。 */
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const FILE = resolve(dirname(fileURLToPath(import.meta.url)), "..", "guide", "site-guide.md");
let _s = null;
export function sections() {
  if (_s) return _s;
  const md = readFileSync(FILE, "utf8");
  _s = md.split(/^## /m).slice(1).map((chunk) => {
    const [head, ...rest] = chunk.split("\n"), keyLine = rest.find((l) => /^關鍵字：/.test(l)) || "";
    return { title: head.trim(), keys: keyLine.replace(/^關鍵字：/, "").split(/[、,，]/).map((x) => x.trim()).filter(Boolean), body: rest.filter((l) => l !== keyLine).join("\n").trim() };
  });
  return _s;
}
export const setGuide = (x) => { _s = x; };   // 測試用

const OVERVIEW = /導覽|介紹(一下)?(這個)?網站|網站(怎麼用|有什麼|有哪些)|有什麼功能|有哪些功能|第一次用|新手|從哪裡開始|使用流程|怎麼開始/;
const grams = (s) => { const t = String(s).replace(/[^\p{Script=Han}A-Za-z0-9]/gu, ""), g = new Set(); for (let i = 0; i + 2 <= t.length; i++) g.add(t.slice(i, i + 2).toLowerCase()); return g; };
/** 依問題挑最相關的幾節：關鍵字整個出現在問題裡最重，其次標題、內文的二字重疊 */
export function findGuide(query, n = 2) {
  const q = String(query || ""), qg = grams(q), all = sections();
  const scored = all.map((s, i) => {
    let score = 0;
    for (const k of s.keys) if (k.length >= 2 && q.toLowerCase().includes(k.toLowerCase())) score += 10 + k.length;
    for (const g of grams(s.title)) if (qg.has(g)) score += 3;
    const bg = grams(s.body); let hit = 0; for (const g of qg) if (bg.has(g)) hit++; score += Math.min(hit, 12) * 0.5;
    return { s, i, score };
  }).sort((a, b) => b.score - a.score || a.i - b.i);
  let pick = scored.filter((x) => x.score >= 10).slice(0, n).map((x) => x.s);
  if (OVERVIEW.test(q) || !pick.length) pick = [all[0], ...pick.filter((s) => s !== all[0])].slice(0, Math.max(n, 1));
  return pick;
}

export const site_guide = {
  name: "site_guide", readOnly: true, maxChars: 6000,
  description: "網站使用導覽：每一頁在哪裡（上方選單怎麼走）、有哪些按鈕、常用流程怎麼做（找商品、建立比較表、看條款原文、匯出、商品開發草稿、團隊協作、帳戶設定、小助手）。使用者問「怎麼用」「在哪裡」「怎麼匯出」「導覽一下網站」，或要你幫他操作時，用這個教他自己怎麼做。query 寫使用者想做的事。",
  schema: { type: "object", additionalProperties: false, required: ["query"], properties: { query: { type: "string", maxLength: 200 } } },
  run({ query }) {
    return { sections: findGuide(query, 2).map((s) => ({ title: s.title, text: s.body })), note: "照這裡的按鈕名稱與步驟教使用者自己操作；這裡沒寫的按鈕或功能不要自己編", refs: ["U-guide"] };
  },
};

export default [site_guide];
