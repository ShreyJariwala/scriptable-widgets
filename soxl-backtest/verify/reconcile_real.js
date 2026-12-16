#!/usr/bin/env node
'use strict';
// Checks to run on a REAL clean dataset before trusting a report:
//   node verify/reconcile_real.js data/clean/soxl_daily.csv
// 1. src/engine.js vs verify/independent.js on this exact series (53 configs).
// 2. Fills the strategy made on every date the validator flagged (a fill on a bad bar is a fake fill).
// 3. For each flagged error bar, the result with that bar removed, so the damage is a number, not a worry.
const path = require('path');
const A = require('../src/engine');
const B = require('../verify/independent');
const { loadCsvFile, toBars, validateBars } = require('../src/data');
const { GRID, combos } = require('../src/sensitivity');
const { mulberry32 } = require('../test/synth');

const file = process.argv[2];
if (!file) { console.error('usage: node verify/reconcile_real.js <clean csv>'); process.exit(1); }
const rows = loadCsvFile(path.resolve(file)).rows;
const bars = toBars(rows);
const close = (x, y) => Math.abs(x - y) <= 1e-7 * Math.max(1, Math.abs(x), Math.abs(y));

const cfgs = [{}, { atrMethod: 'wilder' }, { atrWindow: 10 }, { atrWindow: 20 }, { M: 0.25 }, { M: 0.75 }, { buyFactorMode: 'plus25' },
  { fillOrder: 'buyFirst' }, { fillOrder: 'sellFirst' }, { slippageBps: 25 }, { rounding: 'whole' }, { incomeMode: 'reinvested' },
  { baseline: 5000, capital: 10000, rounding: 'whole' }];
const rnd = mulberry32(7), all = [...combos(GRID)];
for (let k = 0; k < 40; k++) cfgs.push(all[Math.floor(rnd() * all.length)]);
let bad = 0, nf = 0;
for (const c of cfgs) {
  const a = A.runBacktest(bars, c), b = B.runBacktest(bars, c);
  nf += a.fills.length;
  if (a.fills.length !== b.fills.length) { bad++; console.log('FILL COUNT MISMATCH', JSON.stringify(c), a.fills.length, b.fills.length); continue; }
  for (let k = 0; k < a.fills.length; k++) {
    const x = a.fills[k], y = b.fills[k];
    if (x.i !== y.i || x.side !== y.side || !close(x.qty, y.qty) || !close(x.price, y.price) || !close(x.income, y.income)) { bad++; console.log('FILL DIFF', JSON.stringify(c), k, x, y); break; }
  }
  for (let i = 0; i < a.days.length; i++) {
    const f = ['shares', 'ocr', 'banked', 'equity'].find((q) => !close(a.days[i][q], b.days[i][q]));
    if (f) { bad++; console.log('DAY DIFF', JSON.stringify(c), i, f); break; }
  }
}
console.log(`1. engine vs independent on this series: ${cfgs.length} configs, ${nf} fills compared, mismatches: ${bad}`);

const base = A.runBacktest(bars, {});
const v = validateBars(rows, { calendar: true });
const flagged = [...new Set([...v.errors, ...v.warnings].filter((x) => x.code !== 'big_move').map((x) => x.date))].sort();
console.log(`2. fills on flagged dates (${flagged.length} dates; big_move excluded because those are real crashes):`);
let onFlagged = 0;
for (const d of flagged) {
  const f = base.fills.filter((x) => x.date === d && x.side !== 'init');
  if (f.length) { onFlagged += f.length; console.log(`   ${d} [${[...v.errors, ...v.warnings].filter((x) => x.date === d).map((x) => x.code).join(',')}] ${f.map((x) => `${x.side} ${x.qty.toFixed(4)} @ ${x.price}`).join('; ')}`); }
}
console.log(`   total fills on flagged dates: ${onFlagged}`);

const baseEq = base.days[base.days.length - 1].equity;
console.log(`3. impact of each ERROR bar (base final equity ${baseEq.toFixed(4)}):`);
for (const e of v.errors) {
  const r = A.runBacktest(bars.filter((b) => b.date !== e.date), {});
  const eq = r.days[r.days.length - 1].equity;
  console.log(`   without ${e.date} (${e.code}): final ${eq.toFixed(4)}  (${eq >= baseEq ? '+' : ''}${(eq - baseEq).toFixed(4)}, ${((eq / baseEq - 1) * 100).toFixed(2)}%)`);
}
const h = base.days.reduce((m, d) => (d.health < m.health ? d : m));
console.log(`4. lowest health ${(h.health * 100).toFixed(4)}% on ${h.date}; max shares held ${Math.max(...base.days.map((d) => d.shares)).toFixed(3)}`);
process.exit(bad ? 1 : 0);
