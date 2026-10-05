/* views-product.js — C 商品資料庫、商品詳細、D 競品比較、F 利率與標的 */
(function () {
  const R = window.R, D = R.D, esc = R.esc;

  const SPEC = [
    ["min", "最低保費"], ["age", "投保年齡"], ["pay", "繳費年期"], ["term", "保障期間"], ["fees.front", "前置費用"], ["fees.admin", "管理費"], ["fees.surrender", "解約費用"],
    ["declared", "宣告利率（%）"], ["predetermined", "預定利率（%）"], ["guarantee", "保證程度（0–10）"], ["feeIdx", "費用水準指數（0–10）"], ["riders", "附加保障"],
    ["funds", "投資標的數"], ["dividend", "分紅／撥回方式"], ["channel", "通路"], ["segment", "目標客群"], ["cur", "幣別"],
    ["sub", "險種"], ["coverage", "給付項目"], ["deathType", "身故給付型態"], ["minGuar", "最低身故保證"],
  ];
  const med = (a) => { a = a.filter((x) => x != null).sort((x, y) => x - y); if (!a.length) return null; const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
  R.median = med;
  R.SPEC = SPEC;
  const raw = (p, k) => { if (k === "declared") return R.latestRate(p.id); return k.split(".").reduce((o, x) => (o == null ? o : o[x]), p); };
  const val = (p, k) => { const r = S.reviews[p.id] && S.reviews[p.id][k]; if (r && r.v != null) return r.v; const x = raw(p, k); return Array.isArray(x) ? x.join("、") : x; };
  const show = (x) => (x == null || x === "" ? "—" : typeof x === "number" ? (Number.isInteger(x) ? String(x) : x.toFixed(2)) : String(x));
  const conf = (p, k) => { const r = S.reviews[p.id] && S.reviews[p.id][k]; if (r && r.ok) return 1; if (p.auto) return 1; const c = p.conf && p.conf[k.split(".")[0]]; return c == null ? (p.reviewed ? 1 : 0.92) : c; };
  const pending = (p) => SPEC.filter(([k]) => conf(p, k) < 0.7).length;
  R.specVal = val; R.specShow = show;

  // ================= C. PRODUCTS =================
  R.ROUTES.products = (v) => {
    const f = Object.assign({ line: "", co: "", q: "", self: false, low: false, limit: 50 }, R.prodState || {});
    R.prodState = f;
    const sel = new Set(S.cmp);
    v.innerHTML = `<div class="ph"><div><div class="eyebrow">C・競品商品資料庫</div><h1>商品資料庫</h1><p>投資型商品規格由官網條款以規則抽取；上傳的 DM 由 AI 抽取，信心度低的欄位標黃，經人工確認後才算定稿。</p></div>
      <div class="acts"><button class="btn" id="expP">匯出 Excel</button><button class="btn primary" id="upBtn" data-need="edit">上傳 DM／條款（AI 解析）</button></div></div>
      <div class="callout small">投資型商品（${R.allProducts().filter((p) => p.auto).length} 張）取自法巴、國泰、富邦、凱基、台灣人壽官網條款，以規則抽取，標「條款」；條款沒寫的欄位（最低保費、通路、投保年齡）顯示「—」。分紅、房貸壽險、美元利變商品仍是示範用模擬資料，標「模擬」。</div>
      <div class="card" style="padding:12px 16px"><div class="row between"><div class="row">${Object.keys(D.LINES).map((l) => `<button class="chip btnlike ${f.line === l ? "on" : ""}" data-pl="${l}"><span class="sw" style="background:${R.lineColor(l)}"></span>${esc(D.LINES[l].name)}</button>`).join("")}
        <button class="chip btnlike ${f.self ? "on" : ""}" id="pSelf">★ 只看法巴自家（C7）</button><button class="chip btnlike ${f.low ? "on" : ""}" id="pLow">只看待確認欄位</button></div>
        <div class="row"><select id="pCo" aria-label="公司"><option value="">全部公司</option>${D.COMPANIES.map((c) => `<option value="${c.id}" ${f.co === c.id ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select><input id="pQ" type="search" placeholder="搜尋商品" value="${esc(f.q)}"></div></div></div>
      <div class="row between"><span class="small muted" id="pCount"></span><button class="btn primary" id="goCmp">比較所選（${sel.size}）</button></div>
      <div class="tw"><table class="t"><thead><tr><th style="width:36px"><span class="sr">選取</span></th><th>公司</th><th>商品名稱</th><th>戰場</th><th>幣別</th><th>上市／核准</th><th>通路</th><th>狀態</th><th>前置費用</th><th>規格來源</th></tr></thead><tbody id="pBody"></tbody></table></div>
      <div class="row" style="justify-content:center"><button class="btn" id="pMore" hidden>顯示更多</button></div>`;
    const draw = () => {
      const q = f.q.toLowerCase();
      const list = R.allProducts().filter((p) => (!f.line || p.line === f.line) && (!f.co || p.co === f.co) && (!f.self || p.co === "cardif") && (!f.low || pending(p) > 0) && (!q || (p.name + R.coName(p.co)).toLowerCase().includes(q)))
        .sort((a, b) => (a.co === "cardif" ? -1 : 0) - (b.co === "cardif" ? -1 : 0) || a.line.localeCompare(b.line));
      R.$("#pCount", v).textContent = `共 ${list.length} 張商品${list.length > f.limit ? `，先顯示 ${f.limit} 張` : ""}`;
      R.$("#pMore", v).hidden = list.length <= f.limit;
      R.$("#pBody", v).innerHTML = list.slice(0, f.limit).map((p) => { const pn = pending(p); return `<tr class="click ${p.co === "cardif" ? "self" : ""}" data-pid="${p.id}">
        <td><input type="checkbox" aria-label="選取 ${esc(p.name)}" data-sel="${p.id}" ${sel.has(p.id) ? "checked" : ""}></td>
        <td style="white-space:nowrap">${p.co === "cardif" ? "★ " : ""}${esc(R.coName(p.co))}</td><td><b style="font-weight:500">${esc(R.pname(p))}</b> ${p.auto ? `<span class="tag-real">條款</span>` : p.uploaded ? `<span class="tag-ai">上傳解析</span>` : R.simTag(p.real)}</td>
        <td>${R.lineChip(p.line)}${p.sub ? `<div class="note" style="white-space:nowrap">${esc(p.sub)}</div>` : ""}</td><td>${esc(p.cur)}</td><td class="tnum mono small">${esc(p.launch)}</td><td class="small">${esc(p.channel.join("、"))}</td>
        <td>${p.status === "新上市" ? `<span class="chip" style="border-color:var(--s2)">新上市</span>` : `<span class="small">${esc(p.status)}</span>`}</td><td class="small">${esc(val(p, "fees.front"))}</td>
        <td>${p.auto ? `<span class="small muted">條款規則抽取${p.missing && p.missing.length ? `・${p.missing.length} 項未載明` : ""}</span>` : pn ? `<span class="chip" style="background:var(--warn-soft)">${pn} 欄待確認</span>` : `<span class="small" style="color:var(--good-ink)">✓ 已確認</span>`}</td></tr>`; }).join("") || `<tr><td colspan="10"><div class="empty">沒有符合的商品</div></td></tr>`;
      R.$$("tr[data-pid]", v).forEach((tr) => (tr.onclick = (e) => { if (e.target.closest("input")) return; R.openProduct(tr.dataset.pid); }));
      R.$$("[data-sel]", v).forEach((c) => (c.onchange = () => { if (c.checked) { if (sel.size >= 4) { c.checked = false; return R.toast("最多比較 4 張商品"); } sel.add(c.dataset.sel); } else sel.delete(c.dataset.sel); S.cmp = [...sel]; R.save(); R.$("#goCmp", v).textContent = `比較所選（${sel.size}）`; }));
    };
    draw();
    R.$$("[data-pl]", v).forEach((b) => (b.onclick = () => { f.line = f.line === b.dataset.pl ? "" : b.dataset.pl; R.route(); }));
    R.$("#pSelf", v).onclick = () => { f.self = !f.self; R.route(); };
    R.$("#pLow", v).onclick = () => { f.low = !f.low; R.route(); };
    R.$("#pCo", v).onchange = (e) => { f.co = e.target.value; draw(); };
    R.$("#pQ", v).oninput = (e) => { f.q = e.target.value; draw(); };
    R.$("#pMore", v).onclick = () => { f.limit += 100; draw(); };
    R.$("#goCmp", v).onclick = () => { if (sel.size < 2) return R.toast("請至少勾選 2 張商品"); R.go("compare"); };
    R.$("#upBtn", v).onclick = () => uploadDialog();
    R.$("#expP", v).onclick = () => R.exportXLSX("競品商品資料庫.xlsx", [{ name: "商品", rows: [["編號", "公司", "商品", "戰場", ...SPEC.map((s) => s[1]), "資料性質"], ...R.allProducts().map((p) => [p.id, R.coName(p.co), p.name, D.LINES[p.line].name, ...SPEC.map(([k]) => show(val(p, k))), p.auto ? "官網條款（規則抽取）" : p.real ? "部分公開" : "模擬"])] }]);
  };

  // ---------- product detail ----------
  R.openProduct = (id) => {
    const p = R.prod(id); if (!p) return;
    const rel = R.allNews().filter((n) => (n.prods || []).includes(p.id) || (n.co.includes(p.co) && n.lines.includes(p.line))).slice(0, 4)
      .concat(D.REGS.filter((g) => (g.prods || []).includes(p.id)).slice(0, 3).map((g) => ({ id: g.id, d: g.d, t: `法規：${g.t}`, reg: true })));
    const render = (el) => {
      const pn = pending(p);
      el.innerHTML = `
        <div class="row">${R.lineChip(p.line)}${p.sub ? `<span class="chip">${esc(p.sub)}</span>` : ""}<span class="chip">${esc(p.status)}</span><span class="chip">${esc(p.cur)}</span>${p.auto ? `<span class="tag-real">官網條款</span>` : R.simTag(p.real)}${p.co === "cardif" ? `<span class="chip on">法巴自家商品（比較基準）</span>` : ""}</div>
        <section class="ai-out"><div class="row between"><b>${p.auto ? "一段話總結" : "AI 一段話總結"}</b><button class="btn sm" id="sumBtn">重新產生</button></div><div id="sumOut" class="md" style="margin-top:6px">${R.md(defaultSum(p))}</div></section>
        <section class="stack"><div class="row between"><h3 style="font-size:14px">規格表 <span class="note">${p.auto ? "條款規則抽取・O3 人工覆核" : "C2 AI 抽取・C3 信心度・O3 人工覆核"}</span></h3>${p.auto ? `<span class="note">由條款規則抽取；條款沒寫的欄位不列出</span>` : pn ? `<button class="btn sm" id="okAll" data-need="edit">全部確認無誤</button>` : `<span class="small" style="color:var(--good-ink)">✓ 全部欄位已確認</span>`}</div>
          <div class="tw"><table class="t"><thead><tr><th>欄位</th><th>內容</th><th>${p.auto ? "來源" : "信心度"}</th><th><span class="sr">動作</span></th></tr></thead><tbody>${SPEC.filter(([k]) => !p.auto || show(val(p, k)) !== "—").map(([k, lab]) => { const c = conf(p, k); const r = S.reviews[p.id] && S.reviews[p.id][k];
            return `<tr class="${c < 0.7 ? "lowconf" : ""}"><th scope="row" style="position:static">${esc(lab)}</th><td>${esc(show(val(p, k)))}${r && r.v != null ? ` <span class="note">（${esc(r.u)} 修正）</span>` : ""}</td><td>${r && r.ok ? `<span class="small" style="color:var(--good-ink)">✓ 已確認</span>` : p.auto ? `<span class="small muted">條款</span>` : R.confHTML(c)}</td>
              <td style="white-space:nowrap">${r && r.ok ? "" : `<button class="btn sm ghost" data-ok="${k}" data-need="edit">確認</button>`}<button class="btn sm ghost" data-edit="${k}" data-need="edit">修正</button></td></tr>`; }).join("")}</tbody></table></div>
          <div class="note">${p.auto ? `原始文件：${p.src ? `<a href="${esc(p.src)}" target="_blank" rel="noopener">保險公司官網條款 PDF ↗</a>` : "條款 PDF"}${p.articles ? `・共 ${p.articles} 條` : ""}・資料快照 ${esc(R.REAL.meta.snapshot_at)}` : `原始文件：${p.src ? `<a href="${esc(p.src)}" target="_blank" rel="noopener">公開報導 ↗</a>` : "商品 DM 與條款 PDF（示範版未附原檔）"}・模擬資料`}</div></section>
        <section class="grid g2"><div><h3 style="font-size:14px">${p.auto ? "條款特色（規則整理）" : "賣點"}</h3><ul class="md small">${p.pros.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div><div><h3 style="font-size:14px">${p.auto ? "注意事項" : "弱點"}</h3><ul class="md small">${p.cons.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div></section>
        <section class="stack"><h3 style="font-size:14px">版本紀錄 <span class="note">C5</span></h3>${p.versions.length ? `<div class="tl">${p.versions.slice().reverse().map((x) => `<div class="tl-i" style="cursor:default"><span class="d">${esc(x.d)}</span><span class="m" style="background:${R.lineColor(p.line)}"></span><span class="tx">${esc(x.c)}</span></div>`).join("")}</div>` : `<div class="note">尚無異動紀錄</div>`}</section>
        ${rel.length ? `<section class="stack"><h3 style="font-size:14px">相關情報</h3>${rel.map((n) => `<button class="btn ghost" style="justify-content:flex-start;text-align:left;white-space:normal" ${n.reg ? `data-go="regs"` : `data-open-news="${n.id}"`}><span class="mono small muted">${esc(n.d)}</span> ${esc(n.t)}</button>`).join("")}</section>` : ""}
        <section class="row"><button class="btn" id="simBtn">找相似商品（D3）</button><button class="btn" id="addCmp">${S.cmp.includes(p.id) ? "已在比較清單" : "加入競品比較"}</button><button class="btn" id="wBtn">${S.watch.prod.includes(p.id) ? "已追蹤" : "追蹤這張商品"}</button></section>
        ${R.collabBlock(p.id, "商品")}`;
      el.querySelector("#sumBtn").onclick = async () => { const o = el.querySelector("#sumOut"); o.innerHTML = `<span class="thinking">AI 總結中…</span>`;
        try { const r = await R.AI.run({ feature: "C4 商品總結", tier: "quick", prompt: `${R.SYS}\n\n用一段話（80 字內）總結這張商品的賣點與弱點，並指出和法巴同戰場商品相比的關鍵差異。附編號。\n\n${R.ctxProducts([p].concat(R.allProducts().filter((x) => x.co === "cardif" && x.line === p.line && x.id !== p.id)))}`, demo: defaultSum(p), onText: ({ text }) => (o.innerHTML = R.md(text)) });
          o.innerHTML = R.md(r.text) + R.aiMeta(r); } catch (e) { o.innerHTML = `<div class="callout crit">${esc(e.message)}</div>`; } };
      const oa = el.querySelector("#okAll"); if (oa) oa.onclick = () => { SPEC.forEach(([k]) => { const r = ((S.reviews[p.id] = S.reviews[p.id] || {})[k] = S.reviews[p.id][k] || {}); r.ok = true; r.u = R.me().name; }); R.save(); R.audit("人工覆核：全部確認", p.id); render(el); };
      el.querySelectorAll("[data-ok]").forEach((b) => (b.onclick = () => { const r = ((S.reviews[p.id] = S.reviews[p.id] || {})[b.dataset.ok] = S.reviews[p.id][b.dataset.ok] || {}); r.ok = true; r.u = R.me().name; R.save(); R.audit("人工覆核：確認欄位", `${p.id}.${b.dataset.ok}`); render(el); }));
      el.querySelectorAll("[data-edit]").forEach((b) => (b.onclick = () => {
        const k = b.dataset.edit; const td = b.closest("tr").children[1]; const cur = show(val(p, k));
        td.innerHTML = `<div class="row" style="flex-wrap:nowrap"><input type="text" id="ed-${k.replace(".", "-")}" value="${esc(cur === "—" ? "" : cur)}" style="flex:1;min-width:0"><button class="btn sm primary">儲存</button></div>`;
        const inp = td.querySelector("input"); inp.focus();
        td.querySelector("button").onclick = () => { let nv = inp.value.trim(); if (["declared", "predetermined", "guarantee", "feeIdx", "funds"].includes(k) && nv !== "" && !isNaN(+nv)) nv = +nv;
          (S.reviews[p.id] = S.reviews[p.id] || {})[k] = { v: nv, ok: true, u: R.me().name }; R.save(); R.audit("人工覆核：修正欄位", `${p.id}.${k}：${cur} → ${nv}`); R.toast("已修正並標記已確認"); render(el); };
      }));
      el.querySelector("#simBtn").onclick = () => { R.cmpTab = "similar"; R.simBase = p.co === "cardif" ? p.id : (R.allProducts().find((x) => x.co === "cardif" && x.line === p.line) || {}).id; R.closeLayer(); R.go("compare"); };
      el.querySelector("#addCmp").onclick = () => { if (!S.cmp.includes(p.id)) { if (S.cmp.length >= 4) S.cmp.shift(); S.cmp.push(p.id); R.save(); R.toast("已加入競品比較"); } render(el); };
      el.querySelector("#wBtn").onclick = () => { if (!S.watch.prod.includes(p.id)) S.watch.prod.push(p.id); else S.watch.prod = S.watch.prod.filter((x) => x !== p.id); R.save(); render(el); };
      R.bindCollab(el, () => render(el));
    };
    R.openSheet({ title: `${p.co === "cardif" ? "★ " : ""}${esc(R.coName(p.co))}｜${esc(R.pname(p))}`, sub: `<span class="mono">${esc(p.id)}</span>・${p.auto ? "核准" : "上市"} ${esc(p.launch)}${p.channel.length ? "・" + esc(p.channel.join("、")) : ""}`, mount: render });
  };
  const defaultSum = (p) => {
    if (p.auto) {
      const peers = R.allProducts().filter((x) => x.auto && x.co === "cardif" && x.sub === p.sub && x.id !== p.id);
      const cmp = p.co !== "cardif" && peers.length ? `法巴同險種（${p.sub}）前置費用中位數 ${R.fmt(med(peers.map((x) => x.premCharge)), 1)}%、解約費用上限中位數 ${R.fmt(med(peers.map((x) => x.surrMax)), 1)}%，這張是 ${p.fees.front}、${p.fees.surrender}。` : "";
      return `${R.coName(p.co)}「${R.pname(p)}」是${p.sub}（${p.cur}），${p.launch} 核准。條款特色：${p.pros.slice(0, 3).join("、")}；注意：${p.cons[0]} [${p.id}]。${cmp}（依條款規則整理，非 AI 產生）`;
    }
    const self = R.allProducts().find((x) => x.co === "cardif" && x.line === p.line && x.id !== p.id);
    if (p.co === "cardif") return `${p.name}主打${p.pros.slice(0, 2).join("、")}；主要弱點是${p.cons[0]}。是「${D.LINES[p.line].name}」戰場的比較基準 [${p.id}]。`;
    return `${R.coName(p.co)}這張商品的賣點是${p.pros.slice(0, 2).join("、")}，弱點是${p.cons[0]} [${p.id}]。${self ? `和法巴「${R.pname(self)}」相比，最低保費 ${p.min} vs ${self.min}，費用指數 ${p.feeIdx} vs ${self.feeIdx} [${self.id}]。` : ""}`;
  };

  // ---------- C6 upload ----------
  const SAMPLE_DM = `（範例 DM 文字）安心久久美元分紅終身壽險
投保年齡：0 歲至 75 歲
繳費年期：6 年期、10 年期
最低保險金額：美元 5,000 元；最低年繳保費約 USD 1,800
保障期間：終身
預定利率：2.25%
分紅給付方式：增額繳清保險金額、現金給付、儲存生息
附加保障：可附加重大傷病豁免保險費附約
銷售通路：銀行、保險經紀人
本商品分紅部分非保證，過去績效不代表未來。`;
  const DEMO_EXTRACT = { name: "安心久久美元分紅終身壽險", co: "", line: "par", cur: "USD", fields: { min: ["USD 1,800（年繳）", 0.78], age: ["0–75 歲", 0.97], pay: ["6／10 年", 0.95], term: ["終身", 0.98], "fees.front": ["未載明", 0.4], "fees.admin": ["未載明", 0.4], "fees.surrender": ["未載明", 0.35], declared: [null, 0.9], predetermined: [2.25, 0.93], guarantee: [5.5, 0.55], feeIdx: [4.5, 0.45], riders: ["重大傷病豁免保險費附約", 0.88], funds: [null, 0.9], dividend: ["增額繳清／現金給付／儲存生息", 0.94], channel: ["銀行、保險經紀人", 0.9], segment: ["中高齡退休族", 0.6] } };
  const uploadDialog = () => {
    R.openSheet({ title: "上傳 DM／條款，AI 自動解析入庫", modal: true, sub: "C6・支援 PDF、圖片（JPG／PNG）、純文字", body: `
      <div class="drop" id="drop"><div><b>拖曳檔案到這裡</b>，或</div><div class="row" style="justify-content:center;margin-top:8px"><label class="btn" for="upFile">選擇檔案</label><input id="upFile" type="file" accept=".pdf,.txt,.png,.jpg,.jpeg,.webp" hidden><button class="btn" id="useSample">使用範例 DM</button></div><div class="note" style="margin-top:6px">只處理公開文件，請勿上傳含客戶個資的檔案（O5）</div></div>
      <div class="grid g2"><div class="field"><label for="upCo">所屬公司</label><select id="upCo">${D.COMPANIES.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join("")}</select></div><div class="field"><label for="upLine">戰場</label><select id="upLine">${Object.values(D.LINES).map((l) => `<option value="${l.id}">${esc(l.name)}</option>`).join("")}</select></div></div>
      <div class="field"><label for="upText">擷取到的文字（可修改）</label><textarea id="upText" rows="6" placeholder="上傳後顯示擷取文字"></textarea></div>
      <div class="row"><button class="btn primary" id="upGo">AI 抽取規格</button><span class="note" id="upNote"></span></div><div id="upOut"></div>`,
      mount: (el) => {
        let img = null;
        const setText = (t, note) => { el.querySelector("#upText").value = t; el.querySelector("#upNote").textContent = note || ""; };
        const handle = async (file) => {
          if (!file) return; img = null;
          if (/\.pdf$/i.test(file.name)) {
            setText("", "讀取 PDF 中…");
            try { await R.loadScript(R.LIB.pdfw); await R.loadScript(R.LIB.pdf);
              const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise; let t = "";
              for (let i = 1; i <= Math.min(pdf.numPages, 8); i++) { const pg = await pdf.getPage(i); const c = await pg.getTextContent(); t += c.items.map((x) => x.str).join(" ") + "\n"; }
              setText(t.slice(0, 12000), `已擷取 ${Math.min(pdf.numPages, 8)} 頁文字`);
            } catch (e) { setText("", "無法讀取這份 PDF（可能是掃描檔）。請改上傳圖片或貼上文字。"); }
          } else if (/\.(png|jpe?g|webp)$/i.test(file.name)) { img = file; setText(`（圖片：${file.name}，將交給 AI 直接讀圖）`, "圖片已就緒"); }
          else { setText((await file.text()).slice(0, 12000), "已讀取文字檔"); }
        };
        el.querySelector("#upFile").onchange = (e) => handle(e.target.files[0]);
        const dz = el.querySelector("#drop");
        dz.ondragover = (e) => { e.preventDefault(); dz.classList.add("over"); }; dz.ondragleave = () => dz.classList.remove("over");
        dz.ondrop = (e) => { e.preventDefault(); dz.classList.remove("over"); handle(e.dataTransfer.files[0]); };
        el.querySelector("#useSample").onclick = () => { img = null; setText(SAMPLE_DM, "已載入範例 DM"); el.querySelector("#upCo").value = "chubb"; el.querySelector("#upLine").value = "par"; };
        el.querySelector("#upGo").onclick = async () => {
          const text = el.querySelector("#upText").value.trim(); if (!text) return R.toast("請先上傳檔案或使用範例");
          const out = el.querySelector("#upOut"); out.innerHTML = `<span class="thinking">AI 抽取中，約 10–40 秒…</span>`;
          const keys = SPEC.map((s) => s[0]);
          const prompt = `從下列保險商品文件抽取規格。每個欄位回覆 [值, 信心度0到1]；文件沒寫的欄位值用 "未載明" 並給低信心度。數字欄位（declared, predetermined, guarantee, feeIdx, funds）用數字或 null。guarantee 是保證程度 0–10 的估計；feeIdx 是費用水準 0–10 的估計。只回覆 JSON：{"name":"商品名稱","cur":"幣別","line":"inv|par|mort|usd","fields":{${keys.map((k) => `"${k}":[值,信心度]`).join(",")}}}\n\n文件：\n${img ? "（見附圖）" : text}`;
          try {
            const r = await R.AI.run({ feature: "C6 文件解析", json: true, prompt, images: img || undefined, demo: DEMO_EXTRACT });
            const a = r.data || {}; const F = a.fields || {};
            out.innerHTML = `<div class="ai-out"><div class="row between"><b>${esc(a.name || "未命名商品")}</b><span class="note">${Object.values(F).filter((x) => Array.isArray(x) && x[1] < 0.7).length} 欄低信心，請人工確認</span></div>
              <div class="tw" style="margin-top:8px"><table class="t"><thead><tr><th>欄位</th><th>AI 抽取值（可修改）</th><th>信心度</th></tr></thead><tbody>${SPEC.map(([k, lab]) => { const x = Array.isArray(F[k]) ? F[k] : [F[k], 0.5]; return `<tr class="${x[1] < 0.7 ? "lowconf" : ""}"><th scope="row" style="position:static">${esc(lab)}</th><td><input type="text" data-k="${k}" value="${esc(x[0] == null ? "" : x[0])}" style="width:100%"></td><td>${R.confHTML(+x[1] || 0)}</td></tr>`; }).join("")}</tbody></table></div>${R.aiMeta(r)}
              <div class="row" style="margin-top:10px"><button class="btn primary" id="upSave">確認並加入資料庫</button></div></div>`;
            out.querySelector("#upSave").onclick = () => {
              const g = (k) => { const s = out.querySelector(`[data-k="${k}"]`).value.trim(); return ["declared", "predetermined", "guarantee", "feeIdx", "funds"].includes(k) ? (s === "" || isNaN(+s) ? null : +s) : s || "—"; };
              const id = "P" + (90 + S.productsExtra.length);
              const conf0 = {}; SPEC.forEach(([k]) => { const x = F[k]; if (Array.isArray(x)) conf0[k.split(".")[0]] = Math.min(conf0[k.split(".")[0]] ?? 1, +x[1] || 0); });
              const np = { id, co: el.querySelector("#upCo").value, name: a.name || "上傳商品", line: el.querySelector("#upLine").value, cur: a.cur || "—", launch: D.TODAY.slice(0, 7), status: "銷售中", channel: String(g("channel")).split(/[、,／/]/).filter(Boolean),
                min: g("min"), minTwd: 6, age: g("age"), pay: g("pay"), term: g("term"), fees: { front: g("fees.front"), admin: g("fees.admin"), surrender: g("fees.surrender") }, feeIdx: g("feeIdx") ?? 5, guarantee: g("guarantee") ?? 5,
                declared: g("declared"), predetermined: g("predetermined"), riders: g("riders"), funds: g("funds"), dividend: g("dividend"), segment: g("segment"), pros: ["（上傳後待補）"], cons: ["（上傳後待補）"], conf: conf0, reviewed: false, real: false, uploaded: true, versions: [{ d: D.TODAY, c: "上傳 DM 由 AI 解析入庫" }] };
              S.productsExtra.push(np); R.save(); R.audit("上傳文件解析入庫", id); R.closeLayer(); R.toast("已加入商品資料庫，低信心欄位請到詳細頁確認"); R.route();
            };
          } catch (e) { out.innerHTML = `<div class="callout crit">${esc(e.message)}</div>`; }
        };
      } });
  };

  // ================= D. COMPARE =================
  R.cmpTab = "table";
  const simScore = (a, b) => {
    if (a.feat && b.feat) { // 兩張都是條款資料：用條款機制比
      let s = 0; const why = [];
      if (a.line === b.line) s += 30;
      if (a.sub === b.sub) { s += 20; why.push(`同險種（${a.sub}）`); }
      const ca = a.cur.split("／"), cb = b.cur.split("／"), co = ca.filter((x) => cb.includes(x));
      if (co.length) { s += 10; why.push(`幣別重疊（${co.slice(0, 3).join("、")}${co.length > 3 ? "…" : ""}）`); }
      if (a.feat.front != null && b.feat.front != null) { const d = Math.abs(a.feat.front - b.feat.front); s += Math.max(0, 15 - d * 5); if (d <= 0.5) why.push("前置費用相近"); }
      if (a.feat.surr != null && b.feat.surr != null) { const d = Math.abs(a.feat.surr - b.feat.surr); s += Math.max(0, 10 - d * 2); if (d <= 1) why.push("解約費用相近"); }
      const mk = ["dist", "stop", "bonus", "minG", "wd"], same = mk.filter((k) => a.feat[k] === b.feat[k]).length; s += same * 3; if (same === mk.length) why.push("給付機制相同");
      return { s: Math.round(Math.min(100, s)), why };
    }
    let s = 0; const why = [];
    if (a.line === b.line) { s += 40; why.push("同戰場"); }
    if (a.cur.includes("USD") === b.cur.includes("USD")) { s += 10; why.push("幣別相近"); }
    const dm = Math.abs(Math.log((a.minTwd || 1) / (b.minTwd || 1))); s += Math.max(0, 15 - dm * 6); if (dm < 0.7) why.push("保費門檻相近");
    const df = Math.abs((a.feeIdx || 5) - (b.feeIdx || 5)); s += Math.max(0, 15 - df * 4); if (df <= 1) why.push("費用水準相近");
    const dg = Math.abs((a.guarantee || 5) - (b.guarantee || 5)); s += Math.max(0, 10 - dg * 3); if (dg <= 1) why.push("保證程度相近");
    const ch = (a.channel || []).filter((c) => (b.channel || []).includes(c)).length; s += Math.min(10, ch * 5); if (ch) why.push(`通路重疊（${a.channel.filter((c) => b.channel.includes(c)).join("、")}）`);
    return { s: Math.round(Math.min(100, s)), why };
  };
  R.simScore = simScore;
  R.ROUTES.compare = (v) => {
    S.cmp = S.cmp.filter((id) => R.prod(id));
    const items = S.cmp.map(R.prod);
    const tabs = [["table", "並排比較", "D1"], ["report", "AI 比較報告", "D2"], ["similar", "找相似商品", "D3"], ["map", "定位地圖", "D4"], ["swot", "SWOT", "D5"], ["whatif", "如果我們調整", "D6"]];
    v.innerHTML = `<div class="ph"><div><div class="eyebrow">D・競品比較與定位分析</div><h1>競品比較</h1><p>選 2–4 張商品並排比較，差異欄位自動標色；也能找最接近的競品、看市場定位，或模擬調整後的位置。</p></div>
      <div class="acts"><button class="btn" id="cmpX">匯出比較表 Excel</button><button class="btn" id="cmpSave">存成比較表</button></div></div>
      <div class="card" style="padding:12px 16px"><div class="row between"><div class="row" id="cmpChips">${items.map((p) => `<span class="chip ${p.co === "cardif" ? "on" : ""}">${p.co === "cardif" ? "★ " : ""}${esc(R.coName(p.co))}｜${esc(R.pname(p))}<button class="btn sm ghost" style="padding:0 4px" data-rm="${p.id}" aria-label="移除">✕</button></span>`).join("") || `<span class="note">尚未選擇商品</span>`}</div>
        <div class="row"><label class="sr" for="cmpAdd">加入商品</label><select id="cmpAdd"><option value="">＋ 加入商品</option>${Object.values(D.LINES).map((l) => `<optgroup label="${esc(l.name)}">${R.allProducts().filter((p) => p.line === l.id && !S.cmp.includes(p.id)).map((p) => `<option value="${p.id}">${p.co === "cardif" ? "★ " : ""}${esc(R.coName(p.co))}｜${esc(R.pname(p))}</option>`).join("")}</optgroup>`).join("")}</select></div></div></div>
      <div class="tabs" role="tablist">${tabs.map(([k, t, c]) => `<button role="tab" aria-selected="${R.cmpTab === k}" data-tab="${k}">${t} <span class="mono small muted">${c}</span></button>`).join("")}</div>
      <div id="cmpBody"></div>`;
    R.$$("[data-rm]", v).forEach((b) => (b.onclick = () => { S.cmp = S.cmp.filter((x) => x !== b.dataset.rm); R.save(); R.route(); }));
    R.$("#cmpAdd", v).onchange = (e) => { if (!e.target.value) return; if (S.cmp.length >= 4) S.cmp.shift(); S.cmp.push(e.target.value); R.save(); R.route(); };
    R.$$("[data-tab]", v).forEach((b) => (b.onclick = () => { R.cmpTab = b.dataset.tab; R.route(); }));
    const rows = () => [["欄位", ...items.map((p) => `${R.coName(p.co)}｜${p.name}`)], ...SPEC.map(([k, lab]) => [lab, ...items.map((p) => show(val(p, k)))])];
    R.$("#cmpX", v).onclick = () => R.exportXLSX("競品比較表.xlsx", [{ name: "比較", rows: rows() }]);
    R.$("#cmpSave", v).onclick = () => { S.tables.unshift({ id: R.uid(), t: items.map((p) => R.coName(p.co)).join(" vs "), ts: R.now(), ids: S.cmp.slice(), rows: rows() }); R.save(); R.audit("儲存比較表", S.cmp.join(",")); R.toast("已存到報告中心的「我的比較表」"); };
    const body = R.$("#cmpBody", v);
    ({ table: tabTable, report: tabReport, similar: tabSimilar, map: tabMap, swot: tabSwot, whatif: tabWhatif })[R.cmpTab](body, items);
  };
  const tabTable = (el, items) => {
    if (items.length < 2) { el.innerHTML = `<div class="empty">請至少選 2 張商品</div>`; return; }
    const only = R.onlyDiff;
    const rowsH = SPEC.map(([k, lab]) => { const vals = items.map((p) => show(val(p, k))); const diff = new Set(vals).size > 1; if (only && !diff) return "";
      return `<tr><th scope="row">${esc(lab)}</th>${items.map((p, i) => `<td class="${diff ? "diff" : ""} ${conf(p, k) < 0.7 ? "" : ""}">${esc(vals[i])}${conf(p, k) < 0.7 ? ` <span class="note" title="AI 抽取信心度低，尚待確認">⚠ 待確認</span>` : ""}</td>`).join("")}</tr>`; }).join("");
    el.innerHTML = `<div class="row between"><label class="row small"><input type="checkbox" id="onlyDiff" ${only ? "checked" : ""}> 只顯示差異欄位</label><span class="note"><span class="chip" style="background:var(--warn-soft)">黃底</span> 代表各商品數值不同</span></div>
      <div class="tw cmp" style="margin-top:8px"><table class="t"><thead><tr><th scope="col">欄位</th>${items.map((p) => `<th scope="col" style="white-space:normal;min-width:160px">${p.co === "cardif" ? "★ " : ""}${esc(R.coName(p.co))}<div style="font-weight:400;color:var(--ink)">${esc(R.pname(p))}</div><button class="btn sm ghost" data-open-product="${p.id}" style="padding:0">詳細 →</button></th>`).join("")}</tr></thead>
      <tbody><tr><th scope="row">戰場</th>${items.map((p) => `<td>${R.lineChip(p.line)}</td>`).join("")}</tr>${rowsH}<tr><th scope="row">賣點</th>${items.map((p) => `<td class="small">${p.pros.map(esc).join("<br>")}</td>`).join("")}</tr><tr><th scope="row">弱點</th>${items.map((p) => `<td class="small">${p.cons.map(esc).join("<br>")}</td>`).join("")}</tr></tbody></table></div>`;
    el.querySelector("#onlyDiff").onchange = (e) => { R.onlyDiff = e.target.checked; tabTable(el, items); };
  };
  const tabReport = (el, items) => {
    if (items.length < 2) { el.innerHTML = `<div class="empty">請至少選 2 張商品</div>`; return; }
    el.innerHTML = `<div class="row"><button class="btn primary" id="repGo">產生 AI 比較報告</button><button class="btn" id="repStop" hidden>停止</button><span class="note">內容：優劣勢、價格競爭力、適合客群、銷售話術差異</span></div><div id="repOut" style="margin-top:12px"></div>`;
    let ctl;
    el.querySelector("#repStop").onclick = () => ctl && ctl.abort();
    el.querySelector("#repGo").onclick = async () => {
      const o = el.querySelector("#repOut"); o.innerHTML = `<div class="ai-out"><span class="thinking">AI 撰寫中，約 15–45 秒…</span></div>`; ctl = new AbortController(); el.querySelector("#repStop").hidden = false;
      try { const r = await R.AI.run({ feature: "D2 比較報告", signal: ctl.signal, prompt: `${R.SYS}\n\n比較下列商品，寫一份給商品開發團隊的比較報告（Markdown）：\n## 一句話結論\n## 優劣勢（表格：商品｜優勢｜劣勢）\n## 價格競爭力\n## 適合客群\n## 銀行理專的銷售話術差異\n## 對法巴的建議（3 點）\n全文 400 字內，附商品編號。\n\n${R.ctxProducts(items)}`,
          demo: reportDemo(items), onText: ({ text }) => (o.innerHTML = `<div class="ai-out md">${R.md(text)}</div>`) });
        o.innerHTML = `<div class="ai-out"><div class="md">${R.md(r.text)}</div>${R.aiMeta(r)}</div><div class="row" style="margin-top:8px"><button class="btn" id="repPpt">匯出 PPT</button><button class="btn" id="repMd">匯出 Markdown</button></div>`;
        o.querySelector("#repMd").onclick = () => R.saveFile("競品比較報告.md", r.text, r.text);
        o.querySelector("#repPpt").onclick = () => R.exportPPTX("競品比較報告.pptx", { title: "競品比較報告", sub: items.map((p) => `${R.coName(p.co)} ${p.name}`).join("｜"), slides: mdToSlides(r.text).concat([{ title: "規格對照", table: [["欄位", ...items.map((p) => R.coName(p.co))], ...SPEC.slice(0, 10).map(([k, lab]) => [lab, ...items.map((p) => show(val(p, k)))])] }]) });
        R.audit("AI 比較報告", S.cmp.join(","));
      } catch (e) { o.innerHTML = e.code === "cancelled" ? `<div class="ai-out md">${R.md(e.text || "")}<div class="note">已停止</div></div>` : `<div class="callout crit">${esc(e.message)}</div>`; }
      el.querySelector("#repStop").hidden = true;
    };
  };
  const mdToSlides = (md) => { const out = []; let cur = null; md.split("\n").forEach((l) => { const h = l.match(/^#{1,3}\s+(.*)/); if (h) { cur = { title: h[1], bullets: [] }; out.push(cur); } else if (l.trim() && !/^\|?\s*-{2,}/.test(l)) { if (!cur) { cur = { title: "摘要", bullets: [] }; out.push(cur); } cur.bullets.push(l.replace(/^\s*[-*\d.)、]+\s*/, "").replace(/\*\*/g, "").replace(/\|/g, "  ").trim()); } }); return out.filter((s) => s.bullets.length).slice(0, 8); };
  R.mdToSlides = mdToSlides;
  const reportDemo = (items) => {
    const self = items.find((p) => p.co === "cardif"); const others = items.filter((p) => p !== self);
    const tbl = `| 商品 | 優勢 | 劣勢 |\n|---|---|---|\n` + items.map((p) => `| ${R.coName(p.co)} [${p.id}] | ${p.pros[0]} | ${p.cons[0]} |`).join("\n");
    const cheapest = items.slice().sort((a, b) => a.minTwd - b.minTwd)[0];
    return `## 一句話結論\n${self ? `法巴「${R.pname(self)}」[${self.id}] 在${self.pros[0]}有優勢，但${others.map((p) => R.coName(p.co)).join("、")}在${others.map((p) => p.pros[0]).slice(0, 2).join("、")}上更有吸引力。` : `這幾張商品的定位接近，差異在費用與門檻。`}\n\n## 優劣勢\n${tbl}\n\n## 價格競爭力\n最低保費門檻以${R.coName(cheapest.co)}最低（${cheapest.min}）[${cheapest.id}]；費用水準指數：${items.map((p) => `${R.coName(p.co)} ${p.feeIdx}`).join("、")}。\n\n## 適合客群\n${items.map((p) => `- ${R.coName(p.co)}：${p.segment} [${p.id}]`).join("\n")}\n\n## 銀行理專的銷售話術差異\n${items.map((p) => `- ${R.coName(p.co)}：「${p.pros[0]}」`).join("\n")}\n\n## 對法巴的建議\n1. 評估降低最低保費門檻，縮小與${R.coName(cheapest.co)}的差距。\n2. 把附約或健康管理服務做成差異化賣點。\n3. 提供理專一頁式比較素材，強調分紅透明度與公司穩健經營。`;
  };
  const tabSimilar = (el) => {
    const selfs = R.allProducts().filter((p) => p.co === "cardif");
    const base = R.prod(R.simBase) || selfs[0]; R.simBase = base.id;
    const ranked = R.allProducts().filter((p) => p.co !== "cardif").map((p) => ({ p, ...simScore(base, p) })).sort((a, b) => b.s - a.s).slice(0, 8);
    el.innerHTML = `<div class="row"><label for="simSel" class="small">選一張法巴商品：</label><select id="simSel">${selfs.map((p) => `<option value="${p.id}" ${p.id === base.id ? "selected" : ""}>★ ${esc(R.pname(p))}</option>`).join("")}</select><span class="note">${base.auto ? "依險種、幣別、前置與解約費用、給付機制（條款）計算相似度" : "依戰場、幣別、保費門檻、費用、保證程度與通路重疊計算相似度"}</span></div>
      <div class="stack" style="margin-top:12px;gap:8px">${ranked.map((r, i) => `<div class="card simrow" style="padding:12px 14px;display:grid;grid-template-columns:28px minmax(0,1fr) 120px auto;gap:12px;align-items:center">
        <span class="mono muted">${i + 1}</span><div style="min-width:0"><b style="font-weight:500">${esc(R.coName(r.p.co))}｜${esc(R.pname(r.p))}</b><div class="row small" style="margin-top:2px">${R.lineChip(r.p.line)}<span class="muted">${esc(r.why.join("・"))}</span></div></div>
        <div><div class="small tnum">相似度 ${r.s}</div><div style="height:6px;background:var(--surface-2);border-radius:3px"><div style="height:6px;width:${r.s}%;background:var(--accent);border-radius:0 3px 3px 0"></div></div></div>
        <div class="row"><button class="btn sm" data-open-product="${r.p.id}">詳細</button><button class="btn sm" data-pair="${r.p.id}">並排比較</button></div></div>`).join("")}</div>`;
    el.querySelector("#simSel").onchange = (e) => { R.simBase = e.target.value; tabSimilar(el); };
    el.querySelectorAll("[data-pair]").forEach((b) => (b.onclick = () => { S.cmp = [base.id, b.dataset.pair]; R.save(); R.cmpTab = "table"; R.route(); }));
  };
  const AX = { premCharge: "前置費用率（%，條款）", surrMax: "解約費用上限（%，條款）", feeIdx: "費用水準指數（模擬）", guarantee: "保證程度（模擬）", minTwd: "最低保費（萬元，模擬）", funds: "投資標的數（模擬）", predetermined: "預定利率（%，模擬）" };
  const tabMap = (el, items) => {
    const st = (R.mapState = R.mapState || { x: "premCharge", y: "surrMax", line: "inv" });
    const pts = R.allProducts().filter((p) => (!st.line || p.line === st.line) && val(p, st.x) != null && val(p, st.y) != null && !isNaN(+val(p, st.x)) && !isNaN(+val(p, st.y)))
      .map((p) => ({ x: +val(p, st.x), y: +val(p, st.y), label: `${R.coName(p.co)}｜${R.pname(p)}`, short: p.auto && !S.cmp.includes(p.id) ? null : p.co === "cardif" ? R.pname(p) || "法巴" : R.coName(p.co), self: p.co === "cardif", hl: S.cmp.includes(p.id) && p.co !== "cardif", id: p.id }));
    el.innerHTML = `<div class="grid g-main" style="align-items:start"><div class="card"><div class="row" style="margin-bottom:8px"><label class="small" for="mx">橫軸</label><select id="mx">${Object.entries(AX).map(([k, t]) => `<option value="${k}" ${st.x === k ? "selected" : ""}>${t}</option>`).join("")}</select><label class="small" for="my">縱軸</label><select id="my">${Object.entries(AX).map(([k, t]) => `<option value="${k}" ${st.y === k ? "selected" : ""}>${t}</option>`).join("")}</select>
      <select id="ml" aria-label="戰場"><option value="">全部戰場</option>${Object.values(D.LINES).map((l) => `<option value="${l.id}" ${st.line === l.id ? "selected" : ""}>${esc(l.name)}</option>`).join("")}</select></div><div id="mapC"></div></div>
      <div class="stack"><div class="card"><h3 style="font-size:14px">怎麼讀這張圖</h3><p class="small ink2" style="margin-top:6px">每個點是一張商品。藍點是法巴，橘點是目前比較清單裡的競品。淡綠色格子是沒有任何商品的「市場空白區」，可能是新商品的機會，也可能是沒有需求，需要搭配客群資料判斷。</p></div>
      <div class="card"><h3 style="font-size:14px">資料說明</h3><p class="small ink2" style="margin-top:6px">前置費用率與解約費用上限取自投資型商品條款（真實資料），很多商品數值相同，點會擠在一起，滑過可看商品。前置費用 55–60% 的是以目標保費計收的定期繳變額壽險，和躉繳商品的費率不能直接比。費用水準指數、保證程度等標「模擬」的軸只有分紅、房貸壽險、美元利變的示範商品。</p></div></div></div>`;
    R.scatter(el.querySelector("#mapC"), pts, { xName: AX[st.x], yName: AX[st.y], empty: !/premCharge|surrMax/.test(st.x + st.y) });
    ["mx", "my", "ml"].forEach((id) => (el.querySelector("#" + id).onchange = () => { st.x = el.querySelector("#mx").value; st.y = el.querySelector("#my").value; st.line = el.querySelector("#ml").value; tabMap(el, items); }));
  };
  const tabSwot = (el, items) => {
    const self = items.find((p) => p.co === "cardif") || R.prod("P02"); const comps = items.filter((p) => p.co !== "cardif");
    el.innerHTML = `<div class="row"><span class="small">以 <b>★ ${esc(R.pname(self))}</b> 對比 ${comps.map((p) => esc(R.coName(p.co))).join("、") || "同戰場競品"}</span><button class="btn primary" id="swGo">AI 產生 SWOT</button></div><div id="swOut" style="margin-top:12px"></div>`;
    el.querySelector("#swGo").onclick = async () => {
      const o = el.querySelector("#swOut"); o.innerHTML = `<span class="thinking">AI 分析中…</span>`;
      const ctxN = R.ctxNews(R.allNews().filter((n) => n.lines.includes(self.line)));
      try { const r = await R.AI.run({ feature: "D5 SWOT", json: true, prompt: `${R.SYS}\n\n為法巴商品做 SWOT（相對於競品與市場情報）。每象限 3 點，每點 25 字內並附編號。只回覆 JSON：{"S":[""],"W":[""],"O":[""],"T":[""]}\n\n法巴商品：\n${R.ctxProducts([self])}\n競品：\n${R.ctxProducts(comps.length ? comps : R.allProducts().filter((p) => p.line === self.line && p.co !== "cardif"))}\n情報：\n${ctxN}`,
          demo: swotDemo(self) });
        const s = r.data; const q = (k, t, c) => `<div class="card" style="border-top:3px solid ${c}"><h3 style="font-size:14px">${t}</h3><ul class="md small" style="margin:6px 0 0">${(s[k] || []).map((x) => `<li>${R.inline(String(x))}</li>`).join("")}</ul></div>`;
        o.innerHTML = `<div class="grid g2">${q("S", "優勢 Strengths", "var(--good)")}${q("W", "劣勢 Weaknesses", "var(--crit)")}${q("O", "機會 Opportunities", "var(--s1)")}${q("T", "威脅 Threats", "var(--warn)")}</div>${R.aiMeta(r)}<div class="row" style="margin-top:8px"><button class="btn" id="swPpt">匯出 PPT</button></div>`;
        o.querySelector("#swPpt").onclick = () => R.exportPPTX(`SWOT_${self.name}.pptx`, { title: `SWOT：${self.name}`, sub: "商品情報雷達", slides: [["S", "優勢"], ["W", "劣勢"], ["O", "機會"], ["T", "威脅"]].map(([k, t]) => ({ title: t, bullets: s[k] || [] })) });
      } catch (e) { o.innerHTML = `<div class="callout crit">${esc(e.message)}</div>`; }
    };
  };
  const swotDemo = (p) => (p.auto ? swotAuto(p) : {
    par: { S: ["分紅選擇彈性，含儲存生息 [P02]", "公司穩健經營、不追高佣金 [N20]", "已有銀行通路合作基礎 [N22]"], W: ["最低保費 USD 3,000 高於安聯 [P06]", "分紅實績較短 [N11]", "預定利率未領先 [P02]"], O: ["年金與退休需求大增 [N18]", "IFRS 17 有利分紅商品 [N23]", "分紅透明度可成差異化 [N14]"], T: ["安聯分紅在銀行放量 [N01]", "凱基推第二波分紅 [N10]", "南山以實現率做話術 [N11]"] },
    usd: { S: ["宣告利率穩定 [P05]", "銀行通路覆蓋 [N22]", "外商品牌信任"], W: ["宣告利率 4.10% 低於市場 [N03]", "解約費用期間 6 年較長 [P05]", "附加服務少"], O: ["年金險上半年年增 111.6% [N18]", "富邦利率持平，市場出現分歧 [N04]", "退休族群擴大"], T: ["安達 4.40% [N07]", "國泰調升至 4.35% [N03]", "保誠加碼銀保 [N12]"] },
    mort: { S: ["市占長期前二 [N20]", "與多家銀行房貸流程整合 [P03]", "核保簡便"], W: ["尚無健康、傷害附約 [P03]", "線上投保體驗待加強", "件均保費低"], O: ["房貸壽險市場成長 [N13]", "附約可提高件均保費 [N15]", "銀行 App 數位投保 [N05]"], T: ["台新 App 3 分鐘投保 [N05]", "金控集團內交叉銷售 [N06]", "銷售規範趨嚴 [G6]"] },
    inv: swotAuto(R.allProducts().find((x) => x.auto && x.co === "cardif")),
  }[p.line]);
  const swotAuto = (p) => {
    const peers = R.allProducts().filter((x) => x.auto && x.sub === p.sub && x.co !== "cardif");
    const lowFee = peers.filter((x) => x.premCharge != null && p.premCharge != null && x.premCharge < p.premCharge).length;
    const k = (id) => (R.co(id) || {}).k7191;
    const self7191 = k("cardif"), top = D.COMPANIES.filter((c) => c.k7191 && !c.self).sort((a, b) => b.k7191.growth - a.k7191.growth)[0];
    const regs = D.REGS.filter((g) => (g.prods || []).includes(p.id)).slice(0, 2);
    return {
      S: p.pros.slice(0, 3).map((x) => `${x} [${p.id}]`),
      W: p.cons.slice(0, 2).map((x) => `${x} [${p.id}]`).concat(lowFee ? [`同險種競品有 ${lowFee} 張前置費用比這張低`] : []),
      O: ["法巴獲准辦理財富管理業務 [N19]", "IFRS 17 讓投資型商品資本壓力較小 [N23]"].concat(regs.map((g) => `法規異動：${g.t.slice(0, 18)} [${g.id}]`)).slice(0, 3),
      T: [top ? `${top.name} ${top.k7191.period} 保費收入變動率 +${top.k7191.growth}%，法巴 +${self7191 ? self7191.growth : "—"}%` : "", `同險種競品 ${peers.length} 張`, "銀保通路占比下滑 [N18]"].filter(Boolean),
    };
  };
  const tabWhatif = (el) => {
    const selfs = R.allProducts().filter((p) => p.co === "cardif" && p.feeIdx != null);
    const st = (R.wiState = R.wiState || { id: "P02", minTwd: null, feeIdx: null, guarantee: null });
    const p = R.prod(st.id) && R.prod(st.id).feeIdx != null ? R.prod(st.id) : selfs[0]; const nv = { minTwd: st.minTwd ?? p.minTwd, feeIdx: st.feeIdx ?? p.feeIdx, guarantee: st.guarantee ?? p.guarantee };
    const peers = R.allProducts().filter((x) => x.line === p.line && x.feeIdx != null);
    const rank = (k, v0, asc) => 1 + peers.filter((x) => x.id !== p.id && (asc ? x[k] < v0 : x[k] > v0)).length;
    const r0 = { min: rank("minTwd", p.minTwd, true), fee: rank("feeIdx", p.feeIdx, true), g: rank("guarantee", p.guarantee, false) };
    const r1 = { min: rank("minTwd", nv.minTwd, true), fee: rank("feeIdx", nv.feeIdx, true), g: rank("guarantee", nv.guarantee, false) };
    const near = peers.filter((x) => x.co !== "cardif").map((x) => ({ x, d: Math.hypot(x.feeIdx - nv.feeIdx, x.guarantee - nv.guarantee) })).sort((a, b) => a.d - b.d).slice(0, 3);
    const sl = (k, lab, min, max, step) => `<div class="field"><label for="wi-${k}">${lab}：<b class="tnum">${nv[k]}</b>（原 ${p[k]}）</label><input id="wi-${k}" type="range" min="${min}" max="${max}" step="${step}" value="${nv[k]}"></div>`;
    el.innerHTML = `<div class="grid g-main" style="align-items:start"><div class="card"><div class="row" style="margin-bottom:10px"><label class="small" for="wiP">調整哪張法巴商品</label><select id="wiP">${selfs.map((x) => `<option value="${x.id}" ${x.id === p.id ? "selected" : ""}>★ ${esc(R.pname(x))}</option>`).join("")}</select><button class="btn sm ghost" id="wiReset">還原</button></div>
      <div class="grid g3">${sl("minTwd", "最低保費（萬元）", 1, 300, 1)}${sl("feeIdx", "費用水準指數", 0, 10, 0.5)}${sl("guarantee", "保證程度", 0, 10, 0.5)}</div><div id="wiMap" style="margin-top:12px"></div></div>
      <div class="stack"><div class="card"><h3 style="font-size:14px">${esc(D.LINES[p.line].name)}戰場排名變化（共 ${peers.length} 張）</h3><table class="t" style="margin-top:8px"><thead><tr><th>指標</th><th class="num">調整前</th><th class="num">調整後</th></tr></thead><tbody>
        <tr><td>最低保費（低者佳）</td><td class="num">第 ${r0.min} 名</td><td class="num ${r1.min < r0.min ? "up" : r1.min > r0.min ? "down" : ""}">第 ${r1.min} 名</td></tr>
        <tr><td>費用水準（低者佳）</td><td class="num">第 ${r0.fee} 名</td><td class="num ${r1.fee < r0.fee ? "up" : r1.fee > r0.fee ? "down" : ""}">第 ${r1.fee} 名</td></tr>
        <tr><td>保證程度（高者佳）</td><td class="num">第 ${r0.g} 名</td><td class="num ${r1.g < r0.g ? "up" : r1.g > r0.g ? "down" : ""}">第 ${r1.g} 名</td></tr></tbody></table></div>
      <div class="card"><h3 style="font-size:14px">調整後最接近的對手</h3>${near.map((n) => `<div class="row between small" style="padding:4px 0"><button class="chip btnlike" data-open-product="${n.x.id}">${esc(R.coName(n.x.co))}｜${esc(R.pname(n.x))}</button><span class="tnum muted">距離 ${n.d.toFixed(1)}</span></div>`).join("")}</div>
      <div class="card"><div class="row between"><h3 style="font-size:14px">AI 評估這個調整</h3><button class="btn sm" id="wiAI">評估</button></div><div id="wiOut" class="small ink2" style="margin-top:6px">移動滑桿後按「評估」，AI 會說明調整的利弊與對佣金、資本的可能影響。</div></div></div></div>`;
    const pts = peers.map((x) => ({ x: x.feeIdx, y: x.guarantee, label: `${R.coName(x.co)}｜${R.pname(x)}`, short: x.id === p.id ? "調整前" : R.coName(x.co), self: false, hl: x.id === p.id, id: x.id }))
      .concat([{ x: nv.feeIdx, y: nv.guarantee, label: "調整後（模擬）", short: "調整後", self: true }]);
    R.scatter(el.querySelector("#wiMap"), pts, { xName: "費用水準指數", yName: "保證程度", xMin: 0, xMax: 10, yMin: 0, yMax: 10 });
    el.querySelector("#wiP").onchange = (e) => { R.wiState = { id: e.target.value, minTwd: null, feeIdx: null, guarantee: null }; tabWhatif(el); };
    el.querySelector("#wiReset").onclick = () => { R.wiState = { id: p.id, minTwd: null, feeIdx: null, guarantee: null }; tabWhatif(el); };
    ["minTwd", "feeIdx", "guarantee"].forEach((k) => (el.querySelector("#wi-" + k).onchange = (e) => { st[k] = +e.target.value; tabWhatif(el); }));
    el.querySelector("#wiAI").onclick = async () => { const o = el.querySelector("#wiOut"); o.innerHTML = `<span class="thinking">AI 評估中…</span>`;
      try { const r = await R.AI.run({ feature: "D6 調整模擬", prompt: `${R.SYS}\n\n法巴考慮調整商品 [${p.id}]：最低保費 ${p.minTwd}→${nv.minTwd} 萬元、費用水準 ${p.feeIdx}→${nv.feeIdx}、保證程度 ${p.guarantee}→${nv.guarantee}。排名變化：最低保費第${r0.min}→${r1.min}、費用第${r0.fee}→${r1.fee}、保證第${r0.g}→${r1.g}。請用 4 點（每點 40 字內）評估：競爭力變化、可能的代價（通路佣金、資本／IFRS 17）、最接近的對手、建議。\n\n同戰場商品：\n${R.ctxProducts(peers)}`,
          demo: `- **競爭力**：最低保費排名第 ${r0.min} → 第 ${r1.min} 名，銀行理專比較時更有說服力 [${p.id}]。\n- **代價**：費用下調會壓縮通路佣金空間；保證程度提高會增加 IFRS 17／TW-ICS 下的資本需求 [N23]。\n- **最接近的對手**：${near.map((n) => `${R.coName(n.x.co)} [${n.x.id}]`).join("、")}。\n- **建議**：優先調降門檻、維持保證程度，並以服務（健康管理、分紅透明度）補強差異化。`, onText: ({ text }) => (o.innerHTML = `<div class="md">${R.md(text)}</div>`) });
        o.innerHTML = `<div class="md">${R.md(r.text)}</div>${R.aiMeta(r)}`; } catch (e) { o.innerHTML = `<div class="callout crit">${esc(e.message)}</div>`; } };
  };

  // ================= F. RATES & FUNDS =================
  R.ROUTES.rates = (v) => {
    const th = R.rateTh ?? 4.3, mv = R.rateMv ?? 0.05;
    const series = D.RATES.map((r, i) => { const p = R.prod(r.p); return { name: `${R.coName(p.co)}｜${R.pname(p)}`, short: R.coName(p.co), values: r.v, color: `var(--s${i + 1})`, strong: p.co === "cardif" }; });
    const alerts = [];
    D.RATES.forEach((r) => { const p = R.prod(r.p); r.v.forEach((x, i) => { if (i && Math.abs(x - r.v[i - 1]) >= mv - 1e-9) alerts.push({ d: D.RATE_MONTHS[i], t: `${R.coName(p.co)} ${x > r.v[i - 1] ? "調升" : "調降"} ${Math.abs(x - r.v[i - 1]).toFixed(2)} 個百分點至 ${x.toFixed(2)}%`, up: x > r.v[i - 1], p: p.id }); }); const last = r.v[r.v.length - 1]; if (last >= th && p.co !== "cardif") alerts.push({ d: "2026-10", t: `${R.coName(p.co)} 目前 ${last.toFixed(2)}%，高於門檻 ${th.toFixed(2)}%`, lvl: true, p: p.id }); });
    alerts.sort((a, b) => (a.d < b.d ? 1 : -1));
    const mech = D.COMPANIES.map((c) => { const ps = R.allProducts().filter((p) => p.auto && p.co === c.id); return { co: c.id, self: c.self, n: ps.length, free: ps.filter((p) => p.premCharge === 0).length, dist: ps.filter((p) => p.feat.dist).length, stop: ps.filter((p) => p.feat.stop).length, bonus: ps.filter((p) => p.feat.bonus).length, front: med(ps.map((p) => p.premCharge)), surr: med(ps.map((p) => p.surrMax)) }; }).filter((m) => m.n).sort((a, b) => (b.self ? 1 : 0) - (a.self ? 1 : 0) || b.n - a.n);
    const me0 = mech.find((m) => m.self), freeTop = mech.slice().sort((a, b) => b.free / b.n - a.free / a.n)[0];
    const mechText = me0 ? `法巴 ${me0.n} 張投資型商品中 ${me0.free} 張條款載明免收前置費用（${Math.round((me0.free / me0.n) * 100)}%），${me0.dist} 張有提解／撥回機制；免收前置費用比例最高的是${R.coName(freeTop.co)}（${Math.round((freeTop.free / freeTop.n) * 100)}%）。` : "";
    v.innerHTML = `<div class="ph"><div><div class="eyebrow">F・宣告利率與投資型機制</div><h1>利率與投資型機制</h1><p>美元利變商品宣告利率趨勢，以及各公司投資型商品條款的費用與給付機制。</p></div></div>
      <div class="callout warn small">宣告利率是示範用模擬資料。投資型商品的費用與機制取自各公司官網條款（真實資料）。</div>
      <div class="grid g-main" style="align-items:start">
        <section class="card"><div class="card-h"><h2>美元利變商品宣告利率趨勢</h2><span class="code">F1・%</span></div><div id="rateC"></div>
          <details style="margin-top:10px"><summary class="small">查看數據表</summary><div class="tw" style="margin-top:8px"><table class="t"><thead><tr><th>商品</th>${D.RATE_MONTHS.map((m) => `<th class="num">${m.slice(5)} 月</th>`).join("")}</tr></thead><tbody>${D.RATES.map((r) => { const p = R.prod(r.p); return `<tr class="${p.co === "cardif" ? "self" : ""}"><td>${esc(R.coName(p.co))}</td>${r.v.map((x) => `<td class="num">${x.toFixed(2)}</td>`).join("")}</tr>`; }).join("")}</tbody></table></div></details>
          <div class="interp"><span class="tag-ai">AI 解讀</span> 10 月市場最高為安達 4.40%，國泰剛調升至 4.35%；法巴 4.10% 連續 7 個月未調整，與最高利率差距由 0.15 擴大到 0.30 個百分點 [N03] [N07]。</div></section>
        <section class="card"><div class="card-h"><h2>利率異動警示</h2><span class="code">F2</span></div>
          <div class="grid g2"><div class="field"><label for="rTh">利率門檻（%）</label><input id="rTh" type="number" step="0.05" value="${th}"></div><div class="field"><label for="rMv">單月變動 ≥（百分點）</label><input id="rMv" type="number" step="0.05" value="${mv}"></div></div>
          <div class="stack" style="margin-top:10px;gap:6px">${alerts.slice(0, 10).map((a) => `<button class="row small" style="border:0;background:none;padding:4px 0;text-align:left;cursor:pointer;flex-wrap:nowrap" data-open-product="${a.p}"><span class="mono muted" style="flex:none">${a.d}</span><span class="${a.lvl ? "" : a.up ? "up" : "down"}">${a.lvl ? "⚑" : a.up ? "▲" : "▼"}</span><span>${esc(a.t)}</span></button>`).join("")}</div>
          <button class="btn sm" id="rRule" style="margin-top:10px">把這個門檻存成通知規則</button></section></div>
      <section class="card"><div class="card-h"><h2>投資型商品條款機制（各公司）</h2><span class="code">F3・官網條款</span></div>
        <div class="tw"><table class="t"><thead><tr><th>公司</th><th class="num">商品數</th><th class="num">免收前置費用</th><th class="num">提解／撥回</th><th class="num">停利機制</th><th class="num">加值給付</th><th class="num">前置費用中位數</th><th class="num">解約費用上限中位數</th></tr></thead><tbody>${mech.map((m) => `<tr class="click ${m.self ? "self" : ""}" data-mco="${m.co}"><td>${m.self ? "★ " : ""}${esc(R.coName(m.co))}</td><td class="num">${m.n}</td><td class="num">${m.free}</td><td class="num">${m.dist}</td><td class="num">${m.stop}</td><td class="num">${m.bonus}</td><td class="num">${m.front == null ? "—" : R.fmt(m.front, 1) + "%"}</td><td class="num">${m.surr == null ? "—" : R.fmt(m.surr, 1) + "%"}</td></tr>`).join("")}</tbody></table></div>
        <div class="interp"><span class="tag-real">規則整理</span> ${esc(mechText)}</div>
        <p class="note" style="margin-top:6px">點公司可看該公司的商品清單。投資標的清單（標的數、新增與下架、撥回率）還沒有接上真實資料。</p></section>
      <section class="card"><div class="card-h"><h2>前置費用率中位數（%）</h2><span class="code">F4・官網條款</span></div><div id="payC"></div><p class="note" style="margin-top:8px">只計條款有寫前置費用率的商品。費用低不代表總成本低，還要看保單管理費與標的費用。</p></section>`;
    R.lineChart(R.$("#rateC", v), { labels: D.RATE_MONTHS.map((m) => m.slice(5) + " 月"), series, yFmt: (x) => x.toFixed(2), unit: "%", yMin: 4.0, yMax: 4.5, aria: "宣告利率趨勢" });
    R.hbar(R.$("#payC", v), mech.filter((m) => m.front != null).sort((a, b) => a.front - b.front).map((m) => ({ label: R.coName(m.co) + (m.self ? " ★" : ""), value: m.front, color: m.self ? "var(--self)" : "var(--line-strong)", self: m.self, note: `${m.n} 張商品`, click: () => R.openCompany(m.co) })), { unit: "%", fmt: (x) => x.toFixed(1) });
    R.$$("[data-mco]", v).forEach((tr) => (tr.onclick = () => { R.prodState = Object.assign({}, R.prodState || {}, { co: tr.dataset.mco, line: "inv", limit: 50 }); R.go("products"); }));
    R.$("#rTh", v).onchange = (e) => { R.rateTh = +e.target.value; R.route(); };
    R.$("#rMv", v).onchange = (e) => { R.rateMv = +e.target.value; R.route(); };
    R.$("#rRule", v).onclick = () => { S.rules.push({ id: R.uid(), type: "rate_above", v: th, label: `任一公司美元利變宣告利率 ≥ ${th.toFixed(2)}%`, on: true }); R.save(); R.renderBell(); R.toast("已新增通知規則"); };
  };
})();
