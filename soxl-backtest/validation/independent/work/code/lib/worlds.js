'use strict';
const S = require('./stats');
const { normal } = require('./rng');
// Bar-template worlds built from the real bars (relative to previous close).
function templates(bars) {
  const n = bars.length, rel = new Array(n - 1);
  for (let t = 1; t < n; t++) { const pc = bars[t - 1].close; rel[t - 1] = [bars[t].open / pc, bars[t].high / pc, bars[t].low / pc, bars[t].close / pc]; }
  const lr = rel.map(r => Math.log(r[3]));
  return { rel, lr, mu: S.mean(lr), sigma: S.sd(lr), n };
}
// kind: 'R' (drift kept), 'D0' (log drift 0), 'D1' (arithmetic drift 0), 'MR' (AR(1), phi, on top of D1 drift). b = mean block length.
function makePath(bars, T, kind, b, rng, phi = -0.15) {
  const n = T.n, m = n - 1; const idx = new Int32Array(m); S.sbIndices(m, b, rng, idx);
  const out = new Array(n); out[0] = { date: bars[0].date, open: bars[0].open, high: bars[0].high, low: bars[0].low, close: bars[0].close, shareScale: bars[0].shareScale };
  let pc = bars[0].close;
  let tilt = 0, shiftTargets = null;
  if (kind === 'D0' || kind === 'D1') { let s = 0; for (let t = 0; t < m; t++) s += T.lr[idx[t]]; const mdraw = s / m; const target = kind === 'D0' ? 0 : -T.sigma * T.sigma / 2; tilt = target - mdraw; }
  if (kind === 'MR') {
    const e = new Float64Array(m); let r = 0; const sc = Math.sqrt(1 - phi * phi);
    for (let t = 0; t < m; t++) { const z = (T.lr[Math.floor(rng() * m)] - T.mu); r = phi * r + sc * z; e[t] = -T.sigma * T.sigma / 2 + r; }
    shiftTargets = e;
  }
  for (let t = 1; t < n; t++) {
    const r = T.rel[idx[t - 1]]; let f = 1;
    if (kind === 'D0' || kind === 'D1') f = Math.exp(tilt);
    else if (kind === 'MR') f = Math.exp(shiftTargets[t - 1] - Math.log(r[3]));
    const o = pc * r[0] * f, h = pc * r[1] * f, l = pc * r[2] * f, c = pc * r[3] * f;
    out[t] = { date: bars[t].date, open: o, high: Math.max(h, o, c), low: Math.min(l, o, c), close: c, shareScale: bars[t].shareScale };
    pc = c;
  }
  return out;
}
module.exports = { templates, makePath };
