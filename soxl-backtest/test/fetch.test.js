'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { fetchToFile } = require('../tools/fetch');

function serve(handler) {
  return new Promise((resolve) => {
    const s = http.createServer(handler);
    s.listen(0, '127.0.0.1', () => resolve({ server: s, url: `http://127.0.0.1:${s.address().port}` }));
  });
}

test('fetch records url, time, status, size, hash and detects CSV', async () => {
  const body = 'Date,Open,High,Low,Close,Volume\n2020-01-02,1,2,0.5,1.5,10\n';
  let ua = null;
  const { server, url } = await serve((req, res) => { ua = req.headers['user-agent']; res.setHeader('content-type', 'text/csv'); res.end(body); });
  try {
    const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'fetch-')), 'raw', 'x.csv');
    const m = await fetchToFile(`${url}/soxl.csv`, out, { source: 'fixture', userAgent: 'test-agent' });
    assert.equal(m.httpStatus, 200); assert.equal(m.looksLikeCsv, true); assert.equal(m.bytes, Buffer.byteLength(body));
    assert.equal(m.sha256, crypto.createHash('sha256').update(body).digest('hex'));
    assert.equal(ua, 'test-agent');
    assert.equal(fs.readFileSync(out, 'utf8'), body);
    assert.equal(JSON.parse(fs.readFileSync(`${out}.meta.json`, 'utf8')).source, 'fixture');
    assert.match(m.retrievedAt, /^\d{4}-\d{2}-\d{2}T/);
  } finally { server.close(); }
});

test('fetch flags a non-CSV answer (e.g. an API "Information" message) instead of passing it off as data', async () => {
  const { server, url } = await serve((req, res) => { res.setHeader('content-type', 'application/json'); res.end('{ "Information": "rate limit" }'); });
  try {
    const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'fetch-')), 'x.csv');
    const m = await fetchToFile(url, out);
    assert.equal(m.looksLikeCsv, false);
  } finally { server.close(); }
});

test('fetch keeps an HTTP error response for inspection and reports the status', async () => {
  const { server, url } = await serve((req, res) => { res.statusCode = 403; res.end('<html>blocked</html>'); });
  try {
    const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'fetch-')), 'x.csv');
    const m = await fetchToFile(url, out);
    assert.equal(m.httpStatus, 403); assert.equal(m.looksLikeCsv, false);
  } finally { server.close(); }
});
