/* tools/test_compare.mjs — 比較表共用核心（F58–F67）的測試 CP01–CP15（不需要網路、不需要模型）：node tools/test_compare.mjs
 * 對應 docs/plan-比較表.md 第 4 節。只測對外看得到的行為：給一批商品編號，比較表資料長怎樣。用小的假商品，另外用真的 real-data.js 跑一次。 */
import { existsSync, readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import "../js/compare-core.js";
import "../js/data-fixes.js";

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
check("匯出：逐年工作表 10 年×3 列（後收費用率、解約費率、佣金率）、來源工作表有模擬與假設、說明工作表有相似規則與 break-even 公式",
  sheets.find((s) => s.name === "逐年").rows.length === 31 && sheets.find((s) => s.name === "來源").rows.some((r) => r[2] === "模擬") && sheets.find((s) => s.name === "來源").rows.some((r) => r[2] === "假設")
  && sheets.find((s) => s.name === "說明").rows.some((r) => r[0] === "相似規則" && /商品規格/.test(r[1])) && sheets.find((s) => s.name === "說明").rows.some((r) => /break-even/.test(r[0])));
check("匯出：缺資料寫「條款未載明」", main.find((r) => r[1] === "後收費用率（每月）")[4] === "條款未載明");

// ---------- 小助手與 agent 共用：從一句話找公司與險種 ----------
check("找公司：我們／國泰／富邦", JSON.stringify(CC.findCompanies("把我們的美元利變跟國泰、富邦同類的拉出來比").sort()) === JSON.stringify(["cardif", "cathay", "fubon"]));
check("找險種：美元利變 → usd、投資型 → inv", CC.findLine("我們的美元利變") === "usd" && CC.findLine("投資型商品") === "inv" && CC.findLine("今天天氣") === null);

// ---------- 真的 real-data.js ----------
const txt = readFileSync(resolve(ROOT, "real-data.js"), "utf8"), X = JSON.parse(txt.slice(txt.indexOf("{"), txt.lastIndexOf("}") + 1)), RAW = JSON.parse(JSON.stringify(X));
const FIXED = globalThis.DATA_FIXES.apply(X);   // 跟網頁、agent 一樣先更正（F73）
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
check("CP11 「只顯示差異」（開關上的文字）→ 開；「取消只顯示差異」→ 關", pa("只顯示差異").type === "diff" && pa("只顯示差異").on === true && pa("取消只顯示差異").on === false);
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

// ---------- CP12 條款 PDF：逐年解約費率、頁碼、跳到 PDF（F68） ----------
const XC = await import("./extract_clauses.mjs");
const r1 = XC.parseStream("保單年度 解約費用率 1 7.5% 2 6.5% 3 5.5% 第 4 年(含)以後 0% 2.部分提領 同解約費用".replace(/^.*?解約費用率/, ""));
check("CP12 直式表：1 7.5% … 第 4 年(含)以後 0% → 10 年", r1 && JSON.stringify(r1.rates) === JSON.stringify([7.5, 6.5, 5.5, 0, 0, 0, 0, 0, 0, 0]));
check("CP12 直式表：區間（1~2 4%）、中文數字（第一到第二保單年度）、「及之後」", JSON.stringify((XC.parseStream("1~2 4% 3~4 3% 5年(含)以後 0%") || {}).rates) === JSON.stringify([4, 4, 3, 3, 0, 0, 0, 0, 0, 0])
  && JSON.stringify((XC.parseStream("第一到第二保單年度 6% 第三保單年度 3% 第四保單年度及之後 0%") || {}).rates) === JSON.stringify([6, 6, 3, 0, 0, 0, 0, 0, 0, 0]));
check("CP12 直式表：年度不連續、只有一個年度、沒歸零又沒寫「以後」→ 不猜（null）", XC.parseStream("1 7% 3 5% 4 0%") === null && XC.parseStream("1 7%") === null && XC.parseStream("1 7% 2 6% 3 5%") === null);
const h1 = XC.parseHorizontal(["保單年度 1 2 3 4 5+", "解約費用率 13% 11% 10% 4% 0%"]);
check("CP12 橫式表：保單年度 1 2 3 4 5+ ／ 13% 11% 10% 4% 0%", h1 && JSON.stringify(h1.rates) === JSON.stringify([13, 11, 10, 4, 0, 0, 0, 0, 0, 0]));
check("CP12 相容字（年度的「度」是 U+FA01）NFKC 後照樣解析", XC.norm("保單年\uFA01") === "保單年度" && !!XC.parseHorizontal([XC.norm("保單年\uFA01 1 2 3"), "解約費用率 3% 2% 0%"]));
check("CP12 超額保費帳戶、依繳費次數、A／B 型的表不解析", XC.findSurrender(["1.解約費用\n超額保費保單帳戶\n解約費用率\n1~2 4%\n3(含)以後 0%"]) === null
  && XC.findSurrender(["1.解約費用\n商品類型（A 型）：\n保單年度 1 2 3 4 5(含)以後\n解約費用率 7% 5% 3% 1% 0%"].map(XC.norm)) === null
  && !!XC.findSurrender(["1.解約費用\n保單年度 解約費用率\n1 5%\n2 4%\n第 3 年(含)以後 0%"]));
check("CP12 表跨頁（下一頁接著讀），頁碼是表開始的那頁", (() => { const r = XC.findSurrender(["前文", "四、解約及部分提領費用\n1.解約費用\n保單年度 解約費用率\n第 1 年 5%\n第 2 年 4%", "第 3 年 3%\n第 4 年及之後 0%\n2.部分提領費用"]); return r && r.page === 2 && JSON.stringify(r.rates) === JSON.stringify([5, 4, 3, 0, 0, 0, 0, 0, 0, 0]) && /^四、解約/.test(r.excerpt); })());
check("CP12 條文頁碼：標題在「第 N 條」同一列或上一列", JSON.stringify(XC.articlePages(["第一條 保險契約的構成", "保單帳戶價值的部分提領\n第二十一條\n要保人…", "第二十五條 身故保險金的給付"])) === JSON.stringify({ withdrawal: 2, death_type: 3, coverage: 3 }));

// 共用核心吃 docs：有條款附表的用條款、沒有的照舊模擬；格子帶 doc／page／url#page／excerpt
const DOCS = { clauses: {
  A1: { url: P[0].src, status: "ok", surrender: { kind: "table", page: 6, rates: [6, 5, 4, 0, 0, 0, 0, 0, 0, 0], excerpt: "保單年度 解約費用率\n1 6%" }, pageOf: { withdrawal: 4, surrender_schedule: 6 } },
  A3: { url: P[2].src, status: "ok", surrender: { kind: "none", page: 5, rates: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], excerpt: "1.解約費用 無。" }, pageOf: {} },
  A2: { url: P[1].src, status: "ok", surrender: { kind: "unparsed", page: 7, rates: null, excerpt: "A／B 型" }, pageOf: {} } },
  prospectus: { A2: { url: "https://example.com/A2_instruction.pdf", status: "ok", pageOf: { withdrawal: 9, front_fee: 3 } }, A6: { url: "https://example.com/A6.pdf", status: "error", pageOf: { withdrawal: 2 } } } };
const td = CC.build(P, ["A1", "A2", "A3", "A6"], { meta: META, docs: DOCS });
const sy = row(td, "surrender_years").cells, ss = row(td, "surrender_schedule").cells;
check("CP12 有條款附表：收取年限、逐年費率用條款（不是模擬），連到附表那頁", sy.A1.value === 3 && sy.A1.source.kind === "clause" && ss.A1.cells.every((c) => c.source.kind === "clause") && sy.A1.source.page === 6 && sy.A1.source.url === P[0].src + "#page=6" && sy.A1.source.doc === "clause" && /解約費用率/.test(sy.A1.source.excerpt));
check("CP12 解析不確定（unparsed）的照舊模擬並標示，不連 PDF", sy.A2.source.kind === "mock" && !sy.A2.source.url && ss.A2.cells.slice(1).every((c) => c.source.kind === "mock"));
check("CP12 條款寫「無」：逐年 0、收取年限 0，來源是條款", sy.A3.value === 0 && sy.A3.source.kind === "clause" && sy.A3.source.page === 5);
const wd = row(td, "withdrawal").cells;
check("CP12 條文頁碼：條款優先，沒有就用說明書（status ok 才用），都沒有開條款第 1 頁", wd.A1.source.url === P[0].src + "#page=4" && wd.A1.source.doc === "clause"
  && wd.A2.source.url === "https://example.com/A2_instruction.pdf#page=9" && wd.A2.source.doc === "prospectus" && wd.A2.source.page === 9
  && wd.A6.source.url === P[5].src && wd.A6.source.page == null);
check("CP12 欄頭的條款、說明書網址（說明書 status 不是 ok 就沒有）", td.products.find((p) => p.id === "A2").docs.prospectus === "https://example.com/A2_instruction.pdf" && td.products.find((p) => p.id === "A6").docs.prospectus === null && td.products.find((p) => p.id === "A1").docs.clause === P[0].src);
const bev = row(td, "break_even").cells;
check("CP12 break-even：用了條款附表才連 PDF；模擬的不連", bev.A1.source.page === 6 && !bev.A2.source.url);
check("CP12 沒有 docs 時跟原本一樣（模擬、不帶頁碼）", row(CC.build(P, ["A1", "A2"], { meta: META }), "surrender_years").cells.A1.source.kind === "mock");
check("CP12 source 物件不共用：改一格的頁碼不影響別列", row(td, "company").cells.A1.source.page !== 6 || row(td, "company").cells.A1.source !== sy.A1.source);

// data/clauses/clauses.json（tools/extract_clauses.mjs 產生）：解析出的表第 1 年都等於爬蟲記的上限，逐年費率完整
let CL = null; try { CL = JSON.parse(readFileSync(resolve(ROOT, "data/clauses/clauses.json"), "utf8")); } catch (e) { /* 還沒產生 */ }
if (!CL) check("CP12 data/clauses/clauses.json 存在", false, "執行 node tools/extract_clauses.mjs");
else {
  const real = new Map(X.products.map((p) => [p.id, p]));
  const tabs = Object.entries(CL).filter(([k, v]) => k !== "_meta" && v.surrender && (v.surrender.kind === "table" || v.surrender.kind === "none"));
  check("CP12 clauses.json：每張表 10 年都有數字、第 1 年等於爬蟲的上限、「無」的商品爬蟲沒有記上限", tabs.length > 200 && tabs.every(([id, v]) => v.surrender.rates.length === 10 && v.surrender.rates.every((x) => typeof x === "number")
    && (v.surrender.kind === "none" ? !(real.get(id).surrMax > 0) : Math.abs(v.surrender.rates[0] - real.get(id).surrMax) < 1e-9) && v.surrender.page > 0), String(tabs.length));
  const tr = CC.build(X.products, ["P400", "P528"], { meta: X.meta, docs: { clauses: CL } });
  if (tools.REGISTRY) { const ag = tools.REGISTRY.get("compare_table").run({ ids: ["P400", "P528"] });
    check("CP12 agent 的 compare_table 也用條款附表（跟網頁同一份數字）", ag.table && ag.table.rows.find((r) => r.field === "解約費用收取年限").values.P400 === "3 年", JSON.stringify(ag.table && ag.table.rows.find((r) => r.field === "解約費用收取年限"))); }
  check("CP12 真資料：法巴 P400 解約費用收 3 年、第 4 年起免收（條款第 6 頁）", row(tr, "surrender_years").cells.P400.value === 3 && row(tr, "surrender_free_from").cells.P400.value === 4 && row(tr, "surrender_years").cells.P400.source.page === 6);
}

// ---------- CP14 「相似」：通路同客群、投資標的同資產類別＋同風險等級（spec 46、47） ----------
{
  const S = [mk({ id: "S1", co: "cardif", name: "高資產", line: "usd", banks: ["兆豐"], segment: "高資產客戶" }), mk({ id: "S2", co: "cathay", name: "同客群", line: "usd", banks: ["兆豐"], segment: "高資產客戶" }),
    mk({ id: "S3", co: "fubon", name: "沒客群資料", line: "usd", banks: ["兆豐"], segment: "—" }), mk({ id: "S4", co: "kgi", name: "沒有客群的基準", line: "usd", banks: ["兆豐"], segment: "—" })];
  check("CP14 通路規則：基準有客群時只挑同客群", JSON.stringify(CC.similar(S, { base: "S1", rule: "channel" }).ids) === JSON.stringify(["S1", "S2"]) && /同客群/.test(CC.RULES.channel && CC.similar(S, { base: "S1", rule: "channel" }).rule.text));
  check("CP14 通路規則：基準沒有客群資料時不比客群", CC.similar(S, { base: "S4", rule: "channel" }).ids.length === 4);
  const fa = CC.similarFunds({ base: "T06", rule: "f:ar" }), F = new Map(CC.FUNDS.map((f) => [f.id, f]));
  check("CP14 投資標的：同資產類別＋同風險等級，基準排第一", fa.ids[0] === "T06" && fa.ids.length >= 2 && fa.ids.every((id) => F.get(id).asset === "股票" && F.get(id).risk === 4) && fa.rule.text === "同資產類別、同風險等級", JSON.stringify(fa));
  check("CP14 投資標的：每個規則挑出來的都符合條件", Object.values(CC.FUND_RULES).every((r) => CC.FUNDS.every((b) => CC.similarFunds({ base: b.id, rule: r.id }).ids.every((id) => Object.keys(r.criteria).every((k) => F.get(id)[k] === b[k])))));
  check("CP14 投資標的：沒給基準、規則不存在時回清楚的錯誤", throws(() => CC.similarFunds({ rule: "f:ar" })).code === "bad_request" && throws(() => CC.similarFunds({ base: "T01", rule: "nope" })).code === "bad_request" && throws(() => CC.similarFunds({ base: "T99" })).code === "not_found");
  const ftab = CC.buildFunds(fa.ids, { rule: "f:ar" });
  check("CP14 投資標的比較表帶用了哪個相似規則", ftab.similarity_rule && ftab.similarity_rule.id === "f:ar");
  if (tools.REGISTRY) { const ag = tools.REGISTRY.get("similar_products").run({ base: "T06" });
    check("CP14 agent 的 similar_products 也能找相似的投資標的（跟網頁同一份）", JSON.stringify(ag.ids) === JSON.stringify(fa.ids), JSON.stringify(ag)); }
}

// ---------- CP13 條款原文在 PDF 上畫螢光底、網站裡開 PDF（F69） ----------
{
  const W = { words: [
    { page: 6, x0: 100, y0: 100, x1: 200, y1: 110, t: "四、解約費用" }, { page: 6, x0: 100, y0: 120, x1: 140, y1: 130, t: "保單年度" }, { page: 6, x0: 300, y0: 120, x1: 360, y1: 130, t: "解約費用率" },
    { page: 6, x0: 100, y0: 140, x1: 110, y1: 150, t: "1" }, { page: 6, x0: 300, y0: 140, x1: 330, y1: 150, t: "7.5%" }, { page: 6, x0: 50, y0: 800, x1: 90, y1: 810, t: "第6頁" },
    { page: 7, x0: 100, y0: 40, x1: 110, y1: 50, t: "2" }, { page: 7, x0: 300, y0: 40, x1: 330, y1: 50, t: "0%" } ], size: { 6: [600, 1000], 7: [600, 1000] } };
  const L = XC.locate(W, "四、解約費用\n保單年度 解約費用率\n1 7.5%\n2 0%");
  check("CP13 locate：段落每列都找到、頁尾不畫、跨頁的列畫在下一頁、座標是 0–1 比例", L.cover === 1 && L.hl.length === 2 && L.hl[0].page === 6 && L.hl[1].page === 7
    && L.hl[0].rects.length === 5 && L.hl[0].rects.every((r) => r.every((v) => v >= 0 && v <= 1)) && !L.hl[0].rects.some((r) => r[1] > 0.7) && Math.abs(L.hl[0].rects[0][0] - 98 / 600) < 1e-3, JSON.stringify(L));
  check("CP13 locate：找不到的段落不畫", XC.locate(W, "完全不相干的文字").hl.length === 0);
  if (CL) {
    const ex = Object.entries(CL).filter(([k, v]) => k !== "_meta" && v.surrender && v.surrender.excerpt);
    const ok = ([, v]) => Array.isArray(v.surrender.hl) && v.surrender.hl.length && v.surrender.hl.every((h) => (h.page === v.surrender.page || h.page === v.surrender.page + 1) && h.rects.length && h.rects.every((r) => r.length === 4 && r.every((x) => x >= 0 && x <= 1) && r[0] < r[2] && r[1] < r[3]));
    const miss = ex.filter((e) => !ok(e)).map(([k]) => k);
    check("CP13 clauses.json：有原文段落的商品幾乎都有螢光底位置，而且在同一頁或下一頁", ex.length > 200 && miss.length <= ex.length * 0.05, miss.join(","));
    const tr = CC.build(X.products, ["P400", "P528"], { meta: X.meta, docs: { clauses: CL } }), sc = row(tr, "surrender_schedule").cells.P400;
    check("CP13 共用核心把螢光底位置帶到格子的 source.hl（逐年小格也有）", Array.isArray(sc.source.hl) && sc.source.hl[0].page === 6 && sc.cells.every((x) => Array.isArray(x.source.hl)));
    const tm = CC.build(X.products, ["P634", "P400"], { meta: X.meta, docs: { clauses: CL } });
    check("CP13 模擬的解約費率不帶螢光底", !row(tm, "surrender_schedule").cells.P634.source.hl);
  }
  const PDF = await import("../api/pdf.js");
  const tg = PDF.target("P400", "clause");
  check("CP13 /api/pdf 只送清單上的檔：P400 條款網址跟 clauses.json 一樣", CL ? tg && tg.url === CL.P400.url : true);
  check("CP13 /api/pdf 不收奇怪的編號或文件種類", ["../x", "P400.pdf", "", null, "P1/../2"].every((id) => PDF.target(id, "clause") === null) && PDF.target("P400", "other") === null && PDF.target("P99999", "clause") === null);
  const r404 = await PDF.GET(new Request("http://x/api/pdf?id=../etc&doc=clause"));
  check("CP13 /api/pdf 不在清單上回 404", r404.status === 404);
}

// ---------- CP15 後收費用：條款附表的保單管理費、保單行政費（F70，spec 13） ----------
{
  const J = JSON.stringify, TAIL = "\n三、投資相關費用\n1.投資標的申購費 無", fa = (s) => XC.findAdmin(["前文\n一、保費費用 無\n" + s + TAIL]);
  const c1 = fa("二、保險相關費用\n1.保單管理\n費\n註 1\n(1)保單維護費用:每月收取如下表,但符合「高保費優惠」者,免收當月保單維護費用:\n約定外幣幣別 保單維護費用\n美元 3\n歐元 2.5\n(2)帳戶管理費用:每月按當時保單帳戶價值乘上帳戶管理費用率收取\n保單年度 帳戶管理費用率\n1 0.1083%\n2 0. 1083%\n第 3 年(含)以\n後 0%\n註 1:本公司得調整保單管理費,5%");
  check("CP15 法巴：標題與「以後」被換行切開照樣解析，定額與費率分開", c1.kind === "table" && J(c1.rates.slice(0, 4)) === J([0.1083, 0.1083, 0, 0]) && J(c1.fixed.amounts) === J([["USD", 3], ["EUR", 2.5]]) && c1.fixed.waivable === true && !/本公司得調整/.test(c1.excerpt), J(c1));
  const c2 = fa("二、保單行政費\n第一到第二保單年度 每月 0.1%\n第三到第四保單年度 每月 0.08%\n第五保單年度及之後 每月 0%\n三、保單管理費:無");
  check("CP15 國泰：「保單行政費」也算，旁邊的「保單管理費:無」不會蓋掉它", c2.kind === "table" && J(c2.rates) === J([0.1, 0.1, 0.08, 0.08, 0, 0, 0, 0, 0, 0]), J(c2));
  const c3 = fa("二、保單行政費率如下:\n未達 100,000 100,000(含)以上\n第 1 年 每月 0.14% 每月 0.10%\n第 2 年 每月 0.07% 每月 0.05%\n第 3 年及以後 每月 0%");
  check("CP15 依餘額分級：列最高一級並標 tiered", J(c3.rates.slice(0, 3)) === J([0.14, 0.07, 0]) && c3.tiered === true, J(c3));
  const c4 = fa("二、保單管理費\n每月收取當時保單帳戶價值乘以下表所列每月費用率:\n保單年度 1 2(含)以後\n每月費用率 0.084% 0%"), c5 = fa("二、保單管理費 每保單週月日以保單帳戶價值的百分之零點零八計算。");
  check("CP15 橫式兩欄、國字「百分之零點零八」", J(c4.rates.slice(0, 2)) === J([0.084, 0]) && c5.rates.every((v) => v === 0.08));
  const c6 = fa("二、保單管理費\n(1)保單維護費用:每月為新臺幣壹佰元,僅於第一至第四保單年度收取此費用。\n(2)帳戶管理費用:無。");
  check("CP15 只有定額：新臺幣壹佰元、只收前 4 年", c6.kind === "fixed" && J(c6.fixed) === J({ amounts: [["TWD", 100]], waivable: false, years: 4 }), J(c6));
  check("CP15 寫「無」是 none；費用表沒列這一項是 absent；找不到費用表是 null；條件太複雜或讀不出來是 unparsed", fa("二、保單管理費:無").kind === "none" && fa("二、保險成本 詳附表").kind === "absent" && XC.findAdmin(["沒有費用表"]) === null
    && fa("二、保單管理費\n(a)第一張保單:每月為美元3元").kind === "unparsed" && fa("二、保單管理費\n保單年度 1 3\n費率 0.2% 0.1%").kind === "unparsed");

  const A = (admin) => ({ status: "ok", pageOf: {}, admin });
  const R10 = [0.0167, 0.0167, 0, 0, 0, 0, 0, 0, 0, 0];
  const docs = { clauses: { A1: A({ kind: "table", page: 6, rates: R10, tiered: true, fixed: { amounts: [["TWD", 100]], waivable: true, years: null }, excerpt: "保單管理費", hl: [{ page: 6, rects: [[0.1, 0.1, 0.2, 0.2]] }] }),
    A2: A({ kind: "unparsed", page: 9, rates: null, tiered: false, fixed: null, excerpt: "第一張保單" }), A3: A({ kind: "none", page: 5, rates: Array(10).fill(0), tiered: false, fixed: null, excerpt: "保單管理費:無" }), A4: A({ kind: "absent", page: 5, rates: null, tiered: false, fixed: null }) } };
  const tb = CC.build(P, ["A1", "A2", "A3", "A4"], { meta: META, docs }), b = row(tb, "back_fee").cells, x = row(tb, "back_fee_fixed").cells;
  check("CP15 每月費率台幣也取 4 位（0.0167% 不會變 0.02%），原始值不變、來源是條款", b.A1.cells[0].display === "0.0167%" && J(b.A1.value) === J(R10) && b.A1.cells.every((c) => c.source.kind === "clause") && b.A1.cells[0].rounding.digits === 4);
  check("CP15 點格子有頁碼、原文、螢光底；分級的在來源標明", b.A1.source.page === 6 && /#page=6$/.test(b.A1.source.url) && b.A1.source.excerpt === "保單管理費" && b.A1.cells[0].source.hl.length === 1 && /有分級，列最高一級/.test(b.A1.source.label) && !/分級/.test(b.A3.source.label));
  check("CP15 有收但條件太複雜：顯示「見條款」並連到那一頁，不猜數字", b.A2.missing && b.A2.value === null && b.A2.display === "見條款" && b.A2.source.page === 9 && x.A2.display === "見條款");
  check("CP15 條款寫「無」是 0；費用表沒列的是「條款未載明」，不是 0", J(b.A3.value) === J(Array(10).fill(0)) && x.A3.display === "不收" && b.A4.missing && b.A4.display === "條款未載明" && x.A4.display === "條款未載明");
  check("CP15 每月定額寫幣別與條件；後收不混進前收", x.A1.display === "100 元（達標免收）" && row(tb, "front_fee").cells.A1.value === 2.345);
  const ex = CC.exportSheets(tb), yr = ex.find((s) => s.name === "逐年").rows.filter((r) => r[0] === "後收費用率（每月）");
  check("CP15 匯出：逐年工作表有每月費率原始值，讀不成數字的寫「見條款」", yr.length === 10 && yr[0].includes(0.0167) && yr[0].includes("見條款"));
  check("CP15 agent 的精簡版標明分級", /最高一級/.test(CC.compact(tb).rows.find((r) => r.field === "後收費用率（每月）").values.A1) && !/最高一級/.test(CC.compact(tb).rows.find((r) => r.field === "後收費用率（每月）").values.A3));
  check("CP15 小助手：「看管理費」→ 後收費用率那一列", pa("看管理費", oc).key === "back_fee" && pa("看後收費用", oc).key === "back_fee");
  if (CL) {
    const ad = Object.entries(CL).filter(([k, v]) => k !== "_meta" && v.admin), by = (k) => ad.filter(([, v]) => v.admin.kind === k);
    check("CP15 clauses.json：每張表 10 年都有數字、每月不超過 0.5%、不會愈收愈高、有原文與螢光底", by("table").length > 120 && by("table").every(([, { admin: a }]) => a.rates.length === 10 && a.rates.every((v, i) => v >= 0 && v <= 0.5 && (!i || v <= a.rates[i - 1])) && a.rates[0] > 0 && a.excerpt && a.hl.length), String(by("table").length));
    check("CP15 clauses.json：只有定額的都有金額；讀不出來的不到 5%", by("fixed").every(([, { admin: a }]) => a.fixed.amounts.length && a.fixed.amounts.every(([c, n]) => c && n > 0)) && by("unparsed").length < ad.length * 0.05);
    const tr = CC.build(X.products, ["P412", "P528", "P657"], { meta: X.meta, docs: { clauses: CL } }), q = row(tr, "back_fee").cells;
    check("CP15 真資料：法巴 P412 每月 0.1% 收 4 年、國泰 P528 保單行政費 0.1%／0.08%、台灣人壽 P657 分級取最高一級", J(q.P412.value.slice(0, 5)) === J([0.1, 0.1, 0.1, 0.1, 0]) && J(q.P528.value.slice(0, 5)) === J([0.1, 0.1, 0.08, 0.08, 0]) && q.P657.value[0] === 0.216 && /分級/.test(q.P657.source.label));
  }
}

// ---------- CP16 其他條款欄位的原文段落（F71） ----------
{
  const { findQuotes, articles, QUOTE_KEYS } = await import("./clause_quotes.mjs");
  const base = { sub: "變額年金保險", cur: "USD", pay: "彈性繳", minGuar: "無", coverage: "年金給付", premCharge: 2.5, feat: { wd: true, bonus: false }, versions: [{ d: "2026-07-15" }] };
  const ST = {
    "標題＋單獨一列的第一條": (n, t, b) => `${t}\n第${n}條\n${b}`,
    "第一條 標題": (n, t, b) => `第${n}條 ${t}\n${b}`,
    "【標題】＋第 一 條 內文": (n, t, b) => `【${t}】\n第 ${n} 條 ${b}`,
  };
  for (const [name, art] of Object.entries(ST)) {
    const pages = [["法商法國巴黎人壽保險股份有限公司", "測試外幣變額年金保險", "給付項目:年金給付", "115年07月15日 巴黎字第1號函備查", art("二", "貨幣單位", "本契約保險費之收取、給付,以美元為貨幣單位。")].join("\n"),
      [art("十二", "投資標的之收益分配", "投資標的如有收益分配時,本公司應分配予要保人。"), art("十三", "保單帳戶價值的部分提領", "要保人得申請部分提領其保單帳戶價值。"), art("十四", "被保險人身故的通知與返還保單帳戶價值", "被保險人身故者,本公司應返還保單帳戶價值。"), "附表一", "一、保費費用", "未達一百萬 2.5%", "二、保險相關費用", "1.保單管理費 無"].join("\n")];
    const q = findQuotes(pages, base, "巴黎人壽");
    check(`CP16 「${name}」的條款：公司、險種、上市日、幣別、收益分配、部分提領、最低保證、前收都找得到，頁碼對`, q.company.page === 1 && q.product_type.page === 1 && /115年07月15日/.test(q.launch.excerpt) && /美元/.test(q.currency.excerpt) && q.distribution.page === 2 && /收益分配/.test(q.distribution.excerpt) && /部分提領/.test(q.withdrawal.excerpt) && /帳戶價值/.test(q.min_guarantee.excerpt) && /2\.5%/.test(q.front_fee.excerpt) && !/保險相關費用/.test(q.front_fee.excerpt), JSON.stringify(q));
  }
  const pg = ["測試人壽\n一、保費費用\n保費費用率 3%\n二、保險相關費用\n投資帳戶之資產以美元計價。"], no = findQuotes(pg, base, "巴黎人壽");
  check("CP16 對不上格子的值就不給：費率數字不同、只寫到投資標的的幣別、公司不同、沒有加值給付", !no.front_fee && !no.currency && !no.company && !no.bonus && !no.launch, JSON.stringify(no));
  const tbl = findQuotes(["一、保費費用\n保費費用率\n2.5% 1.5% 0%\n二、保險相關費用"], base, "x").front_fee;
  check("CP16 費率列「2.5% 1.5%」不會被當成下一個項目", tbl && /2\.5% 1\.5% 0%/.test(tbl.excerpt), JSON.stringify(tbl));
  check("CP16 條文內文提到「第十二條」不算標題", articles([{ page: 1, t: "依第十二條約定辦理,並通知要保人。" }]).length === 0);
  const QF = new URL("../data/clauses/quotes.json", import.meta.url), Q = existsSync(QF) ? JSON.parse(readFileSync(QF, "utf8")) : null;
  check("CP16 data/clauses/quotes.json 在", !!Q);
  if (Q && CL) {
    const PRO = JSON.parse(readFileSync(new URL("../data/prospectus/prospectus.json", import.meta.url), "utf8"));
    const ids = Object.keys(Q).filter((k) => k !== "_meta"), all = ids.flatMap((id) => Object.entries(Q[id]).map(([k, q]) => ({ id, k, q }))), byId = Object.fromEntries(X.products.map((p) => [p.id, p]));
    const bad1 = all.filter(({ k, q }) => !QUOTE_KEYS.includes(k) || !q.excerpt || !(q.page >= 1) || (q.doc && q.doc !== "prospectus"));
    check("CP16 每一段都有欄位、頁碼、原文", all.length > 2500 && !bad1.length, `${all.length} ${bad1.slice(0, 3).map((x) => x.id + x.k)}`);
    const badHl = all.filter(({ q }) => (q.hl || []).some((h) => h.page < q.page || h.page > q.page + 2 || !h.rects.length || h.rects.some((r) => r.length !== 4 || r.some((x) => x < 0 || x > 1) || r[0] >= r[2] || r[1] >= r[3])));
    const noHl = all.filter(({ q }) => !(q.hl || []).length);
    check("CP16 螢光底在那一頁附近、座標在頁面內；沒有螢光底的不到 3%", !badHl.length && noHl.length < all.length * 0.03, `壞 ${badHl.length}，沒有 ${noHl.length}`);
    const badDoc = all.filter(({ id, q }) => { const d = q.doc ? PRO[id] : CL[id]; return !d || d.status !== "ok" || (d.pages && q.page > d.pages); });
    check("CP16 每一段的 PDF 都在清單上（條款或說明書），頁碼不超過總頁數", !badDoc.length, badDoc.slice(0, 5).map((x) => x.id + x.k).join(","));
    const sq = (s) => String(s).normalize("NFKC").replace(/\s/g, ""), ff = all.filter((x) => x.k === "front_fee"), badFf = ff.filter(({ id, q }) => { const v = +byId[id].premCharge; return v ? !new RegExp(`${String(v).replace(".", "\\.")}(?:\\.0+|0*)?%`).test(sq(q.excerpt)) : !/無|0%|免收|不收|未另外收取/.test(q.excerpt); });
    check("CP16 前收費用的原文都寫到那個費率", ff.length > 200 && !badFf.length, badFf.map((x) => x.id).join(","));
    const NM = { USD: /美元|美金/, TWD: /新[臺台]幣/ }, badC = all.filter(({ id, k, q }) => k === "currency" && NM[byId[id].cur] && !NM[byId[id].cur].test(sq(q.excerpt)));
    check("CP16 計價幣別的原文都寫到那個幣別", !badC.length, badC.map((x) => x.id).join(","));
    const miss = X.products.filter((p) => CL[p.id] && CL[p.id].status === "ok" && !(Q[p.id] && Q[p.id].company && Q[p.id].coverage));
    check("CP16 有條款 PDF 的商品幾乎都有公司與給付項目的原文", miss.length < 248 * 0.05, miss.map((p) => p.id).join(","));
  }
}

// ---------- CP18 爬蟲資料的更正（F73） ----------
{
  const J = JSON.stringify, raw = Object.fromEntries(RAW.products.map((p) => [p.id, p])), now = Object.fromEntries(X.products.map((p) => [p.id, p])), AP = globalThis.DATA_FIXES.apply;
  const di = FIXED.filter((f) => f.field === "distribution"), other = X.products.filter((p) => J(p) !== J(raw[p.id]) && !FIXED.some((f) => f.id === p.id));
  check("CP18 只動到更正名單上的商品；再套一次不會再改", !other.length && AP(X).length === 0, other.map((p) => p.id).join(","));
  check("CP18 爬蟲自己修好、或值變成別的，就不再改", (() => { const d = JSON.parse(J(RAW)); d.products.forEach((p) => { if (p.premCharge != null) p.premCharge = 20; if (p.feat) p.feat.dist = true; }); return AP(d).length === 0 && d.products.every((p) => p.premCharge == null || p.premCharge === 20); })());
  check("CP18 沒有資料、欄位缺的不會壞掉", AP(null).length === 0 && AP({}).length === 0 && AP({ products: [{ name: "x" }] }).length === 0);
  if (di.length) {
    check("CP18 提解／撥回改成「有」的，條款原文都寫到提減或撥回", CL ? (() => { const q = JSON.parse(readFileSync(new URL("../data/clauses/quotes.json", import.meta.url), "utf8")); return di.every(({ id }) => q[id] && q[id].distribution && /提減|撥回|提解/.test(q[id].distribution.excerpt.split("\n").slice(1).join(""))); })() : true);
    check("CP18 優點與機制文字跟著改，不自相矛盾", di.every(({ id }) => now[id].pros.includes("有提解／撥回") && !now[id].pros.includes("條款未見特殊機制") && /提解／撥回/.test(now[id].dividend)));
    const t2 = CC.build(X.products, ["P400", "P528"], { meta: X.meta });
    if (di.some((f) => f.id === "P400")) check("CP18 比較表：P400 的提解／撥回是「有」，跟國泰 P528 沒有差異", row(t2, "distribution").cells.P400.display === "有" && row(t2, "distribution").differs === false);
  }
  const fr = FIXED.filter((x) => x.field === "front_fee");
  if (fr.length) check("CP18 前收取最高一級（富邦年年吉祥 60%、真豐利 5%，法巴繽紛人生 3%），費用與缺點文字一致", fr.every((f) => now[f.id].premCharge === f.now && now[f.id].fees.front === f.now + "%" && now[f.id].cons.includes(`前置費用 ${f.now}%`) && !now[f.id].cons.includes(`前置費用 ${f.was}%`)), JSON.stringify(fr));
  if (fr.length && CL) check("CP18 前收不低於原文段落裡的最高費率", (() => { const q = JSON.parse(readFileSync(new URL("../data/clauses/quotes.json", import.meta.url), "utf8")); return X.products.every((p) => { const e = q[p.id] && q[p.id].front_fee; return !e || Math.max(0, ...[...e.excerpt.matchAll(/(\d+(?:\.\d+)?)\s*%/g)].map((m) => +m[1])) <= p.premCharge; }); })());
  const { site } = await import("../api/_agent/data.js"), S = Object.fromEntries(site().products.map((p) => [p.id, p]));
  check("CP18 agent 讀到的商品跟網頁更正後的一樣", X.products.every((p) => J(p) === J(S[p.id])));
  const html = readFileSync(resolve(ROOT, "index.html"), "utf8"), at = (s) => html.indexOf(`<script src="${s}">`);
  check("CP18 網頁在 real-data.js 之後、其他頁面程式之前載入更正", at("real-data.js") > 0 && at("js/data-fixes.js") > at("real-data.js") && at("js/data-fixes.js") < at("real-merge.js"));
}

console.log(`\n${pass} 通過，${bad} 失敗`);
process.exit(bad ? 1 : 0);
