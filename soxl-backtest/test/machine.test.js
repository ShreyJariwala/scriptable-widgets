'use strict';
// The machine-room calculator (src/machine_calc.js): every number it shows for a day must be the number the
// engine used. SYNTHETIC prices (test/synth.js) exercise the code paths.
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../src/engine');
const { incomeSplit } = E;
const { buildMachine } = require('../src/machine_calc');
const { SERIES, makeSeries } = require('./synth');

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b)), `${msg}: ${a} vs ${b}`);
const CONFIGS = [{}, { rounding: 'whole' }, { slippageBps: 20 }, { atrMethod: 'wilder', fillOrder: 'buyFirst' }, { baseline: 80, capital: 100, M: 1 }, { incomeMode: 'reinvested' },
  { baselineMode: 'scaled' }, { baselineMode: 'scaled', baseline: 70, rounding: 'whole' }, { incomeWhen: 'nearHigh' }, { baselineMode: 'scaled', baseline: 60, incomeWhen: 'nearHigh', incomeHighTol: 0.15, slippageBps: 20 }];

test('every day: before/after are the engine\'s balances, and the plan is the one the engine acted on', () => {
  for (const [name, make] of Object.entries(SERIES)) for (const cfg of CONFIGS) {
    const bars = make(); const m = buildMachine(bars, cfg);
    const label = `${name} ${JSON.stringify(cfg)}`;
    for (let i = 0; i < m.n; i++) {
      const d = m.detail(i);
      near(d.after.shares, m.days[i].shares, 1e-12, `${label} d${i} shares`); near(d.after.ocr, m.days[i].ocr, 1e-12, `${label} d${i} ocr`);
      near(d.after.equity, m.days[i].equity, 1e-12, `${label} d${i} equity`);
      if (i > 0) { near(d.before.shares, m.days[i - 1].shares, 1e-12, 'before shares'); near(d.before.equity, m.days[i - 1].equity, 1e-12, 'before equity'); }
      assert.deepEqual(d.fills.map((f) => [f.side, f.qty, f.price]), m.res.fills.filter((f) => f.i === i).map((f) => [f.side, f.qty, f.price]), `${label} d${i} fills`);
      if (!d.plan) continue;
      const bar = bars[i], p = d.plan;
      const buys = d.fills.filter((f) => f.side === 'buy'), sells = d.fills.filter((f) => f.side === 'sell');
      // a buy happened exactly when an order existed and the low reached its limit (and likewise for sells)
      assert.equal(buys.length > 0, p.buyQty > 0 && bar.low <= p.buyLimit, `${label} d${i} buy fill iff touched`);
      assert.equal(sells.length > 0, p.sellQty > 0 && bar.high >= p.sellLimit, `${label} d${i} sell fill iff touched`);
      assert.deepEqual(d.touches, { buy: buys.length > 0, sell: sells.length > 0, both: buys.length > 0 && sells.length > 0 });
      const slip = (cfg.slippageBps || 0) / 1e4;
      for (const f of buys) { near(f.price, (bar.open <= p.buyLimit ? bar.open : p.buyLimit) * (1 + slip), 1e-12, 'buy price'); assert.ok(f.qty <= p.buyQty * (1 + 1e-12) + 1e-12, 'buy no bigger than the order'); assert.equal(f.gap, bar.open <= p.buyLimit); }
      for (const f of sells) {
        near(f.price, (bar.open >= p.sellLimit ? bar.open : p.sellLimit) * (1 - slip), 1e-12, 'sell price'); assert.equal(f.gap, bar.open >= p.sellLimit);
        // income is the card's rule applied to the health at that moment
        const gated = d.incomeGate && !d.incomeGate.ok;
        const exp = (cfg.incomeMode === 'reinvested' || gated) ? 0 : incomeSplit(f.healthBefore, f.usd, cfg).income;
        near(f.income, exp, 1e-9, `${label} d${i} income rule`);
        near(f.kept + f.income, f.usd, 1e-12, 'kept + income = proceeds');
      }
    }
  }
});

test('warm-up days carry no orders; the ATR window averages to the ATR the plan used', () => {
  const bars = SERIES.chop(); const m = buildMachine(bars, {});
  assert.equal(m.detail(0).kind, 'open'); assert.equal(m.detail(0).plan, null);
  for (let i = 1; i <= m.w; i++) { const d = m.detail(i); assert.equal(d.kind, 'warmup', `day ${i}`); assert.equal(d.plan, null); assert.equal(d.atr.have, i - 1); assert.equal(d.atr.value, null); }
  for (const i of [m.w + 1, m.w + 7, 300]) {
    const d = m.detail(i); assert.equal(d.kind, 'active'); assert.equal(d.atr.have, m.w);
    near(d.atr.window.reduce((s, x) => s + x.tr, 0) / m.w, d.atr.value, 1e-12, `ATR is the mean of the window @${i}`);
    near(d.plan.atrPct, d.atr.pct, 1e-12, 'ATR % of the previous close');
    assert.equal(d.atr.window[d.atr.window.length - 1].date, bars[i - 1].date, 'window ends at yesterday');
  }
});

test('plan arithmetic is the card\'s formulas: E = B/N, traps at E - 2 ATR and E + 0.5 ATR, T = B x ATR% x M', () => {
  const bars = SERIES.rally(); const m = buildMachine(bars, {});
  for (const i of [20, 100, 250, 400]) {
    const d = m.detail(i), p = d.plan, A = d.atr.value;
    near(p.E, 50 / d.before.shares, 1e-12, 'anchor'); near(p.buyLimit, p.E - 2 * A, 1e-12, 'buy trap'); near(p.sellLimit, p.E + 0.5 * A, 1e-12, 'sell trap');
    near(p.T, 50 * (A / bars[i - 1].close) * 0.5, 1e-12, 'trade size'); near(p.H, Math.min(1, d.before.ocr / 50), 1e-12, 'health');
    near(p.buyFactor, Math.min(1, p.H / 0.35), 1e-12, 'buy factor');
  }
});

test('moments: each key names a day where its own situation really holds', () => {
  let found = 0, held = 0;
  for (const [name, make] of Object.entries(SERIES)) for (const cfg of [{}, { baselineMode: 'scaled', incomeWhen: 'nearHigh', incomeHighTol: 0.02 }]) {
    const bars = make(); const m = buildMachine(bars, cfg); if (m.moments.heldBack !== undefined) held++;
    const M = m.moments;
    const chk = (k, f) => { if (M[k] === undefined) return; found++; assert.ok(f(m.detail(M[k])), `${name}: moment '${k}' @${M[k]} does not hold`); };
    chk('dayOne', (d) => d.i === 0 && d.fills[0].side === 'init');
    chk('warmup', (d) => d.kind === 'warmup' && d.atr.have >= 1);
    chk('firstOrders', (d) => d.i === m.w + 1 && d.plan);
    chk('quiet', (d) => d.plan && !d.fills.length && !d.extra.buyReached && !d.extra.sellReached);
    chk('firstBuy', (d) => d.fills.some((f) => f.side === 'buy') && m.tradeDays.filter((t) => t < d.i && m.detail(t).fills.some((f) => f.side === 'buy')).length === 0);
    chk('firstSell', (d) => d.fills.some((f) => f.side === 'sell') && m.tradeDays.filter((t) => t < d.i && m.detail(t).fills.some((f) => f.side === 'sell')).length === 0);
    chk('firstIncome', (d) => d.fills.some((f) => f.side === 'sell' && f.income > 0));
    chk('noIncome', (d) => d.fills.some((f) => f.side === 'sell' && f.income === 0) && !d.fills.some((f) => f.income > 0));
    chk('heldBack', (d) => d.incomeGate && !d.incomeGate.ok && d.fills.some((f) => f.side === 'sell' && f.healthBefore >= 0.5 && f.income === 0));
    chk('both', (d) => d.touches.both);
    chk('gapBuy', (d) => d.fills.some((f) => f.side === 'buy' && f.gap));
    chk('gapSell', (d) => d.fills.some((f) => f.side === 'sell' && f.gap));
    chk('shrunkBuy', (d) => d.plan.buyFactor < 1 && d.fills.some((f) => f.side === 'buy'));
    chk('noCash', (d) => d.plan.buyQty === 0 && d.extra.buyReached && d.before.ocr < 0.5);
    chk('crash', (d) => bars[d.i].close / bars[d.i - 1].close - 1 === Math.min(...bars.slice(1).map((b, k) => b.close / bars[k].close - 1)));
    chk('rally', (d) => bars[d.i].close / bars[d.i - 1].close - 1 === Math.max(...bars.slice(1).map((b, k) => b.close / bars[k].close - 1)));
  }
  assert.ok(found > 40, `moments should be found across the fixtures (found ${found})`);
  assert.ok(held > 0, 'the nearHigh gate should hold income back somewhere in the fixtures');
});

test('nextTrade walks the trade days in both directions', () => {
  const m = buildMachine(SERIES.whipsaw(), {});
  assert.ok(m.tradeDays.length > 10);
  const t0 = m.tradeDays[3];
  assert.equal(m.nextTrade(t0, 1), m.tradeDays[4]); assert.equal(m.nextTrade(t0, -1), m.tradeDays[2]);
  assert.equal(m.nextTrade(m.tradeDays[m.tradeDays.length - 1], 1), null); assert.equal(m.nextTrade(0, -1), null);
  assert.equal(m.nextTrade(0, 1), m.tradeDays[0]);
});

test('share scale: the plan and fills follow the engine when bars carry shareScale', () => {
  const adj = makeSeries({ seed: 71, n: 500, start: 0.6, vol: 0.04, drift: 0.001 });
  const bars = adj.map((b, i) => ({ ...b, shareScale: i < 300 ? 60 : 15 }));
  const m = buildMachine(bars, {});
  assert.equal(m.detail(10).scale, 60); assert.equal(m.detail(400).scale, 15);
  for (let i = m.w + 1; i < m.n; i++) { const d = m.detail(i); if (d.plan) assert.equal(d.fills.some((f) => f.side === 'buy'), d.plan.buyQty > 0 && bars[i].low <= d.plan.buyLimit); }
});

test('summary and errors', () => {
  const bars = SERIES.crash(); const m = buildMachine(bars, {}); const r = E.runBacktest(bars, {});
  near(m.summary.final, r.days[r.days.length - 1].equity, 1e-12, 'final'); near(m.summary.hold, E.buyAndHold(bars, r.config).slice(-1)[0].equity, 1e-12, 'hold');
  assert.throws(() => m.detail(-1), /outside/); assert.throws(() => m.detail(m.n), /outside/); assert.throws(() => buildMachine(bars.slice(0, 2), {}), /at least 3/);
});

test('race: buy-and-hold and the 50/50 split are the engine benchmarks; stats match src/metrics.js', () => {
  const { maxDrawdown } = require('../src/metrics');
  for (const [name, make] of Object.entries(SERIES)) {
    const bars = make(); const m = buildMachine(bars, {}); const R = m.race;
    const bh = E.buyAndHold(bars, {}), st = E.staticSplit(bars, {});
    assert.deepEqual(R.eq.hold, bh.map((d) => d.equity)); assert.deepEqual(R.eq.split, st.map((d) => d.equity));
    assert.deepEqual(R.eq.machine, m.res.days.map((d) => d.equity));
    for (const [key, series] of [['machine', m.res.days.map((d) => ({ date: d.date, equity: d.equity }))], ['hold', bh], ['split', st]]) {
      const s = R.stat(R.eq[key]), md = maxDrawdown(series, 100);
      near(s.maxDD, md.depth, 1e-12, `${name} ${key} maxDD`); assert.equal(s.ddTrough, md.depth < 0 ? series.findIndex((p) => p.date === md.troughDate) : 0);
      near(s.final, series[series.length - 1].equity, 1e-12, 'final');
      assert.ok(s.high.v >= s.final - 1e-9 && s.low.v <= s.final + 1e-9, 'high/low bracket the final value');
    }
    assert.equal(R.stat(R.eq.hold, m.n - 1).final, m.summary.hold);
    near(R.stat(R.eq.machine).final, m.summary.final, 1e-12, 'machine final');
    // ahead count and last day ahead agree with a direct scan
    let ahead = 0, last = -1; for (let i = 0; i < m.n; i++) if (R.eq.machine[i] > R.eq.hold[i]) { ahead++; last = i; }
    assert.equal(R.aheadDays, ahead); assert.equal(R.lastAhead, last);
    // year ends: one per calendar year, the last of which is the final bar
    const years = new Set(bars.map((b) => b.date.slice(0, 4)));
    assert.equal(R.yearEnds.length, years.size); assert.equal(R.yearEnds[R.yearEnds.length - 1].i, m.n - 1);
    // a partial-run stat uses only days up to that point
    const mid = Math.floor(m.n / 2); assert.equal(R.stat(R.eq.hold, mid).final, R.eq.hold[mid]); assert.ok(R.stat(R.eq.hold, mid).high.i <= mid);
  }
});

test('baseline per day: fixed is config.baseline; scaled is its share of yesterday\'s account; health and the income gate use that day\'s baseline', () => {
  for (const [name, make] of Object.entries(SERIES)) {
    const bars = make();
    for (const cfg of [{}, { baselineMode: 'scaled' }, { baselineMode: 'scaled', baseline: 80 }, { baselineMode: 'scaled', incomeWhen: 'nearHigh', incomeHighTol: 0.1 }]) {
      const m = buildMachine(bars, cfg), share = m.config.baseline / m.config.capital;
      for (let i = 1; i < m.n; i++) {
        const d = m.detail(i);
        near(d.baseline, m.days[i].baselineUsed, 1e-15, `${name} d${i} baseline`);
        if (cfg.baselineMode === 'scaled') near(d.baseline, share * d.before.account, 1e-12, `${name} d${i} B = share x account`); else assert.equal(d.baseline, m.config.baseline);
        near(d.before.health, Math.min(1, d.before.ocr / d.baseline), 1e-12, 'health uses the day\'s baseline');
        if (d.plan) { near(d.plan.E, d.baseline / d.before.shares, 1e-12, 'anchor uses it'); near(d.plan.H, Math.min(1, d.before.ocr / d.baseline), 1e-12, 'plan health'); }
        if (cfg.incomeWhen === 'nearHigh') {
          const peak = Math.max(...m.days.slice(0, i).map((x) => x.equity));
          assert.equal(d.incomeGate.ok, m.days[i - 1].equity >= (1 - 0.1) * peak, `${name} d${i} gate`);
        } else assert.equal(d.incomeGate, null);
      }
    }
  }
});
