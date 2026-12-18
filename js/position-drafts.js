/* js/position-drafts.js — 規格定位的草案存檔與「原版＋草案」比較表（F125–F129，docs/plan-規格定位草案比較表.md）。純函式，不碰 DOM、不碰 localStorage。
 * 不用打包工具：瀏覽器用 <script> 載入成 window.PositionDrafts（要先載入 position-core.js）；Node 用 import 後讀 globalThis.PositionDrafts。
 *
 *   存檔庫（localStorage radar-position-drafts-v1 的內容，鍵名不改）：{ version: 2, drafts: [草案], next_letter: { 組: 下一個字母的序號 } }
 *     草案：{ id, name, letter, at（存檔時間 ISO）, type, base_id, patch, scenario }；組＝base_id，空白起點是 "_blank"。
 *     F108 的舊格式（陣列，沒有 letter）讀進來時依存檔時間舊到新補字母，name 保留原名（parse）。
 *   save(庫, 目前的草稿, { now, id }) → { lib, draft } 或 { lib, unchanged: "empty"｜"same" }：字母＝這組用過的最大字母的下一個；刪掉的字母不再用。
 *   rename、remove、restore（刪除後復原）、exportFile、importFile（格式不對丟 { code: "bad_format" }）。
 *   addColumns(比較表, 欄, { PC, fx }) → 新的比較表：原版最左、草案依字母排在右邊；草案沒改的格子沿用原版、改過的寫草案的值（source.kind "draft"）。
 *   草案是使用者自己填的方案，不是市場資料：這裡的東西不進任何市場計算（市場位置、相似商品、商品資料庫）。 */
(function (root) {
  "use strict";
  const FORMAT = "radar-position-drafts", VERSION = 1, BLANK = "_blank", PREFIX = "草案", DRAFT_ID = "draft:";
  const TYPES = ["VA", "VUL", "VL"];
  const clone = (x) => JSON.parse(JSON.stringify(x == null ? null : x));
  const stable = (x) => (Array.isArray(x) ? `[${x.map(stable).join(",")}]` : x && typeof x === "object" ? `{${Object.keys(x).filter((k) => x[k] !== undefined).sort().map((k) => JSON.stringify(k) + ":" + stable(x[k])).join(",")}}` : JSON.stringify(x === undefined ? null : x));

  // ---------- 字母：0 → A、25 → Z、26 → AA ----------
  const letterOf = (i) => (i < 26 ? String.fromCharCode(65 + i) : letterOf(Math.floor(i / 26) - 1) + String.fromCharCode(65 + (i % 26)));
  const indexOf = (s) => { if (!/^[A-Z]+$/.test(String(s || ""))) return -1; let n = 0; for (const c of s) n = n * 26 + (c.charCodeAt(0) - 64); return n - 1; };
  const groupOf = (d) => (d && d.base_id) || BLANK;
  const defaultName = (letter) => PREFIX + letter;
  const isDefault = (d) => d.name === defaultName(d.letter);
  const byLetter = (a, b) => indexOf(a.letter) - indexOf(b.letter);
  const newId = () => "d" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  /** 存檔庫的原始字串或物件 → { version, drafts, next_letter }；壞掉的當空的 */
  function parse(raw) {
    let x = raw; if (typeof raw === "string") { try { x = JSON.parse(raw); } catch (e) { x = null; } }
    if (Array.isArray(x)) return migrate(x);
    if (!x || typeof x !== "object" || !Array.isArray(x.drafts)) return { version: 2, drafts: [], next_letter: {} };
    const lib = { version: 2, drafts: x.drafts.filter((d) => d && typeof d === "object" && d.id), next_letter: Object.assign({}, x.next_letter) };
    return lib.drafts.some((d) => indexOf(d.letter) < 0) ? migrate(lib.drafts, lib.next_letter) : lib;
  }
  /** F108 的舊草稿（沒有 letter）：每組依存檔時間舊到新補字母，接在這組已有的字母後面 */
  function migrate(list, next = {}) {
    const lib = { version: 2, drafts: list.filter((d) => d && typeof d === "object" && d.id).map((d) => Object.assign({}, d)), next_letter: Object.assign({}, next) };
    for (const d of lib.drafts) if (indexOf(d.letter) >= 0) bump(lib, groupOf(d), indexOf(d.letter) + 1);
    for (const d of lib.drafts.filter((x) => indexOf(x.letter) < 0).sort((a, b) => String(a.at || "").localeCompare(String(b.at || "")))) {
      const g = groupOf(d), i = nextIndex(lib, g); d.letter = letterOf(i); bump(lib, g, i + 1); if (!d.name) d.name = defaultName(d.letter);
    }
    return lib;
  }
  const bump = (lib, g, n) => { lib.next_letter[g] = Math.max(lib.next_letter[g] || 0, n); };
  const nextIndex = (lib, g) => Math.max(lib.next_letter[g] || 0, ...lib.drafts.filter((d) => groupOf(d) === g).map((d) => indexOf(d.letter) + 1));
  const inGroup = (lib, g) => lib.drafts.filter((d) => groupOf(d) === g).sort(byLetter);
  const latest = (lib, g) => lib.drafts.filter((d) => groupOf(d) === g).sort((a, b) => String(b.at || "").localeCompare(String(a.at || "")) || byLetter(b, a))[0] || null;
  const emptyPatch = (p) => !p || !Object.keys(p).some((k) => p[k] !== undefined && !(k === "rules" && (!p.rules || !Object.keys(p.rules).length)));
  const sameAs = (d, st) => stable({ p: d.patch || {}, s: d.scenario || {} }) === stable({ p: st.patch || {}, s: st.scenario || {} });

  /** 存成下一個字母。state＝R.positionState()：{ type, base_id, patch, scenario }。沒改（patch 空的）或跟這組最新一份一樣 → unchanged */
  function save(lib, state, o = {}) {
    if (emptyPatch(state.patch)) return { lib, unchanged: "empty" };
    const g = groupOf(state), last = latest(lib, g); if (last && sameAs(last, state)) return { lib, unchanged: "same" };
    const i = nextIndex(lib, g), letter = letterOf(i);
    const draft = { id: o.id || newId(), name: defaultName(letter), letter, at: o.now || new Date().toISOString(), type: state.type, base_id: state.base_id || null, patch: clone(state.patch), scenario: clone(state.scenario || {}) };
    const out = { version: 2, drafts: lib.drafts.concat(draft), next_letter: Object.assign({}, lib.next_letter, { [g]: i + 1 }) };
    return { lib: out, draft };
  }
  /** 改名：空白恢復「草案X」 */
  function rename(lib, id, name) {
    const n = String(name == null ? "" : name).replace(/\s+/g, " ").trim().slice(0, 40);
    return Object.assign({}, lib, { drafts: lib.drafts.map((d) => (d.id === id ? Object.assign({}, d, { name: n || defaultName(d.letter) }) : d)) });
  }
  /** 刪除：回傳刪掉的那份與位置，給「復原」用；字母計數器不倒退 */
  function remove(lib, id) {
    const at = lib.drafts.findIndex((d) => d.id === id); if (at < 0) return { lib, removed: null, at: -1 };
    const d = lib.drafts[at], out = { version: 2, drafts: lib.drafts.filter((x) => x.id !== id), next_letter: Object.assign({}, lib.next_letter) }; bump(out, groupOf(d), indexOf(d.letter) + 1);
    return { lib: out, removed: d, at };
  }
  function restore(lib, removed, at) {
    if (!removed || lib.drafts.some((d) => d.id === removed.id)) return lib;
    const l = lib.drafts.slice(); l.splice(Math.max(0, Math.min(at, l.length)), 0, removed); return Object.assign({}, lib, { drafts: l });
  }

  // ---------- 匯出／匯入（F129） ----------
  const pad = (n) => String(n).padStart(2, "0");
  const fileName = (d = new Date()) => `規格定位草稿_${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.json`;
  const FIELDS = ["id", "name", "letter", "at", "type", "base_id", "patch", "scenario"];
  const pickFields = (d) => Object.fromEntries(FIELDS.map((k) => [k, d[k] === undefined ? null : clone(d[k])]));
  /** ids 有給就只匯出那幾份，沒給就全部 */
  function exportFile(lib, ids, now) {
    const on = ids && ids.length ? new Set(ids) : null;
    return { format: FORMAT, version: VERSION, exported_at: now || new Date().toISOString(), drafts: lib.drafts.filter((d) => !on || on.has(d.id)).sort((a, b) => groupOf(a).localeCompare(groupOf(b)) || byLetter(a, b)).map(pickFields) };
  }
  const okDraft = (d) => d && typeof d === "object" && TYPES.includes(d.type) && d.patch && typeof d.patch === "object" && !Array.isArray(d.patch) && (d.base_id == null || typeof d.base_id === "string") && (d.scenario == null || typeof d.scenario === "object");
  /** 匯入：每份給新的 id；同一組本機用過的字母不重複，依檔案裡的順序接在後面；預設名稱跟著新字母改，改過的名稱保留，同組同名加「(2)」 */
  function importFile(lib, file, o = {}) {
    let x = file; if (typeof file === "string") { try { x = JSON.parse(file); } catch (e) { x = null; } }
    if (!x || x.format !== FORMAT || x.version !== VERSION || !Array.isArray(x.drafts) || !x.drafts.every(okDraft)) throw { code: "bad_format", message: "檔案格式不符" };
    let out = { version: 2, drafts: lib.drafts.slice(), next_letter: Object.assign({}, lib.next_letter) }; const added = [], ids = o.ids || newId;
    const list = x.drafts.map((d, i) => [d, i]).sort((a, b) => groupOf(a[0]).localeCompare(groupOf(b[0])) || (indexOf(a[0].letter) - indexOf(b[0].letter)) || a[1] - b[1]).map(([d]) => d);
    for (const d of list) {
      const g = groupOf(d), i = nextIndex(out, g), letter = letterOf(i), names = new Set(inGroup(out, g).map((y) => y.name));
      let name = !d.name || /^草案[A-Z]+$/.test(String(d.name)) ? defaultName(letter) : String(d.name).slice(0, 40);
      if (names.has(name)) { const b = name; for (let k = 2; names.has(name); k++) name = `${b}(${k})`; }
      const nd = { id: ids(), name, letter, at: typeof d.at === "string" ? d.at : o.now || new Date().toISOString(), type: d.type, base_id: d.base_id || null, patch: clone(d.patch), scenario: clone(d.scenario || {}) };
      out.drafts.push(nd); bump(out, g, i + 1); added.push(nd);
    }
    return { lib: out, added };
  }

  // ---------- 原版＋草案比較表（F127） ----------
  // 比較表的列 key → 規格定位的哪些格子、哪些費用表（任一個跟原版不同就算改過）。比較表有、規格定位沒有的列一律沿用原版。
  // 對照不到的規格定位欄位：load_structure（費用型態，比較表沒有這一列）、payout_method、rules.*（法規檢核用的資料）— 記在 PROGRESS
  // withdrawal_min／withdrawal_remain（提領下限）也對照不到：比較表的「部分提領費用」寫的是費用，不是提領下限（2026-12-16 拿掉，原本會把「TWD 5,000」寫進費用那一列）
  const MAP = {
    front_fee: { cells: ["front_load_max"], fees: ["load"] }, account_fee: { cells: ["acct_by_year"], fees: ["acct"] }, surrender_schedule: { cells: ["surrender_by_year"] },
    maint_fee: { cells: ["maint_fee"], fees: ["maint"] }, bonus: { cells: ["bonus"], fees: ["bonus"] }, min_guarantee: { cells: ["gmdb_va", "vul_paid_minus_withdrawn_floor"] },
    death_type: { cells: ["db_types"] }, currency: { cells: ["currencies"] }, pay_term: { cells: ["premium_mode"] }, min_amount: { cells: ["min_premium"] }, issue_age: { cells: ["issue_age_max"] },
    loan_ratio: { cells: ["loan_ratio"] }, switch_fee: { cells: ["free_switches"] }, annuity_min_accum: { cells: ["annuity_start_year"] }, annuity_age: { cells: ["annuity_default_age"] },
    coverage_end: { cells: ["coverage_end_age"] }, topup: { cells: ["topup_min"] }, gmdb_fee: { cells: ["gmdb_fee"] },
  };
  const COST_ROW = "draft_riy", COST_LABEL = "每年持有成本（持有 1／3／5／10 年後解約）", COST_YEARS = [1, 3, 5, 10];
  const num = (x, d = 4) => (+(+x).toFixed(d)).toLocaleString("en-US", { maximumFractionDigits: d });
  const pctOf = (x) => num(x) + "%";
  const money = (o) => Object.entries(o || {}).map(([k, v]) => (k === "*" ? "" : k + " ") + num(v, 2)).join("／");
  const years = (a, unit = "%") => { const l = (a || []).slice(0, 10).map((v) => +v || 0); let n = l.length; while (n > 0 && !l[n - 1]) n--; return n ? l.slice(0, n).map((v) => num(v) + unit).join("、") : "無"; };
  /** 逐年費率 → 一句話，跟比較表原版欄同一種寫法（js/compare-core.js 的 yearText、data/compare-fields.json 的帳戶管理費）：
   *  解約費率「第 1 年 8%，收 6 年」；帳戶管理費「0.2%→0.1%／月，收 2 年」（每年一樣只寫一個）；十年都收寫「10 年內都收」「每年都收」。展開那一列照舊逐年列 */
  function sentence(a, monthly) {
    const l = (a || []).slice(0, 10).map((v) => +v || 0); let n = l.length; while (n > 0 && !l[n - 1]) n--; if (!n) return "無";
    const tail = n < 10 ? `收 ${n} 年` : monthly ? "每年都收" : "10 年內都收";
    if (!monthly) return `第 1 年 ${num(l[0])}%，${tail}`;
    return `${num(l[0])}%${l[n - 1] !== l[0] ? `→${num(l[n - 1])}%` : ""}／月，${tail}`;
  }
  const val = (c) => (c && c.state === "value" ? c.value : null);
  /** 金額 → 比較表原版欄的寫法：只寫第一個幣別；新台幣寫「NT$10萬」「NT$2,500」，外幣寫「USD 3,500」「USD 10萬」 */
  function money1(o) {
    const e = Object.entries(o || {})[0]; if (!e) return ""; const [k, v] = e, n = +v;
    if (k === "TWD" || k === "*") return n >= 1e4 && n % 1e3 === 0 ? `NT$${num(n / 1e4)}萬` : `NT$${num(n, 2)}`;
    return n >= 1e4 && n % 1e3 === 0 ? `${k} ${num(n / 1e4)}萬` : `${k} ${num(n, 2)}`;
  }
  /** 草案一格（規格定位的三態格子）→ 比較表的文字，寫法跟同一列原版欄一樣（2026-12-16 使用者要求格式統一）；沒填回 null。
   *  ref：原版欄的文字，規格定位沒有的部分（投保年齡下限、年金給付年齡範圍、身故型態的說明、「最高」）從這裡沿用 */
  function textOf(key, d, PC, ref) {
    const c0 = d.cells[MAP[key].cells[0]], cs = MAP[key].cells.map((k) => d.cells[k]).filter(Boolean), c = cs.find((x) => x.state !== "unstated") || c0;
    if (!c || c.state === "unstated") return null;
    const r = String(ref || "");
    if (c.state === "none") return key === "bonus" || key === "min_guarantee" ? "未提供" : key === "gmdb_fee" ? "無（無此保證）" : key === "topup" ? "不可" : "無";   // 原版欄：沒有這項給付寫「未提供」，不能增額寫「不可」
    const v = c.value, eq = (x) => (/ 等值$/.test(r) && /^NT\$|≥ NT\$/.test(x) ? x + " 等值" : x);   // 外幣保單用新台幣寫的金額，原版欄後面有「等值」
    switch (key) {
      case "front_fee": { const t = d.fees.load && d.fees.load.tiers, rs = t ? Object.values(t).flatMap((l) => l.map((x) => +x[1])) : [v]; const a = Math.min(...rs), b = Math.max(...rs); return a === b ? pctOf(a) : `${num(a)}–${num(b)}%`; }
      case "account_fee": return (/^最高 /.test(r) ? "最高 " : "") + sentence(v, true);   // 2026-12-16 使用者要求：跟原版欄一樣寫一句話，不列「8%、7%、6%」
      case "surrender_schedule": return sentence(v);
      case "min_amount": return typeof v === "object" ? (r.match(/^[^\d\s≥]+ (?=NT\$|[A-Z]{3} )/) || [""])[0] + eq(money1(v)) : String(v);   // 原版寫「每月 NT$3,000」「目標每年 USD 2,040」：前面的說法沿用
      case "topup": return typeof v === "object" ? eq(`每次 ≥ ${money1(v)}`) : String(v);
      case "maint_fee": return typeof v === "object" ? `${money1(v)}／月${(r.match(/／月(，.*)$/) || ["", ""])[1]}` : String(v);   // 免收門檻、收幾年規格定位沒有，沿用原版
      case "min_guarantee": case "bonus": return typeof v === "string" && v !== "有" ? v : "有";
      case "death_type": { const parts = r.split("／"); return [].concat(v).map((x) => parts.find((y) => y.startsWith(x + "（")) || x).join("／"); }
      case "currency": { const l = [].concat(v); return l.length > 2 ? `${l[0]} 等 ${l.length} 種` : l.join("／"); }
      case "pay_term": return (PC && PC.MODE_NAMES[v]) || String(v);
      case "issue_age": { const m = r.match(/^(\d+)–\d+ 歲/); return m ? `${m[1]}–${num(v)} 歲` : /^≤ /.test(r) ? `≤ ${num(v)} 歲` : `最高 ${num(v)} 歲`; }
      case "loan_ratio": return pctOf(v);
      case "switch_fee": return `每年 ${num(v)} 次免費${(r.match(/，之後.*$/) || [""])[0]}`;   // 超過的收費規格定位沒有，沿用原版
      case "annuity_min_accum": return `第 ${num(v)} 週年`;
      case "annuity_age": return /預設 \d+/.test(r) ? r.replace(/預設 \d+/, `預設 ${num(v)}`) : `預設 ${num(v)} 歲`;
      case "coverage_end": return `至 ${num(v)} 歲`;
      case "gmdb_fee": return typeof v === "number" ? ((r.match(/[\d.]+%/g) || []).length === 1 ? r.replace(/([\d.]+)%/, (_, x) => (+v).toFixed((x.split(".")[1] || "").length) + "%") : pctOf(v)) : String(v);   // 原版寫「55–59 歲男 0.056%／月」：只換數字
      default: return Array.isArray(v) ? v.join("、") : String(v);
    }
  }
  /** 改過沒有：對照的格子或費用表有任一個跟原版不同 */
  const changed = (key, base, after) => MAP[key].cells.some((k) => stable(base.cells[k]) !== stable(after.cells[k])) || (MAP[key].fees || []).some((k) => stable(base.fees[k]) !== stable(after.fees[k]));
  const SRC = { kind: "draft", kind_label: "草案自填", label: "草案自填", url: null, page: null, as_of: null };
  const costRow = (x, sc, PC, fx) => PC.costOf({ fees: x.fees, surrender: val(x.cells.surrender_by_year), currencies: val(x.cells.currencies) || [sc.currency || "TWD"], hold: x.hold || {}, as_of: x.as_of, product_type: x.product_type }, Object.assign({}, sc, { r: 0, hold: 10, fx }));
  /** 一個標準化費用格：0% 報酬、躉繳保費與幣別用 scenario；算不出來寫「無法試算」，原因放 note（圓框 i） */
  function costCell(x, sc, PC, fx, src) {
    const r = costRow(x, sc, PC, fx);
    if (!r.computable || !r.riy) return { value: null, display: "無法試算", unit: null, rounding: null, source: src, missing: true, note: r.missing_labels ? "缺：" + r.missing_labels.join("、") : null };
    return { value: COST_YEARS.map((y) => r.riy[y]), display: COST_YEARS.map((y) => (r.riy[y] * 100).toFixed(2) + "%").join("／"), unit: null, rounding: null, source: src, missing: false, text: true, note: r.label };
  }

  /** 比較表加上草案欄。cols：[{ id: "draft:<id>", rec（存檔的草案）, base（原版的規格定位草稿，draftFrom）, after（applyPatch 之後）}]；讀不到的 { id, rec?, lost: true }。
   *  baseId：原版的商品編號（表上一定要有）。o：{ PC: PositionCore, fx, drafts（其他真實商品的規格定位草稿 { 編號: draftFrom }，標準化費用列用） } */
  function addColumns(table, baseId, cols, o = {}) {
    const PC = o.PC || root.PositionCore, ps = table.products, base = ps.find((p) => p.id === baseId); if (!base || !cols.length) return table;
    const first = cols.find((c) => !c.lost), sc = (first && first.rec.scenario) || {};
    const heads = cols.map((c) => ({ id: c.id, name: c.rec ? c.rec.name : "", letter: c.rec ? c.rec.letter : "", company: base.company, company_name: base.company_name, line: base.line, line_name: base.line_name, layer: base.layer, is_self: false, is_draft: true, lost: !!c.lost, draft_of: baseId, base_name: base.name, full_name: base.full_name, src: null, docs: {}, as_of: c.rec ? String(c.rec.at || "").slice(0, 10) : null, is_mock: false, cur_class: base.cur_class }));
    const order = [base].concat(heads.slice().sort((a, b) => (a.lost - b.lost) || (indexOf(a.letter) - indexOf(b.letter))), ps.filter((p) => p !== base));
    // 展開的逐年那幾列：跟原版欄同一套取位（js/compare-core.js 的 numCell、DecimalRules），0 寫「0%」不寫「無」（2026-12-16 使用者要求）
    const CC = o.CC || root.CompareCore, fctx = { co: base.company, cc: base.cur_class, roundingMode: o.roundingMode };
    const yr = (v, metric) => (CC && CC.fmtNum ? CC.fmtNum(v, metric, fctx, "%") : num(v) + "%");
    const lostCell = { value: null, display: "此草案未儲存於本機，請匯入草稿檔", unit: null, rounding: null, source: SRC, missing: true, lost: true };
    const groups = table.groups.map((g) => Object.assign({}, g, { rows: g.rows.map((r) => {
      const cells = Object.assign({}, r.cells);
      for (const c of cols) {
        const b = r.cells[baseId];
        if (c.lost) { cells[c.id] = lostCell; continue; }
        if (!MAP[r.key] || !changed(r.key, c.base, c.after)) { cells[c.id] = Object.assign({}, b, { draft: "same" }); continue; }
        const x = textOf(r.key, c.after, PC, b.display), from = b.display;
        cells[c.id] = x == null ? { value: null, display: "未填", unit: null, rounding: null, source: SRC, missing: true, draft: "blank", from }
          : Object.assign({ value: x, display: x, unit: r.unit || null, rounding: null, source: SRC, missing: false, text: true, draft: "changed", from },
            r.subs && (r.key === "account_fee" || r.key === "surrender_schedule") ? { cells: (val(c.after.cells[r.key === "account_fee" ? "acct_by_year" : "surrender_by_year"]) || []).slice(0, 10).map((v, k) => ({ id: "y" + (k + 1), year: k + 1, value: +v || 0, display: yr(+v || 0, r.key === "account_fee" ? "back_fee" : "surrender_rate"), unit: "%", rounding: null, source: SRC, missing: false, draft: "changed" })) } : {});
      }
      return Object.assign({}, r, { cells, differs: differs(order, cells) });
    }) }));
    // 每年持有成本（F138，原「標準化每年費用率」；鍵名 draft_riy 不改）：只在表上有草案時出現，放在費用組第一列；原版與其他真實商品用第一份草案的試算條件
    const fees = groups.find((g) => g.id === "fees") || groups[0], cost = {}, real = o.drafts || {};
    for (const p of order) {
      const c = cols.find((x) => x.id === p.id);
      if (c && c.lost) { cost[p.id] = lostCell; continue; }
      if (c) { const s = Object.assign({}, c.rec.scenario || {}), x = costCell(c.after, s, PC, o.fx, SRC), y = costCell(c.base, s, PC, o.fx, SRC); cost[p.id] = Object.assign(x, { draft: x.display === y.display ? "same" : x.missing ? "blank" : "changed", from: y.display }); continue; }
      const d = p.id === baseId ? (first ? first.base : real[p.id]) : real[p.id], src = { kind: "clause", kind_label: "公司文件", label: "依條款費用表試算", url: null, page: null, as_of: p.as_of || null };
      cost[p.id] = d ? costCell(d, sc, PC, o.fx, src) : { value: null, display: "無法試算", unit: null, rounding: null, source: src, missing: true, note: "不是投資型商品，或不在規格定位的市場資料裡" };
    }
    const row = { key: COST_ROW, label: COST_LABEL, unit: null, better: null, yearly: false, subs: null, cells: cost, differs: differs(order, cost), best: [], worst: [], vs_base: {} };
    if (fees) fees.rows = [row].concat(fees.rows);
    return Object.assign({}, table, { products: order, groups, base_id: baseId, drafts: { base_id: baseId, ids: cols.map((c) => c.id) }, differing_fields: groups.flatMap((g) => g.rows.filter((r) => r.differs).map((r) => r.key)),
      source_kinds: (table.source_kinds || []).filter((k) => k.kind !== "draft").concat({ kind: "draft", label: "草案自填" }) });
  }
  const differs = (ps, cells) => new Set(ps.map((p) => cells[p.id]).filter((c) => c && !c.missing && !c.na).map((c) => String(c.display))).size > 1;
  /** 網址的 ids → 真實商品與草案 id */
  const splitIds = (ids) => ({ real: ids.filter((x) => !String(x).startsWith(DRAFT_ID)), drafts: ids.filter((x) => String(x).startsWith(DRAFT_ID)).map((x) => x.slice(DRAFT_ID.length)) });

  root.PositionDrafts = { FORMAT, VERSION, BLANK, PREFIX, DRAFT_ID, MAP, COST_ROW, COST_LABEL, letterOf, indexOf, groupOf, defaultName, isDefault, parse, migrate, save, rename, remove, restore, inGroup, latest, exportFile, importFile, fileName, textOf, changed, addColumns, splitIds, stable };
})(typeof window !== "undefined" ? window : globalThis);
