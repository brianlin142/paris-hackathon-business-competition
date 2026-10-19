/* views-ai.js — I AI 研究助理、J 商品機會雷達、K 報告中心 */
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
        <div class="row" style="margin-top:8px">${/\|\s*-{2,}/.test(body) ? `<button class="btn sm" data-tbl="${i}">${T("存成比較表")}</button>` : ""}<button class="btn sm ghost" data-copy="${i}">${T("複製")}</button></div>
        ${fq.length ? `<div class="row" style="margin-top:8px"><span class="small muted">${T("追問：")}</span>${fq.map((q) => `<button class="chip btnlike" data-fq="${esc(q)}">${esc(q)}</button>`).join("")}</div>` : ""}</div></div>`;
    };
    const renderChat = () => {
      box.innerHTML = chat.turns.length ? chat.turns.map(msgHTML).join("") : `<div class="empty">${T("從右邊的建議問題開始，或直接輸入問題。")}<br>${esc(T("示範問題：「{q}」", { q: SUGG[0] }))}</div>`;
      R.$$("[data-fq]", box).forEach((b) => (b.onclick = () => ask(b.dataset.fq)));
      R.$$("[data-copy]", box).forEach((b) => (b.onclick = () => R.copy(splitFollow(chat.turns[+b.dataset.copy].content).body)));
      R.$$("[data-tbl]", box).forEach((b) => (b.onclick = () => {
        const body = splitFollow(chat.turns[+b.dataset.tbl].content).body; const lines = body.split("\n").filter((l) => /^\s*\|/.test(l) && !/^\s*\|?\s*:?-{2,}/.test(l));
        const rows = lines.map((l) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim().replace(/\*\*/g, "")));
        const q = chat.turns[+b.dataset.tbl - 1]; S.tables.unshift({ id: R.uid(), t: q ? q.content : "AI 回答表格", ts: R.now(), rows }); R.save(); R.audit("AI 回答存成比較表", ""); R.toast(T("已存到報告中心的「我的比較表」"));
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

  // ================= J. IDEAS =================
  R.ROUTES.ideas = (v) => {
    const all = D.IDEAS.concat(S.ideasExtra);
    const fl = R.ideaLine || "";
    const list = all.filter((g) => !fl || g.lines.includes(fl)).sort((a, b) => b.score + (S.votes[b.id] ? 1 : 0) - (a.score + (S.votes[a.id] ? 1 : 0)));
    v.innerHTML = `<div class="ph"><div><div class="eyebrow">${T("J・商品機會雷達")}</div><h1>${T("商品機會雷達")}</h1><p>${T("AI 綜合市場趨勢、競品空缺與法規變化，提出新商品構想，並對應法巴三大主軸。團隊可以按讚與留言，形成點子池。")}</p></div>
      <div class="acts"><button class="btn primary" id="genIdea" data-need="edit">${T("AI 產生新構想")}</button></div></div>
      <div class="row">${[["", "全部"], ...Object.values(D.LINES).map((l) => [l.id, l.name])].map(([k, t]) => `<button class="chip btnlike ${fl === k ? "on" : ""}" data-il="${k}">${esc(t)}</button>`).join("")}</div>
      <div class="grid g2" style="align-items:start">${list.map((g) => ideaCard(g)).join("")}</div>`;
    R.$$("[data-il]", v).forEach((b) => (b.onclick = () => { R.ideaLine = b.dataset.il; R.route(); }));
    R.$$("[data-vote]", v).forEach((b) => (b.onclick = () => { const id = b.dataset.vote; S.votes[id] = !S.votes[id]; R.save(); R.audit(S.votes[id] ? "構想按讚" : "取消按讚", id); R.route(); }));
    R.$$("[data-icm]", v).forEach((b) => (b.onclick = () => { const id = b.dataset.icm; const ta = R.$(`#ic-${id}`, v); const t = ta.value.trim(); if (!t) return; (S.ideaComments[id] = S.ideaComments[id] || []).push({ u: R.me().name, ts: R.now(), t }); R.save(); R.route(); }));
    R.$$("[data-onepager]", v).forEach((b) => (b.onclick = () => onePager(R.idea(b.dataset.onepager))));
    R.$("#genIdea", v).onclick = async () => {
      const btn = R.$("#genIdea", v); btn.disabled = true; btn.textContent = T("AI 構思中…");
      try {
        const r = await R.AI.run({ feature: "J1 機會構想", json: true, prompt: `${R.SYS}\n\n根據下列情報、競品與法規，提出 2 個「目前資料庫中還沒有」的新商品構想，要對應法巴三主軸（投資型／分紅／房貸壽險）或美元年金。只回覆 JSON 陣列：[{"t":"構想名稱","lines":["inv|par|mort|usd"],"score":0到100的機會分數,"seg":"目標客群","basis":["市場依據，附編號"],"similar":["相似商品編號"],"risk":["風險"],"channel":"適合通路","fit":"對應法巴哪個主軸"}]\n已有構想：${all.map((g) => g.t).join("；")}\n\n${R.ctxNews()}\n\n${R.ctxProducts()}\n\n${R.ctxRegs()}`,
          demo: ideaDemo() });
        const arr = (Array.isArray(r.data) ? r.data : []).slice(0, 3).map((g, i) => ({ id: "J" + (10 + S.ideasExtra.length + i), t: String(g.t || "新構想"), lines: (g.lines || []).filter((l) => D.LINES[l]), score: Math.max(0, Math.min(100, +g.score || 60)), votes: 0, seg: g.seg || "—", basis: (g.basis || []).map(String), similar: (g.similar || []).filter((p) => R.prod(p)), risk: (g.risk || []).map(String), channel: g.channel || "—", fit: g.fit || "", ai: true, live: !r.demo }));
        S.ideasExtra.push(...arr); R.save(); R.audit("AI 產生構想", arr.map((a) => a.id).join(",")); R.toast(T("新增 {n} 個構想", { n: arr.length })); R.route();
      } catch (e) { R.toast(e.message); btn.disabled = false; btn.textContent = T("AI 產生新構想"); }
    };
  };
  // 示範模式的新構想：依真實資料組出依據與類似商品
  const ideaDemo = () => {
    const usd = R.allProducts().filter((p) => p.line === "usd" && p.declared != null).sort((a, b) => b.declared - a.declared);
    const reg = D.REGS.find((g) => g.status === "草案預告");
    const fx = D.MARKET.fx && D.MARKET.fx.points.slice(-1)[0];
    return [{ t: "美元利變年金＋保證提領：銀行通路的退休現金流商品", lines: ["usd"], score: 68, seg: "55–70 歲退休族",
      basis: [usd.length ? `銀行上架的美元利變商品中，宣告利率最高 ${usd[0].declared}%（${R.coName(usd[0].co)}）[${usd[0].id}]` : "", fx ? `${fx.p}外幣保單占新契約保費 ${fx.fx}%（金管會）` : "", R.news("N18") ? "年金險上半年新契約年增 111.6% [N18]" : ""].filter(Boolean),
      similar: usd.slice(0, 3).map((p) => p.id), risk: ["保證提領增加資本需求", "匯率風險揭露要求"], channel: "銀行理專", fit: "延伸美元利變年金。" },
      { t: "法規草案對應：投資型商品費用與揭露先行調整", lines: ["inv"], score: 62, seg: "既有投資型客戶",
      basis: [reg ? `金管會法規草案預告：${reg.t.slice(0, 30)} [${reg.id}]` : "草案預告期間可先準備"],
      similar: R.allProducts().filter((p) => p.auto && p.co !== "cardif" && p.premCharge === 0).slice(0, 3).map((p) => p.id), risk: ["草案可能修改", "費用調整影響通路佣金"], channel: "銀行", fit: "主軸一：投資型。" }];
  };
  const ideaCard = (g) => {
    const cm = S.ideaComments[g.id] || [];
    const basis = g.basis.map((b) => b.replace(/（([NPGJ]\d+)）/g, " [$1]").replace(/\(([NPGJ]\d+)\)/g, " [$1]"));
    return `<article class="card stack" style="gap:10px"><div class="row between"><div class="row">${g.lines.map(R.lineChip).join("")}${g.ai ? `<span class="tag-ai">${T("AI 新構想")}</span>` : ""}</div><div class="row"><span class="small muted">${T("機會分數")}</span><b class="tnum" style="font-size:18px">${g.score}</b></div></div>
      <h2 style="font-size:16px">${esc(g.t)}</h2>
      <div class="small"><b>${T("目標客群")}</b>${T("：")}${esc(window.I18N.d(g.seg))}${T("・")}<b>${T("通路")}</b>${T("：")}${esc(window.I18N.d(g.channel))}</div>
      <div class="callout small">${esc(g.fit)} <span class="note">J3</span></div>
      <div><div class="small muted">${T("市場依據")}</div><ul class="md small" style="margin:4px 0">${basis.map((b) => `<li>${R.inline(b)}</li>`).join("")}</ul></div>
      <div><div class="small muted">${T("類似競品")}</div><div class="row" style="margin-top:4px">${g.similar.map((p) => `<button class="chip btnlike" data-open-product="${p}">${esc(R.coName(R.prod(p).co))}｜${esc(R.pname(R.prod(p)))}</button>`).join("")}</div></div>
      <div><div class="small muted">${T("可能風險")}</div><ul class="md small" style="margin:4px 0">${g.risk.map((b) => `<li>${R.inline(b.replace(/（([NPGJ]\d+)）/g, " [$1]"))}</li>`).join("")}</ul></div>
      <hr class="sep"><div class="row between"><button class="btn sm ${S.votes[g.id] ? "primary" : ""}" data-vote="${g.id}">${T("讚")} ${g.votes + (S.votes[g.id] ? 1 : 0)}</button><button class="btn sm" data-onepager="${g.id}">${T("產出提案一頁紙")}</button></div>
      <div class="stack" style="gap:4px">${cm.map((c) => `<div class="small"><b>${esc(c.u)}</b> <span class="muted mono">${esc(c.ts)}</span> ${esc(c.t)}</div>`).join("")}
        <div class="row" style="flex-wrap:nowrap"><label class="sr" for="ic-${g.id}">${T("留言")}</label><input id="ic-${g.id}" type="text" placeholder="${T("留言討論（J4）")}" style="flex:1;min-width:0"><button class="btn sm" data-icm="${g.id}">${T("留言")}</button></div></div></article>`;
  };
  const onePager = (g) => R.openSheet({ title: T("提案一頁紙：{t}", { t: esc(g.t) }), wide: true, body: `<div id="opOut" class="ai-out"><span class="thinking">${T("AI 撰寫中…")}</span></div><div class="row" id="opAct" hidden><button class="btn" id="opPpt">${T("匯出 PPT")}</button><button class="btn" id="opMd">${T("匯出 Markdown")}</button></div>`, mount: async (el) => {
    const o = el.querySelector("#opOut");
    const demo = `## 提案：${g.t}\n\n**目標客群**：${g.seg}\n\n## 為什麼是現在\n${g.basis.map((b) => `- ${b.replace(/（([NPGJ]\d+)）/g, " [$1]")}`).join("\n")}\n\n## 商品概念\n- 戰場：${g.lines.map((l) => D.LINES[l].name).join("、")}\n- 通路：${g.channel}\n- 對標競品：${g.similar.map((p) => `${R.coName(R.prod(p).co)} [${p}]`).join("、")}\n\n## 風險與因應\n${g.risk.map((r) => `- ${r}`).join("\n")}\n\n## 下一步\n1. 商品開發：兩週內完成初步規格與定價假設。\n2. 精算：評估資本與 IFRS 17 影響${R.news("N23") ? " [N23]" : ""}。\n3. 通路：訪談 2 家合作銀行的需求。`;
    try { const r = await R.AI.run({ feature: "J 提案一頁紙", prompt: `${R.SYS}\n\n把這個商品構想寫成給主管的提案一頁紙（Markdown）：提案名稱、目標客群、為什麼是現在（附編號）、商品概念、對標競品、風險與因應、下一步（含負責部門）。300 字內。\n\n構想：${JSON.stringify(g)}\n\n${R.ctxProducts(g.similar.map(R.prod).filter(Boolean))}`, demo, onText: ({ text }) => (o.innerHTML = `<div class="md">${R.md(text)}</div>`) });
      o.innerHTML = `<div class="md">${R.md(r.text)}</div>${R.aiMeta(r)}`; el.querySelector("#opAct").hidden = false;
      el.querySelector("#opPpt").onclick = () => R.exportPPTX(`提案_${g.t.slice(0, 12)}.pptx`, { title: g.t, sub: "商品機會提案（AI 草稿）", slides: R.mdToSlides(r.text) });
      el.querySelector("#opMd").onclick = () => R.saveFile(`提案_${g.t.slice(0, 12)}.md`, r.text, r.text);
    } catch (e) { o.innerHTML = `<div class="callout crit">${esc(e.message)}</div>`; }
  } });

  // ================= K. REPORTS =================
  // 週報的「數據變化」：宣告利率、外幣占比、保費收入（真實資料）
  const dataLines = () => {
    const out = [], X = D.RATES_REAL, fx = D.MARKET.fx;
    if (X) out.push(`- 美元利變宣告利率（${X.latest}）：${X.dist.map((d) => `${R.coName(d.co)} 中位數 ${d.med.toFixed(2)}%`).join("、")}；最近一次調整 ${X.last_change || "近 7 個月沒有"}`);
    if (fx && fx.points.length) { const a = fx.points[fx.points.length - 2], b = fx.points[fx.points.length - 1]; out.push(`- 外幣保單占新契約保費：${b.p} ${b.fx}%${a ? `（去年同期 ${a.fx}%）` : ""}（金管會）`); }
    const dem = R.REAL.market.demand; if (dem && dem.conclusions && dem.conclusions[0]) out.push(`- ${dem.conclusions[0]}`);
    return out;
  };
  const newsIn = (days) => R.allNews().filter((n) => R.daysAgo(n.d) < days && R.daysAgo(n.d) >= 0).sort((a, b) => b.imp - a.imp);
  const wkDays = () => (newsIn(7).length >= 3 ? 7 : 14); // 本週情報不到 3 則時，週報改涵蓋近 14 天（標題與摘要會註明）
  const weekNews = () => newsIn(wkDays());
  // ---------- 週報固定格式 ----------
  // AI 只回覆 JSON（重點、對法巴的意義、建議行動等判斷與文字）；標題、章節順序、表格欄位、數據都由程式依同一個範本產生，
  // 所以每週格式一樣、數字不會被 AI 改寫。AI 沒連上、或回覆缺欄位時，該段改用規則產生的內容。
  const WK_DEPTS = ["商品開發", "精算", "法遵", "通路", "行銷", "投資管理", "主管"];
  const WK_DEPT_EN = { 商品開發: "Product Development", 精算: "Actuarial", 法遵: "Compliance", 通路: "Distribution", 行銷: "Marketing", 投資管理: "Investment", 主管: "Management" };
  const WK_DIR = { zh: { neg: "不利", pos: "有利", neu: "中性" }, en: { neg: "Negative", pos: "Positive", neu: "Neutral" } };
  const WK_H = {
    zh: { title: "商品與市場情報週報", sum: "本週一句話", hi: "一、本週重點", comp: "二、競品動態", compCols: ["公司", "動態", "險種", "方向", "對法巴的意義", "編號"], data: "三、數據變化", heat: "四、各戰場燈號", act: "五、建議行動", actCols: ["負責部門", "行動", "期限", "依據"], watch: "六、下週觀察",
      none: "本週沒有這類情報。", foot: (ai) => `本週報依固定範本產生：數據與表格由爬蟲資料（${R.REAL.meta.snapshot_at}）自動彙整${ai ? "，重點、意義與建議行動由 AI 撰寫，請核對編號連結的原始情報" : "，文字為規則整理"}。全部為公開資料。` },
    en: { title: "Product & Market Intelligence Weekly", sum: "This week in one line", hi: "1. Key points", comp: "2. Competitor moves", compCols: ["Company", "Move", "Line", "Direction", "What it means for Cardif", "Ref"], data: "3. Data", heat: "4. Battlefield signals", act: "5. Recommended actions", actCols: ["Owner", "Action", "Due", "Ref"], watch: "6. Watch next week",
      none: "No items this week.", foot: (ai) => `Generated from a fixed template: data and tables come from crawler data (${R.REAL.meta.snapshot_at})${ai ? "; key points, implications and actions are written by AI — check them against the referenced items" : "; text is rule-based (connect AI for a full English report; source titles are in Chinese)"}. Public data only.` },
  };
  const wkE = (lang) => (s) => (lang === "en" && s ? window.I18N.tr(String(s)) ?? s : s); // 英文版週報：資料（公司、險種、新聞標題）查英文，查不到維持原文
  const wkRange = () => `${R.shiftDate(D.TODAY, 1 - wkDays()).replace(/-/g, "/")}–${D.TODAY.slice(5).replace("-", "/")}`;
  const cell = (x) => String(x == null ? "" : x).replace(/\|/g, "／").replace(/\n/g, " ");
  const wkData = (lang) => {
    const mc = R.REAL.market && R.REAL.market.macro;
    if (lang === "zh") return [...dataLines(), ...(mc && mc.conclusions ? mc.conclusions.map((c) => `- ${c}`) : [])];
    const out = [], X = D.RATES_REAL, S = (mc && mc.series) || {};
    if (X) out.push(`- USD interest-sensitive declared rates (${X.latest}): ${X.dist.map((d) => `${wkE(lang)(R.coName(d.co))} median ${d.med.toFixed(2)}%`).join(", ")}`);
    if (S.ust10) out.push(`- US 10Y Treasury ${S.ust10.latest[1].toFixed(2)}% (${S.ust10.latest[0]}), ${(S.ust10.latest[1] - S.ust10.m1[1] >= 0 ? "+" : "") + (S.ust10.latest[1] - S.ust10.m1[1]).toFixed(2)} pt over one month`);
    if (S.fed) out.push(`- Fed funds target upper bound ${S.fed.latest[1].toFixed(2)}%${S.fed.last_change ? ` (changed ${S.fed.last_change.date} from ${S.fed.last_change.from.toFixed(2)}%)` : ""}`);
    if (mc && mc.spread && mc.spread.length) { const b = mc.spread[mc.spread.length - 1]; out.push(`- Declared-rate median minus US 10Y: ${b.spread > 0 ? "+" : ""}${b.spread.toFixed(2)} pt (${b.m})`); }
    if (S.usdtwd) out.push(`- USD/TWD ${S.usdtwd.latest[1].toFixed(2)} (${S.usdtwd.latest[0]}), one year ago ${S.usdtwd.y1[1].toFixed(2)}`);
    return out;
  };
  // 規則版內容（AI 沒連上時、或 AI 回覆缺某一段時用）
  const wkRule = (lang = "zh") => {
    const w = weekNews(), top = w.filter((n) => n.imp >= 4), E = wkE(lang);
    if (lang === "en") {
      const when = wkDays() > 7 ? "Last 14 days" : "This week";
      return { summary: top.length ? `${when}: ${w.length} items, ${top.length} with importance 4+. Top concern: ${E(top[0].t)}.` : `${when}: ${w.length} items, none with importance 4 or higher.`,
        highlights: top.slice(0, 4).map((n) => ({ id: n.id, point: E(n.t), why: E(n.impact.text) })),
        competitors: w.filter((n) => n.co.length).map((n) => ({ id: n.id, meaning: E(n.impact.text) })),
        actions: top.slice(0, 3).map((n) => ({ dept: (n.ai && WK_DEPTS.includes(n.ai.owner) && n.ai.owner) || "商品開發", action: `Review the impact of "${E(n.t)}"`, due: "Next week", id: n.id })),
        watch: [] };
    }
    return { summary: top.length ? `${wkDays() > 7 ? "近 14 天" : "本週"} ${w.length} 則情報，${top.length} 則重要性 4 以上，最需要注意：${top[0].t}。` : `${wkDays() > 7 ? "近 14 天" : "本週"} ${w.length} 則情報，沒有重要性 4 以上的情報。`,
      highlights: top.slice(0, 4).map((n) => ({ id: n.id, point: n.t, why: n.impact.text })),
      competitors: w.filter((n) => n.co.length).map((n) => ({ id: n.id, meaning: n.impact.text })),
      actions: top.slice(0, 3).map((n) => ({ dept: (n.ai && WK_DEPTS.includes(n.ai.owner) && n.ai.owner) || "商品開發", action: `檢視「${n.t.slice(0, 30)}」的影響`, due: "下週", id: n.id })),
      watch: [] };
  };
  // 檢查 AI 回覆：只留本週情報的編號、限定部門與數量；缺的段落用規則版補
  const wkClean = (j, lang) => {
    const rule = wkRule(lang), ids = new Set(weekNews().map((n) => n.id)), str = (x, n) => (typeof x === "string" ? x.trim().slice(0, n) : "");
    const arr = (x) => (Array.isArray(x) ? x : []);
    const hi = arr(j.highlights).filter((h) => h && ids.has(h.id) && str(h.point, 80)).slice(0, 4).map((h) => ({ id: h.id, point: str(h.point, 80), why: str(h.why, 120) }));
    const cm = arr(j.competitors).filter((c) => c && ids.has(c.id) && str(c.meaning, 100)).map((c) => ({ id: c.id, meaning: str(c.meaning, 100) }));
    const ac = arr(j.actions).filter((a) => a && WK_DEPTS.includes(a.dept) && str(a.action, 100)).slice(0, 4).map((a) => ({ dept: a.dept, action: str(a.action, 100), due: str(a.due, 20) || rule.actions[0]?.due || "下週", id: ids.has(a.id) ? a.id : "" }));
    const meaning = new Map(rule.competitors.map((c) => [c.id, c.meaning])); cm.forEach((c) => meaning.set(c.id, c.meaning));
    return { summary: str(j.summary, 100) || rule.summary, highlights: hi.length ? hi : rule.highlights, competitors: [...meaning].map(([id, m]) => ({ id, meaning: m })),
      actions: ac.length ? ac : rule.actions, watch: arr(j.watch).map((x) => str(x, 80)).filter(Boolean).slice(0, 2) };
  };
  const wkRender = (j, lang, ai) => {
    const H = WK_H[lang], dir = WK_DIR[lang], byId = new Map(weekNews().map((n) => [n.id, n])), E = wkE(lang), en = lang === "en", colon = en ? ": " : "：", sep = en ? ", " : "、";
    const comp = j.competitors.map((c) => [byId.get(c.id), c.meaning]).filter(([n]) => n && n.co.length).slice(0, 8);
    const line = (n) => n.lines.map((l) => E(D.LINES[l].name)).join(sep) || "—";
    const ext = wkDays() > 7 ? (lang === "en" ? " (Fewer than 3 items this week, so this report covers the last 14 days.)" : "（本週情報不到 3 則，這份週報涵蓋近 14 天。）") : "";
    return [`# ${H.title}${en ? " | " : "｜"}${wkRange()}`, `> **${H.sum}**${colon}${j.summary}${ext}`,
      `## ${H.hi}`, j.highlights.length ? j.highlights.map((h, i) => `${i + 1}. **${h.point}**${h.why ? `${colon}${h.why}` : ""} [${h.id}]`).join("\n") : H.none,
      `## ${H.comp}`, comp.length ? `| ${H.compCols.join(" | ")} |\n|${H.compCols.map(() => "---").join("|")}|\n` + comp.map(([n, m]) => `| ${cell(n.co.map((c) => E(R.coName(c))).join(sep))} | ${cell(E(n.t))} | ${cell(line(n))} | ${dir[(n.impact || {}).dir] || dir.neu} | ${cell(m)} | [${n.id}] |`).join("\n") : H.none,
      `## ${H.data}`, wkData(lang).join("\n") || H.none,
      `## ${H.heat}`, Object.keys(D.LINES).map((l) => { const h = R.heat(l); return lang === "en" ? `- ${E(D.LINES[l].name)}: ${{ red: "highly competitive", yellow: "watch", green: "stable" }[h.lvl]} (${h.n7} ${h.n7 === 1 ? "item" : "items"} in 7 days)` : `- ${D.LINES[l].name}：${{ red: "高度競爭", yellow: "需留意", green: "平穩" }[h.lvl]}（近 7 天 ${h.n7} 則）`; }).join("\n"),
      `## ${H.act}`, j.actions.length ? `| ${H.actCols.join(" | ")} |\n|---|---|---|---|\n` + j.actions.map((a) => `| ${lang === "en" ? WK_DEPT_EN[a.dept] : a.dept} | ${cell(a.action)} | ${cell(a.due)} | ${a.id ? `[${a.id}]` : "—"} |`).join("\n") : H.none,
      ...(j.watch.length ? [`## ${H.watch}`, j.watch.map((x) => `- ${x}`).join("\n")] : []),
      `---\n${H.foot(ai)}`].join("\n\n");
  };
  const wkPrompt = (lang) => `${R.SYS}

你要為「商品與市場情報週報」（${wkRange()}）填內容。週報的章節、表格與數據由程式依固定範本產生，你只需要回覆一個 JSON 物件，不要 Markdown、不要其他文字：
{"summary": "本週一句話總結，50 字內",
 "highlights": [{"id": "情報編號", "point": "重點，25 字內", "why": "為什麼對法巴重要，60 字內"}],   // 3–4 則，依重要性排序
 "competitors": [{"id": "情報編號", "meaning": "這則競品動態對法巴的意義，40 字內"}],          // 只針對有公司的情報
 "actions": [{"dept": "${WK_DEPTS.join("｜")}", "action": "具體行動，40 字內", "due": "下週｜兩週內｜本月", "id": "依據的情報編號"}],  // 3–4 項
 "watch": ["下週要觀察的事，30 字內"]}                                                         // 0–2 項
規則：id 只能用下方情報的編號；dept 只能用上面列出的部門；不要寫下方資料沒有的數字或事實。${lang === "en" ? "Write every text field in concise business English for BNP Paribas Cardif headquarters (keep ids and dept values exactly as specified)." : "用繁體中文。"}

${wkDays() > 7 ? "近 14 天" : "本週"}情報：
${R.ctxNews(weekNews())}

數據（僅供判斷，週報會由程式另外列出）：
${wkData("zh").join("\n")}`;
  const weeklyMD = () => wkRender(wkRule(), "zh", false);
  const WEEKLY_EN = () => wkRender(wkRule("en"), "en", false);
  R.ROUTES.reports = (v) => {
    const tab = R.repTab || "weekly";
    const tabs = [["weekly", "情報週報", "K1"], ["topic", "主題報告", "K2"], ["tables", "我的比較表", "I3"], ["schedule", "定時寄送", "K5"]];
    v.innerHTML = `<div class="ph"><div><div class="eyebrow">${T("K・報告自動產出")}</div><h1>${T("報告中心")}</h1><p>${T("一鍵產出週報與主題報告，可匯出 PPT、Excel、Markdown、HTML，並提供英文版回報法國總部。")}</p></div></div>
      <div class="tabs" role="tablist">${tabs.map(([k, t, c]) => `<button role="tab" aria-selected="${tab === k}" data-rt="${k}">${T(t)} <span class="mono small muted">${c}</span></button>`).join("")}</div><div id="repBody"></div>`;
    R.$$("[data-rt]", v).forEach((b) => (b.onclick = () => { R.repTab = b.dataset.rt; R.route(); }));
    const el = R.$("#repBody", v);
    if (tab === "weekly") {
      R.weeklyCache = R.weeklyCache || {}; let lang = R.repLang || window.I18N.lang, cached = R.weeklyCache[lang], md = cached ? cached.md : lang === "en" ? WEEKLY_EN() : weeklyMD();
      el.innerHTML = `<div class="row between"><div class="row"><div class="seg"><button data-wl="zh" aria-pressed="${lang === "zh"}">${T("中文")}</button><button data-wl="en" aria-pressed="${lang === "en"}">English（K4）</button></div><button class="btn" id="wkAI">${T("AI 重寫週報")}</button></div>
        <div class="row"><span class="small muted">${T("匯出 K3")}</span><button class="btn sm" data-ex="pptx">PPT</button><button class="btn sm" data-ex="xlsx">${T("Excel 附錄")}</button><button class="btn sm" data-ex="md">Markdown</button><button class="btn sm" data-ex="html">${T("HTML（可列印成 PDF）")}</button></div></div>
        <article class="card" style="margin-top:12px;max-width:900px"><div class="md" id="wkOut">${R.md(md)}</div><div id="wkMeta">${R.aiMeta({ demo: !(cached && cached.live) })}</div></article>`;
      R.$$("[data-wl]", el).forEach((b) => (b.onclick = () => { R.repLang = b.dataset.wl; R.route(); }));
      R.$("#wkAI", el).onclick = async () => { const o = R.$("#wkOut", el); o.innerHTML = `<span class="thinking">${T("AI 撰寫週報中，約 20–60 秒…")}</span>`;
        try { const r = await R.AI.run({ feature: "K1 週報", cache: false, json: true, prompt: wkPrompt(lang), demo: wkRule(lang) });
          md = wkRender(wkClean(r.data || {}, lang), lang, !r.demo); R.weeklyCache[lang] = { md, live: !r.demo }; o.innerHTML = R.md(md); R.$("#wkMeta", el).innerHTML = R.aiMeta(r); R.audit("AI 產生週報", lang); } catch (e) { o.innerHTML = `<div class="callout crit">${esc(e.message || T("AI 回覆格式無法解析，請再試一次。"))}</div>`; } };
      R.$$("[data-ex]", el).forEach((b) => (b.onclick = () => {
        const name = `情報週報_${D.TODAY.replace(/-/g, "")}${lang === "en" ? "_EN" : ""}`;
        if (b.dataset.ex === "md") return R.saveFile(name + ".md", md, md);
        if (b.dataset.ex === "html") { const h = `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><title>${name}</title><style>body{font-family:"Noto Sans TC","Microsoft JhengHei",sans-serif;max-width:820px;margin:40px auto;padding:0 20px;line-height:1.7;color:#131a17}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ccc;padding:6px 8px;text-align:left}th{background:#eee}.cite{font-family:monospace;font-size:11px;background:#e0ede8;border:0;border-radius:3px}</style></head><body>${R.md(md)}</body></html>`; return R.saveFile(name + ".html", h, md); }
        if (b.dataset.ex === "xlsx") return R.exportXLSX(name + ".xlsx", [{ name: "本週情報", rows: [["編號", "日期", "標題", "分類", "公司", "戰場", "重要性", "影響方向", "對法巴的影響", "來源", "資料性質"], ...weekNews().map((n) => [n.id, n.d, n.t, n.cat, n.co.map(R.coName).join("、"), n.lines.map((l) => D.LINES[l].name).join("、"), n.imp, n.impact.dir, n.impact.text, n.url || n.src, n.auto ? "爬蟲規則判讀" : "公開報導"])] }, { name: "宣告利率（各公司中位數）", rows: [["公司", ...D.RATE_MONTHS], ...D.RATES.map((x) => [R.rateName(x), ...x.v])] }]);
        if (b.dataset.ex === "pptx") return R.exportPPTX(name + ".pptx", { title: lang === "en" ? "Product & Market Intelligence Weekly" : "商品與市場情報週報", sub: `${R.shiftDate(D.TODAY, -6).replace(/-/g, "/")}–${D.TODAY.slice(5).replace("-", "/")}`, slides: R.mdToSlides(md) });
      }));
    } else if (tab === "topic") {
      el.innerHTML = `<div class="card"><div class="grid fluid" style="grid-template-columns:minmax(0,2fr) minmax(0,1fr) auto;gap:10px;align-items:end"><div class="field"><label for="tpQ">${T("報告主題")}</label><input id="tpQ" type="text" value="${esc(R.topicQ || "美元分紅保單市場現況")}"></div>
        <div class="field"><label for="tpL">${T("聚焦戰場")}</label><select id="tpL"><option value="">${T("全部")}</option>${Object.values(D.LINES).map((l) => `<option value="${l.id}" ${l.id === "par" ? "selected" : ""}>${esc(l.name)}</option>`).join("")}</select></div><button class="btn primary" id="tpGo">${T("產生報告")}</button></div>
        <div class="row" style="margin-top:8px"><span class="small muted">${T("常用主題：")}</span>${["美元分紅保單市場現況", "房貸壽險附約趨勢", "投資型保單費用競爭", "美元利變宣告利率走勢"].map((t) => `<button class="chip btnlike" data-tp="${t}">${t}</button>`).join("")}</div></div>
        <div id="tpOut" style="margin-top:12px"></div>`;
      R.$$("[data-tp]", el).forEach((b) => (b.onclick = () => { R.$("#tpQ", el).value = b.dataset.tp; R.$("#tpL", el).value = { 美元分紅保單市場現況: "par", 房貸壽險附約趨勢: "mort", 投資型保單費用競爭: "inv", 美元利變宣告利率走勢: "usd" }[b.dataset.tp]; }));
      R.$("#tpGo", el).onclick = async () => {
        const q = (R.topicQ = R.$("#tpQ", el).value.trim()), l = R.$("#tpL", el).value; const o = R.$("#tpOut", el);
        o.innerHTML = `<div class="ai-out"><span class="thinking">${T("AI 撰寫「")}${esc(q)}${T("」中，約 20–60 秒…")}</span></div>`;
        const ns = R.allNews().filter((n) => !l || n.lines.includes(l)), ps = R.allProducts().filter((p) => !l || p.line === l);
        try { const r = await R.AI.run({ feature: "K2 主題報告", prompt: `${R.SYS}\n\n撰寫主題報告「${q}」，Markdown：# 標題、## 摘要（3 句）、## 市場現況、## 主要競品比較（表格）、## 法規與趨勢、## 對法巴的建議（3 點）。附編號，600 字內。\n\n情報：\n${R.ctxNews(ns)}\n\n商品：\n${R.ctxProducts(ps)}\n\n法規：\n${R.ctxRegs()}`,
            demo: topicDemo(q, l, ns, ps), onText: ({ text }) => (o.innerHTML = `<div class="ai-out md">${R.md(text)}</div>`) });
          o.innerHTML = `<article class="card" style="max-width:900px"><div class="md">${R.md(r.text)}</div>${R.aiMeta(r)}<div class="row" style="margin-top:10px"><button class="btn sm" id="tpP">${T("匯出 PPT")}</button><button class="btn sm" id="tpM">${T("匯出 Markdown")}</button></div></article>`;
          R.$("#tpP", o).onclick = () => R.exportPPTX(`${q}.pptx`, { title: q, sub: "主題報告（AI 草稿）", slides: R.mdToSlides(r.text) });
          R.$("#tpM", o).onclick = () => R.saveFile(`${q}.md`, r.text, r.text); R.audit("AI 主題報告", q);
        } catch (e) { o.innerHTML = `<div class="callout crit">${esc(e.message)}</div>`; }
      };
    } else if (tab === "tables") {
      el.innerHTML = S.tables.length ? `<div class="stack">${S.tables.map((t) => `<div class="card row between"><div><b style="font-weight:500">${esc(t.t)}</b><div class="note">${esc(t.ts)}・${t.rows.length - 1} ${T("列")}</div></div><div class="row"><button class="btn sm" data-tv="${t.id}">${T("檢視")}</button><button class="btn sm" data-tx="${t.id}">${T("匯出 Excel")}</button><button class="btn sm ghost" data-td="${t.id}">${T("刪除")}</button></div></div>`).join("")}</div>`
        : `<div class="empty">${T("還沒有存下的比較表。可以在「競品比較」或「AI 研究助理」的回答中按「存成比較表」。")}</div>`;
      R.$$("[data-tv]", el).forEach((b) => (b.onclick = () => { const t = S.tables.find((x) => x.id === b.dataset.tv); R.openSheet({ title: esc(t.t), wide: true, modal: true, body: `<div class="tw"><table class="t"><thead><tr>${t.rows[0].map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${t.rows.slice(1).map((r) => `<tr>${r.map((c) => `<td>${R.inline(String(c))}</td>`).join("")}</tr>`).join("")}</tbody></table></div>` }); }));
      R.$$("[data-tx]", el).forEach((b) => (b.onclick = () => { const t = S.tables.find((x) => x.id === b.dataset.tx); R.exportXLSX(`${t.t.slice(0, 20)}.xlsx`, [{ name: "比較表", rows: t.rows }]); }));
      R.$$("[data-td]", el).forEach((b) => (b.onclick = () => { S.tables = S.tables.filter((x) => x.id !== b.dataset.td); R.save(); R.route(); }));
    } else {
      const sch = (S.schedule = S.schedule || { on: true, day: "週一", time: "08:30", to: ["u1", "u2", "u5"], en: ["u5"], teams: false });
      el.innerHTML = `<div class="grid g2" style="align-items:start"><section class="card stack"><h2 style="font-size:15px">${T("週報定時寄送")} <span class="note">K5</span></h2>
        <label class="row"><input type="checkbox" id="scOn" ${sch.on ? "checked" : ""}> ${T("啟用每週自動寄送")}</label>
        <div class="grid g2"><div class="field"><label for="scDay">${T("寄送日")}</label><select id="scDay">${["週一", "週二", "週三", "週四", "週五"].map((d) => `<option ${sch.day === d ? "selected" : ""}>${d}</option>`).join("")}</select></div><div class="field"><label for="scTime">${T("時間")}</label><input id="scTime" type="text" value="${esc(sch.time)}"></div></div>
        <div class="field"><label>${T("收件人（中文版）")}</label><div class="stack" style="gap:4px">${D.TEAM.map((m) => `<label class="row small"><input type="checkbox" data-to="${m.id}" ${sch.to.includes(m.id) ? "checked" : ""}> ${esc(m.name)}・${esc(m.role)}</label>`).join("")}</div></div>
        <div class="field"><label>${T("收件人（英文版，回報總部）")}</label><div class="stack" style="gap:4px">${D.TEAM.map((m) => `<label class="row small"><input type="checkbox" data-en="${m.id}" ${sch.en.includes(m.id) ? "checked" : ""}> ${esc(m.name)}</label>`).join("")}</div></div>
        <label class="row small muted"><input type="checkbox" disabled> ${T("同步發到 Microsoft Teams 頻道（P2 規劃中）")}</label>
        <div class="row"><button class="btn primary" id="scSave" data-need="edit">${T("儲存設定")}</button><button class="btn" id="scTest">${T("預覽測試信")}</button></div></section>
        <section class="card"><h2 style="font-size:15px">${T("下次寄送")}</h2><p class="small ink2" style="margin-top:6px">${sch.on ? `下一個${esc(sch.day)} ${esc(sch.time)}，寄給 ${sch.to.length} 位同事（中文）與 ${sch.en.length} 位（英文）。` : "目前未啟用。"}</p>
          <div class="callout small" style="margin-top:10px">${T("原型不會真的寄出 email。正式版會串接公司郵件伺服器或 Microsoft Graph，並由排程服務每週觸發週報產生。")}</div></section></div>`;
      R.$("#scSave", el).onclick = () => { sch.on = R.$("#scOn", el).checked; sch.day = R.$("#scDay", el).value; sch.time = R.$("#scTime", el).value; sch.to = R.$$("[data-to]", el).filter((c) => c.checked).map((c) => c.dataset.to); sch.en = R.$$("[data-en]", el).filter((c) => c.checked).map((c) => c.dataset.en); R.save(); R.audit("更新定時寄送", `${sch.day} ${sch.time}`); R.toast(T("已儲存")); R.route(); };
      R.$("#scTest", el).onclick = () => R.openSheet({ title: T("測試信預覽"), modal: true, wide: true, body: `<div class="small muted">寄件者：市場數據整合系統 &lt;radar-noreply&gt;<br>${T("收件者：")}${sch.to.map((u) => esc(R.user(u).name)).join("、")}<br>${T("主旨：【情報週報】2026/09/27–10/03｜本週")} ${weekNews().filter((n) => n.imp >= 4).length} ${T("則重要情報")}</div><hr class="sep"><div class="md">${R.md(weeklyMD())}</div>` });
    }
  };
  const topicDemo = (q, l, ns, ps) => {
    const self = ps.filter((p) => p.co === "cardif"), comp = ps.filter((p) => p.co !== "cardif").slice(0, 5);
    return `# ${q}\n\n## 摘要\n${l ? D.LINES[l].name : "各"}戰場近 30 天有 ${ns.filter((n) => R.daysAgo(n.d) <= 30).length} 則相關情報，其中 ${ns.filter((n) => R.daysAgo(n.d) <= 30 && n.impact.dir === "neg").length} 則對法巴不利。主要壓力來自${[...new Set(ns.flatMap((n) => n.co))].filter((c) => c !== "cardif").slice(0, 3).map(R.coName).join("、")}。\n\n## 市場現況\n${ns.slice(0, 4).map((n) => `- ${n.t} [${n.id}]`).join("\n")}\n\n## 主要競品比較\n| 公司 | 商品 | 特色 |\n|---|---|---|\n${self.slice(0, 2).concat(comp).map((p) => `| ${R.coName(p.co)} | ${R.pname(p)} [${p.id}] | ${p.pros[0]} |`).join("\n")}\n\n## 法規與趨勢\n${D.REGS.slice().sort((a, b) => (a.d < b.d ? 1 : -1)).filter((g) => !l || l === "inv" ? g.affected.includes("投資型") || !l : true).slice(0, 3).map((g) => `- ${g.t.slice(0, 40)} [${g.id}]`).join("\n")}\n\n## 對法巴的建議\n1. 對標主要競品，檢視費用結構與給付機制。\n2. 追蹤銀行上架異動，掌握通路貨架變化。\n3. 依法規動態調整送審與銷售文件。`;
  };
})();
