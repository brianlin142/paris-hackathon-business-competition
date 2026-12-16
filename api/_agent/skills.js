/* api/_agent/skills.js — skill 機制（F45）：agent/skills/<名稱>/SKILL.md。
 * frontmatter 必填 name、description、tools（允許的工具清單）、output（輸出格式名稱，見 outputs.js）、version。
 * 初始 context 只放每個 skill 的名稱與描述（catalog）；use_skill 才載入全文（load）。
 * 載入時驗證：缺欄位、引用未註冊的工具、輸出格式不存在 → 載入失敗。skill 不能新增工具、不能擴權（只能縮小工具範圍）。 */
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { REGISTRY } from "../../agent/tools/index.js";
import { OUTPUTS } from "./outputs.js";

export const SKILLS_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "agent", "skills");
const REQUIRED = ["name", "description", "tools", "output", "version"];

export function parse(text) {
  const m = String(text).match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!m) throw new Error("SKILL.md 開頭沒有 --- frontmatter ---");
  const meta = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z_]+)\s*:\s*(.*)$/);
    if (!kv) continue;
    let v = kv[2].trim();
    if (/^\[.*\]$/.test(v)) v = v.slice(1, -1).split(",").map((x) => x.trim()).filter(Boolean);
    meta[kv[1]] = v;
  }
  return { meta, body: m[2].trim() };
}

/** 驗證一個 skill；回傳 { ok, skill } 或 { ok:false, errors }。registry 可換成測試用的。 */
export function check(text, { registry = REGISTRY, outputs = OUTPUTS } = {}) {
  let p;
  try { p = parse(text); } catch (e) { return { ok: false, errors: [e.message] }; }
  const errors = [];
  for (const k of REQUIRED) if (p.meta[k] == null || p.meta[k] === "" || (Array.isArray(p.meta[k]) && !p.meta[k].length)) errors.push(`frontmatter 缺 ${k}`);
  const tools = Array.isArray(p.meta.tools) ? p.meta.tools : p.meta.tools ? [p.meta.tools] : [];
  for (const t of tools) if (!registry.has(t)) errors.push(`引用了未註冊的工具：${t}`);
  if (tools.includes("use_skill")) errors.push("tools 不能列 use_skill");
  if (p.meta.output && !outputs[p.meta.output]) errors.push(`輸出格式不存在：${p.meta.output}`);
  if (errors.length) return { ok: false, errors };
  return { ok: true, skill: { name: p.meta.name, description: p.meta.description, tools, output: p.meta.output, version: p.meta.version, body: p.body, catalog: p.meta.catalog !== "no" } };
}

function readAll(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory() && existsSync(join(dir, d.name, "SKILL.md")))
    .map((d) => ({ dir: d.name, text: readFileSync(join(dir, d.name, "SKILL.md"), "utf8") }));
}

/** 全部 skill：{ skills: Map(name → skill), errors: [{dir, errors}] }。載入失敗的不放進來。 */
export function loadAll(dir = SKILLS_DIR, opts) {
  const skills = new Map(), errors = [];
  for (const { dir: d, text } of readAll(dir)) {
    const r = check(text, opts);
    if (r.ok) skills.set(r.skill.name, r.skill); else errors.push({ dir: d, errors: r.errors });
  }
  return { skills, errors };
}

/** 初始 context 用：只有名稱與描述。frontmatter 寫 catalog: no 的不列（例如 product_dev 只在商品開發分頁用，要前端指定）。 */
export const catalog = (skills) => [...skills.values()].filter((s) => s.catalog !== false).map((s) => `- ${s.name}：${s.description}`).join("\n");
