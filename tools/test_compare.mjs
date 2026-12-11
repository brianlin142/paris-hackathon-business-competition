/* tools/test_compare.mjs — 比較表共用核心（F58–F67）的測試 CP01–CP10（不需要網路、不需要模型）：node tools/test_compare.mjs
 * 對應 docs/plan-比較表.md 第 4 節。只測對外看得到的行為：給一批商品編號，比較表資料長怎樣。用小的假商品，另外用真的 real-data.js 跑一次。 */
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import "../js/compare-core.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CC = globalThis.CompareCore;
let pass = 0, bad = 0;
const check = (name, cond, extra = "") => { if (cond) { pass++; console.log("✓", name); } else { bad++; console.log("✗", name, extra); } };
const throws = (f) => { try { f(); return null; } catch (e) { return e; } };
const row = (t, key) => t.groups.flatMap((g) => g.rows).find((r) => r.key === key);
const cellsOf = (t, key) => t.products.map((p) => row(t, key).cells[p.id]);

// 假商品：欄位照 real-data.js
const mk = (o) => Object.assign({ line: "inv", sub: "變額年金保險", cur: "TWD", pay: "躉繳", status: "銷售中", fees: { front: "—", admin: "—", surrender: "—" }, versions: [{ d: "2026-07-01" }], src: "https://example.com/" + o.id + ".pdf" }, o);
const P = [
  mk({ id: "A1", co: "cardif", name: "法巴台幣變額年金", premCharge: 2.345, surrMax: 6, cur: "TWD", feat: { dist: true, bonus: false, wd: true, stop: true } }),
  mk({ id: "A2", co: "cathay", name: "國泰美元變額年金", premCharge: 2.345, surrMax: 6, cur: "USD", feat: { dist: false, bonus: true, wd: true } }),
  mk({ id: "A3", co: "fubon", name: "富邦變額年金", premCharge: 1, surrMax: null, fees: { surrender: "無" }, cur: "TWD", feat: { dist: false, bonus: false, wd: true } }),
  mk({ id: "A4", co: "kgi", name: "凱基變額年金", premCharge: null, surrMax: null, cur: "TWD" }),
  mk({ id: "A5", co: "cathay", name: "國泰分期變額壽險", sub: "變額壽險", premCharge: 3, surrMax: 8, pay: "分期繳", cur: "TWD" }),
  mk({ id: "A6", co: "cardif", name: "法巴第二張變額年金", premCharge: 2, surrMax: 5, cur: "TWD", pay: "—" }),
  mk({ id: "U1", co: "cardif", name: "法巴美元利變", line: "usd", sub: "壽險", cur: "USD", pay: "年繳", declared: 4.1, banks: ["兆豐銀行"] }),
  mk({ id: "U2", co: "cathay", name: "國泰美元利變", line: "usd", sub: "壽險", cur: "USD", pay: "年繳", declared: 4.25, banks: ["兆豐銀行", "華南銀行"] }),
  mk({ id: "U3", co: "fubon", name: "富邦美元利變", line: "usd", sub: "壽險", cur: "USD", pay: "年繳", declared: 3.9, banks: ["華南銀行"] }),
  mk({ id: "U4", co: "fubon", name: "富邦台幣利變", line: "usd", sub: "壽險", cur: "TWD", pay: "年繳", declared: 2.2, banks: ["兆豐銀行"] }),
];
const META = { today: "2026-10-26", snapshot_at: "2026-10-26 12:49" };

// ---------- CP01 取位 ----------
let t = CC.build(P, ["A1", "A2"], { meta: META });
const [f1, f2] = cellsOf(t, "front_fee");
check("CP01 同一個值（2.345%）：台幣商品取到小數第 2 位、外幣取到第 4 位", f1.display === "2.35%" && f2.display === "2.3450%", `${f1.display} ${f2.display}`);
check("CP01 原始值不變（value 都是 2.345，沒有先四捨五入）", f1.value === 2.345 && f2.value === 2.345);
check("CP01 格子帶取位規則與單位", f1.rounding.digits === 2 && f2.rounding.digits === 4 && f1.unit === "%" && /四捨五入/.test(f1.rounding.method));
check("CP01 十進位取位：1.005 取 2 位是 1.01（不受浮點誤差影響）", CC.round(1.005, { method: "四捨五入", digits: 2 }) === 1.01);
check("CP01 負數四捨五入跟 Excel 一樣（-2.345 → -2.35）；很小的數不會變 NaN", CC.round(-2.345, { method: "四捨五入", digits: 2 }) === -2.35 && CC.round(1e-7, { method: "四捨五入", digits: 2 }) === 0 && CC.round(1.23456e-5, { method: "四捨五入", digits: 6 }) === 0.000012);
check("CP01 比較表列出這次用到的取位規則（台幣、外幣）", t.rounding_rules.some((r) => r.scope === "費率（台幣）" && /第 2 位/.test(r.text)) && t.rounding_rules.some((r) => r.scope === "費率（外幣）" && /第 4 位/.test(r.text)));

// ---------- CP02 解約費用：逐年 → 收取年限、第 N 年起免收 ----------
const s1 = CC.surrenderSchedule(P[0]);
const lastPaid = s1.rates.map((v) => v > 0).lastIndexOf(true) + 1;
check("CP02 逐年 10 年、第 1 年＝條款上限 6%", s1.rates.length === 10 && s1.rates[0] === 6);
check("CP02 收取年限＝最後一個大於 0 的年度；第 N 年起免收＝年限＋1", s1.years === lastPaid && s1.free_from === lastPaid + 1 && s1.rates.slice(lastPaid).every((v) => v === 0), JSON.stringify(s1));
check("CP02 逐年遞減（不會變高）", s1.rates.every((v, i) => i === 0 || v <= s1.rates[i - 1]));
check("CP02 同一張商品每次算出來一樣（固定種子）", JSON.stringify(CC.surrenderSchedule(P[0])) === JSON.stringify(s1));
t = CC.build(P, ["A1", "A3"], { meta: META });
const [y1, y3] = cellsOf(t, "surrender_years"), [ff1, ff3] = cellsOf(t, "surrender_free_from");
check("CP02 比較表的收取年限與免收年度跟逐年陣列一致", y1.value === s1.years && ff1.value === s1.free_from && ff1.display === `第 ${s1.free_from} 年起`);
check("CP02 條款寫「無」解約費用：收取 0 年、第 1 年起免收，來源是條款", y3.value === 0 && ff3.value === 1 && y3.source.kind === "clause");

// ---------- CP03 break-even ----------
check("CP03 累積解約費率第一次 ≥ 累積佣金率的年度", CC.breakEven([4, 3, 2, 0], [5, 1, 1, 1]) === 2 && CC.breakEven([6, 0], [5, 1]) === 1);
check("CP03 10 年內都沒有 → null", CC.breakEven([1, 0, 0, 0, 0, 0, 0, 0, 0, 0], [5, 1, 1, 1, 1, 1, 1, 1, 1, 1]) === null);
check("CP03 佣金率依繳費方式：躉繳是單筆型、分期繳是分期型（假設）", CC.commissionSchedule(P[0]).kind === "single" && CC.commissionSchedule(P[4]).kind === "regular");
t = CC.build(P, ["A1", "A5"], { meta: META });
const be = cellsOf(t, "break_even")[0];
check("CP03 比較表的 break-even 跟公式算的一樣，並附公式", be.value === CC.breakEven(s1.rates, CC.commissionSchedule(P[0]).rates) && /累積解約費率/.test(be.formula) && /累積解約費率/.test(t.formulas.break_even));
const fake = mk({ id: "Z9", co: "kgi", name: "低解約費用", surrMax: 0.5 });
const tz = CC.build([P[0], fake], ["A1", "Z9"], { meta: META }), bz = cellsOf(tz, "break_even")[1];
check("CP03 10 年內未達：顯示「10 年內未達」、不是缺資料，而且排在最不利", bz.missing === false && bz.display === "10 年內未達" && row(tz, "break_even").worst.includes("Z9"));

// ---------- CP04 缺資料 ----------
t = CC.build(P, ["A1", "A4"], { meta: META });
const m1 = cellsOf(t, "front_fee")[1], m2 = cellsOf(t, "surrender_schedule")[1], m3 = cellsOf(t, "back_fee")[0];
check("CP04 缺資料標 missing、value 是 null（不是 0）、顯示「條款未載明」", [m1, m2, m3].every((c) => c.missing === true && c.value === null && c.display === "條款未載明"));
check("CP04 缺資料不算差異、不參與 ▲▼", row(t, "front_fee").differs === false && !row(t, "front_fee").best.length);

// ---------- CP05 來源類別 ----------
t = CC.build(P, ["A1", "A2", "A3", "A4", "A5"], { meta: META });
const all = t.groups.flatMap((g) => g.rows.flatMap((r) => Object.values(r.cells).flatMap((c) => [c].concat(c.cells || []))));
check("CP05 每一格（含逐年的每一年）都有來源類別", all.every((c) => c.source && CC.KINDS[c.source.kind] && c.source.kind_label));
const sch = cellsOf(t, "surrender_schedule")[0];
check("CP05 解約費率：第 1 年是條款、第 2 年起一定標模擬", sch.cells[0].source.kind === "clause" && sch.cells.slice(1).every((c) => c.source.kind === "mock") && sch.source.kind === "mock");
check("CP05 佣金率一定標假設、break-even 跟著輸入標模擬", cellsOf(t, "commission_schedule").every((c) => c.source.kind === "assumption") && cellsOf(t, "break_even").filter((c) => !c.missing && c.source.kind !== "clause").length >= 1 && cellsOf(t, "break_even")[0].source.kind === "mock");
check("CP05 條款來源帶網址與資料日期（目前條款＝最新版本的日期）", cellsOf(t, "front_fee")[0].source.url === P[0].src && cellsOf(t, "front_fee")[0].source.as_of === "2026-07-01"
  && CC.build([mk({ id: "V1", co: "cardif", name: "v", premCharge: 1, versions: [{ d: "2025-01-01" }, { d: "2026-05-01" }] }), P[1]], ["V1", "A2"], { meta: META }).groups[1].rows[0].cells.V1.source.as_of === "2026-05-01");
check("CP02 很小的上限：收取年限跟逐年費率一致", (() => { const x = CC.surrenderSchedule(mk({ id: "S0", co: "kgi", name: "s", surrMax: 0.004 })); return x.years === x.rates.map((v) => v > 0).lastIndexOf(true) + 1; })());
check("CP05 比較表列出用到的來源類別（含模擬、假設）", ["clause", "mock", "assumption"].every((k) => t.source_kinds.some((x) => x.kind === k)));
check("CP05 停利機制不在保險商品比較表", !t.groups.flatMap((g) => g.rows).some((r) => /停利/.test(r.label)));

// ---------- CP06 相似規則 ----------
let sm = CC.similar(P, { base: "U1", rule: "channel" });
check("CP06 通路規則：同險種＋同上架銀行（兆豐）", JSON.stringify(sm.ids) === JSON.stringify(["U1", "U2", "U4"]), JSON.stringify(sm.ids));
sm = CC.similar(P, { base: "U1", rule: "pm" });
check("CP06 商品 PM 規則：同險種、細類、幣別類、繳費方式（台幣的 U4 不算）", sm.ids[0] === "U1" && !sm.ids.includes("U4") && sm.ids.includes("U2") && sm.ids.includes("U3"));
sm = CC.similar(P, { base: "A1", rule: "exec" });
check("CP06 主管規則：同險種、每家公司一張", new Set(sm.ids.map((id) => P.find((p) => p.id === id).co)).size === sm.ids.length);
sm = CC.similar(P, { rule: { name: "自訂", criteria: { line: "usd", cur: "FX", company: ["cardif", "fubon"] } } });
check("CP06 自訂分類（指定值）：沒有基準時法巴排第一", sm.ids[0] === "U1" && sm.ids.every((id) => ["U1", "U3"].includes(id)) && sm.rule.text.includes("美元利變"));
check("CP06 主管規則在基準是法巴、還有另一張法巴同類商品時，法巴也只有一張", CC.similar(P, { base: "A1", rule: "exec" }).ids.filter((id) => P.find((p) => p.id === id).co === "cardif").length === 1);
check("CP06 基準沒有上架銀行時，通路規則不會一張都挑不到", CC.similar(P, { base: "A1", rule: "channel" }).ids.length >= 2 && CC.similar(P, { rule: "channel" }).ids.length >= 2);
check("CP06 基準的繳費方式是「—」時，商品 PM 規則不比繳費方式（不會只剩自己）", CC.similar(P, { base: "A6", rule: "pm" }).ids.length >= 2);
check("CP06 自訂分類：空陣列＝不限；繳費方式與幣別可以寫資料上的文字（彈性繳、USD）", CC.similar(P, { rule: { name: "x", criteria: { line: "usd", company: [] } } }).ids.length === 4
  && CC.similar(P, { rule: { name: "x", criteria: { line: "inv", pay: "分期繳" } } }).ids.join() === "A5" && CC.similar(P, { rule: { name: "x", criteria: { line: "usd", cur: "USD" } } }).ids.length === 3);
check("CP06 每個角色都有規則、依角色取規則", ["pm", "actuary", "marketing", "channel", "investment", "exec"].every((r) => CC.ruleForRole(r).id === r) && CC.ruleForRole("admin").id === "pm");
t = CC.build(P, ["U2", "U1"], { meta: META, rule: "channel" });
check("CP06 比較表帶用了哪個相似規則；法巴排最左", t.similarity_rule.id === "channel" && /上架銀行/.test(t.similarity_rule.text) && t.products[0].id === "U1");

// ---------- CP07 數量 ----------
const many = Array.from({ length: 11 }, (_, i) => mk({ id: "M" + i, co: i ? "cathay" : "cardif", name: "商品" + i, premCharge: i, surrMax: 5 }));
check("CP07 2 張、8 張、10 張都能產生", [2, 8, 10].every((n) => CC.build(many, many.slice(0, n).map((p) => p.id), { meta: META }).products.length === n));
let e = throws(() => CC.build(many, many.map((p) => p.id), { meta: META }));
check("CP07 11 張回清楚的錯誤（bad_request、請選 2–10 張）", e && e.code === "bad_request" && /2–10/.test(e.message));
e = throws(() => CC.build(many, ["M0"], { meta: META }));
check("CP07 1 張回錯誤", e && e.code === "bad_request");
e = throws(() => CC.build(many, ["M0", "NOPE"], { meta: META }));
check("CP07 不存在的編號回 not_found 並列出編號", e && e.code === "not_found" && /NOPE/.test(e.message));
check("CP07 重複的編號只算一次", CC.build(many, ["M0", "M1", "M1"], { meta: META }).products.length === 2);
check("CP07 上限是 10", CC.MAX === 10);

// ---------- CP08 差異、▲▼、跟基準比 ----------
t = CC.build(P, ["A2", "A1", "A3"], { meta: META });
const fr = row(t, "front_fee");
check("CP08 有差異的欄位列在 differing_fields；相同的不列", t.differing_fields.includes("front_fee") && !t.differing_fields.includes("status"));
check("CP08 前收費用越低越有利：▲ 最低、▼ 最高", fr.best.join() === "A3" && fr.worst.sort().join() === "A1,A2");
check("CP08 預設基準是法巴：其他商品標比法巴好或差", t.base_id === "A1" && fr.vs_base.A3 === "better" && fr.vs_base.A2 === "same" && !("A1" in fr.vs_base));
check("CP08 「有」比較有利的欄位（加值給付）", row(t, "bonus").best.join() === "A2");
check("CP08 文字欄位不標 ▲▼", !row(t, "company").best.length && !row(t, "company").worst.length);
t = CC.build(P, ["A2", "A3"], { meta: META });
check("CP08 沒有法巴商品時沒有基準（只標最有利、最不利）", t.base_id === null && !Object.keys(row(t, "front_fee").vs_base).length && row(t, "front_fee").best.join() === "A3");

// ---------- CP09 投資標的 ----------
const ft = CC.buildFunds(["T01", "T06", "T10", "T13"]);
const fl = ft.groups.flatMap((g) => g.rows.map((r) => r.key));
check("CP09 欄位：類型、費用率、績效、風險等級、停利機制、退佣", ["type", "expense", "ret1y", "risk", "stop_profit", "rebate"].every((k) => fl.includes(k)));
check("CP09 四種標的（基金、ETF、代操、貨幣帳戶）都有", new Set(CC.FUNDS.map((f) => f.type)).size === 4 && CC.FUNDS.length >= 12);
check("CP09 每一格都是模擬、商品標 is_mock", ft.groups.every((g) => g.rows.every((r) => Object.values(r.cells).every((c) => c.source.kind === "mock"))) && ft.products.every((p) => p.is_mock));
check("CP09 退佣越高越有利、費用率越低越有利", row(ft, "rebate").better === "high" && row(ft, "expense").better === "low" && row(ft, "expense").best.join() === "T13");
check("CP09 停利機制在投資標的比較；匯出時寫出停利門檻", cellsOf(ft, "stop_profit")[2].display.startsWith("有") && CC.exportSheets(ft)[0].rows.find((r) => r[1] === "停利機制").includes("有（報酬達 8%）"));
e = throws(() => CC.buildFunds(["T01", "P400"]));
check("CP09 不存在的標的回 not_found", e && e.code === "not_found");

// ---------- 匯出（F64）：原始值 ----------
t = CC.build(P, ["A1", "A2"], { meta: META, rule: "pm" });
const sheets = CC.exportSheets(t, { exported_at: "2026-12-11 10:00" });
const main = sheets.find((s) => s.name === "比較表").rows, frow = main.find((r) => r[1] === "前收費用率");
check("匯出：比較表工作表寫原始數值（2.345，不是 2.35%）", frow[4] === 2.345 && frow[5] === 2.345 && typeof frow[4] === "number");
check("匯出：每列附單位與取位規則", frow[2] === "%" && /第 2 位/.test(frow[3]) && /第 4 位/.test(frow[3]));
check("匯出：逐年工作表 10 年×2 列、來源工作表有模擬與假設、說明工作表有相似規則與 break-even 公式",
  sheets.find((s) => s.name === "逐年").rows.length === 21 && sheets.find((s) => s.name === "來源").rows.some((r) => r[2] === "模擬") && sheets.find((s) => s.name === "來源").rows.some((r) => r[2] === "假設")
  && sheets.find((s) => s.name === "說明").rows.some((r) => r[0] === "相似規則" && /商品規格/.test(r[1])) && sheets.find((s) => s.name === "說明").rows.some((r) => /break-even/.test(r[0])));
check("匯出：缺資料寫「條款未載明」", main.find((r) => r[1] === "後收費用率")[4] === "條款未載明");

// ---------- 小助手與 agent 共用：從一句話找公司與險種 ----------
check("找公司：我們／國泰／富邦", JSON.stringify(CC.findCompanies("把我們的美元利變跟國泰、富邦同類的拉出來比").sort()) === JSON.stringify(["cardif", "cathay", "fubon"]));
check("找險種：美元利變 → usd、投資型 → inv", CC.findLine("我們的美元利變") === "usd" && CC.findLine("投資型商品") === "inv" && CC.findLine("今天天氣") === null);

// ---------- 真的 real-data.js ----------
const txt = readFileSync(resolve(ROOT, "real-data.js"), "utf8"), X = JSON.parse(txt.slice(txt.indexOf("{"), txt.lastIndexOf("}") + 1));
const self = X.products.find((p) => p.co === "cardif" && p.line === "inv" && p.surrMax != null);
const sr = CC.similar(X.products, { base: self.id, rule: "pm", limit: 8 });
check("real-data：法巴投資型商品用商品 PM 規則找到 8 張同類，至少 3 家公司", sr.ids.length === 8 && new Set(sr.ids.map((id) => X.products.find((p) => p.id === id).co)).size >= 3, JSON.stringify(sr.ids));
const rt = CC.build(X.products, sr.ids, { meta: X.meta, rule: "pm" });
check("real-data：8 張比較表每格都有來源、法巴在最左", rt.products[0].is_self && rt.groups.every((g) => g.rows.every((r) => rt.products.every((p) => r.cells[p.id] && r.cells[p.id].source))));

// ---------- CP10 agent 工具與 skill（F67） ----------
const tools = await import("../agent/tools/index.js").catch((e) => ({ error: e }));
if (tools.error || !tools.REGISTRY || !tools.REGISTRY.has("compare_table")) check("CP10 agent 工具 compare_table、similar_products、ui_action 已註冊", false, tools.error ? String(tools.error) : "還沒做");
else {
  const { REGISTRY } = tools;
  check("CP10 agent 工具 compare_table、similar_products、ui_action 已註冊而且唯讀", ["compare_table", "similar_products", "ui_action"].every((n) => REGISTRY.has(n) && REGISTRY.get(n).readOnly === true));
  const ct = REGISTRY.get("compare_table").run({ ids: sr.ids });
  check("CP10 compare_table 用共用核心：數字跟網頁一樣", ct.table && ct.table.rows.find((r) => r.field === "前收費用率").values[rt.products[0].id] === row(rt, "front_fee").cells[rt.products[0].id].display && ct.refs.length === 8);
  check("CP10 compare_table 超過 10 張回錯誤", !!REGISTRY.get("compare_table").run({ ids: X.products.slice(0, 11).map((p) => p.id) }).error);
  const sp = REGISTRY.get("similar_products").run({ base: self.id, rule: "exec" });
  check("CP10 similar_products 回商品編號與規則", sp.ids && sp.ids[0] === self.id && sp.rule && sp.refs.length === sp.ids.length);
  const ua = REGISTRY.get("ui_action").run({ action: "open_compare", ids: sr.ids.slice(0, 3) });
  check("CP10 ui_action 只回傳動作描述（ui_action 欄位），不改資料", ua.ui_action && ua.ui_action.action === "open_compare" && ua.ui_action.ids.length === 3);
  check("CP10 ui_action 拒絕不認得的動作與不存在的商品", !!REGISTRY.get("ui_action").run({ action: "open_compare", ids: ["NOPE", "NOPE2"] }).error);
  const { loadAll } = await import("../api/_agent/skills.js");
  const { skills, errors } = loadAll();
  check("CP10 skill operate 載入成功（工具都註冊過、輸出格式存在）", skills.has("operate") && !errors.length, JSON.stringify(errors));
  const { runAgent } = await import("../api/_agent/loop.js");
  let n = 0;
  const fakeModel = async () => (++n === 1 ? { toolCalls: [{ id: "c1", name: "ui_action", args: { action: "only_diff", value: "on" } }], provider: "fake", usage: { in: 1, out: 1 } }
    : { text: JSON.stringify({ reply: "已切換成只看有差異的欄位", not_found: false }), provider: "fake", usage: { in: 1, out: 1 } });
  const out = await runAgent({ request: "只看差異", skill: "operate", complete: fakeModel });
  check("CP10 執行迴圈把動作放進 final.actions", Array.isArray(out.actions) && out.actions[0].action === "only_diff" && out.actions[0].value === true && out.result.reply);
}

// ---------- CP11 小助手的規則解析（F66，js/assistant.js 的 parse()） ----------
await import("../js/assistant.js");
const parse = globalThis.AssistantParse;
const pa = (q, ctx) => parse(q, ctx) || {};
const o = pa("把我們的美元利變跟國泰、富邦同類的拉出來比");
check("CP11 「把我們的美元利變跟國泰、富邦同類的拉出來比」→ 開比較表：法巴、國泰、富邦，美元利變，外幣", o.type === "open" && ["cardif", "cathay", "fubon"].every((c) => o.companies.includes(c)) && o.line === "usd" && o.cur === "FX", JSON.stringify(o));
check("CP11 「只看差異」→ 只看差異開；「顯示全部欄位」→ 關", pa("只看差異").type === "diff" && pa("只看差異").on === true && pa("顯示全部欄位").on === false);
check("CP11 「只看解約費用」→ 跳到解約費率那一列（不是只看差異）", pa("只看解約費用").type === "focus" && pa("只看解約費用").key === "surrender_schedule");
check("CP11 「放大字」→ 字體大；「字小一點」→ 小", pa("放大字").value === "l" && pa("字小一點").value === "s");
check("CP11 「匯出 PDF」→ pdf；「匯出 Excel」→ xlsx", pa("匯出 PDF").format === "pdf" && pa("匯出 Excel").format === "xlsx" && pa("幫我列印").format === "pdf");
check("CP11 「投影」→ 開；「結束投影」→ 關", pa("投影").on === true && pa("結束投影").on === false);
check("CP11 「用精算的規則」→ 換相似規則 actuary", pa("用精算的規則").type === "rule" && pa("用精算的規則").rule === "actuary");
check("CP11 同業銷量 → 資料庫沒有（不交給 AI 亂編）", pa("國泰這張賣了多少").type === "not_found" && pa("同業銷量排名").type === "not_found");
check("CP11 在比較表上「加入安聯」→ 加入；不在比較表時當成開新的比較表", pa("加入安聯", { onCompare: true }).type === "add" && pa("加入安聯", { onCompare: true }).companies[0] === "allianz" && pa("加入安聯").type === "open");
check("CP11 「拿掉凱基」→ 移除凱基", pa("拿掉凱基").type === "remove" && pa("拿掉凱基").companies[0] === "kgi");
check("CP11 「投資標的」→ 開投資標的比較；「回首頁」→ 換頁", pa("比一下投資標的").type === "funds" && pa("回首頁").type === "go" && pa("回首頁").page === "home");
const oc = { onCompare: true };
check("CP11 「幫我們把富邦拿掉」只移除富邦（「我們」不是點名法巴）", JSON.stringify(pa("幫我們把富邦拿掉", oc)) === JSON.stringify({ type: "remove", companies: ["fubon"] }), JSON.stringify(pa("幫我們把富邦拿掉", oc)));
check("CP11 「幫我們加入安聯」只加入安聯", JSON.stringify(pa("幫我們加入安聯", oc).companies) === JSON.stringify(["allianz"]));
check("CP11 「幫我們看一下解約費用」「我們想看身故保障」→ 跳到那一列，不是換一張表", pa("幫我們看一下解約費用", oc).type === "focus" && pa("我們想看身故保障", oc).key === "death_type");
check("CP11 「只看國泰的解約費用」→ 跳到解約費率", pa("只看國泰的解約費用", oc).type === "focus" && pa("只看國泰的解約費用", oc).key === "surrender_schedule");
check("CP11 「看一下國泰的加值」「國泰的加值給付」→ 跳到加值給付，不是加入國泰", pa("看一下國泰的加值", oc).key === "bonus" && pa("國泰的加值給付", oc).key === "bonus");
check("CP11 「加國泰」「把富邦加進來」→ 加入", pa("加國泰", oc).type === "add" && pa("把富邦加進來", oc).type === "add");
check("CP11 「把字體大小調小」→ 小、「字體大小改中」→ 中、「字體大小調大」→ 大", pa("把字體大小調小").value === "s" && pa("字體大小改中").value === "m" && pa("字體大小調大").value === "l");
check("CP11 「不用投影了」「別投影」「不要投影」→ 關投影", ["不用投影了", "別投影", "不要投影"].every((q) => pa(q).type === "projection" && pa(q).on === false));
check("CP11 「看最低身故保證」→ 最低身故保證那一列", pa("看最低身故保證", oc).key === "min_guarantee");
check("CP11 「把我們的美元利變跟國泰比解約費用」仍是開比較表（有「比」）", pa("把我們的美元利變跟國泰比解約費用", oc).type === "open" && pa("把我們的美元利變跟國泰比解約費用", oc).companies.includes("cardif"));
check("CP11 解析不了的回 null（才交給 agent）", parse("今天天氣如何") === null && parse("") === null);

console.log(`\n${pass} 通過，${bad} 失敗`);
process.exit(bad ? 1 : 0);
