/* js/dividend-realization.js — 分紅保單紅利實現率的計算（F147）：資料是 data/market/dividend-realization.json（scripts/fetch_dividend_realization.py 產生）。
 * 商品頁「紅利實現率」、市場數據「分紅保單紅利實現率」、agent 的 dividend_realization 工具共用這一份，數字才會一樣。
 * 資料格式：companies[co].products[鍵] = { name, code?, cur, status?, pid?, book?, url?, latest?, notes?, note?,
 *   sale?（原文的銷售期間或適用對象）, status_from?（"官網"｜"保發中心"）, years: { 宣告年(西元): { label（原文年度）, annual?, terminal?, kinds?, distributable?, ratio?, applies?, declared?, grid?, url? } } }；
 *   main?（annual 取自 kinds 的哪一種）; annual／terminal／kinds[種類] = { text（原文）, rate? } 或格子表 { min, max, rate?, n, cells[], other? }。
 * 依法規，紅利實現率不能當作未來紅利的保證，也不得拿來比較公司或商品優劣：這裡只並列，不排名、不標有利不利。
 * 沒有 import／export，瀏覽器與 Node 共用（同 js/declared-rates.js）。 */
(function (root) {
  "use strict";
  const CO_NAME = { cardif: "法巴人壽", cathay: "國泰人壽", fubon: "富邦人壽", kgi: "凱基人壽", taiwanlife: "台灣人壽", nanshan: "南山人壽", aia: "友邦人壽",
    chubb: "安達人壽", farglory: "遠雄人壽", firstlife: "第一金人壽", skl: "新光人壽", tcblife: "合作金庫人壽", transglobe: "全球人壽", pru: "保誠人壽",
    allianz: "安聯人壽", yuanta: "元大人壽", taishin: "台新人壽" };
  const ORDER = Object.keys(CO_NAME);   // 固定的公司順序（不依數字排序）
  const CUR_NAME = { USD: "美元", TWD: "新臺幣", AUD: "澳幣", CNY: "人民幣", FX: "外幣（幣別未載明）" };

  /** 比對用的兩層鍵（同 js/declared-rates.js、scripts/fetch_declared_rates.py 的 keys） */
  function keys(name) {
    let s = String(name || "").normalize("NFKC");
    s = s.replace(/[(（]第[0-9一二三四五六七八九十]+次部分變更[)）]/g, "").replace(/【[^】]*】|\[[^\]]*\]/g, "");
    s = s.replace(/\((?:險別代號|代碼)?[:：]?(?=[^)]*[A-Z])[A-Z0-9／/_\-、 ]+\)$/, "").replace(/\s+/g, "");
    s = s.replace(/^(英屬百慕達商|法商|新加坡商)?.{0,8}?人壽(保險股份有限公司)?/, "");
    const k1 = s.replace(/[()（）\[\]【】\-－—–_\s、,，]/g, "");
    return [k1, k1.replace(/增額/g, "").replace(/壽險/g, "保險")];
  }

  /** 一種紅利一年的值 → { text, rate, min, max, n }（rate＝單一數字；格子表有 min／max；不適用只有 text） */
  function entry(e) {
    if (!e) return null;
    if (e.cells) return { text: e.min == null ? (e.other || []).join("、") || null : e.min === e.max ? `${e.min}%` : `${e.min}%–${e.max}%`, rate: e.rate ?? null, min: e.min ?? null, max: e.max ?? null, n: e.n, other: e.other || null, grid: true };
    return { text: e.text ?? null, rate: e.rate ?? null, min: e.rate ?? null, max: e.rate ?? null, n: 1, grid: false };
  }
  const val = (e) => (e ? (e.rate != null ? e.rate : e.min) : null);

  /** 一張商品：依宣告年由新到舊 */
  function view(data, co, key, p) {
    const c = data.companies[co];
    const years = Object.keys(p.years || {}).sort((a, b) => b - a).map((decl) => {
      const y = p.years[decl];
      const kinds = y.kinds ? Object.fromEntries(Object.entries(y.kinds).map(([k, v]) => [k, entry(v)])) : null;
      return { decl: +decl, label: y.label || null, annual: entry(y.annual), terminal: entry(y.terminal), kinds, distributable: y.distributable || null, ratio: y.ratio ?? null,
        applies: y.applies || null, declared: y.declared || null, grid: y.grid || null, url: y.url || null, main: y.main || null };
    });
    const withRate = years.filter((y) => val(y.annual) != null);
    return { co, company: CO_NAME[co] || c.name, key, name: p.name, code: p.code || null, cur: p.cur || null, cur_name: CUR_NAME[p.cur] || p.cur || null,
      status: p.status || null, status_from: p.status_from || null, pid: p.pid || null, book: p.book || null, url: p.url || null, notes: p.notes || null, note: p.note || null, types: p.types || null, sale: p.sale || null,
      years, latest: withRate[0] || null, n_years: withRate.length, source: c.source || null };
  }

  /** 網站商品對到哪一張：先用 pid（爬蟲依名稱對好的），再用名稱兩層鍵；同名多張時優先有實現率、再優先現售 */
  function find(data, co, name, pid) {
    const c = data && data.companies && data.companies[co];
    if (!c) return null;
    const list = Object.entries(c.products);
    if (pid) { const hit = list.find(([, p]) => p.pid === pid); if (hit) return { key: hit[0], p: hit[1], loose: false }; }
    if (!name) return null;
    const [a, b] = keys(name);
    for (const lvl of [0, 1]) {
      const want = lvl ? b : a;
      const hit = list.filter(([, p]) => keys(p.name)[lvl] === want);
      if (hit.length) {
        hit.sort(([, x], [, y]) => (!!y.latest - !!x.latest) || ((y.status === "現售") - (x.status === "現售")));
        return { key: hit[0][0], p: hit[0][1], loose: lvl === 1 };
      }
    }
    return null;
  }
  /** 網站商品的紅利實現率（商品頁用）：對不到回 null；公司有公布但沒列這張商品，回 { listed: false, company, source } */
  function productView(data, co, name, pid) {
    if (!data || !data.companies) return null;
    const f = find(data, co, name, pid);
    if (f) return Object.assign(view(data, co, f.key, f.p), { listed: true, matched_loose: f.loose });
    const c = data.companies[co];
    if (c) return { listed: false, co, company: CO_NAME[co] || c.name, name, source: c.source || null, not_yet: (c.source && c.source.not_yet) || null };
    const nc = (data._meta.not_covered || {})[co];
    return nc ? { listed: false, co, company: nc.name, name, not_covered: nc } : null;
  }

  /** 一家公司：商品數、有實現率的張數、最新宣告年的分布（低於／等於／高於 100% 各幾張）與範圍 */
  function companyView(data, co) {
    const c = data && data.companies && data.companies[co];
    if (!c) return null;
    const ps = Object.entries(c.products).map(([k, p]) => view(data, co, k, p));
    const latest = ps.reduce((m, p) => (p.latest && p.latest.decl > m ? p.latest.decl : m), 0) || null;
    const inLatest = ps.filter((p) => p.latest && p.latest.decl === latest);
    const lo = inLatest.map((p) => p.latest.annual.min), hi = inLatest.map((p) => p.latest.annual.max);
    const dist = { below: 0, at: 0, above: 0, mixed: 0 };
    inLatest.forEach((p) => { const a = p.latest.annual; if (a.max < 100) dist.below++; else if (a.min > 100) dist.above++; else if (a.min === 100 && a.max === 100) dist.at++; else dist.mixed++; });
    const years = [...new Set(ps.flatMap((p) => p.years.filter((y) => val(y.annual) != null).map((y) => y.decl)))].sort((a, b) => b - a);
    return { co, name: CO_NAME[co] || c.name, products: ps.length, with_rate: ps.filter((p) => p.latest).length, latest,
      latest_n: inLatest.length, min: lo.length ? Math.min(...lo) : null, max: hi.length ? Math.max(...hi) : null, dist, years,
      current: ps.filter((p) => p.status === "現售").length, not_yet: ps.filter((p) => !p.latest).length, source: c.source || null, list: ps };
  }

  /** 全市場：各公司一列（固定順序，不依數字排序）＋沒有分紅保單或沒收錄的公司 */
  function marketView(data) {
    if (!data || !data.companies) return null;
    const rows = ORDER.filter((co) => data.companies[co]).map((co) => companyView(data, co)).map(({ list, ...r }) => r);
    Object.keys(data.companies).filter((co) => !ORDER.includes(co)).forEach((co) => { const { list, ...r } = companyView(data, co); rows.push(r); });
    const nc = Object.entries(data._meta.not_covered || {}).map(([co, x]) => ({ co, name: x.name, label: x.label || "沒有分紅保單", reason: x.reason, url: x.url || null }));
    return { companies: rows, not_covered: nc, built: data._meta.built, products: rows.reduce((s, r) => s + r.products, 0), with_rate: rows.reduce((s, r) => s + r.with_rate, 0),
      latest: rows.reduce((m, r) => (r.latest > m ? r.latest : m), 0) || null };
  }

  /** 搜尋商品（小助手用）：q 比對名稱或代碼，co、status（現售／停售）、cur 篩選；rated＝只要有實現率的 */
  function search(data, { q, co, status, cur, rated } = {}) {
    if (!data || !data.companies) return [];
    const nq = q ? keys(q)[0] : null, uq = String(q || "").toUpperCase().replace(/\s/g, ""), out = [];
    for (const c of [...ORDER, ...Object.keys(data.companies).filter((x) => !ORDER.includes(x))]) {
      const x = data.companies[c];
      if (!x || (co && c !== co)) continue;
      for (const [k, p] of Object.entries(x.products)) {
        if (status && p.status !== status) continue;
        if (cur && p.cur !== cur) continue;
        if (rated && !p.latest) continue;
        if (nq && !(keys(p.name)[0].includes(nq) || String(p.code || "").toUpperCase().split("/").includes(uq) || String(p.code || "").toUpperCase() === uq)) continue;
        out.push({ co: c, key: k, p });
      }
    }
    return out;
  }

  const api = { keys, entry, val, view, find, productView, companyView, marketView, search, CO_NAME, CUR_NAME, ORDER };
  root.DividendRealization = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
