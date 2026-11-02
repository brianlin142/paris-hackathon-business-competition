/*
 * js/library.js － 資料庫（#library）：公司內部檔案。目前全部是模擬資料（mock_data/build_library.py 產生）。
 * 模擬內容只放在這一頁，不進研究助理、@AI 用的資料，避免和真實市場資料混在一起。
 *
 * R.library.suggest()：任務指派後，建議負責人可能要調閱的檔案（js/collab.js 的任務視窗）。
 * AI 只看檔案清單與說明，不看檔案內容；沒連上 AI 時改用關鍵字比對。
 */
(function () {
  const R = window.R, esc = R.esc;
  const T = (s, v) => window.I18N.t(s, v);
  const FILES = window.LIBRARY_FILES || [];
  const ICON = { xlsx: "📊", docx: "📄", csv: "🧾" };
  const MAX_SUGGEST = 3;
  const get = (id) => FILES.find((f) => f.id === id);
  const size = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

  // 沒有 AI 時：關鍵字有命中才列，同部門的排前面
  const match = (text, role) => FILES
    .map((f) => { const hits = f.keywords.filter((k) => text.toLowerCase().includes(k.toLowerCase())).length; return { id: f.id, why: "", score: hits ? hits * 2 + (f.roles.includes(role) ? 1 : 0) : 0 }; })
    .filter((x) => x.score).sort((a, b) => b.score - a.score).slice(0, MAX_SUGGEST).map(({ id, why }) => ({ id, why }));

  R.library = {
    get,
    link: (id) => `#library?file=${encodeURIComponent(id)}`,
    icon: (f) => ICON[f.type] || "📁",
    async suggest({ title, desc, role, roleName }) {
      const text = `${title}\n${desc || ""}`, rule = match(text, role);
      try {
        const r = await R.AI.run({ feature: "任務資料建議", json: true, tier: "quick", cache: false, demo: { files: rule }, prompt: `同事被指派了一個任務，請從公司資料庫挑出他最可能要調閱的檔案。只輸出 JSON：{"files":[{"id":"檔案編號","why":"理由，12 字內"}]}
規則：最多 ${MAX_SUGGEST} 個，最重要的排前面；真的用得上才列，沒有就回 {"files":[]}；只能用下面的編號。

負責人角色：${roleName}
任務：${text}

檔案（編號｜檔名｜部門｜內容）：
${FILES.map((f) => `${f.id}｜${f.name}｜${f.dept}｜${f.desc}`).join("\n")}` });
        const list = r.data && Array.isArray(r.data.files) ? r.data.files : [];
        const files = list.filter((x, i) => x && get(x.id) && list.findIndex((y) => y && y.id === x.id) === i).slice(0, MAX_SUGGEST).map((x) => ({ id: x.id, why: String(x.why || "").slice(0, 20) }));
        return { files, live: !r.demo };
      } catch (e) { return { files: rule, live: false }; }
    },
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
