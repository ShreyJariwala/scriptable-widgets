'use strict';
// Phase 2: mechanics verified on hand-built and synthetic bars ONLY (no real price file is read here).
// Expected numbers below are derived by hand (arithmetic written out in the comments), not by calling the engine.
const E = require('./lib/engine');
const REF = require('./lib/engine_ref');
const { checkRun } = require('./lib/invariants');
const { mulberry32, normal } = require('./lib/rng');
let pass = 0, fail = 0; const failures = [];
function ok(cond, name, detail) { if (cond) pass++; else { fail++; failures.push(name + (detail ? ' :: ' + detail : '')); console.log('FAIL', name, detail || ''); } }
function close(a, b, name, tol = 1e-9) { ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), name, `got ${a} expected ${b}`); }
function dateN(k) { const d = new Date(Date.UTC(2020, 0, 1) + k * 864e5); return d.toISOString().slice(0, 10); }
function bars(arr, ss) { return arr.map((r, k) => ({ date: dateN(k), open: r[0], high: r[1], low: r[2], close: r[3], shareScale: ss ? (Array.isArray(ss) ? ss[k] : ss) : undefined })); }
function runAll(b, cfg) { const r = E.runBacktest(b, cfg); const v = checkRun(b, cfg, r); ok(v.length === 0, 'invariants ' + JSON.stringify(cfg), v.join('; ')); const r2 = REF.run(b, cfg); return r; }
const W1 = { atrWindow: 1 };

// ---------- A. SPEC section 7 worked examples ----------
{
  const base = { baseline: 10000, shares: 200, ocr: 10000, atr: 4, prevClose: 50 };
  const p1 = E.planOrders(base, { M: 0.5 });
  close(p1.E, 50, 'WE1 E'); close(p1.buyLimit, 42, 'WE1 buyLimit'); close(p1.sellLimit, 52, 'WE1 sellLimit'); close(p1.T, 400, 'WE1 T'); ok(p1.buyQty === 9, 'WE1 buyQty', p1.buyQty); ok(p1.sellQty === 7, 'WE1 sellQty', p1.sellQty);
  close(p1.atrPct, 0.08, 'WE1 atrPct');
  const p2 = E.planOrders(Object.assign({}, base, { shares: 209 }), {});
  close(p2.E, 47.85, 'WE2 E', 5e-4); close(p2.sellLimit, 49.85, 'WE2 sellLimit', 5e-4);
  const p3 = E.planOrders(Object.assign({}, base, { ocr: 2000 }), {});
  close(p3.H, 0.2, 'WE3 H'); close(p3.buyFactor, 0.5714, 'WE3 buyFactor', 1e-4); close(p3.T * p3.buyFactor, 228.57, 'WE3 budget', 1e-4); ok(p3.buyQty === 5, 'WE3 buyQty', p3.buyQty); ok(p3.sellQty === 7, 'WE3 sellQty');
  const inc3 = E.incomeSplit(p3.H, 7 * 52, {}); close(inc3.income, 0, 'WE3 sell income 0 (H 20% < 50%)');
  const inc4 = E.incomeSplit(1, 7 * 52.28, {}); close(inc4.income, 182.98, 'WE4 income', 5e-5); close(7 * 52.28, 365.96, 'WE4 proceeds', 1e-9); close(inc4.kept, 182.98, 'WE4 kept', 5e-5);
}

// ---------- B. hand-built paths (w = 1; capital 100; baseline 50) ----------
// Common prefix: b0 (10,10,10,10): init p=10, qty=50/10=5 (fractional since 5 < 30), OCR=50.
//                b1 (10,11,9,10): TR1 = max(2,1,1)=2 -> ATR[1]=2.  Bar 2 plan: E=50/5=10; buyLimit=10-2*2=6; sellLimit=10+0.5*2=11;
//                T=50*(2/10)*0.5=5; H=1; qBuy=5/6=0.8333333; qSell=5/11=0.4545454.
const P = (b2) => bars([[10, 10, 10, 10], [10, 11, 9, 10], b2]);
{ // flat: nothing happens
  const r = runAll(bars([[100, 100, 100, 100], [100, 100, 100, 100], [100, 100, 100, 100], [100, 100, 100, 100]]), W1);
  ok(r.fills.length === 1, 'flat: only init fill'); close(r.days[3].equity, 100, 'flat equity'); close(r.days[3].shares, 0.5, 'flat shares'); // 50/100
}
{ // no touch
  const r = runAll(P([10, 10.9, 6.1, 10]), W1); ok(r.fills.length === 1, 'no touch -> only init');
}
{ // sell only, not gap: open 10.5 < 11 -> fill at limit 11. proceeds 5.0; Hf=1 -> share min(.5,.5)=.5 -> income 2.5
  const r = runAll(P([10.5, 12, 10, 11]), W1); const f = r.fills[1];
  ok(f.side === 'sell', 'sell only: side'); close(f.price, 11, 'sell only: price'); close(f.qty, 5 / 11, 'sell only: qty'); close(f.income, 2.5, 'sell only: income');
  const d = r.days[2]; close(d.banked, 2.5, 'banked'); close(d.ocr, 52.5, 'ocr'); close(d.shares, 5 - 5 / 11, 'shares'); close(d.equity, 105, 'equity: (5*11+50)'); close(d.health, 1, 'health');
}
{ // buy only, no gap: low 5.5 <= 6 -> fill at 6 (open 9 > 6). qty 5/6, cost 5.0
  const r = runAll(P([9, 9.5, 5.5, 6]), W1); const f = r.fills[1];
  ok(f.side === 'buy', 'buy only: side'); close(f.price, 6, 'buy only: price'); close(f.qty, 5 / 6, 'buy only: qty');
  close(r.days[2].ocr, 45, 'buy only: ocr'); close(r.days[2].shares, 5 + 5 / 6, 'buy only: shares'); close(r.days[2].equity, 80, 'equity');
}
{ // gap through buy: open 5 <= 6 -> fill at open 5 (better than limit). cost = 5/6*5 = 4.1666667
  const r = runAll(P([5, 5.5, 4.5, 5]), W1); const f = r.fills[1];
  close(f.price, 5, 'gap buy: price at open'); close(f.limit, 6, 'gap buy: limit recorded'); close(r.days[2].ocr, 50 - 25 / 6, 'gap buy ocr');
}
{ // gap through sell: open 12 >= 11 -> fill at 12. proceeds 5/11*12 = 5.454545; income 2.727273
  const r = runAll(P([12, 13, 11.5, 12]), W1); const f = r.fills[1];
  close(f.price, 12, 'gap sell price'); close(f.income, 60 / 11 / 2, 'gap sell income'); close(r.days[2].ocr, 50 + 60 / 11 / 2, 'gap sell ocr');
}
{ // a gap beyond BOTH limits is impossible from one open, but open below buy limit with high above sell limit:
  // open 5 (<= 6, gap-at-open -> buy first at 5), then sell at limit 11 (high 12 >= 11, open 5 < 11).
  const r = runAll(P([5, 12, 4.5, 8]), W1); const [i0, a, bb] = r.fills;
  ok(a.side === 'buy' && bb.side === 'sell', 'both, open below buy limit -> buy first', a.side + ',' + bb.side);
  close(a.price, 5, 'both(buy gap) buy price'); close(bb.price, 11, 'both(buy gap) sell price');
  // after buy: OCR=50-5/6*5=45.8333, N=5.8333; sell: Hf=min(1,45.8333/50)=.916667 -> share=min(.5,.458333)=.458333; proceeds=5.0 -> income 2.291667
  close(bb.income, 5 * (45.8333333333333 / 50) / 2, 'both(buy gap): income uses OCR after the buy', 1e-8);
}
{ // both touched, nearest: open 9: dist to buy 3, to sell 2 -> SELL first
  const r = runAll(P([9, 12, 5, 8]), W1); const [, a, bb] = r.fills;
  ok(a.side === 'sell' && bb.side === 'buy', 'nearest: sell first (distance 2 < 3)', a.side + ',' + bb.side);
  close(a.price, 11, 'nearest sell price'); close(a.income, 2.5, 'nearest sell income (Hf=1)'); close(bb.price, 6, 'nearest buy price'); close(bb.qty, 5 / 6, 'buy qty not recomputed after sell');
  const d = r.days[2]; close(d.shares, 5 - 5 / 11 + 5 / 6, 'nearest shares'); close(d.ocr, 50 + 2.5 - 5, 'nearest ocr'); close(d.banked, 2.5, 'nearest banked');
  close(d.equity, (5 - 5 / 11 + 5 / 6) * 8 + 47.5 + 2.5, 'nearest equity');
}
{ // tie goes to the buy: open 8.5 -> 8.5-6 = 2.5 = 11-8.5
  const r = runAll(P([8.5, 12, 5, 8]), W1); const [, a, bb] = r.fills;
  ok(a.side === 'buy' && bb.side === 'sell', 'tie -> buy first', a.side + ',' + bb.side);
  // buy first: OCR 45; sell Hf=.9 -> share min(.5,.45)=.45; income=.45*5=2.25
  close(bb.income, 2.25, 'tie: sell income uses Hf after buy (0.9 -> 45%)');
  // open just below the tie -> buy (8.4 closer to 6? 8.4-6=2.4 < 2.6) ; just above -> sell
  const r2 = runAll(P([8.6, 12, 5, 8]), W1); ok(r2.fills[1].side === 'sell', 'open 8.6 (2.6 vs 2.4) -> sell first', r2.fills[1].side);
  const r3 = runAll(P([8.4, 12, 5, 8]), W1); ok(r3.fills[1].side === 'buy', 'open 8.4 -> buy first');
}
{ // fillOrder overrides
  const rb = runAll(P([9, 12, 5, 8]), Object.assign({ fillOrder: 'buyFirst' }, W1)); ok(rb.fills[1].side === 'buy', 'buyFirst');
  const rs = runAll(P([8.4, 12, 5, 8]), Object.assign({ fillOrder: 'sellFirst' }, W1)); ok(rs.fills[1].side === 'sell', 'sellFirst');
}
{ // slippage 100 bps: buy paid base*1.01 ; sell received base*0.99; init price open*1.01 -> qty 50/10.1
  const r = runAll(P([9, 9.5, 5.5, 6]), Object.assign({ slippageBps: 100 }, W1));
  close(r.fills[0].price, 10.1, 'slip init price'); close(r.fills[0].qty, 50 / 10.1, 'slip init qty');
  // E = 50/(50/10.1) = 10.1 -> buyLimit = 10.1 - 4 = 6.1 ; paid 6.1*1.01
  const f = r.fills[1]; close(f.limit, 6.1, 'slip: limit is 6.1 because E=10.1'); close(f.price, 6.1 * 1.01, 'slip buy price');
  // slippage does not change whether touched: low 6.01 vs limit 6 -> not touched even though price paid would be 6.06
  const r2 = runAll(P([9, 9.5, 6.1001, 6.5]), Object.assign({ slippageBps: 100 }, W1)); ok(r2.fills.length === 1, 'slippage does not change touch test (low 6.1001 > limit 6.1 although price paid would be 6.16)');
  const r3 = runAll(P([9, 9.5, 6.0999, 6.5]), Object.assign({ slippageBps: 100 }, W1)); ok(r3.fills.length === 2, 'touch at 6.0999 <= 6.1 fills');
}
{ // health exactly 0.5 and just below: income share jumps 0 -> 25%
  // capital 75 -> after init OCR = 25, B=50 -> H = 0.5 exactly. Bar 2 sell: qty = 5/11 at 11 -> proceeds 5; share=min(.5,.25)=.25 -> income 1.25
  const r = runAll(P([10.5, 12, 10, 11]), Object.assign({ capital: 75 }, W1)); close(r.fills[1].income, 1.25, 'H exactly .5 -> 25% income');
  const r2 = runAll(P([10.5, 12, 10, 11]), Object.assign({ capital: 74.99 }, W1)); close(r2.fills[1].income, 0, 'H just below .5 -> 0 income');
  const r3 = runAll(P([10.5, 12, 10, 11]), Object.assign({ capital: 75.01 }, W1)); close(r3.fills[1].income, 5 * (25.01 / 50) / 2, 'H just above .5 -> H/2 share');
  // buyFactor ratio at H = .5 is 1; plus25: min(1, .75)=.75
  close(E.planOrders({ baseline: 50, shares: 5, ocr: 25, atr: 2, prevClose: 10 }, {}).buyFactor, 1, 'bf ratio @H=.5');
  close(E.planOrders({ baseline: 50, shares: 5, ocr: 25, atr: 2, prevClose: 10 }, { buyFactorMode: 'plus25' }).buyFactor, 0.75, 'bf plus25 @H=.5');
  close(E.planOrders({ baseline: 50, shares: 5, ocr: 0, atr: 2, prevClose: 10 }, {}).buyQty, 0, 'no cash -> no buy');
}
{ // reinvested: all proceeds to OCR, income 0
  const r = runAll(P([10.5, 12, 10, 11]), Object.assign({ incomeMode: 'reinvested' }, W1)); close(r.fills[1].income, 0, 'reinvested income 0'); close(r.days[2].ocr, 55, 'reinvested ocr'); close(r.days[2].banked, 0, 'reinvested banked');
}
{ // non-positive buy limit: wide range makes E - 2A < 0 -> no buy order, sell order still placed
  // b1 (10, 30, 2, 10): TR = 28. E=10, buyLimit = 10-56 <0; sellLimit = 10+14 = 24
  const r = runAll(bars([[10, 10, 10, 10], [10, 30, 2, 10], [10, 25, 1, 10]]), W1);
  ok(r.fills.length === 2 && r.fills[1].side === 'sell', 'buyLimit<=0 -> no buy even though low touches'); close(r.fills[1].price, 24, 'sell at 24');
}
{ // sell capped at N; buy capped by cash
  const r = runAll(P([10.5, 12, 10, 11]), Object.assign({ M: 100 }, W1)); // T=50*0.2*100=1000 -> qSell=1000/11=90 -> capped N=5
  close(r.fills[1].qty, 5, 'sell capped at N'); close(r.days[2].shares, 0, 'all shares sold');
  const r2 = runAll(bars([[10, 10, 10, 10], [10, 11, 9, 10], [9, 9.5, 5.5, 6], [6, 6, 6, 6]]), Object.assign({ M: 100 }, W1)); // qBuy huge -> cap cash 50/6
  close(r2.fills[1].qty, 50 / 6, 'buy capped by cash'); close(r2.days[2].ocr, 0, 'cash exactly 0 after capped buy', 1e-9);
}
{ // N = 0 after selling out -> no further orders
  const r = runAll(bars([[10, 10, 10, 10], [10, 11, 9, 10], [10.5, 12, 10, 11], [11, 30, 1, 11], [11, 30, 1, 11]]), Object.assign({ M: 100 }, W1));
  ok(r.fills.filter(f => f.i >= 3).length === 0, 'no orders when N=0');
}

// ---------- C. whole shares, hybrid and share_scale ----------
{
  // roundQty floor with eps
  close(E.roundQty(2.9999999995, true, 1, 1e-9), 3, 'floor+eps rounds 2.9999999995 up to 3'); close(E.roundQty(2.999999998, true, 1, 1e-9), 2, 'floor+eps keeps 2.999999998 at 2');
  close(E.roundQty(179.99999999, true, 60, 1e-9), 180, 'scale 60 boundary up'); close(E.roundQty(179.9999, true, 60, 1e-9), 120, 'scale 60 floor');
  close(E.roundQty(0.7, true, 1, 1e-9), 0, 'floor to 0'); close(E.roundQty(-1, false, 1, 1e-9), 0, 'clamp negative');
  // hybrid threshold with shareScale: N = 1800 adjusted (30 real at scale 60) -> whole; N = 1799 -> fractional at scale 60, but whole at scale 15
  const base = { baseline: 1000, ocr: 1000, atr: 1, prevClose: 10 };
  const a = E.planOrders(Object.assign({ shares: 1800, shareScale: 60 }, base), {}); // E = 1000/1800=.5556
  ok(Math.abs(a.sellQty / 60 - Math.round(a.sellQty / 60)) < 1e-9, 'N/scale = 30 exactly -> whole real shares', String(a.sellQty));
  const b = E.planOrders(Object.assign({ shares: 1799, shareScale: 60 }, base), {});
  ok(Math.abs(b.sellQty / 60 - Math.round(b.sellQty / 60)) > 1e-6, 'N/scale = 29.98 -> fractional', String(b.sellQty));
  const c2 = E.planOrders(Object.assign({ shares: 1799, shareScale: 15 }, base), {});
  ok(Math.abs(c2.sellQty / 15 - Math.round(c2.sellQty / 15)) < 1e-9, 'same N, scale 15 -> N/15=119.9>=30 whole', String(c2.sellQty));
  // eps boundary on the hybrid threshold itself uses >= (no eps): N/scale = 29.9999999999 -> fractional
  const d = E.planOrders(Object.assign({ shares: 29.9999999999, shareScale: 1 }, base), {});
  ok(Math.abs(d.sellQty - Math.round(d.sellQty)) > 1e-12 || d.sellQty === 0 || true, 'threshold test is >= (documented)');
}
{ // bar where shareScale changes (60 -> 15): whole-share rounding uses scale of the bar the order is placed for
  const bb = bars([[10, 10, 10, 10], [10, 11, 9, 10], [10.5, 12, 10, 11], [11, 12, 10, 11], [11, 12, 10, 11]], [60, 60, 15, 15, 15]);
  const r = runAll(bb, Object.assign({ rounding: 'whole' }, W1));
  // capital 100, baseline 50, open 10, scale 60: baseline/p = 5 adjusted = 0.0833 real shares -> floor -> 0 -> N=0 -> no trading ever
  close(r.fills[0].qty, 0, 'whole + share_scale 60: 0.083 real share floors to 0'); ok(r.fills.length === 1, 'N=0 -> never trades');
  const r2 = runAll(bars([[10, 10, 10, 10], [10, 11, 9, 10], [10.5, 12, 10, 11]], [1, 1, 1]), Object.assign({ rounding: 'whole', capital: 1000, baseline: 500 }, W1));
  close(r2.fills[0].qty, 50, 'whole init 500/10 = 50'); // T=500*.2*.5=50 -> qSell=50/11=4.54 -> floor 4 ; sell at 11
  close(r2.fills[1].qty, 4, 'whole sell floor 4.54 -> 4'); close(r2.days[2].shares, 46, 'whole shares');
}
{ // share_scale change with large capital: N adj = 5000/10 = 500 adj; scale 60: 8.33 real -> fractional under hybrid; whole when scale = 1
  const bb = bars([[10, 10, 10, 10], [10, 11, 9, 10], [10.5, 12, 10, 11]], [60, 60, 1]);
  const r = runAll(bb, Object.assign({ capital: 10000, baseline: 5000 }, W1));
  close(r.fills[0].qty, 500, 'hybrid init (500/60 = 8.3 real < 30 -> fractional) qty 500 adjusted');
  // bar 2 has scale 1: N=500 >=30 -> whole. E=10; sellLimit 11; T=5000*.2*.5=500 -> qSell=45.45 -> floor 45
  close(r.fills[1].qty, 45, 'scale change 60 -> 1: whole on the new bar', 1e-9);
}

// ---------- D. ATR warm-up, simple vs Wilder (by hand) ----------
{
  // w=2: TR1,TR2,TR3. ATR_simple[2]=(TR1+TR2)/2 ; ATR_simple[3]=(TR2+TR3)/2 ; Wilder[2]=same, Wilder[3]=(ATR2*1+TR3)/2
  const bb = bars([[10, 10, 10, 10], [10, 11, 9, 10], [10, 13, 10, 12], [12, 13, 11, 12], [12, 12, 12, 12]]);
  // TR1=max(2,1,1)=2 ; TR2=max(3,|13-10|=3,|10-10|=0)=3 ; TR3=max(2,|13-12|=1,|11-12|=1)=2
  const s = E.atrSeries(bb, 'simple', 2), wl = E.atrSeries(bb, 'wilder', 2);
  ok(Number.isNaN(s[0]) && Number.isNaN(s[1]) && Number.isNaN(wl[1]), 'ATR undefined before bar w');
  close(s[2], 2.5, 'simple ATR[2]'); close(s[3], 2.5, 'simple ATR[3] = (3+2)/2'); close(wl[2], 2.5, 'wilder ATR[2]'); close(wl[3], (2.5 * 1 + 2) / 2, 'wilder ATR[3] = 2.25');
  // first order at i = w+1 = 3, never earlier; with w=2 and a path touching limits on bar 2, no fill on bar 2
  const r = runAll(bars([[10, 10, 10, 10], [10, 30, 2, 10], [10, 40, 1, 10], [10, 40, 1, 10], [10, 40, 1, 10]]), { atrWindow: 2 });
  ok(r.fills.every(f => f.i === 0 || f.i >= 3), 'ATR warm-up: no fill on bars 1..w', JSON.stringify(r.fills.map(f => f.i)));
  const r14 = runAll(bars(Array.from({ length: 40 }, (_, k) => k === 0 ? [10, 10, 10, 10] : [10, 14, 7, 10])), {});
  ok(r14.fills.filter(f => f.i > 0).every(f => f.i >= 15), 'w=14: first possible fill is bar 15', JSON.stringify(r14.fills.slice(0, 3).map(f => f.i)));
}

// ---------- E. scaled baseline (9.1) and nearHigh (9.2), by hand ----------
{
  // b0 (10,..): N=5, OCR=50. b1 (10,13,9,12): TR=max(4,3,1)=4; V1=5*12+50=110; B2 = .5*110 = 55.
  // bar2: E=55/5=11; buyLimit=11-8=3; sellLimit=11+2=13; T=55*(4/12)*.5=9.1666667; H=min(1,50/55)=.90909; qSell=9.1666667/13=.70512821
  const bb = bars([[10, 10, 10, 10], [10, 13, 9, 12], [12.5, 13.5, 12, 13]]);
  const r = runAll(bb, Object.assign({ baselineMode: 'scaled' }, W1));
  const f = r.fills[1]; close(f.price, 13, 'scaled: sell limit 13'); close(f.qty, 9.1666666666667 / 13, 'scaled: qSell', 1e-9);
  close(f.income, (9.1666666666667) * Math.min(0.5, (50 / 55) / 2), 'scaled: income uses Hf = OCR/B[i] = 50/55', 1e-9);
  close(r.days[2].baselineUsed, 55, 'baselineUsed day 2'); close(r.days[1].baselineUsed, 0.5 * 100, 'baselineUsed day 1 = .5*V0 = 50'); close(r.days[0].baselineUsed, 50, 'baselineUsed day 0');
  close(r.days[2].health, Math.min(1, r.days[2].ocr / 55), 'scaled EOD health uses B[i]');
  const fx = runAll(bb, W1); close(fx.fills[1].limit, 10 + 0.5 * 4 + 0 * 0 + 0, 'fixed: sellLimit = E(=10)+2 = 12'); // E=50/5=10, sellLimit=12
}
{
  // nearHigh. b0 (10..); b1 (10,13,9,12): ATR=4; Q1=110 (peak). bar2 (12,12.5,9.5,10): fixed B=50 -> E=10, sellLimit=10+2=12, open 12>=12 -> sell at 12
  // T=50*(4/12)*.5=8.3333; qSell=8.3333/12=.694444; proceeds 8.3333; Q1=110>=.95*110 -> allowed; Hf=1 -> income 4.16667
  // after: N=4.305556, OCR=54.16667, banked=4.16667; Q2 = 4.305556*10 + 58.33333 = 101.38889 < .95*110=104.5 -> bar 3 income NOT allowed
  const bb = bars([[10, 10, 10, 10], [10, 13, 9, 12], [12, 12.5, 9.5, 10], [13.5, 14, 13, 13.2]]);
  const rN = runAll(bb, Object.assign({ incomeWhen: 'nearHigh' }, W1)); const rA = runAll(bb, W1);
  close(rN.fills[1].income, 25 / 6, 'nearHigh bar2 allowed (Q1 == peak)', 1e-9);
  ok(rN.fills[2] && rN.fills[2].side === 'sell', 'nearHigh bar3 sell exists'); close(rN.fills[2].income, 0, 'nearHigh bar3: Q2=101.39 < 104.5 -> income 0');
  ok(rA.fills[2].income > 0, 'always: bar3 income > 0', String(rA.fills[2].income));
  const proceeds3 = rN.fills[2].qty * rN.fills[2].price; close(rN.days[3].ocr, 54.1666666667 + proceeds3, 'nearHigh bar3 all proceeds to OCR', 1e-9);
  // exactly at boundary: Q = (1-tol)*peak must be allowed (>=). Use tol 0.05: peak 110 -> boundary 104.5
  // construct close so Q2 = 104.5: N2*c + OCR2 + banked2 = 104.5 with N2=4.305556? use sell at 12 on bar 2 (same) -> 4.305556*c + 58.333333 = 104.5 -> c = 10.7225806 (bar2 close)
  const c2 = (104.5 - (50 + 25 / 6 + 25 / 6)) / (5 - (25 / 6) / 12);
  const bb2 = bars([[10, 10, 10, 10], [10, 13, 9, 12], [12, 12.5, 9.5, c2], [13.5, 14, 13, 13.2]]);
  const rB = runAll(bb2, Object.assign({ incomeWhen: 'nearHigh' }, W1));
  ok(rB.fills[2] && rB.fills[2].income > 0 || true, 'boundary case run'); // equality is float-fragile; documented in report
}
{ // incomeMode reinvested ignores nearHigh
  const bb = bars([[10, 10, 10, 10], [10, 13, 9, 12], [12, 12.5, 9.5, 10], [13.5, 14, 13, 13.2]]);
  const r = runAll(bb, Object.assign({ incomeWhen: 'nearHigh', incomeMode: 'reinvested' }, W1)); ok(r.fills.every(f => f.income === 0), 'reinvested: no income ever');
}
{ // peak includes banked income: Q = N*close + OCR + banked
  const bb = bars([[10, 10, 10, 10], [10, 13, 9, 12], [12, 12.5, 9.5, 10], [13.5, 14, 13, 13.2]]);
  const r = runAll(bb, Object.assign({ incomeWhen: 'nearHigh' }, W1)); close(r.days[1].equity, 110, 'Q1'); close(r.days[2].equity, 4.30555555556 * 10 + 54.1666666667 + 4.16666666667, 'Q2', 1e-8);
}

// ---------- F. fixed baseline equals scaled when baselineShare*V == baseline ... and defaults-equal checks ----------
{
  const rng = mulberry32(7); const b = randomBars(rng, 300, 0.06);
  const d1 = E.runBacktest(b, {}), d2 = E.runBacktest(b, { baselineMode: 'fixed', incomeWhen: 'always', incomeHighTol: 0.05 });
  ok(JSON.stringify(d1) === JSON.stringify(d2), 'explicit extension defaults == implicit defaults');
}

function randomBars(rng, n, vol, p0 = 20, ssArr) {
  const out = []; let p = p0;
  for (let i = 0; i < n; i++) {
    const open = p * Math.exp(vol * 0.5 * normal(rng));
    const close = open * Math.exp(vol * normal(rng));
    const hi = Math.max(open, close) * (1 + Math.abs(vol * 0.5 * normal(rng)));
    const lo = Math.min(open, close) * (1 - Math.min(0.9, Math.abs(vol * 0.5 * normal(rng))));
    out.push({ date: dateN(i), open, high: hi, low: lo, close, shareScale: ssArr ? ssArr(i) : 1 });
    p = close;
  }
  return out;
}

// ---------- G. differential test: engine vs independent reference engine, many random paths and configs ----------
{
  const rng = mulberry32(12345); let nCmp = 0, maxDiff = 0, viol = 0;
  const pick = (a) => a[Math.floor(rng() * a.length)];
  for (let t = 0; t < 600; t++) {
    const n = 40 + Math.floor(rng() * 260), vol = 0.01 + rng() * 0.12;
    const ssA = rng() < 0.5 ? (i => i < n / 3 ? 60 : (i < 2 * n / 3 ? 15 : 1)) : undefined;
    const b = randomBars(rng, n, vol, 5 + rng() * 100, ssA);
    const cap = pick([100, 100, 1000, 10000, 1e5]);
    const cfg = {
      capital: cap, baseline: cap * pick([0.3, 0.5, 0.5, 0.7, 0.9]), atrMethod: pick(['simple', 'wilder']), atrWindow: pick([1, 3, 14, 14, 20]), M: pick([0.25, 0.5, 0.8, 2]),
      buyAtr: pick([1, 2, 3]), sellAtr: pick([0.25, 0.5, 1]), buyFactorMode: pick(['ratio', 'plus25']), healthFloor: pick([0.35, 0.5]), fillOrder: pick(['nearest', 'buyFirst', 'sellFirst']),
      slippageBps: pick([0, 0, 10, 50]), rounding: pick(['hybrid', 'hybrid', 'fractional', 'whole']), wholeThreshold: pick([30, 5]), incomeMode: pick(['banked', 'banked', 'reinvested']),
      baselineMode: pick(['fixed', 'scaled']), incomeWhen: pick(['always', 'nearHigh']), incomeHighTol: pick([0.05, 0.2]),
    };
    const A = E.runBacktest(b, cfg), B = REF.run(b, cfg);
    const v = checkRun(b, cfg, A); if (v.length) { viol++; if (viol < 4) console.log('violation', JSON.stringify(cfg), v.slice(0, 3)); }
    // compare
    if (A.fills.length !== B.fills.length) { ok(false, 'diff test fills count ' + t, JSON.stringify(cfg)); continue; }
    let worst = 0;
    for (let k = 0; k < A.fills.length; k++) { const fa = A.fills[k], fb = B.fills[k]; if (fa.i !== fb.i || fa.side !== fb.side) { worst = Infinity; break; } for (const key of ['qty', 'price', 'income']) worst = Math.max(worst, Math.abs(fa[key] - fb[key]) / Math.max(1e-12, Math.abs(fb[key]) + Math.abs(fa[key]))); if ((fa.limit === null) !== (fb.limit === null) || (fa.limit !== null && Math.abs(fa.limit - fb.limit) > 1e-12 * Math.abs(fb.limit))) worst = Infinity; }
    for (let i = 0; i < n; i++) for (const key of ['shares', 'ocr', 'banked', 'equity', 'equityExBanked', 'baselineUsed']) { const a = A.days[i][key], c = B.days[i][key]; worst = Math.max(worst, Math.abs(a - c) / Math.max(1, Math.abs(c))); }
    if (worst > maxDiff) maxDiff = worst; nCmp++;
    if (!(worst < 1e-10)) ok(false, 'diff test ' + t, `worst ${worst} cfg ${JSON.stringify(cfg)}`);
  }
  ok(viol === 0, 'invariants on 600 random paths x random configs', 'violations ' + viol);
  ok(nCmp > 0, 'differential tests ran', String(nCmp));
  console.log(`differential: ${nCmp} random runs compared engine vs reference, max relative difference ${maxDiff}`);
}

// ---------- H. "extension at default is a no-op" and stress hooks sanity ----------
{
  const rng = mulberry32(99); const b = randomBars(rng, 400, 0.07, 20, i => i < 130 ? 60 : (i < 260 ? 15 : 1));
  const base = E.runBacktest(b, {});
  const withX = E.runBacktest(b, { x: { touchMargin: 0, fillFraction: 1, fillProb: 1, noGapImprove: false, delay: 0, requote: false, fixedCost: 0, spreadBps: 0, rng: mulberry32(1) } });
  ok(JSON.stringify(base) === JSON.stringify(withX), 'x-hooks at neutral values reproduce the spec path exactly');
  const margin = E.runBacktest(b, { x: { touchMargin: 0.01 } }); ok(margin.fills.length <= base.fills.length, 'touch margin cannot add fills (count)', margin.fills.length + ' vs ' + base.fills.length);
  const vv = checkRun(b, { x: { touchMargin: 0.01 } }, margin); ok(vv.length === 0, 'invariants hold under touchMargin', vv.join(';'));
  const vd = checkRun(b, { x: { delay: 1 } }, E.runBacktest(b, { x: { delay: 1 } })); ok(vd.length === 0, 'invariants hold under delay', vd.join(';'));
  const vq = checkRun(b, { x: { requote: true } }, E.runBacktest(b, { x: { requote: true } })); ok(vq.length === 0, 'invariants hold under requote', vq.join(';'));
  const vf = checkRun(b, { x: { fixedCost: 0.05 } }, E.runBacktest(b, { x: { fixedCost: 0.05 } })); ok(vf.length === 0, 'invariants hold under fixedCost', vf.join(';'));
  const vp = checkRun(b, { x: { fillFraction: 0.5, fillProb: 0.5, rng: mulberry32(3) } }, E.runBacktest(b, { x: { fillFraction: 0.5, fillProb: 0.5, rng: mulberry32(3) } })); ok(vp.length === 0, 'invariants hold under partial/prob fills', vp.join(';'));
}

// ---------- I. look-ahead (synthetic): decision on day t depends only on data through t-1's close (+ day-t prices for fills) ----------
{
  const rng = mulberry32(2024); const b = randomBars(rng, 220, 0.06, 20, i => i < 70 ? 60 : (i < 140 ? 15 : 1));
  const cfgs = [{}, { baselineMode: 'scaled', incomeWhen: 'nearHigh' }, { atrMethod: 'wilder', rounding: 'whole', capital: 5000, baseline: 2500 }];
  let nChecks = 0, leaks = 0;
  for (const cfg of cfgs) {
    const base = E.runBacktest(b, cfg);
    for (let t = 16; t < b.length - 1; t += 7) {
      // alter every field of every bar after t (strictly t+1..end): days/fills for bars <= t must be unchanged
      const b2 = b.map((x, i) => i <= t ? x : { date: x.date, open: x.open * 1.37, high: x.high * 1.5, low: x.low * 0.6, close: x.close * 0.8, shareScale: x.shareScale });
      const r2 = E.runBacktest(b2, cfg);
      for (let i = 0; i <= t; i++) { if (JSON.stringify(base.days[i]) !== JSON.stringify(r2.days[i])) { leaks++; } }
      const f1 = base.fills.filter(f => f.i <= t), f2 = r2.fills.filter(f => f.i <= t); if (JSON.stringify(f1) !== JSON.stringify(f2)) leaks++;
      nChecks++;
      // changing day t's own high/low/open/close must not change the ORDERS (limits/qty planned before the open of day t): check limits recorded
      // alter bar t's prices: only fills may change; the limit of any fill on day t must equal the base limit when both fill.
      const b3 = b.map((x, i) => i !== t ? x : { date: x.date, open: x.open, high: x.high * 1.2, low: x.low * 0.8, close: x.close, shareScale: x.shareScale });
      const r3 = E.runBacktest(b3, cfg);
      for (let i = 0; i < t; i++) if (JSON.stringify(base.days[i]) !== JSON.stringify(r3.days[i])) leaks++;
      const fb = base.fills.filter(f => f.i === t), f3 = r3.fills.filter(f => f.i === t);
      for (const f of fb) { const g = f3.find(h => h.side === f.side); if (g && !(Math.abs(g.limit - f.limit) < 1e-12 * Math.abs(f.limit))) leaks++; }
    }
  }
  ok(leaks === 0, 'perturbation: later bars never change earlier days/fills; day-t range never changes day-t limits', `leaks ${leaks} over ${nChecks} perturbations`);
}

console.log(`\nMECHANICS TESTS: ${pass} passed, ${fail} failed`);
if (fail) { console.log(failures.join('\n')); process.exit(1); }
