/*
 * js/search.js — 搜尋規則（F86、F87）：商品資料庫、比較表「加入」、頁首搜尋共用同一套。
 *   SEARCH.parse(q)            把一句話拆成幾個條件：「國泰 美元分紅」→ 國泰（公司）＋美元（幣別）＋分紅（險種）。順序不限，空格可有可無，每個條件都要符合
 *   SEARCH.rank(rows, q, get)  符合的商品，最像的排前面，同分的維持原本順序。get(row) → { id, name, co, co_name, line, cur }
 *   SEARCH.text(q, title, body, cos)  一般文字（情報、法規、公司）的分數，0＝不符合
 *   SEARCH.load(again)        第一次搜尋時讀商品代碼（API.productCodes），讀好放在 SEARCH.codes；讀不到就只是不能用代碼找
 *   SEARCH.mark(text, q)       回傳 HTML：符合的字加 <mark class="hit">
 * 認得簡體、全形、大小寫、口語（美金、台幣）、公司簡稱、商品編號（P689、p689、689）、商品代碼（XA0092，打前幾碼也可以）；好幾個編號就是列出這幾張。
 * 純函式，不碰畫面；只有英文介面會用 window.I18N 把商品名稱換成英文再比。
 */
(function () {
  const TO = [...globalThis.S2T.TO], S = new Map([...globalThis.S2T.FROM].map((c, i) => [c, TO[i]])), seen = new Map();
  // 一個字換一個字，長度不變，標示時才對得回原文
  const conv = (c) => { const n = c.normalize("NFKC").toLowerCase(), x = n.length === 1 ? n : c, t = S.get(x) || x; return t === "臺" ? "台" : t.length === 1 ? t : x; };
  const one = (c) => { let r = seen.get(c); if (r === undefined) seen.set(c, (r = conv(c))); return r; };
  const norm = (s) => Array.from({ length: String(s ?? "").length }, (_, i) => one(String(s)[i])).join("");

  // 公司簡稱（公司全名、去掉「人壽」的名稱由資料自動加）
  const CO = { cardif: ["法巴", "法國巴黎", "巴黎人壽", "cardif", "bnp"], cathay: ["國泰", "cathay"], fubon: ["富邦", "fubon"], kgi: ["凱基", "中壽", "中國人壽", "kgi"], taiwanlife: ["台灣人壽", "台壽", "taiwan life"],
    nanshan: ["南山", "nan shan", "nanshan"], skl: ["新光", "shin kong"], transglobe: ["全球人壽", "全球", "transglobe"], firstlife: ["第一金"], tcblife: ["合庫", "合作金庫"], aia: ["友邦", "aia"], chubb: ["安達", "chubb"], farglory: ["遠雄", "farglory"], allianz: ["安聯", "allianz"] };
  const cur = (c) => (p) => String(p.cur || "").split("／").includes(c);
  // 同一件事的不同說法：欄位符合，或名稱裡有其中一個說法就算
  const WORDS = [
    [["美元", "美金", "usd"], cur("USD")], [["台幣", "新台幣", "twd", "ntd"], cur("TWD")], [["歐元", "eur"], cur("EUR")], [["澳幣", "澳元", "aud"], cur("AUD")], [["日圓", "日幣", "日元", "jpy"], cur("JPY")],
    [["英鎊", "gbp"], cur("GBP")], [["加幣", "加元", "cad"], cur("CAD")], [["紐幣", "紐元", "nzd"], cur("NZD")], [["港幣", "港元", "hkd"], cur("HKD")], [["人民幣", "cny", "rmb"], cur("CNY")], [["南非幣", "zar"], cur("ZAR")],
    [["外幣", "foreign currency"], (p) => !!p.cur && p.cur !== "TWD" && p.cur !== "—"],
    [["投資型", "investment-linked", "unit-linked"], (p) => /^inv/.test(p.line)], [["分紅", "participating"], (p) => /^par/.test(p.line)], [["房貸", "房貸壽險", "mortgage"], (p) => /^mort/.test(p.line)],
    [["利變", "利率變動", "利變型", "利率變動型"], null], [["年金", "年金險", "annuity"], null], [["終身", "終身險", "whole life"], null],
  ].map(([words, is]) => ({ words: words.map(norm), is }));
  const DROP = ["保單", "商品", "產品", "的"].map(norm);   // 名稱裡不會寫的字：有別的條件時就不比
  const SEP = /[\s,、，/／+＋|｜;；]/;
  const han = (c) => /[㐀-鿿]/.test(c || ""), word = (c) => /[a-z0-9]/.test(c || "");

  // h 的第 i 個字開始是不是 w；英數要從字首開始（打 aud 不會找到 fraud）
  const at = (h, w, i) => h.startsWith(w, i) && (han(w[0]) || !word(h[i - 1]));
  const inc = (h, w) => { for (let i = h.indexOf(w); i >= 0; i = h.indexOf(w, i + 1)) if (at(h, w, i)) return true; return false; };

  // 詞彙：[說法, 條件]，長的先比
  const vocab = (cos) => {
    const v = [];
    for (const w of WORDS) for (const a of w.words) v.push([a, w]);
    for (const [id, name] of cos) {
      const full = norm(name), short = full.replace(/人壽$/, ""), words = [...new Set([...(CO[id] || []).map(norm), short, full])].filter((x) => x.length > 1), o = { words, co: id };
      for (const a of words) v.push([a, o], ...(han(a) && !/人壽$/.test(a) ? [[a + norm("人壽"), o]] : []));
    }
    for (const a of DROP) v.push([a, null]);
    return v.sort((a, b) => b[0].length - a[0].length);
  };
  const BASE = Object.keys(CO).map((id) => [id, CO[id][0]]), vs = new Map();
  let last = {};   // 同一次搜尋每一格都要標示，記住上一次拆的結果
  function parse(q, cos = BASE) {
    const key = cos.join("|"); if (last.q === q && last.key === key) return last.r;
    if (!vs.has(key)) vs.set(key, vocab(cos));
    const r = split(q, vs.get(key)); last = { q, key, r }; return r;
  }
  function split(q, V) {
    const k = norm(q).trim().replace(/(^|[^a-z0-9])p\s+(?=\d{3}(?![a-z0-9]))/g, "$1p"), parts = [];
    let free = "", dropped = "";
    const flush = () => { if (free) parts.push({ words: [free], code: /^\d{3}$|^(?=.*\d)(?=.*[a-z])[a-z0-9+]{2,}$|^\d{6,}$/.test(free) }); free = ""; };
    for (let i = 0; i < k.length;) {
      if (SEP.test(k[i])) { flush(); i++; continue; }
      const hit = V.find(([a]) => k.startsWith(a, i) && (han(a[0]) || (!word(k[i - 1]) && !word(k[i + a.length]))));
      if (hit) { flush(); if (hit[1]) parts.push({ ...hit[1], words: [...new Set([hit[0], ...hit[1].words])] }); else dropped += hit[0]; i += hit[0].length; continue; }
      if (free && word(k[i]) !== word(free[free.length - 1]) && (han(k[i]) || han(free[free.length - 1]))) flush();   // 「富邦P689」「年金2號」：中文跟英數分開
      free += k[i++];
    }
    flush();
    if (!parts.length && dropped) parts.push({ words: [dropped] });
    return { parts, whole: [...k].filter((c) => !SEP.test(c)).join("") };
  }

  const shown = (s) => { const I = globalThis.window && window.I18N; return I && I.lang === "en" ? I.d(s) : s; };
  // 商品名稱開頭的公司名不算，「開頭相同」才有意義
  const bare = (n, co) => { for (const a of [norm("法商法國巴黎人壽"), co, co.replace(/人壽$/, "")]) if (a && n.startsWith(a) && n.length > a.length) return n.slice(a.length); return n; };
  // 打的字 w 是不是這張的編號或代碼：一樣 1000，開頭相同 500（只打數字的要跟編號完全一樣，不然一般數字會誤中）
  const codeScore = (w, id) => {
    const i = norm(id), cs = (api.codes[id] || []).map(norm);
    return i === w || i === `p${w}` || cs.includes(w) ? 1000 : (/^p\d/.test(w) && i.startsWith(w)) || (w.length > 1 && cs.some((c) => c.startsWith(w))) ? 500 : 0;
  };

  function score(p, Q) {
    const name = norm(p.name), co = norm(p.co_name), en = norm(shown(p.name)), hay = `${name}\n${co}\n${en}`, codes = Q.parts.filter((x) => x.code);
    let s = 0;
    if (codes.length) {   // 編號之間是「或」
      const best = Math.max(...codes.map((c) => codeScore(c.words[0], p.id) || (inc(hay, c.words[0]) ? 30 : 0)));
      if (!best) return 0; s += best;
    }
    for (const x of Q.parts) {
      if (x.code) continue;
      if (x.co) { if (p.co !== x.co && !x.words.some((w) => inc(name, w))) return 0; s += p.co === x.co ? 20 : 10; continue; }
      const inName = x.words.some((w) => inc(hay, w));
      const c = !x.is && /^[a-z]+$/.test(x.words[0]) ? codeScore(x.words[0], p.id) : 0;   // 只有英文字母的代碼（SFE）
      if (!inName && !c && !(x.is && x.is(p))) return 0;
      s += Math.max(inName ? 20 : 10, c);
    }
    if (Q.parts.every((x) => x.co)) return s;   // 只打公司：不管名稱裡有沒有寫公司，都一樣像
    const n = bare(name, co);
    return s + (n === Q.whole || name === Q.whole ? 400 : n.startsWith(Q.whole) ? 200 : name.includes(Q.whole) ? 100 : 0);
  }
  const query = (rows, q, get) => parse(q, [...new Map(rows.map(get).filter((p) => p.co).map((p) => [p.co, p.co_name])).entries()]);
  function rank(rows, q, get = (x) => x) {
    const Q = query(rows, q, get); if (!Q.parts.length) return rows.slice();
    return rows.map((r) => [score(get(r), Q), r]).filter((x) => x[0] > 0).sort((a, b) => b[0] - a[0]).map((x) => x[1]);
  }
  function text(q, title, body = "", cos = []) {
    const Q = parse(q); if (!Q.parts.length) return 0;
    const a = norm(`${title}\n${shown(title)}`), b = norm(body), has = (h, x) => x.words.some((w) => inc(h, w));
    if (!Q.parts.every((x) => has(a, x) || has(b, x) || (x.co && cos.includes(x.co)))) return 0;
    return (Q.parts.every((x) => has(a, x)) ? 60 : 20) + (a.includes(Q.whole) ? 40 : 0);
  }

  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  function mark(str, q) {
    const ws = parse(q).parts.flatMap((x) => x.words).sort((a, b) => b.length - a.length), s = String(shown(str) ?? ""), n = norm(s);
    let out = "", hit = false;
    for (let i = 0; i < s.length;) {
      const w = ws.find((x) => at(n, x, i));
      if (w) { out += `<mark class="hit">${esc(s.slice(i, i + w.length))}</mark>`; i += w.length; hit = true; } else out += esc(s[i++]);
    }
    return hit ? out.replace(/<\/mark><mark class="hit">/g, "") : esc(str);   // 沒有符合的字就回原文，英文介面照舊自動翻譯
  }
  let loading = null, ready = false;
  const load = (again) => {   // again：還沒讀好時，讀好再叫一次（重畫結果）
    loading = loading || globalThis.window.API.productCodes().then((r) => { api.codes = r.data; }).catch(() => {}).then(() => { ready = true; });
    return again && !ready ? loading.then(again) : loading;
  };
  const api = globalThis.SEARCH = { codes: {}, load, parse, rank, score: (p, q) => score(p, parse(q)), text, mark, norm };
})();
