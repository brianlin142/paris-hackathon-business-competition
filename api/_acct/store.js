/* api/_acct/store.js — 帳號資料庫（Upstash Redis，用 REST 呼叫，不需要額外套件）
 * 環境變數（Vercel 市集安裝 Upstash Redis 後會自動加入，兩組名稱擇一）：
 *   KV_REST_API_URL / KV_REST_API_TOKEN，或 UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN
 * 本機測試：ACCT_MEMORY=1 改用記憶體（重開機資料就沒了，只供測試；有設 Redis 網址也一樣用記憶體）。
 * 資料全部是 JSON 字串，鍵名：acct:user:{id}、acct:email:{email}、acct:ids、acct:audit、acct:lock:{email}、acct:seeded
 */
// ACCT_MEMORY=1 一律用記憶體，即使 .env 有 Redis 網址（2026-11-27：本機 .env 填了正式資料庫時，測試不會寫進正式資料）
const URL_ = () => (process.env.ACCT_MEMORY === "1" ? "" : process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || "");
const TOKEN = () => process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || "";
const mem = new Map();
const memH = new Map();   // 記憶體模式的 hash

export const configured = () => Boolean((URL_() && TOKEN()) || process.env.ACCT_MEMORY === "1");

async function cmd(args) {
  const res = await fetch(URL_(), { method: "POST", headers: { authorization: "Bearer " + TOKEN(), "content-type": "application/json" }, body: JSON.stringify(args) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.error) throw new Error("kv: " + (j.error || res.status));
  return j.result;
}

export async function get(key) {
  const v = URL_() ? await cmd(["GET", key]) : mem.get(key);
  return v == null ? null : JSON.parse(v);
}

export async function set(key, value) {
  const s = JSON.stringify(value);
  if (URL_()) await cmd(["SET", key, s]); else mem.set(key, s);
}

/** 只在鍵不存在時寫入；回傳是否寫入成功（用在建立帳號，避免同時請求重複建立） */
export async function setIfAbsent(key, value) {
  const s = JSON.stringify(value);
  if (URL_()) return (await cmd(["SET", key, s, "NX"])) === "OK";
  if (mem.has(key)) return false;
  mem.set(key, s);
  return true;
}

// ---------- hash 與計數器（共享資料用）：每個集合一個 hash，欄位是項目編號、值是 JSON ----------
export async function hmget(key, ids) {
  if (!ids.length) return [];
  if (URL_()) return (await cmd(["HMGET", key, ...ids])).map((x) => (x == null ? null : JSON.parse(x)));
  const h = memH.get(key) || new Map();
  return ids.map((i) => (h.has(i) ? JSON.parse(h.get(i)) : null));
}
export async function hset(key, obj) {
  const ent = Object.entries(obj);
  if (!ent.length) return;
  if (URL_()) { await cmd(["HSET", key, ...ent.flatMap(([f, v]) => [f, JSON.stringify(v)])]); return; }
  const h = memH.get(key) || memH.set(key, new Map()).get(key);
  for (const [f, v] of ent) h.set(f, JSON.stringify(v));
}
export async function hgetall(key) {
  const out = {};
  if (URL_()) { const r = (await cmd(["HGETALL", key])) || []; for (let i = 0; i < r.length; i += 2) out[r[i]] = JSON.parse(r[i + 1]); return out; }
  for (const [f, v] of memH.get(key) || []) out[f] = JSON.parse(v);
  return out;
}
export async function hlen(key) { return URL_() ? Number(await cmd(["HLEN", key])) : (memH.get(key) || new Map()).size; }
export async function incr(key) {
  if (URL_()) return Number(await cmd(["INCR", key]));
  const n = (Number(mem.get(key)) || 0) + 1; mem.set(key, String(n)); return n;
}
export async function counter(key) {
  const v = URL_() ? await cmd(["GET", key]) : mem.get(key);
  return Number(v) || 0;
}
