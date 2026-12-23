/* auth.js — 登入、密碼、權限、個人帳戶資料。
 * 兩種模式：伺服器有設定帳號資料庫時（api/acct.js），帳號、密碼、權限存在伺服器，跨裝置一致；
 * 沒有設定時退回本機模式（存在這個瀏覽器，密碼以 SHA-256 雜湊保存），網站照常可用。 */
(function () {
  const R = window.R, D = R.D, esc = R.esc;
  const KEY = "radar-state-v1", SESS = KEY + ":session", LAST = KEY + ":last", LOCK = KEY + ":lock";
  const DEFAULT_PW = "cardif2026", MAX_TRY = 5, LOCK_MS = 30000;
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


  const t = (s, vars) => window.I18N.t(s, vars);

  // ---------- accounts & permissions ----------
  R.session = null;
  R.account = (uid) => { let a = S.users.find((x) => x.id === uid); if (!a) { a = { id: uid, perm: "檢視" }; S.users.push(a); } return a; };
  R.perm = () => (R.session ? R.account(R.session.uid).perm : "檢視");
  R.can = (need) => RANK[R.perm()] >= NEED[need][0];
  R.permName = (need) => NEED[need][1];
  R.hasCustomPw = (uid) => !!R.account(uid).pw;
  const checkPw = (uid, pw) => { const a = R.account(uid); return a.pw ? a.pw === hash(uid, pw) : pw === DEFAULT_PW; };
  R.resetPw = (uid) => { const a = R.account(uid); delete a.pw; delete a.pwChangedAt; R.save(); };
  R.applyPerm = () => { document.documentElement.dataset.perm = R.perm(); };

  // ---------- 伺服器帳號（api/acct.js）----------
  // SRV.on：啟動時問 api/v1/auth/status 決定。登入後 token 放在 session（記住我＝localStorage，否則 sessionStorage）。
  // 伺服器回來的資料一律寫進 S.users（當成快取），所以下面所有同步讀取（profile、prefs、R.can…）都不用改。
  const SRV = { on: false, token: null };
  const PERM_ZH = { admin: "管理員", editor: "編輯", viewer: "檢視" }, PERM_EN = { 管理員: "admin", 編輯: "editor", 檢視: "viewer" };
  const apiErr = (message, code, status, retry) => Object.assign(new Error(message), { code, status, retry });
  const api = async (method, path, body) => {
    let res;
    try {
      res = await fetch("api/v1/" + path, { method, cache: "no-store", headers: Object.assign({ "content-type": "application/json" }, SRV.token ? { authorization: "Bearer " + SRV.token } : {}), body: body ? JSON.stringify(body) : undefined });
    } catch (e) { throw apiErr("連線失敗，請檢查網路後再試。", "network", 0); }
    const j = await res.json().catch(() => null);
    if (res.ok && j && "data" in j) return j.data;
    const e = (j && j.error) || {};
    if (res.status === 401 && SRV.token && path !== "auth/login") { SRV.token = null; if (R.session) { R.logout(); R.toast(t("登入已過期，請重新登入。")); } }
    throw apiErr(e.message || "伺服器暫時無法處理，請稍後再試。", e.code || "error", res.status, e.retry_after);
  };
  const syncUser = (u) => {
    const a = R.account(u.user_id);
    a.perm = PERM_ZH[u.perm] || "檢視";
    a.profile = { name: u.name, email: u.contact_email || "", ext: u.ext || "", title: u.title || "", color: u.avatar_color || AVATAR_COLORS[0] };
    a.prefs = { theme: u.theme || "system", lang: u.lang || "" };
    if ("pw_changed_at" in u) { a.pwChangedAt = u.pw_changed_at; if (u.pw_changed_at) a.pw = "server"; else delete a.pw; }   // 伺服器不給雜湊；有改過密碼就標記「已自訂」
    if (u.logins) a.logins = u.logins;
    if (u.last_login !== undefined) a.lastLogin = u.last_login;
  };
  R.authToken = () => SRV.token;   // 檔案上傳與 AI 相關的請求帶著它（AI：登入的人不用再輸入團隊密碼，F185）
  const loadRoster = async () => (await api("GET", "users")).forEach(syncUser);
  const DEMO_EMAIL = "pm@radar.demo";   // 唯一的示範帳號（F184）
  // 舊的瀏覽器資料：拿掉停用的示範帳號（u2–u6）與舊的示範姓名，示範帳號改成管理員（只做一次）
  if (!S.soloAcct) {
    S.users = S.users.filter((x) => !/^u[2-6]$/.test(x.id));
    const a = R.account("u1"); a.perm = "管理員"; if (a.profile && a.profile.name === "林品妍") a.profile.name = "示範帳號";
    S.soloAcct = 1; R.save();
  }
  let adminAt = 0;

  // ---------- 帳號資料層 ----------
  // 原型：資料存在這個瀏覽器的 localStorage（S.users）。接上 Supabase 登入後，只要換掉 R.acct 裡面的實作，
  // 個人帳戶頁、使用者選單、後台管理都不用改（對照見後端交接第 2 批的帳號系統文件）。
  const AVATAR_COLORS = ["#14594a", "#2a78d6", "#4a3aa7", "#c2541f", "#b42323", "#48514c"];
  const PREF_DEFAULT = { theme: "system", lang: "" }; // lang 空白＝還沒設定，登入時沿用登入畫面選的語言
  const PW_RULES = [
    { id: "len", label: "至少 8 個字", ok: (pw) => pw.length >= 8 },
    { id: "mix", label: "包含英文和數字", ok: (pw) => /[A-Za-z]/.test(pw) && /\d/.test(pw) },
  ];
  const device = () => {
    const ua = navigator.userAgent;
    const os = /iPhone|iPad/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Mac OS X/.test(ua) ? "macOS" : /Windows/.test(ua) ? "Windows" : "其他系統";
    const br = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "瀏覽器";
    return `${br}・${os}`;
  };
  R.acct = {
    AVATAR_COLORS, PW_RULES,
    profile(uid) {
      const tm = D.TEAM.find((x) => x.id === uid);
      const a = R.account(uid), p = a.profile || {};
      return { id: uid, known: !!tm, name: p.name || (tm ? tm.name : uid), email: p.email || "", ext: p.ext || "", title: p.title || "",
        color: p.color || AVATAR_COLORS[0], perm: a.perm,
        customPw: !!a.pw, pwChangedAt: a.pwChangedAt || null };
    },
    mode: () => (SRV.on ? "server" : "local"),
    // 會改資料的函式回傳錯誤訊息（字串）或 null；伺服器模式回傳 Promise，呼叫端一律用 await
    updateProfile(uid, patch) {
      const name = String(patch.name || "").trim(), email = String(patch.email || "").trim(), ext = String(patch.ext || "").trim(), title = String(patch.title || "").trim();
      if (!name) return "請輸入姓名。";
      if (name.length > 20) return "姓名最多 20 個字。";
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return "Email 格式不正確。";
      if (ext && !/^\d{1,6}$/.test(ext)) return "分機只能是 1–6 位數字。";
      if (title.length > 30) return "職稱最多 30 個字。";
      const color = AVATAR_COLORS.includes(patch.color) ? patch.color : (R.account(uid).profile || {}).color;
      if (SRV.on) return api("PATCH", "me", { name, contact_email: email, ext, title, avatar_color: color }).then((u) => { syncUser(u); R.save(); return null; }, (e) => e.message);
      R.account(uid).profile = { name, email, ext, title, color };
      R.save();
      return null;
    },
    changePassword(uid, oldPw, newPw, confirm) {
      if (!SRV.on && !checkPw(uid, oldPw)) return "目前密碼不正確。";   // 伺服器模式由伺服器驗證目前密碼
      const bad = PW_RULES.find((r) => !r.ok(newPw));
      if (bad) return t("新密碼需要{rule}。", { rule: t(bad.label) });
      if (newPw === oldPw) return "新密碼不能和目前密碼相同。";
      if (newPw !== confirm) return "兩次輸入的新密碼不一樣。";
      if (SRV.on) return api("POST", "me/password", { current_password: oldPw, new_password: newPw }).then((r) => { const a = R.account(uid); a.pwChangedAt = r.pw_changed_at; a.pw = "server"; R.save(); return null; }, (e) => e.message);
      const a = R.account(uid);
      a.pw = hash(uid, newPw); a.pwChangedAt = new Date().toISOString();
      R.save();
      return null;
    },
    // 1 弱、2 中、3 強
    strength(pw) {
      if (!pw) return 0;
      let s = 0;
      if (pw.length >= 8) s++;
      if (pw.length >= 12) s++;
      if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) s++;
      if (/\d/.test(pw)) s++;
      if (/[^A-Za-z0-9]/.test(pw)) s++;
      return s <= 2 ? 1 : s === 3 ? 2 : 3;
    },
    prefs(uid) { return Object.assign({}, PREF_DEFAULT, R.account(uid).prefs || {}); },
    updatePrefs(uid, patch) {
      const a = R.account(uid); a.prefs = Object.assign({}, PREF_DEFAULT, a.prefs || {}, patch); R.save(); applyPrefs(a.prefs, patch);
      if (SRV.on && SRV.token && (!R.session || uid === R.session.uid)) api("PATCH", "me", { theme: a.prefs.theme, lang: a.prefs.lang }).catch(() => {});   // 先套用畫面，再在背景存到伺服器
    },
    logins(uid) { const a = R.account(uid); return a.logins || (a.lastLogin ? [{ ts: a.lastLogin }] : []); },
    refreshLogins() { return SRV.on ? api("GET", "me/logins").then((l) => { R.account(R.session.uid).logins = l; }, () => {}) : Promise.resolve(); },
    // 後台：伺服器模式先向伺服器要最新的名單（含上次登入、是否還在用預設密碼）
    adminStale: () => SRV.on && Date.now() - adminAt > 20000,
    refreshAdminUsers() { return SRV.on ? api("GET", "admin/users").then((l) => { l.forEach(syncUser); adminAt = Date.now(); }, () => { adminAt = Date.now(); }) : Promise.resolve(); },
    rememberedHere() { return !!get(localStorage, SESS); },
    // 這台裝置不再自動登入：把登入狀態從 localStorage 移到 sessionStorage（關掉分頁就登出）
    forgetDevice() { const s = get(localStorage, SESS); if (s) { set(sessionStorage, SESS, s); set(localStorage, SESS, null); } },
    // 管理員用
    setPerm(uid, perm) {
      if (SRV.on) return api("PATCH", "admin/users/" + uid, { perm: PERM_EN[perm] }).then((u) => { syncUser(u); R.save(); return null; }, (e) => (e.code === "last_admin" ? "至少要保留一位管理員" : e.message));
      const u = R.account(uid);
      if (u.perm === "管理員" && perm !== "管理員" && S.users.filter((x) => x.perm === "管理員").length <= 1) return "至少要保留一位管理員";
      u.perm = perm; R.save(); return null;
    },
    resetPassword(uid) {
      if (SRV.on) return api("POST", "admin/users/" + uid + "/reset-password").then(() => { const a = R.account(uid); delete a.pw; a.pwChangedAt = null; R.save(); return null; }, (e) => e.message);
      R.resetPw(uid); return null;
    },
  };
  // 這些舊函式改用新的帳號資料，其他頁面（指派、協作、操作紀錄）會跟著顯示修改後的姓名；不在成員名單裡的（停用、移除的帳號）寫「其他成員」
  R.user = (id) => { const p = R.acct.profile(id); return { id, name: p.known ? p.name : t("其他成員") }; };
  R.avatar = (uid, cls = "") => { const p = R.acct.profile(uid); return `<span class="avatar ${cls}" style="background:${p.color};color:#fff" aria-hidden="true">${esc(p.name.slice(0, 1))}</span>`; };

  // ---------- 外觀與語言 ----------
  const THEME_KEY = "radar-theme";
  R.applyTheme = (theme) => {
    const root = document.documentElement;
    if (theme === "light" || theme === "dark") root.dataset.theme = theme; else delete root.dataset.theme;
    try { localStorage.setItem(THEME_KEY, theme || "system"); } catch (e) { /* 忽略 */ }
  };
  try { R.applyTheme(localStorage.getItem(THEME_KEY) || "system"); } catch (e) { /* 忽略 */ }
  // only：只套用這次有改的項目（登入時全部套用）
  function applyPrefs(p, only) {
    if (!only || "theme" in only) R.applyTheme(p.theme);
    if ((!only || "lang" in only) && p.lang && p.lang !== window.I18N.lang) window.I18N.setLang(p.lang);
  }
  R.applyPrefs = applyPrefs;

  // 標了 data-need 的按鈕：權限不足時攔下點擊並說明
  document.addEventListener("click", (e) => {
    const el = e.target.closest("[data-need]");
    if (!el || !R.session || R.can(el.dataset.need)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    R.toast(t("這個操作需要「{need}」權限，你目前是「{perm}」。如需調整請洽管理員。", { need: t(R.permName(el.dataset.need)), perm: t(R.perm()) }));
  }, true);

  // ---------- login screen ----------
  const BRAND = `<img src="assets/brand/logo.svg" width="40" height="40" alt="">`; // 同頁首 Logo
  let lockTimer;
  const langSwitch = () => `<div class="seg" role="group" aria-label="${esc(t("語言"))}"><button type="button" data-ui-lang="zh" aria-pressed="${window.I18N.lang === "zh"}">中文</button><button type="button" data-ui-lang="en" aria-pressed="${window.I18N.lang === "en"}">English</button></div>`;
  // 登入成功後（兩種模式共用）：記住登入狀態、套用個人偏好、進首頁
  const finishLogin = (s, remember, to) => {
    set(remember ? localStorage : sessionStorage, SESS, s);
    if (!R.acct.prefs(s.uid).lang) { if (SRV.on) R.acct.updatePrefs(s.uid, { lang: window.I18N.lang }); else { const a = R.account(s.uid); a.prefs = Object.assign({}, a.prefs, { lang: window.I18N.lang }); R.save(); } }
    applyPrefs(R.acct.prefs(s.uid));
    history.replaceState(null, "", location.pathname + location.search + "#" + (to || "home")); // 登入後先到首頁（demo 連結直接到商品資料庫）
    start(s);
    R.audit("登入", "");
    R.toast(t("歡迎，{name}", { name: R.me().name }));
    if (R.tourHint && !to) setTimeout(R.tourHint, 1200);   // 這台電腦第一次登入：角落問一句要不要看導覽（F181）
  };
  const renderLogin = () => {
    const box = document.getElementById("login");
    const last0 = get(localStorage, LAST), last = /^(marketing|actuary|channel|investment|exec)@radar\.demo$/.test(last0 || "") ? "" : last0;   // 停用的示範帳號不帶入
    box.innerHTML = `<div class="login-card">
      <div class="login-brand">${BRAND}<div><b>${t("市場數據整合系統")}</b><span>Market Data Integration</span></div></div>
      <div><h1>${t("登入")}</h1><p class="small ink2">${t("法國巴黎人壽・商品開發團隊")}</p></div>
      <form id="lgForm" novalidate>
        ${SRV.on
          ? `<div class="field"><label for="lgUser">Email</label><input type="email" id="lgUser" autocomplete="username" inputmode="email" value="${esc(last || "")}" placeholder="name@radar.demo"></div>
        <div class="row small" style="gap:6px"><button type="button" class="chip btnlike" data-demo="${DEMO_EMAIL}">${t("示範帳號")}</button></div>`
          : `<div class="field"><label for="lgUser">${t("使用者")}</label><select id="lgUser" autocomplete="username"><option value="">${t("請選擇使用者")}</option>${D.TEAM.map((m) => { const u = R.user(m.id); return `<option value="${m.id}" ${m.id === last ? "selected" : ""}>${esc(u.name)}</option>`; }).join("")}</select></div>`}
        <div class="field"><label for="lgPw">${t("密碼")}</label><div class="pw-wrap"><input type="password" id="lgPw" autocomplete="current-password"><button type="button" class="pw-eye" id="lgEye" aria-label="${t("顯示密碼")}" aria-pressed="false">${t("顯示")}</button></div></div>
        <label class="row small"><input type="checkbox" id="lgRem" checked> ${t("記住我，下次開啟自動登入")}</label>
        <p class="login-err" id="lgErr" role="alert"></p>
        <button class="btn primary login-btn" id="lgBtn" type="submit">${t("登入")}</button>
      </form>
      <p class="note">${t("忘記密碼請聯絡管理員，在「後台管理 › 使用者與權限」重設。")}</p>
    </div>
    <div class="login-foot row" style="justify-content:center">${langSwitch()}<span>${t("3-1 商品與市場情報助手・原型版本 v0.9")}</span></div>`;
    box.querySelectorAll("[data-ui-lang]").forEach((b) => (b.onclick = () => { window.I18N.setLang(b.dataset.uiLang); renderLogin(); }));
    const f = box.querySelector("#lgForm"), user = f.querySelector("#lgUser"), pw = f.querySelector("#lgPw"), err = f.querySelector("#lgErr"), btn = f.querySelector("#lgBtn");
    const eye = f.querySelector("#lgEye");
    eye.onclick = () => { const show = pw.type === "password"; pw.type = show ? "text" : "password"; eye.textContent = t(show ? "隱藏" : "顯示"); eye.setAttribute("aria-pressed", show); eye.setAttribute("aria-label", t(show ? "隱藏密碼" : "顯示密碼")); pw.focus(); };
    user.onchange = () => { err.textContent = ""; if (!SRV.on) pw.focus(); };
    box.querySelectorAll("[data-demo]").forEach((b) => (b.onclick = () => { user.value = b.dataset.demo; err.textContent = ""; pw.focus(); }));
    pw.oninput = () => { if (!lockTimer) err.textContent = ""; };
    const lockTick = () => {
      clearInterval(lockTimer); lockTimer = null;
      const tick = () => {
        const lk = get(localStorage, LOCK) || {}, left = Math.ceil(((lk.until || 0) - Date.now()) / 1000);
        if (left > 0) { btn.disabled = true; err.textContent = t("密碼錯誤次數過多，請 {n} 秒後再試。", { n: left }); return; }
        clearInterval(lockTimer); lockTimer = null; btn.disabled = false; err.textContent = "";
        if (lk.until) set(localStorage, LOCK, null);
      };
      tick(); if (btn.disabled) lockTimer = setInterval(tick, 1000);
    };
    lockTick();
    f.onsubmit = async (e) => {
      e.preventDefault();
      if (btn.disabled) return;
      if (!user.value.trim()) { err.textContent = t(SRV.on ? "請輸入 Email。" : "請先選擇使用者。"); user.focus(); return; }
      if (!pw.value) { err.textContent = t("請輸入密碼。"); pw.focus(); return; }
      if (SRV.on) {   // 伺服器模式：Email＋密碼交給伺服器驗證（錯 5 次鎖 30 秒也由伺服器計算）
        btn.disabled = true;
        try {
          const r = await api("POST", "auth/login", { email: user.value.trim(), password: pw.value, device: device() });
          SRV.token = r.token; syncUser(r.user); set(localStorage, LOCK, null); set(localStorage, LAST, user.value.trim());
          await loadRoster().catch(() => {});
          finishLogin({ uid: r.user.user_id, token: r.token }, f.querySelector("#lgRem").checked);
        } catch (e2) {
          btn.disabled = false; pw.select();
          if (e2.code === "locked") { set(localStorage, LOCK, { n: 0, until: Date.now() + (e2.retry || 30) * 1000 }); lockTick(); } else err.textContent = t(e2.message);
        }
        return;
      }
      if (!checkPw(user.value, pw.value)) {
        const lk = get(localStorage, LOCK) || { n: 0 }; lk.n = (lk.n || 0) + 1;
        if (lk.n >= MAX_TRY) { lk.n = 0; lk.until = Date.now() + LOCK_MS; }
        set(localStorage, LOCK, lk);
        pw.select();
        if (lk.until) lockTick(); else err.textContent = t("密碼不正確，還可以再試 {n} 次。", { n: MAX_TRY - lk.n });
        return;
      }
      set(localStorage, LOCK, null);
      set(localStorage, LAST, user.value);
      const s = { uid: user.value };
      // 登入紀錄（保留最近 10 次）
      const a = R.account(s.uid);
      a.logins = [{ ts: new Date().toISOString(), device: device() }].concat(a.logins || []).slice(0, 10);
      R.save();
      finishLogin(s, f.querySelector("#lgRem").checked);
    };
    (user.value ? pw : user).focus();
  };

  // ---------- user menu ----------
  const seg = (name, cur, opts) => `<div class="seg" role="group" aria-label="${esc(t(name))}">${opts.map(([v, label]) => `<button type="button" data-um-${name === "外觀" ? "theme" : "lang"}="${v}" aria-pressed="${cur === v}">${label}</button>`).join("")}</div>`;
  const renderUser = () => {
    const uid = R.session.uid, p = R.acct.profile(uid), pref = R.acct.prefs(uid);
    const av = document.getElementById("userAv");
    av.textContent = p.name.slice(0, 1); av.style.background = p.color; av.style.color = "#fff";
    document.getElementById("userName").textContent = p.name;
    const pop = document.getElementById("userPop");
    // 最上方的個人資訊整塊可點，前往「個人帳戶」（路由同主選單的 #account）；這裡不顯示權限標籤，權限邏輯不變
    pop.innerHTML = `<div class="um-head"><a class="um-me" href="#account" aria-label="${esc(t("前往個人帳戶"))}">${R.avatar(uid)}<span class="um-me-t"><b>${esc(p.name)}</b></span><span class="um-go" aria-hidden="true">›</span></a></div>
      <div class="menu"><button type="button" id="umPw">${t("修改密碼")}</button><button type="button" id="umAi">${t("AI 設定")}</button></div>
      <div class="um-prefs"><div class="um-row"><span class="small ink2">${t("外觀")}</span>${seg("外觀", pref.theme, [["light", t("淺色")], ["dark", t("深色")], ["system", t("跟隨系統")]])}</div>
        <div class="um-row"><span class="small ink2">${t("語言")}</span>${seg("語言", pref.lang || window.I18N.lang, [["zh", "中文"], ["en", "English"]])}</div>
        ${R.setFontSize ? `<div class="um-row"><span class="small ink2">${t("文字大小")}</span><div class="seg" role="group" aria-label="${esc(t("文字大小"))}">${[["s", "小"], ["m", "中"], ["l", "大"]].map(([v, label]) => `<button type="button" data-um-fs="${v}" data-fs-set="${v}" aria-pressed="${R.fontSize() === v}">${t(label)}</button>`).join("")}</div></div>` : ""}</div>
      <div class="menu">${R.tour ? `<button type="button" id="umTour">${t("使用教學")}</button>` : ""}<button type="button" id="umOut">${t("登出")}</button></div>`;
    const close = () => { pop.hidden = true; document.getElementById("userBtn").setAttribute("aria-expanded", "false"); };
    pop.querySelector(".um-me").onclick = close;
    pop.querySelector("#umPw").onclick = () => { close(); R.pwDialog(); };
    pop.querySelector("#umAi").onclick = () => { close(); R.aiSheet(); }; // AI 設定：連線狀態、團隊密碼、切換模型（boot.js）
    pop.querySelector("#umOut").onclick = () => R.logout();
    const tourB = pop.querySelector("#umTour"); if (tourB) tourB.onclick = () => { close(); R.tour(0); };
    pop.querySelectorAll("[data-um-fs]").forEach((b) => (b.onclick = (e) => { e.stopPropagation(); R.setFontSize(b.dataset.umFs); }));   // 全站字體（F63）：跟比較表的「小／中／大」是同一個設定
    pop.querySelectorAll("[data-um-theme]").forEach((b) => (b.onclick = (e) => { e.stopPropagation(); R.acct.updatePrefs(uid, { theme: b.dataset.umTheme }); renderUser(); }));
    pop.querySelectorAll("[data-um-lang]").forEach((b) => (b.onclick = (e) => { e.stopPropagation(); R.acct.updatePrefs(uid, { lang: b.dataset.umLang }); }));
  };

  // ---------- 修改密碼視窗 ----------
  const eyeBtn = (id) => `<button type="button" class="pw-eye" data-eye="${id}" aria-label="${t("顯示密碼")}" aria-pressed="false">${t("顯示")}</button>`;
  R.pwDialog = () => R.openSheet({ title: t("修改密碼"), modal: true, body: `
    <form class="stack" id="pwForm" novalidate>
      <input type="text" autocomplete="username" value="${esc(R.me().name)}" hidden>
      <div class="field"><label for="pwOld">${t("目前密碼")}</label><div class="pw-wrap"><input type="password" id="pwOld" autocomplete="current-password">${eyeBtn("pwOld")}</div></div>
      <div class="field"><label for="pwNew">${t("新密碼")}</label><div class="pw-wrap"><input type="password" id="pwNew" autocomplete="new-password" aria-describedby="pwRules">${eyeBtn("pwNew")}</div>
        <div class="pw-meter" aria-hidden="true"><i></i><i></i><i></i></div><span class="small ink2" id="pwStr"></span>
        <ul class="pw-rules" id="pwRules">${PW_RULES.map((r) => `<li data-rule="${r.id}">${t(r.label)}</li>`).join("")}<li data-rule="diff">${t("不能和目前密碼相同")}</li></ul></div>
      <div class="field"><label for="pwNew2">${t("確認新密碼")}</label><div class="pw-wrap"><input type="password" id="pwNew2" autocomplete="new-password">${eyeBtn("pwNew2")}</div><span class="small" id="pwMatch"></span></div>
      <p class="login-err" id="pwErr" role="alert"></p>
      <div class="row" style="justify-content:flex-end"><button class="btn" type="button" data-close>${t("取消")}</button><button class="btn primary" type="submit">${t("儲存新密碼")}</button></div>
    </form>`,
    mount: (el) => {
      const f = el.querySelector("#pwForm"), msg = el.querySelector("#pwErr"), $ = (id) => el.querySelector(id);
      f.querySelector("[data-close]").onclick = R.closeLayer;
      f.querySelectorAll("[data-eye]").forEach((b) => (b.onclick = () => {
        const inp = $("#" + b.dataset.eye), show = inp.type === "password";
        inp.type = show ? "text" : "password"; b.textContent = t(show ? "隱藏" : "顯示"); b.setAttribute("aria-pressed", show); b.setAttribute("aria-label", t(show ? "隱藏密碼" : "顯示密碼"));
      }));
      const STR = ["", "弱", "中等", "強"];
      const live = () => {
        const o = $("#pwOld").value, n = $("#pwNew").value, c = $("#pwNew2").value, s = R.acct.strength(n);
        const meter = $(".pw-meter"); meter.dataset.s = s;
        $("#pwStr").textContent = n ? t("強度：{s}", { s: t(STR[s]) }) : "";
        PW_RULES.forEach((r) => f.querySelector(`[data-rule="${r.id}"]`).classList.toggle("ok", !!n && r.ok(n)));
        f.querySelector('[data-rule="diff"]').classList.toggle("ok", !!n && n !== o);
        const m = $("#pwMatch");
        m.textContent = c ? t(c === n ? "✓ 兩次輸入一致" : "✗ 兩次輸入不一致") : "";
        m.className = "small " + (c ? (c === n ? "up" : "down") : "");
        msg.textContent = "";
      };
      f.addEventListener("input", live);
      $("#pwOld").focus();
      f.onsubmit = async (e) => {
        e.preventDefault();
        const uid = R.session.uid, sub = f.querySelector("[type=submit]");
        sub.disabled = true;
        const err = await R.acct.changePassword(uid, $("#pwOld").value, $("#pwNew").value, $("#pwNew2").value);
        sub.disabled = false;
        if (err) { msg.textContent = t(err); return; }
        R.audit("修改密碼", "");
        R.closeLayer(); R.toast(t("密碼已更新"));
        window.dispatchEvent(new CustomEvent("accountchange"));
      };
    } });

  // ---------- session ----------
  const start = (s) => {
    R.session = s;
    document.getElementById("login").hidden = true;
    document.getElementById("login").innerHTML = "";
    document.getElementById("app").hidden = false;
    R.applyPerm(); renderUser(); R.route(); R.renderBell();
    if (SRV.on && R.sync) R.sync.start(s.uid, SRV.token);   // 伺服器帳號：開始和團隊同步聊天、任務、圖表
    if (SRV.on && R.AI) R.AI.init();   // 帶著登入 token 再問一次 AI 狀態（F185）
  };
  R.renderUser = renderUser;
  R.logout = () => {
    R.audit("登出", "");
    set(localStorage, SESS, null); set(sessionStorage, SESS, null);
    if (R.sync) R.sync.stop();
    if (R.collab) R.collab.clearBack();
    SRV.token = null;
    R.session = null;
    if (R.AI) R.AI.init();
    R.closeLayer();
    const tour = document.querySelector(".tour"); if (tour) tour.remove();
    document.getElementById("userPop").hidden = true;
    document.getElementById("view").innerHTML = "";
    document.getElementById("app").hidden = true;
    history.replaceState(null, "", location.pathname + location.search);
    document.getElementById("login").hidden = false;
    renderLogin();
  };
  const showLogin = () => { document.getElementById("login").hidden = false; renderLogin(); };
  // demo 連結（F185）：網址帶 ?demo 時不用登入，直接用示範帳號進商品資料庫（例：/?demo#products）；登入失敗就照常顯示登入畫面
  const DEMO_LINK = new URLSearchParams(location.search).has("demo");
  const demoLogin = async () => {
    const to = (location.hash || "").replace("#", "").split("?")[0] || "products";
    history.replaceState(null, "", location.pathname + location.hash);   // 拿掉 ?demo，重新整理不會再登入一次
    try {
      if (SRV.on) {
        const r = await api("POST", "auth/login", { email: DEMO_EMAIL, password: DEFAULT_PW, device: device() });
        SRV.token = r.token; syncUser(r.user); await loadRoster().catch(() => {});
        finishLogin({ uid: r.user.user_id, token: r.token }, true, to);
      } else {
        const uid = D.TEAM[0] && D.TEAM[0].id;
        if (!uid || !checkPw(uid, DEFAULT_PW)) return false;
        finishLogin({ uid }, true, to);
      }
      return true;
    } catch (e) { return false; }
  };
  R.authBoot = async () => {
    const s = get(sessionStorage, SESS) || get(localStorage, SESS);
    // 伺服器有開帳號系統就用伺服器；連不上（例如直接開 index.html）或沒設定資料庫就用本機模式
    const st = await fetch("api/v1/auth/status", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    SRV.on = !!(st && st.data && st.data.enabled);
    if (SRV.on) {
      if (s && s.token) {
        SRV.token = s.token;
        try { const me = await api("GET", "me"); syncUser(me); await loadRoster().catch(() => {}); applyPrefs(R.acct.prefs(me.user_id)); start({ uid: me.user_id, token: s.token }); return; }
        catch (e) { SRV.token = null; set(localStorage, SESS, null); set(sessionStorage, SESS, null); }   // token 過期或被撤銷：回到登入畫面
      }
      if (DEMO_LINK && (await demoLogin())) return;
      showLogin();
    } else if (s && !s.token && D.TEAM.some((m) => m.id === s.uid)) { applyPrefs(R.acct.prefs(s.uid)); start(s); }
    else if (!(DEMO_LINK && (await demoLogin()))) showLogin();
  };
  // 語言切換：重畫登入畫面或使用者選單（頁面本身由 boot.js 重畫）
  window.addEventListener("langchange", () => { if (R.session) renderUser(); else if (!document.getElementById("login").hidden) renderLogin(); });
})();
