'use strict';
/*
 * Independent implementation of the core-position strategy backtest.
 * Source of truth: soxl-backtest/SPEC.md (section numbers in comments refer to it).
 * Written for literal faithfulness and clarity, not speed. Zero dependencies.
 *
 * Exports: runBacktest(bars, cfg), planOrders(state, cfg), incomeSplit(H, proceeds, cfg)
 */

// ---------------------------------------------------------------------------
// Section 2: configuration and defaults
// ---------------------------------------------------------------------------

const DEFAULTS = Object.freeze({
  capital: 100,
  baseline: 50,
  atrMethod: 'simple',
  atrWindow: 14,
  M: 0.5,
  buyAtr: 2,
  sellAtr: 0.5,
  buyFactorMode: 'ratio',
  healthFloor: 0.35,
  fillOrder: 'nearest',
  slippageBps: 0,
  rounding: 'hybrid',
  wholeThreshold: 30,
  incomeMode: 'banked',
  incomeMinHealth: 0.5,
  incomeMaxShare: 0.5,
  eps: 1e-9,
  // Section 9: opt-in extensions; the defaults are the card (sections 1 to 8 exactly).
  baselineMode: 'fixed',
  incomeWhen: 'always',
  incomeHighTol: 0.05,
});

const ENUMS = {
  atrMethod: ['simple', 'wilder'],
  buyFactorMode: ['ratio', 'plus25'],
  fillOrder: ['nearest', 'buyFirst', 'sellFirst'],
  rounding: ['hybrid', 'fractional', 'whole'],
  incomeMode: ['banked', 'reinvested'],
  baselineMode: ['fixed', 'scaled'],   // section 9
  incomeWhen: ['always', 'nearHigh'],  // section 9
};

/** Merge a (possibly partial) cfg over the defaults and reject unknown enum values. */
function resolveConfig(cfg) {
  const c = Object.assign({}, DEFAULTS);
  if (cfg) {
    for (const key of Object.keys(cfg)) {
      if (cfg[key] !== undefined) c[key] = cfg[key];
    }
  }
  for (const key of Object.keys(ENUMS)) {
    if (ENUMS[key].indexOf(c[key]) < 0) {
      throw new Error('invalid ' + key + ': ' + String(c[key]));
    }
  }
  if (!Number.isInteger(c.atrWindow) || c.atrWindow < 1) {
    throw new Error('invalid atrWindow: ' + String(c.atrWindow));
  }
  // Section 9: incomeHighTol must satisfy 0 <= incomeHighTol < 1 (checked whatever the other settings are).
  if (typeof c.incomeHighTol !== 'number' || !Number.isFinite(c.incomeHighTol) ||
      c.incomeHighTol < 0 || c.incomeHighTol >= 1) {
    throw new Error('invalid incomeHighTol: ' + String(c.incomeHighTol));
  }
  return c;
}

// ---------------------------------------------------------------------------
// Section 3: true range and ATR
// ---------------------------------------------------------------------------

/** TR[i] for i >= 1. */
function trueRange(bars, i) {
  const bar = bars[i];
  const prevClose = bars[i - 1].close;
  return Math.max(
    bar.high - bar.low,
    Math.abs(bar.high - prevClose),
    Math.abs(bar.low - prevClose)
  );
}

/**
 * ATR[j] for every index j; null where unavailable (j < w).
 * simple: ATR[j] = mean(TR[j-w+1 .. j])
 * wilder: ATR[w] = mean(TR[1 .. w]); ATR[j] = (ATR[j-1]*(w-1) + TR[j]) / w for j > w
 */
function computeAtr(bars, w, method) {
  const n = bars.length;
  const tr = new Array(n).fill(null);
  for (let i = 1; i < n; i++) tr[i] = trueRange(bars, i);

  const atr = new Array(n).fill(null);
  for (let j = w; j < n; j++) {
    if (method === 'simple') {
      let sum = 0;
      for (let k = j - w + 1; k <= j; k++) sum += tr[k];
      atr[j] = sum / w;
    } else if (j === w) {
      let sum = 0;
      for (let k = 1; k <= w; k++) sum += tr[k];
      atr[j] = sum / w;
    } else {
      atr[j] = (atr[j - 1] * (w - 1) + tr[j]) / w;
    }
  }
  return atr;
}

// ---------------------------------------------------------------------------
// Section 5.3: rounding
// ---------------------------------------------------------------------------

/** roundQty(x, whole, scale): whole ? floor(x / scale + eps) * scale : x, clamped to >= 0. */
function roundQty(x, whole, eps, scale) {
  const sc = scale === undefined ? 1 : scale;
  const r = whole ? Math.floor(x / sc + eps) * sc : x;
  return r > 0 ? r : 0;
}

/** Section 4 step 6: the day's `whole` flag, from N at that moment. */
function wholeFlagForShares(N, c, scale) {
  if (c.rounding === 'whole') return true;
  if (c.rounding === 'fractional') return false;
  return N / (scale === undefined ? 1 : scale) >= c.wholeThreshold; // hybrid, in real shares
}

// ---------------------------------------------------------------------------
// Section 4 step 5: buy factor
// ---------------------------------------------------------------------------

function buyFactorFor(H, c) {
  let bf;
  if (c.buyFactorMode === 'plus25') {
    bf = Math.min(1, H + 0.25);
  } else {
    // 'ratio': min(1, H / healthFloor). A non-positive floor is treated as "always healthy enough".
    bf = c.healthFloor > 0 ? Math.min(1, H / c.healthFloor) : 1;
  }
  return Math.max(0, Math.min(1, bf)); // never above 1, never below 0
}

// ---------------------------------------------------------------------------
// planOrders: section 4 steps 1-9 as a pure function
// ---------------------------------------------------------------------------

/**
 * state: { baseline, shares, ocr, atr, prevClose }
 *   (atr = ATR[i-1], prevClose = close[i-1]; baseline falls back to cfg.baseline if absent)
 * returns { E, atrPct, T, H, buyFactor, buyLimit, sellLimit, buyQty, sellQty }
 */
function planOrders(state, cfg) {
  const c = resolveConfig(cfg);
  const baseline = state.baseline !== undefined && state.baseline !== null ? state.baseline : c.baseline;
  const N = state.shares;
  const OCR = state.ocr;
  const A = state.atr;
  const C = state.prevClose;
  const scale = state.scale === undefined ? 1 : state.scale;
  const slip = c.slippageBps / 1e4;

  // Step 1
  const atrPct = A / C;
  // Step 4
  const T = baseline * atrPct * c.M;
  // Step 5
  const H = Math.min(1, OCR / baseline);
  const buyFactor = buyFactorFor(H, c);
  // Step 6
  const whole = wholeFlagForShares(N, c, scale);

  // Step 2: no orders when N <= 0
  if (!(N > 0)) {
    return {
      E: null, atrPct, T, H, buyFactor,
      buyLimit: null, sellLimit: null, buyQty: 0, sellQty: 0,
    };
  }
  const E = baseline / N;

  // Step 3
  const buyLimit = E - c.buyAtr * A;
  const sellLimit = E + c.sellAtr * A;

  // Step 7: buy order (only if buyLimit > 0)
  let buyQty = 0;
  if (buyLimit > 0) {
    const qBuy = T * buyFactor / buyLimit;
    const cashCap = OCR / (buyLimit * (1 + slip));
    buyQty = roundQty(Math.min(qBuy, cashCap), whole, c.eps, scale);
  }

  // Step 8: sell order (sellLimit > 0 always per the spec)
  const qSell = T / sellLimit;
  let sellQty = roundQty(Math.min(qSell, N), whole, c.eps, scale);
  // Section 5.4: N never goes negative; eps in the floor must not let us sell more than N.
  sellQty = Math.min(sellQty, N);

  // Step 9: an order with rounded quantity <= 0 is not placed
  if (!(buyQty > 0)) buyQty = 0;
  if (!(sellQty > 0)) sellQty = 0;

  return { E, atrPct, T, H, buyFactor, buyLimit, sellLimit, buyQty, sellQty };
}

// ---------------------------------------------------------------------------
// Section 4.3: income split (banked-mode formula)
// ---------------------------------------------------------------------------

/**
 * H is Hf, the health at the sell fill (caller applies min(1, OCR/baseline)).
 * Always evaluates the banked-mode formula; runBacktest decides whether to use it.
 */
function incomeSplit(H, proceeds, cfg) {
  const c = resolveConfig(cfg);
  const incomeShare = H < c.incomeMinHealth ? 0 : Math.min(c.incomeMaxShare, H / 2);
  const income = proceeds * incomeShare;
  return { income, kept: proceeds - income };
}

// ---------------------------------------------------------------------------
// Section 4.2: which side is applied first when both fill on one bar
// ---------------------------------------------------------------------------

function firstSideWhenBothFill(open, buyLimit, sellLimit, fillOrder) {
  if (fillOrder === 'buyFirst') return 'buy';
  if (fillOrder === 'sellFirst') return 'sell';
  // 'nearest'
  if (open <= buyLimit) return 'buy';
  if (open >= sellLimit) return 'sell';
  const distToBuy = open - buyLimit;
  const distToSell = sellLimit - open;
  if (distToSell < distToBuy) return 'sell';
  return 'buy'; // smaller distance goes first; ties go to the buy
}

// ---------------------------------------------------------------------------
// runBacktest: section 4 day procedure and section 6 output contract
// ---------------------------------------------------------------------------

function runBacktest(bars, cfg) {
  const c = resolveConfig(cfg);
  const n = bars.length;
  const w = c.atrWindow;
  const slip = c.slippageBps / 1e4;
  const days = [];
  const fills = [];
  if (n === 0) return { days, fills };

  const atr = computeAtr(bars, w, c.atrMethod);

  let N = 0;
  let OCR = 0;
  let banked = 0;

  // Section 9.1: the baseline is the same share of the account as at the start.
  const baselineShare = c.baseline / c.capital;
  // Section 9.2: peak of Q[0 .. j] (Q = total equity including banked income), updated as each day closes.
  let peakEquity = -Infinity;

  /** Section 5.2 / 9.1: end-of-day (or at-fill) health against the baseline B in force that day. */
  function healthAgainst(ocr, B) {
    // 9.1: B can only be non-positive when the account is empty (then OCR is 0 too); report 0, not NaN.
    if (c.baselineMode === 'scaled' && !(B > 0)) return 0;
    return Math.min(1, ocr / B);
  }

  /** B = baseline in force on bar i (section 9.1; equals c.baseline for 'fixed' and for bar 0). */
  function recordDay(i, B) {
    const close = bars[i].close;
    const equity = N * close + OCR + banked;
    if (equity > peakEquity) peakEquity = equity;
    days.push({
      i,
      date: bars[i].date,
      close,
      shares: N,
      ocr: OCR,
      banked,
      health: healthAgainst(OCR, B),
      equity,
      equityExBanked: N * close + OCR,
      baselineUsed: B,
    });
  }

  // ---- Bar 0: market buy at the open, no limit orders ----
  {
    const p = bars[0].open * (1 + slip);
    const x = c.baseline / p;
    const sc0 = bars[0].shareScale === undefined ? 1 : bars[0].shareScale;
    const whole0 = wholeFlagForShares(x, c, sc0); // hybrid test uses baseline/p "as if it were N"
    let qty = roundQty(x, whole0, c.eps, sc0);
    // Section 5.4: clip the order so cash cannot go negative.
    const maxAffordable = whole0 ? Math.floor(c.capital / p / sc0 + c.eps) * sc0 : c.capital / p;
    if (qty > maxAffordable) qty = Math.max(0, maxAffordable);
    N = qty;
    OCR = c.capital - qty * p;
    if (OCR < 0) OCR = 0; // only possible as float residue of the eps tolerance
    banked = 0;
    fills.push({ i: 0, date: bars[0].date, side: 'init', qty, price: p, limit: null, income: 0 });
    recordDay(0, c.baseline); // B[0] = baseline (9.1)
  }

  // ---- Bars 1..n-1 ----
  for (let i = 1; i < n; i++) {
    const bar = bars[i];

    // Section 9.1: the baseline in force today, from the state at the end of bar i-1 (nothing has changed since).
    // B[i] = baselineShare * V[i-1], V[j] = N * close[j] + OCR. Fixed for the whole day.
    const B = c.baselineMode === 'scaled' ? baselineShare * (N * bars[i - 1].close + OCR) : c.baseline;

    // Section 9.2: income test, made once before the open from Q[i-1] and peak[i-1] (peakEquity holds
    // max(Q[0..i-1]) here because bar i has not been recorded yet).
    const incomeAllowedToday = c.incomeWhen === 'always' ||
      days[i - 1].equity >= (1 - c.incomeHighTol) * peakEquity;

    // Bars 1..w: hold. Orders start at bar w+1 (ATR[i-1] exists only when i-1 >= w).
    // Section 9.1: no orders when B is non-positive (empty account), scaled mode only.
    if (i >= w + 1 && (c.baselineMode !== 'scaled' || B > 0)) {
      // Everything below is fixed BEFORE the open, from state at this moment.
      const sc = bar.shareScale === undefined ? 1 : bar.shareScale;
      const whole = wholeFlagForShares(N, c, sc);
      const plan = planOrders(
        { baseline: B, shares: N, ocr: OCR, atr: atr[i - 1], prevClose: bars[i - 1].close, scale: sc },
        c
      );

      const buyPlaced = plan.buyQty > 0;
      const sellPlaced = plan.sellQty > 0;
      // 4.1: touch conditions. Slippage does not change whether a limit is touched.
      const buyTouched = buyPlaced && bar.low <= plan.buyLimit;
      const sellTouched = sellPlaced && bar.high >= plan.sellLimit;

      let sequence = [];
      if (buyTouched && sellTouched) {
        const first = firstSideWhenBothFill(bar.open, plan.buyLimit, plan.sellLimit, c.fillOrder);
        sequence = first === 'buy' ? ['buy', 'sell'] : ['sell', 'buy'];
      } else if (buyTouched) {
        sequence = ['buy'];
      } else if (sellTouched) {
        sequence = ['sell'];
      }

      for (const side of sequence) {
        if (side === 'buy') {
          // 4.1: base = open if open <= buyLimit (gap through) else buyLimit; paid = base*(1+slip)
          const base = bar.open <= plan.buyLimit ? bar.open : plan.buyLimit;
          const price = base * (1 + slip);
          let qty = plan.buyQty; // size fixed before the open
          // 5.4: clip so cash cannot go negative (tolerance consistent with the eps in the floor)
          const maxQ = OCR / price;
          const maxAffordable = whole ? Math.floor(maxQ / sc + c.eps) * sc : maxQ;
          if (qty > maxAffordable) qty = Math.max(0, maxAffordable);
          if (qty > 0) {
            N += qty;
            OCR -= qty * price;
            if (OCR < 0) OCR = 0; // float residue only
            fills.push({ i, date: bar.date, side: 'buy', qty, price, limit: plan.buyLimit, income: 0 });
          }
        } else {
          // 4.1: base = open if open >= sellLimit else sellLimit; received = base*(1-slip)
          const base = bar.open >= plan.sellLimit ? bar.open : plan.sellLimit;
          const price = base * (1 - slip);
          let qty = plan.sellQty; // size fixed before the open
          if (qty > N) qty = N;   // 5.4: N never negative
          if (qty > 0) {
            const proceeds = qty * price;
            let income = 0;
            if (c.incomeMode === 'banked' && incomeAllowedToday) {
              // 4.3: Hf from OCR at this moment (after any earlier fill, before these proceeds),
              // against the day's baseline B (9.1)
              const Hf = healthAgainst(OCR, B);
              income = incomeSplit(Hf, proceeds, c).income;
              banked += income;
              OCR += proceeds - income;
            } else {
              // reinvested, or 9.2 income not allowed today (not near the equity high): income is 0,
              // all proceeds go to OCR
              OCR += proceeds;
            }
            N -= qty;
            fills.push({ i, date: bar.date, side: 'sell', qty, price, limit: plan.sellLimit, income });
          }
        }
      }
    }

    recordDay(i, B);
  }

  return { days, fills };
}

module.exports = { runBacktest, planOrders, incomeSplit };
