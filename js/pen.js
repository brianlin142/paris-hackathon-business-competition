/* js/pen.js — 條款原文的螢光筆：引用原文裡只畫哪幾個字、每一筆什麼時候畫（F80）。純函式，網頁與 tools/test_compare.mjs（CP26）共用，掛在 globalThis.PEN。
 *   words(quote, value) → [[起, 訖)…]：AI 讀條款、工作台、知識庫的引用沒有事先算好的位置，在引用裡找跟 value 一樣的數字（含中文數字），沒有數字就找一樣的詞；都沒有時畫第一小句。位置是去掉空白後的第幾個字
 *   edges(str) → 一串字裡每個字的 [左緣, 右緣]（0–1），照全形、半形字寬比例切
 *   tidy(rects, ratio) → 同一行重疊或相連的接成一筆、高低對齊，由上往下、由左往右排；ratio 是頁高÷頁寬
 *   timing(widths) → 每一筆的 [開始, 長度]（毫秒），一筆接一筆，全部畫完不到 1 秒
 * 比較表一般格子的位置由 tools/marks.mjs 事先算好，不經過 words。 */
(function () {
  "use strict";
  const sq = (s) => String(s || "").normalize("NFKC").replace(/\s+/g, "");
  const D = "零一二三四五六七八九", UNIT = "%|歲|年|次|倍|元|萬|日|個月|月";
  /** 1–999 的中文寫法：10 → 十、一十；110 → 一百一十、一一○ */
  function cnOf(n) {
    if (!Number.isInteger(n) || n < 1 || n > 999) return [];
    const h = Math.floor(n / 100), t = Math.floor(n / 10) % 10, o = n % 10, ten = t ? (t === 1 && !h ? "" : D[t]) + "十" : h && o ? "零" : "";
    return [...new Set([(h ? D[h] + "百" : "") + ten + (o ? D[o] : ""), ...(n > 9 ? [[...String(n)].map((c) => D[c]).join(""), [...String(n)].map((c) => (c === "0" ? "○" : D[c])).join("")] : [])])];
  }
  function words(quote, value) {
    const q = sq(quote), v = sq(value), out = [], put = (a, b) => { if (!out.some(([x, y]) => a < y && b > x)) out.push([a, b]); };
    if (!q) return [];
    for (const m of v.matchAll(new RegExp(`(\\d[\\d,]*(?:\\.\\d+)?)(${UNIT})?`, "g"))) {
      const n = +m[1].replace(/,/g, ""), u = m[2] || (v.slice(m.index + m[0].length).match(new RegExp(`^(?:[／/、~–-][\\d.,]+)+(${UNIT})`)) || [])[1] || "",   // 「10／15／20 年」前面的也是年
         near = u === "年" ? "(?:個)?(?:保單)?(?:週年|周年|年度|年)" : u ? u : `(?:${UNIT})?`;
      const digits = [...new Set([m[1], String(n), n.toLocaleString("en-US")])].map((x) => x.replace(/[.]/g, "\\."));
      const re = [`(?<![\\d.,])第?(?:${digits.join("|")})(?:\\.0+)?(?![\\d.]|,\\d)(?:${near})`, ...(u ? cnOf(n).map((c) => (u === "%" ? `百分之${c}(?![一二三四五六七八九十點])` : `(?<![一二三四五六七八九十百○])第?${c}足?(?:${near})`)) : [])];
      for (const r of re) { const k = q.match(new RegExp(r)); if (k) { put(k.index, k.index + k[0].length); break; } }
    }
    // 沒有一樣的數字：找兩邊都有的詞，最長的先，最多三處；標點不跨
    if (!out.length) {
      const hits = [];
      for (const part of v.split(/[^\p{L}\p{N}%]+/u).filter((x) => x.length > 1).slice(0, 40)) {
        let hit = null;
        for (let n = Math.min(part.length, 12); n >= 2 && !hit; n--) for (let i = 0; i + n <= part.length; i++) { const k = q.indexOf(part.slice(i, i + n)); if (k >= 0) { hit = [k, k + n]; break; } }
        if (hit) hits.push(hit);
      }
      hits.sort((x, y) => (y[1] - y[0]) - (x[1] - x[0]));
      for (const x of hits) if (out.length < 3 && x[1] - x[0] >= Math.min(3, hits[0][1] - hits[0][0])) put(...x);
    }
    if (!out.length) { const k = q.search(/[,。;:、]/); out.push([0, Math.min(k > 1 ? k : q.length, 16)]); }
    return out.sort((a, b) => a[0] - b[0]);
  }
  const wide = (c) => (/[⺀-鿿豈-﫿　-ヿ！-｠￠-￦]/.test(c) ? 1 : /[%@MWmw]/.test(c) ? 0.83 : /[.,:;'|il!]/.test(c) ? 0.27 : /[()\-[\]\s]/.test(c) ? 0.34 : /[A-Z$&+=~<>]/.test(c) ? 0.65 : /[\x21-\x7e]/.test(c) ? 0.5 : 1);
  function edges(str) {
    const w = [...str].map(wide), all = w.reduce((a, b) => a + b, 0) || 1; let x = 0;
    return w.map((k) => [x / all, (x += k) / all]);
  }
  function tidy(rects, ratio = 1.414) {
    const lines = [], hi = (r) => r[3] - r[1];
    for (const r of rects.map((x) => x.slice(0, 4)).sort((a, b) => a[1] - b[1])) {
      const l = lines.find(([f]) => Math.min(f[3], r[3]) - Math.max(f[1], r[1]) > Math.min(hi(f), hi(r)) / 2);   // 上下重疊超過一半算同一行
      if (l) l.push(r); else lines.push([r]);
    }
    return lines.flatMap((l) => {
      const out = [];
      for (const r of l.sort((a, b) => a[0] - b[0])) {
        const p = out[out.length - 1];
        if (p && r[0] - p[2] < Math.min(hi(p), hi(r)) * ratio * 0.2) { p[1] = Math.min(p[1], r[1]); p[2] = Math.max(p[2], r[2]); p[3] = Math.max(p[3], r[3]); } else out.push(r);
      }
      const tall = Math.max(...out.map(hi)), same = out.filter((r) => hi(r) > tall * 0.7), y0 = Math.min(...same.map((r) => r[1])), y1 = Math.max(...same.map((r) => r[3]));
      same.forEach((r) => { r[1] = y0; r[3] = y1; });   // 字級差不多的一樣高；差很多的（例如旁邊的大標題）各自照字的高度
      return out;
    });
  }
  const MAX = 850;   // 一頁的螢光筆全部畫完的上限（毫秒）；加上開頭的 LEAD 不到 1 秒
  const LEAD = 80;
  function timing(widths) {
    const n = widths.length; if (!n) return [];
    const total = Math.min(MAX, 380 + 110 * (n - 1)), w = widths.map((x) => Math.sqrt(Math.max(x, 1e-4))), all = w.reduce((a, b) => a + b, 0); let t = LEAD;
    return w.map((x) => { const d = total * x / all, o = [Math.round(t), Math.round(d)]; t += d; return o; });
  }
  globalThis.PEN = { words, edges, tidy, timing, sq, MAX, LEAD };
})();
