/* js/fancy-select.js — 全站的下拉選單（F175 商品資料庫先做，F176 2026-12-20 全站換掉）
 *
 * 為什麼：macOS 原生 <select> 會把「目前選的那一項」對齊到框上，選了後面的項目清單就往上跑（使用者回報）。
 * 做法：頁面上每一個 <select>（multiple、size > 1、data-native 的除外）自動包一層 .fsel，上面蓋一顆按鈕 .fsel-b，
 *   點了在框的正下方展開自己畫的清單 .fsel-l（放在 body 下、position: fixed，不會被表格、視窗的 overflow 切掉）。
 *   原本的 <select> 留在原位當資料來源也撐住版面（透明、不能點）：選項、selected、value、onchange／oninput 都照舊，
 *   選了就設 select 的值並發 input、change；程式改 value／selectedIndex、換選項、hidden、disabled 都會跟著更新按鈕。
 *   按鈕的字級、內距、圓角照原本 select 算好的樣式，所以每一頁的大小都不變；沒有框線、透明底的（例如商品開發的保費欄）也照樣。
 * 鍵盤：↑↓ 移動、Enter／空白選、Esc 關、Home／End、Tab 關、打字跳到開頭相同的項目；點外面、捲動頁面、改視窗大小都會關。
 * 對外：window.FancySelect.enhance(select)（自動做，通常不用叫）、FancySelect.closeAll()。
 */
(function () {
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const CHEV = `<svg class="fsel-i" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const CK = `<svg class="fsel-ck" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const P = HTMLSelectElement.prototype, VALUE = Object.getOwnPropertyDescriptor(P, "value"), INDEX = Object.getOwnPropertyDescriptor(P, "selectedIndex");
  let seq = 0, current = null;   // current：開著的那一個（一次只開一個）

  const skip = (sel) => sel.multiple || sel.size > 1 || sel.hasAttribute("data-native") || sel.closest("[data-native]");

  function enhance(sel) {
    if (!sel || sel.dataset.fancy || skip(sel) || !sel.isConnected) return;
    sel.dataset.fancy = "1";
    const cs = getComputedStyle(sel), parent = sel.parentElement, full = parent && sel.offsetWidth > 0 && sel.offsetWidth >= parent.clientWidth - parseFloat(getComputedStyle(parent).paddingLeft) - parseFloat(getComputedStyle(parent).paddingRight) - 1;
    const id = sel.id || `fsel${++seq}`, bid = `${id}-fb`, lid = `${id}-fl`;
    const wrap = document.createElement("span");
    wrap.className = "fsel" + (full || /^100%$/.test(sel.style.width) ? " fsel-full" : "");
    if (cs.flexGrow !== "0") wrap.style.flex = `${cs.flexGrow} ${cs.flexShrink} ${cs.flexBasis}`;
    sel.parentNode.insertBefore(wrap, sel);
    // 按鈕放在 select 前面：外層 <label> 點了會啟動第一個可標記的元素，也就是按鈕
    wrap.insertAdjacentHTML("afterbegin", `<button type="button" class="fsel-b" id="${bid}" aria-haspopup="listbox" aria-expanded="false" aria-controls="${lid}"></button>`);
    wrap.appendChild(sel);
    const btn = wrap.firstElementChild;
    // 樣式照原本的 select：字級、粗細、內距、圓角；沒有框線、透明底的照樣
    const b = btn.style;
    b.fontSize = cs.fontSize; b.fontWeight = cs.fontWeight; b.borderRadius = cs.borderRadius;
    b.padding = `${cs.paddingTop} ${cs.paddingRight} ${cs.paddingBottom} ${cs.paddingLeft}`;
    if (parseFloat(cs.borderTopWidth) === 0) btn.classList.add("fsel-plain");
    if (/rgba\(0, 0, 0, 0\)|transparent/.test(cs.backgroundColor) && parseFloat(cs.borderTopWidth) === 0) btn.classList.add("fsel-clear");
    sel.classList.add("fsel-native"); sel.tabIndex = -1; sel.setAttribute("aria-hidden", "true");
    const lab = sel.id && document.querySelector(`label[for="${CSS.escape(sel.id)}"]`);
    if (lab) lab.htmlFor = bid;
    const name = () => sel.getAttribute("aria-label") || (lab && lab.textContent.trim()) || "";

    const list = document.createElement("div");
    list.className = "fsel-l"; list.id = lid; list.setAttribute("role", "listbox"); list.hidden = true;
    let act = -1, timer = 0, typed = "", typedAt = 0;
    const isOpen = () => current === api;

    function sync() {
      const o = sel.options[sel.selectedIndex];
      btn.innerHTML = `<span>${esc(o ? o.text : "")}</span>${CHEV}`;
      const n = name(); if (n && !lab) btn.setAttribute("aria-label", `${n}, ${o ? o.text : ""}`);
      btn.disabled = sel.disabled; wrap.hidden = sel.hidden;
    }
    const render = () => {
      list.setAttribute("aria-label", name());
      list.innerHTML = [...sel.options].map((o, i) => `<div class="fsel-o${o.disabled ? " off" : ""}" role="option" id="${lid}-${i}" data-i="${i}" aria-selected="${i === sel.selectedIndex}"${o.disabled ? ' aria-disabled="true"' : ""}>${CK}<span>${esc(o.text) || "&nbsp;"}</span></div>`).join("");
    };
    const setAct = (i, scroll = true) => {
      const n = sel.options.length; if (!n) return;
      act = Math.max(0, Math.min(n - 1, i));
      list.querySelectorAll(".fsel-o").forEach((x) => x.classList.toggle("act", +x.dataset.i === act));
      const x = list.querySelector(`[data-i="${act}"]`); if (!x) return;
      btn.setAttribute("aria-activedescendant", x.id);
      if (scroll) { const t0 = x.offsetTop, b0 = t0 + x.offsetHeight; if (t0 < list.scrollTop + 6) list.scrollTop = t0 - 6; else if (b0 > list.scrollTop + list.clientHeight - 6) list.scrollTop = b0 - list.clientHeight + 6; }
    };
    // 位置：框的正下方，寬度至少跟框一樣；下面放不下時清單變矮、捲動（只有剩不到 140px 才往上開）
    function place() {
      const r = btn.getBoundingClientRect(), vh = window.innerHeight, vw = window.innerWidth, below = vh - r.bottom - 12, above = r.top - 12;
      list.style.minWidth = `${r.width}px`; list.style.fontSize = getComputedStyle(btn).fontSize;
      const up = below < 140 && above > below;
      list.classList.toggle("up", up);
      list.style.maxHeight = `${Math.min(340, up ? above : below)}px`;
      list.style.top = up ? "" : `${r.bottom + 6}px`; list.style.bottom = up ? `${vh - r.top + 6}px` : "";
      const w = list.offsetWidth; list.style.left = `${Math.max(8, Math.min(r.left, vw - w - 8))}px`;
    }
    function open() {
      if (isOpen() || btn.disabled) return;
      if (current) current.close();
      current = api; clearTimeout(timer);
      if (!list.isConnected) document.body.appendChild(list);
      render(); list.hidden = false; list.scrollTop = 0; place();
      void list.offsetWidth; list.classList.add("on"); wrap.classList.add("open"); btn.setAttribute("aria-expanded", "true");
      setAct(Math.max(0, sel.selectedIndex));
    }
    function close() {
      if (!isOpen()) return;
      current = null;
      list.classList.remove("on"); wrap.classList.remove("open"); btn.setAttribute("aria-expanded", "false"); btn.removeAttribute("aria-activedescendant");
      timer = setTimeout(() => { if (!isOpen()) { list.hidden = true; list.remove(); } }, 200);   // 等淡出做完再拿掉
    }
    const choose = (i) => {
      const o = sel.options[i]; if (!o || o.disabled) return;
      if (i !== sel.selectedIndex) { INDEX.set.call(sel, i); sel.dispatchEvent(new Event("input", { bubbles: true })); sel.dispatchEvent(new Event("change", { bubbles: true })); }
      sync(); close(); btn.focus();
    };
    btn.addEventListener("click", (e) => { e.preventDefault(); isOpen() ? close() : open(); });
    btn.addEventListener("keydown", (e) => {
      const k = e.key, n = sel.options.length;
      if (k === "Escape") { if (isOpen()) { e.preventDefault(); e.stopPropagation(); close(); } return; }
      if (k === "Tab") return close();
      if (!isOpen()) { if (["ArrowDown", "ArrowUp", "Enter", " "].includes(k)) { e.preventDefault(); open(); } return; }
      if (k === "ArrowDown") { e.preventDefault(); setAct(act + 1); }
      else if (k === "ArrowUp") { e.preventDefault(); setAct(act - 1); }
      else if (k === "Home") { e.preventDefault(); setAct(0); }
      else if (k === "End") { e.preventDefault(); setAct(n - 1); }
      else if (k === "Enter" || k === " ") { e.preventDefault(); if (act >= 0) choose(act); }
      else if (k.length === 1 && !e.metaKey && !e.ctrlKey) {   // 打字跳到開頭相同的項目（0.6 秒內連續打算同一串）
        const now = Date.now(); typed = now - typedAt < 600 ? typed + k : k; typedAt = now;
        const hit = [...sel.options].findIndex((o) => o.text.trim().toLowerCase().startsWith(typed.toLowerCase())); if (hit >= 0) setAct(hit);
      }
    });
    list.addEventListener("pointerdown", (e) => e.preventDefault());   // 點清單時按鈕不失焦
    list.addEventListener("click", (e) => { const o = e.target.closest(".fsel-o"); if (o) choose(+o.dataset.i); });
    list.addEventListener("mousemove", (e) => { const o = e.target.closest(".fsel-o"); if (o && +o.dataset.i !== act) setAct(+o.dataset.i, false); });
    // 程式改值也要更新按鈕：value、selectedIndex 包一層；select.focus() 轉給按鈕
    Object.defineProperty(sel, "value", { configurable: true, get() { return VALUE.get.call(this); }, set(v) { VALUE.set.call(this, v); sync(); } });
    Object.defineProperty(sel, "selectedIndex", { configurable: true, get() { return INDEX.get.call(this); }, set(v) { INDEX.set.call(this, v); sync(); } });
    sel.focus = (o) => btn.focus(o);
    new MutationObserver(() => { sync(); if (isOpen()) { render(); setAct(Math.max(0, sel.selectedIndex)); } }).observe(sel, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["hidden", "disabled", "selected", "aria-label"] });
    sel.addEventListener("change", sync);
    const api = { sel, close, place };
    sync();
    return api;
  }

  // 點外面、捲動（清單自己捲除外）、改視窗大小：關掉開著的那一個
  document.addEventListener("pointerdown", (e) => { if (current && !e.target.closest(".fsel-l") && !current.sel.parentElement.contains(e.target)) current.close(); }, true);
  window.addEventListener("scroll", (e) => { if (current && !(e.target.closest && e.target.closest(".fsel-l"))) current.close(); }, true);
  window.addEventListener("resize", () => current && current.close());
  window.addEventListener("hashchange", () => current && current.close());

  // 自動：頁面上現有的與之後加進來的 <select> 都換掉
  // 還沒畫出來的（例如剛插進去、視窗還在開）等到有寬度再換，才量得到是不是撐滿整欄；hidden 的直接換（之後顯示時按鈕跟著出現）
  const later = (sel, n = 0) => (sel.hidden || sel.offsetWidth > 0 || n > 30 ? enhance(sel) : requestAnimationFrame(() => later(sel, n + 1)));
  const scan = (root) => { if (root.nodeType !== 1) return; if (root.tagName === "SELECT") later(root); else root.querySelectorAll && root.querySelectorAll("select:not([data-fancy])").forEach((s) => later(s)); };
  const start = () => {
    scan(document.body);
    new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach(scan))).observe(document.body, { childList: true, subtree: true });
  };
  if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);
  window.FancySelect = { enhance, closeAll: () => current && current.close() };
})();
