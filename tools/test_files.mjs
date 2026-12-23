/* tools/test_files.mjs — 聊天紀錄與檔案同步的驗收測試 CS01–CS09（不需要網路）：node tools/test_files.mjs
 *
 * 伺服器：真的 api/acct.js、api/sync.js、api/files.js，資料庫與檔案儲存都用記憶體（ACCT_MEMORY=1）。
 * 瀏覽器：每台「電腦」是一個 vm 環境，載入真的 js/files.js、js/collab.js、js/sync.js；
 *   localStorage 是有容量上限（約 5M 字元，跟瀏覽器一樣）的假實作，fetch 直接接到上面的 API；計時器不會自己跑，同步只在測試呼叫時發生。
 * 對應 docs/changes/README變更_20261127_聊天與檔案同步.md 第 5 節。
 */
import { readFileSync } from "node:fs";
import vm from "node:vm";
process.env.ACCT_MEMORY = "1";
delete process.env.BLOB_READ_WRITE_TOKEN;
const acct = await import("../api/acct.js"), sync = await import("../api/sync.js"), files = await import("../api/files.js");
const kv = await import("../api/_acct/store.js"), blob = await import("../api/_files/blob.js");
const API = { acct, sync, files };

let pass = 0, bad = 0;
const check = (name, cond, extra = "") => { if (cond) { pass++; console.log("✓", name); } else { bad++; console.log("✗", name, extra); } };
const warn = console.warn; console.warn = () => {};   // 搬移失敗等預期中的警告不印出來

// ---------- 假的網路：fetch → api/*.js ----------
const net = { failSync: 0, offline: false, onPush: null, syncSizes: [] };
async function serverFetch(url, init = {}) {
  if (String(url).startsWith("data:")) return fetch(url);
  if (net.offline) throw new TypeError("fetch failed");
  const u = new URL(url, "http://x/"), path = u.pathname.replace(/^\/api\/v1\//, "");
  const kind = path.startsWith("shared/") ? "sync" : path.startsWith("files/") ? "files" : "acct";
  if (net.failSync && kind === "sync") return new Response(JSON.stringify({ error: { code: "busy", message: "伺服器忙" } }), { status: net.failSync, headers: { "content-type": "application/json" } });
  const target = new URL("http://x/api/" + kind); target.searchParams.set("p", path);
  for (const [k, v] of u.searchParams) target.searchParams.set(k, v);
  const method = init.method || "GET";
  if (kind === "sync" && method === "POST" && net.onPush) await net.onPush(JSON.parse(init.body));
  const res = await API[kind][method](new Request(target, { method, headers: init.headers, body: method === "GET" ? undefined : init.body, duplex: "half" }));
  if (kind === "sync" && method === "GET") net.syncSizes.push((await res.clone().text()).length);
  return res;
}

// ---------- 假的瀏覽器 ----------
function fakeStorage(limit = 5 * 1024 * 1024) {
  const m = new Map(), used = () => [...m].reduce((a, [k, v]) => a + k.length + v.length, 0);
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem(k, v) { v = String(v); if (used() - (m.has(k) ? k.length + m.get(k).length : 0) + k.length + v.length > limit) { const e = new Error("QuotaExceededError"); e.name = "QuotaExceededError"; throw e; } m.set(k, v); },
    removeItem: (k) => m.delete(k), clear: () => m.clear(), used,
  };
}
const TEAM = [{ id: "u1", name: "示範帳號", role: "pm" }, { id: "u5", name: "測試戊", role: "exec" }, { id: "u3", name: "測試丙", role: "actuary" }];
await (await import("./_test_users.mjs")).addTestUsers(acct);   // 多人情境用的測試帳號
const EMAIL = { u1: "pm@radar.demo", u5: "exec@radar.demo", u3: "actuary@radar.demo" };
async function login(uid) {
  const r = await acct.POST(new Request("http://x/api/acct?p=auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: EMAIL[uid], password: "cardif2026" }) }));
  return (await r.json()).data.token;
}
async function computer(uid, storage = fakeStorage()) {
  const token = await login(uid), toasts = [];
  const ev = {};
  const ctx = {
    console, JSON, Date, Math, Promise, Object, Array, URL, Blob,
    localStorage: storage, fetch: serverFetch, navigator: { onLine: true },
    setTimeout: () => 0, clearTimeout: () => {},
    CustomEvent: function (type, o) { this.type = type; this.detail = o && o.detail; },
    document: { addEventListener() {}, getElementById: () => null, querySelector: () => null, visibilityState: "visible" },
    indexedDB: { open() { throw new Error("no indexedDB in test"); } },
  };
  ctx.window = ctx;
  ctx.addEventListener = (t, f) => (ev[t] = ev[t] || []).push(f);
  ctx.dispatchEvent = (e) => (ev[e.type] || []).forEach((f) => f(e));
  ctx.I18N = { t: (s, v) => String(s).replace(/\{(\w+)\}/g, (_, k) => (v && v[k] != null ? v[k] : "")), lang: "zh" };
  ctx.ROLE_CONFIG = { pm: { name: "商品 PM" }, exec: { name: "主管" }, actuary: { name: "精算" } };
  ctx.S = { comments: {} };
  const R = (ctx.R = {
    D: { TEAM: TEAM.map((x) => ({ ...x })) }, esc: (s) => String(s), session: { uid }, toast: (m) => toasts.push(m),
    user: (id) => TEAM.find((x) => x.id === id) || { name: id }, audit() {}, save() {}, logout() {}, current: () => "home", ROUTES: {},
    authToken: () => token, acct: { profile: (id) => { const m = TEAM.find((x) => x.id === id) || {}; return { role: m.role, roleName: m.role, email: EMAIL[id] }; } },
    AI: { live: false }, shiftDate: (d) => d,
  });
  vm.createContext(ctx);
  for (const f of ["js/files.js", "js/collab.js", "js/sync.js"]) vm.runInContext(readFileSync(new URL("../" + f, import.meta.url), "utf8"), ctx, { filename: f });
  await R.sync.start(uid, token);
  return { uid, R, ctx, token, toasts, storage, msgs: (conv) => R.collab.msgs(conv) };
}
const serverMsgs = async () => Object.values(await kv.hgetall("shared:collab_msgs")).map((x) => x.d);
const file = (n, ch = "a") => new Blob([ch.repeat(n)], { type: "application/pdf" });

// ---------- CS01 訊息寫入伺服器 ----------
const A = await computer("u1");
let pendingWhenServerGotIt = null;
net.onPush = async (b) => { const m = (b.items || []).find((x) => x.c === "collab_msgs" && x.d.text === "第一則訊息"); if (m && pendingWhenServerGotIt === null) pendingWhenServerGotIt = !!(A.msgs("all").find((x) => x.text === "第一則訊息") || {})._pending; };
const err1 = await A.R.collab.send("all", "第一則訊息", []);
net.onPush = null;
const s1 = (await serverMsgs()).find((m) => m.text === "第一則訊息");
check("CS01 訊息寫入伺服器：shared:collab_msgs 有這筆", !err1 && !!s1, err1 || "");
check("CS01 伺服器回應成功前，前端標「未送出」（_pending）", pendingWhenServerGotIt === true);
check("CS01 伺服器確認後，前端拿掉「未送出」", !A.msgs("all").find((m) => m.text === "第一則訊息")._pending);
check("CS01 推到伺服器的內容不含本機欄位（_pending）", s1 && !("_pending" in s1));

// ---------- CS02 清空本機後歷史仍在 ----------
A.storage.removeItem("radar-collab-v1");   // 只清掉聊天快取（同步紀錄還在）
await A.R.sync.start("u1", A.token);
check("CS02 清掉聊天快取、重新登入：從伺服器重拉，訊息還在", A.msgs("all").some((m) => m.text === "第一則訊息"));
const A2 = await computer("u1");             // 整個瀏覽器資料清空＝一台全新的電腦
check("CS02 清除全部瀏覽器資料後重新登入：訊息還在", A2.msgs("all").some((m) => m.text === "第一則訊息"));

// ---------- CS03 另一個帳號拉得到 ----------
await A.R.collab.send("dm:u1|u3", "只給精算的私訊", []);
const B = await computer("u5");
check("CS03 B 第一次同步（since=0）拿到 A 的全體群組訊息", B.msgs("all").some((m) => m.text === "第一則訊息"));
check("CS03 私訊不給第三人：B 看不到 A 給 C 的私訊", !B.R.collab._load().msgs.some((m) => m.text === "只給精算的私訊"));
const C = await computer("u3");
check("CS03 私訊給對方：C 看得到", C.msgs("dm:u1|u3").some((m) => m.text === "只給精算的私訊"));

// ---------- CS04 回應不含檔案內容 ----------
for (let i = 0; i < 20; i++) {
  const m = await A.R.files.upload(file(2048, String(i % 10)), { scope: "library", name: `檔案${i}.pdf` });
  await A.R.sync.pushNow([{ c: "library_uploads", id: "up_t" + i, d: { id: "up_t" + i, by: "u1", name: m.name, folder: "sales", size: m.size, type: "pdf", url: m.url, path: m.path } }]);
}
// 舊版留在伺服器上的紀錄（data URL）：直接寫進資料庫，模擬改版前上傳的檔案
await kv.hset("shared:library_uploads", { up_old: { u: Date.now(), ver: await kv.incr("shared:ver"), by: "u1", d: { id: "up_old", by: "u1", name: "舊檔.pdf", folder: "sales", size: 30, type: "pdf", b64: "data:application/pdf;base64," + Buffer.from("x".repeat(30)).toString("base64") } } });
const r4 = await sync.GET(new Request("http://x/api/sync?p=sync&since=0", { headers: { authorization: "Bearer " + B.token } }));
const t4 = await r4.text(), j4 = JSON.parse(t4);
check("CS04 pull 回應沒有 data URL／base64", !/data:[^"]*;base64,/.test(t4) && !/"b64"/.test(t4));
check("CS04 pull 回應有 20 個檔案的中繼資料與網址", (j4.data.items.library_uploads || []).filter((x) => x.d.url).length === 20);
check("CS04 伺服器拒絕夾帶 data URL 的新紀錄", (await sync.POST(new Request("http://x/api/sync?p=push", { method: "POST", headers: { authorization: "Bearer " + A.token, "content-type": "application/json" }, body: JSON.stringify({ items: [{ c: "collab_msgs", id: "m_bad", u: Date.now(), d: { id: "m_bad", conv: "all", from: "u1", at: new Date().toISOString(), text: "data:image/png;base64,AAAA", files: [] } }] }) }))).status === 400);
await B.R.sync.flush();
check("CS04 B 合併後本機沒有檔案內容", !/;base64,/.test(B.storage.getItem("radar-library-uploads-v1") || ""));

// ---------- CS05 分批 ----------
const before = (await serverMsgs()).length;
for (let i = 0; i < 1200; i += 200) await sync.writeItems("u1", Array.from({ length: 200 }, (_, k) => { const n = i + k, id = "m_bulk" + String(n).padStart(4, "0"); return { c: "collab_msgs", id, u: Date.now(), d: { id, conv: "all", from: "u1", at: new Date(Date.UTC(2026, 10, 1, 0, 0, n)).toISOString(), text: "批次訊息 " + n, files: [] } }; }));
for (let i = 0; i < 8; i++) await sync.writeItems("u1", [{ c: "chart_uploads", id: "ds" + i, u: Date.now(), d: { id: "ds" + i, name: "大資料集" + i, rows: [{ x: "字".repeat(300000) }] } }]);   // 讓位元組上限也被觸發
net.syncSizes = [];
const N = await computer("u3");
const bulk = N.R.collab._load().msgs.filter((m) => /^m_bulk/.test(m.id));
check("CS05 新電腦 since=0 分批拉完：1,200 則都在", bulk.length === 1200, `拿到 ${bulk.length}`);
check("CS05 沒有重複", new Set(bulk.map((m) => m.id)).size === bulk.length);
check("CS05 分了好幾批", net.syncSizes.length >= 4, `批數 ${net.syncSizes.length}`);
check("CS05 每批回應都不超過 1MB", Math.max(...net.syncSizes) <= 1000000, `最大 ${Math.max(...net.syncSizes)}`);
const p5 = await (await sync.GET(new Request("http://x/api/sync?p=sync&since=0", { headers: { authorization: "Bearer " + N.token } }))).json();
check("CS05 每批最多 500 筆", Object.values(p5.data.items).reduce((a, l) => a + l.length, 0) <= 500 && p5.data.more === true);
check("CS05 全部訊息數正確（含之前的）", N.R.collab._load().msgs.filter((m) => m.conv === "all").length === (await serverMsgs()).filter((m) => m.conv === "all").length && before >= 2);

// ---------- CS06 檔案大小上限 ----------
const MAX = files.MAX_FILE;
let e6 = null; try { await A.R.files.upload(file(MAX + 1), { scope: "chat", name: "太大.pdf" }); } catch (e) { e6 = e; }
check("CS06 超過 10MB 被拒絕，錯誤訊息清楚", !!e6 && /10MB/.test(e6.message), e6 && e6.message);
const tok6 = await files.POST(new Request("http://x/api/files?p=token", { method: "POST", headers: { authorization: "Bearer " + A.token, "content-type": "application/json" }, body: JSON.stringify({ name: "太大.pdf", size: MAX + 1, scope: "chat" }) }));
check("CS06 伺服器也檢查大小（繞過前端也會被拒）", tok6.status === 413 && /10MB/.test((await tok6.json()).error.message));
const ok6 = await A.R.files.upload(file(MAX), { scope: "chat", name: "剛好10MB.pdf" });
check("CS06 10MB 以內成功", !!ok6.url && ok6.size === MAX);
const dl = await serverFetch(ok6.url);
check("CS06 上傳後下載得到同樣大小的檔案", dl.status === 200 && (await dl.arrayBuffer()).byteLength === MAX);

// ---------- CS07 檔案權限 ----------
const anon = await files.POST(new Request("http://x/api/files?p=token", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "a.pdf", size: 10, scope: "chat" }) }));
check("CS07 未登入不能拿上傳權杖", anon.status === 401);
const send7 = await A.R.collab.send("dm:u1|u3", "私訊附件", [Object.assign(file(500), { name: "私訊附件.pdf" })]);
await B.R.sync.flush(); await C.R.sync.flush();
const att = (x) => x.R.collab._load().msgs.find((m) => m.text === "私訊附件");
check("CS07 私訊附件上傳成功，訊息只存中繼資料與網址", !send7 && att(A) && att(A).files[0].url && !("blob" in att(A).files[0]));
check("CS07 私訊附件的中繼資料：對方拉得到", !!att(C) && att(C).files[0].url === att(A).files[0].url);
check("CS07 私訊附件的中繼資料：第三人拉不到", !att(B));
const del7 = await files.POST(new Request("http://x/api/files?p=delete", { method: "POST", headers: { authorization: "Bearer " + C.token, "content-type": "application/json" }, body: JSON.stringify({ id: "up_t0" }) }));
check("CS07 不是上傳者也不是主管，不能刪「檔案」頁的上傳", del7.status === 403);
const del7b = await files.POST(new Request("http://x/api/files?p=delete", { method: "POST", headers: { authorization: "Bearer " + B.token, "content-type": "application/json" }, body: JSON.stringify({ id: "up_t0" }) }));
check("CS07 主管可以刪，雲端的檔案也一起刪", del7b.status === 200 && (await serverFetch("api/v1/files/raw?path=" + encodeURIComponent((await kv.hmget("shared:library_uploads", ["up_t0"]))[0].d.path))).status === 404);

// ---------- CS08 寫入失敗可以重試 ----------
net.failSync = 503;
const err8 = await A.R.collab.send("all", "伺服器忙時送的", []);
const pend = A.msgs("all").find((m) => m.text === "伺服器忙時送的");
check("CS08 伺服器 503：send 回報還沒送出", !!err8, String(err8));
check("CS08 訊息留在畫面上，標「未送出」", !!pend && pend._pending === true);
check("CS08 同步狀態顯示錯誤與待送數量", A.R.sync.status().state === "error" && A.R.sync.status().pending >= 1 && /待送出/.test(A.R.sync.label().text), JSON.stringify(A.R.sync.status()));
check("CS08 伺服器上還沒有這則", !(await serverMsgs()).some((m) => m.text === "伺服器忙時送的"));
net.failSync = 0;
const retry8 = await A.R.collab.retry(pend.id);
await A.R.sync.flush();   // 自動重送也跑一次，確認不會變兩則
check("CS08 恢復後重送成功", !retry8 && !A.msgs("all").find((m) => m.id === pend.id)._pending);
check("CS08 伺服器上只有一筆（不重複）", (await serverMsgs()).filter((m) => m.text === "伺服器忙時送的").length === 1);
check("CS08 狀態變回「已同步」", A.R.sync.status().state === "ok" && /已同步/.test(A.R.sync.label().text));
net.offline = true;
await A.R.collab.send("all", "離線時送的", []);
check("CS08 離線：狀態顯示離線與待送數量", A.R.sync.status().state === "offline" && /離線，\d+ 則待送出/.test(A.R.sync.label().text), A.R.sync.label().text);
net.offline = false;
await A.R.sync.flush();
check("CS08 恢復連線後自動送出（flush）", (await serverMsgs()).filter((m) => m.text === "離線時送的").length === 1 && !A.msgs("all").find((m) => m.text === "離線時送的")._pending);

// ---------- CS09 舊資料搬移 ----------
const old = fakeStorage();
const oldFile = (id, s) => ({ id, by: "u5", name: id + ".pdf", folder: "admin", size: s.length, type: "pdf", updated: "2026-11-01", desc: "舊檔", keywords: [], b64: "data:application/pdf;base64," + Buffer.from(s).toString("base64") });
old.setItem("radar-library-uploads-v1", JSON.stringify([oldFile("up_legacy1", "舊檔案一的內容"), oldFile("up_legacy2", "舊檔案二的內容")]));
const n0 = blob.memSize();
const M = await computer("u5", old);
const loc = JSON.parse(old.getItem("radar-library-uploads-v1"));
const srv = (await kv.hmget("shared:library_uploads", ["up_legacy1", "up_legacy2"])).map((x) => x && x.d);
check("CS09 搬移後伺服器有中繼資料與網址", srv.every((d) => d && d.url && !d.b64));
check("CS09 雲端有這 2 個檔案", blob.memSize() === n0 + 2);
check("CS09 本機 radar-library-uploads-v1 不再含檔案內容", !/;base64,/.test(old.getItem("radar-library-uploads-v1")) && loc.filter((u) => /^up_legacy/.test(u.id)).length === 2 && loc.filter((u) => /^up_legacy/.test(u.id)).every((u) => u.url));
const got = await (await serverFetch(srv[0].url)).text();
check("CS09 搬過去的檔案內容正確", got === "舊檔案一的內容");
const again = await M.R.files.migrate();
check("CS09 重跑不會重複上傳", again.moved === 0 && blob.memSize() === n0 + 2);

// ---------- 本機 localStorage 塞滿時仍然能同步（原因 1 的回歸測試） ----------
const full = fakeStorage(200000);
full.setItem("filler", "x".repeat(199000));
const F = await computer("u3", full);
const errF = await F.R.collab.send("all", "空間滿了也要送到", []);
check("回歸：localStorage 滿了，訊息照樣送到伺服器", !errF && (await serverMsgs()).some((m) => m.text === "空間滿了也要送到"));
check("回歸：localStorage 滿了，這次開著的頁面還看得到", F.msgs("all").some((m) => m.text === "空間滿了也要送到"));

console.warn = warn;
console.log(bad ? `\n${bad} 項失敗、${pass} 項通過` : `\n全部通過（${pass} 項）`);
process.exit(bad ? 1 : 0);
