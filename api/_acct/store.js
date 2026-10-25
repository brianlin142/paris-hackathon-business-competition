/* api/_acct/store.js — 帳號資料庫（Upstash Redis，用 REST 呼叫，不需要額外套件）
 * 環境變數（Vercel 市集安裝 Upstash Redis 後會自動加入，兩組名稱擇一）：
 *   KV_REST_API_URL / KV_REST_API_TOKEN，或 UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN
 * 本機測試：ACCT_MEMORY=1 改用記憶體（重開機資料就沒了，只供測試）。
 * 資料全部是 JSON 字串，鍵名：acct:user:{id}、acct:email:{email}、acct:ids、acct:audit、acct:lock:{email}、acct:seeded
 */
const URL_ = () => process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || "";
const TOKEN = () => process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || "";
const mem = new Map();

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
