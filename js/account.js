/*
 * js/account.js － 個人帳戶（#account?tab=profile|security|prefs|activity）
 * 帳號資料一律透過 auth.js 的 R.acct 讀寫；交辦透過 window.API。
 */
(function () {
  const R = window.R, U = window.UI, esc = U.esc;
  const t = (s, vars) => window.I18N.t(s, vars);
  const TABS = [["profile", "個人資料"], ["security", "安全性"], ["prefs", "偏好設定"], ["activity", "我的活動"]];

  R.ROUTES.account = (v) => {
    const uid = R.session.uid, p = R.acct.profile(uid);
    const tab = TABS.some(([k]) => k === R.param("tab")) ? R.param("tab") : "profile";
    v.innerHTML = `<div class="ph acc-ph"><div class="row" style="gap:14px;flex-wrap:nowrap;min-width:0">${R.avatar(uid, "lg")}
        <div style="min-width:0"><div class="eyebrow">${esc(t("個人帳戶"))}</div><h1>${esc(p.name)}</h1>
        <p>${esc(t(p.roleName))}・${esc(t(p.dept))}${p.title ? `・${esc(p.title)}` : ""}</p></div></div>
        <div class="acts"><span class="chip">${esc(t("權限"))}：${esc(t(p.perm))}</span></div></div>
      <div class="tabs" role="tablist">${TABS.map(([k, label]) => `<a role="tab" class="tab-link" href="#account?tab=${k}" aria-selected="${k === tab}">${esc(t(label))}</a>`).join("")}</div>
      <div id="accBody"></div>`;
    PANES[tab](v.querySelector("#accBody"), uid);
  };

  const card = (title, body, extra = "") => `<section class="card"><div class="card-h"><h2>${esc(t(title))}</h2>${extra}</div>${body}</section>`;
  const segBtns = (key, label, cur, opts) => `<div class="seg" role="group" aria-label="${esc(t(label))}">${opts.map(([v, text]) => `<button type="button" data-pr-${key}="${v}" aria-pressed="${cur === v}">${esc(text)}</button>`).join("")}</div>`;

  const PANES = {
    // ---------- 個人資料 ----------
    profile(el, uid) {
      const p = R.acct.profile(uid);
      el.innerHTML = `<div class="grid g-main" style="align-items:start">
        ${card("基本資料", `<form class="stack" id="pfForm" novalidate>
          <div class="field"><label>${esc(t("頭像顏色"))}</label><div class="row" role="radiogroup" aria-label="${esc(t("頭像顏色"))}">${R.acct.AVATAR_COLORS.map((c, i) => `<label class="swatch" style="--c:${c}"><input type="radio" name="pfColor" value="${c}" ${c === p.color ? "checked" : ""}><span aria-hidden="true">${esc(p.name.slice(0, 1))}</span><span class="sr">${esc(t("顏色"))} ${i + 1}</span></label>`).join("")}</div></div>
          <div class="grid g2">
            <div class="field"><label for="pfName">${esc(t("姓名"))} <span class="down">*</span></label><input type="text" id="pfName" value="${esc(p.name)}" maxlength="20" autocomplete="name"></div>
            <div class="field"><label for="pfTitle">${esc(t("職稱"))}</label><input type="text" id="pfTitle" value="${esc(p.title)}" maxlength="30" placeholder="${esc(t("例如：資深專員"))}"></div>
            <div class="field"><label for="pfEmail">Email</label><input type="text" id="pfEmail" value="${esc(p.email)}" inputmode="email" autocomplete="email" placeholder="name@cardif.com.tw"></div>
            <div class="field"><label for="pfExt">${esc(t("分機"))}</label><input type="text" id="pfExt" value="${esc(p.ext)}" inputmode="numeric" maxlength="6" placeholder="1234"></div>
          </div>
          <p class="login-err" id="pfErr" role="alert"></p>
          <div class="row" style="justify-content:flex-end"><button class="btn" type="reset">${esc(t("還原"))}</button><button class="btn primary" type="submit">${esc(t("儲存"))}</button></div>
        </form>`)}
        ${card("部門與權限", `<table class="t kv"><tbody>
            <tr><th scope="row">${esc(t("部門"))}</th><td>${esc(t(p.dept))}</td></tr>
            <tr><th scope="row">${esc(t("角色"))}</th><td>${esc(t(p.roleName))}</td></tr>
            <tr><th scope="row">${esc(t("權限"))}</th><td>${esc(t(p.perm))}</td></tr></tbody></table>
          <p class="note" style="margin-top:8px">${esc(t("部門、角色和權限由管理員在「後台管理 › 使用者與權限」設定。"))}</p>`)}
      </div>`;
      const f = el.querySelector("#pfForm");
      // 頭像預覽跟著選的顏色和姓名變
      const preview = () => {
        const n = f.querySelector("#pfName").value.trim().slice(0, 1) || "?";
        f.querySelectorAll(".swatch span[aria-hidden]").forEach((s) => (s.textContent = n));
      };
      f.querySelector("#pfName").addEventListener("input", preview);
      f.addEventListener("reset", () => setTimeout(() => { preview(); f.querySelector("#pfErr").textContent = ""; }));
      f.onsubmit = (e) => {
        e.preventDefault();
        const val = (id) => f.querySelector(id).value;
        const err = R.acct.updateProfile(uid, { name: val("#pfName"), title: val("#pfTitle"), email: val("#pfEmail"), ext: val("#pfExt"), color: (f.querySelector("input[name=pfColor]:checked") || {}).value });
        if (err) { f.querySelector("#pfErr").textContent = t(err); return; }
        R.audit("更新個人資料", "");
        R.renderUser();
        R.toast(t("個人資料已儲存"));
        R.route();
      };
    },

    // ---------- 安全性 ----------
    security(el, uid) {
      const p = R.acct.profile(uid), logins = R.acct.logins(uid), here = R.acct.rememberedHere();
      const pwStatus = p.customPw
        ? `<p>${esc(t("上次修改："))}<b class="tnum">${p.pwChangedAt ? U.fmtDateTime(p.pwChangedAt) : esc(t("不明"))}</b></p>`
        : `<div class="callout warn">${esc(t("你還在使用預設密碼，建議盡快修改。"))}</div>`;
      el.innerHTML = `<div class="grid g2" style="align-items:start">
        <div class="stack" style="gap:20px">
          ${card("密碼", `${pwStatus}
            <ul class="pw-rules static" style="margin-top:10px">${R.acct.PW_RULES.map((r) => `<li>${esc(t(r.label))}</li>`).join("")}<li>${esc(t("不能和目前密碼相同"))}</li></ul>
            <div class="row" style="margin-top:12px"><button class="btn primary" type="button" id="scPw">${esc(t("修改密碼"))}</button></div>
            <p class="note" style="margin-top:8px">${esc(t("忘記密碼請聯絡管理員，在「後台管理 › 使用者與權限」重設。"))}</p>`)}
          ${card("這台裝置", here
            ? `<p>${esc(t("這台裝置會記住你的登入狀態，下次開啟會自動登入。"))}</p><div class="row" style="margin-top:10px"><button class="btn" type="button" id="scForget">${esc(t("不要在這台裝置自動登入"))}</button></div>`
            : `<p>${esc(t("這台裝置不會自動登入，關閉分頁後需要重新登入。"))}</p>`)}
        </div>
        ${card("最近登入紀錄", logins.length ? `<div class="tw"><table class="t"><thead><tr><th>${esc(t("時間"))}</th><th>${esc(t("裝置"))}</th></tr></thead><tbody>${logins.slice(0, 5).map((l, i) =>
            `<tr><td class="tnum">${U.fmtDateTime(l.ts)}${i === 0 ? ` <span class="chip on">${esc(t("本次"))}</span>` : ""}</td><td>${esc(t(l.device.split("・")[0]))}・${esc(t(l.device.split("・")[1] || ""))}</td></tr>`).join("")}</tbody></table></div>
            <p class="note" style="margin-top:8px">${esc(t("只顯示在這個瀏覽器的登入紀錄。看到不是你的登入，請立刻修改密碼並通知管理員。"))}</p>`
          : `<div class="empty">${esc(t("還沒有登入紀錄"))}</div>`)}
      </div>`;
      el.querySelector("#scPw").onclick = () => R.pwDialog();
      const fg = el.querySelector("#scForget");
      if (fg) fg.onclick = () => { R.acct.forgetDevice(); R.audit("取消自動登入", ""); R.toast(t("這台裝置不會再自動登入")); R.route(); };
    },

    // ---------- 偏好設定 ----------
    prefs(el, uid) {
      const p = R.acct.profile(uid), pref = R.acct.prefs(uid);
      el.innerHTML = `<div class="grid g2" style="align-items:start">
        ${card("登入後的首頁", `<div class="field"><label for="prRole">${esc(t("預設角色視角"))}</label><select id="prRole">
            <option value="">${esc(t("跟著我的部門（{role}）", { role: t(p.roleName) }))}</option>
            ${Object.entries(window.ROLE_CONFIG).map(([k, c]) => `<option value="${k}" ${pref.defaultRole === k ? "selected" : ""}>${esc(t(c.name))}（${esc(t(c.dept))}）</option>`).join("")}</select></div>
          <p class="note" style="margin-top:8px">${esc(t("登入時會先打開這個角色的首頁；之後仍可用右上角的「示範角色」切換。"))}</p>`)}
        ${card("外觀與語言", `<div class="stack">
            <div class="row between"><span>${esc(t("外觀"))}</span>${segBtns("theme", "外觀", pref.theme, [["light", t("淺色")], ["dark", t("深色")], ["system", t("跟隨系統")]])}</div>
            <div class="row between"><span>${esc(t("語言"))}</span>${segBtns("lang", "語言", pref.lang || window.I18N.lang, [["zh", "中文"], ["en", "English"]])}</div>
            <p class="note">${esc(t("切換語言只會翻譯介面；新聞、事件摘要和商品名稱維持原文。"))}</p></div>`)}
        ${card("通知", `<p>${esc(t("目前通知頻率：{freq}", { freq: t(S.freq) }))}${S.email ? `・${esc(t("同步寄送 email"))}` : ""}</p>
          <div class="row" style="margin-top:10px"><a class="btn" href="#watch">${esc(t("到「追蹤與通知」設定"))}</a></div>`)}
      </div>`;
      el.querySelector("#prRole").onchange = (e) => { R.acct.updatePrefs(uid, { defaultRole: e.target.value }); R.toast(t("已儲存")); };
      el.querySelectorAll("[data-pr-theme]").forEach((b) => (b.onclick = () => { R.acct.updatePrefs(uid, { theme: b.dataset.prTheme }); R.renderUser(); R.toast(t("已儲存")); R.route(); }));
      el.querySelectorAll("[data-pr-lang]").forEach((b) => (b.onclick = () => R.acct.updatePrefs(uid, { lang: b.dataset.prLang })));
    },

    // ---------- 我的活動 ----------
    activity(el, uid) {
      const p = R.acct.profile(uid), w = S.watch;
      const mine = S.audit.filter((a) => (a.uid ? a.uid === uid : a.u === p.name)).slice(0, 10);
      const LN = { inv: "investment", par: "participating", mort: "mortgage_term", usd: "usd_interest" }; // 追蹤清單用的是舊險種代號
      el.innerHTML = `<div class="grid g2" style="align-items:start">
        ${card("我轉出的交辦", `<div id="acOut">${U.loadingHTML()}</div>`, `<span class="note">${esc(t(p.roleName))}</span>`)}
        ${card("轉給我的交辦", `<div id="acIn">${U.loadingHTML()}</div>`, `<a class="small" href="#home">${esc(t("到首頁處理"))}</a>`)}
        ${card("我的追蹤", `<div class="row">${w.co.map((c) => `<span class="chip on">${esc(R.coName(c))}</span>`).join("")}${w.line.map((l) => U.lineChip(LN[l] || l)).join("")}${w.kw.map((k) => `<span class="chip">「${esc(k)}」</span>`).join("")}</div>
          <div class="row" style="margin-top:10px"><a class="btn sm" href="#watch">${esc(t("管理追蹤"))}</a></div>`)}
        ${card("最近的操作", mine.length ? `<ul class="plain-list small">${mine.map((a) => `<li><span class="mono muted">${esc(a.ts)}</span>　${esc(t(a.action))}${a.target ? `：${esc(a.target)}` : ""}</li>`).join("")}</ul>` : `<div class="empty">${esc(t("還沒有操作紀錄"))}</div>`)}
      </div>`;
      const summary = (rows) => {
        const n = (s) => rows.filter((h) => h.status === s).length;
        return `<p class="small ink2" style="margin-bottom:6px">${esc(t("待處理"))} ${n("open")}・${esc(t("處理中"))} ${n("in_progress")}・${esc(t("已完成"))} ${n("done")}</p>` + U.renderHandoffList(rows.slice(0, 5));
      };
      U.loadInto(el.querySelector("#acOut"), async () => summary((await window.API.listHandoffs({ from_role: p.role })).data));
      U.loadInto(el.querySelector("#acIn"), async () => summary((await window.API.listHandoffs({ to_role: p.role })).data));
    },
  };

  // 交辦或帳號資料變動時，如果正在看個人帳戶就重畫
  ["handoffchange", "accountchange"].forEach((ev) => window.addEventListener(ev, () => { if (R.session && R.current() === "account") R.route(); }));
})();
