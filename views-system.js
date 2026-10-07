/* views-system.js — L 追蹤與通知、M 團隊協作、N 後台管理、O AI 可信度、Demo 導覽 */
(function () {
  const T = (s, vars) => window.I18N.t(s, vars); // 介面文字翻譯（js/i18n.js）；這個檔案的 t 常被當區域變數，所以用 T
  const R = window.R, D = R.D, esc = R.esc;

  // ================= L. WATCH =================
  const RULE_T = { co_new: "公司有新商品或調整", rate_above: "美元利變宣告利率高於", imp: "情報重要性達到", keyword: "標題含關鍵字" };
  R.ROUTES.watch = (v) => {
    const w = S.watch; const notes = R.notifications();
    v.innerHTML = `<div class="ph"><div><div class="eyebrow">${T("L・追蹤清單與通知")}</div><h1>${T("追蹤與通知")}</h1><p>${T("訂閱公司、商品、險種與關鍵字；設定警示規則後，符合的情報會出現在右上角通知中心，並依頻率寄送 email。")}</p></div></div>
      <div class="grid g2" style="align-items:start">
        <section class="card stack"><div class="card-h" style="margin:0"><h2>${T("我的追蹤")}</h2><span class="code">L1</span></div>
          <div><div class="small muted">${T("公司")}</div><div class="row" style="margin-top:4px">${D.COMPANIES.filter((c) => !c.self).map((c) => `<button class="chip btnlike ${w.co.includes(c.id) ? "on" : ""}" data-wco="${c.id}">${esc(c.name)}</button>`).join("")}</div></div>
          <div><div class="small muted">${T("險種戰場")}</div><div class="row" style="margin-top:4px">${Object.values(D.LINES).map((l) => `<button class="chip btnlike ${w.line.includes(l.id) ? "on" : ""}" data-wl="${l.id}"><span class="sw" style="background:${R.lineColor(l.id)}"></span>${esc(l.name)}</button>`).join("")}</div></div>
          <div><div class="small muted">${T("關鍵字")}</div><div class="row" style="margin-top:4px">${w.kw.map((k) => `<span class="chip on">${esc(k)}<button class="btn sm ghost" style="padding:0 4px" data-rkw="${esc(k)}" aria-label="${T("移除")}">✕</button></span>`).join("")}<input id="kwIn" type="text" placeholder="${T("新增關鍵字")}" style="width:120px"><button class="btn sm" id="kwAdd">${T("新增")}</button></div></div>
          <div><div class="small muted">${T("商品")}</div><div class="stack" style="gap:4px;margin-top:4px">${w.prod.map((p) => R.prod(p)).filter(Boolean).map((p) => `<div class="row between"><button class="chip btnlike" data-open-product="${p.id}">${esc(R.coName(p.co))}｜${esc(R.pname(p))}</button><button class="btn sm ghost" data-rp="${p.id}">${T("移除")}</button></div>`).join("")}
            <select id="pAdd" aria-label="${T("新增追蹤商品")}"><option value="">${T("＋ 追蹤商品")}</option>${R.allProducts().filter((p) => !w.prod.includes(p.id)).map((p) => `<option value="${p.id}">${esc(R.coName(p.co))}｜${esc(R.pname(p))}</option>`).join("")}</select></div></div></section>
        <section class="card stack"><div class="card-h" style="margin:0"><h2>${T("警示規則")}</h2><span class="code">L2</span></div>
          ${S.rules.map((r) => `<div class="row between" style="padding:6px 0;border-bottom:1px solid var(--line)"><label class="row"><input type="checkbox" data-ron="${r.id}" ${r.on ? "checked" : ""}> ${esc(r.label)}</label><button class="btn sm ghost" data-rdel="${r.id}">${T("刪除")}</button></div>`).join("")}
          <div class="grid fluid" style="grid-template-columns:minmax(0,1.3fr) minmax(0,1fr) auto;gap:8px;align-items:end;margin-top:6px">
            <div class="field"><label for="rType">${T("新增規則")}</label><select id="rType">${Object.entries(RULE_T).map(([k, t]) => `<option value="${k}">${t}</option>`).join("")}</select></div>
            <div class="field" id="rParam"></div><button class="btn primary" id="rAdd">${T("新增")}</button></div></section>
        <section class="card stack"><div class="card-h" style="margin:0"><h2>${T("通知頻率")}</h2><span class="code">L4</span></div>
          <div class="seg" role="group">${["即時", "每日摘要", "每週"].map((f) => `<button data-freq="${f}" aria-pressed="${S.freq === f}">${T(f)}</button>`).join("")}</div>
          <label class="row"><input type="checkbox" id="emOn" ${S.email ? "checked" : ""}> ${T("同步寄送 email")}</label><p class="note">${T("即時：站內通知立刻出現；每日摘要：每天 08:30 寄一封彙整信；每週：併入週一週報。")}</p></section>
        <section class="card"><div class="card-h"><h2>${T("通知中心")}</h2><div class="row"><span class="code">L3</span><span class="badge">${notes.filter((n) => !S.read[n.id]).length} ${T("則未讀")}</span></div></div>
          <div class="stack" style="gap:0">${notes.map((n) => `<button class="notif ${S.read[n.id] ? "" : "unread"}" data-nt="${n.target}" data-nid="${n.id}"><div class="small muted">${esc(n.rule)}・${esc(n.d)}</div><div>${esc(n.t)}</div></button>`).join("") || `<div class="empty">${T("沒有通知")}</div>`}</div></section></div>`;
    const re = () => { R.save(); R.renderBell(); R.route(); };
    R.$$("[data-wco]", v).forEach((b) => (b.onclick = () => { const id = b.dataset.wco; w.co = w.co.includes(id) ? w.co.filter((x) => x !== id) : w.co.concat(id); re(); }));
    R.$$("[data-wl]", v).forEach((b) => (b.onclick = () => { const id = b.dataset.wl; w.line = w.line.includes(id) ? w.line.filter((x) => x !== id) : w.line.concat(id); re(); }));
    R.$$("[data-rkw]", v).forEach((b) => (b.onclick = () => { w.kw = w.kw.filter((x) => x !== b.dataset.rkw); re(); }));
    R.$("#kwAdd", v).onclick = () => { const k = R.$("#kwIn", v).value.trim(); if (k && !w.kw.includes(k)) { w.kw.push(k); re(); } };
    R.$$("[data-rp]", v).forEach((b) => (b.onclick = () => { w.prod = w.prod.filter((x) => x !== b.dataset.rp); re(); }));
    R.$("#pAdd", v).onchange = (e) => { if (e.target.value) { w.prod.push(e.target.value); re(); } };
    R.$$("[data-ron]", v).forEach((c) => (c.onchange = () => { S.rules.find((r) => r.id === c.dataset.ron).on = c.checked; R.audit("切換通知規則", c.dataset.ron); re(); }));
    R.$$("[data-rdel]", v).forEach((b) => (b.onclick = () => { S.rules = S.rules.filter((r) => r.id !== b.dataset.rdel); re(); }));
    const param = () => { const t = R.$("#rType", v).value; R.$("#rParam", v).innerHTML = t === "co_new" ? `<label for="rp">${T("公司")}</label><select id="rp">${D.COMPANIES.filter((c) => !c.self).map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join("")}</select>` : t === "rate_above" ? `<label for="rp">${T("門檻（%）")}</label><input id="rp" type="number" step="0.05" value="4.35">` : t === "imp" ? `<label for="rp">${T("重要性")}</label><select id="rp"><option>4</option><option>5</option></select>` : `<label for="rp">${T("關鍵字")}</label><input id="rp" type="text" value="長照">`; };
    param(); R.$("#rType", v).onchange = param;
    R.$("#rAdd", v).onclick = () => { const t = R.$("#rType", v).value, p = R.$("#rp", v).value; if (!p) return;
      const r = { id: R.uid(), type: t, on: true }; if (t === "co_new") { r.co = p; r.label = `${R.coName(p)}有新商品或商品調整`; } else if (t === "rate_above") { r.v = +p; r.label = `任一公司美元利變宣告利率 ≥ ${(+p).toFixed(2)}%`; } else if (t === "imp") { r.v = +p; r.label = `任何重要性 ${p} 以上的情報`; } else { r.kw = p; r.label = `關鍵字「${p}」`; }
      S.rules.push(r); R.audit("新增通知規則", r.label); re(); };
    R.$$("[data-freq]", v).forEach((b) => (b.onclick = () => { S.freq = b.dataset.freq; re(); }));
    R.$("#emOn", v).onchange = (e) => { S.email = e.target.checked; re(); };
    R.$$("[data-nt]", v).forEach((b) => (b.onclick = () => { S.read[b.dataset.nid] = 1; R.save(); R.renderBell(); R.openTarget(b.dataset.nt); }));
  };

  // ================= M. COLLAB =================
  const itemLabel = (id) => { const n = R.news(id), p = R.prod(id), j = R.idea(id); return n ? n.t : p ? `${R.coName(p.co)}｜${p.name}` : j ? j.t : id; };
  R.ROUTES.collab = (v) => {
    const me = R.me(); const f = R.asgF || "mine";
    const asg = S.assign.filter((a) => (f === "mine" ? a.to === me.id : f === "byme" ? a.by === me.id : true));
    const cms = Object.entries(S.comments).flatMap(([k, arr]) => arr.map((c) => ({ k, ...c }))).sort((a, b) => (a.ts < b.ts ? 1 : -1));
    v.innerHTML = `<div class="ph"><div><div class="eyebrow">${T("M・協作功能")}</div><h1>${T("團隊協作")}</h1><p>${T("在情報、商品上留言並 @同事、把情報指派給人追蹤、用資料夾整理收藏。目前以「")}${esc(me.name)}（${esc(me.role)}${T("）」身分操作，要換人操作請從右上角登出再登入。")}</p></div></div>
      <div class="grid g-main" style="align-items:start"><section class="card"><div class="card-h"><h2>${T("指派追蹤")}</h2><div class="row"><span class="code">M2</span><div class="seg">${[["mine", "指派給我"], ["byme", "我指派的"], ["all", "全部"]].map(([k, t]) => `<button data-af="${k}" aria-pressed="${f === k}">${T(t)}</button>`).join("")}</div></div></div>
        ${asg.map((a) => `<div class="row" style="padding:10px 0;border-bottom:1px solid var(--line);align-items:flex-start;flex-wrap:nowrap"><input type="checkbox" data-done="${a.id}" ${a.done ? "checked" : ""} aria-label="${T("完成")}"><div style="flex:1;min-width:0"><div class="small muted">${esc(R.user(a.by).name)} → <b>${esc(R.user(a.to).name)}</b>${T("・期限")} ${esc(a.due)}${a.done ? "・已完成" : ""}</div><div style="${a.done ? "text-decoration:line-through;color:var(--muted)" : ""}">${esc(a.note)}</div><div class="row" style="margin-top:4px">${R.citeHTML(a.item)}<span class="small ink2">${esc(itemLabel(a.item))}</span></div></div></div>`).join("") || `<div class="empty">${T("沒有指派項目")}</div>`}</section>
        <section class="card"><div class="card-h"><h2>${T("最新留言")}</h2><span class="code">M1</span></div>${cms.slice(0, 10).map((c) => `<div style="padding:8px 0;border-bottom:1px solid var(--line)"><div class="small"><b>${esc(c.u)}</b> <span class="muted mono">${esc(c.ts)}</span> ${T("在")} ${R.citeHTML(c.k)}</div><div class="small">${esc(c.t)}</div></div>`).join("") || `<div class="note">${T("還沒有留言。打開任一則情報或商品，在最下方留言並 @同事。")}</div>`}</section></div>
      <section class="card"><div class="card-h"><h2>${T("收藏資料夾")}</h2><div class="row"><span class="code">M3</span><input id="fdName" type="text" placeholder="${T("新資料夾名稱")}"><button class="btn sm" id="fdAdd">${T("新增資料夾")}</button></div></div>
        <div class="grid g3">${S.folders.map((fd) => `<div class="card" style="background:var(--surface-2)"><div class="row between"><b>${esc(fd.name)}</b><button class="btn sm ghost" data-fdel="${fd.id}">${T("刪除")}</button></div><div class="note">${fd.items.length} ${T("項・團隊共享")}</div><div class="stack" style="gap:4px;margin-top:8px">${fd.items.map((i) => `<div class="row small" style="flex-wrap:nowrap">${R.citeHTML(i)}<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(itemLabel(i))}</span></div>`).join("")}</div></div>`).join("")}</div></section>
      <section class="card"><div class="card-h"><h2>${T("團隊成員")}</h2><span class="note">${T("示範使用者")}</span></div><div class="row">${D.TEAM.map((m) => `<span class="chip ${m.id === me.id ? "on" : ""}">${esc(m.name)}・${esc(m.role)}</span>`).join("")}</div></section>`;
    R.$$("[data-af]", v).forEach((b) => (b.onclick = () => { R.asgF = b.dataset.af; R.route(); }));
    R.$$("[data-done]", v).forEach((c) => (c.onchange = () => { const a = S.assign.find((x) => x.id === c.dataset.done); a.done = c.checked; R.save(); R.audit(c.checked ? "完成指派" : "重開指派", a.item); R.route(); }));
    R.$("#fdAdd", v).onclick = () => { const n = R.$("#fdName", v).value.trim(); if (!n) return; S.folders.push({ id: R.uid(), name: n, items: [] }); R.save(); R.route(); };
    R.$$("[data-fdel]", v).forEach((b) => (b.onclick = () => { S.folders = S.folders.filter((x) => x.id !== b.dataset.fdel); R.save(); R.route(); }));
  };

  // ================= N. ADMIN =================
  R.ROUTES.admin = (v) => {
    if (!R.can("admin")) {
      v.innerHTML = `<div class="ph"><div><div class="eyebrow">${T("N・後台管理")}</div><h1>${T("後台管理")}</h1></div></div><div class="callout warn">${T("後台管理只開放給「管理員」。你目前的權限是「")}${esc(R.perm())}${T("」，如需調整請洽管理員。")}</div>`;
      return;
    }
    const tab = R.admTab || "sources";
    const tabs = [["sources", "資料來源", "N1"], ["targets", "公司與戰場", "N2"], ["users", "使用者與權限", "N3"], ["usage", "AI 用量", "N4"], ["audit", "操作紀錄", "N5"], ["tags", "分類與標籤", "N6"]];
    v.innerHTML = `<div class="ph"><div><div class="eyebrow">${T("N・後台管理")}</div><h1>${T("後台管理")}</h1><p>${T("管理資料來源、追蹤範圍、權限與 AI 成本，所有操作都有稽核紀錄。")}</p></div><div class="acts"><button class="btn" id="resetBtn">${T("重設示範資料")}</button></div></div>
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
      const tr = window.I18N.t, PERM_NOTE = { 管理員: "可管理來源、權限與 AI 預算", 編輯: "可修正 AI 抽取結果、新增情報與商品", 檢視: "可閱讀、留言、使用 AI 研究助理" };
      el.innerHTML = `<div class="tw"><table class="t"><thead><tr><th>${tr("姓名")}</th><th>${tr("部門角色")}</th><th>${tr("權限")}</th><th>${tr("上次登入")}</th><th>${tr("密碼")}</th></tr></thead><tbody>${D.TEAM.map((m) => { const p = R.acct.profile(m.id), last = R.acct.logins(m.id)[0];
        return `<tr><td><div class="row" style="flex-wrap:nowrap">${R.avatar(m.id, "sm")}<div style="min-width:0">${esc(p.name)}${m.id === R.me().id ? ` <span class="note">${tr("（你）")}</span>` : ""}${p.title ? `<div class="small muted">${esc(p.title)}</div>` : ""}${p.email ? `<div class="small muted">${esc(p.email)}</div>` : ""}</div></div></td>
          <td><select data-role="${m.id}" aria-label="${esc(p.name)} ${tr("部門角色")}">${Object.entries(window.ROLE_CONFIG).map(([k, c]) => `<option value="${k}" ${p.role === k ? "selected" : ""}>${esc(tr(c.name))}（${esc(tr(c.dept))}）</option>`).join("")}</select></td>
          <td><select data-perm="${m.id}" aria-label="${esc(p.name)} ${tr("權限")}">${["管理員", "編輯", "檢視"].map((x) => `<option value="${x}" ${p.perm === x ? "selected" : ""}>${tr(x)}</option>`).join("")}</select><div class="small ink2">${tr(PERM_NOTE[p.perm] || "")}</div></td>
          <td class="small tnum">${last ? window.UI.fmtDateTime(last.ts) : `<span class="muted">${tr("尚未登入")}</span>`}</td>
          <td style="white-space:nowrap"><span class="small ${p.customPw ? "ink2" : "muted"}">${tr(p.customPw ? "已自訂" : "預設密碼")}</span> ${p.customPw ? `<button class="btn sm ghost" data-pwreset="${m.id}">${tr("重設")}</button>` : ""}</td></tr>`; }).join("")}</tbody></table></div>
        <p class="note" style="margin-top:8px">${tr("部門角色決定登入後預設看哪個首頁，以及交辦收件匣收哪個部門的交辦。忘記密碼時可在這裡重設為預設密碼，本人登入後可從右上角自行修改。正式版會串接 Supabase 登入，帳號資料改存在伺服器。")}</p>`;
      R.$$("[data-role]", el).forEach((s) => (s.onchange = () => {
        const id = s.dataset.role, before = R.acct.profile(id).roleName;
        R.acct.setRole(id, s.value);
        R.audit("變更部門角色", `${R.user(id).name}：${before} → ${window.ROLE_CONFIG[s.value].name}`);
        R.toast(tr("已將 {name} 的部門角色改為「{role}」", { name: R.user(id).name, role: tr(window.ROLE_CONFIG[s.value].name) }));
        if (id === R.session.uid) R.renderUser();
        R.route();
      }));
      R.$$("[data-perm]", el).forEach((s) => (s.onchange = () => {
        const u = R.account(s.dataset.perm);
        if (u.perm === "管理員" && s.value !== "管理員" && S.users.filter((x) => x.perm === "管理員").length <= 1) { s.value = "管理員"; return R.toast(tr("至少要保留一位管理員")); }
        u.perm = s.value; R.save(); R.applyPerm(); R.renderUser(); R.audit("變更權限", `${R.user(u.id).name} → ${s.value}`); R.route();
      }));
      R.$$("[data-pwreset]", el).forEach((b) => (b.onclick = () => { const id = b.dataset.pwreset; R.resetPw(id); R.audit("重設密碼", R.user(id).name); R.toast(tr("已將 {name} 的密碼重設為預設密碼", { name: R.user(id).name })); R.route(); }));
    } else if (tab === "usage") {
      const a = S.ai; const tok = Math.round((a.inChars + a.outChars) / 1.5); const pct = Math.min(100, (a.calls / S.budget) * 100);
      el.innerHTML = `<div class="grid g4"><div class="card kpi"><span class="lab">${T("AI 呼叫次數（本瀏覽器）")}</span><span class="val">${a.calls}</span></div><div class="card kpi"><span class="lab">${T("即時 AI／示範回覆")}</span><span class="val">${a.live}<small>／${a.demo}</small></span></div><div class="card kpi"><span class="lab">${T("估計 tokens")}</span><span class="val">${R.fmt(tok)}</span><span class="delta muted">${T("輸入")} ${R.fmt(a.inChars)} 字、輸出 ${R.fmt(a.outChars)} ${T("字")}</span></div>
        <div class="card kpi"><span class="lab">${T("本月呼叫上限")}</span><span class="val">${R.fmt(S.budget)}</span><div style="height:6px;background:var(--accent-soft);border-radius:3px"><div style="height:6px;width:${pct}%;background:${pct > 80 ? "var(--crit)" : "var(--accent)"};border-radius:0 3px 3px 0"></div></div><span class="delta muted">${T("已用")} ${pct.toFixed(1)}%</span></div></div>
        <section class="card" style="margin-top:14px"><div class="card-h"><h3>${T("各功能使用次數")}</h3></div><div id="useC"></div></section>
        <p class="note" style="margin-top:8px">${T("此原型的 AI 透過團隊伺服器呼叫 Claude API，費用計入團隊的 Anthropic API 帳戶。上方次數只統計這個瀏覽器；實際費用與上限請到 Anthropic Console 查看與設定。")}</p>`;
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
      ["O1", "每個 AI 產出都有來源", "摘要、比較、問答都以 [N500]、[P400] 這類編號標註出處，點擊即可看到原文或商品規格。", "intel"],
      ["O2", "信心度標示", "AI 從條款抽取的每個欄位都有信心度，低於 70% 標黃並列入待確認清單。", "products"],
      ["O3", "人工覆核", "編輯權限的同事可以確認或修正 AI 抽取的值，修正後標記「已確認」並寫入操作紀錄。", "products"],
      ["O4", "免責標示", "所有 AI 產生的內容都標示「AI 產生，僅供參考」，匯出的報告也會附上。", "reports"],
      ["O5", "只用公開資料", "系統只處理新聞、主管機關公告與公司公開商品資訊，不接觸客戶個資；上傳區也有提醒。", "products"],
      ["O6", "符合金管會 AI 指引", "可解釋（附來源與理由）、可追溯（操作紀錄）、人為監督（覆核與回饋）、資料保護（不上傳個資）。", "regs"],
      ["O7", "尊重來源網站與著作權", "抓取前檢查 robots.txt，被拒絕的來源自動停用；只保存摘要與連結，不轉載全文。", "admin"],
    ];
    v.innerHTML = `<div class="ph"><div><div class="eyebrow">${T("O・AI 可信度與合規設計")}</div><h1>${T("AI 可信度")}</h1><p>${T("評審與法遵最常問的問題：AI 會不會亂講？資料從哪裡來？誰負責？這一頁整理系統怎麼回答這些問題。")}</p></div></div>
      <div class="grid g3">${O.map(([c, t, d, go]) => `<article class="card stack" style="gap:6px"><div class="row between"><span class="mono small muted">${c}</span><a class="small" href="#${go}">${T("在哪裡看到 →")}</a></div><h2 style="font-size:15px">${T(t)}</h2><p class="small ink2">${T(d)}</p></article>`).join("")}
        <article class="card stack" style="gap:6px;background:var(--accent-soft);border-color:var(--accent)"><span class="mono small muted">${T("狀態")}</span><h2 style="font-size:15px">${T("AI 連線：")}${T(R.AI.live ? "即時" : "示範模式")}</h2><p class="small ink2">${R.AI.live ? "AI 功能透過團隊伺服器即時產生，費用計入團隊的 API 帳戶。" : "目前未連上 AI 伺服器，AI 功能使用預先產生的示範回覆。點右上角的 AI 狀態輸入團隊密碼後，即可即時產生。"}</p></article></div>
      <div class="grid g2" style="align-items:start"><section class="card"><div class="card-h"><h2>${T("待人工確認的 AI 抽取結果")}</h2><span class="code">O2・O3</span></div>${low.map((x) => `<div class="row between" style="padding:6px 0;border-bottom:1px solid var(--line)"><button class="chip btnlike" data-open-product="${x.p.id}">${esc(R.coName(x.p.co))}｜${esc(R.pname(x.p))}</button><span class="chip" style="background:var(--warn-soft)">${x.n} ${T("欄待確認")}</span></div>`).join("") || `<div class="note">${T("全部已確認")}</div>`}</section>
        <section class="card"><div class="card-h"><h2>${T("風險評估")}</h2><span class="note">${T("競賽要求：限制與風險")}</span></div><div class="tw"><table class="t"><thead><tr><th>${T("風險")}</th><th>${T("因應")}</th></tr></thead><tbody>
          <tr><td>${T("AI 幻覺（編造不存在的資訊）")}</td><td class="small">${T("只根據資料庫回答、強制附來源編號、查不到直接說沒有；高影響內容需人工覆核")}</td></tr>
          <tr><td>${T("資料過時或來源失效")}</td><td class="small">${T("每個來源顯示上次抓取時間與狀態，異常會在後台標紅")}</td></tr>
          <tr><td>${T("著作權與網站條款")}</td><td class="small">${T("遵守 robots，只存摘要與連結")}</td></tr>
          <tr><td>${T("分類或重要性判斷偏誤")}</td><td class="small">${T("使用者回饋（B9）持續修正，並保留人工調整")}</td></tr>
          <tr><td>${T("過度依賴 AI 做決策")}</td><td class="small">${T("AI 產出定位為「草稿與提醒」，決策前需查證，介面全程標示")}</td></tr>
          <tr><td>${T("機密外洩")}</td><td class="small">${T("不處理內部與客戶資料；正式版用企業 API、資料不用於模型訓練")}</td></tr></tbody></table></div></section></div>
      <section class="card"><div class="card-h"><h2>${T("展示範圍、限制與落地架構")}</h2><span class="note">${T("原型 vs 正式版")}</span></div>
        <div class="grid g2"><div><h3 style="font-size:14px">${T("這個原型做到的")}</h3><ul class="md small"><li>${T("15 個功能模組（A–O）都可操作")}</li><li>${T("AI 功能在輸入團隊密碼後為即時產生；否則使用示範回覆")}</li><li>所有商品、情報、法規、宣告利率與市場數據都是公開的真實資料，由 insurance-intel 爬蟲每天自動更新（${esc(R.REAL.meta.snapshot_at)}），附來源連結</li><li>分紅、房貸壽險、美元利變商品只有銀行上架清單的名稱與險種，沒有費用與保費門檻；銀行銷售量、客群等法巴內部資料沒有公開來源，不顯示</li><li>${T("個人設定、留言與指派存在瀏覽器中")}</li><li>${T("登入密碼以雜湊存在瀏覽器，權限分管理員／編輯／檢視三級（原型示範，正式版改用 SSO）")}</li></ul></div>
        <div><h3 style="font-size:14px">${T("正式版的架構")}</h3><div class="stack small" style="gap:6px">${[["資料蒐集", "排程爬蟲＋RSS（原型：本機 launchd 每天兩次；正式版改 Cloud Scheduler），遵守 robots"], ["資料庫", "PostgreSQL＋pgvector（情報、商品、版本、向量索引）"], ["AI 層", "Claude API：分類、摘要、規格抽取、RAG 問答，所有輸出附來源"], ["應用層", "Next.js 網頁，SSO 登入，依部門權限"], ["通知", "Email／Microsoft Teams，排程寄送週報"]].map(([a, b], i) => `<div class="row" style="flex-wrap:nowrap;align-items:flex-start"><span class="mono muted" style="flex:none;width:18px">${i + 1}</span><b style="flex:none;width:72px;font-weight:500">${a}</b><span class="ink2">${b}</span></div>`).join("")}</div></div></div></section>`;
  };

  // ================= Demo tour =================
  const STEPS = [
    { t: "1. 首頁：一眼看出哪個戰場有狀況", d: "首頁依角色切換（右上角「示範角色」）。戰場燈號與事件卡都來自爬蟲抓到的真實資料：金管會、保發中心、宣告利率、銀行上架、新核准商品。", go: "home", pre: () => window.setCurrentRole("pm"), hl: "#w-battlefields" },
    { t: "2. 點開情報：為什麼重要、對法巴的影響", d: "重點、影響哪條商品線、來源可追溯（附原文連結）。", go: () => { const n = R.allNews().slice().sort((a, b) => b.imp - a.imp)[0]; return n ? `event?id=${n.id}` : "home"; } },
    { t: "3. 並排比較：法巴與競品的投資型商品", d: "條款欄位並排，差異欄位整列標底色。可在「商品資料庫」勾選 2–4 張商品比較。", go: () => { const inv = R.allProducts().filter((p) => p.auto); const self = inv.find((p) => p.co === "cardif"); const ids = [self].concat(inv.filter((p) => p.co !== "cardif" && p.sub === (self || {}).sub).slice(0, 2)).filter(Boolean).map((p) => p.id); return `compare?ids=${ids.join(",")}`; } },
    { t: "4. 跨部門交辦：PM 轉給精算", d: "事件卡按「轉交」就能交給其他部門；精算首頁的收件匣可以改狀態，主管首頁同步看到進度。", go: "home", pre: () => window.setCurrentRole("actuary"), hl: "#w-inbox" },
    { t: "5. 問 AI：我們該怎麼回應？", d: "答案附來源編號，點擊可看原文；查不到會直說。", go: "assistant", pre: () => { R.pendingQ = "各家美元利變商品的宣告利率水準如何？"; } },
    { t: "6. 一鍵產出週報（中英版）", d: "可匯出 PPT、Excel、Markdown，並定時寄給團隊與總部。", go: "reports", pre: () => { R.repTab = "weekly"; R.repLang = "en"; } },
  ];
  R.tour = (i = 0) => {
    let box = document.querySelector(".tour"); if (!box) { box = document.createElement("div"); box.className = "tour"; box.setAttribute("role", "dialog"); box.setAttribute("aria-label", "Demo 導覽"); document.body.appendChild(box); }
    const s = STEPS[i]; R.closeLayer();
    if (s.pre) s.pre();
    R.go(typeof s.go === "function" ? s.go() : s.go);
    setTimeout(() => { R.$$(".hl").forEach((e) => e.classList.remove("hl")); if (s.hl) { const e = R.$(s.hl); if (e) { e.classList.add("hl"); e.scrollIntoView({ block: "center", behavior: "smooth" }); } } if (s.run) s.run(); }, 80);
    box.innerHTML = `<div class="steps">${STEPS.map((_, k) => `<i class="${k <= i ? "on" : ""}"></i>`).join("")}</div><b>${esc(T(s.t))}</b><p class="small ink2">${esc(T(s.d))}</p><div class="row between"><button class="btn sm ghost" id="tX">${T("結束導覽")}</button><div class="row">${i ? `<button class="btn sm" id="tP">${T("上一步")}</button>` : ""}${i < STEPS.length - 1 ? `<button class="btn sm primary" id="tN">${T("下一步")}</button>` : `<button class="btn sm primary" id="tX2">${T("完成")}</button>`}</div></div>`;
    box.querySelector("#tX").onclick = () => { box.remove(); R.$$(".hl").forEach((e) => e.classList.remove("hl")); };
    const n = box.querySelector("#tN"); if (n) n.onclick = () => R.tour(i + 1);
    const p = box.querySelector("#tP"); if (p) p.onclick = () => R.tour(i - 1);
    const x2 = box.querySelector("#tX2"); if (x2) x2.onclick = () => { box.remove(); R.repLang = "zh"; };
  };
})();
