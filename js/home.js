/*
 * js/home.js － 首頁（#home，原「今日總覽」）
 * 上方 3 張輪播海報，內容依每天更新的資料自動挑選；順序和主題依登入帳號的部門角色（ORDER）。
 * 下方兩個區塊：最新情報（5 則）、我的任務（成員看進行中的任務，主管看待審核的提交）。
 */
(function () {
  const R = window.R, D = R.D, U = window.UI, API = window.API, esc = U.esc;
  const t = (s, vars) => window.I18N.t(s, vars);
  const mmdd = (d) => d.slice(5).replace("-", "/");
  let slide = 0; // 目前第幾張海報（換頁回來時保留）

  const fmtDeclared = (v, opts) => {
    if (v == null || isNaN(v)) return "—";
    const o = opts || {};
    if (window.DecimalRules) return window.DecimalRules.formatMetric(v, "declared_rate", o);
    const u = o.unit !== undefined ? o.unit : "%";
    return Number(v).toFixed(2) + u;
  };

  // ---------- 海報小圖表（白色線條，畫在色塊上） ----------
  const hbars = (rows, fmt) => {
    const max = Math.max(...rows.map((r) => r.v), 1e-9);
    return `<div class="pbars">${rows.map((r) => `<div class="pbar"><span class="pbar-l">${esc(r.label)}</span><span class="pbar-t"><i style="width:${Math.max(4, (r.v / max) * 100)}%"></i></span><span class="pbar-v tnum">${esc(fmt(r.v, r))}</span></div>`).join("")}</div>`;
  };
  const cols = (rows) => {
    const max = Math.max(...rows.map((r) => r.v), 1);
    return `<div class="pcols">${rows.map((r) => `<div class="pcol"><span class="pcol-v tnum">${r.v}</span><span class="pcol-b" style="height:${Math.max(3, (r.v / max) * 100)}%"></span><span class="pcol-l">${esc(r.label)}</span></div>`).join("")}</div>`;
  };

  // ---------- 三張海報的內容（依資料自動挑選） ----------
  function posters() {
    const out = [];
    // 1. 競品動態：最新一則競品新商品；關鍵數字＝近 90 天競品新核准張數
    const comp = R.allNews().filter((n) => n.cat === "競品新商品");
    if (comp.length) {
      const n = comp[0], recent = comp.filter((x) => R.daysAgo(x.d) <= 90), by = {};
      recent.forEach((x) => x.co.forEach((c) => (by[c] = (by[c] || 0) + (x.prodCount || (x.prods || []).length || 1))));
      const rows = Object.entries(by).map(([c, v]) => ({ label: R.coName(c), v })).sort((a, b) => b.v - a.v).slice(0, 4);
      out.push({ key: "comp", kind: t("競品動態"), title: n.t, desc: R.firstSentence(R.newsSummary(n)), date: n.d,
        num: rows.reduce((a, r) => a + r.v, 0), unit: t("張"), cap: t("近 90 天競品新核准商品"), chart: hbars(rows, (v) => `${v} ${t("張")}`),
        open: () => R.openNews(n.id) });
    }
    // 2. 金融市場：本月宣告利率；關鍵數字＝市場中位數，圖＝各公司中位數
    const X = D.RATES_REAL;
    if (X) {
      const n = R.allNews().find((x) => x.cat === "宣告利率");
      const mo = +X.latest.slice(5);
      const rows = X.dist.slice().sort((a, b) => b.med - a.med).map((d) => ({ co: d.co, label: R.coName(d.co).replace("人壽", ""), v: d.med }));
      const last = X.last_change ? t("最近一次調整在 {m}。", { m: `${X.last_change.slice(0, 4)} 年 ${+X.last_change.slice(5)} 月` }) : "";
      out.push({ key: "rate", kind: t("金融市場"), title: n ? n.t : t("{m}美元利變宣告利率", { m: `${mo} 月` }), date: n ? n.d : `${X.latest}-01`,
        desc: t("各公司中位數介於 {lo}% 到 {hi}%。", { lo: fmtDeclared(rows[rows.length - 1].v, { mode: "unified", unit: "" }), hi: fmtDeclared(rows[0].v, { mode: "unified", unit: "" }) }) + (last && window.I18N.lang === "en" ? " " : "") + last,
        num: fmtDeclared(X.market.med, { mode: "unified", unit: "" }), unit: "%", cap: t("{m}宣告利率市場中位數", { m: `${mo} 月` }), chart: hbars(rows, (v, r) => fmtDeclared(v, { company: r.co })),
        open: () => R.go("market?item=rates") });
    }
    // 3. 法規政策：近 30 天最重要的一則（判定規則見 core.js 的 R.topRegs）；圖＝近 6 個月每月法規異動則數
    const g = R.topRegs(1)[0];
    if (g) {
      const base = new Date(D.TODAY + "T00:00:00");
      const months = Array.from({ length: 6 }, (_, i) => { const d = new Date(base.getFullYear(), base.getMonth() - 5 + i, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; });
      const rows = months.map((m) => ({ label: window.I18N.d(`${+m.slice(5)} 月`), v: D.REGS.filter((x) => x.d.slice(0, 7) === m).length }));
      out.push({ key: "reg", kind: t("法規政策"), title: g.t, desc: R.regLine(g), date: g.d,
        num: D.REGS.filter((x) => R.daysAgo(x.d) <= 30).length, unit: t("則"), cap: t("近 30 天法規異動"), chart: cols(rows),
        open: () => R.openReg(g.id) });
    }
    // 4. 市場（行銷第一張）：人身保險業保費收入
    const dem = R.REAL && R.REAL.market && R.REAL.market.demand;
    if (dem) {
      const ytd = dem.ytd.filter((x) => x.line !== "合計"), tot = dem.ytd.find((x) => x.line === "合計"), fast = ytd.slice().sort((a, b) => b.growth - a.growth)[0];
      out.push({ key: "mkt", kind: t("市場數據"), title: t("{p}人身保險業保費收入成長 {g}%", { p: dem.ytd_label, g: tot.growth }), desc: t("成長最快的是{l}，比去年同期 +{g}%。", { l: fast.line, g: fast.growth }), date: (dem.source && dem.source.fetched_at || D.TODAY).slice(0, 10),
        num: R.fmt(tot.this, 0), unit: t("億"), cap: t("{p}保費收入", { p: dem.ytd_label }), chart: hbars(ytd.map((x) => ({ label: x.line.replace("個人", ""), v: x.growth })), (v) => `+${v}%`),
        open: () => { location.hash = "market?item=income"; } });
    }
    // 5. 本週重點（主管第一張）：近 7 天的情報與法規，依重要度挑最重要的一則，下面列其餘幾則
    // 排序用和法規重點卡片相同的分數（重要度、跟商品設計有關的關鍵字、新舊程度）；只跟產險有關的不列入
    const wk = R.allNews().map((n) => ({ id: n.id, t: n.t, gist: n.gist, d: n.d, imp: n.imp })).concat(D.REGS.filter((g) => !/財產保險/.test(g.t)).map((g) => ({ id: g.id, t: g.t, gist: g.gist, d: g.d, imp: g.imp, reg: true }))).filter((x) => R.daysAgo(x.d) <= 7).sort((a, b) => R.regScore(b) - R.regScore(a));
    if (wk.length) {
      const top = wk[0];
      out.push({ key: "week", kind: t("本週重點"), title: top.t, desc: R.firstSentence(top.reg ? R.regLine(R.reg(top.id)) : R.newsSummary(R.news(top.id))), date: top.d,
        num: wk.length, unit: t("則"), cap: t("近 7 天新情報與壽險相關法規"), chart: `<ul class="plist">${wk.slice(1, 4).map((x) => `<li>${esc(x.t)}</li>`).join("")}</ul>`,
        open: () => R.openTarget(top.id) });
    }
    return out;
  }
  // 各部門角色看到的海報順序（取前 3 張）
  const ORDER = { pm: ["comp", "rate", "reg"], channel: ["comp", "rate", "reg"], actuary: ["rate", "reg", "comp"], investment: ["comp", "reg", "rate"], marketing: ["mkt", "comp", "reg"], exec: ["week", "comp", "rate"] };
  const byRole = (all) => { const o = ORDER[window.getCurrentRole()] || ORDER.pm; return o.map((k) => all.find((p) => p.key === k)).filter(Boolean).concat(all.filter((p) => !o.includes(p.key) && ["comp", "rate", "reg"].includes(p.key))).slice(0, 3); };

  const arrow = (d) => `<svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const posterHTML = (p, i, n) => `<article class="slide slide-${p.key}" role="group" aria-roledescription="${t("海報")}" aria-label="${i + 1} / ${n}" ${i === slide ? "" : 'aria-hidden="true"'}>
      <div class="wrap slide-in">
        <div class="slide-main">
          <div class="slide-kind">${esc(p.kind)}<span>${esc(mmdd(p.date))}</span></div>
          <h2 class="slide-t">${esc(p.title)}</h2>
          ${p.desc ? `<p class="slide-d">${esc(p.desc)}</p>` : ""}
          <div class="slide-btns"><button class="btn slide-go" type="button" data-poster-go="${i}" ${i === slide ? "" : 'tabindex="-1"'}>${t("前往了解")}</button></div>
        </div>
        <div class="slide-fig"><div class="slide-num tnum">${esc(p.num)}<small>${esc(p.unit)}</small></div><div class="slide-cap">${esc(p.cap)}</div>${p.chart}</div>
      </div></article>`;

  // ---------- 首頁 ----------
  R.ROUTES.home = (v) => {
    v.classList.add("view-full");
    const ps = byRole(posters());
    if (slide >= ps.length) slide = 0;
    v.innerHTML = `<section class="hero" aria-roledescription="${t("輪播")}" aria-label="${t("今日重點")}">
        <div class="hero-track" style="transform:translateX(-${slide * 100}%)">${ps.map((p, i) => posterHTML(p, i, ps.length)).join("")}</div>
        ${ps.length > 1 ? `<button class="hero-arr prev" type="button" aria-label="${t("上一張")}">${arrow("M13.5 4.5 7 11l6.5 6.5")}</button><button class="hero-arr next" type="button" aria-label="${t("下一張")}">${arrow("M8.5 4.5 15 11l-6.5 6.5")}</button>
        <div class="hero-dots">${ps.map((_, i) => `<button type="button" aria-label="${t("第 {n} 張", { n: i + 1 })}" ${i === slide ? 'aria-current="true"' : ""} data-dot="${i}"></button>`).join("")}</div>` : ""}
      </section>
      <div class="wrap home-grid">
        <section class="card"><div class="card-h"><h2>${t("最新情報")}</h2><a class="more-link" href="#intel">${t("看全部")} →</a></div>
          <div class="nlist">${R.allNews().slice(0, 5).map(R.newsRow).join("")}</div></section>
        <section class="card" id="homeInbox"><div class="card-h"><h2>${t("我的任務")}</h2><a class="more-link" href="#collab">${t("看全部")} →</a></div><div id="hoList"></div></section>
      </div>`;
    const go = (i) => {
      slide = (i + ps.length) % ps.length;
      v.querySelector(".hero-track").style.transform = `translateX(-${slide * 100}%)`;
      v.querySelectorAll(".slide").forEach((s, k) => { s.toggleAttribute("aria-hidden", k !== slide); s.querySelectorAll("button").forEach((b) => (b.tabIndex = k === slide ? 0 : -1)); });
      v.querySelectorAll("[data-dot]").forEach((d, k) => (k === slide ? d.setAttribute("aria-current", "true") : d.removeAttribute("aria-current")));
    };
    const prev = v.querySelector(".hero-arr.prev"), next = v.querySelector(".hero-arr.next");
    if (prev) { prev.onclick = () => go(slide - 1); next.onclick = () => go(slide + 1); }
    v.querySelectorAll("[data-dot]").forEach((d) => (d.onclick = () => go(+d.dataset.dot)));
    v.querySelectorAll("[data-poster-go]").forEach((b) => (b.onclick = () => ps[+b.dataset.posterGo].open()));
    // 觸控：左右滑動切換
    const hero = v.querySelector(".hero"); let x0 = null;
    hero.addEventListener("touchstart", (e) => { x0 = e.touches[0].clientX; }, { passive: true });
    hero.addEventListener("touchend", (e) => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) > 50) go(slide + (dx < 0 ? 1 : -1)); });
    hero.addEventListener("keydown", (e) => { if (e.key === "ArrowLeft") go(slide - 1); if (e.key === "ArrowRight") go(slide + 1); });
    loadInbox(v);
  };

  // ---------- 我的任務：成員看進行中的任務，主管看待審核的提交 ----------
  function loadInbox(v) {
    const box = v.querySelector("#hoList"); if (!box || !R.collab) return;
    const mgr = R.collab.isManager(), today = new Date().toISOString().slice(0, 10);
    const rows = R.collab.tasks().filter((x) => x.status === (mgr ? "submitted" : "in_progress")).slice(0, 4);
    box.innerHTML = rows.length ? `<ul class="inbox">${rows.map((x) => `<li><button type="button" class="inbox-t" data-task="${esc(x.id)}">${esc(x.title)}</button>
        <div class="inbox-m"><span>${mgr ? esc(t("{who} 已提交，等你審核", { who: x.assignees.map((a) => R.user(a).name).join("、") })) : `${x.type === "group" ? esc(t("小組任務")) + "・" : ""}${esc(t("指派人：{n}", { n: R.user(x.by).name }))}`}</span>
        <span class="${x.status === "in_progress" && x.due < today ? "late" : ""}">${t("期限")} ${esc(x.due.slice(5).replace("-", "/"))}</span></div></li>`).join("")}</ul>`
      : `<div class="empty">${t(mgr ? "目前沒有待審核的提交" : "目前沒有進行中的任務")}</div>`;
    box.querySelectorAll("[data-task]").forEach((b) => (b.onclick = () => R.openTarget("task:" + b.dataset.task)));
  }
  window.addEventListener("collabchange", () => { if (R.session && R.current() === "home") loadInbox(document.getElementById("view")); });
})();
