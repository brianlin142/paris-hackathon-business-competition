/* tools/extract_clauses.mjs — 條款 PDF → data/clauses/clauses.json（比較表的逐年解約費率、頁碼、原文段落；F68）
 *                            與 data/clauses/quotes.json（其他條款欄位的原文段落與螢光筆位置，規則在 tools/clause_quotes.mjs；F71、F80）
 *
 *   node tools/extract_clauses.mjs            下載還沒抓過的條款 PDF（同一網站間隔 3 秒），再全部重新解析
 *   node tools/extract_clauses.mjs --offline  不連網，只解析已下載的 PDF
 *
 * 輸入：real-data.js 的 products[].src（條款網址）。PDF 存在 data/clauses/pdf/<商品編號>.pdf（不進 git）。
 * 需要 poppler 的 pdftotext（macOS：brew install poppler）。文字一律 NFKC 正規化（有的 PDF 用相容字，例如「度」是 U+FA01）。
 * 輸出格式見 docs/architecture/data.md「data/clauses/clauses.json」。只寫解析得出來的；解析不確定的（依繳費次數收、A／B 型並列、
 * 超額保費帳戶）不給逐年費率，只給頁碼與原文段落，比較表照舊用模擬並標示（R20）。 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import "../js/data-fixes.js";
import { findQuotes } from "./clause_quotes.mjs";
import { findMarks, marksOn } from "./marks.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const PDF_DIR = resolve(ROOT, "data/clauses/pdf");
const OUT = resolve(ROOT, "data/clauses/clauses.json");
const QUOTES = resolve(ROOT, "data/clauses/quotes.json");
const PROS = resolve(ROOT, "data/prospectus/prospectus.json");
const CO_NAME = { cardif: "巴黎人壽", cathay: "國泰人壽", fubon: "富邦人壽", kgi: "凱基人壽", taiwanlife: "台灣人壽" };   // PDF 第 1 頁的公司全名裡找得到的字
const YEARS = 10;

// ---------- 文字 ----------
const MODES = { raw: ["-raw"], layout: ["-layout"], plain: [] };
export const norm = (s) => String(s).normalize("NFKC");
export function pagesOf(file, mode = "raw") {
  const t = execFileSync("pdftotext", [...MODES[mode], "-enc", "UTF-8", file, "-"], { maxBuffer: 64 << 20, stdio: ["ignore", "pipe", "ignore"] }).toString("utf8");
  return norm(t).split("\f").filter((x, i, a) => i < a.length - 1 || x.trim()).map(stripFooter);
}
// 頁尾（「第6頁，共6頁」「【GVA10】-15/15-」）會被插進表格的那一列，先拿掉
const stripFooter = (t) => t.replace(/第\s*\d+\s*頁\s*[,，]?\s*共\s*\d+\s*頁/g, " ").replace(/【[^】]{1,20}】\s*-\s*\d+\s*\/\s*\d+\s*-/g, " ");
const clean = (l) => l.replace(/\s+/g, " ").trim();
const CN = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
const cnum = (s) => { s = String(s).trim(); if (/^\d+$/.test(s)) return +s; if (s === "十") return 10; if (/^十.$/.test(s)) return 10 + CN[s[1]]; if (/^.十$/.test(s)) return CN[s[0]] * 10; return CN[s] || NaN; };

// ---------- 逐年費率 ----------
const Y = "(\\d+|[一二三四五六七八九十]{1,2})";
// 一對「年度 費率」：1 7.5% ｜ 第1年 6% ｜ 第 4 年(含)以後 0% ｜ 第一到第二保單年度 6% ｜ 1~2 4% ｜ 第5保單年度起 0%
const PAIR = new RegExp(`^\\s*(?:第\\s*)?${Y}\\s*(?:年|保單年度|年度)?\\s*(?:(?:到|至|~|-|－|—)\\s*(?:第\\s*)?${Y}\\s*(?:保單)?(?:年|年度)?)?\\s*(?:\\(含\\))?\\s*(以後|以上|起|及之後|及以後)?\\s*(?:之?保單年度)?\\s*[:：]?\\s+(\\d+(?:\\.\\d+)?)\\s*%`);

/** 直式表：表頭之後連續的「年度 費率」。年度要從 1 開始一個接一個；至少兩個年度。回傳 { rates[10], used } 或 null。 */
export function parseStream(s) {
  const out = Array(YEARS).fill(null); let next = 1, used = 0, open = false, m;
  s = s.replace(/\s+/g, " ");
  while ((m = s.match(PAIR))) {
    const a = cnum(m[1]), b = m[2] ? cnum(m[2]) : a, v = +m[4];
    if (a !== next || !(b >= a) || v > 30) break;
    for (let y = a; y <= (m[3] ? YEARS : Math.min(b, YEARS)); y++) out[y - 1] = v;
    next = b + 1; used += m[0].length; s = s.slice(m[0].length);
    if (m[3]) { open = true; break; }
  }
  if (next <= 2) return null;
  if (!open) { const last = out[Math.min(next - 2, YEARS - 1)]; if (last !== 0) return null; for (let y = next; y <= YEARS; y++) out[y - 1] = 0; }   // 沒寫「以後」又沒歸零：後面年度不知道，不猜
  return { rates: out, used };
}

/** 橫式表：「保單年度 1 2 3 4 5+」下一兩列「解約費用率 13% 11% 10% 4% 0%」；min 是最少幾欄（管理費有只分 2 欄的）。回傳 { rates[10], end（費率那一列的索引） } 或 null。 */
export function parseHorizontal(lines, min = 3) {
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/(?:保單年度|年度)\s+(.*)$/); if (!m) continue;
    const toks = m[1].trim().split(/\s+/);
    if (toks.length < min || !toks.every((t) => /^(?:第)?\d+(?:年)?(?:\+|\(含\)以後|以後|以上|起)?$/.test(t))) continue;
    const ys = toks.map((t) => +t.match(/\d+/)[0]);
    if (ys[0] !== 1 || ys.some((y, k) => k && y !== ys[k - 1] + 1)) continue;
    const near = lines.slice(i + 1, i + 3), rl = near.find((x) => /解約費用率?/.test(x) && /%/.test(x)) || near.find((x) => /%/.test(x)); if (!rl) continue;
    const vals = (rl.match(/\d+(?:\.\d+)?\s*%/g) || []).map((x) => parseFloat(x));
    if (vals.length !== toks.length) continue;
    const out = Array(YEARS).fill(null);
    toks.forEach((t, k) => { const open = /\+|以後|以上|起/.test(t) || (k === toks.length - 1 && vals[k] === 0); for (let y = ys[k]; y <= (open ? YEARS : ys[k]); y++) out[y - 1] = vals[k]; });
    if (out.some((v) => v == null)) continue;
    return { rates: out, end: lines.indexOf(rl, i) };
  }
  return null;
}

// 原文段落從表前面最近的「解約」標題開始（例如「四、解約及部分提領費用」），前面不帶上一段的尾巴
const HEAD = /^(?:[一二三四五六七八九十]+、|\(?\d+\)?[.、]?)解約/;
const startAt = (lines, j) => {
  for (let k = Math.max(0, j - 8); k < j; k++) if (HEAD.test(lines[k].replace(/\s/g, ""))) return k;
  return j > 0 && /如下表/.test(lines[j - 1]) ? j - 1 : j;
};
const SKIP = /超額保費|繳交次數|[AB]型[AB]型|類型\(?[A-Z]型/;   // 不是單一逐年表：超額保費帳戶、依繳費次數、A／B 型並列或分開列

/** 一頁一頁從後面找解約費用附表。回傳 { page, rates, rule, excerpt } 或 null。 */
export function findSurrender(pages) {
  for (let i = pages.length - 1; i >= 0; i--) {
    const lines = pages[i].split("\n");
    for (let j = 0; j < lines.length; j++) {
      if (!/解約費用/.test(lines[j])) continue;
      if (SKIP.test(lines.slice(Math.max(0, j - 6), j + 3).join("").replace(/\s/g, ""))) continue;
      if (/解約費用率/.test(lines[j])) {
        // 表可能跨頁：接著讀下一頁
        const head = lines[j].replace(/^.*?解約費用率/, ""), tail = lines.slice(j + 1).concat(i + 1 < pages.length ? pages[i + 1].split("\n") : []).slice(0, 30);
        const joined = (head + " " + tail.join(" ")).replace(/\s+/g, " ");
        const r = parseStream(joined);
        if (r) {   // 表用掉的字（不算空白）換算成列數，段落剛好到表的最後一列
          const target = joined.slice(0, r.used).replace(/\s/g, "").length - head.replace(/\s/g, "").length;
          let k = 0, n = 0;
          while (k < tail.length && n < target) n += tail[k++].replace(/\s/g, "").length;
          return { page: i + 1, rates: r.rates, rule: "vertical", excerpt: lines.slice(startAt(lines, j), j + 1).concat(tail.slice(0, k)).map(clean).filter(Boolean).join("\n") };
        }
      }
      const h = parseHorizontal(lines.slice(j, j + 12));
      if (h) return { page: i + 1, rates: h.rates, rule: "horizontal", excerpt: lines.slice(startAt(lines, j), j + h.end + 1).map(clean).filter(Boolean).join("\n") };
    }
  }
  return null;
}

/** 條款寫「解約費用 無」的附表段落。 */
function findNone(pages) {
  for (let i = pages.length - 1; i >= 0; i--) {
    const ls = pages[i].split("\n");
    for (let j = 0; j < ls.length; j++) {
      if (!/解約/.test(ls[j].replace(/\s/g, "")) || /係指/.test(ls[j])) continue;
      const w = ls.slice(j, j + 4).join("").replace(/\s/g, "");
      if (/^.{0,12}解約費用[:：]?無[。,，]?/.test(w.replace(/^\d+\./, ""))) return { page: i + 1, excerpt: ls.slice(Math.max(0, j - 1), j + 4).map(clean).filter(Boolean).join("\n") };
    }
  }
  return null;
}

// ---------- 後收費用：保單管理費、保單行政費（F70） ----------
// 附表「相關費用一覽表」裡每月從帳戶扣的費用。國泰叫「保單行政費」，其他公司叫「保單管理費」（法巴再分成保單維護費用＝定額、帳戶管理費用＝費率）。
const W = (s) => [...s].join("\\s*");   // 標題常被 PDF 換行切開（「1.保單管理\n費」）
const NUM = "(?:[一二三四五]\\s*、|\\d\\s*[.、])\\s*";
const INVEST = new RegExp(`(?:^|\\n)\\s*[二三四]\\s*、\\s*${W("投資相關費用")}`, "g");
const ITEM = new RegExp(`(?:^|\\n)\\s*(?:${NUM})(${["保費費用", "保單行政費", "保單管理費", "保險相關費用", "保險成本", "身故保證費用", "附約保險", "解約費用"].map(W).join("|")})`, "g");
const CUR = { 新臺幣: "TWD", 新台幣: "TWD", 美元: "USD", 歐元: "EUR", 英鎊: "GBP", 加幣: "CAD", 澳幣: "AUD", 紐幣: "NZD", 港幣: "HKD", 日圓: "JPY", 人民幣: "CNY", 南非幣: "ZAR" };
const CURS = Object.keys(CUR).join("|");
const flat = (v, n = YEARS) => Array.from({ length: YEARS }, (_, k) => (k < n ? v : 0));
const CND = { 零: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };

/** 管理費項目的文字 → 每月費率（%）。回傳 { rates[10], tiered } ；條文裡沒有費率回 { rates: null }；有費率但讀不出來回 { unsure: true }。 */
export function adminRates(text) {
  const t = text.replace(/(\d)\.\s+(\d)/g, "$1.$2").replace(/以\s*後/g, "以後").replace(/\(含以後\)/g, "(含)以後").replace(/(\d)\s*\(含\)\s*以後/g, "$1(含)以後").replace(/每月\s*(?=\d[\d.]*\s*%)/g, " ");
  const c = t.replace(/\s/g, "");
  if (!/%|百分之/.test(c)) return { rates: null, tiered: false };
  let m;
  if ((m = c.match(/帳戶價值的百分之零點([零一二三四五六七八九]+)計算/))) return { rates: flat(+("0." + [...m[1]].map((x) => CND[x]).join(""))), tiered: false };
  // 法巴分級表，字是直的、表頭被切碎：「第1~2保單年度 第3保單年度 第4保單年度(含)以後」，第一級的三個費率在前
  if ((m = c.match(/第1~2保單年度第3保單年度第4保單年度\(含\)以後.*?(\d\.\d+)%(\d\.\d+)%0%/))) return { rates: [+m[1], +m[1], +m[2], ...Array(YEARS - 3).fill(0)], tiered: true };
  // 法巴：「於第一保單年度至第四保單年度收取」，費率只有一列、依餘額分兩級
  if ((m = c.match(/第([一二三四五六七八九十])保單年度至第([一二三四五六七八九十])保單年度收取/)) && m[1] === "一") {
    const r = c.match(/帳戶管理費用率(\d\.\d+)%(\d\.\d+)?/);
    return r ? { rates: flat(+r[1], CN[m[2]]), tiered: !!r[2] } : { unsure: true };
  }
  // 凱基：「保單年度 第 1 年至第 2 年 … 第 7 年以上」「收取比率 0.35% … 0%」
  if ((m = c.match(/保單年度((?:第\d+年(?:至第\d+年|以上))+)收取比率((?:[\d.]+%)+)/))) {
    const ys = [...m[1].matchAll(/第(\d+)年(?:至第(\d+)年|以上)/g)], vs = m[2].split("%").filter(Boolean).map(Number), out = Array(YEARS).fill(null);
    ys.forEach((y, i) => { for (let k = +y[1]; k <= Math.min(+(y[2] || YEARS), YEARS); k++) out[k - 1] = vs[i]; });
    return ys.length === vs.length && out.every((v) => v != null) ? { rates: out, tiered: false } : { unsure: true };
  }
  const h = parseHorizontal(t.split("\n"), 2);
  if (h) return { rates: h.rates, tiered: (c.match(/保單年度1234?/g) || []).length > 1 };
  // 直式表：同一年度並列好幾級時取第一級（餘額最低、費率最高）
  const multi = /%\s+\d+(?:\.\d+)?\s*%/.test(t), one = t.replace(/%(?:\s+\d+(?:\.\d+)?\s*%)+/g, "%");
  for (const s of one.matchAll(/(?:第\s*)?(?:1|一)\s*(?=年|保單年度|到|至|~|\s)/g)) { const r = parseStream(one.slice(s.index)); if (r) return { rates: r.rates, tiered: multi }; }
  return { unsure: true };
}

/** 管理費項目的文字 → 每月定額。回傳 { amounts: [[幣別, 金額]…], waivable 達門檻免收, tiered, years 只收前幾年（沒限制是 null） } 或 null。 */
export function adminFixed(text) {
  const x = fixedAmounts(text); if (!x) return null;
  const m = text.replace(/\s/g, "").match(/僅於第一至第([一二三四五六七八九十])保單年度收取/);
  return { ...x, years: m ? CN[m[1]] : null };
}
function fixedAmounts(text) {
  const c = text.replace(/\s/g, "").replace(/壹佰元/g, "100元"), waivable = /免收(?!當月帳戶管理費用)/.test(c);
  const num = (x) => +x.replace(/,/g, "");
  let m;
  // 法巴：「約定外幣幣別 保單維護費用」下面一列一個幣別；台幣商品寫「每月新臺幣 100 元」
  const part = text.split(/帳戶\s*管理\s*費用\s*[:：]/)[0];
  if (/保單維護費用/.test(c) && /幣別/.test(part)) {   // 有的分「書面通知」「電子通知」兩欄：取第一欄（較高）
    const rows = [...part.matchAll(new RegExp(`(?:^|\\n)\\s*(${CURS})\\s+(\\d[\\d,.]*)(?:\\s+(\\d[\\d,.]*))?\\s*(?:元)?\\s*(?=\\n|$)`, "g"))];
    return rows.length ? { amounts: rows.map((x) => [CUR[x[1]], num(x[2])]), waivable, tiered: rows.some((x) => x[3]) } : null;
  }
  // 凱基：「未達 10 萬美元 3 美元」「未達 300 萬 100 元」
  if ((m = text.match(/未達\s*[\d.]+\s*萬(?:美元)?\s+(\d+(?:\.\d+)?)\s*(美元|元)/))) return { amounts: [[m[2] === "美元" ? "USD" : "TWD", +m[1]]], waivable, tiered: !waivable };
  if ((m = c.match(new RegExp(`本契約計價貨幣(${CURS})保單管理費\\(外幣/元\\)(\\d+(?:\\.\\d+)?)`)))) return { amounts: [[CUR[m[1]], +m[2]]], waivable, tiered: false };
  if ((m = c.match(new RegExp(`(?:每月(?:收取|為)?|為下列二者之和[:：]\\(1\\))((?:或?(?:${CURS})\\d+(?:\\.\\d+)?元)+)`)))) return { amounts: [...m[1].matchAll(new RegExp(`(${CURS})(\\d+(?:\\.\\d+)?)元`, "g"))].map((x) => [CUR[x[1]], +x[2]]), waivable, tiered: /折減至/.test(c) };
  return null;
}

/** 從附表找管理費。回傳 { kind, page, rates（每月 %）, tiered, fixed, excerpt }；
 *  kind：table（有逐年月費率）、fixed（只有定額）、none（寫「無」）、unparsed（有收但讀不出來）、absent（費用表裡沒有這一項）；找不到費用表回 null。 */
export function findAdmin(pages) {
  const T = pages.join("\n\f"), pageAt = (i) => T.slice(0, i).split("\f").length;
  const ends = [...T.matchAll(INVEST)].map((m) => m.index);
  for (const end of ends.reverse()) {
    const from = Math.max(0, end - 6000), items = [...T.slice(from, end).matchAll(ITEM)].map((m) => ({ name: m[1].replace(/\s/g, ""), at: from + m.index + m[0].search(/\S/) }));
    if (!items.length) continue;
    items.forEach((x, i) => (x.text = T.slice(x.at, i + 1 < items.length ? items[i + 1].at : end).replace(/\f/g, "")));
    const fees = items.filter((x) => x.name === "保單管理費" || x.name === "保單行政費");
    if (!fees.length) return { kind: "absent", page: pageAt(items[0].at), rates: null, tiered: false, fixed: null, excerpt: null };
    // 「註 1:本公司得調整…」以後是說明，不當費率讀；段落也到這裡為止
    const read = fees.map((x) => {
      const body = x.text.split(/\n\s*註\s*1?\s*[:：]\s*本公司得/)[0], c = body.replace(/\s/g, "").replace(/^(?:[一二三四五]、|\d[.、])/, "");
      if (/^保單(?:管理|行政)費(?:註\d?)?[:：]?無/.test(c) || /保單維護費用[:：]無.*帳戶管理費用[:：]無/.test(c)) return { body, at: x.at, none: true };
      if (/第一張保單/.test(c)) return { body, at: x.at, unsure: true };   // 依保單張數、繳費額的組合條件，不猜
      const r = adminRates(body), fixed = adminFixed(body);
      return { body, at: x.at, unsure: !!r.unsure || (!r.rates && !fixed), rates: r.rates, tiered: !!r.tiered || !!(fixed && fixed.tiered), fixed };
    });
    const on = read.filter((x) => !x.none), main = on[0] || read[0];
    const cut = (s) => { const ls = s.split("\n").map(clean).filter(Boolean); let o = ""; for (const l of ls) { if (o.length + l.length > 700) break; o += (o ? "\n" : "") + l; } return o; };
    const base = { page: pageAt(main.at), excerpt: cut(main.body) };
    if (!on.length) return { ...base, kind: "none", rates: flat(0), tiered: false, fixed: null };
    if (on.length > 1 || on[0].unsure) return { ...base, kind: "unparsed", rates: null, tiered: false, fixed: null };
    const { rates, tiered, fixed } = on[0];
    return { ...base, kind: rates ? "table" : "fixed", rates: rates || flat(0), tiered, fixed: fixed ? { amounts: fixed.amounts, waivable: fixed.waivable, years: fixed.years } : null };
  }
  return null;
}

// ---------- 原文段落在 PDF 上的位置（F69）與螢光筆要畫的字（F80） ----------
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const unent = (s) => s.replace(/&(#\d+|amp|lt|gt|quot|apos);/g, (_, e) => e[0] === "#" ? String.fromCharCode(+e.slice(1)) : ENT[e]);
/** pdftotext -bbox 的字：[{ page, x0, y0, x1, y1, t }]，t 已 NFKC、去空白；另回各頁寬高。 */
export function wordsOf(file, from, to, raw = true) {
  const html = execFileSync("pdftotext", [...(raw ? ["-raw"] : []), "-bbox", "-f", String(from), "-l", String(to), file, "-"], { maxBuffer: 64 << 20, stdio: ["ignore", "pipe", "ignore"] }).toString("utf8");
  const words = [], size = {}; let page = from - 1;
  for (const m of html.matchAll(/<page width="([\d.]+)" height="([\d.]+)"|<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)<\/word>/g)) {
    if (m[1]) { size[++page] = [+m[1], +m[2]]; continue; }
    const o = [...unent(m[7])].filter((c) => /\S/.test(c)), t = norm(o.join("")).replace(/\s/g, ""); if (!t) continue;
    const w = { page, x0: +m[3], y0: +m[4], x1: +m[5], y1: +m[6], t }, cs = o.map((c) => [c, norm(c).replace(/\s/g, "").length]); if (cs.reduce((n, x) => n + x[1], 0) === t.length) w.cs = cs;   // cs：原本的字（全形數字比半形寬）與正規化後佔幾個字，marks.mjs 切字寬用
    words.push(w);
  }
  return { words, size };
}
/** 段落每一列在字串流裡依序找；找到的字依頁、依列合成方框（0–1 的比例座標）。回傳 { hl:[{page,rects}], cover（找到的字數比例） }。 */
export function locate({ words, size }, excerpt) {
  let stream = ""; const at = [];
  words.forEach((w, i) => { for (const _ of w.t) at.push(i); stream += w.t; });
  const lines = excerpt.split("\n").map((l) => l.replace(/\s/g, "")).filter(Boolean), hit = new Set();
  let cur = 0, found = 0, total = 0;
  for (const l of lines) {
    total += l.length;
    let p = stream.indexOf(l, cur); if (p < 0) p = stream.indexOf(l); if (p < 0) continue;
    for (let k = p; k < p + l.length; k++) hit.add(at[k]);
    found += l.length; cur = p + l.length;
  }
  const byPage = {};
  [...hit].sort((a, b) => a - b).map((i) => words[i]).forEach((w) => {
    const rows = (byPage[w.page] = byPage[w.page] || []), h = w.y1 - w.y0, mid = (w.y0 + w.y1) / 2;
    const r = rows.find((r) => Math.abs((r.y0 + r.y1) / 2 - mid) < h * 0.6 && w.x0 - r.x1 < 80 && r.x0 - w.x1 < 80);
    if (r) Object.assign(r, { x0: Math.min(r.x0, w.x0), y0: Math.min(r.y0, w.y0), x1: Math.max(r.x1, w.x1), y1: Math.max(r.y1, w.y1) });
    else rows.push({ x0: w.x0, y0: w.y0, x1: w.x1, y1: w.y1 });
  });
  const f = (v) => Math.round(v * 10000) / 10000;
  const hl = Object.entries(byPage).map(([page, rows]) => { const [W, H] = size[page]; return { page: +page, rects: rows.sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0).map((r) => [f((r.x0 - 2) / W), f((r.y0 - 2) / H), f((r.x1 + 2) / W), f((r.y1 + 2) / H)]) }; });
  return { hl, cover: total ? found / total : 0 };
}
/** 段落在第 page 頁（表可能跨到下一頁）的位置，整列的方框；raw 跟一般兩種字序取找得比較完整的。找不到大半就不給。F80 起螢光筆不用這個（整段塗滿），只拿來確認段落真的在那一頁。 */
export function highlightOf(file, page, pages, excerpt, words = wordsOf) {
  let best = null;
  for (const raw of [true, false]) {
    const r = locate(words(file, page, Math.min(page + 1, pages), raw), excerpt);
    if (!best || r.cover > best.cover) best = r;
    if (best.cover === 1) break;
  }
  return best && best.cover >= 0.6 ? best.hl : null;
}

// ---------- 條文頁碼 ----------
// 比較表欄位 key → 條文標題關鍵字（標題在「第 N 條」同一列或上一列）
export const ARTICLES = {
  withdrawal: /部分提領/,
  death_type: /身故/,
  min_guarantee: /保證最低|最低身故/,
  coverage: /年金給付|身故保險金|祝壽保險金|保險金的給付|給付項目/,
  distribution: /提解|撥回|收益分配/,
  bonus: /加值給付|投資獎勵|附加價值/,
  pay: /保險費的(?:繳交|交付)|保險費之(?:繳交|交付)/,
};
export function articlePages(pages) {
  const heads = [];   // { page, title }
  pages.forEach((t, i) => { const ls = t.split("\n"); ls.forEach((l, k) => {
    const m = l.match(/^\s*第\s*[一二三四五六七八九十百\d]+\s*條\s*(.*)$/); if (!m) return;
    const title = (m[1].replace(/第\s*\d+\s*頁.*$/, "").trim() || ls[k - 1] || "").slice(0, 30);
    heads.push({ page: i + 1, title });
  }); });
  const out = {};
  for (const [key, re] of Object.entries(ARTICLES)) { const h = heads.find((x) => re.test(x.title)); if (h) out[key] = h.page; }
  return out;
}

/** 一份條款 PDF → clauses.json 裡一個商品的內容（不含網址）。 */
export function extractFile(file) {
  const raw = pagesOf(file, "raw");
  const r = { pages: raw.length, surrender: null, pageOf: {} };
  if (raw.join("").replace(/\s/g, "").length < 500) return { ...r, status: "no_text" };
  let s = null;
  for (const mode of ["raw", "layout", "plain"]) { s = findSurrender(mode === "raw" ? raw : pagesOf(file, mode)); if (s) break; }
  if (s) r.surrender = { kind: "table", page: s.page, rates: s.rates, rule: s.rule, excerpt: s.excerpt.slice(0, 700) };
  else { const n = findNone(raw); if (n) r.surrender = { kind: "none", page: n.page, rates: Array(YEARS).fill(0), rule: null, excerpt: n.excerpt.slice(0, 400) }; }
  if (r.surrender) Object.assign(r.surrender, penOf(file, raw.length, "surrender_schedule", r.surrender, r.surrender));
  const a = findAdmin(raw);
  if (a) {
    r.admin = a;
    if (a.excerpt) Object.assign(a, penOf(file, raw.length, a.kind === "fixed" ? "maint_fee" : "account_fee", a.kind === "none" ? { display: "無" } : a.kind === "fixed" ? { display: a.fixed.amounts.slice(0, 1).map(([c, n]) => `${c} ${n}`).join() } : a.rates ? { rates: a.rates, display: `${a.rates[0]}%` } : {}, a)); else delete a.excerpt;
  }
  r.pageOf = articlePages(raw);
  if (r.surrender) for (const k of ["surrender_years", "surrender_free_from", "surrender_schedule", "break_even"]) r.pageOf[k] = r.surrender.page;
  return { ...r, status: "ok" };
}

/** 一格的值在原文段落裡是哪幾個字 → { hl, sub? }（F80，規則在 tools/marks.mjs）；對不到回 {}。s：{ page, excerpt, ctx? }，有 ctx（多帶幾列、知道規則讀到哪裡）就用 ctx */
export function penOf(file, pages, key, field, s, words = wordsOf) {
  const c = s.ctx || { text: s.excerpt }, x = marksOn(file, s.page, pages, c, findMarks(key, field, c.text, c), words); if (!x) return {};
  return Object.assign(x.hl.length ? { hl: x.hl } : {}, Object.keys(x.sub).length ? { sub: x.sub } : {});
}
const lit = (s) => new RegExp(String(s).normalize("NFKC").replace(/\s+/g, "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
/** 舊段落的欄位（值來自 real-data.js）→ penOf 的 [key, field] */
function oldField(k, p) {
  const list = (s) => String(s || "").split(/[／/、,，]/).filter((x) => x.trim() && x !== "—").map(lit);
  if (k === "product_type") return [k, { words: [...list(p.sub), ...(list(p.sub).length ? [/變額(?:年金|萬能|壽)(?:壽險|保險|險)?/] : [])].slice(0, 1) }];
  if (k === "launch") { const [y, m, d] = p.versions[0].d.split("-").map(Number); return [k, { words: [new RegExp(`(?:${y - 1911}|${y})(?:年|[./])0?${m}(?:月|[./])0?${d}日?`)] }]; }
  if (k === "coverage") return [k, { words: list(p.coverage) }];
  if (k === "distribution") return ["payout", { words: p.feat && p.feat.dist ? [/撥回|提減|提解/, /收益分配/] : [/收益分配/] }];
  if (k === "bonus") return [k, { words: [/加值給付|加值回饋金?|投資獎勵|附加價值|[^,。、]{0,2}回饋金|忠誠|紅利加給|優惠給付/] }];
  if (k === "withdrawal") return [k, { words: [/(?:申請)?部分提領|部分提取|部分贖回/] }];
  if (k === "min_guarantee") return [k, p.minGuar === "有" ? { words: [/保證最低身故[^,。:]{0,4}|最低身故(?:給付|保證)|身故保證/] } : { words: [/返還(?:當時(?:之|的)?)?保單帳戶價值|保單帳戶價值|保險金額/] }];
  if (k === "death_type") return [k, /型（/.test(p.deathType) && /甲型|乙型/.test(p.deathType) ? { display: p.deathType } : { words: [/保單帳戶價值返還|返還(?:保單)?帳戶價值|保單帳戶價值/] }];
  return [{ pay: "pay_term" }[k] || k, { display: k === "front_fee" ? (+p.premCharge ? `${p.premCharge}%` : "無") : k === "pay" ? p.pay : k === "currency" ? p.cur : p.name }];
}
/** 其他條款欄位的原文段落＋螢光筆（F71、F80）：{ 欄位 key: { page, excerpt, hl } }。在那一頁找不到大半的段落不給。 */
export function quotesOf(file, p) {
  const pages = pagesOf(file, "raw"), memo = {}, out = {};
  const words = (f, a, b, raw) => (memo[[a, b, raw]] = memo[[a, b, raw]] || wordsOf(f, a, b, raw));   // 同一頁好幾個欄位用，只跑一次 pdftotext
  for (const [k, q] of Object.entries(findQuotes(pages, p, CO_NAME[p.co] || p.co))) { const at = highlightOf(file, q.page, pages.length, q.excerpt, words); if (at) out[k] = { page: at[0].page, excerpt: q.excerpt, ...penOf(file, pages.length, ...oldField(k, p), { page: at[0].page, excerpt: q.excerpt }, words) }; }
  return out;
}

// ---------- 下載 ----------
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const isPdf = (f) => existsSync(f) && statSync(f).size > 1000 && readFileSync(f).subarray(0, 4).toString() === "%PDF";
async function fetchAll(products, log) {
  mkdirSync(PDF_DIR, { recursive: true });
  const hosts = {};
  for (const p of products) { const f = resolve(PDF_DIR, p.id + ".pdf"); if (!isPdf(f)) (hosts[new URL(p.src).host] = hosts[new URL(p.src).host] || []).push(p); }
  const fails = {};
  await Promise.all(Object.values(hosts).map(async (list) => {
    for (const p of list) {
      try {
        const res = await fetch(p.src, { headers: { "user-agent": "Mozilla/5.0 (compatible; clause-extract)" }, redirect: "follow", signal: AbortSignal.timeout(60000) });
        const b = Buffer.from(await res.arrayBuffer());
        if (b.subarray(0, 4).toString() === "%PDF") writeFileSync(resolve(PDF_DIR, p.id + ".pdf"), b); else fails[p.id] = `不是 PDF（${res.headers.get("content-type") || res.status}）`;
      } catch (e) { fails[p.id] = String(e.message || e).slice(0, 80); }
      log(".");
      await sleep(3000);
    }
  }));
  return fails;
}

// ---------- 主程式 ----------
function loadProducts() {
  const t = readFileSync(resolve(ROOT, "real-data.js"), "utf8");
  const data = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)); globalThis.DATA_FIXES.apply(data);   // 原文要對到更正後的值（F73）
  return data.products;
}
async function main() {
  const offline = process.argv.includes("--offline");
  const all = loadProducts(), withSrc = all.filter((p) => p.src);
  const fails = offline ? {} : await fetchAll(withSrc, (s) => process.stdout.write(s));
  const out = { _meta: { generated: new Date().toISOString().slice(0, 10), tool: "tools/extract_clauses.mjs", products: 0, tables: 0, none: 0 } };
  for (const p of withSrc) {
    const f = resolve(PDF_DIR, p.id + ".pdf");
    if (!isPdf(f)) { out[p.id] = { url: p.src, status: "not_pdf", note: fails[p.id] || "沒有下載到 PDF" }; continue; }
    const e = extractFile(f);
    if (e.surrender && p.surrMax != null && e.surrender.kind === "table" && Math.abs(e.surrender.rates[0] - p.surrMax) > 1e-9)
      e.surrender = { ...e.surrender, kind: "unparsed", rates: null, note: `第 1 年 ${e.surrender.rates[0]}% 跟爬蟲的上限 ${p.surrMax}% 不同，不採用` };
    if (e.surrender && e.surrender.kind === "none" && p.surrMax > 0) e.surrender = { ...e.surrender, kind: "unparsed", rates: null, note: "爬蟲記有上限，但條款找到「無」，不採用" };
    out[p.id] = { url: p.src, ...e };
  }
  const v = Object.entries(out).filter(([k]) => k !== "_meta").map(([, x]) => x);
  Object.assign(out._meta, { products: v.length, pdf: v.filter((x) => x.status === "ok").length, tables: v.filter((x) => x.surrender && x.surrender.kind === "table").length, none: v.filter((x) => x.surrender && x.surrender.kind === "none").length });
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, JSON.stringify(out, (k, v) => (k === "sub" ? "@@" + JSON.stringify(v) + "@@" : v), 1).replace(/"@@(.*?)@@"/g, (_, x) => JSON.parse(`"${x}"`)).replace(/\[[-\d.,\snul]*\]/g, (a) => a.replace(/\s+/g, "")) + "\n");   // 數字陣列寫成一列
  console.log(`\n${OUT.replace(ROOT + "/", "")}：${JSON.stringify(out._meta)}`);
  writeQuotes(all, out);
}
/** data/clauses/quotes.json：點格子時才讀（比 clauses.json 大），一個商品一列。條款沒有的段落用商品說明書補（doc: "prospectus"；本機有下載那份 PDF 才補）。 */
function writeQuotes(products, clauses) {
  const pros = existsSync(PROS) ? JSON.parse(readFileSync(PROS, "utf8")) : {}, rows = []; let n = 0, fromPros = 0;
  for (const p of products) {
    const f = resolve(PDF_DIR, p.id + ".pdf"), q = clauses[p.id] && clauses[p.id].status === "ok" ? quotesOf(f, p) : {};
    const x = pros[p.id], pf = x && x.status === "ok" && x.file ? resolve(ROOT, x.file) : null;
    if (pf && isPdf(pf)) for (const [k, v] of Object.entries(quotesOf(pf, p))) if (!q[k]) { q[k] = { doc: "prospectus", ...v }; fromPros++; }
    if (Object.keys(q).length) { rows.push(`${JSON.stringify(p.id)}:${JSON.stringify(q)}`); n += Object.keys(q).length; }
  }
  const meta = { generated: new Date().toISOString().slice(0, 10), tool: "tools/extract_clauses.mjs", products: rows.length, quotes: n, from_prospectus: fromPros };
  writeFileSync(QUOTES, `{"_meta":${JSON.stringify(meta)},\n${rows.join(",\n")}\n}\n`);
  console.log(`${QUOTES.replace(ROOT + "/", "")}：${JSON.stringify(meta)}`);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
