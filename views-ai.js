/* views-ai.js — I AI 研究助理 */
(function () {
  const T = (s, vars) => window.I18N.t(s, vars); // 介面文字翻譯（js/i18n.js）；這個檔案的 t 常被當區域變數，所以用 T
  const R = window.R, D = R.D, esc = R.esc;

  // ================= I. ASSISTANT =================
  const SUGG = [
    "哪些公司在銀行通路上架分紅保單？",
    "法巴和國泰的投資型商品條款差在哪？",
    "各家美元利變商品的宣告利率水準如何？",
    "房貸壽險在銀行通路有哪些競品？",
    "最近有哪些法規會影響投資型商品？",
    "友邦去年的分紅實現率是多少？",
  ];
  // 示範模式的回答：用資料庫裡的真實資料即時算出來
  const byCo = (ps) => { const m = {}; ps.forEach((p) => (m[p.co] = m[p.co] || []).push(p)); return Object.entries(m).sort((a, b) => b[1].length - a[1].length); };
  const DEMO_ANS = {
    [SUGG[0]]: () => {
      const ps = R.allProducts().filter((p) => p.line === "par"); if (!ps.length) return "資料庫中沒有相關資料。";
      return `銀行官網上架清單中共有 ${ps.length} 張分紅保單：\n\n| 公司 | 張數 | 例 | 上架銀行 |\n|---|---|---|---|\n${byCo(ps).map(([co, xs]) => `| ${R.coName(co)} | ${xs.length} | ${xs.slice(0, 2).map((p) => `${R.pname(p)} [${p.id}]`).join("、")} | ${[...new Set(xs.flatMap((p) => p.banks || []))].join("、")} |`).join("\n")}\n\n上架清單只有商品名稱與險種，最低保費、預定利率等規格資料庫中沒有相關資料。\n\n【追問】哪些分紅保單是美元計價？｜法巴的分紅保單在哪些銀行上架？｜最近有哪家銀行新上架分紅保單？`;
    },
    [SUGG[1]]: () => {
      const st = (co) => { const ps = R.allProducts().filter((p) => p.auto && p.line === "inv" && p.co === co); return { n: ps.length, free: ps.filter((p) => p.premCharge === 0).length, dist: ps.filter((p) => p.feat.dist).length, front: R.median(ps.map((p) => p.premCharge)), surr: R.median(ps.map((p) => p.surrMax)), ex: ps.slice(0, 2) }; };
      const a = st("cardif"), b = st("cathay"); if (!a.n || !b.n) return "資料庫中沒有相關資料。";
      const f = (x) => (x == null ? "—" : R.fmt(x, 1) + "%");
      return `依兩家官網條款（規則抽取）比較：\n\n| 項目 | 法巴 | 國泰 |\n|---|---|---|\n| 投資型商品數 | ${a.n} 張 | ${b.n} 張 |\n| 條款載明免收前置費用 | ${a.free} 張 | ${b.free} 張 |\n| 有提解／撥回機制 | ${a.dist} 張 | ${b.dist} 張 |\n| 前置費用中位數 | ${f(a.front)} | ${f(b.front)} |\n| 解約費用上限中位數 | ${f(a.surr)} | ${f(b.surr)} |\n\n例：法巴 ${a.ex.map((p) => `${R.pname(p)} [${p.id}]`).join("、")}；國泰 ${b.ex.map((p) => `${R.pname(p)} [${p.id}]`).join("、")}。\n\n條款沒有最低保費、通路與投資標的清單，這部分資料庫中沒有相關資料。\n\n【追問】哪家的投資型商品最多免收前置費用？｜法巴最近新核准了哪些投資型商品？｜最近有哪些法規會影響投資型商品？`;
    },
    [SUGG[2]]: () => {
      const X = D.RATES_REAL; if (!X) return "資料庫中沒有相關資料。";
      const rn = R.allNews().filter((n) => n.cat === "宣告利率").slice(0, 2);
      return `${X.latest} 各公司官網公告的美元利變商品宣告利率（全部收錄商品）：\n\n| 公司 | 張數 | 最低 | 中位數 | 最高 |\n|---|---|---|---|---|\n${X.dist.slice().sort((a, b) => b.med - a.med).map((d) => `| ${R.coName(d.co)} | ${d.n} | ${d.min.toFixed(2)}% | ${d.med.toFixed(2)}% | ${d.max.toFixed(2)}% |`).join("\n")}\n\n市場中位數 ${X.market.med}%（${X.market.n} 張）。最近一次有調整的月份：${X.last_change || "近 7 個月沒有"}${rn.length ? ` ${rn.map((n) => `[${n.id}]`).join(" ")}` : ""}。法巴官網沒有公告美元利變宣告利率，資料庫中沒有法巴的數字。\n\n【追問】哪家公司最近調整過宣告利率？｜宣告利率最高的商品是哪幾張？｜美元利變商品在哪些銀行上架？`;
    },
    [SUGG[3]]: () => {
      const ps = R.allProducts().filter((p) => p.line === "mort"); if (!ps.length) return "資料庫中沒有相關資料。";
      return `銀行官網上架清單中，房貸壽險類共 ${ps.length} 張：\n\n${byCo(ps).map(([co, xs]) => `- **${R.coName(co)}**：${xs.map((p) => `${R.pname(p)}（${(p.banks || []).join("、")}）[${p.id}]`).join("、")}`).join("\n")}\n\n上架清單只有名稱，附約、費率等規格資料庫中沒有相關資料。\n\n【追問】法巴的房貸壽險在哪些銀行上架？｜最近銀行上架有什麼異動？｜房貸壽險相關法規有哪些？`;
    },
    [SUGG[4]]: () => {
      const gs = D.REGS.filter((g) => g.affected && g.affected.includes("投資型")).sort((a, b) => (a.d < b.d ? 1 : -1)).slice(0, 5); if (!gs.length) return "資料庫中沒有相關資料。";
      return `近期規則判讀為會影響投資型商品的法規（保發中心、金管會）：\n\n${gs.map((g) => `- ${g.d}｜${g.t}（${g.status}）${g.prodCount ? `，可能影響法巴 ${g.prodCount} 張商品` : ""} [${g.id}]`).join("\n")}\n\n影響判讀是規則比對，仍需法遵人工確認。\n\n【追問】有哪些法規草案還在預告期？｜這些法規影響哪幾張法巴商品？｜最近有哪些同業裁罰案？`;
    },
    [SUGG[5]]: () => `資料庫中沒有相關資料。\n\n目前收錄的是各公司投資型商品條款、銀行上架清單（含友邦 ${R.allProducts().filter((p) => p.co === "aia").length} 張商品）與官網宣告利率，沒有分紅實現率的資料。\n\n建議到壽險公會或友邦官網的「分紅保單紅利實現率」揭露頁查詢；要長期追蹤可以在爬蟲新增這個資料來源。\n\n【追問】哪幾家公司有分紅保單在銀行上架？｜友邦有哪些商品在銀行上架？｜各家宣告利率水準如何？`,
  };
  const splitFollow = (t) => { const m = t.match(/【追問】([^\n]*)\s*$/); if (!m) return { body: t, fq: [] }; return { body: t.slice(0, m.index).trim(), fq: m[1].split(/[｜|]/).map((x) => x.trim()).filter(Boolean).slice(0, 3) }; };
  const ctxAll = () => `## 情報\n${R.ctxNews()}\n\n## 商品\n${R.ctxProducts()}\n\n## 公司\n${R.ctxCompanies()}\n\n## 法規\n${R.ctxRegs()}\n\n## 宣告利率（${D.RATE_MONTHS[D.RATE_MONTHS.length - 1]}，${D.RATES_REAL ? "各公司官網" : "模擬"}）\n${D.RATES.map((r) => `${r.p ? `[${r.p}] ` : ""}${R.rateName(r)} ${r.v[r.v.length - 1]}%`).join("\n")}`;
  const RULES = () => `${R.SYS}\n\n回答規則：\n- 先直接回答，再補充。可以用表格。\n- 每個事實後面附資料編號。\n- 問題如果資料庫查不到，第一句就說「資料庫中沒有相關資料」，再說有什麼相關資料。\n- 最後一行固定寫：【追問】問題一｜問題二｜問題三（三個使用者可能想接著問的問題）${window.I18N.lang === "en" ? "\n- 使用者的介面語言是英文：請全程用英文回答（資料庫是中文，公司與商品名稱可保留中文並附英文說明）；最後一行的「【追問】」標記保持不變，三個問題用英文寫。" : ""}\n\n以下是資料庫：\n${ctxAll()}`;
  R.assistantRules = RULES;   // 聊天室 @AI 共用同一套回答規則（js/collab.js）
  let chat = { id: null, turns: [] }, ctl = null;
  R.askAssistant = (q) => { R.pendingQ = q; R.go("assistant"); };
  R.ROUTES.assistant = (v) => {
    v.innerHTML = `<div class="ph"><div><div class="eyebrow">${T("I・AI 研究助理")}</div><h1>${T("AI 研究助理")}</h1><p>${T("用自然語言問市場與競品問題。答案只根據資料庫內容，一律附來源編號，點擊編號可以看原文；查不到就直接說沒有。")}</p></div>
      <div class="acts"><button class="btn" id="newChat">${T("新對話")}</button><button class="btn" id="saveChat">${T("存檔對話")}</button></div></div>
      <div class="grid g-main" style="align-items:start">
        <div class="stack" style="gap:0"><div class="card" style="min-height:360px"><div class="chat" id="chat"></div></div>
          <div class="composer"><label class="sr" for="ask">${T("問題")}</label><textarea id="ask" rows="2" placeholder="${T("例如：最近哪幾家公司在搶銀行通路？（Enter 送出，Shift+Enter 換行）")}"></textarea><button class="btn primary" id="send">${T("送出")}</button><button class="btn" id="stop" hidden>${T("停止")}</button></div></div>
        <div class="stack" style="gap:16px">
          <section class="card"><div class="card-h"><h3>${T("建議問題")}</h3><span class="code">I4</span></div><div class="stack" style="gap:6px">${SUGG.map((q, i) => `<button class="btn ghost sm" style="justify-content:flex-start;text-align:left;white-space:normal" data-q="${i}">${esc(q)}${i === 5 ? ` <span class="note">${T("（測試查無資料 I6）")}</span>` : ""}</button>`).join("")}</div></section>
          <section class="card"><div class="card-h"><h3>${T("已存的對話")}</h3><span class="code">I5</span></div><div id="saved" class="stack" style="gap:6px"></div></section>
          <section class="card"><div class="card-h"><h3>${T("資料範圍")}</h3></div><p class="small ink2">${T("{a} 則情報、{b} 張商品、{c} 家公司、{d} 則法規。AI 不會上網查詢，也看不到資料庫以外的內容。", { a: R.allNews().length, b: R.allProducts().length, c: D.COMPANIES.length, d: D.REGS.length })}</p></section>
        </div></div>`;
    const box = R.$("#chat", v), ta = R.$("#ask", v);
    const renderSaved = () => { R.$("#saved", v).innerHTML = S.chats.map((c) => `<div class="row between"><button class="btn ghost sm" style="text-align:left;white-space:normal;justify-content:flex-start;flex:1" data-load="${c.id}">${esc(c.title)}<span class="note"> ${esc(c.ts)}</span></button><button class="btn sm ghost" data-share="${c.id}">${T("分享")}</button></div>`).join("") || `<div class="note">${T("還沒有存檔的對話")}</div>`;
      R.$$("[data-load]", v).forEach((b) => (b.onclick = () => { const c = S.chats.find((x) => x.id === b.dataset.load); chat = { id: c.id, turns: c.turns.slice() }; renderChat(); }));
      R.$$("[data-share]", v).forEach((b) => (b.onclick = () => shareDialog(S.chats.find((x) => x.id === b.dataset.share)))); };
    const msgHTML = (t, i) => {
      if (t.role === "user") return `<div class="msg u">${esc(t.content)}</div>`;
      const { body, fq } = splitFollow(t.content);
      return `<div class="msg a"><div class="ai-out"><div class="md">${R.md(body)}</div>${t.meta ? R.aiMeta(t.meta) : ""}
        <div class="row" style="margin-top:8px">${/\|\s*-{2,}/.test(body) ? `<button class="btn sm" data-tbl="${i}">${T("匯出 Excel")}</button>` : ""}<button class="btn sm ghost" data-copy="${i}">${T("複製")}</button></div>
        ${fq.length ? `<div class="row" style="margin-top:8px"><span class="small muted">${T("追問：")}</span>${fq.map((q) => `<button class="chip btnlike" data-fq="${esc(q)}">${esc(q)}</button>`).join("")}</div>` : ""}</div></div>`;
    };
    const renderChat = () => {
      box.innerHTML = chat.turns.length ? chat.turns.map(msgHTML).join("") : `<div class="empty">${T("從右邊的建議問題開始，或直接輸入問題。")}<br>${esc(T("示範問題：「{q}」", { q: SUGG[0] }))}</div>`;
      R.$$("[data-fq]", box).forEach((b) => (b.onclick = () => ask(b.dataset.fq)));
      R.$$("[data-copy]", box).forEach((b) => (b.onclick = () => R.copy(splitFollow(chat.turns[+b.dataset.copy].content).body)));
      R.$$("[data-tbl]", box).forEach((b) => (b.onclick = () => {
        const body = splitFollow(chat.turns[+b.dataset.tbl].content).body; const lines = body.split("\n").filter((l) => /^\s*\|/.test(l) && !/^\s*\|?\s*:?-{2,}/.test(l));
        const rows = lines.map((l) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim().replace(/\*\*/g, "")));
        const q = chat.turns[+b.dataset.tbl - 1]; R.audit("AI 回答匯出比較表", ""); R.exportXLSX(`${String(q ? q.content : "AI 回答表格").slice(0, 20)}.xlsx`, [{ name: "比較表", rows }]);
      }));
    };
    const ask = async (q) => {
      q = (q || "").trim(); if (!q) return;
      chat.turns.push({ role: "user", content: q }); renderChat();
      const holder = document.createElement("div"); holder.className = "msg a"; holder.innerHTML = `<div class="ai-out"><span class="thinking">${T("AI 查詢資料庫並撰寫中…")}</span></div>`; box.appendChild(holder); holder.scrollIntoView({ block: "nearest" });
      ctl = new AbortController(); R.$("#stop", v).hidden = false; R.$("#send", v).disabled = true;
      const turns = [{ role: "user", content: RULES() }, { role: "assistant", content: "好，我會只根據資料庫回答並附編號。" }, ...chat.turns.slice(-8).map((t) => ({ role: t.role, content: t.content }))];
      try {
        const r = await R.AI.run({ feature: "I 研究助理", prompt: turns, cache: false, signal: ctl.signal, demo: DEMO_ANS[q] ? DEMO_ANS[q]() : `示範模式只能回答右側的建議問題。輸入團隊密碼連上 AI 後，就能即時回答「${q}」。\n\n【追問】${SUGG.slice(0, 3).join("｜")}`,
          onText: ({ text }) => { holder.innerHTML = `<div class="ai-out"><div class="md">${R.md(splitFollow(text).body)}</div></div>`; } });
        chat.turns.push({ role: "assistant", content: r.text, meta: { demo: r.demo, ms: r.ms } });
      } catch (e) {
        if (e.code === "cancelled") chat.turns.push({ role: "assistant", content: (e.text || "") + "\n\n（已停止）" });
        else chat.turns.push({ role: "assistant", content: `⚠ ${e.message}` });
      }
      holder.remove(); renderChat(); box.lastElementChild && box.lastElementChild.scrollIntoView({ block: "nearest" });
      R.$("#stop", v).hidden = true; R.$("#send", v).disabled = false;
    };
    R.$("#send", v).onclick = () => { const q = ta.value; ta.value = ""; ask(q); };
    ta.onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); R.$("#send", v).click(); } };
    R.$("#stop", v).onclick = () => ctl && ctl.abort();
    R.$$("[data-q]", v).forEach((b) => (b.onclick = () => ask(SUGG[+b.dataset.q])));
    R.$("#newChat", v).onclick = () => { chat = { id: null, turns: [] }; renderChat(); };
    R.$("#saveChat", v).onclick = () => { if (!chat.turns.length) return R.toast(T("目前沒有對話內容")); const t = chat.turns[0].content.slice(0, 24); if (chat.id) { const c = S.chats.find((x) => x.id === chat.id); if (c) c.turns = chat.turns; } else { chat.id = R.uid(); S.chats.unshift({ id: chat.id, title: t, ts: R.now(), turns: chat.turns }); } R.save(); R.audit("存檔對話", t); renderSaved(); R.toast(T("對話已存檔")); };
    renderChat(); renderSaved();
    if (R.pendingQ) { const q = R.pendingQ; R.pendingQ = null; ask(q); }
  };
  const shareDialog = (c) => R.openSheet({ title: T("分享對話給同事"), modal: true, body: `<p class="small ink2">「${esc(c.title)}」</p><div class="stack">${D.TEAM.filter((m) => m.id !== R.me().id).map((m) => `<label class="row"><input type="checkbox" value="${m.id}"> ${esc(m.name)}・${esc(m.role)}</label>`).join("")}</div><div class="row"><button class="btn primary" id="shOk">${T("分享")}</button></div>`,
    mount: (el) => (el.querySelector("#shOk").onclick = () => { const to = R.$$("input:checked", el).map((x) => R.user(x.value).name); if (!to.length) return R.toast(T("請選擇同事")); R.audit("分享對話", `${c.title} → ${to.join("、")}`); R.closeLayer(); R.toast(T("已分享給 {who}", { who: to.join("、") })); }) });

})();
