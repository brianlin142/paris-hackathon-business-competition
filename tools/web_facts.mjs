/* tools/web_facts.mjs — 商品 DM 與保險公司官網補上的值（F93）：data/web-facts.json → 比較表的欄位，tools/extract_fields.mjs 合併進 data/compare-fields.json。
 * 條款、說明書、觀測站已經有的值不蓋掉；只有四種例外：override（條款只寫「依公司網站公告」，或高保額折扣只有觀測站附加費用率表高保額欄的「無」：那一欄講附加費用率的算法，不是有沒有保費折扣，F147）、
 *   情境報酬率 DM 兩種情境都印、無貨幣帳戶的「無」。
 * facts 直接寫進格子；examples 是 DM 範例印的原始數字，這裡換算，算法寫在 formula 或 detail。來源記 doc:"web"、title、url、page、as_of。 */
import { paybackOf, paysCash } from "./fields_trad.mjs";

const r1 = (x) => Math.round(x * 10) / 10, f1 = (x) => (x % 1 ? String(x) : x.toFixed(1)), n = (x) => x.toLocaleString("en-US", { maximumFractionDigits: 2 });
const SYM = { TWD: "NT$", USD: "USD ", AUD: "AUD ", EUR: "EUR ", CNY: "CNY " };
const money = (cur, x) => (SYM[cur] || `${cur} `) + (x >= 1e4 && x % 100 === 0 ? `${n(x / 1e4)}萬` : n(x));
const full = (cur, x) => (SYM[cur] || `${cur} `) + n(x);
/** 兩張是同一份核准文件（觀測站同一個商品、條款與成本分析 PDF 一模一樣），只差銷售對象或名稱：值與原文段落照左邊抄右邊那張 */
export const TWINS = { P690: "P689", P696: "P697", P706: "P705", P747: "P748" };

/** override 可以蓋過的值：條款寫「依公司網站公告」；高保額折扣讀自觀測站第 7 節附加費用率表的「無」 */
const weak = (h, k) => !!h && (/^依公司/.test(h.display || "") || (k === "discount" && h.doc === "registry" && h.sec === 7 && h.display === "無"));

/** 一張商品 → { key: 欄位 }。have：條款、說明書、觀測站已經讀到的欄位；layer：savings／par／annuity／mortgage／inv */
export function webFields(p, W, have = {}, layer = "inv") {
  const out = {}, F = W.facts[p.id] || {}, E = W.examples[p.id];
  const put = (key, src, page, f, force) => {
    if (have[key] && !force) return; const s = W.sources[src]; if (!s) throw new Error(`${p.id} ${key}：沒有來源 ${src}`);
    out[key] = { ...Object.fromEntries(Object.entries(f).filter(([, v]) => v != null && !(Array.isArray(v) && !v.length))), doc: "web", title: s.title, url: s.url, ...(page ? { page } : {}), ...(s.as_of ? { as_of: s.as_of } : {}) };
  };
  for (const [k, f] of Object.entries(F)) {
    if ((k === "declared_rate" && p.declared != null) || (k === "banks" && (p.banks || []).length)) continue;   // real-data.js 已經有
    put(k, f.src, f.page, { value: f.value, display: f.display, unit: /_rate$/.test(k) && f.value != null ? "%" : null, detail: f.detail }, f.override && weak(have[k], k));
  }
  if (!E) return out;
  const many = /／/.test((have.pay_term || {}).display || ""), pre = (t) => (many ? `${t.replace(/期$/, "")} ` : "");   // 這張有好幾種繳費年期、DM 只印一種：值前面寫是哪一種
  const { example: x, par, cv1, ratio } = E, cur = p.cur, single = x && x.pay === "躉繳", who = x && `${x.who}、${x.term}${single ? "" : "、年繳"}、保額 ${money(cur, x.sa)}`;
  if (x && layer === "mortgage") {
    const v = Math.round(x.premium / x.sa * 1e6);
    put("std_premium", E.src, x.page, { value: v, display: `${full(cur, v)}（${x.term}${single ? "・躉繳" : ""}）`, unit: "每百萬保額", detail: [["範例條件", who], ["範例保費", full(cur, x.premium)], ...(x.more || [])], formula: `${n(x.premium)} ÷ 保額 ${n(x.sa)} × 1,000,000 ＝ ${n(v)}` });
  } else if (x) put("std_premium", E.src, x.page, { value: x.premium, display: `${full(cur, x.premium)}（${x.term}，保額 ${money(cur, x.sa)}）`, detail: [["範例條件", who], ["每萬元保額", full(cur, +(x.premium / x.sa * 1e4).toFixed(2))], ["依據", "DM 範例的表定保費，未扣折扣"], ...(x.more || [])] });
  // 保障槓桿：基本保額 ÷ 累積保費（F183）。年繳的分母是年繳保費 × 繳費年期（表定保費、未扣折扣），不是一年的保費；躉繳就是那一筆。讀不出繳費年期的不算
  const years = single ? 1 : parseInt(x && x.term), cum = x && years > 0 ? x.premium * years : null;
  if (x && cum) {   // 基本保額比累積保費低、條款又寫「已繳保費取大」的（躉繳利變、分紅、短年期儲蓄）：身故至少給已繳保費，就是 1 倍
    const low = x.sa < cum && /保費.*取大/.test((have.death_calc || {}).display || ""), v = low ? 1 : r1(x.sa / cum);
    const den = single ? `躉繳保費 ${n(x.premium)}` : `累積保費（年繳保費 ${n(x.premium)} × ${years} 年 ＝ ${n(cum)}）`;   // 算出來的累積保費寫在括號的等號後面：DM 沒印這個數字，畫線不去找它
    put("leverage", E.src, x.page, { value: v, display: `${v.toFixed(1)} 倍`, unit: "倍", detail: [["範例條件", who], ...(single ? [] : [["累積保費", "年繳保費 × 繳費年期；表定保費，未扣折扣"]])],
      formula: low ? `基本保額 ${n(x.sa)} 低於${den}，身故時取已繳保費 ＝ 1.0 倍` : `基本保額 ${n(x.sa)} ÷ ${den} ＝ ${v.toFixed(1)} 倍` });
  }
  if (x && par) {
    const pc = (v) => `${Math.round(v / x.sa * 100)}%`, row = (a, b) => [a != null && `第 10 年 ${pc(a)}`, b != null && `第 20 年 ${pc(b)}`].filter(Boolean).join("、");
    put("par_death_total", E.src, par.page, { value: Math.round(par.y10 / x.sa * 100), display: pc(par.y10), unit: "%", detail: [["最可能", row(par.y10, par.y20)], ...(par.low10 != null ? [["較低", row(par.low10, par.low20)]] : []), ["範例條件", who], ["依據", "含可能紅利，不是保證"], ...(par.note ? [["說明", par.note]] : [])], formula: `第 10 年身故總額（最可能情境）${n(par.y10)} ÷ 保額 ${n(x.sa)} ＝ ${pc(par.y10)}` });
    const had = have.par_scenario_rates && +((have.par_scenario_rates.display.match(/最可能 ([\d.]+)%/) || [])[1]);   // 條款只印最可能情境：DM 的最可能要跟條款一樣才換成兩種都有的
    if (par.rates && par.rates[1] != null && (!have.par_scenario_rates || had === par.rates[0])) put("par_scenario_rates", E.src, par.page, { display: `最可能 ${f1(par.rates[0])}%／較低 ${f1(par.rates[1])}%` }, true);
  }
  if (ratio) {
    const i = ratio.rate / 100, ys = Object.keys(ratio.y).map(Number).sort((a, b) => a - b), vs = ys.map((y) => ratio.y[y]), term = /躉繳/.test(ratio.term) ? 0 : parseInt(ratio.term), dec = vs.some((v) => v % 1) ? 0.005 : 0.5, isPar = layer === "par", page = ratio.page;
    const rows = [[ratio.term, ys.map((y) => `第 ${y} 年 ${ratio.y[y]}%`).join("、")]], key = isPar ? "par_surrender_ratio" : "cv_ratio", age = /^35 歲/.test(ratio.who) ? "" : `（${ratio.who}）`;
    if (ratio.y[10] != null) put(key, E.src, page, { value: ratio.y[10], display: `${pre(ratio.term)}${ratio.y[10]}%${age}`, unit: "%", detail: [...rows, ["算法", `（解約金＋已領生存金${isPar ? "＋可能紅利" : ""}）÷ 應繳保費，兩邊都加計 ${ratio.rate}% 利息`]] });
    if (["par", "savings"].includes(layer)) { const v = paybackOf({ term, years: ys, v: vs }, paysCash(p, have), dec, i); if (v) put("payback_year", E.src, page, { display: pre(ratio.term) + v, detail: [["算法", `${isPar ? "含可能紅利，不是保證；" : ""}只看 DM 的比值表印出來的年度，換回不加計利息的金額`], ...rows] }); }
    if (ratio.y[1] != null) { const l = r1(100 - ratio.y[1] * (1 + i)), s = dec === 0.5 ? `${Math.round(l)}%` : `${l.toFixed(1)}%`; put("loss_y1", E.src, page, { value: l, display: pre(ratio.term) + s, unit: "%", detail: rows, formula: `1 − 第 1 年比值 ${ratio.y[1]}% × ${+(1 + i).toFixed(4)} ＝ ${s}` }); }
  }
  if (x && cv1 && !out.loss_y1) { const l = r1(100 - cv1 / x.premium * 100); put("loss_y1", E.src, x.page, { value: l, display: `${pre(x.term)}${l.toFixed(1)}%`, unit: "%", detail: [["範例條件", who]], formula: `1 − 第 1 年解約金 ${n(cv1)} ÷ 已繳保費 ${n(x.premium)} ＝ ${l.toFixed(1)}%` }); }
  return out;
}
/** 條款與說明書都沒有貨幣帳戶的投資型：「貨幣帳戶宣告利率」寫「無（無貨幣帳戶）」，依據是完整文件裡沒有這種帳戶 */
export const noAccount = (p, W, have) => (W.no_account.includes(p.id) && !have.declared_rate ? { declared_rate: { value: 0, display: "無（無貨幣帳戶）", basis: "absent_in_full_clause", doc: "clause" } } : {});
