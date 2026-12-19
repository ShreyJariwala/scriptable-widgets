'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const LOG = process.env.CPT_RUNLOG || path.join(__dirname, '..', '..', 'deliverables', 'runs', 'runlog.jsonl');
function sha(s) { return crypto.createHash('sha256').update(s).digest('hex'); }
function logRun(entry) {
  fs.mkdirSync(path.dirname(LOG), { recursive: true });
  const rec = Object.assign({ time: new Date().toISOString(), command: process.argv.slice(1).join(' ') }, entry);
  fs.appendFileSync(LOG, JSON.stringify(rec) + '\n');
}
module.exports = { logRun, sha };
