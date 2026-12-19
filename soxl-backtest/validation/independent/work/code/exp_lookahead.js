'use strict';
// B1, B2, A7: perturbation tests on the real series (S0).
const X = require('./lib/exp');
const { mulberry32 } = require('./lib/rng');
const { E } = X;
const D = X.loadFund('soxl'); const bars = D.bars, n = bars.length;
const rng = mulberry32(X.SEED0 + 2);
const cfgs = { K0: X.K.K0, K2: X.K.K2, K4: X.K.K4, K6: X.K.K6, K7: X.K.K7 };
const base = {}; for (const k of Object.keys(cfgs)) base[k] = E.runBacktest(bars, cfgs[k]);
function mkBar(b, rng, mode) { // random valid replacement of bar prices; shareScale kept
  const f = Math.exp((rng() - 0.5) * 1.2), g = Math.exp((rng() - 0.5) * 0.6);
  const o = b.open * f, c = o * g * Math.exp((rng() - 0.5) * 0.4);
  const h = Math.max(o, c) * (1 + rng() * 0.3), l = Math.min(o, c) * (1 - rng() * 0.6);
  return { date: b.date, open: o, high: h, low: l, close: c, shareScale: b.shareScale, volume: b.volume };
}
// stratified days: 200 days, about 12 per year 2010..2026 (starting after warm-up)
const years = {}; for (let i = 20; i < n - 1; i++) { const y = bars[i].date.slice(0, 4); (years[y] = years[y] || []).push(i); }
const days = []; for (const y of Object.keys(years)) { const arr = years[y]; const take = Math.round(200 / Object.keys(years).length); for (let k = 0; k < take; k++) days.push(arr[Math.floor(rng() * arr.length)]); }
const res = { B1: { perturbations: 0, differences: 0 }, B2: { perturbations: 0, differences: 0, limitComparisons: 0 }, A7: { perturbations: 0, differences: 0, baselineChecks: 0, fillComparisons: 0 } };
let tt0 = Date.now();
for (const t of days) {
  // B1: alter every bar after t
  const bAfter = bars.map((b, i) => i <= t ? b : mkBar(b, rng));
  // B2: alter high/low/close of day t only (keep open): wide range so both sides touch
  const bDay = bars.map((b, i) => i !== t ? b : { date: b.date, open: b.open, high: Math.max(b.open, b.close) * 1.6, low: Math.min(b.open, b.close) * 0.4, close: b.close * (0.8 + 0.4 * rng()) > 0 ? Math.min(Math.max(b.close * (0.8 + 0.4 * rng()), Math.min(b.open, b.close) * 0.4), Math.max(b.open, b.close) * 1.6) : b.close, shareScale: b.shareScale, volume: b.volume });
  // A7: alter only the close of day t (kept within [low, high]); open/high/low unchanged -> day-t fills and baseline in force must not change
  const bClose = bars.map((b, i) => { if (i !== t) return b; const c = b.low + (b.high - b.low) * rng(); return { date: b.date, open: b.open, high: b.high, low: b.low, close: c, shareScale: b.shareScale, volume: b.volume }; });
  for (const k of Object.keys(cfgs)) {
    const cfg = cfgs[k], b0 = base[k];
    // B1
    const r1 = E.runBacktest(bAfter, cfg); res.B1.perturbations++;
    let diff = 0; for (let i = 0; i <= t; i++) if (JSON.stringify(b0.days[i]) !== JSON.stringify(r1.days[i])) diff++;
    if (JSON.stringify(b0.fills.filter(f => f.i <= t)) !== JSON.stringify(r1.fills.filter(f => f.i <= t))) diff++;
    res.B1.differences += diff;
    // B2
    const r2 = E.runBacktest(bDay, cfg); res.B2.perturbations++;
    let d2 = 0; for (let i = 0; i < t; i++) if (JSON.stringify(b0.days[i]) !== JSON.stringify(r2.days[i])) d2++;
    if (JSON.stringify(b0.fills.filter(f => f.i < t)) !== JSON.stringify(r2.fills.filter(f => f.i < t))) d2++;
    for (const f of b0.fills.filter(f => f.i === t && f.side !== 'init')) { const g = r2.fills.find(h => h.i === t && h.side === f.side); if (g) { res.B2.limitComparisons++; if (!(g.limit === f.limit)) d2++; if (g.side === 'sell' || g.side === 'buy') { /* quantity is the planned order size unless clipped; compare only when neither is a cap clip */ if (Math.abs(g.qty - f.qty) > 1e-12 * Math.max(1, f.qty)) d2++; } } }
    res.B2.differences += d2;
    // A7
    const r3 = E.runBacktest(bClose, cfg); res.A7.perturbations++;
    let d3 = 0; for (let i = 0; i <= t; i++) { const a = b0.days[i], c = r3.days[i]; if (i < t) { if (JSON.stringify(a) !== JSON.stringify(c)) d3++; } else { res.A7.baselineChecks++; if (a.baselineUsed !== c.baselineUsed) d3++; if (a.shares !== c.shares || a.ocr !== c.ocr || a.banked !== c.banked) d3++; } }
    const fa = b0.fills.filter(f => f.i === t), fc = r3.fills.filter(f => f.i === t); res.A7.fillComparisons += fa.length; if (JSON.stringify(fa) !== JSON.stringify(fc)) d3++;
    res.A7.differences += d3;
  }
}
res.days = days.length; res.seconds = (Date.now() - tt0) / 1000; res.invariantChecks = X.stats;
const w = X.writeResult('lookahead', res);
X.logRun({ script: 'exp_lookahead.js', label: 'B1,B2,A7 perturbation tests', dataSha256: D.sha256, outputSha256: w.sha, result: res, hypotheses: ['B1', 'B2', 'A7'] });
console.log(JSON.stringify(res));
