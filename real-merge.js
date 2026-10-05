/* real-merge.js — 把 real-data.js（insurance-intel 匯出的真實資料）併進示範資料集
 * 原則：有真實資料的地方就換掉模擬資料；沒有真實來源的部分保留模擬並標示「模擬」。
 *   商品：投資型商品全部換成各公司官網條款（法巴、國泰、富邦、凱基、台灣人壽）；分紅、房貸壽險、美元利變仍為模擬
 *   情報：加入金管會新聞稿、裁罰、新聞；拿掉與真實資料重疊的模擬情報（投資型新品、費用揭露研議、8 月市場數據）
 *   法規：模擬法規換成保發中心法規異動與函釋
 *   市場：保費收入（保發中心）、公司指標（保險局 7191）、商品供給（條款）取代推算或模擬的圖表
 *   投資標的：還沒有真實來源，清空模擬資料並在頁面上說明
 */
(function () {
  const D = window.RADAR_DATA, X = window.REAL_DATA;
  if (!D || !X) return;
  D.REAL = X;
  D.TODAY = X.meta.today;

  // ---- 公司 ----
  if (!D.COMPANIES.some((c) => c.id === "taiwanlife")) {
    D.COMPANIES.push({ id: "taiwanlife", name: "台灣人壽", full: "台灣人壽保險股份有限公司", type: "金控", group: "中國信託金控",
      channels: [], lines: ["inv"], facts: [], strategy: "資料庫目前收錄台灣人壽的投資型商品條款；通路與策略描述待補。",
      kpi: { fyp: null, growth: null, rank: null, sim: true } });
  }
  const ind = (X.market.companies.indicators || []);
  const growth = ind.find((i) => /保費收入變動率/.test(i.name)), keep = ind.find((i) => /繼續率/.test(i.name));
  D.COMPANIES.forEach((c) => {
    const g = growth && growth.values[c.id];
    c.k7191 = g ? { period: X.market.companies.period, n: growth.n, median: growth.median, growth: g.value, rank: g.rank,
      keep: keep && keep.values[c.id] ? keep.values[c.id].value : null, keepRank: keep && keep.values[c.id] ? keep.values[c.id].rank : null, keepMedian: keep ? keep.median : null } : null;
  });

  // ---- 商品：投資型換成條款資料 ----
  D.PRODUCTS = D.PRODUCTS.filter((p) => p.line !== "inv").concat(X.products);

  // ---- 情報 ----
  const DROP_NEWS = ["N08", "N09", "N16", "N17"]; // 模擬的投資型新品、費用揭露研議、8 月市場數據
  D.NEWS = D.NEWS.filter((n) => !DROP_NEWS.includes(n.id)).concat(X.news);

  // ---- 法規：保留原本的公開資料（G1、G2），模擬的換成保發中心法規 ----
  D.REGS = D.REGS.filter((g) => g.real).concat(X.regs);

  // ---- 投資標的：沒有真實來源 ----
  D.FUNDS = [];

  // ---- 商品機會雷達：引用到已移除資料的構想 ----
  const fl = X.products.filter((p) => p.co === "cardif" && /豐祿/.test(p.name)).map((p) => p.id);
  D.IDEAS = D.IDEAS.filter((g) => g.id !== "J4").map((g) => (g.id === "J2" ? Object.assign({}, g, { similar: fl.slice(0, 2) }) : g));

  // ---- 資料來源 ----
  D.SOURCES = X.sources;
})();
