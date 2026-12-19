/* api/_agent/quick.js — 小助手的快答（2026-12-19 使用者要求：2 秒內、數字完全精準）：
 *   問的是「某幾張商品的某一格」（借款成數、第 3 年解約費率、免費轉換幾次、年金最晚幾歲開始領…），直接用比較表那一格（已逐格對過 PDF）回答，不問模型，幾十毫秒。
 *   quickAnswer(question, page) → { reply, marks } 或 null（不是這種問題、認不出欄位、問了兩件事以上、要分析或解釋的，交給模型）。
 *   marks：[{ text, id, field, doc, page, url }]：回答裡要畫底線的字（結論句、每張商品的值），點了開原文那一頁，前端用 compare-quotes.json 的螢光筆位置（跟比較表點格子一樣）。
 *   商品：問題點名的優先；沒點名就用比較表上的（page.ids）。 */
import "../../js/compare-core.js";
import { site, docs } from "./data.js";
import { parse } from "../_rag/search.js";
import { yearIn } from "../../agent/tools/numbers.js";
import { hasText, searchDoc } from "./clauses.js";

// 商品名稱的專名（同 js/assistant.js 的 coreOf）：「法商法國巴黎人壽豐祿人生外幣變額年金保險(乙型)」→「豐祿人生」
export const coreOf = (n) => String(n || "").replace(/^(法商)?.{2,6}人壽/, "").replace(/^(外幣計價|新臺幣計價|美元|外幣)+/, "").split(/外幣|美元|澳幣|新臺幣|台幣|變額|萬能|利率變動|分紅|不分紅|年金|終身|壽險|保險|定期|[(（－–-]/)[0];
const shortName = (p) => coreOf(p.name) || p.name;

// 一格一格的認法。re：問的是這一格；need：還要有這種問法（沒有就交給模型）；not：問的其實是別的事（「借款利率」不是借款成數）
const FIELDS = [
  { key: "gmdb_fee", re: /身故保證費|最低身故保證費|保證費用|GMDB\s*費/i },
  { key: "min_guarantee", re: /最低身故保證|保證最低身故|身故保證|身故.{0,4}保本/, not: /費/ },
  { key: "loan_ratio", re: /保(?:險)?單借款|借款成數|質借|週轉|周轉|借(?:多少|幾成|到)/, need: /成數|幾成|%|％|百分之|上限|最多|最高|多少/, not: /利率|利息|還款|償還|期限|申請|文件|停效/ },
  { key: "surrender_schedule", re: /解約費(?:用)?率?|(?:解約|退保|不想要了?|不要了).{0,8}(?:扣|收|費)/, not: /解約金|部分提領/ },
  { key: "withdrawal", re: /部分提領|部份提領|提領.{0,4}(?:費|手續)/, need: /費|扣|收|多少|幾次|免費|錢/, not: /最低|最少|下限|門檻|申請|生效|多久/ },
  { key: "switch_fee", re: /(?:投資標的|標的|基金)?轉換|換(?:基金|標的)/, need: /費|扣|收|多少|幾次|次數|免費|錢/, not: /保單轉換|契約轉換|匯率|幣別|生效|多久|申請/ },
  { key: "front_fee", re: /保費費用|前置費用?|前收費用?|附加費用/ },
  { key: "account_fee", re: /帳戶管理費|保單管理費/ },
  { key: "maint_fee", re: /保單維護費|維護費|行政費/ },
  { key: "topup", re: /追加|增額保(?:險)?費|超額保(?:險)?費/, not: /上限|最高|累計/ },
  { key: "min_amount", re: /最低(?:保費|保額|投保|保險費)|保(?:險)?費下限|起投|最少.{0,6}(?:才能買|投保)/ },
  { key: "issue_age", re: /投保年齡|承保年齡|幾歲.{0,4}(?:可以|能)?(?:買|投保)/ },
  { key: "annuity_min_accum", re: /年金累積期間|累積期|最(?:快|早).{0,8}(?:開始)?領(?:年金|錢)|(?:放|等).{0,4}幾年.{0,8}領(?:年金|錢)/, label: "最早開始領年金" },
  { key: "annuity_age", re: /年金化年齡|年金給付開始日|最晚.{0,6}(?:開始)?領年金|開始領年金.{0,6}(?:最晚|幾歲)|年金化/, not: /累積期|最快|最早/ },
  { key: "annuity_max_age", not: /開始日|開始領|年金化/, re: /最高給付年齡|領到幾歲|領到.{0,3}(?:多老|幾歲)|(?:年金|給付).{0,8}(?:最晚|最高|最多).{0,4}(?:領到|給付到|到幾歲)/ },
  { key: "annuity_guarantee", re: /保證期間|保證期|保證領/ },
  { key: "annuity_cap", re: /年金.{0,6}(?:上限|下限|上下限)|年金金額.{0,4}(?:上限|下限|最高|最低)/ },
  { key: "annuity_remainder", re: /未支領|剩下.{0,6}(?:年金|沒領)/ },
  { key: "annuity_freq", re: /給付頻率|幾.{0,2}領一次|月給付|季給付/ },
  { key: "bonus", re: /加值給付|加值回饋|回饋金/ },
  { key: "payout", re: /撥回|提解|配息方式/ },
  { key: "currency", re: /幣別|什麼幣|哪種貨幣|計價幣/ },
  { key: "pay_term", re: /繳費年期|繳費方式|怎麼繳/ },
];
const YN = /有沒有|有無|是否|可不可以|能不能|可以.{0,8}嗎|有.{0,8}嗎/, NO = /^(?:無|未提供|不可|不提供|沒有|否|不適用)/;
const ASK = /多少|幾|嗎|呢|是否|有沒有|哪|什麼|怎麼收|[?？]/;
// 要分析、解釋、比好壞、算錢的，交給模型（第一句照樣先回答）
const DEEP = /為什麼|為何|怎麼(?:做到|算|計算|來的|會)|划算|建議|推薦|適合|哪[個張]?(?:比較)?好|比較好|差在哪|差別|差異|影響|分析|策略|風險|優缺點|值得|原因|意思|是什麼|什麼是|定義|解釋|規定|條件|假設|試算|金額|多少錢|拿回|領回|賺/;
// 叫小助手做事的
const CHANGE = /變更|更改|改成|改為|改變|取消|終止|延後|延長|提前|撤銷|中途|轉成|轉為/;
const ACT = /打開|開啟|加入|加上|拿掉|移除|刪|匯出|下載|投影|只看|跳到|切到|放大|縮小|建立|拉出來|列出|找出?(?:有|哪)/;

// 欄位名稱：比較表的列名（同一份，不會跟畫面不一樣）；有些改成內行人的說法
const NICE = { switch_fee: "投資標的轉換", min_amount: "最低保費", annuity_age: "年金給付開始日", annuity_min_accum: "最早開始領年金", topup: "追加保費", min_guarantee: "最低身故保證", gmdb_fee: "身故保證費用", loan_ratio: "保單借款成數", surrender_schedule: "解約費率", annuity_max_age: "年金最高給付年齡", annuity_guarantee: "年金保證期間" };
let _labels = null;
const labels = () => {   // 全部列名（只有一張商品時，比較表會省略幾列，所以另外建一次）
  if (_labels) return _labels;
  const inv = site().products.filter((p) => p.line === "inv").slice(0, 2).map((p) => p.id), t = globalThis.CompareCore.build(site().products, inv, { meta: site().meta, docs: docs() });
  return (_labels = Object.fromEntries(t.groups.flatMap((g) => g.rows).map((r) => [r.key, r.label])));
};
const labelOf = (row, f) => NICE[f.key] || f.label || (row && row.label) || labels()[f.key] || f.key;
/** 比較表那一格；沒有這一列（年金累積期間不出列）就用 compare-fields.json 那一格 */
function cellsOf(key, ids) {
  const core = globalThis.CompareCore, t = core.build(site().products, ids, { meta: site().meta, docs: docs(), min: 1, keepSame: true }), row = t.groups.flatMap((g) => g.rows).find((r) => r.key === key);
  if (row) return { row, cells: ids.map((id) => row.cells[id] || null) };
  const F = docs().fields || {};
  return { row: null, cells: ids.map((id) => { const c = (F[id] || {})[key]; return c && c.display ? { ...c, source: { doc: c.doc, page: c.page, url: null } } : null; }) };
}
const has = (c) => c && !c.missing && c.display && !/^(?:—|-|條款未載明)$/.test(String(c.display));
// 補充（通知門檻、變更期限…）：已經寫在值裡的數字不重複說
const nums = (x) => String(x).match(/\d[\d,.]*/g) || [];
const det = (c) => (c.detail || []).filter(([k, v]) => k && v && !/各幣別|投資標的清單/.test(k) && !(nums(v).length && nums(v).every((n) => String(c.display).includes(n)))).slice(0, 3).map(([k, v]) => `${k}：${plain(v)}`).join("；");
// 比較表的簡寫換成條款的說法（給保險業的人看）：「≥」「≤」寫成字、拿掉「（條款 p.5）」
const plain = (v) => String(v).replace(/（(?:條款|說明書)\s*p\.?\s*\d+）/g, "").replace(/^\s*≥\s*/, "最低 ").replace(/^\s*≤\s*/, "最高 ").replace(/\s*≥\s*/g, "至少 ").replace(/\s*≤\s*/g, "不超過 ").trim();
const FEE = /^(?:front_fee|account_fee|maint_fee|gmdb_fee|withdrawal|switch_fee)$/;
/** 一張商品的結論句（不含句號）：常見的幾格照條款的寫法說；其他「X的欄位為值」或「X的欄位：值」 */
function phrase(key, c, n, label) {
  const d = String(c.display), m = (re) => re.exec(d);
  let x;
  if (key === "loan_ratio") return `${n}的保單借款上限為保單帳戶價值的 ${d}`;
  if (key === "annuity_min_accum" && (x = m(/^第 (\d+) 週年$/))) return `${n}最早可以從第 ${x[1]} 保單週年日開始領年金`;
  if (key === "annuity_age" && (x = m(/^≤\s*(\d+)\s*歲，預設\s*(\d+)/))) return `${n}的年金給付開始日最晚為被保險人保險年齡達 ${x[1]} 歲之保單週年日；未選擇時為 ${x[2]} 歲之保單週年日`;
  if (key === "switch_fee" && (x = m(/^每年\s*(\d+)\s*次免費，之後\s*(.+)$/))) return `${n}每一保單年度提供 ${x[1]} 次免費轉換，第 ${+x[1] + 1} 次起每次收 ${x[2]}`;
  if (key === "withdrawal" && (x = m(/^每年\s*(\d+)\s*次免費，超過每次\s*(.+)$/))) return `${n}每一保單年度提供 ${x[1]} 次免費部分提領，第 ${+x[1] + 1} 次起每次收 ${x[2]}`;
  if (key === "annuity_guarantee" && (x = m(/^([\d／]+)\s*年$/))) { const a = x[1].split("／"); return `${n}的年金保證期間可選 ${a.length > 1 ? `${a.slice(0, -1).join("、")} 或 ${a.at(-1)}` : a[0]} 年`; }
  if (key === "annuity_max_age" && (x = m(/^(\d+)\s*歲$/))) return `${n}的年金最高給付到被保險人 ${x[1]} 歲`;
  if (NO.test(d)) { const why = (d.match(/（(.+)）$/) || [])[1]; return FEE.test(key) ? `${n}不收${label}${why ? `（${why}）` : ""}` : `${n}沒有提供${label}`; }
  const v = plain(d);
  return /^每/.test(v) && !/[；:：]/.test(v) ? `${n}的${label}${v}` : /[，；、／:：]/.test(v) ? `${n}的${label}：${v}` : `${n}的${label}為 ${v}`;
}
const latin = (n) => (/[A-Za-z0-9]$/.test(n) ? n + " " : n);   // 「iFund 的」
const rate = (v) => `${+(+v).toFixed(2)}%`;
/** 解約費率逐年寫法：「第 1 年 7%、第 2 年 5%…，第 6 年起 0%」 */
function years(rs) {
  const v = (rs || []).map(Number), end = v.findIndex((x, i) => x === 0 && v.slice(i).every((y) => y === 0)), n = end < 0 ? v.length : end;
  return v.slice(0, n).map((x, i) => `第 ${i + 1} 年 ${rate(x)}`).join("、") + (end >= 0 ? `，第 ${end + 1} 年起 0%` : "");
}

// 問「有沒有某種給付」（長照、重大疾病、豁免保費…）：比較表的完整給付項目沒有、條款全文也找不到這些詞，才由程式回答「沒有」；
// 全文有找到（可能是除外條款、名詞定義，也可能真的有）就交給模型讀原文。words 是條款全文要搜的詞
const BENEFITS = [
  { re: /長期照顧|長期照護|長期看護|長照/, words: ["長期照顧", "長期照護", "長期看護", "長照", "照護"], no: "長期照顧保險金" },
  { re: /重大疾病|重大傷病|特定傷病|重疾/, words: ["重大疾病", "重大傷病", "特定傷病"], no: "重大疾病的給付" },
  { re: /豁免|免繳保費/, words: ["豁免", "免繳"], no: "豁免保險費的約定" },
  { re: /失能|殘廢/, words: ["失能", "殘廢"], no: "失能保險金" },
  { re: /住院|醫療|手術/, words: ["住院", "醫療", "手術"], no: "醫療或住院給付" },
  { re: /癌症|罹癌/, words: ["癌"], no: "癌症的給付" },
];
const BYN = /有沒有|有無|是否|可不可以|能不能|可以.{0,10}嗎|有.{0,10}嗎|哪[一幾]?張/;
function benefitAnswer(q, ids) {
  const bs = BENEFITS.filter((b) => b.re.test(q)); if (!bs.length) return undefined;   // 不是在問給付
  if (!BYN.test(q) || !ids.length) return null;
  const { cells } = cellsOf("coverage", ids), name = ids.map((id) => shortName(site().products.find((x) => x.id === id))), nm = name.map(latin);
  const items = cells.map((c) => (c ? String(((c.detail || []).find(([k]) => k === "完整給付項目") || [])[1] || c.display || "") : ""));
  // 問的給付是最後提到的那一個（「失能的話可以豁免保費嗎」問的是豁免，失能是條件）；條款全文每一個都要找不到
  const words = [...new Set(bs.flatMap((b) => b.words))], label = bs.map((b) => [b, q.search(b.re)]).sort((a, b) => b[1] - a[1])[0][0].no;
  const st = ids.map((id, i) => { if (!items[i] || !hasText(id)) return "?"; if (bs.some((b) => b.re.test(items[i]))) return "yes"; const r = searchDoc(id, [words.join("|")]); return r && r.count ? "?" : "no"; });
  if (st.includes("?")) return null;
  const marks = [], mark = (text, i) => { const c = cells[i], s = c && c.source; if (!s || !s.page) return; const first = items[i].split(/[、，,]/)[0], r = first && searchDoc(ids[i], [first], { per: 3, chars: 120 }), hit = r && r.passages.find((x) => x.page === s.page);
    marks.push({ text, id: ids[i], field: "coverage", doc: s.doc || "clause", page: s.page, url: s.url || null, ...(hit ? { quote: hit.text, want: first } : {}) }); };
  const quoted = words.slice(0, 3).map((w) => `「${w}」`).join("");
  const lines = [];
  if (ids.length === 1) {
    if (st[0] === "yes") { const head = `有。${nm[0]}的給付項目包含${bs.map((b) => (items[0].match(new RegExp(`[^、，,]*(?:${b.re.source})[^、，,]*`)) || [""])[0]).filter(Boolean).join("、")}`; lines.push(`${head}。`, `完整給付項目：${items[0]}。`); mark(head.slice(2), 0); }
    else { const head = `${nm[0]}沒有${label}`; lines.push(`${head}。`, `條款的給付項目為${items[0]}，條款全文也沒有${quoted}的約定。`); mark(head, 0); }
  } else if (st.every((x) => x === "no")) {
    const head = `表上 ${ids.length} 張都沒有${label}`; lines.push(`${head}。`); mark(head, 0);
    ids.forEach((id, i) => { lines.push(`${name[i]}：給付項目為${items[i]}。`); mark(name[i], i); });
    lines.push(`${ids.length} 張的條款全文都沒有${quoted}的約定。`);
  } else {
    const yes = ids.map((_, i) => i).filter((i) => st[i] === "yes"), no = ids.map((_, i) => i).filter((i) => st[i] === "no");
    const head = `有${label.replace(/的約定$/, "")}的是${yes.map((i) => name[i]).join("、")}`; lines.push(`${head}${no.length ? `；${latin(no.map((i) => name[i]).join("、"))}沒有` : ""}。`); mark(head, yes[0]);
    yes.forEach((i) => { lines.push(`${name[i]}：給付項目為${items[i]}。`); mark(name[i], i); });
    if (no.length) lines.push(`${latin(no.map((i) => name[i]).join("、"))}的給付項目與條款全文都沒有${quoted}的約定。`);
  }
  return { reply: lines.join("\n"), marks, field: "coverage", ids };
}

export function quickAnswer(question, page) {
  const q = String(question || "").trim();
  if (!q || q.length > 80 || !ASK.test(q) || DEEP.test(q) || ACT.test(q)) return null;
  if (page && page.tab === "dev") return null;   // 商品開發分頁問的是草稿
  { let p; try { p = parse(q); } catch { p = null; }
    const named = p ? p.ids.filter((id) => site().products.some((x) => x.id === id)) : [], at = (named.length ? named : page && page.tab === "ins" ? page.ids || [] : []).slice(0, 10);
    const b = benefitAnswer(q, at); if (b !== undefined) return b; }
  if (CHANGE.test(q)) return null;   // 「年金給付開始日可以變更嗎」問的是能不能改、怎麼改，不是那一格的值
  const hits = FIELDS.map((f) => [f, q.match(f.re)]).filter(([f, m]) => m && !(f.not && f.not.test(q)) && (!f.need || f.need.test(q)));
  // 一個詞被兩格認到（「身故保證費用」）：留比較長的那一個；還是兩格以上就是問了兩件事，交給模型
  const keep = hits.filter(([, m]) => !hits.some(([, n]) => n !== m && n.index <= m.index && n.index + n[0].length >= m.index + m[0].length && n[0].length > m[0].length));
  if (keep.length !== 1) return null;
  const f = keep[0][0];
  let p; try { p = parse(q); } catch { return null; }
  if (p.unknown.length) return null;
  const named = p.ids.filter((id) => site().products.some((x) => x.id === id)), ids = (named.length ? named : page && page.tab === "ins" ? page.ids || [] : []).slice(0, 10);
  if (!ids.length) return null;
  const { row, cells } = cellsOf(f.key, ids), label = labelOf(row, f), prod = ids.map((id) => site().products.find((x) => x.id === id)), name = prod.map(shortName), nm = name.map(latin);
  if (!cells.some(has)) return null;   // 一格都沒有：交給模型去查原文
  const y = f.key === "surrender_schedule" ? yearIn(q) : null;
  const val = (c) => (y ? (Array.isArray(c.value) && c.value[y - 1] != null ? rate(c.value[y - 1]) : null) : String(c.display));
  const marks = [], mark = (text, i) => { const c = cells[i], s = c && c.source; if (s && s.page) marks.push({ text, id: ids[i], field: f.key, doc: s.doc || "clause", page: s.page, url: s.url || null }); };
  const lines = [];
  if (ids.length === 1) {
    const c = cells[0]; if (!has(c) || (y && !val(c))) return null;
    let head;
    const same = f.key === "withdrawal" && /^同解約費率/.test(String(c.display)) ? cellsOf("surrender_schedule", ids).cells[0] : null, yw = same && yearIn(q);
    if (y) head = `${nm[0]}第 ${y} 保單年度解約，解約費率為 ${val(c)}。`;
    else if (same && Array.isArray(same.value) && yw && same.value[yw - 1] != null) head = `${nm[0]}的部分提領費用與解約費率相同，第 ${yw} 保單年度為 ${rate(same.value[yw - 1])}。`;
    else if (same && Array.isArray(same.value)) head = `${nm[0]}的部分提領費用與解約費率相同：${years(same.value)}。`;
    else if (f.key === "surrender_schedule" && Array.isArray(c.value)) head = `${nm[0]}的解約費率：${years(c.value)}。`;
    else head = `${phrase(f.key, c, nm[0], label)}。`;
    if (YN.test(q) && !/沒有提供|不收/.test(head)) head = (NO.test(String(c.display)) ? "沒有。" : "有。") + head;   // 問「有沒有」：第一個字就回答
    lines.push(head); mark(head.replace(/^(?:有|沒有)。/, "").replace(/。$/, ""), 0);
    if (y && Array.isArray(c.value)) lines.push(`逐年解約費率：${years(c.value)}。`);
    const d = det(c); if (d) lines.push(`另外，${d}。`);
  } else {
    const vs = cells.map((c) => (has(c) ? val(c) : null)), same = vs.every((v) => v && v === vs[0]), ds = cells.map((c) => (has(c) ? det(c) : ""));
    const what = y ? `第 ${y} 保單年度的解約費率` : label;
    if (same) {   // 都一樣：結論一句，再列各張條款（商品名稱畫底線，點了開那一張的原文）
      const wk = /^第 (\d+) 週年$/.exec(String(vs[0]));
      const head = f.key === "annuity_min_accum" && wk ? `${ids.length} 張都是最早從第 ${wk[1]} 保單週年日開始領年金。` : f.key === "loan_ratio" ? `${ids.length} 張的保單借款上限都是保單帳戶價值的 ${vs[0]}。` : `${ids.length} 張的${what}都是 ${plain(vs[0])}。`; lines.push(head); mark(head.replace(/。$/, ""), 0);
      lines.push(`條款原文：${name.join("、")}`); name.forEach((n, i) => mark(n, i));
    } else {      // 不一樣：結論一句把每張的值都寫出來，每個值畫底線
      lines.push(`${what}：${vs.map((v, i) => (v && NO.test(v) ? `${name[i]}不提供` : `${name[i]} ${v ? plain(v) : "條款未載明"}`)).join("；")}。`); vs.forEach((v, i) => { if (v && !NO.test(v)) mark(plain(v), i); });
    }
    // 補充：每張都有的寫一次，各自不同的才分開寫
    const ps = ds.map((d) => (d ? d.split("；") : [])), common = ps[0].filter((x) => ps.every((p) => p.includes(x)));
    if (common.length) lines.push(`另外，${common.join("；")}。`);
    ps.forEach((p, i) => { const rest = p.filter((x) => !common.includes(x)); if (rest.length) lines.push(`${name[i]}：${rest.join("；")}。`); });
  }
  return { reply: lines.join("\n"), marks, field: f.key, ids };
}
