/*
 * js/library.js － 檔案（#library，原名「資料庫」）：公司內部檔案。目前全部是模擬資料（mock_data/build_library.py 產生）。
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

  // ---------- 使用者上傳的檔案 ----------
  // 伺服器帳號模式：檔案本體傳到雲端（js/files.js），紀錄只存中繼資料、網址和小預覽，經 api/sync.js 同步給團隊（README R12）
  // 本機模式：檔案轉成 data URL 存在這個瀏覽器（radar-library-uploads-v1），維持原本行為
  const UP_KEY = "radar-library-uploads-v1";
  const server = () => !!(R.sync && R.sync.enabled());
  const MAX_UPLOAD = () => (server() ? (R.files ? R.files.MAX : 10 * 1024 * 1024) : 8 * 1024 * 1024); // 本機模式 8MB：localStorage 容量有限
  const PREVIEW = { sheets: 5, rows: 200, cols: 30, chars: 150000 };   // 預覽上限（工程預設）：太大就不存預覽，只能下載
  const loadUploads = () => { try { return JSON.parse(localStorage.getItem(UP_KEY) || "[]"); } catch (e) { return []; } };
  const saveUploads = (arr) => { try { localStorage.setItem(UP_KEY, JSON.stringify(arr)); return true; } catch (e) { R.toast(T("瀏覽器儲存空間不足，無法儲存這個檔案")); return false; } };
  const myId = () => (R.me ? R.me().id : null);
  const isManager = () => !!(R.collab && R.collab.isManager());
  const uploaded = (f) => !!(f.by && (f.b64 || f.url || f.legacy || f.path));   // 使用者上傳的（不是內建的模擬檔案）
  const canDeleteFile = (f) => uploaded(f) && (f.by === myId() || isManager());
  // 刪除過的項目不會整個移除（同步機制沒有刪除，只有「後寫的贏」），改成寫入一筆只剩 id 的墓碑標記，同步給團隊後大家都會濾掉
  const activeUploads = () => loadUploads().filter((u) => !u.deleted);
  const allFiles = () => FILES.concat(activeUploads());
  const get = (id) => allFiles().find((f) => f.id === id);
  const fileToDataURL = (file) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(file); });

  const capSheets = (sheets) => {
    const out = sheets.slice(0, PREVIEW.sheets).map((sh) => ({ name: sh.name, rows: sh.rows.slice(0, PREVIEW.rows).map((r) => r.slice(0, PREVIEW.cols)) }));
    return JSON.stringify(out).length <= PREVIEW.chars ? out : undefined;
  };
  async function buildUploadRecord(file, folder) {
    const ext = (file.name.split(".").pop() || "").toLowerCase();
    const rec = { id: "up_" + R.uid(), by: myId(), name: file.name, folder, dept: (R.me && R.me().name) || T("使用者上傳"), desc: T("使用者上傳的檔案"), updated: R.now().slice(0, 10), size: file.size, type: ext, keywords: [] };
    if (server()) { const m = await R.files.upload(file, { scope: "library", id: rec.id }); Object.assign(rec, { url: m.url, path: m.path }); }
    else rec.b64 = await fileToDataURL(file);
    try {
      if (ext === "csv") {
        const rows = (await file.text()).split(/\r?\n/).filter((l) => l.length).map((l) => l.split(","));
        if (rows.length) rec.sheets = [{ name: "Sheet1", rows }];
      } else if (ext === "xlsx" || ext === "xls") {
        await R.loadScript(R.LIB.xlsx);
        const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
        rec.sheets = wb.SheetNames.map((n) => ({ name: n, rows: XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: "" }) })).filter((s) => s.rows.length);
      }
      if (rec.sheets && server()) { rec.sheets = capSheets(rec.sheets); if (!rec.sheets) delete rec.sheets; }
    } catch (e) { /* 解析失敗就不提供預覽，仍可下載 */ }
    return rec;
  }

  async function deleteUpload(id) {
    const list = loadUploads(), i = list.findIndex((u) => u.id === id);
    if (i < 0) return;
    const name = list[i].name;
    if (server() && (list[i].url || list[i].path)) {   // 雲端的檔案本體一起刪；伺服器還沒有這筆紀錄（404）時只寫墓碑
      try { await R.files.remove(id); } catch (e) { if (e.status !== 404) { R.toast(e.message); return; } }
    }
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
        <div class="acts">${downloadHref(f) ? `<a class="btn primary" href="${esc(downloadHref(f))}" download="${esc(f.name)}" target="_blank" rel="noopener">${T("下載")}</a>` : ""}${canDelete ? `<button class="btn ghost" id="libDel">${T("刪除")}</button>` : ""}</div></div>
      <p class="lib-meta">${R.simTag(uploaded(f))}<span>${esc(T(f.dept))}</span><span>${T("更新於 {d}", { d: f.updated })}</span><span>${size(f.size)}</span></p>
      <section class="card">${sheets.length > 1 ? `<div class="lib-tabs" role="group">${sheets.map((s, i) => `<button type="button" class="chip btnlike" data-sheet="${i}" aria-pressed="${i === 0}">${esc(T(s.name))}</button>`).join("")}</div>` : ""}<div class="md lib-preview" id="libPreview"></div></section>`;
    if (canDelete) R.$("#libDel", v).onclick = async () => { if (!confirm(T("確定要刪除「{n}」？團隊其他人也會看不到這個檔案。", { n: f.name }))) return; await deleteUpload(f.id); location.hash = "library?folder=" + f.folder; };
    const out = R.$("#libPreview", v);
    if (f.doc) { out.innerHTML = R.md(f.doc); return; }
    if (!downloadHref(f)) { out.innerHTML = `<div class="empty">${T("這個檔案是舊版存在上傳者電腦裡的，還沒搬到雲端。請上傳者用伺服器帳號重新登入一次，就會自動搬過去。")}</div>`; return; }
    if (f.type === "pdf") { out.innerHTML = `<iframe class="lib-pdf" src="${downloadHref(f)}" title="${esc(T(f.name))}"></iframe>`; return; }
    if (!sheets.length) { out.innerHTML = `<div class="empty">${T("這個檔案類型不支援預覽，請下載查看。")}</div>`; return; }
    out.innerHTML = table(sheets[0].rows);
    R.$$("[data-sheet]", v).forEach((b) => (b.onclick = () => {
      out.innerHTML = table(sheets[+b.dataset.sheet].rows);
      R.$$("[data-sheet]", v).forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    }));
  }

  const downloadHref = (f) => f.url || f.b64 || (uploaded(f) ? "" : "assets/library/" + encodeURIComponent(f.name));
  // 下載按鈕固定在同一欄：刪除鍵不管顯不顯示都佔同樣的位置（看不到的用 visibility:hidden，不是整個拿掉），下載鍵才不會跳位置
  const rowsHTML = (rows, showFolder) => rows.map((f) => {
    const canDel = canDeleteFile(f);
    return `<div class="lib-row-wrap">
      <a class="lib-row" href="${R.library.link(f.id)}"><span class="lib-ic" aria-hidden="true">${R.library.icon(f)}</span><span class="lib-main"><b>${esc(T(f.name))}</b><span>${esc(T(f.desc))}</span></span><span class="lib-side"><span>${esc(T(showFolder ? folderName(f.folder) : f.dept))}</span><span>${esc(f.updated)}</span><span>${size(f.size)}</span></span></a>
      <div class="lib-acts">
        <button type="button" class="btn ghost sm"${canDel ? ` data-del="${f.id}"` : ' tabindex="-1" aria-hidden="true" style="visibility:hidden"'} aria-label="${T("刪除")}" title="${T("刪除")}">✕</button>
        ${downloadHref(f) ? `<a class="btn ghost sm" href="${esc(downloadHref(f))}" download="${esc(f.name)}" target="_blank" rel="noopener" aria-label="${T("下載")}" title="${T("下載")}" onclick="event.stopPropagation()">⬇</a>` : `<span class="btn ghost sm" aria-hidden="true" style="visibility:hidden">⬇</span>`}
      </div>
    </div>`;
  }).join("");
  // 刪除按鈕要在每次重畫清單內容後重新綁定；onDone 是刪除成功後要怎麼重畫
  const wireDel = (root, onDone) => R.$$("[data-del]", root).forEach((b) => (b.onclick = async () => {
    const f = get(b.dataset.del);
    if (!f || !confirm(T("確定要刪除「{n}」？團隊其他人也會看不到這個檔案。", { n: f.name }))) return;
    await deleteUpload(f.id); onDone();
  }));

  // 資料夾裡的檔案
  function drawFolder(v, id) {
    const draw = () => { const el = R.$("#libList", v); el.innerHTML = rowsHTML(allFiles().filter((f) => f.folder === id), false); wireDel(el, draw); };
    const noStore = server() && R.files && R.files.notConfigured();   // 伺服器帳號模式但檔案儲存還沒設定（README R5：其他功能照常）
    v.innerHTML = `<a class="btn ghost back lib-back" href="#library">← ${T("檔案")}</a>
      <div class="ph"><div><h1>📁 ${esc(T(folderName(id)))}</h1></div>
        <div class="acts">${noStore ? `<span class="btn" aria-disabled="true" title="${T("請管理員在 Vercel 開啟 Blob 檔案儲存")}">${T("檔案儲存還沒設定")}</span>` : `<label class="btn primary" for="libUp">${T("上傳檔案")}</label><input id="libUp" type="file" multiple hidden accept=".xlsx,.xls,.csv,.docx,.doc,.pdf,.pptx,.ppt">`}</div></div>
      <section class="card lib-list" id="libList"></section>`;
    draw();
    const up = R.$("#libUp", v); if (!up) return;
    up.onchange = async (e) => {
      const files = Array.from(e.target.files || []); e.target.value = "";
      for (const file of files) {
        if (file.size > MAX_UPLOAD()) { R.toast(T("「{n}」超過 {m}MB，無法上傳", { n: file.name, m: Math.round(MAX_UPLOAD() / 1048576) })); continue; }
        let rec; try { rec = await buildUploadRecord(file, id); } catch (x) { R.toast(x.message || T("上傳失敗，請再試一次")); continue; }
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
    v.innerHTML = `<div class="ph"><div><h1>${T("檔案")}</h1></div></div>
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
  // 別人上傳的檔案同步進來、或檔案儲存的狀態查到時，如果正在看「檔案」頁就重畫
  const redraw = () => { if (R.current() === "library") R.ROUTES.library(document.getElementById("view")); };
  window.addEventListener("syncchange", (e) => { if ((e.detail || []).includes("library_uploads")) redraw(); });
  window.addEventListener("filestatus", redraw);
})();
