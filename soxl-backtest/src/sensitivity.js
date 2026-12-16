'use strict';
const { runBacktest, buyAndHold, staticSplit, resolveConfig } = require('./engine');
const { computeMetrics, strategyStats } = require('./metrics');

// The grid from the handoff: ATR method x window x M x buy-factor reading x fill order x slippage x
// rounding x income handling. Rounding gets three values (card default 'hybrid', always-fractional,
// always-whole) so both halves of "fractional vs whole shares" are covered.
const GRID = {
  atrMethod: ['simple', 'wilder'],
  atrWindow: [10, 14, 20],
  M: [0.25, 0.5, 0.75],
  buyFactorMode: ['ratio', 'plus25'],
  fillOrder: ['nearest', 'buyFirst', 'sellFirst'],
  slippageBps: [0, 10, 25],
  rounding: ['hybrid', 'fractional', 'whole'],
  incomeMode: ['banked', 'reinvested'],
};

const keysOf = (o) => Object.keys(o);

function* combos(grid) {
  const ks = keysOf(grid);
  const idx = new Array(ks.length).fill(0);
  while (true) {
    yield Object.fromEntries(ks.map((k, j) => [k, grid[k][idx[j]]]));
    let j = ks.length - 1;
    while (j >= 0) {
      idx[j]++;
      if (idx[j] < grid[ks[j]].length) break;
      idx[j] = 0; j--;
    }
    if (j < 0) return;
  }
}

function quick(bars, cfg, bhCache) {
  const res = runBacktest(bars, cfg);
  const c = res.config;
  const m = computeMetrics(res.days.map((d) => ({ date: d.date, equity: d.equity })), c.capital);
  const mEx = computeMetrics(res.days.map((d) => ({ date: d.date, equity: d.equityExBanked })), c.capital);
  const st = strategyStats(res);
  const key = c.slippageBps;
  if (!bhCache.has(key)) {
    const bh = buyAndHold(bars, c);
    bhCache.set(key, computeMetrics(bh.map((d) => ({ date: d.date, equity: d.equity })), c.capital));
  }
  const bh = bhCache.get(key);
  return {
    finalEquity: m.finalEquity, finalExBanked: mEx.finalEquity, cagr: m.cagr, maxDD: m.maxDrawdown.depth,
    sharpe: m.sharpe, sortino: m.sortino, vol: m.volatility,
    buys: st.buys, sells: st.sells, trades: st.buys + st.sells, finalShares: st.finalShares, avgH: st.avgHealth, minH: st.minHealth,
    below35: st.shareDaysHealthBelow35, below50: st.shareDaysHealthBelow50, banked: st.incomeBanked,
    bhFinal: bh.finalEquity, bhMaxDD: bh.maxDrawdown.depth, beatsBH: m.finalEquity > bh.finalEquity,
  };
}

function runGrid(bars, base = {}, grid = GRID) {
  const bhCache = new Map();
  const rows = [];
  for (const combo of combos(grid)) rows.push({ cfg: combo, ...quick(bars, { ...base, ...combo }, bhCache) });
  return rows;
}

// Change one parameter at a time away from the base case.
function oneAtATime(bars, base = {}, grid = GRID) {
  const bhCache = new Map();
  const baseCfg = resolveConfig(base);
  const baseRes = quick(bars, baseCfg, bhCache);
  const rows = [{ param: '(base case)', value: '', ...baseRes }];
  for (const [param, values] of Object.entries(grid)) {
    for (const v of values) {
      if (baseCfg[param] === v) continue;
      rows.push({ param, value: v, ...quick(bars, { ...base, [param]: v }, bhCache) });
    }
  }
  return rows;
}

const quantile = (sorted, q) => {
  if (!sorted.length) return NaN;
  const pos = (sorted.length - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
};

function gridSummary(rows) {
  const eq = rows.map((r) => r.finalEquity).sort((a, b) => a - b);
  const dd = rows.map((r) => r.maxDD).sort((a, b) => a - b);
  const sorted = [...rows].filter((r) => r.trades > 0).sort((a, b) => a.finalEquity - b.finalEquity);
  return {
    runs: rows.length,
    finalEquity: { min: eq[0], p10: quantile(eq, 0.1), median: quantile(eq, 0.5), p90: quantile(eq, 0.9), max: eq[eq.length - 1] },
    maxDD: { worst: dd[0], median: quantile(dd, 0.5), best: dd[dd.length - 1] },
    shareBeatingBuyAndHold: rows.filter((r) => r.beatsBH).length / rows.length,
    // Runs that never traded are just the opening allocation held (or all cash if even the first
    // share was unaffordable). They are reported separately so they do not pose as strategy results.
    zeroTradeRuns: rows.filter((r) => r.trades === 0).length,
    zeroTradeShare: rows.filter((r) => r.trades === 0).length / rows.length,
    shareBeatingBuyAndHoldAmongTrading: (() => { const t = rows.filter((r) => r.trades > 0); return t.length ? t.filter((r) => r.beatsBH).length / t.length : NaN; })(),
    tradingRuns: rows.filter((r) => r.trades > 0).length,
    worstRun: sorted[0], bestRun: sorted[sorted.length - 1], // among runs that traded
  };
}

module.exports = { GRID, runGrid, oneAtATime, gridSummary, combos, quantile };
