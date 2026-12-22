/* js/compare-core.js — 比較表共用核心（F58）：網頁（經 js/api.js）、agent 工具（agent/tools/compare.js）、匯出都呼叫這裡，三邊的數字才會一樣。
 * 不用打包工具：瀏覽器用 <script> 載入成 window.CompareCore；Node 用 `import "../js/compare-core.js"` 後讀 globalThis.CompareCore（檔案沒有 import／export）。
 * 輸入是 real-data.js 的原始商品（REAL_DATA.products）；比較表的數字由程式產生，AI 不寫數字。
 *
 * 每一格是「格子」：{ value 原始值（不先四捨五入）, display 依取位規則的文字, unit, rounding:{method,digits}, source:{kind,kind_label,label,url,page,as_of}, missing }
 *   missing:true → value 是 null、display「條款未載明」（不是 0）。
 *   來源六類：gov 政府、assoc 公會、clause 公司條款／官網、ai AI 讀條款（F72，引用的原文由程式查證過）、assumption 假設、mock 模擬（R20：模擬與假設在畫面與匯出都要標示）。
 * 分層（F76，spec-比較表功能_20261212完整版.md）：同一個險種一起比 → 共通層＋那個險種的專屬層；不同險種混在一起 → 共通層＋資金效率與風險。
 *   投資型的列另看 applies_to（va 變額年金／life 變額壽險與變額萬能／all）；整列都不適用就不出現，部分不適用的格子顯示「不適用」（na:true）。
 * 資料原則：數值只用條款、商品說明書、官網公告印出來的值（opts.docs.fields ＝ data/compare-fields.json，tools/extract_fields.mjs 產生，每個值有文件與頁碼）；
 *   文件沒載明、兩份文件矛盾、或還沒有文件 → missing「條款未載明」，不模擬、不推估；文件明寫不收或不提供才是「無」；完整文件裡沒有這一項給付或選擇權是「未提供」；格子的 basis 記依據（explicit、absent_in_full_clause）。
 * 跳到 PDF（F68，spec 29a、29b）：opts.docs = { clauses, prospectus, fields }；格子的 source 多帶 doc（"clause"／"prospectus"）、page，
 *   url 有頁碼時結尾是 #page=N；解約費用相關的格子另帶 excerpt（條款附表原文段落）。
 *   有 hl 時是那個數字或關鍵詞在 PDF 上的位置 [{ page, rects:[[x0,y0,x1,y1] 0–1 比例] }]，逐年小格的在 sub（小格編號 → 同樣格式；F69、F80，網頁內 PDF 檢視器的螢光筆用）。
 */
(function (root) {
  "use strict";
  const MAX = 10, MIN = 2, YEARS = 10;
  const MISSING_TEXT = "條款未載明", NO_BANK = "銀行官網未列出";

  const KINDS = { gov: "政府", assoc: "公會", clause: "公司文件", assumption: "假設", mock: "模擬", ai: "AI 讀條款" };
  const WEAK = { gov: 0, assoc: 0, clause: 0, ai: 1, assumption: 1, mock: 2 };   // 來源清單的排列順序

  const COMPANIES = {
    cardif: ["法巴人壽", ["法巴", "法國巴黎", "巴黎人壽", "我們", "自家", "本公司"]], cathay: ["國泰人壽", ["國泰"]], fubon: ["富邦人壽", ["富邦"]],
    kgi: ["凱基人壽", ["凱基"]], taiwanlife: ["台灣人壽", ["台灣人壽", "台壽"]], nanshan: ["南山人壽", ["南山"]], aia: ["友邦人壽", ["友邦", "AIA"]],
    chubb: ["安達人壽", ["安達"]], farglory: ["遠雄人壽", ["遠雄"]], firstlife: ["第一金人壽", ["第一金"]], skl: ["新光人壽", ["新光"]],
    tcblife: ["合作金庫人壽", ["合庫", "合作金庫"]], transglobe: ["全球人壽", ["全球人壽"]], allianz: ["安聯人壽", ["安聯"]], pru: ["保誠人壽", ["保誠"]],
    taishin: ["台新人壽", ["台新"]], yuanta: ["元大人壽", ["元大"]],
  };
  const LINES = { inv: "投資型", par: "分紅", mort: "房貸壽險", usd: "利變壽險／年金" };   // 2026-12-20 由「美元利變／年金」改名，鍵不變
  const LINE_ALIASES = { inv: ["投資型", "變額", "投資連結"], par: ["分紅"], mort: ["房貸"], usd: ["利變壽險", "美元利變", "利變", "年金"] };
  const coName = (id) => (COMPANIES[id] || [id])[0];
  const isSelf = (p) => p && (p.co === "cardif");

  // ---------- 取位（統一由 js/decimal-rules.js 依公司 × 指標決定；支援 company / unified 模式） ----------
  const DR = () => root.DecimalRules;
  const METHOD_ZH = { half_up: "四捨五入", floor: "無條件捨去", ceil: "無條件進位", int: "整數" };
  const ROUNDING = DR() ? DR().METRIC_DEFAULTS : {
    declared_rate: { TWD: { digits: 2, minDigits: 2, method: "half_up" }, FX: { digits: 2, minDigits: 2, method: "half_up" } },
    predetermined_rate: { TWD: { digits: 2, minDigits: 2, method: "half_up" }, FX: { digits: 2, minDigits: 2, method: "half_up" } },
    front_fee: { TWD: { digits: 2, minDigits: 0, method: "half_up" }, FX: { digits: 2, minDigits: 0, method: "half_up" } },
    surrender_rate: { TWD: { digits: 2, minDigits: 0, method: "half_up" }, FX: { digits: 2, minDigits: 0, method: "half_up" } },
    back_fee: { TWD: { digits: 4, minDigits: 0, method: "half_up" }, FX: { digits: 4, minDigits: 0, method: "half_up" } },
    commission_rate: { TWD: { digits: 2, minDigits: 0, method: "half_up" }, FX: { digits: 2, minDigits: 0, method: "half_up" } },
    fund_rate: { TWD: { digits: 2, minDigits: 2, method: "half_up" }, FX: { digits: 2, minDigits: 2, method: "half_up" } },
    amount: { TWD: { digits: 0, minDigits: 0, method: "half_up" }, FX: { digits: 2, minDigits: 2, method: "half_up" } },
    years: { TWD: { digits: 0, minDigits: 0, method: "half_up" }, FX: { digits: 0, minDigits: 0, method: "half_up" } },
  };
  const curClass = (cur) => (DR() ? DR().curClass(cur) : (!cur || cur === "—" || cur === "TWD" ? "TWD" : "FX"));
  const ruleText = (r, lang = "zh") => {
    if (!r) return "";
    if (DR()) return DR().ruleText(r, lang);
    return r.method === "整數" || r.method === "int" ? "取整數" : `${METHOD_ZH[r.method] || r.method}至${r.digits ? `小數第 ${r.digits} 位` : "整數"}`;
  };
  // 十進位取位（避開 1.005 這類浮點誤差；相容舊呼叫 round(v, { method, digits })）
  const shift = (x, e) => { const [m, k = "0"] = String(x).split("e"); return Number(m + "e" + (Number(k) + e)); };
  const round = (v, r) => {
    if (DR()) return DR().roundNum(v, r && r.digits, r && r.method);
    const d = (r && r.digits) || 0, sg = v < 0 ? -1 : 1, m = r && r.method;
    const f = m === "無條件捨去" || m === "floor" ? Math.floor : m === "無條件進位" || m === "ceil" ? Math.ceil : Math.round;
    const out = sg * shift(f(shift(Math.abs(v), d)), -d);
    return out === 0 ? 0 : out;
  };
  const group3 = (s) => s.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  function resolveRule(metric, ctx) {
    const dr = DR();
    const cc = typeof ctx === "string" ? ctx : (ctx && ctx.cc) || "TWD";
    const company = ctx && typeof ctx === "object" ? ctx.co || null : null;
    const mode = ctx && typeof ctx === "object" && ctx.roundingMode === "unified" ? "unified" : "company";
    if (dr) return dr.resolveRule(metric, { company, curClass: cc, mode });
    const d = metric === "years" || (metric === "amount" && cc === "TWD") ? 0 : metric === "back_fee" ? 4 : 2;
    const minD = metric === "declared_rate" || metric === "predetermined_rate" || metric === "fund_rate" || (metric === "amount" && cc === "FX") ? d : 0;
    const method = metric === "years" ? "int" : "half_up";
    return {
      metric, company, curClass: cc, mode, digits: d, minDigits: minD, nonZeroMinDigits: null, method,
      isCompanyOverride: false, companyNameZh: company ? coName(company) : null, companyNameEn: null,
      scopeZh: metric, scopeEn: metric, textZh: d ? `四捨五入至小數第 ${d} 位` : "取整數", textEn: d ? `Round half-up to ${d} decimals` : "Integer",
      sourceZh: "", sourceEn: "",
    };
  }
  function roundingOf(rule) {
    return {
      method: rule.metric === "years" || rule.method === "int" ? "整數" : (METHOD_ZH[rule.method] || "四捨五入"),
      digits: rule.digits,
      minDigits: rule.minDigits,
      nonZeroMinDigits: rule.nonZeroMinDigits,
      scope: rule.scopeZh,
      scopeEn: rule.scopeEn,
      text: rule.textZh,
      textEn: rule.textEn,
    };
  }

  // ---------- 格子 ----------
  const source = (kind, label, o = {}) => ({ kind, kind_label: KINDS[kind], label, url: o.url || null, page: o.page == null ? null : o.page, as_of: o.as_of || null, doc: o.doc || null });
  const pageUrl = (url, page) => (url ? (page ? `${String(url).replace(/#.*$/, "")}#page=${page}` : url) : null);
  const SEE_TEXT = "見條款";   // 條款有寫、但條件太複雜讀不成一個數字（F70）：不猜，請看原文
  const missingCell = (unit, src, text) => ({ value: null, display: text || MISSING_TEXT, unit: unit || null, rounding: null, rule: null, source: src, missing: true });
  function numCell(value, metric, ctx, unit, src) {
    if (value == null || isNaN(value)) return missingCell(unit, src);
    const rule = resolveRule(metric, ctx);
    let display;
    if (DR()) {
      display = DR().formatNumber(value, rule, { unit }).display;
    } else {
      let [i, f = ""] = round(value, rule).toFixed(rule.digits).split(".");
      while (f.length > rule.minDigits && f.endsWith("0")) f = f.slice(0, -1);
      const n = group3(i) + (f ? "." + f : "");
      display = unit === "%" ? n + "%" : unit === "年" ? n + " 年" : unit === "TWD" ? n + " 元" : unit ? `${unit} ${n}` : n;
    }
    return { value, display, unit, rounding: roundingOf(rule), rule, source: src, missing: false };
  }
  const blank = (v) => v == null || v === "" || v === "—";
  const textCell = (value, src) => (blank(value) ? missingCell(null, src) : { value: String(value), display: String(value), unit: null, rounding: null, rule: null, source: src, missing: false });

  // ---------- 險種分層（F76）：共通層＋專屬層 ----------
  // layer 列舉：同一層的商品一起比 → 共通層＋那一層的專屬列；不同層混在一起 → 共通層＋資金效率與風險
  const LAYERS = { common: "共通", inv: "投資型", savings: "利變壽險", par: "分紅壽險", annuity: "利變年金", mortgage: "房貸壽險", health: "醫療／健康", efficiency: "資金效率與風險" };
  const nameOf = (p) => String(p.name || "");
  /** 商品屬於哪一層：依序判斷，先符合的先用 */
  function layerOf(p) {
    const n = nameOf(p), sub = String(p.sub || "");
    if (p.line === "inv" || /變額|投資型/.test(n)) return "inv";
    if (p.line === "par" || /分紅/.test(n.replace(/不分紅/g, ""))) return "par";
    if (/年金/.test(n)) return "annuity";
    if (p.line === "mort" || /房貸/.test(sub) || /房貸/.test(n)) return "mortgage";
    if (p.line === "health" || /醫療|健康|癌症|重大傷病|實支實付/.test(sub)) return "health";
    return "savings";
  }
  const isVA = (p) => layerOf(p) === "inv" && /年金/.test(String(p.sub || "") + nameOf(p));
  const invKind = (p) => (layerOf(p) !== "inv" ? null : isVA(p) ? "va" : "life");                                        // 投資型的 applies_to：va 變額年金、life 變額壽險與變額萬能壽險
  const savKind = (p) => (/還本/.test(nameOf(p)) ? "還本" : /增額/.test(nameOf(p)) ? "增額" : "終身");
  function productType(p) {
    const l = layerOf(p);
    if (l === "inv") return blank(p.sub) ? null : p.sub;
    if (l === "par") return /還本/.test(nameOf(p)) ? "分紅還本" : "分紅壽險";
    if (l === "annuity") return "利變年金";
    if (l === "mortgage") return "房貸壽險";
    if (l === "health") return blank(p.sub) ? "醫療／健康" : p.sub;
    return (/利率變動|利變/.test(nameOf(p) + (LINES[p.line] || "")) ? "利變" : "傳統") + savKind(p);
  }
  /** 投資型的保費結構：fixed 不可追加、single_topup 躉繳＋可追加、flexible 彈性或分期。只看文件抓到的值，不看商品名稱；文件沒有就是 null */
  function premiumStructure(p, f) {
    if (layerOf(p) !== "inv" || !f) return null;
    const t = f.topup && f.topup.display, pay = f.pay_term && f.pay_term.display;
    if (t === "不可") return "fixed";
    if (/^躉繳/.test(pay || "")) return t || /超額|不定期/.test(pay) ? "single_topup" : null;
    return pay ? "flexible" : null;
  }
  // 停用的列：key 保留不改名，但不再出列（CLAUDE.md 規則 4）
  const RETIRED = { pay: "pay_term", back_fee: "account_fee、maint_fee", back_fee_fixed: "maint_fee", surrender_years: "surrender_schedule", surrender_free_from: "surrender_schedule", commission_schedule: null, break_even: null, distribution: "payout", prepay_rule: "surrender_value" };

  // ---------- 解約費率（只用文件印的逐年表，不模擬） ----------
  /** 解約費率逐年（第 1–10 年）。field：data/compare-fields.json 的 surrender_schedule；沒有時用條款附表（clause.surrender）。
   *  回傳 { rates[10], years 收取年限, free_from 第幾年起免收（10 年內沒有歸零為 null）, plans?（A／B 型）, pay?（依繳費次數）, doc, page, excerpt?, hl? }；文件沒載明回 null。 */
  function surrenderSchedule(p, clause, field) {
    const full = (r) => Array.isArray(r) && r.length === YEARS && r.every((v) => typeof v === "number");
    const out = (rates, at) => { const n = rates.map((v) => v > 0).lastIndexOf(true) + 1; return Object.assign({ rates: rates.slice(), years: n, free_from: n + 1 <= YEARS ? n + 1 : null }, at); };
    const cs = clause && clause.surrender;
    if (field) {
      const at = { doc: field.doc, page: field.page || null };
      if (full(field.rates)) return out(field.rates, at);
      if (field.plans || field.pay) return Object.assign({ rates: null, years: null, free_from: null, plans: field.plans || null, pay: field.pay || null }, at);
    }
    if (cs && (cs.kind === "table" || cs.kind === "none") && full(cs.rates)) return out(cs.rates, { doc: "clause", page: cs.page || null, excerpt: cs.excerpt || null, hl: cs.hl || null, sub: cs.sub || null });
    return null;
  }
  const trim = (v) => String(+(+v).toFixed(4));
  const yearText = (r) => { const n = r.map((v) => v > 0).lastIndexOf(true) + 1; return n ? `第 1 年 ${trim(r[0])}%，${n < YEARS ? `收 ${n} 年` : `${YEARS} 年內都收`}` : "無"; };

  const FORMULAS = {
    av_ratio: "說明書範例 0% 情境：第 5 年帳戶價值 ÷ 累計已繳保費",
    loss_y1: "第 1 年解約金 ÷ 已繳保費（投資型用說明書範例 0% 情境）",
    surrender_schedule: "收取年數＝解約費率大於 0 的最後一個保單年度",
    coi: "原文費率換成每月、每萬元淨危險保額",
  };
  const FORMULA_LABEL = { av_ratio: "帳戶價值 ÷ 已繳保費", loss_y1: "第 1 年保本率", surrender_schedule: "解約費率", coi: "保險成本" };

  // ---------- 來源 ----------
  // better：low 越低越有利、high 越高越有利、yes「有」比較有利、null 不比
  // 「新上市」標記（F143）：備查日（p.approved，商品資料庫叫 launch_date）在今天往前 NEW_DAYS 天內（工程預設 90 天，README 待決定）。
  // today：YYYY-MM-DD，省略用執行當下的日期（瀏覽器的本地日期）；回傳 { date, days } 或 null。商品資料庫與比較表欄頭共用
  const NEW_DAYS = 90, YMD = /^\d{4}-\d{2}-\d{2}$/;
  const localDay = () => { const d = new Date(), z = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`; };
  function freshness(p, today) {
    const d = p && (p.approved || p.launch_date), now = YMD.test(today || "") ? today : localDay(); if (!YMD.test(d || "")) return null;
    const days = Math.round((Date.parse(now + "T00:00:00Z") - Date.parse(d + "T00:00:00Z")) / 864e5);
    return days >= 0 && days <= NEW_DAYS ? { date: d, days } : null;
  }
  const lastVer = (p) => (p.versions || []).reduce((m, v) => (v && v.d && v.d > m ? v.d : m), "") || null;   // 目前條款的日期（最新版本）
  const clauseSrc = (p, meta) => source("clause", `${coName(p.co)}商品條款`, { url: p.src, as_of: lastVer(p) || (meta && meta.today) });
  const shelfSrc = (p, meta) => source("clause", "銀行官網上架清單", { url: p.src || null, as_of: meta && meta.today });
  // 上架銀行（F148）：對到六家銀行清單的商品有 bankSrc（列出這張的銀行官網頁）；投資型沒有的不連條款（條款不是上架清單）
  const bankSrc = (p, meta) => (p.bankSrc ? source("clause", `${p.bankSrc.bank}官網保險商品頁`, { url: p.bankSrc.url, as_of: p.bankSrc.as_of || (meta && meta.today) })
    : p.line === "inv" ? source("clause", "銀行官網上架清單", { as_of: meta && meta.today }) : shelfSrc(p, meta));
  const rateSrc = (p) => source("clause", `${coName(p.co)}官網宣告利率`, { url: p.rateSrc || null, as_of: p.declaredMonth || null });
  const baseSrc = (p, meta) => (p.line === "inv" ? clauseSrc(p, meta) : shelfSrc(p, meta));
  const issueDate = (s) => { const m = String(s || "").match(/^(\d{2,3})-(\d{1,2})$/); return m ? `${+m[1] + 1911}-${m[2].padStart(2, "0")}` : s || null; };   // 說明書的民國年月
  // 非投資型（F79）：條款 PDF 與法定揭露都來自觀測站；資料日期用觀測站的備查日期。值印在 PDF 上的連到那一頁；只印在觀測站網頁上的連到那一個分頁（life5-1-{sec}.aspx），at.find 是要標亮的字，瀏覽器開啟後自己捲過去（F89）
  const registryUrl = (u, at) => (u ? u.replace(/life5-1-\d\.aspx/, `life5-1-${at.sec || 1}.aspx`) + (at.find ? `#:~:${at.find.map((x) => `text=${x}`).join("&")}` : "") : null);
  const filedOn = (c) => { const f = fieldOf(c, "launch"); return (f && f.value) || null; };
  /** 文件抓到的值（data/compare-fields.json）的來源：條款或說明書、第幾頁 */
  function docSrc(c, at) {
    if (at.doc === "registry") return source("clause", "保險業公開資訊觀測站", { url: registryUrl(c.registry, at), as_of: filedOn(c), doc: "registry" });
    if (at.doc === "web") return Object.assign(source("clause", at.title, { url: at.page && /\.pdf($|\?)/i.test(at.url) ? pageUrl(at.url, at.page) : at.url, page: at.page, as_of: at.as_of }), { web: true });   // 商品 DM、保險公司官網（F93）
    if (at.doc === "tii") return Object.assign(tiiSrc(c), { label: `${tiiSrc(c).label}・費率表` });   // 保發中心的費率表（F166）：檔案要過驗證碼，只連到資料庫
    if (at.doc === "cost") return source("clause", "保險業公開資訊觀測站・保險商品成本分析", { url: pageUrl(`data/clauses/insinfo/${c.p.id}-cost.pdf`, at.page), page: at.page, as_of: filedOn(c), doc: "cost" });
    const pros = at.doc === "prospectus", url = pros ? c.pros && c.pros.url : c.src || c.registryPdf;
    const s = source("clause", `${coName(c.p.co)}${pros ? "商品說明書" : "商品條款"}`, { url: pageUrl(url, at.page), page: at.page, as_of: pros ? issueDate(c.pros && c.pros.issue) : lastVer(c.p) || filedOn(c), doc: at.doc || "clause" });
    if (pros && c.pros && c.pros.filing) s.filing = c.pros.filing;
    if (at.excerpt) s.excerpt = at.excerpt;
    if (at.hl) s.hl = at.hl;
    if (at.sub) s.sub = at.sub;
    return s;
  }

  // ---------- 格子 ----------
  const NA_TEXT = "不適用";
  const naCell = (src) => ({ value: null, display: NA_TEXT, unit: null, rounding: null, rule: null, source: src, missing: false, na: true });
  /** 「條款未載明」：帶查過哪些文件；兩份文件寫的不一樣時帶兩邊的原文值與頁碼 */
  function missCell(c, key, unit) {
    const m = missingCell(unit, c.base), x = c.conflicts.find((y) => y.key === key);
    m.checked = [((c.clause && !["no_text", "not_pdf"].includes(c.clause.status)) || (c.registryPdf && c.fields)) && "商品條款", c.pros && "商品說明書", (c.registryPdf || c.registry) && c.fields && c.p.line !== "inv" && "保險業公開資訊觀測站"].filter(Boolean);
    if (x) m.conflict = x;
    return m;
  }
  const fieldOf = (c, key) => (c.fields && c.fields[key]) || null;
  /** 文件抓到的值 → 格子；text 表示要看整句，不是單一數字（匯出寫文字） */
  function fieldCell(c, key, o = {}) {
    const f = fieldOf(c, key); if (!f) return missCell(c, key, o.unit);
    return Object.assign({ value: f.value == null ? f.display : o.round ? +f.value.toPrecision(12) : f.value, display: f.display, unit: f.unit || o.unit || null, rounding: null, source: docSrc(c, f), missing: false },
      o.round ? { rounding: o.round } : { text: true }, f.detail ? { detail: f.detail } : {}, f.formula ? { formula: f.formula } : {}, f.basis ? { basis: f.basis } : {});
  }
  // ---------- 保險成本：使用者選年齡、性別（F135） ----------
  /** 預設 45 歲男性（比較表原本的基準）；sex "m"／"f"。年齡 0–111 的整數，其他值回預設 */
  const COI_WHO = { age: 45, sex: "m" };
  const coiWho = (o) => { const a = o && o.age != null && o.age !== "" ? +o.age : NaN, sx = o && o.sex; return { age: Number.isInteger(a) && a >= 0 && a <= 111 ? a : COI_WHO.age, sex: sx === "f" ? "f" : sx === "m" ? "m" : COI_WHO.sex }; };
  const coiLabel = (w) => `保險成本（${w.age} 歲${w.sex === "f" ? "女" : "男"}，每月每萬元）`;
  const two = (x) => (Math.round(x * 100) / 100).toFixed(2);
  /** 條款的保險成本表（compare-fields.json 的 coi.ages：逐歲 [年齡, 男, 女]，已換成每月每萬元）查使用者選的年齡、性別；算式的原文數字用 45 歲男性那一格的換算比例倒回去。
   *  表上沒有這個年齡 → 條款未載明；選預設（45 歲男）時跟原本的格子一模一樣 */
  function coiCell(p, c) {
    const RND = { round: { method: "四捨五入", digits: 2, scope: "保險成本" } }, w = c.coi || COI_WHO, f = fieldOf(c, "coi");
    const ages = f && f.ages && f.ages.length ? { ages: f.ages } : {};   // 整張表（精算用匯出出全部年齡，F149）
    if (!f || (w.age === COI_WHO.age && w.sex === COI_WHO.sex)) return Object.assign(fieldCell(c, "coi", RND), ages);
    const at = (f.ages || []).find((x) => x[0] === w.age);
    if (!at) return Object.assign(missCell(c, "coi", "每月每萬元"), { coi: w }, ages);
    const m = String(f.formula || "").match(/^原文(\S+) ([\d,.]+)(.*)＝ [\d.]+$/), k = m && f.value / +m[2].replace(/,/g, "");
    const comma = (x) => String(x).replace(/^\d+/, (d) => d.replace(/\B(?=(\d{3})+$)/g, ",")), orig = (x) => comma(+(x / k).toPrecision(8));
    const v = w.sex === "f" ? at[2] : at[1], row = [`${w.age} 歲`, `男 ${two(at[1])}／女 ${two(at[2])}${k ? `（原文 ${orig(at[1])}／${orig(at[2])}）` : ""}`];
    return Object.assign(fieldCell(c, "coi", RND), { value: v, display: String(f.display).replace(/\d+(?:\.\d+)?/, two(v)), formula: k ? `原文${m[1]} ${orig(v)}${m[3]}＝ ${two(v)}` : null, coi: w,
      detail: (f.detail || []).some(([a]) => a === row[0]) ? f.detail : [row, ...(f.detail || [])] }, ages);
  }
  /** 沒有抓到時退回 real-data.js 的舊欄位（「無」和 0 不採用：分不出是文件明寫還是沒抓到）：要有條款網址（看得到出處），而且不是「兩份文件矛盾」的格子 */
  const orOld = (c, key, o, old) => { if (fieldOf(c, key)) return fieldCell(c, key, o); const m = missCell(c, key, o && o.unit); if (m.conflict || (c.p.line === "inv" && !c.p.src)) return m; const x = old(); return x && !x.missing && x.value !== 0 && x.value !== "無" ? x : m; };
  function yearCells(rates, metric, c, src) { return rates.map((v, k) => Object.assign(numCell(v, metric, c, "%", src), { id: "y" + (k + 1), year: k + 1 })); }
  function surrenderCell(p, c) {
    const s = c.sur; if (!s) return missCell(c, "surrender_schedule", "%");
    const src = docSrc(c, s), base = { unit: "%", source: src, missing: false, text: true };
    if (s.rates) { const cells = yearCells(s.rates, "surrender_rate", c, src); return Object.assign({ value: s.rates.slice(), display: yearText(s.rates), rounding: cells[0].rounding, rule: cells[0].rule, cells, formula: s.years ? `解約費率大於 0 的最後一個保單年度 ＝ 第 ${s.years} 年` : null }, base); }
    if (s.plans) {
      const cells = Array.from({ length: YEARS }, (_, k) => ({ id: "y" + (k + 1), year: k + 1, value: null, display: s.plans.map((x) => `${x.name} ${trim(x.rates[k])}%`).join("／"), unit: "%", rounding: null, rule: null, source: src, missing: false }));
      return Object.assign({ value: null, display: s.plans.map((x) => `${x.name} ${yearText(x.rates)}`).join("／"), rounding: null, rule: null, cells, plans: s.plans }, base);   // plans：精算用匯出（F149）一型一列
    }
    const a = s.pay[0], z = s.pay[s.pay.length - 1];   // 凱基：依目標保險費繳了幾次，不是依保單年度
    return Object.assign({ value: null, display: `依繳費次數：第 ${a[0]} 次 ${trim(a[1])}%，第 ${z[0]} 次起 ${trim(z[1])}%`, rounding: null, rule: null, sub_text: "依繳費次數", detail: s.pay.map(([n, v], i) => [`繳費第 ${n} 次${i === s.pay.length - 1 ? "以上" : ""}`, `${trim(v)}%`]), pay: s.pay }, base);
  }
  function accountCell(p, c) {
    const f = fieldOf(c, "account_fee"), m = fieldCell(c, "account_fee", { unit: "%" }); if (!f || !f.rates) return m;
    const cells = yearCells(f.rates, "back_fee", c, m.source); return Object.assign(m, { value: f.rates.slice(), rounding: cells[0].rounding, rule: cells[0].rule, cells });
  }
  const RATIO = { method: "四捨五入", digits: 1, scope: "比值" };
  const grp = (n) => group3(String(n).split(".")[0]) + (String(n).includes(".") ? "." + String(n).split(".")[1] : "");
  /** 說明書範例情境表：格子固定寫 0% 情境第 5 年；展開列出文件印的全部情境與年度（原值，不內插） */
  function avCell(p, c) {
    const f = fieldOf(c, "av_ratio"), m = fieldCell(c, "av_ratio", { unit: "%", round: RATIO }); if (!f) return m;
    const cells = (f.cells || []).flatMap((s) => s.values.map((v) => ({ id: `${s.label}|${v.year}`, scenario: s.label, year: v.year, av: v.av, cv: v.cv, paid: v.paid, value: +((v.av / v.paid) * 100).toPrecision(12), display: `帳戶 ${grp(v.av)}／解約 ${grp(v.cv)}`, unit: null, rounding: null, source: m.source, missing: false })));
    return Object.assign(m, { cells, detail: f.cond ? [["範例條件", f.cond]] : [] });
  }
  const lossCell = (p, c) => { if (p.line !== "inv") return keepCell(fieldCell(c, "loss_y1", { unit: "%" })); const f = fieldOf(c, "loss_y1"), m = fieldCell(c, "loss_y1", { unit: "%", round: RATIO }); return keepCell(f ? Object.assign(m, { detail: f.cond ? [["範例條件", f.cond]] : [] }) : m); };
  /** 第 1 年保本率（F183，原「第 1 年損耗」）：資料照舊存損耗（loss_y1），畫面換成保本率＝1 − 損耗。
   *  從公式裡的原始數字直接算（第 1 年比值 × 1.0175、第 1 年解約金 ÷ 已繳保費），不從已經進位的損耗反推（69.5% 進位成 70%，反推會變 30%，實際是 30.5% → 31%）；小數位數照原本 */
  const fmtAs = (x, like) => { const d = (String(like).split(".")[1] || "").length; return (Math.round(x * 10 ** d + 1e-9) / 10 ** d).toFixed(d); };
  const keepOf = (e) => { const n = (x) => +x.replace(/,/g, ""), m = e.match(/([\d,.]+)% × ([\d.]+)$/) || null, q = e.match(/([\d,.]+) ÷ [^\d]*([\d,.]+)$/); return m ? n(m[1]) * n(m[2]) : q ? n(q[1]) / n(q[2]) * 100 : null; };
  function keepCell(m) {
    if (m.missing || m.na) return m;
    const keeps = [], out = Object.assign({}, m);
    if (m.formula) out.formula = String(m.formula).replace(/1 − ([^＝；]+?) ＝ (-?\d+(?:\.\d+)?)%/g, (_, e, x) => { const k = keepOf(e.trim()), v = k == null ? 100 - +x : k; keeps.push(v); return `${e} ＝ ${fmtAs(v, x)}%`; });
    let i = 0; const nPct = (String(m.display).match(/-?\d+(?:\.\d+)?%/g) || []).length, use = keeps.length === nPct;
    out.display = String(m.display).replace(/(-?\d+(?:\.\d+)?)%/g, (_, x) => `${fmtAs(use ? keeps[i++] : 100 - +x, x)}%`);
    if (typeof m.value === "number") out.value = keeps.length === 1 ? +keeps[0].toPrecision(12) : +(100 - m.value).toPrecision(12);
    return out;
  }
  /** 上架銀行：銀行官網清單列出的每一家都寫；清單裡沒有這張時寫「銀行官網未列出」（上架資訊不在條款裡，不寫「條款未載明」，F183） */
  function bankCell(p, c) {
    const m = textCell((p.banks || []).join("、"), c.bank); if (!m.missing) return m;
    if (fieldOf(c, "banks")) return fieldCell(c, "banks");
    const d = (((globalThis.BANK_SHELF || {}).banks) || []).map((b) => b.as_of).filter(Boolean).sort().pop();   // 資料日期用銀行清單抓的那天
    return Object.assign(m, { display: NO_BANK, missing: false, noBank: true }, d ? { source: Object.assign({}, m.source, { as_of: d }) } : {});
  }
  function currencyCell(p, c) {
    if (p.cur === "FX" && fieldOf(c, "currency")) { const m = fieldCell(c, "currency"), l = m.display.split("／"); return Object.assign(m, l.length > 2 ? { value: m.display, display: `${l[0]} 等 ${l.length} 種`, detail: [["全部幣別", l.join("、")]] } : {}); }
    const l = String(p.cur || "").split("／");
    if (p.cur === "FX") return missCell(c, "currency");
    const m = textCell(p.cur, c.base); return l.length > 2 ? Object.assign(m, { display: `${l[0]} 等 ${l.length} 種`, detail: [["全部幣別", l.join("、")]] }) : m;
  }
  /** 商品代碼：條款檔名（法巴 XA0092_Provision.pdf → XA0092）；檔名是流水號（富邦）或沒有網址的不寫 */
  function codeOf(p) {
    const b = decodeURIComponent(String(p.src || "").replace(/[?#].*$/, "")).split("/").filter((x) => /\.pdf$/i.test(x)).pop(); if (!b) return null;
    const s = b.replace(/\.pdf$/i, "").replace(/^Vie\+/, "").replace(/_Provision$/i, "");
    return /^(?:[A-Za-z]{2,10}\d{0,4}\+?|[A-Z]\d[A-Z])$/.test(s) ? s.toUpperCase() : null;
  }
  /** 一張商品的全部商品代碼（比較表顯示的那個，加上觀測站的），給搜尋用（F86）。f：compare-fields.json 的那一張 */
  function productCodes(p, f) {
    const x = f && f.code; if (!x) return [codeOf(p)].filter(Boolean);
    return [...new Set([x.display].concat((x.detail || []).map((d) => d[1])))].filter((s) => /^[A-Za-z0-9+]+$/.test(s || ""));
  }
  /** 備查日（F142，R27）：跟商品資料庫、「新上市」標記同一個日期＝p.approved（觀測站登記的初次送審核准、核備或備查日期；觀測站查不到的是條款第一版的日期，F117）。
   *  點開看條款各版本的日期與文號。原本這一列是「本版上市日」＝條款最新一版的日期（約三分之一是逕修或修正，不是備查）。
   *  來源：條款的版本紀錄（每張的備查日都在條款列的版本裡）；備查日不是最新一版時不畫螢光筆（nohl：原文段落標的是最新一版） */
  function launchCell(p, c) {
    const f = fieldOf(c, "launch"), d = p.approved;
    const vers = (p.versions || []).filter((x) => x && x.d).slice().sort((a, b) => b.d.localeCompare(a.d)).map((x) => [x.d, x.c || ""]);
    if (!d) {   // 沒有備查日（資料不完整的測試商品）：照舊用條款的日期
      if (f) return fieldCell(c, "launch");
      const m = textCell((vers[0] || [])[0] || p.launch, c.base);
      return m.missing ? missCell(c, "launch") : Object.assign(m, vers.length > 1 ? { detail: vers } : {});
    }
    const latest = f ? f.value : (vers[0] || [])[0], src = f ? docSrc(c, Object.assign({}, f, latest === d ? {} : { excerpt: undefined, hl: undefined })) : c.base;
    const detail = f && f.detail ? f.detail : vers;
    return Object.assign(textCell(d, src), { value: d }, detail.length ? { detail } : {}, latest !== d ? { nohl: true } : {});
  }
  /** 保發中心銷售狀態、核備日期與文號（F158）：data/tii/tii-status.json（scripts/export_tii_status.py；保險事業發展中心保險商品查詢資料庫）。
   *  照保發中心印的；沒有讀到檔案或保發中心沒對到這張商品，寫「保發中心查無」。保發中心的檔案連結要先過驗證碼，來源只連到資料庫首頁 */
  const tiiSrc = (c) => source("clause", (c.tiiMeta && c.tiiMeta.title) || "保險事業發展中心 保險商品查詢資料庫", { url: (c.tiiMeta && c.tiiMeta.url) || null, as_of: (c.tiiMeta && c.tiiMeta.as_of) || null });
  const tiiCell = (c, val) => { const s = tiiSrc(c), v = c.tii && val(c.tii); return v ? Object.assign(textCell(v, s), c.tii.tii_name ? { detail: [["保發中心商品名稱", c.tii.tii_name]] } : {}) : missingCell(null, s, "保發中心查無"); };
  /** 文件沒有年繳保費的，用保發中心費率表讀的（F166，scripts/export_tii_status.py）；文件有的不蓋 */
  const withTii = (f, t) => (t && t.std_premium && !(f && f.std_premium) ? Object.assign({}, f, { std_premium: t.std_premium }) : f);
  const tiiStatusCell = (p, c) => tiiCell(c, (t) => t.status);
  const tiiFilingCell = (p, c) => tiiCell(c, (t) => (t.appr_no ? `${t.appr_no}${t.appr_date ? `（${t.appr_date}）` : ""}` : null));
  // 給付項目：各家叫法不同，先歸成同一種再看是不是每張都有；每張依法都有的（變額年金返還帳戶價值、壽險身故與完全失能…）不列
  const COVER = [[/保證(?:最低)?身故/, "保證身故"], [/身故|喪葬/, "身故"], [/完全失能/, "完全失能"], [/祝壽|滿期/, "祝壽"], [/帳戶價值之返還|返還保單帳戶價值/, "返還"], [/未支領/, "未支領"], [/^年金(?:給付)?$/, "年金"]];
  const COVER_STD = { va: ["身故", "返還", "未支領", "年金"], life: ["身故", "完全失能", "祝壽", "返還"] };
  /** 給付項目的文字：real-data.js 沒有填的投資型（法巴 12 張），用條款封面的「給付項目」 */
  const coverText = (p, fields) => (blank(p.coverage) && fields && fields.coverage ? fields.coverage.display : p.coverage);
  const coverItems = (text) => (blank(text) ? [] : String(text).split("、").map((x) => x.trim()).filter(Boolean).map((x) => [x, (COVER.find(([re]) => re.test(x)) || [0, x])[1]]));
  function coverCommon(ps, fieldsOf) {
    const sets = ps.map((p) => [p, coverText(p, fieldsOf(p.id))]).filter(([, t]) => !blank(t)).map(([p, t]) => new Set(coverItems(t).map((x) => x[1]).concat(COVER_STD[invKind(p)] || [])));
    return sets.length ? new Set([...sets[0]].filter((x) => sets.every((s) => s.has(x)))) : new Set();
  }
  function coverageCell(p, c) {
    const f = fieldOf(c, "coverage"), text = coverText(p, c.fields);
    if (f && p.line !== "inv") return fieldCell(c, "coverage");
    if (blank(text) || (p.line === "inv" && !p.src && !f)) return missCell(c, "coverage");
    const own = [...new Set(coverItems(text).filter(([, k]) => !c.batch.common.has(k)).map((x) => x[0]))];
    return Object.assign(textCell(own.join("、") || "無其他項目", f ? docSrc(c, f) : c.base), { detail: [["完整給付項目", text]] });
  }
  const yesCell = (b, text, src) => (b ? textCell(text, src) : null);

  // ---------- 投資標的（真實資料，F110–F112）：data/fund-links.json，全部照抄說明書 ----------
  const FUND_KINDS = ["fund", "etf", "managed", "money"];
  const FUND_KIND_NAME = { fund: "共同基金", etf: "ETF", managed: "全委帳戶", money: "貨幣帳戶" };
  /** 這張保單可以連結的標的：{ as_of, rebates, funds:[{ id, page, page_fees, name, type, … }] }；檔案裡沒有這張就回 null（不從別張代替） */
  function fundLinks(docs, pid) {
    const all = docs && docs.funds, x = all && !String(pid).startsWith("_") ? all[pid] : null;
    if (!x || !Array.isArray(x.funds) || !x.funds.length) return null;
    const pool = all._funds || {};
    return { as_of: x.as_of || null, rebates: x.rebates || [], funds: x.funds.filter(([k]) => pool[k]).map(([k, page, pageFees]) => Object.assign({ id: k, page, page_fees: pageFees || page }, pool[k])) };
  }
  // 說明書的某一頁；jump：點格子時可以直接開到那一頁（沒有原文段落也開）
  const fundDoc = (c, page, asOf) => Object.assign(docSrc(c, { doc: "prospectus", page }), asOf ? { as_of: asOf } : {}, { jump: true });
  /** 共同基金／ETF／全委帳戶：幾檔幾個；貨幣帳戶：有哪些幣別。沒有就寫「無」 */
  const fundCountCell = (type) => (p, c) => {
    const L = c.funds; if (!L) return missCell(c, "fund_n_" + type);
    const fs = L.funds.filter((f) => f.type === type);
    if (!fs.length) return textCell("無", fundDoc(c, L.funds[0].page));
    const src = fundDoc(c, fs[0].page), unit = type === "managed" ? "個" : "檔";
    if (type === "money") { const cs = [...new Set(fs.map((f) => f.cur).filter(Boolean))]; return Object.assign(textCell(cs.length > 3 ? `${cs.slice(0, 3).join("、")} 等 ${cs.length} 種` : cs.join("、") || `${fs.length} ${unit}`, src), { detail: fs.map((f) => [f.name, f.cur || "—"]) }); }
    return Object.assign(textCell(`${group3(String(fs.length))} ${unit}`, src), { value: fs.length }, type === "managed" ? { detail: fs.map((f) => [f.name, f.manager || "—"]) } : {});
  };
  // 類全委撥回／再投入（F136，業師 2026-12-16：原本條款寫的「現金／再投入」是聯集，看不出差別）：數說明書全委帳戶表的帳戶，一個帳戶＝表上一列；
  // 同一檔代操分撥回版、再投入版時各算一個。依序判斷：名稱寫再投入的 → 再投入；名稱寫撥回的 → 撥回；名稱看不出來看說明書的撥回欄（payout.has）；都沒有 → 未載明（不猜）。
  // 法巴條款寫明：名稱標「撥現」的現金給付、標「轉投入」的撥回金額再投入該標的。撥回給付到停泊帳戶算撥回（工程預設，README 待決定）
  const REINVEST_RE = /轉投入|再投入|累積|不撥回|不配息/, PAYOUT_RE = /撥現|撥回|提解|提減|月配|配息|現金/;
  const PAYOUT_SIDE = { payout: "撥回", reinvest: "再投入", unknown: "未載明" };
  function payoutSide(f) {
    const n = String(f.name || ""), has = f.payout && f.payout.has;
    return REINVEST_RE.test(n) ? "reinvest" : PAYOUT_RE.test(n) ? "payout" : has === true ? "payout" : has === false ? "reinvest" : "unknown";
  }
  /** 撥回 N 個｜再投入 M 個（一邊沒有寫「無」；判斷不了的加「｜未載明 K 個」）；沒有全委帳戶寫「無」；點開列出每個帳戶歸哪一邊。
   *  nohl：compare-quotes.json 的 payout 原文段落標的是條款的給付方式（舊的格子），不是這一格，開說明書那一頁就好 */
  function payoutSplitCell(p, c) {
    const L = c.funds; if (!L) return missCell(c, "payout");
    const ms = L.funds.filter((f) => f.type === "managed"); if (!ms.length) return textCell("無", fundDoc(c, L.funds[0].page));
    const sides = ms.map((f) => [f, payoutSide(f)]), n = (k) => sides.filter(([, x]) => x === k).length, part = (k) => (n(k) ? `${n(k)} 個` : "無");
    const display = `撥回 ${part("payout")}｜再投入 ${part("reinvest")}${n("unknown") ? `｜未載明 ${n("unknown")} 個` : ""}`;
    return Object.assign(textCell(display, fundDoc(c, ms[0].page)), { nohl: true, counts: { payout: n("payout"), reinvest: n("reinvest"), unknown: n("unknown") }, detail: sides.map(([f, x]) => [f.name, PAYOUT_SIDE[x]]) });
  }
  /** 通路報酬：一家照抄；多家寫最小到最大（「無」算 0）；展開每家一行 */
  function rebateCell(p, c) {
    const rb = c.funds && c.funds.rebates; if (!rb || !rb.length) return missCell(c, "fund_rebate");
    const share = (r) => String(r.share || "").replace(/\s+/g, " ").trim(), texts = [...new Set(rb.map(share))];
    const nums = rb.flatMap((r) => (share(r) === "無" ? ["0"] : share(r).match(/[\d.]+/g) || [])), upTo = rb.every((r) => /不多於/.test(share(r)));
    const lo = nums.reduce((a, b) => (+b < +a ? b : a), nums[0]), hi = nums.reduce((a, b) => (+b > +a ? b : a), nums[0]);
    const display = texts.length === 1 ? `通路服務費分成 ${texts[0]}` : `通路服務費分成 ${upTo ? "不多於 " : ""}${lo === hi ? hi : `${lo}%–${hi}`}%`;
    return Object.assign(textCell(display, fundDoc(c, rb[0].page)), { detail: rb.map((r) => [r.inst, share(r)]) });
  }
  /** 「建立此產品投資標的比較表」：有標的資料才有連結 */
  function fundLinkCell(p, c) {
    const L = c.funds; if (!L) return missCell(c, "funds");
    return Object.assign(textCell("建立此產品投資標的比較表", fundDoc(c, L.funds[0].page)), { value: L.funds.length, link: "funds" });
  }

  // ---------- 保險商品的列：共通層＋各專屬層（F76） ----------
  // 每一列：key、label、layer；applies_to（va／life／all，只用在 inv）；na(p) 這張不適用；hideSame 每格都有值而且一樣時整列不出現；hideMissing 每格都沒資料時整列不出現；expand 可展開；cell 省略＝直接用 compare-fields.json 的值
  const row = (key, label, o = {}) => Object.assign({ key, label }, o);
  const onlyBack = { na: (p, c) => !/還本/.test(nameOf(p)) && !fieldOf(c, "survival_start") };   // 還本型才有；名稱沒寫「還本」但條款有生存金的也算
  const COMMON = { id: "basic", label: "基本資料", layer: "common", rows: [
    row("company", "保險公司", { cell: (p, c) => textCell(coName(p.co), c.base) }),
    // 「商品代碼」列停用（F183）：觀測站的代碼是一長串登記編號（全球 264131MA4B…），不是業務看得懂的代碼；codeOf、productCodes 留給搜尋用（F86）
    row("product_type", "險種細類", { hideSame: true, cell: (p, c) => textCell(productType(p), c.base) }),
    row("currency", "幣別", { cell: currencyCell }),
    row("pay_term", "繳費年期", { cell: (p, c) => orOld(c, "pay_term", {}, () => textCell(p.pay, c.base)) }),
    row("issue_age", "投保年齡", { cell: (p, c) => orOld(c, "issue_age", {}, () => textCell(p.age, c.base)) }),
    row("min_amount", "最低保費／保額", { cell: (p, c) => orOld(c, "min_amount", {}, () => textCell(p.min, c.base)) }),
    row("coverage_end", "保險期間", { na: (p) => isVA(p) || layerOf(p) === "annuity" }),
    row("std_premium", "年繳保費", { na: (p) => ["inv", "annuity"].includes(layerOf(p)), skip: (env) => env.only === "mortgage" }),   // 房貸壽險自己一組時改放在專屬層（每百萬保額，緊貼給付項目）
    // 「銷售狀態」列停用（F143）：停售的商品本來就不收錄，每一張都是銷售中；「新上市」改成欄頭的標記（freshness）
    row("launch", "備查日", { cell: launchCell, info: "保險公司向保險局報備之日期，非實際開賣日。" }),   // 原「本版上市日」（F142）
    row("tii_status", "保發中心銷售狀態", { cell: tiiStatusCell, info: "保險事業發展中心「保險商品查詢資料庫」的標示；所有版本皆停售才標示「已停售」。" }),   // F158
    row("tii_filing", "核備日期與文號", { cell: tiiFilingCell, info: "保險事業發展中心「保險商品查詢資料庫」登載的最新一版核備文號與核備日期。" }),   // F158
    row("banks", "上架銀行", { cell: bankCell, info: "取自各銀行官網的保險商品清單，不在條款裡；沒有列出的銀行不代表沒有販售。" }),
  ] };
  const R_ = {   // 好幾層共用的列：同一個 key 同一個寫法
    front_fee: row("front_fee", "保費費用", { unit: "%", better: "low", cell: (p, c) => orOld(c, "front_fee", { unit: "%" }, () => numCell(p.premCharge, "front_fee", c, "%", c.base)) }),
    surrender: row("surrender_schedule", "解約費率", { unit: "%", yearly: true, better: "low", cell: surrenderCell }),
    withdrawal: row("withdrawal", "部分提領", { cell: (p, c) => orOld(c, "withdrawal", {}, () => yesCell(p.feat && p.feat.wd, "有", c.base)) }),
    loan: row("loan_ratio", "保單借款成數", { unit: "%" }),
    declared: row("declared_rate", "宣告利率", { unit: "%", better: "high", cell: (p, c) => { const m = numCell(p.declared, "declared_rate", c, "%", rateSrc(p)); return m.missing ? fieldCell(c, "declared_rate", { unit: "%" }) : Object.assign(m, p.declaredMonth ? { detail: [["公告月份", p.declaredMonth]] } : {}); } }),
    payback: row("payback_year", "保本年", {}),
    predetermined: row("predetermined_rate", "預定利率", { unit: "%" }),
    loading: row("loading_rate", "預定附加費用率", { unit: "%" }),
    nonmed: row("nonmed_limit", "免體檢上限", { info: "不用體檢就能投保的最高保額，依投保年齡分段；數字取自商品說明書或 DM 的投保規則。" }),   // F147
    discount: row("discount", "高保額折扣"), reduced: row("reduced_paidup", "減額繳清／展期"), fx: row("fx_handling", "外幣收付", { na: (p) => p.cur === "TWD" }), maturity: row("maturity_benefit", "祝壽／滿期保險金"),
    deathCalc: row("death_calc", "身故保險金計算方式"), coverage: row("coverage", "給付項目", { hideSame: true, cell: coverageCell }),
    accum: row("annuity_min_accum", "最短累積期", { hideSame: true, applies_to: "va" }), age: row("annuity_age", "年金化年齡", { applies_to: "va" }), guarantee: row("annuity_guarantee", "保證期間", { applies_to: "va" }),
    cap: row("annuity_cap", "年金金額上下限", { applies_to: "va" }), maxAge: row("annuity_max_age", "最高給付年齡", { applies_to: "va" }),
  };
  // 法定揭露的比值（觀測站「保險商品成本分析」）：（解約金＋已領生存金與可能紅利）÷ 應繳保費，兩邊都加計 1.75% 利息；繳費年期不同不能直接比，不標有利不利
  const RATIO10 = "第 10 年解約金比值（計息）";
  const LAYER_GROUPS = {
    inv: [
      { id: "result", label: "客戶結果", rows: [row("av_ratio", "帳戶價值 ÷ 已繳保費", { unit: "%", expand: true, cell: avCell })] },   // 各家範例的年齡、性別、保費不同，只並列，不標有利不利
      { id: "fees", label: "費用", rows: [
        row("topup", "追加保費"), R_.front_fee, Object.assign({}, R_.discount, { label: "高保費折減", hideMissing: true, info: "保費費用率依每次繳費金額分級時，費率降到最低那一級的門檻；各級費率在明細。" }), row("account_fee", "帳戶管理費", { unit: "%", yearly: true, better: "low", cell: accountCell }), row("maint_fee", "保單維護費"),
        row("coi", "保險成本（45 歲男，每月每萬元）", { applies_to: "life", cell: coiCell }),   // 名稱跟著使用者選的年齡、性別（build 的 opts.coi，F135）
        row("gmdb_fee", "身故保證費用", { applies_to: "va" }), row("switch_fee", "轉換"),
      ] },
      { id: "surrender", label: "解約與提領", rows: [R_.surrender, R_.withdrawal, R_.loan] },
      { id: "coverage", label: "保障與給付", rows: [
        row("death_type", "身故給付型態", { applies_to: "life", cell: (p, c) => orOld(c, "death_type", {}, () => textCell(p.deathType, c.base)) }),
        row("death_floor", "身故保障下限", { applies_to: "life" }), row("corridor_mode", "最低比率套用", { applies_to: "life" }),
        row("min_guarantee", "最低身故保證", { better: "yes", hideSame: true, cell: (p, c) => orOld(c, "min_guarantee", {}, () => textCell(p.minGuar, c.base)) }),
        row("sa_rule", "保額規則", { applies_to: "life" }), Object.assign({}, R_.nonmed, { applies_to: "life", hideMissing: true }), row("withdrawal_sa", "提領對保額", { applies_to: "life" }), row("lapse_age", "範例停效年齡", { applies_to: "life" }),
        row("bonus", "加值給付", { better: "yes", cell: (p, c) => orOld(c, "bonus", {}, () => yesCell(p.feat && p.feat.bonus, "有", c.base)) }), R_.coverage,
      ] },
      { id: "annuity", label: "年金化", rows: [R_.accum, R_.age, R_.guarantee, R_.cap, row("annuity_adjust", "年金金額調整", { applies_to: "va" }), row("annuity_remainder", "未支領年金餘額", { applies_to: "va" }), row("annuity_freq", "給付頻率", { applies_to: "va" }), R_.maxAge, row("account_rule", "帳戶類型限制", { applies_to: "va" })] },
      // 投資標的（F111）：跟上面保單本身的列分開（section）；四個檔數列大家都「無」時不出現（hideNone）。舊的「連結標的」組改成這一組，id 不改
      { id: "funds", label: "投資標的", section: true, rows: [
        ...FUND_KINDS.map((k) => row("fund_n_" + k, FUND_KIND_NAME[k], { hideNone: true, cell: fundCountCell(k) })),
        row("payout", "類全委撥回／再投入", { hideNone: true, cell: payoutSplitCell }), Object.assign({}, R_.declared, { label: "貨幣帳戶宣告利率" }),   // F136：原「類全委撥回」照抄條款的給付方式（現金／再投入／停泊帳戶），改數說明書的帳戶；鍵名不改
        row("fund_rebate", "通路報酬", { cell: rebateCell }), row("funds", "標的比較", { cell: fundLinkCell }),
      ] },
    ],
    savings: [
      { id: "result", label: "結果", rows: [row("cv_ratio", RATIO10, { unit: "%" }), R_.payback] },
      { id: "rate", label: "利率", rows: [R_.predetermined, R_.declared, row("dividend_option", "增值回饋分享金給付方式"), row("bonus_basis", "分享金計算基礎"), R_.loading] },
      { id: "terms", label: "條件", rows: [R_.deathCalc, R_.maturity, row("survival_start", "還本起始", onlyBack), row("survival_rate", "還本比率", onlyBack), R_.discount, Object.assign({}, R_.nonmed, { hideMissing: true }), row("installment_option", "分期給付"), row("extra_benefits", "附加給付", { hideSame: true }), R_.fx, R_.loan, R_.reduced] },
    ],
    par: [
      { id: "result", label: "結果", rows: [row("par_surrender_ratio", RATIO10, { unit: "%" }), row("par_death_total", "身故總額 ÷ 保額"), R_.payback] },
      { id: "dividend", label: "紅利", rows: [row("par_style", "紅利型態"), row("par_dividend_option", "紅利給付方式"), row("par_scenario_rates", "情境報酬率"),   // 法規禁止拿分紅率比較：只並列，不標有利不利
        row("par_distribution_ratio", "分配比例"), row("par_bonus_start", "紅利開始年度"), row("par_terminal_bonus", "終期紅利"), row("par_realization_rate", "分紅實現率")] },
      { id: "rate", label: "利率與費用", rows: [R_.predetermined, R_.loading] },
      { id: "terms", label: "條件", rows: [R_.maturity, R_.deathCalc, row("survival_benefit", "生存金"), R_.discount, Object.assign({}, R_.nonmed, { hideMissing: true }), R_.loan, R_.reduced, R_.fx] },
    ],
    annuity: [
      { id: "result", label: "結果", rows: [row("cv_ratio", RATIO10, { unit: "%" })] },
      { id: "type", label: "型態", rows: [row("annuity_type", "年金型態", { hideSame: true, cell: (p, c) => { if (fieldOf(c, "annuity_type")) return fieldCell(c, "annuity_type"); const m = nameOf(p).match(/[（(]([甲乙])型[）)]/); return m ? textCell(m[1] + "型", c.base) : missCell(c, "annuity_type"); } })] },
      { id: "fees", label: "費用", rows: [R_.front_fee, R_.surrender] },
      { id: "coverage", label: "保障", rows: [Object.assign({}, R_.deathCalc, { label: "累積期間身故" })] },
      { id: "annuity", label: "年金化", rows: [R_.accum, R_.age, R_.guarantee, R_.cap, R_.maxAge].map((r) => Object.assign({}, r, { applies_to: undefined })) },
      { id: "rate", label: "利率", rows: [R_.declared] },
      { id: "liquidity", label: "流動性", rows: [R_.withdrawal, R_.loan] },
      { id: "terms", label: "條件", rows: [R_.fx] },
    ],
    mortgage: [
      { id: "sa", label: "保額", rows: [row("sa_pattern", "保額型態"), row("decrease_rule", "遞減方式"), row("decreasing_floor", "遞減型保底"), row("loan_cover_ratio", "保額上限（貸款倍數）")] },
      { id: "premium", label: "保費與給付", rows: [row("std_premium", "保費（每百萬保額）", { unit: "每百萬保額" }), R_.coverage, row("surrender_value", "解約金"), R_.discount, row("riders", "附約")] },
      { id: "terms", label: "條件", rows: [row("max_end_age", "期滿年齡上限", { hideSame: true }), R_.nonmed, row("beneficiary", "受益人安排", { hideSame: true })] },
    ],
    health: [   // 等有醫療險資料再接
      { id: "health", label: "醫療與健康", rows: [row("hospital_misc", "住院雜費額度"), row("surgery_def", "手術定義"), row("waiting_period", "等待期"), row("guaranteed_renewal", "保證續保"), row("max_renewal_age", "最高續保年齡")] },
    ],
    efficiency: [
      { id: "efficiency", label: "資金效率與風險", rows: [
        row("loss_y1", "第 1 年保本率", { unit: "%", na: (p) => layerOf(p) === "mortgage", cell: lossCell }),   // 原「第 1 年損耗」（F183）：key 不改
        Object.assign({}, R_.payback, { na: (p) => ["inv", "mortgage"].includes(layerOf(p)) }),
        row("leverage", "保障槓桿比", { na: (p) => isVA(p) || layerOf(p) === "annuity" }),
      ] },
    ],
  };
  /** 這批商品要顯示哪幾組、哪幾列：同一層 → 共通層＋專屬層；混層 → 共通層＋資金效率與風險。投資型同一類時，另一類的列整列不出現 */
  function groupsFor(ps) {
    const ls = [...new Set(ps.map(layerOf))], only = ls.length === 1 ? ls[0] : null, env = { only, layers: ls }, kinds = new Set(ps.map(invKind));
    const pack = (g, layer) => ({ id: g.id, label: g.label, section: !!g.section, rows: g.rows.filter((r) => !(r.skip && r.skip(env)) && !(r.applies_to && r.applies_to !== "all" && layer === "inv" && !kinds.has(r.applies_to)) && !(r.na && ps.every(r.na))).map((r) => Object.assign({}, r, { layer }, layer === "inv" ? { applies_to: r.applies_to || "all" } : {})) });
    const own = only || "efficiency";
    return { only, groups: [pack(COMMON, "common")].concat(LAYER_GROUPS[own].map((g) => pack(g, own))).filter((g) => g.rows.length) };
  }
  const notFor = (def, p, c) => (def.na && def.na(p, c)) || (def.layer === "inv" && def.applies_to !== "all" && def.applies_to !== invKind(p));
  /** 格子加上「跳到 PDF」的資訊（spec 29b）：從文件抓的值已經帶頁碼；其他條款欄位用條款的頁碼，條款沒有時用說明書的頁碼；都沒有就開條款第 1 頁。 */
  const OLD_KEY = { pay_term: "pay", payout: "distribution" };   // 頁碼表（clauses.json、prospectus.json 的 pageOf）用的舊 key
  function withDoc(cell, key, c) {
    if (cell.missing || cell.na || cell.source.doc || cell.source.kind !== "clause" || cell.source.label !== c.base.label || !c.src) return cell;
    const k = OLD_KEY[key] || key, cp = c.clause && c.clause.pageOf && c.clause.pageOf[k], pp = c.pros && c.pros.pageOf && c.pros.pageOf[k];
    const d = cp ? { doc: "clause", page: cp, url: pageUrl(c.src, cp) } : pp ? { doc: "prospectus", page: pp, url: pageUrl(c.pros.url, pp), as_of: issueDate(c.pros.issue), filing: c.pros.filing || null } : { doc: "clause", page: null, url: c.src };
    cell.source = Object.assign({}, cell.source, d);
    return cell;
  }

  // ---------- 投資標的（模擬資料，F62）：停用（F113）。FUNDS、FUND_GROUPS、buildFunds、similarFunds 留著不刪，畫面、匯出、小助手都不用；真實資料見 FUND_GROUPS_REAL、buildPolicyFunds ----------
  const FUND_TYPES = { fund: "共同基金", etf: "ETF", managed: "代操帳戶", money: "貨幣帳戶" };
  const F = (id, name, type, asset, region, cur, risk, expense, ret1y, ret3y, stop, rebate) => ({ id, name, type, asset, region, cur, risk, expense, ret1y, ret3y, stop, rebate });
  const FUNDS = [
    F("T01", "全球科技股票基金", "fund", "股票", "全球", "USD", 5, 1.75, 18.42, 11.37, null, 0.5),
    F("T02", "美國高收益債券基金", "fund", "債券", "美國", "USD", 3, 1.35, 7.86, 4.12, null, 0.6),
    F("T03", "亞太平衡收益基金", "fund", "平衡", "亞太", "USD", 4, 1.5, 9.31, 5.08, null, 0.45),
    F("T04", "台灣中小型股票基金", "fund", "股票", "台灣", "TWD", 5, 1.6, 22.15, 13.64, null, 0.4),
    F("T05", "全球投資等級債券基金", "fund", "債券", "全球", "USD", 2, 0.95, 4.73, 1.92, null, 0.35),
    F("T06", "台灣高股息 ETF", "etf", "股票", "台灣", "TWD", 4, 0.43, 15.28, 10.51, null, 0),
    F("T07", "美國 20 年期公債 ETF", "etf", "債券", "美國", "USD", 3, 0.15, -2.37, -6.84, null, 0),
    F("T08", "全球 ESG 永續 ETF", "etf", "股票", "全球", "USD", 4, 0.3, 13.62, 8.25, null, 0),
    F("T09", "美國標普 500 ETF", "etf", "股票", "美國", "USD", 4, 0.09, 21.04, 12.86, null, 0),
    F("T10", "穩健收益代操帳戶", "managed", "平衡", "全球", "USD", 3, 1.2, 6.94, 4.57, 8, 0.3),
    F("T11", "積極成長代操帳戶", "managed", "股票", "全球", "USD", 4, 1.4, 14.73, 8.92, 12, 0.3),
    F("T12", "月配息全權委託帳戶", "managed", "平衡", "全球", "TWD", 3, 1.3, 5.82, 3.66, 6, 0.25),
    F("T13", "台幣貨幣帳戶", "money", "貨幣", "台灣", "TWD", 1, 0, 1.35, 1.1, null, 0),
    F("T14", "美元貨幣帳戶", "money", "貨幣", "美國", "USD", 1, 0, 4.12, 3.48, null, 0),
    F("T15", "澳幣貨幣帳戶", "money", "貨幣", "澳洲", "AUD", 1, 0, 3.26, 2.71, null, 0),
    F("T16", "日圓貨幣帳戶", "money", "貨幣", "日本", "JPY", 1, 0, 0.12, 0.05, null, 0),
  ];
  const FUND_AS_OF = "2026-10-31";
  const fundSrc = () => source("mock", "模擬資料", { as_of: FUND_AS_OF });
  const FUND_GROUPS = [
    { id: "basic", label: "基本資料", rows: [
      { key: "type", label: "類型", cell: (f, c) => textCell(FUND_TYPES[f.type], c.base) },
      { key: "asset", label: "資產類別", cell: (f, c) => textCell(f.asset, c.base) },
      { key: "region", label: "投資區域", cell: (f, c) => textCell(f.region, c.base) },
      { key: "currency", label: "計價幣別", cell: (f, c) => textCell(f.cur, c.base) },
      { key: "risk", label: "風險等級", better: "low", cell: (f, c) => ({ value: f.risk, display: "RR" + f.risk, unit: null, rounding: null, rule: null, source: c.base, missing: false }) },
    ] },
    { id: "cost", label: "費用與退佣", rows: [
      { key: "expense", label: "費用率（年）", unit: "%", better: "low", cell: (f, c) => numCell(f.expense, "fund_rate", c, "%", c.base) },
      { key: "rebate", label: "退佣（給保險公司）", unit: "%", better: "high", cell: (f, c) => numCell(f.rebate, "fund_rate", c, "%", c.base) },
    ] },
    { id: "perf", label: "績效", rows: [
      { key: "ret1y", label: "近 1 年報酬", unit: "%", better: "high", cell: (f, c) => numCell(f.ret1y, "fund_rate", c, "%", c.base) },
      { key: "ret3y", label: "近 3 年年化報酬", unit: "%", better: "high", cell: (f, c) => numCell(f.ret3y, "fund_rate", c, "%", c.base) },
    ] },
    { id: "mech", label: "機制", rows: [
      { key: "stop_profit", label: "停利機制", better: "yes", cell: (f, c) => ({ value: f.stop == null ? "無" : "有", display: f.stop == null ? "無" : `有（報酬達 ${f.stop}%）`, unit: null, rounding: null, rule: null, source: c.base, missing: false }) },
    ] },
  ];

  // ---------- 比較：差異、▲▼、跟基準比 ----------
  const cmpVal = (cell) => (cell.missing || cell.na ? null : cell.value);
  const sameKey = (cell) => (cell.missing || cell.na ? null : JSON.stringify(cell.rounding ? cell.value : [cell.value, cell.display]));   // 文字格連顯示文字一起比（同樣 100 元、免收門檻不同也算不同）
  function judge(row, ids, cells, baseId) {
    const known = ids.map((id) => sameKey(cells[id])).filter((v) => v != null);
    row.differs = new Set(known).size > 1;
    row.best = []; row.worst = []; row.vs_base = {};
    if (!row.better || row.yearly) return row;
    const score = (v, c) => (v == null ? null : row.better === "yes" ? (c.display === "無" || c.display === "未提供" ? 0 : 1) : typeof v === "number" ? (row.better === "low" ? -v : v) : null);
    const sc = ids.map((id) => [id, score(cmpVal(cells[id]), cells[id])]).filter(([, s]) => s != null);
    if (sc.length >= 2 && new Set(sc.map((x) => x[1])).size > 1) {
      const hi = Math.max(...sc.map((x) => x[1])), lo = Math.min(...sc.map((x) => x[1]));
      row.best = sc.filter((x) => x[1] === hi).map((x) => x[0]);
      row.worst = sc.filter((x) => x[1] === lo).map((x) => x[0]);
    }
    const b = baseId && sc.find((x) => x[0] === baseId);
    if (b) for (const [id, s] of sc) if (id !== baseId) row.vs_base[id] = s > b[1] ? "better" : s < b[1] ? "worse" : "same";
    return row;
  }

  const err = (code, message) => Object.assign(new Error(message), { code });
  function pickIds(ids, max, min = MIN) {
    if (ids != null && !Array.isArray(ids)) throw err("bad_request", "ids 要是編號的陣列");
    const out = [];
    for (const id of ids || []) if (id && !out.includes(id)) out.push(String(id));
    if (out.length < min || out.length > max) throw err("bad_request", `請選 ${min}–${max} 張`);
    return out;
  }

  /** 保險商品比較表。products：REAL_DATA.products；ids：商品編號；opts：{ meta（REAL_DATA.meta）, base（基準編號；預設第一張法巴商品）, pinSelf（法巴排最左，預設 true）, rule（相似條件 { id, name, text } 或 { criteria }，顯示與匯出用）, roundingMode（"company" 預設｜"unified"）, max,
   *  min（最少幾張，預設 2；原版＋草案的表只有 1 張真實商品，F127）, keepSame（每張都一樣的列也留著：草案改了那一列才看得到，F127） } */
  function build(products, ids, opts = {}) {
    const max = opts.max || MAX;
    ids = pickIds(ids, max, opts.min || MIN);
    const byId = new Map((products || []).map((p) => [p.id, p]));
    const miss = ids.filter((id) => !byId.has(id));
    if (miss.length) throw err("not_found", "找不到商品 " + miss.join("、"));
    let ps = ids.map((id) => byId.get(id));
    if (opts.pinSelf !== false) ps = ps.filter(isSelf).concat(ps.filter((p) => !isSelf(p)));
    const meta = opts.meta || {};
    const roundingMode = opts.roundingMode === "unified" ? "unified" : "company";
    const baseId = opts.base && ps.some((p) => p.id === opts.base) ? opts.base : (ps.find(isSelf) || {}).id || null;
    const docs = opts.docs || {}, clauseOf = (id) => (docs.clauses && docs.clauses[id]) || null;
    const prosOf = (id) => { const x = docs.prospectus && docs.prospectus[id]; return x && x.status === "ok" && x.url ? x : null; };
    // 沒有官網條款網址的（F77）：開觀測站的條款 PDF（data/clauses/insinfo/，docs.registryPdf）；不連觀測站網頁（F89）
    // 官網條款抓不到的（富邦投資型，clauses.json 的 not_pdf）也開觀測站的那一份
    const pdfOf = (p) => ((!p.src || (clauseOf(p.id) || {}).status === "not_pdf") && docs.registryPdf && docs.registryPdf[p.id]) || null;
    const srcOf = (p) => (p.src && pdfOf(p)) || p.src || null, registryOf = pdfOf;
    const fields = docs.fields || {}, conflicts = (fields._meta && fields._meta.conflicts) || {}, fieldsOf = (id) => (id !== "_meta" && fields[id]) || null;
    const batch = { common: coverCommon(ps, fieldsOf) }, { only, groups } = groupsFor(ps), coi = coiWho(opts.coi);
    for (const g of groups) for (const r of g.rows) if (r.key === "coi") r.label = coiLabel(coi);
    const ctx = new Map(ps.map((p) => [p.id, { p, co: p.co, cc: curClass(p.cur), roundingMode, base: baseSrc(p, meta), shelf: shelfSrc(p, meta), bank: bankSrc(p, meta), sur: surrenderSchedule(p, clauseOf(p.id), fieldsOf(p.id) && fieldsOf(p.id).surrender_schedule),
      clause: clauseOf(p.id), pros: prosOf(p.id), src: srcOf(p), registry: (docs.registry && docs.registry[p.id]) || null, registryPdf: pdfOf(p), fields: withTii(fieldsOf(p.id), docs.tii && docs.tii[p.id]), conflicts: conflicts[p.id] || [], batch, funds: fundLinks(docs, p.id), coi,
      tii: (docs.tii && docs.tii[p.id]) || null, tiiMeta: (docs.tii && docs.tii._meta) || null }]));
    const cellOf = (def, it) => {
      const p = byId.get(it.id), c = ctx.get(it.id);
      if (notFor(def, p, c)) return naCell(c.base);
      return withDoc(def.cell ? def.cell(p, c) : fieldCell(c, def.key, { unit: def.unit }), def.key, c);
    };
    const table = assemble("insurance", ps.map((p) => ({ id: p.id, name: p.short && p.auto ? p.short : p.name, full_name: p.name, company: p.co, company_name: coName(p.co), line: p.line, line_name: LINES[p.line] || p.line,
      layer: layerOf(p), premium_structure: premiumStructure(p, fieldsOf(p.id)), is_self: isSelf(p), cur_class: curClass(p.cur), src: p.src || null, as_of: lastVer(p) || meta.today || null, is_mock: false,
      filed: p.approved || null, fresh: freshness(p, opts.today),   // 備查日、「新上市」標記（F142、F143）
      code: ((fieldsOf(p.id) || {}).code || {}).display || codeOf(p) || null,   // 險種代號：畫面那一列停用（F183），匯出的商品清單照舊列
      docs: { clause: srcOf(p), registry: registryOf(p), prospectus: (prosOf(p.id) || {}).url || null, registry_page: (docs.registry && docs.registry[p.id]) || null } })),   // registry_page：觀測站這張商品的頁面（F178）
    groups, cellOf, baseId, opts, meta, roundingMode);
    return Object.assign(table, { layer: only, layer_name: only ? LAYERS[only] : null, coi });
  }

  // ---------- 一張保單的標的互比（F112，真實資料）：同一套比較表；每格的來源是說明書那一頁 ----------
  const FUND_MAX = MAX;   // 一次最多比幾檔（工程預設，跟保險商品表一樣，README 第 8 節待決定）
  const onlyType = (...types) => (f) => !types.includes(f.type);   // 只有這幾類有的列：其他類「不適用」
  // 貨幣帳戶是保險公司的計息帳戶：說明書多半只印幣別、投資內容、公司；沒印的欄寫「不適用」，不是「條款未載明」（使用者 2026-12-15）。有印的（富邦的經理費）照常顯示
  const moneyNA = (get) => (f) => f.type === "money" && blank(get(f));
  const pctVal = (s) => (s === "無" ? 0 : /^\d+(?:\.\d+)?%$/.test(String(s)) ? parseFloat(s) : s);   // 照抄的「1.70%」「無」可以比高低；「不多於0.7%」不比
  const fee = (k) => (f, c) => { const v = f.fees && f.fees[k]; return blank(v) ? missingCell(null, c.fees) : Object.assign(textCell(v, c.fees), { value: pctVal(v) }); };
  const ret = (k) => (f, c) => numCell(f.ret && f.ret[k], "fund_rate", c, "%", c.base);
  const pay = (f) => f.payout || {};
  /** 撥回率：分級的寫最高一級（說明書最後一級）的比率或金額，每一級的原文在面板裡 */
  function payoutCell(f, c) {
    const x = pay(f); if (x.has === false) return textCell("無", c.base);
    const m = String(x.rate_text || "").match(/(年率|金額)\s*[:：]\s*([\d.]+)\s*(%|[^\d\s。,，]+)?/);
    const cell = textCell(m ? (m[1] === "年率" ? `年率 ${m[2]}${m[3] || ""}` : `每單位 ${m[2]} ${m[3] || ""}`.trim()) : x.rate_text || (x.has ? "有" : null), c.base);
    return x.tiers && x.tiers.length ? Object.assign(cell, { detail: x.tiers.map((t, i) => [x.tiers.length > 1 ? `第 ${i + 1} 級` : "撥回條件", t]) }) : cell;
  }
  // 全委帳戶的平台資料（F146）：docs.managed＝data/market/managed-accounts.json（scripts/fetch_managed_accounts.py 從保險公司投資標的平台抓）；
  // 帳戶的 fund_keys 是 fund-links.json 的標的鍵（法巴、台灣人壽用代碼對、其他用名稱對）。值照抄平台；撥回率、波動、最大跌幅是程式算的，列名寫「試算」、面板有算式（R28）
  const _mIdx = new WeakMap();
  function managedOf(docs, f) {
    const M = docs && docs.managed; if (!M || !M.accounts || !f || f.type !== "managed") return null;
    let idx = _mIdx.get(M);
    if (!idx) { idx = new Map(); for (const a of Object.values(M.accounts)) for (const k of a.fund_keys || []) if (!idx.has(k)) idx.set(k, a); _mIdx.set(M, idx); }
    return idx.get(f.id) || null;
  }
  const spanOf = (col) => String(col).replace(/\(%\)$/, "").replace(/^近/, "");
  const perfAt = (a, which, span) => { const P = a && a.perf; if (!P || !P[which]) return null; const i = P.cols.findIndex((x) => spanOf(x) === span); return i < 0 ? null : P[which][i]; };
  const platSrc = (a, page) => Object.assign(source("clause", a.source.name, { url: (page && a.source[page]) || a.source.url, as_of: a.nav_last ? a.nav_last[0] : null }), { web: true });
  const MANAGED_FORMULA = {
    m_payout: "近 12 個月每單位撥回金額合計 ÷ 最新淨值（撥回日以平台公告為準）",
    m_vol3: "近 36 個月的月報酬（月底淨值＋當月每單位撥回）÷ 上月底淨值 − 1，取標準差 × √12",
    m_mdd1: "近一年每日淨值（撥回日把每單位撥回金額加回去）從高點往下的最大跌幅",
  };
  /** 全委帳戶近況的一格：get(a) 回 [值, 來源頁]；沒有平台資料或平台沒印 → 條款未載明 */
  const mCell = (get, o = {}) => (f, c) => {
    const a = c.managed; if (!a) return missingCell(o.unit || null, c.base);
    const [v, page, extra] = get(a), src = platSrc(a, page);
    const cell = o.unit === "%" ? numCell(v, "fund_rate", c, "%", src) : textCell(v, src);
    return Object.assign(cell, o.formula ? { formula: MANAGED_FORMULA[o.formula] } : {}, extra || {});
  };
  const payDetail = (a) => (a.payouts || []).slice(-12).reverse().map((r) => [r[0], r[4] != null ? `${r[4]} ${a.payout_unit || ""}`.trim() : r[6] != null ? `新增 ${r[6]} 單位` : "—"]);
  const MANAGED_ROWS = { id: "managed", label: "全委帳戶近況", rows: [
    { key: "m_nav", label: "最新淨值", na: onlyType("managed"), cell: mCell((a) => [a.nav_last ? `${a.nav_last[1]}（${a.nav_last[0]}）` : null, "nav"]) },
    { key: "m_inception", label: "成立日", na: onlyType("managed"), cell: mCell((a) => [a.inception, "url"]) },
    { key: "m_ret1_with", label: "近 1 年報酬（含撥回）", unit: "%", better: "high", na: onlyType("managed"), cell: mCell((a) => [perfAt(a, "with", "一年"), "perf"], { unit: "%" }) },
    { key: "m_ret1_without", label: "近 1 年報酬（不含撥回）", unit: "%", better: "high", na: onlyType("managed"), cell: mCell((a) => [perfAt(a, "without", "一年"), "perf"], { unit: "%" }) },
    { key: "m_ret3_with", label: "近 3 年報酬（含撥回）", unit: "%", better: "high", na: onlyType("managed"), cell: mCell((a) => [perfAt(a, "with", "三年"), "perf"], { unit: "%" }) },
    { key: "m_ret3_without", label: "近 3 年報酬（不含撥回）", unit: "%", better: "high", na: onlyType("managed"), cell: mCell((a) => [perfAt(a, "without", "三年"), "perf"], { unit: "%" }) },
    { key: "m_payout", label: "近 12 個月撥回率（試算）", unit: "%", na: onlyType("managed"), cell: mCell((a) => [a.calc && a.calc.payout ? a.calc.payout.yield_12m : null, "payout", { detail: payDetail(a) }], { unit: "%", formula: "m_payout" }) },
    { key: "m_vol3", label: "近 3 年波動（試算）", unit: "%", better: "low", na: onlyType("managed"), cell: mCell((a) => [a.calc ? a.calc.vol_3y : null, "nav"], { unit: "%", formula: "m_vol3" }) },
    { key: "m_mdd1", label: "近 1 年最大跌幅（試算）", unit: "%", better: "high", na: onlyType("managed"), cell: mCell((a) => [a.calc ? a.calc.mdd_1y : null, "nav"], { unit: "%", formula: "m_mdd1" }) },
  ] };
  const FUND_GROUPS_REAL = [
    { id: "basic", label: "基本資料", rows: [
      { key: "type", label: "類型", cell: (f, c) => Object.assign(textCell(FUND_KIND_NAME[f.type], c.base), f.note ? { detail: [["連結說明", f.note]] } : {}) },   // 「本標的於…不提供新契約連結」放在面板，不多一列
      { key: "region", label: "投資區域", na: moneyNA((f) => f.region), cell: (f, c) => textCell(f.region, c.base) },
      { key: "currency", label: "計價幣別", cell: (f, c) => textCell(f.cur, c.base) },
      { key: "manager", label: "管理機構", cell: (f, c) => textCell(f.manager, c.base) },
      { key: "content", label: "投資內容", na: onlyType("money"), cell: (f, c) => textCell(f.content, c.base) },
      { key: "risk", label: "風險等級", better: "low", na: moneyNA((f) => f.risk), cell: (f, c) => (f.risk == null ? missingCell(null, c.base) : Object.assign(textCell("RR" + f.risk, c.base), { value: f.risk })) },
    ] },
    { id: "cost", label: "費用", rows: [
      { key: "fee_mgmt", label: "經理費", unit: "%", better: "low", na: moneyNA((f) => f.fees && f.fees.mgmt), cell: fee("mgmt") },
      { key: "fee_trust", label: "委託報酬", unit: "%", better: "low", na: onlyType("managed"), cell: fee("trust") },
      { key: "fee_acct", label: "帳戶管理費", unit: "%", better: "low", na: onlyType("managed"), cell: fee("acct") },
      { key: "fee_custody", label: "保管費", unit: "%", better: "low", na: moneyNA((f) => f.fees && f.fees.custody), cell: fee("custody") },
      { key: "fee_buy", label: "申購費", unit: "%", better: "low", na: onlyType("etf"), cell: fee("buy") },
      { key: "fee_redeem", label: "贖回費", unit: "%", better: "low", na: onlyType("etf"), cell: fee("redeem") },
      { key: "fee_total", label: "總費用率", unit: "%", better: "low", na: moneyNA((f) => f.fees && f.fees.total), cell: fee("total") },
    ] },
    { id: "rebate", label: "退佣", rows: [{ key: "rebate", label: "通路報酬", na: moneyNA((f) => f.rebate_text), cell: (f, c) => textCell(f.rebate_text, c.base) }] },
    { id: "perf", label: "績效", rows: [
      { key: "ret_y1", label: "近 1 年報酬", unit: "%", better: "high", na: moneyNA((f) => f.ret && f.ret.y1), cell: ret("y1") },
      { key: "ret_y3", label: "近 3 年報酬", unit: "%", better: "high", na: moneyNA((f) => f.ret && f.ret.y3), cell: ret("y3") },
      { key: "ret_sd", label: "年化標準差", unit: "%", na: moneyNA((f) => f.ret && f.ret.sd), cell: ret("sd") },
    ] },
    { id: "mech", label: "機制", rows: [
      { key: "stop_profit", label: "停利機制", na: moneyNA((f) => f.stop_profit), cell: (f, c) => textCell(f.stop_profit, c.base) },
      { key: "payout_rate", label: "撥回率", na: onlyType("managed"), cell: payoutCell },
      { key: "payout_freq", label: "撥回頻率", na: onlyType("managed"), cell: (f, c) => (pay(f).has === false ? textCell("無", c.base) : textCell(pay(f).freq, c.base)) },
    ] },
    MANAGED_ROWS,
  ];
  /** 這張保單的標的清單（視窗的勾選清單用）：[{ id, name, type, type_name, cur, risk, manager, page 說明書頁碼 }]；沒有資料丟 not_found */
  function policyFunds(products, pid, opts = {}) {
    const p = (products || []).find((x) => x.id === pid); if (!p) throw err("not_found", "找不到商品 " + pid);
    const L = fundLinks(opts.docs, pid); if (!L) throw err("not_found", "這張保單沒有標的資料 " + pid);
    return { policy_id: pid, policy_name: p.name, company: p.co, company_name: coName(p.co), as_of: L.as_of, total: L.funds.length,
      counts: Object.fromEntries(FUND_KINDS.map((k) => [k, L.funds.filter((f) => f.type === k).length])),
      funds: L.funds.map((f) => ({ id: f.id, name: f.name, type: f.type, type_name: FUND_KIND_NAME[f.type], cur: f.cur || null, risk: f.risk == null ? null : f.risk, manager: f.manager || null, page: f.page })) };
  }
  /** 一張保單的標的比較表（F112）。pid：保單編號；ids：這張保單的標的鍵（省略＝全部，只在 ≤ FUND_MAX 檔時可以）；opts：{ docs, products, meta, base, roundingMode } */
  function buildPolicyFunds(products, pid, ids, opts = {}) {
    const p = (products || []).find((x) => x.id === pid); if (!p) throw err("not_found", "找不到商品 " + pid);
    const L = fundLinks(opts.docs, pid); if (!L) throw err("not_found", "這張保單沒有標的資料 " + pid);
    const byId = new Map(L.funds.map((f) => [f.id, f]));
    if (ids == null) { if (L.funds.length > FUND_MAX) throw err("bad_request", `這張保單有 ${L.funds.length} 檔標的，請選 2–${FUND_MAX} 檔`); ids = L.funds.map((f) => f.id); }
    else {   // 篩一種類型時可能只剩 1 檔：1–FUND_MAX 檔都可以
      if (!Array.isArray(ids)) throw err("bad_request", "ids 要是編號的陣列");
      ids = [...new Set(ids.filter(Boolean).map(String))];
      if (!ids.length || ids.length > FUND_MAX) throw err("bad_request", `請選 1–${FUND_MAX} 檔`);
    }
    const miss = ids.filter((id) => !byId.has(id));
    if (miss.length) throw err("not_found", "不是這張保單的標的 " + miss.join("、"));
    const roundingMode = opts.roundingMode === "unified" ? "unified" : "company";
    const docs = opts.docs || {}, pros = docs.prospectus && docs.prospectus[pid], c0 = { p, pros: pros && pros.status === "ok" && pros.url ? pros : null };
    const ctx = (f) => Object.assign({ co: p.co, cc: curClass(f.cur), roundingMode }, c0, { base: fundDoc(c0, f.page, f.as_of), fees: fundDoc(c0, f.page_fees, f.as_of), managed: managedOf(docs, f) });
    const baseId = opts.base && ids.includes(opts.base) ? opts.base : null, url = c0.pros ? c0.pros.url : null;
    const fs = ids.map((id) => byId.get(id)), groups = FUND_GROUPS_REAL.map((g) => Object.assign({}, g, { rows: g.rows.filter((r) => !(r.na && fs.every(r.na))) }));   // 挑的標的都不適用的列不出現
    const table = assemble("funds", fs.map((f) => ({ id: f.id, name: f.name, full_name: f.name, company: null, company_name: FUND_KIND_NAME[f.type], type: f.type, is_self: false,
      cur_class: curClass(f.cur), src: url, as_of: f.as_of || L.as_of, is_mock: false, page: f.page, docs: { prospectus: url } })),
    groups, (row, x) => { const f = byId.get(x.id), c = ctx(f); return row.na && row.na(f) ? naCell(c.base) : row.cell(f, c); }, baseId, opts, { today: L.as_of }, roundingMode);
    return Object.assign(table, { policy: { id: pid, name: p.name, company: p.co, company_name: coName(p.co) }, total: L.funds.length });
  }

  // ---------- 跨商品標的比較（F137，業師 2026-12-16）：比較表上幾張保單的標的放進同一張標的比較表 ----------
  // 「A 商品有甲乙丙、B 商品有丙丁戊，要比甲、丙、戊」：清單是各保單標的的聯集；同一檔標的只出現一次（fund-links.json 沒有 ISIN，用名稱判斷，見 sameFund）。
  // 一檔標的的鍵＝「保單:標的鍵」（第一張有它的保單＋那張保單說明書裡的標的鍵），網址 xf= 也用這個；同名的別張保單照樣算「可連結的保單」。
  // 欄位的值用說明書資料日最新的那一份（同日取比較表上排前面的保單），來源連到那份說明書；通路報酬是保單層級的協議，依保單分行照抄，不合併。
  // 同一檔：名稱相同（全形半形、空白不算）；貨幣帳戶是各家保險公司自己的帳戶，名稱一樣（「美元貨幣帳戶」）也只在同一家公司裡算同一個
  const sameFund = (f, p) => (f.type === "money" ? p.co + "|" : "") + String(f.name || "").normalize("NFKC").replace(/\s+/g, "");
  const policyName = (p) => (p.short && p.auto ? p.short : p.name);
  /** 比較表上的保單 → 同名標的歸成一組：[{ key, recs:[{ p, f }] }]，依保單順序、各保單說明書的順序；不到 2 張有標的資料丟 bad_request */
  function crossPool(products, pids, docs) {
    const ps = [...new Set((pids || []).map(String))].map((id) => (products || []).find((x) => x.id === id)).filter(Boolean);
    const have = ps.map((p) => [p, fundLinks(docs, p.id)]).filter(([, L]) => L);
    if (have.length < MIN) throw err("bad_request", "跨商品比較標的要 2 張以上有標的資料的保單");
    const by = new Map();
    for (const [p, L] of have) for (const f of L.funds) { const k = sameFund(f, p); let g = by.get(k); if (!g) by.set(k, (g = { key: k, recs: [] })); if (!g.recs.some((r) => r.p.id === p.id)) g.recs.push({ p, f }); }
    return { have, groups: [...by.values()] };
  }
  const repOf = (g) => g.recs.reduce((a, r) => (String(r.f.as_of || "") > String(a.f.as_of || "") ? r : a), g.recs[0]);   // 資料日最新的那一份
  /** 視窗的勾選清單：{ policies:[{ id, name, company, company_name, total }], total, funds:[{ id「保單:標的鍵」, alts 同名各保單的鍵, name, type, type_name, cur, risk, manager, home 放在哪張保單底下, policies:[保單編號] }] } */
  function crossFunds(products, pids, opts = {}) {
    const { have, groups } = crossPool(products, pids, opts.docs);
    return { policies: have.map(([p, L]) => ({ id: p.id, name: policyName(p), company: p.co, company_name: coName(p.co), total: L.funds.length })), total: groups.length,
      funds: groups.map((g) => { const h = g.recs[0], f = repOf(g).f; return { id: `${h.p.id}:${h.f.id}`, alts: g.recs.map((r) => `${r.p.id}:${r.f.id}`), name: f.name, type: f.type, type_name: FUND_KIND_NAME[f.type], cur: f.cur || null, risk: f.risk == null ? null : f.risk, manager: f.manager || null, home: h.p.id, policies: g.recs.map((r) => r.p.id) }; }) };
  }
  /** 跨商品標的比較表。pids：比較表上的保單；picks：「保單:標的鍵」1–FUND_MAX 檔（同名的算一檔）；opts：{ docs, roundingMode }。
   *  每一欄多帶 policies（可連結的保單）與 rep（值取自哪張保單的說明書）；最上面一列「可連結的保單」 */
  function buildCrossFunds(products, pids, picks, opts = {}) {
    if (!Array.isArray(picks)) throw err("bad_request", "picks 要是「保單:標的」的陣列");
    const { have, groups: pool } = crossPool(products, pids, opts.docs), byRec = new Map();
    for (const g of pool) for (const r of g.recs) byRec.set(`${r.p.id}:${r.f.id}`, g);
    const miss = picks.filter((x) => !byRec.has(String(x)));
    if (miss.length) throw err("not_found", "不是比較表上保單的標的 " + miss.join("、"));
    const seen = new Set(), chosen = [];
    for (const x of picks) { const g = byRec.get(String(x)); if (!seen.has(g.key)) { seen.add(g.key); chosen.push([String(x), g]); } }
    if (!chosen.length || chosen.length > FUND_MAX) throw err("bad_request", `請選 1–${FUND_MAX} 檔`);
    const roundingMode = opts.roundingMode === "unified" ? "unified" : "company", docs = opts.docs || {};
    const pros = (pid) => { const x = docs.prospectus && docs.prospectus[pid]; return x && x.status === "ok" && x.url ? x : null; };
    const cols = chosen.map(([id, g]) => { const r = repOf(g), c0 = { p: r.p, pros: pros(r.p.id) }, f = r.f;
      return { id, g, f, c: Object.assign({ co: r.p.co, cc: curClass(f.cur), roundingMode }, c0, { base: fundDoc(c0, f.page, f.as_of), fees: fundDoc(c0, f.page_fees, f.as_of), managed: managedOf(docs, f),
        links: g.recs.map((x) => ({ id: x.p.id, name: policyName(x.p), company_name: coName(x.p.co), rebate: x.f.rebate_text })) }) }; });
    const byId = new Map(cols.map((x) => [x.id, x]));
    const linkRow = { key: "policies", label: "可連結的保單", cell: (f, c) => Object.assign(textCell(c.links.map((l) => l.name).join("、"), c.base), { detail: c.links.map((l) => [l.company_name, l.name]) }) };
    const rebateRow = { key: "rebate", label: "通路報酬", na: moneyNA((f) => f.rebate_text), cell: (f, c) => {
      const l = c.links.filter((x) => !blank(x.rebate)), texts = [...new Set(l.map((x) => String(x.rebate).trim()))];
      if (!l.length) return missingCell(null, c.base);
      return Object.assign(textCell(texts.length === 1 ? texts[0] : l.map((x) => `${x.name}：${x.rebate}`).join("／"), c.base), { detail: l.map((x) => [x.name, x.rebate]) });
    } };
    const fs = cols.map((x) => x.f), groups = FUND_GROUPS_REAL.map((g) => Object.assign({}, g, { rows: (g.id === "basic" ? [linkRow].concat(g.rows) : g.rows).map((r) => (r.key === "rebate" ? rebateRow : r)).filter((r) => !(r.na && fs.every(r.na))) }));
    const table = assemble("funds", cols.map(({ id, f, c }) => ({ id, name: f.name, full_name: f.name, company: null, company_name: FUND_KIND_NAME[f.type], type: f.type, is_self: false,
      cur_class: curClass(f.cur), src: c.pros ? c.pros.url : null, as_of: f.as_of || null, is_mock: false, page: f.page, docs: { prospectus: c.pros ? c.pros.url : null },
      policies: c.links.map((l) => ({ id: l.id, name: l.name, company_name: l.company_name })), rep: { id: c.p.id, name: policyName(c.p) } })),
    groups, (row, x) => { const { f, c } = byId.get(x.id); return row.na && row.na(f) ? naCell(c.base) : row.cell(f, c); }, null, opts, { today: cols.map((x) => x.f.as_of || "").sort().pop() || null }, roundingMode);
    return Object.assign(table, { cross: { policies: have.map(([p]) => p.id) } });   // 有標的資料的保單，照比較表的順序
  }

  /** 停用（F113）：投資標的比較表（模擬資料）。ids：T01…；opts 同 build。 */
  function buildFunds(ids, opts = {}) {
    ids = pickIds(ids, opts.max || MAX);
    const byId = new Map(FUNDS.map((f) => [f.id, f]));
    const miss = ids.filter((id) => !byId.has(id));
    if (miss.length) throw err("not_found", "找不到投資標的 " + miss.join("、"));
    const fs = ids.map((id) => byId.get(id));
    const roundingMode = opts.roundingMode === "unified" ? "unified" : "company";
    const baseId = opts.base && ids.includes(opts.base) ? opts.base : null;
    return assemble("funds", fs.map((f) => ({ id: f.id, name: f.name, full_name: f.name, company: null, company_name: FUND_TYPES[f.type], type: f.type, is_self: false, cur_class: curClass(f.cur), src: null, as_of: FUND_AS_OF, is_mock: true })),
      FUND_GROUPS, (row, x) => row.cell(byId.get(x.id), { co: null, cc: curClass(byId.get(x.id).cur), roundingMode, base: fundSrc() }), baseId, opts, { today: FUND_AS_OF }, roundingMode);
  }

  /** 可以展開的列（逐年、情境）要列出哪些子列：每張商品有的年度／情境的聯集；情境由高到低，再依年度 */
  function subsOf(def, cells) {
    if (!def.yearly && !def.expand) return null;
    const m = new Map();
    for (const c of Object.values(cells)) for (const x of c.cells || []) if (!m.has(x.id)) m.set(x.id, { id: x.id, label: (x.scenario ? `${x.scenario} ` : "") + `第 ${x.year} 年`, scenario: x.scenario || null, year: x.year });
    const l = [...m.values()].sort((a, b) => parseFloat(b.scenario || 0) - parseFloat(a.scenario || 0) || a.year - b.year);
    return l.length ? l : null;
  }
  /** 展開後某一子列的格子：有逐年值用那一年的；這張沒印那個年度或情境 → 條款未載明；整格只有一句話（「無」「依繳費次數」）→ 每一列都寫那句話 */
  function subCell(cell, sub) {
    if (cell.missing || cell.na) return cell;
    if (!cell.cells) return Object.assign({}, cell, cell.sub_text ? { display: cell.sub_text } : {});
    return cell.cells.find((x) => x.id === sub.id) || missingCell(null, cell.source);
  }

  function assemble(kind, items, GROUPS, cellOf, baseId, opts, meta, roundingMode = "company") {
    const ids = items.map((x) => x.id), kinds = new Set(), scopes = new Map(), hidden = [], shown = new Set();
    const groups = GROUPS.map((g) => Object.assign({ id: g.id, label: g.label }, g.section ? { section: true } : {}, { rows: g.rows.map((def) => {
      const cells = {};
      for (const it of items) cells[it.id] = cellOf(def, it);
      const list = ids.map((id) => cells[id]), keys = list.map(sameKey);
      if (def.hideSame && !opts.keepSame && keys.every((k) => k != null) && new Set(keys).size === 1) { hidden.push({ key: def.key, label: def.label, display: list[0].display }); return null; }   // 每張都有值而且一樣：整列不出現
      if (def.hideNone && list.every((c) => c.na || (!c.missing && c.display === "無")) && list.some((c) => !c.na)) { hidden.push({ key: def.key, label: def.label, display: "無" }); return null; }   // 每張都「無」（F111 的檔數列）
      if (def.hideMissing && list.every((c) => c.na || c.missing)) return null;   // 每張都沒資料（F147 的免體檢上限、高保費折減：只有部分公司的文件寫）
      shown.add(def.key);
      for (const c of list) {
        if (c.na) continue;
        kinds.add(c.source.kind);
        for (const x of c.cells || [c]) {
          if (x.rule) {
            if (!scopes.has(x.rule.scopeZh)) {
              scopes.set(x.rule.scopeZh, {
                scope: x.rule.scopeZh,
                scopeEn: x.rule.scopeEn,
                text: x.rule.textZh,
                textEn: x.rule.textEn,
                metric: x.rule.metric,
                company: x.rule.isCompanyOverride ? x.rule.company : null,
                isCompanyOverride: !!x.rule.isCompanyOverride,
                sourceZh: x.rule.sourceZh,
                sourceEn: x.rule.sourceEn,
              });
            }
          } else if (x.rounding && x.rounding.scope && !scopes.has(x.rounding.scope)) {
            scopes.set(x.rounding.scope, { scope: x.rounding.scope, text: x.rounding.text || ruleText(x.rounding) });
          }
        }
      }
      return judge(Object.assign({ key: def.key, label: def.label, unit: def.unit || null, better: def.better || null, yearly: !!def.yearly, subs: subsOf(def, cells), cells }, def.layer ? { layer: def.layer } : {}, def.applies_to ? { applies_to: def.applies_to } : {}, def.info ? { info: def.info } : {}), ids, cells, baseId);   // info：列名旁圓框 i 的說明
    }).filter(Boolean) })).filter((g) => g.rows.length);
    const rule = opts.rule && typeof opts.rule === "object" ? opts.rule : null;
    const companyRules = kind === "insurance" && DR() ? DR().listCompanyProfiles(items.map((p) => p.company)) : [];
    return {
      kind, products: items, groups, base_id: baseId, years: YEARS,
      differing_fields: groups.flatMap((g) => g.rows.filter((r) => r.differs).map((r) => r.key)),
      similarity_rule: rule ? { id: rule.id, name: rule.name, text: rule.text || ruleDescribe(rule) } : null,
      rounding_mode: roundingMode,
      rounding_rules: [...scopes.values()],
      company_rules: companyRules,
      source_kinds: [...kinds].sort((a, b) => WEAK[a] - WEAK[b]).map((k) => ({ kind: k, label: KINDS[k] })),
      as_of: meta.snapshot_at || meta.today || null,
      formulas: kind === "insurance" ? Object.fromEntries(Object.entries(FORMULAS).filter(([k]) => shown.has(k))) : {},
      hidden_same: hidden,
    };
  }

  // ---------- 「相似」（F72）：使用者在工作台自己勾要相同的屬性；依職位的規則（F65）已停用 ----------
  // 條件值 true＝跟基準商品相同；字串／陣列＝指定值
  const DEFAULT_CRITERIA = { line: true, sub: true, cur: true };        // 沒有使用者條件時（第一次打開比較表、小助手加公司）用的同類
  const DEFAULT_FUND_CRITERIA = { asset: true, risk: true };
  const CRIT_LABEL = { line: "險種", sub: "險種細類", cur: "幣別", pay: "繳費方式", status: "銷售狀態", banks: "上架銀行", segment: "客群", company: "公司", onePerCompany: "每家公司一張", asset: "資產類別", risk: "風險等級", type: "類型" };
  const CUR_NAME = { TWD: "台幣", FX: "外幣" };
  function ruleDescribe(rule) {
    const c = rule.criteria || {};
    return Object.entries(c).filter(([, v]) => v != null && v !== false && !(Array.isArray(v) && !v.length)).map(([k, v]) => {
      if (k === "onePerCompany") return CRIT_LABEL[k];
      if (v === true) return `同${CRIT_LABEL[k]}`;
      const vs = [].concat(v).map((x) => (k === "line" ? LINES[x] || x : k === "cur" ? CUR_NAME[x] || x : k === "company" ? coName(x) : x));
      return `${CRIT_LABEL[k]}：${vs.join("、")}`;
    }).join("、");
  }
  const tokens = (s) => String(s || "").split(/[／、,，/]/).map((x) => x.trim()).filter((x) => x && x !== "—");
  const overlap = (a, b) => { const B = new Set(b); return a.some((x) => B.has(x)); };
  const payClass = (x) => (/躉繳/.test(x) ? "躉繳" : /彈性|不定期/.test(x) ? "彈性" : "分期");
  const payTokens = (p) => tokens(p.pay).map(payClass);
  function matches(p, base, c) {
    const one = (k, v, f) => (v === true ? (base ? f(base) : null) : v);
    for (const [k, v] of Object.entries(c)) {
      if (v == null || v === false || (Array.isArray(v) && !v.length) || k === "onePerCompany") continue;   // 空陣列＝不限（跟 ruleDescribe 一致）
      if (k === "line") { const want = one(k, v, (b) => b.line); if (want != null && ![].concat(want).includes(p.line)) return false; }
      else if (k === "cur") { const want = one(k, v, (b) => curClass(b.cur)); if (want != null && ![].concat(want).map(curClass).includes(curClass(p.cur))) return false; }
      // 基準商品這個欄位沒資料（「—」）時不比，不然一張都挑不到
      else if (k === "sub") { if (v === true) { const bt = base ? tokens(base.sub) : []; if (bt.length && !overlap(tokens(p.sub), bt)) return false; } else if (!overlap(tokens(p.sub), [].concat(v))) return false; }
      else if (k === "pay") { if (v === true) { const bt = base ? payTokens(base) : []; if (bt.length && !overlap(payTokens(p), bt)) return false; } else if (!overlap(payTokens(p), [].concat(v).map(payClass))) return false; }
      else if (k === "status") { const want = one(k, v, (b) => b.status); if (want != null && ![].concat(want).includes(p.status)) return false; }
      else if (k === "banks") { const want = v === true ? (base && base.banks && base.banks.length ? base.banks : null) : [].concat(v); if (want != null && !overlap(p.banks || [], want)) return false; }
      else if (k === "segment") { const bs = v === true ? (base ? tokens(base.segment) : []) : [].concat(v); if (bs.length && !overlap(tokens(p.segment), bs)) return false; }
      else if (k === "company") { if (![].concat(v).includes(p.co)) return false; }
    }
    return true;
  }
  const dist = (p, base) => {
    if (!base) return 0;
    const d = (a, b, span) => (a == null || b == null ? 0.5 : Math.min(1, Math.abs(a - b) / span));
    return d(p.premCharge, base.premCharge, 5) + d(p.surrMax, base.surrMax, 8) + d(p.declared, base.declared, 1) + (p.cur === base.cur ? 0 : 0.3);
  };

  /** 依條件找商品。products：REAL_DATA.products；opts：{ base 基準編號, rule { name, criteria } 物件（預設同險種、同細類、同幣別）, limit（含基準，預設 8，上限 MAX）, companies（只挑這些公司，基準以外）}。
   *  回傳 { rule:{id,name,text}, base_id, ids, total }：基準排第一（沒有基準時法巴排前面），每家公司最多 ⌈limit/3⌉ 張（每家一張的規則就一張）。 */
  function similar(products, opts = {}) {
    const rule = opts.rule || { criteria: DEFAULT_CRITERIA };
    if (!rule.criteria) throw err("bad_request", "rule 要有 criteria");
    const limit = Math.max(MIN, Math.min(opts.limit || 8, MAX));
    const base = opts.base ? (products || []).find((p) => p.id === opts.base) : null;
    if (opts.base && !base) throw err("not_found", "找不到商品 " + opts.base);
    const c = rule.criteria;
    let cand = (products || []).filter((p) => (!base || p.id !== base.id) && matches(p, base, c) && (!opts.companies || !opts.companies.length || opts.companies.includes(p.co)));
    const total = cand.length;
    cand = cand.map((p) => ({ p, d: dist(p, base) })).sort((a, b) => (isSelf(b.p) - isSelf(a.p)) * (base ? 0 : 1) || a.d - b.d || String(a.p.id).localeCompare(String(b.p.id)));
    const perCo = c.onePerCompany ? 1 : Math.ceil(limit / 3), count = {}, out = base ? [base.id] : [];
    if (base) count[base.co] = isSelf(base) && !c.onePerCompany ? perCo - 1 : 1;   // 基準是法巴時，法巴其他同類商品最多再放 1 張，其餘留給競品
    // 有指定公司時，先讓每家都至少有一張
    if (opts.companies && opts.companies.length) for (const co of opts.companies) { const x = cand.find((y) => y.p.co === co && !out.includes(y.p.id)); if (x && out.length < limit) { out.push(x.p.id); count[co] = (count[co] || 0) + 1; } }
    for (const { p } of cand) {
      if (out.length >= limit) break;
      if (out.includes(p.id) || (count[p.co] || 0) >= perCo) continue;
      out.push(p.id); count[p.co] = (count[p.co] || 0) + 1;
    }
    return { rule: { id: rule.id || "custom", name: rule.name || "同類商品", text: ruleDescribe(rule) }, base_id: base ? base.id : null, ids: out, total };
  }

  /** 找相似的投資標的。opts：{ base 基準編號（必填）, rule { criteria } 物件（預設同資產類別＋同風險等級）, limit（含基準，預設 8） }。回傳 { rule, base_id, ids, total }：基準排第一，其餘依風險等級、費用率、幣別接近的排前面。 */
  function similarFunds(opts = {}) {
    const rule = opts.rule || { criteria: DEFAULT_FUND_CRITERIA };
    if (!rule.criteria) throw err("bad_request", "rule 要有 criteria");
    const base = FUNDS.find((f) => f.id === opts.base);
    if (!base) throw err(opts.base ? "not_found" : "bad_request", opts.base ? "找不到投資標的 " + opts.base : "要給基準標的");
    const limit = Math.max(MIN, Math.min(opts.limit || 8, MAX)), c = rule.criteria;
    const cand = FUNDS.filter((f) => f.id !== base.id && Object.entries(c).every(([k, v]) => !v || (v === true ? f[k] === base[k] : [].concat(v).includes(f[k]))));
    const ids = [base.id].concat(cand.sort(byFundDist(base)).slice(0, limit - 1).map((f) => f.id));
    return { rule: { id: rule.id || "custom", name: rule.name || "同類標的", text: ruleDescribe(rule) }, base_id: base.id, ids, total: cand.length };
  }
  const byFundDist = (base) => { const d = (f) => Math.abs(f.risk - base.risk) + Math.abs(f.expense - base.expense) + (f.cur === base.cur ? 0 : 0.3) + (f.type === base.type ? 0 : 0.2); return (a, b) => d(a) - d(b) || a.id.localeCompare(b.id); };

  // ---------- 相似商品工作台（F72）：可以勾的屬性 ----------
  // text：基準的值（顯示用；null＝基準沒有這項資料，不能勾）；same(p, base)：有沒有相同。數字一樣不等於條款一樣，條款裡的其他性質交給 agent 讀條文。
  const yn = (v) => (v == null ? null : v ? "有" : "無");
  const val1 = (s) => { const x = tokens(s); return x.length ? x.join("、") : null; };
  const eqBy = (f) => ({ text: f, same: (p, b, d) => f(p, d) != null && f(p, d) === f(b, d) });
  const surY = (p, d) => { const f = d && d.fields && d.fields[p.id], s = surrenderSchedule(p, d && d.clauses && d.clauses[p.id], f && f.surrender_schedule); return !s || s.years == null ? null : s.years ? `${s.years} 年` : "不收"; };
  // 文件抓到的值（compare-fields.json）：跟比較表的格子同一份；沒有時 old(p) 用商品資料的舊欄位。f 回傳 null＝這張沒有可以比的值
  const byField = (key, f, old) => eqBy((p, d) => { const x = d && d.fields && d.fields[p.id] && d.fields[p.id][key]; return x ? f(x.display || "", x) : old ? old(p) : null; });
  const asIs = (s) => s || null;
  const has = (s) => (/^(無|未提供)$/.test(s) ? "無" : "有");
  const listBy = (key, f) => { const g = (p, d) => { const x = d && d.fields && d.fields[p.id] && d.fields[p.id][key]; return x ? [...new Set(f(x.display || "", p))] : []; }; return { text: (p, d) => g(p, d).join("、") || null, same: (p, b, d) => overlap(g(p, d), g(b, d)) }; };   // 一張有好幾種（繳費年期、保本年）：有一種一樣就算
  const minTier = (s) => {   // 最低保費分級：金額相近的才比得到；每月、每年的照原文
    const m = s.match(/^(?:目標 |定期 |第一期 |躉繳 |年繳保費 )?(NT\$|USD )([\d,.]+)(萬?)(?: 等值)?$/); if (!m) return s || null;
    const n = Number(m[2].replace(/,/g, "")) * (m[3] ? 1e4 : 1);
    return m[1] === "NT$" ? (n <= 1e5 ? "NT$10萬以內" : n <= 3e5 ? "NT$10萬–30萬" : "超過 NT$30萬") : n <= 5000 ? "USD 5,000 以內" : n <= 1e4 ? "USD 5,000–1萬" : "超過 USD 1萬";
  };
  const surY1 = (p, d) => { const f = d && d.fields && d.fields[p.id], s = surrenderSchedule(p, d && d.clauses && d.clauses[p.id], f && f.surrender_schedule), v = s && s.rates ? s.rates[0] : null; return v == null ? null : v === 0 ? "不收" : v <= 5 ? "5% 以內" : v <= 8 ? "5%–8%" : "超過 8%"; };
  const G = (group, list) => list.map((a) => Object.assign({ group }, a));
  const A = (key, label, o) => Object.assign({ key, label }, o);
  // 分組照比較表的順序；標籤用比較表同一列的名稱；值跟格子同一份資料，寫成可以比的分級（例如「收 4 年」「最高 50%」）
  const ATTRS = [].concat(
    G("基本", [
      A("line", "險種", { text: (p) => LINES[p.line] || null, same: (p, b) => p.line === b.line }),
      A("sub", "險種細類", { text: (p) => val1(p.sub), same: (p, b) => overlap(tokens(p.sub), tokens(b.sub)) }),
      A("cur", "幣別", { text: (p) => CUR_NAME[curClass(p.cur)], same: (p, b) => curClass(p.cur) === curClass(b.cur) }),
      A("pay", "繳費方式", { text: (p) => [...new Set(payTokens(p))].join("、") || null, same: (p, b) => overlap(payTokens(p), payTokens(b)) }),
      A("pay_term", "繳費年期", listBy("pay_term", (s, p) => (p.line === "inv" ? [] : s.split("／")).filter((x) => /^(躉繳|\d+ 年)$/.test(x)))),
      A("min_amount", "最低保費", byField("min_amount", minTier)),
      A("issue_age", "最高投保年齡", byField("issue_age", (s, x) => (x.value == null ? null : `${x.value} 歲`))),
      A("coverage_end", "保險期間", byField("coverage_end", (s) => (/^至 \d+ 歲$/.test(s) ? s : null))),
      A("banks", "上架銀行", { text: (p) => (p.banks && p.banks.length ? p.banks.join("、") : null), same: (p, b) => overlap(p.banks || [], b.banks || []) }),
    ]),
    G("費用", [
      A("front", "前收費用", byField("front_fee", (s) => (s === "無" ? "免收" : "有收"), (p) => (p.premCharge == null ? null : p.premCharge > 0 ? "有收" : "免收"))),
      A("account_fee", "帳戶管理費", byField("account_fee", (s, x) => { if (!x.rates) return null; const n = x.rates.filter((v) => v > 0).length; return !n ? "不收" : n === x.rates.length ? "每年收" : `收 ${n} 年`; })),
      A("maint_fee", "保單維護費", byField("maint_fee", (s) => (s === "無" ? "不收" : /免收/.test(s) && !/第 1 年免收/.test(s) ? "符合條件免收" : "有收"))),
      A("switch_fee", "免費轉換次數", byField("switch_fee", (s) => { const m = s.match(/每年 (\d+) 次免費/); return m ? `每年 ${m[1]} 次` : s === "無" ? "不收費" : "無"; })),
    ]),
    G("解約與提領", [
      A("surrender", "解約費用年限", eqBy(surY)),
      A("surrender_y1", "第 1 年解約費率", eqBy(surY1)),
      A("withdrawal", "部分提領費用", byField("withdrawal", (s) => (/^同解約費率/.test(s) ? "同解約費率" : (s.match(/^每年 \d+ 次免費/) || [s])[0] || null))),
      A("topup", "追加保費", byField("topup", (s) => (s === "不可" ? "不可" : "可"))),
      A("loan_ratio", "保單借款成數", byField("loan_ratio", (s) => { const n = (s.match(/[\d.]+(?=%)/g) || []).map(Number); return n.length ? `最高 ${Math.max(...n)}%` : null; })),
      A("surrender_value", "解約金", byField("surrender_value", asIs)),
    ]),
    G("保障與給付", [
      A("death", "身故給付型態", eqBy((p) => (blank(p.deathType) ? null : String(p.deathType)))),
      A("min_guar", "最低身故保證", byField("min_guarantee", has, (p) => (blank(p.minGuar) ? null : String(p.minGuar)))),
      A("bonus", "加值給付", byField("bonus", has, (p) => yn(p.feat && p.feat.bonus))),
      A("dist", "提解／撥回", byField("payout", () => "有", (p) => yn(p.feat && p.feat.dist))),
      A("extra_benefits", "附加給付", listBy("extra_benefits", (s) => (s === "未提供" ? ["無"] : s.split("・")))),
      A("survival_benefit", "生存金", byField("survival_benefit", has)),
      A("sa_pattern", "保額型態", byField("sa_pattern", (s) => s.replace(/ [A-Z／]+$/, "") || null)),
      A("coverage", "給付項目", byField("coverage", asIs)),
      A("discount", "高保額折扣", byField("discount", has)),
    ]),
    G("利率與紅利", [
      A("predetermined_rate", "預定利率", listBy("predetermined_rate", (s) => s.match(/[\d.]+%/g) || [])),
      A("declared", "宣告利率", eqBy((p, d) => { const x = d && d.fields && d.fields[p.id] && d.fields[p.id].declared_rate, v = p.declared == null && p.line !== "inv" && x ? x.value : p.declared; return v == null ? null : `${v}%`; })),
      A("payback_year", "保本年", listBy("payback_year", (s) => s.match(/第 [\d–]+ 年內|第 \d+–\d+ 年|第 \d+ 年仍未回本|\d+ 年內未回本/g) || [])),
      A("dividend_option", "增值回饋分享金給付方式", byField("dividend_option", asIs)),
      A("par_style", "紅利型態", byField("par_style", asIs)),
      A("par_dividend_option", "紅利給付方式", byField("par_dividend_option", asIs)),
      A("par_bonus_start", "紅利開始年度", byField("par_bonus_start", asIs)),
      A("par_distribution_ratio", "分配比例", byField("par_distribution_ratio", asIs)),
    ]),
    G("年金化", [
      A("annuity_min_accum", "最短累積期", byField("annuity_min_accum", asIs)),
      A("annuity_age", "最晚年金化年齡", byField("annuity_age", (s, x) => (x.value == null ? null : `${x.value} 歲`))),
      A("annuity_guarantee", "最短保證期間", byField("annuity_guarantee", (s) => { const m = s.match(/^\d+/); return m ? `${m[0]} 年` : null; })),
      A("annuity_adjust", "年金金額調整", byField("annuity_adjust", asIs)),
      A("annuity_remainder", "未支領年金餘額", byField("annuity_remainder", asIs)),
      A("annuity_max_age", "最高給付年齡", byField("annuity_max_age", asIs)),
    ]),
  );
  const FUND_ATTRS = [
    Object.assign({ key: "type", label: "類型" }, eqBy((f) => FUND_TYPES[f.type])),
    Object.assign({ key: "asset", label: "資產類別" }, eqBy((f) => f.asset)),
    Object.assign({ key: "risk", label: "風險等級" }, eqBy((f) => "RR" + f.risk)),
    Object.assign({ key: "region", label: "投資區域" }, eqBy((f) => f.region)),
    Object.assign({ key: "cur", label: "計價幣別" }, eqBy((f) => f.cur)),
    Object.assign({ key: "stop", label: "停利機制" }, eqBy((f) => yn(f.stop != null))),
    Object.assign({ key: "rebate", label: "退佣" }, eqBy((f) => yn(f.rebate > 0))),
  ];
  const poolOf = (products, kind) => (kind === "funds" ? FUNDS : products || []);
  const attrsOf = (kind) => (kind === "funds" ? FUND_ATTRS : ATTRS);
  function baseOf(products, kind, id) {
    const b = poolOf(products, kind).find((x) => x.id === id);
    if (!b) throw err("not_found", (kind === "funds" ? "找不到投資標的 " : "找不到商品 ") + id);
    return b;
  }
  /** 工作台的勾選項目：[{ key, label, group 分組（投資標的沒有）, value 基準的值, available }]；available false＝基準沒有這項資料，畫面不列。opts：{ kind, base, docs } */
  function attrList(products, { kind = "insurance", base, docs } = {}) {
    const b = baseOf(products, kind, base);
    return attrsOf(kind).map((a) => { const v = a.text(b, docs); return { key: a.key, label: a.label, group: a.group || null, value: v, available: v != null }; });
  }
  /** 勾選的屬性都跟基準相同的全部商品（不限張數；接近的排前面）。opts：{ kind, base, same:[屬性 key], docs }；same 空的＝不限。
   *  回傳 { base_id, ids（不含基準）, picked（建議先選的，最多 7 張、每家最多 3 張）, total, text }。 */
  function sameAs(products, { kind = "insurance", base, same = [], docs } = {}) {
    const b = baseOf(products, kind, base), defs = attrsOf(kind), use = [];
    for (const k of new Set(same)) {
      const a = defs.find((x) => x.key === k);
      if (!a) throw err("bad_request", "沒有這個屬性：" + k);
      if (a.text(b, docs) == null) throw err("bad_request", `基準商品沒有「${a.label}」的資料`);
      use.push(a);
    }
    const hit = poolOf(products, kind).filter((p) => p.id !== b.id && use.every((a) => a.same(p, b, docs)));
    if (kind === "funds") hit.sort(byFundDist(b));
    else { const d = new Map(hit.map((p) => [p.id, dist(p, b) + (p.line === b.line ? 0 : 5)])); hit.sort((x, y) => d.get(x.id) - d.get(y.id) || String(x.id).localeCompare(String(y.id))); }
    const count = {}, picked = [];
    for (const p of hit) { if (picked.length >= 7) break; const co = p.co || p.id; if ((count[co] || 0) >= 3) continue; count[co] = (count[co] || 0) + 1; picked.push(p.id); }
    return { base_id: b.id, ids: hit.map((p) => p.id), picked, total: hit.length, text: use.map((a) => `同${a.label}`).join("、") };
  }

  // ---------- 工作台的 agent 讀條款得到的欄位（F72）：放在比較表第一組（使用者就是為了比這個） ----------
  // 內容由 agent 寫、程式查證過（api/_agent/similar.js：引用的原文一定在條款裡、內容的數字一定在引用的原文裡），不標 ▲▼。
  const EXTRA_TEXT = { none: "未比對", absent: MISSING_TEXT, see: SEE_TEXT, unverified: "未能查證", no_clause: "尚未收錄條款原文" };
  /** extra：{ rows:[{ label, cells:{ 編號: { status:"ok"|"absent"|"see"|"unverified"|"no_clause", value, quote, page } } }] }；table 不改，回傳新的。 */
  function withExtra(table, extra) {
    const rows = ((extra && extra.rows) || []).filter((r) => r && r.label && r.cells);
    if (!rows.length) return table;
    const src = (p, c) => Object.assign({ kind: "ai", kind_label: KINDS.ai, label: "AI 讀條款整理", url: p.docs && p.docs.clause ? pageUrl(p.docs.clause, c && c.page) : null, page: (c && c.page) || null, as_of: p.as_of },
      c && c.quote ? { doc: "clause", excerpt: c.quote } : {});
    const group = { id: "ai", label: "AI 讀條款", rows: rows.map((r, i) => {
      const cells = {};
      for (const p of table.products) {
        const c = r.cells[p.id], ok = c && c.status === "ok" && c.value;
        cells[p.id] = { value: ok ? String(c.value) : null, display: ok ? String(c.value) : EXTRA_TEXT[c ? c.status : "none"] || EXTRA_TEXT.unverified, unit: null, rounding: null, source: src(p, c), missing: !ok };
      }
      const known = table.products.map((p) => cells[p.id]), differs = new Set(known.map((c) => (c.missing ? "" : c.value))).size > 1;
      return { key: "ai_" + i, label: String(r.label), unit: null, better: null, yearly: false, cells, differs, best: [], worst: [], vs_base: {} };
    }) };
    return Object.assign({}, table, { groups: [group].concat(table.groups), differing_fields: group.rows.filter((r) => r.differs).map((r) => r.key).concat(table.differing_fields),
      source_kinds: table.source_kinds.concat([{ kind: "ai", label: KINDS.ai }]) });
  }

  // ---------- 匯出（F64、F91）：給人看的 Excel ----------
  // 每張工作表：{ name, rows 內容（格子是值，或 { v 值, fmt 數字格式, link 網址, muted 灰字 }）, kinds 每一列的樣式
  // （title 標題｜meta 標題下一行｜head 表頭｜band 分組橫幅｜空的是內容）, cols 欄寬, merges 合併格 [列, 欄, 列, 欄], freeze 凍結 [列, 欄], self 法巴商品的欄 }；列、欄從 0 開始。
  /** 數字格照畫面的寫法做成「原始數值＋Excel 數字格式」：3500＋「USD 3,500」→ 3500、"USD "#,##0；百分比用 Excel 的百分比（97.14＋「97.1%」→ 0.9714、0.0%）。
   *  對不起來的（「2 年 51%」）回傳 null，改寫顯示文字 */
  function excelNum(value, display) {
    if (typeof value !== "number" || !isFinite(value)) return null;
    const m = String(display).match(/^(\D*?)([−-]?)(\d[\d,]*)(?:\.(\d+))?(萬|億)?(\D*)$/); if (!m) return null;
    const unit = m[5] === "萬" ? 1e4 : m[5] === "億" ? 1e8 : 1, shown = +(m[3].replace(/,/g, "") + (m[4] ? "." + m[4] : "")) * unit, d = unit > 1 ? 0 : (m[4] || "").length;
    if (Math.abs(Math.abs(value) - shown) > 0.5 * Math.pow(10, -d) + 1e-9 || (value < 0) !== !!m[2] || (unit > 1 && value % 1)) return null;
    const q = (s) => (s ? `"${s.replace(/"/g, "")}"` : "");
    const pct = m[6][0] === "%", fmt = q(m[1]) + (unit > 1 || m[3].includes(",") ? "#,##0" : "0") + (d ? "." + "0".repeat(d) : "") + (pct ? "%" + q(m[6].slice(1)) : q(m[6]));
    return { v: pct ? +(value / 100).toPrecision(15) : value, fmt };
  }
  /** 比較表的一格。文字欄位只有「金額」「百分比」寫成數字，「每次 ≥ USD 700」「15–72 歲」照寫 */
  function exportCell(c, V) {
    if (c.missing || c.na) return { v: V(c.display), muted: true };
    const num = !c.text || /^(?:NT\$|[A-Z]{3} )[\d,.]+萬?$|^[\d.]+%$/.test(c.display) ? excelNum(c.value, c.display) : null;
    return num || V(c.display);
  }
  /** 只留使用者勾的欄位（F92）：列、來源類別、取位規則、公式都只剩這幾列用到的。keys 是列的 key */
  function pickRows(table, keys) {
    const on = new Set(keys), groups = table.groups.map((g) => Object.assign({}, g, { rows: g.rows.filter((r) => on.has(r.key)) })).filter((g) => g.rows.length);
    const cells = groups.flatMap((g) => g.rows).flatMap((r) => table.products.map((p) => r.cells[p.id])).filter((c) => !c.na), kinds = new Set(cells.map((c) => c.source.kind));
    const scopes = new Set(cells.flatMap((c) => c.cells || [c]).map((x) => (x.rule ? x.rule.scopeZh : x.rounding && x.rounding.scope)));
    return Object.assign({}, table, { groups, differing_fields: table.differing_fields.filter((k) => on.has(k)), source_kinds: table.source_kinds.filter((k) => kinds.has(k.kind)),
      rounding_rules: table.rounding_rules.filter((r) => scopes.has(r.scope)), formulas: Object.fromEntries(Object.entries(table.formulas || {}).filter(([k]) => on.has(k))) });
  }
  /** 回傳 R.exportXLSX 用的 sheets：比較表、逐年費率、說明書範例（後兩張有資料才有）、資料來源、說明、每格出處。
   *  opts：{ title, exported_at, only 只匯出這些列的 key（F92；不給就是全部）, site 網站網址, t 介面文字翻譯, tv 格子文字翻譯 } */
  function exportSheets(table, opts = {}) {
    if (opts.only) table = pickRows(table, opts.only);
    const ps = table.products, L = opts.t || ((s, v) => (v ? s.replace(/\{(\w+)\}/g, (_, k) => v[k]) : s)), V = opts.tv || ((s) => s), n = ps.length;
    const rows = table.groups.flatMap((g) => g.rows), title = opts.title || L(table.kind === "funds" ? "投資標的比較" : "保險商品比較"), none = { v: "—", muted: true };
    const abs = (u) => (u && opts.site && !/^https?:/.test(u) ? opts.site + u : u || null);   // 觀測站條款 PDF 放在網站裡（F77），匯出檔要寫完整網址
    const self = ps.flatMap((p, i) => (p.is_self ? [i + 1] : [])), pname = (p) => V(p.name) + (p.is_draft ? L("（草案）") : ""), fullName = (p) => [p.company_name && V(p.company_name), pname(p)].filter(Boolean).join("｜");
    // 草案欄（F127）：整欄淺黃、改過的格子深黃，跟畫面一樣
    const DRAFT_FILL = { changed: "FDEFB2", blank: "FDEFB2" }, paint = (x, c, p) => (!p || !p.is_draft ? x : Object.assign(x && typeof x === "object" ? Object.assign({}, x) : { v: x }, { fill: DRAFT_FILL[c.draft] || "FFFBEA" }));
    const sheet = (name, cols, heading) => {
      const s = { name: L(name), rows: [], kinds: [], cols, merges: [] };
      s.add = (row, kind) => { s.rows.push(row.concat(Array(Math.max(0, cols.length - row.length)).fill(""))); s.kinds.push(kind || ""); return s.rows.length - 1; };
      s.wide = (text, kind) => { const r = s.add([text], kind); if (cols.length > 1) s.merges.push([r, 0, r, cols.length - 1]); return r; };
      s.wide(heading, "title"); return s;
    };
    const asOf = String(table.as_of || "").slice(0, 10), out = [], meta = [`${L("資料日期")}：${asOf}`, table.similarity_rule && `${L("相似條件")}：${V(table.similarity_rule.text)}`].filter(Boolean).join("　");
    // 商品在欄的表（比較表、每格出處）：公司與商品名稱各一列，分組是橫幅
    const grid = (name, heading, cell) => {
      const s = sheet(name, [26].concat(ps.map(() => (n <= 3 ? 36 : n <= 5 ? 30 : 24))), heading); s.wide(meta, "meta");
      const h = s.add([L("項目"), ...ps.map((p) => V(p.company_name || ""))], "head"); s.add(["", ...ps.map(pname)], "head"); s.merges.push([h, 0, h + 1, 0]);
      for (const g of table.groups) { s.wide(L(g.label), "band"); for (const r of g.rows) s.add([L(r.label), ...ps.map((p) => cell(r.cells[p.id], r, p))]); }
      return Object.assign(s, { freeze: [h + 2, 1], self });
    };
    out.push(grid("比較表", title, (c, r, p) => paint(r.key === "currency" && !c.missing && !c.na && !p.is_draft ? V(c.value) : exportCell(c, V), c, p)));   // 幣別寫全部，不寫「USD 等 4 種」

    // 逐年費率：商品在列、年度在欄；分型的（A 型、B 型）一型一列
    const yearly = rows.filter((r) => (r.subs || []).some((s) => !s.scenario));
    if (yearly.length) {
      const years = Math.max(...yearly.map((r) => r.subs.length)), s = sheet("逐年費率", [48].concat(Array(years).fill(11)), L("逐年費率"));
      for (const r of yearly) {
        s.wide(L(r.label), "band"); s.add([L("商品"), ...r.subs.map((x) => L("第 {n} 年", { n: x.year }))], "head");
        for (const p of ps) {
          const xs = r.subs.map((sub) => subCell(r.cells[p.id], sub)), parts = xs.map((x) => String(x.display).split("／").map((y) => y.match(/^(.+) ([\d.]+)%$/)));
          const plans = parts[0].every(Boolean) && parts.every((a) => a.length === parts[0].length && a.every((m, i) => m && m[1] === parts[0][i][1])) ? parts[0].map((m) => m[1]) : null;
          if (plans) plans.forEach((pl, i) => s.add([`${fullName(p)}（${V(pl)}）`, ...parts.map((a) => excelNum(+a[i][2], a[i][2] + "%"))]));
          else if (xs.every((x) => x.display === xs[0].display) && !excelNum(xs[0].value, xs[0].display)) { const k = s.add([fullName(p), exportCell(xs[0], V)]); s.merges.push([k, 1, k, years]); }   // 每年都一樣的文字（條款未載明、依繳費次數）只寫一次
          else s.add([fullName(p), ...xs.map((x) => exportCell(x, V))]);
        }
      }
      out.push(s);
    }

    // 說明書範例：一個報酬情境一段，商品在列；各家範例的年齡、保費不同，條件寫在商品旁邊
    for (const r of rows.filter((x) => (x.subs || []).some((s) => s.scenario))) {
      const scen = [...new Set(r.subs.map((x) => x.scenario))], years = [...new Set(r.subs.map((x) => x.year))].sort((a, b) => a - b), k = years.length, has = (p) => (r.cells[p.id].cells || []).length;
      const s = sheet("說明書範例", [48, 30].concat(Array(k * 3).fill(12)), L("商品說明書範例")), money = (x) => (x == null ? none : { v: x, fmt: "#,##0" });
      for (const sc of scen) {
        const in_ = ps.filter((p) => (r.cells[p.id].cells || []).some((x) => x.scenario === sc)); if (!in_.length) continue;
        s.wide(L("假設年報酬率 {r}", { r: sc }), "band");
        const h = s.add([L("商品"), L("範例條件"), ...["累計已繳保費", "帳戶價值", "解約金"].flatMap((x) => [L(x), ...Array(k - 1).fill("")])], "head");
        s.add(["", "", ...[0, 1, 2].flatMap(() => years.map((y) => L("第 {n} 年", { n: y })))], "head");
        s.merges.push([h, 0, h + 1, 0], [h, 1, h + 1, 1]); if (k > 1) for (let i = 0; i < 3; i++) s.merges.push([h, 2 + i * k, h, 1 + (i + 1) * k]);
        for (const p of in_) {
          const c = r.cells[p.id], at = (y) => c.cells.find((x) => x.scenario === sc && x.year === y) || {};
          s.add([fullName(p), V(((c.detail || []).find((d) => d[0] === "範例條件") || [])[1] || ""), ...["paid", "av", "cv"].flatMap((f) => years.map((y) => money(at(y)[f])))]);
        }
      }
      const rest = ps.filter((p) => !has(p));
      if (rest.length && rest.length < n) { s.wide(L("說明書沒有範例"), "band"); for (const p of rest) s.add([fullName(p), exportCell(r.cells[p.id], V)]); }
      if (rest.length < n) out.push(s);
    }

    // 資料來源：一份文件一列，同一張商品的名稱合併
    const src = sheet("資料來源", [48, 34, 28, 14, 28, 14], L("資料來源")), fileCell = (u) => (u ? { v: L("開啟"), link: abs(u) } : none);
    const sh = src.add([L("商品"), L("文件"), L("文號"), L("資料日期"), L("頁碼"), L("連結")], "head"); src.freeze = [sh + 1, 1];
    const files = sourceDocs(table);
    for (const p of ps) {
      const ds = files.filter((d) => d.product === p.id); let first = null;
      for (const d of ds) { const k = src.add([first == null ? fullName(p) : "", L(d.name) + (d.parts.length ? `（${d.parts.map((x) => L(x)).join("、")}）` : ""), d.filing || none, d.date || none, d.pages.length ? d.pages.join("、") : none, fileCell(d.url)]); if (first == null) first = k; }
      if (ds.length > 1) src.merges.push([first, 0, first + ds.length - 1, 0]);
    }
    out.push(src);

    const SHORT = { clause: "條款", prospectus: "說明書", cost: "成本分析", registry: "觀測站" };
    const origin = grid("每格出處", L("每格出處"), (c) => {
      const x = c.source; if (c.na || c.missing || !x) return none;
      const where = L(x.kind === "ai" ? "條款" : x.kind === "mock" || x.kind === "assumption" ? x.kind_label : SHORT[x.doc] || x.label) + (x.page ? ` p.${x.page}` : ""), v = x.kind === "ai" && x.excerpt ? `${where}「${x.excerpt}」` : where;
      return x.url ? { v, link: abs(x.url) } : v;
    });

    const note = sheet("說明", [30, 100], L("說明")), kinds = table.source_kinds.map((k) => k.kind), put = (band, list) => { const xs = list.filter(Boolean); if (xs.length) { note.wide(L(band), "band"); xs.forEach(([a, b]) => note.add([a, b])); } };
    put("這份表", [[L("資料日期"), asOf], opts.exported_at && [L("匯出時間"), opts.exported_at], [L("相似條件"), table.similarity_rule ? V(table.similarity_rule.text) : L("手動選擇")],
      (kinds.includes("mock") || kinds.includes("assumption")) && [L("模擬與假設"), L("「每格出處」寫「模擬」「假設」的數字不是真實資料，不能引用")],
      kinds.includes("ai") && [L("AI 讀條款"), L("由 AI 讀條款後整理，引用的原文在「每格出處」，已由程式查證在條款裡")]]);
    if (table.kind === "insurance") put("用語", [[L(MISSING_TEXT), L("條款、商品說明書與官網公告都沒有印出這個值，或兩份文件寫的不一樣；沒有推估")], [L(NA_TEXT), L("這種商品沒有這個項目")], [L("無"), L("文件寫明不收或不提供")],
      [L("未提供"), L("查過完整的文件，沒有這一項給付或選擇權（投資型查條款與商品說明書，其他險種查條款）")]]);
    put("計算方式", [rows.some((r) => r.label === RATIO10) && [L(RATIO10), L("（解約金＋已領生存金與可能紅利）÷ 應繳保費，兩邊都加計 1.75% 利息，35 歲男性（表上沒有時用最接近的年齡，格子有註明）；各公司依法揭露的「保險商品成本分析」，可能紅利不是保證。保本年由同一張表換算")],
      ...Object.entries(table.formulas || {}).map(([k, v]) => [L(FORMULA_LABEL[k] || k), L(v)])]);
    put("每張商品都一樣的項目", (table.hidden_same || []).map((r) => [L(r.label), V(r.display)]));
    const en = opts.lang === "en";
    put("小數位數", [[L("數字"), L("格子裡是原始數值，依下面的規則顯示；點格子可以看到完整的數字")], [L("取位模式"), L(table.rounding_mode === "unified" ? "統一比較基準（台灣業內標準）" : "依各公司標示規則（預設）")],
      ...table.rounding_rules.map((r) => [(en && r.scopeEn) || L(r.scope), (en && r.textEn) || L(r.text)]),
      ...(table.company_rules || []).map((c) => (en ? [c.nameEn || c.nameZh, c.summaryEn || c.summaryZh] : [L("{c}的慣例", { c: c.nameZh }), c.summaryZh]))]);
    out.push(note, origin);   // 每格出處放最後：macOS 預覽會把前一張工作表的連結帶到下一張，放在「說明」前面會把說明畫成連結
    return out.map(({ add, wide, ...s }) => s);
  }

  // ---------- 精算用匯出（F149–F151，R29；F170 改版）：一格一個數字、比率用小數、查不到的留空白；跟 exportSheets 用同一份 table ----------
  // 表頭：[英文代碼, 中文表頭, 說明, 單位]。順序就是長表與 CSV 的欄位順序；Excel 表頭用中文，CSV 表頭用英文代碼大寫（F170）
  const ACT_COLS = [
    ["product_id", "商品代碼", "網站內部編號", ""], ["company", "公司", "", ""], ["product_name", "商品名稱", "不含公司名稱；規格定位的草案加「（草案）」", ""],
    ["line", "險種", "險種細類", ""], ["currency", "幣別", "多幣別寫全部，用「、」分隔", ""],
    ["item_key", "項目代碼", "比較表的欄位代碼；說明書範例拆成 example_paid、example_av、example_cv", ""], ["item", "項目", "比較表的欄位名稱", ""],
    ["policy_year", "保單年度", "逐年的項目才有", "年"], ["pay_count", "繳費次數", "依繳費次數收費的項目才有（保單年度空白）", "次"],
    ["age", "年齡", "保險成本、身故保證費用才有；年齡區間寫下限，完整區間放「方案」", "歲"], ["sex", "性別", "男／女", ""],
    ["plan", "方案", "分型（A 型、B 型）、繳費年期、帳戶（美元貨幣帳戶）、明細名稱", ""],
    ["scenario", "情境", "說明書範例的假設年報酬率，照文件寫", ""],
    ["value", "數值", "純數字；比率以小數表示（7.5% → 0.075）、金額是原幣；文件印的是區間或文字時空白", "見「單位」"],
    ["value_min", "數值下限", "文件印的是區間時才有", "見「單位」"], ["value_max", "數值上限", "文件印的是區間時才有", "見「單位」"],
    ["unit", "單位", "比率／金額／年／歲／次／每月每萬元淨危險保額", ""],
    ["value_currency", "數值幣別", "金額的幣別（ISO 代碼，NT$ 寫 TWD）；文件沒寫幣別的空白", ""],
    ["charge_base", "計費基礎", "文件寫的計算基礎（目標保費、超額保費、淨危險保額、前 12 個月平均帳戶價值）；文件沒寫的空白", ""],
    ["frequency", "收取頻率", "每月／每年／每次／一次；文件沒寫的空白", ""],
    ["status", "狀態", "數值／文字／條款未載明", ""],
    ["raw_text", "原文", "比較表格子的文字（數值列也保留，方便對照）；拆出來的列是拆出來的那一段", ""], ["example_condition", "範例條件", "說明書範例的投保條件原文", ""],
    ["source_doc", "出處文件", "保單條款／商品說明書／保險商品成本分析／觀測站／官網", ""], ["page", "頁碼", "", ""], ["filing_no", "文號", "", ""],
    ["as_of", "資料日期", "", ""], ["method", "取得方式", "文件擷取／文件擷取（由原文拆出）／AI 讀條款／官網／模擬／假設", ""], ["url", "連結", "", ""],
  ];
  const ACT_SRC = { clause: "保單條款", prospectus: "商品說明書", cost: "保險商品成本分析", registry: "觀測站" };
  const ACT_AV = [["example_paid", "paid", "說明書範例：累計已繳保費"], ["example_av", "av", "說明書範例：帳戶價值"], ["example_cv", "cv", "說明書範例：解約金"]];
  // 觀測站解約金例表（F154）：data/insinfo-cv.json（scripts/export_cv_table.py）。勾了這幾列（或沒有勾選）才出；繳費年期、保險期間、期滿方式、含不含生存金放「方案」，保額放「範例條件」
  const CV_KEYS = ["cv_ratio", "par_surrender_ratio", "surrender_value"], ACT_CV = [["cv_table_reserve", 2, "觀測站解約金例表：保單價值準備金"], ["cv_table_surrender", 3, "觀測站解約金例表：解約金"]];
  // F170：身分資料放「商品清單」，長表不出；文件寫明不收的費用寫 0；取得方式；從原文拆出來的子項目
  const ACT_INFO = ["company", "code", "product_type", "currency", "launch", "tii_status", "tii_filing", "banks"];
  const ACT_ZERO = { front_fee: "比率", account_fee: "比率", maint_fee: "金額", withdrawal: "比率", discount: "比率", surrender_schedule: "比率" };
  const ACT_METHOD = { clause: "文件擷取", ai: "AI 讀條款", mock: "模擬", assumption: "假設", gov: "政府公開資料", assoc: "公會公開資料" };
  const ACT_SUB = { maint_fee_waive: "保單維護費：免收門檻", maint_fee_years: "保單維護費：收取年數", switch_free: "轉換：每年免費次數", withdrawal_free: "部分提領：每年免費次數",
    withdrawal_fee: "部分提領：超過免費次數每次費用", withdrawal_min: "部分提領：每次最低金額" };
  const ACT_TERM = { predetermined_rate: null, loss_y1: 1, cv_ratio: 10, par_surrender_ratio: 10, payback_year: null, par_scenario_rates: null, loan_ratio: null };   // 依繳費年期（或方案）列的項目 → 拆出來的列的保單年度
  /** 文件印的一個數字（「7.5%」「USD 3,500」「NT$5萬」「6 年」）→ { v, unit }；不是單一數字回 null。比率換成小數 */
  function actNum(text) {
    const m = String(text == null ? "" : text).trim().match(/^(NT\$|[A-Z]{3} )?([−-]?)(\d[\d,]*(?:\.\d+)?)(萬|億)?\s*(%| 年| 歲| 元| 次| 倍)?$/); if (!m) return null;
    const n = +m[3].replace(/,/g, "") * (m[4] === "萬" ? 1e4 : m[4] === "億" ? 1e8 : 1) * (m[2] ? -1 : 1), u = (m[5] || "").trim();
    if (!isFinite(n)) return null;
    return u === "%" ? { v: +(n / 100).toPrecision(12), unit: "比率" } : m[1] || u === "元" ? { v: n, unit: "金額" } : { v: n, unit: u || "" };
  }
  /** 區間（「0–2.5%」「17.5–44.5%」「15–72 歲」）→ { min, max, unit }：把文件印的字拆開，不推估 */
  function actRange(text) {
    const m = String(text == null ? "" : text).trim().match(/^(NT\$|[A-Z]{3} )?(\d[\d,]*(?:\.\d+)?)(萬)?\s*[–~～至-]\s*(?:NT\$|[A-Z]{3} )?(\d[\d,]*(?:\.\d+)?)(萬)?\s*(%| 年| 歲| 元)?$/); if (!m) return null;
    const a = actNum((m[1] || "") + m[2] + (m[3] || "") + (m[6] || "")), b = actNum((m[1] || "") + m[4] + (m[5] || "") + (m[6] || ""));
    return a && b ? { min: a.v, max: b.v, unit: a.unit } : null;
  }
  const curCode = (s) => { const x = String(s || "").trim(); return x === "NT$" ? "TWD" : /^[A-Z]{3}$/.test(x) ? x : null; };
  /** 文字裡第一個金額的幣別（「每次 ≥ USD 700」→ USD、「NT$10萬」→ TWD）；沒寫幣別回 null */
  const curIn = (text) => { const m = String(text == null ? "" : text).match(/(NT\$|[A-Z]{3}) ?(?=\d)/); return m ? curCode(m[1]) : null; };
  const CUR_ZH = { 新台幣: "TWD", 新臺幣: "TWD", 臺幣: "TWD", 台幣: "TWD", 美元: "USD", 澳幣: "AUD", 人民幣: "CNY", 日圓: "JPY", 歐元: "EUR" };
  const dec = (n) => +(n / 100).toPrecision(12);
  // 數字前面的字（F170）：「每次 ≥ USD 700」「定期 USD 3,500」「目標每年 NT$2.4萬」「至 110 歲」→ 收取頻率或方案
  const ACT_PRE = [[/^目標每年\s*/, { plan: "目標保費", frequency: "每年" }], [/^目標\s*/, { plan: "目標保費" }], [/^年繳保費\s*/, { frequency: "每年" }], [/^(每月|每年|每次)\s*/, (m) => ({ frequency: m[1] })],
    [/^(定期|第一期|躉繳|月繳|年繳|彈性)\s*/, (m) => ({ plan: m[1] })], [/^至\s*/, {}]];
  /** 文件印的一段字 → { v 或 min／max, unit, cur 幣別, plan, frequency, s 剩下的數字 }；不是數字回 null。認得前綴、結尾括號（放方案）、「等值」、「≤」「≥」 */
  function actText(text) {
    let s = String(text == null ? "" : text).trim(); const o = {};
    const strip = (x) => x.replace(/\s*等值$/, ""), bare = (x) => { const y = strip(x).replace(/^[≤≥]\s*/, ""); return actNum(y) || actRange(y); };
    const pm = s.match(/^(.+?)（([^（）]+)）$/); if (pm && (bare(pm[1]) || ACT_PRE.some(([re]) => re.test(pm[1]) && bare(pm[1].replace(re, ""))))) { s = pm[1]; o.plan = pm[2]; }
    for (const [re, x] of ACT_PRE) { const m = s.match(re); if (m && bare(s.slice(m[0].length))) { s = s.slice(m[0].length); const y = typeof x === "function" ? x(m) : x; if (y.plan) o.plan = o.plan ? `${y.plan}；${o.plan}` : y.plan; if (y.frequency) o.frequency = y.frequency; break; } }
    s = strip(s);
    const bound = s.match(/^([≤≥])\s*(.+)$/);
    if (bound) { const n = actNum(bound[2]); if (!n) return null; return Object.assign(o, bound[1] === "≤" ? { max: n.v } : { min: n.v }, { unit: n.unit, cur: n.unit === "金額" ? curIn(bound[2]) : null, s: bound[2] }); }
    const n = actNum(s), rg = n ? null : actRange(s); if (!n && !rg) return null;
    return Object.assign(o, n ? { v: n.v, unit: n.unit } : { min: rg.min, max: rg.max, unit: rg.unit }, { cur: (n || rg).unit === "金額" ? curIn(s) : null, s });
  }
  /** 比較表一格的主數字（F149；F170 用 actText）：用原始值（沒有取位）；文件寫明不收的費用寫 0；不是數字回 null */
  function actMain(c, key) {
    if (c.missing || c.na) return null;
    const d = String(c.display == null ? "" : c.display).trim();
    if (ACT_ZERO[key] && /^(無|無費用)$/.test(d)) return { v: 0, unit: ACT_ZERO[key], cur: null };   // 文件寫明不收（F170 A1）
    const o = actText(d); if (!o) return null;
    const x = o.v != null && excelNum(c.value, o.s);   // 原始值跟畫面上的字對得上：用原始值（97.14 → 0.9714，不是 0.971）
    if (x) o.v = x.v;
    return o;
  }
  const AMT = "(NT\\$|[A-Z]{3} )?([\\d,]+(?:\\.\\d+)?)(萬)?";
  const amtOf = (num, wan) => +num.replace(/,/g, "") * (wan ? 1e4 : 1);
  const termName = (t) => (/^\d+\s*年$/.test(t) ? t.replace(/\s*年$/, " 年期") : t);
  /** 一格裡擠了好幾個數字的，拆成多列（F170 A2）：只拆文件印的，拆不了回 []。
   *  → [{ item_key? 子項目, plan, policy_year, pay_count, age, sex, value 或 value_min／value_max, unit, value_currency, charge_base, frequency, raw_text 拆出來的那一段 }] */
  function actParts(key, c, main) {
    if (!c || c.missing || c.na) return [];
    const d = String(c.display == null ? "" : c.display).trim(), det = (c.detail || []).map(([k, v]) => [String(k), String(v)]), out = [], P = (o) => out.push(o);
    const pctRow = (txt, o) => { const t = txt.replace(/^0$/, "0%"), n = actNum(t), rg = n ? null : actRange(t); if (n && n.unit === "比率") P(Object.assign({ value: n.v, unit: "比率", raw_text: txt }, o)); else if (rg && rg.unit === "比率") P(Object.assign({ value_min: rg.min, value_max: rg.max, unit: "比率", raw_text: txt }, o)); };
    if (key in ACT_TERM) {   // 依繳費年期：「2 年 1.85%／6 年、8 年 2.60%」；解約金比值有逐年明細就用明細（「第 5 年 67%、第 10 年 96%」）
      const yearly = det.filter(([k, v]) => k !== "算法" && k !== "範例條件" && /第\s*\d+\s*年\s*[\d.]+%/.test(v));
      if ((key === "cv_ratio" || key === "par_surrender_ratio") && yearly.length) {
        for (const [term, v] of yearly) for (const m of v.matchAll(/第\s*(\d+)\s*年\s*([\d.]+)%/g)) P({ plan: termName(term), policy_year: +m[1], value: dec(+m[2]), unit: "比率", raw_text: `${term}：第 ${m[1]} 年 ${m[2]}%` });
        return out;
      }
      const ss = d.split("／").map((x) => x.trim()).filter(Boolean);
      for (const s of ss) {
        if (key === "payback_year") { const m = s.match(/^(?:(.+?)\s+)?第\s*(\d+)(?:–(\d+))?\s*年$/); if (m) (m[1] || "").split("、").forEach((t) => P({ plan: t.trim() ? termName(t.trim()) : null, value: m[3] ? null : +m[2], value_min: m[3] ? +m[2] : null, value_max: m[3] ? +m[3] : null, unit: "年", raw_text: s })); continue; }
        const m = s.match(/^(.+?)\s+([≥≤]\s*)?([\d.]+(?:–[\d.]+)?%)$/); if (!m || /\d%/.test(m[1])) continue;
        m[1].split("、").forEach((t) => { const o = { plan: termName(t.trim()), policy_year: ACT_TERM[key], raw_text: s }; if (m[2]) { const n = actNum(m[3]); if (n) P(Object.assign(o, m[2].trim() === "≥" ? { value_min: n.v } : { value_max: n.v }, { unit: "比率" })); } else pctRow(m[3], o); });
      }
      return out;
    }
    if (["min_amount", "coverage_end", "issue_age"].includes(key) && /／/.test(d)) {   // 「彈性 USD 1萬／月繳 USD 100」「分期 15–40 年／躉繳 5–40 年」「甲型 15–64 歲／乙型 15–70 歲」：每段都是「名稱 數字」才拆
      const ss = d.split("／").map((x) => x.trim()), xs = ss.map((s) => { const m = s.match(/^(\S+?)\s*((?:NT\$|[A-Z]{3} |每|目標|至|≤|≥|\d).*)$/), o = m && actText(m[2]); return o ? Object.assign(o, { label: m[1], raw: s }) : null; });
      if (xs.every(Boolean)) xs.forEach((o) => P({ plan: o.plan ? `${o.label}；${o.plan}` : o.label, value: o.v == null ? null : o.v, value_min: o.min == null ? null : o.min, value_max: o.max == null ? null : o.max, unit: o.unit || null, value_currency: o.cur || null, frequency: o.frequency || null, raw_text: o.raw }));
    }
    const cl = det.find(([k]) => /^各幣別/.test(k));   // 「各幣別」：USD 3,500、EUR 3,500、JPY 50萬 → 一個幣別一列
    if (cl && ["min_amount", "topup", "maint_fee"].includes(key)) {
      const f = /每月/.test(cl[0]) ? "每月" : /每年/.test(cl[0]) ? "每年" : key === "topup" ? "每次" : main && main.frequency || null;
      for (const m of cl[1].matchAll(/([A-Z]{3}) ([\d,]+(?:\.\d+)?)(萬)?/g)) P({ plan: main && main.plan || null, value: amtOf(m[2], m[3]), unit: "金額", value_currency: m[1], frequency: f, raw_text: m[0] });
    }
    if (key === "maint_fee") {   // 「USD 3／月，滿 10 萬免收」「NT$100／月，收 4 年」
      const m = d.match(new RegExp(`^${AMT}／(月|年)`)); if (m && !cl && m[1]) P({ value: amtOf(m[2], m[3]), unit: "金額", value_currency: curCode(m[1]), frequency: m[4] === "月" ? "每月" : "每年", raw_text: m[0] });
      const w = d.match(/滿\s*([\d,]+(?:\.\d+)?)\s*(萬)?\s*免收/); if (w) P({ item_key: "maint_fee_waive", value: amtOf(w[1], w[2]), unit: "金額", raw_text: w[0] });   // 原文沒寫幣別與比的是什麼：不推估
      const y = d.match(/收\s*(\d+)\s*年/); if (y) P({ item_key: "maint_fee_years", value: +y[1], unit: "年", raw_text: y[0] });
    }
    if (key === "switch_fee" || key === "withdrawal") {   // 「每年 12 次免費，之後 NT$500 等值」「之後每年 4 次免費，超過每次 USD 30」
      const f = d.match(/每年\s*(\d+)\s*次免費/); if (f) P({ item_key: key === "switch_fee" ? "switch_free" : "withdrawal_free", value: +f[1], unit: "次", frequency: "每年", raw_text: f[0] });
      const m = d.match(new RegExp(`(?:之後|超過每次)\\s*${AMT}`)); if (m && m[1]) P({ item_key: key === "switch_fee" ? "switch_fee" : "withdrawal_fee", value: amtOf(m[2], m[3]), unit: "金額", value_currency: curCode(m[1]), frequency: "每次", raw_text: m[0] });
      const mn = key === "withdrawal" && det.find(([k]) => k === "每次提領"), a = mn && mn[1].match(new RegExp(AMT));
      if (a && a[1]) P({ item_key: "withdrawal_min", value: amtOf(a[2], a[3]), unit: "金額", value_currency: curCode(a[1]), frequency: "每次", raw_text: mn[1] });
    }
    if (key === "gmdb_fee") {   // 明細「撥回型 55–59 歲：男 0.0560%／女 0.0352%」；沒有明細看格子「55–59 歲男 0.0560%／月（撥回型）」
      const f = /／月/.test(d) ? "每月" : null;
      for (const [k, v] of det) { const a = k.match(/(\d+)(?:–(\d+))?\s*歲/); if (!a) continue; for (const sx of ["男", "女"]) { const m = v.match(new RegExp(`${sx}\\s*([\\d.]+)%`)); if (m) P({ plan: k, age: +a[1], sex: sx, value: dec(+m[1]), unit: "比率", frequency: f, raw_text: `${k}：${sx} ${m[1]}%` }); } }
      const m = !out.length && d.match(/^(\d+)(?:–(\d+))?\s*歲(男|女)\s*([\d.]+)%／月(?:（(.+)）)?$/);
      if (m) P({ plan: [m[5], `${m[1]}${m[2] ? "–" + m[2] : ""} 歲`].filter(Boolean).join(" "), age: +m[1], sex: m[3], value: dec(+m[4]), unit: "比率", frequency: "每月", raw_text: d });
    }
    if (key === "front_fee") {   // 「目標 0／超額 1%」；明細「第 1–24 次：目標保費的 33%」一次一列。「目標 55%→0%（6 年）」中間年度沒印，不拆
      for (const s of d.split("／").map((x) => x.trim())) { const m = s.match(/^(目標|超額)\s*(.+)$/); if (m && !/→/.test(m[2])) pctRow(m[2], { charge_base: m[1] === "目標" ? "目標保費" : "超額保費", raw_text: s }); }
      for (const [k, v] of det) {
        const m = k.match(/^第\s*(\d+)(?:–(\d+))?\s*(次|年)(起)?$/), r = v.match(/^(目標保費|超額保費|保費)的\s*([\d.]+)%$/); if (!m || !r) continue;
        const a = +m[1], b = m[2] ? +m[2] : a;
        for (let i = a; i <= b; i++) P({ [m[3] === "次" ? "pay_count" : "policy_year"]: i, value: dec(+r[2]), unit: "比率", charge_base: r[1], raw_text: `${k}：${v}` });
      }
    }
    if (key === "bonus") {   // 「第 5–10 年 0.1%，第 11 年起 0.2%」「第 5 年一次 USD 180–300」；計算基礎照明細
      const base = (det.find(([k]) => k === "計算基礎") || [])[1] || null;
      for (const s of d.split(/[，,]/).map((x) => x.trim())) {
        let m = s.match(/^第\s*(\d+)(?:–(\d+))?\s*年(起)?(一次|每年|每月)?\s*(目標保費|保費)?的?\s*([\d.]+)%(?:（.+）)?$/);   // 括號裡的另一種條件（「續繳 2 次以上 0.9%」）只留在原文
        if (m) { for (let i = +m[1]; i <= (m[2] ? +m[2] : +m[1]); i++) P({ policy_year: i, value: dec(+m[6]), unit: "比率", charge_base: m[5] || base, frequency: m[4] || null, raw_text: s }); continue; }
        m = s.match(new RegExp(`^第\\s*(\\d+)\\s*年一次\\s*${AMT}(?:–([\\d,]+(?:\\.\\d+)?)(萬)?)?$`));
        if (m) { const lo = amtOf(m[3], m[4]), hi = m[5] ? amtOf(m[5], m[6]) : null; P({ policy_year: +m[1], value: hi == null ? lo : null, value_min: hi == null ? null : lo, value_max: hi, unit: "金額", value_currency: curCode(m[2]), frequency: "一次", raw_text: s }); }
      }
    }
    return out;
  }
  // 說明書範例的繳費方式（F151）：只看範例條件寫的與印出來的累計已繳，不推估
  /** 一張商品的說明書範例 → { mode: "single"｜"annual"｜"monthly"｜null, amt 每期保費, n 繳費年數（null＝範例條件沒寫年數）, text 繳費方式, reason 不算的原因 }。cells：av_ratio 格子的 cells */
  function payMode(cond, cells) {
    const paid = (cells || []).map((x) => x.paid), cd = String(cond || "");
    if (!paid.length || paid.some((v) => typeof v !== "number" || !(v > 0))) return { mode: null, text: "", reason: "說明書範例沒有累計已繳保費" };
    const m = cd.match(new RegExp(`每(年|月)繳\\s*${AMT}(?:[，,]\\s*繳\\s*(\\d+)\\s*年)?`));
    if (m) {
      const per = m[1] === "月" ? 12 : 1, amt = amtOf(m[3], m[4]), n = m[5] ? +m[5] : null, ok = cells.every((x) => Math.abs(x.paid - amt * per * Math.min(x.year, n == null ? Infinity : n)) < 0.5);
      return ok ? { mode: per === 12 ? "monthly" : "annual", amt, n, text: `每${m[1]}繳 ${m[2] || ""}${m[3]}${m[4] || ""}${n ? `，繳 ${n} 年` : ""}` }
        : { mode: null, text: "", reason: "範例條件與累計已繳保費對不起來" };
    }
    if (/躉繳/.test(cd) || (!/每年|每月|第\s*1\s*年繳|年共/.test(cd) && new Set(paid).size === 1)) return new Set(paid).size === 1 ? { mode: "single", amt: paid[0], text: "躉繳" } : { mode: null, text: "", reason: "範例條件與累計已繳保費對不起來" };
    return { mode: null, text: "", reason: "說明書未印出逐年繳費金額" };
  }
  /** 每期現金流的 IRR（年初或月初繳費、期末解約金）。flows[0] 是第 0 期；解不出來回 null */
  function irrOf(flows) {
    const npv = (r) => flows.reduce((a, f, t) => a + f / Math.pow(1 + r, t), 0);
    let lo = -0.99, hi = 10, flo = npv(lo), fhi = npv(hi);   // 每期 −99% 以下：月繳 120 期時 (1+r)^t 會變成 0
    if (!isFinite(flo) || !isFinite(fhi) || flo * fhi > 0) return null;
    for (let i = 0; i < 200; i++) { const mid = (lo + hi) / 2, f = npv(mid); if (Math.abs(f) < 1e-9) return mid; if (f * flo > 0) { lo = mid; flo = f; } else hi = mid; }
    return (lo + hi) / 2;
  }
  /** 說明書範例一個情境、一個年度的 IRR（F151）。pm：payMode()；x：{ year, paid, cv } → { irr 年化, flows 每期現金流（躉繳沒有）, per 一年幾期 } 或 { reason } */
  function illustrationIRR(pm, x) {
    if (!pm || !pm.mode) return { reason: (pm && pm.reason) || "說明書未印出逐年繳費金額" };
    if (!(x.year > 0) || typeof x.cv !== "number" || typeof x.paid !== "number") return { reason: "說明書範例缺數字" };
    if (pm.mode === "single") return { irr: Math.pow(x.cv / x.paid, 1 / x.year) - 1 };
    if (!(x.cv > 0)) return { reason: "解約金為 0，無法計算 IRR" };
    const per = pm.mode === "monthly" ? 12 : 1, k = x.year * per, pays = pm.n == null ? k : Math.min(k, pm.n * per), flows = Array.from({ length: k + 1 }, (_, t) => (t < pays ? -pm.amt : 0));
    flows[k] += x.cv;
    const r = irrOf(flows); if (r == null) return { reason: "IRR 無解" };
    return { irr: per === 12 ? Math.pow(1 + r, 12) - 1 : r, flows, per };
  }
  /** 精算用長表（F149；F170 改版）：比較表的每一格變成一列以上，回傳物件陣列（鍵是 ACT_COLS 的英文代碼，沒有的值是 null）。
   *  身分資料（公司、商品代碼、險種細類、幣別、備查日、保發中心狀態、核備文號、上架銀行）不出列，放「商品清單」。一格擠了好幾個數字的，主格子一列（照舊）＋拆出來的每個數字一列。
   *  opts：{ only 只出這些列的 key（F92 的勾選）, site 網站網址, t 介面文字翻譯, tv 格子文字翻譯, cv data/insinfo-cv.json（F154，沒給就沒有例表的列） } */
  function actuarialRows(table, opts = {}) {
    const full = table; if (opts.only) table = pickRows(table, opts.only);
    const L = opts.t || ((s) => s), V = opts.tv || ((s) => s), abs = (u) => (u && opts.site && !/^https?:/.test(u) ? opts.site + u : u || null), Ln = (s) => (s == null ? null : L(s)), Vn = (s) => (s == null ? null : V(s));
    const all = full.groups.flatMap((g) => g.rows), curRow = all.find((r) => r.key === "currency"), typeRow = all.find((r) => r.key === "product_type"), sameType = (full.hidden_same || []).find((h) => h.key === "product_type");
    const ok = (c) => c && !c.missing && !c.na;
    const head = (p) => {
      const cc = curRow && curRow.cells[p.id], tc = typeRow && typeRow.cells[p.id];
      return { product_id: p.id, company: V(p.company_name || ""), product_name: V(p.name) + (p.is_draft ? L("（草案）") : ""),
        line: V(ok(tc) ? String(tc.value) : sameType ? sameType.display : p.line_name || ""), currency: ok(cc) ? String(cc.value).split(/[／、,，\s]+/).filter(Boolean).join("、") : "" };
    };
    const srcOf = (c) => {
      const s = c && !c.missing && c.source; if (!s) return {};
      const doc = s.web ? "官網" : ACT_SRC[s.doc] || (/官網/.test(s.label || "") ? "官網" : /條款/.test(s.label || "") ? "保單條款" : s.label || null), how = s.web ? "官網" : ACT_METHOD[s.kind] || null;
      return { source_doc: doc && L(doc), page: s.page == null ? null : s.page, filing_no: s.filing || null, as_of: s.as_of || null, method: how && L(how), url: abs(s.url ? s.url : null) };
    };
    const BLANK = { policy_year: null, pay_count: null, age: null, sex: null, plan: null, scenario: null, value: null, value_min: null, value_max: null, unit: null, value_currency: null, charge_base: null, frequency: null, status: null, raw_text: null, example_condition: null, method: null };
    const out = [];
    for (const p of table.products) {
      const base = head(p);
      for (const g of table.groups) {
        if (g.id === "ai") continue;   // 「AI 讀條款」那一組跟現在的匯出一樣不出
        for (const r of g.rows) {
          if (ACT_INFO.includes(r.key)) continue;   // 身分資料在「商品清單」（F170）
          const c = r.cells[p.id]; if (!c || c.na) continue;   // 不適用的不出列
          const item = L(r.key === "coi" ? "保險成本" : r.label), src = srcOf(c);
          const put = (o) => out.push(Object.assign({}, base, { item_key: r.key, item }, BLANK, src, o));
          const pct = (v, o) => put(Object.assign({ value: +(v / 100).toPrecision(12), unit: L("比率"), status: L("數值"), raw_text: `${trim(v)}%` }, o));
          // 保險成本：整張表，每個年齡男女各一列（畫面選的年齡表上沒有、格子是條款未載明時也一樣）
          if (c.ages) { for (const [age, m, f] of c.ages) [["男", m], ["女", f]].forEach(([sx, v]) => typeof v === "number" && put({ age, sex: L(sx), value: v, unit: L("每月每萬元淨危險保額"), charge_base: L("淨危險保額"), frequency: L("每月"), status: L("數值"), raw_text: String(v) })); continue; }
          if (c.missing) { put({ status: L("條款未載明"), raw_text: V(c.display) }); continue; }
          // 逐年：解約費率、帳戶管理費（分型一型一年一列；依繳費次數一次一列）
          if (c.plans) { for (const pl of c.plans) pl.rates.forEach((v, k) => typeof v === "number" && pct(v, { policy_year: k + 1, plan: V(pl.name) })); continue; }
          if (c.pay) { c.pay.forEach(([n, v]) => pct(v, { pay_count: n })); continue; }
          if (r.yearly && c.cells && c.cells.every((x) => typeof x.value === "number")) { c.cells.forEach((x) => pct(x.value, { policy_year: x.year, raw_text: V(x.display) })); continue; }
          // 一般格子：主數字（前綴、括號、「無」寫 0；F170）＋拆出來的列
          const cond = ((c.detail || []).find((d) => d[0] === "範例條件") || [])[1] || null, n = actMain(c, r.key);
          const unit = r.key === "coi" ? "每月每萬元淨危險保額" : (n || {}).unit || null;
          put({ value: n && n.v != null ? n.v : null, value_min: n && n.min != null ? n.min : null, value_max: n && n.max != null ? n.max : null, unit: unit ? L(unit) : null, value_currency: n ? n.cur : null,
            plan: n && n.plan ? V(n.plan) : null, frequency: n && n.frequency ? L(n.frequency) : null, status: L(n ? "數值" : "文字"), raw_text: V(r.key === "currency" ? String(c.value) : c.display), example_condition: cond && V(cond) });
          const main = out[out.length - 1];
          for (const x of actParts(r.key, c, n)) {
            const k = x.item_key || r.key;
            out.push(Object.assign({}, main, BLANK, { item_key: k, item: ACT_SUB[k] ? L(ACT_SUB[k]) : item, policy_year: x.policy_year == null ? null : x.policy_year, pay_count: x.pay_count == null ? null : x.pay_count, age: x.age == null ? null : x.age, sex: Ln(x.sex),
              plan: Vn(x.plan), value: x.value == null ? null : x.value, value_min: x.value_min == null ? null : x.value_min, value_max: x.value_max == null ? null : x.value_max, unit: Ln(x.unit), value_currency: x.value_currency || null,
              charge_base: Vn(x.charge_base), frequency: Ln(x.frequency), status: L("數值"), raw_text: V(x.raw_text), example_condition: main.example_condition, method: `${main.method || ""}${L("（由原文拆出）")}` }));
          }
          // 說明書範例：情境 × 年度 × 已繳／帳戶價值／解約金
          if (r.key === "av_ratio" && c.cells) for (const x of c.cells) for (const [k, f, label] of ACT_AV) if (typeof x[f] === "number") out.push(Object.assign({}, main, { item_key: k, item: L(label), policy_year: x.year, scenario: x.scenario, value: x[f], value_min: null, value_max: null, unit: L("金額"), value_currency: curIn(cond), status: L("數值"), raw_text: String(x[f]) }));
          // 明細每筆都是單一數字的（各貨幣帳戶的宣告利率）：再一筆一列
          const ds = (c.detail || []).filter((d) => d[0] !== "範例條件"), dn = ds.map((d) => actNum(d[1]));
          if (ds.length && r.key !== "coi" && dn.every(Boolean)) ds.forEach((d, i) => put({ plan: V(d[0]), value: dn[i].v, unit: dn[i].unit ? L(dn[i].unit) : null, value_currency: dn[i].unit === "金額" ? curIn(d[1]) : null, status: L("數值"), raw_text: V(d[1]) }));
        }
      }
      // 觀測站解約金例表（F154）：一個條件、年齡、保單年度兩列（保單價值準備金、解約金）
      const cv = !p.is_draft && opts.cv && opts.cv[p.id] && (!opts.only || opts.only.some((k) => CV_KEYS.includes(k))) ? opts.cv[p.id] : null;
      if (cv) for (const g of cv.groups) {
        const plan = V([g.pay_period, g.term, g.pay_pattern, g.basis].filter(Boolean).join("｜")), cond = V(`${L("保額")} ${g.sum_insured}（${g.currency}）${g.condition ? `；${g.condition}` : ""}`), sex = L(String(g.sex || "").replace(/性$/, ""));
        const cur = CUR_ZH[g.currency] || curCode(g.currency);
        for (const [age, year, ...vals] of g.rows) for (const [k, i, label] of ACT_CV) out.push(Object.assign({}, base, BLANK, { item_key: k, item: L(label), policy_year: year, age, sex, plan, value: vals[i - 2],
          unit: L("金額"), value_currency: cur, status: L("數值"), raw_text: String(vals[i - 2]), example_condition: cond, source_doc: L("觀測站"), page: null, filing_no: null, as_of: cv.as_of || null, method: L("文件擷取"), url: cv.url || null }));
      }
    }
    return out;
  }
  /** 長表 CSV（F149）：UTF-8 BOM、逗號分隔、每個欄位加雙引號；表頭是英文代碼大寫（F170：給精算模型匯入；中文對照在 Excel 的「欄位說明」） */
  function actuarialCSV(table, opts = {}) {
    const q = (v) => `"${String(v == null ? "" : v).replace(/"/g, '""')}"`;
    return "﻿" + [ACT_COLS.map((c) => q(c[0].toUpperCase())).join(",")].concat(actuarialRows(table, opts).map((o) => ACT_COLS.map((c) => q(o[c[0]])).join(","))).join("\r\n") + "\r\n";
  }
  const colName = (i) => { let s = ""; for (i += 1; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s; return s; };
  const ACT_PCT = "0.00##%";   // 寬表比率的顯示格式：值仍是小數（F170 C2）
  /** 精算用 Excel（F149–F151；F170 改版）的工作表，依序：封面、商品清單、長表、寬表_解約費率、寬表_帳戶管理費、寬表_保險成本、代表年齡、宣告利率歷史、IRR、IRR_現金流、檢查、欄位說明（沒有資料的不出）。
   *  都是一般表格（第一列表頭、沒有 kinds／merges）；寬表是保單年度或年齡在列、商品在欄，比率套百分比顯示；IRR 與檢查有 Excel 公式。
   *  opts 同 actuarialRows，另有 exported_at、rates（data/market/declared-rates.json，F147；要有 DeclaredRates 才對得到商品） */
  function actuarialSheets(table, opts = {}) {
    const L = opts.t || ((s, v) => (v ? s.replace(/\{(\w+)\}/g, (_, k) => v[k]) : s)), V = opts.tv || ((s) => s), rows = actuarialRows(table, opts), out = [];
    const blank = (v) => (v == null ? "" : v), asOf = String(table.as_of || "").slice(0, 10), abs = (u) => (u && opts.site && !/^https?:/.test(u) ? opts.site + u : u || "");
    const nameOf = (p) => V(p.name) + (p.is_draft ? L("（草案）") : ""), colHead = (co, name, x) => `${co} ${name}${x ? `｜${x}` : ""}`;
    const all = table.groups.flatMap((g) => g.rows), same = table.hidden_same || [], defOf = (k) => all.find((r) => r.key === k) || same.find((h) => h.key === k);
    // 商品清單（F170 B2）：一張商品一列，身分資料與條款連結
    const INFO = [["code", "險種代號"], ["product_type", "險種細類"], ["currency", "幣別"], ["pay_term", "繳費年期"], ["issue_age", "投保年齡"], ["coverage_end", "保險期間"], ["launch", "備查日"], ["tii_status", "保發中心銷售狀態"], ["tii_filing", "核備日期與文號"], ["banks", "上架銀行"]];
    const info = (p, k) => { if (k === "code") return V(p.code || ""); const r = all.find((x) => x.key === k); if (!r) { const h = same.find((x) => x.key === k); return h ? V(h.display) : ""; } const c = r.cells[p.id]; return !c || c.na || c.missing ? "" : V(k === "currency" ? String(c.value) : c.display); };
    const clauseUrl = (p) => { for (const r of all) { const c = r.cells[p.id]; if (c && !c.missing && !c.na && c.source && c.source.doc === "clause" && c.source.url) return c.source.url.replace(/#.*$/, ""); } return ""; };
    out.push({ key: "list", name: L("商品清單"), filter: true, freeze: [1, 3], rows: [[L("商品代碼"), L("公司"), L("商品名稱"), ...INFO.map(([k, lb]) => L(k === "code" ? lb : (defOf(k) || {}).label || lb)), L("條款連結")]]
      .concat(table.products.map((p) => [p.id, V(p.company_name || ""), nameOf(p), ...INFO.map(([k]) => (k === "product_type" ? info(p, k) || V(p.line_name || "") : info(p, k))), abs(clauseUrl(p))])) });
    out.push({ key: "long", name: L("長表"), filter: true, freeze: [1, 3], rows: [ACT_COLS.map((c) => L(c[1]))].concat(rows.map((o) => ACT_COLS.map((c) => blank(o[c[0]])))) });
    // 寬表（F170 B3）：保單年度在列、商品（分型一型）在欄；依繳費次數的只在長表
    const wide = (key, name) => {
      const xs = rows.filter((o) => o.item_key === key && o.policy_year != null && o.pay_count == null && typeof o.value === "number"); if (!xs.length) return;
      const n = Math.max(...xs.map((o) => o.policy_year)), cols = new Map();
      for (const o of xs) { const k = `${o.product_id}|${o.plan || ""}`; if (!cols.has(k)) cols.set(k, { o, y: [] }); cols.get(k).y[o.policy_year - 1] = o.value; }
      const cs = [...cols.values()];
      out.push({ key, name: L(name), wide: true, freeze: [1, 1], rows: [[L("保單年度"), ...cs.map(({ o }) => colHead(o.company, o.product_name, o.plan))]]
        .concat(Array.from({ length: n }, (_, i) => [i + 1, ...cs.map(({ y }) => (typeof y[i] === "number" ? { v: y[i], fmt: ACT_PCT } : ""))])) });
    };
    wide("surrender_schedule", "寬表_解約費率"); wide("account_fee", "寬表_帳戶管理費");
    // 保險成本：年齡在列、商品 × 男女在欄（原本「寬表_保險成本_男／女」兩張停用，F170）
    const coi = rows.filter((o) => o.item_key === "coi" && o.age != null && typeof o.value === "number"), coiCols = new Map();
    for (const o of coi) { const k = `${o.product_id}|${o.sex}`; if (!coiCols.has(k)) coiCols.set(k, { o, a: new Map() }); coiCols.get(k).a.set(o.age, o.value); }
    const ages = [...new Set(coi.map((o) => o.age))].sort((a, b) => a - b), cc = [...coiCols.values()];
    if (coi.length) out.push({ key: "coi", name: L("寬表_保險成本"), wide: true, freeze: [1, 1], rows: [[L("年齡（每月每萬元淨危險保額）"), ...cc.map(({ o }) => colHead(o.company, o.product_name, o.sex))]]
      .concat(ages.map((x) => [x, ...cc.map(({ a }) => blank(a.get(x)))])) });
    // 代表年齡（F170 B4）：保險商品銷售前程序作業準則附件二的利潤測試年齡——最低、最高投保年齡與每 10 歲
    if (coi.length) {
      const ia = all.find((r) => r.key === "issue_age"), per = cc.map(({ o, a }) => {
        const c = ia && ia.cells[o.product_id], txt = c && !c.missing && !c.na ? String(c.display) : "", ns = (txt.match(/\d+/g) || []).map(Number), tab = [...a.keys()].sort((x, y) => x - y);
        let lo = /^≤/.test(txt) || ns.length < 2 ? null : Math.min(...ns), hi = ns.length ? Math.max(...ns) : null;
        const how = lo != null && hi != null ? "條款" : hi != null ? "條款只寫上限，最低用保險成本表的第一個年齡" : "條款未載明，用保險成本表的年齡範圍";
        if (lo == null) lo = tab[0]; if (hi == null) hi = tab[tab.length - 1];
        const rep = [...new Set([lo, ...Array.from({ length: 20 }, (_, i) => (i + 1) * 10).filter((x) => x > lo && x < hi), hi])];
        return { o, a, lo, hi, how, rep };
      });
      const cols = [...new Set(per.flatMap((x) => x.rep))].sort((a, b) => a - b);
      out.push({ key: "rep", name: L("代表年齡"), freeze: [1, 3], rows: [[L("公司"), L("商品名稱"), L("性別"), L("最低投保年齡"), L("最高投保年齡"), L("投保年齡來源"), ...cols.map((x) => L("{n} 歲", { n: x }))]]
        .concat(per.map(({ o, a, lo, hi, how, rep }) => [o.company, o.product_name, o.sex, lo, hi, L(how), ...cols.map((x) => (rep.includes(x) ? blank(a.get(x)) : ""))])) });
    }
    // 宣告利率歷史（F170 A4）：官網每月宣告利率（F147），年月在列、商品在欄
    const DRM = root.DeclaredRates, RD = opts.rates;
    if (DRM && RD && RD._meta && (RD._meta.months || []).length) {
      const hits = table.products.filter((p) => !p.is_draft).map((p) => ({ p, h: DRM.find(RD, p.company, p.name) })).filter(({ h }) => h && (h.p.v || []).some((v) => typeof v === "number"));
      if (hits.length) out.push({ key: "rates", name: L("宣告利率歷史"), wide: true, freeze: [1, 1], rows: [[L("年月"), ...hits.map(({ p }) => colHead(V(p.company_name || ""), nameOf(p)))]]
        .concat(RD._meta.months.map((m, i) => [m, ...hits.map(({ h }) => (typeof h.p.v[i] === "number" ? { v: dec(h.p.v[i]), fmt: ACT_PCT } : ""))])) });
    }
    // IRR（F151）：只用說明書印出來的累計已繳與解約金；只在勾了「帳戶價值 ÷ 已繳保費」時才有。最後一欄是程式算的值，「檢查」拿來跟公式比
    const t2 = opts.only ? pickRows(table, opts.only) : table, av = t2.groups.flatMap((g) => g.rows).find((r) => r.key === "av_ratio"), irrName = L("IRR"), cfName = L("IRR_現金流");
    let irrN = 0;
    if (av) {
      const NOTE = L("只計已繳保費與解約金，不含撥回、部分提領；各家範例的年齡、性別、保費不同，只能並列");
      const irr = [[L("商品代碼"), L("公司"), L("商品名稱"), L("範例條件"), L("情境"), L("保單年度"), L("繳費方式"), L("累計已繳保費"), L("帳戶價值"), L("解約金"), L("IRR（解約金）"), L("說明"), L("IRR（程式算，核對用）")]], cf = [];
      for (const p of t2.products) {
        const c = av.cells[p.id]; if (!c || c.missing || c.na || !(c.cells || []).length) continue;
        const cond = ((c.detail || []).find((d) => d[0] === "範例條件") || [])[1] || "", pm = payMode(cond, c.cells), name = nameOf(p);
        for (const x of c.cells) {
          const r = irr.length + 1, res = illustrationIRR(pm, x), line = [p.id, V(p.company_name || ""), name, V(cond), x.scenario, x.year, pm.text ? V(pm.text) : L("未印出逐年繳費"), x.paid, x.av, x.cv];
          if (res.irr == null) { irr.push(line.concat("", L(res.reason), "")); continue; }
          const val = +res.irr.toPrecision(12), chk = { v: val, fmt: "0.00%" };
          if (!res.flows) { irr.push(line.concat({ v: val, f: `=(J${r}/H${r})^(1/F${r})-1`, fmt: "0.00%" }, NOTE, chk)); continue; }
          const k = cf.length + 2, last = colName(6 + res.flows.length - 1);
          cf.push([p.id, name, x.scenario, x.year, L(res.per === 12 ? "月" : "年"), { v: val, f: res.per === 12 ? `=(1+IRR(G${k}:${last}${k}))^12-1` : `=IRR(G${k}:${last}${k})`, fmt: "0.00%" }, ...res.flows]);
          irr.push(line.concat({ v: val, f: `='${cfName}'!F${k}`, fmt: "0.00%" }, `${NOTE}；${L("逐期現金流見「{s}」", { s: cfName })}`, chk));
        }
      }
      if (irr.length > 1) { irrN = irr.length; out.push({ key: "irr", name: irrName, rows: irr }); }
      if (cf.length) { const m = Math.max(...cf.map((r) => r.length)) - 6; out.push({ key: "cf", name: cfName, rows: [[L("商品代碼"), L("商品名稱"), L("情境"), L("保單年度"), L("每期"), L("IRR（年化）"), ...Array.from({ length: m }, (_, i) => L("第 {n} 期", { n: i }))]].concat(cf) }); }
    }
    // 檢查（F170 B5）：列數、費用比率範圍、保險成本隨年齡遞增、IRR 公式與程式算的一致
    const chk = [[L("檢查項目"), L("公司"), L("商品名稱"), L("結果"), L("說明")]], PASS = L("通過"), CHECK = L("請核對");
    for (const p of table.products) { const xs = rows.filter((o) => o.product_id === p.id), n = (s) => xs.filter((o) => o.status === L(s)).length; chk.push([L("各商品列數"), V(p.company_name || ""), nameOf(p), L("數值 {a} 列、文字 {b} 列、條款未載明 {c} 列", { a: n("數值"), b: n("文字"), c: n("條款未載明") }), ""]); }
    const FEE = ["surrender_schedule", "account_fee", "front_fee", "gmdb_fee", "declared_rate", "predetermined_rate", "bonus"], FEE_NOTE = L("檢查解約費率、帳戶管理費、保費費用、身故保證費用、宣告利率、預定利率、加值給付");
    const badR = rows.filter((o) => FEE.includes(o.item_key) && o.unit === L("比率") && [o.value, o.value_min, o.value_max].some((v) => typeof v === "number" && (v < 0 || v > 1)));
    if (!badR.length) chk.push([L("費用比率在 0–100% 之間"), "", "", PASS, FEE_NOTE]); else badR.forEach((o) => chk.push([L("費用比率在 0–100% 之間"), o.company, o.product_name, CHECK, `${o.item}：${o.raw_text}`]));
    if (cc.length) {
      const drops = cc.map(({ o, a }) => { const xs = [...a.entries()].sort((x, y) => x[0] - y[0]), d = []; for (let i = 1; i < xs.length; i++) if (xs[i][1] < xs[i - 1][1]) d.push(`${xs[i - 1][0]}→${xs[i][0]} ${L("歲")}（${xs[i - 1][1]}→${xs[i][1]}）`); return { o, d }; }).filter((x) => x.d.length);
      const NOTE = L("有些保險成本表在年輕的年齡本來就會下降，列出來請對照條款附表");
      if (!drops.length) chk.push([L("保險成本隨年齡遞增"), "", "", PASS, NOTE]);
      else drops.forEach(({ o, d }) => chk.push([L("保險成本隨年齡遞增"), o.company, `${o.product_name}｜${o.sex}`, CHECK, d.slice(0, 8).join("、") + (d.length > 8 ? L("等 {n} 處", { n: d.length }) : "")]));
    }
    if (irrN > 1) {
      const rg = `ABS('${irrName}'!K2:K${irrN}-'${irrName}'!M2:M${irrN})`;
      chk.push([L("IRR 公式與程式算的一致"), "", "", { v: PASS, f: `=IF(SUMPRODUCT(--(${rg}>0.000001))=0,"${PASS}","${L("不一致")} "&SUMPRODUCT(--(${rg}>0.000001)))` }, L("Excel 打開時用公式重算 IRR，跟網站算的（「IRR」最後一欄）比")]);
    }
    out.push({ key: "check", name: L("檢查"), rows: chk });
    // 欄位說明：每個表頭（英文代碼是 CSV 的表頭）、慣例、資料缺口、長表的項目代碼
    const items = new Map(); rows.forEach((o) => { if (!items.has(o.item_key)) items.set(o.item_key, { item: o.item, units: new Set() }); if (o.unit) items.get(o.item_key).units.add(o.unit); });
    out.push({ key: "dict", name: L("欄位說明"), rows: [[L("表頭"), L("英文代碼"), L("說明"), L("單位")]].concat(ACT_COLS.map((c) => [L(c[1]), c[0].toUpperCase(), c[2] ? L(c[2]) : "", c[3] ? L(c[3]) : ""]), [
      [L("空白"), "", L("空白代表文件沒有印出這個數字，沒有推估；文件寫明不收的費用寫 0"), ""],
      [L("比率"), "", L("比率以小數表示（7.5% → 0.075）；寬表顯示成百分比，格子裡的值仍是小數"), ""],
      [L("拆出來的列"), "", L("一格裡有好幾個數字的（依繳費年期、各幣別、免費次數與每次費用），主格子照舊一列（狀態「文字」或「數值」），拆出來的每個數字再一列，取得方式寫「由原文拆出」"), ""],
      [L("寬表"), "", L("保單年度或年齡在列、商品在欄；依繳費次數收費的商品只在長表；沒有逐年數字的商品不列。保險成本的單位是每月每萬元淨危險保額"), ""],
      [L("代表年齡"), "", L("保險商品銷售前程序作業準則附件二：利潤測試要做男女、最低與最高投保年齡及每 10 歲。投保年齡條款只寫上限的，最低用保險成本表的第一個年齡"), ""],
      [L("IRR"), "", L("保費在保單年度年初繳（月繳在月初），解約金是該保單年度年末的值；IRR 只計已繳保費與解約金，不含撥回、部分提領；各家範例的年齡、性別、保費不同，只能並列，不能直接說誰好；說明書未印出逐年繳費金額的不算"), ""],
      [L("資料缺口"), "", L("保費費用寫成區間（例如 0–2.5%）的是依保費金額分級，級距沒有擷取，只有上下限；「目標 55%→0%（6 年）」只印頭尾，中間年度沒有擷取；身故保證費用只有部分商品有完整年齡表，其他只有一個年齡；保單維護費的免收門檻原文沒寫幣別與比的是什麼，數值幣別、計費基礎留空。需要時請看條款"), ""],
      [L("取得方式"), "", L("文件擷取＝程式從條款、說明書、成本分析擷取；AI 讀條款＝AI 整理、引用的原文已由程式查證在條款裡；網站對資料的人工更正沒有逐格標示"), ""],
      ...(RD && RD._meta && out.some((s) => s.key === "rates") ? [[L("宣告利率歷史"), "", L("各公司官網宣告利率頁的每月值（{d} 抓取），用商品名稱對到官網的商品；官網沒有的月份空白", { d: String(RD._meta.built || "").slice(0, 10) }), ""]] : []),
      ...(opts.cv && opts.cv._meta ? (() => { const m = opts.cv._meta, nm = (ids) => table.products.filter((p) => ids.includes(p.id)).map((p) => V(p.name)), a = nm(m.excluded || []), b = nm(m.ambiguous || []);
        return [[L("觀測站解約金例表"), "", L("保單價值準備金與解約金照觀測站印的；繳費年期、保險期間、期滿方式、含不含生存金放「方案」，保額放「範例條件」。幣別待確認的 {a} 張、同一條件印了兩種數字的 {b} 張先不列", { a: (m.excluded || []).length, b: (m.ambiguous || []).length })
          + (a.length || b.length ? L("（這張表上：{x}）", { x: a.concat(b).join("、") }) : ""), ""]]; })() : []),
      [L("資料日期"), "", asOf, ""], ...(opts.exported_at ? [[L("匯出時間"), "", opts.exported_at, ""]] : []),
    ], [...items].map(([k, x]) => [x.item, k, L("長表的項目"), [...x.units].join("、")])) });
    // 封面（F170 B1）：第一張；工作表目錄點了跳到那張
    const DESC = { list: "一張商品一列：險種代號、幣別、繳費年期、投保年齡、備查日、銷售狀態、條款連結", long: "一列一個數字：每個項目、年度、年齡、性別、方案各一列，附出處與頁碼；要篩選或樞紐分析用這張",
      surrender_schedule: "解約費率：保單年度在列、商品在欄", account_fee: "帳戶管理費：保單年度在列、商品在欄", coi: "保險成本：年齡在列、商品 × 男女在欄（每月每萬元淨危險保額）",
      rep: "最低、最高投保年齡與每 10 歲的保險成本（利潤測試的代表年齡）", rates: "官網每月宣告利率：年月在列、商品在欄", irr: "用說明書範例算的 IRR（Excel 公式）", cf: "IRR 的逐期現金流", check: "自動檢查：列數、費用比率範圍、保險成本隨年齡遞增、IRR 公式", dict: "每個表頭的說明、英文代碼與單位；長表的項目代碼" };
    const cover = [[L("類別"), L("項目"), L("內容")], [L("這份檔案"), L("資料日期"), asOf], ...(opts.exported_at ? [[L("這份檔案"), L("匯出時間"), opts.exported_at]] : []), [L("這份檔案"), L("商品數"), table.products.length],
      [L("這份檔案"), L("資料來源"), L("各公司的保單條款、商品說明書、保險商品成本分析，保險業公開資訊觀測站，各公司官網")],
      ...out.map((s) => [L("工作表"), { v: s.name, sheet: s.name }, L(DESC[s.key] || "")]),
      [L("慣例"), L("保險年齡"), L("台灣壽險條款多依示範條款：投保時的足歲，零數超過六個月加一歲，之後每過一個保單年度加一歲；各商品以條款為準")],
      [L("慣例"), L("比率"), L("小數（7.5% → 0.075）；寬表顯示成百分比，值仍是小數")], [L("慣例"), L("金額"), L("原幣，幣別在「數值幣別」")],
      [L("慣例"), L("保險成本"), L("每月每萬元淨危險保額，依保險年齡與性別")], [L("慣例"), L("空白"), L("文件沒有印出這個數字，沒有推估；文件寫明不收的費用寫 0")],
      [L("慣例"), L("IRR"), L("保費年初繳、解約金年末值；只計已繳保費與解約金")],
      [L("聲明"), L("使用前"), L("資料取自各公司公開的文件，由程式擷取整理；放進定價或利潤測試模型前，請用「長表」的出處文件、頁碼、連結核對原文")]];
    out.unshift({ key: "cover", name: L("封面"), rows: cover });
    const w = (v) => [...String(v == null ? "" : typeof v === "object" ? v.v : v)].reduce((a, ch) => a + (ch.charCodeAt(0) > 0x2e7f ? 2.1 : 1.1), 0);
    const fit = ({ key, ...sh }) => Object.assign(sh, sh.wide ? { cols: sh.rows[0].map((_, j) => (j ? 18 : 12)) }   // 寬表：表頭（商品名稱）自動換行，欄寬固定
      : { nowrap: !["dict", "cover"].includes(key), cols: sh.rows[0].map((_, j) => Math.min((key === "dict" && j === 2) || (key === "cover" && j === 2) ? 80 : 40, Math.max(sh.rows[0].length > 30 ? 8 : 10, ...sh.rows.slice(0, 500).map((r) => w(r[j]) + 2)))) });   // 欄寬照內容（前 500 列），預覽與檔案一樣
    return out.map(fit);
  }

  // 觀測站的分頁名稱；第 1 頁的附件（成本分析、紅利公式）另外寫名稱
  const REG_TABS = { 1: "基本資訊", 2: "承保範圍與不保事項", 3: "保單紅利", 5: "保單價值準備金與解約金", 6: "職業拒保", 7: "預定附加費用率", 8: "理賠申請" };
  const REG_FILES = { par_surrender_ratio: "保險商品成本分析", cv_ratio: "保險商品成本分析", payback_year: "保險商品成本分析", loss_y1: "保險商品成本分析",
    predetermined_rate: "保單紅利之計算公式", par_style: "保單紅利之計算公式", par_distribution_ratio: "保單紅利之計算公式" };
  const DOC_NAMES = { clause: "保單條款", prospectus: "商品說明書", cost: "保險商品成本分析", registry: "保險業公開資訊觀測站" };
  /** 文件封面上的商品全名：沒寫公司的補上公司 */
  const docTitle = (p) => { const n = p.full_name || p.name, co = p.company === "cardif" ? "法商法國巴黎人壽" : p.company_name; return n.includes(p.company === "cardif" ? "巴黎人壽" : co) ? n : co + n; };
  /** 資料來源清單（PDF 附錄）：表上有值的格子用到的每一份文件，一份一筆，依商品、文件種類排。rows 不給就是整張表。
   *  → [{ product, doc, title 商品全名, name 文件種類, parts 觀測站的分頁, filing 文號, date, pages, url }]；不是文件的來源（銀行上架清單、官網宣告利率、模擬）只有 name */
  function sourceDocs(table, rows) {
    const list = rows || table.groups.flatMap((g) => g.rows), order = ["clause", "prospectus", "cost", "registry"], out = [];
    for (const p of table.products) {
      const docs = new Map();
      for (const r of list) {
        const c = r.cells[p.id]; if (!c || c.missing || c.na) continue;
        const s = c.source, doc = DOC_NAMES[s.doc] ? s.doc : null, name = doc ? DOC_NAMES[doc] : s.label, k = doc || name;
        if (!docs.has(k)) docs.set(k, { product: p.id, doc, title: doc ? docTitle(p) : null, name, parts: [], filing: null, date: null, pages: [], url: null });
        const d = docs.get(k), sec = doc === "registry" ? +((s.url || "").match(/life5-1-(\d)/) || [0, 1])[1] : 0, part = sec && ((sec === 1 && REG_FILES[r.key]) || REG_TABS[sec]);
        if (part && !d.parts.includes(part)) d.parts.push(part);
        if (s.page && !d.pages.includes(s.page)) d.pages.push(s.page);
        if (r.key === "banks" && !doc) d.banks = c.value;
        d.filing = d.filing || s.filing || null; d.date = d.date || s.as_of || null; d.url = d.url || (s.url ? s.url.replace(/#.*$/, "") : null);
      }
      const rank = (d) => (d.doc ? order.indexOf(d.doc) : order.length);
      out.push(...[...docs.values()].sort((a, b) => rank(a) - rank(b)).map((d) => Object.assign(d, { pages: d.pages.sort((a, b) => a - b) })));
    }
    return out;
  }

  /** 給 agent 的精簡版：每列只有顯示文字與來源類別，模型看得懂、不會太長。 */
  function compact(table) {
    const none = (r) => table.products.every((p) => r.cells[p.id].missing || r.cells[p.id].na);   // 整列都沒有值：只列欄位名稱，不重複寫「條款未載明」
    return {
      kind: table.kind, as_of: table.as_of, base_id: table.base_id, similarity_rule: table.similarity_rule,
      rounding_mode: table.rounding_mode, rounding_rules: table.rounding_rules,
      products: table.products.map((p) => ({ id: p.id, company: p.company_name, name: p.name, is_self: p.is_self })),
      layer: table.layer_name || null, same_for_all: (table.hidden_same || []).map((r) => ({ field: r.label, value: r.display })),
      not_stated_for_all: table.groups.flatMap((g) => g.rows.filter(none).map((r) => r.label)),
      rows: table.groups.flatMap((g) => g.rows.filter((r) => !none(r)).map((r) => ({ group: g.label, field: r.label, differs: r.differs, best: r.best, worst: r.worst,
        values: Object.fromEntries(table.products.map((p) => { const c = r.cells[p.id], y = r.yearly && c.cells ? `（逐年：${c.cells.map((x) => x.display).join("、")}）` : ""; return [p.id, c.source.kind === "clause" ? c.display + y : `${c.display}（${c.source.kind_label}）`]; })) }))),
      differing_fields: table.differing_fields, formulas: table.formulas,
    };
  }

  /** 從一句話找公司代碼與險種（小助手與 agent 共用）。 */
  function findCompanies(text) {
    const s = String(text || ""), out = [];
    for (const [id, [name, al]] of Object.entries(COMPANIES)) if ([name].concat(al).some((a) => s.includes(a))) out.push(id);
    return out;
  }
  /** 一句話裡有沒有公司、險種、幣別以外的挑選條件（不收費用的、成數最高的、保本的）：規則與 similar_products 都不看這些，要用欄位篩（js/assistant.js、api/_agent/operate.js 共用）。 */
  // 2026-12-15 加：「可以借到九成」「有現金給付」「六年期」，以及「X 的 Y 裡面，Z 的拉出來」這種句型（裡面後面還有「…的」就是在挑）
  const COND = /不(收|用|扣|會扣|要收)|免(收|費)|最(高|低|多|少|久|長|短|晚|早|便宜|划算)|(有|含|帶).{0,8}(保證|保本|加值|生存金|豁免|提前給付|給付|現金|還本|紅利|機制|功能|保險金)|(超過|至少|以上|以下|不到|低於|高於|大於|小於|多於|少於)|保本|保證的|(可以|可|能)[^，。,]{0,8}(借|領|提領|轉換|給付)|[\d一二三四五六七八九十兩]+\s*(年期|成)|躉繳|(裡面?|之中|當中|其中)[，,]?[^。]{1,20}的(拉|比|開|列|挑|找|放|留)/;
  const hasCondition = (text) => COND.test(String(text || "").replace(/保本年|最低(保費|保額|身故保證|.{0,2}保證)$/g, ""));
  function findLine(text) {
    const s = String(text || "");
    for (const [id, al] of Object.entries(LINE_ALIASES)) if (al.some((a) => s.includes(a))) return id;
    return null;
  }

  root.CompareCore = {
    MAX, MIN, YEARS, MISSING_TEXT, KINDS, COMPANIES, LINES, ROUNDING, FORMULAS, FORMULA_LABEL, LAYERS, RETIRED, NA_TEXT, DEFAULT_CRITERIA, DEFAULT_FUND_CRITERIA, FUNDS, FUND_TYPES, CRIT_LABEL, FUND_KINDS, FUND_KIND_NAME, FUND_MAX, FUND_GROUPS_REAL,
    curClass, round, coName, productCodes, NEW_DAYS, freshness, payoutSide, surrenderSchedule, layerOf, invKind, premiumStructure, groupsFor, subCell, build, coiWho, coiLabel, buildFunds, fundLinks, policyFunds, buildPolicyFunds, crossFunds, buildCrossFunds, similar, similarFunds, ruleDescribe, matches, attrList, ATTR_KEYS: ATTRS.map((a) => ({ key: a.key, label: a.label })), sameAs, withExtra,
    exportSheets, pickRows, sourceDocs, compact, findCompanies, findLine, hasCondition,
    ACT_COLS, actuarialRows, actuarialSheets, actuarialCSV, payMode, illustrationIRR,   // 精算用匯出（F149–F151）
    fmtNum: (v, metric, ctx, unit) => numCell(v, metric, ctx, unit, null).display,   // 草案欄（js/position-drafts.js）跟原版欄同一套取位
  };
})(typeof window !== "undefined" ? window : globalThis);
