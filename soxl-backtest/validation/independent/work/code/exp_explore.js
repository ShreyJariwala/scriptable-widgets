'use strict';
// EXPLORATORY (amendment A2): exposure-path-matched control, decomposition, circular-shift test, null calibration, fragility probes, IR-based DSR.
const X = require('./lib/exp');
const S = require('./lib/stats');
const W = require('./lib/worlds');
const SF = require('./lib/surface');
const { mulberry32 } = require('./lib/rng');
const { M } = X;
const D = X.loadFund('soxl'); const bars = D.bars, n = bars.length;
const out = { label: 'EXPLORATORY (amendment A2)' };
const t0 = Date.now();
// exposure series xs[t] = exposure at the START of day t (x_{t-1}); xs[0] = initial purchase share
function expoStart(res, capital) { const nn = res.days.length, xs = new Float64Array(nn); xs[0] = res.fills[0].qty * res.fills[0].price / capital; for (let t = 1; t < nn; t++) { const d = res.days[t - 1]; xs[t] = d.shares * d.close / d.equity; } return xs; }
function decompose(bs, cfg, opts = {}) {
  const r = X.run(bs, cfg, { check: opts.check }); const cap = X.capitalOf(cfg), rho = M.assetReturns(bs), xs = expoStart(r.res, cap);
  const nn = bs.length, rPC = new Float64Array(nn), rCE = M.ceReturns(rho, r.st.w);
  for (let t = 0; t < nn; t++) rPC[t] = xs[t] * rho[t];
  const fe = M.dSeries(r.st.r, rPC), ee = M.dSeries(rPC, rCE), tot = M.dSeries(r.st.r, rCE);
  return { r, rho, xs, rPC, fe, ee, tot, aegTotal: M.aeg(tot), fillEffect: M.aeg(fe), exposureEffect: M.aeg(ee), w: r.st.w };
}
// ---- X1/X2 on S0
const rng = mulberry32(X.SEED0 + 60);
out.X1 = {}; out.X2 = {};
for (const k of X.M4) {
  const dc = decompose(bars, X.K[k], { check: true });
  const tf = S.sbTest(dc.fe, 20, 5000, rng), te = S.sbTest(dc.ee, 20, 5000, rng);
  out.X1[k] = { aegTotal: dc.aegTotal, fillEffect: 252 * tf.mean, fillCI95: [252 * tf.ci[0], 252 * tf.ci[1]], fillPpos: tf.pPos, exposureEffect: 252 * te.mean, exposureCI95: [252 * te.ci[0], 252 * te.ci[1]], exposureEffectPneg: te.pNeg, xMean: S.mean(dc.xs), xSd: S.sd(dc.xs), jensenApprox: -0.5 * S.variance(dc.xs) * S.variance(dc.rho) * 252 };
  // circular shift test of exposure timing
  const G = (shift) => { let s = 0; for (let t = 0; t < n; t++) s += Math.log1p(dc.xs[(t + shift) % n] * dc.rho[t]); return s; };
  const Ga = G(0), Gs = []; for (let b = 0; b < 500; b++) Gs.push(G(100 + Math.floor(rng() * (n - 200))));
  out.X2[k] = { annualGrowthActualExposurePath: 252 / n * Ga, shiftMean: 252 / n * S.mean(Gs), shiftSd: 252 / n * S.sd(Gs), p_actualNotAboveShifts: (1 + Gs.filter(g => g >= Ga).length) / 501 };
}
// ---- X3: fill effect vs trade-through margin (K0 and K3)
out.X3 = {};
for (const k of ['K0', 'K3']) { out.X3[k] = {}; for (const m of [0, 0.005, 0.01, 0.02]) { const cfg = Object.assign({}, X.K[k], m ? { x: { touchMargin: m } } : {}); const dc = decompose(bars, cfg, {}); out.X3[k]['m' + m] = { fillEffect: dc.fillEffect, exposureEffect: dc.exposureEffect, aegTotal: dc.aegTotal, final: dc.r.st.final, fills: dc.r.st.fills }; } }
// ---- X4 null calibration on regenerated worlds (same seeds as exp_worlds.js)
const T = W.templates(bars); out.X4 = {};
const worldDefs = [['WR', 'R', 20, 500, 0], ['WD0b20', 'D0', 20, 300, 2], ['WD1b20', 'D1', 20, 300, 4], ['WMR', 'MR', 20, 200, 5]];
for (const [name, kind, b, P, widx] of worldDefs) {
  const rg = mulberry32(X.SEED0 + 100 + widx); const acc = {}; for (const k of X.M4) acc[k] = { aeg: [], fe: [], ee: [] };
  for (let p = 0; p < P; p++) { const path = W.makePath(bars, T, kind, b, rg); for (const k of X.M4) { const dc = decompose(path, Object.assign({}, X.K[k], { rounding: 'fractional' }), { check: p % 25 === 0 }); acc[k].aeg.push(dc.aegTotal); acc[k].fe.push(dc.fillEffect); acc[k].ee.push(dc.exposureEffect); } }
  out.X4[name] = {};
  for (const k of X.M4) { const f = a => { const m = S.mean(a), se = S.sd(a) / Math.sqrt(a.length); return { mean: m, ci95: [m - 1.96 * se, m + 1.96 * se], q: S.quantiles(a, [0.05, 0.5, 0.95]) }; }; out.X4[name][k] = { aeg: f(acc[k].aeg), fillEffect: f(acc[k].fe), exposureEffect: f(acc[k].ee), realAEGpercentile: S.percentileRank(acc[k].aeg, out.X1[k].aegTotal), realFillPercentile: S.percentileRank(acc[k].fe, out.X1[k].fillEffect), realExposurePercentile: S.percentileRank(acc[k].ee, out.X1[k].exposureEffect) }; }
  console.log('X4', name, 'K0 aeg mean', (out.X4[name].K0.aeg.mean * 100).toFixed(2), 'fill', (out.X4[name].K0.fillEffect.mean * 100).toFixed(2), 'expo', (out.X4[name].K0.exposureEffect.mean * 100).toFixed(2), '| real pct aeg', out.X4[name].K0.realAEGpercentile.toFixed(1), 'fill', out.X4[name].K0.realFillPercentile.toFixed(1), 'expo', out.X4[name].K0.realExposurePercentile.toFixed(1));
}
// ---- rolling-window decomposition (H = 756)
{
  const H = 756, rows = []; for (let s = 0; s + H <= n; s += 21) { const bs = bars.slice(s, s + H); rows.push(decompose(bs, X.K.K0, {})); }
  out.rolling756K0 = { windows: rows.length, meanAEG: S.mean(rows.map(r => r.aegTotal)), meanFill: S.mean(rows.map(r => r.fillEffect)), meanExposure: S.mean(rows.map(r => r.exposureEffect)), shareFillPositive: rows.filter(r => r.fillEffect > 0).length / rows.length };
}
// ---- X5 fragility probes
out.X5 = {};
for (const [k, base, deltas] of [['K0', 50, [-2, -1, 0, 1, 2]], ['K2', 50, [-2, -1, 0, 1, 2]], ['K3', 70, [-2, -1, 0, 1, 2]]]) { out.X5[k] = {}; for (const dl of deltas) { const cfg = Object.assign({}, X.K[k], { baseline: base + dl }); const r = X.run(bars, cfg, { check: false }); out.X5[k]['baseline' + (base + dl)] = r.st.final; } for (const c of [99, 101]) { const cfg = Object.assign({}, X.K[k], { capital: c }); const r = X.run(bars, cfg, { check: false }); out.X5[k]['capital' + c] = r.st.final / c * 100; } }
// ---- X6 IR over surface and DSR on IR
{
  const g1 = SF.gridF1(), rho = M.assetReturns(bars); const irs = [], means = [], ds = {};
  for (let i = 0; i < g1.length; i++) { const r = SF.evalConfig(bars, g1[i], rho, { keep: true }); const m = S.mean(r.d), s = S.sd(r.d); irs.push(m / s); means.push(r.aeg); if (i === 0 || m / s > Math.max(...irs.slice(0, -1))) ds.best = { i, d: r.d }; }
  const bi = irs.indexOf(Math.max(...irs)); const sk = S.skewKurt(ds.best.d); const v = S.variance(irs);
  out.X6 = { N: g1.length, bestIR_annual: irs[bi] * Math.sqrt(252), meanIR_annual: S.mean(irs) * Math.sqrt(252), shareIRpositive: irs.filter(x => x > 0).length / irs.length, dsr: SF.deflatedSharpe(irs[bi], n, sk.skew, sk.kurt, v, g1.length), bestConfig: g1[bi] };
}
out.invariantChecks = X.stats; out.seconds = (Date.now() - t0) / 1000;
const w = X.writeResult('explore', out); console.log('explore written', w.sha, 'seconds', out.seconds);
X.logRun({ script: 'exp_explore.js', label: 'EXPLORATORY X1-X6', dataSha256: D.sha256, outputSha256: w.sha, hypotheses: ['exploratory'] });
for (const k of X.M4) console.log(k, 'AEG', (out.X1[k].aegTotal * 100).toFixed(2), '= fill', (out.X1[k].fillEffect * 100).toFixed(2), JSON.stringify(out.X1[k].fillCI95.map(v => +(v * 100).toFixed(2))), 'p+', out.X1[k].fillPpos.toFixed(3), '+ exposure', (out.X1[k].exposureEffect * 100).toFixed(2), JSON.stringify(out.X1[k].exposureCI95.map(v => +(v * 100).toFixed(2))), '| shift test p', out.X2[k].p_actualNotAboveShifts.toFixed(3), 'jensen', (out.X1[k].jensenApprox * 100).toFixed(2));
console.log('X3', JSON.stringify(out.X3)); console.log('roll', JSON.stringify(out.rolling756K0)); console.log('X5', JSON.stringify(out.X5)); console.log('X6', JSON.stringify(out.X6));
