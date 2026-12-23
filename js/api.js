/*
 * js/api.js － 前端唯一的資料入口
 * 所有頁面只能呼叫 window.API.xxx()，不可以直接讀 MOCK_DB、supabase 或 fetch。
 * 每個函式都回傳 Promise<{ data, meta }>，失敗時 throw { code, message }。
 *
 * USE_MOCK = true  → 讀 mock/mock-db.js 的 window.MOCK_DB，在瀏覽器裡算出結果
 * USE_MOCK = false → 單純列表讀 Supabase（supabase-js），需要計算的打 FastAPI
 * 後端完成一支，就把 MOCK_ONLY 裡對應的名稱移除，那支就會改走真的後端。
 */
(function () {
  const CONFIG = {
    USE_MOCK: true,
    FASTAPI_BASE: "",          // 例：https://xxx.onrender.com/api/v1
    SUPABASE_URL: "",
    SUPABASE_ANON_KEY: "",
    MOCK_NOW: "2026-10-05T12:00:00+08:00", // mock 模式下的「今天」，讓 30 天內等計算固定
    MOCK_LATENCY_MS: 150,
  };
  // 在真實模式下仍然強制走 mock 的函式（後端還沒做好的先放這裡）
  const MOCK_ONLY = new Set([]);

  const LINES = {
    investment: "投資型", participating: "分紅", mortgage_term: "房貸壽險",
    usd_interest: "利變壽險", annuity: "利變年金", health: "健康險",
  };   // annuity 只收利率變動型年金；變額年金屬投資型（2026-12-20 由「年金」改名）；usd_interest 2026-12-20 由「美元利變」改叫「利變壽險」（有新臺幣的）；鍵都不變
  const ROLES = ["pm", "actuary", "marketing", "channel", "investment", "exec"];

  // ---------------- 共用工具 ----------------
  const ok = (data, meta = {}) => ({ data, meta: { updated_at: new Date().toISOString(), ...meta } });
  const fail = (code, message) => { throw { code, message }; };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const db = () => window.MOCK_DB || fail("mock_missing", "找不到 window.MOCK_DB，請確認已載入 mock/mock-db.js");
  const now = () => new Date(CONFIG.MOCK_NOW);
  const daysAgo = (iso) => (now() - new Date(iso)) / 86400000;
  const pct = (a, b) => (b ? Math.round((a / b - 1) * 1000) / 10 : null);
  const companyName = (id) => (db().companies.find((c) => c.id === id) || {}).name || id;
  const bankName = (id) => (db().banks.find((b) => b.id === id) || {}).name || id;

  function paginate(rows, limit = 20, cursor = 0) {
    const start = Number(cursor) || 0;
    const page = rows.slice(start, start + limit);
    const next = start + limit < rows.length ? String(start + limit) : null;
    return ok(page, { total: rows.length, next_cursor: next });
  }

  // 把資料表的 event 轉成規格裡的「事件卡」格式
  function toCard(e) {
    return {
      id: e.id, type: e.type, title: e.title, summary: e.summary,
      impact: { text: e.impact_text, direction: e.impact_dir, lines: e.lines },
      importance: e.importance, roles: e.roles,
      companies: e.company_ids.map((id) => ({ id, name: companyName(id) })),
      product_ids: e.product_ids, sources: e.sources, detail: e.detail,
      ai: { confidence: e.ai_confidence, generated_at: e.created_at },
      is_mock: e.is_mock, published_at: e.published_at,
    };
  }

  // ---------------- 真實後端 ----------------
  let _sb = null;
  function sb() {
    if (!_sb) {
      if (!window.supabase) fail("supabase_missing", "請先載入 supabase-js");
      _sb = window.supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY);
    }
    return _sb;
  }
  async function token() {
    const { data } = await sb().auth.getSession();
    return data.session ? data.session.access_token : "";
  }
  async function http(method, path, body) {
    const res = await fetch(CONFIG.FASTAPI_BASE + path, {
      method,
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + (await token()) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw json.error || { code: "http_" + res.status, message: res.statusText };
    return json; // 後端已經是 { data, meta }
  }
  async function table(name, build) {
    let q = sb().from(name).select("*", { count: "exact" });
    if (build) q = build(q);
    const { data, error, count } = await q;
    if (error) throw { code: "supabase", message: error.message };
    return ok(data, { total: count });
  }

  // 依設定決定走 mock 或真實
  function route(name, mockFn, realFn) {
    return async (...args) => {
      if (CONFIG.USE_MOCK || MOCK_ONLY.has(name) || !realFn) {
        await sleep(CONFIG.MOCK_LATENCY_MS);
        return mockFn(...args);
      }
      return realFn(...args);
    };
  }

  // ---------------- 事件 ----------------
  function mockListEvents(f = {}) {
    let rows = db().events.slice();
    if (f.role) rows = rows.filter((e) => e.roles.includes(f.role));
    if (f.type) { const t = [].concat(f.type); rows = rows.filter((e) => t.includes(e.type)); }
    if (f.line) rows = rows.filter((e) => e.lines.includes(f.line));
    if (f.company) rows = rows.filter((e) => e.company_ids.includes(f.company));
    if (f.min_importance) rows = rows.filter((e) => e.importance >= f.min_importance);
    if (f.since) rows = rows.filter((e) => e.published_at >= f.since);
    if (f.tag) rows = rows.filter((e) => (e.detail.tags || []).includes(f.tag));
    rows.sort((a, b) => (f.sort === "importance"
      ? b.importance - a.importance || b.published_at.localeCompare(a.published_at)
      : b.published_at.localeCompare(a.published_at)));
    return paginate(rows.map(toCard), f.limit || 20, f.cursor);
  }
  function realListEvents(f = {}) {
    return table("events", (q) => {
      if (f.role) q = q.contains("roles", [f.role]);
      if (f.type) q = q.in("type", [].concat(f.type));
      if (f.line) q = q.contains("lines", [f.line]);
      if (f.company) q = q.contains("company_ids", [f.company]);
      if (f.min_importance) q = q.gte("importance", f.min_importance);
      if (f.since) q = q.gte("published_at", f.since);
      const start = Number(f.cursor) || 0;
      return q.order(f.sort === "importance" ? "importance" : "published_at", { ascending: false })
        .range(start, start + (f.limit || 20) - 1);
    }).then((r) => ok(r.data.map(toCard), r.meta));
  }
  function mockGetEvent(id) {
    const e = db().events.find((x) => x.id === id) || fail("not_found", "找不到事件 " + id);
    const card = toCard(e);
    card.handoffs = db().handoffs.filter((h) => h.event_id === id);
    card.products = db().products.filter((p) => e.product_ids.includes(p.id));
    return ok(card);
  }

  // ---------------- 商品 ----------------
  function mockListProducts(f = {}) {
    let rows = db().products.map((p) => ({ ...p, company_name: companyName(p.company_id) }));
    if (f.company) rows = rows.filter((p) => p.company_id === f.company);
    if (f.line) rows = rows.filter((p) => p.line === f.line);
    if (f.is_self !== undefined) rows = rows.filter((p) => (p.company_id === "cardif") === f.is_self);
    return ok(rows, { total: rows.length });
  }
  function versionsOf(pid) {
    return db().product_versions.filter((v) => v.product_id === pid)
      .sort((a, b) => a.captured_at.localeCompare(b.captured_at));
  }
  // 商品頁的保發中心銷售狀態、核備日期與文號（F158）：跟比較表同一份 data/tii/tii-status.json
  async function mockGetProduct(id) {
    const p = db().products.find((x) => x.id === id) || fail("not_found", "找不到商品 " + id);
    const versions = versionsOf(id), T = (await compareDocs()).tii, tii = T && T[id] ? Object.assign({}, T[id], { source: T._meta }) : null;
    return ok({ ...p, company_name: companyName(p.company_id), versions, tii,
      latest_specs: versions.length ? versions[versions.length - 1].specs : null,
      events: db().events.filter((e) => e.product_ids.includes(id)).map(toCard) });
  }
  function diffSpecs(a, b) {
    const keys = Array.from(new Set([...Object.keys(a || {}), ...Object.keys(b || {})]));
    return keys.filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]))
      .map((k) => ({ field: k, from: a[k] ?? null, to: b[k] ?? null }));
  }
  function mockDiffProduct(id, fromId, toId) {
    const vs = versionsOf(id);
    if (vs.length < 2 && !(fromId && toId)) return ok([], { note: "只有一個版本" });
    const from = fromId ? vs.find((v) => v.id === fromId) : vs[vs.length - 2];
    const to = toId ? vs.find((v) => v.id === toId) : vs[vs.length - 1];
    return ok(diffSpecs(from.specs, to.specs), { from: from.id, to: to.id });
  }
  function mockCompare(ids = []) {
    if (ids.length < 2 || ids.length > 4) fail("bad_request", "請選 2–4 張商品");
    const items = ids.map((id) => mockGetProduct(id).data);
    const fields = Array.from(new Set(items.flatMap((p) => Object.keys(p.latest_specs || {}))));
    const differing = fields.filter((f) => new Set(items.map((p) => JSON.stringify((p.latest_specs || {})[f]))).size > 1);
    return ok({
      products: items.map(({ events, versions, ...p }) => p), fields, differing_fields: differing,
      report_md: "## AI 比較摘要（模擬）\n- 差異最大的欄位：" + differing.join("、") +
        "\n- 此為 mock 文字，後端完成後由 Claude 產生並附來源。",
      sources: items.map((p) => ({ product_id: p.id })), confidence: 0.6,
      generated_at: CONFIG.MOCK_NOW, is_mock: true,
    });
  }

  // 市場同類商品（規格定位用）：同險種（可再限險種細類）、銷售中，每張附最新規格
  function mockMarketPeers(f = {}) {
    let rows = db().products.filter((p) => (!f.line || p.line === f.line) && p.status !== "discontinued").map((p) => {
      const vs = versionsOf(p.id);
      return { ...p, company_name: companyName(p.company_id), specs: vs.length ? vs[vs.length - 1].specs : {} };
    });
    if (f.product_type) rows = rows.filter((p) => p.specs.product_type === f.product_type);
    return ok(rows, { total: rows.length });
  }

  // ---------------- 精算 ----------------
  function mockListRates(f = {}) {
    let rows = db().declared_rates.slice();
    const prods = db().products;
    if (f.line) rows = rows.filter((r) => (prods.find((p) => p.id === r.product_id) || {}).line === f.line);
    if (f.product_ids) rows = rows.filter((r) => f.product_ids.includes(r.product_id));
    // 轉成每張商品一條時間序列，方便畫折線圖
    const series = {};
    rows.forEach((r) => {
      const p = prods.find((x) => x.id === r.product_id);
      series[r.product_id] = series[r.product_id] || { product_id: r.product_id, product_name: p.name,
        company_id: p.company_id, company_name: companyName(p.company_id), line: p.line, points: [] };
      series[r.product_id].points.push({ month: r.month, rate_pct: r.rate_pct });
    });
    Object.values(series).forEach((s) => {
      s.points.sort((a, b) => a.month.localeCompare(b.month));
      const n = s.points.length;
      s.latest = s.points[n - 1].rate_pct;
      s.change_pct_pt = n > 1 ? Math.round((s.latest - s.points[n - 2].rate_pct) * 100) / 100 : 0;
    });
    return ok(Object.values(series));
  }
  function mockPriceBands(f = {}) {
    const prods = db().products;
    const byLine = {};
    db().premium_samples.forEach((s) => {
      const p = prods.find((x) => x.id === s.product_id);
      if (f.line && p.line !== f.line) return;
      (byLine[p.line] = byLine[p.line] || []).push({ ...s, company_id: p.company_id, product_name: p.name });
    });
    return ok(Object.entries(byLine).map(([line, rows]) => {
      const v = rows.map((r) => r.annual_premium).sort((a, b) => a - b);
      const self = rows.find((r) => r.company_id === "cardif");
      return { line, line_name: LINES[line], profile: "40 歲男性、20 年繳、保額 100 萬",
        min: v[0], max: v[v.length - 1],
        median: v.length % 2 ? v[(v.length - 1) / 2] : Math.round((v[v.length / 2 - 1] + v[v.length / 2]) / 2),
        self_premium: self ? self.annual_premium : null, samples: rows,
        note: "市場價格區間參考，非精算定價" };
    }));
  }

  // ---------------- 銷量 ----------------
  function monthsBack(latest, n) {
    const [y, m] = latest.split("-").map(Number);
    return Array.from({ length: n }, (_, i) => {
      const d = new Date(y, m - 1 - (n - 1 - i), 1);
      return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
    });
  }
  const latestMonth = () => db().bank_sales.reduce((a, r) => (r.month > a ? r.month : a), "");
  const shiftYear = (m, d) => (Number(m.slice(0, 4)) + d) + m.slice(4);

  function mockSalesSummary(f = {}) {
    const groupBy = [].concat(f.group_by || ["bank"]);
    const to = f.to || latestMonth();
    const from = f.from || monthsBack(to, 3)[0];
    const sum = (fromM, toM) => {
      const acc = {};
      db().bank_sales.forEach((r) => {
        if (r.month < fromM || r.month > toM) return;
        if (f.bank_id && r.bank_id !== f.bank_id) return;
        if (f.line && r.line !== f.line) return;
        const key = groupBy.map((g) => r[g === "bank" ? "bank_id" : g]).join("|");
        acc[key] = acc[key] || { policies: 0, premium_twd: 0 };
        acc[key].policies += r.policies; acc[key].premium_twd += r.premium_twd;
      });
      return acc;
    };
    const cur = sum(from, to);
    const prev = sum(shiftYear(from, -1), shiftYear(to, -1));
    const rows = Object.entries(cur).map(([key, v]) => {
      const parts = key.split("|"); const row = {};
      groupBy.forEach((g, i) => {
        if (g === "bank") { row.bank_id = parts[i]; row.bank_name = bankName(parts[i]); }
        else { row[g] = parts[i]; if (g === "line") row.line_name = LINES[parts[i]]; }
      });
      const p = prev[key];
      return { ...row, ...v, yoy_pct: p ? pct(v.premium_twd, p.premium_twd) : null };
    }).sort((a, b) => b.premium_twd - a.premium_twd);
    return ok(rows, { from, to, group_by: groupBy, is_mock: true });
  }
  function mockSalesTrend(f = {}) {
    const acc = {};
    db().bank_sales.forEach((r) => {
      if (f.bank_id && r.bank_id !== f.bank_id) return;
      if (f.line && r.line !== f.line) return;
      acc[r.month] = acc[r.month] || { month: r.month, policies: 0, premium_twd: 0 };
      acc[r.month].policies += r.policies; acc[r.month].premium_twd += r.premium_twd;
    });
    const rows = Object.values(acc).sort((a, b) => a.month.localeCompare(b.month));
    rows.forEach((r, i) => { r.mom_pct = i ? pct(r.premium_twd, rows[i - 1].premium_twd) : null; });
    return ok(rows, { is_mock: true });
  }
  function mockBankMix(bankId, months = 6) {
    const ms = monthsBack(latestMonth(), months);
    const rows = ms.map((m) => {
      const recs = db().bank_sales.filter((r) => r.bank_id === bankId && r.month === m);
      const total = recs.reduce((a, r) => a + r.premium_twd, 0);
      const shares = {};
      recs.forEach((r) => { shares[r.line] = (shares[r.line] || 0) + r.premium_twd; });
      Object.keys(shares).forEach((k) => { shares[k] = Math.round((shares[k] / total) * 1000) / 10; });
      return { month: m, total_premium_twd: total, shares };
    });
    const alerts = db().events.filter((e) => e.type === "sales_alert" && e.detail.bank_id === bankId).map(toCard);
    return ok({ bank_id: bankId, bank_name: bankName(bankId), series: rows, alerts }, { is_mock: true });
  }
  function mockCustomerProfile(f = {}) {
    const acc = {};
    db().customer_segments.forEach((r) => {
      if (f.bank_id && r.bank_id !== f.bank_id) return;
      if (f.line && r.line !== f.line) return;
      const k = r.quarter;
      acc[k] = acc[k] || { quarter: k, total: 0, female: 0, by_age: {} };
      acc[k].total += r.policies;
      if (r.gender === "F") acc[k].female += r.policies;
      acc[k].by_age[r.age_band] = (acc[k].by_age[r.age_band] || 0) + r.policies;
    });
    const rows = Object.values(acc).sort((a, b) => a.quarter.localeCompare(b.quarter)).map((q) => ({
      quarter: q.quarter, policies: q.total, female_pct: Math.round((q.female / q.total) * 1000) / 10,
      age_pct: Object.fromEntries(Object.entries(q.by_age).map(([k, v]) => [k, Math.round((v / q.total) * 1000) / 10])),
    }));
    return ok(rows, { is_mock: true, note: "去識別化彙總資料" });
  }

  // ---------------- 投資型標的 ----------------
  function mockFundChanges(f = {}) {
    const latest = db().fund_lineups.reduce((a, r) => (r.last_seen > a ? r.last_seen : a), "");
    const since = f.since || "2026-07-01";
    let rows = db().fund_lineups;
    if (f.product_id) rows = rows.filter((r) => r.product_id === f.product_id);
    const withName = (r) => {
      const p = db().products.find((x) => x.id === r.product_id);
      return { ...r, product_name: p.name, company_name: companyName(p.company_id) };
    };
    return ok({
      added: rows.filter((r) => r.first_seen >= since).map(withName),
      removed: rows.filter((r) => r.last_seen < latest).map(withName),
      by_asset_class: rows.filter((r) => r.last_seen === latest).reduce((a, r) => {
        a[r.asset_class] = (a[r.asset_class] || 0) + 1; return a; }, {}),
    }, { since, as_of: latest });
  }

  // ---------------- 交辦（前端可直接寫） ----------------
  function mockListHandoffs(f = {}) {
    let rows = db().handoffs.slice();
    if (f.to_role) rows = rows.filter((h) => h.to_role === f.to_role);
    if (f.from_role) rows = rows.filter((h) => h.from_role === f.from_role);
    if (f.status) rows = rows.filter((h) => h.status === f.status);
    rows = rows.map((h) => ({ ...h, event_title: (db().events.find((e) => e.id === h.event_id) || {}).title }));
    return ok(rows.sort((a, b) => b.updated_at.localeCompare(a.updated_at)), { total: rows.length });
  }
  function mockCreateHandoff(input) {
    if (!input || !input.event_id || !input.to_role) fail("bad_request", "event_id 與 to_role 必填");
    const t = new Date().toISOString();
    const h = { id: "h_" + Date.now(), from_role: input.from_role, to_role: input.to_role, event_id: input.event_id,
      created_by: input.created_by || null, assignee: null, status: "open", note: input.note || "",
      created_at: t, updated_at: t };
    db().handoffs.push(h);
    return ok(h);
  }
  function mockUpdateHandoff(id, patch) {
    const h = db().handoffs.find((x) => x.id === id) || fail("not_found", "找不到交辦 " + id);
    Object.assign(h, patch, { updated_at: new Date().toISOString() });
    return ok(h);
  }

  // ---------------- AI 報告 ----------------
  function mockListReports(f = {}) {
    let rows = db().ai_reports.slice();
    ["kind", "role", "lang"].forEach((k) => { if (f[k]) rows = rows.filter((r) => r[k] === f[k]); });
    return ok(rows);
  }
  function mockBattleCard(selfId, rivalId) {
    const r = db().ai_reports.find((x) => x.kind === "battle_card" && x.scope_key === selfId + "|" + rivalId);
    if (r) return ok(r);
    return ok({ kind: "battle_card", scope_key: selfId + "|" + rivalId, content_md: "（模擬）尚未產生這組比較卡",
      sources: [], confidence: 0, is_mock: true, generated_at: CONFIG.MOCK_NOW });
  }

  // ---------------- 首頁（每個角色一次拿齊） ----------------
  function battlefields() {
    return Object.keys(LINES).map((line) => {
      const evs = db().events.filter((e) => e.lines.includes(line) && daysAgo(e.published_at) <= 30);
      const red = evs.some((e) => e.importance >= 5 && e.impact_dir === "negative");
      const yellow = evs.some((e) => e.importance >= 4);
      return { line, line_name: LINES[line], event_count_30d: evs.length,
        light: red ? "red" : yellow ? "yellow" : "green" };
    });
  }
  function kpi(label, value, unit, extra) { return { label, value, unit: unit || "", ...extra }; }

  function mockGetHome(role) {
    if (!ROLES.includes(role)) fail("bad_request", "未知角色 " + role);
    const recent = db().events.filter((e) => e.roles.includes(role) && daysAgo(e.published_at) <= 30);
    const highlights = db().events.filter((e) => e.roles.includes(role))
      .sort((a, b) => b.importance - a.importance || b.published_at.localeCompare(a.published_at))
      .slice(0, 5).map(toCard);
    const hand = db().handoffs;
    const kpis = [kpi("近 30 天相關事件", recent.length, "則"),
      kpi("高重要度（≥4）", recent.filter((e) => e.importance >= 4).length, "則")];
    let widgets = {};

    if (role === "pm") {
      kpis.push(kpi("等待精算回覆", hand.filter((h) => h.from_role === "pm" && h.status !== "done").length, "件"));
      widgets = { battlefields: battlefields(),
        product_changes: mockListEvents({ type: ["new_product", "product_change"], limit: 5 }).data,
        regulations: mockListEvents({ type: "regulation", limit: 3 }).data,
        handoffs_sent: mockListHandoffs({ from_role: "pm" }).data };
    } else if (role === "actuary") {
      kpis.push(kpi("待處理交辦", hand.filter((h) => h.to_role === "actuary" && h.status !== "done").length, "件"));
      widgets = { rate_moves: mockListEvents({ type: "rate_change", limit: 5 }).data,
        rate_series: mockListRates({}).data, price_bands: mockPriceBands({}).data,
        inbox: mockListHandoffs({ to_role: "actuary" }).data };
    } else if (role === "marketing") {
      const s = mockSalesSummary({ group_by: ["bank"] });
      kpis.push(kpi("近 3 個月銀保保費", Math.round(s.data.reduce((a, r) => a + r.premium_twd, 0) / 1e8), "億元", { is_mock: true }));
      widgets = { market_stats: db().market_stats,
        sales_by_bank: s.data, sales_by_line: mockSalesSummary({ group_by: ["line"] }).data,
        major_events: mockListEvents({ min_importance: 4, limit: 5 }).data,
        campaigns: mockListEvents({ tag: "campaign", limit: 5 }).data };
    } else if (role === "channel") {
      const alerts = mockListEvents({ type: "sales_alert", sort: "importance" }).data;
      kpis.push(kpi("銷量警示", alerts.length, "則", { is_mock: true }));
      const focus = (alerts.find((a) => a.detail.metric === "premium_share") || alerts.find((a) => a.detail.bank_id) || {}).detail;
      widgets = { alerts, focus_bank_mix: focus ? mockBankMix(focus.bank_id).data : null,
        battle_cards: mockListReports({ kind: "battle_card" }).data,
        customer_profile: mockCustomerProfile({ line: "investment" }).data };
    } else if (role === "investment") {
      const fc = mockFundChanges({}).data;
      kpis.push(kpi("近期新增／下架標的", fc.added.length + fc.removed.length, "檔"));
      widgets = { fund_changes: fc,
        investment_events: mockListEvents({ line: "investment", limit: 5 }).data,
        customer_profile: mockCustomerProfile({ line: "investment" }).data };
    } else if (role === "exec") {
      kpis.push(kpi("紅燈戰場", battlefields().filter((b) => b.light === "red").length, "個"));
      kpis.push(kpi("進行中交辦", hand.filter((h) => h.status !== "done").length, "件"));
      widgets = { battlefields: battlefields(),
        weekly_report: mockListReports({ kind: "weekly", lang: "zh" }).data[0] || null,
        weekly_report_en: mockListReports({ kind: "weekly", lang: "en" }).data[0] || null,
        handoffs: mockListHandoffs({}).data, market_stats: db().market_stats };
    }
    return ok({ role, kpis, highlights, widgets });
  }


  // ---------------- 比較表（F58–F65：js/compare-core.js 的共用函式，網頁、agent、匯出同一份數字） ----------------
  // 讀 real-data.js 的原始商品（REAL_DATA.products）；沒有載入時回 mock_missing
  const core = () => window.CompareCore || fail("core_missing", "找不到 CompareCore，請確認已載入 js/compare-core.js");
  const realProducts = () => ((window.REAL_DATA || {}).products) || fail("mock_missing", "找不到 REAL_DATA（real-data.js）");
  const wrapCore = (f) => { try { return f(); } catch (e) { throw { code: e.code || "bad_request", message: e.message }; } };
  // compareTable(ids, { rule, base, extra, roundingMode, coi }) → 比較表資料（docs/plan-比較表.md 2.1）；coi { age, sex: "m"｜"f" } 保險成本那一列用的年齡、性別（F135，省略＝45 歲男）
  // 條款與說明書的頁碼、逐年解約費率（F68）、文件抓到的各欄位值（F76）：三份靜態 JSON，第一次用到時讀一次；讀不到的格子顯示「條款未載明」
  let docsP = null;
  const getJSON = (u) => fetch(u, { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  let fieldsP = null;
  const compareFields = () => (fieldsP = fieldsP || getJSON("data/compare-fields.json"));
  // productCodes() → { 商品編號: [商品代碼, …] }：搜尋用（F86），沒有代碼的商品不列
  async function mockProductCodes() { const f = (await compareFields()) || {}, C = core(); return ok(Object.fromEntries(realProducts().map((p) => [p.id, C.productCodes(p, f[p.id])]).filter((x) => x[1].length))); }
  // marketStats() → data/market/stats.json（F145）：各公司每月初年度保費等價、全業界每月初年度保費、通路、各公司每年保費收入；計算在 js/market-stats.js
  let statsP = null;
  async function mockMarketStats() { const s = await (statsP = statsP || getJSON("data/market/stats.json")); if (!s) { statsP = null; fail("data_missing", "讀不到市場業績統計"); } return ok(s); }
  // declaredRates() → data/market/declared-rates.json（F147）：各公司官網宣告利率最近 36 個月（含停售商品）；計算在 js/declared-rates.js
  let ratesP = null;
  async function mockDeclaredRates() { const s = await (ratesP = ratesP || getJSON("data/market/declared-rates.json")); if (!s) { ratesP = null; fail("data_missing", "讀不到宣告利率歷史"); } return ok(s); }
  // dividendRealization() → data/market/dividend-realization.json（F147）：各公司官網公布的分紅保單紅利實現率；計算在 js/dividend-realization.js
  let divP = null;
  async function mockDividendRealization() { const s = await (divP = divP || getJSON("data/market/dividend-realization.json")); if (!s) { divP = null; fail("data_missing", "讀不到紅利實現率"); } return ok(s); }
  // fund-links.json（F110）：每張投資型保單可以連結的標的（說明書照抄）；managed-accounts.json（F146）：全委帳戶的平台資料
  const compareDocs = () => (docsP = docsP || Promise.all([getJSON("data/clauses/clauses.json"), getJSON("data/prospectus/prospectus.json"), compareFields(), getJSON("data/prospectus/insinfo-links.json"), getJSON("data/clauses/insinfo.json"), getJSON("data/fund-links.json"), getJSON("data/market/managed-accounts.json"), getJSON("data/tii/tii-status.json")]).then(([clauses, prospectus, fields, registry, registryPdf, funds, managed, tii]) => ({ clauses, prospectus, fields, registry, registryPdf, funds, managed, tii })));
  // compareQuotes() → { 商品編號: { 欄位 key: { doc?, page, excerpt, hl } } }：其他條款欄位的原文段落（F71）。檔案比較大，跟比較表分開讀
  // compare-quotes.json（F76，跟 compare-fields.json 同一次產生）優先；沒有的欄位用 quotes.json，舊 key 對到新 key
  const QUOTE_KEY = { pay: "pay_term", distribution: "payout" };
  async function mockCompareQuotes() {
    const [q, x, m] = await Promise.all([getJSON("data/clauses/quotes.json"), getJSON("data/compare-quotes.json"), getJSON("data/hl-manual.json")]); if (!q && !x) throw new Error("quotes.json");
    const out = {};
    for (const [id, o] of Object.entries(q || {})) out[id] = Object.assign({}, o, ...Object.entries(QUOTE_KEY).filter(([k]) => o && o[k]).map(([k, n]) => ({ [n]: o[k] })));
    for (const [id, o] of Object.entries(x || {})) out[id] = Object.assign({}, out[id], o);
    for (const [id, o] of Object.entries((m && m.quotes) || {})) for (const [k, v] of Object.entries(o)) out[id] = Object.assign({}, out[id], { [k]: Object.assign({}, (out[id] || {})[k], v, v.sub ? { sub: Object.assign({}, ((out[id] || {})[k] || {}).sub, v.sub) } : {}) });   // 人工核對過的螢光筆（F178）蓋過自動算的
    return ok(out);
  }
  // ---------------- 規格定位（F90：js/position-core.js；只有投資型，草稿不存） ----------------
  // 草稿是一般物件，從 positionDraft() 拿，之後整份傳回來；改規格用 patch（格式見 PositionCore.applyPatch）
  const pos = () => window.PositionCore || fail("core_missing", "找不到 PositionCore，請確認已載入 js/position-core.js");
  let marketP = null;
  const posMarket = () => (marketP = marketP || Promise.all([compareFields(), getJSON("data/positioning-fees.json")]).then(([fields, fees]) => {
    if (!fields || !fees) { marketP = null; fail("data_missing", "讀不到規格定位的資料"); }
    realProducts(); return pos().createMarket(pos().marketInputs(window.REAL_DATA, fields, fees));   // 參數跟伺服器（api/_agent/position.js）同一個函式組
  }));
  // avTrial(pid, { premium, currency, r, year }) → 帳戶價值 ÷ 已繳保費的試算（F134，比較表側邊面板）：PositionCore.recordAv，費用表跟規格定位同一份；
  //   規格定位的市場裡沒有這張（不是投資型、或費用表缺）回 { computable: false }
  async function mockAvTrial(pid, sc = {}) { const m = await posMarket(), rec = m.byId.get(pid); return ok(rec ? pos().recordAv(rec, Object.assign({}, sc, { fx: m.fx })) : { computable: false, missing: ["record"] }); }
  // holdCostCurve(pid, { premium, currency, r }) → 商品頁每年持有成本曲線（F160、F163）：PositionCore.recordCost 帶 curve 1～10，riy 的鍵是 "1"～"10"；
  //   預設躉繳 TWD 1,500,000、0% 報酬（跟商品開發分頁一樣）；規格定位的市場裡沒有這張回 { computable: false, missing: ["record"] }
  async function mockHoldCostCurve(pid, sc = {}) { const m = await posMarket(), rec = m.byId.get(pid); return ok(rec ? pos().recordCost(rec, Object.assign({ premium: 1500000, currency: "TWD", r: 0 }, sc, { fx: m.fx, curve: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] })) : { computable: false, missing: ["record"] }); }
  // positionMarket() → 市場概況：系列清單、狀態不明清單、可能要合併的系列、排除的商品
  async function mockPositionMarket() { const m = await posMarket(); return ok({ as_of: m.as_of, companies: m.companies, not_collected: m.unlisted, excluded: m.excluded, unknown_status: m.unknown_status, merge_candidates: m.merge_candidates, series: m.series.map(({ records, ...s }) => s) }); }
  // positionDraft({ id } 以現有商品為起點，或 { type: "VA"｜"VUL"｜"VL" } 空白草稿，{ patch }) → 草稿
  async function mockPositionDraft(o = {}) { const m = await posMarket(); return ok(wrapCore(() => pos().applyPatch(o.id ? pos().draftFrom(m, o.id) : pos().blankDraft(o.type || "VA"), o.patch))); }
  // positionEvaluate(草稿, { premium, currency, filters, age, sum_insured, account_value }) → 費用、各欄位的市場位置、最接近的競品、法規檢核
  async function mockPositionEvaluate(draft, scenario) { const m = await posMarket(); return ok(wrapCore(() => pos().evaluate(m, draft, scenario))); }
  // positionImpact(草稿, patch, scenario) → 改了以後費用、位置、法規、最接近的競品差在哪裡；after_draft 是改完的草稿
  async function mockPositionImpact(draft, patch, scenario) { const m = await posMarket(); return ok(wrapCore(() => { const after = pos().applyPatch(draft, patch); return Object.assign(pos().impact(m, draft, after, scenario), { after_draft: after }); })); }
  // extra：工作台的 agent 讀條款得到的欄位（F72），放在第一組
  async function mockCompareTable(ids = [], o = {}) { const docs = await compareDocs(); return ok(wrapCore(() => core().withExtra(core().build(realProducts(), ids, { meta: (window.REAL_DATA || {}).meta, rule: o.rule, base: o.base, docs, roundingMode: o.roundingMode, min: o.min, coi: o.coi }), o.extra))); }   // min：商品資料庫的精算匯出勾 1 張也能建表（F153）
  // compareDraftTable(ids, drafts, { rule, roundingMode, coi }) → 原版＋草案的比較表（F127）。ids 是網址上的編號（含 draft:<草案 id>）；drafts 是這台瀏覽器存的草案 { 草案 id: 草案 }
  //   （js/position-drafts.js 的格式）。原版＝草案的 base_id，排最左；讀不到的草案那一欄寫「此草案未儲存於本機，請匯入草稿檔」。草案只在這張表上，不進市場計算
  async function mockCompareDraftTable(ids = [], drafts = {}, o = {}) {
    const D = window.PositionDrafts || fail("core_missing", "找不到 PositionDrafts，請確認已載入 js/position-drafts.js"), { real, drafts: dids } = D.splitIds(ids), [docs, m] = await Promise.all([compareDocs(), posMarket()]);
    const recs = dids.map((id) => drafts[id]).filter(Boolean), baseId = (recs.find((d) => d.base_id && real.includes(d.base_id)) || recs.find((d) => d.base_id) || {}).base_id || real[0];
    if (!baseId) throw { code: "bad_request", message: "比較表要有原版商品" };
    const list = [baseId].concat(real.filter((x) => x !== baseId));
    const t = wrapCore(() => core().withExtra(core().build(realProducts(), list, { meta: (window.REAL_DATA || {}).meta, rule: o.rule, base: baseId, docs, roundingMode: o.roundingMode, min: 1, keepSame: true, coi: o.coi }), o.extra));
    const cols = dids.map((id) => { const rec = drafts[id]; if (!rec) return { id: D.DRAFT_ID + id, lost: true }; if (rec.base_id !== baseId) return { id: D.DRAFT_ID + id, rec, lost: true };
      try { const base = pos().draftFrom(m, rec.base_id); return { id: D.DRAFT_ID + id, rec, base, after: pos().applyPatch(base, rec.patch) }; } catch (e) { return { id: D.DRAFT_ID + id, rec, lost: true }; } });
    const own = Object.fromEntries(list.filter((id) => m.byId.has(id)).map((id) => [id, pos().draftFrom(m, id)]));
    return ok(D.addColumns(t, baseId, cols, { PC: pos(), CC: core(), fx: m.fx, drafts: own, roundingMode: o.roundingMode }));
  }
  // fundsTable(ids, { policy, base, roundingMode }) → 一張保單的標的比較表（F112）：只回這張保單的標的；ids 省略＝全部（≤ 10 檔時）。
  // 不帶 policy 的舊用法（模擬標的 T01–T16）停用（F113）
  async function mockFundsTable(ids, o = {}) {
    if (!o.policy) throw { code: "bad_request", message: "要帶保單編號（policy）" };
    const docs = await compareDocs(); return ok(wrapCore(() => core().buildPolicyFunds(realProducts(), o.policy, ids && ids.length ? ids : null, { docs, base: o.base, roundingMode: o.roundingMode })));
  }
  // policyFunds(pid) → 這張保單的標的清單（視窗的勾選清單）：{ policy_id, total, counts, funds:[{ id, name, type, type_name, cur, risk, manager }] }
  async function mockPolicyFunds(pid) { const docs = await compareDocs(); return ok(wrapCore(() => core().policyFunds(realProducts(), pid, { docs }))); }
  // crossFunds(pids) → 跨商品標的比較的勾選清單（F137）：{ policies, funds:[{ id「保單:標的鍵」, name, type, type_name, cur, risk, manager, home, policies }] }；不到 2 張有標的資料回 bad_request
  async function mockCrossFunds(pids) { const docs = await compareDocs(); return ok(wrapCore(() => core().crossFunds(realProducts(), pids, { docs }))); }
  // crossFundsTable(picks, { policies, roundingMode }) → 跨商品標的比較表（F137）：picks 是「保單:標的鍵」，policies 是比較表上的保單
  async function mockCrossFundsTable(picks, o = {}) { const docs = await compareDocs(); return ok(wrapCore(() => core().buildCrossFunds(realProducts(), o.policies, picks, { docs, roundingMode: o.roundingMode }))); }
  // similarProducts({ base, rule, limit, companies, kind }) → { rule, base_id, ids, total }；kind "funds" 找相似的投資標的（base 必填）
  function mockSimilarProducts(o = {}) { return ok(wrapCore(() => (o.kind === "funds" ? core().similarFunds(o) : core().similar(realProducts(), o)))); }
  // similarAttrs({ kind, base }) → 工作台可以勾的屬性 [{ key, label, value, available }]（F72）
  async function mockSimilarAttrs(o = {}) { const docs = await compareDocs(); return ok(wrapCore(() => core().attrList(realProducts(), Object.assign({}, o, { docs })))); }
  // similarSame({ kind, base, same:[key] }) → 勾選的屬性都跟基準相同的 { base_id, ids, picked, total, text }（F72）
  async function mockSimilarSame(o = {}) { const docs = await compareDocs(); return ok(wrapCore(() => core().sameAs(realProducts(), Object.assign({}, o, { docs })))); }
  // compareExport(table, { title, exported_at, only: [欄位 key]（不給就是全部，F92） }) → R.exportXLSX 用的 sheets（原始數值、逐年、來源、說明）
  function mockCompareExport(table, o = {}) { return ok(wrapCore(() => core().exportSheets(table, Object.assign({ site: new URL(".", location.href).href }, o)))); }
  // actuarialExport(table, { only, exported_at, t, tv }) → 精算用 Excel 的 sheets（封面、商品清單、長表、寬表、代表年齡、宣告利率歷史、IRR、檢查、欄位說明；F149–F151、F170）；actuarialCSV(table, 同上) → 長表 CSV 文字（含 BOM）
  // 觀測站解約金例表 data/insinfo-cv.json（F154，約 0.4 MB）：匯出時才讀；讀不到就沒有例表的列
  let cvP = null;
  const cvTable = () => (cvP = cvP || getJSON("data/insinfo-cv.json"));
  // 宣告利率歷史工作表（F170）：用 declaredRates() 同一份快取；讀不到就沒有這張
  async function mockActuarialExport(table, o = {}) { const cv = await cvTable(), rates = await (ratesP = ratesP || getJSON("data/market/declared-rates.json")).catch(() => null); if (!rates) ratesP = null; return ok(wrapCore(() => core().actuarialSheets(table, Object.assign({ site: new URL(".", location.href).href, cv, rates }, o)))); }
  async function mockActuarialCSV(table, o = {}) { const cv = await cvTable(); return ok(wrapCore(() => core().actuarialCSV(table, Object.assign({ site: new URL(".", location.href).href, cv }, o)))); }
  // compareCatalog() → 比較表挑商品用的清單：{ products:[{id,name,company,company_name,line,line_name,cur,sub,src,is_self}], funds:[] }
  // funds 原本是模擬標的 T01–T16，停用（F113）：一律空陣列（鍵留著，舊程式不會壞）
  function mockCompareCatalog() {
    const C = core();
    return ok({
      products: realProducts().map((p) => ({ id: p.id, name: p.short && p.auto ? p.short : p.name, company: p.co, company_name: C.coName(p.co), line: p.line, line_name: C.LINES[p.line] || p.line, cur: p.cur, sub: p.sub, src: p.src || null, is_self: p.co === "cardif" })),
      funds: [],
    });
  }

  // ---------------- 對外介面 ----------------
  window.API = {
    CONFIG, LINES, ROLES,
    listEvents: route("listEvents", mockListEvents, realListEvents),
    getEvent: route("getEvent", mockGetEvent, (id) => table("events", (q) => q.eq("id", id).single())),
    listProducts: route("listProducts", mockListProducts, (f = {}) => table("products", (q) => {
      if (f.company) q = q.eq("company_id", f.company);
      if (f.line) q = q.eq("line", f.line);
      return q;
    })),
    getProduct: route("getProduct", mockGetProduct, (id) => http("GET", "/products/" + id)),
    diffProduct: route("diffProduct", mockDiffProduct,
      (id, from, to) => http("GET", `/products/${id}/diff?from=${from || ""}&to=${to || ""}`)),
    compare: route("compare", mockCompare, (ids) => http("POST", "/compare", { product_ids: ids })),
    compareTable: route("compareTable", mockCompareTable, null),
    compareDraftTable: route("compareDraftTable", mockCompareDraftTable, null),
    positionMarket: route("positionMarket", mockPositionMarket, null),
    avTrial: route("avTrial", mockAvTrial, null),
    holdCostCurve: route("holdCostCurve", mockHoldCostCurve, null),
    positionDraft: route("positionDraft", mockPositionDraft, null),
    positionEvaluate: route("positionEvaluate", mockPositionEvaluate, null),
    positionImpact: route("positionImpact", mockPositionImpact, null),
    compareQuotes: route("compareQuotes", mockCompareQuotes, null),
    fundsTable: route("fundsTable", mockFundsTable, null),
    policyFunds: route("policyFunds", mockPolicyFunds, null),
    crossFunds: route("crossFunds", mockCrossFunds, null),
    crossFundsTable: route("crossFundsTable", mockCrossFundsTable, null),
    similarProducts: route("similarProducts", mockSimilarProducts, null),
    similarAttrs: route("similarAttrs", mockSimilarAttrs, null),
    similarSame: route("similarSame", mockSimilarSame, null),
    compareCatalog: route("compareCatalog", mockCompareCatalog, null),
    productCodes: route("productCodes", mockProductCodes, null),
    marketStats: route("marketStats", mockMarketStats, null),
    declaredRates: route("declaredRates", mockDeclaredRates, null),
    dividendRealization: route("dividendRealization", mockDividendRealization, null),
    compareExport: route("compareExport", mockCompareExport, null),
    actuarialExport: route("actuarialExport", mockActuarialExport, null),
    actuarialCSV: route("actuarialCSV", mockActuarialCSV, null),
    marketPeers: route("marketPeers", mockMarketPeers,
      (f = {}) => http("GET", `/market/peers?line=${f.line || ""}&product_type=${encodeURIComponent(f.product_type || "")}`)),
    listRates: route("listRates", mockListRates, (f = {}) => http("GET", "/rates?line=" + (f.line || ""))),
    priceBands: route("priceBands", mockPriceBands, (f = {}) => http("GET", "/price-bands?line=" + (f.line || ""))),
    listMarketStats: route("listMarketStats", () => ok(db().market_stats), () => table("market_stats")),
    salesSummary: route("salesSummary", mockSalesSummary, (f = {}) => http("GET",
      `/sales/summary?group_by=${[].concat(f.group_by || ["bank"]).join(",")}&from=${f.from || ""}&to=${f.to || ""}`)),
    salesTrend: route("salesTrend", mockSalesTrend,
      (f = {}) => http("GET", `/sales/trend?bank_id=${f.bank_id || ""}&line=${f.line || ""}`)),
    bankMix: route("bankMix", mockBankMix, (id, m = 6) => http("GET", `/banks/${id}/mix?months=${m}`)),
    customerProfile: route("customerProfile", mockCustomerProfile,
      (f = {}) => http("GET", `/customers/profile?bank_id=${f.bank_id || ""}&line=${f.line || ""}`)),
    fundChanges: route("fundChanges", mockFundChanges, (f = {}) => http("GET", "/funds/changes?since=" + (f.since || ""))),
    listHandoffs: route("listHandoffs", mockListHandoffs, (f = {}) => table("handoffs", (q) => {
      if (f.to_role) q = q.eq("to_role", f.to_role);
      if (f.from_role) q = q.eq("from_role", f.from_role);
      if (f.status) q = q.eq("status", f.status);
      return q.order("updated_at", { ascending: false });
    })),
    createHandoff: route("createHandoff", mockCreateHandoff, async (input) => {
      const { data, error } = await sb().from("handoffs").insert(input).select().single();
      if (error) throw { code: "supabase", message: error.message };
      return ok(data);
    }),
    updateHandoff: route("updateHandoff", mockUpdateHandoff, async (id, patch) => {
      const { data, error } = await sb().from("handoffs").update(patch).eq("id", id).select().single();
      if (error) throw { code: "supabase", message: error.message };
      return ok(data);
    }),
    listReports: route("listReports", mockListReports, (f = {}) => table("ai_reports", (q) => {
      ["kind", "role", "lang"].forEach((k) => { if (f[k]) q = q.eq(k, f[k]); });
      return q.order("created_at", { ascending: false });
    })),
    battleCard: route("battleCard", mockBattleCard, (s, r) => http("GET", `/battle-card?self=${s}&rival=${r}`)),
    getHome: route("getHome", mockGetHome, (role) => http("GET", "/home?role=" + role)),
  };

  // ---------------- AI agent（F43、F51：api/agent.js） ----------------
  // agentInfo()：{ ok, authorized, skills:[{name, description, output}], tools, budget }；連不上回 null
  // agent(input, opts)：input { request, skill?, model? }（skill "similar" 給 input:{ kind, base, same, text } 不給 request，F72）；opts { accessCode, onEvent(ev), signal }；回傳收到的全部事件
  //   事件：{type:"skill"|"step"|"final"|"verify"|"error"}（見 api/agent.js）；HTTP 錯誤 throw { code }
  const AGENT_ENDPOINT = "api/agent";
  // 團隊密碼＋登入 token：登入的人不用團隊密碼（F185）
  const aiHeaders = (code) => { const tk = window.R && window.R.authToken && window.R.authToken(); return Object.assign({ "x-access-code": code || "" }, tk ? { authorization: "Bearer " + tk } : {}); };
  window.API.aiHeaders = aiHeaders;
  window.API.agentInfo = async function (opts = {}) {
    try {
      const r = await fetch(AGENT_ENDPOINT, { headers: aiHeaders(opts.accessCode), cache: "no-store" });
      return r.ok ? await r.json() : null;
    } catch (e) { return null; }
  };
  window.API.agent = async function (input, opts = {}) {
    let res;
    try {
      res = await fetch(AGENT_ENDPOINT, { method: "POST", headers: Object.assign({ "content-type": "application/json" }, aiHeaders(opts.accessCode)), body: JSON.stringify(input), signal: opts.signal });
    } catch (e) { throw { code: opts.signal && opts.signal.aborted ? "cancelled" : "upstream_error" }; }
    if (!res.ok) { const j = await res.json().catch(() => ({})); throw { code: j.error || (res.status === 401 ? "unauthorized" : "upstream_error") }; }
    const reader = res.body.getReader(), dec = new TextDecoder(), events = [];
    let buf = "";
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, i); buf = buf.slice(i + 1);
          if (!line.trim()) continue;
          const ev = JSON.parse(line); events.push(ev);
          if (opts.onEvent) opts.onEvent(ev);
        }
      }
    } catch (e) {
      throw { code: opts.signal && opts.signal.aborted ? "cancelled" : "upstream_error", events };
    }
    return events;
  };

  // ---------------- AI 研究助理（沿用現有的 Vercel api/ai.js，不分 mock／真實） ----------------
  // input：{ messages:[{role, content}], tier, images }；opts：{ accessCode, onText({ text }), signal }
  // 回傳 { data: { text, truncated, provider, model, usage, fallback }, meta }；失敗 throw { code, message, text（已收到的部分文字） }
  const AI_ENDPOINT = "api/ai";
  window.API.chat = async function (input, opts = {}) {
    let res, text = "", stop = null, info = {};
    try {
      res = await fetch(AI_ENDPOINT, { method: "POST", headers: Object.assign({ "content-type": "application/json" }, aiHeaders(opts.accessCode)), body: JSON.stringify(input), signal: opts.signal });
    } catch (e) {
      throw { code: opts.signal && opts.signal.aborted ? "cancelled" : "upstream_error", message: "連不上 AI 伺服器", text };
    }
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      throw { code: j.error || (res.status === 401 ? "unauthorized" : "upstream_error"), message: res.statusText, text };
    }
    // 回傳是 NDJSON 串流：{"t":"片段"} … 最後 {"done":true,"stop":"end_turn"} 或 {"error":"代碼"}
    const reader = res.body.getReader(), dec = new TextDecoder();
    let buf = "";
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, i); buf = buf.slice(i + 1);
          if (!line.trim()) continue;
          const ev = JSON.parse(line);
          if (ev.t) { text += ev.t; if (opts.onText) opts.onText({ text }); }
          else if (ev.error) throw { code: ev.error, message: ev.error, text };
          else if (ev.done) { stop = ev.stop; info = ev; } // 最後一行帶實際用的供應商、模型、token（F42）
        }
      }
    } catch (e) {
      if (opts.signal && opts.signal.aborted) throw { code: "cancelled", message: "已取消", text };
      throw e && e.code ? e : { code: "upstream_error", message: "AI 串流中斷", text };
    }
    if (!stop) throw { code: "upstream_error", message: "AI 回覆不完整", text };
    if (!text.trim()) throw { code: "empty_completion", message: "AI 沒有回覆內容", text };
    return ok({ text, truncated: stop === "max_tokens", provider: info.provider || null, model: info.model || null, usage: info.usage || null, fallback: info.fallback || null });
  };
})();
