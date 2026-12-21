/* js/position-core.js — 規格定位後端（F90）：草稿 vs 市場。規格在 docs/changes/spec-規格定位後端重做.md。
 * 不用打包工具：瀏覽器用 <script> 載入成 window.PositionCore（先載入 position-cost.js、position-rules.js）；Node 用 import 後讀 globalThis.PositionCore。
 *
 *   createMarket({ products, fields, fees, meta, shelf, fx, holds? }) → 市場（商品轉三態、合併成系列、現售分級）
 *   draftFrom(market, 商品編號) → 草稿；evaluate(market, 草稿, scenario) → 費用、位置、最接近的競品、法規提醒；impact(market, 改前, 改後, scenario) → 差在哪裡
 *
 * 三態：每個欄位是 { state:"value"｜"none"｜"unstated", value, verified, source, note }。文件沒寫（unstated）不當成「無」或 0；兩份文件矛盾或待核對的 verified:false，統計、試算、相似度都當沒寫。
 * 數字全部由這裡的程式算；AI 只能改寫 explainPayload() 給的內容，輸出要過 verifyNarrative()。 */
(function (root) {
  "use strict";
  const COST = () => root.PositionCost, RULES = () => root.PositionRules;

  // 【經驗值】與【待確認】都放這裡，改數字不用改程式
  const CONFIG = {
    recent_years: 3, company_weight_alert_pp: 15, min_n_tiers: [5, 10, 20], missing_band_alert_pp: 20, gower_min_coverage: 0.6, iqr_c: 2.5,
    group_weights: { cost: 0.25, guarantee: 0.25, currency: 0.25, other: 0.25 },
    twin_recall3_target: 0.9, perturb_runs: 200, perturb_range: [0.8, 1.2], perturb_jaccard_target: 0.6, reconcile_tolerance: 0.001,
    riy: { r: 0, N: 10, curve: [1, 3, 5, 10], enable_r2_sensitivity: false },
    status_scope: ["S1", "S2"],        // 寬口徑；嚴口徑用 ["S1"]
    nearest: 3,
    // 商品開發 agent（F95–F107）：步距、範圍、改動成本分級、連動提示、使用者常說的詞。依據研究報告 Q8（22 張樣本，不是全市場），工程預設
    dev: {
      steps: { premium_load_pct: 0.5, surrender_by_year: 0.5, acct_fee_by_year: 0.01, bonus_rate: 0.1, target_load_by_year: 5, maint_fee: 1, issue_age_max: 1, loan_ratio: 10, free_switches: 6 },
      ranges: { premium_load_pct: [0, 100], surrender_by_year: [0, 100], acct_fee_by_year: [0, 1], excess_load_pct: [0, 100], age: [0, 110], target_load_sum_max: 150, excess_load_pct_max: 5, annuity_start_year_min: 6 },
      warn: { premium_load_pct: 10, acct_fee_by_year: 0.3 },   // 超過就提醒確認單位：保費費用率是不是百分比數字、帳管是不是每月
      cost_tier: {
        high: ["gmdb_va", "db_types", "coi_table", "rules.target_load_by_year", "issue_age_max", "currencies", "rules.has_managed_account"],
        mid: ["premium_load_pct", "premium_load_tiers", "acct_fee_by_year", "surrender_by_year", "bonus"],
        low: ["free_switches", "loan_ratio", "maint_fee", "withdrawal_min", "withdrawal_remain"],
        never: ["annuity_start_year", "rules.cooling_off_days"],
      },
      links: [
        { when: "premium_load_pct", look: ["surrender_by_year", "acct_fee_by_year", "bonus"], note: "樣本裡保費費用 0% 的 10 張全部有解約費與帳管；每年持有成本不一定降" },
        { when: "bonus", look: ["rules.bonus_source"], note: "R26：每年給的要第 5 年起，並寫明給付來源" },
        { when: "rules.target_load_by_year", look: ["R22", "R36"], note: "重算一五七三條上限；第 1 年 ≥50% 要舉例" },
        { when: "gmdb_va", look: ["rules.gmdb_fee_by_sex_age", "rules.gmdb_reduces", "rules.approval_method"], note: "R16、R17、R46：保證費表、依比例降低、走核准" },
        { when: "issue_age_max", look: ["保險成本表", "保證費率表"], note: "表要延伸" },
        { when: "min_premium", look: ["premium_load_tiers", "maint_fee_waiver"], note: "級距與免收門檻跟著變" },
      ],
      // 使用者常說的詞 → 欄位（側欄判斷、小助手轉側欄共用這一份）
      words: [
        [["前收", "保費費用", "前置"], "premium_load_pct"], [["帳管", "帳戶管理費"], "acct_fee_by_year"], [["月費", "維護費", "行政費"], "maint_fee"], [["後收", "解約費"], "surrender_by_year"],
        [["加值", "回饋金", "獎勵金"], "bonus"], [["身故保本", "保證拿回保費", "身故保證", "GMDB"], "gmdb_va"], [["甲型", "乙型"], "db_types"], [["美元", "澳幣", "雙幣", "台幣", "幣別"], "currencies"],
        [["躉繳", "彈性繳", "定期繳", "目標＋超額"], "premium_mode"], [["最低保費", "門檻"], "min_premium"], [["借款成數", "借幾成"], "loan_ratio"], [["免費轉換"], "free_switches"],
        [["領年金"], "annuity_start_year"], [["保到幾歲"], "coverage_end_age"], [["投保年齡"], "issue_age_max"], [["提領下限"], "withdrawal_min"],
      ],
    },
  };
  const TYPES = { VA: "變額年金保險", VUL: "變額萬能壽險", VL: "變額壽險" };
  const ALL = "*", FX_UNSPECIFIED = "FX_UNSPECIFIED", SELF = "cardif";
  const uniq = (a) => [...new Set(a)], sum = (a) => a.reduce((x, y) => x + y, 0), round = (x, d = 10) => (typeof x === "number" ? +x.toFixed(d) : x);

  // ---------- 三態格子 ----------
  const value = (v, src, x) => Object.assign({ state: "value", value: v, verified: true, source: src || null, note: null }, x);
  const none = (src) => ({ state: "none", value: null, verified: true, source: src || null, note: null });
  const unstated = (note) => ({ state: "unstated", value: null, verified: true, source: null, note: note || null });
  const known = (c) => !!c && c.state !== "unstated" && c.verified !== false;
  const val = (c) => (known(c) && c.state === "value" ? c.value : null);
  /** 收費類：「無」就是 0；給付類的「無」交給各欄位自己處理 */
  const amount = (c) => (!known(c) ? null : c.state === "none" ? 0 : c.value);

  // ---------- 幣別 ----------
  const byCur = (o, cur) => (o ? (o[cur] !== undefined ? o[cur] : o[ALL]) : undefined);
  /** 匯率表 { as_of, source, rates:{ USD: 1 美元等於幾元新臺幣 } }：用網站已經有的 FRED 資料（real-data.js 的 market.macro.series） */
  function fxFrom(series) {
    if (!series) return null;
    const last = (k) => (series[k] && series[k].latest) || null, usd = last("usdtwd"); if (!usd) return null;
    const rates = { TWD: 1, USD: usd[1] }; for (const [c, k, per] of [["EUR", "twd_eur", 1], ["AUD", "twd_aud", 1], ["GBP", "twd_gbp", 1], ["CNY", "twd_cny", 1], ["JPY", "twd_jpy", 100]]) if (last(k)) rates[c] = last(k)[1] / per;
    return { as_of: usd[0], source: series.usdtwd.source, rates };
  }
  const convert = (amt, from, to, fx) => (from === to ? amt : fx && fx.rates[from] && fx.rates[to] ? (amt * fx.rates[from]) / fx.rates[to] : null);

  // ---------- 商品 → record ----------
  const COMPANY = /^(?:法商法國巴黎人壽|國泰人壽|富邦人壽|凱基人壽|台灣人壽|臺灣人壽|[^\s]{2,4}人壽)/;
  const CUR_WORDS = /外幣計價|外幣|美元|澳幣|人民幣|新臺幣|新台幣|台幣|歐元|日圓/g;
  const stemOf = (name) => String(name).normalize("NFKC").replace(/\s+/g, "").replace(COMPANY, "").replace(/\((?:甲|乙|丙)型\)/g, "").replace(CUR_WORDS, "");
  /** 險種看保費結構，不看名稱：叫「變額壽險」但可以另外繳超額保費的，歸變額萬能（VUL） */
  function typeOf(p, f) {
    const n = String(p.sub || "") + p.name; if (/年金/.test(n)) return "VA"; if (/萬能/.test(n)) return "VUL";
    const t = f.topup && f.topup.display; return t && t !== "不可" ? "VUL" : "VL";
  }
  const premiumMode = (d) => (!d ? null : /定期|分期/.test(d) && !/彈性/.test(d) ? "fixed_term" : /目標|超額/.test(d) ? "target_excess" : /^躉繳/.test(d) ? "single" : "flexible");
  const MODE_NAMES = { single: "躉繳", flexible: "彈性繳", target_excess: "目標＋超額", fixed_term: "定期繳" };
  const LOAD_NAMES = { A: "前收級距型", B: "後收型", C: "前收、解約期短", D: "目標保費高前收", E: "混合或資料不足" };
  function loadStructure(r) {
    const c = r.cells, load = val(c.front_load_max) ?? amount(c.front_load_max), acct = amount(c.acct_fee_total), years = amount(c.surrender_years);
    if (r.fees.load && r.fees.load.target) return "D"; if (load == null) return "E";
    if (load === 0) return acct > 0 && years > 0 ? "B" : "E";
    const tiers = Object.values((r.fees.load && r.fees.load.tiers) || {}); if (acct) return "E";
    return tiers.some((t) => t.length > 1) ? "A" : years != null && years <= 3 ? "C" : "E";
  }
  /** 資料不足而判不出來的，系列上標 E，但統計和相似度當沒寫（不然兩張都缺資料會變成「費用型態相同」） */
  const structureCell = (r) => (["front_load_max", "acct_fee_total", "surrender_years"].every((k) => known(r.cells[k])) || loadStructure(r) !== "E" ? value(loadStructure(r)) : unstated("費用資料不足，判不出型態"));
  const years = (a, b) => (new Date(a) - new Date(b)) / 31557600000;
  const pick = (f, label) => ((f && f.detail) || []).find((d) => d[0] === label);
  const numIn = (s) => { const m = String(s || "").match(/([\d,.]+)\s*(萬)?/); return m ? parseFloat(m[1].replace(/,/g, "")) * (m[2] ? 1e4 : 1) : null; };

  function toRecord(p, ctx) {
    const f = ctx.fields[p.id] || {}, conf = ((ctx.fields._meta || {}).conflicts || {})[p.id] || [], type = typeOf(p, f), fees = Object.assign({}, ctx.fees[p.id]), c = {}, xn = EXAMPLE_NOTES[p.name] || {};
    for (const k of Object.keys(xn)) if (fees[k]) fees[k] = Object.assign({}, fees[k], { note: xn[k] });
    const src = (x) => (x ? { kind: x.doc || "clause", doc: x.doc || null, page: x.page || null, url: p.src || null, as_of: lastDate } : null);
    const dates = (p.versions || []).filter((v) => v && v.d), own = dates.filter((v) => !/逕修/.test(v.c || "")).sort((a, b) => a.d.localeCompare(b.d));   // 「逕修」是配合函令統一改條款，不算公司自己的核備
    const lastDate = (dates.map((v) => v.d).sort().pop()) || null;
    const bad = new Map(conf.map((x) => [x.key, `條款與說明書寫的不一樣（條款 ${x.clause}／說明書 ${x.prospectus}）`])), hold = ctx.holds[p.id] || {};
    const cell = (key, read) => { const x = f[key]; if (bad.has(key)) return Object.assign(unstated(bad.get(key)), { verified: false }); if (!x) return unstated(); const v = read(x); return v == null ? unstated() : v === NONE ? none(src(x)) : value(v, src(x)); };
    const NONE = {}, zero = (x) => (x.display === "無" || x.display === "未提供" || /^無（/.test(x.display || "") ? NONE : x.value);
    const cur = /FX/.test(p.cur) ? (f.currency ? f.currency.display.split("／") : [FX_UNSPECIFIED]) : String(p.cur || "").split("／").filter((x) => x && x !== "—");
    c.currencies = cur.length ? value(cur, src(f.currency)) : unstated();
    c.premium_mode = cell("pay_term", (x) => premiumMode(x.display));
    c.front_load_max = cell("front_fee", zero);
    c.acct_fee_total = cell("account_fee", (x) => (!x.rates ? null : sum(x.rates) ? round(sum(x.rates) * 12, 6) : NONE));
    c.acct_by_year = cell("account_fee", (x) => x.rates || null);
    const s = f.surrender_schedule, r = s && s.rates;
    c.surrender_by_year = cell("surrender_schedule", () => r || null);
    c.surrender_years = cell("surrender_schedule", () => (r ? r.map((v) => v > 0).lastIndexOf(true) + 1 || NONE : null));
    c.surrender_y1 = cell("surrender_schedule", () => (r ? r[0] || NONE : null));
    c.surrender_sum = cell("surrender_schedule", () => (r ? round(sum(r), 6) || NONE : null));
    const money = (key, x) => { const list = pick(x, "各幣別") || pick(x, "各幣別每月"), o = {}; for (const m of (list ? list[1] : x.display).replace(/NT\$/g, "TWD ").matchAll(/([A-Z]{3}) ([\d,.]+)\s*(萬)?/g)) if (!(m[1] in o)) o[m[1]] = parseFloat(m[2].replace(/,/g, "")) * (m[3] ? 1e4 : 1); return Object.keys(o).length ? o : null; };
    c.maint_fee = fees.maint ? (Object.values(fees.maint.amount).some((v) => v > 0) ? value(fees.maint.amount, src(f.maint_fee)) : none(src(f.maint_fee))) : cell("maint_fee", () => null);
    c.min_premium = cell("min_amount", (x) => money("min_amount", x));
    c.topup_min = cell("topup", (x) => (x.display === "不可" ? NONE : money("topup", x)));
    c.loan_ratio = cell("loan_ratio", zero);
    c.loan_notice_pct = cell("loan_ratio", (x) => numIn((pick(x, "通知門檻") || [])[1]));
    c.withdrawal_min = cell("withdrawal", (x) => money("", { display: (pick(x, "每次提領") || [0, ""])[1] }));
    c.withdrawal_remain = cell("withdrawal", (x) => money("", { display: (pick(x, "提領後帳戶價值") || [0, ""])[1] }));
    c.bonus = cell("bonus", (x) => (x.value ? x.display : NONE));
    // 「最低身故保證」拆兩欄（規格 4.2）：年金的保證另外收費；壽險的「已繳−提領」寫在身故公式裡，兩者不能互比
    const g = f.min_guarantee;
    c.gmdb_va = type !== "VA" ? null : cell("min_guarantee", (x) => (x.basis === "absent_in_full_clause" ? NONE : x.display));
    c.gmdb_fee = type !== "VA" ? null : cell("gmdb_fee", zero);
    c.vul_paid_minus_withdrawn_floor = type === "VA" ? null : cell("min_guarantee", () => (g.basis === "absent_in_full_clause" ? NONE : /已繳保費−提領/.test(g.display) ? g.display : null));
    c.db_types = type === "VA" ? null : cell("death_type", (x) => uniq((x.display.match(/[甲乙丙丁戊]型|單一型/g) || []).map(String)));
    c.payout_method = cell("payout", (x) => x.display.split("／"));
    c.annuity_start_year = type !== "VA" ? null : cell("annuity_min_accum", (x) => x.value);
    c.annuity_default_age = type !== "VA" ? null : cell("annuity_age", (x) => numIn((x.display.match(/預設 \d+/) || [])[0]));
    c.annuity_change_days = type !== "VA" ? null : cell("annuity_age", (x) => numIn((pick(x, "變更期限") || [])[1]));
    c.free_switches = cell("switch_fee", (x) => numIn((pick(x, "免費次數") || [0, ""])[1].replace(/每一保單年度/, "")));
    c.coverage_end_age = type === "VA" ? null : cell("coverage_end", (x) => x.value || null);
    c.issue_age_max = cell("issue_age", (x) => x.value || null);
    for (const k of Object.keys(c)) if (c[k] === null) delete c[k];
    for (const k of (fees.example_zero || {}).keys || []) { const key = { load: "front_load_max", acct: "acct_fee_total", maint: "maint_fee" }[k]; if (c[key] && c[key].state === "unstated" && c[key].verified) c[key] = Object.assign(none({ kind: "prospectus", doc: fees.example_zero.doc, page: fees.example_zero.page, url: null, as_of: lastDate }), { note: ZERO_NAMES[k] + ZERO_NOTE, derived: true }); }
    const managed = f.funds ? /全委帳戶/.test(f.funds.display) : null;
    for (const [k, note] of Object.entries(hold)) { const keys = k === "premium_load_tiers" ? ["front_load_max"] : [k]; for (const x of keys) if (c[x]) c[x] = Object.assign({}, c[x], { verified: false, note }); }
    const rec = { id: p.id, company: p.co, name: p.name, stem: stemOf(p.name), product_type: type, cells: c, fees, hold, managed, rules: { has_managed_account: managed, ...(type !== "VA" && { has_coi_table: f.coi ? true : null, ratio_checked_on_payment: f.corridor_mode && /繳費|持續/.test(f.corridor_mode.display) ? true : null }) }, src: p.src || null, as_of: lastDate,
      first_approval_date: own.length ? own[0].d : null, latest_approval_date: own.length ? own[own.length - 1].d : null, approval_nos: own.map((v) => (v.c.match(/（(.+?)）/) || [0, v.c])[1]),
      excluded: /批註條款|附約|投資標的異動/.test(p.name) ? "不是主約商品" : /員工專案/.test((f.front_fee || {}).display || "") ? "員工專案" : null };
    rec.load_structure = loadStructure(rec); c.load_structure = structureCell(rec);
    return rec;
  }

  // ---------- 系列、現售分級 ----------
  const shelfKey = (s) => String(s).normalize("NFKC").replace(/\s+/g, "").replace(COMPANY, "").replace(CUR_WORDS, "").replace(/\((?:甲|乙|丙)型\)/g, "").replace(/\/+/g, "");
  const coreName = (stem) => stem.replace(/變額.*$/, "");
  function statusOf(recs, ctx) {
    const ev = [], core = coreName(recs[0].stem), type = recs[0].product_type;
    for (const b of ctx.shelf || []) for (const it of b.items || []) {
      if (it.removed || it.co !== recs[0].company) continue; const k = shelfKey(it.product);
      if (coreName(k) === core && (type === "VA" ? /年金/ : type === "VUL" && !/變額壽險/.test(recs[0].stem) ? /萬能/ : /變額壽險/).test(k)) ev.push({ source: b.name, url: it.page || b.url || null, date: b.as_of || ctx.shelfAsOf || null });   // F148 起每家銀行有自己的清單日期與清單頁
    }
    if (recs.every((r) => r.discontinued)) return { status: "S4", evidence: [] };
    if (ev.length) return { status: "S1", evidence: ev };
    const last = recs.map((r) => r.latest_approval_date).filter(Boolean).sort().pop();
    return { status: last && years(ctx.today, last) <= CONFIG.recent_years ? "S2" : "S3", evidence: last ? [{ source: "最近一次核備", url: null, date: last }] : [] };
  }

  function buildSeries(records, ctx) {
    const groups = new Map(), dropped = [];
    for (const r of records) {
      if (r.excluded) { dropped.push({ id: r.id, name: r.name, reason: r.excluded }); continue; }
      const k = [r.company, r.product_type, r.stem].join("|"); if (!groups.has(k)) groups.set(k, []);
      const g = groups.get(k), same = g.find((x) => x.name === r.name && x.src === r.src && x.approval_nos.join() === r.approval_nos.join());
      if (same) { dropped.push({ id: r.id, name: r.name, reason: "重複資料" }); continue; }   // E3
      g.push(r);
    }
    const list = [...groups].map(([k, rs]) => {
      rs.sort((a, b) => String(b.latest_approval_date).localeCompare(String(a.latest_approval_date)) || a.id.localeCompare(b.id));
      const st = statusOf(rs, ctx), [company, type, stem] = k.split("|");
      return { series_id: k, company, product_type: type, name_stem: stem, name: rs[0].name, record_ids: rs.map((r) => r.id), records: rs, currencies: uniq(rs.flatMap((r) => val(r.cells.currencies) || [])), db_types: uniq(rs.flatMap((r) => val(r.cells.db_types) || [])),
        premium_mode: val(rs[0].cells.premium_mode), family_id: [company, type, stem.replace(/躉繳|彈性繳?|定期繳?/g, "")].join("|"), load_structure: rs[0].load_structure, channels: uniq(st.evidence.filter((e) => st.status === "S1").map((e) => e.source)),
        status: st.status, status_evidence: st.evidence, first_approval_date: rs.map((r) => r.first_approval_date).filter(Boolean).sort()[0] || null, latest_approval_date: rs[0].latest_approval_date, approval_nos: uniq(rs.flatMap((r) => r.approval_nos)),
        is_own: company === SELF, merge_method: "auto", merge_confidence: rs.length > 1 ? "名稱只差幣別或甲乙型" : null };
    });
    return { list, dropped };
  }
  /** M4：名稱不同、但至少兩項相同的，列出來給人看，不自動合併 */
  function mergeCandidates(series) {
    const out = [], key = (s) => [s.first_approval_date, s.approval_nos[0], JSON.stringify((s.records[0].fees.load || {}).tiers || null)];
    for (let i = 0; i < series.length; i++) for (let j = i + 1; j < series.length; j++) {
      const a = series[i], b = series[j]; if (a.company !== b.company || a.product_type !== b.product_type) continue;
      const x = key(a), y = key(b), why = ["初次核備日期", "核備文號", "保費費用率表"].filter((_, k) => x[k] && x[k] !== "null" && x[k] === y[k]), src = a.records[0].src && a.records[0].src === b.records[0].src;
      if (src) why.push("條款 PDF"); if (why.length >= 2 && (src || why.includes("核備文號"))) out.push({ a: a.series_id, b: b.series_id, same: why });
    }
    return out;
  }

  // 待核對、不能拿來算的欄位（規格 3.1、5.6 案例 D）：用商品全名找。createMarket({ holds }) 可以換（測試用）
  // 2026-12-16 起空的：享富足乙型原本擋在這裡（費用表與說明書範例用的級距不一致），查條款後改成依條款算，見 EXAMPLE_NOTES
  const HOLDS = {};
  // 說明書範例跟條款費用表對不上、試算依條款的商品：說明放進試算的備註（圓框 i）
  const LOAD_EXAMPLE_NOTE = "說明書範例寫保費費用率 1.5%，但表裡的數字是照 2.5% 算的，跟條款與說明書的費用表（美元 34,000 以上、未達 67,000 適用 1.5%）對不上；試算依條款用 1.5%，所以結果會比說明書範例高";
  const EXAMPLE_NOTES = { "法商法國巴黎人壽享富足外幣變額年金保險(乙型)": { load: LOAD_EXAMPLE_NOTE }, "法商法國巴黎人壽享富足外幣變額萬能壽險": { load: LOAD_EXAMPLE_NOTE } };
  /** createMarket() 的參數：瀏覽器（js/api.js）與伺服器（api/_agent/position.js）共用，兩邊的市場才會一樣。d：REAL_DATA；fields：data/compare-fields.json；fees：data/positioning-fees.json */
  const marketInputs = (d, fields, fees) => ({ products: (d && d.products) || [], fields, fees, meta: d && d.meta, shelf: d && d.shelf, fx: fxFrom((((d && d.market) || {}).macro || {}).series) });
  /** 草稿狀態的指紋（不是加密用）：{ type, base_id, patch, scenario } 的鍵排序後算兩組 FNV-1a，共 12 碼。提議卡用它判斷提議之後草稿有沒有被改過（F97） */
  const stable = (x) => (Array.isArray(x) ? `[${x.map(stable).join(",")}]` : x && typeof x === "object" ? `{${Object.keys(x).filter((k) => x[k] !== undefined).sort().map((k) => JSON.stringify(k) + ":" + stable(x[k])).join(",")}}` : JSON.stringify(x === undefined ? null : x));
  function stateHash(st) {
    const s = stable({ type: st.type || null, base_id: st.base_id || null, patch: st.patch || {}, scenario: st.scenario || {} }); let a = 0x811c9dc5, b = 0x01000193 ^ s.length;
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193) >>> 0; b = Math.imul(b ^ c, 0x5bd1e995) >>> 0; }
    return (a.toString(16).padStart(8, "0") + b.toString(16).padStart(8, "0")).slice(0, 12);
  }
  function createMarket(o) {
    const meta = o.meta || {}, ctx = { fields: o.fields || {}, fees: o.fees || {}, shelf: (o.shelf && o.shelf.banks) || [], shelfAsOf: o.shelf && o.shelf.as_of, today: meta.today || new Date().toISOString().slice(0, 10), holds: {} }, holds = o.holds || HOLDS;
    const inv = (o.products || []).filter((p) => p.line === "inv"); for (const p of inv) if (holds[p.name]) ctx.holds[p.id] = holds[p.name];
    const records = inv.map((p) => Object.assign(toRecord(p, ctx), { discontinued: p.status === "停售" })), { list, dropped } = buildSeries(records, ctx);
    return { records, series: list, byId: new Map(records.map((r) => [r.id, r])), excluded: dropped, unknown_status: list.filter((s) => s.status === "S3").map((s) => ({ series_id: s.series_id, name: s.name, latest_approval_date: s.latest_approval_date })),
      merge_candidates: mergeCandidates(list), companies: uniq(list.map((s) => s.company)), unlisted: uniq(ctx.shelf.flatMap((b) => b.items || []).filter((i) => /變額/.test(i.product) && !list.some((s) => s.company === i.co)).map((i) => i.insurer || i.co)), as_of: meta.today || null, fx: o.fx || null,
      own_all: (o.products || []).filter((p) => p.co === SELF).map((p) => ({ id: p.id, line: p.line, currencies: String(p.cur || "").split(/[／/,、\s]+/).filter(Boolean) })) };   // 本公司全部人身保險商品（各險種），R47「第一張外幣保單」用
  }

  // ---------- 費用試算 ----------
  const FEE_NAMES = { premium_load_tiers: "保費費用率", acct_fee_by_year: "帳戶管理費", maint_fee: "保單維護費", surrender_by_year: "解約費用", premium: "保費", fx: "匯率" };
  /** 文件沒寫、但說明書 0% 範例證明沒收的費用（tools/build_positioning.mjs zeroByExample()）：只有這些可以當 0 */
  const ZERO_NAMES = { load: "保費費用率", acct: "帳戶管理費", maint: "保單維護費" }, ZERO_NOTE = "：條款沒寫，用說明書 0% 報酬的範例驗算確認沒有收";
  const tierAt = (t, P) => t.filter(([min]) => P >= min).pop()[1];
  const flat = (v) => ({ tiers: { [ALL]: [[0, v]] } });
  /** 費用表 → js/position-cost.js 的輸入，或 { missing }。fees：data/positioning-fees.json 的格式；sur：逐年解約費率 */
  function feeInput(fees, sur, premium, cur, hold) {
    const missing = [], zero = (fees.example_zero || {}).keys || [], load = fees.load || (zero.includes("load") && flat(0)), acct = fees.acct || (zero.includes("acct") && flat(Array(10).fill(0))), maint = fees.maint || (zero.includes("maint") && { amount: { [ALL]: 0 }, waive: {}, from_year: 1, to_year: null });
    const lt = load && byCur(load.tiers, cur), at = acct && byCur(acct.tiers, cur), amt = maint ? byCur(maint.amount, cur) : null;
    if (!lt || (hold && hold.premium_load_tiers)) missing.push("premium_load_tiers"); if (!at) missing.push("acct_fee_by_year"); if (amt == null) missing.push("maint_fee"); if (!sur) missing.push("surrender_by_year");
    if (missing.length) return { missing };
    const st = maint.step && maint.step[cur], fee = premium >= (byCur(maint.waive || {}, cur) ?? Infinity) ? 0 : st && premium >= st[0] ? st[1] : amt;
    const notes = [zero.length && `${zero.map((k) => ZERO_NAMES[k]).join("、")}${ZERO_NOTE}`, load.note, acct.note, maint.note, fees.bonus && fees.bonus.note, load.target && "目標保費型：整筆當目標保費、用第 1 年的費率"].filter(Boolean), items = (fees.bonus && fees.bonus.items) || [];
    if (!fees.bonus) notes.push("加值給付沒有載明費率，未計入");
    return { notes, input: { premium, load_pct: tierAt(lt, premium), load_installments: load.installments || 1, acct_by_year: tierAt(at, premium), surrender_by_year: sur, fixed_by_year: Array.from({ length: 10 }, (_, y) => (y + 1 >= (maint.from_year || 1) && (!maint.to_year || y < maint.to_year) ? fee : 0)),
      bonus: items.filter((b) => b.type !== "fixed" || byCur(b.tiers, cur)).map((b) => (b.type === "fixed" ? Object.assign({}, b, { tiers: byCur(b.tiers, cur) }) : b)) } };
  }
  const fmt = (n) => Math.round(n).toLocaleString("en-US");
  /** 試算條件（F124，使用者在商品開發分頁自己填）：r 帳戶年毛報酬（0.03 是 3%，-50%～50%）、hold 持有幾年後解約（1～10）；沒給用 CONFIG.riy */
  const rateOf = (sc) => { const r = sc && sc.r != null && sc.r !== "" ? +sc.r : NaN; return Number.isFinite(r) && r >= -0.5 && r <= 0.5 ? r : CONFIG.riy.r; };
  const holdOf = (sc) => { const n = sc && sc.hold != null && sc.hold !== "" ? +sc.hold : NaN; return Number.isInteger(n) && n >= 1 && n <= 10 ? n : CONFIG.riy.N; };
  /** 一張商品或草稿的試算。x：{ fees, surrender, currencies, hold, page 出處 }；scenario：{ premium, currency, fx, r, hold, curve? }（curve：要算的持有年數，1～10；商品頁的逐年曲線用，F163；沒給就是 1／3／5／10 年加 hold） */
  function costOf(x, scenario) {
    const sc = scenario || {}, from = sc.currency || "TWD", no = (keys) => ({ computable: false, missing: keys, missing_labels: keys.map((k) => FEE_NAMES[k]) });
    if (!(sc.premium > 0)) return no(["premium"]);
    const curs = (x.currencies || []).filter((c) => c !== FX_UNSPECIFIED), cur = curs.includes(from) ? from : curs.includes("USD") ? "USD" : curs[0]; if (!cur) return no(["fx"]);
    const premium = convert(sc.premium, from, cur, sc.fx); if (premium == null) return no(["fx"]);
    const inp = feeInput(x.fees || {}, x.surrender, premium, cur, x.hold); if (inp.missing) return no(inp.missing);
    const c = CONFIG.riy, r = rateOf(sc), N = holdOf(sc), curve = Array.isArray(sc.curve) && sc.curve.length ? [...new Set([...sc.curve, N])] : [...c.curve, N], res = COST().cost(inp.input, { r, N: c.N, curve }), conv = cur === from ? "" : `（${from} ${fmt(sc.premium)} 依 ${sc.fx.as_of} 匯率換算，${sc.fx.source}）`;
    const out = { computable: true, currency: cur, premium: round(premium, 2), r, hold: N, riy: res.riy, cost_amount: res.cost_amount, cost_ratio: res.cost_ratio, lapsed: res.lapsed, protection_riy: null, notes: inp.notes,
      label: `${r === CONFIG.riy.r && N === CONFIG.riy.N ? "標準化試算" : "試算"}：躉繳 ${cur} ${fmt(premium)}${conv}、帳戶毛報酬 ${round(r * 100, 4)}%、持有 ${N} 年於第 ${N} 保單年度末解約；依${x.as_of ? " " + x.as_of + " " : ""}條款費用表；不含投資標的淨值內含費用（含類全委帳戶管理費）、保險成本、身故保證費用、匯率變動；非保險公司提供之試算數據。`,
      inputs_used: ["load", "acct", "maint", "bonus"].filter((k) => (x.fees || {})[k]).map((k) => ({ key: k, doc: x.fees[k].doc || null, page: x.fees[k].page || null })) };
    if (res.lapsed) out.notes = out.notes.concat(`於第 ${res.lapsed.month} 月因費用扣抵失效`);
    if (x.product_type && x.product_type !== "VA") out.protection_riy_missing = "保險成本表只收了部分年齡，不能逐年計算";
    if (c.enable_r2_sensitivity) out.sensitivity_r2 = COST().cost(inp.input, { r: 0.02, N: c.N, curve: [...c.curve, N] }).riy;
    return out;
  }
  /** 帳戶價值 ÷ 已繳保費的試算（比較表側邊面板，F134）：躉繳 premium、帳戶毛報酬 r、第 year 保單年度末的帳戶價值；跟 costOf 同一套費用表。
   *  說明書範例印的值才是比較表上的值（R21）；這裡是使用者自己改條件的試算，畫面標「模擬」（R20）。不含身故保證費用、保險成本（依年齡性別，網站不算）。 */
  function avRatioOf(x, scenario) {
    const sc = scenario || {}, from = sc.currency || "TWD", no = (keys) => ({ computable: false, missing: keys, missing_labels: keys.map((k) => FEE_NAMES[k] || k) });
    if (!(sc.premium > 0)) return no(["premium"]);
    const curs = (x.currencies || []).filter((c) => c !== FX_UNSPECIFIED), cur = curs.includes(from) ? from : curs.includes("USD") ? "USD" : curs[0]; if (!cur) return no(["fx"]);
    const premium = convert(sc.premium, from, cur, sc.fx); if (premium == null) return no(["fx"]);
    const inp = feeInput(x.fees || {}, x.surrender, premium, cur, x.hold); if (inp.missing) return Object.assign(no(inp.missing), { why: Object.values(x.hold || {}).filter((v) => typeof v === "string") });
    const n = Math.round(+sc.year), year = Number.isFinite(n) ? Math.min(Math.max(n, 1), COST().MAX_YEARS) : 5, r = rateOf(sc), s = COST().simulate(inp.input, { r, N: year });
    const conv = cur === from ? "" : `（${from} ${fmt(sc.premium)} 依 ${sc.fx.as_of} 匯率換算，${sc.fx.source}）`;
    const label = `試算：躉繳 ${cur} ${fmt(premium)}${conv}、帳戶毛報酬 ${round(r * 100, 4)}%、第 ${year} 保單年度末的帳戶價值 ÷ 已繳保費；依${x.as_of ? " " + x.as_of + " " : ""}條款費用表；不含投資標的淨值內含費用（含類全委帳戶管理費）、保險成本、身故保證費用、匯率變動；非保險公司提供之試算數據。`;
    if (s.lapsed) return { computable: true, currency: cur, premium: round(premium, 2), r, year, av: 0, ratio: 0, lapsed: s.lapsed, label, notes: inp.notes };
    const av = s.av[year]; return { computable: true, currency: cur, premium: round(premium, 2), r, year, av: round(av, 2), ratio: round(av / premium, 6), lapsed: null, label, notes: inp.notes };
  }
  const recordAv = (r, sc) => avRatioOf({ fees: r.fees, surrender: val(r.cells.surrender_by_year), currencies: val(r.cells.currencies), hold: r.hold, as_of: r.as_of }, sc);
  const recordCost = (r, sc) => costOf({ fees: r.fees, surrender: val(r.cells.surrender_by_year), currencies: val(r.cells.currencies), hold: r.hold, as_of: r.as_of, product_type: r.product_type }, sc);

  // ---------- 統計 ----------
  const EPS = 1e-9, cmp = (a, b) => (Math.abs(a - b) <= EPS ? 0 : a < b ? -1 : 1);
  /** Hyndman–Fan type 7 分位數（跟 Excel PERCENTILE.INC、R 預設一樣） */
  function quantile(xs, p) { const s = xs.slice().sort((a, b) => a - b); if (!s.length) return null; const h = (s.length - 1) * p, i = Math.floor(h); return s[i] + (h - i) * ((s[i + 1] ?? s[i]) - s[i]); }
  /** 三段式與中位秩百分位：below 比草稿低、equal 相同、above 比草稿高 */
  function threeWay(xs, x) { const n = xs.length, below = xs.filter((v) => cmp(v, x) < 0).length, equal = xs.filter((v) => cmp(v, x) === 0).length, above = n - below - equal; return { below, equal, above, pr: n ? (below + 0.5 * equal) / n : null }; }
  const effectiveCompanies = (counts) => { const n = sum(counts); return n ? 1 / sum(counts.map((c) => (c / n) ** 2)) : 0; };
  /** 有無類欄位的上下界：未知全當沒有、全當有、只看已知 */
  function bounds(yes, no, unknown) { const n = yes + no + unknown; return n ? { low: yes / n, high: (yes + unknown) / n, known_only: yes + no ? yes / (yes + no) : null, unreliable: (unknown / n) * 100 > CONFIG.missing_band_alert_pp } : null; }
  const countBy = (xs, f) => { const o = {}; for (const x of xs) o[f(x)] = (o[f(x)] || 0) + 1; return o; };

  /** 一組系列的共同資訊：件數、公司數、有效公司數、缺值集中在哪家 */
  function population(rows) {
    const ok = rows.filter((r) => r.v !== undefined), cos = countBy(ok, (r) => r.s.company), n_eff = effectiveCompanies(Object.values(cos)), notes = [];
    if (ok.length && Object.keys(cos).length < 3) notes.push("結論代表這幾家公司的設計慣例，不是市場");
    return { n: rows.length, n_known: ok.length, coverage: rows.length ? ok.length / rows.length : 0, n_companies: Object.keys(cos).length, n_eff: round(n_eff, 2), missing_by_company: countBy(rows.filter((r) => r.v === undefined), (r) => r.s.company), notes };
  }
  function numericStat(rows, x) {
    const base = population(rows), ok = rows.filter((r) => r.v !== undefined), xs = ok.map((r) => r.v), n = xs.length, [t1, t2, t3] = CONFIG.min_n_tiers, out = Object.assign({ kind: "number", tier: n < t1 ? 0 : n < t2 ? 1 : n < t3 ? 2 : 3 }, base); if (!n) return out;
    if (n < t2) out.values = ok.map((r) => ({ company: r.s.company, name: r.s.name, value: r.v })).sort((a, b) => a.value - b.value);
    if (n >= t1) { out.min = Math.min(...xs); out.median = quantile(xs, 0.5); out.max = Math.max(...xs); }
    if (n >= t3) { out.q1 = quantile(xs, 0.25); out.q3 = quantile(xs, 0.75); }
    if (n < t2) { if (x != null) { const p = threeWay(xs, x); out.position_few = { below: p.below, equal: p.equal, above: p.above }; } return out; }   // 系列太少：只給三個計數畫長條，不排名次
    out.zero_share = xs.filter((v) => cmp(v, 0) === 0).length / n;
    const per = {}; for (const r of ok) (per[r.s.company] = per[r.s.company] || []).push(r.v); out.company_medians = Object.fromEntries(Object.entries(per).map(([c, v]) => [c, quantile(v, 0.5)]));
    if (x == null) return out;
    const p = threeWay(xs, x), un = rows.length - n, byCo = Object.values(per).map((v) => threeWay(v, x).pr), w = sum(byCo) / byCo.length;
    out.position = Object.assign(p, { below_pct: p.below / n, equal_pct: p.equal / n, above_pct: p.above / n, rank_from: p.below + 1, rank_to: p.below + Math.max(p.equal, 1), pr_low: p.below / rows.length, pr_high: (p.below + p.equal + un) / rows.length, pr_company_weighted: w, company_weight_alert: Math.abs(w - p.pr) * 100 > CONFIG.company_weight_alert_pp });
    if (out.position.company_weight_alert) out.notes = out.notes.concat("每家公司權重相同時，位置會差很多");
    return out;
  }
  function binaryStat(rows, x) {
    const yes = rows.filter((r) => r.v === true).length, no = rows.filter((r) => r.v === false).length, unknown = rows.length - yes - no, b = bounds(yes, no, unknown), out = Object.assign({ kind: "binary", yes, no, unknown }, population(rows), b);
    if (b && b.unreliable) out.notes = out.notes.concat("沒載明的太多，這一欄的結論不可靠"); if (x != null) out.draft = x; return out;
  }
  const categoryStat = (rows, x) => Object.assign({ kind: "category", counts: countBy(rows.filter((r) => r.v !== undefined), (r) => r.v) }, population(rows), x != null && { draft: x });
  function setStat(rows, x) {
    const ok = rows.filter((r) => r.v !== undefined), items = {}; for (const r of ok) for (const v of r.v) items[v] = (items[v] || 0) + 1;
    return Object.assign({ kind: "set", items, same_set: x ? ok.filter((r) => r.v.length === x.length && r.v.every((v) => x.includes(v))).length : null }, population(rows), x && { draft: x });
  }

  // ---------- 欄位 ----------
  // get(side)：草稿或一個系列的代表 → 數字／true｜false／文字／陣列；不知道回 undefined。only：只適用的險種；cur：金額，只跟同幣別比
  const num = (k) => (u) => { const v = amount(u.cells[k]); return v == null ? undefined : v; }, has = (k) => (u) => (!known(u.cells[k]) ? undefined : u.cells[k].state === "value"), cat = (k) => (u) => val(u.cells[k]) ?? undefined, money = (k) => (u) => { const c = u.cells[k]; if (!known(c)) return undefined; if (c.state === "none") return 0; const v = byCur(c.value, u.currency); return v == null ? undefined : v; };
  const riy = (N) => (u) => (u.cost && u.cost.computable && u.cost.riy ? round(u.cost.riy[N === "hold" ? u.cost.hold || CONFIG.riy.N : N], 12) : undefined);
  const FIELDS = [
    { key: "riy10", label: "每年持有成本（持有 10 年後解約）", kind: "number", unit: "ratio", better: "lower_is_better", group: "cost", get: riy("hold") },   // 鍵名不改（R4）：值是使用者填的持有年數那一年（F124，預設 10）
    { key: "riy1", label: "每年持有成本（持有 1 年後解約）", kind: "number", unit: "ratio", better: "lower_is_better", group: "cost", get: riy(1) },
    { key: "front_load_max", label: "保費費用率（最高一級）", kind: "number", unit: "%", better: "lower_is_better", group: "cost", get: num("front_load_max") },
    { key: "acct_fee_total", label: "帳戶管理費（10 年合計）", kind: "number", unit: "%", better: "lower_is_better", group: "cost", get: num("acct_fee_total") },
    { key: "surrender_y1", label: "解約費用率（逐年）", kind: "number", unit: "%", better: "lower_is_better", group: "cost", get: num("surrender_y1") },
    { key: "surrender_years", label: "解約費用收幾年", kind: "number", unit: "年", better: "lower_is_better", group: "cost", get: num("surrender_years") },
    { key: "maint_fee", label: "保單維護費（每月）", kind: "number", unit: "money", better: "lower_is_better", cur: true, get: money("maint_fee") },
    { key: "bonus", label: "加值給付", kind: "binary", group: "guarantee", get: has("bonus") },
    { key: "gmdb_va", label: "最低身故保證", kind: "binary", only: ["VA"], group: "guarantee", get: has("gmdb_va") },
    { key: "vul_paid_minus_withdrawn_floor", label: "身故給付不低於已繳保費扣提領", kind: "binary", only: ["VUL", "VL"], group: "guarantee", get: has("vul_paid_minus_withdrawn_floor") },
    { key: "db_types", label: "身故給付型態", kind: "set", only: ["VUL", "VL"], group: "guarantee", get: cat("db_types") },
    { key: "currencies", label: "計價幣別", kind: "set", group: "currency", get: (u) => { const v = val(u.cells.currencies); return !v || v.includes(FX_UNSPECIFIED) ? undefined : v; } },
    { key: "premium_mode", label: "繳費方式", kind: "category", group: "other", names: MODE_NAMES, get: cat("premium_mode") },
    { key: "load_structure", label: "費用型態", kind: "category", group: "other", names: LOAD_NAMES, get: cat("load_structure") },
    { key: "min_premium", label: "最低保費", kind: "number", unit: "money", better: "lower_is_better", cur: true, group: "other", get: money("min_premium") },
    { key: "loan_ratio", label: "保單借款成數", kind: "number", unit: "%", better: "higher_is_better", group: "other", get: num("loan_ratio") },
    { key: "free_switches", label: "每年免費轉換次數", kind: "number", unit: "次", better: "higher_is_better", get: num("free_switches") },
    { key: "annuity_start_year", label: "最早第幾週年開始領年金", kind: "number", unit: "年", better: "lower_is_better", only: ["VA"], get: num("annuity_start_year") },
    { key: "coverage_end_age", label: "保險期間到幾歲", kind: "number", unit: "歲", better: "higher_is_better", only: ["VUL", "VL"], get: num("coverage_end_age") },
    { key: "issue_age_max", label: "最高投保年齡", kind: "number", unit: "歲", better: "higher_is_better", get: num("issue_age_max") },
  ];
  const fieldsFor = (type) => FIELDS.filter((f) => !f.only || f.only.includes(type));
  const NOT_COMPARED = [{ key: "fund_payout_rate", label: "投資標的撥回率", reason: "沒有投資標的資料，不在比較範圍" }, { key: "has_stop_profit", label: "停利機制", reason: "停用：條款裡沒有契約層的停利條件" }];

  // ---------- 單位（草稿、系列代表） ----------
  /** 系列代表：先找跟草稿同幣別的，再找最近核備的；費用用第一張算得出來的 */
  function unitOf(s, sc, cur) {
    const rank = (r) => ((val(r.cells.currencies) || []).includes(cur) ? 0 : 1), rs = s.records.slice().sort((a, b) => rank(a) - rank(b)), costs = rs.map((r) => recordCost(r, sc)), k = Math.max(0, costs.findIndex((c) => c.computable)), rep = rs[0];
    const cells = Object.assign({}, rep.cells, { currencies: s.currencies.length ? value(s.currencies) : unstated() });
    return { id: rep.id, s, cells, fees: rep.fees, src: rep.src, cost: costs[k], cost_id: rs[k].id, currency: rank(rep) === 0 ? cur : null, product_type: s.product_type };
  }
  const recordUnit = (r, sc) => ({ id: r.id, s: { company: r.company, name: r.name, series_id: [r.company, r.product_type, r.stem].join("|") }, cells: r.cells, cost: recordCost(r, sc), currency: (val(r.cells.currencies) || [])[0], product_type: r.product_type });

  // ---------- 草稿 ----------
  const clone = (x) => JSON.parse(JSON.stringify(x));
  /** 以一張商品為起點的草稿。fees 的格式同 data/positioning-fees.json */
  function draftFrom(market, id) {
    const r = market.byId.get(id); if (!r) throw { code: "not_found", message: "找不到商品 " + id };
    return { base_id: id, product_type: r.product_type, cells: clone(r.cells), fees: clone(r.fees), hold: clone(r.hold), as_of: r.as_of, rules: clone(r.rules) };
  }
  const blankDraft = (type) => ({ base_id: null, product_type: type, cells: Object.fromEntries([...fieldsFor(type).filter((f) => !/^riy/.test(f.key)).map((f) => [f.key, unstated("草稿沒填")]), ["surrender_by_year", unstated("草稿沒填")]]), fees: {}, hold: {}, as_of: null, rules: {} });
  /** patch 的鍵 → 畫面上的哪一列（AI 改過的格子要標記在那一列，F98） */
  const PATCH_ROW = { premium_load_pct: "front_load_max", premium_load_tiers: "front_load_max", acct_fee_by_year: "acct_fee_total", surrender_by_year: "surrender_y1", maint_fee_waiver: "maint_fee" };
  const DERIVED = ["riy1", "riy10", "load_structure", "front_load_max", "acct_fee_total", "surrender_y1", "surrender_years", "surrender_sum"];
  /** 改草稿的規格，回傳新的草稿（不動原本的）。patch 的鍵：
   *   premium_load_pct 數字、premium_load_tiers {幣別:[[保費下限, %]]}、acct_fee_by_year [10 年]、surrender_by_year [10 年]、maint_fee 數字或 {幣別: 金額}、maint_fee_waiver {幣別: 門檻}、
   *   bonus []（沒有）、true（有，但還沒定費率，不計入費用）或 [{ type, from（第幾保單週年日起給）, to, rate }]、gmdb_va／vul_paid_minus_withdrawn_floor true｜false、其他欄位直接給值；null ＝ 沒填。rules：{ 只給法規檢核用的資料，鍵見 PositionRules.INPUTS } */
  function applyPatch(draft, patch) {
    const d = clone(draft), set = (k, v) => { d.cells[k] = v == null ? unstated("草稿沒填") : v === false || v === 0 || (Array.isArray(v) && !v.length) ? none() : value(v === true ? "有" : v); }, ten = (a) => Array.from({ length: 10 }, (_, i) => a[i] || 0), unzero = (k) => { const z = d.fees.example_zero; if (z) z.keys = z.keys.filter((x) => x !== k); };
    for (const [k, v] of Object.entries(patch || {})) {
      if (k === "premium_load_pct" || k === "premium_load_tiers") {
        delete d.hold.premium_load_tiers; const t = v == null ? null : k === "premium_load_pct" ? { [ALL]: [[0, v]] } : v;
        if (t) d.fees.load = { tiers: t, installments: 1 }; else delete d.fees.load; unzero("load"); set("front_load_max", t ? Math.max(...Object.values(t).map((x) => x[0][1])) : null);
      } else if (k === "acct_fee_by_year") { if (v) d.fees.acct = flat(ten(v)); else delete d.fees.acct; unzero("acct"); d.cells.acct_by_year = v ? value(ten(v)) : unstated("草稿沒填"); set("acct_fee_total", v ? round(sum(ten(v)) * 12, 6) : null); }
      else if (k === "surrender_by_year") { const r = v && ten(v); d.cells.surrender_by_year = r ? value(r) : unstated("草稿沒填"); set("surrender_y1", r ? r[0] : null); set("surrender_years", r ? r.map((x) => x > 0).lastIndexOf(true) + 1 : null); set("surrender_sum", r ? round(sum(r), 6) : null); }
      else if (k === "maint_fee") { const a = v == null ? null : typeof v === "number" ? { [ALL]: v } : v; if (a) d.fees.maint = Object.assign({ waive: {}, from_year: 1, to_year: null }, d.fees.maint, { amount: a }); else delete d.fees.maint; unzero("maint"); if (d.fees.maint) delete d.fees.maint.step; d.cells.maint_fee = !a ? unstated("草稿沒填") : Object.values(a).some((x) => x > 0) ? value(a) : none(); }
      else if (k === "maint_fee_waiver") { if (d.fees.maint) d.fees.maint.waive = v || {}; }
      else if (k === "bonus") { if (Array.isArray(v)) d.fees.bonus = { items: v }; else delete d.fees.bonus; set("bonus", v == null ? null : v === true || v.length ? "有" : false); }
      else if (k === "min_premium") d.cells.min_premium = v == null ? unstated("草稿沒填") : value(typeof v === "number" ? { [ALL]: v } : v);
      else if (k === "rules") { const no = Object.keys(v || {}).find((x) => RULES() && !(x in RULES().INPUTS)); if (no) throw { code: "bad_patch", message: "沒有這個法規資料：" + no }; d.rules = Object.assign({}, d.rules, v); }
      else if (k === "product_type" || k === "base_id") throw { code: "bad_patch", message: "換險種或起點要重新開一份草稿" };
      else if (DERIVED.includes(k)) throw { code: "bad_patch", message: `「${k}」是算出來的，請改 premium_load_pct、acct_fee_by_year 或 surrender_by_year` };
      else if (d.cells[k] || FIELDS.some((f) => f.key === k) || ["currencies", "payout_method", "annuity_default_age", "annuity_change_days", "withdrawal_min", "withdrawal_remain", "loan_notice_pct", "topup_min", "gmdb_fee"].includes(k)) set(k, v);
      else throw { code: "bad_patch", message: "沒有這個欄位：" + k };
    }
    d.cells.load_structure = structureCell({ cells: d.cells, fees: d.fees });
    return d;
  }
  function draftUnit(d, sc) {
    const from = sc.currency || "TWD", set = val(d.cells.currencies) || [], curs = set.length ? set : [from];   // 還沒填幣別的草稿，先照保費的幣別算
    return { id: "draft", s: { company: SELF, name: "草稿" }, cells: d.cells, fees: d.fees, cost: costOf({ fees: d.fees, surrender: val(d.cells.surrender_by_year), currencies: curs, hold: d.hold, as_of: d.as_of, product_type: d.product_type }, sc), currency: curs.includes(from) ? from : curs.includes("USD") ? "USD" : curs[0] || null, product_type: d.product_type };
  }

  // ---------- 相似度（改良 Gower） ----------
  const jaccard = (a, b) => { const u = uniq(a.concat(b)).length; return u ? 1 - a.filter((x) => b.includes(x)).length / u : 0; };
  /** 在母體裡的中位秩位置函數：先排序，查一次是 O(log n) */
  function midRank(xs) { const s = xs.slice().sort((a, b) => a - b), n = s.length, at = (x, hi) => { let lo = 0, r = n; while (lo < r) { const m = (lo + r) >> 1; if (hi ? s[m] <= x + EPS : s[m] < x - EPS) lo = m + 1; else r = m; } return lo; }; return (x) => (n ? (at(x, false) + at(x, true)) / 2 / n : 0); }
  /** 準備一組單位的比較器：distance(a, b) → { d, coverage, parts } */
  function gower(units, type, o = {}) {
    const defs = fieldsFor(type).filter((f) => f.group && !(o.skip || []).includes(f.key)), gw = o.weights || CONFIG.group_weights, per = countBy(defs, (f) => f.group);
    const prep = defs.map((f) => ({ f, w: (gw[f.group] || 0) / per[f.group], F: f.kind === "number" ? (f.cur ? Object.fromEntries(uniq(units.map((u) => u.currency)).map((c) => [c, midRank(units.filter((u) => u.currency === c).map(f.get).filter((v) => v !== undefined))])) : midRank(units.map(f.get).filter((v) => v !== undefined))) : null }));
    const total = sum(prep.map((p) => p.w)), memo = new Map(), vals = (u) => { let v = memo.get(u); if (!v) memo.set(u, (v = prep.map(({ f, F }) => { const x = f.get(u); return x === undefined ? undefined : f.kind !== "number" ? x : f.cur ? (F[u.currency] ? F[u.currency](x) : undefined) : F(x); }))); return v; };
    return (a, b) => {
      const va = vals(a), vb = vals(b), parts = []; let used = 0, acc = 0;
      prep.forEach(({ f, w }, i) => {
        if (va[i] === undefined || vb[i] === undefined || (f.cur && (!a.currency || a.currency !== b.currency))) return;
        const d = f.kind === "number" ? Math.abs(va[i] - vb[i]) : f.kind === "set" ? jaccard(va[i], vb[i]) : va[i] === vb[i] ? 0 : 1; used += w; acc += w * d; parts.push({ key: f.key, label: f.label, w, d });
      });
      return { d: used ? acc / used : null, coverage: total ? used / total : 0, parts: parts.map((p) => ({ key: p.key, label: p.label, distance: round(p.d, 6), contribution: round((p.w * p.d) / (used || 1), 6) })).sort((x, y) => y.contribution - x.contribution) };
    };
  }
  function nearest(unit, units, type, o = {}) {
    const dist = gower(units, type, o), all = units.map((u) => Object.assign({ u }, dist(unit, u))).filter((x) => x.d != null), ok = all.filter((x) => x.coverage >= CONFIG.gower_min_coverage - EPS).sort((a, b) => a.d - b.d || a.u.id.localeCompare(b.u.id));
    return { list: ok.slice(0, o.k || CONFIG.nearest).map((x) => ({ id: x.u.id, series_id: x.u.s.series_id, company: x.u.s.company, name: x.u.s.name, distance: round(x.d, 6), coverage: round(x.coverage, 4), parts: x.parts, not_compared: fieldsFor(type).filter((f) => f.group && !(o.skip || []).includes(f.key) && !x.parts.some((p) => p.key === f.key)).map((f) => f.key) })), weights: o.weights || CONFIG.group_weights, skipped_low_coverage: all.length - ok.length };
  }

  /** 一欄（草稿或競品）給畫面用的內容：每格 { v, state, text 條款原本的寫法, note, source }，加上逐年的費用率與標準化試算 */
  function sideOf(u, src) {
    const cells = {}, l = u.cells, load = Object.values((u.fees && u.fees.load && u.fees.load.tiers) || {}).flatMap((t) => t.map((x) => x[1]));
    for (const f of fieldsFor(u.product_type)) { if (/^riy/.test(f.key)) continue; const c = l[f.key], x = f.get(u); if (f.cur) { cells[f.key] = { v: x === undefined ? null : x, state: known(c) ? c.state : "unstated", money: val(c), note: (c && c.note) || null, source: (c && c.source) || null }; continue; } cells[f.key] = { v: x === undefined ? null : x, state: x === undefined ? "unstated" : c ? c.state : "value", text: c && known(c) && typeof c.value === "string" && f.kind === "binary" && c.value !== "有" ? c.value : null, note: (c && c.note) || null, source: (c && c.source) || null }; }
    const years10 = (k, zeroKey) => val(l[k]) || (known(l[zeroKey]) && l[zeroKey].state === "none" ? Array(10).fill(0) : null);
    return { id: u.id, company: u.s.company, name: u.s.name, series_id: u.s.series_id || null, src: src || null, currency: u.currency, cells, cost: u.cost, load_range: load.length ? [Math.min(...load), Math.max(...load)] : null, acct_by_year: years10("acct_by_year", "acct_fee_total"), surrender_by_year: years10("surrender_by_year", "surrender_y1") };
  }

  // ---------- 整合 ----------
  /** 篩選：status 寬／嚴口徑、channel 某家銀行、currency 有某幣別、recent 近幾年核備、load_structure 費用型態、include_vl（VUL 草稿也看 VL）、one_per_company 每家一代表 */
  function scopeOf(market, type, f = {}) {
    const st = f.status || CONFIG.status_scope, types = type === "VUL" && f.include_vl ? ["VUL", "VL"] : [type];
    let l = market.series.filter((s) => types.includes(s.product_type) && st.includes(s.status) && (!f.channel || s.channels.includes(f.channel)) && (!f.currency || s.currencies.includes(f.currency)) && (!f.load_structure || s.load_structure === f.load_structure) && (!f.recent || (s.latest_approval_date && years(market.as_of, s.latest_approval_date) <= f.recent)));
    if (f.one_per_company) { const seen = new Set(); l = l.slice().sort((a, b) => String(b.latest_approval_date).localeCompare(String(a.latest_approval_date))).filter((s) => !seen.has(s.company) && seen.add(s.company)); }
    return l;
  }
  function statOf(f, units, me) {
    const x = f.get(me), same = f.cur ? units.filter((u) => me.currency && u.currency === me.currency) : units, rows = same.map((u) => ({ s: u.s, v: f.get(u) }));
    return f.kind === "number" ? numericStat(rows, x) : f.kind === "binary" ? binaryStat(rows, x) : f.kind === "set" ? setStat(rows, x) : categoryStat(rows, x);
  }
  /** 草稿 vs 市場。scenario：{ premium 躉繳保費（沒給就不試算）, currency, fx（預設用市場帶的匯率）, filters, age, sum_insured, account_value（法規檢核用）} */
  function evaluate(market, draft, scenario = {}) {
    const sc = Object.assign({ currency: "TWD", fx: market.fx }, scenario), me = draftUnit(draft, sc), base = draft.base_id && market.byId.get(draft.base_id), baseKey = base && [base.company, base.product_type, base.stem].join("|");
    const units = scopeOf(market, draft.product_type, sc.filters).filter((s) => s.series_id !== baseKey).map((s) => unitOf(s, sc, me.currency)), peers = units.filter((u) => !u.s.is_own);
    const similar = nearest(me, sc.include_own ? units : peers, draft.product_type), byU = new Map(units.map((u) => [u.id, u])); for (const x of similar.list) { const u = byU.get(x.id); x.side = sideOf(u, u.src); }
    const N = holdOf(sc), fields = fieldsFor(draft.product_type).map((f) => { const x = f.get(me), c = draft.cells[f.key]; return { key: f.key, label: f.key === "riy10" ? `每年持有成本（持有 ${N} 年後解約）` : f.label, kind: f.kind, unit: f.unit === "money" ? me.currency : f.unit || null, better: f.better || null, names: f.names || null, draft: x === undefined ? null : x, draft_state: x === undefined ? "unstated" : c ? c.state : "value", note: (c && c.note) || null, peers: statOf(f, peers, me), all: statOf(f, units, me) }; });
    return {
      product_type: draft.product_type, type_name: TYPES[draft.product_type], base_id: draft.base_id, as_of: market.as_of, main_scope: "peers",
      market: { all: units.length, peers: peers.length, companies: uniq(units.map((u) => u.s.company)), records: sum(units.map((u) => u.s.record_ids.length)), status: countBy(units, (u) => u.s.status), coverage_note: `已收錄 ${market.companies.length} 家公司`, not_collected: market.unlisted, cost_computable: { all: units.filter((u) => u.cost.computable).length, peers: peers.filter((u) => u.cost.computable).length } },
      cost: me.cost, side: sideOf(me), fields, not_compared: NOT_COMPARED, similar, rules: RULES() ? RULES().check(draft, sc, { own: market.series.filter((s) => s.is_own), own_all: market.own_all }) : null,
    };
  }
  /** 改一個規格看影響：改前、改後各算一次，只留有變的 */
  function impact(market, before, after, scenario) {
    const a = evaluate(market, before, scenario), b = evaluate(market, after, scenario), same = (x, y) => JSON.stringify(x) === JSON.stringify(y), pos = (f) => (f.peers.position ? f.peers.position.pr : null);
    const fields = b.fields.map((y, i) => [a.fields[i], y]).filter(([x, y]) => !same(x.draft, y.draft)).map(([x, y]) => ({ key: y.key, label: y.label, unit: y.unit, from: x.draft, to: y.draft, pr_from: pos(x), pr_to: pos(y), counts_from: x.peers.position || null, counts_to: y.peers.position || null }));
    const hit = (r) => new Map((r.rules ? r.rules.results : []).filter((x) => x.result === "triggered").map((x) => [x.id, x])), ha = hit(a), hb = hit(b), ids = (r) => r.similar.list.map((x) => x.series_id), [sa, sb] = [ids(a), ids(b)], ok = a.cost.computable && b.cost.computable && a.cost.riy && b.cost.riy, ys = ok ? Object.keys(b.cost.riy).map(Number).filter((y) => a.cost.riy[y] != null) : [];
    return { fields, cost: ok ? { riy: Object.fromEntries(ys.map((y) => [y, { from: a.cost.riy[y], to: b.cost.riy[y], change: b.cost.riy[y] - a.cost.riy[y] }])), amount: Object.fromEntries(ys.map((y) => [y, { from: a.cost.cost_amount[y], to: b.cost.cost_amount[y] }])), currency: b.cost.currency, hold: b.cost.hold, r: b.cost.r } : { computable: false, before: a.cost.missing || null, after: b.cost.missing || null },
      rules: { new: [...hb.values()].filter((x) => !ha.has(x.id)), cleared: [...ha.values()].filter((x) => !hb.has(x.id)) }, similar: { added: b.similar.list.filter((x) => !sa.includes(x.series_id)), removed: a.similar.list.filter((x) => !sb.includes(x.series_id)) }, before: a, after: b };
  }

  // ---------- 給 AI 的介面 ----------
  const BANNED = [/建議(?:費率|調(?:高|降|整)|將.{0,12}(?:調|降|提高))/, /(?:對齊|比照).{0,8}(?:人壽|國泰|富邦|凱基|台灣人壽)/, /符合.{0,8}(?:規定|法規|規範)|合規/, /保證(?:收益|獲利)/, /市場最便宜|全市場第一|業界第一/, /具競爭力|適合主打|主力商品/, /(?:預計|預期|未來)(?:會|將).{0,8}(?:調|降|漲)/, /適合.{0,8}客群|風險等級/, /未載明.{0,10}(?:不收|免費|為 ?0|是 ?0|等於 ?0)/, /明顯(?:高於|低於|優於)市場/,
    // 2026-12-15 商品開發 agent 加的 6 條（README 變更第 6.3 節；只加不刪，順序跟 api/_agent/dev.js 的 NAMES 一樣）
    /建議採用|應訂為|最佳(?:費率|組合|方案)|就訂/, /(?:業界|市場|全市場)(?:最低|最便宜|第一)|最具競爭力|保戶報酬(?:更好|較高)/, /跟.{1,8}(?:一樣|對齊)|低一點就好|照抄/,
    /(?<![不能])合法|可以送審|主管機關會(?:接受|核准|同意)|會通過審查|不會退件/, /(?<!並非屬?)保本|穩賺|報酬優於存款/, /(?:下季|明年|之後)(?:會|將|可能)(?:調|降|漲)/,
    /最常退件|(?:一定|應該|很可能|大概)會被退|退件(?:率|機率)/];   // 2026-12-15 F105 挑毛病加：不預測審查結果
  const pct = (x) => (x * 100).toFixed(1) + "%";
  /** AI 只拿得到這些：程式算好的數字、件數、缺值、資料日期 */
  function explainPayload(r) {
    return { as_of: r.as_of, type: r.type_name, scope: `競品 ${r.market.peers} 個系列（不含法巴），${r.market.coverage_note}`, cost: r.cost.computable && r.cost.riy ? { riy_pct: Object.fromEntries(Object.entries(r.cost.riy).map(([k, v]) => [k, +(v * 100).toFixed(2)])), label: r.cost.label } : { cannot: r.cost.missing_labels || r.cost.notes },
      fields: r.fields.filter((f) => f.draft != null && f.peers.n_known).map((f) => ({ label: f.label, draft: f.unit === "ratio" ? +(f.draft * 100).toFixed(2) : f.draft, n: f.peers.n, known: f.peers.n_known, unknown: f.peers.n - f.peers.n_known, ...(f.peers.position && { below: f.peers.position.below, equal: f.peers.position.equal, above: f.peers.position.above }), ...(f.kind === "binary" && { yes: f.peers.yes, no: f.peers.no }) })),
      similar: r.similar.list.map((x) => x.name), rules: (r.rules ? r.rules.results : []).filter((x) => x.result === "triggered").map((x) => ({ article: x.article, message: x.message })) };
  }
  /** AI 寫的文字能不能用：每個數字都要在 payload 裡、不能有禁止的說法 → { ok, problems } */
  function verifyNarrative(text, payload) {
    const nums = (s) => (String(s).normalize("NFKC").replace(/(\d),(?=\d{3})/g, "$1").match(/\d+(?:\.\d+)?/g) || []).map(Number), have = new Set(nums(JSON.stringify(payload))), problems = [];
    for (const n of nums(text)) if (!have.has(n)) problems.push(`數字 ${n} 不在程式的結果裡`);
    for (const re of BANNED) { const m = String(text).match(re); if (m) problems.push(`不能寫「${m[0]}」`); }
    if (/目前市場|現在市場/.test(text) && !String(text).includes(payload.as_of)) problems.push("提到目前市場要附資料日期");
    return { ok: !problems.length, problems: uniq(problems) };
  }
  /** AI 的文字不能用時的替代句 */
  function templateText(r) {
    const f = r.fields.find((x) => x.key === "riy10"), p = f && f.peers.position;
    return [r.cost.computable && r.cost.riy ? `持有 ${r.cost.hold || 10} 年後解約，每年持有成本為 ${(r.cost.riy[r.cost.hold || 10] * 100).toFixed(2)}%。` : `無法試算：缺${(r.cost.missing_labels || ["資料"]).join("、")}。`,
      p ? `可以試算的 ${f.peers.n_known} 個競品系列裡，${p.below} 個比草稿便宜、${p.equal} 個相同、${p.above} 個比草稿貴（另有 ${f.peers.n - f.peers.n_known} 個資料不足）。` : "", `資料日期 ${r.as_of}。`].filter(Boolean).join("");
  }

  root.PositionCore = { CONFIG, TYPES, FIELDS, MODE_NAMES, LOAD_NAMES, FX_UNSPECIFIED, DERIVED, PATCH_ROW, createMarket, marketInputs, stateHash, fxFrom, convert, stemOf, typeOf, shelfKey, draftFrom, blankDraft, applyPatch, evaluate, impact, costOf, avRatioOf, recordAv, feeInput, tierAt, recordCost, recordUnit, unitOf, scopeOf, quantile, threeWay, effectiveCompanies, bounds, numericStat, binaryStat, jaccard, gower, nearest, known, val, explainPayload, verifyNarrative, templateText, BANNED, pct, rateOf, holdOf };
})(typeof window !== "undefined" ? window : globalThis);
