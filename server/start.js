/* server/start.js — 伺服器版（正式模式）的入口：`npm start`（F52）。ballast-server 的容器跑這支（Dockerfile）。
 * 跟 dev-server.js 用同一份路由（server/app.js）；差別：不轉發 AI（AI_PROXY 不用）、關掉記憶體資料庫（ACCT_MEMORY）、
 * TRUST_PROXY=1 時信任 tailscale serve 帶來的 X-Forwarded-Proto／-Host。HOST 預設 127.0.0.1。 */
if (process.env.ACCT_MEMORY) { console.warn("[server] 正式模式不使用 ACCT_MEMORY（記憶體資料庫），已忽略"); delete process.env.ACCT_MEMORY; }
const { createApp, listen } = await import("./app.js");
const { version, deploy } = await import("../api/_acct/version.js");
const { order } = await import("../api/_ai/providers.js");

const trustProxy = process.env.TRUST_PROXY === "1";
const server = await listen(createApp({ mode: "prod", trustProxy }));
const a = server.address();
console.log(`[server] 市場數據整合系統（正式模式）http://${a.address}:${a.port}　版本 ${version()}　部署 ${deploy()}　AI ${order().join(" → ") || "沒有金鑰（示範模式）"}　信任代理 ${trustProxy ? "是" : "否"}`);
const stop = (sig) => { console.log(`[server] 收到 ${sig}，關閉中`); server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 5000).unref(); };
process.on("SIGTERM", () => stop("SIGTERM"));
process.on("SIGINT", () => stop("SIGINT"));
