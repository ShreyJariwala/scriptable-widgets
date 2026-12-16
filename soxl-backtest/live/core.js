'use strict';
// Live core: turns daily bars into "what to do tomorrow". It is the backtest engine (src/engine.js) plus parsing,
// validation and wording. No I/O: the iPhone script, the GitHub Actions job and the Apps Script each fetch the data
// their own way and hand it to this file. `node live/build.js` bundles this file and the engine into one
// self-contained script (live/dist/), so every runner uses the same code.
//
// THIS PLANS ORDERS, IT DOES NOT PLACE THEM. It never touches a broker.
//
// How it follows the account: it replays the strategy from `startDate` on real bars (the same engine as the
// backtest, which assumes limit orders that are touched are filled) and reads tomorrow's plan off the books.
// So the paper account matches your broker only as long as your real fills match the engine's.

const engine = require('../src/engine');

const { resolveConfig, runBacktest, planNext, buyAndHold, incomeSplit } = engine;

const DISCLAIMER = 'Plan only: nothing is traded for you. Past results do not predict future ones. Prices come from Yahoo (unofficial, price-only, may be wrong or late).';
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const isoDate = (ms) => new Date(ms).toISOString().slice(0, 10);

// ---------- settings (one shape for the phone, GitHub Actions and Apps Script) ----------
// { symbol: 'SOXL', startDate: '2026-12-17', config: { capital: 100, baseline: 50, baselineMode: 'fixed', ... } }
// `config` takes any engine option (SPEC.md); anything unknown is refused.

function validDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const t = Date.parse(s + 'T00:00:00Z');
  return Number.isFinite(t) && isoDate(t) === s;
}

function normalizeSettings(input) {
  const s = input && typeof input === 'object' ? input : {};
  const allowed = ['symbol', 'startDate', 'config'];
  for (const k of Object.keys(s)) if (!allowed.includes(k)) throw new Error(`unknown setting: ${k}`);
  const symbol = String(s.symbol === undefined ? 'SOXL' : s.symbol).trim().toUpperCase();
  if (!/^[A-Z0-9.^=-]{1,12}$/.test(symbol)) throw new Error('symbol must be 1 to 12 letters, digits, dots or hyphens, e.g. SOXL');
  if (!validDate(s.startDate)) throw new Error('startDate must be a real date written YYYY-MM-DD: the day you first buy (or will buy) the opening shares');
  const config = Object.assign({}, s.config || {});
  const resolved = resolveConfig(config); // throws on unknown keys or bad values
  return { symbol, startDate: s.startDate, config, resolved };
}

// ---------- Yahoo chart JSON -> bars (the data is untrusted: check everything) ----------

function yahooUrl(symbol, startDate, nowMs) {
  const p1 = Math.floor(Date.parse(startDate + 'T00:00:00Z') / 1000) - 5 * 86400;
  const p2 = Math.floor((nowMs === undefined ? Date.now() : nowMs) / 1000) + 2 * 86400;
  return `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?period1=${p1}&period2=${p2}&interval=1d&events=split&includePrePost=false`;
}

// Returns { symbol, bars, splits, lastDate, exchangeToday, warnings }. Bars are split-adjusted OHLC (not dividend-adjusted),
// oldest first, one per session; a session that is still open is dropped.
function parseYahooChart(json, opts) {
  const nowMs = opts && opts.now !== undefined ? opts.now : Date.now();
  const warnings = [];
  const chart = json && json.chart;
  const r = chart && Array.isArray(chart.result) ? chart.result[0] : null;
  if (!r) {
    const e = chart && chart.error;
    throw new Error('Yahoo returned no data' + (e ? ` (${e.description || e.code})` : ''));
  }
  const meta = r.meta || {};
  const q = r.indicators && Array.isArray(r.indicators.quote) ? r.indicators.quote[0] : null;
  const ts = r.timestamp;
  if (!Array.isArray(ts) || !q || !Array.isArray(q.open) || !Array.isArray(q.high) || !Array.isArray(q.low) || !Array.isArray(q.close)) {
    throw new Error('Yahoo answered in a shape this script does not know');
  }
  if (![q.open, q.high, q.low, q.close].every((a) => a.length === ts.length)) throw new Error('Yahoo bar arrays have different lengths');
  const off = Number.isFinite(meta.gmtoffset) ? meta.gmtoffset : 0;
  const localDate = (sec) => isoDate((sec + off) * 1000);

  const byDate = new Map();
  let skipped = 0;
  for (let k = 0; k < ts.length; k++) {
    let o = q.open[k], h = q.high[k], l = q.low[k], c = q.close[k];
    if (![ts[k], o, h, l, c].every((x) => typeof x === 'number' && Number.isFinite(x)) || !(o > 0 && h > 0 && l > 0 && c > 0)) { skipped++; continue; }
    const hi = Math.max(o, c), lo = Math.min(o, c);
    if (h < lo * 0.99 || l > hi * 1.01 || h < l * 0.999) { skipped++; warnings.push(`bar ${localDate(ts[k])} is inconsistent (high/low do not contain open and close) and was skipped`); continue; }
    h = Math.max(h, hi); l = Math.min(l, lo); // tiny rounding disagreements are widened, not dropped
    byDate.set(localDate(ts[k]), { date: localDate(ts[k]), open: o, high: h, low: l, close: c }); // a repeated date keeps the later row
  }
  if (skipped) warnings.push(`${skipped} bar(s) with missing or impossible prices were skipped`);
  let bars = Array.from(byDate.values()).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  if (!bars.length) throw new Error('Yahoo returned no usable bars');

  // The session still trading is not a finished bar. Prefer Yahoo's own session end; fall back to 16:05 exchange time.
  const exchangeToday = localDate(Math.floor(nowMs / 1000));
  const reg = meta.currentTradingPeriod && meta.currentTradingPeriod.regular;
  const last = bars[bars.length - 1];
  if (last.date === exchangeToday) {
    const local = new Date(nowMs + off * 1000);
    const minutes = local.getUTCHours() * 60 + local.getUTCMinutes();
    const open = reg && Number.isFinite(reg.end) ? nowMs / 1000 < reg.end : minutes < 16 * 60 + 5;
    if (open) { bars = bars.slice(0, -1); warnings.push(`the ${exchangeToday} session is still open, so its bar was left out`); }
  }
  if (!bars.length) throw new Error('no finished session yet in the data');

  const splits = [];
  const ev = r.events && r.events.splits;
  if (ev && typeof ev === 'object') {
    for (const key of Object.keys(ev)) {
      const e = ev[key];
      const ratio = e && e.numerator / e.denominator;
      const sec = e && Number.isFinite(e.date) ? e.date : Number(key);
      if (Number.isFinite(ratio) && ratio > 0 && Number.isFinite(sec)) splits.push({ date: localDate(sec), ratio, text: e.splitRatio || `${e.numerator}:${e.denominator}` });
      else warnings.push('a split record from Yahoo could not be read and was ignored: check the share count at your broker');
    }
    splits.sort((a, b) => (a.date < b.date ? -1 : 1));
  }
  return { symbol: typeof meta.symbol === 'string' ? meta.symbol : null, bars, splits, lastDate: bars[bars.length - 1].date, exchangeToday, warnings };
}

// shareScale for a bar = split-adjusted shares per share actually held that day (SPEC section 10): the product of the
// ratios of every split that happened after the bar. Bars after the last split get no scale.
function applySplits(bars, splits) {
  if (!splits.length) return bars;
  return bars.map((b) => {
    let scale = 1;
    for (const sp of splits) if (sp.date > b.date) scale *= sp.ratio;
    return scale === 1 ? b : Object.assign({}, b, { shareScale: scale });
  });
}

// ---------- the report ----------

// no toLocaleString: Apps Script and Scriptable do not all implement it the same way
const usd = (x) => (x < 0 ? '-' : '') + '$' + Math.abs(x).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const price = (x) => '$' + (x >= 100 ? x.toFixed(2) : x >= 1 ? x.toFixed(3) : x.toFixed(4));
const qtyText = (q, whole) => (whole ? String(Math.round(q)) : q.toFixed(4).replace(/0+$/, '').replace(/\.$/, ''));

function orderSide(side, q, limit, whole, prevClose, ocr) {
  const out = { side, qty: q, limit, usd: q * limit, text: '', reason: null, fillsAtOpen: false };
  if (!(q > 0)) {
    out.reason = side === 'buy'
      ? (ocr <= 0 ? 'no cash left in the reserve' : whole ? 'the size rounds down to less than one share' : 'the size is zero')
      : (whole ? 'the size rounds down to less than one share' : 'the size is zero');
  }
  out.fillsAtOpen = q > 0 && (side === 'buy' ? prevClose <= limit : prevClose >= limit);
  return out;
}

// Worst peak-to-trough fall of a value series, with the starting capital as the first peak (the same rule as src/metrics.js).
function worstFall(values, start) {
  let peak = start, worst = 0;
  for (const v of values) { if (v > peak) peak = v; const d = v / peak - 1; if (d < worst) worst = d; }
  return worst;
}

// At most `max` evenly spaced points of a series, always keeping the first and the last.
function thin(values, max) {
  if (values.length <= max) return values.slice();
  const out = [];
  let prev = -1;
  for (let k = 0; k < max; k++) {
    const i = Math.round((k * (values.length - 1)) / (max - 1));
    if (i !== prev) out.push(values[i]);
    prev = i;
  }
  return out;
}

// How the plan has done since the start, next to simply holding (same start, same money). Income already taken out counts.
function performanceOf(days, holdDays, capital, firstDate, lastDate) {
  const eq = days.map((d) => d.equity), hq = holdDays.map((d) => d.equity);
  const total = eq[eq.length - 1], hold = hq[hq.length - 1];
  const calendarDays = (Date.parse(lastDate) - Date.parse(firstDate)) / 86400000;
  const years = calendarDays / 365.25;
  const per = (v) => (years >= 1 ? Math.pow(v / capital, 1 / years) - 1 : null);
  const last = (a) => (a.length >= 2 ? a[a.length - 1] / a[a.length - 2] - 1 : null);
  return {
    capital, total, returnPct: total / capital - 1, holdTotal: hold, holdReturnPct: hold / capital - 1,
    maxDrawdown: worstFall(eq, capital), holdMaxDrawdown: worstFall(hq, capital),
    lastSessionPct: last(eq), holdLastSessionPct: last(hq),
    calendarDays, years, cagr: per(total), holdCagr: per(hold),
    series: { from: firstDate, to: lastDate, plan: thin([capital].concat(eq), 60), hold: thin([capital].concat(hq), 60) },
  };
}

// bars: split-adjusted bars (as returned by applySplits). Returns a plain JSON-safe report.
function evaluate(data, settingsInput, opts) {
  const S = settingsInput.resolved ? settingsInput : normalizeSettings(settingsInput);
  const cfg = S.resolved;
  const nowMs = opts && opts.now !== undefined ? opts.now : Date.now();
  const warnings = (data.warnings || []).slice();
  const all = applySplits(data.bars, data.splits || []);
  const use = all.filter((b) => b.date >= S.startDate);
  const lastDate = all[all.length - 1].date;
  const rep = {
    symbol: S.symbol, startDate: S.startDate, asOf: lastDate, generatedAt: new Date(nowMs).toISOString(), status: 'active',
    config: { capital: cfg.capital, baseline: cfg.baseline, baselineMode: cfg.baselineMode, incomeMode: cfg.incomeMode, incomeWhen: cfg.incomeWhen, rounding: cfg.rounding },
    warnings, disclaimer: DISCLAIMER,
  };

  if (data.exchangeToday) {
    const gap = (Date.parse(data.exchangeToday) - Date.parse(lastDate)) / 86400000;
    if (gap > 4) warnings.push(`the newest finished session is ${lastDate}, ${gap} days ago: the data may be stale`);
  }

  if (!use.length) {
    const ref = all[all.length - 1].close;
    rep.status = 'notStarted';
    rep.lastClose = ref;
    rep.firstAction = {
      text: `At the open of the first session on or after ${S.startDate}: buy ${usd(cfg.baseline)} of ${S.symbol} at the market (about ${qtyText(cfg.baseline / ref, cfg.rounding === 'whole')} shares at ${price(ref)}), keep ${usd(cfg.capital - cfg.baseline)} as the cash reserve. Limit orders start after ${cfg.atrWindow + 1} sessions of history (warm-up).`,
    };
    rep.text = formatText(rep);
    return rep;
  }

  const res = runBacktest(use, cfg);
  const nx = planNext(use, res);
  const ld = res.days[res.days.length - 1];
  const lastBar = use[use.length - 1];
  const holdDays = buyAndHold(use, cfg);
  const hold = holdDays[use.length - 1].equity;
  rep.lastClose = lastBar.close;
  rep.sessions = use.length;
  rep.account = {
    shares: ld.shares, shareValue: ld.shares * lastBar.close, cash: ld.ocr, banked: ld.banked,
    accountValue: ld.equityExBanked, total: ld.equity, health: clamp01(ld.ocr / nx.baseline), baseline: nx.baseline,
    hold, vsHold: ld.equity / hold - 1,
  };
  rep.performance = performanceOf(res.days, holdDays, cfg.capital, use[0].date, lastBar.date);
  rep.fillsOnLastSession = res.fills.filter((f) => f.date === lastBar.date && f.side !== 'init').map((f) => ({ date: f.date, side: f.side, qty: f.qty, price: f.price, income: f.income }));
  rep.recentFills = res.fills.filter((f) => f.side !== 'init').slice(-5).map((f) => ({ date: f.date, side: f.side, qty: f.qty, price: f.price, income: f.income }));
  const init = res.fills.find((f) => f.side === 'init');
  rep.opening = { date: use[0].date, shares: init.qty, price: init.price };

  const recentSplit = (data.splits || []).filter((s) => s.date >= S.startDate && s.date > (use[Math.max(0, use.length - 11)].date));
  for (const s of recentSplit) warnings.push(`${S.symbol} split ${s.text} on ${s.date}. The share counts here are on the new basis; check yours at the broker.`);

  if (!nx.plan) {
    rep.status = nx.warmupLeft > 0 ? 'warmup' : 'noPosition';
    rep.warmupLeft = nx.warmupLeft;
    rep.text = formatText(rep);
    return rep;
  }
  const p = nx.plan;
  const whole = p.whole;
  const buy = orderSide('buy', p.buyQty, p.buyLimit, whole, nx.prevClose, nx.ocr);
  const sell = orderSide('sell', p.sellQty, p.sellLimit, whole, nx.prevClose, nx.ocr);
  let incomeIfSell = null;
  if (sell.qty > 0) {
    const proceeds = sell.qty * sell.limit;
    const Hf = clamp01(nx.ocr / nx.baseline);
    const banked = cfg.incomeMode === 'banked';
    const split = banked && nx.incomeOk ? incomeSplit(Hf, proceeds, cfg) : { income: 0, kept: proceeds, share: 0 };
    let why = null;
    if (!banked) why = 'income is switched off: every sale stays in the account';
    else if (!nx.incomeOk) why = `income waits for a high: the account is more than ${(cfg.incomeHighTol * 100).toFixed(0)}% below its best`;
    else if (Hf < cfg.incomeMinHealth) why = `the cash reserve is only ${(Hf * 100).toFixed(0)}% full (income needs ${(cfg.incomeMinHealth * 100).toFixed(0)}%)`;
    incomeIfSell = { proceeds, income: split.income, kept: split.kept, share: split.share, why };
  }
  rep.tomorrow = {
    anchor: p.E, atr: nx.atr, atrPct: p.atrPct, trade: p.T, health: p.H, buyFactor: p.buyFactor, baseline: nx.baseline,
    prevClose: nx.prevClose, whole, buy, sell, incomeIfSell,
  };
  rep.text = formatText(rep);
  return rep;
}

function formatText(rep) {
  const L = [];
  const cur = rep.config;
  const head = `${rep.symbol} core plan, as of the close of ${rep.asOf}`;
  if (rep.status === 'notStarted') {
    L.push(head, '', 'Not started yet.', rep.firstAction.text);
  } else {
    const a = rep.account;
    L.push(head + ` (${price(rep.lastClose)})`, '');
    if (rep.fillsOnLastSession.length) {
      for (const f of rep.fillsOnLastSession) {
        L.push(`Last session the engine ${f.side === 'buy' ? 'bought' : 'sold'} ${qtyText(f.qty, rep.tomorrow ? rep.tomorrow.whole : false)} at ${price(f.price)}${f.income > 0 ? `, moved ${usd(f.income)} out as income` : ''}. Check your broker did the same.`);
      }
      L.push('');
    }
    if (rep.status === 'warmup') {
      L.push(`Warm-up: no orders yet. The first plan appears after ${rep.warmupLeft} more session${rep.warmupLeft === 1 ? '' : 's'}.`);
    } else if (rep.status === 'noPosition') {
      L.push('No shares are held, so there is nothing to plan.');
    } else {
      const t = rep.tomorrow;
      L.push('Tomorrow, place two day limit orders:');
      L.push(t.buy.qty > 0 ? `  BUY  ${qtyText(t.buy.qty, t.whole)} sh, limit ${price(t.buy.limit)} (about ${usd(t.buy.usd)})${t.buy.fillsAtOpen ? ' fills at the open: the price is already at or below it' : ''}` : `  BUY  none (${t.buy.reason})`);
      L.push(t.sell.qty > 0 ? `  SELL ${qtyText(t.sell.qty, t.whole)} sh, limit ${price(t.sell.limit)} (about ${usd(t.sell.usd)})${t.sell.fillsAtOpen ? ' fills at the open: the price is already at or above it' : ''}` : `  SELL none (${t.sell.reason})`);
      if (t.incomeIfSell) {
        const i = t.incomeIfSell;
        L.push(i.income > 0 ? `  If the sell fills, move about ${usd(i.income)} out of the account as income (${(i.share * 100).toFixed(0)}% of the sale).` : `  If the sell fills, keep all of it in the account${i.why ? ` (${i.why})` : ''}.`);
      }
      L.push(`  Anchor ${price(t.anchor)}, ATR ${price(t.atr)} (${(t.atrPct * 100).toFixed(1)}% of price), reserve health ${(t.health * 100).toFixed(0)}%.`);
    }
    L.push('');
    L.push(`Account: ${qtyText(a.shares, cur.rounding === 'whole')} sh (${usd(a.shareValue)}) + cash ${usd(a.cash)} = ${usd(a.accountValue)}; income taken out ${usd(a.banked)}; total ${usd(a.total)}.`);
    const p = rep.performance;
    const sg = (x, d) => (x >= 0 ? '+' : '-') + Math.abs(x * 100).toFixed(d === undefined ? 1 : d) + '%';
    L.push(`Since ${rep.opening.date}: ${sg(p.returnPct)} (${usd(p.capital)} became ${usd(p.total)})${p.cagr !== null ? `, ${sg(p.cagr)} a year` : ''}. Worst fall ${sg(p.maxDrawdown)}${p.lastSessionPct !== null ? `. Last session ${sg(p.lastSessionPct, 2)}` : ''}.`);
    L.push(`Buy and hold over the same days: ${sg(p.holdReturnPct)} (${usd(a.hold)}), worst fall ${sg(p.holdMaxDrawdown)}. The plan is ${sg(a.vsHold)} against holding.`);
  }
  if (rep.warnings.length) { L.push(''); for (const w of rep.warnings) L.push('! ' + w); }
  L.push('', rep.disclaimer);
  return L.join('\n');
}

// One line for a notification title or a small widget.
function formatShort(rep) {
  if (rep.status === 'notStarted') return `${rep.symbol}: not started`;
  if (rep.status === 'warmup') return `${rep.symbol}: warm-up, ${rep.warmupLeft} more session${rep.warmupLeft === 1 ? '' : 's'}`;
  if (rep.status === 'noPosition') return `${rep.symbol}: no position`;
  const t = rep.tomorrow;
  const b = t.buy.qty > 0 ? `BUY ${qtyText(t.buy.qty, t.whole)} @ ${price(t.buy.limit)}` : 'no buy';
  const s = t.sell.qty > 0 ? `SELL ${qtyText(t.sell.qty, t.whole)} @ ${price(t.sell.limit)}` : 'no sell';
  return `${rep.symbol}: ${b} | ${s}`;
}

// The whole job given raw Yahoo JSON: parse, evaluate. Throws a readable Error on bad data or settings.
function run(yahooJson, settingsInput, opts) {
  const S = normalizeSettings(settingsInput);
  const data = parseYahooChart(yahooJson, opts);
  return evaluate(data, S, opts);
}

module.exports = {
  DISCLAIMER, normalizeSettings, validDate, yahooUrl, parseYahooChart, applySplits, evaluate, formatText, formatShort, run,
};
