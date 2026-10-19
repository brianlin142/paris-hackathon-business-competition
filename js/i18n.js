/*
 * js/i18n.js － 介面語言（中文／English）
 * 介面文字一律用 I18N.t("中文原文") 包起來；英文模式時查 js/i18n-en.js 的字典，查不到就顯示中文原文。
 * 可以帶變數：I18N.t("近 30 天 {n} 則", { n: 3 })；變數如果是資料（公司名稱、險種），英文模式會一起翻譯。
 * 靜態 HTML 用屬性標記：data-i18n（文字）、data-i18n-ph（placeholder）、data-i18n-aria（aria-label）、data-i18n-title（title）。
 * 資料內容（新聞、法規、商品、公司名稱）的英文：
 *   js/i18n-data-en.js  固定清單（公司、險種、團隊成員、分類），手寫
 *   real-data-en.js     爬蟲資料（新聞、法規、商品、市場數據），由 tools/translate-data.mjs 用 AI 產生
 * 英文模式下畫面上的文字（文字節點、title、aria-label、placeholder）如果整段在字典裡，會自動換成英文；
 * 用「｜、，・／」分隔的組合（例如「國泰人壽｜10/01」）每一段都查得到時也會翻。切回中文時還原。
 * 不想被自動翻譯的區塊（例如使用者輸入的聊天內容）加 data-i18n-skip。
 */
(function () {
  const KEY = "radar-lang";
  let lang = "zh";
  try { if (localStorage.getItem(KEY) === "en") lang = "en"; } catch (e) { /* 無痕模式等情況 */ }
  const missing = new Set(); // 英文模式下字典查不到的字串，開發時檢查用
  const HAN = /[㐀-鿿]/;
  const fill = (s, vars) => (vars ? String(s).replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? vars[k] : m)) : s);

  // 字典：介面（I18N_EN）優先，再查資料（I18N_DATA_EN）
  const lookup = (s) => {
    const a = window.I18N_EN && window.I18N_EN[s];
    if (a != null) return a;
    const b = window.I18N_DATA_EN && window.I18N_DATA_EN[s];
    return b != null ? b : null;
  };
  // 常見格式（月份、日期、數量）
  const num = (s) => +String(s).replace(/,/g, "");
  const fmtN = (x) => x.toLocaleString("en-US", { maximumFractionDigits: 2 });
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const PATTERNS = [
    [/^(\d{1,2}) ?月$/, (m, a) => MON[a - 1] || m],
    [/^(\d{4}) ?年 ?(\d{1,2}) ?月$/, (m, y, a) => `${MON[a - 1]} ${y}`],
    [/^(\d{4}) ?年$/, (m, y) => y],
    [/^(\d{4}) ?年 ?(\d{1,2}) ?[–-] ?(\d{1,2}) ?月$/, (m, y, a, b) => (MON[a - 1] && MON[b - 1] ? `${MON[a - 1]}–${MON[b - 1]} ${y}` : null)],
    [/^(\d{1,2}) ?[–-] ?(\d{1,2}) ?月$/, (m, a, b) => (MON[a - 1] && MON[b - 1] ? `${MON[a - 1]}–${MON[b - 1]}` : null)],
    [/^(\d{4}) ?上半年$/, (m, y) => `H1 ${y}`],
    [/^(\d{4}) ?下半年$/, (m, y) => `H2 ${y}`],
    [/^(\d{4}) ?全年$/, (m, y) => `FY${y}`],
    [/^(\d{4}) ?年底$/, (m, y) => `End of ${y}`],
    [/^(\d+) ?[–-] ?(\d+) ?歲$/, (m, a, b) => `Age ${a}–${b}`],
    [/^(\d+) ?歲以上$/, (m, a) => `Age ${a}+`],
    [/^(\d{4})Q(\d)$/, (m, y, q) => `Q${q} ${y}`],
    [/^第 ?(\d+) ?張$/, (m, n) => `Slide ${n}`],
    [/^([\d,.]+) ?張$/, (m, n) => `${n} products`],
    [/^([\d,.]+) ?則$/, (m, n) => `${n} items`],
    [/^([\d,.]+) ?家$/, (m, n) => `${n} companies`],
    [/^([\d,.]+) ?億(元)?$/, (m, n) => `NT$${num(n) / 10 >= 1 ? fmtN(num(n) / 10) + "bn" : fmtN(num(n) * 100) + "m"}`],
    [/^([\d,.]+) ?萬(元)?$/, (m, n) => `NT$${fmtN(num(n) / 100)}m`],
    [/^([\d,.]+) ?人$/, (m, n) => `${n} people`],
    [/^([\d,.]+) ?萬人$/, (m, n) => (num(n) >= 100 ? `${fmtN(num(n) / 100)}m people` : `${Math.round(num(n) * 10000).toLocaleString("en-US")} people`)],
  ];
  // 內建格式＋資料格式（js/i18n-data-en.js 的 I18N_DATA_PATTERNS）；規則回傳 null 就換下一條
  const pattern = (s) => {
    for (const [re, f] of PATTERNS.concat(window.I18N_DATA_PATTERNS || [])) {
      const m = s.match(re);
      if (!m) continue;
      const r = f(...m);
      if (r != null) return r;
    }
    return null;
  };
  // 分隔符號換成英文標點
  const SEP = /(｜|、|，|・|／|：|；|\s\|\s)/;
  const SEP_EN = { "｜": " | ", "、": ", ", "，": ", ", "・": " · ", "／": " / ", "：": ": ", "；": "; " };
  const one = (s) => { const x = lookup(s); return x != null ? x : pattern(s); };
  // 翻譯一段資料文字；查不到回傳 null
  function tr(s) {
    if (!s || !HAN.test(s)) return null;
    let x = one(s);
    if (x != null) return x;
    // 結尾的刪節號（例如 title 裡列太多商品被截斷）
    if (/…$/.test(s)) { const r = tr(s.slice(0, -1)); if (r != null) return r + "…"; }
    // 「Select 商品名稱」「Source: 來源名稱」這種前面是英文、後面是中文
    const m = s.match(/^([A-Za-z][^㐀-鿿]*?\s)(\S.*)$/);
    if (m && !HAN.test(m[1])) { const r = tr(m[2]); if (r != null) return m[1] + r; }
    // 頭尾的括號、引號
    const q = s.match(/^([「（(【])(.+?)([」）)】])$/);
    if (q) { const r = tr(q[2]); if (r != null) return `${q[1] === "「" ? "“" : "("}${r}${q[1] === "「" ? "”" : ")"}`; }
    // 用分隔符號切開，每段都查得到才翻
    const parts = s.split(SEP);
    if (parts.length > 1) {
      const out = [];
      for (let i = 0; i < parts.length; i++) {
        const p = parts[i];
        if (i % 2) { out.push(SEP_EN[p] || p); continue; }
        const lead = p.match(/^\s*/)[0], tail = p.match(/\s*$/)[0], core = p.trim();
        if (!HAN.test(core)) { out.push(p); continue; }
        const r = one(core);
        if (r == null) return null;
        out.push(lead + r + tail);
      }
      return out.join("").replace(/\s{2,}/g, " ");
    }
    return null;
  }
  // 資料文字：英文模式查得到就換，查不到維持原文
  const d = (s) => (lang === "en" && typeof s === "string" ? (tr(s.trim()) ?? s) : s);

  function t(s, vars) {
    if (lang === "en" && s != null && s !== "") {
      const v = vars && Object.fromEntries(Object.entries(vars).map(([k, x]) => [k, d(x)]));
      const x = lookup(s);
      if (x != null) return fill(x, v);
      missing.add(s);
      return fill(s, v);
    }
    return fill(s, vars);
  }
  function apply(root = document) {
    root.querySelectorAll("[data-i18n]").forEach((el) => (el.textContent = t(el.dataset.i18n)));
    [["i18nPh", "placeholder"], ["i18nAria", "aria-label"], ["i18nTitle", "title"]].forEach(([dd, attr]) =>
      root.querySelectorAll(`[data-${dd.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase())}]`).forEach((el) => el.setAttribute(attr, t(el.dataset[dd]))));
  }

  // ---------- 英文模式：畫面上的中文自動換成英文 ----------
  const ATTRS = ["title", "aria-label", "placeholder"];
  const orig = new WeakMap(); // 文字節點 → { o: 原文, t: 譯文 }；元素 → { 屬性: { o, t } }
  const skip = (el) => !el || /^(SCRIPT|STYLE|TEXTAREA|INPUT|CODE|PRE)$/.test(el.tagName) || el.isContentEditable || el.closest("[data-i18n-skip]");
  const doText = (n) => {
    const v = n.nodeValue;
    if (!v || !HAN.test(v) || skip(n.parentElement)) return;
    const core = v.trim(), r = tr(core);
    if (r == null) return;
    const out = v.replace(core, () => r);
    if (out === v) return; // 譯文和原文相同（例如「中文」）時不要重寫，避免監聽器無限觸發
    // 沒寫 value 的 <option>，value 就是顯示文字；先把中文存成 value，程式讀到的值才不會變成英文
    const p = n.parentElement;
    if (p.tagName === "OPTION" && !p.hasAttribute("value")) p.setAttribute("value", p.value);
    orig.set(n, { o: v, t: out });
    n.nodeValue = out;
  };
  const doAttrs = (el) => {
    if (el.nodeType !== 1 || el.closest("[data-i18n-skip]")) return;
    for (const a of ATTRS) {
      const v = el.getAttribute(a);
      if (!v || !HAN.test(v)) continue;
      const r = tr(v.trim());
      if (r == null || r === v) continue;
      const m = orig.get(el) || {}; m[a] = { o: v, t: r }; orig.set(el, m);
      el.setAttribute(a, r);
    }
  };
  const walk = (root) => {
    if (root.nodeType === 3) return doText(root);
    if (root.nodeType !== 1 || skip(root)) return;
    doAttrs(root);
    root.querySelectorAll("[title],[aria-label],[placeholder]").forEach(doAttrs);
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let n; while ((n = w.nextNode())) doText(n);
  };
  const restore = () => {
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let n; while ((n = w.nextNode())) { const m = orig.get(n); if (m && n.nodeValue === m.t) n.nodeValue = m.o; }
    document.querySelectorAll("[title],[aria-label],[placeholder]").forEach((el) => {
      const m = orig.get(el); if (!m) return;
      for (const a of ATTRS) if (m[a] && el.getAttribute(a) === m[a].t) el.setAttribute(a, m[a].o);
    });
    if (document.title !== docTitle.o && document.title === docTitle.t) document.title = docTitle.o;
  };
  const docTitle = { o: "", t: "" };
  const doTitle = () => { const r = tr(document.title); if (r != null && r !== document.title) { docTitle.o = document.title; docTitle.t = r; document.title = r; } };
  let obs = null;
  const observe = () => {
    if (obs || !document.body) return;
    obs = new MutationObserver((list) => {
      if (lang !== "en") return;
      for (const m of list) {
        if (m.type === "characterData") doText(m.target);
        else if (m.type === "attributes") doAttrs(m.target);
        else m.addedNodes.forEach(walk);
      }
      if (HAN.test(document.title)) doTitle();
    });
    obs.observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  };
  const start = () => { observe(); if (lang === "en") { walk(document.body); doTitle(); } };
  const DOM = typeof document !== "undefined"; // tools/translate-data.mjs 在 Node 裡載入這個檔，只用到翻譯
  if (DOM) { if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start(); }

  function setLang(next) {
    lang = next === "en" ? "en" : "zh";
    try { localStorage.setItem(KEY, lang); } catch (e) { /* 忽略 */ }
    document.documentElement.lang = lang === "en" ? "en" : "zh-Hant";
    if (lang === "zh") restore();
    apply();
    window.dispatchEvent(new CustomEvent("langchange", { detail: { lang } }));
    if (lang === "en") { walk(document.body); doTitle(); }
  }
  if (DOM) document.documentElement.lang = lang === "en" ? "en" : "zh-Hant";

  // tr：查不到回傳 null（產生器用來判斷哪些字還沒有英文）
  window.I18N = { t, d, tr, apply, setLang, missing, get lang() { return lang; } };
})();
