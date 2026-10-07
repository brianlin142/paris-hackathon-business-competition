/* core.js — 狀態、工具、AI、匯出、介面元件、路由 */
(function () {
  const D = window.RADAR_DATA;
  const R = (window.R = {});
  R.D = D;

  // ---------- utils ----------
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  R.esc = esc;
  R.$ = (sel, root = document) => root.querySelector(sel);
  R.$$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  R.fmt = (n, d = 0) => (n == null || isNaN(n) ? "—" : Number(n).toLocaleString("zh-TW", { minimumFractionDigits: d, maximumFractionDigits: d }));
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
      { id: "u1", perm: "編輯" }, { id: "u2", perm: "編輯" }, { id: "u3", perm: "檢視" }, { id: "u4", perm: "檢視" }, { id: "u5", perm: "管理員" },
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
  R.save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} };
  R.reset = () => { try { localStorage.removeItem(KEY); } catch (e) {} location.hash = "home"; location.reload(); };

  const ROLE_USER = { pm: "u1", mkt: "u2", act: "u3", ch: "u4", exec: "u5" };
  R.me = () => D.TEAM.find((t) => t.id === (R.session ? R.session.uid : ROLE_USER[S.role]));
  R.user = (id) => D.TEAM.find((t) => t.id === id) || { name: id, role: "" };

  R.audit = (action, target = "") => {
    S.audit.unshift({ ts: R.now(), u: R.me().name, action, target });
    S.audit = S.audit.slice(0, 300);
    R.save();
  };

  // ---------- markdown + citations ----------
  const CITE_RE = /\[((?:(?:N|P|G|J)\d{1,3}[a-z0-9]*)(?:\s*[,，、]\s*(?:(?:N|P|G|J)\d{1,3}[a-z0-9]*))*)\]/g;
  R.citeHTML = (id) => {
    let label = id;
    const n = R.news(id), p = R.prod(id), g = R.reg(id), j = R.idea(id);
    const title = n ? n.t : p ? `${R.coName(p.co)} ${p.name}` : g ? g.t : j ? j.t : "";
    return `<button class="cite" data-cite="${esc(id)}" title="${esc(title)}">${esc(label)}</button>`;
  };
  const inline = (s) => {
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
  R.simTag = (real) => (real ? `<span class="tag-real">公開</span>` : `<span class="tag-sim">模擬</span>`);
  R.impHTML = (n) => `<span class="imp l${n}" title="重要性 ${n}/5" aria-label="重要性 ${n}/5"><i></i><i></i><i></i><i></i><i></i></span>`;
  R.dirHTML = (d) => ({ neg: `<span class="dir neg">▼ 對法巴不利</span>`, pos: `<span class="dir pos">▲ 對法巴有利</span>`, neu: `<span class="dir neu">● 中性觀察</span>` }[d] || "");
  R.lineChip = (id) => { const L = D.LINES[id]; return L ? `<span class="chip"><span class="sw" style="background:${R.lineColor(id)}"></span>${esc(L.name)}</span>` : ""; };
  R.coChip = (id) => `<button class="chip btnlike" data-open-co="${esc(id)}">${esc(R.coName(id))}</button>`;
  R.confHTML = (v) => { if (v == null) return ""; const low = v < 0.7; return `<span class="conf ${low ? "low" : ""}" title="AI 抽取信心度 ${Math.round(v * 100)}%"><i><b style="width:${Math.round(v * 100)}%"></b></i>${Math.round(v * 100)}%</span>`; };
  R.aiMeta = (r, extra = "") => `<div class="ai-meta"><span><span class="tag-ai">AI 產生</span> ${r && r.demo ? "示範回覆（預先產生）" : "即時產生"}${r && r.ms ? `・${(r.ms / 1000).toFixed(1)} 秒` : ""}${extra}</span><span>僅供參考，決策前請點開來源查證</span></div>`;

  // ---------- toast / sheet / modal ----------
  let toastTimer;
  R.toast = (msg) => {
    let t = document.querySelector(".toast");
    if (!t) { t = document.createElement("div"); t.className = "toast"; t.setAttribute("role", "status"); document.body.appendChild(t); }
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
  };
  const layer = () => document.getElementById("layer");
  let lastFocus = null;
  R.closeLayer = () => { layer().innerHTML = ""; document.body.style.overflow = ""; if (lastFocus && lastFocus.focus) try { lastFocus.focus(); } catch (e) {} };
  R.openSheet = ({ title, sub = "", body = "", mount, modal = false, wide = false }) => {
    lastFocus = document.activeElement;
    layer().innerHTML = `<div class="scrim" data-close></div><section class="${modal ? "modal" : "sheet"}" role="dialog" aria-modal="true" aria-label="${esc(title)}" ${wide ? 'style="width:min(900px,100%)"' : ""}>
      <div class="sheet-h"><div class="stack" style="gap:4px;min-width:0"><h2>${title}</h2>${sub ? `<div class="row small muted">${sub}</div>` : ""}</div><button class="btn icon-btn ghost" data-close aria-label="關閉">✕</button></div>
      <div class="sheet-b">${body}</div></section>`;
    document.body.style.overflow = "hidden";
    const el = layer().querySelector(".sheet-b");
    layer().querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", R.closeLayer));
    const btn = layer().querySelector(".sheet-h [data-close]"); if (btn) btn.focus();
    if (mount) mount(el);
    return el;
  };
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && layer().innerHTML) R.closeLayer(); });

  R.textModal = (title, text, note = "") => {
    R.openSheet({ title, modal: true, body: `${note ? `<p class="note">${note}</p>` : ""}<textarea id="tmText" rows="16" readonly>${esc(text)}</textarea><div class="row"><button class="btn primary" id="tmCopy">複製全文</button></div>`,
      mount: (el) => { el.querySelector("#tmCopy").onclick = () => R.copy(text, el.querySelector("#tmText")); } });
  };
  R.copy = (text, fallbackEl) => {
    try {
      navigator.clipboard.writeText(text).then(() => R.toast("已複製"), () => { if (fallbackEl) { fallbackEl.select(); R.toast("請按 Ctrl+C 複製已選取內容"); } });
    } catch (e) { if (fallbackEl) { fallbackEl.select(); R.toast("請按 Ctrl+C 複製已選取內容"); } }
  };

  // ---------- AI ----------
  // 透過自己的伺服器（api/ai.js）呼叫 Claude；連不上伺服器或沒有團隊密碼時改用示範回覆
  const API = "api/ai", CODE_KEY = KEY + ":code";
  const AI = (R.AI = { live: false, checked: false, server: false, needCode: false });
  AI.code = () => { try { return localStorage.getItem(CODE_KEY) || ""; } catch (e) { return ""; } };
  AI.setCode = async (code) => {
    try { if (code) localStorage.setItem(CODE_KEY, code); else localStorage.removeItem(CODE_KEY); } catch (e) {}
    await AI.init();
    return AI.live;
  };
  AI.init = async () => {
    AI.live = false;
    try {
      const r = await fetch(API, { headers: { "x-access-code": AI.code() }, cache: "no-store" });
      if (r.ok) { const s = await r.json(); AI.server = !!s.ok; AI.needCode = !!s.needCode; AI.live = !!(s.ok && s.authorized); }
    } catch (e) {}
    AI.checked = true;
    R.renderAIChip();
  };
  const bump = (feature, inLen, outLen, live) => {
    S.ai.calls++; S.ai[live ? "live" : "demo"]++; S.ai.inChars += inLen; S.ai.outChars += outLen;
    S.ai.by[feature] = (S.ai.by[feature] || 0) + 1; R.save(); R.renderAIChip();
  };
  const ERR = { rate_limited: "AI 請求太頻繁或已達用量上限，請稍後再試。", overloaded: "AI 服務目前忙碌中，請稍後再試。", server_auth: "伺服器的 API 金鑰無效，請管理者到 Vercel 檢查 ANTHROPIC_API_KEY。", refused: "AI 無法處理這段內容，請換個說法。", bad_request: "內容太長或格式有誤，請縮短後再試。", invalid_json: "AI 回覆格式無法解析，請再試一次。", empty_completion: "AI 沒有產生內容，請簡化問題。", upstream_error: "連線中斷，請再試一次。" };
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
  // 呼叫伺服器並讀取串流；onText 每次收到新文字時，帶入目前累積的全文
  const callAPI = async (body, onText, signal) => {
    let res, text = "", stop = null;
    try { res = await fetch(API, { method: "POST", headers: { "content-type": "application/json", "x-access-code": AI.code() }, body: JSON.stringify(body), signal }); }
    catch (e) { throw { code: signal && signal.aborted ? "cancelled" : "upstream_error", text }; }
    if (!res.ok) { let j = {}; try { j = await res.json(); } catch (e) {} throw { code: j.error || (res.status === 401 ? "unauthorized" : "upstream_error"), text }; }
    const reader = res.body.getReader(), dec = new TextDecoder();
    let buf = "";
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, i); buf = buf.slice(i + 1);
          if (!line.trim()) continue;
          const ev = JSON.parse(line);
          if (ev.t) { text += ev.t; if (onText) onText({ text }); }
          else if (ev.error) throw { code: ev.error, text };
          else if (ev.done) stop = ev.stop;
        }
      }
    } catch (e) {
      if (signal && signal.aborted) throw { code: "cancelled", text };
      throw e && e.code ? e : { code: "upstream_error", text };
    }
    if (!stop) throw { code: "upstream_error", text };
    if (!text.trim()) throw { code: "empty_completion", text };
    return { text, truncated: stop === "max_tokens" };
  };
  const cache = new Map(); // 同一個問題重複按時直接沿用結果（cache:false 的功能除外）
  // run({feature, prompt, json, tier, onText, signal, demo, cache, images})
  AI.run = async (o) => {
    const t0 = performance.now();
    const promptText = typeof o.prompt === "string" ? o.prompt : o.prompt.map((m) => m.content).join("\n");
    if (AI.live) {
      try {
        const messages = typeof o.prompt === "string" ? [{ role: "user", content: o.prompt }] : o.prompt.map((m) => ({ role: m.role, content: String(m.content) }));
        const images = o.images ? await Promise.all([].concat(o.images).map(toImage)) : undefined;
        const key = o.cache === false || images ? null : JSON.stringify([o.tier, !!o.json, messages]);
        let r = key && cache.get(key);
        if (r) { if (o.onText) o.onText({ text: r.text }); }
        else {
          r = await callAPI({ messages, tier: o.tier || "default", images }, o.json ? null : o.onText, o.signal);
          if (key) cache.set(key, r);
        }
        const res = o.json ? { data: parseJSON(r.text), text: r.text } : { text: r.text, truncated: r.truncated };
        res.ms = performance.now() - t0; res.demo = false;
        bump(o.feature, promptText.length, res.text.length, true);
        R.audit(`AI：${o.feature}`, "即時");
        return res;
      } catch (e) {
        if (e && e.code === "cancelled") throw e;
        if (e && (e.code === "unauthorized" || e.code === "no_key")) {
          AI.live = false; R.renderAIChip(); R.toast(e.code === "no_key" ? "伺服器尚未設定 API 金鑰，改用示範回覆" : "團隊密碼錯誤或已變更，改用示範回覆");
        } else {
          const err = new Error(e && e.code === "image_too_large" ? "圖片太大（上限 3MB），請壓縮後再試，或改用 PDF／文字。" : ERR[e && e.code] || "AI 發生錯誤，請再試一次。"); err.code = e && e.code; err.partial = e && e.text; throw err;
        }
      }
    }
    // demo fallback
    let demo = typeof o.demo === "function" ? o.demo() : o.demo;
    if (demo == null) demo = o.json ? {} : "示範模式下沒有這題的預先回覆。點右上角的 AI 狀態、輸入團隊密碼後，即可即時產生。";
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
    c.querySelector("span").textContent = AI.live ? "AI 即時連線" : !AI.checked ? "AI 檢查中…" : AI.server && AI.needCode ? "AI 未登入" : "AI 示範模式";
    c.title = AI.live ? "AI 功能透過團隊伺服器即時產生" : AI.server && AI.needCode ? "輸入團隊密碼即可啟用即時 AI" : "未連上 AI 伺服器：AI 功能使用預先產生的示範回覆";
  };
  // compact context for prompts
  R.ctxNews = (list) => (list || R.allNews()).map((n) => `[${n.id}] ${n.d}｜${n.auto ? `${n.src}（規則判讀）` : "公開報導"}｜${n.cat}｜公司:${n.co.map(R.coName).join("、") || "—"}｜戰場:${n.lines.map((l) => D.LINES[l].name).join("、")}｜重要性${n.imp}｜${n.t}｜摘要:${n.sum.join(" ")}｜影響:${n.impact.text}`).join("\n");
  R.ctxProducts = (list) => (list || R.allProducts()).map((p) => p.auto
    ? `[${p.id}] ${R.coName(p.co)}｜${p.name}｜${D.LINES[p.line].name}（${p.sub}）｜${p.cur}｜核准${p.launch}｜${p.status}｜前置費:${p.fees.front}｜解約費:${p.fees.surrender}｜給付:${p.coverage}｜身故型態:${p.deathType}｜撥回等機制:${p.dividend}｜條款特色:${p.pros.join("；")}｜注意:${p.cons.join("；")}｜資料:官網條款規則抽取（公開）`
    : p.shelf ? `[${p.id}] ${R.coName(p.co)}｜${p.name}｜${D.LINES[p.line].name}${p.sub ? `（${p.sub}）` : ""}｜${p.cur}｜上架銀行:${(p.banks || []).join("/")}｜宣告利率:${p.declared != null ? `${p.declared}%（${p.declaredMonth}）` : "—"}｜資料:銀行官網上架清單（公開，只有名稱與險種）`
    : `[${p.id}] ${R.coName(p.co)}｜${p.name}｜${D.LINES[p.line].name}｜${p.cur}｜上市${p.launch}｜${p.status}｜通路:${p.channel.join("/")}｜最低保費:${p.min}｜年齡:${p.age}｜繳費:${p.pay}｜前置費:${p.fees.front}｜管理費:${p.fees.admin}｜解約費:${p.fees.surrender}｜宣告利率:${R.latestRate(p.id) ?? "—"}｜預定利率:${p.predetermined ?? "—"}｜附約:${p.riders}｜標的數:${p.funds ?? "—"}｜客群:${p.segment}｜優勢:${p.pros.join("；")}｜弱點:${p.cons.join("；")}｜資料:${p.uploaded ? "使用者上傳、AI 抽取" : "公開"}`).join("\n");
  R.ctxCompanies = () => D.COMPANIES.map((c) => `${c.name}（${c.type}，${c.group}）通路:${c.channels.join("/")}｜主力:${c.lines.map((l) => D.LINES[l].name).join("、")}｜${c.strategy}`).join("\n");
  R.ctxRegs = () => D.REGS.map((g) => `[${g.id}] ${g.d}｜${g.auto ? `${g.src}（規則判讀）` : "公開"}｜${g.t}｜${g.analysis}`).join("\n");
  R.SYS = "你是法國巴黎人壽（法巴人壽）台灣分公司商品開發團隊的市場情報分析師。法巴三大商品主軸：投資型、分紅、房貸壽險，另有美元利變年金；主要通路為銀行。下方資料全部是公開的真實資料，由爬蟲定期抓取並以規則判讀：投資型商品取自各公司官網條款；分紅、房貸壽險、美元利變商品取自銀行官網上架清單（只有名稱與險種，沒有費用、保費門檻）；宣告利率取自各公司官網；情報與法規取自金管會、保發中心、新聞 RSS。回答用繁體中文、精簡、具體。引用資料時，在句尾用方括號標註資料編號，例如 [N01] 或 [P06]；只能引用下方資料中存在的編號。資料庫查不到的事情要直接說「資料庫中沒有相關資料」，不要編造。";

  // ---------- exports ----------
  const scripts = {};
  R.loadScript = (src) => scripts[src] || (scripts[src] = new Promise((res, rej) => { const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = () => { delete scripts[src]; rej(new Error("load")); }; document.head.appendChild(s); }));
  R.LIB = {
    pptx: "https://cdnjs.cloudflare.com/ajax/libs/pptxgenjs/3.12.0/pptxgen.bundle.js",
    xlsx: "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js",
    pdf: "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js",
    pdfw: "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js",
  };
  const MIME = { md: "text/markdown", csv: "text/csv", html: "text/html", txt: "text/plain", json: "application/json" };
  R.saveFile = async (filename, data, textFallback) => {
    try {
      const ext = filename.split(".").pop().toLowerCase();
      const blob = data instanceof Blob ? data : new Blob([data], { type: `${MIME[ext] || "text/plain"};charset=utf-8` });
      const url = URL.createObjectURL(blob), a = document.createElement("a");
      a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      R.toast(`已下載 ${filename}`); R.audit("匯出檔案", filename); return true;
    } catch (e) {
      if (textFallback != null) R.textModal(`匯出：${filename}`, textFallback, "這個瀏覽器無法直接下載檔案。以下為檔案內容，可複製使用。");
      else R.toast("下載失敗，請再試一次");
      return false;
    }
  };
  R.exportXLSX = async (filename, sheets) => {
    // sheets: [{name, rows:[[...]]}]
    const csv = sheets.map((s) => `# ${s.name}\n` + s.rows.map((r) => r.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(",")).join("\n")).join("\n\n");
    try {
      await R.loadScript(R.LIB.xlsx);
      const wb = XLSX.utils.book_new();
      sheets.forEach((s) => { const ws = XLSX.utils.aoa_to_sheet(s.rows); ws["!cols"] = s.rows[0].map(() => ({ wch: 18 })); XLSX.utils.book_append_sheet(wb, ws, s.name.slice(0, 31)); });
      const buf = XLSX.write(wb, { bookType: "xlsx", type: "array" });
      return R.saveFile(filename, new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), csv);
    } catch (e) { return R.saveFile(filename.replace(/\.xlsx$/, ".csv"), "﻿" + csv, csv); }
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
      s.addText("商品情報雷達｜AI 產生內容僅供參考，決策前請查證來源", { x: 0.8, y: 6.6, w: 11.5, h: 0.4, fontFace: F, fontSize: 11, color: mut });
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
      <h3 style="font-size:14px">團隊協作 <span class="note">M1–M3</span></h3>
      ${asg.map((a) => `<div class="callout ${a.done ? "" : "warn"} small">指派給 <b>${esc(R.user(a.to).name)}</b>（${esc(R.user(a.by).name)} 指派，期限 ${esc(a.due)}）：${esc(a.note)} ${a.done ? "・已完成" : ""}</div>`).join("")}
      <div class="stack" style="gap:8px">${list.map((c) => `<div class="small"><b>${esc(c.u)}</b> <span class="muted mono">${esc(c.ts)}</span><div>${esc(c.t).replace(/@(\S+)/g, '<b style="color:var(--accent)">@$1</b>')}</div></div>`).join("") || `<div class="note">還沒有留言。可以 @同事 討論這則${esc(label)}。</div>`}</div>
      <div class="row" style="align-items:flex-start">
        <textarea id="cm-${esc(key)}" rows="2" placeholder="留言，輸入 @ 加同事姓名（例如 @黃精算）" style="flex:1 1 240px"></textarea>
        <div class="stack" style="gap:6px">
          <button class="btn sm primary" data-act="comment">送出留言</button>
          <button class="btn sm" data-act="assign" data-need="edit">指派追蹤</button>
          <button class="btn sm" data-act="fav">加入收藏</button>
        </div>
      </div>
    </div>`;
  };
  R.bindCollab = (root, rerender) => {
    root.querySelectorAll("[data-collab]").forEach((box) => {
      const key = box.dataset.collab;
      box.querySelector('[data-act="comment"]').onclick = () => {
        const ta = box.querySelector("textarea"); const t = ta.value.trim(); if (!t) return;
        (S.comments[key] = S.comments[key] || []).push({ u: R.me().name, ts: R.now(), t }); R.save(); R.audit("留言", key);
        const ment = D.TEAM.filter((m) => t.includes("@" + m.name));
        R.toast(ment.length ? `已留言並通知 ${ment.map((m) => m.name).join("、")}` : "已留言"); rerender && rerender();
      };
      box.querySelector('[data-act="assign"]').onclick = () => R.assignDialog(key, rerender);
      box.querySelector('[data-act="fav"]').onclick = () => R.favDialog(key);
    });
  };
  R.assignDialog = (key, after) => {
    R.openSheet({ title: "指派追蹤", modal: true, sub: esc(key), body: `
      <div class="grid g2"><div class="field"><label for="asTo">指派給</label><select id="asTo">${D.TEAM.map((m) => `<option value="${m.id}">${esc(m.name)}・${esc(m.role)}</option>`).join("")}</select></div>
      <div class="field"><label for="asDue">期限</label><input id="asDue" type="text" value="2026-10-09"></div></div>
      <div class="field"><label for="asNote">交辦說明</label><textarea id="asNote" rows="3">請追蹤這則情報並評估對我們的影響</textarea></div>
      <div class="row"><button class="btn primary" id="asOk">指派</button></div>`,
      mount: (el) => { el.querySelector("#asOk").onclick = () => {
        const a = { id: R.uid(), item: key, to: el.querySelector("#asTo").value, by: R.me().id, due: el.querySelector("#asDue").value, note: el.querySelector("#asNote").value, done: false };
        S.assign.unshift(a); R.save(); R.audit("指派追蹤", `${key} → ${R.user(a.to).name}`); R.closeLayer(); R.toast(`已指派給 ${R.user(a.to).name}`); after && after(); }; } });
  };
  R.favDialog = (key) => {
    R.openSheet({ title: "加入收藏資料夾", modal: true, body: `
      <div class="stack">${S.folders.map((f) => `<label class="row"><input type="checkbox" value="${f.id}" ${f.items.includes(key) ? "checked" : ""}> ${esc(f.name)} <span class="note">${f.items.length} 項</span></label>`).join("")}</div>
      <div class="row"><input id="fvNew" type="text" placeholder="新資料夾名稱" style="flex:1"><button class="btn" id="fvAdd">新增資料夾</button></div>
      <div class="row"><button class="btn primary" id="fvOk">儲存</button></div>`,
      mount: (el) => {
        el.querySelector("#fvAdd").onclick = () => { const n = el.querySelector("#fvNew").value.trim(); if (!n) return; S.folders.push({ id: R.uid(), name: n, items: [key] }); R.save(); R.closeLayer(); R.toast(`已建立「${n}」並加入`); };
        el.querySelector("#fvOk").onclick = () => { const on = R.$$("input[type=checkbox]", el).filter((c) => c.checked).map((c) => c.value); S.folders.forEach((f) => { const has = f.items.includes(key); if (on.includes(f.id) && !has) f.items.push(key); if (!on.includes(f.id) && has) f.items = f.items.filter((x) => x !== key); }); R.save(); R.audit("更新收藏", key); R.closeLayer(); R.toast("已更新收藏"); };
      } });
  };

  // ---------- notifications (L) ----------
  R.notifications = () => {
    const out = [];
    const rules = S.rules.filter((r) => r.on);
    const recent = R.allNews().filter((n) => R.daysAgo(n.d) <= 30);
    rules.forEach((r) => {
      if (r.type === "co_new") recent.filter((n) => n.co.includes(r.co) && /新商品|調整/.test(n.cat)).forEach((n) => out.push({ id: `${r.id}-${n.id}`, rule: r.label, t: n.t, d: n.d, target: n.id }));
      if (r.type === "imp") recent.filter((n) => n.imp >= r.v).forEach((n) => out.push({ id: `${r.id}-${n.id}`, rule: r.label, t: n.t, d: n.d, target: n.id }));
      if (r.type === "keyword") recent.filter((n) => (n.t + n.sum.join("")).includes(r.kw)).forEach((n) => out.push({ id: `${r.id}-${n.id}`, rule: r.label, t: n.t, d: n.d, target: n.id }));
      if (r.type === "rate_above") D.RATES.forEach((x) => { const v = x.v[x.v.length - 1]; const co = R.rateCo(x); if (v >= r.v && co !== "cardif") out.push({ id: `${r.id}-${x.p || x.co}`, rule: r.label, t: `${R.rateName(x)} ${D.RATE_MONTHS[D.RATE_MONTHS.length - 1].slice(5).replace(/^0/, "")} 月宣告利率 ${v.toFixed(2)}%`, d: `${D.RATE_MONTHS[D.RATE_MONTHS.length - 1]}-01`, target: x.p || `rates:${x.co}` }); });
    });
    const seen = new Set();
    return out.filter((n) => (seen.has(n.target) ? false : seen.add(n.target))).sort((a, b) => (a.d < b.d ? 1 : -1));
  };
  R.renderBell = () => {
    const list = R.notifications(); const unread = list.filter((n) => !S.read[n.id]).length;
    const dot = document.getElementById("bellDot"); dot.hidden = !unread; dot.textContent = unread;
    const pop = document.getElementById("bellPop");
    pop.innerHTML = `<div class="pop-h"><b>通知中心</b><div class="row"><button class="btn sm ghost" id="readAll">全部已讀</button><a class="btn sm ghost" href="#watch">規則設定</a></div></div>` +
      (list.map((n) => `<button class="notif ${S.read[n.id] ? "" : "unread"}" data-nid="${n.id}" data-target="${n.target}"><div class="small muted">${esc(n.rule)}・${esc(n.d)}</div><div>${esc(n.t)}</div></button>`).join("") || `<div class="empty">目前沒有符合規則的通知</div>`) +
      `<div class="pop-h small muted">頻率：${esc(S.freq)}${S.email ? "・同步寄送 email" : ""}</div>`;
    pop.querySelector("#readAll").onclick = (e) => { e.stopPropagation(); list.forEach((n) => (S.read[n.id] = 1)); R.save(); R.renderBell(); };
    pop.querySelectorAll(".notif").forEach((b) => (b.onclick = () => { S.read[b.dataset.nid] = 1; R.save(); pop.hidden = true; R.renderBell(); R.openTarget(b.dataset.target); }));
  };
  R.openTarget = (id) => {
    if (/^N/.test(id)) return R.openNews(id);
    if (/^P/.test(id)) return R.openProduct(id);
    if (/^G/.test(id)) { location.hash = "regs"; return; }
    if (/^rates:/.test(id)) { location.hash = "rates"; return; }
    if (/^J/.test(id)) { location.hash = "ideas"; return; }
  };

  // ---------- router ----------
  R.ROUTES = {};
  R.NAV = [
    { h: "情報" }, { id: "home", t: "今日總覽", c: "A" }, { id: "intel", t: "情報動態", c: "B" }, { id: "regs", t: "法規動態", c: "G" },
    { h: "商品" }, { id: "products", t: "商品資料庫", c: "C" }, { id: "compare", t: "競品比較", c: "D" }, { id: "rates", t: "利率與投資型機制", c: "F" },
    { h: "市場" }, { id: "market", t: "市場數據", c: "E" }, { id: "companies", t: "競爭公司", c: "H" },
    { h: "AI 工具" }, { id: "assistant", t: "AI 研究助理", c: "I" }, { id: "ideas", t: "商品機會雷達", c: "J" }, { id: "reports", t: "報告中心", c: "K" },
    { h: "我的" }, { id: "watch", t: "追蹤與通知", c: "L" }, { id: "collab", t: "團隊協作", c: "M" },
    { h: "系統" }, { id: "admin", t: "後台管理", c: "N" }, { id: "trust", t: "AI 可信度", c: "O" },
  ];
  R.renderNav = () => {
    const cur = R.current();
    document.getElementById("nav").innerHTML = R.NAV.map((n) => n.h ? `<div class="nav-h">${n.h}</div>` :
      `<a href="#${n.id}" ${cur === n.id ? 'aria-current="page"' : ""}>${n.t}<span class="code">${n.c}</span></a>`).join("");
  };
  R.current = () => { const h = (location.hash || "").replace("#", ""); return R.ROUTES[h] ? h : "home"; };
  R.route = () => {
    if (!R.session) return;
    const id = R.current();
    R.renderNav();
    const v = document.getElementById("view");
    v.innerHTML = "";
    try { R.ROUTES[id](v); } catch (e) { console.error(e); v.innerHTML = `<div class="callout crit">這一頁載入失敗：${esc(e.message)}</div>`; }
    document.getElementById("side").classList.remove("open");
    window.scrollTo(0, 0);
  };
  R.go = (id) => { if (location.hash === "#" + id) R.route(); else location.hash = id; };

  // ---------- global search ----------
  R.search = (q) => {
    q = q.trim().toLowerCase(); if (!q) return [];
    const hit = (s) => String(s).toLowerCase().includes(q);
    const res = [];
    R.allNews().forEach((n) => { if (hit(n.t) || hit(n.sum.join("")) || n.co.some((c) => hit(R.coName(c)))) res.push({ k: "情報", id: n.id, t: n.t, s: n.d }); });
    R.allProducts().forEach((p) => { if (hit(p.name) || hit(R.coName(p.co)) || hit(D.LINES[p.line].name)) res.push({ k: "商品", id: p.id, t: `${R.coName(p.co)}｜${p.name}`, s: D.LINES[p.line].name }); });
    D.COMPANIES.forEach((c) => { if (hit(c.name) || hit(c.group)) res.push({ k: "公司", id: "co:" + c.id, t: c.name, s: c.type }); });
    D.REGS.forEach((g) => { if (hit(g.t) || hit(g.topic)) res.push({ k: "法規", id: g.id, t: g.t, s: g.status }); });
    D.IDEAS.forEach((g) => { if (hit(g.t)) res.push({ k: "機會", id: g.id, t: g.t, s: "" }); });
    return res.slice(0, 14);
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
