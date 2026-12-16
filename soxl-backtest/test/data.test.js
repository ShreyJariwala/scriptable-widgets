'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { isTradingDay, tradingDays, calendarGaps } = require('../src/calendar');
const { parseCsv, validateBars, applySplits, splitCandidates, mergeSources } = require('../src/data');
const { reconcile } = require('../src/reconcile');
const { computeMetrics, maxDrawdown, calendarYearReturns } = require('../src/metrics');

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} expected ${b}, got ${a}`);

// ---------------------------------------------------------------- calendar
test('calendar: closures named in the handoff and standard holiday rules', () => {
  const closed = ['2018-12-05', '2025-01-09', '2012-10-29', '2012-10-30', '2015-04-03', '2020-04-10', '2026-04-03',
    '2022-06-20', '2023-01-02', '2024-11-28', '2021-12-24', '2022-12-26', '2020-07-03'];
  for (const d of closed) assert.equal(isTradingDay(d), false, `${d} should be closed`);
  const open = ['2021-12-31', '2021-06-18', '2022-12-30', '2026-04-20', '2025-04-09', '2010-03-11'];
  for (const d of open) assert.equal(isTradingDay(d), true, `${d} should be open`);
  assert.equal(isTradingDay('2024-06-15'), false); // Saturday
});

test('calendar: hand-derived session counts (weekdays minus closures)', () => {
  const count = (y) => tradingDays(`${y}-01-01`, `${y}-12-31`).length;
  assert.equal(count(2012), 250); // 261 weekdays - 11 closures incl. Sandy x2
  assert.equal(count(2018), 251); // 261 - 10 incl. Dec 5
  assert.equal(count(2025), 250); // 261 - 11 incl. Jan 9
});

test('calendarGaps finds missing and extra days', () => {
  const dates = ['2024-03-04', '2024-03-05', '2024-03-07', '2024-03-09']; // Mar 6 missing; Mar 9 is Saturday
  const g = calendarGaps(dates);
  assert.deepEqual(g.missing, ['2024-03-06', '2024-03-08']);
  assert.deepEqual(g.extra, ['2024-03-09']);
});

// ---------------------------------------------------------------- CSV formats
test('parse Nasdaq format ($ prices, MM/DD/YYYY, newest first, N/A volume)', () => {
  const csv = 'Date,Close/Last,Volume,Open,High,Low\n12/14/2026,$31.20,1000,$30.00,$32.00,$29.50\n12/11/2026,$30.00,N/A,$29.00,$31.00,$28.00\n';
  const p = parseCsv(csv);
  assert.equal(p.format, 'nasdaq');
  assert.deepEqual(p.rows.map((r) => r.date), ['2026-12-11', '2026-12-14']);
  assert.equal(p.rows[1].close, 31.2); assert.equal(p.rows[1].open, 30);
  assert.ok(Number.isNaN(p.rows[0].volume));
  assert.equal(p.rejected.length, 0);
});
test('parse Yahoo, Stooq and Alpha Vantage layouts', () => {
  assert.equal(parseCsv('Date,Open,High,Low,Close,Adj Close,Volume\n2020-01-02,1,2,0.5,1.5,1.4,10\n').format, 'yahoo');
  assert.equal(parseCsv('Date,Open,High,Low,Close,Volume\n2020-01-02,1,2,0.5,1.5,10\n').format, 'stooq');
  const av = parseCsv('timestamp,open,high,low,close,volume\n2020-01-02,1,2,0.5,1.5,10\n');
  assert.equal(av.format, 'alphavantage'); assert.equal(av.rows[0].close, 1.5);
});
test('unparseable rows are reported, not silently dropped', () => {
  const p = parseCsv('Date,Open,High,Low,Close,Volume\n2020-01-02,1,2,0.5,1.5,10\nnot-a-date,x,y,z,w,1\n');
  assert.equal(p.rows.length, 1); assert.equal(p.rejected.length, 1);
});
test('unknown header is an error', () => {
  assert.throws(() => parseCsv('a,b,c\n1,2,3\n'), /unrecognised/);
});

// ---------------------------------------------------------------- validation: each defect class from the handoff
const row = (date, o, h, l, c, v = 1000) => ({ date, open: o, high: h, low: l, close: c, volume: v });

test('validate: catches the defect types seen in the Nasdaq file (invented rows)', () => {
  const rows = [
    row('2023-06-01', 21, 22, 20.5, 21.5),
    row('2023-06-02', 21.5, 22, 21, 21.6),
    row('2023-06-05', 21.75, 21.44, 21.0, 21.2),           // high below open
    row('2023-06-06', 21.2, 22.0, 21.0, 21.9, 9999999),     // placeholder volume
    row('2023-06-07', 21.9, 21.9, 21.9, 21.9, NaN),         // flat, no volume
    row('2023-06-07', 21.9, 22.5, 21.5, 22.0),              // duplicate date
    row('2023-06-10', 22, 23, 21, 22),                      // Saturday
  ];
  rows[4].volumeRaw = 'N/A';
  const v = validateBars(rows);
  const codes = (list) => list.map((x) => `${x.date}:${x.code}`);
  assert.ok(codes(v.errors).includes('2023-06-05:high_below_open_or_close'));
  assert.ok(codes(v.errors).includes('2023-06-07:not_a_real_bar'));
  assert.ok(codes(v.errors).includes('2023-06-07:duplicate_date'));
  assert.ok(codes(v.errors).includes('2023-06-10:bar_on_closed_day'));
  assert.ok(codes(v.errors).includes('2023-06-08:missing_trading_day'));
  assert.ok(codes(v.warnings).includes('2023-06-06:placeholder_volume'));
});
test('validate: stale close with a wide range is flagged; a big move is flagged for split review', () => {
  const rows = [row('2026-07-30', 100, 104, 96, 114.72), row('2026-07-31', 100, 130, 90, 114.72), row('2026-08-03', 114, 400, 100, 380)];
  const v = validateBars(rows, { calendar: false });
  assert.ok(v.warnings.some((w) => w.code === 'close_equals_prev_close' && w.date === '2026-07-31'));
  assert.ok(v.warnings.some((w) => w.code === 'big_move' && w.date === '2026-08-03'));
});
test('validate: a clean series passes with no errors', () => {
  const dates = tradingDays('2024-03-04', '2024-03-15');
  const rows = dates.map((d, i) => row(d, 10 + i, 11 + i, 9 + i, 10.5 + i));
  assert.equal(validateBars(rows).errors.length, 0);
});

// ---------------------------------------------------------------- splits
test('applySplits: forward 3-for-1 divides earlier prices; reverse 1-for-10 multiplies them', () => {
  const rows = [row('2020-01-02', 30, 33, 27, 30), row('2020-01-03', 10, 11, 9, 10)];
  const f = applySplits(rows, [{ date: '2020-01-03', ratio: 3 }]);
  near(f[0].close, 10, 1e-12); near(f[1].close, 10, 1e-12);
  const r = applySplits(rows, [{ date: '2020-01-03', ratio: 0.1 }]);
  near(r[0].close, 300, 1e-12);
  // two splits compound for bars before both
  const both = applySplits([row('2019-01-02', 60, 60, 60, 60), ...rows], [{ date: '2020-01-02', ratio: 2 }, { date: '2020-01-03', ratio: 3 }]);
  near(both[0].close, 10, 1e-12);
});
test('splitCandidates: flags a clean 3x price drop but not a 50% rise', () => {
  const rows = [row('2020-01-02', 30, 31, 29, 30), row('2020-01-03', 10, 10.5, 9.5, 10), row('2020-01-06', 15, 15.5, 14.5, 15)];
  const c = splitCandidates(rows);
  assert.equal(c.length, 1); assert.equal(c[0].date, '2020-01-03'); assert.match(c[0].nearestSplit, /3-for-1/);
});
test('mergeSources: highest priority wins per date', () => {
  const a = { name: 'A', rows: [row('2020-01-02', 1, 2, 1, 2), row('2020-01-03', 1, 2, 1, 2)] };
  const b = { name: 'B', rows: [row('2020-01-02', 9, 9, 9, 9), row('2020-01-01', 5, 5, 5, 5)] };
  const m = mergeSources([a, b]);
  assert.deepEqual(m.rows.map((r) => r.date), ['2020-01-01', '2020-01-02', '2020-01-03']);
  assert.equal(m.provenance['2020-01-02'], 'A'); assert.equal(m.provenance['2020-01-01'], 'B');
});

// ---------------------------------------------------------------- reconcile
test('reconcile: reports field stats, missing dates and a sustained scale shift', () => {
  const dates = tradingDays('2024-01-02', '2024-03-29');
  const a = dates.map((d, i) => row(d, 10, 11, 9, 10 + (i % 3) * 0.001));
  // b: same prices, but x3 for the first half (a split adjustment disagreement); one date missing; one 2% outlier
  const half = Math.floor(dates.length / 2);
  const b = dates.map((d, i) => { const k = i < half ? 3 : 1; return row(d, 10 * k, 11 * k, 9 * k, (10 + (i % 3) * 0.001) * k); })
    .filter((r) => r.date !== dates[5]);
  const rec = reconcile(a, b);
  assert.equal(rec.onlyInA.length, 1); assert.equal(rec.onlyInA[0], dates[5]);
  assert.equal(rec.scaleShifts.length, 1);
  near(rec.scaleShifts[0].factor, 3, 1e-9);
  assert.ok(rec.fields.close.over1pct > 0);
});
test('reconcile: identical sources agree exactly', () => {
  const dates = tradingDays('2024-01-02', '2024-02-15');
  const a = dates.map((d) => row(d, 10, 11, 9, 10));
  const rec = reconcile(a, a.map((r) => ({ ...r })));
  assert.equal(rec.fields.close.maxPct, 0); assert.equal(rec.fields.close.over0_5pct, 0); assert.equal(rec.scaleShifts.length, 0);
});

// ---------------------------------------------------------------- metrics
test('maxDrawdown: peak, trough, recovery on a hand series', () => {
  const s = [100, 110, 99, 105, 121].map((e, i) => ({ date: `2020-01-0${i + 2}`, equity: e }));
  const dd = maxDrawdown(s, 100);
  near(dd.depth, -0.1, 1e-12);
  assert.equal(dd.peakDate, '2020-01-03'); assert.equal(dd.troughDate, '2020-01-04'); assert.equal(dd.recoveryDate, '2020-01-06');
});
test('maxDrawdown: unrecovered drawdown has null recovery; start capital counts as the first peak', () => {
  const s = [90, 80, 85].map((e, i) => ({ date: `2020-01-0${i + 2}`, equity: e }));
  const dd = maxDrawdown(s, 100);
  near(dd.depth, -0.2, 1e-12); assert.equal(dd.recoveryDate, null);
});
test('computeMetrics: CAGR, total return, worst day, calendar years', () => {
  const s = [{ date: '2019-12-30', equity: 110 }, { date: '2019-12-31', equity: 120 }, { date: '2020-01-02', equity: 90 }, { date: '2020-12-31', equity: 144 }];
  const m = computeMetrics(s, 100);
  near(m.totalReturn, 0.44, 1e-12); near(m.finalEquity, 144, 1e-12);
  assert.equal(m.worstDay.date, '2020-01-02'); near(m.worstDay.ret, 90 / 120 - 1, 1e-12);
  const y = calendarYearReturns(s, 100);
  near(y[0].ret, 0.2, 1e-12); near(y[1].ret, 144 / 120 - 1, 1e-12);
  const yrs = (Date.UTC(2020, 11, 31) - Date.UTC(2019, 11, 30)) / 86400000 / 365.25;
  near(m.cagr, Math.pow(1.44, 1 / yrs) - 1, 1e-12);
});
test('computeMetrics: sharpe is mean/std*sqrt(252) with rf = 0', () => {
  const eq = [100, 101, 100, 102, 101, 103]; // arbitrary
  const s = eq.map((e, i) => ({ date: `2020-01-${String(i + 2).padStart(2, '0')}`, equity: e }));
  const r = eq.map((e, i) => e / (i ? eq[i - 1] : 100) - 1);
  const m = r.reduce((a, b) => a + b, 0) / r.length;
  const sd = Math.sqrt(r.reduce((a, b) => a + (b - m) ** 2, 0) / (r.length - 1));
  near(computeMetrics(s, 100).sharpe, (m / sd) * Math.sqrt(252), 1e-9);
});
