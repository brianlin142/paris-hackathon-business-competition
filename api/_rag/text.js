/* api/_rag/text.js — 文件檢索的文字處理：建索引（tools/build_rag.mjs）與查詢（api/_rag/search.js）共用同一套，兩邊切出來的詞才會一樣。 */
import { FROM, TO } from "./s2t.js";

const S2T = new Map([...FROM].map((c, i) => [c, TO[i]]));
export const toTrad = (s) => { let o = ""; for (const c of s) o += S2T.get(c) || c; return o; };
export const norm = (s) => String(s == null ? "" : s).normalize("NFKC");
export const squash = (s) => norm(s).replace(/\s+/g, "");

const RUN = /[一-鿿〇]+|[a-z]+[a-z0-9]*|\d+(?:[.,]\d+)*%?/g;
/** 一段文字 → 詞：中文切成兩個字一組（不用斷詞字典，專有名詞也不會切錯），英文與數字整個當一個詞。空白先拿掉，PDF 換行切開的詞才接得起來。 */
export function tokens(s) {
  const out = [], t = norm(s).toLowerCase().replace(/([㐀-鿿])\s+(?=[㐀-鿿])/g, "$1");
  for (const [w] of t.matchAll(RUN)) {
    if (w.charCodeAt(0) < 0x3007) out.push(w.replace(/,/g, ""));
    else if (w.length === 1) out.push(w);
    else for (let i = 0; i < w.length - 1; i++) out.push(w.slice(i, i + 2));
  }
  return out;
}
