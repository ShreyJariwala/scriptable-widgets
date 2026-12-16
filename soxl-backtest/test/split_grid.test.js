'use strict';
// verify/split_grid_check.js on SYNTHETIC prices: cent-quoted "originals" divided by known split factors,
// rounded to 6 decimals the way a vendor CSV is. Nothing here is SOXL data.
const test = require('node:test');
const assert = require('node:assert/strict');
const { makeSeries } = require('./synth');
const { checkSplits } = require('../verify/split_grid_check');

const orig = makeSeries({ seed: 31, n: 900, start: 38, vol: 0.03, drift: 0 }).map((b) => ({
  date: b.date, open: +b.open.toFixed(2), high: +b.high.toFixed(2), low: +b.low.toFixed(2), close: +b.close.toFixed(2),
}));
const D1 = orig[300].date, D2 = orig[620].date; // splits: ratio 4 on D1, ratio 15 on D2
const r6 = (v) => +v.toFixed(6);
const adjusted = orig.map((b) => { const F = (b.date < D1 ? 4 * 15 : b.date < D2 ? 15 : 1); return { date: b.date, open: r6(b.open / F), high: r6(b.high / F), low: r6(b.low / F), close: r6(b.close / F) }; });
const run = (splits) => checkSplits(adjusted, splits);
const allPass = (r) => r.segments.every((s) => s.verdict === 'PASS') && r.edges.every((e) => e.verdict === 'PASS');

test('correct split dates and ratios pass, with each boundary pinned to the day before the split', () => {
  const r = run([{ date: D1, ratio: 4 }, { date: D2, ratio: 15 }]);
  assert.ok(allPass(r), JSON.stringify(r.segments.map((s) => s.verdict)) + JSON.stringify(r.edges.map((e) => e.verdict)));
  assert.deepEqual(r.segments.map((s) => s.expectedFactor), [60, 15, 1]);
  assert.equal(r.edges[0].lastPreSplitRowNotFittingNewFactor, orig[299].date);
  assert.equal(r.edges[1].lastPreSplitRowNotFittingNewFactor, orig[619].date);
});

test('a wrong ratio is rejected and the data implies the true factor', () => {
  const r = run([{ date: D1, ratio: 3 }, { date: D2, ratio: 15 }]);
  assert.match(r.segments[0].verdict, /^FAIL \(data implies factor 60\)/);
  assert.equal(r.segments[0].smallestFittingK, 60);
});

test('a claimed date that is too late or too early is rejected', () => {
  const late = run([{ date: orig[308].date, ratio: 4 }, { date: D2, ratio: 15 }]);
  assert.ok(!allPass(late) && late.edges[0].verdict.startsWith('FAIL'), 'late date');
  const early = run([{ date: orig[291].date, ratio: 4 }, { date: D2, ratio: 15 }]);
  assert.ok(!allPass(early), 'early date');
});

test('an invented extra split is rejected; claiming no splits fails on the unadjusted history', () => {
  assert.ok(!allPass(run([{ date: D1, ratio: 4 }, { date: D2, ratio: 15 }, { date: orig[800].date, ratio: 2 }])));
  const none = run([]);
  assert.match(none.segments[0].verdict, /^FAIL \(data implies factor 60\)/); // the adjusted history is not on cents at factor 1; it needs 60
});

test('a source with too few decimals is reported inconclusive for large factors, never a false pass', () => {
  const coarse = adjusted.map((b) => ({ date: b.date, open: +b.open.toFixed(4), high: +b.high.toFixed(4), low: +b.low.toFixed(4), close: +b.close.toFixed(4) }));
  const r = checkSplits(coarse, [{ date: D1, ratio: 4 }, { date: D2, ratio: 15 }], { tol: 2e-4 });
  assert.ok(r.segments.every((s) => s.verdict !== 'PASS' || s.expectedFactor === 1 || s.hitRateAtExpected >= 0.995));
});
