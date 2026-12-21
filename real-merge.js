/* real-merge.js — 把 real-data.js（insurance-intel 爬蟲匯出的真實資料）併進網站資料集
 * 原則：網站只顯示真實資料。data.js 裡的模擬商品、模擬新聞、模擬數字一律拿掉，沒有真實來源的地方留空並說明。
 *   商品：投資型（各公司官網條款）＋分紅、房貸壽險、利變壽險（銀行官網上架清單，利變壽險帶入官網宣告利率）
 *   情報：金管會新聞稿／裁罰／草案、新聞 RSS、銀行上架異動、宣告利率調整、新核准商品（都由爬蟲產生）
 *         ＋ data.js 裡附原文連結的公開報導
 *   法規：保發中心法規異動與函釋、金管會法規草案預告
 *   市場：保費收入（保發中心）、公司指標（保險局 7191）、商品供給（條款）、外幣保單占比（金管會新聞稿附件）
 *   宣告利率：國泰、保誠、凱基、台灣人壽、南山官網，看各公司分布與中位數
 *   投資標的：還沒有真實來源，清空
 * real-data.js 由 insurance-intel 的 scripts/update_radar.py 定期產生，請不要手動修改。
 */
(function () {
  const D = window.RADAR_DATA, X = window.REAL_DATA;
  if (!D || !X) return;
  D.REAL = X;
  D.TODAY = X.meta.today;

  // ---- 公司：銀行上架清單裡出現、原本沒有的公司 ----
  const addCo = (id, name, full, group, type) => {
    if (D.COMPANIES.some((c) => c.id === id)) return;
    D.COMPANIES.push({ id, name, full, type, group, channels: [], lines: [], facts: [], strategy: "", kpi: { fyp: null, growth: null, rank: null, sim: true } });
  };
  addCo("taiwanlife", "台灣人壽", "台灣人壽保險股份有限公司", "中國信託金控", "金控");
  addCo("skl", "新光人壽", "新光人壽保險股份有限公司", "台新新光金控", "金控");
  addCo("transglobe", "全球人壽", "全球人壽保險股份有限公司", "—", "本土");
  addCo("tcblife", "合作金庫人壽", "合作金庫人壽保險股份有限公司", "合作金庫金控", "金控");
  addCo("farglory", "遠雄人壽", "遠雄人壽保險事業股份有限公司", "遠雄集團", "本土");
  const ind = (X.market.companies.indicators || []);
  const growth = ind.find((i) => /保費收入變動率/.test(i.name)), keep = ind.find((i) => /繼續率/.test(i.name));
  D.COMPANIES.forEach((c) => {
    if (c.kpi && c.kpi.sim) c.kpi = { fyp: null, growth: null, rank: null, sim: true };   // 模擬的初年度保費、排名不顯示
    if (!c.facts.every((f) => f.url)) c.facts = c.facts.filter((f) => f.url);
    const g = growth && growth.values[c.id];
    c.k7191 = g ? { period: X.market.companies.period, n: growth.n, median: growth.median, growth: g.value, rank: g.rank,
      keep: keep && keep.values[c.id] ? keep.values[c.id].value : null, keepRank: keep && keep.values[c.id] ? keep.values[c.id].rank : null, keepMedian: keep ? keep.median : null } : null;
  });

  // ---- 商品：全部換成真實資料 ----
  D.PRODUCTS = X.products;
  // 公司的主力險種、通路依資料庫實際收錄的商品；沒有出處的策略描述不顯示（法巴自家的策略出自公開報導 N20）
  D.COMPANIES.forEach((c) => {
    const ps = D.PRODUCTS.filter((p) => p.co === c.id);
    c.lines = [...new Set(ps.map((p) => p.line))];
    c.channels = ps.some((p) => p.shelf || (p.banks || []).length) ? ["銀行"] : [];   // 投資型商品對到銀行架上清單也算（F148）
    if (c.id !== "cardif") c.strategy = "";
  });

  // ---- 情報：只留附原文連結的公開報導＋爬蟲產生的情報 ----
  const news = D.NEWS.filter((n) => n.real && n.url).concat(X.news).sort((a, b) => (a.d < b.d ? 1 : -1));
  // 「立即抓取最新情報」的示範：最新 3 則先放進待分析匣，按鈕後才交給 AI 分析並出現在列表
  D.INBOX = news.filter((n) => n.auto).slice(0, 3).map((n) => ({ id: n.id, d: n.d, t: n.t, src: n.src, url: n.url, body: n.sum.join("\n"), item: n }));
  const held = new Set(D.INBOX.map((x) => x.id));
  D.NEWS = news.filter((n) => !held.has(n.id));

  // ---- 法規：保留原本的公開資料（G1、G2），模擬的換成保發中心法規與金管會草案 ----
  D.REGS = D.REGS.filter((g) => g.real).concat(X.regs);

  // ---- 宣告利率：看各公司的分布與中位數趨勢，不挑代表商品（挑最高的一張會有選擇偏誤） ----
  if (X.rates && X.rates.series && X.rates.series.length) {
    D.RATE_MONTHS = X.rates.months;
    D.RATES = X.rates.series.map((s) => ({ co: s.co, label: s.label, n: s.n, v: s.v }));
    D.RATES_REAL = X.rates;
  } else { D.RATES = []; D.RATES_REAL = null; }

  // ---- 市場：模擬的戰場月保費、市占、幣別結構拿掉；幣別結構改用金管會公布的外幣保單占比 ----
  const fx = X.market.fx_share;
  D.MARKET = { channel: D.MARKET.channel, fx: fx || null };

  // ---- 投資標的：沒有真實來源 ----
  D.FUNDS = [];

  // ---- 商品機會雷達：構想本身是提案（不是事實），依據與類似商品改成引用真實資料 ----
  const ids = (f, k = 3) => D.PRODUCTS.filter(f).slice(0, k).map((p) => p.id);
  const cnt = (f) => D.PRODUCTS.filter(f).length;
  const mortCos = [...new Set(D.PRODUCTS.filter((p) => p.line === "mort" && p.co !== "cardif").map((p) => p.co))];
  const parCos = [...new Set(D.PRODUCTS.filter((p) => p.line === "par" && p.co !== "cardif").map((p) => p.co))];
  const coN = (id) => (D.COMPANIES.find((c) => c.id === id) || {}).name || id;
  const has = (id) => D.NEWS.some((n) => n.id === id);
  const cite = (t, id) => (has(id) ? `${t}（${id}）` : null);
  const rmed = X.rates && X.rates.market;
  D.IDEAS = [
    { id: "J1", t: "房貸守護包：房貸壽險＋健康、傷害附約", lines: ["mort"], score: 80, votes: 0, seg: "首購族、年輕房貸戶", channel: "合作銀行房貸流程＋銀行 App",
      basis: [`銀行上架清單中房貸壽險類共 ${cnt((p) => p.line === "mort")} 張，競品有${mortCos.map(coN).join("、") || "—"}`, cite("法巴已公開評估房貸壽險加掛健康、傷害附約", "N20")].filter(Boolean),
      similar: ids((p) => p.line === "mort" && p.co !== "cardif"), risk: ["附約核保增加銀行端作業", "房貸壽險不得與貸款核准綁定，銷售話術需清楚"], fit: "對應法巴主軸三：房貸壽險。" },
    { id: "J2", t: "高資產傳承方案：豐祿人生＋保險金信託", lines: ["inv"], score: 76, votes: 0, seg: "高資產、傳承需求", channel: "銀行私人銀行部門",
      basis: [cite("法巴已取得財富管理業務資格", "N19"), `銀行上架清單中標「高資產客戶限定」的競品 ${cnt((p) => /高資產/.test(p.name))} 張`].filter(Boolean),
      similar: ids((p) => p.co === "cardif" && /豐祿/.test(p.name), 2).concat(ids((p) => /高資產/.test(p.name), 2)), risk: ["信託合作銀行需另行洽談", "門檻高、件數少"], fit: "對應主軸一：投資型富裕客群。" },
    { id: "J3", t: "退休提領型美元分紅保單：低保證、透明分紅說明", lines: ["par", "usd"], score: 72, votes: 0, seg: "50–65 歲退休族", channel: "銀行理專",
      basis: [`銀行上架的分紅保單共 ${cnt((p) => p.line === "par")} 張，競品來自${parCos.map(coN).join("、")}`, cite("年金險上半年新契約年增 111.6%", "N18"), rmed ? `美元利變商品宣告利率市場中位數 ${rmed.med}%（${rmed.n} 張），分紅商品需與之比較` : null].filter(Boolean),
      similar: ids((p) => p.line === "par" && p.co !== "cardif"), risk: ["分紅非保證，需透明溝通", "與既有分紅商品正面競爭"], fit: "對應主軸二：分紅保單差異化。" },
  ];

  // ---- 資料來源 ----
  D.SOURCES = X.sources;
})();
