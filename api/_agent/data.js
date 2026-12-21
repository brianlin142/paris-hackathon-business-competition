/* api/_agent/data.js — agent 的結構化工具讀的網站資料：real-data.js（window.REAL_DATA）。
 * 第一次用到時讀檔並快取；Vercel 上要在 vercel.json 的 includeFiles 帶上 real-data.js。測試可用 setSite() 換成假資料。 */
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import "../../data/prospectus/first-approved.js";   // 備查日（觀測站的首次送審日期），data-fixes 要用（F117、F142）
import "../../data/market/bank-shelf.js";   // 另外六家銀行的架上清單，data-fixes 併進 shelf、補商品的上架銀行（F148）
import "../../js/data-fixes.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
let _site = null;
export function site() {
  if (!_site) {
    const t = readFileSync(resolve(ROOT, "real-data.js"), "utf8");
    _site = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1));
    globalThis.DATA_FIXES.apply(_site);   // 爬蟲抽錯的值，跟網頁同一份更正（F73）
  }
  return _site;
}
export const setSite = (s) => { _site = s; };
// 條款與說明書的頁碼、逐年解約費率（F68）、文件抓到的各欄位值（F76）、每張保單可以連結的標的（F110）：比較表工具傳給共用核心，跟網頁同一份數字；檔案不在就當沒有
let _docs = null;
const readJSON = (rel) => { try { return JSON.parse(readFileSync(resolve(ROOT, rel), "utf8")); } catch { return null; } };
export function docs() {
  if (!_docs) _docs = { clauses: readJSON("data/clauses/clauses.json"), prospectus: readJSON("data/prospectus/prospectus.json"), fields: readJSON("data/compare-fields.json"), registry: readJSON("data/prospectus/insinfo-links.json"), registryPdf: readJSON("data/clauses/insinfo.json"), funds: readJSON("data/fund-links.json"), managed: readJSON("data/market/managed-accounts.json"), tii: readJSON("data/tii/tii-status.json") };   // tii：保發中心銷售狀態與核備文號（F158）
  return _docs;
}
// 比較表每一格的條款原文與螢光筆位置（同 js/api.js 的 compareQuotes：compare-quotes.json 優先，沒有的欄位用 clauses/quotes.json，舊 key 對到新 key）
let _quotes = null;
const QUOTE_KEY = { pay: "pay_term", distribution: "payout" };
export function quotes() {
  if (_quotes) return _quotes;
  const q = readJSON("data/clauses/quotes.json") || {}, x = readJSON("data/compare-quotes.json") || {}, out = {};
  for (const [id, o] of Object.entries(q)) out[id] = Object.assign({}, o, ...Object.entries(QUOTE_KEY).filter(([k]) => o && o[k]).map(([k, n]) => ({ [n]: o[k] })));
  for (const [id, o] of Object.entries(x)) out[id] = Object.assign({}, out[id], o);
  return (_quotes = out);
}
// 市場資料（F145–）：data/market/*.json（scripts/fetch_market_stats.py 等產生）。檔案不在就回 null
const _market = {};
export const market = (name) => (name in _market ? _market[name] : (_market[name] = readJSON("data/market/" + name + ".json")));
export const setMarket = (name, v) => { _market[name] = v; };
export const LINES = { inv: "投資型", par: "分紅", mort: "房貸壽險", usd: "利變壽險／年金" };   // 2026-12-20 由「美元利變／年金」改名
