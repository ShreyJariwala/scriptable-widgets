#!/usr/bin/env node
'use strict';
// Download one URL into data/raw and write a provenance sidecar next to it.
//   node tools/fetch.js <url> <out-file> [--source <name>] [--user-agent "<string>"] [--terms "<note>"]
// The sidecar (<out-file>.meta.json) records the URL, UTC retrieval time, HTTP status, bytes, SHA-256 and
// the first line of the file, so a later report can cite exactly what was downloaded.
// SEC EDGAR requires a User-Agent that identifies you (name and contact); pass yours with --user-agent.
// Nothing here knows any site's quirks. If a site returns HTML or a JSON "Information" message instead of
// CSV (rate limit, paywall, captcha), the tool says so and keeps the response for inspection.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

async function fetchToFile(url, outFile, { source, userAgent, terms } = {}) {
  const headers = { Accept: 'text/csv,application/json,text/plain,*/*' };
  if (userAgent) headers['User-Agent'] = userAgent;
  const res = await fetch(url, { headers, redirect: 'follow' });
  const buf = Buffer.from(await res.arrayBuffer());
  fs.mkdirSync(path.dirname(path.resolve(outFile)), { recursive: true });
  fs.writeFileSync(outFile, buf);
  const text = buf.toString('utf8');
  const firstLine = text.split(/\r?\n/, 1)[0].slice(0, 200);
  const looksLikeCsv = /^\s*[\w"﻿][^<{]*,[^<{]*$/.test(firstLine) && !/^\s*[<{]/.test(text);
  const meta = {
    source: source || null, url, finalUrl: res.url, retrievedAt: new Date().toISOString(), httpStatus: res.status,
    contentType: res.headers.get('content-type'), bytes: buf.length, sha256: crypto.createHash('sha256').update(buf).digest('hex'),
    firstLine, looksLikeCsv, terms: terms || null,
  };
  fs.writeFileSync(`${outFile}.meta.json`, JSON.stringify(meta, null, 2) + '\n');
  return meta;
}

if (require.main === module) {
  const a = process.argv.slice(2);
  const pos = a.filter((x, i) => !x.startsWith('--') && !(i > 0 && a[i - 1].startsWith('--')));
  const opt = (k) => { const i = a.indexOf(`--${k}`); return i >= 0 ? a[i + 1] : undefined; };
  if (pos.length < 2) { console.error('usage: node tools/fetch.js <url> <out-file> [--source name] [--user-agent s] [--terms s]'); process.exit(1); }
  fetchToFile(pos[0], pos[1], { source: opt('source'), userAgent: opt('user-agent'), terms: opt('terms') }).then((m) => {
    console.log(JSON.stringify(m, null, 2));
    if (m.httpStatus >= 400) { console.error(`HTTP ${m.httpStatus}: response saved for inspection, not usable as data`); process.exit(2); }
    if (!m.looksLikeCsv) console.error('WARNING: response does not look like CSV; open the file before using it');
  }).catch((e) => { console.error(`fetch failed: ${e.message}`); process.exit(1); });
}

module.exports = { fetchToFile };
