'use strict';
const { mean, sd } = require('./stats');
// All functions take the bars used for the run and the engine output.
function equityStats(E, capital) { // E: array of end-of-day equity
  const n = E.length; let peak = capital, mdd = 0, uw = 0, spell = 0, longest = 0, s1 = 0, s2 = 0, prev = capital;
  const r = new Float64Array(n);
  for (let t = 0; t < n; t++) {
    const e = E[t]; if (e > peak) peak = e;
    const dd = (peak - e) / peak; if (dd > mdd) mdd = dd;
    if (e < peak) { uw++; spell++; if (spell > longest) longest = spell; } else spell = 0;
    r[t] = e / prev - 1; prev = e; s1 += r[t]; s2 += r[t] * r[t];
  }
  const m = s1 / n, v = (s2 - n * m * m) / (n - 1);
  const final = E[n - 1];
  return { final, cagr: Math.pow(final / capital, 252 / n) - 1, maxDD: mdd, uwShare: uw / n, uwLongest: longest, sharpe: m / Math.sqrt(v) * Math.sqrt(252), r, meanDaily: m, sdDaily: Math.sqrt(v) };
}
function strategyStats(bars, res, capital) {
  const n = res.days.length, E = new Float64Array(n); let sx = 0, sE = 0;
  for (let t = 0; t < n; t++) { const d = res.days[t]; E[t] = d.equity; sx += d.shares * d.close / d.equity; sE += d.equity; }
  const st = equityStats(E, capital);
  st.w = sx / n; st.E = E;
  let notional = 0, nb = 0, ns = 0; for (const f of res.fills) if (f.side !== 'init') { notional += f.qty * f.price; if (f.side === 'buy') nb++; else ns++; }
  st.buys = nb; st.sells = ns; st.fills = nb + ns; st.notional = notional; st.turnover = notional / (sE / n) / (n / 252);
  st.avgFill = st.fills ? notional / st.fills : 0;
  return st;
}
// asset close-to-close returns with day 0 measured from open[0]
function assetReturns(bars) { const n = bars.length, rho = new Float64Array(n); rho[0] = bars[0].close / bars[0].open - 1; for (let t = 1; t < n; t++) rho[t] = bars[t].close / bars[t - 1].close - 1; return rho; }
function ceReturns(rho, w) { const r = new Float64Array(rho.length); for (let t = 0; t < rho.length; t++) r[t] = w * rho[t]; return r; }
function equityFromReturns(r, capital) { const E = new Float64Array(r.length); let e = capital; for (let t = 0; t < r.length; t++) { e *= 1 + r[t]; E[t] = e; } return E; }
function bhbEquity(bars, capital, f) { const n = bars.length, E = new Float64Array(n); for (let t = 0; t < n; t++) E[t] = capital * (1 - f + f * bars[t].close / bars[0].open); return E; }
// log-growth differential series d_t = ln(1+r_strat) - ln(1+r_ce)
function dSeries(rStrat, rCe) { const n = rStrat.length, d = new Float64Array(n); for (let t = 0; t < n; t++) d[t] = Math.log1p(rStrat[t]) - Math.log1p(rCe[t]); return d; }
function aeg(d) { return 252 * mean(d); }
function growth(r) { let s = 0; for (let t = 0; t < r.length; t++) s += Math.log1p(r[t]); return 252 * s / r.length; }
function tailStats(r) { // CVaR5 of daily returns and worst k-day compounded returns
  const s = Float64Array.from(r).sort(); const k = Math.max(1, Math.floor(0.05 * s.length)); let c = 0; for (let i = 0; i < k; i++) c += s[i];
  const lr = new Float64Array(r.length); for (let t = 0; t < r.length; t++) lr[t] = Math.log1p(r[t]);
  const cs = new Float64Array(r.length + 1); for (let t = 0; t < r.length; t++) cs[t + 1] = cs[t] + lr[t];
  const worst = {}; for (const h of [21, 63, 252]) { let m = Infinity; for (let t = h; t <= r.length; t++) { const v = cs[t] - cs[t - h]; if (v < m) m = v; } worst[h] = Math.expm1(m); }
  return { cvar5: c / k, worstDay: s[0], worst };
}
module.exports = { equityStats, strategyStats, assetReturns, ceReturns, equityFromReturns, bhbEquity, dSeries, aeg, growth, tailStats };
