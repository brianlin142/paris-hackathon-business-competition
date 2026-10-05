/* views-intel.js — A 今日總覽、B 情報動態、G 法規動態、情報詳細頁 */
(function () {
  const R = window.R, D = R.D, esc = R.esc;

  // ---------- helpers ----------
  const heat = (line) => {
    const recent = R.allNews().filter((n) => n.lines.includes(line) && R.daysAgo(n.d) <= 14);
    const score = recent.filter((n) => n.impact.dir === "neg").reduce((a, n) => a + n.imp, 0);
    const lvl = score >= 8 ? "red" : score >= 3 ? "yellow" : "green";
    return { recent, score, lvl, n7: recent.filter((n) => R.daysAgo(n.d) <= 7).length, n30: R.allNews().filter((n) => n.lines.includes(line) && R.daysAgo(n.d) <= 30).length };
  };
  const LV = { red: "高度競爭", yellow: "需留意", green: "平穩" };
  R.heat = heat;

  const newsItem = (n, o = {}) => {
    const evCount = n.ev ? R.allNews().filter((x) => x.ev === n.ev).length : 1;
    const fb = S.fb[n.id];
    const title = S.lang === "en" && n.en ? n.en.t : n.t;
    return `<button class="item ${n.isNew ? "new" : ""}" data-open-news="${n.id}">
      <div class="date">${esc(n.d.slice(5).replace("-", "/"))}<div>${R.impHTML(n.imp)}</div></div>
      <div style="min-width:0">
        <h3>${esc(title)}</h3>
        ${o.compact ? "" : `<div class="why">${esc(n.why)}</div>`}
        <div class="meta"><span class="chip">${esc(n.cat)}</span>${n.co.map((c) => `<span class="chip">${esc(R.coName(c))}</span>`).join("")}${n.lines.map(R.lineChip).join("")}${R.dirHTML(n.impact.dir)}${R.simTag(n.real)}
          ${o.merged && evCount > 1 ? `<span class="badge">${evCount} 則相關報導已合併</span>` : ""}${fb ? `<span class="note">已回饋：${esc({ useful: "有用", irrelevant: "不相關", wrongcat: "分類錯" }[fb.t] || "")}</span>` : ""}
          <span class="note">${esc(n.src)}</span></div>
      </div></button>`;
  };
  R.newsItem = newsItem;

  // ================= A. HOME =================
  R.ROUTES.home = (v) => {
    const me = R.me();
    const top = R.allNews().filter((n) => R.daysAgo(n.d) <= 14).sort((a, b) => b.imp - a.imp || (a.d < b.d ? 1 : -1)).slice(0, 4);
    const sec = {};
    sec.A1 = `<section class="card" id="secA1"><div class="card-h"><h2>今日重點</h2><div class="row"><span class="code">A1</span><button class="btn sm" id="a1ai">依我的角色用 AI 重新挑選</button></div></div>
      <div id="a1list" class="feed" style="margin:0 -18px -18px">${top.map((n) => newsItem(n)).join("")}</div></section>`;
    sec.A2 = `<section id="secA2"><div class="card-h"><h2>四大戰場燈號</h2><span class="code">A2・近 14 天不利情報加權</span></div>
      <div class="grid g4">${Object.keys(D.LINES).map((l) => { const h = heat(l); const L = D.LINES[l]; const vals = D.MARKET.byLine[l];
        return `<button class="bf" data-line="${l}"><div class="bf-h"><b><span class="chip" style="padding:0;border:0;background:none"><span class="sw" style="background:${R.lineColor(l)}"></span></span>${esc(L.name)}</b><span class="light ${h.lvl}"><i></i>${LV[h.lvl]}</span></div>
          <div class="row between"><div><span class="n tnum">${h.n7}</span> <span class="small muted">則／7 天</span></div>${R.spark(vals, R.lineColor(l))}</div>
          <div class="small ink2">近 30 天 ${h.n30} 則・不利分數 ${h.score}</div>
          <div class="small muted">月新契約保費（模擬）${R.fmt(vals[0])} → ${R.fmt(vals[vals.length - 1])} 億</div></button>`; }).join("")}</div></section>`;
    const tlItems = [];
    R.allNews().filter((n) => R.daysAgo(n.d) <= 30 && /新商品|調整|宣告利率|法規|通路/.test(n.cat)).forEach((n) => tlItems.push({ d: n.d, t: n.t, line: n.lines[0], id: n.id, k: n.cat }));
    R.allProducts().forEach((p) => p.versions.forEach((x) => { if (R.daysAgo(x.d) <= 30 && R.daysAgo(x.d) >= 0) tlItems.push({ d: x.d, t: `${R.coName(p.co)}「${R.pname(p)}」${x.c}`, line: p.line, id: p.id, k: "商品異動" }); }));
    tlItems.sort((a, b) => (a.d < b.d ? 1 : -1));
    sec.A3 = `<section class="card" id="secA3"><div class="card-h"><h2>競品動態時間軸</h2><span class="code">A3・近 30 天</span></div>
      <div class="tl">${tlItems.slice(0, 12).map((x) => `<button class="tl-i" ${/^N/.test(x.id) ? `data-open-news="${x.id}"` : `data-open-product="${x.id}"`}><span class="d">${esc(x.d.slice(5).replace("-", "/"))}</span><span class="m" style="background:${R.lineColor(x.line)}"></span><span class="tx">${esc(x.t)} <span class="note">${esc(x.k)}</span></span></button>`).join("")}</div></section>`;
    const k7 = (R.co("cardif") || {}).k7191;
    sec.A4 = `<section id="secA4"><div class="card-h"><h2>市場關鍵數字</h2><span class="code">A4</span></div><div class="grid g4">
      <div class="card kpi"><span class="lab">2026 上半年新契約保費</span><span class="val">7,673<small>億元</small></span><span class="delta up">▲ 51.6% 年增</span><span class="row">${R.simTag(true)}<button class="cite" data-cite="N18">N18</button></span></div>
      <div class="card kpi"><span class="lab">銀行通路占比（2026 上半年）</span><span class="val">38.0<small>%</small></span><span class="delta muted">2025 全年 40.23%</span><span class="row">${R.simTag(true)}<button class="cite" data-cite="N22">N22</button></span></div>
      <div class="card kpi"><span class="lab">年金險新契約年增（2026 上半年）</span><span class="val">111.6<small>%</small></span><span class="delta muted">約 2,678 億元</span><span class="row">${R.simTag(true)}<button class="cite" data-cite="N18">N18</button></span></div>
      ${k7 ? `<div class="card kpi"><span class="lab">法巴保費收入變動率（${esc(k7.period)}）</span><span class="val">${k7.growth > 0 ? "+" : ""}${R.fmt(k7.growth, 1)}<small>%</small></span><span class="delta muted">${k7.n} 家中第 ${k7.rank} 名；中位數 ${R.fmt(k7.median, 1)}%</span><span class="row">${R.simTag(true)}<a class="small" href="#market">看市場數據</a></span></div>` : ""}</div></section>`;
    const w = S.watch;
    const mine = R.allNews().filter((n) => n.co.some((c) => w.co.includes(c)) || n.lines.some((l) => w.line.includes(l)) || w.kw.some((k) => n.t.includes(k))).slice(0, 5);
    sec.A5 = `<section class="card" id="secA5"><div class="card-h"><h2>我的追蹤</h2><div class="row"><span class="code">A5</span><a class="btn sm" href="#watch">管理追蹤</a></div></div>
      <div class="row" style="margin-bottom:8px">${w.co.map((c) => `<span class="chip on">${esc(R.coName(c))}</span>`).join("")}${w.line.map((l) => `<span class="chip on">${esc(D.LINES[l].name)}</span>`).join("")}${w.kw.map((k) => `<span class="chip on">「${esc(k)}」</span>`).join("")}${w.prod.map((p) => `<span class="chip on">${esc(R.pname(R.prod(p)))}</span>`).join("")}</div>
      <div class="feed" style="margin:0 -18px -18px">${mine.map((n) => newsItem(n, { compact: true })).join("") || `<div class="empty">追蹤清單目前沒有新動態</div>`}</div></section>`;
    // role widgets (A6)
    const myTasks = S.assign.filter((a) => a.to === me.id && !a.done);
    const roleW = {
      pm: `<section class="card"><div class="card-h"><h2>我的待辦</h2><a class="small" href="#collab">全部指派</a></div>${myTasks.map((a) => `<div class="stack" style="gap:2px;padding:8px 0;border-bottom:1px solid var(--line)"><span class="small muted">${esc(R.user(a.by).name)} 指派・期限 ${esc(a.due)}</span><span>${esc(a.note)}</span><span>${R.citeHTML(a.item)}</span></div>`).join("") || `<div class="note">沒有待辦</div>`}</section>`,
      mkt: `<section class="card"><div class="card-h"><h2>競品話術重點</h2><span class="note">給行銷素材參考</span></div><ul class="md small" style="margin:0;padding-left:18px">${["安聯分紅：主打最低保費 USD 2,000 與長照附約 [N01]", "台新房貸壽險：3 分鐘 App 投保 [N05]", "南山分紅：近三年實現率逾 100% [N11]"].map((t) => `<li>${R.inline(t)}</li>`).join("")}</ul></section>`,
      act: `<section class="card"><div class="card-h"><h2>宣告利率快報（10 月）</h2><a class="small" href="#rates">看趨勢</a></div><table class="t"><tbody>${D.RATES.map((r) => { const p = R.prod(r.p); const d = r.v[6] - r.v[5]; return `<tr class="${p.co === "cardif" ? "self" : ""}"><td>${esc(R.coName(p.co))}</td><td class="num">${r.v[6].toFixed(2)}%</td><td class="num ${d > 0 ? "up" : d < 0 ? "down" : "muted"}">${d === 0 ? "—" : (d > 0 ? "▲" : "▼") + Math.abs(d).toFixed(2)}</td></tr>`; }).join("")}</tbody></table></section>`,
      ch: `<section class="card"><div class="card-h"><h2>銀行通路動態</h2><span class="note">法巴主要通路</span></div><div class="feed" style="margin:0 -18px -18px">${R.allNews().filter((n) => /銀行/.test(n.ch) && R.daysAgo(n.d) <= 30).slice(0, 4).map((n) => newsItem(n, { compact: true })).join("")}</div></section>`,
      exec: `<section class="card" id="execSum"><div class="card-h"><h2>管理摘要</h2><div class="row"><button class="btn sm" id="execGen">AI 產生本週摘要</button><button class="btn sm" id="execEn">英文版（回報總部）</button></div></div><div id="execOut" class="md ink2">${R.md(EXEC_DEMO)}</div></section>`,
    };
    const ORDER = { pm: ["A1", "role", "A2", "A3", "A5", "A4"], mkt: ["A1", "A3", "role", "A2", "A4", "A5"], act: ["role", "A1", "A2", "A4", "A3", "A5"], ch: ["role", "A1", "A2", "A3", "A5", "A4"], exec: ["role", "A4", "A2", "A1", "A3", "A5"] };
    const order = ORDER[S.role];
    // two-column composition: first block full width; then pairs
    const FULL = { A2: 1, A4: 1 };
    let body = "", grp = [];
    const flush = () => { if (!grp.length) return; body += grp.length === 1 ? grp[0] : `<div class="home-sec"><div>${grp.filter((_, i) => i % 2 === 0).join("")}</div><div>${grp.filter((_, i) => i % 2 === 1).join("")}</div></div>`; grp = []; };
    order.forEach((k) => { const h = k === "role" ? roleW[S.role] : sec[k]; if (FULL[k]) { flush(); body += h; } else grp.push(h); });
    flush();
    v.innerHTML = `<div class="ph"><div><div class="eyebrow">${esc(R.dateLabel(D.TODAY))}・${esc(me.role)}視角</div><h1>${esc(me.name)}，今天有 ${top.filter((n) => n.imp >= 4).length} 則需要你注意的情報</h1><p>依 ${esc(me.role)} 的工作重點排列版面。版面依登入身分自動調整（A6）。</p></div>
      <div class="acts"><button class="btn" data-go="intel">立即抓取最新情報</button><button class="btn primary" data-go="reports">產出本週週報</button></div></div>
      ${body}`;
    R.$$(".bf", v).forEach((b) => (b.onclick = () => { R.intelFilter = { line: b.dataset.line }; R.go("intel"); }));
    const a1 = R.$("#a1ai", v);
    if (a1) a1.onclick = async () => {
      a1.disabled = true; const box = R.$("#a1list", v); box.insertAdjacentHTML("afterbegin", `<div class="thinking" style="padding:12px 18px" id="a1th">AI 正在依「${esc(me.role)}」挑選…</div>`);
      try {
        const list = R.allNews().filter((n) => R.daysAgo(n.d) <= 30);
        const res = await R.AI.run({ feature: "A1 今日重點", json: true, tier: "quick",
          prompt: `${R.SYS}\n\n使用者角色：${me.role}。從下列近 30 天情報中，挑出這個角色今天最該看的 4 則，依優先順序排列，每則用一句話（30 字內）說明為什麼這個角色該在意。\n只回覆 JSON 陣列：[{"id":"N01","why":"..."}]\n\n${R.ctxNews(list)}`,
          demo: DEMO_A1[S.role] });
        const picks = (Array.isArray(res.data) ? res.data : []).filter((x) => R.news(x.id)).slice(0, 5);
        box.innerHTML = picks.map((x) => { const n = Object.assign({}, R.news(x.id), { why: x.why }); return newsItem(n); }).join("") + `<div style="padding:0 18px 12px">${R.aiMeta(res, `・角色：${esc(me.role)}`)}</div>`;
      } catch (e) { R.$("#a1th", v)?.remove(); R.toast(e.message || "AI 失敗"); }
      a1.disabled = false;
    };
    const eg = R.$("#execGen", v);
    if (eg) {
      eg.onclick = async () => { const out = R.$("#execOut", v); out.innerHTML = `<span class="thinking">AI 撰寫中…</span>`; eg.disabled = true;
        try { const r = await R.AI.run({ feature: "A6 管理摘要", prompt: `${R.SYS}\n\n請為主管寫一份本週管理摘要：3 個重點、2 個建議行動，共 150 字內，每點附來源編號。用 Markdown 條列。\n\n${R.ctxNews(R.allNews().filter((n) => R.daysAgo(n.d) <= 14))}`, demo: EXEC_DEMO, onText: ({ text }) => (out.innerHTML = R.md(text)) });
          out.innerHTML = R.md(r.text) + R.aiMeta(r); } catch (e) { out.innerHTML = `<div class="callout crit">${esc(e.message)}</div>`; } eg.disabled = false; };
      R.$("#execEn", v).onclick = async () => { const out = R.$("#execOut", v); const src = out.innerText; out.innerHTML = `<span class="thinking">AI 翻譯中…</span>`;
        try { const r = await R.AI.run({ feature: "B10/K4 英文翻譯", prompt: `Translate this management summary into concise business English for the BNP Paribas Cardif headquarters. Keep the bracketed source IDs like [N01] unchanged. Markdown bullets.\n\n${src}`, demo: EXEC_DEMO_EN, onText: ({ text }) => (out.innerHTML = R.md(text)) });
          out.innerHTML = R.md(r.text) + R.aiMeta(r); } catch (e) { out.innerHTML = `<div class="callout crit">${esc(e.message)}</div>`; } };
    }
  };
  const EXEC_DEMO = `- **分紅戰場升溫**：安聯首張美元分紅保單在銀行通路放量，最低保費低於我方 [N01] [N02]；凱基也推第二波 [N10]。\n- **美元利變利差擴大**：國泰調升至 4.35%、安達 4.40%，我方 4.10% [N03] [N07]。\n- **房貸壽險數位化**：台新推 App 3 分鐘投保並搭附約 [N05]，富邦搭重大疾病附約 [N15]。\n\n**建議行動**\n1. 加速分紅新品上市，並與合作銀行確認第四季貨架 [N01]。\n2. 房貸壽險附約開發列為優先，同步規劃銀行 API 線上投保 [N05]。`;
  const EXEC_DEMO_EN = `- **Participating market heating up**: Allianz's first USD participating policy is scaling through banks with a lower minimum premium than ours [N01] [N02]; KGI launched a second product [N10].\n- **USD rate gap widening**: Cathay raised its declared rate to 4.35% and Chubb to 4.40%, versus our 4.10% [N03] [N07].\n- **Mortgage life goes digital**: Taishin launched 3-minute in-app sign-up with riders [N05]; Fubon bundles a critical-illness rider [N15].\n\n**Recommended actions**\n1. Accelerate our participating launch and secure Q4 bank shelf space [N01].\n2. Prioritise mortgage-life riders and plan API-based online sign-up with partner banks [N05].`;
  const DEMO_A1 = {
    pm: [{ id: "N01", why: "分紅新品規格要直接對標安聯" }, { id: "N05", why: "房貸壽險附約與線上投保需加速" }, { id: "N16", why: "投資型費用結構面臨低費率挑戰" }, { id: "N08", why: "費用揭露新規影響商品設計" }],
    mkt: [{ id: "N01", why: "銀行端將主推安聯分紅，需準備對抗話術" }, { id: "N05", why: "台新主打 3 分鐘投保，體驗訴求強" }, { id: "N11", why: "分紅實現率成為行銷比較重點" }, { id: "N14", why: "健康管理回饋可借鏡做差異化" }],
    act: [{ id: "N03", why: "國泰調升利率，需評估我方調整空間" }, { id: "N07", why: "安達利率高出我方 0.3 個百分點" }, { id: "N04", why: "富邦維持利率，觀察市場分歧" }, { id: "N08", why: "總費用率揭露影響費用設計" }],
    ch: [{ id: "N01", why: "合作銀行第四季主推安聯分紅" }, { id: "N05", why: "銀行 App 投保改變房貸壽險銷售" }, { id: "N06", why: "金控整併擠壓外商銀保夥伴" }, { id: "N12", why: "保誠加碼銀保，貨架競爭加劇" }],
    exec: [{ id: "N01", why: "主力分紅戰場出現強勁對手" }, { id: "N03", why: "美元利變利差擴大影響年金銷售" }, { id: "N05", why: "房貸壽險主場面臨數位化挑戰" }, { id: "N22", why: "銀保通路回溫，競爭同步升溫" }],
  };

  // ================= B. INTEL =================
  R.intelFilter = null;
  R.ROUTES.intel = (v) => {
    const f = Object.assign({ q: "", co: "", line: "", cat: "", imp: 1, real: "", days: 0, merged: true, sem: false }, R.intelState || {}, R.intelFilter || {});
    R.intelFilter = null; R.intelState = f;
    v.innerHTML = `<div class="ph"><div><div class="eyebrow">B・新聞與情報監控</div><h1>情報動態</h1><p>系統自動蒐集新聞、主管機關公告與各公司官網，AI 負責分類、打標籤、評重要性，並寫出對法巴的影響。</p></div>
      <div class="acts"><button class="btn" id="pasteBtn">貼上文章讓 AI 分析</button><button class="btn primary" id="ingestBtn" data-need="edit">立即抓取最新情報</button></div></div>
      <div class="card" style="padding:12px 16px"><div class="row between"><div class="row small ink2"><span class="light green"><i></i></span>${D.SOURCES.length} 個資料來源・資料快照 ${esc(R.REAL ? R.REAL.meta.snapshot_at : D.TODAY)}・共 ${R.allNews().length} 則情報（公開 ${R.allNews().filter((n) => n.real).length}、模擬 ${R.allNews().filter((n) => !n.real).length}）<a href="#admin">管理來源</a></div>
        <div class="row"><span class="small muted">顯示語言</span><div class="seg" role="group" aria-label="語言"><button data-lang="zh" aria-pressed="${S.lang !== "en"}">中文</button><button data-lang="en" aria-pressed="${S.lang === "en"}">English</button></div></div></div></div>
      <div class="card" style="padding:14px 16px"><div class="grid fgrid" style="grid-template-columns:minmax(0,2fr) repeat(4,minmax(0,1fr));gap:10px" id="filters">
        <div class="field"><label for="fq">關鍵字${f.sem ? "（語意搜尋）" : ""}</label><div class="row" style="flex-wrap:nowrap"><input id="fq" type="search" value="${esc(f.q)}" placeholder="例如：誰在搶銀行通路" style="flex:1"><label class="row small" title="用 AI 理解問題意思再找相關情報"><input type="checkbox" id="fsem" ${f.sem ? "checked" : ""}>語意</label></div></div>
        <div class="field"><label for="fco">公司</label><select id="fco"><option value="">全部公司</option>${D.COMPANIES.map((c) => `<option value="${c.id}" ${f.co === c.id ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></div>
        <div class="field"><label for="fcat">分類</label><select id="fcat"><option value="">全部分類</option>${D.CATS.map((c) => `<option ${f.cat === c ? "selected" : ""}>${c}</option>`).join("")}</select></div>
        <div class="field"><label for="fimp">重要性</label><select id="fimp">${[1, 2, 3, 4, 5].map((i) => `<option value="${i}" ${+f.imp === i ? "selected" : ""}>${i === 1 ? "全部" : `${i} 以上`}</option>`).join("")}</select></div>
        <div class="field"><label for="fdays">時間</label><select id="fdays">${[[0, "全部"], [7, "近 7 天"], [30, "近 30 天"], [90, "近 90 天"]].map(([d, t]) => `<option value="${d}" ${+f.days === d ? "selected" : ""}>${t}</option>`).join("")}</select></div>
      </div>
      <div class="row between" style="margin-top:10px"><div class="row">${Object.keys(D.LINES).map((l) => `<button class="chip btnlike ${f.line === l ? "on" : ""}" data-fline="${l}"><span class="sw" style="background:${R.lineColor(l)}"></span>${esc(D.LINES[l].name)}</button>`).join("")}
        <select id="freal" aria-label="資料來源類型" style="padding:2px 8px;font-size:12px"><option value="">公開＋模擬</option><option value="real" ${f.real === "real" ? "selected" : ""}>只看公開報導</option><option value="sim" ${f.real === "sim" ? "selected" : ""}>只看模擬情境</option></select></div>
        <div class="row"><span class="small muted">B6</span><div class="seg"><button data-merge="1" aria-pressed="${f.merged}">事件卡（合併）</button><button data-merge="0" aria-pressed="${!f.merged}">全部報導</button></div></div></div></div>
      <div id="semNote"></div>
      <div class="card flush"><div id="feed" class="feed"></div></div>`;
    const draw = (ids) => {
      let list = R.allNews().filter((n) => (!f.co || n.co.includes(f.co)) && (!f.line || n.lines.includes(f.line)) && (!f.cat || n.cat === f.cat) && n.imp >= f.imp && (!f.days || R.daysAgo(n.d) <= f.days) && (!f.real || (f.real === "real") === n.real));
      if (ids) list = ids.map((id) => list.find((n) => n.id === id)).filter(Boolean);
      else if (f.q && !f.sem) { const q = f.q.toLowerCase(); list = list.filter((n) => (n.t + n.sum.join("") + n.why + n.co.map(R.coName).join("")).toLowerCase().includes(q)); }
      if (f.merged) { const seen = new Set(); list = list.filter((n) => (!n.ev ? true : seen.has(n.ev) ? false : seen.add(n.ev))); }
      R.$("#feed", v).innerHTML = list.map((n) => newsItem(n, { merged: f.merged })).join("") || `<div class="empty">沒有符合條件的情報。試著放寬篩選或清除關鍵字。</div>`;
    };
    draw();
    const upd = () => { f.q = R.$("#fq", v).value; f.co = R.$("#fco", v).value; f.cat = R.$("#fcat", v).value; f.imp = +R.$("#fimp", v).value; f.days = +R.$("#fdays", v).value; f.real = R.$("#freal", v).value; f.sem = R.$("#fsem", v).checked; R.$("#semNote", v).innerHTML = ""; if (!f.sem || !f.q) draw(); };
    ["#fco", "#fcat", "#fimp", "#fdays", "#freal", "#fsem"].forEach((s) => (R.$(s, v).onchange = upd));
    R.$("#fq", v).oninput = () => { if (!R.$("#fsem", v).checked) upd(); };
    R.$("#fq", v).onkeydown = async (e) => {
      if (e.key !== "Enter" || !R.$("#fsem", v).checked) return;
      upd(); const note = R.$("#semNote", v); note.innerHTML = `<span class="thinking">AI 正在理解「${esc(f.q)}」並比對情報…</span>`;
      try {
        const res = await R.AI.run({ feature: "B7 語意搜尋", json: true, tier: "quick", prompt: `你是情報檢索系統。依使用者問題的「意思」（不只是字面），從下列情報中找出相關的，依相關度排序。只回覆 JSON：{"ids":["N01"],"reason":"一句話說明怎麼理解這個問題"}\n\n問題：${f.q}\n\n${R.ctxNews()}`,
          demo: semDemo(f.q) });
        const ids = (res.data.ids || []).filter((id) => R.news(id));
        note.innerHTML = `<div class="callout small"><span class="tag-ai">語意搜尋</span> ${esc(res.data.reason || "")}（找到 ${ids.length} 則${res.demo ? "，示範模式以同義詞比對" : ""}）</div>`;
        draw(ids);
      } catch (err) { note.innerHTML = `<div class="callout crit small">${esc(err.message)}</div>`; }
    };
    R.$$("[data-fline]", v).forEach((b) => (b.onclick = () => { f.line = f.line === b.dataset.fline ? "" : b.dataset.fline; R.route(); }));
    R.$$("[data-merge]", v).forEach((b) => (b.onclick = () => { f.merged = b.dataset.merge === "1"; R.route(); }));
    R.$$("[data-lang]", v).forEach((b) => (b.onclick = () => { S.lang = b.dataset.lang; R.save(); R.route(); }));
    R.$("#ingestBtn", v).onclick = () => ingest(() => R.route());
    R.$("#pasteBtn", v).onclick = () => pasteDialog();
  };
  const SYN = { 銀行: ["銀行", "銀保", "通路", "貨架", "App"], 利率: ["宣告利率", "利率", "利差"], 分紅: ["分紅", "實現率"], 房貸: ["房貸", "附約"], 費用: ["費用", "前置", "揭露"], 高齡: ["高齡", "退休", "年金"], 數位: ["App", "線上", "數位"] };
  const semDemo = (q) => {
    const keys = Object.keys(SYN).filter((k) => q.includes(k) || SYN[k].some((s) => q.includes(s)));
    const terms = keys.flatMap((k) => SYN[k]).concat(q.split(/\s+/));
    const ids = R.allNews().map((n) => ({ id: n.id, s: terms.filter((t) => t && (n.t + n.sum.join("") + n.ch).includes(t)).length })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).map((x) => x.id);
    return { ids: ids.slice(0, 8), reason: keys.length ? `把問題理解為與「${keys.join("、")}」相關，並擴充同義詞：${keys.flatMap((k) => SYN[k]).join("、")}` : "以關鍵字比對" };
  };

  // ---------- B1 ingest ----------
  const INBOX_DEMO = {
    N90: { cat: "競品新商品", co: ["allianz"], lines: ["par"], ch: "銀行／業務員", cur: "USD", seg: "中高齡退休族", imp: 5, why: "安聯在分紅戰場加速，第四季與法巴新品正面撞期。", sum: ["安聯第四季將推第二張分紅保單。", "主打結合長期照顧保障。", "最低保費約 USD 1,500，銀行與業務員雙通路。"], impact: { lines: ["par"], dir: "neg", text: "法巴分紅新品需提前定案差異化賣點（例如分紅透明度、健康管理服務），並與銀行確認上架時程。" }, en: { t: "Allianz to launch a second participating policy in Q4 with long-term care cover", sum: ["Allianz plans a second participating policy in Q4.", "It bundles long-term care protection.", "Minimum premium is about USD 1,500, sold via banks and agents."] } },
    N91: { cat: "宣告利率", co: ["pru"], lines: ["usd"], ch: "業務員／銀行", cur: "USD", seg: "家庭保障", imp: 3, why: "市場出現首家調降，利率競爭可能趨緩。", sum: ["保誠美元利變壽險 10 月宣告利率由 4.25% 調降至 4.15%。", "原因為投資收益率變動。", "與國泰、安達調升方向相反。"], impact: { lines: ["usd"], dir: "pos", text: "利差縮小，法巴 4.10% 的劣勢略為減輕，可再觀察一個月。" }, en: { t: "Prudential cuts USD declared rate to 4.15% in October", sum: ["Prudential lowered its USD declared rate from 4.25% to 4.15%.", "It cites changes in investment yield.", "This runs counter to Cathay's and Chubb's increases."] } },
    N92: { cat: "法規監理", co: [], lines: ["inv", "usd"], ch: "全通路", cur: "—", seg: "高齡客戶", imp: 4, why: "影響法巴投資型與美元商品的銀行端銷售流程。", sum: ["65 歲以上客戶投保投資型與外幣保單需強化適合度評估。", "需進行關懷提問。", "需保留錄音錄影紀錄。"], impact: { lines: ["inv", "usd"], dir: "neg", text: "銀行端作業時間拉長，可能影響高齡客群成交率；建議提供合作銀行數位化的關懷提問工具。" }, en: { t: "Regulator issues elderly-customer suitability guidance", sum: ["Customers aged 65+ buying investment-linked or FX policies need stronger suitability checks.", "Care questions are required.", "Audio/video records must be kept."] } },
  };
  const analyzePrompt = (title, body) => `${R.SYS}\n\n請分析下列保險新聞，回覆 JSON（只能用指定代碼）：\n{"cat":"從 ${D.CATS.join("/")} 擇一","co":["公司代碼"],"lines":["戰場代碼"],"ch":"通路","cur":"幣別","seg":"目標客群","imp":1到5,"why":"為什麼重要（30字內）","sum":["三句摘要"],"impact":{"lines":["戰場代碼"],"dir":"neg|pos|neu","text":"對法巴的影響與建議（80字內）"},"en":{"t":"English title","sum":["three English sentences"]}}\n公司代碼：${D.COMPANIES.map((c) => `${c.id}=${c.name}`).join("、")}\n戰場代碼：${Object.values(D.LINES).map((l) => `${l.id}=${l.name}`).join("、")}\n\n標題：${title}\n內文：${body}`;
  const ingest = (after) => {
    R.openSheet({ title: "立即抓取最新情報", modal: true, sub: "B1 自動蒐集 → B2–B5 AI 分析", body: `<div id="ingLog" class="stack small"></div>`, mount: async (el) => {
      const log = (h) => el.querySelector("#ingLog").insertAdjacentHTML("beforeend", `<div>${h}</div>`);
      const pending = D.INBOX.filter((x) => !S.ingested.includes(x.id));
      log(`<span class="mono muted">${R.now()}</span> 連線 9 個來源（RSS、主管機關、各公司官網）…`); await R.sleep(500);
      log(`<span class="mono muted">${R.now()}</span> 已略過 1 個依 robots 規則停用的來源`); await R.sleep(300);
      if (!pending.length) { log(`沒有新的相關情報。示範資料已全部抓取，可在後台「重設示範資料」重來。`); return; }
      log(`<span class="mono muted">${R.now()}</span> 取得 47 則新文章，關鍵字預篩後剩 ${pending.length} 則，交給 AI 分析：`);
      for (const it of pending) {
        const row = document.createElement("div"); row.className = "card"; row.style.padding = "10px 12px"; row.innerHTML = `<b>${esc(it.t)}</b><div class="thinking">AI 分類、打標籤、評重要性中…</div>`; el.querySelector("#ingLog").appendChild(row);
        try {
          const r = await R.AI.run({ feature: "B2–B5 情報分析", json: true, tier: "quick", prompt: analyzePrompt(it.t, it.body), demo: INBOX_DEMO[it.id] });
          const a = normalize(r.data, INBOX_DEMO[it.id]);
          const n = Object.assign({ id: it.id, d: it.d, t: it.t.replace("（模擬）", ""), src: it.src, real: false, url: null, ev: it.id === "N90" ? "E1" : it.id === "N91" ? "E2" : null, isNew: true, aiLive: !r.demo }, a);
          S.newsExtra.push(n); S.ingested.push(it.id); R.save(); R.audit("抓取並分析情報", it.id);
          row.innerHTML = `<div class="row between"><b>${esc(n.t)}</b>${R.impHTML(n.imp)}</div><div class="meta row" style="margin-top:4px"><span class="chip">${esc(n.cat)}</span>${n.co.map((c) => `<span class="chip">${esc(R.coName(c))}</span>`).join("")}${n.lines.map(R.lineChip).join("")}${R.dirHTML(n.impact.dir)}<span class="tag-ai">${r.demo ? "示範分析" : "AI 即時分析"}</span></div><div class="small ink2" style="margin-top:4px">${esc(n.why)}</div>`;
        } catch (e) { row.innerHTML += `<div class="callout crit small">${esc(e.message)}</div>`; }
      }
      log(`<div class="row" style="margin-top:6px"><button class="btn primary" id="ingDone">查看情報動態</button></div>`);
      el.querySelector("#ingDone").onclick = () => { R.closeLayer(); after && after(); R.renderBell(); };
    } });
  };
  const normalize = (a, fb) => {
    a = a && typeof a === "object" ? a : {}; fb = fb || {};
    const ok = (arr, valid) => (Array.isArray(arr) ? arr.filter((x) => valid.includes(x)) : []);
    const coIds = D.COMPANIES.map((c) => c.id), lineIds = Object.keys(D.LINES);
    const out = {
      cat: D.CATS.includes(a.cat) ? a.cat : fb.cat || "公司策略", co: ok(a.co, coIds), lines: ok(a.lines, lineIds),
      ch: a.ch || fb.ch || "—", cur: a.cur || "—", seg: a.seg || "—", imp: Math.max(1, Math.min(5, Math.round(+a.imp || fb.imp || 3))),
      why: a.why || fb.why || "", sum: Array.isArray(a.sum) && a.sum.length ? a.sum.slice(0, 3).map(String) : fb.sum || [],
      impact: { lines: ok(a.impact && a.impact.lines, lineIds), dir: ["neg", "pos", "neu"].includes(a.impact && a.impact.dir) ? a.impact.dir : "neu", text: (a.impact && a.impact.text) || "" },
      en: a.en && a.en.t ? { t: String(a.en.t), sum: Array.isArray(a.en.sum) ? a.en.sum.map(String) : [] } : fb.en || null,
    };
    if (!out.lines.length) out.lines = out.impact.lines.length ? out.impact.lines : fb.lines || ["inv"];
    if (!out.impact.lines.length) out.impact.lines = out.lines;
    return out;
  };
  R.normalizeNews = normalize;
  const pasteDialog = () => {
    R.openSheet({ title: "貼上文章讓 AI 分析", modal: true, sub: "可貼新聞、公告或競品 DM 文字", body: `
      <div class="field"><label for="pt">標題</label><input id="pt" type="text" value="（範例）友邦人壽推出外幣分紅保單線上試算，30 秒看分紅情境"></div>
      <div class="field"><label for="pb">內文</label><textarea id="pb" rows="6">友邦人壽宣布在官網與合作銀行 App 推出美元分紅保單線上試算工具，客戶輸入年齡與預算即可看到高、中、低三種分紅情境與保額成長。友邦表示將以此強化分紅商品的透明度，第四季起於三家合作銀行上線。</textarea></div>
      <div class="row"><button class="btn primary" id="pgo">AI 分析</button><span class="note">分析結果可加入情報庫</span></div><div id="pout"></div>`,
      mount: (el) => { el.querySelector("#pgo").onclick = async () => {
        const t = el.querySelector("#pt").value.trim(), b = el.querySelector("#pb").value.trim(); if (!b) return R.toast("請先貼上內文");
        const out = el.querySelector("#pout"); out.innerHTML = `<span class="thinking">AI 分析中…</span>`;
        try {
          const r = await R.AI.run({ feature: "B2–B5 貼上分析", json: true, tier: "quick", prompt: analyzePrompt(t, b), demo: { cat: "競品新商品", co: ["aia"], lines: ["par"], ch: "銀行／數位", cur: "USD", seg: "家庭保障", imp: 4, why: "分紅透明度成為新的競爭點，與法巴差異化方向重疊。", sum: ["友邦推出美元分紅保單線上試算工具。", "可看高中低三種分紅情境。", "第四季於三家合作銀行上線。"], impact: { lines: ["par"], dir: "neg", text: "法巴規劃中的「透明分紅」差異化賣點被搶先，建議加快試算工具並強調分紅說明品質。" }, en: { t: "AIA launches online participating-policy illustration tool", sum: ["AIA launched an online illustration tool for USD participating policies.", "It shows high, mid and low dividend scenarios.", "It rolls out to three partner banks in Q4."] } } });
          const a = normalize(r.data);
          out.innerHTML = `<div class="ai-out"><div class="row"><span class="chip">${esc(a.cat)}</span>${a.co.map((c) => `<span class="chip">${esc(R.coName(c))}</span>`).join("")}${a.lines.map(R.lineChip).join("")}${R.impHTML(a.imp)}${R.dirHTML(a.impact.dir)}</div>
            <p style="margin-top:8px"><b>為什麼重要：</b>${esc(a.why)}</p><ul class="md">${a.sum.map((s) => `<li>${esc(s)}</li>`).join("")}</ul><p><b>對法巴的影響：</b>${esc(a.impact.text)}</p>${R.aiMeta(r)}</div>
            <div class="row" style="margin-top:10px"><button class="btn primary" id="padd" data-need="edit">加入情報庫</button></div>`;
          out.querySelector("#padd").onclick = () => { const n = Object.assign({ id: "N" + (100 + S.newsExtra.length), d: D.TODAY, t: t || "使用者貼上的文章", src: "使用者貼上", real: false, url: null, ev: null, isNew: true }, a); S.newsExtra.push(n); R.save(); R.audit("新增情報（貼上）", n.id); R.closeLayer(); R.toast("已加入情報庫"); R.route(); };
        } catch (e) { out.innerHTML = `<div class="callout crit">${esc(e.message)}</div>`; }
      }; } });
  };

  // ---------- news detail ----------
  R.openNews = (id) => {
    const n = R.news(id); if (!n) return;
    const evs = n.ev ? R.allNews().filter((x) => x.ev === n.ev && x.id !== n.id) : [];
    const rel = n.prods ? n.prods.map(R.prod).filter(Boolean).slice(0, 6) : R.allProducts().filter((p) => n.lines.includes(p.line) && (n.co.includes(p.co) || p.co === "cardif")).slice(0, 6);
    const watched = n.co.some((c) => S.watch.co.includes(c));
    const render = (el) => {
      const showEn = el.dataset.en === "1" && n.en;
      el.innerHTML = `
        <div class="row">${R.impHTML(n.imp)}<span class="small">重要性 ${n.imp}/5</span>${R.dirHTML(n.impact.dir)}${R.simTag(n.real)}${n.isNew ? `<span class="tag-ai">新抓取</span>` : ""}</div>
        <div class="callout"><b>為什麼重要（${n.auto ? "規則判讀" : "B4 評分理由"}）</b><div>${esc(n.why)}</div></div>
        <section class="stack"><div class="row between"><h3 style="font-size:14px">${n.auto ? `重點 <span class="note">規則整理，不是 AI 摘要</span>` : `三行摘要 <span class="note">B5</span>`}</h3><div class="seg"><button data-l="zh" aria-pressed="${!showEn}">中文</button><button data-l="en" aria-pressed="${!!showEn}">English</button></div></div>
          ${showEn ? `<p><b>${esc(n.en.t)}</b></p><ol class="md">${n.en.sum.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>` : `<ol class="md" style="margin:0">${n.sum.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>`}
          ${!n.en ? `<div><button class="btn sm" id="trBtn">AI 翻譯成英文（B10）</button><div id="trOut"></div></div>` : ""}</section>
        <section class="stack"><h3 style="font-size:14px">對法巴的影響</h3><div class="row">${n.impact.lines.map(R.lineChip).join("")}${R.dirHTML(n.impact.dir)}</div><p>${esc(n.impact.text)}</p>
          <div><button class="btn sm" id="deepBtn">AI 深入分析：建議行動</button></div><div id="deepOut"></div></section>
        <section class="stack"><h3 style="font-size:14px">${n.auto ? "標籤 <span class=\"note\">規則判讀</span>" : "AI 標籤 <span class=\"note\">B2・B3</span>"}</h3>
          <table class="t"><tbody><tr><th>分類</th><td>${esc(n.cat)}</td></tr><tr><th>公司</th><td>${n.co.map(R.coChip).join(" ") || "—"}</td></tr><tr><th>險種戰場</th><td>${n.lines.map(R.lineChip).join(" ")}</td></tr><tr><th>幣別</th><td>${esc(n.cur)}</td></tr><tr><th>通路</th><td>${esc(n.ch)}</td></tr><tr><th>目標客群</th><td>${esc(n.seg)}</td></tr></tbody></table></section>
        <section class="stack"><h3 style="font-size:14px">來源 <span class="note">B8</span></h3>
          <div class="small">${esc(n.src)}・發布 ${esc(n.d)}</div>
          ${n.url ? `<a href="${esc(n.url)}" target="_blank" rel="noopener">開啟原文 ↗</a>` : `<div class="note">此為模擬情境，沒有原文連結。正式版會連到原始報導。</div>`}
          <div class="note">只保存摘要與連結，不轉載全文（O7）。</div></section>
        ${evs.length ? `<section class="stack"><h3 style="font-size:14px">同一事件的其他報導 <span class="note">B6 已合併</span></h3>${evs.map((x) => `<button class="btn ghost" style="justify-content:flex-start;text-align:left;white-space:normal" data-open-news="${x.id}"><span class="mono small muted">${esc(x.d)}</span> ${esc(x.t)}</button>`).join("")}</section>` : ""}
        ${rel.length ? `<section class="stack"><h3 style="font-size:14px">相關商品${n.prodCount > rel.length ? `（共 ${n.prodCount} 張，顯示 ${rel.length} 張）` : ""}</h3><div class="row">${rel.map((p) => `<button class="chip btnlike" data-open-product="${p.id}">${p.co === "cardif" ? "★ " : ""}${esc(R.coName(p.co))}｜${esc(R.pname(p))}</button>`).join("")}</div>
          <div><button class="btn" id="cmpBtn">把這些商品放進競品比較</button></div></section>` : ""}
        <section class="stack"><h3 style="font-size:14px">這則分析準確嗎？ <span class="note">B9 回饋會用來調整模型</span></h3>
          <div class="row"><button class="btn sm" data-fb="useful">有用</button><button class="btn sm" data-fb="irrelevant">不相關</button><select id="fbCat" aria-label="正確分類" style="font-size:12px"><option value="">分類錯了，應該是…</option>${D.CATS.map((c) => `<option>${c}</option>`).join("")}</select>
          ${S.fb[n.id] ? `<span class="note">已回饋（${esc(S.fb[n.id].u)}）</span>` : ""}</div></section>
        <section class="row"><button class="btn" id="watchBtn">${watched ? "已追蹤相關公司" : "追蹤這家公司"}</button></section>
        ${R.collabBlock(n.id, "情報")}`;
      el.querySelectorAll("[data-l]").forEach((b) => (b.onclick = () => { el.dataset.en = b.dataset.l === "en" && n.en ? "1" : "0"; if (b.dataset.l === "en" && !n.en) R.toast("這則還沒有英文版，請用 AI 翻譯"); render(el); }));
      const tr = el.querySelector("#trBtn"); if (tr) tr.onclick = async () => { const o = el.querySelector("#trOut"); o.innerHTML = `<span class="thinking">翻譯中…</span>`;
        try { const r = await R.AI.run({ feature: "B10 英文翻譯", tier: "quick", prompt: `Translate into concise business English (title line, then 3 bullets):\n${n.t}\n${n.sum.join("\n")}`, demo: `**${n.t}**\n- (Demo) English summary will be generated live when AI is connected.`, onText: ({ text }) => (o.innerHTML = R.md(text)) }); o.innerHTML = `<div class="md">${R.md(r.text)}</div>${R.aiMeta(r)}`; } catch (e) { o.innerHTML = `<div class="callout crit">${esc(e.message)}</div>`; } };
      el.querySelector("#deepBtn").onclick = async () => { const o = el.querySelector("#deepOut"); o.innerHTML = `<div class="ai-out"><span class="thinking">AI 分析中，約 10–30 秒…</span></div>`;
        const prodCtx = R.ctxProducts(R.allProducts().filter((p) => n.lines.includes(p.line)));
        try { const r = await R.AI.run({ feature: "B5 深入分析", prompt: `${R.SYS}\n\n針對這則情報，寫出：1) 這件事的本質（一句話）2) 對法巴哪條商品線、哪個商品影響最大 3) 三個具體建議行動（含負責部門：商品開發/精算/行銷/通路）。200 字內，Markdown，附來源編號。\n\n情報：\n${R.ctxNews([n])}\n\n相關商品：\n${prodCtx}`,
            demo: deepDemo(n), onText: ({ text }) => (o.innerHTML = `<div class="ai-out md">${R.md(text)}</div>`) });
          o.innerHTML = `<div class="ai-out"><div class="md">${R.md(r.text)}</div>${R.aiMeta(r)}</div>`; R.audit("AI 深入分析", n.id); } catch (e) { o.innerHTML = `<div class="callout crit">${esc(e.message)}</div>`; } };
      const cb = el.querySelector("#cmpBtn"); if (cb) cb.onclick = () => { S.cmp = rel.slice(0, 4).map((p) => p.id); R.save(); R.closeLayer(); R.go("compare"); };
      el.querySelectorAll("[data-fb]").forEach((b) => (b.onclick = () => { S.fb[n.id] = { t: b.dataset.fb, u: R.me().name }; R.save(); R.audit("情報回饋", `${n.id}：${b.textContent}`); R.toast("謝謝，回饋已記錄"); render(el); }));
      el.querySelector("#fbCat").onchange = (e) => { if (!e.target.value) return; S.fb[n.id] = { t: "wrongcat", to: e.target.value, u: R.me().name }; R.save(); R.audit("情報回饋：分類錯", `${n.id} → ${e.target.value}`); R.toast(`已回報正確分類：${e.target.value}`); render(el); };
      el.querySelector("#watchBtn").onclick = () => { n.co.forEach((c) => { if (!S.watch.co.includes(c)) S.watch.co.push(c); }); R.save(); R.toast("已加入追蹤清單"); render(el); };
      R.bindCollab(el, () => render(el));
    };
    R.openSheet({ title: esc(S.lang === "en" && n.en ? n.en.t : n.t), sub: `<span class="mono">${esc(n.id)}</span>・${esc(n.d)}・${esc(n.src)}`, body: "", mount: (el) => { el.dataset.en = S.lang === "en" ? "1" : "0"; render(el); } });
  };
  const deepDemo = (n) => {
    if (n.id === "N01" || n.id === "N90") return `**本質**：投資型龍頭用低門檻＋長照附約切入分紅，並借重既有銀行通路快速放量 [N01] [N02]。\n\n**影響最大**：分紅戰場，特別是法巴美元分紅終身壽險 [P02]（最低保費 USD 3,000 高於安聯的 USD 2,000 [P06]）。\n\n**建議行動**\n1. 商品開發：下半年分紅新品評估把最低保費降到 USD 2,000 以下，並加長照或健康管理服務（可延用豐祿人生的健康管理資源 [P01]）。\n2. 通路：本週與前三大合作銀行確認第四季主推清單與上架時程。\n3. 行銷：準備「分紅透明說明」素材，回應實現率比較 [N11]。`;
    if (n.lines.includes("usd")) return `**本質**：美元利變商品宣告利率競賽持續，利差直接影響銀行理專推薦 [${n.id}]。\n\n**影響最大**：法巴美元利率變動型年金 [P05]，目前 4.10%，低於安達 4.40% [P11] 與國泰 4.35% [P14]。\n\n**建議行動**\n1. 精算：試算調升 0.1–0.2 個百分點的資產負債影響。\n2. 商品開發：若不調利率，強化解約費用期間或附加服務作為賣點。\n3. 通路：提供理專「總報酬」比較表，而非只比宣告利率。`;
    if (n.lines.includes("mort")) return `**本質**：房貸壽險從「銀行櫃台搭售」轉向「數位投保＋附約」 [${n.id}]。\n\n**影響最大**：法巴房貸定期壽險 [P03]，目前沒有附約、線上體驗待加強。\n\n**建議行動**\n1. 商品開發：把健康、傷害附約列為第四季優先（呼應總經理公開規劃 [N20]）。\n2. 通路：與合作銀行討論 API 串接，在房貸 App 流程內投保。\n3. 法遵：確認銷售頁面清楚揭露「非貸款必要條件」[G6]。`;
    return `**本質**：${n.why}\n\n**影響最大**：${n.impact.lines.map((l) => D.LINES[l].name).join("、")}。\n\n**建議行動**\n1. 商品開發：比較相關競品規格，確認是否需要調整。\n2. 行銷：更新銷售話術與比較素材。\n3. 通路：向合作銀行說明我方優勢。 [${n.id}]`;
  };

  // ================= G. REGS =================
  R.ROUTES.regs = (v) => {
    const topics = ["全部", ...Array.from(new Set(D.REGS.map((g) => g.topic)))];
    const cur = R.regTopic || "全部";
    const all = D.REGS.filter((g) => cur === "全部" || g.topic === cur).sort((a, b) => (a.d < b.d ? 1 : -1));
    const lim = R.regLimit || 12, list = all.slice(0, lim);
    const relNews = R.allNews().filter((n) => n.cat === "法規監理").slice(0, 8);
    v.innerHTML = `<div class="ph"><div><div class="eyebrow">G・法規與監理動態（商品面）</div><h1>法規動態</h1><p>保發中心法規異動與函釋（真實資料，以規則判讀對投資型商品的影響），只看「法規對商品設計的影響」。裁罰案例與稽核追蹤屬於 5-1 題範圍。</p></div>
      <div class="acts"><button class="btn primary" id="regAI">貼上法規條文讓 AI 解析</button></div></div>
      <div class="tabs" role="tablist">${topics.map((t) => `<button role="tab" aria-selected="${t === cur}" data-topic="${esc(t)}">${esc(t)}</button>`).join("")}</div>
      ${cur !== "全部" ? `<div class="callout"><b>專題：${esc(cur)}</b><div>${esc(TOPIC_SUM[cur] || "")}</div></div>` : ""}
      <div class="grid g-main" style="align-items:start"><div class="stack" style="gap:14px">${list.map((g) => `
        <article class="card"><div class="row between"><div class="row"><span class="mono small muted">${esc(g.d)}</span><span class="chip">${esc(g.status)}</span><span class="chip">${esc(g.topic)}</span>${R.simTag(g.real)}</div><span class="mono small muted">${esc(g.id)}</span></div>
          <h2 style="font-size:16px;margin:8px 0">${esc(g.t)}</h2>
          <p class="ink2">${g.auto ? `<span class="tag-real">規則判讀</span>` : `<span class="tag-ai">AI 解析</span>`} ${esc(g.analysis)}</p>
          <div class="grid g2" style="margin-top:10px"><div><div class="small muted">商品設計注意事項（G2）</div><ul class="md small" style="margin:4px 0">${g.design.map((d) => `<li>${esc(d)}</li>`).join("")}</ul></div>
          <div><div class="small muted">受影響的法巴商品線（G3）</div><div class="row" style="margin-top:6px">${g.affected.map((a) => { const L = Object.values(D.LINES).find((l) => l.name === a); return L ? R.lineChip(L.id) : `<span class="chip">${esc(a)}</span>`; }).join("")}</div>
          <div class="small muted" style="margin-top:8px">受影響商品</div><div class="row" style="margin-top:4px">${(() => { const ps = g.prods ? g.prods.map(R.prod).filter(Boolean) : R.allProducts().filter((p) => p.co === "cardif" && g.lines.includes(p.line)); const tot = g.prodCount || ps.length; return ps.slice(0, 6).map((p) => `<button class="chip btnlike" data-open-product="${p.id}">${esc(R.pname(p))}</button>`).join("") + (tot > 6 ? `<span class="note">等 ${tot} 張</span>` : "") || `<span class="note">—</span>`; })()}</div></div></div>
          ${g.url ? `<a class="small" href="${esc(g.url)}" target="_blank" rel="noopener">${g.auto ? esc(g.src) + " 原文" : "來源"} ↗</a>` : `<span class="note">模擬情境，無原文連結</span>`}</article>`).join("")}
        ${all.length > lim ? `<button class="btn" id="regMore">顯示更多（還有 ${all.length - lim} 則）</button>` : ""}</div>
        <div class="stack" style="gap:14px"><section class="card"><div class="card-h"><h3>相關監理新聞</h3><span class="code">G1</span></div><div class="feed" style="margin:0 -18px -18px">${relNews.map((n) => newsItem(n, { compact: true })).join("")}</div></section>
        <section class="card"><div class="card-h"><h3>蒐集範圍</h3></div><ul class="md small" style="margin:0"><li>保發中心法規資料庫：法規異動、行政函釋</li><li>金管會：新聞稿、裁罰案件</li><li>判讀方式：關鍵字與條款比對（規則），標示可能受影響的投資型商品</li></ul></section></div></div>`;
    R.$$("[data-topic]", v).forEach((b) => (b.onclick = () => { R.regTopic = b.dataset.topic; R.regLimit = 12; R.route(); }));
    const rm = R.$("#regMore", v); if (rm) rm.onclick = () => { R.regLimit = lim + 20; R.route(); };
    R.$("#regAI", v).onclick = () => R.openSheet({ title: "貼上法規條文讓 AI 解析", modal: true, sub: "G2 法規重點自動解析", body: `
      <div class="field"><label for="rgt">條文或公告內容</label><textarea id="rgt" rows="7">（範例）保險業銷售外幣計價保險商品時，應於建議書以圖表方式揭露匯率變動對保單價值之影響，並至少列示匯率升值、持平、貶值各 10% 之情境。本規定自 2027 年 1 月 1 日起適用於新銷售之商品。</textarea></div>
      <div class="row"><button class="btn primary" id="rgGo">AI 解析</button></div><div id="rgOut"></div>`,
      mount: (el) => { el.querySelector("#rgGo").onclick = async () => {
        const o = el.querySelector("#rgOut"); o.innerHTML = `<span class="thinking">AI 解析中…</span>`;
        try {
          const r = await R.AI.run({ feature: "G2 法規解析", json: true, prompt: `${R.SYS}\n\n解析下列法規對法巴商品設計的影響。只回覆 JSON：{"summary":"一句話重點","effective":"生效日或未知","lines":["inv|par|mort|usd"],"design":["商品設計注意事項，3 點"],"products":["受影響的法巴商品編號"],"urgency":"高|中|低"}\n法巴商品：\n${R.ctxProducts(R.allProducts().filter((p) => p.co === "cardif"))}\n\n條文：\n${el.querySelector("#rgt").value}`,
            demo: { summary: "外幣保單建議書需以圖表揭露匯率 ±10% 情境。", effective: "2027-01-01", lines: ["usd", "par"], design: ["更新美元商品建議書範本，加入三種匯率情境圖表", "銀行端試算系統需同步修改", "理專訓練教材加入匯率風險說明"], products: ["P02", "P05", "P01"], urgency: "中" } });
          const a = r.data;
          o.innerHTML = `<div class="ai-out"><p><b>${esc(a.summary || "")}</b></p><div class="row" style="margin:8px 0"><span class="chip">生效：${esc(a.effective || "未知")}</span><span class="chip">急迫性：${esc(a.urgency || "—")}</span>${(a.lines || []).filter((l) => D.LINES[l]).map(R.lineChip).join("")}</div>
            <ul class="md">${(a.design || []).map((d) => `<li>${esc(d)}</li>`).join("")}</ul><div class="row">${(a.products || []).filter(R.prod).map((p) => `<button class="chip btnlike" data-open-product="${p}">${esc(R.prod(p).name)}</button>`).join("")}</div>${R.aiMeta(r)}</div>`;
        } catch (e) { o.innerHTML = `<div class="callout crit">${esc(e.message)}</div>`; }
      }; } });
  };
  const TOPIC_SUM = {
    "IFRS 17／TW-ICS": "2026 年起正式接軌。高保證儲蓄型商品資本成本上升，分紅、投資型與保障型相對有利，正好是法巴的主力戰場。",
    "AI 治理": "金管會 AI 指引要求可解釋、可追溯與人為監督。本系統所有 AI 產出都附來源、信心度，並保留人工覆核。",
    "投資型保險規範": "費用揭露、標的管理與適合度評估是近年重點，影響投資型商品的費用設計與銷售流程。",
    "外幣保單": "匯率風險揭露持續強化，美元利變與美元分紅商品的建議書與理專訓練需同步更新。",
    "高齡友善": "高齡客戶投保需強化適合度與關懷，投資型與外幣保單的銀行端流程會受影響。",
    "銀行通路規範": "房貸壽險不得與貸款核准綁定，銀行端話術與告知需清楚。",
    "投資型商品規範": "規則判讀為會影響投資型商品的法規異動（例如保險經紀、投資型保險、外幣保險相關規定）。卡片列出可能受影響的法巴商品。",
    "資本與清償能力": "自有資本、風險資本與新一代清償能力制度相關規定，影響商品的資本成本。",
    "其他法規": "規則判讀沒有對應到特定商品的法規異動，仍需法遵人工判讀。",
  };
})();
