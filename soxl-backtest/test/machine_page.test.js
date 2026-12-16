'use strict';
// The machine-room page (src/machine.js + src/machine_client.js). Prices are SYNTHETIC (test/synth.js).
// The client's DOM code is exercised for real by an optional Chromium smoke test (skipped when Playwright
// is not installed); the rest is static: ids the client looks up exist in the shell, nothing is fetched,
// and the embedded engine bundle reproduces the numbers Node computes.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { buildMachineHtml } = require('../src/machine');
const { buildMachine } = require('../src/machine_calc');
const { SERIES } = require('./synth');
const { main } = require('../src/run');

const bars = SERIES.rally();
const html = buildMachineHtml({ title: 'T', banner: 'SYNTHETIC DATA: unit test', bars, cfg: {}, generatedAt: 'now', dataLabel: 'synthetic' });
const client = fs.readFileSync(path.join(__dirname, '..', 'src', 'machine_client.js'), 'utf8');

test('every element id the client looks up exists in the page shell (or is created by the client)', () => {
  const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
  const used = new Set([...client.matchAll(/\$\('([A-Za-z0-9_-]+)'\)/g)].map((m) => m[1]));
  // created at run time by the client itself
  const dynamic = new Set(['tlhit', 's-income', 's-round']);
  for (const m of client.matchAll(/id="((?:sl|ov)-)' \+ s\.k/g)) dynamic.add(m[1]);
  const missing = [...used].filter((u) => !ids.has(u) && !dynamic.has(u));
  assert.deepEqual(missing, [], `ids used by machine_client.js but missing in machine.js: ${missing}`);
  for (const k of ['st1', 'st2', 'st3', 'st4', 'st5', 'st6']) assert.ok(ids.has(k), k);
  assert.equal(ids.size, [...html.matchAll(/\bid="([^"]+)"/g)].length, 'no duplicate ids in the shell');
});

test('the page is self-contained: no network, no external resources, banner and honesty sections present', () => {
  assert.doesNotMatch(html, /(src|href)=["']?(https?:)?\/\//i);
  assert.doesNotMatch(html, /\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon|@import|url\(\s*["']?https?:|<link\b|<img\b|<iframe\b/);
  assert.match(html, /SYNTHETIC DATA: unit test/);
  assert.match(html, /Not 24\/7, and not by itself yet/);
  assert.match(html, /only replays history/);
  assert.match(html, /Systematic does not mean safe/);
  assert.equal((html.match(/<script>/g) || []).length, 3);
  // the embedded script text can never close its own tag early
  for (const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) assert.doesNotMatch(m[1], /<\/script/i);
});

test('the embedded engine + calculator reproduce what Node computes, for the default and a tuned run', () => {
  const m = /window\.__BARS__=(\[.*?\]);window\.__CFG__=(\{.*?\});window\.__FACTS__=/s.exec(html);
  const emb = JSON.parse(m[1].replace(/\\u003c/g, '<')).map((a) => ({ date: a[0], open: a[1], high: a[2], low: a[3], close: a[4], ...(a[5] !== 1 ? { shareScale: a[5] } : {}) }));
  assert.equal(emb.length, bars.length);
  assert.deepEqual(emb.map((b) => [b.date, b.open, b.high, b.low, b.close]), bars.map((b) => [b.date, b.open, b.high, b.low, b.close]));
  const ctx = vm.createContext({});
  const bundle = /<script>(var __mods=.*?)<\/script>/s.exec(html)[1];
  vm.runInContext(bundle + ';this.__mods=__mods;', ctx);
  for (const cfg of [{}, { M: 1, buyAtr: 3, sellAtr: 1, healthFloor: 0.5 }, { rounding: 'whole' }]) {
    const inPage = JSON.parse(JSON.stringify(ctx.__mods.machine_calc.buildMachine(emb, cfg).summary));
    const inNode = JSON.parse(JSON.stringify(buildMachine(bars, cfg).summary));
    assert.deepEqual(inPage, inNode, JSON.stringify(cfg));
  }
});

test('run.js writes machine.html next to the other pages, and its numbers are the run\'s', () => {
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'machine-'));
  const out = main(['--synthetic', 'rally', '--out', dir]);
  const page = fs.readFileSync(path.join(dir, 'machine.html'), 'utf8');
  assert.match(page, /The machine room/); assert.match(page, /SYNTHETIC DATA/);
  const last = out.res.days[out.res.days.length - 1];
  const sum = buildMachine(SERIES.rally ? JSON.parse(/window\.__BARS__=(\[.*?\]);/s.exec(page)[1]).map((a) => ({ date: a[0], open: a[1], high: a[2], low: a[3], close: a[4], ...(a[5] !== 1 ? { shareScale: a[5] } : {}) })) : [], {}).summary;
  assert.ok(Math.abs(sum.final - last.equity) < 1e-9, `${sum.final} vs ${last.equity}`);
});

test('the fund symbol only labels the page: another symbol replaces SOXL in the text, the numbers are the same', () => {
  const h2 = buildMachineHtml({ title: 'T', banner: null, bars, cfg: {}, generatedAt: 'now', dataLabel: 'synthetic', symbol: 'QQQ' });
  assert.match(h2, /window\.__SYM__="QQQ"/);
  const visible = h2.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '');
  assert.ok(!/SOXL/.test(visible), 'no SOXL left in the visible page text');
  assert.match(visible, /QQQ/);
  assert.match(html, /window\.__SYM__="SOXL"/, 'default stays SOXL');
  const nums = (t) => t.match(/window\.__BARS__=\[.*?\];window\.__CFG__=\{.*?\};/)[0];
  assert.equal(nums(h2), nums(html));
});

test('run.js reads the symbol from the file name, accepts --symbol, and refuses a symbol that could break the page', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sym-'));
  const csv = path.join(dir, 'qqq_daily.csv');
  fs.writeFileSync(csv, 'date,open,high,low,close,volume\n' + SERIES.rally().map((b) => [b.date, b.open, b.high, b.low, b.close, b.volume || 0].join(',')).join('\n') + '\n');
  assert.throws(() => main(['--data', csv, '--symbol', 'a"b', '--out', path.join(dir, 'x')]), /--symbol must be/);
  assert.throws(() => main(['--data', csv, '--symbol']), /--symbol must be/);
});

let pw = null; try { pw = require('playwright'); } catch (e) { /* optional */ }
test('smoke test in Chromium: loads clean, steps, plays, tunes, and never touches the network', { skip: !pw && 'playwright not installed' }, async () => {
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'machine-pw-'));
  fs.writeFileSync(path.join(dir, 'm.html'), html);
  const b = await pw.chromium.launch(); const pg = await b.newPage({ viewport: { width: 1200, height: 900 } });
  const errs = [], reqs = [];
  pg.on('pageerror', (e) => errs.push(e.message)); pg.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  pg.on('request', (r) => { if (!/^(file|data|blob):/.test(r.url())) reqs.push(r.url()); });
  try {
    await pg.goto('file://' + path.join(dir, 'm.html')); await pg.waitForTimeout(200);
    const st = () => pg.evaluate(() => { const s = window.__machine.S; return { i: s.i, ph: s.phase, final: s.M.summary.final }; });
    const first = await st();
    const tiles = (await pg.textContent('#tiles')).replace(/,/g, '');
    const sum = buildMachine(bars, {}).summary;
    assert.ok(tiles.includes(sum.hold.toFixed(2)) && tiles.includes(sum.final.toFixed(2)), 'scoreboard tiles show the engine\'s buy-and-hold and machine finals');
    assert.match(await pg.textContent('#vs'), /three ways to hold/);
    for (let k = 0; k < 7; k++) await pg.click('#b-step');
    const after = await st(); assert.equal(after.i * 3 + after.ph, first.i * 3 + first.ph + 7, 'each Step moves one phase');
    for (const id of ['st1', 'st2', 'st3', 'st4', 'st5', 'st6']) assert.ok((await pg.textContent('#' + id)).length > 40, id + ' rendered');
    assert.ok(await pg.locator('#chart svg .cd-up, #chart svg .cd-down').count() >= 2, 'candles drawn');
    await pg.click('#b-nexttrade'); const t = await st(); assert.ok(t.i > after.i - 1);
    assert.ok(Math.abs(first.final - buildMachine(bars, {}).summary.final) < 1e-9, 'page result = Node result');
    await pg.evaluate(() => { const e = document.getElementById('sl-M'); e.value = 1.2; e.dispatchEvent(new Event('input', { bubbles: true })); }); await pg.waitForTimeout(400);
    assert.ok(Math.abs((await st()).final - first.final) > 1e-9, 'a slider changes the run');
    assert.deepEqual(errs, []); assert.deepEqual(reqs, []);
  } finally { await b.close(); }
});
