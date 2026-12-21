/* api/_agent/verify.js — 程式查證（F50 的查證部分，R13）：
 *   - 答案裡每個出處編號 [N500]、[P101]、[G100]、[M-rates]、[K12] 都要出現在這次工具結果的 refs 裡；
 *   - 每個數字都要出現在這次的工具結果（或原文段落）裡；
 *   - 有數字的句子要有出處編號。
 * 不過的句子標出來並說明原因，不刪掉（畫面標黃）。個位數的整數（條列序號、少量的數量）不檢查，但百分比（例如 4%）一律檢查（工程預設）。 */
const REF = /\[([A-Z]{1,2}-?[A-Za-z0-9_]+)\]/g;
const FW = (s) => String(s).replace(/[０-９．％，]/g, (c) => "0123456789.%,"["０１２３４５６７８９．％，".indexOf(c)]);
const norm = (s) => FW(s).replace(/(\d),(?=\d{3})/g, "$1");
// 條款常用國字寫數字（「八十%」「百分之一點五」「一百一十歲」「一一○歲」：○ 是圓圈符號）：查證時另外換成阿拉伯數字再比（2026-12-18 DeepSeek 實測：答「80%」被誤判找不到）
const CD = { 零: 0, 〇: 0, "○": 0, "Ｏ": 0, 一: 1, 二: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 }, CU = { 十: 10, 百: 100, 千: 1000 };
export function cnNum(t) {
  const [i, d] = String(t).split("點"); let total = 0, sec = 0, n = null;
  for (const c of i) { if (c === "萬") { total += (sec + (n || 0)) * 10000; sec = 0; n = null; } else if (c in CU) { sec += (n === null ? 1 : n) * CU[c]; n = null; } else if (c in CD) n = (n || 0) * 10 + CD[c]; }   // 「一二〇」這種逐字寫的也算
  const v = total + sec + (n || 0); return d ? `${v}.${[...d].map((c) => CD[c] ?? "").join("")}` : String(v);
}
const cnText = (s) => String(s).replace(/百分之([零〇○Ｏ一二兩三四五六七八九十百千點]+)/g, (_, x) => cnNum(x) + "%").replace(/[零〇○Ｏ一二兩三四五六七八九十百千萬]+(?:點[零〇○一二三四五六七八九]+)?/g, (x) => (/^[十百千萬]$/.test(x) ? x : cnNum(x)));

export function sentences(answer) {
  return String(answer || "").split(/(?<=[。！？!?])|\n+/).map((s) => s.trim()).filter((s) => s && /[\p{L}\d]/u.test(s) && !/^#{1,6}\s/.test(s)); // Markdown 標題不查
}

export function numbersIn(s) {
  const t = norm(s).replace(REF, " ").replace(/^\s*(?:[-*・]|\d+[.、)])\s*/, ""); // 拿掉出處編號與條列序號
  return (t.match(/\d+(?:\.\d+)?%?/g) || []).filter((n) => !/^\d$/.test(n)).map((n) => n.replace(/%$/, "")); // 個位數整數只有接 % 時才檢查
}

/** answer：最終答案文字；refs：這次工具結果的編號集合；evidence：這次工具結果的全文（JSON 字串接起來）。 */
export function verify(answer, refs, evidence) {
  const known = new Set(refs), ev = norm(evidence || "") + "\n" + norm(cnText(evidence || ""));
  const flagged = [];
  let nNum = 0, nNumOk = 0, nRef = 0, nRefOk = 0;
  for (const s of sentences(answer)) {
    const problems = [];
    const cited = [...s.matchAll(REF)].map((m) => m[1]);
    for (const r of cited) { nRef++; if (known.has(r)) nRefOk++; else problems.push(`出處編號 ${r} 不在這次查到的資料裡`); }
    const nums = numbersIn(s);
    for (const n of nums) {
      nNum++;
      const forms = new Set([n, n.replace(/\.0+$/, ""), n.includes(".") ? n.replace(/0+$/, "") : n]);
      if ([...forms].some((f) => f && ev.includes(f))) nNumOk++; else problems.push(`數字 ${n} 在這次的工具結果裡找不到`);
    }
    if (nums.length && !cited.length) problems.push("有數字但沒有出處編號");
    if (problems.length) flagged.push({ sentence: s, problems });
  }
  return { ok: flagged.length === 0, numbers: nNum, numbers_ok: nNumOk, refs: nRef, refs_ok: nRefOk, flagged };
}

/** 小助手的出處（2026-12-18）：答案裡每一句引用的商品 [P…]，在這次讀過的條款、說明書段落（search_docs、read_doc）裡找跟那一句最像的一段 → [{ id, doc, page }]（依答案順序，最多 6 個）。
 *  passages：[{ id, doc:"clause"|"prospectus", page, text }]。跟那一句沒有相近的字（引用的是比較表、費用試算）就不列：列了會打開不相干的那一頁。 */
export function sourcesOf(answer, passages) {
  if (!passages || !passages.length) return [];
  const bi = (s) => { const t = String(s).replace(REF, " ").replace(/[^\p{Script=Han}\d.%]/gu, ""), g = new Set(); for (let i = 0; i + 2 <= t.length; i++) g.add(t.slice(i, i + 2)); return g; };
  const parts = []; for (const p of String(answer || "").split(/(?<=[。！？!?\n])/)) { const lead = parts.length ? (p.match(/^\s*(?:\[[^\]]+\]\s*)+/) || [""])[0] : ""; if (lead) parts[parts.length - 1] += lead; const rest = p.slice(lead.length); if (rest.replace(REF, "").trim()) parts.push(rest); }   // 句號後面才寫的 [P485] 算前一句的
  const out = [], seen = new Set();
  for (const s of parts) {
    const ids = [...new Set([...s.matchAll(/\[(P\d+)\]/g)].map((m) => m[1]))]; if (!ids.length) continue;
    const g = bi(s);
    for (const id of ids) {
      let best = null, top = 0;
      for (const p of passages) { if (p.id !== id || !p.text) continue; const pg = bi(p.text); let n = 0; for (const x of g) if (pg.has(x)) n++; if (n > top) { top = n; best = p; } }
      if (!best || top < 6) continue;
      const k = `${id}|${best.doc}|${best.page}`; if (!seen.has(k)) { seen.add(k); out.push({ id, doc: best.doc, page: best.page }); }
    }
  }
  return out.slice(0, 6);
}

/** 小助手回答的底線（2026-12-19）：結論句（第一句）整句、其他句子裡引用的數字，各配到原文的那一小段 → [{ text, id, doc, page, quote, want }]。
 *  text 是畫面上（拿掉 [P…] 之後）要畫底線的字；quote 是條款那一段（前端在 PDF 那一頁找這段字），want 是那段裡要用螢光筆畫的數字（原文的寫法，例如「五十%」）。
 *  passages 同 sourcesOf。配不到原文的不畫：不能讓人點了跳到不相干的地方。
 *  names：{ 商品編號: 專名 }（「真鑫富」），可省略。一句引用好幾張時，數字配「它前面最近提到的那一張」（2026-12-21：「真鑫富 2%…；真吉富 1%… [P785][P787]」的 1% 原本配到真鑫富的條款）。 */
const UNIT = "(?:%|％|歲|保單週年日|保單年度|週年|年|次|元|萬元|萬|倍|日|天|個月)";
const tokRe = () => new RegExp(`\\d[\\d,]*(?:\\.\\d+)?\\s*${UNIT}?`, "g");
const rawRe = /\d[\d,]*(?:\.\d+)?|[零〇○Ｏ一二兩三四五六七八九十百千萬]+(?:點[零〇○一二三四五六七八九]+)?/g;
const numOf = (t) => { const m = String(t).match(/\d[\d,]*(?:\.\d+)?/); return m ? String(+m[0].replace(/,/g, "")) : null; };
const rawNum = (t) => (/\d/.test(t) ? String(+t.replace(/,/g, "")) : String(+cnNum(t)));
export function marksOf(answer, passages, names = {}) {
  if (!passages || !passages.length) return [];
  const strip = (s) => s.replace(/\s*\[[A-Z]{1,2}-?[A-Za-z0-9_-]+\]/g, "").trim();
  const bi = (s) => { const t = String(s).replace(REF, " ").replace(/[^\p{Script=Han}\d.%]/gu, ""), g = new Set(); for (let i = 0; i + 2 <= t.length; i++) g.add(t.slice(i, i + 2)); return g; };
  const over = (a, b) => { let n = 0; for (const x of a) if (b.has(x)) n++; return n; };
  const parts = []; for (const p of String(answer || "").split(/(?<=[。！？!?\n])/)) { const lead = parts.length ? (p.match(/^\s*(?:\[[^\]]+\]\s*)+/) || [""])[0] : ""; if (lead) parts[parts.length - 1] += lead; const rest = p.slice(lead.length); if (rest.replace(REF, "").trim()) parts.push(rest); }
  const cited = [...new Set([...String(answer).matchAll(/\[(P\d+)\]/g)].map((m) => m[1]))];
  // 一段原文切成句子（條款一句一句、表格一列一列）；太短的接下一句，PDF 裡才找得到
  const segs = (t) => { const out = []; for (const x of String(t).split(/(?<=[。；;])|\n/)) { const y = x.trim(); if (!y) continue; if (out.length && out[out.length - 1].length < 14) out[out.length - 1] += y; else out.push(y); } return out; };
  // 原文裡同一個數字、而且單位一樣（「5 年」不配「5%」，「3%」不配「三、」）→ 原文的寫法（給螢光筆找字）
  const unitOf = (t) => (String(t).match(/(%|％|保單週年日|保單年度|週年|年|次|萬元|元|萬|倍|日|天|個月|歲)$/) || [])[1] || "";
  const UNIT_AFTER = { "%": /^\s*[%％]/, "％": /^\s*[%％]/, 年: /^\s*(?:個)?(?:保單)?(?:年|週年|年度)/, 保單年度: /^\s*(?:個)?(?:保單)?年度/, 週年: /^\s*(?:保單)?週年/, 保單週年日: /^\s*(?:保單)?週年/, 元: /^\s*(?:元|萬)/, 萬元: /^\s*萬/, 萬: /^\s*萬/, 日: /^\s*[日天]/, 天: /^\s*[日天]/ };
  const want = (seg, tok) => { const n = numOf(tok), u = unitOf(tok), re = u ? UNIT_AFTER[u] || new RegExp(`^\\s*${u}`) : /^(?![\d.])/;
    for (const m of seg.matchAll(rawRe)) { if (rawNum(m[0]) !== n) continue; const rest = seg.slice(m.index + m[0].length), pct = (u === "%" || u === "％") && /百分之$/.test(seg.slice(0, m.index));
      if (!pct && !re.test(rest)) continue; const after = rest.match(/^\s*[%％]/); return m[0] + (after ? after[0].trim() : ""); }
    return null; };
  const out = [];
  parts.forEach((s, k) => {
    const ids = [...new Set([...s.matchAll(/\[(P\d+)\]/g)].map((m) => m[1]))], pool = passages.filter((p) => p.text && (ids.length ? ids.includes(p.id) : !cited.length || cited.includes(p.id)));   // 這句沒寫出處：用整個回答引用過的段落（都沒寫就用查到的全部），配不到夠像的那一句就不畫
    if (!pool.length) return;
    // 數字（拿掉 [P…] 但保留位置）；每個數字記下它後面緊接的出處，配原文時先找那一張；「第 3 年」這種年度序號不算（不畫底線）
    const blank = s.replace(/\[[A-Z]{1,2}-?[A-Za-z0-9_-]+\]/g, (m) => " ".repeat(m.length)), refAt = [...s.matchAll(/\[(P\d+)\]/g)].map((m) => [m.index, m[1]]);
    // 這個數字前面最近提到的商品（這句引用的商品裡，專名至少 2 個字、只有一張叫這個名字）；沒提到就用數字後面緊接的出處
    const said = (at) => { let best = null, pos = -1; const here = [...new Set(refAt.map(([, x]) => x))]; for (const id of here) { const c = names[id]; if (!c || c.length < 2 || here.filter((x) => names[x] === c).length > 1) continue; const i = blank.lastIndexOf(c, at); if (i > pos) { pos = i; best = id; } } return best; };
    const g = bi(s), found = [...blank.matchAll(tokRe())].map((m) => ({ at: m.index, t: m[0].trim(), named: !!said(m.index), id: said(m.index) || (refAt.find(([i]) => i > m.index) || [])[1], tight: refAt.some(([i]) => i >= m.index + m[0].length && i <= m.index + m[0].length + 2), near: blank.slice(0, m.index).replace(/\s+/g, "").slice(-14) + blank.slice(m.index).replace(/\s+/g, "").slice(0, m[0].replace(/\s+/g, "").length + 14), ord: /第\s*$/.test(blank.slice(0, m.index)) && /^\d+\s*(?:保單)?年度?$/.test(m[0].trim()) })).filter(({ t, ord }) => !ord && (numOf(t) && (!/^\d$/.test(numOf(t)) || /\D$/.test(t))) || /[%％]/.test(t)), toks = found.map((x) => x.t);
    // 每一段原文的每一句打分：跟這句話相近的字越多越好，有這句話的數字再加分
    let best = null, top = 0;
    const unitToks = toks.filter((t) => /\D$/.test(t));   // 打分只算有單位的數字：「投保年齡 20–50 歲」的 20 不能配到「保證期間 20 年」
    for (const p of pool) for (const seg of segs(p.text)) { const n = unitToks.filter((t) => want(seg, t)).length, sc = over(g, bi(seg)) + 6 * n; if (sc > top) { top = sc; best = { p, seg }; } }
    if (!best || top < 6) return;
    const text = strip(s).replace(/[。！？!?]$/, "");
    // 結論句是「A 跟 B 差在…：數字、數字…」這種長句（2026-12-21 使用者要結論與數據都有底線）：冒號前畫成結論，冒號後的數字照其他句子一個一個畫
    const colon = k === 0 ? blank.search(/[：:]/) : -1, head = colon > 0 ? strip(s.slice(0, colon)) : "", tail = head.length >= 6 ? found.filter((x) => x.at > colon) : [];
    if (k === 0) { const w = tail.length ? head : text, n = toks.map((t) => want(best.seg, t)).find(Boolean); out.push({ text: w, id: best.p.id, doc: best.p.doc, page: best.p.page, quote: best.seg, want: n || w, ...(best.p.hl ? { hl: best.p.hl } : {}) }); if (!tail.length) return; }   // 沒有數字：用這句話找原文裡一樣的詞（PEN.words），再擴成整句
    // 其他句子：只畫數字，每個數字配它自己那一句原文
    // 數字前後各 14 個字（拿掉出處與空白後）跟原文那一句要有兩個以上相同的詞（只算中文字）：「保費費用 3%」不能配到解約費用表裡的 3%
    const han = (x) => { const t = String(x).replace(/[^\p{Script=Han}]/gu, ""), o = new Set(); for (let i = 0; i + 2 <= t.length; i++) o.add(t.slice(i, i + 2)); return o; };
    for (const { t, id, near, tight, named } of k === 0 ? tail : found) {
      const own = pool.filter((p) => p.id === id);
      let hit = null; for (const p of own.length ? own : pool) { for (const seg of segs(p.text)) { const w = want(seg, t); if (w) { const sc = over(han(near), han(seg)); if (!hit || sc > hit.sc) hit = { p, seg, w, sc }; } } }
      if (hit && hit.sc >= ((tight || named) && own.length ? 1 : 2)) out.push({ text: t, id: hit.p.id, doc: hit.p.doc, page: hit.p.page, quote: hit.seg, want: hit.w, ...(hit.p.hl ? { hl: hit.p.hl } : {}) });
    }
  });
  return out.slice(0, 20);
}
