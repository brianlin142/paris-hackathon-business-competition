/*
 * js/library.js － 資料庫（#library）：公司內部檔案。目前全部是模擬資料（mock_data/build_library.py 產生）。
 * 模擬內容只放在這一頁，不進研究助理、@AI 用的資料，避免和真實市場資料混在一起。
 */
(function () {
  const R = window.R, esc = R.esc;
  const T = (s, v) => window.I18N.t(s, v);
  const FILES = window.LIBRARY_FILES || [];
  const ICON = { xlsx: "📊", xls: "📊", docx: "📄", doc: "📄", csv: "🧾", pdf: "📕", pptx: "📑", ppt: "📑" };
  const FOLDERS = [["sales", "銷售與通路"], ["customers", "客戶與行銷"], ["product", "商品開發"], ["actuarial", "精算與投資"], ["admin", "經營管理與法遵"]];
  const folderName = (id) => (FOLDERS.find((x) => x[0] === id) || [])[1] || "";
  const size = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

  // ---------- 使用者上傳的檔案（存在本機，登入伺服器帳號時會透過 api/sync.js 同步給團隊） ----------
  const UP_KEY = "radar-library-uploads-v1";
  const MAX_UPLOAD = 8 * 1024 * 1024; // 8MB：本機 localStorage 容量有限，超過就不給上傳
  const loadUploads = () => { try { return JSON.parse(localStorage.getItem(UP_KEY) || "[]"); } catch (e) { return []; } };
  const saveUploads = (arr) => { try { localStorage.setItem(UP_KEY, JSON.stringify(arr)); return true; } catch (e) { R.toast(T("瀏覽器儲存空間不足，無法儲存這個檔案")); return false; } };
  const myId = () => (R.me ? R.me().id : null);
  const isManager = () => !!(R.collab && R.collab.isManager());
  const canDeleteFile = (f) => !!(f.b64 && f.by && (f.by === myId() || isManager()));
  // 刪除過的項目不會整個移除（同步機制沒有刪除，只有「後寫的贏」），改成寫入一筆只剩 id 的墓碑標記，同步給團隊後大家都會濾掉
  const activeUploads = () => loadUploads().filter((u) => !u.deleted);
  const allFiles = () => FILES.concat(activeUploads());
  const get = (id) => allFiles().find((f) => f.id === id);
  const fileToDataURL = (file) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(file); });

  async function buildUploadRecord(file, folder) {
    const ext = (file.name.split(".").pop() || "").toLowerCase();
    const dataURL = await fileToDataURL(file);
    const rec = { id: "up_" + R.uid(), by: myId(), name: file.name, folder, dept: (R.me && R.me().name) || T("使用者上傳"), desc: T("使用者上傳的檔案"), updated: R.now().slice(0, 10), size: file.size, type: ext, keywords: [], b64: dataURL };
    try {
      if (ext === "csv") {
        const rows = (await file.text()).split(/\r?\n/).filter((l) => l.length).map((l) => l.split(","));
        if (rows.length) rec.sheets = [{ name: "Sheet1", rows }];
      } else if (ext === "xlsx" || ext === "xls") {
        await R.loadScript(R.LIB.xlsx);
        const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
        rec.sheets = wb.SheetNames.map((n) => ({ name: n, rows: XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: "" }) })).filter((s) => s.rows.length);
      }
    } catch (e) { /* 解析失敗就不提供預覽，仍可下載 */ }
    return rec;
  }

  function deleteUpload(id) {
    const list = loadUploads(), i = list.findIndex((u) => u.id === id);
    if (i < 0) return;
    const name = list[i].name;
    list[i] = { id, deleted: true, by: list[i].by, folder: list[i].folder, name };   // 墓碑：只留同步比對需要的欄位，內容與預覽都清掉
    saveUploads(list);
    R.audit("刪除內部檔案", name);
    window.dispatchEvent(new CustomEvent("syncdirty"));
  }

  R.library = {
    get,
    link: (id) => `#library?file=${encodeURIComponent(id)}`,
    icon: (f) => ICON[f.type] || "📁",
  };

  // ---------- 頁面 ----------
  const table = (rows) => `<table><thead><tr>${rows[0].map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${rows.slice(1).map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;

  function drawFile(v, f) {
    const sheets = f.sheets || [];
    const canDelete = canDeleteFile(f);
    v.innerHTML = `<a class="btn ghost back lib-back" href="#library?folder=${f.folder}">← ${T(folderName(f.folder))}</a>
      <div class="ph"><div><h1 class="lib-title">${R.library.icon(f)} ${esc(T(f.name))}</h1></div>
        <div class="acts"><a class="btn primary" href="${downloadHref(f)}" download="${esc(f.name)}">${T("下載")}</a>${canDelete ? `<button class="btn ghost" id="libDel">${T("刪除")}</button>` : ""}</div></div>
      <p class="lib-meta">${R.simTag(!!f.b64)}<span>${esc(T(f.dept))}</span><span>${T("更新於 {d}", { d: f.updated })}</span><span>${size(f.size)}</span></p>
      <section class="card">${sheets.length > 1 ? `<div class="lib-tabs" role="group">${sheets.map((s, i) => `<button type="button" class="chip btnlike" data-sheet="${i}" aria-pressed="${i === 0}">${esc(T(s.name))}</button>`).join("")}</div>` : ""}<div class="md lib-preview" id="libPreview"></div></section>`;
    if (canDelete) R.$("#libDel", v).onclick = () => { if (!confirm(T("確定要刪除「{n}」？團隊其他人也會看不到這個檔案。", { n: f.name }))) return; deleteUpload(f.id); location.hash = "library?folder=" + f.folder; };
    const out = R.$("#libPreview", v);
    if (f.doc) { out.innerHTML = R.md(f.doc); return; }
    if (f.type === "pdf") { out.innerHTML = `<iframe class="lib-pdf" src="${downloadHref(f)}" title="${esc(T(f.name))}"></iframe>`; return; }
    if (!sheets.length) { out.innerHTML = `<div class="empty">${T("這個檔案類型不支援預覽，請下載查看。")}</div>`; return; }
    out.innerHTML = table(sheets[0].rows);
    R.$$("[data-sheet]", v).forEach((b) => (b.onclick = () => {
      out.innerHTML = table(sheets[+b.dataset.sheet].rows);
      R.$$("[data-sheet]", v).forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    }));
  }

  const downloadHref = (f) => f.b64 || ("assets/library/" + encodeURIComponent(f.name));
  // 下載按鈕固定在同一欄：刪除鍵不管顯不顯示都佔同樣的位置（看不到的用 visibility:hidden，不是整個拿掉），下載鍵才不會跳位置
  const rowsHTML = (rows, showFolder) => rows.map((f) => {
    const canDel = canDeleteFile(f);
    return `<div class="lib-row-wrap">
      <a class="lib-row" href="${R.library.link(f.id)}"><span class="lib-ic" aria-hidden="true">${R.library.icon(f)}</span><span class="lib-main"><b>${esc(T(f.name))}</b><span>${esc(T(f.desc))}</span></span><span class="lib-side"><span>${esc(T(showFolder ? folderName(f.folder) : f.dept))}</span><span>${esc(f.updated)}</span><span>${size(f.size)}</span></span></a>
      <div class="lib-acts">
        <button type="button" class="btn ghost sm"${canDel ? ` data-del="${f.id}"` : ' tabindex="-1" aria-hidden="true" style="visibility:hidden"'} aria-label="${T("刪除")}" title="${T("刪除")}">✕</button>
        <a class="btn ghost sm" href="${downloadHref(f)}" download="${esc(f.name)}" aria-label="${T("下載")}" title="${T("下載")}" onclick="event.stopPropagation()">⬇</a>
      </div>
    </div>`;
  }).join("");
  // 刪除按鈕要在每次重畫清單內容後重新綁定；onDone 是刪除成功後要怎麼重畫
  const wireDel = (root, onDone) => R.$$("[data-del]", root).forEach((b) => (b.onclick = () => {
    const f = get(b.dataset.del);
    if (!f || !confirm(T("確定要刪除「{n}」？團隊其他人也會看不到這個檔案。", { n: f.name }))) return;
    deleteUpload(f.id); onDone();
  }));

  // 資料夾裡的檔案
  function drawFolder(v, id) {
    const draw = () => { const el = R.$("#libList", v); el.innerHTML = rowsHTML(allFiles().filter((f) => f.folder === id), false); wireDel(el, draw); };
    v.innerHTML = `<a class="btn ghost back lib-back" href="#library">← ${T("資料庫")}</a>
      <div class="ph"><div><h1>📁 ${esc(T(folderName(id)))}</h1></div>
        <div class="acts"><label class="btn primary" for="libUp">${T("上傳檔案")}</label><input id="libUp" type="file" multiple hidden accept=".xlsx,.xls,.csv,.docx,.doc,.pdf,.pptx,.ppt"></div></div>
      <section class="card lib-list" id="libList"></section>`;
    draw();
    R.$("#libUp", v).onchange = async (e) => {
      const files = Array.from(e.target.files || []); e.target.value = "";
      for (const file of files) {
        if (file.size > MAX_UPLOAD) { R.toast(T("「{n}」超過 8MB，無法上傳", { n: file.name })); continue; }
        const rec = await buildUploadRecord(file, id);
        const list = loadUploads(); list.unshift(rec);
        if (!saveUploads(list)) continue;
        R.audit("上傳內部檔案", file.name);
        window.dispatchEvent(new CustomEvent("syncdirty"));
      }
      if (files.length) { R.toast(T("已上傳")); draw(); }
    };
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
        const files = allFiles();
        body.innerHTML = `<div class="lib-folders">${FOLDERS.map(([id, name]) => `<a class="lib-folder" href="#library?folder=${id}"><span class="lib-ic" aria-hidden="true">📁</span><span class="lib-main"><b>${esc(T(name))}</b><span>${T("{n} 個檔案", { n: files.filter((f) => f.folder === id).length })}</span></span></a>`).join("")}</div>`;
        return;
      }
      const rows = allFiles().filter((f) => [f.name, T(f.name), f.desc, T(f.desc), ...f.keywords].some((x) => x.toLowerCase().includes(s)));
      body.innerHTML = `<section class="card lib-list">${rowsHTML(rows, true) || `<div class="empty">${T("找不到符合的檔案。")}</div>`}</section>`;
      wireDel(body, draw);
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
  // 別人上傳的檔案同步進來時，如果正在看資料庫頁就重畫
  window.addEventListener("syncchange", (e) => { if (R.current() === "library" && (e.detail || []).includes("library_uploads")) R.ROUTES.library(document.getElementById("view")); });
})();
