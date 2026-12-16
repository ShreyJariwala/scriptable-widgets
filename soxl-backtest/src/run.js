#!/usr/bin/env node
'use strict';
// Usage:
//   node src/run.js --data data/clean/soxl_daily.csv [--out out/soxl] [--base '{"M":0.5}'] [--allow-errors]
//   node src/run.js --synthetic [rally|crash|chop|whipsaw|lowPriced|slide]     (pipeline demo, NOT SOXL)

const fs = require('fs');
const path = require('path');
const { runBacktest, buyAndHold, staticSplit, cashBenchmark, resolveConfig } = require('./engine');
const { computeMetrics, strategyStats } = require('./metrics');
const { parseCsv, validateBars, toBars } = require('./data');
const { runGrid, oneAtATime, gridSummary } = require('./sensitivity');
const { rollingWindows, rollingSummary, stressTable } = require('./rolling');
const { buildReport, usd, pct, table } = require('./report');
const { buildChartHtml } = require('./chart');
const { buildInvestHtml } = require('./invest');

function parseArgs(argv) {
  const a = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const t = argv[i];
    if (t.startsWith('--')) {
      const k = t.slice(2);
      const v = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
      a[k] = v;
    } else a._.push(t);
  }
  return a;
}

const csvEscape = (v) => (v === null || v === undefined ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
function writeCsv(file, rows, cols) {
  const c = cols || Object.keys(rows[0] || {});
  fs.writeFileSync(file, [c.join(','), ...rows.map((r) => c.map((k) => csvEscape(r[k])).join(','))].join('\n') + '\n');
}

const SYNTH_BANNER = 'SYNTHETIC DATA. Random prices on real NYSE trading dates, generated only to exercise this pipeline. Nothing below describes SOXL or any real market, and none of these numbers is evidence about the strategy.';

const CAVEATS = [
  'Price-only. SOXL distributions are ignored; prices are used as given on a split-adjusted basis. Back-adjusted prices are not prices anyone could have traded, so whole-share counts and the 30-share rounding switch depend on the adjustment, not on real history.',
  'One historical path. Results show what these rules would have done on this price series, not what they will do. Rolling windows overlap heavily and are not independent observations.',
  'Daily bars cannot say which limit was touched first. The default (nearer to the open first) is a convention; the buy-first and sell-first runs bracket it.',
  'A touched limit is assumed filled in full. Real queues, partial fills, halts and the opening auction are not modelled.',
  'Slippage is applied to every fill, including fills at the limit price, so it can push a fill past its limit. That overstates cost for fills at the limit and is realistic mainly for fills at the open.',
  'Orders are static for the bar: sizes and prices are set before the open and not re-quoted after a fill.',
  'With a $50 baseline, trade size T is about $2 at typical ATR, so whole-share rounding rarely lets an order through. Whole-share runs are mostly the opening allocation held. See the grid note in section 8.',
  'The income rule has a discontinuity: 0% of proceeds below 50% health, 25% at exactly 50%. Health is compared without a float tolerance there.',
  '"Strategy" equity includes income banked outside the account at 0% interest. "Strategy ex-banked" is the account alone; compare that one with a strategy that reinvests.',
  'Stress-window bounds are the analyst\'s choice and are printed so they can be challenged.',
];

function dataSection(args, dataInfo) {
  if (dataInfo.synthetic) return 'Synthetic series (seeded generator in `test/synth.js`). No market data was used.';
  const L = [];
  L.push(table(['Item', 'Value'], [
    ['Clean file', `\`${dataInfo.file}\``], ['SHA-256', `\`${dataInfo.sha256}\``],
    ['Rows / range', `${dataInfo.rows} / ${dataInfo.first} to ${dataInfo.last}`],
    ['Validation errors / warnings (this run)', `${dataInfo.errors} / ${dataInfo.warnings}`],
  ]));
  const log = dataInfo.buildLog;
  if (log) {
    L.push('', '**Sources**', '', table(['Name', 'Role', 'Rows', 'Range', 'Retrieved', 'URL', 'SHA-256 (first 12)', 'Splits applied'],
      log.sources.map((s) => [s.name, s.role, String(s.rows), `${s.firstDate} to ${s.lastDate}`, s.retrievedAt || 'not recorded', s.url || 'not recorded', s.sha256.slice(0, 12), String(s.splitsApplied.length)])));
    if (log.repairs.length) L.push('', `**Repairs (${log.repairs.length})**`, '', table(['Date', 'Problem', 'Replaced with'], log.repairs.map((r) => [r.date, r.reason.join(', '), r.to])));
    for (const rec of log.reconciliations) L.push('', `**Reconciliation: ${rec.source} (${rec.role}) vs ${rec.against}**`, '', '```', rec.text, '```');
  } else L.push('', 'No build log found next to the data file, so source provenance is not recorded in this report.');
  return L.join('\n');
}

function main(argv) {
  const args = parseArgs(argv);
  let bars, dataInfo, title, banner = null, outDir;
  const baseCfg = args.base ? JSON.parse(args.base) : {};

  if (args.synthetic) {
    const name = typeof args.synthetic === 'string' ? args.synthetic : 'rally';
    const { SERIES } = require('../test/synth');
    if (!SERIES[name]) throw new Error(`unknown synthetic series ${name}; choose ${Object.keys(SERIES).join(', ')}`);
    bars = SERIES[name]();
    dataInfo = { synthetic: true };
    title = `PIPELINE DEMO (synthetic '${name}'): core-position strategy`;
    banner = SYNTH_BANNER;
    outDir = path.resolve(args.out || path.join('out', `synthetic-demo-${name}`));
  } else {
    if (!args.data || args.data === true) throw new Error('pass --data <clean csv> or --synthetic');
    const file = path.resolve(args.data);
    const text = fs.readFileSync(file, 'utf8');
    const parsed = parseCsv(text);
    if (parsed.rejected.length) throw new Error(`${parsed.rejected.length} unparseable lines in ${file}, e.g. line ${parsed.rejected[0].line}`);
    const val = validateBars(parsed.rows, { calendar: true });
    if (val.errors.length && !args['allow-errors']) {
      console.error(`${val.errors.length} validation errors in ${file}; fix the data (see src/build.js) or pass --allow-errors:`);
      for (const e of val.errors.slice(0, 20)) console.error(`  ${e.date} ${e.code}: ${e.detail}`);
      process.exit(2);
    }
    bars = toBars(parsed.rows);
    const logPath = file.replace(/\.csv$/, '.build_log.json');
    dataInfo = {
      file: path.relative(process.cwd(), file), sha256: require('./data').sha256File(file), rows: bars.length, first: bars[0].date, last: bars[bars.length - 1].date,
      errors: val.errors.length, warnings: val.warnings.length, buildLog: fs.existsSync(logPath) ? JSON.parse(fs.readFileSync(logPath, 'utf8')) : null,
    };
    title = 'Core-position strategy on SOXL daily history';
    const notes = [];
    if (val.errors.length) notes.push(`${val.errors.length} bars that fail validation are included as-is (${val.errors.map((e) => e.date).join(', ')})`);
    const log = dataInfo.buildLog;
    if (!log || log.sources.length < 2) notes.push('one data source only, so nothing is cross-checked');
    if (!log || log.sources.every((s) => s.splitsApplied.length === 0)) notes.push('the vendor\'s split adjustment of older prices is unverified');
    if (bars[0].date > '2010-03-11') notes.push(`history starts ${bars[0].date}, not 2010-03-11`);
    if (notes.length) banner = `PROVISIONAL RESULT: ${notes.join('; ')}.`;
    outDir = path.resolve(args.out || path.join('out', 'soxl'));
  }
  fs.mkdirSync(outDir, { recursive: true });

  const cfg = resolveConfig(baseCfg);
  const t0 = Date.now();
  const res = runBacktest(bars, baseCfg);
  const bh = buyAndHold(bars, cfg), st = staticSplit(bars, cfg), cash = cashBenchmark(bars, cfg);
  const toSeries = (arr, f = 'equity') => arr.map((d) => ({ date: d.date, equity: d[f] }));
  const series = [
    { name: 'Strategy (incl. banked income)', m: computeMetrics(toSeries(res.days), cfg.capital) },
    { name: 'Strategy ex-banked', m: computeMetrics(toSeries(res.days, 'equityExBanked'), cfg.capital) },
    { name: 'SOXL buy & hold', m: computeMetrics(toSeries(bh), cfg.capital) },
    { name: 'Static 50/50 (no trading)', m: computeMetrics(toSeries(st), cfg.capital) },
    { name: 'Cash', m: computeMetrics(toSeries(cash), cfg.capital) },
  ];
  const stats = strategyStats(res);
  const stress = stressTable(bars, res);

  // fill order x slippage
  const fillRows = [];
  for (const fillOrder of ['nearest', 'buyFirst', 'sellFirst']) {
    for (const slippageBps of [0, 10, 25]) {
      const r = runBacktest(bars, { ...baseCfg, fillOrder, slippageBps });
      const m = computeMetrics(toSeries(r.days), cfg.capital);
      const s = strategyStats(r);
      fillRows.push([fillOrder, `${slippageBps} bps`, usd(m.finalEquity), pct(m.cagr), pct(m.maxDrawdown.depth), String(s.buys), String(s.sells), usd(s.incomeBanked)]);
    }
  }
  const fillTable = table(['Fill order', 'Slippage', 'Final equity', 'CAGR', 'Max DD', 'Buys', 'Sells', 'Banked'], fillRows);

  const oat = oneAtATime(bars, baseCfg);
  const grid = runGrid(bars, baseCfg);
  const gsum = gridSummary(grid);
  const roll = rollingWindows(bars, baseCfg, [3, 5]);
  const rsum = rollingSummary(roll, [3, 5]);

  const report = buildReport({
    title, banner, generatedAt: new Date().toISOString(), series, stats, stress, fillTable, oat, gridSummary: gsum,
    rollingSummary: rsum, dataSection: dataSection(args, dataInfo), caveats: CAVEATS,
  });
  fs.writeFileSync(path.join(outDir, 'report.md'), report);

  const dataLabel = dataInfo.synthetic ? 'SYNTHETIC data, not SOXL' : `SOXL daily, ${bars[0].date} to ${bars[bars.length - 1].date}, ${bars.length} trading days`;
  fs.writeFileSync(path.join(outDir, 'chart.html'), buildChartHtml({ title, banner, bars, res, bh, st, series, stress, generatedAt: new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC', dataLabel }));
  fs.writeFileSync(path.join(outDir, 'invest100.html'), buildInvestHtml({ title: `If you put $${cfg.capital} in on ${bars[0].date}`, banner, bars, res, bh, stress, generatedAt: new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC', dataLabel }));

  // machine-readable outputs
  let peak = -Infinity;
  writeCsv(path.join(outDir, 'equity_curve.csv'), res.days.map((d, i) => {
    peak = Math.max(peak, d.equity);
    return { date: d.date, close: d.close, strategy: d.equity, strategy_ex_banked: d.equityExBanked, buy_hold: bh[i].equity, static_50_50: st[i].equity, shares: d.shares, ocr: d.ocr, banked: d.banked, health: d.health, drawdown: d.equity / peak - 1 };
  }));
  writeCsv(path.join(outDir, 'fills.csv'), res.fills, ['i', 'date', 'side', 'qty', 'price', 'limit', 'income']);
  writeCsv(path.join(outDir, 'sensitivity_grid.csv'), grid.map((r) => ({ ...r.cfg, ...Object.fromEntries(Object.entries(r).filter(([k]) => k !== 'cfg')) })));
  writeCsv(path.join(outDir, 'sensitivity_one_at_a_time.csv'), oat);
  writeCsv(path.join(outDir, 'rolling_windows.csv'), roll, ['horizon', 'start', 'end', 'strategy', 'buyHold', 'staticSplit', 'strategyExBanked', 'ddStrategy', 'ddBuyHold', 'ddStatic', 'minHealth', 'banked']);
  fs.writeFileSync(path.join(outDir, 'summary.json'), JSON.stringify({
    synthetic: !!dataInfo.synthetic, config: cfg, data: { ...dataInfo, buildLog: undefined }, series: series.map((s) => ({ name: s.name, ...s.m })),
    stats, stress, gridSummary: { ...gsum, worstRun: gsum.worstRun && gsum.worstRun.cfg, bestRun: gsum.bestRun && gsum.bestRun.cfg }, rolling: rsum,
  }, null, 2));

  console.log(`${banner ? banner + '\n' : ''}wrote ${outDir}  (${bars.length} bars, ${grid.length} grid runs, ${roll.length} rolling windows, ${((Date.now() - t0) / 1000).toFixed(1)}s)`);
  return { outDir, series, stats, gsum, rsum, res };
}

if (require.main === module) {
  try { main(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exit(1); }
}

module.exports = { main, parseArgs };
