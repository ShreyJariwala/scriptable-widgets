#!/usr/bin/env node
'use strict';
// Usage:
//   node src/run.js --data data/clean/soxl_daily.csv [--symbol SOXL] [--out out/soxl] [--base '{"M":0.5}'] [--allow-errors]
//     --symbol defaults to the file name (soxx_daily.csv -> SOXX); it only labels the outputs
//   node src/run.js --synthetic [rally|crash|chop|whipsaw|lowPriced|slide]     (pipeline demo, NOT SOXL)

const fs = require('fs');
const path = require('path');
const { runBacktest, buyAndHold, staticSplit, cashBenchmark, resolveConfig } = require('./engine');
const { computeMetrics, strategyStats } = require('./metrics');
const { parseCsv, validateBars, toBars } = require('./data');
const { loadLock, verifyFile, engineVersion, describeEngine, describeVerification } = require('./lock');
const { runGrid, oneAtATime, gridSummary } = require('./sensitivity');
const { rollingWindows, rollingSummary, stressTable } = require('./rolling');
const { buildReport, usd, pct, table } = require('./report');
const { buildChartHtml } = require('./chart');
const { buildInvestHtml } = require('./invest');
const { buildMachineHtml } = require('./machine');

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
  'Price-only. SOXL distributions are ignored; prices are used as given on a split-adjusted basis. Back-adjusted prices are not the prices anyone traded, so share counts are in adjusted shares. Where the data carries a `share_scale` column (see Share basis in section 10), whole-share rounding and the 30-share switch use real shares held on each date; without it they would count adjusted shares and behave differently on years before a split.',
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

// How many adjusted shares made up one real share, by stretch, from the build log's shareScale list.
function shareBasis(log) {
  const sp = log && log.shareScale;
  if (!sp || !sp.length) return null;
  const parts = sp.map((s, i) => `${sp.slice(i).reduce((p, x) => p * x.ratio, 1)} before ${s.date}`);
  return `Prices are on today's share basis. Whole-share rounding and the 30-share rule count real shares held on each date; one real share was ${parts.join(', then ')}, then 1 adjusted share.`;
}

// Every resolved parameter of this run, with the ones that differ from the defaults marked.
function paramsSection(cfg) {
  const def = resolveConfig({});
  const rows = Object.keys(def).filter((k) => k !== 'eps').map((k) => {
    const same = JSON.stringify(cfg[k]) === JSON.stringify(def[k]);
    return [`\`${k}\``, `\`${JSON.stringify(cfg[k])}\``, same ? 'default' : `**CHANGED** (default \`${JSON.stringify(def[k])}\`)`];
  });
  return ['**Parameters this run used** (all of them, after defaults; also in `summary.json` under `config`)', '', table(['Parameter', 'Value', 'Versus default'], rows)].join('\n');
}

function dataSection(args, dataInfo, cfg) {
  const params = paramsSection(cfg);
  const engine = ['**Engine**', '', table(['Item', 'Value'], [['Code version', describeEngine(dataInfo.engine)], ['Spec', '`SPEC.md` in the same commit defines every rule the engine applies']])].join('\n');
  if (dataInfo.synthetic) return ['Synthetic series (seeded generator in `test/synth.js`). No market data was used.', '', engine, '', params].join('\n');
  const L = [];
  L.push(table(['Item', 'Value'], [
    ['Clean file', `\`${dataInfo.file}\``], ['SHA-256', `\`${dataInfo.sha256}\``],
    ['Pinned in this repository', describeVerification(dataInfo.lock).text],
    ['Rows / range', `${dataInfo.rows} / ${dataInfo.first} to ${dataInfo.last}`],
    ['Validation errors / warnings (this run)', `${dataInfo.errors} / ${dataInfo.warnings}`],
    ...(shareBasis(dataInfo.buildLog) ? [['Share basis', shareBasis(dataInfo.buildLog)]] : []),
  ]));
  const log = dataInfo.buildLog;
  if (log) {
    L.push('', '**Sources**', '', table(['Name', 'Role', 'Rows', 'Range', 'Retrieved', 'URL', 'SHA-256 (first 12)', 'Splits applied'],
      log.sources.map((s) => [s.name, s.role, String(s.rows), `${s.firstDate} to ${s.lastDate}`, s.retrievedAt || 'not recorded', s.url || 'not recorded', s.sha256.slice(0, 12), String(s.splitsApplied.length)])));
    if (log.repairs.length) L.push('', `**Repairs (${log.repairs.length})**`, '', table(['Date', 'Problem', 'Replaced with'], log.repairs.map((r) => [r.date, r.reason.join(', '), r.to])));
    if (log.oneSourceRuns && log.oneSourceRuns.length) L.push('', '**Bars with only one source**', '', table(['Source', 'From', 'To', 'Bars'], log.oneSourceRuns.map((r) => [r.source, r.from, r.to, String(r.bars)])));
    if (log.caveats && log.caveats.length) L.push('', '**Caveats**', '', ...log.caveats.map((c) => `- ${c}.`));
    if (log.dataNotes && log.dataNotes.length) L.push('', '**What was checked**', '', ...log.dataNotes.map((c) => `- ${c}`));
    for (const rec of log.reconciliations) L.push('', `**Reconciliation: ${rec.source} (${rec.role}) vs ${rec.against}**`, '', '```', rec.text, '```');
  } else L.push('', 'No build log found next to the data file, so source provenance is not recorded in this report.');
  L.push('', engine, '', params);
  return L.join('\n');
}

function main(argv) {
  const args = parseArgs(argv);
  let bars, dataInfo, title, banner = null, outDir;
  const baseCfg = args.base ? JSON.parse(args.base) : {};
  // The symbol only labels the outputs (titles, legends, default output folder); it never changes a number.
  let symbol = 'SOXL';
  if (!args.synthetic && args.data && args.data !== true) {
    const m = /^([A-Za-z0-9.-]+?)_daily/.exec(path.basename(args.data));
    if (m) symbol = m[1].toUpperCase();
  }
  if (args.symbol !== undefined) {
    if (args.symbol === true || !/^[A-Za-z0-9.-]{1,10}$/.test(args.symbol)) throw new Error('--symbol must be 1-10 letters, digits, dots or hyphens, e.g. --symbol SOXX');
    symbol = args.symbol.toUpperCase();
  }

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
    if (args.lock === true) throw new Error('--lock needs a path, e.g. --lock data/inputs.lock.json');
    const lock = loadLock(args.lock);
    if (args.lock && !lock) throw new Error(`--lock ${args.lock}: no such file`);
    const ver = verifyFile(file, lock);
    if (ver.status === 'mismatch' && !args['allow-data-change']) {
      throw new Error(`${path.relative(process.cwd(), file)} is not the file that was pinned.\n  ${ver.lockFile} expects SHA-256 ${ver.expected}\n  this file is           SHA-256 ${ver.actual}\nIf it was edited by accident, restore it:  git checkout -- ${ver.key}\nIf the change is intended (new or rebuilt data), run  node tools/lock_inputs.js  and commit the new lock, or rerun with --allow-data-change to use it unpinned once.`);
    }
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
      lock: { status: ver.status, key: ver.key || null, lockFile: ver.lockFile || null, expected: ver.expected || null, actual: ver.actual },
    };
    title = `Core-position strategy on ${symbol} daily history`;
    const notes = [];
    if (val.errors.length) notes.push(`${val.errors.length} bars that fail validation are included as-is (${val.errors.map((e) => e.date).join(', ')})`);
    const log = dataInfo.buildLog;
    if (!log || log.sources.length < 2) notes.push('one data source only, so nothing is cross-checked');
    for (const r of (log && log.oneSourceRuns) || []) notes.push(`${r.bars === 1 ? r.from : `${r.from} to ${r.to}`} (${r.bars} ${r.bars === 1 ? 'bar' : 'bars'}) ${r.bars === 1 ? 'comes' : 'come'} from ${r.source} alone, with no second source`);
    for (const c of (log && log.caveats) || []) notes.push(c.replace(/\.$/, ''));
    if (!log || (!(log.caveats && log.caveats.length) && log.sources.every((s) => s.splitsApplied.length === 0))) notes.push('the vendor\'s split adjustment of older prices is unverified');
    if (bars[0].date > '2010-03-11') notes.push(`history starts ${bars[0].date}, not 2010-03-11`);
    if (ver.status === 'mismatch') notes.push(`this file differs from the pinned copy in ${ver.lockFile}, so its content is not what the repository records (run with --allow-data-change)`);
    if (ver.status === 'unlisted') notes.push(`this file is not listed in ${ver.lockFile}, so nothing in the repository pins its content`);
    if (notes.length) banner = `PROVISIONAL RESULT: ${notes.join('; ')}.`;
    outDir = path.resolve(args.out || path.join('out', symbol.toLowerCase()));
  }
  fs.mkdirSync(outDir, { recursive: true });
  dataInfo.engine = engineVersion();

  const cfg = resolveConfig(baseCfg);
  const t0 = Date.now();
  const res = runBacktest(bars, baseCfg);
  const bh = buyAndHold(bars, cfg), st = staticSplit(bars, cfg), cash = cashBenchmark(bars, cfg);
  const toSeries = (arr, f = 'equity') => arr.map((d) => ({ date: d.date, equity: d[f] }));
  const series = [
    { name: 'Strategy (incl. banked income)', m: computeMetrics(toSeries(res.days), cfg.capital) },
    { name: 'Strategy ex-banked', m: computeMetrics(toSeries(res.days, 'equityExBanked'), cfg.capital) },
    { name: `${symbol} buy & hold`, m: computeMetrics(toSeries(bh), cfg.capital) },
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
    symbol, title, banner, generatedAt: new Date().toISOString(), series, stats, stress, fillTable, oat, gridSummary: gsum,
    rollingSummary: rsum, dataSection: dataSection(args, dataInfo, cfg), caveats: CAVEATS.map((c) => c.split('SOXL').join(symbol)),
  });
  fs.writeFileSync(path.join(outDir, 'report.md'), report);

  const dataLabel = dataInfo.synthetic ? 'SYNTHETIC data, not SOXL' : `${symbol} daily, ${bars[0].date} to ${bars[bars.length - 1].date}, ${bars.length} trading days, input ${describeVerification(dataInfo.lock).tag} (sha256 ${dataInfo.sha256.slice(0, 10)})`;
  fs.writeFileSync(path.join(outDir, 'chart.html'), buildChartHtml({ symbol, title, banner, bars, res, bh, st, series, stress, generatedAt: new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC', dataLabel }));
  fs.writeFileSync(path.join(outDir, 'invest100.html'), buildInvestHtml({ symbol, title: `If you put $${cfg.capital} in on ${bars[0].date}`, banner, bars, cfg: baseCfg, generatedAt: new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC', dataLabel }));
  fs.writeFileSync(path.join(outDir, 'machine.html'), buildMachineHtml({ symbol, title: `The machine room: ${bars[0].date} to ${bars[bars.length - 1].date}`, banner, bars, cfg: baseCfg, generatedAt: new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC', dataLabel,
    facts: { from: bars[0].date, to: bars[bars.length - 1].date, gridRuns: gsum.runs, gridBeat: gsum.shareBeatingBuyAndHold, gridBest: gsum.finalEquity.max, gridWorst: gsum.finalEquity.min, rolling: rsum.filter((r) => r.windows > 0).map((r) => ({ years: r.horizon, windows: r.windows, beat: r.beatBuyHold, medianRatio: r.ratioVsBuyHold.median, holdLost: r.buyHoldLostMoney, machineLost: r.lostMoney })) } }));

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
    synthetic: !!dataInfo.synthetic, config: cfg, engine: dataInfo.engine, data: { ...dataInfo, engine: undefined, buildLog: undefined }, series: series.map((s) => ({ name: s.name, ...s.m })),
    stats, stress, gridSummary: { ...gsum, worstRun: gsum.worstRun && gsum.worstRun.cfg, bestRun: gsum.bestRun && gsum.bestRun.cfg }, rolling: rsum,
  }, null, 2));

  console.log(`${banner ? banner + '\n' : ''}wrote ${outDir}  (${bars.length} bars, ${grid.length} grid runs, ${roll.length} rolling windows, ${((Date.now() - t0) / 1000).toFixed(1)}s)`);
  return { outDir, series, stats, gsum, rsum, res };
}

if (require.main === module) {
  try { main(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exit(1); }
}

module.exports = { main, parseArgs };
