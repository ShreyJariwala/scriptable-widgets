'use strict';
// H1-H4: data-quality scenarios S1, S2, S3, S4, S6 with M4 (+ BH). Scenario definitions are in HYPOTHESES.md section 1.
const fs = require('fs');
const path = require('path');
const X = require('./lib/exp');
const S = require('./lib/stats');
const { readCsv, num } = require('./lib/csv');
const { mulberry32 } = require('./lib/rng');
const { M } = X;
const D = X.loadFund('soxl'); const bars = D.bars, n = bars.length;
const flagged = JSON.parse(fs.readFileSync(path.join(X.ROOT, 'deliverables', 'flagged_bars.json'), 'utf8'));
const files = fs.readdirSync(path.join(X.DATA, 'soxl_sources'));
const yc = readCsv(path.join(X.DATA, 'soxl_sources', files.find(f => f.startsWith('yahoo_soxl_daily'))));
const yMap = new Map(yc.rows.map(r => [r[0], { open: +r[1], high: +r[2], low: +r[3], close: +r[4] }]));
const nc = readCsv(path.join(X.DATA, 'soxl_sources', files.find(f => f.startsWith('nasdaq'))));
const nMap = new Map(nc.rows.map(r => { const [m, d, y] = r[0].split('/'); return [`${y}-${m}-${d}`, { close: num(r[1]), open: num(r[3]), high: num(r[4]), low: num(r[5]) }]; }));
const out = { scenarios: {} };
function evalSet(label, bs, extra) {
  const rho = M.assetReturns(bs), row = {};
  const bh = M.equityStats(M.equityFromReturns(rho, 100), 100); row.BH = { final: bh.final };
  for (const k of X.M4) {
    const r = X.run(bs, X.K[k]); const rCE = M.ceReturns(rho, r.st.w);
    row[k] = { final: r.st.final, aeg: M.aeg(M.dSeries(r.st.r, rCE)), maxDD: r.st.maxDD, fills: r.st.fills, w: r.st.w };
    X.logRun({ script: 'exp_data.js', label: `data ${label} ${k}`, config: X.K[k], dataSha256: D.sha256, final: r.st.final, hypotheses: ['H1-H4'] });
  }
  return Object.assign(row, extra || {});
}
const base = evalSet('S0', bars); out.scenarios.S0 = base;
// S1: replace the 13 rule-A bars where the file uses Nasdaq by Yahoo values
{
  const bs = bars.map(b => ({ ...b })); let replaced = 0;
  for (const d of flagged.A) { const i = bs.findIndex(b => b.date === d); const y = yMap.get(d), nb = nMap.get(d); if (!y) continue; const eqN = ['open', 'high', 'low', 'close'].every(f => Math.abs(bs[i][f] / nb[f] - 1) < 1e-9); if (eqN) { for (const f of ['open', 'high', 'low', 'close']) bs[i][f] = y[f]; replaced++; } }
  out.scenarios.S1 = evalSet('S1', bs, { replaced });
}
// S2: from 2016-12-16, S4: to 2025-12-31
out.scenarios.S2 = evalSet('S2', bars.filter(b => b.date >= '2016-12-16'));
out.scenarios.S4 = evalSet('S4', bars.filter(b => b.date <= '2025-12-31'));
// S6: delete the 28 union flagged bars
{ const del = new Set(flagged.union); out.scenarios.S6 = evalSet('S6', bars.filter(b => !del.has(b.date)), { deleted: del.size }); }
// S3: perturb Yahoo-only bars (dates < 2016-12-16) with observed Yahoo-minus-Nasdaq relative differences (per field), 200 reps
{
  const diffs = { open: [], high: [], low: [], close: [] };
  for (const [d, nb] of nMap) { const y = yMap.get(d); if (!y) continue; for (const f of Object.keys(diffs)) diffs[f].push(nb[f] / y[f] - 1); }
  const rng = mulberry32(X.SEED0 + 50); const reps = 200; const ratios = {}; for (const k of X.M4) ratios[k] = []; const bhr = [];
  for (let r = 0; r < reps; r++) {
    const bs = bars.map((b, i) => { if (b.date >= '2016-12-16') return b; const o = {}; for (const f of ['open', 'high', 'low', 'close']) { const dl = diffs[f]; o[f] = b[f] * (1 + dl[Math.floor(rng() * dl.length)]); } o.high = Math.max(o.high, o.open, o.close); o.low = Math.min(o.low, o.open, o.close); return { date: b.date, open: o.open, high: o.high, low: o.low, close: o.close, shareScale: b.shareScale, volume: b.volume }; });
    const rho = M.assetReturns(bs);
    for (const k of X.M4) { const rr = X.run(bs, X.K[k], { check: r % 20 === 0 }); ratios[k].push(rr.st.final / base[k].final); }
    bhr.push(M.equityFromReturns(rho, 100)[n - 1] / base.BH.final);
  }
  out.scenarios.S3 = { reps, ratioQ: {} };
  for (const k of X.M4) out.scenarios.S3.ratioQ[k] = S.quantiles(ratios[k], [0, 0.025, 0.5, 0.975, 1]); out.scenarios.S3.ratioQ.BH = S.quantiles(bhr, [0, 0.025, 0.5, 0.975, 1]);
  X.logRun({ script: 'exp_data.js', label: 'data S3 200 reps', dataSha256: D.sha256, result: out.scenarios.S3, hypotheses: ['H3'] });
}
// summary ratios
out.summary = {};
for (const s of ['S1', 'S2', 'S4', 'S6']) { out.summary[s] = {}; for (const k of [...X.M4, 'BH']) out.summary[s][k] = out.scenarios[s][k].final / (s === 'S2' || s === 'S4' ? 1 : base[k].final); }
out.invariantChecks = X.stats;
const wr = X.writeResult('data', out); console.log('data written', wr.sha, JSON.stringify(X.stats));
for (const s of ['S0', 'S1', 'S2', 'S4', 'S6']) { const r = out.scenarios[s]; console.log(s, X.M4.map(k => `${k} final ${r[k].final.toFixed(1)} AEG ${(r[k].aeg * 100).toFixed(2)}`).join(' | '), 'BH', r.BH.final.toFixed(0)); }
console.log('S1 replaced', out.scenarios.S1.replaced, 'S6 deleted', out.scenarios.S6.deleted);
console.log('S1 ratios', X.M4.map(k => (out.scenarios.S1[k].final / base[k].final).toFixed(5)).join(' '), 'S6 ratios', X.M4.map(k => (out.scenarios.S6[k].final / base[k].final).toFixed(4)).join(' '));
console.log('S3 ratio 2.5/50/97.5', JSON.stringify(out.scenarios.S3.ratioQ));
