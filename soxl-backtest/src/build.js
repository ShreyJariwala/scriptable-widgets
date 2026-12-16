'use strict';
// Builds the clean daily dataset from raw source files and records how it was built.
//
// Config (JSON), paths relative to the config file's directory:
// {
//   "out": "clean/soxl_daily.csv",
//   "shareScale": [ { "date": "YYYY-MM-DD", "ratio": 4, "source": "evidence" } ],   // optional, see below
//   "sources": [
//     { "name": "nasdaq",  "role": "primary",    "file": "raw/nasdaq_...csv", "url": "...", "retrievedAt": "ISO time", "splits": [...] },
//     { "name": "stooq",   "role": "fill",       "file": "raw/stooq_...csv",  ... },   // supplies dates the primary lacks
//     { "name": "yahoo",   "role": "repair",     "file": "raw/yahoo_...csv",  ... },   // replaces rows the primary fails validation on
//     { "name": "av",      "role": "crosscheck", "file": "raw/av_...csv",     ... }    // reconciled only, never merged
//   ]
// }
// `shareScale` lists splits that ALL the prices already reflect (vendors quote history on today's share basis).
// It does not change any price. It adds a `share_scale` column to the clean file: the number of adjusted shares
// that made up one real share on that date (the product of the ratios dated after it), which the engine uses to
// decide whole-share rounding and the 30-share threshold in real shares. Each entry needs a `source`.
// `role` may also be a list, e.g. ["fill", "repair"], for one source that does both. The primary and a
// crosscheck source take exactly one role.
// Every source is put on one price basis by its own `splits` list: [{ "date", "ratio", "source" }], where
// `source` cites the issuer notice or SEC filing the split was verified against. A split with no `source`
// is refused: this tool never takes a split factor on faith.

const fs = require('fs');
const path = require('path');
const { loadCsvFile, validateBars, applySplits, writeCleanCsv, splitCandidates } = require('./data');
const { reconcile, formatReconciliation } = require('./reconcile');

const ROLES = ['primary', 'fill', 'repair', 'crosscheck'];

function checkSplits(name, splits) {
  for (const s of splits || []) {
    if (!s.date || !(s.ratio > 0)) throw new Error(`source ${name}: split needs a date and a positive ratio: ${JSON.stringify(s)}`);
    if (!s.source || typeof s.source !== 'string') throw new Error(`source ${name}: split ${s.date} has no "source" (issuer notice / SEC filing it was verified against). Refusing to apply an unverified split.`);
  }
}

function buildDataset(configPath) {
  const baseDir = path.dirname(path.resolve(configPath));
  const cfg = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  if (!Array.isArray(cfg.sources) || !cfg.sources.length) throw new Error('config.sources is empty');
  const shareScale = (cfg.shareScale || []).slice().sort((a, b) => (a.date < b.date ? -1 : 1));
  checkSplits('shareScale', shareScale);
  const log = { builtAt: new Date().toISOString(), config: path.basename(configPath), sources: [], repairs: [], reconciliations: [], notes: [] };

  const loaded = cfg.sources.map((s) => {
    const roles = Array.isArray(s.role) ? s.role : [s.role];
    if (!roles.length || roles.some((r) => !ROLES.includes(r)) || new Set(roles).size !== roles.length) throw new Error(`source ${s.name}: role must be one of ${ROLES.join(', ')} (or a list of them, no repeats)`);
    if (roles.includes('primary') && roles.length > 1) throw new Error(`source ${s.name}: the primary cannot also be a ${roles.filter((r) => r !== 'primary').join('/')} source`);
    if (roles.includes('crosscheck') && roles.length > 1) throw new Error(`source ${s.name}: a crosscheck source is never merged, so it cannot also be a ${roles.filter((r) => r !== 'crosscheck').join('/')} source`);
    checkSplits(s.name, s.splits);
    const file = path.resolve(baseDir, s.file);
    const parsed = loadCsvFile(file);
    const adjusted = applySplits(parsed.rows, s.splits || []);
    const entry = {
      name: s.name, role: roles.join('+'), file: s.file, url: s.url || null, retrievedAt: s.retrievedAt || null, terms: s.terms || null,
      format: parsed.format, sha256: parsed.sha256, bytes: parsed.bytes, rows: parsed.rows.length, rejectedLines: parsed.rejected.length,
      firstDate: parsed.rows[0] && parsed.rows[0].date, lastDate: parsed.rows[parsed.rows.length - 1] && parsed.rows[parsed.rows.length - 1].date,
      splitsApplied: s.splits || [],
      splitCandidatesAfterAdjusting: splitCandidates(adjusted),
    };
    log.sources.push(entry);
    return { ...s, roles, rows: adjusted, dateSet: new Set(adjusted.map((r) => r.date)), entry };
  });

  const primaries = loaded.filter((s) => s.roles.includes('primary'));
  if (primaries.length !== 1) throw new Error('exactly one source must have role "primary"');
  const primary = primaries[0];

  // 1. start from the primary
  const byDate = new Map(primary.rows.map((r) => [r.date, { ...r, _src: primary.name }]));

  // 2. repair: replace primary rows that fail row-level validation with a valid row from a repair source
  const pv = validateBars(primary.rows, { calendar: false });
  const badDates = new Set(pv.errors.map((e) => e.date));
  for (const rs of loaded.filter((s) => s.roles.includes('repair'))) {
    const alt = new Map(rs.rows.map((r) => [r.date, r]));
    for (const d of [...badDates]) {
      const r = alt.get(d);
      if (!r) continue;
      if (validateBars([r], { calendar: false }).errors.length) continue; // repair row is itself bad
      const old = byDate.get(d);
      byDate.set(d, { ...r, _src: rs.name });
      badDates.delete(d);
      log.repairs.push({ date: d, from: primary.name, to: rs.name, reason: pv.errors.filter((e) => e.date === d).map((e) => e.code), old: pick(old), new: pick(r) });
    }
  }
  // rows that could not be repaired stay in the file and will fail the final validation loudly.

  // 3. fill: dates the primary lacks (earlier history, or gaps)
  for (const fs_ of loaded.filter((s) => s.roles.includes('fill'))) {
    let added = 0;
    for (const r of fs_.rows) {
      if (!byDate.has(r.date)) { byDate.set(r.date, { ...r, _src: fs_.name }); added++; }
    }
    log.notes.push(`${fs_.name}: supplied ${added} dates the primary does not have`);
  }

  const rows = [...byDate.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
  const provenanceByDate = Object.fromEntries(rows.map((r) => [r.date, r._src]));
  const scaleOn = (d) => shareScale.reduce((f, s) => (d < s.date ? f * s.ratio : f), 1);
  const clean = rows.map(({ _src, adjFactor, volumeRaw, ...r }) => (shareScale.length ? { ...r, shareScale: scaleOn(r.date) } : r));
  log.shareScale = shareScale;

  // 4. reconcile every other source against the primary (before repairs: shows what the repairs fixed)
  for (const s of loaded) {
    if (s === primary) continue;
    const rec = reconcile(s.rows, primary.rows);
    log.reconciliations.push({ source: s.name, role: s.roles.join('+'), against: primary.name, ...stripWorst(rec), text: formatReconciliation(rec, s.name, primary.name) });
  }

  // 5. validate the merged result
  const val = validateBars(clean, { calendar: true });
  log.validation = { errors: val.errors, warnings: val.warnings, rows: clean.length, firstDate: clean[0].date, lastDate: clean[clean.length - 1].date };
  // runs of consecutive output dates that exactly one source (of all loaded, whatever its role) has a bar for
  log.oneSourceRuns = [];
  rows.forEach((r, i) => {
    const names = loaded.filter((s) => s.dateSet.has(r.date)).map((s) => s.name);
    if (names.length !== 1) return;
    const run = log.oneSourceRuns[log.oneSourceRuns.length - 1];
    if (run && run.source === names[0] && run.to === rows[i - 1].date) { run.to = r.date; run.bars++; }
    else log.oneSourceRuns.push({ source: names[0], from: r.date, to: r.date, bars: 1 });
  });
  log.caveats = Array.isArray(cfg.caveats) ? cfg.caveats.map(String) : [];   // short, shown in the page banner
  log.dataNotes = Array.isArray(cfg.notes) ? cfg.notes.map(String) : [];       // longer evidence, shown in the report
  log.provenanceCounts = {};
  for (const src of Object.values(provenanceByDate)) log.provenanceCounts[src] = (log.provenanceCounts[src] || 0) + 1;

  const outPath = path.resolve(baseDir, cfg.out || 'clean/soxl_daily.csv');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  writeCleanCsv(outPath, clean);
  log.output = { file: path.relative(baseDir, outPath), rows: clean.length, sha256: require('./data').sha256File(outPath) };
  fs.writeFileSync(outPath.replace(/\.csv$/, '.build_log.json'), JSON.stringify(log, null, 2));
  return { rows: clean, log, outPath, ok: val.errors.length === 0 };
}

const pick = (r) => r && { open: r.open, high: r.high, low: r.low, close: r.close, volume: r.volume };
const stripWorst = (rec) => ({ ...rec, fields: Object.fromEntries(Object.entries(rec.fields).map(([k, v]) => [k, { ...v, worst: v.worst.slice(0, 5) }])) });

if (require.main === module) {
  const cfgPath = process.argv[2];
  if (!cfgPath) { console.error('usage: node src/build.js data/build.json'); process.exit(1); }
  const r = buildDataset(cfgPath);
  for (const rec of r.log.reconciliations) console.log(rec.text + '\n');
  console.log(`repairs: ${r.log.repairs.length}`);
  for (const x of r.log.repairs) console.log(`  ${x.date}: ${x.reason.join(',')} -> taken from ${x.to}`);
  console.log(`rows: ${r.rows.length}  errors: ${r.log.validation.errors.length}  warnings: ${r.log.validation.warnings.length}`);
  for (const e of r.log.validation.errors.slice(0, 30)) console.log(`  ERROR ${e.date} ${e.code}: ${e.detail}`);
  console.log(`wrote ${r.outPath}`);
  process.exit(r.ok ? 0 : 2);
}

module.exports = { buildDataset };
