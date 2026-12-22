/* js/read-aloud.js — 朗讀（F181）：用瀏覽器內建的語音合成（speechSynthesis）念出 AI 的回答、新聞與法規的重點摘要。
 *   R.sayBtn(cls) → 小喇叭按鈕的 HTML（瀏覽器不支援語音合成時回空字串，畫面上就不出現）。
 *   按鈕念的是 closest("[data-say-host]") 裡的 [data-say-text]（沒有就整塊），host 的 data-say-pre 會先念（例如新聞標題）；正在念的再按一次停止。
 *   R.speak(text, btn?) 念一段字（小助手用講的提問時，回答直接念出來）；R.stopSpeak() 停止。
 *   換頁、切換語言時停止；host 標 data-say-gone 的（彈出視窗），視窗關掉就停。
 *   中文用 zh-TW 的聲音、英文模式用 en-US；句子切成 180 字以內一段一段念（Chrome 一段太長會念到一半停掉）。 */
(function () {
  const R = window.R, syn = window.speechSynthesis;
  const ok = !!(syn && window.SpeechSynthesisUtterance);
  const T = (s) => (window.I18N ? window.I18N.t(s) : s);
  const ICON = {
    say: `<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 6v4h2.5l3.5 3V3L5 6z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><path d="M10.8 5.6a3.4 3.4 0 0 1 0 4.8M12.6 3.9a5.8 5.8 0 0 1 0 8.2" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>`,
    stop: `<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><rect x="4" y="4" width="8" height="8" rx="1.5" fill="currentColor"/></svg>`,
  };
  let gen = 0, cur = null, curText = "", watch = null;   // gen：每念一次加 1，舊的結束事件不影響新的
  const clean = (s) => String(s || "").replace(/\s*\[[A-Z][A-Za-z0-9_:-]*\]/g, "").replace(/[↗›✓✗#*|`>]/g, " ").replace(/\s+/g, " ").trim();
  const pieces = (s) => {
    const out = [];
    (s.match(/[^。！？!?；;]+[。！？!?；;]*/g) || [s]).forEach((x) => {
      for (let i = 0; i < x.length; i += 180) { const p = x.slice(i, i + 180); if (out.length && (out[out.length - 1] + p).length <= 180) out[out.length - 1] += p; else out.push(p); }
    });
    return out.filter((p) => p.trim());
  };
  const voiceFor = (en) => {
    const vs = syn.getVoices(), want = en ? ["en-us", "en"] : ["zh-tw", "zh-hk", "zh"];
    for (const w of want) { const v = vs.find((x) => String(x.lang).replace("_", "-").toLowerCase().startsWith(w)); if (v) return v; }
    return null;
  };
  const mark = (b, on) => {
    if (!b) return;
    const label = T(on ? "停止朗讀" : "朗讀");
    b.innerHTML = on ? ICON.stop : ICON.say; b.setAttribute("aria-pressed", String(on)); b.setAttribute("aria-label", label); b.title = label; b.classList.toggle("on", on);
  };
  const done = () => { clearInterval(watch); watch = null; const b = cur; cur = null; curText = ""; mark(b, false); };

  R.stopSpeak = () => { if (!ok) return; gen++; syn.cancel(); done(); };
  R.speak = (text, btn) => {
    if (!ok) return false;
    const s = clean(text); if (!s) return false;
    R.stopSpeak();
    const my = ++gen, en = !!(window.I18N && window.I18N.lang === "en"), v = voiceFor(en), list = pieces(s);
    cur = btn || null; curText = s; mark(cur, true);
    list.forEach((p, i) => {
      const u = new SpeechSynthesisUtterance(p);
      u.lang = en ? "en-US" : "zh-TW"; if (v) u.voice = v;
      if (i === list.length - 1) u.onend = u.onerror = () => { if (my === gen) done(); };
      syn.speak(u);
    });
    // 彈出視窗關掉（按鈕不在畫面上了）就停
    const host = btn && btn.closest("[data-say-gone]");
    if (host) watch = setInterval(() => { if (!document.body.contains(host)) R.stopSpeak(); }, 400);
    return true;
  };
  R.sayBtn = (cls = "") => (ok ? `<button type="button" class="say ${cls}" data-say aria-label="${T("朗讀")}" title="${T("朗讀")}" aria-pressed="false">${ICON.say}</button>` : "");

  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-say]"); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const host = b.closest("[data-say-host]"), src = host ? host.querySelector("[data-say-text]") || host : null;
    const text = clean([host && host.dataset.sayPre, src && src.innerText].filter(Boolean).join("。"));
    if (cur === b || (text && text === curText)) return R.stopSpeak();   // 正在念的這一段：停止（畫面重畫過、按鈕換了一顆也認得）
    R.speak(text, b);
  });
  if (ok) {
    window.addEventListener("hashchange", () => { if (curText) R.stopSpeak(); });
    window.addEventListener("langchange", () => { if (curText) R.stopSpeak(); });
    window.addEventListener("pagehide", () => syn.cancel());
    syn.getVoices(); if ("onvoiceschanged" in syn) syn.onvoiceschanged = () => syn.getVoices();   // 有些瀏覽器第一次拿聲音清單是空的
  }
})();
