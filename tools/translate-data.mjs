#!/usr/bin/env node
/* tools/translate-data.mjs — 把 real-data.js（爬蟲資料）裡的中文翻成英文，存到 real-data-en.js
 * 網站切到 English 時，新聞、法規、商品名稱、市場數據會用這份翻譯。
 *
 * 只翻「還沒有英文」的字串：先查 js/i18n-en.js、js/i18n-data-en.js（固定清單、常用詞、格式規則）和既有的 real-data-en.js，
 * 查不到的才送 AI，所以每天更新時通常只需要翻新進來的幾則新聞。
 *
 * 用法（在網站資料夾執行）：
 *   node tools/translate-data.mjs            翻譯缺少的字串並寫入 real-data-en.js
 *   node tools/translate-data.mjs --check    只列出還沒有英文的字串，不呼叫 AI（有缺時結束碼為 1）
 *   node tools/translate-data.mjs --import x.json   匯入人工翻譯 {"中文": "English"}
 * AI（擇一，兩個都設時用 Ollama，與 api/ai.js 相同）：
 *   OLLAMA_API_KEY     Ollama Cloud；模型 OLLAMA_MODEL_TRANSLATE（預設 deepseek-v4-pro:0813）
 *   ANTHROPIC_API_KEY  Claude（或已用 `ant auth login` 登入）；模型 claude-opus-5-5
 * 每天自動更新：insurance-intel 的 scripts/update_radar.py 匯出 real-data.js 之後執行這支，並把 real-data-en.js 一起 commit。
 */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "real-data-en.js");
const HAN = /[㐀-鿿]/;
const BATCH = 40;
const args = process.argv.slice(2);
const CHECK = args.includes("--check");
const IMPORT = args.includes("--import") ? args[args.indexOf("--import") + 1] : null;

// ---------- 載入網站的字典與翻譯規則（和瀏覽器用同一份） ----------
const ctx = { console };
ctx.window = ctx;
vm.createContext(ctx);
const load = (f) => { const p = path.join(ROOT, f); if (fs.existsSync(p)) vm.runInContext(fs.readFileSync(p, "utf8"), ctx, { filename: f }); };
["js/i18n.js", "js/i18n-en.js", "js/i18n-en-legacy.js", "js/i18n-data-en.js", "real-data.js"].forEach(load);
const fixedKeys = new Set(Object.keys(ctx.I18N_DATA_EN || {}));
const known = {}; // real-data-en.js 現有的翻譯
if (fs.existsSync(OUT)) {
  const c2 = { window: {} }; vm.createContext(c2);
  vm.runInContext(fs.readFileSync(OUT, "utf8"), c2);
  Object.assign(known, c2.window.I18N_DATA_EN || {});
}
// 已有翻譯放回字典，tr() 才查得到
ctx.I18N_DATA_EN = Object.assign({}, known, ctx.I18N_DATA_EN);
const tr = (s) => ctx.I18N.tr(s);

// ---------- 爬蟲資料裡所有中文字串 ----------
const strings = new Set();
const walk = (o) => {
  if (typeof o === "string") { const s = o.trim(); if (HAN.test(s)) strings.add(s); }
  else if (Array.isArray(o)) o.forEach(walk);
  else if (o && typeof o === "object") Object.values(o).forEach(walk);
};
walk(ctx.REAL_DATA);

if (IMPORT) {
  const add = JSON.parse(fs.readFileSync(IMPORT, "utf8"));
  for (const [k, v] of Object.entries(add)) if (HAN.test(k) && typeof v === "string" && v.trim()) { known[k] = v.trim(); ctx.I18N_DATA_EN[k] = v.trim(); }
  console.log(`匯入 ${Object.keys(add).length} 筆`);
}
const missing = [...strings].filter((s) => tr(s) == null);
console.log(`資料字串 ${strings.size} 筆，已有英文 ${strings.size - missing.length} 筆，缺 ${missing.length} 筆`);

if (CHECK) {
  missing.slice(0, 50).forEach((s) => console.log("  " + s.slice(0, 80)));
  if (missing.length > 50) console.log(`  …還有 ${missing.length - 50} 筆`);
  process.exit(missing.length ? 1 : 0);
}

// ---------- AI 翻譯 ----------
const glossary = Object.entries(ctx.I18N_DATA_EN).filter(([k]) => k.length <= 10 && fixedKeys.has(k)).map(([k, v]) => `${k} = ${v}`).join("\n");
const SYSTEM = `You translate Traditional Chinese text from a Taiwan life-insurance market-intelligence website (used by BNP Paribas Cardif Taiwan) into concise, natural business English.
Rules:
- Translate every item faithfully; do not add or drop facts. Keep numbers, percentages, dates, article numbers and reference codes exactly.
- Convert ROC years to Gregorian (115年 → 2026, 114年 → 2025). Write amounts like 3,309 億元 as NT$330.9bn and 960 萬元 as NT$9.6m.
- 法巴 / 法巴人壽 means Cardif (the user's own company). 金管會 = FSC. 保發中心 = Taiwan Insurance Institute (TII).
- Product names: transliterate the brand part in Hanyu Pinyin with each syllable capitalised and separated by spaces, then translate the insurance terms, e.g. 享富足外幣變額年金保險(乙型) → Xiang Fu Zu Foreign-Currency Variable Annuity (Type B); 美利華美元利率變動型終身壽險 → Mei Li Hua USD Interest-Sensitive Whole Life Insurance.
- Short labels stay short (a label, not a sentence). Keep a trailing "…" if the source has one.
- Use this glossary for names and terms:
${glossary}
Reply with JSON only: {"items":[{"i":<index>,"en":"<English>"}]} with one entry for every input index.`;

const SCHEMA = {
  type: "object",
  properties: { items: { type: "array", items: { type: "object", properties: { i: { type: "integer" }, en: { type: "string" } }, required: ["i", "en"], additionalProperties: false } } },
  required: ["items"], additionalProperties: false,
};

async function askOllama(user) {
  const res = await fetch("https://ollama.com/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer " + process.env.OLLAMA_API_KEY },
    body: JSON.stringify({
      model: process.env.OLLAMA_MODEL_TRANSLATE || "deepseek-v4-pro:0813", stream: false, format: SCHEMA,
      messages: [{ role: "system", content: SYSTEM }, { role: "user", content: user }],
    }),
  });
  if (!res.ok) throw new Error(`Ollama ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return (await res.json()).message.content;
}

let claude = null;
async function askClaude(user) {
  if (!claude) { const { default: Anthropic } = await import("@anthropic-ai/sdk"); claude = new Anthropic(); }
  // fallbacks: "default" — 萬一被安全分類器拒絕，伺服器自動改用其他模型重跑
  const msg = await claude.beta.messages.create({
    model: "claude-opus-5-5", max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
    output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
    system: SYSTEM, messages: [{ role: "user", content: user }],
  });
  if (msg.stop_reason === "refusal") throw new Error("Claude 拒絕翻譯這一批");
  if (msg.stop_reason === "max_tokens") throw new Error("回覆太長被截斷");
  return msg.content.filter((b) => b.type === "text").map((b) => b.text).join("");
}

const ask = process.env.OLLAMA_API_KEY ? askOllama : askClaude;
let failed = 0;
for (let b = 0; b < missing.length; b += BATCH) {
  const batch = missing.slice(b, b + BATCH);
  const user = JSON.stringify(batch.map((zh, i) => ({ i, zh })));
  try {
    const out = JSON.parse(await ask(user));
    for (const { i, en } of out.items || []) {
      const zh = batch[i];
      if (zh && typeof en === "string" && en.trim() && !HAN.test(en)) known[zh] = en.trim();
    }
    console.log(`翻譯 ${Math.min(b + BATCH, missing.length)}／${missing.length}`);
  } catch (e) {
    failed += batch.length;
    console.error(`第 ${b / BATCH + 1} 批失敗：${e.message}`);
  }
}

// ---------- 寫檔：只保留現在資料裡還用得到的翻譯（固定清單已有的不重複存） ----------
const all = [...strings].join("\n");
const keep = Object.keys(known).filter((k) => !fixedKeys.has(k) && (strings.has(k) || all.includes(k)));
const snap = ctx.REAL_DATA && ctx.REAL_DATA.meta ? ctx.REAL_DATA.meta.snapshot_at : "";
const body = keep.map((k) => `  ${JSON.stringify(k)}: ${JSON.stringify(known[k])},`).join("\n");
fs.writeFileSync(OUT, `/* 自動產生：tools/translate-data.mjs，對應 real-data.js 資料快照 ${snap}。可以手動修改譯文，下次執行會保留。 */
window.I18N_DATA_EN = Object.assign(window.I18N_DATA_EN || {}, {
${body}
});
`);
console.log(`已寫入 real-data-en.js：${keep.length} 筆${failed ? `；${failed} 筆翻譯失敗，下次執行會再試` : ""}`);
if (failed) process.exitCode = 1;
