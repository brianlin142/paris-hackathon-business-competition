/* tools/test_compare.mjs — 比較表共用核心（F58–F67）的測試 CP01–CP22（不需要網路、不需要模型）：node tools/test_compare.mjs
 * 對應 docs/plan-比較表.md 第 4 節。只測對外看得到的行為：給一批商品編號，比較表資料長怎樣。用小的假商品，另外用真的 real-data.js 跑一次。 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import "../js/decimal-rules.js";
import "../js/compare-core.js";
import "../data/prospectus/first-approved.js";
import "../data/market/bank-shelf.js";   // 網頁與 agent 都在 data-fixes 之前載入（F148）
import "../js/data-fixes.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CC = globalThis.CompareCore;
let pass = 0, bad = 0;
const check = (name, cond, extra = "") => { if (cond) { pass++; console.log("✓", name); } else { bad++; console.log("✗", name, extra); } };
const throws = (f) => { try { f(); return null; } catch (e) { return e; } };
const row = (t, key) => t.groups.flatMap((g) => g.rows).find((r) => r.key === key);
const by = (X, id) => X.products.find((p) => p.id === id);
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

// ---------- CP01 取位（依公司 × 指標；支援 company / unified 模式） ----------
let t = CC.build(P, ["A1", "A2"], { meta: META });
const [f1, f2] = cellsOf(t, "front_fee");
check("CP01 前收費用率（2.345%）：台幣與外幣同依台灣業界標準至小數第 2 位（不因外幣強制補 4 位）", f1.display === "2.35%" && f2.display === "2.35%", `${f1.display} ${f2.display}`);
check("CP01 原始值不變（value 都是 2.345，沒有先四捨五入）", f1.value === 2.345 && f2.value === 2.345);
check("CP01 格子帶取位規則（rounding 與 rule）與單位", f1.rounding.digits === 2 && f2.rounding.digits === 2 && f1.unit === "%" && /四捨五入/.test(f1.rounding.method) && f1.rule && f1.rule.metric === "front_fee");
const surDocs = {
  fields: {
    A1: { surrender_schedule: { rates: [6, 5, 4, 3, 2, 1, 0, 0, 0, 0], doc: "clause", page: 6 } },
    A2: { surrender_schedule: { rates: [6, 5, 4, 3, 2, 1, 0, 0, 0, 0], doc: "clause", page: 6 } },
  },
};
const tSur = CC.build(P, ["A1", "A2"], { meta: META, docs: surDocs });
const [sCell1, sCell2] = cellsOf(tSur, "surrender_schedule");
check("CP01 解約費率依公司慣例：法巴非零補 1 位（6.0%）且 0% 不補零、國泰去尾零（6%、0%）",
  sCell1.cells[0].display === "6.0%" && sCell1.cells[9].display === "0%" && sCell1.rule.isCompanyOverride === true
  && sCell2.cells[0].display === "6%" && sCell2.cells[9].display === "0%" && sCell2.rule.isCompanyOverride === false,
  `${sCell1.cells[0].display}/${sCell1.cells[9].display} vs ${sCell2.cells[0].display}/${sCell2.cells[9].display}`);
const tUni = CC.build(P, ["A1", "A2"], { meta: META, docs: surDocs, roundingMode: "unified" });
check("CP01 unified 模式：法巴與國泰解約費率同依統一基準去尾零（6%）",
  tUni.rounding_mode === "unified" && cellsOf(tUni, "surrender_schedule")[0].cells[0].display === "6%" && cellsOf(tUni, "surrender_schedule")[0].rule.isCompanyOverride === false);
const tDecl = CC.build([mk({ id: "FL1", co: "firstlife", name: "第一金美元利變", line: "usd", cur: "USD", declared: 2.165 }), P[7]], ["FL1", "U2"], { meta: META });
check("CP01 宣告利率依公司慣例：第一金固定 4 位（2.1650%）、國泰固定 2 位（4.25%）；unified 模式統一 2 位",
  cellsOf(tDecl, "declared_rate")[0].display === "2.1650%" && cellsOf(tDecl, "declared_rate")[1].display === "4.25%"
  && cellsOf(CC.build([mk({ id: "FL1", co: "firstlife", name: "第一金美元利變", line: "usd", cur: "USD", declared: 2.165 }), P[7]], ["FL1", "U2"], { meta: META, roundingMode: "unified" }), "declared_rate")[0].display === "2.17%");
const tBack = CC.build([
  mk({ id: "B1", co: "cardif", name: "法巴月管費" }),
  mk({ id: "B2", co: "cathay", name: "國泰月管費" }),
], ["B1", "B2"], {
  meta: META,
  docs: {
    fields: {
      B1: { account_fee: { rates: [0.1458, 0.1, 0, 0, 0, 0, 0, 0, 0, 0], display: "0.1458%／月", unit: "%", doc: "clause", page: 6 } },
      B2: { account_fee: { rates: [0.1, 0.08, 0.042, 0, 0, 0, 0, 0, 0, 0], display: "0.1%／月", unit: "%", doc: "clause", page: 6 } },
    },
  },
});
check("CP01 帳戶管理費（後收費用率）依公司慣例：法巴非零 4 位（0.1458%、0.1000%、0%）、國泰保留月費精度（0.1%、0.08%、0.042%、0%）",
  cellsOf(tBack, "account_fee")[0].cells[0].display === "0.1458%"
  && cellsOf(tBack, "account_fee")[0].cells[1].display === "0.1000%"
  && cellsOf(tBack, "account_fee")[0].cells[2].display === "0%"
  && cellsOf(tBack, "account_fee")[1].cells[0].display === "0.1%"
  && cellsOf(tBack, "account_fee")[1].cells[1].display === "0.08%"
  && cellsOf(tBack, "account_fee")[1].cells[2].display === "0.042%"
  && cellsOf(tBack, "account_fee")[1].cells[3].display === "0%");
check("CP01 十進位取位：1.005 取 2 位是 1.01（不受浮點誤差影響）", CC.round(1.005, { method: "四捨五入", digits: 2 }) === 1.01);
check("CP01 負數四捨五入跟 Excel 一樣（-2.345 → -2.35）；很小的數不會變 NaN", CC.round(-2.345, { method: "四捨五入", digits: 2 }) === -2.35 && CC.round(1e-7, { method: "四捨五入", digits: 2 }) === 0 && CC.round(1.23456e-5, { method: "四捨五入", digits: 6 }) === 0.000012);
check("CP01 比較表列出這次用到的取位規則與公司設定檔",
  tSur.rounding_mode === "company"
  && tSur.rounding_rules.some((r) => r.scope === "前收費用率" && /第 2 位/.test(r.text))
  && tSur.rounding_rules.some((r) => r.scope === "法巴人壽・解約費率" && /非零至少 1 位/.test(r.text))
  && Array.isArray(tSur.company_rules) && tSur.company_rules.length === 2);

// ---------- CP02 解約費用：逐年 → 收取年限、第 N 年起免收（F76 起只用文件印的逐年表，不模擬） ----------
const SF = { rates: [7.5, 6.5, 5.5, 0, 0, 0, 0, 0, 0, 0], display: "第 1 年 7.5%，收 3 年", doc: "clause", page: 6 };
const s1 = CC.surrenderSchedule(P[0], null, SF);
check("CP02 逐年陣列 → 收取年限、第幾年起免收", s1.rates.length === 10 && s1.years === 3 && s1.free_from === 4 && s1.page === 6, JSON.stringify(s1));
check("CP02 沒有逐年表：不模擬，回 null（就算爬蟲有記上限）", P[0].surrMax === 6 && CC.surrenderSchedule(P[0]) === null && CC.surrenderSchedule(P[0], { surrender: { kind: "unparsed", rates: null } }) === null);
t = CC.build(P, ["A1", "A3"], { meta: META, docs: { fields: { A1: { surrender_schedule: SF }, A3: { surrender_schedule: { rates: Array(10).fill(0), display: "無", doc: "clause", page: 5 } } } } });
const [y1, y3] = cellsOf(t, "surrender_schedule");
check("CP02 格子寫「第 1 年 X%，收 N 年」，年數＝最後一個大於 0 的年度；公式代入同一個年數", y1.display === "第 1 年 7.5%，收 3 年" && y1.cells.map((c) => c.value > 0).lastIndexOf(true) + 1 === 3 && /第 3 年/.test(y1.formula));
check("CP02 文件寫「無」：顯示無、逐年都是 0，來源是公司文件、帶頁碼", y3.display === "無" && y3.value.every((v) => v === 0) && y3.source.kind === "clause" && y3.source.page === 5 && !y3.missing);
check("CP02 10 年內都收", CC.build(P, ["A1", "A3"], { meta: META, docs: { fields: { A1: { surrender_schedule: { rates: Array(10).fill(2), doc: "clause", page: 1 } } } } }).groups.flatMap((g) => g.rows).find((r) => r.key === "surrender_schedule").cells.A1.display === "第 1 年 2%，10 年內都收");

// ---------- CP03 停用的列（F76）：key 保留不改名，但不再出列 ----------
{
  const keys = (tt) => tt.groups.flatMap((g) => g.rows.map((r) => r.key)), gone = ["commission_schedule", "break_even", "back_fee", "back_fee_fixed", "surrender_years", "surrender_free_from", "pay", "distribution", "prepay_rule"];
  check("CP03 佣金率、break-even 與其他停用的列都不在比較表裡", [["A1", "A2"], ["A1", "A5"], ["U1", "U2"], ["A1", "U1"]].every((ids) => !keys(CC.build(P, ids, { meta: META })).some((k) => gone.includes(k))));
  check("CP03 停用清單留著舊 key", gone.every((k) => k in CC.RETIRED));
}

// ---------- CP04 缺資料 ----------
t = CC.build(P, ["A1", "A4"], { meta: META });
const m1 = cellsOf(t, "front_fee")[1], m2 = cellsOf(t, "surrender_schedule")[1], m3 = cellsOf(t, "account_fee")[0];
check("CP04 缺資料標 missing、value 是 null（不是 0）、顯示「條款未載明」", [m1, m2, m3].every((c) => c.missing === true && c.value === null && c.display === "條款未載明"));
check("CP04 缺資料不算差異、不參與 ▲▼", row(t, "front_fee").differs === false && !row(t, "front_fee").best.length);

// ---------- CP05 來源類別 ----------
t = CC.build(P, ["A1", "A2", "A3", "A4", "A5"], { meta: META });
const all = t.groups.flatMap((g) => g.rows.flatMap((r) => Object.values(r.cells).flatMap((c) => [c].concat(c.cells || []))));
check("CP05 每一格（含逐年的每一年）都有來源類別", all.every((c) => c.source && CC.KINDS[c.source.kind] && c.source.kind_label));
check("CP05 比較表不會出現模擬、假設（有就失敗）", all.every((c) => !["mock", "assumption"].includes(c.source.kind)) && t.source_kinds.every((x) => !["mock", "assumption"].includes(x.kind)));
check("CP05 條款來源帶網址與資料日期（目前條款＝最新版本的日期）", cellsOf(t, "front_fee")[0].source.url === P[0].src && cellsOf(t, "front_fee")[0].source.as_of === "2026-07-01"
  && CC.build([mk({ id: "V1", co: "cardif", name: "v", premCharge: 1, versions: [{ d: "2025-01-01" }, { d: "2026-05-01" }] }), P[1]], ["V1", "A2"], { meta: META }).groups.flatMap((g) => g.rows).find((r) => r.key === "front_fee").cells.V1.source.as_of === "2026-05-01");
check("CP05 停利機制不在保險商品比較表", !t.groups.flatMap((g) => g.rows).some((r) => /停利/.test(r.label)));

// ---------- CP06 找同類（依職位的規則 2026-12-12 停用，改成使用者自己勾，見 CP17） ----------
let sm = CC.similar(P, { base: "U1", rule: { name: "x", criteria: { line: true, banks: true } } });
check("CP06 同險種＋同上架銀行（兆豐）", JSON.stringify(sm.ids) === JSON.stringify(["U1", "U2", "U4"]), JSON.stringify(sm.ids));
sm = CC.similar(P, { base: "U1" });
check("CP06 沒給條件：同險種、細類、幣別類（台幣的 U4 不算）", sm.ids[0] === "U1" && !sm.ids.includes("U4") && sm.ids.includes("U2") && sm.ids.includes("U3") && sm.rule.text === "同險種、同險種細類、同幣別");
sm = CC.similar(P, { rule: { name: "自訂", criteria: { line: "usd", cur: "FX", company: ["cardif", "fubon"] } } });
check("CP06 指定值：沒有基準時法巴排第一", sm.ids[0] === "U1" && sm.ids.every((id) => ["U1", "U3"].includes(id)) && sm.rule.text.includes("利變壽險"));   // 2026-12-20 險種名「美元利變／年金」改「利變壽險／年金」
check("CP06 空陣列＝不限；繳費方式與幣別可以寫資料上的文字（彈性繳、USD）", CC.similar(P, { rule: { name: "x", criteria: { line: "usd", company: [] } } }).ids.length === 4
  && CC.similar(P, { rule: { name: "x", criteria: { line: "inv", pay: "分期繳" } } }).ids.join() === "A5" && CC.similar(P, { rule: { name: "x", criteria: { line: "usd", cur: "USD" } } }).ids.length === 3);
check("CP06 依職位的規則已拿掉", !CC.RULES && !CC.FUND_RULES && !CC.ruleForRole && throws(() => CC.similar(P, { base: "U1", rule: "pm" })).code === "bad_request");
t = CC.build(P, ["U2", "U1"], { meta: META, rule: { id: "wb", name: "相似條件", text: "同險種；「可以附加醫療險」" } });
check("CP06 比較表帶用了哪個相似條件；法巴排最左", t.similarity_rule.text === "同險種；「可以附加醫療險」" && t.products[0].id === "U1" && CC.build(P, ["U2", "U1"], { meta: META, rule: "pm" }).similarity_rule === null);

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
check("CP08 「有」比較有利的欄位（加值給付）：文件寫明的「無」才算沒有，沒載明的不比", !row(t, "bonus").best.length && cellsOf(t, "bonus")[0].missing
  && row(CC.build(P, ["A2", "A1"], { meta: META, docs: { fields: { A1: { bonus: { value: 0, display: "無", doc: "clause", page: 6 } } } } }), "bonus").best.join() === "A2");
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
check("CP09 停利機制在投資標的比較；匯出時寫出停利門檻", cellsOf(ft, "stop_profit")[2].display.startsWith("有") && CC.exportSheets(ft)[0].rows.find((r) => r[0] === "停利機制").includes("有（報酬達 8%）"));
check("CP09 投資標的費率與報酬（含美元標的）依 SITCA 標準固定 2 位小數（不補 4 位）",
  cellsOf(ft, "expense")[0].display === "1.75%" && cellsOf(ft, "rebate")[0].display === "0.50%" && cellsOf(ft, "expense")[3].display === "0.00%",
  `${cellsOf(ft, "expense")[0].display} ${cellsOf(ft, "rebate")[0].display} ${cellsOf(ft, "expense")[3].display}`);
e = throws(() => CC.buildFunds(["T01", "P400"]));
check("CP09 不存在的標的回 not_found", e && e.code === "not_found");

// ---------- 匯出（F64）：原始值 ----------
t = CC.build(P, ["A1", "A2"], { meta: META, rule: { id: "wb", name: "相似條件", text: "同險種" } });
const sheets = CC.exportSheets(t, { exported_at: "2026-12-11 10:00" });
const main = sheets.find((s) => s.name === "比較表").rows, frow = main.find((r) => r[0] === "保費費用");
check("匯出：比較表工作表寫原始數值（2.345，不是 2.35%）", frow[1].v === 0.02345 && frow[2].v === 0.02345);
check("匯出：單位寫在數字格式裡，取位規則在說明工作表（含公司規則）", /^0\.0+%$/.test(frow[1].fmt) && sheets.find((s) => s.name === "說明").rows.some((r) => /前收費用率/.test(r[0]) && /第 2 位/.test(r[1])), JSON.stringify(frow));
{
  const F1 = { surrender_schedule: SF, account_fee: { rates: [0.1, 0.1, 0, 0, 0, 0, 0, 0, 0, 0], display: "0.1%／月，收 2 年", unit: "%", doc: "clause", page: 6 }, av_ratio: { value: 97.14, display: "97.1%", unit: "%", doc: "prospectus", page: 3, cond: "50 歲女性，躉繳 USD 5萬", cells: [{ label: "0%", values: [{ year: 1, av: 48714, cv: 45060, paid: 50000 }, { year: 5, av: 48570, cv: 48570, paid: 50000 }] }] } };
  const sh = CC.exportSheets(CC.build(P, ["A1", "A2"], { meta: META, rule: { id: "wb", name: "相似條件", text: "同險種" }, docs: { fields: { A1: F1 }, prospectus: { A1: { url: "https://example.com/A1_p.pdf", status: "ok", issue: "115-07" } } } })), yr = sh.find((x) => x.name === "逐年費率").rows, ex = sh.find((x) => x.name === "說明書範例").rows, at = (xs, label) => xs.findIndex((r) => r[0] === label), org = sh.find((x) => x.name === "每格出處").rows, note = sh.find((x) => x.name === "說明").rows, src = sh.find((x) => x.name === "資料來源").rows;
  const fee = yr[at(yr, "帳戶管理費") + 2], sur = yr[at(yr, "解約費率") + 2], zero = ex[at(ex, "假設年報酬率 0%") + 3];
  check("匯出：逐年費率一張商品一列、年度在欄；說明書範例有原始金額與範例條件", fee.length === 11 && fee[1].v === 0.001 && sur.slice(1).length === 10 && sur.slice(1).every((c) => typeof c.v === "number") && zero[1] === "50 歲女性，躉繳 USD 5萬" && zero.slice(2).map((c) => c.v).join() === "50000,50000,48714,48570,45060,48570", JSON.stringify([fee, zero]));
  check("匯出：資料來源一份文件一列，沒有模擬、假設；帳戶價值比連到說明書那一頁、資料日期用說明書的年月", !JSON.stringify([src, org]).match(/模擬|假設/) && org.find((r) => r[0] === "帳戶價值 ÷ 已繳保費")[1].link === "https://example.com/A1_p.pdf#page=3" && src.some((r) => r[1] === "商品說明書" && r[3] === "2026-07" && r[4] === "3"), JSON.stringify(src));
  check("匯出：說明工作表有相似條件、取位模式、計算方式與「條款未載明」的意思", note.some((r) => r[0] === "相似條件" && r[1] === "同險種") && note.some((r) => r[0] === "取位模式" && /公司/.test(r[1])) && note.some((r) => r[0] === "計算方式") && note.some((r) => r[0] === "條款未載明"));
}
check("匯出：缺資料寫「條款未載明」", main.find((r) => r[0] === "帳戶管理費")[1].v === "條款未載明");

// ---------- 小助手與 agent 共用：從一句話找公司與險種 ----------
check("找公司：我們／國泰／富邦", JSON.stringify(CC.findCompanies("把我們的美元利變跟國泰、富邦同類的拉出來比").sort()) === JSON.stringify(["cardif", "cathay", "fubon"]));
check("找險種：美元利變 → usd、投資型 → inv", CC.findLine("我們的美元利變") === "usd" && CC.findLine("投資型商品") === "inv" && CC.findLine("今天天氣") === null);

// ---------- 真的 real-data.js ----------
const txt = readFileSync(resolve(ROOT, "real-data.js"), "utf8"), X = JSON.parse(txt.slice(txt.indexOf("{"), txt.lastIndexOf("}") + 1)), RAW = JSON.parse(JSON.stringify(X));
const FIXED = globalThis.DATA_FIXES.apply(X);   // 跟網頁、agent 一樣先更正（F73）
const ALLP = X.products.concat(X.retired || [], X.dropped || []);   // 含已下架、不收錄、已停售（F157）的商品：資料檔（條款、比較表的值）還留著它們
const self = X.products.find((p) => p.co === "cardif" && p.line === "inv" && p.surrMax != null);
const sr = CC.similar(X.products, { base: self.id, limit: 8 });
check("real-data：法巴投資型商品找到 8 張同類，至少 3 家公司", sr.ids.length === 8 && new Set(sr.ids.map((id) => X.products.find((p) => p.id === id).co)).size >= 3, JSON.stringify(sr.ids));
const rt = CC.build(X.products, sr.ids, { meta: X.meta });
check("real-data：8 張比較表每格都有來源、法巴在最左", rt.products[0].is_self && rt.groups.every((g) => g.rows.every((r) => rt.products.every((p) => r.cells[p.id] && r.cells[p.id].source))));

// ---------- CP10 agent 工具與 skill（F67） ----------
const tools = await import("../agent/tools/index.js").catch((e) => ({ error: e }));
if (tools.error || !tools.REGISTRY || !tools.REGISTRY.has("compare_table")) check("CP10 agent 工具 compare_table、similar_products、ui_action 已註冊", false, tools.error ? String(tools.error) : "還沒做");
else {
  const { REGISTRY } = tools;
  check("CP10 agent 工具 compare_table、similar_products、ui_action 已註冊而且唯讀", ["compare_table", "similar_products", "ui_action"].every((n) => REGISTRY.has(n) && REGISTRY.get(n).readOnly === true));
  const rtd = CC.build(X.products, sr.ids, { meta: X.meta, docs: (await import("../api/_agent/data.js")).docs() });
  const ct = REGISTRY.get("compare_table").run({ ids: sr.ids });
  check("CP10 compare_table 用共用核心：數字跟網頁一樣", ct.table && ct.table.rounding_mode === "company" && ct.table.rows.find((r) => r.field === "保費費用").values[rt.products[0].id] === row(rtd, "front_fee").cells[rt.products[0].id].display && ct.refs.length === 8);
  const ctUni = REGISTRY.get("compare_table").run({ ids: sr.ids, rounding_mode: "unified" });
  check("CP10 compare_table 支援 rounding_mode=unified", ctUni.table && ctUni.table.rounding_mode === "unified");
  check("CP10 compare_table 超過 10 張回錯誤", !!REGISTRY.get("compare_table").run({ ids: X.products.slice(0, 11).map((p) => p.id) }).error);
  const sp = REGISTRY.get("similar_products").run({ base: self.id, same: ["line", "cur"] });
  check("CP10 similar_products 回商品編號與條件", sp.ids && sp.ids[0] === self.id && sp.criteria === "同險種、同幣別" && sp.refs.length === sp.ids.length);
  const ua = REGISTRY.get("ui_action").run({ action: "open_compare", ids: sr.ids.slice(0, 3) });
  check("CP10 ui_action 只回傳動作描述（ui_action 欄位），不改資料", ua.ui_action && ua.ui_action.action === "open_compare" && ua.ui_action.ids.length === 3);
  check("CP10 ui_action 拒絕不認得的動作與不存在的商品", !!REGISTRY.get("ui_action").run({ action: "open_compare", ids: ["NOPE", "NOPE2"] }).error);
  const { loadAll } = await import("../api/_agent/skills.js");
  const { skills, errors } = loadAll();
  check("CP10 skill operate 載入成功（工具都註冊過、輸出格式存在）", skills.has("operate") && !errors.length, JSON.stringify(errors));
  check("CP10 小助手（operate）不操作網站：沒有 ui_action（F173，2026-12-20）", !skills.get("operate").tools.includes("ui_action"));
}

// ---------- CP11 小助手只回答問題（F173，2026-12-20：規則解析、開比較表、匯出、換頁全部拿掉） ----------
{
  const ajs = readFileSync(resolve(ROOT, "js/assistant.js"), "utf8");
  check("CP11 小助手只回答問題：每一句都交給 agent（skill operate，帶畫面與前面的問答），程式裡沒有規則解析，也不呼叫任何改畫面的動作",
    /skill: "operate"/.test(ajs) && /history/.test(ajs) && !/AssistantParse|function parse\(|function run\(|function apply\(|openCompare|doExport/.test(ajs)
    && !/ctl\(\)\.(open|add|remove|focus|onlyDiff|projection|exportAs|openFunds)\(|R\.go\(|R\.setFontSize|R\.openWorkbench/.test(ajs));
}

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

// 共用核心吃 docs：有條款附表的用條款、沒有的是條款未載明；格子帶 doc／page／url#page／excerpt
const DOCS = { clauses: {
  A1: { url: P[0].src, status: "ok", surrender: { kind: "table", page: 6, rates: [6, 5, 4, 0, 0, 0, 0, 0, 0, 0], excerpt: "保單年度 解約費用率\n1 6%" }, pageOf: { withdrawal: 4, surrender_schedule: 6 } },
  A3: { url: P[2].src, status: "ok", surrender: { kind: "none", page: 5, rates: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], excerpt: "1.解約費用 無。" }, pageOf: {} },
  A2: { url: P[1].src, status: "ok", surrender: { kind: "unparsed", page: 7, rates: null, excerpt: "A／B 型" }, pageOf: {} } },
  prospectus: { A2: { url: "https://example.com/A2_instruction.pdf", status: "ok", pageOf: { withdrawal: 9, front_fee: 3 } }, A6: { url: "https://example.com/A6.pdf", status: "error", pageOf: { withdrawal: 2 } } } };
const td = CC.build(P, ["A1", "A2", "A3", "A6"], { meta: META, docs: DOCS });
const ss = row(td, "surrender_schedule").cells;
check("CP12 有條款附表：逐年費率用條款，連到附表那頁、帶原文", ss.A1.display === "第 1 年 6%，收 3 年" && ss.A1.cells.every((c) => c.source.kind === "clause") && ss.A1.source.page === 6 && ss.A1.source.url === P[0].src + "#page=6" && ss.A1.source.doc === "clause" && /解約費用率/.test(ss.A1.source.excerpt));
check("CP12 解析不確定（unparsed）的不猜：條款未載明，不連 PDF", ss.A2.missing && ss.A2.value === null && ss.A2.display === "條款未載明" && !ss.A2.cells);
check("CP12 條款寫「無」：逐年 0，來源是條款", ss.A3.display === "無" && ss.A3.value.every((v) => v === 0) && ss.A3.source.kind === "clause" && ss.A3.source.page === 5);
const wd = row(td, "withdrawal").cells;
check("CP12 條文頁碼：條款優先，沒有就用說明書（status ok 才用），都沒有開條款第 1 頁", wd.A1.source.url === P[0].src + "#page=4" && wd.A1.source.doc === "clause"
  && wd.A2.source.url === "https://example.com/A2_instruction.pdf#page=9" && wd.A2.source.doc === "prospectus" && wd.A2.source.page === 9
  && wd.A6.source.url === P[5].src && wd.A6.source.page == null);
check("CP12 欄頭的條款、說明書網址（說明書 status 不是 ok 就沒有）", td.products.find((p) => p.id === "A2").docs.prospectus === "https://example.com/A2_instruction.pdf" && td.products.find((p) => p.id === "A6").docs.prospectus === null && td.products.find((p) => p.id === "A1").docs.clause === P[0].src);
{
  const NS = P.map((p) => (p.id === "A2" ? Object.assign({}, p, { src: null }) : p)), REG = { A1: "https://ins-info.ib.gov.tw/a1", A2: "https://ins-info.ib.gov.tw/a2" };
  const d = (docs) => Object.fromEntries(CC.build(NS, ["A1", "A2"], { meta: META, docs }).products.map((p) => [p.id, p.docs]));
  const a = d({ registry: REG }), b = d({});
  const pdf = d({ registry: REG, registryPdf: { A1: "data/clauses/insinfo/A1.pdf", A2: "data/clauses/insinfo/A2.pdf" } });
  check("CP22 有觀測站條款 PDF 就直接開 PDF；有官網條款的不受影響", pdf.A2.registry === "data/clauses/insinfo/A2.pdf" && pdf.A1.registry === null && pdf.A1.clause === P[0].src);
  check("CP22 沒有條款 PDF 的商品不連到觀測站網頁（F89）；有官網條款的維持官網", a.A1.clause === P[0].src && a.A1.registry === null && a.A2.clause === null && a.A2.registry === null && b.A2.registry === null);
}
check("CP12 沒有 docs 時：解約費率是條款未載明（不模擬）", row(CC.build(P, ["A1", "A2"], { meta: META }), "surrender_schedule").cells.A1.missing);
check("CP12 source 物件不共用：改一格的頁碼不影響別列", row(td, "company").cells.A1.source !== ss.A1.source && row(td, "company").cells.A1.source.page !== 6);

// data/clauses/clauses.json（tools/extract_clauses.mjs 產生）：解析出的表第 1 年都等於爬蟲記的上限，逐年費率完整
let CL = null; try { CL = JSON.parse(readFileSync(resolve(ROOT, "data/clauses/clauses.json"), "utf8")); } catch (e) { /* 還沒產生 */ }
if (!CL) check("CP12 data/clauses/clauses.json 存在", false, "執行 node tools/extract_clauses.mjs");
else {
  const real = new Map(ALLP.map((p) => [p.id, p]));
  const tabs = Object.entries(CL).filter(([k, v]) => k !== "_meta" && v.surrender && (v.surrender.kind === "table" || v.surrender.kind === "none"));
  check("CP12 clauses.json：每張表 10 年都有數字、第 1 年等於爬蟲的上限、「無」的商品爬蟲沒有記上限", tabs.length > 200 && tabs.every(([id, v]) => v.surrender.rates.length === 10 && v.surrender.rates.every((x) => typeof x === "number")
    && (v.surrender.kind === "none" ? !(real.get(id).surrMax > 0) : FIXED.some((f) => f.id === id && f.field === "src") ? real.get(id).surrMax == null : Math.abs(v.surrender.rates[0] - real.get(id).surrMax) < 1e-9) && v.surrender.page > 0), String(tabs.length));
  const tr = CC.build(X.products, ["P400", "P528"], { meta: X.meta, docs: { clauses: CL } });
  if (tools.REGISTRY) { const ag = tools.REGISTRY.get("compare_table").run({ ids: ["P400", "P528"] });
    check("CP12 agent 的 compare_table 也用條款附表（跟網頁同一份數字）", ag.table && /^第 1 年 7\.5%，收 3 年（逐年：/.test(ag.table.rows.find((r) => r.field === "解約費率").values.P400), JSON.stringify(ag.table && ag.table.rows.find((r) => r.field === "解約費率"))); }
  check("CP12 真資料：法巴 P400 解約費用收 3 年（條款第 6 頁）", row(tr, "surrender_schedule").cells.P400.display === "第 1 年 7.5%，收 3 年" && row(tr, "surrender_schedule").cells.P400.source.page === 6);
}

// ---------- CP14 投資標的找同類（沒給條件：同資產類別＋同風險等級，spec 47） ----------
{
  const fa = CC.similarFunds({ base: "T06" }), F = new Map(CC.FUNDS.map((f) => [f.id, f]));
  check("CP14 投資標的：同資產類別＋同風險等級，基準排第一", fa.ids[0] === "T06" && fa.ids.length >= 2 && fa.ids.every((id) => F.get(id).asset === "股票" && F.get(id).risk === 4) && fa.rule.text === "同資產類別、同風險等級", JSON.stringify(fa));
  check("CP14 投資標的：沒給基準、基準不存在時回清楚的錯誤", throws(() => CC.similarFunds({})).code === "bad_request" && throws(() => CC.similarFunds({ base: "T99" })).code === "not_found");
  if (tools.REGISTRY) { const ag = tools.REGISTRY.get("similar_products").run({ base: "T06" }), at = tools.REGISTRY.get("compare_table").run({ ids: ["T01", "T06"], kind: "funds" });
    check("CP14 agent 的 similar_products、compare_table 不再回模擬標的（F113 停用）", ag.error && !ag.ids && at.error && !at.table, JSON.stringify(ag)); }
}

// ---------- CP17 相似商品工作台（F72）：勾屬性、agent 讀條款、程式查證 ----------
{
  const docs = { clauses: CL }, A = (id) => CC.attrList(X.products, { base: id, docs }), ids = (o) => CC.sameAs(X.products, { docs, ...o }), by = new Map(X.products.map((p) => [p.id, p]));
  // 基準沒資料的例子原本用 P400；F148 起 P400 對到中信的清單、有上架銀行，改用國泰 P538（沒有銀行清單列它）
  check("CP17 勾選項目帶基準的值；基準沒資料的不能勾", A("P400").find((a) => a.key === "line").value === "投資型" && A("P538").find((a) => a.key === "banks").available === false && A("P400").find((a) => a.key === "banks").available === true);
  check("CP17 沒有逐年表的解約費用年限（依繳費次數）不給勾", A("P634").find((a) => a.key === "surrender").available === false);
  const one = ids({ base: "P400", same: ["line", "cur"] }), two = ids({ base: "P400", same: ["line", "cur", "surrender"] });
  check("CP17 勾愈多愈少、每一張都符合、不含基準", two.total > 0 && two.total < one.total && two.ids.every((id) => one.ids.includes(id)) && one.ids.every((id) => id !== "P400" && by.get(id).line === "inv" && CC.curClass(by.get(id).cur) === "FX"), `${one.total} ${two.total}`);
  check("CP17 建議先選的最多 7 張、每家最多 3 張", one.picked.length === 7 && Object.values(one.picked.reduce((o, id) => (o[by.get(id).co] = (o[by.get(id).co] || 0) + 1, o), {})).every((n) => n <= 3));
  check("CP17 每個能勾的屬性都查得動；不認得的屬性、基準沒資料的屬性回清楚的錯誤", A("P528").filter((a) => a.available).every((a) => ids({ base: "P528", same: [a.key] }).total >= 0) && throws(() => ids({ base: "P400", same: ["nope"] })).code === "bad_request" && throws(() => ids({ base: "P538", same: ["banks"] })).code === "bad_request");
  {   // 勾選項目用比較表同一份資料（compare-fields.json），照比較表分組
    const full = { clauses: CL, fields: JSON.parse(readFileSync(resolve(ROOT, "data/compare-fields.json"), "utf8")) }, L = (id) => CC.attrList(X.products, { base: id, docs: full }).filter((a) => a.available), v = (id, k) => (L(id).find((a) => a.key === k) || {}).value;
    const avg = (line) => { const ps = X.products.filter((p) => p.line === line); return ps.reduce((n, p) => n + L(p.id).length, 0) / ps.length; };
    check("CP17 勾選項目夠用：投資型平均 18 個以上，分紅、美元利變 10 個以上", avg("inv") >= 18 && avg("par") >= 10 && avg("usd") >= 10, [avg("inv"), avg("par"), avg("usd")].map((n) => n.toFixed(1)).join(" "));
    const gs = CC.attrList(X.products, { base: "P400", docs: full }).map((a) => a.group);
    check("CP17 每個項目都有分組，同一組排在一起，key 不重複", gs.every(Boolean) && gs.filter((g, i) => g !== gs[i - 1]).length === new Set(gs).size && new Set(CC.ATTR_KEYS.map((a) => a.key)).size === CC.ATTR_KEYS.length);
    const off = X.products.filter((p) => { const f = full.fields[p.id] || {}; return (f.min_guarantee && v(p.id, "min_guar") !== (f.min_guarantee.display === "未提供" ? "無" : "有")) || (f.bonus && v(p.id, "bonus") !== (f.bonus.display === "未提供" ? "無" : "有")); });
    check("CP17 最低身故保證、加值給付跟比較表的格子一致", !off.length, off.slice(0, 5).map((p) => p.id).join());
    const fee = CC.sameAs(X.products, { base: "P400", same: ["line", "account_fee", "loan_ratio"], docs: full });
    check("CP17 費用與借款成數篩得準", fee.total > 0 && fee.ids.every((id) => v(id, "account_fee") === v("P400", "account_fee") && v(id, "loan_ratio") === v("P400", "loan_ratio")), String(fee.total));
    const par = X.products.filter((p) => p.line === "par" && /、/.test(v(p.id, "pay_term") || ""))[0], pt = CC.sameAs(X.products, { base: par.id, same: ["pay_term"], docs: full }), want = v(par.id, "pay_term").split("、");
    check("CP17 一張有好幾種繳費年期時，有一種一樣就算", pt.total > 0 && pt.ids.every((id) => v(id, "pay_term").split("、").some((x) => want.includes(x))), `${par.id} ${pt.total}`);
    if (tools.REGISTRY) { const lc = tools.REGISTRY.get("list_candidates"), r = lc.run({ limit: 50 }), r2 = lc.run({ limit: 50, offset: r.next_offset });
      check("CP17 list_candidates 的結果不超過上限，接得到下一批", JSON.stringify(r).length < lc.maxChars && r.products.length > 0 && r.next_offset === r.products.length && r2.products[0].id !== r.products[0].id, `${JSON.stringify(r).length} ${r.products.length}`); }
  }
  const fs = CC.sameAs(null, { kind: "funds", base: "T06", same: ["asset", "risk"] });
  check("CP17 投資標的也能勾屬性", JSON.stringify(fs.ids) === JSON.stringify(["T08", "T09", "T11"]) && CC.attrList(null, { kind: "funds", base: "T06" }).every((a) => a.available));

  const cl = await import("../api/_agent/clauses.js"), sim = await import("../api/_agent/similar.js"), { REGISTRY } = tools;
  check("CP17 條款全文：沒有官網條款的用觀測站的條款 PDF，每張都有（P583 不收錄、P797 用銀行的條款，F114）", X.products.filter((p) => !cl.hasText(p.id)).map((p) => p.id).join() === "" && cl.hasText("P576") && cl.hasText("P709"), X.products.filter((p) => !cl.hasText(p.id)).map((p) => p.id).join());
  check("CP17 條款全文：每張解析得出條款的商品都有，頁數跟 clauses.json 一樣", Object.entries(CL).filter(([k, v]) => k !== "_meta" && v.status === "ok").every(([id, v]) => cl.hasText(id) && cl.doc(id).starts.length === v.pages));
  const art = REGISTRY.get("read_clause").run({ id: "P528", article: "部分提領" });
  check("CP17 read_clause：條文目錄、用標題關鍵字讀一條、讀一頁", REGISTRY.get("read_clause").run({ id: "P400" }).articles.length === 38 && /申請部分提領/.test(art.text) && art.article.startsWith("第二十一條") && REGISTRY.get("read_clause").run({ id: "P400", page: 6 }).total_pages === 7 && !!REGISTRY.get("read_clause").run({ id: "P400", page: 99 }).error);
  const pre = sim.prepare({ base: "P400", same: ["line", "cur"], text: "身故時保證拿回所繳保費" }), S = (a) => REGISTRY.get("search_clauses").run(a, pre.ctx);
  const hit = S({ terms: ["保證最低身故|保證身故"], chars: 300 });
  const idsOf = (r) => r.passages.flatMap((x) => Object.values(x.products).flat()), texts = hit.passages.map((x) => cl.squash(x.text));
  check("CP17 search_clauses：只在勾選後的範圍找（加上基準），帶條號，PDF 換行切開的詞也找得到", hit.total > 0 && idsOf(hit).every((id) => id === "P400" || one.ids.includes(id)) && hit.passages.some((x) => /第.+條/.test(x.article || "")) && !!S({ terms: ["保證"], ids: ["P683"] }).error, JSON.stringify(hit).slice(0, 200));
  check("CP17 search_clauses：一樣的段落合併，每張商品都還在，而且那段話真的在它的條款裡", new Set(texts).size === texts.length && new Set(idsOf(hit)).size === hit.total && hit.passages.every((x) => Object.values(x.products).flat().every((id) => cl.doc(id).sq.includes(cl.squash(x.text)))));
  {   // 用比較表欄位篩（api/_agent/fields.js）
    const F = await import("../api/_agent/fields.js"), all = sim.prepare({ base: "P400", same: ["line"], text: "借款最多" }), C = (a) => REGISTRY.get("list_candidates").run(a, all.ctx), v = (id, k) => F.valuesOf(id)[k];
    const top = C({ where: [{ field: "loan_ratio", best: "high" }], not_companies: ["cardif"], limit: 50 }), want = all.ctx.scope.filter((id) => by.get(id).co !== "cardif" && v(id, "loan_ratio") === "最高 60%");
    check("CP17 欄位篩選：借款成數最高、不要自家，一張都不多不少", want.length > 0 && JSON.stringify(top.products.map((p) => p.id).sort()) === JSON.stringify(want.sort()), `${top.total} ${want.length}`);
    const two = C({ where: [{ field: "surrender", is: ["不收"] }, { field: "cur", is: ["外幣"] }], limit: 50 });
    check("CP17 欄位篩選：多個條件都要符合；沒資料的另外列、不混進來", two.total > 0 && two.products.every((p) => v(p.id, "surrender") === "不收" && v(p.id, "cur") === "外幣") && C({ where: [{ field: "loan_ratio", not: ["最高 20%"] }] }).no_data.total === all.ctx.scope.filter((id) => v(id, "loan_ratio") == null).length);
    check("CP17 欄位篩選：寫錯欄位或值回錯誤並列出可以用的；最低保費幣別不同，不能比大小", /沒有欄位/.test(C({ where: [{ field: "nope", best: "high" }] }).error) && /最高 60%/.test(C({ where: [{ field: "loan_ratio", is: ["70%"] }] }).error) && !!C({ where: [{ field: "min_amount", best: "low" }] }).error);
    check("CP17 欄位總表在第一則訊息裡，需求先檢索好；「不要國泰」不會變成只找國泰", /loan_ratio 保單借款成數：.*最高 60%（\d+）/.test(all.request) && all.prefetch[0].tool === "search_docs" && !/國泰/.test(JSON.stringify(sim.prepare({ base: "P400", text: "借款最多，不要國泰" }).prefetch)));
    const out = all.finish({ understood: "x", criteria: { where: [{ field: "loan_ratio", best: "high" }] }, picks: [{ id: want[0], reason: "x" }, { id: "P572", reason: "x" }], rows: [] }, "");
    check("CP17 AI 挑的不符合自己說的條件：程式拿掉（50% 混進 60%）", v("P572", "loan_ratio") === "最高 50%" && out.result.picks.map((p) => p.id).join() === want[0] && out.check.dropped.join() === "P572" && out.check.ok);
  }
  check("CP17 search_clauses：結果不會超過交給模型的上限", JSON.stringify(REGISTRY.get("search_clauses").run({ terms: ["保險費"], per: 4, chars: 600 })).length <= REGISTRY.get("search_clauses").maxChars);
  check("CP17 查證原文：換行、空白、全形不影響；改一個字就不算；太短不算", cl.findQuote("P528", "要保人申請部分提領時，按下列方式處理").page > 0 && cl.findQuote("P528", "要保人申請部份提領時，按下列方式辦理") === null && cl.findQuote("P528", "要保人") === null && cl.findQuote("P9999", "要保人申請部分提領時") === null);
  check("CP17 數字查證：國字等於阿拉伯數字", JSON.stringify(sim.numsOf("百分之八十、九十%、2萬元、壹佰元、零點零八")) === JSON.stringify([80, 20000, 90, 100, 0.08]), JSON.stringify(sim.numsOf("百分之八十、九十%、2萬元、壹佰元、零點零八")));
  check("CP17 數字查證：「一一○歲」的圈是零", sim.numsOf("到達一一○歲為止").join() === "110" && sim.numsOf("二十%").join() === "20");
  const q80 = "要保人繳交之保險費依總額 之八十%", r1 = pre.finish({ understood: "保證身故金", picks: [{ id: "P555", reason: "保證保費的 80%", quote: q80 }, { id: "P572", reason: "保證 87.5%", quote: "條款沒有寫這句話喔" }, { id: "P683", reason: "範圍外" }, { id: "P400", reason: "基準" }, { id: "P555", reason: "重複" }],
    rows: [{ label: "保證身故給付", terms: ["保證最低|保證身故"], cells: [{ id: "P400", value: null }, { id: "P555", value: "保費的 80%", quote: q80 }, { id: "P572", value: "保費的 95%", quote: "要保人繳交之保險費總額" }] }, { label: "編的", cells: [{ id: "P555", value: "有", quote: "這是模型自己編出來的條文" }] }] }, "");
  check("CP17 範圍外、基準、重複的不收；原文查得到的留下並帶頁碼", r1.result.picks.map((x) => x.id).join() === "P555,P572" && r1.result.picks[0].page === 2 && r1.check.flagged.some((f) => f.id === "P683"), JSON.stringify(r1));
  check("CP17 編的原文拿掉、理由的數字查不到要標出來", !r1.result.picks[1].quote && r1.result.picks[1].number_unverified === true && !r1.result.picks[0].number_unverified);
  const c1 = r1.result.rows[0].cells;
  check("CP17 並排比較：條款沒寫、數字對得上、數字不在原文裡（改成見條款）；整列都查不到的不放", r1.result.rows.length === 1 && c1.P400.status === "absent" && c1.P555.status === "ok" && c1.P572.status === "see" && !c1.P572.value && c1.P572.page > 0, JSON.stringify(c1));
  const none = (terms, value, label = "復效") => pre.finish({ understood: "x", picks: [{ id: "P555", reason: "x" }], rows: [{ label, terms, cells: [{ id: "P400", value }, { id: "P555", value: "有", quote: q80 }] }] }, "").result.rows[0].cells.P400.status;
  check("CP17 「條款沒寫」要查證：全文找得到、或沒給找法 → 未能查證；寫「無」也一樣", none(["復效|恢復"], null) === "unverified" && none(undefined, null) === "unverified" && none(["復效|恢復"], "無") === "unverified" && none(["保證最低"], "無", "保證身故給付") === "absent");
  const back = sim.prepare({ base: "P412", same: ["line"], text: "自動撥回" }).finish({ understood: "x", picks: [{ id: "P545", reason: "x" }], rows: [{ label: "自動撥回機制", terms: ["自動分期投資"], cells: [{ id: "P412", value: null }, { id: "P545", value: "有", quote: "投資標的之收益分配或撥回資產" }] }] }, "").result.rows[0];
  check("CP17 「條款沒寫」：模型給的找法太窄時，列名的關鍵詞（撥回）找得到就不算沒寫", back && back.cells.P412.status === "unverified" && sim.labelTerms("自動撥回機制").join() === "撥回" && sim.labelTerms("保證身故給付").join() === "保證身故", JSON.stringify(back));
  check("CP17 read_clause：條號加標題整串也讀得到", REGISTRY.get("read_clause").run({ id: "P528", article: "第二十一條 申請部分提領的辦法" }).article.startsWith("第二十一條"));
  const b0 = CC.build(X.products, ["P400", "P555", "P572", "P683"], { meta: X.meta, docs }), bx = CC.withExtra(b0, r1.result), g = bx.groups[0], v = g.rows[0].cells;
  check("CP17 比較表多一組「AI 讀條款」：放第一組、來源類別是 AI、點得開原文與頁碼、原本的表不變", g.id === "ai" && v.P555.display === "保費的 80%" && v.P555.source.kind === "ai" && v.P555.source.excerpt === q80 && /#page=2$/.test(v.P555.source.url) && v.P400.display === "條款未載明" && v.P572.display === "見條款" && v.P683.display === "未比對" && b0.groups[0].id !== "ai" && bx.source_kinds.some((k) => k.kind === "ai") && CC.withExtra(b0, null) === b0);
  const ex = CC.exportSheets(bx);
  check("CP17 匯出帶 AI 讀條款的欄位與原文", ex[0].rows.some((r) => r[0] === "保證身故給付" && r.includes("保費的 80%")) && ex.find((s) => s.name === "每格出處").rows.some((r) => r.some((c) => c && String(c.v).includes(q80))) && ex.find((s) => s.name === "說明").rows.some((r) => r[0] === "AI 讀條款"));
  check("CP17 輸入檢查：沒打字、太長、沒有基準、勾不存在的屬性都擋", [{ base: "P400", text: " " }, { base: "P400", text: "長".repeat(1001) }, { text: "x" }, { base: "P400", same: ["x"], text: "x" }, { base: "P0", text: "x" }].every((i) => throws(() => sim.prepare(i))));

  // 整條路：假模型照 skill 走（搜尋 → 回 JSON），範圍與查證都經過執行迴圈
  const { runAgent } = await import("../api/_agent/loop.js"), seen = [], ans = (o) => ({ text: typeof o === "string" ? o : JSON.stringify(o), toolCalls: [], usage: { in: 1, out: 1 }, provider: "fake", model: "m" });
  const good = { understood: "保證身故金", picks: [{ id: "P555", reason: "保證保費的 80%", quote: q80 }], rows: [] };
  const play = (steps) => { let n = 0; return async (o) => { seen.push(o); return steps[Math.min(n++, steps.length - 1)]; }; };
  let o = await runAgent({ ...pre, skill: "similar", complete: play([{ text: "", toolCalls: [{ id: "1", name: "search_clauses", args: { terms: ["保證最低身故"] } }, { id: "2", name: "read_clause", args: { id: "P683" } }], usage: { in: 1, out: 1 }, provider: "fake", model: "m" }, ans(good)]) });
  check("CP17 skill similar 整條路：工具只在範圍內、結果查證過", o.output === "similar" && o.result.picks[0].page === 2 && o.verify.ok && !o.steps.find((x) => x.tool === "search_clauses").error && /不在候選範圍/.test(o.steps.find((x) => x.tool === "read_clause").error || ""), JSON.stringify(o.steps));
  check("CP17 第一則訊息有基準、勾選、需求、候選、欄位總表與先檢索好的段落", /P400/.test(seen[0].messages[1].content) && /同險種、同幣別/.test(seen[0].messages[1].content) && /身故時保證拿回所繳保費/.test(seen[0].messages[1].content) && /\nP\d+｜.+｜.+條款/.test(seen[0].messages[1].content) && /欄位總表/.test(seen[0].messages[1].content) && /<data source="tool:search_docs">/.test(seen[0].messages[1].content));
  o = await runAgent({ ...pre, skill: "similar", complete: play([ans("我找到了"), ans(good)]) });
  check("CP17 模型沒回 JSON：請它重寫一次", o.result.picks.length === 1 && !o.result.failed);
  o = await runAgent({ ...pre, skill: "similar", complete: play([ans("我找到了")]) });
  check("CP17 重寫還是不對：回 failed，不把沒查證的內容交給畫面", o.result.failed === true && !o.result.picks.length);
  const badq = { ...good, picks: [{ ...good.picks[0], quote: "這是模型自己編出來的條文" }] };
  seen.length = 0; o = await runAgent({ ...pre, skill: "similar", complete: play([ans(badq), ans(good)]) });
  {   // 2026-12-14 評審模擬題抓到的：年金的身故保證提領後按比例減，壽險是扣實際金額
    const t0 = "身故要保本，但客戶中途提領以後，保證的金額只扣掉實際領走的錢，不要按比例縮水", p9 = sim.prepare({ base: "P409", same: ["line", "cur"], text: t0 });
    check("CP17 「不要按比例縮水」「扣掉實際領走的錢」是需求，檢索前不會被刪掉", p9.prefetch[0].args.queries[0] === t0);
    const r9 = p9.finish({ understood: "x", picks: [{ id: "P529", reason: "提領多少扣多少" }, { id: "P538", reason: "按比例減，與需求不同" }], rows: [{ label: "提領後保額", terms: ["保險金扣除額"], cells: [{ id: "P409", value: null }, { id: "P529", value: "扣總提領", quote: "總繳保險費扣除總部分提領金額後之餘額" }] }] }, "");
    check("CP17 條款有寫「提領」時，不會說「條款未載明」，並找得到該抄的那一段", r9.result.rows[0].cells.P409.status === "unverified" && /應按\s*下列比例減少/.test(r9.hints().replace(/\n/g, "")));
    check("CP17 AI 自己都說與需求不同的商品不放進來", r9.result.picks.map((p) => p.id).join() === "P529" && r9.check.dropped.join() === "P538");
    const A = "總繳保險費扣除總部分提領金額後之餘額。", B = "本契約累積所繳保險費扣除累積部分提領保單帳戶價值後,再扣除保單帳戶價值之餘額。", C = "累積所繳保險費扣除累積部分提領金額後之餘額。";
    const miss = (l) => p9.finish({ understood: "x", picks: l.map(([id, quote]) => ({ id, reason: "r", quote })), rows: [] }, "").check.missed || [];
    check("CP17 有沒有漏：符合的超過 9 張時本來就只挑一部分，不提醒", !miss([["P541", A], ["P529", A], ["P532", A], ["P596", C], ["P600", C], ["P608", C], ["P673", B]]).length);
    check("CP17 有沒有漏：寫法一樣、合起來不超過 9 張的才提醒", miss([["P541", A], ["P596", C]]).sort().join() === "P600,P608");
  }
  {   // 2026-12-15 題庫外試題：分批進場，凱基 4 張寫法一樣，AI 只列 2 張
    const t1 = "客戶一次拿一大筆錢進來，但怕買在高點，想先放在穩健的標的，再每個月自動分批轉進股票型。不要自家商品", p1 = sim.prepare({ base: "P429", same: ["line"], text: t1 });
    const q616 = "自動轉換機制:係依第十七條第一項第一款及第十八條約定,於每一保單週月日按要保人指定之自動轉換金額,自母標的轉換至其指定子標的之轉換機制。";
    const r1 = p1.finish({ understood: "x", picks: [{ id: "P616", reason: "每月自動轉換", quote: q616 }, { id: "P633", reason: "每月自動轉換", quote: "自動轉換機制不收取投資標的轉換費用。" }], rows: [] }, "");
    check("CP17 有沒有漏：條號不同、其他一字不差的也算同樣寫法，交給模型補並附原文", (r1.check.missed || []).sort().join() === "P623,P624" && r1.check.flagged.every((f) => f.missed) && /\[P623\][\s\S]*自母標的轉換至其指定子標的/.test(r1.hints()), JSON.stringify(r1.check));
    check("CP17 有沒有漏：「不要自家商品」時不會補法巴的", sim.companyLimits(t1).not.has("cardif") && !sim.missedFor([{ id: "P427", quote: "自動分期投資機制:係指要保人與本公司約定,於每保單週月日自靜態標的轉換至動態標的之投資標的轉換機制。" }], { scope: p1.ctx.scope, base: "P429", ask: t1 }).length
      && sim.missedFor([{ id: "P427", quote: "自動分期投資機制:係指要保人與本公司約定,於每保單週月日自靜態標的轉換至動態標的之投資標的轉換機制。" }], { scope: p1.ctx.scope, base: "P429", ask: "每個月自動分批轉進股票型" }).length >= 2);
    let n = 0; const fixed = { understood: "x", picks: ["P616", "P623", "P624", "P633"].map((id) => ({ id, reason: "每月自動轉換", quote: id === "P633" ? "自動轉換機制不收取投資標的轉換費用。" : "於每一保單週月日按要保人指定之自動轉換金額" })), rows: [] };
    const o1 = await runAgent({ ...p1, prefetch: [], skill: "similar", complete: async (o) => ({ text: JSON.stringify(n++ ? fixed : { ...fixed, picks: [fixed.picks[0], fixed.picks[3]] }), toolCalls: [], usage: { in: 1, out: 1 }, provider: "t", model: "t" }) });
    check("CP17 有沒有漏：模型補上後用補過的答案", n === 2 && o1.result.picks.length === 4 && o1.verify.ok, JSON.stringify(o1.verify));
  }
  {   // 並排的格子沒過：程式把那張商品的原文找出來附給模型，只送短的內容
    const row = (quote) => ({ ...good, rows: [{ label: "保證身故給付", terms: ["保證最低|保證身故"], cells: [{ id: "P555", value: "保費的 80%", quote }] }] });
    const before = seen.length, r = await runAgent({ ...pre, skill: "similar", complete: play([ans(row("這是模型自己編出來的條文")), ans(row(q80))]) }), m = seen.at(-1).messages;
    check("CP17 修正時附上程式找到的條款原文，不重送全部工具結果", seen.length === before + 2 && m.length === 4 && /\[P555/.test(m.at(-1).content) && /八十%/.test(m.at(-1).content) && r.result.rows[0].cells.P555.status === "ok" && r.verify.ok, m.at(-1).content.slice(0, 300));
  }
  seen.length = 0; o = await runAgent({ ...pre, skill: "similar", complete: play([ans(badq), ans(good)]) });
  check("CP17 查證沒過：告訴模型哪裡不對、修正一次再查證", seen.length === 2 && /引用的原文不在條款裡/.test(seen[1].messages.at(-1).content) && o.result.picks[0].page === 2 && o.verify.ok);
  seen.length = 0; o = await runAgent({ ...pre, skill: "similar", complete: play([ans(badq)]) });
  check("CP17 修正後還是沒過：只修一次，沒查到的原文不給畫面", seen.length === 2 && !o.result.picks[0].quote && !o.verify.ok);
  const { POST } = await import("../api/agent.js"); process.env.OLLAMA_API_KEY = "x"; delete process.env.ACCESS_CODE;
  const post = (b) => POST(new Request("http://x/api/agent", { method: "POST", body: JSON.stringify(b) }));
  check("CP17 /api/agent：input 不對回 400", (await post({ skill: "similar", input: { base: "P400" } })).status === 400 && (await post({ skill: "similar" })).status === 400);
  delete process.env.OLLAMA_API_KEY;
  const vj = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));
  check("CP17 條款全文隨 api/agent.js 部署", /data\/clauses\/text\.json\.br/.test(vj.functions["api/agent.js"].includeFiles));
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
    check("CP13 沒有逐年表的商品：條款未載明，不帶螢光底", row(tm, "surrender_schedule").cells.P634.missing && !row(tm, "surrender_schedule").cells.P634.source.hl);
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

  // 後收兩列（back_fee、back_fee_fixed）停用，拆成「帳戶管理費」「保單維護費」（F76）；解析器跟 clauses.json 的測試留著
  const R10 = [0.0167, 0.0167, 0, 0, 0, 0, 0, 0, 0, 0], AF = { A1: { account_fee: { rates: R10, value: 0.0167, unit: "%", display: "0.0167%／月，收 2 年", doc: "clause", page: 6 }, maint_fee: { value: 100, display: "NT$100／月，滿 300 萬免收", doc: "clause", page: 6 } }, A3: { account_fee: { rates: Array(10).fill(0), value: 0, display: "無", doc: "clause", page: 5 } } };
  const tb = CC.build(P, ["A1", "A3", "A4"], { meta: META, docs: { fields: AF } }), b = row(tb, "account_fee").cells, x = row(tb, "maint_fee").cells;
  check("CP15 帳戶管理費：每月費率台幣也取 4 位（0.0167% 不會變 0.02%），原始值不變、點格子有頁碼", b.A1.display === "0.0167%／月，收 2 年" && b.A1.cells[0].display === "0.0167%" && J(b.A1.value) === J(R10) && b.A1.cells[0].rounding.digits === 4 && /#page=6$/.test(b.A1.source.url));
  check("CP15 文件寫「無」跟沒有資料分開；管理費不混進保費費用", b.A3.display === "無" && !b.A3.missing && b.A4.missing && x.A3.missing && x.A1.display === "NT$100／月，滿 300 萬免收" && row(tb, "front_fee").cells.A1.value === 2.345);
  if (CL) {
    const ad = Object.entries(CL).filter(([k, v]) => k !== "_meta" && v.admin), by = (k) => ad.filter(([, v]) => v.admin.kind === k);
    check("CP15 clauses.json：每張表 10 年都有數字、每月不超過 0.5%、不會愈收愈高、有原文與螢光底", by("table").length > 120 && by("table").every(([, { admin: a }]) => a.rates.length === 10 && a.rates.every((v, i) => v >= 0 && v <= 0.5 && (!i || v <= a.rates[i - 1])) && a.rates[0] > 0 && a.excerpt && a.hl.length), String(by("table").length));
    check("CP15 clauses.json：只有定額的都有金額；讀不出來的不到 5%", by("fixed").every(([, { admin: a }]) => a.fixed.amounts.length && a.fixed.amounts.every(([c, n]) => c && n > 0)) && by("unparsed").length < ad.length * 0.05);
    const FL = JSON.parse(readFileSync(resolve(ROOT, "data/compare-fields.json"), "utf8")), two = by("table").filter(([id, v]) => !v.admin.tiered && FL[id] && FL[id].account_fee && FL[id].account_fee.rates);
    const off = two.filter(([id, v]) => J(v.admin.rates) !== J(FL[id].account_fee.rates)).map(([id]) => id);
    check("CP15 真資料：帳戶管理費逐年值跟 clauses.json 另一支解析程式讀到的一樣", two.length > 80 && !off.length, two.length + " " + off.join());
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
    const ids = Object.keys(Q).filter((k) => k !== "_meta"), all = ids.flatMap((id) => Object.entries(Q[id]).map(([k, q]) => ({ id, k, q }))), byId = Object.fromEntries(ALLP.map((p) => [p.id, p]));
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

// ---------- CP26 條款原文的螢光筆只畫數字與關鍵詞（F80） ----------
{
  const { numbers, cn, findMarks, rectsOf, pickText, flat } = await import("./marks.mjs"); await import("../js/pen.js");
  const PEN = globalThis.PEN, pick = (k, f, t, o) => pickText(t, findMarks(k, f, t, o).main).join("|"), J = (f) => JSON.parse(readFileSync(resolve(ROOT, f), "utf8"));
  check("CP26 中文數字：二十、一一○、一點七五、一百一十一、伍佰", cn("二十") === 20 && cn("一一○") === 110 && cn("一點七五") === 1.75 && cn("一百一十一") === 111 && cn("伍佰") === 500);
  check("CP26 數字帶單位；「1 6.8%」不會黏成 16.8%", numbers(flat("保單年度\n1 6.8%").t).some((x) => x.v === 6.8 && x.u === "%") && numbers("百分之二十")[0].u === "%" && numbers("第六保單週年")[0].u === "年");
  check("CP26 只畫那個數字，不畫整句", pick("loan_ratio", { display: "50%" }, "要保人得申請保險單借款,其可借金額上限為保單帳戶價值之50%。\n達保單帳戶價值之80%時,應以書面通知。") === "50%"
    && pick("annuity_guarantee", { display: "10／15／20 年" }, "四、保證期間:應選擇「保證期間」為十年、十五年或二十\n年。要保人得於三十日前變更。") === "十年|十五年|二十年");
  check("CP26 沒有數字的值畫關鍵詞；寫「無」的只畫「無」", pick("pay_term", { display: "彈性繳" }, "要保人得彈性交付保險費,但須符合規定。") === "彈性交付保險費" && pick("front_fee", { display: "無" }, "1.保費費用 無。\n二、保險相關費用") === "無");
  check("CP26 找不到就不畫，不拿整段充數", findMarks("loan_ratio", { display: "50%" }, "本契約不得借款。").main.length === 0);
  {   // CP48（2026-12-16）：算出來的值畫公式裡的原始數字；銷售銀行畫名字；沒有最低保證畫「基本保額與…」後面的「兩者之較大值」
    const ill = "年度 年齡 保費 帳戶價值 解約金 身故保險金\n1 50 28 51,609 47,738 70,000\n2 51 30 49,659 45,934 70,000";
    const g = "一、投保甲型者:該金額係指基本保額與「保單帳戶價值加計當次預定投資保費金額」兩者之較大值。";
    check("CP48 保障槓桿畫範例的身故給付、DM 損耗畫第 1 年比值、銷售銀行畫每一家（「永豐商業銀行」也算）、沒有最低保證畫「基本保額與…」後面的「兩者之較大值」",
      pick("leverage", { display: "1.4 倍", formula: "範例第 1 年身故給付 70,000 ÷ 第 1 年保費 50,000 ＝ 1.4 倍（0% 情境）" }, ill) === "70,000"
      && pick("loss_y1", { display: "6 年 55%", formula: "1 − 第 1 年比值 44% × 1.0175 ＝ 55%" }, "年度 比值\n1 44%\n2 60%") === "44%"
      && pick("banks", { display: "永豐銀行、玉山銀行" }, "銷售通路:永豐商業銀行、玉山銀行") === "永豐商業銀行|玉山銀行"
      && pick("min_guarantee", { display: "未提供" }, g) === "兩者之較大值", pick("banks", { display: "永豐銀行、玉山銀行" }, "銷售通路:永豐商業銀行、玉山銀行"));
  }
  const tb = "1.解約費用 如下表\n保單年度 解約費用率\n1 7.5%\n2 6.5%\n第 3 年(含)以後 0%", y = findMarks("surrender_schedule", { rates: [7.5, 6.5, 0, 0, 0, 0, 0, 0, 0, 0] }, tb);
  check("CP26 逐年費率：整格畫收費的那幾個，每一年的小格各自對到自己的數字", pickText(tb, y.main).join() === "7.5%,6.5%" && pickText(tb, y.sub.y2).join() === "6.5%" && pickText(tb, y.sub.y9).join() === "0%");
  const ab = "A 型 B 型\n第 1 年 7% 7.5%\n第 2 年 5% 7.3%\n第 3 年以後 0% 0%", z = findMarks("surrender_schedule", { plans: [{ name: "A 型", rates: [7, 5, 0, 0, 0, 0, 0, 0, 0, 0] }, { name: "B 型", rates: [7.5, 7.3, 0, 0, 0, 0, 0, 0, 0, 0] }] }, ab);
  check("CP26 A／B 型並列的表：同一年兩型都畫", pickText(ab, z.sub.y2).join() === "5%,7.3%");
  const W = { words: [{ page: 2, x0: 100, y0: 100, x1: 200, y1: 110, t: "上限為帳戶價值之五十" }, { page: 2, x0: 60, y0: 120, x1: 70, y1: 130, t: "年" }], size: { 2: [1000, 1000] } }, b = rectsOf(W, "上限為帳戶價值之五十\n年", [[8, 11]]);
  check("CP26 位置切在字上：同一個字串只框到那兩個字，換行的分成兩筆", b.length === 1 && b[0].rects.length === 2 && Math.abs(b[0].rects[0][0] - 0.18) < 0.002 && Math.abs(b[0].rects[0][2] - 0.2) < 0.002 && b[0].rects[1][0] < 0.061, JSON.stringify(b));
  const pw = (q, v) => PEN.words(q, v).map(([i, j]) => PEN.sq(q).slice(i, j)).join("|");
  check("CP26 沒有事先算好位置的引用：畫一樣的數字（含中文數字），沒有數字就畫一樣的詞", pw("自第五保單年度起,每年提領十二次免收", "第 5 年起每年 12 次") === "第五保單年度|十二次" && pw("按百分之八十計算", "80%") === "百分之八十" && pw("年金給付期間不得終止契約", "可以在年金給付期間解約嗎") === "年金給付期間" && PEN.words("", "x").length === 0);
  const tr = PEN.tidy([[0.5, 0.2, 0.6, 0.212], [0.1, 0.1, 0.2, 0.11], [0.199, 0.101, 0.3, 0.112], [0.4, 0.1, 0.45, 0.111]]);
  check("CP26 同一行重疊或相連的螢光筆接成一筆、高低對齊，分開的不接", tr.length === 3 && tr[0].join() === "0.1,0.1,0.3,0.112" && tr[1].join() === "0.4,0.1,0.45,0.112" && tr[2][1] === 0.2, JSON.stringify(tr));
  const laps = [J("data/compare-quotes.json"), J("data/clauses/quotes.json")].flatMap((q) => Object.values(q).flatMap((x) => Object.values(x))).flatMap((x) => [x.hl, ...Object.values(x.sub || {})]).flatMap((h) => h || []).map((h) => PEN.tidy(h.rects))
    .filter((r) => r.some((a, i) => r.some((b, k) => k > i && Math.min(a[2], b[2]) > Math.max(a[0], b[0]) && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > Math.min(a[3] - a[1], b[3] - b[1]) / 2)));
  check("CP26 真資料：同一行沒有兩筆疊在一起", laps.length === 0, JSON.stringify(laps.slice(0, 2)));
  check("CP26 螢光筆是不透明的純黃（疊到也不會變深）", /\.cx-pdf-hl::before \{[^}]*background: #ff0;/.test(readFileSync(resolve(ROOT, "index.html"), "utf8")));
  check("CP26 螢光筆一筆接一筆，不管幾筆都在 1 秒內畫完", [1, 2, 5, 12, 40].every((n) => { const s = PEN.timing(Array.from({ length: n }, (_, i) => 0.02 + (i % 3) * 0.1)); return s.length === n && s.every(([d, l], i) => l > 0 && (!i || Math.abs(d - s[i - 1][0] - s[i - 1][1]) <= 2)) && s[n - 1][0] + s[n - 1][1] < 1000; }));

  // 真資料：每一個點得到「條款原文」的格子都有要畫的字，而且都是短的（不是整句、整張表）
  const Q0 = J("data/clauses/quotes.json"), Q1 = J("data/compare-quotes.json"), docs = { clauses: CL, prospectus: J("data/prospectus/prospectus.json"), fields: J("data/compare-fields.json"), registry: J("data/prospectus/insinfo-links.json"), registryPdf: J("data/clauses/insinfo.json") };
  const OLD = { pay_term: "pay", payout: "distribution" }, quote = (id, k) => (Q1[id] && Q1[id][k]) || (Q0[id] && (Q0[id][k] || Q0[id][OLD[k]])) || null, cells = [], layer = {};
  X.products.forEach((p) => (layer[CC.layerOf(p)] = layer[CC.layerOf(p)] || []).push(p.id));
  for (const ids of Object.values(layer)) for (let i = 0; i < ids.length; i += 10) { const g = ids.slice(i, i + 10); if (g.length < 2) g.push(g[0] === "P400" ? "P401" : "P400"); for (const r of CC.build(X.products, g, { meta: X.meta, docs }).groups.flatMap((x) => x.rows)) for (const id of g) { const c = r.cells[id]; if (c.missing || c.na || c.source.kind !== "clause") continue;
    const s = c.source.excerpt ? c.source : quote(id, r.key); if (s && s.doc !== "registry") cells.push({ id, k: r.key, c, s }); } }
  const gone = cells.filter(({ c, s }) => !(s.hl && s.hl.length) && c.basis !== "absent_in_full_clause");
  check("CP26 真資料：有原文的格子 99% 以上都有要畫的字", cells.length > 7000 && gone.length < cells.length * 0.01, `${cells.length} 格，沒有 ${gone.length}：${gone.slice(0, 8).map((x) => x.id + "." + x.k)}`);
  const ws = cells.flatMap(({ id, k, s }) => (s.hl || []).flatMap((h) => h.rects.map((r) => [r[2] - r[0], id + "." + k]))), wide = ws.filter(([w]) => w > 0.45);
  check("CP26 真資料：每一筆都只有幾個字寬（一半在頁寬 7% 以內，沒有一筆超過 45%）", ws.length > 10000 && !wide.length && ws.map(([w]) => w).sort((p, q) => p - q)[ws.length >> 1] < 0.07, `${ws.length} ${wide.slice(0, 5).map((x) => x[1])}`);
  const many = cells.filter(({ s }) => (s.hl || []).reduce((n, h) => n + h.rects.length, 0) > (s.doc === "cost" ? 32 : 24));   // 成本分析：P703 有 16 張表（年期 × 起領年齡）、跨 6 頁，值是合起來的
  check("CP26 真資料：一格最多 24 筆（成本分析 32 筆）", !many.length, many.slice(0, 5).map((x) => x.id + "." + x.k).join());
  const ys = cells.filter(({ k, c }) => k === "surrender_schedule" && c.cells && c.cells[0].value > 0), noY = ys.filter(({ s }) => !(s.sub && s.sub.y1));
  check("CP26 真資料：解約費率的第 1 年小格有自己的位置", ys.length > 200 && noY.length < ys.length * 0.02, `${ys.length} ${noY.map((x) => x.id)}`);
  const bad = cells.flatMap(({ id, k, s }) => [s.hl || [], ...Object.values(s.sub || {})].flat().filter((h) => !(h.page >= s.page && h.page <= s.page + (s.doc === "cost" ? 5 : 1)) || h.rects.some((r) => r.length !== 4 || r.some((v) => v < 0 || v > 1) || r[0] >= r[2] || r[1] >= r[3])).map(() => id + "." + k));
  check("CP26 真資料：位置都在那一頁或下一頁、座標在頁面內", !bad.length, bad.slice(0, 5).join());
}

// ---------- CP36 上市日＝首次核准日（F117） ----------
{
  const FA = globalThis.FIRST_APPROVED, by = Object.fromEntries(X.products.map((p) => [p.id, p])), D = /^\d{4}-\d\d-\d\d$/;
  check("CP36 每張商品都有上市日，格式 YYYY-MM-DD；觀測站有的用觀測站的首次核准日", X.products.every((p) => D.test(p.approved || "")) && Object.keys(FA).length > 380 && Object.entries(FA).every(([id, d]) => !by[id] || by[id].approved === d));
  check("CP36 房貸壽險、分紅這些沒有條款版本的也有（原本是「—」）", ["P676", "P677", "P679"].every((id) => by[id] && D.test(by[id].approved)) && by.P676.approved === "2024-05-09");
  check("CP36 觀測站的日期跟文號民國年對不上時用條款日期（P462：2025/1/16、文號 115 年）", by.P462.approved === "2026-01-16");
  check("CP36 觀測站查不到的用條款第一版", !FA.P784 && by.P784.approved === by.P784.versions[0].d);   // 原本是 P436，F157 已停售移出
  const { launchOf, launchedSince } = await import("../agent/tools/data.js");
  check("CP36 小助手的上市年月跟網頁同一個；沒有日期的不算今年新出的", launchOf(by.P679) === "2026-07" && !launchedSince({ launch: "—" }, "2026") && launchedSince(by.P679, "2026") && !launchedSince(by.P677, "2026"));
}

// ---------- CP18 爬蟲資料的更正（F73） ----------
{
  const J = JSON.stringify, raw = Object.fromEntries(RAW.products.map((p) => [p.id, p])), now = Object.fromEntries(X.products.map((p) => [p.id, p])), AP = globalThis.DATA_FIXES.apply;
  const dropped = new Set((X.dropped || []).map((p) => p.id)), di = FIXED.filter((f) => f.field === "distribution" && !dropped.has(f.id)), other = X.products.filter((p) => J({ ...p, approved: undefined }) !== J(raw[p.id]) && !FIXED.some((f) => f.id === p.id));   // approved 是每一張都補的上市日（F117），另外測
  check("CP18 只動到更正名單上的商品；再套一次不會再改", !other.length && AP(X).length === 0, other.map((p) => p.id).join(","));
  check("CP18 爬蟲自己修好、或值變成別的，就不再改", (() => { const d = JSON.parse(J(RAW)); d.products.forEach((p) => { if (p.premCharge != null) p.premCharge = 20; if (p.feat) p.feat.dist = true; if (!p.src) p.src = "https://example.com/x.pdf"; p.name = p.name.replace("利率變動型美元終身壽險(定額給付型)", "利率變動型終身壽險(定額給付型)"); }); return AP(d).filter((x) => !["added", "retired", "banks", "dropped", "stopped"].includes(x.field)).length === 0 && d.products.filter((p) => !p.added).every((p) => p.premCharge == null || p.premCharge === 20); })());
  check("CP18 沒有資料、欄位缺的不會壞掉", AP(null).length === 0 && AP({}).length === 0 && AP({ products: [{ name: "x" }] }).length === 0);
  if (di.length) {
    check("CP18 提解／撥回改成「有」的，條款原文都寫到提減或撥回", CL ? (() => { const q = JSON.parse(readFileSync(new URL("../data/clauses/quotes.json", import.meta.url), "utf8")); return di.every(({ id }) => q[id] && q[id].distribution && /提減|撥回|提解/.test(q[id].distribution.excerpt.split("\n").slice(1).join(""))); })() : true);
    check("CP18 優點與機制文字跟著改，不自相矛盾", di.every(({ id }) => now[id].pros.includes("有提解／撥回") && !now[id].pros.includes("條款未見特殊機制") && /提解／撥回/.test(now[id].dividend)));
    const t2 = CC.build(X.products, ["P400", "P528"], { meta: X.meta });
    if (di.some((f) => f.id === "P400")) check("CP18 比較表：沒有說明書的標的資料時，類全委撥回／再投入寫「條款未載明」（F136 起數說明書的帳戶，不用條款的有／無），兩張沒有差異", row(t2, "payout").cells.P400.display === CC.MISSING_TEXT && row(t2, "payout").differs === false);
  }
  const fr = FIXED.filter((x) => x.field === "front_fee" && !dropped.has(x.id));   // 富邦年年吉祥 P583 不收錄（F114）
  if (fr.length) check("CP18 前收取最高一級（富邦真豐利 5%，法巴繽紛人生 3%），費用與缺點文字一致", fr.every((f) => now[f.id].premCharge === f.now && now[f.id].fees.front === f.now + "%" && now[f.id].cons.includes(`前置費用 ${f.now}%`) && !now[f.id].cons.includes(`前置費用 ${f.was}%`)), JSON.stringify(fr));
  if (fr.length && CL) check("CP18 前收不低於原文段落裡的最高費率", (() => { const q = JSON.parse(readFileSync(new URL("../data/clauses/quotes.json", import.meta.url), "utf8")); return X.products.every((p) => { const e = q[p.id] && q[p.id].front_fee; return !e || Math.max(0, ...[...e.excerpt.matchAll(/(\d+(?:\.\d+)?)\s*%/g)].map((m) => +m[1])) <= p.premCharge; }); })());
  const { site } = await import("../api/_agent/data.js"), S = Object.fromEntries(site().products.map((p) => [p.id, p]));
  check("CP18 agent 讀到的商品跟網頁更正後的一樣", X.products.every((p) => J(p) === J(S[p.id])));
  const html = readFileSync(resolve(ROOT, "index.html"), "utf8"), at = (s) => html.indexOf(`<script src="${s}">`);
  check("CP18 網頁在 real-data.js 之後、其他頁面程式之前載入更正", at("real-data.js") > 0 && at("js/data-fixes.js") > at("real-data.js") && at("js/data-fixes.js") < at("real-merge.js"));
}

// ---------- CP19 放在網站檔案空間的 PDF（F74） ----------
{
  const PDF = await import("../api/pdf.js"), H = await import("./host_pdfs.mjs"), { mkdtempSync, writeFileSync: wf, rmSync } = await import("node:fs"), { tmpdir } = await import("node:os");
  const w = H.wanted(X.products), by = (d) => w.filter((x) => x.doc === d).length;
  check("CP19 要放的是台灣人壽條款與富邦說明書，都在清單上", by("clause") >= 31 && by("prospectus") === 23 && w.every((x) => PDF.target(x.id, x.doc)), `${by("clause")} ${by("prospectus")}`);
  const dir = mkdtempSync(resolve(tmpdir(), "cp19-")), file = resolve(dir, "a.pdf"), bad1 = resolve(dir, "b.pdf"), body = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(2000, 32)]);
  wf(file, body); wf(bad1, "<html>異常行為阻擋</html>");
  const calls = [], put = async (path, b, o) => { calls.push([path, o]); return { url: "https://x1.public.blob.vercel-storage.com/" + path }; };
  const m = await H.upload([{ id: "P635", doc: "clause", key: "P635|clause", file }], put);
  check("CP19 上傳：路徑固定、重跑會覆蓋、記下網址", m["P635|clause"].endsWith("/insurer-pdf/P635-clause.pdf") && calls[0][1].addRandomSuffix === false && calls[0][1].allowOverwrite === true);
  check("CP19 不是 PDF 的檔（例如防護頁）不上傳", await H.upload([{ id: "P1", doc: "clause", key: "P1|clause", file: bad1 }], put).then(() => false, () => calls.length === 1));
  const it = [{ id: "P635", doc: "clause", key: "P635|clause", file }, { id: "P636", doc: "clause", key: "P636|clause", file }], B = "https://x1.public.blob.vercel-storage.com";
  const mt = await H.match(it, B + "/insurer-pdf/x", async (u) => (u === B + "/P635-clause.pdf" ? new Response(body) : u.includes("P636") ? new Response("別的內容") : new Response("", { status: 404 })));
  check("CP19 控制台上傳的：內容跟本機一樣才算，放在最上層或 insurer-pdf/ 都找得到", mt.map["P635|clause"] === B + "/P635-clause.pdf" && mt.bad.join() === "P636|clause", JSON.stringify(mt));
  const si = H.slimItems(["P511-prospectus.pdf", "P400-clause.pdf", "P99999-prospectus.pdf", ".DS_Store", "P511-prospectus.pdf.tmp"], "/d");
  check("CP19 壓小的說明書（F78）：只收清單上的說明書，放在 insurer-pdf/slim/", si.map((x) => x.key).join() === "P511|prospectus" && (await H.upload([{ ...si[0], file }], put, () => {}, true))["P511|prospectus"].endsWith("/insurer-pdf/slim/P511-prospectus.pdf"));
  rmSync(dir, { recursive: true });
  const real = globalThis.fetch, seen = [], clauses = (await import("../api/_agent/data.js")).docs().clauses;
  try {
    clauses.P9999 = { status: "ok", url: "https://insurer.example/a.pdf" };   // 本機一定沒有這個檔，才會走到網路
    globalThis.fetch = async (u) => { seen.push(String(u)); return new Response(body, { status: 200 }); };
    const go = () => PDF.GET(new Request("http://x/api/pdf?id=P9999&doc=clause"));
    PDF.setHosted({ "P9999|clause": "https://x1.public.blob.vercel-storage.com/insurer-pdf/P9999-clause.pdf" }); const a = await go();
    PDF.setHosted({ "P9999|clause": "https://evil.example/x.pdf" }); await go();
    PDF.setHosted({}); await go();
    check("CP19 /api/pdf：有放的從檔案空間讀；不是檔案空間的網址不用；沒放的照舊向保險公司抓", a.status === 200 && /blob\.vercel-storage\.com/.test(seen[0]) && seen[1] === "https://insurer.example/a.pdf" && seen[2] === "https://insurer.example/a.pdf", seen.join(" "));
  } finally { globalThis.fetch = real; delete clauses.P9999; PDF.setHosted(null); }
  const hj = JSON.parse(readFileSync(resolve(ROOT, "data/pdf-hosted.json"), "utf8")), ks = Object.keys(hj);
  // F109 新收的商品與 P578、P586 新補的說明書：要 Brian 用 .env 跑 node --env-file=.env tools/host_pdfs.mjs 才會上傳；上傳後從這裡拿掉
  const PENDING = ["P788|clause", "P790|clause", "P791|clause", "P578|prospectus", "P586|prospectus", "P784|prospectus", "P785|prospectus", "P786|prospectus", "P787|prospectus"];
  check("CP19 data/pdf-hosted.json：空的（還沒上傳）或每一份都有網址，而且都在清單上（等上傳的只有 PENDING）", !ks.length || (w.every((x) => hj[x.key] || PENDING.includes(x.key)) && ks.every((k) => PDF.target(...k.split("|")) && /^https:\/\/[a-z0-9.-]+\.blob\.vercel-storage\.com\/insurer-pdf\//.test(hj[k]))), String(ks.length));
  // F114：保險公司擋伺服器、檔案空間也還沒有的，網站裡直接放一份（data/site-pdf/），檢視器直接讀
  const rj = (r) => JSON.parse(readFileSync(resolve(ROOT, r), "utf8")), sp = rj("data/site-pdf.json"), spk = Object.keys(sp).filter((k) => k !== "_說明"), cl = rj("data/clauses/clauses.json"), live = new Set(X.products.map((p) => p.id));
  const wdoc = rj("data/web-pdf.json").docs;   // F178：擋伺服器的官網 DM 也放一份，檔名是 web-<文件代號>.pdf
  const spOk = (k) => { const [id, doc] = k.split("|"), f = resolve(ROOT, sp[k]); return (doc === "web" ? !!wdoc[id] && sp[k] === `data/site-pdf/web-${id}.pdf` : live.has(id) && sp[k] === `data/site-pdf/${id}-${doc}.pdf`) && existsSync(f) && readFileSync(f).subarray(0, 5).toString() === "%PDF-"; };
  const spWhy = (k) => { const [id, doc] = k.split("|"), p = X.products.find((x) => x.id === id), u = ((cl.products || cl)[id] || {}).url || ""; return PENDING.includes(k) || doc === "web" || (doc === "clause" && p.co === "fubon" && !/^data\/clauses\/insinfo\//.test(u)) || (doc === "prospectus" && p.co === "taiwanlife"); };   // F121：台灣人壽的說明書也擋伺服器，小份的先放網站裡
  check("CP35 data/site-pdf.json：每一份都是現售商品、檔案在、是 PDF，而且只放擋伺服器的（等上傳的都有）", spk.length && spk.every(spOk) && spk.every(spWhy) && PENDING.every((k) => spk.includes(k)), spk.filter((k) => !spOk(k) || !spWhy(k)).join() || String(spk.length));
  const mg = H.merge({ "P1|clause": "a", "P2|prospectus": "x/slim/2" }, { "P2|prospectus": "x/2", "P3|prospectus": "x/slim/3", "P1|clause": "b" });
  check("CP19 重新上傳原檔不會蓋掉壓小的版本，其他的照樣更新", mg["P1|clause"] === "b" && mg["P2|prospectus"] === "x/slim/2" && mg["P3|prospectus"] === "x/slim/3");
}

// ---------- CP20 分層（F76，完整版規格 j 節）：同險種＝共通層＋專屬層；混險種＝共通層＋資金效率與風險 ----------
{
  const L = [
    mk({ id: "VA1", co: "cardif", name: "甲變額年金保險" }), mk({ id: "VA2", co: "cathay", name: "乙變額年金保險" }),
    mk({ id: "VU1", co: "cardif", name: "甲變額萬能壽險", sub: "變額萬能壽險" }), mk({ id: "VU2", co: "kgi", name: "乙變額萬能壽險", sub: "變額萬能壽險" }),
    mk({ id: "PA1", co: "cardif", name: "甲外幣分紅終身壽險", line: "par", sub: "壽險", cur: "USD" }), mk({ id: "PA2", co: "fubon", name: "乙分紅終身保險", line: "usd", sub: "壽險" }),
    mk({ id: "AN1", co: "fubon", name: "甲利率變動型年金保險(甲型)", line: "usd", sub: "年金保險" }), mk({ id: "AN2", co: "kgi", name: "乙利率變動型年金保險(乙型)", line: "usd", sub: "年金保險" }),
    mk({ id: "MO1", co: "cardif", name: "甲定期壽險", line: "mort", sub: "房貸壽險" }), mk({ id: "MO2", co: "chubb", name: "乙定期壽險", line: "mort", sub: "房貸壽險" }),
    mk({ id: "SA1", co: "cathay", name: "甲利率變動型美元終身壽險", line: "usd", sub: "壽險", cur: "USD" }), mk({ id: "SA2", co: "nanshan", name: "乙美元利率變動型還本終身保險", line: "usd", sub: "壽險", cur: "USD" }),
    mk({ id: "SA3", co: "nanshan", name: "丙利率變動型增額終身壽險", line: "usd", sub: "壽險", cur: "USD" }), mk({ id: "NP1", co: "nanshan", name: "丁利率變動型終身壽險(不分紅保單)", line: "usd", sub: "壽險", cur: "USD" }),
  ], by = new Map(L.map((p) => [p.id, p]));
  const T = (ids, fields) => CC.build(L, ids, { meta: META, docs: fields ? { fields } : {} }), K = (tt) => tt.groups.flatMap((g) => g.rows.map((r) => r.key));
  const has = (ids, ks) => { const k = K(T(ids)); return ks.every((x) => k.includes(x)); }, no = (ids, ks) => { const k = K(T(ids)); return !ks.some((x) => k.includes(x)); };
  const lay = (id) => CC.layerOf(by.get(id));
  check("CP20 層級判斷：名稱含分紅 → par、變額年金 → inv、利率變動型年金 → annuity、房貸壽險 → mortgage、其他利變 → savings", lay("PA1") === "par" && lay("PA2") === "par" && lay("VA1") === "inv" && lay("AN1") === "annuity" && lay("MO1") === "mortgage" && lay("SA1") === "savings");
  check("CP20 「不分紅」不算分紅", lay("NP1") === "savings");
  check("CP20 每一列都帶 layer；同一險種只有共通層＋自己那一層，混險種只有共通層＋資金效率", [[["VA1", "VU1"], "inv"], [["PA1", "PA2"], "par"], [["AN1", "AN2"], "annuity"], [["MO1", "MO2"], "mortgage"], [["SA1", "SA2"], "savings"], [["SA1", "PA1"], "efficiency"], [["VA1", "AN1"], "efficiency"]]
    .every(([ids, l]) => [...new Set(T(ids).groups.flatMap((g) => g.rows.map((r) => r.layer)))].join() === "common," + l));
  check("CP20 混險種：有第 1 年損耗、保本年、保障槓桿比，沒有任何專屬欄位", has(["VA1", "SA1", "MO1"], ["loss_y1", "payback_year", "leverage"]) && no(["VA1", "SA1", "MO1"], ["av_ratio", "front_fee", "declared_rate", "cv_ratio", "sa_pattern"]));
  check("CP20 全是分紅：沒有宣告利率與分享金，有解約總額比、紅利型態、情境報酬率", no(["PA1", "PA2"], ["declared_rate", "dividend_option", "bonus_basis", "cv_ratio"]) && has(["PA1", "PA2"], ["par_surrender_ratio", "par_style", "par_scenario_rates"]));
  const ps = row(T(["PA1", "PA2"], { PA1: { par_scenario_rates: { value: 3, display: "3%", doc: "prospectus", page: 1 } }, PA2: { par_scenario_rates: { value: 5, display: "5%", doc: "prospectus", page: 1 } } }), "par_scenario_rates");
  check("CP20 情境報酬率不標最有利、最不利", ps.differs && !ps.best.length && !ps.worst.length && !Object.keys(ps.vs_base).length);
  const VA = ["annuity_min_accum", "annuity_age", "annuity_guarantee", "annuity_cap", "annuity_adjust", "annuity_remainder", "annuity_freq", "annuity_max_age", "account_rule", "gmdb_fee"], LF = ["death_type", "coi", "death_floor", "corridor_mode", "withdrawal_sa", "sa_rule", "lapse_age", "coverage_end"];
  check("CP20 全是變額萬能壽險：沒有年金化與身故保證費用的列", no(["VU1", "VU2"], VA) && has(["VU1", "VU2"], LF));
  check("CP20 全是變額年金：沒有保險成本等壽險列，但有最低身故保證", no(["VA1", "VA2"], LF) && has(["VA1", "VA2"], VA.concat("min_guarantee")));
  const mx = T(["VA1", "VU1"]), na = (k, id) => row(mx, k).cells[id];
  check("CP20 變額年金＋變額萬能混比：不適用的格子寫「不適用」，不是缺資料", VA.every((k) => na(k, "VU1").na && na(k, "VU1").display === "不適用" && !na(k, "VU1").missing && !na(k, "VA1").na) && LF.every((k) => na(k, "VA1").na && !na(k, "VU1").na));
  check("CP20 「不適用」不算差異；匯出照寫「不適用」", !row(mx, "coi").differs && CC.exportSheets(mx)[0].rows.find((r) => /^保險成本/.test(r[0])).some((c) => c.v === "不適用"));
  check("CP20 全是利變年金：有保費費用、解約費率；沒有保本年、IRR；年繳保費不出現", has(["AN1", "AN2"], ["front_fee", "surrender_schedule", "annuity_type", "declared_rate"]) && no(["AN1", "AN2"], ["payback_year", "irr", "std_premium"]));
  check("CP20 全是房貸壽險：沒有提前清償、宣告利率、保本年；有解約金；保費單位是每百萬保額，只出現一次", no(["MO1", "MO2"], ["prepay_rule", "declared_rate", "payback_year"]) && has(["MO1", "MO2"], ["surrender_value", "sa_pattern"]) && K(T(["MO1", "MO2"])).filter((k) => k === "std_premium").length === 1 && /每百萬保額/.test(row(T(["MO1", "MO2"]), "std_premium").unit));
  check("CP20 全是利變壽險：沒有保費費用、帳戶管理費、解約費率；還本型的列只在有還本型時出現", no(["SA1", "SA3"], ["front_fee", "account_fee", "surrender_schedule", "survival_start", "survival_rate"]) && has(["SA1", "SA2"], ["survival_start", "survival_rate"]) && row(T(["SA1", "SA2"]), "survival_start").cells.SA1.na);
  const type = (ids, id) => row(T(ids), "product_type").cells[id].value;
  check("CP20 險種細類分得出利變終身、利變還本、利變增額；每張都一樣時整列不出現，並記在 hidden_same", type(["SA1", "SA2", "SA3"], "SA1") === "利變終身" && type(["SA1", "SA2", "SA3"], "SA2") === "利變還本" && type(["SA1", "SA2", "SA3"], "SA3") === "利變增額" && no(["VA1", "VA2"], ["product_type"]) && T(["VA1", "VA2"]).hidden_same.some((h) => h.key === "product_type" && h.display === "變額年金保險"));
  check("CP20 有缺值就不藏：一張有值、一張沒載明的列照樣出現", (() => { const tt = T(["VA1", "VA2"], { VA1: { min_guarantee: { value: 0, display: "無", doc: "clause", page: 1 } } }); return !!row(tt, "min_guarantee"); })());
  const pf = (f) => CC.premiumStructure(by.get("VU1"), f);
  check("CP20 保費結構從文件的值判斷，不看商品名稱；沒有資料是 null", pf({ topup: { display: "不可" }, pay_term: { display: "躉繳" } }) === "fixed" && pf({ topup: { display: "每次 ≥ USD 150" }, pay_term: { display: "躉繳目標＋超額" } }) === "single_topup" && pf({ topup: { display: "每次 ≥ USD 700" }, pay_term: { display: "彈性繳" } }) === "flexible" && pf(null) === null);
  const cov = CC.build([mk({ id: "C1", co: "cardif", name: "甲變額萬能壽險", sub: "變額萬能壽險", coverage: "身故保險金、完全失能保險金、祝壽保險金" }), mk({ id: "C2", co: "kgi", name: "乙變額萬能壽險", sub: "變額萬能壽險", coverage: "身故保險金、重大傷病保險金" }), mk({ id: "C3", co: "kgi", name: "丙變額萬能壽險", sub: "變額萬能壽險", coverage: "身故保險金、完全失能保險金" })], ["C1", "C2", "C3"], { meta: META });
  check("CP20 給付項目只列不是每張都有的", row(cov, "coverage").cells.C2.display === "重大傷病保險金" && row(cov, "coverage").cells.C1.display === "無其他項目" && row(cov, "coverage").cells.C1.detail[0][1].includes("祝壽"));
}

// ---------- CP21 真資料：data/compare-fields.json（tools/extract_fields.mjs 產生） ----------
{
  const J = (f) => JSON.parse(readFileSync(resolve(ROOT, f), "utf8")), FD = J("data/compare-fields.json"), QD = J("data/compare-quotes.json"), docs = { clauses: CL, prospectus: J("data/prospectus/prospectus.json"), fields: FD };
  const ents = Object.entries(FD).filter(([k]) => k !== "_meta"), real = (ids) => CC.build(X.products, ids, { meta: X.meta, docs });
  const isInv = (id) => ALLP.find((p) => p.id === id).line === "inv", noPage = (id, f) => !isInv(id) && f.basis, inv0 = ents.filter(([id]) => isInv(id)), off = (k, f) => f.doc === "web" || (k === "declared_rate" && f.basis);   // off：DM、官網補的，或「沒有貨幣帳戶」，沒有原文段落（F93）； 非投資型的「未提供」是條款全文沒有，沒有頁碼
  const bad1 = ents.flatMap(([id, o]) => Object.entries(o).filter(([k, f]) => (f.doc === "web" ? !f.title || !/^https?:/.test(f.url) || !/^\d{4}(-\d\d){0,2}$/.test(f.as_of) : off(k, f) ? f.display !== "無（無貨幣帳戶）" : f.doc === "registry" ? !(f.sec > 0) : noPage(id, f) ? f.doc !== "clause" || f.basis !== "absent_in_full_clause" || f.display !== "未提供" : !["clause", "prospectus", "cost"].includes(f.doc) || !(f.page > 0)) || !f.display && !f.rates && !f.plans && !f.pay).map(([k]) => id + "." + k));
  check("CP21 每個值都記了出處（條款、說明書或成本分析第幾頁、觀測站第幾個分頁；「未提供」是條款全文沒有）", ents.length > 250 && !bad1.length, bad1.slice(0, 5).join());
  const bad2 = ents.flatMap(([id, o]) => Object.entries(o).filter(([k, f]) => !off(k, f) && !noPage(id, f) && (!QD[id] || !QD[id][k] || QD[id][k].page !== f.page || QD[id][k].sec !== f.sec || QD[id][k].doc !== f.doc || !QD[id][k].excerpt)).map(([k]) => id + "." + k));
  check("CP21 每個值都有原文段落，頁碼與文件跟值一致", !bad2.length, bad2.length + " " + bad2.slice(0, 5).join());
  const cf = Object.entries(FD._meta.conflicts);
  check("CP21 兩份文件寫的不一樣：不填值，記下兩邊的內容與頁碼", cf.length > 0 && cf.every(([id, l]) => l.every((c) => !(FD[id] || {})[c.key] && c.clause && c.prospectus && c.clause_page > 0 && c.prospectus_page > 0)));
  // 三種寫法（使用者 2026-12-12 決定）：文件明寫才「無」；給付類在完整條款裡沒有 →「未提供」；費用類、限制類沒提到 →「條款未載明」
  const of3 = (k, v) => inv0.filter(([, o]) => o[k] && o[k].display === v);
  const PR = docs.prospectus, full = ([id, o], f) => f.doc === "clause" && f.basis === "absent_in_full_clause" && PR[id] && PR[id].status === "ok";
  check("CP24 投資型：「未提供」只用在給付類，而且條款與說明書都查過（basis 有記）", of3("bonus", "未提供").length > 100 && of3("min_guarantee", "未提供").length > 100 && inv0.every((e) => Object.entries(e[1]).every(([k, f]) => f.display !== "未提供" || (["bonus", "min_guarantee"].includes(k) && full(e, f)))));
  check("CP24 投資型：「無」都記了 basis: explicit；身故保證費用只有在最低身故保證是「未提供」時寫「無（無此保證）」", inv0.every(([, o]) => Object.entries(o).every(([k, f]) => off(k, f) || f.display !== "無" || f.basis === "explicit" || f.rates)) && of3("gmdb_fee", "無（無此保證）").length > 50 && inv0.every(([, o]) => !o.gmdb_fee || (o.gmdb_fee.display === "無（無此保證）") === !!(o.min_guarantee && o.min_guarantee.display === "未提供")));
  check("CP24 投資型：「無」的原文段落真的寫著無或未收取", inv0.every(([id, o]) => Object.entries(o).every(([k, f]) => off(k, f) || f.display !== "無" || /無|未另外收取|免費|不收/.test(QD[id][k].excerpt))), inv0.flatMap(([id, o]) => Object.entries(o).filter(([k, f]) => !off(k, f) && f.display === "無" && !/無|未另外收取|免費|不收/.test(QD[id][k].excerpt)).map(([k]) => id + "." + k)).slice(0, 8).join());
  const tw = real(["P529", "P625", "P540", "P538"]), twc = (k, id) => row(tw, k).cells[id];
  check("CP24 畫面：沒提到的費用與限制是條款未載明，不退回爬蟲的「無」或 0；明寫的是無", twc("front_fee", "P529").missing && twc("gmdb_fee", "P540").display === "無（無此保證）" && twc("account_rule", "P538").missing && twc("front_fee", "P625").display === "無" && twc("bonus", "P529").display === "未提供" && !twc("bonus", "P529").missing);
  check("CP24 「未提供」排在有提供的後面（better: yes），跟「無」一樣算 0", row(tw, "bonus").best.join() === "P625");
  check("CP24 法巴 P446：保費費用與加值給付依「累積繳費次數」分級，不寫成年度；幣別讀不到時不印 FX", (FD.P446.front_fee || {}).display === "目標 33%→0%（第 61 次繳費起）／超額 3%" && (FD.P446.bonus || {}).display === "目標保費第 61–120 次繳費給 3–33%" && FD.P515.coi.display === "USD 2.01" && !ents.some(([, o]) => Object.values(o).some((f) => /\bFX\b/.test(f.display))));
  check("CP24 補上網址的 8 張法巴：條款與說明書都有，跟清單同一份", ["P436", "P437", "P446", "P447", "P514", "P515", "P516", "P517"].every((id) => CL[id].status === "ok" && CL[id].url === ALLP.find((p) => p.id === id).src && PR[id].status === "ok" && FD[id]));
  const lo = row(real(["P625", "P529"]), "loan_ratio").cells;
  check("CP21 凱基 P625 借款成數（條款 30%、說明書 50%）：條款未載明，格子帶矛盾內容與查過的文件", lo.P625.missing && lo.P625.conflict.clause === "30%" && lo.P625.conflict.prospectus === "50%" && lo.P625.checked.join() === "商品條款,商品說明書" && lo.P529.value === 50);
  const inv = X.products.filter((p) => CC.layerOf(p) === "inv").map((p) => p.id), all = [];
  for (let i = 0; i < inv.length; i += 10) { const g = inv.slice(i, i + 10); if (g.length > 1) all.push(real(g)); }
  const av = all.flatMap((tt) => { const r = row(tt, "av_ratio"); return r ? Object.values(r.cells).filter((c) => !c.missing) : []; });
  check("CP21 帳戶價值比不再標灰色的「0%」情境標籤（2026-12-16 使用者要求刪掉），展開的情境與年度都是文件印的", av.length > 200 && av.every((c) => !c.tag && c.cells.length && c.cells.every((x) => [1, 3, 5, 10].includes(x.year) && x.paid > 0)));
  check("CP21 帳戶價值比＝0% 情境第 5 年帳戶價值 ÷ 已繳保費，跟公式、原始金額一致", av.every((c) => { const x = c.cells.find((y) => y.scenario === "0%" && y.year === 5); return x && Math.abs((x.av / x.paid) * 100 - c.value) < 1e-6 && c.formula.includes(c.display); }));
  const ci = row(real(["P529", "P625"]), "coi").cells.P529;
  check("CP21 保險成本換算：國泰 P529 原文每年每萬元 27.796 → 每月 2.32", ci.display === "USD 2.32" && Math.abs(ci.value - 27.796 / 12) < 1e-6 && /27\.796/.test(ci.formula));
  const flat = all.flatMap((tt) => tt.groups.flatMap((g) => g.rows.flatMap((r) => Object.values(r.cells).map((c) => [r, c]))));
  check("CP21 276 張投資型：沒有模擬、假設；缺值的 value 是 null，顯示「條款未載明」", flat.every(([r, c]) => c.display !== "無" || ["front_fee", "account_fee", "maint_fee", "switch_fee", "surrender_schedule"].includes(r.key)) && flat.every(([r, c]) => c.source.kind === "clause" && c.display && !/undefined|NaN/.test(c.display) && (!c.missing || (c.value === null && c.display === (/^tii_/.test(r.key) ? "保發中心查無" : "條款未載明")))));   // 保發中心的兩列（F158）缺值寫「保發中心查無」
  check("CP21 文字格沒有取位規則，有取位規則的格子原始數值都是數字", flat.every(([, c]) => !c.rounding || [].concat(c.value).every((v) => typeof v === "number")) && flat.filter(([r]) => ["currency", "pay_term", "status"].includes(r.key)).every(([, c]) => !c.rounding));
  const su = flat.filter(([r, c]) => r.key === "surrender_schedule" && c.cells && c.cells.every((x) => typeof x.value === "number")).map(([, c]) => c);
  check("CP21 解約費率：顯示的年數＝逐年陣列最後一個大於 0 的年度", su.length > 200 && su.every((c) => { const n = c.value.map((v) => v > 0).lastIndexOf(true) + 1; return c.display === "無" ? n === 0 : n === 10 ? /10 年內都收/.test(c.display) : c.display.endsWith(`收 ${n} 年`); }));
  check("CP21 沒有條款檔的投資型（P583）不收錄（F114），比較表的值也沒有它", !FD.P583 && (X.dropped || []).some((p) => p.id === "P583"));
  const w = { I18N_EN: {} }; new Function("window", readFileSync(resolve(ROOT, "js/i18n-en.js"), "utf8"))(w);
  const left = [...new Set(ents.flatMap(([, o]) => Object.values(o).map((f) => f.display || "")))].filter((v) => /[\u4e00-\u9fff]/.test(w.I18N_CELLS.reduce((x, [re, to]) => x.replace(re, to), v)));
  check("CP21 英文介面：格子內容都翻得完整", !left.length, left.slice(0, 5).join(" | "));
  const labels = [...new Set(Object.values({ a: ["P400", "P401"], b: ["P679", "P695"], c: ["P683", "P740"], d: ["P677", "P747"], e: ["P400", "P683"] }).flatMap((ids) => real(ids).groups.flatMap((g) => [g.label].concat(g.rows.map((r) => r.label)))))].filter((x) => !(x in w.I18N_EN));
  check("CP21 英文介面：列名與分組都有翻譯", !labels.length, labels.join("、"));
}

// ---------- CP25 非投資型：條款＋觀測站法定揭露（F79） ----------
{
  const J = (f) => JSON.parse(readFileSync(resolve(ROOT, f), "utf8")), FD = J("data/compare-fields.json"), PDFS = J("data/clauses/insinfo.json"), docs = { clauses: CL, prospectus: J("data/prospectus/prospectus.json"), fields: FD, registry: J("data/prospectus/insinfo-links.json"), registryPdf: PDFS };
  const { TRAD, costTables, pct } = await import("./fields_trad.mjs"), { Doc } = await import("./fields_fees.mjs"), real = (ids) => CC.build(X.products, ids, { meta: X.meta, docs });
  const non = X.products.filter((p) => p.line !== "inv"), have = non.filter((p) => FD[p.id]).map((p) => p.id);
  check("CP25 101 張非投資型都有值，都有條款 PDF（P797 觀測站還沒有附件，用永豐銀行的條款，F114；F157 移出已停售的 4 張）", have.length === 101 && have.filter((id) => !PDFS[id]).join() === "" && /^data\/clauses\/insinfo\/P797\.pdf/.test(PDFS.P797 || ""));
  const ABSENT = ["survival_benefit", "installment_option", "extra_benefits", "reduced_paidup", "decrease_rule", "decreasing_floor"];
  check("CP25 「未提供」只用在給付與選擇權，費用、限制、利率不用", have.every((id) => Object.entries(FD[id]).every(([k, f]) => !f.basis || ABSENT.includes(k))) && have.some((id) => Object.values(FD[id]).some((f) => f.basis)));
  const tt = real(["P679", "P711", "P682"]), c1 = row(tt, "par_dividend_option").cells.P682, c2 = row(tt, "par_surrender_ratio").cells.P711, c3 = row(tt, "launch").cells.P679;
  check("CP25 條款的值連到觀測站條款 PDF 那一頁", c1.display === "現金・儲存生息" && c1.source.doc === "clause" && new RegExp(`^${PDFS.P682}#page=${FD.P682.par_dividend_option.page}$`).test(c1.source.url));
  check("CP25 資料日期是備查日期", c3.value === FD.P679.launch.value && c2.source.as_of === FD.P711.launch.value);
  // CP28 觀測站的值改指到 PDF（F89）
  const c4 = row(tt, "loading_rate").cells.P711, all = have.flatMap((id) => Object.entries(FD[id]).map(([k, f]) => [id, k, f]));
  check("CP28 成本分析的值開成本分析 PDF、日期開條款 PDF 那一頁", c2.source.doc === "cost" && c2.source.url === "data/clauses/insinfo/P711-cost.pdf#page=1" && c3.source.doc === "clause" && c3.source.url === `${PDFS.P679}#page=1`);
  check("CP28 只印在觀測站網頁上的值：連到那一個分頁、帶要標亮的字", !c4.missing && c4.source.doc === "registry" && c4.source.label === "保險業公開資訊觀測站" && /^https:\/\/ins-info\.ib\.gov\.tw\/customer\/life5-1-7\.aspx\?UID=\d+&proc=\w+#:~:text=/.test(c4.source.url) && decodeURIComponent(c4.source.url).includes("附加費用率最低及最高值"), c4.source.url);
  // 成本分析附件是 Word、還沒轉成 PDF 的：值照觀測站網頁，標不出字。轉好、fetch_insinfo.py --publish-costs --converted 放進來、重跑 extract_fields 後從這裡拿掉（P688、P707、P792、P794–P796 已轉，F114）
  const WORD_COST = [], ok = ([id]) => !WORD_COST.includes(id);
  check("CP28 每一格觀測站的值都有要標亮的字，其他來源沒有（成本分析還是 Word 的除外）", all.filter(ok).every(([, , f]) => (f.doc === "registry") === !!(f.find && f.find.length)) && all.every(([, , f]) => f.doc === "registry" || !(f.find && f.find.length)));
  check("CP28 記 cost 的商品都有那份 PDF；有 PDF 的成本分析值不留在觀測站", all.filter(([, , f]) => f.doc === "cost").length > 200 && !all.filter(ok).some(([, k, f]) => f.doc === "registry" && ["cv_ratio", "par_surrender_ratio", "payback_year", "loss_y1"].includes(k)) && all.every(([id, k, f]) => existsSync(resolve(ROOT, `data/clauses/insinfo/${id}-cost.pdf`)) ? !(f.doc === "registry" && ["cv_ratio", "par_surrender_ratio", "payback_year", "loss_y1"].includes(k)) : f.doc !== "cost"));
  check("CP28 連到觀測站網頁的只有 PDF 上沒有的值", real(have.slice(0, 10)).groups.flatMap((g) => g.rows).flatMap((r) => Object.values(r.cells)).every((c) => !/ins-info/.test((c.source && c.source.url) || "") || c.source.doc === "registry"));
  {
    const { registryFind } = await import("./registry_pdf.mjs"), td = (...l) => l.map((x) => `<td class="tb3"> ${x} </td>`).join(""), d = (l) => l && l.map(decodeURIComponent);
    check("CP28 標亮的字：換行的格子用「第一列,最後一列」，連字號與逗號要編碼，找不到欄名回 null", d(registryFind("loading_rate", 7, {}, td("附加費用率最低及最高值", "<pre>男性：最高 2%\n女性：最高 3%</pre>"))).join("|") === "附加費用率最低及最高值|附加費用率最低及最高值-,男性：最高 2%,女性：最高 3%"
      && registryFind("code", 1, {}, td("商品代碼", "A-1,2"))[1].endsWith("-,A%2D1%2C2") && registryFind("code", 1, {}, td("別的")) === null
      && d(registryFind("pay_term", 5, {}, td("商品名稱", "甲", "解約金計算公式與說明", "a.docx"))).join() === "解約金計算公式與說明");
  }
  {
    const { pdfPlace } = await import("./registry_pdf.mjs"), at = (k, display, text) => pdfPlace("T1", k, { display }, { clause: { file: "x", pages: [text] } }, null, () => null, null);
    check("CP28 日期要整個一樣；「作為躉繳保險費」是增額繳清、不是繳費方式；少一種年期就不算", at("launch", "2025-01-01", "備查文號:民國 114 年 01 月 01 日").page === 1 && at("launch", "2025-01-01", "民國 114 年 01 月 011 日") === null && at("launch", "2025-04-26", "中華民國一百一十四年四月二十六日").page === 1 && at("launch", "2025-04-26", "中華民國一百一十四年四月六日") === null && at("pay_term", "6 年", "六年期及十年期繳費者").page === 1
      && at("pay_term", "躉繳", "以分享金作為躉繳保險費") === null && at("pay_term", "躉繳", "收取躉繳保險費後").page === 1 && at("pay_term", "2 年／6 年", "繳費期間為二年者") === null && at("pay_term", "2 年／6 年", "繳費期間為二年者。繳費期間為六年者").page === 1 && at("pay_term", "6 年", "繳費期間:第 4~6 年 80%") === null);
  }
  const xs = CC.exportSheets(tt, { site: "https://x.example/" }), srcs = xs.flatMap((x) => x.rows.flat()).filter((c) => c && typeof c === "object" && c.link).map((c) => c.link);
  check("CP25 匯出的網址都是完整的；說明頁寫清楚比值怎麼算", srcs.some((u) => u.startsWith("https://x.example/data/clauses/insinfo/")) && srcs.every((u) => /^https?:/.test(u)) && xs.find((x) => x.name === "說明").rows.some((r) => r[0] === "第 10 年解約金比值（計息）" && /加計 1.75% 利息/.test(r[1])));
  const t2 = real(["P683", "P740"]), by = (tb, k, id) => row(tb, k).cells[id];
  check("CP25 利變壽險：預定利率分年期、借款、減額繳清都有值；還本型才有還本起始", by(t2, "predetermined_rate", "P683").display === "2 年 1.75%／6 年 2.50%" && !by(t2, "loan_ratio", "P740").missing && by(t2, "survival_start", "P683").na && by(t2, "survival_start", "P740").display.includes("每年"));
  check("CP25 解約金比值不標最有利、最不利（年期不同不能直接比）", !row(t2, "cv_ratio").best.length && !row(t2, "cv_ratio").worst.length);
  const ms = real(["P677", "P748"]), m1 = row(ms, "riders") ? by(ms, "riders", "P748") : null;
  check("CP25 文件沒有的照樣「條款未載明」，查過的文件列出條款與觀測站", m1 && m1.missing && m1.checked.join() === "商品條款,保險業公開資訊觀測站" && by(ms, "decrease_rule", "P748").display === "年利率 2.5% 本息攤還");
  check("CP25 中文百分比：百分之一點七五、百分之二十、1.75%", pct("百分之一點七五") === 1.75 && pct("百分之二十") === 20 && pct("年利率1.75%") === 1.75);
  const row6 = (y, a) => `${y} ${a.map((x) => x + "%").join(" ")}`, tbl = ["繳費期間 6 年期 保單年度 男性 女性 5 歲 35 歲 65 歲 5 歲 35 歲 65 歲", row6(1, [40, 41, 42, 43, 44, 45]), row6(2, [50, 51, 52, 53, 54, 55]), row6(3, [60, 61, 62, 63, 64, 65]), row6(4, [70, 71, 72, 73, 74, 75]), row6(5, [80, 81, 82, 83, 84, 85]), row6(10, [90, 91, 92, 93, 94, 95])].join("\n"), ct = costTables(tbl);
  check("CP25 成本分析比值表：讀 35 歲男那一欄", ct.length === 1 && ct[0].term === 6 && ct[0].age === 35 && ct[0].v.join() === "41,51,61,71,81,91", JSON.stringify(ct));
  const reg = { cost: tbl + "\n利率1.75%", cv: [], sec: {}, div: "", loading: [], files: [], info: {} }, sv = { id: "T1", _layer: "savings" };
  check("CP25 第 1 年損耗＝1 − 第 1 年比值 × 1.0175；沒印 1.75% 的不算", TRAD.loss_y1(null, sv, reg).display === "58%" && TRAD.loss_y1(null, sv, { ...reg, cost: tbl }) === null);
  const D = (t) => new Doc([t], "clause"), q = (k, t, p = sv) => TRAD[k](D(t), p, null);
  check("CP25 身故金算法：三者取大；看不懂其中一項就不填", q("death_calc", "被保險人於本契約有效期間內身故者,本公司按下列三者之最大值給付身故保險金:一、身故時之當年度保險金額。二、身故時之保單價值準備金乘以附表比率。三、年繳保險費總和之一點零六倍。").display === "當年度保額、保價金×比率、已繳保費×1.06取大" && q("death_calc", "被保險人於本契約有效期間內身故者,本公司按下列二者之最大值給付身故保險金:一、身故時之當年度保險金額。二、身故時之神秘數額。") === null);
  check("CP25 條款抽不出字的（掃描檔）不寫「未提供」", q("reduced_paidup", "亂碼") === null && q("installment_option", "亂碼") === null && q("extra_benefits", "亂碼") === null && q("installment_option", "本公司按約定給付保險金").absent === true);
}

// ---------- CP23 PDF 分段下載（F78） ----------
{
  const PDF = await import("../api/pdf.js"), clauses = (await import("../api/_agent/data.js")).docs().clauses, real = globalThis.fetch, env = process.env.VERCEL;
  const SZ = PDF.HEAD + PDF.PART * 2 + 777, body = Buffer.alloc(SZ); for (let i = 0; i < SZ; i++) body[i] = (i * 31 + (i >> 9)) & 255; body.write("%PDF-1.4\n");
  const ask = (q) => PDF.GET(new Request("http://x/api/pdf?doc=clause&" + q)), bytes = async (r) => Buffer.from(await r.arrayBuffer());
  const KB = "&kb=" + PDF.PART / 1024; let mode = "range", calls = 0, stuck = 0;
  try {
    delete process.env.VERCEL; PDF.setHosted({});
    clauses.P9998 = { status: "ok", url: "https://insurer.example/big.pdf" }; clauses.P9997 = { status: "ok", url: "https://www.taiwanlife.com/portal-api/File/1" };
    globalThis.fetch = async (u, o) => {
      calls++;
      const m = /bytes=(\d+)-(\d+)/.exec((o.headers || {}).range || "");
      if (stuck > 0) { stuck--; return new Promise((_, no) => o.signal.addEventListener("abort", () => no(new Error("abort")))); }
      if (mode === "flaky" && calls === 1) return new Response("", { status: 503 });
      if (mode === "down") return new Response("", { status: 503 });
      if (mode === "html") return new Response("<html>" + "x".repeat(2000), { status: 200 });
      if (mode === "whole" || !m) return new Response(body, { status: 200 });
      const b = body.subarray(+m[1], +m[2] + 1); return new Response(b, { status: 206, headers: { "content-range": `bytes ${m[1]}-${+m[1] + b.length - 1}/${SZ}` } });
    };
    for (const md of ["range", "whole"]) {
      mode = md; const rs = []; for (let k = 0; k < 4; k++) rs.push(await ask(`id=P9998&part=${k}${k ? "&size=" + SZ + KB : ""}`));
      check(`CP23 分段接起來跟原檔一樣（保險公司${md === "range" ? "支援" : "不支援"}分段），CDN 可以快取`, rs.every((r) => r.status === 200 && r.headers.get("x-pdf-size") === String(SZ) && /s-maxage/.test(r.headers.get("cache-control"))) && Buffer.concat(await Promise.all(rs.map(bytes))).equals(body));
    }
    mode = "range";
    check("CP23 檔案換過（大小不同）回 409；超出範圍、不是整數、沒給大小、每段大小不同（舊網頁）回 400", (await ask(`id=P9998&part=1&size=${SZ - 5}${KB}`)).status === 409 && (await Promise.all(["part=9&size=" + SZ + KB, "part=-1", "part=1.5&size=" + SZ + KB, "part=1", "part=x", "part=1&size=" + SZ, "part=1&kb=512&size=" + SZ].map((q) => ask("id=P9998&" + q)))).every((r) => r.status === 400));
    mode = "html"; const h = await ask("id=P9998&part=0"); mode = "down"; const d = await ask("id=P9998&part=0"); mode = "range";
    check("CP23 防護頁、保險公司錯誤都回 502，而且不快取", [h, d].every((r) => r.status === 502 && r.headers.get("cache-control") === "no-store"));
    stuck = 1; const t0 = Date.now(), s1 = await ask("id=P9998&part=1&size=" + SZ + KB), ms = Date.now() - t0; mode = "flaky"; calls = 0; const s2 = await ask("id=P9998&part=1&size=" + SZ + KB); mode = "range";
    check("CP23 第一個連線卡住或失敗時再問一次，不用等到逾時", s1.status === 200 && ms < 4000 && s2.status === 200 && calls === 2, `${s1.status} ${ms}ms ${s2.status} ${calls}`);
    process.env.VERCEL = "1"; calls = 0; const b0 = await ask("id=P9997&part=0"), b1 = await ask("id=P9997");
    check("CP23 正式網站抓不到的公司（F74）直接回 blocked，不去連線", calls === 0 && (await b0.json()).error === "blocked" && (await b1.json()).error === "blocked");
    PDF.setHosted({ "P9997|clause": "https://x1.public.blob.vercel-storage.com/insurer-pdf/P9997-clause.pdf" });
    check("CP23 放到檔案空間之後就照常分段讀", (await ask("id=P9997&part=0")).status === 200 && calls === 1);
  } finally { globalThis.fetch = real; delete clauses.P9998; delete clauses.P9997; PDF.setHosted(null); if (env === undefined) delete process.env.VERCEL; else process.env.VERCEL = env; }
  const js = readFileSync(resolve(ROOT, "js/compare.js"), "utf8"), m = /PDF_HEAD = (\d+) \* 1024, PDF_PART = (\d+) \* 1024/.exec(js);
  check("CP23 瀏覽器與伺服器的分段大小一樣", m && +m[1] * 1024 === PDF.HEAD && +m[2] * 1024 === PDF.PART);
}

// ---------- CP27 資料來源清單（F64，PDF 附錄） ----------
{
  const rd = (f) => JSON.parse(readFileSync(resolve(ROOT, f), "utf8"));
  const docs = { clauses: rd("data/clauses/clauses.json"), prospectus: rd("data/prospectus/prospectus.json"), fields: rd("data/compare-fields.json"), registry: rd("data/prospectus/insinfo-links.json"), registryPdf: rd("data/clauses/insinfo.json") };
  const tb = CC.build(X.products, ["P400", "P538"], { meta: X.meta, docs }), ls = CC.sourceDocs(tb), of = (id, doc) => ls.filter((d) => d.product === id && d.doc === doc);
  const c4 = of("P400", "clause"), s4 = of("P400", "prospectus");
  check("CP27 同一份文件只列一筆，有商品全名、文號、日期、頁碼（由小到大不重複）", c4.length === 1 && s4.length === 1 && c4[0].title === "法商法國巴黎人壽享富足外幣變額年金保險(乙型)" && /^\d{4}-\d\d-\d\d$/.test(c4[0].date) && s4[0].filing === docs.prospectus.P400.filing && s4[0].date === "2026-07"
    && c4[0].pages.length > 1 && c4[0].pages.every((n, i, a) => !i || n > a[i - 1]) && !c4[0].url.includes("#"), JSON.stringify([c4, s4]));
  // 沒有文件類別的來源（官網宣告利率、銀行官網保險商品頁，F148）用名稱區分，一個來源一筆
  const used = (id) => new Set(tb.groups.flatMap((g) => g.rows).map((r) => r.cells[id]).filter((c) => !c.missing && !c.na).map((c) => c.source.doc || c.source.label)), key = (x) => x.doc || x.name;
  check("CP27 表上有值的格子用到的文件都在清單裡，沒用到的不列", ["P400", "P538"].every((id) => [...used(id)].every((d) => ls.filter((x) => x.product === id && key(x) === d).length === 1) && ls.filter((x) => x.product === id).every((x) => used(id).has(key(x)))));
  const only = tb.groups.flatMap((g) => g.rows).filter((r) => r.key === "surrender_schedule");
  check("CP27 只看差異時只算印出來的列；全部「條款未載明」的列不算", CC.sourceDocs(tb, only).every((d) => d.doc === "clause" && d.pages.length === 1) && CC.sourceDocs(tb, tb.groups.flatMap((g) => g.rows).filter((r) => Object.values(r.cells).every((c) => c.missing || c.na))).length === 0);
  const tr = CC.sourceDocs(CC.build(X.products, ["P682", "P711"], { meta: X.meta, docs })), reg = tr.find((d) => d.product === "P682" && d.doc === "registry"), cost = tr.find((d) => d.product === "P682" && d.doc === "cost"), shelf = tr.find((d) => d.product === "P682" && !d.doc);
  check("CP27 非投資型：補上公司全名、觀測站列出分頁、成本分析 PDF 自己一筆（F89）、上架清單寫出銀行", tr[0].title === "法商法國巴黎人壽鴻運滿億分紅終身保險(定期給付型)" && tr.find((d) => d.product === "P711").title.startsWith("凱基人壽恆給利") && cost && cost.name === "保險商品成本分析" && cost.title === tr[0].title && cost.url === "data/clauses/insinfo/P682-cost.pdf" && cost.pages.length && reg.parts.includes("預定附加費用率") && !reg.parts.includes("保險商品成本分析") && shelf.banks && shelf.name === "銀行官網上架清單", JSON.stringify(tr));
}

// ---------- CP29 重查「條款未載明」「不適用」（F88） ----------
{
  const FD = JSON.parse(readFileSync(resolve(ROOT, "data/compare-fields.json"), "utf8")), T = await import("./fields_terms.mjs"), R = await import("./fields_trad.mjs"), { Doc } = await import("./fields_fees.mjs"), d = (id, k) => (FD[id] && FD[id][k] || {}).display;
  const inv = X.products.filter((p) => p.line === "inv" && FD[p.id]), KIND = ["共同基金", "ETF", "全委帳戶", "債券", "結構型商品", "其他（詳見批註條款）"];
  check("CP29 連結投資標的：每張有文件的投資型都有值（P578、P586 補上說明書後也有了），只用這幾種寫法", inv.filter((p) => !d(p.id, "funds")).map((p) => p.id).join() === "" && inv.every((p) => !d(p.id, "funds") || d(p.id, "funds").split("・").every((x) => KIND.includes(x))), inv.filter((p) => !d(p.id, "funds")).map((p) => p.id).join());
  check("CP29 連結投資標的：條款後面附好幾張表時全部都算（P533、P571），停泊標的不算（P534）", d("P533", "funds") === "共同基金・全委帳戶" && d("P571", "funds") === "共同基金・全委帳戶" && d("P534", "funds") === "全委帳戶");
  check("CP29 類全委撥回：凱基的「累積單位數」是再投入，富邦的再投入在批註條款", d("P606", "payout") === "現金／再投入／停泊帳戶" && d("P604", "payout") === "現金／再投入／貨幣帳戶" && d("P580", "payout") === "現金／再投入／停泊帳戶");
  check("CP29 更正：配息頻率不是年金給付頻率、年金下限 3.2 萬日圓、免費提領次數、甲乙戊型分開寫", /JPY 3\.2萬/.test(JSON.stringify(FD.P581.annuity_cap.detail)) && !d("P404", "annuity_freq") && d("P581", "min_amount") === "USD 1萬" && /每年 4 次免費/.test(d("P551", "withdrawal")) && /乙型.*戊型/.test(d("P596", "sa_rule")) && /乙型.*戊型/.test(d("P596", "withdrawal_sa")), [d("P404", "annuity_freq"), d("P581", "min_amount"), d("P551", "withdrawal"), d("P596", "sa_rule"), d("P596", "withdrawal_sa")].join(" | "));
  const doc = (t, k) => new Doc([t], k || "clause"), pay = (t) => (T.payout(doc(t)) || {}).display;
  check("CP29 撥回：只認出一種給付方式時不寫，除非條款寫明其他情況併入保單帳戶價值", !pay("本公司應於該收益實際分配日起算十五日內主動給付之。") && pay("本公司應將當次收益分配金額以匯款方式給付予要保人;帳號錯誤時,將當次收益分配金額併入保單帳戶價值中尚未投入投資標的之未投資金額。") === "現金");
  check("CP29 字形對錯的 PDF：換字前後長度一樣，位置才對得上", ["P689", "P698"].every((id) => { const t = "保單日數 當日數,即所終止 度繳保險費 式之用後的」額"; return R.unmisread(id, t) !== t && R.unmisread(id, t).length === t.length; }) && ["P689", "P698"].every((id) => Object.values(FD[id]).some((f) => f.doc === "clause")));
  const p769 = X.products.find((p) => p.id === "P769"), tb = CC.build(X.products, ["P769", "P695"], { meta: X.meta, docs: { fields: FD } }), fx = row(tb, "fx_handling");
  check("CP29 P769 是新臺幣保單（條款、觀測站、DM 都是）：名稱拿掉「美元」，匯兌處理寫「不適用」", p769.cur === "TWD" && !/美元/.test(p769.name) && (!fx || fx.cells.P769.na));
}

// ---------- CP30 匯出的 Excel 給人看（F91） ----------
{
  // 照 Excel 的算法把「值＋數字格式」變回文字（四捨五入、千分位、引號裡的字照寫）
  const show = (c) => { if (c == null || typeof c !== "object") return String(c); if (!c.fmt) return String(c.v); const m = c.fmt.match(/^(?:"([^"]*)")?(#,##)?0(?:\.(0+))?(%)?(?:"([^"]*)")?$/), d = (m[3] || "").length; let x = (Math.round(+(Math.abs(c.v) * (m[4] ? 100 : 1) * 10 ** d).toPrecision(15)) / 10 ** d).toFixed(d); if (m[2]) x = x.replace(/\B(?=(\d{3})+(?!\d))/g, ""); return `${c.v < 0 ? "-" : ""}${m[1] || ""}${x}${m[4] || ""}${m[5] || ""}`; };
  const norm = (x) => String(x).replace(/,/g, "").replace(/−/g, "-").replace(/([\d.]+)萬$/, (_, n) => String(Math.round(+n * 1e4))), wrong = [], broken = [];
  const { docs: loadDocs } = await import("../api/_agent/data.js"), docs = loadDocs(), all = X.products.map((p) => p.id), sets = [["P400", "P401", "P572", "P555"], ["P683", "P711", "P676", "P722"]];
  for (let i = 0; i + 1 < all.length; i += 8) { const g = all.slice(i, i + 8); if (g.length > 1) sets.push(g); }
  for (const ids of sets) {
    const tb = CC.build(X.products, ids, { meta: X.meta, docs }), xs = CC.exportSheets(tb, { site: "https://x.example/" }), rows = tb.groups.flatMap((g) => g.rows), body = xs[0].rows.filter((r, i) => !xs[0].kinds[i]);
    rows.forEach((r, i) => tb.products.forEach(({ id }, j) => { const c = r.cells[id]; if (r.key !== "currency" && norm(show(body[i][j + 1])) !== norm(c.display)) wrong.push(`${id} ${r.label} ${show(body[i][j + 1])} ≠ ${c.display}`); }));
    for (const x of xs) {
      const hidden = (x.merges || []).flatMap(([a, b, c, d]) => { const o = []; for (let i = a; i <= c; i++) for (let j = b; j <= d; j++) if (i !== a || j !== b) o.push([i, j]); return o; });
      if (x.kinds.length !== x.rows.length || x.rows.some((r) => r.length !== x.cols.length) || hidden.some(([i, j]) => !x.rows[i] || x.rows[i][j] !== "") || x.rows.flat().some((c) => c == null || (typeof c === "object" && c.v == null))) broken.push(`${ids[0]} ${x.name}`);
    }
  }
  check("CP30 Excel 顯示的字跟畫面一樣、值是原始數字（全部商品）", !wrong.length, wrong.slice(0, 8).join("；"));
  check("CP30 每張工作表的列寬一致、合併格不會蓋掉內容、沒有空值", !broken.length, broken.slice(0, 8).join("；"));
  const xs = CC.exportSheets(CC.build(X.products, sets[0], { meta: X.meta, docs })), cmp = xs[0], yr = xs[1].rows;
  check("CP30 比較表：公司與商品全名在表頭、分組是橫幅、凍結表頭、法巴的欄標出來", cmp.rows[3].includes("享富足外幣變額年金保險(乙型)") && cmp.rows[3].includes("享富足外幣變額萬能壽險") && cmp.rows.filter((r, i) => cmp.kinds[i] === "band" && r[0] === "費用").length === 1 && cmp.freeze.join() === "4,1" && cmp.self.join() === "1,2");
  check("CP30 幣別寫全部；分型的解約費率一型一列、都是數字", cmp.rows.find((r) => r[0] === "幣別")[1] === "USD／EUR／AUD／JPY" && ["A", "B"].every((k) => yr.some((r) => r[0].endsWith(`飛揚一生外幣變額年金保險（${k} 型）`) && r.slice(1).every((c) => typeof c.v === "number"))));
  check("CP30 工作表：投資型六張；沒有逐年資料的不放空白工作表", xs.map((x) => x.name).join() === "比較表,逐年費率,說明書範例,資料來源,說明,每格出處" && CC.exportSheets(CC.build(X.products, sets[1], { meta: X.meta, docs })).map((x) => x.name).join() === "比較表,資料來源,說明,每格出處");
}

// ---------- CP31 匯出前勾選欄位（F92） ----------
{
  const { docs: loadDocs } = await import("../api/_agent/data.js"), tb = CC.build(X.products, ["P400", "P401", "P572", "P555"], { meta: X.meta, docs: loadDocs() });
  const all = tb.groups.flatMap((g) => g.rows.map((r) => r.key)), opt = { site: "https://x.example/", exported_at: "2026-12-14 10:00" }, items = (x) => x.rows.filter((r, i) => !x.kinds[i]).map((r) => r[0]);
  const keep = ["currency", "loan_ratio"], some = CC.exportSheets(tb, Object.assign({ only: keep }, opt)), by = (xs, n) => xs.find((x) => x.name === n);
  const labels = tb.groups.flatMap((g) => g.rows).filter((r) => keep.includes(r.key)).map((r) => r.label);
  check("CP31 只匯出勾選的欄位：比較表、每格出處都只有那幾列，沒有欄位的分組不留橫幅", labels.length === 2 && ["比較表", "每格出處"].every((n) => items(by(some, n)).join() === labels.join())
    && by(some, "比較表").kinds.filter((k) => k === "band").length === tb.groups.filter((g) => g.rows.some((r) => keep.includes(r.key))).length);
  check("CP31 沒勾解約費率、說明書範例就沒有那兩張工作表；勾了才有", some.map((x) => x.name).join() === "比較表,資料來源,說明,每格出處" && !!by(CC.exportSheets(tb, { only: ["surrender_schedule"] }), "逐年費率") && !!by(CC.exportSheets(tb, { only: ["av_ratio"] }), "說明書範例"));
  check("CP31 全選跟不給欄位的匯出完全一樣", JSON.stringify(CC.exportSheets(tb, Object.assign({ only: all }, opt))) === JSON.stringify(CC.exportSheets(tb, opt)));
  const pk = CC.pickRows(tb, keep);
  check("CP31 資料來源、公式、取位規則只剩勾選的欄位用到的；原本的表不變", CC.sourceDocs(pk).length > 0 && CC.sourceDocs(pk).length <= CC.sourceDocs(tb).length && CC.sourceDocs(pk).every((d) => d.pages.every((n) => CC.sourceDocs(tb).some((x) => x.product === d.product && x.doc === d.doc && x.pages.includes(n))))
    && !Object.keys(pk.formulas).length && pk.rounding_rules.length < tb.rounding_rules.length && tb.groups.flatMap((g) => g.rows).length === all.length);
}

// ---------- CP32 商品 DM 與官網補的值（F93：data/web-facts.json、tools/web_facts.mjs） ----------
{
  const J = (f) => JSON.parse(readFileSync(resolve(ROOT, f), "utf8")), { webFields, noAccount, TWINS } = await import("./web_facts.mjs"), W = J("data/web-facts.json"), FD = J("data/compare-fields.json"), QD = J("data/compare-quotes.json");
  const M = { sources: { s: { title: "甲銀行網站的商品 DM", url: "https://example.com/a.pdf", as_of: "2026-01" } }, no_account: ["N"], facts: { A: { issue_age: { display: "0–70 歲", value: 70, src: "s", page: 2 }, min_amount: { display: "USD 1萬", src: "s", override: true } } },
    examples: { A: { src: "s", example: { who: "40 歲男", term: "2 年期", pay: "年繳", sa: 100000, premium: 40000, page: 3 }, par: { y10: 250000, y20: 300000, low10: 150000, low20: null, rates: [5.5, 3], page: 3 }, cv1: 10000, ratio: { who: "35 歲男", term: "2 年期", y: { 5: 70, 10: 104 }, rate: 1.75, page: 5 } } } };
  const p = { id: "A", cur: "USD", line: "par", declared: null, banks: [] }, a = webFields(p, M, {}, "par");
  check("CP32 DM 範例換算：年繳保費、槓桿、身故總額比、第 1 年損耗", a.std_premium.display === "USD 4萬（2 年期，保額 USD 10萬）".replace("4萬", "40,000") && a.leverage.value === 1.3 && /累積保費（年繳保費 40,000 × 2 年 ＝ 80,000）/.test(a.leverage.formula) && a.par_death_total.value === 250 && a.loss_y1.value === 75 && a.par_scenario_rates.display === "最可能 5.5%／較低 3.0%" && a.par_surrender_ratio.value === 104);
  check("CP32 每個值都帶標題、網址、頁碼、日期", Object.values(a).every((f) => f.doc === "web" && f.title && f.url && f.as_of) && a.issue_age.page === 2);
  const h = webFields(p, M, { issue_age: { display: "0–80 歲" }, min_amount: { display: "USD 2萬" }, par_scenario_rates: { display: "最可能 3.5%" }, pay_term: { display: "2 年／6 年" } }, "par");
  check("CP32 條款、說明書已經有的不蓋掉；情境報酬率跟條款不一樣時不換", !h.issue_age && !h.min_amount && !h.par_scenario_rates && h.par_surrender_ratio.display === "2 年 104%");
  check("CP32 條款只寫「依公司網站公告」的，換成官網的金額", webFields(p, M, { min_amount: { display: "依公司網站公告" } }, "par").min_amount.display === "USD 1萬");
  check("CP32 沒有貨幣帳戶的寫「無（無貨幣帳戶）」，有值的不動", noAccount({ id: "N" }, M, {}).declared_rate.value === 0 && !noAccount({ id: "N" }, M, { declared_rate: {} }).declared_rate && !noAccount(p, M, {}).declared_rate);
  const ids = new Set(X.products.concat(X.retired || [], X.dropped || []).map((x) => x.id)), web = Object.entries(FD).filter(([k]) => k !== "_meta").flatMap(([id, o]) => Object.entries(o).filter(([, f]) => f.doc === "web").map(([k, f]) => [id, k, f]));
  check("CP32 真資料：補的值都在收錄過的商品上、來源都查得到", web.length > 800 && web.every(([id]) => ids.has(id)) && Object.entries(W.facts).every(([id, o]) => ids.has(id) && Object.values(o).every((f) => W.sources[f.src])) && Object.values(W.examples).every((e) => W.sources[e.src]));
  check("CP32 真資料：投保年齡下限小於上限、宣告利率與槓桿在合理範圍", web.every(([, k, f]) => (k !== "issue_age" || (() => { const [x, y] = f.display.match(/\d+/g).map(Number); return x < y && y === f.value && y <= 90; })()) && (k !== "declared_rate" || f.value == null || f.value < 5) && (k !== "leverage" || ((f.value >= 1 || (/累積保費/.test(f.formula) && f.value > 0.5)) && f.value < 400) || f.display === "813.0 倍" && /1 年期/.test(JSON.stringify(f.detail)))));
  check("CP32 同一份核准文件的兩張：條款讀到的值一樣", Object.entries(TWINS).every(([x, y]) => Object.entries(FD[y]).every(([k, f]) => f.doc === "web" || k === "code" || FD[x][k].display === f.display) && Object.keys(QD[x]).length === Object.keys(QD[y]).length));
  const docs = { clauses: CL, prospectus: J("data/prospectus/prospectus.json"), fields: FD }, c = row(CC.build(X.products, ["P405", "P431"], { meta: X.meta, docs }), "declared_rate").cells, b = row(CC.build(X.products, ["P405", "P431"], { meta: X.meta, docs }), "issue_age").cells.P405;
  check("CP32 畫面：官網宣告利率有出處；DM 連到那一頁；沒有帳戶的是「無」不是缺資料", c.P405.source.web && c.P405.source.label === "法巴人壽官網宣告利率" && !c.P431.missing && /\.pdf.*#page=6$/.test(b.source.url) && b.source.kind === "clause" && b.source.as_of);
}

// ---------- CP33 商品上下架（F109：js/data-fixes.js 的 INV、SHELF_NEW、OFF、BANK_OFF、SHELF_ADD、SHELF_OFF） ----------
{
  const by = Object.fromEntries(X.products.map((p) => [p.id, p])), R = X.retired || [], FD = JSON.parse(readFileSync(resolve(ROOT, "data/compare-fields.json"), "utf8"));
  const added = X.products.filter((p) => p.added), inv = added.filter((p) => p.line === "inv");
  const addedAll = added.concat((X.dropped || []).filter((p) => p.added)).sort((a, b) => +a.id.slice(1) - +b.id.slice(1));   // F114 不收錄的 P789 也是這次加的
  check("CP33 加 23 張（P776–P798）、移出 2 張；meta 的張數跟著改（F114 之後 384 張，F157 移出已停售的 16 張後 368 張）", X.products.length === 368 && X.meta.counts.products === 368 && addedAll.length === 23 && addedAll.every((p, i) => p.id === "P" + (776 + i)) && new Set(X.products.map((p) => p.id)).size === 368);
  check("CP33 新的投資型都有條款網址、核准日與清單出處，條款抽得到欄位", inv.length === 15 && inv.every((p) => p.auto && p.src && p.versions.length === 1 && p.launch === p.versions[0].d.slice(0, 7) && p.added.url && p.added.as_of && FD[p.id] && Object.keys(FD[p.id]).length > 10));
  const LIST_BANK = { mega: "兆豐銀行", sinopac: "永豐銀行", hncb: "華南銀行" };   // F148 起別家銀行的清單也對得到，第一家仍是加進來時那家
  check("CP33 新的上架清單商品：第一家是加進來時那家銀行、戰場在收錄範圍", added.filter((p) => p.shelf).every((p) => p.banks[0] === LIST_BANK[p.added.list] && ["par", "usd", "mort"].includes(p.line) && p.added.list));
  check("CP33 下架的移到 retired，編號不再用、狀態「已下架」附依據", R.filter((p) => p.status === "已下架").map((p) => p.id).join() === "P681,P729" && R.filter((p) => p.status === "已下架").every((p) => p.status === "已下架" && p.retired.date === "2026-12-14" && p.retired.url) && !by.P681 && !by.P729);
  check("CP33 別家還在賣的只拿掉永豐（F148 起另外對到的銀行接在後面）", by.P697.banks[0] === "華南銀行" && by.P739.banks[0] === "兆豐銀行" && ![by.P697, by.P739].some((p) => p.banks.includes("永豐銀行")) && by.P739.pros[0] === `${by.P739.banks.length} 家銀行上架（${by.P739.banks.join("、")}）`);
  const sb = Object.fromEntries(X.shelf.banks.map((b) => [b.id, b])), live = (b) => b.items.filter((i) => !i.removed);
  check("CP33 上架清單：兆豐 108、永豐 19（4 列下架、4 列新上架），張數與各公司數重算", sb.b_mega.count === 108 && live(sb.b_mega).length === 108 && sb.b_sinopac.count === 19 && sb.b_sinopac.items.filter((i) => i.removed === "2026-12-14").length === 4 && ["b_hncb", "b_mega", "b_sinopac"].reduce((n, k) => n + sb[k].count, 0) === 246 && X.meta.counts.shelf === X.shelf.banks.reduce((n, b) => n + b.count, 0) && Object.values(sb.b_sinopac.by_company).reduce((a, b) => a + b, 0) === 19);
  const Y = JSON.parse(JSON.stringify(RAW)); globalThis.DATA_FIXES.apply(Y); const again = globalThis.DATA_FIXES.apply(Y);
  check("CP33 重複套用不會重複加、重複移出", again.length === 0 && Y.products.length === 368 && Y.retired.length === 18 && Y.dropped.length === 13 && Y.shelf.banks.find((b) => b.id === "b_mega").items.length === 108);
}

// ---------- CP35 不收錄（F114：js/data-fixes.js 的 DROP；只留查得到、能完整建表的） ----------
{
  const D = X.dropped || [], ids = D.map((p) => p.id), all = new Set(X.products.map((p) => p.id).concat((X.retired || []).map((p) => p.id), ids));
  const WANT = ["P404", "P497", "P583", "P643", "P644", "P645", "P649", "P651", "P667", "P668", "P669", "P671", "P789"];
  check("CP35 不收錄 13 張移到 dropped：編號不再用、狀態「不收錄」、日期與原因", ids.slice().sort().join() === WANT.join() && D.every((p) => p.status === "不收錄" && p.dropped.date === "2026-12-15" && p.dropped.why.length > 10) && WANT.every((id) => !X.products.some((p) => p.id === id)) && all.size === 384 + 2 + 13);
  const J = (f) => JSON.parse(readFileSync(resolve(ROOT, f), "utf8")), files = ["data/clauses/clauses.json", "data/prospectus/prospectus.json", "data/compare-fields.json", "data/prospectus/insinfo-links.json", "data/positioning-fees.json"];
  const left = files.flatMap((f) => { const o = J(f), m = o.products && !Array.isArray(o.products) ? o.products : o; return WANT.filter((id) => m[id]).map((id) => f + ":" + id); });
  const hosted = Object.keys(J("data/pdf-hosted.json")).filter((k) => WANT.includes(k.split("|")[0]));
  check("CP35 不收錄的商品不留在比較表資料檔與檔案空間清單裡", !left.length && !hosted.length, left.concat(hosted).join(" "));
}

// ---------- CP34 投資標的比較（F110–F113：data/fund-links.json、比較表的「投資標的」組、標的視窗、停用模擬標的） ----------
{
  const FL = JSON.parse(readFileSync(resolve(ROOT, "data/fund-links.json"), "utf8")), pids = Object.keys(FL).filter((k) => !k.startsWith("_")), pool = FL._funds;
  const docs = { prospectus: JSON.parse(readFileSync(resolve(ROOT, "data/prospectus/prospectus.json"), "utf8")), fields: JSON.parse(readFileSync(resolve(ROOT, "data/compare-fields.json"), "utf8")), funds: FL };
  const mock = new Set(CC.FUNDS.filter((f) => f.type !== "money").map((f) => f.name)), refs = pids.flatMap((id) => FL[id].funds);
  check("CP34 fund-links 格式：每檔有名稱、類型、說明書頁碼；沒有模擬標的的名稱", pids.length >= 4 && refs.every(([k, page]) => pool[k] && pool[k].name && CC.FUND_KINDS.includes(pool[k].type) && page >= 1) && !Object.keys(pool).some((k) => /^T\d+$/.test(k)) && !Object.values(pool).some((f) => mock.has(f.name)), pids.length);   // 貨幣帳戶不比名稱：「美元貨幣帳戶」是法巴說明書真的名稱
  check("CP34 fund-links：法巴 demo 那張（P400）與同類（P402、P411、P436）都在，同一張保單裡沒有重複", ["P400", "P402", "P411", "P436"].every((id) => FL[id]) && pids.every((id) => new Set(FL[id].funds.map((r) => r[0])).size === FL[id].funds.length));
  const other = X.products.find((p) => p.line === "inv" && p.co !== "cardif" && !FL[p.id]), t = CC.build(X.products, ["P400", "P411", other.id], { meta: X.meta, docs });
  const g = t.groups.find((x) => x.id === "funds"), cell = (k, id) => row(t, k).cells[id];
  check("CP34 投資標的組：id 不改、名稱「投資標的」、跟其他組分開（section）、在最後一組", g && g.label === "投資標的" && g.section && t.groups[t.groups.length - 1] === g && g.rows.map((r) => r.key).join() === "fund_n_fund,fund_n_etf,fund_n_managed,fund_n_money,payout,declared_rate,fund_rebate,funds", g && g.rows.map((r) => r.key).join());
  const counts = (id) => CC.policyFunds(X.products, id, { docs }).counts;
  check("CP34 檔數一致：表上的檔數＝視窗清單裡那一類的檔數", ["P400", "P411"].every((id) => ["fund", "etf", "managed"].every((k) => (counts(id)[k] ? cell("fund_n_" + k, id).value === counts(id)[k] && cell("fund_n_" + k, id).display === `${counts(id)[k].toLocaleString("en-US")} ${k === "managed" ? "個" : "檔"}` : cell("fund_n_" + k, id).display === "無"))) && cell("fund_n_fund", "P411").display === "451 檔" && cell("fund_n_managed", "P400").display === "9 個");
  check("CP34 全委帳戶展開看帳戶名稱與代操投信；貨幣帳戶寫幣別", cell("fund_n_managed", "P400").detail.length === 9 && cell("fund_n_managed", "P400").detail.every(([n, m]) => /投資帳戶/.test(n) && /投信|投顧/.test(m)) && /^USD、/.test(cell("fund_n_money", "P400").display));
  {   // CP55（2026-12-18）：全委帳戶的側邊面板依代操機構分組、撥回方式放標籤，不再一列一列「帳戶名 → 投信」
    const cj = readFileSync(resolve(ROOT, "js/compare.js"), "utf8"), html = readFileSync(resolve(ROOT, "index.html"), "utf8");
    check("CP55 全委帳戶側邊面板：依代操機構分組（組名後面括號帳戶數）、帳戶名拿掉公司名與「委託…運用操作」、月撥現／轉投入放標籤、同一帳戶併成一列",
      /key === "fund_n_managed" && !c\.na && \(c\.detail \|\| \[\]\)\.length \? acctList\(c\.detail\)/.test(cj) && /c\.na \|\| acct \? \[\]/.test(cj) && /月撥現\|季撥現\|雙週撥現\|轉投入\|累積/.test(cj)
      && /運用操作/.test(cj) && /cx-acct-n">（\$\{xs\.length\}）/.test(cj) && /\.cx-acct-g li \{/.test(html) && /\.cx-acct-tag \{/.test(html));
  }
  check("CP34 沒資料不給連結：「標的比較」寫「條款未載明」，沒有連結；有資料的連到視窗", cell("funds", other.id).missing && cell("funds", other.id).display === CC.MISSING_TEXT && !cell("funds", other.id).link && cell("funds", "P400").link === "funds" && throws(() => CC.policyFunds(X.products, other.id, { docs })).code === "not_found");
  check("CP34 通路報酬照抄說明書、每家一行，點了開說明書那一頁", cell("fund_rebate", "P400").display === "通路服務費分成 不多於 1.0%" && cell("fund_rebate", "P400").detail.length === FL.P400.rebates.length && cell("fund_rebate", "P400").source.doc === "prospectus" && cell("fund_rebate", "P400").source.page === 5 && cell("fund_rebate", "P400").source.jump);
  const rb = (rebates) => row(CC.build(X.products, ["P400", "P411"], { meta: X.meta, docs: Object.assign({}, docs, { funds: Object.assign({}, FL, { P400: Object.assign({}, FL.P400, { rebates }) }) }) }), "fund_rebate").cells.P400.display;
  check("CP34 通路報酬：多家不一樣時寫最小到最大，不換算成單一數字", rb([{ inst: "甲投信", share: "不多於 0.5%", page: 5 }, { inst: "乙投信", share: "不多於 1.0%", page: 5 }]) === "通路服務費分成 不多於 0.5%–1.0%" && rb([{ inst: "甲投信", share: "無", page: 5 }, { inst: "乙投信", share: "1%", page: 5 }]) === "通路服務費分成 0%–1%");
  const t2 = CC.build(X.products, ["P400", "P402"], { meta: X.meta, docs }), keys2 = t2.groups.flatMap((x) => x.rows.map((r) => r.key));
  check("CP34 檔數列大家都「無」就不出現（P400、P402 都沒有共同基金、ETF）", !keys2.includes("fund_n_fund") && !keys2.includes("fund_n_etf") && keys2.includes("fund_n_managed"));
  const allKeys = [t, t2, CC.build(X.products, ["P528", "P400"], { meta: X.meta, docs })].flatMap((x) => x.groups.flatMap((y) => y.rows.map((r) => r.key)));
  check("CP34 停利不在保險商品表", !allKeys.some((k) => /stop/.test(k)));
  const L = CC.policyFunds(X.products, "P400", { docs }), mine = new Set(FL.P400.funds.map((r) => r[0])), notMine = FL.P411.funds.map((r) => r[0]).find((k) => !mine.has(k));
  check("CP34 視窗只列這張保單的標的；別張的標的、超過 10 檔沒挑都回錯", L.total === 17 && L.funds.every((f) => mine.has(f.id)) && throws(() => CC.buildPolicyFunds(X.products, "P400", [L.funds[0].id, notMine], { docs })).code === "not_found" && throws(() => CC.buildPolicyFunds(X.products, "P400", null, { docs })).code === "bad_request" && throws(() => CC.buildPolicyFunds(X.products, "P400", L.funds.slice(0, 11).map((f) => f.id), { docs })).code === "bad_request");
  const managed = L.funds.filter((f) => f.type === "managed").map((f) => f.id), ft = CC.buildPolicyFunds(X.products, "P400", managed, { docs }), fr = (k) => ft.products.map((p) => row(ft, k).cells[p.id]);
  check("CP34 視窗：全委帳戶 9 個一張表；每一格的來源是說明書那一頁，可以跳 PDF", ft.kind === "funds" && ft.products.length === 9 && ft.groups.every((x) => x.rows.every((r) => ft.products.every((p) => r.cells[p.id].na || (r.cells[p.id].source.doc === "prospectus" && r.cells[p.id].source.page >= 1 && r.cells[p.id].source.jump)))) && ft.policy.id === "P400");
  const a = ft.products.findIndex((p) => /風險管理策略.*月撥現/.test(p.name));
  check("CP34 視窗：P400 風險管理策略帳戶（月撥現）照抄說明書", a >= 0 && fr("risk")[a].display === "RR3" && fr("fee_acct")[a].display === "1.70%" && fr("fee_trust")[a].display === "不多於0.7%" && fr("ret_y1")[a].value === 13.12 && fr("payout_rate")[a].display === "每單位 0.0583 美元" && fr("payout_freq")[a].display === "月" && fr("rebate")[a].display === "通路服務費分成不多於 1.0%" && fr("risk")[a].source.page === 10, a >= 0 && JSON.stringify(fr("payout_rate")[a].display));
  check("CP34 null 顯示「條款未載明」：停利機制沒寫的每一格", fr("stop_profit").every((c) => c.missing && c.display === CC.MISSING_TEXT));
  check("CP34 視窗：只有 ETF 才有的列，挑的都不是 ETF 時不出現", !ft.groups.flatMap((x) => x.rows).some((r) => ["fee_buy", "fee_redeem"].includes(r.key)) && CC.buildPolicyFunds(X.products, "P400", [managed[0]], { docs }).products.length === 1);
  const cjs = readFileSync(resolve(ROOT, "js/compare.js"), "utf8"), api = readFileSync(resolve(ROOT, "js/api.js"), "utf8");
  check("CP34 不放模擬：SHOW_FUNDS 是 false，tab=funds 的舊網址回到保險商品表，挑商品清單沒有模擬標的", /const SHOW_FUNDS = false;/.test(cjs) && /q\("tab"\) !== "funds" \|\| SHOW_FUNDS\) \? q\("tab"\) : "ins"/.test(cjs) && /funds: \[\],/.test(api) && !/C\.FUNDS/.test(api));
}

// ---------- CP37 投資標的補齊（F120：貨幣帳戶的列、跨頁的列接起來、投資標的區塊可以收合） ----------
{
  const FL = JSON.parse(readFileSync(resolve(ROOT, "data/fund-links.json"), "utf8")), pool = FL._funds;
  const docs = { prospectus: JSON.parse(readFileSync(resolve(ROOT, "data/prospectus/prospectus.json"), "utf8")), fields: JSON.parse(readFileSync(resolve(ROOT, "data/compare-fields.json"), "utf8")), funds: FL };
  const L = CC.policyFunds(X.products, "P485", { docs }), money = L.funds.filter((f) => f.type === "money").map((f) => f.id);
  const mt = CC.buildPolicyFunds(X.products, "P485", money.slice(0, 3), { docs }), keys = mt.groups.flatMap((g) => g.rows.map((r) => r.key)), mc = (k) => mt.products.map((p) => mt.groups.flatMap((g) => g.rows).find((r) => r.key === k).cells[p.id]);
  check("CP37 只比貨幣帳戶：只有說明書印的列（類型、幣別、管理機構、投資內容），沒有整排「條款未載明」", keys.join() === "type,currency,manager,content" && mc("content").every((c) => /計息利率計息/.test(c.display) && !c.missing) && mc("currency").map((c) => c.display).join() === "USD,EUR,GBP", keys.join());
  const mix = CC.buildPolicyFunds(X.products, "P485", [money[0], L.funds.find((f) => f.type === "managed").id], { docs }), mr = (k) => mix.groups.flatMap((g) => g.rows).find((r) => r.key === k);
  check("CP37 貨幣帳戶跟全委帳戶一起比：貨幣帳戶的風險、費用、報酬、通路報酬寫「不適用」，全委帳戶照常", ["risk", "fee_mgmt", "ret_y1", "rebate"].every((k) => mr(k).cells[mix.products[0].id].na) && mr("risk").cells[mix.products[1].id].display === "RR3" && mr("content").cells[mix.products[1].id].na);
  const all = Object.values(pool);
  check("CP37 抽取：投資區域沒有混進說明小欄（配息來源、撥回機制）；貨幣帳戶沒有通路報酬", !all.some((f) => /本金|撥回|配息/.test(f.region || "")) && all.filter((f) => f.type === "money").every((f) => !f.rebate_text));
  const p417 = FL.P417.funds.map((r) => pool[r[0]]), sus = p417.find((f) => /^安聯全球永續發展基金/.test(f.name));
  check("CP37 抽取：一列跨兩頁的接起來（P417 安聯全球永續發展基金：名稱、區域、管理機構完整）；級別名稱「(月配息)」保留", sus && /\(月配息\)-美元$/.test(sus.name) && sus.region === "全球(投資海外)" && sus.manager === "Allianz Global Investors GmbH", sus && JSON.stringify([sus.name, sus.region, sus.manager]));
  const managed = Object.keys(FL).filter((k) => /^P/.test(k)).flatMap((k) => FL[k].funds.map((r) => pool[r[0]])).filter((f) => f.type === "managed" && /委託(.+?)運用操作/.test(f.name));
  check("CP37 抽取：全委帳戶的通路報酬對到代操的投信（不是保險公司自己的名字）", managed.length && managed.filter((f) => f.rebate_text).length / managed.length > 0.8);
  const inv = X.products.filter((p) => p.line === "inv"), has = (co) => inv.filter((p) => p.co === co && FL[p.id]).length;
  check("CP37 五家都有標的資料：有說明書的投資型幾乎都抽到（法巴 117、國泰 48、富邦 20、凱基 38、台灣人壽 19 張以上；F157 移出法巴已停售的 8 張）", has("cathay") >= 48 && has("fubon") >= 20 && has("kgi") >= 38 && has("taiwanlife") >= 19 && has("cardif") >= 117, ["cardif", "cathay", "fubon", "kgi", "taiwanlife"].map(has).join());
  const one = (pid, re) => FL[pid].funds.map((r) => pool[r[0]]).find((f) => re.test(f.name)) || {};
  const s1 = one("P781", /^摩根多重收益基金$/), s2 = one("P580", /好順利.*N1/), s3 = one("P596", /^摩根太平洋證券基金$/), s4 = one("P652", /^PIMCO 全球投資級別債券基金-E 級類別/);
  check("CP37 其他公司照抄說明書（國泰 P781、富邦 P580、凱基 P596、台灣人壽 P652 各一檔）",
    s1.type === "fund" && s1.risk === 3 && s1.ret.y1 === 12.62 && s1.fees.mgmt === "1.25%" && s2.type === "managed" && s2.fees.trust === "不多於0.5%" && s2.ret.y1 === 8.5 && s2.payout.has
    && s3.risk === 5 && s3.ret.y3 === 67.49 && s4.ret.y1 === 5.81 && s4.fees.mgmt === "單一行政管理費1.39%", JSON.stringify([s1.ret, s2.fees, s3.ret, s4.fees]));
  check("CP37 國泰的貨幣市場型基金算共同基金（有費用、績效），不是保險公司的貨幣帳戶", inv.filter((p) => p.co === "cathay" && FL[p.id]).every((p) => FL[p.id].funds.every((r) => pool[r[0]].type !== "money")) && Object.values(pool).some((f) => f.type === "fund" && /貨幣市場/.test(f.kind || "")));
  const cjs = readFileSync(resolve(ROOT, "js/compare.js"), "utf8");
  check("CP37 投資標的區塊可以收合：組名是展開按鈕，預設收起來，列印時全部展開；小助手跳到這區的列會先展開", /const SEC = \(g\) => "_sec:" \+ g\.id/.test(cjs) && /const open = !!\(st\.print \|\| st\.open\[SEC\(g\)\]\)/.test(cjs) && /data-open="\$\{SEC\(g\)\}" aria-expanded/.test(cjs) && /g && g\.section && SEC\(g\)/.test(cjs));
}

// ---------- CP38 原文都在網站裡的檢視器開（F121：DM、官網 PDF 經 /api/pdf 轉送、欄頭與商品開發的條款原文、只有頁碼的格子） ----------
{
  const W = JSON.parse(readFileSync(resolve(ROOT, "data/web-pdf.json"), "utf8")), CF = JSON.parse(readFileSync(resolve(ROOT, "data/compare-fields.json"), "utf8"));
  const webUrls = new Set(Object.values(CF).flatMap((o) => (o && typeof o === "object" ? Object.values(o) : [])).filter((f) => f && f.doc === "web" && f.url).map((f) => f.url.replace(/#.*$/, "")));
  const ids = Object.keys(W.docs || {});
  check("CP38 data/web-pdf.json：編號是網址 sha1 前 12 碼，網址都是比較表 DM、官網格子用的", ids.length > 50 && ids.every((k) => /^[0-9a-f]{12}$/.test(k) && webUrls.has(W.docs[k])), `${ids.length}`);
  const rectOk = (h) => Array.isArray(h) && h.every((x) => Number.isInteger(x.page) && x.page > 0 && Array.isArray(x.rects) && x.rects.every((r) => r.length === 4 && r.every((v) => v >= 0 && v <= 1)));
  const blocked = new RegExp(readFileSync(resolve(ROOT, "api/pdf.js"), "utf8").match(/const BLOCKED = \/(.+)\/i;/)[1], "i");
  check("CP38 擋 Vercel 的網站（台灣人壽、富邦）的 PDF 不列，照舊另開分頁", ids.every((k) => !blocked.test(W.docs[k])));
  check("CP38 螢光筆位置格式對（頁碼、0–1 的方框）", Object.values(W.hl || {}).every((o) => Object.values(o).every(rectOk)) && Object.keys(W.hl || {}).length > 30);
  const { target, setWeb } = await import("../api/pdf.js");
  setWeb({ abcdef012345: "https://example.com/a.pdf" });
  check("CP38 /api/pdf 的 doc=web 只送清單上的編號", target("abcdef012345", "web").url === "https://example.com/a.pdf" && target("abcdef012346", "web") === null && target("../x", "web") === null && target("P400", "web") === null);
  setWeb(null);
  const cjs = readFileSync(resolve(ROOT, "js/compare.js"), "utf8");
  check("CP38 欄頭「開啟條款原文」在檢視器開，不是另開保險公司網址", /data-clause="\$\{esc\(p\.id\)\}"/.test(cjs) && !/class="cx-hb" href=/.test(cjs) && /\[data-clause\]"\)\.forEach\(\(b\) => \(b\.onclick = \(\) => \{[^\n]*openPdf\(/.test(cjs));
  check("CP38 DM、官網是 PDF 的在檢視器開（doc web）；只有頁碼的條款、說明書格子也有連結", /openPdf\(\{ pid: web\.id, doc: "web"/.test(cjs) && /s\.page && \(k === "clause" \|\| k === "ai"\)/.test(cjs));
  const pjs = readFileSync(resolve(ROOT, "js/position.js"), "utf8"), gjs = readFileSync(resolve(ROOT, "js/pages.js"), "utf8");
  check("CP38 商品開發的「條款原文」、商品頁的「原始文件」（條款）在檢視器開", /R\.openClausePdf\(\{ pid: s\.id/.test(pjs) && !/cx-src-a" href=/.test(pjs) && /R\.openClausePdf\(\{ pid: p\.id, doc: "clause"/.test(gjs));
  const site = JSON.parse(readFileSync(resolve(ROOT, "data/site-pdf.json"), "utf8"));
  check("CP38 網站裡放的 PDF 都在（data/site-pdf/）", Object.entries(site).filter(([k]) => k !== "_說明").every(([, f]) => existsSync(resolve(ROOT, f))) && site["P635|prospectus"] && site["P640|prospectus"]);
}

// ---------- CP39 小助手可以切大小視窗（F122） ----------
{
  const ajs = readFileSync(resolve(ROOT, "js/assistant.js"), "utf8"), html = readFileSync(resolve(ROOT, "index.html"), "utf8"), en = readFileSync(resolve(ROOT, "js/i18n-en.js"), "utf8");
  check("CP39 標題列有切換大小的按鈕，按了切 .big、記在 radar-asst-size-v1，打開時照上次的大小", /id="asstSz"/.test(ajs) && /const SIZE_KEY = "radar-asst-size-v1"/.test(ajs) && /box\.classList\.toggle\("big", big\)/.test(ajs) && /asstSz"\)\.onclick = \(\) => setSize\(!big\)/.test(ajs) && /setSize\(big\);/.test(ajs));
  check("CP39 大視窗的樣式：寬 760、高度貼齊畫面；窄螢幕佔滿；英文介面有按鈕名稱", /\.asst\.big \{ width: min\(760px/.test(html) && /\.asst\.big \{ width: calc\(100vw - 32px\)/.test(html) && /"放大視窗": "Larger window", "縮小視窗": "Smaller window"/.test(en));
}

// ---------- CP40 螢光筆：一句話畫整句、表格只畫數字（F123：js/pen.js 的 spread）；費用「無」只畫一處 ----------
{
  await import("../js/pen.js");
  const PEN = globalThis.PEN, { findMarks, pickText } = await import("./marks.mjs");
  // 一個字 10 寬、一行 12 高；line(文字, x, y) → pdf.js 那樣的一段字
  const line = (s, x, y) => ({ s, x0: x, y0: y, x1: x + [...s].length * 10, y1: y + 12 });
  const W = 1000, H = 1000, box = (s, k, n, x, y) => [(x + k * 10) / W, y / H, (x + (k + n) * 10) / W, (y + 12) / H];   // 第 k 個字起 n 個字的方框
  const l1 = "年金給付開始日前，要保人得向本公司申請保險單借款，其可借金額上限", l2 = "為借款當日保單帳戶價值之百分之五十。逾期未還款", prose = [line("第二十九條保險單借款", 0, 0), line(l1, 0, 20), line(l2, 0, 38)];
  const r1 = PEN.spread(prose, [box(l2, l2.indexOf("五十"), 2, 0, 38)], W, H), px = (r) => r.map((x) => [Math.round(x[0] * W), Math.round(x[2] * W), Math.round(x[1] * H)]);
  check("CP40 一句話：從前一個標點畫到下一個標點，跨行接上，標點不畫", JSON.stringify(px(r1)) === JSON.stringify([[l1.lastIndexOf("，") * 10 + 10, l1.length * 10, 20], [0, l2.indexOf("。") * 10, 38]]), JSON.stringify(px(r1)));
  const r1b = PEN.spread(prose, [box(l1, l1.indexOf("要保人"), 3, 0, 20)], W, H);
  check("CP40 一句話：標題、段落最後一行沒排滿，不往上一行接", JSON.stringify(px(r1b)) === JSON.stringify([[l1.indexOf("，") * 10 + 10, l1.lastIndexOf("，") * 10, 20]]), JSON.stringify(px(r1b)));
  const table = [line("保單年度", 0, 0), line("解約費用率", 200, 0), line("1", 0, 16), line("7.5%", 200, 16), line("2", 0, 32), line("6.5%", 200, 32)], rt = [box("7.5%", 0, 4, 200, 16)];
  check("CP40 表格：只畫那個數字", JSON.stringify(PEN.spread(table, rt, W, H)) === JSON.stringify(rt));
  const t2 = "同一保單年度內轉換在十二次以內者免收轉換費，超過者每次收取新臺幣伍佰元。", r2 = PEN.spread([line("(1)", 0, 0), line(t2, 30, 0)], [box(t2, t2.indexOf("十二"), 2, 30, 0)], W, H);
  check("CP40 開頭的項次「(1)」不畫；對不到字的方框照舊", JSON.stringify(px(r2)) === JSON.stringify([[30, 30 + t2.indexOf("，") * 10, 0]]) && JSON.stringify(PEN.spread(table, [[0.9, 0.9, 0.95, 0.95]], W, H)) === "[[0.9,0.9,0.95,0.95]]", JSON.stringify(px(r2)));
  check("CP40 半形逗號夾在數字中間不算標點", px(PEN.spread([line("每次收取新臺幣", 0, 0), line("1,000", 70, 0), line("元之費用，其餘免收", 120, 0)], [[70 / W, 0, 120 / W, 12 / H]], W, H))[0].join() === "0,160,0");
  const fee = "四、本險相關費用說明：\n費用項目 收取標準\n一、保費費用\n保費費用率 1%\n二、保險相關費用\n無\n三、投資相關費用\n1.投資標的申購費 本公司未另外收取。";
  check("CP40 保單維護費、帳戶管理費「無」：只畫「保險相關費用」下的「無」，不畫別列的「本公司未另外收取」", ["maint_fee", "account_fee"].every((k) => pickText(fee, findMarks(k, { display: "無" }, fee).main).join("|") === "無") && pickText("保單維護費：本公司未另外收取。", findMarks("maint_fee", { display: "無" }, "保單維護費：本公司未另外收取。").main).join() === "未另外收取");
  const cjs = readFileSync(resolve(ROOT, "js/compare.js"), "utf8"), W2 = JSON.parse(readFileSync(resolve(ROOT, "data/web-pdf.json"), "utf8"));
  check("CP40 檢視器畫螢光筆前先用那一頁的字放大成整句（spreadOn → PEN.spread），再 tidy", /marks\[i\] = await spreadOn\(pdf, \+i, marks\[i\]\)/.test(cjs) && /return PEN\.spread\(items, rects, vp\.width, vp\.height\)/.test(cjs) && cjs.indexOf("spreadOn(pdf, +i") < cjs.indexOf("PEN.tidy(marks[i]"));
  check("CP40 iFund 變額年金（DM）的保單維護費只畫一處", ((W2.hl.P781 || {}).maint_fee || []).reduce((n, h) => n + h.rects.length, 0) === 1);
}

// ---------- CP50 螢光筆：同一句畫了兩段，中間的小句也接起來（F123，js/pen.js 的 spread） ----------
{
  const PEN = globalThis.PEN, W = 1000, H = 1000;
  const line = (s, x, y) => ({ s, x0: x, y0: y, x1: x + [...s].length * 10, y1: y + 12 });
  const box = (s, k, n) => [k * 10 / W, 0, (k + n) * 10 / W, 12 / H], px = (r) => r.map((x) => [Math.round(x[0] * W), Math.round(x[2] * W)]);
  // 一行一句；回傳畫到的字（標點不畫）
  const got = (t, ...ws) => { const r = px(PEN.spread([line(t, 0, 0)], ws.map((w) => box(t, t.indexOf(w), w.length)), W, H)); return [...t].filter((c, k) => r.some(([a, b]) => k * 10 >= a && k * 10 < b)).join(""); };
  const t1 = "同一保單年度內轉換在十二次以內者免收轉換費，超過十二次的部分，本公司每次收取新臺幣伍佰元之等值外幣。";
  const t2 = "在十二次以內者免收，超過的部分另計。本公司另有規定，每次收取伍佰元。";
  const t3 = "在十二次以內者免收，（二）轉入時，每次收取伍佰元。";
  const t4 = "請詳「投資標的批註條款（十）」、「投資標的批註條款（二十二）」及其他。";
  check("CP50 同一句畫了「十二」「伍佰」兩段：中間「超過十二次的部分」也畫；中間有句號、下一個項次「（二）」就不接；「條款（二十二）」不算項次",
    got(t1, "十二", "伍佰") === t1.replace(/[，。]/g, "")
    && got(t2, "十二", "伍佰") === "在十二次以內者免收每次收取伍佰元"
    && got(t3, "十二", "伍佰") === "在十二次以內者免收每次收取伍佰元"
    && got(t4, "（十）", "（二十二）") === "請詳「投資標的批註條款（十）」「投資標的批註條款（二十二）」及其他",
    [got(t1, "十二", "伍佰"), got(t2, "十二", "伍佰"), got(t3, "十二", "伍佰"), got(t4, "（十）", "（二十二）")].join(" | "));
}

// ---------- CP41–CP43 原版＋草案比較表（F127，js/position-drafts.js 的 addColumns） ----------
{
  await import("../js/position-cost.js"); await import("../js/position-rules.js"); await import("../js/position-core.js"); await import("../js/position-drafts.js");
  const PD = globalThis.PositionDrafts, PC = globalThis.PositionCore;
  const one = throws(() => CC.build(P, ["A1"])), t1 = CC.build(P, ["A1"], { min: 1, keepSame: true }), t2 = CC.build(P, ["A1", "A6"]), t2k = CC.build(P, ["A1", "A6"], { keepSame: true });
  check("CP41 原版＋草案的表只有 1 張真實商品：min 1 才建得出來；keepSame 時每張都一樣的列也留著（草案改了才看得到）", one && one.code === "bad_request" && t1.products.length === 1 && (t2k.hidden_same || []).length === 0 && (t2.hidden_same || []).length >= (t2k.hidden_same || []).length, JSON.stringify((t2.hidden_same || []).map((r) => r.key)));
  const cellv = (v) => ({ state: "value", value: v, verified: true, source: null, note: null }), base = { product_type: "VA", cells: { front_load_max: cellv(2), loan_ratio: cellv(60), maint_fee: cellv({ "*": 100 }) }, fees: {}, hold: {}, rules: {} };
  const after = PC.applyPatch(base, { premium_load_pct: 1, maint_fee: null }), rec = { id: "x", name: "草案A", letter: "A", at: "2026-12-15T00:00:00Z", type: "VA", base_id: "A1", patch: { premium_load_pct: 1, maint_fee: null }, scenario: { premium: 1e6, currency: "TWD" } };
  const dt = PD.addColumns(t1, "A1", [{ id: "draft:x", rec, base, after }, { id: "draft:y", lost: true }], { PC });
  const r = (k) => dt.groups.flatMap((g) => g.rows).find((x) => x.key === k), c = (k, id) => r(k).cells[id];
  check("CP42 草案欄：原版最左、草案在右；改過的寫草案的值（來源「草案自填」）、沒改的沿用原版、空白寫「未填」、讀不到的寫「此草案未儲存於本機」",
    dt.products.map((p) => p.id).join() === "A1,draft:x,draft:y" && c("front_fee", "draft:x").display === "1%" && c("front_fee", "draft:x").draft === "changed" && c("front_fee", "draft:x").source.kind_label === "草案自填"
    && c("currency", "draft:x").draft === "same" && c("currency", "draft:x").display === c("currency", "A1").display && c("maint_fee", "draft:x").display === "未填"
    && c("front_fee", "draft:y").display === "此草案未儲存於本機，請匯入草稿檔" && r("draft_riy") && dt.groups.find((g) => g.id === "fees").rows[0].key === "draft_riy" && dt.source_kinds.some((k) => k.kind === "draft"), JSON.stringify(c("front_fee", "draft:x")));
  const af = PC.applyPatch(Object.assign({}, base, { cells: Object.assign({}, base.cells, { surrender_by_year: cellv([6, 5, 4, 3, 2, 1, 0, 0, 0, 0]), acct_by_year: cellv([0.1, 0.1, 0, 0, 0, 0, 0, 0, 0, 0]) }) }), { surrender_by_year: [8, 7, 6, 4, 0, 0, 0, 0, 0, 0], acct_by_year: [0.2, 0.1, 0, 0, 0, 0, 0, 0, 0, 0] });
  const bs = Object.assign({}, base, { cells: Object.assign({}, base.cells, { surrender_by_year: cellv([6, 5, 4, 3, 2, 1, 0, 0, 0, 0]), acct_by_year: cellv([0.1, 0.1, 0, 0, 0, 0, 0, 0, 0, 0]) }) });
  const dy = PD.addColumns(t1, "A1", [{ id: "draft:x", rec, base: bs, after: af }], { PC }), cy = (k) => (dy.groups.flatMap((g) => g.rows).find((x) => x.key === k) || { cells: {} }).cells["draft:x"];
  check("CP42 草案的解約費率、帳戶管理費跟原版欄一樣寫一句話（「第 1 年 8%，收 4 年」「0.2%→0.1%／月，收 2 年」），展開照舊逐年", (!cy("surrender_schedule") || (cy("surrender_schedule").display === "第 1 年 8%，收 4 年" && (!cy("surrender_schedule").cells || cy("surrender_schedule").cells[1].display === "7%"))) && (!cy("account_fee") || cy("account_fee").display === "0.2%→0.1%／月，收 2 年") && (cy("surrender_schedule") || cy("account_fee")), JSON.stringify([cy("surrender_schedule") && cy("surrender_schedule").display, cy("account_fee") && cy("account_fee").display]));
  const sh = CC.exportSheets(dt, { title: "t" })[0], head = sh.rows.find((x) => x.includes("草案A（草案）")), fills = sh.rows.flatMap((x) => x.filter((y) => y && typeof y === "object" && y.fill).map((y) => y.fill));
  {   // CP45（2026-12-16 使用者要求格式統一）：草案欄的寫法跟原版欄一樣
    const b1 = { id: "A1", company: "cardif", company_name: "法巴人壽", cur_class: "TWD", name: "原版" }, f0 = CC.fmtNum(0, "surrender_rate", { co: b1.company, cc: b1.cur_class }, "%");
    const ty = { products: [b1], groups: [{ id: "fees", rows: [{ key: "surrender_schedule", subs: [{ id: "y1", year: 1 }], cells: { A1: { display: "第 1 年 6%，收 6 年", cells: [] } } }] }] };
    const sy = PD.addColumns(ty, "A1", [{ id: "draft:x", rec, base: bs, after: af }], { PC, CC }).groups[0].rows.find((x) => x.key === "surrender_schedule").cells["draft:x"];
    const T = (k, cells, ref) => PD.textOf(k, { cells, fees: {} }, PC, ref);
    check("CP45 草案欄的寫法跟原版欄一樣：展開的逐年 0 寫「0%」不寫「無」、取位同原版；免費轉換、保到幾歲、投保年齡、最低保費、增額、維護費、加值給付沿用原版的說法；提領下限不寫進「部分提領費用」",
      !!sy && !!sy.cells && sy.cells[4].display === f0 && !sy.cells.some((x) => x.display === "無") && sy.cells[0].display === CC.fmtNum(8, "surrender_rate", { co: b1.company, cc: b1.cur_class }, "%")
      && T("switch_fee", { free_switches: cellv(6) }, "每年 12 次免費，之後 NT$500 等值") === "每年 6 次免費，之後 NT$500 等值" && T("coverage_end", { coverage_end_age: cellv(100) }) === "至 100 歲"
      && T("issue_age", { issue_age_max: cellv(70) }, "0–74 歲") === "0–70 歲" && T("issue_age", { issue_age_max: cellv(70) }, "≤ 80 歲") === "≤ 70 歲"
      && T("min_amount", { min_premium: cellv({ TWD: 200000 }) }, "NT$10萬 等值") === "NT$20萬 等值" && T("min_amount", { min_premium: cellv({ USD: 100000 }) }, "USD 10萬") === "USD 10萬"
      && T("topup", { topup_min: { state: "none" } }, "不可") === "不可" && T("maint_fee", { maint_fee: cellv({ USD: 5 }) }, "USD 3／月，滿 10 萬免收") === "USD 5／月，滿 10 萬免收"
      && T("bonus", { bonus: { state: "none" } }, "未提供") === "未提供" && T("front_fee", { front_load_max: cellv(2.5) }) === "2.5%" && !PD.MAP.withdrawal,
      JSON.stringify(sy && sy.cells && sy.cells.map((x) => x.display)));
  }
  check("CP42 匯出 Excel：草案欄名加「（草案）」，改過的格子深黃、其他淺黃", !!head && fills.includes("FDEFB2") && fills.includes("FFFBEA") && !CC.exportSheets(t2)[0].rows.flat().some((y) => y && typeof y === "object" && y.fill), JSON.stringify(head));
  const cjs = readFileSync(resolve(ROOT, "js/compare.js"), "utf8"), html = readFileSync(resolve(ROOT, "index.html"), "utf8"), core = readFileSync(resolve(ROOT, "core.js"), "utf8");
  check("CP43 畫面：草案欄淺黃（--cx-draft-bg）、改過的深黃粗體（--cx-draft-diff-bg）、滑過看原版 → 草案；欄頭「在規格定位開啟」；「加入」選單有「我的草案」一區；js/position-drafts.js 在 position-core.js 之後載入",
    /--cx-draft-bg: #fffbea; --cx-draft-diff-bg: #fdefb2;/.test(html) && /\.cx-t td\.draft\.dd \{ background: var\(--cx-draft-diff-bg\); font-weight: 700; \}/.test(html) && /t\("在規格定位開啟"\)/.test(cjs) && /t\("我的草案"\)/.test(cjs) && !/cx-keep/.test(cjs)
    && /API\.compareDraftTable\(/.test(cjs) && html.indexOf("js/position-drafts.js") > html.indexOf("js/position-core.js") && /o\.fill\) x\.fill = fill\(o\.fill\)/.test(core));
}

// ---------- CP44 欄頭「查看規格定位」（F131）----------
{
  const cjs = readFileSync(resolve(ROOT, "js/compare.js"), "utf8"), pjs = readFileSync(resolve(ROOT, "js/position.js"), "utf8");
  check("CP44 欄頭「查看規格定位」：只給規格定位的市場裡有的商品（API.positionMarket 的 record_ids）；點了用這張當起點（R.positionStart）、切到商品開發分頁",
    /posIds && posIds\.has\(p\.id\)/.test(cjs) && /t\("查看規格定位"\)/.test(cjs) && /record_ids/.test(cjs) && /R\.positionStart\(b\.dataset\.posopen\); go\(\{ tab: "dev" \}\)/.test(cjs)
    && /R\.positionStart = \(id\) =>/.test(pjs) && /if \(startAt\) \{[^\n]*start\(p\.ptype, p\.id\)/.test(pjs));
}

// ---------- CP46 「加入」搜尋框的放大鏡回到商品資料庫的搜尋（F133） ----------
{
  const cjs = readFileSync(resolve(ROOT, "js/compare.js"), "utf8"), gjs = readFileSync(resolve(ROOT, "js/pages.js"), "utf8"), html = readFileSync(resolve(ROOT, "index.html"), "utf8"), en = readFileSync(resolve(ROOT, "js/i18n-en.js"), "utf8");
  check("CP46 放大鏡在搜尋框左邊（標的分頁沒有），按了把表上的真實商品放回勾選清單、打的字當關鍵字、回到 #products",
    /class="cx-add-q" aria-label="\$\{t\("回到商品資料庫搜尋"\)\}"/.test(cjs) && /R\.comparePicks\.restore\(st\.ids\.filter\(\(id\) => !isDraftId\(id\)\)\)/.test(cjs) && /R\.productSearch\(inp\.value\.trim\(\)\); location\.hash = "#products"/.test(cjs)
    && /R\.productSearch = \(q\) => \{ if \(q\) Object\.assign\(pf, \{ q, page: 1 \}\); \};/.test(gjs) && /\.cx-add-s:has\(\.cx-add-q\) input \{ padding-left: 42px; \}/.test(html) && /"回到商品資料庫搜尋": "Back to product search"/.test(en));
}
// ---------- CP47 帳戶價值 ÷ 已繳保費：側邊面板自己改條件試算（F134） ----------
{
  const cjs = readFileSync(resolve(ROOT, "js/compare.js"), "utf8"), ajs = readFileSync(resolve(ROOT, "js/api.js"), "utf8"), html = readFileSync(resolve(ROOT, "index.html"), "utf8");
  check("CP47 只有帳戶價值 ÷ 已繳保費的面板有試算；說明書的值照舊在上面，試算經 API.avTrial、標「模擬」，可以改躉繳保費、幣別、報酬率、第幾年；年齡、性別不能改",
    /const trial = key === "av_ratio" && st\.tab === "ins" && !p\.is_draft && !doc && has && !sub;/.test(cjs) && /API\.avTrial\(pid, \{ premium: S\.premium, currency: S\.currency, r: S\.r \/ 100, year: S\.year \}\)/.test(cjs) && /fmtTag\("mock"\)/.test(cjs.slice(cjs.indexOf("async function avTrial")))
    && ["premium", "currency", "r", "year"].every((k) => cjs.includes(`data-tk="${k}"`)) && !/data-tk="(age|sex)"/.test(cjs) && /avTrial: route\("avTrial", mockAvTrial, null\)/.test(ajs) && /pos\(\)\.recordAv\(rec/.test(ajs) && /\.cx-trial \{/.test(html));
}
// ---------- CP49 保險成本：使用者選年齡、性別（F135） ----------
{
  const J = (f) => JSON.parse(readFileSync(resolve(ROOT, f), "utf8")), FD = J("data/compare-fields.json"), docs = { clauses: CL, prospectus: J("data/prospectus/prospectus.json"), fields: FD };
  const ids = ["P401", "P411"], cellOf = (coi) => { const T = CC.build(X.products, ids, { meta: X.meta, docs, coi }), r = T.groups.flatMap((g) => g.rows).find((x) => x.key === "coi"); return { T, r, c: r && r.cells.P401 }; };
  const base = cellOf(), same = cellOf({ age: 45, sex: "m" }), w = cellOf({ age: 30, sex: "f" }), out = cellOf({ age: 0, sex: "f" }), bad = cellOf({ age: 200, sex: "x" });
  const f = FD.P401.coi, row30 = f.ages && f.ages.find((x) => x[0] === 30);
  const withTable = Object.entries(FD).filter(([k, v]) => k !== "_meta" && v.coi), full = withTable.filter(([, v]) => Array.isArray(v.coi.ages) && v.coi.ages.some((x) => x[0] === 45 && Math.abs(x[1] - v.coi.value) < 1e-6));
  check("CP49 每張有保險成本的商品都存了整張表（逐歲 [年齡, 男, 女]，已換成每月每萬元，45 歲男性就是比較表原本的值）", withTable.length > 100 && full.length === withTable.length, `${full.length}/${withTable.length}`);
  check("CP49 預設 45 歲男：列名、值跟原本一樣；帶 { age: 45, sex: \"m\" } 也一樣", base.r.label === "保險成本（45 歲男，每月每萬元）" && base.c.value === f.value && base.c.display === f.display && !base.c.coi && JSON.stringify(same.c) === JSON.stringify(base.c) && base.T.coi.age === 45);
  check("CP49 選 30 歲女：列名跟著換，值是條款表上 30 歲女性那一格，算式與細節列出 30 歲", w.r.label === "保險成本（30 歲女，每月每萬元）" && row30 && w.c.value === row30[2] && w.c.display === f.display.replace(/[\d.]+/, row30[2].toFixed(2)) && /^原文每月每萬元 [\d.]+ ＝ [\d.]+$/.test(w.c.formula) && w.c.detail[0][0] === "30 歲" && w.c.coi.sex === "f" && w.c.source.page === f.page, JSON.stringify([w.c.value, w.c.display, w.c.formula, w.c.detail && w.c.detail[0]]));
  check("CP49 表上沒有的年齡寫「條款未載明」；亂填的年齡、性別回預設", out.c.missing && out.c.coi && out.r.label === "保險成本（0 歲女，每月每萬元）" && bad.r.label === "保險成本（45 歲男，每月每萬元）" && JSON.stringify(CC.coiWho({ age: "33", sex: "f" })) === '{"age":33,"sex":"f"}' && CC.coiWho({ age: 3.5 }).age === 45);
  const cjs = readFileSync(resolve(ROOT, "js/compare.js"), "utf8"), ajs = readFileSync(resolve(ROOT, "js/api.js"), "utf8");
  check("CP49 側邊面板有年齡、性別（存在 radar-compare-coi-v1），改了重讀整張表、重開面板；比較表與草案比較表都帶 coi；選別的年齡時不用 45 歲那一列的螢光筆",
    /const coiT = key === "coi"/.test(cjs) && cjs.includes('data-ck="age"') && cjs.includes('data-ck="sex"') && /COI_KEY = "radar-compare-coi-v1"/.test(cjs) && (cjs.match(/coi: st\.coi \}\)/g) || []).length === 2 && /!s\.excerpt && !c\.coi && !c\.nohl\)/.test(cjs)
    && (ajs.match(/coi: o\.coi \}/g) || []).length === 2);
}
// ---------- CP51 類全委撥回／再投入：數說明書的帳戶（F136） ----------
{
  const J = (f) => JSON.parse(readFileSync(resolve(ROOT, f), "utf8")), FL = J("data/fund-links.json"), docs = { fields: J("data/compare-fields.json"), funds: FL, prospectus: J("data/prospectus/prospectus.json") };
  const side = CC.payoutSide, cell = (ids, id) => { const T = CC.build(X.products, ids, { meta: X.meta, docs }); return [row(T, "payout"), T]; };
  check("CP51 分邊：名稱寫轉投入、累積、不撥回的算再投入；寫撥現、撥回、提解、月配的算撥回；看不出來看說明書的撥回欄；都沒有算未載明",
    side({ name: "X投資帳戶-轉投入", payout: { has: true } }) === "reinvest" && side({ name: "X投資帳戶-累積" }) === "reinvest" && side({ name: "X帳戶(不撥回)" }) === "reinvest"
    && side({ name: "X投資帳戶-月撥現", payout: { has: false } }) === "payout" && side({ name: "X帳戶-月提解" }) === "payout" && side({ name: "X帳戶-多元入息月撥回型" }) === "payout"
    && side({ name: "X帳戶", payout: { has: true } }) === "payout" && side({ name: "X帳戶", payout: { has: false } }) === "reinvest" && side({ name: "X帳戶", payout: null }) === "unknown");
  const [r] = cell(["P400", "P528", "P606"]), c = r.cells.P400, pool = FL._funds, managed = FL.P400.funds.filter(([k]) => pool[k] && pool[k].type === "managed").length;
  check("CP51 列名「類全委撥回／再投入」；P400 寫「撥回 5 個｜再投入 4 個」，撥回＋再投入＋未載明＝說明書的全委帳戶數，點開每個帳戶一列",
    r.label === "類全委撥回／再投入" && c.display === "撥回 5 個｜再投入 4 個" && c.counts.payout + c.counts.reinvest + c.counts.unknown === managed && c.detail.length === managed && c.detail.every(([, x]) => ["撥回", "再投入", "未載明"].includes(x)) && c.source.doc === "prospectus" && c.nohl === true, JSON.stringify([c.display, managed]));
  check("CP51 一邊沒有寫「無」；沒有全委帳戶寫「無」；判斷不了的加「｜未載明 N 個」", r.cells.P606.display === "撥回 4 個｜再投入 無" && r.cells.P528.display === "無" && /^撥回 \d+ 個｜再投入 \d+ 個｜未載明 4 個$/.test(cell(["P423", "P400"])[0].cells.P423.display));
  const none = X.products.find((p) => p.line === "inv" && !FL[p.id]), [r2, T2] = cell(["P528", "P400"].concat(none ? [none.id] : []));
  check("CP51 沒有說明書標的資料的寫「條款未載明」（跟同一區塊其他列一樣）；每張都沒有全委帳戶時整列不出現", (!none || r2.cells[none.id].missing) && (() => { const T = CC.build(X.products, ["P528", "P529"], { meta: X.meta, docs }); return !row(T, "payout") && T.hidden_same.some((h) => h.key === "payout"); })());
}
// ---------- CP52 跨商品標的比較（F137） ----------
{
  const J = (f) => JSON.parse(readFileSync(resolve(ROOT, f), "utf8")), FL = J("data/fund-links.json"), docs = { fields: J("data/compare-fields.json"), funds: FL, prospectus: J("data/prospectus/prospectus.json") };
  const pids = ["P400", "P606", "P528", "P776"], L = CC.crossFunds(X.products, pids, { docs });
  const shared = L.funds.filter((f) => f.policies.length > 1), sum = L.policies.reduce((a, p) => a + p.total, 0);
  check("CP52 清單：各保單標的的聯集，同名的只出現一次（記下可連結的保單與各保單的鍵）；依比較表的保單順序分組",
    L.policies.map((p) => p.id).join() === pids.join() && L.total === L.funds.length && L.total === sum - shared.reduce((a, f) => a + f.policies.length - 1, 0) && shared.length > 0
    && shared.every((f) => f.alts.length === f.policies.length && f.home === f.policies[0] && f.alts.includes(f.id)) && L.funds.every((f) => f.alts.includes(f.id) && pids.includes(f.home)), JSON.stringify([L.total, sum, shared.length]));
  const usd = L.funds.filter((f) => f.name === "美元貨幣帳戶");
  check("CP52 貨幣帳戶只在同一家公司裡併：法巴與凱基的「美元貨幣帳戶」是兩列；凱基兩張保單的併成一列",
    usd.length === 2 && usd.some((f) => f.policies.join() === "P400") && usd.some((f) => f.policies.join() === "P606,P776"));
  const mgd = L.funds.find((f) => f.home === "P400" && f.type === "managed"), both = shared.find((f) => f.type === "managed"), etf = L.funds.find((f) => f.home === "P776" && f.type === "etf");
  const T = CC.buildCrossFunds(X.products, pids, [mgd.id, both.alts[1], both.alts[0], etf.id], { docs }), lr = row(T, "policies"), col = (f) => T.products.find((p) => f.alts.includes(p.id));
  check("CP52 兩張保單的標的放進同一張表；同一檔挑兩次（不同保單的鍵）只算一欄；第一列「可連結的保單」列出每張保單",
    T.kind === "funds" && T.products.length === 3 && T.groups[0].rows[0] === lr && lr.label === "可連結的保單" && lr.cells[col(both).id].detail.length === 2 && lr.cells[col(mgd).id].display === L.policies[0].name
    && col(both).policies.map((x) => x.id).join() === both.policies.join() && col(etf).rep.id === "P776" && T.cross.policies.join() === pids.join(), JSON.stringify(T.products.map((p) => p.id)));
  const rb = row(T, "rebate").cells, ok = (x) => x.source.doc === "prospectus" && x.source.page >= 1;
  check("CP52 每一格的來源是值取自那張保單的說明書；通路報酬依保單列，一樣的只寫一次",
    T.groups.every((g) => g.rows.every((r) => T.products.every((p) => r.cells[p.id].na || r.cells[p.id].missing || ok(r.cells[p.id])))) && rb[col(mgd).id].detail.length === 1 && !/：/.test(rb[col(mgd).id].display));
  check("CP52 擋錯：不在比較表保單裡的標的、超過 10 檔、少於 2 張保單有標的資料都回錯",
    throws(() => CC.buildCrossFunds(X.products, ["P400", "P606"], [etf.id], { docs })).code === "not_found" && throws(() => CC.buildCrossFunds(X.products, pids, L.funds.slice(0, 11).map((f) => f.id), { docs })).code === "bad_request"
    && throws(() => CC.crossFunds(X.products, ["P400", "P528X"], { docs })).code === "bad_request" && throws(() => CC.crossFunds(X.products, ["P400"], { docs })).code === "bad_request");
  const cjs = readFileSync(resolve(ROOT, "js/compare.js"), "utf8"), api = readFileSync(resolve(ROOT, "js/api.js"), "utf8");
  check("CP52 畫面：投資標的區塊的標題列在 2 張以上保單有標的資料時才有「跨商品比較標的」；比較中的標的寫進網址 xf，重新整理後重開，關掉就拿掉",
    /crossIds\(T\)\.length >= CC\.MIN/.test(cjs) && /id="cxXf">\$\{t\("跨商品比較標的"\)\} →/.test(cjs) && /q\.set\("xf", st\.xf\)/.test(cjs) && /st\.xf && !fx\) openCross\(null, st\.xf\.split\(","\)\)/.test(cjs)
    && /onclick = \(\) => closeFunds\(\)\)/.test(cjs) && /crossFunds:/.test(api) && /crossFundsTable:/.test(api));
}
// ---------- CP53 備查日（F142） ----------
{
  const J = (f) => JSON.parse(readFileSync(resolve(ROOT, f), "utf8")), FD = J("data/compare-fields.json"), docs = { fields: FD };
  const T = CC.build(X.products, ["P676", "P679", "P400"], { meta: X.meta, docs }), r = row(T, "launch"), by = Object.fromEntries(X.products.map((p) => [p.id, p]));
  check("CP53 比較表的列叫「備查日」，圓框 i 寫「保險公司向保險局報備之日期，非實際開賣日。」；值跟商品資料庫同一個日期（approved）", r.label === "備查日" && r.info === "保險公司向保險局報備之日期，非實際開賣日。" && ["P676", "P679", "P400"].every((id) => r.cells[id].value === by[id].approved && r.cells[id].display === by[id].approved));
  const c = r.cells.P676;
  check("CP53 備查日不是條款最新一版的日期時（P676 最新一版是 2024-10-01 逕修）：點開看得到各版本與文號，不畫最新一版的螢光筆", c.value === "2024-05-09" && c.detail.some(([d]) => d === "2024-10-01") && c.detail.some(([d]) => d === "2024-05-09") && c.nohl === true && !r.cells.P679.nohl && r.cells.P400.source.doc === "clause" && r.cells.P400.detail.some(([d]) => d === by.P400.approved));
  const src = ["js/pages.js", "js/compare-core.js", "js/compare.js", "agent/tools/data.js", "agent/tools/clauses.js"].map((f) => [f, readFileSync(resolve(ROOT, f), "utf8")]);
  const ui = src.flatMap(([f, x]) => x.split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).map((l) => l.replace(/\/\/.*$|\/\*.*?\*\//g, "")).filter((l) => /上市日|上市日期|首次核准|本版上市|上市年月/.test(l)).map((l) => f + ": " + l.trim().slice(0, 60)));
  check("CP53 畫面、匯出、小助手的工具說明不再出現「上市日」「首次核准日」「本版上市」「上市年月」（註解不算）", !ui.length, ui.join(" ｜ "));
  check("CP53 商品資料庫的欄名與商品頁都是「備查日」", /th\("launch", "備查日", U\.info\(t\("保險公司向保險局報備之日期，非實際開賣日。"\)\)\)/.test(src[0][1]) && /\["備查日", U\.fmtDate\(p\.launch_date\)\]/.test(src[0][1]));
}
// ---------- CP70–CP73 全委帳戶近況（F146：data/market/managed-accounts.json，保險公司投資標的平台） ----------
{
  const J = (f) => JSON.parse(readFileSync(resolve(ROOT, f), "utf8")), M = J("data/market/managed-accounts.json"), H = J("data/market/managed-history.json"), FL = J("data/fund-links.json");
  const A = Object.values(M.accounts), keys = new Set(A.flatMap((a) => a.fund_keys)), mg = Object.keys(FL._funds).filter((k) => FL._funds[k].type === "managed");
  check("CP70 全委帳戶資料：五家公司、每個帳戶有公司、代碼、名稱、平台網址；撥回列 7 欄、主檔最多 12 筆、完整紀錄在 managed-history.json",
    ["cardif", "cathay", "fubon", "kgi", "taiwanlife"].every((co) => A.some((a) => a.co === co)) && A.length >= 300
    && A.every((a) => a.co && a.code && a.name && a.source && /^https:\/\//.test(a.source.url) && Array.isArray(a.payouts) && a.payouts.length <= 12 && a.payouts_n >= a.payouts.length && a.payouts.every((r) => r.length === 7))
    && Object.entries(M.accounts).every(([k, a]) => (H.payouts[k] || []).length === a.payouts_n) && M._meta.payout_cols.length === 7);
  check("CP70 說明書裡的全委帳戶，九成以上對得到平台資料（代碼或名稱）", mg.filter((k) => keys.has(k)).length / mg.length >= 0.9, `${mg.filter((k) => keys.has(k)).length}/${mg.length}`);
  const docs = { prospectus: J("data/prospectus/prospectus.json"), fields: J("data/compare-fields.json"), funds: FL, managed: M };
  const L = CC.policyFunds(X.products, "P400", { docs }), mf = L.funds.filter((f) => f.type === "managed" && keys.has(f.id)).slice(0, 3), etf = L.funds.find((f) => f.type !== "managed");
  const T = CC.buildPolicyFunds(X.products, "P400", [...mf.map((f) => f.id), etf.id], { docs }), g = T.groups.find((x) => x.id === "managed");
  const acct = (fid) => A.find((a) => a.fund_keys.includes(fid)), cell = (k, fid) => row(T, k).cells[fid];
  check("CP71 標的比較有「全委帳戶近況」組：淨值、成立日、近 1／3 年報酬（含／不含撥回）、撥回率、波動、最大跌幅；不是全委帳戶的標的寫不適用",
    mf.length === 3 && g && g.label === "全委帳戶近況" && g.rows.map((r) => r.key).join() === "m_nav,m_inception,m_ret1_with,m_ret1_without,m_ret3_with,m_ret3_without,m_payout,m_vol3,m_mdd1"
    && g.rows.every((r) => cell(r.key, etf.id).display === CC.NA_TEXT));
  check("CP71 值照抄平台：近 1 年含撥回報酬＝平台 perf；來源是平台網頁（web）、有網址", mf.every((f) => { const a = acct(f.id), c = cell("m_ret1_with", f.id), i = a.perf ? a.perf.cols.findIndex((x) => /^(近)?一年/.test(x)) : -1, v = i < 0 ? null : a.perf.with[i];
    return (v == null ? c.missing : c.value === v) && c.source.web === true && /^https:\/\//.test(c.source.url); }));
  check("CP72 程式算的三列標「試算」、有算式（R28）；撥回率點開看得到最近的撥回", ["m_payout", "m_vol3", "m_mdd1"].every((k) => /試算/.test(row(T, k).label) && mf.every((f) => cell(k, f.id).missing || cell(k, f.id).formula))
    && mf.some((f) => { const c = cell("m_payout", f.id), a = acct(f.id); return !c.missing && c.value === a.calc.payout.yield_12m && c.detail.length === Math.min(12, a.payouts.length); }));
  const T0 = CC.buildPolicyFunds(X.products, "P400", mf.map((f) => f.id), { docs: { ...docs, managed: null } });
  check("CP73 沒載到平台資料時，全委帳戶近況各格寫「條款未載明」，不會壞", T0.groups.find((x) => x.id === "managed").rows.every((r) => mf.every((f) => row(T0, r.key).cells[f.id].missing)));
}
// ---------- CP54 拿掉「狀態」、「新上市」標記、幣別篩選（F143、F144） ----------
{
  const T = CC.build(X.products, ["P400", "P528"], { meta: X.meta, today: "2026-12-18" }), keys = T.groups.flatMap((g) => g.rows.map((r) => r.key));
  const gjs = readFileSync(resolve(ROOT, "js/pages.js"), "utf8"), cjs = readFileSync(resolve(ROOT, "js/compare.js"), "utf8"), vjs = readFileSync(resolve(ROOT, "views-market.js"), "utf8");
  check("CP54 比較表沒有「銷售狀態」列；商品資料庫沒有「狀態」欄、商品頁沒有「銷售狀態」", !keys.includes("status") && !/th\("status"/.test(gjs) && !/\["銷售狀態"/.test(gjs));
  const f = CC.freshness;
  check("CP54 新上市＝備查日在今天往前 90 天內：46 天前有、91 天前沒有、還沒到的沒有、沒有日期的沒有", CC.NEW_DAYS === 90 && JSON.stringify(f({ approved: "2026-11-02" }, "2026-12-18")) === '{"date":"2026-11-02","days":46}' && f({ approved: "2026-09-19" }, "2026-12-18").days === 90
    && f({ approved: "2026-09-18" }, "2026-12-18") === null && f({ approved: "2026-12-19" }, "2026-12-18") === null && f({}, "2026-12-18") === null && f({ launch_date: "2026-12-01" }, "2026-12-18").days === 17);
  const fresh = X.products.filter((p) => f(p, "2026-12-18")), T2 = CC.build(X.products, [fresh[0].id, "P400"], { meta: X.meta, today: "2026-12-18" });
  check("CP54 比較表欄頭帶備查日與「新上市」（同一個判斷）；商品資料庫、比較表用同一個標記，滑鼠移上去寫備查日與天數", fresh.length > 0 && (() => { const q = (id) => T2.products.find((x) => x.id === id); return q(fresh[0].id).fresh && q(fresh[0].id).fresh.date === fresh[0].approved && q("P400").fresh === null && q("P400").filed === by(X, "P400").approved; })()
    && /class="cx-new" tabindex="0" data-info="\$\{esc\(t\("備查日 \{d\}（\{n\} 天前）"/.test(cjs) && /class="cx-new" tabindex="0" data-info="\$\{esc\(t\("備查日 \{d\}（\{n\} 天前）"/.test(gjs) && /CompareCore\.freshness\(p\)/.test(vjs), String(fresh.length));
  check("CP54 商品資料庫可以依幣別篩選：多幣別的商品含那個幣別就列出", /id="pfCur"/.test(gjs) && /if \(pf\.cur\) rows = rows\.filter\(\(p\) => curList\(p\)\.includes\(pf\.cur\)\);/.test(gjs));
}
// ---------- CP60–CP64 精算用匯出（F149–F151，R29） ----------
{
  // CP60 R.buildXLSX 的公式格子：在 node 裡跑 core.js 那一段，用假的 ExcelJS 記下寫進去的值
  const src = readFileSync(resolve(ROOT, "core.js"), "utf8"), R = {};
  new Function("R", src.slice(src.indexOf("  const cellO = "), src.indexOf("  R.exportXLSX = ")))(R);
  class Cell { constructor() { this.value = null; } }
  class Row { constructor() { this.cells = []; } getCell(j) { return (this.cells[j] = this.cells[j] || new Cell()); } }
  class Sheet { constructor(name) { this.name = name; this.rows = []; this.merged = []; } getRow(i) { return (this.rows[i] = this.rows[i] || new Row()); } mergeCells(...a) { this.merged.push(a); } }
  class Workbook { constructor() { this.sheets = []; this.calcProperties = {}; } addWorksheet(name) { const s = new Sheet(name); this.sheets.push(s); return s; } }
  const wb = R.buildXLSX({ Workbook }, [{ name: "IRR", rows: [["a", "b"], [5, { v: -0.0058, f: "=(J5/H5)^(1/F5)-1", fmt: "0.00%" }]] }]), x = wb.sheets[0].getRow(2).getCell(2);
  check("CP60 R.buildXLSX：格子給 f 就寫成 Excel 公式（帶算好的值與格式），有公式時打開會重算；沒有公式的檔案不設", x.value.formula === "(J5/H5)^(1/F5)-1" && x.value.result === -0.0058 && x.numFmt === "0.00%" && wb.calcProperties.fullCalcOnLoad === true
    && R.buildXLSX({ Workbook }, [{ name: "x", rows: [["a"], [1]] }]).calcProperties.fullCalcOnLoad === undefined, JSON.stringify(x.value));

  const J = (f) => JSON.parse(readFileSync(resolve(ROOT, f), "utf8")), docs = { clauses: CL, prospectus: J("data/prospectus/prospectus.json"), fields: J("data/compare-fields.json") };
  const T = CC.build(ALLP, ["P400", "P401", "P572", "P604", "P465", "P446", "P577", "P431"], { meta: X.meta, docs }), rows = CC.actuarialRows(T);   // P446（月繳）F157 已停售移出，函式照樣測
  const pick = (id, k) => rows.filter((o) => o.product_id === id && o.item_key === k);
  // CP61 長表每種格子
  const sur = pick("P400", "surrender_schedule");
  check("CP61 P400 解約費率出 10 列（第 1～10 年）：數值是小數 0.075、0.065、0.055、0…，欄位是數字", sur.length === 10 && sur.map((o) => o.value).join() === "0.075,0.065,0.055,0,0,0,0,0,0,0" && sur.every((o, i) => o.policy_year === i + 1 && typeof o.value === "number" && o.unit === "比率" && o.source_doc === "保單條款" && o.page === 6));
  const pl = pick("P572", "surrender_schedule");
  check("CP61 分型的解約費率：「方案」寫型名，同一年度一型一列", pl.length === 20 && pl.filter((o) => o.policy_year === 1).map((o) => `${o.plan}=${o.value}`).join() === "A 型=0.07,B 型=0.075");
  const py = pick("P604", "surrender_schedule");
  check("CP61 依繳費次數的商品：「繳費次數」有值、「保單年度」空白", py.length === 9 && py.every((o) => o.pay_count != null && o.policy_year == null) && py[0].value === 0.01);
  const coi = pick("P401", "coi"), ages = J("data/compare-fields.json").P401.coi.ages;
  check("CP61 P401 保險成本：整張表每個年齡男女各一列，單位「每月每萬元淨危險保額」（不是畫面選的那一個年齡）", coi.length === ages.length * 2 && coi.every((o) => o.unit === "每月每萬元淨危險保額" && typeof o.value === "number") && coi[0].age === ages[0][0] && coi[0].sex === "男" && coi[0].value === ages[0][1] && coi[1].sex === "女" && coi[1].value === ages[0][2]);
  const ff = pick("P400", "front_fee")[0];
  check("CP61 區間「0–2.5%」：數值空白、下限 0、上限 0.025", ff.raw_text === "0–2.5%" && ff.value === null && ff.value_min === 0 && ff.value_max === 0.025 && ff.unit === "比率");
  const dr = pick("P400", "declared_rate");
  check("CP61 明細每筆都是單一數字的（各貨幣帳戶宣告利率）：總格子一列，明細每筆一列，名稱放「方案」", dr.length === 5 && dr[0].plan === null && dr[0].value_max === 0.0145 && dr.slice(1).some((o) => o.plan === "美元貨幣帳戶" && o.value === 0.005));
  const miss = rows.filter((o) => o.status === "條款未載明"), na = T.groups.flatMap((g) => g.rows).flatMap((r) => T.products.filter((p) => r.cells[p.id].na).map((p) => `${p.id}|${r.key}`));
  check("CP61 條款未載明：數值空白（不是 0），狀態「條款未載明」；不適用的不出列", miss.length > 0 && miss.every((o) => o.value === null && o.value_min === null) && na.length > 0 && !rows.some((o) => na.includes(`${o.product_id}|${o.item_key}`)));
  const top = pick("P400", "topup")[0], av = pick("P400", "example_cv");
  // 「每次 ≥ USD 700」原本是文字、數值空白；F170 起認得「每次 ≥」前綴，數值 700、收取頻率「每次」（這部分停用，CP101 檢查）
  check("CP61 文字照抄放「原文」；說明書範例拆成已繳／帳戶價值／解約金，帶情境、年度、範例條件", /700/.test(top.raw_text)
    && av.length === 16 && av.some((o) => o.scenario === "0%" && o.policy_year === 5 && o.value === 48570) && av[0].example_condition === "50 歲女性，躉繳 USD 5萬" && pick("P400", "example_paid").length === 16);
  check("CP61 一列一個數字：數值欄只有數字或空白；比率都是小數（沒有 7.5 這種百分比數字）", rows.every((o) => o.value === null || typeof o.value === "number") && rows.filter((o) => o.unit === "比率" && o.value != null).every((o) => Math.abs(o.value) <= 1.5)
    && !rows.some((o) => ["ai"].includes(o.item_key)) && pick("P400", "min_amount")[0].currency === "USD、EUR、AUD、JPY");   // 「幣別」那一列 F170 起在「商品清單」（CP103），每一列的「幣別」欄照舊寫全部
  const only = CC.actuarialRows(T, { only: ["surrender_schedule"] });
  check("CP61 只勾部分欄位時長表只有那些項目", only.length > 0 && only.every((o) => o.item_key === "surrender_schedule"));
  // CP62 Excel 工作表
  const S = CC.actuarialSheets(T, { exported_at: "2026-12-19 20:00" }), sh = (n) => S.find((s) => s.name === n);
  // 工作表順序與寬表方向 F170 改版（封面、商品清單、寬表轉向、保險成本合成一張），這兩個檢查的那部分停用，CP103、CP104 檢查
  check("CP62 精算用 Excel：長表、寬表、IRR、欄位說明，全部是一般表格（沒有 kinds、merges、標題列），長表第一列是表頭",
    ["長表", "寬表_解約費率", "寬表_帳戶管理費", "IRR", "IRR_現金流", "欄位說明"].every((n) => sh(n)) && S.every((s) => !s.kinds && !s.merges)
    && sh("長表").rows[0].join() === CC.ACT_COLS.map((c) => c[1]).join() && sh("長表").rows.length === rows.length + 1 && sh("長表").rows.slice(1).every((r) => r.every((c) => typeof c !== "object")));
  check("CP62 欄位說明：每個表頭一列（含英文代碼；F170 起寫 CSV 用的大寫），另寫空白沒有推估、比率用小數", CC.ACT_COLS.every((c) => sh("欄位說明").rows.some((r) => r[0] === c[1] && r[1] === c[0].toUpperCase())) && sh("欄位說明").rows.some((r) => /沒有推估/.test(r[2])) && sh("欄位說明").rows.some((r) => /7\.5% → 0\.075/.test(r[2])));
  check("CP62 沒勾「帳戶價值 ÷ 已繳保費」就沒有 IRR 工作表", !CC.actuarialSheets(T, { only: ["surrender_schedule", "coi"] }).some((s) => /^IRR/.test(s.name)));
  // CP63 CSV
  const csv = CC.actuarialCSV(T), lines = csv.split("\r\n");
  // 表頭原本是中文；F170 起是英文代碼大寫（這部分停用，CP106 檢查）
  check("CP63 長表 CSV：UTF-8 BOM、每個欄位加雙引號、第一列表頭、列數跟長表一樣", csv.charCodeAt(0) === 0xfeff && lines[0].slice(1) === CC.ACT_COLS.map((c) => `"${c[0].toUpperCase()}"`).join(",") && lines.length === rows.length + 2 && lines[1].startsWith('"P400","'));
  // CP64 IRR
  const irr = sh("IRR").rows, at = (id, sc, y) => irr.find((r) => r[0] === id && r[4] === sc && r[5] === y), p400 = at("P400", "0%", 5), ri = irr.indexOf(p400) + 1;
  check("CP64 P400 0% 第 5 年：已繳 50,000、解約金 48,570 → IRR ≈ −0.579%，格子是公式 =(J/H)^(1/F)-1", p400[7] === 50000 && p400[9] === 48570 && Math.abs(p400[10].v - (-0.005787)) < 1e-5 && p400[10].f === `=(J${ri}/H${ri})^(1/F${ri})-1` && p400[10].fmt === "0.00%" && p400[6] === "躉繳");
  const y3 = at("P465", "0%", 5), cf = sh("IRR_現金流").rows, k = +y3[10].f.match(/F(\d+)$/)[1], line = cf[k - 1];
  check("CP64 每年繳 USD 1萬、繳 3 年：IRR 引用「IRR_現金流」那一列；第 0 到 2 年初各 −10,000、第 5 年末＋解約金，=IRR(範圍)", /^='IRR_現金流'!F\d+$/.test(y3[10].f) && line[0] === "P465" && line[3] === 5 && line[5].f === `=IRR(G${k}:L${k})` && line.slice(6, 12).join() === `-10000,-10000,-10000,0,0,${y3[9]}`);
  const mo = at("P446", "0%", 10), mk_ = +mo[10].f.match(/F(\d+)$/)[1], ml = cf[mk_ - 1];
  check("CP64 每月繳 USD 300：以月為一格（第 10 年 121 格），=(1+IRR(範圍))^12-1 換成年化；數值跟程式算的一樣", ml[4] === "月" && ml.length === 6 + 121 && /^=\(1\+IRR\(G\d+:[A-Z]+\d+\)\)\^12-1$/.test(ml[5].f) && ml[6] === -300 && ml[6 + 119] === -300 && ml[6 + 120] === mo[9] && typeof mo[10].v === "number" && mo[10].v < 0);
  const no = irr.filter((r) => r[0] === "P431");
  check("CP64 說明書未印出逐年繳費（「第 1 年繳 NT$7.2萬，5 年共 NT$36萬」）：IRR 空白、說明寫原因；只寫「每年繳」的核對每個年度的累計已繳才算", no.length > 0 && no.every((r) => r[10] === "" && r[11] === "說明書未印出逐年繳費金額")
    && CC.payMode("50 歲女性，每年繳 USD 1萬", [{ year: 1, paid: 10000 }, { year: 3, paid: 30000 }]).mode === "annual" && CC.payMode("50 歲女性，每年繳 USD 1萬", [{ year: 1, paid: 10000 }, { year: 3, paid: 25000 }]).mode === null
    && CC.payMode("50 歲女性，躉繳 USD 5萬", [{ year: 1, paid: 50000 }, { year: 5, paid: 50000 }]).mode === "single");
}
// ---------- CP100–CP106 精算用匯出改版（F170）：「無」寫 0、拆一格多個數字、新欄位、封面與商品清單、寬表轉向、代表年齡、檢查、宣告利率歷史、CSV 英文表頭 ----------
{
  const J = (f) => JSON.parse(readFileSync(resolve(ROOT, f), "utf8")), docs = { clauses: CL, prospectus: J("data/prospectus/prospectus.json"), fields: J("data/compare-fields.json") };
  const TI = CC.build(ALLP, ["P401", "P405", "P528", "P498", "P409", "P438", "P446", "P533", "P572", "P400"], { meta: X.meta, docs }), RI = CC.actuarialRows(TI);
  const RT = [["P684"], ["P680", "P682"], ["P677", "P676"]].flatMap((ids) => CC.actuarialRows(CC.build(ALLP, ids, { meta: X.meta, docs, min: 1 })));   // 分紅、利變分開建表：混在一起時比較表只留共同的列
  const q = (R, id, k) => R.filter((o) => o.product_id === id && o.item_key === k), split = (o) => /由原文拆出/.test(o.method || "");
  // CP100 「無」寫 0
  const z = q(RI, "P405", "front_fee")[0], g0 = q(RI, "P438", "gmdb_fee")[0];
  check("CP100 文件寫明不收（保費費用「無」）：數值 0、單位比率、狀態數值；「無（無此保證）」照舊空白、狀態文字", z.raw_text === "無" && z.value === 0 && z.unit === "比率" && z.status === "數值" && g0.raw_text === "無（無此保證）" && g0.value === null && g0.status === "文字");
  // CP101 拆一格多個數字
  const top = q(RI, "P400", "topup")[0];
  check("CP101 主格子認得前綴：「每次 ≥ USD 700」→ 數值下限 700、收取頻率每次、數值幣別 USD", top.value === null && top.value_min === 700 && top.frequency === "每次" && top.value_currency === "USD" && top.status === "數值");
  const mf = q(RI, "P401", "maint_fee").filter(split), wv = q(RI, "P401", "maint_fee_waive")[0], yr = q(RI, "P498", "maint_fee_years")[0];
  check("CP101 保單維護費：各幣別一列（USD 3、JPY 320、每月）；「滿 10 萬免收」→ 免收門檻 100000，幣別與計費基礎留空；「收 4 年」→ 收取年數 4", mf.some((o) => o.value_currency === "USD" && o.value === 3 && o.frequency === "每月") && mf.some((o) => o.value_currency === "JPY" && o.value === 320)
    && wv.value === 100000 && wv.value_currency === null && wv.charge_base === null && wv.item === "保單維護費：免收門檻" && yr.value === 4 && yr.unit === "年");
  const sf = q(RI, "P401", "switch_free")[0], sw = q(RI, "P401", "switch_fee").find(split), wf = q(RI, "P528", "withdrawal_fee")[0], wn = q(RI, "P528", "withdrawal_free")[0], wm = q(RI, "P401", "withdrawal_min")[0];
  check("CP101 轉換與部分提領：免費次數（每年 12 次）、超過後每次費用（NT$500 → TWD、每次）、每次最低提領（TWD 5000）", sf.value === 12 && sf.unit === "次" && sf.frequency === "每年" && sw.value === 500 && sw.value_currency === "TWD" && sw.frequency === "每次"
    && wn.value === 4 && wf.value === 30 && wf.value_currency === "USD" && wm.value === 5000 && wm.value_currency === "TWD");
  const gm = q(RI, "P409", "gmdb_fee").filter(split);
  check("CP101 身故保證費用：明細「撥回型 55–59 歲：男 0.0560%／女 0.0352%」→ 男女各一列，年齡 55、方案寫區間、每月", gm.length === 2 && gm[0].age === 55 && gm[0].sex === "男" && gm[0].value === 0.00056 && gm[1].sex === "女" && gm[1].value === 0.000352 && gm[0].plan === "撥回型 55–59 歲" && gm[0].frequency === "每月");
  const ff = q(RI, "P446", "front_fee").filter(split);
  check("CP101 保費費用：明細「第 1–24 次：目標保費的 33%」一次一列（計費基礎目標保費）；「超額 3%」一列（計費基礎超額保費）", ff.filter((o) => o.pay_count >= 1 && o.pay_count <= 24).every((o) => o.value === 0.33 && o.charge_base === "目標保費") && ff.filter((o) => o.pay_count != null && o.pay_count <= 24).length === 24
    && ff.some((o) => o.charge_base === "超額保費" && o.value === 0.03 && o.pay_count === null));
  const bo = q(RI, "P438", "bonus").filter(split), b2 = q(RI, "P533", "bonus").filter(split);
  check("CP101 加值給付：「第 5 年起每年 0.45%」→ 第 5 年、每年、計費基礎照明細；「第 5–9 年目標保費的 30%」→ 第 5～9 年各一列、計費基礎目標保費", bo.length === 1 && bo[0].policy_year === 5 && bo[0].value === 0.0045 && bo[0].frequency === "每年" && bo[0].charge_base === "前 12 個月平均帳戶價值"
    && b2.length === 5 && b2.every((o, i) => o.policy_year === 5 + i && o.value === 0.3 && o.charge_base === "目標保費"));
  const ma = q(RI, "P528", "min_amount").filter(split);
  check("CP101 最低保費「彈性 USD 1萬／月繳 USD 100」：每段一列，方案寫彈性、月繳", ma.some((o) => o.plan === "彈性" && o.value === 10000 && o.value_currency === "USD") && ma.some((o) => o.plan === "月繳" && o.value === 100));
  const pr = q(RT, "P684", "predetermined_rate").filter(split), ps = q(RT, "P680", "par_surrender_ratio").filter(split), pb = q(RT, "P682", "payback_year").filter(split), ce = q(RT, "P677", "coverage_end").filter(split);
  check("CP101 依繳費年期：預定利率「躉繳、2 年 1.50%／6 年、10 年 2.25%」→ 4 列；分紅解約金比值用逐年明細（5 年期第 10 年 0.96）；回本年度「2 年 第 6–10 年」→ 下限 6、上限 10；保險期間「分期 15–40 年」→ 方案分期",
    pr.map((o) => `${o.plan}=${o.value}`).join() === "躉繳=0.015,2 年期=0.015,6 年期=0.0225,10 年期=0.0225" && ps.some((o) => o.plan === "5 年期" && o.policy_year === 10 && o.value === 0.96) && ps.some((o) => o.plan === "7 年期" && o.policy_year === 5 && o.value === 0.59)
    && pb.some((o) => o.plan === "2 年期" && o.value_min === 6 && o.value_max === 10 && o.unit === "年") && ce.some((o) => o.plan === "分期" && o.value_min === 15 && o.value_max === 40));
  // CP102 新欄位
  check("CP102 長表多「數值幣別、計費基礎、收取頻率、取得方式」：保險成本計費基礎淨危險保額、每月；說明書範例的金額帶範例條件的幣別；取得方式寫文件擷取，拆出來的寫「（由原文拆出）」",
    ["value_currency", "charge_base", "frequency", "method"].every((k) => CC.ACT_COLS.some((c) => c[0] === k)) && q(RI, "P401", "coi").every((o) => o.charge_base === "淨危險保額" && o.frequency === "每月")
    && q(RI, "P400", "example_cv").every((o) => o.value_currency === "USD") && q(RI, "P400", "surrender_schedule")[0].method === "文件擷取" && mf[0].method === "文件擷取（由原文拆出）");
  // CP103 封面、商品清單
  const S = CC.actuarialSheets(TI, { exported_at: "2026-12-20 20:00" }), sh = (n) => S.find((s) => s.name === n), names = S.map((s) => s.name);
  check("CP103 工作表順序：封面第一張、商品清單、長表、寬表、代表年齡、IRR、檢查，欄位說明最後；封面每張工作表一列、點了跳到那張（sheet）",
    names[0] === "封面" && names[1] === "商品清單" && names[2] === "長表" && names[names.length - 1] === "欄位說明" && names.indexOf("寬表_保險成本") < names.indexOf("代表年齡") && names.indexOf("IRR") < names.indexOf("檢查")
    && names.slice(1).every((n) => sh("封面").rows.some((r) => r[1] && r[1].sheet === n && r[1].v === n)) && sh("封面").rows.some((r) => r[1] === "保險年齡" && /超過六個月加一歲/.test(r[2])));
  const pl = sh("商品清單").rows, ix = (h) => pl[0].indexOf(h);
  check("CP103 商品清單一張商品一列（險種代號、幣別、條款連結）；長表不再出公司、商品代碼、險種細類、幣別、備查日、保發中心、上架銀行這些項目",
    pl.length === TI.products.length + 1 && pl.find((r) => r[0] === "P400")[ix("險種代號")] === "XA0092" && pl.find((r) => r[0] === "P400")[ix("幣別")] === "USD／EUR／AUD／JPY" && /XA0092_Provision\.pdf/.test(pl.find((r) => r[0] === "P400")[ix("條款連結")])
    && !RI.some((o) => ["company", "code", "product_type", "currency", "launch", "tii_status", "tii_filing", "banks"].includes(o.item_key)) && sh("長表").filter && sh("商品清單").filter && sh("長表").freeze.join() === "1,3");
  // CP104 寬表轉向、百分比顯示
  const ws = sh("寬表_解約費率").rows, col = ws[0].indexOf("國泰人壽 飛揚一生外幣變額年金保險｜B 型"), wc = sh("寬表_保險成本").rows;
  check("CP104 寬表：保單年度在列、商品（分型）在欄；比率是小數、顯示格式 0.00##%；依繳費次數的不在寬表；保險成本一張、年齡在列、商品 × 男女在欄（原本男女兩張停用）",
    ws[0][0] === "保單年度" && ws.slice(1).every((r, i) => r[0] === i + 1) && col > 0 && ws[1][col].v === 0.075 && ws[1][col].fmt === "0.00##%" && sh("寬表_解約費率").freeze.join() === "1,1"
    && !sh("寬表_保險成本_男") && wc[0].includes("法巴人壽 享富足外幣變額萬能壽險｜男") && wc[0].includes("法巴人壽 享富足外幣變額萬能壽險｜女") && wc.slice(1).every((r, i, l) => typeof r[0] === "number" && (!i || r[0] > l[i - 1][0])));
  // CP105 代表年齡、檢查、宣告利率歷史
  const rp = sh("代表年齡").rows, r401 = rp.find((r) => r[1] === "享富足外幣變額萬能壽險" && r[2] === "男"), a30 = rp[0].indexOf("30 歲"), coi30 = q(RI, "P401", "coi").find((o) => o.age === 30 && o.sex === "男").value;
  check("CP105 代表年齡：商品 × 性別一列，最低、最高投保年齡與每 10 歲；30 歲的值跟長表一樣", rp[0].slice(0, 6).join() === "公司,商品名稱,性別,最低投保年齡,最高投保年齡,投保年齡來源" && r401 && r401[a30] === coi30);
  const ck = sh("檢查").rows, irrRow = ck.find((r) => r[0] === "IRR 公式與程式算的一致"), irrN = sh("IRR").rows.length;
  check("CP105 檢查：各商品列數一商品一列、費用比率範圍、保險成本隨年齡遞增、IRR 公式比對「IRR」最後一欄（程式算的值）", ck.filter((r) => r[0] === "各商品列數").length === TI.products.length && ck.some((r) => r[0] === "費用比率在 0–100% 之間") && ck.some((r) => r[0] === "保險成本隨年齡遞增")
    && irrRow && irrRow[3].f.includes(`ABS('IRR'!K2:K${irrN}-'IRR'!M2:M${irrN})`) && sh("IRR").rows[0][12] === "IRR（程式算，核對用）" && sh("IRR").rows.slice(1).every((r) => r[10] === "" || (r[12] && Math.abs(r[12].v - r[10].v) < 1e-12)));
  await import("../js/declared-rates.js");
  const D = J("data/market/declared-rates.json"), TU = CC.build(ALLP, X.products.filter((p) => p.line === "usd").slice(0, 10).map((p) => p.id), { meta: X.meta, docs }), SU = CC.actuarialSheets(TU, { rates: D }), dr = SU.find((s) => s.name === "宣告利率歷史");
  const hit = TU.products.map((p) => ({ p, h: globalThis.DeclaredRates.find(D, p.company, p.name) })).find((x) => x.h && x.h.p.v.some((v) => typeof v === "number"));
  const dc = dr && dr.rows[0].indexOf(`${hit.p.company_name} ${hit.p.name}`), di = hit && hit.h.p.v.findIndex((v) => typeof v === "number");
  check("CP105 宣告利率歷史：年月在列、商品在欄，值照 declared-rates.json（小數、百分比格式）；沒給資料就沒有這張", dr && dr.rows.length === D._meta.months.length + 1 && dr.rows[1 + di][0] === D._meta.months[di] && Math.abs(dr.rows[1 + di][dc].v - hit.h.p.v[di] / 100) < 1e-12
    && !CC.actuarialSheets(TU, {}).some((s) => s.name === "宣告利率歷史"));
  // CP106 CSV 英文表頭
  const csv = CC.actuarialCSV(TI).split("\r\n");
  check("CP106 長表 CSV 表頭是英文代碼大寫（PRODUCT_ID、POLICY_YEAR、VALUE、VALUE_CURRENCY…）；Excel 長表表頭照舊中文", csv[0].slice(1).startsWith('"PRODUCT_ID","COMPANY","PRODUCT_NAME"') && csv[0].includes('"VALUE_CURRENCY"') && sh("長表").rows[0][0] === "商品代碼");
}
// ---------- CP65、CP66 精算用匯出的入口（F152、F153） ----------
{
  const cjs = readFileSync(resolve(ROOT, "js/compare.js"), "utf8"), gjs = readFileSync(resolve(ROOT, "js/pages.js"), "utf8"), api = readFileSync(resolve(ROOT, "js/api.js"), "utf8"), core = readFileSync(resolve(ROOT, "core.js"), "utf8");
  // CP65 原本也檢查視窗的四顆按鈕（匯出 Excel、PDF、長表 CSV、精算用 Excel）：按鈕這部分停用，2026-12-19 改成三顆（F159），由 CP84 檢查
  check("CP65 比較表匯出視窗：勾選的欄位同樣適用於精算用格式",
    /if \(fmt === "actuarial" \|\| fmt === "csv"\) return exportActuarial\(fmt, T, keys\);/.test(cjs) && /o = \{ only: keys,/.test(cjs));
  // CP65 原本也檢查檔名「精算用_日期.xlsx」「精算用長表_日期.csv」：檔名這部分停用，2026-12-20 改成「保險商品比較_日期」（F168），由 CP95 檢查
  check("CP65 精算用 Excel 先預覽、長表只畫前 300 列（上方寫預覽了幾列）；CSV 直接下載", /R\.previewXLSX\(`\$\{name\}\.xlsx`, \(await API\.actuarialExport\(T, o\)\)\.data, \{ limit: 300 \}\)/.test(cjs)
    && /R\.saveFile\(`\$\{name\}\.csv`, r\.data\)/.test(cjs) && /預覽前 \{k\} 列，下載的檔案包含全部 \{n\} 列/.test(core) && /actuarialExport: route\(/.test(api) && /actuarialCSV: route\(/.test(api));
  check("CP66 商品資料庫「匯出精算資料（n）」：勾 1 張以上可以按、0 張不能按；用比較表同一個建表函式（API.compareTable，min 1）",
    /id="pAct" disabled>/.test(gjs) && /act\.disabled = !n;/.test(gjs) && /R\.exportActuarial\("actuarial", \(await API\.compareTable\(picked\.slice\(\), \{ min: 1 \}\)\)\.data\)/.test(gjs) && /min: o\.min, coi: o\.coi \}/.test(api));
}
// ---------- CP84 匯出視窗只剩三顆按鈕（F159） ----------
{
  const cjs = readFileSync(resolve(ROOT, "js/compare.js"), "utf8"), ft = (cjs.match(/<div class="cx-exp-ft">(.*?)<\/div>`,/) || [])[1] || "";
  const btns = ft.match(/<button[^>]*>/g) || [];
  check("CP84 比較表匯出視窗：依序「匯出 Excel」「匯出 CSV」「匯出 PDF」三顆，都是灰框白底（btn lg，沒有 primary、ghost）；保險商品的 Excel 是精算用、CSV 是長表；投資標的表 Excel 照舊、沒有 CSV",
    btns.length === 3 && btns.every((b) => /class="btn lg"/.test(b)) && !/primary|ghost|精算用 Excel|長表 CSV/.test(ft)
    && ft.indexOf('t("匯出 Excel")') < ft.indexOf('t("匯出 CSV")') && ft.indexOf('t("匯出 CSV")') < ft.indexOf('t("匯出 PDF")')
    && ft.includes('data-exp="${T.kind === "funds" ? "xlsx" : "actuarial"}"') && ft.includes('${T.kind === "funds" ? "" : `<button class="btn lg" type="button" data-exp="csv">'));
}
// ---------- CP85–CP87 商品頁圖表改版（F160–F164，2026-12-19） ----------
{
  const gjs = readFileSync(resolve(ROOT, "js/pages.js"), "utf8"), ajs = readFileSync(resolve(ROOT, "js/assistant.js"), "utf8"), nb = readFileSync(resolve(ROOT, "agent/tools/numbers.js"), "utf8"), ch = readFileSync(resolve(ROOT, "charts.js"), "utf8");
  const tpl = (gjs.match(/R\.ROUTES\.product = \(v\) => \{[\s\S]*?loadProduct\(v, id\);/) || [""])[0];
  check("CP85 商品頁版面：主列左邊「每年持有成本」、右邊最新規格；下面依序投資標的組成 → 公司業績（標題旁「非本商品銷量」）→ 相關新聞；不在規格定位市場的商品公司業績搬到主列左邊",
    /<div class="pd-grid"><section class="card pd-cost" id="pdCostCard">/.test(tpl) && tpl.indexOf('id="pdFundsCard" hidden') > tpl.indexOf("pd-side") && tpl.indexOf('id="pdSalesCard"') > tpl.indexOf('id="pdFundsCard"') && tpl.indexOf("相關新聞") > tpl.indexOf('id="pdSalesCard"')
    && /\$\{t\("公司業績"\)\}/.test(tpl) && /<span class="pd-sales-sub">\$\{t\("非本商品銷量"\)\}<\/span>/.test(tpl) && !/t\("業績趨勢"\)/.test(tpl)
    && /if \(!has && costCard\.isConnected\) \{ costCard\.replaceWith\(salesCard\); drawSales\(sales, salesTab, p, true\); \}/.test(gjs) && /初年度保費等價（全公司合計）/.test(gjs));
  check("CP86 每年持有成本：API.holdCostCurve 持有 1～10 年、大數字是持有 10 年、圖下持有 1／3／5 年；試算條件（costOf 的 label）放圓框 i；算不出來寫缺什麼、不畫圖；說明框標題「持有 N 年後解約」",
    /API\.holdCostCurve\(p\.id\)/.test(gjs) && /f2\(pct\(10\)\)/.test(gjs) && /\[1, 3, 5\]\.map/.test(gjs) && /info = \[c\.label\]\.concat\(c\.notes \|\| \[\]\)/.test(gjs) && /無法試算：條款未載明\{x\}/.test(gjs)
    && /tipLabels: YEARS\.map/.test(gjs) && /\(o\.tipLabels \|\| o\.labels\)\[i\]/.test(ch));
  check("CP87 投資標的組成：三條堆疊長條（標的類型、風險等級含未載明、計價幣別前 5 種＋其他＋未載明），沒有標的資料不顯示；「查看全部標的」在側邊面板列出每一檔；小助手與 numbers.js 改說「公司業績」、加兩條算法",
    /bar\(t\("標的類型"\), kinds\)\}\$\{bar\(t\("風險等級"\), risks\)\}\$\{bar\(t\("計價幣別"\), curSegs\)\}/.test(gjs) && /curs\.slice\(0, 5\)/.test(gjs) && /e\.code !== "not_found"/.test(gjs) && /id="pdFundsAll">\$\{t\("查看全部標的"\)\}/.test(gjs) && /R\.openSheet\(\{ title: t\("可連結投資標的（\{n\}）", \{ n \}\)/.test(gjs)
    && /names: \["業績趨勢", "公司業績"/.test(nb) && /names: \["商品頁每年持有成本"/.test(nb) && /names: \["投資標的組成"\]/.test(nb));
}
// ---------- CP95 匯出的檔名不寫「精算用」（F168） ----------
{
  const cjs = readFileSync(resolve(ROOT, "js/compare.js"), "utf8"), fn = (cjs.match(/async function exportActuarial[\s\S]*?\n  \}/) || [""])[0];
  check("CP95 精算用 Excel、長表 CSV 的檔名是「保險商品比較_日期」，不寫精算用（比較表、商品資料庫共用 exportActuarial）",
    /const name = `\$\{t\("保險商品比較"\)\}_\$\{day\}`;/.test(fn) && !/精算用/.test(fn.replace(/\/\/.*$/gm, "").replace(/\/\*\*[\s\S]*?\*\//, "")));
}
// ---------- CP96 畫面與小助手回覆不寫「精算用」（F169） ----------
{
  const gjs = readFileSync(resolve(ROOT, "js/pages.js"), "utf8"), ajs = readFileSync(resolve(ROOT, "js/assistant.js"), "utf8"), code = (x) => x.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  // 小助手匯出的部分停用：2026-12-20 小助手只回答問題、不再匯出（F173）
  check("CP96 商品資料庫的按鈕叫「匯出 Excel（n）」；畫面上的字（t(\"…\")）都不寫精算",
    /id="pAct" disabled>\$\{t\("匯出 Excel"\)\}/.test(gjs) && /t\("匯出 Excel（\{n\}）", \{ n \}\) : t\("匯出 Excel"\)/.test(gjs)
    && ![gjs, ajs].some((x) => /t\("[^"]*精算[^"]*"/.test(code(x))));
}
// ---------- CP107 頁名跟著分頁（F171） ----------
{
  const cjs = readFileSync(resolve(ROOT, "js/compare.js"), "utf8");
  check("CP107 頁名：競品比較「商品比較表」、商品開發「規格定位」（不再每個分頁都叫規格定位）",
    /<h1>\$\{t\(st\.tab === "dev" \? "規格定位" : st\.tab === "funds" \? "投資標的比較表" : "商品比較表"\)\}<\/h1>/.test(cjs) && !/<h1>\$\{t\("規格定位"\)\}<\/h1>/.test(cjs));
}
// ---------- CP108 商品資料庫拿掉「通路」欄（F172） ----------
{
  const gjs = readFileSync(resolve(ROOT, "js/pages.js"), "utf8");
  check("CP108 商品資料庫的表沒有「通路」欄（只有銀行或空白）；公司、商品、險種、幣別、備查日照舊",
    !/th\("ch", "通路"\)/.test(gjs) && /\$\{th\("cur", "幣別"\)\}\$\{th\("launch", "備查日"/.test(gjs) && !/<td>\$\{esc\(\(p\.channels \|\| \[\]\)/.test(gjs));
}
// ---------- CP109 商品資料庫「已選（n）」預設收合、點了展開（F174） ----------
{
  const gjs = readFileSync(resolve(ROOT, "js/pages.js"), "utf8"), h = readFileSync(resolve(ROOT, "index.html"), "utf8");
  check("CP109 「已選（n）」預設收合（pickOpen = false），標題是按鈕（aria-expanded），收合時列加 inert；展開用 grid-template-rows 0fr ↔ 1fr 動畫、箭頭轉向",
    /let pickOpen = false;/.test(gjs) && /class="p-pk-t" aria-expanded="\$\{pickOpen\}"/.test(gjs) && /r\.toggleAttribute\("inert", !pickOpen\)/.test(gjs) && /<div class="pk-c"><div>/.test(gjs)
    && /\.pk-c \{ display: grid; grid-template-rows: 0fr;/.test(h) && /#pPicked\.open \.pk-c \{ grid-template-rows: 1fr;/.test(h) && /#pPicked\.open \.p-pk-i \{ transform: rotate\(0deg\); \}/.test(h));
}
// ---------- CP111 商品資料庫的下拉選單一律往下展開（F175） ----------
// 停用（F176，2026-12-20）：pages.js 的 fancySelect 與 ["#pfCo", "#pfLine", "#pfCur"] 那一行、清單 position: absolute 的寫法，
//   搬到全站共用的 js/fancy-select.js（自動換掉每一個 <select>，清單改 position: fixed）；行為部分改看新檔，新的見 CP112
{
  const gjs = readFileSync(resolve(ROOT, "js/fancy-select.js"), "utf8"), pjs = readFileSync(resolve(ROOT, "js/pages.js"), "utf8"), h = readFileSync(resolve(ROOT, "index.html"), "utf8");
  check("CP111 公司、險種、幣別改用自己畫的清單：原本的 <select> 留著當資料來源、選了發 change；listbox／option、aria-expanded、↑↓ Enter Esc（F176 起由 js/fancy-select.js 自動換）",
    /\$\{t\("公司"\)\}<\/label><select id="pfCo"|id="pfCo"/.test(pjs) && /sel\.dispatchEvent\(new Event\("change", \{ bubbles: true \}\)\)/.test(gjs) && /new MutationObserver\(/.test(gjs)
    && /setAttribute\("role", "listbox"\)/.test(gjs) && /role="option"/.test(gjs) && /aria-expanded/.test(gjs) && /k === "ArrowDown"/.test(gjs) && /k === "Escape"/.test(gjs)
    && /<script src="js\/fancy-select\.js"><\/script>/.test(h));
}
// ---------- CP112 全站的下拉選單都換成往下展開的清單（F176） ----------
{
  const fjs = readFileSync(resolve(ROOT, "js/fancy-select.js"), "utf8"), pjs = readFileSync(resolve(ROOT, "js/pages.js"), "utf8"), h = readFileSync(resolve(ROOT, "index.html"), "utf8");
  const css = h.slice(h.indexOf("/* 全站的下拉選單（F175、F176"), h.indexOf("@media print { .fsel-b"));
  check("CP112 js/fancy-select.js 自動換掉頁面上現有與之後加進來的 <select>（multiple、size > 1、data-native 除外）；pages.js 不再自己叫 fancySelect",
    /new MutationObserver\(\(ms\) => ms\.forEach\(\(m\) => m\.addedNodes\.forEach\(scan\)\)\)\.observe\(document\.body, \{ childList: true, subtree: true \}\)/.test(fjs)
    && /sel\.multiple \|\| sel\.size > 1 \|\| sel\.hasAttribute\("data-native"\)/.test(fjs) && !/fancySelect/.test(pjs)
    && h.indexOf('<script src="js/fancy-select.js">') > h.indexOf('<script src="core.js">'));
  check("CP112 清單放在 body 下、position: fixed，在框的正下方（r.bottom + 6），下面剩不到 140px 才往上；捲動、改視窗大小、換頁都會關",
    /\.fsel-l \{ position: fixed;/.test(css) && /list\.style\.top = up \? "" : `\$\{r\.bottom \+ 6\}px`/.test(fjs) && /below < 140 && above > below/.test(fjs)
    && /addEventListener\("scroll"/.test(fjs) && /addEventListener\("resize"/.test(fjs) && /addEventListener\("hashchange"/.test(fjs));
  check("CP112 大小照原本的 select（字級、粗細、內距、圓角），原本的 select 留在同一格撐版面；程式改 value／selectedIndex 按鈕跟著變；選了發 input、change",
    /b\.fontSize = cs\.fontSize; b\.fontWeight = cs\.fontWeight; b\.borderRadius = cs\.borderRadius;/.test(fjs) && /\.fsel > \.fsel-b, \.fsel > \.fsel-native \{ grid-area: 1 \/ 1; \}/.test(css)
    && /Object\.defineProperty\(sel, "value"/.test(fjs) && /Object\.defineProperty\(sel, "selectedIndex"/.test(fjs)
    && /sel\.dispatchEvent\(new Event\("input", \{ bubbles: true \}\)\); sel\.dispatchEvent\(new Event\("change", \{ bubbles: true \}\)\)/.test(fjs));
}
// ---------- CP68 觀測站解約金例表進長表（F154） ----------
{
  const J = (f) => JSON.parse(readFileSync(resolve(ROOT, f), "utf8")), CV = J("data/insinfo-cv.json"), docs = { fields: J("data/compare-fields.json") };
  const T = CC.build(X.products, ["P679", "P677"], { meta: X.meta, docs }), rows = CC.actuarialRows(T, { cv: CV }), g = CV.P679.groups[0], r0 = g.rows[0];
  const res = rows.filter((o) => o.product_id === "P679" && o.item_key === "cv_table_reserve"), sv = rows.filter((o) => o.product_id === "P679" && o.item_key === "cv_table_surrender");
  check("CP68 data/insinfo-cv.json：依商品分組、只留數字與條件；幣別待確認的 3 張與同一條件印了兩種數字的不出；沒有重複的列", CV._meta.excluded.join() === "P680,P684,P752" && !CV.P680 && CV._meta.ambiguous.every((id) => !CV[id])
    && Object.entries(CV).filter(([k]) => k !== "_meta").every(([, v]) => v.groups.every((x) => new Set(x.rows.map((y) => y[0] + "|" + y[1])).size === x.rows.length)) && /life5-1-5\.aspx/.test(CV.P679.url) && /^\d{4}-\d{2}-\d{2}$/.test(CV.P679.as_of));
  check("CP68 長表多 cv_table_reserve、cv_table_surrender：帶性別、年齡、保單年度，繳費年期等放「方案」、保額放「範例條件」，數值照觀測站",
    res.length === CV.P679.groups.reduce((a, x) => a + x.rows.length, 0) && res.length === sv.length && res[0].age === r0[0] && res[0].policy_year === r0[1] && res[0].value === r0[2] && sv[0].value === r0[3]
    && res[0].sex === g.sex.replace(/性$/, "") && res[0].plan === [g.pay_period, g.term, g.pay_pattern, g.basis].join("｜") && res[0].example_condition.startsWith(`保額 ${g.sum_insured}（${g.currency}）`) && res[0].source_doc === "觀測站" && res[0].unit === "金額");
  check("CP68 沒給例表資料、或只勾了別的欄位時不出；欄位說明寫出不列的原因", !CC.actuarialRows(T).some((o) => /^cv_table/.test(o.item_key)) && !CC.actuarialRows(T, { cv: CV, only: ["front_fee"] }).some((o) => /^cv_table/.test(o.item_key))
    && CC.actuarialSheets(T, { cv: CV }).find((s) => s.name === "欄位說明").rows.some((r) => r[0] === "觀測站解約金例表" && /幣別待確認的 3 張/.test(r[2])));
}
{ // 側邊面板重排（2026-12-19 使用者要求：簡潔、字大一點）
  const cjs = readFileSync(resolve(ROOT, "js/compare.js"), "utf8"), css = readFileSync(resolve(ROOT, "index.html"), "utf8");
  check("CP74 側邊面板：商品一行（.cx-who）、原始數值與取位收進大數字的圓框 i、其他項目一張清單（.cx-list）、來源類別＋來源＋頁碼＋資料日期一張來源卡（.cx-src-card），字 16px",
    /<p class="cx-who">\$\{who\}<\/p>/.test(cjs) && /numInfo \? window\.UI\.info\(numInfo\)/.test(cjs) && /<ul class="cx-list">/.test(cjs) && /cx-src-card/.test(cjs) && !/\[t\("頁碼"\), esc/.test(cjs) && !/\[t\("商品"\), p\.is_draft/.test(cjs)
    && /\.cx-list li > span \{[^}]*font-size: 16px/.test(css) && /\.cx-dl \{[^}]*font-size: 16px/.test(css));
}
// ---------- CP69 保發中心標示已停售的商品移出（F157） ----------
{
  const TII = JSON.parse(readFileSync(resolve(ROOT, "data/tii/tii-products.json"), "utf8")).products, stop = Object.entries(TII).filter(([, v]) => v.status === "已停售"), S = (X.retired || []).filter((p) => p.status === "已停售");
  check("CP69 保發中心每一版都標示停售的 16 張移到 retired：不在商品清單、狀態「已停售」、停售日與出處照保發中心", stop.length === 16 && S.map((p) => p.id).sort().join() === stop.map(([id]) => id).sort().join()
    && S.every((p) => p.retired.date === TII[p.id].stop && /insprod\.tii\.org\.tw/.test(p.retired.url) && p.retired.as_of === "2026-12-19") && !X.products.some((p) => TII[p.id] && TII[p.id].status === "已停售") && FIXED.filter((f) => f.field === "stopped").length === 16);
  const Y = JSON.parse(JSON.stringify(RAW)); globalThis.DATA_FIXES.apply(Y);
  const cjs69 = readFileSync(resolve(ROOT, "js/compare.js"), "utf8");
  check("CP69 舊連結帶到已移出的商品：比較表先拿掉再開、提示張數，不整張載入失敗", /gone = new Set\(\[\]\.concat\(RD\.retired \|\| \[\], RD\.dropped \|\| \[\]\)/.test(cjs69) && /已停售或不再收錄，已從比較表拿掉/.test(cjs69));
  check("CP69 重複套用不會再移；測試用的假資料（沒有銀行貨架）不動", globalThis.DATA_FIXES.apply(Y).length === 0 && Y.products.length === 368 && globalThis.DATA_FIXES.apply({ products: [{ id: "P436", name: "x" }] }).every((f) => f.field !== "stopped"));
}
// ---------- CP80–CP83 保發中心銷售狀態、核備日期與文號（F158） ----------
{
  const J = (f) => JSON.parse(readFileSync(resolve(ROOT, f), "utf8")), TS = J("data/tii/tii-status.json"), TP = J("data/tii/tii-products.json").products;
  check("CP80 data/tii/tii-status.json：每張的銷售狀態、核備日期、文號、保發中心名稱跟 tii-products.json 一樣；_meta 有出處與查詢日", Object.keys(TP).every((id) => TS[id] && TS[id].status === TP[id].status && TS[id].appr_no === TP[id].appr_no && TS[id].appr_date === TP[id].appr_date && TS[id].tii_name === TP[id].tii_name)
    && Object.keys(TS).length === Object.keys(TP).length + 1 && /insprod\.tii\.org\.tw/.test(TS._meta.url) && TS._meta.as_of === "2026-12-19");
  const docs = { fields: J("data/compare-fields.json"), tii: TS }, T = CC.build(X.products, ["P400", "P776"], { meta: X.meta, docs });
  const g = T.groups.find((x) => x.rows.some((r) => r.key === "launch")), keys = g.rows.map((r) => r.key), at = (k) => g.rows.find((r) => r.key === k);
  const s4 = at("tii_status").cells.P400, f4 = at("tii_filing").cells.P400, m = at("tii_status").cells.P776;
  check("CP81 比較表「備查日」後面多「保發中心銷售狀態」「核備日期與文號」：值照保發中心，來源是保發中心資料庫與查詢日，點開看得到保發中心的商品名稱", keys.indexOf("tii_status") === keys.indexOf("launch") + 1 && keys.indexOf("tii_filing") === keys.indexOf("launch") + 2
    && s4.display === "未停售" && f4.display === "巴黎壽字第1150001599號（2026-07-15）" && s4.source.label === "保險事業發展中心 保險商品查詢資料庫" && s4.source.url === "https://insprod.tii.org.tw/" && s4.source.as_of === "2026-12-19" && f4.detail[0][1] === TS.P400.tii_name && at("tii_status").info);
  const noFile = CC.build(X.products, ["P400", "P401"], { meta: X.meta, docs: { fields: docs.fields } });
  check("CP81 保發中心沒對到的商品（P776）、沒讀到檔案時：值是 null，寫「保發中心查無」，不填別的", m.missing && m.value === null && m.display === "保發中心查無" && at("tii_filing").cells.P776.display === "保發中心查無"
    && noFile.groups.flatMap((x) => x.rows).filter((r) => /^tii_/.test(r.key)).every((r) => Object.values(r.cells).every((c) => c.missing && c.display === "保發中心查無")));
  const DT = await import("../agent/tools/data.js"), gp = DT.get_product.run({ id: "P400" }).product.tii;
  const ct = tools.REGISTRY && tools.REGISTRY.get("compare_table").run({ ids: ["P400", "P401"] }), crow = ct && ct.table && ct.table.rows.find((r) => r.field === "保發中心銷售狀態");
  check("CP82 小助手：get_product 帶保發中心銷售狀態、文號、核備日期與出處；compare_table 也有這兩列（跟網頁同一份）；沒對到的不給", gp && gp.status === "未停售" && gp.approval_no === TS.P400.appr_no && gp.approval_date === "2026-07-15" && gp.as_of === "2026-12-19"
    && !DT.get_product.run({ id: "P776" }).product.tii && (!tools.REGISTRY || (crow && crow.values.P400 === "未停售")), JSON.stringify(crow));
  const api = readFileSync(resolve(ROOT, "js/api.js"), "utf8"), pg = readFileSync(resolve(ROOT, "js/pages.js"), "utf8"), vc = J("vercel.json");
  check("CP83 網頁：比較表與商品頁讀同一份 tii-status.json；商品頁規格表多兩列、出處在圓框 i；Vercel 的 agent 函式帶這個檔", /getJSON\("data\/tii\/tii-status\.json"\)/.test(api) && /async function mockGetProduct[\s\S]{0,400}\(await compareDocs\(\)\)\.tii/.test(api)
    && /\["保發中心銷售狀態", tii && tii\.status/.test(pg) && /\["核備日期與文號", tii && tii\.appr_no/.test(pg) && /info \? U\.info\(info\)/.test(pg) && /data\/tii\/tii-status\.json/.test(vc.functions["api/agent.js"].includeFiles));
}
// ---------- CP88 保發中心費率表補年繳保費（F166） ----------
{
  const J = (f) => JSON.parse(readFileSync(resolve(ROOT, f), "utf8")), TS = J("data/tii/tii-status.json"), FD = J("data/compare-fields.json");
  const got = Object.keys(TS).filter((id) => TS[id].std_premium), sp = (id) => TS[id].std_premium;
  check("CP88 tii-status.json：14 張傳統型有費率表讀的年繳保費（doc tii、男女各年期在 detail、註明表定保費未扣折扣）；都是比較表文件裡沒有年繳保費的；值照表印的",
    got.length === 14 && got.every((id) => sp(id).doc === "tii" && !(FD[id] && FD[id].std_premium) && sp(id).detail.some(([k, v]) => k === "依據" && /表定保費/.test(v)) && sp(id).terms.every((t) => t.m > 0 && t.f > 0))
    && sp("P700").value === 1578 && sp("P700").display === "NT$1,578（40 歲男・3 年期，每萬元保額）" && sp("P744").value === 9123 && /每千元/.test(sp("P744").detail.find(([k]) => k === "原文單位")[1])
    && sp("P701").age === 50 && sp("P762").value === 1446 && sp("P688").display === "USD 2,955（40 歲男・躉繳，每萬元保額）" && sp("P677").value === 11200 && sp("P677").unit === "每百萬保額", got.join(","));
  const docs = { fields: FD, tii: TS }, cellOf = (ids, id) => CC.build(X.products, ids, { meta: X.meta, docs }).groups.flatMap((g) => g.rows).find((r) => r.key === "std_premium").cells[id];
  const a = cellOf(["P700", "P679"], "P700"), b = cellOf(["P700", "P679"], "P679"), m = cellOf(["P677", "P676"], "P677"), none = CC.build(X.products, ["P700", "P679"], { meta: X.meta, docs: { fields: FD } }).groups.flatMap((g) => g.rows).find((r) => r.key === "std_premium").cells.P700;
  check("CP88 比較表「年繳保費」：文件沒寫的用保發中心費率表（來源寫「…・費率表」、查詢日、只連資料庫）；文件有的（P679 的 DM）不蓋；房貸壽險是每百萬保額；沒讀到檔案時照舊「條款未載明」",
    a.display === sp("P700").display && a.source.label === "保險事業發展中心 保險商品查詢資料庫・費率表" && a.source.url === "https://insprod.tii.org.tw/" && a.source.as_of === "2026-12-19" && a.detail.length === 3
    && b.source.label === FD.P679.std_premium.title && m.display === "NT$11,200（5 年期平準型・躉繳，40 歲男）" && m.unit === "每百萬保額" && none.missing);
  const gp = (await import("../agent/tools/data.js")).get_product.run({ id: "P700" }).product.tii;
  const w = { I18N_EN: {} }; new Function("window", readFileSync(resolve(ROOT, "js/i18n-en.js"), "utf8"))(w);
  const en = (v) => w.I18N_CELLS.reduce((x, [re, to]) => x.replace(re, to), v), cjk = /[\u4e00-\u9fff]/;
  check("CP88 小助手 get_product 帶費率表的年繳保費；英文介面的值、明細、算式都翻得出來",
    gp && gp.std_premium && gp.std_premium.display === sp("P700").display && got.every((id) => !cjk.test(en(sp(id).display)) && sp(id).detail.every(([k, v]) => !cjk.test(en(k)) && !cjk.test(en(v))) && (!sp(id).formula || !cjk.test(en(sp(id).formula))))
    && w.I18N_EN["保險事業發展中心 保險商品查詢資料庫・費率表"], got.filter((id) => cjk.test(en(sp(id).display))).join(","));
}

// ---------- CP90–CP92 宣告利率歷史（F147） ----------
{
  await import("../js/declared-rates.js");
  const DR = globalThis.DeclaredRates, J = (f) => JSON.parse(readFileSync(resolve(ROOT, f), "utf8")), D = J("data/market/declared-rates.json"), H = J("data/market/declared-rates-history.json"), M = D._meta.months, n = M.length;
  const prods = Object.entries(D.companies).flatMap(([co, c]) => Object.entries(c.products).map(([k, p]) => ({ co, k, p })));
  check("CP90 declared-rates.json：最近 36 個月、每張的值對齊月份、都是 0–10 的數字或 null、至少一個月有值；現售／停售都有依據，貨幣帳戶與沒有清單的公司是 null",
    n === 36 && M[n - 1] === D._meta.latest && prods.every(({ p }) => p.v.length === n && p.v.every((x) => x === null || (typeof x === "number" && x >= 0 && x <= 10)) && p.v.some((x) => x != null))
    && prods.every(({ p }) => ((p.status ?? null) === null && (p.status_from ?? null) === null) || (["現售", "停售"].includes(p.status) && ["官網", "保發中心"].includes(p.status_from)))
    && prods.filter(({ p }) => p.kind === "貨幣帳戶").every(({ p }) => (p.status ?? null) === null) && Object.values(D.companies).every((c) => c.source && /^https:\/\//.test(c.source.url)), prods.length);
  const same = prods.filter(({ co, k }) => H.companies[co] && H.companies[co].products[k]).slice(0, 400);
  check("CP90 history 檔跟 36 個月的檔同一份：每個月的值一樣；未收錄的公司（合庫、安達、保誠、安聯）有原因、不在資料裡",
    same.length === 400 && same.every(({ co, k, p }) => M.every((m, i) => (H.companies[co].products[k].rates[m] ?? null) === p.v[i]))
    && ["tcblife", "chubb", "pru", "allianz"].every((c) => D._meta.not_covered[c] && D._meta.not_covered[c].reason && !D.companies[c]));
  const [a1] = DR.keys("國泰人壽美智守護利率變動型美元終身保險（定期給付型）"), [b1] = DR.keys("美智守護利率變動型美元終身保險(定期給付型)");
  check("CP91 名稱比對：公司前綴、全半形括號、尾巴帶英文字母的險種代碼拿掉；「(104)」這種是名稱的一部分不拿；第二層「增額」「壽險」放寬",
    a1 === b1 && DR.keys("某某利率變動型終身壽險(UISDWLB)")[0] === DR.keys("某某利率變動型終身壽險")[0] && DR.keys("鑫利(104)利率變動型年金")[0] !== DR.keys("鑫利利率變動型年金")[0]
    && DR.keys("美利增額終身壽險")[1] === DR.keys("美利終身保險")[1]);
  const P683 = X.products.find((p) => p.id === "P683"), v = DR.productView(D, P683.co, P683.name), raw = v && D.companies.cathay.products[v.key];
  check("CP91 productView：網站商品 P683 對到國泰官網商品，最新值、最低最高、調整紀錄都從 v 算出來", v && raw && v.latest === raw.v[n - 1] && v.min === Math.min(...raw.v.filter((x) => x != null)) && v.max === Math.max(...raw.v.filter((x) => x != null))
    && v.changes.every((c) => raw.v[M.indexOf(c.month)] === c.to && c.from !== c.to) && v.status === raw.status);
  const mv = DR.marketView(D, "USD"), cur = prods.filter(({ p }) => p.kind !== "貨幣帳戶" && p.cur === "USD" && p.status === "現售" && p.v[n - 1] != null).map(({ p }) => p.v[n - 1]);
  check("CP91 marketView：全市場現售中位數＝現售美元商品最新月的中位數；宣告張數少於 5 的公司不列；公司依中位數由高到低", mv.market_med_current === DR.median(cur) && mv.market_n_current === cur.length
    && mv.companies.every((c) => c.latest_n >= 5) && mv.companies.every((c, i) => i === 0 || mv.companies[i - 1].latest >= c.latest));
  const api = readFileSync(resolve(ROOT, "js/api.js"), "utf8"), pg = readFileSync(resolve(ROOT, "js/pages.js"), "utf8"), vm = readFileSync(resolve(ROOT, "views-market.js"), "utf8"), html = readFileSync(resolve(ROOT, "index.html"), "utf8"), en = readFileSync(resolve(ROOT, "js/i18n-en.js"), "utf8");
  check("CP92 網頁：API.declaredRates 讀同一份檔；商品頁「宣告利率歷史」用 productView、對不到整塊隱藏；市場數據「各公司宣告利率」卡進頁才讀；index.html 在 market-stats.js 後載入；英文字典有這些字",
    /getJSON\("data\/market\/declared-rates\.json"\)/.test(api) && /declaredRates: route\("declaredRates"/.test(api) && /window\.DeclaredRates/.test(pg) && /DRM\.productView\(S, p\.company_id, p\.name\)/.test(pg) && /id="pdRate" hidden/.test(pg)
    && /id: "declared"/.test(vm) && /loadDeclared\(\)/.test(vm) && html.indexOf("js/declared-rates.js") > html.indexOf("js/market-stats.js") && html.includes('<script src="js/declared-rates.js"></script>')
    && ["宣告利率歷史", "官網宣告利率", "調整次數", "各公司宣告利率（36 個月）", "現售中位數", "本月調升／調降"].every((k) => en.includes(`"${k}":`)));
}
// ---------- CP94 商品資料庫的險種選單（2026-12-20） ----------
{
  const pg = readFileSync(resolve(ROOT, "js/pages.js"), "utf8"), api = readFileSync(resolve(ROOT, "js/api.js"), "utf8"), en = readFileSync(resolve(ROOT, "js/i18n-en.js"), "utf8");
  check("CP94 險種選單照實際商品數列出、括號標張數，沒有商品的險種不列（其他頁帶進來的篩選照樣選著）；annuity 叫「利變年金」（變額年金屬投資型）",
    /const nLine = r\.data\.reduce/.test(pg) && /Object\.keys\(API\.LINES\)\.filter\(\(k\) => nLine\[k\] \|\| pf\.line === k\)/.test(pg)
    && !/<select id="pfLine">[^\n]*Object\.keys\(API\.LINES\)\.map/.test(pg) && /annuity: "利變年金"/.test(api) && en.includes('"利變年金":'));
}
// ---------- CP97 商品資料庫「已選」置頂（2026-12-20） ----------
{
  const pg = readFileSync(resolve(ROOT, "js/pages.js"), "utf8"), html = readFileSync(resolve(ROOT, "index.html"), "utf8"), en = readFileSync(resolve(ROOT, "js/i18n-en.js"), "utf8");
  // 2026-12-20 F174：#pPicked 多了 class（展開時 open），這裡只放寬 tbody 的寫法；收合、展開由 CP109 檢查
  check("CP97 已選置頂：結果表最上面一段 #pPicked 列出勾過的商品（從全部商品找，不受篩選、搜尋、翻頁影響），標題「已選（n）」；有已選時下面加「搜尋結果（n）」；勾選用事件委派、只重畫已選那段並同步勾勾；一鍵清空／復原經 updatePicked 重畫",
    /<tbody id="pPicked"[^>]*>\$\{pickedRows\(\)\}<\/tbody>/.test(pg) && /allById = new Map\(\(await API\.listProducts\(\{\}\)\)/.test(pg) && /t\("已選"\)\}\$\{cnt\(ps\.length\)\}/.test(pg)
    && /id="pResH"/.test(pg) && /addEventListener\("change"/.test(pg) && /function drawPicked\(v\)/.test(pg) && /pClear"\)\.hidden = !n;\n    drawPicked\(v\);/.test(pg)
    && /tr\.p-grp th/.test(html) && /#pPicked/.test(html) && en.includes('"已選":') && en.includes('"搜尋結果":'));
}
// ---------- CP98 商品資料庫拿掉「已追蹤公司」篩選（2026-12-20） ----------
{
  const pg = readFileSync(resolve(ROOT, "js/pages.js"), "utf8"), html = readFileSync(resolve(ROOT, "index.html"), "utf8");
  const list = pg.slice(pg.indexOf("// ================= 商品清單 ================="), pg.indexOf("// ================= 商品詳細 ================="));
  check("CP98 商品資料庫篩選只剩關鍵字、公司、險種、幣別：沒有「已追蹤公司」按鈕、pf.follow、followMap 篩選；版面四欄",
    list.length > 1000 && !/data-follow|pfFollowL|pf\.follow|followMap/.test(list) && /\.filters\.pfilters \{ grid-template-columns: minmax\(0, 2fr\) repeat\(3, minmax\(0, 1fr\)\); \}/.test(html));
}
// ---------- CP120–CP122 分紅保單紅利實現率（F147） ----------
{
  await import("../js/dividend-realization.js");
  const DV = globalThis.DividendRealization, J = (f) => JSON.parse(readFileSync(resolve(ROOT, f), "utf8")), D = J("data/market/dividend-realization.json");
  const CO = ["fubon", "cathay", "nanshan", "taiwanlife", "kgi", "skl", "chubb", "pru", "yuanta", "cardif"], NC = ["aia", "farglory", "firstlife", "tcblife", "allianz", "transglobe"];
  const prods = Object.entries(D.companies).flatMap(([co, c]) => Object.entries(c.products).map(([k, p]) => ({ co, k, p })));
  const okE = (e) => !e || (e.cells ? e.n === e.cells.length && (e.min == null || (e.min <= e.max && e.min >= 0 && e.max <= 2000)) : typeof e.text === "string" && (e.rate == null || (e.rate >= 0 && e.rate <= 2000)));
  check("CP120 dividend-realization.json：10 家官網有公布、每家有來源網址與年度換算；年度鍵是 2010–2027 的西元年、原文年度寫法都留著；每格是原文字串或格子表（格數＝cells）、rate 是 0–2000 的數字",
    CO.every((c) => D.companies[c] && D.companies[c].n_rate > 0 && /^https:\/\//.test(D.companies[c].source.url) && D.companies[c].source.year_rule)
    && prods.every(({ p }) => p.name && Object.entries(p.years).every(([y, v]) => /^20(1\d|2[0-7])$/.test(y) && v.label && okE(v.annual) && okE(v.terminal) && Object.values(v.kinds || {}).every(okE) && (v.ratio == null || (v.ratio > 0 && v.ratio <= 100)))), prods.length);
  check("CP120 沒有分紅保單或還沒公布的 6 家（友邦、遠雄、第一金、合庫、安聯、全球）有原文原因、網址與短標籤，不在資料裡；安聯標「尚未公布實現率」",
    NC.every((c) => { const x = D._meta.not_covered[c]; return x && x.reason && /^https:\/\//.test(x.url) && x.label && !D.companies[c]; }) && D._meta.not_covered.allianz.label === "尚未公布實現率");
  const P = (co, f) => Object.values(D.companies[co].products).find(f), A = (p, y) => p && p.years[y] && p.years[y].annual;
  const ns = P("nanshan", (p) => p.name === "朝陽人壽萬寶朝宗終身壽險"), yt = D.companies.yuanta.products["yuanta|PW0"], cd = P("cardif", (p) => /鴻運金喜/.test(p.name)), pc = P("pru", (p) => p.code === "9FB3");
  const sk = D.companies.skl.products["skl|SX"], tl = P("taiwanlife", (p) => p.code === "3K0/3L0");
  check("CP121 抽查原文：南山萬寶朝宗 2024–2026 都 40%（比率 70%、約10百萬）；元大 PW0 保單分紅年度 112＝54%、114＝85%（351,596 元）；法巴鴻運金喜 2026 增額分紅保額 105%（85%）；保誠 9FB3 2026 累積年度紅利 111%（85%）；新光 SX 132%；台灣人壽 3K0/3L0 150%→153%→193%",
    ["2024", "2025", "2026"].every((y) => A(ns, y).text === "40%") && ns.years["2026"].ratio === 70 && ns.years["2026"].distributable.text === "約10百萬"
    && A(yt, "2024").text === "54%" && yt.years["2024"].label === "保單分紅年度 112" && A(yt, "2026").text === "85%" && yt.years["2026"].distributable.value === 351596 && yt.years["2026"].ratio === 70
    && cd.years["2026"].kinds["增額分紅保額"].text === "105%" && cd.years["2026"].ratio === 85
    && A(pc, "2026").min === 111 && A(pc, "2026").max === 111 && pc.years["2026"].ratio === 85 && pc.years["2026"].main === "累積年度紅利分紅實現率"
    && A(sk, "2026").text === "132%" && sk.years["2026"].distributable.text.startsWith("66,758") && ["150%", "153%", "193%"].every((x, i) => A(tl, String(2024 + i)).text === x));
  const P700 = X.products.find((p) => p.id === "P700"), v = P700 && DV.productView(D, P700.co, P700.name, P700.id), mv = DV.marketView(D);
  const aiaP = X.products.find((p) => p.co === "aia"), va = aiaP && DV.productView(D, "aia", aiaP.name, aiaP.id);
  check("CP122 productView：P700 對到富邦官網商品、最新宣告年的值照抄、年度由新到舊；友邦商品回沒有分紅保單的原因；marketView 公司依固定順序（不依數字排）、加總＝各公司、沒公布的 6 家帶標籤",
    v && v.listed && v.latest && v.latest.annual.text === D.companies.fubon.products[v.key].years[String(v.latest.decl)].annual.text && v.years.every((y, i) => i === 0 || v.years[i - 1].decl > y.decl)
    && (!aiaP || (va && !va.listed && /不分紅保單/.test(va.not_covered.reason)))
    && mv.companies.every((c, i) => i === 0 || DV.ORDER.indexOf(mv.companies[i - 1].co) < DV.ORDER.indexOf(c.co)) && mv.products === prods.length
    && mv.companies.every((c) => c.dist.below + c.dist.at + c.dist.above + c.dist.mixed === c.latest_n) && mv.not_covered.length === 6 && mv.not_covered.every((c) => c.label));
  const api = readFileSync(resolve(ROOT, "js/api.js"), "utf8"), pg = readFileSync(resolve(ROOT, "js/pages.js"), "utf8"), vm = readFileSync(resolve(ROOT, "views-market.js"), "utf8"), html = readFileSync(resolve(ROOT, "index.html"), "utf8"), en = readFileSync(resolve(ROOT, "js/i18n-en.js"), "utf8");
  check("CP122 網頁：API.dividendRealization 讀同一份檔；商品頁「紅利實現率」用 productView、預設隱藏；市場數據「分紅保單紅利實現率」卡進頁才讀、沒公布的公司用短標籤；index.html 在 declared-rates.js 後載入；英文字典有這些字",
    /getJSON\("data\/market\/dividend-realization\.json"\)/.test(api) && /dividendRealization: route\("dividendRealization"/.test(api) && /DV\.productView\(S, p\.company_id, p\.name, p\.id\)/.test(pg) && /id="pdDiv" hidden/.test(pg)
    && /id: "dividend"/.test(vm) && /loadDividend\(\)/.test(vm) && /T\(c\.label\)/.test(vm) && html.indexOf("js/dividend-realization.js") > html.indexOf("js/declared-rates.js")
    && ["紅利實現率", "官網紅利揭露", "分紅保單紅利實現率", "沒有分紅保單", "尚未公布實現率", "分配予要保人之比率", "適用期間：{x}", "{y} 年宣告的{k}（{l}）"].every((k) => en.includes(`"${k}":`)));
}
// ---------- CP110 險種「美元利變」改叫「利變壽險」（使用者 2026-12-20 決定；鍵 usd、usd_interest 不變） ----------
{
  const api = readFileSync(resolve(ROOT, "js/api.js"), "utf8"), dj = readFileSync(resolve(ROOT, "data.js"), "utf8"), sa = readFileSync(resolve(ROOT, "api/_agent/data.js"), "utf8"), va = readFileSync(resolve(ROOT, "views-ai.js"), "utf8"), at = readFileSync(resolve(ROOT, "agent/tools/data.js"), "utf8"), en = readFileSync(resolve(ROOT, "js/i18n-en.js"), "utf8");
  check("CP110 險種名稱：商品資料庫「利變壽險」、比較表與小助手「利變壽險／年金」、首頁戰場「利變壽險・年金」；搜尋打美元利變照樣找得到；法規資料的舊名照樣對到 usd；英文字典有新名",
    CC.LINES.usd === "利變壽險／年金" && CC.findLine("我們的美元利變") === "usd" && CC.findLine("利變壽險") === "usd" && /usd_interest: "利變壽險"/.test(api) && /name: "利變壽險・年金"/.test(dj) && /usd: "利變壽險／年金"/.test(sa) && /usd: "利變壽險／年金"/.test(va)
    && /"美元利變・年金": "usd", "利變壽險・年金": "usd"/.test(at) && ["利變壽險", "利變壽險／年金", "利變壽險・年金"].every((k) => en.includes(`"${k}":`)));
}
// ---------- CP123 富盈人生 B 型的解約費率也進比較表（2026-12-20） ----------
{
  const docs = { fields: JSON.parse(readFileSync(resolve(ROOT, "data/compare-fields.json"), "utf8")) }, T = CC.build(X.products, ["P635", "P640"], { meta: X.meta, docs });
  const cell = (k) => { for (const g of T.groups) for (const r of g.rows) if (r.key === k) return r.cells.P640; return null; }, sc = cell("surrender_schedule"), wd = cell("withdrawal");
  const ff = readFileSync(resolve(ROOT, "tools/fields_fees.mjs"), "utf8"), ef = readFileSync(resolve(ROOT, "tools/extract_fields.mjs"), "utf8");
  check("CP123 富盈人生解約費率分 A 型（4 年）、B 型（7%、5%、4%、3%、2%、1%，收 6 年）；部分提領同解約費率；抽取程式讀兩張表（typedSurrender），給編號＋--write 只寫回那幾張",
    sc && JSON.stringify(sc.plans) === JSON.stringify([{ name: "A 型", rates: [7, 5, 3, 1, 0, 0, 0, 0, 0, 0] }, { name: "B 型", rates: [7, 5, 4, 3, 2, 1, 0, 0, 0, 0] }]) && /A 型 第 1 年 7%，收 4 年／B 型 第 1 年 7%，收 6 年/.test(sc.display) && sc.cells[2].display === "A 型 3%／B 型 4%"
    && wd && wd.display === "同解約費率" && /function typedSurrender\(doc\)/.test(ff) && /const typed = typedSurrender\(doc\); if \(typed\) return typed;/.test(ff) && /const WRITE = process\.argv\.includes\("--write"\)/.test(ef), JSON.stringify([sc && sc.display, wd && wd.display]));
}
// ---------- CP124–CP127 DM／說明書門檻：免體檢上限、高保費折減、高保額折扣（F147） ----------
{
  const J = (f) => JSON.parse(readFileSync(resolve(ROOT, f), "utf8")), FD = J("data/compare-fields.json"), W = J("data/web-facts.json");
  const KGI = ["P596", "P598", "P600", "P602", "P608", "P610", "P612", "P614", "P617", "P619", "P621", "P625", "P627", "P776"], nm = (id) => FD[id] && FD[id].nonmed_limit;
  check("CP124 免體檢上限：凱基 14 張變額壽險讀說明書投保規則（0–60 歲 NT$500萬、61–70 歲 NT$200萬），頁碼是表格那一頁（P600 標題在 35 頁、表在 36 頁）；變額年金沒有這一格；說明書來的只有這 14 張",
    KGI.every((id) => { const x = nm(id); return x && x.doc === "prospectus" && x.display === "NT$500萬（60 歲以下）" && x.value === 5000000 && JSON.stringify(x.detail.slice(0, 2)) === JSON.stringify([["0–60 歲", "NT$500萬"], ["61–70 歲", "NT$200萬"]]); })
    && nm("P600").page === 36 && nm("P614").page === 16 && !nm("P622") && Object.values(FD).filter((v) => v && v.nonmed_limit && v.nonmed_limit.doc === "prospectus").length === 14);
  const ds = (id) => FD[id] && FD[id].discount, rows = (id) => JSON.stringify(ds(id).detail);
  check("CP125 投資型高保費折減：法巴保費費用率依每次繳費金額分級（P400 三級、P460 七級、各幣別門檻另列）、凱基「未達 1,000 萬」、台壽 P657 帳戶管理費三級；都讀自條款或說明書、不寫 value（非投資型的 value 是折扣 %）",
    ds("P400").display === "USD 6.7萬以上 0%" && ds("P400").doc === "clause" && ds("P400").page === 6 && rows("P400").startsWith(JSON.stringify([["未達 USD 3.4萬", "2.5%"], ["USD 3.4萬–USD 6.7萬", "1.5%"], ["USD 6.7萬以上", "0%"]]).slice(0, -1)) && /"EUR 門檻"/.test(rows("P400"))
    && JSON.stringify(ds("P460").detail[6]) === JSON.stringify(["USD 105萬以上", "1.5%"]) && ds("P462").display === "NT$3,000萬以上 1.5%"
    && ds("P621").display === "NT$1,000萬以上 0%" && ds("P657").display === "NT$1,200萬以上 每月 0.16%→0.14%，收 4 年" && /門檻計算/.test(rows("P657"))
    && ["P400", "P460", "P621", "P657"].every((id) => ds(id).value == null) && X.products.filter((p) => p.line === "inv" && ds(p.id) && ["clause", "prospectus"].includes(ds(p.id).doc)).length >= 25);
  const { webFields } = await import("./web_facts.mjs"), fake = { id: "PX", cur: "USD" }, WX = { sources: { s: { title: "t", url: "u" } }, facts: { PX: { discount: { src: "s", page: 2, override: true, display: "1–3%" } } }, examples: {} };
  const over = (have) => (webFields(fake, WX, { discount: have }, "savings").discount || {}).display;
  check("CP126 高保額折扣：觀測站第 7 節附加費用率表的「無」不是有沒有折扣，DM 印了級距就用 DM（P749 安達官網 DM p4、P714 凱基 2 種年期、P721 台壽有合併上限、P750 兩種年期）；DM 也沒印的維持「無」（P738）；其他觀測站值不蓋",
    ds("P749").doc === "web" && ds("P749").display === "0.5–0.8%" && ds("P749").page === 4 && /life\.chubb\.com/.test(ds("P749").url)
    && ds("P714").display === "0.6–1.6%" && /"躉繳 USD 10萬以上","1\.6%"/.test(rows("P714")) && /合併折扣上限/.test(rows("P721")) && /"10 年期 USD 2\.1萬以上","3%"/.test(rows("P750"))
    && ds("P738").display === "無" && ds("P738").doc === "registry"
    && over({ display: "無", doc: "registry", sec: 7 }) === "1–3%" && over({ display: "1–2%", doc: "registry", sec: 7 }) === undefined && over({ display: "無", doc: "registry", sec: 1 }) === undefined
    && W.facts.P715.min_amount.page === 4 && W.facts.P715.discount.page === 4);   // P715 兆豐換了新版 DM，投保規則從第 3 頁移到第 4 頁
  const T = (ids) => CC.build(ALLP, ids, { meta: X.meta, docs: { clauses: CL, prospectus: J("data/prospectus/prospectus.json"), fields: FD } }), labels = (t) => t.groups.flatMap((g) => g.rows.map((r) => r.label));
  const none = X.products.filter((p) => p.line === "inv" && !/年金/.test(p.name) && !(FD[p.id] || {}).nonmed_limit && !(FD[p.id] || {}).discount).slice(0, 2).map((p) => p.id);
  const cc = readFileSync(resolve(ROOT, "js/compare-core.js"), "utf8"), op = readFileSync(resolve(ROOT, "api/_agent/operate.js"), "utf8"), en = readFileSync(resolve(ROOT, "js/i18n-en.js"), "utf8");
  check("CP127 比較表：投資型壽險有「免體檢上限」「高保費折減」列（有一張有值就出現）、兩張都沒有就不出現（hideMissing）；分紅都沒有就不出現；房貸照舊出現；小助手問免體檢、高保費折扣對到這兩列；英文字典有列名與說明",
    labels(T(["P596", "P400"])).includes("免體檢上限") && labels(T(["P596", "P400"])).includes("高保費折減") && none.length === 2 && !labels(T(none)).includes("免體檢上限") && !labels(T(none)).includes("高保費折減")
    && !labels(T(["P700", "P701"])).includes("免體檢上限") && labels(T(["P677", "P747"])).includes("免體檢上限") && /hideMissing && list\.every/.test(cc)
    && /key: "nonmed_limit", re: \/免體檢/.test(op) && /key: "discount", re: \/高保\[額費\]/.test(op)
    && ["高保費折減", "免體檢上限", "不用體檢就能投保的最高保額，依投保年齡分段；數字取自商品說明書或 DM 的投保規則。", "超過額度", "體檢保額＝危險保額，累計所有投資型商品"].every((k) => en.includes(`"${k}":`)));
}
// ---------- CP128–CP129 銀行架上商品：中信、玉山、台新、星展、滙豐、渣打官網的保險商品清單（F148） ----------
{
  await import("../js/bank-shelf.js");
  const BS = globalThis.BankShelf, SRC = globalThis.BANK_SHELF, by = Object.fromEntries(X.products.map((p) => [p.id, p])), sb = Object.fromEntries(X.shelf.banks.map((b) => [b.id, b]));
  const IDS = ["b_ctbc", "b_esun", "b_taishin", "b_dbs", "b_hsbc", "b_sc"], live = (b) => b.items.filter((i) => !i.removed), pids = new Set(X.products.map((p) => p.id));
  check("CP128 bank-shelf.js：六家銀行各有範圍（台新只列精選、星展只列一部分，附官網原文說明）、清單日期、官網來源網址；張數＝沒下架的列數＝各公司加總；每列有清單頁網址、不收條款附件或標的一覽表",
    SRC.banks.map((b) => b.id).join() === IDS.join() && SRC.banks.every((b) => b.as_of && b.sources.length && b.sources.every((x) => /^https:\/\//.test(x.url)) && b.count === live(b).length && Object.values(b.by_company).reduce((a, n) => a + n, 0) === b.count && b.items.every((i) => /^https:\/\//.test(i.page) && i.product && i.insurer && i.first_seen))
    && SRC.banks.filter((b) => b.scope !== "full").map((b) => b.id + ":" + b.scope).join() === "b_taishin:featured,b_dbs:partial" && /精選商品/.test(sb.b_taishin.note) && /沒有商品名稱/.test(sb.b_dbs.note)
    && SRC.banks.flatMap((b) => b.items).every((i) => !/批註條款|附加條款$|標的一覽表$|\d+\/\d+上架/.test(i.product)) && sb.b_sc.items.every((i) => i.co === "pru"));
  const linked = X.shelf.banks.flatMap((b) => b.items.filter((i) => i.pid).map((i) => [b, i]));
  const Y = JSON.parse(JSON.stringify(RAW)); globalThis.DATA_FIXES.apply(Y); const again = globalThis.DATA_FIXES.apply(Y);
  check("CP128 data-fixes 併進 REAL_DATA.shelf（原本三家在前、六家接在後），meta 張數重算；只對同公司、一對一的商品；商品上架銀行照順序接在後面、優點文字跟著改；再套一次不會重複",
    X.shelf.banks.map((b) => b.id).join() === ["b_hncb", "b_mega", "b_sinopac", ...IDS].join() && X.meta.counts.shelf === X.shelf.banks.reduce((n, b) => n + b.count, 0)
    && linked.every(([b, i]) => pids.has(i.pid) && by[i.pid].co === i.co && by[i.pid].banks.includes(b.name)) && linked.length >= 170
    && by.P677.banks.join() === "華南銀行,兆豐銀行,中國信託銀行,玉山銀行,台新銀行" && by.P677.pros[0] === "5 家銀行上架（華南銀行、兆豐銀行、中國信託銀行、玉山銀行、台新銀行）" && by.P416.banks.join() === "玉山銀行"
    && again.length === 0 && Y.products.filter((p) => (p.banks || []).length).length === X.products.filter((p) => (p.banks || []).length).length);
  const tb = CC.build(X.products, ["P400", "P416"], { meta: X.meta, docs: { clauses: CL } }), bc = tb.groups.flatMap((g) => g.rows).find((r) => r.key === "banks").cells, src = X.sources.find((x) => x.id === "bank_shelf_more");
  check("CP128 比較表「上架銀行」：有清單頁的出處是那家銀行的官網保險商品頁（網址、日期）；資料來源表有一筆「銀行官網保險商品列表」，張數＝六家加總",
    bc.P400.value.includes("中國信託銀行") && bc.P400.source.label === "中國信託銀行官網保險商品頁" && /ctbcbank\.com.*ins_inv/.test(bc.P400.source.url) && bc.P400.source.as_of === sb.b_ctbc.as_of
    && bc.P416.source.label === "玉山銀行官網保險商品頁" && /esunbank\.com/.test(bc.P416.source.url)
    && src && src.type === "銀行官網" && src.items === IDS.reduce((n, k) => n + sb[k].count, 0) && /fetch_bank_shelf\.py/.test(src.freq));
  const mv = BS.marketView(X.shelf, "cardif"), bv = BS.bankView(X.shelf, "玉山"), sr = BS.search(X.shelf, { pid: "P677" }), cv = BS.companyView(X.shelf, "allianz");
  check("CP129 BankShelf：marketView 依張數排、險種＋其他＝張數、法巴上架家數與張數、標出只列一部分的銀行；bankView 用簡稱也找得到；search 用商品編號找到 5 家；companyView 各銀行加總＝總數",
    mv.banks.every((b, i) => !i || mv.banks[i - 1].count >= b.count) && mv.banks.every((b) => Object.values(b.lines).reduce((a, n) => a + n, 0) + b.other === b.count) && mv.total === X.meta.counts.shelf
    && mv.self_banks === mv.banks.filter((b) => b.self).length && mv.self_items === mv.banks.reduce((n, b) => n + b.self, 0) && mv.partial.join() === "台新銀行,星展銀行"
    && bv.name === "玉山銀行" && bv.items.length === sb.b_esun.count && new Set(sr.map((x) => x.bank)).size === 5 && cv.banks.reduce((n, b) => n + b.n, 0) === cv.total && !BS.findBank(X.shelf, "國泰世華"));
  const R = (f) => readFileSync(resolve(ROOT, f), "utf8"), html = R("index.html"), vm = R("views-market.js"), vc = JSON.parse(R("vercel.json")), sa = R("api/_agent/data.js"), en = R("js/i18n-en.js"), ed = R("js/i18n-data-en.js"), py = R("scripts/fetch_bank_shelf.py");
  const inc = (f) => vc.functions[f].includeFiles;
  check("CP129 網頁與部署：bank-shelf.js 在 data-fixes 之前載入、BankShelf 在它之後；市場數據有「銀行架上商品」卡（點銀行展開清單、能開商品頁、兩張工作表）；agent import 同一份；vercel 三支函式都帶這個檔；英文字典有卡片與銀行、公司名稱",
    html.indexOf("data/market/bank-shelf.js") > html.indexOf("data/prospectus/first-approved.js") && html.indexOf("data/market/bank-shelf.js") < html.indexOf("js/data-fixes.js") && html.indexOf("js/bank-shelf.js") > html.indexOf("js/data-fixes.js")
    && /id: "shelf"/.test(vm) && /data-sbank/.test(vm) && /data-spid/.test(vm) && /R\.openProduct/.test(vm) && /BS\.marketView/.test(vm) && sa.indexOf("data/market/bank-shelf.js") > -1 && sa.indexOf("data/market/bank-shelf.js") < sa.indexOf("js/data-fixes.js")
    && ["api/ai.js", "api/rag.js"].every((f) => inc(f).includes("data/market/bank-shelf.js")) && inc("api/agent.js").includes("data/market/*.js*")
    && ["銀行架上商品", "官網列出的清單", "官網只列精選商品", "官網只列一部分", "各銀行架上商品", "架上商品清單"].every((k) => en.includes(`"${k}":`))
    && ["中國信託銀行", "玉山銀行", "台新銀行", "星展銀行", "滙豐銀行", "渣打銀行", "各銀行官網的保險商品頁"].every((k) => ed.includes(`"${k}":`)));
  check("CP129 抓取程式：遇到轉址（銀行擋程式）就停、不繞過，中信改讀瀏覽器存下來的清單；同一個網站間隔 1 秒以上；下架的保留並記日期",
    /class Blocked/.test(py) && /ctbc-inslist\.json/.test(py) && /removed/.test(py) && /first_seen/.test(py) && /wait = 1\.\d - \(time\.time\(\)/.test(py));
}
// ---------- CP113 每一格都跳得到原文（F178）：PDF 的字畫得出來、檔案開得到、螢光筆畫在對的地方 ----------
{
  await import("../js/pen.js");
  const R = (f) => readFileSync(resolve(ROOT, f), "utf8"), J = (f) => JSON.parse(R(f)), cjs = R("js/compare.js"), core = R("core.js"), has = (f) => existsSync(resolve(ROOT, f));
  check("CP113 pdf.js 與中文字型對照表（cMap）、標準字型放在網站裡，開 PDF 時有帶上：沒有內嵌字型對照的 DM 才不會只剩色塊沒有字",
    /pdf: "vendor\/pdfjs\/pdf\.min\.js"/.test(core) && ["pdf.min.js", "pdf.worker.min.js", "LICENSE", "cmaps/UniCNS-UTF16-H.bcmap", "cmaps/ETen-B5-H.bcmap", "cmaps/UniCNS-UCS2-H.bcmap"].every((f) => has("vendor/pdfjs/" + f))
    && readdirSync(resolve(ROOT, "vendor/pdfjs/standard_fonts")).length > 10 && /cMapUrl/.test(cjs) && /cMapPacked: true/.test(cjs) && /standardFontDataUrl/.test(cjs) && (cjs.match(/getDocument\(/g) || []).length === 1);
  const M = J("data/hl-manual.json"), W = J("data/web-pdf.json"), ids = new Set(X.products.map((p) => p.id)), okR = (r) => r.length === 4 && r.every((v) => v >= 0 && v <= 1) && r[0] < r[2] && r[1] < r[3], okH = (l) => l.length && l.every((h) => h.page >= 1 && h.rects.length && h.rects.every(okR));
  const badH = []; for (const [id, o] of Object.entries(M.quotes)) for (const [k, x] of Object.entries(o)) if (!ids.has(id) || !(!x.hl || okH(x.hl)) || !(!x.sub || Object.values(x.sub).every(okH)) || !(x.hl || x.sub)) badH.push(id + k);
  for (const [id, o] of Object.entries(M.web)) for (const [k, l] of Object.entries(o)) if (!ids.has(id) || !okH(l)) badH.push(id + k);
  for (const [id, o] of Object.entries(M.cells)) for (const [k, x] of Object.entries(o)) if (!ids.has(id) || !W.docs[x.web] || !okH(x.hl)) badH.push(id + k);
  check("CP113 data/hl-manual.json：商品都在、頁碼與方框都合理、DM 都在 web-pdf.json", !badH.length && Object.keys(M.web).length > 100, badH.slice(0, 5).join());
  const F = J("data/compare-fields.json"), FL = J("data/fund-links.json"), docs = { clauses: CL, prospectus: J("data/prospectus/prospectus.json"), fields: F, funds: FL, registry: J("data/prospectus/insinfo-links.json"), registryPdf: J("data/clauses/insinfo.json") }, none = [];
  for (const p of X.products) { const T = CC.build(X.products, [p.id], { meta: X.meta, docs, min: 1 }), d = T.products[0].docs || {}; if (!d.registry && !d.clause) for (const r of T.groups.flatMap((g) => g.rows)) { const c = r.cells[p.id]; if (!c.na && c.link !== "funds" && !(c.source && c.source.url)) none.push(p.id + r.key); } }
  check("CP113 每一格都有原文可以開：自己有網址，不然那張商品有條款", !none.length, none.slice(0, 5).join());
  const it = (s, x, y, h = 10, w = [...s].length * h) => ({ s, x0: x, y0: y, x1: x + w, y1: y + h }), body = Array.from({ length: 12 }, (_, i) => it(i === 5 ? "被保險人保險年齡達一百一十歲仍生存時，本公司給付" : "本公司依本契約約定給付保險金後，本契約效力終止。", 20, 100 + i * 16)), wm = it("樣本", 10, 90, 200);
  const q = [[20 + 90, 180, 20 + 140, 190].map((v, i) => v / (i % 2 ? 800 : 600))], s1 = PEN.spread([...body, wm], q, 600, 800);
  check("CP113 「樣本」浮水印不算一行字：螢光筆只畫那一句，不會塗滿整塊", s1.length === 1 && (s1[0][3] - s1[0][1]) * 800 < 14, JSON.stringify(s1));
  const nums = Array.from({ length: 6 }, (_, i) => [it(`${50 + i}`, 20, 100 + i * 12, 8, 14), it(`${810 - i}`, 36, 100 + i * 12, 8, 20), it(`1,${556 + i},438`, 58, 100 + i * 12, 8, 50)]).flat(), nr = [[58, 100, 108, 108].map((v, i) => v / (i % 2 ? 800 : 600))], s2 = PEN.spread(nums, nr, 600, 800);
  check("CP113 數字表只畫那一格，不接上下幾列", s2.length === 1 && s2[0].every((v, i) => Math.abs(v - nr[0][i]) < 1e-3), JSON.stringify(s2));
  const names = ["P427", "P428", "P429", "P430"].flatMap((id) => FL[id].funds.map((f) => FL._funds[f[0]].name));
  check("CP113 標的名稱沒有混進表格左欄的「動態／靜態」分類字", names.length > 2500 && names.every((n) => !/靜態|^動態|動態$/.test(n)) && names.filter((n) => /動態/.test(n)).length < 40);
  check("CP113 預先讀條款時，放在網站裡的不去要 /api/pdf（不會被記成打不開而改開官網）", /const pdfHead = [\s\S]{0,120}if \(\(await sitePdf\(\)\)\[`\$\{pid\}\|\$\{doc\}`\]\) throw/.test(cjs));
  const pjs = R("js/position.js"), sp = J("data/site-pdf.json");
  check("CP113 商品開發的「原文」開比較表同一格的那一份、那一頁；台灣人壽擋伺服器的說明書都放在網站裡", /R\.openCellSource\(QKEY\[f\.key\], s\.id\)/.test(pjs) && /R\.openCellSource = /.test(cjs)
    && ["P652", "P655", "P656", "P657", "P658", "P659", "P660", "P661", "P662", "P663", "P664", "P665", "P666", "P672", "P673", "P674", "P675"].every((id) => sp[`${id}|prospectus`]) && sp["b41377b5cfdf|web"]);
}
// ---------- CP114 加分小細節（F181）：朗讀、頭像選單、導覽、資料來源；新聞摘要對得上標題 ----------
{
  const R = (f) => readFileSync(resolve(ROOT, f), "utf8"), html = R("index.html"), auth = R("auth.js"), sys = R("views-system.js"), asst = R("js/assistant.js"), ra = R("js/read-aloud.js");
  const at = (f) => html.indexOf(`<script src="${f}"></script>`);
  check("CP114 朗讀在 core.js 之後、各頁程式之前載入；不支援語音合成的瀏覽器不放按鈕", at("js/read-aloud.js") > at("core.js") && at("js/read-aloud.js") < at("views-intel.js") && /R\.sayBtn = \(cls = ""\) => \(ok \?/.test(ra));
  check("CP114 小助手用講的問才自動念回答，打字的不念", /ask\(q, true\)/.test(asst) && /readOut\(byVoice && res\.reply \? at : false\)/.test(asst) && (asst.match(/ask\(q, true\)/g) || []).length === 1);
  check("CP114 頭像選單：文字大小（跟比較表同一個設定）、使用教學；沒有切換帳號（只有一個示範帳號，F184）", /data-um-fs/.test(auth) && /R\.setFontSize\(b\.dataset\.umFs\)/.test(auth) && /id="umTour"/.test(auth) && !/id="umSwitch"/.test(auth));
  check("CP114 導覽 7 步、第一次登入只提示一次（radar-tour-v1）", (sys.slice(sys.indexOf("const STEPS = ["), sys.indexOf("R.tourHint = ")).match(/\{ t: "/g) || []).length === 7 && /TOUR_KEY = "radar-tour-v1"/.test(sys) && /setTimeout\(R\.tourHint/.test(auth));
  check("CP114 AI 可信度頁：資料從哪裡來、送 AI 前先遮罩", /資料從哪裡來/.test(sys) && /送 AI 前先遮罩/.test(sys));
  const w = {}; new Function("window", R("js/mock-summaries.js"))(w);
  const bg = (x) => { const c = [...String(x)].filter((ch) => /[\u4e00-\u9fff0-9A-Za-z]/.test(ch)).join(""), o = new Set(); for (let i = 0; i < c.length - 1; i++) o.add(c.slice(i, i + 2)); return o; };
  const fit = (a, b) => { const A = bg(a), B = bg(b); let n = 0; A.forEach((x) => { if (B.has(x)) n++; }); return n / Math.max(1, Math.min(A.size, B.size)); };
  const byId = Object.fromEntries(RAW.news.map((n) => [n.id, n])), off = Object.entries(w.MOCK_SUMMARY.news).filter(([id, sum]) => byId[id] && fit(sum, byId[id].t + (byId[id].gist || "")) < 0.3).map(([id]) => id);
  check("CP114 新聞的重點摘要跟那則新聞的標題、主旨對得上（不會顯示別則的摘要）", !off.length && Object.keys(w.MOCK_SUMMARY.news).filter((id) => byId[id]).length >= 20, off.join());
}
// ---------- CP115 評審回饋（F183）：商品代碼列停用、上架銀行不寫「條款未載明」、保本率、保障槓桿用累積保費、畫線不畫錯列、新聞不用「核准」 ----------
{
  const J = (f) => JSON.parse(readFileSync(resolve(ROOT, f), "utf8")), FD = J("data/compare-fields.json"), docs = { clauses: CL, prospectus: J("data/prospectus/prospectus.json"), fields: FD };
  const T = CC.build(X.products, ["P401", "P477", "P770"], { meta: X.meta, docs }), keys = T.groups.flatMap((g) => g.rows.map((r) => r.key)), bk = row(T, "banks").cells, ky = row(T, "loss_y1").cells;
  check("CP115 比較表不再有「商品代碼」列；匯出的商品清單照舊有險種代號", !keys.includes("code") && T.products.find((p) => p.id === "P770").code === "264131MA4BF5W23B11Z100000");
  check("CP115 銀行官網清單沒有這張：寫「銀行官網未列出」，不是條款未載明、也不開條款", bk.P477.display === "銀行官網未列出" && !bk.P477.missing && bk.P477.noBank && bk.P401.display === "中國信託銀行"
    && /if \(key === "banks" && c\.noBank\)/.test(readFileSync(resolve(ROOT, "js/compare.js"), "utf8")) && row(T, "banks").info);
  const many = X.products.filter((p) => (p.banks || []).length >= 3)[0], bm = many && row(CC.build(X.products, [many.id, many.id === "P477" ? "P401" : "P477"], { meta: X.meta, docs }), "banks").cells[many.id];
  check("CP115 上架很多家的每一家都列出來", !many || bm.display.split("、").length === many.banks.length, many && `${many.id} ${bm.display}`);
  const T2 = CC.build(X.products, ["P713", "P401"], { meta: X.meta, docs }), k2 = row(T2, "loss_y1").cells;
  check("CP115 第 1 年保本率＝1 − 損耗，從公式的原始數字算（不從進位過的損耗反推）", row(T, "loss_y1").label === "第 1 年保本率" && ky.P401.display === "90.1%" && /^第 1 年解約金 45,032 ÷ 已繳保費 50,000 ＝ 90\.1%$/.test(ky.P401.formula)
    && ky.P770.display === "2 年 55%／6 年 43%" && k2.P713.display === "31%" && Math.abs(k2.P713.value - 30.525) < 1e-9, `${ky.P401.display} ${ky.P770.display} ${k2.P713.display}`);
  const W = J("data/web-facts.json"), yearly = Object.entries(W.examples).filter(([id, e]) => e.example && e.example.pay !== "躉繳" && FD[id] && FD[id].leverage);
  check("CP115 保障槓桿：年繳的分母是累積保費（年繳保費 × 繳費年期），全球神力美添旺 3.2 倍", FD.P770.leverage.display === "3.2 倍" && /累積保費（年繳保費 36,470 × 6 年 ＝ 218,820）/.test(FD.P770.leverage.formula)
    && yearly.length > 40 && yearly.every(([id]) => /累積保費/.test(FD[id].leverage.formula)));
  const inv = Object.entries(FD).filter(([id, f]) => id[0] === "P" && f.leverage && f.leverage.doc === "prospectus");
  check("CP115 保障槓桿：投資型看繳費期滿那一年的累計已繳保費（一直繳的看第 10 年），不用第 1 年保費", inv.length > 100 && inv.every(([, f]) => !/第 1 年保費/.test(f.leverage.formula)) && FD.P527.leverage.display === "1.7 倍" && FD.P465.leverage.display === "1.4 倍");
  const { findMarks } = await import("./marks.mjs"), tb = "年度 年齡 帳戶價值 解約金 身故\n1 50 51,609 47,738 70,000\n5 54 64,904 64,904 70,000";
  const hit = (t) => findMarks("leverage", { formula: "範例第 1 年身故給付 70,000 ÷ 已繳保費 50,000 ＝ 1.4 倍（0% 情境）" }, t).main.map(([a, b]) => t.normalize("NFKC").replace(/\s/g, "").slice(a, b));
  check("CP115 公式的金額原文沒印時不畫別的數字（50,000 不會畫成第 5 年的「5」）", hit(tb).join() === "70,000"
    && findMarks("leverage", { formula: "基本保額 700,000 ÷ 累積保費（年繳保費 36,470 × 6 年 ＝ 218,820）＝ 3.2 倍" }, "（單位：新臺幣萬元）\n6 45 20.9 70").main.length === 1, hit(tb).join());
  const tb10 = "1 50 120,000 2,000,000 2,000,000\n10 59 1,200,000 1,566,979 2,000,000 1,147,252 2,000,000";
  const h10 = findMarks("leverage", { formula: "範例每年持續繳費，看第 10 年：身故給付 2,000,000 ÷ 累計已繳保費 1,200,000 ＝ 1.7 倍（0% 情境）", row: { y: 10, nth: 1 } }, tb10).main;
  check("CP115 畫線畫公式寫的那一年、0% 情境那一格", h10.length === 2 && h10.every(([a]) => a > tb10.replace(/\s/g, "").indexOf("1059")) && h10.some(([a]) => a > tb10.replace(/\s/g, "").lastIndexOf("1,147,252")), JSON.stringify(h10));
  const ms = readFileSync(resolve(ROOT, "js/mock-summaries.js"), "utf8");
  check("CP115 新聞與摘要不寫「新核准」（改「推出」）", X.news.every((n) => !/新核准/.test(n.t) && !(n.sum || []).some((x) => /核准文號/.test(x))) && !/新核准/.test(ms) && X.news.some((n) => /^凱基人壽推出 1 張投資型商品/.test(n.t)));
}
console.log(`\n${pass} 通過，${bad} 失敗`);
process.exit(bad ? 1 : 0);
