/* dev-server.js — 本機測試用：提供網頁檔案，並把 /api/ai 轉給 api/ai.js（部署到 Vercel 時不會用到這支） */
import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { Readable } from "node:stream";
import * as ai from "./api/ai.js";

const PORT = Number(process.env.PORT) || 3000;
const ROOT = process.cwd();
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml" };

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  if (url.pathname === "/api/ai") {
    const handler = ai[req.method];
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
}).listen(PORT, () => console.log(`市場數據整合系統：http://localhost:${PORT}`));
