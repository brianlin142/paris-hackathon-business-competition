/* agent/tools/dev.js — 商品開發 agent 的工具（F95–F101，全部唯讀：只算，不寫草稿）。
 *   dev_draft_state 讀目前的草稿；dev_try_versions 一次另算 1–6 個版本（影子草稿）；dev_propose_patch 產生給使用者逐項勾選的提議；dev_explain 解釋結果；
 *   dev_enumerate 由目標反推（F104）：程式在 CONFIG.dev 的步距與範圍內列舉，結果走版本表；dev_review 挑毛病（F105）：程式組題庫，AI 只改寫成提問。
 * 草稿從 ctx.draft 讀（{ type, base_id, patch, scenario, hash, request }，前端每次整份送來），模型不能傳草稿進來。數字全部由 api/_agent/position.js（js/position-core.js）算。
 * 提議的數字要有來源（R23）：from "user" 的數字要出現在使用者這次的請求裡；from 是工具編號（P###、V1、D0）的要出現在那份資料裡。對不上就回 error，不產生提議。
 * 使用者 2026-12-15 決定：所有提議都要使用者逐一勾選、按確認才改（沒有「直接改」）。
 * 編號：D0 目前的草稿、V1–V6 版本、X1… 提議、R1… 規格定位規則、P### 商品。 */
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { PC, market, draftOf, shadow, merge, scenarioOf, evaluateState, hashOf } from "../../api/_agent/position.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const RULES = () => globalThis.PositionRules, CFG = () => PC().CONFIG.dev;
const pct = (x, d = 3) => (typeof x === "number" ? +(x * 100).toFixed(d) : null);
const state = (ctx) => { const d = ctx && ctx.draft; if (!d || (!d.base_id && !d.type)) throw Object.assign(new Error("沒有草稿"), { code: "no_draft" }); return d; };
const work = (ctx) => (ctx.dev = ctx.dev || { versions: {}, proposals: {}, reviews: {}, seq: { V: 0, X: 0 } });
let _texts;
export const ruleTexts = () => { if (_texts === undefined) { try { _texts = JSON.parse(readFileSync(resolve(ROOT, "data/position-rule-texts.json"), "utf8")); } catch { _texts = {}; } } return _texts; };
export const setRuleTexts = (x) => { _texts = x; };

// ---------- 欄位名稱、目前的值、顯示 ----------
const EXTRA = { premium_load_pct: "保費費用率（%）", premium_load_tiers: "保費費用率（分級）", acct_fee_by_year: "帳戶管理費（逐年，每月 %）", surrender_by_year: "解約費用（逐年 %）", maint_fee: "保單維護費（每月）", maint_fee_waiver: "保單維護費免收門檻", withdrawal_min: "每次提領下限", withdrawal_remain: "提領後帳戶價值下限", payout_method: "撥回方式", loan_notice_pct: "借款通知門檻（%）", gmdb_fee: "身故保證費用" };
export function labelOf(key) {
  if (key.startsWith("rules.")) return (RULES().INPUTS[key.slice(6)] || key);
  const f = PC().FIELDS.find((x) => x.key === key); return EXTRA[key] || (f ? f.label : key);
}
export function currentOf(draft, key) {
  const c = draft.cells, V = PC().val;
  if (key.startsWith("rules.")) return (draft.rules || {})[key.slice(6)] ?? null;
  if (key === "premium_load_pct" || key === "premium_load_tiers") { const l = draft.fees.load; if (!l) return c.front_load_max && c.front_load_max.state === "none" ? 0 : null; const t = Object.values(l.tiers); return key === "premium_load_pct" && t.length === 1 && t[0].length === 1 ? t[0][0][1] : l.tiers; }
  if (key === "acct_fee_by_year") return V(c.acct_by_year) || (c.acct_fee_total && c.acct_fee_total.state === "none" ? Array(10).fill(0) : null);
  if (key === "surrender_by_year") return V(c.surrender_by_year) || (c.surrender_y1 && c.surrender_y1.state === "none" ? Array(10).fill(0) : null);
  if (key === "bonus") return draft.fees.bonus ? draft.fees.bonus.items : c.bonus && PC().known(c.bonus) ? c.bonus.state === "none" ? [] : true : null;
  const x = c[key]; if (!x || !PC().known(x)) return null; return x.state === "none" ? false : x.value === "有" ? true : x.value;
}
const PCT_KEYS = /^(premium_load_pct|acct_fee_by_year|surrender_by_year|loan_ratio|loan_notice_pct|rules\.(gmdb_pct|excess_load_pct|target_load_by_year|payout_floor_pct|managed_.*|illustration_rates))$/;
export function show(key, v) {
  if (v == null) return "空白"; if (v === true) return "有"; if (v === false) return "無";
  const u = PCT_KEYS.test(key) ? "%" : "";
  if (Array.isArray(v)) { if (!v.length) return "無"; if (typeof v[0] === "object") return v.map((b) => `第 ${b.from} 年起每年 ${b.rate}%`).join("；"); const last = v.map((x) => +x > 0).lastIndexOf(true); return v.every((x) => typeof x === "number") ? (last < 0 ? "無" : v.slice(0, last + 1).map((x) => x + u).join("、")) : v.join("、"); }
  if (typeof v === "object") return Object.entries(v).map(([c, x]) => (Array.isArray(x) ? `${c === "*" ? "" : c + " "}${x.map(([min, r]) => `${min ? min + " 起 " : ""}${r}%`).join("／")}` : `${c === "*" ? "" : c + " "}${x}`)).join("、");
  return String(v) + u;
}

/** 版本改了哪些鍵的整段前後文字（F179）：逐年費率整串列出，套用卡才看得出整串都改了；rules 攤平成 rules.<鍵> */
export function shownOf(draft, patch) {
  const out = {};
  for (const [k, v] of Object.entries(patch || {})) if (k === "rules") for (const [rk, rv] of Object.entries(v || {})) out["rules." + rk] = { label: labelOf("rules." + rk), from: show("rules." + rk, currentOf(draft, "rules." + rk)), to: show("rules." + rk, rv) };
  else out[k] = { label: labelOf(k), from: show(k, currentOf(draft, k)), to: show(k, v) };
  return out;
}

// ---------- 數字來源（R23） ----------
const CN = { 零: 0, 〇: 0, 一: 1, 二: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
const cnNum = (s) => { let total = 0, cur = 0; for (const ch of s) { if (ch in CN) cur = CN[ch]; else { total += (cur || 1) * { 十: 10, 百: 100, 千: 1000 }[ch]; cur = 0; } } return total + cur; };
/** 一段文字裡出現的所有數字（全形、千分位、中文數字、「萬」「成」都換算） */
export function numbersOf(text) {
  const t = String(text || "").normalize("NFKC").replace(/(\d),(?=\d{3})/g, "$1").replace(/[零〇一二兩三四五六七八九十百千]+/g, (m) => String(cnNum(m))), out = new Set();
  for (const m of t.matchAll(/(\d+(?:\.\d+)?)\s*(萬|成)?/g)) { const n = +m[1]; out.add(n); if (m[2] === "萬") out.add(Math.round(n * 1e4)); if (m[2] === "成") out.add(n * 10); }
  return out;
}
const numsIn = (v) => (JSON.stringify(v ?? null).match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
function sourceOf(from, ctx, draft) {
  if (from === "user") return numbersOf(ctx.draft.request || "");
  if (/^V\d+$/.test(from) && work(ctx).versions[from]) return new Set(numsIn(work(ctx).versions[from].patch));
  if (from === "D0") return new Set(numsIn({ cells: draft.cells, fees: draft.fees, rules: draft.rules }));
  const r = /^P\d+$/.test(from) && market().byId.get(from); if (r) return new Set(numsIn({ cells: r.cells, fees: r.fees, rules: r.rules }));
  return null;
}

// ---------- 修改片段、範圍 ----------
const frag = (key, value) => (key.startsWith("rules.") ? { rules: { [key.slice(6)]: value } } : { [key]: value });
function rangeCheck(patch) {
  const C = CFG(), errs = [], warns = [], R = C.ranges, inR = (v, [a, b]) => typeof v === "number" && v >= a && v <= b;
  const each = (k, v) => {
    if (k === "premium_load_pct" && v != null) { if (!inR(v, R.premium_load_pct)) errs.push("保費費用率要在 0–100（百分比數字）"); else if (v > C.warn.premium_load_pct) warns.push(`保費費用率 ${v}%：確認是百分比數字（3 代表 3%）`); }
    if (k === "acct_fee_by_year" && v) { if (!Array.isArray(v) || v.length > 10 || v.some((x) => !inR(x, R.acct_fee_by_year))) errs.push("帳戶管理費要 10 格以內、每格 0–1（每月 %）"); else if (v.some((x) => x > C.warn.acct_fee_by_year)) warns.push("帳戶管理費有一格超過每月 0.3%：確認是每月、不是每年"); }
    if (k === "surrender_by_year" && v && (!Array.isArray(v) || v.length > 10 || v.some((x) => !inR(x, R.surrender_by_year)))) errs.push("解約費用要 10 格以內、每格 0–100（%）");
    if ((k === "issue_age_max" || k === "coverage_end_age" || k === "annuity_default_age") && v != null && !inR(v, R.age)) errs.push("年齡要在 0–110");
    if (k === "rules") for (const [rk, rv] of Object.entries(v || {})) if (rk === "excess_load_pct" && rv != null && !inR(rv, R.excess_load_pct)) errs.push("超額保費費用率要在 0–100");
  };
  for (const [k, v] of Object.entries(patch || {})) each(k, v);
  return { errs, warns };
}
export const tierOf = (key) => { const t = CFG().cost_tier; return t.never.includes(key) ? "never" : t.high.includes(key) ? "high" : t.mid.includes(key) ? "mid" : t.low.includes(key) ? "low" : null; };
export const linksFor = (keys) => CFG().links.filter((l) => keys.includes(l.when)).map((l) => ({ when: l.when, look: l.look.map((x) => (/^R\d+$/.test(x) ? x : labelOf(x))), note: l.note }));
const ruleBrief = (x) => ({ id: x.id, article: x.article, message: x.message, verified: x.verified });

// ---------- 範圍句（程式組，模型不改寫；F95） ----------
const CO = { cardif: "法巴", cathay: "國泰", fubon: "富邦", kgi: "凱基", taiwanlife: "台灣人壽" };
export function scopeOf(r) {
  const m = market(), names = m.companies.map((c) => CO[c] || c);
  return { companies: names, not_collected: r.market.not_collected, peers: r.market.peers, as_of: r.as_of,
    note: `已收錄 ${names.length} 家公司、${r.market.peers} 個競品系列（不含本公司），資料日期 ${r.as_of}。${r.market.not_collected.length ? `還沒收錄：${r.market.not_collected.join("、")}。` : ""}` };
}

export const dev_draft_state = {
  name: "dev_draft_state", readOnly: true,
  description: "讀目前的草稿：每格的值、每年持有成本、市場位置、最接近的競品、規則、資料範圍與日期。回答草稿的問題前先呼叫。",
  schema: { type: "object", additionalProperties: false, properties: {} },
  run(args, ctx) {
    const st = state(ctx), { draft } = draftOf(st), r = evaluateState(st), base = st.base_id && market().byId.get(st.base_id);
    const cells = r.fields.filter((f) => !/^riy/.test(f.key)).map((f) => ({ key: f.key, label: f.label, value: f.draft, state: f.draft_state, unit: f.unit }));
    for (const k of ["premium_load_pct", "acct_fee_by_year", "surrender_by_year", "bonus"]) cells.push({ key: k, label: labelOf(k), value: show(k, currentOf(draft, k)) });
    const rules = (r.rules ? r.rules.results : []).filter((x) => x.result !== "not_triggered").map((x) => ({ id: x.id, article: x.article, result: x.result, verified: x.verified, need: x.need, url: x.url || null, message: x.message }));
    const scope = scopeOf(r);
    return { base: base ? { id: base.id, name: base.name } : { id: null, name: "空白草稿" }, type: r.type_name, scenario: scenarioOf(st), patch: st.patch || {},
      cost: r.cost.computable && r.cost.riy ? { riy_pct: Object.fromEntries(Object.entries(r.cost.riy).map(([k, v]) => [k, pct(v)])), label: r.cost.label } : { cannot: r.cost.missing_labels },
      payload: PC().explainPayload(r), cells, missing: r.cost.computable ? [] : r.cost.missing_labels, rules, similar: r.similar.list.map((x) => ({ id: x.id, name: x.name, similarity_pct: Math.round((1 - x.distance) * 100) })),
      scope, scope_note: scope.note, refs: ["D0", ...rules.map((x) => x.id), ...r.similar.list.map((x) => x.id)] };
  },
};

const PATCH_SCHEMA = { type: "object" };
export const dev_try_versions = {
  name: "dev_try_versions", readOnly: true,
  description: "另算 1–6 個版本（影子草稿，不寫入）。patch 的鍵見 skill；百分比寫百分比數字（3＝3%）。scenario 只放保費與幣別。值只能用使用者說的或工具結果裡的數字。",
  schema: { type: "object", additionalProperties: false, required: ["versions"], properties: {
    versions: { type: "array", minItems: 1, maxItems: 6, items: { type: "object", additionalProperties: false, required: ["label", "patch"], properties: {
      label: { type: "string", maxLength: 30 }, patch: PATCH_SCHEMA,
      scenario: { type: "object", additionalProperties: false, properties: { premium: { type: "number", minimum: 1 }, currency: { type: "string", enum: ["TWD", "USD"] } } } } } } } },
  run(args, ctx) {
    const st = state(ctx), W = work(ctx), cur = evaluateState(st), { draft } = draftOf(st), out = [];
    for (const v of args.versions) {
      const id = "V" + ++W.seq.V, item = { id, label: v.label, patch: v.patch || {}, scenario: v.scenario || null };
      const chk = rangeCheck(v.patch); if (chk.errs.length) { out.push(Object.assign(item, { error: chk.errs.join("；") })); continue; }
      try {
        const x = shadow(st, v.patch, v.scenario), f10 = x.after.fields.find((f) => f.key === "riy10"), p = f10 && (f10.peers.position || f10.peers.position_few);
        Object.assign(item, { changed: x.fields.filter((f) => !/^riy/.test(f.key)).map((f) => ({ key: f.key, label: f.label, from: f.from, to: f.to })),
          riy_pct: x.cost.riy ? Object.fromEntries(Object.entries(x.cost.riy).map(([y, c]) => [y, { from: pct(c.from), to: pct(c.to) }])) : null,
          cannot: x.after.cost.computable ? null : x.after.cost.missing_labels, position_riy10: p ? { below: p.below, equal: p.equal, above: p.above } : null,
          rules: { new: x.rules.new.map(ruleBrief), cleared: x.rules.cleared.map(ruleBrief) }, links: linksFor(Object.keys(v.patch || {})), warnings: chk.warns, full_patch: x.patch, shown: shownOf(draft, v.patch) });
        W.versions[id] = { patch: v.patch || {}, scenario: v.scenario || null };
      } catch (e) { item.error = e.message || String(e); }
      out.push(item);
    }
    const f10 = cur.fields.find((f) => f.key === "riy10"), p = f10 && (f10.peers.position || f10.peers.position_few);
    return { base: { riy_pct: cur.cost.computable && cur.cost.riy ? Object.fromEntries(Object.entries(cur.cost.riy).map(([k, v]) => [k, pct(v)])) : null, position_riy10: p ? { below: p.below, equal: p.equal, above: p.above } : null, scenario: scenarioOf(st), draft_hash: hashOf(st) },
      versions: out, draft_hash: hashOf(st), refs: ["D0", ...out.map((x) => x.id), ...out.flatMap((x) => (x.rules ? [...x.rules.new, ...x.rules.cleared].map((r) => r.id) : []))] };
  },
};

export const dev_propose_patch = {
  name: "dev_propose_patch", readOnly: true,
  description: "產生修改提議（不寫入）。items 每項 key、value、reason（一句話）、from（user＝使用者原話，或工具編號如 P413、V1）。使用者逐項勾選、按確認才會改。",
  schema: { type: "object", additionalProperties: false, required: ["items"], properties: {
    items: { type: "array", minItems: 1, maxItems: 8, items: { type: "object", additionalProperties: false, required: ["key", "value", "reason", "from"], properties: {
      key: { type: "string" }, value: {}, reason: { type: "string", maxLength: 60 }, from: { type: "string", maxLength: 20 } } } } } },
  run(args, ctx) {
    const st = state(ctx), W = work(ctx), { draft } = draftOf(st), P = PC();
    for (const it of args.items) {
      const k = it.key, rk = k.startsWith("rules.") ? k.slice(6) : null;
      if (k === "product_type" || k === "type" || k === "base_id") return { error: "換險種或起點要使用者另開一份草稿" };
      if (P.DERIVED.includes(k)) return { error: `「${k}」是算出來的，請改 premium_load_pct、acct_fee_by_year 或 surrender_by_year` };
      if (rk && !(rk in RULES().INPUTS)) return { error: "沒有這個法規資料：" + rk };
      try { P.applyPatch(draft, frag(k, it.value)); } catch (e) { return { error: e.message || String(e) }; }
      if (tierOf(k) === "never" && it.from !== "user") return { error: `「${labelOf(k)}」不主動建議修改；使用者明講時才能提議` };
      const src = sourceOf(it.from, ctx, draft); if (!src) return { error: `from「${it.from}」不是 user，也不是這次查到的編號` };
      const bad = numsIn(it.value).filter((n) => n !== 0 && !src.has(n));
      if (bad.length) return { error: `數字 ${bad.join("、")} 不是使用者說的，也不在${it.from === "user" ? "請求" : " " + it.from + " "}裡，先問使用者` };
    }
    const whole = args.items.reduce((a, it) => merge(a, frag(it.key, it.value)), {}), chk = rangeCheck(whole); if (chk.errs.length) return { error: chk.errs.join("；") };
    const id = "X" + ++W.seq.X, keys = args.items.map((it) => it.key);
    const items = args.items.map((it) => {
      const one = shadow(st, frag(it.key, it.value)), r10 = one.cost.riy && one.cost.riy[one.cost.hold || 10];
      return { key: it.key, row: P.PATCH_ROW[it.key] || it.key.replace(/^rules\./, "rule:"), label: labelOf(it.key), from_display: show(it.key, currentOf(draft, it.key)), to_display: show(it.key, it.value), value: it.value, patch: frag(it.key, it.value),
        reason: it.reason, source: it.from, high_cost: tierOf(it.key) === "high", alone: { riy10_pct: r10 ? { from: pct(r10.from), to: pct(r10.to) } : null, rules_new: one.rules.new.map(ruleBrief), rules_cleared: one.rules.cleared.map(ruleBrief) } };
    });
    const all = shadow(st, whole), proposal = { id, draft_hash: hashOf(st), items, combined: { riy_pct: all.cost.riy ? Object.fromEntries(Object.entries(all.cost.riy).map(([y, c]) => [y, { from: pct(c.from), to: pct(c.to) }])) : null, rules_new: all.rules.new.map(ruleBrief), rules_cleared: all.rules.cleared.map(ruleBrief) },
      links: linksFor(keys), warnings: chk.warns.concat(items.some((x) => x.high_cost) ? ["後期改動成本高：保證、型態、幣別這類規格，說明書、試算與送審方式都要重做"] : []) };
    W.proposals[id] = proposal;
    return { proposal, refs: [id, ...[...all.rules.new, ...all.rules.cleared].map((r) => r.id)] };
  },
};

// ---------- 由目標反推（C，F104）：程式在步距與範圍內列舉，人挑 ----------
export const ENUM_KEYS = ["premium_load_pct", "acct_fee_by_year", "surrender_by_year", "maint_fee"];
export const ENUM_MAX = 500, ENUM_SHOW = 6;
const SHORT = { premium_load_pct: "前收", acct_fee_by_year: "帳管", surrender_by_year: "解約費", maint_fee: "月費" };
const round = (x, d = 4) => +x.toFixed(d);
/** 這個欄位的候選值：從目前的值往下，每次減一個步距，到 0 為止（陣列是每一年一起減，最低 0）。第一個是目前的值 */
function candidates(key, cur, step) {
  if (Array.isArray(cur)) { const top = Math.max(0, ...cur), out = []; for (let d = 0; d <= top + 1e-9; d = round(d + step)) out.push({ value: cur.map((x) => round(Math.max(0, x - d))), shift: d }); return out; }
  const out = []; for (let v = cur; v >= -1e-9; v = round(v - step)) out.push({ value: round(Math.max(0, v)), shift: round(cur - Math.max(0, v)) }); return out;
}
/** 太多組時，候選最多的欄位每隔一個留一個（頭尾都留），直到 ≤ 上限 */
function thin(lists, max) {
  const size = () => lists.reduce((a, l) => a * l.length, 1);
  while (size() > max) { const i = lists.reduce((b, l, j) => (l.length > lists[b].length ? j : b), 0), l = lists[i]; lists[i] = l.filter((_, j) => j % 2 === 0 || j === l.length - 1); }
  return lists;
}
const wordsOf = (key) => (CFG().words.find(([, k]) => k === key) || [[]])[0].concat(SHORT[key] ? [SHORT[key]] : []);
export const dev_enumerate = {
  name: "dev_enumerate", readOnly: true,
  description: "由目標反推：使用者給目標（每年持有成本 riy10 不超過 max%，或排進市場最低的 rank_lowest_k 名）和可以動的欄位（1–3 個），程式在步距與範圍內列舉（最多 500 組），回達標的組合（最多 6 組，走版本表）。目標不能指定某一張競品。可以動哪幾個欄位、用多少保費試算沒說清楚時，先問使用者。",
  schema: { type: "object", additionalProperties: false, required: ["target", "open"], properties: {
    target: { type: "object", additionalProperties: false, required: ["metric"], properties: { metric: { type: "string", enum: ["riy10"] }, max: { type: "number", minimum: 0 }, rank_lowest_k: { type: "integer", minimum: 1 }, than_id: { type: "string", description: "不要用：目標不能指定某一張競品" } } },
    open: { type: "array", minItems: 1, maxItems: 3, items: { type: "string" } },
    sort: { type: "string", enum: ["fields", "size", "riy10"], description: "排序：fields 改動的欄位少的先、size 改動幅度小的先、riy10 費用率低的先" },
    scenario: { type: "object", additionalProperties: false, properties: { premium: { type: "number", minimum: 1 }, currency: { type: "string", enum: ["TWD", "USD"] } } } } },
  run(args, ctx) {
    const st = state(ctx), W = work(ctx), C = CFG(), t = args.target || {}, req = String(st.request || "");
    if (t.than_id || /^P\d+$/.test(String(t.metric))) return { error: "目標不能指定某一張競品（不對齊、不錨定特定商品）；改用費用率上限或市場排名" };
    if (t.max == null && t.rank_lowest_k == null) return { error: "目標要給 max（每年持有成本上限 %）或 rank_lowest_k（排進最低幾名），先問使用者" };
    const sc = { ...scenarioOf(st), ...(args.scenario || {}) }; if (!(sc.premium > 0)) return { error: "沒有保費不能試算，先問使用者用多少保費" };
    const open = [...new Set(args.open || [])], { draft } = draftOf(st);
    for (const k of open) {
      if (tierOf(k) === "never") return { error: `「${labelOf(k)}」不能開放列舉` };
      if (!ENUM_KEYS.includes(k)) return { error: `「${labelOf(k)}」不能列舉；可以列舉的是 ${ENUM_KEYS.map(labelOf).join("、")}` };
      const w = wordsOf(k);
      if (tierOf(k) === "high" && !w.some((x) => req.includes(x))) return { error: `「${labelOf(k)}」後期改動成本高，使用者明講才能開放` };
      if (w.some((x) => new RegExp(x + "[^，。,；;]{0,4}(不能|不要|別|不)動|不動" + x).test(req))) return { error: `使用者說「${labelOf(k)}」不能動` };
    }
    const lists = [];
    for (const k of open) {
      let cur = currentOf(draft, k);
      if (k === "premium_load_pct" && cur && typeof cur === "object") { const tr = cur[sc.currency] || cur["*"] || Object.values(cur)[0]; cur = tr ? PC().tierAt(tr, sc.premium) : null; }   // 分級的：用這筆保費的那一級，改成單一費率
      let obj = null; if (k === "maint_fee" && cur && typeof cur === "object") { obj = cur; cur = cur[sc.currency] ?? cur["*"]; }
      if (cur == null || (Array.isArray(cur) && !cur.length)) return { error: `草稿的「${labelOf(k)}」沒填，不能列舉；先填或先問使用者` };
      lists.push(candidates(k, cur, C.steps[k]).map((c) => ({ key: k, shift: c.shift, value: obj ? { ...obj, [sc.currency in obj ? sc.currency : "*"]: c.value } : c.value })));
    }
    thin(lists, ENUM_MAX);
    let combos = [[]]; for (const l of lists) combos = combos.flatMap((c) => l.map((x) => c.concat(x)));
    combos = combos.filter((c) => c.some((x) => x.shift > 0));
    const rows = [];
    for (const c of combos) {
      const patch = Object.fromEntries(c.filter((x) => x.shift > 0).map((x) => [x.key, x.value]));
      if (rangeCheck(patch).errs.length) continue;
      const x = shadow(st, patch, args.scenario || null), r = x.cost.riy && x.cost.riy[x.cost.hold || 10]; if (!r || r.to == null) continue;
      const f10 = x.after.fields.find((f) => f.key === "riy10"), pos = f10 && (f10.peers.position || f10.peers.position_few), to = pct(r.to);
      const met = (t.max == null || to <= t.max + 1e-9) && (t.rank_lowest_k == null || (pos && pos.below < t.rank_lowest_k));
      rows.push({ patch, c, x, to, pos, met, fields: Object.keys(patch).length, size: c.reduce((a, y) => a + y.shift / C.steps[y.key], 0) });
    }
    const key = args.sort || "fields", by = { fields: (a, b) => a.fields - b.fields || a.size - b.size || a.to - b.to, size: (a, b) => a.size - b.size || a.to - b.to, riy10: (a, b) => a.to - b.to || a.size - b.size }[key];
    const hit = rows.filter((r) => r.met).sort(by), gap = (r) => (t.max != null ? round(r.to - t.max, 3) : null);
    const pick = hit.length ? hit.slice(0, ENUM_SHOW) : rows.slice().sort((a, b) => a.to - b.to).slice(0, 1);
    const cur = evaluateState(st), f10 = cur.fields.find((f) => f.key === "riy10"), p0 = f10 && (f10.peers.position || f10.peers.position_few);
    const out = pick.map((r) => {
      const id = "V" + ++W.seq.V, label = (hit.length ? "" : "最接近：") + r.c.filter((y) => y.shift > 0).map((y) => `${SHORT[y.key]} ${Array.isArray(y.value) ? "−" + y.shift : show(y.key, typeof y.value === "object" ? y.value[sc.currency] ?? y.value["*"] : y.value)}`).join("、");
      W.versions[id] = { patch: r.patch, scenario: args.scenario || null };
      return { id, label: label.slice(0, 30), patch: r.patch, scenario: args.scenario || null, changed: r.x.fields.filter((f) => !/^riy/.test(f.key)).map((f) => ({ key: f.key, label: f.label, from: f.from, to: f.to })),
        riy_pct: Object.fromEntries(Object.entries(r.x.cost.riy).map(([y, c]) => [y, { from: pct(c.from), to: pct(c.to) }])), cannot: null, position_riy10: r.pos ? { below: r.pos.below, equal: r.pos.equal, above: r.pos.above } : null,
        rules: { new: r.x.rules.new.map(ruleBrief), cleared: r.x.rules.cleared.map(ruleBrief) }, links: linksFor(Object.keys(r.patch)), warnings: rangeCheck(r.patch).warns, full_patch: r.x.patch, shown: shownOf(draft, r.patch) };
    });
    return { base: { riy_pct: cur.cost.computable && cur.cost.riy ? Object.fromEntries(Object.entries(cur.cost.riy).map(([k, v]) => [k, pct(v)])) : null, position_riy10: p0 ? { below: p0.below, equal: p0.equal, above: p0.above } : null, scenario: scenarioOf(st), draft_hash: hashOf(st) },
      versions: out, met: hit.length > 0, tried: rows.length, met_count: hit.length, sort: key,
      ...(hit.length || !out.length ? {} : { closest: { id: out[0].id, label: out[0].label, riy10_pct: pick[0].to, gap_pct: gap(pick[0]), below: pick[0].pos ? pick[0].pos.below : null }, note: "在開放的欄位內都達不到目標，回的是最接近的一組" }),
      draft_hash: hashOf(st), refs: ["D0", ...out.map((x) => x.id), ...out.flatMap((x) => [...x.rules.new, ...x.rules.cleared].map((r) => r.id))] };
  },
};

// ---------- 挑毛病（H，F105）：程式先組題庫，AI 只把題庫改寫成提問 ----------
export const ROLES = { manager: "主管", compliance: "法遵", channel: "通路" };
export const REVIEW_RULES = 8;   // 法遵題庫最多列幾條規則，其他的併成一題
const CHANNEL_KEYS = ["min_premium", "maint_fee", "surrender_years", "surrender_y1", "loan_ratio", "free_switches", "currencies", "premium_mode"];
/** 一格跟市場比：多數競品比草稿有利（弱點）或草稿比多數競品有利（強項）；只用程式算好的件數 */
function standing(f) {
  const p = f.peers && (f.peers.position || f.peers.position_few); if (!p || f.draft == null) return null;
  const n = p.below + p.equal + p.above, better = f.better === "higher_is_better" ? p.above : p.below, worse = f.better === "higher_is_better" ? p.below : p.above; if (!n) return null;
  return { n, better, worse, weak: better / n >= 2 / 3, strong: worse / n >= 2 / 3 };
}
export const dev_review = {
  name: "dev_review", readOnly: true,
  description: "挑毛病：用主管（manager）、法遵（compliance）或通路（channel）的角度，程式先組題庫（Q1…，每題有事實與出處），你只把題庫改寫成提問，不新增事實、不預測審查結果。",
  schema: { type: "object", additionalProperties: false, required: ["role"], properties: { role: { type: "string", enum: Object.keys(ROLES) } } },
  run(args, ctx) {
    const st = state(ctx), W = work(ctx), r = evaluateState(st), role = args.role, items = [], q0 = Object.keys(W.reviews || {}).length, add = (o) => items.push({ id: "Q" + (q0 + items.length + 1), ...o });   // 同一次對話問第二個角色，編號接下去
    if (!ROLES[role]) return { error: "角色只能是 " + Object.entries(ROLES).map(([k, v]) => `${k}（${v}）`).join("、") };
    const F = (k) => r.fields.find((f) => f.key === k), rules = r.rules ? r.rules.results : [], scope = scopeOf(r);
    const fieldFact = (f, st2) => `「${f.label}」：已收錄的競品系列裡 ${st2.better} 個比草稿有利、${st2.worse} 個比草稿不利（共 ${st2.n} 個有資料）`;
    if (role === "manager") {
      const f10 = F("riy10"), s10 = f10 && standing(f10);
      if (r.cost.computable && s10) add({ kind: "cost_position", ref: "D0", fact: `每年持有成本（持有 ${r.cost.hold || 10} 年後解約）：` + fieldFact(f10, s10).replace(/^「[^」]+」：/, ""), angle: "費用位置怎麼解釋" });
      if (!r.cost.computable) add({ kind: "cannot", ref: "D0", fact: "草稿還不能試算，缺：" + r.cost.missing_labels.join("、"), angle: "什麼時候補齊" });
      for (const f of r.fields.filter((x) => !/^riy/.test(x.key))) { const z = standing(f); if (z && (z.weak || z.strong)) add({ kind: z.weak ? "weak" : "strong", ref: f.key, fact: fieldFact(f, z), angle: z.weak ? "為什麼這格比多數競品不利" : "這格比多數競品有利，成本怎麼吸收" }); }
      if (r.similar.list.length) add({ kind: "similar", ref: r.similar.list[0].id, fact: "最接近的競品：" + r.similar.list.map((x) => x.name).join("、"), angle: "跟最接近的幾張差在哪" });
      const hit = rules.filter((x) => x.result === "triggered"); if (hit.length) add({ kind: "rules", ref: hit[0].id, fact: `觸發 ${hit.length} 條規則：${hit.map((x) => x.id).join("、")}`, angle: "送審前要先處理哪些" });
    }
    if (role === "compliance") {
      const open = rules.filter((y) => y.result !== "not_triggered" && y.id !== "R7").sort((a, b) => (a.result === "triggered" ? 0 : 1) - (b.result === "triggered" ? 0 : 1)), shown = open.slice(0, REVIEW_RULES), rest = open.slice(REVIEW_RULES);   // R7 放在「計算日期」那一題
      for (const x of shown) add({ kind: x.result === "triggered" ? "rule_triggered" : "rule_no_data", ref: x.id, fact: `${x.id}（${x.article}）${x.result === "triggered" ? "觸發" : "缺資料"}：${x.message}${x.need && x.need.length ? "　缺：" + x.need.join("、") : ""}`, angle: x.result === "triggered" ? "怎麼處理" : "資料什麼時候補" });
      if (rest.length) add({ kind: "rule_more", ref: "D0", fact: `另外還有 ${rest.length} 條缺資料：${rest.map((y) => y.id).join("、")}`, angle: "這些資料誰來補" });
      const r53 = rules.find((y) => y.id === "R53");
      if (r53 && r53.result === "not_triggered" && r53.detail) add({ kind: "q10_invest", ref: "R53", fact: `第 1 年扣除額占保費 ${r53.detail.first_year_deduction_pct}%（R53，自訂檢查）`, angle: "扣完費用後還有沒有可以投資的金額" });
      const miss = r.cost.computable ? [] : r.cost.missing_labels; add({ kind: "q10_disclosure", ref: "D0", fact: miss.length ? "草稿沒填的費用：" + miss.join("、") : "五類費用裡草稿有填的都列得出來；「條款未載明」的要確認是不收還是沒寫", angle: "費用揭露完整嗎" });
      add({ kind: "q10_documents", ref: "D0", fact: "網站沒有送審文件，沒辦法比對草稿的費用跟送審文件一不一致", angle: "條款、說明書、送審文件的費用數字一致嗎" });
      const r7 = rules.find((y) => y.id === "R7"); add({ kind: "q10_dates", ref: "R7", fact: r7 ? `R7 評價日與給付期限：${r7.result === "triggered" ? "觸發" : r7.result === "no_data" ? "缺資料（" + r7.need.join("、") + "）" : "未觸發"}` : "評價日與給付期限沒有檢核結果", angle: "計算用的評價日跟條款寫的一致嗎" });
    }
    if (role === "channel") {
      for (const k of CHANNEL_KEYS) { const f = F(k), z = f && standing(f); if (z && (z.weak || z.strong)) add({ kind: z.weak ? "weak" : "strong", ref: k, fact: fieldFact(f, z), angle: z.weak ? "客戶或理專會不會嫌這格" : "這格可以怎麼講" }); }
      const cur = F("currencies"); if (cur && cur.draft) add({ kind: "currency", ref: "currencies", fact: "草稿的幣別：" + [].concat(cur.draft).join("、"), angle: "通路要的幣別有沒有" });
      add({ kind: "no_data", ref: "D0", fact: "網站沒有佣金、通路服務費、各銀行的銷售資料，只能從費用與規格的位置提問題", angle: "要先問哪一家銀行" });
    }
    W.reviews = W.reviews || {}; for (const it of items) W.reviews[it.id] = { ...it, role_name: ROLES[role] };   // role_name：finish 寫 reply 用（F179）
    return { role, role_name: ROLES[role], items, scope_note: scope.note, note: "只把 items 改寫成提問；每題 ref 寫 Q 編號；不要加 items 沒有的事實，不預測審查結果", refs: ["D0", ...items.map((x) => x.id), ...items.filter((x) => /^R\d+$/.test(x.ref)).map((x) => x.ref)] };
  },
};

// ---------- 解釋（E） ----------
const PARTS = [["load", "保費費用率"], ["acct", "帳戶管理費"], ["maint", "保單維護費"], ["surrender", "解約費用"], ["bonus", "加值給付"]];
/** 草稿的費用一次換一項成對方的值，重算持有 10 年後解約的每年持有成本 */
export function swapCost(draft, other, sc) {
  const P = PC(), V = P.val, curs = V(draft.cells.currencies) || [sc.currency || "TWD"];
  const base = { fees: JSON.parse(JSON.stringify(draft.fees)), surrender: V(draft.cells.surrender_by_year), currencies: curs, hold: draft.hold, product_type: draft.product_type };
  const zeroOf = (fees) => ((fees.example_zero || {}).keys || []);
  return PARTS.map(([part, label]) => {
    const x = JSON.parse(JSON.stringify(base));
    if (part === "surrender") x.surrender = V(other.cells.surrender_by_year);
    else {
      if (other.fees[part]) x.fees[part] = other.fees[part]; else delete x.fees[part];
      const z = zeroOf(x.fees).filter((k) => k !== part).concat(zeroOf(other.fees).includes(part) ? [part] : []); x.fees.example_zero = { keys: z };
      if (part === "load") x.hold = {};
    }
    const c = P.costOf(x, sc); return { part: label, riy10_if_swapped_pct: c.computable && c.riy ? pct(c.riy[c.hold || 10]) : null, missing: c.computable ? null : c.missing_labels };
  });
}
export const dev_explain = {
  name: "dev_explain", readOnly: true,
  description: "解釋結果。focus：cost_vs（跟 compare_id 比費用）、similar（為什麼最接近）、cannot（為什麼無法試算）、rule（rule_id 為什麼觸發）。",
  schema: { type: "object", additionalProperties: false, required: ["focus"], properties: {
    focus: { type: "string", enum: ["cost_vs", "similar", "cannot", "rule"] }, compare_id: { type: "string" }, rule_id: { type: "string", maxLength: 4 } } },
  run(args, ctx) {
    const st = state(ctx), { draft } = draftOf(st), r = evaluateState(st), sc = Object.assign({ fx: market().fx }, scenarioOf(st)), P = PC();
    if (args.focus === "cost_vs") {
      const o = market().byId.get(args.compare_id || ""); if (!o) return { error: "找不到商品 " + (args.compare_id || "（沒給 compare_id）") };
      const mine = r.cost, theirs = P.recordCost(o, sc);
      if (!mine.computable || !theirs.computable) return { draft_cannot: mine.computable ? null : mine.missing_labels, other_cannot: theirs.computable ? null : theirs.missing_labels, refs: ["D0", o.id] };
      const d10 = pct(mine.riy[mine.hold || 10]), swaps = swapCost(draft, o, sc).map((x) => Object.assign(x, { change_pct: x.riy10_if_swapped_pct == null ? null : +(x.riy10_if_swapped_pct - d10).toFixed(3) }));
      return { draft_riy10_pct: d10, other: { id: o.id, name: o.name }, other_riy10_pct: pct(theirs.riy[theirs.hold || 10]), swaps, label: mine.label, refs: ["D0", o.id] };
    }
    if (args.focus === "similar") return { list: r.similar.list.map((x) => ({ id: x.id, name: x.name, similarity_pct: Math.round((1 - x.distance) * 100), coverage_pct: Math.round(x.coverage * 100), parts: x.parts.map((p) => ({ label: p.label, minus_pct: +(p.contribution * 100).toFixed(1) })), not_compared: x.not_compared.map(labelOf) })), weights: r.similar.weights, refs: ["D0", ...r.similar.list.map((x) => x.id)] };
    if (args.focus === "cannot") return { computable: r.cost.computable, missing: r.cost.computable ? [] : r.cost.missing_labels, refs: ["D0"] };
    const id = String(args.rule_id || "").toUpperCase(), x = (r.rules ? r.rules.results : []).find((q) => q.id === id) || (r.rules ? r.rules.reminders : []).find((q) => q.id === id);
    if (!x) return { error: `這張草稿沒有檢核到 ${id || "（沒給 rule_id）"}` };
    const t = ruleTexts()[id] || null;
    return { id, article: x.article, result: x.result || "remind", message: x.message, need: x.need || [], detail: x.detail || null, verified: x.verified === true, url: x.url || null, scenario: scenarioOf(st), text: t ? t.text : null, text_source: t ? t.source_url : null, refs: ["D0", id] };
  },
};

export default [dev_draft_state, dev_try_versions, dev_propose_patch, dev_explain, dev_enumerate, dev_review];
