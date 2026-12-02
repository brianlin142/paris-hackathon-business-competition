/* tools/test_server.mjs — 伺服器版（ballast-server）的測試 SV01–SV07（不需要網路、不需要 Docker）：node tools/test_server.mjs
 * 對應 docs/changes/README變更_20261202_部署到ballast-server.md 第 7.1 節。用真的 server/app.js 起一個只聽 127.0.0.1 的伺服器測。 */
import { readFileSync, readdirSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
for (const k of ["KV_REST_API_URL", "KV_REST_API_TOKEN", "UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN", "AUTH_SECRET", "BLOB_READ_WRITE_TOKEN", "GEMINI_API_KEY", "GROQ_API_KEY", "OLLAMA_API_KEY", "ANTHROPIC_API_KEY", "ACCESS_CODE", "HOST", "TRUST_PROXY", "VERCEL", "VERCEL_GIT_COMMIT_SHA", "GIT_COMMIT_SHA", "DEPLOY_TARGET", "ACCT_MEMORY", "AI_PROVIDERS"]) delete process.env[k];
process.env.KB_DB_PATH = "/nonexistent/kb.db"; // 伺服器版的映像沒有 kb/data/（.dockerignore）
const { createApp, listen, ROUTES, MODULES, matchRoute, blockedStatic, publicUrl } = await import("../server/app.js");
const ai = await import("../api/ai.js");
const acct = await import("../api/acct.js");

let pass = 0, bad = 0;
const check = (name, cond, extra = "") => { if (cond) { pass++; console.log("✓", name); } else { bad++; console.log("✗", name, extra); } };
const serve = async (opts) => { const s = await listen(createApp({ root: ROOT, ...opts }), { port: 0 }); return { s, base: `http://127.0.0.1:${s.address().port}` }; };

// ---------- SV01 路由一致 ----------
const apiModules = readdirSync(join(ROOT, "api")).filter((f) => f.endsWith(".js")).map((f) => f.replace(/\.js$/, ""));
const routed = new Set(ROUTES.map((r) => r.module));
check("SV01 api/ 底下每個處理函式都有路由", apiModules.every((m) => routed.has(m) && MODULES[m]), `api/：${apiModules.join(",")}；路由：${[...routed].join(",")}`);
const devSrc = readFileSync(join(ROOT, "dev-server.js"), "utf8"), startSrc = readFileSync(join(ROOT, "server/start.js"), "utf8");
check("SV01 npm run dev 與 npm start 用同一份路由（都用 server/app.js 的 createApp，沒有自己的路由）", /from "\.\/server\/app\.js"/.test(devSrc) && /createApp\(/.test(devSrc) && /import\("\.\/app\.js"\)/.test(startSrc) && /createApp\(/.test(startSrc) && !/pathname\.startsWith\("\/api/.test(devSrc));
const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
check("SV01 npm start 跑 server/start.js", /server\/start\.js/.test(pkg.scripts.start || ""));
const vercelRewrites = JSON.parse(readFileSync(join(ROOT, "vercel.json"), "utf8")).rewrites.map((r) => r.source.replace(/:path\*$/, ""));
check("SV01 vercel.json 的每條 rewrite 在伺服器版都有對應路由（順序：shared、files 在 v1 前面）", vercelRewrites.every((src) => ROUTES.some((r) => r.prefix === src)) && matchRoute("/api/v1/shared/sync").module === "sync" && matchRoute("/api/v1/files/status").module === "files" && matchRoute("/api/v1/auth/status").module === "acct");

// ---------- SV02 預設只聽本機 ----------
let { s, base } = await serve({ mode: "prod" });
check("SV02 沒設 HOST 時伺服器綁 127.0.0.1", s.address().address === "127.0.0.1", s.address().address);

// ---------- SV03 健康檢查 ----------
let r = await fetch(base + "/healthz");
check("SV03 /healthz 回 {ok:true}（沒設任何外部服務的環境變數）", r.status === 200 && (await r.json()).ok === true);

// 回應格式跟 Vercel 相同（同一批處理函式）
r = await (await fetch(base + "/api/v1/auth/status")).json();
check("/api/v1/auth/status 經伺服器版：格式跟 Vercel 相同（data.enabled、version、deploy）", r.data && "enabled" in r.data && "version" in r.data && "deploy" in r.data);
r = await (await fetch(base + "/api/ai")).json();
check("/api/ai 經伺服器版：沒有金鑰時 ok:false（示範模式），有 version、deploy", r.ok === false && "version" in r && "deploy" in r);
r = await fetch(base + "/api/kb/search?q=x");
check("/api/kb/search 經伺服器版：沒有知識庫時回本機版限定", (await r.json()).reason === "local_only");
check("/api/kb 只收 GET", (await fetch(base + "/api/kb/search?q=x", { method: "POST" })).status === 405);

// 靜態檔與不送出的路徑
check("靜態檔：首頁 200", (await fetch(base + "/")).status === 200);
const blocked = ["/.env", "/.env.example", "/.git/config", "/.claude/settings.json", "/api/ai.js", "/server/app.js", "/kb/data/kb.db", "/node_modules/@vercel/blob/package.json", "/%2e%2e/etc/passwd"];
const codes = await Promise.all(blocked.map(async (p) => (await fetch(base + p)).status));
check("靜態檔：.env、點開頭、API 與伺服器原始碼、知識庫資料、node_modules、跳出網站資料夾都擋（403／404）", codes.every((c) => c === 403 || c === 404), JSON.stringify(Object.fromEntries(blocked.map((p, i) => [p, codes[i]]))));
check("blockedStatic：點開頭、api/、server/、kb/data/ 擋；js/、assets/ 不擋", blockedStatic("/.git/x") && blockedStatic("/api/ai.js") && blockedStatic("/server/start.js") && blockedStatic("/kb/data/x") && !blockedStatic("/js/api.js") && !blockedStatic("/assets/library/a.pdf") && !blockedStatic("/kb/build.py"));
s.close();

// ---------- SV04 代理後面 ----------
const echo = { GET: async (req) => new Response(JSON.stringify({ url: req.url }), { headers: { "content-type": "application/json" } }) };
const fakeMods = { ...MODULES, ai: echo, acct: echo };
({ s, base } = await serve({ mode: "prod", trustProxy: true, modules: fakeMods }));
r = await (await fetch(base + "/api/ai", { headers: { "x-forwarded-proto": "https", "x-forwarded-host": "ballast-server.tail28c525.ts.net:9443" } })).json();
check("SV04 TRUST_PROXY=1、帶 X-Forwarded-Proto: https 時，處理函式看到的是 https 的對外網址", r.url === "https://ballast-server.tail28c525.ts.net:9443/api/ai", r.url);
r = await (await fetch(base + "/api/v1/auth/status?x=1", { headers: { "x-forwarded-proto": "https", "x-forwarded-host": "ballast-server.tail28c525.ts.net:9443" } })).json();
check("SV04 /api/v1 的轉接也用對外網址，並帶上 p 與原本的查詢參數", r.url === "https://ballast-server.tail28c525.ts.net:9443/api/acct?p=auth%2Fstatus&x=1", r.url);
s.close();
({ s, base } = await serve({ mode: "prod", trustProxy: false, modules: fakeMods }));
r = await (await fetch(base + "/api/ai", { headers: { "x-forwarded-proto": "https", "x-forwarded-host": "evil.example" } })).json();
check("SV04 沒設 TRUST_PROXY 時不信任這兩個標頭", r.url.startsWith("http://127.0.0.1:"), r.url);
s.close();
check("publicUrl：多個代理時取第一個值", publicUrl({ url: "/x", headers: { host: "a", "x-forwarded-proto": "https, http", "x-forwarded-host": "b:9443, c" } }, true).href === "https://b:9443/x");
process.env.ACCT_MEMORY = "1";
({ s, base } = await serve({ mode: "prod" }));
const lg = await fetch(base + "/api/v1/auth/login", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-proto": "https" }, body: JSON.stringify({ email: "pm@radar.demo", password: "cardif2026", device: "test" }) });
const lgBody = await lg.json();
check("SV04 登入不用 cookie（token 放在回應內容，前端存在瀏覽器）：回應沒有 Set-Cookie，所以代理後面不用另外處理", lg.status === 200 && !lg.headers.get("set-cookie") && !!(lgBody.data && lgBody.data.token), JSON.stringify(lgBody).slice(0, 120));
s.close();
delete process.env.ACCT_MEMORY;

// ---------- SV05 compose 檔 ----------
const compose = readFileSync(join(ROOT, "deploy/server/compose.yml"), "utf8");
const code = compose.split("\n").map((l) => l.replace(/#.*$/, "")).join("\n");
const ports = [...code.matchAll(/^\s*-\s*"?([^"\n]+)"?\s*$/gm)].map((m) => m[1]).filter((p) => /:\d+$/.test(p) && /\d+:\d+/.test(p));
check("SV05 compose 的 name 是 product-intel-radar", /^name:\s*product-intel-radar\s*$/m.test(code));
check("SV05 每個 port 都只綁 127.0.0.1", ports.length > 0 && ports.every((p) => p.startsWith("127.0.0.1:")), JSON.stringify(ports));
check("SV05 沒有任何名稱含 ballast（不碰 ballast，R18）", !/ballast/i.test(code));
check("SV05 沒有 volume", !/^\s*volumes\s*:/m.test(code));
check("SV05 有 restart: unless-stopped 和記憶體上限、健康檢查打 /healthz", /restart:\s*unless-stopped/.test(code) && /mem_limit:\s*\d+[mg]/i.test(code) && /healthcheck:[\s\S]*\/healthz/.test(code));

// ---------- SV06 映像不含祕密 ----------
const di = readFileSync(join(ROOT, ".dockerignore"), "utf8").split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
check("SV06 .dockerignore 含 .env、.env.*、kb/data/、node_modules/、.git/", [".env", ".env.*", "kb/data/", "node_modules/", ".git/"].every((x) => di.includes(x)), JSON.stringify(di));
check("SV06 沒有把 .env.example 排除", di.includes("!.env.example") && !di.includes(".env.example"));
const dockerfile = readFileSync(join(ROOT, "Dockerfile"), "utf8");
check("SV06 Dockerfile：官方 Node 映像、只裝執行需要的套件、非 root 使用者", /^FROM node:\d+/m.test(dockerfile) && /npm ci --omit=dev/.test(dockerfile) && /^USER node$/m.test(dockerfile));

// ---------- SV07 版本與部署位置 ----------
const health = async () => (await ai.GET(new Request("http://x/api/ai"))).json();
const status = async () => (await (await acct.GET(new Request("http://x/api/acct?p=auth/status"))).json()).data;
process.env.GIT_COMMIT_SHA = "abcdef123456"; process.env.DEPLOY_TARGET = "server";
let h = await health(), a2 = await status();
check("SV07 伺服器版：version 是 GIT_COMMIT_SHA 前 7 碼、deploy 是 server（/api/ai 與 auth/status 一致）", h.version === "abcdef1" && h.deploy === "server" && a2.version === "abcdef1" && a2.deploy === "server", JSON.stringify([h.version, h.deploy, a2.version, a2.deploy]));
delete process.env.GIT_COMMIT_SHA; delete process.env.DEPLOY_TARGET;
process.env.VERCEL = "1"; process.env.VERCEL_GIT_COMMIT_SHA = "1234567890ab";
h = await health();
check("SV07 Vercel：deploy 是 vercel、version 是 VERCEL_GIT_COMMIT_SHA 前 7 碼", h.deploy === "vercel" && h.version === "1234567");
delete process.env.VERCEL; delete process.env.VERCEL_GIT_COMMIT_SHA;
h = await health();
check("SV07 都沒設：deploy、version 都是 dev", h.deploy === "dev" && h.version === "dev");

// ---------- 更新腳本（F54）的靜態檢查 ----------
const upd = readFileSync(join(ROOT, "scripts/server_update.sh"), "utf8");
check("F54 更新腳本：pull --ff-only、先 build 再 up（建置失敗時舊容器照常跑）、支援 --no-pull、傳入 GIT_COMMIT_SHA、等 healthy", /git pull --ff-only/.test(upd) && upd.indexOf("$COMPOSE build") < upd.indexOf("$COMPOSE up -d") && /--no-pull/.test(upd) && /export GIT_COMMIT_SHA/.test(upd) && /healthy/.test(upd));
check("F54 更新腳本不印 .env（沒有 cat／source .env）", !/(cat|source|\.)\s+\.env\b/.test(upd.replace(/\[ -f \.env \]/g, "")));

console.log(`\n${pass} 通過，${bad} 失敗`);
process.exitCode = bad ? 1 : 0;
