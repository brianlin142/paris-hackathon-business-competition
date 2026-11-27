#!/usr/bin/env node
/* tools/check_deploy.mjs — 部署檢查（F34）：node tools/check_deploy.mjs [網址…]
 *
 * 只打兩個公開的 GET（不登入、不寫入）：
 *   /api/v1/auth/status → 帳號資料庫是否接上、版本
 *   /api/ai             → AI 是否接上、供應商、是否需要團隊密碼、可選模型數、版本
 * 每一項列出正常或有問題，有問題時說明要去 Vercel 設定什麼。有本機 git 時，也比對版本是不是本機最新的 commit。
 * 沒給網址時檢查正式網站（Brian 的專案）與備份（Aaron 的專案）。有問題時以代碼 1 結束。
 * 測試：tools/test_deploy.mjs 匯入 inspect()、render()，用假的 fetch 檢查判讀（不需要網路）。
 */
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

export const SITES = [
  ["正式（Brian 的專案）", "https://product-intel-radar.vercel.app"],
  ["備份（Aaron 的專案）", "https://product-intel-radar-taupe.vercel.app"],
];

async function getJSON(fetchImpl, url) {
  try {
    const res = await fetchImpl(url, { headers: { accept: "application/json" }, cache: "no-store" });
    const body = await res.json().catch(() => null);
    return { status: res.status, body };
  } catch (e) { return { status: 0, body: null, error: e.message || String(e) }; }
}

/** 檢查一個網址；回傳 { url, rows:[{ item, ok, value, fix }], version, problems } */
export async function inspect(url, fetchImpl = fetch, { expected } = {}) {
  const base = url.replace(/\/$/, ""), rows = [];
  const add = (item, ok, value, fix = "") => rows.push({ item, ok, value, fix });
  const st = await getJSON(fetchImpl, base + "/api/v1/auth/status");
  const auth = st.body && st.body.data;
  if (!st.status) add("連線", false, "連不上", `網址打不開（${st.error}）`);
  if (st.status && !auth) add("帳號資料庫", false, `回應 ${st.status}`, "找不到 /api/v1/auth/status：可能不是這個專案，或 vercel.json 的 rewrite 沒部署");
  else if (auth) add("帳號資料庫", !!auth.enabled, auth.enabled ? "已接上（伺服器帳號）" : "沒接上（本機模式）", auth.enabled ? "" : "缺 `KV_REST_API_URL`／`KV_REST_API_TOKEN`（Upstash Redis）或 `AUTH_SECRET`");
  const ai = (await getJSON(fetchImpl, base + "/api/ai")).body;
  if (st.status) {
    if (!ai) add("AI", false, "沒有回應", "找不到 /api/ai：可能還沒部署 api/ai.js");
    else {
      add("AI", !!ai.ok, ai.ok ? `已接上（${Array.isArray(ai.providers) && ai.providers.length ? "順序 " + ai.providers.map((p) => p.id).join(" → ") : ai.provider || "供應商不明"}，${(ai.models || []).length} 個可選模型）` : "沒接上（示範模式）", ai.ok ? "" : "缺 `GEMINI_API_KEY`、`GROQ_API_KEY`、`OLLAMA_API_KEY` 其中一個（或 `ANTHROPIC_API_KEY`）");
      if (ai.ok) add("團隊密碼", !!ai.needCode, ai.needCode ? "需要" : "不需要", ai.needCode ? "" : "沒有設 `ACCESS_CODE`：知道網址的人都能用 AI 額度");
    }
  }
  const versions = [auth && auth.version, ai && ai.version].filter(Boolean), version = versions[0] || null;
  if (st.status) {
    if (!version) add("版本", false, "不明", "回應沒有 version 欄位：這個網址跑的是加版本欄位（F33）之前的舊程式，請重新部署");
    else if (versions.length === 2 && versions[0] !== versions[1]) add("版本", false, versions.join(" ≠ "), "兩支 API 的版本不同：部署可能還沒完成，等一下再檢查");
    else if (expected && version !== expected && /^[0-9a-f]{7}$/.test(version)) add("版本", false, version, `不是本機最新的 commit（${expected}）：還沒部署最新版，或 GitHub 還沒 push`);
    else add("版本", true, version + (expected && version === expected ? "（本機最新的 commit）" : version === "cli" ? "（從本機用 CLI 部署，沒有 commit 資訊）" : ""));
  }
  return { url: base, rows, version, problems: rows.filter((r) => !r.ok).length };
}

/** 把檢查結果排成文字；color=false 時不加顏色（測試用） */
export function render(results, { color = true } = {}) {
  const red = (s) => (color ? `\x1b[31m${s}\x1b[0m` : s), green = (s) => (color ? `\x1b[32m${s}\x1b[0m` : s);
  const out = [];
  for (const r of results) {
    out.push(`\n${r.label ? r.label + "　" : ""}${r.url}`);
    for (const row of r.rows) out.push(`  ${row.ok ? green("✓") : red("✗")} ${row.item}：${row.ok ? row.value : red(row.value)}${row.fix ? `\n      → ${row.fix}` : ""}`);
    out.push(r.problems ? red(`  共 ${r.problems} 項要處理`) : green("  全部正常"));
  }
  return out.join("\n");
}

function localHead() {
  try { return execFileSync("git", ["rev-parse", "--short=7", "HEAD"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch (e) { return null; }
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  const args = process.argv.slice(2), targets = args.length ? args.map((u) => ["", u]) : SITES, expected = localHead();
  const results = [];
  for (const [label, url] of targets) results.push(Object.assign({ label }, await inspect(url, fetch, { expected })));
  console.log(render(results, { color: process.stdout.isTTY }));
  if (expected) console.log(`\n（本機最新的 commit：${expected}；GitHub 上的版本以 push 之後為準）`);
  process.exit(results.some((r) => r.problems) ? 1 : 0);
}
