/*
 * js/sync.js － 團隊共享資料同步（聊天、任務、成員、圖表庫、上傳的資料集、留言）
 *
 * 這些資料原本只存在各人瀏覽器的 localStorage，別人看不到。現在把本機當快取，背景和伺服器（api/sync.js）同步：
 *   - 本機有變動（自己送出訊息、存圖表…）→ 比對上次同步的紀錄，把有變的項目推上去
 *   - 定期向伺服器要「版本號比上次大」的項目（別人的新訊息、任務、圖表）→ 合併進本機，通知畫面重畫
 * 聊天室、圖表庫等原本的程式不用改寫法，只要在資料變動時發出 collabchange／syncdirty 事件。
 * 只有登入伺服器帳號（auth.js 的伺服器模式）時才會運作；本機模式維持原樣。
 */
(function () {
  const R = window.R;
  const COLLAB = "radar-collab-v1", GALLERY = "radar-charts-v1", UPLOADS = "radar-chartlab-uploads-v1", LIB_UP = "radar-library-uploads-v1", STATE = "radar-sync-v1:";
  const POLL_CHAT = 8000, POLL_IDLE = 30000;   // 在團隊協作頁每 8 秒、其他頁 30 秒（沒有新東西時每次只花一次資料庫呼叫）

  let uid = null, token = null, state = { ver: 0, h: {} }, timer = null, busy = false, merging = false, debounce = null, warned = {};

  // ---------- 小工具 ----------
  const hash = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
  const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || "null") || d; } catch (e) { return d; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
  const saveState = () => write(STATE + uid, state);
  const blankDb = () => ({ tasks: [], msgs: [], reads: {}, members: { added: [], removed: [] } });
  const loadDb = () => Object.assign(blankDb(), read(COLLAB, {}));
  const involved = (conv) => conv === "all" || (/^dm:/.test(conv || "") && conv.slice(3).split("|").includes(uid));
  const stamp = (d) => Date.parse(d && (d.at || d.ts) ? String(d.at || d.ts).replace(" ", "T") : "") || Date.now();   // 第一次上傳的舊資料用它自己的時間，之後的修改用現在

  // ---------- 本機資料 → 項目清單 ----------
  // 回傳 { 集合: { id: 內容 } }，只含「這個帳號有資格上傳」的項目（別人的訊息等到那個人登入時由他上傳）
  function localItems() {
    const db = loadDb(), out = { collab_msgs: {}, collab_tasks: {}, collab_members: {}, collab_reads: {}, charts: {}, chart_uploads: {}, comments: {}, library_uploads: {} };
    db.msgs.forEach((m) => { if (m.from === uid && involved(m.conv)) out.collab_msgs[m.id] = m; });
    db.tasks.forEach((t) => { if (t.by === uid || (t.assignees || []).includes(uid)) out.collab_tasks[t.id] = t; });
    (db.members.added || []).forEach((a) => (out.collab_members["add:" + a.id] = a));
    (db.members.removed || []).forEach((id) => (out.collab_members["rm:" + id] = { id }));
    if (db.reads[uid]) out.collab_reads["reads:" + uid] = db.reads[uid];
    read(GALLERY, []).forEach((c) => (out.charts[c.id] = c));
    read(UPLOADS, []).forEach((u) => { if (JSON.stringify(u).length <= 700000) out.chart_uploads[u.id] = u; else if (!warned[u.id]) { warned[u.id] = 1; R.toast(window.I18N.t("「{n}」太大，只會留在你的電腦，不會同步給團隊", { n: u.name || u.id })); } });
    read(LIB_UP, []).forEach((u) => { if (JSON.stringify(u).length <= 2097152) out.library_uploads[u.id] = u; else if (!warned[u.id]) { warned[u.id] = 1; R.toast(window.I18N.t("「{n}」太大，只會留在你的電腦，不會同步給團隊", { n: u.name || u.id })); } });
    Object.entries(window.S.comments || {}).forEach(([key, list]) => (list || []).forEach((c) => (out.comments[`${key}|${c.ts}|${c.u}|${hash(c.t || "")}`] = { key, u: c.u, ts: c.ts, t: c.t })));
    return out;
  }

  // ---------- 呼叫伺服器 ----------
  async function call(method, path, body) {
    const res = await fetch("api/v1/shared/" + path, { method, cache: "no-store", headers: { "content-type": "application/json", authorization: "Bearer " + token }, body: body ? JSON.stringify(body) : undefined });
    const j = await res.json().catch(() => null);
    if (res.ok && j && j.data) return j.data;
    const err = new Error((j && j.error && j.error.message) || "sync failed"); err.status = res.status;
    if (res.status === 401 && R.session) { R.logout(); R.toast(window.I18N.t("登入已過期，請重新登入。")); }
    throw err;
  }

  // ---------- 上傳有變動的項目 ----------
  async function pushDirty() {
    const cur = localItems(), batch = [];
    for (const [c, items] of Object.entries(cur)) {
      const seen = (state.h[c] = state.h[c] || {});
      for (const [id, d] of Object.entries(items)) {
        const hs = hash(JSON.stringify(d));
        if (seen[id] === hs) continue;
        batch.push({ c, id, d, hs, u: seen[id] === undefined ? stamp(d) : Date.now() });
      }
    }
    for (let i = 0; i < batch.length; i += 100) {
      const part = batch.slice(i, i + 100), items = part.map(({ c, id, u, d }) => ({ c, id, u, d }));
      try { await call("POST", "push", { items }); part.forEach((x) => (state.h[x.c][x.id] = x.hs)); }
      catch (e) {
        if (!e.status || e.status >= 500 || e.status === 401) throw e;   // 斷線或伺服器忙：下次再試
        for (const x of part) {   // 整批被拒（太大、不符規則）：逐筆試，被拒的標成已處理，避免每次重送
          try { await call("POST", "push", { items: [{ c: x.c, id: x.id, u: x.u, d: x.d }] }); } catch (e2) { if (!e2.status || e2.status >= 500) throw e2; console.warn("同步被拒：", x.c, x.id, e2.message); }
          state.h[x.c][x.id] = x.hs;
        }
      }
    }
    if (batch.length) saveState();
  }

  // ---------- 拉別人的新項目，合併進本機 ----------
  function apply(items) {
    const changed = {}, same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    // 不管本機有沒有變，都記下這個項目的內容，之後才不會把它當成「本機的新變動」又傳上去
    const seen = (c, id, d) => { (state.h[c] = state.h[c] || {})[id] = hash(JSON.stringify(d)); };
    let db = null; const D = () => db || (db = loadDb());
    const upsert = (c, arr, it) => { const i = arr.findIndex((x) => x.id === it.d.id); seen(c, it.id, it.d); if (i < 0) { arr.push(it.d); changed[c] = true; } else if (!same(arr[i], it.d)) { arr[i] = it.d; changed[c] = true; } };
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
      write(COLLAB, db);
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
      for (const it of items.library_uploads) upsert("library_uploads", u, it);
      write(LIB_UP, u);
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
    const r = await call("GET", "sync?since=" + state.ver);
    if (Object.keys(r.items).length) {
      merging = true;
      let changed;
      try { changed = apply(r.items); } finally { merging = false; }
      state.ver = r.ver; saveState();
      if (changed.collab_msgs || changed.collab_tasks || changed.collab_members || changed.collab_reads) window.dispatchEvent(new CustomEvent("collabchange", { detail: { remote: true } }));
      if (Object.keys(changed).length) window.dispatchEvent(new CustomEvent("syncchange", { detail: Object.keys(changed) }));
    } else if (r.ver !== state.ver) { state.ver = r.ver; saveState(); }
  }

  // ---------- 排程 ----------
  async function tick() {
    if (!token || busy) return;
    busy = true;
    try { await pushDirty(); await pull(); } catch (e) { /* 斷線或伺服器忙：下次再試，本機資料不受影響 */ } finally { busy = false; }
  }
  const interval = () => (R.current && R.current() === "collab" ? POLL_CHAT : POLL_IDLE);
  function loop() {
    clearTimeout(timer);
    if (!token) return;
    timer = setTimeout(async () => { if (document.visibilityState === "visible") await tick(); loop(); }, interval());
  }
  const soon = () => { if (!token || merging) return; clearTimeout(debounce); debounce = setTimeout(tick, 400); };

  window.addEventListener("collabchange", soon);
  window.addEventListener("syncdirty", soon);
  window.addEventListener("hashchange", () => { if (token) { loop(); if (R.current() === "collab") soon(); } });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") soon(); });

  R.sync = {
    // 登入後由 auth.js 呼叫；只有伺服器帳號才有 token
    start(userId, tok) {
      if (!tok) return;
      uid = userId; token = tok; warned = {};
      state = read(STATE + uid, { ver: 0, h: {} });
      tick().then(loop);
    },
    stop() { token = null; clearTimeout(timer); clearTimeout(debounce); },
    enabled: () => !!token,
    now: () => tick(),   // 例如打開別人分享的圖表連結但本機還沒有時，先同步一次
  };
})();
