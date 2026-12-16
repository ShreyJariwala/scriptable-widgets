'use strict';
// Input pinning. data/inputs.lock.json lists every price file the model is allowed to read as a
// pinned input: its path, SHA-256, size, row count and date range, and where it came from.
// A run checks the file it loads against that list and records the answer, so a result can always
// be traced to the exact bytes that produced it (and those bytes are stored in this repository).
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const { sha256File } = require('./data');

const ROOT = path.resolve(__dirname, '..');
const DEFAULT_LOCK = path.join(ROOT, 'data', 'inputs.lock.json');

const toKey = (root, file) => path.relative(root, path.resolve(file)).split(path.sep).join('/');

// Returns null when the lock file does not exist. Throws when it exists but is not a lock file.
function loadLock(lockPath) {
  const p = path.resolve(lockPath || DEFAULT_LOCK);
  if (!fs.existsSync(p)) return null;
  let j;
  try { j = JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { throw new Error(`${p}: not valid JSON (${e.message})`); }
  if (!j || j.format !== 1 || !j.files || typeof j.files !== 'object') throw new Error(`${p}: not an inputs lock (expected "format": 1 and a "files" object)`);
  return { path: p, root: path.dirname(path.dirname(p)), files: j.files };
}

// status: 'locked'   the bytes match a pinned entry (by path, or by hash if the file was copied elsewhere)
//         'mismatch' the path is pinned but the bytes are different
//         'unlisted' the path and the bytes are both unknown to the lock
//         'nolock'   no lock file to check against
function verifyFile(file, lock) {
  const actual = sha256File(file);
  if (!lock) return { status: 'nolock', file, actual };
  const key = toKey(lock.root, file);
  const lockFile = toKey(lock.root, lock.path);
  const entry = lock.files[key];
  if (entry) return { status: actual === entry.sha256 ? 'locked' : 'mismatch', key, actual, expected: entry.sha256, entry, lockFile };
  const byHash = Object.keys(lock.files).find((k) => lock.files[k].sha256 === actual);
  if (byHash) return { status: 'locked', key: byHash, actual, expected: actual, entry: lock.files[byHash], lockFile, copiedFrom: byHash };
  return { status: 'unlisted', key, actual, lockFile };
}

// Best effort: which commit of the engine ran, and whether src/ had uncommitted edits.
function engineVersion(root) {
  const cwd = root || ROOT;
  const git = (args) => cp.execFileSync('git', args, { cwd, stdio: ['ignore', 'pipe', 'ignore'], timeout: 5000 }).toString().trim();
  try {
    const commit = git(['rev-parse', 'HEAD']);
    const dirty = git(['status', '--porcelain', '--untracked-files=no', '--', 'src']).length > 0;
    return { commit, dirty };
  } catch (e) {
    return { commit: null, dirty: null };
  }
}

function describeEngine(e) {
  if (!e || !e.commit) return 'unknown (not a git checkout)';
  return `git ${e.commit.slice(0, 10)}${e.dirty ? ', with uncommitted edits in src/' : ''}`;
}

// One sentence a person can read, and a short tag for chart subtitles.
function describeVerification(v) {
  switch (v.status) {
    case 'locked': return { tag: 'pinned', text: `Pinned. These exact bytes are listed in \`${v.lockFile}\` as \`${v.key}\` (SHA-256 ${v.actual.slice(0, 12)}…), and that file is stored in this repository.` };
    case 'mismatch': return { tag: 'CHANGED since pinned', text: `NOT the pinned file. \`${v.lockFile}\` expects SHA-256 ${v.expected.slice(0, 12)}… for \`${v.key}\` but this run read ${v.actual.slice(0, 12)}…. The file was edited or rebuilt after it was pinned.` };
    case 'unlisted': return { tag: 'not pinned', text: `Not pinned. \`${v.key}\` is not listed in \`${v.lockFile}\`, so nothing in this repository proves what this file contained.` };
    default: return { tag: 'no lock file', text: 'No lock file found, so the input is not checked against a pinned copy.' };
  }
}

module.exports = { ROOT, DEFAULT_LOCK, toKey, loadLock, verifyFile, engineVersion, describeEngine, describeVerification };
