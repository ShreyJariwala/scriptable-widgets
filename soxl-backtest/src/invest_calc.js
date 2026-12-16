'use strict';
// Everything the "your $100" page shows, computed from bars and a start index. Pure: no I/O, no DOM.
// Runs in Node (tests) and, inlined by src/invest.js, in the browser, so the page re-runs the real engine
// for whatever start date is picked.
const E = require('./engine');
const M = require('./metrics');

function extremes(vals, dates) {
  let pi = 0, ti = 0;
  vals.forEach((v, i) => { if (v > vals[pi]) pi = i; if (v < vals[ti]) ti = i; });
  return { peak: vals[pi], peakDate: dates[pi], low: vals[ti], lowDate: dates[ti], end: vals[vals.length - 1] };
}
const r4 = (a) => a.map((v) => +v.toFixed(4));

// stressDefs: [{ label, from, to }] calendar windows; mapped to indices inside the slice.
function computeStory(bars, startIdx, cfg, stressDefs) {
  const sl = bars.slice(startIdx);
  if (sl.length < 3) throw new Error('need at least 3 bars after the start date');
  const res = E.runBacktest(sl, cfg);
  const c = res.config;
  const bh = E.buyAndHold(sl, c);
  const days = res.days;
  const dates = sl.map((b) => b.date);
  const n = days.length;
  const last = days[n - 1];
  const init = res.fills[0];
  // Prices in the file are adjusted to today's share basis. What a holder saw on a statement: real shares =
  // adjusted shares / shareScale, real price = adjusted price x shareScale (dollar amounts are the same).
  const scaleAt = (i) => (sl[i].shareScale === undefined ? 1 : sl[i].shareScale);
  const sc0 = scaleAt(0), scN = scaleAt(n - 1);
  const years = (M.dayNumber(dates[n - 1]) - M.dayNumber(dates[0])) / 365.25;

  const strat = extremes(days.map((d) => d.equity), dates);
  const acct = extremes(days.map((d) => d.equityExBanked), dates);
  const hold = extremes(bh.map((d) => d.equity), dates);

  const reg = res.fills.filter((f) => f.side !== 'init');
  const notional = reg.map((f) => f.qty * f.price).sort((a, b) => a - b);
  const sellsWithIncome = reg.filter((f) => f.side === 'sell' && f.income > 0).length;

  // income: by calendar year (from fills) and cumulative (from days)
  const byYearMap = new Map();
  for (const f of reg) if (f.income > 0) byYearMap.set(f.date.slice(0, 4), (byYearMap.get(f.date.slice(0, 4)) || 0) + f.income);
  const yearList = [];
  for (let y = +dates[0].slice(0, 4); y <= +dates[n - 1].slice(0, 4); y++) yearList.push(String(y));
  const incomeByYear = yearList.map((y, k) => ({
    year: y, income: byYearMap.get(y) || 0,
    partial: (k === 0 && dates[0] > `${y}-01-07`) || (k === yearList.length - 1 && dates[n - 1] < `${y}-12-24`),
  }));

  const yearEnds = [];
  days.forEach((d, i) => {
    if (i === n - 1 || d.date.slice(0, 4) !== days[i + 1].date.slice(0, 4)) {
      const y = d.date.slice(0, 4);
      yearEnds.push({ date: d.date, total: d.equity, account: d.equityExBanked, banked: d.banked, hold: bh[i].equity, incomeInYear: byYearMap.get(y) || 0 });
    }
  });

  // Realized profit on shares sold, average-cost method (init and buys add to cost; each sale realizes
  // proceeds minus its share of the average cost). Identity: realized + unrealized = total - capital.
  let heldQty = 0, heldCost = 0, realized = 0;
  for (const f of res.fills) {
    if (f.side === 'sell') { const avg = heldCost / heldQty; realized += f.qty * (f.price - avg); heldCost -= f.qty * avg; heldQty -= f.qty; }
    else { heldQty += f.qty; heldCost += f.qty * f.price; }
  }
  const unrealized = last.shares * last.close - heldCost;

  const whole = E.runBacktest(sl, { ...(cfg || {}), rounding: 'whole' });
  const wl = whole.days[whole.days.length - 1];
  const wDD = M.computeMetrics(whole.days.map((d) => ({ date: d.date, equity: d.equity })), c.capital).maxDrawdown.depth;

  const atrPct = E.atrSeries(sl, c.atrWindow, c.atrMethod).map((a, i) => a / sl[i].close).filter(Number.isFinite).sort((a, b) => a - b);
  const q = (p) => (atrPct.length ? atrPct[Math.floor(p * (atrPct.length - 1))] : NaN);

  const mS = M.computeMetrics(days.map((d) => ({ date: d.date, equity: d.equity })), c.capital);
  const mA = M.computeMetrics(days.map((d) => ({ date: d.date, equity: d.equityExBanked })), c.capital);
  const mH = M.computeMetrics(bh.map((d) => ({ date: d.date, equity: d.equity })), c.capital);

  const stress = [];
  for (const s of stressDefs || []) {
    const i0 = dates.findIndex((d) => d >= s.from);
    let i1 = -1; for (let i = n - 1; i >= 0; i--) if (dates[i] <= s.to) { i1 = i; break; }
    if (i0 >= 0 && i1 > i0) stress.push({ label: s.label, i0, i1 });
  }

  return {
    startIdx, startDate: dates[0], endDate: dates[n - 1], years, bars: n, capital: c.capital, baseline: c.baseline,
    init: { qty: init.qty / sc0, price: init.price * sc0, spent: init.qty * init.price, cash: days[0].ocr, shareScale: sc0 },
    end: { total: last.equity, account: last.equityExBanked, banked: last.banked, shares: last.shares / scN, cash: last.ocr, health: last.health },
    strat, acct, hold,
    maxDD: { strategy: mS.maxDrawdown.depth, account: mA.maxDrawdown.depth, hold: mH.maxDrawdown.depth },
    trades: { count: reg.length, buys: reg.filter((f) => f.side === 'buy').length, sells: reg.filter((f) => f.side === 'sell').length, perYear: years > 0 ? reg.length / years : 0,
      medianNotional: notional.length ? notional[notional.length >> 1] : 0, maxNotional: notional.length ? notional[notional.length - 1] : 0, under10c: notional.filter((x) => x < 0.1).length },
    profit: { realized, unrealized, incomeAboveRealized: last.banked - realized, gain: last.equity - c.capital },
    income: { total: last.banked, multipleOfInitial: last.banked / c.capital, perYear: years > 0 ? last.banked / years : 0, byYear: incomeByYear, sellsWithIncome,
      firstDate: (days.find((d) => d.banked > 0) || {}).date || null },
    yearEnds,
    whole: { initQty: whole.fills[0].qty / sc0, trades: whole.fills.filter((f) => f.side !== 'init').length, final: wl.equity, account: wl.equityExBanked, banked: wl.banked, maxDD: wDD },
    atr: { p10: q(0.1), p50: q(0.5), p90: q(0.9) },
    series: {
      dates, strat: r4(days.map((d) => d.equity)), exb: r4(days.map((d) => d.equityExBanked)), bh: r4(bh.map((d) => d.equity)), st: days.map(() => c.capital),
      pos: r4(days.map((d) => d.shares * d.close)), ocr: r4(days.map((d) => d.ocr)), banked: r4(days.map((d) => d.banked)),
      shares: days.map((d, i) => +(d.shares / scaleAt(i)).toFixed(6)), health: days.map((d) => +d.health.toFixed(5)), stress,
    },
  };
}

module.exports = { computeStory };
