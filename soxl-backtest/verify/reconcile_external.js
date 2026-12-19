#!/usr/bin/env node
'use strict';
// Line-by-line reconciliation of this engine against an independently written one.
//   node verify/reconcile_external.js export  --configs <CONFIGS.json> --data <clean csv> --out <dir>
//   node verify/reconcile_external.js compare --a <dir> --b <dir> [--configs <CONFIGS.json>]
// Both sides write, per config R<k>:  R<k>_days.csv  (i,date,close,shares,ocr,banked,health,equity,equityExBanked,baselineUsed)
//                                      R<k>_fills.csv (i,date,side,qty,price,limit,income)
// `compare` reports, per config and column, how many rows are bit-identical, within 1e-9 and within 1e-6 (relative to 1 + |value|),
// the first row where a column leaves 1e-9, and every fill that differs. It never decides which side is right.
const fs = require('fs');
const path = require('path');

const DAY_COLS = ['i', 'date', 'close', 'shares', 'ocr', 'banked', 'health', 'equity', 'equityExBanked', 'baselineUsed'];
const FILL_COLS = ['i', 'date', 'side', 'qty', 'price', 'limit', 'income'];
const NUMERIC_DAY = DAY_COLS.filter((c) => c !== 'date' && c !== 'i');
const NUMERIC_FILL = ['qty', 'price', 'limit', 'income'];

const cell = (v) => (v === null || v === undefined ? '' : String(v));
const toCsv = (rows, cols) => [cols.join(','), ...rows.map((r) => cols.map((c) => cell(r[c])).join(','))].join('\n') + '\n';

function exportRuns(configs, barsPath, outDir) {
  const { parseCsv, toBars } = require('../src/data');
  const { runBacktest } = require('../src/engine');
  const bars = toBars(parseCsv(fs.readFileSync(barsPath, 'utf8')).rows);
  fs.mkdirSync(outDir, { recursive: true });
  const out = {};
  for (const [k, cfg] of Object.entries(configs)) {
    const r = runBacktest(bars, cfg);
    fs.writeFileSync(path.join(outDir, `${k}_days.csv`), toCsv(r.days, DAY_COLS));
    fs.writeFileSync(path.join(outDir, `${k}_fills.csv`), toCsv(r.fills, FILL_COLS));
    out[k] = { days: r.days.length, fills: r.fills.length };
  }
  return out;
}

function readTable(file, cols) {
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/).filter((l) => l.trim() !== '');
  const head = lines[0].split(',').map((s) => s.trim());
  for (const c of cols) if (!head.includes(c)) throw new Error(`${file}: missing column ${c} (header is ${head.join(',')})`);
  return lines.slice(1).map((l) => { const p = l.split(','); const o = {}; head.forEach((h, j) => { o[h] = (p[j] === undefined ? '' : p[j]).trim(); }); return o; });
}

const rel = (a, b) => Math.abs(a - b) / (1 + Math.max(Math.abs(a), Math.abs(b)));
const num = (s) => (s === '' ? NaN : Number(s));

function compareDays(A, B) {
  const res = { rowsA: A.length, rowsB: B.length, dateMismatch: null, cols: {} };
  const n = Math.min(A.length, B.length);
  for (let i = 0; i < n; i++) if (A[i].date !== B[i].date) { res.dateMismatch = { row: i, a: A[i].date, b: B[i].date }; break; }
  for (const c of NUMERIC_DAY) {
    let exact = 0, w9 = 0, w6 = 0, maxRel = 0, first = null;
    for (let i = 0; i < n; i++) {
      const a = num(A[i][c]), b = num(B[i][c]);
      const same = A[i][c] === B[i][c] || (Number.isNaN(a) && Number.isNaN(b));
      const d = same ? 0 : rel(a, b);
      if (same || a === b) exact++;
      if (d <= 1e-9) w9++;
      if (d <= 1e-6) w6++;
      if (d > maxRel) maxRel = d;
      if (d > 1e-9 && !first) first = { row: i, date: A[i].date, a: A[i][c], b: B[i][c] };
    }
    res.cols[c] = { n, exact, within1e9: w9, within1e6: w6, maxRel, first };
  }
  return res;
}

function compareFills(A, B) {
  const res = { countA: A.length, countB: B.length, bySideA: {}, bySideB: {}, diffs: [] };
  for (const f of A) res.bySideA[f.side] = (res.bySideA[f.side] || 0) + 1;
  for (const f of B) res.bySideB[f.side] = (res.bySideB[f.side] || 0) + 1;
  const keyOf = (f) => `${f.i}|${f.side}`;
  const mapB = new Map(B.map((f) => [keyOf(f), f]));
  const seen = new Set();
  for (const a of A) {
    const b = mapB.get(keyOf(a));
    seen.add(keyOf(a));
    if (!b) { res.diffs.push({ kind: 'only in A', i: a.i, date: a.date, side: a.side, qty: a.qty, price: a.price }); continue; }
    for (const c of NUMERIC_FILL) {
      const x = num(a[c]), y = num(b[c]);
      if (Number.isNaN(x) && Number.isNaN(y)) continue;
      if (rel(x, y) > 1e-9) res.diffs.push({ kind: 'value', i: a.i, date: a.date, side: a.side, col: c, a: a[c], b: b[c] });
    }
  }
  for (const b of B) if (!seen.has(keyOf(b))) res.diffs.push({ kind: 'only in B', i: b.i, date: b.date, side: b.side, qty: b.qty, price: b.price });
  return res;
}

function compareDirs(dirA, dirB, keys) {
  const ks = keys || [...new Set(fs.readdirSync(dirA).map((f) => /^(.*)_days\.csv$/.exec(f)).filter(Boolean).map((m) => m[1]))].sort();
  const out = {};
  for (const k of ks) {
    const dA = path.join(dirA, `${k}_days.csv`), dB = path.join(dirB, `${k}_days.csv`);
    const fA = path.join(dirA, `${k}_fills.csv`), fB = path.join(dirB, `${k}_fills.csv`);
    if (![dA, dB, fA, fB].every((p) => fs.existsSync(p))) { out[k] = { missing: [dA, dB, fA, fB].filter((p) => !fs.existsSync(p)).map((p) => path.relative(process.cwd(), p)) }; continue; }
    const days = compareDays(readTable(dA, DAY_COLS), readTable(dB, DAY_COLS));
    const fills = compareFills(readTable(fA, FILL_COLS), readTable(fB, FILL_COLS));
    const dayBad = days.rowsA !== days.rowsB || days.dateMismatch || Object.values(days.cols).some((c) => c.within1e9 < c.n);
    out[k] = { days, fills, agree: !(dayBad || fills.diffs.length || fills.countA !== fills.countB) };
  }
  return out;
}

function printReport(res) {
  let allAgree = true;
  for (const [k, r] of Object.entries(res)) {
    if (r.missing) { console.log(`${k}: MISSING ${r.missing.join(', ')}`); allAgree = false; continue; }
    allAgree = allAgree && r.agree;
    console.log(`\n== ${k}: ${r.agree ? 'AGREE (every column within 1e-9, fills identical)' : 'DIFFERENT'}`);
    console.log(`   rows ${r.days.rowsA} vs ${r.days.rowsB}${r.days.dateMismatch ? `, DATES DIFFER at row ${r.days.dateMismatch.row} (${r.days.dateMismatch.a} vs ${r.days.dateMismatch.b})` : ''}; fills ${r.fills.countA} vs ${r.fills.countB} (${JSON.stringify(r.fills.bySideA)} vs ${JSON.stringify(r.fills.bySideB)})`);
    for (const [c, s] of Object.entries(r.days.cols)) {
      if (s.within1e9 === s.n && s.exact === s.n) continue;
      console.log(`   ${c.padEnd(15)} identical ${s.exact}/${s.n}, within 1e-9 ${s.within1e9}, within 1e-6 ${s.within1e6}, max rel ${s.maxRel.toExponential(2)}${s.first ? `; first off at row ${s.first.row} (${s.first.date}): ${s.first.a} vs ${s.first.b}` : ''}`);
    }
    for (const d of r.fills.diffs.slice(0, 8)) console.log(`   fill ${d.kind}: i=${d.i} ${d.date} ${d.side} ${d.col ? `${d.col} ${d.a} vs ${d.b}` : `qty ${d.qty} @ ${d.price}`}`);
    if (r.fills.diffs.length > 8) console.log(`   ... and ${r.fills.diffs.length - 8} more differing fills`);
  }
  return allAgree;
}

function arg(a, k) { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : undefined; }

if (require.main === module) {
  const a = process.argv.slice(2);
  try {
    if (a[0] === 'export') {
      const configs = JSON.parse(fs.readFileSync(arg(a, '--configs'), 'utf8')).configs;
      const r = exportRuns(configs, arg(a, '--data'), arg(a, '--out'));
      console.log(JSON.stringify(r));
    } else if (a[0] === 'compare') {
      const keys = arg(a, '--configs') ? Object.keys(JSON.parse(fs.readFileSync(arg(a, '--configs'), 'utf8')).configs) : null;
      const ok = printReport(compareDirs(arg(a, '--a'), arg(a, '--b'), keys));
      process.exitCode = ok ? 0 : 1;
    } else { console.error('usage: reconcile_external.js export|compare ...'); process.exitCode = 2; }
  } catch (e) { console.error(e.message); process.exitCode = 2; }
}

module.exports = { exportRuns, compareDirs, compareDays, compareFills, DAY_COLS, FILL_COLS };
