/* charts.js — 手寫 SVG/HTML 圖表，含 hover tooltip */
(function () {
  const R = window.R, esc = R.esc;
  const tipEl = () => document.getElementById("tip");
  let fadeTimer = 0;
  R.tip = {
    // fade：淡入，hide() 時淡出（圓框 i 用）；已經顯示同一段內容時只移位置，不重播淡入
    show(html, x, y, fade) {
      const t = tipEl(), same = fade && !t.hidden && t.classList.contains("fade") && !t.classList.contains("out") && t.dataset.html === html;
      clearTimeout(fadeTimer); t.classList.remove("out");
      if (!same) { t.innerHTML = html; t.dataset.html = html; t.classList.remove("fade"); if (fade) { void t.offsetWidth; t.classList.add("fade"); } }
      t.hidden = false; const w = t.offsetWidth, h = t.offsetHeight; let L = x + 14, T = y + 14; if (L + w > innerWidth - 8) L = x - w - 14; if (T + h > innerHeight - 8) T = y - h - 14; t.style.left = Math.max(8, L) + "px"; t.style.top = Math.max(8, T) + "px"; },
    hide() {
      const t = tipEl(); if (t.hidden) return;
      if (!t.classList.contains("fade")) { t.hidden = true; return; }
      if (t.classList.contains("out")) return;
      t.classList.add("out"); clearTimeout(fadeTimer); fadeTimer = setTimeout(() => { t.hidden = true; t.classList.remove("fade", "out"); }, 120);
    },
  };
  const nice = (min, max, n = 4) => {
    const span = max - min || 1; const raw = span / n; const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw);
    const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step; const ticks = [];
    for (let v = lo; v <= hi + step / 2; v += step) ticks.push(+v.toFixed(6));
    return { lo, hi, ticks };
  };
  R.nice = nice;

  // Line chart. opts: {labels, series:[{name,color,values,strong}], yFmt, height, yMin, yMax, unit, width, legend, big, tipLabels}
  // tipLabels：游標說明框的標題（跟 x 軸標籤不同時用，例如軸上「3 年」、說明框「持有 3 年後解約」）
  // width：畫布寬度（全寬圖表用 1000 左右，字才不會被放得太大）；legend:false 不畫圖例（只留線尾的名稱）；big：字放大
  R.lineChart = (el, o) => {
    // 三條線以上：圖例可以勾選要看哪幾條（隱藏的記在 el 上，切換期間、放大重畫時保留）
    const orig = o, pick = o.series.length >= 3, hidden = pick ? (el._lcHidden = el._lcHidden || new Set()) : new Set();
    if (pick && o.series.every((s) => hidden.has(s.name))) hidden.clear();
    o = Object.assign({}, o, { series: o.series.filter((s) => !hidden.has(s.name) && s.values.some((v) => v != null)) });   // 隱藏的、這段期間沒有資料的序列都不畫
    if (!o.series.length) { el.innerHTML = `<div class="empty">${esc(window.I18N ? window.I18N.t("這段期間沒有資料") : "這段期間沒有資料")}</div>`; return; }
    const W = o.width || 600, H = o.height || 260, m = { l: o.big ? 56 : 48, r: o.big ? 170 : 110, t: 12, b: o.big ? 34 : 28 };
    const all = o.series.flatMap((s) => s.values).filter((v) => v != null);
    const sc = nice(o.yMin ?? Math.min(...all), o.yMax ?? Math.max(...all), 4);
    const x = (i) => m.l + (i * (W - m.l - m.r)) / Math.max(1, o.labels.length - 1);
    const y = (v) => m.t + (H - m.t - m.b) * (1 - (v - sc.lo) / (sc.hi - sc.lo || 1));
    const fmt = o.yFmt || ((v) => R.fmt(v));
    let g = "";
    sc.ticks.forEach((t) => { g += `<line x1="${m.l}" x2="${W - m.r}" y1="${y(t)}" y2="${y(t)}" stroke="var(--grid)" stroke-width="1"/><text x="${m.l - 8}" y="${y(t) + 4}" text-anchor="end" class="tnum">${esc(fmt(t))}</text>`; });
    const every = Math.ceil(o.labels.length / 8);
    const last = o.labels.length - 1; // 最後一個標籤一定顯示；太靠近它的前一個標籤略過，避免重疊
    o.labels.forEach((l, i) => { if ((i % every === 0 && (i === last || last - i >= every)) || i === last) g += `<text x="${x(i)}" y="${H - 8}" text-anchor="middle">${esc(l)}</text>`; });
    // end labels with simple collision avoidance
    const lastV = (s) => { for (let i = s.values.length - 1; i >= 0; i--) if (s.values[i] != null) return s.values[i]; return null; };   // 尾端標籤用最後一個有值的點
    const ends = o.series.map((s, si) => ({ si, y: y(lastV(s)), v: lastV(s), name: s.name })).sort((a, b) => a.y - b.y);
    const gap = o.big ? 20 : 13;
    for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < gap) ends[i].y = ends[i - 1].y + gap;
    o.series.forEach((s) => {
      const pts = s.values.map((v, i) => (v == null ? null : [x(i), y(v)])).filter(Boolean);
      if (o.area && o.series.length === 1) g += `<path d="M${pts[0][0]},${y(sc.lo)} L${pts.map((p) => p.join(",")).join(" L")} L${pts[pts.length - 1][0]},${y(sc.lo)} Z" fill="${s.color}" opacity=".1"/>`;
      g += `<polyline points="${pts.map((p) => p.join(",")).join(" ")}" fill="none" stroke="${s.color}" stroke-width="${s.strong ? 2.5 : 2}" stroke-linejoin="round" stroke-linecap="round" ${s.dash ? 'stroke-dasharray="5 4"' : ""}/>`;
      const lp = pts[pts.length - 1]; g += `<circle cx="${lp[0]}" cy="${lp[1]}" r="4" fill="${s.color}" stroke="var(--surface)" stroke-width="2"/>`;
    });
    ends.forEach((e) => { const s = o.series[e.si]; g += `<text x="${W - m.r + 10}" y="${e.y + 4}" class="${s.strong ? "lbl-strong" : "lbl"}"><tspan>${esc(s.short || s.name)}</tspan> ${esc(fmt(e.v))}</text>`; });
    g += `<line class="xh" x1="0" x2="0" y1="${m.t}" y2="${H - m.b}" stroke="var(--axis)" stroke-width="1" visibility="hidden"/>`;
    if (o.onZoom) g += `<rect class="zsel" x="0" y="${m.t}" width="0" height="${H - m.t - m.b}" fill="var(--accent)" opacity=".12" visibility="hidden"/>`;
    g += `<rect class="hit" x="${m.l - 10}" y="0" width="${W - m.l - m.r + 20}" height="${H}" fill="transparent"/>`;
    const legend = pick
      ? `<div class="legend legend-pick" role="group" aria-label="${esc(window.I18N ? window.I18N.t("顯示的線") : "顯示的線")}">${orig.series.map((s, i) => `<label class="${hidden.has(s.name) ? "off" : ""}"><input type="checkbox" data-ln="${i}" ${hidden.has(s.name) ? "" : "checked"}><i style="background:${s.color}"></i>${esc(s.name)}</label>`).join("")}</div>`
      : o.series.length > 1 && o.legend !== false ? `<div class="legend">${o.series.map((s) => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join("")}</div>` : "";
    el.innerHTML = `${legend}<div class="chart${o.big ? " big" : ""}"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.aria || "折線圖")}">${g}</svg></div>`;
    const svg = el.querySelector("svg"), xh = svg.querySelector(".xh");
    if (pick) el.querySelectorAll("[data-ln]").forEach((c) => (c.onchange = () => {
      const name = orig.series[+c.dataset.ln].name;
      if (c.checked) hidden.delete(name); else hidden.add(name);
      if (orig.series.every((x) => hidden.has(x.name))) { hidden.delete(name); c.checked = true; return; }   // 至少留一條
      R.lineChart(el, orig);
    }));
    const idxAt = (ev) => { const r = svg.getBoundingClientRect(); const px = ((ev.clientX - r.left) / r.width) * W; const i = Math.round(((px - m.l) / (W - m.l - m.r)) * (o.labels.length - 1)); return Math.max(0, Math.min(o.labels.length - 1, i)); };
    // 拖曳選一段 → o.onZoom(起, 迄)（呼叫端用這兩個索引重畫較短的期間）
    if (o.onZoom) {
      const sel = svg.querySelector(".zsel"), hit = svg.querySelector(".hit"); let z0 = null;
      hit.style.cursor = "crosshair";
      const paint = (a, b) => { const lo = Math.min(a, b), hi = Math.max(a, b); sel.setAttribute("x", x(lo)); sel.setAttribute("width", Math.max(0, x(hi) - x(lo))); sel.setAttribute("visibility", "visible"); };
      hit.addEventListener("mousedown", (ev) => { ev.preventDefault(); z0 = idxAt(ev); paint(z0, z0); });
      hit.addEventListener("mousemove", (ev) => { if (z0 != null) paint(z0, idxAt(ev)); });
      const end = (ev) => { if (z0 == null) return; const a = z0, b = idxAt(ev); z0 = null; sel.setAttribute("visibility", "hidden"); if (Math.abs(b - a) >= 2) o.onZoom(Math.min(a, b), Math.max(a, b)); };
      hit.addEventListener("mouseup", end); hit.addEventListener("mouseleave", () => { z0 = null; sel.setAttribute("visibility", "hidden"); });
    }
    svg.querySelector(".hit").addEventListener("mousemove", (ev) => {
      const i = idxAt(ev);
      xh.setAttribute("x1", x(i)); xh.setAttribute("x2", x(i)); xh.setAttribute("visibility", "visible");
      const rows = o.series.map((s) => ({ s, v: s.values[i] })).filter((r) => r.v != null).sort((a, b) => b.v - a.v);   // 那個月沒有資料的序列不列
      R.tip.show(`<b>${esc((o.tipLabels || o.labels)[i])}</b>${rows.map((r) => `<div class="r"><span><i style="background:${r.s.color}"></i>${esc(r.s.name)}</span><span class="tnum">${esc(fmt(r.v))}${esc(o.unit || "")}</span></div>`).join("")}`, ev.clientX, ev.clientY);
    });
    svg.querySelector(".hit").addEventListener("mouseleave", () => { xh.setAttribute("visibility", "hidden"); R.tip.hide(); });
  };

  // Range plot（分布點圖）：每列一家公司，細線＝最低到最高、粗框＝中間 50%（四分位）、圓點＝中位數，所有列共用同一個尺度。
  // rows:[{label, n, min, p25, med, p75, max, self}]；o.ref＝參考線（例如市場中位數）、o.fmt、o.unit
  R.rangePlot = (el, rows, o = {}) => {
    const fmt = o.fmt || ((v) => R.fmt(v, 2));
    const lo0 = Math.min(...rows.map((r) => r.min)), hi0 = Math.max(...rows.map((r) => r.max));
    const sc = nice(lo0 - (hi0 - lo0) * 0.05, hi0 + (hi0 - lo0) * 0.05, 4);
    const pct = (v) => ((v - sc.lo) / (sc.hi - sc.lo || 1)) * 100;
    const axis = `<div style="position:relative;height:16px">${sc.ticks.map((t) => `<span class="small muted tnum" style="position:absolute;left:${pct(t)}%;transform:translateX(-50%)">${esc(fmt(t))}</span>`).join("")}</div>`;
    const grid = sc.ticks.map((t) => `<span style="position:absolute;left:${pct(t)}%;top:0;bottom:0;border-left:1px solid var(--grid)"></span>`).join("")
      + (o.ref != null ? `<span title="參考線" style="position:absolute;left:${pct(o.ref)}%;top:-2px;bottom:-2px;border-left:2px dashed var(--axis)"></span>` : "");
    el.innerHTML = `<div class="stack" style="gap:10px">
      ${rows.map((r, k) => `<div class="rp" data-k="${k}" style="display:grid;grid-template-columns:minmax(72px,100px) minmax(0,1fr) 56px;gap:10px;align-items:center">
        <span class="small ${r.self ? "" : "ink2"}" style="${r.self ? "font-weight:700" : ""};white-space:nowrap">${esc(r.label)}</span>
        <span style="position:relative;height:22px;display:block">${grid}
          <span style="position:absolute;top:10px;height:2px;left:${pct(r.min)}%;width:${pct(r.max) - pct(r.min)}%;background:var(--line-strong)"></span>
          <span style="position:absolute;top:4px;height:14px;left:${pct(r.p25)}%;width:${Math.max(0.6, pct(r.p75) - pct(r.p25))}%;background:var(--accent);opacity:.35;border-radius:3px"></span>
          <span style="position:absolute;top:5px;width:12px;height:12px;margin-left:-6px;left:${pct(r.med)}%;background:var(--accent);border:2px solid var(--surface);border-radius:50%"></span></span>
        <span class="small tnum" style="text-align:right">${esc(fmt(r.med))}${esc(o.unit || "")}</span></div>`).join("")}
      <div style="display:grid;grid-template-columns:minmax(72px,100px) minmax(0,1fr) 56px;gap:10px"><span></span>${axis}<span></span></div></div>`;
    el.querySelectorAll(".rp").forEach((row) => {
      const r = rows[+row.dataset.k];
      row.addEventListener("mousemove", (ev) => R.tip.show(`<b>${esc(r.label)}</b>${r.n ? `<div class="muted">${r.n} 張商品</div>` : ""}
        ${[["最高", r.max], ["前 25%", r.p75], ["中位數", r.med], ["後 25%", r.p25], ["最低", r.min]].map(([k, v]) => `<div class="r"><span>${k}</span><span class="tnum">${esc(fmt(v))}${esc(o.unit || "")}</span></div>`).join("")}`, ev.clientX, ev.clientY));
      row.addEventListener("mouseleave", R.tip.hide);
    });
  };

  // Horizontal bars (HTML). items:[{label, value, color, self, note, id}]
  R.hbar = (el, items, o = {}) => {
    const max = o.max || Math.max(...items.map((i) => i.value)) * 1.05;
    const fmt = o.fmt || ((v) => R.fmt(v, 1));
    el.innerHTML = `<div class="stack" style="gap:6px">${items.map((it, k) => `
      <div class="hb" data-k="${k}" style="display:grid;grid-template-columns:minmax(64px,110px) minmax(0,1fr) 64px;gap:10px;align-items:center;${it.click ? "cursor:pointer" : ""}">
        <span class="small ${it.self ? "" : "ink2"}" style="${it.self ? "font-weight:700" : ""};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(it.label)}</span>
        <span style="height:16px;display:block;position:relative"><span style="position:absolute;left:0;top:0;bottom:0;width:${Math.max(1, (it.value / max) * 100)}%;background:${it.color || "var(--line-strong)"};border-radius:0 4px 4px 0"></span></span>
        <span class="small tnum" style="text-align:right">${esc(fmt(it.value))}${esc(o.unit || "")}</span>
      </div>`).join("")}</div>`;
    el.querySelectorAll(".hb").forEach((row) => {
      const it = items[+row.dataset.k];
      row.addEventListener("mousemove", (ev) => R.tip.show(`<b>${esc(it.label)}</b><div>${esc(fmt(it.value))}${esc(o.unit || "")}</div>${it.note ? `<div class="muted">${esc(it.note)}</div>` : ""}`, ev.clientX, ev.clientY));
      row.addEventListener("mouseleave", R.tip.hide);
      if (it.click) row.addEventListener("click", it.click);
    });
  };

  // 橫向長條圖（大字版）：每列一條，數字標在條的末端；ref＝參考線（例如市場中位數），線旁直接標示 refLabel
  // items:[{label, value, self}]；o:{fmt, min, ref, refLabel}
  R.barsRef = (el, items, o = {}) => {
    const fmt = o.fmt || ((v) => R.fmt(v, 1));
    const lo = o.min ?? 0, hi = Math.max(...items.map((i) => i.value), o.ref ?? -Infinity) * 1.02;
    const pct = (v) => ((v - lo) / (hi - lo || 1)) * 100;
    // 參考線只畫在長條的區域：左邊扣掉公司名稱欄（--lw）與間距，右邊扣掉留給數字的空間（--vw）
    const at = (v) => `calc(var(--lw) + 16px + (100% - var(--lw) - 16px - var(--vw)) * ${(pct(v) / 100).toFixed(4)})`;
    el.innerHTML = `<div class="bref${o.ref != null ? " has-ref" : ""}">${o.ref != null ? `<div class="bref-ref" style="left:${at(o.ref)}"><span>${esc(o.refLabel || fmt(o.ref))}</span></div>` : ""}
      ${items.map((it) => `<div class="bref-row${it.self ? " self" : ""}"><span class="bref-l">${esc(it.label)}</span><span class="bref-t"><span class="bref-b" style="width:${Math.max(1, pct(it.value))}%"></span><span class="bref-v tnum" style="left:calc(${Math.max(1, pct(it.value))}% + 10px)">${esc(fmt(it.value))}</span></span></div>`).join("")}</div>`;
  };

  // 100% stacked rows. rows:[{label, parts:[{k, v, color}]}]
  R.stack100 = (el, rows, keys) => {
    el.innerHTML = `<div class="legend">${keys.map((k) => `<span><i class="box" style="background:${k.color}"></i>${esc(k.name)}</span>`).join("")}</div>
      <div class="stack" style="gap:10px">${rows.map((r, ri) => `<div style="display:grid;grid-template-columns:minmax(70px,96px) minmax(0,1fr);gap:10px;align-items:center">
        <span class="small ink2">${esc(r.label)}</span>
        <span style="display:flex;gap:2px;height:22px;background:var(--surface)">${keys.map((k) => { const v = r.parts[k.k]; return v ? `<span class="seg100" data-r="${ri}" data-k="${k.k}" style="flex:${v} 1 0;background:${k.color};${k === keys[keys.length - 1] ? "border-radius:0 4px 4px 0" : ""};display:flex;align-items:center;justify-content:center;color:#fff;font-size:11px;min-width:0;overflow:hidden">${v >= 12 ? R.fmt(v, 1) + "%" : ""}</span>` : ""; }).join("")}</span></div>`).join("")}</div>`;
    el.querySelectorAll(".seg100").forEach((s) => {
      const r = rows[+s.dataset.r]; const k = keys.find((x) => x.k === s.dataset.k);
      s.addEventListener("mousemove", (ev) => R.tip.show(`<b>${esc(r.label)}</b><div class="r"><span><i style="background:${k.color}"></i>${esc(k.name)}</span><span class="tnum">${R.fmt(r.parts[k.k], 2)}%</span></div>${r.note ? `<div class="muted">${esc(r.note)}</div>` : ""}`, ev.clientX, ev.clientY));
      s.addEventListener("mouseleave", R.tip.hide);
    });
  };

  // Columns. items:[{label, value, note, color, tag}]
  R.columns = (el, items, o = {}) => {
    const W = o.width || 520, H = o.height || 220, m = { l: o.big ? 60 : 48, r: 10, t: o.big ? 26 : 18, b: o.big ? 36 : 30 };
    const sc = nice(0, Math.max(...items.map((i) => i.value)), 4);
    const bw = Math.min(24 * 1.6, ((W - m.l - m.r) / items.length) * 0.5);
    const x = (i) => m.l + ((i + 0.5) * (W - m.l - m.r)) / items.length;
    const y = (v) => m.t + (H - m.t - m.b) * (1 - v / sc.hi);
    let g = "";
    sc.ticks.forEach((t) => (g += `<line x1="${m.l}" x2="${W - m.r}" y1="${y(t)}" y2="${y(t)}" stroke="var(--grid)"/><text x="${m.l - 8}" y="${y(t) + 4}" text-anchor="end" class="tnum">${R.fmt(t)}</text>`));
    items.forEach((it, i) => {
      const x0 = x(i) - bw / 2, y0 = y(it.value), h = y(0) - y0, r = Math.min(4, h);
      g += `<path class="col" data-i="${i}" d="M${x0},${y(0)} V${y0 + r} Q${x0},${y0} ${x0 + r},${y0} H${x0 + bw - r} Q${x0 + bw},${y0} ${x0 + bw},${y0 + r} V${y(0)} Z" fill="${it.color || "var(--accent)"}" ${it.hatch ? 'opacity=".55"' : ""}/>`;
      g += `<text x="${x(i)}" y="${y0 - 6}" text-anchor="middle" class="lbl tnum">${R.fmt(it.value)}</text><text x="${x(i)}" y="${H - 10}" text-anchor="middle">${esc(it.label)}</text>`;
    });
    g += `<line x1="${m.l}" x2="${W - m.r}" y1="${y(0)}" y2="${y(0)}" stroke="var(--axis)"/>`;
    el.innerHTML = `<div class="chart${o.big ? " big" : ""}"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.aria || "長條圖")}">${g}</svg></div>`;
    el.querySelectorAll(".col").forEach((c) => { const it = items[+c.dataset.i]; c.addEventListener("mousemove", (ev) => R.tip.show(`<b>${esc(it.label)}</b><div class="tnum">${R.fmt(it.value)} ${esc(o.unit || "")}</div>${it.note ? `<div class="muted">${esc(it.note)}</div>` : ""}`, ev.clientX, ev.clientY)); c.addEventListener("mouseleave", R.tip.hide); });
  };

  // Scatter / positioning map. pts:[{x,y,label,self,id,line}], o:{xName,yName,xMax,yMax,empty:true}
  R.scatter = (el, pts, o) => {
    const W = 640, H = 420, m = { l: 52, r: 20, t: 16, b: 44 };
    const xs = nice(o.xMin ?? 0, o.xMax ?? Math.max(...pts.map((p) => p.x)), 5), ys = nice(o.yMin ?? 0, o.yMax ?? Math.max(...pts.map((p) => p.y)), 5);
    const X = (v) => m.l + ((v - xs.lo) / (xs.hi - xs.lo)) * (W - m.l - m.r), Y = (v) => m.t + (1 - (v - ys.lo) / (ys.hi - ys.lo)) * (H - m.t - m.b);
    let g = "";
    // empty-zone detection on 3x3 grid
    if (o.empty) {
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
        const x0 = xs.lo + (i * (xs.hi - xs.lo)) / 3, x1 = xs.lo + ((i + 1) * (xs.hi - xs.lo)) / 3, y0 = ys.lo + (j * (ys.hi - ys.lo)) / 3, y1 = ys.lo + ((j + 1) * (ys.hi - ys.lo)) / 3;
        const n = pts.filter((p) => p.x >= x0 && p.x < x1 && p.y >= y0 && p.y < y1).length;
        if (n === 0) { g += `<rect x="${X(x0)}" y="${Y(y1)}" width="${X(x1) - X(x0)}" height="${Y(y0) - Y(y1)}" fill="var(--accent)" opacity=".06"/><text x="${(X(x0) + X(x1)) / 2}" y="${(Y(y0) + Y(y1)) / 2}" text-anchor="middle" style="fill:var(--accent);opacity:.75;font-size:11px">市場空白區</text>`; }
      }
    }
    xs.ticks.forEach((t) => (g += `<line x1="${X(t)}" x2="${X(t)}" y1="${m.t}" y2="${H - m.b}" stroke="var(--grid)"/><text x="${X(t)}" y="${H - m.b + 16}" text-anchor="middle" class="tnum">${R.fmt(t, t % 1 ? 1 : 0)}</text>`));
    ys.ticks.forEach((t) => (g += `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(t)}" y2="${Y(t)}" stroke="var(--grid)"/><text x="${m.l - 8}" y="${Y(t) + 4}" text-anchor="end" class="tnum">${R.fmt(t, t % 1 ? 1 : 0)}</text>`));
    g += `<text x="${(m.l + W - m.r) / 2}" y="${H - 6}" text-anchor="middle" class="lbl">${esc(o.xName)} →</text>`;
    g += `<text x="14" y="${(m.t + H - m.b) / 2}" text-anchor="middle" class="lbl" transform="rotate(-90 14 ${(m.t + H - m.b) / 2})">${esc(o.yName)} →</text>`;
    // spread points that share a coordinate so none hides another
    const seen = {};
    const pos = pts.map((p) => { const k = p.x + "|" + p.y; const n = (seen[k] = (seen[k] || 0) + 1) - 1; const a = n * 2.4, r = n ? 6 * Math.sqrt(n) : 0; return [X(p.x) + Math.cos(a) * r, Y(p.y) + Math.sin(a) * r]; });
    const sorted = pts.map((p, i) => ({ ...p, i })).sort((a, b) => (a.self ? 1 : 0) - (b.self ? 1 : 0));
    sorted.forEach((p) => {
      g += `<circle class="pt" data-i="${p.i}" cx="${pos[p.i][0]}" cy="${pos[p.i][1]}" r="${p.self ? 7 : 5.5}" fill="${p.self ? "var(--self)" : p.hl ? "var(--s2)" : "var(--muted)"}" stroke="var(--surface)" stroke-width="2" style="cursor:pointer"/>`;
      if ((p.self || p.hl) && p.short !== null) g += `<text x="${pos[p.i][0] + 10}" y="${pos[p.i][1] + 4}" class="lbl-strong" paint-order="stroke" stroke="var(--surface)" stroke-width="3">${esc(p.short || p.label)}</text>`;
    });
    el.innerHTML = `<div class="legend"><span><i class="dot" style="background:var(--self)"></i>法巴商品</span><span><i class="dot" style="background:var(--muted)"></i>競品</span>${pts.some((p) => p.hl) ? `<span><i class="dot" style="background:var(--s2)"></i>比較中的競品</span>` : ""}</div><div class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="定位地圖">${g}</svg></div>`;
    el.querySelectorAll(".pt").forEach((c) => { const p = pts[+c.dataset.i]; c.addEventListener("mousemove", (ev) => R.tip.show(`<b>${esc(p.label)}</b><div>${esc(o.xName)}：${R.fmt(p.x, 1)}</div><div>${esc(o.yName)}：${R.fmt(p.y, 1)}</div><div class="muted">點擊查看商品</div>`, ev.clientX, ev.clientY)); c.addEventListener("mouseleave", R.tip.hide); if (p.id) c.addEventListener("click", () => R.openProduct(p.id)); });
  };

  R.spark = (values, color = "var(--accent)", w = 96, h = 26) => {
    const mn = Math.min(...values), mx = Math.max(...values);
    const pts = values.map((v, i) => [2 + (i * (w - 6)) / (values.length - 1), 3 + (h - 6) * (1 - (v - mn) / (mx - mn || 1))]);
    const lp = pts[pts.length - 1];
    return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><path d="M${pts[0][0]},${h} L${pts.map((p) => p.join(",")).join(" L")} L${lp[0]},${h} Z" fill="${color}" opacity=".1"/><polyline points="${pts.map((p) => p.join(",")).join(" ")}" fill="none" stroke="${color}" stroke-width="1.6" stroke-linejoin="round"/><circle cx="${lp[0]}" cy="${lp[1]}" r="2.6" fill="${color}"/></svg>`;
  };
})();
