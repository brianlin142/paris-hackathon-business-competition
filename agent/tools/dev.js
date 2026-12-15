/* agent/tools/dev.js — 商品開發 agent 的工具（F95–F101，全部唯讀：只算，不寫草稿）。
 *   dev_draft_state 讀目前的草稿；dev_try_versions 一次另算 1–6 個版本（影子草稿）；dev_propose_patch 產生給使用者逐項勾選的提議；dev_explain 解釋結果。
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
const work = (ctx) => (ctx.dev = ctx.dev || { versions: {}, proposals: {}, seq: { V: 0, X: 0 } });
let _texts;
export const ruleTexts = () => { if (_texts === undefined) { try { _texts = JSON.parse(readFileSync(resolve(ROOT, "data/position-rule-texts.json"), "utf8")); } catch { _texts = {}; } } return _texts; };
export const setRuleTexts = (x) => { _texts = x; };

// ---------- 欄位名稱、目前的值、顯示 ----------
const EXTRA = { premium_load_pct: "保費費用率（%）", premium_load_tiers: "保費費用率（分級）", acct_fee_by_year: "帳戶管理費（逐年，每月 %）", surrender_by_year: "解約費用（逐年 %）", maint_fee: "保單維護費（每月）", maint_fee_waiver: "保單維護費免收門檻", withdrawal_min: "每次提領下限", withdrawal_remain: "提領後帳戶價值下限", payout_method: "撥回方式", loan_notice_pct: "借款通知門檻（%）", gmdb_fee: "身故保證費用" };
export function labelOf(key) {
  if (key.startsWith("rules.")) return (RULES().INPUTS[key.slice(6)] || key);
  const f = PC().FIELDS.find((x) => x.key === key); return EXTRA[key] || (f ? f.label : key);
}
function currentOf(draft, key) {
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
const tierOf = (key) => { const t = CFG().cost_tier; return t.never.includes(key) ? "never" : t.high.includes(key) ? "high" : t.mid.includes(key) ? "mid" : t.low.includes(key) ? "low" : null; };
const linksFor = (keys) => CFG().links.filter((l) => keys.includes(l.when)).map((l) => ({ when: l.when, look: l.look.map((x) => (/^R\d+$/.test(x) ? x : labelOf(x))), note: l.note }));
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
  description: "讀目前的草稿：每格的值、標準化費用、市場位置、最接近的競品、規則、資料範圍與日期。回答草稿的問題前先呼叫。",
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
    const st = state(ctx), W = work(ctx), cur = evaluateState(st), out = [];
    for (const v of args.versions) {
      const id = "V" + ++W.seq.V, item = { id, label: v.label, patch: v.patch || {}, scenario: v.scenario || null };
      const chk = rangeCheck(v.patch); if (chk.errs.length) { out.push(Object.assign(item, { error: chk.errs.join("；") })); continue; }
      try {
        const x = shadow(st, v.patch, v.scenario), f10 = x.after.fields.find((f) => f.key === "riy10"), p = f10 && (f10.peers.position || f10.peers.position_few);
        Object.assign(item, { changed: x.fields.filter((f) => !/^riy/.test(f.key)).map((f) => ({ key: f.key, label: f.label, from: f.from, to: f.to })),
          riy_pct: x.cost.riy ? Object.fromEntries(Object.entries(x.cost.riy).map(([y, c]) => [y, { from: pct(c.from), to: pct(c.to) }])) : null,
          cannot: x.after.cost.computable ? null : x.after.cost.missing_labels, position_riy10: p ? { below: p.below, equal: p.equal, above: p.above } : null,
          rules: { new: x.rules.new.map(ruleBrief), cleared: x.rules.cleared.map(ruleBrief) }, links: linksFor(Object.keys(v.patch || {})), warnings: chk.warns, full_patch: x.patch });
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
      const one = shadow(st, frag(it.key, it.value)), r10 = one.cost.riy && one.cost.riy[10];
      return { key: it.key, row: P.PATCH_ROW[it.key] || it.key.replace(/^rules\./, "rule:"), label: labelOf(it.key), from_display: show(it.key, currentOf(draft, it.key)), to_display: show(it.key, it.value), value: it.value, patch: frag(it.key, it.value),
        reason: it.reason, source: it.from, high_cost: tierOf(it.key) === "high", alone: { riy10_pct: r10 ? { from: pct(r10.from), to: pct(r10.to) } : null, rules_new: one.rules.new.map(ruleBrief), rules_cleared: one.rules.cleared.map(ruleBrief) } };
    });
    const all = shadow(st, whole), proposal = { id, draft_hash: hashOf(st), items, combined: { riy_pct: all.cost.riy ? Object.fromEntries(Object.entries(all.cost.riy).map(([y, c]) => [y, { from: pct(c.from), to: pct(c.to) }])) : null, rules_new: all.rules.new.map(ruleBrief), rules_cleared: all.rules.cleared.map(ruleBrief) },
      links: linksFor(keys), warnings: chk.warns.concat(items.some((x) => x.high_cost) ? ["後期改動成本高：保證、型態、幣別這類規格，說明書、試算與送審方式都要重做"] : []) };
    W.proposals[id] = proposal;
    return { proposal, refs: [id, ...[...all.rules.new, ...all.rules.cleared].map((r) => r.id)] };
  },
};

// ---------- 解釋（E） ----------
const PARTS = [["load", "保費費用率"], ["acct", "帳戶管理費"], ["maint", "保單維護費"], ["surrender", "解約費用"], ["bonus", "加值給付"]];
/** 草稿的費用一次換一項成對方的值，重算 10 年每年費用率 */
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
    const c = P.costOf(x, sc); return { part: label, riy10_if_swapped_pct: c.computable && c.riy ? pct(c.riy[10]) : null, missing: c.computable ? null : c.missing_labels };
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
      const d10 = pct(mine.riy[10]), swaps = swapCost(draft, o, sc).map((x) => Object.assign(x, { change_pct: x.riy10_if_swapped_pct == null ? null : +(x.riy10_if_swapped_pct - d10).toFixed(3) }));
      return { draft_riy10_pct: d10, other: { id: o.id, name: o.name }, other_riy10_pct: pct(theirs.riy[10]), swaps, label: mine.label, refs: ["D0", o.id] };
    }
    if (args.focus === "similar") return { list: r.similar.list.map((x) => ({ id: x.id, name: x.name, similarity_pct: Math.round((1 - x.distance) * 100), coverage_pct: Math.round(x.coverage * 100), parts: x.parts.map((p) => ({ label: p.label, minus_pct: +(p.contribution * 100).toFixed(1) })), not_compared: x.not_compared.map(labelOf) })), weights: r.similar.weights, refs: ["D0", ...r.similar.list.map((x) => x.id)] };
    if (args.focus === "cannot") return { computable: r.cost.computable, missing: r.cost.computable ? [] : r.cost.missing_labels, refs: ["D0"] };
    const id = String(args.rule_id || "").toUpperCase(), x = (r.rules ? r.rules.results : []).find((q) => q.id === id) || (r.rules ? r.rules.reminders : []).find((q) => q.id === id);
    if (!x) return { error: `這張草稿沒有檢核到 ${id || "（沒給 rule_id）"}` };
    const t = ruleTexts()[id] || null;
    return { id, article: x.article, result: x.result || "remind", message: x.message, need: x.need || [], detail: x.detail || null, verified: x.verified === true, url: x.url || null, scenario: scenarioOf(st), text: t ? t.text : null, text_source: t ? t.source_url : null, refs: ["D0", id] };
  },
};

export default [dev_draft_state, dev_try_versions, dev_propose_patch, dev_explain];
