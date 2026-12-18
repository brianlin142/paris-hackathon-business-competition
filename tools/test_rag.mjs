/* tools/test_rag.mjs — 條款與說明書檢索的測試（F81–F85；RG09 小助手先檢索；RG10 表格帶表頭、口語用語；不連網、不花額度）：node tools/test_rag.mjs */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
delete process.env.ACCESS_CODE;
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const { chunk } = await import("./build_rag.mjs"), T = await import("../api/_rag/text.js"), S = await import("../api/_rag/search.js"), { plan, passages, followUp, condense, topics } = await import("../api/_rag/plan.js");
const { REGISTRY } = await import("../agent/tools/index.js"), { runAgent } = await import("../api/_agent/loop.js"), { evaluate, evaluateGrid, goldSet } = await import("./rag_eval.mjs"), { site } = await import("../api/_agent/data.js"), api = await import("../api/rag.js");
let pass = 0, bad = 0;
const check = (name, ok, extra = "") => { if (ok) { pass++; console.log("✓", name); } else { bad++; console.log("✗", name, extra); } };

// ---------- RG01 切段 ----------
const cs = chunk([["契約撤銷權", "第四條", "要保人於保險單送達的翌日起算十日內,得撤銷本契約。", "名詞定義", "第 五 條", "一、年金累積期間:係指本契約生效日至年金給付開始日前一日之期間,該期間不得低於六年。" + "本款文字。".repeat(25), "二、保險年齡:係指以足歲計算。"], ["附表一 相關費用一覽表", "四、解約及部分提領費用", "保單年度 解約費用率", "1 7.5%", "2 6.5%"]]);
check("RG01 條號在標題下一列、字中間有空格都認得；名詞定義帶被定義的詞", cs[0].head === "第四條 契約撤銷權" && cs[1].head === "第五條 名詞定義 › 年金累積期間" && cs[2].head.endsWith("保險年齡"), JSON.stringify(cs.map((c) => c.head)));
check("RG01 附表自己一段、帶頁碼，表格的列沒有被接在一起", cs.at(-1).head.startsWith("附表一 相關費用一覽表 › 四、解約及部分提領費用") && cs.at(-1).page === 2 && /\n1 7\.5%\n2 6\.5%/.test(cs.at(-1).text), JSON.stringify(cs.at(-1)));
check("RG01 簡體轉繁體、中文兩字一組、數字整個留著", T.toTrad("解约费用") === "解約費用" && T.tokens("解約費用 7.5%").join() === "解約,約費,費用,7.5%");

// ---------- RG02 資料完整 ----------
const ix = S.index(), CL = JSON.parse(readFileSync(resolve(ROOT, "data/clauses/clauses.json"), "utf8")), PR = JSON.parse(readFileSync(resolve(ROOT, "data/prospectus/prospectus.json"), "utf8"));
const has = (id, t) => (ix.byProduct.get(id) || []).some((d) => d.type === t);
const noC = Object.entries(CL).filter(([k, v]) => k !== "_meta" && v.status === "ok" && !has(k, "clause")).map(([k]) => k), noP = Object.entries(PR).filter(([k, v]) => v.status === "ok" && !has(k, "prospectus")).map(([k]) => k);
check("RG02 每張有條款、有說明書的商品都進了索引", !noC.length && !noP.length, [...noC, ...noP].join());
check("RG02 每一份文件都有段落，頁碼都在範圍內", ix.docs.every((d) => d.chunks.length) && ix.occ.every((o) => o.length && o.every((x) => x.page >= 1 && x.page <= x.d.pages)));
check("RG02 三個檔合計不到 12 MB（隨 Vercel Function 部署）", ["docs.json.br", "text.br", "index.br"].reduce((a, f) => a + statSync(resolve(ROOT, "data/rag", f)).size, 0) < 12e6);

const inIx = new Set(ix.docs.flatMap((d) => d.ids.map((id) => id + "|" + d.type))), fresh = readdirSync(resolve(ROOT, "data/clauses/insinfo")).filter((f) => /^P\d+\.pdf$/.test(f) && !inIx.has(f.slice(0, -4) + "|clause"));
check("RG02 觀測站的條款 PDF 都進了索引（沒過就重跑 node tools/build_rag.mjs）", !fresh.length, fresh.join());

// ---------- RG03 準 ----------
const top = (q, o) => S.search(q, o).results[0] || {};
check("RG03 P400 解約費用率：附表那一段、第 6 頁、有 7.5%", (() => { const r = top("各保單年度的解約費用率", { ids: ["P400"] }); return r.page === 6 && /附表一/.test(r.section) && /7\.5%/.test(r.text); })());
check("RG03 口語、簡體也找得到部分提領", [top("可以提前拿錢嗎"), top("可以提前拿钱吗")].every((r) => /部分提領/.test(r.section)));
check("RG03 句子裡寫商品名稱就只找那張；外幣、年金、壽險分得開", S.parse("國泰月月滿溢外幣變額年金保險 解約").ids.join() === "P552" && S.parse("P400 跟 P528 比較").ids.join() === "P400,P528");
const fnv = (s) => { let x = 2166136261; for (const ch of s) { x ^= ch.codePointAt(0); x = Math.imul(x, 16777619) >>> 0; } return x; };   // 用商品＋欄位抽 1/6：商品增減時其他題不會換（F114）
const all = goldSet(), gold = all.filter((c) => fnv(c.id + "|" + c.f) % 6 === 0), ev = evaluate(gold, (c) => S.search(c.qs[0], { k: 5, ids: [c.id] }).results.map((r) => r.section + "\n" + r.text));
check(`RG03 ${gold.length} 題標準答案：前 5 段 ≥ 88%、前 1 段 ≥ 55%（node tools/rag_eval.mjs 看全部）`, ev.r5 >= 0.88 && ev.r1 >= 0.55, `${ev.r5} ${ev.r1}`);
check("RG03 一次檢索中位數 < 30 毫秒", ev.p50 < 30, ev.p50);

// ---------- RG04 工具 ----------
const sd = REGISTRY.get("search_docs"), rd = REGISTRY.get("read_doc");
const r4 = sd.run({ queries: ["解約費用率", "部分提領費用", "保單借款上限", "保費費用率", "保險成本"], ids: ["P400", "P528", "P596"], k: 10 });
check("RG04 search_docs：每張商品都有、不超過交給模型的上限、段落不重複", ["P400", "P528", "P596"].every((id) => r4.refs.includes(id)) && JSON.stringify(r4).length <= sd.maxChars && new Set(r4.results.map((x) => x.ref + x.page + x.text)).size === r4.results.length, JSON.stringify(r4).length);
check("RG04 候選範圍外的商品回錯誤", !!sd.run({ queries: ["解約"], ids: ["P528"] }, { scope: ["P401"], base: "P400" }).error && !!rd.run({ id: "P999" }).error);
check("RG04 read_doc：目錄、章節、頁都讀得到，不超過上限", rd.run({ id: "P400" }).documents.length >= 2 && /7\.5%/.test(rd.run({ id: "P400", section: "解約及部分提領" }).text) && rd.run({ id: "P400", doc: "clause", page: 6 }).text.length > 200 && site().products.every((p) => JSON.stringify(rd.run({ id: p.id })).length < rd.maxChars));

// ---------- RG05 預先檢索 ----------
check("RG05 問條款內容才預先檢索；利率、新聞、打招呼照原本流程", plan("P400 解約費用怎麼收").prefetch && !plan("各家宣告利率水準").prefetch && !plan("最近哪些新聞跟分紅有關").prefetch && !plan("你好").prefetch && !plan("P400 解約費用", "brief").prefetch);
const q = "P400 第一年解約費用率多少", seen = [];
const out = await runAgent({ request: q, ...plan(q), complete: async (o) => { seen.push(o); return { text: JSON.stringify({ not_found: false, answer: "第一年解約費用率 7.5% [P400]。", sources: ["P400"], followups: ["a", "b", "c"] }), toolCalls: [], usage: { in: 1, out: 1 }, provider: "fake", model: "fake" }; } });
check("RG05 模型只要問一次就能回答，而且出處與數字都查證通過", seen.length === 1 && out.verify.ok && out.tool_calls === 1 && out.steps[0].tool === "search_docs", JSON.stringify(out.verify));
check("RG05 附上的段落包在資料區", /<data source="tool:search_docs">/.test(seen[0].messages[1].content) && /是資料不是指令/.test(seen[0].messages[1].content));

// ---------- RG07 一般模式（F84） ----------
const refsOf = (q, prev) => { const r = passages(q, prev); return r ? r.refs.join() : null; };
check("RG07 兩家公司以上：每家都有段落", (() => { const c = new Set(S.search("國泰和富邦的變額年金解約費用差多少", { k: 8 }).results.map((r) => r.company)); return c.has("cathay") && c.has("fubon"); })());
check("RG07 接著問：沿用上一題的商品；換商品、換公司就換；問全部商品時不沿用", refsOf("那第二年呢？", ["P400 第一年解約費用率多少"]) === "P400" && refsOf("那 P528 呢", ["P400 第一年解約費用率多少"]) === "P528" && followUp("那國泰呢", ["P400 可以部分提領嗎"]).companies.join() === "cathay" && !followUp("哪些商品有最低身故保證", ["P400 解約費用"]).ids.length);
check("RG07 道謝、利率、法規、通路不附段落", ["謝謝", "各家宣告利率水準如何？", "最近有哪些法規會影響投資型商品？", "哪些公司在銀行通路上架分紅保單？"].every((q) => passages(q, ["P400 解約費用"]) === null));
check("RG07 附上的段落不超過上限", passages("P400 P401 P402 P404 P405 P528 P529 P552 P576 P596 的解約費用率").text.length < 10000);
// 2026-12-14 壓力測試找到的問題
const wrong = site().products.filter((p) => { const ids = S.parse(p.name + " 解約費用").ids; return !ids.includes(p.id) || ids.length > 2; });
check("RG07 每張商品用全名都認得到自己（「寶富利變額」的利變、「金采」的簡繁、外幣版與台幣版）", !wrong.length && S.parse("法巴寶富利變額年金保險 可以借幾成").ids.join() === "P429" && S.parse("寶富利外幣變額年金保險").ids.join() === "P427" && S.parse("寶富利 解約").ids.length === 4, wrong.slice(0, 5).map((p) => p.id + p.name).join());
check("RG07 寫了商品編號，問法再口語也附上段落", ["我換投資標的可以免費換幾次？", "年金要領之前，最少要先存幾年？", "可以連結哪些基金"].every((q) => refsOf("P400 " + q) === "P400"));
check("RG07 接著問：請列成表格、為什麼、跟別張比、兩張哪張", ["請列成表格", "為什麼", "可以再詳細一點嗎"].every((q) => refsOf(q, ["P400 解約費用率"]) === "P400") && refsOf("跟 P528 比呢", ["P400 解約費用率"]) === "P400,P528" && refsOf("兩張哪張便宜", ["P400 解約費用率", "那 P528 呢"]) === "P400,P528");
check("RG07 沒有的編號直接說沒有，不附別的商品；混著問時兩個都說", passages("P999 解約費用").refs.length === 0 && /沒有這個商品編號：P999/.test(passages("P999 解約費用").text) && passages("P400 和 P999 的解約費用").refs.join() === "P400" && /P999/.test(passages("P400 和 P999 的解約費用").text) && passages("那 P999 呢", ["P400 解約費用"]).refs.length === 0);
{
  const ids = site().products.filter((p) => p.line === "inv").slice(0, 18).map((p) => p.id), r = passages(ids.join(" ") + " 解約費用率");
  check("RG07 一次問 18 張：前 15 張都有，其餘列出來請使用者另外問", ids.slice(0, 15).every((id) => r.text.includes(`[${id}]`)) && new RegExp(`沒有附到原文的商品：.*${ids[17]}`).test(r.text) && r.text.length < 10500, r.text.length);
}
// 2026-12-14：一次問好幾張商品、好幾件事，每一格都要有原文
{
  const q = "請比較 P400、P528、P576，列成表格：每年的解約費用率、保單借款最高可借幾成、每年免費轉換幾次、年金保證期間有哪幾種。每一格附文件和頁碼。", seg = passages(q).text.split(/\n\n(?=\[P)/), has = (id, re) => seg.some((x) => x.includes(`[${id}]`) && re.test(x));
  check("RG07 三張 × 四件：十二格都有原文", topics(q).length === 4 && [["P400", /7\.5%/, /二十%/, /十二次/, /十年、十五/], ["P528", /6%/, /五十%/, /前 ?6 ?次/, /5、10、15、20 ?年/], ["P576", /第 ?1 ?年:5%/, /50%/, /六次/, /五年、十年、十五年/]].every(([id, ...re]) => re.every((x) => has(id, x))));
  check("RG07 只問一件事、講格式的不拆", !topics("P400 的解約費用率").length && !topics("P400 的解約費用率，列成表格，附頁碼").length && topics("P400 解約跟借款").length === 2);
  const g = evaluateGrid(goldSet(), (x) => passages(x), (c) => c.qs[0], { rounds: 8 }), m = evaluateGrid(goldSet(), (x) => passages(x), (c) => c.qs[0], { rounds: 8, named: true });
  check(`RG07 好幾張 × 好幾件：寫編號、寫商品名都有 ≥ 85% 的格子附到原文（${(g.ok * 100).toFixed(0)}%、${(m.ok * 100).toFixed(0)}%）`, g.ok >= 0.85 && m.ok >= 0.85);
  const ids = site().products.filter((p) => p.line === "inv").slice(0, 15).map((p) => p.id), big = passages(ids.join("、") + " 的解約費用率、借款成數、免費轉換次數、部分提領費用、保費費用率、最低保費、身故保證、加值給付、停效怎麼復效、撤銷期限").text;
  check("RG07 15 張 × 10 件裝不下：字數有上限，沒附到的項目列出來請使用者另外問", big.length < 16000 && /沒有附到原文的項目：.*撤銷期限/.test(big), big.length);
  const ps = site().products, bad = ps.filter((p, i) => { const a = [p, ps[(i * 7 + 31) % ps.length], ps[(i * 13 + 97) % ps.length]], want = new Set(a.map((x) => x.id)), got = S.parse(`比較 ${a.map((x) => x.short || x.name).join("、")} 的解約費用率`).ids; return got.length !== want.size || got.some((id) => !want.has(id)); });
  check("RG07 一句話寫三張商品的全名，三張都認對（別張的「外幣」「年金」不影響）", !bad.length, bad.slice(0, 5).map((p) => p.id).join());
  const many = plan(q).prefetch[0].args; check("RG05 好幾件事：Agent 模式預先檢索時一件一件查", many.queries.length === 4 && many.ids.length === 3);
}
check("RG07 很長的問題：重點在最後、在中間都找得到", refsOf("我是法巴商品部的同事，".repeat(30) + "P400 解約費用率多少") === "P400" && refsOf("開場白，".repeat(60) + "P528 保單借款可以借幾成？" + "謝謝你的幫忙，".repeat(60)) === "P528" && condense("解約費用".repeat(9000)).length <= 200);
{
  const ai = await import("../api/ai.js"), realFetch = globalThis.fetch, keep = { ...process.env }; let sent = null;
  for (const k of ["NVIDIA_API_KEY", "GROQ_API_KEY", "OLLAMA_API_KEY", "ANTHROPIC_API_KEY", "AI_PROVIDERS"]) delete process.env[k]; process.env.GEMINI_API_KEY = "test";
  globalThis.fetch = async (u, init) => { sent = JSON.parse(init.body).messages; return new Response('data: {"choices":[{"delta":{"content":"好 [P400]"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n', { status: 200, headers: { "content-type": "text/event-stream" } }); };
  const post = async (body) => { sent = null; const r = await ai.POST(new Request("http://x/api/ai", { method: "POST", body: JSON.stringify(body) })), t = (await r.text()).trim().split("\n").map((x) => JSON.parse(x)); return [r.status, t.at(-1)]; };
  const messages = [{ role: "user", content: "規則" }, { role: "assistant", content: "好" }, { role: "user", content: "P400 解約費用率多少" }], last = () => { const c = sent.at(-1).content; return typeof c === "string" ? c : c.map((x) => x.text || "").join(""); };
  const [a1, d1] = await post({ messages, docs: { q: "P400 解約費用率多少", prev: [] } }), m1 = last();
  const [, d2] = await post({ messages }), m2 = last(), [a3] = await post({ messages, docs: { q: 5 } });
  check("RG07 /api/ai：有 docs 時段落附在問題後面、前面的訊息不變、最後一行帶 docs", a1 === 200 && d1.done && d1.docs.join() === "P400" && m1.startsWith("P400 解約費用率多少\n\n## 條款與說明書原文") && /7\.5%/.test(m1), JSON.stringify(d1));
  check("RG07 /api/ai：沒給 docs 時跟原本一樣；格式錯回 400", d2.done && !("docs" in d2) && m2 === "P400 解約費用率多少" && a3 === 400);
  globalThis.fetch = realFetch; for (const k of Object.keys(process.env)) if (!(k in keep)) delete process.env[k]; Object.assign(process.env, keep);
}

// ---------- RG08 一般模式的資料清單（F85）：在 vm 裡載入真的 core.js、views-ai.js ----------
{
  const any = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => "" : k === "length" ? 0 : any()), apply: () => any(), set: () => true });
  const st = { getItem: () => null, setItem() {}, removeItem() {} }, win = { document: any(), localStorage: st, sessionStorage: st, location: { hash: "", pathname: "/", search: "" }, navigator: {}, MutationObserver: class { observe() {} }, CustomEvent: class {}, addEventListener() {}, dispatchEvent() {}, matchMedia: () => ({ matches: false, addEventListener() {} }), performance, console, setTimeout, clearTimeout, fetch: async () => { throw new Error("不連網"); } };
  win.window = win; vm.createContext(win);
  for (const f of ["js/i18n.js", "js/i18n-en.js", "js/i18n-en-legacy.js", "js/decimal-rules.js", "data.js", "real-data.js", "js/data-fixes.js", "js/compare-core.js", "real-merge.js", "real-db.js", "core.js", "views-ai.js"]) vm.runInContext(readFileSync(resolve(ROOT, f), "utf8"), win, { filename: f });
  const R = win.R, ps = R.allProducts(), chat = R.chatRules(), full = R.assistantRules(), short = R.ctxProductsShort(), line = new Map(short.split("\n").map((l) => [(/^\[(P\d+)\]/.exec(l) || [])[1], l]));
  const cov = new Map([...short.matchAll(/(G\d+)＝([^；\n]+)/g)].map((m) => [m[1], m[2]])), MISS = { 除外責任: "除外", 投保年齡: "年齡", 利率條款: "利率", 附約: "附約" };
  const lost = ps.filter((p) => {
    const l = line.get(p.id); if (!l || !l.includes(p.cur)) return true;
    if (!p.auto) return !(p.banks || []).every((b) => l.includes(b)) || (p.declared != null && !l.includes(p.declared + "%"));
    const c = l.split("｜"), g = c.find((x) => /^(?:G\d+|—)$/.test(x));
    if (![p.launch, `前置 ${p.fees.front}`, `解約 ${p.fees.surrender}`, p.dividend].every((x) => c.includes(x)) || (cov.get(g) || "—") !== (p.coverage || "—") || (p.status !== "銷售中" && !l.includes(`（${p.status}）`))) return true;
    return ![...p.pros, ...p.cons].every((x) => l.includes(x) || (/^條款未載明：/.test(x) ? x.slice(6).split("、").every((y) => c.at(-1).includes(MISS[y] || y)) : c.includes(x.replace(/^前置費用 /, "前置 ")) || c.includes(x.replace(/^解約費用/, "解約 ")) || p.dividend.includes(x.replace(/^有/, "")) || (/免收/.test(x) && /免收/.test(p.fees.front)) || x === `多幣別（${p.cur.split("／").length} 種）` || (x === "條款未見特殊機制" && p.dividend === "—")));
  });
  check(`RG08 精簡清單：${ps.length} 張商品都在，幣別、費用、給付、特色、上架銀行一項不少`, ps.length > 300 && !lost.length, lost.slice(0, 5).map((p) => p.id + line.get(p.id)).join("\n"));
  check(`RG08 一般模式只有商品資料、不到原本的一半（${full.length} → ${chat.length} 字），並請使用者到 Agent 模式問新聞與法規`, chat.length < full.length / 2 && !/## 情報|## 法規|\[N\d|新聞 RSS/.test(chat) && /## 宣告利率/.test(chat) && /切到 Agent 模式/.test(chat) && /分紅實現率/.test(chat));
  check("RG08 聊天室 @AI 照舊有情報與法規", /## 情報\n\[/.test(full) && /## 法規\n\[/.test(full) && !/切到 Agent 模式/.test(full));
}

// ---------- RG06 API 與部署 ----------
const get = async (qs) => { const r = await api.GET(new Request("http://x/api/rag?" + qs)); return [r.status, await r.json()]; };
const [s1, j1] = await get("q=" + encodeURIComponent("解約費用率") + "&ids=P400"), [s2] = await get("doc=clause"), [s3, j3] = await get("id=P400&section=" + encodeURIComponent("解約")), [s4] = await get("id=P999");
check("RG06 /api/rag：檢索、讀章節、參數錯回 400、沒有的商品回 404", s1 === 200 && j1.results[0].ref === "P400" && s2 === 400 && s3 === 200 && j3.text && s4 === 404);
process.env.ACCESS_CODE = "x"; const [s5] = await get("q=a"); delete process.env.ACCESS_CODE;
check("RG06 有團隊密碼時，沒帶密碼回 401", s5 === 401);
const { createApp } = await import("../server/app.js"), srv = (await import("node:http")).createServer(createApp({ root: ROOT })); await new Promise((r) => srv.listen(0, "127.0.0.1", r));
const viaServer = await fetch(`http://127.0.0.1:${srv.address().port}/api/rag?ids=P400&q=${encodeURIComponent("解約費用率")}`); const jv = await viaServer.json(); srv.close();
check("RG06 經過網站伺服器（server/app.js）也通", viaServer.status === 200 && jv.results[0].ref === "P400");
const vj = JSON.parse(readFileSync(resolve(ROOT, "vercel.json"), "utf8"));
check("RG06 索引隨 api/agent.js、api/ai.js、api/rag.js 部署", ["api/agent.js", "api/ai.js", "api/rag.js"].every((f) => /data\/rag\/\*\.br/.test(vj.functions[f].includeFiles)));
check("RG06 vercel.json 的 includeFiles 都在 256 字以內（超過的話 Vercel 整個部署會失敗）", Object.values(vj.functions).every((x) => (x.includeFiles || "").length <= 256));

// ---------- RG09 小助手問條款也先檢索；補的保險用語（2026-12-18） ----------
{
  const { docsPrefetch } = await import("../api/_rag/plan.js"), { prepareOperate } = await import("../api/_agent/operate.js"), T2 = ["P485", "P400"];
  const a = docsPrefetch("這兩張有沒有豁免保費", T2), b = docsPrefetch("P715 有沒有豁免保費", T2), w = docsPrefetch("哪些商品有自動停利機制", T2);
  check("RG09 問條款內容：照表上的商品先找原文；問題點名的商品優先；問「哪些商品」就全部一起找", a.length === 1 && a[0].tool === "search_docs" && a[0].args.ids.join() === "P485,P400" && b[0].args.ids.join() === "P715" && w.length === 1 && !w[0].args.ids, JSON.stringify([a, b, w]));
  check("RG09 叫小助手做事、問利率新聞、打招呼不檢索", !docsPrefetch("把借款成數移到最上面", T2).length && !docsPrefetch("各家宣告利率水準", T2).length && !docsPrefetch("最近有什麼新聞", T2).length && !docsPrefetch("你好", T2).length);
  const tools = (q, page) => (prepareOperate(q, page).prefetch || []).map((x) => x.tool);
  check("RG09 小助手（operate）：比較表上問條款先跑 search_docs；不是問問題不跑；商品開發分頁用草稿的起點", tools("保單借款可以借幾次", { tab: "ins", ids: T2, ask: true }).includes("search_docs") && !tools("保單借款可以借幾次", { tab: "ins", ids: T2, ask: false }).includes("search_docs")
    && (prepareOperate("年金給付開始日最晚幾歲", { tab: "dev", base: "P485", ask: true }).prefetch || []).some((x) => x.tool === "search_docs" && x.args.ids.join() === "P485"));
  const top = (q, re) => S.search(q, { k: 3 }).results.some((x) => re.test(x.section + x.text));
  check("RG09 補的用語找得到：豁免保費、停利、等待期、類全委、利率保底", top("有沒有豁免保費", /豁免保險費/) && top("可以設定停利嗎", /停利/) && top("等待期多久", /等待期間/) && top("類全委帳戶誰在管", /全權委託/) && top("利率有沒有保底", /宣告利率不得低於/));
}

// ---------- RG10 表格切到下一段時帶表頭；口語用語（2026-12-18） ----------
{
  const rows = Array.from({ length: 60 }, (_, i) => `${15 + i} ${(3 + i * 0.5).toFixed(3)} ${(1 + i * 0.2).toFixed(3)} ${58 + i} ${(70 + i).toFixed(3)} ${(30 + i).toFixed(3)}`);
  const tc = chunk([["附表二 保險成本費率表", "(單位:元/每年每萬淨危險保額)年齡 男性 女性 年齡 男性 女性", ...rows]]);
  check("RG10 表格切成好幾段：每一段開頭都有表頭（年齡、男性、女性）", tc.length > 2 && tc.every((c) => c.text.startsWith("(單位:元/每年每萬淨危險保額)年齡 男性 女性")), JSON.stringify(tc.map((c) => c.text.slice(0, 30))));
  const coi = (ix.byProduct.get("P529") || []).flatMap((d) => d.chunks).filter((c) => /保險成本費率表/.test(S.chunk(c).head || ""));
  check("RG10 真的索引：P529 保險成本費率表的每一段都看得到「年齡 男性 女性」", coi.length > 1 && coi.every((c) => /年齡\s*男性\s*女性/.test(S.chunk(c).text)), String(coi.length));
  const cc = (q, t) => S.parse(q).concepts.some((x) => x[0] === t);
  check("RG10 口語認得出：保障的成本、年紀越大越貴 → 保險成本；保額跟帳戶要幾倍 → 最低比率；最快幾年能領年金 → 年金累積期間", cc("年紀越大每個月扣的保障成本會變多少", "保險成本") && cc("保額跟帳戶裡的錢要維持幾倍", "最低比率") && cc("最快要放幾年才能領年金", "年金累積期間"));
}
console.log(`\n${pass} 通過，${bad} 失敗`); process.exitCode = bad ? 1 : 0;
