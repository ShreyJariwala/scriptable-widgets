'use strict';
// Dimension C (execution stress) on M4, S0, plus cash-cap diagnostic.
const X = require('./lib/exp');
const S = require('./lib/stats');
const { mulberry32 } = require('./lib/rng');
const { M } = X;
const D = X.loadFund('soxl'); const bars = D.bars, n = bars.length;
const out = { perConfig: {}, C7: {} };
const rho = M.assetReturns(bars);
for (const k of X.M4) {
  const cfg0 = X.K[k], base = X.run(bars, cfg0); const w0 = base.st.w; const rCE0 = M.ceReturns(rho, w0);
  const row = { base: { final: base.st.final, aeg: M.aeg(M.dSeries(base.st.r, rCE0)), fills: base.st.fills, w: w0 } };
  const mk = (extra) => { const cfg = Object.assign({}, cfg0, { x: extra }); const r = X.run(bars, cfg); X.logRun({ script: 'exp_exec.js', label: `exec ${k} ${JSON.stringify(extra)}`, config: Object.assign({}, cfg0, { x: Object.assign({}, extra, { rng: undefined }) }), dataSha256: D.sha256, final: r.st.final, hypotheses: ['C1-C6'] }); return { final: r.st.final, ratio: r.st.final / base.st.final, aeg: M.aeg(M.dSeries(r.st.r, rCE0)), fills: r.st.fills, w: r.st.w, maxDD: r.st.maxDD }; };
  row.C1 = {}; for (const m of [0.0025, 0.005, 0.01, 0.02]) row.C1['m' + m] = mk({ touchMargin: m });
  row.C2 = mk({ delay: 1 });
  row.C3 = {};
  for (const p of [0.75, 0.5]) {
    const ratios = [], aegs = [];
    for (let s = 0; s < 200; s++) { const rng = mulberry32(X.SEED0 + 3000 + s); const cfg = Object.assign({}, cfg0, { x: { fillProb: p, rng } }); const r = X.run(bars, cfg, { check: s < 20 }); ratios.push(r.st.final / base.st.final); aegs.push(M.aeg(M.dSeries(r.st.r, rCE0))); }
    const mu = S.mean(ratios), se = S.sd(ratios) / Math.sqrt(ratios.length);
    row.C3['p' + p] = { meanRatio: mu, ci95: [mu - 1.96 * se, mu + 1.96 * se], medianRatio: S.quantile(ratios, 0.5), meanAEG: S.mean(aegs), sdRatio: S.sd(ratios) };
    X.logRun({ script: 'exp_exec.js', label: `exec ${k} fillProb ${p} x200 seeds`, dataSha256: D.sha256, result: row.C3['p' + p], hypotheses: ['C3'] });
  }
  row.C4 = {}; for (const f of [0.75, 0.5, 0.25]) row.C4['f' + f] = mk({ fillFraction: f });
  row.C5 = mk({ noGapImprove: true });
  row.C6 = {}; for (const fo of ['nearest', 'buyFirst', 'sellFirst']) { const cfg = Object.assign({}, cfg0, { fillOrder: fo }); const r = X.run(bars, cfg); row.C6[fo] = r.st.final; X.logRun({ script: 'exp_exec.js', label: `exec ${k} fillOrder ${fo}`, config: cfg, dataSha256: D.sha256, final: r.st.final, hypotheses: ['C6'] }); }
  const fv = Object.values(row.C6); row.C6.spreadOverMean = (Math.max(...fv) - Math.min(...fv)) / S.mean(fv);
  row.C6requote = mk({ requote: true });
  // diagnostics: bars where both limits are touched (needs plan): count days with both a buy and a sell fill under base
  const byBar = new Map(); for (const f of base.res.fills) { if (f.side === 'init') continue; byBar.set(f.i, (byBar.get(f.i) || 0) + 1); }
  row.bothSidesDays = [...byBar.values()].filter(v => v === 2).length; row.fillDays = byBar.size;
  // cash-cap binding diagnostic: buys whose cost equals the cash available (within 1e-9) -> cap binds
  let capBind = 0, buys = 0; { const byB = new Map(); for (const f of base.res.fills) { if (!byB.has(f.i)) byB.set(f.i, []); byB.get(f.i).push(f); } for (let i = 1; i < n; i++) { const fs = byB.get(i); if (!fs) continue; let o = base.res.days[i - 1].ocr; for (const f of fs) { if (f.side === 'buy') { buys++; if (f.qty * f.price >= o * (1 - 1e-9)) capBind++; o -= f.qty * f.price; } else if (f.side === 'sell') o += f.qty * f.price - f.income; } } }
  row.cashCapBindingBuys = capBind; row.buys = buys;
  out.perConfig[k] = row;
}
// C7 whole vs hybrid across capital (K0 and K3 rules, baseline a fixed share of capital)
for (const [k, share] of [['K0', 0.5], ['K3', 0.7]]) {
  out.C7[k] = {};
  for (const cap of [100, 1000, 10000, 100000]) {
    const cfgH = Object.assign({}, X.K[k], { capital: cap, baseline: cap * share }), cfgW = Object.assign({}, cfgH, { rounding: 'whole' }), cfgF = Object.assign({}, cfgH, { rounding: 'fractional' });
    const h = X.run(bars, cfgH), w = X.run(bars, cfgW), f = X.run(bars, cfgF);
    let zeroDays = 0; for (const d of w.res.days) if (d.shares === 0) zeroDays++;
    const firstTrade = w.res.fills.find(x => x.side !== 'init');
    out.C7[k]['cap' + cap] = { hybridFinal: h.st.final, fractionalFinal: f.st.final, wholeFinal: w.st.final, wholeVsHybrid: w.st.final / h.st.final - 1, hybridVsFractional: h.st.final / f.st.final - 1, wholeFills: w.st.fills, hybridFills: h.st.fills, wholeZeroShareDayFraction: zeroDays / n, wholeInitQty: w.res.fills[0].qty, wholeFirstTradeBar: firstTrade ? firstTrade.i : null, wholeMaxDD: w.st.maxDD };
    for (const [nm, cfg, r] of [['hybrid', cfgH, h], ['whole', cfgW, w], ['fractional', cfgF, f]]) X.logRun({ script: 'exp_exec.js', label: `C7 ${k} cap ${cap} ${nm}`, config: cfg, dataSha256: D.sha256, final: r.st.final, hypotheses: ['C7', 'D3'] });
  }
}
out.invariantChecks = X.stats;
const wr = X.writeResult('exec', out);
console.log('exec written', wr.sha, JSON.stringify(X.stats));
for (const k of X.M4) { const r = out.perConfig[k]; console.log(k, 'base', r.base.final.toFixed(1), 'AEG', (r.base.aeg * 100).toFixed(2), 'margin ratios', Object.values(r.C1).map(v => v.ratio.toFixed(3)).join('/'), 'AEG', Object.values(r.C1).map(v => (v.aeg * 100).toFixed(2)).join('/'), '| delay', r.C2.ratio.toFixed(3), '| p.5', r.C3['p0.5'].meanRatio.toFixed(3), '| f.5', r.C4['f0.5'].ratio.toFixed(3), '| noGap', r.C5.ratio.toFixed(3), 'dAEG', ((r.C5.aeg - r.base.aeg) * 100).toFixed(2), '| order spread', (r.C6.spreadOverMean * 100).toFixed(2) + '%', 'requote', r.C6requote.ratio.toFixed(3), '| bothDays', r.bothSidesDays, '/', r.fillDays, 'capBind', r.cashCapBindingBuys, '/', r.buys); }
console.log(JSON.stringify(out.C7, null, 0));
