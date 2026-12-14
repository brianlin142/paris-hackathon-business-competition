/* boot.js — 啟動、頂部工具列 */
(function () {
  const T = (s, vars) => window.I18N.t(s, vars); // 介面文字翻譯（js/i18n.js）；這個檔案的 t 常被當區域變數，所以用 T
  const R = window.R, esc = R.esc;
  // 右上角兩個下拉面板（通知、帳戶選單）互斥：打開其中一個時，關掉另一個、收起 mega menu 與搜尋框
  const userPop = document.getElementById("userPop"), userBtn = document.getElementById("userBtn");
  const bellPop = document.getElementById("bellPop"), bellBtn = document.getElementById("bellBtn");
  const closeUser = () => { userPop.hidden = true; userBtn.setAttribute("aria-expanded", "false"); };
  const closeBell = () => { bellPop.hidden = true; bellBtn.setAttribute("aria-expanded", "false"); };
  R.closeUserMenu = closeUser;
  userBtn.onclick = (e) => {
    e.stopPropagation();
    const open = userPop.hidden;
    closeBell(); R.closeMenus(); closeSearch();
    userPop.hidden = !open; userBtn.setAttribute("aria-expanded", String(open));
  };
  bellBtn.setAttribute("aria-haspopup", "true"); bellBtn.setAttribute("aria-expanded", "false");
  bellBtn.onclick = (e) => {
    e.stopPropagation();
    const open = bellPop.hidden;
    closeUser(); R.closeMenus(); closeSearch();
    if (open) R.renderBell();
    bellPop.hidden = !open; bellBtn.setAttribute("aria-expanded", String(open));
  };
  // 手機：漢堡按鈕展開主選單
  document.getElementById("menuBtn").onclick = (e) => {
    e.stopPropagation();
    const nav = document.getElementById("nav"), open = !nav.classList.contains("open");
    R.closeMenus(); closeSearch(); closeBell(); closeUser();
    nav.classList.toggle("open", open); e.currentTarget.setAttribute("aria-expanded", String(open));
  };
  // 主選單大項：點擊展開／收合（觸控裝置沒有滑鼠移上去的效果）
  document.getElementById("nav").addEventListener("click", (e) => {
    const b = e.target.closest(".mg-btn"); if (!b || b.classList.contains("mg-direct")) return;
    const mg = b.parentElement, open = !mg.classList.contains("open");
    R.$$(".mg.open").forEach((m) => { if (m !== mg) { m.classList.remove("open"); m.querySelector(".mg-btn").setAttribute("aria-expanded", "false"); } });
    mg.classList.toggle("open", open); b.setAttribute("aria-expanded", String(open));
  });
  // 桌機：滑鼠移開時收起用點擊打開的面板
  document.getElementById("nav").addEventListener("mouseleave", () => { if (!document.getElementById("nav").classList.contains("open")) R.closeMenus(); });
  // 滑鼠移到別的大項時，收起先前用點擊打開的面板，避免兩個面板疊在一起
  document.getElementById("nav").addEventListener("mouseover", (e) => {
    const mg = e.target.closest(".mg"); if (!mg || document.getElementById("nav").classList.contains("open")) return;
    R.$$(".mg.open").forEach((m) => { if (m !== mg) { m.classList.remove("open"); m.querySelector(".mg-btn").setAttribute("aria-expanded", "false"); } });
  });
  // 搜尋：點圖示展開搜尋框
  const sPanel = document.getElementById("searchPanel"), sBtn = document.getElementById("searchBtn");
  function closeSearch() { sPanel.hidden = true; sBtn.setAttribute("aria-expanded", "false"); document.getElementById("gsearchPop").hidden = true; }
  sBtn.onclick = (e) => {
    e.stopPropagation();
    const open = sPanel.hidden; R.closeMenus(); closeSearch(); closeBell(); closeUser();
    if (open) { sPanel.hidden = false; sBtn.setAttribute("aria-expanded", "true"); document.getElementById("gsearch").focus(); }
  };
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    // 面板開著時，Esc 關掉面板並把焦點還給觸發按鈕
    const back = !bellPop.hidden ? bellBtn : !userPop.hidden ? userBtn : null;
    R.closeMenus(); closeSearch(); closeBell(); closeUser();
    if (back) back.focus();
  });
  window.addEventListener("hashchange", () => { closeSearch(); closeBell(); closeUser(); });
  document.addEventListener("click", (e) => {
    if (!e.target.closest("#nav") && !e.target.closest("#menuBtn")) R.closeMenus();
    if (!e.target.closest("#bellBtn") && !e.target.closest("#bellPop")) closeBell();
    if (!e.target.closest("#searchPanel") && !e.target.closest("#searchBtn")) closeSearch();
    if (!e.target.closest("#userBtn") && !e.target.closest("#userPop")) closeUser();
  });
  // search
  const gi = document.getElementById("gsearch"), gp = document.getElementById("gsearchPop");
  const drawSearch = () => {
    const q = gi.value.trim(); if (!q) { gp.hidden = true; return; }
    const res = R.search(q);
    gp.innerHTML = res.map((r) => `<button data-sid="${esc(r.id)}"><span class="chip">${esc(r.k)}</span><span style="flex:1;min-width:0">${window.SEARCH.mark(r.t, q)}</span><span class="note">${esc(r.s)}</span></button>`).join("") + `<button data-ask="1"><span class="tag-ai">AI</span><span>${T("問 AI 研究助理：「")}${esc(q)}」</span></button>`;
    gp.hidden = false;
    gp.querySelectorAll("[data-sid]").forEach((b) => (b.onclick = () => { closeSearch(); gi.value = ""; const id = b.dataset.sid; if (id.startsWith("co:")) R.openCompany(id.slice(3)); else R.openTarget(id); }));
    gp.querySelector("[data-ask]").onclick = () => { closeSearch(); R.askAssistant(q); gi.value = ""; };
  };
  gi.oninput = gi.onfocus = () => { drawSearch(); window.SEARCH.load(() => { if (!sPanel.hidden) drawSearch(); }); };
  gi.onkeydown = (e) => { if (e.key === "Enter") { const first = gp.querySelector("button"); if (first) first.click(); } if (e.key === "Escape") closeSearch(); };
  // AI chip
  const AI = R.AI;
  const aiSheet = () => R.openSheet({ title: T("AI 設定"), modal: true, body: AI.live
    ? `<p>${T("AI 已即時連線。研究助理、比較分析、週報、文件解析等功能會透過團隊伺服器即時產生內容，費用計入團隊的 AI 帳戶。")}</p>
      ${AI.models.length ? `<div class="field"><label for="aiModel">${T("使用的模型")}</label><select id="aiModel">${AI.models.map((m) => `<option value="${R.esc(m.id)}" ${m.id === AI.model() ? "selected" : ""}>${R.esc(m.label)}</option>`).join("")}</select>
        <p class="note" id="aiModelNote">${R.esc((AI.models.find((m) => m.id === AI.model()) || AI.models[0]).note)}</p><p class="note">${T("選擇只存在這個瀏覽器；上傳圖片時若選的模型不能讀圖，會自動改用能讀圖的模型。")}</p></div>` : ""}
      ${AI.providerLine() ? `<p class="note">${R.esc(AI.providerLine())}</p>` : ""}
      <p class="note">${T("本瀏覽器累計 AI 呼叫")} ${S.ai.calls} ${T("次，可在「後台管理 › AI 用量」查看。")}</p>${AI.needCode ? `<div class="row"><button class="btn" id="aiOut">${T("登出（清除這台裝置的密碼）")}</button></div>` : ""}`
    : AI.server && AI.needCode
    ? `<p>${T("目前是")}<b>${T("示範模式")}</b>${T("。輸入團隊密碼後，所有 AI 功能都會改為即時產生；密碼只會存在這個瀏覽器。")}</p><form class="row" id="aiForm"><input type="password" id="aiCode" placeholder="${T("團隊密碼")}" autocomplete="current-password" style="flex:1;min-width:0"><button class="btn primary" type="submit">${T("登入")}</button></form><p class="note" id="aiMsg"></p>`
    : `<p>${T("目前是")}<b>${T("示範模式")}</b>${T("：沒有連上 AI 伺服器，AI 功能會顯示預先產生的示範回覆（畫面會標示「示範回覆」）。")}</p><p class="note">${AI.server ? "" : T("部署到 Vercel 並設定 GEMINI_API_KEY、NVIDIA_API_KEY、GROQ_API_KEY 或 OLLAMA_API_KEY（任一個）後，AI 功能就會改為即時產生。直接用瀏覽器打開 index.html 時只能使用示範模式。")}</p>`,
    mount: (el) => {
      const f = el.querySelector("#aiForm");
      if (f) {
        const inp = f.querySelector("#aiCode"); inp.focus();
        f.onsubmit = async (e) => {
          e.preventDefault(); const code = inp.value.trim(); if (!code) return;
          el.querySelector("#aiMsg").textContent = T("檢查中…");
          if (await AI.setCode(code)) { R.closeLayer(); R.toast(T("已登入，AI 改為即時產生")); R.audit("AI 登入", ""); }
          else { await AI.setCode(""); el.querySelector("#aiMsg").textContent = T("密碼不正確，請再試一次。"); inp.select(); }
        };
      }
      const ms = el.querySelector("#aiModel");
      if (ms) ms.onchange = () => { AI.setModel(ms.value); const m = AI.models.find((x) => x.id === ms.value) || {}; el.querySelector("#aiModelNote").textContent = m.note || ""; R.toast(T("已改用 {m}", { m: m.label || ms.value })); R.audit("切換 AI 模型", ms.value); };
      const out = el.querySelector("#aiOut");
      if (out) out.onclick = async () => { await AI.setCode(""); R.closeLayer(); R.toast(T("已登出，AI 改用示範回覆")); };
    } });
  // AI 設定視窗（連線狀態、輸入團隊密碼、切換模型）：入口在右上角頭像選單的「AI 設定」（auth.js）
  R.aiSheet = aiSheet;
  const aiChip = document.getElementById("aiChip"); if (aiChip) aiChip.onclick = aiSheet;
  const t = window.I18N.t;
  // 切換語言：靜態文字由 I18N.apply 處理，這裡重畫選單和目前頁面；舊情報頁的新聞英文標題也跟著切換
  window.addEventListener("langchange", (e) => {
    S.lang = e.detail.lang; R.save();
    R.renderAIChip();
    if (R.session) { R.renderNav(); R.route(); }
  });
  window.I18N.apply();
  window.addEventListener("rolechange", () => { if (R.session && R.current() === "home") R.route(); });
  // 頁首的「Demo 導覽」按鈕已移除；導覽本身（views-system.js 的 R.tour）保留
  const tourBtn = document.getElementById("tourBtn"); if (tourBtn) tourBtn.onclick = () => R.tour(0);
  window.addEventListener("hashchange", R.route);
  R.renderAIChip();
  R.authBoot();
  R.AI.init();
})();
