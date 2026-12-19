/* js/market-stats.js — 市場業績統計的計算（F145）：資料是 data/market/stats.json（scripts/fetch_market_stats.py 產生）。
 * 商品頁的「公司業績」（原「業績趨勢」，F162）與 agent 的 market_stats 工具共用這一份，數字才會一樣。
 * 單一商品的銷量不公開：這裡只有公司層級（各公司每月初年度保費等價 FYPE、每年保費收入）與全業界（每月初年度保費、通路）。
 * 沒有 import／export，瀏覽器與 Node 共用（同 js/compare-core.js）。 */
(function (root) {
  "use strict";
  const LINE_NAME = { life: "人壽保險", annuity: "年金保險", health: "健康保險", accident: "傷害保險", total: "全部險別" };
  const CO_NAME = { cardif: "法巴人壽", cathay: "國泰人壽", fubon: "富邦人壽", kgi: "凱基人壽", taiwanlife: "台灣人壽", nanshan: "南山人壽", aia: "友邦人壽",
    chubb: "安達人壽", farglory: "遠雄人壽", firstlife: "第一金人壽", skl: "新光人壽", tcblife: "合作金庫人壽", transglobe: "全球人壽", pru: "保誠人壽",
    allianz: "安聯人壽", yuanta: "元大人壽", taishin: "台新人壽" };

  /** 商品歸到統計表的哪個險別：險種名稱有「年金」→ 年金保險，其他（變額壽險、終身壽險、房貸壽險…）→ 人壽保險 */
  function lineOf(p) {
    const s = String((p && (p.sub || p.name)) || "");
    return /年金/.test(s) ? "annuity" : "life";
  }
  const sum = (a) => a.reduce((n, v) => n + (v || 0), 0);
  const round1 = (x) => Math.round(x * 10) / 10;
  const pct = (a, b) => (b ? Math.round((a / b) * 10000) / 100 : null);   // 市占：百分比，兩位小數

  /** 某家公司某險別的每月 FYPE、市占、今年累計與排名。公司不在統計表回 null */
  function companyView(stats, co, line = "life") {
    const f = stats && stats.fype_monthly;
    if (!f || !f.series || !f.series[co]) return null;
    const s = f.series[co], mk = f.series._market, vals = s[line] || [], mv = (mk && mk[line]) || [];
    const months = f.months, n = months.length;
    const share = vals.map((v, i) => (v != null && mv[i] ? pct(v, mv[i]) : null));
    const year = months[n - 1].slice(0, 4), idx = months.map((m, i) => (m.startsWith(year) ? i : -1)).filter((i) => i >= 0);
    const ytd = sum(idx.map((i) => vals[i])), mytd = sum(idx.map((i) => mv[i]));
    const peers = Object.entries(f.series).filter(([k]) => k !== "_market").map(([k, x]) => ({ key: k, name: x.id ? CO_NAME[x.id] || x.name : x.name, ytd: sum(idx.map((i) => (x[line] || [])[i])) }))
      .filter((x) => x.ytd > 0).sort((a, b) => b.ytd - a.ytd);
    const rank = peers.findIndex((x) => x.key === co) + 1;
    const last = vals[n - 1], prev = vals[n - 2];
    return {
      co, name: CO_NAME[co] || s.name, line, line_name: LINE_NAME[line], unit: f.unit, months, values: vals, share,
      last_month: months[n - 1], last, mom: last != null && prev ? round1(((last - prev) / prev) * 100) : null,
      ytd, ytd_months: idx.length, ytd_share: pct(ytd, mytd), rank: rank || null, of: peers.length,
      top: peers.slice(0, 5), source: f.source, basis: f.basis,
    };
  }

  /** 全業界每月初年度保費：投資型、傳統型（人壽＋年金），最近 n 個月；單位百萬元 */
  function industryView(stats, n = 36) {
    const m = stats && stats.industry_fyp_monthly;
    if (!m) return null;
    const k = Math.max(0, m.months.length - n), cut = (a) => (a || []).slice(k);
    const add = (a, b) => a.map((v, i) => (v == null || b[i] == null ? null : v + b[i]));
    return { months: cut(m.months), inv: add(cut(m.inv.life), cut(m.inv.annuity)), trad: add(cut(m.trad.life), cut(m.trad.annuity)), unit: m.unit, source: m.source, basis: m.basis };
  }

  /** 某家公司每年保費收入（千元）與市占 */
  function companyAnnual(stats, co) {
    const a = stats && stats.company_premium_annual;
    if (!a || !a.companies[co]) return null;
    const c = a.companies[co], mk = a.companies._market || { years: {} };
    return a.years.filter((y) => c.years[y]).map((y) => ({ year: y, total: c.years[y].total, life: c.years[y].life, annuity: c.years[y].annuity, health: c.years[y].health, accident: c.years[y].accident,
      share: mk.years[y] ? pct(c.years[y].total, mk.years[y].total) : null }));
  }

  /** agent 用的摘要：一家公司（或全業界）能說的數字，金額一律換成億元（一位小數），回答照抄才查證得到；每段帶來源 */
  const yi = (v, from = 1) => (v == null ? null : Math.round((v * from) / 1e7) / 10);   // from：原單位是幾元（元 1、千元 1000、百萬元 1e6）
  function summary(stats, o = {}) {
    if (!stats) return { error: "沒有市場統計資料" };
    const out = { note: "公司層級或全業界的一手統計；單一商品的銷量不公開。金額單位：億元" };
    if (o.company) {
      const lines = o.line ? [o.line] : ["life", "annuity", "total"];
      out.company = lines.map((l) => companyView(stats, o.company, l)).filter(Boolean).map((v) => ({
        company: v.name, line: v.line_name, last_month: v.last_month, last_yi: yi(v.last), mom_pct: v.mom, ytd_yi: yi(v.ytd), ytd_months: v.ytd_months, ytd_share_pct: v.ytd_share, rank: v.rank, of: v.of,
        top5_ytd: v.top.map((x) => ({ company: x.name, ytd_yi: yi(x.ytd) })), monthly_yi: v.months.map((m, i) => [m, yi(v.values[i])]), basis: v.basis, source: v.source.name + " " + v.source.url + "（製表 " + v.source.made + "）" }));
      if (!out.company.length) out.company_note = "這家公司不在保發中心的速報表";
      const an = companyAnnual(stats, o.company);
      if (an) { out.annual_premium = an.map((x) => ({ year: x.year, total_yi: yi(x.total, 1000), life_yi: yi(x.life, 1000), annuity_yi: yi(x.annuity, 1000), share_pct: x.share })); out.annual_source = stats.company_premium_annual.source.name + "（保費收入＝初年度＋續年度）"; }
    }
    const ind = industryView(stats, o.months || 24);
    if (ind) out.industry_fyp = { monthly_yi: ind.months.map((m, i) => ({ month: m, inv: yi(ind.inv[i], 1e6), trad: yi(ind.trad[i], 1e6) })), basis: ind.basis, source: ind.source.name };
    const lia = stats.liaroc_latest;
    if (lia) {
      const c = lia.channel_fyp || { rows: {} }, f = lia.fyp || {};
      out.liaroc = { period: `${lia.period.year} 年 1–${lia.period.to_month} 月`, fyp_yi: { trad: f.trad && yi(f.trad[0], 1e6), inv: f.inv && yi(f.inv[0], 1e6), total: f.total && yi(f.total[0], 1e6) },
        fyp_growth_pct: { trad: f.trad && f.trad[2], inv: f.inv && f.inv[2], total: f.total && f.total[2] },
        channel_columns: c.columns, channel_fyp_yi: Object.fromEntries(Object.entries(c.rows).filter(([k]) => !/比率/.test(k)).map(([k, v]) => [k, v.map((x) => yi(x, 1e6))])), channel_share_pct: c.rows["比率（％）"],
        source: lia.source.name + " " + lia.source.url };
    }
    const ch = stats.channel_annual;
    if (ch) out.channel_annual_yi = { years: ch.years, columns: ch.columns, lines: Object.fromEntries(Object.entries(ch.lines).map(([l, ys]) => [LINE_NAME[l] || l, Object.fromEntries(Object.entries(ys).map(([y, r]) => [y, Object.fromEntries(Object.entries(r).map(([k, v]) => [k, yi(v, 1e6)]))]))])), basis: ch.basis, source: ch.source.name };
    return out;
  }

  root.MarketStats = { lineOf, companyView, industryView, companyAnnual, summary, LINE_NAME, CO_NAME };
})(typeof window !== "undefined" ? window : globalThis);
