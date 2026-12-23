/* tools/_test_users.mjs — 測試用：網站只有一個示範帳號（F184），要驗證多人情境（私訊、任務、權限）時，直接在記憶體資料庫多建幾個帳號。
 * 密碼跟示範帳號一樣是預設密碼。只給 tools/test_*.mjs 用。 */
import * as kv from "../api/_acct/store.js";

export const TEST_USERS = [
  ["u2", "測試乙", "marketing", "editor", "marketing@radar.demo"], ["u3", "測試丙", "actuary", "viewer", "actuary@radar.demo"],
  ["u4", "測試丁", "channel", "viewer", "channel@radar.demo"], ["u5", "測試戊", "exec", "admin", "exec@radar.demo"], ["u6", "測試己", "investment", "viewer", "investment@radar.demo"],
];
/** acct：api/acct.js 的模組。先打一次登入讓它建好示範帳號，再照著建其他人；u1 改成一般編輯權限 */
export async function addTestUsers(acct) {
  await acct.POST(new Request("http://x/api/acct?p=auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "pm@radar.demo", password: "cardif2026" }) }));
  const u1 = await kv.get("acct:user:u1");
  await kv.set("acct:user:u1", { ...u1, perm: "editor", logins: [] });
  for (const [user_id, name, role, perm, email] of TEST_USERS) {
    await kv.set("acct:user:" + user_id, { ...u1, user_id, name, role, perm, email, logins: [] });
    await kv.set("acct:email:" + email, user_id);
  }
  await kv.set("acct:ids", ["u1", ...TEST_USERS.map((x) => x[0])]);
}
