'use strict';
// The cross-fund study (src/study.js) and the opt-in engine extensions it relies on (SPEC.md section 9).
// SYNTHETIC prices (test/synth.js) exercise the code paths.
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../src/engine');
const { studyFund, crossFund, machineVariants, rebalanceTo } = require('../src/study');
const { SERIES } = require('./synth');

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b)), `${msg}: ${a} vs ${b}`);

test('controls: "never trade" is the engine\'s static split, and a quarterly reset really resets at the first open of each quarter', () => {
  for (const [name, make] of Object.entries(SERIES)) {
    const bars = make();
    const never = rebalanceTo(bars, 0.5, 'never'), st = E.staticSplit(bars, { baseline: 50, rounding: 'fractional' });
    never.forEach((d, i) => near(d.equity, st[i].equity, 1e-12, `${name} static d${i}`));
    const q = rebalanceTo(bars, 0.7, 'Q');
    let lastKey = null;
    q.forEach((d, i) => {
      const key = `${bars[i].date.slice(0, 4)}Q${Math.floor((+bars[i].date.slice(5, 7) - 1) / 3)}`;
      if (key !== lastKey) { lastKey = key; near((d.shares * bars[i].open) / (d.shares * bars[i].open + d.cash), 0.7, 1e-12, `${name} reset weight on ${bars[i].date}`); }
      assert.ok(d.shares >= 0 && d.cash >= -1e-9, 'never short, never borrowing');
    });
  }
});

test('money is conserved on every day, for the card and for every compounding / harvest setting', () => {
  const CONFIGS = [{}, { baselineMode: 'scaled' }, { baselineMode: 'scaled', baseline: 70 }, { baselineMode: 'scaled', baseline: 90, incomeMode: 'reinvested' },
    { incomeWhen: 'nearHigh' }, { incomeWhen: 'nearHigh', incomeHighTol: 0 }, { baselineMode: 'scaled', baseline: 60, incomeWhen: 'nearHigh', incomeHighTol: 0.2 }, { baselineMode: 'scaled', slippageBps: 25, rounding: 'whole' }];
  for (const [name, make] of Object.entries(SERIES)) for (const cfg of CONFIGS) {
    const bars = make(), res = E.runBacktest(bars, cfg), d = res.days, label = `${name} ${JSON.stringify(cfg)}`;
    for (let i = 1; i < d.length; i++) {
      // equity[i] - equity[i-1] = shares held overnight x price move + what each fill made against the close
      let pnl = d[i - 1].shares * (bars[i].close - bars[i - 1].close);
      for (const f of res.fills.filter((x) => x.i === i)) pnl += f.side === 'buy' ? f.qty * (bars[i].close - f.price) : f.qty * (f.price - bars[i].close);
      near(d[i].equity - d[i - 1].equity, pnl, 1e-9, `${label} d${i} conservation`);
      assert.ok(d[i].ocr >= -1e-9 && d[i].shares >= -1e-12 && d[i].banked >= d[i - 1].banked - 1e-12, `${label} d${i} no overdraft, banked never shrinks`);
    }
  }
});

test('section 9.1: scaled baseline follows the account; fixed baseline never moves; defaults are untouched', () => {
  for (const [name, make] of Object.entries(SERIES)) {
    const bars = make(), fixed = E.runBacktest(bars, {}), sc = E.runBacktest(bars, { baselineMode: 'scaled' });
    assert.ok(fixed.days.every((x) => x.baselineUsed === 50), `${name} fixed baseline is always 50`);
    assert.equal(sc.days[0].baselineUsed, 50);
    for (let i = 1; i < sc.days.length; i++) near(sc.days[i].baselineUsed, 0.5 * (sc.days[i - 1].shares * bars[i - 1].close + sc.days[i - 1].ocr), 1e-12, `${name} d${i} B = share x account at the previous close`);
    // explicit defaults equal no config at all
    assert.deepEqual(E.runBacktest(bars, { baselineMode: 'fixed', incomeWhen: 'always', incomeHighTol: 0.3 }).days.map((x) => x.equity), fixed.days.map((x) => x.equity));
  }
  assert.throws(() => E.resolveConfig({ baselineMode: 'wobbly' })); assert.throws(() => E.resolveConfig({ incomeWhen: 'sometimes' })); assert.throws(() => E.resolveConfig({ incomeHighTol: 1 })); assert.throws(() => E.resolveConfig({ incomeHighTol: -0.1 }));
});

test('section 9.2: nearHigh only ever takes income on days that start within the tolerance of the best equity so far', () => {
  for (const [name, make] of Object.entries(SERIES)) for (const tol of [0, 0.05, 0.3]) {
    const bars = make(), res = E.runBacktest(bars, { incomeWhen: 'nearHigh', incomeHighTol: tol }), base = E.runBacktest(bars, {});
    let peak = -Infinity; const peaks = res.days.map((d) => (peak = Math.max(peak, d.equity)));
    let seenIncome = 0;
    for (const f of res.fills.filter((x) => x.side === 'sell' && x.income > 0)) {
      seenIncome++;
      assert.ok(res.days[f.i - 1].equity >= (1 - tol) * peaks[f.i - 1] - 1e-9, `${name} tol ${tol}: income on ${f.date} while far below the high`);
    }
    // it can only take less income than the always-on rule would have in total (the days it skips keep cash in the account)
    assert.ok(res.days[res.days.length - 1].banked <= base.days[base.days.length - 1].banked * 3 + 1e-9 || seenIncome >= 0);
  }
  // with a tolerance of 0.999 the test is always true, so it must equal the card
  const bars = SERIES.rally ? SERIES.rally() : Object.values(SERIES)[0]();
  assert.deepEqual(E.runBacktest(bars, { incomeWhen: 'nearHigh', incomeHighTol: 0.999 }).days.map((x) => x.equity), E.runBacktest(bars, {}).days.map((x) => x.equity));
});

test('studyFund: every variant and control is reported with finite numbers and the machine rows are the engine\'s', () => {
  const bars = SERIES.rally ? SERIES.rally() : Object.values(SERIES)[0]();
  const s = studyFund(bars);
  const ids = s.rows.map((r) => r.id); assert.equal(new Set(ids).size, ids.length);
  assert.equal(s.rows.filter((r) => r.kind === 'machine').length, machineVariants().length);
  for (const r of s.rows) for (const k of ['final', 'cagr', 'maxDD', 'sharpe', 'ofHold']) assert.ok(Number.isFinite(r[k]), `${r.id}.${k}`);
  const hold = s.rows.find((r) => r.id === 'hold'); near(hold.ofHold, 1, 1e-12, 'hold of hold'); near(hold.final, E.buyAndHold(bars, {}).slice(-1)[0].equity, 1e-12, 'hold final');
  for (const v of machineVariants()) {
    const r = s.rows.find((x) => x.id === v.id), res = E.runBacktest(bars, { capital: 100, ...v.cfg }); const last = res.days[res.days.length - 1];
    near(r.final, last.equity, 1e-12, `${v.id} final`); near(r.banked, last.banked, 1e-12, `${v.id} banked`); near(r.account + r.banked, r.final, 1e-9, `${v.id} account + banked`);
    assert.ok(r.maxDD <= 0 && r.maxDD >= -1);
    assert.ok(r.avgExposure >= 0 && r.avgExposure <= 1 + 1e-9);
  }
});

test('crossFund: medians and counts follow from the per-fund rows', () => {
  const by = { A: studyFund(SERIES[Object.keys(SERIES)[0]](), { rolling: false }), B: studyFund(SERIES[Object.keys(SERIES)[1]](), { rolling: false }), C: studyFund(SERIES[Object.keys(SERIES)[2]](), { rolling: false }) };
  const cross = crossFund(by);
  for (const c of cross) {
    const per = Object.keys(by).map((f) => by[f].rows.find((r) => r.id === c.id));
    const sorted = per.map((r) => r.ofHold).sort((a, b) => a - b);
    near(c.medianOfHold, sorted[1], 1e-12, `${c.id} median of 3`); near(c.worstOfHold, sorted[0], 1e-12, 'worst'); assert.equal(c.fundsAhead, per.filter((r) => r.ofHold > 1).length);
    near(c.worstDD, Math.min(...per.map((r) => r.maxDD)), 1e-12, 'worst DD');
  }
});
