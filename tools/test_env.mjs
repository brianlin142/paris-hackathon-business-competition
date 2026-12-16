/* tools/test_env.mjs — 秘密設定檔的測試 EN01–EN02（不需要網路）：node tools/test_env.mjs
 * 對應 docs/changes/README變更_20261127_第三份_知識庫與Agent.md 第 6 節。不讀真正的 .env：EN02 用暫存的假檔案。 */
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { parseExample, filledNames } from "./check_env.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
let pass = 0, bad = 0;
const check = (name, cond, extra = "") => { if (cond) { pass++; console.log("✓", name); } else { bad++; console.log("✗", name, extra); } };
const git = (...a) => execFileSync("git", a, { cwd: ROOT, encoding: "utf8" });
const ignored = (p) => spawnSync("git", ["check-ignore", "-q", "--no-index", p], { cwd: ROOT }).status === 0;

// ---------- EN01 .env 與 kb/data/ 不被追蹤 ----------
const tracked = git("ls-files", "-z").split("\0").filter(Boolean);
const envs = tracked.filter((f) => /(^|\/)\.env(\.|$)/.test(f) && f !== ".env.example");
check("EN01 git 沒有追蹤 .env（只有 .env.example）", envs.length === 0, envs.join(", "));
const kbData = tracked.filter((f) => f.startsWith("kb/data/"));
check("EN01 kb/data/ 沒有任何被追蹤的檔案", kbData.length === 0, kbData.join(", "));
check("EN01 .gitignore 排除 .env", ignored(".env"));
check("EN01 .gitignore 排除 kb/data/ 底下的檔案", ignored("kb/data/kb.db") && ignored("kb/data/cache/a.html"));
check("EN01 .gitignore 沒有排除 .env.example", !ignored(".env.example"));
let deny = [];
try { deny = JSON.parse(readFileSync(join(ROOT, ".claude/settings.json"), "utf8")).permissions.deny || []; } catch {}
check("EN01 .claude/settings.json 禁止 Claude Code 讀 .env（R15）", deny.includes("Read(./.env)"), JSON.stringify(deny));

// ---------- .env.example 本身 ----------
const exText = readFileSync(join(ROOT, ".env.example"), "utf8");
const ex = parseExample(exText);
const names = ex.map((e) => e.name);
check(".env.example 名稱不重複", new Set(names).size === names.length);
check(".env.example 每個名稱都有一行用途說明", ex.every((e) => e.desc.length > 4), ex.filter((e) => e.desc.length <= 4).map((e) => e.name).join(", "));
check(".env.example 所有值都是空的（R1）", [...filledNames(exText).values()].every((v) => v === false));
const need = ["GEMINI_API_KEY", "NVIDIA_API_KEY", "NVIDIA_MODEL", "NVIDIA_MODEL_QUICK", "GROQ_API_KEY", "OLLAMA_API_KEY", "ANTHROPIC_API_KEY", "AI_PROVIDERS", "GEMINI_MODEL", "GEMINI_MODEL_QUICK", "GROQ_MODEL",
  "ACCESS_CODE", "AI_PROXY", "OLLAMA_HOST", "EMBED_MODEL", "CRAWLER_DB_PATH", "KB_DB_PATH", // 第三份 F36
  "OLLAMA_MODEL", "OLLAMA_MODEL_QUICK", "OLLAMA_MODEL_VISION", "OLLAMA_THINK", "OLLAMA_MODELS", "KV_REST_API_URL", "KV_REST_API_TOKEN", "AUTH_SECRET", "BLOB_READ_WRITE_TOKEN"]; // 第二份 F35
const lack = need.filter((n) => !names.includes(n));
check(".env.example 列出第二份 F35 與第三份 F36 的全部名稱", lack.length === 0, lack.join(", "));

// ---------- EN02 檢查指令不洩漏值 ----------
const dir = mkdtempSync(join(tmpdir(), "envtest-"));
const secrets = ["zq9AIzaFAKEgem1n1", "gsk_qu0ted_fake", "s1ngle-quoted-fake", "abc=def==fake", "xx-extra-fake-77", "http://kv.fake.example"];
const fakeEnv = [
  "# 註解行：GEMINI_API_KEY=not-a-value-comment",
  "GEMINI_API_KEY=" + secrets[0],
  'export GROQ_API_KEY="' + secrets[1] + '"',
  "ACCESS_CODE='" + secrets[2] + "'",
  "AUTH_SECRET=" + secrets[3],
  "OLLAMA_API_KEY=   # 只有註解，沒有值",
  "KV_REST_API_URL=",
  'GROQ_MODEL=""',
  "EXTRA_NAME=" + secrets[4],
  "KV_REST_API_TOKEN=" + secrets[5] + " # 行尾註解",
].join("\n");
writeFileSync(join(dir, "fake.env"), fakeEnv);
const run = (file) => spawnSync(process.execPath, [join(ROOT, "tools/check_env.mjs"), "--file", file], { cwd: ROOT, encoding: "utf8" });
const r = run(join(dir, "fake.env"));
const out = r.stdout + r.stderr;
check("EN02 指令正常結束", r.status === 0, out);
const leaked = secrets.filter((s) => out.includes(s)).concat(out.includes("not-a-value-comment") ? ["註解內容"] : []);
check("EN02 輸出不含任何值", leaked.length === 0, leaked.join(", "));
const row = (n) => out.split("\n").find((l) => new RegExp("\\s" + n + "\\s").test(l + " ")) || "";
check("EN02 有值的名稱標「已填」（一般、export、雙引號、單引號、值裡有等號、行尾註解）",
  ["GEMINI_API_KEY", "GROQ_API_KEY", "ACCESS_CODE", "AUTH_SECRET", "KV_REST_API_TOKEN"].every((n) => row(n).includes("已填")), out);
check("EN02 空值、只有註解、空引號標「未填」", ["OLLAMA_API_KEY", "KV_REST_API_URL", "GROQ_MODEL"].every((n) => row(n).includes("未填")));
check("EN02 檔案裡沒有的名稱標「缺少」", row("BLOB_READ_WRITE_TOKEN").includes("缺少"));
check("EN02 多出的名稱只列名稱", out.includes("EXTRA_NAME") && !out.includes(secrets[4]));
check("EN02 已填數量正確", out.includes("已填 5／" + ex.length), out.split("\n").find((l) => l.startsWith("已填")));
const miss = run(join(dir, "nope.env"));
check("EN02 檔案不存在：代碼 1，提示複製範本", miss.status === 1 && /cp \.env\.example \.env/.test(miss.stderr));
rmSync(dir, { recursive: true, force: true });

console.log(`\n${pass} 通過，${bad} 失敗`);
process.exitCode = bad ? 1 : 0;
