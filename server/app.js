/* server/app.js — 網站的 HTTP 處理（F52）：本機開發 `npm run dev`（dev-server.js）與伺服器版 `npm start`（server/start.js）共用。
 * 路由清單只在這裡（ROUTES），兩邊不會不同步；API 的邏輯都在 api/*.js（跟 Vercel 部署的是同一批處理函式），這裡只負責轉接。
 *   mode "dev"：沒有 AI 金鑰時把 /api/ai 轉給 aiProxy（AI_PROXY）。
 *   mode "prod"：不轉發；ACCT_MEMORY 由 server/start.js 關掉。
 * trustProxy（TRUST_PROXY=1，只在伺服器版）：在 tailscale serve 後面時，用 X-Forwarded-Proto／-Host 組出使用者看到的網址（F55）。 */
import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize, sep } from "node:path";
import { Readable } from "node:stream";
import * as ai from "../api/ai.js";
import * as acct from "../api/acct.js";
import * as sync from "../api/sync.js";
import * as files from "../api/files.js";
import * as kb from "../api/kb.js";
import * as agent from "../api/agent.js";
import * as pdf from "../api/pdf.js";
import * as rag from "../api/rag.js";

export const MODULES = { ai, acct, sync, files, kb, agent, pdf, rag };

// 路由清單（對應 vercel.json 的 rewrites 與 api/*.js）。kind：buffered＝收完整個請求再交給處理函式；stream＝串流回應（AI）
export const ROUTES = [
  { prefix: "/api/v1/shared/", module: "sync", rewrite: "/api/sync", kind: "buffered" },
  { prefix: "/api/v1/files/", module: "files", rewrite: "/api/files", kind: "buffered" },
  { prefix: "/api/v1/", module: "acct", rewrite: "/api/acct", kind: "buffered" },
  { prefix: "/api/kb/", module: "kb", rewrite: "/api/kb", kind: "buffered", methods: ["GET"] },
  { path: "/api/ai", module: "ai", kind: "stream" },
  { path: "/api/agent", module: "agent", kind: "stream" },
  { path: "/api/rag", module: "rag", kind: "stream", methods: ["GET"] },
  { path: "/api/pdf", module: "pdf", kind: "stream", methods: ["GET"] },
];
export const matchRoute = (pathname) => ROUTES.find((r) => (r.path ? pathname === r.path : pathname.startsWith(r.prefix))) || null;

const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif", ".svg": "image/svg+xml", ".ico": "image/x-icon",
  ".pdf": "application/pdf", ".txt": "text/plain; charset=utf-8", ".csv": "text/csv; charset=utf-8", ".md": "text/markdown; charset=utf-8",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};
// 不當成靜態檔送出的路徑：點開頭（.env、.git、.claude）、node_modules、API 與伺服器原始碼、本機知識庫資料
export const blockedStatic = (rel) => {
  const segs = rel.split(/[\\/]+/).filter(Boolean);
  return segs.some((s) => s.startsWith(".") || s === "node_modules") || /^(api|server)(\/|$)/.test(segs.join("/")) || /^kb\/data(\/|$)/.test(segs.join("/"));
};

/** 使用者看到的網址：預設用 Host；trustProxy 時改信 X-Forwarded-Proto／-Host（tailscale serve 會帶）。 */
export function publicUrl(req, trustProxy) {
  const h = req.headers;
  const first = (v) => String(v || "").split(",")[0].trim();
  const proto = trustProxy && first(h["x-forwarded-proto"]) ? first(h["x-forwarded-proto"]) : "http";
  const host = (trustProxy && first(h["x-forwarded-host"])) || h.host || "localhost";
  return new URL(req.url, `${proto}://${host}`);
}

const json = (res, status, body) => res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }).end(JSON.stringify(body));

async function sendResponse(res, response, streaming) {
  res.writeHead(response.status, Object.fromEntries(response.headers));
  if (!response.body) { res.end(); return; }
  if (!streaming) { res.end(Buffer.from(await response.arrayBuffer())); return; }
  const body = Readable.fromWeb(response.body);
  res.on("close", () => body.destroy());
  body.pipe(res);
}

/** 建立 (req, res) 處理函式。opts：{ mode:"dev"|"prod", root, aiProxy, trustProxy, modules }（modules 給測試換掉處理函式） */
export function createApp({ mode = "dev", root = process.cwd(), aiProxy = "", trustProxy = false, modules = MODULES } = {}) {
  const ROOT = normalize(root);
  return async (req, res) => {
    let url;
    try { url = publicUrl(req, trustProxy); } catch (e) { return json(res, 400, { error: "bad_request" }); }
    if (url.pathname === "/healthz") return json(res, 200, { ok: true }); // 不碰任何外部服務（F52）
    const route = matchRoute(url.pathname);
    try {
      if (route && route.module === "ai" && aiProxy && mode === "dev") return await proxyAi(req, res, aiProxy);
      if (route) {
        const handler = (modules[route.module] || {})[req.method];
        if (!handler || (route.methods && !route.methods.includes(req.method))) return res.writeHead(405).end();
        if (route.kind === "stream") {
          const ctl = new AbortController();
          res.on("close", () => ctl.abort());
          const request = new Request(url, { method: req.method, headers: req.headers, body: req.method === "GET" || req.method === "HEAD" ? undefined : Readable.toWeb(req), duplex: "half", signal: ctl.signal });
          return await sendResponse(res, await handler(request), true);
        }
        const chunks = [];
        if (req.method !== "GET" && req.method !== "HEAD") for await (const ch of req) chunks.push(ch);
        const target = new URL(route.rewrite, url);
        target.searchParams.set("p", url.pathname.slice(route.prefix.length));   // 對應 vercel.json 的 rewrite：/api/v1/x → /api/acct?p=x
        for (const [k, v] of url.searchParams) if (k !== "p") target.searchParams.set(k, v);   // 例如 sync?since=、files/raw?path=
        return await sendResponse(res, await handler(new Request(target, { method: req.method, headers: req.headers, body: chunks.length ? Buffer.concat(chunks) : undefined })), false);
      }
    } catch (e) {
      console.error("[server]", url.pathname, e);
      if (!res.headersSent) return json(res, 500, { error: "server_error" });
      return res.end();
    }
    // 靜態檔
    let rel;
    try { rel = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname); } catch (e) { return res.writeHead(400).end(); }
    const path = normalize(join(ROOT, rel));
    if (!(path === ROOT || path.startsWith(ROOT + sep)) || blockedStatic(rel) || /\.env/.test(rel)) return res.writeHead(403).end();
    try {
      const data = await readFile(path);
      res.writeHead(200, { "content-type": TYPES[extname(path).toLowerCase()] || "application/octet-stream" }).end(data);
    } catch (e) { res.writeHead(404).end("Not found"); }
  };
}

// 本機開發：沒有 AI 金鑰時把 AI 請求轉給已部署的網站（金鑰只在那邊；團隊密碼由瀏覽器帶的 x-access-code 驗證）
async function proxyAi(req, res, base) {
  try {
    const ctl = new AbortController();
    res.on("close", () => ctl.abort());
    const headers = { "content-type": req.headers["content-type"] || "application/json", "x-access-code": req.headers["x-access-code"] || "" };
    const chunks = []; if (req.method !== "GET") for await (const ch of req) chunks.push(ch);   // 先收完整再送（遇到轉址時串流內容無法重送）
    const up = await fetch(base + "/api/ai", { method: req.method, headers, body: req.method === "GET" ? undefined : Buffer.concat(chunks), signal: ctl.signal });
    await sendResponse(res, up, true);
  } catch (e) {
    console.error("AI 轉發失敗：", e);
    if (!res.headersSent) res.writeHead(502, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: "upstream_error" }));
  }
}

/** 啟動伺服器。HOST 預設 127.0.0.1（只聽本機，F52、R17）；容器裡設 0.0.0.0，靠 compose 只綁主機的 127.0.0.1。 */
export function listen(handler, { port = Number(process.env.PORT) || 3000, host = process.env.HOST || "127.0.0.1" } = {}) {
  const server = http.createServer(handler);
  return new Promise((resolve) => server.listen(port, host, () => resolve(server)));
}
export const DEFAULT_HOST = "127.0.0.1";
