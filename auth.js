/* auth.js — 登入、密碼、權限（原型：密碼以 SHA-256 雜湊存在瀏覽器，正式版改用 SSO） */
(function () {
  const R = window.R, D = R.D, esc = R.esc;
  const KEY = "radar-state-v1", SESS = KEY + ":session", LAST = KEY + ":last", LOCK = KEY + ":lock";
  const DEFAULT_PW = "cardif2026", MAX_TRY = 5, LOCK_MS = 30000;
  const USER_ROLE = { u1: "pm", u2: "marketing", u3: "actuary", u4: "channel", u5: "exec", u6: "investment" };
  const RANK = { 檢視: 0, 編輯: 1, 管理員: 2 }, NEED = { edit: [1, "編輯"], admin: [2, "管理員"] };

  // ---------- storage ----------
  const get = (store, k) => { try { return JSON.parse(store.getItem(k) || "null"); } catch (e) { return null; } };
  const set = (store, k, v) => { try { if (v == null) store.removeItem(k); else store.setItem(k, JSON.stringify(v)); } catch (e) {} };

  // ---------- SHA-256（同步版，file:// 與 http 都能用） ----------
  const sha256 = (str) => {
    const K = [], H0 = [];
    for (let n = 2, c = 0; c < 64; n++) {
      let prime = true;
      for (let d = 2; d * d <= n; d++) if (n % d === 0) { prime = false; break; }
      if (!prime) continue;
      const frac = (x) => ((x - Math.floor(x)) * 4294967296) | 0;
      if (c < 8) H0[c] = frac(Math.sqrt(n));
      K[c++] = frac(Math.cbrt(n));
    }
    const b = new TextEncoder().encode(str), l = b.length;
    const w = new Array(((l + 8) >> 6) * 16 + 16).fill(0);
    for (let i = 0; i < l; i++) w[i >> 2] |= b[i] << (24 - (i % 4) * 8);
    w[l >> 2] |= 0x80 << (24 - (l % 4) * 8);
    w[w.length - 1] = l * 8;
    const r = (x, k) => (x >>> k) | (x << (32 - k));
    let H = H0.slice();
    for (let j = 0; j < w.length; j += 16) {
      const m = w.slice(j, j + 16); let [a, bb, c, d, e, f, g, h] = H;
      for (let i = 0; i < 64; i++) {
        if (i >= 16) { const x = m[i - 15], y = m[i - 2]; m[i] = (m[i - 16] + (r(x, 7) ^ r(x, 18) ^ (x >>> 3)) + m[i - 7] + (r(y, 17) ^ r(y, 19) ^ (y >>> 10))) | 0; }
        const t1 = (h + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + m[i]) | 0;
        const t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & bb) ^ (a & c) ^ (bb & c))) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = bb; bb = a; a = (t1 + t2) | 0;
      }
      H = [a, bb, c, d, e, f, g, h].map((x, i) => (x + H[i]) | 0);
    }
    return H.map((x) => (x >>> 0).toString(16).padStart(8, "0")).join("");
  };
  const hash = (uid, pw) => sha256(`radar:${uid}:${pw}`);

  // ---------- accounts & permissions ----------
  R.session = null;
  R.account = (uid) => { let a = S.users.find((x) => x.id === uid); if (!a) { a = { id: uid, perm: "檢視" }; S.users.push(a); } return a; };
  R.perm = () => (R.session ? R.account(R.session.uid).perm : "檢視");
  R.can = (need) => RANK[R.perm()] >= NEED[need][0];
  R.permName = (need) => NEED[need][1];
  R.hasCustomPw = (uid) => !!R.account(uid).pw;
  const checkPw = (uid, pw) => { const a = R.account(uid); return a.pw ? a.pw === hash(uid, pw) : pw === DEFAULT_PW; };
  R.resetPw = (uid) => { delete R.account(uid).pw; R.save(); };
  R.applyPerm = () => { document.documentElement.dataset.perm = R.perm(); };

  // 標了 data-need 的按鈕：權限不足時攔下點擊並說明
  document.addEventListener("click", (e) => {
    const t = e.target.closest("[data-need]");
    if (!t || !R.session || R.can(t.dataset.need)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    R.toast(`這個操作需要「${R.permName(t.dataset.need)}」權限，你目前是「${R.perm()}」。如需調整請洽管理員。`);
  }, true);

  // ---------- login screen ----------
  const BRAND = `<svg width="34" height="34" viewBox="0 0 30 30" aria-hidden="true"><circle cx="15" cy="15" r="13" fill="none" stroke="var(--accent)" stroke-width="1.5"/><circle cx="15" cy="15" r="8" fill="none" stroke="var(--accent)" stroke-width="1" opacity=".55"/><path d="M15 15 L15 2 A13 13 0 0 1 26.3 8.5 Z" fill="var(--accent)" opacity=".28"/><circle cx="21" cy="9.5" r="2" fill="var(--crit)"/><circle cx="15" cy="15" r="1.6" fill="var(--accent)"/></svg>`;
  let lockTimer;
  const renderLogin = () => {
    const box = document.getElementById("login");
    const last = get(localStorage, LAST);
    box.innerHTML = `<div class="login-card">
      <div class="login-brand">${BRAND}<div><b>商品情報雷達</b><span>Product Intel</span></div></div>
      <div><h1>登入</h1><p class="small ink2">法國巴黎人壽・商品開發團隊</p></div>
      <form id="lgForm" novalidate>
        <div class="field"><label for="lgUser">使用者</label><select id="lgUser" autocomplete="username"><option value="">請選擇使用者</option>${D.TEAM.map((m) => `<option value="${m.id}" ${m.id === last ? "selected" : ""}>${esc(m.name)}・${esc(m.role)}</option>`).join("")}</select></div>
        <div class="field"><label for="lgPw">密碼</label><div class="pw-wrap"><input type="password" id="lgPw" autocomplete="current-password"><button type="button" class="pw-eye" id="lgEye" aria-label="顯示密碼" aria-pressed="false">顯示</button></div></div>
        <label class="row small"><input type="checkbox" id="lgRem" checked> 記住我，下次開啟自動登入</label>
        <p class="login-err" id="lgErr" role="alert"></p>
        <button class="btn primary login-btn" id="lgBtn" type="submit">登入</button>
      </form>
      <p class="note">忘記密碼請聯絡管理員，在「後台管理 › 使用者與權限」重設。</p>
    </div>
    <div class="login-foot">3-1 商品與市場情報助手・原型版本 v0.9</div>`;
    const f = box.querySelector("#lgForm"), user = f.querySelector("#lgUser"), pw = f.querySelector("#lgPw"), err = f.querySelector("#lgErr"), btn = f.querySelector("#lgBtn");
    const eye = f.querySelector("#lgEye");
    eye.onclick = () => { const show = pw.type === "password"; pw.type = show ? "text" : "password"; eye.textContent = show ? "隱藏" : "顯示"; eye.setAttribute("aria-pressed", show); eye.setAttribute("aria-label", show ? "隱藏密碼" : "顯示密碼"); pw.focus(); };
    user.onchange = () => { err.textContent = ""; pw.focus(); };
    pw.oninput = () => { if (!lockTimer) err.textContent = ""; };
    const lockTick = () => {
      clearInterval(lockTimer); lockTimer = null;
      const tick = () => {
        const lk = get(localStorage, LOCK) || {}, left = Math.ceil(((lk.until || 0) - Date.now()) / 1000);
        if (left > 0) { btn.disabled = true; err.textContent = `密碼錯誤次數過多，請 ${left} 秒後再試。`; return; }
        clearInterval(lockTimer); lockTimer = null; btn.disabled = false; err.textContent = "";
        if (lk.until) set(localStorage, LOCK, null);
      };
      tick(); if (btn.disabled) lockTimer = setInterval(tick, 1000);
    };
    lockTick();
    f.onsubmit = (e) => {
      e.preventDefault();
      if (btn.disabled) return;
      if (!user.value) { err.textContent = "請先選擇使用者。"; user.focus(); return; }
      if (!pw.value) { err.textContent = "請輸入密碼。"; pw.focus(); return; }
      if (!checkPw(user.value, pw.value)) {
        const lk = get(localStorage, LOCK) || { n: 0 }; lk.n = (lk.n || 0) + 1;
        if (lk.n >= MAX_TRY) { lk.n = 0; lk.until = Date.now() + LOCK_MS; }
        set(localStorage, LOCK, lk);
        pw.select();
        if (lk.until) lockTick(); else err.textContent = `密碼不正確，還可以再試 ${MAX_TRY - lk.n} 次。`;
        return;
      }
      set(localStorage, LOCK, null);
      set(localStorage, LAST, user.value);
      const s = { uid: user.value };
      set(f.querySelector("#lgRem").checked ? localStorage : sessionStorage, SESS, s);
      // 登入時切到帳號對應的角色；重新整理（自動登入）時保留示範角色選單的選擇
      if (USER_ROLE[s.uid]) window.setCurrentRole(USER_ROLE[s.uid]);
      start(s);
      R.audit("登入", R.me().role);
      R.toast(`歡迎，${R.me().name}`);
    };
    (user.value ? pw : user).focus();
  };

  // ---------- user menu ----------
  const renderUser = () => {
    const me = R.me();
    document.getElementById("userAv").textContent = me.name.slice(0, 1);
    document.getElementById("userName").textContent = me.name;
    document.getElementById("userPop").innerHTML = `<div class="pop-h"><div class="row" style="flex-wrap:nowrap;gap:10px"><span class="avatar">${esc(me.name.slice(0, 1))}</span><div style="min-width:0"><b>${esc(me.name)}</b><div class="small muted">${esc(me.role)}</div></div></div><span class="chip">${esc(R.perm())}</span></div>
      <div class="menu"><button id="umPw">修改密碼</button><button id="umOut">登出</button></div>`;
    document.getElementById("umPw").onclick = () => { document.getElementById("userPop").hidden = true; pwDialog(); };
    document.getElementById("umOut").onclick = () => R.logout();
  };
  const pwDialog = () => R.openSheet({ title: "修改密碼", modal: true, body: `
    <form class="stack" id="pwForm" novalidate>
      <input type="text" autocomplete="username" value="${esc(R.me().name)}" hidden>
      <div class="field"><label for="pwOld">目前密碼</label><input type="password" id="pwOld" autocomplete="current-password"></div>
      <div class="field"><label for="pwNew">新密碼</label><input type="password" id="pwNew" autocomplete="new-password"><span class="note">至少 6 個字元</span></div>
      <div class="field"><label for="pwNew2">再輸入一次新密碼</label><input type="password" id="pwNew2" autocomplete="new-password"></div>
      <p class="login-err" id="pwErr" role="alert"></p>
      <div class="row"><button class="btn primary" type="submit">儲存新密碼</button><button class="btn" type="button" data-close>取消</button></div>
    </form>`,
    mount: (el) => {
      const f = el.querySelector("#pwForm"), msg = el.querySelector("#pwErr"), v = (id) => el.querySelector(id).value;
      f.querySelector("[data-close]").onclick = R.closeLayer;
      el.querySelector("#pwOld").focus();
      f.onsubmit = (e) => {
        e.preventDefault();
        const uid = R.session.uid;
        if (!checkPw(uid, v("#pwOld"))) { msg.textContent = "目前密碼不正確。"; return; }
        if (v("#pwNew").length < 6) { msg.textContent = "新密碼至少要 6 個字元。"; return; }
        if (v("#pwNew") !== v("#pwNew2")) { msg.textContent = "兩次輸入的新密碼不一樣。"; return; }
        if (v("#pwNew") === v("#pwOld")) { msg.textContent = "新密碼不能和目前密碼相同。"; return; }
        R.account(uid).pw = hash(uid, v("#pwNew")); R.save(); R.audit("修改密碼", "");
        R.closeLayer(); R.toast("密碼已更新");
      };
    } });

  // ---------- session ----------
  const start = (s) => {
    R.session = s;
    document.getElementById("login").hidden = true;
    document.getElementById("login").innerHTML = "";
    document.getElementById("app").hidden = false;
    R.applyPerm(); renderUser(); R.route(); R.renderBell();
  };
  R.renderUser = renderUser;
  R.logout = () => {
    R.audit("登出", "");
    set(localStorage, SESS, null); set(sessionStorage, SESS, null);
    R.session = null;
    R.closeLayer();
    const tour = document.querySelector(".tour"); if (tour) tour.remove();
    document.getElementById("userPop").hidden = true;
    document.getElementById("view").innerHTML = "";
    document.getElementById("app").hidden = true;
    history.replaceState(null, "", location.pathname + location.search);
    document.getElementById("login").hidden = false;
    renderLogin();
  };
  R.authBoot = () => {
    const s = get(sessionStorage, SESS) || get(localStorage, SESS);
    if (s && D.TEAM.some((m) => m.id === s.uid)) start(s);
    else { document.getElementById("login").hidden = false; renderLogin(); }
  };
})();
