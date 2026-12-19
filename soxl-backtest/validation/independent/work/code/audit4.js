'use strict';
// Phase 0: write the list of data-flagged bars by pre-stated rules (used later by hypothesis H-DATA; the file is hashed at freeze). NO strategy is run.
const fs = require('fs');
const path = require('path');
const { readCsv, num } = require('./lib/csv');
const { loadSoxl } = require('./lib/data');
const D = process.argv[2], OUT = process.argv[3];
const soxl = loadSoxl(path.join(D, 'soxl_daily.csv')).bars;
const files = fs.readdirSync(path.join(D, 'soxl_sources'));
const yc = readCsv(path.join(D, 'soxl_sources', files.find(f => f.startsWith('yahoo_soxl_daily'))));
const yMap = new Map(yc.rows.map(r => [r[0], { open: +r[1], high: +r[2], low: +r[3], close: +r[4] }]));
const nc = readCsv(path.join(D, 'soxl_sources', files.find(f => f.startsWith('nasdaq'))));
const nMap = new Map(nc.rows.map(r => { const [m, d, y] = r[0].split('/'); return [`${y}-${m}-${d}`, { close: num(r[1]), open: num(r[3]), high: num(r[4]), low: num(r[5]) }]; }));
const sx = readCsv(path.join(D, 'other_funds', 'soxx_daily.csv'));
const ix = {}; sx.header.forEach((h, k) => ix[h] = k);
const xm = new Map(sx.rows.map(r => [r[ix.date], { open: +r[ix.open], close: +r[ix.close] }]));
function med(a) { const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
const A = [];
for (const [d, n] of nMap) { const y = yMap.get(d); if (!y) continue; const mx = Math.max(...['open', 'high', 'low', 'close'].map(f => Math.abs(n[f] / y[f] - 1))); if (mx > 5e-4) A.push(d); }
const rc = [], rg = [], dts = [];
for (let i = 1; i < soxl.length; i++) {
  const a = soxl[i], p = soxl[i - 1], x = xm.get(a.date), xp = xm.get(p.date); if (!x || !xp) continue;
  dts.push(a.date); rc.push((a.close / p.close - 1) - 3 * (x.close / xp.close - 1)); rg.push((a.open / p.close - 1) - 3 * (x.open / xp.close - 1));
}
const mc = med(rc), sc = 1.4826 * med(rc.map(v => Math.abs(v - mc))), mg = med(rg), sg = 1.4826 * med(rg.map(v => Math.abs(v - mg)));
const B = [], C = [];
for (let i = 0; i < dts.length; i++) { if (Math.abs(rc[i] - mc) / sc > 10) B.push(dts[i]); if (Math.abs(rg[i] - mg) / sg > 10) C.push(dts[i]); }
const all = [...new Set([...A, ...B, ...C])].sort();
const out = { rule: 'A: Yahoo vs Nasdaq max OHLC rel diff > 5e-4; B: |close-close residual vs 3xSOXX| robust z > 10; C: |overnight gap residual vs 3xSOXX| robust z > 10', A: A.sort(), B, C, union: all };
fs.writeFileSync(OUT, JSON.stringify(out, null, 1) + '\n');
console.log(JSON.stringify(out));
