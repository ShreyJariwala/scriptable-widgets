#!/usr/bin/env node
'use strict';
// Convert a saved Yahoo chart-API response (JSON, as downloaded by tools/fetch.js) into the Yahoo CSV layout
// that src/data.js reads: Date,Open,High,Low,Close,Adj Close,Volume.
//   node tools/yahoo_to_csv.js <raw.json> <out.csv>
// Deterministic and lossless apart from two things, both written to <out.csv>.convert.json:
//   - rows whose open/high/low/close is null (Yahoo emits these for a bar that is not final, such as today's)
//     are skipped and listed, never filled;
//   - prices are rounded to 6 decimals, which only removes single-precision noise like 0.6424999833106995.
// Dates come from the bar's timestamp in the exchange's own time zone (not UTC). Split and dividend events
// are copied into the sidecar as the source reported them; nothing here applies or verifies them.
// `Close` is split-adjusted by Yahoo but not dividend-adjusted; `Adj Close` is both. The backtest reads Close.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

function convert(rawJsonText) {
  const j = JSON.parse(rawJsonText);
  const err = j && j.chart && j.chart.error;
  if (err) throw new Error(`Yahoo returned an error instead of data: ${JSON.stringify(err)}`);
  const r = j && j.chart && j.chart.result && j.chart.result[0];
  if (!r || !Array.isArray(r.timestamp) || !r.indicators || !r.indicators.quote || !r.indicators.quote[0]) throw new Error('not a Yahoo chart response: no result[0].timestamp / indicators.quote[0]');
  const q = r.indicators.quote[0];
  const adj = r.indicators.adjclose && r.indicators.adjclose[0] && r.indicators.adjclose[0].adjclose;
  const tz = (r.meta && r.meta.exchangeTimezoneName) || 'America/New_York';
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' });
  const day = (t) => fmt.format(new Date(t * 1000));
  const n = r.timestamp.length;
  for (const k of ['open', 'high', 'low', 'close', 'volume']) if (!Array.isArray(q[k]) || q[k].length !== n) throw new Error(`quote.${k} is missing or its length differs from timestamp (${n})`);
  const r6 = (v) => (v == null ? '' : String(+Number(v).toFixed(6)));
  const lines = ['Date,Open,High,Low,Close,Adj Close,Volume'];
  const skipped = [], seen = new Set();
  for (let i = 0; i < n; i++) {
    const date = day(r.timestamp[i]);
    if (seen.has(date)) throw new Error(`two bars map to the same date ${date}`);
    seen.add(date);
    if ([q.open[i], q.high[i], q.low[i], q.close[i]].some((v) => v == null)) { skipped.push(date); continue; }
    lines.push([date, r6(q.open[i]), r6(q.high[i]), r6(q.low[i]), r6(q.close[i]), r6(adj ? adj[i] : null), q.volume[i] == null ? '' : String(q.volume[i])].join(','));
  }
  const events = (obj) => Object.values(obj || {}).map((e) => ({ ...e, epoch: e.date, date: day(e.date) })); // the source's own fields, plus the exchange-local date
  return {
    csv: lines.join('\n') + '\n',
    info: {
      symbol: r.meta && r.meta.symbol, exchange: r.meta && r.meta.fullExchangeName, timezone: tz, currency: r.meta && r.meta.currency,
      rowsInSource: n, rowsWritten: lines.length - 1, skippedNullRows: skipped,
      firstDate: lines[1] && lines[1].split(',')[0], lastDate: lines.length > 1 ? lines[lines.length - 1].split(',')[0] : null,
      splitEventsReportedBySource: events(r.events && r.events.splits), dividendEventCount: Object.keys((r.events && r.events.dividends) || {}).length,
    },
  };
}

if (require.main === module) {
  const [inFile, outFile] = process.argv.slice(2);
  if (!inFile || !outFile) { console.error('usage: node tools/yahoo_to_csv.js <raw.json> <out.csv>'); process.exit(1); }
  const buf = fs.readFileSync(inFile);
  let out;
  try { out = convert(buf.toString('utf8')); } catch (e) { console.error(`cannot convert: ${e.message}`); process.exit(2); }
  fs.mkdirSync(path.dirname(path.resolve(outFile)), { recursive: true });
  fs.writeFileSync(outFile, out.csv);
  const sidecar = { convertedBy: 'tools/yahoo_to_csv.js', convertedAt: new Date().toISOString(), sourceFile: path.basename(inFile), sourceSha256: crypto.createHash('sha256').update(buf).digest('hex'),
    outputSha256: crypto.createHash('sha256').update(out.csv).digest('hex'), ...out.info };
  fs.writeFileSync(`${outFile}.convert.json`, JSON.stringify(sidecar, null, 2) + '\n');
  console.log(JSON.stringify(sidecar, null, 2));
}

module.exports = { convert };
