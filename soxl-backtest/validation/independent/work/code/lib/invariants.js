'use strict';
// Post-hoc invariant checker. Uses only (bars, cfg, days, fills). Re-derives limits with its OWN ATR code.
// Returns an array of violation strings (empty = pass).
function checkRun(bars, cfgIn, res, opt) {
  const D = { capital: 100, baseline: 50, atrMethod: 'simple', atrWindow: 14, M: 0.5, buyAtr: 2, sellAtr: 0.5, slippageBps: 0, rounding: 'hybrid', wholeThreshold: 30,
    incomeMode: 'banked', incomeMinHealth: 0.5, incomeMaxShare: 0.5, baselineMode: 'fixed', incomeWhen: 'always', incomeHighTol: 0.05 };
  const c = Object.assign({}, D, cfgIn || {});
  const x = (cfgIn && cfgIn.x) || null;
  const extra = (x && (x.spreadBps || 0)) / 1e4;
  const slip = c.slippageBps / 1e4 + extra;
  const strictLimits = !(x && (x.delay || x.requote));
  const V = [];
  const bad = m => { if (V.length < 20) V.push(m); };
  const { days, fills } = res;
  const n = bars.length, w = c.atrWindow;
  if (days.length !== n) bad('days length');
  const tol = (a, b, rel = 1e-9) => Math.abs(a - b) <= rel * Math.max(1, Math.abs(a), Math.abs(b));
  // own ATR
  const TR = []; for (let i = 1; i < n; i++) TR[i] = Math.max(bars[i].high - bars[i].low, Math.abs(bars[i].high - bars[i - 1].close), Math.abs(bars[i].low - bars[i - 1].close));
  const ATR = []; if (c.atrMethod === 'simple') { for (let j = w; j < n; j++) { let s = 0; for (let t = j - w + 1; t <= j; t++) s += TR[t]; ATR[j] = s / w; } }
  else { let s = 0; for (let t = 1; t <= w; t++) s += TR[t]; ATR[w] = s / w; for (let j = w + 1; j < n; j++) ATR[j] = (ATR[j - 1] * (w - 1) + TR[j]) / w; }
  // group fills by bar
  const byBar = new Map(); for (const f of fills) { if (!byBar.has(f.i)) byBar.set(f.i, []); byBar.get(f.i).push(f); }
  let N = 0, OCR = c.capital, banked = 0, cumBuy = 0, cumSell = 0, cumFix = 0, lastBanked = 0, peak = -Infinity;
  let prevFi = -1;
  for (const f of fills) { if (f.i < prevFi) bad('fills not chronological'); prevFi = f.i; }
  const fixedCost = (x && x.fixedCost) || 0;
  for (let i = 0; i < n; i++) {
    const d = days[i], b = bars[i];
    if (!d) { bad('missing day ' + i); break; }
    if (d.date !== b.date || d.close !== b.close || d.i !== i) bad(`day ${i} identity`);
    const fs = byBar.get(i) || [];
    const prev = i > 0 ? days[i - 1] : null;
    const Bi = d.baselineUsed;
    // baseline in force
    if (i === 0) { if (Bi !== c.baseline) bad('baselineUsed day0'); }
    else if (c.baselineMode === 'fixed') { if (Bi !== c.baseline) bad(`baselineUsed ${i}`); }
    else if (!tol(Bi, (c.baseline / c.capital) * prev.equityExBanked, 1e-12)) bad(`scaled baseline ${i}: ${Bi} vs ${(c.baseline / c.capital) * prev.equityExBanked}`);
    const nBuy = fs.filter(f => f.side === 'buy').length, nSell = fs.filter(f => f.side === 'sell').length, nInit = fs.filter(f => f.side === 'init').length;
    if (nBuy > 1 || nSell > 1) bad(`more than one buy/sell on bar ${i}`);
    if ((i === 0) !== (nInit === 1) || (i > 0 && nInit)) bad(`init fill placement bar ${i}`);
    if (i <= w && i > 0 && fs.length) bad(`fill during ATR warm-up bar ${i}`);
    const Nopen = N, OCRopen = OCR;
    // limits recomputed independently
    let bL = NaN, sL = NaN;
    if (i >= w + 1 && Nopen > 0 && Bi > 0) { const A = ATR[i - 1]; const E = Bi / Nopen; bL = E - c.buyAtr * A; sL = E + c.sellAtr * A; }
    const incomeGate = (() => {
      if (c.incomeMode !== 'banked') return false;
      if (c.incomeWhen !== 'nearHigh' || i === 0) return true;
      return prev.equity >= (1 - c.incomeHighTol) * peak - 1e-12 * Math.abs(peak);
    })();
    for (const f of fs) {
      if (f.date !== b.date) bad(`fill date ${i}`);
      if (!(f.qty >= 0) || !Number.isFinite(f.price)) bad(`fill qty/price ${i}`);
      if (f.side === 'init') { N = f.qty; OCR = c.capital - f.qty * f.price; cumBuy += f.qty * f.price; if (!tol(f.price, b.open * (1 + slip), 1e-12)) bad('init price'); if (fixedCost > 0 && f.qty > 0) { const pay = Math.min(fixedCost, Math.max(OCR, 0)); OCR -= pay; cumFix += pay; } continue; }
      const base = f.side === 'buy' ? f.price / (1 + slip) : f.price / (1 - slip);
      if (base < b.low * (1 - 1e-12) || base > b.high * (1 + 1e-12)) bad(`fill outside bar range ${i} ${f.side} ${base} [${b.low},${b.high}]`);
      if (f.side === 'buy') {
        if (!(b.low <= f.limit * (1 + 1e-12))) bad(`buy filled but limit not touched ${i}`);
        if (base > f.limit * (1 + 1e-12)) bad(`buy above limit ${i}`);
        const expBase = (x && x.noGapImprove) ? f.limit : (b.open <= f.limit ? b.open : f.limit);
        if (!tol(base, expBase, 1e-12)) bad(`buy base price rule ${i}: ${base} vs ${expBase}`);
        if (strictLimits && !tol(f.limit, bL, 1e-9)) bad(`buy limit mismatch ${i}: ${f.limit} vs ${bL}`);
        if (f.qty * f.price > OCR * (1 + 1e-12) + 1e-12) bad(`buy exceeds cash ${i}`);
        N += f.qty; OCR -= f.qty * f.price; cumBuy += f.qty * f.price;
      } else {
        if (!(b.high >= f.limit * (1 - 1e-12))) bad(`sell filled but limit not touched ${i}`);
        if (base < f.limit * (1 - 1e-12)) bad(`sell below limit ${i}`);
        const expBase = (x && x.noGapImprove) ? f.limit : (b.open >= f.limit ? b.open : f.limit);
        if (!tol(base, expBase, 1e-12)) bad(`sell base price rule ${i}: ${base} vs ${expBase}`);
        if (strictLimits && !tol(f.limit, sL, 1e-9)) bad(`sell limit mismatch ${i}: ${f.limit} vs ${sL}`);
        if (f.qty > N * (1 + 1e-12) + 1e-15) bad(`sell more than held ${i}`);
        const proceeds = f.qty * f.price;
        const Hf = Math.min(1, OCR / Bi);
        let expShare = 0;
        if (incomeGate) expShare = Hf < c.incomeMinHealth ? 0 : Math.min(c.incomeMaxShare, Hf / 2);
        if (!tol(f.income, proceeds * expShare, 1e-9)) bad(`income rule ${i}: ${f.income} vs ${proceeds * expShare} (Hf ${Hf})`);
        if (c.incomeMode === 'reinvested' && f.income !== 0) bad('income in reinvested mode');
        N -= f.qty; OCR += proceeds - f.income; banked += f.income; cumSell += proceeds;
      }
      if (N < -1e-12) bad(`negative shares ${i}`);
      if (OCR < -1e-9) bad(`negative cash ${i}: ${OCR}`);
      // fixed cost (stress extension) is charged right after each fill, as in the engine
      if (fixedCost > 0 && f.qty > 0) { const pay = Math.min(fixedCost, Math.max(OCR, 0)); OCR -= pay; cumFix += pay; }
    }
    // whole-share rules
    if (i > 0) {
      for (const f of fs) {
        const sc = b.shareScale === undefined ? 1 : b.shareScale;
        const whole = c.rounding === 'whole' || (c.rounding === 'hybrid' && Nopen / sc >= c.wholeThreshold);
        const q = f.qty / sc;
        const isCapClip = (f.side === 'buy' && Math.abs(f.qty * f.price - OCRopen) < 1e-9 * Math.max(1, OCRopen)) || (f.side === 'sell' && Math.abs(f.qty - Nopen) < 1e-9 * Math.max(1, Nopen));
        if (whole && !isCapClip && !(x && x.fillFraction) && Math.abs(q - Math.round(q)) > 1e-6) bad(`non-integer real shares in whole mode ${i} ${f.side} ${q}`);
      }
    }
    // compare end-of-day state with replay
    if (!tol(d.shares, N, 1e-9)) bad(`shares replay ${i}: ${d.shares} vs ${N}`);
    if (!tol(d.ocr, OCR, 1e-9)) bad(`ocr replay ${i}: ${d.ocr} vs ${OCR}`);
    if (!tol(d.banked, banked, 1e-9)) bad(`banked replay ${i}: ${d.banked} vs ${banked}`);
    if (d.shares < 0 || d.ocr < 0) bad(`negative state day ${i}`);
    if (d.banked < lastBanked - 1e-15) bad(`banked decreased ${i}`);
    lastBanked = d.banked;
    const eq = d.shares * b.close + d.ocr + d.banked;
    if (!tol(d.equity, eq, 1e-12)) bad(`equity decomposition ${i}`);
    if (!tol(d.equityExBanked, d.shares * b.close + d.ocr, 1e-12)) bad(`equityExBanked ${i}`);
    if (!tol(d.equity, d.equityExBanked + d.banked, 1e-12)) bad(`equity = exBanked + banked ${i}`);
    const expH = Bi > 0 ? Math.min(1, d.ocr / Bi) : 0;
    if (!tol(d.health, expH, 1e-12)) bad(`health ${i}`);
    if (d.health < 0 || d.health > 1) bad(`health range ${i}`);
    // accounting identity: cash + banked == capital - buys + sells - fixed costs
    if (!tol(d.ocr + d.banked, c.capital - cumBuy + cumSell - cumFix, 1e-9)) bad(`accounting identity ${i}: ${d.ocr + d.banked} vs ${c.capital - cumBuy + cumSell - cumFix}`);
    if (d.equity > peak) peak = d.equity;
    if (V.length >= 20) break;
  }
  return V;
}
module.exports = { checkRun };
