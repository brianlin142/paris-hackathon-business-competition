/* api/sync.js — 團隊共享資料（聊天、任務、成員、圖表庫、上傳的資料集、留言、「檔案」頁紀錄）的同步 API。對外路徑 /api/v1/shared/...
 *
 * 伺服器是正本（README R11），瀏覽器只當快取：變動的項目用 POST shared/push 上傳，用 GET shared/sync?since=<ver>&after=<鍵> 拉新項目。
 * 項目＝{ c: 集合, id, u: 更新時間(ms), d: 內容 }；同一個 id 以 u 較大的為準（後寫的贏），同一筆重送不會變成兩筆。
 * 伺服器替每次寫入編一個遞增的版本號 ver，since 只看 ver，不受各電腦時鐘差異影響。
 * 分批：每次最多 PAGE_ITEMS 筆或 PAGE_BYTES，回 more:true 時前端帶回傳的 ver 與 after 接著拉。
 * 隱私：私訊只給對話雙方，任務只給指派人和被指派的人，已讀位置只給本人；其他集合所有登入的人都看得到。
 * 檔案：本體在 Vercel Blob（api/files.js），這裡只存中繼資料；寫入時拒絕 data URL，回應也不帶舊資料裡的 b64（README R12）。
 * 限制：項目不能刪除（「檔案」頁的刪除是寫一筆墓碑）。
 */
import * as kv from "./_acct/store.js";
import { ApiError, authed, enabled, fail, json, ok } from "./acct.js";

const COLLS = ["collab_msgs", "collab_tasks", "collab_members", "collab_reads", "charts", "chart_uploads", "comments", "library_uploads", "compare_cats"];
const MAX_BYTES = { chart_uploads: 700000, library_uploads: 200000, default: 60000 };
const MAX_BATCH = 200, MAX_ITEMS_PER_COLL = 20000;
export const PAGE_ITEMS = 500, PAGE_BYTES = 1000000;   // 單次同步回應：500 筆或 1MB（工程預設）
const NO_FILE_DATA = ["collab_msgs", "collab_tasks", "library_uploads"];   // 這些集合不能夾帶檔案內容
const DATA_URL = /data:[^"'\s;,]{0,100};base64,/;
const key = (c) => "shared:" + c;

const involved = (conv, uid) => conv === "all" || (/^dm:/.test(conv || "") && conv.slice(3).split("|").includes(uid));
const visible = (c, d, uid) => {
  if (c === "collab_msgs") return involved(d && d.conv, uid);
  if (c === "collab_tasks") return !!d && (d.by === uid || (d.assignees || []).includes(uid));
  return true;
};
// 寫入時的檢查：不能冒用別人的名字、不能寫進不屬於自己的對話或任務
function allowed(c, id, d, uid) {
  if (c === "collab_msgs") return d && d.from === uid && involved(d.conv, uid);
  if (c === "collab_tasks") return d && (d.by === uid || (d.assignees || []).includes(uid));
  if (c === "collab_reads") return id === "reads:" + uid;
  if (c === "comments" || c === "charts" || c === "collab_members") return d && typeof d === "object";
  if (c === "compare_cats") return d && typeof d === "object" && typeof d.name === "string" && !!d.criteria && typeof d.criteria === "object";   // 比較表的自訂分類（F65）
  return d != null;
}
// 回應裡不帶檔案內容：舊版「檔案」頁紀錄的 b64 拿掉
const slim = (c, d) => { if (c === "library_uploads" && d && d.b64 != null) { const { b64, ...rest } = d; return Object.assign(rest, { legacy: true }); } return d; };

async function pull(uid, since, after) {
  const ver = await kv.counter("shared:ver");
  if (ver <= since && !after) return { ver, items: {}, more: false };   // 沒有新東西：只花一次資料庫呼叫
  const all = [];
  for (const c of COLLS) {
    const h = await kv.hgetall(key(c));
    for (const [id, it] of Object.entries(h)) {
      if (!(it.ver > since || (it.ver === since && after && `${c}|${id}` > after))) continue;
      if (!visible(c, it.d, uid) || (c === "collab_reads" && id !== "reads:" + uid)) continue;
      all.push({ c, id, k: `${c}|${id}`, it });
    }
  }
  all.sort((a, b) => a.it.ver - b.it.ver || (a.k < b.k ? -1 : 1));
  const items = {};
  let n = 0, bytes = 0, last = null;
  for (const x of all) {
    const out = { id: x.id, u: x.it.u, d: slim(x.c, x.it.d), by: x.it.by }, size = JSON.stringify(out).length;
    if (n && (n >= PAGE_ITEMS || bytes + size > PAGE_BYTES - 4096)) return { ver: last.it.ver, after: last.k, items, more: true };   // 留 4KB 給外層的 { data, meta }
    (items[x.c] = items[x.c] || []).push(out);
    n++; bytes += size; last = x;
  }
  return { ver, items, more: false };
}

/** 寫入一批項目（伺服器端也可以直接呼叫，例如之後的 AI agent）；回傳 { ver, accepted } */
export async function writeItems(uid, list) {
  if (!Array.isArray(list) || !list.length || list.length > MAX_BATCH) fail(400, "bad_request", "上傳內容格式不正確。");
  const byColl = {};
  for (const it of list) {
    if (!it || !COLLS.includes(it.c) || typeof it.id !== "string" || !it.id || it.id.length > 300 || !Number.isFinite(it.u)) fail(400, "bad_request", "上傳內容格式不正確。");
    const s = JSON.stringify(it.d ?? null);
    if (s.length > (MAX_BYTES[it.c] || MAX_BYTES.default)) fail(413, "too_large", "這筆資料太大，無法同步到團隊。");
    if (NO_FILE_DATA.includes(it.c) && DATA_URL.test(s)) fail(400, "file_data", "檔案內容不能直接同步，請改用檔案上傳。");
    if (!allowed(it.c, it.id, it.d, uid)) fail(403, "forbidden", "不能修改不屬於你的資料。");
    (byColl[it.c] = byColl[it.c] || []).push(it);
  }
  const ver = await kv.incr("shared:ver");
  let accepted = 0;
  for (const [c, items] of Object.entries(byColl)) {
    const have = await kv.hmget(key(c), items.map((x) => x.id)), out = {};
    let added = 0;
    items.forEach((it, i) => { if (!have[i] || have[i].u <= it.u) { out[it.id] = { u: it.u, ver, by: uid, d: it.d }; accepted++; if (!have[i]) added++; } });   // 後寫的贏；同一時間以新上傳的為準
    if (!Object.keys(out).length) continue;
    if (added && (await kv.hlen(key(c))) + added > MAX_ITEMS_PER_COLL) fail(507, "full", "團隊共享空間已滿。");
    await kv.hset(key(c), out);
  }
  return { ver, accepted };
}

async function push(req, uid) {
  let b; try { b = await req.json(); } catch (e) { b = null; }
  return ok(await writeItems(uid, b && Array.isArray(b.items) ? b.items : null));
}

async function route(req) {
  const url = new URL(req.url), p = (url.searchParams.get("p") || "").replace(/^shared\//, "").split("/").filter(Boolean).join("/");
  if (!enabled()) fail(503, "not_configured", "帳號系統還沒設定資料庫。");
  const u = await authed(req);
  if (p === "sync" && req.method === "GET") return ok(await pull(u.user_id, Number(url.searchParams.get("since")) || 0, url.searchParams.get("after") || ""));
  if (p === "push" && req.method === "POST") return push(req, u.user_id);
  fail(404, "not_found", "找不到這個功能。");
}

const handler = async (req) => {
  try { return await route(req); } catch (e) {
    if (e instanceof ApiError) return json({ error: { code: e.code, message: e.message } }, e.status);
    console.error("sync error:", e);
    return json({ error: { code: "upstream_error", message: "伺服器暫時無法處理，請稍後再試。" } }, 500);
  }
};
export const GET = handler, POST = handler;
