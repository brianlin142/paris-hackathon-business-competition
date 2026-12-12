/* views-product.js — C 商品資料庫、商品詳細、D 競品比較（利率頁已併入市場數據） */
(function () {
  const T = (s, vars) => window.I18N.t(s, vars); // 介面文字翻譯（js/i18n.js）；這個檔案的 t 常被當區域變數，所以用 T
  const R = window.R, D = R.D, esc = R.esc;

  const SPEC = [
    ["min", "最低保費"], ["age", "投保年齡"], ["pay", "繳費年期"], ["term", "保障期間"], ["fees.front", "前置費用"], ["fees.admin", "管理費"], ["fees.surrender", "解約費用"],
    ["declared", "宣告利率（%）"], ["predetermined", "預定利率（%）"], ["guarantee", "保證程度（0–10）"], ["feeIdx", "費用水準指數（0–10）"], ["riders", "附加保障"],
    ["funds", "投資標的數"], ["dividend", "分紅／撥回方式"], ["channel", "通路"], ["segment", "目標客群"], ["cur", "幣別"],
    ["sub", "險種"], ["banks", "上架銀行"], ["coverage", "給付項目"], ["deathType", "身故給付型態"], ["minGuar", "最低身故保證"],
  ];
  const med = (a) => { a = a.filter((x) => x != null).sort((x, y) => x - y); if (!a.length) return null; const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
  R.median = med;
  R.SPEC = SPEC;
  const raw = (p, k) => { if (k === "declared") return R.latestRate(p.id); return k.split(".").reduce((o, x) => (o == null ? o : o[x]), p); };
  const val = (p, k) => { const r = S.reviews[p.id] && S.reviews[p.id][k]; if (r && r.v != null) return r.v; const x = raw(p, k); return Array.isArray(x) ? x.join("、") : x; };
  const show = (x, metric, opts) => {
    if (x == null || x === "") return "—";
    if (typeof x === "number") {
      if (metric && window.DecimalRules) return window.DecimalRules.formatMetric(x, metric, opts);
      return Number.isInteger(x) ? String(x) : x.toFixed(2);
    }
    return String(x);
  };
  R.specVal = val; R.specShow = show;

  // 商品清單、商品詳細、並排比較在 js/pages.js；全站搜尋、AI 引用 [P01]、通知點到商品時，一律開新的商品詳細頁
  R.openProduct = (id) => { location.hash = `product?id=${encodeURIComponent(id)}`; };

  // ---------- 報告匯出用 ----------
  const mdToSlides = (md) => { const out = []; let cur = null; md.split("\n").forEach((l) => { const h = l.match(/^#{1,3}\s+(.*)/); if (h) { cur = { title: h[1], bullets: [] }; out.push(cur); } else if (l.trim() && !/^\|?\s*-{2,}/.test(l)) { if (!cur) { cur = { title: T("摘要"), bullets: [] }; out.push(cur); } cur.bullets.push(l.replace(/^\s*[-*\d.)、]+\s*/, "").replace(/\*\*/g, "").replace(/\|/g, "  ").trim()); } }); return out.filter((s) => s.bullets.length).slice(0, 8); };
  R.mdToSlides = mdToSlides;

  // ================= F. RATES & FUNDS =================
  // 真實宣告利率的規則摘要：各家代表商品的最新利率、最高者、近 7 個月有調整的公司
  const fmtDeclared = (v, opts) => {
    if (v == null || isNaN(v)) return "—";
    if (window.DecimalRules) return window.DecimalRules.formatMetric(v, "declared_rate", Object.assign({ unit: "" }, opts));
    return Number(v).toFixed(2);
  };
  const rateSummary = R.rateSummary = () => {
    const X = D.RATES_REAL, mo = +X.latest.slice(5);
    const d = X.dist.slice().sort((a, b) => b.med - a.med);
    const en = window.I18N.lang === "en";
    const ex = X.movers.filter((m, i, a) => a.findIndex((x) => x.co === m.co && x.name === m.name) === i).slice(0, 2).map((m) => T("{co}「{name}」{from}% → {to}%", { co: R.coName(m.co), name: m.name, from: fmtDeclared(m.from, { company: m.co }), to: fmtDeclared(m.to, { company: m.co }) })).join(en ? "; " : "、");
    return T("{m}各公司中位數最高為{hi} {hv}%、最低為{lo} {lv}%；市場中位數 {med}%（{n} 張）。", { m: `${mo} 月`, hi: R.coName(d[0].co), hv: fmtDeclared(d[0].med, { company: d[0].co }), lo: R.coName(d[d.length - 1].co), lv: fmtDeclared(d[d.length - 1].med, { company: d[d.length - 1].co }), med: fmtDeclared(X.market.med, { mode: "unified" }), n: X.market.n }) + (en ? " " : "") +
      (X.last_change ? (X.movers.length ? T("最近一次有調整是 {d}，例如{ex}。", { d: X.last_change, ex }) : T("最近一次有調整是 {d}。", { d: X.last_change })) : T("近 {n} 個月都沒有調整。", { n: D.RATE_MONTHS.length }));
  };
})();
