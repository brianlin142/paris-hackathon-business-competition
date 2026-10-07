/* views-market.js — E 市場數據、H 競爭公司 */
(function () {
  const T = (s, vars) => window.I18N.t(s, vars); // 介面文字翻譯（js/i18n.js）；這個檔案的 t 常被當區域變數，所以用 T
  const R = window.R, D = R.D, esc = R.esc, M = D.MARKET;

  const foot = (src, upd, real) => `<div class="chart-foot"><span class="note">${real === true ? R.simTag(true) : real === false ? R.simTag(false) : `${R.simTag(true)} ${R.simTag(false)}`} 來源：${src}</span><span class="note">${T("更新：")}${upd}</span></div>`;
  const interp = (id, text, rule) => `<div class="interp" id="ip-${id}"><div class="row between" style="margin-bottom:4px">${rule ? `<span class="tag-real">${T("規則整理")}</span>` : `<span class="tag-ai">${T("AI 解讀 E5")}</span>`}<button class="btn sm ghost" data-reint="${id}">AI 解讀</button></div><div class="md" data-ip="${id}">${R.md(text)}</div></div>`;
  const X = R.REAL ? R.REAL.market : null;
  const dem = X && X.demand, sup = X && X.supply, com = X && X.companies;
  const LINES5 = ["個人壽險", "個人年金", "個人健康", "個人傷害", "團體保險"];
  const peerCos = () => D.COMPANIES.filter((c) => c.k7191);
  const CH = {
    annual: { text: (dem && dem.conclusions[0]) || "", rule: true, data: () => dem.annual.map((a) => `${a.year}: ${a.total}億（年增${a.yoy}%）`).join("\n") },
    monthly: { text: (dem && dem.conclusions[1]) || "", rule: true, data: () => dem.monthly.map((m) => `${m.month}: ` + LINES5.map((l) => `${l}${m[l]}`).join(" ")).join("\n") },
    mix: { text: (dem && dem.conclusions[2]) || "", rule: true, data: () => dem.ytd.map((x) => `${x.line} ${x.this}億 年增${x.growth}% 占比${x.share}%`).join("\n") },
    supply: { text: (sup && sup.conclusions.slice(0, 2).join("")) || "", rule: true, data: () => sup.companies.map((c) => `${R.coName(c.co)} 銷售中${c.on_sale} 近12月新核准${c.new_12m}`).join("\n") },
    channel: { text: "2026 上半年業務員通路占比升到 45.4%，銀行通路從 40.23% 降至 38.0% [N18] [N22]。法巴以銀行通路為主，需要留意銀行端貨架被業務員型公司的商品擠壓。", data: () => M.channel.map((c) => `${c.p}: 業務員${c.agent} 銀行${c.bank} 保經代${c.broker}`).join("\n") },
    fx: { text: (() => { const f = M.fx; if (!f || !f.points.length) return ""; const a = f.points, b = a[a.length - 1], pk = a.reduce((m, x) => (x.fx > m.fx ? x : m), a[0]); return `${b.p}外幣保單占新契約保費 ${b.fx}%${a.length > 1 ? `，去年同期 ${a[a.length - 2].fx}%` : ""}；近 ${a.length} 年最高是 ${pk.p} 的 ${pk.fx}%。`; })(), rule: true,
      data: () => (M.fx ? M.fx.points.map((c) => `${c.p}: 外幣${c.fx}%`).join("\n") : "") },
    peer: { text: com ? com.conclusions.join("") + (() => { const c = R.co("cardif"); return c && c.k7191 && c.k7191.keep != null ? `13 個月繼續率 ${c.k7191.keep}%，排第 ${c.k7191.keepRank}（中位數 ${c.k7191.keepMedian}%）。` : ""; })() : "", rule: true,
      data: () => peerCos().map((c) => `${c.name} 保費收入變動率 ${c.k7191.growth}%（第${c.k7191.rank}/${c.k7191.n}）13個月繼續率 ${c.k7191.keep ?? "—"}%`).join("\n") },
  };
  // 公司近況（規則整理，全部來自真實資料）：商品結構、銀行上架、宣告利率、公司指標、近期情報
  const coBrief = (c, prods, news) => {
    const by = Object.keys(D.LINES).map((l) => [l, prods.filter((p) => p.line === l).length]).filter((x) => x[1]);
    const banks = [...new Set(prods.flatMap((p) => p.banks || []))];
    const rd = D.RATES_REAL && D.RATES_REAL.dist.find((d) => d.co === c.id);
    const fresh = prods.filter((p) => p.status === "新上市").length;
    return [c.self && c.strategy ? c.strategy + (R.news("N20") ? " [N20]" : "") : "",
      by.length ? `資料庫收錄 ${prods.length} 張商品（${by.map(([l, n]) => `${D.LINES[l].name} ${n}`).join("、")}）${fresh ? `，近 90 天新核准 ${fresh} 張` : ""}。` : "",
      banks.length ? `在 ${banks.join("、")}有商品上架。` : "",
      rd ? `${D.RATES_REAL.latest} 美元利變宣告利率中位數 ${rd.med.toFixed(2)}%（${rd.n} 張）。` : "",
      c.k7191 ? `${c.k7191.period} 保費收入變動率 ${c.k7191.growth > 0 ? "+" : ""}${c.k7191.growth}%（第 ${c.k7191.rank}／${c.k7191.n} 名）。` : "",
      news.length ? `近期情報：${news.slice(0, 3).map((n) => `[${n.id}]`).join(" ")}` : ""].filter(Boolean).join("") + "（依真實資料規則整理）";
  };
  const srcName = (s) => `${esc(s.name)}${s.url ? ` <a href="${esc(s.url)}" target="_blank" rel="noopener">↗</a>` : ""}`;
  const upd = (s) => (s && s.fetched_at ? s.fetched_at.slice(0, 10) : "—");

  R.ROUTES.market = (v) => {
    if (!X) { v.innerHTML = `<div class="callout crit">找不到真實資料檔 real-data.js。</div>`; return; }
    const years = dem.annual.filter((a) => a.year >= 2014);
    v.innerHTML = `<div class="ph"><div><div class="eyebrow">E・市場數據儀表板</div><h1>市場數據</h1><p>保費收入（保發中心）、各公司經營指標（保險局）與投資型商品供給（各公司條款）都是公開的真實資料；通路結構取自新聞，外幣保單占比取自金管會新聞稿附件。資料由爬蟲定期更新。</p></div>
      <div class="acts"><button class="btn" id="mkX">匯出數據 Excel</button></div></div>
      <div class="grid g2" style="align-items:start">
        <section class="card"><div class="card-h"><h2>人身保險業保費收入（億元・含續期）</h2><span class="code">E1・年</span></div><div id="cAnnual"></div>${interp("annual", CH.annual.text, true)}${foot(srcName(dem.source), upd(dem.source), true)}</section>
        <section class="card"><div class="card-h"><h2>各險種每月保費收入（億元）</h2><span class="code">E1・月</span></div><div id="cMonthly"></div>${interp("monthly", CH.monthly.text, true)}${foot(srcName(dem.source), upd(dem.source), true)}</section>
        <section class="card"><div class="card-h"><h2>${esc(dem.ytd_label)}各險種保費收入（億元）</h2><span class="code">E1</span></div><div id="cMix"></div>${interp("mix", CH.mix.text, true)}${foot(srcName(dem.source), upd(dem.source), true)}</section>
        <section class="card"><div class="card-h"><h2>投資型商品供給（張）</h2><span class="code">E2・條款</span></div><div id="cSupply"></div>${interp("supply", CH.supply.text, true)}${foot(`各公司官網商品條款（截至 ${esc(sup.as_of)}）`, esc(R.REAL.meta.snapshot_at.slice(0, 10)), true)}</section>
        <section class="card"><div class="card-h"><h2>通路結構（新契約保費占比）</h2><span class="code">E3</span></div><div id="cChannel"></div>${interp("channel", CH.channel.text)}${foot("聯合報（N18、N22）", "2026-07-17", true)}</section>
        <section class="card"><div class="card-h"><h2>外幣保單占新契約保費比率（每年 1–${M.fx && M.fx.points.length ? M.fx.points[0].p.replace(/.*1–(\d+) 月/, "$1") : "—"} 月累計）</h2><span class="code">E4</span></div><div id="cFx"></div>${M.fx ? interp("fx", CH.fx.text, true) + foot(`金管會新聞稿「${esc(M.fx.press)}」附件 <a href="${esc(M.fx.url)}" target="_blank" rel="noopener">↗</a>`, esc(M.fx.date), true) : `<div class="note">還沒有抓到金管會的外幣保單資料</div>`}</section>
      </div>
      <section class="card"><div class="card-h"><h2>同業對標：${esc(com.period)} 經營指標</h2><span class="code">E6・保險局 7191</span></div>
        <div class="grid g2"><div><div class="small ink2" style="margin-bottom:6px">保費收入變動率（%，比去年同期）・業界中位數 ${R.fmt(peerCos()[0] ? peerCos()[0].k7191.median : null, 1)}%</div><div id="cPeerG"></div></div><div><div class="small ink2" style="margin-bottom:6px">13 個月繼續率（%）・業界中位數 ${R.fmt(peerCos()[0] ? peerCos()[0].k7191.keepMedian : null, 1)}%</div><div id="cPeerK"></div></div></div>
        ${interp("peer", CH.peer.text, true)}${foot(srcName(com.source), upd(com.source), true)}
        <p class="note" style="margin-top:6px">7191 只有比率、沒有保費金額，排名是在 ${com.n_companies} 家壽險公司中的名次。目前只對到資料庫有追蹤的 ${peerCos().length} 家。</p></section>`;
    R.columns(R.$("#cAnnual", v), years.map((a) => ({ label: String(a.year).slice(2), value: Math.round(a.total), note: `${a.year} 年・年增 ${a.yoy}%`, color: "var(--accent)" })), { unit: "億元", aria: "人身保險業保費收入" });
    R.lineChart(R.$("#cMonthly", v), { labels: dem.monthly.map((m) => m.month.slice(2).replace("-", "/")), series: LINES5.map((l, i) => ({ name: l, values: dem.monthly.map((m) => m[l]), color: `var(--s${i + 1})` })), unit: " 億", yFmt: (x) => R.fmt(x), aria: "各險種每月保費收入" });
    R.hbar(R.$("#cMix", v), dem.ytd.filter((x) => x.line !== "合計").map((x) => ({ label: x.line, value: x.this, color: "var(--accent)", note: `年增 ${x.growth}%・占比 ${x.share}%` })), { unit: " 億", fmt: (x) => R.fmt(x) });
    R.hbar(R.$("#cSupply", v), sup.companies.slice().sort((a, b) => b.on_sale - a.on_sale).map((c) => ({ label: R.coName(c.co), value: c.on_sale, self: c.co === "cardif", color: c.co === "cardif" ? "var(--self)" : "var(--line-strong)", note: `近 12 個月新核准 ${c.new_12m} 張（${c.new_families_12m} 個系列）・外幣 ${c.foreign} 張`, click: () => R.openCompany(c.co) })), { unit: " 張", fmt: (x) => R.fmt(x) });
    R.stack100(R.$("#cChannel", v), M.channel.map((c) => ({ label: c.p, parts: { agent: c.agent, bank: c.bank, broker: c.broker } })), [{ k: "agent", name: "業務員", color: "var(--s1)" }, { k: "bank", name: "銀行", color: "var(--s2)" }, { k: "broker", name: "保經代", color: "var(--s3)" }]);
    if (M.fx) R.stack100(R.$("#cFx", v), M.fx.points.map((c) => ({ label: String(c.y), parts: { twd: Math.round((100 - c.fx) * 100) / 100, fx: c.fx } })), [{ k: "twd", name: "台幣", color: "var(--s1)" }, { k: "fx", name: "外幣", color: "var(--s2)" }]);
    const ps = peerCos();
    R.hbar(R.$("#cPeerG", v), ps.slice().sort((a, b) => b.k7191.growth - a.k7191.growth).map((c) => ({ label: c.name, value: c.k7191.growth, self: c.self, color: c.self ? "var(--self)" : "var(--line-strong)", note: `第 ${c.k7191.rank}／${c.k7191.n} 名`, click: () => R.openCompany(c.id) })), { unit: "%", fmt: (x) => x.toFixed(1) });
    R.hbar(R.$("#cPeerK", v), ps.filter((c) => c.k7191.keep != null).sort((a, b) => b.k7191.keep - a.k7191.keep).map((c) => ({ label: c.name, value: c.k7191.keep, self: c.self, color: c.self ? "var(--self)" : "var(--line-strong)", note: `第 ${c.k7191.keepRank}／${c.k7191.n} 名`, click: () => R.openCompany(c.id) })), { unit: "%", fmt: (x) => x.toFixed(1), max: 100 });
    R.$$("[data-reint]", v).forEach((b) => (b.onclick = async () => {
      const id = b.dataset.reint, o = R.$(`[data-ip="${id}"]`, v); o.innerHTML = `<span class="thinking">${T("AI 解讀中…")}</span>`; b.disabled = true;
      try { const r = await R.AI.run({ feature: "E5 圖表解讀", tier: "quick", cache: false, prompt: `${R.SYS}\n\n用 2–3 句話解讀這張圖對法巴的意義（80 字內），只根據下列公開數據。\n\n${CH[id].data()}\n\n相關情報：\n${R.ctxNews(R.allNews().filter((n) => n.cat === "市場數據" || n.cat === "通路動態"))}`, demo: CH[id].text, onText: ({ text }) => (o.innerHTML = R.md(text)) });
        o.innerHTML = R.md(r.text) + R.aiMeta(r); } catch (e) { o.innerHTML = `<div class="callout crit">${esc(e.message)}</div>`; }
      b.disabled = false;
    }));
    R.$("#mkX", v).onclick = () => R.exportXLSX("市場數據.xlsx", [
      { name: "年度保費收入", rows: [["年度", "保費收入（億）", "年增%", ...LINES5], ...dem.annual.map((a) => [a.year, a.total, a.yoy, ...LINES5.map((l) => a[l])])] },
      { name: "每月保費收入", rows: [["月份", "合計", "年增%", ...LINES5], ...dem.monthly.map((m) => [m.month, m.total, m.yoy, ...LINES5.map((l) => m[l])])] },
      { name: "投資型商品供給", rows: [["公司", "銷售中", "系列數", "外幣", "近12月新核准", "最新核准日"], ...sup.companies.map((c) => [R.coName(c.co), c.on_sale, c.families, c.foreign, c.new_12m, c.latest_approval])] },
      { name: "公司指標7191", rows: [["公司", "期間", "保費收入變動率%", "排名", "13個月繼續率%", "排名"], ...ps.map((c) => [c.name, c.k7191.period, c.k7191.growth, c.k7191.rank, c.k7191.keep ?? "", c.k7191.keepRank ?? ""])] },
      { name: "通路結構", rows: [["期間", "業務員%", "銀行%", "保經代%"], ...M.channel.map((c) => [c.p, c.agent, c.bank, c.broker])] },
      ...(M.fx ? [{ name: "外幣保單占比", rows: [["期間", "外幣保單占新契約保費%"], ...M.fx.points.map((c) => [c.p, c.fx])] }] : []),
    ]);
  };

  // ================= H. COMPANIES =================
  const self = () => R.co("cardif");
  const overlap = (c) => { const s = self(); const lines = c.lines.filter((l) => s.lines.includes(l) || l === "usd"); const ch = c.channels.filter((x) => s.channels.includes(x)); return { lines, ch, score: lines.length * 2 + ch.length }; };
  R.ROUTES.companies = (v) => {
    const list = D.COMPANIES.filter((c) => !c.self).map((c) => ({ c, o: overlap(c), n: R.allNews().filter((n) => n.co.includes(c.id) && R.daysAgo(n.d) <= 30).length })).sort((a, b) => b.o.score - a.o.score || b.n - a.n);
    v.innerHTML = `<div class="ph"><div><div class="eyebrow">${T("H・競爭公司檔案")}</div><h1>${T("競爭公司")}</h1><p>${T("依「與法巴的重疊度」排序：在投資型、分紅、房貸壽險、美元利變任一戰場正面競爭，或共用銀行通路，都會加分。")}</p></div><div class="acts"><a class="btn" href="#admin">${T("調整追蹤公司（N2）")}</a></div></div>
      <section class="card"><div class="card-h"><h2>${T("正面競爭矩陣")}</h2><span class="code">H4</span></div>
        <div class="tw"><table class="t"><thead><tr><th>${T("公司")}</th><th>${T("類型")}</th>${Object.values(D.LINES).map((l) => `<th>${esc(l.name)}</th>`).join("")}<th>${T("銀行通路")}</th><th class="num">${T("30 天情報")}</th></tr></thead><tbody>
        <tr class="self"><td>${T("★ 法巴人壽")}</td><td>${esc(self().type)}</td>${Object.keys(D.LINES).map((l) => `<td>${self().lines.includes(l) || l === "usd" ? "●" : ""}</td>`).join("")}<td>●</td><td class="num">${R.allNews().filter((n) => n.co.includes("cardif") && R.daysAgo(n.d) <= 30).length}</td></tr>
        ${list.map(({ c, n }) => `<tr class="click" data-open-co="${c.id}"><td>${esc(c.name)}</td><td class="small">${esc(T(c.type))}</td>${Object.keys(D.LINES).map((l) => `<td>${c.lines.includes(l) ? `<span class="light red" title="${T("正面競爭")}"><i></i></span>` : ""}</td>`).join("")}<td>${c.channels.includes("銀行") ? `<span class="light red"><i></i></span>` : ""}</td><td class="num">${n}</td></tr>`).join("")}</tbody></table></div>
        <p class="note" style="margin-top:6px">${T("紅點表示該公司在此戰場或通路與法巴正面競爭。")}</p></section>
      <div class="grid g3">${list.map(({ c, o, n }) => `<button class="card" style="text-align:left;cursor:pointer;display:flex;flex-direction:column;gap:8px" data-open-co="${c.id}">
        <div class="row between"><b style="font-size:15px">${esc(c.name)}</b><span class="chip">${esc(T(c.type))}</span></div>
        <div class="small muted">${esc(c.group)}</div>
        <div class="small ink2">${esc(c.strategy)}</div>
        <div class="row">${c.lines.map(R.lineChip).join("")}</div>
        <div class="row between small"><span>${T("重疊：")}${o.lines.map((l) => D.LINES[l].name).join("、") || "—"}${o.ch.length ? `・${o.ch.join("、")}` : ""}</span><span class="muted">${n} ${T("則／30 天")}</span></div></button>`).join("")}</div>`;
  };
  R.openCompany = (id) => {
    const c = R.co(id); if (!c) return;
    const prods = R.allProducts().filter((p) => p.co === id);
    const news = R.allNews().filter((n) => n.co.includes(id));
    const o = overlap(c);
    R.openSheet({ title: `${c.self ? "★ " : ""}${esc(c.name)}`, sub: `${esc(c.full)}・${esc(c.group)}`, mount: (el) => {
      el.innerHTML = `
        ${c.k7191 ? `<section class="grid g3"><div class="kpi card"><span class="lab">保費收入變動率（${esc(c.k7191.period)}）</span><span class="val">${c.k7191.growth > 0 ? "+" : ""}${R.fmt(c.k7191.growth, 1)}<small>%</small></span><span class="delta muted">中位數 ${R.fmt(c.k7191.median, 1)}%</span>${R.simTag(true)}</div><div class="kpi card"><span class="lab">變動率排名</span><span class="val">${c.k7191.rank}<small>／${c.k7191.n}</small></span>${R.simTag(true)}</div><div class="kpi card"><span class="lab">13 個月繼續率</span><span class="val">${R.fmt(c.k7191.keep, 1)}<small>%</small></span><span class="delta muted">第 ${c.k7191.keepRank ?? "—"} 名</span>${R.simTag(true)}</div></section><p class="note">來源：保險局壽險財務業務指標（7191）</p>`
          : ""}
        <section class="stack"><h3 style="font-size:14px">基本資料 <span class="note">H1</span></h3><table class="t"><tbody><tr><th>類型</th><td>${esc(c.type)}</td></tr><tr><th>母集團</th><td>${esc(c.group)}</td></tr><tr><th>主力通路</th><td>${esc(c.channels.join("、") || "—")}</td></tr><tr><th>主力險種</th><td>${c.lines.map(R.lineChip).join(" ")}</td></tr></tbody></table></section>
        ${c.self ? "" : `<section class="stack"><h3 style="font-size:14px">與法巴的重疊 <span class="note">H4</span></h3><div class="row">${Object.keys(D.LINES).map((l) => `<span class="chip ${c.lines.includes(l) ? "on" : ""}">${c.lines.includes(l) ? "正面競爭" : "無"}・${esc(D.LINES[l].name)}</span>`).join("")}</div><div class="small ink2">共用通路：${esc(o.ch.join("、") || "無")}</div></section>`}
        <section class="ai-out"><div class="row between"><b>這家公司最近在打什麼 <span class="note">H3</span></b><button class="btn sm" id="coAI">AI 重新分析</button></div><div id="coOut" class="md" style="margin-top:6px">${R.md(coBrief(c, prods, news))}</div></section>
        ${c.facts.length ? `<section class="stack"><h3 style="font-size:14px">公開資訊與策略發言 <span class="note">H2</span></h3><ul class="md small" style="margin:0">${c.facts.map((f) => `<li>${esc(f.t)} <a href="${esc(f.url)}" target="_blank" rel="noopener">來源 ↗</a></li>`).join("")}</ul></section>` : ""}
        <section class="stack"><h3 style="font-size:14px">商品（${prods.length}）</h3><div class="row">${prods.slice(0, 24).map((p) => `<button class="chip btnlike" data-open-product="${p.id}">${R.lineChip(p.line)} ${esc(R.pname(p))}</button>`).join("") || `<span class="note">資料庫中尚無商品</span>`}${prods.length > 24 ? `<button class="btn sm" data-allp="${c.id}">看全部 ${prods.length} 張 →</button>` : ""}</div></section>
        <section class="stack"><h3 style="font-size:14px">近期情報（${news.length}）</h3>${news.slice(0, 6).map((n) => `<button class="btn ghost" style="justify-content:flex-start;text-align:left;white-space:normal" data-open-news="${n.id}"><span class="mono small muted">${esc(n.d)}</span> ${esc(n.t)}</button>`).join("") || `<span class="note">沒有相關情報</span>`}</section>
        <section class="row"><button class="btn" id="coW">${S.watch.co.includes(id) ? "已追蹤" : "追蹤這家公司"}</button></section>`;
      el.querySelector("#coAI").onclick = async () => { const out = el.querySelector("#coOut"); out.innerHTML = `<span class="thinking">${T("AI 分析中…")}</span>`;
        try { const r = await R.AI.run({ feature: "H3 公司策略摘要", prompt: `${R.SYS}\n\n根據下列資料，用 3 點說明「${c.name}最近在打什麼」，以及對法巴的威脅程度（高／中／低）與原因。150 字內，附編號。\n\n公司：${c.name}｜${c.group}｜${c.strategy}\n商品：\n${R.ctxProducts(prods)}\n情報：\n${R.ctxNews(news)}`,
            demo: `- ${c.strategy} ${news.slice(0, 2).map((n) => `[${n.id}]`).join(" ")}\n- 主力商品：${prods.slice(0, 2).map((p) => `${R.pname(p)} [${p.id}]`).join("、") || "—"}\n- **對法巴威脅：${o.score >= 5 ? "高" : o.score >= 3 ? "中" : "低"}**，重疊戰場為${o.lines.map((l) => D.LINES[l].name).join("、") || "無"}${o.ch.length ? `，並共用${o.ch.join("、")}通路` : ""}。`, onText: ({ text }) => (out.innerHTML = R.md(text)) });
          out.innerHTML = R.md(r.text) + R.aiMeta(r); } catch (e) { out.innerHTML = `<div class="callout crit">${esc(e.message)}</div>`; } };
      el.querySelector("#coW").onclick = (e) => { if (!S.watch.co.includes(id)) S.watch.co.push(id); else S.watch.co = S.watch.co.filter((x) => x !== id); R.save(); e.target.textContent = T(S.watch.co.includes(id) ? "已追蹤" : "追蹤這家公司"); };
      const ap = el.querySelector("[data-allp]"); if (ap) ap.onclick = () => { R.prodState = Object.assign({}, R.prodState || {}, { co: id, line: "", limit: 50 }); R.closeLayer(); R.go("products"); };
    } });
  };
})();
