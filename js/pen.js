/* js/pen.js — 條款原文的螢光筆：引用原文裡只畫哪幾個字、每一筆什麼時候畫（F80）。純函式，網頁與 tools/test_compare.mjs（CP26）共用，掛在 globalThis.PEN。
 *   words(quote, value) → [[起, 訖)…]：AI 讀條款、工作台、知識庫的引用沒有事先算好的位置，在引用裡找跟 value 一樣的數字（含中文數字），沒有數字就找一樣的詞；都沒有時畫第一小句。位置是去掉空白後的第幾個字
 *   cnOf(n) → 1–999 的中文寫法（找條款首頁的中文日期用，F178）
 *   edges(str) → 一串字裡每個字的 [左緣, 右緣]（0–1），照全形、半形字寬比例切
 *   tidy(rects, ratio) → 同一行重疊或相連的接成一筆、高低對齊，由上往下、由左往右排；ratio 是頁高÷頁寬
 *   spread(items, rects, W, H) → 在一句話裡的螢光筆換成整句（前一個標點到下一個標點；同一句畫了兩段，中間的小句也接起來）；在表格裡的只畫那個數字（F123）。items 是那一頁的字與位置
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
  // ---------- 一句話畫整句、表格只畫數字（F123） ----------
  // 標點：全形的都算；半形的逗號、冒號夾在數字中間（1,000、10:30）不算
  const STOP = /[，。；：！？、,;:!?]/;
  const stopAt = (cs, k) => STOP.test(cs[k].c) && !(/[,:]/.test(cs[k].c) && /\d/.test((cs[k - 1] || {}).c || "") && /\d/.test((cs[k + 1] || {}).c || ""));
  const REACH = 120;   // 往前、往後最多找幾個字的標點；找不到就停在那一行的頭尾
  const END = /[。；;！？!?]/;   // 一句話的結尾：兩段螢光筆中間有這些、或有下一個項次就不接
  const ITEM = /(?:^|[\n，。,；;：:」）)])(?:[(（](?:[一二三四五六七八九十]{1,3}|\d{1,2})[)）]|[一二三四五六七八九十]{1,3}、|\d{1,2}\.(?!\d))/;   // 項次「(二)」「二、」「2.」：在行首或標點、括號後面才算（「條款(二十二)」不算）
  /** cs[k] 跟前一個字在不同段、前一段沒排滿到右邊（標題、段落最後一行）：不接 */
  const wallAt = (cs, k) => { const p = cs[k - 1], q = cs[k]; return !!p && p.g !== q.g && p.g.x1 < cs.right - 2 * p.g.h; };
  /** 頁面上的字 → 一行一行、一行裡照空隙切成一段一段（表格的欄、雙欄排版的左右兩欄分開）。items：[{ s, x0, y0, x1, y1 }]（頁面座標，左上是原點） */
  function segmentsOf(items) {
    const its = items.filter((x) => x.s && x.s.trim() && x.x1 > x.x0 && x.y1 > x.y0).map((x) => ({ ...x, h: x.y1 - x.y0 })).sort((a, b) => a.y0 + a.y1 - b.y0 - b.y1), lines = [];
    for (const it of its) {
      const l = lines.find((L) => Math.min(L.y1, it.y1) - Math.max(L.y0, it.y0) > Math.min(L.h, it.h) / 2);
      if (l) { l.items.push(it); l.y0 = Math.min(l.y0, it.y0); l.y1 = Math.max(l.y1, it.y1); l.h = Math.max(l.h, it.h); } else lines.push({ items: [it], y0: it.y0, y1: it.y1, h: it.h });
    }
    lines.sort((a, b) => a.y0 - b.y0);
    const segs = [];
    lines.forEach((L, li) => {
      let cur = null;
      for (const it of L.items.sort((a, b) => a.x0 - b.x0)) {
        if (!cur || it.x0 - cur.x1 > 0.8 * Math.min(cur.h, it.h)) segs.push((cur = { li, cs: [], x0: it.x0, x1: it.x1, y0: it.y0, y1: it.y1, h: it.h }));
        const e = edges(it.s), w = it.x1 - it.x0;
        [...it.s].forEach((c, k) => { if (!/\s/.test(c)) cur.cs.push({ c, x0: it.x0 + e[k][0] * w, x1: it.x0 + e[k][1] * w, y0: it.y0, y1: it.y1 }); });
        Object.assign(cur, { x1: Math.max(cur.x1, it.x1), y0: Math.min(cur.y0, it.y0), y1: Math.max(cur.y1, it.y1), h: Math.max(cur.h, it.h) });
      }
    });
    return segs.filter((g) => g.cs.length);
  }
  /** 一段字所在的那一欄：往上、往下接左右有重疊、行距正常的段（一段話換行的那幾行；表格裡同一欄的幾格） */
  function blockOf(segs, g) {
    const near = (a, b) => b.x0 < a.x1 && b.x1 > a.x0, out = [g];
    for (const dir of [-1, 1]) for (let cur = g, n = 0; n < 12; n++) {
      const next = segs.filter((x) => x.li === cur.li + dir && near(cur, x) && (dir < 0 ? cur.y0 - x.y1 : x.y0 - cur.y1) < 0.9 * Math.max(cur.h, x.h))[0];
      if (!next) break; dir < 0 ? out.unshift(next) : out.push(next); cur = next;
    }
    return out;
  }
  /** 螢光筆的方框 → 在一句話裡的換成整句（前一個標點到下一個標點，標點不畫）；在表格裡的（那一欄每一格都很短、沒有句號逗號）照舊只畫那個數字。
   * rects 是 0–1 比例 [x0, y0, x1, y1]；W、H 是頁寬、頁高（跟 items 同一套座標）。對不到字的方框照舊。 */
  function spread(items, rects, W, H) {
    // 「樣本」「樣張」的浮水印跟內文疊在一起，字級是內文的好幾倍：不算一行字，不然整塊都會被塗滿（F178）
    const hs = items.flatMap((x) => (x.s && x.s.trim() ? [...x.s.trim()].map(() => x.y1 - x.y0) : [])).sort((a, b) => a - b), mid = hs[hs.length >> 1] || 0;
    const segs = segmentsOf(items.filter((x) => x.y1 - x.y0 <= mid * 3)), keep = [], picks = new Map(), spans = new Map();
    for (const r of rects) {
      const [rx0, ry0, rx1, ry1] = [r[0] * W, r[1] * H, r[2] * W, r[3] * H], hit = [];
      segs.forEach((g, gi) => g.cs.forEach((c, k) => { const cx = (c.x0 + c.x1) / 2, cy = (c.y0 + c.y1) / 2; if (cx >= rx0 && cx <= rx1 && cy >= ry0 && cy <= ry1) hit.push([gi, k]); }));
      if (!hit.length) { keep.push(r.slice(0, 4)); continue; }
      const g = segs[hit[0][0]], blk = blockOf(segs, g), longest = Math.max(...blk.map((x) => x.cs.length));
      if (g.cs.filter((c) => /[\u3400-\u9fff]/.test(c.c)).length < g.cs.length * 0.15) { keep.push(r.slice(0, 4)); continue; }   // 那一段幾乎沒有中文字：數字表的一格或一列，不接上下幾列（F178）
      if (longest < 14 && !blk.some((x) => x.cs.some((c) => /[，。；]/.test(c.c)))) { keep.push(r.slice(0, 4)); continue; }   // 表格：只畫數字
      const cs = blk.flatMap((x) => x.cs.map((c) => Object.assign(c, { g: x }))), idx = hit.filter(([gi]) => blk.includes(segs[gi])).map(([gi, k]) => cs.indexOf(segs[gi].cs[k]));
      let a = Math.min(...idx), b = Math.max(...idx);
      if (stopAt(cs, a) && a === b) { keep.push(r.slice(0, 4)); continue; }
      // 換行只接「排滿到右邊」的行（段落中間換行）；標題、段落最後一行沒排滿，不往下一行接
      const right = Math.max(...blk.map((x) => x.x1)); cs.right = right; const full = (x) => x.x1 >= right - 2 * x.h, wall = (p, q) => p.g !== q.g && !full(p.g);
      let i = a; while (i > 0 && a - i < REACH && !stopAt(cs, i - 1) && !wall(cs[i - 1], cs[i])) i--; if (a - i >= REACH) i = cs.findIndex((c) => c.g === cs[a].g);
      let j = b; while (j < cs.length - 1 && j - b < REACH && !stopAt(cs, j + 1) && !wall(cs[j], cs[j + 1])) j++; if (j - b >= REACH) j = cs.length - 1 - [...cs].reverse().findIndex((c) => c.g === cs[b].g);
      const head = cs.slice(i, i + 5).map((c) => c.c).join("").match(/^(?:[(（]\d{1,2}[)）]|\d{1,2}\.(?!\d))/);   // 開頭的項次「(1)」「1.」不畫
      if (head && i + head[0].length <= a) i += head[0].length;
      (spans.get(blk[0]) || spans.set(blk[0], []).get(blk[0])).push({ cs, i, j });
    }
    // 同一句（中間沒有句號、分號）畫了兩段以上：中間的小句也接起來（「十二次以內者免收…，超過十二次的部分，本公司…伍佰元」整句都畫）
    const gapStop = (cs, a, b) => { const g = cs.slice(a, b); return g.some((c, k) => END.test(c.c) || wallAt(cs, a + k)) || ITEM.test(g.map((c, k) => (k && c.g !== g[k - 1].g ? "\n" : "") + c.c).join("")); };
    const pick = (cs, i, j) => { for (let k = i; k <= j; k++) { const c = cs[k]; if (stopAt(cs, k)) continue; const p = picks.get(c.g) || picks.set(c.g, new Set()).get(c.g); p.add(c); } };
    for (const list of spans.values()) {
      const cs = list[0].cs, at = list.map((x) => ({ i: cs.indexOf(x.cs[x.i]), j: cs.indexOf(x.cs[x.j]), x })), ok = at.filter((x) => x.i >= 0 && x.j >= 0).sort((p, q) => p.i - q.i);
      at.filter((x) => !ok.includes(x)).forEach(({ x }) => pick(x.cs, x.i, x.j));
      for (let n = 0; n < ok.length; n++) {
        let { i, j } = ok[n];
        while (n + 1 < ok.length && (ok[n + 1].i <= j + 1 || (ok[n + 1].i - j < REACH && !gapStop(cs, j + 1, ok[n + 1].i)))) j = Math.max(j, ok[++n].j);
        pick(cs, i, j);
      }
    }
    const out = keep.slice();
    for (const [g, set] of picks) {   // 一段裡挑到的字：連在一起的畫成一筆
      let run = null;
      g.cs.forEach((c) => { if (set.has(c)) { if (run) run[2] = c.x1; else out.push((run = [c.x0, g.y0, c.x1, g.y1])); } else run = null; });
    }
    return out.map((x, k) => (k < keep.length ? x : [x[0] / W, x[1] / H, x[2] / W, x[3] / H].map((v) => Math.round(Math.min(1, Math.max(0, v)) * 1e4) / 1e4)));
  }

  const MAX = 850;   // 一頁的螢光筆全部畫完的上限（毫秒）；加上開頭的 LEAD 不到 1 秒
  const LEAD = 80;
  function timing(widths) {
    const n = widths.length; if (!n) return [];
    const total = Math.min(MAX, 380 + 110 * (n - 1)), w = widths.map((x) => Math.sqrt(Math.max(x, 1e-4))), all = w.reduce((a, b) => a + b, 0); let t = LEAD;
    return w.map((x) => { const d = total * x / all, o = [Math.round(t), Math.round(d)]; t += d; return o; });
  }
  globalThis.PEN = { cnOf, words, edges, tidy, spread, timing, sq, MAX, LEAD };
})();
