/* live.js — 把情報平台匯出的真實資料（data-live.js，window.RADAR_LIVE）併進示範資料。
 * data-live.js 由 Market-Insight-Platform 的 `python -m web.export_radar` 產生；沒有這個檔案時網站照舊只用示範資料。 */
(function () {
  const D = window.RADAR_DATA, L = window.RADAR_LIVE;
  if (!D || !L) return;
  D.LIVE = { generated: L.generated, asOf: L.asOf, regs: (L.REGS || []).length };
  if (L.REGS) D.REGS = L.REGS.concat(D.REGS).sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : 0));
})();
