/* views-market.js — E 市場數據、H 競爭公司 */
(function () {
  const T = (s, vars) => window.I18N.t(s, vars); // 介面文字翻譯（js/i18n.js）；這個檔案的 t 常被當區域變數，所以用 T
  const R = window.R, D = R.D, esc = R.esc, M = D.MARKET;

  const X = R.REAL ? R.REAL.market : null;
  const dem = X && X.demand, sup = X && X.supply, com = X && X.companies;
  const LINES5 = ["個人壽險", "個人年金", "個人健康", "個人傷害", "團體保險"];
  const peerCos = () => D.COMPANIES.filter((c) => c.k7191);
  // 公司近況（規則整理，全部來自真實資料）：商品結構、銀行上架、宣告利率、公司指標、近期情報
  const coBrief = (c, prods) => {
    const by = Object.keys(D.LINES).map((l) => [l, prods.filter((p) => p.line === l).length]).filter((x) => x[1]);
    const banks = [...new Set(prods.flatMap((p) => p.banks || []))];
    const rd = D.RATES_REAL && D.RATES_REAL.dist.find((d) => d.co === c.id);
    const fresh = prods.filter((p) => p.status === "新上市").length;
    return [c.self && c.strategy ? c.strategy : "",
      by.length ? `資料庫收錄 ${prods.length} 張商品（${by.map(([l, n]) => `${D.LINES[l].name} ${n}`).join("、")}）${fresh ? `，近 90 天新核准 ${fresh} 張` : ""}。` : "",
      banks.length ? `在 ${banks.join("、")}有商品上架。` : "",
      rd ? `${D.RATES_REAL.latest} 美元利變宣告利率中位數 ${rd.med.toFixed(2)}%（${rd.n} 張）。` : "",
      c.k7191 ? `${c.k7191.period} 保費收入變動率 ${c.k7191.growth > 0 ? "+" : ""}${c.k7191.growth}%（第 ${c.k7191.rank}／${c.k7191.n} 名）。` : ""].filter(Boolean).join("");
  };
  const srcLink = (name, url) => `${esc(name)}${url ? ` <a href="${esc(url)}" target="_blank" rel="noopener noreferrer">↗</a>` : ""}`;
  const upd = (s) => (s && s.fetched_at ? s.fetched_at.slice(0, 10) : "—");
  const yi = (v) => R.fmt(v, 0); // 億元
  const sgn = (v, d = 1) => `${v > 0 ? "+" : ""}${R.fmt(v, d)}`;

  // ---------- 市場數據的每個項目：卡片（名稱、大數字、一句說明）＋單一圖表頁（圖、規則整理、來源）＋匯出 ----------
  // 依重要性排序；新增項目時在這裡加一筆
  const ITEMS = () => {
    if (!X) return [];
    const ytd = dem.ytd, tot = ytd.find((x) => x.line === "合計"), ann = dem.annual.filter((a) => a.year >= 2014), lastA = ann[ann.length - 1], peakA = ann.reduce((m, a) => (a.total > m.total ? a : m), ann[0]);
    const mo = dem.monthly[dem.monthly.length - 1], ch = D.MARKET.channel, chL = ch[ch.length - 1], chP = ch[ch.length - 2], fx = D.MARKET.fx;
    const self = R.co("cardif"), sk = self && self.k7191, ps = peerCos();
    const supSelf = sup.companies.find((c) => c.co === "cardif"), supTop = sup.companies.slice().sort((a, b) => b.on_sale - a.on_sale);
    const demSrc = { src: srcLink(dem.source.name, dem.source.url), upd: upd(dem.source) };
    const list = [
      { id: "income", title: "人身保險業保費收入", big: `${yi(tot.this)} 億`, sub: `${dem.ytd_label}，比去年同期 ${sgn(tot.growth)}%`, chartTitle: `${dem.ytd_label}各險種保費收入（億元）`,
        note: dem.conclusions[1] || "", ...demSrc,
        draw: (el) => R.hbar(el, ytd.filter((x) => x.line !== "合計").map((x) => ({ label: x.line, value: x.this, color: "var(--accent)", note: `年增 ${x.growth}%・占比 ${x.share}%` })), { unit: " 億", fmt: (x) => R.fmt(x) }),
        sheets: () => [{ name: "各險種保費收入", rows: [["險種", "今年（億）", "去年同期（億）", "年增%", "占比%"], ...ytd.map((x) => [x.line, x.this, x.last, x.growth, x.share])] }] },
      { id: "channel", title: "通路結構", big: `銀行 ${R.fmt(chL.bank, 1)}%`, sub: `${chL.p}銀行通路占新契約保費，${chP ? `${chP.p}是 ${R.fmt(chP.bank, 1)}%` : ""}`, chartTitle: "通路結構（新契約保費占比）",
        note: `${chL.p}業務員通路占比升到 ${chL.agent}%，銀行通路從 ${chP.bank}% 降至 ${chL.bank}%。法巴以銀行通路為主，需要留意銀行端貨架被業務員型公司的商品擠壓。`, src: "聯合報（壽險公會統計）", upd: "2026-07-17",
        draw: (el) => R.stack100(el, ch.map((c) => ({ label: c.p, parts: { agent: c.agent, bank: c.bank, broker: c.broker } })), [{ k: "agent", name: "業務員", color: "var(--s1)" }, { k: "bank", name: "銀行", color: "var(--s2)" }, { k: "broker", name: "保經代", color: "var(--s3)" }]),
        sheets: () => [{ name: "通路結構", rows: [["期間", "業務員%", "銀行%", "保經代%"], ...ch.map((c) => [c.p, c.agent, c.bank, c.broker])] }] },
      fx && fx.points.length && (() => { const a = fx.points, b = a[a.length - 1], pv = a[a.length - 2], pk = a.reduce((m, x) => (x.fx > m.fx ? x : m), a[0]);
        return { id: "fx", title: "外幣保單占比", big: `${R.fmt(b.fx, 1)}%`, sub: `${b.p}占新契約保費${pv ? `，去年同期 ${R.fmt(pv.fx, 1)}%` : ""}`, chartTitle: `外幣保單占新契約保費比率（每年 ${b.p.replace(/^\d+ 年 /, "")}累計）`,
          note: `${b.p}外幣保單占新契約保費 ${b.fx}%${pv ? `，去年同期 ${pv.fx}%` : ""}；近 ${a.length} 年最高是 ${pk.p} 的 ${pk.fx}%。`, src: srcLink(`金管會新聞稿「${fx.press}」附件`, fx.url), upd: fx.date,
          draw: (el) => R.stack100(el, a.map((c) => ({ label: String(c.y), parts: { twd: Math.round((100 - c.fx) * 100) / 100, fx: c.fx } })), [{ k: "twd", name: "台幣", color: "var(--s1)" }, { k: "fx", name: "外幣", color: "var(--s2)" }]),
          sheets: () => [{ name: "外幣保單占比", rows: [["期間", "外幣保單占新契約保費%"], ...a.map((c) => [c.p, c.fx])] }] }; })(),
      supSelf && { id: "supply", title: "投資型商品供給", big: `法巴 ${supSelf.on_sale} 張`, sub: `銷售中投資型商品，${sup.companies.length} 家中${supTop[0].co === "cardif" ? "最多" : `排第 ${supTop.findIndex((c) => c.co === "cardif") + 1}`}；近 12 個月新核准 ${supSelf.new_12m} 張`, chartTitle: "投資型商品供給（銷售中，張）",
        note: sup.conclusions[1] || "", src: `各公司官網商品條款（截至 ${esc(sup.as_of)}）`, upd: R.REAL.meta.snapshot_at.slice(0, 10),
        draw: (el) => R.hbar(el, supTop.map((c) => ({ label: R.coName(c.co), value: c.on_sale, self: c.co === "cardif", color: c.co === "cardif" ? "var(--self)" : "var(--line-strong)", note: `近 12 個月新核准 ${c.new_12m} 張（${c.new_families_12m} 個系列）・外幣 ${c.foreign} 張`, click: () => R.openCompany(c.co) })), { unit: " 張", fmt: (x) => R.fmt(x) }),
        sheets: () => [{ name: "投資型商品供給", rows: [["公司", "銷售中", "系列數", "外幣", "近12月新核准", "最新核准日"], ...sup.companies.map((c) => [R.coName(c.co), c.on_sale, c.families, c.foreign, c.new_12m, c.latest_approval])] }] },
      sk && { id: "growth", title: "保費收入變動率（同業）", big: `法巴 ${sgn(sk.growth)}%`, sub: `${sk.period}，${sk.n} 家中排第 ${sk.rank}（中位數 ${sgn(sk.median)}%）`, chartTitle: `${com.period} 保費收入變動率（%，比去年同期）`,
        note: com.conclusions.join(""), src: srcLink(com.source.name, com.source.url), upd: upd(com.source),
        draw: (el) => R.hbar(el, ps.slice().sort((a, b) => b.k7191.growth - a.k7191.growth).map((c) => ({ label: c.name, value: c.k7191.growth, self: c.self, color: c.self ? "var(--self)" : "var(--line-strong)", note: `第 ${c.k7191.rank}／${c.k7191.n} 名`, click: () => R.openCompany(c.id) })), { unit: "%", fmt: (x) => x.toFixed(1) }),
        sheets: () => [{ name: "保費收入變動率", rows: [["公司", "期間", "保費收入變動率%", "排名"], ...ps.map((c) => [c.name, c.k7191.period, c.k7191.growth, c.k7191.rank])] }] },
      sk && sk.keep != null && { id: "keep", title: "13 個月繼續率（同業）", big: `法巴 ${R.fmt(sk.keep, 1)}%`, sub: `${sk.period}，${sk.n} 家中排第 ${sk.keepRank}（中位數 ${R.fmt(sk.keepMedian, 1)}%）`, chartTitle: `${com.period} 13 個月繼續率（%）`,
        note: `${sk.period} 法巴 13 個月繼續率 ${sk.keep}%，在 ${sk.n} 家壽險公司中排第 ${sk.keepRank}（業界中位數 ${R.fmt(sk.keepMedian, 1)}%）。`, src: srcLink(com.source.name, com.source.url), upd: upd(com.source),
        draw: (el) => R.hbar(el, ps.filter((c) => c.k7191.keep != null).sort((a, b) => b.k7191.keep - a.k7191.keep).map((c) => ({ label: c.name, value: c.k7191.keep, self: c.self, color: c.self ? "var(--self)" : "var(--line-strong)", note: `第 ${c.k7191.keepRank}／${c.k7191.n} 名`, click: () => R.openCompany(c.id) })), { unit: "%", fmt: (x) => x.toFixed(1), max: 100 }),
        sheets: () => [{ name: "13個月繼續率", rows: [["公司", "期間", "13個月繼續率%", "排名"], ...ps.map((c) => [c.name, c.k7191.period, c.k7191.keep ?? "", c.k7191.keepRank ?? ""])] }] },
      { id: "monthly", title: "各險種每月保費收入", big: `${yi(mo.total)} 億`, sub: `${mo.month.replace("-", " 年 ").replace(/ 0?(\d+)$/, " $1")} 月，比去年同月 ${sgn(mo.yoy)}%`, chartTitle: "各險種每月保費收入（億元）",
        note: `${mo.month.replace("-", " 年 ").replace(/ 0?(\d+)$/, " $1")} 月人身保險業保費收入 ${yi(mo.total)} 億元，比去年同月 ${sgn(mo.yoy)}%；其中個人壽險 ${yi(mo["個人壽險"])} 億元、個人年金 ${yi(mo["個人年金"])} 億元。`, ...demSrc,
        draw: (el) => R.lineChart(el, { labels: dem.monthly.map((m) => m.month.slice(2).replace("-", "/")), series: LINES5.map((l, i) => ({ name: l, values: dem.monthly.map((m) => m[l]), color: `var(--s${i + 1})` })), unit: " 億", yFmt: (x) => R.fmt(x), width: 1000, height: 380, big: true, legend: false, aria: "各險種每月保費收入" }),
        sheets: () => [{ name: "每月保費收入", rows: [["月份", "合計", "年增%", ...LINES5], ...dem.monthly.map((m) => [m.month, m.total, m.yoy, ...LINES5.map((l) => m[l])])] }] },
      { id: "annual", title: "歷年保費收入", big: `${yi(lastA.total)} 億`, sub: `${lastA.year} 全年，比 ${lastA.year - 1} 年 ${sgn(lastA.yoy)}%`, chartTitle: "人身保險業保費收入（億元・含續期）",
        note: `${lastA.year} 年人身保險業保費收入 ${yi(lastA.total)} 億元，比前一年 ${sgn(lastA.yoy)}%；${ann[0].year} 年以來最高是 ${peakA.year} 年的 ${yi(peakA.total)} 億元。`, ...demSrc,
        draw: (el) => R.columns(el, ann.map((a) => ({ label: String(a.year), value: Math.round(a.total), note: `${a.year} 年・年增 ${a.yoy}%`, color: "var(--accent)" })), { unit: "億元", width: 1000, height: 380, big: true, aria: "人身保險業保費收入" }),
        sheets: () => [{ name: "年度保費收入", rows: [["年度", "保費收入（億）", "年增%", ...LINES5], ...dem.annual.map((a) => [a.year, a.total, a.yoy, ...LINES5.map((l) => a[l])])] }] },
    ];
    return list.filter(Boolean);
  };

  R.ROUTES.market = (v) => {
    if (!X) { v.innerHTML = `<div class="callout crit">找不到真實資料檔 real-data.js。</div>`; return; }
    const items = ITEMS(), it = items.find((x) => x.id === R.param("item"));
    // 第二層：單一數據頁
    if (it) {
      v.innerHTML = `<div class="ph"><div class="row" style="gap:12px"><a class="btn ghost back" href="#market">${T("← 返回")}</a></div><div class="acts"><button class="btn" id="mkX">${T("匯出數據 Excel")}</button></div></div>
        <section class="card mk-page"><h1 class="sec-h mk-h">${esc(it.chartTitle)}</h1><div id="mkChart" class="chart-xl"></div>
          ${it.note ? `<div class="rule-note">${esc(it.note)}</div>` : ""}
          <div class="mk-src"><span>${T("來源：")}${it.src}</span><span>${T("更新：")}${esc(it.upd)}</span></div></section>`;
      it.draw(R.$("#mkChart", v));
      R.$("#mkX", v).onclick = () => R.exportXLSX(`市場數據_${it.title}.xlsx`, it.sheets());
      return;
    }
    // 第一層：總覽卡片
    v.innerHTML = `<div class="ph"><div class="ph-row"><h1>${T("市場數據")}</h1><button class="btn lg" id="mkX">${T("匯出數據 Excel")}</button></div></div>
      <div class="mk-grid">${items.map((x) => `<a class="mk-card" href="#market?item=${x.id}"><span class="mk-t">${esc(x.title)}</span><span class="mk-big tnum">${esc(x.big)}</span><span class="mk-sub">${esc(x.sub)}</span><span class="mk-go" aria-hidden="true">→</span></a>`).join("")}</div>`;
    R.$("#mkX", v).onclick = () => R.exportXLSX("市場數據.xlsx", items.flatMap((x) => x.sheets()));
  };

  // ================= H. COMPANIES =================
  // 表格：各類商品張數、有上架的銀行家數（資料庫有收錄的才有數字，沒有顯示「—」）；排序依與法巴的重疊度
  const self = () => R.co("cardif");
  const overlap = (c) => { const s = self(); const lines = c.lines.filter((l) => s.lines.includes(l) || l === "usd"); const ch = c.channels.filter((x) => s.channels.includes(x)); return { lines, ch, score: lines.length * 2 + ch.length }; };
  const coStats = (id) => { const ps = R.allProducts().filter((p) => p.co === id); const by = {}; ps.forEach((p) => (by[p.line] = (by[p.line] || 0) + 1)); return { by, banks: new Set(ps.flatMap((p) => p.banks || [])).size, n: ps.length }; };
  const dash = (n, unit = "") => (n ? `${n}${unit}` : "—");
  R.ROUTES.companies = (v) => {
    const list = D.COMPANIES.filter((c) => !c.self).map((c) => ({ c, o: overlap(c), n: R.allNews().filter((n) => n.co.includes(c.id) && R.daysAgo(n.d) <= 30).length })).sort((a, b) => b.o.score - a.o.score || b.n - a.n);
    const row = (c, cls) => { const st = coStats(c.id); return `<tr class="click ${cls}" data-open-co="${c.id}"><td>${esc(c.name)}</td><td>${esc(T(c.type))}</td>${Object.keys(D.LINES).map((l) => `<td class="num">${dash(st.by[l])}</td>`).join("")}<td class="num">${dash(st.banks, " 家")}</td></tr>`; };
    v.innerHTML = `<div class="ph"><div><h1>${T("競爭公司")}</h1></div></div>
      <section class="card list-card"><div class="tw tw-plain"><table class="t t-lg co-t"><thead><tr><th>${T("公司")}</th><th>${T("類型")}</th>${Object.values(D.LINES).map((l) => `<th class="num">${esc(l.name)}</th>`).join("")}<th class="num">${T("銀行通路")}</th></tr></thead><tbody>
        ${row(self(), "self")}${list.map(({ c }) => row(c, "")).join("")}</tbody></table></div></section>`;
  };
  R.openCompany = (id) => {
    const c = R.co(id); if (!c) return;
    const prods = R.allProducts().filter((p) => p.co === id);
    const news = R.allNews().filter((n) => n.co.includes(id));
    const followBtn = () => (c.self ? "" : `<button class="btn primary co-follow" type="button" id="coW">${T(R.isFollowing(id) ? "已追蹤 ✓" : "追蹤這家公司")}</button>`);
    const k = c.k7191;
    R.openSheet({ title: esc(c.name), cls: "co-sheet", head: followBtn(), body: `
        ${k ? `<section><div class="co-kpis"><div class="co-kpi"><span class="lab">保費收入變動率（${esc(k.period)}）</span><span class="val tnum">${k.growth > 0 ? "+" : ""}${R.fmt(k.growth, 1)}<small>%</small></span><span class="sub">中位數 ${R.fmt(k.median, 1)}%</span></div>
          <div class="co-kpi"><span class="lab">變動率排名</span><span class="val tnum">${k.rank}<small>／${k.n}</small></span><span class="sub">${k.n} 家壽險公司</span></div>
          <div class="co-kpi"><span class="lab">13 個月繼續率</span><span class="val tnum">${R.fmt(k.keep, 1)}<small>%</small></span><span class="sub">第 ${k.keepRank ?? "—"} 名</span></div></div>
          <p class="co-src">來源：保險局壽險財務業務指標（7191）</p></section>` : ""}
        <section class="co-sec"><h3>基本資料</h3><table class="t kv-t"><tbody><tr><th scope="row">類型</th><td>${esc(c.type)}</td></tr><tr><th scope="row">母集團</th><td>${esc(c.group)}</td></tr><tr><th scope="row">主力通路</th><td>${esc(c.channels.join("、") || "—")}</td></tr><tr><th scope="row">主力險種</th><td>${esc(c.lines.map((l) => D.LINES[l].name).join("、") || "—")}</td></tr></tbody></table></section>
        ${coBrief(c, prods) ? `<section class="co-sec"><h3>這家公司最近在打什麼</h3><p class="co-brief">${esc(coBrief(c, prods))}</p></section>` : ""}
        ${c.facts.length ? `<section class="co-sec"><h3>公開資訊與策略發言</h3><ul class="co-facts">${c.facts.map((f) => `<li>${esc(f.t)} <a href="${esc(f.url)}" target="_blank" rel="noopener">來源 ↗</a></li>`).join("")}</ul></section>` : ""}
        <section class="co-sec"><h3>商品（${prods.length}）</h3>${prods.length ? `<div class="rel-chips">${prods.slice(0, 24).map((p) => `<a class="rel-chip" href="#product?id=${encodeURIComponent(p.id)}">${esc(R.pname(p))}</a>`).join("")}</div>${prods.length > 24 ? `<button class="btn co-all" type="button" id="coAll">看全部 ${prods.length} 張 →</button>` : ""}` : `<p class="muted">資料庫中尚無商品</p>`}</section>
        <section class="co-sec"><h3>近期情報（${news.length}）</h3>${news.length ? `<div class="nlist">${news.slice(0, 6).map(R.newsRow).join("")}</div>` : `<p class="muted">沒有相關情報</p>`}</section>`,
      mount: (el) => {
        const sheet = el.closest(".sheet"), w = sheet.querySelector("#coW");
        if (w) w.onclick = () => { if (R.isFollowing(id)) R.unfollow(id); else { R.follow(id); R.toast(T("已追蹤{name}，有新聞時會通知你", { name: c.name })); } w.textContent = T(R.isFollowing(id) ? "已追蹤 ✓" : "追蹤這家公司"); };
        const all = el.querySelector("#coAll"); if (all) all.onclick = () => { R.productFilter({ company: id }); R.go("products"); };
      } });
  };
})();
