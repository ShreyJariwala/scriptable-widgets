'use strict';
// Core-position strategy engine. Implements SPEC.md. No I/O, no dependencies.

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
  // Opt-in extensions (SPEC.md section 9). The defaults reproduce the card exactly.
  baselineMode: 'fixed',
  incomeWhen: 'always',
  incomeHighTol: 0.05,
  eps: 1e-9,
});

const ENUMS = {
  atrMethod: ['simple', 'wilder'],
  buyFactorMode: ['ratio', 'plus25'],
  fillOrder: ['nearest', 'buyFirst', 'sellFirst'],
  rounding: ['hybrid', 'fractional', 'whole'],
  incomeMode: ['banked', 'reinvested'],
  baselineMode: ['fixed', 'scaled'],
  incomeWhen: ['always', 'nearHigh'],
};

function resolveConfig(cfg) {
  const c = Object.assign({}, DEFAULTS, cfg || {});
  for (const k of Object.keys(c)) {
    if (!(k in DEFAULTS)) throw new Error(`unknown config key: ${k}`);
  }
  for (const [k, allowed] of Object.entries(ENUMS)) {
    if (!allowed.includes(c[k])) throw new Error(`config.${k} must be one of ${allowed.join(', ')}, got ${c[k]}`);
  }
  if (!Number.isInteger(c.atrWindow) || c.atrWindow < 1) throw new Error('config.atrWindow must be a positive integer');
  for (const k of ['capital', 'baseline', 'M', 'healthFloor']) {
    if (!(c[k] > 0)) throw new Error(`config.${k} must be > 0`);
  }
  if (c.capital < c.baseline) throw new Error('config.capital must be >= config.baseline');
  if (!(c.incomeHighTol >= 0 && c.incomeHighTol < 1)) throw new Error('config.incomeHighTol must be in [0, 1)');
  return c;
}

const clamp01 = (x) => Math.min(1, Math.max(0, x));

// `scale` = split-adjusted shares per share actually held on that date (bar.shareScale, default 1).
// Prices in a vendor file are adjusted to today's share basis, so on a day before a split one real share
// is `scale` adjusted shares. Whole-share rounding and the 30-share threshold are about real shares.
function roundQty(x, whole, eps, scale = 1) {
  if (!(x > 0)) return 0;
  return whole ? Math.max(0, Math.floor(x / scale + eps) * scale) : x;
}

function isWhole(shares, c, scale = 1) {
  if (c.rounding === 'whole') return true;
  if (c.rounding === 'fractional') return false;
  return shares / scale >= c.wholeThreshold;
}

function buyFactorOf(H, c) {
  return c.buyFactorMode === 'plus25' ? clamp01(H + 0.25) : clamp01(H / c.healthFloor);
}

// Income split on a sell, given health at the moment of the fill.
function incomeSplit(H, proceeds, cfg) {
  const c = resolveConfig(cfg);
  const share = H < c.incomeMinHealth ? 0 : Math.min(c.incomeMaxShare, H / 2);
  const income = proceeds * share;
  return { income, kept: proceeds - income, share };
}

// Pure planning step: everything that is decided before the open.
// state = { baseline, shares, ocr, atr, prevClose, scale? }   (scale: see roundQty)
function planOrders(state, cfg) {
  const c = resolveConfig(cfg);
  const { baseline, shares, ocr, atr, prevClose } = state;
  const scale = state.scale === undefined ? 1 : state.scale;
  if (!(scale > 0)) throw new Error(`state.scale must be positive, got ${state.scale}`);
  const slip = c.slippageBps / 1e4;
  const out = {
    E: null, atrPct: atr / prevClose, T: null, H: clamp01(ocr / baseline), buyFactor: null,
    buyLimit: null, sellLimit: null, buyQty: 0, sellQty: 0, whole: isWhole(shares, c, scale),
  };
  if (!(shares > 0)) return out;
  out.E = baseline / shares;
  out.buyLimit = out.E - c.buyAtr * atr;
  out.sellLimit = out.E + c.sellAtr * atr;
  out.T = baseline * out.atrPct * c.M;
  out.buyFactor = buyFactorOf(out.H, c);
  if (out.buyLimit > 0) {
    const raw = (out.T * out.buyFactor) / out.buyLimit;
    const cashCap = ocr / (out.buyLimit * (1 + slip));
    out.buyQty = roundQty(Math.min(raw, cashCap), out.whole, c.eps, scale);
  }
  const rawSell = out.T / out.sellLimit;
  out.sellQty = roundQty(Math.min(rawSell, shares), out.whole, c.eps, scale);
  return out;
}

// True ranges: tr[0] = NaN (no previous close).
function trueRanges(bars) {
  const tr = new Array(bars.length).fill(NaN);
  for (let i = 1; i < bars.length; i++) {
    const b = bars[i];
    const pc = bars[i - 1].close;
    tr[i] = Math.max(b.high - b.low, Math.abs(b.high - pc), Math.abs(b.low - pc));
  }
  return tr;
}

// atr[j] defined for j >= w, NaN before.
function atrSeries(bars, w, method) {
  const tr = trueRanges(bars);
  const atr = new Array(bars.length).fill(NaN);
  if (bars.length <= w) return atr;
  let sum = 0;
  for (let i = 1; i <= w; i++) sum += tr[i];
  atr[w] = sum / w;
  for (let j = w + 1; j < bars.length; j++) {
    if (method === 'wilder') {
      atr[j] = (atr[j - 1] * (w - 1) + tr[j]) / w;
    } else {
      // exact window mean (recompute to avoid drift from a running sum)
      let s = 0;
      for (let k = j - w + 1; k <= j; k++) s += tr[k];
      atr[j] = s / w;
    }
  }
  return atr;
}

// What is decided before the open of bar i, from the books at the close of bar i-1 (SPEC 3, 9.1, 9.2). Used by the
// backtest loop and by planNext, so a live plan can never differ from what the backtest would have done.
//   st = { N: shares, ocr, prevEquity: total equity (account + banked) at the close of bar i-1, peakEquity: highest so far }
// `plan` is null when nothing can be ordered (warm-up, no shares, no ATR yet).
function prepareDay(c, bars, atr, i, st) {
  const B = c.baselineMode === 'fixed' || i === 0 ? c.baseline : (c.baseline / c.capital) * (st.N * bars[i - 1].close + st.ocr);
  const incomeOk = c.incomeWhen === 'always' || st.prevEquity >= (1 - c.incomeHighTol) * st.peakEquity;
  let plan = null;
  if (i >= c.atrWindow + 1 && st.N > 0 && Number.isFinite(atr[i - 1]) && B > 0) {
    const b = bars[Math.min(i, bars.length - 1)];
    const scale = b.shareScale === undefined ? 1 : b.shareScale;
    plan = planOrders({ baseline: B, shares: st.N, ocr: st.ocr, atr: atr[i - 1], prevClose: bars[i - 1].close, scale }, c);
  }
  return { B, incomeOk, plan };
}

// The plan for the session after the last bar, given a finished run on those same bars. Pure; the numbers are exactly
// what runBacktest would use on that session if one more bar arrived.
function planNext(bars, res) {
  const c = res.config;
  const days = res.days;
  if (!Array.isArray(bars) || bars.length !== days.length || bars.length < 1) throw new Error('planNext needs the bars the run was made on');
  const last = days[days.length - 1];
  const atr = atrSeries(bars, c.atrWindow, c.atrMethod);
  let peakEquity = -Infinity;
  for (const d of days) if (d.equity > peakEquity) peakEquity = d.equity;
  const i = bars.length;
  const d = prepareDay(c, bars, atr, i, { N: last.shares, ocr: last.ocr, prevEquity: last.equity, peakEquity });
  return {
    index: i, baseline: d.B, incomeOk: d.incomeOk, plan: d.plan, peakEquity,
    atr: Number.isFinite(atr[i - 1]) ? atr[i - 1] : null,
    warmupLeft: Math.max(0, c.atrWindow + 1 - i),
    prevClose: bars[i - 1].close, shares: last.shares, ocr: last.ocr, banked: last.banked, equity: last.equity,
  };
}

function runBacktest(bars, cfg) {
  const c = resolveConfig(cfg);
  if (!Array.isArray(bars) || bars.length < 1) throw new Error('bars must be a non-empty array');
  const bad = bars.findIndex((b) => b.shareScale !== undefined && !(b.shareScale > 0));
  if (bad >= 0) throw new Error(`bars[${bad}].shareScale must be positive, got ${bars[bad].shareScale}`);
  const scaleAt = (i) => (bars[i].shareScale === undefined ? 1 : bars[i].shareScale);
  const w = c.atrWindow;
  const slip = c.slippageBps / 1e4;
  const atr = atrSeries(bars, w, c.atrMethod);
  const days = [];
  const fills = [];

  let N = 0;
  let ocr = c.capital;
  let banked = 0;

  // bar 0: market buy at the first open
  {
    const b = bars[0];
    const p = b.open * (1 + slip);
    const raw = c.baseline / p;
    const sc0 = scaleAt(0);
    const qty = roundQty(raw, isWhole(raw, c, sc0), c.eps, sc0);
    N = qty;
    ocr = c.capital - qty * p;
    fills.push({ i: 0, date: b.date, side: 'init', qty, price: p, limit: null, income: 0 });
  }

  // The baseline B in force on day i. `fixed`: always config.baseline. `scaled` (SPEC 9.1): the same share of the
  // account (excluding banked income) as at the start, measured at the previous close, so the position compounds.
  // Both that and the income gate (SPEC 9.2) live in prepareDay.
  const mark = (i, B) => {
    const b = bars[i];
    days.push({
      i, date: b.date, close: b.close, shares: N, ocr, banked,
      baselineUsed: B,
      health: clamp01(ocr / B),
      equity: N * b.close + ocr + banked,
      equityExBanked: N * b.close + ocr,
    });
  };
  mark(0, c.baseline);
  let peakEquity = days[0].equity; // highest total equity (account + banked) at any close so far

  for (let i = 1; i < bars.length; i++) {
    const b = bars[i];
    // SPEC 9.2: with incomeWhen 'nearHigh', income is only taken on a day that starts within incomeHighTol of the best total equity so far
    const { B, incomeOk, plan } = prepareDay(c, bars, atr, i, { N, ocr, prevEquity: days[i - 1].equity, peakEquity });
    if (plan) {
      const sc = scaleAt(i);
      const buyHit = plan.buyQty > 0 && b.low <= plan.buyLimit;
      const sellHit = plan.sellQty > 0 && b.high >= plan.sellLimit;

      const doBuy = () => {
        const base = b.open <= plan.buyLimit ? b.open : plan.buyLimit;
        const price = base * (1 + slip);
        let qty = plan.buyQty;
        qty = Math.min(qty, Math.max(0, ocr / price)); // clip, never overdraw (float safety)
        if (plan.whole) qty = Math.floor(qty / sc + c.eps) * sc;
        if (!(qty > 0)) return;
        ocr -= qty * price;
        if (ocr < 0 && ocr > -1e-9) ocr = 0;
        N += qty;
        fills.push({ i, date: b.date, side: 'buy', qty, price, limit: plan.buyLimit, income: 0 });
      };
      const doSell = () => {
        const base = b.open >= plan.sellLimit ? b.open : plan.sellLimit;
        const price = base * (1 - slip);
        const qty = Math.min(plan.sellQty, N);
        if (!(qty > 0)) return;
        const Hf = clamp01(ocr / B);
        const proceeds = qty * price;
        let income = 0;
        if (c.incomeMode === 'banked' && incomeOk) income = incomeSplit(Hf, proceeds, c).income;
        ocr += proceeds - income;
        banked += income;
        N -= qty;
        if (N < 0 && N > -1e-12) N = 0;
        fills.push({ i, date: b.date, side: 'sell', qty, price, limit: plan.sellLimit, income });
      };

      if (buyHit && sellHit) {
        let buyFirst;
        if (c.fillOrder === 'buyFirst') buyFirst = true;
        else if (c.fillOrder === 'sellFirst') buyFirst = false;
        else if (b.open <= plan.buyLimit) buyFirst = true;
        else if (b.open >= plan.sellLimit) buyFirst = false;
        else buyFirst = (b.open - plan.buyLimit) <= (plan.sellLimit - b.open);
        if (buyFirst) { doBuy(); doSell(); } else { doSell(); doBuy(); }
      } else if (buyHit) {
        doBuy();
      } else if (sellHit) {
        doSell();
      }
    }
    mark(i, B);
    if (days[i].equity > peakEquity) peakEquity = days[i].equity;
  }
  return { config: c, days, fills };
}

// Benchmarks use the same opening purchase convention (including slippage on the entry).
function buyAndHold(bars, cfg) {
  const c = resolveConfig(cfg);
  const p = bars[0].open * (1 + c.slippageBps / 1e4);
  const shares = c.capital / p;
  return bars.map((b, i) => ({ i, date: b.date, close: b.close, equity: shares * b.close }));
}

function cashBenchmark(bars, cfg) {
  const c = resolveConfig(cfg);
  return bars.map((b, i) => ({ i, date: b.date, close: b.close, equity: c.capital }));
}

// Same opening allocation as the strategy ($baseline of shares + rest in cash), then never trade.
function staticSplit(bars, cfg) {
  const c = resolveConfig(cfg);
  const p = bars[0].open * (1 + c.slippageBps / 1e4);
  const raw = c.baseline / p;
  const shares = roundQty(raw, isWhole(raw, c), c.eps);
  const cash = c.capital - shares * p;
  return bars.map((b, i) => ({ i, date: b.date, close: b.close, equity: shares * b.close + cash }));
}

module.exports = {
  DEFAULTS, resolveConfig, planOrders, incomeSplit, runBacktest,
  atrSeries, trueRanges, buyAndHold, cashBenchmark, staticSplit, planNext,
};
