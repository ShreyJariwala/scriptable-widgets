'use strict';
// Cross-fund study: the card's machine, compounding variants of it (SPEC section 9) and plain controls, on the same bars.
// The family of variants is fixed here, before any results are looked at, and every one is always reported (no picking
// the winner on one fund). Prices only: no fees, no taxes, no dividends, cash earns 0%.
const E = require('./engine');
const { computeMetrics } = require('./metrics');
const { rollingWindows, rollingSummary } = require('./rolling');

const CAPITAL = 100;

// Machine variants. `share` = starting share of the account in the fund (baseline / capital).
// harvest: 'none' = nothing leaves the account; 'card' = the card's income rule (up to half of each sale, while the reserve is healthy);
// 'high' = the card's income rule, but only on days that start within 5% of the best total equity so far.
function machineVariants() {
  const v = [
    { id: 'card', label: 'The card (fixed $50, income taken)', group: 'card', cfg: {} },
    { id: 'fixed-keep', label: 'Fixed $50, income kept in the account', group: 'card', cfg: { incomeMode: 'reinvested' } },
  ];
  for (const share of [50, 70, 90]) {
    for (const [h, hl, extra] of [['none', 'no harvest', { incomeMode: 'reinvested' }], ['card', 'harvest by the card\'s rule', {}], ['high', 'harvest only near a high', { incomeWhen: 'nearHigh' }]]) {
      v.push({ id: `c${share}-${h}`, label: `Compounding ${share}%, ${hl}`, group: `compounding ${share}%`, share, harvest: h, cfg: { baselineMode: 'scaled', baseline: share, ...extra } });
    }
  }
  return v;
}

// Controls. period: 'never' (buy once, never trade), 'Q' (reset to the share every quarter).
function rebalanceTo(bars, share, period, capital = CAPITAL) {
  let sh = 0, cash = capital, last = null;
  return bars.map((b, i) => {
    const key = period === 'never' ? 'x' : `${b.date.slice(0, 4)}Q${Math.floor((+b.date.slice(5, 7) - 1) / 3)}`;
    if (key !== last) { last = key; const total = cash + sh * b.open; sh = (share * total) / b.open; cash = total - sh * b.open; }
    return { i, date: b.date, equity: cash + sh * b.close, shares: sh, cash };
  });
}
function controlSeries(bars) {
  const out = [{ id: 'hold', label: 'Buy and hold', series: E.buyAndHold(bars, {}) }];
  for (const share of [50, 70, 90]) {
    out.push({ id: `static${share}`, label: `${share}% in the fund, never trade`, series: rebalanceTo(bars, share / 100, 'never') });
    out.push({ id: `rebal${share}`, label: `${share}% in the fund, reset every quarter`, series: rebalanceTo(bars, share / 100, 'Q') });
  }
  return out;
}

const metricsOf = (series) => {
  const m = computeMetrics(series.map((d) => ({ date: d.date, equity: d.equity })), CAPITAL);
  return { final: m.finalEquity, cagr: m.cagr, maxDD: m.maxDrawdown.depth, ddPeak: m.maxDrawdown.peakDate, ddTrough: m.maxDrawdown.troughDate, sharpe: m.sharpe, vol: m.volatility };
};

function runMachine(bars, v) {
  const res = E.runBacktest(bars, { capital: CAPITAL, ...v.cfg });
  const days = res.days, last = days[days.length - 1];
  let expo = 0; days.forEach((d) => { const sv = d.shares * d.close; expo += sv / (sv + d.ocr || 1); });
  return { ...metricsOf(days), banked: last.banked, account: last.equityExBanked, trades: res.fills.filter((f) => f.side !== 'init').length, avgExposure: expo / days.length, endExposure: (last.shares * last.close) / (last.shares * last.close + last.ocr || 1) };
}

// One fund: every variant and control, plus how often each machine variant beat buy and hold over rolling 3 and 5 year windows.
function studyFund(bars, { rolling = true } = {}) {
  const hold = E.buyAndHold(bars, {});
  const holdM = metricsOf(hold);
  const rows = [];
  for (const c of controlSeries(bars)) rows.push({ kind: 'control', id: c.id, label: c.label, ...metricsOf(c.series) });
  for (const v of machineVariants()) {
    const m = runMachine(bars, v);
    const row = { kind: 'machine', id: v.id, label: v.label, group: v.group, share: v.share, harvest: v.harvest, ...m };
    if (rolling) {
      const roll = rollingWindows(bars, { capital: CAPITAL, ...v.cfg }, [3, 5]);
      const rs = rollingSummary(roll, [3, 5]);
      row.rolling = rs.filter((r) => r.windows > 0).map((r) => ({ years: r.horizon, windows: r.windows, beatHold: r.beatBuyHold, medianRatio: r.ratioVsBuyHold.median, worstDD: r.worstDD.strategy, holdWorstDD: r.worstDD.buyHold }));
    }
    rows.push(row);
  }
  for (const r of rows) { r.ofHold = r.final / holdM.final; r.ddVsHold = r.maxDD - holdM.maxDD; }
  return { first: bars[0].date, last: bars[bars.length - 1].date, bars: bars.length, hold: holdM, rows };
}

const median = (a) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

// Across funds: for each id, the median share of buy-and-hold's final value, the worst max drawdown, and the number of funds where it ended ahead.
function crossFund(byFund) {
  const funds = Object.keys(byFund), ids = byFund[funds[0]].rows.map((r) => r.id), out = [];
  for (const id of ids) {
    const per = funds.map((f) => byFund[f].rows.find((r) => r.id === id));
    out.push({
      id, label: per[0].label, kind: per[0].kind, group: per[0].group,
      medianOfHold: median(per.map((r) => r.ofHold)), worstOfHold: Math.min(...per.map((r) => r.ofHold)),
      fundsAhead: per.filter((r) => r.ofHold > 1).length, funds: funds.length,
      worstDD: Math.min(...per.map((r) => r.maxDD)), medianDD: median(per.map((r) => r.maxDD)),
      medianSharpe: median(per.map((r) => r.sharpe)),
      byFund: Object.fromEntries(funds.map((f, k) => [f, { final: per[k].final, ofHold: per[k].ofHold, maxDD: per[k].maxDD, sharpe: per[k].sharpe }])),
    });
  }
  return out;
}

module.exports = { machineVariants, controlSeries, rebalanceTo, studyFund, crossFund, metricsOf, CAPITAL };
