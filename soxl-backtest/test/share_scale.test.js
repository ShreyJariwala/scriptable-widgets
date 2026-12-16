'use strict';
// shareScale: split-adjusted shares per share actually held. Whole-share rounding and the 30-share hybrid
// threshold are about real shares, so a price series adjusted for later splits must not flip the rule.
// Prices are SYNTHETIC (test/synth.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const A = require('../src/engine');
const B = require('../verify/independent');
const { SERIES, makeSeries } = require('./synth');

const near = (x, y, m) => assert.ok(Math.abs(x - y) <= 1e-9 * Math.max(1, Math.abs(x), Math.abs(y)), `${m}: ${x} vs ${y}`);
const state = (o) => ({ baseline: 50, shares: 100, ocr: 50, atr: 0.05, prevClose: 0.65, ...o });

test('planOrders: the hybrid threshold counts real shares, and whole-share rounding floors in real shares', () => {
  // 100 adjusted shares is over the 30 threshold on its own, but is 1.67 real shares at scale 60
  assert.equal(A.planOrders(state({}), {}).whole, true);
  assert.equal(A.planOrders(state({ scale: 60 }), {}).whole, false);
  assert.equal(A.planOrders(state({ shares: 30 * 60, scale: 60 }), {}).whole, true, 'exactly 30 real shares');
  assert.equal(A.planOrders(state({ shares: 30 * 60 - 1, scale: 60 }), {}).whole, false);
  for (const impl of [A, B]) {
    // forced whole rounding with scale 60: quantities are multiples of 60 adjusted shares
    const p = impl.planOrders(state({ scale: 60, shares: 10000, ocr: 5000, baseline: 5000, atr: 0.05, prevClose: 0.65 }), { rounding: 'whole', baseline: 5000, capital: 10000 });
    assert.equal(Math.round(p.buyQty), 480, 'raw 480.8 adjusted shares floors to 8 real shares');
    assert.equal(Math.round(p.sellQty), 360, 'raw 366.3 floors to 6 real shares');
  }
  // same answers from both implementations on the same state
  for (const scale of [1, 15, 60]) for (const rounding of ['hybrid', 'whole', 'fractional']) {
    const st = state({ scale, shares: 4000, ocr: 40, baseline: 500, atr: 0.2 });
    const a = A.planOrders(st, { rounding, baseline: 500, capital: 600 }), b = B.planOrders(st, { rounding, baseline: 500, capital: 600 });
    for (const k of ['buyQty', 'sellQty', 'E', 'T']) near(a[k], b[k], `${rounding} scale ${scale} ${k}`);
  }
});

test('opening purchase: day-one rounding uses real shares', () => {
  const bars = [{ date: '2010-03-11', open: 0.6605, high: 0.67, low: 0.64, close: 0.66, shareScale: 60 }, ...makeSeries({ n: 30, seed: 3 }).slice(1)];
  const withScale = A.runBacktest(bars, {}).fills[0].qty;
  near(withScale, 50 / 0.6605, 'fractional: 1.26 real shares');
  const noScale = A.runBacktest(bars.map(({ shareScale, ...b }) => b), {}).fills[0].qty;
  assert.equal(noScale, Math.floor(50 / 0.6605), 'unscaled, 75.7 shares looks like >= 30 and is floored');
  // whole mode with scale 60: 1 real share = 60 adjusted shares
  assert.equal(A.runBacktest(bars, { rounding: 'whole' }).fills[0].qty, 60);
  assert.equal(B.runBacktest(bars, { rounding: 'whole' }).fills[0].qty, 60);
});

test('hybrid with the right scale is exactly fractional while real shares stay under 30; without it the answer differs', () => {
  const adj = makeSeries({ seed: 41, n: 700, start: 0.6, vol: 0.04, drift: 0.001 }); // prices around $0.6: ~80 adjusted shares for $50
  const scaled = adj.map((b) => ({ ...b, shareScale: 60 }));
  const hy = A.runBacktest(scaled, { rounding: 'hybrid' }), fr = A.runBacktest(scaled, { rounding: 'fractional' });
  assert.deepEqual(hy.fills.map((f) => [f.i, f.side, f.qty]), fr.fills.map((f) => [f.i, f.side, f.qty]));
  const naive = A.runBacktest(adj, { rounding: 'hybrid' });
  assert.notDeepEqual(naive.fills.map((f) => f.qty), fr.fills.map((f) => f.qty), 'the unscaled run floors in adjusted shares and so trades differently');
  assert.ok(Math.max(...hy.days.map((d) => d.shares)) / 60 < 30, 'fixture keeps real shares under 30');
});

test('engine and independent implementation agree on series carrying a changing shareScale', () => {
  let fills = 0;
  for (const [name, make] of Object.entries(SERIES)) {
    const base = make();
    const n = base.length;
    // 60 for the first third, 15 for the second, 1 after, as a vendor-adjusted file would carry it
    const bars = base.map((b, i) => ({ ...b, shareScale: i < n / 3 ? 60 : i < (2 * n) / 3 ? 15 : 1 }));
    for (const cfg of [{}, { rounding: 'whole' }, { rounding: 'fractional' }, { slippageBps: 20 }, { baseline: 5000, capital: 10000, rounding: 'whole' }, { baseline: 5000, capital: 10000, wholeThreshold: 30, slippageBps: 10 }, { wholeThreshold: 1 }]) {
      const a = A.runBacktest(bars, cfg), b = B.runBacktest(bars, cfg);
      assert.equal(a.fills.length, b.fills.length, `${name} ${JSON.stringify(cfg)} fill count`);
      a.fills.forEach((x, k) => { const y = b.fills[k]; assert.ok(x.i === y.i && x.side === y.side, `${name} fill ${k}`); for (const f of ['qty', 'price', 'income']) near(x[f], y[f], `${name} ${JSON.stringify(cfg)} fill ${k} ${f}`); });
      a.days.forEach((d, i) => { for (const f of ['shares', 'ocr', 'banked', 'equity']) near(d[f], b.days[i][f], `${name} ${JSON.stringify(cfg)} day ${i} ${f}`); });
      fills += a.fills.length;
    }
  }
  assert.ok(fills > 500, 'the comparison traded');
});

test('a non-positive shareScale is refused', () => {
  const bars = makeSeries({ n: 40, seed: 2 }).map((b, i) => (i === 7 ? { ...b, shareScale: 0 } : b));
  assert.throws(() => A.runBacktest(bars, {}), /shareScale must be positive/);
  assert.throws(() => A.planOrders(state({ scale: -1 }), {}), /scale must be positive/);
});
