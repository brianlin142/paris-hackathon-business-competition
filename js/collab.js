/*
 * js/collab.js － 團隊協作（#collab）：左邊任務、右邊聊天室，加上團隊成員管理
 *
 * 資料層 R.collab：所有讀寫都集中在這裡，之後接後端只要把這一層換成呼叫 API（見後端交接文件「給後端的需求」）。
 *   伺服器帳號模式：伺服器是正本（README R11）。送出訊息直接寫伺服器（R.sync.pushNow），成功才算送出，失敗標「未送出」可以重試；
 *     任務的變動立刻推送（R.sync.flush）。文字資料在 localStorage（radar-collab-v1）只當快取，寫不進去時先放記憶體，照樣同步。
 *     附件上傳到雲端（js/files.js），訊息只存中繼資料與網址（README R12）。私訊只有雙方、任務只有指派人與被指派的人看得到。
 *   本機模式：資料只在這個瀏覽器，附件在 IndexedDB（radar-files）；同一台電腦換帳號登入可以互相看到，開兩個分頁也會即時同步（storage 事件）。
 * 權限：主管＝登入帳號的部門角色是「主管」（exec）；只有主管能指派任務、新增或移除成員。
 * AI：訊息裡打 @AI 會由 AI 回覆；主管可以把討論整理成任務草稿，確認後才建立。AI 只在有人觸發時讀目前這個對話最近的文字，讀不到附件。
 */
(function () {
  const R = window.R, D = R.D, esc = R.esc;
  const t = (s, vars) => window.I18N.t(s, vars);
  const KEY = "radar-collab-v1";
  const MAX_FILE = 10 * 1024 * 1024;
  const ACCEPT = ".pdf,.doc,.docx,.xls,.xlsx,.csv,.ppt,.pptx,.txt,.png,.jpg,.jpeg";

  // ================= 資料層 =================
  const blank = () => ({ tasks: [], msgs: [], reads: {}, members: { added: [], removed: [] } });
  // localStorage 寫不進去（空間滿了）時，先把資料留在記憶體：這次開著的頁面照常使用，伺服器帳號模式也照樣同步
  let memDb = null, fullWarned = false;
  const load = () => { if (memDb) return memDb; try { return Object.assign(blank(), JSON.parse(localStorage.getItem(KEY) || "null") || {}); } catch (e) { return blank(); } };
  const store = (db) => {
    try { localStorage.setItem(KEY, JSON.stringify(db)); memDb = null; return true; }
    catch (e) {
      memDb = db;
      if (!fullWarned) { fullWarned = true; R.toast(t(server() ? "瀏覽器儲存空間已滿：訊息照常同步到伺服器，但這台電腦不會留下快取" : "瀏覽器儲存空間已滿，無法儲存")); }
      return false;
    }
  };
  const server = () => !!(R.sync && R.sync.enabled());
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
    if (server()) {   // 伺服器帳號模式：上傳到雲端，訊息只存中繼資料與網址
      if (!R.files || !R.files.ready()) throw new Error(t("檔案儲存還沒設定，暫時不能傳附件（文字訊息照常傳送）"));
      const m = await R.files.upload(file, { scope: "chat" });
      return { id: m.id, name: m.name, type: m.type, size: m.size, url: m.url, path: m.path };
    }
    const db = await idb(), meta = { id: "f_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: file.name, type: file.type, size: file.size };
    await new Promise((res, rej) => { const tx = db.transaction("files", "readwrite"); tx.objectStore("files").put(Object.assign({ blob: file }, meta)); tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
    return meta;
  };
  const getFile = async (id) => { const db = await idb(); return new Promise((res, rej) => { const r = db.transaction("files").objectStore("files").get(id); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); };
  const dropFile = async (id) => { const db = await idb(); return new Promise((res, rej) => { const tx = db.transaction("files", "readwrite"); tx.objectStore("files").delete(id); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); };
  // 伺服器帳號模式下，任務的變動要立刻送到伺服器；送不出去就提示（之後會自動重試）
  const flushOrWarn = async () => { if (server() && !(await R.sync.flush())) R.toast(t("還沒送到伺服器，會自動重試")); };

  // ---------- 對話：全體群組 all、私人對話 dm:a|b ----------
  const dmId = (a, b) => "dm:" + [a, b].sort().join("|");
  const msgId = () => "m_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const sysMsg = (db, conv, from, text, task) => db.msgs.push({ id: "m_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), conv, from, at: nowIso(), text, files: [], sys: true, task });

  // 任務需要的資料（js/task-refs.js）：AI 的建議存在這台電腦，不寫進任務，免得蓋掉同時間別人對任務的修改
  const REFS_KEY = "radar-task-refs-v3";
  const readRefs = () => { try { return JSON.parse(localStorage.getItem(REFS_KEY) || "{}") || {}; } catch (e) { return {}; } };
  async function taskRefs(tk) {
    const cached = readRefs()[tk.id];
    if (cached) return { files: cached, live: true };
    const p = R.acct.profile(uid()), r = await R.taskRefs.suggest({ title: tk.title, desc: tk.desc, role: p.role, roleName: p.roleName });
    if (r.live) try { localStorage.setItem(REFS_KEY, JSON.stringify(Object.assign(readRefs(), { [tk.id]: r.files }))); } catch (e) {}
    return r;
  }

  // ---------- AI：@AI、討論轉任務 ----------
  const AI_TAG = /(^|\s)@ai(?![a-z0-9])/i;
  const NEED_AI = "這個功能要先連上 AI：點右上角頭像 › AI 設定，輸入團隊密碼。";
  const aiBusy = new Set();   // 正在等 AI 的項目：對話編號（@AI）、draft:對話編號（討論轉任務）
  const notify = () => window.dispatchEvent(new CustomEvent("collabchange"));
  const transcript = (conv) => load().msgs.filter((m) => m.conv === conv && !m.sys).slice(-40).map((m) => `[${m.at.slice(0, 16).replace("T", " ")}] ${m.ai ? "AI" : nm(m.from)}：${m.text || "（附件）"}`).join("\n");

  R.collab = {
    _syncTeam: syncTeam,   // js/sync.js 合併別人新增或移除的成員後呼叫
    _load: load, _store: store,   // js/sync.js 讀寫聊天資料都經過這裡（記憶體優先）
    // js/sync.js 推送成功後呼叫：拿掉「未送出」
    _ack(ids) { const db = load(); let n = 0; db.msgs.forEach((m) => { if (m._pending && ids.includes(m.id)) { delete m._pending; n++; } }); if (n) { store(db); notify(); } },
    // js/files.js 搬移舊資料時呼叫（F31）：自己的訊息與提交裡、還沒有網址的附件 → 從 IndexedDB 讀出來上傳 → 存網址 → 刪掉本機檔案
    async _migrateFiles(upload) {
      const me = uid(), db = load(), metas = [];
      db.msgs.forEach((m) => { if (m.from === me) (m.files || []).forEach((f) => { if (!f.url) metas.push(f); }); });
      db.tasks.forEach((tk) => (tk.submissions || []).forEach((s) => { if (s.by === me) (s.files || []).forEach((f) => { if (!f.url) metas.push(f); }); }));
      let moved = 0;
      for (const f of metas) {
        try {
          const rec = await getFile(f.id); if (!rec) continue;   // 這台電腦沒有這個檔案
          const m = await upload(rec);
          Object.assign(f, { url: m.url, path: m.path }); await dropFile(f.id); moved++;
        } catch (e) { console.warn("搬移附件失敗：", f.name, e.message); }
      }
      if (moved) { store(db); window.dispatchEvent(new CustomEvent("collabchange")); }
      return moved;
    },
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
        const mk = (who, i) => ({ id: `t_${Date.now().toString(36)}${i}${Math.random().toString(36).slice(2, 6)}`, batch, title, desc: String(desc || ""), due, type, assignees: who, by: me, createdAt: nowIso(), status: "in_progress", submissions: [], history: [{ at: nowIso(), by: me, action: "assign" }] });
        const made = type === "group" ? [mk(assignees, 0)] : assignees.map((a, i) => mk([a], i));
        db.tasks.push(...made);
        // 系統訊息：一律傳到主管和成員的私人對話
        made.forEach((tk) => tk.assignees.forEach((a) => sysMsg(db, dmId(me, a), me, `新任務：${title}（期限 ${due}）${type === "group" ? `\n小組任務：${tk.assignees.map(nm).join("、")}` : ""}`, tk.id)));
      });
      R.audit("指派任務", title);
      flushOrWarn();
      return null;
    },
    async submit(id, text, files) {
      text = String(text || "").trim();
      if (!text && !files.length) return t("請寫下說明或附上檔案。");
      const metas = [];
      for (const f of files) metas.push(await putFile(f));
      change((db) => { const tk = db.tasks.find((x) => x.id === id); tk.submissions.push({ by: uid(), at: nowIso(), text, files: metas }); tk.status = "submitted"; tk.history.push({ at: nowIso(), by: uid(), action: "submit" }); });
      await flushOrWarn();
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
      flushOrWarn();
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
      const msg = { id: msgId(), conv, from: uid(), at: nowIso(), text, files: metas };
      if (!server()) { change((db) => db.msgs.push(msg)); return null; }
      // 伺服器帳號模式：先顯示「傳送中」，伺服器確認後才算送出
      change((db) => db.msgs.push(Object.assign({ _pending: true }, msg)));
      try { await R.sync.pushNow([{ c: "collab_msgs", id: msg.id, d: msg }]); }
      catch (e) { notify(); return t("訊息還沒送出：{e}", { e: e.message }); }
      return null;
    },
    // 重送「未送出」的訊息（同一個編號，伺服器不會變成兩則）
    async retry(id) {
      const m = load().msgs.find((x) => x.id === id && x._pending); if (!m) return null;
      try { await R.sync.pushNow([{ c: "collab_msgs", id: m.id, d: m }]); return null; } catch (e) { return t("訊息還沒送出：{e}", { e: e.message }); }
    },
    // @AI：同步規則要求訊息的 from 是本人，所以回覆由提問者的帳號送出，用 ai 標記顯示成 AI 的回覆
    async askAI(conv, text) {
      if (!R.AI.live) return R.toast(t(NEED_AI));
      const me = uid(), q = text.replace(AI_TAG, "$1").trim();
      aiBusy.add(conv); notify();
      try {
        const r = await R.AI.run({ feature: "聊天室 @AI", cache: false, prompt: [
          { role: "user", content: R.assistantRules() }, { role: "assistant", content: "好，我會只根據資料庫回答並附編號。" },
          { role: "user", content: `團隊聊天室最近的對話：\n${transcript(conv)}\n\n${nm(me)} 問你：${q || "請回應最新的討論"}\n\n這是聊天室，請精簡回答（200 字內，必要時用小表格），不要寫【追問】。` }] });
        if (!r.demo && uid() === me) { change((db) => db.msgs.push({ id: msgId(), conv, from: me, at: nowIso(), text: r.text.replace(/【追問】[^\n]*\s*$/, "").trim(), files: [], ai: true })); flushOrWarn(); }
      } catch (e) { R.toast(e.message || t("AI 發生錯誤，請再試一次。")); }
      aiBusy.delete(conv); notify();
    },
    // 討論轉任務：回傳草稿，由主管確認後才用 assign() 建立。AI 給的負責人和期限都要檢查，不合格就留給主管選
    async draftTasks(conv) {
      const ppl = R.collab.members().filter((m) => m.id !== uid()), fallback = R.shiftDate(today(), 3);
      const r = await R.AI.run({ feature: "討論轉任務", json: true, cache: false, prompt: `把團隊聊天內容整理成待辦任務的草稿。只輸出 JSON：{"tasks":[{"title":"任務標題，30 字內","desc":"要做什麼、交付什麼，1～3 句","assignee":"成員編號","due":"YYYY-MM-DD"}]}
規則：
- 只列對話中明確提到或大家同意要做的事，不要自己發明；已經做完的不要列；最多 5 項；沒有待辦就回 {"tasks":[]}。
- assignee：對話有指定就用指定的人；沒有就依角色判斷；判斷不出來留空字串。只能用下面的成員編號。
- due：對話有提到期限才填，相對日期（明天、週五）依訊息時間換算；沒提到留空字串。
- 用對話使用的語言。

今天：${today()}
成員（編號｜姓名｜角色）：
${ppl.map((m) => `${m.id}｜${m.name}｜${m.roleName}`).join("\n")}

對話：
${transcript(conv)}` });
      const list = !r.demo && r.data && Array.isArray(r.data.tasks) ? r.data.tasks : [];
      return list.slice(0, 5).map((x) => ({ title: String(x.title || "").slice(0, 60), desc: String(x.desc || ""), assignee: ppl.some((m) => m.id === x.assignee) ? x.assignee : "",
        due: /^\d{4}-\d{2}-\d{2}$/.test(x.due) && x.due >= today() ? x.due : fallback }));
    },
    markRead(conv) { const me = uid(); if (!me) return; const db = load(); if (!db.msgs.some((m) => m.conv === conv && m.from !== me && (!(db.reads[me] || {})[conv] || m.at > db.reads[me][conv]))) return; change((d) => { (d.reads[me] = d.reads[me] || {})[conv] = nowIso(); }); },
    unreadTotal: () => R.collab.convs().reduce((a, c) => a + c.unread, 0),
    getFile,
  };

  // ================= 畫面 =================
  const STATUS = [["in_progress", "進行中"], ["submitted", "已提交"], ["done", "已完成"]];
  const ymd = (d) => { const p = (x) => String(x).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
  const today = () => ymd(new Date());
  const overdue = (tk) => tk.status === "in_progress" && tk.due < today();
  const when = (iso) => { const d = new Date(iso), p = (x) => String(x).padStart(2, "0"); return `${d.toDateString() === new Date().toDateString() ? "" : `${d.getMonth() + 1}/${d.getDate()} `}${p(d.getHours())}:${p(d.getMinutes())}`; };
  const fileSize = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
  const fileChips = (files) => (files || []).map((f) => `<button type="button" class="file-chip" data-file="${esc(f.id)}" data-fname="${esc(f.name)}"${f.url ? ` data-url="${esc(f.url)}"` : ""}>📎 ${esc(f.name)} <span>${fileSize(f.size)}</span></button>`).join("");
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
        <div class="collab-left">
          <section class="card tk-card"><div class="card-h"><h2 class="sec-h" style="margin:0">${t("任務")}</h2>${mgr ? `<button class="btn primary" id="asgBtn">${t("＋ 指派任務")}</button>` : ""}</div><div id="tkList"></div></section>
          <section class="card" id="tkCal"></section>
        </div>
        <section class="card chat-card" id="chatBox"></section>
      </div></div>`;
    drawTasks(v); drawCal(v); drawChat(v);
    R.$("#teamBtn", v).onclick = teamDialog;
    const ab = R.$("#asgBtn", v); if (ab) ab.onclick = assignDialog;
    R.$("#collabPage", v).addEventListener("click", (e) => {
      const tk = e.target.closest("[data-task]"); if (tk) return openTask(tk.dataset.task);
      const f = e.target.closest("[data-file]"); if (f) return download(f.dataset.file, f.dataset.fname, f.dataset.url);
      const n = e.target.closest("[data-open-target]"); if (n) return R.openTarget(n.dataset.openTarget);
      const rt = e.target.closest("[data-retry]"); if (rt) return R.collab.retry(rt.dataset.retry).then((err) => err && R.toast(err));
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

  // ---------- 任務行事曆：把看得到的任務（R.collab.tasks）放在期限那一天 ----------
  let calMonth = null;   // 正在看的月份（該月 1 號）；null＝這個月
  function drawCal(v) {
    const box = R.$("#tkCal", v); if (!box) return;
    const mgr = R.collab.isManager(), now = new Date(), first = calMonth || new Date(now.getFullYear(), now.getMonth(), 1);
    const y = first.getFullYear(), m = first.getMonth(), lang = window.I18N.lang === "en" ? "en" : "zh-TW";
    const days = Math.ceil((first.getDay() + new Date(y, m + 1, 0).getDate()) / 7) * 7;   // 補滿整週，前後月的日子也顯示
    const byDue = {};
    R.collab.tasks().forEach((tk) => (byDue[tk.due] = byDue[tk.due] || []).push(tk));
    const chip = (tk) => {
      const who = tk.assignees.length > 1 ? t("{n} 等 {c} 人", { n: nm(tk.assignees[0]), c: tk.assignees.length }) : nm(tk.assignees[0]);
      return `<button type="button" class="cal-chip ${overdue(tk) ? "late" : tk.status}" data-task="${esc(tk.id)}" title="${esc(`${tk.title}（${tk.assignees.map(nm).join("、")}）`)}">${mgr ? `<b>${esc(who)}</b>` : ""}<span>${esc(tk.title)}</span></button>`;
    };
    const cells = Array.from({ length: days }, (_, i) => {
      const d = new Date(y, m, 1 - first.getDay() + i), key = ymd(d);
      return `<div class="cal-day${d.getMonth() === m ? "" : " out"}${key === today() ? " today" : ""}" data-date="${key}"><span class="cal-d">${d.getDate()}</span>${(byDue[key] || []).map(chip).join("")}</div>`;
    }).join("");
    const heads = Array.from({ length: 7 }, (_, i) => `<div class="cal-w">${new Date(2026, 10, 1 + i).toLocaleDateString(lang, { weekday: "narrow" })}</div>`).join("");   // 2026-11-01 是星期日
    box.innerHTML = `<div class="card-h cal-h"><h2 class="sec-h" style="margin:0">${t("任務行事曆")}</h2>
        <div class="cal-nav"><button class="btn sm" type="button" data-cal="-1" aria-label="${t("上個月")}">‹</button><b id="calTitle">${first.toLocaleDateString(lang, { year: "numeric", month: "long" })}</b><button class="btn sm" type="button" data-cal="1" aria-label="${t("下個月")}">›</button><button class="btn sm" type="button" data-cal="0">${t("今天")}</button></div></div>
      <div class="cal-grid">${heads}${cells}</div>
      <div class="cal-legend">${[["in_progress", "進行中"], ["submitted", "已提交"], ["done", "已完成"], ["late", "已逾期"]].map(([k, l]) => `<span><i class="cal-chip ${k}"></i>${t(l)}</span>`).join("")}</div>`;
    box.querySelectorAll("[data-cal]").forEach((b) => (b.onclick = () => { const n = +b.dataset.cal; calMonth = n ? new Date(y, m + n, 1) : null; drawCal(v); }));
  }

  // ---------- 從任務連到別頁：畫面下方固定一條「回到任務」，寫到一半的提交說明也留著 ----------
  let backTask = null;   // 要回去的任務編號
  const drafts = {};
  function leaveTask(tk, el) {
    const ta = el.querySelector("#tkText"); if (ta && ta.value) drafts[tk.id] = ta.value;
    backTask = tk.id;
  }
  function drawBack() {
    let bar = document.getElementById("tkBack");
    if (!bar) {
      bar = document.createElement("div"); bar.id = "tkBack"; bar.className = "tk-back";
      bar.addEventListener("click", (e) => {
        if (!backTask) return;
        if (e.target.closest("[data-back-close]")) { backTask = null; drawBack(); return; }
        if (e.target.closest("[data-back-go]")) location.hash = "collab?task=" + encodeURIComponent(backTask);
      });
      document.body.appendChild(bar);
    }
    if (R.current() === "collab") backTask = null;
    bar.hidden = !backTask;
    if (!bar.hidden) bar.innerHTML = `<button type="button" data-back-go>← ${t("回到任務")}</button><button type="button" data-back-close aria-label="${t("關閉")}">✕</button>`;
  }
  window.addEventListener("hashchange", drawBack);
  window.addEventListener("langchange", drawBack);   // 「回到任務」條不在 #view 裡，切換中英文時自己重畫
  R.collab.clearBack = () => { backTask = null; drawBack(); };   // 登出時

  // ---------- 任務詳細 ----------
  function openTask(id) {
    const tk = R.collab.task(id); if (!tk) return;
    const me = uid(), mgr = tk.by === me, mine = tk.assignees.includes(me);
    const statusLabel = (STATUS.find((s) => s[0] === tk.status) || [])[1];
    const returns = tk.history.filter((h) => h.action === "return");
    R.openSheet({ title: esc(tk.title), modal: true, cls: "detail tk-modal", sub: `<span class="tk-st ${tk.status}">${t(statusLabel)}</span><span class="${overdue(tk) ? "late" : ""}">${t("期限")} ${esc(tk.due)}</span><span>${t("指派人：")}${esc(nm(tk.by))}</span>`, body: `
      ${tk.type === "group" ? `<div class="tk-groupbox">${t("這是小組任務，任何一人提交就算完成提交。")}<br>${t("一起負責：")}<b>${tk.assignees.map((a) => esc(nm(a))).join("、")}</b></div>` : `<div class="tk-who">${t("負責人：")}${esc(nm(tk.assignees[0]))}</div>`}
      ${tk.desc ? `<section class="d-sum"><h3>${t("說明")}</h3><p>${linkify(tk.desc)}</p></section>` : ""}
      ${mine ? `<section class="d-sum tk-refs" id="tkRefs"><h3>${t("相關資料")}</h3><span class="thinking">${t("正在找相關資料…")}</span></section>` : ""}
      ${tk.submissions.length ? `<section class="tk-subs"><h3>${t("提交內容")}</h3>${tk.submissions.slice().reverse().map((s) => `<div class="tk-sub"><div class="tk-sub-h"><b>${esc(nm(s.by))}</b><span>${when(s.at)}</span></div>${s.text ? `<p>${linkify(s.text)}</p>` : ""}${s.files.length ? `<div class="file-list">${fileChips(s.files)}</div>` : ""}</div>`).join("")}</section>` : ""}
      ${returns.length ? `<section class="tk-subs"><h3>${t("主管評論")}</h3>${returns.slice().reverse().map((h) => `<div class="tk-sub ret"><div class="tk-sub-h"><b>${t("退回")}</b><span>${when(h.at)}</span></div><p>${linkify(h.comment)}</p></div>`).join("")}</section>` : ""}
      ${mine && tk.status === "in_progress" ? `<form class="tk-form" id="tkSubmit"><h3>${t("提交任務")}</h3><textarea id="tkText" rows="4" placeholder="${t("寫下說明，或附上檔案（PDF、Word、Excel 等）")}"></textarea>
        <div class="row between"><label class="btn file-btn">📎 ${t("附加檔案")}<input type="file" id="tkFiles" multiple accept="${ACCEPT}" hidden></label><button class="btn primary lg" type="submit">${t("提交")}</button></div><div class="file-list" id="tkPicked"></div><p class="login-err" id="tkErr" role="alert"></p></form>` : ""}
      ${mgr && tk.status === "submitted" ? `<div class="tk-form"><h3>${t("審核")}</h3><textarea id="tkComment" rows="3" placeholder="${t("退回時請寫下評論，會自動傳到聊天室")}"></textarea>
        <div class="row" style="justify-content:flex-end"><button class="btn lg" type="button" id="tkReturn">${t("退回")}</button><button class="btn primary lg" type="button" id="tkDone">${t("完成")}</button></div><p class="login-err" id="tkErr" role="alert"></p></div>` : ""}`,
      mount: (el) => {
        const refs = el.querySelector("#tkRefs");
        if (refs) taskRefs(tk).then((r) => {   // 沒有建議就不顯示這一區
          if (!r.files.length) { refs.remove(); return; }
          refs.innerHTML = `<h3>${t("相關資料")}${r.live ? ` <span class="tag-ai">AI</span>` : ""}</h3><ul>${R.taskRefs.resolve(r.files).map((f) => `<li><a href="${esc(f.href)}">${f.icon} ${esc(f.label)}</a>${f.why ? `<span>${esc(f.why)}</span>` : ""}</li>`).join("")}</ul>`;
          refs.querySelectorAll("a").forEach((a) => (a.onclick = () => leaveTask(tk, el)));
        });
        el.addEventListener("click", (e) => { const f = e.target.closest("[data-file]"); if (f) download(f.dataset.file, f.dataset.fname, f.dataset.url); const n = e.target.closest("[data-open-target]"); if (n) R.openTarget(n.dataset.openTarget); });
        const form = el.querySelector("#tkSubmit");
        if (form) {
          if (drafts[id]) form.querySelector("#tkText").value = drafts[id];
          const inp = form.querySelector("#tkFiles");
          inp.onchange = () => { form.querySelector("#tkPicked").innerHTML = [...inp.files].map((f) => `<span class="file-chip">📎 ${esc(f.name)} <span>${fileSize(f.size)}</span></span>`).join(""); };
          form.onsubmit = async (e) => {
            e.preventDefault(); const btn = form.querySelector("[type=submit]"); btn.disabled = true;
            try { const err = await R.collab.submit(id, form.querySelector("#tkText").value, [...inp.files]); if (err) { form.querySelector("#tkErr").textContent = err; btn.disabled = false; return; } delete drafts[id]; R.closeLayer(); R.toast(t("已提交給主管")); }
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

  async function download(id, name, url) {
    if (url) { const a = Object.assign(document.createElement("a"), { href: url, download: name || "", target: "_blank", rel: "noopener" }); document.body.appendChild(a); a.click(); a.remove(); return; }   // 雲端的檔案
    try {
      const f = await R.collab.getFile(id); if (!f) return R.toast(t(server() ? "這個附件是舊版存在傳送者電腦裡的，還沒搬到雲端" : "找不到檔案（檔案只存在上傳它的那台電腦）"));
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
  // ---------- 討論轉任務：AI 出草稿，主管改過、勾選後才建立 ----------
  async function discussionToTasks(conv) {
    if (!R.AI.live) return R.toast(t(NEED_AI));
    aiBusy.add("draft:" + conv); notify();
    let list = null;
    try { list = await R.collab.draftTasks(conv); } catch (e) { R.toast(e.message || t("AI 發生錯誤，請再試一次。")); }
    aiBusy.delete("draft:" + conv); notify();
    if (!list || chatConv !== conv) return;
    if (!list.length) return R.toast(t("這段討論沒有明確的待辦。"));
    const ppl = R.collab.members().filter((m) => m.id !== uid());
    R.openSheet({ title: t("討論轉任務"), modal: true, cls: "detail", body: `<form class="stack" id="dfForm" novalidate>
        <p class="tk-hint">${t("AI 草稿，確認後才會建立並通知成員。不需要的請取消勾選。")}</p>
        ${list.map((x) => `<div class="df-item"><div class="df-top"><input type="checkbox" checked aria-label="${t("建立這個任務")}"><input type="text" class="df-t" maxlength="60" value="${esc(x.title)}" aria-label="${t("任務標題")}"></div>
          <textarea class="df-d" rows="2" aria-label="${t("說明")}">${esc(x.desc)}</textarea>
          <div class="grid g2"><select class="df-a" aria-label="${t("指派對象")}"><option value="">${t("請選擇指派對象")}</option>${ppl.map((m) => `<option value="${esc(m.id)}" ${m.id === x.assignee ? "selected" : ""}>${esc(m.name)}・${esc(t(m.roleName))}</option>`).join("")}</select>
            <input type="date" class="df-due" value="${esc(x.due)}" aria-label="${t("期限")}"></div></div>`).join("")}
        <p class="login-err" id="dfErr" role="alert"></p>
        <div class="row" style="justify-content:flex-end"><button class="btn lg" type="button" data-close>${t("取消")}</button><button class="btn primary lg" type="submit">${t("建立任務")}</button></div></form>`,
      mount: (el) => {
        const f = el.querySelector("#dfForm");
        f.querySelector("[data-close]").onclick = R.closeLayer;
        f.onsubmit = (e) => {
          e.preventDefault();
          const rows = [...f.querySelectorAll(".df-item")].filter((d) => d.querySelector("input[type=checkbox]").checked).map((d) => ({ title: d.querySelector(".df-t").value.trim(), desc: d.querySelector(".df-d").value, due: d.querySelector(".df-due").value, type: "personal", assignees: [d.querySelector(".df-a").value].filter(Boolean) }));
          const bad = !rows.length ? t("請至少勾選一個任務。") : rows.some((r) => !r.title || !r.due || !r.assignees.length) ? t("請填好每個勾選任務的標題、期限和指派對象。") : "";   // 先全部檢查，避免只建立一半
          if (bad) { f.querySelector("#dfErr").textContent = bad; return; }
          rows.forEach((r) => R.collab.assign(r));
          R.closeLayer(); R.toast(t("已建立 {n} 個任務，並傳訊息給成員", { n: rows.length }));
        };
      } });
  }

  function drawChat(v) {
    const box = R.$("#chatBox", v); if (!box) return;
    const me = uid();
    if (!chatConv) {
      box.innerHTML = `<h2 class="sec-h">${t("聊天室")}</h2>${syncLine()}<div class="conv-list">${R.collab.convs().map((c) => `<button type="button" class="conv" data-conv="${esc(c.id)}">${c.id === "all" ? `<span class="avatar conv-all" aria-hidden="true">全</span>` : R.avatar(c.id.slice(3).split("|").find((x) => x !== me))}
        <span class="conv-main"><b>${esc(c.name)}</b><span>${c.last ? esc((c.last.ai ? "AI：" : c.last.from === me ? t("你：") : c.id === "all" && !c.last.sys ? nm(c.last.from) + "：" : "") + (c.last.text || (c.last.files.length ? "📎 " + c.last.files[0].name : "")).split("\n")[0]) : t("還沒有訊息")}</span></span>
        <span class="conv-side">${c.last ? `<span>${when(c.last.at)}</span>` : ""}${c.unread ? `<span class="badge hot">${c.unread}</span>` : ""}</span></button>`).join("")}</div>`;
      box.querySelectorAll("[data-conv]").forEach((b) => (b.onclick = () => { chatConv = b.dataset.conv; drawChat(v); }));
      return;
    }
    const c = R.collab.convs().find((x) => x.id === chatConv); if (!c) { chatConv = null; return drawChat(v); }
    const ms = R.collab.msgs(chatConv), draft = (box.querySelector("#chatText") || {}).value || ""; // 重畫時保留還沒送出的文字
    const drafting = aiBusy.has("draft:" + chatConv);
    box.innerHTML = `${syncLine()}<div class="chat-h"><button class="btn ghost back" type="button" id="chatBack">← ${t("返回")}</button><b>${esc(c.name)}</b>${R.collab.isManager() && ms.some((m) => !m.sys) ? `<button class="btn sm chat-tasks" type="button" id="chatTasks" ${drafting ? "disabled" : ""}>${t(drafting ? "AI 整理中…" : "討論轉任務")}</button>` : ""}</div>
      <div class="chat-body" id="chatBody">${ms.map((m) => m.sys
        ? `<div class="msg-sys"><div>${linkify(m.text)}</div>${m.task ? `<button type="button" class="linklike" data-task="${esc(m.task)}">${t("查看任務")}</button>` : ""}<span>${when(m.at)}</span></div>`
        : m.ai ? `<div class="bubble ai"><span class="b-from"><span class="tag-ai">AI</span> ${t("回覆 {n}", { n: esc(nm(m.from)) })}</span><div class="md">${R.md(m.text)}</div><span class="b-at">${when(m.at)}</span></div>`
        : `<div class="bubble ${m.from === me ? "me" : ""}${m._pending ? " pending" : ""}">${m.from !== me && chatConv === "all" ? `<span class="b-from">${esc(nm(m.from))}</span>` : ""}${m.text ? `<div>${linkify(m.text)}</div>` : ""}${m.files.length ? `<div class="file-list">${fileChips(m.files)}</div>` : ""}<span class="b-at">${m._pending ? `${t("未送出")} <button type="button" class="linklike" data-retry="${esc(m.id)}">${t("重試")}</button>` : when(m.at)}</span></div>`).join("") || `<div class="empty">${t("還沒有訊息，打聲招呼吧")}</div>`}${aiBusy.has(chatConv) ? `<div class="bubble ai"><span class="thinking">${t("AI 回覆中…")}</span></div>` : ""}</div>
      <form class="chat-in" id="chatForm"><label class="btn icon-btn ghost file-btn" title="${t("附加檔案")}">📎<input type="file" id="chatFiles" multiple accept="${ACCEPT}" hidden></label>
        <textarea id="chatText" rows="1" placeholder="${t("輸入訊息，可貼上新聞連結；打 @AI 可以問 AI")}"></textarea><button class="btn primary" type="submit">${t("傳送")}</button></form>
      <div class="file-list chat-picked" id="chatPicked"></div>`;
    const body = box.querySelector("#chatBody"); body.scrollTop = body.scrollHeight;
    R.collab.markRead(chatConv);
    box.querySelector("#chatBack").onclick = () => { chatConv = null; drawChat(v); };
    const tb = box.querySelector("#chatTasks"); if (tb) tb.onclick = () => discussionToTasks(chatConv);
    const f = box.querySelector("#chatForm"), ta = f.querySelector("#chatText"), inp = f.querySelector("#chatFiles");    inp.onchange = () => { box.querySelector("#chatPicked").innerHTML = [...inp.files].map((x) => `<span class="file-chip">📎 ${esc(x.name)}</span>`).join(""); };
    ta.onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); f.requestSubmit(); } };
    f.onsubmit = async (e) => {
      e.preventDefault();
      const text = ta.value, conv = chatConv; ta.value = "";
      try {
        const err = await R.collab.send(conv, text, [...inp.files]);
        if (err) R.toast(err);   // 訊息已留在畫面上標「未送出」，可以按重試
        else if (AI_TAG.test(text)) R.collab.askAI(conv, text);
      } catch (x) { ta.value = text; R.toast(x.message || t("上傳失敗，請再試一次")); }
    };
    if (draft && !ta.value) ta.value = draft;
    ta.focus();
  }

  // ---------- 同步狀態（F32）：聊天室上方一行字 ----------
  function syncLine() {
    const s = R.sync ? R.sync.label() : { cls: "local", text: t("本機模式：不會同步給團隊") };
    const noFiles = R.files && R.files.notConfigured() ? `・${t("檔案儲存還沒設定")}` : "";
    return `<div class="sync-st ${s.cls}" id="syncSt" role="status">${esc(s.text)}${esc(noFiles)}</div>`;
  }
  const drawSyncLine = () => { const el = document.getElementById("syncSt"); if (el) el.outerHTML = syncLine(); };
  window.addEventListener("syncstatus", drawSyncLine);
  window.addEventListener("filestatus", drawSyncLine);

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
    if (R.session && R.current() === "collab") { const v = document.getElementById("view"); drawTasks(v); drawCal(v); drawChat(v); }
    if (R.renderBell) R.renderBell();
  };
  window.addEventListener("collabchange", refresh);
  window.addEventListener("storage", (e) => { if (e.key === KEY) { memDb = null; refresh(); } });
  window.addEventListener("hashchange", () => { if (R.current() !== "collab") { chatConv = null; calMonth = null; } });
})();
