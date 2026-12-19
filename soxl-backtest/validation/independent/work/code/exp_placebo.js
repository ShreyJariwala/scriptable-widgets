'use strict';
// F3: random-timing placebo with the same number of buys/sells and the same dollar notionals; executed at the open of random days.
const X = require('./lib/exp');
const S = require('./lib/stats');
const { mulberry32 } = require('./lib/rng');
const D = X.loadFund('soxl'); const bars = D.bars, n = bars.length;
const out = {}; const B = 2000;
for (const k of X.M4) {
  const cfg = X.K[k], base = X.run(bars, cfg), w = cfg.atrWindow || 14;
  const buys = base.res.fills.filter(f => f.side === 'buy').map(f => f.qty * f.price), sells = base.res.fills.filter(f => f.side === 'sell').map(f => f.qty * f.price);
  const init = base.res.fills[0]; const N0 = init.qty, cash0 = base.capital - init.qty * init.price;
  const rng = mulberry32(X.SEED0 + 30 + X.M4.indexOf(k));
  const elig = []; for (let i = w + 1; i < n; i++) elig.push(i);
  function draw(m) { const a = elig.slice(); const out = []; for (let j = 0; j < m; j++) { const r = j + Math.floor(rng() * (a.length - j)); const t = a[j]; a[j] = a[r]; a[r] = t; out.push(a[j]); } return out.sort((x, y) => x - y); }
  const finals = new Float64Array(B), CT = bars[n - 1].close;
  for (let b = 0; b < B; b++) {
    const bd = draw(buys.length), sd = draw(sells.length);
    const bi = new Map(); bd.forEach((d, j) => bi.set(d, j)); const si = new Map(); sd.forEach((d, j) => si.set(d, j));
    let N = N0, cash = cash0;
    for (let i = w + 1; i < n; i++) {
      const o = bars[i].open;
      if (si.has(i)) { const amt = sells[si.get(i)]; const q = Math.min(N, amt / o); N -= q; cash += q * o; }
      if (bi.has(i)) { const amt = Math.min(cash, buys[bi.get(i)]); N += amt / o; cash -= amt; }
    }
    finals[b] = N * CT + cash;
  }
  const actual = base.st.final; let ge = 0; for (let b = 0; b < B; b++) if (finals[b] >= actual) ge++;
  out[k] = { buys: buys.length, sells: sells.length, actualFinal: actual, placeboQuantiles: S.quantiles(finals, [0.05, 0.25, 0.5, 0.75, 0.95]), placeboMean: S.mean(finals), pActualNotAbovePlacebo: (1 + ge) / (B + 1), draws: B, shareOfPlaceboAboveActual: ge / B };
  X.logRun({ script: 'exp_placebo.js', label: 'placebo ' + k, config: cfg, dataSha256: D.sha256, result: out[k], hypotheses: ['F3'] });
}
const wr = X.writeResult('placebo', out); console.log('placebo written', wr.sha);
for (const k of X.M4) console.log(k, JSON.stringify(out[k]));
