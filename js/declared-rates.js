/* js/declared-rates.js — 宣告利率歷史的計算（F147）：資料是 data/market/declared-rates.json（scripts/fetch_declared_rates.py 產生，最近 36 個月）。
 * 商品頁「宣告利率歷史」、市場數據「各公司宣告利率」、agent 的 declared_rates 工具共用這一份，數字才會一樣。
 * 資料格式：_meta.months＝月份清單；companies[co].products[鍵] = { name, code, kind, cur, status, status_from, last, declaring, v:[對齊 months 的值] }。
 * 沒有 import／export，瀏覽器與 Node 共用（同 js/market-stats.js）。 */
(function (root) {
  "use strict";
  const CO_NAME = { cardif: "法巴人壽", cathay: "國泰人壽", fubon: "富邦人壽", kgi: "凱基人壽", taiwanlife: "台灣人壽", nanshan: "南山人壽", aia: "友邦人壽",
    chubb: "安達人壽", farglory: "遠雄人壽", firstlife: "第一金人壽", skl: "新光人壽", tcblife: "合作金庫人壽", transglobe: "全球人壽", pru: "保誠人壽",
    allianz: "安聯人壽", yuanta: "元大人壽", taishin: "台新人壽" };
  const CUR_NAME = { USD: "美元", TWD: "新臺幣", AUD: "澳幣", CNY: "人民幣", JPY: "日圓", EUR: "歐元", GBP: "英鎊", NZD: "紐幣", CAD: "加幣", HKD: "港幣", ZAR: "南非幣", FX: "外幣（幣別未載明）" };

  /** 比對用的兩層鍵（同 scripts/fetch_declared_rates.py 的 keys）：去公司名、「(第N次部分變更)」、括號、破折號、空白；第二層再去「增額」、「壽險」當「保險」 */
  function keys(name) {
    let s = String(name || "").normalize("NFKC");
    s = s.replace(/[(（]第[0-9一二三四五六七八九十]+次部分變更[)）]/g, "").replace(/【[^】]*】|\[[^\]]*\]/g, "");
    s = s.replace(/\((?:險別代號|代碼)?[:：]?(?=[^)]*[A-Z])[A-Z0-9／/_\-、 ]+\)$/, "").replace(/\s+/g, "");   // 尾端的險種代碼（要有英文字母；「(104)」是商品名的一部分）
    s = s.replace(/^(英屬百慕達商|法商|新加坡商)?.{0,8}?人壽(保險股份有限公司)?/, "");
    const k1 = s.replace(/[()（）\[\]【】\-－—–_\s、,，]/g, "");
    return [k1, k1.replace(/增額/g, "").replace(/壽險/g, "保險")];
  }
  const median = (xs) => {
    const a = xs.filter((x) => typeof x === "number").sort((x, y) => x - y), n = a.length;
    return !n ? null : Math.round((n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2) * 10000) / 10000;
  };
  const lastIdx = (v) => { for (let i = v.length - 1; i >= 0; i--) if (v[i] != null) return i; return -1; };

  /** 網站商品（公司代碼＋名稱）對到宣告利率資料的哪一張；同名多張時優先「現售」、再優先最新月還在宣告的。對不到回 null */
  function find(data, co, name) {
    const c = data && data.companies && data.companies[co];
    if (!c || !name) return null;
    const [a, b] = keys(name), list = Object.entries(c.products);
    for (const lvl of [0, 1]) {
      const want = lvl ? b : a;
      const hit = list.filter(([, p]) => keys(p.name)[lvl] === want);
      if (hit.length) {
        hit.sort(([, x], [, y]) => (y.status === "現售") - (x.status === "現售") || (y.declaring === true) - (x.declaring === true));
        return { key: hit[0][0], p: hit[0][1], loose: lvl === 1, n: hit.length };
      }
    }
    return null;
  }

  /** 一張商品的歷史：最新值、36 個月最高最低、調整次數與每次調整 */
  function view(data, co, key, p) {
    const months = data._meta.months, v = p.v, li = lastIdx(v);
    const changes = [];
    let prev = null, prevM = null;
    v.forEach((x, i) => { if (x == null) return; if (prev != null && x !== prev) changes.push({ month: months[i], from: prev, to: x, from_month: prevM }); prev = x; prevM = months[i]; });
    const nums = v.filter((x) => x != null), first = v.findIndex((x) => x != null);
    const c = data.companies[co];
    return {
      co, company: CO_NAME[co] || c.name, key, name: p.name, code: p.code || null, kind: p.kind || null, cur: p.cur || null, cur_name: CUR_NAME[p.cur] || p.cur || null,
      status: p.status || null, status_from: p.status_from || null, sale: p.sale || null, declaring: !!p.declaring,
      months, values: v, latest: li >= 0 ? v[li] : null, latest_month: li >= 0 ? months[li] : null, first_month: first >= 0 ? months[first] : null,
      min: nums.length ? Math.min(...nums) : null, max: nums.length ? Math.max(...nums) : null, months_with_value: nums.length, changes,
      bonus: p.bonus || null, source: c.source || null,
    };
  }
  /** 網站商品的宣告利率歷史（商品頁用）：對不到回 null */
  function productView(data, co, name) {
    const f = find(data, co, name);
    return f ? Object.assign(view(data, co, f.key, f.p), { matched_loose: f.loose }) : null;
  }

  /** 某家公司：各幣別每月中位數（只算利變商品，不含貨幣帳戶）、現售／停售張數、最新月調升／調降張數 */
  function companyView(data, co) {
    const c = data && data.companies && data.companies[co];
    if (!c) return null;
    const months = data._meta.months, n = months.length, ps = Object.values(c.products).filter((p) => p.kind !== "貨幣帳戶");
    const byCur = {};
    ps.forEach((p) => { (byCur[p.cur || "TWD"] = byCur[p.cur || "TWD"] || []).push(p); });
    const series = Object.entries(byCur).map(([cur, g]) => { const gc = g.filter((p) => p.status === "現售"); return { cur, cur_name: CUR_NAME[cur] || cur, products: g.length,
      med: months.map((_, i) => median(g.map((p) => p.v[i]))), n: months.map((_, i) => g.filter((p) => p.v[i] != null).length),
      med_current: months.map((_, i) => median(gc.map((p) => p.v[i]))), n_current: months.map((_, i) => gc.filter((p) => p.v[i] != null).length) }; })
      .sort((x, y) => y.products - x.products);
    const moves = { up: 0, down: 0, same: 0 };
    ps.forEach((p) => { const a = p.v[n - 2], b = p.v[n - 1]; if (a == null || b == null) return; moves[b > a ? "up" : b < a ? "down" : "same"]++; });
    return {
      co, name: CO_NAME[co] || c.name, months, latest: c.latest, series,
      count: { all: ps.length, current: ps.filter((p) => p.status === "現售").length, stopped: ps.filter((p) => p.status === "停售").length,
        unknown: ps.filter((p) => !p.status).length, declaring: ps.filter((p) => p.declaring).length, money: Object.keys(c.products).length - ps.length },
      moves, source: c.source,
    };
  }

  /** 全市場某幣別：各公司每月中位數（市場數據頁的折線圖）與最新月分布；最新月宣告張數少於 minN 的公司不列（中位數不穩） */
  function marketView(data, cur = "USD", minN = 5) {
    if (!data || !data.companies) return null;
    const months = data._meta.months, n = months.length;
    const rows = Object.keys(data.companies).map((co) => {
      const cv = companyView(data, co), s = cv && cv.series.find((x) => x.cur === cur);
      if (!s) return null;
      const latestVals = Object.values(data.companies[co].products).filter((p) => p.kind !== "貨幣帳戶" && p.cur === cur && p.v[n - 1] != null).map((p) => p.v[n - 1]);
      return { co, name: cv.name, med: s.med, n: s.n, latest: s.med[n - 1], latest_n: s.n[n - 1], med_current: s.med_current, latest_current: s.med_current[n - 1],
        latest_current_n: s.n_current[n - 1], min: latestVals.length ? Math.min(...latestVals) : null,
        max: latestVals.length ? Math.max(...latestVals) : null, count: cv.count, moves: cv.moves, source: cv.source };
    }).filter((r) => r && r.latest_n >= minN).sort((a, b) => b.latest - a.latest);
    const all = [], curr = [];
    Object.values(data.companies).forEach((c) => Object.values(c.products).forEach((p) => {
      if (p.kind === "貨幣帳戶" || p.cur !== cur || p.v[n - 1] == null) return;
      all.push(p.v[n - 1]);
      if (p.status === "現售") curr.push(p.v[n - 1]);
    }));
    return { cur, cur_name: CUR_NAME[cur] || cur, months, latest_month: months[n - 1], companies: rows, market_med: median(all), market_n: all.length,
      market_med_current: median(curr), market_n_current: curr.length, market_max: all.length ? Math.max(...all) : null, min_n: minN };
  }

  /** 搜尋商品（小助手用）：q 比對名稱或代碼，co、status（現售／停售）、cur、kind 篩選 */
  function search(data, { q, co, status, cur, kind, declaring } = {}) {
    if (!data || !data.companies) return [];
    const nq = q ? keys(q)[0] : null, out = [];
    for (const [c, x] of Object.entries(data.companies)) {
      if (co && c !== co) continue;
      for (const [k, p] of Object.entries(x.products)) {
        if (status && p.status !== status) continue;
        if (cur && p.cur !== cur) continue;
        if (kind && p.kind !== kind) continue;
        if (declaring != null && !!p.declaring !== declaring) continue;
        if (nq && !(keys(p.name)[0].includes(nq) || String(p.code || "").toUpperCase() === String(q).toUpperCase())) continue;
        out.push({ co: c, key: k, p });
      }
    }
    return out;
  }

  const api = { keys, find, view, productView, companyView, marketView, search, median, CO_NAME, CUR_NAME };
  root.DeclaredRates = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
