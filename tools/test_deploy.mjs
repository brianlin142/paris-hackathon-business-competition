/* tools/test_deploy.mjs — 部署版本與檢查指令的測試 DP01–DP03（不需要網路）：node tools/test_deploy.mjs
 * 對應 docs/changes/README變更_20261127_第二份_正式網站改回Brian的Vercel.md 第 5 節。 */
process.env.ACCT_MEMORY = "1";
delete process.env.VERCEL; delete process.env.VERCEL_GIT_COMMIT_SHA;
const ai = await import("../api/ai.js"), acct = await import("../api/acct.js");
const { inspect, render, crossCheck, SITES, RADAR_PUBLIC_URL } = await import("./check_deploy.mjs");

let pass = 0, bad = 0;
const check = (name, cond, extra = "") => { if (cond) { pass++; console.log("✓", name); } else { bad++; console.log("✗", name, extra); } };
const aiHealth = async () => (await ai.GET(new Request("http://x/api/ai"))).json();
const authStatus = async () => (await (await acct.GET(new Request("http://x/api/acct?p=auth/status"))).json()).data;

// ---------- DP01 ai 健康檢查帶版本 ----------
let h = await aiHealth();
check("DP01 沒設 VERCEL_GIT_COMMIT_SHA：version 是 dev", h.version === "dev", JSON.stringify(h));
check("DP01 原有欄位都還在（ok、provider、needCode、authorized、models）", ["ok", "provider", "needCode", "authorized", "models"].every((k) => k in h));
process.env.VERCEL_GIT_COMMIT_SHA = "abcdef123456";
h = await aiHealth();
check("DP01 設 VERCEL_GIT_COMMIT_SHA=abcdef123456：version 是 abcdef1", h.version === "abcdef1", h.version);

// ---------- DP02 auth/status 帶版本 ----------
let a = await authStatus();
check("DP02 auth/status 的 version 是 abcdef1", a.version === "abcdef1", JSON.stringify(a));
check("DP02 原有欄位 enabled 還在", a.enabled === true);
delete process.env.VERCEL_GIT_COMMIT_SHA;
a = await authStatus();
check("DP02 沒設時 version 是 dev", a.version === "dev");
process.env.VERCEL = "1";
check("DP02 在 Vercel 上但沒有 commit 資訊（CLI 部署）：version 是 cli", (await authStatus()).version === "cli" && (await aiHealth()).version === "cli");
delete process.env.VERCEL;

// ---------- DP03 檢查指令判讀（假的 fetch） ----------
const fake = (routes) => async (url) => {
  const path = new URL(url).pathname, r = routes[path];
  if (r === "down") throw new TypeError("getaddrinfo ENOTFOUND");
  if (!r) return new Response("Not found", { status: 404 });
  return new Response(JSON.stringify(r), { status: 200, headers: { "content-type": "application/json" } });
};
const good = fake({
  "/api/v1/auth/status": { data: { enabled: true, version: "4e08a86" }, meta: {} },
  "/api/ai": { ok: true, provider: "ollama", needCode: true, authorized: false, models: [1, 2, 3, 4, 5, 6], version: "4e08a86" },
});
const r1 = await inspect("https://good.example", good, { expected: "4e08a86" });
const t1 = render([r1], { color: false });
check("DP03 全部接上：沒有問題", r1.problems === 0, t1);
check("DP03 全部接上：輸出寫「全部正常」並列出版本與供應商", /全部正常/.test(t1) && /4e08a86/.test(t1) && /ollama/.test(t1) && /6 個可選模型/.test(t1));

const old = fake({ "/api/v1/auth/status": { data: { enabled: false }, meta: {} }, "/api/ai": { ok: false, needCode: false, authorized: true, models: [] } });   // Brian 的網址切換前的樣子
const r2 = await inspect("https://old.example", old);
const t2 = render([r2], { color: false });
check("DP03 全部沒接：標出帳號資料庫、AI、版本三項問題", r2.problems === 3, t2);
check("DP03 全部沒接：說明缺哪些設定", /KV_REST_API_URL/.test(t2) && /AUTH_SECRET/.test(t2) && /OLLAMA_API_KEY/.test(t2) && /舊程式/.test(t2));

const r3 = await inspect("https://down.example", fake({ "/api/v1/auth/status": "down", "/api/ai": "down" }));
check("DP03 連不上：標出連線問題", r3.problems === 1 && /連不上/.test(render([r3], { color: false })));
const r4 = await inspect("https://stale.example", good, { expected: "9999999" });
check("DP03 版本不是本機最新的 commit：標出來", r4.problems === 1 && /不是本機最新的 commit/.test(render([r4], { color: false })));
const r5 = await inspect("https://nocode.example", fake({ "/api/v1/auth/status": { data: { enabled: true, version: "abc1234" } }, "/api/ai": { ok: true, provider: "ollama", needCode: false, models: [], version: "abc1234" } }));
check("DP03 沒設團隊密碼：提醒設定 ACCESS_CODE", r5.problems === 1 && /ACCESS_CODE/.test(render([r5], { color: false })));

// ---------- DP04 伺服器版（F56，ballast-server） ----------
check("DP04 預設清單有正式、伺服器（Tailscale）、備份；伺服器標 tailnet，正式與伺服器要比對版本；隊友網址填了才列入", SITES.length === (RADAR_PUBLIC_URL ? 4 : 3) && SITES[1][1].includes("ballast-server") && SITES[1][2].tailnet && SITES[0][2].compare && SITES[1][2].compare && !SITES.at(-1)[2].compare);
const r6 = await inspect("https://ballast-server.example:9443", fake({ "/api/v1/auth/status": "down", "/api/ai": "down" }), { tailnet: true });
check("DP04 伺服器連不到（不在 tailnet）：顯示「連不到（要在 tailnet 裡）」，不算問題", r6.skipped && r6.problems === 0 && /要在 tailnet 裡/.test(render([r6], { color: false })));
const srv = fake({ "/api/v1/auth/status": { data: { enabled: true, version: "abc1234", deploy: "server" } }, "/api/ai": { ok: true, provider: "gemini", needCode: true, models: [], version: "abc1234", deploy: "server" } });
const r7 = await inspect("https://ballast-server.example:9443", srv, { tailnet: true });
check("DP04 列出部署位置（伺服器）", /部署位置：伺服器（ballast-server）/.test(render([r7], { color: false })) && r7.deploy === "server");
const same = crossCheck([{ label: "正式", compare: true, version: "abc1234" }, { label: "伺服器", compare: true, version: "abc1234" }, { label: "備份", compare: false, version: "0000000" }]);
const diff = crossCheck([{ label: "正式", compare: true, version: "abc1234" }, { label: "伺服器", compare: true, version: "def5678" }]);
const skip = crossCheck([{ label: "正式", compare: true, version: "abc1234" }, { label: "伺服器", compare: true, skipped: true, version: null }]);
check("DP04 正式與伺服器版本相同 → 沒問題；備份不比", same.length === 0);
check("DP04 兩邊版本不同 → 標出來（R19）", diff.length === 1 && /版本不同/.test(diff[0]) && /def5678/.test(render([], { color: false, cross: diff })));
check("DP04 伺服器連不到時不比版本", skip.length === 0);

// ---------- DP05 隊友網址（Cloudflare Access，R17） ----------
const acc = (status, headers = {}, body = "") => async (url, init) => { if (init && init.redirect !== "manual") throw new Error("要用 redirect: manual"); return new Response(body, { status, headers }); };
let ra = await inspect("https://radar.example.com", acc(302, { location: "https://team.cloudflareaccess.com/cdn-cgi/access/login/radar.example.com?kid=x" }), { access: true });
check("DP05 未登入被轉到 *.cloudflareaccess.com → 「有 Access 保護（正常）」", ra.problems === 0 && /有 Access 保護（正常）/.test(render([ra], { color: false })));
ra = await inspect("https://radar.example.com", acc(200, { "content-type": "text/html" }, "<html>市場數據整合系統</html>"), { access: true });
check("DP05 未登入就拿到網站內容 → 標紅（沒有 Access 保護）", ra.problems === 1 && /沒有 Access 保護/.test(render([ra], { color: false })));
ra = await inspect("https://radar.example.com", acc(302, { location: "https://evil.example/login" }), { access: true });
check("DP05 轉到別的地方 → 看不出來、標紅", ra.problems === 1 && /看不出來/.test(render([ra], { color: false })));
ra = await inspect("https://radar.example.com", async () => { throw new TypeError("getaddrinfo ENOTFOUND"); }, { access: true });
check("DP05 連不上（網域或 tunnel 還沒好）→ 標紅", ra.problems === 1 && /連不上/.test(render([ra], { color: false })));
check("DP05 有 Access 的網址不參加版本比對", crossCheck([{ compare: true, version: "abc1234" }, { compare: false, access: true, version: null }]).length === 0);

console.log(bad ? `\n${bad} 項失敗、${pass} 項通過` : `\n全部通過（${pass} 項）`);
process.exit(bad ? 1 : 0);
