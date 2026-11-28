/* api/_kb/search.js — 知識庫混合檢索（F41），讀 kb/data/kb.db（由 python3 -m kb.build 建立）。
 * 演算法跟 kb/index.py 一樣：FTS5 trigram（≥3 字的詞；1–2 字用 LIKE）＋向量（本機 Ollama 的 EMBED_MODEL）→ RRF（k=60）。
 * 用 Node 內建的 node:sqlite（實驗性，Node ≥22.13）；只在本機用到時才載入。Ollama 沒開時只用關鍵字，回應標 mode:"keyword"。 */
import { existsSync } from "node:fs";
import { resolve } from "node:path";

export const RRF_K = 60, TOP_EACH = 50, DEFAULT_K = 8, MAX_K = 30;
export const PER_DOC = 2, PER_COMPANY_MIN = 2; // 同一份文件最多 2 段、同一家公司最多 max(2, ⌈k/3⌉) 段（工程預設，跟 kb/index.py 一樣）
const env = (k, d) => String(process.env[k] || "").trim() || d;
export const dbPath = () => resolve(process.cwd(), env("KB_DB_PATH", "kb/data/kb.db"));
export const onVercel = () => process.env.VERCEL === "1";
/** 知識庫能不能用：不在 Vercel 上、而且檔案存在。 */
export const available = () => !onVercel() && existsSync(dbPath());

let _db = null, _path = null;
async function open() {
  const p = dbPath();
  if (_db && _path === p) return _db;
  const { DatabaseSync } = await import("node:sqlite");
  _db = new DatabaseSync(p, { readOnly: true });
  _path = p;
  return _db;
}
export function close() { if (_db) { _db.close(); _db = null; } }

export const terms = (q) => String(q || "").split(/[\s,，。、；;：:？?！!「」『』（）()"']+/).filter(Boolean);

function filters(f) {
  const where = [], args = [];
  for (const col of ["kind", "company", "line"]) if (f[col]) { where.push(`c.${col} = ?`); args.push(f[col]); }
  if (f.since) { where.push("c.date >= ?"); args.push(f.since); }
  return { where, args };
}

export function keyword(db, q, f = {}, limit = TOP_EACH) {
  const ts = terms(q);
  if (!ts.length) return [];
  const long = ts.filter((t) => [...t].length >= 3), short = ts.filter((t) => [...t].length < 3);
  const { where, args } = filters(f);
  if (long.length) {
    let sql = "SELECT c.id FROM chunks_fts JOIN chunks c ON c.id = chunks_fts.rowid WHERE chunks_fts MATCH ?";
    const a = [long.map((t) => '"' + t.replace(/"/g, '""') + '"').join(" OR ")];
    for (const t of short) { sql += " AND (c.text LIKE ? OR c.path LIKE ?)"; a.push("%" + t + "%", "%" + t + "%"); }
    sql += where.map((w) => " AND " + w).join("") + " ORDER BY bm25(chunks_fts, 2.0, 1.0) LIMIT ?";
    return db.prepare(sql).all(...a, ...args, limit).map((r) => r.id);
  }
  const score = short.map(() => "((c.text LIKE ?) + (c.path LIKE ?))").join(" + ");
  const a = short.flatMap((t) => ["%" + t + "%", "%" + t + "%"]);
  const sql = `SELECT c.id, (${score}) AS s FROM chunks c WHERE (${score}) > 0` + where.map((w) => " AND " + w).join("") + " ORDER BY s DESC, c.id LIMIT ?";
  return db.prepare(sql).all(...a, ...a, ...args, limit).map((r) => r.id);
}

const cosine = (a, b) => {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return dot / ((Math.sqrt(na) || 1) * (Math.sqrt(nb) || 1));
};

export function vector(db, qvec, model, f = {}, limit = TOP_EACH) {
  const { where, args } = filters(f);
  const rows = db.prepare("SELECT v.chunk_id, v.vec FROM vectors v JOIN chunks c ON c.id = v.chunk_id WHERE v.model = ?" + where.map((w) => " AND " + w).join("")).all(model, ...args);
  return rows.map((r) => {
    const buf = r.vec, f32 = new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
    return [cosine(qvec, f32), r.chunk_id];
  }).sort((x, y) => y[0] - x[0] || x[1] - y[1]).slice(0, limit).map((x) => x[1]);
}

/** 多組排名 → [[id, score]]；score = Σ 1/(k + 名次)，名次從 1 開始；同分依 id。 */
export function rrf(rankings, k = RRF_K) {
  const score = new Map();
  for (const ranking of rankings) ranking.forEach((id, i) => score.set(id, (score.get(id) || 0) + 1 / (k + i + 1)));
  return [...score.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
}

/** 本機 Ollama 的 embedding；連不上丟例外。 */
export async function embed(text, { host = env("OLLAMA_HOST", "http://localhost:11434"), model = env("EMBED_MODEL", "bge-m3"), timeoutMs = 4000 } = {}) {
  const res = await fetch(host.replace(/\/$/, "") + "/api/embed", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ model, input: text }), signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error("embed " + res.status);
  const j = await res.json();
  return (j.embeddings && j.embeddings[0]) || null;
}

/** 混合檢索 → { ok, mode, results:[{id, doc, path, text, site_id, url, date, page, kind, score}] }。 */
export async function search(q, { k = DEFAULT_K, source, company, line, since, embedFn = embed } = {}) {
  if (!available()) return { ok: false, reason: "local_only", message: "知識庫只在本機版（npm run dev，並先執行 python3 -m kb.build）" };
  const db = await open();
  const f = { kind: source, company, line, since };
  const kw = keyword(db, q, f);
  let vec = [], mode = "keyword";
  const model = env("EMBED_MODEL", "bge-m3");
  const hasVec = db.prepare("SELECT 1 FROM vectors WHERE model = ? LIMIT 1").get(model);
  if (hasVec && embedFn) {
    try { const qv = await embedFn(q); if (qv) { vec = vector(db, qv, model, f); mode = "hybrid"; } } catch (e) { mode = "keyword"; }
  }
  const get = db.prepare("SELECT * FROM chunks WHERE id = ?");
  const n = Math.max(1, Math.min(MAX_K, Number(k) || DEFAULT_K));
  const results = [], perDoc = {}, perCo = {};
  const coCap = company ? null : Math.max(PER_COMPANY_MIN, Math.ceil(n / 3)); // 沒指定公司時，同一家公司最多 ⌈k/3⌉ 段（跟 kb/index.py 一樣）
  for (const [id, s] of rrf([kw, vec])) {
    if (results.length >= n) break;
    const r = get.get(id);
    if ((perDoc[r.doc_key] || 0) >= PER_DOC) continue;
    if (coCap && r.company && (perCo[r.company] || 0) >= coCap) continue;
    perDoc[r.doc_key] = (perDoc[r.doc_key] || 0) + 1;
    if (r.company) perCo[r.company] = (perCo[r.company] || 0) + 1;
    results.push({ id, doc: r.doc_key, path: r.path, text: r.text, site_id: r.site_id, url: r.url, date: r.date, page: r.page, kind: r.kind, score: Math.round(s * 1e6) / 1e6 });
  }
  return { ok: true, mode, ...(mode === "keyword" && hasVec ? { note: "向量服務（Ollama）沒開，只用關鍵字檢索" } : !hasVec ? { note: "知識庫還沒有向量，只用關鍵字檢索" } : {}), results };
}

/** 整份文件、知識卡與段落。 */
export async function getDoc(id) {
  if (!available()) return { ok: false, reason: "local_only", message: "知識庫只在本機版" };
  const db = await open();
  const doc = db.prepare("SELECT key, kind, source, site_id, title, date, url, company, line, text_source FROM docs WHERE key = ? OR site_id = ? LIMIT 1").get(id, id);
  if (!doc) return { ok: false, reason: "not_found" };
  const card = db.prepare("SELECT json FROM cards WHERE doc_key = ?").get(doc.key);
  const chunks = db.prepare("SELECT ord, path, text, page FROM chunks WHERE doc_key = ? AND is_card = 0 ORDER BY ord").all(doc.key);
  return { ok: true, doc: { ...doc }, card: card ? JSON.parse(card.json) : null, chunks: chunks.map((c) => ({ ...c })) };
}
