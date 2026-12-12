/* tools/extract_clauses.mjs — 條款 PDF → data/clauses/clauses.json（比較表的逐年解約費率、頁碼、原文段落；F68）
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

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const PDF_DIR = resolve(ROOT, "data/clauses/pdf");
const OUT = resolve(ROOT, "data/clauses/clauses.json");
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

/** 橫式表：「保單年度 1 2 3 4 5+」下一兩列「解約費用率 13% 11% 10% 4% 0%」。回傳 { rates[10], end（費率那一列的索引） } 或 null。 */
export function parseHorizontal(lines) {
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/(?:保單年度|年度)\s+(.*)$/); if (!m) continue;
    const toks = m[1].trim().split(/\s+/);
    if (toks.length < 3 || !toks.every((t) => /^(?:第)?\d+(?:年)?(?:\+|\(含\)以後|以後|以上|起)?$/.test(t))) continue;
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
  r.pageOf = articlePages(raw);
  if (r.surrender) for (const k of ["surrender_years", "surrender_free_from", "surrender_schedule", "break_even"]) r.pageOf[k] = r.surrender.page;
  return { ...r, status: "ok" };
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
  return JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)).products;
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
  writeFileSync(OUT, JSON.stringify(out, null, 1) + "\n");
  console.log(`\n${OUT.replace(ROOT + "/", "")}：${JSON.stringify(out._meta)}`);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
