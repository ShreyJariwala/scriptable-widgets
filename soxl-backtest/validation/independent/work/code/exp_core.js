'use strict';
// Phase 3: core results on S0 (the given SOXL file): stakes table, controls, AEG inference (G2), attribution (F1, F2, F4, F5, F6), tails (G6), regimes (G7), A5, A6, A8.
const X = require('./lib/exp');
const S = require('./lib/stats');
const { mulberry32 } = require('./lib/rng');
const { E, M } = X;
const D = X.loadFund('soxl'); const bars = D.bars, n = bars.length;
const out = { data: { sha256: D.sha256, n, first: bars[0].date, last: bars[n - 1].date }, runs: {}, controls: {}, aeg: {}, attribution: {}, tails: {}, regimes: {}, mechanics: {} };
const t0 = Date.now();
const all = ['K0', 'K1', 'K2', 'K3', 'K4', 'K5', 'K6', 'K7'];
const R = {};
for (const k of all) { const cfg = X.K[k]; const r = X.run(bars, cfg); R[k] = r; out.runs[k] = { cfg, st: X.strip(r.st) }; X.logRun({ script: 'exp_core.js', label: 'core ' + k, config: cfg, dataSha256: D.sha256, outputSha256: X.sha(JSON.stringify(r.res.fills) + r.res.days[n - 1].equity), final: r.st.final, hypotheses: ['F7', 'G2'] }); }
// F8 factorial
out.f8 = {};
for (const bl of [50, 70]) for (const bm of ['fixed', 'scaled']) for (const iw of ['always', 'nearHigh']) {
  const cfg = { baseline: bl, baselineMode: bm, incomeWhen: iw, incomeHighTol: 0.05 }; const r = X.run(bars, cfg); const c = X.ctl(bars, r.st, 100, bl);
  const d = M.dSeries(r.st.r, c.rCE);
  out.f8[`b${bl}-${bm}-${iw}`] = { final: r.st.final, w: r.st.w, maxDD: r.st.maxDD, aeg: M.aeg(d), fills: r.st.fills };
  X.logRun({ script: 'exp_core.js', label: 'F8 ' + JSON.stringify(cfg), config: cfg, dataSha256: D.sha256, final: r.st.final, hypotheses: ['F8'] });
}
// Controls and AEG for M4 (+ K1, K5, K6, K7 reported without inference)
const rng = mulberry32(X.SEED0 + 1);
const dSer = {};
for (const k of all) {
  const cfg = X.K[k], r = R[k], capital = r.capital, bl = X.baselineOf(cfg);
  const c = X.ctl(bars, r.st, capital, bl);
  const d = M.dSeries(r.st.r, c.rCE); dSer[k] = d;
  out.controls[k] = { w: c.w, CEw: X.strip(c.ce), BH: X.strip(c.bh), BHb: X.strip(c.bhb), BHw: X.strip(c.bhw), CASH: { final: capital }, ratioFinalToBH: r.st.final / c.bh.final, ratioFinalToBHb: r.st.final / c.bhb.final, ratioFinalToCEw: r.st.final / c.ce.final };
  const growthK = M.growth(r.st.r), growthBH = M.growth(c.rBH), growthCE = M.growth(c.rCE);
  out.attribution[k] = { growthStrategy: growthK, growthBH, growthCEw: growthCE, totalGap: growthK - growthBH, exposureEffect: growthCE - growthBH, timingEffect: growthK - growthCE, exposureShare: Math.abs(growthCE - growthBH) / Math.abs(growthK - growthBH) };
  // trading P&L decomposition (identity for zero slippage; fixed baseline f = baseline/capital)
  const CT = bars[n - 1].close; let buyPnl = 0, sellPnl = 0;
  for (const f of r.res.fills) { if (f.side === 'buy') buyPnl += f.qty * (CT - f.price); else if (f.side === 'sell') sellPnl += f.qty * (f.price - CT); }
  const tradingPnl = r.st.final - c.bhb.final;
  out.attribution[k].trading = { tradingPnl, buyFillContribution: buyPnl, sellFillContribution: sellPnl, identityResidual: tradingPnl - (buyPnl + sellPnl), note: 'identity exact only when slippage is 0 (K1 has slippage) and baseline/capital is the initial split' };
  const tl = M.tailStats(r.st.r), tc = M.tailStats(c.rCE), tb = M.tailStats(c.rBH);
  out.tails[k] = { strategy: tl, CEw: tc, BH: tb, maxDDratioToCEw: r.st.maxDD / c.ce.maxDD, maxDDratioToBH: r.st.maxDD / c.bh.maxDD };
}
// G2: bootstrap inference on AEG for M4 at b = 20, 5, 60 (B = 10000)
for (const k of X.M4) {
  out.aeg[k] = { aegPerYear: M.aeg(dSer[k]), ess: S.ess(dSer[k]), essRatio: S.ess(dSer[k]) / n, tests: {} };
  for (const b of [20, 5, 60]) {
    const t = S.sbTest(dSer[k], b, 10000, rng);
    out.aeg[k].tests['b' + b] = { aeg: 252 * t.mean, ci95: [252 * t.ci[0], 252 * t.ci[1]], pPositive: t.pPos, pNegative: t.pNeg, seAnnual: 252 * t.seBoot };
  }
}
// F4: AEG(K2) - AEG(K0)
{ const diff = new Float64Array(n); for (let t = 0; t < n; t++) diff[t] = dSer.K2[t] - dSer.K0[t]; const t = S.sbTest(diff, 20, 10000, rng); out.attribution.F4_K2minusK0 = { diff: 252 * t.mean, ci95: [252 * t.ci[0], 252 * t.ci[1]], pTwoSidedApprox: 2 * Math.min(t.pPos, t.pNeg) };
  const diff2 = new Float64Array(n); for (let t = 0; t < n; t++) diff2[t] = dSer.K4[t] - dSer.K3[t]; const t2 = S.sbTest(diff2, 20, 10000, rng); out.attribution.F5_K4minusK3 = { aegDiff: 252 * t2.mean, ci95: [252 * t2.ci[0], 252 * t2.ci[1]], finalK4: R.K4.st.final, finalK3: R.K3.st.final, finalK4GEK3: R.K4.st.final >= R.K3.st.final }; }
// G7 regimes by trailing 252-bar SOXL return known at t-1
{
  const reg = new Array(n).fill('NA');
  for (let t = 254; t < n; t++) { const rr = bars[t - 1].close / bars[t - 1 - 252].close - 1; reg[t] = rr > 0.5 ? 'Up' : rr < -0.3 ? 'Down' : 'Mid'; }
  for (const k of X.M4) {
    out.regimes[k] = {};
    for (const g of ['Up', 'Mid', 'Down']) {
      const idx = []; for (let t = 0; t < n; t++) if (reg[t] === g) idx.push(t);
      const x = Float64Array.from(idx.map(t => dSer[k][t])); const tt = S.sbTest(x, 20, 5000, rng);
      out.regimes[k][g] = { days: idx.length, aeg: 252 * tt.mean, ci95: [252 * tt.ci[0], 252 * tt.ci[1]] };
    }
  }
}
// A5: income cliff location (+-0.01) for K0 and K2; and share of sells near the cliff
out.mechanics.A5 = {};
for (const k of ['K0', 'K2']) {
  const base = R[k].st.final; const row = { base };
  for (const th of [0.49, 0.51]) { const cfg = Object.assign({}, X.K[k], { incomeMinHealth: th }); const r = X.run(bars, cfg); row['th' + th] = r.st.final; row['rel' + th] = r.st.final / base - 1; X.logRun({ script: 'exp_core.js', label: 'A5 ' + k + ' incomeMinHealth ' + th, config: cfg, dataSha256: D.sha256, final: r.st.final, hypotheses: ['A5'] }); }
  // replay Hf of each sell
  const res = R[k].res; let near = 0, sells = 0, withIncome = 0; let ocr = 100 - res.fills[0].qty * res.fills[0].price;
  const byBar = new Map(); for (const f of res.fills) { if (!byBar.has(f.i)) byBar.set(f.i, []); byBar.get(f.i).push(f); }
  let prevOcr = ocr;
  for (let i = 1; i < n; i++) { const fs = byBar.get(i); let o = res.days[i - 1].ocr; const B = res.days[i].baselineUsed; if (fs) for (const f of fs) { if (f.side === 'buy') o -= f.qty * f.price; else if (f.side === 'sell') { const Hf = Math.min(1, o / B); sells++; if (Hf >= 0.45 && Hf < 0.55) near++; if (f.income > 0) withIncome++; o += f.qty * f.price - f.income; } } }
  row.sells = sells; row.sellsWithHfIn45to55 = near; row.shareNearCliff = near / sells; row.sellsWithIncome = withIncome; out.mechanics.A5[k] = row;
}
// A6: warm-up. first fill index per run
out.mechanics.A6 = {};
for (const k of all) { const f = R[k].res.fills.filter(x => x.side !== 'init'); const w = (X.K[k].atrWindow || 14); out.mechanics.A6[k] = { w, firstNonInitFillBar: f.length ? f[0].i : null, fillsOnBars1toW: f.filter(x => x.i <= w).length }; }
// A8: whole flag days (hybrid): N/scale >= 30
out.mechanics.A8 = {};
for (const k of ['K0', 'K5']) {
  const res = R[k].res; let wholeDays = 0, maxReal = 0; for (let i = 1; i < n; i++) { const real = res.days[i - 1].shares / bars[i].shareScale; if (real >= 30) wholeDays++; if (real > maxReal) maxReal = real; }
  out.mechanics.A8[k] = { daysWholeFlagTrue: wholeDays, daysChecked: n - 1, maxRealSharesHeld: maxReal };
}
{ // split-day continuity of adjusted shares
  const res = R.K0.res, o = {};
  for (const d of ['2015-05-20', '2021-03-02']) { const i = bars.findIndex(b => b.date === d); const fs = res.fills.filter(f => f.i === i); const delta = res.days[i].shares - res.days[i - 1].shares; const signed = fs.reduce((a, f) => a + (f.side === 'buy' ? f.qty : -f.qty), 0); o[d] = { shareScalePrev: bars[i - 1].shareScale, shareScale: bars[i].shareScale, deltaShares: delta, signedFills: signed, equalWithin1e12: Math.abs(delta - signed) < 1e-12 }; }
  out.mechanics.A8.splitDays = o;
}
{ // K7 whole mode integrality: real shares integer at every fill
  const res = R.K7.res; let bad = 0; for (const f of res.fills) { const real = f.qty / bars[f.i].shareScale; if (Math.abs(real - Math.round(real)) > 1e-6) bad++; } out.mechanics.A8.K7nonIntegerRealFills = bad; out.mechanics.A8.K7fills = res.fills.length;
}
out.invariantChecks = { runsChecked: X.stats.checked, violations: X.stats.violations };
out.seconds = (Date.now() - t0) / 1000;
const w = X.writeResult('core', out);
console.log('core written', w.path, w.sha, 'seconds', out.seconds, 'invariants', JSON.stringify(out.invariantChecks));
for (const k of all) { const s = out.runs[k].st, c = out.controls[k]; console.log(k, 'final', s.final.toFixed(2), 'CAGR', (s.cagr * 100).toFixed(2) + '%', 'maxDD', (s.maxDD * 100).toFixed(1) + '%', 'UW', (s.uwShare * 100).toFixed(0) + '%', 'spell', s.uwLongest, 'Sharpe', s.sharpe.toFixed(2), 'fills', s.fills, 'turn', s.turnover.toFixed(2), 'w', s.w.toFixed(3), '| BH', c.BH.final.toFixed(0), 'BHb', c.BHb.final.toFixed(0), 'CEw', c.CEw.final.toFixed(0), 'CEw maxDD', (c.CEw.maxDD * 100).toFixed(1), '| AEG', M.aeg(dSer[k]).toFixed(4)); }
