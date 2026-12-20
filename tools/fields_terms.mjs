/* tools/fields_terms.mjs — 讀條款與商品說明書：保障、年金、投保規則、標的（F76；由 tools/extract_fields.mjs 呼叫）
 * 規則的寫法同 tools/fields_fees.mjs：讀不到或讀不確定回 null，不猜。 */
import { num, N, CUR, CURS, trim0, comma, money, NOT_OFFERED, mainCur, pick, pcts, range, feeAmounts, feeTable, docCurrency, illustrationTables, scenarioHeads } from "./fields_fees.mjs";

const isVA = (p) => /年金/.test(p.sub);
const isLife = (p) => !isVA(p);
const TYPE = "(甲|乙|丙|丁|戊)型";

// ---------- 身故給付型態（變額壽險、變額萬能壽險） ----------
/** 一種型態的給付公式 → { items 取大的項目, sum 保額＋帳戶, ded 提領從保額扣（保險金扣除額）, dist 撥回從保額扣 }；看不懂回 null */
function formula(s) {
  const ratio = /保價乘數|最低比率保額|保價係數|門檻保額/.test(s), paid = /(?:累積所繳|總繳)保險費扣除(?:累積部分提領|總部分提領)/.test(s);
  const f = { ded: /扣除保險金扣除額/.test(s), dist: /扣除累積收益分配及資產提減/.test(s), ratio, paid };
  if (!/基本保額/.test(s)) return null;
  if (/^(?:本契約之)?基本保額。?$/.test(s) || /(?:兩者金額之和|兩者之和|基本保額兩者之和)/.test(s)) return { ...f, sum: true, items: ["保額＋帳戶", ...(ratio ? ["帳戶×最低比率"] : [])] };
  if (!/扣除(?:當日)?保單帳戶價值|保單帳戶價值之較大者|最大者|較大(?:者|值|之金額)/.test(s)) return null;
  return { ...f, sum: false, items: ["保額", ratio ? "帳戶×最低比率" : "帳戶", ...(paid ? ["已繳−提領"] : [])] };
}
/** 各型態 → { a, b, types:[{ name, …formula }] } */
export function deathTypes(doc, p) {
  if (isVA(p)) return null;
  let h = doc.find(/淨危險保額:係指/);
  if (h && /^保險金額扣除保單帳戶價值/.test(doc.t.slice(h.b, h.b + 20))) h = doc.find(/保險金額:係指/);   // 凱基 P605、P629…：公式寫在「保險金額」
  if (h) {
    const e = doc.find(/前(?:二目|述)?所稱「(?:保價係數|最低比率)」係指|[一二三四五六七八九十]{1,3}、「?[^、。,:()]{2,14}」?[:：]係指|訂立本契約時,以/, h.b, h.b + 1200), b = e ? e.a : h.b + 900, s = doc.t.slice(h.b, b).replace(/前述投資標的之收益分配[^。]*。/g, "");
    const ms = [...s.matchAll(new RegExp(`\\([一二三]\\)(?:保險型態為「)?${TYPE}(?:」,保險金額係指|[:：](?:係指)?)`, "g"))], types = [];
    const one = s.match(/^丙型保險型態之淨危險保額,其計算方式為/);
    if (ms.length) ms.forEach((m, i) => types.push({ name: m[1] + "型", s: s.slice(m.index + m[0].length, i + 1 < ms.length ? ms[i + 1].index : undefined) })); else types.push({ name: one ? "丙型" : "單一型", s });
    const out = types.map((t) => { const f = formula(t.s.replace(/^淨危險保額為/, "")); return f && { name: t.name, ...f }; });
    return out.every(Boolean) ? { a: h.a, b, types: out } : null;
  }
  // 富邦沒有條款檔：說明書「保險費交付及基本保額變更的限制」寫了甲型、乙型各自的給付金額
  const x = doc.find(/一、投保甲型者:該金額係指基本保額與「保單帳戶價值加計當次預定投資保費金額」兩者之較大值/), y = x && doc.find(/二、投保乙型者:該金額係指基本保額與「保單帳戶價值加計當次預定投資保費金額」兩者之和。/, x.b, x.b + 400);
  return y ? { a: x.a, b: y.b, types: [{ name: "甲型", items: ["保額", "帳戶"], sum: false }, { name: "乙型", items: ["保額＋帳戶"], sum: true }] } : null;
}
const perType = (types, f) => (types.length === 1 ? f(types[0]) : types.every((t) => f(t) === f(types[0])) ? f(types[0]) : types.map((t) => `${t.name} ${f(t)}`).join("／"));
export function deathType(doc, p) {
  const d = deathTypes(doc, p); if (!d) return null;
  const t = d.types.map((x) => `${x.name}（${x.sum ? x.items.join("・") : x.items.join("・")}${x.items.length > 1 ? "取大" : ""}${x.dist ? "，扣撥回" : ""}）`);
  return { a: d.a, b: d.b, v: d.types.map((x) => [x.name, x.sum]), display: t.join("／") };
}
export function deathFloor(doc, p) {
  const d = deathTypes(doc, p); if (!d) return null;
  // 最低比率表（12 張都一樣）：條款有印才放
  const r = doc.find(/(?:三十|30)歲(?:以下)?者?[:：為]?(?:百分之一百九十|190%)/), detail = [];
  if (r) { const rows = [...doc.t.slice(Math.max(0, r.a - 60), r.b + 560).matchAll(/在?(?:(滿十五足歲)?[^,。:]{0,12}?([一二三四五六七八九十]+|\d{2})歲以上[,、]?)?(?:([一二三四五六七八九十]+|\d{2})歲(以下)?)?者?[:：為]?(?:百分之([一二三四五六七八九十百零]+)|(\d{3})%)/g)].map((m) => [m[2] ? num(m[2]) : m[3] && !m[4] ? num(m[3]) : null, m[3] ? num(m[3]) : null, m[5] ? num(m[5]) : +m[6]]).filter((x) => x[2] >= 100);   // 後面的「百分之零點六」是加值回饋金
    const ok = (rows.length === 7 && rows[6][2] === 100 || rows.length === 6 && rows[5][1] && rows[5][2] === 102) && rows[0][1] === 30 && rows.every((x, i) => !i || x[2] < rows[i - 1][2]);   // 台壽 P652 只到 75 歲，六級
    if (ok) detail.push(["最低比率", rows.map(([lo, hi, v]) => `${lo == null ? `${hi} 歲以下` : hi == null ? `${lo} 歲以上` : lo === hi ? `${lo} 歲` : `${lo}–${hi} 歲`} ${v}%`).join("、")]); }
  return { a: d.a, b: d.b, v: d.types.map((x) => x.items), display: perType(d.types, (x) => x.items.join("・")), detail };
}
export function corridorMode(doc, p) {
  const d = deathTypes(doc, p); if (!d) return null;
  const raise = doc.find(/應在一定數值以上,未達一定數值以上者,將變更基本保額使其符合一定數值/), pay = doc.find(/應在一定數值以上,始得繳交該次保險費/), chg = doc.find(/應在一定數值以上,始得變更基本保額/), keep = d.types.some((x) => x.ratio);
  const at = doc.find(/門檻保額:係指/), hit = raise || pay || chg;
  const gate = raise ? "繳費時調高保額" : pay ? "繳費時檢查" : chg ? "變更保額時檢查" : null;
  if (at && d.types.some((x) => x.ratio)) {   // 法巴 P446、P447、P527：門檻保額只在投保、繳費、提領（、變更保額）時重算，跟「持續」不同
    const m = doc.find(/門檻保額:係指要保人投保、每次繳納保險費(、申請變更基本保額)?或部分提領時,[^。]*。/); return m && { a: m.a, b: m.b, v: !!m.m[1], display: `繳費、提領${m.m[1] ? "、變更保額" : ""}時重算` };
  }
  if (!keep && !gate) return null;
  const s = keep ? { a: d.a, b: d.b } : { a: hit.a, b: hit.b };
  return { ...s, v: null, display: perType(d.types, (x) => (x.ratio ? "持續" : gate || "條款未載明")) };
}
export function minGuaranteeLife(doc, p) {
  const d = deathTypes(doc, p); if (!d) return null;
  if (!d.types.some((x) => x.paid)) return { a: d.a, b: d.b, v: 0, absent: true };
  return { a: d.a, b: d.b, v: 1, value: "有", display: perType(d.types, (x) => (x.paid ? "已繳保費−提領" : doc.kind === "clause" ? NOT_OFFERED : "條款未載明")) };
}
export function withdrawalSa(doc, p) {
  const d = deathTypes(doc, p); if (!d) return null;
  let m;
  if ((m = doc.find(/基本保額:係指各期已繳納的保險費總額扣除所有部分提領帳戶金額之餘額,乘上要保人於要保書中所指定之百分比或倍數。/)) && doc.find(/部分提領後之基本保額將依第.{1,5}條第一款約定重新計算/)) return { a: m.a, b: m.b, v: "重算", display: "保額依「已繳−提領」重算" };
  if ((m = doc.find(/要保人申請部分提領時,本公司將自動調整本契約基本保額,其方式如下:|部分提領時,本公司將自動調整本契約基本保額,其方式如下:/))) {
    const s = doc.t.slice(m.b, m.b + 420); if (!/^一、若申請當時基本保額大於或等於申請當時保單帳戶價值時,則調整後基本保額為申請當時基本保額扣除申請減少金額之餘額/.test(s)) return null;
    const no = s.match(/若要保人投保(.)型者,要保人申請部分提領時,本契約之基本保額不受影響|(乙)型適用:若要保人申請部分提領者,本契約之基本保額不受影響/), pre = doc.t.slice(Math.max(0, m.a - 60), m.a).match(/若要保人投保(.)型者,要保人申請部分提領時,本契約之基本保額不受影響/), n = no ? (no[1] || no[2]) + "型" : pre ? pre[1] + "型" : null, e = doc.find(/申請當時保單帳戶價值扣除申請減少金額之餘額。/, m.b);
    return { a: m.a, b: e ? e.b : m.b, v: ["等額", n], display: n ? d.types.map((x) => `${x.name} ${x.name === n ? "不影響" : "保額等額扣減"}`).join("／") : "保額等額扣減" };
  }
  const keep = doc.find(/(?:本契約之)?基本保額不受影響/);
  const def = doc.find(/保險金扣除額(?::係指|,係指)/);
  if (def) {
    const back = doc.find(/計算前之「?保險金扣除額」?-要保人本次繳交之保險費|扣除要保人本次繳交之保險費/), on = back ? "扣保險金扣除額，可用保費沖回" : "扣保險金扣除額";
    const only = doc.t.slice(def.b, def.b + 12).match(/^要保人投保(.)型者/);
    return { a: def.a, b: back ? Math.min(back.b, def.a + 700) : doc.find(/。/, def.b).b, v: ["扣除額", !!back], display: d.types.map((x) => (x.ded ? on : x.sum || only ? (keep ? "不影響" : null) : null)).every((x, _, l) => x === l[0]) ? on : perType(d.types, (x) => (x.ded ? on : keep ? "不影響" : on)) };
  }
  return keep ? { a: doc.find(/[^。]*基本保額不受影響。/, Math.max(0, keep.a - 60)).a, b: keep.b, v: "不影響", display: "不影響" } : null;
}

// ---------- 變額年金：年金給付開始日前的身故保證 ----------
export function minGuaranteeVA(doc, p) {
  if (!isVA(p)) return null;
  const h = doc.find(/保證最低身故給付金額:(?:係指|\(一\)甲型:係指|甲型:係指)/) || doc.find(/「?保證身故基準額」?:(?:\([^()]{4,24}\))?係指/);
  if (!h) {   // 條款沒有這項保證：開始日前身故只返還保單帳戶價值
    if (/保證最低身故|身故保證費用/.test(doc.t)) return null;
    const r = doc.find(/(?:被保險人之身故若發生於年金給付開始日前者|年金給付開始日前[^。]{0,20}身故[^。]{0,8}),[^。]{0,80}返還[^。]{0,60}保單帳戶價值/) || doc.find(/身故若發生於年金給付開始日前者,[^。]{0,160}計算保單帳戶價值並返還予/) || doc.find(/年金給付開始日前[^。]{0,60}(?:返還|給付)[^。]{0,60}保單帳戶價值/);
    return r && { a: r.a, b: r.b, v: 0, absent: true };
  }
  const s = doc.t.slice(h.b, h.b + 700), parts = s.split(/\(二\)乙型:係指/), pct = (x) => { const y = x.slice(0, 130).split("但要保人")[0], m = y.match(/之([一二三四五六七八九]十|\d+)%/); return m ? num(m[1]) : 100; };
  const net = /^要保人投資於附保證投資標的之淨保險費/.test(s), plans = /甲型/.test(h.m[0]);
  if (plans && parts.length < 2) return null;   // 說明書只把甲型、乙型分開印在別處
  const v = plans ? parts.slice(0, 2).map(pct) : [pct(s)], e = doc.find(/最低減少至零為止/, h.b, h.b + 900);
  return { a: h.a, b: e ? e.b : h.b + 60, v: [v, net], value: "有", display: plans ? `已繳保費 ${v[0]}%（甲型）／${v[1]}%（乙型）` : net ? "附保證標的淨保費 100%" : `已繳保費 ${v[0]}%`, detail: e ? [["減少規則", "部分提領、扣抵借款本息時依比例減少"]] : [] };
}
/** 身故保證費用：「投保年齡 男 女」的表（每月 %）。格子寫 50 歲男性 */
export function gmdbFee(doc, p) {
  if (!isVA(p)) return null;
  if (!/保證最低身故|身故保證費用/.test(doc.t)) { const tb = feeTable(doc); return tb && { a: tb.a, b: tb.a + 40, v: 0, absent: true }; }
  const c = doc.find(/投保時選擇撥回型投資帳戶者/);   // 法巴 P409、P410：撥回型的表只有 55 歲以上
  if (c) {
    const raw = doc.raw(c.a, c.a + 260).replace(/\s+/g, ""), ms = [...raw.matchAll(/(5?5?\d\d)~(\d)?(\d)?/g)], m = raw.match(/55~59(0\.\d{4})%(0\.\d{4})%/) || raw.match(/55~5(0\.\d{4})%(0\.\d{4})%9/) || raw.match(/55~59?(0\.\d{4})%?(0\.\d{4})%/);
    return m && { a: c.a, b: c.a + 150, v: [+m[1], +m[2]], value: +m[1], display: `55–59 歲男 ${m[1]}%／月（撥回型）`, detail: [["撥回型 55–59 歲", `男 ${m[1]}%／女 ${m[2]}%`]], _ms: ms.length };
  }
  const fb = doc.find(/身故保證費用係指[^。]*。依條款約定之保單帳戶價值乘以下列費率:單位:萬分之一年齡((?:\d{2}~\d{2}){4,}(?:\d{2})?)男((?:\d+\.\d){4,})女((?:\d+\.\d){4,})/);   // 富邦 P576、P582：橫式表，每月萬分之幾
  if (fb) {
    const ages = fb.m[1].match(/\d{2}(?:~\d{2})?/g), m = fb.m[2].match(/\d+\.\d/g).map(Number), f = fb.m[3].match(/\d+\.\d/g).map(Number), i = ages.indexOf("50~54"), pc = (x) => trim0(x / 100); if (ages.length !== m.length || m.length !== f.length || i < 0 || m.some((x, k) => x <= f[k])) return null;
    return { a: fb.a, b: fb.b, v: [ages, m, f], value: m[i] / 100, display: `50–54 歲男 ${pc(m[i])}%／月`, detail: ages.map((a, k) => [`${a.replace("~", "–")} 歲`, `男 ${pc(m[k])}%／女 ${pc(f[k])}%`]) };
  }
  const tables = []; let cur = null, gap = 0;
  for (const [n, pi, li] of doc.seg) {
    const tk = doc.pages[pi].split("\n")[li].trim().replace(/(\d)\s*%/g, "$1").split(/\s+/), ok = tk.length % 3 === 0 && tk.every((x, i) => (i % 3 ? /^0\.\d{3,4}$/.test(x) : /^\d{2}(?:~\d{2})?$/.test(x)));
    if (!ok) { if (cur && ++gap > 4) cur = null; continue; }
    if (!cur || cur.rows.has(tk[0])) { const before = doc.t.slice(Math.max(0, n - 700), n); if (!/身故保證費用/.test(before) && !(tables.length && /商品類型\([AB]型\)/.test(before.slice(-90)))) continue; cur = { a: n, rows: new Map(), head: doc.t.slice(Math.max(0, n - 90), n) }; tables.push(cur); }
    gap = 0; for (let i = 0; i < tk.length; i += 3) cur.rows.set(tk[i], [tk[i + 1], tk[i + 2]]); cur.b = n + tk.join("").length;
  }
  const t = tables.filter((x) => x.rows.size >= 6); if (!t.length || t.length > 2) return null;
  const at = (rows, y) => { for (const [k, v] of rows) { const [lo, hi = lo] = k.split("~").map(Number); if (y >= lo && y <= hi) return [k, v]; } return null; }, nm = (x) => (x.head.match(/(甲型|乙型|[AB]\s?型)(?!.*(?:甲型|乙型|[AB]型))/) || [""])[0].replace(/([AB])型/, "$1 型");
  const first = at(t[0].rows, 50); if (!first || (t.length > 1 && !t.every(nm))) return null;
  const lab = (k) => k.replace("~", "–") + " 歲", nms = t.length > 1 ? nm(t[0]) : "";
  return { a: t[0].a, b: t[0].b, v: t.map((x) => [...x.rows].filter(([k]) => +k.slice(0, 2) < 65).sort()), value: +first[1][0], display: `${lab(first[0])}男 ${trim0(first[1][0])}%／月${nms ? `（${nms}）` : ""}`,
    detail: t.flatMap((x) => [30, 40, 50, 60].map((y) => at(x.rows, y)).filter(Boolean).map(([k, v]) => [`${t.length > 1 ? nm(x) + " " : ""}${lab(k)}`, `男 ${v[0]}%／女 ${v[1]}%`])) };
}

// ---------- 變額年金：年金化 ----------
const AGE = "(一百(?:一十|零二)?|[五六七八九]十[一二三四五六七八九]?|\\d{2,3})";
export function annuityMinAccum(doc, p) {
  if (!isVA(p)) return null;
  const h = doc.find(new RegExp(`(?:年金累積期間|該期間)[^。]{0,60}不得低於(${N})年`)) || doc.find(new RegExp(`(?:選擇|指定|約定)[^。]{0,24}第(${N})保單(?:週年日|年度)[^。]{0,40}(?:年金給付開始日|開始給付年金)`)) || doc.find(new RegExp(`年金給付開始日[^。]{0,60}第(${N})保單週年日`));
  if (!h) return null; const n = num(h.m[1]); return n >= 1 && n <= 20 ? { a: h.a, b: h.b, v: n, value: n, display: `第 ${n} 週年` } : null;
}
export function annuityAge(doc, p) {
  if (!isVA(p)) return null;
  const hits = doc.all(new RegExp(`(?:保險年齡須達${AGE}歲,但)?不得超過被保險人(?:之)?保險年齡(?:到達|達)?${AGE}歲之保單週年日[;。]`)).filter((h) => /年金給付開始日/.test(doc.t.slice(Math.max(0, h.a - 70), h.a + 12)));
  const read = (h) => {
    const s = doc.t.slice(h.b, h.b + 700), d = s.match(new RegExp(`不做(?:年金)?給付開始日(?:之|的)選擇時,[^。]{0,90}?保險年齡達?${AGE}歲之保單週年日(?:做|作)為年金給付開始日`)), c = s.match(new RegExp(`年金給付開始日的?(${N})日前以書面`));
    return { h, lo: h.m[1] ? num(h.m[1]) : null, hi: num(h.m[2]), def: d ? num(d[1]) : null, end: d ? h.b + d.index + d[0].length : h.b, days: c && num(c[1]), s };
  };
  const rs = hits.map(read), x = rs.find((r) => r.def) || rs[0]; if (!x) return null;
  const old = x.s.match(new RegExp(`投保年齡大於或等於${AGE}歲者,[^。]{0,90}?保險年齡達?${AGE}歲之保單週年日。`));   // 法巴：投保年齡大的另外規定
  return { a: x.h.a, b: x.end, v: [x.lo, x.hi], value: x.hi, display: `${x.lo ? `${x.lo}–${x.hi}` : `≤ ${x.hi}`} 歲${x.def ? `，預設 ${x.def}` : ""}`,
    detail: [...(old ? [[`投保年齡 ≥ ${num(old[1])} 歲`, `≤ ${num(old[2])} 歲`]] : []), ...(x.days ? [["變更期限", `開始日 ${x.days} 日前`]] : [])] };
}
export function annuityGuarantee(doc, p) {
  if (!isVA(p)) return null;
  const list = (s) => [...new Set((s.match(new RegExp(`(${N})(?=年|、|或|,|及|和)`, "g")) || []).map(num))].filter((x) => x >= 5 && x <= 30);
  const a = doc.find(new RegExp(`保證期間」?(?:[^。]{0,20}?)(?:可選擇為?|為|分為|可選擇)((?:${N}年?[、或,及]?)+年)`)) , b = doc.find(/本公司保證給付年金之期間。(?:該期間(?:可選擇)?為|本契約「保證期間」(?:可選擇|為)|(?:若要保人於投保時選擇分期給付者,應另選擇|要保人於投保時得選擇)「保證期間」為)([^。]{2,30})。/), c = doc.find(/年金保證期間[:：]?[^。]{0,30}(?:可選擇|分為|為)((?:\d+[、或年,及]*)+年)/);
  const tw = doc.find(/年金給付開始[日時]*被保險人保險年齡保證期間21~90((?:5、10、15或20)年)91~95((?:5、10或15)年)/) || doc.find(/年金給付開始日時被保險人保險年齡保證期間21~90((?:5、10、15或20)年)91~95((?:5、10或15)年)/);   // 台壽附表：依年金開始的年齡
  if (tw) return { a: tw.a, b: tw.b, v: [5, 10, 15, 20], value: null, display: "5／10／15／20 年", detail: [["21–90 歲開始", "5／10／15／20 年"], ["91–95 歲開始", "5／10／15 年"]] };
  const by = doc.find(/保證期間年金給付開始時被保險人保險年齡保證期間((?:\d{2}~\d{2}\d{1,2}(?:[、或]\d{1,2})*年)+)/);   // 台壽 P646、P647 附表五
  if (by) {
    const rows = [...by.m[1].matchAll(/(\d{2})~(\d{2})(\d{1,2}(?:[、或]\d{1,2})*)年/g)].map((m) => [+m[1], +m[2], m[3].match(/\d+/g).map(Number)]); if (rows.some((r, i) => i && r[0] !== rows[i - 1][1] + 1)) return null;
    const ys = rows[0][2]; return { a: by.a, b: by.b, v: rows, value: null, display: `${ys.join("／")} 年`, detail: rows.map(([x, y, l]) => [`${x}–${y} 歲開始`, `${l.join("／")} 年`]) };
  }
  const h = b || c || doc.find(/本公司保證給付年金之期間。可選擇((?:\d+[、或]?)+年)/) || doc.find(/本公司保證給付年金之期間。當年金給付方式選擇分期給付時,保證期間可選擇((?:\d+[、或]?)+年)/) || (doc.kind === "clause" && a); if (!h) return null;
  const ys = list(h.m[1]).sort((x, y) => x - y); if (!ys.length) return null;
  const lim = doc.find(/年齡(?:\+|加計?|與)保證期間[^。]{0,16}不得超過[^。]{0,12}?(\d+|一百一?十?)歲/);
  return { a: h.a, b: h.b, v: ys, value: null, display: `${ys.join("／")} 年${ys.length === 1 ? "（固定）" : ""}`, detail: lim ? [["年齡限制", `開始年齡＋保證期間 ≤ ${num(lim.m[1])} 歲`]] : [] };
}
export function annuityCap(doc, p) {
  if (!isVA(p)) return null;
  const h = doc.find(/每?(期|年)?(?:領取之)?(?:年領)?年金金額若低於([^。]{2,60}?)時,本公司改依/); if (!h) return null;
  const top = doc.find(/年金累積期間屆滿日之保單帳戶價值如?(?:已逾|高於)(?:年領年金給付金額)?([^。]{2,60}?)所需之(?:金額|保單帳戶價值)時/, h.b, h.b + 900);
  if (!top) {   // 富邦：只有下限（v null：另一份文件印了上限時用那一份）
    const x = !/附表|附件|標準/.test(h.m[2]) && feeAmounts(h.m[2]); if (!x || !x.length) return null; const y = pick(x, p), per = h.m[1] === "期" ? "每期" : "每年", eq = /等值/.test(h.m[2]) ? " 等值" : "";
    return { a: h.a, b: h.b, v: null, value: null, display: `${per} ≥ ${money(...y)}${eq}`, detail: [...(x.length > 1 ? [["各幣別", x.map((z) => money(...z)).join("、")]] : []), ["低於下限", "改一次給付"]] };
  }
  let lo = h.m[2], hi = top.m[1], unit = h.m[1] === "期" ? "每期" : "每年", tail = null;
  const amt = (s) => { const back = s.match(new RegExp(`^(${N})(${CURS})`)), m = back ? [0, back[2], back[1]] : s.match(new RegExp(`(${CURS})(${N})元`)); return m && { cur: CUR[m[1]], n: num(m[2]), eq: /等值/.test(s) }; };
  let L = amt(lo), H = amt(hi);
  if (/附表|附件|標準/.test(lo + hi)) {   // 凱基附表四、國泰附件二：金額列在後面的表
    const t = doc.find(/年金給付金額之限制:約定外幣((?:美元|歐元|澳幣|日圓|人民幣|港幣|紐幣|英鎊|加幣|南非幣)+)最低年領年金金額\(外幣\/元\)(\d{1,3}(?:,\d{3})*)最高年領年金金額\(外幣\/元\)(\d{1,3}(?:,\d{3})*)/, top.b)
      || doc.find(/本契約計價貨幣(新臺幣|美元|澳幣)最低年金金額標準\(元\)(\d{1,3}(?:,\d{3})*)最高年金金額標準\(元\)(\d{1,3}(?:,\d{3})*)/, top.b);
    const two = !t && doc.find(/本契約計價貨幣美元澳幣最低年金金額標準\(元\)(\d{3})(\d{3})最高年金金額標準\(元\)(\d{2},\d{3})(\d{2},\d{3})/, top.b);   // 國泰 P568：兩種幣別並列
    if (two) { const [a, b, c, d] = two.m.slice(1).map(num); return { a: two.a, b: two.b, v: [a, b, c, d], value: null, display: `每年 ≥ ${money("USD", a)}／年 ≤ ${money("USD", c)}`, detail: [["各幣別", `${money("USD", a)}–${money("USD", c)}、${money("AUD", b)}–${money("AUD", d)}`], ["低於下限", "改一次給付"], ["超過上限", "超出部分退還要保人"]] }; }
    if (!t || !CUR[t.m[1]]) return null;
    L = { cur: CUR[t.m[1]], n: num(t.m[2]) }; H = { cur: CUR[t.m[1]], n: num(t.m[3]) }; unit = "每年"; tail = t;
  }
  if (!L || !H || !(L.n > 0) || !(H.n > L.n)) return null;
  const say = (x) => `${money(x.cur, x.n)}${x.eq ? " 等值" : ""}`;
  return { a: (tail || h).a, b: (tail || top).b, v: [unit, L.cur, L.n, H.n], value: null, display: `${unit} ≥ ${say(L)}／年 ≤ ${say(H)}`, detail: [...annuityByCur(lo, hi, unit), ["低於下限", "改一次給付"], ["超過上限", "超出部分退還要保人"]] };
}
/** 台壽 P668：「美元二百元或澳幣二百四十元或人民幣一千元」，每種約定外幣各有門檻 */
function annuityByCur(lo, hi, unit) {
  const a = feeAmounts(lo), b = feeAmounts(hi); if (a.length < 2 || a.length !== b.length || a.some((x, i) => x[0] !== b[i][0])) return [];
  return [["各幣別", a.map((x, i) => `${unit} ≥ ${money(...x)}／年 ≤ ${money(...b[i])}`).join("、")]];
}
export function annuityAdjust(doc, p) {
  if (!isVA(p)) return null;
  const h = doc.find(/「?調整係數」?(?:係指|等於|為)?[^。]{0,16}\(?1\+[^。]{0,40}宣告利率\)(?:除以|÷|\/)\(1\+(?:年金)?預定利率\)/);
  if (h) return { a: h.a, b: h.b, v: 1, display: "依宣告利率調整", detail: [["調整係數", "（1＋宣告利率）÷（1＋預定利率）"]] };
  if (/調整係數/.test(doc.t)) return null;
  const c = doc.find(/依據?當時(?:年金)?預定利率及年金生命表計算(?:每[年期]|可領取)[^。]{0,16}年金金額/); return c && { a: c.a, b: c.b, v: 0, display: "條款未載調整" };
}
export function annuityRemainder(doc, p) {
  if (!isVA(p)) return null;
  const h = doc.find(/如仍有未支領之年金餘額,[^。]{0,220}。/); if (!h) return null; const s = h.m[0], alive = doc.find(/保證期間年金受益人得申請提前給付/);
  const detail = alive ? [["生存時提前領", "保證期間內可申請，貼現率＝年金預定利率"]] : [];
  if (/貼現至給付日,按約定一次給付/.test(s)) return { a: h.a, b: h.b, v: "貼現", display: "貼現一次給付", detail: [["貼現率", "計算年金金額時的預定利率"], ...detail] };
  const two = doc.find(/得依以下二種方式擇一受領:一、繼續按期受領年金金額,直至保證期間屆滿。二、申請提前一次受領[^。]*。/), by = doc.find(/身故受益人對於未支領(?:之)?年金餘額亦?得申請提前給付|若身故受益人申請提前給付,則本公司將未支領年金餘額,貼現一次給付/), x = two || by;
  if (x) return { a: x.a, b: x.b, v: "可選", display: "可選（繼續領／提前一次領）", detail: [["提前領貼現率", "年金預定利率"], ...detail] };
  return /依約定給付|約定分期給付予/.test(s) ? { a: h.a, b: h.b, v: null, display: "繼續給付", detail } : null;   // v null：另一份文件寫得更清楚時用那一份
}
export function annuityMaxAge(doc, p) {
  if (!isVA(p)) return null;
  const h = doc.find(/最高給付年齡以被保險人(?:之)?(?:保險)?年齡(?:到達|達|屆滿)(一一○|一百一?十|一百零五|一百|\d{2,3})歲/); if (!h) return null;
  const n = num(h.m[1].replace("一一○", "110")); return n >= 90 ? { a: h.a, b: h.b, v: n, value: n, display: `${n} 歲` } : null;
}
export function annuityFreq(doc, p) {
  if (!isVA(p)) return null;
  let h;
  if ((h = doc.find(/分期給付,分為((?:(?:年|半年|季|月)給付[、及]?)+)[一二三四]種/))) { const v = ["年", "半年", "季", "月"].filter((x) => new RegExp(`(?:^|[、及付])${x}給付`).test(h.m[1])); return { a: h.a, b: h.b, v, display: v.join("／") }; }
  if ((h = doc.find(/(?<!配息)(?:年金)?(?:給付(?:方式|週期|頻率)|分期給付)[:：(]?[^。]{0,20}?((?:(?:按)?(?:每?年|每?半年|每?季|每?月)給?付?[、/或及]?){2,4})/))) { const v = ["年", "半年", "季", "月"].filter((x) => h.m[1].replace(/半年/g, "#").includes(x === "半年" ? "#" : x)); return { a: h.a, b: h.b, v, display: v.join("／") }; }
  if ((h = doc.find(/\(二\)每年分期給付|計算每年給付年金金額|每年給付定額年金|選擇[^。]{0,20}每年給付/))) return { a: h.a, b: h.b, v: ["年"], display: "年" };
  return null;
}

// ---------- 共通：給付項目、保險期間、借款、加值給付 ----------
/** 封面的「給付項目:…」。只讀 real-data.js 沒有填的商品（法巴 P436…P517） */
export function coverage(doc, p) {
  if (p.coverage && p.coverage !== "—") return null;
  const h = doc.find(/給付項目:((?:[^。,:、]{2,26}、)+[^。,:、]{2,12}?)(?=本商品|備查文號)/, 0, 1200); return h && { a: h.a, b: h.b, v: h.m[1], value: null, display: h.m[1] };
}
export function coverageEnd(doc, p) {
  if (isVA(p)) return null;
  const run = doc.find(/滿期保險金的給付】第.{1,4}條本契約於[^。]{0,60}投資標的運用期屆滿時/); if (run) return { a: run.a, b: run.b, v: "運用期", value: null, display: "至投資標的運用期屆滿" };   // 台壽 P667
  const A = "(一百一?十[一二]?|一百零?[一二三四五六七八九]?|[七八九]十[一二三四五六七八九]?|\\d{2,3})";
  const h = doc.find(new RegExp(`滿期日:係指被保險人(?:之)?(?:保險)?年齡(到達|屆滿|達)${A}歲`)) || doc.find(new RegExp(`(?:保險)?年齡(到達|屆滿|達)${A}歲(?:之保單週年日|當年度[^。]{0,12}|之日)?(?:仍|時仍|且仍)生存`)) || doc.find(new RegExp(`(屆滿|到達|達)${A}歲仍生存者`));
  if (!h) return null; const n = num(h.m[2]); if (!(n >= 70 && n <= 112)) return null;
  const pay = doc.find(/(?:祝壽|滿期)保險金的(?:申領|給付)[^。]{0,120}(?:按|依)[^。]{0,120}。/);
  return { a: h.a, b: h.b, v: n, value: n, display: `至 ${n} 歲`, detail: [["滿期日", `保險年齡${h.m[1]} ${n} 歲`]], _pay: pay && pay.m[0] };
}
export function loanRatio(doc) {
  const h = doc.find(new RegExp(`(?:可借金額|借款金額|可借款金額)[^。]{0,30}上限為[^。]{0,40}?(?:保單帳戶價值|解約金)之(?:百分之(${N})|(${N})%)`)); if (!h) return null;
  const n = num(h.m[1] || h.m[2]), s = doc.t.slice(h.b, h.b + 700), w = s.match(/超過本契約保單帳戶價值之(?:百分之([一二三四五六七八九十]+)|([一二三四五六七八九十\d]+)%)時,本公司應以書面/), a = doc.find(/年金給付期間[^。]{0,20}(?:不得|不能)[^。]{0,40}(?:保險單)?借款/);
  return n > 0 && n <= 100 ? { a: h.a, b: h.b, v: n, value: n, display: `${n}%`, detail: [...(w ? [["通知門檻", `未償還本息超過帳戶價值 ${num(w[1] || w[2])}%`]] : []), ...(a ? [["年金給付期間", "不得借款"]] : [])] } : null;
}
export function bonus(doc, p) {
  if (!/加值給付|加值回饋|忠誠|回饋金/.test(doc.t)) { const tb = doc.find(/保險契約各項權利義務皆詳列於保單條款/) || feeTable(doc); return tb && { a: tb.a, b: tb.a + 40, v: 0, absent: true }; }
  let h;
  // 法巴 P446、P447：依目標保險費累積繳費次數給，後面幾段才有
  if ((h = doc.find(/目標保險費累積繳費次數加值給付率第\d+次\(含\)及?以下0%((?:第\d+次至第\d+次\d+(?:\.\d+)?%)+)第\d+次\(含\)及?以上0%/))) {
    const r = [...h.m[1].matchAll(/第(\d+)次至第(\d+)次([\d.]+)%/g)].map((m) => [+m[1], +m[2], +m[3]]);
    return { a: h.a, b: h.b, v: r, value: Math.max(...r.map((x) => x[2])), display: `目標保費第 ${r[0][0]}–${r[r.length - 1][1]} 次繳費給 ${r[0][2]}–${r[r.length - 1][2]}%`, detail: r.map((x) => [`第 ${x[0]}–${x[1]} 次`, `當期目標保費的 ${x[2]}%`]) };
  }
  if ((h = doc.find(/加值給付金之給付比例保單週年日第(.)年至第(.)年第(..?)年起給付比例([\d.]+)%([\d.]+)%/))) return { a: h.a, b: h.b, v: [+h.m[4], +h.m[5]], value: +h.m[5], display: `第 ${num(h.m[1])}–${num(h.m[2])} 年 ${h.m[4]}%，第 ${num(h.m[3])} 年起 ${h.m[5]}%` };
  if ((h = doc.find(/自第(.)保單週年日\(含\)起於每保單週年日時起算,往前推算十二個月每月最後一個資產評價日之(扣除貨幣帳戶之投資標的價值後的)?保單帳戶價值的?平均值乘以([\d.]+)%做為加值給付金/))) return { a: h.a, b: h.b, v: [num(h.m[1]), +h.m[3]], value: +h.m[3], display: `第 ${num(h.m[1])} 年起每年 ${h.m[3]}%`, detail: [["計算基礎", `前 12 個月平均帳戶價值${h.m[2] ? "（扣除貨幣帳戶）" : ""}`]] };
  if ((h = doc.find(/加值回饋金:係依第.{1,4}條約定,於第(.)保單週年日起按每保單週年日之前十二個月保單週月日之[^。]{0,90}?平均值,乘以(?:百分之([零一二三四五六七八九十點]+)|([\d.]+)%)/))) { const r = h.m[3] ? +h.m[3] : dot(h.m[2]); return r ? { a: h.a, b: h.b, v: [num(h.m[1]), r], value: r, display: `第 ${num(h.m[1])} 年起每年 ${r}%`, detail: [["計算基礎", "前 12 個月平均投資標的價值（不含貨幣、停泊帳戶）"]] } : null; }
  if ((h = doc.find(/加值回饋金:係依第.{1,4}條約定,自第(.)至第(.)保單週年日,按每保單週年日之前十二個月保單週月日之[^。]{0,90}?平均值,乘以([\d.]+)%/))) return { a: h.a, b: h.b, v: [num(h.m[1]), num(h.m[2]), +h.m[3]], value: +h.m[3], display: `第 ${num(h.m[1])}–${num(h.m[2])} 年每年 ${h.m[3]}%`, detail: [["計算基礎", "前 12 個月平均投資標的價值（不含貨幣、停泊帳戶）"]] };
  if ((h = doc.find(/自第(.)保單(?:週年日|年度)起,每屆(?:保單(週年日|週月日)時|滿一(保單年度)時),(?:本公司)?按該(?:日之前|保單年度內的?)(?:十二|一)個保單週月日之扣除[^。]{0,70}?(?:平均值)?,?乘以(?:百分之([零一二三四五六七八九十點]+)|([\d.]+)%)/))) {
    const r = h.m[5] ? +h.m[5] : dot(h.m[4]), n = num(h.m[1]) , m = h.m[2] === "週月日"; return r ? { a: h.a, b: h.b, v: [n, m, r], value: m ? r * 12 : r, display: `第 ${n} 年起每${m ? "月" : "年"} ${r}%`, detail: [["計算基礎", /平均值/.test(h.m[0]) ? "前 12 個月平均帳戶價值" : "前一個月帳戶價值"]] } : null;
  }
  if ((h = doc.find(/第(.)保單週年日,按該日之前十二個保單週月日之扣除[^。]{0,70}?平均值,乘以百分之([零一二三四五六七八九十點]+)後所得之金額給付「加值給付」/))) return { a: h.a, b: h.b, v: [num(h.m[1]), "once", dot(h.m[2])], value: dot(h.m[2]), display: `第 ${num(h.m[1])} 年一次 ${dot(h.m[2])}%`, detail: [["計算基礎", "前 12 個月平均帳戶價值"]] };
  if ((h = doc.find(/乘以下列加值給付比率後所得之金額給付「加值給付」:一、第(.)保單週年日:百分之([零一二三四五六七八九十點]+)。二、第(.)保單週年日\(含\)以後:百分之([零一二三四五六七八九十點]+)。/))) return { a: h.a, b: h.b, v: [num(h.m[1]), dot(h.m[2]), dot(h.m[4])], value: dot(h.m[4]), display: `第 ${num(h.m[1])} 年 ${dot(h.m[2])}%，第 ${num(h.m[3])} 年起每年 ${dot(h.m[4])}%`, detail: [["計算基礎", "前 12 個月平均帳戶價值"]] };
  if ((h = doc.find(/目標保險費之加值回饋金比例第1至(\d)年0%第(\d)年以上(\d+)%/))) return { a: h.a, b: h.b, v: [+h.m[2], +h.m[3]], value: +h.m[3], display: `第 ${h.m[2]} 年起目標保費的 ${h.m[3]}%` };
  if ((h = doc.find(/加值給付之計算保單週年日相對繳次五六七八九繳別[^%]{0,160}?加值給付比例((?:\d+%){5})/))) { const r = pcts(h.m[1]); return new Set(r).size === 1 ? { a: h.a, b: h.b, v: r, value: r[0], display: `第 5–9 年目標保費的 ${r[0]}%`, detail: [["條件", "各週年日前已繳足目標保險費，且未曾停效"]] } : null; }
  if ((h = doc.find(/超值回饋金及其給付條件單位:(?:約定外幣|新臺幣)元/))) {   // 法巴：第 5 保單週年日一次給付固定金額，依帳戶價值分級
    const c = mainCur(p), zh = c === "TWD" ? "" : Object.keys(CUR).find((k) => CUR[k] === c), s = doc.t.slice(h.b, h.b + 1400), at = doc.find(/超值回饋金及其給付條件第/) && doc.find(/若第(.)保單週年日往前推算十二個月/, doc.find(/超值回饋金及其給付條件第/).b, doc.find(/超值回饋金及其給付條件第/).b + 160); if (!at) return null; const yr = num(at.m[1]);
    const flat = s.match(new RegExp(`^約定(?:外幣|幣別)超值回饋金.{0,60}?${zh || "新臺幣"}(\\d{1,3}(?:,\\d{3})*)(?!\\d)`)), row = !flat && s.match(new RegExp(`超值回饋金${zh}((?:達[\\d,]+\\(含\\)元以上(?:,未達[\\d,]+元)?者[\\d,]+元)+)`));
    if (flat) return { a: h.a, b: h.b + flat[0].length, v: num(flat[1]), value: num(flat[1]), display: `第 ${yr} 年一次 ${money(c, num(flat[1]))}` };
    if (row) { const t = [...row[1].matchAll(/達([\d,]+)\(含\)元以上(?:,未達[\d,]+元)?者([\d,]+)元/g)].map((m) => [num(m[1]), num(m[2])]); return { a: h.a, b: h.b + s.indexOf(row[0]) + row[0].length, v: t, value: t[t.length - 1][1], display: `第 ${yr} 年一次 ${money(c, t[0][1])}–${comma(t[t.length - 1][1])}`, detail: t.map(([x, y]) => [`平均帳戶價值 ≥ ${money(c, x)}`, money(c, y)]) }; }
    return null;
  }
  if ((h = doc.find(/自第(.)保單週年日起,每屆保單週年日時,本公司按[^。]{0,110}?平均值,乘以百分之([零一二三四五六七八九十點]+)後所得之金額做為「保單價值加值金」。若要保人[^。]{0,180}?乘以百分之([零一二三四五六七八九十點]+)後/))) {
    const one = doc.find(/已繳交之保險費乘以萬分之(.)所得之金額,做為「加值給付金」/); return { a: h.a, b: h.b, v: [num(h.m[1]), dot(h.m[2]), dot(h.m[3])], value: dot(h.m[2]), display: `第 ${num(h.m[1])} 年起每年 ${dot(h.m[2])}%（續繳 2 次以上 ${dot(h.m[3])}%）`, detail: one ? [["契約撤銷期滿後一次", `已繳保費的萬分之${one.m[1]}`]] : [] };
  }
  if ((h = doc.find(/目標保險費之加值回饋金比例第1~(\d)年0%第(\d)~(\d+)年(\d+)%×f第(\d+)年以後0%/))) return { a: h.a, b: h.b, v: [+h.m[2], +h.m[3], +h.m[4]], value: +h.m[4], display: `第 ${h.m[2]}–${h.m[3]} 年目標保費的 ${h.m[4]}%`, detail: [["調整", "有部分提領時依比例減少"]] };
  return null;
}
const dot = (s) => { const [i, f] = s.split("點"); return f ? +`${num(i) || 0}.${[...f].map((c) => num(c)).join("")}` : num(i); };
/** 累積型可不可以轉成撥回型（只有 P409、P410 有這項約定） */
export function accountRule(doc, p) {
  if (!isVA(p)) return null;
  const h = doc.find(/投資帳戶類型變更開始日:係指/); if (!h) return null;   // 限制類：文件沒提到就是「條款未載明」
  const m = doc.find(new RegExp(`保險年齡${AGE}歲\\(含\\)後,但不得超過被保險人保險年齡達${AGE}歲之保單週年日`), h.b, h.b + 300); return m && { a: h.a, b: m.b, v: [num(m.m[1]), num(m.m[2])], display: `${num(m.m[1])} 歲起可選撥回型`, detail: [["累積型轉撥回型", `${num(m.m[1])}–${num(m.m[2])} 歲`]] };
}

// ---------- 投保規則：繳費年期、最低保費、追加保費、投保年齡（各家寫法不同，一家一段） ----------
const FC = "美元|美金|歐元|英鎊|加拿大幣|加幣|澳幣|紐西蘭幣|紐幣|港幣|日圓|人民幣|南非幣|新臺幣";
const fcur = (x) => ({ 美金: "USD", 加拿大幣: "CAD", 紐西蘭幣: "NZD" })[x] || CUR[x];
const NUMS = /\d{1,3}(?:,\d{3})*/g;
/** 法巴「幣別美元歐元…下限3,5003,500…」→ [[幣別, 數字]…]；個數對不上回 null */
const curTable = (cs, ns) => { const c = cs.match(new RegExp(FC, "g")).map(fcur), n = ns.match(NUMS).map(num); return c.length === n.length ? c.map((x, i) => [x, n[i]]) : null; };
const each = (am) => (am.length > 1 ? [["各幣別", am.map((x) => money(...x)).join("、")]] : []);
const cell = (h, v, value, display, detail = []) => ({ a: h.a, b: h.b, v, value, display, detail });

export function premiumTerms(doc, p) {
  const r = { pay: null, first: null, topup: null, age: null, cap: null };
  const F = (re, a, b) => doc.find(re, a, b);
  let h, m;
  if (doc.kind === "clause") {
    if (p.co === "taiwanlife") return taiwanTerms(doc, r);
    if (p.co === "cardif" && (h = F(/保險費:係指要保人於本契約投保時所繳付之躉繳保險費。/))) { r.pay = cell(h, "躉繳", null, "躉繳"); r.topup = cell(h, "不可", null, "不可"); }   // P497 沒有說明書
    if (p.co === "fubon" && (h = F(/「不定期保險費」:係指要保人於本契約年金給付開始日前三十日止之有效期間內,以書面申請經本公司同意所繳交之保險費/))) r.topup = cell(h, null, null, "可（須經公司同意）");   // P578、P586 沒有說明書
    return r;
  }
  if (p.co === "cardif") {
    const s0 = F(/保險費交付原則、限制及不交付之效果/); if (!s0) return r;
    if ((h = F(new RegExp(`本保險之保險費交付方式限躉繳,所繳保險費最低限制為(新臺幣|美元)(${N})元,最高為(新臺幣|美元)(${N})元`)))) {
      const c = fcur(h.m[1]); r.pay = cell(h, "躉繳", null, "躉繳"); r.first = cell(h, num(h.m[2]), num(h.m[2]), money(c, num(h.m[2])), [["最高", money(c, num(h.m[4]))]]); r.topup = cell(h, "不可", null, "不可"); return r;
    }
    if ((h = F(/得(彈性或分期(?:\(月繳和年繳\))?|彈性)交付保險費/, s0.a, s0.a + 160))) r.pay = cell(h, h.m[1], null, { 彈性: "彈性繳", 彈性或分期: "彈性繳／分期繳" }[h.m[1]] || "彈性繳／月繳／年繳");
    else if ((h = F(/定期保險費交付期間為(.)年,/, s0.a, s0.a + 90))) r.pay = cell(h, h.m[1], null, `定期 ${num(h.m[1])} 年＋不定期`);
    else if ((h = F(/月繳交付保險費/, s0.a, s0.a + 90))) r.pay = cell(h, "月繳", null, "月繳");
    else if ((h = F(/得月繳和年繳交付保險費,亦得於首次投資配置日後不定期繳付保險費/, s0.a, s0.a + 130))) r.pay = cell(h, "月年", null, "月繳／年繳＋不定期");
    if ((h = F(/得依要保書所載之繳費方式\(月繳、季繳、半年繳或年繳\)交付目標保險費,亦得於首次投資配置日後申請不定期繳付超額保險費/, s0.a, s0.a + 160))) r.pay = cell(h, "目標＋超額", null, "年／半年／季／月繳＋超額");
    if ((h = F(new RegExp(`分期保險費交付期間為(.)年,分期交付保險費時,每期最低保險費為(新臺幣|美元)(${N})元整?(之等值約定外幣)?;要保人[^。]{0,20}得不定期交付保險費,每次最低交付金額為(新臺幣|美元)(${N})元整?(之等值約定外幣)?`), s0.a, s0.a + 200))) {
      const g = h.m, say = (c, n, eq) => money(fcur(c), num(n)) + (eq ? " 等值" : "");
      r.pay = cell(h, g[1], null, `定期 ${num(g[1])} 年＋不定期`); r.first = cell(h, num(g[3]), num(g[3]), `每期 ${say(g[2], g[3], g[4])}`); r.topup = cell(h, num(g[6]), num(g[6]), `每次 ≥ ${say(g[5], g[6], g[7])}`); return r;
    }
    if ((h = F(new RegExp(`每月繳交之最低保險費為(新臺幣|美元)(${N})元`), s0.a, s0.a + 700))) r.first = cell(h, num(h.m[2]), num(h.m[2]), `每月 ${money(fcur(h.m[1]), num(h.m[2]))}`);
    if ((h = F(new RegExp(`目標保險費:單位:元幣別繳別((?:${FC})+)下限月繳([\\d,]+)季繳([\\d,]+)半年繳([\\d,]+)年繳([\\d,]+)上限`)))) {   // P446、P447：各繳別的下限
      const t = [2, 3, 4, 5].map((i) => curTable(h.m[1], h.m[i])); if (t.every(Boolean)) { const y = pick(t[3], p); r.first = cell(h, t, y[1], `目標每年 ${money(...y)}`, [...["月繳", "季繳", "半年繳"].map((k, i) => [k, money(...pick(t[i], p))]), ...each(t[3])]); }
    }
    const T = `((?:${FC})+)下限((?:\\d{1,3}(?:,\\d{3})*)+)`;
    if ((h = F(new RegExp(`新契約保險費下限:單位:元幣別${T}`)))) { const t = curTable(h.m[1], h.m[2]); if (t) { const x = pick(t, p); r.first = cell(h, t, x[1], money(...x), each(t)); } }
    if ((h = F(new RegExp(`單筆(?:增額|超額)保險費下限:單位:元幣別${T}`)))) { const t = curTable(h.m[1], h.m[2]); if (t) { const x = pick(t, p); r.topup = cell(h, t, x[1], `每次 ≥ ${money(...x)}`, each(t)); } }
    if ((h = F(new RegExp(`單位:元幣別((?:${FC})+)定期保險費下限([\\d,]+)定期保險費上限[\\d,]+增額保險費下限([\\d,]+)當期`)))) { const a = curTable(h.m[1], h.m[2]), b = curTable(h.m[1], h.m[3]); if (a && b) { r.first = cell(h, a, pick(a, p)[1], `定期 ${money(...pick(a, p))}`, each(a)); r.topup = cell(h, b, pick(b, p)[1], `每次 ≥ ${money(...pick(b, p))}`, each(b)); } }
    if (!r.first && (h = F(/(?:交付首次投資配置金額時|交付保險費時),[^。]*。/))) {
      const t = h.m[0], A = `(新臺幣|美元)(${N})元整?(之等值約定外幣)?`, say = (x, i) => money(fcur(x[i]), num(x[i + 1])) + (x[i + 2] ? " 等值" : "");
      const one = t.match(new RegExp(`,(?:採彈性交付者|應採躉繳方式交付,|彈性交付者)?(?:其)?最低保險費為${A}`)), yr = t.match(new RegExp(`(?:採年繳交付者最低保險費為每年(?:新臺幣)?|每年最低保險費為)${A}`)), mon = t.match(new RegExp(`(?:最低保險費為每月|每月最低保險費為)${A}`)), add = t.match(new RegExp(`每次最低交付金額為${A}`));
      const parts = [...(yr ? [["年繳", `每年 ${say(yr, 1)}`]] : []), ...(mon ? [["月繳", `每月 ${say(mon, 1)}`]] : [])];
      if (one) r.first = cell(h, [one[1], num(one[2])], num(one[2]), say(one, 1), parts); else if (yr) r.first = cell(h, num(yr[2]), num(yr[2]), `每年 ${say(yr, 1)}`, parts);
      if (add) r.topup = cell(h, num(add[2]), num(add[2]), `每次 ≥ ${say(add, 1)}`);
      if (/應採躉繳方式交付/.test(t) && !add) { r.pay = cell(h, "躉繳", null, "躉繳"); r.topup = cell(h, "不可", null, "不可"); }
    }
    return r;
  }
  if (p.co === "cathay") {
    if ((h = F(new RegExp(`年齡限制[:：]被保險人(?:實際)?(?:年齡)?達?(${N})(足)?歲(?:至|~)(${N})歲`)))) r.age = cell(h, [num(h.m[1]), num(h.m[3])], num(h.m[3]), `${h.m[1]}–${h.m[3]} 歲`);
    const w = F(/繳費方式[:：](限躉繳|不定期繳|以不定期方式繳交|定期繳\((?:目前)?僅(?:限|開放)月繳\)(或彈性繳)?|(\d)年定期繳\(年繳\)|定期定額\(在契約有效期間內且已繳足[^)]{0,80}可另外繳交超額保險費)/);
    if (w) r.pay = cell(w, w.m[1], null, /躉繳/.test(w.m[1]) ? "躉繳" : /不定期/.test(w.m[1]) ? "不定期繳" : w.m[3] ? `定期 ${w.m[3]} 年（年繳）` : /定期定額/.test(w.m[1]) ? "年／半年／季／月繳＋超額" : w.m[2] ? "定期（月繳）／彈性繳" : "定期（月繳）");
    const lim = F(/(?:所繳保險費|保險費)限制(?:\((萬美元|美元|新臺幣萬元|新臺幣)\))?[:：]/); if (!lim) return r;
    const end = lim.b + 700, unit = lim.m[1] || "", cur = /美元/.test(unit) ? "USD" : /新臺幣/.test(unit) ? "TWD" : null, k = /萬/.test(unit) ? 1e4 : 1;
    const set = (q, c, n, pre = "", more = []) => { r.first = cell(q, [c, n], n, pre + money(c, n), more); };
    if ((h = F(new RegExp(`最低限制為([\\d,]+)美元\\/([\\d,]+)澳幣,最高以([\\d,]+萬)美元\\/澳幣為上限`), lim.b, lim.b + 160))) { const am = [["USD", num(h.m[1])], ["AUD", num(h.m[2])]]; r.first = cell(h, am, am[0][1], money(...am[0]), [...each(am), ["最高", `USD／AUD ${h.m[3]}`]]); }
    else if ((h = F(new RegExp(`(?:最低限制為|最低為|第一次保險費:?(?:\\(以10美元為單位\\))?最低限制為|月繳保險費最低限制為)(新臺幣)?([\\d.,]+(?:萬|千)?)(美元|元)?[,;]最高(?:以|為)(新臺幣)?([\\d.,]+萬?)(美元|元)?`), lim.b, lim.b + 160))) {
      const c = h.m[1] ? "TWD" : "USD", n = /千$/.test(h.m[2]) ? num(h.m[2].slice(0, -1)) * 1e3 : num(h.m[2]), month = /月繳保險費/.test(doc.t.slice(h.a - 6, h.b)); if (n > 0) set(h, c, n, month ? "每月 " : "", [["最高", money(c, num(h.m[5]))]]);
    } else if ((h = F(/投保年齡\(歲\)1[58]足~30[^下]{0,40}下限([\d.]+)上限/, lim.b, lim.b + 160)) && cur && k > 1) { const s = h.m[1]; if (/^(?:\d\.\d|30)$/.test(s)) set(h, cur, num(s) * k); else r.first = null; if (!r.first) { const y = h.m[1].match(/^(\d\.\d)/); if (y) set(h, cur, +y[1] * k); } }
    else if ((h = F(/彈性繳費別不定期保險費第一次(?:最低)?([\d,]+萬)/, lim.b, end)) && cur) { const g = F(/定期保險費第一次\(含\)以後\(僅限月繳\)(?:最低)?(\d{1,3}(?:,\d{3})*)(?=\(|美元|最高)/, lim.b, end); r.first = cell(h, num(h.m[1]), num(h.m[1]), `彈性 ${money(cur, num(h.m[1]))}${g ? `／月繳 ${money(cur, num(g.m[1]))}` : ""}`); }
    else if ((h = F(/每期年繳化目標保險費之上下限規定如下表.{0,60}?年齡男性女性15足歲~18歲([\d.]+萬)~/, lim.b, end))) set(h, "TWD", num(h.m[1]), "目標每年 ");
    else if ((h = F(new RegExp(`第一次繳交之保險費:最低澳幣(${N})元`), lim.b, end))) { set(h, "AUD", num(h.m[1])); const q = F(/第二次及以後之保險費下限:最低澳幣(\d+)元/, h.b, end); if (q) r.topup = cell(q, num(q.m[1]), num(q.m[1]), `每次 ≥ ${money("AUD", num(q.m[1]))}`); }
    // 追加
    const t1 = F(new RegExp(`第二次\\(含\\)以後(?:每次繳交之)?保險費(?:第二次\\(含\\)以後每次繳交之保險費金額)?:?(?:\\(以10美元為單位\\))?不得低於(新臺幣)?([\\d,]+萬?)(美元|元)`), lim.b, end), t2 = F(/彈性繳費別不定期保險費第一次(?:最低)?[\d,]+萬(?:美元|元)?第二次\(含\)以後(?:最低)?(\d{1,3}(?:,\d{3})*)/, lim.b, end);
    if (t1) { const c = t1.m[1] ? "TWD" : "USD"; r.topup = cell(t1, num(t1.m[2]), num(t1.m[2]), `每次 ≥ ${money(c, num(t1.m[2]))}`); }
    else if ((h = F(/每次所繳交之超額保險費,不得低於新臺幣([\d,]+)元\(若採銀行轉帳者則為([\d,]+)元\)/, lim.b, lim.b + 1500))) r.topup = cell(h, num(h.m[1]), num(h.m[1]), `每次 ≥ ${money("TWD", num(h.m[1]))}`, [["銀行轉帳", `每次 ≥ ${money("TWD", num(h.m[2]))}`]]);
    else if ((h = F(/本險為定期繳型商品,無法繳交超額保險費/))) r.topup = cell(h, "不可", null, "不可");
    else if (t2 && cur) r.topup = cell(t2, num(t2.m[1]), num(t2.m[1]), `每次 ≥ ${money(cur, num(t2.m[1]))}`);
    else if (!r.topup && w && (/躉繳/.test(w.m[1]) || w.m[3])) r.topup = cell(w, "不可", null, "不可");
    return r;
  }
  if (p.co === "kgi") {
    if ((h = F(/投保年齡[:：](?:保險年齡)?(\d+)~(\d+)歲/))) r.age = cell(h, [+h.m[1], +h.m[2]], +h.m[2], `${h.m[1]}–${h.m[2]} 歲`);
    else if ((h = F(/投保年齡\/投保限額[:：](?:單位[:：](?:新臺幣\(元\)|美元))?投保年齡投保限額(?:丙型[:：](\d+)足歲~(\d+)歲丁型[:：](\d+)足歲~(\d+)歲|(\d+)足歲~(\d+)歲)/))) { const g = h.m; r.age = g[5] ? cell(h, [+g[5], +g[6]], +g[6], `${g[5]}–${g[6]} 歲`) : cell(h, g.slice(1, 5).map(Number), Math.max(+g[2], +g[4]), `${Math.min(+g[1], +g[3])}–${Math.max(+g[2], +g[4])} 歲`, [["丙型", `${g[1]}–${g[2]} 歲`], ["丁型", `${g[3]}–${g[4]} 歲`]]); }
    else if ((h = F(/投保年齡\/投保限額[:：]投保年齡最高投保限額(\d+)足歲~(\d+)歲/))) r.age = cell(h, [+h.m[1], +h.m[2]], +h.m[2], `${h.m[1]}–${h.m[2]} 歲`);
    else if ((h = F(/投保年齡\/投保限額[:：]單位[:：]新臺幣\(元\)投保年齡投保限額甲型[:：](\d+)足歲~(\d+)歲乙型[:：](\d+)足歲~(\d+)歲/))) { const g = h.m.slice(1, 5).map(Number); r.age = cell(h, g, Math.max(g[1], g[3]), `甲型 ${g[0]}–${g[1]} 歲／乙型 ${g[2]}–${g[3]} 歲`); }
    const pw = F(/\d\.繳別[:：]((?:躉繳|年繳、半年繳、季繳及月繳|月繳))。/), lim = F(/保費限制[:：]/); if (!lim) return r; const end = lim.b + 900;
    const amt = (q, i) => { const s = q.m[i], x = s.match(new RegExp(`^(新臺幣)?(${N})(千)?(美元|元)$`)); return x && [x[4] === "美元" ? "USD" : "TWD", num(x[2]) * (x[3] ? 1e3 : 1)]; }, A = `((?:新臺幣)?${N}千?(?:美元|元))`;
    if ((h = F(new RegExp(`(?:躉繳目標保險費:|目標保險費:(?:躉繳,)?)最低為?${A}`), lim.b, end))) { const x = amt(h, 1); r.first = cell(h, x, x[1], `目標 ${money(...x)}`); }
    else if ((h = F(new RegExp(`最低年繳化目標保險費為${A}`), lim.a, end))) { const x = amt(h, 1); r.first = cell(h, x, x[1], `目標每年 ${money(...x)}`); }
    else if ((h = F(/目標保險費:最低年繳化不得低於本公司規定之下限,最高年繳化目標保險費為新臺幣(\d+萬)元/, lim.a, end))) r.first = cell(h, null, null, "依公司規定", [["最高", `目標每年 ${money("TWD", num(h.m[1]))}`]]);   // P634
    if ((h = F(/\(定期\/不定期\)超額保險費\(新契約首期不適用\):[^一-龥]?須繳足第一年保單年度目標保險費/, lim.a, end))) r.topup = cell(h, null, null, "可（先繳足第 1 年目標保費）");
    const no = F(/(?:除經本公司催告或要保人申請復效時,依保單條款約定辦理外,不受理超額保險費|本商品不接受超額保險費\(惟要保人申請復效始可繳交超額保險費)/, lim.b, end);
    const un = F(new RegExp(`不定期超額保險費須先繳足第一保單年度目標保險費,始得以書面申請繳付超額保險費。最低每次為${A}`), lim.b, end + 400) || F(new RegExp(`不定期超額保險費(?:的限制)?:(?:須先繳足第一保單年度目標保險費,)?每次最低(?:為)?${A}`), lim.b, end) || F(new RegExp(`不定期超額保險費[^。]{0,60}?每次最低(?:金額)?(?:為)?${A}`), lim.b, end), fx = F(new RegExp(`(?<!不)定期超額保險費須先繳足第一保單年度目標保險費,始得以書面申請繳付超額保險費。最低每期為${A}`), lim.b, end + 700) || F(new RegExp(`[^不]定期超額保險費(?:的限制)?(?::|\\(限月繳\\))(?:限月繳,)?(?:須先繳足第一保單年度目標保險費,)?每[次期]最低(?:為)?${A}`), lim.b, end);
    if (no) r.topup = cell(no, "不可", null, "不可", [["例外", "催告補繳或申請復效"]]);
    else if (un) { const x = amt(un, 1), y = fx && amt(fx, 1); r.topup = cell(un, [x, y], x[1], `每次 ≥ ${money(...x)}`, [["不定期超額", `每次 ≥ ${money(...x)}`], ...(y ? [["定期超額", `每次 ≥ ${money(...y)}`]] : [])]); }
    if (pw) r.pay = cell(pw, pw.m[1], null, (/躉繳/.test(pw.m[1]) ? "躉繳" : pw.m[1].replace(/、半年繳、季繳及月繳/, "／半年／季／月繳").replace("年繳／", "年／")) + (r.topup && r.topup.v !== "不可" ? (/躉繳/.test(pw.m[1]) ? "目標＋超額" : "＋超額") : ""));
    return r;
  }
  if (p.co === "fubon") {
    const s0 = F(/保險費交付原則及限制[:：]/), lump = F(/本保險商品為躉繳繳費之投資型保險商品/); if (lump) r.pay = cell(lump, "躉繳", null, "躉繳");
    const top = F(/最低保險費(?:幣別|新臺幣\(元\))被保險人投保年齡(?:最低保險費)?U[A-Z]{2}AU[A-Z]{2}B(?:美元)?未滿15足歲[^歲]{0,30}15足歲~(\d+)歲/); if (top) r.age = cell(top, [0, +top.m[1]], +top.m[1], `≤ ${top.m[1]} 歲`, [["分級", `未滿 15 足歲、15 足歲–${top.m[1]} 歲，最低保費不同`]]);
    const only = F(/本商品為躉繳,且保單帳戶管理費之計算/), fst1 = F(new RegExp(`所繳保費原則及限制:\\(1\\)首次繳費不得低於(新臺幣)?(${N})(美元|元),最高不得超過(?:新臺幣)?(${N})(?:美元|元)`));   // P576、P582
    if (only && !lump) r.pay = cell(only, "躉繳", null, "躉繳");
    if (!s0 && (only || lump)) r.topup = cell(only || lump, "不可", null, "不可");
    if (fst1) { const c = fst1.m[1] ? "TWD" : "USD"; r.first = cell(fst1, num(fst1.m[2]), num(fst1.m[2]), money(c, num(fst1.m[2])), [["最高", money(c, num(fst1.m[4]))]]); }
    if (!s0) return r; const end = s0.b + 900;
    const mult = (s) => { const back = [...s.matchAll(new RegExp(`(${N})(${FC})`, "g"))].map((x) => [fcur(x[2]), num(x[1])]); if (back.length) return back; const t = s.match(new RegExp(`新臺幣(${N})元`)); return t ? [["TWD", num(t[1])]] : []; };
    const per = F(/每次繳費金額(?:依保單幣別)?不得低於((?:[^,。]|,(?=\d{3}))+)(?:,|。)/, s0.b, end), fst = F(/首期保(?:險)?費(?:依保單幣別)?不得低於([^。]+?)。/, s0.b, end), one = F(new RegExp(`保險費不得低於新臺幣(${N})元,最高不得超過新臺幣(${N})元`), s0.b, end), tb = F(/保險費:新臺幣\(元\)最低保險費([\d,]+萬?)元最高保險費([\d,]+萬?)元/, s0.b, end), ag = F(/最低保險費新臺幣\(元\)被保險人投保年齡最低保險費U[A-Z]{2}AU[A-Z]{2}B未滿15足歲(\d+萬)元(\d+萬)元15足歲~(\d+)歲(\d+萬)元/, s0.b, end);
    const tgt = F(/每期最低目標保險費新臺幣\(元\)被保險人投保年齡每期最低目標保險費年繳半年繳季繳月繳未滿15足歲(\d{1,3},\d{3})-+15足歲以上(\d{1,3},\d{3})/, s0.b, end), ov = F(/每次繳交之不定期超額保險費不得低於新臺幣([\d,]+)元/, s0.b, end), cap = F(/同一保單年度所繳之超額保險費累計最高不超過該年度所繳目標保險費之(\d+)倍/, s0.b, end), usd = F(/幣別最低保險費每次繳交之保費上限美元(\d+萬)美元/, s0.b, end), tw = F(/最低保險費幣別被保險人投保年齡U[A-Z]{2}AU[A-Z]{2}B美元未滿15足歲([\d,]+)美元([\d,]+)美元15足歲~(\d+)歲([\d,]+)美元/, s0.b, end);
    const eachOf = (q) => { const l = mult(q.m[1]); return l.length ? { x: pick(l, p), l } : null; };
    if (tgt) r.first = cell(tgt, num(tgt.m[2]), num(tgt.m[2]), `目標每年 ${money("TWD", num(tgt.m[2]))}`, [["未滿 15 足歲", `每年 ${money("TWD", num(tgt.m[1]))}`]]);
    else if (ag) { r.first = cell(ag, num(ag.m[4]), num(ag.m[4]), money("TWD", num(ag.m[4])), [["未滿 15 足歲", `A 型 ${money("TWD", num(ag.m[1]))}／B 型 ${money("TWD", num(ag.m[2]))}`]]); }
    else if (tw) r.first = cell(tw, num(tw.m[4]), num(tw.m[4]), money("USD", num(tw.m[4])), [["未滿 15 足歲", `A 型 ${money("USD", num(tw.m[1]))}／B 型 ${money("USD", num(tw.m[2]))}`]]);
    else if (tb) r.first = cell(tb, num(tb.m[1]), num(tb.m[1]), money("TWD", num(tb.m[1])), [["最高", money("TWD", num(tb.m[2]))]]);
    else if (one) r.first = cell(one, num(one.m[1]), num(one.m[1]), money("TWD", num(one.m[1])), [["最高", money("TWD", num(one.m[2]))]]);
    else if (usd) r.first = cell(usd, num(usd.m[1]), num(usd.m[1]), money("USD", num(usd.m[1])));
    else if (fst || per) { const q = fst || per, e = eachOf(q); if (e) r.first = cell(q, e.l, e.x[1], money(...e.x), each(e.l)); }
    if (ov) r.topup = cell(ov, num(ov.m[1]), num(ov.m[1]), `不定期 ≥ ${money("TWD", num(ov.m[1]))}${cap ? `，每年 ≤ 目標保費 ${cap.m[1]} 倍` : ""}`);
    else if (per && !lump) { const e = eachOf(per); if (e) r.topup = cell(per, e.l, e.x[1], `每次 ≥ ${money(...e.x)}`, each(e.l)); }
    else if (lump) r.topup = cell(lump, "不可", null, "不可");
    return r;
  }
  return r;
}
/** 台壽沒有說明書：條款「保險費:係指…」與附表的保險費限制 */
function taiwanTerms(doc, r) {
  const F = (re, a, b) => doc.find(re, a, b); let h;
  const d = F(/保險費:係指要保人於(?:本契約投保時所交付之(躉繳保險費|第一期保險費)(及依第六條、第七條約定所繳交之保險費|及以後所繳交之保險費|及復效時所繳交之保險費|及第一期之後保險費或復效時所繳交之保險費|及其後至本契約年金累積期間屆滿日\(不含\)前所繳交之保險費)?|投保本契約時或契約變更時所約定之(月繳)保險費)。/);
  if (d) {
    const lump = /躉繳/.test(d.m[1] || ""), more = d.m[2] && !/復效時所繳交之保險費$/.test(d.m[2].replace(/^及第一期之後.*/, "")), again = /以後所繳交|第一期之後|其後至本契約|依第六條/.test(d.m[2] || "");
    r.pay = cell(d, d.m[0], null, d.m[3] ? "月繳" : lump ? (again ? "躉繳＋不定期" : "躉繳") : "彈性繳"); if (lump && !again) r.topup = cell(d, "不可", null, "不可"); void more;
  }
  if ((h = F(/本契約貨幣單位(美元|新臺幣)(躉繳|第一期)保險費繳交下限\(元\)([\d,]+萬?)元?(?:躉繳|第一期)保險費繳交上限\(元\)([\d,.]+(?:萬|億)?)元?/))) {
    const c = fcur(h.m[1]), n = num(h.m[3]); r.first = cell(h, n, n, money(c, n), [["最高", money(c, num(h.m[4].replace(/^(\d+)\.(\d)億$/, (_, x, y) => String((+x * 10 + +y) * 1e7))))]]);
    const t = F(/第一期(?:之後|以後)(?:所繳交之)?保險費下限\(元\)([\d,]+萬?)/, h.b, h.b + 200); if (t) r.topup = cell(t, num(t.m[1]), num(t.m[1]), `每次 ≥ ${money(c, num(t.m[1]))}`);
  } else if ((h = F(/最高金額不得高於(美元|新臺幣)([\d,]+萬?)元;最低金額不得低於(?:美元|新臺幣)([\d,]+萬?)元/))) { const c = fcur(h.m[1]); r.first = cell(h, num(h.m[3]), num(h.m[3]), money(c, num(h.m[3])), [["最高", money(c, num(h.m[2]))]]); }
  // 條款只寫「不得超過本公司網站公佈之上、下限範圍」：照寫，不寫成沒載明
  else if ((h = F(/(?:每次交付之保險費|交付之保險費|且)金額不得超過本公司網站公佈之上、下限範圍/, d ? d.a : 0))) { r.first = cell(h, null, null, "依公司網站公告"); if (!r.topup && d && !d.m[3]) r.topup = cell(h, null, null, "可（金額依公司網站公告）"); }
  if (!r.pay && (h = F(/超額保險費得以(定期或不定期|不定期)方式繳交,要保人應先繳足[^。]*。/))) { r.pay = cell(h, h.m[1], null, "定期（目標）＋超額"); r.topup = cell(h, null, null, "可（先繳足目標保費）"); }
  return r;
}
export const payTerm = (d, p) => premiumTerms(d, p).pay, minAmount = (d, p) => premiumTerms(d, p).first, topup = (d, p) => premiumTerms(d, p).topup, issueAge = (d, p) => premiumTerms(d, p).age;

// ---------- 免體檢上限（說明書投保規則的「免體檢授權額度」表；F147） ----------
/** 凱基變額壽險：「年齡 免體檢授權額度(新台幣) 0~60 歲 500 萬 61~70 歲 200 萬」→ { a, b, v, value, display, detail }；頁碼取表格那一頁（標題與表格可能分在兩頁） */
export function nonmedLimit(doc) {
  const h = doc.find(/年齡免體檢授權額度\((新台幣|新臺幣)\)((?:\d+[~\-]\d+歲[\d,]+萬)+)/); if (!h) return null;
  const rows = [...h.m[2].matchAll(/(\d+)[~\-](\d+)歲([\d,]+萬)/g)].map((m) => [`${m[1]}–${m[2]} 歲`, money("TWD", num(m[3])), +m[2]]); if (!rows.length) return null;
  const pre = doc.t.slice(Math.max(0, h.a - 160), h.a), all = /累計投資型商品免體檢授權額度/.test(pre), over = doc.find(/逾上表免體檢授權額度時,超出額度部份再與所有(?:與)?第一類商品累計計算體檢保額/, h.b, h.b + 40);
  const detail = rows.map(([a, b]) => [a, b]);
  if (all) detail.push(["計算方式", "體檢保額＝危險保額，累計所有投資型商品"]); if (over) detail.push(["超過額度", "超出部分與第一類商品累計計算"]);
  return { a: h.a, b: over ? over.b : h.b, v: rows.map((r) => r.slice(0, 2)), value: num(h.m[2].match(/歲([\d,]+萬)/)[1]), display: `${rows[0][1]}（${rows[0][2]} 歲以下）`, detail };
}

// ---------- 高保費折減（投資型：保費費用率依繳費金額分級；F147，比較表 discount 列） ----------
/** → { a, b, v, display, detail }；不寫 value：同一個鍵在非投資型是折扣 %，這裡是門檻金額，單位不同。只讀下面三種寫成表的格式，其他不猜 */
export function premiumTier(doc, p) {
  const pct = (s) => [...s.matchAll(/(\d+(?:\.\d+)?)%/g)].map((m) => +m[1]);
  // 法巴：「保費費用率(如下表:)2.5%1.5%0%(各約定幣別每次繳交之保險費金額)美元未達34,000元(者)達34,000(含)元,未達67,000元(者)達67,000(含)元以上歐元…」，最多 7 級；
  // 每個幣別各自驗證（未達的門檻數＝級數−1、遞增、最高一級＝最後一個門檻），排版錯亂的幣別略過；商品主要幣別讀不到就不寫
  let h = doc.find(new RegExp(`保費費用率((?:\\d+(?:\\.\\d+)?%){2,8})(?:(?:各約定幣別|約定外幣幣別)?每次繳交之保險費金額)?(?=${CURS})`));
  if (h) {
    const rates = pct(h.m[1]), end = doc.t.indexOf("、", h.b + 10), body = doc.t.slice(h.b, end > 0 ? Math.min(end, h.b + 2500) : h.b + 2500).replace(/元者/g, "元").replace(/元\(含\)/g, "(含)元").replace(/\(含\)元以上者/g, "(含)元以上");
    const blocks = [...body.matchAll(new RegExp(`(${CURS})((?:(?!${CURS}).)*)`, "g"))].map((m) => {
      const s = m[2].slice(0, (m[2].indexOf("以上") + 1 || m[2].length + 1) + 1), lo = [...s.matchAll(/未達([\d,]+)元/g)].map((x) => num(x[1])), t = s.match(/達([\d,]+)\(含\)元以上$/);
      return { c: CUR[m[1]], lo, top: t ? num(t[1]) : null };
    }).filter((b) => b.top && b.lo.length === rates.length - 1 && b.lo.every((x, i) => !i || x > b.lo[i - 1]) && b.top === b.lo[b.lo.length - 1]);
    const main = blocks.find((b) => b.c === mainCur(p)); if (!main) return null;
    const tiers = rates.map((r, i) => [i === 0 ? `未達 ${money(main.c, main.lo[0])}` : i === rates.length - 1 ? `${money(main.c, main.top)}以上` : `${money(main.c, main.lo[i - 1])}–${money(main.c, main.lo[i])}`, `${trim0(r)}%`]);
    const detail = [...tiers, ...blocks.filter((b) => b !== main).map((b) => [`${b.c} 門檻`, b.lo.map((x) => money(b.c, x)).join("／")])];
    return { a: h.a, b: h.b, v: [main.c, main.lo, rates], display: `${money(main.c, main.top)}以上 ${trim0(rates[rates.length - 1])}%`, detail };
  }
  // 凱基：「當次繳交金額目標保險費保費費用率超額保險費保費費用率未達1,000萬元1.5%1.5%1,000萬元(含)以上0%」
  h = doc.find(/當次繳交金額目標保險費保費費用率超額保險費保費費用率未達([\d,]+萬)元(\d+(?:\.\d+)?)%(\d+(?:\.\d+)?)%\1元\(含\)以上(\d+(?:\.\d+)?)%(?:(\d+(?:\.\d+)?)%)?/);
  if (h) {
    const c = "TWD"; if (mainCur(p) !== c) return null;   // 表頭「單位:新臺幣元」
    const n = num(h.m[1]), lo = h.m[2] === h.m[3] ? `${trim0(+h.m[2])}%` : `目標 ${trim0(+h.m[2])}%／超額 ${trim0(+h.m[3])}%`, hi = h.m[5] && h.m[5] !== h.m[4] ? `目標 ${trim0(+h.m[4])}%／超額 ${trim0(+h.m[5])}%` : `${trim0(+h.m[4])}%`;
    return { a: h.a, b: h.b, v: [[c, [n], [+h.m[2], +h.m[4]]]], display: `${money(c, n)}以上 ${hi}`, detail: [[`未達 ${money(c, n)}`, lo], [`${money(c, n)}以上`, hi]] };
  }
  // 台壽 P657、P658：保單管理費（每月費用率）依「累積所繳保險費扣除累積部分提領」的餘額分三級
  h = doc.find(/「累積所繳保險費」扣除「累積部分提領保單帳戶價值」後之餘額達:i\.新臺幣([\d,]+萬)元\(不含\)以下:保單年度12345\(含\)以後每月費用率((?:\d\.\d+%){4}0%)ii\.新臺幣\1元\(含\)以上,且新臺幣([\d,]+萬)元\(不含\)以下:保單年度12345\(含\)以後每月費用率((?:\d\.\d+%){4}0%)iii\.新臺幣\3元\(含\)以上:保單年度12345\(含\)以後每月費用率((?:\d\.\d+%){4}0%)/);
  if (h) {
    const a = num(h.m[1]), b = num(h.m[3]), f = (s) => { const r = pct(s).filter((x) => x > 0); return `帳戶管理費每月 ${trim0(r[0])}%→${trim0(r[r.length - 1])}%，收 ${r.length} 年`; };
    return { a: h.a, b: h.b, v: [["TWD", [a, b], [h.m[2], h.m[4], h.m[5]].map(pct)]], display: `${money("TWD", b)}以上 ${f(h.m[5]).replace(/^帳戶管理費/, "")}`,
      detail: [[`未達 ${money("TWD", a)}`, f(h.m[2])], [`${money("TWD", a)}–${money("TWD", b)}`, f(h.m[4])], [`${money("TWD", b)}以上`, f(h.m[5])], ["門檻計算", "累積所繳保險費扣除累積部分提領"]] };
  }
  return null;
}

// ---------- 部分提領的最低金額、保額規則 ----------
/** 每次最低提領、提領後帳戶最低 → { a, b, v, detail }（放在「部分提領」的細節） */
export function withdrawalMin(doc, p) {
  const out = (h, lo, rest) => {   // lo、rest：[[幣別, 數字]…]；兩邊幣別要一樣多
    if (!lo.length || lo.length !== rest.length || lo.some((x, i) => !(x[1] > 0) || x[0] !== rest[i][0])) return null;
    const eq = /等值/.test(h.m[0]) ? " 等值" : "", say = (l) => `≥ ${money(...pick(l, p))}${eq}`;
    return { a: h.a, b: h.b, v: [lo, rest], value: pick(lo, p)[1], display: say(lo), detail: [["每次提領", say(lo)], ["提領後帳戶價值", say(rest)]] };
  };
  let h;
  if ((h = doc.find(/每次(?:部分)?提領之保單帳戶價值(?:依保單幣別)?不得低於([^。;如]{3,60}?),?且(?:部分)?提領後的?保單帳戶價值(?:依保單幣別)?不得低於([^。;如]{3,60}?)。/))) return out(h, feeAmounts(h.m[1].replace(/幣兩佰元/, "幣二百元")), feeAmounts(h.m[2].replace(/幣兩佰元/, "幣二百元")));
  if ((h = doc.find(new RegExp(`(?:本契約計價貨幣|約定外幣)(${CURS})每次提領(?:最低金額標準|之保單帳戶價值最低金額)\\((?:外幣/)?元\\)(\\d{1,3}(?:,\\d{3})*)(?:每次提領後的)?保單帳戶價值最低金額(?:標準)?\\((?:外幣/)?元\\)(\\d{1,3}(?:,\\d{3})*?)(?=\\D|2\\.|$)`)))) return out(h, [[CUR[h.m[1]], num(h.m[2])]], [[CUR[h.m[1]], num(h.m[3])]]);
  return null;
}
const BANDS = /投保年齡\(歲\)((?:1[58]足?|0)[~至]\d\d(?:\d\d~\d\d)+)基本保額倍數((?:\d\.\d\d?)+)(?=[^\d.])/;
/** 保額規則：基本保額跟保費的關係。格子寫 41–50 歲那一級（或 45 歲男性） */
export function saRule(doc, p) {
  if (isVA(p)) return null; let h;
  if ((h = doc.find(BANDS))) {   // 國泰：第一次保險費 × 倍數表
    const ages = h.m[1].match(/(\d\d?)足?[~至](\d\d)/g).map((x) => x.match(/\d+/g).map(Number)), raw = doc.raw(h.a, h.b), k = (raw.split("倍數")[1] || "").match(/\d\.\d{1,2}/g) || [];
    const base = doc.find(/基本保額=([^×。=]{2,20})×基本保額倍數/, Math.max(0, h.a - 120), h.a), i = ages.findIndex(([lo, hi]) => lo === 41 && hi === 50);
    if (!base || ages.length !== k.length || i < 0 || k.some((x, j) => j && +x >= +k[j - 1])) return null;
    const name = base.m[1].replace(/^第一[次期]保險費$|^躉繳保險費$/, (x) => (x[0] === "躉" ? "躉繳保費" : "首期保費")).replace("保險費", "保費");
    return { a: base.a, b: h.b, v: [base.m[1], k.map(Number)], value: +k[i], display: `${name}×${k[i]}（41–50 歲）`, detail: ages.map(([lo, hi], j) => [`${lo}–${hi} 歲`, `${name}×${k[j]}`]) };
  }
  if ((h = doc.find(/投保年齡\(歲\)(1[58]足[~至]30)31~4041~5051~60[\d~足]*下限保險費×(\d\.\d+)保險費×(\d\.\d+)保險費×(\d\.\d+)保險費×(\d\.\d+)[^上]{0,120}上限保險費×(\d+)(?=註)/))) {   // 國泰：下限、上限兩列
    const [a, b, c, d, hi] = h.m.slice(2).map(Number); if (!(a > b && b > c && c > d && hi >= a)) return null;
    return { a: h.a, b: h.b, v: [a, b, c, d, hi], value: c, display: `保費×${c}–${hi}（41–50 歲）`, detail: [["15–30 歲", a], ["31–40 歲", b], ["41–50 歲", c], ["51–60 歲", d]].map(([k, x]) => [k, `保費×${x}–${hi}`]) };
  }
  if ((h = doc.find(/最低投保金額為(?:新臺幣)?([\d,]+萬?)(美元|元),最高為躉繳目標保險費之(\d+)倍/)) && !/新契約基本保額≧/.test(doc.t.slice(h.b, h.b + 700))) return { a: h.a, b: h.b, v: [num(h.m[1]), +h.m[3]], value: null, display: `${money(h.m[2] === "美元" ? "USD" : "TWD", num(h.m[1]))} 起，最高目標保費 ${h.m[3]} 倍`, detail: [] };
  if ((h = doc.find(/最低投保金額如下:投保年齡新契約基本保額15足歲~30歲目標保險費X([\d.]+?)31歲~40歲目標保險費X([\d.]+?)41歲~50歲目標保險費X([\d.]+?)51歲~60歲目標保險費X([\d.]+?)61歲/))) {
    const r = h.m.slice(1).map(Number), top = doc.find(/最高為躉繳目標保險費之(\d+)倍/, h.b, h.b + 160); return { a: h.a, b: top ? top.b : h.b, v: [...r, top && +top.m[1]], value: r[2], display: `目標保費×${r[2]} 起${top ? `，最高 ${top.m[1]} 倍` : ""}（41–50 歲）`, detail: ["15–30 歲", "31–40 歲", "41–50 歲", "51–60 歲"].map((k, i) => [k, `≥ 目標保費×${r[i]}`]) };
  }
  if ((h = doc.find(/最高為(躉繳目標|躉繳|年繳化目標)保險費之(\d+)倍/))) {   // 凱基：各年齡最低比率＋最高倍數
    const s = doc.t.slice(h.b, h.b + 700), m = s.match(/15足?歲~30歲31歲~40歲41歲~50歲新契約基本保額≧(\d+)%≧(\d+)%≧(\d+)%/); if (!m) return null;
    // 凱基 P596、P598：乙型看「基本保額＋目標保費」，戊型只看基本保額，兩張表分開印
    const two = s.match(/^.{0,60}?(.)型:被保險人當時之保險年齡15足?歲~30歲31歲~40歲41歲~50歲新契約基本保額\+新契約目標保險費≧(\d+)%≧(\d+)%≧(\d+)%新契約目標保險費.*?51歲~60歲61歲~7\d歲(?:--)?新契約基本保額\+新契約目標保險費≧(\d+)%.*?(.)型:被保險人當時之保險年齡15足?歲~30歲/);
    if (/新契約基本保額\+新契約目標保險費≧/.test(s) && !two) return null;
    const q = s.match(/51歲~60歲61歲~6\d歲(?:--)?新契約基本保額≧(\d+)%≧(\d+)%/);
    if (two) {
      const lo = two.slice(2, 6).map((x) => +x / 100 - 1), hi = [m[1], m[2], m[3], q && q[1]].map((x) => +x / 100), ages = ["15–30 歲", "31–40 歲", "41–50 歲", "51–60 歲"], say = (x) => `目標保費×${trim0(x)} 起`;
      return { a: h.a, b: h.b + m.index + m[0].length, v: [+h.m[2], ...lo, ...hi], value: null, display: `${two[1]}型 ${say(lo[2])}／${two[6]}型 ${say(hi[2])}，最高 ${h.m[2]} 倍（41–50 歲）`, detail: [...ages.map((k, i) => [`${two[1]}型 ${k}`, `保額＋目標保費 ≥ ${two[i + 2]}%`]), ...ages.filter((_, i) => hi[i]).map((k, i) => [`${two[6]}型 ${k}`, `≥ ${trim0(hi[i] * 100)}%`]), ["最高", `目標保費的 ${h.m[2]} 倍`]] };
    }
    return { a: h.a, b: h.b + m.index + m[0].length, v: [+h.m[2], ...m.slice(1, 4).map(Number)], value: +m[3] / 100, display: `目標保費×${trim0(m[3] / 100)} 起，最高 ${h.m[2]} 倍（41–50 歲）`, detail: [["15–30 歲", `≥ ${m[1]}%`], ["31–40 歲", `≥ ${m[2]}%`], ["41–50 歲", `≥ ${m[3]}%`], ...(q ? [["51–60 歲", `≥ ${q[1]}%`]] : []), ["最高", `目標保費的 ${h.m[2]} 倍`]] };
  }
  if ((h = doc.find(/保額倍數表年齡男性女性年齡男性女性最低倍數最高倍數/))) {   // 凱基 P605：逐歲的最低、最高倍數
    const pages = doc.seg.filter(([n]) => n > h.b && n < h.b + 2600); let hit = null;
    for (const [n, pi, li] of pages) { const tk = doc.pages[pi].split("\n")[li].trim().split(/\s+/); if (tk.length % 5 && tk.length !== 10) continue; for (let i = 0; i + 5 <= tk.length; i += 5) if (tk[i] === "45" && tk.every((x) => /^\d+$/.test(x))) hit = hit || { n, r: tk.slice(i + 1, i + 5).map(Number), len: tk.join("").length }; }
    if (!hit || hit.r[0] >= hit.r[1] || hit.r[2] >= hit.r[3]) return null;
    return { a: hit.n, b: hit.n + hit.len, v: hit.r, value: hit.r[0], display: `年化目標保費×${hit.r[0]}–${hit.r[1]}（45 歲男）`, detail: [["45 歲男", `${hit.r[0]}–${hit.r[1]} 倍`], ["45 歲女", `${hit.r[2]}–${hit.r[3]} 倍`]] };
  }
  if ((h = doc.find(/最低及最高基本保額投保倍數表年齡男性女性最低倍數最高倍數最低倍數最高倍數/))) {   // 國泰 P533：年化目標保險費 × 倍數
    for (const [n, pi, li] of doc.seg) { if (n < h.b || n > h.b + 600) continue; const l = doc.pages[pi].split("\n")[li].trim(), m = l.match(/^41~45\s*歲\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)$/); if (m) { const r = m.slice(1).map(Number); return { a: n, b: n + l.replace(/\s+/g, "").length, v: r, value: r[0], display: `年化目標保費×${r[0]}–${r[1]}（45 歲男）`, detail: [["41–45 歲男", `${r[0]}–${r[1]} 倍`], ["41–45 歲女", `${r[2]}–${r[3]} 倍`]] }; } }
    return null;
  }
  if ((h = doc.find(/投保年齡基本保額(?:\(甲型\)基本保額\(戊型\)|甲型戊型)?(?=(?:1\d歲~)?30歲≧\((第一期|躉繳)保險費-保費費用\))/)) || (h = doc.find(/基本保額投保年齡甲型戊型(?=(?:1\d歲~)?30歲≧\((第一期|躉繳)保險費-保費費用\))/))) {   // 台灣人壽：（保費 − 保費費用）× 倍數，甲型、戊型兩欄（乘號在 PDF 裡是私用區字元）
    const s = doc.t.slice(h.b, h.b + 900), two = /戊型/.test(h.m[0]), got = [...s.matchAll(/(?:(\d\d)歲~)?(\d\d)歲((?:[≧=]\((?:第一期|躉繳)保險費-保費費用\)[^\d]?\d\.\d\d)+)/g)], ages = [], rows = [];
    for (const m of got) { const k = [...m[3].matchAll(/([≧=])\([^)]*\)[^\d]?(\d\.\d\d)/g)].map((x) => [x[1], +x[2]]); if (+m[2] <= 60 && k.length !== (two ? 2 : 1)) return null; ages.push(m[1] ? `${m[1]}–${m[2]} 歲` : `${m[2]} 歲`); rows.push(k); }
    const i = ages.indexOf("41–50 歲"), base = h.m[1] === "躉繳" ? "躉繳保費" : "首期保費"; if (i < 0 || (two && rows[i][0][1] !== rows[i][1][1])) return null;
    const last = got[got.length - 1], top = doc.find(/每張保單之保額不得超過該張保單累計所繳保險費之(\d+)倍/, h.b, h.b + 1500), say = (x) => `${x[0] === "=" ? "＝" : "≥"} ${x[1]}`;
    return { a: h.a, b: h.b + last.index + last[0].length, v: [...rows.map((x) => x.map((y) => y[1])), top && +top.m[1]], value: rows[i][0][1], display: `${base}×${rows[i][0][1]} 起${top ? `，最高 ${top.m[1]} 倍` : ""}（41–50 歲）`,
      detail: [["計算基礎", `${base} − 保費費用`], ...ages.map((g, j) => [g, two && rows[j].length === 2 && rows[j][0].join() !== rows[j][1].join() ? `甲型 ${say(rows[j][0])}／戊型 ${say(rows[j][1])}` : say(rows[j][0])])] };
  }
  if ((h = doc.find(/基本保額:係指各期已繳納的保險費總額扣除所有部分提領帳戶金額之餘額,乘上要保人於要保書中所指定之百分比或倍數。/))) return { a: h.a, b: h.b, v: null, value: null, display: "（已繳−提領）×要保書指定倍數" };
  return null;
}
/** 外幣商品的計價幣別（real-data 只寫 FX 時用）：約定外幣的定義，或條款列出的各幣別提領下限 → { a, b, v:[幣別…] } */
export function currencies(doc, p) {
  const c = docCurrency(doc); if (c && !(c.v.length === 1 && c.v[0] === "TWD")) return { ...c, display: c.v.join("／") };
  const w = withdrawalMin(doc, { ...p, cur: "USD" }); if (!w || /等值/.test(w.display) || w.v[0].some((x) => x[0] === "TWD")) return null;
  const v = w.v[0].map((x) => x[0]); return { a: w.a, b: w.b, v, display: v.join("／") };
}
/** 範例停效年齡：說明書印出「報酬率 X% 時，N 歲停止效力」的最差情境；甲型、乙型範例各一組 */
export function lapseAge(doc, p) {
  if (isVA(p) || doc.kind !== "prospectus") return null;
  const hs = doc.all(/在假設投資報酬率([+-]?\d+)%的情形下,此保單將於被保險人(?:到達)?(\d+)歲時,因保單帳戶價值不足/); if (!hs.length) return lapseInTable(doc) || lapsePrinted(doc);
  const sets = []; for (const h of hs) { const r = +h.m[1], last = sets[sets.length - 1]; if (!last || r >= last[last.length - 1].r) sets.push([]); sets[sets.length - 1].push({ r, age: +h.m[2], h }); }   // 報酬率由高到低；又變高就是下一組範例
  const kind = (s) => { const t = doc.t.slice(Math.max(0, s[0].h.a - 6000), s[0].h.a), m = [...t.matchAll(/(甲|乙)型範例/g)].pop(); return m ? m[1] + "型" : null; }, ks = sets.map(kind);
  if (sets.length > 2 || ks.some((k) => !k) || new Set(ks).size !== ks.length) return null;
  const sg = (r) => (r > 0 ? "+" : r < 0 ? "−" : "") + Math.abs(r) + "%", low = sets.map((s) => s[s.length - 1]), f = low[0]; if (!(f.r < 0)) return null;
  return { a: f.h.a, b: f.h.b, v: sets.map((s) => s.map((x) => [x.r, x.age])), value: f.age, display: `${sg(f.r)}：${low.map((x, i) => `${ks[i]} ${x.age} 歲`).join("／")}停效`, detail: sets.flatMap((s, i) => s.map((x) => [`${ks[i]} ${sg(x.r)}`, `${x.age} 歲停效`])) };
}
/** 法巴：範例情境表只印第 1–5、10、20、30…年，停效的情境整排印「停效」。只知道「到那一歲已停效」，不推算是哪一年 */
function lapseInTable(doc) {
  for (const t of illustrationTables(doc)) {
    const hs = scenarioHeads(t.head), n = t.rows.get(1).length, w = (n - 2) / hs.length | 0, ys = [...t.rows.keys()], run = (r) => { let k = 0; while (r[r.length - 1 - k] === "停效") k++; return k / w; };
    if (hs.length < 3 || new Set(hs).size !== hs.length || !(hs[hs.length - 1] < 0)) continue;
    const seen = hs.map((h, i) => { const y = ys.find((k) => run(t.rows.get(k)) >= hs.length - i); return y && { h, y, age: +t.rows.get(y)[1], prev: ys[ys.indexOf(y) - 1] }; }).filter(Boolean), z = seen[seen.length - 1]; if (!z || z.h !== hs[hs.length - 1]) continue;
    const seg = doc.seg.find(([k, pi, li]) => k > t.a && new RegExp(`^\\s*${z.y}\\s+${z.age}\\s.*停效`).test(doc.pages[pi].split("\n")[li])); if (!seg) return null;
    const type = ([...doc.t.slice(Math.max(0, t.a - 2500), t.a).matchAll(/([甲乙丙])型/g)].pop() || [])[1], sg = (r) => (r > 0 ? "+" : r < 0 ? "−" : "") + Math.abs(r) + "%";
    return { a: seg[0], b: seg[0] + doc.pages[seg[1]].split("\n")[seg[2]].replace(/\s+/g, "").length, v: seen.map((x) => [x.h, x.age]), value: null, display: `${sg(z.h)}：${type ? type + "型 " : ""}${z.age} 歲已停效`,
      detail: seen.slice().reverse().map((x) => [sg(x.h), `第 ${x.prev} 年（${x.age - (x.y - x.prev)} 歲）有效，第 ${x.y} 年（${x.age} 歲）已停效`]) };
  }
  return null;
}
/** 一個報酬率一張表（台灣人壽、國泰），或一張表放兩個報酬率（凱基，只看最右邊的負報酬率）。台灣人壽停效的年度整排印「停效」「失效」；
 *  國泰、凱基印「-」：帳戶價值、身故給付、解約金都沒有了，寫「已歸零」。只看第一組範例（報酬率又變高就是下一組） */
function lapsePrinted(doc) {
  const set = []; for (const t of illustrationTables(doc)) { const hs = scenarioHeads(t.head); if (!hs.length) continue; const r = hs[hs.length - 1]; if (set.length && r >= set[set.length - 1].r) break; set.push({ r, t, one: new Set(hs).size === 1 }); }
  const z = set[set.length - 1]; if (set.length < 2 || !(z.r < 0)) return null;
  const word = (r) => (r.slice(-2).some((x) => /^[停失]效$/.test(x)) ? "已停效" : r.length >= 6 && r.slice(-3).every((x) => /^-+$/.test(x)) ? "已歸零" : null), sg = (r) => (r > 0 ? "+" : r < 0 ? "−" : "") + Math.abs(r) + "%";
  const look = ({ r, t }) => { const ys = [...t.rows.keys()], y = ys.find((k) => word(t.rows.get(k))), prev = y && ys[ys.indexOf(y) - 1], end = ys[ys.length - 1]; return { r, t, y, prev, word: y && word(t.rows.get(y)), age: +t.rows.get(y || end)[1], end }; };
  const all = (set.every((x) => x.one) ? set : [z]).map(look), w = all[all.length - 1]; if (!w.y || !w.prev) return null;
  const tail = w.word === "已停效" ? "[停失]效" : "-\\s*$", seg = doc.seg.find(([k, pi, li]) => k > w.t.a && new RegExp(`^\\s*${w.y}\\s+${w.age}\\s.*${tail}`).test(doc.pages[pi].split("\n")[li])); if (!seg) return null;
  const type = ([...doc.t.slice(Math.max(0, set[0].t.a - 1200), set[0].t.a).matchAll(/(?:保險型態(?:之選擇|選擇)?為?|基本保額|投保|[(]|^)([甲乙丙丁戊])型/g)].pop() || [])[1];
  return { a: seg[0], b: seg[0] + doc.pages[seg[1]].split("\n")[seg[2]].replace(/\s+/g, "").length, v: all.map((x) => [x.r, x.y ? x.age : null]), value: null, display: `${sg(w.r)}：${type ? type + "型 " : ""}${w.age} 歲${w.word}`,
    detail: all.slice().reverse().map((x) => [sg(x.r), x.y ? `第 ${x.prev} 年（${x.age - (x.y - x.prev)} 歲）有效，第 ${x.y} 年（${x.age} 歲）${x.word}` : `表列到第 ${x.end} 年（${x.age} 歲）仍有效`]) };
}
/** 富邦每頁頁首的「商品代號:VAUF」（其他公司的代碼在條款檔名，js/compare-core.js codeOf） */
export function productCode(doc, p) {
  if (p.co !== "fubon") return null; const re = /商品代[號碼][:：]([A-Z]{3,4}(?:\/[A-Z]{3,4})?)(?![A-Z])/;
  for (let i = 0; i < Math.min(3, doc.pages.length); i++) { const ls = doc.pages[i].split("\n"), li = ls.findIndex((l) => re.test(l.replace(/\s+/g, ""))); if (li < 0) continue;
    const v = ls[li].replace(/\s+/g, "").match(re)[1], s = doc.seg.find((x) => x[1] === i); return s && { a: s[0], b: s[0] + 1, v, value: v, display: v, at: { page: i + 1, excerpt: ls[li].replace(/\s+/g, " ").trim() } }; }
  return null;
}
/** 收益分配與撥回怎麼給：條款列出的選項（現金、再投入、停泊帳戶） */
export function payout(doc) {
  const cash = doc.find(/當次收益分配金額以匯款方式給付予要保人|以現金(?:給付)?方式匯入要保人|約定以現金給付者|現金收益者\(指投資標的名稱有標明配息或撥現之投資標的\):本公司於該收益實際分配日起算十五日內主動給付|主動給付(?:之|並|予)|要保人得選擇將收益分配以現金給付|所約定以匯款方式給付之條件時(?=,本契約用以配置當次提減)/);
  const again = doc.find(/再購原(?:收益分配或撥回資產之)?投資標的|二、非現金收益者:本公司應將分配之收益[^。]{0,60}投入該投資標的|若非現金者,[^。]{0,60}按下列方式處理|累積單位數:?本公司應於該實際分配日,依[^。]{0,60}換算單位數|二、收益投資機制:當次收益分配金額|將分配之收益於該收益實際分配日投入該(?:指數股票型基金|共同基金|投資標的)|二、投資標的單位數:本公司應於實際分配日[^。]{0,40}配置於同一投資標的/);
  const park = doc.find(/投資配置於配息停泊標的|「配置於同幣別停泊帳戶」|投入(?:該投資標的相同幣別之|本公司|美元之)?(?:「[^」]{0,20})?(?:資金)?停泊帳戶|配置於同投資標的幣別之專屬帳戶|配置於與該?投資標的計價幣別相同之停泊帳戶/);
  const move = doc.find(/轉入(?:與其所購買結構型商品相同幣別之)?貨幣帳戶或共同基金/), coin = doc.find(/配置於[^。、:]{2,14}貨幣帳戶:?本公司應於該實際分配日|貨幣帳戶:係指[^。]{0,90}本契約用以配置當次提減\(撥回\)投資資產金額/);   // 法巴 P404、P480、P497；凱基 P604、P634；法巴 P409、P410
  const on = [[cash, "現金"], [again, "再投入"], [park, "停泊帳戶"], [move, "貨幣帳戶或基金"], [coin, "貨幣帳戶"]].filter((x) => x[0]); const only = cash && on.length === 1 && doc.find(/當次收益分配金額併入保單帳戶價值中尚未投入投資標的之未投資金額/); if (!cash || (on.length < 2 && !only)) return null;   // 只認出一種時可能是漏讀，不寫
  const h = cash, rider = doc.kind === "prospectus" && doc.find(/申請本批註條款並指定現金提解再投入原投資之全委標的/), kinds = ["現金", "再投入", "停泊帳戶", "貨幣帳戶或基金", "貨幣帳戶"].filter((k) => on.some((x) => x[1] === k) || (rider && k === "再投入"));   // 富邦：再投入寫在說明書後面附的批註條款，保單條款本文沒有，這時以說明書為準
  return { a: h.a, b: h.b, v: rider ? kinds : null, _v: kinds, value: null, display: kinds.join("／"), ...(rider ? { detail: [["再投入", "申請「全委標的現金提解金額之再投入批註條款」，自己選比例"]] } : {}) };
}

/** 連結投資標的的種類。各家叫法不同，統一成五種：共同基金、ETF（指數股票型、主動式交易所交易基金）、全委帳戶（投資帳戶、委託投資帳戶、全權委託管理帳戶）、債券、結構型商品。
 *  只認文件列出來的投資標的；費用表的通用文字（「共同基金：由投資機構收取」）不算，因為沒有連結的種類也會印。貨幣帳戶、停泊帳戶是暫放用的，放在明細。清單寫在另外的批註條款、看不出種類時照寫「詳見批註條款」 */
const FUND_KINDS = ["共同基金", "ETF", "全委帳戶", "債券", "結構型商品"];
export function funds(doc, p) {
  const out = (h, b, has, o = {}) => {
    const kinds = FUND_KINDS.filter((k) => has.includes(k)), list = kinds.concat(o.more ? ["其他（詳見批註條款）"] : []); if (!list.length) return null;
    const notes = [...new Set(o.notes || [])];
    return { a: h.a, b, v: o.weak ? null : list, value: null, display: list.join("・"), detail: [...(o.detail || []), ...(notes.length ? [["投資標的清單", notes.join("、")]] : [])] };
  };
  const last = (re) => doc.all(re).pop() || null;
  if (p.co === "cardif") {
    if (doc.kind !== "clause") return null;
    const h = last(/附表[二三]投資標的表/); if (!h) return null; const e = doc.find(/計價幣別投資標的是否|一、發行條件/, h.b, h.b + 900), b = e ? e.a : h.b + 160, s = doc.t.slice(h.b, b), has = [];
    if (/共同基金/.test(s)) has.push("共同基金"); if (/指數股票型基金/.test(s)) has.push("ETF"); if (/投資帳戶/.test(s)) has.push("全委帳戶"); if (/普通公司債/.test(s)) has.push("債券"); if (/結構型商品/.test(s)) has.push("結構型商品");
    return out(h, b, has, { notes: [...s.matchAll(/「([^」]+批註條款[^」]*)」/g)].map((m) => m[1]), detail: /貨幣帳戶/.test(s) ? [["另有", "貨幣帳戶"]] : [] });
  }
  if (p.co === "cathay") {
    const h = doc.find(/附件一?[:：]投資標的表/), general = (at) => { const s = doc.t.slice(h.b, at); return s.lastIndexOf("停泊標的(") <= s.lastIndexOf("一般投資標的"); }, CU = "(?=美元|新臺幣|澳幣|歐元|日圓|人民幣)";
    const t = h && doc.all(new RegExp(`(?:委託投資帳戶|指數股票型|股票型|債券型|平衡型|組合型|多重資產型|貨幣市場型)(?:基金)?${CU}`), h.b)
      .filter((x) => !/^貨幣/.test(x.m[0]) || general(x.a));   // 貨幣市場基金：列在「一般投資標的」才算，停泊標的不算
    if (doc.kind === "clause") {
      if (!t || !t.length) return null; const n = (re) => t.filter((x) => re.test(x.m[0])).length, a = n(/^委託/), e = n(/^指數/), f = t.length - a - e;
      return out(t[0], t[0].b, [...(f ? ["共同基金"] : []), ...(e ? ["ETF"] : []), ...(a ? ["全委帳戶"] : [])]);   // 條款後面附好幾份批註條款，每份各有一張表，全部都算
    }
    const q = doc.find(/投資標的名稱如下表(?:一般投資標的名稱簡稱\(註\)國泰人壽委託)?/); if (!q) return null;   // P574、P575 的條款只寫「詳如批註條款」，要靠說明書的清單
    const s = doc.t.slice(q.b, q.b + 9000).split(/投資機構如下表/)[0].split(/(?:配息|募集)停泊標的名稱/)[0];
    return out(q, q.b, [...(/基金(?=\(|-|[A-Z]|國|$)/.test(s) ? ["共同基金"] : []), ...(/國泰人壽委託/.test(q.m[0] + s) ? ["全委帳戶"] : [])]);
  }
  if (p.co === "fubon") {
    const h = doc.find(/(?:提供多檔|自由選擇多檔)([^。]{2,80}?)(?=作為投資標的|。)/); if (!h) return null; const s = h.m[1];
    return out(h, h.b, [...(/精選基金/.test(s) ? ["共同基金"] : []), ...(/指數股票型基金|交易所交易基金/.test(s) ? ["ETF"] : []), ...(/全權委託投資帳戶/.test(s) ? ["全委帳戶"] : [])], { detail: /貨幣帳戶/.test(s) ? [["另有", "貨幣帳戶"]] : [] });
  }
  if (p.co === "kgi") {
    if (doc.kind === "clause") {   // 附表一只寫清單在哪一份批註條款；說明書有完整的表時用說明書
      const h = last(/附表一、投資標的一覽表/); if (!h) return null; const e = doc.find(/附表二、相關費用/, h.b), b = e ? Math.min(e.a, h.b + 260) : h.b + 160, s = doc.t.slice(h.b, b);
      return out(h, b, [...(/一般投資標的/.test(s) ? ["共同基金"] : []), ...(/指數股票型基金/.test(s) ? ["ETF"] : []), ...(/全權委託管理帳戶|全委帳戶/.test(s) ? ["全委帳戶"] : [])], { weak: true, notes: [...s.matchAll(/詳如(凱基人壽[^。]+?批註條款(?:\([^)]+\))?)/g)].map((m) => m[1]) });
    }
    const f = doc.find(/開放式(?:股票|債券|固定收益|多重資產|平衡|指數|組合)型基金(?=無|\d|不超過)/), e = doc.find(/(?:開放式指數股票型基金|主動式交易所交易基金)(?=每月收取)/), a = doc.find(/全權委託管理帳戶(?=無[\d不每]|每月收取|投資標的名稱|\(單位)/), at = [f, e, a].filter(Boolean).sort((x, y) => x.a - y.a)[0];
    return at ? out(at, at.b, [...(f ? ["共同基金"] : []), ...(e ? ["ETF"] : []), ...(a ? ["全委帳戶"] : [])]) : null;
  }
  if (p.co === "taiwanlife") {
    if (doc.kind !== "clause") return null;
    const h = last(/附表[四五六]:投資標的一覽表/); if (!h) return null; const s = doc.t.slice(h.b, h.b + 200), notes = [...s.matchAll(/(台灣人壽[^。:]{2,30}?批註條款)/g)].map((m) => m[1]), b = h.b + Math.min(180, notes.length ? s.lastIndexOf(notes[notes.length - 1]) + notes[notes.length - 1].length : 120);
    const etf = doc.find(/投資標的:係指[^。]{0,80}區分為下列[一二三四]種標的:\(一\)指數股票型基金/); if (etf) return out(etf, etf.b, ["ETF"], { notes });
    const only = /投資標的一覽表附表[^。]{0,4}之一:共同基金|^[^附]{0,200}附表六之一:共同基金/.test(s) || /^若投資標的為配息型基金/.test(s);
    return out(h, b, [...(only ? ["共同基金"] : []), ...(/全權委託帳戶/.test(s) ? ["全委帳戶"] : []), ...(/國際債券/.test(s) ? ["債券"] : [])], { notes, more: notes.some((x) => !/全權委託帳戶|國際債券/.test(x)) });
  }
  return null;
}
