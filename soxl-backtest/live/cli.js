#!/usr/bin/env node
'use strict';
// Command line runner for the live plan: local use, and the GitHub Actions job (live/github-actions/core-plan.yml).
//
//   node live/cli.js --settings settings.json            print the plan
//   node live/cli.js --symbol SOXL --start 2026-12-17 --set capital=100 --set baseline=50 --set baselineMode=scaled
//   node live/cli.js --data yahoo.json ...               use a saved Yahoo answer instead of the network (tests, offline)
//   --notify ntfy      also push the plan to ntfy (topic from env NTFY_TOPIC; server from NTFY_SERVER, default https://ntfy.sh)
//   --only-new-session send only if the newest finished session is today (exchange time): skips weekends and holidays
//   --quiet            print one status line only (use this in a public repo's Actions log: the log is public)
//   --json             print the report as JSON
// Settings can also come from the env var CORE_PLAN_SETTINGS (JSON). Command-line flags win.
//
// It plans orders only. It has no broker connection.

const fs = require('fs');
const CoreLive = require('./core');

const KNOWN = ['settings', 'symbol', 'start', 'set', 'data', 'notify', 'now', 'quiet', 'json', 'only-new-session'];

function parseArgs(argv) {
  const a = { set: [] };
  for (let i = 0; i < argv.length; i++) {
    const t = argv[i];
    if (!t.startsWith('--')) throw new Error(`unexpected argument ${t}`);
    const k = t.slice(2);
    if (!KNOWN.includes(k)) throw new Error(`unknown option --${k}`);
    if (['quiet', 'json', 'only-new-session'].includes(k)) { a[k] = true; continue; }
    const v = argv[++i];
    if (v === undefined || v.startsWith('--')) throw new Error(`--${k} needs a value`);
    if (k === 'set') a.set.push(v); else a[k] = v;
  }
  return a;
}

function settingsFrom(args, env) {
  let s = {};
  if (args.settings) s = JSON.parse(fs.readFileSync(args.settings, 'utf8'));
  else if (env.CORE_PLAN_SETTINGS) s = JSON.parse(env.CORE_PLAN_SETTINGS);
  s = Object.assign({}, s, { config: Object.assign({}, s.config || {}) });
  if (args.symbol) s.symbol = args.symbol;
  if (args.start) s.startDate = args.start;
  for (const kv of args.set) {
    const m = /^([A-Za-z]+)=(.*)$/.exec(kv);
    if (!m) throw new Error(`--set needs key=value, got ${kv}`);
    const v = m[2];
    s.config[m[1]] = v !== '' && Number.isFinite(Number(v)) ? Number(v) : v;
  }
  return s;
}

async function fetchYahoo(url, fetchImpl, sleep) {
  const f = fetchImpl || fetch;
  const wait = sleep || ((ms) => new Promise((res) => setTimeout(res, ms)));
  let last = null;
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const r = await f(url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; core-plan/1.0)', Accept: 'application/json' }, signal: AbortSignal.timeout(20000) });
      if (r.status === 200) return await r.json();
      last = new Error(`Yahoo answered HTTP ${r.status}`);
      if (r.status !== 429 && r.status < 500) break; // a 4xx other than rate limiting will not get better
    } catch (e) { last = e; }
    if (attempt < 4) await wait(attempt * 2000);
  }
  throw new Error(`could not get prices from Yahoo: ${(last && last.message) || last}`);
}

async function pushNtfy(report, env, fetchImpl) {
  const topic = env.NTFY_TOPIC;
  if (!topic || !/^[A-Za-z0-9_-]{8,64}$/.test(topic)) throw new Error('NTFY_TOPIC must be set to 8 to 64 letters, digits, - or _ (make it long and random: anyone who knows it can read the plan)');
  const server = (env.NTFY_SERVER || 'https://ntfy.sh').replace(/\/+$/, '');
  if (!/^https:\/\//.test(server)) throw new Error('NTFY_SERVER must be an https address');
  const f = fetchImpl || fetch;
  const body = report.text.replace(/\n\n?Plan only:[\s\S]*$/, '');
  const r = await f(`${server}/${topic}`, {
    method: 'POST', body,
    headers: { Title: CoreLive.formatShort(report).replace(/[^\x20-\x7e]/g, '?'), Tags: 'chart_with_upwards_trend', Priority: '3' },
    signal: AbortSignal.timeout(20000),
  });
  if (!r.ok) throw new Error(`ntfy answered HTTP ${r.status}`);
}

async function main(argv, env, io) {
  const args = parseArgs(argv);
  const out = (io && io.log) || console.log;
  const S = CoreLive.normalizeSettings(settingsFrom(args, env || {}));
  const now = Date.now();
  const json = args.data ? JSON.parse(fs.readFileSync(args.data, 'utf8')) : await fetchYahoo(CoreLive.yahooUrl(S.symbol, S.startDate, now), io && io.fetch, io && io.sleep);
  const report = CoreLive.run(json, { symbol: S.symbol, startDate: S.startDate, config: S.config }, { now: args.now ? Date.parse(args.now) : now });
  const today = new Date(args.now ? Date.parse(args.now) : now).toISOString().slice(0, 10);
  const fresh = (() => { const p = CoreLive.parseYahooChart(json, { now: args.now ? Date.parse(args.now) : now }); return p.lastDate === p.exchangeToday; })();
  if (args.json) out(JSON.stringify(report, null, 2));
  else if (!args.quiet) out(report.text);
  if (args.notify) {
    if (args.notify !== 'ntfy') throw new Error('--notify supports: ntfy');
    if (args['only-new-session'] && !fresh) { out(`No new session on ${today} (newest is ${report.asOf}): nothing sent.`); return report; }
    await pushNtfy(report, env || {}, io && io.fetch);
    out(`Sent the ${report.symbol} plan as of ${report.asOf}.`);
  } else if (args.quiet) out(`${report.symbol} plan as of ${report.asOf}: ${report.status}.`);
  return report;
}

module.exports = { main, parseArgs, settingsFrom, fetchYahoo, pushNtfy };

if (require.main === module) {
  main(process.argv.slice(2), process.env).catch((e) => { console.error('Error: ' + ((e && e.message) || e)); process.exit(1); });
}
