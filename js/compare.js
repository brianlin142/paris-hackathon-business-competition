/* js/compare.js — 比較表頁 #compare（F59–F72）。資料只經 window.API（compareTable、fundsTable、similarProducts、compareCatalog、compareExport），
 * 數字由 js/compare-core.js 產生（F58），這裡只畫畫面。
 *   網址：#compare?ids=P1,P2&wb=<工作台編號>&tab=ins|funds|dev&diff=1（wb：這張表是用哪一次工作台的條件做的，js/workbench.js 的 R.workbenchSaved；
 *         舊連結的 rule=、cat= 不再使用，會被忽略）
 *   欄頭商品名稱：滑鼠移上去（或鍵盤聚焦）出現「開啟條款原文」「尋找相似商品」（F72，js/workbench.js）；規格定位算得了的商品多一個「查看規格定位」（F131，R.positionStart）
 *   列照險種動態出現（F76，js/compare-core.js）：共通層＋專屬層，混險種時是共通層＋資金效率與風險；有 subs 的列可以展開（逐年、說明書範例的情境與年度）
 *   頁名「規格定位」（使用者 2026-12-15）；分頁：競品比較（比較表）、投資標的（模擬資料，停用 F113：SHOW_FUNDS 關掉，tab=funds 回到比較表）、商品開發（js/position.js 的規格定位，R.positionView）
 *   投資型比較表最下面的「投資標的」組（F111），「建立此產品投資標的比較表」開標的比較視窗（F112，openFunds，#cxFx）
 *   法巴欄固定在欄位名稱右邊；點格子開側邊面板（來源、頁碼、計算公式、原文）；字體四段與投影；匯出先勾欄位，再選 Excel／PDF（A3 橫式列印）（F92）；Excel 先預覽再下載（R.previewXLSX）
 *   介面不放說明文字（使用者 2026-12-11）：來源、取位、公式都在點了才開的面板與匯出檔裡。
 * 原版＋草案（F127）：ids 有 draft:<草案 id> 時用 API.compareDraftTable，草案從這台瀏覽器讀（js/position.js 的 R.positionDrafts）；原版最左、草案欄淺黃、改過的格子深黃粗體；
 *   草案欄沒有條款原文，欄頭是「在規格定位開啟」；「加入」選單另有「我的草案」一區（只列同一個原版的）。草案不進商品資料庫與任何市場計算。
 * 小助手（js/assistant.js）經 R.compareCtl 操作這一頁。 */
(function () {
  const R = window.R, API = window.API, esc = R.esc;
  const t = (s, vars) => window.I18N.t(s, vars);
  const CC = window.CompareCore, DR = window.DecimalRules;
  const SHOW_FUNDS = false;   // 投資標的 16 檔都是模擬資料，比較表不放模擬數據（F76）；分頁停用（F113）：真實標的改在比較表的「投資標的」組與視窗（F111、F112），不再打開
  const curLang = () => (window.I18N && window.I18N.lang === "en" ? "en" : "zh");
  const FS_KEY = "radar-font-v1", ROUND_KEY = "radar-compare-rounding-v1";
  const FS = ["s", "m", "l", "xl"], FS_NAME = { s: "小", m: "中", l: "大", xl: "投影" };
  const RMODES = ["company", "unified"];
  const readRoundingMode = () => { try { const v = localStorage.getItem(ROUND_KEY); return RMODES.includes(v) ? v : "company"; } catch (e) { return "company"; } };
  const writeRoundingMode = (m) => { try { localStorage.setItem(ROUND_KEY, m); } catch (e) { /* 無痕模式 */ } };
  // 保險成本那一列的年齡、性別（F135）：{ age, sex: "m"｜"f" }，預設 45 歲男
  const COI_KEY = "radar-compare-coi-v1";
  const readCoi = () => { try { return window.CompareCore.coiWho(JSON.parse(localStorage.getItem(COI_KEY) || "null")); } catch (e) { return { age: 45, sex: "m" }; } };

  // ================= 字體（全站，F63） =================
  R.fontSize = () => { try { const v = localStorage.getItem(FS_KEY); return FS.includes(v) ? v : "m"; } catch (e) { return "m"; } };
  R.setFontSize = (v) => {
    if (!FS.includes(v)) return;
    try { localStorage.setItem(FS_KEY, v); } catch (e) { /* 無痕模式 */ }
    document.documentElement.dataset.fs = v;
    document.querySelectorAll("[data-fs-set]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.fsSet === v)));
  };
  document.documentElement.dataset.fs = R.fontSize();

  // ================= 頁面狀態 =================
  const st = { tab: "ins", ids: [], wb: null, diff: false, blank: false, roundingMode: readRoundingMode(), coi: readCoi(), open: {}, chipsOpen: false, table: null, print: null, expOff: null, catalog: null, xf: null };   // xf：跨商品比較中的標的（F137）
  const hashOf = (o = {}) => {
    const q = new URLSearchParams();
    const tab = o.tab || st.tab, ids = o.ids || st.ids;
    if (tab !== "ins") q.set("tab", tab);
    if (ids && ids.length) q.set("ids", ids.join(","));
    if ((o.blank === undefined ? st.blank : o.blank) && tab !== "funds" && (ids || []).length < CC.MIN) q.set("new", "1");   // 空白畫面從頭挑：不自動帶同類商品
    const wb = o.wb === undefined ? (tab === st.tab ? st.wb : null) : o.wb;
    if (wb && ids && ids.length) q.set("wb", wb);
    if ((o.diff === undefined ? st.diff : o.diff)) q.set("diff", "1");
    if (!Object.keys(o).length && tab === "ins" && st.xf) q.set("xf", st.xf);   // 跨商品標的比較開著（F137）：只在原地改網址時帶，換頁不帶
    const s = q.toString().replace(/%2C/g, ",").replace(/%3A/g, ":");
    return "#compare" + (s ? "?" + s : "");
  };
  // 換網址；網址沒變（不會觸發 hashchange、不會重畫）時直接通知在等的小助手，免得它空等
  const nav = (h) => { if (location.hash === h && R.current() === "compare" && !st.loading && st.table) { flushReady(true); return; } location.hash = h.slice(1); };
  const go = (o) => nav(hashOf(o));
  const replaceUrl = () => { try { history.replaceState(null, "", hashOf()); } catch (e) { /* 舊瀏覽器 */ } };

  const catalog = async () => st.catalog || (st.catalog = (await API.compareCatalog()).data);
  // ---------- 草案欄（F127） ----------
  const PD = () => window.PositionDrafts, DKEY = "radar-position-drafts-v1";
  const isDraftId = (id) => String(id).startsWith("draft:");
  const draftLib = () => { if (R.positionDrafts) return R.positionDrafts(); let raw = null; try { raw = localStorage.getItem(DKEY); } catch (e) { /* 無痕模式 */ } return PD().parse(raw); };
  const draftName = (d) => (!d ? t("草案") : PD().isDefault(d) ? t("草案{x}", { x: d.letter }) : d.name);
  const draftOf = (id) => draftLib().drafts.find((d) => PD().DRAFT_ID + d.id === id) || null;
  // 格子裡的資料文字：英文模式查資料字典（I18N.d），但「全球」「台灣」這類短字在字典裡是公司名，先用這裡的意思；
  // 畫面上包 data-i18n-skip，避免全站自動翻譯又換一次
  const VALUE_EN = { 全球: "Global", 台灣: "Taiwan", 美國: "US", 歐洲: "Europe", 亞洲: "Asia", 股票: "Equity", 債券: "Bond", 平衡: "Balanced", 貨幣: "Money market",
    共同基金: "Mutual fund", 代操帳戶: "Managed account", 貨幣帳戶: "Money market account", 有: "Yes", 無: "None", 不收: "None", 銷售中: "On sale", 停售: "Discontinued" };
  const CUR_EN = { 元: "TWD", 美元: "USD", 歐元: "EUR", 英鎊: "GBP", 加幣: "CAD", 澳幣: "AUD", 紐幣: "NZD", 港幣: "HKD", 日圓: "JPY", 人民幣: "CNY", 南非幣: "ZAR" };
  const tv = (x) => {
    const v = String(x == null ? "" : x);
    if (!window.I18N || window.I18N.lang !== "en") return v;
    if (VALUE_EN[v]) return VALUE_EN[v];
    let m = v.match(/^第 (\d+) 年起$/); if (m) return `From year ${m[1]}`;
    if (v === "10 年內未達") return "Not within 10 years";
    m = v.match(/^第 (\d+) 年$/); if (m) return `Year ${m[1]}`;
    m = v.match(/^([\d.]+) 年$/); if (m) return `${m[1]} yrs`;
    m = v.match(/^([\d.]+) (\S+?)(?:（(?:前 (\d+) 年)?、?(達標免收)?）)?$/);   // 後收定額（F70）：「3 美元（達標免收）」
    if (m && CUR_EN[m[2]]) return `${CUR_EN[m[2]]} ${m[1]}${m[3] || m[4] ? ` (${[m[3] && `first ${m[3]} yrs`, m[4] && "waived above threshold"].filter(Boolean).join(", ")})` : ""}`;
    const d = window.I18N.d(v); if (d !== v) return d;
    const e = (window.I18N_CELLS || []).reduce((x, [re, to]) => x.replace(re, to), v);   // 片語對照（F76）：有一段翻不出來就整句維持原文
    return /[\u4e00-\u9fff]/.test(e) ? v : e.replace(/ {2,}/g, " ").trim();
  };
  R.cellText = tv;   // 相似商品工作台的勾選項目也用同一份對照（F72）
  const val = (x) => `<span class="cx-v" data-i18n-skip>${esc(tv(x))}</span>`;
  // 全委帳戶清單（側邊面板，2026-12-18）：依代操機構分組，帳戶名拿掉公司名與「(委託…運用操作)」（組名已經寫了），
  // 撥回方式（月撥現、轉投入、累積…）放右邊的標籤；完整原名在滑鼠移上去時看得到。英文模式有整句翻譯的用翻譯、不拆
  const PAY_TAG = /(?:[-－─]\s*(月撥現|季撥現|雙週撥現|轉投入|累積)|[(（](新?現金撥回|再投入|累積)[)）])$/;
  const mgrName = (m) => String(m || "").replace(/證券投資信託股份有限公司$|投資信託股份有限公司$/, "投信").replace(/證券投資顧問股份有限公司$/, "投顧");
  function acctParts(full) {
    const en = window.I18N && window.I18N.lang === "en", d = tv(full);
    if (en) return { name: d, tag: "" };
    let n = String(full), tag = "";
    const m = n.match(PAY_TAG); if (m) { tag = m[1] || m[2]; n = n.slice(0, m.index); }
    n = n.replace(/^[^\s()（）\-－]{2,8}?人壽(?=.)/, "").replace(/[(（]委託[^()（）]*?運用操作[)）]/, "").trim();
    const k = n.match(/^委託[^\-－─]{1,16}[\-－─](.+)$/); if (k) n = k[1].trim();
    return { name: n || String(full), tag };
  }
  function acctList(rows) {
    const groups = new Map();
    for (const [full, mgr] of rows) { const g = mgrName(mgr) || "—"; (groups.get(g) || groups.set(g, []).get(g)).push(full); }
    const list = [...groups].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], "zh-Hant"));
    // 同一個帳戶的撥回版、轉投入版併成一列，標籤並排；組名後面的數字照帳戶個數算（跟格子的「N 個」一樣）
    const rowsOf = (xs) => { const m = new Map(); for (const full of xs) { const a = acctParts(full), r = m.get(a.name) || m.set(a.name, { name: a.name, tags: [], full: [] }).get(a.name); if (a.tag && !r.tags.includes(a.tag)) r.tags.push(a.tag); r.full.push(tv(full)); } return [...m.values()]; };
    return `<section class="cx-acct" data-i18n-skip>${list.map(([g, xs]) => `<div class="cx-acct-g"><h4>${esc(tv(g))}<span class="cx-acct-n">（${xs.length}）</span></h4><ul>${rowsOf(xs).map((r) =>
      `<li title="${esc(r.full.join("\n"))}"><span>${esc(r.name)}</span>${r.tags.length ? `<span class="cx-acct-tags">${r.tags.map((x) => `<span class="cx-acct-tag">${esc(t(x))}</span>`).join("")}</span>` : ""}</li>`).join("")}</ul></div>`).join("")}</section>`;
  }
  // 「新上市」標記（F143）：備查日在 90 天內（CompareCore.freshness）；滑鼠移上去看備查日與天數。商品資料庫用同一個樣式（js/pages.js）
  const freshTag = (f) => (f ? `<span class="cx-new" tabindex="0" data-info="${esc(t("備查日 {d}（{n} 天前）", { d: f.date, n: f.days }))}">${t("新上市")}</span>` : "");
  const fmtTag = (k) => (k === "mock" ? `<span class="cx-tag">${t("模擬")}</span>` : k === "assumption" ? `<span class="cx-tag">${t("假設")}</span>` : "");
  const srcLabel = (s) => {
    if (!s) return "";
    if (curLang() !== "en") return s;
    const parts = s.split(/(?=（有分級)/);
    const head = parts[0], tail = parts.slice(1).map((x) => t(x)).join("");
    let m = head.match(/^(.+?)商品條款$/); if (m) return `${window.I18N.d(m[1])} policy terms${tail}`;
    m = head.match(/^(.+?)官網宣告利率$/); if (m) return `${window.I18N.d(m[1])} official declared rate${tail}`;
    m = head.match(/^(.+?)(?:官網|網站)的商品 DM$/); if (m) return `Product brochure on the ${window.I18N.d(m[1])} website`;
    m = head.match(/^(.+?)官網(商品頁|保險商品頁|資金停泊帳戶宣告利率|各年度分紅宣告|保單紅利說明)$/); if (m) return `${window.I18N.d(m[1])} official website: ${{ 商品頁: "product page", 保險商品頁: "insurance product page", 資金停泊帳戶宣告利率: "cash account declared rates", 各年度分紅宣告: "dividend declarations", 保單紅利說明: "policy dividend notes" }[m[2]]}`;
    m = head.match(/^(.+?)(?:投資標的平台|投資標的專區|投資型保險專區)(（MoneyDJ）)?$/); if (m) return `${window.I18N.d(m[1])} investment options platform${m[2] ? " (MoneyDJ)" : ""}`;   // 全委帳戶近況（F146）
    return t(head) + tail;
  };
  const simText = (s) => (curLang() === "en" && window.I18N ? window.I18N.d(s) : s);

  // ================= 路由 =================
  R.ROUTES.compare = (v) => {
    exitProjection(true);
    const q = (k) => R.param(k);
    st.tab = ["ins", "funds", "dev"].includes(q("tab")) && (q("tab") !== "funds" || SHOW_FUNDS) ? q("tab") : "ins";
    st.ids = (q("ids") || "").split(",").map((s) => s.trim()).filter((s) => s && (SHOW_FUNDS || !/^T\d+$/.test(s)));   // 舊的標的連結：當作沒有指定商品
    // 舊連結、存起來的工作台帶到已移出的商品（已下架、不收錄、已停售，F157）：拿掉再開，不讓整張表載入失敗
    const RD = window.REAL_DATA || {}, gone = new Set([].concat(RD.retired || [], RD.dropped || []).map((p) => p.id)), off = st.ids.filter((id) => gone.has(id));
    if (off.length) { R.toast(t("{n} 張商品已停售或不再收錄，已從比較表拿掉", { n: off.length })); location.replace(hashOf({ tab: st.tab, ids: st.ids.filter((id) => !gone.has(id)), wb: q("wb") || null, diff: q("diff") === "1", blank: q("new") === "1" })); return; }
    st.wb = q("wb") || null;
    st.diff = q("diff") === "1";
    st.xf = st.tab === "ins" && q("xf") ? q("xf") : null;
    st.blank = q("new") === "1" && st.tab !== "funds" && st.ids.length < CC.MIN;
    if (st.blank && st.tab === "ins") { st.table = null; st.diff = false; return draw(v); }
    if (st.tab === "ins" && st.ids.length < 2) return defaultPick(v);
    if (st.tab === "funds" && st.ids.length < 2) { location.replace(hashOf({ tab: "funds", ids: ["T01", "T02", "T06", "T09", "T10", "T14"] })); return; }
    draw(v);
  };

  // 沒有指定商品：以法巴一張投資型商品為基準，挑同險種、同細類、同幣別的
  async function defaultPick(v) {
    v.innerHTML = window.UI.loadingHTML();
    try {
      const cat = await catalog(), sameLine = cat.products.filter((p) => p.is_self && p.line === "inv");
      const base = (sameLine.find((p) => /變額年金/.test(p.sub || "")) || sameLine[0] || cat.products.find((p) => p.is_self) || {}).id || null;
      const sim = (await API.similarProducts({ base, limit: 8 })).data;
      if (sim.ids.length < 2) { v.innerHTML = `<div class="empty">${t("沒有符合的商品")}</div>`; return; }
      location.replace(hashOf({ ids: sim.ids, wb: null }));
    } catch (e) { v.innerHTML = window.UI.errorHTML(e); }
  }

  // ================= 畫面骨架 =================
  const TABS = [["ins", "競品比較"], ["funds", "投資標的"], ["dev", "商品開發"]].filter(([k]) => k !== "funds" || SHOW_FUNDS);
  function draw(v) {
    v.classList.add("view-cx");
    // 頁名跟著分頁：競品比較「商品比較表」、商品開發「規格定位」（使用者 2026-12-20，F171）
    v.innerHTML = `<div class="ph cx-ph"><h1>${t(st.tab === "dev" ? "規格定位" : st.tab === "funds" ? "投資標的比較表" : "商品比較表")}</h1>
        <div class="seg seg-lg cx-tabs" role="tablist">${TABS.map(([k, l]) => `<button type="button" role="tab" data-tab="${k}" aria-selected="${st.tab === k}" aria-pressed="${st.tab === k}">${t(l)}</button>`).join("")}</div></div>
      <section class="cx-panel" id="cxPanel"></section>`;
    v.querySelectorAll("[data-tab]").forEach((b) => (b.onclick = () => {
      const tab = b.dataset.tab; if (tab === st.tab) return;
      if (tab === "funds") go({ tab, ids: [] });
      else go({ tab, ids: st.tab === "funds" ? [] : st.ids });
    }));
    const panel = v.querySelector("#cxPanel");
    if (st.tab === "dev") return drawDev(v, panel);
    if (st.blank) return drawBlank(v, panel);
    panel.innerHTML = `<div class="cx-pick" id="cxPick"></div>
      <div class="cx-bar">
        <div class="cx-bar-r">
          <label class="switch cx-sw"><input type="checkbox" id="cxDiff" ${st.diff ? "checked" : ""}><span class="switch-ui"></span>${t("只顯示差異")}</label>
          <div class="seg cx-fs" role="group" aria-label="${t("字體大小")}">${FS.slice(0, 3).map((k) => `<button type="button" data-fs-set="${k}" aria-pressed="${R.fontSize() === k}">${t(FS_NAME[k])}</button>`).join("")}</div>
          <button class="btn" type="button" id="cxProj">${ICON.proj}${t("投影")}</button>
          <button class="btn" type="button" id="cxExp" aria-haspopup="dialog">${ICON.down}${t("匯出")}</button>
          <button class="btn icon-btn ghost" type="button" id="cxInfo" aria-label="${t("取位與來源")}" title="${t("取位與來源")}">${ICON.info}</button>
        </div></div>
      <div class="cx-wrap" id="cxWrap">${window.UI.loadingHTML()}</div>`;
    bindBar(v);
    drawPick(v);
    loadTable(v);
  }

  // 空白畫面：中間一個搜尋框，挑滿 2 張就出比較表。一鍵清空改回商品資料庫後，只有 #compare?new=1 的舊連結會到這裡
  async function drawBlank(v, panel) {
    const left = CC.MIN - st.ids.length;
    panel.innerHTML = `${st.ids.length ? `<div class="cx-pick" id="cxPick"></div>` : ""}
      <div class="cx-blank"><h2>${t(st.ids.length ? "再選 {n} 張就能比較" : "選 {n} 張以上商品開始比較", { n: left })}</h2>
        <div class="cx-blank-s"><input type="search" placeholder="${t("搜尋公司、商品名稱或代碼")}" aria-label="${t("搜尋")}"><div class="cx-add-list" role="listbox"></div></div></div>`;
    st.loading = false; flushReady(true);
    drawPick(v);
    let cat; try { cat = await catalog(); } catch (e) { panel.querySelector(".cx-add-list").innerHTML = window.UI.errorHTML(e); return; }
    if (!panel.isConnected) return;
    const inp = panel.querySelector(".cx-blank input");
    bindSearch(inp, panel.querySelector(".cx-blank .cx-add-list"), cat.products)();
    inp.focus({ preventScroll: true });
  }

  // 一鍵清空：比較表和商品資料庫的勾選一起清，回商品資料庫；提示上的「復原」回到原本那張表
  function clearAll() {
    const back = location.hash, n = st.ids.length, picks = R.comparePicks ? R.comparePicks.clear() : [];
    location.hash = "#products";   // 回商品資料庫重挑（使用者 2026-12-12 要求）
    R.toast(t("已清空 {n} 張商品", { n }), { label: t("復原"), fn: () => { if (R.comparePicks) R.comparePicks.restore(picks); location.hash = back.slice(1); } });
  }

  const ICON = {
    doc: `<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 1.8h5.2L12.5 5v9.2H4z M9 1.8V5h3.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>`,
    proj: `<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 3h12v8H2zM8 11v3M5 14h6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>`,
    down: `<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2v8M4.5 6.5 8 10l3.5-3.5M3 13h10" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    info: `<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><circle cx="9" cy="9" r="7" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M9 8v5M9 5.2v.1" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>`,
    pos: `<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.2" fill="none" stroke="currentColor" stroke-width="1.5"/><circle cx="8" cy="8" r="1.6" fill="currentColor"/><path d="M8 1v2.2M8 12.8V15M1 8h2.2M12.8 8H15" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>`,
    find: `<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="m10.5 10.5 3.5 3.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>`,
    x: `<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 3l6 6M9 3l-6 6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>`,
    plus: `<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M7 2v10M2 7h10" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>`,
    caret: `<svg class="cx-caret" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M4.5 2.5 8 6l-3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  };

  function bindBar(v) {
    v.querySelector("#cxDiff").onchange = (e) => setDiff(e.target.checked);
    v.querySelectorAll("[data-fs-set]").forEach((b) => (b.onclick = () => { R.setFontSize(b.dataset.fsSet); }));
    v.querySelector("#cxProj").onclick = () => enterProjection();
    v.querySelector("#cxExp").onclick = () => openExport();
    v.querySelector("#cxInfo").onclick = () => openInfo();
  }

  // ---------- 挑商品：已選的 chip（可移除）＋加入（搜尋） ----------
  const CHIPS_MAX = 3;
  async function drawPick(v) {
    const box = v.querySelector("#cxPick"); if (!box) return;
    let cat; try { cat = await catalog(); } catch (e) { box.innerHTML = ""; return; }
    const list = st.tab === "funds" ? cat.funds.map((f) => ({ id: f.id, name: f.name, company_name: f.type_name, is_self: false })) : cat.products;
    const byId = new Map(list.map((x) => [x.id, x]));
    // 草案（F127）：chip 寫草案名稱；「加入」選單的「我的草案」只列跟表上原版同一個原版、還沒放上表的
    const hasDraft = st.ids.some(isDraftId), origin = hasDraft ? (st.table && st.table.drafts && st.table.drafts.base_id) || st.ids.find((id) => !isDraftId(id)) : null;
    for (const id of st.ids.filter(isDraftId)) { const d = draftOf(id); byId.set(id, { id, name: "", company_name: draftName(d), is_draft: true }); }
    const mine = hasDraft ? draftLib().drafts.filter((d) => d.base_id === origin && !st.ids.includes(PD().DRAFT_ID + d.id)).sort((a, b) => PD().indexOf(a.letter) - PD().indexOf(b.letter)).map((d) => ({ id: PD().DRAFT_ID + d.id, name: draftName(d) })) : null;
    const canRm = st.blank || st.ids.length > CC.MIN, canAdd = !st.blank && st.ids.length < CC.MAX;
    const more = st.ids.length - CHIPS_MAX;   // 超過 3 張就收起來，按「⋯」展開
    if (more <= 0) st.chipsOpen = false;
    const own = (id) => (byId.get(id) || {}).is_self, shown = hasDraft ? [origin].concat(st.ids.filter(isDraftId), st.ids.filter((id) => id !== origin && !isDraftId(id))).filter(Boolean) : st.ids.filter(own).concat(st.ids.filter((id) => !own(id)));   // 法巴排最前面，跟表格的欄一樣；有草案時原版最前面
    box.innerHTML = `<div class="cx-chips ${st.chipsOpen ? "" : "fold"}">${shown.map((id) => { const p = byId.get(id) || { id, name: id, company_name: "" };
      return `<span class="cx-chip ${p.is_self ? "self" : ""} ${p.is_draft ? "draft" : ""}"><b>${esc(t(p.company_name))}</b><span class="cx-chip-n" title="${esc(p.name)}">${esc(p.name)}</span>${canRm ? `<button type="button" data-rm="${esc(id)}" aria-label="${t("移除")} ${esc(p.name)}">${ICON.x}</button>` : ""}</span>`; }).join("")}
      ${more > 0 ? `<button class="btn cx-more" type="button" aria-expanded="${st.chipsOpen}"></button>` : ""}
      ${canAdd ? `<div class="cx-add"><button class="btn cx-add-b" type="button" aria-expanded="false">${ICON.plus}${t("加入")}</button>
        <div class="cx-add-pop" hidden><div class="cx-add-s">${st.tab === "funds" ? "" : `<button type="button" class="cx-add-q" aria-label="${t("回到商品資料庫搜尋")}" title="${t("回到商品資料庫搜尋")}">${ICON.find}</button>`}<input type="search" placeholder="${t(st.tab === "funds" ? "搜尋標的名稱" : "搜尋公司、商品名稱或代碼")}" aria-label="${t("搜尋")}"></div><div class="cx-add-list" role="listbox"></div></div></div>` : ""}</div>
      <div class="cx-pick-r"><span class="cx-count tnum">${st.ids.length}／${CC.MAX}</span>${st.tab === "ins" ? `<button class="btn btn-clear cx-clear" type="button" id="cxClear">${window.UI.clearIcon}${t("一鍵清空")}</button>` : ""}</div>`;
    const cb = box.querySelector("#cxClear"); if (cb) cb.onclick = clearAll;
    const mb = box.querySelector(".cx-more");
    if (mb) {
      const paint = () => {
        box.querySelector(".cx-chips").classList.toggle("fold", !st.chipsOpen);
        const l = st.chipsOpen ? t("收起") : t("展開其他 {n} 張商品", { n: more });
        mb.textContent = st.chipsOpen ? l : "⋯"; mb.title = l; mb.setAttribute("aria-label", l); mb.setAttribute("aria-expanded", String(st.chipsOpen));
      };
      mb.onclick = () => { st.chipsOpen = !st.chipsOpen; paint(); };
      paint();
    }
    box.querySelectorAll("[data-rm]").forEach((b) => (b.onclick = () => go({ ids: st.ids.filter((x) => x !== b.dataset.rm) })));
    const add = box.querySelector(".cx-add"); if (!add) return;
    const ab = add.querySelector(".cx-add-b"), pop = add.querySelector(".cx-add-pop"), inp = pop.querySelector("input"), lst = pop.querySelector(".cx-add-list");
    const draw = bindSearch(inp, lst, list, mine);
    ab.onclick = (e) => {
      e.stopPropagation(); pop.hidden = !pop.hidden; ab.setAttribute("aria-expanded", String(!pop.hidden));
      if (pop.hidden) return;
      // 靠右邊時往左移，留在畫面裡、不把整頁撐寬
      pop.style.left = `${Math.min(0, document.documentElement.clientWidth - 16 - Math.min(440, innerWidth * 0.86) - add.getBoundingClientRect().left)}px`;
      draw(); inp.focus();
    };
    inp.onkeydown = (e) => { if (e.key === "Escape") { e.stopPropagation(); pop.hidden = true; ab.focus(); } };
    // 放大鏡：回到商品資料庫的搜尋（2026-12-16 使用者要求）。表上的真實商品留在勾選清單裡（建立比較表會帶回來），打了字就當關鍵字
    const q = pop.querySelector(".cx-add-q");
    if (q) q.onclick = () => { if (R.comparePicks) R.comparePicks.restore(st.ids.filter((id) => !isDraftId(id))); if (R.productSearch) R.productSearch(inp.value.trim()); location.hash = "#products"; };
  }
  // 搜尋框＋結果清單（「加入」選單與清空後的畫面共用）：點一下就加進比較表；回傳重畫清單的函式
  function bindSearch(inp, lst, list, mine) {
    const base = list.find((x) => x.id === st.ids[0]) || {};
    const draw = () => {
      const k = inp.value.trim(), m = (s) => (k ? SEARCH.mark(s, k) : esc(s));   // 搜尋規則跟商品資料庫同一套（F87）；同分的，跟基準同險種的排前面
      const left = list.filter((x) => !st.ids.includes(x.id)).sort((a, b) => ((b.line === base.line) - (a.line === base.line)) || ((b.sub === base.sub) - (a.sub === base.sub)));
      const rows = SEARCH.rank(left, k, (x) => ({ id: x.id, name: x.name, co: x.company || x.company_name, co_name: x.company_name, line: x.line, cur: x.cur })).slice(0, 40);
      const ds = (mine || []).filter((x) => !k || x.name.toLowerCase().includes(k.toLowerCase()));   // 我的草案（F127）：跟真實商品分開一區
      lst.innerHTML = (ds.length ? `<div class="cx-add-h">${t("我的草案")}</div>${ds.map((x) => `<button type="button" role="option" data-add="${esc(x.id)}"><b>${m(x.name)}</b></button>`).join("")}<div class="cx-add-h">${t("商品")}</div>` : "")
        + (rows.length ? rows.map((x) => `<button type="button" role="option" data-add="${esc(x.id)}"><b>${m(x.company_name)}</b><span>${m(x.name)}</span></button>`).join("") : `<div class="cx-add-none">${t("沒有符合的項目")}</div>`);
      lst.querySelectorAll("[data-add]").forEach((b) => (b.onclick = () => go({ ids: st.ids.concat(b.dataset.add) })));
    };
    inp.oninput = () => { draw(); SEARCH.load(draw); };   // 商品代碼第一次用到才讀，讀好再畫一次（F86）
    inp.addEventListener("focus", () => SEARCH.load());
    return draw;
  }

  // 點外面就收起「加入」選單：只掛一次，不隨每次重畫累加
  document.addEventListener("click", (e) => {
    const b = document.querySelector(".cx-add"), pop = b && b.querySelector(".cx-add-pop");
    if (pop && !pop.hidden && !b.contains(e.target)) { pop.hidden = true; b.querySelector(".cx-add-b").setAttribute("aria-expanded", "false"); }
  });

  // ================= 比較表 =================
  let posIds = null;   // 規格定位的市場裡有的商品 id（js/position.js 的 cat 同一份來源）；讀不到就不顯示「查看規格定位」
  async function loadTable(v) {
    const wrap = v.querySelector("#cxWrap");
    st.loading = true;
    try {
      const w = st.wb && R.workbenchSaved ? R.workbenchSaved(st.wb) : null, rule = w ? { id: "wb", name: "相似條件", text: w.text } : null;   // 別人的連結或清掉瀏覽器資料時沒有紀錄：照樣開表，只是沒有 AI 讀條款那一組
      const extra = w && w.rows && w.rows.length ? { rows: w.rows } : null;
      const pm = st.tab === "ins" && !posIds ? API.positionMarket().then((m) => { posIds = new Set(m.data.series.flatMap((s) => s.record_ids)); }, () => {}) : null;   // 規格定位算得了的商品（欄頭「查看規格定位」），跟比較表一起讀
      const r = st.tab === "funds"
        ? await API.fundsTable(st.ids, { rule, roundingMode: st.roundingMode })
        : st.ids.some(isDraftId) ? await API.compareDraftTable(st.ids, Object.fromEntries(draftLib().drafts.map((d) => [d.id, d])), { rule, extra, roundingMode: st.roundingMode, coi: st.coi })
        : await API.compareTable(st.ids, { rule, extra, roundingMode: st.roundingMode, coi: st.coi });
      st.table = r.data;
      if (pm) await pm;
      if (!v.isConnected) return;
      drawTable(v);
      if (st.tab === "ins" && st.xf && !fx) openCross(null, st.xf.split(","));   // 網址帶跨商品比較（F137）：重新整理後重開
      if (st.tab === "ins") {
        if (st.ids.some(isDraftId)) drawPick(v);   // 「加入」選單的「我的草案」要等表上的原版確定
        quotes();   // 先把原文段落資料讀進來，點格子時不用等
        r.data.products.slice(0, 6).filter((p) => p.docs && p.docs.clause).forEach((p) => pdfHead(p.id, "clause", "low").catch(() => {}));   // 條款先在背後讀好（F78）
      }
    } catch (e) {
      wrap.innerHTML = window.UI.errorHTML(e);
      const b = wrap.querySelector("[data-retry]"); if (b) b.onclick = () => loadTable(v);
      st.loading = false; flushReady(false);
    }
  }
  async function setRoundingMode(mode) {
    const next = mode === "unified" ? "unified" : "company";
    if (st.roundingMode === next) return;
    st.roundingMode = next;
    writeRoundingMode(next);
    const v = document.getElementById("view");
    if (v && R.current() === "compare" && st.tab !== "dev") await loadTable(v);
  }

  const NONE = "_none", noValue = (r) => Object.values(r.cells).every((c) => (c.missing && !c.coi) || c.na);   // 保險成本選的年齡每張表都沒有：列留在原處，不收到最下面（F135）
  const SEC = (g) => "_sec:" + g.id;   // 自成一區的組（投資標的，F111）：預設收起來，點組名展開（使用者 2026-12-15）
  // 欄位名稱欄的寬度（單位 em，字級放大也適用）：最長的名稱＋留白，最少 12em。用全部的列算，切「只顯示差異」或展開時欄寬不會跳
  function labelEm(T) {
    const g = document.createElement("canvas").getContext("2d");
    g.font = `500 100px ${getComputedStyle(document.body).fontFamily}`;
    const w = T.groups.flatMap((x) => x.rows).map((r) => g.measureText(t(r.label)).width / 100 + (r.subs ? 1.4 : 0));   // 可展開的列前面有箭頭
    return Math.max(12, Math.max(0, ...w) + 3.8).toFixed(2);   // 3.8em＝左右內距＋約 2em 留白
  }

  // anchor：展開／收合的那一列的 key，重畫後讓它留在畫面上原本的位置（不然表格捲動會歸零、整個跳走）
  function drawTable(v, anchor) {
    const T = st.print || st.table, wrap = v.querySelector("#cxWrap"); if (!wrap) return;   // st.print：列印時只有勾選的欄位（F92）
    stopMotion();
    const old = wrap.querySelector("#cxTable"), keep = old && { top: old.scrollTop, left: old.scrollLeft, win: window.scrollY };
    const sel = anchor ? `[data-open="${CSS.escape(anchor)}"]` : null;
    const was = sel && old && old.querySelector(sel), wasY = was ? was.getBoundingClientRect().top : null;
    const ps = T.products, base = T.base_id;
    const pinned = base && ps[0].id === base;
    const cls = (p) => `${p.is_self ? "self" : ""} ${p.is_draft ? "draft" : ""} ${pinned && p.id === base ? "pin" : ""}`;
    // 模擬／假設標示（R20）：整列同一種就標在列名，整張表都是就標在左上角，不在每格重複
    const weak = (k) => k === "mock" || k === "assumption";
    const rowKind = (r) => { const ks = [...new Set(ps.map((p) => r.cells[p.id]).filter((c) => !c.missing && !c.na).map((c) => c.source.kind))]; return ks.length === 1 && weak(ks[0]) ? ks[0] : null; };
    const allRows = T.groups.flatMap((g) => g.rows), rk = {};
    allRows.forEach((r) => (rk[r.key] = rowKind(r)));
    const tableKind = allRows.length && allRows.every((r) => rk[r.key] && rk[r.key] === rk[allRows[0].key]) ? rk[allRows[0].key] : null;
    // 欄頭商品名稱：滑鼠移上去或鍵盤聚焦時出現兩個按鈕（F72，使用者 2026-12-12）；沒有官網條款的開觀測站的條款 PDF（F77），兩個都沒有的不能按。
    // 條款在網站裡的 PDF 檢視器開（F121：原本另開保險公司的網址）
    const clauseBtn = (p) => {
      const d = p.docs || {}, url = d.registry || d.clause;
      return url ? `<button type="button" class="cx-hb" data-clause="${esc(p.id)}" title="${esc(t(d.registry ? "點擊開啟條款原文（金管會保險業公開資訊觀測站）" : "點擊開啟條款原文"))}">${ICON.doc}${t("開啟條款原文")}</button>`
        : `<button type="button" class="cx-hb" disabled>${ICON.doc}${t("尚未收錄條款原文")}</button>`;
    };
    const acts = (p) => `<div class="cx-hact">${T.kind === "funds" ? "" : clauseBtn(p)}
        <button type="button" class="cx-hb" data-similar="${esc(p.id)}">${ICON.find}${t(T.kind === "funds" ? "尋找相似標的" : "尋找相似商品")}</button>${T.kind !== "funds" && posIds && posIds.has(p.id) ? `<button type="button" class="cx-hb" data-posopen="${esc(p.id)}">${ICON.pos}${t("查看規格定位")}</button>` : ""}</div>`;
    // 草案欄（F127）：欄頭寫草案名稱與原版；沒有條款原文，改成「在規格定位開啟」
    const dhead = (p) => `<th scope="col" class="cx-h ${cls(p)}"><span class="cx-co" data-i18n-skip>${esc(p.lost ? t("草案") : PD().isDefault(p) ? t("草案{x}", { x: p.letter }) : p.name)}</span><span class="cx-name" tabindex="0">${t("原版")}：<span data-i18n-skip>${esc(p.base_name)}</span></span>${p.lost ? "" : `<div class="cx-hact"><button type="button" class="cx-hb" data-dopen="${esc(p.id)}">${ICON.doc}${t("在規格定位開啟")}</button></div>`}</th>`;
    const head = `<tr><th class="cx-corner" scope="col">${tableKind ? fmtTag(tableKind) : ""}</th>${ps.map((p) => p.is_draft ? dhead(p) : `<th scope="col" class="cx-h ${cls(p)}">
        <span class="cx-co">${esc(t(p.company_name))}${freshTag(p.fresh)}</span><span class="cx-name" tabindex="0">${esc(p.name)}</span>${acts(p)}</th>`).join("")}</tr>`;
    const text = (c) => (c.missing || c.na ? `<span class="cx-miss">${esc(t(c.display))}</span>` : val(c.display));
    const cell = (r, p) => {
      const c = r.cells[p.id], k = c.source.kind;
      if (c.link === "funds") return `<td class="cx-c ${cls(p)} cx-lk" data-fx="${esc(p.id)}" tabindex="0"><span class="cx-fl">${esc(t(c.display))}</span></td>`;   // 開這張保單的標的比較（F112）
      return `<td class="cx-c ${cls(p)} ${r.unit ? "num" : ""} k-${k}${dd(c)}" data-cell="${esc(r.key)}|${esc(p.id)}" tabindex="0"${dinfo(c)}>${text(c)}${c.tag && !c.missing ? `<span class="cx-tag cx-sc">${esc(c.tag)}</span>` : ""}${c.missing || c.na || rk[r.key] ? "" : fmtTag(k)}${c.missing && c.note ? window.UI.info(t(c.note)) : ""}</td>`;
    };
    // 草案改過的格子：深一階黃＋粗體，滑過看原版 → 草案（F127）
    const dd = (c) => (c.draft === "changed" || c.draft === "blank" ? " dd" : "");
    const dinfo = (c) => (dd(c) ? ` data-info="${esc(`${t("原版")}：${tv(c.from == null ? "" : c.from)} → ${t("草案")}：${c.missing ? t(c.display) : tv(c.display)}`)}"` : "");
    const subRows = (r) => r.subs.map((x) => `<tr class="cx-yr"><th scope="row" class="cx-rh"><span>${x.scenario ? `<b class="cx-scn tnum">${esc(x.scenario)}</b>` : ""}${t("第 {n} 年", { n: x.year })}</span></th>${ps.map((p) => {
      const c = CC.subCell(r.cells[p.id], x);
      return `<td class="cx-c num ${cls(p)} k-${c.source.kind}${dd(c)}" data-cell="${esc(r.key)}|${esc(p.id)}|${esc(x.id)}" tabindex="0">${text(c)}</td>`; }).join("")}</tr>`).join("");
    const rowHTML = (r) => {
      const open = !!st.open[r.key];
      const label = `${esc(t(r.label))}${rk[r.key] && !tableKind ? fmtTag(rk[r.key]) : ""}${r.info && !st.print ? window.UI.info(t(r.info)) : ""}`;
      return `<tr class="cx-r ${r.differs ? "diff" : ""} ${r.subs ? "yearly" : ""}"><th scope="row" class="cx-rh">${r.subs ? `<button type="button" class="cx-x" data-open="${esc(r.key)}" aria-expanded="${open}">${ICON.caret}<span>${label}</span></button>` : `<span>${label}</span>`}</th>${ps.map((p) => cell(r, p)).join("")}</tr>${r.subs && open ? subRows(r) : ""}`;
    };
    // 每張都沒有值的列收在最下面一列，點了才展開：資料少的險種也看得到重點（R21：展開後照舊每格寫「條款未載明」，匯出也照舊列出）
    const none = [];
    let body = "";
    for (const g of T.groups) {
      const rows = g.rows.filter((r) => (st.print || !st.diff || r.differs) && !(noValue(r) && none.push(r)));
      if (!rows.length) continue;
      if (g.section) {
        const open = !!(st.print || st.open[SEC(g)]), xf = g.id === "funds" && st.tab === "ins" && !st.print && crossIds(T).length >= CC.MIN;   // 跨商品比較標的（F137）：2 張以上保單有標的資料才有
        body += `<tr class="cx-g cx-sec"><th colspan="${ps.length + 1}" scope="rowgroup"><span class="cx-sec-h"><button type="button" class="cx-x" data-open="${SEC(g)}" aria-expanded="${open}">${ICON.caret}${esc(t(g.label))}</button>${xf ? `<button type="button" class="cx-xf" id="cxXf">${t("跨商品比較標的")} →</button>` : ""}</span></th></tr>`;
        if (open) body += rows.map(rowHTML).join("");
        continue;
      }
      body += `<tr class="cx-g"><th colspan="${ps.length + 1}" scope="rowgroup"><span>${esc(t(g.label))}</span></th></tr>`;
      body += rows.map(rowHTML).join("");
    }
    const noneOpen = !!(st.print || st.open[NONE]);
    if (none.length) body += `<tr class="cx-g cx-none"><th colspan="${ps.length + 1}" scope="rowgroup"><span><button type="button" class="cx-x" data-open="${NONE}" aria-expanded="${noneOpen}">${ICON.caret}${t("條款未載明（{n}）", { n: none.length })}</button></span></th></tr>${noneOpen ? none.map(rowHTML).join("") : ""}`;
    if (!body) body = `<tr><td colspan="${ps.length + 1}"><div class="empty">${t("這幾張的欄位都一樣")}</div></td></tr>`;
    wrap.innerHTML = `<div class="cx" id="cxTable" style="--n:${ps.length};--lab:${labelEm(T)}"><table class="cx-t ${ps.length >= 9 ? "dense" : ""}"><thead>${head}</thead><tbody>${body}</tbody></table></div>`;
    const box = wrap.querySelector("#cxTable");
    if (keep) { box.scrollTop = keep.top; box.scrollLeft = keep.left; window.scrollTo(window.scrollX, keep.win); }
    const now = wasY != null && box.querySelector(sel);
    if (now) {
      const d = now.getBoundingClientRect().top - wasY; box.scrollTop += d;
      const rest = now.getBoundingClientRect().top - wasY; if (Math.abs(rest) > 1) window.scrollBy(0, rest);   // 表格捲到底了就讓頁面補
      now.focus({ preventScroll: true });
    }
    wrap.querySelectorAll("[data-posopen]").forEach((b) => (b.onclick = () => { if (!R.positionStart) return; R.positionStart(b.dataset.posopen); go({ tab: "dev" }); }));   // 查看規格定位：用這張當起點
    wrap.querySelectorAll("[data-similar]").forEach((b) => (b.onclick = () => R.openWorkbench({ kind: T.kind, base: b.dataset.similar })));
    wrap.querySelectorAll("[data-dopen]").forEach((b) => (b.onclick = () => { const p = ps.find((x) => x.id === b.dataset.dopen); if (!p || !R.positionOpen) return; R.positionOpen(p.id.slice(PD().DRAFT_ID.length)); go({ tab: "dev", ids: [p.draft_of] }); }));
    wrap.querySelectorAll("[data-clause]").forEach((b) => (b.onclick = () => { const p = ps.find((x) => x.id === b.dataset.clause), d = p.docs || {}; openPdf({ pid: p.id, doc: "clause", page: 1, url: d.registry || d.clause, name: `${t("條款")}｜${p.name}` }); }));
    wrap.querySelectorAll("[data-open]").forEach((b) => (b.onclick = () => toggleRows(v, b)));
    const xb = wrap.querySelector("#cxXf"); if (xb) xb.onclick = () => openCross(xb);
    wrap.querySelectorAll("[data-cell]").forEach((td) => {
      const open = () => { const [key, pid, ...sub] = td.dataset.cell.split("|"); openCell(key, pid, sub.length ? sub.join("|") : null); };
      td.onclick = open; td.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } };
    });
    wrap.querySelectorAll("[data-fx]").forEach((td) => {
      const open = () => openFunds(td.dataset.fx, td);
      td.onclick = open; td.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } };
    });
    drawPrintBits();
    st.loading = false; flushReady();
  }

  // ================= 展開／收合的動態 =================
  // 展開：下面的列讓開、新的列淡入，同時捲到看得見新的列（不然在表格最底下點了像沒反應）。收合倒著做，做完才重畫。
  const FOLD_MS = 320, FOLD_EASE = "cubic-bezier(.3333,1,.6667,1)", easeOut = (x) => 1 - (1 - x) ** 3;   // 兩個是同一條曲線：捲動和列的移動才會同步
  const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  let stopMotion = () => {};   // 停掉正在跑的動態；每次重畫前都會叫
  /** 按鈕那一列展開出來的列，和它們後面的列。 */
  function foldRows(btn) {
    const tr = btn.closest("tr"), after = []; for (let n = tr.nextElementSibling; n; n = n.nextElementSibling) after.push(n);
    const key = btn.dataset.open, end = key === NONE ? -1 : key.startsWith("_sec:") ? after.findIndex((n) => n.classList.contains("cx-g")) : after.findIndex((n) => !n.classList.contains("cx-yr")), cut = end < 0 ? after.length : end;
    return { tr, kids: after.slice(0, cut), rest: after.slice(cut) };
  }
  /** 表格捲到 top、頁面再捲 winBy；使用者自己捲動就不再跟他搶。done 一定會叫到（除非被 stopMotion 停掉）。 */
  function glide(box, top, winBy, anims, done) {
    const from = box.scrollTop, win = window.scrollY, t0 = performance.now(); let raf = 0, free = false;
    const put = (x) => { if (free) return; box.scrollTop = from + (top - from) * x; if (winBy) window.scrollTo(window.scrollX, win + winBy * x); };
    const letGo = () => { free = true; };
    const step = (now) => { const x = Math.min(1, Math.max(0, (now - t0) / FOLD_MS)); put(easeOut(x)); if (x < 1) raf = requestAnimationFrame(step); };
    const off = () => { cancelAnimationFrame(raf); clearTimeout(timer); ["wheel", "touchstart"].forEach((e) => window.removeEventListener(e, letGo)); stopMotion = () => {}; };
    const timer = setTimeout(() => { off(); put(1); if (done) done(); }, FOLD_MS + 20);
    ["wheel", "touchstart"].forEach((e) => window.addEventListener(e, letGo, { passive: true }));
    stopMotion = () => { off(); anims.forEach((a) => a.cancel()); };
    raf = requestAnimationFrame(step);
  }
  const foldOpt = { duration: FOLD_MS, easing: FOLD_EASE };
  function toggleRows(v, btn) {
    const key = btn.dataset.open, open = (st.open[key] = !st.open[key]), was = v.querySelector("#cxTable"), h0 = was.offsetHeight;
    if (!open && !calm()) return foldUp(v, btn, was);
    drawTable(v, key);
    if (open) unfold(v.querySelector("#cxTable"), key, h0);
  }
  function unfold(box, key, h0) {
    const btn = box.querySelector(`[data-open="${CSS.escape(key)}"]`); if (!btn) return;
    const { tr, kids, rest } = foldRows(btn); if (!kids.length) return;
    const rect = (el) => el.getBoundingClientRect(), b = rect(box), k = b.height / box.offsetHeight || 1;   // k：字級用 zoom 放大時，畫面上的像素和捲動的像素不一樣
    const first = rect(tr), last = rect(kids[kids.length - 1]).bottom, floor = b.top + (box.clientTop + box.clientHeight) * k;
    // 先捲表格：看得到最後一列為止，但按的那一列不能捲到表頭（或網站頁首）後面；表格底下還在畫面外的，再捲頁面；字級放大時表格比視窗高，還看不到的再由表格、頁面補
    const bar = document.querySelector(".mainbar"), barY = bar && bar.offsetHeight ? Math.max(0, rect(bar).bottom) : 0, seen = window.innerHeight - 16;
    const most = Math.max(0, Math.min(first.top - Math.max(rect(box.querySelector("thead th")).bottom, barY), (box.scrollHeight - box.clientHeight - box.scrollTop) * k));
    let by = Math.min(Math.max(0, last - floor), most);
    const lack = () => Math.max(0, Math.min(last - by, floor) - winBy - seen);   // 還在視窗底下多少
    let winBy = 0; winBy = Math.max(0, Math.min(lack(), b.top - barY));
    by = Math.min(most, by + lack());
    winBy += Math.max(0, Math.min(lack(), first.top - by - winBy - barY));
    const top = box.scrollTop + by / k;
    if (calm()) { box.scrollTop = top; window.scrollBy(0, winBy); return; }
    const h = (last - first.bottom) / k, anims = [btn.querySelector(".cx-caret").animate([{ transform: "rotate(0deg)" }, { transform: "rotate(90deg)" }], foldOpt)];
    kids.forEach((n, i) => anims.push(n.animate([{ opacity: 0, transform: "translateY(-6px)" }, { opacity: 1, transform: "none" }], { ...foldOpt, delay: Math.min(i * 22, 180), fill: "backwards" })));
    rest.forEach((n) => anims.push(n.animate([{ transform: `translateY(${-h}px)` }, { transform: "none" }], foldOpt)));
    if (box.offsetHeight - h0 > 1) anims.push(box.animate([{ height: `${h0}px` }, { height: `${box.offsetHeight}px` }], foldOpt));
    glide(box, top, winBy, anims);
  }
  function foldUp(v, btn, box) {
    const key = btn.dataset.open, { tr, kids, rest } = foldRows(btn), done = () => drawTable(v, key);
    stopMotion();
    if (!kids.length) return done();
    const rect = (el) => el.getBoundingClientRect(), k = rect(box).height / box.offsetHeight || 1, h = (rect(kids[kids.length - 1]).bottom - rect(tr).bottom) / k;
    const full = box.scrollHeight - h, view = Math.min(box.clientHeight, full), top = Math.max(0, Math.min(box.scrollTop, full - view)), anims = [], opt = { ...foldOpt, fill: "forwards" };
    btn.setAttribute("aria-expanded", "false");
    kids.forEach((n) => anims.push(n.animate([{ opacity: 1 }, { opacity: 0 }], { ...opt, duration: FOLD_MS * 0.6 })));
    rest.forEach((n) => anims.push(n.animate([{ transform: "none" }, { transform: `translateY(${-h}px)` }], opt)));
    if (box.clientHeight - view > 1) anims.push(box.animate([{ height: `${box.offsetHeight}px` }, { height: `${box.offsetHeight - box.clientHeight + view}px` }], opt));
    glide(box, top, 0, anims, done);
  }

  // 給小助手：等比較表畫好（換商品、做完工作台後要等下一次畫好）
  const waiters = [];
  const flushReady = (ok = true) => waiters.splice(0).forEach((f) => f(ok));   // ok=false：動作沒做成（例如找不到商品）
  const waitDraw = () => new Promise((res) => { waiters.push(res); setTimeout(() => res(false), 12000); });
  const isReady = () => R.current() === "compare" && !st.loading && !!st.table && !!document.getElementById("cxTable");

  // 跳到某一列（小助手「只看解約費用」）：逐年的列順便展開，捲到表頭下面並閃一下
  function focusRow(key) {
    const T = st.table; if (!T) return null;
    const row = T.groups.flatMap((g) => g.rows).find((r) => r.key === key); if (!row) return null;
    if (st.diff && !row.differs) setDiff(false);
    const g = T.groups.find((x) => x.rows.includes(row));
    const shut = [row.subs && key, noValue(row) ? NONE : g && g.section && SEC(g)].filter((k) => k && !st.open[k]);   // 逐年的列、收在最下面的列、收起來的區：先展開
    if (shut.length) { shut.forEach((k) => (st.open[k] = true)); drawTable(document.getElementById("view")); }
    const box = document.getElementById("cxTable"), tr = box && box.querySelector(`[data-open="${key}"], [data-cell^="${key}|"]`);
    const r = tr && tr.closest("tr"); if (!r) return null;
    const head = box.querySelector("thead");
    box.scrollTop = Math.max(0, r.offsetTop - (head ? head.offsetHeight : 0) - 8);
    box.scrollIntoView({ block: "nearest" });
    r.classList.remove("cx-flash"); void r.offsetWidth; r.classList.add("cx-flash");
    return row.label;
  }

  function setDiff(on) {
    st.diff = !!on;
    const cb = document.getElementById("cxDiff"); if (cb) cb.checked = st.diff;
    replaceUrl();
    const v = document.getElementById("view"); if (st.table && v) drawTable(v);
  }

  // ================= 點格子：側邊面板（F61） =================
  let openSeq = 0, quotesP = null;
  const srcLink = (label) => `<button type="button" class="linklike cx-src-a">${t(label)}</button>`;
  const quotes = () => (quotesP = quotesP || API.compareQuotes().then((r) => r.data, () => { quotesP = null; return {}; }));   // 整份只讀一次；讀失敗下次再試
  // 商品 DM、官網上的 PDF（F121，data/web-pdf.json，tools/web_pdf.mjs 產生）：{ docs: { 編號: 原網址 }, hl: { 商品: { 欄位: 螢光筆 } } }；
  // 經 /api/pdf?doc=web&id=編號 轉送，在網站裡的檢視器開。by：原網址 → 編號
  let webPdfP = null;
  const getObj = (u) => fetch(u, { cache: "no-cache" }).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  const webPdf = () => (webPdfP = webPdfP || Promise.all([getObj("data/web-pdf.json"), getObj("data/hl-manual.json")]).then(([W, M]) => { const hl = Object.assign({}, W.hl); for (const [id, o] of Object.entries(M.web || {})) hl[id] = Object.assign({}, hl[id], Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v.map((h) => Object.assign({ exact: true }, h))]))); return Object.assign({}, W, { hl, cells: M.cells || {} }); }).then((W) => Object.assign({ docs: {}, hl: {} }, W, { by: Object.fromEntries(Object.entries(W.docs || {}).map(([k, u]) => [u, k])) })));
  // T：哪一張表（省略＝頁面上的比較表；標的視窗傳自己的表）；doc：開 PDF 用的商品編號與名稱（標的的說明書是保單的）
  async function openCell(key, pid, subId, T = st.table, doc = null, quiet = false) {   // quiet：不開面板，直接開面板上那個原文連結（商品開發分頁，R.openCellSource）
    const ins = quiet || st.tab === "ins";
    const row = T.groups.flatMap((g) => g.rows).find((r) => r.key === key), p = T.products.find((x) => x.id === pid);
    if (!row || !p) return;
    if (p.is_draft && row.cells[pid] && row.cells[pid].draft === "same" && T.base_id) return openCell(key, T.base_id, subId, T, doc, quiet);   // 沿用原版的格子：看原版的來源
    const sub = subId == null ? null : (row.subs || []).find((x) => x.id === subId), c = sub ? CC.subCell(row.cells[pid], sub) : row.cells[pid];
    let s = c.source; const k = s.kind, seq = (openSeq += 1), has = !c.missing && !c.na, lang = curLang();
    // 沒有自帶段落的條款欄位（解約、後收費用以外）讀原文段落資料（F71）；段落在條款還是說明書、第幾頁，以它為準
    if (!doc && ins && k === "clause" && has && !s.excerpt && !c.coi && !c.nohl) {   // 保險成本選了別的年齡（F135）：原文段落標的是 45 歲那一列，不用，只開到那一頁；備查日不是最新一版的日期（F142，nohl）同理
      const all = await quotes(), q = all[pid] && all[pid][key] && Object.assign({ doc: "clause" }, all[pid][key]), u = q && p.docs && (q.doc === "cost" || q.doc === "registry" ? s.url : p.docs[q.doc] || (q.doc === "clause" && p.docs.registry));
      if (seq !== openSeq) return;   // 等資料時又點了別格：只開最後點的
      if (u && q.doc === "registry") s = Object.assign({}, s, q);   // 網址已經指到觀測站那一個分頁、那幾個字
      else if (u) s = Object.assign({}, s, q, { url: `${u.replace(/#.*$/, "")}#page=${q.page}`, label: q.doc === "prospectus" ? s.label.replace(/商品條款$/, "商品說明書") : s.label });
    }
    // DM、官網的值：是 PDF 的在網站裡的檢視器開，畫螢光筆（F121）；官網網頁照舊另開分頁
    let web = null;
    if (s.web && s.url && has) {
      const W = await webPdf(), id = W.by[s.url.replace(/#.*$/, "")];
      if (seq !== openSeq) return;
      if (id) web = { id, hl: (W.hl[pid] || {})[key] || null };
    }
    // 螢光筆不在寫的那一頁：檢視器會開到螢光筆那一頁，來源卡的頁碼也寫那一頁（F178）
    const hlNow = has && (web ? web.hl : (sub && s.sub && s.sub[sub.id]) || s.hl), pgs = (hlNow || []).map((h) => h.page);
    if (pgs.length && !pgs.includes(s.page)) s = Object.assign({}, s, { page: Math.min(...pgs), url: s.url && s.url.replace(/#page=\d+$/, `#page=${Math.min(...pgs)}`) });
    const title = `${esc(t(row.label))}${sub ? `　${sub.scenario ? `${esc(sub.scenario)}　` : ""}${t("第 {n} 年", { n: sub.year })}` : ""}`;
    // 項目與順序照規格「格子詳細資料的項目」：原始數值、取位只有程式取過位的數字才有；條款未載明改列查過哪些文件
    const num = has && (c.rule || c.rounding), DOC = { clause: "商品條款", prospectus: "商品說明書" };
    const ruleRows = [];
    if (has && c.rule) {
      const scope = DR ? DR.scopeText(c.rule, lang) : (lang === "en" ? c.rule.scopeEn : c.rule.scopeZh);
      const rTxt = DR ? DR.ruleText(c.rule, lang) : (lang === "en" ? c.rule.textEn : c.rule.textZh);
      const sep = lang === "en" ? ": " : "：";
      const basis = t(c.rule.isCompanyOverride ? "公司慣例" : c.rule.mode === "unified" ? "統一比較基準" : "台灣業界標準");
      const rSrc = lang === "en" ? (c.rule.sourceEn || c.rule.sourceZh || "") : (c.rule.sourceZh || c.rule.sourceEn || "");
      ruleRows.push([t("取位"), `${scope ? `${scope}${sep}` : ""}${rTxt}`]);
      ruleRows.push([t("取位依據"), `${basis}${rSrc ? `${lang === "en" ? " (" : "（"}${rSrc}${lang === "en" ? ")" : "）"}` : ""}`]);
    } else if (has && c.rounding) {
      const scope = lang === "en" ? (c.rounding.scopeEn || c.rounding.scope || "") : (c.rounding.scope || "");
      const rTxt = DR ? DR.ruleText(c.rounding, lang) : (lang === "en" ? (c.rounding.textEn || c.rounding.text || "") : (c.rounding.text || ""));
      const sep = lang === "en" ? ": " : "：";
      ruleRows.push([t("取位"), `${scope ? `${scope}${sep}` : ""}${rTxt}`]);
    }
    const acct = key === "fund_n_managed" && !c.na && (c.detail || []).length ? acctList(c.detail) : "";   // 全委帳戶：分組清單取代一列一列
    // 側邊面板的版面（2026-12-19 使用者要求重排：簡潔、字大一點）：商品寫在標題下一行；原始數值、單位、取位收進大數字旁的圓框 i；其他項目（公式、明細…）一張清單；來源、頁碼、資料日期收成最下面一張來源卡
    const who = p.is_draft ? `${esc(draftName(p.lost ? null : p))}｜${t("原版")}：<span data-i18n-skip>${esc(p.base_name)}</span>` : `${esc(t(p.company_name))}｜${esc(p.name)}`;
    const numInfo = [
      ...(num ? [[t("原始數值"), Array.isArray(c.value) ? c.value.map(String).join("、") : String(c.value)]] : []),
      ...(num && c.unit ? [[t("單位"), t({ "%": "%", "年": "年", TWD: "新台幣（元）" }[c.unit] || c.unit)]] : []),
      ...ruleRows,
    ].map(([a, b]) => `${a}\t${b}`).join("\n");
    const dl = [
      ...(p.is_draft && c.from != null ? [[t("原版"), val(c.from)]] : []),
      ...(has && c.av != null ? [["帳戶價值", c.av], ["解約金", c.cv], ["累計已繳保費", c.paid]].map(([a, b]) => [t(a), `<span class="tnum">${esc(Number(b).toLocaleString("en-US", { maximumFractionDigits: 2 }))}</span>`]) : []),
      ...(has && c.formula ? [[t("計算公式"), `<span data-i18n-skip>${esc(tv(c.formula))}</span>`]] : []),
      ...(c.na || acct ? [] : (c.detail || []).map(([a, b]) => [`<span data-i18n-skip>${esc(tv(a))}</span>`, val(b)])),
      ...(c.conflict ? [[t("兩份文件不一致"), [["clause", c.conflict.clause, c.conflict.clause_page], ["prospectus", c.conflict.prospectus, c.conflict.prospectus_page]].map(([d, x, n]) => `<div>${t(DOC[d])}${n ? `　p.${esc(String(n))}` : ""}：${val(x)}</div>`).join("")]] : []),
      ...(c.basis === "absent_in_full_clause" ? [[t("判斷依據"), esc(t(key === "declared_rate" ? "條款與商品說明書都沒有貨幣帳戶" : p.line === "inv" ? "條款與商品說明書都沒有這項給付" : "完整條款裡沒有這一項"))]] : []),
      ...(c.missing && c.checked ? [[t("查過的文件"), c.checked.length ? c.checked.map((x) => esc(t(x))).join("、") : esc(t("尚未收錄文件"))]] : []),
    ];
    const metaOf = () => [s.page != null && t("第 {n} 頁", { n: s.page }), s.as_of && t("資料日期 {d}", { d: s.as_of })].filter(Boolean).join("・");
    const srcCard = (box, meta = metaOf()) => (has || k === "ai" ? `<div class="cx-src-card"><div class="cx-src-t"><span class="cx-kind k-${k}" title="${esc(t("來源類別"))}">${esc(t(s.kind_label))}</span><span data-i18n-skip>${esc(srcLabel(s.label))}</span></div>${meta ? `<div class="cx-src-m tnum">${esc(meta)}</div>` : ""}${box}</div>` : box);
    const docName = s.doc === "prospectus" ? "說明書" : s.doc === "cost" ? "保險商品成本分析" : "條款";
    // 側邊面板不放「打開 PDF」按鈕，也不印原文段落（使用者 2026-12-12 要求）：有原文的只放一個連結，點了在網站裡的檢視器開到那一頁，用螢光筆畫出那個數字或關鍵詞（F69、F80）
    // 只印在觀測站網頁上的值（doc "registry"）沒有 PDF 可以開：另開觀測站那一個分頁，停在那一列並標亮（F89）
    // 有頁碼的條款、說明書、成本分析都給連結（F121：原本只有帶原文段落的才有），沒有段落的開到那一頁
    // 沒有頁碼、也不是官網網址的格子：開能佐證的那一份（F178，otherSrc）
    const other = !doc && !web && T.kind !== "funds" && !p.is_draft && !(s.web && s.url) && !(s.excerpt || s.page) || (c.basis === "absent_in_full_clause" && !s.hl) || c.missing ? (doc || p.is_draft || T.kind === "funds" ? null : await otherSrc(key, p, c, s, T)) : null;
    if (seq !== openSeq) return;
    if (other && other.label) s = Object.assign({}, s, { label: other.label }, other.pdf && other.pdf.doc === "web" ? { page: other.pdf.page, as_of: other.as_of || null } : {});
    if (other && other.rows) dl.push(...other.rows);
    const reg = s.doc === "registry", none = (reg && !s.url) || (c.basis === "absent_in_full_clause" && !s.hl), link = web ? srcLink(/DM$/.test(s.label) ? "DM 原文" : "官網原文") : s.web && s.url ? srcLink(/DM$/.test(s.label) ? "打開商品 DM" : "打開官網頁面") : (s.excerpt || (s.page && (k === "clause" || k === "ai"))) && !none ? srcLink(reg ? "觀測站原文" : s.doc === "prospectus" ? "說明書原文" : s.doc === "cost" ? "成本分析原文" : "條款原文") : other && other.link ? srcLink(other.link) : "";
    const trial = key === "av_ratio" && st.tab === "ins" && !p.is_draft && !doc && has && !sub;   // 自己改條件試算（F134）
    const coiT = key === "coi" && st.tab === "ins" && !p.is_draft && !doc && !sub && !c.na && (has || !!c.coi);   // 保險成本選年齡、性別（F135）
    const pdfArgs = { pid: doc ? doc.pid : pid, doc: s.doc || "clause", page: s.page, url: s.url, name: `${t(docName)}｜${doc ? doc.name : p.name}` };
    const sheet = { title, cls: "cx-sheet", body: `
      <p class="cx-who">${who}</p>
      <div class="cx-big ${String(c.display).length > 14 ? "long" : ""} ${k === "mock" || k === "assumption" ? "k-soft" : ""}">${has ? `<span data-i18n-skip>${esc(tv(c.display))}</span>${c.tag ? `<span class="cx-tag cx-sc">${esc(c.tag)}</span>` : ""}` : `<span class="cx-miss">${esc(t(c.display))}</span>`}${fmtTag(k)}${numInfo ? window.UI.info(numInfo) : ""}</div>${acct}
      ${dl.length ? `<ul class="cx-list">${dl.map(([a, b]) => `<li><span>${a}</span><span>${b}</span></li>`).join("")}</ul>` : ""}
      ${srcCard(`<div class="cx-src" id="cxSrc">${link}</div>`)}${trial ? `<section class="cx-trial" id="cxTrial" hidden></section>` : ""}${coiT ? coiForm() : ""}`,
      mount: (el) => {
        if (trial && !quiet) avTrial(el.querySelector("#cxTrial"), pid, c);
        if (coiT && !quiet) coiMount(el, pid);
        const box = el.querySelector("#cxSrc");
        if (web) { box.firstElementChild.onclick = () => openPdf({ pid: web.id, doc: "web", page: s.page || 1, url: s.url, name: `${s.label}｜${p.name}`, hl: web.hl, seek: web.hl ? null : numSeek(c) }); return; }
        if (other && link) {   // F178
          if (c.missing) kbLink(box, p, row);   // 本機版有知識庫：找得到相關段落就換成那一段
          if (other.open) { box.firstElementChild.onclick = () => window.open(other.open, "_blank", "noopener"); return; }
          loadPdf(other.pdf.pid, other.pdf.doc, other.pdf.url).catch(() => {});
          box.firstElementChild.onclick = () => openPdf(other.pdf); return;
        }
        if (link && (reg || s.web)) { box.firstElementChild.onclick = () => window.open(s.url, "_blank", "noopener"); return; }   // 要 noopener：瀏覽器才會捲到網址指定的字
        if (link) loadPdf(pdfArgs.pid, pdfArgs.doc, s.url).then((d) => d.getPage(Math.min(s.page || 1, d.numPages))).catch(() => {});   // 面板一開就先讀，點連結時多半已經好了（F78）
        if (link) box.firstElementChild.onclick = async () => {
          const hl = (sub && s.sub && s.sub[sub.id]) || s.hl, seek = hl || k === "ai" ? null : await seekOf(key, pid, c, s, doc);
          openPdf(Object.assign({}, pdfArgs, { hl, seek, find: k === "ai" ? s.excerpt : null, want: k === "ai" && has ? c.display : "" }));
        };
        else if (!none && !doc && k !== "draft") kbLink(box, p, row);   // 「未提供」是全文都沒有：沒有哪一句可以給
      } };
    if (!quiet) return void R.openSheet(sheet);
    const el = document.createElement("div"); el.innerHTML = sheet.body; sheet.mount(el);
    const b = el.querySelector("#cxSrc button"); if (b) b.click(); return !!b;
  }
  /** 開比較表同一格的原文（商品開發分頁的「原文」用，F178）→ 有沒有連結可以開。key 是比較表的欄位 */
  R.openCellSource = async (key, pid) => openCell(key, pid, null, (await API.compareTable([pid], { min: 1 })).data, null, true);

  // ================= 沒有事先算好螢光筆、沒有頁碼的格子（F178） =================
  // seek：{ list: [正規式或字串…], pages }，開到那一頁後在頁面的字裡找，找到就畫；pages 是從那一頁起往後最多找幾頁，near 是那一頁、下一頁、上一頁（標的清單常跨頁）。字串是標的名稱：表格把名稱切成幾行，找得到前六成就算
  const lit = (x) => String(x).normalize("NFKC").replace(/\s+/g, "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const dateRe = (d) => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(d || ""); if (!m) return null; const cn = (x) => PEN.cnOf(x).join("|"); return new RegExp(`(?:${m[1] - 1911}|${m[1]})(?:年|[./-])0?${+m[2]}(?:月|[./-])0?${+m[3]}(?!\\d)日?|(?:${cn(m[1] - 1911)})年(?:${cn(+m[2])})月(?:${cn(+m[3])})日`); };
  const CUR_RE = { USD: /美元|美金/, EUR: /歐元/, GBP: /英鎊/, AUD: /澳幣|澳元/, NZD: /紐西?蘭?幣|紐元/, JPY: /日圓|日幣|日元/, CNY: /人民幣/, HKD: /港幣/, CAD: /加拿大幣|加幣/, ZAR: /南非幣/, TWD: /新[臺台]幣/ };
  const curSeek = (c) => (String(c.display).match(/[A-Z]{3}/g) || []).map((x) => CUR_RE[x]).filter(Boolean);
  // 顯示文字裡的百分比、三位數以上的金額（原文可能多寫 0、有千分位、用萬當單位）；小的數字到處都有，不找
  const numSeek = (c) => {
    const list = [...String(c.display).matchAll(/([\d,]+(?:\.\d+)?)(萬)?(%)?/g)].map((m) => {
      const v = +m[1].replace(/,/g, "") * (m[2] ? 1e4 : 1); if (!v || !(m[3] || v >= 100)) return null;
      if (m[3]) return new RegExp(`(?<![\\d.])${lit(v)}${Number.isInteger(v) ? "(?:\\.0+)?" : "0*"}%`);
      return new RegExp(`(?<![\\d.,])(?:${lit(v)}|${lit(v.toLocaleString("en-US"))}${v >= 1e4 && v % 100 === 0 ? `|${lit(v / 1e4)}萬` : ""})(?![\\d]|,\\d)`);
    }).filter(Boolean);
    return list.length ? { list } : null;
  };
  const FUND_KEY = { fund_n_fund: "fund", fund_n_etf: "etf", fund_n_managed: "managed", fund_n_money: "money", payout: "managed" };
  async function seekOf(key, pid, c, s, doc) {
    if (doc) return doc.fund ? { list: [doc.fund], near: true } : null;   // 標的比較視窗：畫那一檔的名稱
    if (FUND_KEY[key]) {   // 幾檔幾個：畫那一頁上這一類標的的名稱
      const L = await API.policyFunds(pid).then((r) => r.data, () => null), l = L ? L.funds.filter((f) => f.type === FUND_KEY[key] && f.page === s.page).map((f) => f.name) : [];
      return l.length ? { list: l, near: true } : null;
    }
    if (key === "fund_rebate") { const l = [...new Set((c.detail || []).flatMap(([a, b]) => (b === "無" ? [a] : [b])))]; return l.length ? { list: l.map((x) => new RegExp(lit(x))), all: true } : null; }
    if (key === "launch") { const re = (dateRe(c.display) || dateRe(c.value)); return re ? { list: [re], pages: 3, plain: true } : null; }
    if (key === "currency") { const l = curSeek(c); return l.length ? { list: l, pages: 3 } : null; }
    return numSeek(c);
  }
  // 上架銀行只有名單、沒有網址的：先用同一張商品在那家銀行網站的 DM，沒有才開銀行的商品列表頁（2026-12-21 逐張核對過列在上面）
  const HNCB = "https://www.hncb.com.tw/wps/portal/HNCB/wealth/insurance/personal_insurance/";
  const BANK_SITE = { 兆豐銀行: ["megabank.com.tw", "https://www.megabank.com.tw/personal/wealth/insurance/product-type"], 永豐銀行: ["sinopac.com", "https://bank.sinopac.com/sinopacBT/personal/insurance/product/life.html"], 華南銀行: ["hncb.com.tw", null] };
  const dms = (p, T) => T.groups.flatMap((g) => g.rows).map((r) => r.cells[p.id]).map((x) => x && x.source).filter((x) => x && x.web && x.url).map((x) => ({ url: x.url, label: x.label, as_of: x.as_of, name: p.name }));   // 這張商品其他格子用到的 DM、官網文件
  const webDoc = (id, url, list, hl = null) => {
    const x = list.find((y) => y.url.replace(/#.*$/, "") === url) || list[0] || { label: "商品 DM" }, page = hl ? hl[0].page : 1;
    return { link: "DM 原文", label: x.label, as_of: x.as_of, pdf: { pid: id, doc: "web", page, url, name: `${x.label}｜${x.name || ""}`, hl: hl && hl.map((h) => Object.assign({ exact: true }, h)) } };
  };
  /** 沒有頁碼、連結的格子要開哪裡 → { link 連結的字, label 來源, pdf 檢視器的參數 ｜ open 另開的網址, rows 多列的項目 }；真的沒有就 null */
  async function otherSrc(key, p, c, s, T) {
    const d = p.docs || {}, url = d.registry || d.clause;
    const clause = (link, seek, rows) => (url ? { link, label: c.missing ? null : `${p.company_name}商品條款`, rows, pdf: { pid: p.id, doc: "clause", page: 1, url, name: `${t("條款")}｜${p.name}`, seek } } : null);
    // 銀行官網清單都沒有這張（F183）：上架資訊不在條款裡，不開條款；列出查過哪幾家銀行
    if (key === "banks" && c.noBank) { const B = (globalThis.BANK_SHELF || {}).banks || []; return { rows: B.length ? [[t("查過的銀行"), `<span data-i18n-skip>${esc(B.map((b) => b.name).join("、"))}</span>`]] : [] }; }
    if (c.missing || c.basis === "absent_in_full_clause") return clause("條款全文");   // 查過沒有：開整份條款給人核對
    const isDoc = /商品條款$/.test(s.label || "") || !s.url;
    if (key === "code") {
      const code = String(c.display).split(/[、／]/)[0], page = d.registry_page || "", at = /proc=VIE/.test(page) ? `VIE${code.replace(/\+$/, "")}` : p.company === "cathay" ? `${code}.pdf` : null;
      if (page && at) return { link: "觀測站原文", label: "保險業公開資訊觀測站", open: `${page}#:~:text=${encodeURIComponent(at)}` };
      const file = decodeURIComponent(String(p.src || "").replace(/[?#].*$/, "").split("/").pop());
      return clause("條款原文", { list: [new RegExp(lit(code))], pages: 3 }, file.toUpperCase().startsWith(code.toUpperCase()) ? [[t("依據"), `<span data-i18n-skip>${esc(t("官網條款的檔名"))} ${esc(file)}</span>`]] : null);
    }
    if (key === "launch") return clause("條款原文", { list: [(dateRe(c.display) || dateRe(c.value))].filter(Boolean), pages: 4, plain: true });
    if (key === "company") return clause("條款原文", { list: [p.company === "cardif" ? /法國巴黎人壽|巴黎人壽/ : new RegExp(lit(p.company_name))], pages: 3 });
    if (key === "currency") {   // 條款整份沒寫幣別的（F178）：開有寫的那份 DM
      const W = await webPdf(), m = (W.cells[p.id] || {}).currency, d0 = m && W.docs[m.web];
      return d0 ? webDoc(m.web, d0, dms(p, T), m.hl) : clause("條款原文", { list: curSeek(c), pages: 12 });
    }
    if (key === "banks" && !s.url) {
      const W = await webPdf(), cells = dms(p, T);
      for (const b of String(c.display).split("、")) {
        const [host, list] = BANK_SITE[b] || []; if (!host) continue;
        const dm = cells.map((x) => x.url.replace(/#.*$/, "")).find((u) => u.includes(host) && W.by[u]);
        if (dm) return Object.assign(webDoc(W.by[dm], dm, cells), { label: `${b}網站的商品 DM` });
        const u = list || (host === "hncb.com.tw" ? HNCB + (p.layer === "annuity" ? "annuity_insurance" : p.line === "inv" ? "investment_insurance" : "life_insurance") : null);
        if (u) return { link: "打開官網頁面", label: `${b}官網保險商品頁`, open: u };
      }
    }
    if (!isDoc && /^https?:/.test(s.url)) return { link: /insprod\.tii/.test(s.url) ? "保發中心查詢頁" : "打開官網頁面", open: s.url };
    return clause("條款全文");
  }

  // ================= 保險成本：自己選年齡、性別（F135） =================
  // 值是條款保險成本表上那個年齡、性別的費率（不是模擬）；改了整列一起換、列名跟著換，存在這台瀏覽器（radar-compare-coi-v1），匯出也用同一個年齡、性別
  const coiForm = () => `<section class="cx-trial" id="cxCoi"><h3>${t("試算")}</h3><div class="cx-trial-f">
      <label class="pt-money pt-cond"><span>${t("年齡")}</span><input type="number" min="0" max="111" step="1" data-ck="age" value="${st.coi.age}"><em>${t("歲")}</em></label>
      <label class="pt-money"><span>${t("性別")}</span><select data-ck="sex" aria-label="${t("性別")}">${[["m", "男"], ["f", "女"]].map(([v, x]) => `<option value="${v}" ${v === st.coi.sex ? "selected" : ""}>${t(x)}</option>`).join("")}</select></label></div></section>`;
  function coiMount(el, pid) {
    let timer = null;
    const apply = async (k) => {
      const box = el.querySelector("#cxCoi"); if (!box) return;
      const age = box.querySelector('[data-ck="age"]').value.trim(), sex = box.querySelector('[data-ck="sex"]').value, a = +age;
      if (!Number.isInteger(a) || a < 0 || a > 111) { if (k === "change") R.toast(t("年齡請填 0 到 111 的整數")); return; }
      if (a === st.coi.age && sex === st.coi.sex) return;
      st.coi = { age: a, sex };
      try { localStorage.setItem(COI_KEY, JSON.stringify(st.coi)); } catch (e) { /* 無痕模式 */ }
      const v = document.getElementById("view"), scroll = el.scrollTop;
      if (v && R.current() === "compare") await loadTable(v);
      if (!el.isConnected) return;   // 等表格時面板被關掉了
      await openCell("coi", pid);
      const nb = document.querySelector("#cxCoi"), sb = nb && nb.closest(".sheet-b"); if (!nb) return;
      if (sb) sb.scrollTop = scroll;
      const f = nb.querySelector(`[data-ck="${k === "sex" ? "sex" : "age"}"]`); if (f) { f.focus(); if (f.select && k !== "sex") f.select(); }
    };
    el.querySelectorAll("[data-ck]").forEach((x) => {
      if (x.dataset.ck === "sex") x.onchange = () => apply("sex");
      else { x.oninput = () => { clearTimeout(timer); timer = setTimeout(() => apply("input"), 400); }; x.onchange = () => { clearTimeout(timer); apply("change"); }; }
    });
  }

  // ================= 帳戶價值 ÷ 已繳保費：自己改條件試算（F134） =================
  // 說明書範例印的值是比較表上的值（R21），留在面板上面；這一塊讓使用者改躉繳保費、帳戶毛報酬、第幾年，用規格定位同一套費用表算（API.avTrial），標「模擬」（R20），不改比較表。
  // 年齡、性別不能改：網站的試算不算依年齡性別收的身故保證費用、保險成本。預設是說明書範例的保費與年度、0% 報酬
  const TRIAL_CUR = { "NT$": "TWD", USD: "USD", AUD: "AUD", EUR: "EUR", CNY: "CNY", JPY: "JPY" };
  async function avTrial(box, pid, c) {
    const cond = ((c.detail || []).find(([a]) => a === "範例條件") || [])[1] || "", m = String(cond).match(/躉繳 (USD|NT\$|AUD|EUR|CNY|JPY) ?([\d,.]+)(萬)?/);
    const yr = +((String(c.formula || "").match(/第 (\d+) 年/) || [])[1] || 5), S = { premium: m ? +m[2].replace(/,/g, "") * (m[3] ? 1e4 : 1) : 1500000, currency: m ? TRIAL_CUR[m[1]] : "TWD", r: 0, year: Math.min(Math.max(yr, 1), 10) };
    const curs = [...new Set([S.currency, "TWD", "USD"])], money = (cur, v) => `${cur === "TWD" ? "NT$" : cur} ${Number(v).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
    let seq = 0;
    const calc = async () => {
      const my = (seq += 1), x = await API.avTrial(pid, { premium: S.premium, currency: S.currency, r: S.r / 100, year: S.year }).then((r) => r.data, () => null);
      if (my !== seq || !box.isConnected) return;
      const out = box.querySelector(".cx-trial-o");
      if (!x || !x.computable) {   // 費用表缺的：整塊換成原因；保費或匯率的問題：留著輸入框、結果寫原因
        const msg = `<p class="cx-trial-no">${t("這張商品無法試算：缺{x}", { x: (x && x.missing_labels || []).map((k) => t(k)).join("、") || t("費用表") })}${x && x.why && x.why.length ? window.UI.info(x.why.join("；")) : ""}</p>`;
        if (x && x.missing && x.missing.every((k) => k === "premium" || k === "fx") && out) out.innerHTML = msg; else box.innerHTML = `<h3>${t("試算")}</h3>${msg}`;
        return;
      }
      if (!out) return;
      const pct = (Math.round(x.ratio * 1000) / 10).toFixed(1).replace(/\.0$/, "");
      out.innerHTML = `<div class="cx-big"><span class="tnum">${x.lapsed ? t("失效") : `${pct}%`}</span>${fmtTag("mock")}${window.UI.info(x.label)}</div>
        <dl class="cx-dl"><dt>${t("計算公式")}</dt><dd class="tnum" data-i18n-skip>${x.lapsed ? esc(t("第 {n} 個月帳戶價值被費用扣完，契約失效", { n: x.lapsed.month })) : `${esc(t("第 {n} 年末帳戶價值", { n: x.year }))} ${esc(money(x.currency, x.av))} ÷ ${esc(t("已繳保費"))} ${esc(money(x.currency, x.premium))} ＝ ${pct}%`}</dd>${x.notes && x.notes.length ? `<dt>${t("備註")}</dt><dd>${x.notes.map(esc).join("；")}</dd>` : ""}</dl>`;
    };
    box.innerHTML = `<h3>${t("試算")}</h3><div class="cx-trial-f">
      <label class="pt-money"><span>${t("躉繳保費")}</span><input type="text" inputmode="numeric" data-tk="premium" value="${S.premium.toLocaleString("en-US")}"><select data-tk="currency" aria-label="${t("幣別")}">${curs.map((x) => `<option ${x === S.currency ? "selected" : ""}>${x}</option>`).join("")}</select></label>
      <label class="pt-money pt-cond"><span>${t("投資報酬率")}</span><input type="text" inputmode="decimal" data-tk="r" value="0"><em>%</em></label>
      <label class="pt-money pt-cond"><span>${t("第")}</span><input type="number" min="1" max="10" step="1" data-tk="year" value="${S.year}"><em>${t("年末")}</em></label></div><div class="cx-trial-o"></div>`;
    let timer = null;
    const read = (el) => {
      const k = el.dataset.tk, raw = el.value.replace(/,/g, "").trim();
      if (k === "currency") S.currency = el.value;
      else if (k === "premium") { const v = +raw; if (v > 0) S.premium = v; }
      else if (k === "r") { const v = raw === "" ? 0 : +raw; if (Number.isFinite(v) && v >= -50 && v <= 50) S.r = v; }
      else if (k === "year") { const v = +raw; if (Number.isInteger(v) && v >= 1 && v <= 10) S.year = v; }
      clearTimeout(timer); timer = setTimeout(calc, 200);
    };
    box.querySelectorAll("[data-tk]").forEach((el) => { el.oninput = el.onchange = () => read(el); });
    box.querySelector('[data-tk="premium"]').onblur = (e) => { e.target.value = S.premium.toLocaleString("en-US"); };
    box.hidden = false; await calc();
  }

  // ================= 一張保單的標的比較（F112） =================
  // 自己一層（#cxFx），在頁面之上、側邊面板與 PDF 之下：點格子看來源、開說明書都疊在視窗上面，關掉後回到視窗。
  // ≤ 10 檔直接比；更多的先勾 2–10 檔（CC.FUND_MAX，工程預設）。視窗裡不放說明文字。
  const FX_TYPES = ["all"].concat(CC.FUND_KINDS), FX_NAME = Object.assign({ all: "全部" }, CC.FUND_KIND_NAME);
  let fx = null;
  const fxEl = () => document.getElementById("cxFx") || document.body.appendChild(Object.assign(document.createElement("div"), { id: "cxFx" }));
  const busy = (id) => { const x = document.getElementById(id); return !!(x && x.innerHTML); };
  function closeFunds(nav = false) {
    if (!fx) return;
    const back = fx.back, cross = fx.cross; fx = null; fxEl().innerHTML = "";
    if (cross && st.xf) { st.xf = null; if (!nav) replaceUrl(); }   // 跨商品比較（F137）：網址拿掉 xf；換頁時（nav）網址已經是新的，不能再改
    window.scrollTo(window.scrollX, back.y);
    if (back.el && back.el.isConnected) back.el.focus({ preventScroll: true });
  }
  // Esc：上面還有側邊面板或 PDF 時先關那個（js/core.js），沒有了才關視窗
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && fx && !busy("layer") && !busy("layer2")) { e.stopPropagation(); closeFunds(); } }, true);
  window.addEventListener("hashchange", () => { if (fx) { fx.back.y = window.scrollY; closeFunds(true); } });   // 換頁（小助手、上一頁）時一起關

  // 視窗的外框：標題、類型、加入、只顯示差異、字體大小（同一張保單的 F112、跨商品的 F137 共用）
  function fxShell(title, label) {
    fxEl().innerHTML = `<div class="scrim" data-fx-close></div><section class="modal cx-fx" role="dialog" aria-modal="true" aria-label="${esc(label)}">
      <div class="sheet-h"><h2>${title}</h2><button class="btn icon-btn ghost" type="button" data-fx-close aria-label="${t("關閉")}">✕</button></div>
      <div class="cx-bar cx-fx-bar"><div class="seg cx-fs cx-fx-ty" role="group" aria-label="${t("類型")}"></div>
        <div class="cx-bar-r"><button class="btn" type="button" id="cxFxAdd" hidden>${ICON.plus}${t("加入")}</button>
          <label class="switch cx-sw"><input type="checkbox" id="cxFxDiff"><span class="switch-ui"></span>${t("只顯示差異")}</label>
          <div class="seg cx-fs" role="group" aria-label="${t("字體大小")}">${FS.slice(0, 3).map((k) => `<button type="button" data-fs-set="${k}" aria-pressed="${R.fontSize() === k}">${t(FS_NAME[k])}</button>`).join("")}</div></div></div>
      <div class="cx-fx-b" id="cxFxB">${window.UI.loadingHTML()}</div></section>`;
    const el = fxEl();
    el.querySelectorAll("[data-fx-close]").forEach((b) => (b.onclick = () => closeFunds()));
    el.querySelectorAll("[data-fs-set]").forEach((b) => (b.onclick = () => R.setFontSize(b.dataset.fsSet)));
    el.querySelector("#cxFxDiff").onchange = (e) => { fx.diff = e.target.checked; fxDraw(); };
    el.querySelector("#cxFxAdd").onclick = () => { fx.picked = fx.chosen.slice(); fx.chosen = null; fx.table = null; fxUrl(); fxDraw(); };
    el.querySelector(".sheet-h [data-fx-close]").focus();
    return el;
  }
  const fxState = (o) => Object.assign({ cross: false, pids: null, back: { y: window.scrollY, el: document.activeElement }, list: null, type: "all", picked: [], chosen: null, q: "", diff: false, none: false, table: null, seq: 0 }, o);
  async function openFunds(pid, from) {
    const p = st.table && st.table.products.find((x) => x.id === pid); if (!p) return;
    fx = fxState({ pid, name: p.name, back: { y: window.scrollY, el: from || document.activeElement } });
    const el = fxShell(`${esc(t(p.company_name))}｜<span data-i18n-skip>${esc(p.name)}</span>　${t("連結投資標的比較")}`, `${t(p.company_name)}｜${p.name} ${t("連結投資標的比較")}`);
    try { fx.list = (await API.policyFunds(pid)).data; }
    catch (e) { if (fx && fx.pid === pid) el.querySelector("#cxFxB").innerHTML = window.UI.errorHTML(e); return; }
    if (!fx || fx.pid !== pid) return;
    if (fx.list.total <= CC.FUND_MAX) fx.chosen = fx.list.funds.map((f) => f.id);
    fxDraw();
  }

  // ================= 跨商品標的比較（F137） =================
  // 比較表上 2 張以上保單有標的資料時，「投資標的」區塊的標題列多一顆「跨商品比較標的 →」。清單是各保單標的的聯集、依保單分組，同一檔只出現一次；
  // 勾 2–10 檔比較。比較中的標的寫進網址 xf=保單:標的,…（replaceState，不觸發重畫），重新整理後重開；關掉視窗或回去挑標的就拿掉
  const crossIds = (T = st.table) => { const r = T && T.groups.flatMap((g) => g.rows).find((x) => x.key === "funds"); return r ? T.products.filter((p) => !p.is_draft && r.cells[p.id] && r.cells[p.id].link === "funds").map((p) => p.id) : []; };
  const fxUrl = () => { const xf = fx && fx.cross && fx.chosen ? fx.chosen.join(",") : null; if (xf === st.xf) return; st.xf = xf; replaceUrl(); };
  async function openCross(from, want) {
    const pids = crossIds(); if (pids.length < CC.MIN) return;
    fx = fxState({ cross: true, pids, pid: null, name: null, back: { y: window.scrollY, el: from || document.activeElement } });
    const me = fx, el = fxShell(t("跨商品投資標的比較"), t("跨商品投資標的比較"));
    try { fx.list = (await API.crossFunds(pids)).data; }
    catch (e) { if (fx === me) el.querySelector("#cxFxB").innerHTML = window.UI.errorHTML(e); return; }
    if (fx !== me) return;
    const ids = (want || []).map((x) => (fx.list.funds.find((f) => f.id === x || f.alts.includes(x)) || {}).id).filter(Boolean);   // 網址帶的：比較表上的保單順序變了，標的鍵可能是別張保單的那一份
    if (ids.length) fx.chosen = [...new Set(ids)].slice(0, CC.FUND_MAX);
    else if (fx.list.total <= CC.FUND_MAX) fx.chosen = fx.list.funds.map((f) => f.id);
    fxUrl(); fxDraw();
  }
  const fxOf = (id) => fx.list.funds.find((f) => f.id === id);
  const fxPool = () => (fx.chosen ? fx.chosen.map(fxOf) : fx.list.funds);
  const plName = (id) => { const x = fx.list.policies && fx.list.policies.find((q) => q.id === id); return x ? `${t(x.company_name)}｜${x.name}` : id; };
  // 類型：數字是目前這一批（比較中的或整張保單）裡有幾檔；沒有的不能按
  function fxTypes() {
    const pool = fxPool(), n = (k) => (k === "all" ? pool.length : pool.filter((f) => f.type === k).length);
    if (fx.type !== "all" && !n(fx.type)) fx.type = "all";
    const box = fxEl().querySelector(".cx-fx-ty");
    box.innerHTML = FX_TYPES.map((k) => `<button type="button" data-fx-ty="${k}" aria-pressed="${fx.type === k}" ${n(k) ? "" : "disabled"}>${t(FX_NAME[k])}${curLang() === "en" ? ` (${n(k)})` : `（${n(k)}）`}</button>`).join("");
    box.querySelectorAll("[data-fx-ty]").forEach((b) => (b.onclick = () => { fx.type = b.dataset.fxTy; fx.table = null; fxDraw(); }));
  }
  function fxDraw() {
    if (!fx || !fx.list) return;
    fxTypes();
    const el = fxEl();
    el.querySelector("#cxFxAdd").hidden = !(fx.chosen && fx.list.total > CC.FUND_MAX);
    el.querySelector("#cxFxDiff").closest("label").hidden = !fx.chosen;
    return fx.chosen ? fxTable() : fxPick();
  }
  // 超過 10 檔：可以搜尋、依類型篩選的清單，勾 2–10 檔後按「比較」
  function fxPick() {
    const B = fxEl().querySelector("#cxFxB");
    B.innerHTML = `<div class="cx-fx-s"><input type="search" placeholder="${t("搜尋標的名稱或管理機構")}" aria-label="${t("搜尋")}" value="${esc(fx.q)}"></div>
      <div class="cx-fx-l" role="group" aria-label="${t("投資標的")}"></div>
      <div class="cx-exp-ft"><button class="btn primary lg" type="button" id="cxFxGo"></button></div>`;
    const list = B.querySelector(".cx-fx-l"), go = B.querySelector("#cxFxGo"), inp = B.querySelector("input");
    const sync = () => {
      const n = fx.picked.length, full = n >= CC.FUND_MAX;
      go.textContent = t("比較（{n}）", { n }); go.disabled = n < CC.MIN;
      list.querySelectorAll("input").forEach((x) => (x.disabled = full && !x.checked));
    };
    const paint = () => {
      const q = fx.q.trim().toLowerCase(), hit = fx.list.funds.filter((f) => (fx.type === "all" || f.type === fx.type) && (!q || `${f.name} ${f.manager || ""}`.toLowerCase().includes(q)));
      const item = (f) => `<label><input type="checkbox" value="${esc(f.id)}" ${fx.picked.includes(f.id) ? "checked" : ""}><span class="cx-fx-n" data-i18n-skip>${esc(f.name)}</span>
        <span class="cx-fx-m">${esc(t(f.type_name))}${f.cur ? `・${esc(f.cur)}` : ""}${f.risk != null ? `・RR${f.risk}` : ""}${fx.cross && f.policies.length > 1 ? `・<span class="cx-fx-both" data-info="${esc(f.policies.map(plName).join("\n"))}">${t("{n} 張保單可連結", { n: f.policies.length })}</span>` : ""}</span></label>`;
      // 跨商品（F137）：依保單分組，同一檔放在第一張有它的保單底下
      const body = !fx.cross ? hit.map(item).join("") : fx.list.policies.map((pl) => { const fs = hit.filter((f) => f.home === pl.id); return fs.length ? `<h3 class="cx-fx-gh">${esc(t(pl.company_name))}｜<span data-i18n-skip>${esc(pl.name)}</span>（${fs.length}）</h3>${fs.map(item).join("")}` : ""; }).join("");
      list.innerHTML = body || `<div class="empty">${t("沒有符合的標的")}</div>`;
      list.querySelectorAll("input").forEach((x) => (x.onchange = () => { fx.picked = x.checked ? fx.picked.concat(x.value) : fx.picked.filter((id) => id !== x.value); sync(); }));
      sync();
    };
    inp.oninput = () => { fx.q = inp.value; paint(); };
    go.onclick = () => { fx.chosen = fx.picked.slice(); fx.type = "all"; fxUrl(); fxDraw(); };
    paint();
  }
  async function fxTable() {
    const B = fxEl().querySelector("#cxFxB"), ids = fx.chosen.filter((id) => fx.type === "all" || fxOf(id).type === fx.type), seq = (fx.seq += 1);
    if (!fx.table || fx.table._ids !== ids.join()) {
      B.innerHTML = window.UI.loadingHTML();
      try { fx.table = Object.assign((await (fx.cross ? API.crossFundsTable(ids, { policies: fx.pids, roundingMode: st.roundingMode }) : API.fundsTable(ids, { policy: fx.pid, roundingMode: st.roundingMode }))).data, { _ids: ids.join() }); }
      catch (e) { if (fx && seq === fx.seq) B.innerHTML = window.UI.errorHTML(e); return; }
      if (!fx || seq !== fx.seq) return;
    }
    const T = fx.table, ps = T.products, text = (c) => (c.missing || c.na ? `<span class="cx-miss">${esc(t(c.display))}</span>` : val(c.display));
    const rowHTML = (r) => `<tr class="cx-r ${r.differs ? "diff" : ""}"><th scope="row" class="cx-rh"><span>${esc(t(r.label))}</span></th>${ps.map((p) => {
      const c = r.cells[p.id]; return `<td class="cx-c ${r.unit ? "num" : ""} k-${c.source.kind}" data-fxc="${esc(r.key)}|${esc(p.id)}" tabindex="0">${text(c)}</td>`; }).join("")}</tr>`;
    const none = []; let body = "";
    for (const g of T.groups) {
      const rows = g.rows.filter((r) => (!fx.diff || r.differs) && !(noValue(r) && none.push(r)));
      if (rows.length) body += `<tr class="cx-g"><th colspan="${ps.length + 1}" scope="rowgroup"><span>${esc(t(g.label))}</span></th></tr>${rows.map(rowHTML).join("")}`;
    }
    if (none.length) body += `<tr class="cx-g cx-none"><th colspan="${ps.length + 1}" scope="rowgroup"><span><button type="button" class="cx-x" id="cxFxNone" aria-expanded="${fx.none}">${ICON.caret}${t("條款未載明（{n}）", { n: none.length })}</button></span></th></tr>${fx.none ? none.map(rowHTML).join("") : ""}`;
    if (!body) body = `<tr><td colspan="${ps.length + 1}"><div class="empty">${t("這幾檔的欄位都一樣")}</div></td></tr>`;
    // 跨商品（F137）：欄頭上面一行是類型與來自哪張保單；2 張以上寫「2 張保單」，滑鼠移上去看名稱
    const from = (p) => (!fx.cross ? "" : p.policies.length > 1 ? `・<span class="cx-fx-both" tabindex="0" data-info="${esc(p.policies.map((x) => `${t(x.company_name)}｜${x.name}`).join("\n"))}">${t("{n} 張保單", { n: p.policies.length })}</span>` : `・<span data-i18n-skip>${esc(p.policies[0].name)}</span>`);
    const head = `<tr><th class="cx-corner" scope="col"></th>${ps.map((p) => `<th scope="col" class="cx-h"><span class="cx-co">${esc(t(p.company_name))}${from(p)}</span><span class="cx-name" data-i18n-skip>${esc(p.name)}</span></th>`).join("")}</tr>`;
    const old = B.querySelector(".cx"), keep = old && { top: old.scrollTop, left: old.scrollLeft };
    B.innerHTML = `<div class="cx" style="--n:${ps.length};--lab:${labelEm(T)}"><table class="cx-t ${ps.length >= 9 ? "dense" : ""}"><thead>${head}</thead><tbody>${body}</tbody></table></div>`;
    if (keep) { const box = B.querySelector(".cx"); box.scrollTop = keep.top; box.scrollLeft = keep.left; }
    const nb = B.querySelector("#cxFxNone"); if (nb) nb.onclick = () => { fx.none = !fx.none; fxTable(); };
    B.querySelectorAll("[data-fxc]").forEach((td) => {
      const open = () => { const [key, id] = td.dataset.fxc.split("|"), x = T.products.find((q) => q.id === id); openCell(key, id, null, T, Object.assign(fx.cross ? { pid: x.rep.id, name: x.rep.name } : { pid: fx.pid, name: fx.name }, { fund: x.name })); };   // 跨商品：開值取自的那份說明書
      td.onclick = open; td.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } };
    });
  }

  // ================= 網站裡的 PDF 檢視器（F69、F78） =================
  // 經 /api/pdf 轉送（pdf.js 不能跨網域讀保險公司的檔）。分段抓：第一段放得下整份條款；更大的檔（說明書最大 18 MB）只抓要看的那幾頁用到的段落。
  const PDF_HEAD = 1280 * 1024, PDF_PART = 1536 * 1024, PDF_WAIT = 30000;   // 前兩個跟 api/pdf.js 的 HEAD、PART 一樣
  const PDF_V = 2;   // 換過檔案空間裡的 PDF（F74、F78）就加 1：瀏覽器會留舊的段落 7 天，網址不變會跟新的接不起來
  const pdfHeads = new Map(), pdfDocs = new Map(), pdfBlocked = new Set();   // key 是「商品|文件」；pdfBlocked 是正式網站抓不到的（F74）
  async function pdfPart(pid, doc, k, size, priority = "auto") {
    const url = `/api/pdf?id=${encodeURIComponent(pid)}&doc=${encodeURIComponent(doc)}&part=${k}${k ? `&size=${size}&kb=${PDF_PART / 1024}` : ""}&v=${PDF_V}`;
    const get = async () => {
      const r = await fetch(url, { priority });
      if (!r.ok) { const j = await r.json().catch(() => ({})); throw Object.assign(new Error(j.error || "http"), { code: j.error }); }
      return { buf: new Uint8Array(await r.arrayBuffer()), size: +r.headers.get("x-pdf-size") };
    };
    try { return await get(); } catch (e) { if (e.code && e.code !== "upstream_error") throw e; return get(); }   // 連線不穩再試一次
  }
  /** 記住 Promise，失敗的不留（下次重試）；超過 max 丟掉最舊的。 */
  function keep(map, key, max, make, drop) {
    let p = map.get(key); if (p) { map.delete(key); map.set(key, p); return p; }
    p = make(); map.set(key, p); p.catch(() => { if (map.get(key) === p) map.delete(key); });
    if (map.size > max) { const [k0, p0] = map.entries().next().value; map.delete(k0); if (drop) p0.then(drop, () => {}); }
    return p;
  }
  // 保險公司擋伺服器、檔案空間也還沒有的，網站裡放一份（F114，data/site-pdf.json）：直接讀，不經 /api/pdf
  let sitePdfP = null;
  const sitePdf = () => (sitePdfP = sitePdfP || fetch("data/site-pdf.json").then((r) => (r.ok ? r.json() : {})).catch(() => ({})));
  const pdfHead = (pid, doc, priority) => keep(pdfHeads, `${pid}|${doc}`, 12, async () => {
    if ((await sitePdf())[`${pid}|${doc}`]) throw new Error("site");   // 放在網站裡的不經 /api/pdf：預先讀時也不去要，不然會被記成打不開、點了改開官網（F178）
    return pdfPart(pid, doc, 0, 0, priority).catch((e) => { if (e.code === "blocked") pdfBlocked.add(`${pid}|${doc}`); throw e; });
  });
  // cMap：很多銀行、保險公司的 PDF 用預先定義的中文字碼（UniCNS、ETen-B5…），字型檔內嵌了也要這份對照表才知道是哪個字；沒給就整頁一個中文字都畫不出來（使用者 2026-12-21 回報兆豐的 DM）。
  // pdf.js、對照表、標準字型都放在網站裡（vendor/pdfjs/），不靠外部 CDN
  const PDF_BASE = new URL("vendor/pdfjs/", document.baseURI).href;
  const openDoc = (o) => { const lib = window.pdfjsLib; lib.GlobalWorkerOptions.workerSrc = R.LIB.pdfw; return lib.getDocument({ cMapUrl: `${PDF_BASE}cmaps/`, cMapPacked: true, standardFontDataUrl: `${PDF_BASE}standard_fonts/`, ...o }); };
  /** 商品文件 → pdf.js 的文件物件；同一份只開一次（換格子再開不用重讀）。 */
  const loadPdf = (pid, doc, url) => keep(pdfDocs, `${pid}|${doc}`, 4, async () => {
    const local = /^data\/clauses\/insinfo\//.test(url || "") ? url.replace(/#.*$/, "") : (await sitePdf())[`${pid}|${doc}`];   // 觀測站條款（F77）與 data/site-pdf/（F114）就在網站裡
    if (local) { await R.loadScript(R.LIB.pdf); return openDoc({ url: local }).promise; }
    const [head] = await Promise.all([pdfHead(pid, doc), R.loadScript(R.LIB.pdf)]);
    const lib = window.pdfjsLib;
    if (head.size <= PDF_HEAD) return openDoc({ data: head.buf.slice() }).promise;   // slice：pdf.js 會把資料整塊移走
    const parts = new Map(), range = new lib.PDFDataRangeTransport(head.size, head.buf.slice());
    const part = (k) => (k === 0 ? Promise.resolve(head) : keep(parts, k, Infinity, () => pdfPart(pid, doc, k, head.size)));
    const at = (pos) => (pos < PDF_HEAD ? 0 : 1 + Math.floor((pos - PDF_HEAD) / PDF_PART)), startOf = (k) => (k === 0 ? 0 : PDF_HEAD + (k - 1) * PDF_PART);
    // pdf.js 開檔時一定會讀檔尾的目錄與檔頭附近的頁面清單，而且讀完一段才知道下一段：先同時抓這幾段，不用一段等一段
    const last = at(head.size - 1), ahead = [...new Set([last, 1, last - 1, 2, last - 2])].filter((k) => k > 0 && k <= last);
    ahead.forEach((k) => part(k).catch(() => {}));
    const task = openDoc({ range, disableAutoFetch: true, disableStream: true });
    range.requestDataRange = async (begin, end) => {
      try {
        const ks = []; for (let k = at(begin); k <= at(end - 1); k++) ks.push(k);
        const got = await Promise.all(ks.map(part)), out = new Uint8Array(end - begin);
        got.forEach(({ buf }, i) => { const s0 = startOf(ks[i]), a = Math.max(begin, s0), b = Math.min(end, s0 + buf.length); out.set(buf.subarray(a - s0, b - s0), a - begin); });
        range.onDataRange(begin, out);
      } catch (e) { pdfDocs.delete(`${pid}|${doc}`); task.destroy(); }   // 抓不到就整份作廢，檢視器顯示打不開、下次重新讀
    };
    return task.promise;
  }, (d) => d.destroy());

  // 先畫要看的那一頁，其他頁捲到附近才讀；hl 是要用螢光筆畫的數字或關鍵詞（0–1 比例座標，F80）。打不開或超過 PDF_WAIT 就給「開原檔」。
  async function openPdf({ pid, doc, page, url, name, hl, find, want, seek }) {
    const raw = url ? url.replace(/#.*$/, "") : "";
    if (raw && pdfBlocked.has(`${pid}|${doc}`)) { window.open(url, "_blank", "noopener"); return; }   // 已經知道這裡打不開：直接開保險公司的原檔
    const orig = (cls) => (raw ? `<a class="btn ${cls}" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${t("開原檔")} ↗</a>` : "");
    const body = R.openTop({ title: `<span data-i18n-skip>${esc(name)}</span>`, cls: "cx-pdf",
      body: `<div class="cx-pdf-bar"><span class="cx-pdf-pg tnum" id="cxPdfPg"></span>${orig("ghost")}</div><div class="cx-pdf-view" id="cxPdfView"><div class="cx-pdf-msg">${t("載入中…")}</div></div>` });
    const view = body.querySelector("#cxPdfView"), pg = body.querySelector("#cxPdfPg");
    const alive = () => document.body.contains(view);
    let pdf, n, target, vp0, timer, plain = false; const marks = {};   // plain：標的名稱、人工核對過的位置照原樣畫，不放大成整句
    (hl || []).forEach((h) => { marks[h.page] = h.rects; if (h.exact) plain = true; });
    const hits = Object.keys(marks).map(Number), goal = hits.length && !marks[page] ? Math.min(...hits) : page;   // 要畫的字可能在段落的下一頁
    try {
      const ready = (async () => {
        pdf = await loadPdf(pid, doc, url); n = pdf.numPages; target = Math.min(Math.max(1, goal || 1), n);
        const pp = await pdf.getPage(target); vp0 = pp.getViewport({ scale: 1 });
        // 沒有事先算好的位置（工作台的引用原文，F72）：在那一頁的文字裡找，只畫跟 want 一樣的數字或詞；找不到就只開到那一頁
        if (find && !(hl && hl.length)) { const rs = await findRects(pp, find, want).catch(() => []); if (rs.length) marks[target] = rs; }
        if (seek && !Object.keys(marks).length) for (const i of (seek.near ? [target, target + 1, target - 1] : Array.from({ length: seek.pages || 1 }, (_, k) => target + k)).filter((x) => x >= 1 && x <= n)) {   // F178：那一頁（或往後幾頁、前後一頁）找得到才畫
          const p1 = i === target ? pp : await pdf.getPage(i), rs = await seekRects(p1, seek).catch(() => []);
          if (rs.length) { marks[i] = rs; if (seek.plain || typeof seek.list[0] === "string") plain = true; target = i; vp0 = p1.getViewport({ scale: 1 }); break; }
        }
        // 一句話畫整句、表格只畫數字（F123）：用那一頁的字與位置把螢光筆放大到前後的標點；讀不到字就照原來的
        await Promise.all(Object.keys(marks).map(async (i) => { if (!plain && +i >= 1 && +i <= n) marks[i] = await spreadOn(pdf, +i, marks[i]).catch(() => marks[i]); }));
      })();
      await Promise.race([ready, new Promise((_, no) => { timer = setTimeout(() => no(new Error("timeout")), PDF_WAIT); })]);
    } catch (e) {
      pdfHeads.delete(`${pid}|${doc}`); pdfDocs.delete(`${pid}|${doc}`);   // 卡住的不留，下次重新讀
      if (alive()) view.innerHTML = `<div class="cx-pdf-msg"><div>${t("這份 PDF 沒辦法在這裡打開")}</div>${orig("primary")}</div>`;
      return;
    } finally { clearTimeout(timer); }
    if (!alive()) return;
    for (const i of Object.keys(marks)) marks[i] = PEN.tidy(marks[i], vp0.height / vp0.width);
    const W = Math.min(view.clientWidth - 32, 900), slots = [];
    const size = (sl, vp) => { sl.d.style.height = Math.round(vp.height * W / vp.width) + "px"; };
    view.innerHTML = "";
    for (let i = 1; i <= n; i++) {
      const d = document.createElement("div"), sl = { d, done: false }; d.className = "cx-pdf-page"; d.dataset.n = i; d.style.width = W + "px"; size(sl, vp0);   // 先照要看的那一頁的大小排，讀到那一頁再改
      const ms = marks[i] || [], tm = PEN.timing(ms.map((r) => r[2] - r[0]));   // 一筆接一筆，由左往右畫，全部不到 1 秒
      d.innerHTML = ms.map(([x0, y0, x1, y1], k) => `<i class="cx-pdf-hl" style="left:${x0 * 100}%;top:${y0 * 100}%;width:${(x1 - x0) * 100}%;height:${(y1 - y0) * 100}%;--d:${tm[k][0]}ms;--t:${tm[k][1]}ms"></i>`).join("");
      view.appendChild(d); slots.push(sl);
    }
    const draw = async (i) => {
      const sl = slots[i - 1]; if (sl.done) return; sl.done = true;
      try {
        const pp = await pdf.getPage(i); if (!alive()) return;
        const vp1 = pp.getViewport({ scale: 1 }), h0 = sl.d.offsetHeight, above = sl.d.offsetTop + h0 <= view.scrollTop; size(sl, vp1);
        if (above) view.scrollTop += sl.d.offsetHeight - h0;   // 上面的頁變高變矮時，正在看的地方不跳
        const vp = pp.getViewport({ scale: W / vp1.width * Math.min(window.devicePixelRatio || 1, 2) }), c = document.createElement("canvas"); c.width = vp.width; c.height = vp.height;
        sl.d.prepend(c); await pp.render({ canvasContext: c.getContext("2d"), viewport: vp }).promise; sl.ready = true; stroke(sl);
      } catch (e) { sl.done = false; const c = sl.d.querySelector("canvas"); if (c) c.remove(); }   // 這一頁沒讀到：再捲過來時重試
    };
    // 字畫好、而且捲到看得見了，才開始畫螢光筆（F80）
    const stroke = (sl) => { if (sl.ready && sl.seen) sl.d.classList.add("pen"); };
    const pens = new IntersectionObserver((es) => es.forEach((e) => { if (!e.isIntersecting) return; const sl = slots[+e.target.parentNode.dataset.n - 1]; pens.unobserve(e.target); sl.seen = true; stroke(sl); }), { root: view });
    const show = () => { const y = view.scrollTop + view.clientHeight / 3; let cur = 1; slots.forEach((sl, i) => { if (sl.d.offsetTop <= y) cur = i + 1; }); pg.textContent = t("第 {n} 頁／共 {m} 頁", { n: cur, m: n }); };
    view.addEventListener("scroll", show, { passive: true });
    // 捲到第一個要畫的字（在畫面上方約四分之一）；沒有要畫的就捲到那一頁的頂端
    const sl = slots[target - 1], first = (marks[target] || [])[0];
    view.scrollTop = sl.d.offsetTop + (first ? first[1] * sl.d.offsetHeight - view.clientHeight / 4 : -12);
    show();
    slots.forEach((x) => { const i = x.d.querySelector(".cx-pdf-hl"); if (i) pens.observe(i); });
    await draw(target); if (!alive()) return;   // 要看的那一頁先畫完，再畫旁邊的
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) draw(+e.target.dataset.n); }), { root: view, rootMargin: "800px 0px" });
    slots.forEach((x) => io.observe(x.d));
  }

  R.openClausePdf = openPdf;
  /** 那一頁的字（pdf.js 的文字與位置，頁面座標）交給 PEN.spread：在一句話裡的螢光筆換成整句，在表格裡的只畫數字（F123） */
  async function spreadOn(pdf, i, rects) {
    const pp = await pdf.getPage(i), vp = pp.getViewport({ scale: 1 }), items = [];
    if (vp.rotation % 180) return rects;   // 橫放的頁：字是直的，不改
    for (const x of (await pp.getTextContent()).items) {
      if (!x.str || !x.str.trim() || Math.abs(x.transform[1]) > 1e-3 || Math.abs(x.transform[2]) > 1e-3) continue;   // 直排、旋轉的字不算
      const [, , , , tx, ty] = x.transform, h = x.height || Math.abs(x.transform[3]) || 10, [ax, ay] = vp.convertToViewportPoint(tx, ty + h * 0.85), [bx, by] = vp.convertToViewportPoint(tx + x.width, ty - h * 0.15);
      items.push({ s: x.str, x0: Math.min(ax, bx), y0: Math.min(ay, by), x1: Math.max(ax, bx), y1: Math.max(ay, by) });
    }
    return PEN.spread(items, rects, vp.width, vp.height);
  }
  // 在一頁 PDF 的文字裡找一段話（不管空白、全半形），回傳裡面跟 want 一樣的數字或詞的位置（0–1 比例；PEN.words）；跨頁時找得到的開頭也算
  const sq = PEN.sq;
  async function findRects(pp, text, want0) {
    const vp = pp.getViewport({ scale: 1 }), items = (await pp.getTextContent()).items.filter((x) => x.str && x.str.trim()), want = sq(text.split(/…|\.{3,}/)[0]);
    let all = ""; const at = items.map((x) => { const a = all.length; all += sq(x.str); return [a, all.length]; });
    let i = -1, len = want.length;
    for (; len >= 8; len = Math.floor(len * 0.7)) { i = all.indexOf(want.slice(0, len)); if (i >= 0) break; }
    return i < 0 ? [] : rectsAt(vp, items, at, PEN.words(all.slice(i, i + len), want0).map(([p, q]) => [i + p, i + q]));
  }
  // 頁面的字串流裡第幾個字到第幾個字 → 方框（0–1 比例）
  function rectsAt(vp, items, at, ranges) {
    const out = [];
    for (const [p, q] of ranges) items.forEach((x, k) => { const [a, b] = at[k], s = Math.max(a, p), e = Math.min(b, q); if (e <= s) return;
      const ed = PEN.edges(sq(x.str)), [, , , , tx, ty] = x.transform, h = x.height || Math.abs(x.transform[3]) || 10;
      const [x0, y0] = vp.convertToViewportPoint(tx + x.width * ed[s - a][0], ty + h * 0.9), [x1, y1] = vp.convertToViewportPoint(tx + x.width * ed[e - a - 1][1], ty - h * 0.2);
      const r = [x0 / vp.width, y0 / vp.height, x1 / vp.width, y1 / vp.height], l = out[out.length - 1];
      if (l && l.p === p && Math.abs(l[1] - r[1]) < (r[3] - r[1]) / 2 && r[0] - l[2] < 0.02) l[2] = r[2]; else out.push(Object.assign(r, { p })); });   // 同一個詞被切成好幾段：接成一筆
    return out;
  }

  // 在一頁的字裡找 seek.list 的每一項（F178）：正規式畫第一處（all：每一處），字串（標的名稱）找全名，找不到就找前面六成以上
  async function seekRects(pp, { list, all: every }) {
    const vp = pp.getViewport({ scale: 1 }), items = (await pp.getTextContent()).items.filter((x) => x.str && x.str.trim());
    let all = ""; const at = items.map((x) => { const a = all.length; all += sq(x.str); return [a, all.length]; }), ranges = [];
    const put = (a, b) => { if (b > a && !ranges.some(([p, q]) => a < q && b > p)) ranges.push([a, b]); };
    for (const x of list) {
      const n0 = ranges.length;
      if (x instanceof RegExp) { for (const m of all.matchAll(new RegExp(x.source, "g"))) { put(m.index, m.index + m[0].length); if (!every) break; } continue; }
      const w = sq(x); for (let len = w.length; len >= Math.max(Math.min(4, w.length), Math.ceil(w.length * 0.6)); len--) { const i = all.indexOf(w.slice(0, len)); if (i >= 0) { put(i, i + len); break; } }
      if (ranges.length === n0) for (let len = w.length - 1; len >= 6; len--) { const i = all.indexOf(w.slice(0, len)); if (i >= 0 && at.some((q) => q[1] === i + len)) { put(i, i + len); break; } }   // 名稱的第二行被隔壁欄的字隔開：第一行剛好在一段字的結尾才算
    }
    return rectsAt(vp, items, at, ranges.sort((a, b) => a[0] - b[0]));
  }

  // 本機版有知識庫時，找這張商品條款裡的相關段落，放同樣的「條款原文」連結（F41）；正式網站回 local_only，什麼都不顯示
  const KB_Q = { surrender_schedule: "解約費用", front_fee: "保費費用", account_fee: "帳戶管理費", maint_fee: "保單維護費", death_type: "身故保險金", min_guarantee: "最低身故", coverage: "給付", payout: "撥回", bonus: "加值給付", withdrawal: "部分提領" };
  async function kbLink(el, p, row) {
    const url = p.docs && p.docs.clause;
    if (!url || st.tab !== "ins" || !KB_Q[row.key]) return;
    try {
      const r = await fetch(`api/kb/search?q=${encodeURIComponent(p.full_name + " " + KB_Q[row.key])}&k=2&company=${encodeURIComponent(p.company || "")}`, { headers: window.API.aiHeaders((R.AI && R.AI.code && R.AI.code()) || "") });
      if (!r.ok) return;
      const j = await r.json();
      const h = (j.results || []).find((x) => x.site_id === p.id && x.page != null);   // 別張商品的段落不算
      if (!el.isConnected || !h) return;
      el.innerHTML = srcLink("條款原文");
      el.firstElementChild.onclick = () => openPdf({ pid: p.id, doc: "clause", page: h.page, url: `${url.replace(/#.*$/, "")}#page=${h.page}`, name: `${t("條款")}｜${p.name}`, find: h.text, want: KB_Q[row.key] });
    } catch (e) { /* 沒有知識庫：不放連結 */ }
  }

  // ================= 取位與來源（不常駐在畫面上） =================
  function coTableHTML(profiles, lang, inTableIds) {
    const isEn = lang === "en";
    return `<div class="cx-co-wrap"><table class="cx-co-tbl"><thead><tr>
      <th scope="col">${t("公司")}</th>
      <th scope="col">${t("小數點標示規則與備註")}</th>
      <th scope="col">${t("官方來源")}</th>
    </tr></thead><tbody>${profiles.map((cp) => {
      const hasOv = cp.overrides && Object.keys(cp.overrides).length > 0;
      const inTbl = inTableIds && inTableIds.has(cp.id);
      const name = isEn ? (cp.nameEn || cp.nameZh) : (cp.nameZh || cp.nameEn);
      const sum = isEn ? (cp.summaryEn || cp.summaryZh) : (cp.summaryZh || cp.summaryEn);
      const note = isEn ? (cp.extraNotesEn || cp.extraNotesZh || "") : (cp.extraNotesZh || cp.extraNotesEn || "");
      const src = isEn ? (cp.sourceEn || cp.sourceZh || "") : (cp.sourceZh || cp.sourceEn || "");
      return `<tr>
        <td><div class="cx-co-name" data-i18n-skip>${esc(name)}</div>${hasOv || inTbl ? `<div class="cx-co-badges">${hasOv ? `<span class="cx-basis co">${esc(t("含公司例外"))}</span>` : ""}${inTbl ? `<span class="cx-basis cur">${esc(t("本表"))}</span>` : ""}</div>` : ""}</td>
        <td><div class="cx-co-sum" data-i18n-skip>${esc(sum)}</div>${note ? `<div class="cx-co-note" data-i18n-skip>${esc(note)}</div>` : ""}</td>
        <td><span class="cx-co-src" data-i18n-skip>${esc(src)}</span></td>
      </tr>`;
    }).join("")}</tbody></table></div>`;
  }

  function renderInfo(el, allOpen) {
    const T = st.table; if (!T || !el || !el.isConnected) return;
    const lang = curLang(), isEn = lang === "en";
    const mode = T.rounding_mode === "unified" ? "unified" : "company";
    const sec = (h, inner) => `<section class="cx-info"><h3>${t(h)}</h3>${inner}</section>`;
    const modeHTML = `<div class="seg cx-rmode" role="group" aria-label="${t("取位模式")}">
      <button type="button" data-rmode="company" aria-pressed="${mode === "company"}">${t("依各公司標示規則（預設）")}</button>
      <button type="button" data-rmode="unified" aria-pressed="${mode === "unified"}">${t("統一比較基準（台灣業內標準）")}</button>
    </div><p class="cx-rmode-desc">${t(mode === "unified"
      ? "全體商品統一套用台灣壽險業標準小數位，方便跨公司對齊比較。"
      : "依各壽險公司官網與商品條款實際小數標示慣例呈現；無公司例外者套用台灣業界標準。")}</p>`;
    const rulesHTML = `<dl class="cx-dl cx-rules-dl">${T.rounding_rules.map((r) => {
      const sc = isEn ? (r.scopeEn || r.scope) : r.scope;
      const tx = isEn ? (r.textEn || r.text) : r.text;
      const src = isEn ? (r.sourceEn || r.sourceZh || "") : (r.sourceZh || r.sourceEn || "");
      const badge = r.isCompanyOverride
        ? `<span class="cx-basis co">${esc(t("公司慣例"))}</span>`
        : mode === "unified"
          ? `<span class="cx-basis uni">${esc(t("統一基準"))}</span>`
          : `<span class="cx-basis std">${esc(t("業界標準"))}</span>`;
      return `<dt data-i18n-skip>${esc(sc)}</dt><dd><div class="cx-rule-main"><span data-i18n-skip>${esc(tx)}</span>${badge}</div>${src ? `<div class="cx-rule-src" data-i18n-skip>${esc(src)}</div>` : ""}</dd>`;
    }).join("")}</dl>`;
    const curCos = Array.isArray(T.company_rules) ? T.company_rules : [];
    const inTableIds = new Set(curCos.map((cp) => cp.id));
    const allProfiles = DR && DR.listCompanyProfiles ? DR.listCompanyProfiles() : [];
    const coHTML = (curCos.length
      ? `<p class="cx-co-sub">${t("目前表內 {n} 家公司", { n: curCos.length })}</p>${coTableHTML(curCos, lang, null)}`
      : `<p class="cx-co-sub">${t("目前為投資標的比較，費率與報酬率依投信投顧公會（SITCA）標準固定顯示 2 位小數。")}</p>`)
      + (allProfiles.length ? `<details class="cx-all-cos"${allOpen ? " open" : ""}><summary>${t("展開全網站 17 家壽險公司標示規則")}</summary>${coTableHTML(allProfiles, lang, inTableIds)}</details>` : "");
    el.innerHTML = sec("取位模式", modeHTML)
      + sec("資料日期", `<p class="tnum">${esc(T.as_of || "—")}</p>`)
      + (T.similarity_rule ? sec("相似條件", `<p data-i18n-skip>${esc(simText(T.similarity_rule.text))}</p>`) : "")
      + ((T.hidden_same || []).length ? sec("每張都一樣", `<dl class="cx-dl">${T.hidden_same.map((r) => `<dt>${esc(t(r.label))}</dt><dd>${val(r.display)}</dd>`).join("")}</dl>`) : "")
      + sec("取位規則", rulesHTML)
      + sec("各公司商品小數點標示規則對照表", coHTML)
      + sec("來源類別", `<div class="cx-kinds">${T.source_kinds.map((k) => `<span class="cx-kind k-${k.kind}">${esc(t(k.label))}</span>`).join("")}</div>`)
      + (Object.keys(T.formulas).length ? sec("計算方式", `<dl class="cx-dl">${Object.entries(T.formulas).map(([k, v]) => `<dt>${t(CC.FORMULA_LABEL[k] || k)}</dt><dd>${esc(t(v))}</dd>`).join("")}</dl>`) : "");
    el.querySelectorAll("[data-rmode]").forEach((b) => (b.onclick = async () => {
      const next = b.dataset.rmode;
      if (next === st.roundingMode) return;
      const det = el.querySelector(".cx-all-cos");
      const keepOpen = !!(det && det.open);
      await setRoundingMode(next);
      renderInfo(el, keepOpen);
      const active = el.querySelector(`[data-rmode="${next}"]`);
      if (active) active.focus();
    }));
  }

  function openInfo() {
    if (!st.table) return;
    R.openSheet({ title: t("取位與來源"), cls: "cx-sheet cx-info-sheet", mount: (el) => renderInfo(el, false) });
  }

  // ================= 投影模式（F63） =================
  function enterProjection() {
    document.documentElement.classList.add("projecting");
    if (!document.getElementById("cxProjX")) document.body.insertAdjacentHTML("beforeend", `<button class="btn cx-proj-x" id="cxProjX" type="button">${ICON.x}${t("結束投影")}</button>`);
    document.getElementById("cxProjX").onclick = () => exitProjection();
    try { if (document.documentElement.requestFullscreen && !document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {}); } catch (e) { /* 不支援全螢幕 */ }
  }
  function exitProjection(silent) {
    document.documentElement.classList.remove("projecting");
    const x = document.getElementById("cxProjX"); if (x) x.remove();
    if (!silent) try { if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {}); } catch (e) {}
  }
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && document.documentElement.classList.contains("projecting") && !document.querySelector("#layer .sheet, #layer .modal")) exitProjection(); });
  document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement && document.documentElement.classList.contains("projecting")) exitProjection(true); });
  window.addEventListener("hashchange", () => { if (R.current() !== "compare") { exitProjection(); const v = document.getElementById("view"); if (v) v.classList.remove("view-cx"); } });

  // ================= 匯出（F64） =================
  const stamp = () => { const d = new Date(), p = (x) => String(x).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };
  /** keys：只匯出這些欄位（F92）；不給（小助手直接說「匯出」）時 Excel 是全部、PDF 是畫面上的樣子 */
  async function exportAs(fmt, keys) {
    const T = st.table; if (!T) return;
    if (fmt === "pdf") return printPDF(keys);
    if (fmt === "actuarial" || fmt === "csv") return exportActuarial(fmt, T, keys);
    const title = T.kind === "funds" ? t("投資標的比較") : t("保險商品比較");
    const sheets = (await API.compareExport(T, { title, exported_at: stamp(), only: keys, lang: curLang(), t, tv })).data;
    R.previewXLSX(`${title}_${(T.as_of || "").slice(0, 10)}.xlsx`, sheets);   // 先預覽，按「下載 Excel」才存檔（跟 PDF 的列印預覽一樣）
  }
  /** 精算用匯出（F149–F153）：fmt "actuarial" 精算用 Excel（先預覽，長表只畫前 300 列）｜"csv" 長表 CSV（直接下載）。table 是比較表那一份資料（商品資料庫也用這個，F153）；keys 同 exportAs。投資標的表不做 */
  async function exportActuarial(fmt, T, keys) {
    if (!T || T.kind === "funds") return;
    const day = (T.as_of || "").slice(0, 10), o = { only: keys, exported_at: stamp(), lang: curLang(), t, tv };
    const name = `${t("保險商品比較")}_${day}`;   // 檔名不寫「精算用」（使用者 2026-12-20，F168）
    if (fmt === "csv") { const r = await API.actuarialCSV(T, o); R.saveFile(`${name}.csv`, r.data); return; }
    R.previewXLSX(`${name}.xlsx`, (await API.actuarialExport(T, o)).data, { limit: 300 });
  }
  R.exportActuarial = exportActuarial;
  // 先勾要匯出的欄位，再選 Excel、CSV 或 PDF（F92、F159：三顆同樣灰框白底；保險商品的 Excel 是精算用那一份、CSV 是長表；投資標的表沒有精算用格式，Excel 照舊、沒有 CSV）。分組跟畫面一樣，每張都沒有值的放最後；一開始勾的是畫面上看得到的欄位（只顯示差異時就是有差異的）。
  // 「AI 讀條款」那一組不列，所以也不會匯出。同一張表再打開時記得上次勾的（st.expOff，只在這一頁）
  function openExport() {
    const T = st.table; if (!T) return;
    const list = T.groups.filter((g) => g.id !== "ai"), none = list.flatMap((g) => g.rows).filter(noValue), sig = `${st.ids.join()}|${st.diff}`;
    const groups = list.map((g) => ({ label: t(g.label), rows: g.rows.filter((r) => !noValue(r)) })).concat({ label: t("條款未載明"), rows: none }).filter((g) => g.rows.length);
    const off = st.expOff && st.expOff.sig === sig ? st.expOff.keys : new Set(st.diff ? groups.flatMap((g) => g.rows).filter((r) => !r.differs).map((r) => r.key) : []);
    st.expOff = { sig, keys: off };
    R.openSheet({ title: t("選擇要匯出的欄位"), modal: true, cls: "cx-exp", body: `
      <div class="cx-exp-a"><label class="cx-exp-g"><input type="checkbox" data-all>${t("全選")}</label><span class="tnum" aria-live="polite"></span></div>
      <div class="cx-exp-l">${groups.map((g, i) => `<section role="group" aria-label="${esc(g.label)}"><label class="cx-exp-g"><input type="checkbox" data-g="${i}">${esc(g.label)}${curLang() === "en" ? ` (${g.rows.length})` : `（${g.rows.length}）`}</label>
        <div class="cx-exp-f">${g.rows.map((r) => `<label><input type="checkbox" data-f="${esc(r.key)}"><span>${esc(t(r.label))}</span></label>`).join("")}</div></section>`).join("")}</div>
      <div class="cx-exp-ft"><button class="btn lg" type="button" data-exp="${T.kind === "funds" ? "xlsx" : "actuarial"}">${t("匯出 Excel")}</button>${T.kind === "funds" ? "" : `<button class="btn lg" type="button" data-exp="csv">${t("匯出 CSV")}</button>`}<button class="btn lg" type="button" data-exp="pdf">${t("匯出 PDF")}</button></div>`,
      mount: (el) => {
        const boxes = [...el.querySelectorAll("[data-f]")], all = el.querySelector("[data-all]"), heads = [...el.querySelectorAll("[data-g]")], of = (h) => [...h.closest("section").querySelectorAll("[data-f]")];
        const tri = (b, list) => { const n = list.filter((x) => x.checked).length; b.checked = n === list.length; b.indeterminate = n > 0 && n < list.length; return n; };
        const paint = () => {
          boxes.forEach((b) => (b.checked = !off.has(b.dataset.f))); heads.forEach((h) => tri(h, of(h)));
          const n = tri(all, boxes); el.querySelector(".cx-exp-a span").textContent = `${n}／${boxes.length}`;
          el.querySelectorAll("[data-exp]").forEach((b) => (b.disabled = !n));
        };
        const set = (list, on) => { list.forEach((b) => (on ? off.delete(b.dataset.f) : off.add(b.dataset.f))); paint(); };
        boxes.forEach((b) => (b.onchange = () => set([b], b.checked)));
        heads.forEach((h) => (h.onchange = () => set(of(h), h.checked)));
        all.onchange = () => set(boxes, all.checked);
        el.querySelectorAll("[data-exp]").forEach((b) => (b.onclick = () => { const keys = boxes.filter((x) => x.checked).map((x) => x.dataset.f); R.closeLayer(); exportAs(b.dataset.exp, keys); }));
        paint();
      } });
  }
  // 列印用的表頭與頁尾：只在列印時出現（畫面上不放說明文字）
  function drawPrintBits() {
    const T = st.print || st.table, wrap = document.getElementById("cxWrap"); if (!T || !wrap) return;
    const lang = curLang(), isEn = lang === "en";
    const title = T.kind === "funds" ? t("投資標的比較") : t("保險商品比較");
    const modeLabel = T.rounding_mode === "unified" ? t("統一比較基準（台灣業內標準）") : t("依各公司標示規則（預設）");
    const ruleSummary = T.rounding_rules.map((r) => `${esc(isEn ? (r.scopeEn || r.scope) : r.scope)} ${esc(isEn ? (r.textEn || r.text) : r.text)}`).join(isEn ? "; " : "；");
    wrap.insertAdjacentHTML("afterbegin", `<header class="cx-print-h"><h2>${esc(title)}</h2><span>${t("資料日期")} ${esc(T.as_of || "")}${T.similarity_rule ? `｜${t("相似條件")}：<span data-i18n-skip>${esc(simText(T.similarity_rule.text))}</span>` : ""}</span></header>`);
    wrap.insertAdjacentHTML("beforeend", `<footer class="cx-print-f">
      <p class="cx-rnd">${t("取位模式")}：${esc(modeLabel)}${ruleSummary ? `｜${t("取位")}：<span data-i18n-skip>${ruleSummary}</span>` : ""}</p>
      <section class="cx-src"><h2>${t("附錄：資料來源")}</h2><ol>${sourceItems(T, isEn)}</ol>${T.source_kinds.some((k) => k.kind === "mock" || k.kind === "assumption") ? `<p>${t("標「模擬」「假設」的數字不是真實資料")}</p>` : ""}</section></footer>`);
  }
  // 資料來源：印出來的列用到的每一份文件（全名、文號或日期、頁碼），文件名稱可以點開原檔
  function sourceItems(T, isEn) {
    const rows = T.groups.flatMap((g) => g.rows).filter((r) => st.print || !st.diff || r.differs), sep = isEn ? ", " : "、", seen = new Set();
    return CC.sourceDocs(T, rows).map((d) => {
      const name = d.doc ? `<span data-i18n-skip>《${esc(d.title)}》</span>${d.doc === "registry" ? "" : esc(t(d.name))}` : d.banks && !isEn ? esc(d.banks + d.name.replace(/^銀行/, "")) : `${d.banks ? `<span data-i18n-skip>${esc(d.banks)}</span> ` : ""}${esc(t(d.name))}`;
      const link = d.doc && d.url ? `<a href="${esc(d.url)}" target="_blank" rel="noopener noreferrer">${name}</a>` : name;
      const meta = [d.filing && `<span data-i18n-skip>${esc(d.filing)}</span>`, d.date && esc(t(d.doc === "clause" ? "{d} 版" : d.doc === "prospectus" ? "{d} 發行" : d.doc === "registry" || d.doc === "cost" ? "{d} 備查" : "{d}", { d: d.date }))].filter(Boolean);
      const li = `${d.doc === "registry" ? `${esc(t(d.name))}${isEn ? ": " : "："}` : ""}${link}${d.parts.length ? `${isEn ? " – " : "－"}${d.parts.map((x) => esc(t(x))).join(sep)}` : ""}${meta.length ? (isEn ? ` (${meta.join(", ")})` : `（${meta.join("，")}）`) : ""}${d.pages.length ? (isEn ? `, p. ${d.pages.join(", ")}` : `，第 ${d.pages.join("、")} 頁`) : ""}`;
      return seen.has(li) ? "" : seen.add(li) && `<li>${li}</li>`;   // 好幾張商品共用同一份上架清單時只列一次
    }).join("");
  }
  // keys：印之前把表格換成只有這些欄位，印完換回原本的（捲動位置也放回去）
  function printPDF(keys) {
    const v = document.getElementById("view"), box = () => v.querySelector("#cxTable"), at = keys && box() && [box().scrollTop, box().scrollLeft, window.scrollY];
    if (at) { st.print = CC.pickRows(st.table, keys); drawTable(v); }
    document.documentElement.classList.add("print-cx");
    const done = () => {
      document.documentElement.classList.remove("print-cx"); window.removeEventListener("afterprint", done);
      if (!st.print) return;
      st.print = null; if (!box()) return;
      drawTable(v); box().scrollTop = at[0]; box().scrollLeft = at[1]; window.scrollTo(window.scrollX, at[2]);
    };
    window.addEventListener("afterprint", done);
    R.audit("匯出檔案", "比較表 PDF");
    setTimeout(() => { window.print(); setTimeout(done, 1000); }, 50);
  }

  // ================= 商品開發分頁：規格定位（js/position.js，F90） =================
  function drawDev(v, panel) {
    R.positionView(panel, st.ids, (ids) => go({ tab: "ins", ids }));
  }

  // ================= 給小助手（js/assistant.js）用的操作介面 =================
  R.compareCtl = {
    hasFunds: SHOW_FUNDS,
    state: () => ({ tab: st.tab, ids: st.ids.slice(), wb: st.wb, diff: st.diff, blank: st.blank, roundingMode: st.roundingMode, on: R.current() === "compare" }),
    open: (ids, o = {}) => nav(hashOf({ tab: o.tab || "ins", ids: ids.slice(0, CC.MAX), wb: o.wb || null, diff: false })),
    openFunds: (ids) => SHOW_FUNDS && nav(hashOf({ tab: "funds", ids: ids && ids.length >= 2 ? ids : [], wb: null, diff: false })),
    add: (ids) => { const next = st.ids.concat(ids.filter((x) => !st.ids.includes(x))).slice(0, CC.MAX); go({ ids: next }); return next.length - st.ids.length; },
    remove: (ids) => { const next = st.ids.filter((x) => !ids.includes(x)); if (next.length < CC.MIN) return 0; go({ ids: next }); return st.ids.length - next.length; },
    onlyDiff: (on) => { if (R.current() === "compare") setDiff(on); else { st.diff = !!on; } },
    setRoundingMode: (m) => setRoundingMode(m),
    projection: (on) => (on ? enterProjection() : exitProjection()),
    exportAs: (fmt, keys) => exportAs(fmt, keys),   // keys：小助手照「只要比較利率」挑的欄位
    table: () => st.table,
    focus: (key) => focusRow(key),
    ready: () => (isReady() ? Promise.resolve(true) : waitDraw()),
    next: () => waitDraw(),
  };
})();
