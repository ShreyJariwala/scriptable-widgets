'use strict';
// E1-E5, B4, A6 on the 2,916-config surface F1 (S0, two sub-periods, three other funds) and RC on F2.
const X = require('./lib/exp');
const S = require('./lib/stats');
const SF = require('./lib/surface');
const { mulberry32 } = require('./lib/rng');
const { M } = X;
const D = X.loadFund('soxl'); const bars = D.bars, n = bars.length;
const g1 = SF.gridF1(); const iK0 = g1.findIndex(c => c.buyAtr === 2 && c.sellAtr === 0.5 && c.M === 0.5 && c.atrWindow === 14 && c.baseline === 50 && c.atrMethod === 'simple' && c.buyFactorMode === 'ratio' && c.fillOrder === 'nearest');
const out = { F1size: g1.length, indexOfK0: iK0 };
const t0 = Date.now();
function pct(arr, i) { return S.percentileRank(arr, arr[i]); }
function surfaceOn(bs, label, keep, checkEvery) {
  const rho = M.assetReturns(bs); const res = []; const ds = keep ? [] : null; const rs = keep ? [] : null;
  for (let i = 0; i < g1.length; i++) { const r = SF.evalConfig(bs, g1[i], rho, { keep, check: checkEvery ? (i % checkEvery === 0) : false }); if (keep) { ds.push(r.d); rs.push(r.r); delete r.d; delete r.r; } res.push(r); }
  X.logRun({ script: 'exp_surface.js', label: 'surface F1 on ' + label, dataSha256: D.sha256, nConfigs: g1.length, outputSha256: X.sha(JSON.stringify(res.map(r => [r.final, r.aeg, r.sharpe]))), K0final: res[iK0].final, hypotheses: ['E1', 'E2', 'E3', 'E4', 'E5'] });
  return { res, ds, rs };
}
// ---- S0 surface, full checks
const s0 = surfaceOn(bars, 'S0', true, 1);
const aegArr = s0.res.map(r => r.aeg), shArr = s0.res.map(r => r.sharpe), finArr = s0.res.map(r => r.final);
out.S0 = { K0: s0.res[iK0], percentile: { sharpe: pct(shArr, iK0), aeg: pct(aegArr, iK0), final: pct(finArr, iK0) }, aegQuantiles: S.quantiles(aegArr, [0, 0.05, 0.25, 0.5, 0.75, 0.95, 1]), sharpeQuantiles: S.quantiles(shArr, [0, 0.05, 0.25, 0.5, 0.75, 0.95, 1]), finalQuantiles: S.quantiles(finArr, [0, 0.05, 0.25, 0.5, 0.75, 0.95, 1]), shareAegPositive: aegArr.filter(a => a > 0).length / aegArr.length, shareFinalAboveCapital: finArr.filter(f => f > 100).length / finArr.length, shareFinalAboveBH: finArr.filter(f => f > 4691.05).length / finArr.length };
out.A6 = { configs: g1.length, minFirstFillBarMinusW: Math.min(...s0.res.map(r => r.firstFill === null ? 1e9 : r.firstFill - r.wlen)), fillsOnBarsLEw: s0.res.filter(r => r.firstFill !== null && r.firstFill <= r.wlen).length };
// ---- E2: reality check / Romano-Wolf on F1
const rng = mulberry32(X.SEED0 + 10);
out.E2 = SF.realityCheck(s0.ds, 2000, 20, rng, true);
const tS = out.E2.tStats; delete out.E2.tStats;
out.E2.bestConfig = g1[out.E2.bestK]; out.E2.bestFinal = s0.res[out.E2.bestK].final; out.E2.bestAegAnnual = s0.res[out.E2.bestK].aeg; out.E2.K0t = tS[iK0]; out.E2.shareOfConfigsWithPositiveT = tS.filter(t => t > 0).length / tS.length; out.E2.maxT = Math.max(...tS); out.E2.minT = Math.min(...tS);
console.log('E2 F1', JSON.stringify(out.E2));
// ---- E3: DSR for best-Sharpe and for K0
{
  const srD = s0.res.map(r => r.meanDaily / r.sdDaily); const varSR = S.variance(srD);
  const bi = srD.indexOf(Math.max(...srD)); const rb = s0.rs[bi], rk = s0.rs[iK0];
  const skb = S.skewKurt(rb), skk = S.skewKurt(rk);
  out.E3 = { N: g1.length, srAnnualBest: s0.res[bi].sharpe, srAnnualK0: s0.res[iK0].sharpe, bestConfig: g1[bi], varSRacrossTrials: varSR,
    best: SF.deflatedSharpe(srD[bi], n, skb.skew, skb.kurt, varSR, g1.length), K0_N2916: SF.deflatedSharpe(srD[iK0], n, skk.skew, skk.kurt, varSR, g1.length), K0_N1: SF.deflatedSharpe(srD[iK0], n, skk.skew, skk.kurt, varSR, 1), best_N1: SF.deflatedSharpe(srD[bi], n, skb.skew, skb.kurt, varSR, 1) };
  console.log('E3', JSON.stringify(out.E3));
}
// free memory
s0.ds.length = 0; s0.rs.length = 0;
// ---- E4: sub-periods (fresh runs). P1 = dates <= 2016-12-15, P2 = >= 2016-12-16
const cut = bars.findIndex(b => b.date === '2016-12-16'); out.E4 = { cut, P1bars: cut, P2bars: n - cut };
const p1 = surfaceOn(bars.slice(0, cut), 'P1', false, 40), p2 = surfaceOn(bars.slice(cut), 'P2', false, 40);
const a1 = p1.res.map(r => r.aeg), a2 = p2.res.map(r => r.aeg);
out.E4.K0 = { aegP1: a1[iK0], aegP2: a2[iK0], finalP1: p1.res[iK0].final, finalP2: p2.res[iK0].final, sameSign: Math.sign(a1[iK0]) === Math.sign(a2[iK0]) };
out.E4.spearmanAEG = S.spearman(a1, a2); out.E4.spearmanSharpe = S.spearman(p1.res.map(r => r.sharpe), p2.res.map(r => r.sharpe)); out.E4.spearmanFinalRatio = S.spearman(p1.res.map(r => r.final), p2.res.map(r => r.final));
out.E4.P1 = { aegQ: S.quantiles(a1, [0.05, 0.5, 0.95]), shareAegPositive: a1.filter(a => a > 0).length / a1.length, K0pct: pct(a1, iK0) }; out.E4.P2 = { aegQ: S.quantiles(a2, [0.05, 0.5, 0.95]), shareAegPositive: a2.filter(a => a > 0).length / a2.length, K0pct: pct(a2, iK0) };
// K0 / M4 AEG per period (named configs)
out.E4.M4 = {};
for (const k of X.M4) { const f = (bs) => { const rho = M.assetReturns(bs); return SF.evalConfig(bs, X.K[k], rho, { check: true }); }; out.E4.M4[k] = { P1: f(bars.slice(0, cut)).aeg, P2: f(bars.slice(cut)).aeg }; }
console.log('E4', JSON.stringify(out.E4));
// ---- E5 / B4: other funds
out.E5 = {}; out.B4 = {};
const pctSoxl = out.S0.percentile.aeg;
for (const f of ['soxx', 'qqq', 'tqqq']) {
  const F = X.loadFund(f); const sf = surfaceOn(F.bars, f.toUpperCase(), false, 40);
  const ar = sf.res.map(r => r.aeg); const rho = M.assetReturns(F.bars);
  const k0 = SF.evalConfig(F.bars, X.K.K0, rho, { check: true });
  out.E5[f] = { bars: F.bars.length, K0aeg: ar[iK0], K0pctAEG: pct(ar, iK0), K0pctSharpe: pct(sf.res.map(r => r.sharpe), iK0), shareAegPositive: ar.filter(a => a > 0).length / ar.length, aegQ: S.quantiles(ar, [0.05, 0.5, 0.95]), K0final: sf.res[iK0].final, bhFinal: 100 * F.bars[F.bars.length - 1].close / F.bars[0].open, K0w: sf.res[iK0].w, soxlMinusOtherPct: pctSoxl - pct(ar, iK0) };
  const mk = {}; for (const k of X.M4) { const r = SF.evalConfig(F.bars, X.K[k], rho, { check: true }); mk[k] = { final: r.final, aeg: r.aeg, w: r.w, maxDD: r.maxDD }; } out.E5[f].M4 = mk;
  out.B4[f] = { aegK0: ar[iK0], aegSoxlK0: out.S0.K0.aeg, sameSign: Math.sign(ar[iK0]) === Math.sign(out.S0.K0.aeg) };
}
console.log('E5', JSON.stringify(out.E5));
// ---- F2 pass: RC on the 11,664-config family (streaming; B = 1000)
{
  const rho = M.assetReturns(bars); const g2 = SF.gridF2(); const B = 1000;
  const rng2 = mulberry32(X.SEED0 + 11); const idx = SF.genIdx(n, 20, B, rng2);
  let T = -Infinity, V = -Infinity, bestK = -1, bestAeg = 0, posT = 0; const maxT = new Float64Array(B).fill(-Infinity), maxV = new Float64Array(B).fill(-Infinity);
  const finals = [];
  for (let k = 0; k < g2.length; k++) {
    const r = SF.evalConfig(bars, g2[k], rho, { keep: true, check: false }); const d = r.d; const m = S.mean(d); const bm = SF.bootMeans(d, idx, n, B); const s = S.sd(bm) || 1e-300; const tk = m / s; if (tk > 0) posT++;
    if (tk > T) { T = tk; bestK = k; bestAeg = 252 * m; } const vk = Math.sqrt(n) * m; if (vk > V) V = vk;
    for (let q = 0; q < B; q++) { const c = bm[q] - m; const ts = c / s; if (ts > maxT[q]) maxT[q] = ts; const vs = Math.sqrt(n) * c; if (vs > maxV[q]) maxV[q] = vs; }
    finals.push(r.final);
  }
  let geT = 0, geV = 0; for (let q = 0; q < B; q++) { if (maxT[q] >= T) geT++; if (maxV[q] >= V) geV++; }
  out.E2_F2 = { K: g2.length, B, bestConfig: g2[bestK], bestT: T, bestAegAnnual: bestAeg, pRC_studentised: (1 + geT) / (B + 1), pRC_white: (1 + geV) / (B + 1), shareConfigsPositiveT: posT / g2.length, finalQuantiles: S.quantiles(finals, [0, 0.05, 0.25, 0.5, 0.75, 0.95, 1]), shareFinalAbove100: finals.filter(f => f > 100).length / finals.length };
  X.logRun({ script: 'exp_surface.js', label: 'surface F2 (11664) RC on S0', dataSha256: D.sha256, nConfigs: g2.length, result: out.E2_F2, hypotheses: ['E2'] });
  console.log('E2 F2', JSON.stringify(out.E2_F2));
}
out.invariantChecks = X.stats; out.seconds = (Date.now() - t0) / 1000;
const w = X.writeResult('surface', out); console.log('surface written', w.sha, JSON.stringify(X.stats), 'seconds', out.seconds);
console.log('E1 percentiles', JSON.stringify(out.S0.percentile), 'A6', JSON.stringify(out.A6));
