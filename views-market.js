/* views-market.js — E 市場數據、H 競爭公司 */
(function () {
  const T = (s, vars) => window.I18N.t(s, vars); // 介面文字翻譯（js/i18n.js）；這個檔案的 t 常被當區域變數，所以用 T
  const R = window.R, D = R.D, esc = R.esc, M = D.MARKET;

  const DR = () => window.DecimalRules;
  const fmtMetric = (v, metric, opts) => {
    if (v == null || isNaN(v)) return "—";
    const o = opts || {};
    if (DR()) return DR().formatMetric(v, metric, o);
    const d = metric === "front_fee" || metric === "surrender_rate" ? (Number.isInteger(v) ? 0 : 2) : 2;
    const u = o.unit !== undefined ? o.unit : "%";
    return R.fmt(v, d) + u;
  };
  const fmtSignedMetric = (v, metric, opts) => {
    if (v == null || isNaN(v)) return "—";
    const s = fmtMetric(v, metric, opts);
    return v > 0 && !s.startsWith("+") ? "+" + s : s;
  };
  const roundMetric = (v, metric, opts) => {
    if (v == null || isNaN(v)) return v;
    if (!DR()) return Math.round(v * 100) / 100;
    const r = DR().resolveRule(metric, opts);
    return DR().roundNum(v, r.digits, r.method);
  };

  const X = R.REAL ? R.REAL.market : null;
  const dem = X && X.demand, sup = X && X.supply, com = X && X.companies;
  const LINES5 = ["個人壽險", "個人年金", "個人健康", "個人傷害", "團體保險"];
  const peerCos = () => D.COMPANIES.filter((c) => c.k7191);
  // 公司近況（規則整理，全部來自真實資料）：商品結構、銀行上架、宣告利率、公司指標、近期情報
  const coBrief = (c, prods) => {
    const by = Object.keys(D.LINES).map((l) => [l, prods.filter((p) => p.line === l).length]).filter((x) => x[1]);
    const banks = [...new Set(prods.flatMap((p) => p.banks || []))];
    const rd = D.RATES_REAL && D.RATES_REAL.dist.find((d) => d.co === c.id);
    const fresh = prods.filter((p) => window.CompareCore && window.CompareCore.freshness(p)).length;   // 跟「新上市」標記同一個定義：備查日 90 天內（F143）
    return [c.self && c.strategy ? c.strategy : "",
      by.length ? T(fresh ? "資料庫收錄 {n} 張商品（{by}），近 90 天新備查 {f} 張。" : "資料庫收錄 {n} 張商品（{by}）。", { n: prods.length, by: by.map(([l, n]) => `${T(D.LINES[l].name)} ${n}`).join(SEP()), f: fresh }) : "",
      banks.length ? T("在 {b}有商品上架。", { b: banks.map((b) => window.I18N.d(b)).join(SEP()) }) : "",
      rd ? T("{m} 美元利變宣告利率中位數 {v}%（{n} 張）。", { m: D.RATES_REAL.latest, v: fmtMetric(rd.med, "declared_rate", { company: c.id, unit: "" }), n: rd.n }) : "",
      c.k7191 ? T("{p} 保費收入變動率 {g}%（第 {r}／{n} 名）。", { p: c.k7191.period, g: fmtSignedMetric(c.k7191.growth, "kpi_rate", { company: c.id, unit: "" }), r: c.k7191.rank, n: c.k7191.n }) : ""].filter(Boolean).join(window.I18N.lang === "en" ? " " : "");
  };
  const srcLink = (name, url) => `${esc(window.I18N.d(name))}${url ? ` <a href="${esc(url)}" target="_blank" rel="noopener noreferrer">↗</a>` : ""}`;
  const upd = (s) => (s && s.fetched_at ? s.fetched_at.slice(0, 10) : "—");
  const yi = (v) => R.fmt(v, 0); // 億元
  const sgn = (v, d = 1) => `${v > 0 ? "+" : ""}${R.fmt(v, d)}`;
  const SEP = () => (window.I18N.lang === "en" ? ", " : "、"); // 列舉的分隔符號

  // ---------- 市場數據的每個項目：卡片（名稱、大數字、一句說明）＋單一圖表頁（圖、規則整理、來源）＋匯出 ----------
  // 依重要性排序；新增項目時在這裡加一筆
  const ITEMS = () => {
    if (!X) return [];
    const ytd = dem.ytd, tot = ytd.find((x) => x.line === "合計"), ann = dem.annual.filter((a) => a.year >= 2014), lastA = ann[ann.length - 1], peakA = ann.reduce((m, a) => (a.total > m.total ? a : m), ann[0]);
    const mo = dem.monthly[dem.monthly.length - 1], ch = D.MARKET.channel, chL = ch[ch.length - 1], chP = ch[ch.length - 2], fx = D.MARKET.fx;
    const self = R.co("cardif"), sk = self && self.k7191, ps = peerCos();
    const supSelf = sup.companies.find((c) => c.co === "cardif"), supTop = sup.companies.slice().sort((a, b) => b.on_sale - a.on_sale);
    const demSrc = { src: srcLink(dem.source.name, dem.source.url), upd: upd(dem.source) };
    const moL = `${mo.month.replace("-", " 年 ").replace(/ 0?(\d+)$/, " $1")} 月`;
    const list = [
      { id: "income", title: "人身保險業保費收入", big: `${yi(tot.this)} 億`, sub: T("{p}，比去年同期 {g}%", { p: dem.ytd_label, g: sgn(tot.growth) }), chartTitle: T("{p}各險種保費收入（億元）", { p: dem.ytd_label }),
        note: dem.conclusions[1] || "", ...demSrc,
        draw: (el) => R.hbar(el, ytd.filter((x) => x.line !== "合計").map((x) => ({ label: x.line, value: x.this, color: "var(--accent)", note: T("年增 {g}%・占比 {s}%", { g: x.growth, s: x.share }) })), { unit: " 億", fmt: (x) => R.fmt(x) }),
        sheets: () => [{ name: "各險種保費收入", rows: [["險種", "今年（億）", "去年同期（億）", "年增%", "占比%"], ...ytd.map((x) => [x.line, x.this, x.last, x.growth, x.share])] }] },
      { id: "channel", title: "通路結構", big: T("銀行 {p}%", { p: R.fmt(chL.bank, 1) }), sub: chP ? T("{p}銀行通路占新契約保費，{q}是 {v}%", { p: chL.p, q: chP.p, v: R.fmt(chP.bank, 1) }) : T("{p}銀行通路占新契約保費", { p: chL.p }), chartTitle: "通路結構（新契約保費占比）",
        note: T("{p}業務員通路占比升到 {a}%，銀行通路從 {b0}% 降至 {b1}%。法巴以銀行通路為主，需要留意銀行端貨架被業務員型公司的商品擠壓。", { p: chL.p, a: chL.agent, b0: chP.bank, b1: chL.bank }), src: T("聯合報（壽險公會統計）"), upd: "2026-07-17",
        draw: (el) => R.stack100(el, ch.map((c) => ({ label: c.p, parts: { agent: c.agent, bank: c.bank, broker: c.broker } })), [{ k: "agent", name: "業務員", color: "var(--s1)" }, { k: "bank", name: "銀行", color: "var(--s2)" }, { k: "broker", name: "保經代", color: "var(--s3)" }]),
        sheets: () => [{ name: "通路結構", rows: [["期間", "業務員%", "銀行%", "保經代%"], ...ch.map((c) => [c.p, c.agent, c.bank, c.broker])] }] },
      fx && fx.points.length && (() => { const a = fx.points, b = a[a.length - 1], pv = a[a.length - 2], pk = a.reduce((m, x) => (x.fx > m.fx ? x : m), a[0]);
        return { id: "fx", title: "外幣保單占比", big: `${R.fmt(b.fx, 1)}%`, sub: pv ? T("{p}占新契約保費，去年同期 {v}%", { p: b.p, v: R.fmt(pv.fx, 1) }) : T("{p}占新契約保費", { p: b.p }), chartTitle: T("外幣保單占新契約保費比率（每年 {m}累計）", { m: b.p.replace(/^\d+ 年 /, "") }),
          note: T(pv ? "{p}外幣保單占新契約保費 {v}%，去年同期 {w}%；近 {n} 年最高是 {k} 的 {x}%。" : "{p}外幣保單占新契約保費 {v}%；近 {n} 年最高是 {k} 的 {x}%。", { p: b.p, v: b.fx, w: pv && pv.fx, n: a.length, k: pk.p, x: pk.fx }), src: srcLink(T("金管會新聞稿「{t}」附件", { t: fx.press }), fx.url), upd: fx.date,
          draw: (el) => R.stack100(el, a.map((c) => ({ label: String(c.y), parts: { twd: Math.round((100 - c.fx) * 100) / 100, fx: c.fx } })), [{ k: "twd", name: "台幣", color: "var(--s1)" }, { k: "fx", name: "外幣", color: "var(--s2)" }]),
          sheets: () => [{ name: "外幣保單占比", rows: [["期間", "外幣保單占新契約保費%"], ...a.map((c) => [c.p, c.fx])] }] }; })(),
      supSelf && { id: "supply", title: "投資型商品供給", big: T("法巴 {n} 張", { n: supSelf.on_sale }), sub: T(supTop[0].co === "cardif" ? "銷售中投資型商品，{c} 家中最多；近 12 個月新推出 {m} 張" : "銷售中投資型商品，{c} 家中排第 {k}；近 12 個月新推出 {m} 張", { c: sup.companies.length, k: supTop.findIndex((c) => c.co === "cardif") + 1, m: supSelf.new_12m }), chartTitle: "投資型商品供給（銷售中，張）",
        note: sup.conclusions[1] || "", src: T("各公司官網商品條款（截至 {d}）", { d: esc(sup.as_of) }), upd: R.REAL.meta.snapshot_at.slice(0, 10),
        draw: (el) => R.hbar(el, supTop.map((c) => ({ label: R.coName(c.co), value: c.on_sale, self: c.co === "cardif", color: c.co === "cardif" ? "var(--self)" : "var(--line-strong)", note: T("近 12 個月新推出 {n} 張（{f} 個系列）・外幣 {x} 張", { n: c.new_12m, f: c.new_families_12m, x: c.foreign }), click: () => R.openCompany(c.co) })), { unit: " 張", fmt: (x) => R.fmt(x) }),
        sheets: () => [{ name: "投資型商品供給", rows: [["公司", "銷售中", "系列數", "外幣", "近12月新推出", "最新備查日"], ...sup.companies.map((c) => [R.coName(c.co), c.on_sale, c.families, c.foreign, c.new_12m, c.latest_approval])] }] },
      sk && { id: "growth", title: "保費收入變動率（同業）", big: T("法巴 {v}%", { v: fmtSignedMetric(sk.growth, "kpi_rate", { company: "cardif", unit: "" }) }), sub: T("{p}，{n} 家中排第 {r}（中位數 {m}%）", { p: sk.period, n: sk.n, r: sk.rank, m: fmtSignedMetric(sk.median, "kpi_rate", { mode: "unified", unit: "" }) }), chartTitle: T("{p} 保費收入變動率（%，比去年同期）", { p: com.period }),
        note: com.conclusions.join(""), src: srcLink(com.source.name, com.source.url), upd: upd(com.source),
        draw: (el) => R.hbar(el, ps.slice().sort((a, b) => b.k7191.growth - a.k7191.growth).map((c) => ({ label: c.name, value: c.k7191.growth, self: c.self, color: c.self ? "var(--self)" : "var(--line-strong)", note: T("第 {r}／{n} 名", { r: c.k7191.rank, n: c.k7191.n }), click: () => R.openCompany(c.id) })), { unit: "%", fmt: (x) => fmtMetric(x, "kpi_rate", { mode: "unified", unit: "" }) }),
        sheets: () => [{ name: "保費收入變動率", rows: [["公司", "期間", "保費收入變動率%", "排名"], ...ps.map((c) => [c.name, c.k7191.period, c.k7191.growth, c.k7191.rank])] }] },
      sk && sk.keep != null && { id: "keep", title: "13 個月繼續率（同業）", big: T("法巴 {v}%", { v: fmtMetric(sk.keep, "kpi_rate", { company: "cardif", unit: "" }) }), sub: T("{p}，{n} 家中排第 {r}（中位數 {m}%）", { p: sk.period, n: sk.n, r: sk.keepRank, m: fmtMetric(sk.keepMedian, "kpi_rate", { mode: "unified", unit: "" }) }), chartTitle: T("{p} 13 個月繼續率（%）", { p: com.period }),
        note: T("{p} 法巴 13 個月繼續率 {v}%，在 {n} 家壽險公司中排第 {r}（業界中位數 {m}%）。", { p: sk.period, v: fmtMetric(sk.keep, "kpi_rate", { company: "cardif", unit: "" }), n: sk.n, r: sk.keepRank, m: fmtMetric(sk.keepMedian, "kpi_rate", { mode: "unified", unit: "" }) }), src: srcLink(com.source.name, com.source.url), upd: upd(com.source),
        draw: (el) => R.hbar(el, ps.filter((c) => c.k7191.keep != null).sort((a, b) => b.k7191.keep - a.k7191.keep).map((c) => ({ label: c.name, value: c.k7191.keep, self: c.self, color: c.self ? "var(--self)" : "var(--line-strong)", note: T("第 {r}／{n} 名", { r: c.k7191.keepRank, n: c.k7191.n }), click: () => R.openCompany(c.id) })), { unit: "%", fmt: (x) => fmtMetric(x, "kpi_rate", { mode: "unified", unit: "" }), max: 100 }),
        sheets: () => [{ name: "13個月繼續率", rows: [["公司", "期間", "13個月繼續率%", "排名"], ...ps.map((c) => [c.name, c.k7191.period, c.k7191.keep ?? "", c.k7191.keepRank ?? ""])] }] },
      { id: "monthly", title: "各險種每月保費收入", big: `${yi(mo.total)} 億`, sub: T("{m}，比去年同月 {g}%", { m: moL, g: sgn(mo.yoy) }), chartTitle: "各險種每月保費收入（億元）",
        note: T("{m}人身保險業保費收入 {v}，比去年同月 {g}%；其中個人壽險 {a}、個人年金 {b}。", { m: moL, v: `${yi(mo.total)} 億元`, g: sgn(mo.yoy), a: `${yi(mo["個人壽險"])} 億元`, b: `${yi(mo["個人年金"])} 億元` }), ...demSrc,
        months: dem.monthly.map((m) => m.month), span: 36,
        draw: zoomLine((ms) => { const by = new Map(dem.monthly.map((m) => [m.month, m])); return { labels: ms.map(ymFull), series: LINES5.map((l, i) => ({ name: l, values: ms.map((m) => (by.get(m) || {})[l] ?? null), color: `var(--s${i + 1})` })), unit: " 億", yFmt: (x) => R.fmt(x), legend: false, aria: "各險種每月保費收入" }; }),
        sheets: () => [{ name: "每月保費收入", rows: [["月份", "合計", "年增%", ...LINES5], ...dem.monthly.map((m) => [m.month, m.total, m.yoy, ...LINES5.map((l) => m[l])])] }] },
      { id: "annual", title: "歷年保費收入", big: `${yi(lastA.total)} 億`, sub: T("{y} 全年，比 {p} 年 {g}%", { y: lastA.year, p: lastA.year - 1, g: sgn(lastA.yoy) }), chartTitle: "人身保險業保費收入（億元・含續期）",
        note: T("{y} 年人身保險業保費收入 {v}，比前一年 {g}%；{y0} 年以來最高是 {py} 年的 {pv}。", { y: lastA.year, v: `${yi(lastA.total)} 億元`, g: sgn(lastA.yoy), y0: ann[0].year, py: peakA.year, pv: `${yi(peakA.total)} 億元` }), ...demSrc,
        draw: (el) => R.columns(el, ann.map((a) => ({ label: String(a.year), value: Math.round(a.total), note: T("{y} 年・年增 {g}%", { y: a.year, g: a.yoy }), color: "var(--accent)" })), { unit: "億元", width: 1000, height: 380, big: true, aria: "人身保險業保費收入" }),
        sheets: () => [{ name: "年度保費收入", rows: [["年度", "保費收入（億）", "年增%", ...LINES5], ...dem.annual.map((a) => [a.year, a.total, a.yoy, ...LINES5.map((l) => a[l])])] }] },
      ...macroItems(),
      ...rateItems(),
      ...audienceItems(),
    ];
    return list.filter(Boolean);
  };

  // 宣告利率歷史（F147）：第一次進市場數據頁時讀 data/market/declared-rates.json，讀到後重畫這一頁
  let declaredP = null;
  const ym2 = (m) => `${m.slice(2, 4)}/${m.slice(5, 7)}`;
  const loadDeclared = () => {
    if (declaredP || !window.API || !window.API.declaredRates) return;
    declaredP = window.API.declaredRates().then((r) => { D.DECLARED = r.data; if (R.current() === "market") R.route(); }).catch(() => {});
  };
  // 分紅保單紅利實現率（F147）：第一次進市場數據頁時讀 data/market/dividend-realization.json，讀到後重畫
  let divP = null;
  const loadDividend = () => {
    if (divP || !window.API || !window.API.dividendRealization) return;
    divP = window.API.dividendRealization().then((r) => { D.DIVIDEND = r.data; if (R.current() === "market") R.route(); }).catch(() => {});
  };
  // ---------- 利率與商品條款（原「利率」頁，併入市場數據）----------
  const rateItems = () => {
    const X = D.RATES_REAL, out = [], pctOf = (n, d) => (d ? Math.round((n / d) * 100) : 0);
    if (X) {
      const mo = +X.latest.slice(5);
      const medMin = Math.min(...X.dist.map((d) => d.med)), medMax = Math.max(...X.dist.map((d) => d.med));
      out.push({ id: "rates", title: "美元利變宣告利率", big: fmtMetric(X.market.med, "declared_rate", { mode: "unified" }), sub: `${mo} 月市場中位數（${X.market.n} 張）；各公司中位數 ${fmtMetric(medMin, "declared_rate", { mode: "unified", unit: "" })}–${fmtMetric(medMax, "declared_rate", { mode: "unified" })}`, chartTitle: T("{m} 月宣告利率（各公司中位數）與趨勢", { m: mo, ym: X.latest }),
        note: R.rateSummary ? R.rateSummary() : "", src: esc(T("{c}官網公告（看各公司的分布，趨勢線只用 7 個月都有公告的商品）", { c: X.companies.map((c) => window.I18N.d(c.name)).join(SEP()) })), upd: X.latest,
        draw: (el) => {
          el.innerHTML = `<div id="rateD"></div><h2 class="sec-h sec-h2">${T("各公司中位數趨勢")}</h2><div id="rateC"></div>`;
          R.barsRef(el.querySelector("#rateD"), X.dist.slice().sort((a, b) => b.med - a.med).map((d) => ({ label: R.coName(d.co), value: d.med })), { fmt: (x) => fmtMetric(x, "declared_rate", { mode: "unified" }), min: 0, ref: X.market.med, refLabel: T("市場中位數 {v}%", { v: fmtMetric(X.market.med, "declared_rate", { mode: "unified", unit: "" }) }) });
          const series = D.RATES.map((r, i) => ({ name: r.label, short: R.coName(r.co), values: r.v, color: `var(--s${i + 1})`, strong: false }));
          const allV = D.RATES.flatMap((r) => r.v), yMin = Math.floor((Math.min(...allV) - 0.1) * 10 + 1e-9) / 10, yMax = Math.ceil((Math.max(...allV) + 0.1) * 10 - 1e-9) / 10;
          R.lineChart(el.querySelector("#rateC"), { labels: D.RATE_MONTHS.map((m) => +m.slice(5) + " 月"), series, yFmt: (x) => fmtMetric(x, "declared_rate", { mode: "unified", unit: "" }), unit: "%", yMin, yMax, width: 1000, height: 340, big: true, legend: false, aria: "各公司宣告利率中位數趨勢" });
        },
        sheets: () => [{ name: "宣告利率分布", rows: [["公司", "張數", "最低%", "25%", "中位數%", "75%", "最高%"], ...X.dist.map((d) => [R.coName(d.co), d.n, roundMetric(d.min, "declared_rate", { company: d.co }), roundMetric(d.p25, "declared_rate", { company: d.co }), roundMetric(d.med, "declared_rate", { company: d.co }), roundMetric(d.p75, "declared_rate", { company: d.co }), roundMetric(d.max, "declared_rate", { company: d.co })])] },
          { name: "中位數趨勢", rows: [["公司", ...D.RATE_MONTHS], ...D.RATES.map((r) => [R.coName(r.co), ...r.v])] }] });
    }
    // 各公司宣告利率（F147）：各公司官網宣告利率頁最近 36 個月，含停售商品；data/market/declared-rates.json 進市場數據頁時才讀（loadDeclared），計算在 js/declared-rates.js
    const Y = D.DECLARED, DRM = window.DeclaredRates;
    if (!Y) loadDeclared();
    else if (DRM) {
      const mv = DRM.marketView(Y, "USD"), months = Y._meta.months, fr = (x) => (x == null ? "—" : fmtMetric(x, "declared_rate", { mode: "unified" }));
      const cos = Object.keys(Y.companies).length, top = mv.companies.filter((c) => c.latest_current != null).sort((a, b) => b.latest_current - a.latest_current)[0];
      const notCovered = Object.values(Y._meta.not_covered || {}).map((x) => T(x.name)).join(SEP());
      let mode = "current";
      out.push({ id: "declared", title: "各公司宣告利率（36 個月）", big: fr(mv.market_med_current), months, span: 36,
        sub: T("{m} 美元利變現售商品中位數（{n} 張）；{c} 家官網、含停售商品", { m: ym2(mv.latest_month), n: mv.market_n_current, c: cos }),
        chartTitle: "各公司美元利變宣告利率中位數",
        note: T("{m} 美元利變商品現售中位數 {a}（{n} 張），連同停售仍在宣告的商品中位數 {b}（{k} 張）；現售中位數最高的是{top}（{t}）。", { m: ym2(mv.latest_month), a: fr(mv.market_med_current), n: mv.market_n_current, b: fr(mv.market_med), k: mv.market_n, top: top ? T(top.name) : "—", t: top ? fr(top.latest_current) : "—" })
          + (notCovered ? T("未收錄：{x}（原因見來源說明）。", { x: notCovered }) : ""),
        src: esc(T("各公司官網宣告利率頁（{n} 家）；現售／停售依官網標示或保險事業發展中心商品資料庫", { n: cos })), upd: ym2(Y._meta.latest),
        draw: (el, sel, onZoom) => {
          const a = months.indexOf(sel[0]), b = months.indexOf(sel[sel.length - 1]) + 1;
          el.innerHTML = `<div class="seg" role="group" aria-label="${T("商品範圍")}" id="decSeg">${[["current", "現售商品"], ["all", "全部宣告中商品"]].map(([k, l]) => `<button type="button" data-dm="${k}" aria-pressed="${mode === k}">${T(l)}</button>`).join("")}</div><div id="decC"></div>
            <div class="tw tw-plain"><table class="t t-lg"><thead><tr><th>${T("公司")}</th><th class="num">${T("現售中位數")}</th><th class="num">${T("全部中位數")}</th><th class="num">${T("最低–最高")}</th><th class="num">${T("宣告中（美元）")}</th><th class="num">${T("現售")}</th><th class="num">${T("停售")}</th><th class="num">${T("本月調升／調降")}</th></tr></thead>
            <tbody>${mv.companies.map((c) => `<tr class="click" data-dco="${c.co}"><td>${esc(T(c.name))}</td><td class="num">${fr(c.latest_current)}</td><td class="num">${fr(c.latest)}</td><td class="num">${c.min === c.max ? fr(c.min) : `${fr(c.min)}–${fr(c.max)}`}</td><td class="num">${c.latest_n}</td><td class="num">${c.count.current || (c.count.unknown ? "—" : 0)}</td><td class="num">${c.count.stopped || (c.count.unknown ? "—" : 0)}</td><td class="num">${c.moves.up}／${c.moves.down}</td></tr>`).join("")}</tbody></table></div>`;
          const series = mv.companies.map((c, i) => ({ name: T(c.name), short: R.coName(c.co), values: (mode === "current" ? c.med_current : c.med).slice(a, b), color: `var(--s${(i % 8) + 1})`, strong: c.co === "cardif" }));
          const allV = series.flatMap((x) => x.values).filter((x) => x != null);
          R.lineChart(el.querySelector("#decC"), { labels: sel.map(ym2), series, yFmt: (x) => fr(x).replace("%", ""), unit: "%", yMin: Math.floor((Math.min(...allV) - 0.1) * 10) / 10, yMax: Math.ceil((Math.max(...allV) + 0.1) * 10) / 10, width: 1000, height: 380, big: true, onZoom });
          el.querySelectorAll("[data-dm]").forEach((x) => (x.onclick = () => { mode = x.dataset.dm; R.$("[data-dm]", el) && el.querySelectorAll("[data-dm]").forEach((y) => y.setAttribute("aria-pressed", String(y.dataset.dm === mode))); const s2 = mv.companies.map((c, i) => ({ name: T(c.name), short: R.coName(c.co), values: (mode === "current" ? c.med_current : c.med).slice(a, b), color: `var(--s${(i % 8) + 1})`, strong: c.co === "cardif" })); const v2 = s2.flatMap((z) => z.values).filter((z) => z != null); R.lineChart(el.querySelector("#decC"), { labels: sel.map(ym2), series: s2, yFmt: (z) => fr(z).replace("%", ""), unit: "%", yMin: Math.floor((Math.min(...v2) - 0.1) * 10) / 10, yMax: Math.ceil((Math.max(...v2) + 0.1) * 10) / 10, width: 1000, height: 380, big: true, onZoom }); }));
          el.querySelectorAll("[data-dco]").forEach((tr) => (tr.onclick = () => { R.productFilter({ company: tr.dataset.dco, line: "usd_interest" }); R.go("products"); }));   // 點公司：到商品資料庫看該公司的美元利變商品
        },
        sheets: () => [{ name: "各公司宣告利率", rows: [["公司", "現售中位數%", "全部中位數%", "最低%", "最高%", "宣告中（美元）", "現售", "停售", "本月調升", "本月調降", "來源"], ...mv.companies.map((c) => [T(c.name), c.latest_current, c.latest, c.min, c.max, c.latest_n, c.count.current, c.count.stopped, c.moves.up, c.moves.down, (c.source && c.source.url) || ""])] },
          { name: "現售中位數趨勢", rows: [["公司", ...months], ...mv.companies.map((c) => [T(c.name), ...c.med_current])] }, { name: "全部中位數趨勢", rows: [["公司", ...months], ...mv.companies.map((c) => [T(c.name), ...c.med])] }] });
    }
    // 分紅保單紅利實現率（F147）：各公司官網公布的原文數字；依法規不比較，公司依固定順序並列、不排名、不標有利不利。計算在 js/dividend-realization.js
    const DVD = D.DIVIDEND, DV = window.DividendRealization, info = (x) => (window.UI ? window.UI.info(x) : "");
    if (!DVD) loadDividend();
    else if (DV) {
      const mv = DV.marketView(DVD), rated = mv.companies.filter((c) => c.with_rate);
      const rng = (c) => (c.min == null ? "—" : c.min === c.max ? `${c.min}%` : `${c.min}%–${c.max}%`);
      const lastY = (p) => p.years.filter((y) => DV.val(y.annual) != null).slice(0, 3);
      let open = null;
      out.push({ id: "dividend", title: "分紅保單紅利實現率", big: T("{n} 張", { n: mv.with_rate }),
        sub: T("{y} 年宣告為最新；{c} 家官網公布、{k} 家沒有分紅保單", { y: mv.latest || "—", c: rated.length, k: mv.not_covered.filter((c) => c.label === "沒有分紅保單").length }),
        chartTitle: "各公司官網公布的紅利實現率",
        note: T("{c} 家公司官網公布 {n} 張分紅商品的紅利實現率。", { c: rated.length, n: mv.with_rate })
          + T("依法規，紅利實現率不能作為未來紅利的保證，也不得拿來比較公司或商品優劣，本表只並列原文數字。"),
        src: esc(T("各公司官網資訊公開「分紅保單紅利」與分紅專區（{n} 家）", { n: rated.length })), upd: (mv.built || "").slice(0, 10),
        draw: (el) => {
          const listHTML = (co) => {
            const cv = DV.companyView(DVD, co);
            const ps = cv.list.slice().sort((a, b) => (!!b.latest - !!a.latest) || ((b.status === "現售") - (a.status === "現售")));
            const ys = [...new Set(ps.flatMap((p) => lastY(p).map((y) => y.decl)))].sort((a, b) => b - a).slice(0, 3);
            return `<h2 class="sec-h sec-h2">${esc(T(cv.name))}${info(T("年度：{x}", { x: (cv.source && cv.source.year_rule) || "—" }) + (cv.source && cv.source.history ? " " + cv.source.history : ""))}</h2><div class="tw tw-plain"><table class="t"><thead><tr><th>${T("商品")}</th><th>${T("銷售狀態")}</th>${ys.map((y) => `<th class="num">${T("{y} 年宣告", { y })}</th>`).join("")}</tr></thead><tbody>${ps.map((p) => { const m = Object.fromEntries(p.years.map((y) => [y.decl, y.annual])); const dup = p.code && ps.filter((q) => q.name === p.name).length > 1; return `<tr${p.pid ? ` class="click" data-dpid="${p.pid}"` : ""}><td>${esc(p.name)}${dup ? `（${esc(p.code)}）` : ""}${p.sale ? info(p.sale) : ""}</td><td>${esc(T(p.status || "未載明"))}</td>${ys.map((y) => `<td class="num tnum">${m[y] ? esc(T(m[y].text || "—")) : "—"}</td>`).join("")}</tr>`; }).join("")}</tbody></table></div>`;
          };
          const paint = () => {
            el.innerHTML = `<div class="tw tw-plain"><table class="t t-lg"><thead><tr><th>${T("公司")}</th><th class="num">${T("揭露商品")}</th><th class="num">${T("有數字")}</th><th class="num">${T("最新宣告年")}</th><th class="num">${T("最新年範圍")}</th><th class="num">${T("低於 100%")}</th><th class="num">${T("100%")}</th><th class="num">${T("高於 100%")}</th><th class="num">${T("有數字的年度")}</th></tr></thead>
              <tbody>${mv.companies.map((c) => `<tr class="click${open === c.co ? " sel" : ""}" data-dvco="${c.co}"><td>${esc(T(c.name))}</td><td class="num">${c.products}</td><td class="num">${c.with_rate}</td><td class="num">${c.latest || "—"}</td><td class="num">${rng(c)}</td><td class="num">${c.latest ? c.dist.below : "—"}</td><td class="num">${c.latest ? c.dist.at : "—"}</td><td class="num">${c.latest ? c.dist.above + (c.dist.mixed ? `${info(T("另有 {n} 張的原表各格有高有低（含 100%）。", { n: c.dist.mixed }))}` : "") : "—"}</td><td class="num">${c.years.length ? `${c.years[c.years.length - 1]}–${c.years[0]}` : "—"}</td></tr>`).join("")}
              ${mv.not_covered.map((c) => `<tr><td>${esc(T(c.name))}${info(c.reason)}</td><td class="num" colspan="8">${esc(T(c.label))}</td></tr>`).join("")}</tbody></table></div>${open ? listHTML(open) : ""}`;
            el.querySelectorAll("[data-dvco]").forEach((tr) => (tr.onclick = () => { open = open === tr.dataset.dvco ? null : tr.dataset.dvco; paint(); }));
            el.querySelectorAll("[data-dpid]").forEach((tr) => (tr.onclick = () => R.openProduct(tr.dataset.dpid)));
          };
          paint();
        },
        sheets: () => [{ name: "各公司紅利實現率", rows: [["公司", "揭露商品", "有數字", "最新宣告年", "最低%", "最高%", "低於100%", "100%", "高於100%", "來源"], ...mv.companies.map((c) => [T(c.name), c.products, c.with_rate, c.latest, c.min, c.max, c.dist.below, c.dist.at, c.dist.above, (c.source && c.source.url) || ""]), ...mv.not_covered.map((c) => [T(c.name), 0, 0, "", "", "", "", "", "", c.url || ""])] },
          { name: "各商品紅利實現率", rows: [["公司", "商品", "代碼", "銷售狀態", "宣告年", "官網年度", "年度紅利實現率", "終期紅利實現率", "分配予要保人之比率%", "可分配紅利"],
            ...mv.companies.flatMap((c) => DV.companyView(DVD, c.co).list.flatMap((p) => p.years.map((y) => [T(c.name), p.name, p.code || "", p.status || "", y.decl, y.label || "", y.annual ? y.annual.text : "", y.terminal ? y.terminal.text : "", y.ratio ?? "", y.distributable ? y.distributable.text : ""])))] }] });
    }
    // 銀行架上商品（F148）：9 家銀行官網列出的保險商品（REAL_DATA.shelf，js/data-fixes.js 併進另外六家）；計算在 js/bank-shelf.js，agent 的 bank_shelf 用同一份
    const BS = window.BankShelf, SH = R.REAL && R.REAL.shelf;
    if (BS && SH && SH.banks) {
      const mv = BS.marketView(SH, "cardif"), lineKeys = Object.keys(BS.LINE_NAME);
      const top = (b) => b.companies.slice(0, 3).map((c) => `${esc(T(c.co ? R.coName(c.co) : c.name))}（${c.n}）`).join("、");
      let open = null;
      out.push({ id: "shelf", title: "銀行架上商品", big: T("{n} 家銀行", { n: mv.banks.length }),
        sub: T("法巴在 {k} 家上架 {m} 張；官網共列出 {t} 張", { k: mv.self_banks, m: mv.self_items, t: mv.total }),
        chartTitle: "各銀行官網列出的保險商品",
        note: T("{n} 家銀行官網共列出 {t} 張保險商品，法巴在其中 {k} 家有 {m} 張。", { n: mv.banks.length, t: mv.total, k: mv.self_banks, m: mv.self_items })
          + T("張數是官網列出的商品，不是銷量，也不一定是架上全部商品。"),
        src: esc(T("各銀行官網的保險商品頁（{n} 家）", { n: mv.banks.length })), upd: mv.as_of || "",
        draw: (el) => {
          const listHTML = (id) => {
            const bv = BS.bankView(SH, id);
            return `<h2 class="sec-h sec-h2">${esc(T(bv.name))}（${bv.count}）${info(T(bv.note || bv.scope_label) + "・" + T("清單日期 {d}", { d: bv.as_of || "—" }))}</h2><div class="tw tw-plain"><table class="t"><thead><tr><th>${T("保險公司")}</th><th>${T("商品")}</th><th>${T("險種")}</th><th>${T("幣別")}</th></tr></thead><tbody>${bv.items.map((i) => `<tr${i.pid ? ` class="click" data-spid="${i.pid}"` : ""}><td>${esc(T(i.co ? R.coName(i.co) : i.insurer))}</td><td>${esc(i.product)}</td><td>${esc(T(i.line_name || i.category || "其他"))}</td><td>${esc(T(i.currency || "—"))}</td></tr>`).join("")}</tbody></table></div>`;
          };
          const paint = () => {
            el.innerHTML = `<div class="tw tw-plain"><table class="t t-lg"><thead><tr><th>${T("銀行")}</th><th class="num">${T("官網列出")}</th><th class="num">${T("法巴")}</th>${lineKeys.map((l) => `<th class="num">${T(BS.LINE_NAME[l])}</th>`).join("")}<th class="num">${T("其他")}</th><th>${T("最多的保險公司")}</th><th class="num">${T("清單日期")}</th></tr></thead>
              <tbody>${mv.banks.map((b) => `<tr class="click${open === b.id ? " sel" : ""}" data-sbank="${b.id}"><td>${esc(T(b.name))}${b.scope !== "full" ? info(T(b.note || b.scope_label)) : ""}</td><td class="num">${b.count}</td><td class="num">${b.self || "—"}</td>${lineKeys.map((l) => `<td class="num">${b.lines[l] || "—"}</td>`).join("")}<td class="num">${b.other || "—"}</td><td>${top(b)}</td><td class="num">${b.as_of || "—"}</td></tr>`).join("")}</tbody></table></div>${open ? listHTML(open) : ""}`;
            el.querySelectorAll("[data-sbank]").forEach((tr) => (tr.onclick = () => { open = open === tr.dataset.sbank ? null : tr.dataset.sbank; paint(); }));
            el.querySelectorAll("[data-spid]").forEach((tr) => (tr.onclick = () => R.openProduct(tr.dataset.spid)));
          };
          paint();
        },
        sheets: () => [{ name: "各銀行架上商品", rows: [["銀行", "官網列出", "法巴", ...lineKeys.map((l) => BS.LINE_NAME[l]), "其他", "範圍", "清單日期", "來源"], ...mv.banks.map((b) => [T(b.name), b.count, b.self, ...lineKeys.map((l) => b.lines[l]), b.other, T(b.note || b.scope_label), b.as_of || "", ((b.sources || [])[0] || {}).url || ""])] },
          { name: "架上商品清單", rows: [["銀行", "保險公司", "商品", "險種", "銀行分類", "幣別", "網站商品編號"], ...mv.banks.flatMap((b) => BS.bankView(SH, b.id).items.map((i) => [T(b.name), T(i.co ? R.coName(i.co) : i.insurer), i.product, i.line_name || "", i.category || "", i.currency || "", i.pid || ""]))] }] });
    }
    const mech = D.COMPANIES.map((c) => { const ps = R.allProducts().filter((p) => p.auto && p.line === "inv" && p.co === c.id); return { co: c.id, self: c.self, n: ps.length, free: ps.filter((p) => p.premCharge === 0).length, dist: ps.filter((p) => p.feat.dist).length, stop: ps.filter((p) => p.feat.stop).length, bonus: ps.filter((p) => p.feat.bonus).length, front: R.median(ps.map((p) => p.premCharge)), surr: R.median(ps.map((p) => p.surrMax)) }; }).filter((m) => m.n).sort((a, b) => (b.self ? 1 : 0) - (a.self ? 1 : 0) || b.n - a.n);
    const me0 = mech.find((m) => m.self);
    if (me0) {
      const freeTop = mech.slice().sort((a, b) => b.free / b.n - a.free / a.n)[0], pc = (n, d) => `<td class="num">${pctOf(n, d)}%</td>`;
      out.push({ id: "mech", title: "投資型條款機制", big: T("{p}% 免前置費用", { p: pctOf(me0.free, me0.n) }), sub: `法巴 ${me0.n} 張投資型商品中 ${me0.free} 張免收；各公司提解、停利、加值給付比例`, chartTitle: "投資型商品條款機制（各公司）",
        note: T("法巴 {n} 張投資型商品中 {f} 張條款載明免收前置費用（{fp}%），{d} 張有提解／撥回機制；免收前置費用比例最高的是{top}（{tp}%）。", { n: me0.n, f: me0.free, fp: pctOf(me0.free, me0.n), d: me0.dist, top: R.coName(freeTop.co), tp: pctOf(freeTop.free, freeTop.n) }), src: esc(T("各公司官網投資型商品條款")), upd: R.REAL.meta.snapshot_at.slice(0, 10),
        draw: (el) => {
          el.innerHTML = `<div class="tw tw-plain"><table class="t t-lg mech-t"><thead><tr><th>${T("公司")}</th><th class="num">${T("商品數")}</th><th class="num">${T("免收前置費用")}</th><th class="num">${T("提解／撥回")}</th><th class="num">${T("停利機制")}</th><th class="num">${T("加值給付")}</th><th class="num">${T("前置費用中位數")}</th><th class="num">${T("解約費用上限中位數")}</th></tr></thead><tbody>${mech.map((m) => `<tr class="click ${m.self ? "self" : ""}" data-mco="${m.co}"><td>${esc(R.coName(m.co))}</td><td class="num">${R.count(m.n, "product")}</td>${pc(m.free, m.n)}${pc(m.dist, m.n)}${pc(m.stop, m.n)}${pc(m.bonus, m.n)}<td class="num">${fmtMetric(m.front, "front_fee", { mode: "unified" })}</td><td class="num">${fmtMetric(m.surr, "surrender_rate", { mode: "unified" })}</td></tr>`).join("")}</tbody></table></div>`;
          el.querySelectorAll("[data-mco]").forEach((tr) => (tr.onclick = () => { R.productFilter({ company: tr.dataset.mco, line: "investment" }); R.go("products"); })); // 點公司：到商品資料庫看該公司的投資型商品
        },
        sheets: () => [{ name: "條款機制", rows: [["公司", "商品數", "免收前置費用%", "提解／撥回%", "停利機制%", "加值給付%", "前置費用中位數%", "解約費用上限中位數%"], ...mech.map((m) => [R.coName(m.co), m.n, pctOf(m.free, m.n), pctOf(m.dist, m.n), pctOf(m.stop, m.n), pctOf(m.bonus, m.n), m.front ?? "", m.surr ?? ""])] }] });
    }
    return out.map((o) => ({ ...o, group: "rates" }));
  };

  // ---------- 目標客群（聯徵中心房貸借款人、國發會人口年齡結構；insurance-intel 抓 data.gov.tw）----------
  const ageL = (a) => (/以上/.test(a) ? a.replace("以上", " 歲以上") : `${a.replace("-", "–")} 歲`);
  const audienceItems = () => {
    const au = X && X.audience; if (!au) return [];
    const out = [], c = au.conclusions || [], aSrc = (s) => ({ src: srcLink(s.name, s.url), upd: upd(s) });
    const ma = au.mortgage_age;
    if (ma) {
      const g = ma.groups, core = g.filter((x) => x.age === "30-40" || x.age === "40-50").reduce((t, x) => t + x.share, 0), cols = ["var(--s1)", "var(--s2)", "var(--s3)", "var(--s4)", "var(--s5)"];
      out.push({ id: "aud_age", title: "房貸借款人年齡", big: T("30–50 歲 {v}%", { v: R.fmt(core, 1) }), sub: T("{m} 新承做房貸 {n} 人；房貸壽險的主要客群", { m: ma.latest, n: R.fmt(ma.total) }), chartTitle: "新承做房貸借款人年齡結構（人數占比，每月）",
        note: c.filter((x) => /新承做房貸借款人|60 歲以上的新房貸/.test(x)).map((x) => window.I18N.d(x)).join(window.I18N.lang === "en" ? " " : ""), ...aSrc(ma.source),
        draw: (el) => R.stack100(el, ma.monthly.slice(-24).map((m) => { const t = ma.ages.reduce((s, a) => s + (m[a] || 0), 0) || 1; return { label: ym(m.m), note: T("新承做 {n} 人", { n: R.fmt(t) }), parts: Object.fromEntries(ma.ages.map((a) => [a, Math.round(((m[a] || 0) / t) * 1000) / 10])) }; }), ma.ages.map((a, i) => ({ k: a, name: ageL(a), color: cols[i % cols.length] }))),
        sheets: () => [{ name: "房貸借款人年齡", rows: [["年齡", `${ma.latest} 人數`, "占比%", "平均每人新增房貸（萬元）", "平均利率%", "近12月占比%", "前12月占比%"], ...g.map((x) => [x.age, x.n, x.share, x.avg_loan, x.rate, x.share12, x.share12_prev ?? ""])] },
          { name: "每月人數", rows: [["月份", ...ma.ages], ...ma.monthly.map((m) => [m.m, ...ma.ages.map((a) => m[a] ?? "")])] }] });
      out.push({ id: "aud_loan", title: "各年齡平均房貸金額", big: `${R.fmt(Math.max(...g.map((x) => x.avg_loan || 0)))} 萬`, sub: T("{m}，{a}每人新增房貸最高；決定房貸壽險的保額", { m: ma.latest, a: ageL(g.reduce((m, x) => ((x.avg_loan || 0) > (m.avg_loan || 0) ? x : m), g[0]).age) }), chartTitle: T("{m} 各年齡新承做房貸平均金額（萬元／人）", { m: ma.latest }),
        note: T("平均每人新增房貸：{list}。房貸壽險保額通常對應貸款金額，可依年齡層設計保額級距。", { list: g.map((x) => T("{a} {v}（利率 {r}%）", { a: ageL(x.age), v: `${R.fmt(x.avg_loan)} 萬元`, r: x.rate.toFixed(2) })).join(SEP()) }), ...aSrc(ma.source),
        draw: (el) => R.hbar(el, g.map((x) => ({ label: ageL(x.age), value: x.avg_loan, color: "var(--accent)", note: T("{n} 人・利率 {r}%", { n: R.fmt(x.n), r: x.rate.toFixed(2) }) })), { unit: " 萬", fmt: (x) => R.fmt(x) }),
        sheets: () => [{ name: "各年齡平均房貸", rows: [["年齡", "人數", "平均每人新增房貸（萬元）", "平均利率%"], ...g.map((x) => [x.age, x.n, x.avg_loan, x.rate])] }] });
    }
    const mt = au.mortgage_terms;
    if (mt && mt.quarters.length) {
      const q = mt.quarters, b = q[q.length - 1];
      out.push({ id: "aud_terms", title: "新承做房貸條件", big: `${R.fmt(b.limit)} 萬`, sub: T("{q} 平均授信額度；核貸成數 {l}%、女性借款人 {f}%", { q: b.q, l: b.ltv.toFixed(1), f: b.female }), chartTitle: "新承做房貸平均授信額度（萬元，每季）",
        note: c.find((x) => x.includes("平均授信額度")) || "", ...aSrc(mt.source),
        draw: (el) => R.columns(el, q.map((x) => ({ label: x.q.slice(2), value: x.limit, note: T("核貸成數 {l}%・利率 {r}%・女性 {f}%", { l: x.ltv, r: x.rate, f: x.female }), color: "var(--accent)" })), { unit: "萬元", width: 1000, height: 380, big: true, aria: "新承做房貸平均授信額度" }),
        sheets: () => [{ name: "新承做房貸條件", rows: [["季", "樣本數", "平均授信額度（萬元）", "平均鑑估值（萬元）", "核貸成數%", "利率%", "平均建物面積 m²", "女性借款人%"], ...q.map((x) => [x.q, x.n, x.limit, x.value, x.ltv, x.rate, x.area, x.female])] }] });
    }
    const ms = au.mortgage_stock;
    if (ms) {
      const o = ms.groups.find((x) => /^65/.test(x.age));
      out.push({ id: "aud_stock", title: "有房貸的人（存量）", big: `${R.fmt(ms.total / 10000, 0)} 萬人`, sub: o ? T("{y} 年底，65 歲以上 {n}（{s}%）", { y: ms.year, n: `${R.fmt(o.n / 10000, 1)} 萬人`, s: o.share }) : T("{y} 年底", { y: ms.year }), chartTitle: T("{y} 年底房貸借款人年齡分布（人）", { y: ms.year }),
        note: c.find((x) => x.includes("有房貸的人")) || "", ...aSrc(ms.source),
        draw: (el) => R.hbar(el, ms.groups.map((x) => ({ label: ageL(x.age), value: x.n, color: "var(--accent)", note: T("占 {s}%・房貸餘額 {b}", { s: x.share, b: `${R.fmt(x.bal)} 億元` }) })), { unit: " 人", fmt: (x) => R.fmt(x) }),
        sheets: () => [{ name: "房貸借款人存量", rows: [["年齡", "人數", "占比%", "房貸餘額（億元）"], ...ms.groups.map((x) => [x.age, x.n, x.share, x.bal])] }] });
    }
    const po = au.population;
    if (po) {
      const n = po.national;
      out.push({ id: "aud_pop", title: "人口高齡化", big: `${R.fmt(n.p65, 1)}%`, sub: T("{y} 年底 65 歲以上人口占比；年金與退休規劃的客群", { y: po.year }), chartTitle: T("{y} 年底各縣市 65 歲以上人口占比（%）", { y: po.year }),
        note: c.find((x) => x.includes("65 歲以上人口")) || "", ...aSrc(po.source),
        draw: (el) => R.hbar(el, po.areas.map((x) => ({ label: x.area, value: x.p65, color: "var(--accent)", note: T("人口 {p}・0–14 歲 {a}%・扶養比 {d}%", { p: `${R.fmt(x.pop / 10000, 0)} 萬人`, a: x.p0_14, d: x.dep }) })), { unit: "%", fmt: (x) => x.toFixed(1) }),
        sheets: () => [{ name: "人口年齡結構", rows: [["地區", "人口", "戶數", "0-14歲%", "15-64歲%", "65歲以上%", "扶養比%"], ...[n, ...po.areas].map((x) => [x.area, x.pop, x.households, x.p0_14, x.p15_64, x.p65, x.dep])] }] });
    }
    return out.map((o) => ({ ...o, group: "audience" }));
  };

  // ---------- 總體經濟指標（FRED、中央銀行；insurance-intel 每天抓）----------
  const pp = (v) => (v > 0 ? T("升 {v}", { v: Math.abs(v).toFixed(2) }) : v < 0 ? T("降 {v}", { v: Math.abs(v).toFixed(2) }) : T("持平")); // 百分點變動
  const ym = (m) => m.slice(2).replace("-", "/");
  const ymFull = (m) => m.replace("-", "/");   // 可縮放的長期圖：標籤寫完整年份
  const valsAt = (monthly, ms) => { const mp = new Map(monthly); return ms.map((m) => (mp.has(m) ? mp.get(m) : null)); };
  // 可縮放的圖：months＝全部月份；draw(el, 這次要畫的月份, 拖曳放大的回呼)
  const zoomLine = (opts) => (el, ms, onZoom) => R.lineChart(el, Object.assign({ width: 1000, height: 380, big: true, onZoom }, opts(ms)));
  const macroItems = () => {
    const mc = X && X.macro; if (!mc || !mc.series) return [];
    const S = mc.series, u10 = S.ust10, u2 = S.ust2, fed = S.fed, fx = S.usdtwd, out = [];
    const mSrc = (s) => ({ src: srcLink(s.source, s.page), upd: s.latest[0] });
    // 依某個序列的月份對齊其他序列（缺值沿用前一個月）
    const align = (months, s) => { const mp = new Map(s.monthly); let last = null; return months.map((m) => (mp.has(m) ? (last = mp.get(m)) : last)); };
    if (u10) {
      const months = u10.monthly.map((x) => x[0]), d1 = u10.latest[1] - u10.m1[1], dy = u10.latest[1] - u10.y1[1];
      const defs = [[u10, "10 年期", "var(--s1)", { strong: true }], [u2, "2 年期", "var(--s2)", {}], [fed, "Fed 上限", "var(--s3)", { dash: true }]].filter((d) => d[0]);
      const serAt = (ms) => defs.map(([s, short, color, ex]) => Object.assign({ name: s.name, short, values: valsAt(s.monthly, ms), color }, ex));
      const ser = serAt(months);
      const lc = fed && fed.last_change;
      out.push({ id: "ust", title: "美國公債殖利率", big: `${u10.latest[1].toFixed(2)}%`, sub: T("10 年期（{d}），一個月{a}、一年{b} 個百分點", { d: u10.latest[0], a: pp(d1), b: pp(dy) }), chartTitle: "美國公債殖利率與聯準會利率（%，月底）",
        note: [window.I18N.d(mc.conclusions.find((c) => c.startsWith("美國 10 年期"))), u2 ? T("2 年期 {a}%，10 年減 2 年利差 {b} 個百分點。", { a: u2.latest[1].toFixed(2), b: (u10.latest[1] - u2.latest[1]).toFixed(2) }) : "",
          lc ? T(lc.to > lc.from ? "聯準會利率目標上限 {a}%，{d} 由 {f}% 調升。" : "聯準會利率目標上限 {a}%，{d} 由 {f}% 調降。", { a: fed.latest[1].toFixed(2), d: lc.date, f: lc.from.toFixed(2) }) : ""].filter(Boolean).join(window.I18N.lang === "en" ? " " : ""), ...mSrc(u10),
        months, draw: zoomLine((ms) => ({ labels: ms.map(ymFull), series: serAt(ms), unit: "%", yFmt: (x) => x.toFixed(2), aria: "美國公債殖利率" })),
        sheets: () => [{ name: "美國利率", rows: [["月份", ...ser.map((s) => `${s.name}%`)], ...months.map((m, i) => [m, ...ser.map((s) => s.values[i] ?? "")])] }] });
    }
    if (fed && fed.last_change) {
      const lc = fed.last_change;
      out.push({ id: "fed", title: "聯準會利率變動", big: `${fed.latest[1].toFixed(2)}%`, sub: T(lc.to > lc.from ? "目標區間上限；{d} 由 {f}% 調升" : "目標區間上限；{d} 由 {f}% 調降", { d: lc.date, f: lc.from.toFixed(2) }), chartTitle: "聯準會聯邦基金利率目標上限（%，月底）",
        note: T("目前上限 {a}%，一年前 {b}%。最近一次變動在 {d}，由 {f}% 改為 {t}%。", { a: fed.latest[1].toFixed(2), b: fed.y1[1].toFixed(2), d: lc.date, f: lc.from.toFixed(2), t: lc.to.toFixed(2) }), ...mSrc(fed),
        months: fed.monthly.map((x) => x[0]),
        draw: zoomLine((ms) => ({ labels: ms.map(ymFull), series: [{ name: fed.name, values: valsAt(fed.monthly, ms), color: "var(--s3)", strong: true }], unit: "%", yFmt: (x) => x.toFixed(2), area: true, aria: fed.name })),
        sheets: () => [{ name: "聯準會利率", rows: [["月份", "目標上限%"], ...fed.monthly] }] });
    }
    if (mc.spread && mc.spread.length) {
      const sp = mc.spread, b = sp[sp.length - 1];
      out.push({ id: "spread", title: "宣告利率與美債利差", big: T("{v} 個百分點", { v: sgn(b.spread, 2) }), sub: T("{m} 美元利變宣告利率中位數 {a}%，美債 10 年期 {b}%", { m: b.m, a: fmtMetric(b.declared, "declared_rate", { mode: "unified", unit: "" }), b: b.ust10.toFixed(2) }), chartTitle: "美元利變宣告利率（市場中位數）與美債 10 年期殖利率（%）",
        note: mc.conclusions.find((c) => c.startsWith("美元利變")) || "", src: `${srcLink(u10 ? u10.source : "FRED", u10 && u10.page)}${T("；宣告利率：各公司官網公告")}`, upd: b.m,
        draw: (el) => R.lineChart(el, { labels: sp.map((x) => ym(x.m)), series: [{ name: "美債 10 年期", values: sp.map((x) => x.ust10), color: "var(--s1)" }, { name: "宣告利率中位數", values: sp.map((x) => x.declared), color: "var(--s2)", strong: true }, { name: "利差", values: sp.map((x) => x.spread), color: "var(--s4)", dash: true }], unit: "%", yFmt: (x) => fmtMetric(x, "declared_rate", { mode: "unified", unit: "" }), width: 1000, height: 380, big: true, aria: "宣告利率與美債" }),
        sheets: () => [{ name: "宣告利率與美債", rows: [["月份", "宣告利率中位數%", "美債10年%", "利差（百分點）"], ...sp.map((x) => [x.m, x.declared, x.ust10, x.spread])] }] });
    }
    if (mc.cbc && mc.cbc.steps && mc.cbc.steps.length) {
      const c = mc.cbc, st = c.steps, L = c.latest;
      out.push({ id: "cbc", title: "台灣央行利率", big: `${L[1].toFixed(3)}%`, sub: c.prev ? T("重貼現率；{d} 起（前次 {p}%）", { d: L[0], p: c.prev[1].toFixed(3) }) : T("重貼現率；{d} 起", { d: L[0] }), chartTitle: "中央銀行利率（%，每次調整）",
        note: mc.conclusions.find((x) => x.startsWith("台灣央行")) || "", src: srcLink(c.source, c.page), upd: L[0],
        draw: (el) => R.lineChart(el, { labels: st.map((x) => x[0].slice(0, 7).replace("-", "/")), series: [{ name: "重貼現率", values: st.map((x) => x[1]), color: "var(--s1)", strong: true }, { name: "擔保放款融通利率", values: st.map((x) => x[2]), color: "var(--s2)" }, { name: "短期融通利率", values: st.map((x) => x[3]), color: "var(--s3)" }], unit: "%", yFmt: (x) => x.toFixed(3), width: 1000, height: 380, big: true, aria: "中央銀行利率" }),
        sheets: () => [{ name: "央行利率", rows: [["調整日", "重貼現率%", "擔保放款融通利率%", "短期融通利率%"], ...st] }] });
    }
    if (fx) {
      const months = fx.monthly.slice(-36), chg = ((fx.latest[1] - fx.y1[1]) / fx.y1[1]) * 100;
      out.push({ id: "usdtwd", title: "美元兌新台幣", big: fx.latest[1].toFixed(2), sub: T(chg >= 0 ? "{d}，一年前 {v}（新台幣貶值 {c}%）" : "{d}，一年前 {v}（新台幣升值 {c}%）", { d: fx.latest[0], v: fx.y1[1].toFixed(2), c: Math.abs(chg).toFixed(1) }), chartTitle: "美元兌新台幣（月底）",
        note: mc.conclusions.find((x) => x.startsWith("美元兌新台幣")) || "", ...mSrc(fx),
        months: fx.monthly.map((x) => x[0]),
        draw: zoomLine((ms) => ({ labels: ms.map(ymFull), series: [{ name: fx.name, values: valsAt(fx.monthly, ms), color: "var(--s2)", strong: true }], yFmt: (x) => x.toFixed(2), area: true, aria: fx.name })),
        sheets: () => [{ name: "美元兌新台幣", rows: [["月份", "匯率"], ...fx.monthly] }] });
    }
    return out.map((o) => ({ ...o, group: o.id === "usdtwd" ? "fx" : "yields" })).concat(moreMacro(mc));
  };

  // ---------- 更多總體指標：殖利率曲線、主要市場公債、匯率、物價與薪資、信用與風險、資產報酬 ----------
  const SHORT_SRC = (s) => ({ src: srcLink(s.source, s.page), upd: s.latest[0] });
  const fmtN = (v, dec) => (v == null ? "—" : R.fmt(v, dec));
  const pct = (v, dec = 2, sign = false) => (v == null ? "—" : `${sign && v > 0 ? "+" : ""}${v.toFixed(dec)}%`);
  // 多條線共用月份：所有序列的月份聯集，截到每條都有資料的最後一個月（避免線尾沒有值）
  const monthsAll = (list) => {
    const end = list.map((s) => s.monthly[s.monthly.length - 1][0]).sort()[0];
    return [...new Set(list.flatMap((s) => s.monthly.map((x) => x[0])))].filter((m) => m <= end).sort();
  };
  // 圖例的地名：「台灣」在字典裡是公司（台灣人壽），這裡指國家，英文要寫 Taiwan
  const place = (s) => (window.I18N.lang === "en" && s === "台灣" ? "Taiwan" : T(s));
  const COLORS = ["var(--s1)", "var(--s2)", "var(--s3)", "var(--s4)", "var(--s5)", "var(--s7)"];
  function moreMacro(mc) {
    const S = mc.series, out = [];
    // 單一序列
    const one = (id, group, sid, title, dec, unit = "") => {
      const s = S[sid]; if (!s) return;
      const f = (v) => `${fmtN(v, dec)}${unit}`;
      out.push({ id, group, title, big: f(s.latest[1]), chartTitle: T("{n}（月底）", { n: T(s.name) }),
        note: T("{n} {v}（{d}），一個月前 {a}，一年前 {b}。", { n: T(s.name), v: f(s.latest[1]), d: s.latest[0], a: s.m1 ? f(s.m1[1]) : "—", b: s.y1 ? f(s.y1[1]) : "—" }), ...SHORT_SRC(s),
        months: s.monthly.map((x) => x[0]),
        draw: zoomLine((ms) => ({ labels: ms.map(ymFull), series: [{ name: T(s.name), values: valsAt(s.monthly, ms), color: "var(--s1)", strong: true }], yFmt: (x) => fmtN(x, dec), area: true, aria: s.name })),
        sheets: () => [{ name: title.slice(0, 28), rows: [[T("月份"), `${s.name}${s.unit ? `（${s.unit}）` : ""}`], ...s.monthly] }] });
    };
    // 多條線（例：台灣與美國的 CPI 年增率）；big 用第一條
    const many = (id, group, title, list, chartTitle, { dec = 2, sign = true } = {}) => {
      const ss = list.map(([sid, short]) => S[sid] && { s: S[sid], short }).filter(Boolean); if (!ss.length) return;
      const months = monthsAll(ss.map((x) => x.s)), f = (v) => pct(v, dec, sign);
      out.push({ id, group, title, big: `${place(ss[0].short)} ${f(ss[0].s.latest[1])}`, chartTitle,
        note: ss.map((x) => T("{n} {v}（{d}）", { n: T(x.s.name), v: f(x.s.latest[1]), d: x.s.latest[0].slice(0, 7) })).join(SEP()) + (window.I18N.lang === "en" ? "." : "。"),
        src: [...new Map(ss.map((x) => [x.s.source, srcLink(x.s.source, x.s.page)])).values()].join(SEP()),   upd: ss.map((x) => x.s.latest[0]).sort().pop(),   // src：同一個來源只列一次
        months, draw: zoomLine((ms) => ({ labels: ms.map(ymFull), series: ss.map((x, i) => ({ name: T(x.s.name), short: place(x.short), values: valsAt(x.s.monthly, ms), color: COLORS[i], strong: i === 0 })), unit: "%", yFmt: (x) => x.toFixed(dec), aria: title })),
        sheets: () => [{ name: title.slice(0, 28), rows: [[T("月份"), ...ss.map((x) => `${x.s.name}%`)], ...months.map((m) => [m, ...ss.map((x) => valsAt(x.s.monthly, [m])[0] ?? "")])] }] });
    };
    // 公債殖利率
    const cv = mc.curve;
    if (cv) {
      const P = cv.points, y10 = P.find((p) => p.y === 10), y2 = P.find((p) => p.y === 2), lab = P.map((p) => T("{y} 年", { y: p.y }));
      out.push({ id: "curve", group: "yields", title: "美國公債殖利率曲線", big: T("10 年 {v}%", { v: y10.now.toFixed(2) }), chartTitle: T("美國公債殖利率曲線（1–30 年，{d}）", { d: cv.date }),
        note: T("1 年 {a}%、10 年 {b}%、30 年 {c}%；10 年減 2 年利差 {s} 個百分點（一年前 {p}）。", { a: P[0].now.toFixed(2), b: y10.now.toFixed(2), c: P[P.length - 1].now.toFixed(2), s: (y10.now - y2.now).toFixed(2), p: (y10.y1 - y2.y1).toFixed(2) }),
        src: srcLink(S.ust10.source, "https://fred.stlouisfed.org/series/DGS10"), upd: cv.date,
        draw: (el) => R.lineChart(el, { labels: lab, series: [{ name: T("現在"), values: P.map((p) => p.now), color: "var(--s1)", strong: true }, { name: T("一個月前"), values: P.map((p) => p.m1), color: "var(--s3)", dash: true }, { name: T("一年前"), values: P.map((p) => p.y1), color: "var(--s2)" }], unit: "%", yFmt: (x) => x.toFixed(2), width: 1000, height: 380, big: true, aria: "殖利率曲線" }),
        sheets: () => [{ name: "殖利率曲線", rows: [[T("年期"), T("現在%"), T("一個月前%"), T("一年前%")], ...P.map((p) => [p.y, p.now, p.m1, p.y1])] }] });
    }
    many("global10", "yields", "主要市場 10 年期公債殖利率", [["ust10", "美國"], ["de10", "德國"], ["jp10", "日本"], ["gb10", "英國"], ["au10", "澳洲"], ["tw10", "台灣"]], "主要市場 10 年期公債殖利率（%，月）", { sign: false });
    // 匯率
    one("twd_jpy", "fx", "twd_jpy", "新台幣兌日圓", 3);
    one("twd_eur", "fx", "twd_eur", "新台幣兌歐元", 2);
    one("twd_cny", "fx", "twd_cny", "新台幣兌人民幣", 3);
    one("twd_aud", "fx", "twd_aud", "新台幣兌澳幣", 2);
    one("twd_gbp", "fx", "twd_gbp", "新台幣兌英鎊", 2);
    one("dxy", "fx", "dxy", "美元指數", 1);
    // 物價與薪資（年增率）
    many("cpi", "prices", "消費者物價", [["tw_cpi", "台灣"], ["us_cpi", "美國"]], "消費者物價指數年增率（%）");
    many("medcpi", "prices", "醫療保健物價", [["tw_med", "台灣"], ["us_med", "美國"]], "醫療保健物價年增率（%）");
    many("medcost", "prices", "醫療服務與藥品", [["tw_medfee", "台灣醫療費用"], ["tw_drug", "台灣藥品"], ["us_medsvc", "美國醫療服務"], ["us_medgoods", "美國藥品"]], "醫療服務與藥品價格年增率（%）");
    many("wage", "prices", "薪資成長", [["tw_wage", "台灣"], ["tw_wage_fin", "台灣金融保險業"], ["us_wage", "美國時薪"]], "薪資年增率（%）");
    // 信用與風險
    many("credit", "credit", "公司債信用利差", [["ig_oas", "投資級"], ["baa10y", "Baa"]], "公司債信用利差（百分點）", { sign: false });
    many("default", "credit", "違約風險", [["hy_oas", "高收益債"], ["ccc_oas", "CCC 級以下"]], "高收益債與 CCC 級債券利差（百分點）", { sign: false });
    one("bondvol", "credit", "bond_vol", "債券波動率", 0, " bp");
    one("vix", "credit", "vix", "股市波動率 VIX", 2);
    // 資產報酬與波動
    const A = mc.assets;
    if (A && A.length) {
      const sp = A[0], months = [...new Set(A.flatMap((a) => (a.monthly || a.path).map((x) => x[0])))].sort();
      out.push({ id: "assets", group: "assets", title: "主要資產報酬與波動", big: `${T(sp.name.replace("美股 ", ""))} ${pct(sp.ret_1y, 1, true)}`, chartTitle: T("主要資產走勢（區間起點＝100）"), months, span: 12,
        note: A.map((a) => T("{n} 一年 {r}、波動 {v}", { n: T(a.name), r: pct(a.ret_1y, 1, true), v: pct(a.vol_1y, 1) })).join(SEP()) + (window.I18N.lang === "en" ? "." : "。"),
        src: srcLink("FRED（聖路易聯準銀行）", "https://fred.stlouisfed.org/"), upd: A.map((a) => a.latest[0]).sort().pop(),
        draw: (el, ms = months.slice(-12), onZoom) => {
          el.innerHTML = `<div id="asC"></div><div class="tw tw-plain" style="margin-top:20px"><table class="t t-lg"><thead><tr><th>${T("資產")}</th><th class="num">${T("近一年報酬")}</th><th class="num">${T("今年以來")}</th><th class="num">${T("年化波動")}</th><th class="num">${T("一年最大跌幅")}</th></tr></thead><tbody>${A.map((a) => `<tr><td>${esc(T(a.name))}</td><td class="num">${pct(a.ret_1y, 1, true)}</td><td class="num">${pct(a.ret_ytd, 1, true)}</td><td class="num">${pct(a.vol_1y, 1)}</td><td class="num">${pct(a.mdd_1y, 1)}</td></tr>`).join("")}</tbody></table></div>`;
          // 每個資產以「區間內第一個有資料的月份」＝100，換區間就重新換算
          const ser = A.map((a, i) => { const v = valsAt(a.monthly || a.path, ms), base = v.find((x) => x != null); return { name: T(a.name), values: v.map((x) => (x == null || !base ? null : Math.round((x / base) * 1000) / 10)), color: COLORS[i % COLORS.length], strong: i === 0 }; });
          const asC = el.querySelector("#asC"); asC._lcHidden = el._asHidden = el._asHidden || new Set();   // 勾選要看的資產：換期間重畫時保留
          R.lineChart(asC, { labels: ms.map(ymFull), series: ser, yFmt: (x) => R.fmt(x, 0), width: 1000, height: 380, big: true, aria: "主要資產走勢", onZoom });
        },
        sheets: () => [{ name: "資產報酬與波動", rows: [[T("資產"), T("近一年報酬%"), T("今年以來%"), T("年化波動%"), T("一年最大跌幅%"), T("最新日期")], ...A.map((a) => [a.name, a.ret_1y, a.ret_ytd, a.vol_1y, a.mdd_1y, a.latest[0]])] }] });
    }
    return out;
  }

  // ---------- 總覽：分類收合，點開才看到數字 ----------
  const GROUPS = [["premium", "保費收入"], ["peers", "通路與同業"], ["rates", "宣告利率與商品條款"], ["audience", "目標客群"], ["yields", "公債殖利率與利率政策"],
    ["fx", "匯率"], ["prices", "物價與薪資"], ["credit", "信用與風險"], ["assets", "資產報酬與波動"]];
  const GROUP_OF = { income: "premium", monthly: "premium", annual: "premium", channel: "peers", fx: "peers", supply: "peers", growth: "peers", keep: "peers" };
  const OPEN_KEY = "radar-market-open";
  const opened = () => { try { return new Set(JSON.parse(sessionStorage.getItem(OPEN_KEY) || "[]")); } catch (e) { return new Set(); } };
  const CHEV = `<svg width="18" height="18" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const grid = (list) => `<div class="mk-grid">${list.map((x) => `<a class="mk-card" href="#market?item=${x.id}"><span class="mk-t">${esc(T(x.title))}</span><span class="mk-big tnum">${esc(x.big)}</span><span class="mk-go" aria-hidden="true">→</span></a>`).join("")}</div>`;
  R.marketItems = () => (X ? ITEMS().map(({ id, title }) => ({ id, title })) : []);   // 任務的資料建議用（js/task-refs.js）
  R.ROUTES.market = (v) => {
    if (!X) { v.innerHTML = `<div class="callout crit">找不到真實資料檔 real-data.js。</div>`; return; }
    const ORDER = ["curve", "ust", "global10", "fed", "cbc", "spread"], rank = (x) => (ORDER.includes(x.id) ? ORDER.indexOf(x.id) : 99);
    const items = ITEMS().map((x) => ({ ...x, group: x.group || GROUP_OF[x.id] || "peers" })).sort((a, b) => (a.group === "yields" && b.group === "yields" ? rank(a) - rank(b) : 0)), it = items.find((x) => x.id === R.param("item"));
    // 第二層：單一數據頁
    if (it) {
      const n = (it.months || []).length;
      const spans = n > 13 ? [[12, "1 年"], [36, "3 年"], [60, "5 年"], [120, "10 年"], [240, "20 年"]].filter(([k]) => k < n).concat([["all", "全部"]]) : [];
      v.innerHTML = `<div class="ph"><div class="row" style="gap:12px"><a class="btn ghost back" href="#market">${T("← 返回")}</a></div><div class="acts"><button class="btn" id="mkX">${T("匯出數據 Excel")}</button></div></div>
        <section class="card mk-page"><div class="mk-head"><h1 class="sec-h mk-h">${esc(T(it.chartTitle))}</h1>${spans.length ? `<div class="seg mk-range" role="group" aria-label="${T("期間")}">${spans.map(([n, l]) => `<button type="button" data-span="${n}">${T(l)}</button>`).join("")}</div>` : ""}</div><div id="mkChart" class="chart-xl"${spans.length ? ` title="${T("在圖上拖曳可以放大一段期間")}"` : ""}></div>
          ${it.note ? `<div class="rule-note">${esc(it.note)}</div>` : ""}
          <div class="mk-src"><span>${T("來源：")}${it.src}</span><span>${T("更新：")}${esc(it.upd)}</span></div></section>`;
      const box = R.$("#mkChart", v);
      if (!spans.length) it.draw(box);
      else {   // 期間按鈕＋拖曳放大：都是從全部月份切出一段重畫
        let sel;
        const draw = () => it.draw(box, sel, (a, b) => { sel = sel.slice(a, b + 1); mark(null); draw(); });
        const mark = (n) => R.$$("[data-span]", v).forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.span === String(n))));
        const pick = (n) => { sel = n === "all" ? it.months.slice() : it.months.slice(-n); mark(n); draw(); };
        R.$$("[data-span]", v).forEach((b) => (b.onclick = () => pick(b.dataset.span === "all" ? "all" : +b.dataset.span)));
        pick(it.months.length > (it.span || 36) ? it.span || 36 : "all");
      }
      R.$("#mkX", v).onclick = () => R.exportXLSX(`市場數據_${it.title}.xlsx`, it.sheets());
      return;
    }
    // 第一層：分類清單，點分類展開卡片
    const op = opened();
    v.innerHTML = `<div class="ph"><div class="ph-row"><h1>${T("市場數據")}</h1><button class="btn lg" id="mkX">${T("匯出數據 Excel")}</button></div></div>
      <div class="mk-acc">${GROUPS.map(([k, name]) => { const list = items.filter((x) => x.group === k); if (!list.length) return ""; const o = op.has(k);
        return `<section class="mk-sec${o ? " open" : ""}"><button type="button" class="mk-sec-h" data-sec="${k}" aria-expanded="${o}" aria-controls="mks-${k}"><span>${esc(T(name))}</span>${CHEV}</button>
          <div class="mk-sec-b" id="mks-${k}"${o ? "" : " hidden"}>${grid(list)}</div></section>`; }).join("")}</div>`;
    R.$$("[data-sec]", v).forEach((b) => (b.onclick = () => {
      const sec = b.parentElement, o = !sec.classList.contains("open"), set = opened();
      sec.classList.toggle("open", o); b.setAttribute("aria-expanded", String(o)); sec.querySelector(".mk-sec-b").hidden = !o;
      if (o) set.add(b.dataset.sec); else set.delete(b.dataset.sec);
      try { sessionStorage.setItem(OPEN_KEY, JSON.stringify([...set])); } catch (e) { /* 忽略 */ }
    }));
    R.$("#mkX", v).onclick = () => { const seen = new Set(); R.exportXLSX("市場數據.xlsx", items.flatMap((x) => x.sheets()).filter((sh) => (seen.has(sh.name) ? false : seen.add(sh.name)))); };
  };

  // ================= H. COMPANIES =================
  // 表格：各類商品張數（「128 張」）、有上架的銀行家數（「3 家」）；資料庫有收錄的才有數字，沒有顯示「—」；排序依與法巴的重疊度
  const self = () => R.co("cardif");
  const overlap = (c) => { const s = self(); const lines = c.lines.filter((l) => s.lines.includes(l) || l === "usd"); const ch = c.channels.filter((x) => s.channels.includes(x)); return { lines, ch, score: lines.length * 2 + ch.length }; };
  const coStats = (id) => { const ps = R.allProducts().filter((p) => p.co === id); const by = {}; ps.forEach((p) => (by[p.line] = (by[p.line] || 0) + 1)); return { by, banks: new Set(ps.flatMap((p) => p.banks || [])).size, n: ps.length }; };
  const dash = (n, kind) => (n ? R.count(n, kind) : "—");
  R.ROUTES.companies = (v) => {
    const list = D.COMPANIES.filter((c) => !c.self).map((c) => ({ c, o: overlap(c), n: R.allNews().filter((n) => n.co.includes(c.id) && R.daysAgo(n.d) <= 30).length })).sort((a, b) => b.o.score - a.o.score || b.n - a.n);
    const row = (c, cls) => { const st = coStats(c.id); return `<tr class="click ${cls}" data-open-co="${c.id}"><td>${esc(c.name)}</td><td>${esc(T(c.type))}</td>${Object.keys(D.LINES).map((l) => `<td class="num">${dash(st.by[l], "product")}</td>`).join("")}<td class="num">${dash(st.banks, "bank")}</td></tr>`; };
    v.innerHTML = `<div class="ph"><div><h1>${T("競爭公司")}</h1></div></div>
      <section class="card list-card"><div class="tw tw-plain"><table class="t t-lg co-t"><thead><tr><th>${T("公司")}</th><th>${T("類型")}</th>${Object.values(D.LINES).map((l) => `<th class="num">${esc(T(l.name))}</th>`).join("")}<th class="num">${T("銀行通路")}</th></tr></thead><tbody>
        ${row(self(), "self")}${list.map(({ c }) => row(c, "")).join("")}</tbody></table></div></section>`;
    const cid = R.param("co"); if (cid && D.COMPANIES.some((c) => c.id === cid)) R.openCompany(cid); // 從任務的資料建議連過來
  };
  R.openCompany = (id) => {
    const c = R.co(id); if (!c) return;
    const prods = R.allProducts().filter((p) => p.co === id);
    const news = R.allNews().filter((n) => n.co.includes(id));
    const followBtn = () => (c.self ? "" : `<button class="btn primary co-follow" type="button" id="coW">${T(R.isFollowing(id) ? "已追蹤 ✓" : "追蹤這家公司")}</button>`);
    const k = c.k7191;
    R.openSheet({ title: esc(c.name), cls: "co-sheet", head: followBtn(), body: `
        ${k ? `<section><div class="co-kpis"><div class="co-kpi"><span class="lab">${T("保費收入變動率（{p}）", { p: esc(k.period) })}</span><span class="val tnum">${fmtSignedMetric(k.growth, "kpi_rate", { company: c.id, unit: "" })}<small>%</small></span><span class="sub">${T("中位數 {m}%", { m: fmtMetric(k.median, "kpi_rate", { mode: "unified", unit: "" }) })}</span></div>
          <div class="co-kpi"><span class="lab">${T("變動率排名")}</span><span class="val tnum">${k.rank}<small>／${k.n}</small></span><span class="sub">${T("{n} 家壽險公司", { n: k.n })}</span></div>
          <div class="co-kpi"><span class="lab">${T("13 個月繼續率")}</span><span class="val tnum">${fmtMetric(k.keep, "kpi_rate", { company: c.id, unit: "" })}<small>%</small></span><span class="sub">${T("第 {r} 名", { r: k.keepRank ?? "—" })}</span></div></div>
          <p class="co-src">${T("來源：保險局壽險財務業務指標（7191）")}</p></section>` : ""}
        <section class="co-sec"><h3>${T("基本資料")}</h3><table class="t kv-t"><tbody><tr><th scope="row">${T("類型")}</th><td>${esc(T(c.type))}</td></tr><tr><th scope="row">${T("母集團")}</th><td>${esc(c.group)}</td></tr><tr><th scope="row">${T("主力通路")}</th><td>${esc(c.channels.map((x) => T(x)).join(SEP()) || "—")}</td></tr><tr><th scope="row">${T("主力險種")}</th><td>${esc(c.lines.map((l) => T(D.LINES[l].name)).join(SEP()) || "—")}</td></tr></tbody></table></section>
        ${coBrief(c, prods) ? `<section class="co-sec"><h3>${T("這家公司最近在打什麼")}</h3><p class="co-brief">${esc(coBrief(c, prods))}</p></section>` : ""}
        ${c.facts.length ? `<section class="co-sec"><h3>${T("公開資訊與策略發言")}</h3><ul class="co-facts">${c.facts.map((f) => `<li>${esc(f.t)} <a href="${esc(f.url)}" target="_blank" rel="noopener">${T("來源 ↗")}</a></li>`).join("")}</ul></section>` : ""}
        <section class="co-sec"><h3>${T("商品（{n}）", { n: prods.length })}</h3>${prods.length ? `<div class="rel-chips">${prods.slice(0, 24).map((p) => `<a class="rel-chip" href="#product?id=${encodeURIComponent(p.id)}">${esc(R.pname(p))}</a>`).join("")}</div>${prods.length > 24 ? `<button class="btn co-all" type="button" id="coAll">${T("看全部 {n} 張 →", { n: prods.length })}</button>` : ""}` : `<p class="muted">${T("資料庫中尚無商品")}</p>`}</section>
        <section class="co-sec"><h3>${T("近期情報（{n}）", { n: news.length })}</h3>${news.length ? `<div class="nlist">${news.slice(0, 6).map(R.newsRow).join("")}</div>` : `<p class="muted">${T("沒有相關情報")}</p>`}</section>`,
      mount: (el) => {
        const sheet = el.closest(".sheet"), w = sheet.querySelector("#coW");
        if (w) w.onclick = () => { if (R.isFollowing(id)) R.unfollow(id); else { R.follow(id); R.toast(T("已追蹤{name}，有新聞時會通知你", { name: c.name })); } w.textContent = T(R.isFollowing(id) ? "已追蹤 ✓" : "追蹤這家公司"); };
        const all = el.querySelector("#coAll"); if (all) all.onclick = () => { R.productFilter({ company: id }); R.go("products"); };
      } });
  };
})();
