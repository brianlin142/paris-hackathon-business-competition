/* tools/web_pdf.mjs — 商品 DM、官網上的 PDF 在網站裡的檢視器開：列出哪些網址是 PDF、算好螢光筆位置（F121）
 *
 *   node tools/web_pdf.mjs                 下載還沒有的 PDF（同一網站間隔 2 秒），再全部重算螢光筆
 *   node tools/web_pdf.mjs --offline       不連網，只用 data/web-pdf/ 已有的檔
 *   node tools/web_pdf.mjs --from <資料夾>  先從資料夾找已下載的檔（檔名是網址 sha1 的前 12 碼加 .bin）
 *
 * 輸入：data/compare-fields.json 裡 doc "web" 的格子（F93：tools/web_facts.mjs 從 data/web-facts.json 合併進去的 DM、官網值）。
 * 網址回來的內容是 PDF（開頭 %PDF）的才列；官網網頁、宣告利率頁不是 PDF，照舊另開分頁。
 * 擋 Vercel 的網站（台灣人壽、富邦，跟 api/pdf.js 的 BLOCKED 一樣）不列：正式網站轉送不了，照舊另開分頁。
 * 輸出：data/web-pdf.json（進 git）{ _說明, docs: { 網址 sha1 前 12 碼: 原網址（不含 #） }, hl: { 商品編號: { 欄位 key: [{ page, rects }] } } }；
 *   下載的原檔放 data/web-pdf/<編號>.pdf（不進 git，約 200 MB）。
 * 正式網站不放原檔：api/pdf.js 的 doc "web" 照 docs 向銀行、保險公司網站抓（跟條款一樣分段轉送）。
 * js/compare.js 點 DM、官網的格子時：docs 有的在網站裡的檢視器開到那一頁，hl 有的畫螢光筆。
 * 螢光筆用 tools/marks.mjs 的 findMarks（跟條款同一套：數字要對、單位要對），找不到的只開到那一頁。需要 poppler 的 pdftotext、pdfinfo。 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { findMarks, marksOn } from "./marks.mjs";
import { wordsOf } from "./extract_clauses.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DIR = resolve(ROOT, "data/web-pdf"), OUT = resolve(ROOT, "data/web-pdf.json");
const args = process.argv.slice(2), offline = args.includes("--offline"), from = args.includes("--from") ? args[args.indexOf("--from") + 1] : null;
const sha = (u) => createHash("sha1").update(u).digest("hex").slice(0, 12);
const BLOCKED = /^https:\/\/www\.(taiwanlife|fubon)\.com\//i;   // 跟 api/pdf.js 一樣
const isPdf = (b) => b && b.length > 1000 && b.subarray(0, 4).toString() === "%PDF";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const fields = JSON.parse(readFileSync(resolve(ROOT, "data/compare-fields.json"), "utf8"));
const cells = [];
for (const [pid, o] of Object.entries(fields)) if (o && typeof o === "object") for (const [key, f] of Object.entries(o)) if (f && f.doc === "web" && f.url) cells.push({ pid, key, f, url: f.url.replace(/#.*$/, "") });
const urls = [...new Set(cells.map((c) => c.url))];

mkdirSync(DIR, { recursive: true });
const files = {}, last = {};
for (const u of urls) {
  if (BLOCKED.test(u)) continue;
  const name = `${sha(u)}.pdf`, file = resolve(DIR, name);
  if (!existsSync(file)) {
    let buf = null;
    const cached = from && resolve(from, `${sha(u)}.bin`);
    if (cached && existsSync(cached)) buf = readFileSync(cached);
    else if (!offline) {
      const host = new URL(u).host; if (last[host]) await sleep(Math.max(0, 2000 - (Date.now() - last[host]))); last[host] = Date.now();
      try { const r = await fetch(u, { headers: { "user-agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(40000) }); if (r.ok) buf = Buffer.from(await r.arrayBuffer()); } catch (e) { console.log("抓不到", u, e.message); }
    }
    if (!isPdf(buf)) continue;   // 網頁、抓不到的：不列
    writeFileSync(file, buf);
  }
  files[u] = `data/web-pdf/${name}`;
}

const pagesOf = (file) => { try { return +execFileSync("pdfinfo", [file]).toString().match(/Pages:\s+(\d+)/)[1]; } catch { return 0; } };
const textOf = (file, page) => execFileSync("pdftotext", ["-raw", "-enc", "UTF-8", "-f", String(page), "-l", String(page), file, "-"], { maxBuffer: 64 << 20, stdio: ["ignore", "pipe", "ignore"] }).toString("utf8").normalize("NFKC");
const SCAN = new Set(["banks", "predetermined_rate"]);
const hl = {}, stat = { cells: 0, pdf: 0, hl: 0 }, memo = {};
const words = (f, a, b, raw) => (memo[[f, a, b, raw]] = memo[[f, a, b, raw]] || wordsOf(f, a, b, raw));
for (const c of cells) {
  stat.cells++;
  const rel = files[c.url]; if (!rel) continue; stat.pdf++;
  const file = resolve(ROOT, rel), n = pagesOf(file);
  // 沒記頁碼的（合作銀行、預定利率）：從第一頁往後找，第一頁找得到的就畫；其他欄位不猜
  const pages = c.f.page ? [c.f.page] : SCAN.has(c.key) ? Array.from({ length: Math.min(n, 12) }, (_, i) => i + 1) : [];
  for (const page of pages) {
    if (page > n) break;
    try {
      const text = textOf(file, page), m = findMarks(c.key, c.f, text), x = m.main.length || Object.keys(m.sub).length ? marksOn(file, page, n, { text }, m, words) : null;
      if (x && x.hl.length) { (hl[c.pid] = hl[c.pid] || {})[c.key] = x.hl; stat.hl++; break; }
    } catch (e) { console.log("螢光筆失敗", c.pid, c.key, e.message); break; }
  }
}
const size = Object.values(files).reduce((s, f) => s + statSync(resolve(ROOT, f)).size, 0);
const docs = Object.fromEntries(Object.keys(files).sort().map((u) => [sha(u), u]));
writeFileSync(OUT, JSON.stringify({ _說明: "商品 DM、官網上的 PDF：docs 編號（網址 sha1 前 12 碼）→ 原網址，api/pdf.js 照這份轉送；hl 是螢光筆位置。F121，tools/web_pdf.mjs 產生", docs, hl }) + "\n");
console.log(`網址 ${urls.length}、是 PDF 的 ${Object.keys(files).length}（本機 ${(size / 1048576).toFixed(1)} MB）；格子 ${stat.cells}、開得到 PDF ${stat.pdf}、有螢光筆 ${stat.hl}`);
