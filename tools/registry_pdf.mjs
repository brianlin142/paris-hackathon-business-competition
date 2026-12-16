/* tools/registry_pdf.mjs — 觀測站法定揭露的值，改指到 PDF 的哪一頁、哪幾個字（F89；由 tools/extract_fields.mjs 呼叫）
 *
 * 使用者 2026-12-14：比較表不要連到觀測站網頁，能開 PDF 的都開 PDF。值不變，只換出處：
 *   條款 PDF（data/clauses/insinfo/P###.pdf）印著同一個值 → doc "clause"；
 *   觀測站附件「保險商品成本分析」PDF（data/clauses/insinfo/P###-cost.pdf）→ doc "cost"。
 * PDF 上要真的印著同一個值才算；找不到回 null，維持 doc "registry"：連到觀測站那一個分頁，registryFind() 給要標亮的字。 */
import { costTables } from "./fields_trad.mjs";

const sq = (s) => String(s || "").normalize("NFKC").replace(/\s+/g, "");
const CN = "零一二三四五六七八九", cn = (n) => (n < 10 ? CN[n] : `${n < 20 ? "" : CN[Math.floor(n / 10)]}十${n % 10 ? CN[n % 10] : ""}`);
const num = (n) => `(?:(?<![\\d.~第-])${n}|(?<![一二三四五六七八九十])${cn(n)})`;
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** 條款 PDF 抽不出字的兩張（富邦，字型沒有對照表）：人看過那一頁寫的頁碼，沒有螢光筆。值是觀測站的，頁碼對應條款 115.01.01 版 */
const BY_EYE = {
  P689: { launch: 2, death_calc: 5, maturity_benefit: 5, coverage_end: 5, par_style: 7, predetermined_rate: 11, par_distribution_ratio: 11, pay_term: 11 },
  P698: { launch: 2, death_calc: 5, maturity_benefit: 5, par_style: 8, predetermined_rate: 12, par_distribution_ratio: 12, pay_term: 12 },
};

/** 「躉繳／2 年／6 年」→ [0, 2, 6]；看不懂回 [] */
const termsOf = (d) => { const l = String(d).split("／").map((x) => (x === "躉繳" ? 0 : /^\d+ 年$/.test(x) ? parseInt(x) : NaN)); return l.some(isNaN) ? [] : l; };

// ---------- 在一頁去空白的文字裡找：回傳 [[a, b], …]，找不到 null ----------
const one = (t, re) => { const m = t.match(re); return m ? [[m.index, m.index + m[0].length]] : null; };
const FIND = {
  launch(t, f) { const [y, m, d] = f.display.split("-").map(Number); return one(t, new RegExp(`(?<!\\d)(?:${y - 1911}|${y})(?:年|\\.|/|-)0?${m}(?:月|\\.|/|-)0?${d}(?:日|(?!\\d))`))
    || (y > 2020 && y < 2031 ? one(t, new RegExp(`一百(?:一)?${cn(y - 2011)}年${cn(m)}月${cn(d)}日`)) : null); },   // 南山：「一百一十四年四月二十六日」
  code(t, f) { return f.display.length < 3 ? null : one(t, new RegExp(`(?<![A-Za-z0-9])${esc(f.display)}(?![A-Za-z0-9])`)); },
  /** 每一種年期都要在同一頁找到，而且旁邊寫的是繳費 */
  pay_term(t, f) {
    const l = termsOf(f.display), out = []; if (!l.length) return null;
    for (const n of l) {
      const m = n === 0 ? t.match(/(?<!作為|作為一次|一次|清的)躉繳(?!純)/)   // 「以分享金作為躉繳保險費」是增額繳清，不是繳費方式
         : [`繳費(?:期間|年期|年限)[^。;]{0,40}?(${num(n)}年?(?=年|、|及|或|/|$))`, `(${num(n)}年)期?(?:(?:及|、|或)[^。;,]{0,6}年期?)?繳費`, `(${num(n)}年繳)(?!方式)`].map((r) => t.match(new RegExp(r, "d"))).find(Boolean);
      if (!m) return null; out.push(n === 0 ? [m.index, m.index + 2] : m.indices[1]);
    }
    return out.sort((a, b) => a[0] - b[0]);
  },
  coverage_end(t, f) {
    const y = f.display.match(/^(\d+) 年$/), a = f.display.match(/^至 (\d+) 歲$/);
    if (y) return one(t, new RegExp(`(?<=保險期間[^。;]{0,16})${num(+y[1])}年`));
    return a ? one(t, new RegExp(`(?<=(?:屆滿|到達|達|滿期日|保險期間)[^。;]{0,16})(?:${a[1]}|一百${+a[1] > 109 ? `一?${cn(+a[1] - 100)}` : `零?${CN[+a[1] - 100]}`})歲`)) : null;
  },
};

/** 去空白後的 [a, b) → 那幾整列原文 */
function linesOf(page, marks) {
  let n = 0; const out = []; for (const l of page.split("\n")) { const k = sq(l).length; if (marks.some(([a, b]) => a < n + k && b > n)) out.push(l.replace(/\s+/g, " ").trim()); n += k; }
  return out.join("\n");
}
/** 第 i 個字（去空白後）在哪一列 → [那一列, 那一列第一個字的位置] */
function lineAt(page, i) { let n = 0; for (const l of page.split("\n")) { const k = sq(l).length; if (i < n + k) return [l, n]; n += k; } return ["", n]; }
/** 成本分析的值 → 要畫哪幾個年度的比值：第 10 年（解約金比值）、第 1 年（損耗）、剛好跨過回本的兩個年度（保本年） */
function yearsFor(key, display, t, i) {
  if (key === "loss_y1") return [1]; if (key !== "payback_year") return [10];
  const s = display.split("／"), x = s.length > 1 ? s[i] || "" : s[0], r = x.match(/第 (\d+)–(\d+) 年/), o = x.match(/第 (\d+) 年(內|仍)?/);
  return r ? [r[1] - 1, +r[2]] : o ? (o[2] ? [+o[1]] : [o[1] - 1, +o[1]]) : /20 年內未回本/.test(x) ? [20] : [];
}
const COST = new Set(["par_surrender_ratio", "cv_ratio", "loss_y1", "payback_year"]);
/** 成本分析 PDF：表要跟觀測站資料讀到的一模一樣才用 → [[頁, [[a, b]…]]…] */
function costMarks(key, f, pages, reg) {
  const tabs = costTables(pages.join("\n")), same = (l) => JSON.stringify(l.map((x) => [x.term, x.age, x.years, x.v]));
  if (!tabs.length || same(tabs) !== same(costTables(reg.cost))) return null;
  const start = []; let n = 0; for (const p of pages) { start.push(n); n += sq(p).length; }
  const got = [], put = (r) => { if (!r) return; let p = start.length - 1; while (start[p] > r[0]) p--; const g = got.find((x) => x[0] === p) || got[got.push([p, []]) - 1]; g[1].push([r[0] - start[p], r[1] - start[p]]); };
  if (key === "pay_term") {
    const l = termsOf(f.display); if (!l.length || l.some((y) => !tabs.some((x) => x.term === y && x.termAt))) return null;
    for (const y of l) put(tabs.find((x) => x.term === y && x.termAt).termAt);
  } else tabs.forEach((x, i) => yearsFor(key, f.display, x, i).forEach((y) => { const k = x.years.indexOf(y); if (k >= 0) put(x.at[k]); }));
  return got.length ? got.sort((a, b) => a[0] - b[0]) : null;
}

/** 觀測站的一格 → { doc, page, excerpt, hl? } 或 null。files：{ clause: { file, pages }, cost: { file, pages, alt } }，alt 是同一份用別種字序抽的（凱基的表用 raw 讀不出來）；marksOn、words 來自 marks.mjs、extract_clauses.mjs */
export function pdfPlace(id, key, f, files, reg, marksOn, words) {
  const eye = BY_EYE[id] && BY_EYE[id][key]; if (eye) return { doc: "clause", page: eye, excerpt: f.display };
  const done = (doc, x, l) => {
    const draw = (p, text, main) => { const m = marksOn(x.file, p + 1, x.pages.length, { text }, { main, sub: {} }, words); return m ? m.hl.filter((h) => h.page === p + 1).flatMap((h) => h.rects) : []; };
    const hl = l.map(([p, main]) => {
      let rects = draw(p, x.pages[p], main);
      if (rects.length < main.length) rects = main.flatMap(([a, b]) => { const [t, n] = lineAt(x.pages[p], a); return draw(p, t, [[a - n, b - n]]); });   // 整頁的字序對不起來：只用那一列定位
      return { page: p + 1, rects };
    }).filter((h) => h.rects.length);
    return { doc, page: l[0][0] + 1, excerpt: l.map(([p, m]) => linesOf(x.pages[p], m)).join("\n"), ...(hl.length ? { hl } : {}) };
  };
  const cost = () => {
    if (!files.cost || !reg) return null;
    if (key === "pay_term" && f.display === "年繳・彈性繳") {   // 利變年金：成本分析的表頭印「年繳50萬」「彈性繳50萬」
      const l = files.cost.pages.map((x, p) => [p, [/年繳(?=\d+萬)/, /彈性繳(?=\d+萬)/].map((r) => one(sq(x), r))]).find(([, m]) => m.every(Boolean));
      return l ? done("cost", files.cost, [[l[0], l[1].flat()]]) : null;
    }
    for (const pages of [files.cost.pages, ...(files.cost.alt || [])]) { const l = costMarks(key, f, pages, reg); if (l) return done("cost", { file: files.cost.file, pages }, l); }
    return null;
  };
  if (COST.has(key)) return cost();
  if (files.clause && FIND[key]) for (let p = 0; p < files.clause.pages.length; p++) { const m = FIND[key](sq(files.clause.pages[p]), f); if (m) return done("clause", files.clause, [[p, m]]); }
  return key === "pay_term" ? cost() : null;
}

// ---------- 只印在觀測站網頁上的值：那一個分頁裡要標亮哪幾個字 ----------
const ENT = { lt: "<", gt: ">", amp: "&", quot: '"', nbsp: " " };
/** 分頁 HTML → 每一個最內層 <td> 的文字，一列一個字串（<br>、</br>、<pre> 裡的換行都分列：瀏覽器找字不能跨列） */
const tdsOf = (html) => [...String(html || "").matchAll(/<td\b[^>]*>((?:(?!<td\b|<table\b)[\s\S])*?)<\/td>/g)].map((m) => m[1].replace(/<pre\b[^>]*>[\s\S]*?<\/pre>/gi, (x) => x.replace(/\r?\n/g, "<br>")).split(/<\/?br\s*\/?>|<\/p>|<\/div>/i)
  .map((x) => x.replace(/<\/?[a-z][^>]*>/gi, "").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&(\w+);/g, (a, n) => ENT[n] ?? a).replace(/\s+/g, " ").trim()).filter(Boolean));
const enc = (s) => encodeURIComponent(s).replace(/-/g, "%2D"), HIGH = "高保額投保保件預定附加費用率之計算方式或原則", NONE = /^(?:無|不適用|無適用)$/;
/** 一格 → 網址片段（text fragment，開啟後瀏覽器自己捲到那裡並標亮）；第一個是欄名，值的字對不上時至少停在那一列。找不到欄名回 null */
export function registryFind(key, sec, f, html) {
  const tds = tdsOf(html), flat = tds.map((l) => l.join("")), after = (name) => { const i = flat.indexOf(name); return i < 0 ? null : tds[i + 1] || []; };
  const body = (l) => (!l.length ? [] : l.length === 1 ? [enc(l[0])] : [`${enc(l[0])},${enc(l[l.length - 1])}`]);
  const label = { code: "商品代碼", loading_rate: "附加費用率最低及最高值", discount: sec === 1 ? "優惠方式" : null }[key];
  if (label) { const v = after(label); return v && [enc(label), ...body(v).map((x) => `${enc(label)}-,${x}`)]; }
  if (key === "discount") {
    const i = flat.indexOf(HIGH); if (i < 0) return null;
    const v = tds.slice(i + 1).find((l, k) => k % 4 === 3 && l.length && !NONE.test(l.join(""))); return [...body(tds[i]), ...(v ? body(v) : [])];
  }
  if (key === "launch") {   // 沒有條款 PDF 的（P688、P707）：日期只在基本資訊分頁
    const v = new RegExp(`^${f.display.replace(/-0?/g, "/0?")}$`), i = flat.findIndex((x) => v.test(x)); return i > 0 ? [`${enc(flat[i - 1])}-,${enc(flat[i])}`] : null;
  }
  if (key === "death_calc" || key === "maturity_benefit") { const t = tds.flat().find((x) => (key === "death_calc" ? /^(?:保險範圍：)?身故保險金(?:或喪葬費用保險金)?(?:的給付)?$/ : /^(?:保險範圍：)?(?:祝壽|滿期)保險金(?:的給付)?$/).test(x)); return t ? [enc(t)] : null; }
  if (key !== "pay_term" && key !== "coverage_end") return null;
  const h = flat.indexOf("繳費期間"), file = h < 0 && key === "pay_term" && flat.find((x) => /解約金計算公式與說明$/.test(x)); if (file) return [enc(file)];   // 例表分頁是空的（法巴 P681）：值印在這個附件裡，標亮附件那一列
  if (h < 0 || flat[h + 1] !== "保險期間") return null;
  const col = key === "pay_term" ? 0 : 1, seen = new Set(), out = [key === "pay_term" ? `${enc("繳費期間")},-${enc("保險期間")}` : `${enc("繳費期間")}-,${enc("保險期間")}`];
  for (let i = h + 7; i + 6 < flat.length && out.length < 9; i += 7) {   // 房貸壽險的保險期間有二十幾種：標前 8 種就找得到那一欄
    if (!/^第\d+年/.test(flat[i + 4] || "")) continue;
    const v = flat[i + col]; if (seen.has(v)) continue; seen.add(v); out.push(col ? `${enc(flat[i])}-,${enc(v)}` : `${enc(v)},-${enc(flat[i + 1])}`);
  }
  return out;
}
