'use strict';
// Phase 0 data audit, part 1: structure, OHLC, calendar, share_scale, split continuity. NO strategy is run.
const fs = require('fs');
const path = require('path');
const { readCsv, num, sha256File } = require('./lib/csv');
const { loadSoxl, validateBars } = require('./lib/data');
const cal = require('./lib/calendar');
const D = process.argv[2];
if (!D) { console.error('usage: node audit1.js <datadir>'); process.exit(1); }
const out = {};
const log = (...a) => console.log(...a);

const { header, bars, sha256 } = loadSoxl(path.join(D, 'soxl_daily.csv'));
log('header', header.join(','), 'n', bars.length, 'sha', sha256);
const errs = validateBars(bars);
log('validateBars errors:', errs.length, JSON.stringify(errs.slice(0, 20)));

// dates
const dates = bars.map(b => b.date);
const dset = new Set(dates);
log('unique dates', dset.size, 'first', dates[0], 'last', dates[dates.length - 1]);
const wk = bars.filter(b => { const w = cal.dow(+b.date.slice(0, 4), +b.date.slice(5, 7), +b.date.slice(8, 10)); return w === 0 || w === 6; });
log('weekend bars', wk.length);
const T = cal.tradingDays(dates[0], dates[dates.length - 1]);
const tset = new Set(T.days);
const missing = T.days.filter(d => !dset.has(d));
const extra = dates.filter(d => !tset.has(d));
log('calendar days', T.days.length, 'missing in data', missing.length, JSON.stringify(missing), 'extra in data', extra.length, JSON.stringify(extra));
// gaps > 4 calendar days
let gaps = [];
for (let i = 1; i < dates.length; i++) { const g = (Date.parse(dates[i]) - Date.parse(dates[i - 1])) / 864e5; if (g > 4) gaps.push([dates[i - 1], dates[i], g]); }
log('gaps > 4 calendar days', JSON.stringify(gaps));

// share scale series
const ss = [];
for (let i = 0; i < bars.length; i++) if (i === 0 || bars[i].shareScale !== bars[i - 1].shareScale) ss.push([i, bars[i].date, bars[i].shareScale]);
log('share_scale change points', JSON.stringify(ss));

// splits: price continuity around split dates
function around(date, k = 3) {
  const i = dates.indexOf(date);
  return bars.slice(i - k, i + k + 1).map(b => `${b.date} o${b.open} h${b.high} l${b.low} c${b.close} ss${b.shareScale}`);
}
log('around 2015-05-20'); around('2015-05-20').forEach(x => log('  ', x));
log('around 2021-03-02'); around('2021-03-02').forEach(x => log('  ', x));

// returns
const ret = [];
for (let i = 1; i < bars.length; i++) ret.push(bars[i].close / bars[i - 1].close - 1);
const sorted = ret.map((r, i) => [r, bars[i + 1].date]).sort((a, b) => a[0] - b[0]);
log('lowest 12 close-close', JSON.stringify(sorted.slice(0, 12).map(x => [x[1], +(x[0] * 100).toFixed(2)])));
log('highest 12 close-close', JSON.stringify(sorted.slice(-12).map(x => [x[1], +(x[0] * 100).toFixed(2)])));

// overnight gaps
const gap = [];
for (let i = 1; i < bars.length; i++) gap.push([bars[i].open / bars[i - 1].close - 1, bars[i].date]);
gap.sort((a, b) => a[0] - b[0]);
log('lowest 8 overnight gaps', JSON.stringify(gap.slice(0, 8).map(x => [x[1], +(x[0] * 100).toFixed(2)])));
log('highest 8 overnight gaps', JSON.stringify(gap.slice(-8).map(x => [x[1], +(x[0] * 100).toFixed(2)])));

// range stats
const rng = bars.map((b, i) => [(b.high - b.low) / b.close, b.date]).sort((a, b) => a[0] - b[0]);
log('zero-range bars (high==low)', bars.filter(b => b.high === b.low).map(b => b.date).join(','));
log('top 8 (H-L)/C', JSON.stringify(rng.slice(-8).map(x => [x[1], +(x[0] * 100).toFixed(1)])));
// bars with open==high==low==close
log('o=h=l=c bars', bars.filter(b => b.open === b.high && b.high === b.low && b.low === b.close).map(b => b.date).join(','));
// close equal to prior close on wide-range days
const sameClose = [];
for (let i = 1; i < bars.length; i++) if (bars[i].close === bars[i - 1].close) sameClose.push([bars[i].date, +(((bars[i].high - bars[i].low) / bars[i].close) * 100).toFixed(1)]);
log('close == prior close:', sameClose.length, JSON.stringify(sameClose));
// close equal to open, close==high, close==low counts
log('close==high', bars.filter(b => b.close === b.high).length, 'close==low', bars.filter(b => b.close === b.low).length, 'open==high', bars.filter(b => b.open === b.high).length, 'open==low', bars.filter(b => b.open === b.low).length);

// price decimals
function dec(x) { const s = String(x); const k = s.indexOf('.'); return k < 0 ? 0 : s.length - k - 1; }
const decHist = {}; const byEra = {};
for (const b of bars) for (const k of ['open', 'high', 'low', 'close']) { const d = dec(b[k]); decHist[d] = (decHist[d] || 0) + 1; }
log('decimals histogram', JSON.stringify(decHist));

// cent-grid test: price*scale on a whole cent?
function gridFit(price, f) { const x = price * f * 100; return Math.abs(x - Math.round(x)) < 1e-4 * Math.max(1, Math.abs(x)) * 1e-2 + 1e-6 * 1; }
const eras = [['pre2015-05-20', b => b.date < '2015-05-20'], ['2015-05-20..2021-03-01', b => b.date >= '2015-05-20' && b.date < '2021-03-02'], ['2021-03-02+', b => b.date >= '2021-03-02']];
const cands = [1, 3.75, 4, 15, 60, 15 / 4, 60 / 4, 0.25, 1 / 15, 1 / 60, 240, 900];
for (const [name, f] of eras) {
  const sub = bars.filter(f);
  const row = {};
  for (const c of cands) {
    let ok = 0, tot = 0;
    for (const b of sub) for (const k of ['open', 'high', 'low', 'close']) { tot++; const x = b[k] * c * 100; if (Math.abs(x - Math.round(x)) < 0.0105 + 0 && Math.abs(x - Math.round(x)) < 0.01) ok++; }
    row[c] = +(ok / tot * 100).toFixed(1);
  }
  log('cent-grid fit % (tol 0.01 cent) era', name, 'n', sub.length, JSON.stringify(row));
}
// ss consistency with era
let ssBad = 0;
for (const b of bars) { const exp = b.date < '2015-05-20' ? 60 : (b.date < '2021-03-02' ? 15 : 1); if (b.shareScale !== exp) ssBad++; }
log('share_scale inconsistent with split dates (60/15/1):', ssBad);

// volume
const vol = bars.map(b => b.volume);
log('volume: nonfinite', vol.filter(v => !Number.isFinite(v)).length, 'zero', vol.filter(v => v === 0).length, 'min', Math.min(...vol), 'max', Math.max(...vol));
log('volume 9999999 bars', bars.filter(b => b.volume === 9999999).map(b => b.date).join(','));
// volume around splits
for (const d of ['2015-05-18', '2015-05-19', '2015-05-20', '2015-05-21', '2021-02-26', '2021-03-01', '2021-03-02', '2021-03-03']) { const i = dates.indexOf(d); if (i >= 0) log('vol', d, bars[i].volume); }

// yearly summary
const yr = {};
for (const b of bars) { const y = b.date.slice(0, 4); (yr[y] = yr[y] || []).push(b); }
for (const y of Object.keys(yr)) { const a = yr[y]; log(y, 'n', a.length, 'first close', a[0].close, 'last close', a[a.length - 1].close, 'min low', Math.min(...a.map(b => b.low)), 'max high', Math.max(...a.map(b => b.high))); }
