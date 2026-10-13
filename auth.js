/* auth.js — 登入、密碼、權限、個人帳戶資料（原型：存在瀏覽器，密碼以 SHA-256 雜湊保存；正式版改用 Supabase 登入） */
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
  const roleOf = (uid) => R.account(uid).role || USER_ROLE[uid] || "pm";
  R.acct = {
    AVATAR_COLORS, PW_RULES,
    profile(uid) {
      const tm = D.TEAM.find((x) => x.id === uid);
      const a = R.account(uid), p = a.profile || {}, role = roleOf(uid), cfg = window.ROLE_CONFIG[role] || {};
      return { id: uid, known: !!tm, name: p.name || (tm ? tm.name : uid), email: p.email || "", ext: p.ext || "", title: p.title || "",
        color: p.color || AVATAR_COLORS[0], role, roleName: cfg.name || role, dept: cfg.dept || "", perm: a.perm,
        customPw: !!a.pw, pwChangedAt: a.pwChangedAt || null };
    },
    // 回傳錯誤訊息（字串）或 null
    updateProfile(uid, patch) {
      const name = String(patch.name || "").trim(), email = String(patch.email || "").trim(), ext = String(patch.ext || "").trim(), title = String(patch.title || "").trim();
      if (!name) return "請輸入姓名。";
      if (name.length > 20) return "姓名最多 20 個字。";
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return "Email 格式不正確。";
      if (ext && !/^\d{1,6}$/.test(ext)) return "分機只能是 1–6 位數字。";
      if (title.length > 30) return "職稱最多 30 個字。";
      const color = AVATAR_COLORS.includes(patch.color) ? patch.color : (R.account(uid).profile || {}).color;
      R.account(uid).profile = { name, email, ext, title, color };
      R.save();
      return null;
    },
    changePassword(uid, oldPw, newPw, confirm) {
      if (!checkPw(uid, oldPw)) return "目前密碼不正確。";
      const bad = PW_RULES.find((r) => !r.ok(newPw));
      if (bad) return t("新密碼需要{rule}。", { rule: t(bad.label) });
      if (newPw === oldPw) return "新密碼不能和目前密碼相同。";
      if (newPw !== confirm) return "兩次輸入的新密碼不一樣。";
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
    updatePrefs(uid, patch) { const a = R.account(uid); a.prefs = Object.assign({}, PREF_DEFAULT, a.prefs || {}, patch); R.save(); applyPrefs(a.prefs, patch); },
    logins(uid) { return R.account(uid).logins || []; },
    rememberedHere() { return !!get(localStorage, SESS); },
    // 這台裝置不再自動登入：把登入狀態從 localStorage 移到 sessionStorage（關掉分頁就登出）
    forgetDevice() { const s = get(localStorage, SESS); if (s) { set(sessionStorage, SESS, s); set(localStorage, SESS, null); } },
    // 管理員用
    setRole(uid, role) { if (!window.ROLE_CONFIG[role]) return; R.account(uid).role = role; R.save(); },
  };
  // 這些舊函式改用新的帳號資料，其他頁面（指派、協作、操作紀錄）會跟著顯示修改後的姓名與部門
  R.user = (id) => { const p = R.acct.profile(id); return p.known ? { id, name: p.name, role: t(p.roleName) } : { id, name: id, role: "" }; };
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
  const BRAND = `<svg width="34" height="34" viewBox="0 0 30 30" aria-hidden="true"><circle cx="15" cy="15" r="13" fill="none" stroke="var(--accent)" stroke-width="1.5"/><circle cx="15" cy="15" r="8" fill="none" stroke="var(--accent)" stroke-width="1" opacity=".55"/><path d="M15 15 L15 2 A13 13 0 0 1 26.3 8.5 Z" fill="var(--accent)" opacity=".28"/><circle cx="21" cy="9.5" r="2" fill="var(--crit)"/><circle cx="15" cy="15" r="1.6" fill="var(--accent)"/></svg>`;
  let lockTimer;
  const langSwitch = () => `<div class="seg" role="group" aria-label="${esc(t("語言"))}"><button type="button" data-ui-lang="zh" aria-pressed="${window.I18N.lang === "zh"}">中文</button><button type="button" data-ui-lang="en" aria-pressed="${window.I18N.lang === "en"}">English</button></div>`;
  const renderLogin = () => {
    const box = document.getElementById("login");
    const last = get(localStorage, LAST);
    box.innerHTML = `<div class="login-card">
      <div class="login-brand">${BRAND}<div><b>${t("商品情報雷達")}</b><span>Product Intel</span></div></div>
      <div><h1>${t("登入")}</h1><p class="small ink2">${t("法國巴黎人壽・商品開發團隊")}</p></div>
      <form id="lgForm" novalidate>
        <div class="field"><label for="lgUser">${t("使用者")}</label><select id="lgUser" autocomplete="username"><option value="">${t("請選擇使用者")}</option>${D.TEAM.map((m) => { const u = R.user(m.id); return `<option value="${m.id}" ${m.id === last ? "selected" : ""}>${esc(u.name)}・${esc(u.role)}</option>`; }).join("")}</select></div>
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
    user.onchange = () => { err.textContent = ""; pw.focus(); };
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
    f.onsubmit = (e) => {
      e.preventDefault();
      if (btn.disabled) return;
      if (!user.value) { err.textContent = t("請先選擇使用者。"); user.focus(); return; }
      if (!pw.value) { err.textContent = t("請輸入密碼。"); pw.focus(); return; }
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
      set(f.querySelector("#lgRem").checked ? localStorage : sessionStorage, SESS, s);
      // 登入紀錄（保留最近 10 次）
      const a = R.account(s.uid);
      a.logins = [{ ts: new Date().toISOString(), device: device() }].concat(a.logins || []).slice(0, 10);
      R.save();
      // 登入時套用個人偏好；首頁角色用偏好設定，沒設就用帳號的部門。重新整理（自動登入）時保留示範角色選單的選擇
      if (!R.acct.prefs(s.uid).lang) a.prefs = Object.assign({}, a.prefs, { lang: window.I18N.lang });
      const p = R.acct.prefs(s.uid);
      applyPrefs(p);
      history.replaceState(null, "", location.pathname + location.search + "#home"); // 登入後一律先到首頁
      start(s);
      R.audit("登入", R.me().role);
      R.toast(t("歡迎，{name}", { name: R.me().name }));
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
    pop.innerHTML = `<div class="pop-h"><div class="row" style="flex-wrap:nowrap;gap:10px;min-width:0">${R.avatar(uid)}<div style="min-width:0"><b>${esc(p.name)}</b><div class="small muted">${esc(t(p.roleName))}・${esc(t(p.dept))}</div></div></div><span class="chip">${esc(t(p.perm))}</span></div>
      <div class="menu">${R.USER_NAV.map((n) => `<a href="#${n.id}" data-um-link>${t(n.t)}</a>`).join("")}<button type="button" id="umPw">${t("修改密碼")}</button></div>
      <div class="um-prefs"><div class="um-row"><span class="small ink2">${t("外觀")}</span>${seg("外觀", pref.theme, [["light", t("淺色")], ["dark", t("深色")], ["system", t("跟隨系統")]])}</div>
        <div class="um-row"><span class="small ink2">${t("語言")}</span>${seg("語言", pref.lang || window.I18N.lang, [["zh", "中文"], ["en", "English"]])}</div></div>
      <div class="menu"><button type="button" id="umOut">${t("登出")}</button></div>`;
    const close = () => { pop.hidden = true; document.getElementById("userBtn").setAttribute("aria-expanded", "false"); };
    pop.querySelectorAll("[data-um-link]").forEach((a) => (a.onclick = close));
    pop.querySelector("#umPw").onclick = () => { close(); R.pwDialog(); };
    pop.querySelector("#umOut").onclick = () => R.logout();
    pop.querySelectorAll("[data-um-theme]").forEach((b) => (b.onclick = (e) => { e.stopPropagation(); R.acct.updatePrefs(uid, { theme: b.dataset.umTheme }); renderUser(); }));
    pop.querySelectorAll("[data-um-lang]").forEach((b) => (b.onclick = (e) => { e.stopPropagation(); R.acct.updatePrefs(uid, { lang: b.dataset.umLang }); }));
    if (R.renderChatBadge) R.renderChatBadge(); // 團隊協作的未讀數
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
      f.onsubmit = (e) => {
        e.preventDefault();
        const uid = R.session.uid;
        const err = R.acct.changePassword(uid, $("#pwOld").value, $("#pwNew").value, $("#pwNew2").value);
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
    if (s && D.TEAM.some((m) => m.id === s.uid)) { applyPrefs(R.acct.prefs(s.uid)); start(s); }
    else { document.getElementById("login").hidden = false; renderLogin(); }
  };
  // 語言切換：重畫登入畫面或使用者選單（頁面本身由 boot.js 重畫）
  window.addEventListener("langchange", () => { if (R.session) renderUser(); else if (!document.getElementById("login").hidden) renderLogin(); });
})();
