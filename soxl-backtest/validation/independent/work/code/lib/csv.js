'use strict';
// Minimal RFC-4180-ish CSV parser (quotes, CRLF, BOM). Returns {header, rows} with rows as arrays of strings.
const fs = require('fs');
const crypto = require('crypto');

function parseCsvText(text) {
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
  const rows = [];
  let row = [], field = '', inQ = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else inQ = false;
      } else field += c;
    } else if (c === '"') inQ = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else if (c === '\r') { /* skip */ }
    else field += c;
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  const nonEmpty = rows.filter(r => !(r.length === 1 && r[0] === ''));
  const header = nonEmpty.shift();
  return { header, rows: nonEmpty };
}

function readCsv(path) {
  const buf = fs.readFileSync(path);
  const out = parseCsvText(buf.toString('utf8'));
  out.sha256 = crypto.createHash('sha256').update(buf).digest('hex');
  return out;
}

function sha256File(path) {
  return crypto.createHash('sha256').update(fs.readFileSync(path)).digest('hex');
}

// Strict number parse: returns NaN for anything not a plain decimal (strips a leading '$' and thousands commas are NOT accepted)
function num(s) {
  if (s === undefined || s === null) return NaN;
  s = String(s).trim();
  if (s.startsWith('$')) s = s.slice(1);
  if (!/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(s)) return NaN;
  return Number(s);
}

module.exports = { parseCsvText, readCsv, sha256File, num };
