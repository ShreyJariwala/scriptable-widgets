#!/usr/bin/env node
'use strict';
// Run the cross-fund study (src/study.js) on clean CSVs and write results/<out>/{report.md, summary.json}.
//   node tools/compare_funds.js --out results/fund-comparison data/clean/soxl_daily.csv:SOXL data/clean/soxx_daily.csv:SOXX ...
// Every variant is always reported. Nothing here picks a winner; the report states what the numbers show.
const fs = require('fs');
const path = require('path');
const { parseCsv, validateBars, toBars } = require('../src/data');
const { studyFund, crossFund, machineVariants } = require('../src/study');
const { pct, usd, table } = require('../src/report');
const { loadLock, verifyFile, engineVersion, describeEngine } = require('../src/lock');

// Each fund file is checked against data/inputs.lock.json. A file that differs from its pinned copy is refused
// unless allowDataChange is set, and the study records the hash and pin status of every input it read.
function loadFund(spec, { lock = loadLock(), allowDataChange = false } = {}) {
  const [file, symbol] = spec.split(':');
  const ver = verifyFile(path.resolve(file), lock);
  if (ver.status === 'mismatch' && !allowDataChange) {
    throw new Error(`${file} is not the file that was pinned (${ver.lockFile} expects ${ver.expected.slice(0, 12)}…, this file is ${ver.actual.slice(0, 12)}…). Restore it with git checkout -- ${ver.key}, run node tools/lock_inputs.js if the change is intended, or pass --allow-data-change.`);
  }
  const text = fs.readFileSync(path.resolve(file), 'utf8');
  const parsed = parseCsv(text);
  if (parsed.rejected.length) throw new Error(`${file}: ${parsed.rejected.length} unparseable lines`);
  const val = validateBars(parsed.rows, { calendar: true });
  if (val.errors.length) throw new Error(`${file}: ${val.errors.length} validation errors (e.g. ${val.errors[0].date} ${val.errors[0].code})`);
  const logPath = path.resolve(file).replace(/\.csv$/, '.build_log.json');
  const log = fs.existsSync(logPath) ? JSON.parse(fs.readFileSync(logPath, 'utf8')) : null;
  return { symbol: symbol || path.basename(file, '.csv'), bars: toBars(parsed.rows), file, sha256: ver.actual, pin: ver.status, caveats: (log && log.caveats) || [], sources: log ? log.sources.map((s) => s.name) : [] };
}

const x = (v, d = 0) => (Number.isFinite(v) ? `${(v * 100).toFixed(d)}%` : 'n/a');

function buildReport(funds, byFund, cross, generatedAt, engine) {
  const out = [];
  out.push('# Cross-fund study: the machine, compounding versions of it, and plain controls');
  out.push('');
  out.push(`Generated ${generatedAt}. **Prices only** (Close, split-adjusted; no dividends), **no fees or taxes**, cash earns **0%**, one fresh $100 on each fund's first day. All data is from Yahoo alone (an aggregator): treat every number as provisional. See \`data/build_*.json\` for each fund's caveats.`);
  out.push('');
  out.push('Funds: ' + funds.map((f) => `**${f.symbol}** ${f.bars[0].date} to ${f.bars[f.bars.length - 1].date}`).join(', ') + '.');
  out.push('');
  out.push('## Inputs');
  out.push('');
  out.push('Each fund\'s clean CSV is stored in this repository and pinned by SHA-256 in `data/inputs.lock.json`. "Pinned" means the bytes read for this study are exactly the pinned ones.');
  out.push('');
  out.push(table(['Fund', 'File', 'Bars', 'SHA-256', 'Pinned'], funds.map((f) => [f.symbol, `\`${f.file}\``, String(f.bars.length), `\`${f.sha256}\``, f.pin === 'locked' ? 'yes' : f.pin === 'mismatch' ? '**NO: differs from the pinned file**' : f.pin === 'unlisted' ? '**NO: not in the lock**' : 'no lock file'])));
  out.push('');
  out.push(`Engine: ${describeEngine(engine)}. Variant settings are listed below and in \`summary.json\`.`);
  out.push('');
  out.push('## What was tested');
  out.push('');
  out.push('- **The card** (fixed $50 target in shares, up to half of each sale taken out as income) and **the card with income kept in the account**.');
  out.push('- **Compounding versions** (SPEC.md section 9): the share target stays the same *share of the account* (50%, 70% or 90%), so the position grows with the account. Three harvest settings each: none, the card\'s income rule, and the card\'s income rule only on days that start within 5% of the best total equity so far ("near a high").');
  out.push('- **Controls**: buy and hold; and 50%, 70%, 90% in the fund held without trading, or reset to that share every quarter.');
  out.push('');
  out.push('The set of variants was fixed before any result was seen, and all are shown. With this many variants and four funds, one good-looking cell proves little: read the pattern across funds.');
  out.push('');
  out.push('## Across the four funds');
  out.push('');
  out.push('"Of hold" = final value as a share of buy and hold\'s final value on the same fund. "Ahead" = number of funds where the variant ended above buy and hold. Worst fall is the deepest peak-to-trough fall of total value (income counted) on any fund.');
  out.push('');
  const rows = cross.map((c) => [c.label, c.kind === 'machine' ? '' : 'control', x(c.medianOfHold), x(c.worstOfHold), `${c.fundsAhead} of ${c.funds}`, x(c.medianDD), x(c.worstDD), c.medianSharpe.toFixed(2)]);
  out.push(table(['Variant', '', 'Median of hold', 'Worst of hold', 'Ahead', 'Median worst fall', 'Worst fall', 'Median Sharpe'], rows));
  out.push('');
  for (const f of funds) {
    const s = byFund[f.symbol];
    out.push(`## ${f.symbol}`);
    out.push('');
    out.push(`${s.first} to ${s.last}, ${s.bars} trading days. Buy and hold: $100 became **${usd(s.hold.final)}**, worst fall ${x(s.hold.maxDD, 1)} (${s.hold.ddPeak} to ${s.hold.ddTrough}), Sharpe ${s.hold.sharpe.toFixed(2)}.`);
    out.push('');
    out.push(table(['Variant', 'Final $', 'Of hold', 'Per year', 'Worst fall', 'Sharpe', 'Income taken out', 'Avg in fund', 'Beat hold, 3y windows', 'Median of hold, 3y'],
      s.rows.map((r) => [r.label, usd(r.final, 0), x(r.ofHold), x(r.cagr, 1), x(r.maxDD), r.sharpe.toFixed(2), r.banked !== undefined ? usd(r.banked, 0) : '', r.avgExposure !== undefined ? x(r.avgExposure) : '', r.rolling && r.rolling[0] ? x(r.rolling[0].beatHold) : '', r.rolling && r.rolling[0] ? x(r.rolling[0].medianRatio) : ''])));
    out.push('');
  }
  out.push('## Notes on reading this');
  out.push('');
  out.push('- A harvest setting only changes anything while the reserve is at least half the target (the card\'s income rule needs that). At 70% and 90% in the fund the reserve starts at 30% and 10% of the target, so income rarely or never fires and those rows match their no-harvest rows.');
  out.push('- Compounding versions measure the target against the account **excluding** income already taken out, so income that leaves also shrinks the target.');
  out.push('- Quarterly resets and the trap logic both depend on the path as well as the fund; neighbouring settings (yearly, monthly) can land far apart. Do not read a single cell as a finding.');
  out.push('- Everything here is in-sample on 16 years of mostly rising prices. Nothing was tested out of sample, with costs or with taxes.');
  out.push('');
  return out.join('\n');
}

if (require.main === module) {
  const a = process.argv.slice(2);
  const oi = a.indexOf('--out');
  const outDir = path.resolve(oi >= 0 ? a[oi + 1] : 'results/fund-comparison');
  const allowDataChange = a.includes('--allow-data-change');
  const specs = a.filter((v, i) => !v.startsWith('--') && !(i > 0 && a[i - 1] === '--out'));
  if (specs.length < 2) { console.error('usage: node tools/compare_funds.js [--out dir] file.csv:SYMBOL file.csv:SYMBOL ...'); process.exit(1); }
  const t0 = Date.now();
  const lock = loadLock();
  let funds;
  try { funds = specs.map((sp) => loadFund(sp, { lock, allowDataChange })); } catch (e) { console.error(e.message); process.exit(1); }
  const engine = engineVersion();
  const byFund = {};
  for (const f of funds) byFund[f.symbol] = studyFund(f.bars);
  const cross = crossFund(byFund);
  fs.mkdirSync(outDir, { recursive: true });
  const generatedAt = new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
  fs.writeFileSync(path.join(outDir, 'report.md'), buildReport(funds, byFund, cross, generatedAt, engine));
  fs.writeFileSync(path.join(outDir, 'summary.json'), JSON.stringify({ generatedAt, engine, funds: funds.map((f) => ({ symbol: f.symbol, file: f.file, sha256: f.sha256, pinned: f.pin, first: f.bars[0].date, last: f.bars[f.bars.length - 1].date, bars: f.bars.length, caveats: f.caveats })), variants: machineVariants().map((v) => ({ id: v.id, label: v.label, cfg: v.cfg })), byFund, cross }, null, 2));
  console.log(`wrote ${outDir} (${funds.length} funds, ${((Date.now() - t0) / 1000).toFixed(1)}s)`);
}

module.exports = { buildReport, loadFund };
