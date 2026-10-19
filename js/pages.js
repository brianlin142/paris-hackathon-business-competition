/*
 * js/pages.js － 改用 API 的頁面
 *   #event?id=     事件詳細：完整事件卡＋相關商品＋交辦紀錄
 *   #products      商品清單：依公司、險種、已追蹤公司篩選，勾選 2–4 張並排比較
 *   #product?id=   商品詳細：規格表、版本紀錄與差異、相關事件
 *   #compare?ids=  並排比較：差異欄位整列標底色＋AI 比較摘要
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

  // 比較清單（商品清單勾選、商品詳細「加入比較」共用；最多 4 張）
  const picked = [];
  const pick = (id) => { if (picked.includes(id)) return false; if (picked.length >= 4) picked.shift(); picked.push(id); return true; };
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
  // 篩選：關鍵字（商品名稱）、公司、險種、全部／已追蹤（帳戶 → 追蹤與通知裡追蹤的公司）；每頁 30 筆；勾選 2–4 張可並排比較
  const pf = { q: "", company: "", line: "", follow: "", page: 1 };
  // 其他頁面帶篩選條件進商品資料庫（例如競爭公司的「看全部」、利率頁的公司列）
  R.productFilter = (o) => Object.assign(pf, { q: "", company: "", line: "", follow: "", page: 1 }, o);
  R.ROUTES.products = (v) => {
    v.innerHTML = `<div class="ph"><div class="ph-row"><h1>${t("商品資料庫")}</h1><a class="btn primary lg" id="pGo" href="#compare" role="button">${t("並排比較")}</a></div></div>
      <div class="filters pfilters">
        <div class="field f-q"><label for="pfQ">${t("關鍵字")}</label><input id="pfQ" type="search" value="${esc(pf.q)}" placeholder="${t("輸入商品名稱，例如：美元、變額年金")}"></div>
        <div class="field"><label for="pfCo">${t("公司")}</label><select id="pfCo"><option value="">${t("全部公司")}</option></select></div>
        <div class="field"><label for="pfLine">${t("險種")}</label><select id="pfLine"><option value="">${t("全部險種")}</option>${Object.keys(API.LINES).map((k) => `<option value="${k}" ${pf.line === k ? "selected" : ""}>${esc(U.lineName(k))}</option>`).join("")}</select></div>
        <div class="field"><span class="flabel" id="pfFollowL">${t("已追蹤公司")}</span><div class="seg seg-lg" role="group" aria-labelledby="pfFollowL">${[["", "全部"], ["followed", "已追蹤"]].map(([k, label]) => `<button type="button" data-follow="${k}" aria-pressed="${pf.follow === k}">${t(label)}</button>`).join("")}</div></div>
      </div>
      <section class="card list-card"><div id="pList"></div><div id="pPager"></div></section>`;
    // 公司選單：從全部商品取出公司
    API.listProducts({}).then((r) => {
      const cos = [...new Map(r.data.map((p) => [p.company_id, p.company_name])).entries()].sort((a, b) => (a[0] === "cardif" ? -1 : b[0] === "cardif" ? 1 : 0));
      v.querySelector("#pfCo").insertAdjacentHTML("beforeend", cos.map(([id, n]) => `<option value="${esc(id)}" ${pf.company === id ? "selected" : ""}>${esc(n)}</option>`).join(""));
    }).catch(() => {});
    v.querySelector("#pfQ").oninput = (e) => { pf.q = e.target.value.trim(); pf.page = 1; loadProducts(v); };
    v.querySelector("#pfCo").onchange = (e) => { pf.company = e.target.value; pf.page = 1; loadProducts(v); };
    v.querySelector("#pfLine").onchange = (e) => { pf.line = e.target.value; pf.page = 1; loadProducts(v); };
    v.querySelectorAll("[data-follow]").forEach((b) => (b.onclick = () => { pf.follow = b.dataset.follow; pf.page = 1; v.querySelectorAll("[data-follow]").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); loadProducts(v); }));
    v.querySelector("#pPager").onclick = (e) => { const b = e.target.closest("[data-page]"); if (!b) return; pf.page = +b.dataset.page; loadProducts(v); v.querySelector("#pList").scrollIntoView({ block: "start", behavior: "smooth" }); };
    v.querySelector("#pGo").onclick = (e) => { if (picked.length < 2) e.preventDefault(); };
    loadProducts(v);
    updatePicked(v);
  };
  // 「並排比較（n）」：勾選未滿 2 張時不能按
  function updatePicked(v) {
    const go = v.querySelector("#pGo"), n = picked.length;
    go.textContent = n ? t("並排比較（{n}）", { n }) : t("並排比較");
    go.href = compareHref(picked);
    go.classList.toggle("disabled", n < 2);
    go.setAttribute("aria-disabled", String(n < 2));
  }
  function loadProducts(v) {
    const el = v.querySelector("#pList"), pager = v.querySelector("#pPager");
    const q = {};
    if (pf.company) q.company = pf.company;
    if (pf.line) q.line = pf.line;
    U.loadInto(el, async () => {
      let rows = (await API.listProducts(q)).data.slice().sort((a, b) => (isSelf(b) ? 1 : 0) - (isSelf(a) ? 1 : 0) || a.line.localeCompare(b.line));
      if (pf.q) { const k = pf.q.toLowerCase(); rows = rows.filter((p) => p.name.toLowerCase().includes(k)); }
      // 已追蹤：讀「追蹤與通知」的追蹤清單（R.followMap，跟著登入帳號）
      if (pf.follow === "followed") {
        const fm = R.followMap();
        if (!Object.keys(fm).some((c) => R.co(c))) { pager.innerHTML = ""; return `<div class="empty stack" style="align-items:center"><p>${t("你還沒有追蹤任何公司")}</p><a class="btn primary" href="#watch">${t("前往追蹤公司")}</a></div>`; }
        rows = rows.filter((p) => fm[p.company_id]);
      }
      const pg = R.paginate(rows, pf.page, 30); pf.page = pg.page;
      pager.innerHTML = R.pagerHTML(pg);
      if (!rows.length) return `<div class="empty">${t("沒有符合條件的商品")}</div>`;
      return `<div class="tw tw-plain"><table class="t t-lg"><thead><tr><th><span class="sr">${t("選取比較")}</span></th><th>${t("公司")}</th><th>${t("商品")}</th><th>${t("險種")}</th><th>${t("幣別")}</th><th>${t("通路")}</th><th>${t("上市日")}</th><th>${t("狀態")}</th></tr></thead><tbody>${pg.rows.map((p) =>
        `<tr class="${isSelf(p) ? "self" : ""}"><td><input type="checkbox" data-pick="${esc(p.id)}" aria-label="${t("選取")} ${esc(p.name)}" ${picked.includes(p.id) ? "checked" : ""}></td>
          <td>${esc(p.company_name)}</td><td><a href="#product?id=${encodeURIComponent(p.id)}">${esc(p.name)}</a></td><td>${esc(U.lineName(p.line))}</td><td>${esc(p.currency)}</td>
          <td>${esc((p.channels || []).map((c) => t(CHANNEL[c] || c)).join("、"))}</td><td class="tnum">${U.fmtDate(p.launch_date)}</td><td>${esc(t(STATUS[p.status] || p.status))}</td></tr>`).join("")}</tbody></table></div>`;
    }, (box) => box.querySelectorAll("[data-pick]").forEach((c) => (c.onchange = () => {
      if (c.checked) { pick(c.dataset.pick); if (picked.length === 4) box.querySelectorAll("[data-pick]").forEach((x) => (x.checked = picked.includes(x.dataset.pick))); }
      else picked.splice(picked.indexOf(c.dataset.pick), 1);
      updatePicked(v);
    })));
  }

  // ================= 商品詳細 =================
  // 版面：左邊銷量趨勢（主角），右邊最新規格＋版本紀錄，最下面相關新聞（近一個月）
  R.ROUTES.product = (v) => {
    const id = R.param("id");
    v.innerHTML = `<div class="ph"><div><h1 id="pdH">${t("商品")}</h1></div>
      <div class="acts">${backBtn()}<button class="btn" type="button" id="pdPick" hidden>${t("加入比較")}</button><a class="btn primary" id="pdGo" href="#compare" hidden>${t("並排比較")}</a></div></div>
      <div class="pd-grid"><section class="card pd-sales"><div class="card-h"><h2>${t("銷量趨勢")}</h2><span class="muted small">${t("模擬數據")}</span></div><div id="pdSales"></div></section>
        <section class="card pd-side"><h2 class="pd-h">${t("最新規格")}</h2><div id="pdSpec"></div><h2 class="pd-h pd-h2">${t("版本紀錄")}</h2><div id="pdVer"></div></section></div>
      <section class="card"><div class="card-h"><h2>${t("相關新聞")}</h2><span class="muted small">${t("近一個月")}</span></div><div id="pdEv"></div></section>`;
    loadProduct(v, id);
  };
  // 模擬銷量：以商品 id 當種子，同一張商品每次看到的數字都一樣（之後接法巴內部銷售資料）
  function mockSales(p) {
    let h = 0; for (const c of p.id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    const rnd = () => ((h = (h * 1664525 + 1013904223) >>> 0) / 4294967296);
    const base = isSelf(p) ? 260 + rnd() * 520 : 120 + rnd() * 380, trend = (rnd() - 0.4) * 0.05;
    const end = new Date(R.D.TODAY + "T00:00:00");
    return Array.from({ length: 12 }, (_, i) => {
      const d = new Date(end.getFullYear(), end.getMonth() - 12 + i, 1);
      return { label: `${d.getFullYear() % 100}/${String(d.getMonth() + 1).padStart(2, "0")}`, v: Math.round(base * (1 + trend * i) * (0.85 + rnd() * 0.3)) };
    });
  }
  function drawSales(el, p) {
    const pts = mockSales(p), last = pts[pts.length - 1].v, prev = pts[pts.length - 2].v, mom = Math.round(((last - prev) / prev) * 1000) / 10;
    el.innerHTML = `<div class="pd-kpi"><span class="pd-big tnum">${U.num(last)}<small>${t("件")}</small></span><span class="pd-kpi-l">${t("{m} 新契約件數", { m: pts[pts.length - 1].label })}</span><span class="tnum ${mom >= 0 ? "up" : "down"}">${mom >= 0 ? "▲" : "▼"} ${Math.abs(mom)}% ${t("較上月")}</span></div><div id="pdChart"></div>
      <div class="pd-stats"><div><span>${t("近 12 個月合計")}</span><b>${U.num(pts.reduce((a, x) => a + x.v, 0))} ${t("件")}</b></div><div><span>${t("月平均")}</span><b>${U.num(Math.round(pts.reduce((a, x) => a + x.v, 0) / pts.length))} ${t("件")}</b></div><div><span>${t("最高月份")}</span><b>${esc(pts.reduce((a, x) => (x.v > a.v ? x : a)).label)}</b></div></div>`;
    R.lineChart(el.querySelector("#pdChart"), { labels: pts.map((x) => x.label), series: [{ name: t("新契約件數"), short: " ", values: pts.map((x) => x.v), color: "var(--accent)", strong: true }], area: true, height: 360, unit: t(" 件"), yMin: 0, aria: t("近 12 個月銷量趨勢") });
  }
  async function loadProduct(v, id) {
    const spec = v.querySelector("#pdSpec"), ver = v.querySelector("#pdVer"), evs = v.querySelector("#pdEv"), sales = v.querySelector("#pdSales");
    [spec, ver, evs, sales].forEach((el) => (el.innerHTML = U.loadingHTML()));
    let p;
    try {
      if (!id) throw { code: "bad_request", message: t("網址缺少商品 id") };
      p = (await API.getProduct(id)).data;
    } catch (err) {
      spec.innerHTML = U.errorHTML(err);
      spec.querySelector("[data-retry]").onclick = () => loadProduct(v, id);
      ver.innerHTML = evs.innerHTML = sales.innerHTML = "";
      return;
    }
    if (!v.isConnected) return;
    v.querySelector("#pdH").textContent = p.name;
    const btn = v.querySelector("#pdPick"), go = v.querySelector("#pdGo");
    const sync = () => { btn.textContent = t(picked.includes(p.id) ? "已在比較清單" : "加入比較"); btn.disabled = picked.includes(p.id); go.hidden = picked.length < 2; go.href = compareHref(picked); go.textContent = t("並排比較（{n}）", { n: picked.length }); };
    btn.hidden = false;
    btn.onclick = () => { pick(p.id); R.toast(t("已加入比較清單（{n} 張）", { n: picked.length })); sync(); };
    sync();
    drawSales(sales, p);
    // 原本標題下方的標籤（險種、幣別、銷售狀態、上市日、自家）改放在規格表最上面
    const base = [["公司", p.company_name], ["自家／競品", isSelf(p) ? t("法巴自家商品") : t("競品")], ["險種", U.lineName(p.line)], ["幣別", p.currency], ["銷售狀態", t(STATUS[p.status] || p.status)], ["上市日", U.fmtDate(p.launch_date)]];
    spec.innerHTML = `<table class="t kv-t"><tbody>${base.map(([k, val]) => `<tr><th scope="row">${esc(t(k))}</th><td>${esc(val)}</td></tr>`).join("")}${Object.entries(p.latest_specs || {}).map(([k, val]) => `<tr><th scope="row">${esc(t(U.SPEC_LABEL[k] || k))}</th><td>${esc(U.specValue(val))}</td></tr>`).join("")}</tbody></table>`;
    const vs = p.versions || [];
    ver.innerHTML = vs.length ? `<ol class="ver-list">${vs.slice().reverse().map((x, i, arr) => {
      const prev = arr[i + 1];
      return `<li><div class="row between"><b class="tnum">${U.fmtDate(x.captured_at)}</b>${x.doc_url ? `<a class="small" href="${esc(x.doc_url)}" target="_blank" rel="noopener noreferrer">${t("原始文件")} ↗</a>` : ""}</div>
        ${prev ? `<div><button class="btn sm" type="button" data-ver="${esc(prev.id)}|${esc(x.id)}" aria-expanded="false">${t("查看與上一版差異")}</button><div class="ver-diff" hidden></div></div>` : `<div class="small muted">${t("第一版")}</div>`}</li>`;
    }).join("")}</ol>` : `<div class="empty">${t("沒有版本紀錄")}</div>`;
    ver.querySelectorAll("[data-ver]").forEach((b) => (b.onclick = () => {
      const box = b.nextElementSibling, open = box.hidden;
      box.hidden = !open; b.setAttribute("aria-expanded", String(open)); b.textContent = t(open ? "收合差異" : "查看與上一版差異");
      if (open && !box.dataset.loaded) {
        const [from, to] = b.dataset.ver.split("|");
        U.loadInto(box, async () => { const r = await API.diffProduct(p.id, from, to); box.dataset.loaded = "1"; return U.renderDiffTable(r.data); });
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

  // ================= 並排比較 =================
  R.ROUTES.compare = (v) => {
    const fromUrl = (R.param("ids") || "").split(",").map((s) => s.trim()).filter(Boolean);
    const ids = fromUrl.length ? fromUrl : picked.length >= 2 ? picked.slice() : null;
    if (!ids) {   // 沒指定商品：預設放法巴一張投資型商品和兩張同險種細類的競品
      v.innerHTML = U.loadingHTML();
      API.marketPeers({ line: "investment" }).then((r) => {
        const self = r.data.find(isSelf);
        const rest = self ? r.data.filter((p) => !isSelf(p) && p.specs.product_type === self.specs.product_type).slice(0, 2) : r.data.slice(0, 2);
        location.hash = compareHref([self].concat(rest).filter(Boolean).map((p) => p.id)).slice(1);
      }).catch((e) => { v.innerHTML = U.errorHTML(e); });
      return;
    }
    v.innerHTML = `<div class="ph"><div><div class="eyebrow">${t("D・競品比較")}</div><h1>${t("並排比較")}</h1><p>${t("選 2–4 張商品，差異欄位整列標底色；可請 AI 做比較分析。下方是給商品開發用的規格定位與機制矩陣。")}</p></div></div>
      <section class="card"><div class="row" id="cmpPicked"></div></section>
      <section class="card"><div class="card-h"><h2>${t("規格對照")}</h2><div class="row"><span class="note"><span class="sw" style="background:var(--warn-soft);border:1px solid var(--warn)"></span> ${t("有差異的欄位")}</span><button class="btn sm primary" type="button" id="cmpAI" disabled>${t("AI 比較分析")}</button></div></div><div id="cmpTable"></div><div id="cmpAIOut"></div></section>
      <section class="card" id="cmpPos"><div class="card-h"><h2>${t("規格定位：草案 vs 市場")}</h2><span class="note">${t("商品開發・調整草案規格，看每個欄位在同險種商品中的位置")}</span></div><div id="posBody"></div></section>
      <section class="card" id="cmpMx"><div class="card-h"><h2>${t("機制矩陣")}</h2><span class="note">${t("各公司銷售中的同險種商品，有這個機制的張數與比例")}</span></div><div id="mxBody"></div></section>`;
    const go = (next) => { location.hash = compareHref(next).slice(1); };
    const table = v.querySelector("#cmpTable");
    // 已選商品：可移除（至少留 2 張）、可新增（最多 4 張）；比較失敗時也能在這裡調整
    API.listProducts({}).then((all) => {
      const box = v.querySelector("#cmpPicked"); if (!box) return;
      const byId = new Map(all.data.map((x) => [x.id, x]));
      box.innerHTML = ids.map((id) => { const p = byId.get(id) || { id, name: id, company_name: t("未知商品") };
        return `<span class="chip ${isSelf(p) ? "on" : ""}">${esc(p.company_name)}｜${esc(p.name)}${ids.length > 2 ? `<button class="chip-x" type="button" data-rm="${esc(id)}" aria-label="${t("移除")} ${esc(p.name)}">✕</button>` : ""}</span>`; }).join("")
        + (ids.length < 4 ? `<label class="sr" for="cmpAdd">${t("加入商品")}</label><select id="cmpAdd"><option value="">${t("＋ 加入商品")}</option>${all.data.filter((x) => !ids.includes(x.id)).map((x) => `<option value="${esc(x.id)}">${esc(x.company_name)}｜${esc(x.name)}</option>`).join("")}</select>` : "");
      box.querySelectorAll("[data-rm]").forEach((b) => (b.onclick = () => go(ids.filter((x) => x !== b.dataset.rm))));
      const add = box.querySelector("#cmpAdd"); if (add) add.onchange = () => add.value && go(ids.concat(add.value));
    }).catch(() => {});
    U.loadInto(table, async () => {
      let r;
      r = (await API.compare(ids)).data;
      const ps = r.products;
      bindCompareAI(v, r);
      const diff = new Set(r.differing_fields);
      if (!r.fields.length) return `<div class="empty">${t("這幾張商品都還沒有規格資料")}</div>`;
      const head = `<tr><th scope="col">${t("欄位")}</th>${ps.map((p) => `<th scope="col" class="${isSelf(p) ? "self-col" : ""}">${prodLink(p)} ${selfTag(p)}</th>`).join("")}</tr>`;
      const meta = [["公司", (p) => p.company_name], ["險種", (p) => U.lineName(p.line)], ["幣別", (p) => p.currency]]
        .map(([label, f]) => `<tr><th scope="row">${t(label)}</th>${ps.map((p) => `<td>${esc(f(p))}</td>`).join("")}</tr>`).join("");
      const rows = r.fields.map((k) => `<tr class="${diff.has(k) ? "diff-row" : ""}"><th scope="row">${esc(t(U.SPEC_LABEL[k] || k))}${diff.has(k) ? `<span class="sr">${t("（有差異）")}</span>` : ""}</th>${ps.map((p) => `<td>${esc(U.specValue((p.latest_specs || {})[k]))}</td>`).join("")}</tr>`).join("");
      return `<div class="tw"><table class="t cmp-t"><thead>${head}</thead><tbody>${meta}${rows}</tbody></table></div><p class="note" style="margin-top:6px">${t("共 {n} 個欄位，{d} 個有差異", { n: r.fields.length, d: r.differing_fields.length })}</p>`;
    });
    devTools(v, ids, go);
  };

  // AI 比較分析：按了才產生（不在每次開頁時呼叫模型）。給模型的資料＝並排的規格＋同險種細類的市場中位數
  function bindCompareAI(v, r) {
    const btn = v.querySelector("#cmpAI"), out = v.querySelector("#cmpAIOut");
    if (!btn) return;
    btn.disabled = false;
    btn.onclick = async () => {
      btn.disabled = true;
      out.innerHTML = `<div class="ai-out" style="margin-top:14px"><span class="thinking">${t("AI 分析中，約 10–30 秒…")}</span></div>`;
      const lab = (k) => U.SPEC_LABEL[k] || k;
      const rows = r.products.map((p) => `[${p.id}] ${p.company_name}｜${p.name}｜${U.lineName(p.line)}｜${p.currency}｜` +
        Object.entries(p.latest_specs || {}).map(([k, x]) => `${lab(k)}:${U.specValue(x)}`).join("｜"));
      let market = "";
      try {   // 同險種細類的市場中位數，讓 AI 知道「高或低」是相對誰
        const types = [...new Set(r.products.map((p) => (p.latest_specs || {}).product_type).filter(Boolean))];
        const peers = (await API.marketPeers({ line: "investment" })).data;
        market = types.map((ty) => { const ps = peers.filter((p) => p.specs.product_type === ty);
          const med = (k) => { const xs = ps.map((p) => p.specs[k]).filter((x) => typeof x === "number").sort((a, b) => a - b); return xs.length ? xs[Math.floor(xs.length / 2)] : "—"; };
          const share = (k) => Math.round((ps.filter((p) => p.specs[k] === "有").length / (ps.length || 1)) * 100);
          return `${ty}（銷售中 ${ps.length} 張）：前置費用中位數 ${med("fee_front_pct")}%、解約費用上限中位數 ${med("surrender_max_pct")}%、有提解／撥回 ${share("has_distribution")}%、停利 ${share("has_stop_profit")}%、加值給付 ${share("has_bonus")}%、最低身故保證 ${share("has_min_death_guarantee")}%`; }).join("\n");
      } catch (e) { /* 沒有市場資料也照樣分析 */ }
      const prompt = `${R.SYS}\n\n請比較下列商品，寫給法巴商品開發團隊看（Markdown，400 字內）：\n## 一句話結論\n## 各商品優勢與劣勢（表格：商品｜優勢｜劣勢）\n## 和市場比\n## 對法巴商品設計的建議（3 點，具體到欄位）\n每個事實後附商品編號，例如 [${r.products[0].id}]。資料只有條款載明的欄位，沒寫的不要推測。\n\n商品：\n${rows.join("\n")}\n\n同險種市場：\n${market || "（無）"}`;
      try {
        const res = await R.AI.run({ feature: "D2 比較分析", prompt, cache: false,
          demo: t("示範模式：目前沒有連上 AI。登入團隊密碼後，這裡會產生 AI 比較分析。"),
          onText: ({ text }) => (out.innerHTML = `<div class="ai-out md" style="margin-top:14px">${R.md(text)}</div>`) });
        out.innerHTML = `<div class="ai-out" style="margin-top:14px"><div class="md">${R.md(res.text)}</div>${R.aiMeta(res)}</div>`;
      } catch (e) { out.innerHTML = `<div class="callout crit" style="margin-top:14px">${esc(e.message || String(e))}</div>`; }
      btn.disabled = false; btn.textContent = t("重新分析");
    };
  }

  // ================= 商品開發：規格定位、機制矩陣 =================
  // 資料是各公司官網條款的規則抽取（投資型）；草案的調整只存在這個瀏覽器分頁，不會寫回資料
  const NUMS = [["fee_front_pct", "前置費用率", "%"], ["surrender_max_pct", "解約費用上限", "%"]];
  const MECHS = [["has_distribution", "提解／撥回"], ["has_stop_profit", "停利機制"], ["has_bonus", "加值給付"],
    ["has_min_death_guarantee", "最低身故保證"], ["has_partial_withdrawal", "部分提領"]];
  const CUR = { twd: "只有台幣", fx1: "單一外幣", multi: "多幣別（3 種以上）" };
  const curKind = (c) => { c = (c || []).filter((x) => x !== "TWD"); return !c.length ? "twd" : c.length >= 3 || c.includes("FX") ? "multi" : "fx1"; };
  const q = (xs, f) => { if (!xs.length) return null; const k = (xs.length - 1) * f, lo = Math.floor(k); return xs[lo] + (xs[Math.min(lo + 1, xs.length - 1)] - xs[lo]) * (k - lo); };
  const fmt = (x) => (x == null ? "—" : U.num(Math.round(x * 100) / 100));
  const dev = { type: null, baseId: null, draft: null };   // 換頁回來時保留草案

  const draftFrom = (p) => {
    const s = (p && p.specs) || {}, d = { cur: curKind(s.currencies) };
    NUMS.forEach(([k]) => (d[k] = s[k] ?? null));
    MECHS.forEach(([k]) => (d[k] = s[k] === "有"));
    return d;
  };

  async function devTools(v, ids, go) {
    const pos = v.querySelector("#posBody"), mx = v.querySelector("#mxBody");
    if (!pos) return;
    pos.innerHTML = mx.innerHTML = U.loadingHTML();
    let all;
    try { all = (await API.marketPeers({ line: "investment" })).data.filter((p) => p.specs.product_type); }
    catch (e) { pos.innerHTML = mx.innerHTML = U.errorHTML(e); return; }
    if (!all.length) { pos.innerHTML = mx.innerHTML = `<div class="empty">${t("沒有投資型商品的條款資料")}</div>`; return; }
    const types = Object.entries(all.reduce((a, p) => ((a[p.specs.product_type] = (a[p.specs.product_type] || 0) + 1), a), {})).sort((a, b) => b[1] - a[1]).map((x) => x[0]);
    // 起點：比較清單裡的法巴商品 → 其他商品的險種細類裡的第一張法巴商品
    const inCmp = all.filter((p) => ids.includes(p.id));
    if (!dev.type || !types.includes(dev.type)) {
      const b = inCmp.find(isSelf) || inCmp[0] || all.find(isSelf);
      dev.type = b ? b.specs.product_type : types[0]; dev.baseId = b && isSelf(b) ? b.id : ""; dev.draft = null;
    }
    const peersOf = () => all.filter((p) => p.specs.product_type === dev.type);
    const selfs = () => peersOf().filter(isSelf);
    if (!dev.draft) dev.draft = draftFrom(all.find((p) => p.id === dev.baseId) || null);

    const drawPos = () => {
      const peers = peersOf().filter((p) => p.id !== dev.baseId), d = dev.draft, N = peers.length;
      const numRow = ([k, label, unit]) => {
        const vals = peers.map((p) => p.specs[k]).filter((x) => typeof x === "number").sort((a, b) => a - b);
        const miss = N - vals.length, x = d[k];
        if (!vals.length) return `<tr><th scope="row">${t(label)}</th><td colspan="3" class="muted">${t("同類商品條款都沒有載明")}</td></tr>`;
        const lo = vals[0], hi = vals[vals.length - 1], span = hi - lo || 1, P = (y) => Math.max(0, Math.min(100, ((y - lo) / span) * 100));
        const [p25, med, p75] = [q(vals, 0.25), q(vals, 0.5), q(vals, 0.75)];
        const rank = x == null ? null : vals.filter((y) => y < x).length + 1, same = x == null ? 0 : vals.filter((y) => y === x).length;
        const flag = x == null ? "" : x > p75 ? `<span class="chip warn">${t("高於 75% 的同類商品")}</span>` : x < p25 ? `<span class="chip good">${t("低於 75% 的同類商品")}</span>` : `<span class="chip">${t("市場中段")}</span>`;
        const bar = `<div class="pos-bar" aria-hidden="true"><span class="pos-range"></span><span class="pos-box" style="left:${P(p25)}%;width:${Math.max(1, P(p75) - P(p25))}%"></span><span class="pos-med" style="left:${P(med)}%"></span>${x == null ? "" : `<span class="pos-me" style="left:${P(x)}%"></span>`}</div>
          <div class="pos-axis small muted tnum"><span>${fmt(lo)}${unit}</span><span>${t("中位數")} ${fmt(med)}${unit}</span><span>${fmt(hi)}${unit}</span></div>`;
        return `<tr><th scope="row">${t(label)}</th>
          <td><input type="number" step="0.5" min="0" id="dv-${k}" data-num="${k}" value="${x == null ? "" : x}" style="width:5.5em"> ${unit}</td>
          <td style="min-width:220px">${bar}</td>
          <td class="small">${x == null ? `<span class="muted">${t("輸入數值看位置")}</span>` : `${t("第 {r} 低／{n} 張", { r: rank, n: vals.length })}${same > 1 ? `（${t("{s} 張相同", { s: same })}）` : ""}<div>${flag}</div>`}${miss ? `<div class="note">${t("另有 {m} 張條款未載明", { m: miss })}</div>` : ""}</td></tr>`;
      };
      const mechRow = ([k, label]) => {
        const has = peers.filter((p) => p.specs[k] === "有"), share = N ? has.length / N : 0, me = d[k];
        const flag = me && share < 0.25 ? `<span class="chip good">${t("差異化：市場少見")}</span>` : !me && share >= 0.6 ? `<span class="chip warn">${t("多數競品有")}</span>` : me ? `<span class="chip">${t("跟上市場")}</span>` : "";
        return `<tr><th scope="row">${t(label)}</th><td><label class="row small"><input type="checkbox" id="dv-${k}" data-mech="${k}" ${me ? "checked" : ""}> ${t(me ? "有" : "無")}</label></td>
          <td><div class="pos-share" aria-hidden="true"><span style="width:${Math.round(share * 100)}%"></span></div></td>
          <td class="small">${t("{a}／{n} 張有（{p}%）", { a: has.length, n: N, p: Math.round(share * 100) })}<div>${flag}</div></td></tr>`;
      };
      const curCnt = Object.keys(CUR).map((c) => [c, peers.filter((p) => curKind(p.specs.currencies) === c).length]);
      const curRow = `<tr><th scope="row">${t("計價幣別")}</th><td><select id="dv-cur" data-cur>${Object.entries(CUR).map(([k, l]) => `<option value="${k}" ${d.cur === k ? "selected" : ""}>${t(l)}</option>`).join("")}</select></td>
        <td colspan="2" class="small">${curCnt.map(([c, n]) => `<span class="${c === d.cur ? "" : "muted"}">${t("{c} {n}（{p}%）", { c: t(CUR[c]), n, p: N ? Math.round((n / N) * 100) : 0 })}</span>`).join(t("・"))}</td></tr>`;
      // 最接近草案的競品：費用差距（依市場全距標準化）＋機制、幣別不同的數量
      const range = (k) => { const v2 = peers.map((p) => p.specs[k]).filter((x) => typeof x === "number"); return v2.length ? Math.max(...v2) - Math.min(...v2) || 1 : 1; };
      const dist = (p) => NUMS.reduce((a, [k]) => a + (d[k] != null && typeof p.specs[k] === "number" ? Math.abs(p.specs[k] - d[k]) / range(k) : 0.5), 0)
        + MECHS.reduce((a, [k]) => a + ((p.specs[k] === "有") !== d[k] ? 0.5 : 0), 0) + (curKind(p.specs.currencies) !== d.cur ? 0.5 : 0);
      const near = peers.filter((p) => !isSelf(p)).map((p) => ({ p, s: dist(p) })).sort((a, b) => a.s - b.s).slice(0, 3);
      pos.innerHTML = `<div class="row" style="gap:12px;flex-wrap:wrap;margin-bottom:10px">
          <label class="small">${t("險種細類")} <select id="dvType">${types.map((x) => `<option ${x === dev.type ? "selected" : ""}>${esc(x)}</option>`).join("")}</select></label>
          <label class="small">${t("草案起點")} <select id="dvBase"><option value="">${t("空白草案")}</option>${selfs().map((p) => `<option value="${esc(p.id)}" ${p.id === dev.baseId ? "selected" : ""}>${t("法巴")}｜${esc(p.name)}</option>`).join("")}</select></label>
          <button class="btn sm ghost" type="button" id="dvReset">${t("還原")}</button></div>
        <div class="tw"><table class="t pos-t"><thead><tr><th scope="col">${t("欄位")}</th><th scope="col">${t("草案")}</th><th scope="col">${t("同險種市場分布")}</th><th scope="col">${t("位置")}</th></tr></thead>
          <tbody>${NUMS.map(numRow).join("")}${MECHS.map(mechRow).join("")}${curRow}</tbody></table></div>
        <p class="note" style="margin-top:6px">${t("比較對象：銷售中的{type} {n} 張（各公司官網條款，規則抽取）。灰色長條是最低到最高，色塊是中間 50%，細線是中位數，圓點是草案。草案只存在這個分頁，不會寫回資料。", { type: dev.type, n: N })}</p>
        ${near.length ? `<div class="stack" style="gap:6px;margin-top:12px"><b class="small">${t("和草案最接近的競品")}</b><div class="row" style="gap:8px;flex-wrap:wrap">${near.map(({ p }) => `<a class="chip btnlike" href="#product?id=${encodeURIComponent(p.id)}">${esc(p.company_name)}｜${esc(p.name)}</a>`).join("")}
          <button class="btn sm" type="button" id="dvCmp">${t("把這 {n} 張放進比較", { n: near.length })}</button></div></div>` : ""}`;
      pos.querySelector("#dvType").onchange = (e) => { dev.type = e.target.value; dev.baseId = (selfs()[0] || {}).id || ""; dev.draft = draftFrom(all.find((p) => p.id === dev.baseId)); drawPos(); drawMx(); };
      pos.querySelector("#dvBase").onchange = (e) => { dev.baseId = e.target.value; dev.draft = draftFrom(all.find((p) => p.id === dev.baseId)); drawPos(); };
      pos.querySelector("#dvReset").onclick = () => { dev.draft = draftFrom(all.find((p) => p.id === dev.baseId)); drawPos(); };
      pos.querySelectorAll("[data-num]").forEach((el) => (el.onchange = () => { const x = el.value.trim(); dev.draft[el.dataset.num] = x === "" || isNaN(+x) ? null : +x; drawPos(); }));
      pos.querySelectorAll("[data-mech]").forEach((el) => (el.onchange = () => { dev.draft[el.dataset.mech] = el.checked; drawPos(); }));
      pos.querySelector("[data-cur]").onchange = (e) => { dev.draft.cur = e.target.value; drawPos(); };
      const c = pos.querySelector("#dvCmp"); if (c) c.onclick = () => go([dev.baseId].filter(Boolean).concat(near.map((x) => x.p.id)).slice(0, 4));
    };

    const drawMx = () => {
      const peers = peersOf();
      const cos = Object.values(peers.reduce((a, p) => ((a[p.company_id] = a[p.company_id] || { id: p.company_id, name: p.company_name, ps: [] }).ps.push(p), a), {}))
        .sort((a, b) => (b.id === "cardif") - (a.id === "cardif") || b.ps.length - a.ps.length);
      const cols = [["fee0", "免收前置費用", (p) => p.specs.fee_front_pct === 0]].concat(MECHS.map(([k, l]) => [k, l, (p) => p.specs[k] === "有"]))
        .concat([["fx", "外幣計價", (p) => curKind(p.specs.currencies) !== "twd"], ["multi", "多幣別", (p) => curKind(p.specs.currencies) === "multi"]]);
      const medOf = (ps, k) => { const v2 = ps.map((p) => p.specs[k]).filter((x) => typeof x === "number").sort((a, b) => a - b); return v2.length ? q(v2, 0.5) : null; };
      const cell = (ps, f) => { const has = ps.filter(f), pct = ps.length ? has.length / ps.length : 0;
        return `<td class="num mx-c" style="--a:${(pct * 0.55).toFixed(2)}" title="${esc(has.slice(0, 6).map((p) => p.name).join("、") + (has.length > 6 ? "…" : ""))}">${has.length ? `${has.length}<span class="small muted">（${Math.round(pct * 100)}%）</span>` : `<span class="muted">—</span>`}</td>`; };
      const row = (c, total) => `<tr class="${c.id === "cardif" ? "self" : ""} ${total ? "mx-total" : ""}"><th scope="row">${esc(c.name)}</th><td class="num">${c.ps.length}</td>${cols.map(([, , f]) => cell(c.ps, f)).join("")}
        <td class="num">${fmt(medOf(c.ps, "fee_front_pct"))}</td><td class="num">${fmt(medOf(c.ps, "surrender_max_pct"))}</td></tr>`;
      const gaps = cols.filter(([, , f]) => peers.filter(f).length / (peers.length || 1) < 0.15).map(([, l]) => t(l));
      mx.innerHTML = `<div class="row small" style="margin-bottom:8px">${t("險種細類")}${t("：")}<b>${esc(dev.type)}</b><span class="note">${t("（跟上方規格定位同步）")}</span></div>
        <div class="tw"><table class="t mx-t"><thead><tr><th scope="col">${t("公司")}</th><th scope="col" class="num">${t("張數")}</th>${cols.map(([, l]) => `<th scope="col" class="num">${t(l)}</th>`).join("")}<th scope="col" class="num">${t("前置費用中位數(%)")}</th><th scope="col" class="num">${t("解約上限中位數(%)")}</th></tr></thead>
          <tbody>${cos.map((c) => row(c)).join("")}${row({ id: "all", name: t("市場合計"), ps: peers }, true)}</tbody></table></div>
        <p class="note" style="margin-top:6px">${t("格子顏色越深，該公司有這個機制的商品比例越高；滑過格子看商品名稱。")}${gaps.length ? t("市場上少於 15% 商品有的機制：{g}，可能是差異化機會，也可能沒有需求。", { g: gaps.join("、") }) : ""}</p>`;
    };
    drawPos(); drawMx();
  }
})();
