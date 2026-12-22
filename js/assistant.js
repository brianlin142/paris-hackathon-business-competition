/* js/assistant.js — 小助手（F66、F173）：任何一頁按 ⌘K／Ctrl+K 叫出右下角的小對話框，打字或用講的問問題。
 *   只回答問題（2026-12-20 使用者要求：操作網站的部分全部拿掉，F173）：每一句都交給 agent（skill operate，api/agent.js）回答，不開比較表、不匯出、不換頁、不改畫面。
 *   ask(q)：送 { request, skill:"operate", page, history } → final.result.reply 顯示在對話框；final.marks 畫底線（markHTML，點了開原文螢光筆，F165）；
 *           底線配不到時用 final.sources 的第一個出處畫結論句（不再列「原文」按鈕，2026-12-21）；程式查證有數字找不到時明講。
 *   pageNow()：使用者眼前的畫面（比較表上的商品、表格最下面「條款未載明（n）」收起來的欄位 none、商品開發草稿的起點與修改 patch（F132）、表上的草案欄 drafts（F127）），
 *             讓「這張表」「這幾張」問得到；history：前面最多 3 輪問答（「那它的解約費用呢」接得上）。
 *   瀏覽器：靠 window.R、window.API、R.compareCtl（只讀畫面狀態）。 */
(function (root) {
  "use strict";
  const R = root.R, doc = root.document;
  if (!R || !doc) return;

  // ================= 對話框 =================
  const t = (s, p) => (root.I18N ? root.I18N.t(s, p) : s);
  const esc = (s) => R.esc(String(s == null ? "" : s));
  const EXAMPLES = ["簡介一下價值大師外幣變額萬能壽險", "iFund 的保單借款最多可以借幾成？", "保富人生第 3 年解約要扣多少？", "最近金管會有什麼新規定？"];
  const ICON = {
    spark: `<svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true"><path d="M11 2.5l1.9 5.1 5.1 1.9-5.1 1.9L11 16.5l-1.9-5.1L4 9.5l5.1-1.9z" fill="currentColor"/><path d="M17.5 14.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" fill="currentColor" opacity=".7"/></svg>`,
    mic: `<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><rect x="6.5" y="2" width="5" height="9" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M4 8.5a5 5 0 0 0 10 0M9 13.5V16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>`,
    send: `<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M3 9h11M10 4.5 14.5 9 10 13.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    big: `<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M9.5 2.5h4v4M13.5 2.5 9 7M6.5 13.5h-4v-4M2.5 13.5 7 9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    small: `<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M13.5 6.5h-4v-4M9.5 6.5 14 2M2.5 9.5h4v4M6.5 9.5 2 14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    x: `<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M3.5 3.5l7 7M10.5 3.5l-7 7" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>`,
  };
  const log = [];   // [{ who: "me"|"bot", text, kind?: "none"|"err", src?, marks? }]
  let box = null, busy = null;
  // 視窗大小（F122）：小＝右下角的小對話框，大＝佔滿右半邊、高度貼齊畫面；記在瀏覽器（radar-asst-size-v1）
  const SIZE_KEY = "radar-asst-size-v1";
  let big = false;
  try { big = localStorage.getItem(SIZE_KEY) === "big"; } catch (e) { /* 無痕模式等情況 */ }
  function setSize(on) {
    big = !!on;
    try { localStorage.setItem(SIZE_KEY, big ? "big" : "small"); } catch (e) { /* 忽略 */ }
    if (!box) return;
    box.classList.toggle("big", big);
    const b = doc.getElementById("asstSz"), label = t(big ? "縮小視窗" : "放大視窗");
    b.innerHTML = big ? ICON.small : ICON.big; b.setAttribute("aria-label", label); b.title = label; b.setAttribute("aria-pressed", String(big));
  }
  const Speech = root.SpeechRecognition || root.webkitSpeechRecognition;

  function mount() {
    if (doc.getElementById("asstFab")) return;
    (doc.getElementById("app") || doc.body).insertAdjacentHTML("beforeend", `<button type="button" class="asst-fab" id="asstFab" aria-label="${t("小助手")}（⌘K）" title="${t("小助手")}（⌘K）">${ICON.spark}</button>
      <section class="asst" id="asst" role="dialog" aria-label="${t("小助手")}" hidden>
        <header class="asst-h"><span class="asst-ic">${ICON.spark}</span><b>${t("小助手")}</b><button type="button" class="asst-x" id="asstSz"></button><button type="button" class="asst-x" id="asstX" aria-label="${t("關閉")}">${ICON.x}</button></header>
        <div class="asst-log" id="asstLog" aria-live="polite"></div>
        <form class="asst-f" id="asstF" autocomplete="off">
          <input id="asstIn" type="text" placeholder="${t("AI 可能會出錯，請查核重要資訊。")}" aria-label="${t("問題")}">
          ${Speech ? `<button type="button" class="asst-mic" id="asstMic" aria-label="${t("用講的")}" aria-pressed="false">${ICON.mic}</button>` : ""}
          <button type="submit" class="asst-go" aria-label="${t("送出")}">${ICON.send}</button>
        </form>
      </section>`);
    box = doc.getElementById("asst");
    doc.getElementById("asstFab").onclick = () => open();
    doc.getElementById("asstX").onclick = () => close();
    doc.getElementById("asstSz").onclick = () => setSize(!big);
    setSize(big);
    doc.getElementById("asstF").onsubmit = (e) => { e.preventDefault(); stopRec(); const i = doc.getElementById("asstIn"); const q = i.value.trim(); if (q) { i.value = ""; ask(q); } };
    doc.getElementById("asstIn").oninput = stopRec;   // 邊講邊改字：停止錄音，免得打的字被蓋掉
    const mic = doc.getElementById("asstMic"); if (mic) mic.onclick = () => listen(mic);
    box.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); close(); } });
    draw();
  }
  // 切換中英文：對話框是登入後一直留著的（不在 #view 裡，頁面重畫不會重畫它），所以自己把標題、提示字、按鈕名稱、範例換成新的語言
  function relabel() {
    if (!box) return;
    const name = t("小助手"), fab = doc.getElementById("asstFab");
    fab.setAttribute("aria-label", name + "（⌘K）"); fab.title = name + "（⌘K）";
    box.setAttribute("aria-label", name); box.querySelector(".asst-h b").textContent = name;
    doc.getElementById("asstX").setAttribute("aria-label", t("關閉"));
    const inp = doc.getElementById("asstIn"); inp.placeholder = t("AI 可能會出錯，請查核重要資訊。"); inp.setAttribute("aria-label", t("問題"));
    const mic = doc.getElementById("asstMic"); if (mic) mic.setAttribute("aria-label", t("用講的"));
    box.querySelector(".asst-go").setAttribute("aria-label", t("送出"));
    setSize(big);
    draw();
  }
  root.addEventListener("langchange", relabel);

  function draw() {
    const el = doc.getElementById("asstLog"); if (!el) return;
    el.innerHTML = log.length ? log.map((m, mi) => m.who === "me"
      ? `<div class="asst-m me">${esc(m.text)}</div>`
      : `<div class="asst-m bot ${m.kind || ""}" data-say-host><span data-say-text>${m.marks && m.marks.length ? markHTML(m.text, m.marks, mi) : esc(noCode(R.refText(refOnce(m.text))))}</span>${m.kind === "err" || !R.sayBtn ? "" : R.sayBtn("asst-say")}</div>`).join("")
      + (busy ? `<div class="asst-m bot wait"><i></i><i></i><i></i></div>` : "")
      : chipsHTML(EXAMPLES);
    el.querySelectorAll("[data-ex]").forEach((b) => (b.onclick = () => ask(b.dataset.ex)));
    el.querySelectorAll("[data-cite]").forEach((b) => (b.onclick = (e) => { e.preventDefault(); const [i, k] = b.dataset.cite.split("|"), m = log[+i]; if (m && m.marks) openCite(m.marks[+k]); }));
    el.scrollTop = el.scrollHeight;
  }
  const DOC_NAME = { clause: "條款", prospectus: "說明書" };
  // 回答裡的結論句與引用的數字畫底線（2026-12-19）：點了在網站的 PDF 檢視器開到原文那一句，螢光筆畫出來（同比較表的條款原文，F80／F123）
  // marks 照回答的順序：每一段在剩下的字裡找，找不到就不畫（不讓底線落在不對的地方）
  // 同一則回答裡同一個出處只在第一次出現時標（不然每句後面都掛同一張商品名）
  const refOnce = (text) => { const seen = new Set(); return String(text || "").replace(/\s*\[([A-Z]+[A-Za-z0-9_-]*)\]/g, (m, id) => (seen.has(id) ? "" : (seen.add(id), m))); };
  // 模型有時把商品編號寫在括號裡（「真鑫富外幣壽險（P785）」）：使用者看不懂，顯示時拿掉（2026-12-21）
  const noCode = (x) => String(x).replace(/\s*[（(]P\d+(?:[、,，]\s*P\d+)*[)）]/g, "");
  // 有底線的回答：出處由底線帶（點了開原文），句尾的 [P…] 不再換成「（商品全名）」（2026-12-21）
  function markHTML(text, marks, mi) {
    // 用 <a>（不用 <button>：按鈕一律當 inline-block，後面的「。」「，」會掉到下一行開頭）
    const s = noCode(String(text || "").replace(REFS, "")); let at = 0, out = "";
    marks.forEach((x, k) => { const w = noCode(R.refText(String((x && x.text) || ""))).trim(), i = w ? s.indexOf(w, at) : -1; if (i < 0) return; out += `${esc(s.slice(at, i))}<a href="#" class="asst-cite" data-cite="${mi}|${k}">${esc(w)}</a>`; at = i + w.length; });
    return out + esc(s.slice(at));
  }
  // 比較表那一格的原文（hl：比較表事先算好的螢光筆位置，畫整句）；其他條款段落：在那一頁找原文那一句（quote），螢光筆只畫 want（回答引用的數字或結論那一句）
  function openCite(x) {
    const p = x && R.prod ? R.prod(x.id) : null; if (!p || !R.openClausePdf) return;
    const doc = x.doc || "clause", hl = Array.isArray(x.hl) && x.hl.length ? x.hl : null;
    R.openClausePdf({ pid: x.id, doc, page: +x.page || 1, url: doc === "clause" ? p.src : null, name: `${t(DOC_NAME[doc] || "條款")}｜${p.name}`, hl, find: x.quote || null, want: hl ? null : x.want || null });
  }
  const chipsHTML = (list) => `<div class="asst-ex">${list.map((x) => `<button type="button" data-ex="${esc(x)}">${esc(t(x))}</button>`).join("")}</div>`;

  function open() {
    mount();
    box.hidden = false; doc.getElementById("asstFab").hidden = true;
    doc.documentElement.classList.add("asst-open");
    setTimeout(() => doc.getElementById("asstIn").focus(), 0);
  }
  function close() {
    if (!box) return;
    if (busy) { busy.abort(); busy = null; }
    stopRec();
    if (R.stopSpeak) R.stopSpeak();
    box.hidden = true; doc.getElementById("asstFab").hidden = false;
    doc.documentElement.classList.remove("asst-open");
  }
  const toggle = () => (box && !box.hidden ? close() : open());

  // ⌘K／Ctrl+K：任何一頁都能叫出來（輸入框裡也可以）
  doc.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && (e.key === "k" || e.key === "K")) {
      if (!R.session) return;   // 還沒登入
      e.preventDefault(); toggle();
    }
  });

  // ================= 語音（瀏覽器支援時） =================
  // 講話中間停頓不會送出：字先放在輸入框，按送出、Enter 或再按一次麥克風才送。
  // 瀏覽器自己斷掉時接著聽；QUIET 毫秒都沒聲音才關麥克風，字留在框裡不送。
  const QUIET = 15000;
  let rec = null, quiet = 0;
  const micOff = () => { clearTimeout(quiet); const b = doc.getElementById("asstMic"); if (b) { b.setAttribute("aria-pressed", "false"); b.classList.remove("on"); } };
  // 停止錄音，不送出（關對話框、自己打字、按送出）：拿掉回呼，之後才到的辨識結果不會再改輸入框
  function stopRec() {
    const r = rec; rec = null; micOff();
    if (!r) return;
    r.onresult = r.onend = r.onerror = null;
    try { r.abort(); } catch (e) { /* 已停止 */ }
  }
  function listen(btn) {
    if (rec) { rec.done = true; rec.stop(); return; }   // 再按一次：講完了，等最後幾個字辨識完就送出（onend）
    const en = root.I18N && root.I18N.lang === "en";   // I18N.lang 是屬性（getter）
    let r;
    try {
      r = new Speech();
      r.lang = en ? "en-US" : "zh-TW";
      r.interimResults = true; r.continuous = true;
    } catch (e) { return say(t("這個瀏覽器不能用語音"), "err"); }
    const inp = doc.getElementById("asstIn"), wait = () => { clearTimeout(quiet); quiet = setTimeout(() => { stopRec(); inp.focus(); }, QUIET); };
    let before = inp.value.trim();   // 框裡原本的字，加上前幾段已經講的
    r.onresult = (e) => {
      const said = Array.from(e.results).map((x) => x[0].transcript).join("").trim();
      inp.value = before + (en && before && said ? " " : "") + said; inp.scrollLeft = inp.scrollWidth;
      if (!r.done) wait();
    };
    r.onerror = (e) => {
      if (e.error === "no-speech") return;   // 只是沒聲音，onend 會接著聽
      if (e.error === "not-allowed") say(t("麥克風沒有權限"), "err");
      stopRec();
    };
    r.onend = () => {
      if (rec !== r) return;
      if (!r.done) { before = inp.value.trim(); try { r.start(); } catch (e) { stopRec(); } return; }
      rec = null; micOff();
      const q = inp.value.trim(); if (q) { inp.value = ""; ask(q, true); }
    };
    rec = r; btn.setAttribute("aria-pressed", "true"); btn.classList.add("on"); wait();
    try { r.start(); } catch (e) { stopRec(); }
  }

  // ================= 問 agent（skill operate：只回答） =================
  const say = (text, kind) => { log.push({ who: "bot", text, kind }); draw(); };
  const REFS = /\s*\[(?:P\d+|[A-Z]{1,2}-?[A-Za-z0-9_-]+)\]/g;   // 出處編號 [P485]、[M-rates]：使用者看不懂，拿掉（有底線時由 markHTML 處理）
  const ctl = () => R.compareCtl;
  /** 前面最多 3 輪問答（每段截短），讓追問接得上 */
  function historyNow() {
    const out = [];
    for (let i = log.length - 2; i >= 0 && out.length < 3; i--) {
      const a = log[i + 1], q = log[i];
      if (q.who === "me" && a && a.who === "bot" && !a.kind) { out.unshift({ q: String(q.text).slice(0, 300), a: String(a.text).replace(REFS, "").slice(0, 600) }); i--; }
    }
    return out;
  }

  // byVoice：用講的問（麥克風送出）→ 回答念出來（F181），不方便看螢幕時也能用
  async function ask(q, byVoice) {
    const history = historyNow();
    log.push({ who: "me", text: q });
    if (busy) busy.abort();   // 上一題還在跑：新的一題取代它
    const ac = (busy = new AbortController()); draw();
    let fin = null, vf = null, err = null;
    try {
      const page = pageNow(), where = R.current() + (R.current() === "compare" && ctl() && ctl().state().tab === "dev" ? ":dev" : "");   // where：使用者在哪一頁，問「這頁怎麼用」用（F182）
      await root.API.agent(Object.assign({ request: q, skill: "operate", where, model: R.AI && R.AI.model ? R.AI.model() : undefined }, page ? { page } : {}, history.length ? { history } : {}), {
        accessCode: R.AI && R.AI.code ? R.AI.code() : "", signal: ac.signal,
        onEvent: (ev) => { if (ev.type === "final") fin = ev; else if (ev.type === "verify") vf = ev; else if (ev.type === "error") err = ev; } });
    } catch (e) { err = e; }
    if (busy === ac) busy = null;
    if (ac.signal.aborted) { draw(); return; }   // 關掉對話框或換了一題
    if (!fin) return say(t("AI 沒有回應，請再問一次"), "err");
    const res = fin.result || {};
    if (res.not_found) { say(String(res.reply || "").replace(REFS, "").trim() || t("資料庫沒有這項資料"), "none"); return readOut(byVoice && log.length - 1); }
    say(String(res.reply || "").trim() || t("AI 沒有回應，請再問一次"), res.reply ? "" : "err");
    const at = log.length - 1;
    cite(fin, vf);
    readOut(byVoice && res.reply ? at : false);
  }
  /** 念出第 at 則（回答本身，不是後面補的提醒）；念畫面上看到的字：出處編號、商品代碼已經拿掉 */
  function readOut(at) {
    if (at === false || at == null || !R.speak) return;
    const m = (doc.getElementById("asstLog") || { children: [] }).children[at], txt = m && m.querySelector("[data-say-text]");
    if (txt) R.speak(txt.innerText, m.querySelector("[data-say]"));
  }
  /** 回答的底線（結論句與數字，點了開原文）；程式查證有數字在查到的資料裡找不到時，明講是哪幾個數字（2026-12-18） */
  function cite(fin, vf) {
    const src = (fin.sources || []).filter((x) => x && /^P\d+$/.test(x.id) && DOC_NAME[x.doc] && x.page > 0), last = [...log].reverse().find((m) => m.who === "bot");
    const marks = (fin.marks || []).filter((x) => x && /^P\d+$/.test(x.id) && x.text);   // 結論句與數字的底線（markHTML）
    // 程式配不到原文那一句（例如只查到說明書的段落）：結論句照樣畫底線，點了開第一個出處那一頁（2026-12-21 使用者不要下面一排「原文」按鈕）
    const head = last ? String(last.text).split(/[。！？\n]/)[0].split(/\s*\[/)[0].split(/[：:]/)[0].trim() : "";
    if (!marks.length && src.length && head.length >= 4) marks.push({ text: head, id: src[0].id, doc: src[0].doc, page: src[0].page });
    if (marks.length && last) last.marks = marks;
    const nums = [...new Set(((vf && vf.flagged) || []).flatMap((f) => (f.problems || []).map((x) => (String(x).match(/^數字 (\S+) 在這次的工具結果裡找不到/) || [])[1]).filter(Boolean)))];
    if (nums.length) say(t("這幾個數字在查到的資料裡找不到，請核對：{list}", { list: nums.slice(0, 6).join("、") }), "none");
    else draw();
  }

  /** 使用者眼前的畫面，跟問題一起送給 agent（「這張表」指哪幾張）；伺服器先把這張表算好給模型。只讀，不改畫面 */
  function pageNow() {
    if (R.current() !== "compare" || !ctl()) return null;
    const st = ctl().state();
    // 商品開發分頁：起點、險種、試算條件、草稿的修改（F132）。修改只有白名單供應商看得到（R24，伺服器 api/_agent/operate.js 決定）
    if (st.tab === "dev") { const d = R.positionState ? R.positionState() || {} : {}, sc = d.scenario || {}, edited = Object.keys(d.patch || {}).length > 0; return { tab: "dev", ids: [], base: d.base_id || undefined, type: d.type || undefined, premium: sc.premium || undefined, currency: sc.currency || undefined, r: sc.r ?? undefined, hold: sc.hold ?? undefined, edited, ...(edited ? { patch: d.patch } : {}), ask: true }; }
    if (st.blank || !(st.ids || []).length) return null;
    // 表格最下面收起來的「條款未載明（n）」是哪幾個欄位（跟 js/compare.js 的 noValue 同一個判斷）：使用者會問「那是什麼意思」
    const T = ctl().table && ctl().table(), none = T ? T.groups.flatMap((g) => g.rows.filter((r) => Object.values(r.cells || {}).every((c) => c.missing || c.na))).map((r) => String(r.label)) : [];
    // 表上的草案欄（F127）：名稱、原版、改了哪幾格（原版 → 草案）。伺服器送模型前去識別化、只走白名單供應商（R24），而且告訴模型草案不是市場商品
    const rows = T ? T.groups.flatMap((g) => g.rows) : [], drafts = T && T.drafts ? T.products.filter((p) => p.is_draft && !p.lost).slice(0, 9).map((p) => ({ name: String(p.name).slice(0, 40), base: T.drafts.base_id,
      changes: rows.filter((r) => ["changed", "blank"].includes((r.cells[p.id] || {}).draft)).slice(0, 30).map((r) => ({ field: String(r.label).slice(0, 40), from: String(r.cells[p.id].from ?? "").slice(0, 80), to: String(r.cells[p.id].display).slice(0, 80) })) })) : [];
    return Object.assign({ tab: st.tab, ids: st.ids.filter((x) => !/^draft:/.test(x)).slice(0, 10), ask: true }, none.length ? { none: none.slice(0, 40) } : {}, drafts.length ? { drafts } : {});
  }

  R.assistant = { open, close, toggle, ask, setSize };
  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", mount); else mount();
})(typeof window !== "undefined" ? window : globalThis);
