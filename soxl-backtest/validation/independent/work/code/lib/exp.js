'use strict';
// Shared experiment helpers.
const fs = require('fs');
const path = require('path');
const { loadSoxl, validateBars } = require('./data');
const E = require('./engine');
const { checkRun } = require('./invariants');
const M = require('./metrics');
const { logRun, sha } = require('./runlog');
const ROOT = path.join(__dirname, '..', '..');
const DATA = process.env.CPT_DATA_DIR || path.join(ROOT, '..', 'data');
const OUT = path.join(ROOT, 'deliverables', 'results');
fs.mkdirSync(OUT, { recursive: true });
const SEED0 = 20261219;
const K = {
  K0: {}, K1: { fillOrder: 'buyFirst', slippageBps: 10 }, K2: { baselineMode: 'scaled' }, K3: { baselineMode: 'scaled', baseline: 70 },
  K4: { baselineMode: 'scaled', baseline: 70, incomeWhen: 'nearHigh', incomeHighTol: 0.05 }, K5: { capital: 10000, baseline: 5000 },
  K6: { atrMethod: 'wilder', atrWindow: 20, M: 0.8, buyFactorMode: 'plus25', fillOrder: 'sellFirst' }, K7: { rounding: 'whole', incomeMode: 'reinvested' },
};
const M4 = ['K0', 'K2', 'K3', 'K4'];
const stats = { checked: 0, violations: 0, runs: 0 };
function loadFund(name) { // 'soxl' | 'soxx' | 'qqq' | 'tqqq'
  const p = name === 'soxl' ? path.join(DATA, 'soxl_daily.csv') : path.join(DATA, 'other_funds', name + '_daily.csv');
  const d = loadSoxl(p); const errs = validateBars(d.bars);
  if (errs.length && name === 'soxl') throw new Error('soxl validation failed ' + JSON.stringify(errs.slice(0, 3)));
  d.validationErrors = errs.length; d.name = name; return d;
}
// run a config; check invariants (always unless opts.check === false); returns res + stats
function run(bars, cfg, opts = {}) {
  const res = E.runBacktest(bars, cfg);
  stats.runs++;
  if (opts.check !== false) { stats.checked++; const v = checkRun(bars, cfg, res); if (v.length) { stats.violations++; console.error('INVARIANT VIOLATION', JSON.stringify(cfg), v.slice(0, 3)); } }
  const capital = (cfg && cfg.capital) || 100;
  const st = M.strategyStats(bars, res, capital);
  return { res, st, capital };
}
function writeResult(name, obj) { const p = path.join(OUT, name + '.json'); const txt = JSON.stringify(obj, null, 1) + '\n'; fs.writeFileSync(p, txt); return { path: p, sha: sha(txt) }; }
function ctl(bars, st, capital, baseline) { // standard controls for a run
  const rho = M.assetReturns(bars), w = st.w;
  const rCE = M.ceReturns(rho, w), rBH = M.ceReturns(rho, 1);
  const ceE = M.equityFromReturns(rCE, capital), bhE = M.equityFromReturns(rBH, capital);
  const f = baseline / capital, bhbE = M.bhbEquity(bars, capital, f);
  const bhw = M.bhbEquity(bars, capital, w);
  return { rho, w, rCE, rBH, ceE, bhE, bhbE, bhwE: bhw, ce: M.equityStats(ceE, capital), bh: M.equityStats(bhE, capital), bhb: M.equityStats(bhbE, capital), bhw: M.equityStats(bhw, capital) };
}
function strip(st) { const o = {}; for (const k of Object.keys(st)) if (!(st[k] instanceof Float64Array)) o[k] = st[k]; return o; }
function cfgFor(name, extra) { return Object.assign({}, K[name], extra || {}); }
function baselineOf(cfg) { return cfg.baseline !== undefined ? cfg.baseline : 50; }
function capitalOf(cfg) { return cfg.capital !== undefined ? cfg.capital : 100; }
module.exports = { E, M, K, M4, SEED0, ROOT, DATA, OUT, stats, loadFund, run, writeResult, ctl, strip, cfgFor, baselineOf, capitalOf, logRun, sha, checkRun };
