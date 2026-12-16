#!/usr/bin/env node
'use strict';
// Pin the price files the model reads: write (or check) data/inputs.lock.json.
//   node tools/lock_inputs.js                 (re)write the lock for every Yahoo file and clean CSV in data/
//   node tools/lock_inputs.js --check         verify the files on disk against the lock; exit 1 on any difference
//   node tools/lock_inputs.js data/clean/x_daily.csv ...   add or update just these files
// Run it after fetching or rebuilding data, look at what it says CHANGED, and commit the lock with the data.
// It refuses to pin a file whose own record (.meta.json, .convert.json, .build_log.json) names different bytes.
const fs = require('fs');
const path = require('path');
const { parseCsv, sha256File } = require('../src/data');
const { ROOT, DEFAULT_LOCK, toKey } = require('../src/lock');

const ABOUT = [
  'SHA-256 of every price file the model is allowed to read, with where each one came from.',
  'A run compares the file it loads against this list and records the answer in its report and summary.json.',
  'If a file here changes, the change shows up in git as a change to this file. Do not edit it by hand: run node tools/lock_inputs.js.',
  'Names under builtFrom that are not keys of "files" (the Nasdaq download behind SOXL) are recorded by hash only; the file itself is not stored here.',
];

const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));

function defaultFiles(root) {
  const out = [];
  const add = (dir, re) => {
    const d = path.join(root, dir);
    if (!fs.existsSync(d)) return;
    for (const f of fs.readdirSync(d).sort()) if (re.test(f) && !/\.(meta|convert|build_log)\.json$/.test(f)) out.push(`${dir}/${f}`);
  };
  add('data/clean', /_daily\.csv$/);
  add('data/raw', /^yahoo_.*_chart_.*\.json$/);
  add('data/raw', /^yahoo_.*_daily_.*\.csv$/);
  return out;
}

function kindOf(key) {
  if (/^data\/clean\/.*\.csv$/.test(key)) return 'clean';
  if (/^data\/raw\/.*\.json$/.test(key)) return 'raw-original';
  if (/^data\/raw\/.*\.csv$/.test(key)) return 'raw-converted';
  return 'other';
}

// Returns { entry, problems }. A problem means the file's own record disagrees with the bytes.
function buildEntry(root, key) {
  const file = path.join(root, key);
  const problems = [];
  const sha256 = sha256File(file);
  const entry = { kind: kindOf(key), sha256, bytes: fs.statSync(file).size };

  if (/\.csv$/.test(key)) {
    const parsed = parseCsv(fs.readFileSync(file, 'utf8'));
    if (parsed.rejected.length) problems.push(`${key}: ${parsed.rejected.length} unparseable lines`);
    const rows = parsed.rows;
    entry.rows = rows.length;
    entry.first = rows.length ? rows[0].date : null;
    entry.last = rows.length ? rows[rows.length - 1].date : null;
  }

  if (entry.kind === 'raw-original') {
    const sc = `${file}.meta.json`;
    if (fs.existsSync(sc)) {
      const m = readJson(sc);
      if (m.sha256 !== sha256) problems.push(`${key}: ${path.basename(sc)} says ${String(m.sha256).slice(0, 12)}… but the file is ${sha256.slice(0, 12)}…`);
      entry.origin = { url: m.finalUrl || m.url, retrievedAt: m.retrievedAt, httpStatus: m.httpStatus, record: toKey(root, sc) };
    } else entry.origin = { record: null, note: 'no .meta.json found for this file' };
  } else if (entry.kind === 'raw-converted') {
    const sc = `${file}.convert.json`;
    if (fs.existsSync(sc)) {
      const c = readJson(sc);
      if (c.outputSha256 !== sha256) problems.push(`${key}: ${path.basename(sc)} says ${String(c.outputSha256).slice(0, 12)}… but the file is ${sha256.slice(0, 12)}…`);
      entry.convertedFrom = { file: `${path.posix.dirname(key)}/${c.sourceFile}`, sha256: c.sourceSha256, record: toKey(root, sc) };
    } else entry.convertedFrom = { record: null, note: 'no .convert.json found for this file' };
  } else if (entry.kind === 'clean') {
    const sc = file.replace(/\.csv$/, '.build_log.json');
    if (fs.existsSync(sc)) {
      const l = readJson(sc);
      if (!l.output || l.output.sha256 !== sha256) problems.push(`${key}: ${path.basename(sc)} says ${String(l.output && l.output.sha256).slice(0, 12)}… but the file is ${sha256.slice(0, 12)}…`);
      entry.builtFrom = (l.sources || []).map((s) => ({ name: s.name, role: s.role, file: `data/${s.file}`, sha256: s.sha256 }));
      entry.record = toKey(root, sc);
    } else entry.builtFrom = [];
  }
  return { entry, problems };
}

function readLock(lockPath) {
  if (!fs.existsSync(lockPath)) return { format: 1, files: {} };
  const j = readJson(lockPath);
  if (!j || j.format !== 1 || !j.files) throw new Error(`${lockPath} is not an inputs lock`);
  return j;
}

// Compare the files on disk with the lock. Returns an array of { key, state, detail }.
function checkLock(root, lockPath) {
  const lock = readLock(lockPath);
  const out = [];
  for (const key of Object.keys(lock.files).sort()) {
    const file = path.join(root, key);
    if (!fs.existsSync(file)) { out.push({ key, state: 'missing', detail: 'listed in the lock but not on disk' }); continue; }
    const actual = sha256File(file);
    if (actual !== lock.files[key].sha256) out.push({ key, state: 'changed', detail: `lock ${lock.files[key].sha256.slice(0, 12)}… disk ${actual.slice(0, 12)}…` });
    else out.push({ key, state: 'ok', detail: actual.slice(0, 12) + '…' });
  }
  for (const key of defaultFiles(root)) if (!lock.files[key]) out.push({ key, state: 'unlisted', detail: 'on disk but not in the lock (run node tools/lock_inputs.js)' });
  return out;
}

function writeLock(root, lockPath, keys) {
  const old = readLock(lockPath);
  const files = {};
  const problems = [];
  const log = [];
  const targets = keys && keys.length ? keys : [...new Set([...defaultFiles(root), ...Object.keys(old.files).filter((k) => fs.existsSync(path.join(root, k)))])];
  // Entries that are not being rewritten stay as they were.
  if (keys && keys.length) for (const k of Object.keys(old.files)) if (!keys.includes(k)) files[k] = old.files[k];
  for (const k of Object.keys(old.files)) {
    if (fs.existsSync(path.join(root, k))) continue;
    log.push(`dropped  ${k} (file no longer exists)`);
    delete files[k];
  }
  for (const key of targets.sort()) {
    if (!fs.existsSync(path.join(root, key))) { problems.push(`${key}: no such file`); continue; }
    const { entry, problems: p } = buildEntry(root, key);
    problems.push(...p);
    const was = old.files[key];
    log.push(!was ? `added    ${key}` : was.sha256 !== entry.sha256 ? `CHANGED  ${key}  ${was.sha256.slice(0, 12)}… -> ${entry.sha256.slice(0, 12)}…` : `same     ${key}`);
    files[key] = entry;
  }
  const sorted = {};
  for (const k of Object.keys(files).sort()) sorted[k] = files[k];
  return { text: JSON.stringify({ format: 1, about: ABOUT, files: sorted }, null, 2) + '\n', problems, log };
}

function main(argv) {
  const check = argv.includes('--check');
  const keys = argv.filter((a) => !a.startsWith('--')).map((a) => toKey(ROOT, a));
  const lockPath = DEFAULT_LOCK;
  if (check) {
    const rows = checkLock(ROOT, lockPath);
    for (const r of rows) console.log(`${r.state.padEnd(8)} ${r.key}  ${r.detail}`);
    const bad = rows.filter((r) => r.state !== 'ok');
    console.log(bad.length ? `\n${bad.length} of ${rows.length} files differ from data/inputs.lock.json` : `\nall ${rows.length} pinned files match data/inputs.lock.json`);
    return bad.length ? 1 : 0;
  }
  const { text, problems, log } = writeLock(ROOT, lockPath, keys);
  for (const l of log) console.log(l);
  if (problems.length) {
    console.error('\nnot written, because a file disagrees with its own record:');
    for (const p of problems) console.error('  ' + p);
    return 1;
  }
  fs.writeFileSync(lockPath, text);
  console.log(`\nwrote ${path.relative(process.cwd(), lockPath)}`);
  return 0;
}

if (require.main === module) {
  try { process.exitCode = main(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exitCode = 1; }
}

module.exports = { ABOUT, defaultFiles, buildEntry, checkLock, writeLock, kindOf };
