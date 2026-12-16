'use strict';
// NYSE trading calendar, rules-based. Covers the regular holiday schedule plus the unscheduled
// closures that fall in SOXL's life (2010+). Verify against the NYSE's published holiday list
// before relying on it for anything other than a sanity check of a price file.

const pad = (n) => String(n).padStart(2, '0');
const fmt = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
const dow = (y, m, d) => new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 Sun .. 6 Sat

function nthWeekday(y, m, weekday, n) {
  const first = dow(y, m, 1);
  return 1 + ((weekday - first + 7) % 7) + (n - 1) * 7;
}
function lastWeekday(y, m, weekday) {
  const dim = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const last = dow(y, m, dim);
  return dim - ((last - weekday + 7) % 7);
}
// Anonymous Gregorian algorithm
function easter(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return { month, day };
}
function shiftDay(y, m, d, delta) {
  const t = new Date(Date.UTC(y, m - 1, d + delta));
  return fmt(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}
// Fixed-date holiday with weekend observance. Saturday -> Friday, Sunday -> Monday.
function observed(y, m, d, { satToFri = true } = {}) {
  const w = dow(y, m, d);
  if (w === 6) return satToFri ? shiftDay(y, m, d, -1) : null;
  if (w === 0) return shiftDay(y, m, d, 1);
  return fmt(y, m, d);
}

const SPECIAL_CLOSURES = new Set([
  '2012-10-29', '2012-10-30', // Hurricane Sandy
  '2018-12-05',               // National Day of Mourning (G.H.W. Bush)
  '2025-01-09',               // National Day of Mourning (J. Carter)
]);

const cache = new Map();
function holidaysOf(y) {
  if (cache.has(y)) return cache.get(y);
  const s = new Set();
  // New Year's Day: Sunday -> Monday; Saturday is NOT observed on the prior Friday (market stays open Dec 31).
  const ny = observed(y, 1, 1, { satToFri: false });
  if (ny) s.add(ny);
  s.add(fmt(y, 1, nthWeekday(y, 1, 1, 3)));  // Martin Luther King Jr. Day
  s.add(fmt(y, 2, nthWeekday(y, 2, 1, 3)));  // Washington's Birthday
  const e = easter(y);
  s.add(shiftDay(y, e.month, e.day, -2));    // Good Friday
  s.add(fmt(y, 5, lastWeekday(y, 5, 1)));    // Memorial Day
  if (y >= 2022) s.add(observed(y, 6, 19));  // Juneteenth
  s.add(observed(y, 7, 4));                  // Independence Day
  s.add(fmt(y, 9, nthWeekday(y, 9, 1, 1)));  // Labor Day
  s.add(fmt(y, 11, nthWeekday(y, 11, 4, 4))); // Thanksgiving
  s.add(observed(y, 12, 25));                // Christmas
  cache.set(y, s);
  return s;
}

function isTradingDay(dateStr) {
  const y = +dateStr.slice(0, 4), m = +dateStr.slice(5, 7), d = +dateStr.slice(8, 10);
  const w = dow(y, m, d);
  if (w === 0 || w === 6) return false;
  if (SPECIAL_CLOSURES.has(dateStr)) return false;
  return !holidaysOf(y).has(dateStr);
}

function tradingDays(from, to) {
  const out = [];
  const a = Date.UTC(+from.slice(0, 4), +from.slice(5, 7) - 1, +from.slice(8, 10));
  const b = Date.UTC(+to.slice(0, 4), +to.slice(5, 7) - 1, +to.slice(8, 10));
  for (let t = a; t <= b; t += 86400000) {
    const dt = new Date(t);
    const s = fmt(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
    if (isTradingDay(s)) out.push(s);
  }
  return out;
}

// Compare a list of dates against the calendar over the list's own span.
function calendarGaps(dates) {
  if (!dates.length) return { missing: [], extra: [] };
  const have = new Set(dates);
  const expected = tradingDays(dates[0], dates[dates.length - 1]);
  const exp = new Set(expected);
  return {
    missing: expected.filter((d) => !have.has(d)),
    extra: dates.filter((d) => !exp.has(d)),
  };
}

module.exports = { isTradingDay, tradingDays, calendarGaps, SPECIAL_CLOSURES };
