/* tools/clause_text.mjs — 條款 PDF → data/clauses/text.json.br（全部條款的全文，逐頁；F72 的 agent 讀條款用）
 *
 *   node tools/clause_text.mjs        讀 data/clauses/pdf/（先跑 node tools/extract_clauses.mjs 下載），重新產生
 *
 * 格式：brotli 壓縮的 JSON { _meta:{ generated, products }, "P400": ["第 1 頁文字", "第 2 頁文字", …] }。
 * 文字 NFKC 正規化、頁尾拿掉（跟 extract_clauses.mjs 同一個 pagesOf）。各家條款重複的段落很多，13 MB 壓完約 0.25 MB，所以進 git、隨 api/agent.js 部署。 */
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { brotliCompressSync, constants as Z } from "node:zlib";
import { pagesOf } from "./extract_clauses.mjs";
import "../js/data-fixes.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const t = readFileSync(resolve(ROOT, "real-data.js"), "utf8");
const data = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)); globalThis.DATA_FIXES.apply(data);   // 補上的條款網址（F73）
const products = data.products;
const out = { _meta: { generated: new Date().toISOString().slice(0, 10), products: 0 } }, skip = [];
for (const p of products.filter((x) => x.src)) {
  const f = resolve(ROOT, "data/clauses/pdf", p.id + ".pdf");
  if (!existsSync(f) || statSync(f).size < 1000 || readFileSync(f).subarray(0, 4).toString() !== "%PDF") { skip.push(p.id); continue; }
  const pages = pagesOf(f).map((s) => s.replace(/[ \t ]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{2,}/g, "\n").trim());
  if (pages.join("").replace(/\s/g, "").length < 500) { skip.push(p.id); continue; }
  out[p.id] = pages; out._meta.products++;
}
const raw = Buffer.from(JSON.stringify(out));
const br = brotliCompressSync(raw, { params: { [Z.BROTLI_PARAM_QUALITY]: 11, [Z.BROTLI_PARAM_LGWIN]: 24, [Z.BROTLI_PARAM_SIZE_HINT]: raw.length } });
writeFileSync(resolve(ROOT, "data/clauses/text.json.br"), br);
console.log(`${out._meta.products} 份條款，${(raw.length / 1e6).toFixed(1)} MB → ${(br.length / 1e3).toFixed(0)} KB；沒有全文：${skip.join("、") || "無"}`);
