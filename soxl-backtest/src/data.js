'use strict';
const fs = require('fs');
const crypto = require('crypto');
const { calendarGaps } = require('./calendar');

// ---------- CSV parsing ----------

function splitCsvLine(line) {
  const out = [];
  let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) {
      if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

const num = (s) => {
  if (s === undefined || s === null) return NaN;
  const t = String(s).replace(/[$,\s]/g, '');
  if (t === '' || /^n\/?a$/i.test(t) || t === '-' || t === 'null') return NaN;
  return Number(t);
};

function toIsoDate(s) {
  const t = String(s).trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t); // Nasdaq: MM/DD/YYYY
  if (m) return `${m[3]}-${String(m[1]).padStart(2, '0')}-${String(m[2]).padStart(2, '0')}`;
  return null;
}

// Known column layouts. The header decides, not the file name.
const FORMATS = {
  nasdaq: { need: ['date', 'close/last', 'open', 'high', 'low'], map: { date: 'date', open: 'open', high: 'high', low: 'low', close: 'close/last', volume: 'volume' } },
  yahoo: { need: ['date', 'open', 'high', 'low', 'close', 'adj close'], map: { date: 'date', open: 'open', high: 'high', low: 'low', close: 'close', volume: 'volume' } },
  stooq: { need: ['date', 'open', 'high', 'low', 'close'], map: { date: 'date', open: 'open', high: 'high', low: 'low', close: 'close', volume: 'volume' } },
  alphavantage: { need: ['timestamp', 'open', 'high', 'low', 'close'], map: { date: 'timestamp', open: 'open', high: 'high', low: 'low', close: 'close', volume: 'volume' } },
};

function detectFormat(headerCells) {
  const h = headerCells.map((x) => x.toLowerCase().replace(/^﻿/, ''));
  for (const name of ['nasdaq', 'yahoo', 'alphavantage', 'stooq']) {
    if (FORMATS[name].need.every((k) => h.includes(k))) return name;
  }
  return null;
}

// Returns { format, rows, rejected } where rows are { date, open, high, low, close, volume, volumeRaw }
// sorted ascending. `rejected` lists lines that could not be parsed at all (never silently dropped).
function parseCsv(text, { format } = {}) {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim() !== '');
  if (!lines.length) throw new Error('empty CSV');
  const header = splitCsvLine(lines[0]);
  const fmtName = format || detectFormat(header);
  if (!fmtName || !FORMATS[fmtName]) throw new Error(`unrecognised CSV header: ${lines[0]}`);
  const lower = header.map((x) => x.toLowerCase());
  const col = {};
  for (const [field, name] of Object.entries(FORMATS[fmtName].map)) col[field] = lower.indexOf(name);
  const scaleCol = lower.indexOf('share_scale'); // optional, written by src/build.js: split-adjusted shares per real share that day
  const rows = [], rejected = [];
  for (let li = 1; li < lines.length; li++) {
    const cells = splitCsvLine(lines[li]);
    const date = toIsoDate(cells[col.date]);
    const row = {
      date,
      open: num(cells[col.open]), high: num(cells[col.high]), low: num(cells[col.low]), close: num(cells[col.close]),
      volume: col.volume >= 0 ? num(cells[col.volume]) : NaN,
      volumeRaw: col.volume >= 0 ? cells[col.volume] : undefined,
    };
    if (scaleCol >= 0 && cells[scaleCol] !== undefined && cells[scaleCol].trim() !== '') row.shareScale = num(cells[scaleCol]);
    if (!date || ![row.open, row.high, row.low, row.close].every(Number.isFinite) || (row.shareScale !== undefined && !(row.shareScale > 0))) {
      rejected.push({ line: li + 1, text: lines[li] });
      continue;
    }
    rows.push(row);
  }
  rows.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return { format: fmtName, rows, rejected };
}

// ---------- Validation ----------

const PLACEHOLDER_VOLUMES = new Set([9999999, 99999999, 999999999, 1234567]);

// Returns { errors, warnings }. Each item: { date, code, detail }. Errors make a bar unusable as-is.
function validateBars(rows, { calendar = true, bigMove = 0.35, rangeVsFlat = 0.02 } = {}) {
  const errors = [], warnings = [];
  const E = (date, code, detail) => errors.push({ date, code, detail });
  const W = (date, code, detail) => warnings.push({ date, code, detail });
  const seen = new Set();
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i], p = rows[i - 1];
    if (seen.has(r.date)) E(r.date, 'duplicate_date', 'date appears more than once');
    seen.add(r.date);
    if (!(r.open > 0 && r.high > 0 && r.low > 0 && r.close > 0)) E(r.date, 'non_positive_price', JSON.stringify({ o: r.open, h: r.high, l: r.low, c: r.close }));
    if (r.high < Math.max(r.open, r.close) - 1e-12) E(r.date, 'high_below_open_or_close', `high ${r.high} < max(open ${r.open}, close ${r.close})`);
    if (r.low > Math.min(r.open, r.close) + 1e-12) E(r.date, 'low_above_open_or_close', `low ${r.low} > min(open ${r.open}, close ${r.close})`);
    if (r.high < r.low) E(r.date, 'high_below_low', `high ${r.high} < low ${r.low}`);
    if (Number.isFinite(r.volume) && PLACEHOLDER_VOLUMES.has(r.volume)) W(r.date, 'placeholder_volume', `volume ${r.volume} looks like a filler value`);
    if (r.volumeRaw !== undefined && !Number.isFinite(r.volume)) W(r.date, 'volume_missing', `volume "${r.volumeRaw}"`);
    const flat = r.open === r.high && r.high === r.low && r.low === r.close;
    if (flat && (!Number.isFinite(r.volume) || r.volume === 0)) E(r.date, 'not_a_real_bar', 'open=high=low=close with no volume (carried-forward quote, not a trading day)');
    else if (flat) W(r.date, 'flat_bar', 'open=high=low=close');
    if (p) {
      const ret = r.close / p.close - 1;
      if (Math.abs(ret) > bigMove) W(r.date, 'big_move', `close-to-close ${(ret * 100).toFixed(1)}% (check for an unadjusted split before trusting it)`);
      if (r.close === p.close && (r.high - r.low) / r.close > rangeVsFlat) W(r.date, 'close_equals_prev_close', `close ${r.close} equals the prior close although the day's range is ${(100 * (r.high - r.low) / r.close).toFixed(1)}% of price`);
    }
  }
  const dates = rows.map((r) => r.date);
  for (let i = 1; i < dates.length; i++) if (dates[i] < dates[i - 1]) E(dates[i], 'out_of_order', 'dates not ascending');
  let gaps = { missing: [], extra: [] };
  if (calendar && rows.length) {
    gaps = calendarGaps([...new Set(dates)]);
    for (const d of gaps.missing) E(d, 'missing_trading_day', 'NYSE was open but no bar present');
    for (const d of gaps.extra) E(d, 'bar_on_closed_day', 'bar exists on a weekend/holiday per the NYSE calendar');
  }
  return { errors, warnings, gaps };
}

// ---------- Splits ----------
// splits: [{ date: 'YYYY-MM-DD' (first day trading at the new price), ratio: new shares per old share }]
// ratio 3 = 3-for-1 forward (prices before `date` are divided by 3); ratio 0.1 = 1-for-10 reverse (multiplied by 10).
// The table must come from the issuer / SEC filings. This function never invents one.
function applySplits(rows, splits) {
  const sorted = [...splits].sort((a, b) => (a.date < b.date ? -1 : 1));
  return rows.map((r) => {
    let f = 1;
    for (const s of sorted) if (r.date < s.date) f *= s.ratio;
    return f === 1 ? { ...r } : { ...r, open: r.open / f, high: r.high / f, low: r.low / f, close: r.close / f, adjFactor: f };
  });
}

// Close-to-close jumps whose ratio is close to a simple split ratio. Candidates only: a 3x ETF can
// really move 50% in a day, so a hit is a prompt to check primary sources, not proof of a split.
function splitCandidates(rows, { minMove = 0.3, tol = 0.03 } = {}) {
  const ratios = [2, 3, 4, 5, 6, 8, 10, 15, 20, 25, 1 / 2, 1 / 3, 1 / 4, 1 / 5, 1 / 6, 1 / 8, 1 / 10, 1 / 15, 1 / 20, 1 / 25];
  const out = [];
  for (let i = 1; i < rows.length; i++) {
    const ratio = rows[i - 1].close / rows[i].close; // >1 means price fell (forward split); <1 means rose
    if (Math.abs(rows[i].close / rows[i - 1].close - 1) < minMove) continue;
    for (const s of ratios) {
      if (Math.abs(ratio / s - 1) < tol) { out.push({ date: rows[i].date, priceRatio: ratio, nearestSplit: s >= 1 ? `${s}-for-1 forward` : `1-for-${Math.round(1 / s)} reverse`, prevClose: rows[i - 1].close, close: rows[i].close }); break; }
    }
  }
  return out;
}

// ---------- Merge ----------
// sources: [{ name, rows }] in priority order. Per date, the highest-priority source wins; the others
// are kept for reconciliation, not blended. Returns { rows, provenance } where provenance[date] = source name.
function mergeSources(sources) {
  const byDate = new Map(), prov = new Map();
  for (const s of [...sources].reverse()) {
    for (const r of s.rows) { byDate.set(r.date, r); prov.set(r.date, s.name); }
  }
  const dates = [...byDate.keys()].sort();
  return { rows: dates.map((d) => byDate.get(d)), provenance: Object.fromEntries(dates.map((d) => [d, prov.get(d)])) };
}

// ---------- Files / provenance ----------

function sha256File(path) {
  return crypto.createHash('sha256').update(fs.readFileSync(path)).digest('hex');
}

function loadCsvFile(path, opts) {
  const text = fs.readFileSync(path, 'utf8');
  const parsed = parseCsv(text, opts);
  return { ...parsed, path, sha256: sha256File(path), bytes: Buffer.byteLength(text) };
}

function toBars(rows) {
  return rows.map(({ date, open, high, low, close, shareScale }) => (shareScale === undefined ? { date, open, high, low, close } : { date, open, high, low, close, shareScale }));
}

function writeCleanCsv(path, rows) {
  const withScale = rows.some((r) => r.shareScale !== undefined);
  const head = `date,open,high,low,close,volume${withScale ? ',share_scale' : ''}\n`;
  const body = rows.map((r) => [r.date, r.open, r.high, r.low, r.close, Number.isFinite(r.volume) ? r.volume : '', ...(withScale ? [r.shareScale === undefined ? 1 : r.shareScale] : [])].join(',')).join('\n');
  fs.writeFileSync(path, head + body + '\n');
}

module.exports = {
  parseCsv, detectFormat, validateBars, applySplits, splitCandidates, mergeSources,
  loadCsvFile, sha256File, toBars, writeCleanCsv, toIsoDate, FORMATS,
};
