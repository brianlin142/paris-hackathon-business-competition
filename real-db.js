/* real-db.js — 用爬蟲的真實資料（real-data.js，經 real-merge.js 整理後的 RADAR_DATA）取代 mock/mock-db.js
 * 新版頁面（角色首頁、商品清單、商品詳細、並排比較、事件詳細）只透過 js/api.js 讀 window.MOCK_DB，
 * 這裡把 MOCK_DB 的每張表換成真實資料，欄位照 docs/backend-spec.md：
 *   companies、products、product_versions、declared_rates、events、market_stats、banks → 真實資料
 *   bank_sales、customer_segments、premium_samples、fund_lineups → 法巴內部資料或沒有公開來源，清空，首頁不顯示這些區塊
 *   ai_reports（週報）→ 依真實事件以規則產生；handoffs → 指向真實事件的示範交辦
 * 必須放在 real-merge.js 之後、使用者操作之前載入。
 */
(function () {
  const D = window.RADAR_DATA, X = window.REAL_DATA, API = window.API;
  if (!D || !X || !window.MOCK_DB) return;
  const TODAY = X.meta.today;
  const ts = (d) => (d && d.length === 10 ? `${d}T09:00:00+08:00` : d || `${TODAY}T09:00:00+08:00`);
  const pname = (p) => (p.short && p.auto ? p.short : p.name);

  // ---- 險種代碼：網站舊版 4 個戰場 → 新版 API 的險種 ----
  const LINE = (p) => ({ inv: "investment", par: "participating", mort: "mortgage_term", usd: /年金/.test(p.name || p.t || "") ? "annuity" : "usd_interest" }[p.line]);
  const LINES_OF = (n) => (n.lines || []).map((l) => ({ inv: "investment", par: "participating", mort: "mortgage_term", usd: "usd_interest" }[l])).filter(Boolean);

  const companies = D.COMPANIES.map((c) => ({ id: c.id, name: c.name, short_name: c.name.replace("人壽", ""), is_self: !!c.self || c.id === "cardif", group_name: c.group }));

  const products = D.PRODUCTS.map((p) => ({
    id: p.id, company_id: p.co, name: pname(p), line: LINE(p), currency: p.cur, channels: p.shelf ? ["bank"] : [],
    status: p.status === "停售" ? "discontinued" : "on_sale", launch_date: ((p.versions || [])[0] || {}).d || null, end_date: null,
    source_url: p.src || p.rateSrc || null, is_mock: false,
  }));

  // 每張商品一個版本：條款（投資型）或銀行上架清單＋宣告利率；條款沒寫的欄位不放
  const specOf = (p) => {
    const s = {};
    if (p.sub) s.product_type = p.sub;
    if (p.pay && p.pay !== "—") s.pay_years = p.pay;
    if (p.premCharge != null) s.fee_front_pct = p.premCharge;
    if (p.surrMax != null) s.surrender_max_pct = p.surrMax;
    else if (p.fees && p.fees.surrender && p.fees.surrender !== "—") s.surrender_fee = p.fees.surrender;
    if (p.declared != null) s.declared_rate_pct = p.declared;
    if (p.feat) {   // 條款規則抽取的給付機制：有／無（商品開發看市場上多少商品有這個機制）
      const yn = (b) => (b ? "有" : "無");
      Object.assign(s, { has_distribution: yn(p.feat.dist), has_stop_profit: yn(p.feat.stop), has_bonus: yn(p.feat.bonus),
        has_min_death_guarantee: yn(p.feat.minG), has_partial_withdrawal: yn(p.feat.wd) });
    }
    if (p.cur && p.cur !== "—") s.currencies = p.cur.split("／").filter(Boolean);
    if (p.deathType && p.deathType !== "—") s.death_benefit = p.deathType;
    if (p.coverage && p.coverage !== "—") s.coverage = p.coverage;
    if (p.banks && p.banks.length) s.banks = p.banks;
    return s;
  };
  const product_versions = D.PRODUCTS.map((p) => ({ id: `v_${p.id}`, product_id: p.id, captured_at: ts(X.meta.snapshot_at.replace(" ", "T") + ":00+08:00"), specs: specOf(p), doc_url: p.src || p.rateSrc || null, is_mock: false }));
  Object.assign(window.UI.SPEC_LABEL, { surrender_max_pct: "解約費用上限(%)", has_distribution: "提解／撥回", has_stop_profit: "停利機制", has_bonus: "加值給付",
    has_min_death_guarantee: "最低身故保證", has_partial_withdrawal: "部分提領", currencies: "計價幣別", product_type: "險種細類", mechanisms: "撥回／加值／停利機制", death_benefit: "身故給付型態", coverage: "給付項目", banks: "上架銀行" });

  const declared_rates = D.PRODUCTS.filter((p) => p.rateHist).flatMap((p) => p.rateHist.map(([month, rate_pct]) => ({ product_id: p.id, month, rate_pct, currency: "USD" })));

  // ---- 事件：情報＋法規（全部來自爬蟲） ----
  const TYPE = { 宣告利率: "rate_change", 競品新商品: "new_product", 商品停售或調整: "product_change", 法規監理: "regulation" };
  const ROLES = {
    rate_change: ["actuary", "pm", "channel", "exec"], new_product: ["pm", "marketing", "channel", "exec"], product_change: ["pm", "actuary"],
    regulation: ["pm", "actuary", "exec"], news: ["marketing", "channel", "exec"],
  };
  const DIR = { neg: "negative", pos: "positive", neu: "neutral" };
  const evOf = (n, reg) => {
    const type = reg ? "regulation" : TYPE[n.cat] || "news";
    const lines = LINES_OF(n);
    const roles = ROLES[type].concat(lines.includes("investment") ? ["investment"] : []).filter((r, i, a) => a.indexOf(r) === i);
    const sum = n.summary || n.gist || (reg ? n.analysis : (n.sum || []).join("；"));   // 爬蟲有重點摘要就用摘要，其次用原文主旨
    return {
      id: n.id, type, title: n.t, summary: sum, impact_text: reg ? (n.design || []).join("；") || n.analysis : (n.impact || {}).text || "",
      impact_dir: reg ? "neutral" : DIR[(n.impact || {}).dir] || "neutral", importance: n.imp || 3, lines, company_ids: n.co || [],
      product_ids: (n.prods || []).filter((id) => D.PRODUCTS.some((p) => p.id === id)), roles,
      sources: [{ title: n.src || "來源", url: n.url || null, published_at: ts(n.d) }], detail: { tags: [n.cat || n.topic].filter(Boolean), why: n.why },
      ai_confidence: null, is_mock: false, published_at: ts(n.d), created_at: ts(n.d), dedup_key: n.id,
    };
  };
  const news = D.NEWS.concat((D.INBOX || []).map((x) => x.item).filter(Boolean));
  const events = news.map((n) => evOf(n, false)).concat(D.REGS.filter((g) => g.auto || g.url).map((g) => evOf(g, true)));

  // ---- 市場數據：公開報導與官方統計 ----
  const market_stats = (window.MOCK_DB.market_stats || []).filter((s) => !s.is_mock && s.source_url);
  const fx = D.MARKET.fx;
  if (fx && fx.points.length) { const b = fx.points[fx.points.length - 1]; market_stats.push({ period: b.p, metric: "fx_share", dimension: "all", value: b.fx, unit: "pct", source: "金管會新聞稿附件", source_url: fx.url, is_mock: false }); }
  const dem = X.market.demand;
  if (dem && dem.ytd) { const tot = dem.ytd.find((x) => x.line === "合計"); if (tot) market_stats.push({ period: dem.ytd_label, metric: "premium_income", dimension: "all", value: tot.this * 1e8, unit: "TWD", source: "保發中心人身保險業保費收入", source_url: (dem.source || {}).url, is_mock: false }); }
  if (X.rates) market_stats.push({ period: X.rates.latest, metric: "declared_rate_median", dimension: "usd_interest", value: X.rates.market.med, unit: "pct", source: "各公司官網宣告利率", source_url: null, is_mock: false });

  const banks = (X.shelf.banks || []).map((b) => ({ id: b.id, name: b.name, is_mock: false }));

  // ---- 週報：依真實事件以規則整理（連上 AI 後可在報告中心重寫） ----
  const top = events.filter((e) => (new Date(TODAY) - new Date(e.published_at)) / 864e5 <= 14).sort((a, b) => b.importance - a.importance).slice(0, 5);
  const weekly = (lang) => ({
    id: `rep_weekly_${lang}`, kind: "weekly", role: "exec", scope_key: TODAY, lang, model: "rule", confidence: null, is_mock: false, created_at: ts(TODAY),
    sources: top.map((e) => ({ event_id: e.id })),
    content_md: lang === "zh"
      ? `## 本週重點（依爬蟲資料規則整理）\n${top.map((e, i) => `${i + 1}. ${e.title}`).join("\n") || "本週沒有新事件"}\n\n## 數據\n${X.rates ? `- 美元利變宣告利率市場中位數 ${X.rates.market.med}%（${X.rates.latest}，${X.rates.market.n} 張）` : ""}${fx ? `\n- 外幣保單占新契約保費 ${fx.points[fx.points.length - 1].fx}%（${fx.points[fx.points.length - 1].p}）` : ""}`
      : `## This week (rule-based, from crawled public data)\n${top.map((e, i) => `${i + 1}. ${e.title}`).join("\n")}\n\n(Titles are in Chinese. Use the report center with AI connected for an English rewrite.)`,
  });

  const firstOf = (type) => events.filter((e) => e.type === type).sort((a, b) => b.importance - a.importance || b.published_at.localeCompare(a.published_at))[0];
  const hNow = ts(TODAY);
  const handoffs = [
    firstOf("new_product") && { id: "h_001", event_id: firstOf("new_product").id, from_role: "pm", to_role: "actuary", created_by: "u_pm", assignee: "u_actuary", status: "in_progress", note: "請比較這批競品新商品的費用結構與我們同險種商品", created_at: hNow, updated_at: hNow },
    firstOf("rate_change") && { id: "h_002", event_id: firstOf("rate_change").id, from_role: "actuary", to_role: "channel", created_by: "u_actuary", assignee: null, status: "open", note: "宣告利率動向請通路留意銀行端的比較話術", created_at: hNow, updated_at: hNow },
  ].filter(Boolean);

  Object.assign(window.MOCK_DB, {
    meta: { generated_at: ts(X.meta.snapshot_at.replace(" ", "T") + ":00+08:00"), note: "真實資料：insurance-intel 爬蟲快照 " + X.meta.snapshot_at },
    companies, products, product_versions, declared_rates, events, market_stats, banks, handoffs,
    premium_samples: [], fund_lineups: [], bank_sales: [], customer_segments: [], ai_reports: [weekly("zh"), weekly("en")],
  });
  API.CONFIG.MOCK_NOW = `${TODAY}T18:00:00+08:00`;

  // ---- 首頁：拿掉需要法巴內部銷售／客戶資料的區塊（沒有公開來源），換成真實資料的區塊 ----
  const W = {
    actuary: ["kpis", "inbox", "rate_moves", "rate_series", "highlights"],
    marketing: ["kpis", "highlights", "market_stats", "product_changes", "regulations"],
    channel: ["kpis", "highlights", "product_changes", "rate_moves", "regulations"],
    investment: ["kpis", "investment_events", "product_changes", "highlights"],
  };
  Object.entries(W).forEach(([role, w]) => { if (window.ROLE_CONFIG[role]) window.ROLE_CONFIG[role].widgets = w; });
  Object.assign(window.ROLE_CONFIG.marketing || {}, { tagline: "市場趨勢、重大競品動態與競品新商品" });
  Object.assign(window.ROLE_CONFIG.channel || {}, { tagline: "銀行上架異動、競品新商品與宣告利率動向" });
  Object.assign(window.ROLE_CONFIG.investment || {}, { tagline: "競品投資型新商品與投資型相關法規" });
  const getHome = API.getHome;
  API.getHome = async (role) => {
    const r = await getHome(role);
    const d = r.data, ev = (f) => API.listEvents(Object.assign({ limit: 5 }, f)).then((x) => x.data);
    d.kpis = d.kpis.filter((k) => !k.is_mock && !/標的/.test(k.label));
    const w = d.widgets;
    if (!w.product_changes) w.product_changes = await ev({ type: ["new_product", "product_change"] });
    if (!w.regulations) w.regulations = await ev({ type: "regulation", limit: 3 });
    if (!w.rate_moves) w.rate_moves = await ev({ type: "rate_change" });
    if (!w.market_stats) w.market_stats = window.MOCK_DB.market_stats;
    if (role === "investment") d.kpis.push({ label: "資料庫投資型商品", value: D.PRODUCTS.filter((p) => p.line === "inv").length, unit: "張" });
    if (role === "channel" || role === "marketing") d.kpis.push({ label: "銀行上架商品", value: X.meta.counts.shelf, unit: "張" });
    return r;
  };

  // ---- 並排比較的摘要：mock 版是固定文字，改成依真實規格整理 ----
  const compare = API.compare;
  API.compare = async (ids) => {
    const r = await compare(ids);
    const c = r.data, lab = (k) => window.UI.SPEC_LABEL[k] || k;
    c.report_md = `## 規則比較摘要\n- 差異欄位：${c.differing_fields.map(lab).join("、") || "無"}\n` +
      c.differing_fields.slice(0, 4).map((k) => `- ${lab(k)}：${c.products.map((p) => `${p.name} ${window.UI.specValue((p.latest_specs || {})[k])}`).join("；")}`).join("\n") +
      "\n- 依官網條款與銀行上架清單整理，連上 AI 後可產生完整比較。";
    c.is_mock = false; c.confidence = null;
    return r;
  };

  // 模擬資料提示列：資料已全部是真實資料
  window.UI.renderMockBanner = () => `<div class="callout small" role="note">資料全部來自公開來源（官網條款與宣告利率、銀行上架清單、金管會、保發中心、新聞 RSS），由爬蟲自動更新・快照 ${window.UI.esc(X.meta.snapshot_at)}</div>`;
})();
