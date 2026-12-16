'use strict';
// Day-by-day reconciliation of two price sources on the same instrument.

const median = (a) => {
  if (!a.length) return NaN;
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

const FIELDS = ['open', 'high', 'low', 'close'];

// a, b: rows with { date, open, high, low, close }. Differences are |a-b| / b, in percent of b.
function reconcile(a, b, { topN = 10, shiftTol = 0.02, shiftHold = 5 } = {}) {
  const mb = new Map(b.map((r) => [r.date, r]));
  const ma = new Map(a.map((r) => [r.date, r]));
  const aligned = [];
  for (const r of a) if (mb.has(r.date)) aligned.push([r, mb.get(r.date)]);
  const onlyInA = a.filter((r) => !mb.has(r.date)).map((r) => r.date);
  const onlyInB = b.filter((r) => !ma.has(r.date)).map((r) => r.date);

  const fields = {};
  for (const f of FIELDS) {
    const diffs = aligned.map(([x, y]) => ({ date: x.date, a: x[f], b: y[f], pct: (Math.abs(x[f] - y[f]) / y[f]) * 100 }));
    const pcts = diffs.map((d) => d.pct);
    const worst = diffs.reduce((m, d) => (d.pct > m.pct ? d : m), diffs[0] || { pct: 0 });
    fields[f] = {
      n: diffs.length,
      maxPct: worst ? worst.pct : NaN,
      maxDate: worst ? worst.date : null,
      medianPct: median(pcts),
      meanPct: pcts.length ? pcts.reduce((s, x) => s + x, 0) / pcts.length : NaN,
      over0_5pct: pcts.filter((x) => x > 0.5).length,
      over1pct: pcts.filter((x) => x > 1).length,
      worst: [...diffs].sort((p, q) => q.pct - p.pct).slice(0, topN),
    };
  }

  // Level shifts in the close ratio: a sustained step means the two sources use different split
  // adjustment (or one has a bad factor), as opposed to scattered one-day disagreements.
  const ratio = aligned.map(([x, y]) => ({ date: x.date, r: x.close / y.close }));
  const shifts = [];
  for (let i = 1; i < ratio.length; i++) {
    if (Math.abs(ratio[i].r / ratio[i - 1].r - 1) <= shiftTol) continue;
    const next = ratio.slice(i, i + shiftHold);
    const holds = next.length === shiftHold && next.every((p) => Math.abs(p.r / ratio[i].r - 1) <= shiftTol);
    if (holds) shifts.push({ date: ratio[i].date, ratioBefore: ratio[i - 1].r, ratioAfter: ratio[i].r, factor: ratio[i].r / ratio[i - 1].r });
  }

  return {
    alignedDays: aligned.length,
    range: aligned.length ? { from: aligned[0][0].date, to: aligned[aligned.length - 1][0].date } : null,
    onlyInA, onlyInB,
    fields,
    scaleShifts: shifts,
  };
}

function formatReconciliation(rec, nameA = 'A', nameB = 'B') {
  const L = [];
  L.push(`Reconciliation ${nameA} vs ${nameB}: ${rec.alignedDays} aligned days` + (rec.range ? ` (${rec.range.from} to ${rec.range.to})` : ''));
  L.push(`Only in ${nameA}: ${rec.onlyInA.length}${rec.onlyInA.length ? ' e.g. ' + rec.onlyInA.slice(0, 5).join(', ') : ''}`);
  L.push(`Only in ${nameB}: ${rec.onlyInB.length}${rec.onlyInB.length ? ' e.g. ' + rec.onlyInB.slice(0, 5).join(', ') : ''}`);
  L.push('field   max%      on          median%    >0.5%  >1%');
  for (const f of FIELDS) {
    const s = rec.fields[f];
    L.push(`${f.padEnd(6)}  ${s.maxPct.toFixed(4).padStart(8)}  ${String(s.maxDate).padEnd(10)}  ${s.medianPct.toFixed(5).padStart(8)}   ${String(s.over0_5pct).padStart(5)}  ${String(s.over1pct).padStart(3)}`);
  }
  if (rec.scaleShifts.length) {
    L.push('SCALE SHIFTS (sustained step in close ratio; usually a split-adjustment disagreement):');
    for (const s of rec.scaleShifts) L.push(`  ${s.date}: ratio ${s.ratioBefore.toFixed(4)} -> ${s.ratioAfter.toFixed(4)} (x${s.factor.toFixed(4)})`);
  } else L.push('No sustained scale shifts in the close ratio.');
  return L.join('\n');
}

module.exports = { reconcile, formatReconciliation, median };
