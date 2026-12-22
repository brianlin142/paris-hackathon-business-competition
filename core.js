/* core.js — 狀態、工具、AI、匯出、介面元件、路由 */
(function () {
  const T = (s, vars) => window.I18N.t(s, vars); // 介面文字翻譯（js/i18n.js）；這個檔案的 t 常被當區域變數，所以用 T
  const D = window.RADAR_DATA;
  const R = (window.R = {});
  R.D = D;

  // ---------- utils ----------
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  R.esc = esc;
  R.$ = (sel, root = document) => root.querySelector(sel);
  R.$$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  R.fmt = (n, d = 0) => (n == null || isNaN(n) ? "—" : Number(n).toLocaleString("zh-TW", { minimumFractionDigits: d, maximumFractionDigits: d }));
  // 數量＋單位：中文「128 張」「3 家」；英文「128 products」「3 banks」（1 用單數）。只改顯示，資料仍是數字
  const COUNT_UNIT = { product: ["張", "product", "products"], bank: ["家", "bank", "banks"] };
  R.count = (n, kind) => { const u = COUNT_UNIT[kind]; return window.I18N.lang === "en" ? `${R.fmt(n)} ${u[n === 1 ? 1 : 2]}` : `${R.fmt(n)} ${u[0]}`; };
  R.sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  R.uid = () => Math.random().toString(36).slice(2, 9);
  R.now = () => { const d = new Date(); const p = (x) => String(x).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };
  R.daysAgo = (ds) => Math.round((new Date(D.TODAY) - new Date(ds)) / 86400000);
  R.dateLabel = (ds, wd = true) => { const d = new Date(ds + "T00:00:00"); return `${ds.replace(/-/g, "/")}${wd ? " 週" + "日一二三四五六"[d.getDay()] : ""}`; };
  R.shiftDate = (ds, days) => { const d = new Date(ds + "T00:00:00"); d.setDate(d.getDate() + days); const p = (x) => String(x).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
  R.REAL = D.REAL || null; // insurance-intel 匯出的真實資料（real-data.js）
  R.pname = (p) => (p.short && p.auto ? p.short : p.name.replace("（示範）", ""));

  // ---------- data access ----------
  // hidden：被真實資料取代的模擬情報（例如模擬的宣告利率新聞），不出現在列表，但舊的引用編號仍可點開
  R.allNews = () => D.NEWS.filter((n) => !n.hidden).concat(S.newsExtra || []).sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : a.id < b.id ? 1 : -1));
  R.allProducts = () => D.PRODUCTS.concat(S.productsExtra || []);
  R.news = (id) => D.NEWS.concat(S.newsExtra || []).find((n) => n.id === id);
  R.prod = (id) => R.allProducts().find((p) => p.id === id);
  R.co = (id) => D.COMPANIES.find((c) => c.id === id);
  R.coName = (id) => (R.co(id) || {}).name || id;
  R.line = (id) => D.LINES[id];
  R.lineColor = (id) => `var(--s${(D.LINES[id] || { slot: 8 }).slot})`;
  R.reg = (id) => D.REGS.find((g) => g.id === id);
  R.idea = (id) => D.IDEAS.concat(S.ideasExtra || []).find((g) => g.id === id);
  // 宣告利率序列：模擬資料是 {p: 商品id, v}；真實資料是每家公司的中位數 {co, label, v}，不對應單一商品
  R.rateCo = (r) => r.co || (R.prod(r.p) || {}).co;
  R.rateName = (r) => r.label || `${R.coName(R.rateCo(r))}｜${R.pname(R.prod(r.p))}`;
  R.latestRate = (pid) => { const r = D.RATES.find((x) => x.p === pid); return r ? r.v[r.v.length - 1] : (R.prod(pid) || {}).declared; };

  // ---------- 重點摘要（爬蟲的摘要欄位 → 模擬摘要 → 原文主旨） ----------
  const MS = () => window.MOCK_SUMMARY || { news: {}, regs: {} };
  const realSum = (x) => (x.summary || "").trim(); // 爬蟲之後提供的摘要欄位（見後端交接文件）
  R.firstSentence = (s) => {
    s = String(s || "").trim();
    const en = window.I18N.lang === "en" && window.I18N.tr(s); // 英文模式：整段有英文就取英文的第一句
    if (en) { const m = en.match(/^.+?[.!?](?=\s|$)/); return m ? m[0] : en; }
    const i = s.search(/[。！？]/); return i >= 0 ? s.slice(0, i + 1) : s;
  };
  R.newsSummary = (n) => realSum(n) || MS().news[n.id] || n.gist || "";
  R.regSummary = (g) => realSum(g) || (MS().regs[g.id] || {}).sum || g.gist || (/規則判讀/.test(g.analysis || "") ? "" : g.analysis) || "";
  R.regLine = (g) => (MS().regs[g.id] || {}).line || R.firstSentence(R.regSummary(g));
  // 重點法規：長期重點（手動指定）＋近 30 天自動挑出最重要的一則（近 30 天沒有就放寬到 90 天）
  // 分數＝重要度 ×10＋跟商品設計有關的關鍵字 8 分＋越新越高（最多 10 分）；只跟產險有關的不列入
  R.REG_PINNED = ["G1"];
  const REG_KW = /商品|保單|給付|保險金|投資型|分紅|年金|利率|清償|資本|IFRS|ICS|外幣|高齡|適合度/;
  R.regScore = (g) => (g.imp || 3) * 10 + (REG_KW.test(g.t + (g.gist || "")) ? 8 : 0) + Math.max(0, 10 - R.daysAgo(g.d) / 3);
  R.topRegs = (n = 1) => {
    const ok = (g, days) => R.daysAgo(g.d) <= days && !R.REG_PINNED.includes(g.id) && !/財產保險/.test(g.t);
    let c = D.REGS.filter((g) => ok(g, 30));
    if (!c.length) c = D.REGS.filter((g) => ok(g, 90));
    return c.sort((a, b) => R.regScore(b) - R.regScore(a) || (a.d < b.d ? 1 : -1)).slice(0, n);
  };
  R.featuredRegs = () => R.REG_PINNED.map(R.reg).filter(Boolean).concat(R.topRegs(1)).slice(0, 2);

  // ---------- state ----------
  const KEY = "radar-state-v1";
  const DEFAULT = {
    role: "pm", lang: "zh",
    watch: { co: ["cathay", "fubon", "kgi"], line: ["par", "mort"], kw: ["分紅", "宣告利率"], prod: [] },
    rules: [
      { id: "r1", type: "co_new", co: "cathay", label: "國泰有新商品或商品調整", on: true },
      { id: "r2", type: "rate_above", v: 4.3, label: "任一公司美元利變宣告利率 ≥ 4.30%", on: true },
      { id: "r3", type: "imp", v: 5, label: "任何重要性 5 的情報", on: true },
      { id: "r4", type: "keyword", kw: "房貸", label: "關鍵字「房貸」", on: true },
    ],
    freq: "即時", email: true, read: {}, fb: {}, comments: {}, assign: [],
    folders: [],
    reviews: {}, votes: {}, ideaComments: {}, audit: [], ai: { calls: 0, live: 0, demo: 0, inChars: 0, outChars: 0, by: {} },
    chats: [], tables: [], newsExtra: [], productsExtra: [], ideasExtra: [], ingested: [], cmp: [],
    sourcesOff: {}, users: [
      { id: "u1", perm: "編輯" }, { id: "u2", perm: "編輯" }, { id: "u3", perm: "檢視" }, { id: "u4", perm: "檢視" }, { id: "u6", perm: "檢視" }, { id: "u5", perm: "管理員" },
    ], tagsExtra: [], cats: null, budget: 3000,
  };
  let S;
  try { S = JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) { S = null; }
  if (!S || typeof S !== "object") S = JSON.parse(JSON.stringify(DEFAULT));
  for (const k in DEFAULT) if (!(k in S)) S[k] = JSON.parse(JSON.stringify(DEFAULT[k]));
  window.S = S;
  // 預設狀態用真實資料填：比較清單放法巴與兩張競品分紅、指派與收藏夾指向最新的高重要性情報
  const firstNews = (f) => (R.allNews().find(f) || {}).id;
  const DEMO_STATE = () => {
    const par = R.allProducts().filter((p) => p.line === "par");
    const cmp = [par.find((p) => p.co === "cardif"), ...par.filter((p) => p.co !== "cardif").slice(0, 2)].filter(Boolean).map((p) => p.id);
    const nRate = firstNews((n) => n.cat === "宣告利率"), nComp = firstNews((n) => n.cat === "競品新商品"), nReg = firstNews((n) => n.cat === "法規監理" && n.imp >= 4);
    return {
      cmp,
      assign: [nComp && { id: "a1", item: nComp, to: "u1", by: "u5", due: R.shiftDate(D.TODAY, 1), note: "請比較這批競品新商品和我們同險種商品的費用與機制，給我一頁摘要", done: false },
        nRate && { id: "a2", item: nRate, to: "u3", by: "u1", due: R.shiftDate(D.TODAY, 3), note: "評估各家宣告利率動向對我們美元商品的影響", done: false }].filter(Boolean),
      folders: [{ id: "f1", name: "分紅競品", items: cmp.slice(1).concat(nComp ? [nComp] : []) }, { id: "f2", name: "法規追蹤", items: nReg ? [nReg] : [] }],
    };
  };
  // 舊版瀏覽器資料裡指向模擬商品、模擬情報的紀錄全部清掉（模擬資料已移除）
  const okRef = (id) => !!(R.news(id) || R.prod(id) || R.reg(id) || R.idea(id) || (S.newsExtra || []).some((n) => n.id === id));
  if (!S.realOnly) { const d = DEMO_STATE(); Object.assign(S, d); S.newsExtra = []; S.productsExtra = (S.productsExtra || []).filter((p) => p.uploaded); S.ingested = []; S.realOnly = 1; }
  S.watch.prod = (S.watch.prod || []).filter((id) => R.prod(id));
  S.cmp = (S.cmp || []).filter((id) => R.prod(id));
  S.assign = (S.assign || []).filter((a) => okRef(a.item));
  S.folders = (S.folders || []).map((f) => Object.assign(f, { items: f.items.filter(okRef) }));
  S.watch.co = S.watch.co.filter((c) => R.co(c));
  // ---------- 追蹤公司（跟著登入帳號；之後改由後端存） ----------
  // S.follows[uid] = { 公司id: 追蹤時間 ISO }；S.readBy[uid] = { 通知id: 1 }
  S.follows = S.follows || {}; S.readBy = S.readBy || {};
  const uidNow = () => (R.session ? R.session.uid : null);
  R.readMap = () => { const u = uidNow(); return u ? (S.readBy[u] = S.readBy[u] || {}) : {}; };
  R.followMap = () => {
    const u = uidNow(); if (!u) return {};
    if (!S.follows[u]) { // 第一次：把舊版（存在這個瀏覽器、不分帳號）的追蹤清單轉給目前登入的人
      S.follows[u] = {}; const now = new Date().toISOString();
      (S.watch.co || []).filter((c) => R.co(c)).forEach((c) => { S.follows[u][c] = now; R.allNews().filter((n) => n.co.includes(c)).forEach((n) => (R.readMap()["news:" + n.id] = 1)); });
      R.save();
    }
    return S.follows[u];
  };
  R.isFollowing = (co) => !!R.followMap()[co];
  // 追蹤當下已經存在的新聞都標為已讀；之後才出現的新聞才算未讀
  R.follow = (co) => { const m = R.followMap(); if (m[co]) return; m[co] = new Date().toISOString(); R.allNews().filter((n) => n.co.includes(co)).forEach((n) => (R.readMap()["news:" + n.id] = 1)); R.save(); window.dispatchEvent(new CustomEvent("followchange")); };
  R.unfollow = (co) => { const m = R.followMap(); delete m[co]; R.save(); window.dispatchEvent(new CustomEvent("followchange")); };
  R.save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} };
  R.reset = () => { try { localStorage.removeItem(KEY); } catch (e) {} location.hash = "home"; location.reload(); };

  // 角色以 js/roles.js 的 getCurrentRole() 為準；沒有登入時用角色反查示範使用者
  const ROLE_USER = { pm: "u1", marketing: "u2", actuary: "u3", channel: "u4", investment: "u6", exec: "u5" };
  R.me = () => R.user(R.session ? R.session.uid : ROLE_USER[window.getCurrentRole()]); // R.user 會被 auth.js 換成讀個人資料的版本
  R.user = (id) => D.TEAM.find((t) => t.id === id) || { name: id, role: "" };

  R.audit = (action, target = "") => {
    S.audit.unshift({ ts: R.now(), u: R.me().name, uid: R.me().id, action, target });
    S.audit = S.audit.slice(0, 300);
    R.save();
  };

  // ---------- markdown + citations ----------
  const CITE_RE = /\[((?:(?:N|P|G|J)\d{1,3}[a-z0-9]*)(?:\s*[,，、]\s*(?:(?:N|P|G|J)\d{1,3}[a-z0-9]*))*)\]/g;
  // 編號（商品 P…、新聞 N…、法規 G…、點子 J…）是網站內部的代號，使用者看不懂：畫面上一律換成名稱或標題
  // （2026-12-15 使用者要求：商品 F116，新聞與法規 F119）。引用標記（[P540]、(N500)、（P540、G100））是 AI 的出處，查證要用，所以只在顯示時換。
  const RID = "[NPGJ]\\d{1,4}[a-z0-9]*";
  const REF_RE = new RegExp(`\\[([^\\]\\n]*)\\]|[（(]\\s*(${RID}(?:\\s*[,，、]\\s*${RID})*)\\s*[)）]|\\b${RID}\\b`, "g");
  const refList = (s) => String(s || "").split(/\s*[,，、]\s*/).map((x) => x.trim());
  const cut = (s, n = 18) => (s.length > n ? s.slice(0, n) + "…" : s);
  /** 編號的全名：商品名稱、新聞標題、法規標題；不認得回 "" */
  R.refTitle = (id) => { const x = String(id || ""); if (!new RegExp(`^${RID}$`).test(x)) return ""; const p = x[0] === "P" && R.prod(x), o = !p && (x[0] === "N" ? R.news(x) : x[0] === "G" ? R.reg(x) : x[0] === "J" ? R.idea(x) : null); return p ? R.pname(p) : o ? o.t || "" : ""; };
  /** 畫面上顯示的名字：商品名稱照全名，新聞、法規標題太長就截短 */
  R.refName = (id) => { const t = R.refTitle(id); return t && id[0] !== "P" ? cut(t) : t; };
  R.pidName = R.refName;   // F116 的舊名字
  // 一段一段（句號、分號、換行）處理：句子裡的編號換成名稱（新聞、法規加「」）；出處標記的，名稱這句已經寫了就拿掉，
  // 沒寫的交給 keep(ids)（純文字寫成「（名稱）」，R.md 留成 [P…] 變成可點的出處）。不認得的編號照舊。
  const inProse = (id) => (id[0] === "P" ? R.refName(id) : `「${R.refName(id)}」`);
  const refCore = (text, keep) => String(text || "").split(/(?<=[。；;！？!?\n])/).map((seg) => {
    const marks = [];
    let s = seg.replace(REF_RE, (m, br, pa) => {
      const ids = br != null ? refList(br) : pa != null ? refList(pa) : null;
      if (!ids) return R.refName(m) ? inProse(m) : m;
      if (!ids.every(R.refName)) return m;
      marks.push(ids); return `\u0000${marks.length - 1}\u0000`;
    });
    const seen = new Set();
    s = s.replace(/\s*\u0000(\d+)\u0000/g, (m, k) => {
      const left = marks[+k].filter((id) => { const n = R.refName(id), f = R.refTitle(id); return !s.includes(n) && !s.includes(f) && !seen.has(n); });
      left.forEach((id) => seen.add(R.refName(id)));
      return left.length ? keep(left) : "";
    });
    return s;
  }).join("");
  /** 純文字（小助手對話框、商品開發 AI 助手、查證訊息、複製、匯出）用 */
  R.refText = (text) => refCore(text, (ids) => `（${ids.map(R.refName).join("、")}）`)
    .replace(/\s*\[M-rates\]/g, `（${T("宣告利率")}）`).replace(/\s*\[M-[A-Za-z0-9_]+\]/g, `（${T("市場數據")}）`).replace(/\s*\[K\d+\]/g, `（${T("知識庫原文")}）`).replace(/\s*\[U-[A-Za-z0-9_]+\]/g, "");   // [U-guide]：網站導覽（F182），不是資料出處，不顯示
  R.pidText = R.refText;   // F116 的舊名字
  R.citeHTML = (id) => {
    const n = R.news(id), p = R.prod(id), g = R.reg(id), j = R.idea(id);
    const label = R.refName(id) || id;
    const title = n ? n.t : p ? `${R.coName(p.co)} ${p.name}` : g ? g.t : j ? j.t : "";
    return `<button class="cite" data-cite="${esc(id)}" title="${esc(title)}">${esc(label)}</button>`;
  };
  const inline = (s) => {
    // 先把編號整理好：句子裡的 P540、N500 → 名稱、標題；出處 (P540)、[N500] 這句沒寫到名稱的才留成可點的出處
    s = refCore(s, (ids) => `[${ids.join(",")}]`);
    s = esc(s);
    s = s.replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/`([^`]+)`/g, "<code>$1</code>");
    s = s.replace(CITE_RE, (m, ids) => ids.split(/\s*[,，、]\s*/).map(R.citeHTML).join(""));
    return s;
  };
  R.inline = inline;
  R.md = (src) => {
    const lines = String(src || "").replace(/\r/g, "").split("\n");
    let out = "", list = null, i = 0;
    const close = () => { if (list) { out += `</${list}>`; list = null; } };
    while (i < lines.length) {
      const l = lines[i];
      if (/^\s*\|.*\|\s*$/.test(l) && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1])) {
        close();
        const row = (x) => x.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
        const head = row(l); i += 2;
        let body = "";
        while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) { body += "<tr>" + row(lines[i]).map((c) => `<td>${inline(c)}</td>`).join("") + "</tr>"; i++; }
        out += `<table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table>`;
        continue;
      }
      let m;
      if ((m = l.match(/^(#{1,4})\s+(.*)/))) { close(); const lv = Math.min(3, m[1].length + 1); out += `<h${lv}>${inline(m[2])}</h${lv}>`; }
      else if (/^\s*(-{3,}|\*{3,})\s*$/.test(l)) { close(); out += "<hr>"; }
      else if ((m = l.match(/^\s*[-*•]\s+(.*)/))) { if (list !== "ul") { close(); out += "<ul>"; list = "ul"; } out += `<li>${inline(m[1])}</li>`; }
      else if ((m = l.match(/^\s*\d+[.)、]\s+(.*)/))) { if (list !== "ol") { close(); out += "<ol>"; list = "ol"; } out += `<li>${inline(m[1])}</li>`; }
      else if (!l.trim()) { close(); }
      else { close(); out += `<p>${inline(l)}</p>`; }
      i++;
    }
    close();
    return out;
  };

  // ---------- small components ----------
  R.simTag = (real) => (real ? `<span class="tag-real">${T("公開")}</span>` : `<span class="tag-sim">${T("模擬")}</span>`);
  R.impHTML = (n) => `<span class="imp l${n}" title="${T("重要性 {n}/5", { n })}" aria-label="${T("重要性 {n}/5", { n })}"><i></i><i></i><i></i><i></i><i></i></span>`;
  R.dirHTML = (d) => ({ neg: `<span class="dir neg">${T("▼ 對法巴不利")}</span>`, pos: `<span class="dir pos">${T("▲ 對法巴有利")}</span>`, neu: `<span class="dir neu">${T("● 中性觀察")}</span>` }[d] || "");
  R.lineChip = (id) => { const L = D.LINES[id]; return L ? `<span class="chip"><span class="sw" style="background:${R.lineColor(id)}"></span>${esc(T(L.name))}</span>` : ""; };
  R.coChip = (id) => `<button class="chip btnlike" data-open-co="${esc(id)}">${esc(R.coName(id))}</button>`;
  R.confHTML = (v) => { if (v == null) return ""; const low = v < 0.7; return `<span class="conf ${low ? "low" : ""}" title="${T("AI 抽取信心度 {p}%", { p: Math.round(v * 100) })}"><i><b style="width:${Math.round(v * 100)}%"></b></i>${Math.round(v * 100)}%</span>`; };
  R.aiMeta = (r, extra = "") => `<div class="ai-meta"><span><span class="tag-ai">${T("AI 產生")}</span> ${r && r.demo ? "示範回覆（預先產生）" : "即時產生"}${r && r.ms ? `・${(r.ms / 1000).toFixed(1)} 秒` : ""}${extra}</span><span>${T("僅供參考，決策前請點開來源查證")}</span></div>`;

  // ---------- toast / sheet / modal ----------
  let toastTimer;
  // act：提示上的按鈕，例如 { label: "復原", fn }；有按鈕時多停一下
  R.toast = (msg, act) => {
    let t = document.querySelector(".toast");
    if (!t) { t = document.createElement("div"); t.className = "toast"; t.setAttribute("role", "status"); document.body.appendChild(t); }
    t.textContent = msg; t.hidden = false;
    if (act) { const b = document.createElement("button"); b.type = "button"; b.textContent = act.label; b.onclick = () => { t.hidden = true; act.fn(); }; t.appendChild(b); }
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, act ? 6000 : 2600);
  };
  const layer = () => document.getElementById("layer");
  let lastFocus = null;
  R.closeLayer = () => { layer().innerHTML = ""; document.body.style.overflow = ""; if (lastFocus && lastFocus.focus) try { lastFocus.focus(); } catch (e) {} };
  // head：放在標題旁邊的元素（例如「追蹤這家公司」按鈕）
  R.openSheet = ({ title, sub = "", body = "", mount, modal = false, wide = false, cls = "", head = "" }) => {
    lastFocus = document.activeElement;
    layer().innerHTML = `<div class="scrim" data-close></div><section class="${modal ? "modal" : "sheet"} ${cls}" role="dialog" aria-modal="true" aria-label="${esc(title.replace(/<[^>]+>/g, ""))}" ${wide ? 'style="width:min(900px,100%)"' : ""}>
      <div class="sheet-h"><div class="stack" style="gap:4px;min-width:0"><div class="sheet-title"><h2>${title}</h2>${head}</div>${sub ? `<div class="row small muted">${sub}</div>` : ""}</div><button class="btn icon-btn ghost" data-close aria-label="${T("關閉")}">✕</button></div>
      <div class="sheet-b">${body}</div></section>`;
    document.body.style.overflow = "hidden";
    const el = layer().querySelector(".sheet-b");
    layer().querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", R.closeLayer));
    const btn = layer().querySelector(".sheet-h [data-close]"); if (btn) btn.focus();
    if (mount) mount(el);
    return el;
  };
  // 第二層：新聞／法規的中央彈出視窗可以疊在側邊欄（例如競爭公司）上面，關掉後回到側邊欄
  const top = () => document.getElementById("layer2") || document.body.appendChild(Object.assign(document.createElement("div"), { id: "layer2" }));
  let topFocus = null;
  R.closeTop = () => { if (!top().innerHTML) return; top().innerHTML = ""; if (!layer().innerHTML) document.body.style.overflow = ""; if (topFocus && topFocus.focus) try { topFocus.focus(); } catch (e) {} };
  R.openTop = ({ title, sub = "", body = "", mount, cls = "" }) => {
    topFocus = document.activeElement;
    top().innerHTML = `<div class="scrim top" data-close-top></div><section class="modal ${cls}" role="dialog" aria-modal="true" aria-label="${esc(title.replace(/<[^>]+>/g, ""))}">
      <div class="sheet-h"><div class="stack" style="gap:4px;min-width:0"><h2>${title}</h2>${sub ? `<div class="row small muted">${sub}</div>` : ""}</div><button class="btn icon-btn ghost" data-close-top aria-label="${T("關閉")}">✕</button></div>
      <div class="sheet-b">${body}</div></section>`;
    document.body.style.overflow = "hidden";
    top().querySelectorAll("[data-close-top]").forEach((b) => b.addEventListener("click", R.closeTop));
    const btn = top().querySelector(".sheet-h [data-close-top]"); if (btn) btn.focus();
    const el = top().querySelector(".sheet-b"); if (mount) mount(el); return el;
  };
  document.addEventListener("keydown", (e) => { if (e.key !== "Escape") return; if (top().innerHTML) R.closeTop(); else if (layer().innerHTML) R.closeLayer(); });

  // 新聞、法規共用的中央彈出視窗：標題、日期、重點摘要、來源、開啟原文、複製連結（foot 可放相關商品）
  R.openDetail = ({ title, date, summary, src, url, link, foot = "" }) => {
    const href = /^https?:\/\//i.test(url || "") ? url : null;
    R.openTop({ title: esc(title), sub: `<span class="tnum">${esc(R.dateLabel(date, false))}</span>`, cls: "detail", body: `
      <section class="d-sum" data-say-host data-say-gone data-say-pre="${esc(title)}"><h3>${T("重點摘要")}${summary && R.sayBtn ? R.sayBtn("d-say") : ""}</h3><p data-say-text>${esc(summary || T("摘要整理中，請開啟原文查看完整內容。"))}</p></section>
      ${src ? `<div class="d-src">${T("來源：")}${esc(src)}</div>` : ""}
      <div class="d-btns">${href ? `<a class="btn primary lg" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${T("開啟原文")} ↗</a>` : ""}<button class="btn lg" type="button" data-copy-link>${T("複製連結")}</button></div>
      ${foot}`,
      mount: (el) => {
        const b = el.querySelector("[data-copy-link]"); let timer;
        b.onclick = () => {
          const done = () => { b.textContent = T("已複製 ✓"); b.classList.add("copied"); clearTimeout(timer); timer = setTimeout(() => { b.textContent = T("複製連結"); b.classList.remove("copied"); }, 2000); R.toast(T("已複製")); };
          try { navigator.clipboard.writeText(href || link).then(done, () => R.textModal(T("複製連結"), href || link)); } catch (e) { R.textModal(T("複製連結"), href || link); }
        };
      } });
  };
  // 站內連結：例如 #intel?news=N509，打開網頁時直接跳出那一則
  R.shareLink = (route, key, id) => `${location.origin}${location.pathname}#${route}?${key}=${encodeURIComponent(id)}`;
  // 分頁：每頁 per 筆；pagerHTML 產生頁碼按鈕（data-page）
  R.paginate = (list, page, per = 30) => { const pages = Math.max(1, Math.ceil(list.length / per)); page = Math.min(Math.max(1, page || 1), pages); return { rows: list.slice((page - 1) * per, page * per), page, pages, total: list.length }; };
  R.pagerHTML = ({ page, pages }) => {
    if (pages <= 1) return "";
    const nums = []; for (let i = 1; i <= pages; i++) if (i === 1 || i === pages || Math.abs(i - page) <= 2) nums.push(i); else if (nums[nums.length - 1] !== "…") nums.push("…");
    return `<nav class="pager" aria-label="${T("分頁")}"><button type="button" data-page="${page - 1}" ${page === 1 ? "disabled" : ""} aria-label="${T("上一頁")}">‹</button>${nums.map((i) => i === "…" ? `<span>…</span>` : `<button type="button" data-page="${i}" ${i === page ? 'aria-current="page"' : ""}>${i}</button>`).join("")}<button type="button" data-page="${page + 1}" ${page === pages ? "disabled" : ""} aria-label="${T("下一頁")}">›</button></nav>`;
  };

  R.textModal = (title, text, note = "") => {
    R.openSheet({ title, modal: true, body: `${note ? `<p class="note">${note}</p>` : ""}<textarea id="tmText" rows="16" readonly>${esc(text)}</textarea><div class="row"><button class="btn primary" id="tmCopy">${T("複製全文")}</button></div>`,
      mount: (el) => { el.querySelector("#tmCopy").onclick = () => R.copy(text, el.querySelector("#tmText")); } });
  };
  R.copy = (text, fallbackEl) => {
    try {
      navigator.clipboard.writeText(text).then(() => R.toast(T("已複製")), () => { if (fallbackEl) { fallbackEl.select(); R.toast(T("請按 Ctrl+C 複製已選取內容")); } });
    } catch (e) { if (fallbackEl) { fallbackEl.select(); R.toast(T("請按 Ctrl+C 複製已選取內容")); } }
  };

  // ---------- AI ----------
  // 透過自己的伺服器（api/ai.js）呼叫 Claude；連不上伺服器或沒有團隊密碼時改用示範回覆
  const API = "api/ai", CODE_KEY = KEY + ":code";
  const AI = (R.AI = { live: false, checked: false, server: false, needCode: false });
  // 使用者選的模型（存在這個瀏覽器）；auto＝伺服器依任務挑選
  const MODEL_KEY = "radar-ai-model";
  AI.models = [];
  AI.model = () => { try { return localStorage.getItem(MODEL_KEY) || "auto"; } catch (e) { return "auto"; } };
  AI.setModel = (m) => { try { localStorage.setItem(MODEL_KEY, m); } catch (e) {} R.renderAIChip(); };
  AI.modelLabel = () => (AI.models.find((x) => x.id === AI.model()) || AI.models[0] || { label: "" }).label;
  AI.code = () => { try { return localStorage.getItem(CODE_KEY) || ""; } catch (e) { return ""; } };
  AI.setCode = async (code) => {
    try { if (code) localStorage.setItem(CODE_KEY, code); else localStorage.removeItem(CODE_KEY); } catch (e) {}
    await AI.init();
    return AI.live;
  };
  AI.init = () => (AI.ready = check());   // AI.ready：檢查完（AI.live 確定）時完成的 Promise
  const check = async () => {
    AI.live = false;
    try {
      const r = await fetch(API, { headers: { "x-access-code": AI.code() }, cache: "no-store" });
      if (r.ok) { const s = await r.json(); AI.server = !!s.ok; AI.needCode = !!s.needCode; AI.live = !!(s.ok && s.authorized); AI.models = s.models || []; AI.provider = s.provider; AI.providers = s.providers || []; AI.version = s.version || null; }
    } catch (e) {}
    AI.checked = true;
    R.renderAIChip();
  };
  const bump = (feature, inLen, outLen, live, r) => {
    S.ai.calls++; S.ai[live ? "live" : "demo"]++; S.ai.inChars += inLen; S.ai.outChars += outLen;
    S.ai.by[feature] = (S.ai.by[feature] || 0) + 1;
    if (r && r.provider) { // F42：各供應商的次數與 token（伺服器回報）
      const by = (S.ai.byProvider = S.ai.byProvider || {});
      const p = (by[r.provider] = by[r.provider] || { calls: 0, in: 0, out: 0, fallback: 0 });
      p.calls++; if (r.usage) { p.in += r.usage.in || 0; p.out += r.usage.out || 0; } if (r.fallback) p.fallback++;
    }
    R.save(); R.renderAIChip();
  };
  const ERR = { rate_limited: "AI 請求太頻繁或已達用量上限，請稍後再試。", overloaded: "AI 服務目前忙碌中，請稍後再試。", server_auth: "伺服器的 AI 金鑰無效，請管理者檢查 GEMINI_API_KEY、NVIDIA_API_KEY、GROQ_API_KEY、OLLAMA_API_KEY（或 ANTHROPIC_API_KEY）。", no_credit: "AI 供應商的額度用完了，請管理者加值或換一家供應商。", timeout: "AI 太久沒有回應，請再試一次。", refused: "AI 無法處理這段內容，請換個說法。", bad_request: "內容太長或格式有誤，請縮短後再試。", invalid_json: "AI 回覆格式無法解析，請再試一次。", empty_completion: "AI 沒有產生內容，請簡化問題。", upstream_error: "連線中斷，請再試一次。" };
  const toImage = (file) => new Promise((res, rej) => {
    if (file.size > 3 * 1024 * 1024) return rej({ code: "image_too_large" });
    const fr = new FileReader();
    fr.onload = () => { const [head, data] = String(fr.result).split(","); res({ media_type: head.slice(5, head.indexOf(";")), data }); };
    fr.onerror = () => rej({ code: "upstream_error" });
    fr.readAsDataURL(file);
  });
  const parseJSON = (t) => {
    const s = t.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
    try { return JSON.parse(s); } catch (e) {}
    const m = s.match(/[[{][\s\S]*[\]}]/);
    if (m) try { return JSON.parse(m[0]); } catch (e) {}
    throw { code: "invalid_json", text: t };
  };
  // 呼叫伺服器並讀取串流（實作在 js/api.js 的 API.chat）；onText 每次收到新文字時，帶入目前累積的全文
  const callAPI = async (body, onText, signal) => (await window.API.chat(body, { accessCode: AI.code(), onText, signal })).data;
  const cache = new Map(); // 同一個問題重複按時直接沿用結果（cache:false 的功能除外）
  // run({feature, prompt, json, tier, onText, signal, demo, cache, images, docs})；docs：{ q, prev } 請伺服器先附上條款段落（F84）
  AI.run = async (o) => {
    const t0 = performance.now();
    const promptText = typeof o.prompt === "string" ? o.prompt : o.prompt.map((m) => m.content).join("\n");
    if (AI.live) {
      try {
        const messages = typeof o.prompt === "string" ? [{ role: "user", content: o.prompt }] : o.prompt.map((m) => ({ role: m.role, content: String(m.content) }));
        const images = o.images ? await Promise.all([].concat(o.images).map(toImage)) : undefined;
        const key = o.cache === false || images ? null : JSON.stringify([o.tier, !!o.json, AI.model(), messages, o.docs]);
        let r = key && cache.get(key);
        if (r) { if (o.onText) o.onText({ text: r.text }); }
        else {
          r = await callAPI({ messages, tier: o.tier || "default", images, model: AI.model(), docs: o.docs }, o.json ? null : o.onText, o.signal);
          if (key) cache.set(key, r);
        }
        const res = o.json ? { data: parseJSON(r.text), text: r.text } : { text: r.text, truncated: r.truncated };
        res.ms = performance.now() - t0; res.demo = false;
        if (r.provider) { AI.last = { provider: r.provider, model: r.model, fallback: r.fallback }; res.provider = r.provider; res.model = r.model; }
        bump(o.feature, promptText.length, res.text.length, true, r);
        R.audit(`AI：${o.feature}`, "即時");
        return res;
      } catch (e) {
        if (e && e.code === "cancelled") throw e;
        if (e && (e.code === "unauthorized" || e.code === "no_key")) {
          AI.live = false; R.renderAIChip(); R.toast(T(e.code === "no_key" ? "伺服器尚未設定 API 金鑰，改用示範回覆" : "團隊密碼錯誤或已變更，改用示範回覆"));
        } else {
          const err = new Error(e && e.code === "image_too_large" ? "圖片太大（上限 3MB），請壓縮後再試，或改用 PDF／文字。" : ERR[e && e.code] || "AI 發生錯誤，請再試一次。"); err.code = e && e.code; err.partial = e && e.text; throw err;
        }
      }
    }
    // demo fallback
    let demo = typeof o.demo === "function" ? o.demo() : o.demo;
    if (demo == null) demo = o.json ? {} : "示範模式下沒有這題的預先回覆。點右上角頭像選單的「AI 設定」、輸入團隊密碼後，即可即時產生。";
    if (o.json) { await R.sleep(500 + Math.random() * 400); bump(o.feature, promptText.length, JSON.stringify(demo).length, false); return { data: JSON.parse(JSON.stringify(demo)), text: JSON.stringify(demo), demo: true, ms: performance.now() - t0 }; }
    const full = String(demo);
    if (o.onText) {
      const step = Math.max(8, Math.ceil(full.length / 24));
      for (let i = step; i < full.length + step; i += step) {
        if (o.signal && o.signal.aborted) { const err = { code: "cancelled", text: full.slice(0, i) }; throw err; }
        o.onText({ text: full.slice(0, Math.min(i, full.length)) });
        await R.sleep(35);
      }
    } else await R.sleep(450);
    bump(o.feature, promptText.length, full.length, false);
    return { text: full, demo: true, ms: performance.now() - t0 };
  };
  R.renderAIChip = () => {
    const c = document.getElementById("aiChip"); if (!c) return;
    c.classList.toggle("live", AI.live);
    const t = window.I18N.t;
    c.querySelector("span").textContent = t(AI.live ? "AI 即時連線" : !AI.checked ? "AI 檢查中…" : AI.server && AI.needCode ? "AI 未登入" : "AI 示範模式");
    c.title = (AI.live && AI.models.length ? t("AI 功能透過團隊伺服器即時產生・模型：{m}", { m: AI.modelLabel() }) : t(AI.live ? "AI 功能透過團隊伺服器即時產生" : AI.server && AI.needCode ? "輸入團隊密碼即可啟用即時 AI" : "未連上 AI 伺服器：AI 功能使用預先產生的示範回覆"))
      + (AI.live && AI.providerLine() ? "\n" + AI.providerLine() : "");
  };
  // F42：供應商順序與最近一次實際使用的供應商（AI 狀態與 AI 設定顯示）
  AI.providerLabel = (id) => ((AI.providers || []).find((p) => p.id === id) || { label: id }).label;
  AI.providerLine = () => {
    const t = window.I18N.t, list = (AI.providers || []).map((p) => p.label).join(" → ");
    if (!list) return "";
    let line = t("供應商順序：{l}", { l: list });
    if (AI.last) line += "・" + t("最近一次：{p}（{m}）", { p: AI.providerLabel(AI.last.provider), m: AI.last.model }) + (AI.last.fallback ? t("，前一家忙碌或失敗，已自動切換") : "");
    return line;
  };
  // compact context for prompts
  R.ctxNews = (list) => (list || R.allNews()).map((n) => `[${n.id}] ${n.d}｜${n.ai ? `${n.src}（AI 判讀，建議負責：${n.ai.owner}）` : n.auto ? `${n.src}（規則判讀）` : "公開報導"}｜${n.cat}｜公司:${n.co.map(R.coName).join("、") || "—"}｜戰場:${n.lines.map((l) => D.LINES[l].name).join("、")}｜重要性${n.imp}｜${n.t}｜摘要:${n.sum.join(" ")}｜影響:${n.impact.text}`).join("\n");
  R.ctxProducts = (list) => (list || R.allProducts()).map((p) => p.auto
    ? `[${p.id}] ${R.coName(p.co)}｜${p.name}｜${D.LINES[p.line].name}（${p.sub}）｜${p.cur}｜核准${p.launch}｜${p.status}｜前置費:${p.fees.front}｜解約費:${p.fees.surrender}｜給付:${p.coverage}｜身故型態:${p.deathType}｜撥回等機制:${p.dividend}｜條款特色:${p.pros.join("；")}｜注意:${p.cons.join("；")}｜資料:官網條款規則抽取（公開）`
    : p.shelf ? `[${p.id}] ${R.coName(p.co)}｜${p.name}｜${D.LINES[p.line].name}${p.sub ? `（${p.sub}）` : ""}｜${p.cur}｜上架銀行:${(p.banks || []).join("/")}｜宣告利率:${p.declared != null ? `${p.declared}%（${p.declaredMonth}）` : "—"}｜資料:銀行官網上架清單（公開，只有名稱與險種）`
    : `[${p.id}] ${R.coName(p.co)}｜${p.name}｜${D.LINES[p.line].name}｜${p.cur}｜上市${p.launch}｜${p.status}｜通路:${p.channel.join("/")}｜最低保費:${p.min}｜年齡:${p.age}｜繳費:${p.pay}｜前置費:${p.fees.front}｜管理費:${p.fees.admin}｜解約費:${p.fees.surrender}｜宣告利率:${R.latestRate(p.id) ?? "—"}｜預定利率:${p.predetermined ?? "—"}｜附約:${p.riders}｜標的數:${p.funds ?? "—"}｜客群:${p.segment}｜優勢:${p.pros.join("；")}｜弱點:${p.cons.join("；")}｜資料:${p.uploaded ? "使用者上傳、AI 抽取" : "公開"}`).join("\n");
  // 一般模式用的精簡商品清單（F85）：資料跟 R.ctxProducts 一樣，同公司同險種放一起、給付寫代號、跟費用欄重複的特色與注意不再寫一次
  const MISS = { 除外責任: "除外", 投保年齡: "年齡", 利率條款: "利率", 附約: "附約" };
  const DEATH = { "返還保單帳戶價值（年金型）": "年金型", "甲型（保額與帳戶價值取大）；乙型（保額加帳戶價值）": "甲乙型", "甲型（保額與帳戶價值取大）": "甲型", "乙型（保額加帳戶價值）": "乙型" };
  R.ctxProductsShort = (list) => {
    const all = list || R.allProducts(), cov = [], groups = new Map(), rest = all.filter((p) => !p.auto && !p.shelf);
    const none = (x) => x == null || x === "" || x === "—";
    const code = (x) => { if (none(x)) return "—"; let i = cov.indexOf(x); if (i < 0) i = cov.push(x) - 1; return "G" + (i + 1); };
    const bare = (p) => { const n = R.coName(p.co), s = n.replace(/人壽$/, ""); for (const a of ["法商法國巴黎人壽", n, s]) if (p.name.startsWith(a) && p.name.length > a.length + 3) return p.name.slice(a.length); return p.name; };
    for (const p of all) {
      if (!p.auto && !p.shelf) continue;
      const k = `### ${R.coName(p.co)}・${D.LINES[p.line].name}${p.sub ? `・${p.sub}` : ""}${p.auto ? "" : "（上架清單）"}`; if (!groups.has(k)) groups.set(k, []);
      if (!p.auto) { groups.get(k).push([`[${p.id}] ${bare(p)}`, p.cur, (p.banks || []).join("/") || "—", ...(p.declared != null ? [`宣告利率 ${p.declared}%（${p.declaredMonth}）`] : [])].join("｜")); continue; }
      const dup = new Set([`前置費用 ${p.fees.front}`, `解約費用${p.fees.surrender}`, "有提解／撥回", "有加值給付", "有停利機制", `多幣別（${String(p.cur).split("／").length} 種）`, ...(/免收/.test(p.fees.front) ? ["條款載明免收前置費用"] : []), ...(none(p.dividend) ? ["條款未見特殊機制"] : [])]);
      const miss = [], more = [];
      for (const x of [...p.pros, ...p.cons]) { const m = /^條款未載明：(.+)$/.exec(x); if (m) miss.push(...m[1].split("、").map((y) => MISS[y] || y)); else if (!dup.has(x)) more.push(x); }
      groups.get(k).push([`[${p.id}] ${bare(p)}${p.status === "銷售中" ? "" : `（${p.status}）`}`, p.cur, p.launch, `前置 ${p.fees.front}`, `解約 ${p.fees.surrender}`, code(p.coverage), DEATH[p.deathType] || p.deathType, p.dividend, more.join("；") || "—", miss.length ? `未載明 ${miss.join("、")}` : ""].filter(Boolean).join("｜"));
    }
    return `投資型（取自官網條款）每行：[編號] 名稱｜幣別｜核准年月｜前置費｜解約費｜給付代號｜身故型態｜機制｜其他特色｜條款未載明的項目。沒特別註明的都是銷售中；FX 是條款只寫「外幣」。
其他險種（取自銀行上架清單，只有名稱與險種）每行：[編號] 名稱｜幣別｜上架銀行｜宣告利率（有公告才寫）。
身故型態：年金型＝返還保單帳戶價值；甲型＝保額與帳戶價值取大；乙型＝保額加帳戶價值。未載明：除外＝除外責任、年齡＝投保年齡、利率＝利率條款。
給付代號：${cov.map((x, i) => `G${i + 1}＝${x}`).join("；")}

${[...groups].map(([k, v]) => k + "\n" + v.join("\n")).join("\n")}${rest.length ? "\n### 其他\n" + R.ctxProducts(rest) : ""}`;
  };
  R.ctxCompanies = () => D.COMPANIES.map((c) => `${c.name}（${c.type}，${c.group}）通路:${c.channels.join("/")}｜主力:${c.lines.map((l) => D.LINES[l].name).join("、")}｜${c.strategy}`).join("\n");
  R.ctxRegs = () => D.REGS.map((g) => `[${g.id}] ${g.d}｜${g.auto ? `${g.src}（規則判讀）` : "公開"}｜${g.t}｜${g.analysis}`).join("\n");
  R.SYS = "你是法國巴黎人壽（法巴人壽）台灣分公司商品開發團隊的市場情報分析師。法巴三大商品主軸：投資型、分紅、房貸壽險，另有美元利變年金；主要通路為銀行。下方資料全部是公開的真實資料，由爬蟲定期抓取並以規則判讀：投資型商品取自各公司官網條款；分紅、房貸壽險、利變壽險商品取自銀行官網上架清單（只有名稱與險種，沒有費用、保費門檻）；宣告利率取自各公司官網；情報與法規取自金管會、保發中心、新聞 RSS。回答用繁體中文、精簡、具體。引用資料時，在句尾用方括號標註資料編號，例如 [N01] 或 [P06]；只能引用下方資料中存在的編號。資料庫查不到的事情要直接說「資料庫中沒有相關資料」，不要編造。";

  // ---------- exports ----------
  const scripts = {};
  R.loadScript = (src) => scripts[src] || (scripts[src] = new Promise((res, rej) => { const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = () => { delete scripts[src]; rej(new Error("load")); }; document.head.appendChild(s); }));
  R.LIB = {
    pptx: "https://cdnjs.cloudflare.com/ajax/libs/pptxgenjs/3.12.0/pptxgen.bundle.js",
    xlsx: "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js",
    exceljs: "https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js",
    pdf: "vendor/pdfjs/pdf.min.js",
    pdfw: "vendor/pdfjs/pdf.worker.min.js",
  };
  const MIME = { md: "text/markdown", csv: "text/csv", html: "text/html", txt: "text/plain", json: "application/json" };
  R.saveFile = async (filename, data, textFallback) => {
    try {
      const ext = filename.split(".").pop().toLowerCase();
      const blob = data instanceof Blob ? data : new Blob([data], { type: `${MIME[ext] || "text/plain"};charset=utf-8` });
      const url = URL.createObjectURL(blob), a = document.createElement("a");
      a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      R.toast(T("已下載 {f}", { f: filename })); R.audit("匯出檔案", filename); return true;
    } catch (e) {
      if (textFallback != null) R.textModal(`匯出：${filename}`, textFallback, "這個瀏覽器無法直接下載檔案。以下為檔案內容，可複製使用。");
      else R.toast(T("下載失敗，請再試一次"));
      return false;
    }
  };
  // sheets：[{ name, rows:[[…]] }]，格子是值或 { v, fmt 數字格式, link 網址, muted 灰字, fill 底色（RRGGBB，比較表的草案欄，F127）, f Excel 公式（"=…"，v 是程式算好的值，打開時 Excel 重算；F151）, sheet 點了跳到這張工作表（精算用的封面目錄，F170） }。nowrap：不自動換行、一列一行高（精算用的表，F149）。filter：表頭加自動篩選（F170）。kinds／cols／merges／freeze／self 是版面（比較表用，說明在 js/compare-core.js 的 exportSheets）；
  // 沒給的照一般表格排：第一列是表頭並凍結，欄寬依內容。
  const cellO = (c) => (c && typeof c === "object" ? c : { v: c }), textW = (s) => [...String(s)].reduce((a, ch) => a + (ch.charCodeAt(0) > 0x2e7f ? 2.1 : 1.1), 0);
  R.buildXLSX = (ExcelJS, sheets) => {
    const wb = new ExcelJS.Workbook(), used = new Set(), names = new Map(), anyF = sheets.some((s) => s.rows.some((r) => r.some((c) => c && typeof c === "object" && c.f))), fill = (c) => ({ type: "pattern", pattern: "solid", fgColor: { argb: "FF" + c } }), line = { style: "thin", color: { argb: "FFD5DCD9" } };
    for (const s of sheets) { const base = String(s.name || "").replace(/[\\/*?:[\]]/g, " ").trim().slice(0, 28) || "Sheet"; let name = base; for (let i = 2; used.has(name.toLowerCase()); i++) name = `${base} ${i}`; used.add(name.toLowerCase()); names.set(s, name); }   // 先排好名稱：封面的連結要指到改過的名稱
    for (const s of sheets) {
      const name = names.get(s), target = (n) => { const x = sheets.find((y) => y.name === n); return x ? names.get(x) : n; };
      const n = Math.max(1, ...s.rows.map((r) => r.length)), plain = !s.kinds, kinds = s.kinds || s.rows.map((_, i) => (i ? "" : "head")), self = new Set(s.self || []), merges = s.merges || [];
      const cols = s.cols || Array.from({ length: n }, (_, i) => Math.min(48, Math.max(10, ...s.rows.map((r) => textW(cellO(r[i]).v ?? "") + 2))));
      const [fr, fc] = s.freeze || (plain ? [1, 0] : [0, 0]);
      const ws = wb.addWorksheet(name, { views: [Object.assign({ showGridLines: plain }, fr || fc ? { state: "frozen", ySplit: fr, xSplit: fc } : {})],
        pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: fr ? `1:${fr}` : undefined } });
      ws.columns = cols.map((width) => ({ width }));
      s.rows.forEach((r, i) => {
        const kind = kinds[i], row = ws.getRow(i + 1), size = kind === "title" ? 16 : 11; let lines = 1;
        for (let j = 0; j < n; j++) {
          const o = cellO(r[j]), v = o.v, x = row.getCell(j + 1), num = typeof v === "number";
          x.value = o.f ? Object.assign({ formula: String(o.f).replace(/^=/, "") }, v != null && v !== "" ? { result: v } : {}) : v == null || v === "" ? null : o.link ? { text: String(v), hyperlink: o.link } : o.sheet ? { text: String(v), hyperlink: `#'${target(o.sheet)}'!A1` } : v;
          if (o.fmt) x.numFmt = o.fmt;
          x.font = { name: "Microsoft JhengHei", size, bold: !!kind && kind !== "meta", underline: !!(o.link || o.sheet), color: { argb: kind === "head" ? "FFFFFFFF" : kind === "band" ? "FF14594A" : o.muted || kind === "meta" ? "FF7A8783" : o.link || o.sheet ? "FF1F5FBF" : "FF1C2422" } };
          const wrap = kind !== "title" && kind !== "meta" && !s.nowrap;
          x.alignment = { vertical: "middle", wrapText: wrap, horizontal: num && !s.self ? "right" : "left" };
          if (kind === "head") x.fill = fill("14594A"); else if (kind === "band") x.fill = fill("DCEAE5"); else if (!kind && o.fill) x.fill = fill(o.fill); else if (!kind && self.has(j)) x.fill = fill("F1F8F5");
          if (wrap || s.nowrap) x.border = { top: line, bottom: line, left: line, right: line };
          const m = merges.find((g) => g[0] === i && g[1] === j), w = m ? cols.slice(m[1], m[3] + 1).reduce((a, b) => a + b, 0) : cols[j];
          if (v != null && v !== "" && wrap) lines = Math.max(lines, String(v).split("\n").reduce((a, t) => a + Math.max(1, Math.ceil(textW(t) / (w - 1.5))), 0) / (m ? m[2] - m[0] + 1 : 1));
        }
        row.height = kind === "title" ? 30 : Math.min(400, Math.ceil(lines) * 17 + 7);
      });
      for (const [r1, c1, r2, c2] of merges) ws.mergeCells(r1 + 1, c1 + 1, r2 + 1, c2 + 1);
      if (s.filter && s.rows.length > 1) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: n } };
    }
    if (anyF) wb.calcProperties.fullCalcOnLoad = true;   // 有公式格子（精算用匯出的 IRR）：打開時重算
    return wb;
  };
  R.exportXLSX = async (filename, sheets) => {
    const csv = sheets.map((s) => `# ${s.name}\n` + s.rows.map((r) => r.map((c) => `"${String(cellO(c).link || (cellO(c).v ?? "")).replace(/"/g, '""')}"`).join(",")).join("\n")).join("\n\n");
    try {
      await R.loadScript(R.LIB.exceljs);
      const buf = await R.buildXLSX(window.ExcelJS, sheets).xlsx.writeBuffer();
      return R.saveFile(filename, new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), csv);
    } catch (e) { return R.saveFile(filename.replace(/\.xlsx$/, ".csv"), "﻿" + csv, csv); }
  };
  /** 先預覽再下載（使用者 2026-12-15：跟 PDF 一樣先看得到）：每張工作表一個分頁，照匯出檔的標題列、表頭、分組橫幅與合併儲存格畫成表格；按「下載 Excel」才產生檔案。
   *  o.limit：每張工作表只畫前幾列資料（精算用長表可能上萬列，F152），預覽了幾列、檔案有幾列寫在標題旁的資訊圖示；下載的檔案照樣是全部 */
  R.previewXLSX = (filename, sheets, o = {}) => {
    const list = (sheets || []).filter((s) => s && (s.rows || []).length); if (!list.length) return R.exportXLSX(filename, sheets);
    const limOf = (s) => (o.limit && s.rows.length > o.limit + 1 ? o.limit : 0);
    const limText = list.filter(limOf).map((s) => `${list.length > 1 ? `${s.name}：` : ""}${T("預覽前 {k} 列，下載的檔案包含全部 {n} 列", { k: limOf(s), n: s.rows.length - 1 })}`).join("\n");
    const pctText = (x, m) => { const lo = (m[1] || "").length, hi = lo + (m[2] || "").length, s = (x * 100).toFixed(hi); return `${hi > lo ? s.replace(new RegExp(`0{0,${hi - lo}}$`), "").replace(/\.$/, "") : s}%`; };
    const table = (s) => {
      const kinds = s.kinds || s.rows.map((_, i) => (i ? "" : "head")), cols = s.cols || [], skip = new Set(), span = new Map();
      for (const [r1, c1, r2, c2] of s.merges || []) { span.set(`${r1},${c1}`, [r2 - r1 + 1, c2 - c1 + 1]); for (let i = r1; i <= r2; i++) for (let j = c1; j <= c2; j++) if (i !== r1 || j !== c1) skip.add(`${i},${j}`); }
      const width = s.rows.reduce((a, r) => Math.max(a, r.length), 0);
      const px = Array.from({ length: width }, (_, j) => Math.round((cols[j] || 14) * 7.5)), colg = `<colgroup>${px.map((w) => `<col style="width:${w}px">`).join("")}</colgroup>`;
      const lim = limOf(s), rows = lim ? s.rows.slice(0, lim + 1) : s.rows;
      const body = rows.map((r, i) => `<tr class="xp-${kinds[i] || "cell"}">${r.map((c, j) => {
        if (skip.has(`${i},${j}`)) return "";
        const o = cellO(c), sp = span.get(`${i},${j}`), pf = typeof o.v === "number" && /^0(?:\.(0*)(#*))?%$/.exec(o.fmt || ""), v = o.v == null ? "" : pf ? pctText(o.v, pf) : String(o.v);   // 百分比格式照檔案顯示（IRR 0.00%、寬表 0.00##%）
        const go = o.sheet != null ? list.findIndex((x) => x.name === o.sheet) : -1;   // 封面目錄：切到那張的分頁，不換網址
        const txt = o.link ? `<a href="${esc(o.link)}" target="_blank" rel="noopener noreferrer">${esc(v || o.link)}</a>` : go >= 0 ? `<a href="#" data-xp-go="${go}">${esc(v)}</a>` : esc(v);
        return `<td${sp ? ` rowspan="${sp[0]}" colspan="${sp[1]}"` : ""}${o.muted ? ' class="xp-mute"' : ""}${o.fill && /^[0-9A-F]{6}$/i.test(o.fill) ? ` style="background:#${o.fill};color:#1c2422"` : ""}>${txt}</td>`;
      }).join("")}</tr>`).join("");
      return `<table class="xp-t${s.nowrap ? " xp-nowrap" : ""}" style="width:${px.reduce((x, y) => x + y, 0)}px">${colg}<tbody>${body}</tbody></table>`;   // 照欄寬排、超出就橫向捲動（不壓縮成框的寬度）
    };
    R.openSheet({ title: `${T("預覽")}｜${esc(filename)}`, head: limText && window.UI ? window.UI.info(limText) : "", modal: true, cls: "cx-exp xp", body: `
      ${list.length > 1 ? `<div class="xp-tabs"><div class="seg seg-lg" role="tablist">${list.map((s, i) => `<button type="button" role="tab" data-xp="${i}" aria-selected="${!i}" aria-pressed="${!i}">${esc(s.name)}</button>`).join("")}</div></div>` : ""}
      <div class="xp-box" tabindex="0">${table(list[0])}</div>
      <div class="cx-exp-ft"><button class="btn lg" type="button" data-close>${T("取消")}</button><button class="btn lg primary" type="button" data-xp-dl>${T("下載 Excel")}</button></div>`,
      mount: (el) => {
        const box = el.querySelector(".xp-box");
        box.addEventListener("click", (e) => { const a = e.target.closest("[data-xp-go]"); if (!a) return; e.preventDefault(); const b = el.querySelector(`[data-xp="${a.dataset.xpGo}"]`); if (b) b.click(); });
        el.querySelectorAll("[data-xp]").forEach((b) => (b.onclick = () => {
          el.querySelectorAll("[data-xp]").forEach((x) => { const on = x === b; x.setAttribute("aria-selected", on); x.setAttribute("aria-pressed", on); });
          box.innerHTML = table(list[+b.dataset.xp]); box.scrollTop = box.scrollLeft = 0;
        }));
        el.querySelector("[data-close]").onclick = R.closeLayer;
        el.querySelector("[data-xp-dl]").onclick = async (e) => { e.currentTarget.disabled = true; await R.exportXLSX(filename, sheets); R.closeLayer(); };
      } });
  };
  R.exportPPTX = async (filename, deck) => {
    // deck: {title, sub, slides:[{title, bullets:[], table:[[...]], note}]}
    const text = `${deck.title}\n${deck.sub || ""}\n\n` + deck.slides.map((s, i) => `--- ${i + 1}. ${s.title}\n` + (s.bullets || []).map((b) => `• ${b}`).join("\n") + (s.table ? "\n" + s.table.map((r) => r.join(" | ")).join("\n") : "")).join("\n\n");
    try {
      await R.loadScript(R.LIB.pptx);
      const p = new PptxGenJS(); p.layout = "LAYOUT_WIDE";
      const F = "Microsoft JhengHei";
      const ink = "131A17", acc = "14594A", mut = "7A817C";
      let s = p.addSlide(); s.background = { color: "F2F3EF" };
      s.addShape(p.ShapeType.rect, { x: 0, y: 0, w: 0.25, h: 7.5, fill: { color: acc } });
      s.addText(deck.title, { x: 0.8, y: 2.4, w: 11.5, h: 1.2, fontFace: F, fontSize: 36, bold: true, color: ink });
      s.addText(deck.sub || "", { x: 0.8, y: 3.6, w: 11.5, h: 0.8, fontFace: F, fontSize: 16, color: mut });
      s.addText("市場數據整合系統｜AI 產生內容僅供參考，決策前請查證來源", { x: 0.8, y: 6.6, w: 11.5, h: 0.4, fontFace: F, fontSize: 11, color: mut });
      deck.slides.forEach((d, i) => {
        const sl = p.addSlide(); sl.background = { color: "FCFCFB" };
        sl.addText(d.title, { x: 0.6, y: 0.35, w: 12, h: 0.7, fontFace: F, fontSize: 24, bold: true, color: ink });
        sl.addShape(p.ShapeType.line, { x: 0.6, y: 1.1, w: 12.1, h: 0, line: { color: "DCDFD8", width: 1 } });
        let y = 1.35;
        if (d.bullets && d.bullets.length) {
          sl.addText(d.bullets.map((b) => ({ text: b, options: { bullet: true, breakLine: true } })), { x: 0.7, y, w: 11.9, h: d.table ? 2.2 : 5.4, fontFace: F, fontSize: 15, color: ink, valign: "top", paraSpaceAfter: 6 });
          y += d.table ? 2.4 : 5.6;
        }
        if (d.table) {
          const rows = d.table.map((r, ri) => r.map((c) => ({ text: String(c ?? ""), options: { bold: ri === 0, fill: { color: ri === 0 ? "ECEEE9" : "FFFFFF" } } })));
          sl.addTable(rows, { x: 0.6, y, w: 12.1, fontFace: F, fontSize: 11, color: ink, border: { type: "solid", color: "DCDFD8", pt: 0.75 }, autoPage: false });
        }
        sl.addText(`${i + 2}`, { x: 12.3, y: 7.0, w: 0.6, h: 0.3, fontFace: F, fontSize: 10, color: mut, align: "right" });
        if (d.note) sl.addNotes(d.note);
      });
      const blob = await p.write({ outputType: "blob" });
      return R.saveFile(filename, blob, text);
    } catch (e) { return R.saveFile(filename.replace(/\.pptx$/, ".md"), text, text); }
  };

  // ---------- comments / assign / favorites (M) ----------
  R.collabBlock = (key, label) => {
    const list = S.comments[key] || [];
    const asg = S.assign.filter((a) => a.item === key);
    return `<div class="stack" data-collab="${esc(key)}">
      <h3 style="font-size:14px">${T("團隊協作")} <span class="note">M1–M3</span></h3>
      ${asg.map((a) => `<div class="callout ${a.done ? "" : "warn"} small">${T("指派給")} <b>${esc(R.user(a.to).name)}</b>（${esc(R.user(a.by).name)} 指派，期限 ${esc(a.due)}）：${esc(a.note)} ${a.done ? "・已完成" : ""}</div>`).join("")}
      <div class="stack" style="gap:8px">${list.map((c) => `<div class="small"><b>${esc(c.u)}</b> <span class="muted mono">${esc(c.ts)}</span><div>${esc(c.t).replace(/@(\S+)/g, '<b style="color:var(--accent)">@$1</b>')}</div></div>`).join("") || `<div class="note">${T("還沒有留言。可以 @同事 討論這則")}${esc(label)}。</div>`}</div>
      <div class="row" style="align-items:flex-start">
        <textarea id="cm-${esc(key)}" rows="2" placeholder="${T("留言，輸入 @ 加同事姓名（例如 @黃精算）")}" style="flex:1 1 240px"></textarea>
        <div class="stack" style="gap:6px">
          <button class="btn sm primary" data-act="comment">${T("送出留言")}</button>
          <button class="btn sm" data-act="assign" data-need="edit">${T("指派追蹤")}</button>
          <button class="btn sm" data-act="fav">${T("加入收藏")}</button>
        </div>
      </div>
    </div>`;
  };
  R.bindCollab = (root, rerender) => {
    root.querySelectorAll("[data-collab]").forEach((box) => {
      const key = box.dataset.collab;
      box.querySelector('[data-act="comment"]').onclick = () => {
        const ta = box.querySelector("textarea"); const t = ta.value.trim(); if (!t) return;
        (S.comments[key] = S.comments[key] || []).push({ u: R.me().name, ts: R.now(), t }); R.save(); window.dispatchEvent(new Event("syncdirty")); R.audit("留言", key);
        const ment = D.TEAM.filter((m) => t.includes("@" + m.name));
        R.toast(ment.length ? T("已留言並通知 {who}", { who: ment.map((m) => m.name).join("、") }) : T("已留言")); rerender && rerender();
      };
      box.querySelector('[data-act="assign"]').onclick = () => R.assignDialog(key, rerender);
      box.querySelector('[data-act="fav"]').onclick = () => R.favDialog(key);
    });
  };
  R.assignDialog = (key, after) => {
    R.openSheet({ title: T("指派追蹤"), modal: true, sub: esc(key), body: `
      <div class="grid g2"><div class="field"><label for="asTo">${T("指派給")}</label><select id="asTo">${D.TEAM.map((m) => `<option value="${m.id}">${esc(m.name)}・${esc(m.role)}</option>`).join("")}</select></div>
      <div class="field"><label for="asDue">${T("期限")}</label><input id="asDue" type="text" value="2026-10-09"></div></div>
      <div class="field"><label for="asNote">${T("交辦說明")}</label><textarea id="asNote" rows="3">${T("請追蹤這則情報並評估對我們的影響")}</textarea></div>
      <div class="row"><button class="btn primary" id="asOk">${T("指派")}</button></div>`,
      mount: (el) => { el.querySelector("#asOk").onclick = () => {
        const a = { id: R.uid(), item: key, to: el.querySelector("#asTo").value, by: R.me().id, due: el.querySelector("#asDue").value, note: el.querySelector("#asNote").value, done: false };
        S.assign.unshift(a); R.save(); R.audit("指派追蹤", `${key} → ${R.user(a.to).name}`); R.closeLayer(); R.toast(T("已指派給 {name}", { name: R.user(a.to).name })); after && after(); }; } });
  };
  R.favDialog = (key) => {
    R.openSheet({ title: T("加入收藏資料夾"), modal: true, body: `
      <div class="stack">${S.folders.map((f) => `<label class="row"><input type="checkbox" value="${f.id}" ${f.items.includes(key) ? "checked" : ""}> ${esc(f.name)} <span class="note">${f.items.length} ${T("項")}</span></label>`).join("")}</div>
      <div class="row"><input id="fvNew" type="text" placeholder="${T("新資料夾名稱")}" style="flex:1"><button class="btn" id="fvAdd">${T("新增資料夾")}</button></div>
      <div class="row"><button class="btn primary" id="fvOk">${T("儲存")}</button></div>`,
      mount: (el) => {
        el.querySelector("#fvAdd").onclick = () => { const n = el.querySelector("#fvNew").value.trim(); if (!n) return; S.folders.push({ id: R.uid(), name: n, items: [key] }); R.save(); R.closeLayer(); R.toast(T("已建立「{n}」並加入", { n })); };
        el.querySelector("#fvOk").onclick = () => { const on = R.$$("input[type=checkbox]", el).filter((c) => c.checked).map((c) => c.value); S.folders.forEach((f) => { const has = f.items.includes(key); if (on.includes(f.id) && !has) f.items.push(key); if (!on.includes(f.id) && has) f.items = f.items.filter((x) => x !== key); }); R.save(); R.audit("更新收藏", key); R.closeLayer(); R.toast(T("已更新收藏")); };
      } });
  };

  // ---------- 通知：追蹤公司的新聞＋任務（新任務、成員提交） ----------
  // 新聞：從「追蹤日往前推一個月」開始列；追蹤當下已存在的標為已讀（R.follow），之後才出現的才算未讀
  // 每則：{ id, kind: "news"|"task", co（公司名）, t（標題）, at（排序用時間）, d（顯示日期）, target }
  R.notifications = () => {
    const fm = R.followMap(), out = [], seen = new Set();
    R.allNews().forEach((n) => {
      const co = n.co.find((c) => fm[c] && n.d >= R.shiftDate(fm[c].slice(0, 10), -30));
      if (!co || seen.has(n.id)) return; seen.add(n.id);
      out.push({ id: "news:" + n.id, kind: "news", co: R.coName(co), coId: co, t: n.t, at: n.d + "T09:00:00", d: n.d, target: n.id });
    });
    if (R.collab) R.collab.taskNotifs().forEach((x) => out.push(Object.assign({ d: x.at.slice(0, 10) }, x)));
    return out.sort((a, b) => (a.at < b.at ? 1 : -1));
  };
  R.isRead = (id) => !!R.readMap()[id];
  R.markRead = (id) => { R.readMap()[id] = 1; R.save(); R.renderBell(); };
  const ICON = {
    news: `<svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true"><rect x="2.5" y="3.5" width="15" height="13" rx="2" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M5.5 7h9M5.5 10h9M5.5 13h5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>`,
    task: `<svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true"><rect x="4" y="3.5" width="12" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M7.5 3.5V2.5h5v1M7 10l2 2 4-4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  };
  // 一則通知：小圖示區分新聞／任務；公司名稱與日期小而淡、標題最明顯；未讀＝標題加粗＋品牌色小圓點
  R.notifRow = (n) => `<button type="button" class="nt-row ${R.isRead(n.id) ? "" : "unread"}" data-nid="${esc(n.id)}" data-target="${esc(n.target)}" ${n.coId ? `data-co="${esc(n.coId)}"` : ""}>
      <span class="nt-ic ${n.kind}" title="${T(n.kind === "task" ? "任務" : "新聞")}">${ICON[n.kind]}</span>
      <span class="nt-main"><span class="nt-meta">${n.co ? `${esc(n.co)}｜` : ""}${esc(n.d.slice(5).replace("-", "/"))}</span><span class="nt-t">${R.isRead(n.id) ? "" : `<i class="nt-dot" aria-label="${T("未讀")}"></i>`}${esc(n.t)}</span></span></button>`;
  R.openNotif = (nid, target) => { R.markRead(nid); R.openTarget(target); };
  R.renderBell = () => {
    if (!R.session) return;
    const list = R.notifications(), unread = list.filter((n) => !R.isRead(n.id)).length;
    const dot = document.getElementById("bellDot"); dot.hidden = !unread; dot.textContent = unread > 99 ? "99+" : unread;
    const pop = document.getElementById("bellPop");
    pop.innerHTML = `<div class="pop-h"><b>${T("通知")}</b>${unread ? `<span class="small muted">${T("{n} 則未讀", { n: unread })}</span>` : ""}</div>
      <div class="bell-list">${list.slice(0, 5).map(R.notifRow).join("") || `<div class="empty">${T("目前沒有通知。追蹤公司後，這家公司有新聞就會通知你。")}</div>`}</div>
      <div class="bell-foot"><a class="btn" href="#watch">${T("查看全部通知")}</a></div>`;
    pop.querySelectorAll(".nt-row").forEach((b) => (b.onclick = () => { pop.hidden = true; R.openNotif(b.dataset.nid, b.dataset.target); }));
    pop.querySelector(".bell-foot a").onclick = () => { pop.hidden = true; };
  };
  window.addEventListener("followchange", () => R.renderBell());
  R.openTarget = (id) => {
    if (/^task:/.test(id)) { location.hash = "collab?task=" + encodeURIComponent(id.slice(5)); return; }
    if (/^N/.test(id)) return R.openNews(id);
    if (/^P/.test(id)) return R.openProduct(id);
    if (/^G/.test(id)) return R.openReg(id);
    if (/^rates:/.test(id)) { location.hash = "market?item=rates"; return; }
  };

  // ---------- router ----------
  R.ROUTES = {};
  R.ROUTES.rates = () => { location.replace("#market?item=rates"); }; // 舊的「利率」頁已併入市場數據
  // 主選單：5 個大項（有 id 的直接連到該頁），滑鼠移上去（或點擊）展開 mega menu；個人帳戶等放在右上角頭像選單
  R.NAV = [
    { h: "新聞", items: [{ id: "intel", t: "新聞動態", d: "競品、市場與監理新聞，每天自動更新" }, { id: "regs", t: "法規動態", d: "保險法規異動、函釋與草案預告" }] },
    { h: "市場", items: [{ id: "market", t: "市場數據", d: "保費收入、通路結構、利率、總體經濟與目標客群" }, { id: "products", t: "商品資料庫", d: "各公司商品規格、版本紀錄與並排比較" }, { id: "companies", t: "競爭公司", d: "各家公司檔案與正面競爭矩陣" }] },
    { h: "AI 工具", items: [{ id: "assistant", t: "AI 研究助理", d: "用自然語言問市場與競品問題" }, { id: "chartlab", t: "AI 製圖助手", d: "一句話產生圖表、比較表、流程圖，可分享給團隊" }, { id: "trust", t: "AI 可信度", d: "AI 的資料來源、限制與人工覆核" }] },
    { h: "檔案", id: "library" },
    { h: "帳戶", items: [{ id: "account", t: "個人帳戶", d: "個人資料、密碼與外觀語言偏好" }, { id: "watch", t: "追蹤與通知", d: "追蹤公司，有新聞或新任務時通知你" }, { id: "collab", t: "團隊協作", d: "任務指派與團隊聊天室" }, { id: "admin", t: "後台管理", d: "資料來源、使用者與權限（限管理員）" }] },
  ];
  const caret = `<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  R.renderNav = () => {
    const cur = { product: "products", compare: "products" }[R.current()] || R.current(); // 詳細頁沒有自己的選單項目
    const t = window.I18N.t;
    document.getElementById("nav").innerHTML = R.NAV.map((g, i) => g.id ? `<div class="mg${g.id === cur ? " cur" : ""}"><a class="mg-btn mg-direct" href="#${g.id}" ${g.id === cur ? 'aria-current="page"' : ""}>${t(g.h)}</a></div>` : `<div class="mg${g.items.some((n) => n.id === cur) ? " cur" : ""}">
      <button type="button" class="mg-btn" aria-expanded="false" aria-controls="mega${i}">${t(g.h)}${caret}</button>
      <div class="mega" id="mega${i}"><div class="wrap mega-in">
        <div class="mega-items">${g.items.map((n) => `<a href="#${n.id}" ${cur === n.id ? 'aria-current="page"' : ""}><b>${t(n.t)}</b><span>${t(n.d)}</span></a>`).join("")}</div></div></div></div>`).join("");
    if (R.renderChatBadge) R.renderChatBadge(); // 團隊協作的未讀：「帳戶」旁的小紅點、面板裡「團隊協作」旁的數字
  };
  // 關閉所有下拉面板（換頁、點外面、按 Esc 時）
  R.closeMenus = () => {
    R.$$(".mg.open").forEach((m) => { m.classList.remove("open"); m.querySelector(".mg-btn").setAttribute("aria-expanded", "false"); });
    const nav = document.getElementById("nav"); if (nav) nav.classList.remove("open");
    const mb = document.getElementById("menuBtn"); if (mb) mb.setAttribute("aria-expanded", "false");
    if (document.activeElement && document.activeElement.closest && document.activeElement.closest(".mega")) document.activeElement.blur();
  };
  // hash 可以帶參數，例如 #event?id=evt_mock_03；R.param("id") 取出參數
  R.current = () => { const h = (location.hash || "").replace("#", "").split("?")[0]; return R.ROUTES[h] ? h : "home"; };
  R.param = (k) => new URLSearchParams((location.hash || "").split("?")[1] || "").get(k);
  R.route = () => {
    if (!R.session) return;
    const id = R.current();
    R.renderNav();
    const v = document.getElementById("view");
    if (layer().innerHTML || top().innerHTML) { layer().innerHTML = ""; top().innerHTML = ""; document.body.style.overflow = ""; } // 換頁時關掉彈出視窗
    v.innerHTML = ""; v.className = "view"; // 首頁會加上 view-full（滿版海報）
    try { R.ROUTES[id](v); } catch (e) { console.error(e); v.innerHTML = `<div class="callout crit">${T("這一頁載入失敗：")}${esc(e.message)}</div>`; }
    R.closeMenus();
    window.scrollTo(0, 0);
  };
  R.go = (id) => { if (location.hash === "#" + id) R.route(); else location.hash = id; };

  // ---------- global search ----------
  // 搜尋規則在 js/search.js（F87）：最像的排前面；先每一類最多 5 筆，有空位再補，情報多的時候商品才不會被擠掉
  R.search = (q) => {
    q = q.trim(); if (!q) return [];
    const SR = window.SEARCH, Q = SR.parse(q), all = [], add = (k, n, o) => { if (n > 0) all.push({ k, n, ...o }); };
    D.COMPANIES.forEach((c) => add("公司", Q.parts.every((x) => x.co === c.id) ? 2000 : SR.text(q, c.name, c.group), { id: "co:" + c.id, t: c.name, s: c.type }));
    R.allProducts().forEach((p) => { const n = SR.score({ id: p.id, name: p.name, co: p.co, co_name: R.coName(p.co), line: p.line, cur: p.cur }, q); add("商品", n && n + 40, { id: p.id, t: `${R.coName(p.co)}｜${p.name}`, s: D.LINES[p.line].name }); });
    R.allNews().forEach((n) => add("情報", SR.text(q, n.t, n.sum.join(""), n.co), { id: n.id, t: n.t, s: n.d }));
    D.REGS.forEach((g) => add("法規", SR.text(q, g.t, g.topic), { id: g.id, t: g.t, s: g.status }));
    all.sort((a, b) => b.n - a.n);
    const cnt = {}, first = all.filter((x) => (cnt[x.k] = (cnt[x.k] || 0) + 1) <= 5), rest = all.filter((x) => !first.includes(x));
    return first.concat(rest).slice(0, 14).sort((a, b) => b.n - a.n);
  };

  // ---------- global delegation ----------
  document.addEventListener("click", (e) => {
    const t = e.target.closest("[data-open-news],[data-open-product],[data-open-co],[data-cite],[data-go]");
    if (!t) return;
    if (t.dataset.openNews) { e.preventDefault(); R.openNews(t.dataset.openNews); }
    else if (t.dataset.openProduct) { e.preventDefault(); R.openProduct(t.dataset.openProduct); }
    else if (t.dataset.openCo) { e.preventDefault(); R.openCompany(t.dataset.openCo); }
    else if (t.dataset.cite) { e.preventDefault(); R.openTarget(t.dataset.cite); }
    else if (t.dataset.go) { e.preventDefault(); R.go(t.dataset.go); }
  });
})();
