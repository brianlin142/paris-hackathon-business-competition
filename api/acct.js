/* api/acct.js — 帳號系統 API（Vercel Function）。對外路徑 /api/v1/...，由 vercel.json 轉進來（?p=路徑）。
 * 登入：POST auth/login → 簽章 token，之後每支 API 帶 Authorization: Bearer <token>。
 * 密碼：scrypt 加鹽雜湊，只存雜湊；密碼規則在這裡再檢查一次（前端的檢查可以被繞過）。
 * 回應：成功 { data, meta:{updated_at} }；失敗 { error:{code, message} }，message 是中文，前端直接顯示。
 * 沒有設定資料庫或 AUTH_SECRET 時，auth/status 回報 enabled:false，前端會改用本機模式，不會壞掉。
 */
import { createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import * as kv from "./_acct/store.js";
import { version, deploy } from "./_acct/version.js";

const scryptAsync = promisify(scrypt);
const DEFAULT_PW = "cardif2026";
const TOKEN_DAYS = 14, MAX_TRY = 5, LOCK_SEC = 30, KEEP_LOGINS = 10;
const ROLES = ["pm", "actuary", "marketing", "channel", "investment", "exec", "admin"];
const PERMS = ["admin", "editor", "viewer"];
const COLORS = ["#14594a", "#2a78d6", "#4a3aa7", "#c2541f", "#b42323", "#48514c"];
const THEMES = ["light", "dark", "system"], LANGS = ["zh", "en", ""];
const SELF_FIELDS = ["name", "contact_email", "ext", "title", "avatar_color", "default_role", "theme", "lang"];

// 只留一個示範帳號（F184）：不分職位，權限是管理員，所有功能都能用。role 欄位照舊存著，網站不再使用
const SEED = [["u1", "示範帳號", "pm", "admin", "pm@radar.demo"]];
const RETIRED = ["u2", "u3", "u4", "u5", "u6"];   // 停用的示範帳號：資料留著、標 disabled，不能登入

// ---------- 小工具 ----------
export class ApiError extends Error { constructor(status, code, message, extra) { super(message); Object.assign(this, { status, code, extra }); } }
export const fail = (status, code, message, extra) => { throw new ApiError(status, code, message, extra); };
export const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
export const ok = (data, status = 200) => json({ data, meta: { updated_at: new Date().toISOString() } }, status);
const now = () => new Date().toISOString();
const b64u = (b) => Buffer.from(b).toString("base64url");
const secret = () => process.env.AUTH_SECRET || (process.env.ACCT_MEMORY === "1" ? "dev-only-secret" : "");
export const enabled = () => kv.configured() && Boolean(secret());

// ---------- 密碼與 token ----------
async function hashPw(pw) {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString("base64")}$${(await scryptAsync(pw, salt, 32)).toString("base64")}`;
}
async function checkPw(pw, stored) {
  const [, salt, hash] = String(stored || "").split("$");
  if (!salt || !hash) return false;
  const got = await scryptAsync(String(pw), Buffer.from(salt, "base64"), 32), want = Buffer.from(hash, "base64");
  return got.length === want.length && timingSafeEqual(got, want);
}
const sign = (payload) => { const p = b64u(JSON.stringify(payload)); return `v1.${p}.${createHmac("sha256", secret()).update(p).digest("base64url")}`; };
function verify(token) {
  const [v, p, sig] = String(token || "").split(".");
  if (v !== "v1" || !p || !sig) return null;
  const want = createHmac("sha256", secret()).update(p).digest("base64url");
  if (sig.length !== want.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return null;
  try { const d = JSON.parse(Buffer.from(p, "base64url").toString()); return d.exp > Date.now() ? d : null; } catch (e) { return null; }
}
// 只驗簽章與期限（不查資料庫，同步）：AI 相關的 API 用來判斷「已經登入」（F185）
export const signedIn = (req) => { const m = /^Bearer (.+)$/.exec(req.headers.get("authorization") || ""); return Boolean(secret() && m && verify(m[1])); };
const pwProblem = (pw) => (typeof pw !== "string" || pw.length < 8 ? "新密碼需要至少 8 個字。" : !/[A-Za-z]/.test(pw) || !/\d/.test(pw) ? "新密碼需要包含英文和數字。" : null);

// ---------- 帳號資料 ----------
const userKey = (id) => "acct:user:" + id;
const pub = (u) => { const { pw, logins, ...rest } = u; return rest; };            // 對外：不含密碼雜湊與登入紀錄
const withLogin = (u) => Object.assign(pub(u), { last_login: (u.logins[0] || {}).ts || null });

// 已經有六個示範帳號的資料庫：u1 改名並升成管理員，其餘停用（只做一次；不刪資料，拿掉 disabled、把編號加回 acct:ids 就能恢復）
async function retireOld() {
  const u1 = await kv.get(userKey("u1"));
  if (u1) await kv.set(userKey("u1"), Object.assign(u1, { name: u1.name === "林品妍" ? "示範帳號" : u1.name, perm: "admin", updated_at: now() }));
  for (const id of RETIRED) { const u = await kv.get(userKey(id)); if (u) await kv.set(userKey(id), Object.assign(u, { disabled: true, updated_at: now() })); }
  await kv.set("acct:ids", ((await kv.get("acct:ids")) || []).filter((id) => !RETIRED.includes(id)));
}

async function ensureSeed() {
  if (await kv.get("acct:solo")) return;
  if (await kv.get("acct:seeded")) { await retireOld(); await kv.set("acct:solo", true); return; }
  const pw = await hashPw(DEFAULT_PW);
  for (const [id, name, role, perm, email] of SEED) {
    const rec = { user_id: id, name, email, contact_email: "", ext: "", title: "", avatar_color: COLORS[0], role, perm, default_role: "", theme: "system", lang: "",
      pw, pw_changed_at: null, updated_at: now(), logins: [] };
    if (await kv.setIfAbsent(userKey(id), rec)) await kv.set("acct:email:" + email, id);
  }
  await kv.set("acct:ids", SEED.map((s) => s[0]));
  await kv.set("acct:seeded", true);
  await kv.set("acct:solo", true);
}
const allUsers = async () => (await Promise.all(((await kv.get("acct:ids")) || []).map((id) => kv.get(userKey(id))))).filter(Boolean);
async function audit(actor, action, target, before, after) {
  const log = (await kv.get("acct:audit")) || [];
  log.unshift({ ts: now(), actor, action, target, before, after });
  await kv.set("acct:audit", log.slice(0, 500));
}

// ---------- 驗證 ----------
export async function authed(req) {
  const m = /^Bearer (.+)$/.exec(req.headers.get("authorization") || "");
  const t = m && verify(m[1]);
  const u = t && (await kv.get(userKey(t.u)));
  if (!u || u.disabled) fail(401, "unauthorized", "請重新登入。");
  return u;
}
const needAdmin = (u) => { if (u.perm !== "admin") fail(403, "forbidden", "這個操作需要「管理員」權限。"); };
const body = async (req) => { try { const b = await req.json(); return b && typeof b === "object" ? b : {}; } catch (e) { return {}; } };

function checkFields(b, allowed) {
  const out = {};
  for (const k of Object.keys(b)) {
    if (!allowed.includes(k)) fail(400, "bad_request", `不能修改「${k}」。`);
    out[k] = b[k] == null ? "" : String(b[k]).trim();
  }
  if ("name" in out && (!out.name || out.name.length > 20)) fail(400, "bad_request", out.name ? "姓名最多 20 個字。" : "請輸入姓名。");
  if (out.contact_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(out.contact_email)) fail(400, "bad_request", "Email 格式不正確。");
  if (out.ext && !/^\d{1,6}$/.test(out.ext)) fail(400, "bad_request", "分機只能是 1–6 位數字。");
  if (out.title && out.title.length > 30) fail(400, "bad_request", "職稱最多 30 個字。");
  if ("avatar_color" in out && !COLORS.includes(out.avatar_color)) fail(400, "bad_request", "頭像顏色不在可選的清單內。");
  if ("default_role" in out && out.default_role && !ROLES.includes(out.default_role)) fail(400, "bad_request", "預設首頁角色不正確。");
  if ("theme" in out && !THEMES.includes(out.theme)) fail(400, "bad_request", "外觀設定不正確。");
  if ("lang" in out && !LANGS.includes(out.lang)) fail(400, "bad_request", "語言設定不正確。");
  if ("role" in out && !ROLES.includes(out.role)) fail(400, "bad_request", "部門角色不正確。");
  if ("perm" in out && !PERMS.includes(out.perm)) fail(400, "bad_request", "權限不正確。");
  return out;
}

// ---------- 各支 API ----------
async function login(req) {
  const b = await body(req), email = String(b.email || "").trim().toLowerCase(), pw = String(b.password || "");
  if (!email || !pw) fail(400, "bad_request", "請輸入 Email 和密碼。");
  const lockKey = "acct:lock:" + email, lk = (await kv.get(lockKey)) || { n: 0, until: 0 };
  const left = Math.ceil((lk.until - Date.now()) / 1000);
  if (left > 0) fail(429, "locked", `密碼錯誤次數過多，請 ${left} 秒後再試。`, { retry_after: left });
  const id = await kv.get("acct:email:" + email), u = id && (await kv.get(userKey(id)));
  if (!u || u.disabled || !(await checkPw(pw, u.pw))) {
    lk.n = (lk.n || 0) + 1;
    if (lk.n >= MAX_TRY) { lk.n = 0; lk.until = Date.now() + LOCK_SEC * 1000; }
    await kv.set(lockKey, lk);
    if (lk.until > Date.now()) fail(429, "locked", `密碼錯誤次數過多，請 ${LOCK_SEC} 秒後再試。`, { retry_after: LOCK_SEC });
    fail(401, "invalid_login", `Email 或密碼不正確，還可以再試 ${MAX_TRY - lk.n} 次。`);
  }
  await kv.set(lockKey, { n: 0, until: 0 });
  u.logins = [{ ts: now(), device: String(b.device || "").slice(0, 60) || "未知裝置" }].concat(u.logins).slice(0, KEEP_LOGINS);
  await kv.set(userKey(u.user_id), u);
  const exp = Date.now() + TOKEN_DAYS * 86400000;
  return ok({ token: sign({ u: u.user_id, exp }), expires_at: new Date(exp).toISOString(), user: Object.assign(pub(u), { logins: u.logins }) });
}

async function patchMe(req, u) {
  const b = await body(req);
  if ("role" in b || "perm" in b) fail(403, "forbidden", "部門角色與權限只有管理員能修改。");
  const patch = checkFields(b, SELF_FIELDS);
  Object.assign(u, patch, { updated_at: now() });
  await kv.set(userKey(u.user_id), u);
  return ok(pub(u));
}

async function changePassword(req, u) {
  const b = await body(req), cur = String(b.current_password || ""), nw = b.new_password;
  if (!(await checkPw(cur, u.pw))) fail(400, "wrong_password", "目前密碼不正確。");
  const bad = pwProblem(nw);
  if (bad) fail(400, "weak_password", bad);
  if (nw === cur) fail(400, "same_password", "新密碼不能和目前密碼相同。");
  u.pw = await hashPw(nw); u.pw_changed_at = now(); u.updated_at = now();
  await kv.set(userKey(u.user_id), u);
  return ok({ pw_changed_at: u.pw_changed_at });
}

async function adminPatch(req, admin, id) {
  const t = await kv.get(userKey(id));
  if (!t) fail(404, "not_found", "找不到這個使用者。");
  const patch = checkFields(await body(req), ["name", "role", "perm"]);
  if (patch.perm && patch.perm !== "admin" && t.perm === "admin" && (await allUsers()).filter((x) => x.perm === "admin").length <= 1) fail(409, "last_admin", "至少要保留一位管理員。");
  const before = { name: t.name, role: t.role, perm: t.perm };
  Object.assign(t, patch, { updated_at: now() });
  await kv.set(userKey(id), t);
  for (const k of Object.keys(patch)) if (patch[k] !== before[k]) await audit(admin.user_id, k === "perm" ? "change_perm" : k === "role" ? "change_role" : "change_name", id, before[k], patch[k]);
  return ok(withLogin(t));
}

async function adminReset(admin, id) {
  const t = await kv.get(userKey(id));
  if (!t) fail(404, "not_found", "找不到這個使用者。");
  const before = t.pw_changed_at;
  t.pw = await hashPw(DEFAULT_PW); t.pw_changed_at = null; t.updated_at = now();
  await kv.set(userKey(id), t);
  await audit(admin.user_id, "reset_password", id, before, null);
  return ok({ user_id: id, pw_changed_at: null });
}

async function route(req) {
  const url = new URL(req.url), seg = (url.searchParams.get("p") || "").split("/").filter(Boolean), m = req.method, p = seg.join("/");
  if (p === "auth/status" && m === "GET") return ok({ enabled: enabled(), version: version(), deploy: deploy() });   // version：程式版本（F33）；deploy：vercel／server／dev（F56）
  if (!enabled()) fail(503, "not_configured", "帳號系統還沒設定資料庫。");
  await ensureSeed();
  if (p === "auth/login" && m === "POST") return login(req);
  const u = await authed(req);
  if (p === "me" && m === "GET") return ok(Object.assign(pub(u), { logins: u.logins }));
  if (p === "me" && m === "PATCH") return patchMe(req, u);
  if (p === "me/password" && m === "POST") return changePassword(req, u);
  if (p === "me/logins" && m === "GET") return ok(u.logins);
  if (p === "users" && m === "GET") return ok((await allUsers()).map((x) => { const { email, pw_changed_at, updated_at, ...rest } = pub(x); return rest; }));
  if (seg[0] === "admin") {
    needAdmin(u);
    if (p === "admin/users" && m === "GET") return ok((await allUsers()).map(withLogin));
    if (seg[1] === "users" && seg.length === 3 && m === "PATCH") return adminPatch(req, u, seg[2]);
    if (seg[1] === "users" && seg.length === 4 && seg[3] === "reset-password" && m === "POST") return adminReset(u, seg[2]);
  }
  fail(404, "not_found", "找不到這個功能。");
}

const handler = async (req) => {
  try { return await route(req); } catch (e) {
    if (e instanceof ApiError) return json({ error: { code: e.code, message: e.message, ...(e.extra || {}) } }, e.status);
    console.error("acct error:", e);
    return json({ error: { code: "upstream_error", message: "伺服器暫時無法處理，請稍後再試。" } }, 500);
  }
};
export const GET = handler, POST = handler, PATCH = handler;
