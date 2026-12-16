'use strict';
/*
 * Checks independent.js against (1) the four worked examples in SPEC.md section 7 and
 * (2) a few invented mini backtests whose expected fills were worked out by hand from the spec.
 * Run: node verify/independent.examples.js     (exit code 1 on any failure)
 *
 * The invented bars below are test fixtures only, not market data.
 */

const { runBacktest, planOrders, incomeSplit } = require('./independent.js');

let failures = 0;

function fmt(x) {
  if (x === null) return 'null';
  if (typeof x === 'number') return Number.isInteger(x) ? String(x) : x.toFixed(6);
  return String(x);
}

function near(actual, expected, tol) {
  if (actual === null || expected === null) return actual === expected;
  return Math.abs(actual - expected) <= tol;
}

// ---------------------------------------------------------------------------
// Section 7 worked examples
// ---------------------------------------------------------------------------

function checkExample(name, rows) {
  const lines = [];
  let ok = true;
  for (const r of rows) {
    const pass = near(r.actual, r.expected, r.tol);
    if (!pass) ok = false;
    lines.push('      ' + (pass ? 'ok  ' : 'BAD ') + r.label + ': got ' + fmt(r.actual) + ', expected ' + fmt(r.expected));
  }
  console.log((ok ? 'PASS' : 'FAIL') + '  ' + name);
  for (const l of lines) console.log(l);
  if (!ok) failures++;
}

const CENT = 0.005;
const baseState = { baseline: 10000, shares: 200, ocr: 10000, atr: 4, prevClose: 50 };

// Example 1
{
  const p = planOrders(baseState, { M: 0.5 });
  checkExample('Example 1: baseline 10000, N 200, prevClose 50, ATR 4, M 0.5, OCR 10000', [
    { label: 'atrPct', actual: p.atrPct, expected: 0.08, tol: 1e-12 },
    { label: 'E', actual: p.E, expected: 50, tol: CENT },
    { label: 'buyLimit', actual: p.buyLimit, expected: 42, tol: CENT },
    { label: 'sellLimit', actual: p.sellLimit, expected: 52, tol: CENT },
    { label: 'T', actual: p.T, expected: 400, tol: CENT },
    { label: 'buyQty', actual: p.buyQty, expected: 9, tol: 0 },
    { label: 'sellQty', actual: p.sellQty, expected: 7, tol: 0 },
  ]);
}

// Example 2: after buying 9 at 42, N = 209 (OCR = 10000 - 9*42 = 9622; not given in the card, irrelevant to E)
{
  const p = planOrders({ baseline: 10000, shares: 209, ocr: 10000 - 9 * 42, atr: 4, prevClose: 50 }, { M: 0.5 });
  checkExample('Example 2: after buying 9 at 42, N 209', [
    { label: 'E', actual: p.E, expected: 47.85, tol: CENT },
    { label: 'sellLimit', actual: p.sellLimit, expected: 49.85, tol: CENT },
  ]);
}

// Example 3: OCR 2000 against target 10000 (H 20%)
{
  const p = planOrders({ baseline: 10000, shares: 200, ocr: 2000, atr: 4, prevClose: 50 }, { M: 0.5 });
  const budget = p.T * p.buyFactor;
  const sellProceeds = p.sellQty * p.sellLimit;
  const split = incomeSplit(p.H, sellProceeds, {});
  checkExample('Example 3: OCR 2000 vs baseline 10000 (H 20%)', [
    { label: 'H', actual: p.H, expected: 0.2, tol: 1e-12 },
    { label: 'buyFactor', actual: p.buyFactor, expected: 0.5714, tol: 0.00005 },
    { label: 'budget (T*buyFactor)', actual: budget, expected: 228.57, tol: CENT },
    { label: 'buyQty', actual: p.buyQty, expected: 5, tol: 0 },
    { label: 'sellQty', actual: p.sellQty, expected: 7, tol: 0 },
    { label: 'sell income at H=20%', actual: split.income, expected: 0, tol: CENT },
  ]);
}

// Example 4: sell 7 at 52.28, H 100%
{
  const proceeds = 7 * 52.28;
  const split = incomeSplit(1, proceeds, {});
  checkExample('Example 4: sell 7 at 52.28, H 100%', [
    { label: 'proceeds', actual: proceeds, expected: 365.96, tol: CENT },
    { label: 'income', actual: split.income, expected: 182.98, tol: CENT },
    { label: 'income share', actual: split.income / proceeds, expected: 0.5, tol: 1e-12 },
    { label: 'kept', actual: split.kept, expected: 182.98, tol: CENT },
  ]);
}

// ---------------------------------------------------------------------------
// Hand-checked mini backtests (fixtures invented for this file)
// ---------------------------------------------------------------------------

function mkBars(rows) {
  return rows.map((r, k) => ({
    date: new Date(Date.UTC(2024, 0, 1 + k)).toISOString().slice(0, 10),
    open: r[0], high: r[1], low: r[2], close: r[3],
  }));
}

const TOL = 1e-9;
const FILL_FIELDS = ['i', 'side', 'qty', 'price', 'limit', 'income'];

/**
 * expectedFills: [{ i, side, qty, price, limit, income }, ...] in chronological order
 * expectedDays:  { [i]: { shares, ocr, banked, health, equity, equityExBanked } }
 */
function checkBacktest(name, bars, cfg, expectedFills, expectedDays) {
  const res = runBacktest(bars, cfg);
  const problems = [];

  if (res.days.length !== bars.length) problems.push('days.length ' + res.days.length + ' != ' + bars.length);
  for (let k = 0; k < res.days.length; k++) {
    if (res.days[k].i !== k || res.days[k].date !== bars[k].date || res.days[k].close !== bars[k].close) {
      problems.push('day ' + k + ' has wrong i/date/close');
    }
  }

  if (res.fills.length !== expectedFills.length) {
    problems.push('fills.length ' + res.fills.length + ' != ' + expectedFills.length);
  }
  const nf = Math.min(res.fills.length, expectedFills.length);
  for (let k = 0; k < nf; k++) {
    const a = res.fills[k];
    const e = expectedFills[k];
    if (a.date !== bars[e.i].date) problems.push('fill ' + k + ' date ' + a.date);
    for (const f of FILL_FIELDS) {
      const ok = typeof e[f] === 'string' ? a[f] === e[f] : near(a[f], e[f], TOL);
      if (!ok) problems.push('fill ' + k + ' ' + f + ': got ' + fmt(a[f]) + ', expected ' + fmt(e[f]));
    }
  }

  for (const key of Object.keys(expectedDays)) {
    const k = Number(key);
    const e = expectedDays[key];
    const a = res.days[k];
    if (!a) { problems.push('day ' + k + ' missing'); continue; }
    for (const f of Object.keys(e)) {
      if (!near(a[f], e[f], TOL)) problems.push('day ' + k + ' ' + f + ': got ' + fmt(a[f]) + ', expected ' + fmt(e[f]));
    }
  }

  console.log((problems.length === 0 ? 'PASS' : 'FAIL') + '  ' + name);
  for (const f of res.fills) {
    console.log('      fill i=' + f.i + ' ' + f.side + ' qty=' + fmt(f.qty) + ' price=' + fmt(f.price) +
      ' limit=' + fmt(f.limit) + ' income=' + fmt(f.income));
  }
  for (const key of Object.keys(expectedDays)) {
    const d = res.days[Number(key)];
    if (d) {
      console.log('      day  i=' + d.i + ' shares=' + fmt(d.shares) + ' ocr=' + fmt(d.ocr) + ' banked=' + fmt(d.banked) +
        ' health=' + fmt(d.health) + ' equity=' + fmt(d.equity) + ' exBanked=' + fmt(d.equityExBanked));
    }
  }
  for (const p of problems) console.log('      PROBLEM ' + p);
  if (problems.length) failures++;
}

/** Expected end-of-day record from hand-computed shares/ocr/banked (spec 5.1 and 5.2). */
function dayState(baseline, close, shares, ocr, banked) {
  return {
    shares, ocr, banked,
    health: Math.min(1, ocr / baseline),
    equity: shares * close + ocr + banked,
    equityExBanked: shares * close + ocr,
  };
}

// Common prefix: three identical bars. TR[1] = TR[2] = max(11-9, |11-10|, |9-10|) = 2, so with
// atrWindow 2 the ATR after bar 2 is 2 and orders start on bar 3. Bar 0 buys 50/10 = 5 shares
// (fractional: 5 < 30), leaving OCR 50. On bar 3: atrPct 0.2, E 10, buyLimit 10-2*2 = 6,
// sellLimit 10+0.5*2 = 11, T = 50*0.2*0.5 = 5, H 1, buyFactor 1,
// buy 5/6 shares, sell 5/11 shares (fractional, so no rounding).
const P = [10, 11, 9, 10];
const W2 = { atrWindow: 2 };
const INIT = { i: 0, side: 'init', qty: 5, price: 10, limit: null, income: 0 };
const B = 50; // baseline used in the cases below unless stated

// 1. Flat series: TR = 0, ATR = 0, T = 0, so both quantities are 0 and nothing is placed.
{
  const flat = [10, 10, 10, 10];
  const days = {};
  for (let k = 0; k < 6; k++) days[k] = dayState(B, 10, 5, 50, 0);
  checkBacktest('Mini 1: flat series, no orders ever placed (equity stays 100)',
    mkBars([flat, flat, flat, flat, flat, flat]), W2, [INIT], days);
}

// 2. Deep dip: bar 3 low 5.5 touches buyLimit 6; open 10 is above it, so fill at the limit 6.
//    Buy 5/6 sh at 6 costs exactly 5.00 -> OCR 45, N 35/6. High 10.5 < 11, no sell.
//    Bar 4 (ATR after bar 3 = mean(2, TR[3]=5) = 3.5, limits 11/7 and 8.571+1.75): untouched.
{
  const days = {
    2: dayState(B, 10, 5, 50, 0),
    3: dayState(B, 7, 35 / 6, 45, 0),     // equity 35/6*7 + 45 = 85.8333
    4: dayState(B, 7, 35 / 6, 45, 0),
  };
  checkBacktest('Mini 2: single dip fills the buy at the limit (6)',
    mkBars([P, P, P, [10, 10.5, 5.5, 7], [7, 7.5, 6.5, 7]]), W2,
    [INIT, { i: 3, side: 'buy', qty: 5 / 6, price: 6, limit: 6, income: 0 }], days);
}

// 3. Gap down: bar 3 opens at 5, below buyLimit 6, so the fill is at the open (5), not 6.
//    Cost 5/6*5 = 25/6 -> OCR 50 - 25/6, N 35/6.
{
  const days = { 3: dayState(B, 5.2, 35 / 6, 50 - 25 / 6, 0) };
  checkBacktest('Mini 3: gap-down open fills at the open (5), limit recorded as 6',
    mkBars([P, P, P, [5, 5.5, 4.5, 5.2]]), W2,
    [INIT, { i: 3, side: 'buy', qty: 5 / 6, price: 5, limit: 6, income: 0 }], days);
}

// 4a. Both sides fill, open 8.5 exactly midway between 6 and 11 -> tie -> BUY first.
//     buy 5/6 @ 6 (cost 5): OCR 45, N 35/6.   sell 5/11 @ 11 (proceeds 5):
//     Hf = 45/50 = 0.9, share = min(0.5, 0.45) = 0.45, income 2.25, OCR 45 + 5 - 2.25 = 47.75,
//     N = 35/6 - 5/11 = 355/66.
const bothBuyFirst = [
  INIT,
  { i: 3, side: 'buy', qty: 5 / 6, price: 6, limit: 6, income: 0 },
  { i: 3, side: 'sell', qty: 5 / 11, price: 11, limit: 11, income: 2.25 },
];
const bothBuyFirstDays = { 3: dayState(B, 8, 355 / 66, 47.75, 2.25) };
checkBacktest('Mini 4a: both fill, open 8.5 is a tie -> buy first, sell income uses H=0.9 (2.25)',
  mkBars([P, P, P, [8.5, 11.5, 5.5, 8]]), W2, bothBuyFirst, bothBuyFirstDays);

// 4b. Both fill, open 10 is nearer the sell limit (1 vs 4) -> SELL first.
//     sell 5/11 @ 11: Hf = 50/50 = 1, share 0.5, income 2.5, OCR 50 + 5 - 2.5 = 52.5, N 50/11.
//     buy 5/6 @ 6 (cost 5): OCR 47.5, N 50/11 + 5/6 = 355/66.
const bothSellFirst = [
  INIT,
  { i: 3, side: 'sell', qty: 5 / 11, price: 11, limit: 11, income: 2.5 },
  { i: 3, side: 'buy', qty: 5 / 6, price: 6, limit: 6, income: 0 },
];
const bothSellFirstDays = { 3: dayState(B, 8, 355 / 66, 47.5, 2.5) };
checkBacktest('Mini 4b: both fill, open 10 nearer the sell -> sell first, income uses H=1 (2.5)',
  mkBars([P, P, P, [10, 11.5, 5.5, 8]]), W2, bothSellFirst, bothSellFirstDays);

// 4c. Same bar as 4a but fillOrder forced: sellFirst gives 4b's numbers, buyFirst gives 4a's.
checkBacktest('Mini 4c: fillOrder sellFirst overrides the tie (open 8.5)',
  mkBars([P, P, P, [8.5, 11.5, 5.5, 8]]), { atrWindow: 2, fillOrder: 'sellFirst' }, bothSellFirst, bothSellFirstDays);
checkBacktest('Mini 4d: fillOrder buyFirst overrides the nearer-sell open (10)',
  mkBars([P, P, P, [10, 11.5, 5.5, 8]]), { atrWindow: 2, fillOrder: 'buyFirst' }, bothBuyFirst, bothBuyFirstDays);

// 4e. Gap up through the sell limit (open 11.5 >= 11) with the buy also touched (low 5.5):
//     nearest -> sell first, filled at the OPEN 11.5. proceeds 5/11*11.5 = 57.5/11,
//     Hf = 1 -> income = half = 28.75/11. OCR 50 + 28.75/11, then buy 5/6 @ 6: OCR - 5.
{
  const inc = 28.75 / 11;
  const days = { 3: dayState(B, 8, 355 / 66, 50 + inc - 5, inc) };
  checkBacktest('Mini 4e: gap-up open >= sellLimit -> sell first at the open (11.5), then buy at 6',
    mkBars([P, P, P, [11.5, 12, 5.5, 8]]), W2,
    [INIT,
      { i: 3, side: 'sell', qty: 5 / 11, price: 11.5, limit: 11, income: inc },
      { i: 3, side: 'buy', qty: 5 / 6, price: 6, limit: 6, income: 0 }], days);
}

// 4f. Gap down through the buy limit (open 5 <= 6) with the sell also touched (high 11.5):
//     nearest -> buy first at the OPEN 5 (cost 25/6, OCR 275/6). Then sell 5/11 @ 11 (proceeds 5):
//     Hf = (275/6)/50 = 11/12, share = min(0.5, 11/24) = 11/24, income 55/24.
{
  const inc = 5 * 11 / 24;
  const days = { 3: dayState(B, 8, 355 / 66, 275 / 6 + 5 - inc, inc) };
  checkBacktest('Mini 4f: gap-down open <= buyLimit -> buy first at the open (5), then sell at 11',
    mkBars([P, P, P, [5, 11.5, 4.5, 8]]), W2,
    [INIT,
      { i: 3, side: 'buy', qty: 5 / 6, price: 5, limit: 6, income: 0 },
      { i: 3, side: 'sell', qty: 5 / 11, price: 11, limit: 11, income: inc }], days);
}

// 5. ATR method matters from bar 4 on. TR[1] = 2, TR[2] = 4 (bar 2 is 12/8), TR[3] = 2.
//    ATR[2] = 3 for both methods; bar 3 limits 4 and 11.5, no touch.
//    ATR[3]: simple = mean(4, 2) = 3, wilder = (3*1 + 2)/2 = 2.5.
//    Bar 4 (low 4.5): simple buyLimit = 10 - 2*3 = 4 -> untouched, nothing happens.
//    wilder buyLimit = 10 - 2*2.5 = 5 -> touched, fill at 5. atrPct 0.25, T = 50*0.25*0.5 = 6.25,
//    qty 6.25/5 = 1.25 (cost 6.25) -> OCR 43.75, N 6.25.
{
  const b5 = mkBars([P, P, [10, 12, 8, 10], P, [10, 10.5, 4.5, 6]]);
  checkBacktest('Mini 5a: atrMethod simple (buyLimit 4 not touched by low 4.5)',
    b5, { atrWindow: 2, atrMethod: 'simple' }, [INIT], { 4: dayState(B, 6, 5, 50, 0) });
  checkBacktest('Mini 5b: atrMethod wilder (buyLimit 5 touched, fills at the limit)',
    b5, { atrWindow: 2, atrMethod: 'wilder' },
    [INIT, { i: 4, side: 'buy', qty: 1.25, price: 5, limit: 5, income: 0 }],
    { 4: dayState(B, 6, 6.25, 43.75, 0) });
}

// 6. Whole shares + slippage (100 bps). capital 2000, baseline 1000.
//    Bar 0: p = 10.1, 1000/10.1 = 99.0099 >= 30 -> whole -> 99 shares, OCR = 2000 - 99*10.1 = 1000.1.
//    Bar 3: E = 1000/99, buyLimit = 1000/99 - 4 = 604/99, sellLimit = 1099/99, T = 1000*0.2*0.5 = 100,
//    H = min(1, 1000.1/1000) = 1. qBuy = 100/(604/99) = 16.39 -> 16; qSell = 100/(1099/99) = 9.008 -> 9.
//    Bar 3 low 6 <= 6.101 touches the buy, open 10 above it -> base = 604/99, paid x1.01.
//    cost = 16 * 604/99 * 1.01; N = 115. High 10.5 < 11.10, no sell.
{
  const limit = 604 / 99;
  const paid = limit * 1.01;
  const cost = 16 * paid;
  const days = { 0: dayState(1000, 10, 99, 1000.1, 0), 3: dayState(1000, 7, 115, 1000.1 - cost, 0) };
  checkBacktest('Mini 6: whole shares + 100bps slippage; buy 16 at limit 604/99 paid x1.01',
    mkBars([P, P, P, [10, 10.5, 6, 7]]), { atrWindow: 2, capital: 2000, baseline: 1000, slippageBps: 100 },
    [{ i: 0, side: 'init', qty: 99, price: 10.1, limit: null, income: 0 },
      { i: 3, side: 'buy', qty: 16, price: paid, limit: limit, income: 0 }], days);
}

// 7. Sell-side slippage, gap-up at the open, reinvested mode (income recorded as 0).
//    slip 1%: bar 0 p = 10.1, qty 50/10.1 (fractional), cost 50, OCR 50. E = 50/(50/10.1) = 10.1.
//    Bar 3: sellLimit 10.1 + 1 = 11.1, buyLimit 6.1, T = 5, sell qty 5/11.1. Open 12 >= 11.1 -> base 12,
//    received 12*0.99 = 11.88, proceeds 5*11.88/11.1 all to OCR (reinvested): OCR 50 + 59.4/11.1.
//    Buy not touched (low 11.5 > 6.1).
{
  const n0 = 50 / 10.1;
  const qs = 5 / 11.1;
  const proceeds = qs * 11.88;
  const days = { 3: dayState(B, 12, n0 - qs, 50 + proceeds, 0) };
  checkBacktest('Mini 7: sell at gap-up open with 100bps slippage, reinvested (income 0)',
    mkBars([P, P, P, [12, 12.5, 11.5, 12]]),
    { atrWindow: 2, slippageBps: 100, incomeMode: 'reinvested' },
    [{ i: 0, side: 'init', qty: n0, price: 10.1, limit: null, income: 0 },
      { i: 3, side: 'sell', qty: qs, price: 11.88, limit: 11.1, income: 0 }], days);
}

console.log('');
if (failures > 0) {
  console.log('FAILED: ' + failures + ' check group(s) failed');
  process.exit(1);
}
console.log('All checks passed');
