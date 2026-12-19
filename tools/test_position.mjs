/* tools/test_position.mjs — 規格定位後端的測試（F90）：node tools/test_position.mjs
 * 編號 T1–T25 對應 docs/changes/spec-規格定位後端重做.md 第 9 節。 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import "../js/position-cost.js";
import "../js/position-rules.js";
import "../js/position-core.js";
import { loadProducts } from "./extract_fields.mjs";

const PC = globalThis.PositionCost, P = globalThis.PositionCore, PR = globalThis.PositionRules;
const read = (f) => JSON.parse(readFileSync(new URL("../" + f, import.meta.url), "utf8")), DATA = loadProducts(), FIELDS = read("data/compare-fields.json"), FEES = read("data/positioning-fees.json");
const M = P.createMarket({ products: DATA.products, fields: FIELDS, fees: FEES, meta: DATA.meta, shelf: DATA.shelf, fx: P.fxFrom(DATA.market.macro.series) }), SC = { premium: 1500000, currency: "TWD" };
let n = 0; const fails = [];
const T = (name, fn) => { n++; try { fn(); console.log("  ✓ " + name); } catch (e) { fails.push(name); console.log("  ✗ " + name + "\n      " + String(e.message).split("\n").slice(0, 6).join("\n      ")); } };
const near = (a, b, tol, what = "") => assert.ok(typeof a === "number" && Math.abs(a - b) <= tol, `${what} 得到 ${a}，應為 ${b}（±${tol}）`);
const ten = (...xs) => Array.from({ length: 10 }, (_, i) => (i < xs.length ? xs[i] : 0));

// ---------- 費用引擎 ----------
const A = { premium: 1500000, load_pct: 5, fixed_by_year: Array(10).fill(100), acct_by_year: ten(), surrender_by_year: ten() };
const B = { premium: 1500000, load_pct: 0, fixed_by_year: Array(10).fill(100), acct_by_year: ten(.1, .1, .1, .1, .1, .1), surrender_by_year: ten(6, 5, 4, 3, 2, 1) };
const C = { premium: 100000, load_pct: 0, fixed_by_year: ten(), acct_by_year: ten(.125, .125, .125, .125), surrender_by_year: ten(20, 15, 10, 5), bonus: [{ type: "avg_av", from: 5, to: null, rate: .5 }] };
const RIY = (r, N) => r.riy[N] * 100, YEARS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

T("T1 案例 A（前收型）", () => {
  const r = PC.cost(A, { curve: YEARS });
  for (const [N, sv, riy, c] of [[1, 1423800, 5.08, 76200], [3, 1421400, 1.7781, 78600], [5, 1419000, 1.1041, 81000], [10, 1413000, .5957, 87000]]) {
    near(PC.simulate(A).sv[N], sv, .01, `SV${N}`); near(RIY(r, N), riy, .0001, `RIY${N}`); near(r.cost_amount[N], c, .01, `C${N}`);
  }
  near(r.cost_ratio[10], .058, 1e-9);
  const s = PC.cost(A, { r: .02 }); near(PC.simulate(A, { r: .02 }).av[10], 1723785.47, .01); near(RIY(s, 10), .5997, .0001); near(s.cost_amount[10], 104706.16, .01);
});
T("T2 案例 B（後收型），成本曲線不是單調的", () => {
  const r = PC.cost(B, { curve: YEARS }), x = PC.simulate(B);
  for (const [N, av, sv, riy, c] of [[1, 1480905.25, 1392050.93, 7.1966, 107949.07], [2, 1462038.38, 1388936.46, 3.7733, 111063.54], [3, 1443396.67, 1385660.80, 2.6083, 114339.20], [4, 1424977.44, 1382228.11, 2.0235, 117771.89],
    [5, 1406778.02, 1378642.46, 1.6732, 121357.54], [6, 1388795.80, 1374907.84, 1.4408, 125092.16], [7, 1387595.80, 1387595.80, 1.1066, 112404.20], [8, 1386395.80, 1386395.80, .9796, 113604.20], [9, 1385195.80, 1385195.80, .8808, 114804.20], [10, 1383995.80, 1383995.80, .8017, 116004.20]]) {
    near(x.av[N], av, .01, `AV${N}`); near(x.sv[N], sv, .01, `SV${N}`); near(RIY(r, N), riy, .0001, `RIY${N}`); near(r.cost_amount[N], c, .01, `C${N}`);
  }
  assert.ok(r.cost_amount[7] < r.cost_amount[6]);
  const s = PC.cost(B, { r: .02, curve: YEARS }); near(PC.simulate(B, { r: .02 }).av[10], 1688418.06, .01); near(RIY(s, 10), .8097, .0001); near(s.cost_amount[10], 140073.57, .01); near(RIY(s, 1), 7.3398, .0001); near(RIY(s, 5), 1.7027, .0001);
});
T("T3 A 對 B：只看前置費用會誤導", () => { const a = PC.cost(A), b = PC.cost(B); assert.ok(A.load_pct > B.load_pct); assert.ok(b.riy[10] > a.riy[10]); assert.ok(b.riy[1] > a.riy[1]); });
T("T4 案例 C：凱基鑫收益跟說明書對帳", () => {
  const x = PC.simulate(C); near(x.av[1], 98510.3, .1); near(x.sv[1], 78808, 1); near(x.av[10], 96551, 1);
  [471, 473, 476, 478, 480].forEach((v, i) => near(x.bonus[5 + i], v, 1, `第 ${5 + i} 週年回饋金`)); near(RIY(PC.cost(C), 10), .3504, .0001);
});
T("T6 費用大於帳戶：失效月份正確、不輸出 RIY", () => {
  const r = PC.cost({ ...A, premium: 1000, load_pct: 0 }); assert.equal(r.lapsed.month, 10); assert.equal(r.riy, null); assert.equal(r.cost_amount, null);
});
T("T7 結果裡沒有逐年帳戶價值", () => { const keys = JSON.stringify(PC.cost(B)); assert.ok(!/"(av|sv|bonus)"/.test(keys)); });
T("分期繳：沒有費用時 RIY 是 0；第一年費用高的 RIY 大於 0", () => {
  const z = { premiums: [100, 100, 100], load_pct: 0, fixed_by_year: ten(), acct_by_year: ten(), surrender_by_year: ten() };
  near(PC.cost(z).riy[10], 0, 1e-9); assert.ok(PC.cost({ ...z, load_by_year: [60, 30, 0] }).riy[10] > 0);
});
T("保費費用分十二次收：總額一樣", () => { const x = PC.simulate({ ...A, load_installments: 12 }); near(x.av[10], 1413000, .01); });

// ---------- 資料層、系列層 ----------
const mini = (over, f = {}, fees = {}) => { const ps = over.map((o, i) => ({ id: "X" + i, line: "inv", co: "kgi", cur: "USD", versions: [{ d: "2026-01-01", c: "核准（甲1號）" }], ...o })); return P.createMarket({ products: ps, fields: Object.fromEntries(ps.map((p, i) => [p.id, f[i] || {}])), fees, meta: { today: "2026-10-26" } }); };
const fullFees = { load: { tiers: { "*": [[0, 0]] }, installments: 1 }, acct: { tiers: { "*": [[0, ten(.1)]] } }, maint: { amount: { "*": 0 }, waive: {}, from_year: 1, to_year: null } };

T("T5 缺任一必要費用：不試算，列出缺什麼", () => {
  for (const [drop, key] of [["load", "premium_load_tiers"], ["acct", "acct_fee_by_year"], ["maint", "maint_fee"]]) { const f = { ...fullFees }; delete f[drop]; const c = P.costOf({ fees: f, surrender: ten(5), currencies: ["TWD"] }, SC); assert.equal(c.computable, false); assert.deepEqual(c.missing, [key]); }
  assert.deepEqual(P.costOf({ fees: fullFees, surrender: null, currencies: ["TWD"] }, SC).missing, ["surrender_by_year"]);
  assert.deepEqual(P.costOf({ fees: fullFees, surrender: ten(5), currencies: ["TWD"] }, {}).missing, ["premium"]);
  assert.deepEqual(P.costOf({ fees: fullFees, surrender: ten(5), currencies: ["USD"] }, SC).missing, ["fx"]);   // 沒有匯率不猜
  assert.equal(P.costOf({ fees: fullFees, surrender: ten(5), currencies: ["TWD"] }, SC).computable, true);
});
const HOLD_NAME = "法商法國巴黎人壽享富足外幣變額年金保險(乙型)", MH = P.createMarket({ products: DATA.products, fields: FIELDS, fees: FEES, meta: DATA.meta, shelf: DATA.shelf, fx: M.fx, holds: { [HOLD_NAME]: { premium_load_tiers: "等商品端確認" } } });
T("D4 待核對的商品不試算（2026-12-16 起享富足乙型依條款算，這裡用 holds 參數測機制）", () => { const r = MH.records.find((x) => x.name === HOLD_NAME); assert.equal(r.cells.front_load_max.verified, false); assert.deepEqual(P.recordCost(r, { ...SC, fx: MH.fx }).missing, ["premium_load_tiers"]); assert.equal(M.records.find((x) => x.name === HOLD_NAME).cells.front_load_max.verified, true); });
T("T13 沒找到不等於無", () => {
  const m = mini([{ name: "甲變額年金保險" }, { name: "乙變額年金保險" }, { name: "丙變額年金保險" }], [{ bonus: { display: "未提供", value: 0, basis: "absent_in_full_clause" } }, {}, { bonus: { display: "第 5 年起每年 0.5%", value: .5 } }]);
  assert.deepEqual(m.records.map((r) => r.cells.bonus.state), ["none", "unstated", "value"]);
  const s = P.evaluate(m, P.blankDraft("VA"), {}).fields.find((f) => f.key === "bonus").peers; assert.deepEqual([s.yes, s.no, s.unknown], [1, 1, 1]);
});
T("說明書 0% 範例證明沒收的才當 0（R22）：只有驗算對得上的 10 張，對不上的照樣不試算", () => {
  const z = Object.entries(FEES).filter(([, x]) => x.example_zero).map(([id]) => id); assert.deepEqual(z, ["P528", "P535", "P537", "P540", "P542", "P552", "P554", "P562", "P564", "P591"]);
  for (const id of z) { const c = P.recordCost(M.byId.get(id), { ...SC, fx: M.fx }); assert.equal(c.computable, true, id); assert.ok(c.notes.some((x) => /說明書 0% 報酬的範例/.test(x)), id); }
  for (const id of ["P530", "P546", "P589"]) assert.equal(P.recordCost(M.byId.get(id), { ...SC, fx: M.fx }).computable, false, id);
  const r = M.byId.get("P528"), c = r.cells.front_load_max; assert.equal(c.state, "none"); assert.equal(c.source.kind, "prospectus"); assert.ok(c.note && c.source.page);
  const d = P.applyPatch(P.draftFrom(M, "P528"), { premium_load_pct: null }); assert.equal(P.evaluate(M, d, SC).cost.computable, false);   // 草稿清空＝沒填，不再沿用這個 0
});
T("給畫面用的競品欄：缺的是 null 不是 0，逐年費率有 10 年", () => { const s = P.evaluate(M, P.draftFrom(M, "P402"), SC); assert.equal(s.similar.list.length, 3); for (const x of [s.side, ...s.similar.list.map((k) => k.side)]) { for (const c of Object.values(x.cells)) if (c.state === "unstated") assert.equal(c.v, null); if (x.surrender_by_year) assert.equal(x.surrender_by_year.length, 10); } });
T("矛盾的欄位（verified:false）當沒寫", () => { const id = Object.keys(FIELDS._meta.conflicts).find((k) => M.byId.has(k) && FIELDS._meta.conflicts[k].some((x) => x.key === "loan_ratio")), c = M.byId.get(id).cells.loan_ratio; assert.equal(P.known(c), false); assert.ok(c.note); });
T("T14 條款只寫外幣：FX_UNSPECIFIED，不當成多幣別", () => {
  const m = mini([{ name: "甲外幣變額年金保險", cur: "FX" }]); assert.deepEqual(m.records[0].cells.currencies.value, ["FX_UNSPECIFIED"]);
  const s = P.evaluate(m, P.blankDraft("VA"), {}).fields.find((f) => f.key === "currencies").peers; assert.equal(s.n_known, 0);
});
T("T15 系列合併：幣別、甲乙型併；躉繳、彈性不併但同 family", () => {
  const m = mini(["金好外幣變額年金保險", "金好變額年金保險", "金好變額年金保險(乙型)", "順利躉繳變額年金保險", "順利彈性繳變額年金保險", "金好變額萬能壽險"].map((name) => ({ name })));
  assert.equal(m.series.length, 4); assert.equal(m.series.find((s) => /金好.*年金/.test(s.name)).record_ids.length, 3);
  const t = m.series.filter((s) => /順利/.test(s.name)); assert.equal(t.length, 2); assert.equal(t[0].family_id, t[1].family_id);
});
T("重複資料、批註條款不算進市場", () => { const m = mini([{ name: "甲變額年金保險" }, { name: "甲變額年金保險" }, { name: "甲批註條款變額年金保險" }]); assert.equal(m.series[0].record_ids.length, 1); assert.equal(m.excluded.length, 2); });
T("現售分級：3 年以上又沒有上架證據的另外列出；逕修不算核備", () => {
  const m = mini([{ name: "甲變額年金保險", versions: [{ d: "2020-01-01", c: "核准（甲1號）" }, { d: "2026-07-01", c: "逕修（配合函令）" }] }, { name: "乙變額年金保險" }]);
  assert.deepEqual(m.series.map((s) => s.status), ["S3", "S2"]); assert.equal(m.unknown_status.length, 1); assert.equal(P.evaluate(m, P.blankDraft("VA"), {}).market.all, 1);
});
T("T16 每個統計都有兩個口徑，peers 不含法巴", () => {
  const r = P.evaluate(M, P.blankDraft("VA"), SC); for (const f of r.fields) { assert.ok(f.all && f.peers, f.key); assert.ok(!("cardif" in (f.peers.missing_by_company || {}))); assert.ok(f.all.n >= f.peers.n); }
  assert.ok(r.market.all > r.market.peers); assert.equal(r.market.coverage_note, "已收錄 5 家公司"); assert.ok(r.similar.list.every((x) => x.company !== "cardif"));
});

// ---------- 統計 ----------
const rows = (n, f, co = () => "a") => Array.from({ length: n }, (_, i) => ({ v: f(i), s: { company: co(i), name: "n" + i } }));
T("T8 同分很多：三段式與中位秩百分位", () => { const p = P.threeWay([...Array(77).fill(0), ...Array(76).fill(3)], 0); assert.deepEqual([p.below, p.equal, p.above], [0, 77, 76]); near(p.pr, .2516, .0001); });
T("T9 type 7 分位數", () => {
  near(P.quantile([1, 2, 3, 4], .25), 1.75, 1e-12); near(P.quantile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], .9), 9.1, 1e-12); near(P.quantile([15, 20, 35, 40, 50], .4), 29, 1e-12);
});
T("T10 件數少時只給該給的", () => {
  const has = (n) => { const s = P.numericStat(rows(n, (i) => i), 3); return ["values", "median", "position", "q1"].filter((k) => k in s); };
  assert.deepEqual(has(4), ["values"]); assert.deepEqual(has(9), ["values", "median"]); assert.deepEqual(has(19), ["median", "position"]); assert.deepEqual(has(20), ["median", "position", "q1"]);
  assert.ok(!/mean|sd|stdev/.test(JSON.stringify(P.numericStat(rows(20, (i) => i), 3))));
});
T("件數少時不排名次，但給高於／相同／低於的計數畫長條", () => { for (const n of [3, 9]) { const p = P.numericStat(rows(n, (i) => i), 2).position_few; assert.deepEqual(p, { below: 2, equal: 1, above: n - 3 }); } assert.ok(!("position_few" in P.numericStat(rows(9, (i) => i), null))); assert.ok(!("position_few" in P.numericStat(rows(19, (i) => i), 3))); });
T("T11 有效公司數；少於 3 家要加註", () => { near(P.effectiveCompanies([20, 8, 6, 4]), 2.8, .01); assert.ok(P.numericStat(rows(12, (i) => i, (i) => "c" + (i % 2)), 3).notes.length); });
T("T12 三態上下界", () => { const b = P.bounds(40, 70, 43); near(b.low, .261, .001); near(b.high, .542, .001); near(b.known_only, .364, .001); assert.equal(b.unreliable, true); });
T("各家一票：跟件數算的差超過 15 個百分點要提醒", () => { const s = P.numericStat(rows(20, (i) => (i < 18 ? 0 : 9), (i) => (i < 18 ? "a" : "b" + i)), 5); assert.equal(s.position.company_weight_alert, true); });

// ---------- 相似度 ----------
T("T18 幣別集合", () => { assert.equal(P.jaccard(["TWD"], ["TWD", "USD"]), .5); assert.equal(P.jaccard(["USD"], ["AUD"]), 1); });
T("T17 缺值不算距離、算覆蓋率；低於 0.6 不進清單", () => {
  const m = mini([{ name: "甲變額年金保險" }, { name: "乙變額年金保險" }], [{ bonus: { display: "未提供", value: 0 } }, {}]), u = m.records.map((r) => P.recordUnit(r, {})), g = P.gower(u, "VA")(u[0], u[1]);
  assert.ok(!g.parts.some((p) => p.key === "bonus")); near(g.coverage, .25, 1e-9); near(g.parts.reduce((a, p) => a + p.contribution, 0), g.d, 1e-5);   // 只有幣別兩邊都知道
  const n = P.nearest(u[0], [u[1]], "VA"); assert.equal(n.list.length, 0); assert.equal(n.skipped_low_coverage, 1);
});
const pairs = M.series.filter((s) => s.record_ids.length === 2 && s.records[0].cells.currencies.value.join() !== s.records[1].cells.currencies.value.join());
const twins = (skip) => ["VA", "VUL", "VL"].flatMap((type) => { const u = M.records.filter((r) => r.product_type === type).map((r) => P.recordUnit(r, { ...SC, fx: M.fx })), by = new Map(u.map((x) => [x.id, x])), g = P.gower(u, type, { skip });
  return pairs.filter((s) => s.product_type === type).flatMap((s) => [[0, 1], [1, 0]].map(([a, b]) => { const me = by.get(s.record_ids[a]), other = by.get(s.record_ids[b]), d = g(me, other).d; return u.filter((x) => x !== me && x !== other && g(me, x).coverage >= .6 && g(me, x).d < d - 1e-9).length; })); });
const recall = (t, k) => t.filter((r) => r < k).length / t.length, show = (t) => `Recall@1 ${(recall(t, 1) * 100).toFixed(1)}%、Recall@3 ${(recall(t, 3) * 100).toFixed(1)}%`;
// 借款成數也要拿掉：法巴的成數是跟著幣別定的（外幣 20%、台幣 60% 或 40%），跟幣別欄是同一個差別。只拿掉幣別欄的結果一起印出來，沒過的全是法巴
T("T19 雙胞胎還原：同系列台幣版和外幣版互相最近", () => { const only = twins(["currencies"]), t = twins(["currencies", "loan_ratio"]); console.log(`      ${t.length} 張，${show(t)}（只拿掉幣別欄：${show(only)}）`); assert.ok(recall(t, 3) >= P.CONFIG.twin_recall3_target); });
T("T20 權重擾動 200 次，前 5 名要穩", () => {
  let seed = 20261214; const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }, [lo, hi] = P.CONFIG.perturb_range, us = P.scopeOf(M, "VA").map((s) => P.unitOf(s, { ...SC, fx: M.fx }, "TWD")), peers = us.filter((u) => !u.s.is_own), own = us.filter((u) => u.s.is_own).slice(0, 5), top = (u, w) => P.nearest(u, peers, "VA", { k: 5, weights: w }).list.map((x) => x.id), base = own.map((u) => top(u)), all = [];
  for (let i = 0; i < P.CONFIG.perturb_runs; i++) { const w = Object.fromEntries(Object.entries(P.CONFIG.group_weights).map(([k, v]) => [k, v * (lo + (hi - lo) * rnd())])); own.forEach((u, j) => all.push(1 - P.jaccard(base[j], top(u, w)))); }
  const avg = all.reduce((a, b) => a + b, 0) / all.length; console.log(`      平均重疊 ${avg.toFixed(3)}`); assert.ok(avg >= P.CONFIG.perturb_jaccard_target);
});

// ---------- 法規 ----------
const rule = (d, sc, id) => PR.check(d, sc, {}).results.find((r) => r.id === id), vul = P.applyPatch(P.blankDraft("VUL"), { db_types: ["甲型"], premium_load_pct: 0 }), ratioSc = { age: 35, account_value: 500000, premium: 500000, sum_insured: 1500000 };
T("T21 最低比率：35 歲甲型 150% < 160% 觸發", () => { const r = rule(vul, ratioSc, "R1"); assert.equal(r.result, "triggered"); assert.deepEqual(r.detail, { ratio: 150, min: 160 }); assert.equal(rule(vul, { ...ratioSc, sum_insured: 1600000 }, "R1").result, "not_triggered"); assert.equal(rule(vul, { ...ratioSc, age: 41 }, "R1").result, "not_triggered"); });
T("T39 R1：分母是扣掉保費費用的投資保費；沒有保費費用率先問；未滿 15 歲不套比率表", () => {
  const d5 = P.applyPatch(vul, { premium_load_pct: 5 }), r = rule(d5, ratioSc, "R1");   // 帳戶 50 萬＋保費 50 萬×95% = 97.5 萬；甲型給付 150 萬 → 153.85%
  assert.equal(r.result, "triggered"); assert.deepEqual(r.detail, { ratio: 153.85, min: 160 });
  const noLoad = P.applyPatch(P.blankDraft("VUL"), { db_types: ["甲型"] }); assert.deepEqual(rule(noLoad, ratioSc, "R1").need, ["保費費用率"]);
  const tiers = P.applyPatch(vul, { premium_load_tiers: { "*": [[0, 5], [1000000, 2]] } }); assert.equal(rule(tiers, { ...ratioSc, premium: 1000000 }, "R1").detail.ratio, +(1500000 / 1480000 * 100).toFixed(2), "分級：100 萬那一級 2%");
  const kid = rule(vul, { ...ratioSc, age: 10 }, "R1"); assert.equal(kid.result, "not_triggered"); assert.deepEqual(kid.detail, { under15: true, protection: 500000 });
  const kidB = rule(P.applyPatch(vul, { db_types: ["乙型"] }), { ...ratioSc, age: 10 }, "R1"); assert.equal(kidB.detail.protection, 1500000);
});
T("T40 R16、R17：變額萬能、變額壽險有保證時也檢查；沒有保證不檢查", () => {
  for (const ty of ["VUL", "VL"]) {
    const none = P.blankDraft(ty); assert.equal(rule(none, {}, "R16"), undefined); assert.equal(rule(none, {}, "R17"), undefined);
    const g = P.applyPatch(none, { rules: { gmdb_pct: 120 } }); assert.equal(rule(g, {}, "R16").result, "triggered", ty + " 保證 120% 超過已繳保費"); assert.equal(rule(g, {}, "R17").result, "no_data");
    const t = P.applyPatch(none, { rules: { guarantee_types: ["GMDB"], gmdb_fee_age_band: 10 } }); assert.equal(rule(t, {}, "R17").result, "triggered");
  }
});
T("T41 R22：年數只算費率大於 0 的年；尾端補 0 不影響", () => {
  const r22 = (l) => rule(P.applyPatch(P.blankDraft("VUL"), { rules: { target_load_by_year: l } }), {}, "R22").result;
  assert.equal(r22([60, 30, 30, 15, 15]), "not_triggered"); assert.equal(r22([60, 30, 30, 15, 15, 0, 0, 0]), "not_triggered"); assert.equal(r22([60, 90]), "triggered"); assert.equal(r22([60, 90, 0, 0, 0, 0]), "triggered");
  assert.equal(r22([70, 30, 20, 15, 15]), "triggered", "70 > 平均 30 的 2 倍"); assert.equal(r22([40, 40, 30, 30, 20, 0]), "triggered", "合計 160 超過 150");
});
T("T42 R43 看「有任何款項用新臺幣收付」，累積期滿轉新臺幣即期年金除外；R40 照舊看台外幣互換", () => {
  const usd = P.applyPatch(P.blankDraft("VA"), { currencies: ["USD"] }), r43 = (rules) => rule(P.applyPatch(usd, { rules }), {}, "R43");
  assert.deepEqual(r43({}).need, ["外幣保單有任何款項用新臺幣收付"]); assert.equal(r43({ twd_payment_any: true }).result, "triggered"); assert.equal(r43({ twd_payment_any: false }).result, "not_triggered");
  assert.equal(r43({ twd_payment_any: true, va_twd_annuity_exception: true }).result, "not_triggered"); assert.equal(r43({ twd_fx_exchange: true }).result, "no_data", "台外幣互換只給 R40");
  assert.equal(rule(P.applyPatch(usd, { rules: { twd_fx_exchange: true } }), {}, "R40").result, "triggered");
});
T("T43 R45 看非投資等級債基金的金額占比，舊的兩個鍵停用；R54 沒有類全委卻連結這兩類基金", () => {
  const d = P.blankDraft("VUL"), at = (rules, id) => rule(P.applyPatch(d, { rules }), {}, id);
  assert.equal(at({ has_managed_account: true, managed_hy60_fund_pct: 12 }, "R45").result, "triggered"); assert.equal(at({ has_managed_account: true, managed_hy60_fund_pct: 8 }, "R45").result, "not_triggered");
  const old = at({ has_managed_account: true, managed_high_yield_pct: 30 }, "R45"); assert.equal(old.result, "no_data", "舊鍵不再判斷"); assert.ok(old.need.every((n) => !PR.DEPRECATED.map((k) => PR.INPUTS[k]).includes(n)), "畫面不再問舊鍵");
  assert.equal(at({ has_managed_account: false }, "R45"), undefined); assert.equal(at({ has_managed_account: false, links_hy_em_funds: true }, "R54").result, "triggered");
  assert.equal(at({ has_managed_account: false }, "R54").result, "no_data"); assert.equal(at({ has_managed_account: true, links_hy_em_funds: true }, "R54"), undefined);
});
T("T44 R47「第一張外幣保單」看本公司全部人身保險商品，不只投資型", () => {
  const usd = P.applyPatch(P.blankDraft("VA"), { currencies: ["USD"] }), r47 = (own_all, approval) => PR.check(P.applyPatch(usd, approval ? { rules: { approval_method: approval } } : {}), {}, { own: [], own_all }).results.find((r) => r.id === "R47");
  assert.equal(r47([{ line: "par", currencies: ["TWD"] }]).result, "triggered", "只有台幣商品：第一張外幣要核准"); assert.equal(r47([{ line: "par", currencies: ["TWD"] }], "核准").result, "not_triggered");
  assert.equal(r47([{ line: "par", currencies: ["USD"] }]).result, "not_triggered", "分紅保單已經有美元：不是第一張"); assert.ok(r47([]).message.includes("第二點第（四）目"));
  assert.ok(M.own_all.length > 0 && M.own_all.some((p) => p.line !== "inv"), "市場帶本公司各險種的商品");
});
T("T48 R53：第 1 年扣掉保費費用、維護費、帳管後沒有剩下就觸發；用最低保費算", () => {
  const base = P.applyPatch(P.blankDraft("VA"), { premium_load_pct: 5, acct_fee_by_year: ten(), surrender_by_year: ten(), maint_fee: 200, min_premium: 3000 }), r53 = (d, sc = { premium: 1500000, currency: "TWD" }) => rule(d, sc, "R53");
  let r = r53(base); assert.equal(r.result, "not_triggered", "150 + 2,400 < 3,000"); assert.deepEqual(r.detail, { first_year_deduction_pct: 85 });
  r = r53(P.applyPatch(base, { maint_fee: 250 })); assert.equal(r.result, "triggered", "150 + 3,000 ≥ 3,000"); assert.equal(r.detail.first_year_deduction_pct, 105);
  r = r53(P.applyPatch(base, { acct_fee_by_year: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0] })); assert.equal(r.detail.first_year_deduction_pct, +((150 + 2850 * 0.12 + 2400) / 3000 * 100).toFixed(2), "帳管每月 1% 用扣完保費費用的金額估");
  assert.equal(r53(P.applyPatch(base, { rules: { target_load_by_year: [100, 10, 10, 10, 10] } })).result, "triggered", "目標保費型用第 1 年的目標保費費用率");
  assert.deepEqual(Object.keys(r.detail), ["first_year_deduction_pct"], "不放逐年帳戶價值");
});
T("T49 R53：沒填最低保費用試算保費；缺費用說缺什麼；自訂檢查只當提醒", () => {
  const d = P.applyPatch(P.blankDraft("VA"), { premium_load_pct: 5, acct_fee_by_year: ten(), surrender_by_year: ten(), maint_fee: 200 });
  assert.equal(rule(d, { premium: 1500000, currency: "TWD" }, "R53").result, "not_triggered"); assert.equal(rule(d, { premium: 2000, currency: "TWD" }, "R53").result, "triggered", "試算保費 2,000：100 + 2,400 ≥ 2,000");
  assert.deepEqual(rule(P.applyPatch(P.blankDraft("VA"), { premium_load_pct: 5 }), { premium: 3000, currency: "TWD" }, "R53").need, ["帳戶管理費", "保單維護費"]);
  assert.deepEqual(rule(P.blankDraft("VUL"), {}, "R53").need, ["最低保費"]);
  const x = rule(d, { premium: 2000, currency: "TWD" }, "R53"); assert.equal(x.mode, "remind"); assert.equal(x.verified, false); assert.equal(x.source_level, "自訂");
});
T("T45 R7：解約金一個月以 30 日計；評價日超過 5 個營業日觸發（解約與部分提領共用）", () => {
  const r7 = (rules) => rule(P.applyPatch(P.blankDraft("VA"), { rules }), {}, "R7");
  assert.equal(r7({ valuation_days: 5, surrender_pay_days: 31 }).result, "triggered", "31 日超過一個月"); assert.equal(r7({ valuation_days: 5, surrender_pay_days: 30 }).result, "not_triggered");
  assert.equal(r7({ valuation_days: 6 }).result, "triggered"); assert.ok(/部分提領/.test(r7({}).message) && /解約、提領/.test(PR.INPUTS.valuation_days));
});
T("T53 R13：撤銷期少於 10 日觸發；超過 10 日不觸發、只提醒", () => {
  const r13 = (d) => rule(P.applyPatch(P.blankDraft("VA"), { rules: { cooling_off_days: d } }), {}, "R13");
  assert.equal(r13(7).result, "triggered"); assert.equal(r13(10).result, "not_triggered"); const l = r13(14); assert.equal(l.result, "not_triggered"); assert.deepEqual(l.detail, { longer_than_10: true });
});
T("T54 R26：每年給的、多筆一次給的都要第 5 週年日起；只有一筆一次給的不限", () => {
  const r26 = (bonus) => rule(P.applyPatch(P.blankDraft("VA"), { bonus, rules: { bonus_source: "保費費用" } }), {}, "R26").result;
  assert.equal(r26([{ type: "fixed", from: 1, to: 1, rate: 1 }]), "not_triggered"); assert.equal(r26([{ type: "fixed", from: 1, to: 1, rate: 1 }, { type: "fixed", from: 3, to: 3, rate: 1 }]), "triggered", "多筆一次給的");
  assert.equal(r26([{ type: "fixed", from: 5, to: 5, rate: 1 }, { type: "fixed", from: 8, to: 8, rate: 1 }]), "not_triggered"); assert.equal(r26([{ type: "annual", from: 4, to: 10, rate: .5 }]), "triggered");
  assert.ok(/明顯處/.test(PR.RULES.find((r) => r.id === "R26").message));
});
T("T55 R30：只有保費費用率是負的才觸發；其他費用的負值說資料可能有誤", () => {
  const d = P.applyPatch(P.blankDraft("VA"), { premium_load_pct: 3, acct_fee_by_year: ten(.1), surrender_by_year: ten(), maint_fee: 0 }), r30 = (p) => rule(P.applyPatch(d, p), {}, "R30");
  assert.equal(r30({}).result, "not_triggered"); assert.equal(r30({ premium_load_pct: -1 }).result, "triggered");
  const a = r30({ acct_fee_by_year: ten(-.1) }); assert.equal(a.result, "no_data"); assert.ok(/可能有誤/.test(a.need[0]));
  assert.equal(r30({ rules: { target_load_by_year: [50, -5, 10, 10, 10] } }).result, "triggered", "目標保費費用率也是附加費用率");
});
T("T56 R35：4 個情境要互不相同、最高 6%、至少一個負的", () => {
  const r35 = (l) => rule(P.applyPatch(P.blankDraft("VA"), { rules: { illustration_rates: l } }), {}, "R35").result;
  assert.equal(r35([6, 2, 0, -6]), "not_triggered"); assert.equal(r35([6, 2, 2, -6]), "triggered", "有重複"); assert.equal(r35([7, 2, 0, -6]), "triggered"); assert.equal(r35([6, 4, 2, 0]), "triggered");
});
T("T57 R38：類全委而且有撥回機制才檢查", () => {
  const at = (rules) => rule(P.applyPatch(P.blankDraft("VA"), { rules }), {}, "R38");
  assert.equal(at({ has_managed_account: true, has_asset_payout: false }), undefined); assert.equal(at({ has_managed_account: true, has_asset_payout: true, payout_disclosure: false }).result, "triggered");
  assert.ok(at({ has_managed_account: true }).need.includes(PR.INPUTS.has_asset_payout));
});
T("T58 R39：問整段警語，比「並非屬保本」；舊的是／否停用", () => {
  const g = P.applyPatch(P.blankDraft("VA"), { gmdb_va: true }), r39 = (rules) => rule(P.applyPatch(g, { rules }), {}, "R39");
  assert.equal(r39({ gmdb_warning_text: "本保證給付並非屬保本，投資盈虧由要保人自負" }).result, "not_triggered"); assert.equal(r39({ gmdb_warning_text: "本保證並非 屬 保本" }).result, "not_triggered", "空白不算");
  assert.equal(r39({ gmdb_warning_text: "本保證給付並非保本" }).result, "triggered", "少了「屬」"); assert.deepEqual(r39({ gmdb_warning: true }).need, [PR.INPUTS.gmdb_warning_text]); assert.ok(PR.DEPRECATED.includes("gmdb_warning"));
});
T("T59 小修規則：R9 開始日前 60 日通知、R12 還款期限 2 日與條號、R2／R4／R15／R21／R24 的訊息與連結", () => {
  const R = (id) => PR.RULES.find((r) => r.id === id), va = P.applyPatch(P.blankDraft("VA"), { annuity_start_year: 6, annuity_default_age: 70, annuity_change_days: 60 });
  assert.deepEqual(rule(va, {}, "R9").need, [PR.INPUTS.annuity_notice_days]); assert.equal(rule(P.applyPatch(va, { rules: { annuity_notice_days: 30 } }), {}, "R9").result, "triggered"); assert.equal(rule(P.applyPatch(va, { rules: { annuity_notice_days: 60 } }), {}, "R9").result, "not_triggered");
  const loan = P.applyPatch(P.blankDraft("VA"), { loan_notice_pct: 80 }); assert.equal(rule(P.applyPatch(loan, { rules: { loan_repay_days: 1 } }), {}, "R12").result, "triggered"); assert.equal(rule(P.applyPatch(loan, { rules: { loan_repay_days: 5 } }), {}, "R12").result, "not_triggered");
  assert.ok(/第三十三條/.test(R("R12").article) && /第二十六條/.test(R("R12").article)); assert.equal(R("R15").article, "人身保險商品審查應注意事項一五一之一");
  assert.ok(/不是本規範的要件/.test(R("R2").message)); assert.ok(/變更基本保額/.test(R("R4").message) && R("R4").url === R("R1").url); assert.ok(/生命表/.test(R("R21").message)); assert.ok(/保障費用/.test(R("R24").message));
  assert.ok(R("R23").applies_to.join() === "VUL,VL", "R23 維持變額萬能、變額壽險（變更文件第 12 節第 7 點的工程預設）");
});
T("T22 只賣財管客戶：不檢查最低比率，改提醒", () => { const d = P.applyPatch(vul, { rules: { wm_only: true } }); assert.equal(rule(d, ratioSc, "R1"), undefined); assert.equal(rule(d, ratioSc, "R2").result, "triggered"); });
T("空白草稿：沒填幣別時照保費的幣別算，只說缺哪些費用；填好就算得出來", () => {
  for (const currency of ["TWD", "USD"]) {
    const sc = { premium: 1500000, currency }, d = P.blankDraft("VA"), e = P.evaluate(M, d, sc); assert.deepEqual([...e.cost.missing].sort(), ["acct_fee_by_year", "maint_fee", "premium_load_tiers", "surrender_by_year"]); assert.equal(e.side.currency, currency);
    const f = P.applyPatch(d, { premium_load_pct: 3, acct_fee_by_year: ten(), surrender_by_year: ten(), maint_fee: 0 }), r = P.evaluate(M, f, sc); assert.equal(r.cost.computable, true); assert.ok(r.cost.riy[10] > 0); assert.ok(r.fields.find((x) => x.key === "maint_fee").peers.n_known > 0); assert.equal(f.cells.currencies.state, "unstated");
  }
});
T("T23 規則不下結論", () => { for (const type of ["VA", "VUL", "VL"]) assert.ok(!/符合|合規|違法|違規/.test(JSON.stringify(PR.check(P.blankDraft(type), SC, {})))); assert.ok(!/符合|合規|違法|違規/.test(JSON.stringify(PR.RULES))); });
T("T24 條文沒核對的只當提醒", () => { for (const r of PR.check(vul, ratioSc, {}).results) assert.equal(r.mode, r.verified ? "auto" : "remind"); assert.equal(rule(vul, ratioSc, "R1").mode, "remind"); });
T("研究報告的 52 條都在（加上 2026-12-15 的 R53、R54），每條只出現一次，都有條號和連結（R53 是自訂檢查，沒有條文連結）", () => { const all = [...PR.RULES, ...PR.REMINDERS].filter((x) => /^R\d/.test(x.id)); assert.deepEqual(all.map((x) => +x.id.slice(1)).sort((a, b) => a - b), Array.from({ length: 52 }, (_, i) => i + 1).concat([53, 54])); for (const x of all) assert.ok(x.article && (/^https:/.test(x.url) || (x.source_level === "自訂" && x.url === null)), x.id); });
T("目標保費各年費用率剛好在上限不觸發，超過一點就觸發", () => { const at = (l) => rule(P.applyPatch(vul, { rules: { target_load_by_year: l } }), {}, "R22").result; assert.equal(at([60, 35, 25, 15, 15]), "not_triggered"); assert.equal(at([61, 35, 24, 15, 15]), "triggered"); assert.equal(at([60, 35, 25, 15, 16]), "triggered"); assert.equal(at([40, 30, 20, 10]), "triggered"); });
T("新增的規則：填了就判斷，沒填說缺什麼", () => {
  const va = P.blankDraft("VA"), hit = (d, id) => rule(d, {}, id).result, put = (d, rules) => P.applyPatch(d, { rules });
  for (const [d, id, bad, good] of [[va, "R7", { valuation_days: 6 }, { valuation_days: 5, surrender_pay_days: 30 }], [va, "R13", { cooling_off_days: 7 }, { cooling_off_days: 10 }], [va, "R14", { distribution_pay_days: 16 }, { distribution_pay_days: 15 }], [vul, "R4", { ratio_checked_on_payment: false }, { ratio_checked_on_payment: true }], [vul, "R24", { has_coi_table: false }, { has_coi_table: true }],
    [va, "R25", { parking_fee: true }, { parking_fee: false, managed_fee_from_allocation: true }], [vul, "R27", { db_at_least_sum: false }, { db_at_least_sum: true }], [vul, "R28", { no_lapse_guarantee: true }, { no_lapse_guarantee: false }], [va, "R32", { rider_fee: true }, { rider_fee: false }], [va, "R37", { fee_increase_notice_months: 2 }, { fee_table_complete: true, fee_increase_notice_months: 3 }],
    [va, "R38", { payout_disclosure: false }, { has_managed_account: true, has_asset_payout: true, payout_disclosure: true }], [va, "R44", { invests_tlac: true }, { invests_tlac: false }], [va, "R45", { managed_hy60_fund_pct: 11 }, { has_managed_account: true, managed_hy60_fund_pct: 10 }]]) { assert.equal(hit(put(d, bad), id), "triggered", id); assert.equal(hit(put(d, good), id), "not_triggered", id); if (id !== "R27") assert.equal(hit(d, id), "no_data", id); }
  const g = P.applyPatch(va, { gmdb_va: "已繳保費 100%", annuity_default_age: 71, rules: { gmdb_warning_text: "本保證給付並非保本" } }); for (const id of ["R9", "R29", "R39", "R46"]) assert.equal(hit(g, id), "triggered", id); assert.throws(() => put(va, { typo: 1 }), (e) => e.code === "bad_patch");
});
T("缺資料的規則說缺什麼，不當成未觸發", () => { const r = rule(vul, {}, "R1"); assert.equal(r.result, "no_data"); assert.ok(r.need.length); });
T("規則拿現有商品跑一遍：沒有哪一條對大部分商品都觸發", () => { const hit = {}, seen = {}; for (const r of M.records) for (const x of PR.check(P.draftFrom(M, r.id), SC, { own: M.series.filter((s) => s.is_own) }).results) { if (x.result !== "no_data") seen[x.id] = (seen[x.id] || 0) + 1; if (x.result === "triggered") hit[x.id] = (hit[x.id] || 0) + 1; } for (const [id, k] of Object.entries(hit)) if (id !== "R46") assert.ok(k / M.records.length < .1, `${id} 觸發 ${k}/${seen[id]}`); });

// ---------- 整合 ----------
const base = P.draftFrom(M, M.records.find((r) => r.company === "cardif" && r.product_type === "VA" && P.recordCost(r, { ...SC, fx: M.fx }).computable && P.val(r.cells.front_load_max)).id);
T("從現有商品開始的草稿：不跟自己的系列比，原本的資料不會被改到", () => {
  const r0 = JSON.stringify(M.byId.get(base.base_id).cells), d = P.applyPatch(base, { premium_load_pct: 0, gmdb_va: false }), r = P.evaluate(M, d, SC); assert.equal(JSON.stringify(M.byId.get(base.base_id).cells), r0); assert.notEqual(d, base);
  assert.equal(r.market.all, P.scopeOf(M, "VA").filter((s) => !s.record_ids.includes(base.base_id)).length);
});
T("改一個規格看影響：費用、位置、法規都有前後", () => {
  const x = P.impact(M, base, P.applyPatch(base, { premium_load_pct: 6, rules: { excess_load_pct: -1 } }), SC);
  assert.ok(x.cost.riy[10].change !== 0); assert.deepEqual(x.rules.new.map((r) => r.id), ["R30"]); assert.ok(x.fields.some((f) => f.key === "front_load_max" && f.to === 6)); assert.ok(!x.fields.some((f) => f.key === "loan_ratio"));
  const none = P.impact(M, base, P.applyPatch(base, {}), SC); assert.equal(none.fields.length + none.rules.new.length + none.rules.cleared.length + none.similar.added.length, 0);
});
T("改成沒填：不試算，不當 0", () => { const x = P.impact(M, base, P.applyPatch(base, { maint_fee: null }), SC); assert.equal(x.cost.computable, false); assert.deepEqual(x.cost.after, ["maint_fee"]); });
T("不認識的欄位要報錯", () => assert.throws(() => P.applyPatch(base, { riy10: 1 }), (e) => e.code === "bad_patch"));
T("T25 結果裡沒有示意或假設的資料", () => { const kinds = new Set(M.records.flatMap((r) => Object.values(r.cells)).map((c) => c.source && c.source.kind).filter(Boolean)); assert.ok(kinds.size); for (const k of kinds) assert.ok(["clause", "prospectus", "registry", "cost", "web"].includes(k), k); assert.ok(!/"(mock|assumption)"/.test(JSON.stringify(P.evaluate(M, base, SC)))); });
T("AI 的文字：數字要對得上、不能下結論；不過就用模板句", () => {
  const r = P.evaluate(M, base, SC), p = P.explainPayload(r), ok = (t) => P.verifyNarrative(t, p).ok;
  assert.ok(ok(P.templateText(r)), JSON.stringify(P.verifyNarrative(P.templateText(r), p)));
  for (const bad of ["比 987 個系列便宜", "建議費率調降", "建議對齊國泰人壽", "符合主管機關規定", "這是全市場第一", "條款未載明就是不收", "目前市場的費用偏低"]) assert.ok(!ok(bad), bad);
});
T("費用表跟比較表的欄位一致（目標保費型的兩邊記法不同，不比）", () => {
  const bad = []; for (const r of M.records) { const f = FIELDS[r.id], x = FEES[r.id]; if (!x) continue; 
    if (x.load && !x.load.target && f.front_fee && typeof f.front_fee.value === "number") { const m = Math.max(...Object.values(x.load.tiers).flatMap((t) => t.map((k) => k[1]))); if (Math.abs(m - f.front_fee.value) > 1e-9) bad.push(`${r.id} 保費費用 ${m}／${f.front_fee.value}`); }
    if (x.acct && f.account_fee && f.account_fee.rates) { const m = Math.max(...Object.values(x.acct.tiers).flatMap((t) => t.map((k) => k[1].reduce((a, b) => a + b, 0)))), n2 = f.account_fee.rates.reduce((a, b) => a + b, 0); if (Math.abs(m - n2) > 1e-6) bad.push(`${r.id} 帳管費 ${m}／${n2}`); } }
  assert.deepEqual(bad, []);
});

// ---------- 網頁入口（window.API） ----------
const ctx = { window: {}, console, setTimeout, clearTimeout, localStorage: { getItem: () => null, setItem() {} }, CustomEvent: function () {}, fetch: async (u) => ({ ok: true, json: async () => read(u) }) }; ctx.window.dispatchEvent = () => {}; vm.createContext(ctx);
for (const f of ["mock/mock-db.js", "js/api.js", "js/decimal-rules.js", "real-data.js", "js/data-fixes.js", "js/compare-core.js", "js/position-cost.js", "js/position-rules.js", "js/position-core.js", "js/position-drafts.js"]) vm.runInContext(readFileSync(new URL("../" + f, import.meta.url), "utf8"), ctx);
ctx.window.DATA_FIXES.apply(ctx.window.REAL_DATA); const API = ctx.window.API, plain = (x) => JSON.parse(JSON.stringify(x));
const mk = plain((await API.positionMarket()).data), d0 = plain((await API.positionDraft({ id: base.base_id })).data), ev = plain((await API.positionEvaluate(d0, SC)).data), im = plain((await API.positionImpact(d0, { premium_load_pct: 0 }, SC)).data), bad = await API.positionDraft({ id: "P999" }).then(() => null, (e) => e.code);
T("網頁的 API 跟核心算出同一份數字；草稿轉成 JSON 再傳回來也一樣", () => {
  assert.equal(mk.series.length, M.series.length); assert.ok(!mk.series[0].records); assert.deepEqual(ev, plain(P.evaluate(M, base, SC))); assert.equal(bad, "not_found");
  assert.ok(im.cost.riy[10].to < im.cost.riy[10].from); assert.deepEqual(im.after, plain(P.evaluate(M, P.applyPatch(base, { premium_load_pct: 0 }), SC))); assert.deepEqual(plain(im.after_draft), plain(P.applyPatch(base, { premium_load_pct: 0 })));
});

// ---------- 畫面（js/position.js）：假的 DOM，只認 data-* 和 id ----------
{
  const stub = () => new Proxy({ dataset: {} }, { get: (o, k) => (k in o ? o[k] : k === "querySelector" ? stub : k === "querySelectorAll" ? () => [] : k === "classList" ? { toggle() {}, add() {} } : k === "hidden" ? true : k === Symbol.toPrimitive ? () => "" : () => {}), set: (o, k, v) => ((o[k] = v), true) });
  const box = { isConnected: true, contains: () => false, set innerHTML(h) { this.h = h; this.els = null; }, get innerHTML() { return this.h; },
    all() { if (this.els) return this.els; return (this.els = [...this.h.matchAll(/<(button|input|select|td|a)\b([^>]*)>/g)].map(([, tag, at]) => { const e = { tag, dataset: {}, getAttribute: (k) => (at.match(new RegExp(`${k}="([^"]*)"`)) || [])[1] ?? null, scrollIntoView() {}, focus() { box.focused = this.dataset.k; }, select() {}, checked: / checked/.test(at), value: (at.match(/ value="([^"]*)"/) || [])[1] || "" }; e.id = e.getAttribute("id"); for (const m of at.matchAll(/data-([a-z]+)(?:="([^"]*)")?/g)) e.dataset[m[1]] = m[2] ?? ""; return e; })); },
    querySelectorAll(q) { const m = q.match(/^\[data-([a-z]+)(?:="([^"]*)")?\]$/); return m ? this.all().filter((e) => m[1] in e.dataset && (m[2] === undefined || e.dataset[m[1]] === m[2])) : []; },
    querySelector(q) { if (q === "#ptBase") return stub(); if (q[0] === "#") return this.all().find((e) => e.id === q.slice(1)) || null; return this.querySelectorAll(q)[0] || (q === ".cx" ? stub() : null); } };
  const w = ctx.window, sheets = []; Object.assign(ctx, { document: { keys: [], addEventListener(type, f) { if (type === "keydown") this.keys.push(f); }, querySelector: () => null, getElementById: () => null, activeElement: null }, CSS: { escape: (x) => x }, Blob: globalThis.Blob });
  w.I18N = { t: (x, v) => Object.entries(v || {}).reduce((a, [k, y]) => a.split(`{${k}}`).join(y), x) }; w.UI = { info: (x) => `<i title="${x}"></i>`, loadingHTML: () => "", errorHTML: (e) => "錯誤 " + (e.message || e) }; w.SEARCH = { rank: (l) => l, mark: (x) => x, load() {} };
  w.R = { esc: (x) => String(x ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])), cellText: (x) => x, openSheet: (o) => sheets.push(o), tip: { hide() {} } };
  vm.runInContext(readFileSync(new URL("../js/position.js", import.meta.url), "utf8"), ctx);
  const wait = async () => { for (let h = box.h, i = 0; i < 200 && (box.h === h || !box.h); i++) await new Promise((r) => setTimeout(r, 20)); },   // 等畫面重畫
    row = (k) => box.h.split("<tr").find((x) => x.includes(`data-mk="${k}"`)) || "", plainText = (h) => h.replace(/<i title[^>]*><\/i>/g, "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, "").replace(/\s+/g, " "), put = async (k, v) => { const e = box.querySelector(`[data-k="${k}"]`); e.value = v; e.onchange(); await wait(); };
  await w.R.positionView(box, [base.base_id], () => {}); const first = box.h, firstLoad = row("front_load_max"), me = P.evaluate(M, base, SC), pos = me.fields.find((f) => f.key === "front_load_max").peers.position;
  box.querySelector("[data-sim]").checked = true; box.querySelector("[data-sim]").onchange(); const withSim = box.h; box.querySelector("[data-sim]").checked = false; box.querySelector("[data-sim]").onchange();
  T("畫面：「相似 n%」的說明，扣分加起來等於 100% 減相似度，跟畫面的 n% 一樣", () => {
    const tags = [...withSim.matchAll(/pt-sim" tabindex="0" data-info="([^"]*)">相似 (\d+)%/g)]; assert.equal(tags.length, me.similar.list.length);
    tags.forEach(([, note, n], i) => { const cut = [...note.matchAll(/\t−([\d.]+)%/g)].reduce((a, x) => a + +x[1], 0), [, a, b] = note.match(/100% − ([\d.]+)% ＝ ([\d.]+)%/); near(cut, +a, .051); near(+b, 100 - a, 1e-9); near(+n, +b, .51); near(+a, me.similar.list[i].distance * 100, .051); assert.ok(!/undefined|NaN|null/.test(note), note); });
  });
  for (const k of ["premium_load_pct", "maint_fee"]) if (box.querySelector(`[data-k="${k}"]`)) await put(k, "");
  if (box.querySelector('[data-k="gmdb_va"]')) await put("gmdb_va", ""); const cleared = box.h;
  T("畫面：相似商品預設不顯示，打開才有", () => { assert.ok(!first.includes("data-cell=")); assert.ok(!first.includes('id="ptCmp"')); assert.ok(withSim.includes("data-cell=")); assert.ok(withSim.includes('id="ptCmp"')); });
  T("畫面：市場位置從草稿看出去，高於幾個就寫高於幾個", () => { const x = plainText(firstLoad); for (const [k, v] of [["高於", pos.below], ["相同", pos.equal], ["低於", pos.above]]) assert.equal(x.includes(`${k} ${v}`), v > 0, `${k} ${v}：${x}`); });
  T("畫面：沒填的格子是空的，不寫字；缺費用時可以點去填", () => { assert.ok(!plainText(cleared).includes("沒填")); assert.ok(/尚缺 \d 欄/.test(cleared) && !/不能直接填/.test(cleared)); assert.ok(!plainText(cleared).includes("undefined")); });
  T("畫面：數字欄的市場位置都是長條，險類市場全距藏在長條右邊，不用氣泡", () => { const tds = [first, cleared].flatMap((h) => [...h.matchAll(/data-mk="[^"]*"[^>]*>(.*?)<\/td>/g)].map((m) => m[1])), rgs = tds.flatMap((h) => [...h.matchAll(/<div class="pt-seg">.*?<\/div><span class="pt-rg">(.*?)<\/span><\/div>/g)].map((m) => plainText(m[1]).trim())); assert.ok(rgs.length > 5, "沒有全距"); for (const x of rgs) assert.match(x, /^變額(年金|萬能|壽險)險類市場全距 [^–]+( – [^–]+)?$/, x); for (const h of tds) { assert.ok(!h.includes("pt-seg\" data-info"), "還有氣泡"); assert.ok(!plainText(h.replace(/<span class="pt-rg">.*?<\/span><\/div>/g, "")).includes("全距"), plainText(h)); } });
  const go = box.querySelector("[data-go]"); go.onclick(); const at = box.focused; T("畫面：按「尚缺 n 欄」跳到缺的那一格", () => assert.ok(["premium_load_pct", "tier|0", "maint_fee", "acct|0", "surr|0"].includes(at), String(at)));

  // ---------- T34–T38 商品開發 AI 助手的掛勾（F97、F98、F108） ----------
  const before = plain(w.R.positionState().patch), nSnap = w.R.positionAI().snaps.length;
  await w.R.positionEdit({ premium_load_pct: 1 }, { by: "ai", proposal: "X1", reasons: { premium_load_pct: "使用者指定 1%" } });
  const aiRow = row("front_load_max"), mark = plain(w.R.positionAI().marks.front_load_max || {});
  await put("premium_load_pct", "2"); const userRow = row("front_load_max"), markAfter = w.R.positionAI().marks.front_load_max;
  T("T34 AI 改的格子有標記，圓框 i 寫原值、理由、時間；使用者自己再改就拿掉", () => {
    assert.ok(/pt-d pt-ai/.test(aiRow), "要有 pt-ai"); assert.ok(aiRow.includes("原本：") && aiRow.includes("使用者指定 1%") && aiRow.includes("AI 助手改的"), aiRow.slice(0, 400));
    assert.equal(mark.proposal, "X1"); assert.ok(!/pt-ai/.test(userRow)); assert.equal(markAfter, undefined);
  });
  T("T35 每次改都推快照：AI 改一次、使用者改一次", () => assert.equal(w.R.positionAI().snaps.length, nSnap + 2));
  await box.querySelector("[data-undo]").onclick(); const afterUndo = plain(w.R.positionState().patch), markBack = !!w.R.positionAI().marks.front_load_max;
  await box.querySelector("[data-undo]").onclick(); const afterUndo2 = plain(w.R.positionState().patch);
  T("T35 上一步一次退一步，AI 標記跟著回來；再退回到 AI 改之前", () => {
    assert.equal(afterUndo.premium_load_pct, 1); assert.ok(markBack, "退回 AI 改的那一步要有標記"); assert.deepEqual(afterUndo2, before); assert.ok(!w.R.positionAI().marks.front_load_max);
  });
  await w.R.positionEdit({ premium_load_pct: 1.5 }, { by: "ai" }); const vers = box.querySelectorAll("[data-snap]").length; await box.querySelector("[data-undo]").onclick();
  T("T35 （版本清單停用，F130）上一步回到 AI 改之前；按鈕列沒有「版本」", () => { assert.equal(vers, 0); assert.ok(!/版本（/.test(box.h)); assert.deepEqual(plain(w.R.positionState().patch), before); assert.ok(box.querySelector("[data-undo]")); });
  const { hashOf } = await import("../api/_agent/position.js"), stNow = plain(w.R.positionState());
  T("T36 R.positionState 給伺服器要的格式，瀏覽器與伺服器的草稿指紋一樣", () => {
    assert.deepEqual(Object.keys(stNow).sort(), ["base_id", "patch", "scenario", "type"]); assert.deepEqual(Object.keys(stNow.scenario).sort(), ["age", "currency", "hold", "premium", "r", "sum_insured"]);
    assert.equal(w.R.positionHash(), hashOf(stNow)); assert.match(w.R.positionHash(), /^[0-9a-f]{12}$/);
  });
  // F124 試算條件：使用者自己填投資報酬率、持有年數；「每年持有成本」（原「每年費用率」）那列的 ⓘ 拿掉
  const toasts = []; w.R.toast = (m) => toasts.push(m);
  await put("r", "3"); await put("hold", "5"); const sc5 = plain(w.R.positionState()).scenario, h5 = box.h;
  const bad = box.querySelector('[data-k="hold"]'); bad.value = "11"; bad.onchange(); const after11 = plain(w.R.positionState()).scenario.hold;
  T("T60 畫面上方填投資報酬率、持有年數：存進試算條件、列名跟著變、沒有「標準化試算」的 ⓘ；填錯（持有 11 年）不改、跳提示；瀏覽器與伺服器的指紋一樣", () => {
    assert.equal(sc5.r, 0.03); assert.equal(sc5.hold, 5); assert.ok(plainText(h5).replace(/\s+（/g, "（").includes("每年持有成本（持有 5 年後解約）") && !h5.includes("每年費用率")); assert.ok(!h5.includes("標準化試算"));
    assert.ok(/data-k="r" value="3"/.test(h5) && /data-k="hold" value="5"/.test(h5)); assert.equal(after11, 5); assert.equal(toasts.length, 1);
    assert.equal(w.R.positionHash(), hashOf(plain(w.R.positionState())));
  });
  // F138–F140（2026-12-18 業師回饋）：每年持有成本總結列、費用明細、解約費用率逐年、法規參考
  const rs5 = plain(w.R.positionRules()), rowAt = (h, k) => h.split("<tr").find((x) => x.includes(`data-mk="${k}"`)) || "";
  T("畫面（F138–F140）：每年持有成本是總結列、ⓘ 用畫面上的試算條件；費用明細小標與縮排；解約費用率逐年寫；法規參考 2026-12-19 整個拿掉（F156）：畫面沒有法規列，規則引擎照舊算", () => {
    const r10 = rowAt(h5, "riy10"); assert.ok(/class="cx-r pt-sum/.test(r10), r10.slice(0, 80));
    assert.ok(r10.includes("假設投資報酬率為 3%、躉繳 TWD 1,500,000、持有 5 年後解約") && r10.includes("於第 5 年末解約時，扣除第 5 年之解約費用。"), r10.slice(0, 600));
    const iSub = h5.indexOf('<tr class="pt-sub">'); assert.ok(iSub > h5.indexOf('data-mk="riy10"') && iSub < h5.indexOf('data-mk="front_load_max"') && h5.slice(iSub, iSub + 200).includes("費用明細"));
    for (const k of ["front_load_max", "acct_fee_total", "surrender_y1", "surrender_years", "maint_fee"]) { const x = rowAt(h5, k); if (x) assert.ok(/pt-det/.test(x), k); }
    assert.ok(!/pt-det/.test(rowAt(h5, "bonus")), "其他組不縮排");
    const sr = plainText(rowAt(h5, "surrender_y1")).replace(/\s+（/g, "（"); assert.ok(sr.includes("解約費用率（逐年）") && /（第 1(–\d+)? 年）|（共 \d+ 年）| 無 /.test(sr), sr);
    assert.ok(!h5.includes("法規參考") && !h5.includes("pt-rule") && !h5.includes('data-open="rules"') && !box.querySelector("[data-rule]"), "畫面沒有法規列");
    assert.ok(rs5.results.length > 0, "規則引擎照舊算（給 agent）");
  });
  await put("r", "0"); await put("hold", "10");
  const store = {}; ctx.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); } };
  const libNow = () => JSON.parse(store["radar-position-drafts-v1"] || "null") || { drafts: [] };
  // ---------- F125–F130 規格定位草案比較表 ----------
  const bar = (h) => plainText((h.match(/<div class="cx-pick-r cx-bar-l">([\s\S]*?)<\/div><\/div>/) || [, ""])[1]).trim();
  await w.R.positionEdit({ maint_fee: 80 }); const saved0 = plain(w.R.positionState()), bar0 = bar(box.h);
  toasts.length = 0; box.querySelector("[data-dsave]").onclick(); const list1 = libNow().drafts, t1 = toasts.slice();
  await put("maint_fee", "120"); const id1 = list1[0] && list1[0].id;
  box.querySelector("[data-dsave]").onclick(); box.querySelector("[data-dsave]").onclick(); const t2 = toasts.slice(1), lib2 = libNow();
  T("T37 儲存當前草稿（F125）：存起點、修改與試算條件，名稱草案A；再改再存是草案B；沒改又按提示「未檢測到更動」、不新增", () => {
    assert.equal(list1.length, 1); assert.equal(list1[0].name, "草案A"); assert.equal(list1[0].letter, "A"); assert.deepEqual({ type: list1[0].type, base_id: list1[0].base_id, patch: list1[0].patch, scenario: list1[0].scenario }, saved0);
    assert.deepEqual(t1, ["已儲存：草案A"]); assert.deepEqual(t2, ["已儲存：草案B", "未檢測到更動"]); assert.deepEqual(lib2.drafts.map((d) => d.letter), ["A", "B"]); assert.equal(lib2.next_letter[saved0.base_id], 2);
  });
  T("T62 按鈕列（F130）：回到原版｜↶｜↷｜儲存當前草稿｜管理草稿（n）（上一步、下一步只留箭頭，字在 aria-label、title）；沒有看影響、版本、草稿存檔", () => {
    assert.equal(bar0, "回到原版 儲存當前草稿 管理草稿（0）"); assert.ok(/data-undo aria-label="上一步" title="上一步"[^>]*><svg/.test(box.h) && /data-redo aria-label="下一步" title="下一步"[^>]*><svg/.test(box.h)); assert.ok(/管理草稿（2）/.test(box.h)); assert.ok(!/看影響|版本（|草稿存檔|放進比較表|>還原</.test(box.h));
    assert.ok(/<button class="btn pt-step" type="button" data-redo aria-label="下一步" title="下一步" disabled>/.test(box.h), "沒有下一步時變灰、不隱藏");
  });
  // 上一步／下一步（F128）
  const p0 = plain(w.R.positionState().patch); await put("maint_fee", "90"); await put("loan_ratio", "50"); const p2 = plain(w.R.positionState().patch);
  await box.querySelector("[data-undo]").onclick(); await box.querySelector("[data-undo]").onclick(); const back2 = plain(w.R.positionState().patch), redoOn = /data-redo aria-label="下一步" title="下一步" >/.test(box.h);
  await box.querySelector("[data-redo]").onclick(); const fwd1 = plain(w.R.positionState().patch); await box.querySelector("[data-redo]").onclick(); const fwd2 = plain(w.R.positionState().patch);
  await box.querySelector("[data-undo]").onclick(); await put("maint_fee", "70"); const cut = w.R.positionAI().redo.length;
  T("T63 上一步／下一步（F128）：退兩步回到原本，再下一步一步一步回來；做了新改動，下一步清空；上限 50 步", () => {
    assert.deepEqual(back2, p0); assert.ok(redoOn, "退了之後下一步可以按"); assert.equal(fwd1.maint_fee, 90); assert.equal(fwd1.loan_ratio, undefined); assert.deepEqual(fwd2, p2); assert.equal(cut, 0);
    const src = readFileSync(new URL("../js/position.js", import.meta.url), "utf8"); assert.match(src, /SNAPS = 50/); assert.match(src, /type: "redo"/);
  });
  // 快捷鍵：Cmd/Ctrl+Z、Cmd/Ctrl+Shift+Z、Ctrl+Y；游標在輸入格裡時不攔截
  const keys = ctx.document.keys, press = async (o) => { let n = 0; const e = Object.assign({ metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, target: { tagName: "BODY" }, preventDefault() { n++; } }, o); for (const f of keys) f(e); await wait(); return n; };
  const k0 = plain(w.R.positionState().patch), u1 = await press({ key: "z", metaKey: true }), k1 = plain(w.R.positionState().patch), r1 = await press({ key: "Z", metaKey: true, shiftKey: true }), k2 = plain(w.R.positionState().patch);
  const inInput = await press({ key: "z", ctrlKey: true, target: { tagName: "INPUT", type: "text" } }), k3 = plain(w.R.positionState().patch), y1 = await press({ key: "y", ctrlKey: true }), k4 = plain(w.R.positionState().patch);
  T("T64 快捷鍵：Cmd+Z 上一步、Cmd+Shift+Z 下一步；游標在輸入格裡時交給輸入格（不攔截）", () => {
    assert.equal(u1, 1); assert.notDeepEqual(k1, k0); assert.equal(r1, 1); assert.deepEqual(k2, k0); assert.equal(inInput, 0); assert.deepEqual(k3, k0); assert.equal(y1, 1); assert.deepEqual(k4, k0, "Ctrl+Y 在最新一步：沒有下一步");
  });
  // 管理草稿視窗（F126）＋匯出入（F129）：用一個小的假 DOM 跑視窗
  const fakeEl = () => { const el = { isConnected: true, h: "", parse() { return [...this.h.matchAll(/<(button|input|span|section)\b([^>]*)>/g)].map(([, tag, at]) => { const e = { tag, dataset: {}, at, value: (at.match(/ value="([^"]*)"/) || [])[1] || "", checked: / checked/.test(at), disabled: / disabled/.test(at), focus() {}, select() {}, click() { el.clicked = true; } };
      for (const m of at.matchAll(/data-([a-z-]+)(?:="([^"]*)")?/g)) e.dataset[m[1].replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = m[2] ?? ""; return e; }); },
    querySelector(q) { if (q === ".pt-mg-b") { const me = this; return { set innerHTML(h) { me.h = h; me.els = me.parse(); } }; } return this.querySelectorAll(q)[0] || null; },
    querySelectorAll(q) { const m = q.match(/^\[data-([a-z-]+)(?:="([^"]*)")?\]$/); if (!m) return []; const k = m[1].replace(/-([a-z])/g, (_, c) => c.toUpperCase()); return (this.els || []).filter((e) => k in e.dataset && (m[2] === undefined || e.dataset[k] === m[2])); } }; return el; };
  const opened = []; w.R.closeLayer = () => {}; w.R.saveFile = (name, blob, text) => opened.push(["file", name, text]); w.CompareCore = ctx.window.CompareCore;
  let mg = null; w.R.openSheet = (o) => { sheets.push(o); if (o.cls === "pt-mg") { mg = fakeEl(); o.mount(mg); } };
  box.querySelector("[data-dmanage]").onclick(); const mgText = plainText(mg.h), mgTitle = sheets.at(-1).title;
  const ck = (i) => mg.querySelectorAll("[data-mg-ck]")[i], idA = ck(0).dataset.mgCk, idB = ck(1).dataset.mgCk;
  mg.querySelector(`[data-mg-ren="${idB}"]`).onclick(); const ren = mg.querySelector("[data-mg-name]"); ren.value = "低費用版"; ren.onkeydown({ key: "Enter", preventDefault() {}, stopPropagation() {} }); const afterRen = libNow().drafts.find((d) => d.id === idB).name;
  mg.querySelector(`[data-mg-del="${idA}"]`).onclick(); const afterDel = libNow().drafts.map((d) => d.letter), delMsg = plainText(mg.h); mg.querySelector("[data-mg-undo]").onclick(); const undone = libNow().drafts.map((d) => d.letter);
  await put("loan_ratio", "40"); box.querySelector("[data-dsave]").onclick(); const third = libNow().drafts.at(-1).letter;
  mg.querySelector(`[data-mg-del="${idA}"]`).onclick(); await put("loan_ratio", "45"); box.querySelector("[data-dsave]").onclick(); const fourth = libNow().drafts.at(-1).letter;
  T("T65 管理草稿視窗（F126）：依原版分組；改名、刪除後可以復原；刪掉的字母不再用（刪 A 之後新存的是 D）", () => {
    assert.equal(mgTitle, "管理草稿"); assert.ok(/草案A/.test(mgText) && /草案B/.test(mgText), mgText); assert.ok(/\d+ 格/.test(mgText)); assert.equal((mg.h.match(/<section class="pt-mg-g">/g) || []).length, 1);
    assert.equal(afterRen, "低費用版"); assert.deepEqual(afterDel, ["B"]); assert.ok(/已刪除草案A/.test(delMsg) && /復原/.test(delMsg)); assert.deepEqual(undone, ["A", "B"]); assert.equal(third, "C"); assert.equal(fourth, "D");
  });
  // 勾選：只能勾同一個原版；建立比較表的網址
  const other = { id: "dz", name: "草案A", letter: "A", at: "2026-12-15T01:00:00.000Z", type: "VA", base_id: null, patch: { maint_fee: 1 }, scenario: {} }, L0 = libNow(); L0.drafts.push(other); store["radar-position-drafts-v1"] = JSON.stringify(L0);
  box.querySelector("[data-dmanage]").onclick(); const firstB = mg.querySelectorAll("[data-mg-ck]").find((e) => e.dataset.mgCk !== "dz"); firstB.checked = true; firstB.onchange();
  const blankBox = mg.querySelector('[data-mg-ck="dz"]'), cmpBtn = mg.querySelector("[data-mg-cmp]"), cmpText = plainText(mg.h);
  T("T66 一次只能勾同一個原版：勾了一組，另一組變灰；建立比較表（n）可以按", () => { assert.ok(blankBox.disabled, "空白草稿那一組要變灰"); assert.ok(!cmpBtn.disabled); assert.ok(/建立比較表（1）/.test(cmpText)); assert.ok(/空白草稿/.test(cmpText)); });
  // 匯出、匯入（F129）
  firstB.checked = false; firstB.onchange(); mg.querySelector("[data-mg-exp]").onclick(); const file = opened.find((x) => x[0] === "file"), payload = JSON.parse(file[2]);
  const before2 = libNow().drafts.length; ctx.FileReader = function () { this.readAsText = (f) => { this.result = f.text; this.onload(); }; }; const fin = mg.querySelector("[data-mg-file]");
  fin.files = [{ text: file[2] }]; fin.onchange(); const after2 = libNow(), msgOk = plainText(mg.h);
  fin.files = [{ text: '{"format":"nope"}' }]; fin.onchange(); const msgBad = plainText(mg.h), after3 = libNow().drafts.length;
  T("T67 匯出（F129）：檔名 規格定位草稿_YYYYMMDD-HHmm.json，全部草案；匯入：新的 id、字母接在後面、提示「已匯入 n 份草稿」；格式不對提示「檔案格式不符」、不改任何東西", () => {
    assert.match(file[1], /^規格定位草稿_\d{8}-\d{4}\.json$/); assert.equal(payload.format, "radar-position-drafts"); assert.equal(payload.version, 1); assert.equal(payload.drafts.length, before2);
    assert.equal(after2.drafts.length, before2 * 2); const ids = new Set(after2.drafts.map((d) => d.id)); assert.equal(ids.size, after2.drafts.length, "id 不重複");
    const g = after2.drafts.filter((d) => d.base_id === saved0.base_id).map((d) => d.letter); assert.equal(new Set(g).size, g.length, "同一組字母不重複"); assert.ok(g.includes("E"), g.join());
    assert.ok(after2.drafts.some((d) => d.name === "低費用版(2)"), "同組同名加 (2)"); assert.ok(/已匯入 \d+ 份草稿/.test(msgOk)); assert.ok(/檔案格式不符/.test(msgBad)); assert.equal(after3, after2.drafts.length);
  });
  // 開啟：載入那份草案、算一步
  const nSnaps = w.R.positionAI().snaps.length, target = libNow().drafts.find((d) => d.name === "低費用版"); box.querySelector("[data-dmanage]").onclick(); await mg.querySelector(`[data-mg-open="${target.id}"]`).onclick(); await wait();
  const reopened = plain(w.R.positionState());
  T("T68 管理視窗的「開啟」：回規格定位載入那份草案，算一步（可以上一步回去）", () => { assert.deepEqual(reopened.patch, target.patch); assert.equal(w.R.positionAI().snaps.length, nSnaps + 1); });
  // 側欄（js/position-agent.js）：只測不用真的 DOM 的部分
  vm.runInContext(readFileSync(new URL("../js/position-agent.js", import.meta.url), "utf8"), ctx);
  const PA = w.R.positionAgent, edits = [], realEdit = w.R.positionEdit; w.R.positionEdit = (p, m) => { edits.push(plain([p, m])); return realEdit(p, m); };
  const prop = { id: "X7", draft_hash: w.R.positionHash(), items: [{ key: "premium_load_pct", patch: { premium_load_pct: 2 }, reason: "甲" }, { key: "maint_fee", patch: { maint_fee: 50 }, reason: "乙" }] }, card = { proposal: prop };
  const ok1 = PA.accept(card, ["premium_load_pct"]); await wait(); const log1 = plain(w.R.positionAI().log.at(-1));
  const card2 = { proposal: Object.assign({}, prop, { id: "X8", draft_hash: "000000000000" }) }, ok2 = PA.accept(card2, ["maint_fee"]);
  const fv = plain(PA.fromVersion({ id: "V2", label: "前收 0%", patch: { premium_load_pct: 0, rules: { wm_only: true } }, changed: [{ key: "front_load_max", label: "保費費用率", from: 3, to: 0 }] }, "abc"));
  const srcAgent = readFileSync(new URL("../js/position-agent.js", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  T("T38 提議卡：只寫勾選的項目、一次寫入、標成 AI 改的；草稿改過就不能確認", () => {
    assert.ok(ok1); assert.equal(edits.length, 1); assert.deepEqual(edits[0][0], { premium_load_pct: 2 }); assert.equal(edits[0][1].by, "ai"); assert.equal(edits[0][1].proposal, "X7"); assert.deepEqual(edits[0][1].reasons, { premium_load_pct: "甲" });
    assert.equal(log1.type, "accept"); assert.deepEqual(log1.rejected, ["maint_fee"]); assert.equal(card.done, "accepted");
    assert.ok(!ok2 && card2.stale && edits.length === 1, "草稿指紋不同不能寫入");
  });
  T("T38 版本表的「套用」變成逐項勾選的提議卡；側欄只有 accept() 寫入草稿（沒有直接改）", () => {
    assert.deepEqual(fv.items.map((x) => x.key), ["premium_load_pct", "rules.wm_only"]); assert.deepEqual(fv.items[1].patch, { rules: { wm_only: true } }); assert.equal(fv.items[0].from_display, "3"); assert.equal(fv.items[0].to_display, "0"); assert.equal(fv.draft_hash, "abc");
    assert.equal((srcAgent.match(/positionEdit\(/g) || []).length, 1); assert.ok(!/direct/.test(srcAgent));
  });
}

// ---------- 商品開發 AI agent（F95–F108）----------
T("T26 premium_load_pct 是百分比數字：5 代表 5%", () => {
  const d = P.applyPatch(P.blankDraft("VA"), { premium_load_pct: 5, acct_fee_by_year: ten(), maint_fee: 0, surrender_by_year: ten(), currencies: ["TWD"] });
  const inp = P.feeInput(d.fees, P.val(d.cells.surrender_by_year), 100, "TWD", d.hold); assert.equal(inp.input.load_pct, 5); near(PC.simulate(inp.input).av[1], 95, 1e-9, "第 1 年帳戶價值");
});
{
  const SV = await import("../api/_agent/position.js"), { setSite } = await import("../api/_agent/data.js"); setSite(DATA); SV.setMarket(null);
  T("T27 伺服器的影子草稿跟瀏覽器路徑算出一樣的費用率與新觸發的規則", () => {
    const state = { type: "VA", base_id: "P402", patch: {}, scenario: SC }, x = SV.shadow(state, { premium_load_pct: 3 });
    const browser = P.impact(M, P.draftFrom(M, "P402"), P.applyPatch(P.draftFrom(M, "P402"), { premium_load_pct: 3 }), SC);
    assert.deepEqual(x.cost.riy, browser.cost.riy); assert.deepEqual(x.rules.new.map((r) => r.id), browser.rules.new.map((r) => r.id)); assert.ok(x.cost.riy, "要算得出來");
    assert.deepEqual(x.patch, { premium_load_pct: 3 });
  });
  T("T27b 影子草稿的合併規則跟畫面的 edit() 一樣，指紋只看狀態不看鍵的順序", () => {
    assert.deepEqual(SV.merge({ premium_load_tiers: { "*": [[0, 2]] }, rules: { a: 1 } }, { premium_load_pct: 3, rules: { b: 2 } }), { premium_load_pct: 3, rules: { a: 1, b: 2 } });
    const h = (patch, sc) => SV.hashOf({ type: "VA", base_id: "P400", patch, scenario: sc });
    assert.equal(h({ maint_fee: 100, premium_load_pct: 3 }, { premium: 1, currency: "TWD" }), h({ premium_load_pct: 3, maint_fee: 100 }, { currency: "TWD", premium: 1 }));
    assert.notEqual(h({ maint_fee: 100 }, SC), h({ maint_fee: 50 }, SC)); assert.equal(h({}, SC).length, 12);
    assert.equal(P.stateHash({ type: "VA", base_id: "P400", patch: {}, scenario: SV.scenarioOf({ scenario: SC }) }), h({}, SC), "瀏覽器用 PositionCore.stateHash 算得到同一個指紋");
  });
}

T("T46 商品開發 agent 加的 6 類禁語各擋一句", () => {
  const bad = ["這張建議採用 1.5% 的前收", "就是業界最低的費用", "跟國泰那張一樣就好", "這樣的設計是合法的", "這張商品保本又穩賺", "富邦下季會調降費用"];
  for (const t of bad) assert.ok(P.BANNED.some((re) => re.test(t)), "要擋：" + t);
});
T("T47 欄位名稱與固定說法不會被禁語擋", () => {
  const ok = ["最低保費 30 萬", "最低身故保證是已繳保費", "本商品並非屬保本型商品", "並非保本", "我不能判斷合不合法，也沒辦法預測審查結果", "市場的最低比率要求"];
  for (const t of ok) assert.ok(!P.BANNED.some((re) => re.test(t)), "不該擋：" + t + "（" + (P.BANNED.find((re) => re.test(t)) || "") + "）");
});

T("T61 試算條件（F124）：預設 0%、10 年是標準化試算；改成 3%、5 年時草稿與競品都用同一組條件，市場位置比的是第 5 年；超出範圍用預設", () => {
  const e0 = P.evaluate(M, base, SC), e5 = P.evaluate(M, base, Object.assign({}, SC, { r: 0.03, hold: 5 })), f = (e) => e.fields.find((x) => x.key === "riy10");
  assert.equal(e0.cost.hold, 10); assert.equal(e0.cost.r, 0); assert.match(e0.cost.label, /^標準化試算：/);
  assert.equal(e5.cost.hold, 5); assert.equal(e5.cost.r, 0.03); assert.match(e5.cost.label, /^試算：.*帳戶毛報酬 3%、持有 5 年/);
  assert.equal(f(e5).draft, +e5.cost.riy[5].toFixed(12)); assert.equal(f(e0).draft, +e0.cost.riy[10].toFixed(12)); assert.match(f(e5).label, /持有 5 年/);
  assert.ok(e5.cost.riy[1] != null && e5.cost.riy[10] != null, "1、3、5、10 年照樣算");
  assert.notDeepEqual(f(e5).peers, f(e0).peers, "競品也用同一組條件重算");
  assert.equal(P.holdOf({ hold: 11 }), 10); assert.equal(P.holdOf({ hold: 2.5 }), 10); assert.equal(P.rateOf({ r: 0.9 }), 0); assert.equal(P.rateOf({ r: -0.02 }), -0.02);
  const im = P.impact(M, base, P.applyPatch(base, { premium_load_pct: 0 }), Object.assign({}, SC, { hold: 7 }));
  assert.equal(im.cost.hold, 7); assert.ok(im.cost.riy[7].to < im.cost.riy[7].from);
});

// ---------- F125–F129 存檔庫與原版＋草案比較表（js/position-drafts.js） ----------
{
  const PD = globalThis.PositionDrafts || (await import("../js/position-drafts.js"), globalThis.PositionDrafts), st = (patch, base = "P402", sc = SC) => ({ type: "VA", base_id: base, patch, scenario: sc });
  T("T69 字母：每個原版各自從 A 開始、刪掉的不再用、超過 Z 接 AA；空白起點另成一組；舊的 F108 草稿依時間補字母、保留原名", () => {
    assert.deepEqual([0, 25, 26, 27, 51, 52].map(PD.letterOf), ["A", "Z", "AA", "AB", "AZ", "BA"]); assert.equal(PD.indexOf("AA"), 26);
    let L = PD.parse(null), r; const ids = ["a", "b", "c", "d"]; let k = 0, mk = () => ids[k++];
    r = PD.save(L, st({ maint_fee: 1 }), { id: mk() }); L = r.lib; r = PD.save(L, st({ maint_fee: 2 }), { id: mk() }); L = r.lib; r = PD.save(L, st({ maint_fee: 1 }, null), { id: mk() }); L = r.lib;
    assert.deepEqual(L.drafts.map((d) => [d.letter, d.name, PD.groupOf(d)]), [["A", "草案A", "P402"], ["B", "草案B", "P402"], ["A", "草案A", "_blank"]]);
    assert.equal(PD.save(L, st({ maint_fee: 2 })).unchanged, "same"); assert.equal(PD.save(L, st({})).unchanged, "empty"); assert.equal(PD.save(L, st({ maint_fee: 2 }, "P402", Object.assign({}, SC, { hold: 5 }))).unchanged, undefined, "試算條件不同算有更動");
    L = PD.remove(L, "b").lib; L = PD.remove(L, "a").lib; assert.equal(PD.save(L, st({ maint_fee: 3 }), { id: "e" }).draft.letter, "C", "刪光了也不歸零");
    assert.equal(PD.rename(L, "c", "  ").drafts.find((d) => d.id === "c").name, "草案A", "空白恢復草案X");
    const old = PD.parse(JSON.stringify([{ id: "x2", name: "方案乙", at: "2026-12-15T02:00:00Z", type: "VA", base_id: "P402", patch: {} }, { id: "x1", name: "方案甲", at: "2026-12-15T01:00:00Z", type: "VA", base_id: "P402", patch: {} }]));
    assert.deepEqual(old.drafts.map((d) => [d.id, d.letter, d.name]), [["x2", "B", "方案乙"], ["x1", "A", "方案甲"]]); assert.equal(old.next_letter.P402, 2);
    assert.throws(() => PD.importFile(L, { format: "radar-position-drafts", version: 1, drafts: [{ type: "XX", patch: {} }] }), (e) => e.code === "bad_format");
  });
  const recA = { id: "a1", name: "草案A", letter: "A", at: "2026-12-15T01:00:00.000Z", type: "VA", base_id: "P402", patch: { premium_load_pct: 0.5 }, scenario: SC };
  const recB = { id: "b1", name: "低費用版", letter: "B", at: "2026-12-15T02:00:00.000Z", type: "VA", base_id: "P402", patch: { premium_load_pct: 0.5, maint_fee: null }, scenario: SC };
  const dt = plain((await API.compareDraftTable(["P402", "draft:b1", "draft:a1", "draft:zz"], { a1: recA, b1: recB })).data), cell = (k, id) => dt.groups.flatMap((g) => g.rows).find((r) => r.key === k).cells[id];
  T("T70 原版＋草案比較表（F127）：原版最左、草案依字母排；改過的寫草案的值、沒改的沿用原版、草稿空白寫「未填」；讀不到的草案寫「此草案未儲存於本機」；有每年持有成本列（原「標準化每年費用率」，鍵名 draft_riy 不改）", () => {
    assert.deepEqual(dt.products.map((p) => p.id), ["P402", "draft:a1", "draft:b1", "draft:zz"]); assert.equal(dt.base_id, "P402"); assert.ok(dt.products[1].is_draft && dt.products[1].base_name);
    const f = cell("front_fee", "draft:a1"); assert.equal(f.draft, "changed"); assert.equal(f.display, "0.5%"); assert.equal(f.source.kind, "draft"); assert.equal(f.from, cell("front_fee", "P402").display);
    assert.equal(cell("loan_ratio", "draft:a1").draft, "same"); assert.equal(cell("loan_ratio", "draft:a1").display, cell("loan_ratio", "P402").display);
    assert.equal(cell("maint_fee", "draft:b1").display, "未填"); assert.equal(cell("maint_fee", "draft:b1").draft, "blank");
    assert.equal(cell("front_fee", "draft:zz").display, "此草案未儲存於本機，請匯入草稿檔"); assert.ok(dt.products[3].lost);
    const fees = dt.groups.find((g) => g.id === "fees"); assert.equal(fees.rows[0].key, "draft_riy"); assert.equal(fees.rows[0].label, "每年持有成本（持有 1／3／5／10 年後解約）");
    const ca = fees.rows[0].cells["draft:a1"], c0 = fees.rows[0].cells.P402; assert.ok(!ca.missing && !c0.missing, JSON.stringify([ca, c0])); assert.equal(ca.draft, "changed"); assert.ok(ca.value[3] < c0.value[3], "前收降到 0.5%，10 年的費用率要變低");
    const b402 = P.draftFrom(M, "P402"), own = P.costOf({ fees: b402.fees, surrender: P.val(b402.cells.surrender_by_year), currencies: P.val(b402.cells.currencies), hold: b402.hold, as_of: b402.as_of, product_type: b402.product_type }, Object.assign({}, SC, { fx: M.fx }));
    assert.ok(Math.abs(c0.value[3] - own.riy[10]) < 1e-12, "原版用規格定位同一套 costOf");
    assert.ok(dt.groups.flatMap((g) => g.rows).some((r) => r.key === "front_fee" && r.differs));
  });
  const m71 = plain((await API.positionMarket()).data), cat71 = plain((await API.compareCatalog()).data);
  T("T71 草案不進市場：規格定位的市場、商品資料庫的清單都沒有草案", () => {
    const m = m71, cat = cat71;
    assert.ok(!JSON.stringify(m).includes("draft:")); assert.ok(!cat.products.some((p) => /^draft:/.test(p.id)));
  });
}

// ---------- 帳戶價值 ÷ 已繳保費的試算（F134，比較表側邊面板） ----------
T("T72 recordAv：用說明書範例的條件（躉繳、0%、那一年）試算，180 張裡至少 175 張跟說明書印的值差 1 個百分點以內；改報酬率、年度會變；費用表缺的回 computable false 與原因", () => {
  let n0 = 0, ok = 0;
  for (const [id, f] of Object.entries(FIELDS)) {
    const a = f && f.av_ratio, m = a && String(a.cond || "").match(/躉繳 (USD|NT\$|AUD|EUR|CNY) ?([\d,.]+)(萬)?/), rec = m && M.byId.get(id); if (!rec) continue;
    const r = P.recordAv(rec, { premium: +m[2].replace(/,/g, "") * (m[3] ? 1e4 : 1), currency: m[1] === "NT$" ? "TWD" : m[1], r: 0, year: +((String(a.formula || "").match(/第 (\d+) 年/) || [])[1] || 5), fx: M.fx });
    if (!r.computable) continue; n0++; if (Math.abs(r.ratio * 100 - a.value) <= 1) ok++;
  }
  assert.ok(n0 >= 150 && ok >= n0 - 5, `${ok}/${n0}`);
  const base = { premium: 50000, currency: "USD", r: 0, year: 5, fx: M.fx }, x0 = P.recordAv(M.byId.get("P401"), base), x1 = P.recordAv(M.byId.get("P401"), Object.assign({}, base, { r: 0.05, year: 10 }));
  assert.ok(x0.computable && x1.ratio > x0.ratio && x1.year === 10 && /不含.*身故保證費用/.test(x0.label) && /非保險公司提供之試算數據/.test(x0.label));
  const no = P.recordAv(MH.byId.get("P400"), base); assert.equal(no.computable, false); assert.deepEqual(no.missing_labels, ["保費費用率"]); assert.deepEqual(no.why, ["等商品端確認"]);
});
T("T73 享富足乙型、享富足外幣萬能：說明書範例照 2.5% 算、條款寫 1.5%，試算依條款（USD 50,000 第 5 年 0%＝49,070÷50,000），備註寫明", () => {
  const base = { premium: 50000, currency: "USD", r: 0, year: 5, fx: M.fx }, a = P.recordAv(M.byId.get("P400"), base), b = P.recordAv(M.byId.get("P401"), base), c = P.recordCost(M.byId.get("P400"), { ...SC, fx: M.fx });
  assert.ok(a.computable && Math.abs(a.av - 49070) < 1, String(a.av)); assert.ok(b.computable && c.computable);
  for (const x of [a, b, c]) assert.ok(x.notes.some((t) => /照 2\.5% 算.*試算依條款/.test(t)), JSON.stringify(x.notes));
  assert.ok(!P.recordAv(M.byId.get("P402"), { premium: 1500000, currency: "TWD", r: 0, year: 5 }).notes.some((t) => /2\.5%/.test(t)), "新臺幣版的範例是對的，不加");
});
// ---------- 解約費用：第 N 年末解約扣第 N 年的費率（F139，2026-12-18 業師問） ----------
const surOnly = (...xs) => PC.cost({ premium: 1500000, load_pct: 0, fixed_by_year: ten(), acct_by_year: ten(), surrender_by_year: ten(...xs) }, { curve: YEARS }).riy, zero = (x, what) => assert.ok(Math.abs(x) < 1e-12, `${what} 得到 ${x}，應為 0`);
T("T74 只有第 3 年收 3% 解約費用：持有 3 年後解約有成本，持有 4–10 年都是 0", () => { const r = surOnly(0, 0, 3); assert.ok(r[3] > 0, String(r[3])); for (let y = 4; y <= 10; y++) zero(r[y], `持有 ${y} 年`); });
T("T75 只有第 10 年收 3%：持有 6 年是 0；持有 10 年＝1 − 0.97^(1/10)（約 0.30%）", () => { const r = surOnly(0, 0, 0, 0, 0, 0, 0, 0, 0, 3); zero(r[6], "持有 6 年"); near(r[10], 1 - Math.pow(0.97, 1 / 10), 1e-9, "持有 10 年"); });
T("T76 第 1–3 年都收 3%：持有 1、2、3 年後解約都有成本", () => { const r = surOnly(3, 3, 3); for (const y of [1, 2, 3]) assert.ok(r[y] > 0, `持有 ${y} 年 ${r[y]}`); });
T("T77 險類市場全距：游標在這一列任何地方就滑出來（2026-12-19：原本只認 26px 高的長條，偏一點就不出來）", () => { const h = readFileSync(new URL("../index.html", import.meta.url), "utf8"); assert.ok(/\.pt-t \.cx-r:hover \.pt-rg/.test(h)); assert.ok(!/\.pt-seg:hover \+ \.pt-rg/.test(h)); });
// ---------- 商品頁每年持有成本曲線（F160、F163，2026-12-19 商品頁圖表改版） ----------
T("T78 享富足乙型帶 curve 1～10（躉繳 TWD 1,500,000、0%）：逐年 10 個值，第 1 年 8.96%、第 3 年 2.44%、第 10 年 0.23%（含條款的保費費用 1.5%）", () => {
  const r = P.recordCost(M.byId.get("P400"), { ...SC, r: 0, fx: M.fx, curve: YEARS });
  assert.ok(r.computable); assert.deepEqual(Object.keys(r.riy).map(Number).sort((a, b) => a - b), YEARS);
  near(r.riy[1] * 100, 8.96, .005, "持有 1 年"); near(r.riy[3] * 100, 2.44, .005, "持有 3 年"); near(r.riy[10] * 100, 0.23, .005, "持有 10 年");
});
T("T79 不帶 curve 時跟改之前一樣（只有 1、3、5、10 年）；帶 curve 時 1／3／5／10 年的值跟不帶一樣（商品開發分頁、fee_cost 不受影響）", () => {
  let k = 0;
  for (const [id, rec] of M.byId) {
    const a = P.recordCost(rec, { ...SC, fx: M.fx }); if (!a.computable) continue;
    const b = P.recordCost(rec, { ...SC, fx: M.fx, curve: YEARS });
    assert.deepEqual(Object.keys(a.riy).map(Number).sort((x, y) => x - y), [1, 3, 5, 10], id);
    for (const y of [1, 3, 5, 10]) assert.equal(b.riy[y], a.riy[y], `${id} 持有 ${y} 年`);
    assert.equal(b.label, a.label, id); k++;
  }
  assert.ok(k >= 190, String(k));
});
T("T80 商品頁的 API：holdCostCurve 預設躉繳 TWD 1,500,000、0%，curve 1～10；不在規格定位市場的回 computable:false", () => {
  const api = readFileSync(new URL("../js/api.js", import.meta.url), "utf8");
  assert.ok(/async function mockHoldCostCurve\(pid, sc = \{\}\) \{ const m = await posMarket\(\), rec = m\.byId\.get\(pid\); return ok\(rec \? pos\(\)\.recordCost\(rec, Object\.assign\(\{ premium: 1500000, currency: "TWD", r: 0 \}, sc, \{ fx: m\.fx, curve: \[1, 2, 3, 4, 5, 6, 7, 8, 9, 10\] \}\)\) : \{ computable: false, missing: \["record"\] \}\); \}/.test(api));
  assert.ok(/holdCostCurve: route\("holdCostCurve", mockHoldCostCurve, null\)/.test(api));
  assert.equal(M.byId.get("P999999"), undefined);
});
console.log(`\n${n - fails.length}/${n} 通過`); if (fails.length) process.exit(1);
