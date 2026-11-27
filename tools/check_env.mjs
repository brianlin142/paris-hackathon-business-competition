/* tools/check_env.mjs — 秘密設定檔檢查（F36）：node tools/check_env.mjs [--file .env] [--example .env.example]
 * 只列出每個名稱「已填／未填」，絕不印出值（R15）。名稱、分組與用途從 .env.example 讀；.env 只拿來判斷有沒有值。
 * .env 不存在時代碼 1。 */
import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const LINE = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/;

/** .env.example → [{ section, name, desc }]；desc 是名稱正上方的註解。 */
export function parseExample(text) {
  const out = [];
  let section = "", desc = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const head = line.match(/^#\s*-{3,}\s*(.*?)\s*-{3,}\s*$/);
    if (head) { section = head[1]; desc = []; continue; }
    if (line.startsWith("#")) { desc.push(line.replace(/^#\s?/, "")); continue; }
    const m = line.match(LINE);
    if (m) out.push({ section, name: m[1], desc: desc.join(" ") });
    desc = [];
  }
  return out;
}

/** 值是否非空：照 Node --env-file 的寫法處理引號與行尾註解。只回傳 true／false，不保留值。 */
function hasValue(rest) {
  const v = rest.trim();
  const q = v.match(/^(["'`])([\s\S]*?)\1/);
  if (q) return q[2].trim().length > 0;
  return v.replace(/(^|\s)#.*$/, "").trim().length > 0;
}

/** .env → Map(名稱 → 是否已填)。 */
export function filledNames(text) {
  const out = new Map();
  for (const raw of text.split(/\r?\n/)) {
    if (/^\s*#/.test(raw)) continue;
    const m = raw.match(LINE);
    if (m) out.set(m[1], hasValue(m[2]));
  }
  return out;
}

export function report(example, filled, { file = ".env", color = false } = {}) {
  const g = (s) => (color ? "\x1b[32m" + s + "\x1b[0m" : s), dim = (s) => (color ? "\x1b[2m" + s + "\x1b[0m" : s);
  const width = Math.max(...example.map((e) => e.name.length), 10);
  const lines = ["秘密設定檔檢查（只列名稱與有沒有值，不印值）", "檔案：" + file, ""];
  let section = null, n = 0;
  for (const e of example) {
    if (e.section !== section) { if (section !== null) lines.push(""); lines.push(e.section || "（未分組）"); section = e.section; }
    const ok = filled.get(e.name) === true;
    if (ok) n++;
    const state = !filled.has(e.name) ? "缺少" : ok ? g("已填") : dim("未填");
    lines.push("  " + state + "  " + e.name.padEnd(width) + "  " + dim(e.desc));
  }
  lines.push("", "已填 " + n + "／" + example.length);
  const known = new Set(example.map((e) => e.name));
  const extra = [...filled.keys()].filter((k) => !known.has(k));
  const missing = example.filter((e) => !filled.has(e.name)).map((e) => e.name);
  if (missing.length) lines.push(file + " 沒有這些名稱（從 .env.example 補上）：" + missing.join("、"));
  if (extra.length) lines.push(file + " 有、.env.example 沒有的名稱（要補進 .env.example）：" + extra.join("、"));
  return lines.join("\n");
}

function main(argv) {
  const arg = (k, d) => { const i = argv.indexOf(k); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
  const file = resolve(ROOT, arg("--file", ".env")), example = resolve(ROOT, arg("--example", ".env.example"));
  const label = arg("--file", ".env");
  if (!existsSync(example)) { console.error("找不到 " + example); return 1; }
  if (!existsSync(file)) { console.error("找不到 " + label + "：先執行 cp .env.example .env，再在等號後面填值"); return 1; }
  console.log(report(parseExample(readFileSync(example, "utf8")), filledNames(readFileSync(file, "utf8")), { file: label, color: process.stdout.isTTY }));
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) process.exitCode = main(process.argv.slice(2));
