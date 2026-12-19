'use strict';
// Synthetic worlds: W-R (500), W-D0 b1/b20 (300 each), W-D1 b1/b20 (300 each), W-MR (200). Strategies run with rounding 'fractional' (identical to hybrid at $100 on the real file, see A8).
const X = require('./lib/exp');
const S = require('./lib/stats');
const W = require('./lib/worlds');
const { mulberry32 } = require('./lib/rng');
const { M } = X;
const D = X.loadFund('soxl'); const bars = D.bars, n = bars.length; const T = W.templates(bars);
const out = { template: { mu: T.mu, sigma: T.sigma, muAnnualLog: T.mu * 252, sigmaAnnual: T.sigma * Math.sqrt(252) }, worlds: {} };
const t0 = Date.now();
const worlds = [['WR', 'R', 20, 500], ['WD0b1', 'D0', 1, 300], ['WD0b20', 'D0', 20, 300], ['WD1b1', 'D1', 1, 300], ['WD1b20', 'D1', 20, 300], ['WMR', 'MR', 20, 200]];
const rngTest = mulberry32(X.SEED0 + 41);
let widx = 0;
for (const [name, kind, b, P] of worlds) {
  const rng = mulberry32(X.SEED0 + 100 + widx++); const rows = [];
  for (let p = 0; p < P; p++) {
    const path = W.makePath(bars, T, kind, b, rng); const rho = M.assetReturns(path); const row = {};
    const bh = M.equityStats(M.equityFromReturns(rho, 100), 100); row.BH = { final: bh.final, cagr: bh.cagr, maxDD: bh.maxDD, uw: bh.uwShare, sharpe: bh.sharpe };
    for (const k of X.M4) {
      const cfg = Object.assign({}, X.K[k], { rounding: 'fractional' }); const r = X.run(path, cfg, { check: (p % 10) === 0 });
      const rCE = M.ceReturns(rho, r.st.w), ce = M.equityStats(M.equityFromReturns(rCE, 100), 100), f = X.baselineOf(cfg) / 100, bhb = M.equityStats(M.bhbEquity(path, 100, f), 100);
      const d = M.dSeries(r.st.r, rCE); const a = M.aeg(d);
      const e = { final: r.st.final, cagr: r.st.cagr, maxDD: r.st.maxDD, uw: r.st.uwShare, sharpe: r.st.sharpe, w: r.st.w, aeg: a, ddRatioCE: r.st.maxDD / ce.maxDD, tradingPnl: r.st.final - bhb.final, CEfinal: ce.final, BHbfinal: bhb.final, CEmaxDD: ce.maxDD, BHbmaxDD: bhb.maxDD, BHbcagr: bhb.cagr, CEcagr: ce.cagr };
      if ((name === 'WD1b20' || name === 'WMR') && k === 'K0') { const t = S.sbTest(d, 20, 400, rngTest); e.pPos = t.pPos; e.pNeg = t.pNeg; }
      row[k] = e;
    }
    rows.push(row);
  }
  const o = { kind, blockLen: b, paths: P };
  const q = (f) => S.quantiles(rows.map(f), [0.05, 0.5, 0.95]);
  o.BH = { final: q(r => r.BH.final), cagr: q(r => r.BH.cagr), maxDD: q(r => r.BH.maxDD), meanFinal: S.mean(rows.map(r => r.BH.final)) };
  for (const k of X.M4) {
    const a = rows.map(r => r[k].aeg); const m = S.mean(a), se = S.sd(a) / Math.sqrt(a.length);
    o[k] = { final: q(r => r[k].final), cagr: q(r => r[k].cagr), maxDD: q(r => r[k].maxDD), uw: q(r => r[k].uw), meanFinal: S.mean(rows.map(r => r[k].final)), meanAEG: m, aegCI95: [m - 1.96 * se, m + 1.96 * se], medianAEG: S.quantile(a, 0.5), shareAegPositive: a.filter(x => x > 0).length / a.length,
      ddRatioCEmedian: S.quantile(rows.map(r => r[k].ddRatioCE), 0.5), shareDDRatioAbove1: rows.filter(r => r[k].ddRatioCE > 1).length / rows.length, tradingPnlNegShare: rows.filter(r => r[k].tradingPnl < 0).length / rows.length, tradingPnlQ: q(r => r[k].tradingPnl),
      CE: { final: q(r => r[k].CEfinal), maxDD: q(r => r[k].CEmaxDD), cagr: q(r => r[k].CEcagr) }, BHb: { final: q(r => r[k].BHbfinal), maxDD: q(r => r[k].BHbmaxDD), cagr: q(r => r[k].BHbcagr) }, meanW: S.mean(rows.map(r => r[k].w)) };
    if (rows[0][k].pPos !== undefined) o[k].rejectRate05 = rows.filter(r => r[k].pPos < 0.05).length / rows.length;
    if (rows[0][k].pNeg !== undefined) o[k].rejectNegRate05 = rows.filter(r => r[k].pNeg < 0.05).length / rows.length;
  }
  out.worlds[name] = o;
  X.logRun({ script: 'exp_worlds.js', label: 'world ' + name, dataSha256: D.sha256, paths: P, outputSha256: X.sha(JSON.stringify(o)), hypotheses: ['G3', 'G4', 'G5', 'G6', 'G9', 'F2'] });
  console.log(name, 'K0 meanAEG', (o.K0.meanAEG * 100).toFixed(2), 'CI', o.K0.aegCI95.map(v => (v * 100).toFixed(2)).join(','), 'K0 final q', o.K0.final.map(v => v.toFixed(0)).join('/'), 'BH meanFinal', o.BH.meanFinal.toFixed(0), 'K0 meanFinal', o.K0.meanFinal.toFixed(1), 'reject', o.K0.rejectRate05, 'ddRatio med', o.K0.ddRatioCEmedian.toFixed(2), 'tradingPnl<0', o.K0.tradingPnlNegShare.toFixed(2), 'seconds', ((Date.now() - t0) / 1000).toFixed(0));
}
out.invariantChecks = X.stats;
const w = X.writeResult('worlds', out); console.log('worlds written', w.sha, JSON.stringify(X.stats), 'total sec', (Date.now() - t0) / 1000);
