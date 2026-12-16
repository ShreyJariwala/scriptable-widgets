'use strict';
// Reconciles src/engine.js against verify/independent.js (written from SPEC.md alone, by a separate
// pass that never saw src/). Any disagreement is either a bug in one of them or a gap in the spec.
const test = require('node:test');
const assert = require('node:assert/strict');
const A = require('../src/engine');
const B = require('../verify/independent');
const { SERIES, mulberry32 } = require('./synth');
const { GRID, combos } = require('../src/sensitivity');

const TOL_ABS = 1e-7;
const close = (x, y) => Math.abs(x - y) <= TOL_ABS * Math.max(1, Math.abs(x), Math.abs(y));

function compareRuns(bars, cfg, label) {
  const a = A.runBacktest(bars, cfg), b = B.runBacktest(bars, cfg);
  assert.equal(a.days.length, b.days.length, `${label}: day count`);
  assert.equal(a.fills.length, b.fills.length, `${label}: fill count ${a.fills.length} vs ${b.fills.length}`);
  for (let k = 0; k < a.fills.length; k++) {
    const x = a.fills[k], y = b.fills[k];
    assert.ok(x.i === y.i && x.side === y.side, `${label}: fill ${k} differs in bar/side: ${JSON.stringify(x)} vs ${JSON.stringify(y)}`);
    for (const f of ['qty', 'price', 'income']) assert.ok(close(x[f], y[f]), `${label}: fill ${k} (${x.side}@${x.date}) ${f} ${x[f]} vs ${y[f]}`);
    if (x.limit !== null || y.limit !== null) assert.ok(close(x.limit, y.limit), `${label}: fill ${k} limit ${x.limit} vs ${y.limit}`);
  }
  for (let i = 0; i < a.days.length; i++) {
    for (const f of ['shares', 'ocr', 'banked', 'health', 'equity', 'equityExBanked', 'baselineUsed']) {
      assert.ok(close(a.days[i][f], b.days[i][f]), `${label}: day ${i} ${f} ${a.days[i][f]} vs ${b.days[i][f]}`);
    }
  }
  return a.fills.length;
}

const EDGE_CONFIGS = [
  {}, { atrMethod: 'wilder' }, { atrWindow: 10 }, { atrWindow: 20 }, { M: 0.25 }, { M: 0.75 },
  { buyFactorMode: 'plus25' }, { fillOrder: 'buyFirst' }, { fillOrder: 'sellFirst' },
  { slippageBps: 10 }, { slippageBps: 25 }, { rounding: 'whole' }, { rounding: 'fractional' },
  { incomeMode: 'reinvested' }, { baseline: 5000, capital: 10000, rounding: 'whole' }, // dollars scaled up so whole shares actually trade
  { baseline: 5000, capital: 10000, rounding: 'hybrid', wholeThreshold: 30, slippageBps: 25 },
  { baseline: 20, capital: 100 }, { baseline: 90, capital: 100 },
];

for (const [name, make] of Object.entries(SERIES)) {
  test(`engines agree on synthetic '${name}': ${EDGE_CONFIGS.length} hand-picked configs`, () => {
    const bars = make();
    let totalFills = 0;
    for (const cfg of EDGE_CONFIGS) totalFills += compareRuns(bars, cfg, `${name} ${JSON.stringify(cfg)}`);
    assert.ok(totalFills > 50, 'the comparison should exercise real trading, not just empty runs');
  });
}

// SPEC section 9 (opt-in extensions): scaled baseline and "income only near the equity high".
// Core combinations, then each one crossed with a rounding / slippage / fill-order / ATR variation.
const EXT_CORE = [
  { baselineMode: 'scaled' },
  { incomeWhen: 'nearHigh' },
  { baselineMode: 'scaled', baseline: 70, incomeWhen: 'nearHigh', incomeHighTol: 0.1 },
];
const EXT_VARIATIONS = [{ rounding: 'whole' }, { slippageBps: 20 }, { fillOrder: 'buyFirst' }, { atrMethod: 'wilder' }];
const EXT_CONFIGS = [
  { baselineMode: 'scaled' }, { baselineMode: 'scaled', baseline: 70 }, { baselineMode: 'scaled', baseline: 90 },
  { baselineMode: 'scaled', incomeMode: 'reinvested' },
  { incomeWhen: 'nearHigh' }, { incomeWhen: 'nearHigh', incomeHighTol: 0.2 }, { incomeWhen: 'nearHigh', incomeHighTol: 0 },
  { baselineMode: 'scaled', baseline: 70, incomeWhen: 'nearHigh', incomeHighTol: 0.1 },
  // explicit 'fixed' / 'always' must be the card
  { baselineMode: 'fixed', incomeWhen: 'always' },
  // nearHigh has no effect under reinvested, scaled still does
  { incomeWhen: 'nearHigh', incomeMode: 'reinvested' }, { baselineMode: 'scaled', incomeWhen: 'nearHigh', incomeMode: 'reinvested' },
  // dollars scaled up so whole shares actually trade
  { baselineMode: 'scaled', baseline: 5000, capital: 10000, rounding: 'whole' },
  { baselineMode: 'scaled', baseline: 7000, capital: 10000, rounding: 'hybrid', incomeWhen: 'nearHigh', incomeHighTol: 0.1, slippageBps: 25 },
  { incomeWhen: 'nearHigh', baseline: 5000, capital: 10000, rounding: 'whole' },
];
for (const core of EXT_CORE) for (const v of EXT_VARIATIONS) EXT_CONFIGS.push({ ...core, ...v });

for (const [name, make] of Object.entries(SERIES)) {
  test(`engines agree on synthetic '${name}' for SPEC section 9 extensions: ${EXT_CONFIGS.length} configs`, () => {
    const bars = make();
    let totalFills = 0;
    for (const cfg of EXT_CONFIGS) totalFills += compareRuns(bars, cfg, `${name} ${JSON.stringify(cfg)}`);
    assert.ok(totalFills > 50, 'the comparison should exercise real trading, not just empty runs');
  });
}

test('section 9 options are not no-ops on the synthetic series (so the comparison above is not vacuous)', () => {
  const zeroIncomeSells = (r) => r.fills.filter((f) => f.side === 'sell' && f.income === 0).length;
  let incomeWithheldSomewhere = false;
  for (const [name, make] of Object.entries(SERIES)) {
    const bars = make();
    const base = B.runBacktest(bars, {});
    const scaled = B.runBacktest(bars, { baselineMode: 'scaled' });
    const used = new Set(scaled.days.map((d) => d.baselineUsed));
    assert.ok(used.size > 1, `${name}: scaled baselineUsed should vary over the run`);
    assert.equal(scaled.days[0].baselineUsed, 50, `${name}: B[0] is the baseline`);
    assert.ok(base.days.every((d) => d.baselineUsed === 50), `${name}: fixed baselineUsed is always the baseline`);
    const near = B.runBacktest(bars, { incomeWhen: 'nearHigh', incomeHighTol: 0 });
    if (zeroIncomeSells(near) > zeroIncomeSells(base)) incomeWithheldSomewhere = true;
  }
  assert.ok(incomeWithheldSomewhere, 'nearHigh with tolerance 0 should withhold income on at least one series');
});

test('both engines reject invalid section 9 config values', () => {
  const bars = SERIES.rally().slice(0, 40);
  for (const bad of [
    { baselineMode: 'bogus' }, { incomeWhen: 'bogus' },
    { incomeHighTol: 1 }, { incomeHighTol: -0.01 }, { incomeHighTol: 'x' }, { incomeHighTol: NaN },
  ]) {
    for (const [label, impl] of [['engine', A], ['independent', B]]) {
      assert.throws(() => impl.runBacktest(bars, bad), `${label} should throw for ${JSON.stringify(bad)}`);
    }
  }
  for (const ok of [{ incomeHighTol: 0 }, { incomeHighTol: 0.999 }]) {
    for (const [label, impl] of [['engine', A], ['independent', B]]) {
      assert.doesNotThrow(() => impl.runBacktest(bars, ok), `${label} should accept ${JSON.stringify(ok)}`);
    }
  }
});

test('engines agree across a seeded random sample of the full sensitivity grid x all series', () => {
  const rnd = mulberry32(2026);
  const all = [...combos(GRID)];
  const bars = Object.values(SERIES).map((m) => m());
  let runs = 0, fills = 0;
  for (let k = 0; k < 120; k++) {
    const cfg = all[Math.floor(rnd() * all.length)];
    const b = bars[k % bars.length];
    fills += compareRuns(b, cfg, `grid#${k} ${JSON.stringify(cfg)}`);
    runs++;
  }
  assert.equal(runs, 120); assert.ok(fills > 500);
});

test('planOrders agrees on 3,000 random states (fractional and whole branches, tight and ample cash)', () => {
  const rnd = mulberry32(77);
  const cfgs = [{}, { rounding: 'whole' }, { rounding: 'fractional' }, { buyFactorMode: 'plus25' }, { slippageBps: 25 }, { M: 0.75 }];
  let compared = 0;
  for (let k = 0; k < 3000; k++) {
    const baseline = [50, 500, 10000][k % 3];
    const prevClose = 0.2 + rnd() * 200;
    const shares = (baseline / prevClose) * (0.2 + rnd() * 3);
    const atr = prevClose * (0.005 + rnd() * 0.25);
    const ocr = baseline * rnd() * 1.4;
    const cfg = { baseline, capital: baseline * 2, ...cfgs[k % cfgs.length] };
    const s = { baseline, shares, ocr, atr, prevClose };
    const x = A.planOrders(s, cfg), y = B.planOrders(s, cfg);
    for (const f of ['E', 'atrPct', 'T', 'H', 'buyFactor', 'sellLimit', 'buyQty', 'sellQty']) {
      assert.ok(close(x[f], y[f]), `state ${JSON.stringify(s)} cfg ${JSON.stringify(cfg)}: ${f} ${x[f]} vs ${y[f]}`);
    }
    if (x.buyLimit > 0 || y.buyLimit > 0) assert.ok(close(x.buyLimit, y.buyLimit), `buyLimit ${x.buyLimit} vs ${y.buyLimit}`);
    compared++;
  }
  assert.equal(compared, 3000);
});

test('incomeSplit agrees across the health range, including the 50% discontinuity', () => {
  for (const H of [0, 0.1, 0.35, 0.4999, 0.5, 0.51, 0.75, 0.9, 1]) {
    const x = A.incomeSplit(H, 123.45, {}), y = B.incomeSplit(H, 123.45, {});
    assert.ok(close(x.income, y.income) && close(x.kept, y.kept), `H=${H}: ${JSON.stringify(x)} vs ${JSON.stringify(y)}`);
  }
});
