/* views-market.js — E 市場數據、H 競爭公司 */
(function () {
  const T = (s, vars) => window.I18N.t(s, vars); // 介面文字翻譯（js/i18n.js）；這個檔案的 t 常被當區域變數，所以用 T
  const R = window.R, D = R.D, esc = R.esc, M = D.MARKET;

  const foot = (src, upd, real) => `<div class="chart-foot"><span class="note">${real === true ? R.simTag(true) : real === false ? R.simTag(false) : `${R.simTag(true)} ${R.simTag(false)}`} 來源：${src}</span><span class="note">${T("更新：")}${upd}</span></div>`;
  const interp = (id, text) => `<div class="interp" id="ip-${id}"><div class="row between" style="margin-bottom:4px"><span class="tag-ai">${T("AI 解讀 E5")}</span><button class="btn sm ghost" data-reint="${id}">${T("重新解讀")}</button></div><div class="md" data-ip="${id}">${R.md(text)}</div></div>`;
  const CH = {
    annual: { text: "2025 年新契約保費回到約 1.01 兆元、年增 19.7%，接近 2021 年高峰；2023 年是低點。銀保通路占比也從 2023 年的 36.58% 回升到 40.23% [N21] [N22]。", data: () => M.annual.map((a) => `${a.y}: ${a.total}億（${a.note}）銀保占比 ${a.bank ?? "—"}%`).join("\n") },
    lines: { text: "四個戰場中，美元利變・年金規模最大；分紅在 7 月後明顯加速（7 月起月增超過 35%），與安聯首張分紅保單上市時間吻合 [N01]。房貸壽險量小但穩定成長。（月資料為模擬）", data: () => Object.entries(M.byLine).map(([k, v]) => `${D.LINES[k].name}: ${v.join(",")}`).join("\n") },
    share: { text: "安聯以 12% 居投資型首位 [N02]；法巴約 7.4% 排第 5（模擬）。前四名中有三家是金控系，靠集團銀行通路取得規模。", data: () => M.invShare.map((x) => `${R.coName(x.co)} ${x.v}%`).join("\n") },
    channel: { text: "2026 上半年業務員通路占比升到 45.4%，銀行通路從 40.23% 降至 38.0% [N18] [N22]。法巴以銀行通路為主，需要留意銀行端貨架被業務員型公司的商品擠壓。", data: () => M.channel.map((c) => `${c.p}: 業務員${c.agent} 銀行${c.bank} 保經代${c.broker}`).join("\n") },
    mix: { text: "上半年年金險 2,678 億元、年增 111.6%，是成長最快的險種；傳統壽險仍占六成 [N18]。退休需求是法巴美元年金與變額年金的主要機會。", data: () => M.h1mix.map((x) => `${x.k} ${x.v}億 年增${x.g ?? "—"}%`).join("\n") },
    fx: { text: "外幣保單占新契約比重持續上升，2026 上半年達 65%（模擬）。匯率風險揭露的監理要求可能同步增加 [G4]。", data: () => M.currency.map((c) => `${c.p}: 台幣${c.twd}% 外幣${c.fx}%`).join("\n") },
    peer: { text: "台新、富邦、國泰成長率最高，皆為金控系；法巴成長 14%（模擬）低於銀保同業平均，與 2026 FYP 雙位數成長目標相符但仍有差距 [N20]。", data: () => D.COMPANIES.map((c) => `${c.name} FYP ${c.kpi.fyp}億 成長${c.kpi.growth}%`).join("\n") },
  };

  R.ROUTES.market = (v) => {
    const peers = (R.peerSel = R.peerSel || ["cardif", "allianz", "taishin", "fubon", "chubb", "pru"]);
    v.innerHTML = `<div class="ph"><div><div class="eyebrow">${T("E・市場數據儀表板")}</div><h1>${T("市場數據")}</h1><p>${T("整合壽險公會、保發中心與新聞公開數據。每張圖都標示來源、資料性質與更新日期，並附 AI 解讀。")}</p></div>
      <div class="acts"><button class="btn" id="mkX">${T("匯出數據 Excel")}</button></div></div>
      <div class="grid g2" style="align-items:start">
        <section class="card"><div class="card-h"><h2>${T("壽險新契約保費（億元）")}</h2><span class="code">${T("E1・年")}</span></div><div id="cAnnual"></div>${interp("annual", CH.annual.text)}${foot("聯合報整理壽險公會數據（N21、N22）；淡色柱為依占比或成長率推算", "2026-01-20", true)}</section>
        <section class="card"><div class="card-h"><h2>${T("四大戰場月新契約保費（億元）")}</h2><span class="code">${T("E1・月")}</span></div><div id="cLines"></div>${interp("lines", CH.lines.text)}${foot("示範模擬資料", "2026-09-15", false)}</section>
        <section class="card"><div class="card-h"><h2>${T("投資型新契約市占（%）")}</h2><span class="code">E2</span></div><div id="cShare"></div>${interp("share", CH.share.text)}${foot("安聯 12% 取自工商時報（N02）；其他為模擬", "2026-09-15")}</section>
        <section class="card"><div class="card-h"><h2>${T("通路結構（新契約保費占比）")}</h2><span class="code">E3</span></div><div id="cChannel"></div>${interp("channel", CH.channel.text)}${foot("聯合報（N18、N22）", "2026-07-17", true)}</section>
        <section class="card"><div class="card-h"><h2>${T("2026 上半年各險種新契約保費（億元）")}</h2><span class="code">E1</span></div><div id="cMix"></div>${interp("mix", CH.mix.text)}${foot("聯合報（N18）", "2026-07-17", true)}</section>
        <section class="card"><div class="card-h"><h2>${T("幣別結構")}</h2><span class="code">E4</span></div><div id="cFx"></div>${interp("fx", CH.fx.text)}${foot("示範模擬資料", "2026-09-15", false)}</section>
      </div>
      <section class="card"><div class="card-h"><h2>${T("同業對標：2025 初年度保費成長率")}</h2><span class="code">E6</span></div>
        <div class="row" style="margin-bottom:10px">${D.COMPANIES.map((c) => `<button class="chip btnlike ${peers.includes(c.id) ? "on" : ""}" data-peer="${c.id}">${c.self ? "★ " : ""}${esc(c.name)}</button>`).join("")}</div>
        <div class="grid g2"><div><div class="small ink2" style="margin-bottom:6px">${T("成長率（%）")}</div><div id="cPeerG"></div></div><div><div class="small ink2" style="margin-bottom:6px">${T("初年度保費（億元）")}</div><div id="cPeerF"></div></div></div>
        ${interp("peer", CH.peer.text)}${foot("安聯取自鉅亨網（772.5 億、年增 13.1%）；其他為模擬", "2026-03-31")}</section>`;
    R.columns(R.$("#cAnnual", v), M.annual.map((a) => ({ label: String(a.y), value: a.total, note: a.note === "推算" ? "依報導占比或成長率推算" : "公開數據", color: "var(--accent)", hatch: a.note === "推算" })), { unit: "億元", aria: "新契約保費" });
    R.lineChart(R.$("#cLines", v), { labels: M.months.map((m) => +m.slice(5) + " 月"), series: Object.keys(D.LINES).map((l) => ({ name: D.LINES[l].name, values: M.byLine[l], color: R.lineColor(l) })), unit: " 億", aria: "戰場月保費" });
    R.hbar(R.$("#cShare", v), M.invShare.map((x) => ({ label: R.coName(x.co), value: x.v, self: x.co === "cardif", color: x.co === "cardif" ? "var(--self)" : "var(--line-strong)", note: x.real ? "公開報導" : "模擬", click: () => R.openCompany(x.co) })), { unit: "%", max: 14 });
    R.stack100(R.$("#cChannel", v), M.channel.map((c) => ({ label: c.p, parts: { agent: c.agent, bank: c.bank, broker: c.broker } })), [{ k: "agent", name: "業務員", color: "var(--s1)" }, { k: "bank", name: "銀行", color: "var(--s2)" }, { k: "broker", name: "保經代", color: "var(--s3)" }]);
    R.hbar(R.$("#cMix", v), M.h1mix.map((x) => ({ label: x.k, value: x.v, color: "var(--accent)", note: x.g != null ? `年增 ${x.g}%` : "" })), { unit: " 億", fmt: (x) => R.fmt(x) });
    R.stack100(R.$("#cFx", v), M.currency.map((c) => ({ label: c.p, parts: { twd: c.twd, fx: c.fx } })), [{ k: "twd", name: "台幣", color: "var(--s1)" }, { k: "fx", name: "外幣", color: "var(--s2)" }]);
    const ps = D.COMPANIES.filter((c) => peers.includes(c.id));
    R.hbar(R.$("#cPeerG", v), ps.slice().sort((a, b) => b.kpi.growth - a.kpi.growth).map((c) => ({ label: c.name, value: c.kpi.growth, self: c.self, color: c.self ? "var(--self)" : "var(--line-strong)", note: c.kpi.sim ? "模擬" : "公開", click: () => R.openCompany(c.id) })), { unit: "%", max: 35 });
    R.hbar(R.$("#cPeerF", v), ps.slice().sort((a, b) => b.kpi.fyp - a.kpi.fyp).map((c) => ({ label: c.name, value: c.kpi.fyp, self: c.self, color: c.self ? "var(--self)" : "var(--line-strong)", note: c.kpi.sim ? "模擬" : "公開", click: () => R.openCompany(c.id) })), { unit: "", fmt: (x) => R.fmt(x) });
    R.$$("[data-peer]", v).forEach((b) => (b.onclick = () => { const id = b.dataset.peer; R.peerSel = peers.includes(id) ? peers.filter((x) => x !== id) : peers.concat(id).slice(-6); R.route(); }));
    R.$$("[data-reint]", v).forEach((b) => (b.onclick = async () => {
      const id = b.dataset.reint, o = R.$(`[data-ip="${id}"]`, v); o.innerHTML = `<span class="thinking">${T("AI 解讀中…")}</span>`; b.disabled = true;
      try { const r = await R.AI.run({ feature: "E5 圖表解讀", tier: "quick", cache: false, prompt: `${R.SYS}\n\n用 2–3 句話解讀這張圖對法巴的意義（80 字內），區分公開數據與模擬資料。\n\n${CH[id].data()}\n\n相關情報：\n${R.ctxNews(R.allNews().filter((n) => n.cat === "市場數據" || n.cat === "通路動態"))}`, demo: CH[id].text, onText: ({ text }) => (o.innerHTML = R.md(text)) });
        o.innerHTML = R.md(r.text) + R.aiMeta(r); } catch (e) { o.innerHTML = `<div class="callout crit">${esc(e.message)}</div>`; }
      b.disabled = false;
    }));
    R.$("#mkX", v).onclick = () => R.exportXLSX("市場數據.xlsx", [
      { name: "年度新契約", rows: [["年度", "新契約保費（億）", "銀保占比%", "性質"], ...M.annual.map((a) => [a.y, a.total, a.bank ?? "", a.note])] },
      { name: "戰場月資料（模擬）", rows: [["月份", ...Object.values(D.LINES).map((l) => l.name)], ...M.months.map((m, i) => [m, ...Object.keys(D.LINES).map((l) => M.byLine[l][i])])] },
      { name: "通路結構", rows: [["期間", "業務員%", "銀行%", "保經代%"], ...M.channel.map((c) => [c.p, c.agent, c.bank, c.broker])] },
      { name: "同業對標", rows: [["公司", "FYP（億）", "成長%", "性質"], ...D.COMPANIES.map((c) => [c.name, c.kpi.fyp, c.kpi.growth, c.kpi.sim ? "模擬" : "公開"])] },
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
        <section class="grid g3"><div class="kpi card"><span class="lab">${T("初年度保費")}</span><span class="val">${R.fmt(c.kpi.fyp, c.kpi.fyp % 1 ? 1 : 0)}<small>${T("億")}</small></span>${R.simTag(!c.kpi.sim)}</div><div class="kpi card"><span class="lab">${T("年成長")}</span><span class="val">${c.kpi.growth}<small>%</small></span>${R.simTag(!c.kpi.sim)}</div><div class="kpi card"><span class="lab">${T("業界排名")}</span><span class="val">${c.kpi.rank}</span>${R.simTag(!c.kpi.sim)}</div></section>
        <section class="stack"><h3 style="font-size:14px">${T("基本資料")} <span class="note">H1</span></h3><table class="t"><tbody><tr><th>${T("類型")}</th><td>${esc(T(c.type))}</td></tr><tr><th>${T("母集團")}</th><td>${esc(c.group)}</td></tr><tr><th>${T("主力通路")}</th><td>${esc(c.channels.join("、"))}</td></tr><tr><th>${T("主力險種")}</th><td>${c.lines.map(R.lineChip).join(" ")}</td></tr></tbody></table></section>
        ${c.self ? "" : `<section class="stack"><h3 style="font-size:14px">${T("與法巴的重疊")} <span class="note">H4</span></h3><div class="row">${Object.keys(D.LINES).map((l) => `<span class="chip ${c.lines.includes(l) ? "on" : ""}">${T(c.lines.includes(l) ? "正面競爭" : "無")}・${esc(T(D.LINES[l].name))}</span>`).join("")}</div><div class="small ink2">${T("共用通路：")}${esc(o.ch.join("、") || T("無"))}</div></section>`}
        <section class="ai-out"><div class="row between"><b>${T("這家公司最近在打什麼")} <span class="note">H3</span></b><button class="btn sm" id="coAI">${T("AI 重新分析")}</button></div><div id="coOut" class="md" style="margin-top:6px">${R.md(c.strategy + (news.length ? " " + news.slice(0, 3).map((n) => `[${n.id}]`).join(" ") : ""))}</div></section>
        ${c.facts.length ? `<section class="stack"><h3 style="font-size:14px">${T("公開資訊與策略發言")} <span class="note">H2</span></h3><ul class="md small" style="margin:0">${c.facts.map((f) => `<li>${esc(f.t)} <a href="${esc(f.url)}" target="_blank" rel="noopener">${T("來源 ↗")}</a></li>`).join("")}</ul></section>` : ""}
        <section class="stack"><h3 style="font-size:14px">${T("商品（")}${prods.length}）</h3><div class="row">${prods.map((p) => `<button class="chip btnlike" data-open-product="${p.id}">${R.lineChip(p.line)} ${esc(p.name.replace("（示範）", ""))}</button>`).join("") || `<span class="note">${T("資料庫中尚無商品")}</span>`}</div></section>
        <section class="stack"><h3 style="font-size:14px">${T("近期情報（")}${news.length}）</h3>${news.slice(0, 6).map((n) => `<button class="btn ghost" style="justify-content:flex-start;text-align:left;white-space:normal" data-open-news="${n.id}"><span class="mono small muted">${esc(n.d)}</span> ${esc(n.t)}</button>`).join("") || `<span class="note">${T("沒有相關情報")}</span>`}</section>
        <section class="row"><button class="btn" id="coW">${S.watch.co.includes(id) ? "已追蹤" : "追蹤這家公司"}</button></section>`;
      el.querySelector("#coAI").onclick = async () => { const out = el.querySelector("#coOut"); out.innerHTML = `<span class="thinking">${T("AI 分析中…")}</span>`;
        try { const r = await R.AI.run({ feature: "H3 公司策略摘要", prompt: `${R.SYS}\n\n根據下列資料，用 3 點說明「${c.name}最近在打什麼」，以及對法巴的威脅程度（高／中／低）與原因。150 字內，附編號。\n\n公司：${c.name}｜${c.group}｜${c.strategy}\n商品：\n${R.ctxProducts(prods)}\n情報：\n${R.ctxNews(news)}`,
            demo: `- ${c.strategy} ${news.slice(0, 2).map((n) => `[${n.id}]`).join(" ")}\n- 主力商品：${prods.slice(0, 2).map((p) => `${p.name.replace("（示範）", "")} [${p.id}]`).join("、") || "—"}\n- **對法巴威脅：${o.score >= 5 ? "高" : o.score >= 3 ? "中" : "低"}**，重疊戰場為${o.lines.map((l) => D.LINES[l].name).join("、") || "無"}${o.ch.length ? `，並共用${o.ch.join("、")}通路` : ""}。`, onText: ({ text }) => (out.innerHTML = R.md(text)) });
          out.innerHTML = R.md(r.text) + R.aiMeta(r); } catch (e) { out.innerHTML = `<div class="callout crit">${esc(e.message)}</div>`; } };
      el.querySelector("#coW").onclick = (e) => { if (!S.watch.co.includes(id)) S.watch.co.push(id); else S.watch.co = S.watch.co.filter((x) => x !== id); R.save(); e.target.textContent = T(S.watch.co.includes(id) ? "已追蹤" : "追蹤這家公司"); };
    } });
  };
})();
