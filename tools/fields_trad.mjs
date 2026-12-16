/* tools/fields_trad.mjs — 非投資型（分紅、利變壽險、利變年金、房貸壽險）：條款 PDF 與觀測站法定揭露 → 比較表的值（F79；由 tools/extract_fields.mjs 呼叫）
 *
 * 兩種來源：doc  條款（Doc；data/clauses/insinfo/P###.pdf，進 git）；
 *           reg  保險業公開資訊觀測站的揭露（loadRegistry()：data/prospectus/prospectus.db 的 insinfo_* 表，scripts/fetch_insinfo.py 抓的，不進 git）。
 * 規則回傳 { a, b, display, value?, detail? }（條款）或 { sec, excerpt, display, … }（觀測站第 sec 個分頁）；讀不到或讀不確定回 null，不猜。
 * 「無」只在文件明寫時用；條款全文沒有這一項給付寫「未提供」；費用、限制沒提到就不填（畫面是「條款未載明」）。 */
import { existsSync } from "node:fs";
import { num, trim0, range, surrenderFee } from "./fields_fees.mjs";
import * as T from "./fields_terms.mjs";

// ---------- 觀測站資料 ----------
/** → { 商品編號: { url, sec:{ n: 文字 }, cv:[…], loading:[…], cost, div, info } }；沒有資料庫回 null */
export async function loadRegistry(path) {
  if (!existsSync(path)) return null;
  const { DatabaseSync } = await import("node:sqlite"), db = new DatabaseSync(path, { readOnly: true }), out = {};
  for (const r of db.prepare("select * from insinfo_products where status='ok'").all()) out[r.product_id] = { info: r, sec: {}, html: {}, cv: [], loading: [], cost: "", div: "", files: [] };
  const each = (sql, f) => { for (const r of db.prepare(sql).iterate()) if (out[r.product_id]) f(out[r.product_id], r); };
  each("select product_id, section, text, html from insinfo_sections", (o, r) => { o.sec[r.section] = r.text || ""; o.html[r.section] = r.html || ""; });
  each("select product_id, pay_period, term, pay_pattern from insinfo_cv_table group by 1, 2, 3, 4", (o, r) => o.cv.push(r));
  each("select product_id, age, loading_text, high_sa_text, is_minmax from insinfo_loading order by product_id, seq", (o, r) => o.loading.push(r));
  each("select f.product_id, f.label, f.file_name, p.text from insinfo_files f join pages p on p.sha256 = f.sha256 where f.label like '%成本分析%' or f.label like '%紅利之計算%' order by f.product_id, p.page", (o, r) => { o[/成本分析/.test(r.label) ? "cost" : "div"] += `${r.text || ""}\n`; });
  each("select product_id, file_name from insinfo_files", (o, r) => o.files.push(r.file_name || ""));
  // 「解約金例表」分頁是空的：例表印在「保單價值準備金、解約金…計算公式」附件裡（法巴 P681）
  each("select f.product_id, p.text from insinfo_files f join pages p on p.sha256 = f.sha256 where f.label like '%解約金計算公式%' order by f.product_id, p.page", (o, r) => { const m = !o.cv.length && String(r.text || "").replace(/\s+/g, "").match(/例:投保年齡:\d+\/性別:[男女]\/繳費期間:(\d+年|躉繳)\/保險期間:([^(（]{1,8})/); if (m) { o.cv.push({ pay_period: m[1], term: m[2], pay_pattern: "" }); o.cvText = `保單價值準備金與解約金金額例表 ${m[0]}`; } });
  db.close(); return out;
}

// ---------- 字型對照表有錯的條款 ----------
// 富邦 P689、P698：畫面上的字是對的，抽出來的字有一部分被換成別的字（「年」→「日」「度」）。錯法固定，照頁面影像核對過的詞還原；每一組前後一樣長，字的位置不變
const MISREAD = {
  P689: [["日數保單紅利", "年度保單紅利"], ["保單日數", "保單年度"], ["當日數", "當年度"], ["保日數", "該年度"], ["會計日數", "會計年度"], ["保單年日日", "保單週年日"], ["於一一保單", "於每一保單"], ["括匯保年度保單紅利:、保終期保單紅利:", "包含「年度保單紅利」、「終期保單紅利」"], ["之保年度保單紅利:", "之「年度保單紅利」"], ["式加加保險", "式增加保險"], ["本公司投", "本公司按"], ["即所終止", "即行終止"], ["日繳保險費保」", "年繳保險費總和"], ["時之保保單", "時之總保單"], ["保險日」", "保險年齡"], ["一百一十計", "一百一十歲"], ["將)時", "將同時"], ["改保)類", "改保同類"], ["保減額繳清保險:", "「減額繳清保險」"], ["保展期定期保險:", "「展期定期保險」"], ["給付保身故或喪葬費用紅利:", "給付「身故或喪葬費用紅利」"], ["給付保解約紅利:", "給付「解約紅利」"], ["給付保祝壽紅利:", "給付「祝壽紅利」"], ["附一二", "附表二"], ["附一三", "附表三"], ["借款附限一", "借款上限表"], ["繳費日期", "繳費年期"], ["10日(匯)以附", "10年(含)以上"], ["分期繳2日", "分期繳2年"], ["用後的」額", "用後的數額"]],
  P698: [["度數", "年度"], ["保單週度日", "保單週年日"], ["本公司投", "本公司按"], ["即所終止", "即行終止"], ["度繳保險費", "年繳保險費"], ["保險度」", "保險年齡"], ["式之", "方式"], ["括含", "包含"], ["改保)類", "改保同類"], ["繳費度期", "繳費年期"], ["10度(含)", "10年(含)"], ["分期繳2度", "分期繳2年"], ["分紅公之", "分紅公式"], ["用後的」額", "用後的數額"], ["應投時", "應按時"]],
};
/** 還原一段文字（空白、換行留在原位） */
export function unmisread(id, text) {
  const l = MISREAD[id]; if (!l) return text;
  const at = [], cs = [...text]; cs.forEach((c, i) => { if (/\S/.test(c)) at.push(i); }); let s = at.map((i) => cs[i]).join("");
  for (const [a, b] of l) s = s.split(a).join(b);
  [...s].forEach((c, k) => { cs[at[k]] = c; }); return cs.join("");
}
/** 畫重點用的字串流（tools/marks.mjs 的 words）也照樣還原，兩邊才對得起來 */
export function unmisreadWords(id, w) {
  if (!MISREAD[id]) return w;
  const s = unmisread(id, w.words.map((x) => x.t).join("")); let n = 0; return { ...w, words: w.words.map((x) => ({ ...x, t: s.slice(n, (n += x.t.length)) })) };
}

// ---------- 小工具 ----------
const CN = "[零〇一二兩三四五六七八九十百]";
const PCT = `(?:百分之${CN}+(?:點${CN}+)?|\\d+(?:\\.\\d+)?%)`;
/** 「百分之一點七五」「1.75%」→ 1.75 */
export function pct(s) {
  const d = s.match(/(\d+(?:\.\d+)?)%/); if (d) return +d[1];
  const m = s.match(new RegExp(`百分之(${CN}+)(?:點(${CN}+))?`)); if (!m) return NaN;
  return +`${num(m[1].replace(/〇/g, "零"))}${m[2] ? "." + [...m[2]].map((c) => num(c.replace("〇", "零"))).join("") : ""}`;
}
/** 「一點零六倍」「1.06 倍」→ 1.06 */
const times = (s) => { const d = s.match(/^(\d+(?:\.\d+)?)/); if (d) return +d[1]; const m = s.match(new RegExp(`^(${CN}+)(?:點(${CN}+))?`)); return m ? +`${num(m[1])}${m[2] ? "." + [...m[2]].map(num).join("") : ""}` : NaN; };
const AGE = "(一百(?:[一二三四五六七八九]?十[一二三四五六七八九]?|零[一二三四五六七八九])?|[六七八九]十[一二三四五六七八九]?|一一[一○0]|\\d{2,3})";
const age = (s) => (/^一一/.test(s) ? (s[2] === "一" ? 111 : 110) : num(s));   // 「一一○歲」是 110、「一一一歲」是 111
const cnYear = (s) => num(s);
const yr = (n) => (n === 0 ? "躉繳" : `${n} 年`);
const uniq = (l) => [...new Set(l)];
/** 「二年期」「繳費期間六、八年」「六年期及十年期」「躉繳及二年期」→ [0, 2, …] */
const terms = (s) => { const out = /躉繳/.test(s) ? [0] : []; for (const m of s.matchAll(new RegExp(`(${CN}+|\\d+)(?=年|、|及|/)`, "g"))) { const n = num(m[1]); if (n >= 1 && n <= 40) out.push(n); } return uniq(out); };
/** [[條件 [0, 2], 值文字]] → 「躉繳、2 年 1.5%／6 年 2.25%」；全部一樣只寫一個 */
const byTerm = (l) => (uniq(l.map((x) => x[1])).length === 1 ? l[0][1] : l.map(([t, v]) => `${t.map(yr).join("、")} ${v}`).join("／"));
/** 條文：標題在 from 之後第一次當標題出現（不是目錄、不是內文提到）→ { a, b, t }，b 是下一條的開頭 */
function article(doc, title) {
  for (const h of doc.all(new RegExp(`(?:【(?:保險範圍[:\\-])?${title}】(?:\\([^)]{2,12}\\))?(?:第${CN}+條)?|第[${"廿卅"}零一二三四五六七八九十]+條[:：]?【?(?:保險範圍[:\\-])?${title}】?|${title}第${CN}+條)`))) {
    const e = doc.find(new RegExp(`【[^】]{2,40}】|第[廿卅零一二三四五六七八九十]+條[:：]?(?:【|[^約之、,。()「」第項]{4,30}(?:被保險人|要保人|本公司|本契約|受益人))|。[^。,:「」]{4,30}第${CN}+條(?:要保人|被保險人|本公司|本契約|受益人|本保險)`), h.b + 5);
    if (!e || e.a - h.b > 40) return { a: h.a, b: e ? e.a : Math.min(doc.t.length, h.b + 3000), t: doc.t.slice(h.a, e ? e.a : h.b + 3000) };
  }
  return null;
}
const sq = (s) => String(s || "").replace(/\s+/g, "");
const line = (s) => String(s || "").replace(/[ \t]+/g, " ").split("\n").map((x) => x.trim()).filter(Boolean).join("\n");

// ---------- 共通 ----------
function payTerm(doc, p, reg) {
  if (!reg) return null;
  const tabs = p._layer === "mortgage" ? [] : costTables(reg.cost); if (tabs.length && tabs.every((x) => x.label && /繳/.test(x.label))) return { sec: 1, excerpt: "保險商品成本分析：年繳、彈性繳", display: "年繳・彈性繳" };
  // 解約金例表有的公司只印一種年期，成本分析的表比較全：兩邊合起來
  const cv = uniq(reg.cv.map((r) => r.pay_period)).map((s) => (/躉繳|1年以下/.test(s) ? 0 : parseInt(s))), l = uniq([...cv, ...tabs.map((x) => x.term).filter((x) => x != null)]).sort((a, b) => a - b);   // 富邦 P698 的「1年以下」，條款匯費表與成本分析寫的是躉繳
  if (!l.length && doc && p._layer === "mortgage") return at1(doc, /本附約保險期間為一年,保險期間屆滿時且於主契約有效期間內,要保人得交付續保保險費,以逐年使本附約繼續有效/, () => ({ display: "1 年（逐年續繳）" }));
  if (!l.length || l.some((x) => !(x >= 0))) return null;
  if (reg.cvText) return { sec: 5, excerpt: reg.cvText, display: l.map(yr).join("／") };
  return { sec: cv.length === l.length ? 5 : 1, excerpt: `繳費期間：${l.map(yr).join("、")}`, display: l.map(yr).join("／") };
}
function coverageEnd(doc, p, reg) {
  if (p._layer === "mortgage") {
    const d = doc && (doc.find(/本附約保險期間為(一|三)年/) || doc.find(/本商品保險期間為(一|三)年/)); if (d) return { a: d.a, b: d.b, value: num(d.m[1]), display: `${num(d.m[1])} 年（保證續保）` };
    const by = new Map(); for (const r of (reg && reg.cv) || []) { const k = /躉繳/.test(r.pay_period) ? "躉繳" : "分期", n = parseInt(r.term); if (n) by.set(k, [...(by.get(k) || []), n]); }
    if (!by.size) return null;
    const t = [...by].map(([k, v]) => `${k} ${range(v, " 年")}`).join("／"); return { sec: 5, excerpt: `保險期間：${t}`, display: t };
  }
  if (!doc || p._layer === "annuity") return null;
  const h = doc.find(new RegExp(`「?保險期間屆滿日」?係指[^。]{0,30}達${AGE}歲`)) || doc.find(new RegExp(`「?滿期日」?[:：]?係指[^。]{0,60}${AGE}歲[^。]*`)) || (() => {
    const x = article(doc, "(?:祝壽|滿期)保險金的?給付"), from = x ? x.a : (doc.find(/[二三四五]、「(?:祝壽|滿期)保險金」[:：]/) || { a: -1 }).a; if (from < 0) return null;
    return doc.find(new RegExp(`(?:保險年齡」?(?:到達|達|屆滿)?|屆滿|到達|達)${AGE}歲`), from, from + 260);
  })();
  const term = reg && uniq(reg.cv.map((r) => r.term)), want = term && term.length === 1 && (term[0].match(/至(\d+)歲/) || [])[1];
  if (h) { const n = age(h.m[1]); return { a: h.a, b: h.b, value: n, display: `至 ${n} 歲`, ...(want && +want !== n ? { detail: [["觀測站例表", term[0]]] } : {}) }; }
  if (want) return { sec: 5, excerpt: `保險期間：${term[0]}`, value: +want, display: `至 ${want} 歲` };
  return term && term.length === 1 && /^\d+年期?$/.test(term[0]) ? { sec: 5, excerpt: `保險期間：${term[0]}`, display: `${parseInt(term[0])} 年` } : null;
}
const iso = (s) => { const m = String(s || "").match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/); return m ? `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}` : null; };
function launch(doc, p, reg) {
  const i = reg && reg.info, a = i && iso(i.last_filing_date), f = i && iso(i.first_filing_date), d = a || f; if (!d) return null;
  const l = [[f, i.first_filing_no], [a, i.last_filing_no]].filter((x) => x[0]).sort((x, y) => y[0].localeCompare(x[0])).filter((x, k, s) => !k || x[0] !== s[k - 1][0]);
  return { sec: 1, excerpt: l.map(([x, n]) => `${x} ${n || ""}`).join("\n"), value: d, display: d, detail: l.length > 1 ? l.map(([x, n]) => [x, n || ""]) : [] };
}
/** 條款第一頁頁首印的公司商品代號：富邦「商品代號：PFX」、凱基「【APPKPL】- 1/14」 */
function printedCode(doc, p) {
  const re = { fubon: /^商品代[號碼][:：]([A-Z]{2,4}\d{0,2}(?:\/[A-Z]{2,4}\d{0,2})*)(?![A-Z\d])/, kgi: /^【([A-Z]{5,8})】-?\d+\/\d+/ }[p.co]; if (!doc || !re) return null;
  for (const l of doc.pages[0].split("\n").slice(0, 8)) { const m = sq(l).match(re); if (m) return { codes: m[1].split("/"), excerpt: l.replace(/\s+/g, " ").trim() }; }
  return null;
}
/** 商品代碼：公司自己的代碼（觀測站代碼是公司代碼的、條款頁首印的，或附件檔名裡的）；只有產險業編碼的寫那一串 */
function code(doc, p, reg) {
  const c = reg && reg.info.proc; if (!c) return null;
  const h = c.length > 12 && printedCode(doc, p), more = [["觀測站商品代碼", c]];
  if (h) { const l = h.codes, run = l.length > 3 && l.every((x, i) => x.slice(0, -1) === l[0].slice(0, -1) && x.charCodeAt(x.length - 1) === l[0].charCodeAt(l[0].length - 1) + i); return { a: 0, b: 1, at: { page: 1, excerpt: h.excerpt }, display: run ? `${l[0]}–${l[l.length - 1]}` : l.join("／"), detail: more }; }
  const own = c.length <= 12 ? c.replace(/^VIE/, "") : uniq(reg.files.map((f) => (f.match(/[-_]((?:S|\d{1,2})?[A-Z]{2,6}\d{0,4}[A-Z]?)\.pdf$/) || [])[1]).filter((x) => x && x.length > 2)), v = Array.isArray(own) ? (own.length ? own.join("・") : c) : own;
  return { sec: 1, excerpt: `商品代碼 ${c}`, display: v, detail: v === c ? [] : more };
}

// ---------- 結果：觀測站「保險商品成本分析」的比值表 ----------
// 比值＝（解約金＋生存金與可能紅利累積值）÷ 應繳保費累積值，兩邊都加計利息（三行庫二年定儲平均）；法定揭露，各家都用 35 歲男
const YEARS = [1, 2, 3, 4, 5, 10, 15, 20];
/** 成本分析的文字 → [{ term 繳費年期（0 躉繳、null 沒寫）, label?, years:[…], v:[…] }]（v 是 35 歲男）；一列一個年度（6 欄）或一列一個年齡（4／5／8 欄），各家不同；男女 × 3 個年齡都讀到才算一張表 */
export function costTables(text) {
  const t = String(text).normalize("NFKC").replace(/[\x00-\x1f\s]+/g, " ").replace(/性 (\d{1,2}%) (\d{2}) /g, "性 $2 $1 "), V = "(?:\\d{1,3}(?:\\.\\d+)?%|[01]\\.\\d{2}(?![\\d.])|-)", rows = [], out = [];
  const val = (s) => (s === "-" ? null : s.endsWith("%") ? +s.slice(0, -1) : Math.round(+s * 1e4) / 100);
  const ink = (i) => t.slice(0, i).replace(/ /g, "").length, spots = (i, s) => [...s.matchAll(/[^ ]+/g)].map((m) => [ink(i + m.index), ink(i + m.index) + m[0].length]);   // 去空白後的位置（tools/registry_pdf.mjs 畫螢光筆用）
  for (const m of t.matchAll(new RegExp(`(?<![\\d.%])0?(\\d{1,2}) ?歲? ((?:${V}(?: |$)){4,8})`, "g"))) rows.push({ a: m.index, b: m.index + m[0].length, n: +m[1], v: m[2].trim().split(" ").map(val), at: spots(m.index + m[0].lastIndexOf(m[2]), m[2]) });
  const z = t.search(/揭露值如下:\(%\)/);   // 台壽：整數、沒有 %，每列 6 個
  if (z > 0 && !rows.length) for (const m of t.slice(z).matchAll(/(?<![\d.%])(1|2|3|4|5|10|15|20)((?: \d{1,3}){6})(?= |$)/g)) rows.push({ a: z + m.index, b: z + m.index + m[0].length, n: +m[1], v: m[2].trim().split(" ").map(Number), at: spots(z + m.index + m[0].length - m[2].length, m[2]) });
  let end = 0;
  for (let i = 0; i < rows.length;) {
    const g = [rows[i]], by6 = rows[i].v.length === 6, up = (r) => r.n > g[g.length - 1].n;
    while (i + g.length < rows.length) { const r = rows[i + g.length]; if (r.v.length !== g[0].v.length || (by6 ? !up(r) : g.length === 6 || (g.length % 3 ? !up(r) : r.n !== g[0].n))) break; g.push(r); }
    i += g.length;
    const from = end, gap = t.slice(end, g[0].a); end = g[g.length - 1].b;
    const n = g[0].v.length, years = by6 ? g.map((r) => r.n) : { 4: [5, 10, 15, 20], 5: [1, 5, 10, 15, 20], 8: YEARS }[n];
    if (!years || (by6 ? years.some((y) => !YEARS.includes(y)) || years.length < 4 : g.length !== 6)) continue;
    // 哪一欄（列）是 35 歲男；沒有 35 歲就用最接近的代表年齡，並記下來
    const head = gap.slice(-260), alt = by6 && /男性? 女性? 男性? 女性? 男性? 女性? ?$/.test(head), hs = [...head.matchAll(/(?<![\d.])(\d{1,2}) ?歲?(?:男性|女性)?(?= |$)/g)].map((m) => +m[1]).filter((n) => n >= 5);
    const ages = by6 ? (alt ? ((head.match(/(\d{1,2}) ?歲? (\d{1,2}) ?歲? (\d{1,2}) ?歲? (?:保單年度 )?(?:末 )?男/) || []).slice(1).map(Number)) : hs.slice(-6, -3)) : g.slice(0, 3).map((r) => r.n);
    if (ages.length !== 3 || !(ages[0] < ages[1] && ages[1] < ages[2]) || (by6 ? !alt && String(hs.slice(-3)) !== String(ages) : String(g.slice(3).map((r) => r.n)) !== String(ages))) continue;
    const k = ages.includes(35) ? ages.indexOf(35) : ages.map((x) => Math.abs(x - 35)).reduce((bi, d, j, l) => (d < l[bi] ? j : bi), 0);
    const ts = [...gap.matchAll(/躉繳|(?<![\d.])(\d{1,2}) ?年(?:期(?!定)|繳(?!\d)|(?= ?(?::|保單年度)))|([二三四五六七八九十]+)年(?:期|繳)(?!定期)|【(S|\d{1,2})B[A-Z]|保單年度(?: \d+)+ (\d{1,2}) 男性 ?$/g)].filter((m) => !/二年期定|年期定|躉繳利率變動/.test(gap.slice(m.index, m.index + 8)) && !/^保單年度 1 2 3 4 5 10 15 20 男性/.test(m[0])), m = ts.pop();   // 合庫 P792：表頭的保單年度 20 不是繳費年期（F114）
    const pay = gap.match(/生存金給付年齡(\d{2})歲/);
    out.push({ term: !m ? null : m[0] === "躉繳" || m[3] === "S" ? 0 : +(m[1] || m[3] || m[4] || num(m[2])), label: /彈性繳/.test(gap) ? "彈性繳" : /年繳50萬/.test(gap) ? "年繳" : pay ? `${pay[1]} 歲起領` : null, age: ages[k], years, v: by6 ? g.map((r) => r.v[alt ? k * 2 : k]) : g[k].v, at: by6 ? g.map((r) => r.at[alt ? k * 2 : k]) : g[k].at, termAt: m ? spots(from + m.index, m[0].replace(/ /g, ""))[0] : null });
  }
  return out;
}

// ---------- 給付的算法：身故、祝壽／滿期 ----------
const CUT = /訂立本契約時|訂立本附約時|要保人得指定|要保人得於|被保險人於本契約有效且於繳費期間內身故者|若被保險人於「繳費期間」|前項|但被保險人|要保人選擇|本公司依(?:本條|約定|前|條款)|本公司除依|後,本(?:契約|附約)之?效力即行終止(?:。|,但(?!當期))|且本契約效力即行終止。|第一項第一款約定|[四五六]、「|本契約所稱「|【|(?<=。)第[廿零一二三四五六七八九十]+條[:：「]?|分期定期保險金的?給付|若本契約依第|給付身故保險金或完全失能保險金後|\(二\)本契約歷年|本契約歷年|保險範圍[:：]|(?<=。)身故保險金或喪葬費用保險金被保險人/;
const PREM = /(?:保險費|總保費|保費總額|年繳化保險費)/;
/** 一項金額 → 「當年度保額」「保價金×比率」「已繳保費×1.06」；看不懂回 null */
function amount(s) {
  const k = (() => {
    const d = s.match(/(?:的|之|乘以)(\d+\.\d+|\d+)倍/) || s.match(/乘以(\d\.\d+)/) || null; if (d) return +d[1];
    const c = s.match(new RegExp(`(?:乘以|的|之)(${CN}+點${CN}+)倍?`)) || s.match(new RegExp(`之(${CN})倍`)); if (c) return times(c[1]);
    const p = s.match(/(?:的|之)(1\d\d)%/); return p ? +p[1] / 100 : 1;
  })(), x = k === 1 ? "" : `×${trim0(k)}`, less = /扣除[^。]{0,12}已(?:領|領取)[^。]{0,4}生存/.test(s) ? "−已領生存金" : /扣除保險金額乘以附表/.test(s) ? "−保額×係數" : "";
  if (/(?:保險金額|基本保額)[^。]{0,20}乘以本保險標準體保險費費率/.test(s)) return "躉繳保費";
  if (/應已繳總保費」?乘以附表[^。]{0,16}比率/.test(s)) return "已繳保費×比率";
  if (/^「?基本保險金額」?乘以附表[^。]{0,16}比率/.test(s)) return "保額×比率";
  if (/準備金/.test(s)) return /比率|係數/.test(s) ? "保價金×比率" : `保價金${x}`;
  if (PREM.test(s) && /保險費給付係數/.test(s)) return "已繳保費×係數";
  if (/躉繳保險費/.test(s)) return `躉繳保費${x}`;
  if (PREM.test(s)) return `已繳保費${x}${less}`;
  if (/當年度保險金額」?加計「(?:累計增額繳清保險)?基本保額」的百分之二十/.test(s)) return "當年度保額＋保額×20%";   // 南山 P740
  if (/當年度(?:約定)?保險金額/.test(s)) return /係數/.test(s) && !/當年度保險金額係數/.test(s) ? "當年度保額×係數" : `當年度保額${x}`;
  if (/每萬元之祝壽保險金|祝壽保險金係數/.test(s)) return "保額×祝壽金係數";
  if (/保險金額|基本保額/.test(s)) return `保額${x}`;
  return null;
}
/** 一段條文 → 「當年度保額、保價金×比率、已繳保費×1.06 取大」；有「下列」就要每一項都看得懂 */
function listOf(s) {
  const many = /下列|以下/.test(s) && !/下列計算方式/.test(s), n = (s.match(/下列(?:計算方式所得金額)?([二兩三])(?:款|者|項)(?![^。:]{0,14}(?:總和|加總))/g) || []).map((x) => num(x.match(/[二兩三]/)[0].replace("兩", "二"))).filter(Boolean);
  if (!many) { const two = s.match(/「([^」]+)」與「([^」]+)」二者較大/); if (two) { const v = [amount(two[1]), amount(two[2])]; return v[0] && v[1] ? `${v.join("、")}取大` : null; } return amount(s.split("。")[0]); }
  const parts = s.split(/(?=(?<=[。:;」金比率係數和額)費])(?:\([一二三]\)|[一二三]、|(?<!\d)[123]、|\([123]\)))/).slice(1).map((x) => x.replace(/^(?:\([一二三123]\)|[一二三123]、)/, "")).filter((x) => x && !/(?:下列|分別)[^。]*(?:最大|較大|計算)/.test(x) && !/^被保險人於/.test(x));
  const l = []; for (const x of parts) { const v = amount(x.split(/。|其中|;/)[0]); if (!v) return null; if (!l.includes(v)) l.push(v); }
  const want = n.length ? n[n.length - 1] : 0; if (!l.length || (want && l.length !== want)) return null;
  const rank = (v) => (/保費/.test(v) ? 2 : /保價金/.test(v) ? 1 : 0); l.sort((x, y) => rank(x) - rank(y));   // 各家條文順序不同，統一成保額、保價金、保費，同一種算法寫出來才會一樣
  return l.length === 1 ? l[0] : `${l.join("、")}取大`;
}
/** 依保單年度分段的 → [[「第 1–5 年」, 文字], …]；沒有分段回 null */
function phases(s) {
  const marks = [...s.matchAll(new RegExp(`保單年度給付金額1~(\\d)按|(?<=。)(\\d)~按|且於前(${CN})保單年度內身故者|且於第(${CN})保單年度\\(含\\)後身故者|第一(?:保單年度)?(?:至|及)第(${CN})保單年度(?:內)?[,、]|(?:於第|自第)(${CN})保單年度(屆滿後|起)`, "g"))];
  if (marks.length < 2) return null;
  const to = (m) => (m[1] ? [1, +m[1]] : m[2] ? [+m[2]] : m[3] ? [1, num(m[3])] : m[4] ? [num(m[4])] : m[5] ? [1, num(m[5])] : [num(m[6]) + (m[7] === "屆滿後" ? 1 : 0)]);
  return marks.map((m, i) => { const y = to(m); return [y.length > 1 ? `第 ${y[0]}–${y[1]} 年` : `第 ${y[0]} 年起`, s.slice(m.index, i + 1 < marks.length ? marks[i + 1].index : s.length)]; });
}
function calc(s) {
  const by = s.split(/繳費年期(?=\d{1,2}年一、)/); if (by.length > 2) {   // 法巴 P682：兩種繳費年期各寫一次，只差年度
    const l = by.slice(1).map((x) => [parseInt(x), calc(x)]), [a, b] = l.map((x) => x[1]); if (l.length !== 2 || !a || !b || !a.detail || !b.detail || a.detail.length !== 2 || String(a.detail.map((x) => x[1])) !== String(b.detail.map((x) => x[1]))) return null;
    return { display: `${a.detail[0][0]}（${l[1][0]} 年期${b.detail[0][0]}）：${a.detail[0][1]}；之後：${a.detail[1][1]}`, detail: l.flatMap(([t, v]) => v.detail.map(([y, z]) => [`${t} 年期・${y}`, z])) };
  }
  const ph = phases(s);
  if (!ph) { const v = listOf(s); return v ? { display: v } : null; }
  const l = ph.map(([y, x]) => [y, listOf(x)]); if (l.some((x) => !x[1])) return null;
  return uniq(l.map((x) => x[1])).length === 1 ? { display: l[0][1] } : { display: l.map(([y, v]) => `${y}：${v}`).join("；"), detail: l };
}
const norm = (s) => String(s || "").normalize("NFKC").replace(/\s+/g, "");
/** 在條款全文（或觀測站「承保範圍給付項目」）找一段給付條文，頭是 heads 裡第一個找得到、而且 calc 讀得懂的 */
function benefit(doc, reg, heads) {
  const at = (t, wrap) => {
    for (const h of heads) for (const m of t.matchAll(h)) {
      const a = m.index, s0 = t.slice(m.index + m[0].length, m.index + m[0].length + 1200), k = s0.search(CUT), s = (k > 0 ? s0.slice(0, k) : s0).replace(/\*N\d+\*/g, ""); if (s.length < 8) continue;
      const r = calc(s); if (r) return wrap(a, a + m[0].length + s.length, r, m[0] + s);
    }
    return null;
  };
  return (doc && /本公司按/.test(doc.t) && at(doc.t, (a, b, r) => ({ a, b, ...r }))) || (reg && at(norm(reg.sec[2]), (a, b, r, s) => ({ sec: 2, excerpt: s, ...r }))) || null;
}
const DEATH = [
  /「當年度保險金額」,?係指(?=身故、完全失能)/g,                                                                              // 法巴：身故條文指回定義
  /「基本保險金額對應之當年度約定保險金額」(?:係指|,為(?=下列))/g,                                                                             // 新光 P762、P764、P765
  /前項「身故保險金」係按被保險人身故當時/g,
  /前二項保險金之給付金額為身故或完全失能診斷確定日/g,
  /本公司按下列方式計算「身故保險金」,?並依第[^。:]{2,8}約定給付予受益人:一?、?/g,
  /被保險人於本契約有效期間(?=(?:內|且於前五保單年度內)身故(?:者|時),)/g,
];
function deathCalc(doc, p, reg) {
  if (p._layer === "annuity") { const m = doc && doc.find(/被保險人之?身故若發生於年金給付開始日前者,本公司將返還年金保單價值準備金/); return m ? { a: m.a, b: m.b, display: "返還保價金" } : null; }
  if (p._layer === "mortgage") return null;   // 平準型與遞減型算法不同，寫在 decreasing_floor
  return benefit(doc, reg, DEATH);
}
function maturity(doc, p, reg) {
  if (p._layer === "mortgage" || p._layer === "annuity") return null;
  if (doc && /給付金額為最終保單年度[^。]{0,40}當年度約定保險金額/.test(doc.t)) { const v = benefit(doc, null, [DEATH[1]]); return v && v.detail ? { a: v.a, b: v.b, display: v.detail[v.detail.length - 1][1] } : null; }   // 新光：祝壽金＝最後一個保單年度的「當年度約定保險金額」
  return benefit(doc, reg, [/給付「祝壽保險金」。給付金額為/g, /\(二\)「(?:祝壽|滿期)保險金」係/g, /(?:祝壽|滿期)保險金」?(?:的?給付)?[^。]{0,90}仍生存[^。,]{0,18},/g, /[二三四五]、「(?:祝壽|滿期)保險金」:/g]);
}

// ---------- 利率 ----------
const at1 = (doc, re, f) => { const m = doc && doc.find(re); return m ? { a: m.a, b: m.b, ...f(m.m) } : null; };
const two = (x) => x.toFixed(2) + "%";
/** 「二年期繳費者為百分之一點七五;六年期繳費者為百分之二點五」→ [[[2], 1.75], [[6], 2.5]]；只有一個利率時條件是 [] */
function rateTerms(s) {
  const l = []; for (const x of s.split(/[;；。]|(?=繳費年期\d)/)) { const v = pct(x); if (v > 0 && v < 10) l.push([terms(x.replace(new RegExp(PCT, "g"), "")), v]); }
  return l.length && (l.length === 1 || l.every((x) => x[0].length)) ? l : null;
}
function predetermined(doc, p, reg) {
  if (!doc || p._layer === "mortgage" || p._layer === "annuity") return null;
  // 只認「計算保費、保單價值準備金」的與分享金公式裡的；不要展期定期保險改用的、分期給付用的
  for (const re of [/減去(?:本契約)?預定利率\(([^)]{1,80})\)/, /計算(?:保單價值準備金|保險費|保費)之預定利率\(([^)]{1,60})\)/, new RegExp(`計算保費之預定利率(?:為|=)(${PCT})`), /計算保費之預定利率((?:繳費年期\d年\d\.\d+%){2,})/, /「預定利率」:係指(年利率\d\.\d+%)/, /(?<!保險金)預定利率:((?:\([一二三]\)繳費期間為[^。]{1,10}者,年利率[^。]{3,14}。){1,3})/]) {
    const m = doc.find(re), l = m && rateTerms(m.m[1]); if (!l) continue;
    return { a: m.a, b: m.b, ...(l.length === 1 ? { value: l[0][1] } : {}), display: byTerm(l.map(([t, v]) => [t, two(v)])) };
  }
  const d = reg && norm(reg.div).match(new RegExp(`計算保單價值準備金之預定利率\\(年利率為(${PCT})\\)`)); if (d) return { sec: 1, excerpt: `保單紅利之計算公式：${d[0]}`, value: pct(d[1]), display: two(pct(d[1])) };
  return null;
}
function loadingRate(doc, p, reg) {
  const r = reg && reg.loading.filter((x) => x.is_minmax).pop(); if (!r || p._layer === "mortgage" || p._layer === "annuity") return null;
  const t = line(r.loading_text.normalize("NFKC")), l = [...t.matchAll(/(\d+(?:\.\d+)?)%/g)].map((m) => +m[1]); if (l.length < 2) return null;
  return { sec: 7, excerpt: `附加費用率最低及最高值\n${t}`, display: `${trim0(Math.round(Math.min(...l) * 100) / 100)}–${trim0(Math.round(Math.max(...l) * 100) / 100)}%`, detail: l.length > 2 ? (() => { let g = ""; return t.split(/\n|(?= 女性)/).flatMap((x) => { x = x.trim(); if (!/%/.test(x)) { g = x.replace(/[:：【】\s]/g, ""); return []; } const k = x.split(/[:：]/); return [k.length > 1 ? [[g, k[0]].filter(Boolean).join("・"), k.slice(1).join("：")] : [g, x]]; }); })() : [] };
}
/** 增值回饋分享金怎麼算：拿哪一個宣告利率減預定利率 */
function bonusBasis(doc, p, reg) {
  if (!doc || p._layer !== "savings") return null;
  const R = [
    [/逐月按各該保單年度首月之宣告利率減去預定利率/, "年度首月", "按月計、加日單利"], [/前一保(?:險)?單年度「?宣告利率平均值」?減去本契約預定利率|「前一保單年度宣告利率平均值」減去本契約預定利率/, "前一年度平均"], [/當年度宣告利率平均值減去本契約預定利率/, "當年度平均"],
    [/(?:各該保單年度始日當月|各該年度期初當月|前一保單年度(?:始日|期初)當月|前一保單年度之始日當月)[之的]「?宣告利率」?減去本契約預定利率/, "年度首月"], [/第二保單週年日起之增值回饋分享金,係指按前一保單週年日當月之宣告利率減去本契約預定利率/, "年度首月"], [/按當年度宣告利率減去預定利率之差值/, "年度首月"],
  ];
  for (const [re, w, more] of R) { const m = doc.find(re); if (!m) continue; const r = predetermined(doc, p, reg); return { a: m.a, b: m.b, display: `${w}宣告利率 − ${r && r.value ? two(r.value) : "預定利率"}${more ? `（${more}）` : ""}` }; }
  return null;
}
function dividendOption(doc, p) {
  if (!doc || p._layer !== "savings") return null;
  const h = doc.find(/(?:購買|作為躉繳純保險費,計算自|以)[^。]{0,40}增額繳清保險(?:金額|基本保額)?/, (doc.find(/(?:增值)?回饋(?:分享)?金[^。]{0,30}(?:給付方式|的給付|計算、給付)|給付「?(?:增值)?(?:回饋分享金|增加回饋金)|增加回饋金/) || { a: 0 }).a); if (!h) return null;
  const x = doc.t.slice(Math.max(0, h.a - 200), h.a + 2200), from7 = /自第七保(?:險)?單年度起|第七保單年度起|第六保單年度屆滿後|滿六年/.test(x);
  const early = ["增額繳清"], late = []; if (/(?:[一二]、|[二三]\)|\([一二]\))抵繳應?繳?/.test(x)) early.push("抵繳保費");
  if (/[二三]、購買增額保險/.test(x)) late.push("增額保險"); if (/[一二三]、現金給付|\([一二三]\)現金給付|[一二三]\)現金|改?以現金給付/.test(x)) late.push("現金"); if (/儲存生息/.test(x)) late.push("儲存生息");
  if (!late.length) return null;
  return { a: h.a, b: h.b, display: from7 ? `${early.join("・")}；第 7 年起可選${late.join("・")}` : [...early, ...late].join("・") };
}

// ---------- 借款、減額繳清、外幣、分期給付、附加給付、折扣 ----------
function loanRatio(doc, p) {
  if (!doc || p._layer === "mortgage") return null;
  const tb = doc.find(/【附表】保險單借款成數表一、躉繳:可借金額上限為借款當日保單價值準備金之(\d+)%。二、分期繳:保單年度可借成數([^可]*)/); if (tb) { const l = [...tb.m[2].matchAll(/([5-9]\d)%/g)].map((m) => +m[1]); return l.length ? { a: tb.a, b: tb.b, display: `躉繳 ${tb.m[1]}%／分期繳 ${range(l)}` } : null; }
  const one = doc.find(new RegExp(`可借金額上限為借款當日「?(?:總|年金)?保單價值準備金」?之(${PCT}|${CN}+%)`)); if (one) { const s = one.m[1], v = /^\d|百/.test(s) ? pct(s) : num(s.slice(0, -1)); return v > 0 && v <= 100 ? { a: one.a, b: one.b, value: v, display: `${trim0(v)}%` } : null; }
  const h = doc.find(/附表[一二三四五六][:：】]{0,2}(?:保險單借款上限表|可借金額上限表|各保險單年度可借金額上限表|各保單年度之保險單借款可借金額上限百分比)|【附表】保險單借款成數表|各保單年度之可借金額上限=/); if (!h) return null;
  const e = doc.find(/附表[一二三四五六][:：】]|【附|本公司未依前項|◎|※/, h.b), x = doc.t.slice(h.a, Math.min(e ? e.a : h.b + 420, h.b + 420)), l = [...x.matchAll(/([5-9]\d)%/g)].map((m) => +m[1]); if (!l.length) return null;
  return { a: h.a, b: h.a + x.length, ...(uniq(l).length === 1 ? { value: l[0] } : {}), display: `${range(l)}${uniq(l).length > 1 ? "（依保單年度）" : ""}` };
}
function reducedPaidup(doc, p) {
  if (!doc || p._layer === "mortgage" || p._layer === "annuity") return null;
  const a = doc.find(/申請改(?:保|為)[^。]{0,24}「?減額繳清保險/), b = doc.find(/申請改(?:保|為)[^。]{0,60}「?展期定期保險/); const m = a || b; if (m) return { a: m.a, b: m.b, display: [a && "減額繳清", b && "展期"].filter(Boolean).join("・") };
  return /本公司按|本公司依/.test(doc.t) ? { absent: true, display: "未提供" } : null;
}
const isFx = (p) => !/^(?:TWD|—|)$/.test(String(p.cur || ""));
function fxHandling(doc, p) {
  if (!doc || !isFx(p)) return null;
  const a = doc.find(/不得與[^。]{0,16}新[臺台]幣收付之人身保險契約辦理契約轉換|與[以]?新[臺台]幣(?:收付之人身保險契約|計價保險(?:契約|單))間,?不得辦理契約轉換/), b = doc.find(/(?:均以|皆以|為以|本契約為|本契約商品貨幣為)美元(?:計價|為貨幣單位|保單|計價之保險商品|\))|為美元計價的保單/); const m = a || b; if (!m) return null;
  return { a: m.a, b: m.b, display: b ? `美元收付${a ? "，不得轉台幣保單" : ""}` : "不得轉台幣保單" };
}
function installment(doc, p) {
  if (!doc || p._layer === "mortgage" || p._layer === "annuity") return null;
  const m = doc.find(/分期定期保險金給付期間」?:?,?係?指[^。]{0,60}?(?:最短為(五)年,?最長為([一二三]十)年|((?:[一二三]?十?五?年(?:、|或|及)?){2,})|約定之((?:[一二三]?十?五?年(?:、|或|及)?){2,}))/);
  if (m) { const l = m.m[3] || m.m[4], y = l ? l.split(/、|或|及/).filter(Boolean).map((x) => num(x.replace("年", ""))) : null; if (y && y.some((x) => !(x > 0))) return null; return { a: m.a, b: m.b, display: y ? `定期 ${y.join("／")} 年` : `定期 ${num(m.m[1])}–${num(m.m[2])} 年` }; }
  const q = doc.find(/「分期定額保險金給付期間」係指自分期定額給付開始日起,[^。]*/); if (q) return { a: q.a, b: q.b, display: "定額（每年領固定金額到領完）" };
  return /本公司按/.test(doc.t) && !/分期定[期額]/.test(doc.t) ? { absent: true, display: "未提供" } : null;
}
/** 附加給付：條文標題有的才列；身故、完全失能、祝壽／滿期、生存、分期給付各有自己的列，不在這裡 */
const EXTRA = [["特定傷病保險金", /(?:初次罹患)?特定傷病保險金」?的?(?:之)?給付/], ["特定疾病保險金", /特定疾病保險金」?的?給付|給付「特定疾病保險金/], ["認知功能障礙保險金", /認知功能障礙保險金」?的?給付/], ["守護心肝保險金", /守護心肝保險金」?的?給付/], ["生命末期提前給付", /生命末期(?:提前給付)?保險金」?的?給付|「生命末期提前給付保險金」:|第[零一二三四五六七八九十]+條生命末期提前給付保險金被保險人|(?<!末期)提前給付保險金的給付/], ["生前需求保險金", /生前需求保險金的給付/], ["豁免保險費", /豁免保險費】|豁免保險費(?:的約定|之約定|要保人|被保險人)|】?「?豁免保險費」?:|失能豁免保險費/]];
function extraBenefits(doc, p) {
  if (!doc || !["savings"].includes(p._layer)) return null;
  const l = EXTRA.map(([n, re]) => [n, doc.find(re)]).filter((x) => x[1]); if (l.length) return { a: l[0][1].a, b: l[0][1].b, display: l.map((x) => x[0]).join("・") };
  return /本公司按/.test(doc.t) ? { absent: true, display: "未提供" } : null;
}
function discount(doc, p, reg) {
  if (!reg || p._layer === "annuity") return null;
  const t = reg.sec[1].normalize("NFKC"), o = (t.match(/優惠方式\n([\s\S]*?)\n保險商品成本分析/) || [])[1] || "", h = o.search(/高保[額費](?:保費)?(?:折|件)/), rows = reg.loading.filter((x) => !x.is_minmax).map((x) => line((x.high_sa_text || "").normalize("NFKC"))), r7 = rows.find(Boolean) || reg.loading.filter((x) => x.is_minmax).map((x) => line(x.high_sa_text)).find((x) => x === "無");   // 有的商品只在「最低及最高值」那一列寫「無」（新光 P763）
  const read = (x) => { const c = x.replace(/\s+/g, ""), v = [...c.matchAll(/(\d{1,3}(?:\.\d+)?)%/g)].map((m) => +m[1]), y = v.map((n) => (n >= 90 ? Math.round((100 - n) * 100) / 100 : n)).filter((n) => n > 0 && n <= 10); return y.length ? range(y) : null; };
  if (h >= 0) { const s0 = o.slice(h), k = s0.slice(4).search(/\n\s*(?:[三四五]、|\([三四五]\)|[3-9]\.)(?!\s*(?:保額|保險金額|基本保額|投保金額))|\n[^\n]{0,6}(?:員工|集彙件|健康管理|保費折扣上限)|、\s*無集體/), s = k >= 0 ? s0.slice(0, k + 4) : s0, d = read(s); if (d) return { sec: 1, excerpt: line(o), display: d, detail: [["級距", line(s).replace(/\n/g, "；").replace(/^高保[額費](?:保費)?折(?:扣|減)(?:條件)?\s*[:：]?；?\s*/, "")]] }; }
  const by7 = r7 && /折|調整比例|表訂費率|g\s*[=為]/.test(r7);   // 「優惠方式」寫「無」、第 7 分頁卻印了級距（法巴 P677）：以印了級距的為準
  if ((/^無$/.test(o.trim()) && !by7) || (r7 && /^(?:無|不適用|無適用)$/.test(r7))) return { sec: /^無$/.test(o.trim()) ? 1 : 7, excerpt: /^無$/.test(o.trim()) ? "優惠方式：無" : `高保額投保保件預定附加費用率之計算方式或原則：${r7}`, display: "無" };
  if (by7) { const x = /nGPx/.test(r7) ? (r7.match(/g\s*=\s*\d+(?:\.\d+)?%/g) || []).join(" ") : r7, d = read(x.replace(/\*各項保費折扣[\s\S]*/, "")); if (d) return { sec: 7, excerpt: r7, display: d, detail: [["級距", r7.replace(/\n/g, "；")]] }; }
  return null;
}

// ---------- 分紅 ----------
const PAR = (doc, p) => doc && p._layer === "par" && /本公司按/.test(doc.t);
const PAR_HEAD = [
  ["增額分紅保額＋額外分紅保額", /包括「增額分紅保額」與「額外分紅保額」/], ["增額分紅保額＋終極紅利", /包含「週年紅利」、「終極紅利」/], ["年度紅利＋滿期紅利", /包含「?年度保單紅利」?、「?滿期紅利/],
  ["年度紅利＋終期紅利", /「?年度保單紅利」?(?:、|及|與)「?終期保單紅利/], ["終期紅利", /下列方式給付「終期保單紅利」/],
];
/** 條款沒有抽出字時，看觀測站的「保單紅利之計算公式」附件 */
const DIV = (doc, p, reg, re, f) => { const m = p._layer === "par" && !PAR(doc, p) && reg && norm(reg.div).match(re); return m ? { sec: 1, excerpt: `保單紅利之計算公式：${m[0].slice(0, 300)}`, ...f(m) } : null; };
function parStyle(doc, p, reg) { if (!PAR(doc, p)) return DIV(doc, p, reg, /年度保單紅利計算公式:[\s\S]*終期保單紅利計算公式:[^。]*/, () => ({ display: "年度紅利＋終期紅利" })); for (const [v, re] of PAR_HEAD) { const m = doc.find(re); if (m) return { a: m.a, b: m.b, display: v }; } return null; }
function parOption(doc, p) {
  if (!PAR(doc, p)) return null;
  return at1(doc, /「增額分紅保額」(?:自第.保單週年日|依以下約定保單週年日)[^。]{0,40}於每一保單週年日分配|以增額分紅保額分配方式給付週年紅利/, () => ({ display: "增加保額" }))
    || at1(doc, /「?年度保單紅利」?[^。]{0,30}下列二種方式中的一種給付[^。]{0,12}:?(?:一、|\(一\))現金給付[\s\S]{0,90}?(?:二、|\(二\))儲存生息|下列二種方式中的一種給付年度保單紅利:\(一\)現金給付[\s\S]{0,90}?\(二\)儲存生息/, () => ({ display: "現金・儲存生息" }))
    || at1(doc, /「?年度保單紅利」?以繳清保險方式增加|以此「年度保單紅利」作為躉繳純保險費購買/, () => ({ display: "增額繳清" }))
    || at1(doc, /依當時已公告應適用之「年度保單紅利」(?:主動)?[^。]{0,16}現金[^。]{0,10}給付|依當時已公告應適用之「年度保單紅利」給付予要保人/, () => ({ display: "現金" }))
    || at1(doc, /下列方式給付「終期保單紅利」:一、身故或喪葬費用紅利:[^。]{0,30}以現金方式給付/, () => ({ display: "現金" }));
}
const startAt = (s) => { const m = s.match(new RegExp(`(屆滿)?第(${CN}+)保單(年度|週年日)`)); return m && (m[1] || m[3] === "週年日" ? `滿 ${num(m[2])} 年起` : `第 ${num(m[2])} 年起`); };
/** 「增額分紅保額／額外分紅保額」依繳費年期分開寫開始年度的表（P680） */
const byTable = (doc) => doc.find(/繳費年期增額分紅保額額外分紅保額(\d)年第(.)保單週年日\(含\)第(.)保單週年日\(含\)(\d)年第(.)保單週年日\(含\)第(.)保單週年日\(含\)/);
function parStart(doc, p) {
  if (!PAR(doc, p)) return null;
  const tb = byTable(doc); if (tb) return { a: tb.a, b: tb.b, display: `滿 ${num(tb.m[2])} 年起（${tb.m[4]} 年期滿 ${num(tb.m[5])} 年起）` };
  const m = doc.find(/「增額分紅保額」自第.保單週年日/) || doc.find(/一、(?:年度保單紅利|週年紅利)[:：]?(?:\(一\))?本契約有效期間內?[且與](?:於|自)?(?:屆滿)?第.保單(?:年度|週年日)/) || doc.find(/本契約有效期間內且於第.保單年度\(含\)後,本公司根據分紅保險業務/); if (!m) return null;
  return { a: m.a, b: m.b, display: startAt(m.m[0]) };
}
function parTerminal(doc, p) {
  if (!PAR(doc, p)) return null;
  const tb = byTable(doc); if (tb) return { a: tb.a, b: tb.b, display: `身故・失能・解約・祝壽；滿 ${num(tb.m[3])} 年起（${tb.m[4]} 年期滿 ${num(tb.m[6])} 年起）` };
  const by = doc.find(/二、終期保單紅利:本契約有效期間,依下列方式辦理:\(一\)身故[^。]*。1\.繳費期間為(.)年者:被保險人自第(.)保單年度起[^。]*。2\.繳費期間為(.)年者:被保險人自第(.)保單年度起[^。]*。\(二\)完全失能紅利/); if (by) return { a: by.a, b: by.b, display: `身故・失能・解約・祝壽；第 ${num(by.m[2])} 年起（${num(by.m[3])} 年期第 ${num(by.m[4])} 年起）` };
  const m = doc.find(/二、(?:終期保單紅利|終極紅利)[:：]於?本契約有效期間內?[且與](?:於|自)?(?:屆滿)?第.保單(?:年度|週年日)/) || doc.find(/「額外分紅保額」自第.保單週年日/) || doc.find(/本契約有效期間內且於第.保單年度\(含\)後,本公司根據分紅保險業務/) || doc.find(/(?:二、)?「?滿期紅利」?[:：][^。]{0,60}/); if (!m) return null;
  const x = doc.t.slice(m.a, m.a + 1500), has = [["身故", /身故(?:或喪葬費用)?紅利|被保險人(?:發生)?身故/], ["失能", /完全失能/], ["解約", /解約紅利|終止(?:本)?契約/], ["祝壽", /祝壽紅利|祝壽保險金|仍生存時/], ["滿期", /滿期紅利/]].filter(([, r]) => r.test(x)).map((v) => v[0]), y = startAt(m.m[0]);
  const l = has.includes("滿期") ? ["滿期"] : has; if (!l.length) return null; return { a: m.a, b: m.b, display: `${l.join("・")}${y && !has.includes("滿期") ? `；${y}` : ""}` };
}
function parRatio(doc, p, reg) {
  if (!PAR(doc, p)) return DIV(doc, p, reg, new RegExp(`分配予要保人之比例不得低於[^。(]{0,24}\\(目前為(${PCT})\\)`), (m) => ({ value: pct(m[1]), display: `≥ ${trim0(pct(m[1]))}%` }));
  const m = doc.find(new RegExp(`分配予要保人之比例不得低於[^。(]{0,24}\\(目前為(${PCT})\\)`)); if (m) return { a: m.a, b: m.b, value: pct(m.m[1]), display: `≥ ${trim0(pct(m.m[1]))}%` };
  const k = doc.find(new RegExp(`分配予要保人之比例(?:為|=|\\(目前為)(${PCT})`)); return k ? { a: k.a, b: k.b, value: pct(k.m[1]), display: `${trim0(pct(k.m[1]))}%` } : null;
}
function parScenario(doc, p) { return PAR(doc, p) ? at1(doc, /以最可能紅利情境為例,紅利分配利率為(\d+(?:\.\d+)?%)/, (m) => ({ display: `最可能 ${m[1]}` })) : null; }

/** 生存金每張的寫法都不同：人讀過條文後寫成一句，程式只確認那一段原文還在；條文改了就不填。[商品, 原文, 顯示, 起始, 比率, 細節] */
const SURVIVAL = [
  [["P681"], /於第一保單週年日起至「保險年齡」達一百零九歲\(含\)止[\s\S]{0,420}第六保單週年日\(含\)以後:「保險金額」的百分之一點二五/, "第 1 年起每年；第 6 年起保額 1.25%", null, null, [["第 1 年", "年繳標準保費 × 1.62%"], ["第 2 年", "年繳標準保費 × 2%"], ["第 3–5 年", "年繳標準保費 × 1.3%"], ["第 6 年起", "保額 × 1.25%，到 109 歲"]]],
  [["P795"], /於第一保單週年日起至「保險年齡」達一百零九歲\(含\)止[\s\S]{0,420}百分之二點一[\s\S]{0,200}第六保單週年日\(含\)以後:「保險金額」的百分之一點二五/, "第 1 年起每年；第 6 年起保額 1.25%", null, null, [["第 1 年", "年繳標準保費 × 2.1%"], ["第 2 年", "年繳標準保費 × 2%"], ["第 3–5 年", "年繳標準保費 × 1.3%"], ["第 6 年起", "保額 × 1.25%，到 109 歲"]]],
  [["P682"], /於第一保單週年日起至「保險年齡」達一百零九歲\(含\)止[\s\S]{0,420}6~「保險金額」的百分之一點二五/, "第 1 年起每年；2 年期第 6 年起保額 1.25%", null, null, []],
  [["P686"], /於第十保單年度屆滿時及其後每屆滿五保單年度時仍生存/, "滿 10 年起每 5 年，當年度保額 × 係數", null, null, []],
  [["P692", "P694", "P794"], /於要保人指定之特定保險年齡的前一保單年度屆滿時及其後每屆滿一保單年度時,按當年度保險金額給付生存保險金/, "指定年齡起每年，當年度保額", null, null, []],
  [["P699"], /於要保人指定之特定保險年齡的前一保單年度屆滿時及其後每屆滿一保單年度時,按當年度保險金額之80%給付生存保險金/, "指定年齡起每年，當年度保額 80%", null, null, []],
  [["P693"], /1年繳方式之標準體保險費費率之1\.96%[\s\S]{0,200}4~保險金額乘以1\.5%/, "第 1 年起每年；第 4 年起保額 1.5%", null, null, [["第 1 年", "年繳標準保費 × 1.96%"], ["第 2 年", "年繳標準保費 × 1%"], ["第 3 年", "年繳標準保費 × 1.45%"], ["第 4 年起", "保額 × 1.5%"]]],
  [["P701", "P702"], /於第六保單年度屆滿時及其後每屆滿一保單年度時,按當年度保險金額給付生存保險金/, "滿 6 年起每年，當年度保額", null, null, []],
  [["P703"], /總保險金額的5\.3%給付生存保險金[\s\S]{0,260}按要保人指定之特定保險年齡的前一保單年度屆滿時及其後每屆滿一保單年度時之當年度保險金額/, "每 3 年總保額 5.3%；指定年齡起每年當年度保額", null, null, [["指定年齡前", "3 年期滿 3 年、6 年期滿 6 年起，每 3 年給付總保額 × 5.3%"], ["指定年齡起", "每年給付當年度保額，到 98 歲前"]]],
  [["P704"], /保險費費率之2\.43%[\s\S]{0,80}3~保險金額乘以0\.77%/, "第 1 年起每年；第 3 年起保額 0.77%", null, null, [["第 1–2 年", "年繳標準保費 × 2.43% × 已過年度數"], ["第 3 年起", "保額 × 0.77%"]]],
  [["P711"], /第一保單年度:「表定年繳保險費」之百分之二點零八[\s\S]{0,60}第二保單年度起:「表定年繳保險費」之百分之零點七五/, "第 1 年起每年；第 2 年起年繳保費 0.75% × 繳費期間", null, null, [["第 1 年", "表定年繳保費 × 2.08%"], ["第 2 年起", "表定年繳保費 × 0.75% × 繳費期間"]]],
  [["P712"], /於第一保單週年日給付「生存保險金」[\s\S]{0,80}「表定年繳保險費」之百分之四/, "第 1 年一次，年繳保費 4%", null, null, []],
  [["P721"], /第一保單週年日1\.32%第二保單週年日1\.61%第三保單週年日至第五保單週年日1\.05%第六保單週年日及其以後1\.25%/, "第 1 年起每年；第 6 年起保額 1.25%", null, null, [["第 1 年", "保額 × 1.32%"], ["第 2 年", "保額 × 1.61%"], ["第 3–5 年", "保額 × 1.05%"], ["第 6 年起", "保額 × 1.25%，到 99 歲"]]],
  [["P740"], /於第一保單年度屆滿仍生存時,本公司給付第一次「生存還本保險金」/, "第 1 年起每年，保額 × 係數", "第 1 年起每年，至 98 歲", "保額 × 係數（附表三）", []],
  [["P744"], /生存保險金係數優沛起始日生存保險金係數30歲4\.2%40歲5\.4%50歲7\.2%55歲8\.4%60歲9\.6%65歲12\.0%70歲14\.4%86歲1\.2%/, "自選 30–86 歲起每年，保額 1.2–14.4%", "自選 30–86 歲起每年，至 99 歲", "1.2–14.4%（依起始年齡）", [["30 歲起", "4.2%"], ["40 歲起", "5.4%"], ["50 歲起", "7.2%"], ["55 歲起", "8.4%"], ["60 歲起", "9.6%"], ["65 歲起", "12.0%"], ["70 歲起", "14.4%"], ["86 歲起", "1.2%"]]],
  [["P745"], /「教育基金起始日」係指生存保險金給付方式為每年給付者的開始之日,以生存保險金給付年齡為十二歲、十八歲或二十四歲之保單週年日為限[\s\S]{0,80}「守護基金給付日」係指生存保險金給付方式為一次給付者的給付日,以生存保險金給付年齡為三十歲、四十歲、五十歲、六十歲、七十歲或七十五歲/, "12／18／24 歲起每年，或 30–75 歲一次", "12／18／24 歲起每年，或 30–75 歲一次", "係數（附表二、附表三）", [["教育基金", "12、18 或 24 歲起每年"], ["守護基金", "30、40、50、60、70 或 75 歲給付一次"]]],
  [["P758"], /繳費期間為2年期\(一\)第一保單週年日:表訂標準體年繳保險費率的1\.96%[\s\S]{0,260}第六保單週年日\(含\)以後:保險金額的1\.40%/, "第 1 年起每年；2 年期第 6 年起保額 1.4%", null, null, []],
  [["P764"], /每屆滿五年之保單週年日仍生存時[\s\S]{0,90}加總之值的0\.5%/, "每 5 年保額 0.5%", "滿 5 年起每 5 年，至 109 歲", "保額 0.5%", []],
  [["P775"], /每屆保單週年日仍生存者,本公司按下列計算方式所得金額給付生存保險金,最高給付至本契約之滿期日\(含\)止[\s\S]{0,60}百分之三點一/, "第 1 年起每年", "第 1 年起每年，至 110 歲", "前 5 年保費總和 3.1–3.3%；之後 1–1.7%", [["2 年期", "第 1–5 年 3.1%；第 6 年起 1%"], ["4 年期", "第 1–5 年 3.2%；第 6 年起 1.3%"], ["6 年期", "第 1–5 年 3.3%；第 6 年起 1.7%"]]],
];
const survivalOf = (k) => (doc, p) => {
  if (!doc || !["par", "savings"].includes(p._layer)) return null;
  const r = SURVIVAL.find((x) => x[0].includes(p.id)), m = r && doc.find(r[1]); if (m && r[k]) return { a: m.a, b: m.b, display: r[k], detail: k === 3 ? [] : r[5] };
  return !r && k === 2 && PAR(doc, p) && !/給付「?生存(?:還本)?保險金|生存保險金的給付/.test(doc.t) ? { absent: true, display: "未提供" } : null;
};

// ---------- 結果：用成本分析的比值算 ----------
/** 比值表用的利率：各家成本分析都印 1.75%，富邦 P704 印「i=1.72%」；沒印回 null，不算 */
const ratioRate = (t) => { const m = sq(t).normalize("NFKC").match(/1\.7[25]%/); return m ? parseFloat(m[0]) / 100 : null; };
const label = (x) => [x.term == null ? null : yr(x.term), x.label].filter(Boolean).join("・");
const FORMULA = (par, i) => ["算法", `（解約金＋已領生存金${par ? "＋可能紅利" : ""}）÷ 應繳保費，兩邊都加計 ${Math.round(i * 1e4) / 100}% 利息`];
function ratio(doc, p, reg) {
  if (!reg || p._layer === "mortgage" || !ratioRate(reg.cost)) return null;
  const l = costTables(reg.cost).map((x) => ({ ...x, at10: x.v[x.years.indexOf(10)] })).filter((x) => x.at10 > 0); if (!l.length) return null;
  // 同一種年期有好幾個方案（起領年齡）時寫區間
  const by = new Map(); for (const x of l) { const k = x.term == null ? x.label || "" : yr(x.term); by.set(k, [...(by.get(k) || []), x.at10]); }
  const ages = uniq(l.map((x) => x.age)), v = [...by].map(([k, xs]) => `${by.size > 1 || partly(reg, l) ? `${k} ` : ""}${range(xs)}`).join("／"), one = uniq(l.map((x) => x.at10));
  return { sec: 1, excerpt: `保險商品成本分析（${ages.length === 1 ? `${ages[0]} 歲男性` : "男性"}）\n${l.map((x) => `${label(x) || "比值"}：${x.years.map((y, i) => `第 ${y} 年 ${x.v[i] == null ? "—" : x.v[i] + "%"}`).join("、")}`).join("\n")}`, ...(one.length === 1 ? { value: one[0] } : {}), unit: "%",
    display: `${v}${ages.length === 1 && ages[0] !== 35 ? `（${ages[0]} 歲男）` : ""}`, detail: [...l.slice(0, 12).map((x) => [`${label(x) || "各年"}${x.age === 35 ? "" : `（${x.age} 歲男）`}`, x.years.map((y, i) => `第 ${y} 年 ${x.v[i] == null ? "—" : `${trim0(x.v[i])}%`}`).join("、")]), FORMULA(p._layer === "par", ratioRate(reg.cost))] };
}
/** 成本分析只印一種繳費年期、這張商品有好幾種時（國泰 P683 只印 2 年期）：值前面要寫是哪一種 */
const partly = (reg, l) => uniq(l.map((x) => x.term)).length === 1 && l[0].term != null && uniq(reg.cv.map((r) => r.pay_period)).length > 1;
/** 應繳保費加計利息後的倍數：S(m) ÷ 已繳期數 */
const grow = (m, n, I) => { const k = Math.min(m, n || 1); let s = 0; for (let t = 1; t <= k; t++) s += (1 + I) ** (m - t + 1); return s / k; };
/** 有領現金的（生存金、現金紅利）：要連利息都回本才算，保守一點。have：讀到的欄位，par_dividend_option 有值代表分紅保單 */
export const paysCash = (p, have) => SURVIVAL.some((x) => x[0].includes(p.id)) || (!!have.par_dividend_option && !/增/.test(have.par_dividend_option.display || ""));
/** 第幾年拿回本：只用表上印的年度，換回不加計利息的金額；取位誤差 ±0.5 或 ±0.005 個百分點，落在中間的不判定 */
export function paybackOf(x, cash, dec, I) {
  if (x.term == null) return null; let lo = 0, hi = null;
  x.years.forEach((y, i) => { const r = x.v[i]; if (r == null) return; const k = grow(y, x.term, I), up = ((r + dec) / 100) * k, dn = ((r - dec) / 100) * (cash ? 1 : k); if (up < 1 && hi == null) lo = y; if (dn >= 1 && hi == null) hi = y; });
  return hi ? (!lo ? `第 ${hi} 年內` : lo + 1 >= hi ? `第 ${hi} 年` : `第 ${lo + 1}–${hi} 年`) : lo === 20 ? "20 年內未回本" : lo ? `第 ${lo} 年仍未回本` : null;
}
const withTerm = (p, reg, l) => l.map((x) => (x.term == null && uniq(reg.cv.map((r) => r.pay_period)).length === 1 ? { ...x, term: /躉繳|1年以下/.test(reg.cv[0].pay_period) ? 0 : parseInt(reg.cv[0].pay_period) } : x));
function payback(doc, p, reg) {
  if (!reg || !["par", "savings"].includes(p._layer) || !ratioRate(reg.cost)) return null;
  const l = withTerm(p, reg, costTables(reg.cost)); if (!l.length || l.some((x) => x.term == null)) return null;
  const cash = paysCash(p, { par_dividend_option: p._layer === "par" ? parOption(doc, p) || {} : null });
  const by = new Map(); for (const x of l) { const v = paybackOf(x, cash, x.v.some((n) => n % 1) ? 0.005 : 0.5, ratioRate(reg.cost)); by.set(yr(x.term), uniq([...(by.get(yr(x.term)) || []), v])); }
  if ([...by.values()].some((v) => v.length > 1 || !v[0])) return null;
  const e = [...by].map(([k, v]) => [k, v[0]]), same = uniq(e.map((x) => x[1])).length === 1, r = ratio(doc, p, reg);
  return { sec: 1, excerpt: r ? r.excerpt : "保險商品成本分析", display: same && !partly(reg, l) ? e[0][1] : e.map((x) => x.join(" ")).join("／"), detail: [["算法", `${p._layer === "par" ? "含可能紅利，不是保證；" : ""}只看成本分析表印出來的年度，換回不加計利息的金額`], ...(r ? r.detail.slice(0, -1) : [])] };
}
function lossY1(doc, p, reg) {
  if (!reg || !["par", "savings"].includes(p._layer) || !ratioRate(reg.cost)) return null;
  const l = costTables(reg.cost).filter((x) => x.years[0] === 1 && x.v[0] != null && !x.label); if (!l.length) return null;
  const e = l.map((x) => [label(x), Math.round((100 - x.v[0] * (1 + ratioRate(reg.cost))) * 10) / 10]), whole = l.every((x) => x.v.every((n) => n % 1 === 0)), f = (n) => (whole ? `${Math.round(n)}%` : `${n.toFixed(1)}%`);
  return { sec: 1, excerpt: ratio(doc, p, reg).excerpt, ...(e.length === 1 ? { value: e[0][1] } : {}), unit: "%", display: e.length === 1 && !partly(reg, l) ? f(e[0][1]) : e.map((x) => `${x[0]} ${f(x[1])}`).join("／"), formula: l.map((x, i) => `${e.length > 1 ? `${e[i][0]}：` : ""}1 − 第 1 年比值 ${trim0(x.v[0])}% × ${1 + ratioRate(reg.cost)} ＝ ${f(e[i][1])}`).join("；") };
}

// ---------- 房貸壽險 ----------
const MORT = (doc, p) => doc && p._layer === "mortgage";
function saPattern(doc, p) {
  if (!MORT(doc, p)) return null;
  return at1(doc, /「投保類型」係指要保人於投保時可選擇之類型,分為平準型、(遞減A型(?:[、及]遞減[BC]型)+)/, (m) => ({ display: `平準・遞減 ${uniq(m[1].match(/[ABC]/g)).join("／")}` })) || at1(doc, /一、平準型:係指[^。]*。二、遞減型:係指/, () => ({ display: "平準・遞減" }));
}
/** 遞減方式：附表註明的攤還利率；「自第四保單年度起」是前三年不遞減 */
function decreaseRule(doc, p) {
  if (!MORT(doc, p)) return null; const l = doc.all(/註:(自第四保單年度起,)?各保單年度之?(?:當年度)?保險金額比[率例],採年利率(\d\.\d)%,以本息每年平均攤還餘額方式計算/g);
  if (!l.length) return /遞減/.test(doc.t) ? null : { absent: true, display: "未提供" };
  const kind = (h) => { const x = doc.t.slice(Math.max(0, h.a - 9000), h.a), k = [...x.matchAll(/(?:遞減)?([ABC])型(?=期間|\()/g)].pop(), pay = [...x.matchAll(/[ABC]型\((躉繳|分期繳)適用\)/g)].pop(); return [k ? `${k[1]} 型` : "遞減型", pay ? pay[1] : ""]; };
  const rows = l.map((h) => { const [k, pay] = kind(h); return [`${k}${pay ? `・${pay}` : ""}`, `${h.m[1] ? "第 4 年起，" : ""}年利率 ${h.m[2]}% 本息攤還餘額`]; }), rates = uniq(l.map((h) => +h.m[2]));
  return { a: l[0].a, b: l[0].b, display: `年利率 ${rates.map((x) => `${x}%`).join("／")} 本息攤還`, detail: rows.length > 1 ? rows : [] };
}
function decreasingFloor(doc, p) {
  if (!MORT(doc, p)) return null;
  return at1(doc, /遞減(?:A型、遞減B)?型:按其身故當時之「當年度保險金額」與「保險費總和」二者較大之值給付/, () => ({ display: "不低於已繳保費" })) || at1(doc, /本公司按「當年度保險金額」與「所繳保險費」二者較大之值給付「身故保險金」/, () => ({ display: "不低於已繳保費" })) || (/遞減/.test(doc.t) ? null : { absent: true, display: "未提供" });
}
function mortgageCoverage(doc, p) {
  if (!MORT(doc, p)) return null;
  return at1(doc, /給付項目:(重大燒燙傷保險金、一般意外傷害身故保險金)[^▪本]*傷害失能安養保險金/, () => ({ display: "意外身故・重大燒燙傷・失能安養", detail: [["意外身故", "一般、特定、海外意外傷害身故"], ["其他", "重大燒燙傷、傷害失能安養"]] }))
    || at1(doc, /給付項目:身故保險金或喪葬費用保險金、完全失能保險金|被保險人於本契約有效期間內身故或致成完全失能/, () => ({ display: "身故・完全失能" }));
}
function surrenderValue(doc, p) {
  if (!MORT(doc, p)) return null;
  return at1(doc, /償付解約金。[^。]*。本(?:契約|附約)歷年解約金額例表[^。]*。/, () => ({ display: "有" })) || at1(doc, /本公司應從當期已繳保險費扣除按日數比例計算已經過期間之保險費後,將其未滿期保險費退還要保人/, () => ({ display: "退未滿期保費" }));
}
const riders = (doc, p) => MORT(doc, p) ? at1(doc, /保險附約\(以下簡稱本附約\)依主保險契約\(以下簡稱主契約\)要保人之申請/, () => ({ display: "本身是附約" })) : null;
const maxEndAge = (doc, p) => MORT(doc, p) ? at1(doc, new RegExp(`最高續保保險年齡為${AGE}歲`), (m) => ({ value: age(m[1]), display: `續保至 ${age(m[1])} 歲` })) : null;
const beneficiary = (doc, p) => MORT(doc, p) ? at1(doc, /受益人的指定及變更(?:第[零一二三四五六七八九十]+條)?「(?:完全失能|重大燒燙傷)保險金」[^。]{0,60}為被保險人本人[^。]*。/, () => ({ display: "身故由要保人指定；失能為本人" })) : null;

// ---------- 利變年金 ----------
const ANN = (doc, p) => doc && p._layer === "annuity", va = (p) => ({ ...p, sub: "變額年金" });   // 條文和變額年金同一套寫法，借用 fields_terms.mjs 的規則
const annuityOf = (f) => (doc, p) => (ANN(doc, p) ? f(doc, va(p)) : null);
const annuityAge = (doc, p) => ANN(doc, p) ? at1(doc, new RegExp(`做為年金給付開始日,但不得超過保險年齡達${AGE}歲之保單週年日;要保人不做給付開始日的選擇時,本公司以被保險人保險年齡達${AGE}歲`), (m) => ({ value: age(m[1]), display: `≤ ${age(m[1])} 歲，預設 ${age(m[2])}` })) : null;
const annuityFront = (doc, p) => ANN(doc, p) ? at1(doc, /附加費用率(\d+(?:\.\d+)?)%註:附加費用=已繳保險費×附加費用率/, (m) => ({ value: +m[1], display: `${m[1]}%` })) : null;
const annuityCap = (doc, p) => ANN(doc, p) ? at1(doc, /年金金額若低於新[臺台]幣五千元時,本公司改依年金保單價值準備金於年金給付開始日一次給付/, () => ({ display: "每期 ≥ NT$5,000", detail: [["低於下限", "改一次給付"]] })) : null;
const annuityMax = (doc, p) => ANN(doc, p) ? at1(doc, new RegExp(`給付依第[^。]{1,4}條計算所得之分期年金金額予被保險人,至其身故或保險年齡屆滿${AGE}歲為止`), (m) => ({ value: age(m[1]), display: `${age(m[1])} 歲` })) : null;
const annuityWithdraw = (doc, p) => ANN(doc, p) ? at1(doc, new RegExp(`每次減少之年金保單價值準備金不得低於新[臺台]幣(${CN}千)元且減額後的年金保單價值準備金不得低於新[臺台]幣(${CN}千)元`), (m) => ({ display: "同解約費率", detail: [["每次減少", `≥ NT$${num(m[1]).toLocaleString("en-US")}`], ["減少後保價金", `≥ NT$${num(m[2]).toLocaleString("en-US")}`]] })) : null;

export const TRAD = {
  pay_term: payTerm, coverage_end: coverageEnd, launch, code, death_calc: deathCalc, maturity_benefit: maturity, predetermined_rate: predetermined, loading_rate: loadingRate, bonus_basis: bonusBasis, dividend_option: dividendOption,
  loan_ratio: loanRatio, reduced_paidup: reducedPaidup, fx_handling: fxHandling, installment_option: installment, extra_benefits: extraBenefits, discount,
  par_style: parStyle, par_dividend_option: parOption, par_bonus_start: parStart, par_terminal_bonus: parTerminal, par_distribution_ratio: parRatio, par_scenario_rates: parScenario,
  sa_pattern: saPattern, decrease_rule: decreaseRule, decreasing_floor: decreasingFloor, coverage: mortgageCoverage, surrender_value: surrenderValue, riders, max_end_age: maxEndAge, beneficiary,
  front_fee: annuityFront, surrender_schedule: annuityOf(surrenderFee), annuity_min_accum: annuityOf(T.annuityMinAccum), annuity_age: annuityAge, annuity_guarantee: annuityOf(T.annuityGuarantee), annuity_cap: annuityCap, annuity_max_age: annuityMax, withdrawal: annuityWithdraw,
  survival_benefit: survivalOf(2), survival_start: survivalOf(3), survival_rate: survivalOf(4),
  cv_ratio: (d, p, r) => (p._layer === "par" ? null : ratio(d, p, r)), par_surrender_ratio: (d, p, r) => (p._layer === "par" ? ratio(d, p, r) : null), payback_year: payback, loss_y1: lossY1,
};
