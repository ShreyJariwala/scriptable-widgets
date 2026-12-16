'use strict';
// The "your $100" page: its calculator (src/invest_calc.js) and the browser bundle that re-runs the engine
// for a chosen start date. All prices here are SYNTHETIC (test/synth.js); they exercise code paths only.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { SERIES, makeSeries } = require('./synth');
const E = require('../src/engine');
const { computeStory } = require('../src/invest_calc');
const { main } = require('../src/run');

const STRESS = [{ label: 'test window', from: '2011-03-01', to: '2011-09-30' }];
const CONFIGS = [{}, { rounding: 'whole' }, { slippageBps: 20 }, { atrMethod: 'wilder', fillOrder: 'buyFirst' }, { capital: 250, baseline: 100 }];
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

test('story at index 0 reproduces the engine run on the same bars', () => {
  for (const [name, mk] of Object.entries(SERIES)) {
    const bars = mk();
    const s = computeStory(bars, 0, {}, STRESS);
    const r = E.runBacktest(bars, {});
    const last = r.days[r.days.length - 1];
    near(s.end.total, last.equity, 1e-9, `${name} total`);
    near(s.end.banked, last.banked, 1e-9, `${name} banked`);
    near(s.end.shares, last.shares, 1e-12, `${name} shares`);
    assert.equal(s.series.dates.length, bars.length);
    near(s.series.strat[bars.length - 1], last.equity, 1e-3, `${name} series end`);
    assert.equal(s.bars, bars.length);
  }
});

test('a later start is a fresh run on the later bars and cannot see anything before it', () => {
  const bars = SERIES.rally();
  const k = 137;
  const a = computeStory(bars, k, {}, STRESS);
  // wreck every bar before the start: the answer must not move
  const wrecked = bars.map((b, i) => (i < k ? { ...b, open: b.open * 7, high: b.high * 9, low: b.low * 0.2, close: b.close * 5 } : b));
  const b = computeStory(wrecked, k, {}, STRESS);
  assert.deepEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)));
  const direct = E.runBacktest(bars.slice(k), {});
  near(a.end.total, direct.days[direct.days.length - 1].equity, 1e-9, 'equals direct run on the slice');
  assert.equal(a.startDate, bars[k].date);
  assert.equal(a.init.price, bars[k].open); // day one buys at the start bar's open
});

test('income by year adds up to total income, which is the sum of the fills and never exceeds half of sale proceeds', () => {
  for (const [name, mk] of Object.entries(SERIES)) {
    const bars = mk();
    for (const cfg of CONFIGS) for (const k of [0, 90, Math.floor(bars.length / 2)]) {
      const s = computeStory(bars, k, cfg, STRESS);
      const r = E.runBacktest(bars.slice(k), cfg);
      const fromFills = r.fills.reduce((t, f) => t + (f.income || 0), 0);
      const label = `${name} ${JSON.stringify(cfg)} k=${k}`;
      near(s.income.total, fromFills, 1e-9, `${label} total vs fills`);
      near(s.income.byYear.reduce((t, y) => t + y.income, 0), s.income.total, 1e-9, `${label} by-year sum`);
      const proceeds = r.fills.filter((f) => f.side === 'sell').reduce((t, f) => t + f.qty * f.price, 0);
      assert.ok(s.income.total <= 0.5 * proceeds + 1e-9, `${label} income exceeds 50% of proceeds`);
      assert.ok(s.income.byYear.every((y) => y.income >= 0));
      assert.equal(s.income.byYear[0].year, bars[k].date.slice(0, 4));
      assert.equal(s.income.byYear[s.income.byYear.length - 1].year, bars[bars.length - 1].date.slice(0, 4));
      near(s.income.multipleOfInitial, s.income.total / s.capital, 1e-12, `${label} multiple`);
    }
  }
});

test('realized + unrealized = total gain, and income above realized profit is the part that is returned principal', () => {
  for (const [name, mk] of Object.entries(SERIES)) {
    const bars = mk();
    for (const cfg of CONFIGS) for (const k of [0, 60, 200]) {
      const s = computeStory(bars, k, cfg, STRESS);
      const label = `${name} ${JSON.stringify(cfg)} k=${k}`;
      near(s.profit.realized + s.profit.unrealized, s.profit.gain, 1e-8, `${label} identity`);
      near(s.profit.gain, s.end.total - s.capital, 1e-9, `${label} gain`);
      near(s.profit.incomeAboveRealized, s.income.total - s.profit.realized, 1e-9, `${label} above-realized`);
    }
  }
});

test('realized profit by hand: one buy, one sale, average cost', () => {
  // Day one buys at 10. Build bars so the first rule-based fill is a sale, then check by hand.
  // 40 flat-ish bars give a stable ATR, then a spike through the sell limit.
  const mk = (date, o, h, l, c) => ({ date, open: o, high: h, low: l, close: c });
  const dates = makeSeries({ n: 60, seed: 5 }).map((b) => b.date);
  const bars = dates.map((d, i) => (i < 45 ? mk(d, 10, 10.2, 9.8, 10) : mk(d, 10, 12, 10, 11.5)));
  const s = computeStory(bars, 0, {}, STRESS);
  const r = E.runBacktest(bars, {});
  const sells = r.fills.filter((f) => f.side === 'sell');
  assert.ok(sells.length >= 1, 'the spike produces at least one sale');
  const first = sells[0];
  // average cost before the first sale = day-one price (no earlier buys on flat bars)
  const day1 = r.fills[0];
  const buysBefore = r.fills.filter((f) => f.side === 'buy' && f.date < first.date);
  assert.equal(buysBefore.length, 0, 'flat bars never reach the buy limit');
  assert.ok(first.price > day1.price, 'sold above cost');
  // all sales here are above the 10.0 cost, so realized = sum qty*(price-10)
  const hand = sells.reduce((t, f) => t + f.qty * (f.price - day1.price), 0);
  near(s.profit.realized, hand, 1e-9, 'hand-computed realized profit');
});

test('browser bundle: the engine embedded in the page gives the same answers as Node for several start dates', () => {
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'inv-'));
  const out = main(['--synthetic', 'rally', '--out', dir]);
  const html = fs.readFileSync(path.join(dir, 'invest100.html'), 'utf8');
  // every <script> block, in page order
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  const sandbox = { window: {}, console };
  sandbox.window = sandbox; // browser-like global
  vm.createContext(sandbox);
  // blob + bundle only (the chart renderer and page script need a DOM)
  const blob = scripts.find((x) => x.startsWith('window.__DATA__='));
  const bundle = scripts.find((x) => x.startsWith('var __mods='));
  assert.ok(blob && bundle, 'data blob and module bundle are embedded');
  vm.runInContext(blob, sandbox); vm.runInContext(bundle, sandbox);
  const bars = sandbox.__BARS__.map(([date, open, high, low, close, scale]) => (scale !== undefined && scale !== 1 ? { date, open, high, low, close, shareScale: scale } : { date, open, high, low, close }));
  assert.equal(bars.length, out.res.days.length);
  out.res.days.forEach((d, i) => { assert.equal(bars[i].date, d.date); near(bars[i].close, d.close, 1e-12, 'close'); });
  const cfg = sandbox.__CFG__;
  for (const k of [0, 17, 250, bars.length - 60]) {
    const inBrowser = JSON.parse(JSON.stringify(sandbox.__mods.invest_calc.computeStory(bars, k, cfg, sandbox.__STRESS__)));
    const inNode = JSON.parse(JSON.stringify(computeStory(bars, k, cfg, sandbox.__STRESS__)));
    assert.deepEqual(inBrowser, inNode, `start index ${k}`);
  }
  // initial chart data is the story from index 0
  const first = computeStory(bars, 0, cfg, sandbox.__STRESS__);
  assert.deepEqual(JSON.parse(JSON.stringify(sandbox.__DATA__.strat)), first.series.strat); // JSON hop: arrays from the vm realm have another prototype
});

test('invest page: start-date control, income section, no external resources, banner on synthetic data', () => {
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'inv-'));
  main(['--synthetic', 'chop', '--out', dir]);
  const html = fs.readFileSync(path.join(dir, 'invest100.html'), 'utf8');
  assert.match(html, /<input id="start" type="date"/);
  for (const id of ['chips', 'startmsg', 'income-big', 'income-text', 'income-profit', 'p-income', 'tbl-years', 'bullets', 'p-equity', 'p-bh', 'p-stack']) {
    assert.ok(html.includes(`id="${id}"`), `element #${id}`);
  }
  assert.match(html, /SYNTHETIC DATA/);
  assert.match(html, /<noscript>/);
  assert.doesNotMatch(html, /(src|href)=["']https?:/i);
  assert.doesNotMatch(html, /\b(fetch|XMLHttpRequest|WebSocket)\s*\(/, 'page makes no network calls');
  assert.doesNotMatch(html.replace(/window\.__BARS__=[\s\S]*?\];window\./, ''), /<\/script><script src/);
});

test('story reports real shares and real prices when the bars carry shareScale (SYNTHETIC prices)', () => {
  const adj = makeSeries({ seed: 71, n: 500, start: 0.6, vol: 0.04, drift: 0.001 });
  const bars = adj.map((b, i) => ({ ...b, shareScale: i < 300 ? 60 : 15 }));
  const s = computeStory(bars, 0, {}, STRESS);
  const r = E.runBacktest(bars, {});
  near(s.init.qty * 60, r.fills[0].qty, 1e-9, 'real day-one shares are adjusted / 60');
  near(s.init.price, bars[0].open * 60, 1e-9, 'real day-one price is adjusted x 60');
  near(s.init.spent, 50, 1e-9, 'dollars spent are unchanged');
  assert.equal(s.init.shareScale, 60);
  // whole-share story counts whole REAL shares: $50 buys floor(50 / (open x 60)) of them
  assert.equal(s.whole.initQty, Math.floor(50 / (bars[0].open * 60)));
  assert.ok(Number.isInteger(s.whole.initQty));
  // the share series is in real shares: x scale gives the engine's adjusted count, and it steps up at the split
  r.days.forEach((d, i) => near(s.series.shares[i] * bars[i].shareScale, d.shares, 1e-5 * Math.max(1, d.shares), `shares@${i}`));
  const k = 300; assert.ok(s.series.shares[k] > 3.5 * s.series.shares[k - 1] || r.days[k].shares !== r.days[k - 1].shares, 'a 4:1 step shows in real shares');
  // starting after the last split there is nothing to convert
  const late = computeStory(bars, 310, {}, STRESS);
  assert.equal(late.init.shareScale, 15);
  const none = computeStory(adj, 0, {}, STRESS);
  assert.equal(none.init.shareScale, 1); near(none.init.qty, E.runBacktest(adj, {}).fills[0].qty, 1e-12, 'no scale, no conversion');
  // dollar results are the same whether or not the scale is supplied, under fractional rounding
  const a = computeStory(bars, 0, { rounding: 'fractional' }, STRESS), b = computeStory(adj, 0, { rounding: 'fractional' }, STRESS);
  near(a.end.total, b.end.total, 1e-9, 'fractional dollars do not depend on the scale');
  near(a.income.total, b.income.total, 1e-9, 'income too');
});
