// 驗證 js/api.js 在 mock 模式下的輸出。執行：node tools/test_api.js
const fs = require("fs");
const vm = require("vm");
const ctx = { window: {}, console, setTimeout, Date, JSON, Math, Number, String, Object, Array, Set, Promise };
ctx.localStorage = { getItem: () => null, setItem: () => {} };
ctx.CustomEvent = function () {};
ctx.window.dispatchEvent = () => {};
vm.createContext(ctx);
["mock/mock-db.js", "js/api.js", "js/roles.js"].forEach((f) => vm.runInContext(fs.readFileSync(f, "utf8"), ctx));
const A = ctx.window.API;
let fails = 0;
const check = (name, cond, info) => { console.log((cond ? "PASS " : "FAIL ") + name + (info ? "  " + info : "")); if (!cond) fails++; };

// 搜尋（F86 編號、F87 規則）：用真實商品跑
const sx = { window: {}, console }; sx.window.window = sx.window; vm.createContext(sx);
["real-data.js", "js/s2t.js", "js/search.js", "js/decimal-rules.js", "js/compare-core.js"].forEach((f) => vm.runInContext(fs.readFileSync(f, "utf8"), sx));
const CO = { cardif: "法巴人壽", cathay: "國泰人壽", fubon: "富邦人壽", kgi: "凱基人壽", taiwanlife: "台灣人壽", nanshan: "南山人壽", skl: "新光人壽", transglobe: "全球人壽", firstlife: "第一金人壽", tcblife: "合庫人壽", aia: "友邦人壽", chubb: "安達人壽", farglory: "遠雄人壽" };
const RP = (function find(o, d) { for (const k of Object.keys(o)) { const v = o[k]; if (Array.isArray(v) && v[0] && v[0].id === "P400") return v; if (v && typeof v === "object" && d < 2 && k !== "window") { const r = find(v, d + 1); if (r) return r; } } })(sx.window, 0)
  .map((p) => ({ id: p.id, name: p.short && p.auto ? p.short : p.name, co: p.co, co_name: CO[p.co] || p.co, line: p.line, cur: p.cur }));
const find = (q) => sx.SEARCH.rank(RP, q), ids = (q) => find(q).map((p) => p.id), same = (...qs) => qs.every((q) => ids(q).length && [...ids(q)].sort().join() === [...ids(qs[0])].sort().join());
check("F86 商品編號：大小寫、全形、空白、只打數字都找得到", ["P689", "p689", "Ｐ６８９", " P 689 ", "689"].every((q) => ids(q)[0] === "P689" && ids(q).length === 1), ids("689").join());
check("F86 打一部分列出開頭相同的；沒有的編號找不到", ids("P68").length === 10 && ids("P68").every((x) => x.startsWith("P68")) && !ids("P999").length && !ids("P6899").length);
check("F86 好幾個編號就列出這幾張；編號可以跟其他條件一起打", ids("P689 P400").sort().join() === "P400,P689" && ids("富邦 P689").join() === "P689" && ids("富邦P689").join() === "P689" && !ids("國泰 P689").length);
const CF = JSON.parse(fs.readFileSync("data/compare-fields.json", "utf8"));
sx.SEARCH.codes = Object.fromEntries(sx.window.REAL_DATA.products.map((p) => [p.id, (sx.CompareCore || sx.window.CompareCore).productCodes(p, CF[p.id])]).filter((x) => x[1].length));
check("F86 商品代碼：大小寫都可以、打前幾碼也可以、跟公司一起打", ids("XA0092").join() === "P400" && ids("xa0092").join() === "P400" && ids("XA00").includes("P400") && ids("法巴 XA0092").join() === "P400" && !ids("國泰 XA0092").length && ids("NUPW0501").join() === "P722" && ids("202131MZ1A21B23B11Z10000000").join() === "P722" && ids("XA0092 P689").length === 2);
check("F86 每一張有代碼的商品都找得到，而且排第一", Object.keys(sx.SEARCH.codes).length > 280 && Object.entries(sx.SEARCH.codes).every(([id, cs]) => cs.every((c) => { const r = find(c)[0]; return r && sx.SEARCH.codes[r.id].includes(c); })), Object.entries(sx.SEARCH.codes).filter(([, cs]) => cs.some((c) => !find(c).length || !sx.SEARCH.codes[find(c)[0].id] || !sx.SEARCH.codes[find(c)[0].id].includes(c))).map((x) => x.join(":")).join(" ").slice(0, 300) || `${Object.keys(sx.SEARCH.codes).length} 張`);
const all = (q, f) => find(q).length > 0 && find(q).every(f), usd = (p) => /USD/.test(p.cur) || /美元/.test(p.name);
check("F87 多個詞一起找：每個都要符合，順序與空格不影響", all("國泰 美元", (p) => p.co === "cathay" && usd(p)) && same("國泰 美元", "美元 國泰", "國泰美元", "國泰、美元") && all("美元 分紅", (p) => usd(p) && (p.line === "par" || /分紅/.test(p.name))), `國泰美元=${ids("國泰 美元").length} 美元分紅=${ids("美元 分紅").length}`);
check("F87 公司找得齊：富邦全部都列出來", ids("富邦").length === RP.filter((p) => p.co === "fubon").length && same("富邦", "富邦人壽", "fubon"), String(ids("富邦").length));
check("F87 簡體、口語、簡稱", same("變額年金", "变额年金") && same("美元", "美金", "usd") && same("法巴", "法國巴黎人壽", "法国巴黎人寿") && same("利變", "利率變動型") && same("台幣", "臺幣", "新台幣") && same("美元 分紅", "美元分紅保單"));
check("F87 用完整名稱找得到每一張，而且排第一（同名的除外）", RP.every((p) => { const r = find(p.name); return r.length && r[0].name === p.name; }), RP.filter((p) => (find(p.name)[0] || {}).name !== p.name).slice(0, 3).map((p) => p.id).join());
check("F87 開頭相同的排在中間才有的前面；沒打字就是全部、順序不變", find("享富足")[0].name.startsWith("享富足") && ids("").join() === RP.map((p) => p.id).join() && !ids("查無此商品名").length);
const mk = sx.SEARCH.mark;
check("F87 標示符合的字；編號不標、HTML 會跳脫", mk("美元分紅終身", "美金 分紅") === '<mark class="hit">美元分紅</mark>終身' && mk("变额年金", "變額") === '<mark class="hit">变额</mark>年金' && mk("尊榮紅富", "P689") === "尊榮紅富" && mk("<b>美元", "美元") === '&lt;b&gt;<mark class="hit">美元</mark>');
check("F87 一般文字（情報、法規）：標題有寫的分數比較高；英文要從字首開始", sx.SEARCH.text("宣告利率 國泰", "國泰調升宣告利率") > sx.SEARCH.text("宣告利率 國泰", "調升宣告利率", "國泰") && !sx.SEARCH.text("aud", "fraud") && sx.SEARCH.text("宣告利率 國泰", "宣告利率調升", "", ["cathay"]) > 0);
if (fs.existsSync("api/_rag/s2t.js")) { const a = fs.readFileSync("api/_rag/s2t.js", "utf8"), g = sx.S2T; check("F87 簡轉繁的字表跟 api/_rag/s2t.js 一樣", a.includes(`"${g.FROM}"`) && a.includes(`"${g.TO}"`)); }

(async () => {
  for (const r of A.ROLES) {
    const h = (await A.getHome(r)).data;
    const need = ctx.window.ROLE_CONFIG[r].widgets.filter((w) => !["kpis", "highlights"].includes(w));
    const missing = need.filter((w) => !(w in h.widgets));
    check(`home ${r}`, h.kpis.length >= 3 && h.highlights.length >= 4 && missing.length === 0,
      `kpis=${h.kpis.length} highlights=${h.highlights.length} missing=[${missing}]`);
  }
  const ch = (await A.getHome("channel")).data.widgets;
  check("A1 華南投資型占比", ch.focus_bank_mix.bank_name === "華南銀行" &&
    ch.focus_bank_mix.series.slice(-1)[0].shares.investment === 27.7, "09 月=" + ch.focus_bank_mix.series.slice(-1)[0].shares.investment);
  check("A1–A4 警示", ch.alerts.length === 4, "alerts=" + ch.alerts.length);
  const diff = (await A.diffProduct("r_allianz_inv")).data;
  check("安聯版本差異 3 欄", diff.length === 3, diff.map((d) => d.field).join(","));
  const t = (await A.salesTrend({ bank_id: "b_tcb", line: "mortgage_term" })).data.slice(-1)[0];
  check("A3 合庫房貸 9 月件數", t.policies === 106, "policies=" + t.policies);
  const h = await A.createHandoff({ event_id: "evt_mock_01", from_role: "pm", to_role: "actuary", note: "test" });
  const inbox = (await A.listHandoffs({ to_role: "actuary" })).data;
  check("交辦 PM → 精算", inbox.some((x) => x.id === h.data.id), "inbox=" + inbox.length);
  try { await A.compare(["only_one"]); check("compare 錯誤處理", false); }
  catch (e) { check("compare 錯誤處理", e.code === "bad_request"); }
  console.log(fails ? `\n${fails} 項失敗` : "\n全部通過");
  process.exit(fails ? 1 : 0);
})();
