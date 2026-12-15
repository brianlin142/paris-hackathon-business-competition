/*
 * js/components.js － 共用元件（事件卡、KPI、戰場燈號、交辦、AI 報告、圖表、載入與錯誤狀態）
 * 每個元件都是「傳入資料，回傳 HTML 字串」；按鈕等互動用 document 層的事件委派處理。
 * 全部掛在 window.UI 底下。資料只透過 window.API 取得。
 * 執行時才會用到 core.js 的 R（md、openSheet、toast）和 charts.js 的圖表，所以可以比它們早載入。
 */
(function () {
  const R = () => window.R;
  const DR = () => window.DecimalRules;
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const num = (v, d) => (v == null || isNaN(v) ? "—" : Number(v).toLocaleString("zh-TW", d == null ? { maximumFractionDigits: 2 } : { minimumFractionDigits: d, maximumFractionDigits: d }));
  const safeUrl = (u) => (/^https?:\/\//i.test(u || "") ? u : null);
  const t = (s, vars) => window.I18N.t(s, vars); // 介面文字翻譯（js/i18n.js）
  const locale = () => (window.I18N && window.I18N.lang === "en" ? "en-US" : "zh-TW");

  // ---------- 日期：一律顯示台灣時間 YYYY/MM/DD ----------
  const dtf = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const parts = (iso) => { const d = new Date(iso); return isNaN(d) ? null : Object.fromEntries(dtf.formatToParts(d).map((p) => [p.type, p.value])); };
  const fmtDate = (iso) => {
    if (!iso) return "—";
    if (/^\d{4}-\d{2}(-\d{2})?$/.test(iso)) return iso.replace(/-/g, "/");
    const p = parts(iso); return p ? `${p.year}/${p.month}/${p.day}` : "—";
  };
  const fmtDateTime = (iso) => { const p = parts(iso); return p ? `${p.year}/${p.month}/${p.day} ${p.hour}:${p.minute}` : "—"; };

  // ---------- 險種、角色、規格欄位 ----------
  // 6 個險種在所有圖表固定用同一個顏色
  const LINE_COLORS = {
    investment: "var(--s1)", participating: "var(--s2)", mortgage_term: "var(--s3)",
    usd_interest: "var(--s4)", annuity: "var(--s7)", health: "var(--s5)",
  };
  const lineName = (l) => (window.API.LINES[l] ? t(window.API.LINES[l]) : l);
  const lineChip = (l) => `<span class="chip"><span class="sw" style="background:${LINE_COLORS[l] || "var(--muted)"}"></span>${esc(lineName(l))}</span>`;
  const roleName = (r) => (window.ROLE_CONFIG[r] ? t(window.ROLE_CONFIG[r].name) : r);
  const SPEC_LABEL = {
    issue_age: "投保年齡", pay_years: "繳費年期", min_premium: "最低保費", fee_front_pct: "前置費用率(%)",
    mgmt_fee_pct: "管理費(%)", surrender_fee: "解約費用", declared_rate_pct: "宣告利率(%)", guaranteed: "保證條件",
    fund_count: "投資標的數", dividend_type: "分紅方式",
  };
  const SPEC_METRIC = {
    fee_front_pct: "front_fee",
    surrender_max_pct: "surrender_rate",
    mgmt_fee_pct: "back_fee",
    declared_rate_pct: "declared_rate",
    predetermined_rate_pct: "predetermined_rate",
  };
  const fmtMetric = (v, metric, ctx) => {
    if (v == null || isNaN(v)) return "—";
    const o = ctx || {};
    if (DR()) return DR().formatMetric(v, metric, { company: o.company, currency: o.currency, mode: o.mode, unit: o.unit, locale: locale() });
    const d = metric === "declared_rate" || metric === "predetermined_rate" || metric === "kpi_rate" ? 2 : null;
    const u = o.unit !== undefined ? o.unit : "%";
    return num(v, d) + u;
  };
  const specValue = (v, field, ctx) => {
    if (v == null) return "—";
    if (Array.isArray(v)) return v.join("、");
    if (typeof v === "number") {
      const m = field && SPEC_METRIC[field];
      if (m) return fmtMetric(v, m, ctx);
      return num(v);
    }
    return String(v);
  };
  const ASSET_CLASS = { equity: "股票型", bond: "債券型", multi_asset: "多重資產", money_market: "貨幣型" };

  // ---------- 載入中與錯誤狀態 ----------
  const loadingHTML = () => `<div class="ui-loading" role="status"><span class="thinking">${t("載入中…")}</span></div>`;
  const errMsg = (e) => (e && e.message) || String(e);
  const errorHTML = (e) => `<div class="callout crit ui-err" role="alert"><span>${t("資料載入失敗：{msg}", { msg: esc(errMsg(e)) })}</span><button class="btn sm" type="button" data-retry>${t("重試")}</button></div>`;
  // 先顯示「載入中…」，fn 回傳 HTML 後填入；失敗時只在這個區塊顯示錯誤和重試按鈕
  async function loadInto(el, fn, after) {
    el.innerHTML = loadingHTML();
    try {
      el.innerHTML = await fn();
      if (after) after(el);
    } catch (e) {
      console.warn("[UI] 載入失敗", e);
      el.innerHTML = errorHTML(e);
      el.querySelector("[data-retry]").onclick = () => loadInto(el, fn, after);
    }
  }

  // ---------- 6.1 事件卡 ----------
  const CARDS = new Map(); // id → 事件卡，給轉交、差異等按鈕查資料
  const PCT_METRICS = ["premium_share", "age_60_plus_share"];
  const unitOf = (metric, type) => (PCT_METRICS.includes(metric) || type === "rate_change" ? "%" : metric === "policies" || metric === "policies_mom" ? t(" 件") : "");
  const fromTo = (d, type, co) => {
    if (type === "rate_change") {
      const ctx = co ? { company: co } : { mode: "unified" };
      return `${fmtMetric(d.from, "declared_rate", ctx)} → ${fmtMetric(d.to, "declared_rate", ctx)}`;
    }
    const u = unitOf(d.metric, type);
    return `${num(d.from)}${u} → ${num(d.to)}${u}`;
  };
  const DIR = { negative: ["neg", "▼", "不利"], positive: ["pos", "▲", "有利"], neutral: ["neu", "●", "中性"] };

  function renderEventCard(card, o = {}) {
    CARDS.set(card.id, card);
    const d = card.detail || {};
    const lines = (card.impact && card.impact.lines) || [];
    const imp = card.importance >= 5 ? `<span class="ev-imp crit">${t("重大")}</span>` : card.importance === 4 ? `<span class="ev-imp warn">${t("重要")}</span>` : `<span class="ev-imp">${t("一般")}</span>`;
    const cos = (card.companies || []).map((c) => c.name).join("、");
    const singleCo = (card.companies || []).length === 1 ? card.companies[0].id : undefined;
    const tags = `<div class="ev-tags"><span class="chip ev-type">${esc(t(window.EVENT_TYPE_LABEL[card.type] || card.type))}</span>${imp}${lines.map(lineChip).join("")}${cos ? `<span class="small ink2">${esc(cos)}</span>` : ""}
      <span class="ev-end"><time class="mono small muted" datetime="${esc(card.published_at)}">${fmtDate(card.published_at)}</time>${card.is_mock ? `<span class="tag-sim">${t("模擬資料")}</span>` : ""}</span></div>`;
    const delta = o.delta && d.from != null && d.to != null ? `<span class="ev-delta tnum">${esc(fromTo(d, card.type, singleCo))}</span>` : "";
    const title = `<h3 class="ev-title"><a href="#event?id=${encodeURIComponent(card.id)}">${esc(card.title)}</a>${delta}</h3>`;
    const dir = DIR[card.impact && card.impact.direction] || DIR.neutral;
    const impact = `<div class="ev-impact"><div class="ev-impact-h">${t("對法巴的影響")}</div><p><span class="dir ${dir[0]}" aria-hidden="true">${dir[1]}</span><span class="sr">${t(dir[2])}：</span> ${esc(card.impact && card.impact.text)}</p></div>`;
    const emph = o.emphLines && lines.length ? `<div class="ev-lines small">${t("受影響險種：")}<b>${lines.map((l) => esc(lineName(l))).join("、")}</b></div>` : "";
    const diff = card.type === "product_change" && d.version_from && (card.product_ids || []).length
      ? `<div class="ev-diff-wrap"><button class="btn sm" type="button" data-ev-act="diff" data-id="${esc(card.id)}" aria-expanded="false">${t("查看差異")}</button><div class="ev-diff" hidden></div></div>` : "";
    const hint = o.hint ? `<div class="ev-hint small">${esc(t(o.hint))}</div>` : "";
    const cls = `ev${o.compact ? " compact" : ""}${o.selectable ? " selectable" : ""}`;
    const dataAttr = `data-ev="${esc(card.id)}"${d.bank_id ? ` data-bank="${esc(d.bank_id)}"` : ""}`;
    if (o.compact) return `<article class="${cls}" ${dataAttr}>${tags}${title}${emph}${impact}${o.diff ? diff : ""}${hint}</article>`;

    let alert = "";
    if (card.type === "sales_alert" && d.from != null) {
      const period = Array.isArray(d.period) ? d.period.map(fmtDate).join(" → ") : "";
      alert = `<div class="ev-metric"><span class="ev-big tnum">${esc(fromTo(d, card.type, singleCo))}</span>${period ? `<span class="small muted">${esc(period)}</span>` : ""}</div>`;
      if ((d.suggested_actions || []).length) alert += `<div class="ev-actions"><b>${t("建議動作")}</b><ul>${d.suggested_actions.map((a) => `<li>${esc(a)}</li>`).join("")}</ul></div>`;
    }
    const srcs = (card.sources || []).map((s) => (safeUrl(s.url) ? `<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.title)}</a>` : `<span>${esc(s.title || t("模擬資料"))}</span>`)).join("、") || "—";
    const c = card.ai && card.ai.confidence;
    const conf = c == null ? "" : c >= 0.8 ? `<span class="ev-conf">${t("AI 信心度 高")}</span>` : c >= 0.6 ? `<span class="ev-conf">${t("AI 信心度 中")}</span>` : `<span class="ev-conf low">${t("AI 信心度 低，建議人工確認")}</span>`;
    const pids = card.product_ids || [];
    const rel = pids.length ? `<a class="btn sm" href="${pids.length === 1 ? `#product?id=${encodeURIComponent(pids[0])}` : `#event?id=${encodeURIComponent(card.id)}`}">${t("相關商品")}</a>` : "";
    const foot = `<div class="ev-foot"><span class="small ink2">${t("來源：")}${srcs}</span>${conf}<span class="ev-btns"><button class="btn sm" type="button" data-ev-act="handoff" data-id="${esc(card.id)}">${t("轉交")}</button>${rel}</span></div>`;
    return `<article class="${cls}" ${dataAttr}>${tags}${title}<p class="ev-sum">${esc(card.summary)}</p>${alert}${impact}${diff}${hint}${foot}</article>`;
  }

  function renderDiffTable(rows, ctx) {
    if (!rows.length) return `<div class="empty">${t("兩個版本沒有差異")}</div>`;
    return `<div class="tw"><table class="t"><thead><tr><th>${t("欄位")}</th><th>${t("舊值")}</th><th>${t("新值")}</th></tr></thead><tbody>${rows.map((r) =>
      `<tr><td>${esc(t(SPEC_LABEL[r.field] || r.field))}</td><td>${esc(specValue(r.from, r.field, ctx))}</td><td><b>${esc(specValue(r.to, r.field, ctx))}</b></td></tr>`).join("")}</tbody></table></div>`;
  }
  async function toggleDiff(btn, card) {
    const box = btn.nextElementSibling;
    const open = box.hidden;
    box.hidden = !open;
    btn.textContent = t(open ? "收合差異" : "查看差異");
    btn.setAttribute("aria-expanded", String(open));
    if (!open || box.dataset.loaded) return;
    await loadInto(box, async () => {
      const d = card.detail;
      const r = await window.API.diffProduct(card.product_ids[0], d.version_from, d.version_to);
      box.dataset.loaded = "1";
      const co = (card.companies || []).length === 1 ? card.companies[0].id : undefined;
      return renderDiffTable(r.data, co ? { company: co } : undefined);
    });
  }

  // ---------- 6.2 KPI 列 ----------
  const renderKpis = (kpis) => `<div class="kpis">${kpis.map((k) => `<div class="card kpi">${k.is_mock ? `<span class="tag-sim kpi-mock">${t("模擬")}</span>` : ""}<span class="lab">${esc(t(k.label))}</span><span class="val tnum">${num(k.value)}<small>${esc(t(k.unit))}</small></span></div>`).join("")}</div>`;

  // ---------- 6.3 戰場燈號 ----------
  const LIGHT = { red: "紅燈", yellow: "黃燈", green: "綠燈" };
  const renderBattlefields = (rows, active) => `<div class="bf-grid">${rows.map((b) => `<button class="bf${b.line === active ? " on" : ""}" type="button" data-bf-line="${esc(b.line)}" aria-pressed="${b.line === active}">
      <div class="bf-h"><b><span class="sw" style="background:${LINE_COLORS[b.line]}"></span>${esc(lineName(b.line))}</b><span class="light ${esc(b.light)}"><i></i>${t(LIGHT[b.light] || "")}</span></div>
      <div class="small ink2">${t("近 30 天 {n} 則", { n: num(b.event_count_30d) })}</div></button>`).join("")}</div>`;

  // ---------- 6.4 交辦 ----------
  const STATUS = { open: "待處理", in_progress: "處理中", done: "已完成" };
  function openHandoffDialog(card) {
    const me = window.getCurrentRole();
    const opts = Object.entries(window.ROLE_CONFIG).filter(([k]) => k !== me).map(([k, c]) => `<option value="${k}">${esc(t(c.name))}（${esc(t(c.dept))}）</option>`).join("");
    R().openSheet({ title: esc(t("轉交事件")), modal: true, body: `<p class="small ink2">${esc(card.title)}</p>
      <form class="stack" id="hoForm" novalidate>
        <div class="field"><label for="hoTo">${t("轉交給")}</label><select id="hoTo">${opts}</select></div>
        <div class="field"><label for="hoNote">${t("備註")}</label><textarea id="hoNote" rows="4" placeholder="${t("例如：請評估是否需要調整費率")}"></textarea></div>
        <p class="login-err" id="hoErr" role="alert"></p>
        <div class="row"><button class="btn primary" type="submit">${t("送出")}</button><button class="btn" type="button" data-close>${t("取消")}</button></div>
      </form>`,
      mount: (el) => {
        const f = el.querySelector("#hoForm");
        f.querySelector("[data-close]").onclick = R().closeLayer;
        f.querySelector("#hoTo").focus();
        f.onsubmit = async (ev) => {
          ev.preventDefault();
          const btn = f.querySelector("[type=submit]"), to = f.querySelector("#hoTo").value;
          btn.disabled = true;
          try {
            await window.API.createHandoff({ event_id: card.id, from_role: me, to_role: to, note: f.querySelector("#hoNote").value.trim() });
            R().closeLayer();
            R().toast(t("已轉交給 {role}", { role: roleName(to) }));
            window.dispatchEvent(new CustomEvent("handoffchange"));
          } catch (e) {
            btn.disabled = false;
            f.querySelector("#hoErr").textContent = t("轉交失敗：") + errMsg(e);
          }
        };
      } });
  }
  const hoTitle = (h) => `<a href="#event?id=${encodeURIComponent(h.event_id)}">${esc(h.event_title || h.event_id)}</a>`;
  function renderHandoffList(rows, o = {}) {
    if (!rows.length) return `<div class="empty">${t("目前沒有交辦")}</div>`;
    return `<ul class="ho-list">${rows.map((h) => `<li class="ho">
      <div class="ho-main">${hoTitle(h)}<div class="small ink2">${esc(roleName(h.from_role))} → ${esc(roleName(h.to_role))}${h.note ? `・${esc(h.note)}` : ""}</div></div>
      <div class="ho-side">${o.editable
        ? `<select data-handoff-id="${esc(h.id)}" aria-label="${t("交辦狀態")}">${Object.entries(STATUS).map(([k, label]) => `<option value="${k}" ${k === h.status ? "selected" : ""}>${t(label)}</option>`).join("")}</select>`
        : `<span class="ho-st ${esc(h.status)}">${STATUS[h.status] ? t(STATUS[h.status]) : esc(h.status)}</span>`}
        <span class="small muted tnum">${fmtDateTime(h.updated_at)}</span></div></li>`).join("")}</ul>`;
  }
  // 主管用的唯讀看板：待處理／處理中／已完成三欄
  const renderHandoffBoard = (rows) => `<div class="ho-board">${Object.entries(STATUS).map(([k, label]) => {
    const col = rows.filter((h) => h.status === k);
    return `<div class="ho-col"><div class="ho-col-h"><span class="ho-st ${k}">${t(label)}</span><span class="badge">${col.length}</span></div>${col.map((h) => `<div class="ho-card">${hoTitle(h)}<div class="small ink2">${esc(roleName(h.from_role))} → ${esc(roleName(h.to_role))}</div>${h.note ? `<div class="small muted">${esc(h.note)}</div>` : ""}<div class="small muted tnum">${fmtDateTime(h.updated_at)}</div></div>`).join("") || `<div class="small muted ho-none">${t("無")}</div>`}</div>`;
  }).join("")}</div>`;

  // ---------- 6.5 AI 報告 ----------
  function renderAiReport(report) {
    const c = report.confidence;
    const conf = c == null ? "—" : `${t(c >= 0.8 ? "高" : c >= 0.6 ? "中" : "低")}（${Math.round(c * 100)}%）`;
    return `<div class="ai-out ui-report"><div class="md">${R().md(report.content_md)}</div>
      <div class="ai-meta"><span>${t("AI 產生，僅供參考｜信心度 {conf}｜產生時間 {time}", { conf, time: fmtDateTime(report.generated_at || report.created_at) })}</span>${report.is_mock ? `<span class="tag-sim">${t("模擬資料")}</span>` : ""}</div></div>`;
  }

  // ---------- 6.6 圖表（沿用 charts.js，區間圖用 CSS） ----------
  const renderLineChart = (el, o) => R().lineChart(el, o);
  const renderStack100 = (el, rows, keys) => R().stack100(el, rows, keys);
  const renderHBar = (el, items, o) => R().hbar(el, items, o);
  // 市場價格區間：min–max 一條橫線、中位數標記、法巴的位置用另一個顏色的點；每一列用自己的刻度
  function renderRangeChart(rows) {
    const legend = `<div class="legend"><span><i class="box rng-key-band"></i>${t("市場區間（最低–最高）")}</span><span><i class="rng-key-med"></i>${t("中位數")}</span><span><i class="dot" style="background:var(--self)"></i>${t("法巴")}</span></div>`;
    return legend + `<div class="rng">${rows.map((r) => {
      const vals = [r.min, r.max, r.median, r.self_premium].filter((v) => v != null);
      const lo = Math.min(...vals), hi = Math.max(...vals), pad = (hi - lo) * 0.15 || hi * 0.1 || 1;
      const a = lo - pad, b = hi + pad, X = (v) => ((v - a) / (b - a)) * 100;
      const aria = `${lineName(r.line)}：${t("最低")} ${num(r.min)}、${t("中位數")} ${num(r.median)}、${t("最高")} ${num(r.max)}${r.self_premium != null ? `、${t("法巴")} ${num(r.self_premium)}` : ""} ${t("元")}`;
      return `<div class="rng-row"><div class="rng-h"><b>${esc(lineName(r.line))}</b><span class="small muted">${esc(t(r.profile))}・${t("年繳保費（元）")}・${t("{n} 張商品", { n: (r.samples || []).length })}</span></div>
        <div class="rng-track" role="img" aria-label="${esc(aria)}"><span class="rng-band" style="left:${X(r.min)}%;width:${X(r.max) - X(r.min)}%"></span><span class="rng-med" style="left:${X(r.median)}%"></span>${r.self_premium != null ? `<span class="rng-self" style="left:${X(r.self_premium)}%"></span>` : ""}</div>
        <div class="rng-nums small tnum"><span>${t("最低")} ${num(r.min)}</span><span>${t("中位數")} ${num(r.median)}</span><span>${t("最高")} ${num(r.max)}</span>${r.self_premium != null ? `<span class="rng-self-t">${t("法巴")} ${num(r.self_premium)}</span>` : ""}</div></div>`;
    }).join("")}</div>`;
  }

  // ---------- 6.7 模擬資料提示列 ----------
  const BANNER_KEY = "mock_banner_closed";
  function renderMockBanner() {
    let closed = false;
    try { closed = localStorage.getItem(BANNER_KEY) === "1"; } catch (e) { /* 無痕模式等情況 */ }
    if (closed) return "";
    return `<div class="callout warn mock-banner" role="note"><span>${t("部分數據為模擬資料（標示『模擬資料』者），用於展示功能；真實新聞與市場數據附有原文來源。")}</span><button class="btn sm ghost" type="button" data-mock-banner-close>${t("關閉")}</button></div>`;
  }

  // ---------- 事件委派 ----------
  document.addEventListener("click", (e) => {
    const a = e.target.closest("[data-ev-act]");
    if (a) {
      const card = CARDS.get(a.dataset.id);
      if (!card) return;
      e.preventDefault();
      if (a.dataset.evAct === "handoff") openHandoffDialog(card);
      else if (a.dataset.evAct === "diff") toggleDiff(a, card);
      return;
    }
    const close = e.target.closest("[data-mock-banner-close]");
    if (close) {
      try { localStorage.setItem(BANNER_KEY, "1"); } catch (err) { /* 忽略 */ }
      close.closest(".mock-banner").remove();
    }
  });
  document.addEventListener("change", async (e) => {
    const sel = e.target.closest("select[data-handoff-id]");
    if (!sel) return;
    sel.disabled = true;
    try {
      await window.API.updateHandoff(sel.dataset.handoffId, { status: sel.value });
      R().toast(t("狀態已改為「{s}」", { s: t(STATUS[sel.value]) }));
      window.dispatchEvent(new CustomEvent("handoffchange"));
    } catch (err) {
      R().toast(t("更新失敗：") + errMsg(err));
    } finally { sel.disabled = false; }
  });

  // 「一鍵清空」按鈕的圖示（商品資料庫、比較表共用）
  const clearIcon = `<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 4.2h11M6 4.2V2.5h4v1.7M4 4.2l.6 9.3h6.8l.6-9.3M6.8 6.8v4.2M9.2 6.8v4.2" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

  /** 圓框 i：補充說明收在這裡，滑鼠移上去（或鍵盤聚焦、手機點一下）才出現，不直接印在畫面上。text 用 \n 分行，一行裡有 \t 的排成表格。
   *  其他元素要同樣的效果，加 data-info="文字" 就好（例如「相似 72%」的標籤） */
  const info = (text) => `<button type="button" class="ii" data-info="${esc(text)}" aria-label="${esc(text)}">i</button>`;
  const infoHTML = (text) => `<div class="tip-i">${text.split("\n").map((x) => (x.includes("\t") ? `<div class="tip-r">${x.split("\t").map((c) => `<span>${esc(c)}</span>`).join("")}</div>` : `<p>${esc(x)}</p>`)).join("")}</div>`;
  // 圓框 i：氣泡固定在 i 的右下角，淡入淡出；其他 data-info（長條、「相似 n%」）的氣泡跟著游標（使用者 2026-12-15）。鍵盤聚焦沒有游標位置，一律放在元素右下角
  const infoShow = (e) => {
    const b = e.target.closest && e.target.closest("[data-info]"); if (!b) return;
    const ii = b.classList.contains("ii"); if (ii && e.type === "mousemove") return;
    const mouse = !ii && e.type !== "focusin" && !(e.type === "click" && !e.detail), q = b.getBoundingClientRect();
    R().tip.show(infoHTML(b.dataset.info), mouse ? e.clientX : q.right - 8, mouse ? e.clientY : q.bottom - 8, ii);
  };
  const infoHide = (e) => { if (e.target.closest && e.target.closest("[data-info]")) R().tip.hide(); };
  if (typeof document !== "undefined" && document.addEventListener) { for (const k of ["mouseover", "mousemove", "focusin", "click"]) document.addEventListener(k, infoShow); for (const k of ["mouseout", "focusout"]) document.addEventListener(k, infoHide); document.addEventListener("scroll", () => { const t = document.getElementById("tip"); if (t && t.querySelector(".tip-i")) R().tip.hide(); }, true); }

  window.UI = { info,
    LINE_COLORS, SPEC_LABEL, SPEC_METRIC, ASSET_CLASS, STATUS, esc, num, fmtDate, fmtDateTime, specValue, lineName, lineChip, roleName,
    loadingHTML, errorHTML, loadInto, clearIcon,
    renderEventCard, renderDiffTable, renderKpis, renderBattlefields,
    openHandoffDialog, renderHandoffList, renderHandoffBoard, renderAiReport,
    renderLineChart, renderStack100, renderHBar, renderRangeChart, renderMockBanner,
  };
})();
