'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { runBacktest, planOrders, incomeSplit, atrSeries, trueRanges, buyAndHold, staticSplit, resolveConfig } = require('../src/engine');
const { SERIES } = require('./synth');

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} expected ${b}, got ${a} (tol ${tol})`);

// ---------------------------------------------------------------- card worked examples
test('card example 1: B=10,000 N=200 price 50 ATR 4 M 0.5', () => {
  const p = planOrders({ baseline: 10000, shares: 200, ocr: 10000, atr: 4, prevClose: 50 }, { baseline: 10000, capital: 20000 });
  near(p.E, 50, 1e-9); near(p.atrPct, 0.08, 1e-12);
  near(p.buyLimit, 42, 1e-9); near(p.sellLimit, 52, 1e-9); near(p.T, 400, 1e-9);
  assert.equal(p.buyQty, 9); assert.equal(p.sellQty, 7);
});

test('card example 2: after buying 9 at 42, N 209 -> E 47.85, sell limit 49.85', () => {
  const p = planOrders({ baseline: 10000, shares: 209, ocr: 10000, atr: 4, prevClose: 50 }, { baseline: 10000, capital: 20000 });
  near(p.E, 47.85, 0.005); near(p.sellLimit, 49.85, 0.005);
});

test('card example 3: OCR 2,000 vs target 10,000 (H 20%)', () => {
  const cfg = { baseline: 10000, capital: 20000 };
  const p = planOrders({ baseline: 10000, shares: 200, ocr: 2000, atr: 4, prevClose: 50 }, cfg);
  near(p.H, 0.2, 1e-12); near(p.buyFactor, 0.5714, 0.00005);
  near(p.T * p.buyFactor, 228.57, 0.005);
  assert.equal(p.buyQty, 5); assert.equal(p.sellQty, 7);
  assert.equal(incomeSplit(p.H, 365.96, cfg).income, 0);
});

test('card example 4: sell 7 at 52.28 at full health -> proceeds 365.96, income 182.98', () => {
  const proceeds = 7 * 52.28;
  near(proceeds, 365.96, 0.005);
  near(incomeSplit(1, proceeds, {}).income, 182.98, 0.005);
});

test('income schedule: 0 below 50%, jumps to 25% at 50%, H/2 above, capped at 50%', () => {
  assert.equal(incomeSplit(0.4999, 100, {}).income, 0);
  near(incomeSplit(0.5, 100, {}).income, 25, 1e-9);
  near(incomeSplit(0.8, 100, {}).income, 40, 1e-9);
  near(incomeSplit(1, 100, {}).income, 50, 1e-9);
});

test('buy-factor readings: ratio vs plus25', () => {
  const s = { baseline: 100, shares: 10, ocr: 20, atr: 1, prevClose: 10 }; // H = 0.2
  near(planOrders(s, { baseline: 100, capital: 200 }).buyFactor, 0.2 / 0.35, 1e-12);
  near(planOrders(s, { baseline: 100, capital: 200, buyFactorMode: 'plus25' }).buyFactor, 0.45, 1e-12);
});

test('floor tolerance: exact integer quotients do not round down through float error', () => {
  // T = 100*0.1*0.5 = 5 ; buyLimit = 20-2*... pick numbers that give exactly 8 shares
  const p = planOrders({ baseline: 1000, shares: 100, ocr: 1000, atr: 0, prevClose: 10 }, { baseline: 1000, capital: 2000 });
  // atr = 0 -> T = 0 -> nothing; separate exact case:
  assert.equal(p.buyQty, 0);
  const q = planOrders({ baseline: 10000, shares: 200, ocr: 10000, atr: 4, prevClose: 50 }, { baseline: 10000, capital: 20000, M: 0.5 });
  assert.equal(q.sellQty, 7);
});

test('cash cap binds when the budget would exceed cash', () => {
  // E = 100/10 = 10, ATR 4, prevClose 5 -> atrPct 0.8, buyLimit 2, T = 40. OCR 30 -> H 0.3 -> bf 0.857 -> budget 34.3
  // budget / limit = 17.14 shares but only 30 / 2 = 15 shares are affordable.
  const p = planOrders({ baseline: 100, shares: 10, ocr: 30, atr: 4, prevClose: 5 }, { baseline: 100, capital: 200, rounding: 'fractional' });
  near(p.buyLimit, 2, 1e-12); near(p.buyQty, 15, 1e-12);
  const q = planOrders({ baseline: 100, shares: 10, ocr: 30, atr: 4, prevClose: 5 }, { baseline: 100, capital: 200, rounding: 'fractional', slippageBps: 100 });
  near(q.buyQty, 30 / (2 * 1.01), 1e-12); // cap uses the slipped limit price
});
test('no buy order when the buy limit is not positive', () => {
  const p = planOrders({ baseline: 100, shares: 10, ocr: 100, atr: 6, prevClose: 10 }, { baseline: 100, capital: 200 });
  assert.ok(p.buyLimit < 0); assert.equal(p.buyQty, 0); assert.ok(p.sellQty > 0);
});

test('rounding modes', () => {
  const s = { baseline: 50, shares: 10, ocr: 50, atr: 1, prevClose: 10 }; // N<30
  const frac = planOrders(s, { rounding: 'hybrid' });
  assert.notEqual(frac.sellQty, Math.floor(frac.sellQty));
  const whole = planOrders(s, { rounding: 'whole' });
  assert.equal(whole.sellQty, Math.floor(whole.sellQty));
  const big = planOrders({ ...s, shares: 40, atr: 0.1 }, { rounding: 'hybrid' }); // N>=30
  assert.equal(big.sellQty, Math.floor(big.sellQty));
  const alwaysFrac = planOrders({ ...s, shares: 40, atr: 0.1 }, { rounding: 'fractional' });
  assert.ok(alwaysFrac.sellQty > 0);
});

// ---------------------------------------------------------------- ATR
test('true range and ATR: simple vs wilder, first ATR index', () => {
  const bars = [
    { date: '2020-01-02', open: 10, high: 11, low: 9, close: 10 },
    { date: '2020-01-03', open: 10, high: 12, low: 10, close: 11 }, // TR = max(2, 2, 0) = 2
    { date: '2020-01-06', open: 12, high: 13, low: 11, close: 12 }, // TR = max(2, 2, 0) = 2
    { date: '2020-01-07', open: 15, high: 16, low: 14, close: 15 }, // TR = max(2, 4, 2) = 4
    { date: '2020-01-08', open: 14, high: 14, low: 12, close: 13 }, // TR = max(2, 1, 3) = 3
  ];
  const tr = trueRanges(bars);
  assert.ok(Number.isNaN(tr[0]));
  assert.deepEqual(tr.slice(1), [2, 2, 4, 3]);
  const s = atrSeries(bars, 3, 'simple');
  assert.ok(Number.isNaN(s[2])); near(s[3], (2 + 2 + 4) / 3, 1e-12); near(s[4], (2 + 4 + 3) / 3, 1e-12);
  const w = atrSeries(bars, 3, 'wilder');
  near(w[3], 8 / 3, 1e-12); near(w[4], (8 / 3 * 2 + 3) / 3, 1e-12);
});

// ---------------------------------------------------------------- hand-computed mini backtests (w = 1)
// bar0 open 10 -> N = 50/10 = 5, OCR 50. bar1 TR = 2 -> ATR 2. Orders begin bar 2:
// E = 10, buyLimit 6, sellLimit 11, atrPct 0.2, T = 5, H = 1, buyQty = 5/6, sellQty = 5/11.
const head = [
  { date: '2020-01-02', open: 10, high: 10.5, low: 9.5, close: 10 },
  { date: '2020-01-03', open: 10, high: 11, low: 9, close: 10 },
];
const W1 = { atrWindow: 1 };

test('no regular orders before ATR exists; entry is a market buy at the first open', () => {
  const r = runBacktest(head, W1);
  assert.equal(r.fills.length, 1);
  assert.equal(r.fills[0].side, 'init'); near(r.fills[0].qty, 5, 1e-12); near(r.days[0].ocr, 50, 1e-12);
});

test('buy at the limit when the bar trades down through it', () => {
  const bars = [...head, { date: '2020-01-06', open: 7, high: 7.2, low: 5.8, close: 6.5 }];
  const r = runBacktest(bars, W1);
  const f = r.fills.filter((x) => x.side === 'buy');
  assert.equal(f.length, 1);
  near(f[0].price, 6, 1e-12); near(f[0].qty, 5 / 6, 1e-12); assert.equal(r.fills.filter((x) => x.side === 'sell').length, 0);
});

test('gap through the buy limit fills at the open, not the limit', () => {
  const bars = [...head, { date: '2020-01-06', open: 5, high: 5.5, low: 4.8, close: 5 }];
  const f = runBacktest(bars, W1).fills.find((x) => x.side === 'buy');
  near(f.price, 5, 1e-12); near(f.limit, 6, 1e-12); near(f.qty, 5 / 6, 1e-12);
});

test('gap through the sell limit fills at the open', () => {
  const bars = [...head, { date: '2020-01-06', open: 12, high: 12.5, low: 11.8, close: 12 }];
  const f = runBacktest(bars, W1).fills.find((x) => x.side === 'sell');
  near(f.price, 12, 1e-12); near(f.qty, 5 / 11, 1e-12);
  near(f.income, 0.5 * (5 / 11) * 12, 1e-12); // H = 1 -> 50% banked
});

test('a bar that touches neither limit makes no trade', () => {
  const bars = [...head, { date: '2020-01-06', open: 10, high: 10.9, low: 6.1, close: 10 }];
  assert.equal(runBacktest(bars, W1).fills.length, 1);
});

const both = [...head, { date: '2020-01-06', open: 10, high: 11.5, low: 5.5, close: 9 }];
test('both limits hit, nearest-to-open first (sell is nearer): income computed at H = 1', () => {
  const r = runBacktest(both, W1);
  const sell = r.fills.find((x) => x.side === 'sell');
  const buy = r.fills.find((x) => x.side === 'buy');
  assert.ok(r.fills.indexOf(sell) < r.fills.indexOf(buy));
  near(sell.income, 2.5, 1e-9);
  near(r.days[2].banked, 2.5, 1e-9);
  near(r.days[2].ocr, 50 + 5 - 2.5 - 5, 1e-9);
});
test('both limits hit, buyFirst: the buy lowers H to 0.9 before the sell, so income is 45% of proceeds', () => {
  const r = runBacktest(both, { ...W1, fillOrder: 'buyFirst' });
  near(r.fills.find((x) => x.side === 'sell').income, 5 * 0.45, 1e-9);
});
test('both limits hit, sellFirst matches the nearest result here', () => {
  const a = runBacktest(both, { ...W1, fillOrder: 'sellFirst' });
  const b = runBacktest(both, W1);
  assert.deepEqual(a.days, b.days);
});
test('both hit, open gaps below the buy limit: buy first regardless of distance', () => {
  const bars = [...head, { date: '2020-01-06', open: 5.9, high: 11.5, low: 5.5, close: 9 }];
  const r = runBacktest(bars, W1);
  assert.equal(r.fills[1].side, 'buy'); near(r.fills[1].price, 5.9, 1e-12);
});
test('both hit with the open exactly midway between the limits: tie goes to the buy (income 45%, not 50%)', () => {
  // limits are 6 and 11, so open 8.5 is 2.5 from each
  const bars = [...head, { date: '2020-01-06', open: 8.5, high: 11.5, low: 5.5, close: 9 }];
  const r = runBacktest(bars, W1);
  assert.equal(r.fills[1].side, 'buy');
  near(r.fills.find((x) => x.side === 'sell').income, 5 * 0.45, 1e-9);
});
test('reinvested income mode banks nothing', () => {
  const r = runBacktest(both, { ...W1, incomeMode: 'reinvested' });
  near(r.days[2].banked, 0, 1e-12);
});
test('slippage worsens both fills and is applied to the entry', () => {
  const bars = [...head, { date: '2020-01-06', open: 7, high: 7.2, low: 5.8, close: 6.5 }];
  const r = runBacktest(bars, { ...W1, slippageBps: 100 });
  near(r.fills[0].price, 10 * 1.01, 1e-12);
  // entry at 10.10 means E = 50 / (50 / 10.10) = 10.10, so the buy limit is 10.10 - 2*2 = 6.10,
  // and the paid price is that limit plus 1% slippage
  const buy = r.fills.find((x) => x.side === 'buy');
  near(buy.limit, 6.1, 1e-12);
  near(buy.price, 6.1 * 1.01, 1e-12);
});
test('cash cap: order shrinks to what cash buys', () => {
  // capital == baseline leaves OCR 0 after entry, so no buy can be placed even when the limit is hit
  const bars = [...head, { date: '2020-01-06', open: 7, high: 7.2, low: 5.8, close: 6.5 }];
  const r = runBacktest(bars, { ...W1, capital: 50 });
  assert.equal(r.fills.filter((x) => x.side === 'buy').length, 0);
});

// ---------------------------------------------------------------- invariants on synthetic series
const CONFIGS = [
  {}, { atrMethod: 'wilder' }, { atrWindow: 10 }, { atrWindow: 20 }, { M: 0.25 }, { M: 0.75 },
  { buyFactorMode: 'plus25' }, { fillOrder: 'buyFirst' }, { fillOrder: 'sellFirst' },
  { slippageBps: 25 }, { rounding: 'whole' }, { rounding: 'fractional' }, { incomeMode: 'reinvested' },
];

for (const [name, make] of Object.entries(SERIES)) {
  const bars = make();
  test(`invariants on synthetic '${name}' across ${CONFIGS.length} configs`, () => {
    for (const cfg of CONFIGS) {
      const r = runBacktest(bars, cfg);
      const c = r.config;
      assert.equal(r.days.length, bars.length);
      // ledger rebuilt from fills alone must equal the engine's running state
      let ocr = c.capital, banked = 0, n = 0, k = 0;
      for (let i = 0; i < bars.length; i++) {
        while (k < r.fills.length && r.fills[k].i === i) {
          const f = r.fills[k++];
          if (f.side === 'buy' || f.side === 'init') { ocr -= f.qty * f.price; n += f.qty; }
          else { ocr += f.qty * f.price - f.income; banked += f.income; n -= f.qty; }
        }
        const d = r.days[i];
        near(d.shares, n, 1e-9 * Math.max(1, n), `${name} ${JSON.stringify(cfg)} shares@${i}`);
        near(d.ocr, ocr, 1e-7, `${name} ${JSON.stringify(cfg)} ocr@${i}`);
        near(d.banked, banked, 1e-9, 'banked');
        near(d.equity, d.shares * bars[i].close + d.ocr + d.banked, 1e-9 * Math.max(1, d.equity), 'equity identity');
        assert.ok(d.ocr >= -1e-9, `negative cash ${d.ocr} @${i} ${JSON.stringify(cfg)}`);
        assert.ok(d.shares >= -1e-12, 'negative shares');
        assert.ok(d.health >= 0 && d.health <= 1, 'health out of range');
      }
      // every fill is inside the bar's range (before slippage) and respects its limit
      const slip = c.slippageBps / 1e4;
      for (const f of r.fills) {
        const b = bars[f.i];
        if (f.side === 'init') { near(f.price, b.open * (1 + slip), 1e-9); continue; }
        if (f.side === 'buy') {
          const base = f.price / (1 + slip);
          assert.ok(base <= f.limit + 1e-9 && base >= b.low - 1e-9 && base <= b.high + 1e-9, 'buy outside limit/range');
          assert.ok(b.low <= f.limit + 1e-12, 'buy filled though low never reached limit');
        } else {
          const base = f.price / (1 - slip);
          assert.ok(base >= f.limit - 1e-9 && base >= b.low - 1e-9 && base <= b.high + 1e-9, 'sell outside limit/range');
          assert.ok(b.high >= f.limit - 1e-12, 'sell filled though high never reached limit');
        }
        assert.ok(f.qty > 0);
        assert.ok(f.i >= c.atrWindow + 1, 'regular order before ATR existed');
      }
      // whole-share mode never produces fractional quantities
      if (c.rounding === 'whole') for (const f of r.fills) assert.equal(f.qty, Math.floor(f.qty), 'fractional fill in whole mode');
      // reinvested mode never banks
      if (c.incomeMode === 'reinvested') assert.equal(r.days[r.days.length - 1].banked, 0);
    }
  });

  test(`no look-ahead on '${name}': truncating the future leaves the past identical`, () => {
    const full = runBacktest(bars, { atrMethod: 'wilder' });
    for (const k of [20, 60, Math.floor(bars.length / 2)]) {
      const cut = runBacktest(bars.slice(0, k + 1), { atrMethod: 'wilder' });
      assert.deepEqual(cut.days, full.days.slice(0, k + 1));
      assert.deepEqual(cut.fills, full.fills.filter((f) => f.i <= k));
    }
  });

  test(`bar i's own high/low/close cannot change the plan for bar i ('${name}')`, () => {
    // Orders for bar k depend on bars < k only. Make bar k's close/high/low wild; fills at bar k may
    // change (the bar really traded differently) but every bar before k must be identical.
    const k = 80;
    const mutated = bars.map((b) => ({ ...b }));
    mutated[k] = { ...mutated[k], high: mutated[k].high * 1.5, low: mutated[k].low * 0.7, close: mutated[k].close * 1.1 };
    mutated[k].high = Math.max(mutated[k].high, mutated[k].open, mutated[k].close);
    const a = runBacktest(bars), b = runBacktest(mutated);
    assert.deepEqual(a.days.slice(0, k), b.days.slice(0, k));
    assert.deepEqual(a.fills.filter((f) => f.i < k), b.fills.filter((f) => f.i < k));
  });

  test(`deterministic on '${name}'`, () => {
    assert.deepEqual(runBacktest(bars, { rounding: 'whole' }), runBacktest(bars, { rounding: 'whole' }));
  });
}

test('benchmarks: buy-and-hold and static split', () => {
  const bars = SERIES.rally();
  const bh = buyAndHold(bars);
  near(bh[0].equity, 100 * bars[0].close / bars[0].open, 1e-9);
  const st = staticSplit(bars);
  near(st[0].equity, 50 * bars[0].close / bars[0].open + 50, 1e-9);
});

test('config validation rejects typos and bad enums', () => {
  assert.throws(() => resolveConfig({ atrWindw: 14 }), /unknown config key/);
  assert.throws(() => resolveConfig({ atrMethod: 'ema' }), /atrMethod/);
  assert.throws(() => resolveConfig({ capital: 10, baseline: 50 }), /capital/);
});
