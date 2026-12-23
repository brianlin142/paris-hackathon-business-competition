/* tools/test_sync.mjs — 團隊共享資料 API 測試（記憶體資料庫）：node tools/test_sync.mjs */
process.env.ACCT_MEMORY = "1";
const acct = await import("../api/acct.js"), sync = await import("../api/sync.js");
await (await import("./_test_users.mjs")).addTestUsers(acct);   // 多人情境用的測試帳號
let pass = 0, bad = 0;
const check = (name, cond, extra = "") => { if (cond) pass++; else { bad++; console.log("✗", name, extra); } };
const A = async (method, p, body, token) => { const r = await acct[method](new Request("http://x/api/acct?p=" + p, { method, headers: { "content-type": "application/json", ...(token ? { authorization: "Bearer " + token } : {}) }, body: body ? JSON.stringify(body) : undefined })); return r.json(); };
const S = async (method, path, body, token) => { const [p, q = ""] = path.split("?"); const r = await sync[method](new Request("http://x/api/sync?p=" + p + (q ? "&" + q : ""), { method, headers: { "content-type": "application/json", ...(token ? { authorization: "Bearer " + token } : {}) }, body: body ? JSON.stringify(body) : undefined })); return { status: r.status, ...(await r.json()) }; };
const tok = async (email) => (await A("POST", "auth/login", { email, password: "cardif2026" })).data.token;
const [pm, mk, ac, ex] = await Promise.all(["pm", "marketing", "actuary", "exec"].map((n) => tok(n + "@radar.demo")));   // u1 u2 u3 u5
const item = (c, id, d, u = Date.now()) => ({ c, id, u, d });
const push = (token, ...items) => S("POST", "shared/push", { items }, token);
const pull = (token, since = 0) => S("GET", "shared/sync?since=" + since, null, token);

// 認證
check("401 without token", (await S("GET", "shared/sync")).status === 401);
check("401 push without token", (await S("POST", "shared/push", { items: [] })).status === 401);

// 全體訊息：所有人看得到；不能冒名
const m1 = { id: "m1", conv: "all", from: "u1", at: "2026-10-25T10:00:00Z", text: "大家好", files: [] };
let r = await push(pm, item("collab_msgs", "m1", m1));
check("push all-msg ok", r.status === 200 && r.data.accepted === 1, JSON.stringify(r));
let g = await pull(mk);
check("other user sees all-msg", g.data.items.collab_msgs.length === 1 && g.data.items.collab_msgs[0].d.text === "大家好", JSON.stringify(g));
check("cannot spoof sender", (await push(mk, item("collab_msgs", "m2", { ...m1, id: "m2", from: "u1" }))).status === 403);
check("cannot post into someone else's DM", (await push(mk, item("collab_msgs", "m3", { id: "m3", conv: "dm:u1|u3", from: "u2", text: "x" }))).status === 403);

// 私訊：只有雙方看得到
await push(pm, item("collab_msgs", "d1", { id: "d1", conv: "dm:u1|u2", from: "u1", at: "2026-10-25T10:01:00Z", text: "私訊給乙" }));
check("DM visible to recipient", (await pull(mk)).data.items.collab_msgs.some((x) => x.id === "d1"));
check("DM visible to sender", (await pull(pm)).data.items.collab_msgs.some((x) => x.id === "d1"));
check("DM hidden from third user", !(await pull(ac)).data.items.collab_msgs.some((x) => x.id === "d1"));

// 任務：只有指派人和被指派的人
await push(ex, item("collab_tasks", "t1", { id: "t1", by: "u5", assignees: ["u1"], title: "整理競品", status: "open", submissions: [], history: [] }));
check("task visible to assignee", (await pull(pm)).data.items.collab_tasks?.some((x) => x.id === "t1"));
check("task visible to creator", (await pull(ex)).data.items.collab_tasks?.some((x) => x.id === "t1"));
check("task hidden from others", !(await pull(ac)).data.items.collab_tasks);
check("others cannot write the task", (await push(ac, item("collab_tasks", "t1", { id: "t1", by: "u5", assignees: ["u1"], status: "done" }))).status === 403);
check("assignee can submit (update)", (await push(pm, item("collab_tasks", "t1", { id: "t1", by: "u5", assignees: ["u1"], title: "整理競品", status: "submitted", submissions: [{ by: "u1", text: "完成" }], history: [] }, Date.now() + 5))).data.accepted === 1);
check("creator sees submission", (await pull(ex)).data.items.collab_tasks[0].d.status === "submitted");

// 圖表庫、上傳資料集、留言：全員可見
await push(pm, item("charts", "c1", { id: "c1", title: "利率圖", by: "u1" }), item("chart_uploads", "up1", { id: "up1", name: "Excel", rows: [[1, 2]] }), item("comments", "key|1|u1|abc", { key: "c1", u: "示範帳號", ts: "2026-10-25 10:05", t: "看一下" }));
const all = (await pull(ac)).data.items;
check("charts/uploads/comments shared", all.charts?.[0].d.title === "利率圖" && all.chart_uploads?.[0].d.name === "Excel" && all.comments?.[0].d.t === "看一下", JSON.stringify(Object.keys(all)));

// 比較表的自訂分類（F65）：全員可見；沒有名稱或條件的拒絕
await push(pm, item("compare_cats", "k1", { id: "k1", name: "主打銀行通路的美元商品", criteria: { line: "usd", cur: "FX", banks: "兆豐銀行" }, by: "u1", u: 1 }));
check("compare_cats shared", (await pull(ac)).data.items.compare_cats?.[0]?.d.name === "主打銀行通路的美元商品");
check("compare_cats without criteria rejected", (await push(pm, item("compare_cats", "k2", { id: "k2", name: "x" }))).status === 403);

// 已讀位置只給本人
await push(pm, item("collab_reads", "reads:u1", { all: "2026-10-25T10:00:00Z" }));
check("reads: only self", (await pull(pm)).data.items.collab_reads?.length === 1 && !(await pull(mk)).data.items.collab_reads);
check("cannot write others' reads", (await push(mk, item("collab_reads", "reads:u1", { all: "x" }))).status === 403);

// 後寫的贏、舊的不覆蓋新的
const base = Date.now() + 100000;
await push(pm, item("charts", "c1", { id: "c1", title: "新標題" }, base + 2000));
await push(pm, item("charts", "c1", { id: "c1", title: "舊標題" }, base + 1000));
check("older write does not overwrite newer", (await pull(pm)).data.items.charts.find((x) => x.id === "c1").d.title === "新標題");

// since：只回新的；沒有新的就回空
const v = (await pull(pm)).data.ver;
check("no changes since ver -> empty", Object.keys((await pull(pm, v)).data.items).length === 0);
await push(mk, item("collab_msgs", "m9", { id: "m9", conv: "all", from: "u2", text: "新訊息" }));
const inc = (await pull(pm, v)).data.items;
check("incremental pull returns only new", Object.keys(inc).join() === "collab_msgs" && inc.collab_msgs.length === 1 && inc.collab_msgs[0].id === "m9", JSON.stringify(inc));

// 輸入檢查
check("400 bad collection", (await push(pm, item("evil", "x", {}))).status === 400);
check("400 bad body", (await S("POST", "shared/push", { nope: 1 }, pm)).status === 400);
check("400 too many items", (await push(pm, ...Array.from({ length: 201 }, (_, i) => item("charts", "z" + i, { a: 1 })))).status === 400);
check("413 too large", (await push(pm, item("charts", "big", { x: "字".repeat(61000) }))).status === 413);
check("413 large upload allowed under limit", (await push(pm, item("chart_uploads", "bigup", { x: "a".repeat(300000) }))).status === 200);
check("404 unknown path", (await S("GET", "shared/nope", null, pm)).status === 404);

console.log(bad ? `\n${bad} 項失敗，${pass} 項通過` : `\n全部通過（${pass} 項）`);
process.exit(bad ? 1 : 0);
