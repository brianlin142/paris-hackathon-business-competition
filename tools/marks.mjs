/* tools/marks.mjs — 一格的值對到原文的哪幾個字（F80）：比較表「條款原文」的螢光筆只畫那個數字或關鍵詞，不畫整句、整張表。
 *
 * 純函式，給 tools/extract_fields.mjs、tools/extract_clauses.mjs 產生資料時用，tools/test_compare.mjs CP26 測：
 *   findMarks(key, field, text, { win, ex }) → { main: [[a,b]…], sub: { 小格編號: [[a,b]…] } }
 *     key 比較表欄位；field 那一格的值（display、value、rates、cells…，格式見 docs/architecture/data.md 3.11）；
 *     text 原文（可以比段落多帶幾列）；win 規則讀到值的那一小段、ex 那一段的整列，優先在 win、再來 ex 裡面找。a、b 都是「去掉空白後的第幾個字」。
 *   rectsOf({ words, size }, text, marks) → 那幾個字在 PDF 上的方框 [{ page, rects }]（0–1 比例座標），照標記順序，一行一個方框；有一處找不到就不給那一處。words 來自 extract_clauses.mjs 的 wordsOf()。
 * 找法：先找跟值一樣的數字（中文數字、大寫數字、萬都換算成數值再比，單位也要對），沒有數字的值用 WORDS 的關鍵詞。找不到回空的，不拿整句充數。 */

// ---------- 原文 → 比對用的字串 ----------
/** 中文字之間的空白、換行拿掉；英數之間的留一格（「1 6.8%」不能黏成「16.8%」）。at[i]：第 i 個字是去空白後的第幾個字 */
export function flat(excerpt) {
  const s = String(excerpt || "").normalize("NFKC"), T = [], at = []; let n = 0, gap = false;
  const tight = /[\w.,%()~\-+/]/;
  for (const ch of s) {
    if (/\s/.test(ch)) { gap = true; continue; }
    if (gap && T.length && tight.test(T[T.length - 1]) && tight.test(ch)) { T.push(" "); at.push(n); }
    gap = false; T.push(ch); at.push(n); n += ch.length;
  }
  return { t: T.join(""), at: (i) => (i < at.length ? at[i] : n), n };
}

// ---------- 數字 ----------
const DIG = { 零: 0, "〇": 0, "○": 0, "0": 0, 一: 1, 二: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 壹: 1, 貳: 2, 叁: 3, 參: 3, 肆: 4, 伍: 5, 陸: 6, 柒: 7, 捌: 8, 玖: 9 };
const POW = { 十: 10, 拾: 10, 百: 100, 佰: 100, 千: 1000, 仟: 1000 };
/** 中文數字 → 數值；「一一○」逐字念的也算 */
export function cn(s) {
  const [i, f] = s.split("點");
  if (f != null) { const d = [...f].map((c) => DIG[c]); return d.some((x) => x == null) ? null : +`${i ? cn(i) : 0}.${d.join("")}`; }
  if (![...s].some((c) => POW[c] || c === "萬" || c === "億")) { const d = [...s].map((c) => DIG[c]); return d.length && d.every((x) => x != null) ? +d.join("") : null; }
  let all = 0, sec = 0, cur = 0;
  for (const c of s) {
    if (c === "萬" || c === "億") { all = (all + sec + cur) * (c === "萬" ? 1e4 : 1e8); sec = cur = 0; }
    else if (POW[c]) { sec += (cur || 1) * POW[c]; cur = 0; } else if (DIG[c] != null) cur = DIG[c]; else return null;
  }
  return all + sec + cur;
}
const CN = "零〇○一二兩三四五六七八九十百千萬億壹貳叁參肆伍陸柒捌玖拾佰仟";
const MONEY = "新[臺台]幣|美元|美金|歐元|英鎊|加拿大幣|加幣|澳幣|紐西蘭幣|紐幣|港幣|日圓|人民幣|南非幣";
const NUMBER = new RegExp(`(第)?(${MONEY})?(百分之)?((?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d+)?[十百千萬億]*|[${CN}]+(?:點[${CN}]+)?)( ?%|足?歲|(?:個)?(?:保單)?(?:週年|周年|年度|年)|次|倍|(?:${MONEY})(?![\\d壹一])|元整?|日|個?月)?`, "g");
const unitOf = (u, cur, pct) => (pct || /%/.test(u || "") ? "%" : cur || /元|幣|英鎊|美金|日圓/.test(u || "") ? "$" : /歲/.test(u || "") ? "歲" : /年/.test(u || "") ? "年" : /次/.test(u || "") ? "次" : /倍/.test(u || "") ? "倍" : /日|月/.test(u || "") ? "日" : "");
/** 一段文字裡的每個數字：{ a, b, v, u（單位種類）, va, vb（只有數字的部分）} */
export function numbers(t) {
  const out = [];
  for (const m of t.matchAll(NUMBER)) {
    const [all, nth = "", cur = "", pct = "", raw, unit = ""] = m, k = raw.match(/^([\d,.]+)([十百千萬億]*)$/);
    const v = k ? +k[1].replace(/,/g, "") * (k[2] ? cn("一" + k[2]) : 1) : cn(raw); if (v == null || isNaN(v)) continue;
    const va = m.index + nth.length + cur.length + pct.length; out.push({ a: m.index, b: m.index + all.length, va, vb: va + raw.length, v, u: unitOf(unit, cur, pct) });
  }
  // 「50~54 歲」「十年、十五年或二十年」「0 歲至 74 歲」：前面沒寫單位的跟著後面的
  for (let i = out.length - 2; i >= 0; i--) if (!out[i].u && out[i + 1].u && /^ ?足?[~、,\-–至到或與及]{1,2} ?$/.test(t.slice(out[i].b, out[i + 1].a))) out[i].u = out[i + 1].u;
  return out;
}
const CODE = "NT\\$|USD|EUR|GBP|CAD|AUD|NZD|HKD|JPY|CNY|ZAR";
/** 那一格顯示的文字裡要找的數字：[{ v, u }]；「50–80 歲」「10／15／20 年」前面的數字跟著後面的單位 */
export function wanted(display) {
  const s = String(display || "").replace(/−/g, "-"), out = [];
  const re = new RegExp(`(${CODE})? ?(\\d[\\d,]*(?:\\.\\d+)?)(萬)?( ?%| ?歲| ?(?:週年|年)| ?次| ?倍)?([–~／/](?=\\d))?`, "g");
  let carry = [], last = null;
  for (const m of s.matchAll(re)) {
    const x = { v: +m[2].replace(/,/g, "") * (m[3] ? 1e4 : 1), u: unitOf(m[4], m[1]), money: m[1] };
    if (!x.u && last && last.u === "$") x.u = "$";
    out.push(x); last = m[5] ? x : null;
    if (m[5] && !x.u) carry.push(x); else { if (!m[5]) carry.forEach((y) => (y.u = y.u || x.u)); if (!m[5]) carry = []; }
  }
  return out;
}
const near = (x, y) => Math.abs(x - y) <= Math.max(1e-9, Math.abs(y) * 1e-6);
const within = ([a, b], w) => !!w && a >= w[0] - 1 && b <= w[1] + 1;
const zone = (x, W) => (within(x, W.win) ? 0 : within(x, W.ex) ? 1 : 2);
const BARE = new Set(["issue_age", "gmdb_fee", "sa_rule", "coi", "min_amount", "currency", "maint_fee"]);   // 值在表格裡、單位寫在表頭的欄位
/** 跟 want 一樣的數字裡挑一個：win 裡面的優先、單位相同的優先、離 from（前一個數字或欄位關鍵詞）後面最近的優先；單位互相矛盾的不要，沒寫單位的小整數也不要（多半是項次） */
function pickNumber(ns, want, W, t, key, from) {
  const bare = (x) => BARE.has(key) || x.v >= 100 || !Number.isInteger(x.v) || /^[\d.]+$/.test(t.slice(x.va, x.vb)) && x.v >= 10;
  const c = ns.filter((x) => near(x.v, want.v) && (x.u === want.u || (!x.u && bare(x)) || !want.u)).filter((x) => zone([x.a, x.b], W) < 2 || (x.u && x.u === want.u)); if (!c.length) return null;
  const anchors = from != null ? [from] : CTX[key] ? [...t.matchAll(CTX[key])].map((m) => m.index) : [];
  const far = (x) => { const d = anchors.filter((i) => i <= x.a).map((i) => x.a - i); return d.length ? Math.min(...d) : 1e6; };
  return c.map((x) => ({ x, s: zone([x.a, x.b], W) * 2 + (x.u === want.u ? 0 : 1), d: far(x) })).sort((p, q) => p.s - q.s || p.d - q.d || p.x.a - q.x.a)[0].x;
}

// ---------- 每個欄位的關鍵詞 ----------
// ctx：值附近會出現的詞（同一個數字出現好幾次時，挑最靠近的）；words：[顯示文字的條件, 要畫的詞…]，有括號的只畫括號裡；
// 要畫的詞是陣列時是「擇一」：照順序找，找到一個就停（費用「無」：「保險相關費用：無」跟別列的「本公司未另外收取」不能一起畫）
const NONE_FEE = /費用?(?:註\d+)?[::]?(無)|未另外收取|不另?收取|免收/;
const CTX = {
  front_fee: /保費費用率?|附加費用率?/g, account_fee: /帳戶管理費|管理費用率|保單管理費/g, maint_fee: /保單維護費|維護費用|行政費/g, switch_fee: /轉換/g, withdrawal: /部分提領|提領/g,
  loan_ratio: /上限|可借|借款/g, topup: /每次|不定期|彈性|追加|超額/g, min_amount: /最低|目標|不得低於/g, issue_age: /投保年齡|被保險人|年齡限制/g, coverage_end: /滿期|屆滿|祝壽|終身|有效/g,
  gmdb_fee: /保證/g, bonus: /加值|回饋|獎勵/g, annuity_min_accum: /不得低於|至少|屆滿|累積期間/g, annuity_age: /年齡/g, annuity_guarantee: /保證期間/g, annuity_cap: /低於|已逾|超過/g, annuity_max_age: /最高|到達/g,
  predetermined_rate: /預定利率/g, par_distribution_ratio: /分配|紅利/g, installment_option: /分期|給付期間/g, par_bonus_start: /保單年度|屆滿/g, par_terminal_bonus: /保單年度|屆滿/g, par_scenario_rates: /最可能/g,
};
const TYPE4 = [/甲型/, /乙型/, /丙型/, /丁型/, /戊型/].map((re) => [re, re]);
const DEATH = [...TYPE4, [/保額|保單?價金|帳戶|已繳/, /(?:二者|兩者|三者|四者)之?(?:較大|最大)(?:者|值)?|取(?:其)?(?:較大|最大)(?:者|值)?|(?:較大|最大)(?:者|值)/], [/單一型|^保額/, /基本保額/], [/(?:單一型（|^)保額・帳戶/, /保單帳戶價值/]];
// min_guarantee「未提供」：找不到「返還保單帳戶價值」時畫「基本保額與…兩者之較大值／和」（身故給付只是保額與帳戶價值取大或相加，沒有另外的最低保證；2026-12-16 補）
const WORDS = {
  pay_term: [[/逐年續繳/, /逐年/], [/彈性/, /彈性(?:(?:交付|繳(?:交|付|費)?)(?:保險費)?)?|(?:第一期之後|以後)(?:所繳交之)?保險費|其後[^,。]{0,24}所繳交之保險費/], [/不定期/, /不定期(?:交付|繳(?:交|付|費)?|保險費)?/], [/躉繳/, /躉繳(?:保險費)?/], [/分期繳/, /分期(?:交付|繳(?:交|付|費)?)(?:保險費)?/], [/定期/, /(?<!不)定期(?:交付|繳(?:交|付|費)?|保險費)/], [/月繳/, /月繳/], [/季/, /季繳/], [/半年/, /半年繳/], [/年繳|^年|／年/, /(?<!半)年繳/], [/超額/, /超額保險費/], [/目標/, /目標保險費/]],
  front_fee: [[/^無$/, /保費費用(?:率)?[::]?(無)|(無)。?$|未另外收取|免收|不收取|未收取|0%/]],
  account_fee: [[/^無$/, [/帳戶管理費用?(?:率)?[::]?(無)|保單(?:管理|行政)費(?:用)?(?:註\d+)?[::]?(無)/, /保險相關費用[::]?(無)/, NONE_FEE]]],
  maint_fee: [[/^無$/, [/保單維護費用?[::]?(無)|保單(?:管理|行政)費(?:用)?(?:註\d+)?[::]?(無)/, /保單(?:維護|管理|行政)費用?[^,。]{0,10}?(未另外收取|不另?收取|免收)/, /保險相關費用[::]?(無)/, NONE_FEE]], [/免收/, /免收(?:當月)?(?:保單(?:維護|管理|行政)費用?)?/]],
  switch_fee: [[/^無$/, /轉換費用?[::]?(無)/], [/免費/, /免(?:收|費)/]],
  surrender_schedule: [[/^無$/, /解約費用?(?:率)?[::]?(無)|(無)。?$|未另外收取|免收|不收取/]],
  withdrawal: [[/同解約/, /同解約費用?率?|同上|部分終止/, /解約費用率/], [/無費用|^無$/, /部分提領費用?[::]?(無)|提領費用?[::]?(無)|(無)。?$|未另外收取|免收|不收取/]],
  topup: [[/網站/, /本公司網站/], [/同意/, /本公司同意/], [/繳足/, /先繳足/], [/^可/, /不定期保險費|每次交付之保險費/], [/不可/, /不(?:得|可|接受|受理)[^,。;]{0,12}?(?:交付|繳交|繳納|保險費)|一次(?:全部)?(?:交付|繳(?:清|交|納))|躉繳|定期繳/]],
  min_guarantee: [[/^未提供$/, [/返還(?:當時(?:之|的)?)?保單帳戶價值|淨危險保額/, /(?<=基本保額與[^。]{0,40})兩者之(?:較大值|和)/]], [/^無$|／無|型 無/, /返還(?:當時(?:之|的)?)?保單帳戶價值|保單帳戶價值/], [/已繳保費/, /(?:所繳|已繳|繳納|繳交)(?:之)?保險費(?:總額|總和|累計總額)?/], [/淨保費/, /淨?保險費(?:總額)?/], ...TYPE4],
  bonus: [],
  annuity_guarantee: [], annuity_cap: [],
  annuity_adjust: [[/宣告利率/, /調整係數|宣告利率/], [/未載/, /預定利率|每年給付年金金額/]],
  annuity_remainder: [[/繼續給付/, /未支領之年金餘額/, /依約定給付|繼續給付/], [/提前|可選/, /提前給付|一次給付|貼現/, /未支領之年金餘額/], [/貼現/, /貼現/, /一次給付/]],
  annuity_freq: [[/半年/, /半年/], [/季/, /季/], [/月/, /每?月(?:給付)?/], [/年/, /(?<!半)(?:每年|年)(?:分期)?給付|每年|年給付/]],
  account_rule: [[/^無$/, /年金累積期間/], [/撥回/, /撥回/]],
  payout: [[/現金/, /現金(?:給付|收益|撥回)?|主動給付|匯款方式給付/], [/再投入|再投資/, /再投入|再投資|收益投資機制|換算單位數|投入/], [/停泊/, /停泊帳戶|專屬帳戶|貨幣帳戶/], [/貨幣帳戶/, /貨幣帳戶/]],
  code: [[/./, /商品代[號碼][::]?([A-Za-z0-9-]+)|【([A-Z][A-Za-z0-9-]+)】/]], min_amount: [[/網站/, /本公司網站/], [/依公司規定/, /本公司規定/]], coverage_end: [[/運用期/, /投資標的運用期/]],
  funds: [[/共同基金/, /共同基金|精選基金|一般投資標的|開放式.{2,6}型基金|(?:股票|債券|平衡|組合|多重資產|貨幣市場)型|基金/], [/ETF/, /指數股票型(?:基金)?|交易所交易基金/], [/全委帳戶/, /全權委託(?:投資|管理)?帳戶|委託投資帳戶|投資帳戶/], [/債券/, /普通公司債|國際債券/], [/結構型/, /結構型商品/], [/批註條款/, /批註條款/]],
  death_type: DEATH, death_floor: DEATH,
  corridor_mode: [[/繳費、提領/, /每次繳納保險費或部分提領/], [/調高/, /變更基本保額/], [/繳費時檢查/, /始得繳(?:交|納)|繳(?:交|納)/], [/變更保額/, /變更基本保額|變更/], [/持續/, /最低比率保額|最低比率|保價乘數|保價係數/], ...TYPE4],
  withdrawal_sa: [[/重算/, /扣除所有部分提領(?:帳戶)?金額之?餘額|扣除[^,。]{0,12}部分提領[^,。]{0,8}/], [/扣除額/, /保險金扣除額/], [/等額/, /等值減少|等額(?:減少|扣減)|扣除|減少/], [/沖回/, /(?:扣除|減去)[^,。]{0,10}(?:繳交|繳納)之?保險費/], [/不影響/, /乙型|丁型|不影響|不受/]],
  sa_rule: [[/指定倍數/, /所指定之百分比或倍數|百分比或倍數|倍數/], [/已繳/, /已繳納的保險費總額/]],
  currency: [[/USD/, /美元|美金/], [/EUR/, /歐元/], [/GBP/, /英鎊/], [/AUD/, /澳幣|澳元/], [/NZD/, /紐西?蘭?幣|紐元/], [/JPY/, /日圓|日幣|日元/], [/CNY/, /人民幣/], [/HKD/, /港幣/], [/CAD/, /加拿大幣|加幣/], [/ZAR/, /南非幣/], [/TWD/, /新[臺台]幣/], [/FX/, /約定外幣|計價貨幣|外幣/]],
  lapse_age: [[/停效/, /停效|停止效力/]],
  coverage: [[/返還保單帳戶價值/, /(?:返還)?保單帳戶價值(?:之返還)?/], [/年金/, /(?<!未支領之)年金(?!保險|餘額)/], [/未支領/, /未支領之年金餘額/], [/身故/, /意外身故|身故保險金|身故/], [/完全失能/, /完全失能(?:保險金)?/], [/燒燙傷/, /重大燒燙傷/], [/安養/, /失能安養/]],
  surrender_value: [[/有/, /解約金|保單價值準備金/], [/未滿期/, /未滿期保險費/]],
  riders: [[/附約/, /附約/]], max_end_age: [[/續保/, /續保/]],
  beneficiary: [[/要保人指定/, /指定/], [/本人/, /被保險人本人|本人/]],
  sa_pattern: [[/平準/, /平準型?/], [/遞減/, /遞減型?/]], decrease_rule: [[/攤還/, /本息(?:平均)?攤還/]], decreasing_floor: [[/已繳/, /(?:所繳|已繳)[^,。]{0,6}保險費(?:總和|總額)?|保險費總和/]],
  death_calc: [[/保額/, /當年度保險金額|保險金額|保額/], [/保價金/, /(?:總)?保單價值準備金/], [/已繳保費/, /(?:年繳|應繳|已繳|所繳)保險費總和|保險費總和|保險費總額/], [/躉繳/, /躉繳保險費/], [/生存金/, /已?領生存保險金(?:總額)?/]],
  maturity_benefit: [[/保額/, /當年度保險金額|保險金額|保額/], [/保價金/, /(?:總)?保單價值準備金/], [/已繳保費/, /(?:年繳|應繳|已繳|所繳)保險費總和|保險費總和|保險費總額/], [/躉繳/, /躉繳保險費/], [/係數/, /係數/]],
  reduced_paidup: [[/減額/, /減額繳清/], [/展期/, /展期(?:定期)?保險/]],
  fx_handling: [[/美元/, /美元/], [/不得/, /不得/, /契約轉換/]],
  installment_option: [[/定額/, /固定金額|定額/]],
  par_style: [[/年度紅利/, /年度(?:保單)?紅利/], [/增額分紅保額/, /增額分紅(?:保險金額|保額)/], [/終期/, /終期(?:保單)?紅利/], [/終極/, /終極(?:保單)?紅利/], [/滿期紅利/, /滿期(?:保單)?紅利/], [/額外分紅/, /額外分紅(?:保險金額|保額)/]],
  par_dividend_option: [[/增額繳清/, /增額繳清(?:保險)?|繳清保險/], [/現金/, /現金給付|現金/], [/儲存/, /儲存生息/], [/增加保額/, /增加[^,。]{0,4}(?:保險金額|保額)|增額分紅(?:保險金額|保額)/]],
  par_terminal_bonus: [[/身故/, /身故/], [/失能/, /完全失能|失能/], [/解約/, /終止|解約/], [/祝壽/, /祝壽|保險期間屆滿/], [/滿期/, /滿期/]],
  survival_benefit: [[/每年/, /每年|每屆滿[^,。]{0,5}年/], [/保額/, /當年度保險金額|保險金額|保額/], [/保費/, /保險費/], [/係數/, /係數/]],
  survival_start: [[/每年/, /每年|每一?保單週年日/]], survival_rate: [[/係數/, /係數/], [/保額/, /保險金額|保額/]],
  bonus_basis: [[/宣告利率/, /宣告利率(?:之平均值|平均值)?/], [/預定利率/, /預定利率/], [/平均/, /平均(?:值)?/]],
  dividend_option: [[/增額繳清/, /增額繳清(?:保險)?|繳清保險/], [/抵繳/, /抵繳(?:應繳)?保險費/], [/現金/, /現金給付|現金/], [/儲存/, /儲存生息/], [/增額保險/, /增額繳清|增額保險/]],
  extra_benefits: [[/生命末期/, /生命末期|提前給付保險金/], [/豁免/, /豁免保險費/], [/特定疾病/, /特定疾病(?:保險金)?/], [/特定傷病/, /特定傷病(?:保險金)?/], [/守護/, /守護[^,。]{0,4}保險金/], [/生前需求/, /生前需求/], [/認知/, /認知功能障礙/]],
  // 舊段落（data/clauses/quotes.json，F71）的欄位
  company: [[/./, /[^\s,。()()]{2,8}(?:國際)?人壽(?:保險)?(?:股份有限公司)?/]],
};
const span = (m, i0) => { const g = m.slice(1).find((x) => x), k = g ? m[0].lastIndexOf(g) : 0; return [i0 + k, i0 + k + (g || m[0]).length]; };
/** 關鍵詞第一次出現的地方：win 裡面的優先、再來 ex、最後才是旁邊幾列 */
function pickWord(t, re, W) {
  const all = [...t.matchAll(new RegExp(re.source, "g"))].filter((m) => m[0]).map((m) => span(m, m.index));
  return all.sort((x, y) => zone(x, W) - zone(y, W) || x[0] - y[0])[0] || null;
}
const FORMULA = new Set(["leverage", "par_death_total", "loss_y1"]);   // 顯示的是算出來的值，畫公式裡的原始數字
const NO_NUM = new Set(["pay_term", "death_type", "death_floor", "corridor_mode", "company", "product_type", "currency"]);   // 顯示文字裡的數字不是要找的值
/** 逐年費率 → 每一年對到表裡的哪個數字（同一個數字可以管好幾年：「第 4 年以後 0%」） */
function yearly(t, rates) {
  let best = null;
  for (const pool of [numbers(t).filter((x) => x.u === "%"), numbers(t).filter((x) => !x.u)]) for (let s = 0; s < pool.length; s++) {
    if (!near(pool[s].v, rates[0])) continue;
    const pick = [pool[s]]; let k = s, ok = true;
    for (let y = 1; y < rates.length; y++) {
      if (pool[k + 1] && near(pool[k + 1].v, rates[y])) k++; else if (!near(pool[k].v, rates[y])) { if (rates[y] === 0) { pick.push(null); continue; } ok = false; break; }
      pick.push(pool[k]);
    }
    const n = new Set(pick.filter(Boolean)).size; if (ok && (!best || n > best.n)) best = { pick, n };
  }
  return best && best.pick;
}
/** A／B 型並列的表：一列印 k 個費率，第 j 個是第 j 型 → 每一型每一年對到的數字 */
function columns(t, rows) {
  const k = rows.length, ns = numbers(t).filter((x) => x.u === "%");
  for (let s = 0; s + 2 * k <= ns.length; s++) {
    let n = 0; while (s + n * k + k <= ns.length && n < rows[0].length && rows.every((r, j) => near(ns[s + n * k + j].v, r[n]))) n++;
    if (n >= 2 && rows.every((r) => r.slice(n).every((v) => v === r[n - 1]))) return rows.map((r, j) => r.map((_, y) => ns[s + Math.min(y, n - 1) * k + j]));
  }
  return null;
}
/** 說明書範例表：第 year 年那一列裡，帳戶價值 av 與緊接著的解約金 cv */
function scenario(t, ns, year, av, cv) {
  for (let i = 0; i < ns.length; i++) if (near(ns[i].v, av) && !ns[i].u) for (let j = i + 1; j <= i + 2 && j < ns.length; j++) if (near(ns[j].v, cv)) return [ns[i], ns[j]];
  return null;
}

export function findMarks(key, field, text, { win = null, ex = null } = {}) {
  if (key === "gmdb_fee" && field && /^無（/.test(field.display || "")) return findMarks("min_guarantee", { display: "未提供" }, text, { win, ex });   // 沒有這項保證就沒有費用：跟保證那一格畫同一處
  const F = flat(text), t = F.t, ns = numbers(t), got = [], sub = {}, f = field || {};
  // win、ex 是去空白後的位置，換成 t 裡的位置
  const conv = (w) => { if (!w) return [0, t.length]; let a = 0, b = t.length; while (a < t.length && F.at(a) < w[0]) a++; while (b > a && F.at(b - 1) >= w[1]) b--; return [a, b]; };
  const W = { ex: conv(ex), win: conv(win || ex) };
  const add = (a, b) => got.push([a, b]), num = (x) => add(x.a, x.b), d = f.display || (Array.isArray(f.rates) && f.rates.every((v) => v === 0) ? "無" : "");
  const word = (re) => { const m = pickWord(t, re, W); if (m) add(...m); return !!m; };
  const out = (xs) => xs.map((x) => (Array.isArray(x) ? x : [x.a, x.b])).map(([a, b]) => [F.at(a), F.at(b - 1) + 1]);

  if (Array.isArray(f.rates) && f.rates.some((v) => v > 0)) {
    const p = yearly(t, f.rates);
    if (p) { p.forEach((x, i) => { if (x) sub["y" + (i + 1)] = out([x]); }); [...new Set(p.filter((x, i) => x && f.rates[i] > 0))].forEach(num); return { main: merge(out(got)), sub }; }
  }
  if (f.plans || f.pay) {
    const rows = f.plans ? f.plans.map((x) => x.rates) : [f.pay.map((x) => x[1])], ps = (f.plans && columns(t, rows)) || rows.map((r) => yearly(t, r));
    ps.forEach((p) => p && [...new Set(p.filter((x) => x && x.v > 0))].forEach(num));
    if (f.plans) for (let y = 0; y < 10; y++) { const xs = ps.map((p) => p && p[y]).filter(Boolean); if (xs.length) sub["y" + (y + 1)] = out(xs); }
    if (got.length) return { main: merge(out(got)), sub };
  }
  if (Array.isArray(f.cells)) for (const s of f.cells) for (const v of s.values) { const x = scenario(t, ns, v.year, v.av, v.cv); if (x) sub[`${s.label}|${v.year}`] = out(x); }
  if (key === "av_ratio" || key === "loss_y1") {   // 算出來的比值：畫公式裡用到的那個原始金額
    const n = [...String(f.formula || "").matchAll(/(?:帳戶價值|解約金) ([\d,.]+)/g)].map((m) => +m[1].replace(/,/g, "")), hit = n.map((v) => ns.find((x) => near(x.v, v) && !x.u)).filter(Boolean);
    hit.forEach(num); if (hit.length || key === "av_ratio") return { main: merge(out(got)), sub };
  }
  // 其他算出來的值（保障槓桿、身故總額比、DM 的第 1 年損耗）：原文沒有印「1.4 倍」，畫公式裡用到、原文印著的金額或比值（2026-12-16 補）
  if (FORMULA.has(key) && f.formula) {
    // 公式寫了「第 N 年」（保障槓桿看繳費期滿那一年，F183）：同一個金額表上好幾列都有時，畫第 N 年那一列的
    const S = String(text || "").normalize("NFKC"), yr = (String(f.formula).match(/第 (\d+) 年/) || [])[1];
    const pos = []; { let i = 0; for (const ch of S) { if (!/\s/.test(ch)) for (let k = 0; k < ch.length; k++) pos.push(i + k); i += ch.length; } }   // F.at 是去掉空白後的位置 → 原文位置
    const head = (x) => { const o = pos[F.at(x.a)] ?? 0; return S.slice(S.lastIndexOf("\n", o - 1) + 1, o).trim().split(/\s+/)[0]; };
    // 保障槓桿寫了第 N 年：只在那一列找，那一列沒印就不畫（不拿別列、別欄剛好一樣的數字充數）
    const strict = key === "leverage" && !!yr, first = (ok, nth) => { const xs = ns.filter(ok), inRow = yr ? xs.filter((x) => head(x) === yr) : []; return (nth != null && inRow[nth]) || inRow[0] || (strict ? null : xs[0]); };   // nth：那一列第幾個同樣的數字（0% 情境那一格，f.row）
    const wan = /單位[:：]?\s*(?:新臺幣|美元|美金)?\s*萬元/.test(S);   // DM 的表用萬當單位才換成萬找；不然 50,000 會畫到表裡第 5 年的「5」（F183）
    const hit = [...String(f.formula).split("＝")[0].matchAll(/(?:身故給付|身故總額（[^）]*）|基本保額|保額|保費|比值) ([\d,.]+)(%?)/g)].map((m) => {
      const v = +m[1].replace(/,/g, ""), pct = !!m[2];
      return first((x) => near(x.v, v) && (pct ? x.u === "%" : !x.u || x.u === "$"), /^身故給付/.test(m[0]) && f.row ? f.row.nth : null) || (!pct && wan && v >= 1e4 && first((x) => near(x.v, v / 1e4) && (!x.u || x.u === "$")));
    }).filter(Boolean);
    if (hit.length) { [...new Set(hit)].forEach(num); return { main: merge(out(got)), sub }; }
  }
  if (key === "banks" && d) {   // 銷售銀行：每一家畫名字；原文寫「永豐商業銀行」「永豐銀行」都算
    for (const name of d.split(/[、／,，]/).map((x) => x.trim()).filter(Boolean)) {
      const core = name.replace(/(?:商業)?銀行$/, "");
      word(new RegExp(core.length >= 2 && core !== name ? `${core.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:商業)?銀行` : name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    }
    return { main: merge(out(got)), sub };
  }
  const zero = /^(?:無|不可|不收|有)$/.test(d);
  if (key === "coi") {   // 顯示的是換算後的數字：畫原文印的那一個（45 歲男）
    const o = (f.detail || []).find(([a]) => /^45/.test(a)), m = o && o[1].match(/原文 ([\d.]+)/), v = m ? +m[1] : f.value;
    const i = ns.findIndex((x, k) => x.v === 45 && ns.slice(k + 1, k + 4).some((y) => near(y.v, v))), y = i < 0 ? null : ns.slice(i + 1, i + 4).find((z) => near(z.v, v));
    if (y) num(y); return { main: out(got), sub };
  }
  if (!zero && !NO_NUM.has(key)) {
    let from = null;
    for (const x of wanted(d)) {
      // 表格用萬當單位（「下限 0.5」）；「到達一一○歲之週年日」＝至 111 歲
      const y = pickNumber(ns, x, W, t, key, from) || (x.u === "$" && BARE.has(key) && pickNumber(ns, { v: x.v / 1e4, u: "" }, W, t, key)) || (key === "coverage_end" && pickNumber(ns, { v: x.v - 1, u: "歲" }, W, t, key));
      if (y) { num(y); if (key === "gmdb_fee" || key === "sa_rule") from = y.b; }
    }
  }
  const ws = WORDS[key] || []; let hitWord = false;
  for (const re of f.words || []) word(re);   // 呼叫的人直接給關鍵詞（tools/extract_clauses.mjs 的舊段落）
  for (const [when, ...res] of ws) if (when.test(d)) for (const re of res) hitWord = (Array.isArray(re) ? re.some(word) : word(re)) || hitWord;
  return { main: merge(out(got)), sub };
}
/** 排序、重疊或相連的併成一段 */
function merge(xs) { const o = []; for (const x of xs.slice().sort((p, q) => p[0] - q[0] || p[1] - q[1])) { const l = o[o.length - 1]; if (l && x[0] < l[1]) l[1] = Math.max(l[1], x[1]); else o.push(x.slice()); } return o; }
export const pickText = (excerpt, marks) => { const s = String(excerpt).normalize("NFKC").replace(/\s+/g, ""); return marks.map(([a, b]) => s.slice(a, b)); };

// ---------- 那幾個字在 PDF 上的位置 ----------
const sq = (s) => String(s || "").normalize("NFKC").replace(/\s+/g, "");
/** text 的每一列在字串流裡的位置：先用最長的一列定位，再往前、往後一列一列接（「3」這種很短的列只在隔壁找，不會對到別處）。回傳每一列的起點（找不到是 -1） */
export function align(stream, lines) {
  const order = lines.map((l, i) => [l.length, i]).sort((a, b) => b[0] - a[0]).slice(0, 3).map((x) => x[1]); let best = null;
  for (const k of order) for (let p = stream.indexOf(lines[k]); p >= 0; p = stream.indexOf(lines[k], p + 1)) {
    const at = Array(lines.length).fill(-1); at[k] = p; let n = lines[k].length;
    const room = (l) => (l.length > 12 ? 400 : 60);   // 中間可能插著頁尾、頁首
    for (let i = k + 1, cur = p + lines[k].length; i < lines.length; i++) { const q = stream.indexOf(lines[i], cur); if (q >= 0 && q - cur <= room(lines[i])) { at[i] = q; cur = q + lines[i].length; n += lines[i].length; } }
    for (let i = k - 1, cur = p; i >= 0; i--) { const q = cur - lines[i].length < 0 ? -1 : stream.lastIndexOf(lines[i], cur - lines[i].length); if (q >= 0 && cur - lines[i].length - q <= room(lines[i])) { at[i] = q; cur = q; n += lines[i].length; } }
    if (!best || n > best.n) best = { at, n };
  }
  return best ? best.at : lines.map(() => -1);
}
/** 一個字佔幾個全形字寬（沒有逐字座標，只能照字寬比例切）：w 是正規化以前的字 */
const wide = (c) => (/[\u2e80-\u9fff\uf900-\ufaff\u3000-\u30ff\uff01-\uff60\uffe0-\uffe6]/.test(c) ? 1 : /[%％@MWmw]/.test(c) ? 0.83 : /[.,:;'|il!]/.test(c) ? 0.27 : /[()\-\[\]]/.test(c) ? 0.34 : /[A-Z$&+=~<>]/.test(c) ? 0.65 : /[a-z0-9]/.test(c) ? 0.5 : 1);
/** 一個 word 裡每個字的右緣（0–1）。中文字寬固定（em），剩下的寬度給英數字分 */
function edges(w, em) {
  const cs = w.cs || [...w.t].map((c) => [c, 1]), W = cs.map(([c]) => wide(c)), full = W.filter((x) => x === 1).length, part = W.reduce((a, x) => a + (x < 1 ? x : 0), 0), width = w.x1 - w.x0;
  let a = 1, b = 1; if (em && full && part) { const rest = width - full * em; if (rest > 0.6 * part * em && rest < 1.5 * part * em) { a = em; b = rest / part; } }
  const ws = W.map((x) => (x === 1 ? a : x * b)), all = ws.reduce((x, y) => x + y, 0), out = []; let sum = 0;
  cs.forEach(([, n], i) => { if (!n) sum += ws[i]; for (let k = 0; k < n; k++) out.push([sum / all, (sum += ws[i] / n) / all]); });
  return out;
}
export function rectsOf({ words, size }, text, marks) {
  let stream = ""; const at = [];
  words.forEach((w, i) => { for (let k = 0; k < w.t.length; k++) at.push([i, k]); stream += w.t; });
  const lines = String(text).split("\n").map(sq).filter(Boolean), pos = align(stream, lines), start = []; let n = 0; lines.forEach((l) => { start.push(n); n += l.length; });
  const ems = {}; words.forEach((w) => { const c = [...w.t]; if (c.length >= 3 && c.every((x) => wide(x) === 1)) { const h = Math.round((w.y1 - w.y0) * 2); (ems[h] = ems[h] || []).push((w.x1 - w.x0) / c.length); } });
  const em = (w) => { const x = ems[Math.round((w.y1 - w.y0) * 2)]; return x ? x.sort((a, b) => a - b)[x.length >> 1] : 0; };
  const out = [], f = (v) => Math.round(Math.min(1, Math.max(0, v)) * 1e4) / 1e4;
  for (const [a, b] of marks) {
    const boxes = []; let ok = true;
    for (let i = a; i < b && ok; i++) {
      let l = start.length - 1; while (start[l] > i) l--;
      if (pos[l] < 0) { ok = false; break; }
      const [wi, k] = at[pos[l] + i - start[l]], w = words[wi], e = (w.e = w.e || edges(w, em(w)))[k], x0 = w.x0 + e[0] * (w.x1 - w.x0), x1 = w.x0 + e[1] * (w.x1 - w.x0), r = boxes[boxes.length - 1], h = w.y1 - w.y0;
      if (r && r.page === w.page && Math.abs(r.y0 - w.y0) < h * 0.5 && x0 - r.x1 < h * 1.2 && x0 >= r.x0) Object.assign(r, { x1: Math.max(r.x1, x1), y0: Math.min(r.y0, w.y0), y1: Math.max(r.y1, w.y1) });
      else boxes.push({ page: w.page, x0, x1, y0: w.y0, y1: w.y1 });
    }
    if (!ok) continue;
    for (const r of boxes) { const [W, H] = size[r.page], g = out.find((x) => x.page === r.page) || out[out.push({ page: r.page, rects: [] }) - 1]; g.rects.push([f((r.x0 - 0.6) / W), f((r.y0 - 0.5) / H), f((r.x1 + 0.6) / W), f((r.y1 + 0.5) / H)]); }
  }
  return out;
}
/** 標記 → { hl, sub }：raw、一般兩種字序取找得到比較多處的。words 是 (file, from, to, raw) → { words, size } */
export function marksOn(file, page, pages, ctx, m, words) {
  const all = [m.main, ...Object.values(m.sub)], need = all.reduce((n, x) => n + x.length, 0); if (!need) return null;
  let best = null;
  for (const raw of [true, false]) {
    const w = words(file, page, Math.min(page + 1, pages), raw), got = all.map((x) => rectsOf(w, ctx.text, x)), n = got.filter((x, i) => x.length || !all[i].length).length;
    if (!best || n > best.n) best = { got, n }; if (n === all.length) break;
  }
  const [hl, ...subs] = best.got, sub = {}; Object.keys(m.sub).forEach((k, i) => { if (subs[i].length) sub[k] = subs[i]; });
  return hl.length || Object.keys(sub).length ? { hl, sub } : null;
}
