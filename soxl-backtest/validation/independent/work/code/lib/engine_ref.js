'use strict';
// SECOND, deliberately different transcription of SPEC sections 1-9 (spec only, no extensions).
// Written as a straight-line literal reading, used only for differential testing against lib/engine.js.
function run(bars, user) {
  const D = { capital: 100, baseline: 50, atrMethod: 'simple', atrWindow: 14, M: 0.5, buyAtr: 2, sellAtr: 0.5, buyFactorMode: 'ratio', healthFloor: 0.35,
    fillOrder: 'nearest', slippageBps: 0, rounding: 'hybrid', wholeThreshold: 30, incomeMode: 'banked', incomeMinHealth: 0.5, incomeMaxShare: 0.5, eps: 1e-9,
    baselineMode: 'fixed', incomeWhen: 'always', incomeHighTol: 0.05 };
  const k = Object.assign({}, D, user || {});
  const w = k.atrWindow, slip = k.slippageBps / 10000, len = bars.length;
  const ss = i => (bars[i].shareScale == null ? 1 : bars[i].shareScale);
  const TR = j => Math.max(bars[j].high - bars[j].low, Math.abs(bars[j].high - bars[j - 1].close), Math.abs(bars[j].low - bars[j - 1].close));
  // ATR known after close of j (j>=w)
  const atrCache = {};
  function ATR(j) {
    if (j < w) return undefined;
    if (atrCache[j] !== undefined) return atrCache[j];
    let v;
    if (k.atrMethod === 'simple') { let s = 0; for (let t = j - w + 1; t <= j; t++) s += TR(t); v = s / w; }
    else if (j === w) { let s = 0; for (let t = 1; t <= w; t++) s += TR(t); v = s / w; }
    else v = (ATR(j - 1) * (w - 1) + TR(j)) / w;
    atrCache[j] = v; return v;
  }
  // iterative priming for wilder to avoid deep recursion
  for (let j = w; j < len; j++) ATR(j);
  const rq = (x, whole, scale) => { const r = whole ? Math.floor(x / scale + k.eps) * scale : x; return r > 0 ? r : 0; };
  const rec = [], fl = [];
  let sh, cash, inc = 0;
  // bar 0
  {
    const p = bars[0].open * (1 + slip), want = k.baseline / p;
    let wh; if (k.rounding === 'whole') wh = true; else if (k.rounding === 'fractional') wh = false; else wh = want / ss(0) >= k.wholeThreshold;
    let q = rq(want, wh, ss(0)); if (q * p > k.capital) q = k.capital / p;
    sh = q; cash = k.capital - q * p; if (cash < 0) cash = 0;
    fl.push({ i: 0, date: bars[0].date, side: 'init', qty: q, price: p, limit: null, income: 0 });
  }
  function push(i, Bi) {
    const c = bars[i].close;
    rec.push({ i, date: bars[i].date, close: c, shares: sh, ocr: cash, banked: inc, health: Math.min(1, cash / Bi), equity: sh * c + cash + inc, equityExBanked: sh * c + cash, baselineUsed: Bi });
  }
  push(0, k.baseline);
  for (let i = 1; i < len; i++) {
    const bar = bars[i];
    let Bi = k.baseline;
    if (k.baselineMode === 'scaled') { const V = rec[i - 1].equityExBanked; Bi = (k.baseline / k.capital) * V; }
    if (i >= w + 1 && sh > 0 && Bi > 0) {
      const A = ATR(i - 1), C = bars[i - 1].close;
      const E = Bi / sh, bl = E - k.buyAtr * A, sl = E + k.sellAtr * A, T = Bi * (A / C) * k.M;
      const H = Math.min(1, cash / Bi);
      let bf = k.buyFactorMode === 'ratio' ? Math.min(1, H / k.healthFloor) : Math.min(1, H + 0.25);
      bf = Math.max(0, Math.min(1, bf));
      const wh = k.rounding === 'whole' ? true : k.rounding === 'fractional' ? false : (sh / ss(i) >= k.wholeThreshold);
      let qb = 0;
      if (bl > 0) qb = rq(Math.min(T * bf / bl, cash / (bl * (1 + slip))), wh, ss(i));
      const qs = rq(Math.min(T / sl, sh), wh, ss(i));
      // income gate
      let gate = k.incomeMode === 'banked';
      if (gate && k.incomeWhen === 'nearHigh') {
        let pk = -Infinity; for (let t = 0; t <= i - 1; t++) pk = Math.max(pk, rec[t].equity);
        gate = rec[i - 1].equity >= (1 - k.incomeHighTol) * pk;
      }
      const buyOK = qb > 0 && bar.low <= bl, sellOK = qs > 0 && bar.high >= sl;
      const seq = [];
      if (buyOK && sellOK) {
        let first;
        if (k.fillOrder === 'buyFirst') first = 'b'; else if (k.fillOrder === 'sellFirst') first = 's';
        else if (bar.open <= bl) first = 'b'; else if (bar.open >= sl) first = 's';
        else first = (bar.open - bl) < (sl - bar.open) ? 'b' : ((bar.open - bl) > (sl - bar.open) ? 's' : 'b');
        seq.push(first, first === 'b' ? 's' : 'b');
      } else if (buyOK) seq.push('b'); else if (sellOK) seq.push('s');
      for (const s of seq) {
        if (s === 'b') {
          const base = bar.open <= bl ? bar.open : bl, pr = base * (1 + slip);
          let q = qb; if (q * pr > cash) q = cash / pr;
          if (q > 0) { sh += q; cash -= q * pr; if (cash < 0) cash = 0; fl.push({ i, date: bar.date, side: 'buy', qty: q, price: pr, limit: bl, income: 0 }); }
        } else {
          const base = bar.open >= sl ? bar.open : sl, pr = base * (1 - slip);
          let q = Math.min(qs, sh);
          if (q > 0) {
            const pro = q * pr; let ic = 0;
            if (gate) { const Hf = Math.min(1, cash / Bi); const f = Hf < k.incomeMinHealth ? 0 : Math.min(k.incomeMaxShare, Hf / 2); ic = pro * f; }
            sh -= q; if (sh < 0) sh = 0; inc += ic; cash += pro - ic;
            fl.push({ i, date: bar.date, side: 'sell', qty: q, price: pr, limit: sl, income: ic });
          }
        }
      }
    }
    push(i, Bi);
  }
  return { days: rec, fills: fl };
}
module.exports = { run };
