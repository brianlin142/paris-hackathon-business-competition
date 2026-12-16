/* js/position-cost.js — 規格定位的費用引擎（F90）：把一張商品的各種收費換算成 RIY（每年被費用吃掉幾個百分點）。只有算式，不讀資料。
 * 不用打包工具：瀏覽器用 <script> 載入成 window.PositionCost；Node 用 import 後讀 globalThis.PositionCost（同 js/compare-core.js）。
 *
 * 輸入 fees（百分比一律寫 2.5 代表 2.5%；逐年陣列第 0 格是第 1 年）：
 *   premium 躉繳保費，或 premiums [第 1 年初, 第 2 年初…]；load_pct 保費費用率（load_by_year 時每一筆保費用那一年的）；load_installments 保費費用分幾個月收（法巴有幾張分 12 次）
 *   fixed_by_year 每月固定費用；acct_by_year 每月按帳戶價值收的 %；surrender_by_year 解約費率
 *   bonus [{ type:"avg_av" 前 12 個月扣費後帳戶價值平均 × rate%, from, to 第幾週年 } ｜ { type:"month_av" 週年日起每月給前一個月的 rate% } ｜ { type:"fixed", at, tiers:[[平均帳戶價值門檻, 金額]] }]
 * 順序：每個保單週月日先扣費、再成長；週年日的加值給付算在下一年度，所以第 N 年末解約拿不到第 N 週年日的那一筆。 */
(function (root) {
  "use strict";
  const MAX_YEARS = 10;
  const at = (a, y) => (a && a[Math.min(y, a.length) - 1]) || 0;

  /** 逐月模擬。回傳 { av, sv, bonus, lapsed }（索引是年度）；只給 cost() 與對帳用，畫面與 API 不輸出逐年帳戶價值。 */
  function simulate(f, o = {}) {
    const r = o.r || 0, N = Math.min(o.N || MAX_YEARS, MAX_YEARS), i = Math.pow(1 + r, 1 / 12) - 1, pays = f.premiums || [f.premium], parts = f.load_installments || 1;
    const out = { av: {}, sv: {}, bonus: {}, lapsed: null }, post = []; let av = 0;
    for (let m = 1; m <= 12 * N; m++) {
      const y = Math.ceil(m / 12), mon = (m - 1) % 12, pay = pays[y - 1] || 0, load = (pay * (f.load_by_year ? at(f.load_by_year, y) : f.load_pct || 0)) / 100;
      if (mon === 0) av += pay;
      if (mon < parts) av -= load / parts;
      av -= at(f.fixed_by_year, y) + (at(f.acct_by_year, y) / 100) * av;
      if (av <= 0) { out.lapsed = { month: m }; return out; }
      post.push(av);
      av *= 1 + i;
      for (const b of f.bonus || []) if (b.type === "month_av" && m >= 12 * b.from && m < 12 * N) av += (b.rate / 100) * post[m - 1];   // 第 from 週年日起的每個週月日
      if (mon !== 11) continue;
      out.av[y] = av; out.sv[y] = av * (1 - at(f.surrender_by_year, y) / 100);
      if (y === N) break;
      const avg = post.slice(-12).reduce((a, x) => a + x, 0) / 12; let give = 0;
      for (const b of f.bonus || []) {
        if (b.type === "avg_av" && y >= b.from && (b.to == null || y <= b.to)) give += (avg * b.rate) / 100;
        if (b.type === "fixed" && y === b.at) give += (b.tiers.filter(([min]) => avg >= min).pop() || [0, 0])[1];
      }
      if (give) { out.bonus[y] = give; av += give; }
    }
    return out;
  }

  /** 期繳：找出「每筆保費在年初投入，第 N 年末剛好變成 sv」的年化報酬率 */
  function irr(pays, sv, N) {
    const fv = (x) => pays.slice(0, N).reduce((a, p, t) => a + p * Math.pow(1 + x, N - t), 0);
    let lo = -0.9999, hi = 1; for (let k = 0; k < 200; k++) { const mid = (lo + hi) / 2; if (fv(mid) > sv) hi = mid; else lo = mid; }
    return (lo + hi) / 2;
  }

  /** 費用指標。o：{ r 年毛報酬（預設 0）, N 持有年數（10）, curve 要算的年度 } → { riy:{年:比率}, cost_amount, cost_ratio, lapsed } */
  function cost(f, o = {}) {
    const r = o.r || 0, N = o.N || MAX_YEARS, curve = [...new Set([...(o.curve || [1, 3, 5, 10]), N])].filter((y) => y <= N).sort((a, b) => a - b), pays = f.premiums || [f.premium];
    const riy = {}, amount = {}, ratio = {}, full = simulate(f, { r, N });
    if (full.lapsed) return { riy: null, cost_amount: null, cost_ratio: null, lapsed: full.lapsed };
    for (const y of curve) {
      const sv = simulate(f, { r, N: y }).sv[y], used = pays.slice(0, y), paid = used.reduce((a, x) => a + x, 0), gross = used.reduce((a, p, t) => a + p * Math.pow(1 + r, y - t), 0);
      riy[y] = r - (used.length === 1 ? Math.pow(sv / paid, 1 / y) - 1 : irr(used, sv, y)); amount[y] = gross - sv; ratio[y] = amount[y] / paid;
    }
    return { riy, cost_amount: amount, cost_ratio: ratio, lapsed: null };
  }

  root.PositionCost = { MAX_YEARS, simulate, cost, irr };
})(typeof window !== "undefined" ? window : globalThis);
