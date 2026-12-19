'use strict';
// Independent NYSE trading-calendar generator from rules (no data lookups).
// Rules implemented: New Year's Day (Sat => no Friday closure), MLK (3rd Mon Jan, since 1998), Presidents (3rd Mon Feb),
// Good Friday, Memorial (last Mon May), Juneteenth (from 2022; Sat->Fri, Sun->Mon), Independence Day (Sat->Fri, Sun->Mon),
// Labor (1st Mon Sep), Thanksgiving (4th Thu Nov), Christmas (Sat->Fri, Sun->Mon).
// Ad hoc closures encoded from public knowledge: 2012-10-29 and 2012-10-30 (Hurricane Sandy), 2018-12-05 (Bush Sr. mourning), 2025-01-09 (Carter mourning).
// Anything after the author's knowledge cutoff cannot be encoded: unknown ad hoc closures would appear as "data has bar on a day the calendar says closed" or vice versa.
function pad(n) { return String(n).padStart(2, '0'); }
function iso(y, m, d) { return `${y}-${pad(m)}-${pad(d)}`; }
function dow(y, m, d) { return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); } // 0=Sun
function nthWeekday(y, m, wd, n) { // nth (1-based) weekday wd of month
  let count = 0;
  for (let d = 1; d <= 31; d++) { const dt = new Date(Date.UTC(y, m - 1, d)); if (dt.getUTCMonth() !== m - 1) break; if (dt.getUTCDay() === wd && ++count === n) return d; }
  return null;
}
function lastWeekday(y, m, wd) {
  for (let d = 31; d >= 1; d--) { const dt = new Date(Date.UTC(y, m - 1, d)); if (dt.getUTCMonth() === m - 1 && dt.getUTCDay() === wd) return d; }
}
function easter(y) { // anonymous Gregorian
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25),
    g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4,
    l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451),
    month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return [month, day];
}
function addDays(y, m, d, k) { const dt = new Date(Date.UTC(y, m - 1, d + k)); return [dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate()]; }
function observed(y, m, d) { // Sat->Fri, Sun->Mon
  const w = dow(y, m, d);
  if (w === 6) return addDays(y, m, d, -1);
  if (w === 0) return addDays(y, m, d, 1);
  return [y, m, d];
}
function holidays(y) {
  const H = {};
  // New Year's Day: Sunday -> Monday; Saturday -> NOT observed on Friday
  { const w = dow(y, 1, 1); if (w === 0) H[iso(y, 1, 2)] = "New Year's (obs)"; else if (w !== 6) H[iso(y, 1, 1)] = "New Year's"; }
  H[iso(y, 1, nthWeekday(y, 1, 1, 3))] = 'MLK';
  H[iso(y, 2, nthWeekday(y, 2, 1, 3))] = 'Presidents';
  { const [em, ed] = easter(y); const [gy, gm, gd] = addDays(y, em, ed, -2); H[iso(gy, gm, gd)] = 'Good Friday'; }
  H[iso(y, 5, lastWeekday(y, 5, 1))] = 'Memorial';
  if (y >= 2022) { const [a, b, c] = observed(y, 6, 19); H[iso(a, b, c)] = 'Juneteenth'; }
  { const [a, b, c] = observed(y, 7, 4); H[iso(a, b, c)] = 'Independence'; }
  H[iso(y, 9, nthWeekday(y, 9, 1, 1))] = 'Labor';
  H[iso(y, 11, nthWeekday(y, 11, 4, 4))] = 'Thanksgiving';
  { const [a, b, c] = observed(y, 12, 25); H[iso(a, b, c)] = 'Christmas'; }
  return H;
}
const ADHOC = { '2012-10-29': 'Sandy', '2012-10-30': 'Sandy', '2018-12-05': 'Bush mourning', '2025-01-09': 'Carter mourning' };
function tradingDays(startIso, endIso) {
  const out = [];
  const hol = {};
  for (let y = +startIso.slice(0, 4); y <= +endIso.slice(0, 4); y++) Object.assign(hol, holidays(y));
  let [y, m, d] = startIso.split('-').map(Number);
  for (;;) {
    const s = iso(y, m, d);
    if (s > endIso) break;
    const w = dow(y, m, d);
    if (w !== 0 && w !== 6 && !hol[s] && !ADHOC[s]) out.push(s);
    [y, m, d] = addDays(y, m, d, 1);
  }
  return { days: out, holidays: hol };
}
module.exports = { tradingDays, holidays, ADHOC, dow };
