/* views-intel.js — B 情報動態、G 法規動態、情報詳細頁（A 今日總覽已移到 js/home.js） */
(function () {
  const T = (s, vars) => window.I18N.t(s, vars); // 介面文字翻譯（js/i18n.js）；這個檔案的 t 常被當區域變數，所以用 T
  const R = window.R, D = R.D, esc = R.esc;

  // ---------- helpers ----------
  // 戰場熱度：報告中心的週報會用到
  const heat = (line) => {
    const recent = R.allNews().filter((n) => n.lines.includes(line) && R.daysAgo(n.d) <= 14);
    const score = recent.filter((n) => n.impact.dir === "neg").reduce((a, n) => a + n.imp, 0);
    const lvl = score >= 8 ? "red" : score >= 3 ? "yellow" : "green";
    return { recent, score, lvl, n7: recent.filter((n) => R.daysAgo(n.d) <= 7).length, n30: R.allNews().filter((n) => n.lines.includes(line) && R.daysAgo(n.d) <= 30).length };
  };
  R.heat = heat;
  const newsItem = (n, o = {}) => {
    const evCount = n.ev ? R.allNews().filter((x) => x.ev === n.ev).length : 1;
    const fb = S.fb[n.id];
    const title = S.lang === "en" && n.en ? n.en.t : n.t;
    return `<button class="item ${n.isNew ? "new" : ""}" data-open-news="${n.id}">
      <div class="date">${esc(n.d.slice(5).replace("-", "/"))}<div>${R.impHTML(n.imp)}</div></div>
      <div style="min-width:0">
        <h3>${esc(title)}</h3>
        ${o.compact ? "" : `<div class="why">${esc(n.why)}</div>`}
        <div class="meta"><span class="chip">${esc(T(n.cat))}</span>${n.co.map((c) => `<span class="chip">${esc(R.coName(c))}</span>`).join("")}${n.lines.map(R.lineChip).join("")}${R.dirHTML(n.impact.dir)}${R.simTag(n.real)}
          ${o.merged && evCount > 1 ? `<span class="badge">${evCount} ${T("則相關報導已合併")}</span>` : ""}${fb ? `<span class="note">${T("已回饋：")}${esc({ useful: "有用", irrelevant: "不相關", wrongcat: "分類錯" }[fb.t] || "")}</span>` : ""}
          <span class="note">${esc(n.src)}</span></div>
      </div></button>`;
  };
  R.newsItem = newsItem;

  // ================= B. INTEL =================
  R.intelFilter = null;
  R.ROUTES.intel = (v) => {
    const f = Object.assign({ q: "", co: "", line: "", cat: "", imp: 1, real: "", days: 0, merged: true, sem: false }, R.intelState || {}, R.intelFilter || {});
    R.intelFilter = null; R.intelState = f;
    v.innerHTML = `<div class="ph"><div><div class="eyebrow">${T("B・新聞與情報監控")}</div><h1>${T("情報動態")}</h1><p>${T("系統自動蒐集新聞、主管機關公告與各公司官網，AI 負責分類、打標籤、評重要性，並寫出對法巴的影響。")}</p></div>
      <div class="acts"><button class="btn" id="pasteBtn">${T("貼上文章讓 AI 分析")}</button><button class="btn primary" id="ingestBtn" data-need="edit">${T("立即抓取最新情報")}</button></div></div>
      <div class="card" style="padding:12px 16px"><div class="row between"><div class="row small ink2"><span class="light green"><i></i></span>${T("9 個來源・上次抓取 2026-10-03 09:30・本月蒐集 607 則，AI 篩出")} ${R.allNews().length} ${T("則相關情報")} <a href="#admin">${T("管理來源")}</a></div>
        <div class="row"><span class="small muted">${T("顯示語言")}</span><div class="seg" role="group" aria-label="${T("語言")}"><button data-lang="zh" aria-pressed="${S.lang !== "en"}">${T("中文")}</button><button data-lang="en" aria-pressed="${S.lang === "en"}">English</button></div></div></div></div>
      <div class="card" style="padding:14px 16px"><div class="grid fgrid" style="grid-template-columns:minmax(0,2fr) repeat(4,minmax(0,1fr));gap:10px" id="filters">
        <div class="field"><label for="fq">${T("關鍵字")}${f.sem ? "（語意搜尋）" : ""}</label><div class="row" style="flex-wrap:nowrap"><input id="fq" type="search" value="${esc(f.q)}" placeholder="${T("例如：誰在搶銀行通路")}" style="flex:1"><label class="row small" title="${T("用 AI 理解問題意思再找相關情報")}"><input type="checkbox" id="fsem" ${f.sem ? "checked" : ""}>${T("語意")}</label></div></div>
        <div class="field"><label for="fco">${T("公司")}</label><select id="fco"><option value="">${T("全部公司")}</option>${D.COMPANIES.map((c) => `<option value="${c.id}" ${f.co === c.id ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></div>
        <div class="field"><label for="fcat">${T("分類")}</label><select id="fcat"><option value="">${T("全部分類")}</option>${D.CATS.map((c) => `<option value="${esc(c)}" ${f.cat === c ? "selected" : ""}>${esc(T(c))}</option>`).join("")}</select></div>
        <div class="field"><label for="fimp">${T("重要性")}</label><select id="fimp">${[1, 2, 3, 4, 5].map((i) => `<option value="${i}" ${+f.imp === i ? "selected" : ""}>${i === 1 ? "全部" : `${i} 以上`}</option>`).join("")}</select></div>
        <div class="field"><label for="fdays">${T("時間")}</label><select id="fdays">${[[0, "全部"], [7, "近 7 天"], [30, "近 30 天"], [90, "近 90 天"]].map(([d, t]) => `<option value="${d}" ${+f.days === d ? "selected" : ""}>${t}</option>`).join("")}</select></div>
      </div>
      <div class="row between" style="margin-top:10px"><div class="row">${Object.keys(D.LINES).map((l) => `<button class="chip btnlike ${f.line === l ? "on" : ""}" data-fline="${l}"><span class="sw" style="background:${R.lineColor(l)}"></span>${esc(T(D.LINES[l].name))}</button>`).join("")}
        <select id="freal" aria-label="${T("資料來源類型")}" style="padding:2px 8px;font-size:12px"><option value="">${T("公開＋模擬")}</option><option value="real" ${f.real === "real" ? "selected" : ""}>${T("只看公開報導")}</option><option value="sim" ${f.real === "sim" ? "selected" : ""}>${T("只看模擬情境")}</option></select></div>
        <div class="row"><span class="small muted">B6</span><div class="seg"><button data-merge="1" aria-pressed="${f.merged}">${T("事件卡（合併）")}</button><button data-merge="0" aria-pressed="${!f.merged}">${T("全部報導")}</button></div></div></div></div>
      <div id="semNote"></div>
      <div class="card flush"><div id="feed" class="feed"></div></div>`;
    const draw = (ids) => {
      let list = R.allNews().filter((n) => (!f.co || n.co.includes(f.co)) && (!f.line || n.lines.includes(f.line)) && (!f.cat || n.cat === f.cat) && n.imp >= f.imp && (!f.days || R.daysAgo(n.d) <= f.days) && (!f.real || (f.real === "real") === n.real));
      if (ids) list = ids.map((id) => list.find((n) => n.id === id)).filter(Boolean);
      else if (f.q && !f.sem) { const q = f.q.toLowerCase(); list = list.filter((n) => (n.t + n.sum.join("") + n.why + n.co.map(R.coName).join("")).toLowerCase().includes(q)); }
      if (f.merged) { const seen = new Set(); list = list.filter((n) => (!n.ev ? true : seen.has(n.ev) ? false : seen.add(n.ev))); }
      R.$("#feed", v).innerHTML = list.map((n) => newsItem(n, { merged: f.merged })).join("") || `<div class="empty">${T("沒有符合條件的情報。試著放寬篩選或清除關鍵字。")}</div>`;
    };
    draw();
    const upd = () => { f.q = R.$("#fq", v).value; f.co = R.$("#fco", v).value; f.cat = R.$("#fcat", v).value; f.imp = +R.$("#fimp", v).value; f.days = +R.$("#fdays", v).value; f.real = R.$("#freal", v).value; f.sem = R.$("#fsem", v).checked; R.$("#semNote", v).innerHTML = ""; if (!f.sem || !f.q) draw(); };
    ["#fco", "#fcat", "#fimp", "#fdays", "#freal", "#fsem"].forEach((s) => (R.$(s, v).onchange = upd));
    R.$("#fq", v).oninput = () => { if (!R.$("#fsem", v).checked) upd(); };
    R.$("#fq", v).onkeydown = async (e) => {
      if (e.key !== "Enter" || !R.$("#fsem", v).checked) return;
      upd(); const note = R.$("#semNote", v); note.innerHTML = `<span class="thinking">${T("AI 正在理解「")}${esc(f.q)}${T("」並比對情報…")}</span>`;
      try {
        const res = await R.AI.run({ feature: "B7 語意搜尋", json: true, tier: "quick", prompt: `你是情報檢索系統。依使用者問題的「意思」（不只是字面），從下列情報中找出相關的，依相關度排序。只回覆 JSON：{"ids":["N01"],"reason":"一句話說明怎麼理解這個問題"}\n\n問題：${f.q}\n\n${R.ctxNews()}`,
          demo: semDemo(f.q) });
        const ids = (res.data.ids || []).filter((id) => R.news(id));
        note.innerHTML = `<div class="callout small"><span class="tag-ai">${T("語意搜尋")}</span> ${esc(res.data.reason || "")}（找到 ${ids.length} 則${res.demo ? "，示範模式以同義詞比對" : ""}）</div>`;
        draw(ids);
      } catch (err) { note.innerHTML = `<div class="callout crit small">${esc(err.message)}</div>`; }
    };
    R.$$("[data-fline]", v).forEach((b) => (b.onclick = () => { f.line = f.line === b.dataset.fline ? "" : b.dataset.fline; R.route(); }));
    R.$$("[data-merge]", v).forEach((b) => (b.onclick = () => { f.merged = b.dataset.merge === "1"; R.route(); }));
    R.$$("[data-lang]", v).forEach((b) => (b.onclick = () => R.acct.updatePrefs(R.session.uid, { lang: b.dataset.lang }))); // 跟全站語言設定同步
    R.$("#ingestBtn", v).onclick = () => ingest(() => R.route());
    R.$("#pasteBtn", v).onclick = () => pasteDialog();
  };
  const SYN = { 銀行: ["銀行", "銀保", "通路", "貨架", "App"], 利率: ["宣告利率", "利率", "利差"], 分紅: ["分紅", "實現率"], 房貸: ["房貸", "附約"], 費用: ["費用", "前置", "揭露"], 高齡: ["高齡", "退休", "年金"], 數位: ["App", "線上", "數位"] };
  const semDemo = (q) => {
    const keys = Object.keys(SYN).filter((k) => q.includes(k) || SYN[k].some((s) => q.includes(s)));
    const terms = keys.flatMap((k) => SYN[k]).concat(q.split(/\s+/));
    const ids = R.allNews().map((n) => ({ id: n.id, s: terms.filter((t) => t && (n.t + n.sum.join("") + n.ch).includes(t)).length })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).map((x) => x.id);
    return { ids: ids.slice(0, 8), reason: keys.length ? `把問題理解為與「${keys.join("、")}」相關，並擴充同義詞：${keys.flatMap((k) => SYN[k]).join("、")}` : "以關鍵字比對" };
  };

  // ---------- B1 ingest ----------
  const INBOX_DEMO = {
    N90: { cat: "競品新商品", co: ["allianz"], lines: ["par"], ch: "銀行／業務員", cur: "USD", seg: "中高齡退休族", imp: 5, why: "安聯在分紅戰場加速，第四季與法巴新品正面撞期。", sum: ["安聯第四季將推第二張分紅保單。", "主打結合長期照顧保障。", "最低保費約 USD 1,500，銀行與業務員雙通路。"], impact: { lines: ["par"], dir: "neg", text: "法巴分紅新品需提前定案差異化賣點（例如分紅透明度、健康管理服務），並與銀行確認上架時程。" }, en: { t: "Allianz to launch a second participating policy in Q4 with long-term care cover", sum: ["Allianz plans a second participating policy in Q4.", "It bundles long-term care protection.", "Minimum premium is about USD 1,500, sold via banks and agents."] } },
    N91: { cat: "宣告利率", co: ["pru"], lines: ["usd"], ch: "業務員／銀行", cur: "USD", seg: "家庭保障", imp: 3, why: "市場出現首家調降，利率競爭可能趨緩。", sum: ["保誠美元利變壽險 10 月宣告利率由 4.25% 調降至 4.15%。", "原因為投資收益率變動。", "與國泰、安達調升方向相反。"], impact: { lines: ["usd"], dir: "pos", text: "利差縮小，法巴 4.10% 的劣勢略為減輕，可再觀察一個月。" }, en: { t: "Prudential cuts USD declared rate to 4.15% in October", sum: ["Prudential lowered its USD declared rate from 4.25% to 4.15%.", "It cites changes in investment yield.", "This runs counter to Cathay's and Chubb's increases."] } },
    N92: { cat: "法規監理", co: [], lines: ["inv", "usd"], ch: "全通路", cur: "—", seg: "高齡客戶", imp: 4, why: "影響法巴投資型與美元商品的銀行端銷售流程。", sum: ["65 歲以上客戶投保投資型與外幣保單需強化適合度評估。", "需進行關懷提問。", "需保留錄音錄影紀錄。"], impact: { lines: ["inv", "usd"], dir: "neg", text: "銀行端作業時間拉長，可能影響高齡客群成交率；建議提供合作銀行數位化的關懷提問工具。" }, en: { t: "Regulator issues elderly-customer suitability guidance", sum: ["Customers aged 65+ buying investment-linked or FX policies need stronger suitability checks.", "Care questions are required.", "Audio/video records must be kept."] } },
  };
  const analyzePrompt = (title, body) => `${R.SYS}\n\n請分析下列保險新聞，回覆 JSON（只能用指定代碼）：\n{"cat":"從 ${D.CATS.join("/")} 擇一","co":["公司代碼"],"lines":["戰場代碼"],"ch":"通路","cur":"幣別","seg":"目標客群","imp":1到5,"why":"為什麼重要（30字內）","sum":["三句摘要"],"impact":{"lines":["戰場代碼"],"dir":"neg|pos|neu","text":"對法巴的影響與建議（80字內）"},"en":{"t":"English title","sum":["three English sentences"]}}\n公司代碼：${D.COMPANIES.map((c) => `${c.id}=${c.name}`).join("、")}\n戰場代碼：${Object.values(D.LINES).map((l) => `${l.id}=${l.name}`).join("、")}\n\n標題：${title}\n內文：${body}`;
  const ingest = (after) => {
    R.openSheet({ title: T("立即抓取最新情報"), modal: true, sub: "B1 自動蒐集 → B2–B5 AI 分析", body: `<div id="ingLog" class="stack small"></div>`, mount: async (el) => {
      const log = (h) => el.querySelector("#ingLog").insertAdjacentHTML("beforeend", `<div>${h}</div>`);
      const pending = D.INBOX.filter((x) => !S.ingested.includes(x.id));
      log(`<span class="mono muted">${R.now()}</span> 連線 9 個來源（RSS、主管機關、各公司官網）…`); await R.sleep(500);
      log(`<span class="mono muted">${R.now()}</span> 已略過 1 個依 robots 規則停用的來源`); await R.sleep(300);
      if (!pending.length) { log(`沒有新的相關情報。示範資料已全部抓取，可在後台「重設示範資料」重來。`); return; }
      log(`<span class="mono muted">${R.now()}</span> ${T("取得 47 則新文章，關鍵字預篩後剩")} ${pending.length} 則，交給 AI 分析：`);
      for (const it of pending) {
        const row = document.createElement("div"); row.className = "card"; row.style.padding = "10px 12px"; row.innerHTML = `<b>${esc(it.t)}</b><div class="thinking">${T("AI 分類、打標籤、評重要性中…")}</div>`; el.querySelector("#ingLog").appendChild(row);
        try {
          const r = await R.AI.run({ feature: "B2–B5 情報分析", json: true, tier: "quick", prompt: analyzePrompt(it.t, it.body), demo: INBOX_DEMO[it.id] });
          const a = normalize(r.data, INBOX_DEMO[it.id]);
          const n = Object.assign({ id: it.id, d: it.d, t: it.t.replace("（模擬）", ""), src: it.src, real: false, url: null, ev: it.id === "N90" ? "E1" : it.id === "N91" ? "E2" : null, isNew: true, aiLive: !r.demo }, a);
          S.newsExtra.push(n); S.ingested.push(it.id); R.save(); R.audit("抓取並分析情報", it.id);
          row.innerHTML = `<div class="row between"><b>${esc(n.t)}</b>${R.impHTML(n.imp)}</div><div class="meta row" style="margin-top:4px"><span class="chip">${esc(T(n.cat))}</span>${n.co.map((c) => `<span class="chip">${esc(R.coName(c))}</span>`).join("")}${n.lines.map(R.lineChip).join("")}${R.dirHTML(n.impact.dir)}<span class="tag-ai">${r.demo ? "示範分析" : "AI 即時分析"}</span></div><div class="small ink2" style="margin-top:4px">${esc(n.why)}</div>`;
        } catch (e) { row.innerHTML += `<div class="callout crit small">${esc(e.message)}</div>`; }
      }
      log(`<div class="row" style="margin-top:6px"><button class="btn primary" id="ingDone">${T("查看情報動態")}</button></div>`);
      el.querySelector("#ingDone").onclick = () => { R.closeLayer(); after && after(); R.renderBell(); };
    } });
  };
  const normalize = (a, fb) => {
    a = a && typeof a === "object" ? a : {}; fb = fb || {};
    const ok = (arr, valid) => (Array.isArray(arr) ? arr.filter((x) => valid.includes(x)) : []);
    const coIds = D.COMPANIES.map((c) => c.id), lineIds = Object.keys(D.LINES);
    const out = {
      cat: D.CATS.includes(a.cat) ? a.cat : fb.cat || "公司策略", co: ok(a.co, coIds), lines: ok(a.lines, lineIds),
      ch: a.ch || fb.ch || "—", cur: a.cur || "—", seg: a.seg || "—", imp: Math.max(1, Math.min(5, Math.round(+a.imp || fb.imp || 3))),
      why: a.why || fb.why || "", sum: Array.isArray(a.sum) && a.sum.length ? a.sum.slice(0, 3).map(String) : fb.sum || [],
      impact: { lines: ok(a.impact && a.impact.lines, lineIds), dir: ["neg", "pos", "neu"].includes(a.impact && a.impact.dir) ? a.impact.dir : "neu", text: (a.impact && a.impact.text) || "" },
      en: a.en && a.en.t ? { t: String(a.en.t), sum: Array.isArray(a.en.sum) ? a.en.sum.map(String) : [] } : fb.en || null,
    };
    if (!out.lines.length) out.lines = out.impact.lines.length ? out.impact.lines : fb.lines || ["inv"];
    if (!out.impact.lines.length) out.impact.lines = out.lines;
    return out;
  };
  R.normalizeNews = normalize;
  const pasteDialog = () => {
    R.openSheet({ title: T("貼上文章讓 AI 分析"), modal: true, sub: "可貼新聞、公告或競品 DM 文字", body: `
      <div class="field"><label for="pt">${T("標題")}</label><input id="pt" type="text" value="（範例）友邦人壽推出外幣分紅保單線上試算，30 秒看分紅情境"></div>
      <div class="field"><label for="pb">${T("內文")}</label><textarea id="pb" rows="6">友邦人壽宣布在官網與合作銀行 App 推出美元分紅保單線上試算工具，客戶輸入年齡與預算即可看到高、中、低三種分紅情境與保額成長。友邦表示將以此強化分紅商品的透明度，第四季起於三家合作銀行上線。</textarea></div>
      <div class="row"><button class="btn primary" id="pgo">${T("AI 分析")}</button><span class="note">${T("分析結果可加入情報庫")}</span></div><div id="pout"></div>`,
      mount: (el) => { el.querySelector("#pgo").onclick = async () => {
        const t = el.querySelector("#pt").value.trim(), b = el.querySelector("#pb").value.trim(); if (!b) return R.toast(T("請先貼上內文"));
        const out = el.querySelector("#pout"); out.innerHTML = `<span class="thinking">${T("AI 分析中…")}</span>`;
        try {
          const r = await R.AI.run({ feature: "B2–B5 貼上分析", json: true, tier: "quick", prompt: analyzePrompt(t, b), demo: { cat: "競品新商品", co: ["aia"], lines: ["par"], ch: "銀行／數位", cur: "USD", seg: "家庭保障", imp: 4, why: "分紅透明度成為新的競爭點，與法巴差異化方向重疊。", sum: ["友邦推出美元分紅保單線上試算工具。", "可看高中低三種分紅情境。", "第四季於三家合作銀行上線。"], impact: { lines: ["par"], dir: "neg", text: "法巴規劃中的「透明分紅」差異化賣點被搶先，建議加快試算工具並強調分紅說明品質。" }, en: { t: "AIA launches online participating-policy illustration tool", sum: ["AIA launched an online illustration tool for USD participating policies.", "It shows high, mid and low dividend scenarios.", "It rolls out to three partner banks in Q4."] } } });
          const a = normalize(r.data);
          out.innerHTML = `<div class="ai-out"><div class="row"><span class="chip">${esc(a.cat)}</span>${a.co.map((c) => `<span class="chip">${esc(R.coName(c))}</span>`).join("")}${a.lines.map(R.lineChip).join("")}${R.impHTML(a.imp)}${R.dirHTML(a.impact.dir)}</div>
            <p style="margin-top:8px"><b>${T("為什麼重要：")}</b>${esc(a.why)}</p><ul class="md">${a.sum.map((s) => `<li>${esc(s)}</li>`).join("")}</ul><p><b>${T("對法巴的影響：")}</b>${esc(a.impact.text)}</p>${R.aiMeta(r)}</div>
            <div class="row" style="margin-top:10px"><button class="btn primary" id="padd" data-need="edit">${T("加入情報庫")}</button></div>`;
          out.querySelector("#padd").onclick = () => { const n = Object.assign({ id: "N" + (100 + S.newsExtra.length), d: D.TODAY, t: t || "使用者貼上的文章", src: "使用者貼上", real: false, url: null, ev: null, isNew: true }, a); S.newsExtra.push(n); R.save(); R.audit("新增情報（貼上）", n.id); R.closeLayer(); R.toast(T("已加入情報庫")); R.route(); };
        } catch (e) { out.innerHTML = `<div class="callout crit">${esc(e.message)}</div>`; }
      }; } });
  };

  // ---------- news detail ----------
  R.openNews = (id) => {
    const n = R.news(id); if (!n) return;
    const evs = n.ev ? R.allNews().filter((x) => x.ev === n.ev && x.id !== n.id) : [];
    const rel = R.allProducts().filter((p) => n.lines.includes(p.line) && (n.co.includes(p.co) || p.co === "cardif")).slice(0, 6);
    const watched = n.co.some((c) => S.watch.co.includes(c));
    const render = (el) => {
      const showEn = el.dataset.en === "1" && n.en;
      el.innerHTML = `
        <div class="row">${R.impHTML(n.imp)}<span class="small">${T("重要性")} ${n.imp}/5</span>${R.dirHTML(n.impact.dir)}${R.simTag(n.real)}${n.isNew ? `<span class="tag-ai">${T("新抓取")}</span>` : ""}</div>
        <div class="callout"><b>${T("為什麼重要（B4 評分理由）")}</b><div>${esc(n.why)}</div></div>
        <section class="stack"><div class="row between"><h3 style="font-size:14px">${T("三行摘要")} <span class="note">B5</span></h3><div class="seg"><button data-l="zh" aria-pressed="${!showEn}">${T("中文")}</button><button data-l="en" aria-pressed="${!!showEn}">English</button></div></div>
          ${showEn ? `<p><b>${esc(n.en.t)}</b></p><ol class="md">${n.en.sum.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>` : `<ol class="md" style="margin:0">${n.sum.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>`}
          ${!n.en ? `<div><button class="btn sm" id="trBtn">${T("AI 翻譯成英文（B10）")}</button><div id="trOut"></div></div>` : ""}</section>
        <section class="stack"><h3 style="font-size:14px">${T("對法巴的影響")}</h3><div class="row">${n.impact.lines.map(R.lineChip).join("")}${R.dirHTML(n.impact.dir)}</div><p>${esc(n.impact.text)}</p>
          <div><button class="btn sm" id="deepBtn">${T("AI 深入分析：建議行動")}</button></div><div id="deepOut"></div></section>
        <section class="stack"><h3 style="font-size:14px">${T("AI 標籤")} <span class="note">B2・B3</span></h3>
          <table class="t"><tbody><tr><th>${T("分類")}</th><td>${esc(T(n.cat))}</td></tr><tr><th>${T("公司")}</th><td>${n.co.map(R.coChip).join(" ") || "—"}</td></tr><tr><th>${T("險種戰場")}</th><td>${n.lines.map(R.lineChip).join(" ")}</td></tr><tr><th>${T("幣別")}</th><td>${esc(n.cur)}</td></tr><tr><th>${T("通路")}</th><td>${esc(n.ch)}</td></tr><tr><th>${T("目標客群")}</th><td>${esc(n.seg)}</td></tr></tbody></table></section>
        <section class="stack"><h3 style="font-size:14px">${T("來源")} <span class="note">B8</span></h3>
          <div class="small">${esc(n.src)}・發布 ${esc(n.d)}・擷取 ${esc(n.d)} 09:30</div>
          ${n.url ? `<a href="${esc(n.url)}" target="_blank" rel="noopener">${T("開啟原文 ↗")}</a>` : `<div class="note">${T("此為模擬情境，沒有原文連結。正式版會連到原始報導。")}</div>`}
          <div class="note">${T("只保存摘要與連結，不轉載全文（O7）。")}</div></section>
        ${evs.length ? `<section class="stack"><h3 style="font-size:14px">${T("同一事件的其他報導")} <span class="note">${T("B6 已合併")}</span></h3>${evs.map((x) => `<button class="btn ghost" style="justify-content:flex-start;text-align:left;white-space:normal" data-open-news="${x.id}"><span class="mono small muted">${esc(x.d)}</span> ${esc(x.t)}</button>`).join("")}</section>` : ""}
        ${rel.length ? `<section class="stack"><h3 style="font-size:14px">${T("相關商品")}</h3><div class="row">${rel.map((p) => `<button class="chip btnlike" data-open-product="${p.id}">${p.co === "cardif" ? "★ " : ""}${esc(R.coName(p.co))}｜${esc(p.name.replace("（示範）", ""))}</button>`).join("")}</div></section>` : ""}
        <section class="stack"><h3 style="font-size:14px">${T("這則分析準確嗎？")} <span class="note">${T("B9 回饋會用來調整模型")}</span></h3>
          <div class="row"><button class="btn sm" data-fb="useful">${T("有用")}</button><button class="btn sm" data-fb="irrelevant">${T("不相關")}</button><select id="fbCat" aria-label="${T("正確分類")}" style="font-size:12px"><option value="">${T("分類錯了，應該是…")}</option>${D.CATS.map((c) => `<option>${c}</option>`).join("")}</select>
          ${S.fb[n.id] ? `<span class="note">${T("已回饋（")}${esc(S.fb[n.id].u)}）</span>` : ""}</div></section>
        <section class="row"><button class="btn" id="watchBtn">${watched ? "已追蹤相關公司" : "追蹤這家公司"}</button></section>
        ${R.collabBlock(n.id, "情報")}`;
      el.querySelectorAll("[data-l]").forEach((b) => (b.onclick = () => { el.dataset.en = b.dataset.l === "en" && n.en ? "1" : "0"; if (b.dataset.l === "en" && !n.en) R.toast(T("這則還沒有英文版，請用 AI 翻譯")); render(el); }));
      const tr = el.querySelector("#trBtn"); if (tr) tr.onclick = async () => { const o = el.querySelector("#trOut"); o.innerHTML = `<span class="thinking">${T("翻譯中…")}</span>`;
        try { const r = await R.AI.run({ feature: "B10 英文翻譯", tier: "quick", prompt: `Translate into concise business English (title line, then 3 bullets):\n${n.t}\n${n.sum.join("\n")}`, demo: `**${n.t}**\n- (Demo) English summary will be generated live when AI is connected.`, onText: ({ text }) => (o.innerHTML = R.md(text)) }); o.innerHTML = `<div class="md">${R.md(r.text)}</div>${R.aiMeta(r)}`; } catch (e) { o.innerHTML = `<div class="callout crit">${esc(e.message)}</div>`; } };
      el.querySelector("#deepBtn").onclick = async () => { const o = el.querySelector("#deepOut"); o.innerHTML = `<div class="ai-out"><span class="thinking">${T("AI 分析中，約 10–30 秒…")}</span></div>`;
        const prodCtx = R.ctxProducts(R.allProducts().filter((p) => n.lines.includes(p.line)));
        try { const r = await R.AI.run({ feature: "B5 深入分析", prompt: `${R.SYS}\n\n針對這則情報，寫出：1) 這件事的本質（一句話）2) 對法巴哪條商品線、哪個商品影響最大 3) 三個具體建議行動（含負責部門：商品開發/精算/行銷/通路）。200 字內，Markdown，附來源編號。\n\n情報：\n${R.ctxNews([n])}\n\n相關商品：\n${prodCtx}`,
            demo: deepDemo(n), onText: ({ text }) => (o.innerHTML = `<div class="ai-out md">${R.md(text)}</div>`) });
          o.innerHTML = `<div class="ai-out"><div class="md">${R.md(r.text)}</div>${R.aiMeta(r)}</div>`; R.audit("AI 深入分析", n.id); } catch (e) { o.innerHTML = `<div class="callout crit">${esc(e.message)}</div>`; } };
      el.querySelectorAll("[data-fb]").forEach((b) => (b.onclick = () => { S.fb[n.id] = { t: b.dataset.fb, u: R.me().name }; R.save(); R.audit("情報回饋", `${n.id}：${b.textContent}`); R.toast(T("謝謝，回饋已記錄")); render(el); }));
      el.querySelector("#fbCat").onchange = (e) => { if (!e.target.value) return; S.fb[n.id] = { t: "wrongcat", to: e.target.value, u: R.me().name }; R.save(); R.audit("情報回饋：分類錯", `${n.id} → ${e.target.value}`); R.toast(T("已回報正確分類：{c}", { c: T(e.target.value) })); render(el); };
      el.querySelector("#watchBtn").onclick = () => { n.co.forEach((c) => { if (!S.watch.co.includes(c)) S.watch.co.push(c); }); R.save(); R.toast(T("已加入追蹤清單")); render(el); };
      R.bindCollab(el, () => render(el));
    };
    R.openSheet({ title: esc(S.lang === "en" && n.en ? n.en.t : n.t), sub: `<span class="mono">${esc(n.id)}</span>・${esc(n.d)}・${esc(n.src)}`, body: "", mount: (el) => { el.dataset.en = S.lang === "en" ? "1" : "0"; render(el); } });
  };
  const deepDemo = (n) => {
    if (n.id === "N01" || n.id === "N90") return `**本質**：投資型龍頭用低門檻＋長照附約切入分紅，並借重既有銀行通路快速放量 [N01] [N02]。\n\n**影響最大**：分紅戰場，特別是法巴美元分紅終身壽險 [P02]（最低保費 USD 3,000 高於安聯的 USD 2,000 [P06]）。\n\n**建議行動**\n1. 商品開發：下半年分紅新品評估把最低保費降到 USD 2,000 以下，並加長照或健康管理服務（可延用豐祿人生的健康管理資源 [P01]）。\n2. 通路：本週與前三大合作銀行確認第四季主推清單與上架時程。\n3. 行銷：準備「分紅透明說明」素材，回應實現率比較 [N11]。`;
    if (n.lines.includes("usd")) return `**本質**：美元利變商品宣告利率競賽持續，利差直接影響銀行理專推薦 [${n.id}]。\n\n**影響最大**：法巴美元利率變動型年金 [P05]，目前 4.10%，低於安達 4.40% [P11] 與國泰 4.35% [P14]。\n\n**建議行動**\n1. 精算：試算調升 0.1–0.2 個百分點的資產負債影響。\n2. 商品開發：若不調利率，強化解約費用期間或附加服務作為賣點。\n3. 通路：提供理專「總報酬」比較表，而非只比宣告利率。`;
    if (n.lines.includes("mort")) return `**本質**：房貸壽險從「銀行櫃台搭售」轉向「數位投保＋附約」 [${n.id}]。\n\n**影響最大**：法巴房貸定期壽險 [P03]，目前沒有附約、線上體驗待加強。\n\n**建議行動**\n1. 商品開發：把健康、傷害附約列為第四季優先（呼應總經理公開規劃 [N20]）。\n2. 通路：與合作銀行討論 API 串接，在房貸 App 流程內投保。\n3. 法遵：確認銷售頁面清楚揭露「非貸款必要條件」[G6]。`;
    return `**本質**：${n.why}\n\n**影響最大**：${n.impact.lines.map((l) => D.LINES[l].name).join("、")}。\n\n**建議行動**\n1. 商品開發：比較相關競品規格，確認是否需要調整。\n2. 行銷：更新銷售話術與比較素材。\n3. 通路：向合作銀行說明我方優勢。 [${n.id}]`;
  };

  // ================= G. REGS =================
  R.ROUTES.regs = (v) => {
    const topics = ["全部", ...Array.from(new Set(D.REGS.map((g) => g.topic)))];
    const cur = R.regTopic || "全部";
    const liveOnly = !!(D.LIVE && R.regLiveOnly);
    const list = D.REGS.filter((g) => (cur === "全部" || g.topic === cur) && (!liveOnly || g.live));
    const relNews = R.allNews().filter((n) => n.cat === "法規監理");
    // live：情報平台自動抓取（保發中心、金管會新聞稿），影響是規則判定、受影響商品是真實商品名稱
    const regProducts = (g) => g.live
      ? g.self_products.map((n) => `<span class="chip">${esc(n)}</span>`).join("") + (g.self_count > g.self_products.length ? `<span class="note">${T("等共")} ${g.self_count} ${T("張")}</span>` : "")
      : R.allProducts().filter((p) => p.co === "cardif" && g.lines.includes(p.line)).map((p) => `<button class="chip btnlike" data-open-product="${p.id}">${esc(p.name.replace("（示範）", ""))}</button>`).join("");
    v.innerHTML = `<div class="ph"><div><div class="eyebrow">${T("G・法規與監理動態（商品面）")}</div><h1>${T("法規動態")}</h1><p>${T("只看「法規對商品設計的影響」。裁罰案例與稽核追蹤屬於 5-1 題範圍，這裡不處理。")}</p><p class="note">${T("資料來源：法規雷達（data-live.js）。等法規改成事件格式（type＝regulation）後會改接 API。")}</p></div>
      <div class="acts"><button class="btn primary" id="regAI">${T("貼上法規條文讓 AI 解析")}</button></div></div>
      ${D.LIVE ? `<div class="callout row between"><span>${T("其中")} <b>${D.LIVE.regs}</b> ${T("筆是從保發中心、金管會自動抓取的真實資料（資料最新日期")} ${esc(D.LIVE.asOf)}，匯出時間 ${esc(D.LIVE.generated)}${T("），影響為規則判定。")}</span><button class="chip btnlike${liveOnly ? " on" : ""}" id="regLive">${T("只看真實資料")}</button></div>` : ""}
      <div class="tabs" role="tablist">${topics.map((t) => `<button role="tab" aria-selected="${t === cur}" data-topic="${esc(t)}">${esc(t)}</button>`).join("")}</div>
      ${cur !== "全部" && TOPIC_SUM[cur] ? `<div class="callout"><b>${T("專題：")}${esc(cur)}</b><div>${esc(TOPIC_SUM[cur])}</div></div>` : ""}
      <div class="grid g-main" style="align-items:start"><div class="stack" style="gap:14px">${list.map((g) => `
        <article class="card"><div class="row between"><div class="row"><span class="mono small muted">${esc(g.d)}</span><span class="chip">${esc(g.status)}</span><span class="chip">${esc(g.topic)}</span>${g.live ? `<span class="chip">${esc(g.src)}</span>` : ""}${R.simTag(g.real)}</div><span class="mono small muted">${esc(g.id)}</span></div>
          <h2 style="font-size:16px;margin:8px 0">${esc(g.t)}</h2>
          <p class="ink2">${g.live ? `<span class="chip">${T("規則判定")}</span>` : `<span class="tag-ai">${T("AI 解析")}</span>`} ${esc(g.analysis)}</p>
          <div class="grid g2" style="margin-top:10px"><div><div class="small muted">${g.live ? "建議檢視" : "商品設計注意事項（G2）"}</div>${g.design.length ? `<ul class="md small" style="margin:4px 0">${g.design.map((d) => `<li>${esc(d)}</li>`).join("")}</ul>` : `<div class="note" style="margin-top:6px">—</div>`}</div>
          <div><div class="small muted">${T("受影響的法巴商品線（G3）")}</div><div class="row" style="margin-top:6px">${g.affected.map((a) => { const L = Object.values(D.LINES).find((l) => l.name === a); return L ? R.lineChip(L.id) : `<span class="chip">${esc(a)}</span>`; }).join("") || `<span class="note">—</span>`}</div>
          <div class="small muted" style="margin-top:8px">${T("受影響商品")}</div><div class="row" style="margin-top:4px">${regProducts(g) || `<span class="note">—</span>`}</div></div></div>
          ${g.url ? `<a class="small" href="${esc(g.url)}" target="_blank" rel="noopener">${T("來源 ↗")}</a>` : `<span class="note">${T("模擬情境，無原文連結")}</span>`}</article>`).join("")}</div>
        <div class="stack" style="gap:14px"><section class="card"><div class="card-h"><h3>${T("相關監理新聞")}</h3><span class="code">G1</span></div><div class="feed" style="margin:0 -18px -18px">${relNews.map((n) => newsItem(n, { compact: true })).join("")}</div></section>
        <section class="card"><div class="card-h"><h3>${T("蒐集範圍")}</h3></div><ul class="md small" style="margin:0"><li>${T("金管會保險局：法規異動、函令、新聞稿（每日）")}</li><li>${T("壽險公會：自律規範、公告（每週）")}</li><li>${T("新聞媒體中的監理動態（每小時）")}</li></ul></section></div></div>`;
    R.$$("[data-topic]", v).forEach((b) => (b.onclick = () => { R.regTopic = b.dataset.topic; R.route(); }));
    const lb = R.$("#regLive", v);
    if (lb) lb.onclick = () => { R.regLiveOnly = !R.regLiveOnly; R.route(); };
    R.$("#regAI", v).onclick = () => R.openSheet({ title: T("貼上法規條文讓 AI 解析"), modal: true, sub: "G2 法規重點自動解析", body: `
      <div class="field"><label for="rgt">${T("條文或公告內容")}</label><textarea id="rgt" rows="7">（範例）保險業銷售外幣計價保險商品時，應於建議書以圖表方式揭露匯率變動對保單價值之影響，並至少列示匯率升值、持平、貶值各 10% 之情境。本規定自 2027 年 1 月 1 日起適用於新銷售之商品。</textarea></div>
      <div class="row"><button class="btn primary" id="rgGo">${T("AI 解析")}</button></div><div id="rgOut"></div>`,
      mount: (el) => { el.querySelector("#rgGo").onclick = async () => {
        const o = el.querySelector("#rgOut"); o.innerHTML = `<span class="thinking">${T("AI 解析中…")}</span>`;
        try {
          const r = await R.AI.run({ feature: "G2 法規解析", json: true, prompt: `${R.SYS}\n\n解析下列法規對法巴商品設計的影響。只回覆 JSON：{"summary":"一句話重點","effective":"生效日或未知","lines":["inv|par|mort|usd"],"design":["商品設計注意事項，3 點"],"products":["受影響的法巴商品編號"],"urgency":"高|中|低"}\n法巴商品：\n${R.ctxProducts(R.allProducts().filter((p) => p.co === "cardif"))}\n\n條文：\n${el.querySelector("#rgt").value}`,
            demo: { summary: "外幣保單建議書需以圖表揭露匯率 ±10% 情境。", effective: "2027-01-01", lines: ["usd", "par"], design: ["更新美元商品建議書範本，加入三種匯率情境圖表", "銀行端試算系統需同步修改", "理專訓練教材加入匯率風險說明"], products: ["P02", "P05", "P01"], urgency: "中" } });
          const a = r.data;
          o.innerHTML = `<div class="ai-out"><p><b>${esc(a.summary || "")}</b></p><div class="row" style="margin:8px 0"><span class="chip">${T("生效：")}${esc(a.effective || "未知")}</span><span class="chip">${T("急迫性：")}${esc(a.urgency || "—")}</span>${(a.lines || []).filter((l) => D.LINES[l]).map(R.lineChip).join("")}</div>
            <ul class="md">${(a.design || []).map((d) => `<li>${esc(d)}</li>`).join("")}</ul><div class="row">${(a.products || []).filter(R.prod).map((p) => `<button class="chip btnlike" data-open-product="${p}">${esc(R.prod(p).name)}</button>`).join("")}</div>${R.aiMeta(r)}</div>`;
        } catch (e) { o.innerHTML = `<div class="callout crit">${esc(e.message)}</div>`; }
      }; } });
  };
  const TOPIC_SUM = {
    "IFRS 17／TW-ICS": "2026 年起正式接軌。高保證儲蓄型商品資本成本上升，分紅、投資型與保障型相對有利，正好是法巴的主力戰場。",
    "AI 治理": "金管會 AI 指引要求可解釋、可追溯與人為監督。本系統所有 AI 產出都附來源、信心度，並保留人工覆核。",
    "投資型保險規範": "費用揭露、標的管理與適合度評估是近年重點，影響投資型商品的費用設計與銷售流程。",
    "外幣保單": "匯率風險揭露持續強化，美元利變與美元分紅商品的建議書與理專訓練需同步更新。",
    "高齡友善": "高齡客戶投保需強化適合度與關懷，投資型與外幣保單的銀行端流程會受影響。",
    "銀行通路規範": "房貸壽險不得與貸款核准綁定，銀行端話術與告知需清楚。",
  };
})();
