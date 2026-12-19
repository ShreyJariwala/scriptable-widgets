'use strict';
// Phase 0 data audit, part 2: source reconciliation (Yahoo CSV/JSON vs Nasdaq vs strategy file). NO strategy is run.
const fs = require('fs');
const path = require('path');
const { readCsv, num } = require('./lib/csv');
const { loadSoxl } = require('./lib/data');
const D = process.argv[2];
const log = (...a) => console.log(...a);
const S = path.join(D, 'soxl_sources');
const files = fs.readdirSync(S);
const fy = files.find(f => f.startsWith('yahoo_soxl_daily')), fj = files.find(f => f.startsWith('yahoo_soxl_chart')), fn = files.find(f => f.startsWith('nasdaq'));

function mm(a) { return a.length ? [Math.min(...a), Math.max(...a)] : [NaN, NaN]; }
function q(a, p) { const s = [...a].sort((x, y) => x - y); if (!s.length) return NaN; const k = (s.length - 1) * p, lo = Math.floor(k), hi = Math.ceil(k); return s[lo] + (s[hi] - s[lo]) * (k - lo); }

const soxl = loadSoxl(path.join(D, 'soxl_daily.csv')).bars;
const sMap = new Map(soxl.map(b => [b.date, b]));

// Yahoo CSV
const yc = readCsv(path.join(S, fy));
log('yahoo csv header', yc.header.join(','), 'rows', yc.rows.length);
const yahoo = yc.rows.map(r => ({ date: r[0], open: num(r[1]), high: num(r[2]), low: num(r[3]), close: num(r[4]), adj: num(r[5]), volume: num(r[6]) }));
const bad = yahoo.filter(b => !Number.isFinite(b.open + b.high + b.low + b.close));
log('yahoo rows with nonfinite', bad.length, JSON.stringify(bad.slice(0, 5)));
const yMap = new Map(yahoo.map(b => [b.date, b]));
log('yahoo first/last', yahoo[0].date, yahoo[yahoo.length - 1].date, 'unique', yMap.size);

// Yahoo JSON vs CSV
const J = JSON.parse(fs.readFileSync(path.join(S, fj), 'utf8')).chart.result[0];
const q0 = J.indicators.quote[0], ac = J.indicators.adjclose[0].adjclose;
const gm = J.meta.gmtoffset;
let jNull = 0, jMismatch = 0, jDateMiss = 0, jMaxRel = 0; const jDiffs = [];
const jDates = [];
for (let k = 0; k < J.timestamp.length; k++) {
  const d = new Date((J.timestamp[k] + gm) * 1000).toISOString().slice(0, 10);
  jDates.push(d);
  const vals = [q0.open[k], q0.high[k], q0.low[k], q0.close[k]];
  if (vals.some(v => v === null || v === undefined)) { jNull++; log('  JSON null bar', d, JSON.stringify(vals), q0.volume[k]); continue; }
  const y = yMap.get(d);
  if (!y) { jDateMiss++; continue; }
  const ys = [y.open, y.high, y.low, y.close];
  for (let m = 0; m < 4; m++) { const rel = Math.abs(vals[m] / ys[m] - 1); if (rel > jMaxRel) jMaxRel = rel; if (rel > 1e-6) { jMismatch++; jDiffs.push([d, m, vals[m], ys[m]]); } }
}
log('JSON bars', J.timestamp.length, 'null bars', jNull, 'json dates not in csv', jDateMiss, 'ohlc cells differing >1e-6 rel', jMismatch, 'max rel diff', jMaxRel, JSON.stringify(jDiffs.slice(0, 10)));
log('csv dates not in json', yahoo.filter(b => !jDates.includes(b.date)).length);
log('json last bar date', jDates[jDates.length - 1], 'regularMarketPrice', J.meta.regularMarketPrice, 'chartPreviousClose', J.meta.chartPreviousClose);
// JSON last timestamps
log('JSON last 3 dates', jDates.slice(-3).join(','), 'closes', JSON.stringify(q0.close.slice(-3)));

// Adj-close vs close implied dividend factor sanity (ratio monotone non-decreasing toward 1 at end)
let nonMono = 0; let lastR = null;
for (let k = 0; k < yahoo.length; k++) { const r = yahoo[k].adj / yahoo[k].close; if (lastR !== null && r < lastR - 1e-5) nonMono++; lastR = r; }
log('adj/close ratio decreases (excluding dividend steps), count', nonMono, 'final ratio', lastR);

// Nasdaq
const nc = readCsv(path.join(S, fn));
log('nasdaq header', nc.header.join(','), 'rows', nc.rows.length);
const nasdaq = nc.rows.map(r => {
  const [m, d, y] = r[0].split('/');
  return { date: `${y}-${m}-${d}`, close: num(r[1]), volume: num(r[2]), open: num(r[3]), high: num(r[4]), low: num(r[5]), raw: r };
});
nasdaq.sort((a, b) => a.date < b.date ? -1 : 1);
const nMap = new Map(nasdaq.map(b => [b.date, b]));
log('nasdaq first/last', nasdaq[0].date, nasdaq[nasdaq.length - 1].date, 'n', nasdaq.length, 'unique', nMap.size, 'dollar signs', nc.rows.filter(r => r.some(x => x.includes('$'))).length);
const nBad = nasdaq.filter(b => !Number.isFinite(b.open + b.high + b.low + b.close));
log('nasdaq nonfinite rows', nBad.length);
const nInc = nasdaq.filter(b => b.low > Math.min(b.open, b.close) + 1e-12 || b.high < Math.max(b.open, b.close) - 1e-12 || b.low > b.high);
log('nasdaq OHLC-inconsistent rows', nInc.length, JSON.stringify(nInc.map(b => [b.date, b.open, b.high, b.low, b.close, y2(b.date)])));
function y2(d) { const y = yMap.get(d); return y ? [y.open, y.high, y.low, y.close].map(v => +v.toFixed(4)) : null; }
const yInc = yahoo.filter(b => b.low > Math.min(b.open, b.close) + 1e-6 || b.high < Math.max(b.open, b.close) - 1e-6 || b.low > b.high);
log('yahoo OHLC-inconsistent (tol 1e-6)', yInc.length, JSON.stringify(yInc.slice(0, 10).map(b => [b.date, b.open, b.high, b.low, b.close])));

// Date sets
const nOnly = nasdaq.filter(b => !yMap.has(b.date)).map(b => b.date);
const yOverlapMissing = yahoo.filter(b => b.date >= nasdaq[0].date && !nMap.has(b.date)).map(b => b.date);
log('dates in nasdaq not in yahoo', nOnly.length, JSON.stringify(nOnly), '| in yahoo within nasdaq span but not in nasdaq', yOverlapMissing.length, JSON.stringify(yOverlapMissing));
log('dates in yahoo not in soxl_daily', yahoo.filter(b => !sMap.has(b.date)).map(b => b.date).join(','), '| in soxl_daily not yahoo', soxl.filter(b => !yMap.has(b.date)).map(b => b.date).join(','));

// Yahoo vs Nasdaq on overlap
const fields = ['open', 'high', 'low', 'close'];
const rel = { open: [], high: [], low: [], close: [], volume: [] };
const listing = [];
for (const nb of nasdaq) {
  const y = yMap.get(nb.date); if (!y) continue;
  for (const f of fields) { const r = Math.abs(nb[f] / y[f] - 1); rel[f].push(r); if (r > 0.002) listing.push([nb.date, f, nb[f], y[f], +(r * 100).toFixed(3)]); }
  rel.volume.push(Math.abs(nb.volume / y.volume - 1));
}
for (const f of Object.keys(rel)) log('Yahoo vs Nasdaq', f, 'n', rel[f].length, 'median rel', q(rel[f], 0.5), 'p90', q(rel[f], 0.9), 'p99', q(rel[f], 0.99), 'max', Math.max(...rel[f]), 'exact within 1e-6', rel[f].filter(r => r < 1e-6).length, 'within 5e-5', rel[f].filter(r => r < 5e-5).length);
log('cells with |rel diff| > 0.2%:', listing.length); listing.sort((a, b) => b[4] - a[4]); listing.slice(0, 40).forEach(x => log('  ', JSON.stringify(x)));
// close signed diffs
const sd = []; for (const nb of nasdaq) { const y = yMap.get(nb.date); if (y) sd.push(nb.close / y.close - 1); }
log('close nasdaq/yahoo-1: median', q(sd, 0.5), 'mean', sd.reduce((a, b) => a + b, 0) / sd.length, 'p1', q(sd, 0.01), 'p99', q(sd, 0.99));
const vr = []; for (const nb of nasdaq) { const y = yMap.get(nb.date); if (y) vr.push(nb.volume / y.volume); }
log('volume nasdaq/yahoo ratio quantiles p1/p50/p99', q(vr, 0.01), q(vr, 0.5), q(vr, 0.99), 'placeholder 9999999 rows', nasdaq.filter(b => b.volume === 9999999).map(b => b.date).join(','));

// Provenance of every soxl_daily row
const prov = { yahooOnlyEra: 0, nasdaqExact: 0, yahooReplacement: 0, other: [] };
function eq(a, b, tol) { return fields.every(f => Math.abs(a[f] / b[f] - 1) <= tol); }
const provList = [];
for (const b of soxl) {
  const n = nMap.get(b.date), y = yMap.get(b.date);
  const eN = n ? eq(b, n, 1e-9) : false, eY = y ? eq(b, y, 1e-6) : false;
  const tag = eN && eY ? 'both' : eN ? 'nasdaq' : eY ? 'yahoo' : 'neither';
  provList.push([b.date, tag]);
}
const cnt = {}; provList.forEach(([d, t]) => { const era = d < nasdaq[0].date ? 'preNasdaq' : 'nasdaqEra'; cnt[era + ':' + t] = (cnt[era + ':' + t] || 0) + 1; });
log('provenance counts', JSON.stringify(cnt));
log('rows matching neither source:', JSON.stringify(provList.filter(x => x[1] === 'neither')));
log('nasdaq-era rows matching yahoo only (replacements):', JSON.stringify(provList.filter(x => x[0] >= nasdaq[0].date && x[1] === 'yahoo')));
log('nasdaq-era rows matching nasdaq only:', provList.filter(x => x[0] >= nasdaq[0].date && x[1] === 'nasdaq').length, 'both', provList.filter(x => x[0] >= nasdaq[0].date && x[1] === 'both').length);
log('2026-12-15 in yahoo?', yMap.has('2026-12-15'), 'in nasdaq?', nMap.has('2026-12-15'));
for (const d of ['2023-06-05', '2026-04-20', '2026-12-15', '2026-04-17']) { log(d, 'soxl', JSON.stringify(sMap.get(d)), '\n   yahoo', JSON.stringify(yMap.get(d)), '\n   nasdaq', JSON.stringify(nMap.get(d) && nMap.get(d).raw)); }
// pre-Nasdaq rows vs Yahoo exact?
let preDiff = 0; for (const b of soxl) { if (b.date >= nasdaq[0].date) break; const y = yMap.get(b.date); if (!eq(b, y, 1e-12)) preDiff++; }
log('pre-nasdaq rows differing from yahoo csv at 1e-12 rel:', preDiff);
// Max difference between soxl rows (nasdaq-sourced) and yahoo on same dates
const dd = { open: [], high: [], low: [], close: [] };
for (const b of soxl) { if (b.date < nasdaq[0].date) continue; const y = yMap.get(b.date); if (!y) continue; for (const f of fields) dd[f].push(Math.abs(b[f] / y[f] - 1)); }
for (const f of fields) log('soxl_daily vs yahoo', f, 'max', Math.max(...dd[f]), 'p99', q(dd[f], 0.99));
