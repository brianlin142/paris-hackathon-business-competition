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
