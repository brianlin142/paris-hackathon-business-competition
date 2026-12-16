/* tools/clause_text.mjs — 條款 PDF → data/clauses/text.json.br（全部條款的全文，逐頁；F72 的 agent 讀條款用）
 *
 *   node tools/clause_text.mjs        讀 data/clauses/pdf/（先跑 node tools/extract_clauses.mjs 下載），重新產生
 *
 * 沒有官網條款的讀觀測站的條款 PDF（data/clauses/insinfo.json，在 repo 裡；規則跟比較表的出處連結一樣，頁碼才對得上，見 compare-core.js 的 pdfOf）。
 * pdf/ 裡缺的沿用原本的文字，不會因為沒下載就少一張。
 *
 * 格式：brotli 壓縮的 JSON { _meta:{ generated, products }, "P400": ["第 1 頁文字", "第 2 頁文字", …] }。
 * 文字 NFKC 正規化、頁尾拿掉（跟 extract_clauses.mjs 同一個 pagesOf）。各家條款重複的段落很多，13 MB 壓完約 0.25 MB，所以進 git、隨 api/agent.js 部署。 */
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { brotliCompressSync, brotliDecompressSync, constants as Z } from "node:zlib";
import { pagesOf } from "./extract_clauses.mjs";
import "../js/data-fixes.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const t = readFileSync(resolve(ROOT, "real-data.js"), "utf8");
const data = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)); globalThis.DATA_FIXES.apply(data);   // 補上的條款網址（F73）
const products = data.products;
const OUT = resolve(ROOT, "data/clauses/text.json.br"), read = (f) => JSON.parse(readFileSync(resolve(ROOT, f), "utf8"));
const old = existsSync(OUT) ? JSON.parse(brotliDecompressSync(readFileSync(OUT)).toString("utf8")) : {}, registry = read("data/clauses/insinfo.json"), clauses = read("data/clauses/clauses.json");
const out = { _meta: { generated: new Date().toISOString().slice(0, 10), products: 0, registry: 0 } }, skip = [], kept = [];
for (const p of products) {
  const useReg = (!p.src || (clauses[p.id] || {}).status === "not_pdf") && registry[p.id], f = useReg ? resolve(ROOT, registry[p.id]) : resolve(ROOT, "data/clauses/pdf", p.id + ".pdf");
  if (!existsSync(f) || statSync(f).size < 1000 || readFileSync(f).subarray(0, 4).toString() !== "%PDF") { if (old[p.id]) { out[p.id] = old[p.id]; out._meta.products++; kept.push(p.id); } else skip.push(p.id); continue; }
  const pages = pagesOf(f).map((s) => s.replace(/[ \t ]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{2,}/g, "\n").trim());
  const all = pages.join("").replace(/\s/g, "");
  if (all.length < 500 || !/保險|契約/.test(all)) { skip.push(p.id); continue; }       // 掃描檔、字型對照表壞掉的抽不出字
  out[p.id] = pages; out._meta.products++; if (useReg) out._meta.registry++;
}
const raw = Buffer.from(JSON.stringify(out));
const br = brotliCompressSync(raw, { params: { [Z.BROTLI_PARAM_QUALITY]: 11, [Z.BROTLI_PARAM_LGWIN]: 24, [Z.BROTLI_PARAM_SIZE_HINT]: raw.length } });
writeFileSync(OUT, br);
console.log(`${out._meta.products} 份條款，${(raw.length / 1e6).toFixed(1)} MB → ${(br.length / 1e3).toFixed(0)} KB；其中觀測站 ${out._meta.registry} 份；沿用舊文字 ${kept.length} 份；沒有全文：${skip.join("、") || "無"}`);
