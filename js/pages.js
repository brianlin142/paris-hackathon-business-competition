/*
 * js/pages.js － 改用 API 的頁面
 *   #event?id=     事件詳細：完整事件卡＋相關商品＋交辦紀錄
 *   #products      商品清單：依公司、險種、自家／競品篩選，勾選 2–4 張並排比較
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
  const selfTag = (p) => (isSelf(p) ? `<span class="chip on">${t("自家")}</span>` : "");
  const mockTag = (x) => (x && x.is_mock ? `<span class="tag-sim">${t("模擬資料")}</span>` : "");
  const prodLink = (p) => `<a href="#product?id=${encodeURIComponent(p.id)}">${esc(p.company_name ? p.company_name + "｜" : "")}${esc(p.name)}</a>`;
  const backBtn = () => `<button class="btn sm ghost" type="button" data-back>${t("← 返回")}</button>`;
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
  const pf = { company: "", line: "", self: "" };
  R.ROUTES.products = (v) => {
    v.innerHTML = `<div class="ph"><div><div class="eyebrow">${t("C・商品資料庫")}</div><h1>${t("商品資料庫")}</h1><p>${t("依公司、險種篩選；勾選 2–4 張商品可以並排比較。")}</p></div></div>
      <section class="card"><div class="row" style="margin-bottom:12px">
          <label class="sr" for="pfCo">${t("公司")}</label><select id="pfCo"><option value="">${t("全部公司")}</option></select>
          <label class="sr" for="pfLine">${t("險種")}</label><select id="pfLine"><option value="">${t("全部險種")}</option>${Object.keys(API.LINES).map((k) => `<option value="${k}" ${pf.line === k ? "selected" : ""}>${esc(U.lineName(k))}</option>`).join("")}</select>
          <div class="seg" role="group" aria-label="${t("自家或競品")}">${[["", "全部"], ["self", "自家"], ["rival", "競品"]].map(([k, label]) => `<button type="button" data-self="${k}" aria-pressed="${pf.self === k}">${t(label)}</button>`).join("")}</div>
        </div>
        <div id="pList"></div>
        <div class="cmp-bar"><span id="pPicked" class="small ink2"></span><a class="btn primary" id="pGo" href="#compare">${t("並排比較")}</a></div></section>`;
    // 公司選單：從全部商品取出公司
    API.listProducts({}).then((r) => {
      const cos = [...new Map(r.data.map((p) => [p.company_id, p.company_name])).entries()].sort((a, b) => (a[0] === "cardif" ? -1 : b[0] === "cardif" ? 1 : 0));
      v.querySelector("#pfCo").insertAdjacentHTML("beforeend", cos.map(([id, n]) => `<option value="${esc(id)}" ${pf.company === id ? "selected" : ""}>${esc(n)}</option>`).join(""));
    }).catch(() => {});
    v.querySelector("#pfCo").onchange = (e) => { pf.company = e.target.value; loadProducts(v); };
    v.querySelector("#pfLine").onchange = (e) => { pf.line = e.target.value; loadProducts(v); };
    v.querySelectorAll("[data-self]").forEach((b) => (b.onclick = () => { pf.self = b.dataset.self; v.querySelectorAll("[data-self]").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); loadProducts(v); }));
    loadProducts(v);
    updatePicked(v);
  };
  function updatePicked(v) {
    const go = v.querySelector("#pGo"), n = picked.length;
    v.querySelector("#pPicked").textContent = n ? t("已選 {n} 張（最多 4 張）", { n }) : t("勾選 2–4 張商品後可並排比較");
    go.href = compareHref(picked);
    go.classList.toggle("disabled", n < 2);
    go.setAttribute("aria-disabled", String(n < 2));
  }
  function loadProducts(v) {
    const el = v.querySelector("#pList");
    const q = {};
    if (pf.company) q.company = pf.company;
    if (pf.line) q.line = pf.line;
    if (pf.self) q.is_self = pf.self === "self";
    U.loadInto(el, async () => {
      const rows = (await API.listProducts(q)).data.slice().sort((a, b) => (isSelf(b) ? 1 : 0) - (isSelf(a) ? 1 : 0) || a.line.localeCompare(b.line));
      if (!rows.length) return `<div class="empty">${t("沒有符合條件的商品")}</div>`;
      return `<div class="tw"><table class="t"><thead><tr><th><span class="sr">${t("選取比較")}</span></th><th>${t("公司")}</th><th>${t("商品")}</th><th>${t("險種")}</th><th>${t("幣別")}</th><th>${t("通路")}</th><th>${t("上市日")}</th><th>${t("狀態")}</th></tr></thead><tbody>${rows.map((p) =>
        `<tr class="${isSelf(p) ? "self" : ""}"><td><input type="checkbox" data-pick="${esc(p.id)}" aria-label="${t("選取")} ${esc(p.name)}" ${picked.includes(p.id) ? "checked" : ""}></td>
          <td>${esc(p.company_name)} ${selfTag(p)}</td><td><a href="#product?id=${encodeURIComponent(p.id)}">${esc(p.name)}</a> ${mockTag(p)}</td><td>${U.lineChip(p.line)}</td><td>${esc(p.currency)}</td>
          <td>${esc((p.channels || []).map((c) => t(CHANNEL[c] || c)).join("、"))}</td><td class="tnum">${U.fmtDate(p.launch_date)}</td><td>${esc(t(STATUS[p.status] || p.status))}</td></tr>`).join("")}</tbody></table></div>`;
    }, (box) => box.querySelectorAll("[data-pick]").forEach((c) => (c.onchange = () => {
      if (c.checked) { pick(c.dataset.pick); if (picked.length === 4) box.querySelectorAll("[data-pick]").forEach((x) => (x.checked = picked.includes(x.dataset.pick))); }
      else picked.splice(picked.indexOf(c.dataset.pick), 1);
      updatePicked(v);
    })));
  }

  // ================= 商品詳細 =================
  R.ROUTES.product = (v) => {
    const id = R.param("id");
    v.innerHTML = `<div class="ph"><div><div class="eyebrow" id="pdCo">${t("商品詳細")}</div><h1 id="pdH">${t("商品")}</h1><div class="row" id="pdTags" style="margin-top:6px"></div></div>
      <div class="acts">${backBtn()}<button class="btn" type="button" id="pdPick" hidden>${t("加入比較")}</button><a class="btn primary" id="pdGo" href="#compare" hidden>${t("並排比較")}</a></div></div>
      <div class="grid g2"><section class="card"><div class="card-h"><h2>${t("最新規格")}</h2></div><div id="pdSpec"></div></section>
        <section class="card"><div class="card-h"><h2>${t("版本紀錄")}</h2></div><div id="pdVer"></div></section></div>
      <section class="card"><div class="card-h"><h2>${t("相關事件")}</h2></div><div id="pdEv"></div></section>`;
    loadProduct(v, id);
  };
  async function loadProduct(v, id) {
    const spec = v.querySelector("#pdSpec"), ver = v.querySelector("#pdVer"), evs = v.querySelector("#pdEv");
    [spec, ver, evs].forEach((el) => (el.innerHTML = U.loadingHTML()));
    let p;
    try {
      if (!id) throw { code: "bad_request", message: t("網址缺少商品 id") };
      p = (await API.getProduct(id)).data;
    } catch (err) {
      spec.innerHTML = U.errorHTML(err);
      spec.querySelector("[data-retry]").onclick = () => loadProduct(v, id);
      ver.innerHTML = evs.innerHTML = "";
      return;
    }
    if (!v.isConnected) return;
    v.querySelector("#pdCo").textContent = p.company_name;
    v.querySelector("#pdH").textContent = p.name;
    v.querySelector("#pdTags").innerHTML = `${U.lineChip(p.line)}<span class="chip">${esc(p.currency)}</span><span class="chip">${esc(t(STATUS[p.status] || p.status))}</span><span class="chip">${t("上市")} ${U.fmtDate(p.launch_date)}</span>${selfTag(p)}${mockTag(p)}`;
    const btn = v.querySelector("#pdPick"), go = v.querySelector("#pdGo");
    const sync = () => { btn.textContent = t(picked.includes(p.id) ? "已在比較清單" : "加入比較"); btn.disabled = picked.includes(p.id); go.hidden = picked.length < 2; go.href = compareHref(picked); go.textContent = t("並排比較（{n}）", { n: picked.length }); };
    btn.hidden = false;
    btn.onclick = () => { pick(p.id); R.toast(t("已加入比較清單（{n} 張）", { n: picked.length })); sync(); };
    sync();
    spec.innerHTML = p.latest_specs
      ? `<div class="tw"><table class="t"><tbody>${Object.entries(p.latest_specs).map(([k, val]) => `<tr><th scope="row">${esc(t(U.SPEC_LABEL[k] || k))}</th><td>${esc(U.specValue(val))}</td></tr>`).join("")}</tbody></table></div>`
      : `<div class="empty">${t("尚未建立規格")}</div>`;
    const vs = p.versions || [];
    ver.innerHTML = vs.length ? `<ol class="ver-list">${vs.slice().reverse().map((x, i, arr) => {
      const prev = arr[i + 1];
      return `<li><div class="row between"><b class="tnum">${U.fmtDate(x.captured_at)}</b>${mockTag(x)}</div>${x.doc_url ? `<a class="small" href="${esc(x.doc_url)}" target="_blank" rel="noopener noreferrer">${t("原始文件")}</a>` : ""}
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
    evs.innerHTML = (p.events || []).map((c) => U.renderEventCard(c, { compact: true, diff: true })).join("") || `<div class="empty">${t("沒有相關事件")}</div>`;
  }

  // ================= 並排比較 =================
  const DEFAULT_CMP = ["p_mtg_01", "r_cathay_mtg"];
  R.ROUTES.compare = (v) => {
    const fromUrl = (R.param("ids") || "").split(",").map((s) => s.trim()).filter(Boolean);
    const ids = fromUrl.length ? fromUrl : picked.length >= 2 ? picked.slice() : DEFAULT_CMP;
    v.innerHTML = `<div class="ph"><div><div class="eyebrow">${t("D・競品比較")}</div><h1>${t("並排比較")}</h1><p>${t("選 2–4 張商品，差異欄位整列標底色；下方是 AI 比較摘要。")}</p></div></div>
      <section class="card"><div class="row" id="cmpPicked"></div></section>
      <section class="card"><div class="card-h"><h2>${t("規格對照")}</h2><span class="note"><span class="sw" style="background:var(--warn-soft);border:1px solid var(--warn)"></span> ${t("有差異的欄位")}</span></div><div id="cmpTable"></div></section>
      <section class="card"><div class="card-h"><h2>${t("AI 比較摘要")}</h2></div><div id="cmpReport"></div></section>`;
    const go = (next) => { location.hash = compareHref(next).slice(1); };
    const table = v.querySelector("#cmpTable"), report = v.querySelector("#cmpReport");
    report.innerHTML = U.loadingHTML();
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
      try { r = (await API.compare(ids)).data; } catch (e) { report.innerHTML = ""; throw e; }
      const ps = r.products;
      report.innerHTML = U.renderAiReport({ content_md: r.report_md, confidence: r.confidence, generated_at: r.generated_at, is_mock: r.is_mock });
      const diff = new Set(r.differing_fields);
      if (!r.fields.length) return `<div class="empty">${t("這幾張商品都還沒有規格資料")}</div>`;
      const head = `<tr><th scope="col">${t("欄位")}</th>${ps.map((p) => `<th scope="col" class="${isSelf(p) ? "self-col" : ""}">${prodLink(p)} ${selfTag(p)}</th>`).join("")}</tr>`;
      const meta = [["公司", (p) => p.company_name], ["險種", (p) => U.lineName(p.line)], ["幣別", (p) => p.currency]]
        .map(([label, f]) => `<tr><th scope="row">${t(label)}</th>${ps.map((p) => `<td>${esc(f(p))}</td>`).join("")}</tr>`).join("");
      const rows = r.fields.map((k) => `<tr class="${diff.has(k) ? "diff-row" : ""}"><th scope="row">${esc(t(U.SPEC_LABEL[k] || k))}${diff.has(k) ? `<span class="sr">${t("（有差異）")}</span>` : ""}</th>${ps.map((p) => `<td>${esc(U.specValue((p.latest_specs || {})[k]))}</td>`).join("")}</tr>`).join("");
      return `<div class="tw"><table class="t cmp-t"><thead>${head}</thead><tbody>${meta}${rows}</tbody></table></div><p class="note" style="margin-top:6px">${t("共 {n} 個欄位，{d} 個有差異", { n: r.fields.length, d: r.differing_fields.length })}</p>`;
    });
  };
})();
