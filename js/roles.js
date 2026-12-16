/*
 * js/roles.js － 6 個角色的設定（名稱、部門、首頁區塊順序）
 * 首頁（js/home.js）改版後不再讀 widgets：海報順序在 js/home.js 的 ORDER；widgets 與 API.getHome 目前沒有頁面使用。
 */
(function () {
  window.ROLE_CONFIG = {
    pm: {
      name: "商品 PM", dept: "商品行銷部",
      tagline: "盯緊競品商品、規格變動與法規對商品的影響",
      widgets: ["kpis", "battlefields", "highlights", "product_changes", "regulations", "handoffs_sent"],
    },
    actuary: {
      name: "精算", dept: "精算數理部",
      tagline: "宣告利率、費用率與市場價格區間",
      widgets: ["kpis", "inbox", "rate_moves", "rate_series", "price_bands", "highlights"],
    },
    marketing: {
      name: "行銷", dept: "商品行銷部／企業創新暨公關部",
      tagline: "市場趨勢、重大競品動態與各銀行銷量",
      widgets: ["kpis", "highlights", "market_stats", "sales_by_bank", "sales_by_line", "campaigns"],
    },
    channel: {
      name: "通路", dept: "業務發展部（銀行保險）",
      tagline: "銀行端銷量警示、險種偏好變化與一頁比較卡",
      widgets: ["kpis", "alerts", "focus_bank_mix", "customer_profile", "battle_cards", "highlights"],
    },
    investment: {
      name: "投資型商品", dept: "投資型商品暨通路行政部",
      tagline: "競品投資標的新增／下架與投資型客群變化",
      widgets: ["kpis", "fund_changes", "investment_events", "customer_profile", "highlights"],
    },
    exec: {
      name: "主管", dept: "總經理室",
      tagline: "一頁看懂本週重點，可直接轉給總部",
      widgets: ["kpis", "battlefields", "highlights", "weekly_report", "handoffs", "market_stats"],
    },
  };

  // 舊版 5 個角色代號 → 新代號（舊資料或舊 localStorage 用）
  window.LEGACY_ROLE_MAP = { pm: "pm", mkt: "marketing", act: "actuary", ch: "channel", exec: "exec" };

  window.EVENT_TYPE_LABEL = {
    news: "新聞", new_product: "新商品", product_change: "商品變動", rate_change: "利率調整",
    regulation: "法規", sales_alert: "銷量警示", fund_change: "標的異動",
  };

  const KEY = "demo_role";
  // 登入後一律用帳號的部門角色（管理員可在後台修改）；沒有登入時才讀舊的示範設定
  window.getCurrentRole = function () {
    const R = window.R;
    if (R && R.session && R.acct) { const role = R.acct.profile(R.session.uid).role; if (window.ROLE_CONFIG[role]) return role; }
    let r = null;
    try { r = localStorage.getItem(KEY); } catch (e) { /* 無痕模式等情況 */ }
    r = window.LEGACY_ROLE_MAP[r] || r;
    return window.ROLE_CONFIG[r] ? r : "pm";
  };
  window.setCurrentRole = function (role) {
    if (!window.ROLE_CONFIG[role]) return;
    try { localStorage.setItem(KEY, role); } catch (e) { /* 忽略 */ }
    window.dispatchEvent(new CustomEvent("rolechange", { detail: { role } }));
  };
})();
