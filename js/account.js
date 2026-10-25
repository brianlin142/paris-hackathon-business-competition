/*
 * js/account.js － 個人帳戶（#account），單一頁面由上到下：基本資料 → 安全性 → 偏好設定 → 部門與權限
 * 帳號資料一律透過 auth.js 的 R.acct 讀寫。
 */
(function () {
  const R = window.R, U = window.UI, esc = U.esc;
  const t = (s, vars) => window.I18N.t(s, vars);
  const sec = (title, body) => `<section class="card acc-sec"><h2 class="sec-h">${esc(t(title))}</h2>${body}</section>`;
  const segBtns = (key, label, cur, opts) => `<div class="seg seg-lg" role="group" aria-label="${esc(t(label))}">${opts.map(([v, text]) => `<button type="button" data-pr-${key}="${v}" aria-pressed="${cur === v}">${esc(text)}</button>`).join("")}</div>`;

  R.ROUTES.account = (v) => {
    const uid = R.session.uid, p = R.acct.profile(uid), pref = R.acct.prefs(uid), here = R.acct.rememberedHere();
    const pwStatus = p.customPw
      ? `<p>${esc(t("上次修改："))}<b class="tnum">${p.pwChangedAt ? U.fmtDateTime(p.pwChangedAt) : esc(t("不明"))}</b></p>`
      : `<div class="callout warn">${esc(t("你還在使用預設密碼，建議盡快修改。"))}</div>`;
    v.innerHTML = `<div class="ph acc-ph"><div class="row" style="gap:18px;flex-wrap:nowrap;min-width:0">${R.avatar(uid, "lg")}
        <div style="min-width:0"><h1>${esc(p.name)}</h1><p class="acc-role">${esc(t(p.roleName))}・${esc(t(p.dept))}${p.title ? `・${esc(p.title)}` : ""}</p></div></div></div>
      ${sec("基本資料", `<form class="stack acc-form" id="pfForm" novalidate>
          <div class="field"><label>${esc(t("頭像顏色"))}</label><div class="row" role="radiogroup" aria-label="${esc(t("頭像顏色"))}">${R.acct.AVATAR_COLORS.map((c, i) => `<label class="swatch" style="--c:${c}"><input type="radio" name="pfColor" value="${c}" ${c === p.color ? "checked" : ""}><span aria-hidden="true">${esc(p.name.slice(0, 1))}</span><span class="sr">${esc(t("顏色"))} ${i + 1}</span></label>`).join("")}</div></div>
          <div class="grid g2">
            <div class="field"><label for="pfName">${esc(t("姓名"))} <span class="down">*</span></label><input type="text" id="pfName" value="${esc(p.name)}" maxlength="20" autocomplete="name"></div>
            <div class="field"><label for="pfTitle">${esc(t("職稱"))}</label><input type="text" id="pfTitle" value="${esc(p.title)}" maxlength="30" placeholder="${esc(t("例如：資深專員"))}"></div>
            <div class="field"><label for="pfEmail">Email</label><input type="text" id="pfEmail" value="${esc(p.email)}" inputmode="email" autocomplete="email" placeholder="name@cardif.com.tw"></div>
            <div class="field"><label for="pfExt">${esc(t("分機"))}</label><input type="text" id="pfExt" value="${esc(p.ext)}" inputmode="numeric" maxlength="6" placeholder="1234"></div>
          </div>
          <p class="login-err" id="pfErr" role="alert"></p>
          <div class="row" style="justify-content:flex-end"><button class="btn lg" type="reset">${esc(t("還原"))}</button><button class="btn primary lg" type="submit">${esc(t("儲存"))}</button></div>
        </form>`)}
      ${sec("安全性", `<div class="acc-rows">
          <div class="acc-row"><div><h3>${esc(t("密碼"))}</h3>${pwStatus}</div><button class="btn primary lg" type="button" id="scPw">${esc(t("修改密碼"))}</button></div>
          <div class="acc-row"><div><h3>${esc(t("這台裝置"))}</h3><p>${esc(t(here ? "這台裝置會記住你的登入狀態，下次開啟會自動登入。" : "這台裝置不會自動登入，關閉分頁後需要重新登入。"))}</p></div>${here ? `<button class="btn lg" type="button" id="scForget">${esc(t("不要在這台裝置自動登入"))}</button>` : ""}</div>
        </div>`)}
      ${sec("偏好設定", `<div class="acc-rows">
          <div class="acc-row"><h3>${esc(t("外觀"))}</h3>${segBtns("theme", "外觀", pref.theme, [["light", t("淺色")], ["dark", t("深色")], ["system", t("跟隨系統")]])}</div>
          <div class="acc-row"><h3>${esc(t("語言"))}</h3>${segBtns("lang", "語言", pref.lang || window.I18N.lang, [["zh", "中文"], ["en", "English"]])}</div>
        </div>`)}
      ${sec("部門與權限", `<table class="t kv-t"><tbody>
          <tr><th scope="row">${esc(t("部門"))}</th><td>${esc(t(p.dept))}</td></tr>
          <tr><th scope="row">${esc(t("角色"))}</th><td>${esc(t(p.roleName))}</td></tr>
          <tr><th scope="row">${esc(t("權限"))}</th><td>${esc(t(p.perm))}</td></tr></tbody></table>`)}`;

    // 基本資料：頭像預覽跟著選的顏色和姓名變
    const f = v.querySelector("#pfForm");
    const preview = () => {
      const n = f.querySelector("#pfName").value.trim().slice(0, 1) || "?";
      f.querySelectorAll(".swatch span[aria-hidden]").forEach((s) => (s.textContent = n));
    };
    f.querySelector("#pfName").addEventListener("input", preview);
    f.addEventListener("reset", () => setTimeout(() => { preview(); f.querySelector("#pfErr").textContent = ""; }));
    f.onsubmit = async (e) => {
      e.preventDefault();
      const val = (id) => f.querySelector(id).value;
      const err = await R.acct.updateProfile(uid, { name: val("#pfName"), title: val("#pfTitle"), email: val("#pfEmail"), ext: val("#pfExt"), color: (f.querySelector("input[name=pfColor]:checked") || {}).value });
      if (err) { f.querySelector("#pfErr").textContent = t(err); return; }
      R.audit("更新個人資料", "");
      R.renderUser();
      R.toast(t("個人資料已儲存"));
      R.route();
    };
    // 安全性
    v.querySelector("#scPw").onclick = () => R.pwDialog();
    const fg = v.querySelector("#scForget");
    if (fg) fg.onclick = () => { R.acct.forgetDevice(); R.audit("取消自動登入", ""); R.toast(t("這台裝置不會再自動登入")); R.route(); };
    // 偏好設定
    v.querySelectorAll("[data-pr-theme]").forEach((b) => (b.onclick = () => { R.acct.updatePrefs(uid, { theme: b.dataset.prTheme }); R.renderUser(); R.toast(t("已儲存")); R.route(); }));
    v.querySelectorAll("[data-pr-lang]").forEach((b) => (b.onclick = () => R.acct.updatePrefs(uid, { lang: b.dataset.prLang })));
  };

  // 帳號資料變動時，如果正在看個人帳戶就重畫
  window.addEventListener("accountchange", () => { if (R.session && R.current() === "account") R.route(); });
})();
