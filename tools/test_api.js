// 驗證 js/api.js 在 mock 模式下的輸出。執行：node tools/test_api.js
const fs = require("fs");
const vm = require("vm");
const ctx = { window: {}, console, setTimeout, Date, JSON, Math, Number, String, Object, Array, Set, Promise };
ctx.localStorage = { getItem: () => null, setItem: () => {} };
ctx.CustomEvent = function () {};
ctx.window.dispatchEvent = () => {};
vm.createContext(ctx);
["mock/mock-db.js", "js/api.js", "js/roles.js"].forEach((f) => vm.runInContext(fs.readFileSync(f, "utf8"), ctx));
const A = ctx.window.API;
let fails = 0;
const check = (name, cond, info) => { console.log((cond ? "PASS " : "FAIL ") + name + (info ? "  " + info : "")); if (!cond) fails++; };

(async () => {
  for (const r of A.ROLES) {
    const h = (await A.getHome(r)).data;
    const need = ctx.window.ROLE_CONFIG[r].widgets.filter((w) => !["kpis", "highlights"].includes(w));
    const missing = need.filter((w) => !(w in h.widgets));
    check(`home ${r}`, h.kpis.length >= 3 && h.highlights.length >= 4 && missing.length === 0,
      `kpis=${h.kpis.length} highlights=${h.highlights.length} missing=[${missing}]`);
  }
  const ch = (await A.getHome("channel")).data.widgets;
  check("A1 華南投資型占比", ch.focus_bank_mix.bank_name === "華南銀行" &&
    ch.focus_bank_mix.series.slice(-1)[0].shares.investment === 27.7, "09 月=" + ch.focus_bank_mix.series.slice(-1)[0].shares.investment);
  check("A1–A4 警示", ch.alerts.length === 4, "alerts=" + ch.alerts.length);
  const diff = (await A.diffProduct("r_allianz_inv")).data;
  check("安聯版本差異 3 欄", diff.length === 3, diff.map((d) => d.field).join(","));
  const t = (await A.salesTrend({ bank_id: "b_tcb", line: "mortgage_term" })).data.slice(-1)[0];
  check("A3 合庫房貸 9 月件數", t.policies === 106, "policies=" + t.policies);
  const h = await A.createHandoff({ event_id: "evt_mock_01", from_role: "pm", to_role: "actuary", note: "test" });
  const inbox = (await A.listHandoffs({ to_role: "actuary" })).data;
  check("交辦 PM → 精算", inbox.some((x) => x.id === h.data.id), "inbox=" + inbox.length);
  try { await A.compare(["only_one"]); check("compare 錯誤處理", false); }
  catch (e) { check("compare 錯誤處理", e.code === "bad_request"); }
  console.log(fails ? `\n${fails} 項失敗` : "\n全部通過");
  process.exit(fails ? 1 : 0);
})();
