'use strict';
const { runBacktest, buyAndHold, staticSplit } = require('./engine');
const { computeMetrics, strategyStats } = require('./metrics');
const { quantile } = require('./sensitivity');

function addYears(dateStr, years) {
  const y = +dateStr.slice(0, 4) + years, m = +dateStr.slice(5, 7), d = +dateStr.slice(8, 10);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.toISOString().slice(0, 10);
}

// Start indices: the first bar, then the first bar on/after each Jan/Apr/Jul/Oct 1.
function quarterlyStarts(bars) {
  const out = new Set([0]);
  const y0 = +bars[0].date.slice(0, 4), y1 = +bars[bars.length - 1].date.slice(0, 4);
  for (let y = y0; y <= y1; y++) {
    for (const m of ['01', '04', '07', '10']) {
      const q = `${y}-${m}-01`;
      if (q < bars[0].date) continue;
      const idx = bars.findIndex((b) => b.date >= q);
      if (idx >= 0) out.add(idx);
    }
  }
  return [...out].sort((a, b) => a - b);
}

// Every window starts fresh (a new $capital, day-one market buy) and ends on the first bar on/after
// start + horizon years. Windows that would run past the data are skipped, not truncated.
function rollingWindows(bars, cfg, horizonsYears = [3, 5]) {
  const rows = [];
  const starts = quarterlyStarts(bars);
  for (const H of horizonsYears) {
    for (const s of starts) {
      const target = addYears(bars[s].date, H);
      const e = bars.findIndex((b, i) => i > s && b.date >= target);
      if (e < 0) continue;
      const slice = bars.slice(s, e + 1);
      const res = runBacktest(slice, cfg);
      const c = res.config;
      const mS = computeMetrics(res.days.map((d) => ({ date: d.date, equity: d.equity })), c.capital);
      const bh = buyAndHold(slice, c);
      const mB = computeMetrics(bh.map((d) => ({ date: d.date, equity: d.equity })), c.capital);
      const st = staticSplit(slice, c);
      const mT = computeMetrics(st.map((d) => ({ date: d.date, equity: d.equity })), c.capital);
      const stats = strategyStats(res);
      rows.push({
        horizon: H, start: slice[0].date, end: slice[slice.length - 1].date,
        strategy: mS.finalEquity, buyHold: mB.finalEquity, staticSplit: mT.finalEquity,
        strategyExBanked: res.days[res.days.length - 1].equityExBanked,
        ddStrategy: mS.maxDrawdown.depth, ddBuyHold: mB.maxDrawdown.depth, ddStatic: mT.maxDrawdown.depth,
        minHealth: stats.minHealth, banked: stats.incomeBanked,
      });
    }
  }
  return rows;
}

function rollingSummary(rows, horizons) {
  return horizons.map((H) => {
    const r = rows.filter((x) => x.horizon === H);
    if (!r.length) return { horizon: H, windows: 0 };
    const ratio = r.map((x) => x.strategy / x.buyHold).sort((a, b) => a - b);
    const ratioStatic = r.map((x) => x.strategy / x.staticSplit).sort((a, b) => a - b);
    const strat = r.map((x) => x.strategy).sort((a, b) => a - b);
    const bh = r.map((x) => x.buyHold).sort((a, b) => a - b);
    return {
      horizon: H, windows: r.length, firstStart: r[0].start, lastStart: r[r.length - 1].start,
      beatBuyHold: r.filter((x) => x.strategy > x.buyHold).length / r.length,
      beatStatic: r.filter((x) => x.strategy > x.staticSplit).length / r.length,
      lostMoney: r.filter((x) => x.strategy < 100).length / r.length,
      buyHoldLostMoney: r.filter((x) => x.buyHold < 100).length / r.length,
      strategyFinal: { min: strat[0], p25: quantile(strat, 0.25), median: quantile(strat, 0.5), p75: quantile(strat, 0.75), max: strat[strat.length - 1] },
      buyHoldFinal: { min: bh[0], p25: quantile(bh, 0.25), median: quantile(bh, 0.5), p75: quantile(bh, 0.75), max: bh[bh.length - 1] },
      ratioVsBuyHold: { min: ratio[0], median: quantile(ratio, 0.5), max: ratio[ratio.length - 1] },
      ratioVsStatic: { min: ratioStatic[0], median: quantile(ratioStatic, 0.5), max: ratioStatic[ratioStatic.length - 1] },
      worstDD: { strategy: Math.min(...r.map((x) => x.ddStrategy)), buyHold: Math.min(...r.map((x) => x.ddBuyHold)) },
      medianDD: { strategy: quantile(r.map((x) => x.ddStrategy).sort((a, b) => a - b), 0.5), buyHold: quantile(r.map((x) => x.ddBuyHold).sort((a, b) => a - b), 0.5) },
    };
  });
}

// Named stress windows. Bounds are calendar dates chosen by the analyst (me), not read from any price
// source; the report prints them so they can be challenged.
const STRESS_WINDOWS = [
  { name: '2011 summer sell-off', from: '2011-07-01', to: '2011-12-31' },
  { name: '2015-16 sell-off', from: '2015-06-01', to: '2016-02-29' },
  { name: 'Q4 2018', from: '2018-10-01', to: '2018-12-31' },
  { name: 'Covid crash (Feb-Apr 2020)', from: '2020-02-19', to: '2020-04-30' },
  { name: '2022', from: '2022-01-01', to: '2022-12-31' },
  { name: 'Apr 2025 tariff shock', from: '2025-03-01', to: '2025-05-31' },
  { name: 'Jun-Dec 2026 slide', from: '2026-06-01', to: '2026-12-31' },
];

// Performance inside a window of the full-history run (not a fresh start): equity at the last close
// before the window opens (or the capital if the window opens before the data) to the last close in it.
function stressTable(bars, res, windows = STRESS_WINDOWS) {
  const bh = buyAndHold(bars, res.config);
  const st = staticSplit(bars, res.config);
  const out = [];
  for (const w of windows) {
    const idxs = [];
    bars.forEach((b, i) => { if (b.date >= w.from && b.date <= w.to) idxs.push(i); });
    if (!idxs.length) { out.push({ ...w, covered: false }); continue; }
    const a = idxs[0], z = idxs[idxs.length - 1];
    const base = (i, s) => (i > 0 ? s[i - 1].equity : res.config.capital);
    const ret = (s) => s[z].equity / base(a, s) - 1;
    let peak = -Infinity, dd = 0, minH = 1, fillsIn = 0;
    for (const i of idxs) {
      const eq = res.days[i].equity;
      peak = Math.max(peak, i > 0 ? res.days[i - 1].equity : res.config.capital, eq);
      dd = Math.min(dd, eq / peak - 1);
      minH = Math.min(minH, res.days[i].health);
    }
    for (const f of res.fills) if (f.i >= a && f.i <= z && f.side !== 'init') fillsIn++;
    out.push({
      ...w, covered: true, from: bars[a].date, to: bars[z].date, bars: idxs.length,
      // partial only if the DATA starts after the window opens or ends before it closes (a window that
      // ends on a weekend or holiday is not partial)
      partial: (a === 0 && bars[0].date > w.from) || (z === bars.length - 1 && bars[z].date < w.to),
      priceChange: bars[z].close / (a > 0 ? bars[a - 1].close : bars[0].open) - 1,
      strategy: ret(res.days), buyHold: ret(bh), staticSplit: ret(st), strategyMaxDD: dd, minHealth: minH, fills: fillsIn,
      endHealth: res.days[z].health,
    });
  }
  return out;
}

module.exports = { rollingWindows, rollingSummary, quarterlyStarts, addYears, stressTable, STRESS_WINDOWS };
