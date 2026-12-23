/* tools/test_acct.mjs — 帳號 API 測試（用記憶體資料庫，不需要網路）：node tools/test_acct.mjs
 * 對應 帳號系統需求 第 6 章錯誤碼表與第 8 章驗收清單。 */
process.env.ACCT_MEMORY = "1";
const acct = await import("../api/acct.js");
const kv = await import("../api/_acct/store.js"), { addTestUsers } = await import("./_test_users.mjs");
let pass = 0, bad = 0;
const check = (name, cond, extra = "") => { if (cond) pass++; else { bad++; console.log("✗", name, extra); } };

const call = async (method, p, { token, body } = {}) => {
  const res = await acct[method](new Request("http://x/api/acct?p=" + p, { method, headers: { ...(token ? { authorization: "Bearer " + token } : {}), "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined }));
  return { status: res.status, ...(await res.json()) };
};
const login = async (email, password = "cardif2026", device = "Chrome・macOS") => call("POST", "auth/login", { body: { email, password, device } });
const err = (r, status, code) => r.status === status && r.error && r.error.code === code;

// 0. 只有一個示範帳號（F184）
{
  const l = await login("pm@radar.demo"), t = l.data && l.data.token;
  check("F184 示範帳號：名稱是「示範帳號」、權限是管理員", l.status === 200 && l.data.user.name === "示範帳號" && l.data.user.perm === "admin", JSON.stringify(l));
  check("F184 成員清單只有一個人", (await call("GET", "users", { token: t })).data.length === 1);
  check("F184 其他示範帳號不能登入", err(await login("exec@radar.demo"), 401, "invalid_login"));
  // 已經有六個示範帳號的資料庫（正式站）：第一次請求時自動停用五個，資料不刪
  await addTestUsers(acct);
  const oldTok = (await login("exec@radar.demo")).data.token;
  await kv.set("acct:user:u1", { ...(await kv.get("acct:user:u1")), name: "林品妍", title: "資深專員" });
  await kv.set("acct:ids", [...(await kv.get("acct:ids")), "u_new"]); await kv.set("acct:user:u_new", { ...(await kv.get("acct:user:u2")), user_id: "u_new", name: "新同事" });
  await kv.set("acct:solo", null);
  const m = await login("pm@radar.demo"), us = (await call("GET", "users", { token: m.data.token })).data;
  check("F184 舊資料庫：u1 改名、升成管理員，其他個人資料保留", m.data.user.name === "示範帳號" && m.data.user.perm === "admin" && m.data.user.title === "資深專員", JSON.stringify(m));
  check("F184 舊資料庫：五個示範帳號停用、不在清單裡，自己新增的帳號留著", us.map((x) => x.user_id).join() === "u1,u_new" && err(await login("exec@radar.demo"), 401, "invalid_login"), JSON.stringify(us));
  check("F184 舊資料庫：停用帳號的舊登入失效，資料沒有刪", err(await call("GET", "me", { token: oldTok }), 401, "unauthorized") && (await kv.get("acct:user:u5")).name === "測試戊");
  await kv.set("acct:user:u1", { ...(await kv.get("acct:user:u1")), name: "王小明" });
  check("F184 只轉換一次：之後自己改的名字不會被蓋掉", (await login("pm@radar.demo")).data.user.name === "王小明");
  for (const e of ["exec@radar.demo"]) await kv.set("acct:lock:" + e, null);
  await addTestUsers(acct);
}

// 1. 多人情境（測試用帳號，tools/_test_users.mjs）：都能登入，role／perm 正確
const EXPECT = { "pm@radar.demo": ["pm", "editor"], "marketing@radar.demo": ["marketing", "editor"], "actuary@radar.demo": ["actuary", "viewer"], "channel@radar.demo": ["channel", "viewer"], "investment@radar.demo": ["investment", "viewer"], "exec@radar.demo": ["exec", "admin"] };
const tok = {};
for (const [email, [role, perm]] of Object.entries(EXPECT)) {
  const r = await login(email); tok[email] = r.data && r.data.token;
  const me = tok[email] && (await call("GET", "me", { token: tok[email] }));
  check("login " + email, r.status === 200 && me.data.role === role && me.data.perm === perm, JSON.stringify(r));
  check("no password hash exposed " + email, me && !JSON.stringify(me).includes("scrypt"));
}
check("status enabled", (await call("GET", "auth/status")).data.enabled === true);
const exec = tok["exec@radar.demo"], pm = tok["pm@radar.demo"], inv = tok["investment@radar.demo"];

// 2. 401：沒登入或 token 錯
check("401 no token", err(await call("GET", "me"), 401, "unauthorized"));
check("401 bad token", err(await call("GET", "me", { token: "v1.abc.def" }), 401, "unauthorized"));
check("401 tampered token", err(await call("GET", "me", { token: exec.slice(0, -2) + "xx" }), 401, "unauthorized"));

// 2b. F185：有設團隊密碼時，登入的人（帶有效 token）也能用 AI；沒 token、假 token、團隊密碼錯都不行
{
  const { authorized } = await import("../api/ai.js");
  const req = (h) => new Request("http://x/api/ai", { headers: h });
  const keep = process.env.ACCESS_CODE; process.env.ACCESS_CODE = "team";
  check("F185 登入 token → 可以用 AI", authorized(req({ authorization: "Bearer " + pm })));
  check("F185 沒 token、沒團隊密碼 → 不行", !authorized(req({})));
  check("F185 假 token → 不行", !authorized(req({ authorization: "Bearer " + pm.slice(0, -2) + "xx" })) && !authorized(req({ authorization: "Bearer v1.abc.def" })));
  check("F185 團隊密碼照舊可以用", authorized(req({ "x-access-code": "team" })) && !authorized(req({ "x-access-code": "nope" })));
  if (keep === undefined) delete process.env.ACCESS_CODE; else process.env.ACCESS_CODE = keep;
}

// 3. 改自己的資料
const ok1 = await call("PATCH", "me", { token: pm, body: { name: "林品妍", title: "資深專員", contact_email: "pm@cardif.com.tw", ext: "1234", avatar_color: "#2a78d6", theme: "dark", lang: "en", default_role: "actuary" } });
check("PATCH me ok", ok1.status === 200 && ok1.data.title === "資深專員" && ok1.data.theme === "dark" && ok1.data.avatar_color === "#2a78d6", JSON.stringify(ok1));
check("PATCH me persisted", (await call("GET", "me", { token: pm })).data.ext === "1234");
check("403 role", err(await call("PATCH", "me", { token: pm, body: { role: "exec" } }), 403, "forbidden"));
check("403 perm", err(await call("PATCH", "me", { token: pm, body: { perm: "admin" } }), 403, "forbidden"));
check("400 empty name", err(await call("PATCH", "me", { token: pm, body: { name: " " } }), 400, "bad_request"));
check("400 name too long", err(await call("PATCH", "me", { token: pm, body: { name: "字".repeat(21) } }), 400, "bad_request"));
check("400 bad email", err(await call("PATCH", "me", { token: pm, body: { contact_email: "abc" } }), 400, "bad_request"));
check("400 bad ext", err(await call("PATCH", "me", { token: pm, body: { ext: "12a" } }), 400, "bad_request"));
check("400 ext too long", err(await call("PATCH", "me", { token: pm, body: { ext: "1234567" } }), 400, "bad_request"));
check("400 bad color", err(await call("PATCH", "me", { token: pm, body: { avatar_color: "#ffffff" } }), 400, "bad_request"));
check("400 bad theme", err(await call("PATCH", "me", { token: pm, body: { theme: "neon" } }), 400, "bad_request"));
check("400 unknown field", err(await call("PATCH", "me", { token: pm, body: { email: "x@y.z" } }), 400, "bad_request"));

// 4. 改密碼
const pw = (current_password, new_password) => call("POST", "me/password", { token: inv, body: { current_password, new_password } });
check("wrong_password", err(await pw("nope12345", "Newpass123"), 400, "wrong_password"));
check("weak: too short", err(await pw("cardif2026", "ab1"), 400, "weak_password"));
check("weak: no digit", err(await pw("cardif2026", "onlyletters"), 400, "weak_password"));
check("weak: no letter", err(await pw("cardif2026", "12345678"), 400, "weak_password"));
check("same_password", err(await pw("cardif2026", "cardif2026"), 400, "same_password"));
const okpw = await pw("cardif2026", "Newpass123");
check("change password ok", okpw.status === 200 && okpw.data.pw_changed_at, JSON.stringify(okpw));
check("old password rejected", err(await login("investment@radar.demo", "cardif2026"), 401, "invalid_login"));
check("new password works", (await login("investment@radar.demo", "Newpass123")).status === 200);

// 5. 管理員 API
check("403 non-admin list", err(await call("GET", "admin/users", { token: pm }), 403, "forbidden"));
check("403 non-admin patch", err(await call("PATCH", "admin/users/u1", { token: pm, body: { role: "exec" } }), 403, "forbidden"));
check("403 non-admin reset", err(await call("POST", "admin/users/u1/reset-password", { token: pm }), 403, "forbidden"));
const list = await call("GET", "admin/users", { token: exec });
check("admin list", list.status === 200 && list.data.length === 6 && list.data.every((u) => !("pw" in u)), JSON.stringify(list).slice(0, 200));
const invRow = list.data.find((u) => u.user_id === "u6");
check("admin sees last_login and password state", invRow.last_login && invRow.pw_changed_at, JSON.stringify(invRow));
check("admin list default password users", list.data.find((u) => u.user_id === "u1").pw_changed_at === null);
const chg = await call("PATCH", "admin/users/u6", { token: exec, body: { role: "actuary", perm: "editor" } });
check("admin change role+perm", chg.status === 200 && chg.data.role === "actuary" && chg.data.perm === "editor", JSON.stringify(chg));
check("role is new after re-login", (await call("GET", "me", { token: (await login("investment@radar.demo", "Newpass123")).data.token })).data.role === "actuary");
check("404 patch unknown", err(await call("PATCH", "admin/users/zzz", { token: exec, body: { role: "pm" } }), 404, "not_found"));
check("404 reset unknown", err(await call("POST", "admin/users/zzz/reset-password", { token: exec }), 404, "not_found"));
check("400 admin bad role", err(await call("PATCH", "admin/users/u6", { token: exec, body: { role: "ceo" } }), 400, "bad_request"));
check("409 last admin", err(await call("PATCH", "admin/users/u5", { token: exec, body: { perm: "viewer" } }), 409, "last_admin"));
check("admin can still demote when another admin exists", (await call("PATCH", "admin/users/u1", { token: exec, body: { perm: "admin" } })).status === 200 && (await call("PATCH", "admin/users/u5", { token: exec, body: { perm: "editor" } })).status === 200);
await call("PATCH", "admin/users/u5", { token: (await login("pm@radar.demo")).data.token, body: { perm: "admin" } });   // 還原
const rs = await call("POST", "admin/users/u6/reset-password", { token: exec });
check("reset password", rs.status === 200 && rs.data.pw_changed_at === null, JSON.stringify(rs));
check("default password works after reset", (await login("investment@radar.demo", "cardif2026")).status === 200);
check("pw_changed_at null after reset", (await call("GET", "admin/users", { token: exec })).data.find((u) => u.user_id === "u6").pw_changed_at === null);

// 6. 登入紀錄：每人最多 10 筆，新的在前
for (let i = 0; i < 13; i++) await login("channel@radar.demo", "cardif2026", "裝置 " + i);
const lg = await call("GET", "me/logins", { token: tok["channel@radar.demo"] });
check("logins capped at 10, newest first", lg.data.length === 10 && lg.data[0].device === "裝置 12" && lg.data[9].device === "裝置 3", JSON.stringify(lg.data.map((x) => x.device)));

// 7. 一般成員清單
const us = await call("GET", "users", { token: pm });
check("users roster", us.status === 200 && us.data.length === 6 && !JSON.stringify(us).includes("scrypt") && us.data.every((u) => u.name && u.avatar_color), JSON.stringify(us).slice(0, 150));

// 8. 稽核紀錄
const log = await kv.get("acct:audit");
const acts = log.map((x) => x.action);
check("audit has role/perm/reset", ["change_role", "change_perm", "reset_password"].every((a) => acts.includes(a)), JSON.stringify(acts));
check("audit has actor/target/before/after", log.every((x) => x.actor && x.target && "before" in x && "after" in x && x.ts));

// 9. 登入失敗鎖定：5 次錯誤後鎖 30 秒（鎖定期間連正確密碼也不能登入）
let last;
for (let i = 0; i < 5; i++) last = await login("actuary@radar.demo", "wrong" + i);
check("locked after 5 failures", err(last, 429, "locked") && last.error.retry_after > 0, JSON.stringify(last));
check("locked even with right password", err(await login("actuary@radar.demo"), 429, "locked"));
check("unknown email looks like wrong password", err(await login("nobody@radar.demo", "x12345678"), 401, "invalid_login"));
check("400 missing fields", err(await call("POST", "auth/login", { body: {} }), 400, "bad_request"));

// 10. 沒設定資料庫時
delete process.env.ACCT_MEMORY;
check("disabled without storage: status", (await call("GET", "auth/status")).data.enabled === false);
check("disabled without storage: 503", err(await login("pm@radar.demo"), 503, "not_configured"));

console.log(bad ? `\n${bad} 項失敗，${pass} 項通過` : `\n全部通過（${pass} 項）`);
process.exit(bad ? 1 : 0);
