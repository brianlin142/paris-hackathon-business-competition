/*
 * js/library.js － 資料庫（#library）：公司內部檔案。目前全部是模擬資料（mock_data/build_library.py 產生）。
 * 模擬內容只放在這一頁，不進研究助理、@AI 用的資料，避免和真實市場資料混在一起。
 */
(function () {
  const R = window.R, esc = R.esc;
  const T = (s, v) => window.I18N.t(s, v);
  const FILES = window.LIBRARY_FILES || [];
  const ICON = { xlsx: "📊", docx: "📄", csv: "🧾" };
  const get = (id) => FILES.find((f) => f.id === id);
  const size = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

  R.library = {
    get,
    link: (id) => `#library?file=${encodeURIComponent(id)}`,
    icon: (f) => ICON[f.type] || "📁",
  };

  // ---------- 頁面 ----------
  const table = (rows) => `<table><thead><tr>${rows[0].map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${rows.slice(1).map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;

  function drawFile(v, f) {
    const sheets = f.sheets || [];
    v.innerHTML = `<a class="btn ghost back lib-back" href="#library">← ${T("資料庫")}</a>
      <div class="ph"><div><h1 class="lib-title">${R.library.icon(f)} ${esc(T(f.name))}</h1></div>
        <div class="acts"><a class="btn primary" href="assets/library/${encodeURIComponent(f.name)}" download="${esc(f.name)}">${T("下載")}</a></div></div>
      <p class="lib-meta">${R.simTag(false)}<span>${esc(T(f.dept))}</span><span>${T("更新於 {d}", { d: f.updated })}</span><span>${size(f.size)}</span></p>
      <section class="card">${sheets.length > 1 ? `<div class="lib-tabs" role="group">${sheets.map((s, i) => `<button type="button" class="chip btnlike" data-sheet="${i}" aria-pressed="${i === 0}">${esc(T(s.name))}</button>`).join("")}</div>` : ""}<div class="md lib-preview" id="libPreview"></div></section>`;
    const out = R.$("#libPreview", v);
    if (f.doc) { out.innerHTML = R.md(f.doc); return; }
    out.innerHTML = table(sheets[0].rows);
    R.$$("[data-sheet]", v).forEach((b) => (b.onclick = () => {
      out.innerHTML = table(sheets[+b.dataset.sheet].rows);
      R.$$("[data-sheet]", v).forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    }));
  }

  function drawList(v) {
    const depts = [...new Set(FILES.map((f) => f.dept))];
    v.innerHTML = `<div class="ph"><div><h1>${T("資料庫")}</h1></div></div>
      <p class="lib-note">${R.simTag(false)} ${T("公司內部檔案。目前全部是模擬資料，僅供展示。")}</p>
      <div class="lib-filter"><label class="sr" for="libQ">${T("搜尋檔案")}</label><input type="search" id="libQ" placeholder="${T("搜尋檔案")}">
        <label class="sr" for="libDept">${T("部門")}</label><select id="libDept"><option value="">${T("全部部門")}</option>${depts.map((d) => `<option value="${esc(d)}">${esc(T(d))}</option>`).join("")}</select></div>
      <section class="card lib-list" id="libList"></section>`;
    const q = R.$("#libQ", v), dept = R.$("#libDept", v), list = R.$("#libList", v);
    const draw = () => {
      const s = q.value.trim().toLowerCase();
      const rows = FILES.filter((f) => (!dept.value || f.dept === dept.value) && (!s || [f.name, T(f.name), f.desc, T(f.desc), ...f.keywords].some((x) => x.toLowerCase().includes(s))));
      list.innerHTML = rows.map((f) => `<a class="lib-row" href="${R.library.link(f.id)}"><span class="lib-ic" aria-hidden="true">${R.library.icon(f)}</span><span class="lib-main"><b>${esc(T(f.name))}</b><span>${esc(T(f.desc))}</span></span><span class="lib-side"><span>${esc(T(f.dept))}</span><span>${esc(f.updated)}</span></span></a>`).join("") || `<div class="empty">${T("找不到符合的檔案。")}</div>`;
    };
    q.oninput = draw; dept.onchange = draw;
    draw();
  }

  R.ROUTES.library = (v) => {
    const f = get(R.param("file"));
    if (f) { R.audit("開啟內部檔案", f.name); drawFile(v, f); } else drawList(v);
  };
})();
