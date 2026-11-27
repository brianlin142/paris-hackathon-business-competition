/* dev-server.js — 本機測試用：提供網頁檔案，並把 /api/ai、/api/agent、/api/kb、/api/v1 轉給 api/ 底下對應的程式（部署到 Vercel 時不會用到這支） */
import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { Readable } from "node:stream";
import * as ai from "./api/ai.js";
import * as acct from "./api/acct.js";
import * as sync from "./api/sync.js";
import * as files from "./api/files.js";
import * as kb from "./api/kb.js";
import * as agent from "./api/agent.js";
import { order as aiOrder } from "./api/_ai/providers.js";

const PORT = Number(process.env.PORT) || 3000;
const ROOT = process.cwd();
// 沒有自己的金鑰時，AI 請求轉給已部署的網站（可用環境變數 AI_PROXY 改網址，AI_PROXY=off 關閉）
const HAS_KEY = aiOrder().length > 0; // GEMINI_API_KEY、GROQ_API_KEY、OLLAMA_API_KEY、ANTHROPIC_API_KEY 任一個（F42）
const PROXY = HAS_KEY || process.env.AI_PROXY === "off" ? "" : (process.env.AI_PROXY || "https://product-intel-radar.vercel.app").replace(/\/$/, "");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml" };

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  if (url.pathname.startsWith("/api/v1/")) {   // 帳號 API：對應 vercel.json 的 rewrite；沒設資料庫時回報 enabled:false，網站改用本機模式
    const kind = url.pathname.startsWith("/api/v1/shared/") ? "sync" : url.pathname.startsWith("/api/v1/files/") ? "files" : "acct";   // 對應 vercel.json 的 3 條 rewrite
    const handler = { sync, files, acct }[kind][req.method];
    if (!handler) { res.writeHead(405).end(); return; }
    const chunks = []; if (req.method !== "GET") for await (const ch of req) chunks.push(ch);
    const target = new URL("/api/" + kind, url); target.searchParams.set("p", url.pathname.slice("/api/v1/".length));
    for (const [k, v] of url.searchParams) if (k !== "p") target.searchParams.set(k, v);   // 例如 sync?since=、files/raw?path=
    const response = await handler(new Request(target, { method: req.method, headers: req.headers, body: req.method === "GET" ? undefined : Buffer.concat(chunks) }));
    res.writeHead(response.status, Object.fromEntries(response.headers)).end(Buffer.from(await response.arrayBuffer()));
    return;
  }
  if (url.pathname.startsWith("/api/kb/")) {   // 知識庫（F41，只在本機）：對應 vercel.json 的 /api/kb/:path* → /api/kb?p=
    if (req.method !== "GET") { res.writeHead(405).end(); return; }
    const target = new URL("/api/kb", url); target.searchParams.set("p", url.pathname.slice("/api/kb/".length));
    for (const [k, v] of url.searchParams) if (k !== "p") target.searchParams.set(k, v);
    const response = await kb.GET(new Request(target, { headers: req.headers }));
    res.writeHead(response.status, Object.fromEntries(response.headers)).end(Buffer.from(await response.arrayBuffer()));
    return;
  }
  if (url.pathname === "/api/ai" && PROXY) {
    // 這台電腦沒有 AI 金鑰：把請求轉給已部署的網站（金鑰只在那邊）。團隊密碼由瀏覽器帶的 x-access-code 驗證，不需要在本機放任何秘密。
    try {
      const ctl = new AbortController();
      res.on("close", () => ctl.abort());
      const headers = { "content-type": req.headers["content-type"] || "application/json", "x-access-code": req.headers["x-access-code"] || "" };
      const chunks = []; if (req.method !== "GET") for await (const ch of req) chunks.push(ch);   // 請求內容先收完整再送（遇到轉址時串流內容無法重送）
      const up = await fetch(PROXY + "/api/ai", { method: req.method, headers, body: req.method === "GET" ? undefined : Buffer.concat(chunks), signal: ctl.signal });
      res.writeHead(up.status, Object.fromEntries(up.headers));
      if (!up.body) { res.end(); return; }
      const body = Readable.fromWeb(up.body);
      res.on("close", () => body.destroy());
      body.pipe(res);
    } catch (e) { console.error("AI 轉發失敗：", e); if (!res.headersSent) res.writeHead(502, { "content-type": "application/json" }); res.end(JSON.stringify({ error: "upstream_error" })); }
    return;
  }
  if (url.pathname === "/api/ai" || url.pathname === "/api/agent") {   // AI 代理與 AI agent（F43）：都用串流回應
    const handler = (url.pathname === "/api/ai" ? ai : agent)[req.method];
    if (!handler) { res.writeHead(405).end(); return; }
    const ctl = new AbortController();
    res.on("close", () => ctl.abort());
    const request = new Request(url, { method: req.method, headers: req.headers, body: req.method === "GET" ? undefined : Readable.toWeb(req), duplex: "half", signal: ctl.signal });
    const response = await handler(request);
    res.writeHead(response.status, Object.fromEntries(response.headers));
    if (!response.body) { res.end(); return; }
    const body = Readable.fromWeb(response.body);
    res.on("close", () => body.destroy());
    body.pipe(res);
    return;
  }
  const path = normalize(join(ROOT, decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname)));
  if (!path.startsWith(ROOT) || path.includes("node_modules") || /\.env/.test(path)) { res.writeHead(403).end(); return; }
  try { const data = await readFile(path); res.writeHead(200, { "content-type": TYPES[extname(path)] || "application/octet-stream" }).end(data); }
  catch (e) { res.writeHead(404).end("Not found"); }
}).listen(PORT, () => console.log(`市場數據整合系統：http://localhost:${PORT}${PROXY ? `\nAI：沒有本機金鑰，轉用 ${PROXY}（要輸入團隊密碼）` : `\nAI：本機金鑰，供應商順序 ${aiOrder().join(" → ")}`}`));
