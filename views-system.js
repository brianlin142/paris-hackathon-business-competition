/* views-system.js — L 追蹤與通知、M 團隊協作、N 後台管理、O AI 可信度、Demo 導覽 */
(function () {
  const T = (s, vars) => window.I18N.t(s, vars); // 介面文字翻譯（js/i18n.js）；這個檔案的 t 常被當區域變數，所以用 T
  const R = window.R, D = R.D, esc = R.esc;

  // ================= L. WATCH =================
  // 左邊 2/3：通知（追蹤公司的新聞＋任務）；右邊 1/3：我的追蹤（只追蹤公司）
  // 點已追蹤的公司：用底色強調那家公司的通知（其他稍微變淡），再點一次取消；不篩選
  let watchSel = null;
  R.ROUTES.watch = (v) => {
    const uid = R.session.uid, emailOn = !!(S.emailBy && S.emailBy[uid]);
    v.innerHTML = `<div class="contents" id="watchPage"><div class="ph"><div class="ph-row"><h1>${T("追蹤與通知")}</h1>
        <label class="switch"><input type="checkbox" id="emOn" ${emailOn ? "checked" : ""}><span class="switch-ui" aria-hidden="true"></span>${T("同步寄送 email")}</label></div></div>
      <div class="watch-grid">
        <section class="card nt-card"><h2 class="sec-h">${T("通知")}</h2><div id="ntList" class="nt-list"></div></section>
        <section class="card fw-card"><h2 class="sec-h">${T("我的追蹤")}</h2>
          <div class="fw-search"><input id="fwQ" type="search" placeholder="${T("搜尋公司，例如：安聯、國泰")}" autocomplete="off" aria-label="${T("搜尋公司")}"><div id="fwHits" class="fw-hits"></div></div>
          <ul id="fwList" class="fw-list"></ul></section>
      </div></div>`;
    const drawList = () => {
      const list = R.notifications();
      R.$("#ntList", v).innerHTML = list.map(R.notifRow).join("") || `<div class="empty">${T("目前沒有通知。追蹤公司後，這家公司有新聞就會通知你；指派給你的任務也會出現在這裡。")}</div>`;
      highlight(false);
    };
    const drawFollows = () => {
      const fm = R.followMap(), ids = Object.keys(fm).filter((c) => R.co(c)).sort((a, b) => (fm[a] < fm[b] ? 1 : -1));
      if (watchSel && !fm[watchSel]) watchSel = null;
      R.$("#fwList", v).innerHTML = ids.map((c) => `<li class="${watchSel === c ? "sel" : ""}"><button type="button" class="fw-name" data-sel="${esc(c)}" aria-pressed="${watchSel === c}">${esc(R.coName(c))}</button><button type="button" class="btn sm" data-unf="${esc(c)}">${T("取消追蹤")}</button></li>`).join("") || `<li class="fw-empty">${T("還沒有追蹤任何公司。用上面的搜尋框加入。")}</li>`;
    };
    const drawHits = () => {
      const q = R.$("#fwQ", v).value.trim().toLowerCase(), box = R.$("#fwHits", v);
      if (!q) { box.innerHTML = ""; return; }
      const hits = D.COMPANIES.filter((c) => !c.self && [c.name, c.full, c.group].some((x) => String(x || "").toLowerCase().includes(q)));
      box.innerHTML = hits.map((c) => `<div class="fw-hit"><span>${esc(c.name)}</span>${R.isFollowing(c.id) ? `<span class="muted small">${T("已追蹤")}</span>` : `<button type="button" class="btn primary sm" data-fol="${esc(c.id)}">${T("追蹤")}</button>`}</div>`).join("") || `<div class="fw-hit muted">${T("找不到符合的公司")}</div>`;
    };
    // 強調選中的公司：那家公司的通知加底色，其他變淡；捲到第一則
    const highlight = (scroll) => {
      const rows = R.$$(".nt-row", R.$("#ntList", v));
      rows.forEach((r) => { const on = !!watchSel && r.dataset.co === watchSel; r.classList.toggle("nt-hl", on); r.classList.toggle("nt-dim", !!watchSel && !on); });
      if (scroll && watchSel) { const first = rows.find((r) => r.classList.contains("nt-hl")); if (first) first.scrollIntoView({ block: "center", behavior: "smooth" }); else R.toast(T("{name}目前沒有通知", { name: R.coName(watchSel) })); }
    };
    drawFollows(); drawList();
    R.$("#fwQ", v).oninput = drawHits;
    R.$("#emOn", v).onchange = (e) => { S.emailBy = S.emailBy || {}; S.emailBy[uid] = e.target.checked; R.save(); R.toast(T(e.target.checked ? "已開啟：通知會同步寄到你的 email" : "已關閉 email 通知")); };
    R.$("#watchPage", v).addEventListener("click", (e) => {
      const n = e.target.closest(".nt-row"); if (n) { R.openNotif(n.dataset.nid, n.dataset.target); n.classList.remove("unread"); const d = n.querySelector(".nt-dot"); if (d) d.remove(); return; }
      const f = e.target.closest("[data-fol]"); if (f) { R.follow(f.dataset.fol); R.toast(T("已追蹤{name}", { name: R.coName(f.dataset.fol) })); drawHits(); drawFollows(); drawList(); return; }
      const u = e.target.closest("[data-unf]"); if (u) { R.unfollow(u.dataset.unf); drawHits(); drawFollows(); drawList(); return; }
      const sel = e.target.closest("[data-sel]"); if (sel) { watchSel = watchSel === sel.dataset.sel ? null : sel.dataset.sel; drawFollows(); highlight(true); }
    });
  };
  window.addEventListener("hashchange", () => { if (R.current() !== "watch") watchSel = null; });

  // M. 團隊協作移到 js/collab.js

  // ================= N. ADMIN =================
  R.ROUTES.admin = (v) => {
    if (!R.can("admin")) {
      v.innerHTML = `<div class="ph"><div><div class="eyebrow">${T("N・後台管理")}</div><h1>${T("後台管理")}</h1></div></div><div class="callout warn">${T("後台管理只開放給「管理員」。你目前的權限是「")}${esc(T(R.perm()))}${T("」，如需調整請洽管理員。")}</div>`;
      return;
    }
    const tab = R.admTab || "sources";
    const tabs = [["sources", "資料來源", "N1"], ["targets", "公司與戰場", "N2"], ["users", "使用者與權限", "N3"], ["usage", "AI 用量", "N4"], ["audit", "操作紀錄", "N5"], ["tags", "分類與標籤", "N6"]];
    v.innerHTML = `<div class="ph"><div><div class="eyebrow">${T("N・後台管理")}</div><h1>${T("後台管理")}</h1><p>${T("管理資料來源、追蹤範圍、權限與 AI 成本，所有操作都有稽核紀錄。")}</p><p class="small muted">${T("目前版本：")}<span class="mono">${esc(R.AI.version || (R.AI.checked ? T("不明（伺服器是舊版或連不上）") : "…"))}</span></p></div><div class="acts"><button class="btn" id="resetBtn">${T("重設示範資料")}</button></div></div>
      <div class="tabs" role="tablist">${tabs.map(([k, t, c]) => `<button role="tab" aria-selected="${tab === k}" data-at="${k}">${T(t)} <span class="mono small muted">${c}</span></button>`).join("")}</div><div id="admBody"></div>`;
    R.$$("[data-at]", v).forEach((b) => (b.onclick = () => { R.admTab = b.dataset.at; R.route(); }));
    R.$("#resetBtn", v).onclick = () => R.openSheet({ title: T("重設示範資料？"), modal: true, body: `<p>${T("會清除這個瀏覽器中的追蹤設定、留言、指派、AI 用量與新增的情報、商品，所有人的密碼與權限也會回到預設，回到初始示範狀態。")}</p><div class="row"><button class="btn primary" id="rsOk">${T("確定重設")}</button><button class="btn" data-close>${T("取消")}</button></div>`, mount: (el) => { el.querySelector("#rsOk").onclick = R.reset; el.querySelector("[data-close]").onclick = R.closeLayer; } });
    const el = R.$("#admBody", v);
    if (tab === "sources") {
      const src = D.SOURCES.concat(S.sourcesExtra || []);
      el.innerHTML = `<div class="tw"><table class="t"><thead><tr><th>${T("啟用")}</th><th>${T("來源")}</th><th>${T("類型")}</th><th>${T("抓取頻率")}</th><th>${T("狀態")}</th><th>${T("上次抓取")}</th><th class="num">${T("筆數")}</th><th></th></tr></thead><tbody>${src.map((s) => { const off = S.sourcesOff[s.id];
        return `<tr><td><input type="checkbox" data-son="${s.id}" ${off ? "" : "checked"} aria-label="${T("啟用")} ${esc(s.name)}"></td><td>${esc(s.name)}${s.err ? `<div class="small" style="color:var(--crit-ink)">${esc(s.err)}</div>` : ""}</td><td class="small">${esc(T(s.type))}</td><td class="small">${esc(T(s.freq))}</td>
        <td>${off ? `<span class="small muted">${T("已停用")}</span>` : s.status === "ok" ? `<span class="light green"><i></i>${T("正常")}</span>` : s.status === "warn" ? `<span class="light yellow"><i></i>${T("需調整")}</span>` : `<span class="light red"><i></i>${T("錯誤")}</span>`}</td><td class="mono small">${esc(s.last)}</td><td class="num">${s.items}</td><td><button class="btn sm ghost" data-stest="${s.id}">${T("測試")}</button></td></tr>`; }).join("")}</tbody></table></div>
        <section class="card" style="margin-top:14px"><h3 style="font-size:14px">${T("新增資料來源")}</h3><div class="grid fluid" style="grid-template-columns:minmax(0,1.4fr) minmax(0,1.4fr) minmax(0,1fr) minmax(0,1fr) auto;gap:8px;align-items:end;margin-top:8px">
          <div class="field"><label for="snN">${T("名稱")}</label><input id="snN" type="text" placeholder="${T("例如：友邦官網新聞")}"></div><div class="field"><label for="snU">${T("網址或 RSS")}</label><input id="snU" type="text" placeholder="https://"></div>
          <div class="field"><label for="snT">${T("類型")}</label><select id="snT"><option value="新聞 RSS">${T("新聞 RSS")}</option><option value="官方網站">${T("官方網站")}</option><option value="公司網站">${T("公司網站")}</option><option value="關鍵字 RSS">${T("關鍵字 RSS")}</option></select></div><div class="field"><label for="snF">${T("頻率")}</label><select id="snF"><option value="每小時">${T("每小時")}</option><option value="每日">${T("每日")}</option><option value="每週">${T("每週")}</option></select></div><button class="btn primary" id="snAdd">${T("新增")}</button></div>
          <p class="note" style="margin-top:6px">${T("新增前系統會檢查 robots.txt 與網站使用條款，只存摘要與連結（O7）。")}</p></section>`;
      R.$$("[data-son]", el).forEach((c) => (c.onchange = () => { S.sourcesOff[c.dataset.son] = !c.checked; R.save(); R.audit(c.checked ? "啟用來源" : "停用來源", c.dataset.son); R.route(); }));
      R.$$("[data-stest]", el).forEach((b) => (b.onclick = async () => { b.textContent = T("測試中…"); await R.sleep(700); const s = src.find((x) => x.id === b.dataset.stest); b.textContent = T("測試"); R.toast(s.status === "err" ? T("{name}：連線被拒（robots 規則）", { name: s.name }) : s.last && s.last !== "尚未抓取" ? `${s.name}：最後抓取 ${s.last}，共 ${s.items} 筆（測試按鈕為示範，不會真的連線）` : T("{name}：連線正常（示範）", { name: s.name })); }));
      R.$("#snAdd", el).onclick = () => { const n = R.$("#snN", el).value.trim(); if (!n) return R.toast(T("請輸入名稱")); (S.sourcesExtra = S.sourcesExtra || []).push({ id: "S" + R.uid(), name: n, type: R.$("#snT", el).value, freq: R.$("#snF", el).value, status: "ok", last: "尚未抓取", items: 0 }); R.save(); R.audit("新增資料來源", n); R.route(); };
    } else if (tab === "targets") {
      const off = (S.trackOff = S.trackOff || {});
      el.innerHTML = `<div class="grid g2" style="align-items:start"><section class="card"><h3 style="font-size:14px">${T("追蹤的競爭公司")}</h3><div class="stack" style="gap:6px;margin-top:8px">${D.COMPANIES.filter((c) => !c.self).map((c) => `<label class="row between"><span class="row"><input type="checkbox" data-trk="${c.id}" ${off[c.id] ? "" : "checked"}> ${esc(c.name)} <span class="note">${esc(c.type)}</span></span><span class="row">${c.lines.map(R.lineChip).join("")}</span></label>`).join("")}</div></section>
        <section class="card"><h3 style="font-size:14px">${T("四大戰場與判讀關鍵字")}</h3><p class="note">${T("AI 會用這些關鍵字輔助判斷情報屬於哪個戰場")}</p><div class="stack" style="margin-top:8px">${Object.values(D.LINES).map((l) => `<div class="field"><label for="kw-${l.id}">${R.lineChip(l.id)}</label><input id="kw-${l.id}" type="text" value="${esc(((S.lineKw || {})[l.id]) || { inv: "投資型, 變額, 萬能, 類全委, 投資標的", par: "分紅, 紅利, 實現率", mort: "房貸壽險, 房貸, 信用保險", usd: "美元, 利變, 宣告利率, 年金" }[l.id])}"></div>`).join("")}<button class="btn" id="kwSave">${T("儲存")}</button></div></section></div>`;
      R.$$("[data-trk]", el).forEach((c) => (c.onchange = () => { off[c.dataset.trk] = !c.checked; R.save(); R.audit(c.checked ? "追蹤公司" : "取消追蹤公司", c.dataset.trk); }));
      R.$("#kwSave", el).onclick = () => { S.lineKw = {}; Object.keys(D.LINES).forEach((l) => (S.lineKw[l] = R.$("#kw-" + l, el).value)); R.save(); R.audit("更新戰場關鍵字", ""); R.toast(T("已儲存")); };
    } else if (tab === "users") {
      if (R.acct.adminStale()) {   // 伺服器模式：先向伺服器要最新的名單（上次登入、是否還在用預設密碼），拿到再畫
        el.innerHTML = `<p class="note">${T("載入中…")}</p>`;
        R.acct.refreshAdminUsers().finally(() => { if (R.current() === "admin" && R.admTab === "users") R.route(); });
        return;
      }
      const tr = window.I18N.t, PERM_NOTE = { 管理員: "可管理來源、權限與 AI 預算", 編輯: "可修正 AI 抽取結果、新增情報與商品", 檢視: "可閱讀、留言、使用 AI 研究助理" };
      el.innerHTML = `<div class="tw"><table class="t"><thead><tr><th>${tr("姓名")}</th><th>${tr("部門角色")}</th><th>${tr("權限")}</th><th>${tr("上次登入")}</th><th>${tr("密碼")}</th></tr></thead><tbody>${D.TEAM.map((m) => { const p = R.acct.profile(m.id), last = R.acct.logins(m.id)[0];
        return `<tr><td><div class="row" style="flex-wrap:nowrap">${R.avatar(m.id, "sm")}<div style="min-width:0">${esc(p.name)}${m.id === R.me().id ? ` <span class="note">${tr("（你）")}</span>` : ""}${p.title ? `<div class="small muted">${esc(p.title)}</div>` : ""}${p.email ? `<div class="small muted">${esc(p.email)}</div>` : ""}</div></div></td>
          <td><select data-role="${m.id}" aria-label="${esc(p.name)} ${tr("部門角色")}">${Object.entries(window.ROLE_CONFIG).map(([k, c]) => `<option value="${k}" ${p.role === k ? "selected" : ""}>${esc(tr(c.name))}（${esc(tr(c.dept))}）</option>`).join("")}</select></td>
          <td><select data-perm="${m.id}" aria-label="${esc(p.name)} ${tr("權限")}">${["管理員", "編輯", "檢視"].map((x) => `<option value="${x}" ${p.perm === x ? "selected" : ""}>${tr(x)}</option>`).join("")}</select><div class="small ink2">${tr(PERM_NOTE[p.perm] || "")}</div></td>
          <td class="small tnum">${last ? window.UI.fmtDateTime(last.ts) : `<span class="muted">${tr("尚未登入")}</span>`}</td>
          <td style="white-space:nowrap"><span class="small ${p.customPw ? "ink2" : "muted"}">${tr(p.customPw ? "已自訂" : "預設密碼")}</span> ${p.customPw ? `<button class="btn sm ghost" data-pwreset="${m.id}">${tr("重設")}</button>` : ""}</td></tr>`; }).join("")}</tbody></table></div>
        <p class="note" style="margin-top:8px">${tr("部門角色決定登入後預設看哪個首頁，以及交辦收件匣收哪個部門的交辦。忘記密碼時可在這裡重設為預設密碼，本人登入後可從右上角自行修改。正式版會串接 Supabase 登入，帳號資料改存在伺服器。")}</p>`;
      R.$$("[data-role]", el).forEach((s) => (s.onchange = async () => {
        const id = s.dataset.role, before = R.acct.profile(id).roleName;
        const err = await R.acct.setRole(id, s.value);
        if (err) { R.toast(tr(err)); R.route(); return; }
        R.audit("變更部門角色", `${R.user(id).name}：${before} → ${window.ROLE_CONFIG[s.value].name}`);
        R.toast(tr("已將 {name} 的部門角色改為「{role}」", { name: R.user(id).name, role: tr(window.ROLE_CONFIG[s.value].name) }));
        if (id === R.session.uid) R.renderUser();
        R.route();
      }));
      R.$$("[data-perm]", el).forEach((s) => (s.onchange = async () => {
        const id = s.dataset.perm, err = await R.acct.setPerm(id, s.value);
        if (err) { R.toast(tr(err)); R.route(); return; }
        R.applyPerm(); R.renderUser(); R.audit("變更權限", `${R.user(id).name} → ${s.value}`); R.route();
      }));
      R.$$("[data-pwreset]", el).forEach((b) => (b.onclick = async () => { const id = b.dataset.pwreset; const err = await R.acct.resetPassword(id); if (err) { R.toast(tr(err)); return; } R.audit("重設密碼", R.user(id).name); R.toast(tr("已將 {name} 的密碼重設為預設密碼", { name: R.user(id).name })); R.route(); }));
    } else if (tab === "usage") {
      const a = S.ai; const tok = Math.round((a.inChars + a.outChars) / 1.5); const pct = Math.min(100, (a.calls / S.budget) * 100);
      el.innerHTML = `<div class="grid g4"><div class="card kpi"><span class="lab">${T("AI 呼叫次數（本瀏覽器）")}</span><span class="val">${a.calls}</span></div><div class="card kpi"><span class="lab">${T("即時 AI／示範回覆")}</span><span class="val">${a.live}<small>／${a.demo}</small></span></div><div class="card kpi"><span class="lab">${T("估計 tokens")}</span><span class="val">${R.fmt(tok)}</span><span class="delta muted">${T("輸入")} ${R.fmt(a.inChars)} 字、輸出 ${R.fmt(a.outChars)} ${T("字")}</span></div>
        <div class="card kpi"><span class="lab">${T("本月呼叫上限")}</span><span class="val">${R.fmt(S.budget)}</span><div style="height:6px;background:var(--accent-soft);border-radius:3px"><div style="height:6px;width:${pct}%;background:${pct > 80 ? "var(--crit)" : "var(--accent)"};border-radius:0 3px 3px 0"></div></div><span class="delta muted">${T("已用")} ${pct.toFixed(1)}%</span></div></div>
        <section class="card" style="margin-top:14px"><div class="card-h"><h3>${T("各功能使用次數")}</h3></div><div id="useC"></div></section>
        <section class="card" style="margin-top:14px"><div class="card-h"><h3>${T("各供應商")}</h3></div>${R.AI.providerLine() ? `<p class="small muted">${esc(R.AI.providerLine())}</p>` : ""}${Object.keys(a.byProvider || {}).length
          ? `<div class="tw"><table class="t"><thead><tr><th>${T("供應商")}</th><th>${T("次數")}</th><th>${T("輸入 tokens")}</th><th>${T("輸出 tokens")}</th><th>${T("自動切換")}</th></tr></thead><tbody>${Object.entries(a.byProvider).map(([id, p]) => `<tr><td>${esc(R.AI.providerLabel(id))}</td><td>${R.fmt(p.calls)}</td><td>${R.fmt(p.in)}</td><td>${R.fmt(p.out)}</td><td>${R.fmt(p.fallback)}</td></tr>`).join("")}</tbody></table></div>`
          : `<div class="empty">${T("還沒有即時 AI 的紀錄。")}</div>`}</section>
        <p class="note" style="margin-top:8px">${T("此原型的 AI 透過團隊伺服器依序呼叫 Gemini、NVIDIA、Groq、Ollama Cloud（前一家忙碌或失敗就自動換下一家）。上方次數只統計這個瀏覽器；各家的免費額度與費用請到各自的控制台查看。")}</p>`;
      const by = Object.entries(a.by).sort((x, y) => y[1] - x[1]);
      if (by.length) R.hbar(R.$("#useC", el), by.map(([k, n]) => ({ label: k, value: n, color: "var(--accent)" })), { fmt: (x) => R.fmt(x) }); else R.$("#useC", el).innerHTML = `<div class="empty">${T("還沒有 AI 使用紀錄。試試首頁的「依我的角色用 AI 重新挑選」。")}</div>`;
    } else if (tab === "audit") {
      el.innerHTML = `<div class="row between"><span class="small muted">${T("共")} ${S.audit.length} ${T("筆（保留最近 300 筆）")}</span><button class="btn sm" id="auX">${T("匯出 CSV")}</button></div>
        <div class="tw" style="margin-top:8px"><table class="t"><thead><tr><th>${T("時間")}</th><th>${T("使用者")}</th><th>${T("動作")}</th><th>${T("對象")}</th></tr></thead><tbody>${S.audit.map((x) => `<tr><td class="mono small">${esc(x.ts)}</td><td>${esc(x.u)}</td><td>${esc(x.action)}</td><td class="small">${esc(x.target)}</td></tr>`).join("") || `<tr><td colspan="4"><div class="empty">${T("尚無紀錄。所有 AI 呼叫、人工覆核、匯出與設定變更都會記錄在這裡。")}</div></td></tr>`}</tbody></table></div>`;
      R.$("#auX", el).onclick = () => { const csv = "﻿時間,使用者,動作,對象\n" + S.audit.map((x) => [x.ts, x.u, x.action, x.target].map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n"); R.saveFile("操作紀錄.csv", csv, csv); };
    } else {
      const fb = Object.values(S.fb); const wrong = fb.filter((x) => x.t === "wrongcat");
      el.innerHTML = `<div class="grid g2" style="align-items:start"><section class="card"><h3 style="font-size:14px">${T("情報分類")}</h3><div class="row" style="margin-top:8px">${D.CATS.map((c) => `<span class="chip">${esc(T(c))}</span>`).join("")}</div>
        <h3 style="font-size:14px;margin-top:14px">${T("自訂標籤")}</h3><div class="row" style="margin-top:8px">${S.tagsExtra.map((t) => `<span class="chip on">${esc(t)}</span>`).join("") || `<span class="note">${T("尚無")}</span>`}<input id="tgIn" type="text" placeholder="${T("例如：數位投保")}" style="width:140px"><button class="btn sm" id="tgAdd">${T("新增")}</button></div></section>
        <section class="card"><h3 style="font-size:14px">${T("使用者回饋（B9）")}</h3><div class="grid g3" style="margin-top:8px"><div class="kpi"><span class="lab">${T("有用")}</span><span class="val">${fb.filter((x) => x.t === "useful").length}</span></div><div class="kpi"><span class="lab">${T("不相關")}</span><span class="val">${fb.filter((x) => x.t === "irrelevant").length}</span></div><div class="kpi"><span class="lab">${T("分類錯")}</span><span class="val">${wrong.length}</span></div></div>
          <p class="note" style="margin-top:8px">${T("「分類錯」的回饋會成為下一版 AI 分類提示的範例（few-shot），用來持續改善準確度。")}</p>
          ${wrong.map((w) => `<div class="small">${esc(w.u)} 回報應為「${esc(w.to)}」</div>`).join("")}</section></div>`;
      R.$("#tgAdd", el).onclick = () => { const t = R.$("#tgIn", el).value.trim(); if (!t) return; S.tagsExtra.push(t); R.save(); R.audit("新增標籤", t); R.route(); };
    }
  };

  // ================= O. TRUST =================
  R.ROUTES.trust = (v) => {
    const low = R.allProducts().map((p) => ({ p, n: R.SPEC.filter(([k]) => { const r = S.reviews[p.id] && S.reviews[p.id][k]; if (r && r.ok) return false; const c = p.conf && p.conf[k.split(".")[0]]; return c != null && c < 0.7; }).length })).filter((x) => x.n);
    const O = [
      ["O1", "每個 AI 產出都有來源", "摘要、比較、問答都標註出處（新聞、法規、商品名稱），點擊即可看到原文或商品規格。", "intel"],
      ["O2", "信心度標示", "AI 從條款抽取的每個欄位都有信心度，低於 70% 標黃並列入待確認清單。", "products"],
      ["O3", "人工覆核", "編輯權限的同事可以確認或修正 AI 抽取的值，修正後標記「已確認」並寫入操作紀錄。", "products"],
      ["O4", "免責標示", "所有 AI 產生的內容都標示「AI 產生，僅供參考」，匯出的報告也會附上。", "assistant"],
      ["O5", "只用公開資料，不拿來訓練", "系統只處理新聞、主管機關公告與公司公開商品資訊，不接觸客戶個資；送給 AI 的是公開資料與提問本身。正式版改用企業 API，資料不用於模型訓練。", "products"],
      ["O6", "符合金管會 AI 指引", "可解釋（附來源與理由）、可追溯（操作紀錄）、人為監督（覆核與回饋）、資料保護（不上傳個資）。", "regs"],
      ["O7", "尊重來源網站與著作權", "抓取前檢查 robots.txt，被拒絕的來源自動停用；只保存摘要與連結，不轉載全文。", "admin"],
      ["O8", "送 AI 前先遮罩", "商品開發 AI 送出前，本公司名稱、本公司商品名稱與自己登記的代號都換成代號；提問含身分證字號、手機或 Email 時不送出。", "compare?tab=dev"],
    ];
    // 資料從哪裡來（F181）：數量照網站現在載入的資料算
    const prods = R.allProducts(), banks = (((R.REAL || {}).shelf || {}).banks || []).length;
    const SRC = [
      ["保險業公開資訊觀測站、各壽險公司官網、保發中心商品資料庫", "商品條款、商品說明書、DM", "程式下載 PDF、抽出欄位；比較表每一格記下文件與頁碼，人工核對", T("{n} 張商品", { n: prods.length })],
      ["各壽險公司官網", "每月宣告利率（最近 36 個月）", "程式讀官網的宣告利率頁與每月 PDF", T("{n} 家公司", { n: 12 })],
      ["銀行官網", "架上的保險商品清單", "程式讀官網的商品清單", banks ? T("{n} 家銀行", { n: banks }) : ""],
      ["金管會、保發中心", "新聞稿、法規草案預告、裁罰、法規異動與函釋", "程式讀官網公告與 RSS", T("{n} 則", { n: D.REGS.length })],
      ["新聞 RSS（中央社、自由時報、經濟日報）", "標題、重點摘要與原文連結", "RSS，遵守 robots.txt，只存摘要與連結", T("{n} 則", { n: R.allNews().length })],
      ["政府資料開放平臺、聯徵中心、國發會、FRED", "保費收入、公司指標、房貸、人口、利率", "開放資料 API", ""],
    ];
    v.innerHTML = `<div class="ph"><div><div class="eyebrow">${T("O・AI 可信度與合規設計")}</div><h1>${T("AI 可信度")}</h1><p>${T("評審與法遵最常問的問題：AI 會不會亂講？資料從哪裡來？誰負責？這一頁整理系統怎麼回答這些問題。")}</p></div></div>
      <div class="grid g3">${O.map(([c, t, d, go]) => `<article class="card stack" style="gap:6px"><div class="row between"><span class="mono small muted">${c}</span><a class="small" href="#${go}">${T("在哪裡看到 →")}</a></div><h2 style="font-size:15px">${T(t)}</h2><p class="small ink2">${T(d)}</p></article>`).join("")}
        <article class="card stack" style="gap:6px;background:var(--accent-soft);border-color:var(--accent)"><span class="mono small muted">${T("狀態")}</span><h2 style="font-size:15px">${T("AI 連線：")}${T(R.AI.live ? "即時" : "示範模式")}</h2><p class="small ink2">${T(R.AI.live ? "AI 功能透過團隊伺服器即時產生，費用計入團隊的 API 帳戶。" : "目前未連上 AI 伺服器，AI 功能使用預先產生的示範回覆。點右上角的 AI 狀態輸入團隊密碼後，即可即時產生。")}</p></article></div>
      <section class="card"><div class="card-h"><h2>${T("資料從哪裡來")}</h2></div><div class="tw"><table class="t"><thead><tr><th>${T("來源")}</th><th>${T("內容")}</th><th>${T("方式")}</th><th class="num">${T("數量")}</th></tr></thead><tbody>${SRC.map(([a, b, c, d]) => `<tr><td>${esc(T(a))}</td><td>${esc(T(b))}</td><td>${esc(T(c))}</td><td class="num tnum">${esc(d)}</td></tr>`).join("")}</tbody></table></div></section>
      <div class="grid g2" style="align-items:start"><section class="card"><div class="card-h"><h2>${T("待人工確認的 AI 抽取結果")}</h2><span class="code">O2・O3</span></div>${low.map((x) => `<div class="row between" style="padding:6px 0;border-bottom:1px solid var(--line)"><button class="chip btnlike" data-open-product="${x.p.id}">${esc(R.coName(x.p.co))}｜${esc(R.pname(x.p))}</button><span class="chip" style="background:var(--warn-soft)">${x.n} ${T("欄待確認")}</span></div>`).join("") || `<div class="note">${T("全部已確認")}</div>`}</section>
        <section class="card"><div class="card-h"><h2>${T("風險評估")}</h2><span class="note">${T("競賽要求：限制與風險")}</span></div><div class="tw"><table class="t"><thead><tr><th>${T("風險")}</th><th>${T("因應")}</th></tr></thead><tbody>
          <tr><td>${T("AI 幻覺（編造不存在的資訊）")}</td><td class="small">${T("只根據資料庫回答、強制附來源編號、查不到直接說沒有；高影響內容需人工覆核")}</td></tr>
          <tr><td>${T("資料過時或來源失效")}</td><td class="small">${T("每個來源顯示上次抓取時間與狀態，異常會在後台標紅")}</td></tr>
          <tr><td>${T("著作權與網站條款")}</td><td class="small">${T("遵守 robots，只存摘要與連結")}</td></tr>
          <tr><td>${T("分類或重要性判斷偏誤")}</td><td class="small">${T("使用者回饋（B9）持續修正，並保留人工調整")}</td></tr>
          <tr><td>${T("過度依賴 AI 做決策")}</td><td class="small">${T("AI 產出定位為「草稿與提醒」，決策前需查證，介面全程標示")}</td></tr>
          <tr><td>${T("機密外洩")}</td><td class="small">${T("不處理內部與客戶資料；正式版用企業 API、資料不用於模型訓練")}</td></tr></tbody></table></div></section></div>
      <section class="card"><div class="card-h"><h2>${T("展示範圍、限制與落地架構")}</h2><span class="note">${T("原型 vs 正式版")}</span></div>
        <div class="grid g2"><div><h3 style="font-size:14px">${T("這個原型做到的")}</h3><ul class="md small"><li>${T("15 個功能模組（A–O）都可操作")}</li><li>${T("AI 功能在輸入團隊密碼後為即時產生；否則使用示範回覆")}</li><li>${T("所有商品、情報、法規、宣告利率與市場數據都是公開的真實資料，由 insurance-intel 爬蟲每天自動更新（{t}），附來源連結", { t: esc(R.REAL.meta.snapshot_at) })}</li><li>分紅、房貸壽險、美元利變商品只有銀行上架清單的名稱與險種，沒有費用與保費門檻；銀行銷售量、客群等法巴內部資料沒有公開來源，不顯示</li><li>${T("個人設定、留言與指派存在瀏覽器中")}</li><li>${T("登入密碼以雜湊存在瀏覽器，權限分管理員／編輯／檢視三級（原型示範，正式版改用 SSO）")}</li></ul></div>
        <div><h3 style="font-size:14px">${T("正式版的架構")}</h3><div class="stack small" style="gap:6px">${[["資料蒐集", "排程爬蟲＋RSS（原型：本機 launchd 每天兩次；正式版改 Cloud Scheduler），遵守 robots"], ["資料庫", "PostgreSQL＋pgvector（情報、商品、版本、向量索引）"], ["AI 層", "Claude API：分類、摘要、規格抽取、RAG 問答，所有輸出附來源"], ["應用層", "Next.js 網頁，SSO 登入，依部門權限"], ["通知", "Email／Microsoft Teams，排程寄送週報"]].map(([a, b], i) => `<div class="row" style="flex-wrap:nowrap;align-items:flex-start"><span class="mono muted" style="flex:none;width:18px">${i + 1}</span><b style="flex:none;width:72px;font-weight:500">${T(a)}</b><span class="ink2">${T(b)}</span></div>`).join("")}</div></div></div></section>`;
  };

  // ================= Demo tour =================
  // 導覽（F181 更新成現在的網站）：頭像選單「使用教學」打開；這台電腦第一次登入時角落問一句（R.tourHint，記在 radar-tour-v1）
  const TOUR_KEY = "radar-tour-v1";
  const tourSeen = () => { try { localStorage.setItem(TOUR_KEY, "1"); } catch (e) { /* 無痕模式 */ } };
  const STEPS = [
    { t: "1. 首頁：今天最重要的動態", d: "輪播海報整理今天最重要的動態，順序依登入者的部門調整。", go: "home", hl: ".hero" },
    { t: "2. 新聞：重點摘要與原文", d: "每則新聞都有重點摘要、來源與原文連結；按摘要旁的喇叭可以朗讀。", go: () => { const n = R.allNews().slice().sort((a, b) => b.imp - a.imp)[0]; return n ? `intel?news=${n.id}` : "intel"; } },
    { t: "3. 商品資料庫：找商品、勾選比較", d: "依公司、險種、幣別篩選，勾選 2 張以上按「建立比較表」。", go: "products" },
    { t: "4. 比較表：每一格都查得到出處", d: "點任何一格，右邊列出數值與出處；點出處直接打開條款或說明書的那一頁，原文畫上螢光筆。", go: () => { const inv = R.allProducts().filter((p) => p.auto); const self = inv.find((p) => p.co === "cardif"); const ids = [self].concat(inv.filter((p) => p.co !== "cardif" && p.sub === (self || {}).sub).slice(0, 2)).filter(Boolean).map((p) => p.id); return `compare?ids=${ids.join(",")}`; } },
    { t: "5. 商品開發：從現有商品改規格", d: "選一張商品當起點，改費用或條件，馬上看到在市場上的位置與每年持有成本的變化。", go: "compare?tab=dev" },
    { t: "6. 小助手：任何一頁都能問", d: "按右下角或 ⌘K／Ctrl+K，打字或用講的；用講的問，回答會念出來。", go: null, run: () => { if (R.assistant) R.assistant.open(); } },
    { t: "7. 右上角頭像：個人設定", d: "文字大小、中英文、深淺色、切換帳號都在這裡，這份導覽也可以從這裡再打開。", go: null, run: () => { if (R.assistant) R.assistant.close(); const b = document.getElementById("userBtn"); if (b && document.getElementById("userPop").hidden) b.click(); } },
  ];
  R.tourHint = () => {
    try { if (localStorage.getItem(TOUR_KEY)) return; } catch (e) { return; }
    if (!R.session || document.querySelector(".tour") || document.documentElement.classList.contains("projecting")) return;
    const box = document.createElement("div"); box.className = "tour tour-hint"; box.setAttribute("role", "dialog"); box.setAttribute("aria-label", T("使用教學"));
    box.innerHTML = `<b>${T("第一次使用嗎？")}</b><div class="row between"><button class="btn sm ghost" id="thX">${T("不用了")}</button><button class="btn sm primary" id="thGo">${T("看一分鐘導覽")}</button></div>`;
    document.body.appendChild(box);
    box.querySelector("#thX").onclick = () => { tourSeen(); box.remove(); };
    box.querySelector("#thGo").onclick = () => { tourSeen(); box.remove(); R.tour(0); };
  };
  R.tour = (i = 0) => {
    const hint = document.querySelector(".tour-hint"); if (hint) hint.remove();
    let box = document.querySelector(".tour:not(.tour-hint)"); if (!box) { box = document.createElement("div"); box.className = "tour"; box.setAttribute("role", "dialog"); box.setAttribute("aria-label", "Demo 導覽"); document.body.appendChild(box); }
    tourSeen();
    const s = STEPS[i]; R.closeLayer();
    if (s.pre) s.pre();
    const to = typeof s.go === "function" ? s.go() : s.go; if (to) R.go(to);   // go 是 null：留在目前這一頁
    setTimeout(() => { R.$$(".hl").forEach((e) => e.classList.remove("hl")); if (s.hl) { const e = R.$(s.hl); if (e) { e.classList.add("hl"); e.scrollIntoView({ block: "center", behavior: "smooth" }); } } if (s.run) s.run(); }, 80);
    box.innerHTML = `<div class="steps">${STEPS.map((_, k) => `<i class="${k <= i ? "on" : ""}"></i>`).join("")}</div><b>${esc(T(s.t))}</b><p class="small ink2">${esc(T(s.d))}</p><div class="row between"><button class="btn sm ghost" id="tX">${T("結束導覽")}</button><div class="row">${i ? `<button class="btn sm" id="tP">${T("上一步")}</button>` : ""}${i < STEPS.length - 1 ? `<button class="btn sm primary" id="tN">${T("下一步")}</button>` : `<button class="btn sm primary" id="tX2">${T("完成")}</button>`}</div></div>`;
    const end = () => { box.remove(); R.$$(".hl").forEach((e) => e.classList.remove("hl")); const up = document.getElementById("userPop"); if (up && !up.hidden) document.getElementById("userBtn").click(); };
    box.querySelector("#tX").onclick = end;
    const n = box.querySelector("#tN"); if (n) n.onclick = () => R.tour(i + 1);
    const p = box.querySelector("#tP"); if (p) p.onclick = () => R.tour(i - 1);
    const x2 = box.querySelector("#tX2"); if (x2) x2.onclick = end;
  };
})();
