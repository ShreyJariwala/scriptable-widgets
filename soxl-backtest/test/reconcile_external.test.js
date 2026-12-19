'use strict';
// The tool that compares this engine with an independently written one must itself notice a difference.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { exportRuns, compareDirs, compareFills } = require('../verify/reconcile_external');
const { makeSeries } = require('./synth');

const tmp = (p) => fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), p));
function setup() {
  const dir = tmp('recon-');
  const csv = path.join(dir, 'x_daily.csv');
  const bars = makeSeries({ n: 300, seed: 21 }).map((b, i) => ({ ...b, shareScale: i < 100 ? 4 : 1 }));
  fs.writeFileSync(csv, 'date,open,high,low,close,volume,share_scale\n' + bars.map((b) => [b.date, b.open, b.high, b.low, b.close, 1, b.shareScale].join(',')).join('\n') + '\n');
  const configs = { R0: {}, R1: { baselineMode: 'scaled', baseline: 70 } };
  const a = path.join(dir, 'a'), b = path.join(dir, 'b');
  exportRuns(configs, csv, a); exportRuns(configs, csv, b);
  return { dir, a, b };
}

test('identical exports agree; the report names the first row and column that leave tolerance', () => {
  const { a, b } = setup();
  const same = compareDirs(a, b);
  assert.ok(Object.values(same).every((r) => r.agree));

  const f = path.join(b, 'R1_days.csv');
  const L = fs.readFileSync(f, 'utf8').split('\n');
  const c = L[150].split(','); c[3] = String(Number(c[3]) * 1.001); L[150] = c.join(',');
  fs.writeFileSync(f, L.join('\n'));
  const diff = compareDirs(a, b);
  assert.equal(diff.R0.agree, true);
  assert.equal(diff.R1.agree, false);
  assert.equal(diff.R1.days.cols.shares.first.row, 149);
  assert.equal(diff.R1.days.cols.shares.within1e9, diff.R1.days.cols.shares.n - 1);
  assert.equal(diff.R1.days.cols.ocr.within1e9, diff.R1.days.cols.ocr.n, 'other columns untouched');
});

test('a missing, extra or altered fill is reported, and a missing file is reported rather than skipped', () => {
  const { a, b } = setup();
  const f = path.join(b, 'R0_fills.csv');
  const L = fs.readFileSync(f, 'utf8').split('\n');
  const dropped = L.splice(5, 1)[0].split(',');
  fs.writeFileSync(f, L.join('\n'));
  const r = compareDirs(a, b).R0;
  assert.equal(r.agree, false);
  assert.deepEqual(r.fills.diffs.map((d) => [d.kind, d.i, d.side]), [['only in A', dropped[0], dropped[2]]]);
  const x = { i: '1', side: 'buy', date: 'd', qty: '1', price: '2', limit: '', income: '0' };
  assert.equal(compareFills([x], [{ ...x, price: '2.0000001' }]).diffs[0].col, 'price');
  fs.unlinkSync(path.join(b, 'R1_days.csv'));
  assert.ok(compareDirs(a, b, ['R1']).R1.missing.length === 1);
});
