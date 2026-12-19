'use strict';
// A4: run the invariant checker over every real-data configuration that earlier batches only sampled. Reports violations only.
const X = require('./lib/exp');
const SF = require('./lib/surface');
const t0 = Date.now(); const out = {};
function grid(label, bars, cfgs) {
  let checked = 0, viol = 0, first = null;
  for (const c of cfgs) { const res = X.E.runBacktest(bars, c); const v = X.checkRun(bars, c, res); checked++; if (v.length) { viol++; if (!first) first = { cfg: c, v: v.slice(0, 3) }; } }
  out[label] = { checked, violations: viol, first, seconds: (Date.now() - t0) / 1000 }; console.log(label, JSON.stringify(out[label]));
}
const soxl = X.loadFund('soxl'), bars = soxl.bars;
grid('F2 on S0', bars, SF.gridF2());
const cut = 1706; grid('F1 on P1', bars.slice(0, cut), SF.gridF1()); grid('F1 on P2', bars.slice(cut), SF.gridF1());
for (const f of ['soxx', 'qqq', 'tqqq']) grid('F1 on ' + f, X.loadFund(f).bars, SF.gridF1());
for (const H of [252, 756, 1260]) { const cfgs = []; const wins = []; for (let s = 0; s + H <= bars.length; s += 21) wins.push(s); let checked = 0, viol = 0; for (const s of wins) { const bs = bars.slice(s, s + H); for (const k of X.M4) { const c = X.K[k]; const res = X.E.runBacktest(bs, c); const v = X.checkRun(bs, c, res); checked++; if (v.length) viol++; } } out['rolling H' + H] = { checked, violations: viol }; console.log('rolling', H, checked, viol); }
X.logRun({ script: 'check_all.js', label: 'invariant completion run', dataSha256: soxl.sha256, outputSha256: X.sha(JSON.stringify(out)), hypotheses: ['A2'] });
X.writeResult('check_all', out); console.log('done seconds', (Date.now() - t0) / 1000);
