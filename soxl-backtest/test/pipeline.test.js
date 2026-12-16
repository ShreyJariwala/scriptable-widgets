'use strict';
// End-to-end: build a dataset from three fixture "sources" (made from a synthetic truth series, in the
// Nasdaq / Stooq / Yahoo layouts, with injected defects and a split-basis mismatch), then run the
// whole backtest pipeline on the result. Fixture prices are synthetic.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { makeSeries } = require('./synth');
const { buildDataset } = require('../src/build');
const { main } = require('../src/run');

const truth = makeSeries({ seed: 99, n: 620, vol: 0.04, start: 30 });
const D = 300;                     // index where the fixture "split" happens
const splitDate = truth[D].date;

const mmddyyyy = (d) => `${d.slice(5, 7)}/${d.slice(8, 10)}/${d.slice(0, 4)}`;
const f = (x) => x.toFixed(6);

function writeFixtures(dir) {
  fs.mkdirSync(path.join(dir, 'raw'), { recursive: true });
  // primary, Nasdaq layout, last 420 bars, newest first, with three defects
  const prim = truth.slice(200).map((b) => ({ ...b, volume: 1000 }));
  const iBadHigh = 100, iFlat = 150, iPlaceholder = 180; // indices inside `prim`
  prim[iBadHigh] = { ...prim[iBadHigh], high: prim[iBadHigh].open * 0.98 };            // high below open
  prim[iFlat] = { ...prim[iFlat], open: prim[iFlat].close, high: prim[iFlat].close, low: prim[iFlat].close, volume: 'N/A' };
  prim[iPlaceholder] = { ...prim[iPlaceholder], volume: 9999999 };
  const lines = ['Date,Close/Last,Volume,Open,High,Low', ...[...prim].reverse().map((b) => `${mmddyyyy(b.date)},$${f(b.close)},${b.volume},$${f(b.open)},$${f(b.high)},$${f(b.low)}`)];
  fs.writeFileSync(path.join(dir, 'raw', 'nasdaq.csv'), lines.join('\n') + '\n');
  // fill source, Stooq layout, ALL bars, but prices before D are 3x (an older split basis)
  const k = (i) => (i < D ? 3 : 1);
  fs.writeFileSync(path.join(dir, 'raw', 'stooq.csv'), ['Date,Open,High,Low,Close,Volume', ...truth.map((b, i) => `${b.date},${f(b.open * k(i))},${f(b.high * k(i))},${f(b.low * k(i))},${f(b.close * k(i))},500`)].join('\n') + '\n');
  // repair source, Yahoo layout, ALL bars, on the right basis
  fs.writeFileSync(path.join(dir, 'raw', 'yahoo.csv'), ['Date,Open,High,Low,Close,Adj Close,Volume', ...truth.map((b) => `${b.date},${f(b.open)},${f(b.high)},${f(b.low)},${f(b.close)},${f(b.close)},700`)].join('\n') + '\n');
  return { badHighDate: prim[iBadHigh].date, flatDate: prim[iFlat].date, placeholderDate: prim[iPlaceholder].date };
}

const mkdtemp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'soxl-bt-'));
const baseConfig = (extra = {}) => ({
  out: 'clean/soxl.csv',
  sources: [
    { name: 'nasdaq-fixture', role: 'primary', file: 'raw/nasdaq.csv' },
    { name: 'stooq-fixture', role: 'fill', file: 'raw/stooq.csv', splits: [{ date: splitDate, ratio: 3, source: 'test fixture' }] },
    { name: 'yahoo-fixture', role: 'repair', file: 'raw/yahoo.csv' },
  ],
  ...extra,
});

test('build: repairs defects, fills early history, applies a verified split, reconciles, validates', () => {
  const dir = mkdtemp();
  const bad = writeFixtures(dir);
  fs.writeFileSync(path.join(dir, 'build.json'), JSON.stringify(baseConfig()));
  const r = buildDataset(path.join(dir, 'build.json'));
  assert.equal(r.rows.length, truth.length, 'all trading days present');
  assert.equal(r.log.validation.errors.length, 0, JSON.stringify(r.log.validation.errors.slice(0, 3)));
  const repaired = r.log.repairs.map((x) => x.date).sort();
  assert.deepEqual(repaired, [bad.badHighDate, bad.flatDate].sort());
  // the placeholder-volume row is a warning, not an error: it is kept and surfaced, not silently altered
  assert.ok(r.log.validation.warnings.some((w) => w.code === 'placeholder_volume' && w.date === bad.placeholderDate));
  // early history came from the fill source on the corrected basis
  assert.equal(r.log.provenanceCounts['stooq-fixture'], 200);
  for (let i = 0; i < 200; i++) assert.ok(Math.abs(r.rows[i].close - truth[i].close) < 1e-5, `bar ${i} basis`);
  // reconciliation of the fill source vs the primary over the overlap shows no scale shift once the split is applied
  const rec = r.log.reconciliations.find((x) => x.source === 'stooq-fixture');
  assert.equal(rec.scaleShifts.length, 0);
  assert.ok(rec.fields.close.maxPct < 1e-3);
  // provenance fields recorded
  const prim = r.log.sources.find((s) => s.role === 'primary');
  assert.match(prim.sha256, /^[0-9a-f]{64}$/); assert.equal(prim.rows, 420);
  // the clean file is accepted by the runner and a full report is produced
  const out = path.join(dir, 'out');
  const run = main(['--data', r.outPath, '--out', out]);
  assert.ok(fs.existsSync(path.join(out, 'report.md')));
  assert.ok(fs.existsSync(path.join(out, 'equity_curve.csv')));
  const md = fs.readFileSync(path.join(out, 'report.md'), 'utf8');
  assert.match(md, /Repairs \(2\)/); assert.match(md, /Reconciliation: stooq-fixture/);
  assert.ok(run.gsum.runs === 1944);
});

test('build: without the split, reconciliation exposes the scale shift at the split date', () => {
  const dir = mkdtemp();
  writeFixtures(dir);
  const cfg = baseConfig();
  cfg.sources[1].splits = [];
  fs.writeFileSync(path.join(dir, 'build.json'), JSON.stringify(cfg));
  const r = buildDataset(path.join(dir, 'build.json'));
  const rec = r.log.reconciliations.find((x) => x.source === 'stooq-fixture');
  assert.equal(rec.scaleShifts.length, 1);
  assert.equal(rec.scaleShifts[0].date, splitDate);
  assert.ok(Math.abs(rec.scaleShifts[0].factor - 1 / 3) < 1e-3 || Math.abs(rec.scaleShifts[0].factor - 3) < 1e-3);
  // and the merged series carries a visible jump at the splice, which validation flags for review
  assert.ok(r.log.validation.warnings.some((w) => w.code === 'big_move'));
});

test('build: a split with no source citation is refused', () => {
  const dir = mkdtemp();
  writeFixtures(dir);
  const cfg = baseConfig();
  cfg.sources[1].splits = [{ date: splitDate, ratio: 3 }];
  fs.writeFileSync(path.join(dir, 'build.json'), JSON.stringify(cfg));
  assert.throws(() => buildDataset(path.join(dir, 'build.json')), /no "source"/);
});

test('build: unrepaired errors fail the build instead of passing silently', () => {
  const dir = mkdtemp();
  const bad = writeFixtures(dir);
  const cfg = baseConfig();
  cfg.sources = cfg.sources.filter((s) => s.role !== 'repair');
  fs.writeFileSync(path.join(dir, 'build.json'), JSON.stringify(cfg));
  const r = buildDataset(path.join(dir, 'build.json'));
  assert.equal(r.ok, false);
  const codes = r.log.validation.errors.map((e) => `${e.date}:${e.code}`);
  assert.ok(codes.includes(`${bad.badHighDate}:high_below_open_or_close`));
  assert.ok(codes.includes(`${bad.flatDate}:not_a_real_bar`));
});

test('runner refuses a data file with validation errors unless told otherwise', () => {
  const dir = mkdtemp();
  fs.writeFileSync(path.join(dir, 'bad.csv'), 'date,open,high,low,close,volume\n2024-03-04,10,9,8,9.5,1\n2024-03-05,9,9.5,8.5,9,1\n');
  const realExit = process.exit;
  let code = null;
  process.exit = (c) => { code = c; throw new Error('exit'); };
  const realErr = console.error; console.error = () => {};
  try { assert.throws(() => main(['--data', path.join(dir, 'bad.csv'), '--out', path.join(dir, 'o')]), /exit/); } finally { process.exit = realExit; console.error = realErr; }
  assert.equal(code, 2);
});

test('synthetic demo carries its warning banner in the report', () => {
  const dir = mkdtemp();
  main(['--synthetic', 'chop', '--out', dir]);
  const md = fs.readFileSync(path.join(dir, 'report.md'), 'utf8');
  assert.match(md, /SYNTHETIC DATA/);
  assert.match(md, /PIPELINE DEMO/);
});

test('chart.html is self-contained, carries the banner, embeds parseable data and no external requests', () => {
  const dir = mkdtemp();
  main(['--synthetic', 'whipsaw', '--out', dir]);
  const html = fs.readFileSync(path.join(dir, 'chart.html'), 'utf8');
  assert.match(html, /SYNTHETIC DATA/);
  assert.doesNotMatch(html, /(src|href)=["']https?:/i, 'no external resources');
  const m = /window\.__DATA__=(\{.*?\});<\/script>/s.exec(html);
  assert.ok(m, 'data blob present');
  const d = JSON.parse(m[1].replace(/\\u003c/g, '<'));
  for (const k of ['dates', 'strat', 'exb', 'bh', 'st', 'pos', 'ocr', 'banked', 'health']) assert.equal(d[k].length, d.dates.length, k);
  // the stacked chart's top edge is the strategy line
  for (let i = 0; i < d.dates.length; i += 37) assert.ok(Math.abs(d.pos[i] + d.ocr[i] + d.banked[i] - d.strat[i]) < 1e-3, `stack != strategy @${i}`);
  assert.match(html, /<table>/); // the table view
});

test('invest100.html tells the day-one story from the same run, with the synthetic banner and its numbers consistent', () => {
  const dir = mkdtemp();
  const out = main(['--synthetic', 'rally', '--out', dir]);
  const html = fs.readFileSync(path.join(dir, 'invest100.html'), 'utf8');
  assert.match(html, /If you put \$100 in on/); assert.match(html, /SYNTHETIC DATA/); assert.match(html, /Day one/);
  assert.doesNotMatch(html, /(src|href)=["']https?:/i);
  const d = JSON.parse(/window\.__DATA__=(\{.*?\});window\.__BARS__/s.exec(html)[1].replace(/\\u003c/g, '<'));
  assert.equal(d.split, true); assert.equal(d.linear, true);
  const last = out.res.days[out.res.days.length - 1];
  assert.ok(Math.abs(d.strat[d.strat.length - 1] - last.equity) < 1e-3);
  assert.ok(html.includes(last.equity.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })), 'final equity printed on the page');
});

// ---- one source in two roles, single-source runs, caveats, share scale ----
const yahooBoth = (extra = {}) => ({
  out: 'clean/soxl.csv',
  sources: [
    { name: 'nasdaq-fixture', role: 'primary', file: 'raw/nasdaq.csv' },
    { name: 'yahoo-fixture', role: ['fill', 'repair'], file: 'raw/yahoo.csv' },
  ],
  ...extra,
});

test('build: one source can both fill earlier history and repair failing primary rows', () => {
  const dir = mkdtemp();
  const bad = writeFixtures(dir);
  fs.writeFileSync(path.join(dir, 'build.json'), JSON.stringify(yahooBoth({ caveats: ['aggregator only'], notes: ['checked X'] })));
  const r = buildDataset(path.join(dir, 'build.json'));
  assert.equal(r.rows.length, truth.length);
  assert.deepEqual(r.log.repairs.map((x) => x.date).sort(), [bad.badHighDate, bad.flatDate].sort());
  assert.equal(r.log.provenanceCounts['yahoo-fixture'], 200 + 2);
  assert.equal(r.log.sources[1].role, 'fill+repair');
  // dates only the fill source has form one run; nothing else is single-source
  assert.deepEqual(r.log.oneSourceRuns, [{ source: 'yahoo-fixture', from: truth[0].date, to: truth[199].date, bars: 200 }]);
  assert.deepEqual(r.log.caveats, ['aggregator only']); assert.deepEqual(r.log.dataNotes, ['checked X']);
  // the report and the run banner say so
  const out = path.join(dir, 'out');
  main(['--data', r.outPath, '--out', out]);
  const md = fs.readFileSync(path.join(out, 'report.md'), 'utf8');
  assert.match(md, /come from yahoo-fixture alone/);
  assert.match(md, /Bars with only one source/); assert.match(md, /aggregator only\./); assert.match(md, /checked X/);
});

test('build: invalid role lists are refused', () => {
  const dir = mkdtemp(); writeFixtures(dir);
  const tryCfg = (sources) => { fs.writeFileSync(path.join(dir, 'b.json'), JSON.stringify({ out: 'clean/x.csv', sources })); return () => buildDataset(path.join(dir, 'b.json')); };
  const P = { name: 'p', role: 'primary', file: 'raw/nasdaq.csv' };
  assert.throws(tryCfg([{ ...P, role: ['primary', 'fill'] }]), /primary cannot also be/);
  assert.throws(tryCfg([P, { name: 'c', role: ['crosscheck', 'repair'], file: 'raw/yahoo.csv' }]), /crosscheck source is never merged/);
  assert.throws(tryCfg([P, { name: 'y', role: ['fill', 'fill'], file: 'raw/yahoo.csv' }]), /no repeats/);
  assert.throws(tryCfg([P, { name: 'y', role: [], file: 'raw/yahoo.csv' }]), /role must be one of/);
});

test('build: shareScale writes a share_scale column (product of later ratios), needs evidence, and survives a round trip into a run', () => {
  const dir = mkdtemp(); writeFixtures(dir);
  const sp2 = truth[500].date;
  fs.writeFileSync(path.join(dir, 'build.json'), JSON.stringify(yahooBoth({ shareScale: [{ date: splitDate, ratio: 3, source: 'fixture evidence' }, { date: sp2, ratio: 2, source: 'fixture evidence' }] })));
  const r = buildDataset(path.join(dir, 'build.json'));
  const lines = fs.readFileSync(r.outPath, 'utf8').trim().split('\n');
  assert.equal(lines[0], 'date,open,high,low,close,volume,share_scale');
  const scaleOf = (d) => +lines.find((l) => l.startsWith(d + ',')).split(',')[6];
  assert.equal(scaleOf(truth[0].date), 6);            // before both splits: 3 x 2
  assert.equal(scaleOf(truth[D - 1].date), 6);
  assert.equal(scaleOf(splitDate), 2);                // from the first split date: only the later split remains
  assert.equal(scaleOf(truth[499].date), 2);
  assert.equal(scaleOf(sp2), 1);
  assert.equal(scaleOf(truth[truth.length - 1].date), 1);
  assert.deepEqual(r.log.shareScale.map((s) => s.ratio), [3, 2]);
  // prices are untouched by shareScale
  assert.ok(Math.abs(r.rows[0].close - truth[0].close) < 1e-5);
  // loading the clean file gives bars that carry shareScale, and the runner uses and reports it
  const { loadCsvFile, toBars } = require('../src/data');
  const bars = toBars(loadCsvFile(r.outPath).rows);
  assert.equal(bars[0].shareScale, 6); assert.equal(bars[bars.length - 1].shareScale, 1);
  const out = path.join(dir, 'out'); main(['--data', r.outPath, '--out', out]);
  assert.match(fs.readFileSync(path.join(out, 'report.md'), 'utf8'), /Share basis[^\n]*6 before [^\n]*2 before/);
  // evidence is required, like for splits
  fs.writeFileSync(path.join(dir, 'bad.json'), JSON.stringify(yahooBoth({ shareScale: [{ date: splitDate, ratio: 3 }] })));
  assert.throws(() => buildDataset(path.join(dir, 'bad.json')), /has no "source"/);
});
