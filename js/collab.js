/*
 * js/collab.js － 團隊協作（#collab）：左邊任務、右邊聊天室，加上團隊成員管理
 *
 * 資料層 R.collab：所有讀寫都集中在這裡，之後接後端只要把這一層換成呼叫 API（見後端交接文件「給後端的需求」）。
 *   文字資料在 localStorage（radar-collab-v1，當快取），檔案在 IndexedDB（radar-files，只在傳送者的電腦）。
 *   登入伺服器帳號時，js/sync.js 會把聊天、任務、成員同步給團隊（私訊只有雙方、任務只有指派人與被指派的人看得到）；
 *   本機模式下同一台電腦換帳號登入可以互相看到，開兩個分頁也會即時同步（storage 事件）。
 * 權限：主管＝登入帳號的部門角色是「主管」（exec）；只有主管能指派任務、新增或移除成員。
 */
(function () {
  const R = window.R, D = R.D, esc = R.esc;
  const t = (s, vars) => window.I18N.t(s, vars);
  const KEY = "radar-collab-v1";
  const MAX_FILE = 10 * 1024 * 1024;
  const ACCEPT = ".pdf,.doc,.docx,.xls,.xlsx,.csv,.ppt,.pptx,.txt,.png,.jpg,.jpeg";

  // ================= 資料層 =================
  const blank = () => ({ tasks: [], msgs: [], reads: {}, members: { added: [], removed: [] } });
  const load = () => { try { return Object.assign(blank(), JSON.parse(localStorage.getItem(KEY) || "null") || {}); } catch (e) { return blank(); } };
  const store = (db) => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { R.toast(t("瀏覽器儲存空間已滿，無法儲存")); } };
  const change = (fn) => { const db = load(); const out = fn(db); store(db); window.dispatchEvent(new CustomEvent("collabchange")); return out; };
  const nowIso = () => new Date().toISOString();
  const uid = () => (R.session ? R.session.uid : null);
  const nm = (id) => R.user(id).name;

  // ---------- 成員：示範帳號（D.TEAM）＋主管新增的－主管移除的；新增的成員會出現在登入名單 ----------
  const BASE_TEAM = D.TEAM.slice();
  const syncTeam = () => {
    const m = load().members;
    const list = BASE_TEAM.concat(m.added.map((a) => ({ id: a.id, name: a.name, role: (window.ROLE_CONFIG[a.role] || {}).name || a.role }))).filter((x) => !m.removed.includes(x.id));
    D.TEAM.splice(0, D.TEAM.length, ...list);
  };
  syncTeam();

  // ---------- 檔案：IndexedDB ----------
  let dbp = null;
  const idb = () => dbp || (dbp = new Promise((res, rej) => {
    try {
      const r = indexedDB.open("radar-files", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("files", { keyPath: "id" });
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    } catch (e) { rej(e); }
  }));
  const putFile = async (file) => {
    if (file.size > MAX_FILE) throw new Error(t("「{n}」超過 10MB，請壓縮後再上傳", { n: file.name }));
    const db = await idb(), meta = { id: "f_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: file.name, type: file.type, size: file.size };
    await new Promise((res, rej) => { const tx = db.transaction("files", "readwrite"); tx.objectStore("files").put(Object.assign({ blob: file }, meta)); tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
    return meta;
  };
  const getFile = async (id) => { const db = await idb(); return new Promise((res, rej) => { const r = db.transaction("files").objectStore("files").get(id); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); };

  // ---------- 對話：全體群組 all、私人對話 dm:a|b ----------
  const dmId = (a, b) => "dm:" + [a, b].sort().join("|");
  const sysMsg = (db, conv, from, text, task) => db.msgs.push({ id: "m_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), conv, from, at: nowIso(), text, files: [], sys: true, task });

  R.collab = {
    _syncTeam: syncTeam,   // js/sync.js 合併別人新增或移除的成員後呼叫
    isManager: (id = uid()) => !!id && R.acct.profile(id).role === "exec",
    members: () => D.TEAM.map((m) => ({ id: m.id, name: nm(m.id), roleName: R.acct.profile(m.id).roleName, email: R.acct.profile(m.id).email, manager: R.collab.isManager(m.id) })),
    addMember({ name, email, role }) {
      name = String(name || "").trim(); email = String(email || "").trim();
      if (!name) return t("請輸入姓名。");
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return t("Email 格式不正確。");
      if (!window.ROLE_CONFIG[role]) return t("請選擇角色。");
      const id = "u_" + Date.now().toString(36);
      change((db) => db.members.added.push({ id, name, email, role, at: nowIso(), by: uid() }));
      const a = R.account(id); a.role = role; a.perm = role === "exec" ? "管理員" : "編輯"; a.profile = Object.assign({}, a.profile, { name, email, title: "", ext: "", color: R.acct.AVATAR_COLORS[1] }); R.save();
      syncTeam(); R.audit("新增成員", name);
      return null;
    },
    removeMember(id) { if (id === uid()) return; change((db) => { if (!db.members.removed.includes(id)) db.members.removed.push(id); }); syncTeam(); R.audit("移除成員", nm(id)); },

    // ---------- 任務 ----------
    // 主管看到自己指派的全部任務；成員只看到指派給自己的
    tasks() { const me = uid(); return load().tasks.filter((x) => (R.collab.isManager() ? x.by === me : x.assignees.includes(me))).sort((a, b) => (a.due < b.due ? -1 : 1)); },
    task: (id) => load().tasks.find((x) => x.id === id),
    // 個人任務：每位被指派的人各一份；小組任務：一份，任何一人提交就算已提交
    assign({ title, desc, due, type, assignees }) {
      title = String(title || "").trim();
      if (!title) return t("請輸入任務標題。");
      if (!due) return t("請選擇期限。");
      if (!assignees.length) return t("請選擇指派對象。");
      if (type === "group" && assignees.length < 2) return t("小組任務請至少選兩位成員。");
      const me = uid(), batch = "b_" + Date.now().toString(36);
      change((db) => {
        const mk = (who, i) => ({ id: `t_${Date.now().toString(36)}${i}`, batch, title, desc: String(desc || ""), due, type, assignees: who, by: me, createdAt: nowIso(), status: "in_progress", submissions: [], history: [{ at: nowIso(), by: me, action: "assign" }] });
        const made = type === "group" ? [mk(assignees, 0)] : assignees.map((a, i) => mk([a], i));
        db.tasks.push(...made);
        // 系統訊息：一律傳到主管和成員的私人對話
        made.forEach((tk) => tk.assignees.forEach((a) => sysMsg(db, dmId(me, a), me, `新任務：${title}（期限 ${due}）${type === "group" ? `\n小組任務：${tk.assignees.map(nm).join("、")}` : ""}`, tk.id)));
      });
      R.audit("指派任務", title);
      return null;
    },
    async submit(id, text, files) {
      text = String(text || "").trim();
      if (!text && !files.length) return t("請寫下說明或附上檔案。");
      const metas = [];
      for (const f of files) metas.push(await putFile(f));
      change((db) => { const tk = db.tasks.find((x) => x.id === id); tk.submissions.push({ by: uid(), at: nowIso(), text, files: metas }); tk.status = "submitted"; tk.history.push({ at: nowIso(), by: uid(), action: "submit" }); });
      return null;
    },
    review(id, ok, comment) {
      comment = String(comment || "").trim();
      if (!ok && !comment) return t("退回時請寫下評論。");
      change((db) => {
        const tk = db.tasks.find((x) => x.id === id);
        tk.status = ok ? "done" : "in_progress";
        tk.history.push({ at: nowIso(), by: uid(), action: ok ? "done" : "return", comment });
        if (!ok) tk.assignees.forEach((a) => sysMsg(db, dmId(tk.by, a), tk.by, `任務被退回：${tk.title}${tk.type === "group" ? `（小組任務：${tk.assignees.map(nm).join("、")}）` : ""}\n${comment}`, tk.id));
      });
      return null;
    },
    // 給通知用：成員收到新任務、主管收到成員的提交
    taskNotifs() {
      const me = uid(), out = [];
      load().tasks.forEach((tk) => {
        if (tk.assignees.includes(me)) out.push({ id: `task:${tk.id}:new`, kind: "task", t: `新任務：${tk.title}`, at: tk.createdAt, target: `task:${tk.id}` });
        if (tk.by === me) tk.submissions.forEach((s, i) => out.push({ id: `task:${tk.id}:sub${i}`, kind: "task", t: `${nm(s.by)} 提交了「${tk.title}」`, at: s.at, target: `task:${tk.id}` }));
      });
      return out;
    },

    // ---------- 聊天 ----------
    convs() {
      const me = uid(); if (!me) return [];
      const db = load(), reads = db.reads[me] || {};
      const info = (id, name) => { const ms = db.msgs.filter((m) => m.conv === id); const last = ms[ms.length - 1]; return { id, name, last, unread: ms.filter((m) => m.from !== me && (!reads[id] || m.at > reads[id])).length }; };
      return [info("all", t("全體群組"))].concat(D.TEAM.filter((m) => m.id !== me).map((m) => info(dmId(me, m.id), nm(m.id))));
    },
    msgs: (conv) => load().msgs.filter((m) => m.conv === conv),
    async send(conv, text, files) {
      text = String(text || "").trim();
      if (!text && !files.length) return null;
      const metas = [];
      for (const f of files) metas.push(await putFile(f));
      change((db) => db.msgs.push({ id: "m_" + Date.now().toString(36), conv, from: uid(), at: nowIso(), text, files: metas }));
      return null;
    },
    markRead(conv) { const me = uid(); if (!me) return; const db = load(); if (!db.msgs.some((m) => m.conv === conv && m.from !== me && (!(db.reads[me] || {})[conv] || m.at > db.reads[me][conv]))) return; change((d) => { (d.reads[me] = d.reads[me] || {})[conv] = nowIso(); }); },
    unreadTotal: () => R.collab.convs().reduce((a, c) => a + c.unread, 0),
    getFile,
  };

  // ================= 畫面 =================
  const STATUS = [["in_progress", "進行中"], ["submitted", "已提交"], ["done", "已完成"]];
  const today = () => { const d = new Date(), p = (x) => String(x).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
  const overdue = (tk) => tk.status === "in_progress" && tk.due < today();
  const when = (iso) => { const d = new Date(iso), p = (x) => String(x).padStart(2, "0"); return `${d.toDateString() === new Date().toDateString() ? "" : `${d.getMonth() + 1}/${d.getDate()} `}${p(d.getHours())}:${p(d.getMinutes())}`; };
  const fileSize = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
  const fileChips = (files) => (files || []).map((f) => `<button type="button" class="file-chip" data-file="${esc(f.id)}" data-fname="${esc(f.name)}">📎 ${esc(f.name)} <span>${fileSize(f.size)}</span></button>`).join("");
  // 文字裡的連結：站內新聞／法規連結（複製連結產生的）顯示成標題，點擊打開中央彈出視窗；其他網址照常開新分頁
  const linkify = (text) => esc(text).replace(/https?:\/\/[^\s<]+/g, (url) => {
    const raw = url.replace(/&amp;/g, "&"), m = raw.match(/#(intel\?news|regs\?reg)=([A-Za-z0-9_]+)/);
    const ch = raw.match(/#chartlab\?chart=([A-Za-z0-9_]+)/);   // AI 製圖助手分享的圖表（js/chartlab.js）
    if (ch) { let c = null; try { c = (JSON.parse(localStorage.getItem("radar-charts-v1") || "[]") || []).find((x) => x.id === ch[1]); } catch (e) {} return `<a class="news-link" href="#chartlab?chart=${esc(ch[1])}">📊 ${esc(c ? c.title : t("圖表"))}</a>`; }
    if (m) { const id = decodeURIComponent(m[2]), x = m[1].startsWith("intel") ? R.news(id) : R.reg(id); if (x) return `<button type="button" class="news-link" data-open-target="${esc(id)}">📰 ${esc(x.t)}</button>`; }
    return `<a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>`;
  }).replace(/\n/g, "<br>");
  const groupLine = (tk) => (tk.type === "group" ? `<div class="tk-group">${t("小組任務：")}${tk.assignees.map((a) => esc(nm(a))).join("、")}</div>` : "");

  let chatConv = null; // 目前打開的對話（null＝對話列表）

  R.ROUTES.collab = (v) => {
    const mgr = R.collab.isManager();
    v.innerHTML = `<div class="contents" id="collabPage"><div class="ph"><div class="ph-row"><h1>${t("團隊協作")}</h1><button class="btn lg" id="teamBtn">${t("團隊成員")}</button></div></div>
      <div class="collab-grid">
        <section class="card tk-card"><div class="card-h"><h2 class="sec-h" style="margin:0">${t("任務")}</h2>${mgr ? `<button class="btn primary" id="asgBtn">${t("＋ 指派任務")}</button>` : ""}</div><div id="tkList"></div></section>
        <section class="card chat-card" id="chatBox"></section>
      </div></div>`;
    drawTasks(v); drawChat(v);
    R.$("#teamBtn", v).onclick = teamDialog;
    const ab = R.$("#asgBtn", v); if (ab) ab.onclick = assignDialog;
    R.$("#collabPage", v).addEventListener("click", (e) => {
      const tk = e.target.closest("[data-task]"); if (tk) return openTask(tk.dataset.task);
      const f = e.target.closest("[data-file]"); if (f) return download(f.dataset.file, f.dataset.fname);
      const n = e.target.closest("[data-open-target]"); if (n) return R.openTarget(n.dataset.openTarget);
    });
    const tid = R.param("task"); if (tid && R.collab.task(tid)) openTask(tid);
  };

  // ---------- 任務列表：依狀態分組 ----------
  function drawTasks(v) {
    const box = R.$("#tkList", v); if (!box) return;
    const mgr = R.collab.isManager(), list = R.collab.tasks();
    if (!list.length) { box.innerHTML = `<div class="empty">${t(mgr ? "還沒有指派任務。按「＋ 指派任務」開始。" : "目前沒有指派給你的任務")}</div>`; return; }
    box.innerHTML = STATUS.map(([k, label]) => { const g = list.filter((x) => x.status === k); return g.length ? `<div class="tk-sec"><h3>${t(label)}<span>${g.length}</span></h3>${g.map((tk) => `<button type="button" class="tk-row" data-task="${esc(tk.id)}">
        <span class="tk-t">${esc(tk.title)}</span>
        <span class="tk-m"><span class="${overdue(tk) ? "late" : ""}">${t("期限")} ${esc(tk.due.slice(5).replace("-", "/"))}</span>${mgr ? `<span>${tk.type === "group" ? t("小組：") : ""}${tk.assignees.map((a) => esc(nm(a))).join("、")}</span>` : tk.type === "group" ? `<span>${t("小組任務")}</span>` : ""}</span></button>`).join("")}</div>` : ""; }).join("");
  }

  // ---------- 任務詳細 ----------
  function openTask(id) {
    const tk = R.collab.task(id); if (!tk) return;
    const me = uid(), mgr = tk.by === me, mine = tk.assignees.includes(me);
    const statusLabel = (STATUS.find((s) => s[0] === tk.status) || [])[1];
    const returns = tk.history.filter((h) => h.action === "return");
    R.openSheet({ title: esc(tk.title), modal: true, cls: "detail tk-modal", sub: `<span class="tk-st ${tk.status}">${t(statusLabel)}</span><span class="${overdue(tk) ? "late" : ""}">${t("期限")} ${esc(tk.due)}</span><span>${t("指派人：")}${esc(nm(tk.by))}</span>`, body: `
      ${tk.type === "group" ? `<div class="tk-groupbox">${t("這是小組任務，任何一人提交就算完成提交。")}<br>${t("一起負責：")}<b>${tk.assignees.map((a) => esc(nm(a))).join("、")}</b></div>` : `<div class="tk-who">${t("負責人：")}${esc(nm(tk.assignees[0]))}</div>`}
      ${tk.desc ? `<section class="d-sum"><h3>${t("說明")}</h3><p>${linkify(tk.desc)}</p></section>` : ""}
      ${tk.submissions.length ? `<section class="tk-subs"><h3>${t("提交內容")}</h3>${tk.submissions.slice().reverse().map((s) => `<div class="tk-sub"><div class="tk-sub-h"><b>${esc(nm(s.by))}</b><span>${when(s.at)}</span></div>${s.text ? `<p>${linkify(s.text)}</p>` : ""}${s.files.length ? `<div class="file-list">${fileChips(s.files)}</div>` : ""}</div>`).join("")}</section>` : ""}
      ${returns.length ? `<section class="tk-subs"><h3>${t("主管評論")}</h3>${returns.slice().reverse().map((h) => `<div class="tk-sub ret"><div class="tk-sub-h"><b>${t("退回")}</b><span>${when(h.at)}</span></div><p>${linkify(h.comment)}</p></div>`).join("")}</section>` : ""}
      ${mine && tk.status === "in_progress" ? `<form class="tk-form" id="tkSubmit"><h3>${t("提交任務")}</h3><textarea id="tkText" rows="4" placeholder="${t("寫下說明，或附上檔案（PDF、Word、Excel 等）")}"></textarea>
        <div class="row between"><label class="btn file-btn">📎 ${t("附加檔案")}<input type="file" id="tkFiles" multiple accept="${ACCEPT}" hidden></label><button class="btn primary lg" type="submit">${t("提交")}</button></div><div class="file-list" id="tkPicked"></div><p class="login-err" id="tkErr" role="alert"></p></form>` : ""}
      ${mgr && tk.status === "submitted" ? `<div class="tk-form"><h3>${t("審核")}</h3><textarea id="tkComment" rows="3" placeholder="${t("退回時請寫下評論，會自動傳到聊天室")}"></textarea>
        <div class="row" style="justify-content:flex-end"><button class="btn lg" type="button" id="tkReturn">${t("退回")}</button><button class="btn primary lg" type="button" id="tkDone">${t("完成")}</button></div><p class="login-err" id="tkErr" role="alert"></p></div>` : ""}`,
      mount: (el) => {
        el.addEventListener("click", (e) => { const f = e.target.closest("[data-file]"); if (f) download(f.dataset.file, f.dataset.fname); const n = e.target.closest("[data-open-target]"); if (n) R.openTarget(n.dataset.openTarget); });
        const form = el.querySelector("#tkSubmit");
        if (form) {
          const inp = form.querySelector("#tkFiles");
          inp.onchange = () => { form.querySelector("#tkPicked").innerHTML = [...inp.files].map((f) => `<span class="file-chip">📎 ${esc(f.name)} <span>${fileSize(f.size)}</span></span>`).join(""); };
          form.onsubmit = async (e) => {
            e.preventDefault(); const btn = form.querySelector("[type=submit]"); btn.disabled = true;
            try { const err = await R.collab.submit(id, form.querySelector("#tkText").value, [...inp.files]); if (err) { form.querySelector("#tkErr").textContent = err; btn.disabled = false; return; } R.closeLayer(); R.toast(t("已提交給主管")); }
            catch (x) { form.querySelector("#tkErr").textContent = x.message || t("上傳失敗，請再試一次"); btn.disabled = false; }
          };
        }
        const done = el.querySelector("#tkDone");
        if (done) {
          const act = (ok) => { const err = R.collab.review(id, ok, el.querySelector("#tkComment").value); if (err) { el.querySelector("#tkErr").textContent = err; return; } R.closeLayer(); R.toast(t(ok ? "任務已完成" : "已退回，評論已傳到聊天室")); };
          done.onclick = () => act(true); el.querySelector("#tkReturn").onclick = () => act(false);
        }
      } });
  }

  async function download(id, name) {
    try {
      const f = await R.collab.getFile(id); if (!f) return R.toast(t("找不到檔案（檔案只存在上傳它的那台電腦）"));
      const url = URL.createObjectURL(f.blob), a = Object.assign(document.createElement("a"), { href: url, download: name || f.name });
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch (e) { R.toast(t("無法讀取檔案")); }
  }

  // ---------- 指派任務（主管） ----------
  function assignDialog() {
    const ppl = R.collab.members().filter((m) => m.id !== uid());
    R.openSheet({ title: t("指派任務"), modal: true, cls: "detail", body: `<form class="stack tk-asg" id="asgForm" novalidate>
        <div class="field"><label for="asT">${t("任務標題")}</label><input type="text" id="asT" maxlength="60"></div>
        <div class="field"><label for="asD">${t("說明")}</label><textarea id="asD" rows="4" placeholder="${t("可以貼上新聞的「複製連結」，會顯示成可點擊的新聞標題")}"></textarea></div>
        <div class="grid g2"><div class="field"><label for="asDue">${t("期限")}</label><input type="date" id="asDue" value="${today()}"></div>
          <div class="field"><span class="flabel">${t("類型")}</span><div class="seg seg-lg" role="group"><button type="button" data-ty="personal" aria-pressed="true">${t("個人")}</button><button type="button" data-ty="group" aria-pressed="false">${t("小組")}</button></div></div></div>
        <p class="tk-hint" id="asHint">${t("個人任務：每位被指派的成員各自提交。")}</p>
        <div class="field"><span class="flabel">${t("指派對象")}</span><div class="asg-ppl">${ppl.map((m) => `<label class="asg-p"><input type="checkbox" value="${esc(m.id)}"> ${esc(m.name)} <span>${esc(t(m.roleName))}</span></label>`).join("")}</div></div>
        <p class="login-err" id="asErr" role="alert"></p>
        <div class="row" style="justify-content:flex-end"><button class="btn lg" type="button" data-close>${t("取消")}</button><button class="btn primary lg" type="submit">${t("指派")}</button></div></form>`,
      mount: (el) => {
        const f = el.querySelector("#asgForm"); let type = "personal";
        f.querySelector("[data-close]").onclick = R.closeLayer;
        f.querySelectorAll("[data-ty]").forEach((b) => (b.onclick = () => { type = b.dataset.ty; f.querySelectorAll("[data-ty]").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); f.querySelector("#asHint").textContent = t(type === "group" ? "小組任務：任何一位成員提交，整個任務就算已提交。" : "個人任務：每位被指派的成員各自提交。"); }));
        f.querySelector("#asT").focus();
        f.onsubmit = (e) => {
          e.preventDefault();
          const err = R.collab.assign({ title: f.querySelector("#asT").value, desc: f.querySelector("#asD").value, due: f.querySelector("#asDue").value, type, assignees: [...f.querySelectorAll(".asg-p input:checked")].map((c) => c.value) });
          if (err) { f.querySelector("#asErr").textContent = err; return; }
          R.closeLayer(); R.toast(t("已指派，並傳訊息給成員"));
        };
      } });
  }

  // ---------- 團隊成員（主管可以新增、移除） ----------
  function teamDialog() {
    const mgr = R.collab.isManager();
    const draw = (el) => {
      el.innerHTML = `<ul class="team-list">${R.collab.members().map((m) => `<li>${R.avatar(m.id)}<div class="team-n"><b>${esc(m.name)}</b><span>${esc(t(m.roleName))}${m.email ? `・${esc(m.email)}` : ""}</span></div>${mgr && m.id !== uid() ? `<button class="btn sm ghost" type="button" data-rm="${esc(m.id)}">${t("移除")}</button>` : ""}</li>`).join("")}</ul>
        ${mgr ? `<form class="team-add" id="tmForm" novalidate><h3>${t("新增成員")}</h3><div class="grid g3"><div class="field"><label for="tmN">${t("姓名")}</label><input type="text" id="tmN" maxlength="20"></div><div class="field"><label for="tmE">Email</label><input type="text" id="tmE" inputmode="email"></div>
          <div class="field"><label for="tmR">${t("角色")}</label><select id="tmR">${Object.entries(window.ROLE_CONFIG).map(([k, c]) => `<option value="${k}">${esc(t(c.name))}</option>`).join("")}</select></div></div>
          <p class="tk-hint">${t("新成員可以用預設密碼 cardif2026 登入，登入後請自行修改。")}</p><p class="login-err" id="tmErr" role="alert"></p><div class="row" style="justify-content:flex-end"><button class="btn primary lg" type="submit">${t("新增")}</button></div></form>` : ""}`;
      el.querySelectorAll("[data-rm]").forEach((b) => (b.onclick = () => { if (!confirm(t("確定要移除 {n}？移除後他將無法登入。", { n: nm(b.dataset.rm) }))) return; R.collab.removeMember(b.dataset.rm); draw(el); }));
      const f = el.querySelector("#tmForm");
      if (f) f.onsubmit = (e) => { e.preventDefault(); const err = R.collab.addMember({ name: f.querySelector("#tmN").value, email: f.querySelector("#tmE").value, role: f.querySelector("#tmR").value }); if (err) { f.querySelector("#tmErr").textContent = err; return; } R.toast(t("已新增成員")); draw(el); };
    };
    R.openSheet({ title: t("團隊成員"), modal: true, cls: "detail", mount: draw });
  }

  // ---------- 聊天室：對話列表 ↔ 單一對話 ----------
  function drawChat(v) {
    const box = R.$("#chatBox", v); if (!box) return;
    const me = uid();
    if (!chatConv) {
      box.innerHTML = `<h2 class="sec-h">${t("聊天室")}</h2><div class="conv-list">${R.collab.convs().map((c) => `<button type="button" class="conv" data-conv="${esc(c.id)}">${c.id === "all" ? `<span class="avatar conv-all" aria-hidden="true">全</span>` : R.avatar(c.id.slice(3).split("|").find((x) => x !== me))}
        <span class="conv-main"><b>${esc(c.name)}</b><span>${c.last ? esc((c.last.from === me ? t("你：") : c.id === "all" && !c.last.sys ? nm(c.last.from) + "：" : "") + (c.last.text || (c.last.files.length ? "📎 " + c.last.files[0].name : "")).split("\n")[0]) : t("還沒有訊息")}</span></span>
        <span class="conv-side">${c.last ? `<span>${when(c.last.at)}</span>` : ""}${c.unread ? `<span class="badge hot">${c.unread}</span>` : ""}</span></button>`).join("")}</div>`;
      box.querySelectorAll("[data-conv]").forEach((b) => (b.onclick = () => { chatConv = b.dataset.conv; drawChat(v); }));
      return;
    }
    const c = R.collab.convs().find((x) => x.id === chatConv); if (!c) { chatConv = null; return drawChat(v); }
    const ms = R.collab.msgs(chatConv), draft = (box.querySelector("#chatText") || {}).value || ""; // 重畫時保留還沒送出的文字
    box.innerHTML = `<div class="chat-h"><button class="btn ghost back" type="button" id="chatBack">← ${t("返回")}</button><b>${esc(c.name)}</b></div>
      <div class="chat-body" id="chatBody">${ms.map((m) => m.sys
        ? `<div class="msg-sys"><div>${linkify(m.text)}</div>${m.task ? `<button type="button" class="linklike" data-task="${esc(m.task)}">${t("查看任務")}</button>` : ""}<span>${when(m.at)}</span></div>`
        : `<div class="bubble ${m.from === me ? "me" : ""}">${m.from !== me && chatConv === "all" ? `<span class="b-from">${esc(nm(m.from))}</span>` : ""}${m.text ? `<div>${linkify(m.text)}</div>` : ""}${m.files.length ? `<div class="file-list">${fileChips(m.files)}</div>` : ""}<span class="b-at">${when(m.at)}</span></div>`).join("") || `<div class="empty">${t("還沒有訊息，打聲招呼吧")}</div>`}</div>
      <form class="chat-in" id="chatForm"><label class="btn icon-btn ghost file-btn" title="${t("附加檔案")}">📎<input type="file" id="chatFiles" multiple accept="${ACCEPT}" hidden></label>
        <textarea id="chatText" rows="1" placeholder="${t("輸入訊息，可貼上新聞連結")}"></textarea><button class="btn primary" type="submit">${t("傳送")}</button></form>
      <div class="file-list chat-picked" id="chatPicked"></div>`;
    const body = box.querySelector("#chatBody"); body.scrollTop = body.scrollHeight;
    R.collab.markRead(chatConv);
    box.querySelector("#chatBack").onclick = () => { chatConv = null; drawChat(v); };
    const f = box.querySelector("#chatForm"), ta = f.querySelector("#chatText"), inp = f.querySelector("#chatFiles");
    inp.onchange = () => { box.querySelector("#chatPicked").innerHTML = [...inp.files].map((x) => `<span class="file-chip">📎 ${esc(x.name)}</span>`).join(""); };
    ta.onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); f.requestSubmit(); } };
    f.onsubmit = async (e) => {
      e.preventDefault();
      const text = ta.value; ta.value = "";
      try { await R.collab.send(chatConv, text, [...inp.files]); } catch (x) { ta.value = text; R.toast(x.message || t("上傳失敗，請再試一次")); }
    };
    if (draft && !ta.value) ta.value = draft;
    ta.focus();
  }

  // ---------- 未讀：主選單「帳戶」旁的小紅點、下拉面板中「團隊協作」旁的數字 ----------
  R.renderChatBadge = () => {
    if (!R.session) return;
    const n = R.collab.unreadTotal(), link = document.querySelector('#nav a[href="#collab"]'), mg = link && link.closest(".mg");
    if (!mg) return;
    const btn = mg.querySelector(".mg-btn");
    let dot = btn.querySelector(".mg-dot"); if (!dot) { dot = document.createElement("i"); dot.className = "mg-dot"; btn.appendChild(dot); }
    dot.hidden = !n; btn.setAttribute("aria-label", n ? t("帳戶（{n} 則未讀訊息）", { n }) : t("帳戶"));
    const b = link.querySelector("b"); let c = b.querySelector(".badge"); if (!c) { c = document.createElement("span"); c.className = "badge hot"; b.appendChild(c); }
    c.hidden = !n; c.textContent = n > 99 ? "99+" : n;
  };
  // 資料變動（自己或其他分頁）時更新畫面
  const refresh = () => {
    syncTeam(); R.renderChatBadge();
    if (R.session && R.current() === "collab") { const v = document.getElementById("view"); drawTasks(v); drawChat(v); }
    if (R.renderBell) R.renderBell();
  };
  window.addEventListener("collabchange", refresh);
  window.addEventListener("storage", (e) => { if (e.key === KEY) refresh(); });
  window.addEventListener("hashchange", () => { if (R.current() !== "collab") chatConv = null; });
})();
