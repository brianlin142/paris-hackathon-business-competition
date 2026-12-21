/* js/bank-shelf.js — 銀行架上商品的整理（F148）：資料是 REAL_DATA.shelf（華南、兆豐、永豐，爬蟲）加上 data/market/bank-shelf.js 的六家，
 * 由 js/data-fixes.js 併在一起、對到資料庫商品的寫 pid。市場數據「銀行架上商品」與 agent 的 bank_shelf 工具共用這一份，數字才會一樣。
 * 各家官網列的範圍不同：scope full＝官網列出的清單；featured＝銀行說是精選、不是全部（台新）；partial＝只列一部分（星展，壽險不公開）。
 * 張數只是「官網列出的商品數」，不是銷量或實際可賣的全部商品。
 * 沒有 import／export，瀏覽器與 Node 共用（同 js/dividend-realization.js）。 */
(function (root) {
  "use strict";
  const LINE_NAME = { inv: "投資型", par: "分紅", usd: "利變壽險", mort: "房貸壽險" };
  const LINES = ["inv", "par", "usd", "mort"];
  const CO_NAME = { cardif: "法巴人壽", cathay: "國泰人壽", fubon: "富邦人壽", kgi: "凱基人壽", taiwanlife: "台灣人壽", nanshan: "南山人壽", aia: "友邦人壽",
    chubb: "安達人壽", farglory: "遠雄人壽", firstlife: "第一金人壽", skl: "新光人壽", tcblife: "合作金庫人壽", transglobe: "全球人壽", pru: "保誠人壽",
    allianz: "安聯人壽", yuanta: "元大人壽", taishin: "台新人壽" };
  const live = (b) => (b.items || []).filter((i) => !i.removed);
  const coName = (i) => (i.co && CO_NAME[i.co]) || i.insurer || i.co || "—";
  const SCOPE = { full: "官網列出的清單", featured: "官網只列精選商品", partial: "官網只列一部分" };

  /** 一家銀行的概況 */
  function bankRow(b, shelf, self) {
    const L = live(b), by = {};
    for (const i of L) { const k = i.co || i.insurer; (by[k] = by[k] || { co: i.co || null, name: coName(i), n: 0 }).n++; }
    const lines = Object.fromEntries(LINES.map((l) => [l, L.filter((i) => i.line === l).length]));
    return { id: b.id, name: b.name, scope: b.scope || "full", scope_label: SCOPE[b.scope || "full"], note: b.note || null, as_of: b.as_of || (shelf && shelf.as_of) || null,
      sources: b.sources || null, count: L.length, self: self ? L.filter((i) => i.co === self).length : 0, linked: L.filter((i) => i.pid).length,
      lines, other: L.length - LINES.reduce((n, l) => n + lines[l], 0), companies: Object.values(by).sort((a, c) => c.n - a.n) };
  }

  /** 市場數據的表：每家銀行一列，依張數排；self＝自家公司代碼（法巴 cardif） */
  function marketView(shelf, self) {
    const banks = ((shelf && shelf.banks) || []).map((b) => bankRow(b, shelf, self)).sort((a, c) => c.count - a.count);
    const withSelf = banks.filter((b) => b.self);
    return { banks, total: banks.reduce((n, b) => n + b.count, 0), self, self_banks: withSelf.length, self_items: withSelf.reduce((n, b) => n + b.self, 0),
      as_of: banks.map((b) => b.as_of).filter(Boolean).sort().pop() || null, partial: banks.filter((b) => b.scope !== "full").map((b) => b.name) };
  }

  /** 一家銀行的清單（依保險公司、商品名稱排）；id 可以是 b_esun 或「玉山銀行」「玉山」 */
  function bankView(shelf, id) {
    const b = findBank(shelf, id);
    if (!b) return null;
    const items = live(b).map((i) => ({ insurer: coName(i), co: i.co || null, product: i.product, line: i.line || null, line_name: LINE_NAME[i.line] || null,
      category: i.category || null, currency: i.currency || null, pid: i.pid || null, url: i.url || null, first_seen: i.first_seen || null }))
      .sort((a, c) => a.insurer.localeCompare(c.insurer, "zh-Hant") || a.product.localeCompare(c.product, "zh-Hant"));
    return Object.assign(bankRow(b, shelf), { items });
  }

  function findBank(shelf, id) {
    const bs = (shelf && shelf.banks) || [], s = String(id || "").trim();
    return bs.find((b) => b.id === s || b.name === s) || (s && bs.find((b) => b.name.startsWith(s.replace(/銀行$/, "")))) || null;
  }

  /** 找商品：q＝名稱的一部分；co＝保險公司代碼；line；bank。回 [{ bank, ...item }] */
  function search(shelf, o) {
    o = o || {};
    const q = String(o.q || "").normalize("NFKC").replace(/\s+/g, "");
    const out = [];
    for (const b of (shelf && shelf.banks) || []) {
      if (o.bank && findBank(shelf, o.bank) !== b) continue;
      for (const i of live(b)) {
        if (o.co && i.co !== o.co) continue;
        if (o.line && i.line !== o.line) continue;
        if (o.pid && i.pid !== o.pid) continue;
        if (q && !String(i.product).normalize("NFKC").replace(/\s+/g, "").includes(q)) continue;
        out.push({ bank: b.name, insurer: coName(i), co: i.co || null, product: i.product, line_name: LINE_NAME[i.line] || null, category: i.category || null, currency: i.currency || null, pid: i.pid || null });
      }
    }
    return out;
  }

  /** 某家保險公司在各銀行的上架張數 */
  function companyView(shelf, co) {
    const rows = ((shelf && shelf.banks) || []).map((b) => ({ bank: b.name, scope: b.scope || "full", n: live(b).filter((i) => i.co === co).length })).filter((r) => r.n);
    return { co, name: CO_NAME[co] || co, banks: rows.sort((a, c) => c.n - a.n), total: rows.reduce((n, r) => n + r.n, 0) };
  }

  const api = { marketView, bankView, findBank, search, companyView, LINE_NAME, CO_NAME, SCOPE };
  root.BankShelf = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
