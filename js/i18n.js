/*
 * js/i18n.js － 介面語言（中文／English）
 * 介面文字一律用 I18N.t("中文原文") 包起來；英文模式時查 js/i18n-en.js 的字典，查不到就顯示中文原文。
 * 可以帶變數：I18N.t("近 30 天 {n} 則", { n: 3 })。
 * 靜態 HTML 用屬性標記：data-i18n（文字）、data-i18n-ph（placeholder）、data-i18n-aria（aria-label）、data-i18n-title（title）。
 * 資料內容（新聞標題、事件摘要、商品名稱、模擬資料）不翻譯。
 */
(function () {
  const KEY = "radar-lang";
  let lang = "zh";
  try { if (localStorage.getItem(KEY) === "en") lang = "en"; } catch (e) { /* 無痕模式等情況 */ }
  const missing = new Set(); // 英文模式下字典查不到的字串，開發時檢查用
  const fill = (s, vars) => (vars ? String(s).replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? vars[k] : m)) : s);

  function t(s, vars) {
    if (lang === "en" && s != null && s !== "") {
      const d = (window.I18N_EN || {})[s];
      if (d != null) return fill(d, vars);
      missing.add(s);
    }
    return fill(s, vars);
  }
  function apply(root = document) {
    root.querySelectorAll("[data-i18n]").forEach((el) => (el.textContent = t(el.dataset.i18n)));
    [["i18nPh", "placeholder"], ["i18nAria", "aria-label"], ["i18nTitle", "title"]].forEach(([d, attr]) =>
      root.querySelectorAll(`[data-${d.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase())}]`).forEach((el) => el.setAttribute(attr, t(el.dataset[d]))));
  }
  function setLang(next) {
    lang = next === "en" ? "en" : "zh";
    try { localStorage.setItem(KEY, lang); } catch (e) { /* 忽略 */ }
    document.documentElement.lang = lang === "en" ? "en" : "zh-Hant";
    apply();
    window.dispatchEvent(new CustomEvent("langchange", { detail: { lang } }));
  }
  document.documentElement.lang = lang === "en" ? "en" : "zh-Hant";

  window.I18N = { t, apply, setLang, missing, get lang() { return lang; } };
})();
