/* api/_agent/data.js — agent 的結構化工具讀的網站資料：real-data.js（window.REAL_DATA）。
 * 第一次用到時讀檔並快取；Vercel 上要在 vercel.json 的 includeFiles 帶上 real-data.js。測試可用 setSite() 換成假資料。 */
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
let _site = null;
export function site() {
  if (!_site) {
    const t = readFileSync(resolve(ROOT, "real-data.js"), "utf8");
    _site = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1));
  }
  return _site;
}
export const setSite = (s) => { _site = s; };
export const LINES = { inv: "投資型", par: "分紅", mort: "房貸壽險", usd: "美元利變／年金" };
