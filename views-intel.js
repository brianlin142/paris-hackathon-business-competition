/* views-intel.js — B 新聞動態、G 法規動態、情報詳細頁（A 今日總覽已移到 js/home.js） */
(function () {
  const T = (s, vars) => window.I18N.t(s, vars); // 介面文字翻譯（js/i18n.js）；這個檔案的 t 常被當區域變數，所以用 T
  const R = window.R, D = R.D, esc = R.esc;

  // ---------- helpers ----------
  // 戰場熱度：原本給報告中心的週報用，報告中心已移除，目前沒有頁面呼叫
  const heat = (line) => {
    const recent = R.allNews().filter((n) => n.lines.includes(line) && R.daysAgo(n.d) <= 14);
    const score = recent.filter((n) => n.impact.dir === "neg").reduce((a, n) => a + n.imp, 0);
    const lvl = score >= 8 ? "red" : score >= 3 ? "yellow" : "green";
    return { recent, score, lvl, n7: recent.filter((n) => R.daysAgo(n.d) <= 7).length, n30: R.allNews().filter((n) => n.lines.includes(line) && R.daysAgo(n.d) <= 30).length };
  };
  R.heat = heat;
  // 新版新聞列表的一列：只有日期和標題（新聞動態、首頁、商品頁的相關新聞共用）
  R.newsRow = (n) => `<button type="button" class="nrow" data-open-news="${esc(n.id)}"><span class="nrow-d tnum">${esc(n.d.slice(5).replace("-", "/"))}</span><span class="nrow-t">${esc(n.t)}</span></button>`;

  // ================= B. INTEL =================
  // 篩選條件：關鍵字、公司、分類、時間；每頁 30 則
  R.ROUTES.intel = (v) => {
    const f = Object.assign({ q: "", co: "", cat: "", days: 0, page: 1 }, R.intelState || {});
    R.intelState = f;
    v.innerHTML = `<div class="ph"><div class="ph-row"><h1>${T("新聞動態")}</h1><button class="btn primary lg" id="ingestBtn" data-need="edit">${T("立即抓取最新情報")}</button></div></div>
      <div class="filters">
        <div class="field f-q"><label for="fq">${T("關鍵字")}</label><input id="fq" type="search" value="${esc(f.q)}" placeholder="${T("例如：分紅、宣告利率、安聯")}"></div>
        <div class="field"><label for="fco">${T("公司")}</label><select id="fco"><option value="">${T("全部公司")}</option>${D.COMPANIES.map((c) => `<option value="${c.id}" ${f.co === c.id ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></div>
        <div class="field"><label for="fcat">${T("分類")}</label><select id="fcat"><option value="">${T("全部分類")}</option>${D.CATS.map((c) => `<option value="${esc(c)}" ${f.cat === c ? "selected" : ""}>${esc(T(c))}</option>`).join("")}</select></div>
        <div class="field"><label for="fdays">${T("時間")}</label><select id="fdays">${[[0, "全部"], [7, "近 7 天"], [30, "近 30 天"], [90, "近 90 天"]].map(([d, t]) => `<option value="${d}" ${+f.days === d ? "selected" : ""}>${T(t)}</option>`).join("")}</select></div>
      </div>
      <section class="card list-card"><div id="feed" class="nlist"></div><div id="pager"></div></section>`;
    const draw = () => {
      let list = R.allNews().filter((n) => (!f.co || n.co.includes(f.co)) && (!f.cat || n.cat === f.cat) && (!f.days || R.daysAgo(n.d) <= f.days));
      if (f.q) { const q = f.q.toLowerCase(); list = list.filter((n) => (n.t + R.newsSummary(n) + n.co.map(R.coName).join("")).toLowerCase().includes(q)); }
      const seen = new Set(); list = list.filter((n) => (!n.ev ? true : seen.has(n.ev) ? false : seen.add(n.ev))); // 同一事件的多篇報導只列一次
      const pg = R.paginate(list, f.page, 30); f.page = pg.page;
      R.$("#feed", v).innerHTML = pg.rows.map(R.newsRow).join("") || `<div class="empty">${T("沒有符合條件的情報。試著放寬篩選或清除關鍵字。")}</div>`;
      R.$("#pager", v).innerHTML = R.pagerHTML(pg);
    };
    draw();
    R.$("#pager", v).onclick = (e) => { const b = e.target.closest("[data-page]"); if (!b) return; f.page = +b.dataset.page; draw(); R.$("#feed", v).scrollIntoView({ block: "start", behavior: "smooth" }); };
    const upd = () => { f.q = R.$("#fq", v).value.trim(); f.co = R.$("#fco", v).value; f.cat = R.$("#fcat", v).value; f.days = +R.$("#fdays", v).value; f.page = 1; draw(); };
    ["#fco", "#fcat", "#fdays"].forEach((s) => (R.$(s, v).onchange = upd));
    R.$("#fq", v).oninput = upd;
    R.$("#ingestBtn", v).onclick = () => ingest(() => R.route());
    const nid = R.param("news"); if (nid) R.openNews(nid); // 複製的連結可以直接打開某一則
  };

  // ---------- B1 ingest ----------
  // 示範模式的分析結果＝爬蟲的規則判讀（真實資料）
  const inboxDemo = (it) => { const n = it.item || {}; return { cat: n.cat, co: n.co, lines: n.lines, ch: n.ch, cur: n.cur, seg: n.seg, imp: n.imp, why: n.why, sum: n.sum, impact: n.impact }; };
  const analyzePrompt = (title, body) => `${R.SYS}\n\n請分析下列保險新聞，回覆 JSON（只能用指定代碼）：\n{"cat":"從 ${D.CATS.join("/")} 擇一","co":["公司代碼"],"lines":["戰場代碼"],"ch":"通路","cur":"幣別","seg":"目標客群","imp":1到5,"why":"為什麼重要（30字內）","sum":["三句摘要"],"impact":{"lines":["戰場代碼"],"dir":"neg|pos|neu","text":"對法巴的影響與建議（80字內）"},"en":{"t":"English title","sum":["three English sentences"]}}\n公司代碼：${D.COMPANIES.map((c) => `${c.id}=${c.name}`).join("、")}\n戰場代碼：${Object.values(D.LINES).map((l) => `${l.id}=${l.name}`).join("、")}\n\n標題：${title}\n內文：${body}`;
  const ingest = (after) => {
    R.openSheet({ title: T("立即抓取最新情報"), modal: true, sub: "B1 自動蒐集 → B2–B5 AI 分析", body: `<div id="ingLog" class="stack small"></div>`, mount: async (el) => {
      const log = (h) => el.querySelector("#ingLog").insertAdjacentHTML("beforeend", `<div>${h}</div>`);
      const pending = D.INBOX.filter((x) => !S.ingested.includes(x.id));
      const srcs = D.SOURCES || [];
      log(`<span class="mono muted">${R.now()}</span> 爬蟲資料快照 ${esc(R.REAL.meta.snapshot_at)}：${srcs.length} 個來源、共 ${srcs.reduce((a, x) => a + (x.items || 0), 0)} 筆原始資料（排程每天自動更新）`); await R.sleep(400);
      if (!pending.length) { log(`這次快照的新情報都已分析完。下一次排程更新後會出現新的情報。`); return; }
      log(`<span class="mono muted">${R.now()}</span> 這次快照最新的 ${pending.length} 則情報交給 AI 分析：`);
      for (const it of pending) {
        const row = document.createElement("div"); row.className = "card"; row.style.padding = "10px 12px"; row.innerHTML = `<b>${esc(it.t)}</b><div class="thinking">${T("AI 分類、打標籤、評重要性中…")}</div>`; el.querySelector("#ingLog").appendChild(row);
        try {
          const r = await R.AI.run({ feature: "B2–B5 情報分析", json: true, tier: "quick", prompt: analyzePrompt(it.t, it.body), demo: inboxDemo(it) });
          const a = normalize(r.data, inboxDemo(it));
          const n = Object.assign({}, it.item, { isNew: true, aiLive: !r.demo }, a, { auto: r.demo ? it.item.auto : false });
          S.newsExtra.push(n); S.ingested.push(it.id); R.save(); R.audit("抓取並分析情報", it.id);
          row.innerHTML = `<div class="row between"><b>${esc(n.t)}</b>${R.impHTML(n.imp)}</div><div class="meta row" style="margin-top:4px"><span class="chip">${esc(T(n.cat))}</span>${n.co.map((c) => `<span class="chip">${esc(R.coName(c))}</span>`).join("")}${n.lines.map(R.lineChip).join("")}${R.dirHTML(n.impact.dir)}<span class="tag-ai">${r.demo ? "示範分析" : "AI 即時分析"}</span></div><div class="small ink2" style="margin-top:4px">${esc(n.why)}</div>`;
        } catch (e) { row.innerHTML += `<div class="callout crit small">${esc(e.message)}</div>`; }
      }
      log(`<div class="row" style="margin-top:6px"><button class="btn primary" id="ingDone">${T("查看新聞動態")}</button></div>`);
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
  // 爬蟲每天用 AI 判讀的「對法巴的影響」（scripts/ai_insights.py）；沒有判讀過的情報不顯示這塊
  const DIR = { neg: ["對法巴不利", "crit"], pos: ["對法巴有利", "good"], neu: ["中性觀察", ""] };
  R.aiReadHTML = (x, text) => {
    const a = x && x.ai; if (!a) return "";
    const [dl, dc] = DIR[(x.impact || {}).dir] || DIR.neu;
    return `<div class="pop-rel ai-read"><h3>${T("對法巴的影響")} <span class="tag-ai">${T("AI 判讀")}</span></h3>
      <p class="ai-read-t">${esc(text || (x.impact || {}).text || x.analysis || "")}</p>
      <div class="rel-chips">${x.impact ? `<span class="chip ${dc}">${T(dl)}</span>` : ""}<span class="chip">${T("優先度")} ${a.priority}/5</span><span class="chip">${T("建議負責")}：${esc(T(a.owner))}</span>${(x.lines || []).map(R.lineChip).join("")}</div>
      ${a.actions && a.actions.length ? `<ul class="ai-read-act">${a.actions.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>` : ""}
      <div class="note">${T("由 {m} 於 {d} 依原文判讀，僅供參考", { m: a.model.split(":")[0], d: a.at })}</div></div>`;
  };

  // ---------- news detail：畫面中央的彈出視窗（全站共用） ----------
  R.openNews = (id) => {
    const n = R.news(id); if (!n) return;
    const sum = R.newsSummary(n);
    const prods = (n.prods || []).map(R.prod).filter(Boolean); // 只列爬蟲明確標記的商品
    const more = Math.max(0, (n.prodCount || 0) - prods.length);
    R.openDetail({
      title: n.t, date: n.d, summary: sum, src: n.src, url: n.url, link: R.shareLink("intel", "news", n.id),
      foot: R.aiReadHTML(n) + (prods.length ? `<div class="pop-rel"><h3>${T("相關商品")}</h3><div class="rel-chips">${prods.map((p) => `<a class="rel-chip" href="#product?id=${encodeURIComponent(p.id)}">${esc(R.coName(p.co))}｜${esc(R.pname(p))}</a>`).join("")}${more ? `<span class="muted small">${T("共 {n} 張", { n: n.prodCount })}</span>` : ""}</div></div>` : ""),
    });
  };

  // ================= G. REGS =================
  // 上方 1～2 張重點卡片（R.featuredRegs：長期重點＋近 30 天自動挑選），下方條列全部法規；篩選：關鍵字、分類、時間；每頁 30 則
  const srcLink = (g) => (/^https?:\/\//i.test(g.url || "") ? `<a class="rcard-src" href="${esc(g.url)}" target="_blank" rel="noopener noreferrer">${T("原文")} ↗</a>` : "");
  R.ROUTES.regs = (v) => {
    const f = Object.assign({ q: "", topic: "", days: 0, page: 1 }, R.regState || {});
    R.regState = f;
    const topics = Array.from(new Set(D.REGS.map((g) => g.topic)));
    const feat = R.featuredRegs();
    v.innerHTML = `<div class="contents" id="regPage"><div class="ph"><div class="ph-row"><h1>${T("法規動態")}</h1></div></div>
      ${feat.length ? `<div class="feat-grid">${feat.map((g, i) => `<article class="feat feat-${i + 1}"><div class="feat-d tnum">${esc(R.dateLabel(g.d, false))}</div><h2 class="feat-t">${esc(g.t)}</h2><p class="feat-p">${esc(R.regLine(g))}</p><button class="btn feat-go" type="button" data-open-reg="${esc(g.id)}">${T("前往了解")}</button></article>`).join("")}</div>` : ""}
      <div class="filters f3">
        <div class="field f-q"><label for="rq">${T("關鍵字")}</label><input id="rq" type="search" value="${esc(f.q)}" placeholder="${T("例如：投資型、清償能力、銀行保險")}"></div>
        <div class="field"><label for="rtopic">${T("分類")}</label><select id="rtopic"><option value="">${T("全部分類")}</option>${topics.map((t) => `<option value="${esc(t)}" ${f.topic === t ? "selected" : ""}>${esc(T(t))}</option>`).join("")}</select></div>
        <div class="field"><label for="rdays">${T("時間")}</label><select id="rdays">${[[0, "全部"], [30, "近 30 天"], [90, "近 90 天"], [365, "近一年"]].map(([d, t]) => `<option value="${d}" ${+f.days === d ? "selected" : ""}>${T(t)}</option>`).join("")}</select></div>
      </div>
      <div id="regList" class="rlist"></div><div id="regPager"></div></div>`;
    const draw = () => {
      let list = D.REGS.filter((g) => (!f.topic || g.topic === f.topic) && (!f.days || R.daysAgo(g.d) <= f.days)).sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : 0));
      if (f.q) { const q = f.q.toLowerCase(); list = list.filter((g) => (g.t + R.regSummary(g)).toLowerCase().includes(q)); }
      const pg = R.paginate(list, f.page, 30); f.page = pg.page;
      R.$("#regList", v).innerHTML = pg.rows.map((g) => `<article class="rcard" data-reg="${esc(g.id)}"><div class="rcard-d tnum">${esc(R.dateLabel(g.d, false))}</div>
          <h2><button type="button" class="rcard-t" data-open-reg="${esc(g.id)}">${esc(g.t)}</button></h2><p class="rcard-p">${esc(R.regLine(g))}</p>${srcLink(g)}</article>`).join("") || `<div class="empty">${T("沒有符合條件的法規。試著放寬篩選或清除關鍵字。")}</div>`;
      R.$("#regPager", v).innerHTML = R.pagerHTML(pg);
    };
    draw();
    // 點卡片任何地方都打開彈出視窗（點「原文」連結除外）
    R.$("#regPage", v).addEventListener("click", (e) => {
      if (e.target.closest("a")) return;
      const o = e.target.closest("[data-open-reg],[data-reg]"); if (o) return R.openReg(o.dataset.openReg || o.dataset.reg);
      const b = e.target.closest("#regPager [data-page]"); if (b) { f.page = +b.dataset.page; draw(); R.$("#regList", v).scrollIntoView({ block: "start", behavior: "smooth" }); }
    });
    const upd = () => { f.q = R.$("#rq", v).value.trim(); f.topic = R.$("#rtopic", v).value; f.days = +R.$("#rdays", v).value; f.page = 1; draw(); };
    ["#rtopic", "#rdays"].forEach((s) => (R.$(s, v).onchange = upd));
    R.$("#rq", v).oninput = upd;
    const rid = R.param("reg"); if (rid) R.openReg(rid);
  };
  // 法規的中央彈出視窗：標題、日期、重點摘要（比卡片上的一句話完整）、開啟原文、複製連結
  R.openReg = (id) => {
    const g = R.reg(id); if (!g) return;
    R.openDetail({ title: g.t, date: g.d, summary: R.regSummary(g), url: g.url, link: R.shareLink("regs", "reg", g.id), foot: R.aiReadHTML(g, g.analysis) });
  };
})();
