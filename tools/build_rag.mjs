/* tools/build_rag.mjs — 全部 PDF → AI 讀得快的資料與檢索索引 data/rag/（F81）
 *
 *   node tools/build_rag.mjs                重新產生（約 1 分鐘；不連網）
 *   node tools/build_rag.mjs --md <資料夾>   另外把每一份文件輸出成 Markdown（給人看，或給別的 AI 用）
 *
 * 輸入（都只在本機）：data/clauses/pdf/、data/clauses/insinfo/、data/prospectus/pdf/、data/prospectus/insinfo/ 的全部 PDF，
 *   觀測站附件的 Word 檔用 data/prospectus/prospectus.db 裡抽好的文字；掃描檔（沒有文字層）用 data/rag/ocr.json。
 * 做法：抽文字 → 拿掉每頁重複的頁首頁尾 → 接回被 PDF 換行切斷的句子（表格的列保留）→ 照條文、附表、章節切段（每段約 MAX 字，帶頁碼與標題）
 *   → 內容一樣的段落只存一次（各家條款重複很多）→ 算好關鍵字索引（BM25 用）。
 * 輸出格式見 docs/architecture/data.md 3.12。需要 poppler 的 pdftotext（brew install poppler）。 */
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { cpus } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { brotliCompressSync, constants as Z } from "node:zlib";
import { site } from "../api/_agent/data.js";
import { norm, squash, tokens } from "../api/_rag/text.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), ".."), OUT = resolve(ROOT, "data/rag");
const run = promisify(execFile);
export const MAX = 420, MIN = 90, DEFLEN = 130;   // 一段的字數（不含空白；工程預設：一條條文大多放得下，表格不會跟別的內容混在一起）

// ---------- 抽文字、清理 ----------
const pdfPages = async (file) => { const { stdout } = await run("pdftotext", ["-raw", "-enc", "UTF-8", file, "-"], { maxBuffer: 256 << 20 }); const p = norm(stdout).split("\f"); if (!p.at(-1).trim()) p.pop(); return p; };
const FOOT = [/第\s*\d+\s*頁\s*[,，/]?\s*共\s*\d+\s*頁/g, /【[^】]{1,20}】\s*-\s*\d+\s*\/\s*\d+\s*-?/g, /本商品說明書僅供參考,詳細內容請以保險單條款為準\s*\d{0,3}/g, /本保險商品說明書應與「[^」]{4,40}」合併使用,以確保接收\s*完整訊息。/g];
const NUL = /[\u0000-\u0008\u000b-\u001f-​-‏﻿]/g;

/** 一份文件的原始各頁 → 各頁的行（頁首頁尾拿掉）。 */
export function clean(pages) {
  const ls = pages.map((p) => { let t = p.replace(/\r?\n/g, "\n").replace(NUL, ""); for (const r of FOOT) t = t.replace(r, "\n"); return t.split("\n").map((l) => l.replace(/[ \t　 ]+/g, " ").trim()).filter(Boolean); });
  const edge = new Map(), key = (l) => l.replace(/\d+/g, "#").replace(/\s/g, "");
  if (ls.length >= 4) for (const l of ls) for (const k of new Set([...l.slice(0, 3), ...l.slice(-3)].map(key))) edge.set(k, (edge.get(k) || 0) + 1);
  const rep = (l) => l.length < 80 && (edge.get(key(l)) || 0) >= Math.max(3, ls.length * 0.5);
  return ls.map((l) => l.filter((x, i) => !((i < 3 || i >= l.length - 3) && (rep(x) || /^-?\s*\d{1,3}\s*(?:\/\s*\d+)?\s*-?$/.test(x)))));
}

// ---------- 切段 ----------
const N = "[一二三四五六七八九十百零〇\\d]+";
const ART = new RegExp(`^第\\s*(${N}(?:\\s*條\\s*之\\s*${N})?)\\s*條(?:之\\s*(${N}))?\\s*(.*)$`);
const APX = /^[【(《]?\s*(附表|附件|附錄)\s*([一二三四五六七八九十\d]*(?:-\d+)?)\s*[】)》]?\s*[:：、]?\s*(.{0,40})$/;
const SEC = /^[※◎■▓◆●]?\s*【\s*([^】]{2,40})\s*】\s*((?:[(].{0,18})?)$/;
const BIG = /^([壹貳參肆伍陸柒捌玖拾]{1,3}|[一二三四五六七八九十]{1,3})\s*、\s*([^。;:,]{2,28}):?$/;
const DEF = /^[(]?[一二三四五六七八九十]{1,4}[)]?\s*、?\s*[「『]?\s*([^「」『』:,。;]{2,16}?)\s*[」』]?\s*(?::|係指|:係指|是指|指)/;   // 名詞定義的一項：「三、年金累積期間:係指…」
const ITEM = new RegExp(`^(?:[(]\\s*${N}\\s*[)]|${N}\\s*[、.](?!\\d)|[※◎■◆●⚫◼➢▓註])`);
const CN = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
/** 條號 → 數字（第二百零三條是引用民法，不是這份條款的條文）。 */
const cnum = (s) => { const t = squash(s).split("條")[0]; if (/^\d+$/.test(t)) return +t; if (/百/.test(t)) return 100; const m = t.match(/^([一二三四五六七八九])?(十)?([一二三四五六七八九])?$/); return m ? (m[2] ? (CN[m[1]] || 1) * 10 + (CN[m[3]] || 0) : CN[m[1]] || 99) : 99; };
const numeric = (l) => (l.match(/(?:^|\s)[\d,.]+%?(?=\s|$)/g) || []).length >= 2;   // 表格的一列
const ENDS = /[。;:!?」】]$/;
/** 標題寫在條號的上一列（法巴、國泰…）或同一列。 */
const isTitle = (l) => l && l.length <= 30 && !/[。;:,、]$/.test(l) && !/^[(\d]/.test(l) && !numeric(l) && !ITEM.test(l);

/** 清理好的各頁 → [{ head, text, page, brk }]（brk：下一頁從這段不含空白的第幾個字開始，沒跨頁是 0）。head 是「第二十條 保單帳戶價值的部分提領」「附表一 相關費用一覽表」「【費用揭露】 › 一、保費費用」。 */
export function chunk(pages, { prospectus = false } = {}) {
  const out = []; let sec = "", sub = [], art = "", buf = [], len = 0, page = 1, brk = 0, prevW = 0, tab = null;   // tab：目前這張表的表頭 { key: 標題, lines }
  const head = () => (art ? [sec, art, [...new Set(sub)].join("、")] : [sec, [...new Set(sub)].join("、")]).filter(Boolean).join(" › ");
  const flush = () => { const text = buf.join("\n").trim(); if (squash(text).length >= 4) out.push({ head: head(), text, page, brk }); buf = []; len = 0; brk = 0; sub = sub.slice(-1); };
  for (let p = 0; p < pages.length; p++) {
    const lines = pages[p], wide = Math.max(12, ...lines.slice(0, 80).map((l) => l.length).sort((a, b) => b - a).slice(2, 3));
    if (buf.length && !brk) brk = len;
    for (let i = 0; i < lines.length; i++) {
      let l = lines[i].replace(/^第((?:\s*[一二三四五六七八九十])+)\s*條/, (_, n) => `第${n.replace(/\s/g, "")}條`), m;   // 凱基印成「第 十 八 條」
      if ((m = l.match(ART)) && cnum(m[1]) <= 80 && !/^[、,及至或規之第項款所約與]/.test(m[3]) && (m[3].length <= 34 || !prospectus)) {
        let title = isTitle(m[3]) ? m[3] : "", lead = [];
        if (!title && buf.length && isTitle(buf.at(-1))) { title = buf.pop(); if (buf.length && isTitle(buf.at(-1)) && !ENDS.test(buf.at(-1)) && title.length < 12 && buf.at(-1).length >= wide * 0.7) title = buf.pop() + title; }
        if (!title && !buf.length && sec.startsWith("【")) title = sec.replace(/^【|】.*$/g, "");   // 標題寫在上一列的【】裡
        if (sec.startsWith("【") && title && sec.includes(title)) sec = "";
        flush(); art = `第${squash(m[1])}條${m[2] ? "之" + m[2] : ""} ${title}`.trim(); sub = []; if (!prospectus) sec = "";
        page = p + 1; lead = !isTitle(m[3]) && m[3] ? [m[3]] : []; buf = lead; len = squash(lead.join("")).length; prevW = l.length; continue;
      }
      if ((m = l.match(APX)) && !/[。;,]/.test(m[3]) && !/^(?:[所之規約中內及或與、)「」]|計算)/.test(m[3]) && (m[2] || l.length <= 24)) { flush(); sec = `${m[1]}${m[2]} ${m[3]}`.trim(); if (!m[3] && isTitle(lines[i + 1])) sec += " " + lines[++i]; sub = []; art = ""; page = p + 1; continue; }
      if ((m = l.match(SEC))) { flush(); sec = `【${m[1].trim()}】${m[2]}`; sub = []; art = ""; page = p + 1; continue; }
      if ((m = l.match(BIG)) && (!art || /[壹貳參肆伍陸柒捌玖拾]/.test(m[1])) && !numeric(l)) { if (len >= MIN || /[壹貳參肆伍陸柒捌玖拾]/.test(m[1])) flush(); if (/[壹貳參肆伍陸柒捌玖拾]/.test(m[1])) { sec = l; art = ""; sub = []; } else if (buf.length) sub.push(l); else sub = [l]; if (!buf.length) page = p + 1; buf.push(l); len += squash(l).length; prevW = 0; continue; }
      if (/名詞定義/.test(art) && (m = l.match(DEF))) { if (len >= DEFLEN) flush(); if (buf.length) sub.push(m[1]); else sub = [m[1]]; }   // 定義一項一項分開，標題帶被定義的詞
      if (!buf.length) page = p + 1;
      const w = squash(l).length, start = ITEM.test(l), row = numeric(l);
      // 段落滿了：在項目開頭、上一句結束或表格列之間切，不切在句子中間
      if (len >= MIN && len + w > MAX && (start || row || ENDS.test(buf.at(-1) || "。") || len + w > MAX * 1.5)) {
        // 表格切到下一段：表頭（「年齡 男性 女性」「保單年度 解約費用率」）跟著帶過去，不然後面幾段只剩數字，看不出是幾歲、第幾年（2026-12-18）
        const carry = row && tab && tab.key === head() ? tab.lines : null;
        flush(); page = p + 1;
        if (carry) { buf = [...carry]; len = squash(carry.join("")).length; }
      }
      if (row && buf.length && !numeric(buf.at(-1))) { const h = []; let n = 0; for (let k = buf.length - 1; k >= 0 && h.length < 12 && !numeric(buf[k]) && squash(buf[k]).length <= 80 && n + squash(buf[k]).length <= 160 && !(h.length && ENDS.test(buf[k])); k--) { h.unshift(buf[k]); n += squash(buf[k]).length; } tab = h.length ? { key: head(), lines: h } : null; }   // 一張表的第一列：記下前面的表頭（範例表的欄名一欄一行，最多 12 行、160 字；遇到上一句說明就停）
      const prev = buf.at(-1);
      if (prev && !start && !row && !numeric(prev) && prevW >= wide * 0.62 && !/[。;:]$/.test(prev)) buf[buf.length - 1] = prev + (/[a-z0-9]$/i.test(prev) && /^[a-z0-9]/i.test(l) ? " " : "") + l;   // 被換行切斷的句子接回來
      else buf.push(l);
      len += w; prevW = l.length;
    }
  }
  flush();
  // 太短的段落併進前一段（同一個標題底下）
  const merged = [];
  for (const c of out) { const q = merged.at(-1); if (q && q.head === c.head && (squash(c.text).length < MIN || squash(q.text).length < MIN) && squash(q.text).length + squash(c.text).length <= MAX * 1.3) { if (!q.brk && c.page > q.page) q.brk = squash(q.text).length; else if (!q.brk && c.brk) q.brk = squash(q.text).length + c.brk; q.text += "\n" + c.text; } else merged.push(c); }
  return merged;
}

// ---------- 編碼 ----------
export function varint(arr) { const b = []; for (let v of arr) { while (v > 127) { b.push((v & 127) | 128); v >>>= 7; } b.push(v); } return Buffer.from(b); }
const br = (buf, text) => brotliCompressSync(buf, { params: { [Z.BROTLI_PARAM_QUALITY]: 11, [Z.BROTLI_PARAM_LGWIN]: 24, [Z.BROTLI_PARAM_SIZE_HINT]: buf.length, [Z.BROTLI_PARAM_MODE]: text ? Z.BROTLI_MODE_TEXT : Z.BROTLI_MODE_GENERIC } });

// ---------- 文件清單 ----------
const J = (rel, d = {}) => { try { return JSON.parse(readFileSync(resolve(ROOT, rel), "utf8")); } catch { return d; } };
// slim/ 是同一批說明書的瘦身複本，不重複讀
const walk = (rel) => (existsSync(resolve(ROOT, rel)) ? readdirSync(resolve(ROOT, rel), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === "slim" ? [] : walk(rel + "/" + e.name)) : [rel + "/" + e.name])) : []).sort();
/** → [{ type:"clause"|"prospectus"|"filing", ids:[商品編號], title, file, pages?（Word 檔已抽好的文字） }]；每一個 PDF 都在裡面。 */
export async function listDocs() {
  const gone = new Set([...(site().retired || []), ...(site().dropped || [])].map((r) => r.id));   // 已下架（F109）與不收錄（F114）移出的商品：檔案還在本機，但不進檢索
  const byFile = new Map(), add = (file, type, id, title) => { if (gone.has(id)) return; const d = byFile.get(file) || { type, ids: [], title, file }; if (id && !d.ids.includes(id)) d.ids.push(id); byFile.set(file, d); };
  for (const f of walk("data/clauses/pdf").filter((x) => x.endsWith(".pdf"))) add(f, "clause", f.match(/(P\d+)\.pdf$/)[1], "保單條款");
  for (const [id, f] of Object.entries(J("data/clauses/insinfo.json"))) if (id !== "_meta" && existsSync(resolve(ROOT, f))) add(f, "clause", id, "保單條款");
  const pros = J("data/prospectus/prospectus.json");
  for (const [id, x] of Object.entries(pros)) if (x && x.status === "ok" && x.file && existsSync(resolve(ROOT, x.file))) add(x.file, "prospectus", id, "商品說明書");
  const dbf = resolve(ROOT, "data/prospectus/prospectus.db");
  if (existsSync(dbf)) {
    const { DatabaseSync } = await import("node:sqlite"), db = new DatabaseSync(dbf, { readOnly: true });
    const pg = db.prepare("SELECT text FROM pages WHERE sha256=? ORDER BY page");
    for (const r of db.prepare("SELECT product_id, label, local_path, sha256 FROM insinfo_files WHERE status='ok' AND local_path IS NOT NULL ORDER BY local_path, product_id").all()) {
      if (/\.jpe?g$/i.test(r.local_path)) continue;
      const label = r.label.replace(/\s+/g, ""); add(r.local_path, label === "契約條款" ? "clause" : "filing", r.product_id, label === "契約條款" ? "契約條款（觀測站）" : label);
      if (!/\.pdf$/i.test(r.local_path) && byFile.has(r.local_path) && !byFile.get(r.local_path).pages) byFile.get(r.local_path).pages = pg.all(r.sha256).map((x) => norm(x.text));
    }
    db.close();
  }
  for (const dir of ["data/clauses/insinfo", "data/prospectus/pdf", "data/prospectus/insinfo"]) for (const f of walk(dir).filter((x) => x.endsWith(".pdf"))) if (!byFile.has(f) && !gone.has((f.match(/\/(P\d+)[^/]*$/) || [])[1])) add(f, dir.endsWith("/pdf") ? "prospectus" : "filing", null, dir.endsWith("/pdf") ? "商品說明書" : "觀測站附件");
  return [...byFile.values()].sort((a, b) => (a.file < b.file ? -1 : 1));
}

async function main() {
  const t0 = Date.now(), docs = await listDocs(), ocr = J("data/rag/ocr.json"), empty = [];
  // 抽文字（平行）；內容完全一樣的檔案合成一份
  const seen = new Map(), list = []; let next = 0;
  await Promise.all(Array.from({ length: Math.max(2, cpus().length) }, async () => { while (next < docs.length) { const d = docs[next++]; d.sha = createHash("sha256").update(readFileSync(resolve(ROOT, d.file))).digest("hex"); if (!d.pages) d.pages = await pdfPages(resolve(ROOT, d.file)); } }));
  for (const d of docs) {
    if (squash(d.pages.join("")).length < 8) { if (ocr[d.sha]) d.pages = ocr[d.sha].map(norm); else { empty.push(d.file); } }
    const same = seen.get(d.sha);
    if (same) { for (const id of d.ids) if (!same.ids.includes(id)) same.ids.push(id); if (same.type === "filing" && d.type !== "filing") { same.type = d.type; same.title = d.title; } same.dup = (same.dup || 0) + 1; continue; }
    seen.set(d.sha, d); list.push(d);
  }
  // 切段、去重複
  const chunks = [], byKey = new Map(); let total = 0;
  for (const d of list) {
    d.n = d.pages.length; d.seq = [];
    const cs = chunk(clean(d.pages), { prospectus: d.type === "prospectus" }); delete d.pages;
    for (const c of cs) {
      const key = squash(c.head + "\u0001" + c.text); let i = byKey.get(key); total++;
      if (i == null) { i = chunks.length; byKey.set(key, i); chunks.push({ head: c.head, text: c.text }); }
      d.seq.push([i, c.page, c.brk]);
    }
  }
  // 關鍵字索引：詞 → 段落（差值）、在內文的次數、在標題的次數
  const post = new Map(), lens = new Uint16Array(chunks.length);
  chunks.forEach((c, i) => {
    const tf = new Map(), b = tokens(c.text), h = tokens(c.head); lens[i] = Math.min(65535, b.length);
    for (const t of b) tf.set(t, (tf.get(t) || 0) + 1);
    for (const t of h) tf.set(t, (tf.get(t) || 0) + 256);
    for (const [t, n] of tf) { let a = post.get(t); if (!a) post.set(t, (a = [])); a.push(i, n); }
  });
  const terms = [...post.keys()].sort(), dfs = [], nums = [];
  for (const t of terms) { const a = post.get(t); dfs.push(a.length / 2); let last = 0; for (let k = 0; k < a.length; k += 2) { const tf = Math.min(15, a[k + 1] & 255), th = Math.min(3, a[k + 1] >> 8); nums.push(((a[k] - last) << 6) | (th << 4) | tf); last = a[k]; } }
  mkdirSync(OUT, { recursive: true });
  const save = (name, buf, text) => { const z = br(buf, text); writeFileSync(resolve(OUT, name), z); return `${name} ${(buf.length / 1e6).toFixed(1)} → ${(z.length / 1e6).toFixed(2)} MB`; };
  const heads = [...new Set(chunks.map((c) => c.head))], hi = new Map(heads.map((h, i) => [h, i]));
  const meta = { version: 1, generated: new Date().toISOString().slice(0, 10), chunks: chunks.length, pages: list.reduce((a, d) => a + d.n, 0), files: docs.length, heads,
    docs: list.map((d) => ({ type: d.type, ids: d.ids, title: d.title, file: d.file, pages: d.n })) };
  const seq = list.flatMap((d) => { let pi = 0, pp = 0; return [d.seq.length, ...d.seq.flatMap(([i, p, b]) => { const z = i - pi; pi = i; const r = [z >= 0 ? z * 2 : -z * 2 - 1, p - pp, b]; pp = p; return r; })]; });
  const sizes = [save("docs.json.br", Buffer.from(JSON.stringify(meta)), true), save("text.br", Buffer.from(chunks.map((c) => hi.get(c.head) + "\u0001" + c.text).join("\u0000")), true),
    save("index.br", Buffer.concat([Buffer.from(Uint32Array.of(terms.length, chunks.length, nums.length).buffer), ...[Buffer.from(terms.join("\n")), varint(dfs), Buffer.from(lens.buffer), varint(seq), varint(nums)].flatMap((b) => [Buffer.from(Uint32Array.of(b.length).buffer), b])]))];
  const md = process.argv.indexOf("--md");
  if (md > 0) { const dir = resolve(process.argv[md + 1]); mkdirSync(dir, { recursive: true }); const P = new Map(site().products.map((p) => [p.id, p.name]));
    for (const d of list) { let h = "", pg = 0; const s = [`# ${d.ids.map((i) => `${i} ${P.get(i) || ""}`).join("、") || d.file}｜${d.title}`, `來源：${d.file}（${d.n} 頁）`]; for (const [i, p] of d.seq) { const c = chunks[i]; if (p !== pg) s.push(`<!-- 第 ${p} 頁 -->`); if (c.head !== h) s.push(`## ${c.head}`); pg = p; h = c.head; s.push(c.text.replace(/\n/g, "  \n")); } writeFileSync(resolve(dir, d.file.replace(/^data\//, "").replace(/[\/]/g, "_").replace(/\.\w+$/, "") + ".md"), s.join("\n\n") + "\n"); } }
  console.log(`${docs.length} 個檔案（不重複 ${list.length} 份、${meta.pages} 頁）→ ${total} 段，去掉重複剩 ${chunks.length} 段；${terms.length} 個詞、${nums.length} 筆；${((Date.now() - t0) / 1000).toFixed(0)} 秒\n${sizes.join("\n")}`);
  console.log(`沒有文字的檔案：${empty.join("、") || "無"}`);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
