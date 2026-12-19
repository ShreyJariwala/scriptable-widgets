'use strict';
// Phase 0 data audit, part 3: cent-grid split test with precision-aware tolerance; cross-check against SOXX (independent Yahoo series);
// anomalous bars; Yahoo-vs-Nasdaq discrepant bars. NO strategy is run.
const fs = require('fs');
const path = require('path');
const { readCsv, num } = require('./lib/csv');
const { loadSoxl } = require('./lib/data');
const D = process.argv[2];
const log = (...a) => console.log(...a);
const soxl = loadSoxl(path.join(D, 'soxl_daily.csv')).bars;
const dates = soxl.map(b => b.date);

function loadFund(file) {
  const { header, rows } = readCsv(path.join(D, 'other_funds', file));
  const ix = {}; header.forEach((h, k) => ix[h] = k);
  return rows.map(r => ({ date: r[ix.date], open: num(r[ix.open]), high: num(r[ix.high]), low: num(r[ix.low]), close: num(r[ix.close]), ss: 'share_scale' in ix ? num(r[ix.share_scale]) : 1 }));
}
const soxx = loadFund('soxx_daily.csv'), qqq = loadFund('qqq_daily.csv'), tqqq = loadFund('tqqq_daily.csv');
for (const [n, f] of [['soxx', soxx], ['qqq', qqq], ['tqqq', tqqq]]) {
  const ch = []; for (let i = 0; i < f.length; i++) if (i === 0 || f[i].ss !== f[i - 1].ss) ch.push([f[i].date, f[i].ss]);
  const incons = f.filter(b => b.low > Math.min(b.open, b.close) + 1e-4 || b.high < Math.max(b.open, b.close) - 1e-4).length;
  log(n, 'bars', f.length, f[0].date, f[f.length - 1].date, 'share_scale changes', JSON.stringify(ch), 'OHLC-inconsistent(tol1e-4)', incons);
  // are dates a subset of soxl dates?
  const ds = new Set(dates); log('   dates not in soxl:', f.filter(b => !ds.has(b.date)).length);
}
// split-day returns in other funds
for (const [n, f] of [['soxx', soxx], ['tqqq', tqqq]]) {
  for (let i = 1; i < f.length; i++) if (f[i].ss !== f[i - 1].ss) log(n, 'split at', f[i].date, 'close ret', +((f[i].close / f[i - 1].close - 1) * 100).toFixed(2), 'prev ss', f[i - 1].ss, 'new', f[i].ss);
}

// ---- precision-aware cent-grid test on Yahoo-only era (6dp)
function gridTest(bars, f, lo, hi) {
  let ok = 0, tot = 0, maxErr = 0;
  for (const b of bars) { if (b.date < lo || b.date >= hi) continue; for (const k of ['open', 'high', 'low', 'close']) { const x = b[k] * f * 100; const e = Math.abs(x - Math.round(x)); tot++; if (e < 0.02) ok++; if (e > maxErr) maxErr = e; } }
  return [tot, +(ok / tot * 100).toFixed(1), +maxErr.toFixed(4)];
}
log('--- cent-grid fit (error < 0.02 cent) for Yahoo-only 6dp era; random-chance fit would be ~4%');
for (const [lo, hi, nm] of [['2010-03-11', '2015-05-20', 'pre-4:1'], ['2015-05-20', '2016-12-16', '2015-05-20..2016-12-15']]) {
  const row = {}; for (const f of [1, 4, 15, 60, 3.75, 15 / 4]) row[f] = gridTest(soxl, f, lo, hi);
  log(nm, JSON.stringify(row));
}
// Nasdaq era: use soxl rows (4dp); tolerance 0.5e-4*f*100 cents + tiny
function gridTest4(bars, f, lo, hi) { let ok = 0, tot = 0; const tol = 0.5e-4 * f * 100 + 0.002; for (const b of bars) { if (b.date < lo || b.date >= hi) continue; for (const k of ['open', 'high', 'low', 'close']) { const x = b[k] * f * 100; const e = Math.abs(x - Math.round(x)); tot++; if (e <= tol) ok++; } } return [tot, +(ok / tot * 100).toFixed(1), +(tol).toFixed(3)]; }
log('--- Nasdaq era (4dp) 2016-12-16..2021-03-01: fit within rounding tolerance (chance level = 2*tol cents)');
{ const row = {}; for (const f of [1, 4, 15, 60]) row[f] = gridTest4(soxl, f, '2016-12-16', '2021-03-02'); log(JSON.stringify(row)); }
// the same restricted to rows where Yahoo has exact 6dp (use Yahoo file directly)
{
  const { rows } = readCsv(path.join(D, 'soxl_sources', fs.readdirSync(path.join(D, 'soxl_sources')).find(f => f.startsWith('yahoo_soxl_daily'))));
  const y = rows.map(r => ({ date: r[0], open: +r[1], high: +r[2], low: +r[3], close: +r[4] }));
  const row = {}; for (const f of [1, 4, 15, 60]) row[f] = gridTest(y, f, '2016-12-16', '2021-03-02'); log('Yahoo 6dp rows 2016-12-16..2021-03-01', JSON.stringify(row));
  const row2 = {}; for (const f of [1, 4, 15, 60]) row2[f] = gridTest(y, f, '2021-03-02', '2027-01-01'); log('Yahoo 6dp(float32) rows 2021-03-02+', JSON.stringify(row2));
}

// ---- SOXL vs 3 x SOXX
const xm = new Map(soxx.map(b => [b.date, b]));
const R = [], G = [];
for (let i = 1; i < soxl.length; i++) {
  const a = soxl[i], p = soxl[i - 1]; const x = xm.get(a.date), xp = xm.get(p.date);
  if (!x || !xp) continue;
  R.push({ date: a.date, rs: a.close / p.close - 1, rx: x.close / xp.close - 1, gs: a.open / p.close - 1, gx: x.open / xp.close - 1, os: a.close / a.open - 1, ox: x.close / x.open - 1 });
}
function ols(xs, ys) { const n = xs.length; const mx = xs.reduce((a, b) => a + b) / n, my = ys.reduce((a, b) => a + b) / n; let sxy = 0, sxx = 0, syy = 0; for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; syy += (ys[i] - my) ** 2; } const b = sxy / sxx; return { slope: b, intercept: my - b * mx, r2: sxy * sxy / (sxx * syy) }; }
function med(a) { const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
for (const [nm, lo, hi] of [['all', '0', '9'], ['2010-2016', '2010', '2017'], ['2017-2021', '2017', '2022'], ['2022-2026', '2022', '2027']]) {
  const sub = R.filter(r => r.date >= lo && r.date < hi);
  const c = ols(sub.map(r => r.rx), sub.map(r => r.rs)), o = ols(sub.map(r => r.gx), sub.map(r => r.gs)), d = ols(sub.map(r => r.ox), sub.map(r => r.os));
  log(`SOXL vs SOXX ${nm} n=${sub.length}: close-close slope ${c.slope.toFixed(3)} R2 ${c.r2.toFixed(4)} | overnight-gap slope ${o.slope.toFixed(3)} R2 ${o.r2.toFixed(4)} | open-close slope ${d.slope.toFixed(3)} R2 ${d.r2.toFixed(4)}`);
}
// residual outliers: res = rs - 3*rx  using robust sigma
const res = R.map(r => r.rs - 3 * r.rx), m0 = med(res), mad = med(res.map(v => Math.abs(v - m0))) * 1.4826;
log('close-close residual (rs-3rx): median', m0.toFixed(5), 'robust sigma', mad.toFixed(5));
const idx = res.map((v, i) => [Math.abs(v - m0) / mad, i]).sort((a, b) => b[0] - a[0]);
log('top 25 close-close residual outliers (z, date, rs%, 3rx%)'); idx.slice(0, 25).forEach(([z, i]) => log('  ', R[i].date, z.toFixed(1), (R[i].rs * 100).toFixed(2), (R[i].rx * 300).toFixed(2)));
const gres = R.map(r => r.gs - 3 * r.gx), g0 = med(gres), gmad = med(gres.map(v => Math.abs(v - g0))) * 1.4826;
log('overnight-gap residual median', g0.toFixed(5), 'robust sigma', gmad.toFixed(5));
const gidx = gres.map((v, i) => [Math.abs(v - g0) / gmad, i]).sort((a, b) => b[0] - a[0]);
log('top 25 overnight-gap residual outliers (z, date, gapSOXL%, 3*gapSOXX%)'); gidx.slice(0, 25).forEach(([z, i]) => log('  ', R[i].date, z.toFixed(1), (R[i].gs * 100).toFixed(2), (R[i].gx * 300).toFixed(2)));
// specific dates of interest
const spec = ['2017-10-30', '2017-06-12', '2017-12-05', '2023-06-05', '2026-04-20', '2026-04-17', '2026-11-23', '2026-11-05', '2020-03-16', '2025-04-09', '2026-07-31'];
for (const d of spec) { const r = R.find(x => x.date === d); if (r) log('check', d, 'SOXL cc', (r.rs * 100).toFixed(2), '3xSOXX cc', (r.rx * 300).toFixed(2), '| gap SOXL', (r.gs * 100).toFixed(2), '3xSOXX gap', (r.gx * 300).toFixed(2)); }
// close==prior close days: SOXX behaviour
const same = []; for (let i = 1; i < soxl.length; i++) if (soxl[i].close === soxl[i - 1].close) { const r = R.find(x => x.date === soxl[i].date); same.push([soxl[i].date, r ? +(r.rx * 100).toFixed(2) : null]); }
log('days with SOXL close == prior close, and SOXX close-close % that day', JSON.stringify(same));
// Staleness: consecutive identical full bars?
let ident = 0; for (let i = 1; i < soxl.length; i++) { const a = soxl[i], b = soxl[i - 1]; if (a.open === b.open && a.high === b.high && a.low === b.low && a.close === b.close) ident++; } log('identical consecutive bars', ident);

// Yahoo vs Nasdaq discrepancy bars (>0.05% in any of OHLC) - which one is closer to SOXX-implied?
const files = fs.readdirSync(path.join(D, 'soxl_sources'));
const yc = readCsv(path.join(D, 'soxl_sources', files.find(f => f.startsWith('yahoo_soxl_daily'))));
const yMap = new Map(yc.rows.map(r => [r[0], { open: +r[1], high: +r[2], low: +r[3], close: +r[4] }]));
const nc = readCsv(path.join(D, 'soxl_sources', files.find(f => f.startsWith('nasdaq'))));
const nMap = new Map(nc.rows.map(r => { const [m, d, y] = r[0].split('/'); return [`${y}-${m}-${d}`, { close: num(r[1]), open: num(r[3]), high: num(r[4]), low: num(r[5]) }]; }));
const disc = [];
for (const [d, n] of nMap) { const y = yMap.get(d); if (!y) continue; const mx = Math.max(...['open', 'high', 'low', 'close'].map(f => Math.abs(n[f] / y[f] - 1))); if (mx > 5e-4) disc.push([d, mx, n, y]); }
disc.sort((a, b) => b[1] - a[1]);
log('--- bars where Yahoo and Nasdaq differ by >0.05% in any OHLC field:', disc.length);
for (const [d, mx, n, y] of disc) { const r = R.find(x => x.date === d); log(' ', d, (mx * 100).toFixed(3) + '%', 'N', JSON.stringify([n.open, n.high, n.low, n.close]), 'Y', JSON.stringify([y.open, y.high, y.low, y.close].map(v => +v.toFixed(4))), r ? `gapSOXL ${(r.gs * 100).toFixed(2)} 3xgapSOXX ${(r.gx * 300).toFixed(2)}` : ''); }
