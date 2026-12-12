/* js/compare.js — 比較表頁 #compare（F59–F72）。資料只經 window.API（compareTable、fundsTable、similarProducts、compareCatalog、compareExport），
 * 數字由 js/compare-core.js 產生（F58），這裡只畫畫面。
 *   網址：#compare?ids=P1,P2&wb=<工作台編號>&tab=ins|funds|dev&diff=1（wb：這張表是用哪一次工作台的條件做的，js/workbench.js 的 R.workbenchSaved；
 *         舊連結的 rule=、cat= 不再使用，會被忽略）
 *   欄頭商品名稱：滑鼠移上去（或鍵盤聚焦）出現「開啟條款原文」「尋找相似商品」（F72，js/workbench.js）
 *   分頁：保險商品（比較表）、投資標的（模擬資料）、商品開發（js/pages.js 的規格定位與機制矩陣，R.compareDevTools）
 *   法巴欄固定在欄位名稱右邊；點格子開側邊面板（來源、取位、資料日期、break-even 圖）；字體四段與投影；匯出 Excel／PDF（A3 橫式列印）
 *   介面不放說明文字（使用者 2026-12-11）：來源、取位、公式都在點了才開的面板與匯出檔裡。
 * 小助手（js/assistant.js）經 R.compareCtl 操作這一頁。 */
(function () {
  const R = window.R, API = window.API, esc = R.esc;
  const t = (s, vars) => window.I18N.t(s, vars);
  const CC = window.CompareCore;
  const FS_KEY = "radar-font-v1";
  const FS = ["s", "m", "l", "xl"], FS_NAME = { s: "小", m: "中", l: "大", xl: "投影" };

  // ================= 字體（全站，F63） =================
  R.fontSize = () => { try { const v = localStorage.getItem(FS_KEY); return FS.includes(v) ? v : "m"; } catch (e) { return "m"; } };
  R.setFontSize = (v) => {
    if (!FS.includes(v)) return;
    try { localStorage.setItem(FS_KEY, v); } catch (e) { /* 無痕模式 */ }
    document.documentElement.dataset.fs = v;
    document.querySelectorAll("[data-fs-set]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.fsSet === v)));
  };
  document.documentElement.dataset.fs = R.fontSize();

  // ================= 頁面狀態 =================
  const st = { tab: "ins", ids: [], wb: null, diff: false, mark: "base", open: {}, table: null, catalog: null };
  const hashOf = (o = {}) => {
    const q = new URLSearchParams();
    const tab = o.tab || st.tab, ids = o.ids || st.ids;
    if (tab !== "ins") q.set("tab", tab);
    if (ids && ids.length) q.set("ids", ids.join(","));
    const wb = o.wb === undefined ? (tab === st.tab ? st.wb : null) : o.wb;
    if (wb && ids && ids.length) q.set("wb", wb);
    if ((o.diff === undefined ? st.diff : o.diff)) q.set("diff", "1");
    const s = q.toString().replace(/%2C/g, ",").replace(/%3A/g, ":");
    return "#compare" + (s ? "?" + s : "");
  };
  // 換網址；網址沒變（不會觸發 hashchange、不會重畫）時直接通知在等的小助手，免得它空等
  const nav = (h) => { if (location.hash === h && R.current() === "compare" && !st.loading && st.table) { flushReady(true); return; } location.hash = h.slice(1); };
  const go = (o) => nav(hashOf(o));
  const replaceUrl = () => { try { history.replaceState(null, "", hashOf()); } catch (e) { /* 舊瀏覽器 */ } };

  const catalog = async () => st.catalog || (st.catalog = (await API.compareCatalog()).data);
  const MARK = { base: "跟法巴比", all: "最有利／最不利" };
  // 格子裡的資料文字：英文模式查資料字典（I18N.d），但「全球」「台灣」這類短字在字典裡是公司名，先用這裡的意思；
  // 畫面上包 data-i18n-skip，避免全站自動翻譯又換一次
  const VALUE_EN = { 全球: "Global", 台灣: "Taiwan", 美國: "US", 歐洲: "Europe", 亞洲: "Asia", 股票: "Equity", 債券: "Bond", 平衡: "Balanced", 貨幣: "Money market",
    共同基金: "Mutual fund", 代操帳戶: "Managed account", 貨幣帳戶: "Money market account", 有: "Yes", 無: "No", 不收: "None", 銷售中: "On sale", 停售: "Discontinued" };
  const CUR_EN = { 元: "TWD", 美元: "USD", 歐元: "EUR", 英鎊: "GBP", 加幣: "CAD", 澳幣: "AUD", 紐幣: "NZD", 港幣: "HKD", 日圓: "JPY", 人民幣: "CNY", 南非幣: "ZAR" };
  const tv = (x) => {
    const v = String(x == null ? "" : x);
    if (!window.I18N || window.I18N.lang !== "en") return v;
    if (VALUE_EN[v]) return VALUE_EN[v];
    let m = v.match(/^第 (\d+) 年起$/); if (m) return `From year ${m[1]}`;
    if (v === "10 年內未達") return "Not within 10 years";
    m = v.match(/^第 (\d+) 年$/); if (m) return `Year ${m[1]}`;
    m = v.match(/^([\d.]+) 年$/); if (m) return `${m[1]} yrs`;
    m = v.match(/^([\d.]+) (\S+?)(?:（(?:前 (\d+) 年)?、?(達標免收)?）)?$/);   // 後收定額（F70）：「3 美元（達標免收）」
    if (m && CUR_EN[m[2]]) return `${CUR_EN[m[2]]} ${m[1]}${m[3] || m[4] ? ` (${[m[3] && `first ${m[3]} yrs`, m[4] && "waived above threshold"].filter(Boolean).join(", ")})` : ""}`;
    return window.I18N.d(v);
  };
  const val = (x) => `<span class="cx-v" data-i18n-skip>${esc(tv(x))}</span>`;
  const fmtTag = (k) => (k === "mock" ? `<span class="cx-tag">${t("模擬")}</span>` : k === "assumption" ? `<span class="cx-tag">${t("假設")}</span>` : "");

  // ================= 路由 =================
  R.ROUTES.compare = (v) => {
    exitProjection(true);
    const q = (k) => R.param(k);
    st.tab = ["ins", "funds", "dev"].includes(q("tab")) ? q("tab") : "ins";
    st.ids = (q("ids") || "").split(",").map((s) => s.trim()).filter(Boolean);
    st.wb = q("wb") || null;
    st.diff = q("diff") === "1";
    if (st.tab === "ins" && st.ids.length < 2) return defaultPick(v);
    if (st.tab === "funds" && st.ids.length < 2) { location.replace(hashOf({ tab: "funds", ids: ["T01", "T02", "T06", "T09", "T10", "T14"] })); return; }
    draw(v);
  };

  // 沒有指定商品：以法巴一張投資型商品為基準，挑同險種、同細類、同幣別的
  async function defaultPick(v) {
    v.innerHTML = window.UI.loadingHTML();
    try {
      const cat = await catalog(), sameLine = cat.products.filter((p) => p.is_self && p.line === "inv");
      const base = (sameLine.find((p) => /變額年金/.test(p.sub || "")) || sameLine[0] || cat.products.find((p) => p.is_self) || {}).id || null;
      const sim = (await API.similarProducts({ base, limit: 8 })).data;
      if (sim.ids.length < 2) { v.innerHTML = `<div class="empty">${t("沒有符合的商品")}</div>`; return; }
      location.replace(hashOf({ ids: sim.ids, wb: null }));
    } catch (e) { v.innerHTML = window.UI.errorHTML(e); }
  }

  // ================= 畫面骨架 =================
  const TABS = [["ins", "保險商品"], ["funds", "投資標的"], ["dev", "商品開發"]];
  function draw(v) {
    v.classList.add("view-cx");
    v.innerHTML = `<div class="ph cx-ph"><h1>${t("比較表")}</h1>
        <div class="seg seg-lg cx-tabs" role="tablist">${TABS.map(([k, l]) => `<button type="button" role="tab" data-tab="${k}" aria-selected="${st.tab === k}" aria-pressed="${st.tab === k}">${t(l)}</button>`).join("")}</div></div>
      <section class="cx-panel" id="cxPanel"></section>
      <div id="cxOut"></div>`;
    v.querySelectorAll("[data-tab]").forEach((b) => (b.onclick = () => {
      const tab = b.dataset.tab; if (tab === st.tab) return;
      if (tab === "funds") go({ tab, ids: [] });
      else go({ tab, ids: st.tab === "funds" ? [] : st.ids });
    }));
    const panel = v.querySelector("#cxPanel");
    if (st.tab === "dev") return drawDev(v, panel);
    panel.innerHTML = `<div class="cx-pick" id="cxPick"></div>
      <div class="cx-bar">
        <div class="cx-bar-r">
          <label class="switch cx-sw"><input type="checkbox" id="cxDiff" ${st.diff ? "checked" : ""}><span class="switch-ui"></span>${t("只顯示差異")}</label>
          <div class="seg cx-fs" role="group" aria-label="${t("字體大小")}">${FS.slice(0, 3).map((k) => `<button type="button" data-fs-set="${k}" aria-pressed="${R.fontSize() === k}">${t(FS_NAME[k])}</button>`).join("")}</div>
          <button class="btn" type="button" id="cxProj">${ICON.proj}${t("投影")}</button>
          <div class="cx-menu" id="cxExp"><button class="btn" type="button" aria-haspopup="true" aria-expanded="false">${ICON.down}${t("匯出")}</button>
            <div class="cx-menu-pop" hidden><button type="button" data-exp="xlsx">Excel</button><button type="button" data-exp="pdf">${t("PDF（A3 橫式）")}</button></div></div>
          ${st.tab === "ins" ? `<button class="btn" type="button" id="cxAI">${t("AI 分析")}</button>` : ""}
          <button class="btn icon-btn ghost" type="button" id="cxInfo" aria-label="${t("取位與來源")}" title="${t("取位與來源")}">${ICON.info}</button>
        </div></div>
      <div class="cx-wrap" id="cxWrap">${window.UI.loadingHTML()}</div>`;
    bindBar(v);
    drawPick(v);
    loadTable(v);
  }

  const ICON = {
    doc: `<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 1.8h5.2L12.5 5v9.2H4z M9 1.8V5h3.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>`,
    proj: `<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 3h12v8H2zM8 11v3M5 14h6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>`,
    down: `<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2v8M4.5 6.5 8 10l3.5-3.5M3 13h10" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    info: `<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><circle cx="9" cy="9" r="7" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M9 8v5M9 5.2v.1" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>`,
    find: `<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="m10.5 10.5 3.5 3.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>`,
    x: `<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 3l6 6M9 3l-6 6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>`,
    plus: `<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M7 2v10M2 7h10" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>`,
    caret: `<svg class="cx-caret" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M4.5 2.5 8 6l-3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  };

  function bindBar(v) {
    v.querySelector("#cxDiff").onchange = (e) => setDiff(e.target.checked);
    v.querySelectorAll("[data-fs-set]").forEach((b) => (b.onclick = () => { R.setFontSize(b.dataset.fsSet); }));
    v.querySelector("#cxProj").onclick = () => enterProjection();
    const menu = v.querySelector("#cxExp"), mb = menu.querySelector("button"), pop = menu.querySelector(".cx-menu-pop");
    mb.onclick = (e) => { e.stopPropagation(); pop.hidden = !pop.hidden; mb.setAttribute("aria-expanded", String(!pop.hidden)); };
    pop.querySelectorAll("[data-exp]").forEach((b) => (b.onclick = () => { pop.hidden = true; exportAs(b.dataset.exp); }));
    v.querySelector("#cxInfo").onclick = () => openInfo();
    const ai = v.querySelector("#cxAI"); if (ai) ai.onclick = () => runAI(v, ai);
  }

  // ---------- 挑商品：已選的 chip（可移除）＋加入（搜尋） ----------
  async function drawPick(v) {
    const box = v.querySelector("#cxPick"); if (!box) return;
    let cat; try { cat = await catalog(); } catch (e) { box.innerHTML = ""; return; }
    const list = st.tab === "funds" ? cat.funds.map((f) => ({ id: f.id, name: f.name, company_name: f.type_name, is_self: false })) : cat.products;
    const byId = new Map(list.map((x) => [x.id, x]));
    const canRm = st.ids.length > CC.MIN, canAdd = st.ids.length < CC.MAX;
    box.innerHTML = `<div class="cx-chips">${st.ids.map((id) => { const p = byId.get(id) || { id, name: id, company_name: "" };
      return `<span class="cx-chip ${p.is_self ? "self" : ""}"><b>${esc(t(p.company_name))}</b><span class="cx-chip-n" title="${esc(p.name)}">${esc(p.name)}</span>${canRm ? `<button type="button" data-rm="${esc(id)}" aria-label="${t("移除")} ${esc(p.name)}">${ICON.x}</button>` : ""}</span>`; }).join("")}
      ${canAdd ? `<div class="cx-add"><button class="btn cx-add-b" type="button" aria-expanded="false">${ICON.plus}${t("加入")}</button>
        <div class="cx-add-pop" hidden><input type="search" placeholder="${t(st.tab === "funds" ? "搜尋標的名稱" : "搜尋公司或商品名稱")}" aria-label="${t("搜尋")}"><div class="cx-add-list" role="listbox"></div></div></div>` : ""}</div>
      <span class="cx-count tnum">${st.ids.length}／${CC.MAX}</span>`;
    box.querySelectorAll("[data-rm]").forEach((b) => (b.onclick = () => go({ ids: st.ids.filter((x) => x !== b.dataset.rm) })));
    const add = box.querySelector(".cx-add"); if (!add) return;
    const ab = add.querySelector(".cx-add-b"), pop = add.querySelector(".cx-add-pop"), inp = pop.querySelector("input"), lst = pop.querySelector(".cx-add-list");
    const base = byId.get(st.ids[0]) || {};
    const draw = () => {
      const k = inp.value.trim().toLowerCase();
      const rows = list.filter((x) => !st.ids.includes(x.id) && (!k || `${x.company_name}${x.name}`.toLowerCase().includes(k)))
        .sort((a, b) => ((b.line === base.line) - (a.line === base.line)) || ((b.sub === base.sub) - (a.sub === base.sub))).slice(0, 40);
      lst.innerHTML = rows.length ? rows.map((x) => `<button type="button" role="option" data-add="${esc(x.id)}"><b>${esc(t(x.company_name))}</b><span>${esc(x.name)}</span></button>`).join("") : `<div class="cx-add-none">${t("沒有符合的項目")}</div>`;
      lst.querySelectorAll("[data-add]").forEach((b) => (b.onclick = () => go({ ids: st.ids.concat(b.dataset.add) })));
    };
    ab.onclick = (e) => {
      e.stopPropagation(); pop.hidden = !pop.hidden; ab.setAttribute("aria-expanded", String(!pop.hidden));
      if (pop.hidden) return;
      // 靠右邊時往左展開，不把整頁撐寬
      pop.classList.toggle("end", ab.getBoundingClientRect().left + Math.min(440, innerWidth * 0.86) > document.documentElement.clientWidth - 16);
      draw(); inp.focus();
    };
    inp.oninput = draw;
    inp.onkeydown = (e) => { if (e.key === "Escape") { e.stopPropagation(); pop.hidden = true; ab.focus(); } };
  }

  // 點外面就收起「加入」與「匯出」選單：只掛一次，不隨每次重畫累加
  document.addEventListener("click", (e) => {
    for (const [box, pp, btn] of [[".cx-add", ".cx-add-pop", ".cx-add-b"], ["#cxExp", ".cx-menu-pop", "button"]]) {
      const b = document.querySelector(box), pop = b && b.querySelector(pp);
      if (pop && !pop.hidden && !b.contains(e.target)) { pop.hidden = true; b.querySelector(btn).setAttribute("aria-expanded", "false"); }
    }
  });

  // ================= 比較表 =================
  async function loadTable(v) {
    const wrap = v.querySelector("#cxWrap");
    st.loading = true;
    try {
      const w = st.wb && R.workbenchSaved ? R.workbenchSaved(st.wb) : null, rule = w ? { id: "wb", name: "相似條件", text: w.text } : null;   // 別人的連結或清掉瀏覽器資料時沒有紀錄：照樣開表，只是沒有 AI 讀條款那一組
      const r = st.tab === "funds" ? await API.fundsTable(st.ids, { rule }) : await API.compareTable(st.ids, { rule, extra: w && w.rows && w.rows.length ? { rows: w.rows } : null });
      st.table = r.data;
      if (!v.isConnected) return;
      drawTable(v);
      if (st.tab === "ins") quotes();   // 先把原文段落資料讀進來，點格子時不用等
    } catch (e) {
      wrap.innerHTML = window.UI.errorHTML(e);
      const b = wrap.querySelector("[data-retry]"); if (b) b.onclick = () => loadTable(v);
      st.loading = false; flushReady(false);
    }
  }

  // anchor：展開／收合的那一列的 key，重畫後讓它留在畫面上原本的位置（不然表格捲動會歸零、整個跳走）
  function drawTable(v, anchor) {
    const T = st.table, wrap = v.querySelector("#cxWrap"); if (!wrap) return;
    const old = wrap.querySelector("#cxTable"), keep = old && { top: old.scrollTop, left: old.scrollLeft, win: window.scrollY };
    const sel = anchor ? `[data-open="${CSS.escape(anchor)}"]` : null;
    const was = sel && old && old.querySelector(sel), wasY = was ? was.getBoundingClientRect().top : null;
    const ps = T.products, base = T.base_id;
    const pinned = base && ps[0].id === base;
    const markMode = base ? st.mark : "all";
    const cls = (p) => `${p.is_self ? "self" : ""} ${pinned && p.id === base ? "pin" : ""}`;
    // 模擬／假設標示（R20）：整列同一種就標在列名，整張表都是就標在左上角，不在每格重複
    const weak = (k) => k === "mock" || k === "assumption";
    const rowKind = (r) => { const ks = [...new Set(ps.map((p) => r.cells[p.id]).filter((c) => !c.missing).map((c) => c.source.kind))]; return ks.length === 1 && weak(ks[0]) ? ks[0] : null; };
    const allRows = T.groups.flatMap((g) => g.rows), rk = {};
    allRows.forEach((r) => (rk[r.key] = rowKind(r)));
    const tableKind = allRows.length && allRows.every((r) => rk[r.key] && rk[r.key] === rk[allRows[0].key]) ? rk[allRows[0].key] : null;
    // 欄頭商品名稱：滑鼠移上去或鍵盤聚焦時出現兩個按鈕（F72，使用者 2026-12-12）；沒有條款網址的「開啟條款原文」不能按
    const acts = (p) => `<div class="cx-hact">${T.kind === "funds" ? "" : p.docs && p.docs.clause ? `<a class="cx-hb" href="${esc(p.docs.clause)}" target="_blank" rel="noopener noreferrer">${ICON.doc}${t("開啟條款原文")}</a>` : `<button type="button" class="cx-hb" disabled>${ICON.doc}${t("尚未收錄條款原文")}</button>`}
        <button type="button" class="cx-hb" data-similar="${esc(p.id)}">${ICON.find}${t(T.kind === "funds" ? "尋找相似標的" : "尋找相似商品")}</button></div>`;
    const head = `<tr><th class="cx-corner" scope="col">${base ? `<button type="button" class="cx-mark" id="cxMark" aria-label="${t("標示方式")}">${t(MARK[markMode])}</button>` : tableKind ? fmtTag(tableKind) : ""}</th>${ps.map((p) => `<th scope="col" class="cx-h ${cls(p)}">
        <span class="cx-co">${esc(t(p.company_name))}</span><span class="cx-name" tabindex="0">${esc(p.name)}</span>${acts(p)}</th>`).join("")}</tr>`;
    const mark = (r, p) => {
      if (!r.better || r.yearly) return "";
      const up = markMode === "base" ? r.vs_base[p.id] === "better" : r.best.includes(p.id) && r.best.length < ps.length;
      const dn = markMode === "base" ? r.vs_base[p.id] === "worse" : r.worst.includes(p.id) && r.worst.length < ps.length;
      return up ? `<i class="cx-up" aria-label="${t("較有利")}">▲</i>` : dn ? `<i class="cx-dn" aria-label="${t("較不利")}">▼</i>` : "";
    };
    // 逐年的列收合時直接寫數字：每年都一樣（含都是 0）只寫一個，不一樣寫「第 1 年 → 最後一年」
    const span = (c) => {
      const a = c.cells[0], z = c.cells[c.cells.length - 1];
      if (c.cells.every((x) => x.value === a.value)) return val(a.display);
      return `<span class="cx-span" title="${esc(`${t("第 {n} 年", { n: a.year })} → ${t("第 {n} 年", { n: z.year })}`)}">${val(a.display)} → ${val(z.display)}</span>`;
    };
    const cell = (r, p) => {
      const c = r.cells[p.id], k = c.source.kind;
      const body = c.missing ? `<span class="cx-miss">${esc(t(c.display))}</span>` : r.yearly ? span(c) : `${mark(r, p)}${val(c.display)}`;
      return `<td class="cx-c ${cls(p)} ${r.unit ? "num" : ""} k-${k}" data-cell="${esc(r.key)}|${esc(p.id)}" tabindex="0">${body}${c.missing || rk[r.key] ? "" : fmtTag(k)}</td>`;
    };
    const yearRows = (r) => Array.from({ length: T.years }, (_, k) => `<tr class="cx-yr ${r.key === "commission_schedule" ? "com" : ""}"><th scope="row" class="cx-rh"><span>${t("第 {n} 年", { n: k + 1 })}</span></th>${ps.map((p) => {
      const c = r.cells[p.id];
      if (c.missing) return `<td class="cx-c ${cls(p)}"><span class="cx-miss">—</span></td>`;
      const x = c.cells[k];
      return `<td class="cx-c num ${cls(p)} k-${x.source.kind}" data-cell="${esc(r.key)}|${esc(p.id)}|${k}" tabindex="0"><span class="cx-v">${esc(x.display)}</span></td>`; }).join("")}</tr>`).join("");
    let body = "";
    for (const g of T.groups) {
      const rows = g.rows.filter((r) => !st.diff || r.differs);
      if (!rows.length) continue;
      body += `<tr class="cx-g"><th colspan="${ps.length + 1}" scope="rowgroup"><span>${esc(t(g.label))}</span></th></tr>`;
      for (const r of rows) {
        const open = !!st.open[r.key];
        const label = `${esc(t(r.label))}${rk[r.key] && !tableKind ? fmtTag(rk[r.key]) : ""}`;
        body += `<tr class="cx-r ${r.differs ? "diff" : ""} ${r.yearly ? "yearly" : ""}"><th scope="row" class="cx-rh">${r.yearly ? `<button type="button" class="cx-x" data-open="${esc(r.key)}" aria-expanded="${open}">${ICON.caret}<span>${label}</span></button>` : `<span>${label}</span>`}</th>${ps.map((p) => cell(r, p)).join("")}</tr>`;
        if (r.yearly && open && ps.some((p) => !r.cells[p.id].missing)) body += yearRows(r);   // 全部缺資料就不展開一排「—」
      }
    }
    if (!body) body = `<tr><td colspan="${ps.length + 1}"><div class="empty">${t("這幾張的欄位都一樣")}</div></td></tr>`;
    wrap.innerHTML = `<div class="cx" id="cxTable" style="--n:${ps.length}"><table class="cx-t ${ps.length >= 9 ? "dense" : ""}"><thead>${head}</thead><tbody>${body}</tbody></table></div>`;
    const box = wrap.querySelector("#cxTable");
    if (keep) { box.scrollTop = keep.top; box.scrollLeft = keep.left; window.scrollTo(window.scrollX, keep.win); }
    const now = wasY != null && box.querySelector(sel);
    if (now) {
      const d = now.getBoundingClientRect().top - wasY; box.scrollTop += d;
      const rest = now.getBoundingClientRect().top - wasY; if (Math.abs(rest) > 1) window.scrollBy(0, rest);   // 表格捲到底了就讓頁面補
      now.focus({ preventScroll: true });
    }
    const mb = wrap.querySelector("#cxMark"); if (mb) mb.onclick = () => { st.mark = st.mark === "base" ? "all" : "base"; drawTable(v); };
    wrap.querySelectorAll("[data-similar]").forEach((b) => (b.onclick = () => R.openWorkbench({ kind: T.kind, base: b.dataset.similar })));
    wrap.querySelectorAll("[data-open]").forEach((b) => (b.onclick = () => { st.open[b.dataset.open] = !st.open[b.dataset.open]; drawTable(v, b.dataset.open); }));
    wrap.querySelectorAll("[data-cell]").forEach((td) => {
      const open = () => { const [key, pid, yr] = td.dataset.cell.split("|"); openCell(key, pid, yr == null ? null : +yr); };
      td.onclick = open; td.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } };
    });
    drawPrintBits();
    st.loading = false; flushReady();
  }

  // 給小助手：等比較表畫好（換商品、做完工作台後要等下一次畫好）
  const waiters = [];
  const flushReady = (ok = true) => waiters.splice(0).forEach((f) => f(ok));   // ok=false：動作沒做成（例如找不到商品）
  const waitDraw = () => new Promise((res) => { waiters.push(res); setTimeout(() => res(false), 12000); });
  const isReady = () => R.current() === "compare" && !st.loading && !!st.table && !!document.getElementById("cxTable");

  // 跳到某一列（小助手「只看解約費用」）：逐年的列順便展開，捲到表頭下面並閃一下
  function focusRow(key) {
    const T = st.table; if (!T) return null;
    const row = T.groups.flatMap((g) => g.rows).find((r) => r.key === key); if (!row) return null;
    if (st.diff && !row.differs) setDiff(false);
    if (row.yearly && !st.open[key] && T.products.some((p) => !row.cells[p.id].missing)) { st.open[key] = true; drawTable(document.getElementById("view")); }
    const box = document.getElementById("cxTable"), tr = box && box.querySelector(`[data-open="${key}"], [data-cell^="${key}|"]`);
    const r = tr && tr.closest("tr"); if (!r) return null;
    const head = box.querySelector("thead");
    box.scrollTop = Math.max(0, r.offsetTop - (head ? head.offsetHeight : 0) - 8);
    box.scrollIntoView({ block: "nearest" });
    r.classList.remove("cx-flash"); void r.offsetWidth; r.classList.add("cx-flash");
    return row.label;
  }

  function setDiff(on) {
    st.diff = !!on;
    const cb = document.getElementById("cxDiff"); if (cb) cb.checked = st.diff;
    replaceUrl();
    const v = document.getElementById("view"); if (st.table && v) drawTable(v);
  }

  // ================= 點格子：側邊面板（F61） =================
  let openSeq = 0, quotesP = null;
  const quotes = () => (quotesP = quotesP || API.compareQuotes().then((r) => r.data, () => { quotesP = null; return {}; }));   // 整份只讀一次；讀失敗下次再試
  async function openCell(key, pid, yr) {
    const T = st.table, row = T.groups.flatMap((g) => g.rows).find((r) => r.key === key), p = T.products.find((x) => x.id === pid);
    if (!row || !p) return;
    let c = row.cells[pid];
    if (yr != null && c.cells) c = c.cells[yr];
    let s = c.source; const k = s.kind, seq = (openSeq += 1);
    // 沒有自帶段落的條款欄位（解約、後收費用以外）讀原文段落資料（F71）；段落在條款還是說明書、第幾頁，以它為準
    if (st.tab === "ins" && k === "clause" && !c.missing && !s.excerpt) {
      const all = await quotes(), q = all[pid] && all[pid][key] && Object.assign({ doc: "clause" }, all[pid][key]), u = q && p.docs && p.docs[q.doc];
      if (seq !== openSeq) return;   // 等資料時又點了別格：只開最後點的
      if (u) s = Object.assign({}, s, q, { url: `${u.replace(/#.*$/, "")}#page=${q.page}`, label: q.doc === "prospectus" ? s.label.replace(/商品條款$/, "商品說明書") : s.label });
    }
    const title = `${esc(t(row.label))}${yr != null ? `　${t("第 {n} 年", { n: yr + 1 })}` : ""}`;
    const dl = [
      [t("商品"), `${esc(t(p.company_name))}｜${esc(p.name)}`],
      [t("原始數值"), c.missing ? esc(t(c.display)) : Array.isArray(c.value) ? c.value.join("、") : c.value == null ? val(c.display) : val(c.value)],
      ...(c.unit ? [[t("單位"), esc(t({ "%": "%", "年": "年", TWD: "新台幣（元）" }[c.unit] || c.unit))]] : []),
      ...(c.rounding ? [[t("取位"), esc(t(c.rounding.scope ? `${c.rounding.scope}：` : "")) + esc(t(c.rounding.method === "整數" ? "取整數" : `${c.rounding.method}到小數第 ${c.rounding.digits} 位`))]] : []),
      [t("來源類別"), `<span class="cx-kind k-${k}">${esc(t(s.kind_label))}</span>`],
      [t("來源"), esc(s.label.split(/(?=（有分級)/).map((x) => t(x)).join(""))],
      ...(s.page != null ? [[t("頁碼"), esc(String(s.page))]] : []),
      ...(s.as_of ? [[t("資料日期"), `<span class="tnum">${esc(s.as_of)}</span>`]] : []),
    ];
    const chart = (key === "break_even" || key === "surrender_schedule" || key === "commission_schedule") && yr == null ? beChart(T, pid) : "";
    const formula = key === "break_even" ? T.formulas.break_even : "";   // 解約費率、佣金率「怎麼來的」不放這裡（使用者 2026-12-12 要拿掉），在 ⓘ 說明裡
    const docName = s.doc === "prospectus" ? "說明書" : "條款";
    // 側邊面板不放「打開 PDF」按鈕（使用者 2026-12-12 要拿掉）；有原文段落時，點段落在網站裡的檢視器開到那一頁並畫螢光底（F69）
    const excerpt = s.excerpt ? `<div class="cx-kb"><h3>${t(s.doc === "prospectus" ? "說明書原文" : "條款原文")}</h3><blockquote class="cx-ex-go" role="button" tabindex="0" id="cxExGo"><div class="cx-kb-p">${esc(t(docName))}${s.page ? `　p.${esc(String(s.page))}` : ""}${ICON.doc}</div><p class="cx-ex" data-i18n-skip>${esc(s.excerpt)}</p></blockquote></div>` : "";
    const pdfArgs = { pid, doc: s.doc || "clause", page: s.page, url: s.url, name: `${t(docName)}｜${p.name}` };
    R.openSheet({ title, cls: "cx-sheet", body: `
      <div class="cx-big ${k === "mock" || k === "assumption" ? "k-soft" : ""}">${c.missing ? `<span class="cx-miss">${esc(t(c.display))}</span>` : `<span data-i18n-skip>${esc(tv(Array.isArray(c.value) ? c.display.split("／")[0] + " …" : c.display))}</span>`}${fmtTag(k)}</div>
      <dl class="cx-dl">${dl.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join("")}</dl>
      ${formula ? `<div class="cx-formula"><h3>${t(key === "break_even" ? "公式" : "怎麼來的")}</h3><p>${esc(t(formula))}</p></div>` : ""}
      ${chart}
      ${excerpt || `<div class="cx-kb" id="cxKb"></div>`}` ,
      mount: (el) => {
        if (!excerpt) kbSnippet(el.querySelector("#cxKb"), p, row);
        const ex = el.querySelector("#cxExGo");
        if (ex) { const go = () => openPdf(Object.assign({}, pdfArgs, { hl: s.hl, find: k === "ai" ? s.excerpt : null })); ex.addEventListener("click", go); ex.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } }); }
      } });
  }

  // ================= 網站裡的 PDF 檢視器（F69） =================
  // 經 /api/pdf 轉送（pdf.js 不能跨網域讀保險公司的檔），整份一頁接一頁往下捲，開到指定的那一頁；hl 是原文段落的螢光底（0–1 比例座標）。
  // 載入失敗（網站擋、檔太大）時只留「開原檔」。
  async function openPdf({ pid, doc, page, url, name, hl, find }) {
    const raw = url ? url.replace(/#.*$/, "") : "";
    const body = R.openTop({ title: `<span data-i18n-skip>${esc(name)}</span>`, cls: "cx-pdf",
      body: `<div class="cx-pdf-bar"><span class="cx-pdf-pg tnum" id="cxPdfPg"></span>${raw ? `<a class="btn ghost" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${t("開原檔")} ↗</a>` : ""}</div><div class="cx-pdf-view" id="cxPdfView"><div class="cx-pdf-msg">${t("載入中…")}</div></div>` });
    const view = body.querySelector("#cxPdfView"), pg = body.querySelector("#cxPdfPg");
    const alive = () => document.body.contains(view);
    let pdf;
    try {
      await R.loadScript(R.LIB.pdf);
      const lib = window.pdfjsLib; lib.GlobalWorkerOptions.workerSrc = R.LIB.pdfw;
      pdf = await lib.getDocument({ url: `/api/pdf?id=${encodeURIComponent(pid)}&doc=${encodeURIComponent(doc)}` }).promise;
    } catch (e) {
      if (alive()) view.innerHTML = `<div class="cx-pdf-msg">${t("這份 PDF 沒辦法在這裡打開")}</div>`;
      return;
    }
    if (!alive()) return;
    const n = pdf.numPages, target = Math.min(Math.max(1, page || 1), n), W = Math.min(view.clientWidth - 32, 900), marks = {};
    (hl || []).forEach((h) => { marks[h.page] = h.rects; });
    // 沒有事先算好的位置（工作台的引用原文，F72）：在那一頁的文字裡找，畫螢光底
    if (find && !(hl && hl.length)) { try { const r = await findRects(await pdf.getPage(target), find); if (r.length) marks[target] = r; } catch (e) { /* 找不到就只開到那一頁 */ } if (!alive()) return; }
    view.innerHTML = "";
    const slots = [];
    for (let i = 1; i <= n; i++) {
      const pp = await pdf.getPage(i); if (!alive()) return;
      const vp = pp.getViewport({ scale: 1 }), scale = W / vp.width;
      const d = document.createElement("div"); d.className = "cx-pdf-page"; d.dataset.n = i;
      d.style.width = W + "px"; d.style.height = Math.round(vp.height * scale) + "px";
      d.innerHTML = (marks[i] || []).map(([x0, y0, x1, y1]) => `<i class="cx-pdf-hl" style="left:${x0 * 100}%;top:${y0 * 100}%;width:${(x1 - x0) * 100}%;height:${(y1 - y0) * 100}%"></i>`).join("");
      view.appendChild(d); slots.push({ d, pp, scale, done: false });
    }
    const draw = (sl) => {
      if (sl.done) return; sl.done = true;
      const dpr = Math.min(window.devicePixelRatio || 1, 2), vp = sl.pp.getViewport({ scale: sl.scale * dpr });
      const c = document.createElement("canvas"); c.width = vp.width; c.height = vp.height;
      sl.d.prepend(c); sl.pp.render({ canvasContext: c.getContext("2d"), viewport: vp });
    };
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) draw(slots[+e.target.dataset.n - 1]); }), { root: view, rootMargin: "800px 0px" });
    slots.forEach((sl) => io.observe(sl.d));
    const show = () => { const y = view.scrollTop + view.clientHeight / 3; let cur = 1; slots.forEach((sl, i) => { if (sl.d.offsetTop <= y) cur = i + 1; }); pg.textContent = t("第 {n} 頁／共 {m} 頁", { n: cur, m: n }); };
    view.addEventListener("scroll", show, { passive: true });
    // 捲到螢光底那一塊（在畫面上方約四分之一）；沒有螢光底就捲到那一頁的頂端
    const sl = slots[target - 1], first = (marks[target] || [])[0];
    draw(sl);
    view.scrollTop = sl.d.offsetTop + (first ? first[1] * sl.d.offsetHeight - view.clientHeight / 4 : -12);
    show();
  }

  R.openClausePdf = openPdf;
  // 在一頁 PDF 的文字裡找一段話（不管空白、全半形），回傳每一小段文字的位置（0–1 比例）；跨頁時找得到的開頭也算
  const sq = (s) => String(s || "").normalize("NFKC").replace(/\s+/g, "");
  async function findRects(pp, text) {
    const vp = pp.getViewport({ scale: 1 }), items = (await pp.getTextContent()).items.filter((x) => x.str && x.str.trim()), want = sq(text.split(/…|\.{3,}/)[0]);
    let all = ""; const at = items.map((x) => { const a = all.length; all += sq(x.str); return [a, all.length]; });
    let i = -1, len = want.length;
    for (; len >= 8; len = Math.floor(len * 0.7)) { i = all.indexOf(want.slice(0, len)); if (i >= 0) break; }
    if (i < 0) return [];
    return items.flatMap((x, k) => { const [a, b] = at[k]; if (b <= i || a >= i + len) return [];
      const n = Math.max(1, b - a), f0 = Math.max(0, i - a) / n, f1 = Math.min(b, i + len), [, , , , tx, ty] = x.transform, h = x.height || Math.abs(x.transform[3]) || 10;
      const [x0, y0] = vp.convertToViewportPoint(tx + x.width * f0, ty + h * 0.9), [x1, y1] = vp.convertToViewportPoint(tx + x.width * ((f1 - a) / n), ty - h * 0.2);
      return [[x0 / vp.width, y0 / vp.height, x1 / vp.width, y1 / vp.height]]; });
  }

  // break-even 圖：逐年累積解約費率 vs 累積佣金率（兩條線交叉的那一年）
  function beChart(T, pid) {
    const rows = T.groups.flatMap((g) => g.rows), su = rows.find((r) => r.key === "surrender_schedule").cells[pid], co = rows.find((r) => r.key === "commission_schedule").cells[pid];
    if (!su || su.missing || !co || co.missing) return "";
    const cum = (a) => a.reduce((o, x) => (o.push((o.length ? o[o.length - 1] : 0) + x), o), []);
    const A = cum(su.value), B = cum(co.value), n = A.length, top = Math.max(...A, ...B) * 1.1 || 1;
    const W = 520, H = 220, L = 40, Rm = 12, Tm = 14, Bm = 28, X = (i) => L + (i * (W - L - Rm)) / (n - 1), Y = (y) => Tm + (1 - y / top) * (H - Tm - Bm);
    const line = (arr) => arr.map((y, i) => `${i ? "L" : "M"}${X(i).toFixed(1)},${Y(y).toFixed(1)}`).join("");
    const be = CC.breakEven(su.value, co.value);
    const ticks = [0, top / 2, top].map((y) => `<g><line x1="${L}" x2="${W - Rm}" y1="${Y(y)}" y2="${Y(y)}" class="g"/><text x="${L - 6}" y="${Y(y) + 4}" text-anchor="end">${Math.round(y)}%</text></g>`).join("");
    const xs = A.map((_, i) => `<text x="${X(i)}" y="${H - 8}" text-anchor="middle">${i + 1}</text>`).join("");
    return `<figure class="cx-chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${t("累積解約費率與累積佣金率")}">${ticks}${xs}
      ${be ? `<line x1="${X(be - 1)}" x2="${X(be - 1)}" y1="${Tm}" y2="${H - Bm}" class="be"/>` : ""}
      <path d="${line(A)}" class="a"/><path d="${line(B)}" class="b"/></svg>
      <figcaption><span class="k a">${t("累積解約費率")}</span><span class="k b">${t("累積佣金率")}</span>${be ? `<span class="k be">${t("第 {n} 年", { n: be })}</span>` : ""}</figcaption></figure>`;
  }

  // 本機版有知識庫時，附上條款原文的相關段落（F41）；正式網站回 local_only，什麼都不顯示
  const KB_Q = { surrender_schedule: "解約費用", surrender_years: "解約費用", surrender_free_from: "解約費用", front_fee: "保費費用", back_fee: "管理費", back_fee_fixed: "管理費", death_type: "身故保險金", min_guarantee: "最低身故", coverage: "給付", distribution: "撥回", bonus: "加值給付", withdrawal: "部分提領" };
  async function kbSnippet(el, p, row) {
    if (!el || st.tab !== "ins" || !KB_Q[row.key]) return;
    try {
      const r = await fetch(`api/kb/search?q=${encodeURIComponent(p.full_name + " " + KB_Q[row.key])}&k=2&company=${encodeURIComponent(p.company || "")}`, { headers: { "x-access-code": (R.AI && R.AI.code && R.AI.code()) || "" } });
      if (!r.ok) return;
      const j = await r.json();
      const hits = (j.results || []).slice(0, 2);
      if (!el.isConnected || !hits.length) return;
      el.innerHTML = `<h3>${t("條款原文")}</h3>${hits.map((h) => `<blockquote><div class="cx-kb-p">${esc(h.path || "")}${h.page != null ? `　p.${esc(String(h.page))}` : ""}</div><p>${esc(String(h.text || "").slice(0, 360))}</p></blockquote>`).join("")}`;
    } catch (e) { /* 沒有知識庫：只顯示連結 */ }
  }

  // ================= 取位與來源（不常駐在畫面上） =================
  function openInfo() {
    const T = st.table; if (!T) return;
    const sec = (h, inner) => `<section class="cx-info"><h3>${t(h)}</h3>${inner}</section>`;
    R.openSheet({ title: t("取位與來源"), body:
      sec("資料日期", `<p class="tnum">${esc(T.as_of || "—")}</p>`)
      + (T.similarity_rule ? sec("相似條件", `<p>${esc(T.similarity_rule.text)}</p>`) : "")
      + sec("取位規則", `<dl class="cx-dl">${T.rounding_rules.map((r) => `<dt>${esc(t(r.scope))}</dt><dd>${esc(t(r.text))}</dd>`).join("")}</dl>`)
      + sec("來源類別", `<div class="cx-kinds">${T.source_kinds.map((k) => `<span class="cx-kind k-${k.kind}">${esc(t(k.label))}</span>`).join("")}</div>`)
      + (Object.keys(T.formulas).length ? sec("計算方式", `<dl class="cx-dl">${[["break_even", "break-even"], ["surrender", "解約費率"], ["surrender_mock", "解約費率（模擬）"], ["commission", "佣金率"]].filter(([k]) => T.formulas[k]).map(([k, l]) => `<dt>${t(l)}</dt><dd>${esc(t(T.formulas[k]))}</dd>`).join("")}</dl>`) : "") });
  }

  // ================= 投影模式（F63） =================
  function enterProjection() {
    document.documentElement.classList.add("projecting");
    if (!document.getElementById("cxProjX")) document.body.insertAdjacentHTML("beforeend", `<button class="btn cx-proj-x" id="cxProjX" type="button">${ICON.x}${t("結束投影")}</button>`);
    document.getElementById("cxProjX").onclick = () => exitProjection();
    try { if (document.documentElement.requestFullscreen && !document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {}); } catch (e) { /* 不支援全螢幕 */ }
  }
  function exitProjection(silent) {
    document.documentElement.classList.remove("projecting");
    const x = document.getElementById("cxProjX"); if (x) x.remove();
    if (!silent) try { if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {}); } catch (e) {}
  }
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && document.documentElement.classList.contains("projecting") && !document.querySelector("#layer .sheet, #layer .modal")) exitProjection(); });
  document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement && document.documentElement.classList.contains("projecting")) exitProjection(true); });
  window.addEventListener("hashchange", () => { if (R.current() !== "compare") { exitProjection(); const v = document.getElementById("view"); if (v) v.classList.remove("view-cx"); } });

  // ================= 匯出（F64） =================
  const stamp = () => { const d = new Date(), p = (x) => String(x).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };
  async function exportAs(fmt) {
    const T = st.table; if (!T) return;
    if (fmt === "pdf") return printPDF();
    const title = T.kind === "funds" ? t("投資標的比較") : t("保險商品比較");
    const sheets = (await API.compareExport(T, { title, exported_at: stamp() })).data;
    R.exportXLSX(`${title}_${(T.as_of || "").slice(0, 10)}.xlsx`, sheets);
  }
  // 列印用的表頭與頁尾：只在列印時出現（畫面上不放說明文字）
  function drawPrintBits() {
    const T = st.table, wrap = document.getElementById("cxWrap"); if (!T || !wrap) return;
    const title = T.kind === "funds" ? t("投資標的比較") : t("保險商品比較");
    wrap.insertAdjacentHTML("afterbegin", `<header class="cx-print-h"><h2>${esc(title)}</h2><span>${t("資料日期")} ${esc(T.as_of || "")}${T.similarity_rule ? `｜${t("相似條件")}：${esc(T.similarity_rule.text)}` : ""}</span></header>`);
    wrap.insertAdjacentHTML("beforeend", `<footer class="cx-print-f">
      <p>${t("取位")}：${T.rounding_rules.map((r) => `${esc(t(r.scope))} ${esc(t(r.text))}`).join("；")}</p>
      <p>${t("來源類別")}：${T.source_kinds.map((k) => esc(t(k.label))).join("、")}${T.source_kinds.some((k) => k.kind === "mock" || k.kind === "assumption") ? `　${t("標「模擬」「假設」的數字不是真實資料")}` : ""}</p>
      ${T.formulas.break_even ? `<p>break-even：${esc(t(T.formulas.break_even))}</p>` : ""}</footer>`);
  }
  function printPDF() {
    document.documentElement.classList.add("print-cx");
    const done = () => { document.documentElement.classList.remove("print-cx"); window.removeEventListener("afterprint", done); };
    window.addEventListener("afterprint", done);
    R.audit("匯出檔案", "比較表 PDF");
    setTimeout(() => { window.print(); setTimeout(done, 1000); }, 50);
  }

  // ================= AI 分析（數字由程式產生，AI 只寫結論） =================
  async function runAI(v, btn) {
    const T = st.table; if (!T) return;
    const out = v.querySelector("#cxOut");
    btn.disabled = true;
    out.innerHTML = `<section class="card cx-ai"><span class="thinking">${t("AI 分析中…")}</span></section>`;
    const rows = T.groups.flatMap((g) => g.rows.filter((r) => !r.yearly).map((r) => `${r.label}：` + T.products.map((p) => { const c = r.cells[p.id]; return `[${p.id}] ${c.display}${c.source.kind === "mock" || c.source.kind === "assumption" ? `（${c.source.kind_label}）` : ""}`; }).join("｜")));
    const prompt = `${R.SYS}\n\n下面是程式產生的比較表（${T.products.length} 張同類商品；標「模擬」「假設」的不是真實資料，不能當事實引用）。請寫給法巴商品開發團隊看（Markdown，300 字內）：\n## 一句話結論\n## 法巴的優勢與劣勢\n## 建議（3 點，具體到欄位）\n每個事實後附商品編號，例如 [${T.products[0].id}]。不要自己算或改數字，條款未載明的不要推測。\n\n商品：\n${T.products.map((p) => `[${p.id}] ${p.company_name}｜${p.full_name}${p.is_self ? "（法巴）" : ""}`).join("\n")}\n\n比較表：\n${rows.join("\n")}`;
    try {
      const res = await R.AI.run({ feature: "D2 比較分析", prompt, cache: false,
        demo: t("示範模式：目前沒有連上 AI。登入團隊密碼後，這裡會產生 AI 比較分析。"),
        onText: ({ text }) => (out.innerHTML = `<section class="card cx-ai"><div class="md">${R.md(text)}</div></section>`) });
      out.innerHTML = `<section class="card cx-ai"><div class="md">${R.md(res.text)}</div>${R.aiMeta(res)}</section>`;
    } catch (e) { out.innerHTML = `<div class="callout crit">${esc(e.message || String(e))}</div>`; }
    btn.disabled = false;
  }

  // ================= 商品開發分頁（原本並排比較下方的規格定位、機制矩陣） =================
  function drawDev(v, panel) {
    panel.classList.add("cx-dev");
    panel.innerHTML = `<section class="card" id="cmpPos"><div class="card-h"><h2>${t("規格定位：草案 vs 市場")}</h2></div><div id="posBody"></div></section>
      <section class="card" id="cmpMx"><div class="card-h"><h2>${t("機制矩陣")}</h2></div><div id="mxBody"></div></section>`;
    if (R.compareDevTools) R.compareDevTools(v, st.ids, (ids) => go({ tab: "ins", ids }));
  }

  // ================= 給小助手（js/assistant.js）用的操作介面 =================
  R.compareCtl = {
    state: () => ({ tab: st.tab, ids: st.ids.slice(), wb: st.wb, diff: st.diff, on: R.current() === "compare" }),
    open: (ids, o = {}) => nav(hashOf({ tab: o.tab || "ins", ids: ids.slice(0, CC.MAX), wb: o.wb || null, diff: false })),
    openFunds: (ids) => nav(hashOf({ tab: "funds", ids: ids && ids.length >= 2 ? ids : [], wb: null, diff: false })),
    add: (ids) => { const next = st.ids.concat(ids.filter((x) => !st.ids.includes(x))).slice(0, CC.MAX); go({ ids: next }); return next.length - st.ids.length; },
    remove: (ids) => { const next = st.ids.filter((x) => !ids.includes(x)); if (next.length < CC.MIN) return 0; go({ ids: next }); return st.ids.length - next.length; },
    onlyDiff: (on) => { if (R.current() === "compare") setDiff(on); else { st.diff = !!on; } },
    projection: (on) => (on ? enterProjection() : exitProjection()),
    exportAs: (fmt) => exportAs(fmt),
    table: () => st.table,
    focus: (key) => focusRow(key),
    ready: () => (isReady() ? Promise.resolve(true) : waitDraw()),
    next: () => waitDraw(),
  };
})();
