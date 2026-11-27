/* tools/test_kb.mjs — 知識庫檢索 API 的測試（F41、KB04、KB05 的 Node 端；不需要網路與 Ollama）：node tools/test_kb.mjs
 * 用 python3 的 kb.index 建一個小型 kb.db，檢查 Node 端（api/_kb/search.js）跟 Python 端的檢索結果一致，
 * 以及 api/kb.js 的路由、團隊密碼、在 Vercel 上回「本機版限定」。 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
process.removeAllListeners("warning"); process.on("warning", (w) => { if (w.name !== "ExperimentalWarning") console.warn(w); }); // node:sqlite 的實驗性警告
let pass = 0, bad = 0;
const check = (name, cond, extra = "") => { if (cond) { pass++; console.log("✓", name); } else { bad++; console.log("✗", name, extra); } };

const dir = mkdtempSync(join(tmpdir(), "kbtest-")), dbFile = join(dir, "kb.db");
const QUERIES = ["解約費用", "國泰鑫利美元利率變動型終身壽險", "分紅", "宣告利率 分紅", "不存在的東西"];
const py = `
import json, sys
from pathlib import Path
from kb import index
db = index.connect(Path(sys.argv[1]))
docs = [
 ({"key":"clause:1","kind":"clause","source":"富邦人壽 條款","site_id":"P101","title":"富邦美利富","company":"fubon","line":"usd","content_hash":"h1"},
  [{"ord":0,"path":"富邦人壽 > 富邦美利富美元利率變動型終身壽險 > 第 20 條 解約費用","text":"要保人終止契約時，本公司收取解約費用。","page":7},
   {"ord":1,"path":"富邦人壽 > 富邦美利富美元利率變動型終身壽險 > 第 21 條 保單借款","text":"要保人得申請保單借款。","page":8}]),
 ({"key":"clause:2","kind":"clause","source":"國泰人壽 條款","site_id":"P202","title":"國泰鑫利","company":"cathay","line":"usd","content_hash":"h2"},
  [{"ord":0,"path":"國泰人壽 > 國泰鑫利美元利率變動型終身壽險 > 第 18 條 契約終止","text":"解約費用依保單年度遞減。","page":5}]),
 ({"key":"site:N500","kind":"news","source":"經濟日報","site_id":"N500","title":"宣告利率","date":"2026-10-19","content_hash":"h3"},
  [{"ord":0,"path":"經濟日報 > 〈壽險業宣告利率〉 > 第 1 段","text":"多家壽險公司調升美元保單宣告利率，分紅保單也受關注。","page":None}]),
 ({"key":"site:G100","kind":"reg","source":"保發中心法規","site_id":"G100","title":"最低比率","date":"2026-09-01","content_hash":"h4"},
  [{"ord":0,"path":"保發中心法規 > 〈最低比率〉 > 第 1 段","text":"投資型保險商品死亡給付最低比率，分紅保險不適用。","page":None}]),
]
for d, cs in docs: index.replace_doc(db, d, cs)
db.commit()
out = {q: [r["site_id"] for r in index.search(db, q)["results"]] for q in json.loads(sys.argv[2])}
out["_kind"] = [r["site_id"] for r in index.search(db, "解約費用", kind="clause", company="cathay")["results"]]
print(json.dumps(out, ensure_ascii=False))
`;
const expected = JSON.parse(execFileSync("python3", ["-c", py, dbFile, JSON.stringify(QUERIES)], { cwd: ROOT, encoding: "utf8" }));

process.env.KB_DB_PATH = dbFile;
delete process.env.VERCEL; delete process.env.ACCESS_CODE;
const S = await import("../api/_kb/search.js");
const kb = await import("../api/kb.js");

// ---------- KB05 RRF（Node 端） ----------
const r = S.rrf([["a", "b", "c"], ["c", "a", "d"]]);
check("KB05 Node 端 RRF 跟手算一致", r.map((x) => x[0]).join() === "a,c,b,d" && Math.abs(r[0][1] - (1 / 61 + 1 / 62)) < 1e-12);

// ---------- 跟 Python 端一致 ----------
for (const q of QUERIES) {
  const got = (await S.search(q, { embedFn: null })).results.map((x) => x.site_id);
  check(`Node 與 Python 檢索結果一致：「${q}」`, JSON.stringify(got) === JSON.stringify(expected[q]), JSON.stringify({ got, py: expected[q] }));
}
const f = (await S.search("解約費用", { source: "clause", company: "cathay" })).results.map((x) => x.site_id);
check("篩選（source、company）跟 Python 一致", JSON.stringify(f) === JSON.stringify(expected._kind) && f.join() === "P202", JSON.stringify(f));

// ---------- KB04 ----------
let s = await S.search("國泰鑫利美元利率變動型終身壽險");
check("KB04 查商品全名，第一名是那張商品", s.results[0].site_id === "P202");
s = await S.search("解約費用");
check("KB04 條款段落帶出處路徑與頁碼", s.results.every((x) => x.page) && s.results.some((x) => x.path.includes("第 20 條 解約費用")));
check("KB04 沒有向量時只用關鍵字並標示", s.mode === "keyword" && /只用關鍵字/.test(s.note || ""), JSON.stringify(s.note));

// ---------- api/kb.js ----------
const get = async (path, headers = {}) => { const res = await kb.GET(new Request("http://x/api/kb?" + path, { headers })); return { status: res.status, body: await res.json() }; };
let g = await get("p=search&q=" + encodeURIComponent("解約費用") + "&k=1");
check("GET /api/kb/search：回 1 段（k=1）", g.status === 200 && g.body.ok && g.body.results.length === 1);
g = await get("p=doc&id=P101");
check("GET /api/kb/doc：用網站編號取整份文件與段落", g.body.ok && g.body.doc.key === "clause:1" && g.body.chunks.length === 2);
check("GET /api/kb/doc：找不到 404", (await get("p=doc&id=NOPE")).status === 404);
check("GET /api/kb/search 缺 q → 400", (await get("p=search")).status === 400);
process.env.ACCESS_CODE = "team";
check("團隊密碼錯 → 401", (await get("p=search&q=x")).status === 401);
check("團隊密碼對 → 200", (await get("p=search&q=x", { "x-access-code": "team" })).status === 200);
delete process.env.ACCESS_CODE;
process.env.VERCEL = "1";
g = await get("p=search&q=" + encodeURIComponent("解約費用"));
check("在 Vercel 上回「本機版限定」（200、ok:false、reason local_only）", g.status === 200 && g.body.ok === false && g.body.reason === "local_only" && /本機/.test(g.body.message));
delete process.env.VERCEL;
S.close();
process.env.KB_DB_PATH = join(dir, "missing.db");
check("還沒建知識庫時也回 local_only", (await S.search("x")).reason === "local_only");

rmSync(dir, { recursive: true, force: true });
console.log(`\n${pass} 通過，${bad} 失敗`);
process.exitCode = bad ? 1 : 0;
