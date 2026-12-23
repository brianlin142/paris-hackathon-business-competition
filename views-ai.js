/* views-ai.js — I AI 研究助理 */
(function () {
  const T = (s, vars) => window.I18N.t(s, vars); // 介面文字翻譯（js/i18n.js）；這個檔案的 t 常被當區域變數，所以用 T
  const R = window.R, D = R.D, esc = R.esc;

  const DR = () => window.DecimalRules;
  const fmtMetric = (v, metric, opts) => {
    if (v == null || isNaN(v)) return "—";
    const o = opts || {};
    if (DR()) return DR().formatMetric(v, metric, o);
    const d = metric === "declared_rate" ? 2 : (Number.isInteger(v) ? 0 : 2);
    const u = o.unit !== undefined ? o.unit : "%";
    return R.fmt(v, d) + u;
  };

  // ================= I. ASSISTANT =================
  const SUGG = [
    "哪些公司在銀行通路上架分紅保單？",
    "法巴和國泰的投資型商品條款差在哪？",
    "各家美元利變商品的宣告利率水準如何？",
    "房貸壽險在銀行通路有哪些競品？",
    "最近有哪些法規會影響投資型商品？",
    "友邦去年的分紅實現率是多少？",
  ];
  const REG_Q = 4;   // 上面問法規的那一題：一般模式沒有法規資料，只在 Agent 模式（或示範回覆）出現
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
      const fFront = (x, co) => fmtMetric(x, "front_fee", { company: co });
      const fSurr = (x, co) => fmtMetric(x, "surrender_rate", { company: co });
      return `依兩家官網條款（規則抽取）比較：\n\n| 項目 | 法巴 | 國泰 |\n|---|---|---|\n| 投資型商品數 | ${a.n} 張 | ${b.n} 張 |\n| 條款載明免收前置費用 | ${a.free} 張 | ${b.free} 張 |\n| 有提解／撥回機制 | ${a.dist} 張 | ${b.dist} 張 |\n| 前置費用中位數 | ${fFront(a.front, "cardif")} | ${fFront(b.front, "cathay")} |\n| 解約費用上限中位數 | ${fSurr(a.surr, "cardif")} | ${fSurr(b.surr, "cathay")} |\n\n例：法巴 ${a.ex.map((p) => `${R.pname(p)} [${p.id}]`).join("、")}；國泰 ${b.ex.map((p) => `${R.pname(p)} [${p.id}]`).join("、")}。\n\n條款沒有最低保費、通路與投資標的清單，這部分資料庫中沒有相關資料。\n\n【追問】哪家的投資型商品最多免收前置費用？｜法巴最近推出了哪些投資型商品？｜最近有哪些法規會影響投資型商品？`;
    },
    [SUGG[2]]: () => {
      const X = D.RATES_REAL; if (!X) return "資料庫中沒有相關資料。";
      const rn = R.allNews().filter((n) => n.cat === "宣告利率").slice(0, 2);
      const fRate = (x, co) => fmtMetric(x, "declared_rate", co ? { company: co } : { mode: "unified" });
      return `${X.latest} 各公司官網公告的美元利變商品宣告利率（全部收錄商品）：\n\n| 公司 | 張數 | 最低 | 中位數 | 最高 |\n|---|---|---|---|---|\n${X.dist.slice().sort((a, b) => b.med - a.med).map((d) => `| ${R.coName(d.co)} | ${d.n} | ${fRate(d.min, d.co)} | ${fRate(d.med, d.co)} | ${fRate(d.max, d.co)} |`).join("\n")}\n\n市場中位數 ${fRate(X.market.med)}（${X.market.n} 張）。最近一次有調整的月份：${X.last_change || "近 7 個月沒有"}${rn.length ? ` ${rn.map((n) => `[${n.id}]`).join(" ")}` : ""}。法巴官網沒有公告美元利變宣告利率，資料庫中沒有法巴的數字。\n\n【追問】哪家公司最近調整過宣告利率？｜宣告利率最高的商品是哪幾張？｜美元利變商品在哪些銀行上架？`;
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
  const ctxRates = () => `## 宣告利率（${D.RATE_MONTHS[D.RATE_MONTHS.length - 1]}，${D.RATES_REAL ? "各公司官網" : "模擬"}）\n${D.RATES.map((r) => `${r.p ? `[${r.p}] ` : ""}${R.rateName(r)} ${fmtMetric(r.v[r.v.length - 1], "declared_rate", { company: r.co })}`).join("\n")}`;
  const ctxAll = () => `## 情報\n${R.ctxNews()}\n\n## 商品\n${R.ctxProducts()}\n\n## 公司\n${R.ctxCompanies()}\n\n## 法規\n${R.ctxRegs()}\n\n${ctxRates()}`;
  // 一般模式只送跟商品有關的資料（F85，使用者 2026-12-13 決定）；新聞、法規在 Agent 模式查
  const ctxChat = () => `## 商品\n${R.ctxProductsShort()}\n\n## 公司\n${R.ctxCompanies()}\n\n${ctxRates()}`;
  const CHAT_RULE = "\n- 下方只有商品、公司、宣告利率，沒有附上情報（新聞）、法規、市場數據。只有問新聞、法規、市場數據時，不要說資料庫中沒有，第一句改說「一般模式只查商品資料，這一題請切到 Agent 模式」。商品本身的資料查不到時（例如分紅實現率、理賠率），照上一條說「資料庫中沒有相關資料」，不要叫使用者切換模式。";
  const chatSys = () => R.SYS.replace("；情報與法規取自金管會、保發中心、新聞 RSS", "").replace("[N01] 或 ", "");
  const RULES = (chat) => `${chat ? chatSys() : R.SYS}\n\n回答規則：\n- 先直接回答，再補充。可以用表格。\n- 每個事實後面附資料編號。\n- 問題如果資料庫查不到，第一句就說「資料庫中沒有相關資料」，再說有什麼相關資料。${chat ? CHAT_RULE : ""}\n- 最後一行固定寫：【追問】問題一｜問題二｜問題三（三個使用者可能想接著問的問題）${window.I18N.lang === "en" ? "\n- 使用者的介面語言是英文：請全程用英文回答（資料庫是中文，公司與商品名稱可保留中文並附英文說明）；最後一行的「【追問】」標記保持不變，三個問題用英文寫。" : ""}\n\n以下是資料庫：\n${chat ? ctxChat() : ctxAll()}`;
  R.chatRules = () => RULES(true);
  R.assistantRules = () => RULES(false);   // 聊天室 @AI 共用同一套回答規則（js/collab.js）
  let chat = { id: null, turns: [] }, ctl = null;

  // ---------- Agent 模式（F51）：一般模式（舊版，保留）／Agent 模式（api/agent.js）切換 ----------
  const MODE_KEY = "radar-assistant-mode-v1"; // localStorage：chat｜agent
  const getMode = () => { try { return localStorage.getItem(MODE_KEY) === "agent" ? "agent" : "chat"; } catch (e) { return "chat"; } };
  const setMode = (m) => { try { localStorage.setItem(MODE_KEY, m); } catch (e) {} };
  const SKILL_LABEL = { research: "研究問答", brief: "市場快報／週報", compare: "競品比較報告", reg_impact: "法規影響評估" };
  const FIELD_LABEL = { company: "公司", line: "險種", currency: "幣別", status: "狀態", channel: "通路", min_premium: "最低保費", issue_age: "投保年齡", pay: "繳費方式", term: "保障期間",
    declared_rate: "宣告利率（%）", premium_charge: "保費費用率", surrender_max: "解約費用率上限", death_type: "身故給付型態", guarantee: "保證" };
  const LINE_NAME = { inv: "投資型", par: "分紅", mort: "房貸壽險", usd: "利變壽險／年金" };
  // 各種輸出格式 → Markdown（AI 只回 JSON，版面由這裡的程式決定，F47、F48）
  const outputMD = (out, r) => {
    const list = (xs) => (xs || []).map((x) => "- " + x).join("\n");
    if (out === "brief") return [`### ${T("市場快報")}（${r.period ? `${r.period.from} – ${r.period.to}` : ""}）`, r.headline || "",
      ...(r.sections || []).map((sec) => `#### ${sec.title}\n${list(sec.items)}`),
      (r.actions || []).length ? `#### ${T("建議行動")}\n| ${T("建議行動")} | ${T("負責部門")} |\n|---|---|\n${r.actions.map((a) => `| ${a.action} | ${a.owner} |`).join("\n")}` : ""].filter(Boolean).join("\n\n");
    if (out === "compare") return [`#### ${T("結論")}\n${r.conclusion || ""}`,
      `#### ${T("優勢")}\n${(r.strengths || []).map((x) => `- **${R.refName(x.id) || x.id}**：${(x.items || []).join("；")}`).join("\n")}`,
      `#### ${T("劣勢")}\n${(r.weaknesses || []).map((x) => `- **${R.refName(x.id) || x.id}**：${(x.items || []).join("；")}`).join("\n")}`,
      `#### ${T("對法巴的建議")}\n${list(r.suggestions)}`].join("\n\n");
    if (out === "reg_impact") return [`#### ${T("法規重點")}\n${r.summary || ""}`, `#### ${T("對法巴的影響")}\n${r.impact || ""}`,
      `#### ${T("建議檢視")}\n${list(r.review)}`, `#### ${T("建議負責部門")}\n${r.owner || ""}`, `#### ${T("建議行動")}\n${list(r.actions)}`].join("\n\n");
    return r.answer || "";
  };
  const CMP_METRIC = { declared_rate: "declared_rate", premium_charge: "front_fee", surrender_max: "surrender_rate" };
  const cmpCell = (row, p) => {
    if (row.display && row.display[p.id] != null) return row.display[p.id];
    const v = row.values[p.id];
    if (v == null) return null;
    const m = CMP_METRIC[row.field];
    if (m && typeof v === "number") return fmtMetric(v, m, { company: p.co || p.company_id });
    return String(v);
  };
  // 程式算的表（final.data）：比較表、受影響商品
  const dataHTML = (out, d) => {
    if (!d) return "";
    if (out === "compare" && d.table) {
      const ps = d.products || [];
      return `<div class="tw" style="margin:8px 0"><table class="t"><thead><tr><th>${T("欄位")}</th>${ps.map((p) => `<th>${R.prod(p.id) ? R.citeHTML(p.id) : esc(p.name)}</th>`).join("")}</tr></thead><tbody>${d.table.map((row) => `<tr${row.differs ? ' class="diff"' : ""}><td>${esc(T(FIELD_LABEL[row.field] || row.field))}</td>${ps.map((p) => { const txt = cmpCell(row, p); return `<td>${txt == null ? `<span class="muted">${T("資料缺")}</span>` : esc(txt)}</td>`; }).join("")}</tr>`).join("")}</tbody></table></div><p class="note">${T("比較表由程式從商品資料產生，標底色的是不同的欄位。")}</p>`;
    }
    if (out === "reg_impact" && d.cardif) {
      const byLine = Object.entries(d.cardif.by_line || {}).map(([l, n]) => `${T(LINE_NAME[l] || l)} ${n}`).join("、");
      return `<div class="ag-verify ok" style="margin:8px 0"><b>${esc(T("程式比對：法巴可能受影響的商品 {n} 張", { n: d.cardif.total }))}</b>${byLine ? `（${esc(byLine)}）` : ""}${d.company_wide ? `・${T("公司層級")}` : ""}
        <div style="margin-top:6px">${(d.cardif.sample || []).map((p) => R.citeHTML(p.id)).join(" ")}${d.cardif.total > (d.cardif.sample || []).length ? ` <span class="small muted">…${T("等 {n} 張", { n: d.cardif.total })}</span>` : ""}</div>
        <div class="small" style="margin-top:6px">${T("各競品同險種商品數：")}${(d.competitors || []).slice(0, 8).map((c) => `${esc(R.coName(c.company))} ${c.products}`).join("、")}</div><div class="small muted">${esc(T(d.note || ""))}</div></div>`;
    }
    return "";
  };
  // 匯出的格子也不放商品編號（R.refText）
  const unP = (sheets) => sheets && sheets.map((sh) => ({ ...sh, rows: sh.rows.map((row) => row.map((c) => (typeof c === "string" ? R.refText(c) : c))) }));
  const exportRows = (out, r, d) => {
    if (out === "brief") return [{ name: T("市場快報"), rows: [[T("段落"), T("內容")], ...(r.sections || []).flatMap((sec) => (sec.items || []).map((x) => [sec.title, x])), [], [T("建議行動"), T("負責部門")], ...(r.actions || []).map((a) => [a.action, a.owner])] }];
    if (out === "compare" && d && d.table) return [{ name: T("比較表"), rows: [[T("欄位"), ...d.products.map((p) => p.name)], ...d.table.map((row) => [T(FIELD_LABEL[row.field] || row.field), ...d.products.map((p) => (row.values[p.id] == null ? "" : row.values[p.id]))])] }];
    if (out === "reg_impact" && d && d.cardif) return [{ name: T("受影響商品"), rows: [[T("商品名稱"), T("險種")], ...(d.cardif.sample || []).map((p) => [p.name, T(LINE_NAME[p.line] || p.line)])] }];
    return null;
  };
  const TOOL_LABEL = { find_products: "查商品", get_product: "看商品規格", compare_products: "比較商品", get_rates: "查宣告利率", get_market_series: "查市場數據",
    list_regs: "查法規", list_news: "查新聞與情報", kb_search: "搜尋知識庫", kb_get: "讀知識庫原文", search_docs: "搜尋條款與說明書", read_doc: "讀條款與說明書原文", use_skill: "載入做法（skill）" };
  const AGENT_ERR = { unauthorized: "團隊密碼錯誤或已變更。", no_key: "伺服器沒有設定 AI 金鑰。", bad_request: "問題太長或格式有誤。", bad_skill: "沒有這個 skill。", rate_limited: "AI 請求太頻繁或已達免費額度上限，請稍後再試。", no_credit: "AI 供應商的額度用完了。" };
  let agentInfo = null;
  const argsShort = (a) => R.refText(Object.entries(a || {}).map(([k, x]) => `${k}=${Array.isArray(x) ? x.join("、") : x}`).join("　")).slice(0, 80);
  // 答案：查證不過的句子標黃；[N…][P…][G…] 由 R.md 變成可點的出處（顯示標題、商品名稱，F116、F119）；[M-…] 到市場數據；[K…] 開原文（顯示「宣告利率」「市場數據」「知識庫原文」，不顯示編號）
  const mdAgent = (answer, flagged, refInfo) => {
    let src = String(answer || "");
    for (const f of flagged || []) {
      const sent = f.sentence.replace(/^\s*(?:[-*•]|\d+[.)、])\s+/, "");
      if (sent && src.includes(sent)) src = src.replace(sent, "\uE000" + sent + "\uE001");
    }
    return R.md(src).replace(/\uE000/g, '<mark class="vf">').replace(/\uE001/g, "</mark>")
      .replace(/\[(M-[A-Za-z0-9_]+)\]/g, (m, id) => `<button class="cite" data-go="${id === "M-rates" ? "market?item=rates" : "market"}" title="${esc(T("市場數據"))}">${esc(T(id === "M-rates" ? "宣告利率" : "市場數據"))}</button>`)
      .replace(/\[(K\d+)\]/g, (m, id) => { const i = (refInfo || {})[id]; return i && i.url ? `<a class="cite" href="${esc(i.url)}" target="_blank" rel="noopener" title="${esc(i.path || "")}">${esc(T("知識庫原文"))}</a>` : `<span class="cite" title="${esc(i ? i.path : T("知識庫段落"))}">${esc(T("知識庫原文"))}</span>`; });
  };
  const agentHTML = (a, i) => {
    const steps = a.steps || [], fin = a.final, vf = a.verify;
    const skill = (fin && fin.skill) || a.skill;
    const stepsHTML = steps.length || a.running ? `<details class="ag-steps"${a.running ? " open" : ""}><summary>${skill ? T("做法：{s}", { s: T(SKILL_LABEL[skill] || skill) }) + "・" : ""}${T("查了 {n} 步", { n: steps.length })}</summary>
      <ol>${steps.map((st) => `<li${st.error ? ' class="err"' : ""}><b>${esc(T(TOOL_LABEL[st.tool] || st.tool))}</b> <span class="mono small muted">${esc(argsShort(st.args))}</span> → ${esc(R.refText(st.error ? st.error : st.summary))} <span class="small muted">${(st.ms / 1000).toFixed(1)}s</span></li>`).join("")}</ol></details>` : "";
    if (a.running) return `<div class="ai-out">${stepsHTML}<span class="thinking">${esc(steps.length ? T("Agent 查資料中…（已查 {n} 步）", { n: steps.length }) : T("Agent 正在判斷要查什麼…"))}</span></div>`;
    const res = (fin && fin.result) || {};
    const fq = (res.followups || []).slice(0, 3);
    const verifyHTML = vf ? (vf.ok
      ? `<div class="ag-verify ok">${esc(T("查證：數字 {a}／{b}、出處 {c}／{d} 都對得上這次查到的資料。", { a: vf.numbers_ok, b: vf.numbers, c: vf.refs_ok, d: vf.refs }))}</div>`
      : `<div class="ag-verify warn"><b>${esc(T("查證：{n} 句沒通過（答案裡標黃）", { n: vf.flagged.length }))}</b>・${esc(T("數字 {a}／{b}、出處 {c}／{d}", { a: vf.numbers_ok, b: vf.numbers, c: vf.refs_ok, d: vf.refs }))}<ul>${vf.flagged.map((x) => `<li>${esc(R.refText(x.sentence).slice(0, 80))}<br><span class="small">${esc(R.refText(x.problems.join("；")))}</span></li>`).join("")}</ul></div>`) : "";
    const out = (fin && fin.output) || "research";
    return `<div class="ai-out" data-say-host>${stepsHTML}${dataHTML(out, fin && fin.data)}<div class="md" data-say-text>${mdAgent(fin ? outputMD(out, res) : a.text, vf && vf.flagged, fin && fin.ref_info)}</div>
      ${res.incomplete ? `<p class="note">⚠ ${esc(T("沒有做完：{r}", { r: res.incomplete }))}</p>` : ""}${verifyHTML}
      ${fin ? `<p class="note">${esc([T("Agent 模式"), skill && T(SKILL_LABEL[skill] || skill), fin.provider && `${fin.provider} · ${fin.model}`, T("工具 {n} 次", { n: fin.tool_calls }), `${Math.round(fin.ms / 1000)} ${T("秒")}`].filter(Boolean).join("・"))}</p>` : ""}
      <div class="row" style="margin-top:8px">${fin && exportRows(out, res, fin.data) ? `<button class="btn sm" data-agx="${i}">${T("匯出 Excel")}</button>` : ""}<button class="btn sm ghost" data-copy="${i}">${T("複製")}</button>${R.sayBtn ? R.sayBtn("btn sm ghost icon-sm") : ""}</div>
      ${fq.length ? `<div class="row" style="margin-top:8px"><span class="small muted">${T("追問：")}</span>${fq.map((q) => R.refText(q)).map((q) => `<button class="chip btnlike" data-fq="${esc(q)}">${esc(q)}</button>`).join("")}</div>` : ""}</div>`;
  };
  R.askAssistant = (q) => { R.pendingQ = q; R.go("assistant"); };
  R.ROUTES.assistant = (v) => {
    v.innerHTML = `<div class="ph"><div><div class="eyebrow">${T("I・AI 研究助理")}</div><h1>${T("AI 研究助理")}</h1><p>${T("用自然語言問市場與競品問題。答案只根據資料庫內容，一律附來源編號，點擊編號可以看原文；查不到就直接說沒有。")}</p></div>
      <div class="acts"><div class="seg" role="group" aria-label="${T("模式")}" id="modeSeg"><button type="button" data-mode="chat">${T("一般模式")}</button><button type="button" data-mode="agent">${T("Agent 模式")}</button></div>
        <label class="sr" for="skillSel">${T("做法（skill）")}</label><select id="skillSel" hidden><option value="">${T("自動（agent 自己挑做法）")}</option></select>
        <button class="btn" id="newChat">${T("新對話")}</button><button class="btn" id="saveChat">${T("存檔對話")}</button></div></div>
      <div class="grid g-main" style="align-items:start">
        <div class="stack" style="gap:0"><p class="note" id="modeNote" style="margin:0 0 8px"></p><div class="card" style="min-height:360px"><div class="chat" id="chat"></div></div>
          <div class="composer"><label class="sr" for="ask">${T("問題")}</label><textarea id="ask" rows="2"></textarea><button class="btn primary" id="send">${T("送出")}</button><button class="btn" id="stop" hidden>${T("停止")}</button></div></div>
        <div class="stack" style="gap:16px">
          <section class="card"><div class="card-h"><h3>${T("建議問題")}</h3><span class="code">I4</span></div><div class="stack" style="gap:6px">${SUGG.map((q, i) => `<button class="btn ghost sm" style="justify-content:flex-start;text-align:left;white-space:normal" data-q="${i}">${esc(q)}${i === 5 ? ` <span class="note">${T("（測試查無資料 I6）")}</span>` : ""}</button>`).join("")}</div></section>
          <section class="card"><div class="card-h"><h3>${T("已存的對話")}</h3><span class="code">I5</span></div><div id="saved" class="stack" style="gap:6px"></div></section>
          <section class="card"><div class="card-h"><h3>${T("資料範圍")}</h3></div><p class="small ink2" id="scope"></p></section>
        </div></div>`;
    const box = R.$("#chat", v), ta = R.$("#ask", v);
    const renderSaved = () => { R.$("#saved", v).innerHTML = S.chats.map((c) => `<div class="row between"><button class="btn ghost sm" style="text-align:left;white-space:normal;justify-content:flex-start;flex:1" data-load="${c.id}">${esc(c.title)}<span class="note"> ${esc(c.ts)}</span></button><button class="btn sm ghost" data-share="${c.id}">${T("分享")}</button></div>`).join("") || `<div class="note">${T("還沒有存檔的對話")}</div>`;
      R.$$("[data-load]", v).forEach((b) => (b.onclick = () => { const c = S.chats.find((x) => x.id === b.dataset.load); chat = { id: c.id, turns: c.turns.slice() }; renderChat(); }));
      R.$$("[data-share]", v).forEach((b) => (b.onclick = () => shareDialog(S.chats.find((x) => x.id === b.dataset.share)))); };
    const msgHTML = (t, i) => {
      if (t.role === "user") return `<div class="msg u">${esc(t.content)}</div>`;
      if (t.agent) return `<div class="msg a">${agentHTML(t.agent, i)}</div>`;
      const { body, fq } = splitFollow(t.content);
      return `<div class="msg a"><div class="ai-out" data-say-host><div class="md" data-say-text>${R.md(body)}</div>${t.meta ? R.aiMeta(t.meta) : ""}
        <div class="row" style="margin-top:8px">${/\|\s*-{2,}/.test(body) ? `<button class="btn sm" data-tbl="${i}">${T("匯出 Excel")}</button>` : ""}<button class="btn sm ghost" data-copy="${i}">${T("複製")}</button>${R.sayBtn ? R.sayBtn("btn sm ghost icon-sm") : ""}</div>
        ${fq.length ? `<div class="row" style="margin-top:8px"><span class="small muted">${T("追問：")}</span>${fq.map((q) => R.refText(q)).map((q) => `<button class="chip btnlike" data-fq="${esc(q)}">${esc(q)}</button>`).join("")}</div>` : ""}</div></div>`;
    };
    const renderChat = () => {
      box.innerHTML = chat.turns.length ? chat.turns.map(msgHTML).join("") : `<div class="empty">${T("從右邊的建議問題開始，或直接輸入問題。")}<br>${esc(T("示範問題：「{q}」", { q: SUGG[0] }))}</div>`;
      R.$$("[data-fq]", box).forEach((b) => (b.onclick = () => ask(b.dataset.fq)));
      R.$$("[data-copy]", box).forEach((b) => (b.onclick = () => { const t = chat.turns[+b.dataset.copy]; R.copy(R.refText(t.agent ? t.content : splitFollow(t.content).body)); }));
      R.$$("[data-agx]", box).forEach((b) => (b.onclick = () => { const t = chat.turns[+b.dataset.agx], fin = t.agent.final; const sheets = unP(exportRows(fin.output, fin.result, fin.data)); if (sheets) { R.audit("Agent 結果匯出 Excel", fin.output); R.exportXLSX(`${T(SKILL_LABEL[fin.output] || fin.output)}.xlsx`, sheets); } }));
      R.$$("[data-tbl]", box).forEach((b) => (b.onclick = () => {
        const body = splitFollow(chat.turns[+b.dataset.tbl].content).body; const lines = body.split("\n").filter((l) => /^\s*\|/.test(l) && !/^\s*\|?\s*:?-{2,}/.test(l));
        const rows = lines.map((l) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => R.refText(c.trim().replace(/\*\*/g, ""))));
        const q = chat.turns[+b.dataset.tbl - 1]; R.audit("AI 回答匯出比較表", ""); R.exportXLSX(`${String(q ? q.content : "AI 回答表格").slice(0, 20)}.xlsx`, [{ name: "比較表", rows }]);
      }));
    };
    const seg = R.$("#modeSeg", v), skSel = R.$("#skillSel", v), modeNote = R.$("#modeNote", v);
    const loadAgentInfo = async () => {
      if (agentInfo && agentInfo.ok) return agentInfo;
      agentInfo = await window.API.agentInfo({ accessCode: R.AI.code() });
      skSel.innerHTML = `<option value="">${T("自動（agent 自己挑做法）")}</option>` + ((agentInfo && agentInfo.skills) || []).map((sk) => `<option value="${esc(sk.name)}" title="${esc(sk.description)}">${esc(T(SKILL_LABEL[sk.name] || sk.name))}</option>`).join("");
      return agentInfo;
    };
    const drawMode = () => {
      const m = getMode();
      seg.querySelectorAll("[data-mode]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === m)));
      skSel.hidden = m !== "agent";
      modeNote.textContent = m === "agent" ? T("Agent 模式：AI 會自己挑工具、一步一步查資料，畫面列出每一步、出處與程式查證的結果；一題約 30–60 秒。") : "";
      // 即時 AI 的一般模式只有商品資料（F85）：範圍、範例、建議問題跟著換（示範回覆不受影響）
      const slim = m === "chat" && R.AI.live, n = { a: R.allNews().length, b: R.allProducts().length, c: D.COMPANIES.length, d: D.REGS.length };
      R.$("#scope", v).textContent = slim ? T("{b} 張商品、{c} 家公司、宣告利率、條款與說明書。AI 不會上網查詢，也看不到資料庫以外的內容。", n) : T("{a} 則情報、{b} 張商品、{c} 家公司、{d} 則法規。AI 不會上網查詢，也看不到資料庫以外的內容。", n);
      ta.placeholder = slim ? T("例如：P400 的解約費用怎麼收？（Enter 送出，Shift+Enter 換行）") : T("例如：最近哪幾家公司在搶銀行通路？（Enter 送出，Shift+Enter 換行）");
      R.$(`[data-q="${REG_Q}"]`, v).hidden = slim;
    };
    seg.onclick = (e) => { const b = e.target.closest("[data-mode]"); if (!b) return; setMode(b.dataset.mode); drawMode(); if (b.dataset.mode === "agent") loadAgentInfo(); R.audit("切換研究助理模式", b.dataset.mode); };
    const askAgent = async (q) => {
      if (!R.AI.live) { R.toast(T("Agent 模式要先連上即時 AI（點右上角的 AI 狀態輸入團隊密碼）；這次改用一般模式。")); return askChat(q); }
      const info = await loadAgentInfo();
      if (!info || !info.ok) { R.toast(T("伺服器還沒有 Agent 功能（要部署新版，或在本機 npm run dev）；這次改用一般模式。")); return askChat(q); }
      chat.turns.push({ role: "user", content: q }); renderChat();
      const live = { steps: [], skill: null, running: true };
      const holder = document.createElement("div"); holder.className = "msg a"; box.appendChild(holder);
      const draw = () => { holder.innerHTML = agentHTML(live, -1); holder.scrollIntoView({ block: "nearest" }); };
      draw();
      ctl = new AbortController(); R.$("#stop", v).hidden = false; R.$("#send", v).disabled = true;
      try {
        await window.API.agent({ request: q, skill: skSel.value || undefined, model: R.AI.model() }, { accessCode: R.AI.code(), signal: ctl.signal, onEvent: (ev) => {
          if (ev.type === "step") live.steps.push(ev); else if (ev.type === "skill") live.skill = ev.name; else if (ev.type === "final") live.final = ev; else if (ev.type === "verify") live.verify = ev; else if (ev.type === "error") live.error = ev;
          draw();
        } });
        if (!live.final) throw { code: (live.error && live.error.error) || "upstream_error" };
        chat.turns.push({ role: "assistant", content: outputMD(live.final.output, live.final.result), agent: { steps: live.steps, skill: live.final.skill, final: live.final, verify: live.verify } });
        R.audit("AI agent：" + (live.final.skill || ""), live.verify && live.verify.ok ? "查證通過" : "查證有標黃");
      } catch (e) {
        const msg = e && e.code === "cancelled" ? T("（已停止）") : "⚠ " + T(AGENT_ERR[e && e.code] || "Agent 發生錯誤，請再試一次，或切回一般模式。");
        chat.turns.push({ role: "assistant", content: msg, agent: { steps: live.steps, skill: live.skill, text: msg } });
      }
      holder.remove(); renderChat(); box.lastElementChild && box.lastElementChild.scrollIntoView({ block: "nearest" });
      R.$("#stop", v).hidden = true; R.$("#send", v).disabled = false;
    };
    const ask = (q) => { q = (q || "").trim(); if (!q) return; return getMode() === "agent" ? askAgent(q) : askChat(q); };
    const askChat = async (q) => {
      q = (q || "").trim(); if (!q) return;
      chat.turns.push({ role: "user", content: q }); renderChat();
      const holder = document.createElement("div"); holder.className = "msg a"; holder.innerHTML = `<div class="ai-out"><span class="thinking">${T("AI 查詢資料庫並撰寫中…")}</span></div>`; box.appendChild(holder); holder.scrollIntoView({ block: "nearest" });
      ctl = new AbortController(); R.$("#stop", v).hidden = false; R.$("#send", v).disabled = true;
      const turns = [{ role: "user", content: R.chatRules() }, { role: "assistant", content: "好，我會只根據資料庫回答並附編號。" }, ...chat.turns.slice(-8).map((t) => ({ role: t.role, content: t.content }))];
      const asked = chat.turns.filter((t) => t.role === "user").map((t) => t.content);
      try {
        const r = await R.AI.run({ feature: "I 研究助理", prompt: turns, docs: { q, prev: asked.slice(-6, -1) }, cache: false, signal: ctl.signal, demo: DEMO_ANS[q] ? DEMO_ANS[q]() : `示範模式只能回答右側的建議問題。輸入團隊密碼連上 AI 後，就能即時回答「${q}」。\n\n【追問】${SUGG.slice(0, 3).join("｜")}`,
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
    drawMode(); if (getMode() === "agent") loadAgentInfo();
    if (R.AI.ready) R.AI.ready.then(() => { if (v.contains(ta)) drawMode(); });
    renderChat(); renderSaved();
    if (R.pendingQ) { const q = R.pendingQ; R.pendingQ = null; ask(q); }
  };
  const shareDialog = (c) => R.openSheet({ title: T("分享對話給同事"), modal: true, body: `<p class="small ink2">「${esc(c.title)}」</p><div class="stack">${D.TEAM.filter((m) => m.id !== R.me().id).map((m) => `<label class="row"><input type="checkbox" value="${m.id}"> ${esc(m.name)}</label>`).join("") || `<div class="empty">${T("還沒有其他成員，可以到「團隊協作 › 團隊成員」新增。")}</div>`}</div><div class="row"><button class="btn primary" id="shOk">${T("分享")}</button></div>`,
    mount: (el) => (el.querySelector("#shOk").onclick = () => { const to = R.$$("input:checked", el).map((x) => R.user(x.value).name); if (!to.length) return R.toast(T("請選擇同事")); R.audit("分享對話", `${c.title} → ${to.join("、")}`); R.closeLayer(); R.toast(T("已分享給 {who}", { who: to.join("、") })); }) });

})();
