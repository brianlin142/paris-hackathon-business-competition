/* api/_agent/verify.js — 程式查證（F50 的查證部分，R13）：
 *   - 答案裡每個出處編號 [N500]、[P101]、[G100]、[M-rates]、[K12] 都要出現在這次工具結果的 refs 裡；
 *   - 每個數字都要出現在這次的工具結果（或原文段落）裡；
 *   - 有數字的句子要有出處編號。
 * 不過的句子標出來並說明原因，不刪掉（畫面標黃）。個位數的整數（條列序號、少量的數量）不檢查，但百分比（例如 4%）一律檢查（工程預設）。 */
const REF = /\[([A-Z]{1,2}-?[A-Za-z0-9_]+)\]/g;
const FW = (s) => String(s).replace(/[０-９．％，]/g, (c) => "0123456789.%,"["０１２３４５６７８９．％，".indexOf(c)]);
const norm = (s) => FW(s).replace(/(\d),(?=\d{3})/g, "$1");

export function sentences(answer) {
  return String(answer || "").split(/(?<=[。！？!?])|\n+/).map((s) => s.trim()).filter((s) => s && /[\p{L}\d]/u.test(s) && !/^#{1,6}\s/.test(s)); // Markdown 標題不查
}

export function numbersIn(s) {
  const t = norm(s).replace(REF, " ").replace(/^\s*(?:[-*・]|\d+[.、)])\s*/, ""); // 拿掉出處編號與條列序號
  return (t.match(/\d+(?:\.\d+)?%?/g) || []).filter((n) => !/^\d$/.test(n)).map((n) => n.replace(/%$/, "")); // 個位數整數只有接 % 時才檢查
}

/** answer：最終答案文字；refs：這次工具結果的編號集合；evidence：這次工具結果的全文（JSON 字串接起來）。 */
export function verify(answer, refs, evidence) {
  const known = new Set(refs), ev = norm(evidence || "");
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
