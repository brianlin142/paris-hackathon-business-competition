/* js/workbench.js — 相似商品工作台（F72）：比較表欄頭「尋找相似商品」打開的浮動視窗。
 *   R.openWorkbench({ kind:"insurance"|"funds", base 基準編號, text? })
 *   左邊：打字說需求（agent 讀條款判斷，skill similar）＋勾選要跟基準相同的屬性（照比較表分組，只列這張商品有資料的；程式篩，馬上有結果）；兩個可以只用一個，也可以一起用（先勾選縮小範圍，agent 在範圍內找）。
 *   右邊：符合的商品，可以取消勾選；基準固定在第一張，含基準最多 10 張。agent 挑的點開看理由，點「條款原文」連結開 PDF 到那一頁。
 *   「建立比較表」：打了字還沒找過時，先找再直接建表。這次的條件與 agent 讀條款比出來的欄位存在瀏覽器（radar-compare-wb-v1，最近 20 次），
 *   網址帶 wb=<編號>；R.workbenchSaved(id) 給 js/compare.js 把那些欄位加進比較表（CompareCore.withExtra）。
 *   資料只經 window.API：compareCatalog、similarAttrs、similarSame、agent。 */
(function () {
  const R = window.R, API = window.API, esc = R.esc, t = (s, v) => window.I18N.t(s, v);
  const KEY = "radar-compare-wb-v1", KEEP = 20, MAX = window.CompareCore.MAX;
  const read = () => { try { const x = JSON.parse(localStorage.getItem(KEY) || "[]"); return Array.isArray(x) ? x : []; } catch (e) { return []; } };
  R.workbenchSaved = (id) => read().find((x) => x && x.id === id) || null;
  const save = (rec) => { let list = [rec].concat(read()).slice(0, KEEP); for (;;) { try { localStorage.setItem(KEY, JSON.stringify(list)); return true; } catch (e) { if (list.length <= 1) { R.toast(t("瀏覽器儲存空間不足")); return false; } list = list.slice(0, Math.floor(list.length / 2)); } } };

  const I = {
    caret: `<svg class="cx-caret" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M4.5 2.5 8 6l-3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  };
  const AI_ERR = { unauthorized: "AI 還沒連上", no_key: "AI 還沒連上", rate_limited: "AI 請求太頻繁或已達用量上限，請稍後再試。", bad_request: "AI 看不懂這個需求，換個說法試試" };

  R.openWorkbench = async ({ kind = "insurance", base, text = "" }) => {
    const funds = kind === "funds";
    let cat, attrs;
    try { [cat, attrs] = await Promise.all([API.compareCatalog().then((r) => r.data), API.similarAttrs({ kind, base }).then((r) => r.data)]); }
    catch (e) { R.toast(e.message || String(e)); return; }
    const list = funds ? cat.funds.map((f) => ({ id: f.id, name: f.name, company_name: f.type_name })) : cat.products;
    const byId = new Map(list.map((p) => [p.id, p])), b = byId.get(base);
    if (!b) return;
    // same 勾選；need 目前打的字；hit 右邊的清單 { key, ids, total, text, ai }；sel 勾起來的商品；busy 正在跑的 agent
    const S = { same: new Set(), need: text, hit: null, sel: new Set(), open: new Set(), busy: null, err: null, step: "" };
    const keyOf = () => JSON.stringify([[...S.same].sort(), S.need.trim()]);
    const fresh = () => S.hit && S.hit.key === keyOf();

    const attrHTML = (a) => { const v = a.value.split("、").map(R.cellText).join(window.I18N.lang === "en" ? ", " : "、"); return `<button type="button" class="wb-at" data-at="${a.key}" aria-pressed="false" title="${esc(v)}"><i aria-hidden="true"></i><b>${esc(t(a.label))}</b><span data-i18n-skip>${esc(v)}</span></button>`; };
    const groups = [];   // 照比較表的分組；這張商品沒有資料的屬性不列
    for (const a of attrs.filter((x) => x.available)) { const g = groups[groups.length - 1]; if (g && g.label === a.group) g.list.push(a); else groups.push({ label: a.group, list: [a] }); }
    const groupHTML = (g) => `<div class="wb-ats" role="group" aria-label="${esc(t(g.label || "要相同的屬性"))}">${g.label ? `<h3>${esc(t(g.label))}</h3>` : ""}${g.list.map(attrHTML).join("")}</div>`;
    R.openSheet({ modal: true, cls: "wb", title: `${t(funds ? "尋找相似標的" : "尋找相似商品")}<span class="wb-base" data-i18n-skip>${esc(b.name)}</span>`,
      body: `<div class="wb-l">
          <form class="wb-ask" id="wbF"><textarea id="wbT" rows="3" maxlength="1000" aria-label="${t("說說你覺得什麼叫相似")}" placeholder="${t(funds ? "例如：波動小、費用低的美元標的" : "例如：身故時保證拿回所繳保費、停效寬限期比較長的")}">${esc(text)}</textarea>
            <button class="btn" type="submit" id="wbGo">${t("尋找")}</button></form>
          ${groups.map(groupHTML).join("")}</div>
        <div class="wb-r"><div class="wb-rh" id="wbH"></div><div class="wb-list" id="wbL"></div>
          <div class="wb-ft"><button class="btn primary lg" type="button" id="wbB">${t("建立比較表")}</button></div></div>`,
      mount: (el) => {
        const $ = (q) => el.querySelector(q), alive = () => el.isConnected;
        const row = (id, o = {}) => {
          const p = byId.get(id) || { id, name: id, company_name: "" }, on = o.base || S.sel.has(id), full = !on && S.sel.size >= MAX - 1, pick = S.hit && S.hit.ai && S.hit.ai.picks.find((x) => x.id === id), open = S.open.has(id);
          return `<div class="wb-row ${o.base ? "base" : ""} ${on ? "on" : ""}"><label><input type="checkbox" data-id="${esc(id)}" ${on ? "checked" : ""} ${o.base || full ? "disabled" : ""}><b>${esc(t(p.company_name))}</b><span data-i18n-skip title="${esc(p.name)}">${esc(p.name)}</span></label>
            ${pick ? `<button type="button" class="wb-why" data-why="${esc(id)}" aria-expanded="${open}" aria-label="${t("為什麼相似")}">${I.caret}</button>` : ""}
            ${pick && open ? `<div class="wb-x" data-i18n-skip><p>${esc(pick.reason)}${pick.number_unverified ? `<span class="cx-tag">${t("數字未查證")}</span>` : ""}</p>${pick.quote ? `<button type="button" class="linklike cx-src-a" data-q="${esc(id)}">${t("條款原文")}</button>` : ""}</div>` : ""}</div>`;
        };
        const draw = () => {
          if (!alive()) return;
          const h = fresh() ? S.hit : null, typed = !!S.need.trim();
          el.querySelectorAll("[data-at]").forEach((x) => x.setAttribute("aria-pressed", String(S.same.has(x.dataset.at))));
          $("#wbGo").disabled = !typed || !!S.busy || !!(h && h.ai);
          $("#wbH").innerHTML = `<span class="tnum">${t("已選 {n}／{m}", { n: h ? S.sel.size + 1 : 1, m: MAX })}</span>${h ? `<span class="tnum">${t("符合 {n}", { n: h.total })}</span>` : ""}`;
          const L = $("#wbL"), top = L.scrollTop;
          L.innerHTML = row(base, { base: true }) + (S.busy ? `<div class="wb-msg"><span class="thinking">${esc(S.step || t("AI 讀條款中…"))}</span></div>`
            : S.err ? `<div class="wb-msg">${esc(t(S.err.text))}${S.err.login ? `<button class="btn" type="button" id="wbLogin">${t("連上 AI")}</button>` : `<button class="btn" type="button" id="wbRetry">${t("再試一次")}</button>`}</div>`
            : h && h.ids.length ? h.ids.map((id) => row(id)).join("") : h ? `<div class="wb-msg">${t("沒有符合的商品")}</div>` : "");
          L.scrollTop = top;
          const can = S.busy ? false : typed && !h ? true : !!(h && S.sel.size);
          $("#wbB").disabled = !can;
          L.querySelectorAll("input[data-id]:not([disabled])").forEach((x) => (x.onchange = () => { if (x.checked) S.sel.add(x.dataset.id); else S.sel.delete(x.dataset.id); draw(); }));
          L.querySelectorAll("[data-why]").forEach((x) => (x.onclick = () => { const id = x.dataset.why; S.open.has(id) ? S.open.delete(id) : S.open.add(id); draw(); }));
          L.querySelectorAll("[data-q]").forEach((x) => (x.onclick = () => { const k = S.hit.ai.picks.find((y) => y.id === x.dataset.q), p = byId.get(k.id); R.openClausePdf({ pid: k.id, doc: "clause", page: k.page, url: p.src ? `${p.src.replace(/#.*$/, "")}#page=${k.page}` : "", name: `${t("條款")}｜${p.name}`, find: k.quote, want: k.reason }); }));
          const lg = L.querySelector("#wbLogin"); if (lg) lg.onclick = () => { R.closeLayer(); R.aiSheet(); };
          const rt = L.querySelector("#wbRetry"); if (rt) rt.onclick = () => find();
        };

        // 只有勾選：程式馬上算；打了字就等使用者按「尋找」
        const stop = () => { if (S.busy) { S.busy.abort(); S.busy = null; } };
        const recalc = async () => {
          stop(); S.err = null; S.open.clear();
          const key = keyOf();
          if (S.need.trim() || !S.same.size) { if (!fresh()) { S.hit = null; S.sel.clear(); } return draw(); }
          try {
            const r = (await API.similarSame({ kind, base, same: [...S.same] })).data;
            if (keyOf() !== key) return;   // 又改了條件
            S.hit = { key, ids: r.ids, total: r.total, text: r.text, ai: null }; S.sel = new Set(r.picked);
          } catch (e) { S.err = { text: e.message || "這一步沒做成，請再說一次" }; }
          draw();
        };
        // 打了字：agent 在勾選後的範圍裡讀條款找。回傳有沒有找到
        const find = async () => {
          stop(); S.err = null; S.open.clear(); S.hit = null; S.sel.clear();
          if (window.R.AI && R.AI.checked && !R.AI.live) { S.err = { text: "AI 還沒連上", login: true }; draw(); return false; }
          const key = keyOf(), ac = (S.busy = new AbortController()), same = [...S.same]; S.step = ""; draw();
          let fin = null, bad = null;
          try {
            await API.agent({ skill: "similar", input: { kind, base, same, text: S.need.trim(), lang: window.I18N.lang === "en" ? "en" : "zh" }, model: R.AI && R.AI.model ? R.AI.model() : undefined }, { accessCode: R.AI && R.AI.code ? R.AI.code() : "", signal: ac.signal, onEvent: (ev) => {
              if (!alive()) return ac.abort();   // 關掉工作台
              if (ev.type === "final") fin = ev; else if (ev.type === "error") bad = ev.error;
              else if (ev.type === "step") { S.step = stepText(ev); draw(); }
            } });
          } catch (e) { bad = e.code || "upstream_error"; }
          if (ac.signal.aborted || !alive()) return false;
          S.busy = null;
          const r = fin && fin.result;
          if (!r || r.failed) { S.err = { text: AI_ERR[bad] || "AI 這次沒有找出來", login: bad === "unauthorized" || bad === "no_key" }; draw(); return false; }
          const text1 = same.length ? attrs.filter((a) => same.includes(a.key)).map((a) => `同${a.label}`).join("、") : "";
          S.hit = { key, ids: r.picks.map((x) => x.id), total: r.picks.length, text: [text1, `「${S.need.trim()}」`].filter(Boolean).join("；"), ai: r };
          S.sel = new Set(S.hit.ids); draw();
          return S.hit.ids.length > 0;
        };
        const stepText = (ev) => {
          const a = ev.args || {}, n = a.id && byId.get(a.id) ? byId.get(a.id).name : "";
          if (ev.tool === "search_clauses") return t("搜尋條款：{w}", { w: (a.terms || []).map((x) => String(x).split("|")[0]).join("、") });
          if (ev.tool === "read_clause") return t("讀條款：{w}", { w: n });
          return t("AI 讀條款中…");
        };
        const build = () => {
          const ids = [base].concat(S.hit.ids.filter((id) => S.sel.has(id))), id = R.uid();
          const ok = save({ id, kind, base, same: [...S.same], need: S.need.trim(), text: S.hit.text, rows: S.hit.ai ? S.hit.ai.rows : [], u: Date.now() });
          R.closeLayer();
          R.compareCtl.open(ids, { tab: funds ? "funds" : "ins", wb: ok ? id : null });
        };

        const T = $("#wbT");
        T.oninput = () => { S.need = T.value; recalc(); };
        T.onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (S.need.trim() && !S.busy && !fresh()) find(); } };
        $("#wbF").onsubmit = (e) => { e.preventDefault(); if (S.need.trim()) find(); };
        el.querySelectorAll("[data-at]").forEach((x) => (x.onclick = () => { const k = x.dataset.at; S.same.has(k) ? S.same.delete(k) : S.same.add(k); recalc(); }));
        $("#wbB").onclick = async () => { if (fresh() ? S.sel.size : await find()) build(); };
        draw(); setTimeout(() => T.focus(), 0);
      } });
  };
})();
