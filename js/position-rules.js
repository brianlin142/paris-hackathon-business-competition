/* js/position-rules.js — 規格定位的法規檢核（F90）。規則是研究報告「規格定位後端重做研究」Q4 規則表的 52 條，編號 R1–R52 跟表上的列號一樣（2026-12-15 加 R53：F106 第 1 年可投資金額；R54：見商品開發 AI agent 研究報告 Q9）；怎麼判斷見 docs/changes/spec-規格定位後端重做.md 第 8 節。RULES 是程式能判斷的，REMINDERS 是只能提醒人去看的。
 * 只回答「觸發／未觸發／缺資料」＋條號＋連結，不下「合不合法」的結論。verified:false（條文還沒人工核對）的規則一律當提醒（mode:"remind"）。
 *
 *   check(草稿, scenario, { own: 法巴的系列 }) → { results:[{ id, article, result, mode, message, need 缺的資料名稱, ask 可以填的鍵（INPUTS 或 scenario 的 age、sum_insured）, url … }], reminders:[…] }
 *
 * when(x)：適不適用；test(x)：true 觸發、false 未觸發、字串陣列＝缺哪些資料。x 見 context()。 */
(function (root) {
  "use strict";
  // 連結用壽險公會法規系統（研究員讀的就是這裡）與全國法規資料庫
  const LIA = (id) => "https://law.lia-roc.org.tw/Law/Content?lsid=" + id, MOJ = (id) => "https://law.moj.gov.tw/LawClass/LawAll.aspx?pcode=" + id, FILE = (id) => "https://law.lia-roc.org.tw/Law/GetFile/" + id;
  const RATIO = LIA("FL092598"), INVEST = MOJ("G0390048"), PRESALE = MOJ("G0390044"), VA_CLAUSE = LIA("FL077445"), LIFE_CLAUSE = LIA("FL077444"), REVIEW = LIA("FL040352"), DISCLOSE = LIA("FL026720"), BOOKS = LIA("FL050751"), NEWTYPE = LIA("FL043620"), SALES = LIA("FL046517");
  const ALL = ["VA", "VUL", "VL"], LIFE = ["VUL", "VL"];
  /** 只給法規檢核用的草稿資料（applyPatch 的 rules），鍵 → 名稱。比較表已經有的欄位不在這裡 */
  const INPUTS = {
    wm_only: "只賣給財富管理客戶", ratio_checked_on_payment: "繳費與變更基本保額時檢查最低比率", loan_notice2_pct: "第二次借款通知門檻（%）", loan_repay_days: "借款通知後的還款期限（日）", valuation_days: "解約、提領的評價日（營業日）", surrender_pay_days: "解約金幾日內給付", cooling_off_days: "撤銷期（日）", distribution_pay_days: "收益分配幾日內給付",
    guarantee_types: "保證給付的種類（GMDB 等）", gmdb_pct: "最低身故保證占已繳保費（%）", gmdb_reduces: "提領、借款時保證依比例降低", gmdb_fee_by_sex_age: "保證費率分性別與年齡", gmdb_fee_age_band: "保證費率的年齡級距（歲）", gmdb_warning: "保證的警語寫了「並非保本」", gmdb_warning_text: "保證的整段警語（原文）",
    immediate_invest: "有立即投資選擇", has_managed_account: "有類全委帳戶", payout_cash_only: "撥回只給現金", payout_floor_pct: "停止撥回的淨值門檻（成立日的 %）", payout_disclosure: "有寫撥回不固定、可能來自本金", has_asset_payout: "類全委帳戶有資產撥回機制", managed_fee_from_allocation: "類全委管理費從實際配置日起收", managed_high_yield_pct: "類全委非投資等級債上限（%）", managed_high_yield_em_pct: "類全委非投資等級債加新興市場債上限（%）", managed_hy60_fund_pct: "類全委投資非投資等級債占六成以上的基金（金額占比 %）", links_hy_em_funds: "連結非投資等級債或新興市場債基金",
    target_premium_cap: "有訂目標保費上限", target_load_by_year: "目標保費各年費用率（%）", excess_load_pct: "超額保費費用率（%）", has_coi_table: "條款有保障費用（保險成本）表", annuity_notice_days: "年金開始日前幾日通知要保人", parking_fee: "停泊帳戶另外收費", bonus_source: "加值給付的費用來源", db_at_least_sum: "身故給付不低於保險金額", no_lapse_guarantee: "有不停效保證", rider_fee: "附約另外收附加費用",
    illustration_rates: "說明書的報酬率情境（%）", fee_table_complete: "五類費用都有列表", fee_increase_notice_months: "費用調高前幾個月通知", twd_fx_exchange: "收付有台外幣互換", twd_payment_any: "外幣保單有任何款項用新臺幣收付", va_twd_annuity_exception: "累積期滿轉即期年金、以新臺幣給付", invests_tlac: "可以投資 TLAC 債券", approval_method: "送審方式（核准／備查）",
  };
  /** 上面不是「是／否」的那幾個怎麼填：number 數字、list 用頓號分開的數字、text 文字，陣列是選項 [顯示, 值] */
  const INPUT_TYPES = { ...Object.fromEntries(["loan_notice2_pct", "loan_repay_days", "annuity_notice_days", "valuation_days", "surrender_pay_days", "cooling_off_days", "distribution_pay_days", "gmdb_pct", "gmdb_fee_age_band", "payout_floor_pct", "managed_high_yield_pct", "managed_high_yield_em_pct", "managed_hy60_fund_pct", "excess_load_pct", "fee_increase_notice_months"].map((k) => [k, "number"])),
    target_load_by_year: "list", illustration_rates: "list", bonus_source: "text", gmdb_warning_text: "text", approval_method: [["核准", "核准"], ["備查", "備查"]], guarantee_types: [["沒有保證", []], ["只有最低身故保證", ["GMDB"]], ["還有其他保證", ["GMDB", "其他"]]] };
  /** 停用的鍵：舊草稿還讀得到，規則與畫面不再問（2026-12-15：R45 改看 managed_hy60_fund_pct；R39 改問整段警語 gmdb_warning_text） */
  const DEPRECATED = ["managed_high_yield_pct", "managed_high_yield_em_pct", "gmdb_warning"];
  const MONTH_DAYS = 30;   // R7 條文寫「一個月」，以 30 日計（變更文件第 12 節第 8 點的工程預設，等法遵確認）
  const SCENARIO = { 到達年齡: "age", 保額: "sum_insured" }, KEY_OF = Object.fromEntries(Object.entries(INPUTS).map(([k, v]) => [v, k]));
  /** 死亡給付最低比率（%）：到達年齡 → 比率 */
  const minRatio = (age) => [[30, 190], [40, 160], [50, 140], [60, 120], [70, 110], [90, 102]].find(([to]) => age <= to)?.[1] ?? 100;
  /** 死亡給付：甲型取保額與帳戶價值較大者，乙型兩者相加。其他型各家定義不同，不算 */
  const deathBenefit = (type, sum, av) => (type === "甲型" ? Math.max(sum, av) : type === "乙型" ? sum + av : null);

  function context(draft, sc) {
    const P = root.PositionCore, v = (k) => (draft.cells[k] ? P.val(draft.cells[k]) : null), zero = (k) => { const c = draft.cells[k]; return P.known(c) && c.state === "none"; };
    const r = draft.rules || {}, types = r.guarantee_types, guarantee = types ? types.length > 0 : v("gmdb_va") != null || r.gmdb_pct != null ? true : zero("gmdb_va") || draft.product_type !== "VA" ? false : null, curs = v("currencies");   // 變額萬能、變額壽險：填了保證種類或最低身故保證比率才算有保證（R16、R17、R46）
    return { draft, sc, v, zero, r: draft.rules || {}, fees: draft.fees || {}, guarantee, foreign: curs ? curs.some((c) => c !== "TWD") : null };
  }
  const need = (o) => Object.entries(o).filter(([, v]) => v == null).map(([k]) => k);
  const ask = (x, ...keys) => keys.filter((k) => x.r[k] == null).map((k) => INPUTS[k]);
  const twd = (o) => (o ? o.TWD ?? o["*"] : null);
  /** 這張草稿這次保費的保費費用率（%）：分級的取這筆保費的那一級；條款寫「無」是 0；沒有資料回 null */
  function loadPct(x) {
    const l = x.fees.load, c = x.draft.cells.front_load_max; if (!l) return root.PositionCore.known(c) && c.state === "none" ? 0 : null;
    const t = l.tiers[x.sc.currency] || l.tiers["*"] || Object.values(l.tiers)[0]; return t ? root.PositionCore.tierAt(t, x.sc.premium || 0) : null;
  }
  /** R53：第 1 年扣除額（保費費用＋12 個月保單維護費＋12 個月帳戶管理費）有沒有吃掉整筆保費。帳戶管理費用扣完保費費用的金額估，偏高不偏低 */
  function firstYear(x) {
    const PC = root.PositionCore, cur = x.sc.currency || "TWD", m = x.v("min_premium"), min = m && typeof m === "object" ? m[cur] ?? m["*"] : m, P = min > 0 ? min : x.sc.premium;
    if (!(P > 0)) return ["最低保費"];
    const f = PC.feeInput(x.fees, [0], P, cur, null), tl = x.r.target_load_by_year, names = { premium_load_tiers: "保費費用率", acct_fee_by_year: "帳戶管理費", maint_fee: "保單維護費" };
    const lack = (f.missing || []).filter((k) => !(k === "premium_load_tiers" && tl)); if (lack.length) return lack.map((k) => names[k] || k);
    const i = f.input || {}, loadP = tl ? tl[0] : i.load_pct, load = P * (loadP || 0) / 100, acct = (P - load) * ((i.acct_by_year || [])[0] || 0) / 100 * 12, maint = ((i.fixed_by_year || [])[0] || 0) * 12, d = load + acct + maint;
    x.detail = { first_year_deduction_pct: +(d / P * 100).toFixed(2) }; return d >= P;
  }

  const RULES = [
    { id: "R1", article: "投資型人壽保險死亡給付對保單帳戶價值之最低比率規範第四點", applies_to: LIFE, url: RATIO, source_level: "摘", verified: false, version_date: "2026-10-08",
      message: "死亡給付除以（保單帳戶價值＋本次預定投資保費）低於該年齡的最低比率。預定投資保費是扣掉保費費用後的金額；到達年齡未滿 15 歲不套比率表。", when: (x) => !x.r.wm_only,
      test: (x) => {   // 2026-12-15 改（README 變更第 8 節）：分母用扣掉保費費用的投資保費；未滿 15 歲甲型看「保額扣帳戶價值」、乙型看「保額」
        const s = x.sc, types = s.death_type ? [s.death_type] : x.v("db_types"), load = loadPct(x), lack = need({ 到達年齡: s.age, 保額: s.sum_insured, 身故給付型態: types, "帳戶價值＋本次保費": s.account_value == null && s.premium == null ? null : 1, 保費費用率: s.premium ? load : 0 }); if (lack.length) return lack;
        const av = (s.account_value || 0) + (s.premium || 0) * (1 - load / 100);
        if (s.age < 15) { const prot = types.map((t) => (t === "甲型" ? Math.max(0, s.sum_insured - av) : t === "乙型" ? s.sum_insured : null)).filter((d) => d != null); if (!prot.length) return ["甲型或乙型的身故給付"]; x.detail = { under15: true, protection: Math.min(...prot) }; return false; }
        const got = types.map((t) => deathBenefit(t, s.sum_insured, av)).filter((d) => d != null); if (!got.length || !av) return ["甲型或乙型的身故給付"];
        const low = Math.min(...got) / av * 100, min = minRatio(s.age); x.detail = { ratio: +low.toFixed(2), min }; return low < min;
      } },
    { id: "R2", article: "最低比率規範第四點但書", applies_to: LIFE, url: FILE("0000426050"), source_level: "摘", verified: false, version_date: "2026-10-08", message: "只賣給財富管理客戶時，不檢查最低比率。條文寫的是「銷售對象為人身保險業財富管理客戶之保險商品」；財管業務核准不是本規範的要件，銷售對象怎麼界定要法遵確認。", test: (x) => !!x.r.wm_only },
    { id: "R8", article: "投資型保險單示範條款第二十條", applies_to: ALL, url: FILE("0000415881"), source_level: "摘", verified: false, message: "部分提領每次下限超過 1 萬元，或提領後餘額下限超過 3 萬元。條文金額是新臺幣，外幣保單不檢查。",
      test: (x) => { const a = twd(x.v("withdrawal_min")), b = twd(x.v("withdrawal_remain")); return a > 1e4 || b > 3e4 ? true : need({ "每次提領下限（新臺幣）": a, "提領後餘額下限（新臺幣）": b }) } },
    { id: "R9", article: "投資型年金保險單示範條款第十七條", applies_to: ["VA"], url: VA_CLAUSE, source_level: "摘", verified: false, message: "年金開始日早於第 6 保單週年日、預設年齡超過 70 歲、變更期限少於 60 日，或公司沒在開始日 60 日前通知。變更後的開始日距申請日的限制（60 日）要另外核對。",
      test: (x) => { const a = x.v("annuity_start_year"), b = x.v("annuity_default_age"), c = x.v("annuity_change_days"), n = x.r.annuity_notice_days; return (a != null && a < 6) || b > 70 || (c != null && c < 60) || (n != null && n < 60) ? true : need({ 年金開始日: a, 預設年齡: b, 變更期限: c }).concat(ask(x, "annuity_notice_days")); } },   // 2026-12-15 加：開始日前 60 日通知
    { id: "R12", article: "投資型人壽保險單示範條款第三十三條／投資型年金保險單示範條款第二十六條（保險單借款）", applies_to: ALL, url: LIFE_CLAUSE, source_level: "摘", verified: false, message: "借款本息第一次通知的門檻超過帳戶價值 80%、第二次超過 90%，或通知後的還款期限少於 2 日。",
      when: (x) => !x.zero("loan_ratio"), test: (x) => { const a = x.v("loan_notice_pct"), b = x.r.loan_notice2_pct, d = x.r.loan_repay_days; return a > 80 || b > 90 || d < 2 ? true : need({ 第一次通知門檻: a }).concat(ask(x, "loan_repay_days")); } },   // 2026-12-15 補條號與還款期限
    { id: "R15", article: "人身保險商品審查應注意事項一五一之一", applies_to: ALL, url: REVIEW, source_level: "摘", verified: false, message: "保證給付只能是最低身故保證，草稿有其他保證。",
      test: (x) => (x.r.guarantee_types == null ? (x.guarantee === false && x.draft.product_type === "VA" ? false : ask(x, "guarantee_types")) : x.r.guarantee_types.some((g) => g !== "GMDB")) },
    { id: "R16", article: "人身保險商品審查應注意事項一五一之一", applies_to: ALL, url: REVIEW, source_level: "摘", verified: false, message: "最低身故保證超過已繳保費，或提領、借款時沒有依比例降低。", when: (x) => x.guarantee !== false,
      test: (x) => { const pct = x.r.gmdb_pct ?? Math.max(0, ...(String(x.v("gmdb_va") || "").match(/[\d.]+(?=%)/g) || []).map(Number)), d = x.r.gmdb_reduces; return pct > 100 || d === false ? true : ask(x, ...(pct ? [] : ["gmdb_pct"]), "gmdb_reduces"); } },
    { id: "R17", article: "人身保險商品審查應注意事項一五一之二", applies_to: ALL, url: REVIEW, source_level: "摘", verified: false, message: "身故保證費率的年齡級距超過 5 歲，或沒有分性別與投保年齡。", when: (x) => x.guarantee !== false,
      test: (x) => (x.r.gmdb_fee_by_sex_age === false || x.r.gmdb_fee_age_band > 5 ? true : ask(x, "gmdb_fee_by_sex_age", "gmdb_fee_age_band")) },
    { id: "R19", article: "人身保險商品審查應注意事項一五一之三", applies_to: ALL, url: REVIEW, source_level: "摘", verified: false, message: "草稿有「立即投資」的選擇。", test: (x) => x.r.immediate_invest ?? ask(x, "immediate_invest") },
    { id: "R20", article: "人身保險商品審查應注意事項一五一之三", applies_to: ALL, url: REVIEW, source_level: "摘", verified: false, message: "類全委帳戶撥回只能給現金；淨值低於成立日 80% 時不能撥回。", when: (x) => x.r.has_managed_account !== false,
      test: (x) => (x.r.payout_cash_only === false || x.r.payout_floor_pct < 80 ? true : ask(x, "has_managed_account", "payout_cash_only", "payout_floor_pct")) },
    { id: "R21", article: "人身保險商品審查應注意事項一五七", applies_to: LIFE, url: REVIEW, source_level: "摘", verified: false, message: "目標保費有上限，要附計算方式。條文的上限是用最新經驗生命表 100%、利率 2%、附加費用率 25% 算的 20 年繳終身壽險年繳保費；這裡沒有生命表，只檢查有沒有訂上限。", when: (x) => !!(x.fees.load && x.fees.load.target) || !!x.r.target_load_by_year, test: (x) => (x.r.target_premium_cap === false ? true : ask(x, "target_premium_cap")) },
    { id: "R22", article: "人身保險商品審查應注意事項一五七", applies_to: LIFE, url: REVIEW, source_level: "摘", verified: false, message: "目標保費各年費用率：任一年超過平均的 2 倍、合計超過 150%，或收取年數少於 5 年。", when: (x) => !!(x.fees.load && x.fees.load.target) || !!x.r.target_load_by_year,
      test: (x) => { const l = x.r.target_load_by_year; if (!l) return ask(x, "target_load_by_year"); const on = l.filter((v) => v > 0), t = on.reduce((a, b) => a + b, 0), n = on.length; return n < 5 || t > 150 + 1e-9 || Math.max(...on) > (t / n) * 2 + 1e-9; } },   // n 是費率大於 0 的年數（2026-12-15 改：尾端補 0 不影響）
    { id: "R23", article: "人身保險商品審查應注意事項一五七", applies_to: LIFE, url: REVIEW, source_level: "摘", verified: false, message: "超額保費的費用率超過 5%。", when: (x) => !!(x.fees.load && x.fees.load.target) || !!x.r.target_load_by_year, test: (x) => (x.r.excess_load_pct == null ? ask(x, "excess_load_pct") : x.r.excess_load_pct > 5) },
    { id: "R26", article: "人身保險商品審查應注意事項一六一之三", applies_to: ALL, url: REVIEW, source_level: "摘", verified: false, message: "定期給的加值給付（每年給，或分好幾筆給）在第 5 保單週年日之前就開始，或沒寫費用來源。給付來源要在銷售文件、保單首頁、條款、簡介的明顯處，用鮮明且不小於內文的字體揭露。", when: (x) => !x.zero("bonus"),
      test: (x) => { const items = (x.fees.bonus && x.fees.bonus.items) || [], many = items.filter((b) => b.type === "fixed").length > 1; return items.some((b) => (b.type !== "fixed" || many) && b.from < 5) || x.r.bonus_source === "" ? true : need({ 加值給付的起始年: items.length ? 1 : null }).concat(ask(x, "bonus_source")); } },   // 2026-12-15 改：多筆一次給的實質上是定期給付，也要第 5 週年日起；from 是第幾保單週年日
    { id: "R30", article: "人身保險商品審查應注意事項二一七", applies_to: ALL, url: REVIEW, source_level: "摘", verified: false, message: "保費費用率（附加費用率）是負的。帳戶管理費、保單維護費、解約費用有負值時，是資料可能有誤，不是這一條。",
      test: (x) => {   // 2026-12-15 改：條文只規範附加費用率；其他費用的負值只提醒資料可能有誤
        const f = x.fees, loads = [...Object.values((f.load && f.load.tiers) || {}).flatMap((t) => t.map((r) => r[1])), ...(x.r.target_load_by_year || []), ...(x.r.excess_load_pct != null ? [x.r.excess_load_pct] : [])], others = [...Object.values((f.acct && f.acct.tiers) || {}).flatMap((t) => t.flatMap((r) => r[1])), ...Object.values((f.maint && f.maint.amount) || {}), ...(x.v("surrender_by_year") || [])];
        if (loads.some((v) => v < 0)) return true; if (others.some((v) => v < 0)) return ["費用資料可能有誤（帳戶管理費、保單維護費或解約費用有負值）"]; return loads.length ? false : ["保費費用率"]; } },
    { id: "R35", article: "投資型保險資訊揭露應遵循事項第八點", applies_to: ALL, url: DISCLOSE, source_level: "摘", verified: false, message: "說明書的報酬率情境要有 4 種、互不相同、最高 6%，而且至少一種是負的（負的要絕對值相對較大）。最高 6% 只適用第八點（三）2「非屬前目」的標的；這裡沒有投資標的資料，先都用 6% 檢查。",
      test: (x) => { const l = x.r.illustration_rates; return l ? l.length !== 4 || new Set(l).size !== 4 || Math.max(...l) > 6 || Math.min(...l) >= 0 : ask(x, "illustration_rates"); } },   // 2026-12-15 改：4 個值要互不相同
    { id: "R36", article: "投資型保險資訊揭露應遵循事項第十點（二）", applies_to: ALL, url: DISCLOSE, source_level: "摘", verified: false, message: "首年前置費用達保費的 50%，要舉例說明。", test: (x) => { const l = x.r.target_load_by_year ? x.r.target_load_by_year[0] : x.zero("front_load_max") ? 0 : x.v("front_load_max"); return l == null ? ["首年保費費用率"] : l >= 50; } },
    { id: "R40", article: "投資型保險投資管理辦法第十八條", applies_to: ALL, url: INVEST, source_level: "官", verified: true, message: "外幣保單不能用新臺幣和外幣互換收付。", when: (x) => x.foreign !== false, test: (x) => (x.foreign == null ? ["計價幣別"] : x.r.twd_fx_exchange ?? ask(x, "twd_fx_exchange")) },
    { id: "R46", article: "保險商品銷售前程序作業準則第十七條", applies_to: ALL, url: PRESALE, source_level: "官", verified: true, message: "有最低身故保證的商品要用「核准」送審。", when: (x) => x.guarantee !== false, test: (x) => (x.guarantee == null ? ask(x, "guarantee_types") : x.r.approval_method !== "核准") },
    { id: "R47", article: "保險商品銷售前程序作業準則第十七條、新型態認定標準", applies_to: ALL, url: NEWTYPE, source_level: "摘", verified: false, message: "公司第一張外幣保單或第一張連結類全委的保單，要用「核准」送審。其他特殊事項（第二點第（四）目）請另外確認。",   // 2026-12-15 改：外幣看本公司全部人身保險商品（ctx.own_all），不只投資型
      test: (x, ctx) => { if (x.foreign == null) return ["計價幣別"]; const own = ctx.own || [], foreignBefore = ctx.own_all ? ctx.own_all.some((p) => p.currencies.some((c) => c !== "TWD")) : own.some((s) => s.currencies.some((c) => c !== "TWD")), first = x.foreign && !foreignBefore, firstM = x.r.has_managed_account && !own.some((s) => s.records.some((r) => r.managed)); return !!(first || firstM) && x.r.approval_method !== "核准"; } },
    { id: "R4", article: "最低比率規範第五點", applies_to: LIFE, url: RATIO, source_level: "會", verified: false, message: "繳費或申請變更基本保額時，沒有檢查最低比率（含這次要繳的保費）。", when: (x) => !x.r.wm_only, test: (x) => (x.r.ratio_checked_on_payment == null ? ask(x, "ratio_checked_on_payment") : !x.r.ratio_checked_on_payment) },   // 2026-12-15：連結換現行條文頁、加變更基本保額
    { id: "R7", article: "投資型人壽／年金保險單示範條款第十九條", applies_to: ALL, url: FILE("0000415881"), source_level: "摘", verified: false, message: "解約或部分提領的評價日超過收到通知後 5 個營業日，或解約金超過一個月（以 30 日計）才給。", test: (x) => (x.r.valuation_days > 5 || x.r.surrender_pay_days > MONTH_DAYS ? true : ask(x, "valuation_days", "surrender_pay_days")) },   // 2026-12-15 改：一個月以 30 日計；評價日的欄位本來就是解約與部分提領共用
    { id: "R13", article: "投資型保險單示範條款第四條", applies_to: ALL, url: LIFE_CLAUSE, source_level: "會", verified: false, message: "撤銷期少於 10 日。超過 10 日對要保人有利，不算觸發，但條款寫法要另外確認。", test: (x) => { const d = x.r.cooling_off_days; if (d == null) return ask(x, "cooling_off_days"); if (d > 10) x.detail = { longer_than_10: true }; return d < 10; } },   // 2026-12-15 改：超過 10 日只提醒
    { id: "R14", article: "人壽示範條款第十四條／年金示範條款第十二條", applies_to: ALL, url: LIFE_CLAUSE, source_level: "會", verified: false, message: "收益分配改付現金時，超過 15 日才給。", test: (x) => (x.r.distribution_pay_days > 15 ? true : ask(x, "distribution_pay_days")) },
    { id: "R24", article: "人身保險商品審查應注意事項一五八", applies_to: LIFE, url: REVIEW, source_level: "摘", verified: false, message: "條款或附表沒有保障費用（保險成本）的金額或上限。", test: (x) => (x.r.has_coi_table == null ? ask(x, "has_coi_table") : !x.r.has_coi_table) },
    { id: "R25", article: "人身保險商品審查應注意事項一六〇", applies_to: ALL, url: REVIEW, source_level: "會", verified: false, message: "停泊帳戶另外收費，或類全委管理費在實際配置之前就開始收。", test: (x) => (x.r.parking_fee === true || x.r.managed_fee_from_allocation === false ? true : ask(x, "parking_fee", ...(x.r.has_managed_account === false ? [] : ["managed_fee_from_allocation"]))) },
    { id: "R27", article: "人身保險商品審查應注意事項一六三", applies_to: LIFE, url: REVIEW, source_level: "會", verified: false, message: "身故給付低於保險金額。", test: (x) => { const t = x.v("db_types"); return x.r.db_at_least_sum != null ? !x.r.db_at_least_sum : t && t.every((k) => k === "甲型" || k === "乙型") ? false : ask(x, "db_at_least_sum"); } },
    { id: "R28", article: "人身保險商品審查應注意事項一六七", applies_to: LIFE, url: REVIEW, source_level: "會", verified: false, message: "草稿有不停效保證。", test: (x) => x.r.no_lapse_guarantee ?? ask(x, "no_lapse_guarantee") },
    { id: "R29", article: "人身保險商品審查應注意事項一七〇", applies_to: ["VA"], url: REVIEW, source_level: "會", verified: false, message: "要保人沒選年金開始日時，預設日期晚於 70 歲的週年日。", test: (x) => { const a = x.v("annuity_default_age"); return a == null ? ["預設年齡"] : a > 70; } },
    { id: "R31", article: "人身保險商品審查應注意事項二一七之一", applies_to: ALL, url: REVIEW, source_level: "摘", verified: false, message: "有解約費用，但沒有列出每一年的費率。費用合不合理要人來看，條文沒有數字上限。", when: (x) => !x.zero("surrender_years"), test: (x) => { const t = x.v("surrender_by_year"); return t ? t.length < (x.v("surrender_years") || 0) : ["逐年解約費率"]; } },
    { id: "R32", article: "人身保險商品審查應注意事項二一五", applies_to: ALL, url: REVIEW, source_level: "摘", verified: false, message: "附約保費從帳戶扣，又另外收附加費用。", test: (x) => x.r.rider_fee ?? ask(x, "rider_fee") },
    { id: "R37", article: "投資型保險資訊揭露應遵循事項第十點（一）、（三）", applies_to: ALL, url: DISCLOSE, source_level: "摘", verified: false, message: "沒有把五類費用都列表，或費用調高前不到 3 個月才通知。", test: (x) => (x.r.fee_table_complete === false || x.r.fee_increase_notice_months < 3 ? true : ask(x, "fee_table_complete", "fee_increase_notice_months")) },
    { id: "R38", article: "投資型保險資訊揭露應遵循事項第十六點（十）、十八、二十之一", applies_to: ALL, url: DISCLOSE, source_level: "摘", verified: false, message: "類全委帳戶有撥回，但沒寫「撥回率或撥回金額非固定」「撥回來源可能為本金」。", when: (x) => x.r.has_managed_account !== false && x.r.has_asset_payout !== false, test: (x) => (x.r.payout_disclosure === false ? true : ask(x, "has_managed_account", "has_asset_payout", "payout_disclosure")) },   // 2026-12-15 改：類全委而且有撥回機制才檢查
    { id: "R39", article: "投資型保險資訊揭露應遵循事項第九點（一）6", applies_to: ALL, url: DISCLOSE, source_level: "摘", verified: false, message: "有保證給付，但警語沒寫「並非屬保本」。第九點（一）6 規定的是一整段固定文字，全文要另外核對。", when: (x) => x.guarantee === true,
      test: (x) => { const t = x.r.gmdb_warning_text; return t ? !/並非屬保本/.test(String(t).replace(/\s/g, "")) : ask(x, "gmdb_warning_text"); } },   // 2026-12-15 改：問整段警語，至少比「並非屬保本」；舊的 gmdb_warning 停用
    { id: "R43", article: "保險業辦理外匯業務管理辦法第十三條", applies_to: ALL, url: MOJ("G0450013"), source_level: "摘", verified: false, message: "外幣保單用新臺幣收付（外幣年金轉新臺幣即期年金除外）。", when: (x) => x.foreign !== false, test: (x) => (x.foreign == null ? ["計價幣別"] : x.r.va_twd_annuity_exception === true ? false : x.r.twd_payment_any ?? ask(x, "twd_payment_any")) },   // 2026-12-15 改：不再跟 R40 共用 twd_fx_exchange
    { id: "R44", article: "投資型保險專設帳簿保管機構及投資標的應注意事項第七點第五款", applies_to: ALL, url: BOOKS, source_level: "會", verified: false, message: "可以投資 TLAC 債券。", test: (x) => x.r.invests_tlac ?? ask(x, "invests_tlac") },
    { id: "R45", article: "投資型保險專設帳簿保管機構及投資標的應注意事項第八之二點第一款", applies_to: ALL, url: BOOKS, source_level: "會", verified: false, message: "類全委帳戶投資非投資等級債占六成以上的基金，金額占比超過 10%。", when: (x) => x.r.has_managed_account !== false, test: (x) => (x.r.managed_hy60_fund_pct > 10 ? true : ask(x, "has_managed_account", "managed_hy60_fund_pct")) },   // 2026-12-15 改：看基金的金額占比；門檻 10% 沿用舊訊息，條文要人工核對
    { id: "R53", article: "本網站自訂檢查（依 2022-09-26 保險局裁罰案：保費扣除相關費用後即無剩餘金額可供投資）", applies_to: ALL, url: null, source_level: "自訂", verified: false, message: "第 1 年扣掉保費費用、保單維護費與帳戶管理費之後，沒有剩下可以投資的金額。用最低保費算，草稿沒填最低保費時用試算保費。",
      test: (x) => firstYear(x) },   // F106（2026-12-15）：detail 只放扣除額占保費的 %，不放逐年帳戶價值
    { id: "R54", article: "投資型保險專設帳簿保管機構及投資標的應注意事項第八之二點", applies_to: ALL, url: BOOKS, source_level: "會", verified: false, message: "沒有類全委帳戶，卻連結非投資等級債或新興市場債基金。", when: (x) => x.r.has_managed_account === false, test: (x) => x.r.links_hy_em_funds ?? ask(x, "links_hy_em_funds") },
  ];
  RULES.sort((a, b) => a.id.slice(1) - b.id.slice(1));
  // 查不到法定數值上限、或屬於投資標的層的，只提醒人去看，不判斷
  const REMINDERS = [
    { id: "R3", article: "最低比率規範第四點但書", applies_to: LIFE, url: RATIO, source_level: "會", message: "含人壽的綜合型商品，前 10 年各年解約金都不超過累積已繳保費時，不檢查最低比率。" },
    { id: "R5", article: "最低比率規範第二點", applies_to: ["VA"], url: RATIO, source_level: "會", message: "年金保險不檢查死亡給付最低比率。這是從條文推論的，沒有主管機關的解釋。" },
    { id: "R6", article: "投資型人壽保險單示範條款第十條", applies_to: LIFE, url: LIFE_CLAUSE, source_level: "會", message: "示範條款印的是同一張最低比率表（判斷見 R1），但沒有加上「只賣財富管理客戶就不檢查」的例外。" },
    { id: "R10", article: "投資型年金保險單示範條款第十八條", applies_to: ["VA"], url: VA_CLAUSE, source_level: "會", message: "每期年金低於公司訂的門檻時改一次給付，15 日內給。門檻由公司訂。" },
    { id: "R11", article: "投資型年金保險單示範條款第五條、第二十一條", applies_to: ["VA"], url: VA_CLAUSE, source_level: "會", message: "累積期身故是返還帳戶價值。要給更高的保證，要一起看一五一之一（R15、R16）。" },
    { id: "R18", article: "人身保險商品審查應注意事項一五一", applies_to: ALL, url: REVIEW, source_level: "會", when: (x) => x.guarantee === true, message: "有保證給付的商品，要附投資策略、風險控管與風險資本說明。" },
    { id: "R33", article: "人身保險商品審查應注意事項一四九", applies_to: ALL, url: REVIEW, source_level: "摘", when: (x) => x.foreign !== false, message: "外幣保單要揭露保費收取方式、匯費、會計處理與匯率風險。" },
    { id: "R34", article: "人身保險商品審查應注意事項十五之一", applies_to: ALL, url: REVIEW, source_level: "摘", message: "費用要寫實際收取的數額，不能只寫上限。" },
    { id: "R41", article: "投資型保險投資管理辦法第十四條", applies_to: ALL, url: FILE("0000417076"), source_level: "會", version_date: "2026-04-29", message: "連結的國內 ETF 必須是核准或申報生效的投信基金。這裡沒有標的資料，要另外看。" },
    { id: "R42", article: "投資型保險投資管理辦法第十九條", applies_to: ALL, url: INVEST, source_level: "摘", when: (x) => x.r.has_managed_account !== false, message: "公司要有資格才能提供類全委帳戶：資本適足、近一年沒有重大裁罰、風險值控管、公平待客評核前 80%。" },
    { id: "R48", article: "新型態人身保險商品認定標準 2（2）、2（4）", applies_to: ALL, url: NEWTYPE, source_level: "會", message: "國內沒有同類型商品時算新型態，走核准。核准滿 1 年，或同類型已有 3 張，回到備查。" },
    { id: "R49", article: "保險商品銷售前程序作業準則第十五條", applies_to: ALL, url: PRESALE, source_level: "摘", message: "核准案 40 個工作日內核復、75 個工作日內准駁。備查的送件期限還要看原文確認。" },
    { id: "R50", article: "保險商品銷售前程序作業準則第二十條", applies_to: ALL, url: PRESALE, source_level: "摘", message: "上市後改條款、計算說明或費率，原則上走備查；重大變更走核准。" },
    { id: "R51", article: "投資型保險商品銷售應注意事項第六點", applies_to: ALL, url: FILE("0000416548"), source_level: "會", version_date: "2026-04-21", message: "65 歲以上客戶的銷售過程要錄音錄影或留下軌跡，並覆審。" },
    { id: "R52", article: "投資型保險商品銷售應注意事項第十一點", applies_to: ALL, url: SALES, source_level: "會", message: "投資屬性不是積極型的客戶，用貸款或保單借款繳保費時不能承保。" },
    { id: "N1", applies_to: ALL, message: "帳戶管理費、保單維護費、解約費用：查不到法定的數字上限。" },
    { id: "N2", applies_to: ALL, message: "投保年齡上限、最低保費、可用幣別：查不到法定的數字或清單。" },
    { id: "N3", applies_to: ALL, message: "撥回率上限與停利機制：查不到法定的規定。" },
    { id: "N5", article: "人身保險商品審查應注意事項一五一之一", applies_to: LIFE, url: REVIEW, when: (x) => x.v("vul_paid_minus_withdrawn_floor") != null, message: "「已繳保費扣提領」的身故下限算不算保證給付，沒有主管機關的解釋。算的話要走核准，先問法遵。" },
  ];

  function check(draft, scenario, ctx) {
    const sc = scenario || {}, results = [];
    for (const r of RULES) {
      if (!r.applies_to.includes(draft.product_type)) continue;
      const x = context(draft, sc); if (r.when && !r.when(x)) continue;
      const t = r.test(x, ctx || {}), lack = Array.isArray(t) && t.length ? t : null;
      results.push({ id: r.id, article: r.article, result: lack ? "no_data" : t === true ? "triggered" : "not_triggered", mode: r.verified ? "auto" : "remind", verified: r.verified, source_level: r.source_level, message: r.message, need: lack || [], ask: (lack || []).map((n) => KEY_OF[n] || SCENARIO[n]).filter(Boolean), detail: x.detail || null, url: r.url || null, version_date: r.version_date || null });
    }
    return { results, reminders: REMINDERS.filter((r) => r.applies_to.includes(draft.product_type) && (!r.when || r.when(context(draft, sc)))).map((r) => ({ id: r.id, article: r.article || null, message: r.message, source_level: r.source_level || null, url: r.url || null, version_date: r.version_date || null })) };
  }
  root.PositionRules = { RULES, REMINDERS, INPUTS, INPUT_TYPES, DEPRECATED, check, minRatio, deathBenefit };
})(typeof window !== "undefined" ? window : globalThis);
