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
  const conf = (p, k) => { const r = S.reviews[p.id] && S.reviews[p.id][k]; if (r && r.ok) return 1; if (p.auto) return 1; const c = p.conf && p.conf[k.split(".")[0]]; return c == null ? (p.reviewed ? 1 : 0.92) : c; };
  const pending = (p) => SPEC.filter(([k]) => conf(p, k) < 0.7).length;
  R.specVal = val; R.specShow = show;

  // C. 商品清單、商品詳細、並排比較已改用 API，移到 js/pages.js；這裡保留舊版商品抽屜給舊情報頁與 AI 引用 [P01] 使用
  // ---------- product detail ----------
  R.openProduct = (id) => {
    const p = R.prod(id); if (!p) return;
    const rel = R.allNews().filter((n) => (n.prods || []).includes(p.id) || (n.co.includes(p.co) && n.lines.includes(p.line))).slice(0, 4)
      .concat(D.REGS.filter((g) => (g.prods || []).includes(p.id)).slice(0, 3).map((g) => ({ id: g.id, d: g.d, t: `法規：${g.t}`, reg: true })));
    const render = (el) => {
      const pn = pending(p);
      el.innerHTML = `
        <div class="row">${R.lineChip(p.line)}${p.sub ? `<span class="chip">${esc(p.sub)}</span>` : ""}<span class="chip">${esc(p.status)}</span><span class="chip">${esc(p.cur)}</span>${p.auto ? `<span class="tag-real">官網條款</span>` : p.shelf ? `<span class="tag-real">銀行上架清單</span>` : R.simTag(p.real)}${p.co === "cardif" ? `<span class="chip on">法巴自家商品（比較基準）</span>` : ""}</div>
        <section class="ai-out"><div class="row between"><b>${p.auto ? "一段話總結" : "AI 一段話總結"}</b><button class="btn sm" id="sumBtn">重新產生</button></div><div id="sumOut" class="md" style="margin-top:6px">${R.md(defaultSum(p))}</div></section>
        <section class="stack"><div class="row between"><h3 style="font-size:14px">規格表 <span class="note">${p.auto ? "條款規則抽取・O3 人工覆核" : "C2 AI 抽取・C3 信心度・O3 人工覆核"}</span></h3>${p.auto ? `<span class="note">由條款規則抽取；條款沒寫的欄位不列出</span>` : pn ? `<button class="btn sm" id="okAll" data-need="edit">全部確認無誤</button>` : `<span class="small" style="color:var(--good-ink)">✓ 全部欄位已確認</span>`}</div>
          <div class="tw"><table class="t"><thead><tr><th>欄位</th><th>內容</th><th>${p.auto ? "來源" : "信心度"}</th><th><span class="sr">動作</span></th></tr></thead><tbody>${SPEC.filter(([k]) => !(p.auto || p.shelf) || show(val(p, k)) !== "—").map(([k, lab]) => { const c = conf(p, k); const r = S.reviews[p.id] && S.reviews[p.id][k];
            return `<tr class="${c < 0.7 ? "lowconf" : ""}"><th scope="row" style="position:static">${esc(lab)}</th><td>${esc(show(val(p, k)))}${r && r.v != null ? ` <span class="note">（${esc(r.u)} 修正）</span>` : ""}</td><td>${r && r.ok ? `<span class="small" style="color:var(--good-ink)">✓ 已確認</span>` : p.auto ? `<span class="small muted">條款</span>` : R.confHTML(c)}</td>
              <td style="white-space:nowrap">${r && r.ok ? "" : `<button class="btn sm ghost" data-ok="${k}" data-need="edit">確認</button>`}<button class="btn sm ghost" data-edit="${k}" data-need="edit">修正</button></td></tr>`; }).join("")}</tbody></table></div>
          <div class="note">${p.auto ? `原始文件：${p.src ? `<a href="${esc(p.src)}" target="_blank" rel="noopener">保險公司官網條款 PDF ↗</a>` : "條款 PDF"}${p.articles ? `・共 ${p.articles} 條` : ""}・資料快照 ${esc(R.REAL.meta.snapshot_at)}` : p.shelf ? `來源：${esc((p.banks || []).join("、"))}官網保險商品列表${p.rateSrc ? `・<a href="${esc(p.rateSrc)}" target="_blank" rel="noopener">宣告利率（${esc(p.declaredMonth)}）↗</a>` : ""}・資料快照 ${esc(R.REAL.meta.snapshot_at)}` : `原始文件：${p.src ? `<a href="${esc(p.src)}" target="_blank" rel="noopener">來源 ↗</a>` : "使用者上傳"}`}</div></section>
        <section class="grid g2"><div><h3 style="font-size:14px">${p.auto ? "條款特色（規則整理）" : p.shelf ? "已知資訊" : "賣點"}</h3><ul class="md small">${p.pros.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div><div><h3 style="font-size:14px">${p.auto || p.shelf ? "注意事項" : "弱點"}</h3><ul class="md small">${p.cons.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div></section>
        <section class="stack"><h3 style="font-size:14px">版本紀錄 <span class="note">C5</span></h3>${p.versions.length ? `<div class="tl">${p.versions.slice().reverse().map((x) => `<div class="tl-i" style="cursor:default"><span class="d">${esc(x.d)}</span><span class="m" style="background:${R.lineColor(p.line)}"></span><span class="tx">${esc(x.c)}</span></div>`).join("")}</div>` : `<div class="note">尚無異動紀錄</div>`}</section>
        ${rel.length ? `<section class="stack"><h3 style="font-size:14px">相關情報</h3>${rel.map((n) => `<button class="btn ghost" style="justify-content:flex-start;text-align:left;white-space:normal" ${n.reg ? `data-go="regs"` : `data-open-news="${n.id}"`}><span class="mono small muted">${esc(n.d)}</span> ${esc(n.t)}</button>`).join("")}</section>` : ""}
        <section class="row"><button class="btn" id="simBtn">找相似商品（D3）</button><button class="btn" id="addCmp">${S.cmp.includes(p.id) ? "已在比較清單" : "加入競品比較"}</button><button class="btn" id="wBtn">${S.watch.prod.includes(p.id) ? "已追蹤" : "追蹤這張商品"}</button></section>
        ${R.collabBlock(p.id, "商品")}`;
      el.querySelector("#sumBtn").onclick = async () => { const o = el.querySelector("#sumOut"); o.innerHTML = `<span class="thinking">${T("AI 總結中…")}</span>`;
        try { const r = await R.AI.run({ feature: "C4 商品總結", tier: "quick", prompt: `${R.SYS}\n\n用一段話（80 字內）總結這張商品的賣點與弱點，並指出和法巴同戰場商品相比的關鍵差異。附編號。\n\n${R.ctxProducts([p].concat(R.allProducts().filter((x) => x.co === "cardif" && x.line === p.line && x.id !== p.id)))}`, demo: defaultSum(p), onText: ({ text }) => (o.innerHTML = R.md(text)) });
          o.innerHTML = R.md(r.text) + R.aiMeta(r); } catch (e) { o.innerHTML = `<div class="callout crit">${esc(e.message)}</div>`; } };
      const oa = el.querySelector("#okAll"); if (oa) oa.onclick = () => { SPEC.forEach(([k]) => { const r = ((S.reviews[p.id] = S.reviews[p.id] || {})[k] = S.reviews[p.id][k] || {}); r.ok = true; r.u = R.me().name; }); R.save(); R.audit("人工覆核：全部確認", p.id); render(el); };
      el.querySelectorAll("[data-ok]").forEach((b) => (b.onclick = () => { const r = ((S.reviews[p.id] = S.reviews[p.id] || {})[b.dataset.ok] = S.reviews[p.id][b.dataset.ok] || {}); r.ok = true; r.u = R.me().name; R.save(); R.audit("人工覆核：確認欄位", `${p.id}.${b.dataset.ok}`); render(el); }));
      el.querySelectorAll("[data-edit]").forEach((b) => (b.onclick = () => {
        const k = b.dataset.edit; const td = b.closest("tr").children[1]; const cur = show(val(p, k));
        td.innerHTML = `<div class="row" style="flex-wrap:nowrap"><input type="text" id="ed-${k.replace(".", "-")}" value="${esc(cur === "—" ? "" : cur)}" style="flex:1;min-width:0"><button class="btn sm primary">${T("儲存")}</button></div>`;
        const inp = td.querySelector("input"); inp.focus();
        td.querySelector("button").onclick = () => { let nv = inp.value.trim(); if (["declared", "predetermined", "guarantee", "feeIdx", "funds"].includes(k) && nv !== "" && !isNaN(+nv)) nv = +nv;
          (S.reviews[p.id] = S.reviews[p.id] || {})[k] = { v: nv, ok: true, u: R.me().name }; R.save(); R.audit("人工覆核：修正欄位", `${p.id}.${k}：${cur} → ${nv}`); R.toast(T("已修正並標記已確認")); render(el); };
      }));
      el.querySelector("#wBtn").onclick = () => { if (!S.watch.prod.includes(p.id)) S.watch.prod.push(p.id); else S.watch.prod = S.watch.prod.filter((x) => x !== p.id); R.save(); render(el); };
      R.bindCollab(el, () => render(el));
    };
    R.openSheet({ title: `${p.co === "cardif" ? "★ " : ""}${esc(R.coName(p.co))}｜${esc(R.pname(p))}`, sub: `<span class="mono">${esc(p.id)}</span>・${p.auto ? "核准" : "上市"} ${esc(p.launch)}${p.channel.length ? "・" + esc(p.channel.join("、")) : ""}`, mount: render });
  };
  const defaultSum = (p) => {
    if (p.auto) {
      const peers = R.allProducts().filter((x) => x.auto && x.co === "cardif" && x.sub === p.sub && x.id !== p.id);
      const cmp = p.co !== "cardif" && peers.length ? `法巴同險種（${p.sub}）前置費用中位數 ${R.fmt(med(peers.map((x) => x.premCharge)), 1)}%、解約費用上限中位數 ${R.fmt(med(peers.map((x) => x.surrMax)), 1)}%，這張是 ${p.fees.front}、${p.fees.surrender}。` : "";
      return `${R.coName(p.co)}「${R.pname(p)}」是${p.sub}（${p.cur}），${p.launch} 核准。條款特色：${p.pros.slice(0, 3).join("、")}；注意：${p.cons[0]} [${p.id}]。${cmp}（依條款規則整理，非 AI 產生）`;
    }
    if (p.shelf) {
      const peers = R.allProducts().filter((x) => x.shelf && x.line === p.line);
      const rated = peers.filter((x) => x.declared != null).sort((a, b) => b.declared - a.declared);
      return `${R.coName(p.co)}「${R.pname(p)}」是${D.LINES[p.line].name}商品（${p.cur}${p.sub ? `，銀行分類：${p.sub}` : ""}），目前在 ${(p.banks || []).join("、")}上架 [${p.id}]。` +
        (p.declared != null ? `${p.declaredMonth} 宣告利率 ${p.declared}%，在 ${rated.length} 張有公告利率的上架商品中排第 ${rated.findIndex((x) => x.id === p.id) + 1}。` : "") +
        `同類上架商品共 ${peers.length} 張，法巴 ${peers.filter((x) => x.co === "cardif").length} 張。（依銀行上架清單整理，非 AI 產生）`;
    }
    const self = R.allProducts().find((x) => x.co === "cardif" && x.line === p.line && x.id !== p.id);
    if (p.co === "cardif") return `${p.name}主打${p.pros.slice(0, 2).join("、")}；主要弱點是${p.cons[0]}。是「${D.LINES[p.line].name}」戰場的比較基準 [${p.id}]。`;
    return `${R.coName(p.co)}這張商品的賣點是${p.pros.slice(0, 2).join("、")}，弱點是${p.cons[0]} [${p.id}]。${self ? `和法巴「${R.pname(self)}」相比，最低保費 ${p.min} vs ${self.min}，費用指數 ${p.feeIdx} vs ${self.feeIdx} [${self.id}]。` : ""}`;
  };

  // ---------- 報告匯出用 ----------
  const mdToSlides = (md) => { const out = []; let cur = null; md.split("\n").forEach((l) => { const h = l.match(/^#{1,3}\s+(.*)/); if (h) { cur = { title: h[1], bullets: [] }; out.push(cur); } else if (l.trim() && !/^\|?\s*-{2,}/.test(l)) { if (!cur) { cur = { title: T("摘要"), bullets: [] }; out.push(cur); } cur.bullets.push(l.replace(/^\s*[-*\d.)、]+\s*/, "").replace(/\*\*/g, "").replace(/\|/g, "  ").trim()); } }); return out.filter((s) => s.bullets.length).slice(0, 8); };
  R.mdToSlides = mdToSlides;

  // ================= F. RATES & FUNDS =================
  // 真實宣告利率的規則摘要：各家代表商品的最新利率、最高者、近 7 個月有調整的公司
  const rateSummary = () => {
    const X = D.RATES_REAL, mo = +X.latest.slice(5);
    const d = X.dist.slice().sort((a, b) => b.med - a.med);
    return `${mo} 月各公司中位數最高為${R.coName(d[0].co)} ${d[0].med.toFixed(2)}%、最低為${R.coName(d[d.length - 1].co)} ${d[d.length - 1].med.toFixed(2)}%；市場中位數 ${X.market.med}%（${X.market.n} 張）。` +
      (X.last_change ? `最近一次有調整是 ${X.last_change}${X.movers.length ? `，例如${X.movers.slice(0, 2).map((m) => `${R.coName(m.co)}「${m.name}」${m.from}% → ${m.to}%`).join("、")}` : ""}。` : `近 ${D.RATE_MONTHS.length} 個月都沒有調整。`);
  };

  R.ROUTES.rates = (v) => {
    const th = R.rateTh ?? 4.3, mv = R.rateMv ?? 0.05;
    const X = D.RATES_REAL;
    const series = D.RATES.map((r, i) => ({ name: r.label, short: R.coName(r.co), values: r.v, color: `var(--s${i + 1})`, strong: false }));
    const alerts = [];
    (X ? X.history : []).forEach((h) => Object.entries(h.by).forEach(([co, b]) => { if (b.up) alerts.push({ d: h.m, t: `${R.coName(co)} 調升 ${b.up} 張（${Object.keys(b.steps).filter((k) => +k > 0).join("、")} 個百分點）`, up: true, co }); if (b.down) alerts.push({ d: h.m, t: `${R.coName(co)} 調降 ${b.down} 張`, up: false, co }); }));
    R.allProducts().filter((p) => p.declared != null && p.declared >= th && p.co !== "cardif").sort((a, b) => b.declared - a.declared).slice(0, 5).forEach((p) => alerts.push({ d: p.declaredMonth, t: `${R.coName(p.co)}「${R.pname(p)}」${p.declared.toFixed(2)}%，高於門檻 ${th.toFixed(2)}%`, lvl: true, p: p.id }));
    alerts.sort((a, b) => (a.d < b.d ? 1 : -1));
    const mech = D.COMPANIES.map((c) => { const ps = R.allProducts().filter((p) => p.auto && p.line === "inv" && p.co === c.id); return { co: c.id, self: c.self, n: ps.length, free: ps.filter((p) => p.premCharge === 0).length, dist: ps.filter((p) => p.feat.dist).length, stop: ps.filter((p) => p.feat.stop).length, bonus: ps.filter((p) => p.feat.bonus).length, front: med(ps.map((p) => p.premCharge)), surr: med(ps.map((p) => p.surrMax)) }; }).filter((m) => m.n).sort((a, b) => (b.self ? 1 : 0) - (a.self ? 1 : 0) || b.n - a.n);
    const me0 = mech.find((m) => m.self), freeTop = mech.slice().sort((a, b) => b.free / b.n - a.free / a.n)[0];
    const mechText = me0 ? `法巴 ${me0.n} 張投資型商品中 ${me0.free} 張條款載明免收前置費用（${Math.round((me0.free / me0.n) * 100)}%），${me0.dist} 張有提解／撥回機制；免收前置費用比例最高的是${R.coName(freeTop.co)}（${Math.round((freeTop.free / freeTop.n) * 100)}%）。` : "";
    v.innerHTML = `<div class="ph"><div><div class="eyebrow">F・宣告利率與投資型機制</div><h1>利率與投資型機制</h1><p>美元利變商品宣告利率（各公司分布與中位數趨勢），以及各公司投資型商品條款的費用與給付機制。</p></div></div>
      ${X ? `<div class="callout small">宣告利率取自${X.companies.map((c) => esc(c.name)).join("、")}官網公告（真實資料，最新 ${X.latest}），收錄全部有公告的美元利變與年金商品，看各公司的分布，不挑代表商品。趨勢線只用 7 個月都有公告的商品（固定樣本）。法巴官網沒有公告美元利變宣告利率。</div>` : `<div class="callout warn small">還沒有宣告利率資料。</div>`}
      <div class="grid g-main" style="align-items:start">
        <section class="card"><div class="card-h"><h2>${X ? `${+X.latest.slice(5)} 月宣告利率分布（各公司）` : "宣告利率"}</h2><span class="code">F1・%</span></div><div id="rateD"></div>
          <div class="note" style="margin:6px 0 14px">細線＝最低到最高、色塊＝中間 50%、圓點＝中位數；虛線＝市場中位數。</div>
          <h3 style="font-size:14px">各公司中位數趨勢（固定樣本）</h3><div id="rateC"></div>
          <details style="margin-top:10px"><summary class="small">查看數據表</summary><div class="tw" style="margin-top:8px"><table class="t"><thead><tr><th>公司</th>${D.RATE_MONTHS.map((m) => `<th class="num">${m.slice(5)} 月</th>`).join("")}</tr></thead><tbody>${D.RATES.map((r) => { return `<tr><td>${esc(r.label)}</td>${r.v.map((x) => `<td class="num">${x.toFixed(2)}</td>`).join("")}</tr>`; }).join("")}</tbody></table></div></details>
          ${X ? `<div class="interp"><span class="tag-real">規則摘要</span> ${esc(rateSummary())}</div>` : ""}</section>
        <section class="card"><div class="card-h"><h2>利率異動警示</h2><span class="code">F2</span></div>
          <div class="grid g2"><div class="field"><label for="rTh">利率門檻（%）</label><input id="rTh" type="number" step="0.05" value="${th}"></div><div class="field"><label for="rMv">單月變動 ≥（百分點）</label><input id="rMv" type="number" step="0.05" value="${mv}"></div></div>
          <div class="stack" style="margin-top:10px;gap:6px">${alerts.slice(0, 10).map((a) => `<button class="row small" style="border:0;background:none;padding:4px 0;text-align:left;cursor:pointer;flex-wrap:nowrap" ${a.p ? `data-open-product="${a.p}"` : `data-go="products"`}><span class="mono muted" style="flex:none">${a.d}</span><span class="${a.lvl ? "" : a.up ? "up" : "down"}">${a.lvl ? "⚑" : a.up ? "▲" : "▼"}</span><span>${esc(a.t)}</span></button>`).join("")}</div>
          <button class="btn sm" id="rRule" style="margin-top:10px">把這個門檻存成通知規則</button></section></div>
      <section class="card"><div class="card-h"><h2>投資型商品條款機制（各公司）</h2><span class="code">F3・官網條款</span></div>
        <div class="tw"><table class="t"><thead><tr><th>公司</th><th class="num">商品數</th><th class="num">免收前置費用</th><th class="num">提解／撥回</th><th class="num">停利機制</th><th class="num">加值給付</th><th class="num">前置費用中位數</th><th class="num">解約費用上限中位數</th></tr></thead><tbody>${mech.map((m) => `<tr class="click ${m.self ? "self" : ""}" data-mco="${m.co}"><td>${m.self ? "★ " : ""}${esc(R.coName(m.co))}</td><td class="num">${m.n}</td><td class="num">${m.free}</td><td class="num">${m.dist}</td><td class="num">${m.stop}</td><td class="num">${m.bonus}</td><td class="num">${m.front == null ? "—" : R.fmt(m.front, 1) + "%"}</td><td class="num">${m.surr == null ? "—" : R.fmt(m.surr, 1) + "%"}</td></tr>`).join("")}</tbody></table></div>
        <div class="interp"><span class="tag-real">規則整理</span> ${esc(mechText)}</div>
        <p class="note" style="margin-top:6px">點公司可看該公司的商品清單。投資標的清單（標的數、新增與下架、撥回率）還沒有接上真實資料。</p></section>
      <section class="card"><div class="card-h"><h2>前置費用率中位數（%）</h2><span class="code">F4・官網條款</span></div><div id="payC"></div><p class="note" style="margin-top:8px">只計條款有寫前置費用率的商品。費用低不代表總成本低，還要看保單管理費與標的費用。</p></section>`;
    if (X) R.rangePlot(R.$("#rateD", v), X.dist.map((d) => ({ label: R.coName(d.co), n: d.n, min: d.min, p25: d.p25, med: d.med, p75: d.p75, max: d.max })), { ref: X.market.med, fmt: (x) => x.toFixed(2), unit: "%" });
    const allV = D.RATES.flatMap((r) => r.v).concat(D.RATES.length ? [] : [0]);   // 縱軸依資料範圍
    const yMin = Math.floor((Math.min(...allV) - 0.1) * 10 + 1e-9) / 10, yMax = Math.ceil((Math.max(...allV) + 0.1) * 10 - 1e-9) / 10;
    R.lineChart(R.$("#rateC", v), { labels: D.RATE_MONTHS.map((m) => m.slice(5) + " 月"), series, yFmt: (x) => x.toFixed(2), unit: "%", yMin, yMax, aria: "宣告利率趨勢" });
    R.hbar(R.$("#payC", v), mech.filter((m) => m.front != null).sort((a, b) => a.front - b.front).map((m) => ({ label: R.coName(m.co) + (m.self ? " ★" : ""), value: m.front, color: m.self ? "var(--self)" : "var(--line-strong)", self: m.self, note: `${m.n} 張商品`, click: () => R.openCompany(m.co) })), { unit: "%", fmt: (x) => x.toFixed(1) });
    R.$$("[data-mco]", v).forEach((tr) => (tr.onclick = () => { R.prodState = Object.assign({}, R.prodState || {}, { co: tr.dataset.mco, line: "inv", limit: 50 }); R.go("products"); }));
    R.$("#rTh", v).onchange = (e) => { R.rateTh = +e.target.value; R.route(); };
    R.$("#rMv", v).onchange = (e) => { R.rateMv = +e.target.value; R.route(); };
    R.$("#rRule", v).onclick = () => { S.rules.push({ id: R.uid(), type: "rate_above", v: th, label: `任一公司美元利變商品宣告利率中位數 ≥ ${th.toFixed(2)}%`, on: true }); R.save(); R.renderBell(); R.toast("已新增通知規則"); };
  };
})();
