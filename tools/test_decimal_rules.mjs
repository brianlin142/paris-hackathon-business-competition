/* tools/test_decimal_rules.mjs — 台灣壽險業 17 家公司 × 指標別小數位規則測試（不需要網路）：node tools/test_decimal_rules.mjs */
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import "../js/decimal-rules.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DR = globalThis.DecimalRules;

let pass = 0, bad = 0;
const check = (name, cond, extra = "") => {
  if (cond) { pass++; console.log("✓", name); }
  else { bad++; console.log("✗", name, extra); }
};

const ALL_17 = [
  "cardif", "cathay", "fubon", "kgi", "taiwanlife", "nanshan", "aia", "chubb",
  "farglory", "firstlife", "skl", "tcblife", "transglobe", "pru", "allianz", "yuanta", "taishin",
];
const ALL_METRICS = [
  "declared_rate", "predetermined_rate", "front_fee", "surrender_rate", "back_fee",
  "commission_rate", "fund_rate", "kpi_rate", "amount", "years",
];

// ---------- 1. 模組結構與 17 家設定檔完整性 ----------
check("DR01 全域物件與模式常數存在", !!DR && DR.MODES.COMPANY === "company" && DR.MODES.UNIFIED === "unified");
check("DR02 全部 10 種指標預設存在（含 TWD 與 FX）", ALL_METRICS.every((m) => DR.METRIC_DEFAULTS[m] && DR.METRIC_DEFAULTS[m].TWD && DR.METRIC_DEFAULTS[m].FX));
check("DR03 全部 17 家壽險公司都有完整設定檔", ALL_17.every((id) => {
  const p = DR.COMPANY_PROFILES[id];
  return p && p.id === id && p.nameZh && p.nameEn && p.overrides && p.summaryZh && p.summaryEn && p.sourceZh && p.sourceEn && p.extraNotesZh && p.extraNotesEn;
}));
check("DR04 listCompanyProfiles() 無參數回傳全部 17 家、指定陣列去重且依順序", DR.listCompanyProfiles().length === 17 && DR.listCompanyProfiles(["cathay", "cardif", "cathay", "nope"]).map((p) => p.id).join() === "cathay,cardif");

// ---------- 2. 十進位安全取位（roundNum） ----------
check("DR05 1.005 四捨五入到 2 位＝1.01（無 IEEE-754 誤差）", DR.roundNum(1.005, 2, "half_up") === 1.01);
check("DR06 35.855 / 1.255 / 0.145 四捨五入到 2 位正確", DR.roundNum(35.855, 2) === 35.86 && DR.roundNum(1.255, 2) === 1.26 && DR.roundNum(0.145, 2) === 0.15);
check("DR07 負數四捨五入跟 Excel ROUND 一致（-2.345 → -2.35）", DR.roundNum(-2.345, 2, "half_up") === -2.35);
check("DR08 -0 轉正 0（-0.0001 取 2 位是 +0）", Object.is(DR.roundNum(-0.0001, 2, "half_up"), 0));
check("DR09 floor（無條件捨去）與 ceil（無條件進位）正確", DR.roundNum(1.239, 2, "floor") === 1.23 && DR.roundNum(1.234569, 5, "無條件捨去") === 1.23456 && DR.roundNum(1.231, 2, "ceil") === 1.24 && DR.roundNum(1.23, 2, "ceil") === 1.23);
check("DR10 極小數不變 NaN，無效值回 NaN 與「—」", DR.roundNum(1e-7, 2) === 0 && DR.roundNum(1.23456e-5, 6) === 0.000012 && Number.isNaN(DR.roundNum(null, 2)) && DR.formatMetric(null, "declared_rate") === "—" && DR.formatMetric(NaN, "front_fee") === "—");

// ---------- 3. 台灣業界標準預設（unified 模式與預設公司） ----------
check("DR11 宣告利率／預定利率：固定 2 位補零（台幣與外幣相同）",
  DR.formatMetric(4.3, "declared_rate", { currency: "USD", mode: "unified" }) === "4.30%"
  && DR.formatMetric(2.75, "declared_rate", { currency: "TWD", mode: "unified" }) === "2.75%"
  && DR.formatMetric(3, "predetermined_rate", { currency: "USD", mode: "unified" }) === "3.00%");
check("DR12 前收費用率／解約費率／佣金率：最多 2 位去尾零（不因外幣補 4 位）",
  DR.formatMetric(2.5, "front_fee", { currency: "USD", mode: "unified" }) === "2.5%"
  && DR.formatMetric(1.65, "front_fee", { currency: "USD", mode: "unified" }) === "1.65%"
  && DR.formatMetric(3, "front_fee", { currency: "TWD", mode: "unified" }) === "3%"
  && DR.formatMetric(0, "front_fee", { currency: "USD", mode: "unified" }) === "0%"
  && DR.formatMetric(7.5, "surrender_rate", { currency: "USD", mode: "unified" }) === "7.5%"
  && DR.formatMetric(7, "surrender_rate", { currency: "USD", mode: "unified" }) === "7%"
  && DR.formatMetric(0.5, "commission_rate", { currency: "USD", mode: "unified" }) === "0.5%"
  && DR.formatMetric(5, "commission_rate", { currency: "USD", mode: "unified" }) === "5%");
check("DR13 後收費用率：預設最多 4 位去尾零（保留月費 0.1458%、0.0125%）",
  DR.formatMetric(0.1458, "back_fee", { mode: "unified" }) === "0.1458%"
  && DR.formatMetric(0.0125, "back_fee", { mode: "unified" }) === "0.0125%"
  && DR.formatMetric(1.2, "back_fee", { mode: "unified" }) === "1.2%"
  && DR.formatMetric(0, "back_fee", { mode: "unified" }) === "0%");
check("DR14 投資標的費率／報酬與公司 KPI：SITCA 固定 2 位補零（全幣別）",
  DR.formatMetric(1.75, "fund_rate", { currency: "USD" }) === "1.75%"
  && DR.formatMetric(0.5, "fund_rate", { currency: "USD" }) === "0.50%"
  && DR.formatMetric(0, "fund_rate", { currency: "TWD" }) === "0.00%"
  && DR.formatMetric(-2.37, "fund_rate", { currency: "USD" }) === "-2.37%"
  && DR.formatMetric(96, "kpi_rate") === "96.00%");
check("DR15 金額：台幣整數元、外幣 2 位（含千分位）；年度整數",
  DR.formatMetric(100000, "amount", { currency: "TWD", mode: "unified" }) === "100,000"
  && DR.formatMetric(20738, "amount", { currency: "USD", mode: "unified" }) === "20,738.00"
  && DR.formatMetric(-12345.678, "amount", { currency: "USD", mode: "unified" }) === "-12,345.68"
  && DR.formatMetric(5, "years", { unit: "年" }) === "5 年"
  && DR.formatMetric(5, "years", { unit: "年", locale: "en-US" }) === "5 yr");

// ---------- 4. 各公司實證覆寫規則（company vs unified） ----------
check("DR16 法巴（cardif）解約費率：非零至少 1 位（7.0%、7.5%、0.98%），0 為 0%；unified 模式回 7%",
  DR.formatMetric(7, "surrender_rate", { company: "cardif", currency: "TWD" }) === "7.0%"
  && DR.formatMetric(7.5, "surrender_rate", { company: "cardif", currency: "USD" }) === "7.5%"
  && DR.formatMetric(0.98, "surrender_rate", { company: "cardif", currency: "USD" }) === "0.98%"
  && DR.formatMetric(0, "surrender_rate", { company: "cardif", currency: "USD" }) === "0%"
  && DR.formatMetric(7, "surrender_rate", { company: "cardif", currency: "USD", mode: "unified" }) === "7%");
check("DR17 法巴（cardif）後收月管理費非零 4 位補零（0.1650%、0.1458%），0 為 0%；外幣金額取整數",
  DR.formatMetric(0.165, "back_fee", { company: "cardif" }) === "0.1650%"
  && DR.formatMetric(0.1458, "back_fee", { company: "cardif" }) === "0.1458%"
  && DR.formatMetric(0, "back_fee", { company: "cardif" }) === "0%"
  && DR.formatMetric(30040.4, "amount", { company: "cardif", currency: "USD" }) === "30,040"
  && DR.formatMetric(30040.4, "amount", { company: "cardif", currency: "USD", mode: "unified" }) === "30,040.40");
check("DR18 第一金（firstlife）宣告利率：台幣與外幣皆固定 4 位（2.1650%、4.3500%）；unified 回 2 位",
  DR.formatMetric(2.165, "declared_rate", { company: "firstlife", currency: "TWD" }) === "2.1650%"
  && DR.formatMetric(4.35, "declared_rate", { company: "firstlife", currency: "USD" }) === "4.3500%"
  && DR.formatMetric(2.165, "declared_rate", { company: "firstlife", currency: "TWD", mode: "unified" }) === "2.17%"
  && DR.formatMetric(4.35, "declared_rate", { company: "firstlife", currency: "USD", mode: "unified" }) === "4.35%");
check("DR19 國泰（cathay）與全球（transglobe）後收管理費固定 1 位（1.2%、1.0%、0.1%）",
  DR.formatMetric(1, "back_fee", { company: "cathay" }) === "1.0%"
  && DR.formatMetric(1.2, "back_fee", { company: "cathay" }) === "1.2%"
  && DR.formatMetric(1, "back_fee", { company: "transglobe" }) === "1.0%"
  && DR.formatMetric(0.1, "back_fee", { company: "transglobe" }) === "0.1%"
  && /無條件捨去/.test(DR.COMPANY_PROFILES.cathay.extraNotesZh));
check("DR20 安達（chubb）後收最多 4 位去尾零（0.0125%、0.1%）且標記為公司規則",
  DR.formatMetric(0.0125, "back_fee", { company: "chubb" }) === "0.0125%"
  && DR.formatMetric(0.1, "back_fee", { company: "chubb" }) === "0.1%"
  && DR.resolveRule("back_fee", { company: "chubb" }).isCompanyOverride === true);
check("DR21 新光（skl）外幣金額固定 2 位補零；合庫（tcblife）與遠雄（farglory）外幣 DM 金額取整數",
  DR.formatMetric(20738, "amount", { company: "skl", currency: "USD" }) === "20,738.00"
  && DR.resolveRule("amount", { company: "skl", currency: "USD" }).isCompanyOverride === true
  && DR.formatMetric(640466.4, "amount", { company: "tcblife", currency: "USD" }) === "640,466"
  && DR.formatMetric(640466.4, "amount", { company: "farglory", currency: "USD" }) === "640,466");
check("DR22 保誠（pru）利變宣告利率固定 2 位，extraNotes 記錄分紅 4 位與外幣給付說明",
  DR.formatMetric(3, "declared_rate", { company: "pru", currency: "USD" }) === "3.00%"
  && /1\.7500%/.test(DR.COMPANY_PROFILES.pru.extraNotesZh));
check("DR23 業界預設組 8 家公司（fubon/kgi/taiwanlife/nanshan/aia/allianz/yuanta/taishin）宣告利率 2 位、費用去尾零",
  ["fubon", "kgi", "taiwanlife", "nanshan", "aia", "allianz", "yuanta", "taishin"].every((co) =>
    DR.formatMetric(4.3, "declared_rate", { company: co, currency: "USD" }) === "4.30%"
    && DR.formatMetric(7, "surrender_rate", { company: co, currency: "USD" }) === "7%"
    && DR.formatMetric(1.65, "front_fee", { company: co, currency: "USD" }) === "1.65%"
    && DR.resolveRule("declared_rate", { company: co, currency: "USD" }).isCompanyOverride === false));

// ---------- 5. 中英文規則文字與範圍說明 ----------
const rCardifSur = DR.resolveRule("surrender_rate", { company: "cardif", currency: "USD" });
const rFirstDecl = DR.resolveRule("declared_rate", { company: "firstlife", currency: "USD" });
const rUnifiedAmt = DR.resolveRule("amount", { company: "cardif", currency: "USD", mode: "unified" });
check("DR24 resolveRule 附完整中英文 scope / text / source",
  rCardifSur.isCompanyOverride === true
  && rCardifSur.scopeZh === "法巴人壽・解約費率"
  && rCardifSur.scopeEn === "BNP Paribas Cardif · Surrender charge"
  && /非零至少 1 位/.test(rCardifSur.textZh)
  && /min 1 for non-zero/.test(rCardifSur.textEn)
  && /UL0046/.test(rCardifSur.sourceZh)
  && rFirstDecl.scopeZh === "第一金人壽・宣告利率"
  && /第 4 位（補零）/.test(rFirstDecl.textZh)
  && rUnifiedAmt.isCompanyOverride === false
  && rUnifiedAmt.scopeZh === "金額（外幣）"
  && rUnifiedAmt.scopeEn === "Amount (FX)");

// ---------- 6. 瀏覽器 classic <script> 相容性驗證（無 import/export 語法） ----------
const ctx = { window: {}, console, Math, Number, String, Object, Array, Set, Map, JSON, isNaN, isFinite, parseFloat };
vm.createContext(ctx);
vm.runInContext(readFileSync(resolve(ROOT, "js/decimal-rules.js"), "utf8"), ctx);
vm.runInContext(readFileSync(resolve(ROOT, "js/compare-core.js"), "utf8"), ctx);
check("DR25 classic <script> 在瀏覽器 vm 環境可正常載入 window.DecimalRules 與 window.CompareCore",
  !!ctx.window.DecimalRules && !!ctx.window.CompareCore
  && ctx.window.DecimalRules.formatMetric(7, "surrender_rate", { company: "cardif" }) === "7.0%"
  && ctx.window.CompareCore.round(1.005, { method: "四捨五入", digits: 2 }) === 1.01);

console.log(`\n${pass} 通過，${bad} 失敗`);
process.exit(bad ? 1 : 0);
