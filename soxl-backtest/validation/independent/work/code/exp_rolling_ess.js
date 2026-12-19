'use strict';
// A3: window-level ESS of the registered window outcome (final value ratio) for the rolling windows. Same windows as exp_rolling.js.
const X = require('./lib/exp');
const S = require('./lib/stats');
const D = X.loadFund('soxl'); const bars = D.bars, n = bars.length;
const out = {};
for (const H of [252, 756, 1260]) {
  const starts = []; for (let s = 0; s + H <= n; s += 21) starts.push(s);
  const rows = starts.map(s => {
    const bs = bars.slice(s, s + H); const row = { BH: bs[H - 1].close / bs[0].open };
    for (const k of X.M4) { const r = X.run(bs, X.K[k], { check: false }); row[k] = r.st.final / 100; }
    return row;
  });
  const lag = Math.ceil(H / 21), o = { windows: rows.length, lags: lag, lnRatio: {}, lnRatioVsBH: {} };
  const e = a => S.ess(Float64Array.from(a), lag);
  o.lnRatio.BH = e(rows.map(r => Math.log(r.BH)));
  for (const k of X.M4) { o.lnRatio[k] = e(rows.map(r => Math.log(r[k]))); o.lnRatioVsBH[k] = e(rows.map(r => Math.log(r[k] / r.BH))); }
  out['H' + H] = o;
  X.logRun({ script: 'exp_rolling_ess.js', label: `rolling ESS H=${H}`, dataSha256: D.sha256, windows: rows.length, outputSha256: X.sha(JSON.stringify(o)), hypotheses: ['G8'] });
}
const w = X.writeResult('rolling_ess', out); console.log('written', w.sha);
for (const H of Object.keys(out)) { const o = out[H]; console.log(H, 'windows', o.windows, 'lags', o.lags, 'ESS ln(ratio):', ['BH', ...X.M4].map(k => k + ' ' + o.lnRatio[k].toFixed(1)).join(' | '), '|| ln(ratio/BH):', X.M4.map(k => k + ' ' + o.lnRatioVsBH[k].toFixed(1)).join(' | ')); }
