/* api/sync.js — 團隊共享資料（聊天、任務、成員、圖表庫、上傳的資料集、留言）的同步 API。對外路徑 /api/v1/shared/...
 *
 * 前端把本機資料當快取：變動的項目用 POST shared/push 上傳，定期用 GET shared/sync?since=<ver> 拉別人的新項目。
 * 項目＝{ c: 集合, id, u: 更新時間(ms), d: 內容 }；同一個 id 以 u 較大的為準（後寫的贏）。
 * 伺服器替每次寫入編一個遞增的版本號 ver，since 只看 ver，不受各電腦時鐘差異影響。
 * 隱私：私訊只給對話雙方，任務只給指派人和被指派的人，已讀位置只給本人；其他集合所有登入的人都看得到。
 * 限制：項目不能刪除（沒有刪除功能）；聊天附件檔案不在這裡（還在各人的瀏覽器）。
 */
import * as kv from "./_acct/store.js";
import { ApiError, authed, enabled, fail, json, ok } from "./acct.js";

const COLLS = ["collab_msgs", "collab_tasks", "collab_members", "collab_reads", "charts", "chart_uploads", "comments", "library_uploads"];
const MAX_BYTES = { chart_uploads: 700000, library_uploads: 2097152, default: 60000 };
const MAX_BATCH = 200, MAX_ITEMS_PER_COLL = 20000;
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
  return d != null;
}

async function pull(uid, since) {
  const ver = await kv.counter("shared:ver");
  if (ver <= since) return { ver, items: {} };   // 沒有新東西：只花一次資料庫呼叫
  const items = {};
  for (const c of COLLS) {
    const all = await kv.hgetall(key(c)), list = [];
    for (const [id, it] of Object.entries(all)) if (it.ver > since && visible(c, it.d, uid) && (c !== "collab_reads" || id === "reads:" + uid)) list.push({ id, u: it.u, d: it.d, by: it.by });
    if (list.length) items[c] = list;
  }
  return { ver, items };
}

async function push(req, uid) {
  let b; try { b = await req.json(); } catch (e) { b = null; }
  const list = b && Array.isArray(b.items) ? b.items : null;
  if (!list || list.length > MAX_BATCH) fail(400, "bad_request", "上傳內容格式不正確。");
  const byColl = {};
  for (const it of list) {
    if (!it || !COLLS.includes(it.c) || typeof it.id !== "string" || !it.id || it.id.length > 300 || !Number.isFinite(it.u)) fail(400, "bad_request", "上傳內容格式不正確。");
    const size = JSON.stringify(it.d ?? null).length;
    if (size > (MAX_BYTES[it.c] || MAX_BYTES.default)) fail(413, "too_large", "這筆資料太大，無法同步到團隊。");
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
  return ok({ ver, accepted });
}

async function route(req) {
  const url = new URL(req.url), p = (url.searchParams.get("p") || "").replace(/^shared\//, "").split("/").filter(Boolean).join("/");
  if (!enabled()) fail(503, "not_configured", "帳號系統還沒設定資料庫。");
  const u = await authed(req);
  if (p === "sync" && req.method === "GET") return ok(await pull(u.user_id, Number(url.searchParams.get("since")) || 0));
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
