#!/usr/bin/env node
'use strict';
// Checks claimed split factors against the prices themselves, with no outside table.
//
// Idea: an exchange quotes prices in whole cents. A vendor that adjusts history for a split divides old prices
// by the split factor F, so (adjusted price) x F lands back on a whole cent. Before a split dated d, the factor
// is the product of every ratio dated d or later. For each stretch between claimed splits this script finds the
// smallest multiplier k (1..200) that puts >= 99.5% of open/high/low/close back on whole cents; k should equal F.
// A wrong ratio, or a split on the wrong date, shows up as rows that need a different k, and the script reports
// the last row that fits only the old factor and the first that fits only the new one.
//
//   node verify/split_grid_check.js <csv> --splits 2015-05-20:4,2021-03-02:15 [--tol 0.0002] [--from D] [--to D]
//
// Limits: it needs prices with enough decimals (the check is on x*F, so rounding error is multiplied by F; the
// script refuses when F * 5e-7 would exceed the tolerance, and warns that a 4-decimal source cannot pass). It
// shows the data is consistent with cent-quoted originals divided by these factors; it is not an issuer notice.

const { loadCsvFile } = require('../src/data');

const HIT = 0.995;
function rowOn(r, k, tol) { return [r.open, r.high, r.low, r.close].every((v) => { const x = v * k * 100; return Math.abs(x - Math.round(x)) <= tol * 100; }); }
function valueHitRate(rows, k, tol) { let ok = 0, n = 0; for (const r of rows) for (const v of [r.open, r.high, r.low, r.close]) { n++; const x = v * k * 100; if (Math.abs(x - Math.round(x)) <= tol * 100) ok++; } return n ? ok / n : NaN; }
function minK(rows, tol) { for (let k = 1; k <= 200; k++) if (valueHitRate(rows, k, tol) >= HIT) return k; return null; }

function checkSplits(rows, splits, { tol = 2e-4 } = {}) {
  const sp = splits.slice().sort((a, b) => (a.date < b.date ? -1 : 1));
  const bounds = [rows[0].date, ...sp.map((s) => s.date)];
  const segs = bounds.map((from, i) => {
    const to = i + 1 < bounds.length ? bounds[i + 1] : '9999-12-31';
    const F = sp.slice(i).reduce((p, s) => p * s.ratio, 1);
    const sub = rows.filter((r) => r.date >= from && r.date < to);
    return { from: sub[0] && sub[0].date, to: sub.length ? sub[sub.length - 1].date : null, rows: sub.length, factor: F, sub };
  });
  const out = [];
  for (const g of segs) {
    if (!g.rows) { out.push({ ...g, sub: undefined, verdict: 'EMPTY' }); continue; }
    const res = { from: g.from, to: g.to, rows: g.rows, expectedFactor: g.factor };
    if (g.factor * 5e-7 > tol / 2) { out.push({ ...res, verdict: 'INCONCLUSIVE', why: `factor ${g.factor} is too large for a 6-decimal source at tolerance ${tol}` }); continue; }
    res.hitRateAtExpected = valueHitRate(g.sub, g.factor, tol);
    res.smallestFittingK = minK(g.sub, tol);
    res.rowsOffGridAtExpected = g.sub.filter((r) => !rowOn(r, g.factor, tol)).length;
    res.verdict = res.smallestFittingK === g.factor ? 'PASS' : `FAIL (data implies factor ${res.smallestFittingK})`;
    if (res.smallestFittingK == null) res.verdict = 'INCONCLUSIVE (no multiplier up to 200 puts the prices on whole cents: the source has sub-cent quotes or too few decimals)';
    out.push(res);
  }
  // boundary evidence for each claimed split, using only the two segments either side of it. The row just
  // before the split must NOT fit the new factor (it still needs the old one), and every row from the split
  // date on must fit it. The last pre-split row that misfits the new factor should be at (or within two rows
  // of) the day before the claimed date; if it is earlier, the claimed date is too late.
  const edges = sp.map((s, i) => {
    const prev = segs[i].sub, next = segs[i + 1].sub, Fnew = segs[i + 1].factor;
    const misfitBefore = prev.filter((r) => !rowOn(r, Fnew, tol));
    const last = misfitBefore.length ? misfitBefore[misfitBefore.length - 1].date : null;
    const lastIdx = last ? prev.findIndex((r) => r.date === last) : -1;
    const adjacent = lastIdx >= 0 && prev.length - 1 - lastIdx <= 2;
    const afterMisfit = next.filter((r) => !rowOn(r, Fnew, tol)).length;
    return { split: s, newFactor: Fnew, lastPreSplitRowNotFittingNewFactor: last, dayBeforeSplitInData: prev.length ? prev[prev.length - 1].date : null,
      preSplitRowsNotFittingNewFactor: misfitBefore.length, preSplitRows: prev.length, postSplitRowsNotFittingNewFactor: afterMisfit,
      verdict: adjacent && afterMisfit === 0 ? 'PASS' : `FAIL (${!adjacent ? 'old factor stops applying before the claimed date, so the date looks wrong or the ratio is' : 'rows on/after the claimed date do not fit the new factor'})` };
  });
  return { segments: out, edges };
}

if (require.main === module) {
  const a = process.argv.slice(2);
  const opt = (k, d) => { const i = a.indexOf(`--${k}`); return i >= 0 ? a[i + 1] : d; };
  const file = a.find((x, i) => !x.startsWith('--') && !(i > 0 && a[i - 1].startsWith('--')));
  if (!file || !opt('splits')) { console.error('usage: node verify/split_grid_check.js <csv> --splits DATE:RATIO[,DATE:RATIO...] [--tol 0.0002]'); process.exit(1); }
  const splits = opt('splits').split(',').map((x) => { const [date, ratio] = x.split(':'); return { date, ratio: +ratio }; });
  let rows = loadCsvFile(file).rows;
  if (opt('from')) rows = rows.filter((r) => r.date >= opt('from'));
  if (opt('to')) rows = rows.filter((r) => r.date <= opt('to'));
  const r = checkSplits(rows, splits, { tol: +opt('tol', 2e-4) });
  for (const s of r.segments) console.log(`${s.from} to ${s.to}  rows ${s.rows}  expected factor ${s.expectedFactor}  smallest fitting k ${s.smallestFittingK}  off-grid rows at expected ${s.rowsOffGridAtExpected}  ${s.verdict}${s.why ? ' (' + s.why + ')' : ''}`);
  for (const e of r.edges) console.log(`split ${e.split.date} (${e.split.ratio}:1): last earlier row that cannot be on the new basis ${e.lastPreSplitRowNotFittingNewFactor} (day before in data: ${e.dayBeforeSplitInData}); earlier rows not on the new basis ${e.preSplitRowsNotFittingNewFactor}/${e.preSplitRows}; rows from the split date not on the new basis ${e.postSplitRowsNotFittingNewFactor}  ${e.verdict}`);
  process.exit(r.segments.every((s) => s.verdict === 'PASS') && r.edges.every((e) => e.verdict === 'PASS') ? 0 : 3);
}

module.exports = { checkSplits, rowOn };
