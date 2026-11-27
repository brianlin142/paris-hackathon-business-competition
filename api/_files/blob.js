/* api/_files/blob.js — 檔案本體的儲存（Vercel Blob；測試與本機開發用記憶體）
 * Blob：Vercel 專案 → Storage → 新增 Blob，Vercel 自動加入環境變數 BLOB_READ_WRITE_TOKEN。
 *   瀏覽器拿伺服器發的短效上傳權杖，直接把檔案傳到 Blob（不經過 Function，所以不受 4.5MB 請求上限限制）。
 * 記憶體：沒有 BLOB_READ_WRITE_TOKEN 但 ACCT_MEMORY=1 時使用，重開就沒了，只供測試。
 * 都沒有：mode() 回 null，api/files.js 回 503 not_configured，網站其他功能照常（README R5）。
 */
import { del } from "@vercel/blob";
import { generateClientTokenFromReadWriteToken } from "@vercel/blob/client";

const mem = new Map();   // 記憶體模式：路徑 → { body: Buffer, type }

export const mode = () => (process.env.BLOB_READ_WRITE_TOKEN ? "blob" : process.env.ACCT_MEMORY === "1" ? "memory" : null);

/** 給瀏覽器的上傳權杖（只能傳到這一個路徑、不超過 maxBytes、10 分鐘內有效） */
export async function clientToken(pathname, maxBytes) {
  return generateClientTokenFromReadWriteToken({
    token: process.env.BLOB_READ_WRITE_TOKEN,
    pathname,
    maximumSizeInBytes: maxBytes,
    validUntil: Date.now() + 10 * 60 * 1000,
    addRandomSuffix: false,   // 路徑固定：同一個檔案重傳（例如搬移重跑）會覆蓋，不會多一份
    allowOverwrite: true,
  });
}

export function memPut(pathname, body, type) { mem.set(pathname, { body, type: type || "application/octet-stream" }); }
export const memGet = (pathname) => mem.get(pathname) || null;
export const memSize = () => mem.size;

/** 刪除檔案本體；url 是 Blob 網址或記憶體模式的下載網址 */
export async function remove(url, pathname) {
  if (mode() === "blob") { if (url && /^https:\/\//.test(url)) await del(url); return; }
  if (pathname) mem.delete(pathname);
}
