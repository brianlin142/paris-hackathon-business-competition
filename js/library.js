/*
 * js/library.js － 資料庫（#library）：公司內部檔案。目前全部是模擬資料（mock_data/build_library.py 產生）。
 * 模擬內容只放在這一頁，不進研究助理、@AI 用的資料，避免和真實市場資料混在一起。
 */
(function () {
  const R = window.R, esc = R.esc;
  const T = (s, v) => window.I18N.t(s, v);
  const FILES = window.LIBRARY_FILES || [];
  const ICON = { xlsx: "📊", docx: "📄", csv: "🧾" };
  const FOLDERS = [["sales", "銷售與通路"], ["customers", "客戶與行銷"], ["product", "商品開發"], ["actuarial", "精算與投資"], ["admin", "經營管理與法遵"]];
  const folderName = (id) => (FOLDERS.find((x) => x[0] === id) || [])[1] || "";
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
    v.innerHTML = `<a class="btn ghost back lib-back" href="#library?folder=${f.folder}">← ${T(folderName(f.folder))}</a>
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

  const rowsHTML = (rows, showFolder) => rows.map((f) => `<a class="lib-row" href="${R.library.link(f.id)}"><span class="lib-ic" aria-hidden="true">${R.library.icon(f)}</span><span class="lib-main"><b>${esc(T(f.name))}</b><span>${esc(T(f.desc))}</span></span><span class="lib-side"><span>${esc(T(showFolder ? folderName(f.folder) : f.dept))}</span><span>${esc(f.updated)}</span></span></a>`).join("");

  // 資料夾裡的檔案
  function drawFolder(v, id) {
    v.innerHTML = `<a class="btn ghost back lib-back" href="#library">← ${T("資料庫")}</a>
      <div class="ph"><div><h1>📁 ${esc(T(folderName(id)))}</h1></div></div>
      <section class="card lib-list">${rowsHTML(FILES.filter((f) => f.folder === id), false)}</section>`;
  }

  // 首頁：資料夾；有輸入搜尋時改列出符合的檔案（跨資料夾）
  function drawHome(v) {
    v.innerHTML = `<div class="ph"><div><h1>${T("資料庫")}</h1></div></div>
      <p class="lib-note">${R.simTag(false)} ${T("公司內部檔案。目前全部是模擬資料，僅供展示。")}</p>
      <div class="lib-filter"><label class="sr" for="libQ">${T("搜尋檔案")}</label><input type="search" id="libQ" placeholder="${T("搜尋檔案")}"></div>
      <div id="libBody"></div>`;
    const q = R.$("#libQ", v), body = R.$("#libBody", v);
    const draw = () => {
      const s = q.value.trim().toLowerCase();
      if (!s) {
        body.innerHTML = `<div class="lib-folders">${FOLDERS.map(([id, name]) => `<a class="lib-folder" href="#library?folder=${id}"><span class="lib-ic" aria-hidden="true">📁</span><span class="lib-main"><b>${esc(T(name))}</b><span>${T("{n} 個檔案", { n: FILES.filter((f) => f.folder === id).length })}</span></span></a>`).join("")}</div>`;
        return;
      }
      const rows = FILES.filter((f) => [f.name, T(f.name), f.desc, T(f.desc), ...f.keywords].some((x) => x.toLowerCase().includes(s)));
      body.innerHTML = `<section class="card lib-list">${rowsHTML(rows, true) || `<div class="empty">${T("找不到符合的檔案。")}</div>`}</section>`;
    };
    q.oninput = draw;
    draw();
  }

  R.ROUTES.library = (v) => {
    const f = get(R.param("file"));
    if (f) { R.audit("開啟內部檔案", f.name); drawFile(v, f); }
    else if (folderName(R.param("folder"))) drawFolder(v, R.param("folder"));
    else drawHome(v);
  };
})();
