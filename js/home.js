/*
 * js/home.js － 6 個角色的首頁（#home）
 * 整頁只呼叫一次 API.getHome(role)，依 ROLE_CONFIG[role].widgets 的順序排出各區塊；
 * 最下方的「全部事件」另外呼叫 API.listEvents。每個區塊各自處理載入中與錯誤狀態。
 */
(function () {
  const R = window.R, U = window.UI, API = window.API, esc = U.esc, num = U.num;
  const t = (s, vars) => window.I18N.t(s, vars);

  // ---------- 區塊標題與版面 ----------
  const TITLE = {
    battlefields: "戰場燈號", product_changes: "競品商品動態", regulations: "法規對商品的影響", handoffs_sent: "我轉出的交辦",
    inbox: "交辦收件匣", rate_moves: "宣告利率異動", rate_series: "宣告利率趨勢", price_bands: "市場價格區間參考",
    market_stats: "市場數據（公開資料）", sales_by_bank: "各銀行銷量（近 3 個月）", sales_by_line: "各險種銷量（近 3 個月）",
    campaigns: "競品行銷活動", alerts: "銀行銷量警示", focus_bank_mix: "險種占比變化", customer_profile: "投資型客戶輪廓（去識別化）",
    battle_cards: "一頁比較卡", fund_changes: "投資標的異動", investment_events: "投資型相關動態",
    weekly_report: "本週週報", handoffs: "跨部門交辦追蹤",
  };
  const HIGHLIGHT_TITLE = { pm: "今日重點", actuary: "相關重點", marketing: "重大競品動態", channel: "相關重點", investment: "相關重點", exec: "本週 Top 5" };
  const TITLE_BY_ROLE = { investment: { customer_profile: "投資型客群變化" }, exec: { market_stats: "市場數據" } };
  const titleOf = (role, w) => t(w === "highlights" ? HIGHLIGHT_TITLE[role] : (TITLE_BY_ROLE[role] || {})[w] || TITLE[w] || w);
  const MOCK_TAG = new Set(["sales_by_bank", "sales_by_line", "alerts", "focus_bank_mix", "customer_profile", "battle_cards"]);
  const WIDE = new Set(["kpis", "battlefields", "sales_by_bank", "fund_changes", "handoffs"]);
  // 桌機兩欄：沒有搭檔的單欄區塊改成整列，避免右邊留白
  function layout(widgets) {
    const wide = new Set();
    let pending = null;
    widgets.forEach((w) => {
      if (WIDE.has(w)) { if (pending) wide.add(pending); pending = null; wide.add(w); }
      else if (pending) pending = null;
      else pending = w;
    });
    if (pending) wide.add(pending);
    return wide;
  }

  let seq = 0;        // 快速切換角色時，只採用最新一次請求的結果
  let current = null; // { role, data }
  const filt = { type: "", line: "", cursor: null };

  // ---------- 首頁 ----------
  R.ROUTES.home = (v) => {
    const role = window.getCurrentRole(), cfg = window.ROLE_CONFIG[role], my = ++seq;
    Object.assign(filt, { type: "", line: "", cursor: null });
    const wide = layout(cfg.widgets);
    const sec = (w) => {
      const bare = w === "kpis";
      const extra = MOCK_TAG.has(w) ? `<span class="tag-sim">${t("模擬資料")}</span>` : "";
      return `<section class="hw${bare ? "" : " card"}${wide.has(w) ? " wide" : ""}" id="w-${w}" data-w="${w}" aria-label="${esc(bare ? t("重點數字") : titleOf(role, w))}">
        ${bare ? "" : `<div class="card-h"><h2 class="hw-t">${esc(titleOf(role, w))}</h2><div class="row hw-x">${extra}</div></div>`}<div class="hw-b">${U.loadingHTML()}</div></section>`;
    };
    v.innerHTML = `<div class="ph"><div><div class="eyebrow">${esc(t(cfg.dept))}</div><h1>${esc(t("{role}首頁", { role: t(cfg.name) }))}</h1><p>${esc(t(cfg.tagline))}</p></div></div>
      ${U.renderMockBanner()}
      <div class="hgrid">${cfg.widgets.map(sec).join("")}
        <section class="hw card wide" id="w-all" aria-label="${t("全部事件")}"><div class="card-h"><h2>${t("全部事件")}</h2>
          <div class="row"><label class="sr" for="fType">${t("事件類型")}</label><select id="fType"><option value="">${t("全部類型")}</option>${Object.entries(window.EVENT_TYPE_LABEL).map(([k, label]) => `<option value="${k}">${esc(t(label))}</option>`).join("")}</select>
          <label class="sr" for="fLine">${t("險種")}</label><select id="fLine"><option value="">${t("全部險種")}</option>${Object.keys(API.LINES).map((k) => `<option value="${k}">${esc(U.lineName(k))}</option>`).join("")}</select></div></div>
          <div class="note" id="allCount"></div><div id="allList"></div><div class="row" style="justify-content:center"><button class="btn" type="button" id="allMore" hidden>${t("載入更多")}</button></div></section>
      </div>`;
    v.querySelector("#fType").onchange = (e) => { filt.type = e.target.value; loadEvents(v, role, true); };
    v.querySelector("#fLine").onchange = (e) => { setLine(v, e.target.value); };
    v.querySelector("#allMore").onclick = () => loadEvents(v, role, false);
    loadHome(v, role, my);
    loadEvents(v, role, true);
  };

  async function loadHome(v, role, my) {
    const bodies = () => [...v.querySelectorAll(".hw[data-w] .hw-b")];
    bodies().forEach((b) => (b.innerHTML = U.loadingHTML()));
    let data;
    try {
      data = (await API.getHome(role)).data;
    } catch (e) {
      if (my !== seq) return;
      bodies().forEach((b) => { b.innerHTML = U.errorHTML(e); b.querySelector("[data-retry]").onclick = () => loadHome(v, role, my); });
      return;
    }
    if (my !== seq || !v.isConnected) return;
    current = { role, data };
    window.ROLE_CONFIG[role].widgets.forEach((w) => draw(v, role, data, w));
  }
  function draw(v, role, data, w) {
    const sec = v.querySelector(`#w-${w}`); if (!sec) return;
    const el = sec.querySelector(".hw-b");
    try {
      RENDER[w](el, data, sec, role, v);
    } catch (e) {
      console.error(e);
      el.innerHTML = U.errorHTML(e);
      el.querySelector("[data-retry]").onclick = () => loadHome(v, role, seq);
    }
  }

  // ---------- 全部事件（可篩選、載入更多） ----------
  async function loadEvents(v, role, reset) {
    const list = v.querySelector("#allList"), more = v.querySelector("#allMore"), count = v.querySelector("#allCount");
    if (reset) { filt.cursor = null; count.textContent = ""; more.hidden = true; }
    const q = { role, limit: 10, cursor: filt.cursor || undefined };
    if (filt.type) q.type = filt.type;
    if (filt.line) q.line = filt.line;
    const render = (r) => {
      filt.cursor = r.meta.next_cursor;
      more.hidden = !r.meta.next_cursor;
      count.textContent = t("共 {n} 則", { n: num(r.meta.total) }) + (filt.line ? `・${t("險種：")}${U.lineName(filt.line)}` : "");
      return r.data.map((c) => U.renderEventCard(c)).join("");
    };
    if (reset) {
      await U.loadInto(list, async () => { const r = await API.listEvents(q); return render(r) || `<div class="empty">${t("沒有符合條件的事件")}</div>`; });
      return;
    }
    more.disabled = true; more.textContent = t("載入中…");
    try { const r = await API.listEvents(q); list.insertAdjacentHTML("beforeend", render(r)); }
    catch (e) { R.toast(t("載入失敗：") + (e.message || e)); }
    more.disabled = false; more.textContent = t("載入更多");
  }
  function setLine(v, line) {
    filt.line = line;
    const sel = v.querySelector("#fLine"); if (sel) sel.value = line;
    v.querySelectorAll("[data-bf-line]").forEach((b) => { const on = b.dataset.bfLine === line; b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); });
    loadEvents(v, window.getCurrentRole(), true);
  }

  // ---------- 各區塊 ----------
  const cards = (rows, o) => (rows || []).map((c) => U.renderEventCard(c, o)).join("") || `<div class="empty">${t("目前沒有事件")}</div>`;
  const pctCell = (v) => (v == null ? `<td class="num muted">—</td>` : `<td class="num ${v > 0 ? "up" : v < 0 ? "down" : "muted"}">${v > 0 ? "+" : ""}${num(v, 1)}%</td>`);
  const yi = (twd) => num(twd / 1e8, 2); // 元 → 億元
  const monthLabel = (m) => m.replace("-", "/");
  const qLabel = (q) => q.replace("-Q", " Q");
  const SERIES_COLORS = ["var(--s2)", "var(--s3)", "var(--s4)", "var(--s7)", "var(--s5)", "var(--s8)"];
  const AGE_COLORS = { "20-29": "var(--s4)", "30-39": "var(--s3)", "40-49": "var(--s1)", "50-59": "var(--s7)", "60+": "var(--s8)" };
  const STAT_LABEL = (s) => t({
    new_premium_total: "新契約保費總額",
    channel_share: s.dimension === "bank" ? "銀行通路占比" : "通路占比",
    new_premium_yoy: s.dimension === "annuity" ? "年金險新契約保費年增率" : "新契約保費年增率",
    fx_share: "外幣保單占新契約保費", premium_income: "人身保險業保費收入（含續期）", declared_rate_median: "美元利變宣告利率中位數",
  }[s.metric] || s.metric);
  const statPeriod = (p) => (/^\d{4}$/.test(p) ? t("{y} 年", { y: p }) : /^\d{4}H[12]$/.test(p) ? t(p.endsWith("1") ? "{y} 上半年" : "{y} 下半年", { y: p.slice(0, 4) }) : p);
  const statValue = (s) => (s.unit === "TWD" ? (s.value >= 1e12 ? `${num(s.value / 1e12, 2)}<small>${t("兆元")}</small>` : `${num(s.value / 1e8, 0)}<small>${t("億元")}</small>`)
    : s.unit === "pct" ? `${num(s.value, 2)}<small>%</small>` : `${num(s.value)}<small>${esc(s.unit)}</small>`);

  const RENDER = {
    kpis: (el, d) => { el.innerHTML = U.renderKpis(d.kpis); },

    battlefields: (el, d, sec, role, v) => {
      el.innerHTML = `<p class="note" style="margin-bottom:10px">${t("點選險種，下方「全部事件」只顯示該險種")}</p>` + U.renderBattlefields(d.widgets.battlefields, filt.line);
      el.querySelectorAll("[data-bf-line]").forEach((b) => (b.onclick = () => {
        setLine(v, filt.line === b.dataset.bfLine ? "" : b.dataset.bfLine);
        if (filt.line) v.querySelector("#w-all").scrollIntoView({ behavior: "smooth", block: "start" });
      }));
    },

    highlights: (el, d, sec, role) => {
      const rows = d.highlights || [];
      if (role === "exec") {
        el.innerHTML = rows.length ? `<ol class="rank">${rows.map((c, i) => `<li><span class="rank-n" aria-hidden="true">${i + 1}</span>${U.renderEventCard(c, { compact: true })}</li>`).join("")}</ol>` : `<div class="empty">${t("目前沒有事件")}</div>`;
      } else {
        el.innerHTML = cards(rows, { compact: !["pm", "marketing"].includes(role) });
      }
    },

    product_changes: (el, d) => { el.innerHTML = cards(d.widgets.product_changes, { compact: true, diff: true }); },
    regulations: (el, d) => { el.innerHTML = cards(d.widgets.regulations, { compact: true, emphLines: true }); },
    handoffs_sent: (el, d) => { el.innerHTML = U.renderHandoffList(d.widgets.handoffs_sent); },

    inbox: (el, d) => {
      const rank = { open: 0, in_progress: 1, done: 2 };
      const rows = d.widgets.inbox.slice().sort((a, b) => (rank[a.status] ?? 9) - (rank[b.status] ?? 9) || b.updated_at.localeCompare(a.updated_at));
      el.innerHTML = U.renderHandoffList(rows, { editable: true });
    },
    rate_moves: (el, d) => { el.innerHTML = cards(d.widgets.rate_moves, { compact: true, delta: true }); },

    rate_series: (el, d) => {
      const all = d.widgets.rate_series || [];
      const lines = Object.keys(API.LINES).filter((l) => all.some((s) => s.line === l));
      if (!lines.length) { el.innerHTML = `<div class="empty">${t("沒有宣告利率資料")}</div>`; return; }
      let cur = lines[0];
      const draw = () => {
        const rows = all.filter((s) => s.line === cur);
        el.innerHTML = `<div class="tabs" role="tablist">${lines.map((l) => `<button role="tab" type="button" data-l="${l}" aria-selected="${l === cur}">${esc(U.lineName(l))}</button>`).join("")}</div>
          <div class="rs-chart" style="margin-top:12px"></div>
          <div class="tw" style="margin-top:12px"><table class="t"><thead><tr><th>${t("公司")}</th><th>${t("商品")}</th><th class="num">${t("最新宣告利率")}</th><th class="num">${t("較上月（百分點）")}</th></tr></thead><tbody>${rows.map((s) => {
            const c = s.change_pct_pt;
            return `<tr class="${s.company_id === "cardif" ? "self" : ""}"><td>${esc(s.company_name)}</td><td><a href="#product?id=${encodeURIComponent(s.product_id)}">${esc(s.product_name)}</a></td><td class="num">${num(s.latest, 2)}%</td><td class="num ${c > 0 ? "up" : c < 0 ? "down" : "muted"}">${c > 0 ? "+" : ""}${num(c, 2)}</td></tr>`;
          }).join("")}</tbody></table></div><p class="note" style="margin-top:6px">${t("資料為各公司官網公告的宣告利率（銀行上架商品）；法巴官網未公告美元利變宣告利率")}</p>`;
        const labels = rows[0].points.map((p) => monthLabel(p.month));
        const vals = rows.flatMap((s) => s.points.map((p) => p.rate_pct));
        let k = 0;
        U.renderLineChart(el.querySelector(".rs-chart"), {
          labels, unit: "%", yFmt: (x) => num(x, 2), aria: t("{line}宣告利率趨勢", { line: U.lineName(cur) }), height: 240,
          yMin: Math.min(...vals) - 0.1, yMax: Math.max(...vals) + 0.1,
          series: rows.map((s) => ({ name: `${s.company_name}｜${s.product_name}`, short: s.company_name.replace("人壽", ""), values: s.points.map((p) => p.rate_pct),
            color: s.company_id === "cardif" ? "var(--self)" : SERIES_COLORS[k++ % SERIES_COLORS.length], strong: s.company_id === "cardif" })),
        });
        el.querySelectorAll("[data-l]").forEach((b) => (b.onclick = () => { cur = b.dataset.l; draw(); }));
      };
      draw();
    },

    price_bands: (el, d) => {
      const rows = d.widgets.price_bands || [];
      el.innerHTML = (rows.length ? U.renderRangeChart(rows) : `<div class="empty">${t("沒有保費樣本")}</div>`) + `<p class="callout warn rng-note">${t("市場價格區間參考，非精算定價")}</p>`;
    },

    market_stats: (el, d) => {
      el.innerHTML = `<div class="stat-grid">${(d.widgets.market_stats || []).map((s) => `<div class="stat"><span class="lab">${esc(statPeriod(s.period))} ${esc(STAT_LABEL(s))}</span><span class="val tnum">${statValue(s)}</span>
        <span class="small">${s.is_mock ? `<span class="tag-sim">${t("模擬資料")}</span> ` : ""}${U.esc(s.source)}${s.source_url ? `・<a href="${esc(s.source_url)}" target="_blank" rel="noopener noreferrer">${t("原文")}</a>` : ""}</span></div>`).join("")}</div>`;
    },

    sales_by_bank: (el, d) => {
      const rows = d.widgets.sales_by_bank || [];
      let open = null;
      el.innerHTML = `<div class="sb-bar"></div>
        <div class="tw" style="margin-top:12px"><table class="t"><thead><tr><th>${t("銀行")}</th><th class="num">${t("件數")}</th><th class="num">${t("保費（億元）")}</th><th class="num">${t("年增率")}</th></tr></thead><tbody>${rows.map((r) =>
          `<tr><td><button class="linklike" type="button" data-bank="${esc(r.bank_id)}">${esc(r.bank_name)}</button></td><td class="num">${num(r.policies)}</td><td class="num">${yi(r.premium_twd)}</td>${pctCell(r.yoy_pct)}</tr>`).join("")}</tbody></table></div>
        <p class="note" style="margin-top:6px">${t("點選銀行查看月趨勢")}</p><div class="sb-trend"></div>`;
      const trend = el.querySelector(".sb-trend");
      const pick = (id) => {
        if (open === id) { open = null; trend.innerHTML = ""; return; }
        open = id;
        const name = (rows.find((r) => r.bank_id === id) || {}).bank_name || id;
        U.loadInto(trend, async () => {
          const r = await API.salesTrend({ bank_id: id });
          trend._rows = r.data;
          const last = r.data[r.data.length - 1];
          return `<div class="sub-h"><b>${esc(t("{bank} 月保費趨勢（億元）", { bank: name }))}</b><span class="note">${esc(t("最新 {m}：{n} 件、{p} 億元，月增 {mom}", { m: monthLabel(last.month), n: num(last.policies), p: yi(last.premium_twd), mom: last.mom_pct == null ? "—" : num(last.mom_pct, 1) + "%" }))}</span></div><div class="sb-line"></div>`;
        }, (box) => {
          const data = box._rows;
          U.renderLineChart(box.querySelector(".sb-line"), { labels: data.map((x) => monthLabel(x.month)), unit: t(" 億元"), yFmt: (x) => num(x, 1), height: 220, area: true, aria: t("{bank} 月保費趨勢（億元）", { bank: name }),
            series: [{ name, short: name, values: data.map((x) => x.premium_twd / 1e8), color: "var(--accent)" }] });
        });
      };
      U.renderHBar(el.querySelector(".sb-bar"), rows.map((r) => ({ label: r.bank_name, value: r.premium_twd / 1e8, color: "var(--accent)", note: t("{n} 件", { n: num(r.policies) }), click: () => pick(r.bank_id) })), { unit: t(" 億"), fmt: (x) => num(x, 1) });
      el.querySelectorAll("[data-bank]").forEach((b) => (b.onclick = () => pick(b.dataset.bank)));
    },

    sales_by_line: (el, d) => {
      const rows = d.widgets.sales_by_line || [];
      el.innerHTML = `<div class="tw"><table class="t"><thead><tr><th>${t("險種")}</th><th class="num">${t("件數")}</th><th class="num">${t("保費（億元）")}</th><th class="num">${t("年增率")}</th></tr></thead><tbody>${rows.map((r) =>
        `<tr><td>${U.lineChip(r.line)}</td><td class="num">${num(r.policies)}</td><td class="num">${yi(r.premium_twd)}</td>${pctCell(r.yoy_pct)}</tr>`).join("")}</tbody></table></div>`;
    },
    campaigns: (el, d) => { el.innerHTML = cards(d.widgets.campaigns, { compact: true }); },

    alerts: (el, d, sec, role, v) => {
      const focus = d.widgets.focus_bank_mix && d.widgets.focus_bank_mix.bank_id;
      el.innerHTML = (d.widgets.alerts || []).map((c) => U.renderEventCard(c, c.detail.bank_id ? { selectable: true, hint: "點擊卡片，右側顯示這家銀行的險種占比" } : {})).join("") || `<div class="empty">${t("目前沒有警示")}</div>`;
      const mark = (id) => el.querySelectorAll(".ev[data-bank]").forEach((x) => x.classList.toggle("on", x.dataset.bank === id));
      mark(focus);
      el.querySelectorAll(".ev[data-bank]").forEach((card) => card.addEventListener("click", (e) => {
        if (e.target.closest("a,button,select,input,textarea")) return;
        mark(card.dataset.bank);
        const box = v.querySelector("#w-focus_bank_mix .hw-b");
        if (!box) return;
        U.loadInto(box, async () => { const r = await API.bankMix(card.dataset.bank); box._mix = r.data; return ""; }, (b) => drawMix(b, b._mix, v.querySelector("#w-focus_bank_mix")));
        v.querySelector("#w-focus_bank_mix").scrollIntoView({ behavior: "smooth", block: "nearest" });
      }));
    },
    focus_bank_mix: (el, d, sec) => {
      const mix = d.widgets.focus_bank_mix;
      if (!mix) { el.innerHTML = `<div class="empty">${t("目前沒有銀行警示")}</div>`; return; }
      drawMix(el, mix, sec);
    },

    customer_profile: (el, d, sec) => {
      const x = sec.querySelector(".hw-x");
      if (!x.querySelector("select")) {
        x.insertAdjacentHTML("afterbegin", `<label class="sr" for="cpBank-${sec.id}">${t("銀行")}</label><select class="cp-bank" id="cpBank-${sec.id}"><option value="">${t("全部銀行")}</option></select>`);
        const sel = x.querySelector("select");
        // 銀行清單從銷量彙總取得（API 沒有獨立的銀行列表）
        API.salesSummary({ group_by: ["bank"] }).then((r) => { sel.insertAdjacentHTML("beforeend", r.data.map((b) => `<option value="${esc(b.bank_id)}">${esc(b.bank_name)}</option>`).join("")); }).catch(() => {});
        sel.onchange = () => U.loadInto(el, async () => { const r = await API.customerProfile({ bank_id: sel.value || undefined, line: "investment" }); el._rows = r.data; return ""; }, (b) => drawProfile(b, b._rows, sel.options[sel.selectedIndex].text));
      }
      drawProfile(el, d.widgets.customer_profile || [], t("全部銀行"));
    },

    battle_cards: (el, d) => {
      const rows = d.widgets.battle_cards || [];
      el.innerHTML = rows.map((r, i) => `<div class="bc" id="bc-${i}">${U.renderAiReport(r)}<div class="row" style="margin-top:8px"><button class="btn sm" type="button" data-print="bc-${i}">${t("列印／匯出")}</button></div></div>`).join("") || `<div class="empty">${t("尚未產生比較卡")}</div>`;
      el.querySelectorAll("[data-print]").forEach((b) => (b.onclick = () => printOnly(document.getElementById(b.dataset.print))));
    },

    fund_changes: (el, d) => {
      const fc = d.widgets.fund_changes || { added: [], removed: [], by_asset_class: {} };
      const item = (f, cls) => `<li class="fund ${cls}"><div><span class="${cls === "add" ? "tag-real" : "tag-sim"}">${t(cls === "add" ? "新增" : "下架")}</span> <b class="fund-n">${esc(f.fund_name)}</b></div><div class="small ink2">${esc(f.company_name)}・${esc(f.product_name)}・${esc(t(U.ASSET_CLASS[f.asset_class] || f.asset_class))}</div></li>`;
      el.innerHTML = `<div class="grid g2"><div><h3 class="sub-t">${t("新增")}（${fc.added.length}）</h3><ul class="fund-list">${fc.added.map((f) => item(f, "add")).join("") || `<li class="small muted">${t("無")}</li>`}</ul></div>
        <div><h3 class="sub-t">${t("下架")}（${fc.removed.length}）</h3><ul class="fund-list">${fc.removed.map((f) => item(f, "rm")).join("") || `<li class="small muted">${t("無")}</li>`}</ul></div></div>
        <h3 class="sub-t" style="margin-top:14px">${t("目前標的資產類別分布")}</h3><div class="fc-bar"></div>`;
      const ac = Object.entries(fc.by_asset_class || {});
      if (ac.length) U.renderHBar(el.querySelector(".fc-bar"), ac.map(([k, n]) => ({ label: t(U.ASSET_CLASS[k] || k), value: n, color: "var(--s1)" })), { unit: t(" 檔"), fmt: (x) => num(x, 0) });
    },
    investment_events: (el, d) => { el.innerHTML = cards(d.widgets.investment_events, { compact: true }); },

    weekly_report: (el, d, sec) => {
      const zh = d.widgets.weekly_report, en = d.widgets.weekly_report_en;
      if (!zh && !en) { el.innerHTML = `<div class="empty">${t("本週週報尚未產生")}</div>`; return; }
      const x = sec.querySelector(".hw-x");
      x.innerHTML = `<div class="seg" role="group" aria-label="${t("語言")}"><button type="button" data-lang="zh" aria-pressed="true">中文</button><button type="button" data-lang="en" aria-pressed="false" ${en ? "" : "disabled"}>English</button></div>`;
      const show = (lang) => {
        x.querySelectorAll("[data-lang]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.lang === lang)));
        el.innerHTML = U.renderAiReport(lang === "en" ? en : zh);
      };
      x.querySelectorAll("[data-lang]").forEach((b) => (b.onclick = () => show(b.dataset.lang)));
      show((window.I18N.lang === "en" && en) || !zh ? "en" : "zh"); // 預設跟著介面語言
    },
    handoffs: (el, d) => { el.innerHTML = U.renderHandoffBoard(d.widgets.handoffs || []); },
  };

  // 通路：銀行險種占比（100% 堆疊）＋一句話結論
  function drawMix(el, mix, sec) {
    if (sec) sec.querySelector(".hw-t").textContent = t("{bank} 險種占比變化", { bank: mix.bank_name });
    const keys = Object.keys(API.LINES).filter((l) => mix.series.some((m) => m.shares[l])).map((l) => ({ k: l, name: U.lineName(l), color: U.LINE_COLORS[l] }));
    const at = (m, l) => { const s = mix.series.find((x) => x.month === m); return s ? s.shares[l] : null; };
    // 有警示就用警示的險種與期間；沒有就挑變化最大的險種
    const alert = (mix.alerts || []).find((a) => a.detail.metric === "premium_share") || (mix.alerts || [])[0];
    let line, from, to;
    if (alert && alert.impact.lines[0] && Array.isArray(alert.detail.period) && at(alert.detail.period[0], alert.impact.lines[0]) != null && at(alert.detail.period[1], alert.impact.lines[0]) != null) {
      line = alert.impact.lines[0]; [from, to] = alert.detail.period;
    } else {
      from = mix.series[0].month; to = mix.series[mix.series.length - 1].month;
      line = keys.map((k) => k.k).sort((a, b) => Math.abs((at(to, b) || 0) - (at(from, b) || 0)) - Math.abs((at(to, a) || 0) - (at(from, a) || 0)))[0];
    }
    const a = at(from, line) || 0, b = at(to, line) || 0;
    el.innerHTML = `<div class="mix-chart"></div><p class="interp"><b>${esc(U.lineName(line))} ${num(a, 1)}% → ${num(b, 1)}%</b>（${esc(t(b < a ? "{from} → {to}，保費占比下降 {d} 個百分點" : b > a ? "{from} → {to}，保費占比上升 {d} 個百分點" : "{from} → {to}，保費占比持平", { from: monthLabel(from), to: monthLabel(to), d: num(Math.abs(b - a), 1) }))}）</p>`;
    U.renderStack100(el.querySelector(".mix-chart"), mix.series.map((m) => ({ label: monthLabel(m.month), parts: m.shares, note: t("月保費 {p} 億元", { p: yi(m.total_premium_twd) }) })), keys);
  }
  // 投資型客戶：各季年齡分布（100% 堆疊）＋ 60 歲以上的變化
  function drawProfile(el, rows, bankText) {
    if (!rows.length) { el.innerHTML = `<div class="empty">${t("沒有客戶資料")}</div>`; return; }
    const bands = Object.keys(AGE_COLORS);
    const f = rows[0], l = rows[rows.length - 1];
    el.innerHTML = `<div class="cp-chart"></div><p class="interp">${esc(bankText)}：<b>${t("60 歲以上")} ${num(f.age_pct["60+"] || 0, 1)}% → ${num(l.age_pct["60+"] || 0, 1)}%</b>（${esc(qLabel(f.quarter))} → ${esc(qLabel(l.quarter))}）；${esc(t("最新一季女性占 {f}%、共 {n} 件", { f: num(l.female_pct, 1), n: num(l.policies) }))}</p>`;
    U.renderStack100(el.querySelector(".cp-chart"), rows.map((q) => ({ label: qLabel(q.quarter), parts: q.age_pct, note: t("{n} 件・女性 {f}%", { n: num(q.policies), f: num(q.female_pct, 1) }) })),
      bands.map((k) => ({ k, name: k === "60+" ? t("60 歲以上") : t("{a} 歲", { a: k }), color: AGE_COLORS[k] })));
  }
  // 只列印指定的那張比較卡
  function printOnly(node) {
    if (!node) return;
    node.classList.add("print-target"); document.body.classList.add("print-one");
    const done = () => { node.classList.remove("print-target"); document.body.classList.remove("print-one"); window.removeEventListener("afterprint", done); };
    window.addEventListener("afterprint", done);
    window.print();
    setTimeout(done, 1000);
  }

  // 交辦有變動（轉交、改狀態）時，重新取資料，只重畫跟交辦有關的區塊
  window.addEventListener("handoffchange", async () => {
    if (!R.session || R.current() !== "home" || !current) return;
    const v = document.getElementById("view"), role = window.getCurrentRole();
    try {
      const data = (await API.getHome(role)).data;
      if (R.current() !== "home" || role !== window.getCurrentRole()) return;
      current = { role, data };
      ["kpis", "handoffs_sent", "inbox", "handoffs"].forEach((w) => { if (window.ROLE_CONFIG[role].widgets.includes(w)) draw(v, role, data, w); });
    } catch (e) { R.toast(t("交辦清單更新失敗：") + (e.message || e)); }
  });
})();
