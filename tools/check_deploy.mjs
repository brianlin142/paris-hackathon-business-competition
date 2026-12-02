#!/usr/bin/env node
/* tools/check_deploy.mjs — 部署檢查（F34）：node tools/check_deploy.mjs [網址…]
 *
 * 只打兩個公開的 GET（不登入、不寫入）：
 *   /api/v1/auth/status → 帳號資料庫是否接上、版本
 *   /api/ai             → AI 是否接上、供應商、是否需要團隊密碼、可選模型數、版本
 * 每一項列出正常或有問題，有問題時說明要去 Vercel 設定什麼。有本機 git 時，也比對版本是不是本機最新的 commit。
 * 沒給網址時檢查正式網站（Brian 的 Vercel）、伺服器版（ballast-server，只在 tailnet 裡連得到）與備份（Aaron 的專案）。
 * 伺服器版連不到時顯示「連不到（要在 tailnet 裡）」，不算問題；正式網站與伺服器版的版本不同時標紅（R19，F56）。
 * 隊友網址（RADAR_PUBLIC_URL，Cloudflare Access）只檢查「未登入時有沒有被轉到 Access 登入頁」，直接拿到網站內容標紅（R17）。有問題時以代碼 1 結束。
 * 測試：tools/test_deploy.mjs 匯入 inspect()、render()，用假的 fetch 檢查判讀（不需要網路）。
 */
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

// 隊友用的公開網址（Cloudflare Tunnel＋Access，tunnel 由 ballast repo 管理）。網域還沒買：買好後填進來，例如 "https://radar.example.com"
export const RADAR_PUBLIC_URL = "https://radar.brianbrooks.dev";

// [標籤, 網址, 選項]：tailnet＝只在 Tailscale 裡連得到（連不到不算問題）；compare＝要跟其他 compare 的網址部署同一個 commit（R19）；
// access＝前面有 Cloudflare Access：未登入時一定要被轉到 Access 登入頁，直接拿到網站內容要標紅（R17）
export const SITES = [
  ["正式（Brian 的 Vercel）", "https://product-intel-radar.vercel.app", { compare: true }],
  ["伺服器（ballast-server，Tailscale）", "https://ballast-server.tail28c525.ts.net:9443", { compare: true, tailnet: true }],
  ...(RADAR_PUBLIC_URL ? [["伺服器（隊友網址，Cloudflare Access）", RADAR_PUBLIC_URL, { access: true }]] : []),
  ["備份（Aaron 的專案）", "https://product-intel-radar-taupe.vercel.app", {}],
];
export const TIMEOUT_MS = 8000;

async function getJSON(fetchImpl, url) {
  try {
    const res = await fetchImpl(url, { headers: { accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
    const body = await res.json().catch(() => null);
    return { status: res.status, body };
  } catch (e) { return { status: 0, body: null, error: e.message || String(e) }; }
}

/** 檢查一個網址；回傳 { url, rows:[{ item, ok, value, fix }], version, problems } */
/** 有 Cloudflare Access 擋在前面的網址：不帶登入發請求，要被轉到 *.cloudflareaccess.com（F56、R17）。 */
export async function inspectAccess(url, fetchImpl = fetch) {
  const base = url.replace(/\/$/, ""), rows = [];
  const add = (item, ok, value, fix = "") => rows.push({ item, ok, value, fix });
  let res;
  try { res = await fetchImpl(base + "/", { redirect: "manual", headers: { accept: "text/html" }, cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) }); }
  catch (e) { add("連線", false, "連不上", `網址打不開（${e.message || e}）：網域、DNS 或 Cloudflare Tunnel 還沒好？`); return { url: base, rows, version: null, deploy: null, access: true, problems: 1 }; }
  const loc = (res.headers.get && res.headers.get("location")) || "";
  let host = "";
  try { host = loc ? new URL(loc, base).hostname : ""; } catch (e) {}
  if (res.status >= 300 && res.status < 400 && /(^|\.)cloudflareaccess\.com$/.test(host)) add("Access 保護", true, "有 Access 保護（正常）：未登入會被轉到 Cloudflare 的登入頁");
  else if (res.status >= 200 && res.status < 300) add("Access 保護", false, "沒有 Access 保護：未登入就拿到網站內容", "立刻到 Cloudflare 網站為這個網址建 Access 應用程式；來不及就請 ballast 那邊先停掉這條路由（R17）");
  else add("Access 保護", false, `看不出來（HTTP ${res.status}${host ? "，轉到 " + host : ""}）`, "用沒登入的瀏覽器打開確認：應該先看到 Cloudflare 的登入頁");
  return { url: base, rows, version: null, deploy: null, access: true, problems: rows.filter((r) => !r.ok).length };
}

export async function inspect(url, fetchImpl = fetch, { expected, tailnet = false, access = false } = {}) {
  if (access) return inspectAccess(url, fetchImpl);
  const base = url.replace(/\/$/, ""), rows = [];
  const add = (item, ok, value, fix = "") => rows.push({ item, ok, value, fix });
  const st = await getJSON(fetchImpl, base + "/api/v1/auth/status");
  const auth = st.body && st.body.data;
  if (!st.status && tailnet) { add("連線", true, "連不到（要在 tailnet 裡）", "這台電腦的 Tailscale 有開嗎？伺服器開著嗎？（ballast 的 docs/server.md 第 7 節）"); return { url: base, rows, version: null, deploy: null, skipped: true, problems: 0 }; }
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
  const deploy = (ai && ai.deploy) || (auth && auth.deploy) || null;
  if (st.status && deploy) add("部署位置", true, { vercel: "Vercel", server: "伺服器（ballast-server）", dev: "本機開發" }[deploy] || deploy);
  if (st.status) {
    if (!version) add("版本", false, "不明", "回應沒有 version 欄位：這個網址跑的是加版本欄位（F33）之前的舊程式，請重新部署");
    else if (versions.length === 2 && versions[0] !== versions[1]) add("版本", false, versions.join(" ≠ "), "兩支 API 的版本不同：部署可能還沒完成，等一下再檢查");
    else if (expected && version !== expected && /^[0-9a-f]{7}$/.test(version)) add("版本", false, version, `不是本機最新的 commit（${expected}）：還沒部署最新版，或 GitHub 還沒 push`);
    else add("版本", true, version + (expected && version === expected ? "（本機最新的 commit）" : version === "cli" ? "（從本機用 CLI 部署，沒有 commit 資訊）" : ""));
  }
  return { url: base, rows, version, deploy, problems: rows.filter((r) => !r.ok).length };
}

/** 要部署同一個 commit 的網址（compare）彼此比對版本；回傳問題清單（R19）。連不到的不比。 */
export function crossCheck(results) {
  const vs = results.filter((r) => r.compare && !r.skipped && r.version);
  const distinct = [...new Set(vs.map((r) => r.version))];
  return distinct.length > 1 ? [`兩邊版本不同：${vs.map((r) => `${r.label || r.url} ${r.version}`).join("、")}（R19：Vercel 與伺服器要部署同一個 commit；伺服器跑 scripts/server_update.sh，Vercel 要 push 或 Redeploy）`] : [];
}

/** 把檢查結果排成文字；color=false 時不加顏色（測試用） */
export function render(results, { color = true, cross = [] } = {}) {
  const red = (s) => (color ? `\x1b[31m${s}\x1b[0m` : s), green = (s) => (color ? `\x1b[32m${s}\x1b[0m` : s);
  const out = [];
  for (const r of results) {
    out.push(`\n${r.label ? r.label + "　" : ""}${r.url}`);
    for (const row of r.rows) out.push(`  ${row.ok ? green("✓") : red("✗")} ${row.item}：${row.ok ? row.value : red(row.value)}${row.fix ? `\n      → ${row.fix}` : ""}`);
    out.push(r.skipped ? "  （略過）" : r.problems ? red(`  共 ${r.problems} 項要處理`) : green("  全部正常"));
  }
  for (const c of cross) out.push("\n" + red("✗ " + c));
  return out.join("\n");
}

function localHead() {
  try { return execFileSync("git", ["rev-parse", "--short=7", "HEAD"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch (e) { return null; }
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  const args = process.argv.slice(2), targets = args.length ? args.map((u) => ["", u, {}]) : SITES, expected = localHead();
  const results = [];
  for (const [label, url, opt = {}] of targets) results.push(Object.assign({ label, compare: !!opt.compare }, await inspect(url, fetch, { expected, tailnet: !!opt.tailnet, access: !!opt.access })));
  if (!args.length && !RADAR_PUBLIC_URL) console.log("\n（隊友網址 radar.<網域> 還沒設定：網域買好後填進 tools/check_deploy.mjs 的 RADAR_PUBLIC_URL）");
  const cross = crossCheck(results);
  console.log(render(results, { color: process.stdout.isTTY, cross }));
  if (expected) console.log(`\n（本機最新的 commit：${expected}；GitHub 上的版本以 push 之後為準）`);
  process.exit(results.some((r) => r.problems) || cross.length ? 1 : 0);
}
