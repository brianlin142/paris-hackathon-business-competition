/* js/position.js — 規格定位的畫面（F90）：比較表頁「商品開發」分頁，R.positionView(容器, 比較中的商品, 開比較表的函式)。
 * 資料只經 window.API 的 position*；數字都由 js/position-core.js 算，這裡只畫畫面。版面沿用比較表（.cx-*）：
 *   欄：草稿（可以改）、市場位置，打開「顯示相似商品」才有最接近的 3 個競品；列：依費用、保證、投保、其他分組，最後是法規。
 *   2026-12-18 業師回饋（F138–F140）：費用組第一列「每年持有成本（持有 N 年後解約）」（鍵名 riy10 不改）是由下面費用算出來的總結列（.pt-sum：底色、數字大一級、下面一條分隔線），
 *   算法放在列名的圓框 i；底下是小標「費用明細」（.pt-sub），明細各列（.pt-det）列名縮排。解約費用率逐年寫（text()），市場位置仍比第 1 年。
 *   法規收成最下面一組「法規參考（n）」，預設收合；同一張清單依觸發、缺資料、提醒、沒有觸發排序，觸發的那一列加淡黃標籤「可能不符」（.pt-over），不用紅字、不加「觸發條件：」。
 *   市場位置是從草稿看出去：「高於 32」＝草稿比 32 個系列高。空白＝還沒決定，不會當成「無」或 0。
 *   改過的列跟「只顯示差異」一樣左邊有線，舊值畫刪除線。補充說明一律收在圓框 i（UI.info），不直接印在畫面上。
 * 草稿只存在這個分頁的記憶體：起點 base＋累積的修改 patch，每次都從起點重算（API.positionImpact）。
 * 2026-12-15 商品開發 AI agent（F97、F98、F108）：edit(p, meta) 寫入前推快照（上一步）；meta.by "ai" 時那一列標成 AI 改的（S.ai.marks，圓框 i 寫原值、理由、時間）。
 *   側欄在 js/position-agent.js，只經 R.positionState()、R.positionHash()、R.positionEdit() 讀寫草稿。
 * 2026-12-15 規格定位草案比較表（F125–F130）：按鈕列「回到原版｜↶ 上一步｜↷ 下一步｜儲存當前草稿｜管理草稿（n）｜加入比較表（n）」；2026-12-16 上一步、下一步只留箭頭（字放在 aria-label、title）。
 *   上一步／下一步（F128）：S.ai.snaps 是上一步、S.ai.redo 是下一步，最多 50 步；Cmd/Ctrl+Z、Cmd/Ctrl+Shift+Z（Ctrl+Y），游標在輸入格裡時交給輸入格。
 *   儲存當前草稿（F125）存成草案A、B、C…；管理草稿視窗（F126）勾選、開啟、改名、刪除（可復原）、建立比較表（#compare?ids=原版,draft:<id>）、匯出匯入（F129）。
 *   存檔庫的格式與規則在 js/position-drafts.js（localStorage radar-position-drafts-v1，鍵名不改）。停用：「看影響」openImpact、「版本（n）」snapsMenu／jump、「草稿存檔」draftsMenu（F130）。 */
(function () {
  const R = window.R, API = window.API, esc = R.esc;
  const t = (s, v) => window.I18N.t(s, v), name = (s) => `<span data-i18n-skip>${esc(s)}</span>`, info = (...l) => { const x = l.flat().filter(Boolean); return x.length ? window.UI.info(x.join("\n")) : ""; };
  const CARET = `<svg class="cx-caret" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M4.5 2.5 8 6l-3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const TYPES = [["VA", "變額年金"], ["VUL", "變額萬能"], ["VL", "變額壽險"]], CURS = ["TWD", "USD", "EUR", "AUD", "CNY", "JPY", "GBP", "HKD", "NZD", "CAD", "CHF", "SGD", "ZAR"], DB = ["甲型", "乙型", "丙型", "丁型", "戊型", "單一型"];
  const GROUPS = [["費用", ["riy10", "front_load_max", "acct_fee_total", "surrender_y1", "surrender_years", "maint_fee"]], ["保證與給付", ["bonus", "gmdb_va", "vul_paid_minus_withdrawn_floor", "db_types"]], ["幣別與投保", ["currencies", "premium_mode", "min_premium", "issue_age_max"]], ["其他", ["loan_ratio", "free_switches", "annuity_start_year", "coverage_end_age", "load_structure"]]];
  const LABEL = { riy10: "每年持有成本（持有 10 年後解約）", riy1: "每年持有成本（持有 1 年後解約）", front_load_max: "保費費用率", acct_fee_total: "帳戶管理費（10 年合計）", surrender_y1: "解約費用率（逐年）", surrender_years: "解約費用收取年數", maint_fee: "保單維護費（每月）", vul_paid_minus_withdrawn_floor: "身故給付不低於已繳保費", annuity_start_year: "最早開始領年金", issue_age_max: "最高投保年齡", free_switches: "每年免費轉換" };
  const S = { type: null, baseId: null, base: null, patch: {}, premium: 1500000, currency: "TWD", r: 0, hold: 10, age: null, sum_insured: null, similar: false, open: {}, asked: {}, seq: 0, ai: { marks: {}, snaps: [], redo: [], log: [] } };   // 換頁回來時保留草稿；ai：AI 改過的列、上一步與下一步的快照（各最多 50 個，F128）、使用者的決定（下載紀錄用）
  let box = null, openCompare = null, res = null, cat = null, pending = null;
  const PC = () => window.PositionCore, PD = () => window.PositionDrafts, clone = (x) => JSON.parse(JSON.stringify(x == null ? {} : x)), DRAFTS = "radar-position-drafts-v1", SNAPS = 50;
  const scenario = () => ({ premium: S.premium, currency: S.currency, r: S.r, hold: S.hold, age: S.age, sum_insured: S.sum_insured });   // r、hold：試算條件（F124）
  const stateNow = () => ({ type: S.type, base_id: S.baseId, patch: clone(S.patch), scenario: scenario() });
  const rowOf = (k) => (k.startsWith("rules.") ? null : PC().PATCH_ROW[k] || k);
  const keysOf = (p) => Object.keys(p).flatMap((k) => (k === "rules" ? Object.keys(p.rules || {}).map((r) => "rules." + r) : [k]));
  const hhmm = (ms) => new Date(ms).toTimeString().slice(0, 5);

  // ================= 顯示 =================
  const num = (x, d = 3) => (+(+x).toFixed(d)).toLocaleString("en-US", { maximumFractionDigits: d }), pct = (x, d = 2) => (x * 100).toFixed(d) + "%", miss = (k = "條款未載明") => `<span class="cx-miss">${t(k)}</span>`;
  const unit = (f, v) => (f.unit === "%" ? num(v) + "%" : f.unit === "ratio" ? pct(v) : f.unit === "年" ? (f.key === "annuity_start_year" ? t("第 {n} 週年", { n: num(v) }) : t("{n} 年", { n: num(v) })) : f.unit === "歲" ? t("{n} 歲", { n: num(v) }) : f.unit === "次" ? t("{n} 次", { n: num(v) }) : num(v));
  const label = (f) => (f.key === "riy10" ? t("每年持有成本（持有 {n} 年後解約）", { n: S.hold }) : t(LABEL[f.key] || f.label));
  /** 結尾的短括號不從中間斷行（「7.5%／6.5%／5.5%」換行後接「（第 1–3 年）」、列名「每年持有成本」換行後接「（持有 10 年後解約）」）；回 HTML */
  const nw = (x) => { const m = String(x).match(/^(.+?)(（[^（）]{1,14}）)$/); return m ? `${esc(m[1])}<span class="pt-nw">${esc(m[2])}</span>` : esc(x); };
  /** 解約費用率逐年寫（F139）：L＝最後一個有收的年度；都一樣「1%（第 1–4 年）」；L ≤ 6 全列「3%／2%／1%（第 1–3 年）」；L > 6 列前 3 年「6%／5%／4%…（共 7 年）」 */
  function surrText(a) {
    const l = a.slice(0, 10).map((x) => +x || 0), L = l.map((x) => x > 0).lastIndexOf(true) + 1, p = (x) => num(x) + "%";
    if (!L) return t("無");
    if (l.slice(0, L).every((x) => x === l[0])) return L === 1 ? t("{x}（第 1 年）", { x: p(l[0]) }) : t("{x}（第 1–{n} 年）", { x: p(l[0]), n: L });
    return L <= 6 ? t("{x}（第 1–{n} 年）", { x: l.slice(0, L).map(p).join("／"), n: L }) : t("{x}…（共 {n} 年）", { x: l.slice(0, 3).map(p).join("／"), n: L });
  }
  /** 一格的值（純文字）；沒有值回 null */
  function text(f, s) {
    if (f.key === "riy10") return s.cost.computable && s.cost.riy ? pct(s.cost.riy[s.cost.hold || 10]) : null;
    const c = s.cells[f.key]; if (!c || c.state === "unstated") return null;
    if (f.key === "surrender_y1" && s.surrender_by_year) return surrText(s.surrender_by_year);
    if (f.kind === "binary") return c.state === "none" ? t("無") : c.text ? R.cellText(c.text) : t("有");
    if (f.unit && f.better && c.money !== undefined) { if (c.state === "none") return t("無"); const k = c.money[s.currency] !== undefined ? s.currency : Object.keys(c.money)[0]; return (k === "*" ? s.currency || "" : k) + " " + num(c.money[k]); }
    if (c.v == null) return null; if (f.kind === "set") return c.v.map((x) => t(x)).join("／"); if (f.kind === "category") return t(f.names[c.v]);
    if (f.key === "front_load_max" && s.load_range && s.load_range[0] !== s.load_range[1]) return `${num(s.load_range[0])}–${num(s.load_range[1])}%`;
    return c.v === 0 ? t("無") : unit(f, c.v);
  }
  const why = (s) => (s.cost.computable ? (s.cost.lapsed ? t("第 {n} 個月就因為扣費用完而停效", { n: s.cost.lapsed.month }) : null) : t("缺：{x}", { x: s.cost.missing_labels.map((x) => t(x)).join("、") }));
  function show(f, s) {
    const x = text(f, s); if (x != null) return `<span class="cx-v" data-i18n-skip>${nw(x)}</span>${f.key === "riy10" ? info(s.cost.notes.map((n) => t(n))) : info(s.cells[f.key].note && t(s.cells[f.key].note))}`;
    return f.key === "riy10" ? miss("無法試算") + info(why(s)) : miss() + info(s.cells[f.key] && s.cells[f.key].note && s.cells[f.key].note !== "草稿沒填" && t(s.cells[f.key].note));
  }

  // ---------- 市場位置 ----------
  const seg = (l, rg) => `${rg ? `<div class="pt-mk">` : ""}<div class="pt-seg">${l.filter(([, n]) => n > 0).map(([c, n, x]) => `<span class="${c}" style="flex-grow:${n}">${esc(x === undefined ? String(n) : x)}</span>`).join("")}</div>${rg ? `<span class="pt-rg"><span>${esc(rg[0])}</span><b data-i18n-skip>${esc(rg[1])}</b></span></div>` : ""}`;
  const money = (f, v) => (f.unit === "ratio" || ["%", "年", "歲", "次"].includes(f.unit) ? unit(f, v) : num(v));
  function market(f) {
    const s = f.peers; if (!s.n_known) return miss();
    if (f.kind === "binary") return seg([[f.draft === true ? "eq" : "", s.yes, t("有 {n}", { n: s.yes })], [f.draft === false ? "eq" : "", s.no, t("無 {n}", { n: s.no })]]);
    if (f.kind === "category") { const same = f.draft ? s.counts[f.draft] || 0 : 0; return f.draft ? seg([["eq", same, t("相同 {n}", { n: same })], ["", s.n_known - same, t("不同 {n}", { n: s.n_known - same })]]) : esc(top(Object.entries(s.counts).map(([k, n]) => [t(f.names[k]), n]))); }
    if (f.kind === "set") return `<span data-i18n-skip>${esc(top(Object.entries(s.items).map(([k, n]) => [t(k), n])))}</span>`;
    const v = s.values ? s.values.map((x) => x.value) : [s.min, s.max], a = Math.min(...v), b = Math.max(...v);
    const rg = [t("{t}險類市場全距", { t: t((TYPES.find(([k]) => k === S.type) || [, ""])[1]) }), a === b ? money(f, a) : `${money(f, a)} – ${money(f, b)}`], p = s.position || s.position_few;   // 全距：滑鼠移到長條上，從長條右邊滑出來
    return seg(p ? [["lo", p.below, t("高於 {n}", { n: p.below })], ["eq", p.equal, t("相同 {n}", { n: p.equal })], ["", p.above, t("低於 {n}", { n: p.above })]] : [["", s.n_known, t("{n} 個系列", { n: s.n_known })]], rg);
  }
  const top = (l) => l.sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, n]) => `${k} ${n}`).join("・");
  const CO = (id) => { const x = cat.find((p) => p.company === id); return x ? x.company_name : id; };
  function openMarket(f) {
    const s = f.peers, rows = [], add = (a, b) => b != null && b !== "" && rows.push([t(a), b]);
    add("草稿", text(f, res.after.side));
    const p = s.position || s.position_few; if (p) { add("草稿高於", t("{n} 個系列", { n: p.below })); add("草稿相同", t("{n} 個系列", { n: p.equal })); add("草稿低於", t("{n} 個系列", { n: p.above })); }
    if (s.min != null) { add("最低", money(f, s.min)); add("中位數", money(f, s.median)); add("最高", money(f, s.max)); } if (s.q1 != null) add("中間一半", `${money(f, s.q1)}–${money(f, s.q3)}`);
    if (f.kind === "binary") { add("有", t("{n} 個系列", { n: s.yes })); add("無", t("{n} 個系列", { n: s.no })); }
    for (const [k, n] of Object.entries(s.counts || s.items || {}).sort((a, b) => b[1] - a[1])) add(f.names ? f.names[k] : k, t("{n} 個系列", { n }));
    if (s.n > s.n_known) add(f.unit === "ratio" ? "無法試算" : "條款未載明", t("{n} 個系列", { n: s.n - s.n_known }) + "：" + Object.entries(s.missing_by_company).map(([c, n]) => `${t(CO(c))} ${n}`).join("、"));
    const list = s.company_medians ? [["各公司中位數", Object.entries(s.company_medians).sort((a, b) => a[1] - b[1]).map(([c, v]) => [t(CO(c)), money(f, v)])]] : s.values ? [["各系列", s.values.map((x) => [`${t(CO(x.company))}｜${x.name}`, money(f, x.value)])]] : [];
    R.openSheet({ title: label(f) + info(s.notes.map((n) => t(n))), cls: "cx-sheet", body: `<dl class="cx-dl">${rows.map(([a, b]) => `<dt>${esc(a)}</dt><dd data-i18n-skip>${esc(b)}</dd>`).join("")}</dl>${list.map(([h, l]) => `<div class="cx-info"><h3>${t(h)}</h3><dl class="cx-dl">${l.map(([a, b]) => `<dt>${esc(a)}</dt><dd data-i18n-skip>${esc(b)}</dd>`).join("")}</dl></div>`).join("")}` });
  }
  function openCell(f, s) {
    const c = s.cells[f.key] || {}, src = c.source, rows = [[t("商品"), name(s.name)], ...(f.key === "riy10" ? [] : [[t("來源"), src ? t({ prospectus: "商品說明書", registry: "保險業公開資訊觀測站" }[src.kind] || "保單條款") : "—"], [t("頁碼"), src && src.page ? t("第 {n} 頁", { n: src.page }) : "—"]])];
    if (f.key === "riy10" && s.cost.computable && s.cost.riy) for (const y of Object.keys(s.cost.riy).map(Number).sort((a, b) => a - b)) rows.push([t("持有 {n} 年後解約", { n: y }), pct(s.cost.riy[y])]);
    R.openSheet({ title: label(f), cls: "cx-sheet", body: `<div class="cx-big long">${show(f, s)}</div><dl class="cx-dl">${rows.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join("")}</dl>${s.src && f.key !== "riy10" ? `<div class="cx-src"><button type="button" class="linklike cx-src-a" id="ptSrc">${t(src && src.kind === "prospectus" ? "說明書原文" : "條款原文")}</button></div>` : ""}`,
      mount: (el) => { const b = el.querySelector("#ptSrc"); if (b) b.onclick = () => openSrc(f, s, src); } });
  }
  // 原文在網站裡的 PDF 檢視器開（F121：原本另開保險公司的網址）；比較表有同一格的螢光筆就一起畫（欄位對照 QKEY）
  const QKEY = { front_load_max: "front_fee", acct_fee_total: "account_fee", maint_fee: "maint_fee", bonus: "bonus", loan_ratio: "loan_ratio", issue_age_max: "issue_age", min_premium: "min_amount", gmdb_va: "min_guarantee", coverage_end_age: "coverage_end", db_types: "death_type", currencies: "currency", premium_mode: "pay_term", fund_payout_rate: "payout", free_switches: "switch_fee" };
  async function openSrc(f, s, src) {
    const doc = src && src.kind === "prospectus" ? "prospectus" : "clause", page = (src && src.page) || 1;
    const all = await API.compareQuotes().then((r) => r.data || {}, () => ({})), q = QKEY[f.key] && (all[s.id] || {})[QKEY[f.key]];
    const hl = q && q.hl && q.page === page && (q.doc || "clause") === doc ? q.hl : null;
    R.openClausePdf({ pid: s.id, doc, page, url: doc === "clause" ? s.src : null, name: `${t(doc === "prospectus" ? "說明書" : "條款")}｜${s.name}`, hl });
  }
  // ================= 草稿的輸入格 =================
  const input = (k, v, u) => `<div class="pt-in"><input type="text" inputmode="decimal" autocomplete="off" data-k="${k}" value="${v == null ? "" : num(v, 4)}">${u ? `<span>${esc(u)}</span>` : ""}</div>`;
  const select = (k, l, v) => `<div class="pt-in"><select data-k="${k}"><option value="" aria-label="${t("沒填")}"></option>${l.map(([a, b]) => `<option value="${esc(a)}" ${String(a) === String(v) ? "selected" : ""}>${esc(t(b))}</option>`).join("")}</select></div>`;
  const multi = (k, l, v) => `<div class="pt-pop"><button type="button" class="pt-pick" data-pop="${k}" aria-expanded="false">${v && v.length ? `<span data-i18n-skip>${esc(v.map((x) => t(x)).join("／"))}</span>` : "&nbsp;"}</button><div hidden>${l.map((x) => `<label><input type="checkbox" data-multi="${k}" value="${esc(x)}" ${v && v.includes(x) ? "checked" : ""}>${esc(t(x))}</label>`).join("")}</div></div>`;
  const years = (f, s) => { const x = text(f, s); return `<div class="pt-in"><button type="button" class="pt-pick" data-fill="${f.key}" aria-label="${label(f)}">${x == null ? "&nbsp;" : `<span data-i18n-skip>${nw(x)}</span>`}</button>${x == null ? "" : info(s.cells[f.key].note && t(s.cells[f.key].note))}</div>`; };   // 逐年填的欄位：點了展開、跳到第 1 年
  const draft = () => res.after_draft;
  const tiersOf = () => { const l = draft().fees.load, c = res.after.side.currency; return l ? (l.tiers[c] ? [c, l.tiers[c]] : l.tiers["*"] ? ["*", l.tiers["*"]] : Object.entries(l.tiers)[0]) : null; };
  // 缺的費用 → [要展開的列, 要填的格子]
  const FILL = { premium: [null, "premium"], premium_load_tiers: ["front_load_max", "premium_load_pct", "tier|0"], acct_fee_by_year: ["acct_fee_total", "acct|0"], surrender_by_year: ["surrender_y1", "surr|0"], maint_fee: [null, "maint_fee"] };
  const toFill = (s) => (s.cost.computable ? [] : s.cost.missing.filter((k) => FILL[k]));
  function goFill(k) { const [row, ...keys] = FILL[k]; if (row) S.open[row] = true; draw(); const el = keys.map((x) => box.querySelector(`[data-k="${x}"]`)).find(Boolean); if (el) { el.scrollIntoView({ block: "center", behavior: "smooth" }); el.focus({ preventScroll: true }); el.select(); } }
  function editor(f) {
    const s = res.after.side, c = s.cells[f.key] || {}, T = tiersOf();
    switch (f.key) {
      case "riy10": return s.cost.computable && s.cost.riy ? `<span class="pt-big">${show(f, s)}</span>` : toFill(s).length ? `<button type="button" class="btn pt-go" data-go>${t("尚缺 {n} 欄", { n: toFill(s).length })}</button>` : show(f, s);
      case "front_load_max": return T && T[1].length > 1 ? show(f, s) : input("premium_load_pct", c.v, "%");
      case "acct_fee_total": case "surrender_y1": return years(f, s);
      case "surrender_years": case "load_structure": return text(f, s) == null ? "" : show(f, s);
      case "bonus": return select("bonus", [["1", "有"], ["0", "無"]], c.state === "unstated" ? "" : c.state === "none" ? "0" : "1");
      case "gmdb_va": case "vul_paid_minus_withdrawn_floor": return select(f.key, [["1", "有"], ["0", "無"]], c.state === "unstated" ? "" : c.state === "none" ? "0" : "1");
      case "db_types": return multi(f.key, DB, c.v); case "currencies": return multi(f.key, CURS, c.v);
      case "premium_mode": return select(f.key, Object.entries(f.names), c.v);
      case "maint_fee": case "min_premium": return input(f.key, c.v, s.currency || "");
      default: return input(f.key, c.v, { "%": "%", 歲: t("歲"), 次: t("次"), 年: t(f.key === "annuity_start_year" ? "週年" : "年") }[f.unit] || "");
    }
  }
  /** 可以展開的列：[列標題, 草稿格, 競品格(side)] */
  function subs(f) {
    const s = res.after.side, dash = "", year = (k, arr, u) => Array.from({ length: 10 }, (_, i) => [t("第 {n} 年", { n: i + 1 }), input(`${k}|${i}`, arr ? arr[i] : null, u), (x) => { const a = k === "acct" ? x.acct_by_year : x.surrender_by_year; return a ? (a[i] ? `<span data-i18n-skip>${num(a[i])}%</span>` : t("無")) : miss(); }]);
    if (f.key === "riy10") return [1, 3, 5, 10].filter((y) => y !== S.hold).map((y) => { const g = (x) => (x.cost.computable && x.cost.riy ? pct(x.cost.riy[y]) : "—"); return [t("持有 {n} 年後解約", { n: y }), g(s), g]; });
    if (f.key === "acct_fee_total") return year("acct", s.acct_by_year, t("%／月")); if (f.key === "surrender_y1") return year("surr", s.surrender_by_year, "%");
    if (f.key === "front_load_max") { const T = tiersOf(); return T && T[1].length > 1 ? T[1].map(([min, r], i) => [min ? t("{n} 起", { n: num(min) }) : t("最低一級"), input(`tier|${i}`, r, "%"), () => dash]) : null; }
    if (f.key === "bonus" && s.cells.bonus.state === "value") { const it = ((draft().fees.bonus || {}).items || []).filter((b) => b.type !== "fixed"); return it.length > 1 ? null : [[t("從第幾年開始"), input("bfrom", it[0] ? it[0].from : S.bfrom), () => dash], [t("每年給"), input("brate", it[0] ? (it[0].type === "month_av" ? it[0].rate * 12 : it[0].rate) : S.brate, "%"), () => dash]]; }
    return null;
  }
  const yes = (v) => (v === "" ? null : v === "1");
  /** 輸入格的鍵與值 → applyPatch 的 patch */
  function patchOf(k, raw) {
    const x = raw.replace(/[,，\s%]/g, ""), n = x === "" || !(+x >= 0) ? null : +x, s = res.after.side, [g, i] = k.split("|");
    if (g === "acct" || g === "surr") { const a = ((g === "acct" ? s.acct_by_year : s.surrender_by_year) || Array(10).fill(0)).slice(); a[+i] = n || 0; return { [g === "acct" ? "acct_fee_by_year" : "surrender_by_year"]: a }; }
    if (g === "tier") { const [c, l] = tiersOf(), all = JSON.parse(JSON.stringify(draft().fees.load.tiers)); all[c] = l.map((x, j) => (j === +i ? [x[0], n || 0] : x)); return { premium_load_tiers: all }; }
    if (k === "bonus") { S.bfrom = S.brate = undefined; if (raw === "1") S.open.bonus = true; return { bonus: raw === "" ? null : raw === "0" ? [] : true }; }
    if (k === "bfrom" || k === "brate") { const it = ((draft().fees.bonus || {}).items || [])[0] || {}; const from = k === "bfrom" ? n : it.from ?? S.bfrom, rate = k === "brate" ? n : it.type === "month_av" ? it.rate * 12 : it.rate ?? S.brate; S.bfrom = from; S.brate = rate; return { bonus: from > 0 && rate > 0 ? [{ type: "avg_av", from, to: null, rate }] : true }; }
    if (k === "gmdb_va" || k === "vul_paid_minus_withdrawn_floor") return { [k]: yes(raw) };
    if (k === "premium_mode") return { premium_mode: raw || null };
    return { [k]: n };
  }

  // ================= 法規 =================
  // 法規參考（F140）：一組、預設收合；同一張清單依觸發、缺資料、提醒、沒有觸發排序。舊的四組（RG：觸發／缺資料／提醒／沒有觸發）停用
  const RULE_ORDER = ["triggered", "no_data", "reminder", "not_triggered"], RULE_OPEN = "rules";
  function ruleInput(k) {
    if (k === "age" || k === "sum_insured") return `<label>${t(k === "age" ? "到達年齡" : "保額（{c}）", { c: res.after.side.currency || S.currency })}<input type="number" min="0" data-sc="${k}" data-k="sc:${k}" value="${S[k] ?? ""}"></label>`;
    const P = window.PositionRules, ty = P.INPUT_TYPES[k], v = (draft().rules || {})[k];
    const ctl = Array.isArray(ty) || !ty ? (() => { const l = ty || [["是", true], ["否", false]]; return `<select data-rule="${k}" data-k="rule:${k}"><option value="" aria-label="${t("沒填")}"></option>${l.map(([a, b], i) => `<option value="${i}" ${JSON.stringify(b) === JSON.stringify(v) ? "selected" : ""}>${esc(t(a))}</option>`).join("")}</select>`; })()
      : `<input type="${ty === "number" ? "number" : "text"}" step="any" data-rule="${k}" data-k="rule:${k}" value="${v == null ? "" : esc(Array.isArray(v) ? v.join("、") : v)}">`;
    return `<label>${esc(t(P.INPUTS[k]))}${ctl}</label>`;
  }
  function readRule(el) { const k = el.dataset.rule, ty = window.PositionRules.INPUT_TYPES[k], x = el.value.trim(); if (x === "") return { [k]: null }; if (!ty) return { [k]: x === "0" }; if (Array.isArray(ty)) return { [k]: ty[+x][1] }; if (ty === "number") return { [k]: +x }; if (ty === "list") { const l = x.split(/[、,，\s／/]+/).map(Number).filter((n) => !isNaN(n)); return { [k]: l.length ? l : null }; } return { [k]: x }; }
  function rules() {
    const r = res.after.rules, n = (S.similar ? res.after.similar.list.length : 0) + 2; for (const x of r.results) S.asked[x.id] = [...new Set((S.asked[x.id] || []).concat(x.ask))];
    const list = RULE_ORDER.flatMap((k) => (k === "reminder" ? r.reminders : r.results.filter((x) => x.result === k))); if (!list.length) return "";
    const row = (x) => { const ask = S.asked[x.id] || [], lack = (x.need || []).filter((q) => !x.ask.length); return `<tr class="cx-r pt-rule"><th scope="row" class="cx-rh">${esc(x.article || t("沒有規定"))}</th><td colspan="${n}">${x.result === "triggered" ? `<span class="pt-over">${t("可能不符")}</span>` : ""}<span>${esc(t(x.message))}</span>${info(x.verified === false && t("條文還沒跟原文核對，先當提醒"), x.detail && x.detail.ratio && t("算出來 {a}%，最低 {b}%", { a: x.detail.ratio, b: x.detail.min }), lack.length && t("缺：{x}", { x: lack.map((q) => t(q)).join("、") }))}${x.url ? ` <a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${t("條文")}</a>` : ""}${ask.length ? `<div class="pt-rq">${ask.map(ruleInput).join("")}</div>` : ""}</td></tr>`; };
    const on = !!S.open[RULE_OPEN];
    return `<tr class="cx-g cx-none"><th colspan="${n + 1}" scope="rowgroup"><span><button type="button" class="cx-x" data-open="${RULE_OPEN}" aria-expanded="${on}">${CARET}${t("法規參考（{n}）", { n: list.length })}</button></span></th></tr>${on ? list.map(row).join("") : ""}`;
  }

  // ================= 整頁 =================
  /** 「相似 n%」怎麼算的（滑鼠移上去看）：每一項扣幾分，加起來剛好是 100% 減掉相似度 */
  function simNote(x, by) {
    const A = res.after, w = A.similar.weights, f = (k) => by.get(k), val = (k, s) => (k === "riy1" ? pct(s.cost.riy[1]) : text(f(k), s)) ?? "—", diff = x.parts.filter((p) => p.contribution > 0), same = x.parts.filter((p) => !(p.contribution > 0)), names = (l) => l.map((k) => label(f(k))).join("、");
    const all = Math.round(x.distance * 1000), cut = diff.map((p) => Math.floor(p.contribution * 1000 + 1e-6)), order = diff.map((p, i) => [p.contribution * 1000 - cut[i], i]).sort((a, b) => b[0] - a[0]); for (let i = 0, left = all - cut.reduce((a, b) => a + b, 0); i < left && order.length; i++) cut[order[i % order.length][1]]++;   // 取到 0.1%，尾數分給差最多的，合計才會對
    const one = (n) => (n / 10).toFixed(1) + "%";
    return [t("從 100% 開始，跟草稿不一樣的規格會扣分："), ...diff.map((p, i) => `${label(f(p.key))}\t${val(p.key, A.side)} → ${val(p.key, x.side)}\t${cut[i] ? "−" + one(cut[i]) : "−<0.1%"}`), t("100% − {a} ＝ {b}", { a: one(all), b: one(1000 - all) }),
      same.length && t("一樣，不扣分：{x}", { x: names(same.map((p) => p.key)) }), x.not_compared.length && t("有一邊沒寫，不比：{x}", { x: names(x.not_compared) }),
      t("占比：費用 {a}%、保證與給付 {b}%、計價幣別 {c}%、其他 {d}%。不比的項目，占比分給其他項目。", { a: w.cost * 100, b: w.guarantee * 100, c: w.currency * 100, d: w.other * 100 }), t("數字看的是在市場上的排名差多少，差越遠扣越多；選項不同就把那一項扣完。")].filter(Boolean).join("\n");
  }
  const edited = () => Object.keys(S.patch).length > 0;
  /** 每年持有成本的圓框 i（F138）：用畫面上方的試算條件寫；算法同 js/position-core.js costOf() */
  function riyNote() {
    const v = { r: num(+(S.r * 100).toFixed(4), 2), cur: S.currency, p: S.premium ? S.premium.toLocaleString("en-US") : "—", n: S.hold };
    return [t("假設投資報酬率為 {r}%、躉繳 {cur} {p}、持有 {n} 年後解約，將保費費用、帳戶管理費、保單維護費與解約費用合計（扣除加值給付）後，換算為平均每年減少的報酬率（年化）。", v),
      t("於第 {n} 年末解約時，扣除第 {n} 年之解約費用。", v), t("數值依下方費用明細試算，非保險公司提供之數字。"), t("未計入投資標的本身的費用、保險成本、身故保證費用與匯率變動。")];
  }
  /** 試算條件（F124）：投資報酬率 -50%～50%（空白當 0），持有 1～10 年（條款的費用表只到第 10 年）；填錯就回到原本的值 */
  function setCond(k, raw) {
    const x = String(raw).normalize("NFKC").replace(/[%％\s,]/g, ""), n = x === "" ? (k === "r" ? 0 : NaN) : +x;
    if (k === "r" && Number.isFinite(n) && n >= -50 && n <= 50) { snap("user", ["r"]); S.r = +(n / 100).toFixed(6); }
    else if (k === "hold" && Number.isInteger(n) && n >= 1 && n <= 10) { snap("user", ["hold"]); S.hold = n; }
    else { R.toast(t(k === "r" ? "投資報酬率請填 -50 到 50" : "持有年數請填 1 到 10")); return draw(); }
    run();
  }
  function draw() {
    const A = res.after, near = A.similar.list, sides = S.similar ? near : [], by = new Map(A.fields.map((f) => [f.key, f])), diff = new Set(S.baseId ? res.fields.map((f) => f.key) : []), m = A.market, b = cat.find((p) => p.id === S.baseId);
    const tip = document.querySelector("#tip .tip-i"); if (tip) R.tip.hide();
    const old = box.querySelector(".cx"), keep = old ? [old.scrollTop, old.scrollLeft] : [0, 0], focus = document.activeElement && box.contains(document.activeElement) ? document.activeElement.dataset.k || (document.activeElement.dataset.open && "open:" + document.activeElement.dataset.open) : null, pop = box.querySelector("[data-pop][aria-expanded=true]"), popKey = pop && pop.dataset.pop;
    const marketNote = [t("{n} 個競品系列，不含法巴。同一個系列的外幣版、台幣版與甲乙型算一個。", { n: m.peers }), t("只算銀行架上找得到，或三年內核備過的商品。"), t("拿草稿的數字跟市場上每一個系列比：「高於 32」是草稿比其中 32 個系列高，「低於 13」是草稿比其中 13 個系列低。"), t("{n} 個系列可以試算費用。", { n: m.cost_computable.peers }), t("已收錄 {n} 家公司，還沒收錄：{x}。", { n: m.companies.length, x: m.not_collected.map((x) => t(x)).join("、") }), t("資料日期 {d}", { d: A.as_of })];
    const head = `<tr><th class="cx-corner" scope="col"></th><th scope="col" class="cx-h self pin pt-d"><span class="cx-co">${t("草稿")}</span><span class="cx-name" style="display:block">${b ? name(b.name) : t("空白草稿")}${info(t("「無」是確定不提供，會拿去跟市場比。"), t("空白是還沒決定，先不比，也不會當成「無」或 0。"))}</span></th><th scope="col" class="cx-h pt-m"><span class="cx-co">${t("市場")}</span><span class="cx-name" style="display:block">${t("市場位置")}${info(marketNote)}</span></th>${sides.map((x) => `<th scope="col" class="cx-h"><span class="cx-co">${esc(t(CO(x.company)))}<span class="cx-tag cx-sc pt-sim" tabindex="0" data-info="${esc(simNote(x, by))}">${t("相似 {n}%", { n: Math.round((1 - x.distance) * 100) })}</span></span><span class="cx-name" tabindex="0">${name(x.name)}</span><div class="cx-hact">${x.side.src ? `<a class="cx-hb" href="${esc(x.side.src)}" target="_blank" rel="noopener noreferrer">${t("開啟條款原文")}</a>` : ""}<button type="button" class="cx-hb" data-from="${esc(x.id)}">${t("設為草稿")}</button></div></th>`).join("")}</tr>`;
    let body = "";
    for (const [g, keys] of GROUPS) {
      body += `<tr class="cx-g"><th colspan="${sides.length + 3}" scope="rowgroup"><span>${t(g)}</span></th></tr>`; let detail = false;
      for (const k of keys) { const f = by.get(k); if (!f) continue; const sub = subs(f), on = !!S.open[k], ch = diff.has(k), was = ch && res.before ? text(f, res.before.side) : null, now = text(f, A.side);
        const note = k === "front_load_max" ? info(t("分級收費的，用最高的一級跟市場比。")) : k === "riy10" ? info(riyNote()) : k === "surrender_y1" ? info(t("市場位置以第 1 年的費率比較。")) : "";
        const cls = k === "riy10" ? "pt-sum" : g === "費用" ? "pt-det" : "";   // 費用組（F138）：第一列是總結列，其他是費用明細
        if (cls === "pt-det" && !detail) { detail = true; body += `<tr class="pt-sub"><th colspan="${sides.length + 3}" scope="rowgroup"><span>${t("費用明細")}</span></th></tr>`; }
        body += `<tr class="cx-r ${cls} ${ch ? "diff" : ""}"><th scope="row" class="cx-rh"><span class="pt-rh">${sub ? `<button type="button" class="cx-x" data-open="${k}" aria-expanded="${on}">${CARET}<span>${nw(label(f))}</span></button>` : `<span>${nw(label(f))}</span>`}${note}</span></th><td class="cx-c self pin pt-d${S.ai.marks[k] ? " pt-ai" : ""}">${was != null && was !== now ? `<span class="pt-was" data-i18n-skip>${esc(was)}</span>` : ""}${editor(f)}${aiNote(k)}</td><td class="cx-c pt-m" data-mk="${k}" tabindex="0">${market(f)}</td>${sides.map((x, i) => `<td class="cx-c" data-cell="${k}|${i}" tabindex="0">${show(f, x.side)}</td>`).join("")}</tr>`;
        if (sub && on) body += sub.map(([l, d, c]) => `<tr class="cx-yr ${cls}"><th scope="row" class="cx-rh">${esc(l)}</th><td class="cx-c self pin pt-d">${d}</td><td class="cx-c pt-ro"></td>${sides.map((x) => `<td class="cx-c pt-ro">${c(x.side)}</td>`).join("")}</tr>`).join(""); }
    }
    box.innerHTML = `<div class="cx-pick"><div class="pt-set">
        <label class="pt-money pt-type"><select data-type aria-label="${t("險種")}">${TYPES.map(([k, l]) => `<option value="${k}" ${S.type === k ? "selected" : ""}>${t(l)}</option>`).join("")}</select></label>
        <div class="cx-add" id="ptBase"><button class="btn cx-add-b ${b && b.is_self ? "self" : ""}" type="button" aria-expanded="false">${b ? `<b>${t(b.company_name)}</b><span class="cx-chip-n">${name(b.name)}</span>` : t("空白草稿")}${CARET}</button><div class="cx-add-pop" hidden><input type="search" placeholder="${t("搜尋公司、商品名稱或代碼")}" aria-label="${t("搜尋")}"><div class="cx-add-list" role="listbox"></div></div></div>
        <label class="pt-money"><span>${t("躉繳保費")}</span><input type="text" inputmode="numeric" data-k="premium" value="${S.premium ? S.premium.toLocaleString("en-US") : ""}"><select data-k="currency" aria-label="${t("幣別")}">${["TWD", "USD"].map((c) => `<option ${S.currency === c ? "selected" : ""}>${c}</option>`).join("")}</select></label>
        <label class="pt-money pt-cond"><span>${t("投資報酬率")}</span><input type="text" inputmode="decimal" data-k="r" value="${num(+(S.r * 100).toFixed(4), 2)}"><em>%</em></label>
        <label class="pt-money pt-cond"><span>${t("持有")}</span><input type="number" min="1" max="10" step="1" data-k="hold" value="${S.hold}"><em>${t("年後解約")}</em></label>
        <label class="switch cx-sw"><input type="checkbox" data-sim data-k="similar" ${S.similar ? "checked" : ""}><span class="switch-ui"></span>${t("顯示相似商品")}</label>${S.similar && !near.length ? info(t("草稿填的規格還太少，找不到相似商品。多填幾項就會出現。")) : ""}</div>
        <div class="cx-pick-r cx-bar-l">${edited() ? `<button class="btn" type="button" id="ptReset">${t("回到原版")}</button>` : ""}<button class="btn pt-step" type="button" data-undo aria-label="${t("上一步")}" title="${t("上一步")}" ${S.ai.snaps.length ? "" : "disabled"}><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg></button><button class="btn pt-step" type="button" data-redo aria-label="${t("下一步")}" title="${t("下一步")}" ${S.ai.redo.length ? "" : "disabled"}><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/></svg></button><button class="btn" type="button" data-dsave>${t("儲存當前草稿")}</button><button class="btn" type="button" data-dmanage>${t("管理草稿（{n}）", { n: lib().drafts.length })}</button>${sides.length ? `<button class="btn" type="button" id="ptCmp">${t("加入比較表（{n}）", { n: sides.length + (S.baseId ? 1 : 0) })}</button>` : ""}</div></div>
      <div class="cx-wrap"><div class="cx" style="--n:${sides.length + 2};--lab:16"><table class="cx-t pt-t ${sides.length ? "" : "solo"}"><thead>${head}</thead><tbody>${body}${rules()}</tbody></table></div></div>`;
    const tb = box.querySelector(".cx"); tb.scrollTop = keep[0]; tb.scrollLeft = keep[1];
    bind(by, sides);
    if (popKey) { const p = box.querySelector(`[data-pop="${popKey}"]`); if (p) toggle(p, true); }
    if (focus) { const el = box.querySelector(focus.startsWith("open:") ? `[data-open="${focus.slice(5)}"]` : `[data-k="${CSS.escape(focus)}"]`); if (el) el.focus({ preventScroll: true }); }
    if (R.positionAgent) R.positionAgent.refresh();
  }
  const toggle = (btn, on) => { btn.nextElementSibling.hidden = !on; btn.setAttribute("aria-expanded", String(on)); };
  const q = (s, f) => box.querySelectorAll(s).forEach(f), press = (el, f) => { el.onclick = (e) => { if (!e.target.closest(".ii, a")) f(); }; el.onkeydown = (e) => { if (e.target === el && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); f(); } }; };
  /** 改草稿的唯一入口。meta { by:"user"|"ai", proposal, reasons:{鍵: 理由} }；舊的呼叫點不傳，當使用者改的 */
  function edit(p, meta = {}) {
    const by = meta.by === "ai" ? "ai" : "user", keys = keysOf(p); snap(by, keys);
    for (const k of keys) { const row = rowOf(k); if (!row) continue;
      if (by === "ai") { const f = res && res.after.fields.find((x) => x.key === row); S.ai.marks[row] = { from: f ? text(f, res.after.side) : null, reason: (meta.reasons || {})[k] || "", at: Date.now(), proposal: meta.proposal || null }; }
      else delete S.ai.marks[row]; }
    const { rules: r, ...o } = p; if ("premium_load_pct" in o) delete S.patch.premium_load_tiers; if ("premium_load_tiers" in o) delete S.patch.premium_load_pct; Object.assign(S.patch, clone(o)); if (r) S.patch.rules = Object.assign({}, S.patch.rules, r); return run();
  }
  // ---------- 快照：上一步、下一步（F128） ----------
  // 一步＝改格子、AI 改的、回到原版、開啟草案、改試算條件；存檔、改名、刪除、匯入不算。做了新改動，下一步清空
  const now = (by, keys) => ({ at: Date.now(), by, keys, type: S.type, baseId: S.baseId, patch: clone(S.patch), scenario: scenario(), marks: clone(S.ai.marks) });
  const push = (l, x) => { l.push(x); if (l.length > SNAPS) l.shift(); };
  function snap(by, keys) { push(S.ai.snaps, now(by, keys)); S.ai.redo = []; }
  async function restore(x) {
    const moved = x.type !== S.type || x.baseId !== S.baseId;
    Object.assign(S, { type: x.type || S.type, baseId: x.baseId === undefined ? S.baseId : x.baseId, patch: clone(x.patch), bfrom: undefined, brate: undefined }, x.scenario); S.ai.marks = clone(x.marks);
    if (moved) { S.asked = {}; S.base = (await API.positionDraft(S.baseId ? { id: S.baseId } : { type: S.type })).data; }
    return run();
  }
  function undo() { const x = S.ai.snaps.pop(); if (!x) return; push(S.ai.redo, now("user", x.keys)); S.ai.log.push({ at: Date.now(), type: "undo", keys: x.keys }); return restore(x); }
  function redo() { const x = S.ai.redo.pop(); if (!x) return; push(S.ai.snaps, now("user", x.keys)); S.ai.log.push({ at: Date.now(), type: "redo", keys: x.keys }); return restore(x); }
  // 快捷鍵：游標在輸入格裡打字時交給輸入格自己的復原；有視窗開著時不動
  const typing = (el) => !!el && (el.isContentEditable || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || (el.tagName === "INPUT" && !/^(checkbox|radio|button|submit)$/.test(el.type)));
  document.addEventListener("keydown", (e) => {
    if (!box || !box.isConnected || !(e.metaKey || e.ctrlKey) || e.altKey) return;
    const k = String(e.key).toLowerCase(), fwd = (k === "z" && e.shiftKey) || (k === "y" && e.ctrlKey && !e.metaKey && !e.shiftKey), back = k === "z" && !e.shiftKey;
    if ((!fwd && !back) || typing(e.target)) return;
    if (["layer", "layer2", "cxFx"].some((id) => { const x = document.getElementById(id); return x && x.innerHTML; })) return;
    e.preventDefault(); return fwd ? redo() : undo();
  });
  function aiNote(k) { const m = S.ai.marks[k]; return m ? info(t("原本：{x}", { x: m.from == null ? t("空白") : m.from }), m.reason, t("{time} AI 助手改的", { time: hhmm(m.at) })) : ""; }

  // ---------- 存檔（F125、F126、F129）：只存起點、修改與試算條件；格式與字母規則在 js/position-drafts.js ----------
  const lib = () => { let raw = null; try { raw = localStorage.getItem(DRAFTS); } catch (e) { /* 無痕模式 */ } return PD().parse(raw); };
  const putLib = (l) => { try { localStorage.setItem(DRAFTS, JSON.stringify(l)); return true; } catch (e) { return false; } };
  const dname = (d) => (PD().isDefault(d) ? t("草案{x}", { x: d.letter }) : d.name);
  const stamp = (iso) => { const d = new Date(iso), p = (n) => String(n).padStart(2, "0"); return isNaN(d) ? "" : `${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };
  const cells = (d) => new Set(keysOf(d.patch || {}).map((k) => rowOf(k) || k)).size;
  /** 儲存當前草稿（F125）：存成下一個字母；畫面不變、上一步／下一步不清空 */
  function saveDraft() {
    const r = PD().save(lib(), stateNow());
    if (r.unchanged) { R.toast(t("未檢測到更動")); return null; }
    if (!putLib(r.lib)) { R.toast(t("無法儲存：瀏覽器的儲存空間已滿或已停用")); return null; }
    R.toast(t("已儲存：{x}", { x: dname(r.draft) }), { label: t("管理草稿"), fn: manage }); draw(); return r.draft;
  }
  /** 開啟一份草案：算一步（可以上一步回去）；原版不收錄了就提示，不當機 */
  async function openDraft(id) {
    const d = lib().drafts.find((x) => x.id === id); if (!d) return;
    let base; try { base = (await API.positionDraft(d.base_id ? { id: d.base_id } : { type: d.type })).data; } catch (e) { R.toast(t("原版已不收錄，無法開啟此草案")); return; }
    if (S.type) snap("user", ["草案"]);
    Object.assign(S, { type: d.type, baseId: d.base_id, patch: clone(d.patch), asked: {}, bfrom: undefined, brate: undefined, r: 0, hold: 10 }, d.scenario || {});   // 舊草稿沒存試算條件：用預設
    S.ai.marks = {}; S.base = base; return run();
  }
  // ---------- 管理草稿視窗（F126）：依原版分組；一次只能勾同一個原版；視窗裡不放說明文字 ----------
  const MG = { on: new Set(), edit: null, undo: null, msg: "", timer: 0 };
  function groupTitle(g) {
    if (g === PD().BLANK) return t("空白草稿");
    const b = cat && cat.find((p) => p.id === g); return b ? `${esc(t(b.company_name))}｜${name(b.name)}` : t("原版已不收錄");
  }
  function manage() {
    Object.assign(MG, { on: new Set(), edit: null, undo: null, msg: "" });
    R.openSheet({ title: t("管理草稿"), modal: true, cls: "pt-mg", body: `<div class="pt-mg-b"></div>`, mount: (el) => { MG.el = el; paintMg(); } });
  }
  function note(msg, undoFn) {
    clearTimeout(MG.timer); MG.msg = msg; MG.undo = undoFn || null; paintMg();
    MG.timer = setTimeout(() => { MG.msg = ""; MG.undo = null; if (MG.el && MG.el.isConnected) paintMg(); }, undoFn ? 5000 : 3000);
  }
  function paintMg() {
    const el = MG.el; if (!el || !el.isConnected) return;
    const L = lib(), ids = new Set(L.drafts.map((d) => d.id)); for (const id of [...MG.on]) if (!ids.has(id)) MG.on.delete(id);
    const picked = L.drafts.filter((d) => MG.on.has(d.id)), g0 = picked.length ? PD().groupOf(picked[0]) : null, n = picked.length;
    const groups = [...new Set(L.drafts.slice().sort((a, b) => String(b.at).localeCompare(String(a.at))).map(PD().groupOf))];
    const row = (d) => `<div class="pt-mg-r${MG.on.has(d.id) ? " on" : ""}"><input type="checkbox" data-mg-ck="${esc(d.id)}" aria-label="${esc(dname(d))}" ${MG.on.has(d.id) ? "checked" : ""} ${g0 && PD().groupOf(d) !== g0 ? "disabled" : ""}>
        <span class="pt-mg-n">${MG.edit === d.id ? `<input type="text" data-mg-name value="${esc(d.name)}" maxlength="40" aria-label="${t("草案名稱")}">` : `<span data-i18n-skip>${esc(dname(d))}</span>`}</span>
        <span class="pt-mg-t tnum">${stamp(d.at)}</span><span class="pt-mg-c">${t("{n} 格", { n: cells(d) })}</span>
        <button type="button" class="btn sm" data-mg-open="${esc(d.id)}">${t("開啟")}</button><button type="button" class="btn sm ghost" data-mg-ren="${esc(d.id)}">${t("改名")}</button><button type="button" class="btn sm ghost" data-mg-del="${esc(d.id)}">${t("刪除")}</button></div>`;
    const cmpOk = n && g0 !== PD().BLANK && n + 1 <= window.CompareCore.MAX && cat && cat.some((p) => p.id === g0);
    el.querySelector(".pt-mg-b").innerHTML = `<div class="pt-mg-l">${groups.length ? groups.map((g) => `<section class="pt-mg-g"><h3>${groupTitle(g)}</h3>${PD().inGroup(L, g).map(row).join("")}</section>`).join("") : `<div class="empty">${t("尚無草稿")}</div>`}</div>
      <div class="cx-exp-ft pt-mg-ft"><span class="pt-mg-msg" aria-live="polite">${esc(MG.msg)}${MG.undo ? ` <button type="button" class="linklike" data-mg-undo>${t("復原")}</button>` : ""}</span>
        <button class="btn" type="button" data-mg-imp>${t("匯入")}</button><input type="file" accept=".json,application/json" data-mg-file hidden><button class="btn" type="button" data-mg-exp ${L.drafts.length ? "" : "disabled"}>${t("匯出")}</button>
        <button class="btn primary" type="button" data-mg-cmp ${cmpOk ? "" : "disabled"}>${t("建立比較表（{n}）", { n })}</button></div>`;
    const on = (sel, f) => el.querySelectorAll(sel).forEach(f);
    on("[data-mg-ck]", (c) => (c.onchange = () => { if (c.checked) MG.on.add(c.dataset.mgCk); else MG.on.delete(c.dataset.mgCk); paintMg(); }));
    on("[data-mg-open]", (b) => (b.onclick = () => { R.closeLayer(); openDraft(b.dataset.mgOpen); }));
    on("[data-mg-ren]", (b) => (b.onclick = () => { MG.edit = b.dataset.mgRen; paintMg(); const i = el.querySelector("[data-mg-name]"); if (i) { i.focus(); i.select(); } }));
    on("[data-mg-name]", (i) => { const done = (ok) => { if (MG.edit == null) return; const id = MG.edit; MG.edit = null; if (ok) putLib(PD().rename(lib(), id, i.value)); paintMg(); };
      i.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); done(true); } else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); done(false); } }; i.onblur = () => done(true); });
    on("[data-mg-del]", (b) => (b.onclick = () => { const r = PD().remove(lib(), b.dataset.mgDel); if (!r.removed || !putLib(r.lib)) return; MG.on.delete(r.removed.id); draw();
      note(t("已刪除{x}", { x: dname(r.removed) }), () => { putLib(PD().restore(lib(), r.removed, r.at)); MG.msg = ""; MG.undo = null; draw(); paintMg(); }); }));
    on("[data-mg-undo]", (b) => (b.onclick = () => MG.undo && MG.undo()));
    on("[data-mg-exp]", (b) => (b.onclick = () => { const x = PD().exportFile(lib(), [...MG.on]); R.saveFile(PD().fileName(), new Blob([JSON.stringify(x, null, 2)], { type: "application/json" }), JSON.stringify(x, null, 2)); }));
    const file = el.querySelector("[data-mg-file]");
    on("[data-mg-imp]", (b) => (b.onclick = () => file.click()));
    file.onchange = () => { const f = file.files && file.files[0]; if (!f) return; const rd = new FileReader(); rd.onload = () => importText(String(rd.result || "")); rd.onerror = () => note(t("檔案格式不符")); rd.readAsText(f); file.value = ""; };
    on("[data-mg-cmp]", (b) => (b.onclick = () => { if (!cmpOk) return; const ids = [g0].concat(PD().inGroup(lib(), g0).filter((d) => MG.on.has(d.id)).map((d) => PD().DRAFT_ID + d.id)); R.closeLayer(); openCompare(ids); }));
  }
  function importText(text) {
    let r; try { r = PD().importFile(lib(), text); } catch (e) { return note(t("檔案格式不符")); }
    if (!putLib(r.lib)) return note(t("無法儲存：瀏覽器的儲存空間已滿或已停用"));
    draw(); note(t("已匯入 {n} 份草稿", { n: r.added.length }));
  }
  function bind(by, sides) {
    q("[data-type]", (s) => (s.onchange = () => { if (s.value !== S.type) start(s.value); }));   // 險種：下拉選單（2026-12-16 從三格按鈕改）
    q("[data-open]", (b) => (b.onclick = () => { const k = b.dataset.open; S.open[k] = b.getAttribute("aria-expanded") !== "true"; draw(); }));
    q("[data-fill]", (b) => (b.onclick = () => goFill(b.dataset.fill === "acct_fee_total" ? "acct_fee_by_year" : "surrender_by_year"))); q("[data-go]", (b) => (b.onclick = () => goFill(toFill(res.after.side)[0])));
    q("[data-sim]", (el) => (el.onchange = () => { S.similar = el.checked; draw(); }));
    q("[data-mk]", (td) => press(td, () => openMarket(by.get(td.dataset.mk)))); q("[data-cell]", (td) => press(td, () => { const [k, i] = td.dataset.cell.split("|"); openCell(by.get(k), sides[+i].side); }));
    q("[data-from]", (b) => (b.onclick = () => start(S.type, b.dataset.from)));
    q("[data-pop]", (b) => (b.onclick = () => toggle(b, b.nextElementSibling.hidden)));
    q("[data-multi]", (c) => (c.onchange = () => { const k = c.dataset.multi, l = [...box.querySelectorAll(`[data-multi="${k}"]:checked`)].map((x) => x.value); edit({ [k]: l.length ? l : null }); }));
    q("[data-sc]", (el) => (el.onchange = () => { snap("user", [el.dataset.sc]); S[el.dataset.sc] = el.value === "" ? null : +el.value; run(); })); q("[data-rule]", (el) => (el.onchange = () => edit({ rules: readRule(el) })));
    q("[data-k]", (el) => { if (el.onchange) return; const k = el.dataset.k; el.onchange = () => { if (k === "premium") { snap("user", ["premium"]); S.premium = +el.value.replace(/[^\d.]/g, "") || null; run(); } else if (k === "currency") { snap("user", ["currency"]); S.currency = el.value; run(); } else if (k === "r" || k === "hold") { setCond(k, el.value); } else edit(patchOf(k, el.value.trim())); }; });
    const on = (id, f) => { const b = box.querySelector(id); if (b) b.onclick = f; };
    on("#ptReset", () => { snap("user", keysOf(S.patch)); S.patch = {}; S.ai.marks = {}; S.bfrom = S.brate = undefined; run(); });   // 回到原版：算一步
    q("[data-undo]", (b) => (b.onclick = () => undo())); q("[data-redo]", (b) => (b.onclick = () => redo()));
    q("[data-dsave]", (b) => (b.onclick = () => saveDraft())); q("[data-dmanage]", (b) => (b.onclick = () => manage()));
    on("#ptCmp", () => openCompare([S.baseId].concat(sides.map((x) => x.id)).filter(Boolean)));
    const add = box.querySelector("#ptBase"), ab = add.querySelector("button"), pop = add.querySelector(".cx-add-pop"), inp = pop.querySelector("input"), lst = pop.querySelector(".cx-add-list");
    const list = () => { const k = inp.value.trim(), mk = (s) => (k ? window.SEARCH.mark(s, k) : esc(s)), l = window.SEARCH.rank(cat.filter((p) => p.ptype === S.type), k, (x) => ({ id: x.id, name: x.name, co: x.company, co_name: x.company_name, line: "inv", cur: x.cur })).slice(0, 60);
      lst.innerHTML = (k ? "" : `<button type="button" role="option" data-pick="">${t("空白草稿")}</button>`) + l.map((x) => `<button type="button" role="option" data-pick="${esc(x.id)}"><b>${mk(x.company_name)}</b><span data-i18n-skip>${mk(x.name)}</span></button>`).join(""); lst.querySelectorAll("[data-pick]").forEach((b) => (b.onclick = () => start(S.type, b.dataset.pick || null))); };
    ab.onclick = (e) => { e.stopPropagation(); pop.hidden = !pop.hidden; ab.setAttribute("aria-expanded", String(!pop.hidden)); if (!pop.hidden) { list(); inp.focus(); } };
    inp.oninput = () => { list(); window.SEARCH.load(list); }; inp.onkeydown = (e) => { if (e.key === "Escape") { e.stopPropagation(); pop.hidden = true; ab.focus(); } };
  }
  document.addEventListener("click", (e) => { if (!box || !box.isConnected) return; const p = box.querySelector("#ptBase .cx-add-pop"); if (p && !p.hidden && !e.target.closest("#ptBase")) { p.hidden = true; box.querySelector("#ptBase button").setAttribute("aria-expanded", "false"); } q("[data-pop][aria-expanded=true]", (b) => { if (!b.parentElement.contains(e.target)) toggle(b, false); }); });

  async function run() {
    const n = ++S.seq;
    try {
      const sc = scenario(), r = (await API.positionImpact(S.base, S.patch, sc)).data;
      if (n !== S.seq || !box.isConnected) return; res = r; draw();
    } catch (e) { if (n === S.seq) box.innerHTML = window.UI.errorHTML(e); }
  }
  /** 換險種或起點：id 不給時用那個險種第一張算得出費用的法巴商品，沒有就空白；null ＝ 空白草稿 */
  async function start(type, id) {
    if (id === undefined) { const l = cat.filter((p) => p.ptype === type && p.is_self); id = l.length ? l[0].id : null;
      for (const p of l.slice(0, 8)) { const d = (await API.positionDraft({ id: p.id })).data, e = (await API.positionEvaluate(d, { premium: S.premium, currency: S.currency })).data; if (e.cost.computable) { id = p.id; break; } } }
    Object.assign(S, { type, baseId: id, patch: {}, asked: {}, bfrom: undefined, brate: undefined, ai: { marks: {}, snaps: [], redo: [], log: S.ai.log } });   // 換險種或起點：上一步、下一步清空
    try { S.base = (await API.positionDraft(id ? { id } : { type })).data; await run(); } catch (e) { box.innerHTML = window.UI.errorHTML(e); }
  }
  // 給側欄（js/position-agent.js）用：讀目前的草稿、寫入（只能經 edit）、AI 改過的紀錄
  R.positionState = stateNow;
  R.positionHash = () => PC().stateHash(stateNow());
  R.positionEdit = (p, meta) => edit(p, meta);
  R.positionAI = () => S.ai;
  R.positionRules = () => (res ? res.after.rules : null);   // 側欄的規則清單（G-lite）用目前畫面的檢核結果
  R.positionOpen = (id) => { pending = id; };
  let startAt = null;
  R.positionStart = (id) => { startAt = id; };   // 比較表欄頭的「查看規格定位」（F131）：下次畫商品開發分頁時用這張商品當起點   // 比較表草案欄的「在規格定位開啟」（F127）：下次畫商品開發分頁時載入這份草案
  R.positionDrafts = () => lib();   // 比較表讀這台瀏覽器存的草案（F127）
  R.positionView = async (el, ids, go) => {
    openCompare = go; el.innerHTML = window.UI.loadingHTML();
    box = R.positionAgent ? await R.positionAgent.wrap(el) : el;   // 側欄開著時，表格畫在左邊
    try {
      if (!cat) { const [m, c] = await Promise.all([API.positionMarket(), API.compareCatalog()]), ty = new Map(m.data.series.flatMap((s) => s.record_ids.map((id) => [id, s.product_type]))); cat = c.data.products.filter((p) => ty.has(p.id)).map((p) => Object.assign({}, p, { ptype: ty.get(p.id) })); }
      if (pending) { const id = pending; pending = null; if (lib().drafts.some((d) => d.id === id)) return await openDraft(id); }
      if (startAt) { const p = cat.find((x) => x.id === startAt); startAt = null; if (p) return await start(p.ptype, p.id); }
      if (S.base) return await run();
      const inCmp = ids.map((id) => cat.find((p) => p.id === id)).filter(Boolean), first = cat.find((p) => p.ptype === "VA" && p.is_self), b = inCmp.find((p) => p.is_self) || inCmp[0];   // 起點：比較中的法巴商品；是比較表自己帶出來的預設（第一張變額年金）時，改用算得出費用的
      await (b && b !== first ? start(b.ptype, b.id) : start("VA"));
    } catch (e) { if (box.isConnected) box.innerHTML = window.UI.errorHTML(e); }
  };
})();
