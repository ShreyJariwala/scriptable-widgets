'use strict';
const { readCsv, num } = require('./csv');

// Load the strategy file: date,open,high,low,close,volume,share_scale
function loadSoxl(path) {
  const { header, rows, sha256 } = readCsv(path);
  const idx = {}; header.forEach((h, k) => idx[h.trim()] = k);
  for (const need of ['date', 'open', 'high', 'low', 'close']) if (!(need in idx)) throw new Error('missing column ' + need);
  const bars = rows.map(r => ({
    date: r[idx.date],
    open: num(r[idx.open]), high: num(r[idx.high]), low: num(r[idx.low]), close: num(r[idx.close]),
    volume: 'volume' in idx ? num(r[idx.volume]) : NaN,
    shareScale: 'share_scale' in idx ? num(r[idx.share_scale]) : 1,
  }));
  return { header, bars, sha256 };
}

function validateBars(bars) {
  const errs = [];
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b.date)) errs.push([i, 'date format']);
    for (const k of ['open', 'high', 'low', 'close']) if (!(Number.isFinite(b[k]) && b[k] > 0)) errs.push([i, k + ' not finite>0']);
    if (b.low > Math.min(b.open, b.close)) errs.push([i, 'low > min(open,close)']);
    if (b.high < Math.max(b.open, b.close)) errs.push([i, 'high < max(open,close)']);
    if (b.low > b.high) errs.push([i, 'low > high']);
    if (i > 0 && !(b.date > bars[i - 1].date)) errs.push([i, 'date not ascending']);
    if (!(Number.isFinite(b.shareScale) && b.shareScale > 0)) errs.push([i, 'shareScale']);
  }
  return errs;
}

module.exports = { loadSoxl, validateBars };
