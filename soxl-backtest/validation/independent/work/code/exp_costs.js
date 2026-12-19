'use strict';
// Dimension D: slippage (per side, strategy only), fixed costs per fill, capital, turnover. Controls are frictionless.
const X = require('./lib/exp');
const S = require('./lib/stats');
const { M } = X;
const D = X.loadFund('soxl'); const bars = D.bars, n = bars.length;
const rho = M.assetReturns(bars);
const out = { slippage: {}, breakEven: {}, fixedCost: {}, capital: {} };
function finalAt(cfg) { return X.run(bars, cfg, { check: false }); }
for (const k of X.M4) {
  const cfg0 = X.K[k], base = X.run(bars, cfg0), cap = X.capitalOf(cfg0), bl = X.baselineOf(cfg0);
  const c = X.ctl(bars, base.st, cap, bl);
  const ctrlFinal = { CEw: c.ce.final, BHb: c.bhb.final, BH: c.bh.final, CASH: cap };
  const rCE0 = c.rCE;
  out.slippage[k] = {};
  for (const bps of [0, 5, 10, 25, 50, 100, 250]) {
    const cfg = Object.assign({}, cfg0, { slippageBps: bps }); const r = X.run(bars, cfg);
    out.slippage[k]['bps' + bps] = { final: r.st.final, aeg: M.aeg(M.dSeries(r.st.r, rCE0)), fills: r.st.fills, turnover: r.st.turnover, maxDD: r.st.maxDD };
    X.logRun({ script: 'exp_costs.js', label: `slippage ${k} ${bps}bps`, config: cfg, dataSha256: D.sha256, final: r.st.final, hypotheses: ['D1'] });
  }
  out.breakEven[k] = { controlFinals: ctrlFinal };
  for (const cn of Object.keys(ctrlFinal)) {
    const g = s => finalAt(Object.assign({}, cfg0, { slippageBps: s })).st.final - ctrlFinal[cn];
    const g0 = g(0), g1k = g(1000); let be;
    if (g0 <= 0) be = 'strategy already at or below control at 0 bps'; else if (g1k > 0) be = '>1000 bps'; else be = S.bisect(g, 0, 1000, 40);
    out.breakEven[k][cn] = { gap0: g0, breakEvenBpsPerSide: be };
  }
  // fixed cost per fill ($), capital 100
  out.fixedCost[k] = {};
  for (const fc of [0, 0.01, 0.05, 0.10, 0.50, 1.00]) {
    const cfg = Object.assign({}, cfg0, { x: { fixedCost: fc } }); const r = X.run(bars, cfg);
    out.fixedCost[k]['c' + fc] = { final: r.st.final, ratio: r.st.final / base.st.final, aeg: M.aeg(M.dSeries(r.st.r, rCE0)) };
    X.logRun({ script: 'exp_costs.js', label: `fixedCost ${k} $${fc}`, config: cfg, dataSha256: D.sha256, final: r.st.final, hypotheses: ['D2'] });
  }
  const gfc = f => finalAt(Object.assign({}, cfg0, { x: { fixedCost: f } })).st.final - ctrlFinal.BHb;
  { const a = gfc(0), b = gfc(10); out.fixedCost[k].breakEvenVsBHb = a <= 0 ? 'strategy at/below BHb at $0' : (b > 0 ? '>$10' : S.bisect(gfc, 0, 10, 40)); }
  { const gce = f => finalAt(Object.assign({}, cfg0, { x: { fixedCost: f } })).st.final - ctrlFinal.CEw; const a = gce(0), b = gce(10); out.fixedCost[k].breakEvenVsCEw = a <= 0 ? 'strategy at/below CEw at $0' : (b > 0 ? '>$10' : S.bisect(gce, 0, 10, 40)); }
  out.fixedCost[k].avgFillNotional = base.st.avgFill; out.fixedCost[k].fills = base.st.fills;
  out.fixedCost[k].avgFillAsShareOfCapital = base.st.avgFill / cap;
}
// D3 capital scale (K0 rules, hybrid, baseline 50%); fixed cost scaled with capital
out.capital.K0 = {};
const b100 = X.run(bars, X.K.K0);
for (const cap of [100, 1000, 10000, 100000, 1000000]) {
  const cfg = { capital: cap, baseline: cap / 2 }; const r = X.run(bars, cfg);
  const fc = 0.05 * cap / 100; const rc = X.run(bars, Object.assign({}, cfg, { x: { fixedCost: fc } }));
  out.capital.K0['cap' + cap] = { finalOverCapital: r.st.final / cap, relToCap100: (r.st.final / cap) / (b100.st.final / 100) - 1, fills: r.st.fills, turnover: r.st.turnover, finalWithScaledFixedCost005: rc.st.final / cap };
  X.logRun({ script: 'exp_costs.js', label: `D3 capital ${cap}`, config: cfg, dataSha256: D.sha256, final: r.st.final, hypotheses: ['D3'] });
}
out.D4 = { K0: { turnover: b100.st.turnover, fills: b100.st.fills, buys: b100.st.buys, sells: b100.st.sells, years: n / 252, avgFillNotional: b100.st.avgFill, avgFillShareOfCapital: b100.st.avgFill / 100 } };
out.invariantChecks = X.stats;
const wr = X.writeResult('costs', out);
console.log('costs written', wr.sha, JSON.stringify(X.stats));
for (const k of X.M4) { console.log(k, 'AEG by bps', Object.entries(out.slippage[k]).map(([b, v]) => b + ':' + (v.aeg * 100).toFixed(2)).join(' '), '| final', Object.values(out.slippage[k]).map(v => v.final.toFixed(0)).join('/')); console.log('   break-even bps', JSON.stringify(Object.fromEntries(Object.entries(out.breakEven[k]).filter(([c]) => c !== 'controlFinals').map(([c, v]) => [c, typeof v.breakEvenBpsPerSide === 'number' ? +v.breakEvenBpsPerSide.toFixed(1) : v.breakEvenBpsPerSide])))); console.log('   fixed $ ratios', Object.entries(out.fixedCost[k]).filter(([c]) => c.startsWith('c')).map(([c, v]) => c + ':' + v.ratio.toFixed(3)).join(' '), 'BE vs BHb', out.fixedCost[k].breakEvenVsBHb, 'vs CEw', out.fixedCost[k].breakEvenVsCEw, 'avg fill $', out.fixedCost[k].avgFillNotional.toFixed(3)); }
console.log(JSON.stringify(out.capital), JSON.stringify(out.D4));
