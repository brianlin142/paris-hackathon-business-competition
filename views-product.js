/* views-product.js — C 商品資料庫、商品詳細、D 競品比較、F 利率與標的 */
(function () {
  const T = (s, vars) => window.I18N.t(s, vars); // 介面文字翻譯（js/i18n.js）；這個檔案的 t 常被當區域變數，所以用 T
  const R = window.R, D = R.D, esc = R.esc;

  const SPEC = [
    ["min", "最低保費"], ["age", "投保年齡"], ["pay", "繳費年期"], ["term", "保障期間"], ["fees.front", "前置費用"], ["fees.admin", "管理費"], ["fees.surrender", "解約費用"],
    ["declared", "宣告利率（%）"], ["predetermined", "預定利率（%）"], ["guarantee", "保證程度（0–10）"], ["feeIdx", "費用水準指數（0–10）"], ["riders", "附加保障"],
    ["funds", "投資標的數"], ["dividend", "分紅／撥回方式"], ["channel", "通路"], ["segment", "目標客群"], ["cur", "幣別"],
  ];
  R.SPEC = SPEC;
  const raw = (p, k) => { if (k === "declared") return R.latestRate(p.id); return k.split(".").reduce((o, x) => (o == null ? o : o[x]), p); };
  const val = (p, k) => { const r = S.reviews[p.id] && S.reviews[p.id][k]; if (r && r.v != null) return r.v; const x = raw(p, k); return Array.isArray(x) ? x.join("、") : x; };
  const show = (x) => (x == null || x === "" ? "—" : typeof x === "number" ? (Number.isInteger(x) ? String(x) : x.toFixed(2)) : String(x));
  const conf = (p, k) => { const r = S.reviews[p.id] && S.reviews[p.id][k]; if (r && r.ok) return 1; const c = p.conf && p.conf[k.split(".")[0]]; return c == null ? (p.reviewed ? 1 : 0.92) : c; };
  const pending = (p) => SPEC.filter(([k]) => conf(p, k) < 0.7).length;
  R.specVal = val; R.specShow = show;

  // C. 商品清單、商品詳細、並排比較已改用 API，移到 js/pages.js；這裡保留舊版商品抽屜給舊情報頁與 AI 引用 [P01] 使用
  // ---------- product detail ----------
  R.openProduct = (id) => {
    const p = R.prod(id); if (!p) return;
    const rel = R.allNews().filter((n) => n.co.includes(p.co) && n.lines.includes(p.line)).slice(0, 4);
    const render = (el) => {
      const pn = pending(p);
      el.innerHTML = `
        <div class="row">${R.lineChip(p.line)}<span class="chip">${esc(p.status)}</span><span class="chip">${esc(p.cur)}</span>${R.simTag(p.real)}${p.co === "cardif" ? `<span class="chip on">${T("法巴自家商品（比較基準）")}</span>` : ""}</div>
        <section class="ai-out"><div class="row between"><b>${T("AI 一段話總結")}</b><button class="btn sm" id="sumBtn">${T("重新產生")}</button></div><div id="sumOut" class="md" style="margin-top:6px">${R.md(defaultSum(p))}</div></section>
        <section class="stack"><div class="row between"><h3 style="font-size:14px">${T("規格表")} <span class="note">${T("C2 AI 抽取・C3 信心度・O3 人工覆核")}</span></h3>${pn ? `<button class="btn sm" id="okAll" data-need="edit">${T("全部確認無誤")}</button>` : `<span class="small" style="color:var(--good-ink)">${T("✓ 全部欄位已確認")}</span>`}</div>
          <div class="tw"><table class="t"><thead><tr><th>${T("欄位")}</th><th>${T("內容")}</th><th>${T("信心度")}</th><th><span class="sr">${T("動作")}</span></th></tr></thead><tbody>${SPEC.map(([k, lab]) => { const c = conf(p, k); const r = S.reviews[p.id] && S.reviews[p.id][k];
            return `<tr class="${c < 0.7 ? "lowconf" : ""}"><th scope="row" style="position:static">${esc(lab)}</th><td>${esc(show(val(p, k)))}${r && r.v != null ? ` <span class="note">（${esc(r.u)} ${T("修正）")}</span>` : ""}</td><td>${r && r.ok ? `<span class="small" style="color:var(--good-ink)">${T("✓ 已確認")}</span>` : R.confHTML(c)}</td>
              <td style="white-space:nowrap">${r && r.ok ? "" : `<button class="btn sm ghost" data-ok="${k}" data-need="edit">${T("確認")}</button>`}<button class="btn sm ghost" data-edit="${k}" data-need="edit">${T("修正")}</button></td></tr>`; }).join("")}</tbody></table></div>
          <div class="note">${T("原始文件：")}${p.src ? `<a href="${esc(p.src)}" target="_blank" rel="noopener">${T("公開報導 ↗")}</a>` : "商品 DM 與條款 PDF（示範版未附原檔）"}${T("・擷取日 2026-10-01")}</div></section>
        <section class="grid g2"><div><h3 style="font-size:14px">${T("賣點")}</h3><ul class="md small">${p.pros.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div><div><h3 style="font-size:14px">${T("弱點")}</h3><ul class="md small">${p.cons.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div></section>
        <section class="stack"><h3 style="font-size:14px">${T("版本紀錄")} <span class="note">C5</span></h3>${p.versions.length ? `<div class="tl">${p.versions.slice().reverse().map((x) => `<div class="tl-i" style="cursor:default"><span class="d">${esc(x.d)}</span><span class="m" style="background:${R.lineColor(p.line)}"></span><span class="tx">${esc(x.c)}</span></div>`).join("")}</div>` : `<div class="note">${T("尚無異動紀錄")}</div>`}</section>
        ${rel.length ? `<section class="stack"><h3 style="font-size:14px">${T("相關情報")}</h3>${rel.map((n) => `<button class="btn ghost" style="justify-content:flex-start;text-align:left;white-space:normal" data-open-news="${n.id}"><span class="mono small muted">${esc(n.d)}</span> ${esc(n.t)}</button>`).join("")}</section>` : ""}
        <section class="row"><button class="btn" id="wBtn">${S.watch.prod.includes(p.id) ? "已追蹤" : "追蹤這張商品"}</button></section>
        ${R.collabBlock(p.id, "商品")}`;
      el.querySelector("#sumBtn").onclick = async () => { const o = el.querySelector("#sumOut"); o.innerHTML = `<span class="thinking">${T("AI 總結中…")}</span>`;
        try { const r = await R.AI.run({ feature: "C4 商品總結", tier: "quick", prompt: `${R.SYS}\n\n用一段話（80 字內）總結這張商品的賣點與弱點，並指出和法巴同戰場商品相比的關鍵差異。附編號。\n\n${R.ctxProducts([p].concat(R.allProducts().filter((x) => x.co === "cardif" && x.line === p.line && x.id !== p.id)))}`, demo: defaultSum(p), onText: ({ text }) => (o.innerHTML = R.md(text)) });
          o.innerHTML = R.md(r.text) + R.aiMeta(r); } catch (e) { o.innerHTML = `<div class="callout crit">${esc(e.message)}</div>`; } };
      const oa = el.querySelector("#okAll"); if (oa) oa.onclick = () => { SPEC.forEach(([k]) => { const r = ((S.reviews[p.id] = S.reviews[p.id] || {})[k] = S.reviews[p.id][k] || {}); r.ok = true; r.u = R.me().name; }); R.save(); R.audit("人工覆核：全部確認", p.id); render(el); };
      el.querySelectorAll("[data-ok]").forEach((b) => (b.onclick = () => { const r = ((S.reviews[p.id] = S.reviews[p.id] || {})[b.dataset.ok] = S.reviews[p.id][b.dataset.ok] || {}); r.ok = true; r.u = R.me().name; R.save(); R.audit("人工覆核：確認欄位", `${p.id}.${b.dataset.ok}`); render(el); }));
      el.querySelectorAll("[data-edit]").forEach((b) => (b.onclick = () => {
        const k = b.dataset.edit; const td = b.closest("tr").children[1]; const cur = show(val(p, k));
        td.innerHTML = `<div class="row" style="flex-wrap:nowrap"><input type="text" id="ed-${k.replace(".", "-")}" value="${esc(cur === "—" ? "" : cur)}" style="flex:1;min-width:0"><button class="btn sm primary">${T("儲存")}</button></div>`;
        const inp = td.querySelector("input"); inp.focus();
        td.querySelector("button").onclick = () => { let nv = inp.value.trim(); if (["declared", "predetermined", "guarantee", "feeIdx", "funds"].includes(k) && nv !== "" && !isNaN(+nv)) nv = +nv;
          (S.reviews[p.id] = S.reviews[p.id] || {})[k] = { v: nv, ok: true, u: R.me().name }; R.save(); R.audit("人工覆核：修正欄位", `${p.id}.${k}：${cur} → ${nv}`); R.toast(T("已修正並標記已確認")); render(el); };
      }));
      el.querySelector("#wBtn").onclick = () => { if (!S.watch.prod.includes(p.id)) S.watch.prod.push(p.id); else S.watch.prod = S.watch.prod.filter((x) => x !== p.id); R.save(); render(el); };
      R.bindCollab(el, () => render(el));
    };
    R.openSheet({ title: `${p.co === "cardif" ? "★ " : ""}${esc(R.coName(p.co))}｜${esc(p.name)}`, sub: `<span class="mono">${esc(p.id)}</span>${T("・上市")} ${esc(p.launch)}・${esc(p.channel.join("、"))}`, mount: render });
  };
  const defaultSum = (p) => {
    const self = R.allProducts().find((x) => x.co === "cardif" && x.line === p.line && x.id !== p.id);
    if (p.co === "cardif") return `${p.name}主打${p.pros.slice(0, 2).join("、")}；主要弱點是${p.cons[0]}。是「${D.LINES[p.line].name}」戰場的比較基準 [${p.id}]。`;
    return `${R.coName(p.co)}這張商品的賣點是${p.pros.slice(0, 2).join("、")}，弱點是${p.cons[0]} [${p.id}]。${self ? `和法巴「${self.name.replace("（示範）", "")}」相比，最低保費 ${p.min} vs ${self.min}，費用指數 ${p.feeIdx} vs ${self.feeIdx} [${self.id}]。` : ""}`;
  };

  // ---------- 報告匯出用 ----------
  const mdToSlides = (md) => { const out = []; let cur = null; md.split("\n").forEach((l) => { const h = l.match(/^#{1,3}\s+(.*)/); if (h) { cur = { title: h[1], bullets: [] }; out.push(cur); } else if (l.trim() && !/^\|?\s*-{2,}/.test(l)) { if (!cur) { cur = { title: T("摘要"), bullets: [] }; out.push(cur); } cur.bullets.push(l.replace(/^\s*[-*\d.)、]+\s*/, "").replace(/\*\*/g, "").replace(/\|/g, "  ").trim()); } }); return out.filter((s) => s.bullets.length).slice(0, 8); };
  R.mdToSlides = mdToSlides;

  // ================= F. RATES & FUNDS =================
  R.ROUTES.rates = (v) => {
    const th = R.rateTh ?? 4.3, mv = R.rateMv ?? 0.05;
    const series = D.RATES.map((r, i) => { const p = R.prod(r.p); return { name: `${R.coName(p.co)}｜${p.name.replace("（示範）", "")}`, short: R.coName(p.co), values: r.v, color: `var(--s${i + 1})`, strong: p.co === "cardif" }; });
    const alerts = [];
    D.RATES.forEach((r) => { const p = R.prod(r.p); r.v.forEach((x, i) => { if (i && Math.abs(x - r.v[i - 1]) >= mv - 1e-9) alerts.push({ d: D.RATE_MONTHS[i], t: `${R.coName(p.co)} ${T(x > r.v[i - 1] ? "調升 {d} 個百分點至 {v}%" : "調降 {d} 個百分點至 {v}%", { d: Math.abs(x - r.v[i - 1]).toFixed(2), v: x.toFixed(2) })}`, up: x > r.v[i - 1], p: p.id }); }); const last = r.v[r.v.length - 1]; if (last >= th && p.co !== "cardif") alerts.push({ d: "2026-10", t: `${R.coName(p.co)} ${T("目前 {v}%，高於門檻 {th}%", { v: last.toFixed(2), th: th.toFixed(2) })}`, lvl: true, p: p.id }); });
    alerts.sort((a, b) => (a.d < b.d ? 1 : -1));
    v.innerHTML = `<div class="ph"><div><div class="eyebrow">${T("F・宣告利率與投資標的監控")}</div><h1>${T("利率與投資標的")}</h1><p>${T("每月蒐集各公司美元利變商品宣告利率，並追蹤投資型保單連結標的的新增、下架與資產配置，呼應法巴每半年的標的檢視。")}</p></div></div>
      <div class="callout warn small">${T("宣告利率、標的數與撥回率皆為示範用模擬資料。")}</div>
      <div class="grid g-main" style="align-items:start">
        <section class="card"><div class="card-h"><h2>${T("美元利變商品宣告利率趨勢")}</h2><span class="code">F1・%</span></div><div id="rateC"></div>
          <details style="margin-top:10px"><summary class="small">${T("查看數據表")}</summary><div class="tw" style="margin-top:8px"><table class="t"><thead><tr><th>${T("商品")}</th>${D.RATE_MONTHS.map((m) => `<th class="num">${m.slice(5)} ${T("月")}</th>`).join("")}</tr></thead><tbody>${D.RATES.map((r) => { const p = R.prod(r.p); return `<tr class="${p.co === "cardif" ? "self" : ""}"><td>${esc(R.coName(p.co))}</td>${r.v.map((x) => `<td class="num">${x.toFixed(2)}</td>`).join("")}</tr>`; }).join("")}</tbody></table></div></details>
          <div class="interp"><span class="tag-ai">${T("AI 解讀")}</span> 10 月市場最高為安達 4.40%，國泰剛調升至 4.35%；法巴 4.10% 連續 7 個月未調整，與最高利率差距由 0.15 擴大到 0.30 個百分點 [N03] [N07]。</div></section>
        <section class="card"><div class="card-h"><h2>${T("利率異動警示")}</h2><span class="code">F2</span></div>
          <div class="grid g2"><div class="field"><label for="rTh">${T("利率門檻（%）")}</label><input id="rTh" type="number" step="0.05" value="${th}"></div><div class="field"><label for="rMv">${T("單月變動 ≥（百分點）")}</label><input id="rMv" type="number" step="0.05" value="${mv}"></div></div>
          <div class="stack" style="margin-top:10px;gap:6px">${alerts.slice(0, 10).map((a) => `<button class="row small" style="border:0;background:none;padding:4px 0;text-align:left;cursor:pointer;flex-wrap:nowrap" data-open-product="${a.p}"><span class="mono muted" style="flex:none">${a.d}</span><span class="${a.lvl ? "" : a.up ? "up" : "down"}">${a.lvl ? "⚑" : a.up ? "▲" : "▼"}</span><span>${esc(a.t)}</span></button>`).join("")}</div>
          <button class="btn sm" id="rRule" style="margin-top:10px">${T("把這個門檻存成通知規則")}</button></section></div>
      <section class="card"><div class="card-h"><h2>${T("投資型保單連結標的")}</h2><span class="code">${T("F3・本季")}</span></div>
        <div class="tw"><table class="t"><thead><tr><th>${T("商品")}</th><th class="num">${T("標的數")}</th><th class="num">${T("新增")}</th><th class="num">${T("下架")}</th><th style="min-width:260px">${T("資產類別配置")}</th></tr></thead><tbody>${D.FUNDS.map((f) => { const p = R.prod(f.p); const keys = Object.keys(f.mix);
          return `<tr class="click ${p.co === "cardif" ? "self" : ""}" data-open-product="${p.id}"><td>${p.co === "cardif" ? "★ " : ""}${esc(R.coName(p.co))}｜${esc(p.name.replace("（示範）", ""))}</td><td class="num">${f.total}</td><td class="num up">+${f.added}</td><td class="num down">−${f.removed}</td>
          <td><span style="display:flex;gap:2px;height:14px">${keys.map((k, i) => (f.mix[k] ? `<span title="${k} ${f.mix[k]}%" style="flex:${f.mix[k]} 1 0;background:var(--s${i + 1});${i === keys.length - 1 ? "border-radius:0 3px 3px 0" : ""}"></span>` : "")).join("")}</span></td></tr>`; }).join("")}</tbody></table></div>
        <div class="legend" style="margin-top:8px">${Object.keys(D.FUNDS[0].mix).map((k, i) => `<span><i class="box" style="background:var(--s${i + 1})"></i>${k}</span>`).join("")}</div>
        <div class="interp"><span class="tag-ai">${T("AI 解讀")}</span> 法巴優選變額年金 4 月檢視新增 18 檔、下架 11 檔，股票型占 46%。台新新品 8 月上市即有 260 檔且前置費用 1%，元大以 ETF 為主（80%）。建議 10 月的半年檢視加入低費率 ETF 標的 [P04] [P19] [P23]。</div></section>
      <section class="card"><div class="card-h"><h2>${T("類全委帳戶撥回率比較")}</h2><span class="code">${T("F4・年化 %")}</span></div><div id="payC"></div><p class="note" style="margin-top:8px">${T("撥回率高不代表報酬高，撥回可能來自本金。比較時需同時看帳戶淨值變化。")}</p></section>`;
    R.lineChart(R.$("#rateC", v), { labels: D.RATE_MONTHS.map((m) => m.slice(5) + " 月"), series, yFmt: (x) => x.toFixed(2), unit: "%", yMin: 4.0, yMax: 4.5, aria: "宣告利率趨勢" });
    R.hbar(R.$("#payC", v), D.FUNDS.filter((f) => f.payout).map((f) => { const p = R.prod(f.p); return { label: R.coName(p.co) + (p.co === "cardif" ? " ★" : ""), value: f.payout, color: p.co === "cardif" ? "var(--self)" : "var(--line-strong)", self: p.co === "cardif", note: p.name, click: () => R.openProduct(p.id) }; }), { unit: "%", max: 7, fmt: (x) => x.toFixed(1) });
    R.$("#rTh", v).onchange = (e) => { R.rateTh = +e.target.value; R.route(); };
    R.$("#rMv", v).onchange = (e) => { R.rateMv = +e.target.value; R.route(); };
    R.$("#rRule", v).onclick = () => { S.rules.push({ id: R.uid(), type: "rate_above", v: th, label: `任一公司美元利變宣告利率 ≥ ${th.toFixed(2)}%`, on: true }); R.save(); R.renderBell(); R.toast(T("已新增通知規則")); };
  };
})();
