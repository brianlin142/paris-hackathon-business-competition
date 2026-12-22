/* tools/fields_fees.mjs — 讀條款與商品說明書：文件物件（Doc）、費用一覽表、保險成本表、範例情境表（F76；由 tools/extract_fields.mjs 呼叫）
 * 每條規則 read(doc, p) 回 { a, b 原文起訖, v 兩份文件比對用, value 排序用, display, detail }；讀不到或讀不確定一律回 null，不猜。 */
import { pagesOf, findSurrender, findAdmin } from "./extract_clauses.mjs";

// ---------- 文件：去掉空白與頁首頁尾，記住每個字在第幾頁 ----------
export const squash = (s) => s.replace(/\s+/g, "");
const EDGE = 3;   // 頁首、頁尾各看幾列

/** 每頁重複出現的頁首頁尾（頁碼、商品名、合併使用聲明），會插進跨頁的段落和表格，先找出來。 */
function furniture(pages) {
  const n = new Map(), key = (l) => squash(l).replace(/\d+/g, "#");
  for (const p of pages) { const ls = p.split("\n").filter((x) => x.trim()); for (const k of new Set([...ls.slice(0, EDGE), ...ls.slice(-EDGE)].map(key))) n.set(k, (n.get(k) || 0) + 1); }
  const min = Math.max(3, pages.length * 0.5);
  return (l) => (n.get(key(l)) || 0) >= min;
}

export class Doc {
  constructor(pages, kind) {
    this.kind = kind; this.pages = pages;
    const isEdge = furniture(pages), t = [], seg = []; let n = 0;   // seg：每一列的 [起點, 頁, 那一頁的第幾列]
    pages.forEach((p, pi) => {
      const ls = p.split("\n"), idx = ls.map((x, i) => (x.trim() ? i : -1)).filter((i) => i >= 0), edge = new Set([...idx.slice(0, EDGE), ...idx.slice(-EDGE)].filter((i) => isEdge(ls[i])));
      for (const li of idx) { if (edge.has(li)) continue; const c = squash(ls[li]); t.push(c); seg.push([n, pi, li]); n += c.length; }
    });
    this.t = t.join(""); this.seg = seg;
  }
  /** 第 i 個字在哪：[頁（0 起）, 第幾列] */
  at(i) { let lo = 0, hi = this.seg.length - 1; while (lo < hi) { const k = (lo + hi + 1) >> 1; if (this.seg[k][0] <= i) lo = k; else hi = k - 1; } return [this.seg[lo][1], this.seg[lo][2]]; }
  /** 給 tools/marks.mjs 找要畫哪幾個字用：[a, b) 前後多帶幾列（規則讀到的範圍有時在值的前一列就停了）→ { text, win, ex }；win 是 [a, b)、ex 是它那幾整列，都是 text 去掉空白後的 [起, 訖) */
  around(a, b, before = 3, after = 14) {
    const S = this.seg, idx = (i) => { let lo = 0, hi = S.length - 1; while (lo < hi) { const k = (lo + hi + 1) >> 1; if (S[k][0] <= i) lo = k; else hi = k - 1; } return lo; };
    const i0 = idx(a), i1 = idx(b - 1); let s = i0, e = i1; while (s > 0 && i0 - s < before && S[s - 1][1] === S[i0][1]) s--; while (e + 1 < S.length && e - i1 < after && S[e + 1][1] <= S[i0][1] + 1) e++;
    const n0 = S[s][0], end = (k) => (k + 1 < S.length ? S[k + 1][0] : this.t.length);
    return { text: S.slice(s, e + 1).map(([, p, l]) => this.pages[p].split("\n")[l].replace(/\s+/g, " ").trim()).join("\n"), win: [a - n0, b - n0], ex: [S[i0][0] - n0, end(i1) - n0] };
  }
  /** [a, b) 這段文字 → { page, excerpt }（excerpt 是那一頁的原文整列；跨頁時只取第一頁） */
  span(a, b) {
    const [p, l0] = this.at(a), [q, e] = this.at(b - 1), l1 = q === p ? e : Infinity;
    return { page: p + 1, excerpt: this.pages[p].split("\n").slice(l0, l1 + 1).map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n") };
  }
  /** 從 from 起第一個符合的：{ m, a, b }；a、b 是整段的起訖 */
  find(re, from = 0, to = this.t.length) { const r = new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g"); r.lastIndex = from; const m = r.exec(this.t); return m && m.index + m[0].length <= to ? { m, a: m.index, b: m.index + m[0].length } : null; }
  all(re, from = 0, to = this.t.length) { const out = []; let x; while ((x = this.find(re, from, to))) { out.push(x); from = Math.max(x.b, x.a + 1); } return out; }
}

// ---------- 費用一覽表：先切出整張表，再切成一項一項 ----------
/** 「本公司收取之相關費用一覽表」在文件的 [a, b)；每份條款附表和說明書都有一張 */
export function feeTable(doc) {
  const h = doc.find(/費用項目(?:收取標準|收費標準|說明)(?:及說明|及費用)?一、/); if (!h) return null;
  const e = doc.find(/[三四五]、其他費用/, h.b);
  return { a: h.b - 2, b: e ? Math.min(e.a, h.b + 9000) : Math.min(doc.t.length, h.b + 6000) };
}
const CN1 = "一二三四五";
/** 費用表裡標題符合 re 的那一大項（「一、保費費用」到下一個「二、」）→ { a, b, body } 或 null */
export function feeItem(doc, tb, re) {
  for (let i = 0; i < 4; i++) {
    const h = doc.find(new RegExp(CN1[i] + "、(?:" + re.source + ")"), tb.a, tb.b); if (!h) continue;
    const n = doc.find(new RegExp(CN1[i + 1] + "、"), h.b, tb.b);
    return { a: h.a, b: n ? n.a : tb.b, body: doc.t.slice(h.b, n ? n.a : tb.b) };
  }
  return null;
}

// ---------- 數字與文字 ----------
const CND = { 零: 0, 一: 1, 二: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 壹: 1, 貳: 2, 參: 3, 叁: 3, 肆: 4, 伍: 5, 陸: 6, 柒: 7, 捌: 8, 玖: 9 };
const CNU = { 十: 10, 拾: 10, 百: 100, 佰: 100, 千: 1000, 仟: 1000 };
/** 「一百一十」「伍仟」「一百二十萬」「1,200」「300萬」→ 數字；讀不懂回 NaN */
export function num(s) {
  s = String(s).replace(/,/g, ""); if (/^\d+(?:\.\d+)?$/.test(s)) return +s;
  const w = s.match(/^(.+)(億|萬)$/); if (w) return num(w[1]) * (w[2] === "億" ? 1e8 : 1e4);
  const k = s.match(/^(.+)萬(.+)$/); if (k) return num(k[1]) * 1e4 + num(k[2]);
  let sum = 0, d = null;
  for (const c of s) { if (c in CND) { if (d) return NaN; d = CND[c]; } else if (c in CNU) { sum += (d == null ? 1 : d) * CNU[c]; d = null; } else return NaN; }
  return s ? sum + (d || 0) : NaN;
}
export const N = "(?:\\d[\\d,]*(?:\\.\\d+)?|[零一二兩三四五六七八九十百千壹貳參叁肆伍陸柒捌玖拾佰仟]+)(?:(?:億|萬)(?:[一二三四五六七八九十百千佰仟]+(?=元|日圓|美元|歐元|澳幣))?)?";
export const CUR = { 新臺幣: "TWD", 新台幣: "TWD", 美元: "USD", 歐元: "EUR", 英鎊: "GBP", 加幣: "CAD", 澳幣: "AUD", 紐幣: "NZD", 港幣: "HKD", 日圓: "JPY", 人民幣: "CNY", 南非幣: "ZAR" };
export const CURS = Object.keys(CUR).join("|");
export const trim0 = (n) => String(+(+n).toFixed(4));
export const comma = (n) => (+n).toLocaleString("en-US", { maximumFractionDigits: 4 });
const big = (n) => (n >= 1e8 && n % 1e6 === 0 ? trim0(n / 1e8) + " 億" : n >= 1e4 && n % 1000 === 0 ? comma(n / 1e4) + " 萬" : comma(n));
export const money = (cur, n) => (cur === "TWD" ? "NT$" + big(n).replace(/ 萬$/, "萬").replace(/ 億$/, "億") : cur + " " + big(n).replace(/ 萬$/, "萬").replace(/ 億$/, "億"));
export const NONE = "無";   // 只有文件明寫「無」「不收」才用
export const NOT_OFFERED = "未提供";   // 給付類：完整條款裡沒有這一項（tools/extract_fields.mjs 的 BENEFITS）
// 商品自己的主要幣別：只有台幣是 TWD；外幣商品以美元為準，沒有美元用第一個
export const mainCur = (p) => { const c = String(p.cur || ""); return /USD|美元/.test(c) ? "USD" : /^(?:TWD|台幣|新臺幣)/.test(c) ? "TWD" : c.slice(0, 3); };
/** real-data 寫「FX」的外幣商品：從文件找約定外幣 → [幣別…] 或 null */
export function docCurrency(doc) {
  const m = doc.find(new RegExp(`約定外幣(?:為[:：]|[:：]係指)((?:(?:${CURS})[、及]?)+)`)) || doc.find(new RegExp(`(?:約定外幣|本契約計價貨幣)((?:${CURS})+)(?:每次|最低|投資標的|部分提領|保單管理費)`)) || doc.find(new RegExp(`以((?:(?:${CURS})[、或及]?)+)為(?:貨幣單位|準)`))
    || doc.find(new RegExp(`約定外幣幣別保單維護費用(${CURS})\\d+(?=\\(2\\))`)) || doc.find(new RegExp(`後之餘額達:i\\.((?:(?:${CURS})[\\d.]+萬元或?){2,})`));   // 費用表列出的幣別：法巴 P514、P515，台壽 P672、P673
  return m && { a: m.a, b: m.b, v: m.m[1].match(new RegExp(CURS, "g")).map((x) => CUR[x]) };
}
export const pick = (amounts, p) => amounts.find((x) => x[0] === mainCur(p)) || amounts[0];

// ---------- 費用類的規則：read(doc, p) → { v 比對用, value 排序用, display, detail, a, b }，讀不到回 null ----------
export const pcts = (s) => [...s.matchAll(/(\d{1,2}(?:\.\d+)?)\s*%/g)].map((m) => +m[1]);
export const range = (xs, unit = "%") => { const lo = Math.min(...xs), hi = Math.max(...xs); return lo === hi ? trim0(lo) + unit : `${trim0(lo)}–${trim0(hi)}${unit}`; };
/** 去頁首頁尾、保留原本空白的文字（數字不會黏在一起） */
Doc.prototype.raw = function (a, b) {
  const [p, l] = this.at(a), [q, e] = this.at(b - 1), out = []; let first = true;
  for (const [n, pi, li] of this.seg) if ((pi > p || (pi === p && li >= l)) && (pi < q || (pi === q && li <= e))) {
    let s = this.pages[pi].split("\n")[li];
    if (first) { let k = a - n, i = 0; while (k > 0 && i < s.length) if (/\S/.test(s[i++])) k--; s = s.slice(i); first = false; }
    if (pi === q && li === e) { const head = pi === p && li === l ? a : n; let k = b - head, i = 0; while (k > 0 && i < s.length) if (/\S/.test(s[i++])) k--; s = s.slice(0, i); }
    out.push(s);
  }
  return out.join("\n");
};

function frontFee(doc) {
  const tb = feeTable(doc); if (!tb) return null;
  let it = feeItem(doc, tb, /保費費用/);
  if (!it) { const h = doc.find(/1\.保費費用(?=保費費用為)/, tb.a, tb.b), n = h && doc.find(/2\.身故保證費用/, h.b, tb.b);
    if (!n) return /保費費用/.test(doc.t) ? null : { a: tb.a, b: tb.a + 60, v: 0, absent: true };   // 費用一覽表沒有這一項，全文也沒提到
    it = { a: h.a, b: n.a }; }   // 台壽有身故保證的年金：放在「保險相關費用」第 1 項
  // 國泰 P533 說明書把下一大項又編成「一、」，在那裡截斷；註以後是說明，不當費率讀
  let end = it.b; for (const re of [/[一二]、保險相關費用/, /註\d?[:：]/]) { const x = doc.find(re, it.a + 6, end); if (x) end = x.a; }
  const body = doc.t.slice(it.a, end), raw = doc.raw(it.a, end), out = { a: it.a, b: end };
  if (/^.、保費費用(?:1\.保費費用)?(?:無|本公司未另外收取)[。.]?$/.test(body)) { const x = doc.find(/1\.保費費用(?:無|本公司未另外收取)/, it.a, end); return { ...out, ...(x && { a: x.a, b: x.b }), v: 0, value: 0, display: NONE }; }   // 原文段落指到寫「無」的那一行
  const two = [...body.matchAll(/第[一二三四五六七八九十]年(?:起)?(\d+(?:\.\d+)?)%(\d+(?:\.\d+)?)%/g)].map((m) => [+m[1], +m[2]]);   // 台壽 P644：每個年度「目標 超額」兩欄
  if (two.length && /年度目標保險費超額保險費/.test(body)) return { ...out, v: two, value: Math.max(...two.flat()), display: `目標 ${trim0(two[0][0])}%→${trim0(two[two.length - 1][0])}%（${two.length} 年）／超額 ${range(two.map((x) => x[1]))}` };
  const split = raw.match(/目標\s*保險費([\s\S]*?)(?:\(2\)|[12]\s*\.)\s*超額\s*保險費([\s\S]*)$/);   // 目標、超額分兩段列
  const yr = body.match(/保險費年度目標保險費超額保險費第1年/);   // 凱基 P605：同一張表兩欄，第 1 年那列的第二個數字是超額
  if (split || yr) {
    let t, x;
    if (yr) { const all = pcts(raw); x = [all[1]]; t = [all[0], ...all.slice(2)]; } else { t = /^\s*[:：]?\s*無/.test(split[1]) ? [0] : pcts(split[1]); x = /^\s*[:：]?\s*無/.test(split[2]) ? [0] : pcts(split[2]); }
    if (!t.length || !x.length) return null;
    // 法巴 P446、P447：級距是「累積繳費次數」，不是年度
    const times = split ? [...split[1].replace(/\s+/g, "").matchAll(/第(\d+)次(?:至第(\d+)次|\(含\)及以上)(\d+(?:\.\d+)?)%/g)] : [];
    if (times.length > 1 && times.length === t.length && !times[times.length - 1][2])
      return { ...out, v: [t, x], value: Math.max(...t, ...x), display: `目標 ${trim0(t[0])}%→${trim0(t[t.length - 1])}%（第 ${times[times.length - 1][1]} 次繳費起）／超額 ${range(x)}`, years: 0, detail: times.map((m) => [m[2] ? `第 ${m[1]}–${m[2]} 次` : `第 ${m[1]} 次起`, `目標保費的 ${m[3]}%`]) };
    if (times.length) return null;
    const years = t.length > 1 ? t.filter((r) => r > 0).length : 0, tt = t.length > 1 ? `${trim0(t[0])}%→${trim0(t[t.length - 1])}%（${t.length} 年）` : trim0(t[0]) + "%";
    return { ...out, v: [t, x], value: Math.max(...t, ...x), display: `目標 ${tt.replace(/^0%$/, "0")}／超額 ${range(x)}`, years };
  }
  const ps = pcts(raw.replace(/\d[\d,]*,\d{3}/g, " ")); if (!ps.length) return null;
  const both = /目標保險費保費費用率超額保險費保費費用率/.test(body), plan = body.match(/^.、保費費用(?:富邦集團)?(員工專案|保戶專案)(?:\(註1\))?保險費的\d+(?:\.\d+)?%/);   // 富邦 P577、P578、P584、P586：整張表只有專案一列
  if (plan && ps.length === 1) return { ...out, v: ps, value: ps[0], display: `${trim0(ps[0])}%（${plan[1]}）` };
  return { ...out, v: [...new Set(ps)].sort((x, y) => x - y), value: Math.max(...ps), display: range(ps), both };
}

// 台壽 P640：附表一 A 型、B 型各印一張解約費用率表（「商品類型(A 型):保單年度 1 2 … 5(含)以後 解約費用率 7% 5% … 0%」）；
// 原本 findSurrender 只讀到第一張（A 型），B 型漏掉（2026-12-20 使用者要求補上）
function typedSurrender(doc) {
  const h = doc.find(/1\.解約費用(?=按)/); if (!h) return null;
  const n = doc.find(/2\.部分提領/, h.b, h.b + 800); if (!n) return null;
  const bs = [...doc.t.slice(h.b, n.a).matchAll(/商品類型\(([A-Z])型\)[:：]保單年度(\d+)\(含\)以後解約費用率((?:\d+(?:\.\d+)?%)+)/g)];
  if (bs.length < 2) return null;
  const plans = [];
  for (const m of bs) {
    const r = [...m[3].matchAll(/(\d+(?:\.\d+)?)%/g)].map((x) => +x[1]), k = r.length;
    if (m[2] !== Array.from({ length: k }, (_, i) => i + 1).join("") || r[k - 1] !== 0) return null;   // 年度表頭要剛好 1…k、最後一欄「(含)以後」是 0%
    plans.push({ name: `${m[1]} 型`, rates: Array.from({ length: 10 }, (_, y) => r[Math.min(y, k - 1)]) });
  }
  return { a: h.a, b: n.a, v: plans, plans };
}

function surrenderFee(doc) {
  const typed = typedSurrender(doc); if (typed) return typed;
  const s = findSurrender(doc.pages); if (s) { const at = doc.locate(s.page, s.excerpt); return at && { ...at, v: s.rates, rates: s.rates }; }
  // 富邦寫成一行：「1.解約費用 第1年:7.5%,第2年:7%…第6年起:0%」
  const tb = feeTable(doc); if (!tb) return null;
  // 台壽 P643、P645–P647：費用表沒有解約費用這一項，條款也沒寫不收，照「條款未載明」（費用類沒提到不寫「無」）
  const h = doc.find(/1\.解約費用/, tb.a, tb.b + 200); if (!h) return null;
  const n = doc.find(/2\.部分提領/, h.b, h.b + 1500); if (!n) return null;
  let body = doc.t.slice(h.b, n.a); const out = { a: h.a, b: n.a };
  if (!body) { const x = doc.t.slice(n.b, n.b + 400).match(/^費用((?:第\d+年起?[:：][\d.]+%、?)+?)\1(?=[三四五六]、)/); if (x) { body = x[1]; out.b = n.b + 2 + x[1].length; } }   // 兩項標題排在一起，同一串費率印兩次
  const w = wideTable(body, "解約費用率"); if (w) return { ...out, v: w, rates: w };
  const ab = [...body.matchAll(/第(\d)年(?:及以後)?(\d+(?:\.\d+)?)%(\d+(?:\.\d+)?)%/g)];   // 國泰 A 型／B 型並列
  if (/保單年度解約費用率A型B型/.test(body) && ab.length && ab.every((m, i) => +m[1] === i + 1) && /及以後0%0%$/.test(body)) {
    const plans = ["A 型", "B 型"].map((name, k) => ({ name, rates: Array.from({ length: 10 }, (_, y) => +(ab[Math.min(y, ab.length - 1)][2 + k])) }));
    return { ...out, v: plans, plans };
  }
  const pay = [...body.matchAll(/第(\d+)次(?:以上)?第\d+(?:至\d+)?次(?:以上)?第\d+(?:至\d+)?次(?:以上)?第\d+(?:至\d+)?次(?:以上)?(\d+(?:\.\d+)?)%/g)].map((m) => [+m[1], +m[2]]);   // 凱基：依目標保險費繳交次數
  if (pay.length > 2 && pay.every((x, i) => x[0] === i + 1) && /實際目標保險費繳交次數相對應/.test(body)) return { ...out, v: pay, pay };
  if (/^(?:無|本公司未另外收取)[。.]?$/.test(body)) return { ...out, v: Array(10).fill(0), rates: Array(10).fill(0) };
  if (!/^(?:第\d+年(?:起)?[:：]\d+(?:\.\d+)?%[,，、。]?)+$/.test(body)) return null;
  const rates = Array(10).fill(null); let next = 1;
  for (const m of body.matchAll(/第(\d+)年(起)?[:：](\d+(?:\.\d+)?)%/g)) { if (+m[1] !== next++) return null; for (let y = +m[1]; y <= (m[2] ? 10 : +m[1]); y++) rates[y - 1] = +m[3]; }
  return rates.every((x) => x != null) ? { ...out, v: rates, rates } : null;
}
/** 那一頁裡跟 excerpt 第一列相同的位置 → { a, b } */
Doc.prototype.locate = function (page, excerpt) {
  const s = this.seg.find((x) => x[1] === page - 1); if (!s) return null;
  const ls = excerpt.split("\n").map(squash).filter(Boolean), i = this.t.indexOf(ls[0], s[0]); if (i < 0) return null;
  const last = ls[ls.length - 1], j = this.t.indexOf(last, i); return { a: i, b: (j < 0 ? i + ls[0].length : j + last.length) };
};

/** 台壽橫式表：「保單年度1234567(含)以後解約費用率12%10%…0%」→ 逐年費率；年度個數跟費率個數要一樣 */
function wideTable(body, label) {
  const m = body.match(new RegExp(`保單年度(\\d+)\\(含\\)以後${label}((?:\\d+(?:\\.\\d+)?%)+)`)); if (!m) return null;
  const v = m[2].split("%").filter(Boolean).map(Number); if ("123456789".slice(0, v.length) !== m[1]) return null;
  return Array.from({ length: 10 }, (_, y) => v[Math.min(y, v.length - 1)]);
}

function switchFee(doc, p) {
  const tb = feeTable(doc); if (!tb) return null;
  const h = doc.find(/\d\.(?:投資標的轉換費用?(?:\(即本險之保單行政管理費用\))?|轉換投資標的之作業費|投資標的轉換作業費)/, tb.a, tb.b); if (!h) return null;
  const n = doc.find(/\d\.(?!\d)|[三四五]、/, h.b, h.b + 700), b = n ? n.a : h.b + 400, s = doc.t.slice(h.b, b), out = { a: h.a, b };
  if (/^(?:無|本公司未另外收取)[。.]?$/.test(s)) return { ...out, v: 0, value: 0, display: NONE };
  let free, web = null, m;
  if ((m = s.match(/前(\d+)次申請轉換,免收/))) { free = +m[1]; const w = s.match(/第(\d+)至第(\d+)次申請轉換係以網際網路/); if (w) web = +w[2]; }
  else if ((m = s.match(new RegExp(`(?:在|累計未超過)(${N})次(?:以內)?者`)))) free = num(m[1]);
  else if ((m = s.match(new RegExp(`(?:提供)?(${N})次免費`)))) free = num(m[1]);
  else if ((m = s.match(new RegExp(`每件申請酌收新臺幣(${N})元`)))) return { ...out, v: [0, null, [["TWD", num(m[1])]]], value: num(m[1]), display: `每次 ${money("TWD", num(m[1]))}` };
  else return null;
  // 金額：「扣除15美元」「新臺幣伍佰元（之等值約定外幣金額）」「得依保單幣別分別收取十五美元、十八澳幣…」
  const after = s.replace(/^.*?(?:超過|第\s*\d+次|第十三次|自第七次起|本公司得)/, ""), am = feeAmounts(after); if (!am.length) return null;
  const a = pick(am, p), eq = /等值(?:之)?約定外幣/.test(s);
  return { ...out, v: [free, web, am], value: a[1], display: `每年 ${free} 次免費，之後 ${money(...a)}${eq ? " 等值" : ""}`, detail: [["免費次數", `每一保單年度 ${free} 次${web ? `（網路申請到第 ${web} 次）` : ""}`], ["超過後每次", am.map((x) => money(...x)).join("、") + (eq ? " 等值約定外幣" : "")]] };
}
/** 文字裡的金額 → [[幣別, 數字]…]；幣別在前（新臺幣500元、美元十五元）或在後（15美元、十八澳幣）；表格寫「本契約計價貨幣美元…(外幣/元)15」 */
export function feeAmounts(s) {
  const t = s.match(new RegExp(`本契約計價貨幣(${CURS})(${CURS})?[^\\d]{0,24}\\(外幣/元\\)(\\d+)`)); if (t && !t[2]) return [[CUR[t[1]], +t[3]]];
  const t2 = s.match(new RegExp(`本契約計價貨幣((?:${CURS}){2,})[^\\d]{0,24}\\(外幣/元\\)(\\d+)`));
  if (t2) { const cs = t2[1].match(new RegExp(CURS, "g")), d = t2[2], w = d.length / cs.length; if (Number.isInteger(w)) return cs.map((c, i) => [CUR[c], +d.slice(i * w, i * w + w)]); return []; }
  const out = [], seen = new Set(), add = (c, n) => { n = num(n); if (n > 0 && !seen.has(CUR[c])) { seen.add(CUR[c]); out.push([CUR[c], n]); } };
  const before = [...s.matchAll(new RegExp(`(${CURS})(${N})元`, "g"))], back = [...s.matchAll(new RegExp(`(${N})(${CURS})`, "g"))];
  if (before.length) for (const m of before) add(m[1], m[2]); else for (const m of back) add(m[2], m[1]);
  return out;
}

function withdrawalFee(doc, p) {
  const tb = feeTable(doc); if (!tb) return null;
  let h = doc.find(/2\.部分提領費用|[三四]、部分提領費用|2\.部分提領(?=同|無)/, tb.a, tb.b + 300); if (!h) return null;
  const e = doc.find(/[四五六]、其他費用|附表|投資型(?:壽險|年金)保單|註\d[:：]/, h.b, h.b + 2500), b = e ? e.a : h.b + 600;
  const s = doc.t.slice(h.b, b), out = { a: h.a, b }, sur = surrenderFee(doc);
  const extra = [];   // 費率以外的規則：每年幾次免費、超過每次多少
  let m, same = null, none = false;
  if (/^(?:無|本公司未另外收取|提?無。?領費用)[。.]?$/.test(s)) none = true;
  else if (/^同解約費用?|^同上|^按部分提領之保單帳戶價值乘以解約費用率/.test(s)) same = true;
  else if (/×「該保單年度解約費用率」/.test(s)) same = true;
  else if (/×「申請部分提領(?:時|當年度).*?解約費用率」/.test(s)) {   // 凱基把費率表再印一次：要跟解約費率相同才說「同」
    const v = pcts(doc.raw(h.a, b).replace(/的\s*\d+\s*%\s*以內/g, "")), w = sur && (sur.rates ? null : sur.pay);
    if (w) same = w.every((x, i) => v[i] === x[1]); else if (sur && sur.rates) { const uniq = sur.rates.slice(0, v.length); same = v.length > 1 && v.every((x, i) => x === uniq[i]); }
    if (!same) return null;
  } else if (/部分提領費用率如下表/.test(s)) {
    const w = wideTable(s.replace(/部分提領費用率(?=\d)/g, "解約費用率"), "解約費用率");
    if (/商品類型\(A型\)/.test(s)) { if (!(sur && sur.plans)) return null; same = true; } else { if (!w || !sur || !sur.rates || JSON.stringify(w) !== JSON.stringify(sur.rates)) return null; same = true; }
  } else if (/^(?:第\d+年(?:起)?[:：][\d.]+%[,，、。]?)+$/.test(s)) {
    const v = pcts(s); if (!sur || !sur.rates) return null; const n = v.length; if (!(v.every((x, i) => x === sur.rates[Math.min(i, 9)]) || v.slice(0, n / 2).every((x, i) => x === sur.rates[i]))) return null; same = true;
  }
  // 第一次提領、某個比例以內免費或低費率
  if ((m = s.match(/於第(\d+)保單年度內第一次申請部分提領時.*?百分之(.+?)以內的部分,其解約費用率調整為(\d+(?:\.\d+)?)%/))) extra.push(`第 ${m[1]} 年首次 ${num(m[2])}% 內 ${m[3]}%`);
  if ((m = s.match(/(?:但在|於)第([一二三四五六七八九十\d]+)保單年度至第([一二三四五六七八九十\d]+)保單年度內.*?(\d+)%以內的部分,不收取/))) extra.push(`第 ${num(m[1])}–${num(m[2])} 年每年首次 ${m[3]}% 內免費`);
  // 次數：國泰「同一保單年度內4次免費…扣除30美元」、凱基「第4保單年度起,每年部分提領超過12次者,則每次收取20美元」、台壽「享有四次免部分提領費用,第五次(含)起每次收取…」
  let free = null, from = null, am = [];
  if ((m = s.match(new RegExp(`(?:同一|每)保單年度內?有?(${N})次免費部分提領`)))) { free = num(m[1]); am = feeAmounts(s.slice(m.index)); const w = s.match(/每次部分提領之金額中扣除([\d,]+)元/); if (!am.length && w) am = [[mainCur(p), num(w[1])]]; }
  else if ((m = s.match(/(?:於第(\d+)保單年度起,)?每年部分提領超過(\d+)次者,則?每次收取/))) { from = m[1] ? +m[1] : null; free = +m[2]; am = feeAmounts(s.slice(m.index)); }
  else if ((m = s.match(new RegExp(`(?:於第([一二三四五六七八九十]+)保單年度起,)?每一?保單年度享有(${N})次免部分提領費用`)))) { from = m[1] ? num(m[1]) : null; free = num(m[2]); am = feeAmounts(s.slice(m.index)); }
  // 富邦：「6.部分提領之作業費 自第六保單年度起…收取新臺幣一千元…累計未超過四次者」
  const op = doc.find(/\d\.部分提領之作業費/, tb.a, tb.b);
  if (op) { const t = doc.t.slice(op.b, op.b + 260), y = t.match(/自第([一二三四五六七八九十]+)保單年度起/), f = t.match(/累計未超過([一二三四五六七八九十]+)次者/); if (!y || !f) return null; from = num(y[1]); free = num(f[1]); am = feeAmounts(t.split("但同一保單年度")[0]); }
  if (free != null && !am.length) return null;
  if (!none && !same && free == null) return null;
  if (free != null) { const a = pick(am, p); extra.push(`${from ? `第 ${from} 年起` : same ? "之後" : ""}每年 ${free} 次免費，超過每次 ${money(...a)}`); }
  const zero = none || (same && sur && sur.rates && sur.rates.every((x) => x === 0));
  const head = zero ? "無費用" : same ? "同解約費率" : "";
  return { ...out, v: [head, extra], value: null, display: (head === "無費用" && free != null ? extra : [head, ...extra]).filter(Boolean).join("；"), zero: zero && free == null, detail: am.length > 1 ? [["超過後每次", am.map((x) => money(...x)).join("、")]] : [] };
}

/** 管理費：沿用 extract_clauses 的 findAdmin，分成「帳戶管理費」（% 部分）與「保單維護費」（定額部分） */
function adminOf(doc) {
  const a = findAdmin(doc.pages); if (!a || !a.excerpt) return null;
  const at = doc.locate(a.page, a.excerpt); return at && { ...a, at, s: squash(a.excerpt) };
}
/** 「無」的原文段落指到寫「無」的那一行（整項都寫無的維持原位置） */
const noneAt = (doc, a, re) => { const x = doc.find(re, a.at.a, a.at.a + 3000); return x ? { a: x.a, b: x.b } : {}; };
/** 逐年不一樣的費率：「0.15%→0.05」（第 1 年→最後一個有收的年度）；每年一樣只寫一個數字 */
const stepPct = (r) => { const on = r.filter((x) => x > 0), z = on[on.length - 1]; return on.length && z !== r[0] ? `${trim0(r[0])}%→${trim0(z)}` : trim0(r[0]); };
function accountFee(doc) {
  const fb = fubonAdmin(doc); if (fb) return fb.account;
  const a = adminOf(doc); if (!a || a.kind === "unparsed" || a.kind === "absent") return null;
  const out = { ...a.at };
  // 「無」要文件明寫：整項寫無，或「帳戶管理費用:無」。只列定額、沒提到百分比的不算
  if (a.kind === "none" || (a.kind === "fixed" && /帳戶管理費用[:：]無/.test(a.s))) return { ...out, ...noneAt(doc, a, /帳戶管理費用[:：]無/), v: Array(10).fill(0), value: 0, rates: Array(10).fill(0), display: NONE };
  if (a.kind !== "table") return null;
  const r = a.rates, n = r.filter((x) => x > 0).length; let first = stepPct(r);
  if (r.some((x, i) => i < n && !(x > 0))) return null;
  // 依餘額分級：第 1 年印了好幾級時寫區間；讀不到其他級時寫「最高」
  const whole = doc.t.slice(a.at.a, a.at.a + 900), t1 = whole.match(/第1年((?:每月[\d.]+%){2,})/), t2 = [...whole.split("2.保險成本")[0].matchAll(/\(含\)以後每月費用率(\d\.\d+)%/g)].map((m) => +m[1]);
  const tiers = t1 ? pcts(t1[1]) : t2.length > 1 ? t2 : null;
  // 分級又逐年遞減時不寫第 1 年的區間（看起來會像每年都一樣），寫最高那一級從第 1 年到最後一年
  const uneven = first.includes("→");
  if (tiers && !uneven) first = range(tiers, ""); else if (tiers || a.tiered) first = "最高 " + first;
  return { ...out, v: r, value: Math.max(...r), rates: r, display: `${first}%／月，${n >= 10 ? "每年都收" : `收 ${n} 年`}`, tiers, tiered: a.tiered };
}
function maintFee(doc, p) {
  const tb = feeTable(doc), tw = tb && doc.find(/「保單管理費」之收取標準第一保單年度免收第二保單年度/, tb.a, tb.b);
  if (tw) {   // 台壽 P668–P671：第 1 年免收，之後依「高保費優惠」與保單張數
    const m = doc.find(new RegExp(`\\(a\\)第一張保單[:：]每月為((?:或?(?:${CURS})${N}元)+)`), tw.b, tw.b + 600); if (!m) return null;
    const am = feeAmounts(m.m[1]), x = pick(am, p); return { a: tw.a, b: m.b, v: am, value: x[1], display: `${money(...x)}／月，第 1 年免收` };
  }
  const fb = fubonAdmin(doc, p); if (fb) return fb.maint;
  const no = tb && doc.find(/[一二]、保單管理費[:：]無(?=[二三]、)/, tb.a, tb.b); if (no) return { a: no.a, b: no.b, v: 0, value: 0, display: NONE };   // 國泰：「保單行政費」收 %，另一項「保單管理費:無」
  const a = adminOf(doc); if (!a || a.kind === "unparsed" || a.kind === "absent") return null;
  const out = { ...a.at };
  if (a.kind === "none" || /保單維護費用[:：]無/.test(a.s)) return { ...out, ...noneAt(doc, a, /保單維護費用[:：]無/), v: 0, value: 0, display: NONE };
  if (!a.fixed) return null;
  const x = pick(a.fixed.amounts, p), [cur, n] = x, whole = doc.t.slice(a.at.a, a.at.a + 1600), zh = { TWD: "(?:新臺幣)?", USD: "美元" }[cur] || Object.keys(CUR).find((k) => CUR[k] === cur);
  let free = null, m, step = null;
  if ((m = whole.match(new RegExp(`高保費優惠標準(?:\\(每一保單年度\\))?.{0,120}?${zh || "(?:新臺幣)"}(\\d[\\d,]*)(?:元)?\\(含\\)`))) && cur !== "TWD") free = num(m[1]);
  else if ((m = whole.match(/餘額達新臺幣(\d[\d,]*萬?)元?\(含\)/))) free = num(m[1]);
  else if ((m = whole.match(/(\d[\d,.]*萬)(?:美元)?\(含\)以上免收/))) free = num(m[1]);
  else if ((m = whole.match(new RegExp(`後之餘額達(?:美元|新臺幣)(${N})元者`)))) free = num(m[1]);   // 台壽
  else if ((m = whole.match(/保險費餘額達(\d[\d,.]*萬)\(含\)以上,當月免收/))) free = num(m[1]);
  else if ((m = whole.match(/(\d[\d,.]*萬)(?:美元)?\(含\)以上(\d+)元/))) step = [num(m[1]), +m[2]];
  const online = !free && /電子郵件寄發.{0,40}免收當月保單維護費用/.test(whole);
  return { ...out, ...maintCell(a.fixed.amounts, x, { years: a.fixed.years, free, step, note: online ? "電子通知免收" : a.fixed.waivable && !free ? "符合條件免收" : "" }) };
}
function maintCell(amounts, [cur, n], { years = null, free = null, step = null, note = "" }) {
  const short = (v) => big(v) + (/[萬億]$/.test(big(v)) ? "" : " ");
  return { v: [amounts, free, step, note], value: n, display: [`${money(cur, n)}／月`, years && `收 ${years} 年`, free && `滿 ${short(free)}免收`, step && `${short(step[0])}以上 ${money(cur, step[1])}`, note].filter(Boolean).join("，"),
    detail: amounts.length > 1 ? [["各幣別每月", amounts.map((y) => money(...y)).join("、")]] : [] };
}
/** 富邦條款與說明書：「保單管理費」是定額，「保單帳戶管理費」是百分比；兩項分開列 */
function fubonAdmin(doc, p = {}) {
  if (!/富邦人壽/.test(doc.t.slice(0, 3000))) return null;
  const tb = feeTable(doc); if (!tb) return null;
  const end = (h, n) => { const x = doc.find(/[三四]、投資相關費用|\d\.(?:保險成本|保單帳戶管理費)/, h.b, h.b + n); return x ? x.a : h.b + n; };
  const r = { account: null, maint: null }, m = doc.find(/保單管理費(?=係指|本公司未另外收取)/, tb.a, tb.b), a = doc.find(/保單帳戶管理費(?=\(註1\)依|依)/, tb.a, tb.b);
  if (m) {
    const b = end(m, 420), s = doc.t.slice(m.b, b), o = { a: m.a, b };
    if (/^本公司未另外收取/.test(s)) r.maint = { ...o, v: 0, value: 0, display: NONE };
    else { const am = feeAmounts(s.split("。")[0]), f = s.match(/總額≧(\d+萬)元者,當月免收/); if (am.length) r.maint = { ...o, ...maintCell(am, pick(am, p), { free: f ? num(f[1]) : null, note: /申請電子服務通知,免收/.test(s) ? "電子通知免收" : "" }) }; }
  }
  if (a) {
    const b = end(a, 420), s = doc.t.slice(a.b, b), o = { a: a.a, b };
    const one = [...s.matchAll(/第(\d)年(起)?[:：](?:每月)?(\d+(?:\.\d+)?)%/g)], grp = [...s.matchAll(/第1-(\d)年[:：](\d+(?:\.\d+)?)%\/月,第(\d)年起[:：]0%/g)];
    if (one.length > 2 && one.every((x, i) => +x[1] === i + 1) && one[one.length - 1][2]) { const rates = Array.from({ length: 10 }, (_, y) => +one[Math.min(y, one.length - 1)][3]); r.account = { ...o, v: rates, value: rates[0], rates, display: `${stepPct(rates)}%／月，收 ${rates.filter((x) => x > 0).length} 年` }; }
    else if (grp.length) { const n = +grp[0][1], tiers = grp.map((x) => +x[2]), hi = Math.max(...tiers), rates = Array.from({ length: 10 }, (_, y) => (y < n ? hi : 0)); r.account = { ...o, v: rates, value: hi, rates, tiers, tiered: true, display: `${range(tiers, "")}%／月，收 ${n} 年` }; }
  }
  return r;
}

// ---------- 保險成本（變額壽險、變額萬能壽險） ----------
/** 保險成本表：45 歲男性換成「每月每萬元淨危險保額」。只換單位，原文的單位與數字放 detail；ages 是整張表逐歲的 [年齡, 男, 女]（已換成每月每萬元，比較表讓使用者自己選年齡、性別試算，F135） */
function coiTable(doc, p) {
  if (/年金/.test(p.sub)) return null;
  const heads = doc.all(/(?:保險成本(?:費率)?表|月繳保險成本)[^年]{0,60}?單位[:：]?[^年]{0,12}(?:\/?每年|每月)?每(千|萬|十萬|拾萬)[^年保]{0,8}淨危險保額/);
  heads.push(...doc.all(/標準體之費率表[^。]{0,40}?\(每月\)單位:元\/每(萬)(?:淨)?危險保額(?:\(註:以該保單幣別為準\))?/));   // 富邦附表五、附表六
  const h = heads.find((x) => /^\)?(?:保險)?年齡(?:\\性別)?男性?女性?/.test(doc.t.slice(x.b, x.b + 20))); if (!h) return null;
  const head = doc.t.slice(h.a - 8, h.b), per = { 千: 1e3, 萬: 1e4, 十萬: 1e5, 拾萬: 1e5 }[h.m[1]], yearly = /每年每/.test(head), monthly = /每月|月繳/.test(head); if (yearly === monthly) return null;
  const rows = new Map(); let bad = 0, misses = 0, at = null, last = h.b;
  const [p0, l0] = doc.at(h.b - 1);
  for (const [n, pi, li] of doc.seg) {
    if (pi < p0 || (pi === p0 && li <= l0)) continue; if (pi > p0 + 2) break;
    const tk = doc.pages[pi].split("\n")[li].trim().replace(/(?:\s+-){3}(?=\s|$)/g, "").split(/\s+/).map((x) => x.replace(/,/g, "")), nums = tk.every((x) => /^\d+(?:\.\d+)?$/.test(x));
    if (!nums || tk.length % 3) { if (rows.size && ++misses > 6) break; continue; }
    misses = 0;
    for (let i = 0; i < tk.length; i += 3) { const a = +tk[i], m = +tk[i + 1], f = +tk[i + 2]; if (!Number.isInteger(a) || a > 111 || rows.has(a)) { bad++; continue; } rows.set(a, [m, f]); if (a === 45) at = [n, pi, li]; last = n; }
  }
  // 檢查：35／45／55 歲都有，男性不低於女性，而且 35–85 歲逐歲遞增
  const ages = [...rows.keys()].filter((a) => a >= 35 && a <= 85).sort((x, y) => x - y);
  if (bad || ![35, 45, 55].every((a) => rows.has(a)) || ages.some((a, i) => i && (rows.get(a)[0] < rows.get(ages[i - 1])[0] || rows.get(a)[0] < rows.get(a)[1]))) return null;
  const k = 1e4 / per / (yearly ? 12 : 1), conv = (x) => Math.round(x * k * 100) / 100, unit = `${yearly ? "每年" : "每月"}每${h.m[1].replace("拾", "十")}元`;
  const cur = mainCur(p), v = [35, 45, 55].map((a) => [a, ...rows.get(a)]);
  const life = doc.t.slice(h.a - 30, h.b + 10).match(/(\d+%×)?臺灣壽險業第.回經驗生命表/);
  return { a: at[0], b: at[0] + squash(doc.pages[at[1]].split("\n")[at[2]]).length, v: [unit, v], value: v[1][1] * k, formula: `原文${unit} ${comma(v[1][1])}${per === 1e4 ? "" : ` ${per > 1e4 ? "÷" : "×"} ${comma(per > 1e4 ? per / 1e4 : 1e4 / per)}`}${yearly ? " ÷ 12" : ""} ＝ ${conv(v[1][1]).toFixed(2)}`, display: cur === "FX" ? `${conv(v[1][1]).toFixed(2)}（約定外幣）` : `${cur === "TWD" ? "NT$" : cur + " "}${conv(v[1][1]).toFixed(2)}`, unit: "每月每萬元",
    detail: [...v.map(([a, m, f]) => [`${a} 歲`, `男 ${conv(m).toFixed(2)}／女 ${conv(f).toFixed(2)}（原文 ${comma(m)}／${comma(f)}）`]), ["原文單位", unit + "淨危險保額"], ...(life ? [["生命表", life[0]]] : [])],
    ages: [...rows.keys()].sort((x, y) => x - y).map((a) => [a, ...rows.get(a).map((x) => +(x * k).toPrecision(10))]) };
}

// ---------- 說明書的範例情境表：各報酬率下逐年的帳戶價值與解約金 ----------
const TOK = /\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d+)?|-+|[停失]效/g;   // 有的 PDF 數字黏在一起（「911,8511,000,000」），照千分位切開
const val = (x) => (/^\d/.test(x) ? +x.replace(/,/g, "") : /^[停失]效$/.test(x) ? null : 0);
/** 一列「年度 年齡 數字…」→ 字串陣列；不是這種列回 null */
function tableRow(l) {
  l = l.replace(/\s-?\s*100%(?=\s)/g, " ");   // 凱基 P634：表裡多一欄「投資比例 100%」
  if (!/^\s*\d{1,3}\s+\d{1,3}\s/.test(l) || /[^\d\s,.\-停失效]/.test(l)) return null;
  const m = l.match(/^\s*(\d{1,3})\s+(\d{1,3})\s+(.*)$/); return m && [m[1], m[2], ...(m[3].match(TOK) || [])];
}
/** 全文的情境表：[{ a（第 1 年那一列的起點）, head（表前面的字）, rows: Map(年度 → 字串陣列) }] */
export function illustrationTables(doc) {
  const out = []; let cur = null, prev = [];
  for (const [n, pi, li] of doc.seg) {
    if (pi > 60) break;
    const l = doc.pages[pi].split("\n")[li], r = tableRow(l);
    if (r && r[0] === "1" && +r[1] <= 90 && r.length >= 4) { cur = { a: n, page: pi + 1, age: +r[1], head: prev.slice(-110).join(""), rows: new Map([[1, r]]), from: n, to: n + squash(l).length, ends: { 1: n + squash(l).length }, gap: 0 }; out.push(cur); prev = []; continue; }
    if (cur && r && +r[0] > Math.max(...cur.rows.keys()) && +r[1] - +r[0] === cur.age - 1) { cur.rows.set(+r[0], r); cur.ends[+r[0]] = n + squash(l).length; cur.gap = 0; if (+r[0] <= 10) cur.to = n + squash(l).length; prev = []; continue; }
    prev.push(squash(l)); if (cur && ++cur.gap > 25) cur = null;
  }
  return out.filter((t) => t.rows.size >= 5);
}
/** 表裡哪幾欄是（帳戶價值, 解約金）：用「解約金 ＝ 帳戶價值 ×（1 − 那一年的解約費率）」逐年驗證。欄位用「從右邊數第幾欄」記（有的列左邊少印空格） */
export function valuePairs(t, rates) {
  const ys = []; for (let y = 1; y <= 10 && t.rows.has(y); y++) ys.push(y);
  if (ys.length < 5) return [];
  const w = Math.min(...ys.map((y) => t.rows.get(y).length)), cell = (y, k) => val(t.rows.get(y)[t.rows.get(y).length - 1 - k]), out = [];
  for (let c = 0; c < w - 2; c++) for (let a = c + 1; a <= Math.min(c + 4, w - 3); a++) {
    // 法巴 P510–P513：第 3 年的帳戶價值有 25% 只收 1%，那一年的解約金會略高；容許一年不符，但要在 1.5 個百分點以內
    let off = 0; const ok = ys.every((y) => { const A = cell(y, a), C = cell(y, c), d = C - A * (1 - rates[y - 1] / 100); return A > 100 && C > 0 && (Math.abs(d) <= 1.01 || (d > 0 && d / A < 0.015 && C <= A && ++off <= 1)); });
    if (ok && (rates.some((x) => x > 0) || new Set(ys.map((y) => cell(y, a))).size > 2)) { out.push({ a, c }); break; }
  }
  // 沒有解約費用時好幾欄會一樣（帳戶價值、解約金、身故給付），相連的只留一組
  return rates.every((x) => !x) ? out.filter((p, i) => !out.slice(0, i).some((q) => ys.every((y) => cell(y, q.a) === cell(y, p.a)))).reverse() : out.reverse();
}
export const scenarioHeads = (s) => [...s.matchAll(/報酬率(?:為)?((?:[+\-]?\d+%)+)/g)].flatMap((m) => m[1].split("%").filter(Boolean).map(Number));

/** 同一個情境裡的身故給付那一格：印在帳戶價值和解約金中間（國泰、富邦），或解約金右邊（法巴、凱基、台壽）；要不低於帳戶價值才算 */
function deathCell(r, { a, c }, av) {
  const at = (k) => (k >= 0 ? val(r[r.length - 1 - k]) : null), mid = []; for (let k = a - 1; k > c; k--) mid.push(at(k));
  return [...mid, at(c - 1)].find((x) => x != null && x >= av && x > 0) ?? null;
}

function illustration(doc, p) {
  const why = (x) => { if (p.debug) p.debug(x); return null; };
  if (doc.kind !== "prospectus") return null;
  const sur = surrenderFee(doc) || p.sur; if (!sur) return null;
  const rates = sur.rates || (sur.plans && sur.plans[0].rates) || (sur.pay ? null : undefined); if (rates === undefined) return null;   // null：依繳費次數收（凱基 P616、P634），不能用年度費率驗證，只認表頭寫明的欄位
  const sc = new Map(); let first = null;   // 報酬率 → { y: [帳戶價值, 解約金] }；同一個情境印很多次（甲乙型、累積／撥回型）取第一次
  for (const t of illustrationTables(doc)) {
    const ps = rates ? valuePairs(t, rates) : []; let cols = ps;
    const last = t.rows.get(1).length;
    if (!rates) {   // 每個情境三欄：每年保單管理費、年度末保單帳戶價值、年度末解約金；解約金要低於帳戶價值
      const k = ((t.head.match(/(?:每年保單管理費年度末保單帳戶價值年度末解約金)+$/) || [""])[0].match(/解約金/g) || []).length; cols = Array.from({ length: k }, (_, i) => ({ a: (k - 1 - i) * 3 + 1, c: (k - 1 - i) * 3 }));
      if ([...t.rows.values()].some((r) => cols.some((x) => !(val(r[r.length - 1 - x.a]) >= val(r[r.length - 1 - x.c]))))) continue;
    }
    const one = rates && rates.every((x) => !x) ? (t.head.slice(-200).match(/保單帳戶價值\/年度末解約金(?:年度末壽險保障)?/g) || []) : [];   // 凱基：帳戶價值和解約金印在同一欄
    if (!ps.length && one.length > 1) { const step = /壽險保障/.test(one[0]) ? 4 : 1; cols = one.map((_, i) => { const k = (one.length - 1 - i) * step + (step > 1 ? 1 : 0); return { a: k, c: k }; }); }
    const flat = rates && rates.every((x) => !x) && t.head.slice(-200).match(/(?:(?:期末)?保單帳戶價值解約金)+$/);   // 沒有解約費用、0% 情境每年都同一個數字：照表頭算欄位
    if (flat) { const n = flat[0].match(/解約金/g).length; cols = Array.from({ length: n }, (_, i) => ({ a: (n - 1 - i) * 2 + 1, c: (n - 1 - i) * 2 })); }
    if (!cols.length || last < 4) continue;
    const hs = scenarioHeads(t.head).slice(-cols.length); if (hs.length !== cols.length || new Set(hs).size !== hs.length) continue;
    if (hs.some((h) => sc.has(h))) { if (sc.has(0)) break; continue; }
    if (!first) first = t;
    hs.forEach((h, i) => { const by = {}; for (const [y, r] of t.rows) if (y <= 20) { const A = val(r[r.length - 1 - cols[i].a]), C = val(r[r.length - 1 - cols[i].c]); if (A != null && C != null) by[y] = [A, C, deathCell(r, cols[i], A)]; } sc.set(h, { by, t }); });
  }
  if (!sc.has(0) || !first) return why("沒有 0% 情境" + [...sc.keys()]);
  const pr = premiumOf(doc, first, sc.get(0).t); if (!pr) return why("保費讀不到：" + first.head.slice(-60));
  const z = sc.get(0).by, year = (y) => pr.cum(y); if (!z[5] || !z[1]) return null;
  if (!(z[1][0] / year(1) > 0.2 && z[1][0] / year(1) <= 1.02)) return why(`比值不合理 ${z[1][0]}/${year(1)} ${pr.text}`);
  const order = [...sc.keys()].sort((x, y) => y - x), ys = [1, 3, 5, 10].filter((y) => z[y]), t0 = sc.get(0).t;
  const sign = (h) => (h > 0 ? "+" + h : String(h)) + "%";
  const cells = order.map((h) => ({ label: h === 0 ? "0%" : sign(h), values: ys.map((y) => (sc.get(h).by[y] ? { year: y, av: sc.get(h).by[y][0], cv: sc.get(h).by[y][1], paid: year(y) } : null)).filter(Boolean) }));
  const av5 = z[5][0] / year(5) * 100, l1 = (1 - z[1][1] / year(1)) * 100;
  return { a: t0.a, b: t0.to, v: [Math.round(av5 * 100) / 100, Math.round(l1 * 100) / 100], cells, age: first.age, gender: pr.gender, premium: pr.text, cond: `${first.age} 歲${pr.gender ? pr.gender : ""}，${pr.text}`, av5, l1, z5: z[5], z1: z[1], death1: z[1][2], said: saidAmount(doc, first), paid5: year(5), paid1: year(1), lev: payEnd(z, year, pr.yrs, t0), display: `${av5.toFixed(1)}%`, order };
}
/** 保障槓桿看的那一年（F183）：繳費期滿那一年（之後累計已繳保費都不再增加；躉繳＝第 1 年）；
 *  範例文字寫「繳 20 年」、表只印到第 20 年的用那一年；範例一直繳到表的最後一列的看第 10 年（open）。回 { y, death, paid, open, b（那一列的結尾）} 或 null */
function payEnd(z, year, yrs, t) {
  const ys = Object.keys(z).map(Number).filter((y) => Number.isFinite(year(y))).sort((a, b) => a - b);
  let y = ys.find((k, i) => i < ys.length - 1 && ys.slice(i + 1).every((j) => year(j) === year(k))), open = false;
  if (y == null && yrs && ys.includes(yrs)) y = yrs;
  if (y == null && ys.includes(10)) { y = 10; open = true; }
  if (y == null || !z[y] || !(z[y][2] > 0)) return null;
  // 那一列同一個身故給付數字可能每個情境都印一次：記下 0% 情境那一格是這一列裡第幾個這個數字（從 0 數，緊接在 0% 帳戶價值後面的那一個），畫線用
  const r = t.rows.get(y) || [], vs = r.map(val), av = vs.lastIndexOf(z[y][0]), same = vs.map((v, i) => (v === z[y][2] ? i : -1)).filter((i) => i >= 0);
  const k = av < 0 ? -1 : same.findIndex((i) => i >= av);
  return { y, death: z[y][2], paid: year(y), open, b: (t.ends && t.ends[y]) || t.to, nth: same.length > 1 && k >= 0 ? k : null };
}
/** 範例文字寫的基本保額（「約定基本保額為美元11萬元」「基本保額 57,000.00 美元」「所繳保險費之 140%」回 { pct }）；讀不到回 null */
function saidAmount(doc, t) {
  const s = doc.t.slice(Math.max(0, t.a - 1600), t.a), at = Math.max(s.lastIndexOf("範例說明"), s.lastIndexOf("圖表說明如下"), s.lastIndexOf("範例:"), s.lastIndexOf("假設甲君為"), s.search(/假設甲君\(?\d/), s.lastIndexOf("假設陳先生")), near = at < 0 ? s : s.slice(at);
  const pct = near.match(/基本保額(?:[甲乙丙丁戊]型)?為所繳保險費之(\d+)%/); if (pct) return { pct: +pct[1] };
  const m = [...near.matchAll(/基本保額(?:為)?(?:[甲乙丙丁戊]型)?(?:新臺幣|美元|美金)?([\d,]+(?:\.\d+)?)(萬)?(?:美元|元|。|的保障)/g)].filter((x) => !/最高$/.test(near.slice(0, x.index))).pop(); return m ? { sa: num(m[1]) * (m[2] ? 1e4 : 1) } : null;
}
/** 範例的保費：{ cum(y) 第 y 年底累計已繳, text, gender }。有「保險費」欄的照表加總，沒有的照範例文字 */
export function premiumOf(doc, t, t0) {
  const s = doc.t.slice(Math.max(0, t.a - 1600), t.a), at = Math.max(s.lastIndexOf("範例說明"), s.lastIndexOf("圖表說明如下"), s.lastIndexOf("範例:"), s.lastIndexOf("假設甲君為"), s.search(/假設甲君\(?\d/)), near = at < 0 ? s : s.slice(Math.max(0, at - 30));
  const gm = [...near.matchAll(/男性|女性|先生|小姐|女士/g)][0], gender = gm ? (/男|先生/.test(gm[0]) ? "男性" : "女性") : "";
  const amt = (m) => num(m[1]) * (m[2] ? 1e4 : 1), M = "(?:\\(以下同\\))?(?:新臺幣|美元|美金|澳幣)?(?:\\(以下同\\))?", X = "([\\d,]+(?:\\.\\d+)?)(萬)?(?:美元|元|澳幣|,被保險人)";
  const curName = /新臺幣|萬元|[\d]元/.test(near) && !/美元|美金/.test(near) ? "TWD" : /美元|美金/.test(near) ? "USD" : /澳幣/.test(near) ? "AUD" : "TWD";
  const head = t.head.slice(-260), row = (y) => t0.rows.get(y), col = (y, k) => { const r = row(y); if (!r) return 0; if (r.length === row(1).length) return val(r[k]);
    return ks && ks.length === 2 && k === 3 && r.length === row(1).length - 1 && r[2] === row(1)[3] ? val(r[2]) : 0; };   // 第 2 年起躉繳那一欄空白、只剩超額保險費
  const colSum = (ks) => (y) => { let x = 0; for (let i = 1; i <= y; i++) { if (!row(i)) return NaN; for (const k of ks) x += col(i, k); } return x; };
  let ks = null;   // 表裡的保險費欄（第幾欄，從 0 起）
  const yearly = near.match(new RegExp(`(?:每年繳交(?:目標)?保險費|年繳(?:定期|目標)?保險費|年繳化目標保險費)${M}${X}`));
  const once = near.match(new RegExp(`(?:一次保險費|第一次保險費|躉繳(?:目標)?保險費|繳交保險費)${M}${X}`));
  if (/目標保險費(?:年繳|定期|不定期)?超額保險費/.test(head)) ks = [2, 3]; else if (/年齡(?:躉繳|年繳|每年|第一期)?(?:目標)?保險費/.test(head)) ks = [2]; else if (/年齡保證最低身故給付金額(?:\(換匯前\))?保險費/.test(head)) ks = [3];
  const monthly = near.match(new RegExp(`每月繳[交付]保險費${M}${X}`));
  if (/年齡累[積計](?:已繳)?保險費/.test(head)) return { cum: (y) => col(y, 2), text: col(5, 2) === col(1, 2) ? `躉繳 ${money(curName, col(1, 2))}` : `第 1 年繳 ${money(curName, col(1, 2))}，5 年共 ${money(curName, col(5, 2))}`, gender };
  if (ks) {
    const f = colSum(ks), n1 = f(1), n2 = f(2), lump = n2 === n1; if (!(n1 > 0)) return null;
    const said = yearly || once; if (said && ks.length === 1 && Math.abs(amt(said) * (monthly ? 12 : 1) - n1) > 0.5) return null;   // 表和範例文字的保費要一樣
    return { cum: f, text: lump ? `躉繳 ${money(curName, n1)}` : `第 1 年繳 ${money(curName, n1)}，5 年共 ${money(curName, f(5))}`, gender };
  }
  const mon20 = near.match(new RegExp(`要保人每月繳付(?:目標)?保險費${M}${X},連續繳[付交](?:目標保險費)?(\\d+)年`));   // 法巴 P446、P447
  if (mon20) { const n = amt(mon20) * 12, yrs = +mon20[3]; return { cum: (y) => n * Math.min(y, yrs), yrs, text: `每月繳 ${money(curName, n / 12)}，繳 ${yrs} 年`, gender }; }
  if (yearly) { const n = amt(yearly), e = near.match(/持續繳費至年滿(\d+)歲/), e2 = near.match(/持續繳費(\d+)年|且(\d+)年皆按時繳交/), yrs = e ? +e[1] - t.age + 1 : e2 ? +(e2[1] || e2[2]) : null; return yrs ? { cum: (y) => n * Math.min(y, yrs), yrs, text: `每年繳 ${money(curName, n)}${yrs < 10 ? `，繳 ${yrs} 年` : ""}`, gender } : null; }
  if (once) { const n = amt(once); return { cum: () => n, text: `躉繳 ${money(curName, n)}`, gender }; }
  return null;
}
export { frontFee, surrenderFee, switchFee, withdrawalFee, accountFee, maintFee, coiTable, illustration };
