/* tools/clause_quotes.mjs — 比較表每個條款欄位在 PDF 裡的原文段落（F71）。給 tools/extract_clauses.mjs 用，不單獨執行。
 *
 *   findQuotes(pages, p) → { 欄位 key: { page, excerpt } }
 *
 * pages：pagesOf() 的每頁文字（-raw、NFKC）；p：real-data.js 的商品。
 * 段落一定要寫到那一格的值（費率數字、幣別、日期、繳別、給付項目…）才給；對不上就不給，格子就沒有原文可以點，不拿不相干的段落充數。
 * 「無」的欄位：前收費用有「保費費用 無」才給；最低身故保證「無」給身故時怎麼給付的那一條；其他（加值給付）條款不會寫沒有，不給。 */
const sq = (s) => String(s == null ? "" : s).normalize("NFKC").replace(/\s/g, "");
const tidy = (l) => l.replace(/\s+/g, " ").trim();
const blank = (v) => v == null || v === "" || v === "—";
const toks = (s) => String(s || "").split(/[／/、,，]/).map(sq).filter(Boolean);

const CUR_NAME = { TWD: /新[臺台]幣/, USD: /美元|美金/, EUR: /歐元/, GBP: /英鎊/, CAD: /加幣|加拿大幣/, AUD: /澳幣|澳元/, NZD: /紐幣|紐西蘭幣|紐元/, HKD: /港幣/, JPY: /日圓|日幣|日元/, CNY: /人民幣/, ZAR: /南非幣/ };
const NUM = "[一二三四五六七八九十百\\d]+";

/** 全文攤平成 [{ page, t }]（空白列拿掉）。 */
const flatten = (pages) => pages.flatMap((x, i) => x.split("\n").map((l) => ({ page: i + 1, t: tidy(l) })).filter((l) => l.t));

/** 條文：[{ title, from, to }]（lines 的索引，含標題列）。三種寫法：「第一條 標題」「【標題】＋第 一 條 內文」「標題＋單獨一列的第一條」。 */
export function articles(lines) {
  const heads = [], re = new RegExp(`^第 ?(?:${NUM.replace("+", " ?")})+ ?條(?:之${NUM})?(?: |$)`);
  lines.forEach(({ t }, i) => {
    const m = t.match(re); if (!m) return;
    const rest = t.slice(m[0].length).trim(), prev = i ? lines[i - 1].t : "";
    if (/^【.*】/.test(prev)) heads.push({ title: prev, from: i - 1 });
    else if (!rest) { if (prev && prev.length <= 40 && !/[。;:,]$/.test(prev)) heads.push({ title: prev, from: i - 1 }); }
    else if (rest.length <= 40 && !/[。;:,]/.test(rest)) heads.push({ title: rest, from: i });
  });
  return heads.map((h, k) => ({ title: sq(h.title).replace(/[【】]/g, ""), from: h.from, to: k + 1 < heads.length ? heads[k + 1].from : lines.length }));
}

/** 從第 from 列開始的段落：到 min 字以上又剛好句子結束為止，最多 max 字、不超過 to。 */
function passage(lines, from, to, { min = 90, max = 300 } = {}) {
  const out = []; let n = 0;
  for (let i = from; i < to; i++) {
    const t = lines[i].t; if (out.length && n + t.length > max) break;
    out.push(t); n += t.length;
    if (n >= min && /[。;]$/.test(t)) break;
  }
  return out.length ? { page: lines[from].page, excerpt: out.join("\n") } : null;
}
/** 同 passage，但一直帶到寫到 re 的那一句為止（條文第一句常是通知義務，給付寫在第二句）。 */
function passageWith(lines, art, re, max = 420) {
  for (let min = 90; min < max; min += 60) { const q = passage(lines, art.from, art.to, { min, max }); if (has(q, re)) return q; }
  return null;
}
/** 包含第 i 列的那一項或那一句：往前找到項目開頭（一、(一)、1. 或上一句結束），往後到句子結束。 */
function around(lines, i, { max = 260, back = 5 } = {}) {
  let a = i;
  while (a > 0 && i - a < back && !/^(?:[一二三四五六七八九十]+、|\([一二三四五六七八九十\d]+\)|\d+[.、]|【|◎|※|⚫|\()/.test(lines[a].t) && !/[。;】]$/.test(lines[a - 1].t)) a--;
  let b = i, n = 0;
  for (let k = a; k <= i; k++) n += lines[k].t.length;
  while (b + 1 < lines.length && !/[。;]\)?$/.test(lines[b].t) && n + lines[b + 1].t.length <= max && b - i < 8) n += lines[++b].t.length;
  return { page: lines[a].page, excerpt: lines.slice(a, b + 1).map((l) => l.t).join("\n") };
}
const ABOUT_FUND = /投資帳戶|投資標的之計價|基金|資產規模|委託|專屬帳戶/;   // 講的是投資標的的幣別，不是保單的
const has = (q, re) => !!q && re.test(sq(q.excerpt));

const FIND = {
  company(L, A, p, co) { const i = L.findIndex((l, k) => k < 12 && sq(l.t).includes(co)); return i < 0 ? null : { page: L[i].page, excerpt: L[i].t }; },
  product_type(L, A, p) {
    const subs = toks(p.sub), i = L.findIndex((l, k) => k < 12 && subs.some((s) => sq(l.t).includes(s.replace(/保險$/, ""))));
    if (i < 0) return null;
    return { page: L[i].page, excerpt: L[i].t };
  },
  launch(L, A, p) {
    const d = ((p.versions || [])[0] || {}).d; if (!d) return null;
    const [y, m, dd] = d.split("-").map(Number), re = new RegExp(`(?:^|\\D)(?:${y - 1911}|${y})(?:年|[./])0?${m}(?:月|[./])0?${dd}(?:日|\\D|$)`);
    const i = L.findIndex((l) => l.page <= 2 && re.test(sq(l.t))); if (i < 0) return null;
    const next = L[i + 1] && L[i + 1].page === L[i].page && /字第.*號/.test(L[i + 1].t) && !/字第/.test(L[i].t) ? [L[i + 1].t] : [];
    return { page: L[i].page, excerpt: [L[i].t, ...next].join("\n") };
  },
  currency(L, A, p) {
    const codes = toks(p.cur); if (!codes.length) return null;
    const art = A.find((a) => /貨幣單位/.test(a.title));
    if (codes[0] === "FX") {
      const q = art && passageWith(L, art, /外幣.{0,8}為貨幣單位|計價貨幣.{0,8}為貨幣單位|為貨幣單位/); if (has(q, /外幣|計價貨幣/)) return q;
      const i = L.findIndex((l) => /為貨幣單位|約定外幣:|外幣保險單|以外幣(?:計價|收付)|契約貨幣:|計價貨幣:/.test(sq(l.t))); return i < 0 || ABOUT_FUND.test(sq(L[i].t)) ? null : around(L, i);
    }
    const all = codes.map((c) => CUR_NAME[c]); if (all.some((x) => !x)) return null;
    const ok = (q) => q && all.every((re) => re.test(sq(q.excerpt)));
    if (all.length === 1 && art) { const q = passageWith(L, art, new RegExp(`(?:${all[0].source}).{0,6}為(?:貨幣)?單位`)); if (q) return q; }
    // 定義「約定外幣」「計價貨幣」的那一項 → 貨幣單位那一條 → 任何一項把幣別全列出來的
    const cand = [];
    L.forEach((l, i) => { if (/(?:約定外幣|契約貨幣|計價貨幣|計價幣別|貨幣單位).{0,6}(?:[::]|係指|為)|計價[。)]/.test(sq(l.t))) cand.push(i); });
    for (const i of cand) { const q = around(L, i); if (ok(q) && !ABOUT_FUND.test(sq(q.excerpt))) return q; }
    if (art) { const q = passage(L, art.from, art.to); if (ok(q)) return q; }
    for (let i = 0; i < L.length; i++) if (all[0].test(sq(L[i].t))) { const q = around(L, i); if (ok(q) && /貨幣單位|均以.{0,6}計價|本(?:保險|契約|商品).{0,12}計價/.test(sq(q.excerpt)) && !ABOUT_FUND.test(sq(q.excerpt))) return q; }
    return null;
  },
  pay(L, A, p) {
    const ts = toks(p.pay); if (!ts.length || blank(p.pay)) return null;
    const words = ts.map((t) => t.replace(/繳$/, "")), RE = { 躉: /躉繳/, 彈性: /彈性(?:繳|交)/, 不定期: /不定期/, 定期: /(?:^|[^不])定期(?:繳|保險費|交)/, 分期: /分期(?:繳|交)/, 月: /月繳/, 年: /(?:^|[^半])年繳/, 半年: /半年繳/, 季: /季繳/ };
    const res = words.map((w) => RE[w]).filter(Boolean); if (!res.length) return null;
    // 寫到最多種繳別的那一段；一樣多時取前面的
    let best = null, score = 0;
    L.forEach((l, i) => { if (!res.some((re) => re.test(sq(l.t)))) return; const q = around(L, i), n = res.filter((re) => re.test(sq(q.excerpt))).length + (/繳費別|保險費:係指|繳別/.test(sq(q.excerpt)) ? 0.5 : 0); if (n > score) { best = q; score = n; } });
    return best;
  },
  death_type(L, A, p) {
    if (blank(p.deathType)) return null;
    const want = [/甲型/, /乙型/].filter((re) => re.test(p.deathType));
    if (want.length) {
      const art = A.find((a) => /身故/.test(a.title) && /給付/.test(a.title) && !/申/.test(a.title));
      const range = art ? [art.from, art.to] : [0, 0];
      for (const [a, b] of [range, [0, L.length]]) for (let i = a; i < b; i++) if (want[0].test(sq(L[i].t)) && /[::]|係指|者/.test(L[i].t)) {
        const q = passage(L, i, Math.min(b, i + 14), { min: 60 * want.length, max: 340 });
        if (want.every((re) => has(q, re)) && has(q, /保額|帳戶價值/)) return q;
      }
      return null;
    }
    const art = deathArt(A); return art ? passageWith(L, art, /帳戶價值/) : null;
  },
  min_guarantee(L, A, p) {
    if (blank(p.minGuar)) return null;
    if (p.minGuar === "有") {
      let i = L.findIndex((l) => /^[^:]{0,8}保證最低身故[^:]{0,6}:係指/.test(sq(l.t))); if (i < 0) i = L.findIndex((l) => /保證最低身故|最低身故(?:給付|保證)|身故保證/.test(sq(l.t)));
      return i < 0 ? null : around(L, i);
    }
    const art = deathArt(A); return art ? passageWith(L, art, /帳戶價值|保險金額/) : null;
  },
  coverage(L, A, p) {
    const items = toks(p.coverage); if (!items.length || blank(p.coverage)) return null;
    const hit = (s) => items.filter((x) => s.includes(x.replace(/給付$|之返還$/, ""))).length;
    const i = L.findIndex((l, k) => k < 30 && l.page === 1 && /給付項目|保險金|給付|年金/.test(l.t) && !/無紅利|不分紅/.test(l.t) && hit(sq(l.t)) > 0 && !sq(l.t).includes("變額"));
    if (i < 0) return null;
    let a = i; if (a > 0 && /給付項目[::]?$/.test(sq(L[a - 1].t))) a--;
    let b = i; while (b + 1 < L.length && b - i < 8 && hit(sq(L.slice(a, b + 1).map((l) => l.t).join(""))) < items.length && !/不分紅|備查|核准|字第|申訴/.test(L[b + 1].t)) b++;
    const ex = L.slice(a, b + 1).map((l) => l.t).join("\n");
    return { page: L[a].page, excerpt: ex };
  },
  distribution(L, A, p) { const art = A.find((a) => /收益分配|撥回|提解|提減/.test(a.title)); if (!art) {   // 說明書沒有條文標題，寫成「4.投資標的之收益分配或提解的運作:(保險單條款第十二條)」
      const i = p.feat && p.feat.dist ? L.findIndex((l) => /(?:收益分配|提解|撥回)(?:的|之)運作/.test(sq(l.t))) : -1;
      return i < 0 ? null : passageWith(L, { from: i, to: Math.min(L.length, i + 30) }, /實際分配|專屬帳戶|個人帳戶/, 520);
    }
    // 「有」的要列到內文真的寫到提減／撥回那一段，不是只有標題
    if (p.feat && p.feat.dist) for (let min = 120; min < 600; min += 60) { const q = passage(L, art.from, art.to, { min, max: 700 }); if (q && /提減|撥回|提解/.test(q.excerpt.split("\n").slice(1).join(""))) return q; }
    return passage(L, art.from, art.to, { min: 120 }); },
  bonus(L, A, p) {
    if (!(p.feat && p.feat.bonus)) return null;
    const re = /加值給付|加值回饋|投資獎勵|附加價值|回饋金|忠誠|紅利加給|優惠給付/;
    const art = A.find((a) => re.test(a.title)); if (art) return passage(L, art.from, art.to);
    const i = L.findIndex((l) => re.test(sq(l.t))); return i < 0 ? null : around(L, i);
  },
  withdrawal(L, A, p) {
    if (!(p.feat && p.feat.wd)) return null;
    const art = A.find((a) => /部分提領|部分提取|部分贖回/.test(a.title)); if (art) return passage(L, art.from, art.to);
    return null;
  },
  front_fee(L, A, p) {
    if (p.premCharge == null) return null;
    const v = +p.premCharge, num = v ? new RegExp(`(?:^|[^\\d.])${String(v).replace(".", "\\.")}${Number.isInteger(v) ? "(?:\\.0+)?" : "0*"} ?%`) : /保費費用[^。]{0,12}無|(?:^|[^\d.])0%|免收|不收|未另外收取/;
    const ends = /^(?:[二三四五六七八]、|[2-9](?:、|\.(?!\d))) ?\S/;   // 下一個項目；「2.5% 1.5%」不是項目
    const c = [];
    L.forEach((l, i) => { if (/^(?:[一二三]、|[(]?\d[).、]|)\s?保費費用/.test(l.t) && !/係指/.test(l.t)) c.push(i); });
    for (const i of c) {
      let b = i; while (b + 1 < L.length && b - i < 22 && !(b > i && ends.test(L[b + 1].t) && !/保費/.test(L[b + 1].t)) && !/^[二三四]、/.test(L[b + 1].t)) b++;
      const ls = L.slice(i, b + 1).map((l) => l.t); let k = ls.findIndex((x, j) => num.test(v ? ls.slice(0, j + 1).join(" ") : sq(ls.slice(0, j + 1).join("")))); if (k < 0 || (!v && k > 4) || /解約金|保單帳戶價值 /.test(ls[0])) continue;   // 「保費費用 保單帳戶價值 解約金」是試算表的表頭
      // 表格列到含數字那一列為止；表還沒完就多帶幾列
      while (k + 1 < ls.length && /%/.test(ls[k + 1]) && ls.slice(0, k + 2).join("").length < 320) k++;
      return { page: L[i].page, excerpt: ls.slice(0, k + 1).join("\n") };
    }
    return null;
  },
};
// 身故時怎麼給付的那一條：先找返還帳戶價值／身故保險金的給付，不要「申請」「申領」
const deathArt = (A) => A.find((a) => /身故/.test(a.title) && /返還|給付/.test(a.title) && !/申領|申請/.test(a.title)) || A.find((a) => /身故/.test(a.title) && !/申領|申請/.test(a.title));

export const QUOTE_KEYS = Object.keys(FIND);
/** co：公司簡稱（「法巴」「國泰」…，在公司全名裡找得到的字）。 */
export function findQuotes(pages, p, co) {
  const L = flatten(pages), A = articles(L), out = {};
  for (const k of QUOTE_KEYS) { const q = FIND[k](L, A, p, co); if (q && q.excerpt) out[k] = q; }
  return out;
}
