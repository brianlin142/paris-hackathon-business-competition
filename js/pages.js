/*
 * js/pages.js － 改用 API 的頁面
 *   #event?id=     事件詳細：完整事件卡＋相關商品＋交辦紀錄
 *   #products      商品清單：依公司、險種、已追蹤公司篩選，勾選 2–10 張並排比較
 *   #product?id=   商品詳細：規格表、版本紀錄與差異、相關事件
 *   #compare 比較表在 js/compare.js；「商品開發」分頁的規格定位在 js/position.js
 * 資料只透過 window.API 取得。
 */
(function () {
  const R = window.R, U = window.UI, API = window.API, esc = U.esc;
  const t = (s, vars) => window.I18N.t(s, vars);
  const STATUS = { on_sale: "銷售中", discontinued: "停售", suspended: "暫停銷售" };
  const CHANNEL = { bank: "銀行", agent: "業務員／經代", digital: "網路投保" };
  const isSelf = (p) => p.company_id === "cardif";
  const selfTag = (p) => (isSelf(p) ? `<span class="chip on">${t("自家")}</span>` : ""); // 並排比較頁、事件頁仍在用
  const prodLink = (p) => `<a href="#product?id=${encodeURIComponent(p.id)}">${esc(p.company_name ? p.company_name + "｜" : "")}${esc(p.name)}</a>`;
  const backBtn = () => `<button class="btn ghost back" type="button" data-back>${t("← 返回")}</button>`;
  // 有上一頁就回上一頁，直接開網址進來的就回首頁
  document.addEventListener("click", (e) => { if (e.target.closest("[data-back]")) { e.preventDefault(); if (history.length > 1) history.back(); else location.hash = "home"; } });

  // 比較清單（商品清單勾選、商品詳細「加入比較」共用；最多 10 張，F59）
  const MAXPICK = (window.CompareCore || {}).MAX || 10;
  const picked = [];
  const pick = (id) => { if (picked.includes(id)) return false; if (picked.length >= MAXPICK) picked.shift(); picked.push(id); return true; };
  // 一鍵清空：比較表與商品資料庫共用同一份清單，清空時回傳原本的內容給「復原」用
  R.comparePicks = { clear: () => picked.splice(0), restore: (ids) => { picked.splice(0, picked.length, ...ids); } };
  const compareHref = (ids) => `#compare?ids=${ids.map(encodeURIComponent).join(",")}`;

  // ================= 事件詳細 =================
  R.ROUTES.event = (v) => {
    const id = R.param("id");
    v.innerHTML = `<div class="ph"><div><div class="eyebrow">${t("事件詳細")}</div><h1 id="evH">${t("事件")}</h1></div><div class="acts">${backBtn()}</div></div>
      <div class="grid g-main"><section class="card" id="evMain"></section>
        <div class="stack" style="gap:20px"><section class="card"><div class="card-h"><h2>${t("相關商品")}</h2></div><div id="evProd"></div></section>
          <section class="card"><div class="card-h"><h2>${t("交辦紀錄")}</h2></div><div id="evHo"></div></section></div></div>`;
    loadEvent(v, id);
  };
  async function loadEvent(v, id) {
    const main = v.querySelector("#evMain"), prod = v.querySelector("#evProd"), ho = v.querySelector("#evHo");
    [main, prod, ho].forEach((el) => (el.innerHTML = U.loadingHTML()));
    try {
      if (!id) throw { code: "bad_request", message: t("網址缺少事件 id") };
      const e = (await API.getEvent(id)).data;
      if (!v.isConnected) return;
      v.querySelector("#evH").textContent = t(window.EVENT_TYPE_LABEL[e.type] || "事件");
      main.innerHTML = U.renderEventCard(e);
      prod.innerHTML = (e.products || []).length ? `<ul class="plain-list">${e.products.map((p) => `<li>${prodLink(p)} ${selfTag(p)}<div class="small ink2">${esc(U.lineName(p.line))}・${esc(p.currency)}</div></li>`).join("")}</ul>` : `<div class="empty">${t("沒有相關商品")}</div>`;
      ho.innerHTML = U.renderHandoffList((e.handoffs || []).map((h) => ({ ...h, event_title: e.title })));
    } catch (err) {
      main.innerHTML = U.errorHTML(err);
      main.querySelector("[data-retry]").onclick = () => loadEvent(v, id);
      prod.innerHTML = ho.innerHTML = "";
    }
  }

  // 在事件頁按「轉交」或改狀態後，重新載入交辦紀錄
  window.addEventListener("handoffchange", () => {
    if (R.session && R.current() === "event") loadEvent(document.getElementById("view"), R.param("id"));
  });

  // ================= 商品清單 =================
  // 篩選：關鍵字（js/search.js：名稱、公司、險種、幣別、編號）、公司、險種、幣別（「全部／已追蹤」2026-12-20 拿掉）；每頁 30 筆；勾選 2–10 張可並排比較
  const pf = { q: "", company: "", line: "", cur: "", sort: "", page: 1 };   // cur：幣別篩選（F144）；「已追蹤公司」篩選 2026-12-20 使用者要求拿掉
  // 結果的排序（F115；F118 改成點欄名排序，使用者 2026-12-15）：pf.sort 是「欄:asc|desc」，空字串＝預設順序。
  // 點一欄先排一個方向（備查日新到舊，其他 A 到 Z），再點同一欄反過來；沒有值的一律排最後；同值依備查日新到舊，再維持預設順序（Array.sort 是穩定排序）
  // 2026-12-18：「上市日」改叫「備查日」（F142，鍵名 launch 不改）；「狀態」欄拿掉（F143，status 的排序留著不用）
  // 2026-12-20：「通路」欄拿掉（F172：只有「銀行」或空白，空白是沒有銀行架上資料、不是不賣；上架銀行在商品頁規格表），ch 的排序留著不用
  const SORT_VAL = { co: (p) => p.company_name, name: (p) => p.name, line: (p) => U.lineName(p.line), cur: (p) => p.currency,
    ch: (p) => (p.channels || []).map((c) => t(CHANNEL[c] || c)).join("、"), launch: (p) => p.launch_date, status: (p) => t(STATUS[p.status] || p.status) };
  const SORT_FIRST = { launch: "desc" };
  const cmpBy = (k, dir) => (a, b) => { const x = String(SORT_VAL[k](a) || ""), y = String(SORT_VAL[k](b) || ""); return (!x) - (!y) || dir * x.localeCompare(y, k === "cur" ? "en" : "zh-Hant", { numeric: true }); };
  const sortRows = (rows, s) => { const [k, d] = String(s || "").split(":"); if (!SORT_VAL[k]) return rows; const f = cmpBy(k, d === "desc" ? -1 : 1), g = cmpBy("launch", -1); return rows.slice().sort((a, b) => f(a, b) || (k === "launch" ? 0 : g(a, b))); };
  const nextSort = (cur, k) => { const [ck, cd] = String(cur || "").split(":"); const first = SORT_FIRST[k] || "asc"; return `${k}:${ck === k ? (cd === "asc" ? "desc" : "asc") : first}`; };
  // 其他頁面帶篩選條件進商品資料庫（例如競爭公司的「看全部」、利率頁的公司列）
  R.productFilter = (o) => Object.assign(pf, { q: "", company: "", line: "", cur: "", page: 1 }, o);
  // 幣別（F144）：多幣別商品的 currency 是「USD／EUR／AUD」，含選的幣別就算
  const curList = (p) => String(p.currency || "").split(/[／/、,，\s]+/).map((x) => x.trim()).filter((x) => /^[A-Z]{3}$/.test(x));
  const CUR_FIRST = ["TWD", "USD"];
  const curOrder = (a, b) => (CUR_FIRST.indexOf(a) + 1 || 99) - (CUR_FIRST.indexOf(b) + 1 || 99) || a.localeCompare(b, "en");
  // 「新上市」標記（F143）：跟比較表欄頭同一個（CompareCore.freshness：備查日 90 天內）
  const freshTag = (p) => { const f = window.CompareCore && window.CompareCore.freshness(p); return f ? `<span class="cx-new" tabindex="0" data-info="${esc(t("備查日 {d}（{n} 天前）", { d: f.date, n: f.days }))}">${t("新上市")}</span>` : ""; };
  // 比較表「加入」的放大鏡回到這裡：其他篩選照上次的，打了字才換關鍵字
  R.productSearch = (q) => { if (q) Object.assign(pf, { q, page: 1 }); };
  R.ROUTES.products = (v) => {
    v.innerHTML = `<div class="ph"><div class="ph-row"><h1>${t("商品資料庫")}</h1><div class="p-acts"><button class="btn lg" type="button" id="pAct" disabled>${t("匯出 Excel")}</button><a class="btn primary lg" id="pGo" href="#compare" role="button">${t("建立比較表")}</a><button class="btn lg btn-clear" type="button" id="pClear" hidden>${U.clearIcon}${t("一鍵清空")}</button></div></div></div>
      <div class="filters pfilters">
        <div class="field f-q"><label for="pfQ">${t("關鍵字")}</label><input id="pfQ" type="search" value="${esc(pf.q)}" placeholder="${t("輸入公司、商品名稱或代碼，例如：國泰 美元")}"></div>
        <div class="field"><label for="pfCo">${t("公司")}</label><select id="pfCo"><option value="">${t("全部公司")}</option></select></div>
        <div class="field"><label for="pfLine">${t("險種")}</label><select id="pfLine"><option value="">${t("全部險種")}</option>${pf.line ? `<option value="${esc(pf.line)}" selected>${esc(U.lineName(pf.line))}</option>` : ""}</select></div>
        <div class="field"><label for="pfCur">${t("幣別")}</label><select id="pfCur"><option value="">${t("全部幣別")}</option></select></div>
      </div>
      <section class="card list-card"><div id="pList"></div><div id="pPager"></div></section>`;
    // 公司選單：從全部商品取出公司
    API.listProducts({}).then((r) => {
      const cos = [...new Map(r.data.map((p) => [p.company_id, p.company_name])).entries()].sort((a, b) => (a[0] === "cardif" ? -1 : b[0] === "cardif" ? 1 : 0));
      v.querySelector("#pfCo").insertAdjacentHTML("beforeend", cos.map(([id, n]) => `<option value="${esc(id)}" ${pf.company === id ? "selected" : ""}>${esc(n)}</option>`).join(""));
      // 險種選單（2026-12-20）：照實際商品數列出、括號標張數，沒有商品的險種（例如健康險）不列；順序照 API.LINES
      const nLine = r.data.reduce((m, p) => ((m[p.line] = (m[p.line] || 0) + 1), m), {});
      v.querySelector("#pfLine").innerHTML = `<option value="">${t("全部險種")}</option>` + Object.keys(API.LINES).filter((k) => nLine[k] || pf.line === k)
        .map((k) => `<option value="${k}" ${pf.line === k ? "selected" : ""}>${esc(U.lineName(k))}${window.I18N && window.I18N.lang === "en" ? ` (${nLine[k] || 0})` : `（${nLine[k] || 0}）`}</option>`).join("");
      const curs = [...new Set(r.data.flatMap(curList))].sort(curOrder);
      v.querySelector("#pfCur").insertAdjacentHTML("beforeend", curs.map((c) => `<option value="${c}" ${pf.cur === c ? "selected" : ""}>${c}</option>`).join(""));
    }).catch(() => {});
    ["#pfCo", "#pfLine", "#pfCur"].forEach((s) => fancySelect(v.querySelector(s)));   // 一律往下展開（F175）
    v.querySelector("#pfQ").onfocus = () => SEARCH.load();
    v.querySelector("#pfQ").oninput = (e) => { pf.q = e.target.value.trim(); pf.page = 1; loadProducts(v); };
    v.querySelector("#pfCo").onchange = (e) => { pf.company = e.target.value; pf.page = 1; loadProducts(v); };
    v.querySelector("#pfLine").onchange = (e) => { pf.line = e.target.value; pf.page = 1; loadProducts(v); };
    v.querySelector("#pfCur").onchange = (e) => { pf.cur = e.target.value; pf.page = 1; loadProducts(v); };
    v.querySelector("#pList").addEventListener("change", (e) => {
      const c = e.target.closest("[data-pick]"); if (!c) return;
      if (c.checked) pick(c.dataset.pick); else if (picked.includes(c.dataset.pick)) picked.splice(picked.indexOf(c.dataset.pick), 1);
      updatePicked(v);
    });
    v.querySelector("#pList").addEventListener("click", (e) => {
      if (e.target.closest(".p-pk-t")) return togglePicked(v);
      const b = e.target.closest("[data-sort]"); if (!b) return; pf.sort = nextSort(pf.sort, b.dataset.sort); pf.page = 1; loadProducts(v);
    });
    v.querySelector("#pPager").onclick = (e) => { const b = e.target.closest("[data-page]"); if (!b) return; pf.page = +b.dataset.page; loadProducts(v); v.querySelector("#pList").scrollIntoView({ block: "start", behavior: "smooth" }); };
    v.querySelector("#pGo").onclick = (e) => { if (picked.length < 2) e.preventDefault(); };
    // 匯出 Excel（F153；按鈕原本叫「匯出精算資料」，2026-12-20 改名不寫精算用，F169）：勾 1 張以上就可以；用比較表同一個建表函式、全部欄位，直接出精算用 Excel 預覽
    v.querySelector("#pAct").onclick = async (e) => {
      const b = e.currentTarget; if (!picked.length || !R.exportActuarial) return;
      b.disabled = true;
      try { await R.exportActuarial("actuarial", (await API.compareTable(picked.slice(), { min: 1 })).data); }
      catch (err) { R.toast((err && err.message) || t("匯出失敗，請再試一次")); }
      finally { updatePicked(v); }
    };
    const redraw = () => { if (!v.querySelector("#pList")) return; updatePicked(v); };
    v.querySelector("#pClear").onclick = () => {
      const old = R.comparePicks.clear(); redraw();
      R.toast(t("已清空 {n} 張商品", { n: old.length }), { label: t("復原"), fn: () => { R.comparePicks.restore(old); redraw(); } });
    };
    loadProducts(v);
    updatePicked(v);
  };
  // 「建立比較表（n）」：勾選未滿 2 張時不能按
  function updatePicked(v) {
    const go = v.querySelector("#pGo"), n = picked.length;
    go.textContent = n ? t("建立比較表（{n}）", { n }) : t("建立比較表");
    go.href = compareHref(picked);
    go.classList.toggle("disabled", n < 2);
    go.setAttribute("aria-disabled", String(n < 2));
    const act = v.querySelector("#pAct"); act.disabled = !n; act.textContent = n ? t("匯出 Excel（{n}）", { n }) : t("匯出 Excel");
    v.querySelector("#pClear").hidden = !n;
    drawPicked(v);
  }
  function loadProducts(v) {
    const el = v.querySelector("#pList"), pager = v.querySelector("#pPager");
    const q = {};
    if (pf.company) q.company = pf.company;
    if (pf.line) q.line = pf.line;
    U.loadInto(el, async () => {
      if (!allById) allById = new Map((await API.listProducts({})).data.map((p) => [p.id, p]));
      let rows = (await API.listProducts(q)).data.slice().sort((a, b) => (isSelf(b) ? 1 : 0) - (isSelf(a) ? 1 : 0) || a.line.localeCompare(b.line));
      if (pf.cur) rows = rows.filter((p) => curList(p).includes(pf.cur));
      if (pf.q) await SEARCH.load();
      if (pf.q) rows = SEARCH.rank(rows, pf.q, (p) => ({ id: p.id, name: p.name, co: p.company_id, co_name: p.company_name, line: p.line, cur: p.currency }));   // 最像的排前面（F87）
      rows = sortRows(rows, pf.sort);
      const [sc, sd] = String(pf.sort || "").split(":"), th = (k, l, info = "") => `<th${sc === k ? ` aria-sort="${sd === "desc" ? "descending" : "ascending"}"` : ""}><span class="th-s"><button type="button" class="th-sort" data-sort="${k}">${t(l)}</button>${info}</span></th>`;
      const m = (s) => (pf.q ? SEARCH.mark(s, pf.q) : esc(s));   // 把符合的字加深
      const pg = R.paginate(rows, pf.page, 30); pf.page = pg.page;
      pager.innerHTML = R.pagerHTML(pg);
      if (!rows.length && !picked.length) return `<div class="empty">${t("沒有符合條件的商品")}</div>`;
      const res = rows.length ? pg.rows.map((p) => rowHTML(p, m)).join("") : `<tr><td colspan="6"><div class="empty">${t("沒有符合條件的商品")}</div></td></tr>`;
      return `<div class="tw tw-plain"><table class="t t-lg"><thead><tr><th><span class="sr">${t("選取比較")}</span></th>${th("co", "公司")}${th("name", "商品")}${th("line", "險種")}${th("cur", "幣別")}${th("launch", "備查日", U.info(t("保險公司向保險局報備之日期，非實際開賣日。")))}</tr></thead>
        <tbody id="pPicked" class="${pickOpen ? "open" : ""}">${pickedRows()}</tbody><tbody><tr class="p-grp" id="pResH" ${picked.length ? "" : "hidden"}><th colspan="6">${t("搜尋結果")}${cnt(rows.length)}</th></tr>${res}</tbody></table></div>`;
    });
  }
  // 已選（使用者 2026-12-20）：勾過的商品不管篩選、搜尋、翻頁都置頂在結果表最上面，取消勾選就拿掉；下面的搜尋結果照舊（勾過的那列也打勾）
  const cnt = (n) => (window.I18N && window.I18N.lang === "en" ? ` (${n})` : `（${n}）`);
  // pk：已選那一段的列，每格內容包一層 .pk-c（收合、展開用 grid-template-rows 0fr ↔ 1fr 做高度動畫，表格列本身不能動畫）
  const rowHTML = (p, m = esc, pk = false) => {
    const td = (x, cls = "") => `<td${cls ? ` class="${cls}"` : ""}>${pk ? `<div class="pk-c"><div>${x}</div></div>` : x}</td>`;
    return `<tr class="${[isSelf(p) && "self", pk && "p-pk-r"].filter(Boolean).join(" ")}"${pk && !pickOpen ? " inert" : ""}>${td(`<input type="checkbox" data-pick="${esc(p.id)}" aria-label="${t("選取")} ${esc(p.name)}" ${picked.includes(p.id) ? "checked" : ""}>`)}
          ${td(m(p.company_name))}${td(`<a href="#product?id=${encodeURIComponent(p.id)}">${m(p.name)}</a>${freshTag(p)}`)}${td(m(U.lineName(p.line)))}${td(m(p.currency))}
          ${td(U.fmtDate(p.launch_date), "tnum")}</tr>`;
  };
  let allById = null;   // 全部商品（已選那幾列不受篩選影響）
  // 「已選（n）」預設收合，點標題展開／收合（使用者 2026-12-20，F174）；開關只記在這一頁，勾選、取消、篩選都不會把它關回去
  let pickOpen = false;
  const CHEV = `<svg class="p-pk-i" width="18" height="18" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const pickedRows = () => {
    const ps = picked.map((id) => allById && allById.get(id)).filter(Boolean);
    return ps.length ? `<tr class="p-grp p-pk-h"><th colspan="6"><button type="button" class="p-pk-t" aria-expanded="${pickOpen}">${CHEV}<span>${t("已選")}${cnt(ps.length)}</span></button></th></tr>${ps.map((p) => rowHTML(p, esc, true)).join("")}` : "";
  };
  function togglePicked(v) {
    const box = v.querySelector("#pPicked"); if (!box) return;
    pickOpen = !pickOpen;
    box.classList.toggle("open", pickOpen);
    box.querySelector(".p-pk-t").setAttribute("aria-expanded", String(pickOpen));
    box.querySelectorAll(".p-pk-r").forEach((r) => r.toggleAttribute("inert", !pickOpen));   // 收合時裡面的勾選框、連結不能用 Tab 走到
  }
  // 勾選或取消：只重畫「已選」那一段，下面結果的勾勾跟著同步（不重畫結果，列不會跳）
  function drawPicked(v) {
    const box = v.querySelector("#pPicked"); if (!box) return;
    box.innerHTML = pickedRows();
    const h = v.querySelector("#pResH"); if (h) h.hidden = !picked.length;
    v.querySelectorAll("#pList [data-pick]").forEach((x) => (x.checked = picked.includes(x.dataset.pick)));
  }

  // 下拉選單（F175，使用者 2026-12-20）：macOS 原生 <select> 會把「目前選的那一項」對齊到選單上，選了後面的公司清單就往上跑；
  // 改成自己畫的清單，一律在框的正下方展開（淡入＋往下滑），選中的打勾。原本的 <select> 留著當資料來源（選項、selected、onchange 都照舊），
  // 換選項時（MutationObserver）跟著更新；鍵盤：↑↓ 移動、Enter／空白選、Esc 關、Home／End、打字跳到開頭相同的項目
  const CK = `<svg class="fsel-ck" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  function fancySelect(sel) {
    if (!sel || sel.dataset.fancy) return; sel.dataset.fancy = "1";
    const wrap = document.createElement("div"), id = sel.id, lab = document.querySelector(`label[for="${id}"]`);
    wrap.className = "fsel"; sel.parentNode.insertBefore(wrap, sel); wrap.appendChild(sel);
    sel.classList.add("fsel-native"); sel.tabIndex = -1; sel.setAttribute("aria-hidden", "true");
    wrap.insertAdjacentHTML("beforeend", `<button type="button" class="fsel-b" id="${id}B" aria-haspopup="listbox" aria-expanded="false" aria-controls="${id}L"></button><div class="fsel-l" id="${id}L" role="listbox" hidden${lab ? ` aria-label="${esc(lab.textContent)}"` : ""}></div>`);
    const btn = wrap.querySelector(".fsel-b"), list = wrap.querySelector(".fsel-l");
    if (lab) lab.htmlFor = btn.id;
    let act = -1, timer = 0, typed = "", typedAt = 0;
    const isOpen = () => wrap.classList.contains("open");
    const sync = () => { const o = sel.options[sel.selectedIndex]; btn.innerHTML = `<span>${esc(o ? o.text : "")}</span>${CHEV}`; };
    const render = () => (list.innerHTML = [...sel.options].map((o, i) => `<div class="fsel-o" role="option" id="${id}O${i}" data-i="${i}" aria-selected="${i === sel.selectedIndex}">${CK}<span>${esc(o.text)}</span></div>`).join(""));
    const setAct = (i, scroll = true) => {
      act = Math.max(0, Math.min(sel.options.length - 1, i));
      list.querySelectorAll(".fsel-o").forEach((x) => x.classList.toggle("act", +x.dataset.i === act));
      const x = list.querySelector(`[data-i="${act}"]`); if (!x) return;
      btn.setAttribute("aria-activedescendant", x.id);
      if (scroll) { const t0 = x.offsetTop, b0 = t0 + x.offsetHeight; if (t0 < list.scrollTop) list.scrollTop = t0 - 6; else if (b0 > list.scrollTop + list.clientHeight) list.scrollTop = b0 - list.clientHeight + 6; }
    };
    const outside = (e) => { if (!wrap.contains(e.target)) close(); };
    function open() {
      if (isOpen()) return;
      clearTimeout(timer); render(); list.hidden = false; list.scrollTop = 0;
      void list.offsetWidth; wrap.classList.add("open"); btn.setAttribute("aria-expanded", "true");
      setAct(Math.max(0, sel.selectedIndex));
      document.addEventListener("pointerdown", outside, true);
    }
    function close() {
      if (!isOpen()) return;
      wrap.classList.remove("open"); btn.setAttribute("aria-expanded", "false"); btn.removeAttribute("aria-activedescendant");
      document.removeEventListener("pointerdown", outside, true);
      timer = setTimeout(() => { if (!isOpen()) list.hidden = true; }, 200);   // 等淡出做完再藏
    }
    const choose = (i) => { if (i !== sel.selectedIndex) { sel.selectedIndex = i; sel.dispatchEvent(new Event("change", { bubbles: true })); } sync(); close(); btn.focus(); };
    btn.onclick = () => (isOpen() ? close() : open());
    btn.onkeydown = (e) => {
      const k = e.key, n = sel.options.length;
      if (k === "Escape") { if (isOpen()) { e.preventDefault(); e.stopPropagation(); close(); } return; }
      if (k === "Tab") return close();
      if (!isOpen()) { if (["ArrowDown", "ArrowUp", "Enter", " "].includes(k)) { e.preventDefault(); open(); } return; }
      if (k === "ArrowDown") { e.preventDefault(); setAct(act + 1); }
      else if (k === "ArrowUp") { e.preventDefault(); setAct(act - 1); }
      else if (k === "Home") { e.preventDefault(); setAct(0); }
      else if (k === "End") { e.preventDefault(); setAct(n - 1); }
      else if (k === "Enter" || k === " ") { e.preventDefault(); if (act >= 0) choose(act); }
      else if (k.length === 1) {   // 打字跳到開頭相同的項目（連續打 0.6 秒內算同一串）
        const now = Date.now(); typed = now - typedAt < 600 ? typed + k : k; typedAt = now;
        const hit = [...sel.options].findIndex((o) => o.text.toLowerCase().startsWith(typed.toLowerCase())); if (hit >= 0) setAct(hit);
      }
    };
    list.addEventListener("click", (e) => { const o = e.target.closest(".fsel-o"); if (o) choose(+o.dataset.i); });
    list.addEventListener("mousemove", (e) => { const o = e.target.closest(".fsel-o"); if (o && +o.dataset.i !== act) setAct(+o.dataset.i, false); });
    new MutationObserver(() => { sync(); if (isOpen()) { render(); setAct(Math.max(0, sel.selectedIndex)); } }).observe(sel, { childList: true, subtree: true, attributes: true });
    sel.addEventListener("change", sync);
    sync();
  }

  // ================= 商品詳細 =================
  // 版面（2026-12-19 商品頁圖表改版，F160–F162；R30）：左邊每年持有成本（主角，只跟這張商品有關），右邊最新規格＋版本紀錄；
  // 下面依序投資標的組成（沒有標的資料不顯示）→ 公司業績（原「業績趨勢」F145，公司＋險別的整體業績，標「非本商品銷量」）→ 相關新聞（近一個月）。
  // 不在規格定位市場的商品（非投資型）沒有每年持有成本，公司業績搬到主列左邊
  R.ROUTES.product = (v) => {
    const id = R.param("id");
    v.innerHTML = `<div class="ph"><div><h1 id="pdH">${t("商品")}</h1></div>
      <div class="acts">${backBtn()}<button class="btn" type="button" id="pdPick" hidden>${t("加入比較")}</button><a class="btn primary" id="pdGo" href="#compare" hidden>${t("建立比較表")}</a></div></div>
      <div class="pd-grid"><section class="card pd-cost" id="pdCostCard"><div class="card-h"><h2>${t("每年持有成本")}${U.info(t("每年持有成本＝持有 N 年後解約，平均每年被條款所列費用扣除的比率。持有年數愈長，前期費用攤得愈薄。算法與商品開發分頁相同。"))}</h2></div><div id="pdCost"></div></section>
        <section class="card pd-side"><h2 class="pd-h">${t("最新規格")}</h2><div id="pdSpec"></div><h2 class="pd-h pd-h2">${t("版本紀錄")}</h2><div id="pdVer"></div></section></div>
      <section class="card pd-funds" id="pdFundsCard" hidden><div class="card-h"><h2>${t("投資標的組成")}${U.info(t("依說明書所列可連結之投資標的統計；風險等級為投資標的發行機構或保險公司揭露之 RR 等級，未揭露者列為未載明。"))}</h2></div><div id="pdFunds"></div></section>
      <section class="card pd-rate" id="pdRate" hidden><div class="card-h"><h2>${t("宣告利率歷史")}<span id="pdRateInfo"></span></h2><a class="btn sm" id="pdRateSrc" target="_blank" rel="noopener" hidden>${t("官網宣告利率")}</a></div><div id="pdRateBody"></div></section>
      <section class="card pd-rate pd-div" id="pdDiv" hidden><div class="card-h"><h2>${t("紅利實現率")}<span id="pdDivInfo"></span></h2><a class="btn sm" id="pdDivSrc" target="_blank" rel="noopener" hidden>${t("官網紅利揭露")}</a></div><div id="pdDivBody"></div></section>
      <section class="card pd-sales" id="pdSalesCard"><div class="card-h"><h2>${t("公司業績")}${U.info(t("本區為該公司同一險別全部商品合計之每月初年度保費等價（保險事業發展中心速報），以及全業界每月初年度保費（投資型／傳統型）。單一商品之銷量未公開，本區數字非本商品銷量。"))}<span class="pd-sales-sub">${t("非本商品銷量")}</span></h2><div class="seg" role="group" aria-label="${t("公司業績")}" id="pdSalesTab"></div></div><div id="pdSales"></div></section>
      <section class="card"><div class="card-h"><h2>${t("相關新聞")}</h2><span class="muted small">${t("近一個月")}</span></div><div id="pdEv"></div></section>`;
    loadProduct(v, id);
  };
  // 公司業績（F145 的「業績趨勢」，2026-12-19 改名、搬到下方獨立一區，F162）：data/market/stats.json，計算在 js/market-stats.js；單一商品的銷量不公開，畫公司層級與全業界。
  // main：搬到主列左邊（非投資型商品）時圖高 360，在下方時 260
  const ym = (m) => `${m.slice(2, 4)}/${m.slice(5, 7)}`;
  const yi = (v) => (v == null ? "—" : U.num(Math.round(v / 1e7) / 10));   // 元 → 億元，一位小數
  const f1 = (v) => (Math.round(v * 10) / 10).toLocaleString("en-US");   // 圖上的億元：一位小數
  async function drawSales(el, tabs, p, main) {
    const MS = window.MarketStats;
    let S;
    try { S = (await API.marketStats()).data; } catch (e) { el.innerHTML = U.errorHTML(e); return; }
    if (!el.isConnected || !MS) return;
    const line = MS.lineOf((R.prod && R.prod(p.id)) || p), cv = MS.companyView(S, p.company_id, line), iv = MS.industryView(S, 36);
    const views = [cv && ["co", t("{co}・{line}", { co: cv.name, line: t(cv.line_name) })], iv && ["mk", t("全業界・投資型／傳統型")]].filter(Boolean);
    if (!views.length) { el.innerHTML = `<div class="empty">${t("此公司未列於業績統計表")}</div>`; tabs.innerHTML = ""; return; }
    let cur = views[0][0];
    const draw = () => {
      tabs.innerHTML = views.length > 1 ? views.map(([k, l]) => `<button type="button" data-sv="${k}" aria-pressed="${cur === k}">${esc(l)}</button>`).join("") : "";
      tabs.querySelectorAll("[data-sv]").forEach((b) => (b.onclick = () => { cur = b.dataset.sv; draw(); }));
      if (cur === "co") {
        el.innerHTML = `<div class="pd-kpi"><span class="pd-big tnum">${yi(cv.last)}<small>${t("億元")}</small></span><span class="pd-kpi-l">${t("{m} {co}{line}初年度保費等價（全公司合計）", { m: ym(cv.last_month), co: cv.name, line: t(cv.line_name) })}</span>${cv.mom == null ? "" : `<span class="tnum ${cv.mom >= 0 ? "up" : "down"}">${cv.mom >= 0 ? "▲" : "▼"} ${Math.abs(cv.mom)}% ${t("較上月")}</span>`}</div><div id="pdChart"></div>
          <div class="pd-stats"><div><span>${t("今年累計（{n} 個月）", { n: cv.ytd_months })}</span><b>${yi(cv.ytd)} ${t("億元")}</b></div><div><span>${t("市占率")}</span><b>${cv.ytd_share == null ? "—" : cv.ytd_share + "%"}</b></div><div><span>${t("排名")}</span><b>${cv.rank ? t("第 {r} 名／{n} 家", { r: cv.rank, n: cv.of }) : "—"}</b></div></div>`;
        R.lineChart(el.querySelector("#pdChart"), { labels: cv.months.map(ym), series: [{ name: t("初年度保費等價"), short: " ", values: cv.values.map((v) => (v == null ? null : Math.round(v / 1e7) / 10)), color: "var(--accent)", strong: true }], area: true, height: main ? 360 : 260, width: main ? 600 : 1000, unit: t(" 億元"), yMin: 0, yFmt: f1, aria: t("每月初年度保費等價") });
      } else {
        const tot = (a) => a.reduce((x, v) => x + (v || 0), 0), last12 = (a) => a.slice(-12);
        const share = tot(last12(iv.inv)) / (tot(last12(iv.inv)) + tot(last12(iv.trad))) * 100;
        el.innerHTML = `<div class="pd-kpi"><span class="pd-big tnum">${U.num(Math.round(iv.inv[iv.inv.length - 1] / 100))}<small>${t("億元")}</small></span><span class="pd-kpi-l">${t("{m} 投資型初年度保費（全業界）", { m: ym(iv.months[iv.months.length - 1]) })}</span></div><div id="pdChart"></div>
          <div class="pd-stats"><div><span>${t("近 12 個月投資型")}</span><b>${U.num(Math.round(tot(last12(iv.inv)) / 100))} ${t("億元")}</b></div><div><span>${t("近 12 個月傳統型")}</span><b>${U.num(Math.round(tot(last12(iv.trad)) / 100))} ${t("億元")}</b></div><div><span>${t("投資型占比")}</span><b>${Math.round(share * 10) / 10}%</b></div></div>`;
        const yv = (a) => a.map((v) => (v == null ? null : Math.round(v / 10) / 10));
        R.lineChart(el.querySelector("#pdChart"), { labels: iv.months.map(ym), series: [{ name: t("投資型"), values: yv(iv.inv), color: "var(--accent)", strong: true }, { name: t("傳統型"), values: yv(iv.trad), color: "var(--ink-3)" }], height: main ? 360 : 260, width: main ? 600 : 1000, unit: t(" 億元"), yMin: 0, yFmt: (v) => U.num(Math.round(v)), aria: t("全業界每月初年度保費") });
      }
    };
    draw();
  }
  // 每年持有成本曲線（F160）：API.holdCostCurve（F163，躉繳 TWD 1,500,000、0%，持有 1～10 年），算法跟商品開發分頁同一套；
  // 試算條件與不含的費用（costOf 的 label）收在大數字旁的圓框 i。算不出來寫缺什麼、不畫圖；扣到失效畫到失效前一年。不在規格定位市場的回 false
  const YEARS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  async function drawCost(box, p) {
    let c;
    try { c = (await API.holdCostCurve(p.id)).data; } catch (e) { box.innerHTML = U.errorHTML(e); return true; }
    if (!c.computable && (c.missing || []).includes("record")) return false;
    if (!box.isConnected) return true;
    const isEn = window.I18N && window.I18N.lang === "en";
    if (!c.computable) { box.innerHTML = `<div class="empty">${t("無法試算：條款未載明{x}", { x: (c.missing_labels || []).filter(Boolean).map((x) => t(x)).join(isEn ? ", " : "、") })}</div>`; return true; }
    const end = c.lapsed ? Math.ceil(c.lapsed.month / 12) : 11, pct = (y) => (y < end && c.riy[y] != null ? Math.round(c.riy[y] * 10000) / 100 : null), f2 = (x) => (x == null ? "—" : x.toFixed(2) + "%");
    const vals = YEARS.map(pct), info = [c.label].concat(c.notes || []).join("\n");
    box.innerHTML = `<div class="pd-kpi"><span class="pd-big tnum">${f2(pct(10))}</span><span class="pd-kpi-l">${t("每年持有成本（持有 10 年後解約）")}</span>${U.info(info)}</div><div id="pdCostChart"></div>
      <div class="pd-stats">${[1, 3, 5].map((y) => `<div><span>${t("持有 {n} 年後解約", { n: y })}</span><b>${f2(pct(y))}</b></div>`).join("")}</div>`;
    const nums = vals.filter((x) => x != null);
    R.lineChart(box.querySelector("#pdCostChart"), { labels: YEARS.map((y) => t("{n} 年", { n: y })), tipLabels: YEARS.map((y) => t("持有 {n} 年後解約", { n: y })),
      series: [{ name: t("每年持有成本"), short: " ", values: vals, color: "var(--accent)", strong: true }], height: 300, unit: "%", yMin: Math.min(0, ...nums), yFmt: (x) => x.toFixed(2), legend: false, aria: t("持有 1 至 10 年後解約的每年持有成本") });
    return true;
  }
  // 投資標的組成（F161）：API.policyFunds 的可連結標的，三條 100% 堆疊長條（類型、RR 等級、計價幣別）；沒有標的資料整張卡不顯示。
  // 「查看全部標的」在側邊面板列出每一檔（名稱、類型、幣別、風險等級、管理機構）。比較表的標的比較視窗 openFunds 綁在比較表的狀態上，商品頁叫不到；
  // 連到只放這張商品的比較表也不行（不到 2 張時比較表會自動補相似商品）
  const RISK_MIX = [25, 42, 60, 80, 100];
  async function drawFunds(card, p) {
    let F;
    try { F = (await API.policyFunds(p.id)).data; } catch (e) { if (e && e.code !== "not_found") { card.hidden = false; card.querySelector("#pdFunds").innerHTML = U.errorHTML(e); } return; }
    if (!card.isConnected || !F || !F.total) return;
    const CC = window.CompareCore, isEn = window.I18N && window.I18N.lang === "en", none = t("未載明"), grey = "var(--line-strong)", n = F.total;
    const kinds = CC.FUND_KINDS.map((k, i) => ({ label: t(CC.FUND_KIND_NAME[k]), n: F.counts[k] || 0, color: `var(--s${i + 1})`, fg: "#fff" }));
    const rr = (x) => { const k = typeof x === "number" ? x : parseInt(String(x == null ? "" : x).replace(/\D/g, ""), 10); return k >= 1 && k <= 5 ? k : null; };
    const risks = [1, 2, 3, 4, 5].map((k) => ({ label: "RR" + k, n: F.funds.filter((f) => rr(f.risk) === k).length, color: `color-mix(in srgb, var(--accent) ${RISK_MIX[k - 1]}%, var(--surface))`, fg: RISK_MIX[k - 1] >= 60 ? "var(--accent-ink)" : "var(--ink)" }))
      .concat({ label: none, n: F.funds.filter((f) => rr(f.risk) == null).length, color: grey, fg: "var(--ink)" });
    const byCur = new Map(); F.funds.forEach((f) => { if (f.cur) byCur.set(f.cur, (byCur.get(f.cur) || 0) + 1); });
    const curs = [...byCur].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])), top = curs.slice(0, 5), rest = curs.slice(5).reduce((s, x) => s + x[1], 0);
    const curSegs = top.map(([c, k], i) => ({ label: c, n: k, color: `var(--s${i + 1})`, fg: "#fff" })).concat({ label: t("其他"), n: rest, color: "var(--s7)", fg: "#fff" }, { label: none, n: F.funds.filter((f) => !f.cur).length, color: grey, fg: "var(--ink)" });
    const share = (k) => `${Math.round((k / n) * 1000) / 10}%`, cnt = (k) => (isEn ? `${k}` : `${k}（${share(k)}）`);
    const bar = (name, segs) => { segs = segs.filter((s) => s.n > 0); return `<div class="pd-fr"><span class="pd-fr-l">${esc(name)}</span><div class="pd-fb" role="img" aria-label="${esc(name + "：" + segs.map((s) => `${s.label} ${s.n}`).join("、"))}">${segs.map((s) => `<span style="flex:${s.n};background:${s.color};color:${s.fg}" data-tip="${esc(`${s.label}|${s.n}|${share(s.n)}`)}">${s.n / n >= 0.06 ? s.n : ""}</span>`).join("")}</div>
      <ul class="pd-fl">${segs.map((s) => `<li><i style="background:${s.color}"></i>${esc(s.label)} <span class="tnum">${isEn ? `${s.n} (${share(s.n)})` : cnt(s.n)}</span></li>`).join("")}</ul></div>`; };
    card.querySelector("#pdFunds").innerHTML = `<div class="pd-kpi"><span class="pd-big tnum">${n}<small>${t("檔")}</small></span><span class="pd-kpi-l">${t("可連結投資標的（資料日期 {d}）", { d: F.as_of || "—" })}</span></div>
      ${bar(t("標的類型"), kinds)}${bar(t("風險等級"), risks)}${bar(t("計價幣別"), curSegs)}
      <div class="pd-funds-f"><button class="btn" type="button" id="pdFundsAll">${t("查看全部標的")}</button></div>`;
    card.querySelector("#pdFundsAll").onclick = () => R.openSheet({ title: t("可連結投資標的（{n}）", { n }), cls: "pd-funds-sheet", body: `<table class="t"><thead><tr><th scope="col">${t("名稱")}</th><th scope="col">${t("類型")}</th><th scope="col">${t("幣別")}</th><th scope="col">${t("風險等級")}</th><th scope="col">${t("管理機構")}</th></tr></thead>
      <tbody>${F.funds.map((f) => `<tr><td data-i18n-skip>${esc(f.name)}</td><td>${esc(t(f.type_name))}</td><td>${esc(f.cur || none)}</td><td>${rr(f.risk) ? "RR" + rr(f.risk) : esc(none)}</td><td data-i18n-skip>${esc(f.manager || "—")}</td></tr>`).join("")}</tbody></table>` });
    card.querySelectorAll("[data-tip]").forEach((s) => {
      s.addEventListener("mousemove", (ev) => { const [l, k, sh] = s.dataset.tip.split("|"); R.tip.show(`<b>${esc(l)}</b><div class="tnum">${esc(t("{n} 檔（{p}）", { n: k, p: sh }))}</div>`, ev.clientX, ev.clientY); });
      s.addEventListener("mouseleave", R.tip.hide);
    });
    card.hidden = false;
  }
  // 宣告利率歷史（F147）：data/market/declared-rates.json，計算在 js/declared-rates.js；對得到官網宣告利率的利變商品才顯示這一塊
  async function drawRates(box, p) {
    const DRM = window.DeclaredRates;
    if (!DRM || !box) return;
    let S;
    try { S = (await API.declaredRates()).data; } catch (e) { return; }   // 讀不到就不顯示
    if (!box.isConnected) return;
    const r = DRM.productView(S, p.company_id, p.name);
    if (!r || r.latest == null) return;
    const DR = window.DecimalRules, fr = (x) => (x == null ? "—" : DR ? DR.formatMetric(x, "declared_rate", { company: p.company_id, currency: p.currency }) : x.toFixed(2) + "%");
    const last = r.changes[r.changes.length - 1];
    const stTip = r.status_from === "官網" ? t("銷售狀態依{co}官網標示。", { co: t(r.company) }) : r.status_from === "保發中心" ? t("銷售狀態依保險事業發展中心商品資料庫（{d}）。", { d: S._meta.built.slice(0, 10) }) : t("官網與保險事業發展中心皆未載明銷售狀態。");
    const span = r.months.length - Math.max(0, r.months.indexOf(r.first_month));   // 從第一個有值的月份算起（新商品不到 36 個月）
    box.querySelector("#pdRateInfo").innerHTML = U.info(t("{co}官網公布的每月宣告利率，最近 {n} 個月（{a}–{b}）。官網商品名稱：{name}。{st}", { co: t(r.company), n: span, a: ym(r.first_month || r.months[0]), b: ym(r.months[r.months.length - 1]), name: r.name, st: stTip }));
    const src = box.querySelector("#pdRateSrc");
    if (r.source && r.source.url) { src.href = r.source.url; src.hidden = false; }
    box.querySelector("#pdRateBody").innerHTML = `<div class="pd-kpi"><span class="pd-big tnum">${esc(fr(r.latest))}</span><span class="pd-kpi-l">${t("{m} 宣告利率", { m: ym(r.latest_month) })}</span>${last ? `<span class="tnum ${last.to > last.from ? "up" : "down"}">${t("{m} 由 {a} 調為 {b}", { m: ym(last.month), a: fr(last.from), b: fr(last.to) })}</span>` : ""}</div>
      <div class="pd-stats"><div><span>${t("銷售狀態")}</span><b>${esc(t(r.status || "未載明"))}</b></div><div><span>${t("{n} 個月區間", { n: span })}</span><b class="tnum">${r.min === r.max ? esc(fr(r.min)) : `${esc(fr(r.min))}–${esc(fr(r.max))}`}</b></div><div><span>${t("調整次數")}</span><b class="tnum">${r.changes.length}</b></div></div>
      <div id="pdRateChart"></div>`;
    const f0 = r.months.indexOf(r.first_month), vals = r.values.slice(f0), nums = vals.filter((x) => x != null), lo = Math.min(...nums), hi = Math.max(...nums);   // 從第一個有宣告的月份畫起
    R.lineChart(box.querySelector("#pdRateChart"), { labels: r.months.slice(f0).map(ym), series: [{ name: t("宣告利率"), short: " ", values: vals, color: "var(--accent)", strong: true }],
      width: 1000, height: 280, unit: "%", yFmt: (x) => fr(x).replace("%", ""), yMin: Math.floor((lo - 0.25) * 4) / 4, yMax: Math.ceil((hi + 0.25) * 4) / 4, legend: false });
    box.hidden = false;
  }
  // 紅利實現率（F147）：data/market/dividend-realization.json（各公司官網公布的分紅保單紅利實現率），計算在 js/dividend-realization.js。
  // 依法規不比較：只列這張商品各年度的原文數字。分紅商品有區塊；官網揭露沒列這張時寫明，其他險種對不到就不顯示
  async function drawDividend(box, p) {
    const DV = window.DividendRealization;
    if (!DV || !box) return;
    let S;
    try { S = (await API.dividendRealization()).data; } catch (e) { return; }   // 讀不到就不顯示
    if (!box.isConnected) return;
    const r = DV.productView(S, p.company_id, p.name, p.id);
    if (!r || (!r.listed && p.line !== "participating")) return;
    const src = box.querySelector("#pdDivSrc"), srcUrl = (r.listed && r.url) || (r.source && r.source.url) || (r.not_covered && r.not_covered.url);
    if (srcUrl) { src.href = srcUrl; src.hidden = false; }
    const body = box.querySelector("#pdDivBody"), base = t("紅利實現率＝實際宣告的紅利÷銷售時建議書的最可能紅利（中分紅）。歷年實現率不能作為未來紅利的保證或推論，依法規也不得拿來比較不同公司或商品的優劣，本區只列官網原文數字。");
    if (!r.listed) {
      const why = r.not_covered ? r.not_covered.reason : (r.not_yet || []).some((x) => DV.keys(x)[0] === DV.keys(p.name)[0]) ? t("{co}官網註明：所有保單皆未達首次紅利給付之紅利分配適用區間，故無相關訊息揭露。", { co: t(r.company) }) : "";
      box.querySelector("#pdDivInfo").innerHTML = U.info(`${base}${why ? " " + why : ""}`);
      body.innerHTML = `<div class="empty">${esc(t("{co}官網的紅利實現率揭露未列這張商品", { co: t(r.company) }))}</div>`;
      box.hidden = false;
      return;
    }
    const kindsOf = (y) => (y.kinds ? Object.entries(y.kinds) : [["年度紅利", y.annual], ["終期紅利", y.terminal]].filter(([, e]) => e));
    const cols = [...new Set(r.years.flatMap((y) => kindsOf(y).map(([k]) => k)))];
    const cell = (e) => (!e ? "—" : e.grid && e.n > 1 && e.min != null ? `${esc(e.text)}${U.info(t("原表依投保年齡、性別、保單年度等列了 {n} 格，此為最低–最高。", { n: e.n }))}` : esc(t(e.text || "—")));
    const lat = r.latest, ra = lat ? lat.annual : null;
    const tip = [base, r.source && r.source.year_rule ? t("年度：{x}", { x: r.source.year_rule }) : "", (r.source && r.source.history) || "", t("官網商品名稱：{name}。", { name: r.name }), r.book ? t("分紅帳簿：{b}。", { b: r.book }) : "", r.sale || "", (r.notes || []).join(" "), r.note || ""].filter(Boolean).join(" ");
    box.querySelector("#pdDivInfo").innerHTML = U.info(tip);
    const hasRatio = r.years.some((y) => y.ratio != null);
    const stats = [[t("有數字的年度"), String(r.n_years)], [t("分配予要保人之比率"), lat && lat.ratio != null ? lat.ratio + "%" : null], [t("可分配紅利"), lat && lat.distributable ? lat.distributable.text : null],
      [t("銷售狀態"), r.status ? t(r.status) : null], [t("官網代碼"), r.code]].filter(([, x]) => x != null).slice(0, 3);
    body.innerHTML = `${ra ? `<div class="pd-kpi"><span class="pd-big tnum">${esc(ra.text)}</span><span class="pd-kpi-l">${esc(lat.main ? t("{y} 年宣告的{k}（{l}）", { y: lat.decl, k: t(lat.main), l: t(lat.label || "") }) : t("{y} 年宣告的年度紅利實現率（{l}）", { y: lat.decl, l: t(lat.label || "") }))}</span></div>` : `<div class="empty">${esc(t("官網尚未公布實現率數字（{x}）", { x: t((r.years[0] && r.years[0].annual && r.years[0].annual.text) || "未載明") }))}</div>`}
      <div class="pd-stats">${stats.map(([l, x]) => `<div><span>${esc(l)}</span><b class="tnum">${esc(x)}</b></div>`).join("")}</div>
      <div class="tw tw-plain pd-div-t"><table class="t"><thead><tr><th>${t("宣告年")}</th><th>${t("官網年度")}</th>${cols.map((c) => `<th class="num">${esc(t(c))}</th>`).join("")}${hasRatio ? `<th class="num">${t("分配比率")}</th>` : ""}</tr></thead>
      <tbody>${r.years.map((y) => { const k = Object.fromEntries(kindsOf(y)); return `<tr><td class="tnum">${y.decl}</td><td>${esc(t(y.label || "—"))}${y.applies ? U.info(t("適用期間：{x}", { x: y.applies })) : ""}</td>${cols.map((c) => `<td class="num tnum">${cell(k[c])}</td>`).join("")}${hasRatio ? `<td class="num tnum">${y.ratio != null ? y.ratio + "%" : "—"}</td>` : ""}</tr>`; }).join("")}</tbody></table></div>`;
    box.hidden = false;
  }
  async function loadProduct(v, id) {
    const spec = v.querySelector("#pdSpec"), ver = v.querySelector("#pdVer"), evs = v.querySelector("#pdEv"), sales = v.querySelector("#pdSales"), salesTab = v.querySelector("#pdSalesTab");
    const cost = v.querySelector("#pdCost");
    [spec, ver, evs, sales, cost].forEach((el) => (el.innerHTML = U.loadingHTML()));
    let p;
    try {
      if (!id) throw { code: "bad_request", message: t("網址缺少商品 id") };
      p = (await API.getProduct(id)).data;
    } catch (err) {
      spec.innerHTML = U.errorHTML(err);
      spec.querySelector("[data-retry]").onclick = () => loadProduct(v, id);
      ver.innerHTML = evs.innerHTML = sales.innerHTML = cost.innerHTML = "";
      return;
    }
    if (!v.isConnected) return;
    v.querySelector("#pdH").textContent = p.name;
    const btn = v.querySelector("#pdPick"), go = v.querySelector("#pdGo");
    const sync = () => { btn.textContent = t(picked.includes(p.id) ? "已在比較清單" : "加入比較"); btn.disabled = picked.includes(p.id); go.hidden = picked.length < 2; go.href = compareHref(picked); go.textContent = t("建立比較表（{n}）", { n: picked.length }); };
    btn.hidden = false;
    btn.onclick = () => { pick(p.id); R.toast(t("已加入比較清單（{n} 張）", { n: picked.length })); sync(); };
    sync();
    const costCard = v.querySelector("#pdCostCard"), salesCard = v.querySelector("#pdSalesCard");
    drawCost(cost, p).then((has) => { if (!has && costCard.isConnected) { costCard.replaceWith(salesCard); drawSales(sales, salesTab, p, true); } else drawSales(sales, salesTab, p, false); });
    drawFunds(v.querySelector("#pdFundsCard"), p);
    drawRates(v.querySelector("#pdRate"), p);
    drawDividend(v.querySelector("#pdDiv"), p);
    // 原本標題下方的標籤（險種、幣別、備查日、自家）改放在規格表最上面；2026-12-18 拿掉「銷售狀態」（F143）、「上市日」改「備查日」（F142）
    const base = [["公司", p.company_name], ["自家／競品", isSelf(p) ? t("法巴自家商品") : t("競品")], ["險種", U.lineName(p.line)], ["幣別", p.currency], ["備查日", U.fmtDate(p.launch_date)]];
    // 保發中心銷售狀態、核備日期與文號（F158）：照保發中心「保險商品查詢資料庫」，沒對到這張就寫「保發中心查無」；出處寫在圓框 i
    const tii = p.tii, tiiInfo = tii && tii.source ? t("資料來源：{src}，{d} 查詢。", { src: t(tii.source.title), d: tii.source.as_of }) : "";
    base.push(["保發中心銷售狀態", tii && tii.status ? t(tii.status) : t("保發中心查無"), tiiInfo], ["核備日期與文號", tii && tii.appr_no ? `${tii.appr_no}${tii.appr_date ? `（${tii.appr_date}）` : ""}` : t("保發中心查無"), tiiInfo]);
    const specCtx = { company: p.company_id, currency: p.currency };
    const DR = window.DecimalRules;
    const isEn = window.I18N && window.I18N.lang === "en";
    const specTip = (k, val) => {
      const m = typeof val === "number" && U.SPEC_METRIC && U.SPEC_METRIC[k];
      if (!m || !DR) return "";
      const r = DR.resolveRule(m, specCtx);
      const txt = isEn ? `${r.scopeEn}: ${r.textEn} (${r.sourceEn})` : `${r.scopeZh}：${r.textZh}（${r.sourceZh}）`;
      return ` title="${esc(txt)}"`;
    };
    const coProf = DR && DR.COMPANY_PROFILES && DR.COMPANY_PROFILES[p.company_id];
    const hasNumericRule = Object.entries(p.latest_specs || {}).some(([k, val]) => typeof val === "number" && U.SPEC_METRIC && U.SPEC_METRIC[k]);
    const ruleNote = coProf && hasNumericRule
      ? `<p class="note" style="margin-top:8px">${esc(isEn ? `${coProf.nameEn}: ${coProf.summaryEn}` : `${coProf.nameZh}：${coProf.summaryZh}`)}</p>`
      : "";
    spec.innerHTML = `<table class="t kv-t"><tbody>${base.map(([k, val, info]) => `<tr><th scope="row">${esc(t(k))}${info ? U.info(info) : ""}</th><td>${esc(val)}</td></tr>`).join("")}${Object.entries(p.latest_specs || {}).map(([k, val]) => `<tr><th scope="row">${esc(t(U.SPEC_LABEL[k] || k))}</th><td${specTip(k, val)}>${esc(U.specValue(val, k, specCtx))}</td></tr>`).join("")}</tbody></table>${ruleNote}`;
    const vs = p.versions || [];
    // 原始文件是條款 PDF 的在網站裡的檢視器開（F121）；宣告利率網頁照舊另開分頁
    const isClause = (u) => !!(R.openClausePdf && R.prod && (R.prod(p.id) || {}).src === u);
    ver.innerHTML = vs.length ? `<ol class="ver-list">${vs.slice().reverse().map((x, i, arr) => {
      const prev = arr[i + 1];
      return `<li><div class="row between"><b class="tnum">${U.fmtDate(x.captured_at)}</b>${x.doc_url ? (isClause(x.doc_url) ? `<button type="button" class="linklike small" data-doc="${esc(x.doc_url)}">${t("原始文件")}</button>` : `<a class="small" href="${esc(x.doc_url)}" target="_blank" rel="noopener noreferrer">${t("原始文件")} ↗</a>`) : ""}</div>
        ${prev ? `<div><button class="btn sm" type="button" data-ver="${esc(prev.id)}|${esc(x.id)}" aria-expanded="false">${t("查看與上一版差異")}</button><div class="ver-diff" hidden></div></div>` : `<div class="small muted">${t("第一版")}</div>`}</li>`;
    }).join("")}</ol>` : `<div class="empty">${t("沒有版本紀錄")}</div>`;
    ver.querySelectorAll("[data-doc]").forEach((b) => (b.onclick = () => R.openClausePdf({ pid: p.id, doc: "clause", page: 1, url: b.dataset.doc, name: `${t("條款")}｜${p.name}` })));
    ver.querySelectorAll("[data-ver]").forEach((b) => (b.onclick = () => {
      const box = b.nextElementSibling, open = box.hidden;
      box.hidden = !open; b.setAttribute("aria-expanded", String(open)); b.textContent = t(open ? "收合差異" : "查看與上一版差異");
      if (open && !box.dataset.loaded) {
        const [from, to] = b.dataset.ver.split("|");
        U.loadInto(box, async () => { const r = await API.diffProduct(p.id, from, to); box.dataset.loaded = "1"; return U.renderDiffTable(r.data, specCtx); });
      }
    }));
    // 相關新聞：和新聞動態是同一份資料（id 相同），點擊直接打開同一個中央彈出視窗；只列近一個月
    const recent = (p.events || []).filter((e) => R.daysAgo(e.published_at.slice(0, 10)) <= 31).sort((a, b) => b.published_at.localeCompare(a.published_at));
    evs.innerHTML = recent.length ? `<div class="nlist">${recent.map((e) => `<button type="button" class="nrow" data-ev-id="${esc(e.id)}"><span class="nrow-d tnum">${esc(e.published_at.slice(5, 10).replace("-", "/"))}</span><span class="nrow-t">${esc(e.title)}</span></button>`).join("")}</div>` : `<div class="empty">${t("近一個月沒有相關新聞")}</div>`;
    evs.querySelectorAll("[data-ev-id]").forEach((b) => (b.onclick = () => {
      const id = b.dataset.evId;
      if (R.news(id) || R.reg(id)) return R.openTarget(id);
      const e = recent.find((x) => x.id === id), src = (e.sources || [])[0] || {}; // 還沒進新聞動態的新聞（例如待抓取的那幾則）就用事件資料開
      R.openDetail({ title: e.title, date: e.published_at.slice(0, 10), summary: R.newsSummary({ id: e.id, gist: e.summary }), src: src.title, url: src.url, link: R.shareLink("intel", "news", e.id) });
    }));
  }
})();
