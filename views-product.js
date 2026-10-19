/* views-product.js — C 商品資料庫、商品詳細、D 競品比較、F 利率與標的 */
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
  const show = (x) => (x == null || x === "" ? "—" : typeof x === "number" ? (Number.isInteger(x) ? String(x) : x.toFixed(2)) : String(x));
  R.specVal = val; R.specShow = show;

  // 商品清單、商品詳細、並排比較在 js/pages.js；全站搜尋、AI 引用 [P01]、通知點到商品時，一律開新的商品詳細頁
  R.openProduct = (id) => { location.hash = `product?id=${encodeURIComponent(id)}`; };

  // ---------- 報告匯出用 ----------
  const mdToSlides = (md) => { const out = []; let cur = null; md.split("\n").forEach((l) => { const h = l.match(/^#{1,3}\s+(.*)/); if (h) { cur = { title: h[1], bullets: [] }; out.push(cur); } else if (l.trim() && !/^\|?\s*-{2,}/.test(l)) { if (!cur) { cur = { title: T("摘要"), bullets: [] }; out.push(cur); } cur.bullets.push(l.replace(/^\s*[-*\d.)、]+\s*/, "").replace(/\*\*/g, "").replace(/\|/g, "  ").trim()); } }); return out.filter((s) => s.bullets.length).slice(0, 8); };
  R.mdToSlides = mdToSlides;

  // ================= F. RATES & FUNDS =================
  // 真實宣告利率的規則摘要：各家代表商品的最新利率、最高者、近 7 個月有調整的公司
  const rateSummary = () => {
    const X = D.RATES_REAL, mo = +X.latest.slice(5);
    const d = X.dist.slice().sort((a, b) => b.med - a.med);
    const en = window.I18N.lang === "en";
    const ex = X.movers.filter((m, i, a) => a.findIndex((x) => x.co === m.co && x.name === m.name) === i).slice(0, 2).map((m) => T("{co}「{name}」{from}% → {to}%", { co: R.coName(m.co), name: m.name, from: m.from, to: m.to })).join(en ? "; " : "、");
    return T("{m}各公司中位數最高為{hi} {hv}%、最低為{lo} {lv}%；市場中位數 {med}%（{n} 張）。", { m: `${mo} 月`, hi: R.coName(d[0].co), hv: d[0].med.toFixed(2), lo: R.coName(d[d.length - 1].co), lv: d[d.length - 1].med.toFixed(2), med: X.market.med, n: X.market.n }) + (en ? " " : "") +
      (X.last_change ? (X.movers.length ? T("最近一次有調整是 {d}，例如{ex}。", { d: X.last_change, ex }) : T("最近一次有調整是 {d}。", { d: X.last_change })) : T("近 {n} 個月都沒有調整。", { n: D.RATE_MONTHS.length }));
  };

  // 單一頁面：宣告利率（各公司中位數長條圖＋趨勢）→ 規則摘要；投資型條款機制表 → 規則整理
  R.ROUTES.rates = (v) => {
    const X = D.RATES_REAL;
    const pctOf = (n, d) => (d ? Math.round((n / d) * 100) : 0);
    const mech = D.COMPANIES.map((c) => { const ps = R.allProducts().filter((p) => p.auto && p.line === "inv" && p.co === c.id); return { co: c.id, self: c.self, n: ps.length, free: ps.filter((p) => p.premCharge === 0).length, dist: ps.filter((p) => p.feat.dist).length, stop: ps.filter((p) => p.feat.stop).length, bonus: ps.filter((p) => p.feat.bonus).length, front: med(ps.map((p) => p.premCharge)), surr: med(ps.map((p) => p.surrMax)) }; }).filter((m) => m.n).sort((a, b) => (b.self ? 1 : 0) - (a.self ? 1 : 0) || b.n - a.n);
    const me0 = mech.find((m) => m.self), freeTop = mech.slice().sort((a, b) => b.free / b.n - a.free / a.n)[0];
    const mechText = me0 ? T("法巴 {n} 張投資型商品中 {f} 張條款載明免收前置費用（{fp}%），{d} 張有提解／撥回機制；免收前置費用比例最高的是{top}（{tp}%）。", { n: me0.n, f: me0.free, fp: pctOf(me0.free, me0.n), d: me0.dist, top: R.coName(freeTop.co), tp: pctOf(freeTop.free, freeTop.n) }) : "";
    const pc = (n, d) => `<td class="num">${pctOf(n, d)}%</td>`;
    v.innerHTML = `<div class="ph"><div><h1>${T("利率")}</h1></div></div>
      ${X ? `<p class="src-note">${esc(T("宣告利率取自{cos}官網公告（真實資料，最新 {d}），收錄全部有公告的美元利變與年金商品，看各公司的分布，不挑代表商品。趨勢線只用 7 個月都有公告的商品（固定樣本）。法巴官網沒有公告美元利變宣告利率。", { cos: X.companies.map((c) => window.I18N.d(c.name)).join(window.I18N.lang === "en" ? ", " : "、"), d: X.latest }))}</p>` : `<div class="callout warn">${T("還沒有宣告利率資料。")}</div>`}
      ${X ? `<section class="card"><h2 class="sec-h">${T("{m}宣告利率（各公司中位數）", { m: `${+X.latest.slice(5)} 月` })}</h2><div id="rateD"></div>
        <h2 class="sec-h sec-h2">${T("各公司中位數趨勢")}</h2><div id="rateC"></div>
        <div class="rule-note">${esc(rateSummary())}</div></section>` : ""}
      <section class="card"><h2 class="sec-h">${T("投資型商品條款機制（各公司）")}</h2>
        <div class="tw tw-plain"><table class="t t-lg mech-t"><thead><tr><th>${T("公司")}</th><th class="num">${T("商品數")}</th><th class="num">${T("免收前置費用")}</th><th class="num">${T("提解／撥回")}</th><th class="num">${T("停利機制")}</th><th class="num">${T("加值給付")}</th><th class="num">${T("前置費用中位數")}</th><th class="num">${T("解約費用上限中位數")}</th></tr></thead><tbody>${mech.map((m) => `<tr class="click ${m.self ? "self" : ""}" data-mco="${m.co}"><td>${esc(R.coName(m.co))}</td><td class="num">${R.count(m.n, "product")}</td>${pc(m.free, m.n)}${pc(m.dist, m.n)}${pc(m.stop, m.n)}${pc(m.bonus, m.n)}<td class="num">${m.front == null ? "—" : R.fmt(m.front, 1) + "%"}</td><td class="num">${m.surr == null ? "—" : R.fmt(m.surr, 1) + "%"}</td></tr>`).join("")}</tbody></table></div>
        <div class="rule-note">${esc(mechText)}</div></section>`;
    if (X) {
      R.barsRef(R.$("#rateD", v), X.dist.slice().sort((a, b) => b.med - a.med).map((d) => ({ label: R.coName(d.co), value: d.med })), { fmt: (x) => x.toFixed(2) + "%", min: 0, ref: X.market.med, refLabel: T("市場中位數 {v}%", { v: X.market.med }) });
      const series = D.RATES.map((r, i) => ({ name: r.label, short: R.coName(r.co), values: r.v, color: `var(--s${i + 1})`, strong: false }));
      const allV = D.RATES.flatMap((r) => r.v);   // 縱軸依資料範圍
      const yMin = Math.floor((Math.min(...allV) - 0.1) * 10 + 1e-9) / 10, yMax = Math.ceil((Math.max(...allV) + 0.1) * 10 - 1e-9) / 10;
      R.lineChart(R.$("#rateC", v), { labels: D.RATE_MONTHS.map((m) => +m.slice(5) + " 月"), series, yFmt: (x) => x.toFixed(2), unit: "%", yMin, yMax, width: 1000, height: 340, big: true, legend: false, aria: "各公司宣告利率中位數趨勢" });
    }
    // 點公司：到商品資料庫看該公司的投資型商品
    R.$$("[data-mco]", v).forEach((tr) => (tr.onclick = () => { R.productFilter({ company: tr.dataset.mco, line: "investment" }); R.go("products"); }));
  };
})();
