/* tools/host_pdfs.mjs — 把正式網站抓不到的保險公司 PDF 放到網站的檔案空間（Vercel Blob），api/pdf.js 從那裡讀（F74）
 *
 *   node tools/host_pdfs.mjs --list                 只列出要放哪些檔，不連網、不用金鑰
 *   node --env-file=.env tools/host_pdfs.mjs        上傳，網址寫進 data/pdf-hosted.json（進 git）
 *   node tools/host_pdfs.mjs --pack 資料夾          把要上傳的 PDF 複製到資料夾（檔名 P635-clause.pdf），給別台電腦上傳用
 *   node --env-file=.env tools/host_pdfs.mjs --dir 資料夾   改從那個資料夾讀 PDF 再上傳（那台電腦不用先下載過 PDF）
 *   node tools/host_pdfs.mjs --base https://….public.blob.vercel-storage.com   已經在 Vercel 控制台用滑鼠上傳好的：逐份核對後寫 data/pdf-hosted.json，不用金鑰
 *   node --env-file=.env tools/host_pdfs.mjs --slim data/prospectus/pdf/slim   上傳 tools/slim_pdfs.py 壓小的說明書（F78），加進 data/pdf-hosted.json
 *   node --env-file=.env tools/host_pdfs.mjs --remove   從檔案空間刪掉 insurer-pdf/ 底下全部，清空 data/pdf-hosted.json
 *
 * 為什麼：台灣人壽的網站從 Vercel 連過去會逾時；富邦官網擋自動抓取。PDF 用本機下載好的（data/clauses/pdf/、data/prospectus/pdf/，不進 git）。
 * 要 BLOB_READ_WRITE_TOKEN（README R15：只有 Brian 填在 .env）；這支不印金鑰。放上去的檔任何人有網址都能看（都是保險公司官網公開的文件）。 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { target, MAX } from "../api/pdf.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = resolve(ROOT, "data/pdf-hosted.json");
const readJSON = (rel) => JSON.parse(readFileSync(resolve(ROOT, rel), "utf8"));
/** 正式網站抓不到的：哪家公司的哪一種文件 */
export const HOSTED = [["taiwanlife", "clause"], ["fubon", "prospectus"]];

/** 商品清單 → [{ id, doc, key, name }]；只收兩份清單上有的。 */
export function wanted(products) {
  const out = [];
  for (const [co, doc] of HOSTED) for (const p of products) if (p.co === co && target(p.id, doc)) out.push({ id: p.id, doc, key: `${p.id}|${doc}`, name: p.name });
  return out;
}
/** 壓小的說明書（F78）：資料夾裡 <編號>-prospectus.pdf、而且說明書清單上有的。 */
export const slimItems = (names, dir) => names.map((n) => /^(P\d{1,5})-prospectus\.pdf$/.exec(n)).filter((m) => m && target(m[1], "prospectus"))
  .map((m) => ({ id: m[1], doc: "prospectus", key: `${m[1]}|prospectus`, file: resolve(dir, m[0]) })).sort((a, b) => +a.id.slice(1) - +b.id.slice(1));
/** 新的加進舊的；已經換成壓小版的，不被原檔蓋回去。 */
export const merge = (old, map) => { const out = { ...old }; for (const [k, u] of Object.entries(map)) if (u.includes("/slim/") || !(out[k] || "").includes("/slim/")) out[k] = u; return out; };
/** 上傳每一份，回傳 { "P635|clause": 網址 }。put 可以換成假的（測試用）。slim 的放 insurer-pdf/slim/，檢視器分段抓，不受 MAX 限制。 */
export async function upload(items, put, log = () => {}, slim = false) {
  const map = {};
  for (const x of items) {
    const body = readFileSync(x.file);
    if (body.subarray(0, 4).toString() !== "%PDF") throw new Error(x.key + " 不是 PDF");
    if (!slim && body.length > MAX) throw new Error(x.key + " 超過網站一次能回應的大小");
    const r = await put(`insurer-pdf/${slim ? "slim/" : ""}${x.id}-${x.doc}.pdf`, body, { access: "public", contentType: "application/pdf", addRandomSuffix: false, allowOverwrite: true });
    map[x.key] = r.url; log(`${x.key}　${(body.length / 1e6).toFixed(1)} MB`);
  }
  return map;
}
/** 已經放在 base 底下的：每一份抓下來跟本機的檔比對，內容一樣才算；回傳 { map, bad }。get 可以換成假的（測試用）。 */
export async function match(items, base, get = fetch) {
  const root = new URL(base).origin, map = {}, bad = [];
  for (const x of items) {
    const want = readFileSync(x.file), name = `${x.id}-${x.doc}.pdf`; let hit = null;
    for (const path of [`/insurer-pdf/${name}`, `/${name}`]) {
      const r = await get(root + path).catch(() => null);
      if (r && r.ok && Buffer.from(await r.arrayBuffer()).equals(want)) { hit = root + path; break; }
    }
    if (hit) map[x.key] = hit; else bad.push(x.key);
  }
  return { map, bad };
}
/** --dir、--pack 後面的資料夾；沒給就是錯。 */
const folder = (flag) => { const i = process.argv.indexOf(flag); if (i < 0) return null; const d = process.argv[i + 1]; if (!d || d.startsWith("--")) { console.error(flag + " 後面要寫資料夾"); process.exit(1); } return resolve(d); };
const save = (map) => writeFileSync(OUT, JSON.stringify(map, null, 1) + "\n");

async function main() {
  const t = readFileSync(resolve(ROOT, "real-data.js"), "utf8"), products = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)).products;
  const dir = folder("--dir"), pack = folder("--pack"), slim = folder("--slim");
  const items = slim ? slimItems(readdirSync(slim), slim) : wanted(products).map((x) => ({ ...x, file: dir ? resolve(dir, `${x.id}-${x.doc}.pdf`) : target(x.id, x.doc).local })), miss = items.filter((x) => !x.file || !existsSync(x.file));
  const ready = items.filter((x) => !miss.includes(x)), mb = ready.reduce((n, x) => n + statSync(x.file).size, 0) / 1e6;
  console.log(`要放 ${items.length} 份，找到 ${ready.length} 份，共 ${mb.toFixed(1)} MB`);
  if (miss.length) console.log("找不到：" + miss.map((x) => x.key).join("、"));
  if (process.argv.includes("--list")) return;
  if (pack) { mkdirSync(pack, { recursive: true }); ready.forEach((x) => copyFileSync(x.file, resolve(pack, `${x.id}-${x.doc}.pdf`))); console.log("複製到 " + pack); return; }
  if (miss.length && !process.argv.includes("--remove")) { console.error("檔案不齊，沒有上傳"); process.exit(1); }
  const at = process.argv.indexOf("--base");
  if (at > 0) {
    const base = process.argv[at + 1] || "";
    if (!/^https:\/\/[a-z0-9.-]+\.blob\.vercel-storage\.com(\/|$)/i.test(base)) { console.error("--base 後面要寫 Blob 的公開網址"); process.exit(1); }
    const { map, bad } = await match(ready, base);
    if (bad.length) { console.error(`對不上 ${bad.length} 份，沒有寫檔：${bad.join("、")}`); process.exit(1); }
    save(merge(readJSON("data/pdf-hosted.json"), map)); console.log(`${Object.keys(map).length} 份都對上，寫好 data/pdf-hosted.json`); return;
  }
  if (!process.env.BLOB_READ_WRITE_TOKEN) { console.error("沒有 BLOB_READ_WRITE_TOKEN：請 Brian 填進 .env，再用 node --env-file=.env 執行"); process.exit(1); }
  const { put, del, list } = await import("@vercel/blob");
  if (process.argv.includes("--remove")) {
    let n = 0, cursor;   // 照資料夾刪，不照 pdf-hosted.json：被壓小版取代的原檔也要刪到
    do { const r = await list({ prefix: "insurer-pdf/", cursor }); if (r.blobs.length) await del(r.blobs.map((b) => b.url)); n += r.blobs.length; cursor = r.hasMore ? r.cursor : null; } while (cursor);
    save({}); console.log(`刪掉 ${n} 份`); return;
  }
  save(merge(readJSON("data/pdf-hosted.json"), await upload(ready, put, (s) => console.log("✓ " + s), !!slim)));
  console.log("寫好 data/pdf-hosted.json，commit 並部署後生效");
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
