'use strict';
// Input pinning: data/inputs.lock.json, the checks a run makes against it, and what it records.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');
const crypto = require('crypto');
const { loadLock, verifyFile, engineVersion, describeEngine, describeVerification, ROOT, DEFAULT_LOCK } = require('../src/lock');
const { writeLock, checkLock, defaultFiles } = require('../tools/lock_inputs');
const { parseCsv, sha256File } = require('../src/data');
const { main } = require('../src/run');
const { makeSeries } = require('./synth');

const tmp = (p) => fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), p));
const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const csvOf = (bars) => 'date,open,high,low,close,volume\n' + bars.map((b) => [b.date, b.open, b.high, b.low, b.close, b.volume || 1000].join(',')).join('\n') + '\n';

// A throwaway repository layout: <root>/data/clean/<name>.csv, with a build log and a lock.
function makeRoot(name = 'qqq_daily') {
  const root = tmp('lock-');
  fs.mkdirSync(path.join(root, 'data', 'clean'), { recursive: true });
  const csv = path.join(root, 'data', 'clean', `${name}.csv`);
  fs.writeFileSync(csv, csvOf(makeSeries({ n: 260, seed: 5 })));
  fs.writeFileSync(csv.replace(/\.csv$/, '.build_log.json'), JSON.stringify({ sources: [], repairs: [], reconciliations: [], output: { file: `clean/${name}.csv`, sha256: sha256File(csv) } }));
  const lockPath = path.join(root, 'data', 'inputs.lock.json');
  const w = writeLock(root, lockPath, null);
  assert.deepEqual(w.problems, []);
  fs.writeFileSync(lockPath, w.text);
  return { root, csv, lockPath, key: `data/clean/${name}.csv` };
}

test('verifyFile: pinned bytes are "locked", edited bytes are "mismatch", unknown files are "unlisted", no lock file is "nolock"', () => {
  const { root, csv, lockPath, key } = makeRoot();
  const lock = loadLock(lockPath);
  assert.equal(lock.root, root);
  const ok = verifyFile(csv, lock);
  assert.equal(ok.status, 'locked'); assert.equal(ok.key, key);

  // the same bytes under another name are still the pinned data
  const copy = path.join(root, 'copy.csv');
  fs.copyFileSync(csv, copy);
  const c = verifyFile(copy, lock);
  assert.equal(c.status, 'locked'); assert.equal(c.copiedFrom, key);

  // one changed byte
  const other = path.join(root, 'other.csv');
  fs.writeFileSync(other, fs.readFileSync(csv, 'utf8').replace(/\n(\d{4}-\d\d-\d\d),([\d.]+),/, '\n$1,9$2,'));
  assert.equal(verifyFile(other, lock).status, 'unlisted');
  const original = fs.readFileSync(csv);
  fs.writeFileSync(csv, fs.readFileSync(other));
  const bad = verifyFile(csv, lock);
  assert.equal(bad.status, 'mismatch');
  assert.notEqual(bad.actual, bad.expected);
  assert.match(describeVerification(bad).text, /NOT the pinned file/);
  fs.writeFileSync(csv, original);
  assert.equal(verifyFile(csv, lock).status, 'locked', 'restoring the bytes restores the pin');

  assert.equal(verifyFile(csv, null).status, 'nolock');
  assert.equal(loadLock(path.join(root, 'nope.json')), null);
  fs.writeFileSync(path.join(root, 'bad.json'), '{"files":{}}');
  assert.throws(() => loadLock(path.join(root, 'bad.json')), /not an inputs lock/);
});

test('lock_inputs: writes a deterministic lock, flags what changed, refuses a file that disagrees with its own record', () => {
  const { root, csv, lockPath, key } = makeRoot();
  const first = fs.readFileSync(lockPath, 'utf8');
  const j = JSON.parse(first);
  assert.deepEqual(Object.keys(j.files), [key]);
  const e = j.files[key];
  assert.equal(e.sha256, sha(fs.readFileSync(csv)));
  assert.equal(e.bytes, fs.statSync(csv).size);
  assert.equal(e.rows, 260); assert.equal(e.kind, 'clean');
  assert.ok(!/generatedAt|\d{4}-\d\d-\d\dT\d\d:/.test(first), 'no timestamps, so rewriting the lock changes nothing');
  assert.equal(writeLock(root, lockPath, null).text, first, 'same files give the same lock');

  assert.deepEqual(checkLock(root, lockPath).map((r) => r.state), ['ok']);
  const orig = fs.readFileSync(csv);
  fs.appendFileSync(csv, '2099-01-01,1,1,1,1,1\n');
  assert.deepEqual(checkLock(root, lockPath).map((r) => r.state), ['changed']);
  // the build log still names the old bytes: pinning the edited file is refused until it is rebuilt
  const w = writeLock(root, lockPath, null);
  assert.equal(w.problems.length, 1);
  assert.match(w.problems[0], /build_log\.json says/);
  fs.writeFileSync(csv, orig);

  // a new data file that is not pinned yet is reported, and a deleted one too
  const extra = path.join(root, 'data', 'clean', 'spy_daily.csv');
  fs.writeFileSync(extra, csvOf(makeSeries({ n: 100, seed: 6 })));
  assert.deepEqual(checkLock(root, lockPath).map((r) => `${r.state} ${r.key}`).sort(), [`ok ${key}`, 'unlisted data/clean/spy_daily.csv']);
  fs.unlinkSync(csv);
  assert.deepEqual(checkLock(root, lockPath).map((r) => r.state).sort(), ['missing', 'unlisted']);
});

test('the sidecar records (.meta.json, .convert.json, .build_log.json) are not themselves pinned as inputs', () => {
  const files = defaultFiles(ROOT);
  assert.ok(files.length >= 12);
  for (const f of files) assert.ok(!/\.(meta|convert|build_log)\.json$/.test(f), f);
});

// ---- the lock that is committed with the data ----

const lock = loadLock(DEFAULT_LOCK);

test('the committed lock lists the Yahoo originals, the CSVs converted from them and the clean CSVs for every fund', () => {
  assert.ok(lock, 'data/inputs.lock.json exists');
  for (const f of ['soxl', 'soxx', 'qqq', 'tqqq']) {
    const keys = Object.keys(lock.files).filter((k) => k.includes(`_${f}_`) || k === `data/clean/${f}_daily.csv`);
    assert.deepEqual(keys.map((k) => lock.files[k].kind).sort(), ['clean', 'raw-converted', 'raw-original'], f);
  }
});

test('every pinned file is in the repository and is byte for byte what the lock says', () => {
  for (const [key, e] of Object.entries(lock.files)) {
    const file = path.join(ROOT, key);
    assert.ok(fs.existsSync(file), `${key} is listed but missing`);
    assert.equal(sha256File(file), e.sha256, `${key} bytes differ from the lock`);
    assert.equal(fs.statSync(file).size, e.bytes, `${key} size`);
    if (/\.csv$/.test(key)) {
      const rows = parseCsv(fs.readFileSync(file, 'utf8')).rows;
      assert.equal(rows.length, e.rows, `${key} rows`);
      assert.equal(rows[0].date, e.first, `${key} first date`);
      assert.equal(rows[rows.length - 1].date, e.last, `${key} last date`);
    }
  }
  assert.deepEqual(checkLock(ROOT, DEFAULT_LOCK).filter((r) => r.state !== 'ok'), [], 'no unlisted, missing or changed data file');
});

test('the chain is unbroken: Yahoo JSON -> converted CSV -> clean CSV, each hash named by the next step\'s record', () => {
  const entries = Object.entries(lock.files);
  const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
  for (const [key, e] of entries) {
    if (e.kind === 'raw-original') {
      const m = readJson(e.origin.record);
      assert.equal(m.sha256, e.sha256, `${key}: download record`);
      assert.match(e.origin.url, /^https:\/\/query1\.finance\.yahoo\.com\//);
      assert.ok(e.origin.retrievedAt, `${key}: retrieval time recorded`);
    } else if (e.kind === 'raw-converted') {
      const src = lock.files[e.convertedFrom.file];
      assert.ok(src, `${key}: its JSON source ${e.convertedFrom.file} is pinned`);
      assert.equal(src.sha256, e.convertedFrom.sha256, `${key}: converted from the pinned JSON`);
      assert.equal(readJson(e.convertedFrom.record).outputSha256, e.sha256, `${key}: conversion record`);
    } else if (e.kind === 'clean') {
      const log = readJson(e.record);
      assert.equal(log.output.sha256, e.sha256, `${key}: build log names these bytes`);
      assert.ok(e.builtFrom.some((s) => s.name === 'yahoo'), `${key}: built from Yahoo data`);
      for (const s of e.builtFrom) {
        const pinned = lock.files[s.file];
        if (pinned) assert.equal(pinned.sha256, s.sha256, `${key}: source ${s.file} is the pinned copy`);
        else assert.equal(s.name, 'nasdaq', `${key}: only the Nasdaq download may be unpinned (${s.file})`);
      }
    }
  }
  // the one unpinned source is named, with its hash, in SOXL's entry
  const nas = lock.files['data/clean/soxl_daily.csv'].builtFrom.find((s) => s.name === 'nasdaq');
  assert.match(nas.sha256, /^[0-9a-f]{64}$/);
});

test('git can store the pinned files byte for byte: none is ignored, and data/ is exempt from line-ending conversion', () => {
  assert.match(fs.readFileSync(path.join(ROOT, '.gitattributes'), 'utf8'), /^data\/\*\* -text$/m);
  let inGit = true;
  try { cp.execFileSync('git', ['rev-parse', '--git-dir'], { cwd: ROOT, stdio: 'ignore' }); } catch (e) { inGit = false; }
  if (!inGit) return;
  for (const key of [...Object.keys(lock.files), 'data/inputs.lock.json']) {
    let ignored = true;
    try { cp.execFileSync('git', ['check-ignore', '-q', key], { cwd: ROOT, stdio: 'ignore' }); } catch (e) { ignored = false; }
    assert.equal(ignored, false, `${key} is git-ignored, so it would not reach GitHub`);
  }
  // the vendor download that is not redistributed stays local
  let nasdaqIgnored = false;
  try { cp.execFileSync('git', ['check-ignore', '-q', 'data/raw/nasdaq_soxl_10y_HistoricalData_1797394479826.csv'], { cwd: ROOT, stdio: 'ignore' }); nasdaqIgnored = true; } catch (e) { /* not ignored */ }
  assert.ok(nasdaqIgnored, 'the Nasdaq download stays out of the repository');
});

test('engineVersion names the commit and says whether src/ had uncommitted edits', () => {
  const e = engineVersion();
  if (e.commit) { assert.match(e.commit, /^[0-9a-f]{40}$/); assert.equal(typeof e.dirty, 'boolean'); }
  assert.deepEqual(engineVersion(tmp('nogit-')), { commit: null, dirty: null });
  assert.match(describeEngine({ commit: 'a'.repeat(40), dirty: true }), /^git aaaaaaaaaa, with uncommitted edits in src\/$/);
  assert.match(describeEngine({ commit: null, dirty: null }), /unknown/);
});

// ---- what a run does with it ----

function runOn({ root, csv, lockPath }, extra = []) {
  const out = path.join(root, 'out');
  const r = main(['--data', csv, '--lock', lockPath, '--out', out, ...extra]);
  return { r, out, summary: JSON.parse(fs.readFileSync(path.join(out, 'summary.json'), 'utf8')), report: fs.readFileSync(path.join(out, 'report.md'), 'utf8'), chart: fs.readFileSync(path.join(out, 'chart.html'), 'utf8') };
}

test('a run on pinned data records that it is pinned, the file hash, the engine commit and every parameter', () => {
  const t = makeRoot();
  const { summary, report, chart } = runOn(t, ['--base', '{"M":0.4,"baselineMode":"scaled"}']);
  assert.equal(summary.data.lock.status, 'locked');
  assert.equal(summary.data.lock.key, t.key);
  assert.equal(summary.data.sha256, sha(fs.readFileSync(t.csv)));
  assert.equal(summary.config.M, 0.4);
  assert.equal(summary.config.baselineMode, 'scaled');
  assert.ok('commit' in summary.engine && 'dirty' in summary.engine);
  assert.match(report, /Pinned\. These exact bytes are listed in `data\/inputs\.lock\.json`/);
  assert.match(report, /\| `M` \| `0\.4` \| \*\*CHANGED\*\* \(default `0\.5`\) \|/);
  assert.match(report, /\| `atrWindow` \| `14` \| default \|/);
  assert.match(report, /\*\*Engine\*\*/);
  assert.match(chart, /input pinned \(sha256 [0-9a-f]{10}\)/);
  assert.ok(!/PROVISIONAL RESULT:.*(pinned|differs)/.test(report));
});

test('a run refuses data that no longer matches the pin, unless told to use it', () => {
  const t = makeRoot();
  // change the last bar: nudge its close and keep high/low consistent
  const lines = fs.readFileSync(t.csv, 'utf8').trimEnd().split('\n');
  const c = lines[lines.length - 1].split(',');
  c[4] = String(Number(c[4]) * 0.999); c[2] = String(Math.max(Number(c[2]), Number(c[1]), Number(c[4])) * 1.0001); c[3] = String(Math.min(Number(c[3]), Number(c[1]), Number(c[4])) * 0.9999);
  lines[lines.length - 1] = c.join(',');
  fs.writeFileSync(t.csv, lines.join('\n') + '\n');
  assert.throws(() => runOn(t), (e) => /is not the file that was pinned/.test(e.message) && /git checkout -- data\/clean\/qqq_daily\.csv/.test(e.message) && /lock_inputs\.js/.test(e.message) && /--allow-data-change/.test(e.message));
  const { summary, report } = runOn(t, ['--allow-data-change']);
  assert.equal(summary.data.lock.status, 'mismatch');
  assert.notEqual(summary.data.lock.actual, summary.data.lock.expected);
  assert.match(report, /NOT the pinned file/);
  assert.match(report, /PROVISIONAL RESULT: .*differs from the pinned copy/);
});

test('data that is not in the lock is run, but the report and banner say nothing pins it', () => {
  const t = makeRoot();
  const stray = path.join(t.root, 'stray_daily.csv');
  fs.writeFileSync(stray, csvOf(makeSeries({ n: 260, seed: 99 })));
  const { summary, report } = runOn({ ...t, csv: stray });
  assert.equal(summary.data.lock.status, 'unlisted');
  assert.match(report, /\| Pinned in this repository \| Not pinned\./);
  assert.match(report, /PROVISIONAL RESULT: .*not listed in data\/inputs\.lock\.json/);
});

test('--lock must point at a real lock file, and a run with no lock file says so', () => {
  const t = makeRoot();
  assert.throws(() => main(['--data', t.csv, '--lock', path.join(t.root, 'nope.json'), '--out', path.join(t.root, 'o')]), /no such file/);
  assert.throws(() => main(['--data', t.csv, '--lock']), /--lock needs a path/);
});
