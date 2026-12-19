'use strict';
// G1, B3, G8 (+ stakes distribution across start dates): rolling fresh starts, step 21 bars, horizons 252/756/1260.
const X = require('./lib/exp');
const S = require('./lib/stats');
const { mulberry32 } = require('./lib/rng');
const { M } = X;
const D = X.loadFund('soxl'); const bars = D.bars, n = bars.length;
const rng = mulberry32(X.SEED0 + 20);
const out = { horizons: {} };
const t0 = Date.now();
for (const H of [252, 756, 1260]) {
  const starts = []; for (let s = 0; s + H <= n; s += 21) starts.push(s);
  const rows = starts.map(s => {
    const bs = bars.slice(s, s + H), rho = M.assetReturns(bs), row = { s, date: bs[0].date };
    const bhRatio = bs[H - 1].close / bs[0].open; row.BH = bhRatio;
    for (const k of X.M4) {
      const r = X.run(bs, X.K[k], { check: (s / 21) % 10 === 0 }); const cap = 100, bl = X.baselineOf(X.K[k]); const f = bl / cap;
      const rCE = M.ceReturns(rho, r.st.w), ceFinal = M.equityFromReturns(rCE, cap)[H - 1] / cap;
      row[k] = { ratio: r.st.final / cap, maxDD: r.st.maxDD, sharpe: r.st.sharpe, w: r.st.w, BHb: 1 - f + f * bhRatio, CEw: ceFinal, aeg: M.aeg(M.dSeries(r.st.r, rCE)) };
    }
    return row;
  });
  const o = { windows: rows.length, ess: {}, stakes: {} };
  const blk = H / 21;
  for (const k of X.M4) {
    const res = {};
    for (const [nm, f] of [['BH', r => r.BH], ['BHb', r => r[k].BHb], ['CEw', r => r[k].CEw]]) {
      const ind = Float64Array.from(rows.map(r => r[k].ratio > f(r) ? 1 : 0)); const share = S.mean(ind);
      const x = Float64Array.from(ind, v => v - 0.5); const t = S.sbTest(x, blk, 5000, rng);
      res[nm] = { shareBeats: share, ci95: [0.5 + t.ci[0], 0.5 + t.ci[1]], pShareBelowHalf: t.pNeg, pShareAboveHalf: t.pPos, essOfIndicator: S.ess(ind, Math.ceil(blk)) };
    }
    const lr = Float64Array.from(rows.map(r => Math.log(r[k].ratio / r[k].CEw)));
    res.logRatioVsCEw = { mean: S.mean(lr), median: S.quantile(lr, 0.5), ess: S.ess(lr, Math.ceil(blk)), windows: lr.length, essShare: S.ess(lr, Math.ceil(blk)) / lr.length };
    res.aegWindowMean = S.mean(rows.map(r => r[k].aeg)); res.aegPositiveShare = rows.filter(r => r[k].aeg > 0).length / rows.length;
    o[k] = res;
    const q = a => S.quantiles(a, [0.05, 0.5, 0.95]);
    o.stakes[k] = { ratio: q(rows.map(r => r[k].ratio)), maxDD: q(rows.map(r => r[k].maxDD)), sharpe: q(rows.map(r => r[k].sharpe)), w: S.mean(rows.map(r => r[k].w)), BHb: q(rows.map(r => r[k].BHb)), CEw: q(rows.map(r => r[k].CEw)) };
  }
  o.stakes.BH = { ratio: S.quantiles(rows.map(r => r.BH), [0.05, 0.5, 0.95]) };
  o.n_independent_blocks_nonoverlapping = Math.floor(n / H);
  out.horizons['H' + H] = o;
  X.logRun({ script: 'exp_rolling.js', label: `rolling H=${H}`, dataSha256: D.sha256, windows: rows.length, outputSha256: X.sha(JSON.stringify(o)), hypotheses: ['G1', 'B3', 'G8'] });
}
out.invariantChecks = X.stats; out.seconds = (Date.now() - t0) / 1000;
const w = X.writeResult('rolling', out); console.log('rolling written', w.sha, JSON.stringify(X.stats), 'seconds', out.seconds);
for (const H of ['H252', 'H756', 'H1260']) { const o = out.horizons[H]; console.log(H, 'windows', o.windows, 'K0 beats BH', o.K0.BH.shareBeats.toFixed(3), 'p(<.5)', o.K0.BH.pShareBelowHalf.toFixed(4), '| beats BHb', o.K0.BHb.shareBeats.toFixed(3), '| beats CEw', o.K0.CEw.shareBeats.toFixed(3), 'ESS lr', o.K0.logRatioVsCEw.ess.toFixed(1), 'of', o.K0.logRatioVsCEw.windows, '| K3 beats BH', o.K3.BH.shareBeats.toFixed(3), 'K3 vs CEw', o.K3.CEw.shareBeats.toFixed(3), '| K0 aeg mean', (o.K0.aegWindowMean * 100).toFixed(2), 'pos share', o.K0.aegPositiveShare.toFixed(2)); }
