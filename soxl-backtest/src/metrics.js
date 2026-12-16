'use strict';
// Performance metrics. Input series are [{ date:'YYYY-MM-DD', equity:Number }], one per trading day,
// ascending. `base` is the starting capital (the equity before the first close).

const TRADING_DAYS = 252;

const dayNumber = (s) => {
  const y = +s.slice(0, 4), m = +s.slice(5, 7), d = +s.slice(8, 10);
  return Date.UTC(y, m - 1, d) / 86400000;
};
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
const sampleStd = (a) => {
  if (a.length < 2) return NaN;
  const m = mean(a);
  return Math.sqrt(a.reduce((s, x) => s + (x - m) * (x - m), 0) / (a.length - 1));
};

function dailyReturns(series, base) {
  const r = [];
  let prev = base;
  for (const p of series) {
    r.push(p.equity / prev - 1);
    prev = p.equity;
  }
  return r;
}

// Worst peak-to-trough episode, measured on closing equity, with the starting capital as the first peak.
function maxDrawdown(series, base) {
  let peakVal = base, peakDate = series[0].date;
  let best = { depth: 0, peakDate: series[0].date, peakValue: base, troughDate: series[0].date, troughValue: base };
  for (const p of series) {
    if (p.equity > peakVal) { peakVal = p.equity; peakDate = p.date; }
    const dd = p.equity / peakVal - 1;
    if (dd < best.depth) {
      best = { depth: dd, peakDate, peakValue: peakVal, troughDate: p.date, troughValue: p.equity };
    }
  }
  let recoveryDate = null;
  if (best.depth < 0) {
    for (const p of series) {
      if (p.date > best.troughDate && p.equity >= best.peakValue) { recoveryDate = p.date; break; }
    }
  }
  return {
    ...best,
    recoveryDate,
    calendarDaysPeakToTrough: dayNumber(best.troughDate) - dayNumber(best.peakDate),
    calendarDaysTroughToRecovery: recoveryDate ? dayNumber(recoveryDate) - dayNumber(best.troughDate) : null,
  };
}

function calendarYearReturns(series, base) {
  const out = [];
  let prevEnd = base;
  let curYear = series[0].date.slice(0, 4);
  let last = null;
  for (const p of series) {
    const y = p.date.slice(0, 4);
    if (y !== curYear) {
      out.push({ year: curYear, ret: last.equity / prevEnd - 1 });
      prevEnd = last.equity;
      curYear = y;
    }
    last = p;
  }
  out.push({ year: curYear, ret: last.equity / prevEnd - 1 });
  if (out.length) { out[0].partial = true; out[out.length - 1].partial = true; }
  return out;
}

function computeMetrics(series, base) {
  if (!series.length) throw new Error('empty series');
  const r = dailyReturns(series, base);
  const final = series[series.length - 1].equity;
  const years = (dayNumber(series[series.length - 1].date) - dayNumber(series[0].date)) / 365.25;
  const m = mean(r);
  const sd = sampleStd(r);
  const downside = Math.sqrt(mean(r.map((x) => (x < 0 ? x * x : 0))));
  let worst = { date: series[0].date, ret: r[0] };
  r.forEach((x, k) => { if (x < worst.ret) worst = { date: series[k].date, ret: x }; });
  return {
    start: series[0].date,
    end: series[series.length - 1].date,
    days: series.length,
    years,
    startEquity: base,
    finalEquity: final,
    totalReturn: final / base - 1,
    cagr: years > 0 && final > 0 ? Math.pow(final / base, 1 / years) - 1 : NaN,
    volatility: sd * Math.sqrt(TRADING_DAYS),
    sharpe: sd > 0 ? (m / sd) * Math.sqrt(TRADING_DAYS) : NaN,
    sortino: downside > 0 ? (m / downside) * Math.sqrt(TRADING_DAYS) : NaN,
    maxDrawdown: maxDrawdown(series, base),
    worstDay: worst,
    calendarYears: calendarYearReturns(series, base),
  };
}

// Strategy-specific stats from an engine run.
function strategyStats(result) {
  const { days, fills, config } = result;
  const H = days.map((d) => d.health);
  const buys = fills.filter((f) => f.side === 'buy');
  const sells = fills.filter((f) => f.side === 'sell');
  const last = days[days.length - 1];
  const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
  return {
    buys: buys.length,
    sells: sells.length,
    sharesBought: sum(buys, (f) => f.qty),
    sharesSold: sum(sells, (f) => f.qty),
    avgHealth: mean(H),
    minHealth: Math.min(...H),
    shareDaysHealthBelow35: H.filter((h) => h < 0.35).length / H.length,
    shareDaysHealthBelow50: H.filter((h) => h < 0.5).length / H.length,
    incomeBanked: last.banked,
    finalShares: last.shares,
    finalCash: last.ocr,
    finalHealth: last.health,
    baseline: config.baseline,
  };
}

module.exports = { computeMetrics, maxDrawdown, dailyReturns, calendarYearReturns, strategyStats, dayNumber, TRADING_DAYS };
