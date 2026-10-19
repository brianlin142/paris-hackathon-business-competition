/* views-market.js — E 市場數據、H 競爭公司 */
(function () {
  const T = (s, vars) => window.I18N.t(s, vars); // 介面文字翻譯（js/i18n.js）；這個檔案的 t 常被當區域變數，所以用 T
  const R = window.R, D = R.D, esc = R.esc, M = D.MARKET;

  const X = R.REAL ? R.REAL.market : null;
  const dem = X && X.demand, sup = X && X.supply, com = X && X.companies;
  const LINES5 = ["個人壽險", "個人年金", "個人健康", "個人傷害", "團體保險"];
  const peerCos = () => D.COMPANIES.filter((c) => c.k7191);
  // 公司近況（規則整理，全部來自真實資料）：商品結構、銀行上架、宣告利率、公司指標、近期情報
  const coBrief = (c, prods) => {
    const by = Object.keys(D.LINES).map((l) => [l, prods.filter((p) => p.line === l).length]).filter((x) => x[1]);
    const banks = [...new Set(prods.flatMap((p) => p.banks || []))];
    const rd = D.RATES_REAL && D.RATES_REAL.dist.find((d) => d.co === c.id);
    const fresh = prods.filter((p) => p.status === "新上市").length;
    return [c.self && c.strategy ? c.strategy : "",
      by.length ? `資料庫收錄 ${prods.length} 張商品（${by.map(([l, n]) => `${D.LINES[l].name} ${n}`).join("、")}）${fresh ? `，近 90 天新核准 ${fresh} 張` : ""}。` : "",
      banks.length ? `在 ${banks.join("、")}有商品上架。` : "",
      rd ? `${D.RATES_REAL.latest} 美元利變宣告利率中位數 ${rd.med.toFixed(2)}%（${rd.n} 張）。` : "",
      c.k7191 ? `${c.k7191.period} 保費收入變動率 ${c.k7191.growth > 0 ? "+" : ""}${c.k7191.growth}%（第 ${c.k7191.rank}／${c.k7191.n} 名）。` : ""].filter(Boolean).join("");
  };
  const srcLink = (name, url) => `${esc(name)}${url ? ` <a href="${esc(url)}" target="_blank" rel="noopener noreferrer">↗</a>` : ""}`;
  const upd = (s) => (s && s.fetched_at ? s.fetched_at.slice(0, 10) : "—");
  const yi = (v) => R.fmt(v, 0); // 億元
  const sgn = (v, d = 1) => `${v > 0 ? "+" : ""}${R.fmt(v, d)}`;

  // ---------- 市場數據的每個項目：卡片（名稱、大數字、一句說明）＋單一圖表頁（圖、規則整理、來源）＋匯出 ----------
  // 依重要性排序；新增項目時在這裡加一筆
  const ITEMS = () => {
    if (!X) return [];
    const ytd = dem.ytd, tot = ytd.find((x) => x.line === "合計"), ann = dem.annual.filter((a) => a.year >= 2014), lastA = ann[ann.length - 1], peakA = ann.reduce((m, a) => (a.total > m.total ? a : m), ann[0]);
    const mo = dem.monthly[dem.monthly.length - 1], ch = D.MARKET.channel, chL = ch[ch.length - 1], chP = ch[ch.length - 2], fx = D.MARKET.fx;
    const self = R.co("cardif"), sk = self && self.k7191, ps = peerCos();
    const supSelf = sup.companies.find((c) => c.co === "cardif"), supTop = sup.companies.slice().sort((a, b) => b.on_sale - a.on_sale);
    const demSrc = { src: srcLink(dem.source.name, dem.source.url), upd: upd(dem.source) };
    const list = [
      { id: "income", title: "人身保險業保費收入", big: `${yi(tot.this)} 億`, sub: `${dem.ytd_label}，比去年同期 ${sgn(tot.growth)}%`, chartTitle: `${dem.ytd_label}各險種保費收入（億元）`,
        note: dem.conclusions[1] || "", ...demSrc,
        draw: (el) => R.hbar(el, ytd.filter((x) => x.line !== "合計").map((x) => ({ label: x.line, value: x.this, color: "var(--accent)", note: `年增 ${x.growth}%・占比 ${x.share}%` })), { unit: " 億", fmt: (x) => R.fmt(x) }),
        sheets: () => [{ name: "各險種保費收入", rows: [["險種", "今年（億）", "去年同期（億）", "年增%", "占比%"], ...ytd.map((x) => [x.line, x.this, x.last, x.growth, x.share])] }] },
      { id: "channel", title: "通路結構", big: `銀行 ${R.fmt(chL.bank, 1)}%`, sub: `${chL.p}銀行通路占新契約保費，${chP ? `${chP.p}是 ${R.fmt(chP.bank, 1)}%` : ""}`, chartTitle: "通路結構（新契約保費占比）",
        note: `${chL.p}業務員通路占比升到 ${chL.agent}%，銀行通路從 ${chP.bank}% 降至 ${chL.bank}%。法巴以銀行通路為主，需要留意銀行端貨架被業務員型公司的商品擠壓。`, src: "聯合報（壽險公會統計）", upd: "2026-07-17",
        draw: (el) => R.stack100(el, ch.map((c) => ({ label: c.p, parts: { agent: c.agent, bank: c.bank, broker: c.broker } })), [{ k: "agent", name: "業務員", color: "var(--s1)" }, { k: "bank", name: "銀行", color: "var(--s2)" }, { k: "broker", name: "保經代", color: "var(--s3)" }]),
        sheets: () => [{ name: "通路結構", rows: [["期間", "業務員%", "銀行%", "保經代%"], ...ch.map((c) => [c.p, c.agent, c.bank, c.broker])] }] },
      fx && fx.points.length && (() => { const a = fx.points, b = a[a.length - 1], pv = a[a.length - 2], pk = a.reduce((m, x) => (x.fx > m.fx ? x : m), a[0]);
        return { id: "fx", title: "外幣保單占比", big: `${R.fmt(b.fx, 1)}%`, sub: `${b.p}占新契約保費${pv ? `，去年同期 ${R.fmt(pv.fx, 1)}%` : ""}`, chartTitle: `外幣保單占新契約保費比率（每年 ${b.p.replace(/^\d+ 年 /, "")}累計）`,
          note: `${b.p}外幣保單占新契約保費 ${b.fx}%${pv ? `，去年同期 ${pv.fx}%` : ""}；近 ${a.length} 年最高是 ${pk.p} 的 ${pk.fx}%。`, src: srcLink(`金管會新聞稿「${fx.press}」附件`, fx.url), upd: fx.date,
          draw: (el) => R.stack100(el, a.map((c) => ({ label: String(c.y), parts: { twd: Math.round((100 - c.fx) * 100) / 100, fx: c.fx } })), [{ k: "twd", name: "台幣", color: "var(--s1)" }, { k: "fx", name: "外幣", color: "var(--s2)" }]),
          sheets: () => [{ name: "外幣保單占比", rows: [["期間", "外幣保單占新契約保費%"], ...a.map((c) => [c.p, c.fx])] }] }; })(),
      supSelf && { id: "supply", title: "投資型商品供給", big: `法巴 ${supSelf.on_sale} 張`, sub: `銷售中投資型商品，${sup.companies.length} 家中${supTop[0].co === "cardif" ? "最多" : `排第 ${supTop.findIndex((c) => c.co === "cardif") + 1}`}；近 12 個月新核准 ${supSelf.new_12m} 張`, chartTitle: "投資型商品供給（銷售中，張）",
        note: sup.conclusions[1] || "", src: `各公司官網商品條款（截至 ${esc(sup.as_of)}）`, upd: R.REAL.meta.snapshot_at.slice(0, 10),
        draw: (el) => R.hbar(el, supTop.map((c) => ({ label: R.coName(c.co), value: c.on_sale, self: c.co === "cardif", color: c.co === "cardif" ? "var(--self)" : "var(--line-strong)", note: `近 12 個月新核准 ${c.new_12m} 張（${c.new_families_12m} 個系列）・外幣 ${c.foreign} 張`, click: () => R.openCompany(c.co) })), { unit: " 張", fmt: (x) => R.fmt(x) }),
        sheets: () => [{ name: "投資型商品供給", rows: [["公司", "銷售中", "系列數", "外幣", "近12月新核准", "最新核准日"], ...sup.companies.map((c) => [R.coName(c.co), c.on_sale, c.families, c.foreign, c.new_12m, c.latest_approval])] }] },
      sk && { id: "growth", title: "保費收入變動率（同業）", big: `法巴 ${sgn(sk.growth)}%`, sub: `${sk.period}，${sk.n} 家中排第 ${sk.rank}（中位數 ${sgn(sk.median)}%）`, chartTitle: `${com.period} 保費收入變動率（%，比去年同期）`,
        note: com.conclusions.join(""), src: srcLink(com.source.name, com.source.url), upd: upd(com.source),
        draw: (el) => R.hbar(el, ps.slice().sort((a, b) => b.k7191.growth - a.k7191.growth).map((c) => ({ label: c.name, value: c.k7191.growth, self: c.self, color: c.self ? "var(--self)" : "var(--line-strong)", note: `第 ${c.k7191.rank}／${c.k7191.n} 名`, click: () => R.openCompany(c.id) })), { unit: "%", fmt: (x) => x.toFixed(1) }),
        sheets: () => [{ name: "保費收入變動率", rows: [["公司", "期間", "保費收入變動率%", "排名"], ...ps.map((c) => [c.name, c.k7191.period, c.k7191.growth, c.k7191.rank])] }] },
      sk && sk.keep != null && { id: "keep", title: "13 個月繼續率（同業）", big: `法巴 ${R.fmt(sk.keep, 1)}%`, sub: `${sk.period}，${sk.n} 家中排第 ${sk.keepRank}（中位數 ${R.fmt(sk.keepMedian, 1)}%）`, chartTitle: `${com.period} 13 個月繼續率（%）`,
        note: `${sk.period} 法巴 13 個月繼續率 ${sk.keep}%，在 ${sk.n} 家壽險公司中排第 ${sk.keepRank}（業界中位數 ${R.fmt(sk.keepMedian, 1)}%）。`, src: srcLink(com.source.name, com.source.url), upd: upd(com.source),
        draw: (el) => R.hbar(el, ps.filter((c) => c.k7191.keep != null).sort((a, b) => b.k7191.keep - a.k7191.keep).map((c) => ({ label: c.name, value: c.k7191.keep, self: c.self, color: c.self ? "var(--self)" : "var(--line-strong)", note: `第 ${c.k7191.keepRank}／${c.k7191.n} 名`, click: () => R.openCompany(c.id) })), { unit: "%", fmt: (x) => x.toFixed(1), max: 100 }),
        sheets: () => [{ name: "13個月繼續率", rows: [["公司", "期間", "13個月繼續率%", "排名"], ...ps.map((c) => [c.name, c.k7191.period, c.k7191.keep ?? "", c.k7191.keepRank ?? ""])] }] },
      { id: "monthly", title: "各險種每月保費收入", big: `${yi(mo.total)} 億`, sub: `${mo.month.replace("-", " 年 ").replace(/ 0?(\d+)$/, " $1")} 月，比去年同月 ${sgn(mo.yoy)}%`, chartTitle: "各險種每月保費收入（億元）",
        note: `${mo.month.replace("-", " 年 ").replace(/ 0?(\d+)$/, " $1")} 月人身保險業保費收入 ${yi(mo.total)} 億元，比去年同月 ${sgn(mo.yoy)}%；其中個人壽險 ${yi(mo["個人壽險"])} 億元、個人年金 ${yi(mo["個人年金"])} 億元。`, ...demSrc,
        draw: (el) => R.lineChart(el, { labels: dem.monthly.map((m) => m.month.slice(2).replace("-", "/")), series: LINES5.map((l, i) => ({ name: l, values: dem.monthly.map((m) => m[l]), color: `var(--s${i + 1})` })), unit: " 億", yFmt: (x) => R.fmt(x), width: 1000, height: 380, big: true, legend: false, aria: "各險種每月保費收入" }),
        sheets: () => [{ name: "每月保費收入", rows: [["月份", "合計", "年增%", ...LINES5], ...dem.monthly.map((m) => [m.month, m.total, m.yoy, ...LINES5.map((l) => m[l])])] }] },
      { id: "annual", title: "歷年保費收入", big: `${yi(lastA.total)} 億`, sub: `${lastA.year} 全年，比 ${lastA.year - 1} 年 ${sgn(lastA.yoy)}%`, chartTitle: "人身保險業保費收入（億元・含續期）",
        note: `${lastA.year} 年人身保險業保費收入 ${yi(lastA.total)} 億元，比前一年 ${sgn(lastA.yoy)}%；${ann[0].year} 年以來最高是 ${peakA.year} 年的 ${yi(peakA.total)} 億元。`, ...demSrc,
        draw: (el) => R.columns(el, ann.map((a) => ({ label: String(a.year), value: Math.round(a.total), note: `${a.year} 年・年增 ${a.yoy}%`, color: "var(--accent)" })), { unit: "億元", width: 1000, height: 380, big: true, aria: "人身保險業保費收入" }),
        sheets: () => [{ name: "年度保費收入", rows: [["年度", "保費收入（億）", "年增%", ...LINES5], ...dem.annual.map((a) => [a.year, a.total, a.yoy, ...LINES5.map((l) => a[l])])] }] },
      ...macroItems(),
      ...audienceItems(),
    ];
    return list.filter(Boolean);
  };

  // ---------- 目標客群（聯徵中心房貸借款人、國發會人口年齡結構；insurance-intel 抓 data.gov.tw）----------
  const ageL = (a) => (/以上/.test(a) ? a.replace("以上", " 歲以上") : `${a.replace("-", "–")} 歲`);
  const audienceItems = () => {
    const au = X && X.audience; if (!au) return [];
    const out = [], c = au.conclusions || [], aSrc = (s) => ({ src: srcLink(s.name, s.url), upd: upd(s) });
    const ma = au.mortgage_age;
    if (ma) {
      const g = ma.groups, core = g.filter((x) => x.age === "30-40" || x.age === "40-50").reduce((t, x) => t + x.share, 0), cols = ["var(--s1)", "var(--s2)", "var(--s3)", "var(--s4)", "var(--s5)"];
      out.push({ id: "aud_age", title: "房貸借款人年齡", big: `30–50 歲 ${R.fmt(core, 1)}%`, sub: `${ma.latest} 新承做房貸 ${R.fmt(ma.total)} 人；房貸壽險的主要客群`, chartTitle: "新承做房貸借款人年齡結構（人數占比，每月）",
        note: c.filter((x) => /新承做房貸借款人|60 歲以上的新房貸/.test(x)).join(""), ...aSrc(ma.source),
        draw: (el) => R.stack100(el, ma.monthly.slice(-24).map((m) => { const t = ma.ages.reduce((s, a) => s + (m[a] || 0), 0) || 1; return { label: ym(m.m), note: `新承做 ${R.fmt(t)} 人`, parts: Object.fromEntries(ma.ages.map((a) => [a, Math.round(((m[a] || 0) / t) * 1000) / 10])) }; }), ma.ages.map((a, i) => ({ k: a, name: ageL(a), color: cols[i % cols.length] }))),
        sheets: () => [{ name: "房貸借款人年齡", rows: [["年齡", `${ma.latest} 人數`, "占比%", "平均每人新增房貸（萬元）", "平均利率%", "近12月占比%", "前12月占比%"], ...g.map((x) => [x.age, x.n, x.share, x.avg_loan, x.rate, x.share12, x.share12_prev ?? ""])] },
          { name: "每月人數", rows: [["月份", ...ma.ages], ...ma.monthly.map((m) => [m.m, ...ma.ages.map((a) => m[a] ?? "")])] }] });
      out.push({ id: "aud_loan", title: "各年齡平均房貸金額", big: `${R.fmt(Math.max(...g.map((x) => x.avg_loan || 0)))} 萬`, sub: `${ma.latest}，${ageL(g.reduce((m, x) => ((x.avg_loan || 0) > (m.avg_loan || 0) ? x : m), g[0]).age)}每人新增房貸最高；決定房貸壽險的保額`, chartTitle: `${ma.latest} 各年齡新承做房貸平均金額（萬元／人）`,
        note: `平均每人新增房貸：${g.map((x) => `${ageL(x.age)} ${R.fmt(x.avg_loan)} 萬元（利率 ${x.rate.toFixed(2)}%）`).join("、")}。房貸壽險保額通常對應貸款金額，可依年齡層設計保額級距。`, ...aSrc(ma.source),
        draw: (el) => R.hbar(el, g.map((x) => ({ label: ageL(x.age), value: x.avg_loan, color: "var(--accent)", note: `${R.fmt(x.n)} 人・利率 ${x.rate.toFixed(2)}%` })), { unit: " 萬", fmt: (x) => R.fmt(x) }),
        sheets: () => [{ name: "各年齡平均房貸", rows: [["年齡", "人數", "平均每人新增房貸（萬元）", "平均利率%"], ...g.map((x) => [x.age, x.n, x.avg_loan, x.rate])] }] });
    }
    const mt = au.mortgage_terms;
    if (mt && mt.quarters.length) {
      const q = mt.quarters, b = q[q.length - 1];
      out.push({ id: "aud_terms", title: "新承做房貸條件", big: `${R.fmt(b.limit)} 萬`, sub: `${b.q} 平均授信額度；核貸成數 ${b.ltv.toFixed(1)}%、女性借款人 ${b.female}%`, chartTitle: "新承做房貸平均授信額度（萬元，每季）",
        note: c.find((x) => x.includes("平均授信額度")) || "", ...aSrc(mt.source),
        draw: (el) => R.columns(el, q.map((x) => ({ label: x.q.slice(2), value: x.limit, note: `核貸成數 ${x.ltv}%・利率 ${x.rate}%・女性 ${x.female}%`, color: "var(--accent)" })), { unit: "萬元", width: 1000, height: 380, big: true, aria: "新承做房貸平均授信額度" }),
        sheets: () => [{ name: "新承做房貸條件", rows: [["季", "樣本數", "平均授信額度（萬元）", "平均鑑估值（萬元）", "核貸成數%", "利率%", "平均建物面積 m²", "女性借款人%"], ...q.map((x) => [x.q, x.n, x.limit, x.value, x.ltv, x.rate, x.area, x.female])] }] });
    }
    const ms = au.mortgage_stock;
    if (ms) {
      const o = ms.groups.find((x) => /^65/.test(x.age));
      out.push({ id: "aud_stock", title: "有房貸的人（存量）", big: `${R.fmt(ms.total / 10000, 0)} 萬人`, sub: `${ms.year} 年底${o ? `，65 歲以上 ${R.fmt(o.n / 10000, 1)} 萬人（${o.share}%）` : ""}`, chartTitle: `${ms.year} 年底房貸借款人年齡分布（人）`,
        note: c.find((x) => x.includes("有房貸的人")) || "", ...aSrc(ms.source),
        draw: (el) => R.hbar(el, ms.groups.map((x) => ({ label: ageL(x.age), value: x.n, color: "var(--accent)", note: `占 ${x.share}%・房貸餘額 ${R.fmt(x.bal)} 億元` })), { unit: " 人", fmt: (x) => R.fmt(x) }),
        sheets: () => [{ name: "房貸借款人存量", rows: [["年齡", "人數", "占比%", "房貸餘額（億元）"], ...ms.groups.map((x) => [x.age, x.n, x.share, x.bal])] }] });
    }
    const po = au.population;
    if (po) {
      const n = po.national;
      out.push({ id: "aud_pop", title: "人口高齡化", big: `${R.fmt(n.p65, 1)}%`, sub: `${po.year} 年底 65 歲以上人口占比；年金與退休規劃的客群`, chartTitle: `${po.year} 年底各縣市 65 歲以上人口占比（%）`,
        note: c.find((x) => x.includes("65 歲以上人口")) || "", ...aSrc(po.source),
        draw: (el) => R.hbar(el, po.areas.map((x) => ({ label: x.area, value: x.p65, color: "var(--accent)", note: `人口 ${R.fmt(x.pop / 10000, 0)} 萬・0–14 歲 ${x.p0_14}%・扶養比 ${x.dep}%` })), { unit: "%", fmt: (x) => x.toFixed(1) }),
        sheets: () => [{ name: "人口年齡結構", rows: [["地區", "人口", "戶數", "0-14歲%", "15-64歲%", "65歲以上%", "扶養比%"], ...[n, ...po.areas].map((x) => [x.area, x.pop, x.households, x.p0_14, x.p15_64, x.p65, x.dep])] }] });
    }
    return out.map((o) => ({ ...o, group: "audience" }));
  };

  // ---------- 總體經濟指標（FRED、中央銀行；insurance-intel 每天抓）----------
  const pp = (v) => `${v > 0 ? "升" : v < 0 ? "降" : "持平"}${v ? ` ${Math.abs(v).toFixed(2)}` : ""}`; // 百分點變動
  const ym = (m) => m.slice(2).replace("-", "/");
  const macroItems = () => {
    const mc = X && X.macro; if (!mc || !mc.series) return [];
    const S = mc.series, u10 = S.ust10, u2 = S.ust2, fed = S.fed, fx = S.usdtwd, out = [];
    const mSrc = (s) => ({ src: srcLink(s.source, s.page), upd: s.latest[0] });
    // 依某個序列的月份對齊其他序列（缺值沿用前一個月）
    const align = (months, s) => { const mp = new Map(s.monthly); let last = null; return months.map((m) => (mp.has(m) ? (last = mp.get(m)) : last)); };
    if (u10) {
      const months = u10.monthly.slice(-36).map((x) => x[0]), d1 = u10.latest[1] - u10.m1[1], dy = u10.latest[1] - u10.y1[1];
      const ser = [{ name: u10.name, short: "10 年期", values: align(months, u10), color: "var(--s1)", strong: true },
        u2 && { name: u2.name, short: "2 年期", values: align(months, u2), color: "var(--s2)" },
        fed && { name: fed.name, short: "Fed 上限", values: align(months, fed), color: "var(--s3)", dash: true }].filter(Boolean);
      const lc = fed && fed.last_change;
      out.push({ id: "ust", title: "美國公債殖利率", big: `${u10.latest[1].toFixed(2)}%`, sub: `10 年期（${u10.latest[0]}），一個月${pp(d1)}、一年${pp(dy)} 個百分點`, chartTitle: "美國公債殖利率與聯準會利率（%，月底）",
        note: [mc.conclusions.find((c) => c.startsWith("美國 10 年期")), u2 ? `2 年期 ${u2.latest[1].toFixed(2)}%，10 年減 2 年利差 ${(u10.latest[1] - u2.latest[1]).toFixed(2)} 個百分點。` : "",
          lc ? `聯準會利率目標上限 ${fed.latest[1].toFixed(2)}%，${lc.date} 由 ${lc.from.toFixed(2)}% ${lc.to > lc.from ? "調升" : "調降"}。` : ""].filter(Boolean).join(""), ...mSrc(u10),
        draw: (el) => R.lineChart(el, { labels: months.map(ym), series: ser, unit: "%", yFmt: (x) => x.toFixed(2), width: 1000, height: 380, big: true, aria: "美國公債殖利率" }),
        sheets: () => [{ name: "美國利率", rows: [["月份", ...ser.map((s) => `${s.name}%`)], ...months.map((m, i) => [m, ...ser.map((s) => s.values[i] ?? "")])] }] });
    }
    if (fed && fed.last_change) {
      const lc = fed.last_change;
      out.push({ id: "fed", title: "聯準會利率變動", big: `${fed.latest[1].toFixed(2)}%`, sub: `目標區間上限；${lc.date} 由 ${lc.from.toFixed(2)}% ${lc.to > lc.from ? "調升" : "調降"}`, chartTitle: "聯準會聯邦基金利率目標上限（%，月底）",
        note: `目前上限 ${fed.latest[1].toFixed(2)}%，一年前 ${fed.y1[1].toFixed(2)}%。最近一次變動在 ${lc.date}，由 ${lc.from.toFixed(2)}% 改為 ${lc.to.toFixed(2)}%。`, ...mSrc(fed),
        draw: (el) => R.lineChart(el, { labels: fed.monthly.map((x) => ym(x[0])), series: [{ name: fed.name, values: fed.monthly.map((x) => x[1]), color: "var(--s3)", strong: true }], unit: "%", yFmt: (x) => x.toFixed(2), width: 1000, height: 380, big: true, area: true, aria: fed.name }),
        sheets: () => [{ name: "聯準會利率", rows: [["月份", "目標上限%"], ...fed.monthly] }] });
    }
    if (mc.spread && mc.spread.length) {
      const sp = mc.spread, b = sp[sp.length - 1];
      out.push({ id: "spread", title: "宣告利率與美債利差", big: `${sgn(b.spread, 2)} 個百分點`, sub: `${b.m} 美元利變宣告利率中位數 ${b.declared.toFixed(2)}%，美債 10 年期 ${b.ust10.toFixed(2)}%`, chartTitle: "美元利變宣告利率（市場中位數）與美債 10 年期殖利率（%）",
        note: mc.conclusions.find((c) => c.startsWith("美元利變")) || "", src: `${srcLink(u10 ? u10.source : "FRED", u10 && u10.page)}；宣告利率：各公司官網公告`, upd: b.m,
        draw: (el) => R.lineChart(el, { labels: sp.map((x) => ym(x.m)), series: [{ name: "美債 10 年期", values: sp.map((x) => x.ust10), color: "var(--s1)" }, { name: "宣告利率中位數", values: sp.map((x) => x.declared), color: "var(--s2)", strong: true }, { name: "利差", values: sp.map((x) => x.spread), color: "var(--s4)", dash: true }], unit: "%", yFmt: (x) => x.toFixed(2), width: 1000, height: 380, big: true, aria: "宣告利率與美債" }),
        sheets: () => [{ name: "宣告利率與美債", rows: [["月份", "宣告利率中位數%", "美債10年%", "利差（百分點）"], ...sp.map((x) => [x.m, x.declared, x.ust10, x.spread])] }] });
    }
    if (mc.cbc && mc.cbc.steps && mc.cbc.steps.length) {
      const c = mc.cbc, st = c.steps, L = c.latest;
      out.push({ id: "cbc", title: "台灣央行利率", big: `${L[1].toFixed(3)}%`, sub: `重貼現率；${L[0]} 起${c.prev ? `（前次 ${c.prev[1].toFixed(3)}%）` : ""}`, chartTitle: "中央銀行利率（%，每次調整）",
        note: mc.conclusions.find((x) => x.startsWith("台灣央行")) || "", src: srcLink(c.source, c.page), upd: L[0],
        draw: (el) => R.lineChart(el, { labels: st.map((x) => x[0].slice(0, 7).replace("-", "/")), series: [{ name: "重貼現率", values: st.map((x) => x[1]), color: "var(--s1)", strong: true }, { name: "擔保放款融通利率", values: st.map((x) => x[2]), color: "var(--s2)" }, { name: "短期融通利率", values: st.map((x) => x[3]), color: "var(--s3)" }], unit: "%", yFmt: (x) => x.toFixed(3), width: 1000, height: 380, big: true, aria: "中央銀行利率" }),
        sheets: () => [{ name: "央行利率", rows: [["調整日", "重貼現率%", "擔保放款融通利率%", "短期融通利率%"], ...st] }] });
    }
    if (fx) {
      const months = fx.monthly.slice(-36), chg = ((fx.latest[1] - fx.y1[1]) / fx.y1[1]) * 100;
      out.push({ id: "usdtwd", title: "美元兌新台幣", big: fx.latest[1].toFixed(2), sub: `${fx.latest[0]}，一年前 ${fx.y1[1].toFixed(2)}（新台幣${chg >= 0 ? "貶值" : "升值"} ${Math.abs(chg).toFixed(1)}%）`, chartTitle: "美元兌新台幣（月底）",
        note: mc.conclusions.find((x) => x.startsWith("美元兌新台幣")) || "", ...mSrc(fx),
        draw: (el) => R.lineChart(el, { labels: months.map((x) => ym(x[0])), series: [{ name: fx.name, values: months.map((x) => x[1]), color: "var(--s2)", strong: true }], yFmt: (x) => x.toFixed(2), width: 1000, height: 380, big: true, area: true, aria: fx.name }),
        sheets: () => [{ name: "美元兌新台幣", rows: [["月份", "匯率"], ...fx.monthly] }] });
    }
    return out.map((o) => ({ ...o, group: "macro" }));
  };

  const grid = (list) => `<div class="mk-grid">${list.map((x) => `<a class="mk-card" href="#market?item=${x.id}"><span class="mk-t">${esc(x.title)}</span><span class="mk-big tnum">${esc(x.big)}</span><span class="mk-sub">${esc(x.sub)}</span><span class="mk-go" aria-hidden="true">→</span></a>`).join("")}</div>`;
  R.ROUTES.market = (v) => {
    if (!X) { v.innerHTML = `<div class="callout crit">找不到真實資料檔 real-data.js。</div>`; return; }
    const items = ITEMS(), it = items.find((x) => x.id === R.param("item"));
    // 第二層：單一數據頁
    if (it) {
      v.innerHTML = `<div class="ph"><div class="row" style="gap:12px"><a class="btn ghost back" href="#market">${T("← 返回")}</a></div><div class="acts"><button class="btn" id="mkX">${T("匯出數據 Excel")}</button></div></div>
        <section class="card mk-page"><h1 class="sec-h mk-h">${esc(it.chartTitle)}</h1><div id="mkChart" class="chart-xl"></div>
          ${it.note ? `<div class="rule-note">${esc(it.note)}</div>` : ""}
          <div class="mk-src"><span>${T("來源：")}${it.src}</span><span>${T("更新：")}${esc(it.upd)}</span></div></section>`;
      it.draw(R.$("#mkChart", v));
      R.$("#mkX", v).onclick = () => R.exportXLSX(`市場數據_${it.title}.xlsx`, it.sheets());
      return;
    }
    // 第一層：總覽卡片
    v.innerHTML = `<div class="ph"><div class="ph-row"><h1>${T("市場數據")}</h1><button class="btn lg" id="mkX">${T("匯出數據 Excel")}</button></div></div>
      ${grid(items.filter((x) => !x.group))}
      ${items.some((x) => x.group === "audience") ? `<h2 class="sec-h mk-grp">${T("目標客群")}</h2><p class="note">${T("房貸借款人的年齡與貸款金額（房貸壽險）、人口高齡化（年金與退休）；全部是聯徵中心與國發會的公開統計。")}</p>${grid(items.filter((x) => x.group === "audience"))}` : ""}
      ${items.some((x) => x.group === "macro") ? `<h2 class="sec-h mk-grp">${T("總體經濟指標")}</h2><p class="note">${T("美債殖利率、聯準會與台灣央行利率、匯率；影響美元利變商品的宣告利率與外幣保單需求。")}</p>${grid(items.filter((x) => x.group === "macro"))}` : ""}`;
    R.$("#mkX", v).onclick = () => R.exportXLSX("市場數據.xlsx", items.flatMap((x) => x.sheets()));
  };

  // ================= H. COMPANIES =================
  // 表格：各類商品張數（「128 張」）、有上架的銀行家數（「3 家」）；資料庫有收錄的才有數字，沒有顯示「—」；排序依與法巴的重疊度
  const self = () => R.co("cardif");
  const overlap = (c) => { const s = self(); const lines = c.lines.filter((l) => s.lines.includes(l) || l === "usd"); const ch = c.channels.filter((x) => s.channels.includes(x)); return { lines, ch, score: lines.length * 2 + ch.length }; };
  const coStats = (id) => { const ps = R.allProducts().filter((p) => p.co === id); const by = {}; ps.forEach((p) => (by[p.line] = (by[p.line] || 0) + 1)); return { by, banks: new Set(ps.flatMap((p) => p.banks || [])).size, n: ps.length }; };
  const dash = (n, kind) => (n ? R.count(n, kind) : "—");
  R.ROUTES.companies = (v) => {
    const list = D.COMPANIES.filter((c) => !c.self).map((c) => ({ c, o: overlap(c), n: R.allNews().filter((n) => n.co.includes(c.id) && R.daysAgo(n.d) <= 30).length })).sort((a, b) => b.o.score - a.o.score || b.n - a.n);
    const row = (c, cls) => { const st = coStats(c.id); return `<tr class="click ${cls}" data-open-co="${c.id}"><td>${esc(c.name)}</td><td>${esc(T(c.type))}</td>${Object.keys(D.LINES).map((l) => `<td class="num">${dash(st.by[l], "product")}</td>`).join("")}<td class="num">${dash(st.banks, "bank")}</td></tr>`; };
    v.innerHTML = `<div class="ph"><div><h1>${T("競爭公司")}</h1></div></div>
      <section class="card list-card"><div class="tw tw-plain"><table class="t t-lg co-t"><thead><tr><th>${T("公司")}</th><th>${T("類型")}</th>${Object.values(D.LINES).map((l) => `<th class="num">${esc(T(l.name))}</th>`).join("")}<th class="num">${T("銀行通路")}</th></tr></thead><tbody>
        ${row(self(), "self")}${list.map(({ c }) => row(c, "")).join("")}</tbody></table></div></section>`;
  };
  R.openCompany = (id) => {
    const c = R.co(id); if (!c) return;
    const prods = R.allProducts().filter((p) => p.co === id);
    const news = R.allNews().filter((n) => n.co.includes(id));
    const followBtn = () => (c.self ? "" : `<button class="btn primary co-follow" type="button" id="coW">${T(R.isFollowing(id) ? "已追蹤 ✓" : "追蹤這家公司")}</button>`);
    const k = c.k7191;
    R.openSheet({ title: esc(c.name), cls: "co-sheet", head: followBtn(), body: `
        ${k ? `<section><div class="co-kpis"><div class="co-kpi"><span class="lab">保費收入變動率（${esc(k.period)}）</span><span class="val tnum">${k.growth > 0 ? "+" : ""}${R.fmt(k.growth, 1)}<small>%</small></span><span class="sub">中位數 ${R.fmt(k.median, 1)}%</span></div>
          <div class="co-kpi"><span class="lab">變動率排名</span><span class="val tnum">${k.rank}<small>／${k.n}</small></span><span class="sub">${k.n} 家壽險公司</span></div>
          <div class="co-kpi"><span class="lab">13 個月繼續率</span><span class="val tnum">${R.fmt(k.keep, 1)}<small>%</small></span><span class="sub">第 ${k.keepRank ?? "—"} 名</span></div></div>
          <p class="co-src">來源：保險局壽險財務業務指標（7191）</p></section>` : ""}
        <section class="co-sec"><h3>基本資料</h3><table class="t kv-t"><tbody><tr><th scope="row">類型</th><td>${esc(c.type)}</td></tr><tr><th scope="row">母集團</th><td>${esc(c.group)}</td></tr><tr><th scope="row">主力通路</th><td>${esc(c.channels.join("、") || "—")}</td></tr><tr><th scope="row">主力險種</th><td>${esc(c.lines.map((l) => D.LINES[l].name).join("、") || "—")}</td></tr></tbody></table></section>
        ${coBrief(c, prods) ? `<section class="co-sec"><h3>這家公司最近在打什麼</h3><p class="co-brief">${esc(coBrief(c, prods))}</p></section>` : ""}
        ${c.facts.length ? `<section class="co-sec"><h3>公開資訊與策略發言</h3><ul class="co-facts">${c.facts.map((f) => `<li>${esc(f.t)} <a href="${esc(f.url)}" target="_blank" rel="noopener">來源 ↗</a></li>`).join("")}</ul></section>` : ""}
        <section class="co-sec"><h3>商品（${prods.length}）</h3>${prods.length ? `<div class="rel-chips">${prods.slice(0, 24).map((p) => `<a class="rel-chip" href="#product?id=${encodeURIComponent(p.id)}">${esc(R.pname(p))}</a>`).join("")}</div>${prods.length > 24 ? `<button class="btn co-all" type="button" id="coAll">看全部 ${prods.length} 張 →</button>` : ""}` : `<p class="muted">資料庫中尚無商品</p>`}</section>
        <section class="co-sec"><h3>近期情報（${news.length}）</h3>${news.length ? `<div class="nlist">${news.slice(0, 6).map(R.newsRow).join("")}</div>` : `<p class="muted">沒有相關情報</p>`}</section>`,
      mount: (el) => {
        const sheet = el.closest(".sheet"), w = sheet.querySelector("#coW");
        if (w) w.onclick = () => { if (R.isFollowing(id)) R.unfollow(id); else { R.follow(id); R.toast(T("已追蹤{name}，有新聞時會通知你", { name: c.name })); } w.textContent = T(R.isFollowing(id) ? "已追蹤 ✓" : "追蹤這家公司"); };
        const all = el.querySelector("#coAll"); if (all) all.onclick = () => { R.productFilter({ company: id }); R.go("products"); };
      } });
  };
})();
