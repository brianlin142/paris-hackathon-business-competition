/*
 * js/sync.js － 團隊共享資料同步（聊天、任務、成員、圖表庫、上傳的資料集、留言、「檔案」頁紀錄）
 *
 * 伺服器帳號模式下，伺服器（api/sync.js）是正本，本機只當快取（README R11）：
 *   - 送出訊息：R.collab 呼叫 pushNow() 直接寫伺服器，成功才算送出；失敗的訊息標 _pending，之後自動重送（同一個 id，伺服器不會變兩筆）
 *   - 其他變動（任務、圖表、留言…）：發出 collabchange／syncdirty → 比對上次同步的紀錄，把有變的項目推上去；flush() 可以立刻推並等結果
 *   - 定期向伺服器要「版本號比上次大」的項目，分批拉到 more:false → 合併進本機，通知畫面重畫
 *   - 本機快取被清掉（快取標記對不上）時，自動從頭重拉
 * 檔案內容不經過這裡：「檔案」頁紀錄推送時拿掉 b64；檔案本體由 js/files.js 傳到雲端（README R12）。
 * 狀態：R.sync.status() 與 syncstatus 事件（本機模式／同步中／已同步／離線 N 則待送出／錯誤），錯誤不再默默吞掉。
 * 只有登入伺服器帳號（auth.js 的伺服器模式）時才會運作；本機模式維持原樣。
 */
(function () {
  const R = window.R;
  const T = (s, v) => window.I18N.t(s, v);
  const COLLAB = "radar-collab-v1", GALLERY = "radar-charts-v1", UPLOADS = "radar-chartlab-uploads-v1", LIB_UP = "radar-library-uploads-v1", CATS = "radar-compare-cats-v1", STATE = "radar-sync-v1:";
  const POLL_CHAT = 8000, POLL_IDLE = 30000;   // 在團隊協作頁每 8 秒、其他頁 30 秒（沒有新東西時每次只花一次資料庫呼叫）
  const MAX_PAGES = 200;                       // 一次最多接著拉幾批（防止伺服器出錯時無限迴圈）

  let uid = null, token = null, state = { ver: 0, after: "", h: {} }, timer = null, busy = null, merging = false, debounce = null, warned = {};
  let status = { mode: "local", state: "idle", at: null, pending: 0, error: "" };

  // ---------- 小工具 ----------
  const hash = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
  const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || "null") || d; } catch (e) { return d; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
  const saveState = () => write(STATE + uid, state);
  const blankDb = () => ({ tasks: [], msgs: [], reads: {}, members: { added: [], removed: [] } });
  // 聊天資料一律經過 R.collab（記憶體優先，localStorage 寫不進去也不會遺失這次的變動）
  const loadDb = () => (R.collab && R.collab._load ? R.collab._load() : Object.assign(blankDb(), read(COLLAB, {})));
  const storeDb = (db) => (R.collab && R.collab._store ? R.collab._store(db) : write(COLLAB, db));
  const involved = (conv) => conv === "all" || (/^dm:/.test(conv || "") && conv.slice(3).split("|").includes(uid));
  // 第一次上傳用項目自己的時間（比較表分類的 u 是 ms），之後的修改用現在；這樣舊瀏覽器裡的分類不會蓋掉別人後來的刪除
  const stamp = (d) => (d && typeof d.u === "number" && Number.isFinite(d.u) ? d.u : Date.parse(d && (d.at || d.ts) ? String(d.at || d.ts).replace(" ", "T") : "") || Date.now());   // 第一次上傳的舊資料用它自己的時間，之後的修改用現在
  // 只留在本機的欄位：底線開頭（例如 _pending）；「檔案」頁紀錄的 b64（檔案內容不上伺服器）
  const clean = (c, d) => {
    if (!d || typeof d !== "object" || Array.isArray(d)) return d;
    const out = {};
    for (const [k, v] of Object.entries(d)) if (k[0] !== "_" && !(c === "library_uploads" && k === "b64")) out[k] = v;
    return out;
  };
  const setStatus = (patch) => {
    const before = status.state;
    status = Object.assign({}, status, patch);
    window.dispatchEvent(new CustomEvent("syncstatus", { detail: status }));
    if (status.state === "error" && before !== "error" && status.error) R.toast(T("同步失敗：{e}", { e: status.error }));
  };

  // ---------- 本機資料 → 項目清單 ----------
  // 回傳 { 集合: { id: 內容 } }，只含「這個帳號有資格上傳」的項目（別人的訊息等到那個人登入時由他上傳）
  function localItems() {
    const db = loadDb(), out = { collab_msgs: {}, collab_tasks: {}, collab_members: {}, collab_reads: {}, charts: {}, chart_uploads: {}, comments: {}, library_uploads: {}, compare_cats: {} };
    db.msgs.forEach((m) => { if (m.from === uid && involved(m.conv)) out.collab_msgs[m.id] = m; });
    db.tasks.forEach((t) => { if (t.by === uid || (t.assignees || []).includes(uid)) out.collab_tasks[t.id] = t; });
    (db.members.added || []).forEach((a) => (out.collab_members["add:" + a.id] = a));
    (db.members.removed || []).forEach((id) => (out.collab_members["rm:" + id] = { id }));
    if (db.reads[uid]) out.collab_reads["reads:" + uid] = db.reads[uid];
    read(GALLERY, []).forEach((c) => (out.charts[c.id] = c));
    read(UPLOADS, []).forEach((u) => { if (JSON.stringify(u).length <= 700000) out.chart_uploads[u.id] = u; else if (!warned[u.id]) { warned[u.id] = 1; R.toast(T("「{n}」太大，只會留在你的電腦，不會同步給團隊", { n: u.name || u.id })); } });
    read(LIB_UP, []).forEach((u) => (out.library_uploads[u.id] = u));
    read(CATS, []).forEach((c) => { if (c && c.id) out.compare_cats[c.id] = c; });   // 比較表的自訂分類（F65；刪除是墓碑 deleted:true）
    Object.entries(window.S.comments || {}).forEach(([key, list]) => (list || []).forEach((c) => (out.comments[`${key}|${c.ts}|${c.u}|${hash(c.t || "")}`] = { key, u: c.u, ts: c.ts, t: c.t })));
    return out;
  }
  const pendingMsgs = () => loadDb().msgs.filter((m) => m._pending && m.from === uid).length;

  // ---------- 呼叫伺服器 ----------
  async function call(method, path, body) {
    let res;
    try { res = await fetch("api/v1/shared/" + path, { method, cache: "no-store", headers: { "content-type": "application/json", authorization: "Bearer " + token }, body: body ? JSON.stringify(body) : undefined }); }
    catch (e) { const err = new Error(T("連不上伺服器")); err.offline = true; throw err; }
    const j = await res.json().catch(() => null);
    if (res.ok && j && j.data) return j.data;
    const err = new Error((j && j.error && j.error.message) || T("伺服器暫時無法處理（{s}）", { s: res.status })); err.status = res.status;
    if (res.status === 401 && R.session) { R.logout(); R.toast(T("登入已過期，請重新登入。")); }
    throw err;
  }

  // 推送成功後：記下內容雜湊（之後才不會重送），訊息拿掉「未送出」
  function acked(part) {
    part.forEach((x) => ((state.h[x.c] = state.h[x.c] || {})[x.id] = x.hs));
    const ids = part.filter((x) => x.c === "collab_msgs").map((x) => x.id);
    if (ids.length && R.collab && R.collab._ack) R.collab._ack(ids);
  }

  // ---------- 上傳有變動的項目 ----------
  function dirty() {
    const cur = localItems(), batch = [];
    for (const [c, items] of Object.entries(cur)) {
      const seen = state.h[c] || {};
      for (const [id, raw] of Object.entries(items)) {
        const d = clean(c, raw), hs = hash(JSON.stringify(d));
        if (seen[id] === hs && !(c === "collab_msgs" && raw._pending)) continue;
        batch.push({ c, id, d, hs, u: seen[id] === undefined ? stamp(d) : Date.now() });
      }
    }
    return batch;
  }
  async function pushDirty() {
    const batch = dirty();
    if (batch.length) setStatus({ pending: batch.length });
    for (let i = 0; i < batch.length; i += 100) {
      const part = batch.slice(i, i + 100), items = part.map(({ c, id, u, d }) => ({ c, id, u, d }));
      try { await call("POST", "push", { items }); acked(part); }
      catch (e) {
        if (!e.status || e.status >= 500 || e.status === 401) throw e;   // 斷線或伺服器忙：保留，下次再試
        for (const x of part) {   // 整批被拒（太大、不符規則）：逐筆試，被拒的標成已處理，避免每次重送
          try { await call("POST", "push", { items: [{ c: x.c, id: x.id, u: x.u, d: x.d }] }); acked([x]); }
          catch (e2) { if (!e2.status || e2.status >= 500) throw e2; console.warn("同步被拒：", x.c, x.id, e2.message); (state.h[x.c] = state.h[x.c] || {})[x.id] = x.hs; }
        }
      }
    }
    if (batch.length) saveState();
  }

  // ---------- 拉別人的新項目，合併進本機 ----------
  function apply(items) {
    const changed = {}, same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    // 不管本機有沒有變，都記下這個項目的內容，之後才不會把它當成「本機的新變動」又傳上去
    const seen = (c, id, d) => { (state.h[c] = state.h[c] || {})[id] = hash(JSON.stringify(clean(c, d))); };
    let db = null; const D = () => db || (db = loadDb());
    const upsert = (c, arr, it, keep) => {
      const i = arr.findIndex((x) => x.id === it.d.id); seen(c, it.id, it.d);
      const next = keep && i >= 0 ? keep(arr[i], it.d) : it.d;
      if (i < 0) { arr.push(next); changed[c] = true; } else if (!same(arr[i], next)) { arr[i] = next; changed[c] = true; }
    };
    for (const it of items.collab_msgs || []) upsert("collab_msgs", D().msgs, it);
    for (const it of items.collab_tasks || []) upsert("collab_tasks", D().tasks, it);
    for (const it of items.collab_members || []) {
      const m = D().members; seen("collab_members", it.id, it.d);
      if (it.id.startsWith("add:")) { if (!m.added.some((a) => a.id === it.d.id)) { m.added.push(it.d); changed.collab_members = true; } }
      else if (!m.removed.includes(it.d.id)) { m.removed.push(it.d.id); changed.collab_members = true; }
    }
    for (const it of items.collab_reads || []) {
      const who = it.id.slice(6), r = (D().reads[who] = D().reads[who] || {});
      for (const [conv, at] of Object.entries(it.d)) if (!r[conv] || at > r[conv]) r[conv] = at;
      seen("collab_reads", it.id, D().reads[who]); changed.collab_reads = true;
    }
    if (db) {
      db.msgs.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.id < b.id ? -1 : 1));   // 訊息依時間排
      storeDb(db);
      if (R.collab && R.collab._syncTeam) R.collab._syncTeam();
    }
    if ((items.charts || []).length) {
      const g = read(GALLERY, []);
      for (const it of items.charts) upsert("charts", g, it);
      g.sort((a, b) => (a.at < b.at ? 1 : -1)); write(GALLERY, g.slice(0, 200));
    }
    if ((items.chart_uploads || []).length) {
      const u = read(UPLOADS, []);
      for (const it of items.chart_uploads) upsert("chart_uploads", u, it);
      write(UPLOADS, u);
    }
    if ((items.library_uploads || []).length) {
      const u = read(LIB_UP, []);
      // 自己還沒搬到雲端的舊檔案：伺服器的紀錄沒有內容，本機的 b64 先留著，等搬移（js/files.js migrate）
      const keep = (mine, inc) => (mine.b64 && !inc.url && !inc.deleted ? Object.assign({}, inc, { b64: mine.b64 }) : inc);
      for (const it of items.library_uploads) upsert("library_uploads", u, it, keep);
      write(LIB_UP, u);
    }
    if ((items.compare_cats || []).length) {
      const u = read(CATS, []);
      for (const it of items.compare_cats) upsert("compare_cats", u, it);
      write(CATS, u);
    }
    if ((items.comments || []).length) {
      const S = window.S; S.comments = S.comments || {};
      for (const it of items.comments) {
        const list = (S.comments[it.d.key] = S.comments[it.d.key] || []), c = { u: it.d.u, ts: it.d.ts, t: it.d.t };
        seen("comments", it.id, { key: it.d.key, u: c.u, ts: c.ts, t: c.t });
        if (!list.some((x) => x.ts === c.ts && x.u === c.u && x.t === c.t)) { list.push(c); list.sort((a, b) => (a.ts < b.ts ? -1 : a.ts > b.ts ? 1 : 0)); changed.comments = true; }
      }
      R.save();
    }
    return changed;
  }

  async function pull() {
    const changed = {};
    for (let page = 0; page < MAX_PAGES; page++) {
      const r = await call("GET", `sync?since=${state.ver}${state.after ? "&after=" + encodeURIComponent(state.after) : ""}`);
      if (Object.keys(r.items).length) {
        merging = true;
        try { Object.assign(changed, apply(r.items)); } finally { merging = false; }
      }
      state.ver = r.ver; state.after = r.more ? r.after : ""; saveState();
      if (!r.more) break;
    }
    if (changed.collab_msgs || changed.collab_tasks || changed.collab_members || changed.collab_reads) window.dispatchEvent(new CustomEvent("collabchange", { detail: { remote: true } }));
    if (Object.keys(changed).length) window.dispatchEvent(new CustomEvent("syncchange", { detail: Object.keys(changed) }));
  }

  // ---------- 排程 ----------
  // 同一時間只跑一次；正在跑時再呼叫，會等這次跑完再跑一次（剛送出的訊息才不會被跳過）
  async function tick() {
    if (!token) return false;
    if (busy) { await busy.catch(() => {}); if (busy) return busy; }
    busy = (async () => {
      setStatus({ state: "syncing" });
      try {
        await pushDirty(); await pull();
        setStatus({ state: "ok", at: new Date().toISOString(), pending: pendingMsgs(), error: "" });
        return true;
      } catch (e) {
        const offline = e.offline || (typeof navigator !== "undefined" && navigator.onLine === false);
        setStatus({ state: offline ? "offline" : "error", pending: dirty().length, error: offline ? "" : e.message });
        return false;
      } finally { busy = null; }
    })();
    return busy;
  }
  const interval = () => (R.current && R.current() === "collab" ? POLL_CHAT : POLL_IDLE);
  function loop() {
    clearTimeout(timer);
    if (!token) return;
    timer = setTimeout(async () => { if (document.visibilityState === "visible") await tick(); loop(); }, interval());
  }
  const soon = () => { if (!token || merging) return; clearTimeout(debounce); debounce = setTimeout(tick, 400); };

  window.addEventListener("collabchange", (e) => { if (!(e.detail && e.detail.remote)) soon(); });
  window.addEventListener("syncdirty", soon);
  window.addEventListener("hashchange", () => { if (token) { loop(); if (R.current() === "collab") soon(); } });
  window.addEventListener("online", soon);
  window.addEventListener("offline", () => { if (token) setStatus({ state: "offline", pending: dirty().length }); });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") soon(); });

  R.sync = {
    // 登入後由 auth.js 呼叫；只有伺服器帳號才有 token
    async start(userId, tok) {
      if (!tok) return;
      uid = userId; token = tok; warned = {};
      state = Object.assign({ ver: 0, after: "", h: {} }, read(STATE + uid, {}));
      // 本機快取被清掉了（例如清除瀏覽器資料）：快取標記對不上，就從頭向伺服器拉
      const db = loadDb(); db._cache = db._cache || {};
      if (!state.cid || db._cache[uid] !== state.cid) { state = { ver: 0, after: "", h: {}, cid: Math.random().toString(36).slice(2) }; db._cache[uid] = state.cid; storeDb(db); saveState(); }
      setStatus({ mode: "server", state: "syncing", error: "" });
      try { if (R.files) { await R.files.status(); await R.files.migrate(); } } catch (e) { console.warn("搬移舊檔案失敗：", e); }
      await tick();
      loop();
    },
    stop() { token = null; clearTimeout(timer); clearTimeout(debounce); if (R.files) R.files.reset(); setStatus({ mode: "local", state: "idle", pending: 0, error: "", at: null }); },
    enabled: () => !!token,
    now: () => tick(),        // 例如打開別人分享的圖表連結但本機還沒有時，先同步一次
    flush: () => tick(),      // 立刻推送本機變動並拉新資料；回傳是否成功
    /** 直接寫伺服器（送出訊息用）：items = [{ c, id, d }]；成功回 true，失敗 throw */
    async pushNow(items) {
      if (!token) return false;
      const part = items.map(({ c, id, d }) => { const x = clean(c, d), seen = (state.h[c] || {})[id]; return { c, id, d: x, hs: hash(JSON.stringify(x)), u: seen === undefined ? stamp(x) : Date.now() }; });
      try { await call("POST", "push", { items: part.map(({ c, id, u, d }) => ({ c, id, u, d })) }); }
      catch (e) { setStatus({ state: e.offline ? "offline" : "error", pending: dirty().length, error: e.offline ? "" : e.message }); throw e; }
      acked(part); saveState();
      setStatus({ state: "ok", at: new Date().toISOString(), pending: pendingMsgs(), error: "" });
      return true;
    },
    status: () => status,
    /** 給畫面用的一行字 */
    label() {
      const s = status, hm = (iso) => { const d = new Date(iso), p = (x) => String(x).padStart(2, "0"); return `${p(d.getHours())}:${p(d.getMinutes())}`; };
      if (!token) return { cls: "local", text: T("本機模式：不會同步給團隊") };
      if (s.state === "offline") return { cls: "warn", text: s.pending ? T("離線，{n} 則待送出", { n: s.pending }) : T("離線") };
      if (s.state === "error") return { cls: "warn", text: T("同步失敗：{e}", { e: s.error }) + (s.pending ? T("（{n} 則待送出）", { n: s.pending }) : "") };
      if (s.state === "syncing" || !s.at) return { cls: "", text: T("同步中") };
      return { cls: "ok", text: T("已同步 {t}", { t: hm(s.at) }) + (s.pending ? T("（{n} 則待送出）", { n: s.pending }) : "") };
    },
  };
})();
