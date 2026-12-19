'use strict';
// Reconciliation outputs R0..R7 (TASK.md). usage: node reconcile.js <data/soxl_daily.csv> <CONFIGS.json> <outdir>
const fs = require('fs');
const path = require('path');
const { loadSoxl, validateBars } = require('./lib/data');
const E = require('./lib/engine');
const REF = require('./lib/engine_ref');
const { checkRun } = require('./lib/invariants');
const { logRun, sha } = require('./lib/runlog');
const [dataPath, cfgPath, outDir] = process.argv.slice(2);
const { bars, sha256: dataSha } = loadSoxl(dataPath);
if (validateBars(bars).length) throw new Error('data validation failed');
const configs = JSON.parse(fs.readFileSync(cfgPath, 'utf8')).configs;
fs.mkdirSync(outDir, { recursive: true });
const num = v => (v === null || v === undefined) ? '' : String(v);
for (const k of Object.keys(configs)) {
  const cfg = configs[k];
  const res = E.runBacktest(bars, cfg);
  const viol = checkRun(bars, cfg, res);
  const ref = REF.run(bars, cfg);
  let worst = 0;
  if (ref.fills.length !== res.fills.length) worst = Infinity;
  for (let i = 0; i < bars.length; i++) for (const key of ['shares', 'ocr', 'banked', 'equity', 'equityExBanked', 'baselineUsed']) worst = Math.max(worst, Math.abs(res.days[i][key] - ref.days[i][key]) / Math.max(1, Math.abs(ref.days[i][key])));
  const dayLines = ['i,date,close,shares,ocr,banked,health,equity,equityExBanked,baselineUsed'];
  for (const d of res.days) dayLines.push([d.i, d.date, d.close, d.shares, d.ocr, d.banked, d.health, d.equity, d.equityExBanked, d.baselineUsed].map(num).join(','));
  const fillLines = ['i,date,side,qty,price,limit,income'];
  for (const f of res.fills) fillLines.push([f.i, f.date, f.side, f.qty, f.price, f.limit, f.income].map(num).join(','));
  const dayTxt = dayLines.join('\n') + '\n', fillTxt = fillLines.join('\n') + '\n';
  fs.writeFileSync(path.join(outDir, k + '_days.csv'), dayTxt);
  fs.writeFileSync(path.join(outDir, k + '_fills.csv'), fillTxt);
  const last = res.days[res.days.length - 1];
  const nb = res.fills.filter(f => f.side === 'buy').length, ns = res.fills.filter(f => f.side === 'sell').length;
  console.log(`${k} ${JSON.stringify(cfg)} final equity ${last.equity} exBanked ${last.equityExBanked} banked ${last.banked} shares ${last.shares} buys ${nb} sells ${ns} invariantViolations ${viol.length} maxRelDiffVsRef ${worst}`);
  logRun({ script: 'reconcile.js', label: 'reconcile ' + k, config: cfg, dataSha256: dataSha, outputSha256: sha(dayTxt + fillTxt), finalEquity: last.equity, invariantViolations: viol.length, maxRelDiffVsRef: worst, hypotheses: ['A2', 'A3'] });
}
