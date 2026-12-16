'use strict';
// The live planner: the plan it gives for tomorrow is what the backtest would do, the Yahoo data is checked before use,
// the bundles stand alone, and the runners (CLI, Scriptable app, Apps Script) behave, run here against mocks of
// their platforms.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const engine = require('../src/engine');
const { parseCsv, toBars } = require('../src/data');
const { SERIES } = require('./synth');
const Core = require('../live/core');
const { build } = require('../live/build');
const cli = require('../live/cli');

const LIVE = path.join(__dirname, '..', 'live');
const NOW = Date.parse('2030-01-10T23:00:00Z'); // a Thursday evening, after the US close

// ---- a Yahoo chart answer for some bars
function yahoo(bars, o) {
  o = o || {};
  const off = o.gmtoffset === undefined ? -18000 : o.gmtoffset;
  const ts = bars.map((b) => Date.parse(b.date + 'T14:30:00Z') / 1000);
  const col = (k) => bars.map((b, i) => (o.nullAt && o.nullAt.includes(i) ? null : b[k]));
  const out = {
    chart: { error: null, result: [{
      meta: { symbol: o.symbol || 'TEST', gmtoffset: off, currentTradingPeriod: { regular: { end: o.sessionEnd } } },
      timestamp: ts, indicators: { quote: [{ open: col('open'), high: col('high'), low: col('low'), close: col('close') }] },
    }] },
  };
  if (o.splits) out.chart.result[0].events = { splits: Object.fromEntries(o.splits.map((s) => [String(Date.parse(s.date + 'T14:30:00Z') / 1000), { date: Date.parse(s.date + 'T14:30:00Z') / 1000, numerator: s.num, denominator: s.den, splitRatio: `${s.num}:${s.den}` }])) };
  return out;
}
const barsFrom = (series, n, shiftDays) => {
  // re-date a synthetic series so the last bar is a recent weekday, keeping weekdays only
  const src = series.slice(0, n);
  const out = [];
  let d = new Date(Date.parse('2029-06-01T00:00:00Z'));
  for (const b of src) {
    while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d = new Date(d.getTime() + 86400000);
    out.push(Object.assign({}, b, { date: d.toISOString().slice(0, 10) }));
    d = new Date(d.getTime() + 86400000);
  }
  return out;
};

const CONFIGS = [
  {},
  { baselineMode: 'scaled', incomeMode: 'reinvested' },
  { baselineMode: 'scaled', incomeWhen: 'nearHigh', incomeHighTol: 0.02 },
  { capital: 10000, baseline: 5000, rounding: 'whole' },
  { capital: 100, baseline: 70, baselineMode: 'scaled' },
];

test('planNext: tomorrow\'s plan is exactly what the backtest then does (limits, baseline, sizes), on every series and option set', () => {
  let checked = 0, withFills = 0;
  for (const name of Object.keys(SERIES)) {
    const bars = SERIES[name]().slice(0, 420);
    for (const cfg of CONFIGS) {
      const full = engine.runBacktest(bars, cfg);
      for (let k = 1; k < bars.length; k += (k < 40 ? 1 : 5)) {
        const pre = bars.slice(0, k);
        const res = engine.runBacktest(pre, cfg);
        const nx = engine.planNext(pre, res);
        assert.equal(nx.baseline, full.days[k].baselineUsed, `${name} k=${k}: baseline`);
        const fills = full.fills.filter((f) => f.i === k);
        const b = bars[k];
        if (!nx.plan) { assert.equal(fills.length, 0, `${name} k=${k}: a fill with no plan`); checked++; continue; }
        for (const f of fills) {
          withFills++;
          const side = f.side === 'buy' ? { limit: nx.plan.buyLimit, qty: nx.plan.buyQty } : { limit: nx.plan.sellLimit, qty: nx.plan.sellQty };
          assert.equal(f.limit, side.limit, `${name} k=${k} ${f.side}: limit`);
          assert.ok(f.qty <= side.qty * (1 + 1e-12) + 1e-12, `${name} k=${k} ${f.side}: filled ${f.qty} more than planned ${side.qty}`);
        }
        if (nx.plan.buyQty > 0 && b.low <= nx.plan.buyLimit) assert.ok(fills.some((f) => f.side === 'buy'), `${name} k=${k}: a touched buy limit must fill`);
        if (nx.plan.sellQty > 0 && b.high >= nx.plan.sellLimit) assert.ok(fills.some((f) => f.side === 'sell'), `${name} k=${k}: a touched sell limit must fill`);
        checked++;
      }
    }
  }
  assert.ok(checked > 1000 && withFills > 100, `checked ${checked}, fills ${withFills}`);
});

test('planNext on real SOXL history (when the data file is present): limits match the engine on sampled days', { skip: !fs.existsSync(path.join(__dirname, '..', 'data/clean/soxl_daily.csv')) && 'data/clean/soxl_daily.csv not present' }, () => {
  const bars = toBars(parseCsv(fs.readFileSync(path.join(__dirname, '..', 'data/clean/soxl_daily.csv'), 'utf8')).rows);
  for (const cfg of [{}, { baselineMode: 'scaled', incomeWhen: 'nearHigh' }]) {
    const full = engine.runBacktest(bars, cfg);
    const sample = full.fills.filter((f) => f.side !== 'init' && f.i % 11 === 0).slice(0, 40);
    assert.ok(sample.length >= 10);
    for (const f of sample) {
      const pre = bars.slice(0, f.i);
      const nx = engine.planNext(pre, engine.runBacktest(pre, cfg));
      assert.equal(f.limit, f.side === 'buy' ? nx.plan.buyLimit : nx.plan.sellLimit, `${f.date} ${f.side}`);
    }
  }
});

test('parseYahooChart: skips bad bars with a warning, keeps the later duplicate, sorts, and drops a session that is still open', () => {
  const b = barsFrom(SERIES.rally(), 30);
  const j = yahoo(b, { nullAt: [5], sessionEnd: NOW / 1000 - 3600 });
  const p = Core.parseYahooChart(j, { now: NOW });
  assert.equal(p.bars.length, 29);
  assert.ok(p.warnings.some((w) => /missing or impossible/.test(w)));
  assert.ok(p.bars.every((x, i) => i === 0 || x.date > p.bars[i - 1].date));
  // an inconsistent bar (close far above high) is skipped by name
  const bad = barsFrom(SERIES.rally(), 12); bad[4] = Object.assign({}, bad[4], { high: bad[4].close * 0.5 });
  const pb = Core.parseYahooChart(yahoo(bad, {}), { now: NOW });
  assert.equal(pb.bars.length, 11);
  assert.ok(pb.warnings.some((w) => /inconsistent/.test(w) && w.includes(bad[4].date)));
  // duplicate date: the later row wins
  const dup = barsFrom(SERIES.rally(), 6); const j2 = yahoo(dup, {});
  const r = j2.chart.result[0]; r.timestamp.push(r.timestamp[5] + 60); for (const k of ['open', 'high', 'low', 'close']) r.indicators.quote[0][k].push(dup[5][k] * 1.001);
  const pd = Core.parseYahooChart(j2, { now: NOW });
  assert.equal(pd.bars.length, 6); assert.ok(Math.abs(pd.bars[5].close - dup[5].close * 1.001) < 1e-9);
  // a session still trading is not a finished bar
  const today = barsFrom(SERIES.rally(), 8); today[7].date = '2030-01-10';
  const open = Core.parseYahooChart(yahoo(today, { sessionEnd: NOW / 1000 + 600 }), { now: NOW });
  assert.equal(open.bars.length, 7); assert.ok(open.warnings.some((w) => /still open/.test(w)));
  const closed = Core.parseYahooChart(yahoo(today, { sessionEnd: NOW / 1000 - 600 }), { now: NOW });
  assert.equal(closed.bars.length, 8);
  assert.equal(closed.lastDate, closed.exchangeToday);
});

test('parseYahooChart refuses shapes it does not know, and never trusts types', () => {
  assert.throws(() => Core.parseYahooChart({ chart: { result: null, error: { code: 'Not Found', description: 'No data found, symbol may be delisted' } } }), /No data found/);
  assert.throws(() => Core.parseYahooChart({}), /no data/);
  assert.throws(() => Core.parseYahooChart({ chart: { result: [{ meta: {}, timestamp: [1], indicators: { quote: [{ open: [1], high: [1], low: [1] }] } }] } }), /shape/);
  assert.throws(() => Core.parseYahooChart({ chart: { result: [{ meta: {}, timestamp: [1, 2], indicators: { quote: [{ open: [1], high: [1], low: [1], close: [1] }] } }] } }), /different lengths/);
  const strings = yahoo(barsFrom(SERIES.rally(), 5)); strings.chart.result[0].indicators.quote[0].close = strings.chart.result[0].indicators.quote[0].close.map(String);
  assert.throws(() => Core.parseYahooChart(strings, { now: NOW }), /no usable bars/);
});

test('splits: read from Yahoo, turned into share scales (product of later ratios), and flagged to the user', () => {
  const b = barsFrom(SERIES.rally(), 60);
  const sp = [{ date: b[20].date, num: 4, den: 1 }, { date: b[40].date, num: 15, den: 1 }];
  const p = Core.parseYahooChart(yahoo(b, { splits: sp }), { now: NOW });
  assert.deepEqual(p.splits.map((s) => [s.date, s.ratio]), [[b[20].date, 4], [b[40].date, 15]]);
  const scaled = Core.applySplits(p.bars, p.splits);
  assert.equal(scaled[0].shareScale, 60); assert.equal(scaled[19].shareScale, 60);
  assert.equal(scaled[20].shareScale, 15); assert.equal(scaled[39].shareScale, 15);
  assert.equal(scaled[40].shareScale, undefined); assert.equal(scaled[59].shareScale, undefined);
  const rep = Core.run(yahoo(b.slice(0, 60), { splits: [{ date: b[55].date, num: 2, den: 1 }] }), { symbol: 'TEST', startDate: b[0].date, config: {} }, { now: NOW });
  assert.ok(rep.warnings.some((w) => /split 2:1/.test(w)), rep.warnings.join('|'));
});

test('settings: one shape everywhere, refusing anything unknown or unreal', () => {
  const ok = Core.normalizeSettings({ symbol: ' soxl ', startDate: '2026-12-17', config: { capital: 200, baseline: 100 } });
  assert.equal(ok.symbol, 'SOXL'); assert.equal(ok.resolved.capital, 200);
  for (const bad of [
    { symbol: 'SOXL' }, { symbol: 'SOXL', startDate: '2026-02-30' }, { symbol: 'SOXL', startDate: '12/17/2026' }, { symbol: 'bad symbol', startDate: '2026-12-17' },
    { symbol: 'SOXL', startDate: '2026-12-17', config: { nope: 1 } }, { symbol: 'SOXL', startDate: '2026-12-17', config: { capital: 10, baseline: 50 } },
    { symbol: 'SOXL', startDate: '2026-12-17', extra: 1 },
  ]) assert.throws(() => Core.normalizeSettings(bad), undefined, JSON.stringify(bad));
  assert.match(Core.yahooUrl('SOXL', '2026-12-17', NOW), /^https:\/\/query1\.finance\.yahoo\.com\/v8\/finance\/chart\/SOXL\?period1=\d+&period2=\d+&interval=1d&events=split/);
  assert.ok(!/capital|baseline/.test(Core.yahooUrl('SOXL', '2026-12-17', NOW)), 'only the symbol and dates leave the device');
});

test('evaluate: every state of the account reads correctly and its numbers are the backtest\'s', () => {
  const b = barsFrom(SERIES.rally(), 200);
  const j = yahoo(b, {});
  const run = (start, cfg) => Core.run(j, { symbol: 'TEST', startDate: start, config: cfg || {} }, { now: NOW });
  // not started
  const future = run('2031-01-02');
  assert.equal(future.status, 'notStarted'); assert.match(future.text, /buy \$50\.00 of TEST at the market/);
  // warm-up
  const w = run(b[190].date);
  assert.equal(w.status, 'warmup'); assert.ok(w.warmupLeft >= 1); assert.match(w.text, /Warm-up/);
  // active, and equal to the engine
  const rep = run(b[0].date);
  const eng = engine.runBacktest(b, {});
  const last = eng.days[eng.days.length - 1];
  assert.equal(rep.status, 'active');
  assert.equal(rep.account.total, last.equity); assert.equal(rep.account.shares, last.shares); assert.equal(rep.account.cash, last.ocr); assert.equal(rep.account.banked, last.banked);
  const nx = engine.planNext(b, eng);
  assert.equal(rep.tomorrow.buy.limit, nx.plan.buyLimit); assert.equal(rep.tomorrow.sell.qty, nx.plan.sellQty); assert.equal(rep.tomorrow.anchor, nx.plan.E);
  assert.match(rep.text, /BUY /); assert.match(rep.text, /SELL /); assert.match(rep.text, /Plan only/);
  assert.match(Core.formatShort(rep), /^TEST: (BUY|no buy)/);
  // a start after the first bar replays from that day, not from the beginning
  const mid = run(b[100].date);
  assert.equal(mid.opening.date, b[100].date);
  assert.notEqual(mid.account.total, rep.account.total);
  // whole shares on a small account: sizes round to zero and the reason is given, not a silent blank
  const whole = run(b[0].date, { rounding: 'whole' });
  assert.equal(whole.tomorrow.buy.qty, 0); assert.match(whole.text, /BUY {2}none \(the size rounds down/);
  // income gate wording
  const harvest = run(b[0].date, { baselineMode: 'scaled', incomeWhen: 'nearHigh' });
  assert.equal(harvest.status, 'active');
});

test('performance: return since start, the comparison with holding and the worst fall are the engine\'s and the repo\'s own metrics', () => {
  const metrics = require('../src/metrics');
  for (const name of ['crash', 'rally', 'whipsaw']) {
    for (const [n, cfg] of [[200, {}], [700, { capital: 1000, baseline: 600, baselineMode: 'scaled' }]].filter(([n]) => SERIES[name]().length >= n)) {
      const b = barsFrom(SERIES[name](), n);
      const rep = Core.run(yahoo(b, {}), { symbol: 'T', startDate: b[0].date, config: cfg }, { now: NOW });
      const R = engine.resolveConfig(cfg);
      const eng = engine.runBacktest(b, cfg), hold = engine.buyAndHold(b, cfg);
      const p = rep.performance, last = eng.days[eng.days.length - 1];
      assert.equal(p.total, last.equity); assert.equal(p.returnPct, last.equity / R.capital - 1);
      assert.equal(p.holdTotal, hold[n - 1].equity); assert.equal(p.holdReturnPct, hold[n - 1].equity / R.capital - 1);
      assert.equal(p.maxDrawdown, metrics.maxDrawdown(eng.days, R.capital).depth, `${name}: worst fall`);
      assert.equal(p.holdMaxDrawdown, metrics.maxDrawdown(hold, R.capital).depth);
      assert.equal(p.lastSessionPct, last.equity / eng.days[n - 2].equity - 1);
      assert.ok(p.series.plan.length <= 60 && p.series.plan.length >= 2 && p.series.plan[0] === R.capital && p.series.hold[0] === R.capital);
      assert.equal(p.series.plan[p.series.plan.length - 1], p.total); assert.equal(p.series.hold[p.series.hold.length - 1], p.holdTotal);
      assert.equal(p.series.plan.length, p.series.hold.length);
      const years = (Date.parse(b[n - 1].date) - Date.parse(b[0].date)) / 86400000 / 365.25;
      if (years >= 1) assert.ok(Math.abs(p.cagr - (Math.pow(p.total / R.capital, 1 / years) - 1)) < 1e-12); else assert.equal(p.cagr, null);
      assert.match(rep.text, /Since \d{4}-\d\d-\d\d: [+-][\d.]+% /); assert.match(rep.text, /Buy and hold over the same days/);
    }
  }
});

test('income if the sell fills: the report follows the engine\'s gate (near-high rule, reserve health, income switched off)', () => {
  const cfgs = { gated: { baselineMode: 'scaled', incomeWhen: 'nearHigh', incomeHighTol: 0.02 }, card: {}, keep: { incomeMode: 'reinvested' } };
  const seen = { blocked: 0, paid: 0, thin: 0, off: 0 };
  for (const name of ['slide', 'crash', 'rally', 'chop']) {
    const all = SERIES[name]().slice(0, 500);
    for (const [label, cfg] of Object.entries(cfgs)) {
      for (let k = 20; k < all.length; k += 3) {
        const bars = barsFrom(all, k);
        const rep = Core.run(yahoo(bars, {}), { symbol: 'T', startDate: bars[0].date, config: cfg }, { now: NOW });
        const res = engine.runBacktest(bars, cfg), nx = engine.planNext(bars, res);
        const inc = rep.tomorrow && rep.tomorrow.incomeIfSell;
        if (!inc) continue;
        const H = Math.min(1, nx.ocr / nx.baseline);
        const want = cfg.incomeMode === 'reinvested' || !nx.incomeOk ? 0 : engine.incomeSplit(H, inc.proceeds, res.config).income;
        assert.equal(inc.income, want, `${name}/${label}/k=${k}`);
        if (want === 0) assert.ok(inc.why, `${name}/${label}/k=${k}: a zero income needs a reason`);
        if (label === 'keep') { seen.off++; assert.match(inc.why, /switched off/); }
        else if (!nx.incomeOk) { seen.blocked++; assert.match(inc.why, /waits for a high/); assert.match(rep.text, /keep all of it in the account \(income waits for a high/); }
        else if (H < 0.5) { seen.thin++; assert.match(inc.why, /reserve is only/); }
        else { seen.paid++; assert.ok(inc.income > 0); assert.match(rep.text, /move about \$[\d.,]+ out of the account as income/); }
      }
    }
  }
  assert.ok(seen.blocked > 5 && seen.paid > 5 && seen.thin > 5 && seen.off > 5, JSON.stringify(seen));
});

test('the bundles stand alone: current, no require or module needed, same answers as the source, valid for Scriptable and Apps Script', () => {
  const files = build();
  for (const [rel, text] of Object.entries(files)) assert.equal(fs.readFileSync(path.join(LIVE, rel), 'utf8'), text, `${rel} is out of date: run node live/build.js`);
  assert.equal(files['dist/CoreLive.js'], files['dist/CoreLive.gs']);
  // runs in a bare context
  const ctx = vm.createContext({});
  vm.runInContext(files['dist/CoreLive.js'], ctx);
  assert.equal(typeof ctx.CoreLive.run, 'function');
  const b = barsFrom(SERIES.rally(), 120), j = yahoo(b, {});
  const s = { symbol: 'TEST', startDate: b[0].date, config: { baselineMode: 'scaled', incomeWhen: 'nearHigh' } };
  assert.deepEqual(JSON.parse(JSON.stringify(ctx.CoreLive.run(j, s, { now: NOW }))), JSON.parse(JSON.stringify(Core.run(j, s, { now: NOW }))));
  // no module system anywhere in what ships
  for (const rel of ['dist/CoreLive.js', 'dist/CorePlan.js']) {
    const src = files[rel].replace(/\/\/.*$/gm, '');
    assert.ok(!/\brequire\s*\(/.test(src), `${rel} calls require`);
    for (const bad of [/\?\./, /\?\?/, /\.at\(/, /\.replaceAll\(/, /Object\.hasOwn\(/, /structuredClone/, /toLocaleString/, /\bimport\s/]) assert.ok(!bad.test(src), `${rel}: ${bad}`);
  }
  // the same syntax check Bootstrap and the Updater use
  for (const rel of ['dist/CorePlan.js', 'scriptable/CorePlanInstall.js']) {
    const src = rel.startsWith('dist') ? files[rel] : fs.readFileSync(path.join(LIVE, rel), 'utf8');
    assert.doesNotThrow(() => new Function(`return (async () => {\n${src}\n})`), rel);
  }
  assert.doesNotThrow(() => new vm.Script(fs.readFileSync(path.join(LIVE, 'apps-script/Code.gs'), 'utf8')));
});

// ---------------- CLI ----------------
const fixtureFile = () => {
  const b = barsFrom(SERIES.rally(), 80);
  const f = path.join(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'live-')), 'yahoo.json');
  fs.writeFileSync(f, JSON.stringify(yahoo(b, { sessionEnd: NOW / 1000 - 3600 })));
  return { f, b };
};

test('cli: prints the plan from a saved Yahoo answer; flags and env settings merge, flags win', async () => {
  const { f, b } = fixtureFile();
  const lines = [];
  const rep = await cli.main(['--data', f, '--symbol', 'test', '--start', b[0].date, '--set', 'capital=200', '--set', 'baseline=100', '--set', 'baselineMode=scaled', '--now', '2030-01-10T23:00:00Z'], { CORE_PLAN_SETTINGS: JSON.stringify({ symbol: 'IGNORED', startDate: '2020-01-01', config: { M: 0.4 } }) }, { log: (x) => lines.push(x) });
  assert.equal(rep.symbol, 'TEST'); assert.equal(rep.config.capital, 200); assert.equal(rep.config.baselineMode, 'scaled');
  assert.match(lines.join('\n'), /TEST core plan/);
  assert.deepEqual(cli.settingsFrom(cli.parseArgs(['--start', '2030-01-02']), { CORE_PLAN_SETTINGS: '{"symbol":"X","startDate":"2020-01-01","config":{"M":0.4}}' }), { symbol: 'X', startDate: '2030-01-02', config: { M: 0.4 } });
  await assert.rejects(() => cli.main(['--data', f, '--symbol', 'TEST'], {}, { log() {} }), /startDate/);
  assert.throws(() => cli.parseArgs(['--bogus']), /unknown option/);
  assert.throws(() => cli.parseArgs(['bogus']), /unexpected argument/);
  assert.throws(() => cli.parseArgs(['--symbol']), /needs a value/);
});

test('cli: ntfy push sends the plan (no disclaimer, ASCII title) to the topic from the environment, only on a new session, never logs the topic', async () => {
  const { f, b } = fixtureFile();
  const sent = [], lines = [];
  const fakeFetch = async (url, opt) => { sent.push({ url, opt }); return { ok: true, status: 200 }; };
  const env = { NTFY_TOPIC: 'abcDEF123456xyz' };
  const base = ['--data', f, '--symbol', 'TEST', '--start', b[0].date, '--notify', 'ntfy', '--quiet'];
  // the newest bar (b[79]) is not "today" at NOW + 10 days, so only-new-session skips
  await cli.main([...base, '--only-new-session', '--now', '2030-02-01T23:00:00Z'], env, { log: (x) => lines.push(x), fetch: fakeFetch });
  assert.equal(sent.length, 0); assert.match(lines.join('\n'), /No new session/);
  // set "today" to the newest bar's date after the close: it sends
  const lastDate = b[b.length - 1].date;
  const j = JSON.parse(fs.readFileSync(f, 'utf8')); j.chart.result[0].meta.currentTradingPeriod.regular.end = Date.parse(lastDate + 'T21:00:00Z') / 1000;
  fs.writeFileSync(f, JSON.stringify(j));
  await cli.main([...base, '--only-new-session', '--now', lastDate + 'T23:00:00Z'], env, { log: (x) => lines.push(x), fetch: fakeFetch });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].url, 'https://ntfy.sh/abcDEF123456xyz'); assert.equal(sent[0].opt.method, 'POST');
  assert.ok(!/Plan only/.test(sent[0].opt.body)); assert.match(sent[0].opt.body, /place two day limit orders/);
  assert.match(sent[0].opt.headers.Title, /^TEST: /); assert.ok(/^[\x20-\x7e]*$/.test(sent[0].opt.headers.Title));
  assert.ok(!lines.join('\n').includes('abcDEF123456xyz'), 'the topic is a secret: never printed');
  await assert.rejects(() => cli.main(base, { NTFY_TOPIC: 'short' }, { log() {}, fetch: fakeFetch }), /NTFY_TOPIC/);
  await assert.rejects(() => cli.main(base, { NTFY_TOPIC: 'abcDEF123456xyz', NTFY_SERVER: 'http://insecure.example' }, { log() {}, fetch: fakeFetch }), /https/);
  await assert.rejects(() => cli.main(['--data', f, '--symbol', 'TEST', '--start', b[0].date, '--notify', 'email'], env, { log() {} }), /supports: ntfy/);
});

test('cli: Yahoo fetch retries a rate limit, gives up on a hard error, and sends only the symbol and dates', async () => {
  const urls = [], codes = [429, 503, 200];
  const f = async (url) => { urls.push(url); const c = codes.shift(); return { status: c, json: async () => ({ ok: true }) }; };
  const waits = [];
  assert.deepEqual(await cli.fetchYahoo(Core.yahooUrl('SOXL', '2026-12-17', NOW), f, async (ms) => waits.push(ms)), { ok: true });
  assert.equal(urls.length, 3); assert.deepEqual(waits, [2000, 4000]);
  const hard = async () => ({ status: 404, json: async () => ({}) });
  let calls = 0; const counted = async (u, o) => { calls++; return hard(u, o); };
  await assert.rejects(() => cli.fetchYahoo('https://x', counted, async () => {}), /HTTP 404/);
  assert.equal(calls, 1, 'a 404 is not retried');
});

// ---------------- Scriptable app, against a mock of the Scriptable runtime ----------------
function scriptable(opts) {
  opts = opts || {};
  const files = opts.files || {};
  const log = { widgets: [], notifications: [], alerts: [], copied: [], shortcutOutput: undefined, tables: [], requests: [], fatal: null };
  const rec = () => { const o = { props: {}, kids: [], calls: [] }; return new Proxy(o, { get(t, k) { if (k in t) return t[k]; return (...a) => { t.calls.push([k, a]); if (/^add(Text|Stack|Image)$/.test(k)) { const kid = rec(); if (k === 'addText') kid.text = a[0]; t.kids.push(kid); return kid; } return undefined; }; }, set(t, k, v) { if (k === 'text') t.text = v; else t.props[k] = v; return true; } }); };
  class ListWidget { constructor() { const r = rec(); log.widgets.push(r); return r; } }
  const alerts = (opts.alerts || []).slice();
  class Alert {
    constructor() { this.fields = []; this.actions = []; log.alerts.push(this); }
    addAction(t) { this.actions.push(t); } addCancelAction(t) { this.cancel = t; } addTextField(ph, v) { this.fields.push(v); }
    textFieldValue(i) { return this.fields[i]; }
    async next() { const a = alerts.shift(); if (!a) throw new Error('unscripted alert: ' + this.title + ' / ' + this.message); if (a.fields) a.fields.forEach((v, i) => { if (v !== null) this.fields[i] = v; }); return a.index === undefined ? 0 : a.index; }
    presentAlert() { return this.next(); } presentSheet() { return this.next(); }
  }
  class Request {
    constructor(url) { this.url = url; log.requests.push(url); }
    async loadJSON() { const r = opts.network(this.url); if (r.throws) throw new Error(r.throws); this.response = { statusCode: r.status }; return r.json; }
  }
  class UITableRow { constructor() { this.cells = []; } addText(t, s) { const c = { title: t, subtitle: s, rightAligned() { return c; } }; this.cells.push(c); return c; } addImage(img) { const c = { image: img, centerAligned() { return c; } }; this.cells.push(c); return c; } }
  const drawn = log.drawn = [];
  class Point { constructor(x, y) { this.x = x; this.y = y; } }
  class Rect { constructor(x, y, w, h) { Object.assign(this, { x, y, w, h }); } }
  class Size { constructor(w, h) { this.width = w; this.height = h; } }
  class Path { constructor() { this.pts = []; } move(p) { this.pts.push(p); } addLine(p) { this.pts.push(p); } }
  class DrawContext { constructor() { this.paths = []; this.strokes = 0; this.dots = 0; drawn.push(this); } addPath(p) { this.paths.push(p); } setStrokeColor(c) { this.stroke = c; } setLineWidth() {} setFillColor() {} fillEllipse() { this.dots++; } strokePath() { this.strokes++; } getImage() { return { drawnBy: this }; } }
  class UITable { constructor() { this.rows = []; log.tables.push(this); } addRow(r) { this.rows.push(r); } removeAllRows() { this.rows = []; } reload() {} async present() { if (opts.onTable) await opts.onTable(this); } }
  class Notification { constructor() { this.n = {}; } async schedule() { log.notifications.push(this); } }
  const fm = { documentsDirectory: () => '/docs', joinPath: (a, b) => a + '/' + b, fileExists: (p) => p in files, readString: (p) => files[p], writeString: (p, s) => { files[p] = s; } };
  const g = {
    Color: Object.assign(function (h) { this.hex = h; }, { dynamic: (a, b) => ({ light: a, dark: b }) }), Font: new Proxy({}, { get: (_, k) => (...a) => ({ k, a }) }),
    ListWidget, Alert, Request, UITable, UITableRow, Notification, Point, Rect, Size, Path, DrawContext, Device: { isUsingDarkAppearance: () => !!opts.dark }, URLScheme: { forRunningScript: () => 'scriptable:///run/CorePlan' },
    FileManager: { local: () => fm }, Pasteboard: { copyString: (s) => log.copied.push(s) },
    Script: { name: () => 'CorePlan', setWidget: (w) => { log.widgetSet = w; }, setShortcutOutput: (s) => { log.shortcutOutput = s; }, complete() {} },
    config: Object.assign({ runsInWidget: false }, opts.config), args: Object.assign({}, opts.args),
  };
  const src = fs.readFileSync(path.join(LIVE, 'dist/CorePlan.js'), 'utf8');
  const names = Object.keys(g);
  const fn = new Function(...names, `return (async () => {\n${src}\n})()`);
  return { log, files, run: () => fn(...names.map((n) => g[n])) };
}
const textsOf = (node) => [node.text, ...node.kids.flatMap(textsOf)].filter((x) => typeof x === 'string');
const goodSettings = (b) => JSON.stringify({ symbol: 'TEST', startDate: b[0].date, config: { capital: 100, baseline: 50 } });

test('Scriptable app, widget: draws every size from a live answer, falls back to the last good result, and asks for set-up when it has none', async () => {
  const b = barsFrom(SERIES.rally(), 90);
  const net = () => ({ status: 200, json: yahoo(b, { sessionEnd: 1 }) });
  for (const family of ['small', 'medium', 'large', 'extraLarge', 'accessoryRectangular', 'accessoryInline', 'accessoryCircular']) {
    const s = scriptable({ config: { runsInWidget: true, widgetFamily: family }, files: { '/docs/coreplan-settings.json': goodSettings(b) }, network: net });
    await s.run();
    const all = textsOf(s.log.widgetSet).join('\n');
    assert.match(all, /TEST|BUY|SELL/, family);
    if (family === 'medium' || family === 'large') { assert.match(all, /BUY/); assert.match(all, /SELL/); }
    if (['small', 'medium', 'large', 'extraLarge'].includes(family)) {
      assert.match(all, /^TEST plan$/m, family);
      assert.match(all, /\$\d[\d,]*\.\d\d/, family + ': the total');
      assert.match(all, /(▲|▼) [+-][\d,.]+% since start/, family);
      assert.match(all, /[+-][\d,.]+% vs hold/, family);
    }
    if (family === 'medium' || family === 'large') assert.match(all, /Worst fall [+-]\d+% \(hold [+-]\d+%\)/, family);
    if (family === 'large') assert.match(all, /Income out \$/);
    const charts = s.log.drawn;
    if (family === 'small' || /accessory/.test(family)) assert.equal(charts.length, 0, family + ' has no chart');
    else {
      assert.equal(charts.length, 1, family);
      const dc = charts[0];
      assert.equal(dc.strokes, 3, 'start line, hold line, plan line'); assert.equal(dc.dots, 2);
      const [W, H] = family === 'medium' ? [150, 62] : [300, 110];
      for (const path of dc.paths) for (const pt of path.pts) assert.ok(pt.x >= 0 && pt.x <= W && pt.y >= 0 && pt.y <= H, `${family}: point ${pt.x},${pt.y} outside ${W}x${H}`);
      assert.ok(dc.paths[1].pts.length > 10 && dc.paths[1].pts.length <= 60);
    }
    if (family === 'accessoryInline') assert.match(all, /TEST [+-]\d+% \|/);
    if (family === 'accessoryRectangular') assert.match(all, /TEST [+-][\d.]+% \(hold [+-]\d+%\)/);
  }
  // the network fails after a good run: the cached result is shown and marked old
  const files = { '/docs/coreplan-settings.json': goodSettings(b) };
  await scriptable({ config: { runsInWidget: true, widgetFamily: 'medium' }, files, network: net }).run();
  assert.ok(files['/docs/coreplan-cache.json']);
  const off = scriptable({ config: { runsInWidget: true, widgetFamily: 'medium' }, files, network: () => ({ throws: 'offline' }) });
  await off.run();
  const t = textsOf(off.log.widgetSet).join('\n');
  assert.match(t, /OLD/); assert.match(t, /BUY/); assert.match(t, /could not reach Yahoo/);
  // no cache and no network: says so
  const none = scriptable({ config: { runsInWidget: true, widgetFamily: 'small' }, files: { '/docs/coreplan-settings.json': goodSettings(b) }, network: () => ({ throws: 'offline' }) });
  await none.run();
  assert.match(textsOf(none.log.widgetSet).join('\n'), /CorePlan: could not reach Yahoo/);
  // not set up
  const fresh = scriptable({ config: { runsInWidget: true, widgetFamily: 'small' }, network: net });
  await fresh.run();
  assert.match(textsOf(fresh.log.widgetSet).join('\n'), /Open CorePlan in Scriptable/);
  assert.equal(fresh.log.requests.length, 0, 'nothing is downloaded before it is set up');
});

test('Scriptable app, daily Shortcut: posts one notification per new session, not one per run', async () => {
  const b = barsFrom(SERIES.rally(), 90);
  const files = { '/docs/coreplan-settings.json': goodSettings(b) };
  const mk = (bars) => scriptable({ args: { shortcutParameter: 'notify' }, files, network: () => ({ status: 200, json: yahoo(bars, { sessionEnd: 1 }) }) });
  const one = mk(b); await one.run();
  assert.equal(one.log.notifications.length, 1);
  assert.match(one.log.notifications[0].title, /^TEST: /); assert.ok(!/Plan only/.test(one.log.notifications[0].body));
  assert.match(one.log.shortcutOutput, /core plan/);
  const two = mk(b); await two.run();
  assert.equal(two.log.notifications.length, 0); assert.match(two.log.shortcutOutput, /No new session since/);
  const three = mk(barsFrom(SERIES.rally(), 91)); await three.run();
  assert.equal(three.log.notifications.length, 1, 'a new session notifies again');
  const unset = scriptable({ args: { shortcutParameter: 'notify' }, network: () => ({ throws: 'x' }) }); await unset.run();
  assert.match(unset.log.shortcutOutput, /not set up/);
});

test('Scriptable app, in the app: first-run set-up writes the settings, the screen shows the orders, and the buttons work', async () => {
  const b = barsFrom(SERIES.rally(), 90);
  const files = {};
  const tapped = [];
  const s = scriptable({
    files, network: () => ({ status: 200, json: yahoo(b, { sessionEnd: 1 }) }),
    alerts: [
      { fields: ['soxx', b[0].date, '1000', '500'] }, // settings
      { index: 1 }, // compounding preset
      { index: 1 }, // whole shares only
      { index: 0 }, // OK on "Automate" note
    ],
    onTable: async (t) => {
      const rows = () => t.rows.map((r) => r.cells[0].title);
      assert.ok(rows().some((x) => /^(BUY|No buy)/.test(x)), rows().join('|'));
      assert.ok(rows().some((x) => /^(SELL|No sell)/.test(x)));
      assert.ok(rows().some((x) => /^Total \$/.test(x)));
      assert.ok(rows().some((x) => /^(▲|▼) [+-][\d,.]+%: \$1,000\.00 became \$/.test(x)), rows().join('|'));
      assert.ok(rows().some((x) => /^Buy and hold: /.test(x)) && rows().some((x) => /^Worst fall /.test(x)));
      assert.equal(t.rows.filter((r) => r.cells[0].image).length, 1, 'one chart on the screen');
      const press = async (label) => { const r = t.rows.find((x) => x.cells[0].title === label); assert.ok(r && r.onSelect, 'row ' + label); tapped.push(label); await r.onSelect(); };
      await press('Copy the plan as text');
      await press('Send me a notification now');
      await press('Refresh now');
      await press('Automate the daily notification');
    },
  });
  await s.run();
  const saved = JSON.parse(files['/docs/coreplan-settings.json']);
  assert.deepEqual(saved, { symbol: 'soxx', startDate: b[0].date, config: { capital: 1000, baseline: 500, baselineMode: 'scaled', incomeMode: 'reinvested', rounding: 'whole' } });
  assert.equal(s.log.copied.length, 1); assert.match(s.log.copied[0], /core plan/);
  assert.equal(s.log.notifications.length, 1);
  assert.equal(tapped.length, 4);
  assert.ok(s.log.requests.every((u) => /^https:\/\/query1\.finance\.yahoo\.com\//.test(u)), 'the only network traffic is Yahoo prices');
});

test('Scriptable app: a broken settings file is reported, not run on', async () => {
  const s = scriptable({ files: { '/docs/coreplan-settings.json': '{"symbol":"SOXL","startDate":"nope"}' }, network: () => ({ throws: 'must not be called' }), alerts: [{ index: 0 }, { fields: [null, '2030-01-02', null, null], index: 0 }, { index: 0 }, { index: 0 }], onTable() {} });
  await s.run();
  assert.match(s.log.alerts[0].message, /startDate/);
});

// ---------------- Apps Script, against a mock of its services ----------------
function appsScript(o) {
  const props = Object.assign({}, o.props);
  const sent = [], triggers = [], logs = [], deleted = [], fetched = [];
  const builder = () => { const b = { calls: [] }; const chain = new Proxy(b, { get(t, k) { if (k === 'create') return () => { triggers.push(t.calls); return {}; }; return (...a) => { t.calls.push([k, a]); return chain; }; } }); return chain; };
  const ctx = vm.createContext({
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = v; }, deleteProperty: (k) => { delete props[k]; } }) },
    UrlFetchApp: { fetch: (url, opt) => { fetched.push({ url, opt }); const r = o.responses.shift(); return { getResponseCode: () => r.code, getContentText: () => JSON.stringify(r.json || {}) }; } },
    MailApp: { sendEmail: (to, subject, body) => sent.push({ to, subject, body }) },
    Session: { getEffectiveUser: () => ({ getEmail: () => 'me@example.test' }) },
    ScriptApp: { getProjectTriggers: () => o.existingTriggers || [], deleteTrigger: (t) => deleted.push(t), newTrigger: (fn) => { const b = builder(); b.calls; triggers.push; const wrapper = { fn }; const inner = builder(); const c = inner; c.__fn = fn; return { timeBased: () => { const t2 = { fn, steps: [] }; const ch = new Proxy(t2, { get(t, k) { if (k === 'create') return () => { triggers.push(t); return {}; }; return (...a) => { t.steps.push([k, a]); return ch; }; } }); return ch; } }; } },
    Utilities: { sleep() {} }, Logger: { log: (x) => logs.push(x) },
  });
  vm.runInContext(fs.readFileSync(path.join(LIVE, 'dist/CoreLive.gs'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(LIVE, 'apps-script/Code.gs'), 'utf8'), ctx);
  return { ctx, props, sent, triggers, deleted, logs, fetched };
}

test('Apps Script: one email per new session, a preview that sends nothing, a daily trigger at New York evening, and a clear failure', () => {
  const b = barsFrom(SERIES.rally(), 90);
  const settings = JSON.stringify({ symbol: 'TEST', startDate: b[0].date, config: {} });
  const ok = () => ({ code: 200, json: yahoo(b, { sessionEnd: 1 }) });
  const a = appsScript({ props: { SETTINGS: settings }, responses: [ok(), ok(), ok(), ok()] });
  a.ctx.previewNow();
  assert.equal(a.sent.length, 0); assert.match(a.logs[0], /core plan/);
  a.ctx.runDaily();
  assert.equal(a.sent.length, 1); assert.equal(a.sent[0].to, 'me@example.test'); assert.match(a.sent[0].subject, /^TEST: /);
  a.ctx.runDaily();
  assert.equal(a.sent.length, 1, 'no new session: no second email');
  a.props.EMAIL_TO = 'other@example.test';
  a.props.LAST_SENT = 'x';
  a.ctx.runDaily();
  assert.equal(a.sent[1].to, 'other@example.test');
  assert.ok(a.fetched.every((f) => f.url.startsWith('https://query1.finance.yahoo.com/')) && a.fetched.every((f) => f.opt.muteHttpExceptions === true));
  // setup: replaces old triggers, schedules around 5:30pm New York, sends a first email
  const old = { getHandlerFunction: () => 'runDaily' }, other = { getHandlerFunction: () => 'somethingElse' };
  const s = appsScript({ props: { SETTINGS: settings }, responses: [ok()], existingTriggers: [old, other] });
  s.ctx.setup();
  assert.deepEqual(s.deleted, [old]);
  assert.equal(s.triggers.length, 1); assert.equal(s.triggers[0].fn, 'runDaily');
  assert.deepEqual(s.triggers[0].steps.map((x) => x[0]), ['timeBased', 'everyDays', 'atHour', 'nearMinute', 'inTimezone'].filter((x) => x !== 'timeBased'));
  assert.deepEqual(s.triggers[0].steps.find((x) => x[0] === 'inTimezone')[1], ['America/New_York']);
  assert.equal(s.sent.length, 1);
  // failures say what is wrong
  assert.throws(() => appsScript({ props: {}, responses: [] }).ctx.runDaily(), /SETTINGS/);
  assert.throws(() => appsScript({ props: { SETTINGS: settings }, responses: [{ code: 404 }] }).ctx.runDaily(), /HTTP 404/);
  const retry = appsScript({ props: { SETTINGS: settings }, responses: [{ code: 429 }, ok()] });
  retry.ctx.runDaily();
  assert.equal(retry.sent.length, 1);
});

test('GitHub Actions template: scheduled after the close, read-only, secrets only from the secret store, and the runner command is the one the CLI supports', () => {
  const y = fs.readFileSync(path.join(LIVE, 'github-actions/core-plan.yml'), 'utf8');
  assert.match(y, /cron: '17 22 \* \* 1-5'/);
  assert.match(y, /permissions:\n {2}contents: read/);
  assert.match(y, /secrets\.CORE_PLAN_SETTINGS/); assert.match(y, /secrets\.NTFY_TOPIC/);
  assert.match(y, /node live\/cli\.js --notify ntfy --only-new-session --quiet/);
  assert.ok(!/\$\{\{ *(github\.token|secrets\.GITHUB_TOKEN)/.test(y));
  assert.ok(/persist-credentials: false/.test(y));
  // and the command parses with the real CLI parser
  assert.doesNotThrow(() => cli.parseArgs(['--notify', 'ntfy', '--only-new-session', '--quiet']));
});
