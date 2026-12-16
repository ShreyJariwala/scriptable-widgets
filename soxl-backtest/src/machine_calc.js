'use strict';
// Everything the "machine room" page shows about one trading day, for any day of a run. Pure: no I/O, no DOM.
// It re-runs the real engine and then reconstructs each day's plan from the state the day started in, so every
// number on the page is the number the engine used (tests pin the two together). Runs in Node (tests) and,
// inlined by src/machine.js, in the browser.
const E = require('./engine');

const clamp01 = (x) => Math.min(1, Math.max(0, x));

function buildMachine(bars, cfg) {
  if (!Array.isArray(bars) || bars.length < 3) throw new Error('need at least 3 bars');
  const res = E.runBacktest(bars, cfg);
  const c = res.config;
  const w = c.atrWindow;
  const slip = c.slippageBps / 1e4;
  const atr = E.atrSeries(bars, w, c.atrMethod);
  const tr = E.trueRanges(bars);
  const n = bars.length;
  const days = res.days;
  const scaleAt = (i) => (bars[i].shareScale === undefined ? 1 : bars[i].shareScale);

  const fillsByDay = new Map();
  for (const f of res.fills) { if (!fillsByDay.has(f.i)) fillsByDay.set(f.i, []); fillsByDay.get(f.i).push(f); }
  const tradeDays = [...new Set(res.fills.filter((f) => f.side !== 'init').map((f) => f.i))].sort((a, b) => a - b);

  // The plan the engine made before the open of bar i (same call, same inputs), or null when no orders exist.
  const plans = new Map();
  function plan(i) {
    if (plans.has(i)) return plans.get(i);
    let p = null;
    if (i >= w + 1 && i < n) {
      const prev = days[i - 1];
      if (prev.shares > 0 && Number.isFinite(atr[i - 1])) {
        p = E.planOrders({ baseline: days[i].baselineUsed, shares: prev.shares, ocr: prev.ocr, atr: atr[i - 1], prevClose: bars[i - 1].close, scale: scaleAt(i) }, c);
      }
    }
    plans.set(i, p);
    return p;
  }

  // Highest total equity (account + income) at any close up to and including day j: what the 'nearHigh' income test compares with.
  const peakEq = []; days.forEach((d, j) => peakEq.push(j ? Math.max(peakEq[j - 1], d.equity) : d.equity));

  const cache = new Map();
  function detail(i) {
    if (i < 0 || i >= n) throw new Error(`day ${i} is outside 0..${n - 1}`);
    if (cache.has(i)) return cache.get(i);
    const bar = bars[i];
    const prevClose = i > 0 ? bars[i - 1].close : null;
    const before = i === 0
      ? { shares: 0, ocr: c.capital, banked: 0, equity: c.capital, close: null }
      : { shares: days[i - 1].shares, ocr: days[i - 1].ocr, banked: days[i - 1].banked, equity: days[i - 1].equity, close: prevClose };
    const B = days[i].baselineUsed; // the baseline in force that day (config.baseline unless baselineMode is 'scaled')
    before.health = clamp01(before.ocr / B);
    before.shareValue = prevClose === null ? 0 : before.shares * prevClose;
    before.account = before.shareValue + before.ocr; // account value at yesterday's close, income excluded: what a scaled baseline is a share of
    const d = days[i];
    const after = { shares: d.shares, ocr: d.ocr, banked: d.banked, equity: d.equity, close: bar.close, health: d.health, shareValue: d.shares * bar.close };

    const kind = i === 0 ? 'open' : i <= w ? 'warmup' : null;
    const p = plan(i);
    const out = {
      i, date: bar.date, bar: { open: bar.open, high: bar.high, low: bar.low, close: bar.close }, scale: scaleAt(i), prevClose,
      kind: kind || (p ? 'active' : 'idle'), before, after, plan: p, fills: [], touches: null, extra: null, baseline: B,
      // null for the card's rule; for 'nearHigh': whether income was allowed that day and the two numbers the test compares
      incomeGate: i === 0 || c.incomeWhen === 'always' ? null : { ok: days[i - 1].equity >= (1 - c.incomeHighTol) * peakEq[i - 1], level: days[i - 1].equity, peak: peakEq[i - 1], tol: c.incomeHighTol },
    };

    // ATR window: the true ranges that fed ATR[i-1] (indices max(1, i-w) .. i-1)
    const lo = Math.max(1, i - w), hi = i - 1;
    const win = [];
    for (let j = lo; j <= hi; j++) win.push({ i: j, date: bars[j].date, tr: tr[j] });
    out.atr = { window: win, have: win.length, need: w, value: i >= 1 && Number.isFinite(atr[i - 1]) ? atr[i - 1] : null, method: c.atrMethod,
      pct: i >= 1 && Number.isFinite(atr[i - 1]) ? atr[i - 1] / bars[i - 1].close : null };

    if (p) {
      const buyRawQty = p.buyLimit > 0 ? (p.T * p.buyFactor) / p.buyLimit : 0;
      const cashCapQty = p.buyLimit > 0 ? before.ocr / (p.buyLimit * (1 + slip)) : 0;
      const sellRawQty = p.T / p.sellLimit;
      const buyReached = p.buyLimit > 0 && bar.low <= p.buyLimit;
      const sellReached = bar.high >= p.sellLimit;
      out.extra = {
        buyRawQty, cashCapQty, cappedByCash: p.buyLimit > 0 && cashCapQty < buyRawQty * (1 - 1e-12), sellRawQty, cappedByShares: sellRawQty > before.shares,
        buyUsd: p.buyQty * p.buyLimit, sellUsd: p.sellQty * p.sellLimit, buyReached, sellReached,
        buyRoundedAway: p.buyLimit > 0 && Math.min(buyRawQty, cashCapQty) > 0 && p.buyQty === 0, // whole-share rounding left nothing
        sellRoundedAway: Math.min(sellRawQty, before.shares) > 0 && p.sellQty === 0,
      };
      out.touches = { buy: p.buyQty > 0 && buyReached, sell: p.sellQty > 0 && sellReached };
      out.touches.both = out.touches.buy && out.touches.sell;
    }

    // fills, in the order they happened, with what the engine knew at each
    let ocrNow = before.ocr;
    for (const f of fillsByDay.get(i) || []) {
      if (f.side === 'init') { out.fills.push({ ...f, usd: f.qty * f.price, gap: false, healthBefore: clamp01(ocrNow / B) }); ocrNow -= f.qty * f.price; continue; }
      const usd = f.qty * f.price;
      const healthBefore = clamp01(ocrNow / B);
      const gap = f.side === 'buy' ? bar.open <= f.limit : bar.open >= f.limit;
      const ef = { ...f, usd, gap, healthBefore };
      if (f.side === 'buy') ocrNow -= usd;
      else { ef.kept = usd - f.income; ef.incomeShare = usd > 0 ? f.income / usd : 0; ocrNow += usd - f.income; }
      out.fills.push(ef);
    }
    cache.set(i, out);
    return out;
  }

  // First day each teachable situation happens, by key. Scanning uses the same plan/fills the page shows.
  function findMoments() {
    const m = {};
    const set = (k, i) => { if (m[k] === undefined) m[k] = i; };
    set('dayOne', 0);
    if (w >= 2 && n > w + 2) set('warmup', Math.min(w, 6));
    if (n > w + 1) set('firstOrders', w + 1);
    let worst = null, best = null;
    for (let i = 1; i < n; i++) {
      const r = bars[i].close / bars[i - 1].close - 1;
      if (!worst || r < worst.r) worst = { i, r };
      if (!best || r > best.r) best = { i, r };
      const p = plan(i);
      if (!p) continue;
      const bar = bars[i];
      const fs = (fillsByDay.get(i) || []).filter((f) => f.side !== 'init');
      const buys = fs.filter((f) => f.side === 'buy'), sells = fs.filter((f) => f.side === 'sell');
      const buyReached = p.buyLimit > 0 && bar.low <= p.buyLimit, sellReached = bar.high >= p.sellLimit;
      if (!fs.length && !buyReached && !sellReached) set('quiet', i);
      if (buys.length) {
        set('firstBuy', i);
        if (bar.open <= p.buyLimit) set('gapBuy', i);
        if (p.buyFactor < 1 - 1e-9) set('shrunkBuy', i);
      }
      if (sells.length) {
        set('firstSell', i);
        if (sells.some((f) => f.income > 0)) set('firstIncome', i); else set('noIncome', i);
        // income was ruled out only by the nearHigh test: the reserve was healthy enough, the account was too far below its best
        if (c.incomeWhen === 'nearHigh' && c.incomeMode === 'banked' && days[i - 1].equity < (1 - c.incomeHighTol) * peakEq[i - 1] && detail(i).fills.some((f) => f.side === 'sell' && f.healthBefore >= c.incomeMinHealth)) set('heldBack', i);
        if (bar.open >= p.sellLimit) set('gapSell', i);
      }
      if (p.buyQty > 0 && p.sellQty > 0 && bar.low <= p.buyLimit && bar.high >= p.sellLimit) set('both', i);
      if (p.buyLimit > 0 && p.buyQty === 0 && buyReached && days[i - 1].ocr < 0.01 * days[i].baselineUsed) set('noCash', i);
    }
    if (worst) m.crash = worst.i;
    if (best) m.rally = best.i;
    return m;
  }

  // nearest day with a trade strictly after (dir > 0) or before (dir < 0) day i; null when none
  function nextTrade(i, dir) {
    if (dir > 0) { for (const t of tradeDays) if (t > i) return t; return null; }
    for (let k = tradeDays.length - 1; k >= 0; k--) if (tradeDays[k] < i) return tradeDays[k];
    return null;
  }

  const bh = E.buyAndHold(bars, c);
  const last = days[n - 1];
  const reg = res.fills.filter((f) => f.side !== 'init');
  const summary = {
    final: last.equity, banked: last.banked, account: last.equityExBanked, shares: last.shares, cash: last.ocr, hold: bh[n - 1].equity,
    buys: reg.filter((f) => f.side === 'buy').length, sells: reg.filter((f) => f.side === 'sell').length, bars: n,
  };

  // ---- the race: the machine against doing nothing ----
  // Same start, same prices, same opening convention as the engine's benchmarks (engine.buyAndHold / staticSplit).
  const split = E.staticSplit(bars, c);
  const eq = { machine: days.map((d) => d.equity), account: days.map((d) => d.equityExBanked), hold: bh.map((d) => d.equity), split: split.map((d) => d.equity) };
  const dayMs = (a, b) => (Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000;
  const years = Math.max(1e-9, dayMs(bars[0].date, bars[n - 1].date) / 365.25);
  // Peak-to-trough on a value series; like src/metrics.js the starting capital counts as the first peak.
  function stat(vals, upTo) {
    const m = upTo === undefined ? n - 1 : upTo, base = c.capital;
    let peak = base, peakI = -1, depth = 0, ddPeak = -1, ddTrough = 0, hi = { v: -Infinity, i: 0 }, lo = { v: Infinity, i: 0 };
    for (let i = 0; i <= m; i++) {
      const v = vals[i];
      if (v > peak) { peak = v; peakI = i; }
      if (v / peak - 1 < depth) { depth = v / peak - 1; ddPeak = peakI; ddTrough = i; }
      if (v > hi.v) hi = { v, i }; if (v < lo.v) lo = { v, i };
    }
    const yrs = Math.max(1e-9, dayMs(bars[0].date, bars[m].date) / 365.25);
    return { final: vals[m], multiple: vals[m] / base, cagr: m > 0 ? Math.pow(vals[m] / base, 1 / yrs) - 1 : 0, maxDD: depth, ddPeak, ddTrough, high: hi, low: lo };
  }
  const race = { eq, years, stat, yearEnds: [] };
  race.aheadDays = eq.machine.filter((v, i) => v > eq.hold[i]).length;
  race.lastAhead = (() => { for (let i = n - 1; i >= 0; i--) if (eq.machine[i] > eq.hold[i]) return i; return -1; })();
  for (let i = 0; i < n; i++) if (i === n - 1 || bars[i + 1].date.slice(0, 4) !== bars[i].date.slice(0, 4)) race.yearEnds.push({ i, date: bars[i].date, machine: eq.machine[i], hold: eq.hold[i], split: eq.split[i] });

  return { bars, config: c, res, days, atr, tr, n, w, plan, detail, moments: findMoments(), nextTrade, tradeDays, summary, scaleAt, race };
}

module.exports = { buildMachine };
