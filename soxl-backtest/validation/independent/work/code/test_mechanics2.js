'use strict';
// Supplementary Phase-2 tests added after the mutation check showed that exact-touch boundaries were untested (synthetic bars only).
const E = require('./lib/engine');
const { checkRun } = require('./lib/invariants');
let pass = 0, fail = 0;
function ok(c, n, d) { if (c) pass++; else { fail++; console.log('FAIL', n, d || ''); } }
function dateN(k) { return new Date(Date.UTC(2020, 0, 1) + k * 864e5).toISOString().slice(0, 10); }
function bars(arr) { return arr.map((r, k) => ({ date: dateN(k), open: r[0], high: r[1], low: r[2], close: r[3] })); }
const W1 = { atrWindow: 1 };
// Prefix: b0 (10,10,10,10) N=5 OCR=50; b1 (10,11,9,10) ATR=2 -> bar2 buyLimit exactly 6, sellLimit exactly 11 (all exactly representable)
const P = b2 => bars([[10, 10, 10, 10], [10, 11, 9, 10], b2]);
{ const r = E.runBacktest(P([9, 9.5, 6, 7]), W1); ok(r.fills.length === 2 && r.fills[1].side === 'buy', 'low == buyLimit exactly fills', JSON.stringify(r.fills)); }
{ const r = E.runBacktest(P([9, 9.5, 6.000000001, 7]), W1); ok(r.fills.length === 1, 'low just above buyLimit does not fill'); }
{ const r = E.runBacktest(P([10.5, 11, 10, 10.5]), W1); ok(r.fills.length === 2 && r.fills[1].side === 'sell' && r.fills[1].price === 11, 'high == sellLimit exactly fills at limit', JSON.stringify(r.fills)); }
{ const r = E.runBacktest(P([10.5, 10.999999999, 10, 10.5]), W1); ok(r.fills.length === 1, 'high just below sellLimit does not fill'); }
{ const r = E.runBacktest(P([6, 9, 5.5, 8]), W1); ok(r.fills[1].side === 'buy' && r.fills[1].price === 6, 'open == buyLimit exactly: fills at 6 (open)'); }
{ const r = E.runBacktest(P([11, 12, 10, 11.5]), W1); ok(r.fills[1].side === 'sell' && r.fills[1].price === 11, 'open == sellLimit exactly: fills at 11'); }
// exact near-high boundary with tolerance 0.5 (everything exactly representable): peak Q1 = 110, boundary 55
{
  // b0 (10,..) N=5,OCR=50,Q0=100. b1 (10,13,9,12) Q1=110. b2 (10,10,10,... ) ensure no fill: ATR=4 -> bar2: E=10,bL=2,sL=12,T=50*(4/12)*.5; make bar2 untouched: (11,11.5,3,3.5)? low 3>2, high<12 -> untouched; close 3.5 -> Q2 = 17.5+50 = 67.5
  // want Q2 = 55 exactly: close 1 is outside [low,high] unless low <= 1 which touches bL=2. Use M tiny so the touched buy has quantity ~0 but > 0 -> not exact. Instead choose tol so boundary hits Q2 = 67.5: tol = 1 - 67.5/110 is not exact. Use tol=0.25 -> boundary 82.5; Q2 = 5*c+50 = 82.5 -> c = 6.5 (exact). bar2 (11,11.5,3,6.5): untouched.
  const bb = bars([[10, 10, 10, 10], [10, 13, 9, 12], [11, 11.5, 3, 6.5], [20, 21, 19, 20]]);
  const cfg = { atrWindow: 1, incomeWhen: 'nearHigh', incomeHighTol: 0.25 };
  const r = E.runBacktest(bb, cfg);
  ok(r.days[2].equity === 82.5 && Math.max(...r.days.slice(0, 3).map(d => d.equity)) === 110, 'setup: Q2 = 82.5 = (1-0.25)*110 exactly', r.days[2].equity);
  const s = r.fills.find(f => f.i === 3 && f.side === 'sell');
  ok(s && s.income > 0, 'near-high gate: Q == (1-tol)*peak exactly is ALLOWED (>=)', JSON.stringify(r.fills.filter(f => f.i === 3)));
  const cfg2 = { atrWindow: 1, incomeWhen: 'nearHigh', incomeHighTol: 0.2499999 };
  const r2 = E.runBacktest(bb, cfg2); const s2 = r2.fills.find(f => f.i === 3 && f.side === 'sell'); ok(s2 && s2.income === 0, 'just below the boundary: income not allowed', JSON.stringify(s2));
  ok(checkRun(bb, cfg, r).length === 0, 'invariants on boundary path');
}
// sell cap at N exactly, independent of the fill-time clip: order quantity itself must be capped (planOrders)
{ const p = E.planOrders({ baseline: 50, shares: 5, ocr: 50, atr: 2, prevClose: 10 }, { M: 100 }); ok(p.sellQty === 5, 'planOrders caps sell at N', p.sellQty); }
{ const p = E.planOrders({ baseline: 50, shares: 30.4, ocr: 50, atr: 2, prevClose: 10 }, { M: 100 }); ok(p.sellQty === 30, 'cap at N then floor (30.4 -> 30), not floor then clip', p.sellQty); }
{ // differential test with huge M so that sell and cash caps bind, whole/hybrid mixed
  const REF = require('./lib/engine_ref'); const { mulberry32, normal } = require('./lib/rng'); const rng = mulberry32(777); let bad = 0, n = 0;
  for (let t = 0; t < 200; t++) {
    const N = 60 + Math.floor(rng() * 100), bs = []; let p = 10 + rng() * 40;
    for (let i = 0; i < N; i++) { const o = p * Math.exp(0.03 * normal(rng)), c = o * Math.exp(0.06 * normal(rng)); bs.push({ date: dateN(i), open: o, high: Math.max(o, c) * 1.03, low: Math.min(o, c) * 0.97, close: c, shareScale: 1 }); p = c; }
    const cfg = { atrWindow: 3, M: [5, 20][t % 2], rounding: ['hybrid', 'whole', 'fractional'][t % 3], wholeThreshold: 5, capital: 1000, baseline: 500, baselineMode: t % 5 === 0 ? 'scaled' : 'fixed' };
    const A = E.runBacktest(bs, cfg), B = REF.run(bs, cfg); n++;
    if (JSON.stringify(A.fills) !== JSON.stringify(B.fills) || JSON.stringify(A.days) !== JSON.stringify(B.days)) bad++;
    if (checkRun(bs, cfg, A).length) bad++;
  }
  ok(bad === 0, 'huge-M differential + invariants (caps bind)', bad + ' of ' + n);
}
console.log(`SUPPLEMENTARY MECHANICS TESTS: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
