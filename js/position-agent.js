/* js/position-agent.js — 商品開發分頁的 AI 助手側欄（F95–F107）。載入順序在 js/position.js 之後；掛 R.positionAgent。
 *   wrap(容器)：伺服器說可以用（GET /api/agent 的 dev_agent）才把分頁切成「表格＋側欄」，回傳畫表格的元素；不能用就原樣回傳，頁面照常。
 *   送出：API.agent({ request, skill:"product_dev", draft:{ ...R.positionState(), terms } })；草稿每次整份送，伺服器不存。
 *   版本表與提議卡只用 final.versions、final.proposals（程式算的數字），不用模型寫的數字。
 *   accept() 是唯一寫入草稿的地方（R.positionEdit(…, { by:"ai" })）：使用者逐項勾選、按確認才改（R23；使用者 2026-12-15 決定，沒有「直接改」）。
 *     提議的草稿指紋跟目前的不一樣（草稿在提議之後改過）→ 卡片變灰，不能確認。
 *   代號表（要遮的詞）只在記憶體；「下載紀錄」把對話與使用者的決定（接受、放棄、上一步、版本）存成 JSON。 */
(function () {
  const R = window.R, API = window.API, esc = R.esc;
  const t = (s, v) => window.I18N.t(s, v), info = (...l) => { const x = l.flat().filter(Boolean); return x.length ? window.UI.info(x.join("\n")) : ""; };
  const STEP = { dev_draft_state: "讀草稿", dev_try_versions: "試算版本", dev_propose_patch: "準備修改", dev_explain: "整理說明", dev_enumerate: "列舉組合", dev_review: "整理提問", search_docs: "查條款", read_doc: "讀條款", search_clauses: "查條款", read_clause: "讀條款", find_products: "找商品" };
  const ERR = { dev_agent_off: "AI 助手沒有開啟", no_allowed_provider: "AI 助手未設定可用的模型", pii: "請拿掉身分證字號、手機號碼或 Email 再送出", bad_draft: "草稿算不出來，請先檢查草稿", unauthorized: "請先在 AI 設定輸入團隊密碼", cancelled: "已取消" };
  const A = { ready: null, on: true, msgs: [], terms: [], busy: null, side: null, seq: 0 };
  const HOLD = () => ((((R.positionState && R.positionState()) || {}).scenario || {}).hold) || 10;   // 試算條件的持有年數（F124）
  const code = () => (R.AI && R.AI.code ? R.AI.code() : "");
  const pctTxt = (x) => (x == null ? "—" : `${x}%`);

  // ---------- 提議卡 ----------
  /** 把版本表的一個版本變成提議卡（逐項勾選，跟模型提的一樣） */
  function fromVersion(v, hash) {
    const flat = [];
    for (const [k, val] of Object.entries(v.patch || {})) if (k === "rules") for (const [rk, rv] of Object.entries(val || {})) flat.push(["rules." + rk, rv, { rules: { [rk]: rv } }]); else flat.push([k, val, { [k]: val }]);
    const fmt = (x) => (x == null ? t("空白") : x === true ? t("有") : x === false ? t("無") : Array.isArray(x) ? x.join("、") : typeof x === "object" ? JSON.stringify(x) : String(x));
    return { id: v.id, draft_hash: hash, from_version: true, links: v.links || [], warnings: v.warnings || [],
      items: flat.map(([key, value, patch]) => { const row = key.startsWith("rules.") ? null : window.PositionCore.PATCH_ROW[key] || key, ch = (v.changed || []).find((c) => c.key === row), sh = (v.shown || {})[key];   // shown：整段前後文字（逐年費率整串，F179）；舊版本沒有才用比較表那一格
        return { key, row, label: sh ? sh.label : ch ? ch.label : key, from_display: sh ? sh.from : ch ? fmt(ch.from) : "", to_display: sh ? sh.to : ch ? fmt(ch.to) : fmt(value), value, patch, reason: v.label, source: v.id }; }) };
  }
  const stale = (p) => !p || p.draft_hash !== R.positionHash();
  /** 唯一寫入草稿的地方：只送勾選的項目，數字由畫面重算 */
  function accept(card, keys) {
    const p = card.proposal; if (stale(p)) { card.stale = true; return false; }
    const pick = p.items.filter((x) => keys.includes(x.key)); if (!pick.length) return false;
    const patch = {}, reasons = {};
    for (const x of pick) { if (x.patch.rules) patch.rules = Object.assign({}, patch.rules, x.patch.rules); else Object.assign(patch, x.patch); reasons[x.key] = x.reason; }
    R.positionEdit(patch, { by: "ai", proposal: p.id, reasons });
    card.done = "accepted"; R.positionAI().log.push({ at: Date.now(), type: "accept", proposal: p.id, keys: pick.map((x) => x.key), rejected: p.items.filter((x) => !keys.includes(x.key)).map((x) => x.key) });
    return true;
  }
  function reject(card) { card.done = "rejected"; R.positionAI().log.push({ at: Date.now(), type: "reject", proposal: card.proposal.id, keys: card.proposal.items.map((x) => x.key) }); }

  // ---------- 規則清單（G-lite，F101）：觸發與缺資料各一組；條文還沒核對的在圓框 i 註明 ----------
  function rulesHTML(rs) {
    if (!rs) return ""; const grp = [["triggered", "觸發"], ["no_data", "缺資料"]].map(([k, l]) => [l, rs.results.filter((x) => x.result === k)]).filter(([, l]) => l.length);
    return grp.length ? `<div class="pa-rules">${grp.map(([l, list]) => `<div class="pa-rg"><b>${t(l)}（${list.length}）</b>${list.map((x) => `<div class="pa-rule"><span class="pa-ref">${esc(x.id)}</span><span>${esc(t(x.message))}${info(x.article, x.verified === false && t("條文還沒跟原文核對，先當提醒"), (x.need || []).length && t("缺：{x}", { x: x.need.map((q) => t(q)).join("、") }))}${x.url ? ` <a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${t("條文")}</a>` : ""}</span></div>`).join("")}</div>`).join("")}</div>` : "";
  }
  // ---------- 畫面 ----------
  // 商品編號 P### 換成商品名稱（R.refText）；其他出處（D0、V1、R26）照舊標出來
  const refs = (s) => esc(R.refText(s)).replace(/\[([A-Z]{1,2}-?[A-Za-z0-9_]+)\]/g, '<span class="pa-ref">$1</span>');
  function cardHTML(m, i) {
    const c = m.card, p = c.proposal, old = c.done || c.stale || stale(p), sel = c.sel || (c.sel = new Set(p.items.map((x) => x.key)));
    const rows = p.items.map((x) => { const a = x.alone || {}, r10 = a.riy10_pct, news = (a.rules_new || []).map((r) => r.id);
      return `<label class="pa-it"><input type="checkbox" data-pick="${i}|${esc(x.key)}" ${sel.has(x.key) ? "checked" : ""} ${old ? "disabled" : ""}><span class="pa-it-b"><b>${esc(t(x.label))}</b><span class="pa-chg"><s data-i18n-skip>${esc(x.from_display || t("空白"))}</s>→<em data-i18n-skip>${esc(x.to_display)}</em>${info(R.refText(x.reason), x.source && x.source !== "user" ? t("出處：{x}", { x: R.refName(x.source) || x.source }) : "", r10 ? t("只改這一項：每年持有成本 {a} → {b}", { a: pctTxt(r10.from), b: pctTxt(r10.to) }) : "", news.length ? t("新觸發的規則：{x}", { x: news.join("、") }) : "", x.high_cost ? t("後期改動成本高") : "")}</span></span></label>`; }).join("");
    const all = p.combined && p.combined.riy_pct && p.combined.riy_pct[HOLD()], look = (p.links || []).map((l) => l.look.join("、")).filter(Boolean);
    const foot = c.done === "accepted" ? `<div class="pa-done">${t("已套用（{n}）", { n: sel.size })}</div>` : c.done === "rejected" ? `<div class="pa-done">${t("已放棄")}</div>` : old ? `<div class="pa-done">${t("草稿已變更，請重算")}</div>`
      : `<div class="pa-act"><button class="btn primary" type="button" data-ok="${i}" ${sel.size ? "" : "disabled"}>${t("確認修改（{n}）", { n: sel.size })}</button><button class="btn" type="button" data-no="${i}">${t("全部放棄")}</button></div>`;
    return `<div class="pa-card ${old ? "old" : ""}"><div class="pa-card-h"><b>${p.from_version ? t("套用版本 {id}", { id: p.id }) : t("修改提議")}</b>${all ? `<span class="pa-riy">${t("每年持有成本 {a} → {b}", { a: pctTxt(all.from), b: pctTxt(all.to) })}</span>` : ""}${info((p.warnings || []).map(R.refText).concat(look.length ? [t("要一起看：{x}", { x: look.join("；") })] : []))}</div>${rows}${foot}</div>`;
  }
  function versionsHTML(m, i) {
    const b = m.final.versions_base || {}, h = (b.scenario && b.scenario.hold) || 10, base10 = b.riy_pct && b.riy_pct[h];
    const rows = m.final.versions.map((v, j) => { const r = v.riy_pct && v.riy_pct[h], n = v.rules ? v.rules.new.map((x) => x.id) : [];
      return `<tr><th scope="row"><b>${esc(v.id)}</b> <span data-i18n-skip>${esc(v.label)}</span></th><td>${v.error ? `<span class="pa-err">${esc(v.error)}</span>` : r ? pctTxt(r.to) : `<span class="cx-miss">${t("無法試算")}</span>`}</td><td>${n.length ? `<span class="pt-hit">${esc(n.join("、"))}</span>` : "—"}</td><td>${v.error ? "" : `<button class="btn" type="button" data-use="${i}|${j}">${t("套用")}</button>`}</td></tr>`; }).join("");
    return `<table class="pa-vt"><thead><tr><th scope="col">${t("版本")}</th><th scope="col">${t("每年持有成本（持有 {n} 年後解約）", { n: h })}</th><th scope="col">${t("新觸發的規則")}</th><th scope="col"></th></tr></thead><tbody><tr class="pa-now"><th scope="row">${t("目前的草稿")}</th><td>${pctTxt(base10)}</td><td>—</td><td></td></tr>${rows}</tbody></table>`;
  }
  function msgHTML(m, i) {
    if (m.who === "me") return `<div class="pa-me" data-i18n-skip>${esc(m.text)}</div>`;
    if (m.card) return cardHTML(m, i);
    if (!m.final) return `<div class="pa-ai pa-wait">${m.error ? `<span class="pa-err">${esc(t(ERR[m.error] || "AI 助手暫時無法回應"))}</span>` : `<span class="pa-dots" aria-hidden="true"></span>${esc(t(m.steps.length ? STEP[m.steps[m.steps.length - 1]] || "整理說明" : "已收到"))}<button class="btn pa-stop" type="button" data-stop>${t("取消")}</button>`}</div>`;
    const r = m.final.result || {}, flagged = (m.verify && m.verify.flagged) || [];
    const ask = r.mode === "ask" && r.ask ? `<div class="pa-ask"><p data-i18n-skip>${esc(R.refText(r.ask.question))}</p>${(r.ask.options || []).map((o, j) => `<button class="btn" type="button" data-opt="${i}|${j}" data-i18n-skip>${esc(R.refText(o))}</button>`).join("")}</div>` : "";
    const quotes = (r.quotes || []).map((q) => `<blockquote class="pa-q"><span class="pa-ref">${esc(R.refName(q.ref) || q.ref)}${q.page ? " p." + q.page : ""}</span><span data-i18n-skip>${esc(q.text)}</span></blockquote>`).join("");
    const qs = (r.questions || []).length ? `<ol class="pa-qs" data-i18n-skip>${r.questions.map((q) => `<li>${refs(String(q.text).replace(/\s*\[Q\d+\]/g, ""))}</li>`).join("")}</ol>` : "";
    return `<div class="pa-ai"><p data-i18n-skip>${refs(r.reply || "")}${info(m.scope, flagged.length ? [t("程式查證有疑問：")].concat(flagged.map((f) => R.refText(f.problem))) : [])}</p>${ask}${qs}${quotes}${(m.final.versions || []).length ? versionsHTML(m, i) : ""}${r.mode === "refuse" || /\[R\d+\]/.test(r.reply || "") ? rulesHTML(m.rules) : ""}</div>`;
  }
  function draw() {
    const s = A.side; if (!s || !s.isConnected) return;
    const lay = s.parentElement; lay.classList.toggle("off", !A.on);
    if (!A.on) { s.innerHTML = `<button class="btn pa-open" type="button" data-on>${t("AI 助手")}</button>`; bind(); return; }
    const keepText = s.querySelector("textarea") ? s.querySelector("textarea").value : "", list = s.querySelector(".pa-msgs"), atEnd = !list || list.scrollHeight - list.scrollTop - list.clientHeight < 40;
    s.innerHTML = `<div class="pa-h"><b>${t("AI 助手")}</b><span class="pt-pop"><button class="btn pa-more" type="button" data-pop="pa" aria-expanded="false" aria-label="${t("更多")}">⋯</button><div class="pt-menu pa-menu" hidden><label class="pa-terms"><span>${t("代號表")}${info(t("一行一個詞。送出前換成「專案代號A」這類代號，只存在這個分頁。"))}</span><textarea data-terms rows="4">${esc(A.terms.join("\n"))}</textarea></label><button type="button" data-log>${t("下載紀錄")}</button></div></span><label class="switch cx-sw"><input type="checkbox" data-off checked><span class="switch-ui"></span></label></div>
      <div class="pa-msgs">${A.msgs.length ? A.msgs.map(msgHTML).join("") : `<div class="pa-hello">${t("要試幾個版本、改哪一格，或問為什麼，直接說。修改都會先列出來，勾選確認才會改。")}</div>`}</div>
      <form class="pa-in"><textarea rows="2" placeholder="${t("例如：前收試 0%、1%、2%")}" aria-label="${t("問 AI 助手")}">${esc(keepText)}</textarea><button class="btn primary" type="submit" ${A.busy ? "disabled" : ""}>${t("送出")}</button></form>`;
    const l2 = s.querySelector(".pa-msgs"); if (atEnd) l2.scrollTop = l2.scrollHeight; else if (list) l2.scrollTop = list.scrollTop;
    bind();
  }
  function bind() {
    const s = A.side, q = (sel, f) => s.querySelectorAll(sel).forEach(f);
    q("[data-on]", (b) => (b.onclick = () => { A.on = true; draw(); })); q("[data-off]", (c) => (c.onchange = () => { A.on = c.checked; draw(); }));
    q("[data-pop]", (b) => (b.onclick = () => { const m = b.nextElementSibling; m.hidden = !m.hidden; b.setAttribute("aria-expanded", String(!m.hidden)); }));
    q("[data-terms]", (x) => (x.onchange = () => { A.terms = x.value.split("\n").map((w) => w.trim()).filter((w) => w.length >= 2).slice(0, 50); }));
    q("[data-log]", (b) => (b.onclick = download)); q("[data-stop]", (b) => (b.onclick = () => A.busy && A.busy.abort()));
    q("[data-pick]", (c) => (c.onchange = () => { const [i, k] = c.dataset.pick.split("|"), m = A.msgs[+i]; if (c.checked) m.card.sel.add(k); else m.card.sel.delete(k); draw(); }));
    q("[data-ok]", (b) => (b.onclick = () => { const m = A.msgs[+b.dataset.ok]; accept(m.card, [...m.card.sel]); draw(); }));
    q("[data-no]", (b) => (b.onclick = () => { reject(A.msgs[+b.dataset.no].card); draw(); }));
    q("[data-use]", (b) => (b.onclick = () => { const [i, j] = b.dataset.use.split("|").map(Number), m = A.msgs[i], v = m.final.versions[j]; A.msgs.push({ who: "ai", card: { proposal: fromVersion(v, (m.final.versions_base || {}).draft_hash) } }); draw(); }));
    q("[data-opt]", (b) => (b.onclick = () => { const [i, j] = b.dataset.opt.split("|").map(Number), m = A.msgs[i], r = m.final.result; send(`${m.request}（${r.ask.question} ${r.ask.options[j]}）`, R.refText(r.ask.options[j])); }));
    const f = s.querySelector(".pa-in"); if (f) { const ta = f.querySelector("textarea"); f.onsubmit = (e) => { e.preventDefault(); const x = ta.value.trim(); if (x && !A.busy) { ta.value = ""; send(x); } }; ta.onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); f.requestSubmit(); } }; }
  }
  /** 送一句話給 agent；shown 是畫面上顯示的（追問選項只顯示選的那一個） */
  async function send(request, shown) {
    if (A.busy) return; const ac = new AbortController(), m = { who: "ai", steps: [], request, final: null, verify: null, scope: "", error: null };
    A.busy = ac; A.msgs.push({ who: "me", text: shown || request }, m); draw();
    try {
      await API.agent({ request, skill: "product_dev", draft: Object.assign(R.positionState(), { terms: A.terms }) }, { accessCode: code(), signal: ac.signal, onEvent: (ev) => {
        if (ev.type === "step") m.steps.push(ev.tool); else if (ev.type === "scope") m.scope = ev.note; else if (ev.type === "final") { m.final = ev; m.rules = R.positionRules ? R.positionRules() : null; } else if (ev.type === "verify") m.verify = ev; else if (ev.type === "error") m.error = ev.error;
        draw(); } });
      if (!m.final && !m.error) m.error = "upstream_error";
      for (const p of (m.final && m.final.proposals) || []) A.msgs.push({ who: "ai", card: { proposal: p } });   // 提議卡接在回話後面
    } catch (e) { m.error = e.code || "upstream_error"; }
    A.busy = null; draw();
  }
  function download() {
    const body = JSON.stringify({ at: new Date().toISOString(), draft: R.positionState(), decisions: R.positionAI().log, messages: A.msgs.map((m) => (m.who === "me" ? { who: "me", text: m.text } : m.card ? { who: "card", proposal: m.card.proposal.id, done: m.card.done || null } : { who: "ai", request: m.request, result: m.final && m.final.result, steps: m.steps, error: m.error })) }, null, 2);
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([body], { type: "application/json" })); a.download = `ai-log-${Date.now()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  async function wrap(el) {
    if (A.ready === null) { const i = await API.agentInfo({ accessCode: code() }); A.ready = !!(i && i.dev_agent); }
    if (!A.ready) { A.side = null; return el; }
    el.innerHTML = `<div class="pa-lay"><div class="pa-main"></div><aside class="pa-side" aria-label="${t("AI 助手")}"></aside></div>`;
    A.side = el.querySelector(".pa-side"); draw(); return el.querySelector(".pa-main");
  }
  /** 小助手（⌘K）在商品開發分頁收到改規格的話，轉給側欄 */
  const words = () => window.PositionCore.CONFIG.dev.words.flatMap(([w]) => w);
  /** 表格重畫後呼叫：草稿在提議之後改過，還沒處理的卡片變灰 */
  function refresh() { let ch = false; for (const m of A.msgs) if (m.card && !m.card.done && !m.card.stale && stale(m.card.proposal)) { m.card.stale = true; ch = true; } if (ch) draw(); }
  R.positionAgent = { wrap, send, accept, reject, fromVersion, stale, refresh, active: () => !!(A.side && A.side.isConnected && A.ready),
    wants: (q) => /版本|試算|試試|改成|調成|為什麼|規則|提議/.test(q) || words().some((w) => q.includes(w)),
    ask: (q) => { A.on = true; send(q); }, _state: A };
})();
