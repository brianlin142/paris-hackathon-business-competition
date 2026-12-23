/* api/files.js — 檔案上傳（聊天附件、「檔案」頁）。對外路徑 /api/v1/files/...，由 vercel.json 轉進來（?p=路徑）。
 *
 * 檔案本體放 Vercel Blob（api/_files/blob.js）；伺服器與 Redis 只存中繼資料（README R12）。流程：
 *   1. 瀏覽器 POST files/token { id?, name, size, type, scope } → 檢查登入與大小，回上傳權杖（Blob）或上傳網址（記憶體模式）
 *   2. 瀏覽器把檔案直接傳到 Blob（js/files.js），拿到網址
 *   3. 中繼資料（名稱、大小、類型、上傳者、時間、網址）隨訊息或「檔案」頁紀錄經 api/sync.js 同步
 * 其他：GET files/status 查是否可用；POST files/delete { id } 刪「檔案」頁的上傳（上傳者或管理員）；
 *       記憶體模式另有 PUT files/put?path= 與 GET files/raw?path=。
 */
import * as kv from "./_acct/store.js";
import * as blob from "./_files/blob.js";
import { ApiError, authed, enabled, fail, json, ok } from "./acct.js";

export const MAX_FILE = 10 * 1024 * 1024;   // 單檔上限 10MB（工程預設）
const SCOPES = ["library", "chat"];
const ID = /^[A-Za-z0-9_-]{1,64}$/;
const rawUrl = (pathname) => "api/v1/files/raw?path=" + encodeURIComponent(pathname);
const safeName = (s) => String(s || "file").replace(/[\\/\u0000-\u001f]/g, "_").replace(/^\.+/, "_").slice(0, 120) || "file";
const body = async (req) => { try { const b = await req.json(); return b && typeof b === "object" ? b : {}; } catch (e) { return {}; } };

async function token(req, u) {
  const b = await body(req);
  if (!SCOPES.includes(b.scope)) fail(400, "bad_request", "上傳位置不正確。");
  const size = Number(b.size);
  if (!Number.isFinite(size) || size <= 0) fail(400, "bad_request", "檔案大小不正確。");
  if (size > MAX_FILE) fail(413, "too_large", `「${safeName(b.name)}」超過 10MB，請壓縮後再上傳。`);
  if (b.id != null && !ID.test(String(b.id))) fail(400, "bad_request", "檔案編號不正確。");
  const m = blob.mode();
  if (!m) fail(503, "not_configured", "檔案儲存還沒設定，暫時不能上傳檔案。");
  const id = b.id ? String(b.id) : "f_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const pathname = `${b.scope}/${id}/${safeName(b.name)}`;
  if (m === "blob") return ok({ mode: m, id, pathname, token: await blob.clientToken(pathname, MAX_FILE), by: u.user_id });
  return ok({ mode: m, id, pathname, upload_url: "api/v1/files/put?path=" + encodeURIComponent(pathname), url: rawUrl(pathname), by: u.user_id });
}

async function memPut(req, url) {
  if (blob.mode() !== "memory") fail(404, "not_found", "找不到這個功能。");
  const pathname = url.searchParams.get("path") || "";
  if (!SCOPES.some((s) => pathname.startsWith(s + "/"))) fail(400, "bad_request", "上傳位置不正確。");
  const buf = Buffer.from(await req.arrayBuffer());
  if (!buf.length) fail(400, "bad_request", "檔案是空的。");
  if (buf.length > MAX_FILE) fail(413, "too_large", "檔案超過 10MB，請壓縮後再上傳。");
  blob.memPut(pathname, buf, req.headers.get("content-type"));
  return ok({ url: rawUrl(pathname), pathname, size: buf.length });
}

function memRaw(url) {
  const f = blob.mode() === "memory" && blob.memGet(url.searchParams.get("path") || "");
  if (!f) return new Response("Not found", { status: 404 });
  return new Response(f.body, { headers: { "content-type": f.type, "cache-control": "no-store" } });
}

async function remove(req, u) {
  const b = await body(req), id = String(b.id || "");
  if (!ID.test(id)) fail(400, "bad_request", "檔案編號不正確。");
  const [rec] = await kv.hmget("shared:library_uploads", [id]);
  const d = rec && rec.d;
  if (!d || d.deleted) fail(404, "not_found", "找不到這個檔案。");
  if (d.by !== u.user_id && u.perm !== "admin") fail(403, "forbidden", "只有上傳者或管理員可以刪除這個檔案。");
  await blob.remove(d.url, d.path);
  return ok({ id, deleted: true });
}

async function route(req) {
  const url = new URL(req.url), p = (url.searchParams.get("p") || "").replace(/^files\//, "").split("/").filter(Boolean).join("/"), m = req.method;
  if (p === "raw" && m === "GET") return memRaw(url);   // 記憶體模式的下載（Blob 的網址本來就公開，見 README 待決定）
  if (!enabled()) fail(503, "not_configured", "帳號系統還沒設定資料庫。");
  const u = await authed(req);
  if (p === "status" && m === "GET") return ok({ enabled: Boolean(blob.mode()), mode: blob.mode(), max_bytes: MAX_FILE });
  if (p === "token" && m === "POST") return token(req, u);
  if (p === "put" && m === "PUT") return memPut(req, url);
  if (p === "delete" && m === "POST") return remove(req, u);
  fail(404, "not_found", "找不到這個功能。");
}

const handler = async (req) => {
  try { return await route(req); } catch (e) {
    if (e instanceof ApiError) return json({ error: { code: e.code, message: e.message } }, e.status);
    console.error("files error:", e);
    return json({ error: { code: "upstream_error", message: "伺服器暫時無法處理，請稍後再試。" } }, 500);
  }
};
export const GET = handler, POST = handler, PUT = handler;
