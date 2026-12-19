'use strict';
// Formats results/*.json into results/tables.md (no new analysis, only the Holm adjustment of the 9 registered confirmatory p-values).
const fs = require('fs'), path = require('path');
const RD = path.join(__dirname, '..', 'deliverables', 'results');
const R = n => JSON.parse(fs.readFileSync(path.join(RD, n + '.json'), 'utf8'));
const core = R('core'), exec = R('exec'), costs = R('costs'), surf = R('surface'), roll = R('rolling'), worlds = R('worlds'), plc = R('placebo'), expl = R('explore'), resEss = R('rolling_ess');
const M4 = ['K0', 'K2', 'K3', 'K4'];
const pc = (x, d = 2) => (x * 100).toFixed(d), f0 = x => x >= 1e6 ? (x / 1e6).toFixed(1) + 'M' : x.toFixed(0), f2 = x => x.toFixed(2);
const q3 = (a, f) => a.map(f).join(' / ');
const pf = p => p < 0.001 ? '<0.001' : p.toFixed(3);
let md = '';
md += '### T1. Fresh $100, S0 (2010-03-11 to 2026-12-15, 4,218 bars)\n\n| row | final $ | CAGR | max DD | days under water | longest spell (bars) | Sharpe | fills | turnover x/yr | avg exposure |\n|---|---|---|---|---|---|---|---|---|---|\n';
for (const k of ['K0', 'K2', 'K3', 'K4', 'K1', 'K5', 'K6', 'K7']) { const s = core.runs[k].st; md += `| ${k}${k === 'K5' ? ' (capital $10,000)' : ''} | ${s.final.toFixed(2)}${k === 'K5' ? ' (=' + (s.final / 100).toFixed(1) + ' x $100)' : ''} | ${pc(s.cagr, 1)}% | ${pc(s.maxDD, 1)}% | ${pc(s.uwShare, 0)}% | ${s.uwLongest} | ${s.sharpe.toFixed(2)} | ${s.fills} | ${s.turnover.toFixed(2)} | ${pc(s.w, 1)}% |\n`; }
const b = core.controls.K0.BH; md += `| BH (all in at the first open) | ${b.final.toFixed(2)} | ${pc(b.cagr, 1)}% | ${pc(b.maxDD, 1)}% | ${pc(b.uwShare, 0)}% | ${b.uwLongest} | ${b.sharpe.toFixed(2)} | 0 | 0 | 100% |\n`;
const c0 = core.controls.K0.BHb, c3 = core.controls.K3.BHb;
md += `| BHb for K0 and K2: 50% of the account held, no trading | ${c0.final.toFixed(2)} | ${pc(c0.cagr, 1)}% | ${pc(c0.maxDD, 1)}% | ${pc(c0.uwShare, 0)}% | ${c0.uwLongest} | ${c0.sharpe.toFixed(2)} | 0 | 0 | |\n`;
md += `| BHb for K3 and K4: 70% held, no trading | ${c3.final.toFixed(2)} | ${pc(c3.cagr, 1)}% | ${pc(c3.maxDD, 1)}% | ${pc(c3.uwShare, 0)}% | ${c3.uwLongest} | ${c3.sharpe.toFixed(2)} | 0 | 0 | |\n`;
for (const k of M4) { const cc = core.controls[k], c = cc.CEw; md += `| CEw matched to ${k} (w = ${pc(cc.w, 1)}%) | ${c.final.toFixed(2)} | ${pc(c.cagr, 1)}% | ${pc(c.maxDD, 1)}% | ${pc(c.uwShare, 0)}% | ${c.uwLongest} | ${c.sharpe.toFixed(2)} | daily | | ${pc(cc.w, 1)}% |\n`; }
md += '| CASH | 100.00 | 0.0% | 0.0% | 0% | 0 | n/a | 0 | 0 | 0% |\n';
md += '\n### T2. Uncertainty from 500 W-R paths (stationary bootstrap of whole real bars, mean block 20, real drift kept); 5th / 50th / 95th percentile\n\n| row | final $ | CAGR | max DD | share of paths with positive AEG | median MaxDD(K)/MaxDD(CEw) |\n|---|---|---|---|---|---|\n';
const wr = worlds.worlds.WR;
md += `| BH | ${q3(wr.BH.final, f0)} | ${q3(wr.BH.cagr, v => pc(v, 0) + '%')} | ${q3(wr.BH.maxDD, v => pc(v, 0) + '%')} | | |\n`;
for (const k of M4) { const o = wr[k]; md += `| ${k} | ${q3(o.final, f0)} | ${q3(o.cagr, v => pc(v, 1) + '%')} | ${q3(o.maxDD, v => pc(v, 0) + '%')} | ${pc(o.shareAegPositive, 0)}% | ${o.ddRatioCEmedian.toFixed(2)} |\n`; }
for (const k of M4) { const o = wr[k].CE; md += `| CEw matched to ${k} | ${q3(o.final, f0)} | ${q3(o.cagr, v => pc(v, 1) + '%')} | ${q3(o.maxDD, v => pc(v, 0) + '%')} | | |\n`; }
md += '\n### T3. Rolling fresh starts, step 21 bars (5th / 50th / 95th percentile of the final-value ratio and of max drawdown)\n\n| horizon | windows | K0 ratio | K0 max DD | K3 ratio | K3 max DD | BH ratio | K0 beats BH | K0 beats BHb | K0 beats CEw | K2 beats CEw | K3 beats CEw | K4 beats CEw |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|\n';
for (const H of ['H252', 'H756', 'H1260']) { const o = roll.horizons[H]; md += `| ${H.slice(1)} | ${o.windows} | ${q3(o.stakes.K0.ratio, f2)} | ${q3(o.stakes.K0.maxDD, v => pc(v, 0) + '%')} | ${q3(o.stakes.K3.ratio, f2)} | ${q3(o.stakes.K3.maxDD, v => pc(v, 0) + '%')} | ${q3(o.stakes.BH.ratio, f2)} | ${pc(o.K0.BH.shareBeats, 0)}% (p ${pf(o.K0.BH.pShareBelowHalf)}) | ${pc(o.K0.BHb.shareBeats, 0)}% | ${pc(o.K0.CEw.shareBeats, 0)}% | ${pc(o.K2.CEw.shareBeats, 0)}% | ${pc(o.K3.CEw.shareBeats, 0)}% | ${pc(o.K4.CEw.shareBeats, 0)}% |\n`; }
md += '\nWindow-level effective sample size (Bartlett, lags = ceil(H/21)), amendment A3:\n\n| horizon | windows | ESS ln(final ratio): BH / K0 / K2 / K3 / K4 | ESS ln(final ratio / BH): K0 / K2 / K3 / K4 | ESS of ln(K / CEw): K0 / K2 / K3 / K4 | non-overlapping windows that fit |\n|---|---|---|---|---|---|\n';
for (const H of ['H252', 'H756', 'H1260']) { const e = resEss[H], o = roll.horizons[H]; md += `| ${H.slice(1)} | ${e.windows} | ${['BH', ...M4].map(k => e.lnRatio[k].toFixed(1)).join(' / ')} | ${M4.map(k => e.lnRatioVsBH[k].toFixed(1)).join(' / ')} | ${M4.map(k => o[k].logRatioVsCEw.ess.toFixed(1)).join(' / ')} | ${o.n_independent_blocks_nonoverlapping} |\n`; }
md += '\n### T4. Slippage per side (strategy only; AEG in pp/yr vs its frictionless matched control; final $)\n\n| config | AEG at 0/10/25/50/100/250 bps | final $ at 0/10/25/50/100/250 bps | break-even bps/side vs BH | vs BHb | vs CEw |\n|---|---|---|---|---|---|\n';
const be = x => typeof x === 'number' ? x.toFixed(0) : (String(x).startsWith('strategy') ? 'already below at 0' : x);
for (const k of M4) { const s = costs.slippage[k], ks = ['bps0', 'bps10', 'bps25', 'bps50', 'bps100', 'bps250']; md += `| ${k} | ${ks.map(x => pc(s[x].aeg)).join(' / ')} | ${ks.map(x => f0(s[x].final)).join(' / ')} | ${be(costs.breakEven[k].BH.breakEvenBpsPerSide)} | ${be(costs.breakEven[k].BHb.breakEvenBpsPerSide)} | ${be(costs.breakEven[k].CEw.breakEvenBpsPerSide)} |\n`; }
md += '\n### T5. Fixed cost per fill at $100 capital (final-value ratio to zero cost)\n\n| config | $0.01 | $0.05 | $0.10 | $0.50 | $1.00 | mean fill notional | fills |\n|---|---|---|---|---|---|---|---|\n';
for (const k of M4) { const f = costs.fixedCost[k]; md += `| ${k} | ${['c0.01', 'c0.05', 'c0.1', 'c0.5', 'c1'].map(c => f[c].ratio.toPrecision(3)).join(' | ')} | $${f.avgFillNotional.toFixed(2)} | ${f.fills} |\n`; }
md += '\n### T6. Execution stress (final value relative to the spec path; AEG change in pp/yr in brackets where registered)\n\n| config | trade-through margin 0.25% / 0.5% / 1% / 2% | AEG(2%) - AEG(0) | delay 1 bar | fill prob 0.75 / 0.5 (mean of 200 seeds) | partial fill 0.75 / 0.5 / 0.25 | gap fills at limit (C5) | requote | spread nearest/buy/sell |\n|---|---|---|---|---|---|---|---|---|\n';
for (const k of M4) { const r = exec.perConfig[k]; md += `| ${k} | ${['m0.0025', 'm0.005', 'm0.01', 'm0.02'].map(m => r.C1[m].ratio.toFixed(3)).join(' / ')} | ${pc(r.C1['m0.02'].aeg - r.base.aeg)} | ${r.C2.ratio.toFixed(3)} | ${r.C3['p0.75'].meanRatio.toFixed(3)} / ${r.C3['p0.5'].meanRatio.toFixed(3)} | ${['f0.75', 'f0.5', 'f0.25'].map(f => r.C4[f].ratio.toFixed(3)).join(' / ')} | ${r.C5.ratio.toFixed(3)} (${pc(r.C5.aeg - r.base.aeg)}) | ${r.C6requote.ratio.toFixed(3)} | ${pc(r.C6.spreadOverMean)}% |\n`; }
md += '\n### T7. Whole-share-only versus hybrid rounding by capital (final value of whole / hybrid minus 1; baseline share of capital 50% for K0 and 70% for K3, whereas the registry said 50% for both, see amendment A4)\n\n| config | $100 | $1,000 | $10,000 | $100,000 | hybrid vs pure fractional at $100 / $1k / $10k / $100k |\n|---|---|---|---|---|---|\n';
for (const k of ['K0', 'K3']) { const c = exec.C7[k]; md += `| ${k} | ${['cap100', 'cap1000', 'cap10000', 'cap100000'].map(x => pc(c[x].wholeVsHybrid, 1) + '%').join(' | ')} | ${['cap100', 'cap1000', 'cap10000', 'cap100000'].map(x => pc(c[x].hybridVsFractional, 1) + '%').join(' / ')} |\n`; }
md += '\n### T8. Data scenarios (final $; K0 AEG in pp/yr)\n\n| scenario | BH | K0 | K2 | K3 | K4 | K0 AEG |\n|---|---|---|---|---|---|---|\n';
const dat = R('data');
for (const s of ['S0', 'S1', 'S2', 'S4', 'S6']) { const o = dat.scenarios[s]; md += `| ${s} | ${f0(o.BH.final)} | ${f0(o.K0.final)} | ${f0(o.K2.final)} | ${f0(o.K3.final)} | ${f0(o.K4.final)} | ${pc(o.K0.aeg)} |\n`; }
md += '\nS3 (200 reps of vendor-noise perturbation of the Yahoo-only years): ratio to S0, percentiles [min, 2.5, 50, 97.5, max] (BH: [' + dat.scenarios.S3.ratioQ.BH.map(v => v.toFixed(4)).join(', ') + ']):\n\n| config | ratio percentiles |\n|---|---|\n';
for (const k of M4) md += `| ${k} | ${dat.scenarios.S3.ratioQ[k].map(v => v.toFixed(3)).join(', ')} |\n`;
md += '\n### T9. Exploratory decomposition of AEG on S0 (pp/yr; fill effect = strategy minus exposure-path control; exposure effect = exposure-path control minus CEw)\n\n| config | AEG | fill effect [95% CI] | exposure-path effect [95% CI] | Jensen approximation | circular-shift p (exposure timing) |\n|---|---|---|---|---|---|\n';
for (const k of M4) { const x = expl.X1[k]; md += `| ${k} | ${pc(x.aegTotal)} | ${pc(x.fillEffect)} [${pc(x.fillCI95[0])}, ${pc(x.fillCI95[1])}] | ${pc(x.exposureEffect)} [${pc(x.exposureCI95[0])}, ${pc(x.exposureCI95[1])}] | ${pc(x.jensenApprox)} | ${expl.X2[k].p_actualNotAboveShifts.toFixed(3)} |\n`; }
md += '\n### T10. Null calibration, mean over synthetic paths (pp/yr) and where the real number falls (percentile within the synthetic distribution)\n\n| world | config | mean AEG | mean fill effect | mean exposure effect | real AEG percentile | real fill-effect percentile |\n|---|---|---|---|---|---|---|\n';
for (const w of ['WR', 'WD0b20', 'WD1b20', 'WMR']) for (const k of M4) { const x = expl.X4[w][k]; md += `| ${w} | ${k} | ${pc(x.aeg.mean)} | ${pc(x.fillEffect.mean)} | ${pc(x.exposureEffect.mean)} | ${x.realAEGpercentile.toFixed(0)} | ${x.realFillPercentile.toFixed(0)} |\n`; }
md += '\n### T11. Registered synthetic worlds, mean AEG of K0, K2, K3, K4 (pp/yr) [95% interval over paths]\n\n| world | K0 | K2 | K3 | K4 | K0 rejection rate (one-sided 5%, AEG>0) |\n|---|---|---|---|---|---|\n';
for (const w of ['WR', 'WD0b1', 'WD0b20', 'WD1b1', 'WD1b20', 'WMR']) { const W = worlds.worlds[w]; md += `| ${w} (${W.paths} paths) | ${M4.map(k => pc(W[k].meanAEG) + ' [' + pc(W[k].aegCI95[0]) + ', ' + pc(W[k].aegCI95[1]) + ']').join(' | ')} | ${W.K0.rejectRate05 === undefined ? 'n/a' : pc(W.K0.rejectRate05, 1) + '%'} |\n`; }
// Holm
const pv = [...M4.map(k => ['G2 ' + k + ' (b=20)', core.aeg[k].tests.b20.pPositive]), ...M4.map(k => ['F3 ' + k, plc[k].pActualNotAbovePlacebo]), ['E2 (RC, studentised)', surf.E2.pRC_studentised]].sort((a, b) => a[1] - b[1]);
let prev = 0; const holm = pv.map(([id, p], i) => { const adj = Math.min(1, Math.max(prev, p * (pv.length - i))); prev = adj; return [id, p, adj]; });
md += '\n### T12. Holm adjustment of the nine registered "positive edge" p-values (familywise alpha 0.05). Note: F3 is a test that the strategy beats random timing and G2 and E2 test positive AEG; they have opposite meanings of "pass".\n\n| test | raw p | Holm-adjusted p |\n|---|---|---|\n';
for (const [id, p, a] of holm) md += `| ${id} | ${p.toFixed(4)} | ${a.toFixed(4)} |\n`;
fs.writeFileSync(path.join(RD, 'tables.md'), md);
fs.writeFileSync(path.join(RD, 'holm.json'), JSON.stringify(holm) + '\n');
console.log(md);
