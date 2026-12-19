'use strict';
// Independent implementation of spec/SPEC.md (sections 1-9). Pure function of (bars, cfg).
// cfg.x is an OPTIONAL bundle of execution-stress extensions (not part of the spec). With cfg.x undefined every code path is the spec.
//   x.touchMargin   fraction m: buy needs low <= buyLimit*(1-m); sell needs high >= sellLimit*(1+m). Fill price rule unchanged.
//   x.fillFraction  f in (0,1]: partial fill, the filled quantity is f * order quantity (deterministic).
//   x.fillProb      p in [0,1]: independent Bernoulli(p) per touched order (needs x.rng, a function returning U[0,1)).
//   x.noGapImprove  true: gap-through fills are priced at the limit rather than at the open.
//   x.delay         1: orders for bar i are computed from information through bar i-2 (ATR[i-2], close[i-2]); state N,OCR current.
//   x.requote       true: on a day when both sides fill, the second order is re-planned from the post-first-fill state and the same ATR.
//   x.fixedCost     dollars charged per fill (deducted from OCR; accounted as a cost, not income). Clipped so cash >= 0.
//   x.spreadBps     alias: extra adverse bps on every fill, on top of slippageBps (kept separate for reporting).
const DEFAULTS = {
  capital: 100, baseline: 50, atrMethod: 'simple', atrWindow: 14, M: 0.5, buyAtr: 2, sellAtr: 0.5,
  buyFactorMode: 'ratio', healthFloor: 0.35, fillOrder: 'nearest', slippageBps: 0, rounding: 'hybrid', wholeThreshold: 30,
  incomeMode: 'banked', incomeMinHealth: 0.5, incomeMaxShare: 0.5, eps: 1e-9,
  baselineMode: 'fixed', incomeWhen: 'always', incomeHighTol: 0.05,
};

function resolveCfg(cfg) {
  const c = Object.assign({}, DEFAULTS, cfg || {});
  if (!['simple', 'wilder'].includes(c.atrMethod)) throw new Error('atrMethod');
  if (!['ratio', 'plus25'].includes(c.buyFactorMode)) throw new Error('buyFactorMode');
  if (!['nearest', 'buyFirst', 'sellFirst'].includes(c.fillOrder)) throw new Error('fillOrder');
  if (!['hybrid', 'fractional', 'whole'].includes(c.rounding)) throw new Error('rounding');
  if (!['banked', 'reinvested'].includes(c.incomeMode)) throw new Error('incomeMode');
  if (!['fixed', 'scaled'].includes(c.baselineMode)) throw new Error('baselineMode');
  if (!['always', 'nearHigh'].includes(c.incomeWhen)) throw new Error('incomeWhen');
  if (!(c.incomeHighTol >= 0 && c.incomeHighTol < 1)) throw new Error('incomeHighTol');
  if (!(Number.isInteger(c.atrWindow) && c.atrWindow >= 1)) throw new Error('atrWindow');
  return c;
}

function trueRange(bars, i) { // i >= 1
  const b = bars[i], pc = bars[i - 1].close;
  return Math.max(b.high - b.low, Math.abs(b.high - pc), Math.abs(b.low - pc));
}

// ATR series; atr[j] defined (finite) for j >= w, NaN before.
function atrSeries(bars, method, w) {
  const n = bars.length, atr = new Array(n).fill(NaN), tr = new Array(n).fill(NaN);
  for (let i = 1; i < n; i++) tr[i] = trueRange(bars, i);
  if (n <= w) return atr;
  if (method === 'simple') {
    for (let j = w; j < n; j++) { let s = 0; for (let k = j - w + 1; k <= j; k++) s += tr[k]; atr[j] = s / w; }
  } else {
    let s = 0; for (let k = 1; k <= w; k++) s += tr[k];
    atr[w] = s / w;
    for (let j = w + 1; j < n; j++) atr[j] = (atr[j - 1] * (w - 1) + tr[j]) / w;
  }
  return atr;
}

function roundQty(x, whole, scale, eps) {
  let q = whole ? Math.floor(x / scale + eps) * scale : x;
  if (!(q > 0)) q = 0;
  return q;
}

function buyFactor(H, c) {
  let bf = c.buyFactorMode === 'ratio' ? Math.min(1, H / c.healthFloor) : Math.min(1, H + 0.25);
  if (!(bf > 0)) bf = 0;
  return bf > 1 ? 1 : bf;
}

// pure helper for worked examples (SPEC section 6). args: baseline, shares, ocr, atr, prevClose, [shareScale]
function planOrders(a, cfg) {
  const c = resolveCfg(cfg), slip = c.slippageBps / 1e4;
  const scale = a.shareScale === undefined ? 1 : a.shareScale;
  const B = a.baseline, N = a.shares, OCR = a.ocr, A = a.atr, C = a.prevClose;
  const atrPct = A / C, H = Math.min(1, OCR / B);
  const out = { E: NaN, atrPct, T: B * atrPct * c.M, H, buyFactor: buyFactor(H, c), buyLimit: NaN, sellLimit: NaN, buyQty: 0, sellQty: 0 };
  if (!(N > 0)) return out;
  const E = B / N; out.E = E;
  const buyLimit = E - c.buyAtr * A, sellLimit = E + c.sellAtr * A;
  out.buyLimit = buyLimit; out.sellLimit = sellLimit;
  const whole = c.rounding === 'whole' ? true : c.rounding === 'fractional' ? false : (N / scale >= c.wholeThreshold);
  if (buyLimit > 0) {
    let q = out.T * out.buyFactor / buyLimit;
    q = Math.min(q, OCR / (buyLimit * (1 + slip)));
    out.buyQty = roundQty(q, whole, scale, c.eps);
  }
  let qs = Math.min(out.T / sellLimit, N);
  out.sellQty = roundQty(qs, whole, scale, c.eps);
  return out;
}

function incomeSplit(H, proceeds, cfg) {
  const c = resolveCfg(cfg);
  const share = H < c.incomeMinHealth ? 0 : Math.min(c.incomeMaxShare, H / 2);
  const income = proceeds * share;
  return { income, kept: proceeds - income };
}

function runBacktest(bars, cfgIn) {
  const c = resolveCfg(cfgIn);
  const x = (cfgIn && cfgIn.x) || null;
  const n = bars.length, w = c.atrWindow, slip0 = c.slippageBps / 1e4 + ((x && x.spreadBps) ? x.spreadBps / 1e4 : 0);
  const slip = slip0;
  const scaleOf = i => (bars[i].shareScale === undefined || bars[i].shareScale === null) ? 1 : bars[i].shareScale;
  const atr = atrSeries(bars, c.atrMethod, w);
  const days = new Array(n), fills = [];
  const fixedCost = x && x.fixedCost ? x.fixedCost : 0;
  let N = 0, OCR = c.capital, banked = 0;
  const baselineShare = c.baseline / c.capital;
  let peakQ = -Infinity, Qprev = NaN, Vprev = NaN;

  function payFixed(qty) { if (fixedCost > 0 && qty > 0) { const f = Math.min(fixedCost, OCR); OCR -= f; } }

  // ---- bar 0
  {
    const p = bars[0].open * (1 + slip);
    const raw = c.baseline / p;
    const sc = scaleOf(0);
    const whole = c.rounding === 'whole' ? true : c.rounding === 'fractional' ? false : (raw / sc >= c.wholeThreshold ? true : false);
    let qty = roundQty(raw, whole, sc, c.eps);
    if (qty * p > c.capital) qty = c.capital / p; // clip, never the account
    N = qty; OCR = c.capital - qty * p; if (OCR < 0) OCR = 0;
    fills.push({ i: 0, date: bars[0].date, side: 'init', qty, price: p, limit: null, income: 0 });
    payFixed(qty);
  }
  function endOfDay(i, Bi) {
    const cl = bars[i].close;
    const eq = N * cl + OCR + banked, exb = N * cl + OCR;
    const h = Bi > 0 ? Math.min(1, OCR / Bi) : 0;
    days[i] = { i, date: bars[i].date, close: cl, shares: N, ocr: OCR, banked, health: h, equity: eq, equityExBanked: exb, baselineUsed: Bi };
    if (eq > peakQ) peakQ = eq;
    Qprev = eq; Vprev = exb;
  }
  endOfDay(0, c.baseline);

  for (let i = 1; i < n; i++) {
    const b = bars[i];
    const B = c.baselineMode === 'scaled' ? baselineShare * Vprev : c.baseline;
    if (i >= w + 1 && N > 0 && B > 0) {
      const lag = x && x.delay ? x.delay : 0;
      const jA = i - 1 - lag;
      const A = atr[jA], C = bars[jA].close;
      if (Number.isFinite(A)) {
        const sc = scaleOf(i);
        // income gate for the bar (decided before the open, from close[i-1] information)
        let incomeAllowed = c.incomeMode === 'banked';
        if (incomeAllowed && c.incomeWhen === 'nearHigh') incomeAllowed = Qprev >= (1 - c.incomeHighTol) * peakQ;
        // plan
        const E0 = B / N;
        const bL = E0 - c.buyAtr * A, sL = E0 + c.sellAtr * A;
        const T = B * (A / C) * c.M;
        const H0 = Math.min(1, OCR / B);
        const bf = buyFactor(H0, c);
        const whole = c.rounding === 'whole' ? true : c.rounding === 'fractional' ? false : (N / sc >= c.wholeThreshold);
        let qBuy = 0, qSell = 0;
        if (bL > 0) { let q = T * bf / bL; q = Math.min(q, OCR / (bL * (1 + slip))); qBuy = roundQty(q, whole, sc, c.eps); }
        qSell = roundQty(Math.min(T / sL, N), whole, sc, c.eps);
        let buyLimit = bL, sellLimit = sL;
        // fill tests
        const mB = x && x.touchMargin ? x.touchMargin : 0;
        let buyTouch = qBuy > 0 && b.low <= buyLimit * (1 - mB);
        let sellTouch = qSell > 0 && b.high >= sellLimit * (1 + mB);
        if (x && x.fillProb !== undefined && x.fillProb < 1) {
          if (buyTouch && !(x.rng() < x.fillProb)) buyTouch = false;
          if (sellTouch && !(x.rng() < x.fillProb)) sellTouch = false;
        }
        const ff = x && x.fillFraction ? x.fillFraction : 1;
        const gapPrice = !(x && x.noGapImprove);
        function doBuy(qty, limit) {
          const open = b.open;
          const base = (gapPrice && open <= limit) ? open : limit;
          const price = base * (1 + slip);
          let q = qty;
          if (q * price > OCR) q = OCR / price;
          if (!(q > 0)) return;
          N += q; OCR -= q * price; if (OCR < 0) OCR = 0;
          fills.push({ i, date: b.date, side: 'buy', qty: q, price, limit, income: 0 });
          payFixed(q);
        }
        function doSell(qty, limit) {
          const open = b.open;
          const base = (gapPrice && open >= limit) ? open : limit;
          const price = base * (1 - slip);
          let q = qty; if (q > N) q = N;
          if (!(q > 0)) return;
          const proceeds = q * price;
          let income = 0;
          if (incomeAllowed) {
            const Hf = Math.min(1, OCR / B);
            const share = Hf < c.incomeMinHealth ? 0 : Math.min(c.incomeMaxShare, Hf / 2);
            income = proceeds * share;
          }
          N -= q; if (N < 0) N = 0;
          banked += income; OCR += proceeds - income;
          fills.push({ i, date: b.date, side: 'sell', qty: q, price, limit, income });
          payFixed(q);
        }
        let order;
        if (buyTouch && sellTouch) {
          if (c.fillOrder === 'buyFirst') order = 'buy';
          else if (c.fillOrder === 'sellFirst') order = 'sell';
          else if (b.open <= buyLimit) order = 'buy';
          else if (b.open >= sellLimit) order = 'sell';
          else order = (b.open - buyLimit) <= (sellLimit - b.open) ? 'buy' : 'sell';
        }
        if (buyTouch && sellTouch) {
          if (order === 'buy') {
            doBuy(qBuy * ff, buyLimit);
            if (x && x.requote) { const s2 = replanSell(); if (s2 > 0) doSell(s2 * ff, s2lim); } else doSell(qSell * ff, sellLimit);
          } else {
            doSell(qSell * ff, sellLimit);
            if (x && x.requote) { const q2 = replanBuy(); if (q2 > 0) doBuy(q2 * ff, b2lim); } else doBuy(qBuy * ff, buyLimit);
          }
        } else if (buyTouch) doBuy(qBuy * ff, buyLimit);
        else if (sellTouch) doSell(qSell * ff, sellLimit);
        // re-quote helpers (only used with x.requote); the second order is only placed if its (new) limit is still touched
        var s2lim, b2lim;
        function replanSell() {
          if (!(N > 0)) return 0;
          const E = B / N; s2lim = E + c.sellAtr * A; if (!(b.high >= s2lim * (1 + mB))) return 0;
          const T2 = B * (A / C) * c.M; const wh = c.rounding === 'whole' ? true : c.rounding === 'fractional' ? false : (N / sc >= c.wholeThreshold);
          return roundQty(Math.min(T2 / s2lim, N), wh, sc, c.eps);
        }
        function replanBuy() {
          if (!(N > 0)) return 0;
          const E = B / N; b2lim = E - c.buyAtr * A; if (!(b2lim > 0) || !(b.low <= b2lim * (1 - mB))) return 0;
          const Hh = Math.min(1, OCR / B); const bf2 = buyFactor(Hh, c); const T2 = B * (A / C) * c.M;
          const wh = c.rounding === 'whole' ? true : c.rounding === 'fractional' ? false : (N / sc >= c.wholeThreshold);
          let q = Math.min(T2 * bf2 / b2lim, OCR / (b2lim * (1 + slip)));
          return roundQty(q, wh, sc, c.eps);
        }
      }
    }
    endOfDay(i, B);
  }
  return { days, fills };
}

module.exports = { DEFAULTS, resolveCfg, runBacktest, planOrders, incomeSplit, atrSeries, roundQty, trueRange };
