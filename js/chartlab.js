/*
 * js/chartlab.js － AI 製圖助手（#chartlab，選單「AI 工具」）
 *
 * 一句話問 → 圖表（長條、折線、堆疊、散布、時間軸）、比較表或流程圖，可以分享給團隊。
 * 原則：AI 只決定「用哪份資料、怎麼篩選分組、畫什麼圖」（JSON 計畫），所有數字由這裡的程式從資料庫計算；
 *       資料庫沒有的資料，AI 要說「找不到」並說明缺什麼，不可以編。流程圖若不是依資料庫內容畫的，會標「依一般知識」。
 * 資料：爬蟲的真實資料（商品、宣告利率、保費收入、外幣占比、公司指標、商品供給、情報、法規、銀行上架）＋使用者上傳的 Excel／CSV。
 * 協作：團隊圖表庫（存在這台電腦的瀏覽器，和團隊協作頁一樣，跨電腦要等後端）、留言、分享到聊天、指派成任務、匯出 Excel。
 */
(function () {
  const R = window.R, D = R.D, esc = R.esc;
  const T = (s, v) => window.I18N.t(s, v);
  const G_KEY = "radar-charts-v1", UP_KEY = "radar-chartlab-uploads-v1";
  const MERMAID = "https://cdn.jsdelivr.net/npm/mermaid@11.4.1/dist/mermaid.min.js";
  const TL_COLORS = ["#f39a3d", "#f2bf3a", "#ef7b7b", "#ec7fc0", "#a98cf0", "#6f8cf2", "#5ec8d0", "#71c96a", "#aac64a", "#e9b723"];
  const COLORS = ["var(--s1)", "var(--s2)", "var(--s3)", "var(--s4)", "var(--s5)", "var(--s7)", "var(--s8)", "var(--s6)"];
  const yn = (b) => (b == null ? null : b ? "有" : "無");
  const lineName = (l) => (D.LINES[l] || {}).name || l;
  const uid = () => (R.session ? R.session.uid : null);
  const meName = () => (R.me ? R.me().name : "");
  const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); window.dispatchEvent(new Event("syncdirty")); return true; } catch (e) { R.toast(T("瀏覽器儲存空間已滿")); return false; } };   // syncdirty：通知 js/sync.js 把變動同步給團隊
  const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || "null") || d; } catch (e) { return d; } };

  // ================= 資料集 =================
  // 每份資料：{ id, name, desc, source, rows:[{欄位:值}] }；欄位名稱就是中文標題，AI 用同樣的名稱指定欄位
  const builtIn = () => {
    const X = R.REAL || {}, M = X.market || {}, dem = M.demand || {}, sup = M.supply || {}, MC = M.macro || {}, AU = M.audience || {};
    const P = D.PRODUCTS.map((p) => ({
      商品: p.short && p.auto ? p.short : p.name, 公司: R.coName(p.co), 法巴自家: p.co === "cardif" ? "是" : "否", 險種: lineName(p.line), 險種細類: p.sub || null,
      幣別: p.cur, 狀態: p.status, "前置費用(%)": p.premCharge ?? null, "解約費用上限(%)": p.surrMax ?? null,
      "提解／撥回": p.feat ? yn(p.feat.dist) : null, 停利機制: p.feat ? yn(p.feat.stop) : null, 加值給付: p.feat ? yn(p.feat.bonus) : null,
      最低身故保證: p.feat ? yn(p.feat.minG) : null, 部分提領: p.feat ? yn(p.feat.wd) : null,
      "宣告利率(%)": p.declared ?? null, 上架銀行數: p.banks ? p.banks.length : null, 核准日: ((p.versions || [])[0] || {}).d || null, _id: p.id,
    }));
    const RR = D.RATES_REAL;
    const sets = [
      { id: "products", name: "商品", source: "各公司官網條款（投資型）＋銀行官網上架清單（分紅、房貸壽險、美元利變）", rows: P,
        desc: "每列一張商品。投資型有費用與機制；分紅、房貸壽險、美元利變只有名稱、幣別、上架銀行與宣告利率" },
      RR && { id: "rates_company", name: "宣告利率（各公司分布）", source: "各公司官網宣告利率", desc: `${RR.latest} 各公司美元利變商品宣告利率的分布`,
        rows: RR.dist.map((d) => ({ 公司: R.coName(d.co), 張數: d.n, "最低(%)": d.min, "25%(%)": d.p25, "中位數(%)": d.med, "75%(%)": d.p75, "最高(%)": d.max })) },
      RR && { id: "rates_trend", name: "宣告利率走勢（各公司中位數）", source: "各公司官網宣告利率", desc: "每家公司每月的宣告利率中位數（固定樣本）",
        rows: D.RATES.flatMap((r) => r.v.map((v, i) => ({ 月份: D.RATE_MONTHS[i], 公司: R.coName(r.co), "中位數(%)": v }))) },
      dem.annual && { id: "premium_annual", name: "人身保險業保費收入（年）", source: "保發中心（政府資料開放平臺 104113）", desc: "全市場每年保費收入（億元，含續期），依險種",
        rows: dem.annual.map((a) => ({ 年度: a.year, "保費收入(億)": Math.round(a.total), "年增率(%)": a.yoy, "個人壽險(億)": Math.round(a["個人壽險"]), "個人年金(億)": Math.round(a["個人年金"]), "個人健康(億)": Math.round(a["個人健康"]), "個人傷害(億)": Math.round(a["個人傷害"]), "團體保險(億)": Math.round(a["團體保險"]) })) },
      dem.monthly && { id: "premium_monthly", name: "人身保險業保費收入（月，依險種）", source: "保發中心（政府資料開放平臺 104113）", desc: "全市場每月各險種保費收入（億元）",
        rows: dem.monthly.flatMap((m) => ["個人壽險", "個人年金", "個人健康", "個人傷害", "團體保險"].map((l) => ({ 月份: m.month, 險種: l, "保費收入(億)": Math.round(m[l]) }))) },
      D.MARKET && D.MARKET.fx && { id: "fx_share", name: "外幣保單占新契約保費比率", source: "金管會新聞稿附件", desc: "每年 1–7 月累計",
        rows: D.MARKET.fx.points.map((p) => ({ 年度: p.y, "外幣保單占比(%)": p.fx })) },
      { id: "company_indicators", name: "壽險公司經營指標", source: "保險局壽險財務業務指標（7191）", desc: "各公司保費收入變動率與 13 個月繼續率",
        rows: D.COMPANIES.filter((c) => c.k7191).map((c) => ({ 公司: c.name, 期間: c.k7191.period, "保費收入變動率(%)": c.k7191.growth, 變動率排名: c.k7191.rank, "13個月繼續率(%)": c.k7191.keep })) },
      sup.companies && { id: "supply", name: "投資型商品供給（各公司）", source: "各公司官網商品條款", desc: "各公司銷售中、外幣、近 12 個月新核准與修正的投資型商品數",
        rows: sup.companies.map((c) => ({ 公司: R.coName(c.co) || c.company, 銷售中商品數: c.on_sale, 系列數: c.families, 外幣商品數: c.foreign, 近12月新核准: c.new_12m, 近12月修正: c.revised_12m, 最新核准日: c.latest_approval })) },
      { id: "news", name: "情報", source: "金管會、新聞 RSS、爬蟲比對（宣告利率、新商品、銀行上架）", desc: "每列一則情報，含 AI 判讀的優先度與建議負責部門",
        rows: R.allNews().map((n) => ({ 日期: n.d, 標題: n.t, 分類: n.cat, 公司: n.co.map(R.coName).join("、") || null, 險種: n.lines.map(lineName).join("、") || null, 優先度: n.imp,
          影響方向: { neg: "不利", pos: "有利", neu: "中性" }[(n.impact || {}).dir] || "中性", 建議負責: (n.ai || {}).owner || null, 來源: n.src, _id: n.id })) },
      { id: "regs", name: "法規", source: "保發中心法規資料庫、金管會", desc: "每列一則法規異動、函釋或草案",
        rows: D.REGS.map((g) => ({ 日期: g.d, 標題: g.t, 主題: g.topic, 狀態: g.status, 優先度: g.imp ?? null, 建議負責: (g.ai || {}).owner || null, _id: g.id })) },
      X.shelf && { id: "shelf", name: "銀行上架商品", source: "兆豐、華南、永豐銀行官網", desc: "每列一張銀行目前上架的保險商品",
        rows: X.shelf.banks.flatMap((b) => b.items.filter((i) => !i.removed).map((i) => ({ 銀行: b.name, 保險公司: i.co ? R.coName(i.co) : i.insurer, 險種: i.line ? lineName(i.line) : i.category || "其他", 商品: i.product, 幣別: i.currency || null }))) },
      MC.series && { id: "macro_monthly", name: "總體經濟指標（月底）", source: "FRED（聖路易聯準銀行）；宣告利率為各公司官網", desc: "美債 10 年期與 2 年期殖利率、聯準會利率目標上限、美元兌新台幣、美元利變宣告利率市場中位數，每月月底值（近 5 年）",
        rows: Object.values(MC.series).flatMap((s) => s.monthly.map(([m, v]) => ({ 月份: m, 指標: s.name, 數值: v, 單位: s.unit })))
          .concat((MC.spread || []).map((x) => ({ 月份: x.m, 指標: "美元利變宣告利率中位數", 數值: x.declared, 單位: "%" }))) },
      AU.mortgage_age && { id: "aud_mortgage_age", name: "新承做房貸借款人（依年齡，每月）", source: "金融聯合徵信中心（data.gov.tw 21946）", desc: "每月新承做房貸的借款人數，依年齡層；房貸壽險的目標客群",
        rows: AU.mortgage_age.monthly.flatMap((m) => AU.mortgage_age.ages.filter((a) => m[a] != null).map((a) => ({ 月份: m.m, 年齡: a, 人數: m[a] }))) },
      AU.mortgage_age && { id: "aud_mortgage_loan", name: "各年齡平均房貸金額", source: "金融聯合徵信中心（data.gov.tw 21946）", desc: `${AU.mortgage_age.latest} 各年齡層新承做房貸人數、平均每人金額與利率`,
        rows: AU.mortgage_age.groups.map((x) => ({ 年齡: x.age, 人數: x.n, "占比(%)": x.share, "平均每人新增房貸(萬元)": x.avg_loan, "平均利率(%)": x.rate, "近12月占比(%)": x.share12 })) },
      AU.mortgage_terms && { id: "aud_mortgage_terms", name: "新承做房貸條件（每季）", source: "金融聯合徵信中心（data.gov.tw 113748）", desc: "平均授信額度、鑑估值、核貸成數、利率、建物面積、女性借款人占比",
        rows: AU.mortgage_terms.quarters.map((x) => ({ 季: x.q, 樣本數: x.n, "平均授信額度(萬元)": x.limit, "平均鑑估值(萬元)": x.value, "核貸成數(%)": x.ltv, "利率(%)": x.rate, "建物面積(m²)": x.area, "女性借款人(%)": x.female })) },
      AU.population && { id: "aud_population", name: "各縣市人口年齡結構", source: "國家發展委員會（data.gov.tw 6326）", desc: `${AU.population.year} 年底各縣市人口、65 歲以上與 0–14 歲占比、扶養比`,
        rows: AU.population.areas.map((x) => ({ 縣市: x.area, 人口: x.pop, "65歲以上(%)": x.p65, "0-14歲(%)": x.p0_14, "15-64歲(%)": x.p15_64, "扶養比(%)": x.dep })) },
      MC.cbc && { id: "macro_cbc", name: "台灣央行利率調整", source: "中央銀行（政府資料開放平臺 10783）", desc: "每列一次調整（2015 年起）",
        rows: MC.cbc.steps.map((x) => ({ 調整日: x[0], "重貼現率(%)": x[1], "擔保放款融通利率(%)": x[2], "短期融通利率(%)": x[3] })) },
    ];
    return sets.filter(Boolean);
  };
  const uploads = () => read(UP_KEY, []);
  const datasets = () => builtIn().concat(uploads().map((u) => Object.assign({ upload: true }, u)));
  const dsById = (id) => datasets().find((d) => d.id === id);

  // 欄位型別：數字、日期（yyyy-mm 或 yyyy-mm-dd）、文字
  const fieldsOf = (ds) => {
    const keys = [...new Set(ds.rows.flatMap((r) => Object.keys(r)))].filter((k) => !k.startsWith("_"));
    return keys.map((k) => {
      const vals = ds.rows.map((r) => r[k]).filter((v) => v != null && v !== "");
      const type = vals.length && vals.every((v) => typeof v === "number") ? "num" : vals.length && vals.every((v) => /^\d{4}-\d{2}(-\d{2})?$/.test(String(v))) ? "date" : "text";
      return { key: k, type, vals };
    });
  };
  const catalog = () => datasets().map((ds) => {
    const fs = fieldsOf(ds).map((f) => {
      if (f.type === "num") return `${f.key}（數字，${f.vals.length ? `${Math.min(...f.vals)}～${Math.max(...f.vals)}` : "無值"}）`;
      if (f.type === "date") return `${f.key}（日期，${f.vals.slice().sort()[0] || ""}～${f.vals.slice().sort().pop() || ""}）`;
      const u = [...new Set(f.vals)];
      return `${f.key}（文字，${u.length} 種${u.length <= 12 ? `：${u.join("／")}` : `，例如 ${u.slice(0, 6).join("／")}`}）`;
    });
    return `- ${ds.id}｜${ds.name}｜${ds.rows.length} 列｜${ds.desc || ""}｜來源：${ds.source || "使用者上傳"}\n  欄位：${fs.join("、")}`;
  }).join("\n");

  // ================= 計畫：驗證、計算 =================
  const DR = () => window.DecimalRules;
  const KINDS = ["chart", "table", "flow", "mindmap", "none"], CHARTS = ["bar", "line", "stacked", "scatter", "timeline"];
  const AGGS = ["count", "sum", "avg", "median", "min", "max", "share", "none"];
  const CHART_NAME = { bar: "長條圖", line: "折線圖", stacked: "堆疊長條圖", scatter: "散布圖", timeline: "時間軸" };
  const daysAgo = (d) => (new Date(D.TODAY) - new Date(d)) / 864e5;
  const median = (a) => { a = a.slice().sort((x, y) => x - y); const m = a.length >> 1; return a.length ? (a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2) : null; };
  const coIdFromName = (name) => {
    if (!name) return null;
    const s = String(name).trim();
    const dr = DR();
    if (dr && dr.COMPANY_PROFILES) {
      if (dr.COMPANY_PROFILES[s]) return s;
      for (const [id, p] of Object.entries(dr.COMPANY_PROFILES)) {
        if (p.nameZh === s || p.nameEn === s || p.nameZh.replace("人壽", "") === s) return id;
      }
    }
    const co = (D.COMPANIES || []).find((c) => c.id === s || c.name === s || c.name.replace("人壽", "") === s);
    return co ? co.id : null;
  };
  const metricFor = (datasetId, field, aggFn, rows) => {
    if (aggFn === "count") return null;
    if (aggFn === "share") return "kpi_rate";
    const f = String(field || "");
    if (!f || datasetId === "macro_cbc") return null;
    if (/^(張數|筆數|數量|年度|人數|樣本數|人口|優先度|變動率排名|上架銀行數|銷售中商品數|系列數|外幣商品數|近12月新核准|近12月修正)$/.test(f)) return null;
    if (/前置費用|保費費用/.test(f)) return "front_fee";
    if (/解約費用/.test(f)) return "surrender_rate";
    if (/管理費|後收/.test(f)) return "back_fee";
    if (/宣告利率/.test(f)) return "declared_rate";
    if ((datasetId === "rates_company" || datasetId === "rates_trend") && /最低|25%|中位數|75%|最高/.test(f)) return "declared_rate";
    if (datasetId === "company_indicators" && /變動率|繼續率/.test(f)) return "kpi_rate";
    if (/年增率|占比|核貸成數|扶養比|有的比例/.test(f)) return "kpi_rate";
    if (f === "平均利率(%)" || f === "利率(%)") return "declared_rate";
    if (datasetId === "macro_monthly" && f === "數值" && Array.isArray(rows) && rows.length && rows.every((r) => r.單位 === "%")) return "declared_rate";
    return null;
  };
  const agg = (fn, vals, metric, datasetId) => {
    if (fn === "count") return vals.length;
    if (fn === "share") {
      const v = vals.filter((x) => x != null && x !== "");
      if (!v.length) return null;
      const pct = (v.filter((x) => x === "有" || x === "是" || x === true).length / v.length) * 100;
      if (DR()) { const rule = DR().resolveRule(metric || "kpi_rate", { mode: "unified" }); return DR().roundNum(pct, rule.digits, rule.method); }
      return Math.round(pct * 100) / 100;
    }
    const n = vals.filter((x) => typeof x === "number");
    if (!n.length) return null;
    const r = { sum: n.reduce((a, b) => a + b, 0), avg: n.reduce((a, b) => a + b, 0) / n.length, median: median(n), min: Math.min(...n), max: Math.max(...n) }[fn];
    if (r == null) return null;
    if (metric && DR()) {
      const rule = DR().resolveRule(metric, { mode: "unified" });
      return DR().roundNum(r, rule.digits, rule.method);
    }
    if (datasetId === "macro_cbc") return DR() ? DR().roundNum(r, 3) : Math.round(r * 1000) / 1000;
    return DR() ? DR().roundNum(r, 2) : Math.round(r * 100) / 100;
  };
  const AGG_NAME = { count: "張數／則數", sum: "合計", avg: "平均", median: "中位數", min: "最小", max: "最大", share: "有的比例(%)", none: "" };
  // 數字比大小；日期、月份（2024-01）等非數字用字串比
  const cmp = (v, x) => (isNaN(+v) || isNaN(+x) || v === "" || x === "" ? String(v).localeCompare(String(x)) : +v - +x);
  const match = (row, f) => {
    const v = row[f.field], x = f.value;
    switch (f.op) {
      case "=": return String(v) === String(x);
      case "!=": return String(v) !== String(x);
      case "in": return (Array.isArray(x) ? x : [x]).map(String).includes(String(v));
      case "contains": return v != null && String(v).includes(String(x));
      case ">": return v != null && cmp(v, x) > 0;
      case ">=": return v != null && cmp(v, x) >= 0;
      case "<": return v != null && cmp(v, x) < 0;
      case "<=": return v != null && cmp(v, x) <= 0;
      case "within_days": return v != null && daysAgo(v) <= +x && daysAgo(v) >= -1;
      default: return true;
    }
  };

  // 模型有時把 dataset、filters 放進 mindmap／table 物件裡：先拉到最外層再檢查
  const normalize = (plan) => {
    if (!plan || typeof plan !== "object") return plan;
    for (const k of ["mindmap", "table", "flow"]) {
      const o = plan[k];
      if (o && typeof o === "object") {
        if (!plan.dataset && o.dataset) plan.dataset = o.dataset;
        if (!(plan.filters || []).length && Array.isArray(o.filters)) plan.filters = o.filters;
      }
    }
    return plan;
  };
  // 檢查 AI 給的計畫：資料集、欄位都要存在；不合格就當成「找不到」並說明
  const check = (plan) => {
    if (!plan || typeof plan !== "object" || !KINDS.includes(plan.kind)) return T("AI 回傳的計畫格式不正確");
    if (plan.kind === "none" || plan.kind === "flow") return null;
    if (plan.kind === "mindmap" && !plan.dataset) return (plan.mindmap || {}).tree ? null : T("AI 沒有給心智圖的內容");
    const ds = dsById(plan.dataset); if (!ds) return T("資料庫裡沒有「{d}」這份資料", { d: plan.dataset });
    const keys = new Set(fieldsOf(ds).map((f) => f.key));
    const used = [plan.x, plan.y, plan.series, plan.label].concat((plan.filters || []).map((f) => f.field))
      .concat(plan.kind === "mindmap" ? ((plan.mindmap || {}).levels || []).concat([(plan.mindmap || {}).leaf]) : [])
      .concat(plan.kind === "table" ? [plan.table && plan.table.rows !== "none" ? plan.table.rows : null].concat(((plan.table || {}).columns || []).map((c) => c.field)) : []).filter(Boolean);
    const bad = used.filter((k) => !keys.has(k));
    if (bad.length) return T("「{d}」沒有這些欄位：{f}", { d: ds.name, f: [...new Set(bad)].join("、") });
    if (plan.kind === "chart" && !CHARTS.includes(plan.chart)) return T("不支援的圖型：{c}", { c: plan.chart });
    if (plan.kind === "chart" && !plan.x) return T("AI 沒有指定要分組的欄位");
    if (plan.kind === "chart" && plan.chart === "scatter" && !plan.y) return T("散布圖需要兩個數字欄位");
    if (plan.kind === "table" && !((plan.table || {}).columns || []).length) return T("AI 沒有指定比較表的欄位");
    return null;
  };

  // 計算：回傳 { view（給畫圖）, table（給 Excel／資料表／AI 結論）, n（篩選後筆數）, missing（缺值筆數） }
  const compute = (plan) => {
    const ds = dsById(plan.dataset);
    let rows = ds.rows.filter((r) => (plan.filters || []).every((f) => match(r, f)));
    const n = rows.length, fn = AGGS.includes(plan.agg) ? plan.agg : plan.y ? "avg" : "count";
    const missing = plan.y && fn !== "count" ? rows.filter((r) => r[plan.y] == null || r[plan.y] === "").length : 0;
    const groups = (key) => { const m = new Map(); rows.forEach((r) => { const k = r[key] == null || r[key] === "" ? "（未載明）" : String(r[key]); (m.get(k) || m.set(k, []).get(k)).push(r); }); return m; };
    const yMetric = metricFor(plan.dataset, plan.y, fn, rows);
    const val = (rs) => agg(fn, fn === "count" ? rs : rs.map((r) => r[plan.y]), yMetric, plan.dataset);
    const yName = plan.y ? `${plan.y}${fn !== "none" && fn !== "count" ? `・${AGG_NAME[fn]}` : ""}` : AGG_NAME.count;
    const sortIt = (a) => (plan.sort === "asc" ? a.sort((x, y) => (x.value ?? -Infinity) - (y.value ?? -Infinity)) : plan.sort === "none" ? a : a.sort((x, y) => (y.value ?? -Infinity) - (x.value ?? -Infinity)));
    const lim = (a) => a.slice(0, Math.min(+plan.limit || 30, 60));

    if (plan.kind === "mindmap") {   // 依資料分層：每一層是一個欄位，最後一層列出項目（太多就只列前幾個）
      const mm = plan.mindmap || {}, levels = (mm.levels || []).slice(0, 3);
      let leaf = mm.leaf, maxBranch = 8, simplified = false;
      const build = (rs, depth) => {
        if (depth >= levels.length) {
          if (!leaf) return [];
          const ids = new Map(); rs.forEach((r) => { const k = r[leaf]; if (k != null && k !== "" && !ids.has(String(k))) ids.set(String(k), r._id); });
          const names = [...ids.keys()];   // 完整標題交給繪圖時依寬度截斷（滑過看全文），並帶編號讓項目可以點開
          return names.slice(0, 5).map((l) => ({ label: l, id: ids.get(l) })).concat(names.length > 5 ? [{ label: T("…等 {n} 項", { n: names.length }), more: true }] : []);
        }
        const g = new Map(); rs.forEach((r) => { const k = r[levels[depth]] == null || r[levels[depth]] === "" ? "（未載明）" : String(r[levels[depth]]); (g.get(k) || g.set(k, []).get(k)).push(r); });
        return [...g].sort((a, b) => b[1].length - a[1].length).slice(0, maxBranch).map(([k, sub]) => ({ label: `${k.length > 24 ? k.slice(0, 24) + "…" : k}（${sub.length}）`, children: build(sub, depth + 1) }));
      };
      // 節點太多就看不清楚：先拿掉最後一層的項目名稱，還是太多就減少每層的分支數
      const size = (nd) => 1 + (nd.children || []).reduce((a, c) => a + size(c), 0);
      let tree = { label: mm.root || plan.title || ds.name, children: build(rows, 0) };
      if (size(tree) > 45 && leaf) { leaf = null; simplified = true; tree.children = build(rows, 0); }
      while (size(tree) > 45 && maxBranch > 3) { maxBranch--; simplified = true; tree.children = build(rows, 0); }
      const flat = []; const walk = (nd, path) => { (nd.children || []).forEach((c) => { flat.push(path.concat(c.label)); walk(c, path.concat(c.label)); }); }; walk(tree, []);
      const cols = levels.concat(mm.leaf ? [mm.leaf] : []);   // 資料表／Excel 一律列完整清單（不受心智圖簡化影響）
      const colMetrics = cols.map((k) => metricFor(plan.dataset, k, "none", rows));
      return { n, missing: 0, simplified, colMetrics, view: { tree }, table: [cols, ...rows.map((r) => cols.map((k) => r[k] ?? null))] };
    }
    if (plan.kind === "table") {
      const tb = plan.table || {}, cols = (tb.columns || []).slice(0, 10);
      if (!tb.rows || tb.rows === "none") {   // 逐筆列出（例如比較幾張商品）
        const head = cols.map((c) => c.field);
        const colMetrics = head.map((k) => metricFor(plan.dataset, k, "none", rows));
        const body = lim(rows).map((r) => head.map((k) => r[k] ?? null));
        return { table: [head, ...body], n, missing, colMetrics, view: { head, body, colMetrics } };
      }
      const head = [tb.rows].concat(cols.map((c) => (c.agg === "count" ? T("數量") : `${c.field}${c.agg && c.agg !== "none" ? `・${AGG_NAME[c.agg] || c.agg}` : ""}`)));
      const colMetrics = [null].concat(cols.map((c) => metricFor(plan.dataset, c.field, c.agg || "count", rows)));
      const body = lim([...groups(tb.rows)].map(([k, rs]) => ({ k, value: rs.length, cells: cols.map((c, ci) => agg(c.agg || "count", c.agg === "count" ? rs : rs.map((r) => r[c.field]), colMetrics[ci + 1], plan.dataset)) })))
        .map((x) => [x.k, ...x.cells]);
      return { table: [head, ...body], n, missing, colMetrics, view: { head, body, colMetrics } };
    }
    if (plan.chart === "scatter") {
      const pts = rows.filter((r) => typeof r[plan.x] === "number" && typeof r[plan.y] === "number").slice(0, 400)
        .map((r) => ({ x: r[plan.x], y: r[plan.y], label: String(r[plan.label] || r.商品 || r.公司 || ""), short: null, self: r.法巴自家 === "是", series: plan.series ? r[plan.series] : null }));
      const colMetrics = [null, metricFor(plan.dataset, plan.x, "none", rows), metricFor(plan.dataset, plan.y, "none", rows)].concat(plan.series ? [null] : []);
      return { n, missing: rows.length - pts.length, metric: colMetrics[2], colMetrics, view: { pts }, table: [[plan.label || "項目", plan.x, plan.y, plan.series || ""].filter(Boolean), ...pts.map((p) => [p.label, p.x, p.y].concat(plan.series ? [p.series] : []))] };
    }
    if (plan.chart === "timeline") {
      const items = rows.filter((r) => r[plan.x]).sort((a, b) => (a[plan.x] < b[plan.x] ? 1 : -1)).slice(0, Math.min(+plan.limit || 40, 80))
        .map((r) => ({ d: r[plan.x], label: String(r[plan.label] || r.標題 || r.商品 || ""), cat: plan.series ? String(r[plan.series] ?? "—") : null, id: r._id }));
      return { n, missing: 0, colMetrics: [], view: { items }, table: [[plan.x, plan.label || "項目"].concat(plan.series ? [plan.series] : []), ...items.map((i) => [i.d, i.label].concat(plan.series ? [i.cat] : []))] };
    }
    if (plan.chart === "line" || plan.chart === "stacked") {
      const xs = [...groups(plan.x).keys()].sort();
      const sers = plan.series ? [...groups(plan.series)].map(([k, rs]) => ({ k, total: rs.length })).sort((a, b) => b.total - a.total).slice(0, 8).map((s) => s.k) : [yName];
      const cell = (x, s) => { const rs = rows.filter((r) => String(r[plan.x] ?? "（未載明）") === x && (!plan.series || String(r[plan.series] ?? "（未載明）") === s)); return rs.length ? val(rs) : null; };
      let cats = plan.chart === "line" ? xs : sortIt(xs.map((x) => ({ k: x, value: sers.reduce((a, s) => a + (cell(x, s) || 0), 0) }))).map((x) => x.k);
      cats = plan.chart === "stacked" ? lim(cats.map((k) => ({ k }))).map((x) => x.k) : cats;
      const grid = cats.map((x) => sers.map((s) => cell(x, s)));
      const colMetrics = [null].concat(sers.map(() => yMetric));
      return { n, missing, metric: yMetric, colMetrics, view: { cats, sers, grid, yName }, table: [[plan.x].concat(sers), ...cats.map((x, i) => [x, ...grid[i]])] };
    }
    // bar
    const items = lim(sortIt([...groups(plan.x)].map(([k, rs]) => ({ k, value: val(rs), n: rs.length }))).filter((x) => x.value != null));
    const colMetrics = [null, yMetric, null];
    return { n, missing, metric: yMetric, colMetrics, view: { items, yName }, table: [[plan.x, yName, "筆數"], ...items.map((i) => [i.k, i.value, i.n])] };
  };

  // ================= 畫圖 =================
  const fmt = (v) => (v == null ? "—" : typeof v === "number" ? R.fmt(v, Number.isInteger(v) ? 0 : 2) : String(v));
  const fmtVal = (v, metric, opts) => {
    if (v == null || v === "") return "—";
    if (typeof v !== "number" || !isFinite(v)) return String(v);
    if (metric) {
      if (DR()) return DR().formatMetric(v, metric, Object.assign({ mode: "unified" }, opts));
      const d = metric === "front_fee" || metric === "surrender_rate" ? (Number.isInteger(v) ? 0 : 2) : 2;
      const u = opts && opts.unit !== undefined ? opts.unit : "%";
      return R.fmt(v, d) + u;
    }
    return R.fmt(v, Number.isInteger(v) ? 0 : 2);
  };
  const fmtCell = (v, colIdx, row, head, colMetrics) => {
    if (v == null || v === "") return "—";
    if (typeof v !== "number") return String(v);
    if (head && head[colIdx] === "年度" && Number.isInteger(v)) return String(v);
    const m = colMetrics && colMetrics[colIdx];
    if (!m) return fmt(v);
    const coIdx = head ? head.findIndex((h) => h === "公司" || h === "保險公司") : -1;
    const coId = coIdx >= 0 && row ? coIdFromName(row[coIdx]) : null;
    return fmtVal(v, m, coId ? { company: coId, mode: "company" } : { mode: "unified" });
  };
  const isSelfLabel = (s) => /法巴/.test(String(s));
  const legend = (sers) => `<div class="cl-legend">${sers.map((s, i) => `<span><i style="background:${COLORS[i % COLORS.length]}"></i>${esc(s)}</span>`).join("")}</div>`;

  const drawChart = (el, plan, res) => {
    const v = res.view;
    const fmtY = (x) => fmtVal(x, res.metric, { mode: "unified" });
    if (plan.chart === "bar") {
      if (!v.items.length) return false;
      R.hbar(el, v.items.map((i) => ({ label: i.k, value: i.value, self: isSelfLabel(i.k), color: isSelfLabel(i.k) ? "var(--self)" : "var(--accent)", note: T("{n} 筆", { n: i.n }) })), { fmt: fmtY });
      return true;
    }
    if (plan.chart === "line") {
      if (!v.cats.length) return false;
      R.lineChart(el, { labels: v.cats, series: v.sers.map((s, i) => ({ name: s, short: s.replace("人壽", ""), values: v.grid.map((g) => g[i]), color: isSelfLabel(s) ? "var(--self)" : COLORS[i % COLORS.length], strong: isSelfLabel(s) })),
        yFmt: (x) => fmtY(res.metric ? x : Math.round(x * 100) / 100), width: 900, legend: v.sers.length > 1 });
      return true;
    }
    if (plan.chart === "stacked") {
      if (!v.cats.length) return false;
      const tot = v.grid.map((g) => g.reduce((a, b) => a + (b || 0), 0)), max = Math.max(...tot, 1), pct = !!plan.percent;
      el.innerHTML = legend(v.sers) + `<div class="cl-stack">${v.cats.map((c, r) => `<div class="cl-srow"><span class="cl-slab ${isSelfLabel(c) ? "self" : ""}">${esc(c)}</span>
        <span class="cl-sbar" style="width:${pct ? 100 : (tot[r] / max) * 100}%">${v.sers.map((s, i) => { const x = v.grid[r][i] || 0; return x ? `<span title="${esc(`${c}｜${s}：${fmtY(x)}`)}" style="flex:${x};background:${COLORS[i % COLORS.length]}"></span>` : ""; }).join("")}</span>
        <span class="cl-stot tnum">${fmtY(tot[r])}</span></div>`).join("")}</div>`;
      return true;
    }
    if (plan.chart === "scatter") {
      if (!v.pts.length) return false;
      R.scatter(el, v.pts.map((p, i) => ({ ...p, id: "s" + i, hl: false })), { xName: plan.x, yName: plan.y });
      return true;
    }
    if (plan.chart === "timeline") {
      if (!v.items.length) return false;
      // 由舊到新、編號；每一則一個顏色，左右交錯（手機版改成單邊）
      const items = v.items.slice().reverse();
      const dt = (d) => { const m = String(d).match(/^(\d{4})-(\d{2})(?:-(\d{2}))?/); return m ? { big: m[3] ? `${+m[2]}/${+m[3]}` : `${+m[2]} 月`, year: m[1] } : { big: String(d), year: "" }; };
      el.innerHTML = `<ol class="cl-tl2">${items.map((i, k) => { const c = TL_COLORS[k % TL_COLORS.length], d = dt(i.d), side = k % 2 ? "r" : "l";
        const text = i.id && /^[NG]/.test(i.id) ? `<button type="button" class="linklike tl2-text" data-open="${esc(i.id)}">${esc(i.label)}</button>` : `<span class="tl2-text">${esc(i.label)}</span>`;
        return `<li class="tl2-${side}" style="--c:${c}"><div class="tl2-body"><span class="tl2-pill">${esc(i.cat || d.year || T("事件"))}</span>
          <div class="tl2-date tnum">${esc(d.big)}<small>${esc(d.year)}</small></div>${text}</div>
          <span class="tl2-dash" aria-hidden="true"></span><span class="tl2-num tnum">${k + 1}</span></li>`; }).join("")}</ol>`;
      el.querySelectorAll("[data-open]").forEach((b) => (b.onclick = () => (/^N/.test(b.dataset.open) ? R.openNews(b.dataset.open) : R.openReg(b.dataset.open))));
      return true;
    }
    return false;
  };

  const drawTable = (el, res) => {
    const { head, body } = res.view;
    if (!body.length) return false;
    // 比較表：每一欄數字最大標粗、最小標淡；文字欄位各列不同就標底色
    const colStat = head.map((_, j) => { const nums = body.map((r) => r[j]).filter((x) => typeof x === "number"); const txt = new Set(body.map((r) => String(r[j] ?? "")));
      return { max: nums.length > 1 ? Math.max(...nums) : null, min: nums.length > 1 ? Math.min(...nums) : null, diff: !nums.length && txt.size > 1 }; });
    el.innerHTML = `<div class="tw"><table class="t cl-t"><thead><tr>${head.map((h) => `<th scope="col">${esc(h)}</th>`).join("")}</tr></thead><tbody>${body.map((r) => `<tr class="${r.some(isSelfLabel) ? "self" : ""}">${r.map((x, j) => {
      const s = colStat[j], cls = typeof x === "number" ? `num${x === s.max ? " cl-max" : x === s.min ? " cl-min" : ""}` : s.diff && j ? "cl-diff" : "";
      return `<td class="${cls}">${esc(fmtCell(x, j, r, head, res.colMetrics))}</td>`; }).join("")}</tr>`).join("")}</tbody></table></div>`;
    return true;
  };

  // 流程圖：AI 給節點與連線（不含數字），這裡轉成 mermaid 畫出來
  const mermaidCode = (flow) => {
    const id = (s) => "n" + String(s).replace(/[^A-Za-z0-9_]/g, "_");
    const lab = (s) => String(s || "").replace(/["<>{}[\]()|#;`]/g, " ").slice(0, 60);
    const shape = (n) => ({ start: `(["${lab(n.label)}"])`, end: `(["${lab(n.label)}"])`, decision: `{"${lab(n.label)}"}` }[n.type] || `["${lab(n.label)}"]`);
    const lr = flow.direction === "LR" && (flow.nodes || []).length <= 6;   // 步驟多的橫向流程圖會太寬，改成直向
    const lines = [`flowchart ${lr ? "LR" : "TD"}`]
      .concat((flow.nodes || []).slice(0, 40).map((n) => `  ${id(n.id)}${shape(n)}`))
      .concat((flow.edges || []).slice(0, 60).map((e) => `  ${id(e.from)} -->${e.label ? `|"${lab(e.label)}"|` : ""} ${id(e.to)}`));
    return lines.join("\n");
  };
  let mmSeq = 0;
  // 流程圖、心智圖點了用大視窗看原尺寸（開會投影用）
  const zoomable = (el, plan) => {
    const box = el.querySelector(".cl-flow"); if (!box) return;
    box.style.cursor = "zoom-in";
    box.onclick = () => R.openSheet({ title: esc(plan.title || ""), wide: true, modal: true, body: `<div class="cl-zoom">${box.innerHTML}</div>`, mount: (sh) => bindMindLinks(sh) });
  };
  const mermaidInit = async () => {
    await R.loadScript(MERMAID);
    const dark = (() => { const c = getComputedStyle(document.body).backgroundColor.match(/\d+/g) || [255, 255, 255]; return (+c[0] + +c[1] + +c[2]) / 3 < 128; })();
    window.mermaid.initialize({ startOnLoad: false, theme: dark ? "dark" : "default", securityLevel: "strict", themeVariables: { fontSize: "15px" }, flowchart: { htmlLabels: false, useMaxWidth: false, nodeSpacing: 40, rankSpacing: 50 }, mindmap: { useMaxWidth: true } });
  };
  // 心智圖：自己畫 SVG（左右展開的邏輯圖，類似 XMind），用網站配色、跟著深淺色模式
  // 中心是實心圓角框；第一層分類是淡色膠囊＋數量；項目是文字＋同色底線，點了打開原始情報；「…等 N 項」是灰色斜體
  let mmCtx;
  const textW = (s, font) => { mmCtx = mmCtx || document.createElement("canvas").getContext("2d"); mmCtx.font = font; return mmCtx.measureText(s).width * 1.05; }; // 多留 5%：canvas 與 SVG 的中文備援字型可能不同
  const fitText = (s, max, font) => { s = String(s); if (textW(s, font) <= max) return s; while (s.length > 1 && textW(s + "…", font) > max) s = s.slice(0, -1); return s + "…"; };
  const MM_PAL = ["var(--s1)", "var(--s2)", "var(--s3)", "var(--s4)", "var(--s5)", "var(--s7)", "var(--s8)", "var(--s6)"];
  const mindSVG = (tree, oneSide) => {
    const FF = getComputedStyle(document.body).fontFamily || "sans-serif";
    const metric = (nd, d) => {
      const lab = String(nd.label || ""), m = lab.match(/^(.*?)（(\d+)）$/), name = m ? m[1] : lab, cnt = m ? m[2] : null;
      if (d === 0) {   // 中心：太長就分兩行（每行最多約 260px）
        const f = `600 18px ${FF}`;
        if (textW(name, f) <= 260) return { kind: "root", lines: [name], full: name, f, w: textW(name, f) + 44, h: 50 };
        let cut = Math.ceil(name.length / 2); const brk = name.slice(0, cut + 3).search(/[：:、，,（(的與和]\S*$/); if (brk > name.length / 3) cut = brk + 1;
        const lines = [fitText(name.slice(0, cut), 260, f), fitText(name.slice(cut), 260, f)];
        return { kind: "root", lines, full: name, f, w: Math.max(...lines.map((l) => textW(l, f))) + 44, h: 72 };
      }
      if (nd.more || /^…/.test(name)) { const f = `italic 13px ${FF}`; return { kind: "more", t: name, f, w: textW(name, f) + 6, h: 24 }; }
      if (d === 1 || (nd.children || []).length) {
        const f = `600 ${d === 1 ? 15 : 14}px ${FF}`, fc = `600 12px ${FF}`, t = fitText(name, 220, f), cw = cnt ? textW(cnt, fc) + 14 : 0;
        return { kind: "branch", t, full: name, f, fc, cnt, cw, w: textW(t, f) + 30 + (cnt ? cw + 8 : 0), h: d === 1 ? 38 : 32 };
      }
      const f = `14px ${FF}`, t = fitText(cnt ? `${name}（${cnt}）` : name, 240, f);   // 最後一層的分類也保留數量
      return { kind: "leaf", t, full: name, f, id: nd.id, w: textW(t, f) + 12, h: 28 };
    };
    const lay = (nd, d) => {
      nd._m = metric(nd, d); const ch = d < 4 ? nd.children || [] : [];
      if (!ch.length) return (nd._h = nd._m.h);
      nd._gap = ch.some((c) => (c.children || []).length) ? 14 : 2;
      const sum = ch.reduce((t, c) => t + lay(c, d + 1), 0) + nd._gap * (ch.length - 1);
      return (nd._h = Math.max(nd._m.h, sum));
    };
    lay(tree, 0);
    // 第一層分支依序分到左右兩邊（放到目前比較短的那一邊），讓兩邊高度接近
    const kids = tree.children || [], side = { 1: [], [-1]: [] }, hs = { 1: 0, [-1]: 0 }, G1 = 22;
    kids.forEach((c) => { const k = oneSide || hs[1] <= hs[-1] ? 1 : -1; side[k].push(c); hs[k] += c._h + (side[k].length > 1 ? G1 : 0); });
    const out = { lines: [], nodes: [] }, H = Math.max(hs[1], hs[-1], 60), cy = H / 2, R0 = tree._m;
    let minX = -R0.w / 2, maxX = R0.w / 2;
    const curve = (x1, y1, x2, y2, col, w) => { const mx = (x1 + x2) / 2; out.lines.push(`<path d="M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="round" opacity=".85"/>`); };
    const place = (nd, d, x, y, s, col, px, py) => {
      const m = nd._m, x0 = s > 0 ? x : x - m.w, x1 = x0 + m.w; minX = Math.min(minX, x0); maxX = Math.max(maxX, x1);
      const tip = m.full && m.full !== m.t ? `<title>${esc(m.full)}</title>` : "";
      if (m.kind === "leaf" || m.kind === "more") {
        const base = y + 9;   // 項目文字坐在底線上，連線接到底線靠近父節點的那一端
        curve(px, py, s > 0 ? x0 : x1, base, col, 1.4);
        if (m.kind === "leaf") out.lines.push(`<line x1="${x0}" x2="${x1}" y1="${base}" y2="${base}" stroke="${col}" stroke-width="1.4" stroke-linecap="round"/>`);
        const link = m.id && /^[NGP]/.test(m.id);
        out.nodes.push(`<g${link ? ` class="mm-link" data-open="${esc(m.id)}" tabindex="0" role="button"` : ""}>${tip}<text x="${x0 + 6}" y="${y + 2}" dominant-baseline="central" style="font:${m.f}" fill="${m.kind === "more" ? "var(--muted)" : "var(--ink)"}">${esc(m.t)}</text>${link ? `<rect x="${x0}" y="${y - 14}" width="${m.w}" height="28" fill="transparent"/>` : ""}</g>`);
        return;
      }
      curve(px, py, s > 0 ? x0 : x1, y, col, d === 1 ? 2.4 : 1.8);
      out.nodes.push(`<g>${tip}<rect x="${x0}" y="${y - m.h / 2}" width="${m.w}" height="${m.h}" rx="${m.h / 2}" fill="${col}" fill-opacity=".13" stroke="${col}" stroke-width="1.5"/>
        <text x="${x0 + 15}" y="${y + 1}" dominant-baseline="central" style="font:${m.f}" fill="var(--ink)">${esc(m.t)}</text>
        ${m.cnt ? `<rect x="${x1 - m.cw - 8}" y="${y - 10}" width="${m.cw}" height="20" rx="10" fill="${col}"/><text x="${x1 - 8 - m.cw / 2}" y="${y + 1}" text-anchor="middle" dominant-baseline="central" style="font:${m.fc}" fill="#fff">${m.cnt}</text>` : ""}</g>`);
      const ch = d < 4 ? nd.children || [] : []; if (!ch.length) return;
      const sum = ch.reduce((t, c) => t + c._h, 0) + nd._gap * (ch.length - 1), nx = s > 0 ? x1 + 40 : x0 - 40, ax = s > 0 ? x1 : x0;
      let yy = y - sum / 2;
      ch.forEach((c) => { place(c, d + 1, nx, yy + c._h / 2, s, col, ax, y); yy += c._h + nd._gap; });
    };
    [1, -1].forEach((s) => {
      let yy = cy - hs[s] / 2;
      side[s].forEach((c) => { const col = MM_PAL[kids.indexOf(c) % MM_PAL.length]; place(c, 1, s * (R0.w / 2 + 64), yy + c._h / 2, s, col, s * R0.w / 2, cy); yy += c._h + G1; });
    });
    const rl = R0.lines, root = `<g>${R0.full !== rl.join("") ? `<title>${esc(R0.full)}</title>` : ""}<rect x="${-R0.w / 2}" y="${cy - R0.h / 2}" width="${R0.w}" height="${R0.h}" rx="14" fill="var(--accent)"/>${rl.map((l, i) => `<text x="0" y="${cy + 1 + (i - (rl.length - 1) / 2) * 24}" text-anchor="middle" dominant-baseline="central" style="font:${R0.f}" fill="var(--accent-ink)">${esc(l)}</text>`).join("")}</g>`;
    const pad = 32, W = maxX - minX + pad * 2, HH = H + pad * 2;
    return `<svg class="mm-svg" viewBox="${minX - pad} ${-pad} ${W} ${HH}" width="${Math.round(W)}" style="max-width:100%;height:auto" role="img" aria-label="${esc(tree.label || "")}">${out.lines.join("")}${root}${out.nodes.join("")}</svg>`;
  };
  const bindMindLinks = (el) => el.querySelectorAll(".mm-link").forEach((g) => {
    const go = (e) => { e.stopPropagation(); const id = g.dataset.open; if (/^N/.test(id)) R.openNews(id); else if (/^G/.test(id)) R.openReg(id); else if (R.openProduct) { R.closeLayer && R.closeLayer(); R.openProduct(id); } };
    g.onclick = go; g.onkeydown = (e) => { if (e.key === "Enter") go(e); };
  });
  const drawMindmap = async (el, plan, res) => {
    const tree = res ? res.view.tree : (plan.mindmap || {}).tree;
    if (!tree || !(tree.children || []).length) return false;
    // 先畫左右展開；放不下就改成單邊（中心在左、分支往右），寬度約減半
    el.innerHTML = `<div class="cl-flow cl-mind" title="${T("點空白處放大；點項目打開原始情報")}">${mindSVG(tree)}</div><div class="note" style="text-align:center">${T("點空白處放大；點項目打開原始情報；滑過被截短的文字可看全文")}</div>`;
    // 節點多時整張圖會被縮到字太小：最多縮到原尺寸的 75%，再寬就左右捲動
    const cw = el.clientWidth;
    if (cw && +el.querySelector(".mm-svg").getAttribute("width") > cw) el.querySelector(".cl-mind").innerHTML = mindSVG(tree, true);
    const svg = el.querySelector(".mm-svg"), w0 = +svg.getAttribute("width");
    if (cw && w0 > cw / 0.75) { svg.style.maxWidth = "none"; svg.setAttribute("width", Math.round(w0 * 0.75)); }
    bindMindLinks(el);
    zoomable(el, plan);
    return true;
  };
  const drawFlow = async (el, plan) => {
    const f = plan.flow || {};
    if (!(f.nodes || []).length) return false;
    await mermaidInit();
    const { svg } = await window.mermaid.render(`clmm${++mmSeq}`, mermaidCode(f));
    el.innerHTML = `<div class="cl-flow" title="${T("點圖放大")}">${svg}</div><div class="note" style="text-align:center">${T("點圖可放大")}</div>`;
    zoomable(el, plan);
    return true;
  };

  // ================= AI =================
  const PLAN_RULES = `你是保險公司內部的資料製圖助手。使用者用中文提問，你要決定怎麼用「下列資料庫」回答，只回覆一個 JSON 物件（不要其他文字）。
你只負責挑資料、篩選、分組與圖型；數字會由程式依你的計畫計算，所以你不可以自己寫任何數字。

JSON 格式：
{"kind":"chart|table|flow|none",
 "chart":"bar|line|stacked|scatter|timeline（kind=chart 時）",
 "dataset":"資料 id（kind=chart 或 table 時）",
 "filters":[{"field":"欄位","op":"= | != | in | contains | > | >= | < | <= | within_days","value":值或陣列}],
 "x":"分類或時間欄位（散布圖是數字欄位；時間軸是日期欄位）","y":"數值欄位或 null","agg":"count|sum|avg|median|min|max|share|none",
 "series":"分色的欄位或 null（折線多條線、堆疊、時間軸分類）","label":"散布圖點名稱或時間軸文字的欄位",
 "sort":"desc|asc|none","limit":數字,"percent":true/false（堆疊是否改成 100%）,
 "table":{"rows":"分組欄位，或 none 表示逐筆列出","columns":[{"field":"欄位","agg":"count|sum|avg|median|min|max|share|none"}]}（kind=table 時）,
 "flow":{"direction":"LR|TD","nodes":[{"id":"a","label":"步驟","type":"start|step|decision|end"}],"edges":[{"from":"a","to":"b","label":"可省略"}],"basis":"資料庫|一般知識"}（kind=flow 時）,
 "mindmap":{"root":"中心主題","levels":["第一層分支用的欄位","第二層（可省略）"],"leaf":"最後列出項目用的欄位（可省略）","tree":{"label":"中心","children":[{"label":"分支","children":[…]}]},"basis":"資料庫|一般知識"}（kind=mindmap 時；用資料庫整理時給 dataset、filters、levels、leaf，不要給 tree；腦力激盪或概念整理才給 tree 並 basis=一般知識）,
 "title":"圖表標題（繁體中文）",
 "reason":"kind=none 時：資料庫缺什麼、為什麼回答不了",
 "alternatives":["kind=none 時：2～3 個用現有資料「答得了」的相近問題"]}

規則：
- 只能用下列資料 id 與欄位名稱（要一字不差）。問題需要的資料不在資料庫裡（例如銷售量、市占率金額、分紅實現率、客戶資料、資料期間以外的時間），一定要回 kind=none 並說明，不可以拿別的欄位硬湊（心智圖、流程圖例外，見下）。
- 比較幾家公司或幾張商品的多個項目 → kind=table。「有／無」欄位要算比例用 agg=share。
- 時間趨勢用 line；各分類比大小用 bar；組成用 stacked；兩個數字的關係用 scatter；事件先後用 timeline。
- 心智圖、整理、分類、面向、腦力激盪 → kind=mindmap；能用資料庫欄位分層就用資料庫（例如情報依分類、商品依公司與險種細類）。
- 心智圖是概念整理（設計重點、考量面向、影響因素、策略、優缺點），或資料庫沒有對應欄位時，不要回 kind=none：改用一般知識給 mindmap.tree（2～3 層、每個分支 2～5 項、每個標籤 12 字內），basis=一般知識；畫面會標示「依一般知識」。
- 流程、步驟、機制、架構 → kind=flow；內容來自資料庫（例如法規或條款文字）basis=資料庫，否則 basis=一般知識。
- 「近 N 天」用 op=within_days。「投資型」商品的險種欄位值是「投資型」。

資料庫：
`;
  const MINDMAP_Q = /心智圖|mind\s*map|腦力激盪/i;
  const askPlan = async (q, prev, force) => {
    const prompt = `${PLAN_RULES}${catalog()}\n\n${prev ? `上一個計畫（使用者要在這個基礎上修改）：\n${JSON.stringify(prev.plan)}\n上一個問題：${prev.q}\n\n` : ""}今天：${D.TODAY}\n使用者的問題：${q}`
      + (force ? "\n\n資料庫沒有這題需要的欄位。這一題請用一般知識畫概念心智圖：kind=mindmap，給 mindmap.tree（2～3 層、每個分支 2～5 項、每個標籤 12 字內），basis=一般知識，不要回 kind=none。" : "");
    const demo = (EXAMPLES.find((e) => e.q === q) || {}).plan || { kind: "none", reason: T("示範模式只能回答右邊的範例問題。登入 AI 團隊密碼後，就能用任何問題產生圖表。"), alternatives: EXAMPLES.slice(0, 3).map((e) => e.q) };
    const r = await R.AI.run({ feature: "製圖計畫", json: true, prompt, cache: false, demo });
    // 使用者明確要心智圖、AI 卻因為資料庫沒有欄位回 none：再要一次概念心智圖（會標示「依一般知識」）
    if (!force && !r.demo && r.data && r.data.kind === "none" && MINDMAP_Q.test(q)) return askPlan(q, prev, true);
    return { plan: r.data, live: !r.demo };
  };
  const askConclusion = async (q, plan, res) => {
    const ds = dsById(plan.dataset);
    const head = res.table[0];
    const rows = res.table.slice(0, 31).map((r, ri) => (ri === 0 ? r.map(fmt) : r.map((c, j) => fmtCell(c, j, r, head, res.colMetrics))).join("｜")).join("\n");
    const rule = ruleConclusion(plan, res);
    const prompt = `用繁體中文寫 1～2 句結論（70 字內），回答使用者的問題。只能使用下列計算結果的數字，不可以推測或補充結果以外的資訊；資料有缺就說明。\n\n問題：${q}\n資料：${ds.name}（篩選後 ${res.n} 筆${res.missing ? `，其中 ${res.missing} 筆沒有數值` : ""}）\n計算結果：\n${rows}`;
    try { const r = await R.AI.run({ feature: "製圖結論", tier: "quick", prompt, cache: false, demo: rule }); return { text: r.text.trim(), live: !r.demo }; }
    catch (e) { return { text: rule, live: false }; }
  };
  // 沒有 AI 時的結論：最大、最小
  const ruleConclusion = (plan, res) => {
    const t = res.table, body = t.slice(1).filter((r) => typeof r[1] === "number");
    const ranked = plan.chart === "bar" || (plan.kind === "table" && plan.table && plan.table.rows !== "none");
    if (!ranked || body.length < 2) return T("篩選後共 {n} 筆資料。", { n: res.n });
    const s = body.slice().sort((a, b) => b[1] - a[1]);
    return T("{h}最高的是{a}（{av}），最低的是{b}（{bv}）。", { h: t[0][1], a: s[0][0], av: fmtCell(s[0][1], 1, s[0], t[0], res.colMetrics), b: s[s.length - 1][0], bv: fmtCell(s[s.length - 1][1], 1, s[s.length - 1], t[0], res.colMetrics) });
  };

  // ================= 範例（也是示範模式可用的問題；show: true 的才會顯示成按鈕） =================
  const EXAMPLES = [
    { q: "美債 10 年期殖利率與美元利變宣告利率的走勢比較", show: true, plan: { kind: "chart", chart: "line", dataset: "macro_monthly", filters: [{ field: "指標", op: "in", value: ["美國 10 年期公債殖利率", "美元利變宣告利率中位數"] }, { field: "月份", op: ">=", value: "2024-01" }], x: "月份", y: "數值", agg: "avg", series: "指標", title: "美債 10 年期與美元利變宣告利率（%）" } },
    { q: "各公司變額年金保險的前置費用中位數比較", plan: { kind: "chart", chart: "bar", dataset: "products", filters: [{ field: "險種細類", op: "=", value: "變額年金保險" }, { field: "狀態", op: "!=", value: "停售" }], x: "公司", y: "前置費用(%)", agg: "median", sort: "desc", title: "各公司變額年金保險前置費用中位數" } },
    { q: "各公司美元利變宣告利率中位數的走勢", plan: { kind: "chart", chart: "line", dataset: "rates_trend", filters: [], x: "月份", y: "中位數(%)", agg: "avg", series: "公司", title: "美元利變宣告利率中位數走勢" } },
    { q: "各公司銷售中的投資型商品數，依險種細類分", plan: { kind: "chart", chart: "stacked", dataset: "products", filters: [{ field: "險種", op: "=", value: "投資型" }, { field: "狀態", op: "!=", value: "停售" }], x: "公司", series: "險種細類", agg: "count", sort: "desc", title: "各公司銷售中投資型商品（依險種細類）" } },
    { q: "投資型商品的前置費用和解約費用上限有什麼關係", plan: { kind: "chart", chart: "scatter", dataset: "products", filters: [{ field: "險種", op: "=", value: "投資型" }], x: "前置費用(%)", y: "解約費用上限(%)", label: "商品", title: "投資型商品：前置費用 × 解約費用上限" } },
    { q: "近 90 天的競品新商品和宣告利率動態", plan: { kind: "chart", chart: "timeline", dataset: "news", filters: [{ field: "分類", op: "in", value: ["競品新商品", "宣告利率"] }, { field: "日期", op: "within_days", value: 90 }], x: "日期", label: "標題", series: "分類", title: "近 90 天競品新商品與宣告利率動態" } },
    { q: "比較法巴、國泰、富邦變額年金保險的費用與機制", plan: { kind: "table", dataset: "products", filters: [{ field: "險種細類", op: "=", value: "變額年金保險" }, { field: "公司", op: "in", value: ["法巴人壽", "國泰人壽", "富邦人壽"] }, { field: "狀態", op: "!=", value: "停售" }],
      table: { rows: "公司", columns: [{ field: "商品", agg: "count" }, { field: "前置費用(%)", agg: "median" }, { field: "解約費用上限(%)", agg: "median" }, { field: "提解／撥回", agg: "share" }, { field: "加值給付", agg: "share" }, { field: "最低身故保證", agg: "share" }, { field: "停利機制", agg: "share" }] }, title: "法巴、國泰、富邦變額年金保險比較" } },
    { q: "投資型保單的保費從繳費到給付的流程圖", plan: { kind: "flow", title: "投資型保單的保費流向", flow: { direction: "LR", basis: "一般知識", nodes: [
      { id: "a", label: "要保人繳保費", type: "start" }, { id: "b", label: "扣除前置費用", type: "step" }, { id: "c", label: "投入投資標的（保單帳戶價值）", type: "step" }, { id: "d", label: "每月扣保單管理費、保險成本", type: "step" },
      { id: "e", label: "有撥回機制？", type: "decision" }, { id: "f", label: "定期撥回給要保人", type: "step" }, { id: "g", label: "身故、解約或期滿給付", type: "end" }],
      edges: [{ from: "a", to: "b" }, { from: "b", to: "c" }, { from: "c", to: "d" }, { from: "d", to: "e" }, { from: "e", to: "f", label: "有" }, { from: "e", to: "g", label: "無" }, { from: "f", to: "g" }] } } },
    { q: "把近 90 天的情報依分類整理成心智圖", plan: { kind: "mindmap", dataset: "news", filters: [{ field: "日期", op: "within_days", value: 90 }], title: "近 90 天情報（依分類）", mindmap: { root: "近 90 天情報", levels: ["分類"], leaf: "標題", basis: "資料庫" } } },
    { q: "法巴開發新的投資型商品要考慮哪些面向（心智圖）", show: true, plan: { kind: "mindmap", title: "投資型新商品開發的考量面向", mindmap: { basis: "一般知識", tree: { label: "投資型新商品", children: [
      { label: "客群", children: [{ label: "銀行高資產客戶" }, { label: "退休族" }] }, { label: "費用", children: [{ label: "前置費用" }, { label: "解約費用" }, { label: "保單管理費" }] },
      { label: "機制", children: [{ label: "提解／撥回" }, { label: "停利" }, { label: "加值給付" }, { label: "最低身故保證" }] }, { label: "法規", children: [{ label: "投資型保險管理辦法" }, { label: "外幣與高齡銷售規範" }] },
      { label: "通路", children: [{ label: "合作銀行上架" }, { label: "理專教育訓練" }] }] } } } },
    { q: "友邦去年分紅保單的實現率是多少", plan: { kind: "none", reason: "資料庫沒有分紅實現率：目前只收錄銀行上架清單裡友邦分紅保單的名稱、幣別與上架銀行，沒有各公司揭露的紅利實現率。", alternatives: ["哪些公司在銀行上架分紅保單？", "各銀行上架的保險商品數，依保險公司分"] } },
  ];

  // ================= 團隊圖表庫 =================
  const gallery = () => read(G_KEY, []);
  const saveChart = (cur) => {
    const g = gallery(); const id = "c" + Date.now().toString(36);
    g.unshift({ id, title: cur.plan.title || cur.q, q: cur.q, plan: cur.plan, conclusion: cur.conclusion, by: uid(), byName: meName(), at: new Date().toISOString(), snapshot: (R.REAL || { meta: {} }).meta.snapshot_at, live: cur.live });
    store(G_KEY, g.slice(0, 200)); R.audit && R.audit("儲存圖表", cur.plan.title || cur.q);
    return id;
  };
  const chartLink = (id) => `${location.origin}${location.pathname}#chartlab?chart=${id}`;

  // ================= 畫面 =================
  let cur = null;   // 目前的結果 { q, plan, res, conclusion, live, savedId }
  R.ROUTES.chartlab = (v) => {
    const sid = R.param("chart");
    v.innerHTML = `<div class="ph"><div><div class="eyebrow">${T("AI 工具")}</div><h1>${T("AI 製圖助手")}</h1>
      <p>${T("用一句話問，產生圖表、比較表或流程圖。AI 只決定要用哪份資料、怎麼分組、畫什麼圖；所有數字由程式從資料庫計算。資料庫沒有的資料，AI 會直接說明。")}</p></div></div>
      <div class="cl-grid"><div class="stack" style="gap:16px;min-width:0">
        <section class="card"><label class="sr" for="clQ">${T("問題")}</label>
          <div class="cl-ask"><textarea id="clQ" rows="2" placeholder="${T("例如：各公司變額年金保險的前置費用中位數比較（Enter 送出）")}"></textarea><button class="btn primary" type="button" id="clGo">${T("產生")}</button></div>
          <div class="row" style="flex-wrap:wrap;gap:6px;margin-top:10px">${EXAMPLES.map((e, i) => (e.show ? `<button class="chip btnlike" type="button" data-ex="${i}">${esc(e.q)}</button>` : "")).join("")}</div></section>
        <section class="card" id="clOut"><div class="empty">${T("從上面的範例開始，或直接輸入問題。")}</div></section>
        ${sid ? `<section class="card" id="clComments"></section>` : ""}
      </div>
      <aside class="stack" style="gap:16px;min-width:0">
        <section class="card"><div class="card-h"><h2>${T("團隊圖表庫")}</h2></div><div id="clGal"></div></section>
        <section class="card"><div class="card-h"><h2>${T("資料來源")}</h2></div><div id="clDs"></div>
          <div class="row" style="margin-top:10px"><label class="btn sm" for="clUp">${T("上傳 Excel／CSV")}</label><input id="clUp" type="file" accept=".xlsx,.xls,.csv" hidden></div>
          <p class="note" style="margin-top:6px">${T("上傳的資料只存在這個瀏覽器，AI 製圖時會一起參考。")}</p></section>
      </aside></div>`;
    const qi = R.$("#clQ", v);
    const go = (q, prev) => run(v, q, prev);
    R.$("#clGo", v).onclick = () => go(qi.value.trim());
    qi.onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); go(qi.value.trim()); } };
    R.$$("[data-ex]", v).forEach((b) => (b.onclick = () => { qi.value = EXAMPLES[+b.dataset.ex].q; go(qi.value); }));
    R.$("#clUp", v).onchange = (e) => upload(e.target.files[0], v);
    drawSide(v);
    if (sid) openSaved(v, sid);
  };

  const drawSide = (v) => {
    const ds = datasets();
    R.$("#clDs", v).innerHTML = `<ul class="cl-dsl">${ds.map((d) => `<li><b>${esc(d.name)}</b> <span class="note">${d.rows.length} ${T("列")}</span>${d.upload ? ` <button class="linklike small" type="button" data-rmup="${esc(d.id)}">${T("移除")}</button>` : ""}<div class="note">${esc(d.source || T("使用者上傳"))}</div></li>`).join("")}</ul>`;
    R.$$("[data-rmup]", v).forEach((b) => (b.onclick = () => { store(UP_KEY, uploads().filter((u) => u.id !== b.dataset.rmup)); drawSide(v); R.toast(T("已移除")); }));
    const g = gallery();
    R.$("#clGal", v).innerHTML = g.length ? `<ul class="cl-gal">${g.slice(0, 15).map((c) => `<li><a href="#chartlab?chart=${esc(c.id)}">${esc(c.title)}</a><div class="note">${esc(c.byName || "")}・${esc(String(c.at).slice(0, 10))}・${esc(tagOf(c.plan))}${((window.S.comments || {})["chart:" + c.id] || []).length ? `・💬 ${window.S.comments["chart:" + c.id].length}` : ""}</div></li>`).join("")}</ul>` : `<div class="note">${T("還沒有存下的圖表。產生圖表後按「存到團隊圖表庫」。")}</div>`;
  };

  // 上傳 Excel／CSV → 一份新資料（第一個工作表；最多 3,000 列）
  const upload = async (file, v) => {
    if (!file) return;
    try {
      await R.loadScript(R.LIB.xlsx);
      const buf = await file.arrayBuffer();
      let wb;
      if (/\.csv$/i.test(file.name)) {   // CSV：先試 UTF-8，不是的話用 Big5（台灣 Excel 另存的 CSV 常是 Big5）
        let text;
        try { text = new TextDecoder("utf-8", { fatal: true }).decode(buf); } catch (e) { text = new TextDecoder("big5").decode(buf); }
        wb = window.XLSX.read(text.replace(/^\uFEFF/, ""), { type: "string", raw: true });
      } else wb = window.XLSX.read(buf, { type: "array", cellDates: true });
      const sh = wb.Sheets[wb.SheetNames[0]];
      let rows = window.XLSX.utils.sheet_to_json(sh, { defval: null, raw: true });
      rows = rows.slice(0, 3000).map((r) => Object.fromEntries(Object.entries(r).map(([k, x]) => [String(k).trim(), x instanceof Date ? x.toISOString().slice(0, 10) : typeof x === "string" && x.trim() !== "" && !isNaN(+x.replace(/,/g, "")) ? +x.replace(/,/g, "") : x])));
      if (!rows.length) return R.toast(T("檔案裡沒有資料列"));
      const id = "xl_" + Date.now().toString(36);
      const ok = store(UP_KEY, uploads().concat([{ id, name: file.name.replace(/\.(xlsx|xls|csv)$/i, ""), source: T("上傳：{f}", { f: file.name }), desc: T("使用者上傳的資料（工作表：{s}）", { s: wb.SheetNames[0] }), rows }]));
      if (ok) { drawSide(v); R.toast(T("已加入「{f}」，{n} 列，可以直接問它", { f: file.name, n: rows.length })); }
    } catch (e) { R.toast(T("讀不到這個檔案：{m}", { m: e.message || e })); }
  };

  const tagOf = (plan) => (plan.kind === "chart" ? T(CHART_NAME[plan.chart]) : plan.kind === "table" ? T("比較表") : plan.kind === "flow" ? T("流程圖") : plan.kind === "mindmap" ? T("心智圖") : "");

  let seq = 0;   // 每次產生都有編號；舊的請求晚回來時不要蓋掉新的畫面
  async function run(v, q, prev) {
    if (!q) return;
    const my = ++seq;
    const out = R.$("#clOut", v);
    out.innerHTML = `<span class="thinking">${T("AI 理解問題、挑選資料中…")}</span>`;
    let plan, live;
    try { ({ plan, live } = await askPlan(q, prev)); }
    catch (e) { if (my === seq) out.innerHTML = `<div class="callout crit">${esc(e.message || String(e))}</div>`; return; }
    if (my !== seq) return;
    await render(v, { q, plan, live }, false, my);
  }

  // 依計畫算出結果並畫出來；saved＝從圖表庫打開的
  async function render(v, c, saved, my = ++seq) {
    const out = R.$("#clOut", v), plan = normalize(c.plan || {});
    const err = check(plan);
    if (err || plan.kind === "none") {
      cur = null;
      out.innerHTML = `<div class="cl-none"><h2>${T("資料庫中沒有相關資料")}</h2><p>${esc(err || plan.reason || T("目前的資料回答不了這個問題。"))}</p>
        ${(plan.alternatives || []).length ? `<p class="note">${T("可以改問：")}</p><div class="row" style="flex-wrap:wrap;gap:6px">${plan.alternatives.slice(0, 3).map((a) => `<button class="chip btnlike" type="button" data-alt="${esc(a)}">${esc(a)}</button>`).join("")}</div>` : ""}
        <p class="note" style="margin-top:10px">${T("目前可用的資料：{d}", { d: datasets().map((d) => d.name).join("、") })}</p></div>`;
      R.$$("[data-alt]", out).forEach((b) => (b.onclick = () => { R.$("#clQ", v).value = b.dataset.alt; run(v, b.dataset.alt); }));
      return;
    }
    const ds = plan.dataset ? dsById(plan.dataset) : null;
    let res = null;
    if (plan.kind !== "flow" && !(plan.kind === "mindmap" && !plan.dataset)) res = compute(plan);
    out.innerHTML = `<div class="card-h"><h2>${esc(plan.title || c.q)}</h2><div class="row"><span class="chip">${esc(tagOf(plan))}</span>${c.live ? `<span class="tag-ai">${T("AI 選圖")}</span>` : `<span class="tag-sim">${T("範例")}</span>`}</div></div>
      <div class="note" style="margin:-4px 0 10px">${T("問題")}：${esc(c.q)}</div>
      <div id="clViz" class="cl-viz"></div>
      <div id="clConc" class="cl-conc"></div>
      <div class="cl-meta note" id="clMeta"></div>
      <div class="row cl-acts" style="flex-wrap:wrap;gap:8px;margin-top:12px">
        <button class="btn sm primary" type="button" id="clSave">${c.savedId ? T("已在團隊圖表庫") : T("存到團隊圖表庫")}</button>
        <button class="btn sm" type="button" id="clShare">${T("分享給團隊")}</button>
        <button class="btn sm" type="button" id="clTask">${T("指派成任務")}</button>
        ${res ? `<button class="btn sm" type="button" id="clXls">${T("下載 Excel")}</button><button class="btn sm ghost" type="button" id="clData">${T("看資料表")}</button>` : ""}
        <button class="btn sm ghost" type="button" id="clPlan">${T("看 AI 的計畫")}</button></div>
      <div class="row" style="gap:8px;margin-top:12px;flex-wrap:nowrap"><label class="sr" for="clMore">${T("接著問")}</label><input id="clMore" type="text" placeholder="${T("接著調整")}" style="flex:1;min-width:0"><button class="btn sm" type="button" id="clMoreGo">${T("修改")}</button></div>
      <div id="clExtra"></div>`;
    const viz = R.$("#clViz", out);
    let ok = false;
    const meta = R.$("#clMeta", out), conc = R.$("#clConc", out);
    if (plan.kind === "flow" || plan.kind === "mindmap") viz.innerHTML = `<span class="thinking">${T("繪製中…")}</span>`;
    try { ok = plan.kind === "flow" ? await drawFlow(viz, plan) : plan.kind === "mindmap" ? await drawMindmap(viz, plan, res) : plan.kind === "table" ? drawTable(viz, res) : drawChart(viz, plan, res); }
    catch (e) { viz.innerHTML = `<div class="callout crit">${esc(T("畫圖失敗：{m}", { m: e.message || e }))}</div>`; }
    if (my !== seq) return;
    if (!ok && !viz.innerHTML) viz.innerHTML = `<div class="cl-none"><h2>${T("資料庫中沒有相關資料")}</h2><p>${esc(T("依這個條件篩選後沒有資料（「{d}」共 {n} 列，篩選後 0 列）。請放寬條件，或換個問法。", { d: ds ? ds.name : "", n: ds ? ds.rows.length : 0 }))}</p>${(plan.filters || []).length ? `<p class="note">${T("篩選條件")}：${esc(plan.filters.map((f) => `${f.field} ${f.op} ${Array.isArray(f.value) ? f.value.join("、") : f.value}`).join("；"))}</p>` : ""}</div>`;
    // 資料說明：來源、篩選、筆數、缺值；流程圖標示依據
    meta.innerHTML = plan.kind === "flow" || (plan.kind === "mindmap" && !res)
      ? `${(plan.flow || plan.mindmap || {}).basis === "資料庫" ? T("依資料庫內容繪製") : `⚠ ${T("依一般知識繪製，不是資料庫資料；用於溝通概念，細節請以條款為準")}`}`
      : `${res.simplified ? `${T("項目太多，心智圖只顯示分類與數量；完整清單請看資料表或下載 Excel")}・` : ""}${T("資料")}：${esc(ds.name)}（${esc(ds.source || "")}）・${T("篩選後 {n} 筆", { n: res.n })}${res.missing ? `・${T("{m} 筆沒有數值，未計入", { m: res.missing })}` : ""}${(plan.filters || []).length ? `・${T("篩選")}：${esc(plan.filters.map((f) => `${f.field} ${f.op} ${Array.isArray(f.value) ? f.value.join("、") : f.value}`).join("；"))}` : ""}・${T("資料快照")} ${esc((R.REAL || { meta: {} }).meta.snapshot_at || "")}`;
    cur = Object.assign({}, c, { res });
    // 一句話結論（AI 依計算結果寫；圖表庫存過的直接用）
    if (ok && res && plan.kind !== "mindmap") {
      if (c.conclusion) conc.innerHTML = `<p>${esc(c.conclusion)}</p>`;
      else {
        conc.innerHTML = `<span class="thinking">${T("AI 依計算結果寫結論…")}</span>`;
        const r = await askConclusion(c.q, plan, res);
        if (my !== seq) return;
        cur.conclusion = r.text;
        conc.innerHTML = `<p>${esc(r.text)} ${r.live ? `<span class="tag-ai">${T("AI 結論")}</span>` : `<span class="note">${T("（規則整理）")}</span>`}</p>`;
      }
    } else conc.innerHTML = "";
    bindActs(v, out);
  }

  const bindActs = (v, out) => {
    const extra = R.$("#clExtra", out);
    R.$("#clSave", out).onclick = () => { if (cur.savedId) return R.toast(T("已在團隊圖表庫")); cur.savedId = saveChart(cur); R.$("#clSave", out).textContent = T("已在團隊圖表庫"); drawSide(v); R.toast(T("已存到團隊圖表庫")); };
    R.$("#clShare", out).onclick = () => shareDialog(v);
    R.$("#clTask", out).onclick = () => taskDialog(v);
    const x = R.$("#clXls", out); if (x) x.onclick = () => R.exportXLSX(`${(cur.plan.title || "圖表資料").slice(0, 30)}.xlsx`, [{ name: T("資料"), rows: cur.res.table }]);
    const d = R.$("#clData", out); if (d) d.onclick = () => { const head = cur.res.table[0]; extra.innerHTML = `<div style="margin-top:12px">${`<div class="tw"><table class="t"><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${cur.res.table.slice(1, 201).map((r) => `<tr>${r.map((c, j) => `<td>${esc(fmtCell(c, j, r, head, cur.res.colMetrics))}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`}</div>`; };
    R.$("#clPlan", out).onclick = () => { extra.innerHTML = `<pre class="cl-plan">${esc(JSON.stringify(cur.plan, null, 2))}</pre><p class="note">${T("AI 只產生這份計畫，數字由程式依計畫計算。")}</p>`; };
    const more = () => { const q = R.$("#clMore", out).value.trim(); if (q) run(v, q, { q: cur.q, plan: cur.plan }); };
    R.$("#clMoreGo", out).onclick = more;
    R.$("#clMore", out).onkeydown = (e) => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); more(); } };
  };

  const ensureSaved = (v) => { if (!cur.savedId) { cur.savedId = saveChart(cur); drawSide(v); const b = R.$("#clSave", v); if (b) b.textContent = T("已在團隊圖表庫"); } return cur.savedId; };

  // 分享：存進圖表庫，再把連結貼到團隊協作的對話（全體群組或私訊）
  const shareDialog = (v) => {
    if (!R.collab || !uid()) return R.toast(T("請先登入才能分享"));
    const convs = R.collab.convs();
    R.openSheet({ title: T("分享圖表給團隊"), modal: true, body: `<div class="field"><label for="shTo">${T("傳到")}</label><select id="shTo">${convs.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join("")}</select></div>
      <div class="field"><label for="shMsg">${T("想說的話（可省略）")}</label><textarea id="shMsg" rows="2" placeholder="${T("例如：@精算 這張圖請看一下")}"></textarea></div><div class="row"><button class="btn primary" type="button" id="shGo">${T("分享")}</button></div>`,
      mount: (el) => (el.querySelector("#shGo").onclick = async () => {
        const id = ensureSaved(v), msg = el.querySelector("#shMsg").value.trim();
        await R.collab.send(el.querySelector("#shTo").value, `${msg ? msg + "\n" : ""}📊 ${cur.plan.title || cur.q}${cur.conclusion ? `\n${cur.conclusion}` : ""}\n${chartLink(id)}`, []);
        R.closeLayer(); R.toast(T("已分享，可在團隊協作查看")); R.audit && R.audit("分享圖表", cur.plan.title || cur.q);
      }) });
  };

  // 指派成任務：主管可以指派；其他成員改成私訊請同事看
  const taskDialog = (v) => {
    if (!R.collab || !uid()) return R.toast(T("請先登入"));
    const mgr = R.collab.isManager(), others = R.collab.members().filter((m) => m.id !== uid());
    const due = R.shiftDate(D.TODAY, 3);
    R.openSheet({ title: mgr ? T("把這張圖指派成任務") : T("請同事看這張圖"), modal: true, body: `${mgr ? `<div class="field"><label for="tkT">${T("任務標題")}</label><input id="tkT" type="text" value="${esc(T("看圖並回覆：{t}", { t: cur.plan.title || cur.q }))}"></div>
        <div class="field"><label for="tkDue">${T("期限")}</label><input id="tkDue" type="date" value="${due}"></div>` : `<p class="note">${T("只有主管能指派任務；你可以私訊請同事看這張圖。")}</p>`}
      <div class="field"><label>${T("對象")}</label><div class="stack" style="gap:4px">${others.map((m) => `<label class="row small"><input type="checkbox" value="${esc(m.id)}"> ${esc(m.name)}・${esc(m.roleName || "")}</label>`).join("")}</div></div>
      <div class="field"><label for="tkD">${T("說明")}</label><textarea id="tkD" rows="2">${esc(cur.conclusion || "")}</textarea></div><div class="row"><button class="btn primary" type="button" id="tkGo">${mgr ? T("指派") : T("傳送")}</button><span class="note" id="tkMsg"></span></div>`,
      mount: (el) => (el.querySelector("#tkGo").onclick = async () => {
        const who = [...el.querySelectorAll("input[type=checkbox]:checked")].map((x) => x.value);
        if (!who.length) { el.querySelector("#tkMsg").textContent = T("請選擇對象"); return; }
        const id = ensureSaved(v), desc = `${el.querySelector("#tkD").value.trim()}\n📊 ${chartLink(id)}`;
        if (mgr) {
          const err = R.collab.assign({ title: el.querySelector("#tkT").value, desc, due: el.querySelector("#tkDue").value, type: "personal", assignees: who });
          if (err) { el.querySelector("#tkMsg").textContent = err; return; }
        } else {
          const convs = R.collab.convs();
          for (const w of who) { const c = convs.find((x) => x.name === R.user(w).name); if (c) await R.collab.send(c.id, `${T("請幫忙看這張圖")}：${cur.plan.title || cur.q}\n${desc}`, []); }
        }
        R.closeLayer(); R.toast(mgr ? T("已指派") : T("已傳送"));
      }) });
  };

  // 從圖表庫打開：用目前的資料重新計算（資料更新後圖也會更新），附上留言
  const openSaved = async (v, id) => {
    let c = gallery().find((x) => x.id === id);
    if (!c && R.sync && R.sync.enabled()) { R.$("#clOut", v).innerHTML = `<span class="thinking">${T("向團隊圖表庫取得中…")}</span>`; await R.sync.now(); c = gallery().find((x) => x.id === id); }   // 別人分享的連結：本機還沒有就先同步一次
    if (!c) { R.$("#clOut", v).innerHTML = `<div class="empty">${T(R.sync && R.sync.enabled() ? "找不到這張圖表，可能還沒同步或已被移除。" : "找不到這張圖表。圖表庫存在各自的瀏覽器，要登入伺服器帳號才會同步給團隊。")}</div>`; return; }
    R.$("#clQ", v).value = c.q;
    await render(v, { q: c.q, plan: c.plan, live: c.live, conclusion: null, savedId: c.id }, true);
    const box = R.$("#clComments", v);
    if (box && R.collabBlock) {
      const draw = () => { box.innerHTML = `<div class="card-h"><h2>${T("討論")}</h2><span class="note">${T("{n} 建立於 {d}，以 {s} 的資料存檔；上面是用最新資料重新計算的結果", { n: c.byName || "", d: String(c.at).slice(0, 10), s: c.snapshot || "" })}</span></div>${R.collabBlock("chart:" + c.id, T("圖表"))}`; R.bindCollab(box, draw); };
      draw();
    }
  };
  // 別人存了新圖表（js/sync.js 拉到）時，如果正在看這一頁就更新右邊的團隊圖表庫
  window.addEventListener("syncchange", (e) => { const v = document.getElementById("view"); if (v && R.current() === "chartlab" && (e.detail || []).includes("charts") && R.$("#clGal", v)) drawSide(v); });
})();
