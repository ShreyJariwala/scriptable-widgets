'use strict';
// SYNTHETIC price series for testing code paths. Not SOXL, not a forecast, not evidence about any
// real market. Prices are random draws from a seeded generator on real NYSE trading dates.
const { tradingDays } = require('../src/calendar');

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function gauss(rnd) {
  let u = 0, v = 0;
  while (u === 0) u = rnd();
  while (v === 0) v = rnd();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// opts: { n, seed, start, drift (daily), vol (daily), gapVol, jumpProb, jumpSize, startDate }
function makeSeries(opts) {
  const o = Object.assign({ n: 600, seed: 1, start: 20, drift: 0, vol: 0.04, gapVol: 0.01, jumpProb: 0.01, jumpSize: 0.2, startDate: '2010-03-11' }, opts);
  const rnd = mulberry32(o.seed);
  const dates = tradingDays(o.startDate, '2030-12-31').slice(0, o.n);
  const bars = [];
  let prevClose = o.start;
  for (const date of dates) {
    const gap = gauss(rnd) * o.gapVol;
    const open = prevClose * Math.exp(gap);
    let r = o.drift + gauss(rnd) * o.vol;
    if (rnd() < o.jumpProb) r += (rnd() < 0.5 ? -1 : 1) * o.jumpSize * rnd();
    const close = open * Math.exp(r);
    const ext = Math.abs(gauss(rnd)) * o.vol * 0.6;
    const high = Math.max(open, close) * Math.exp(ext * rnd());
    const low = Math.min(open, close) * Math.exp(-ext * rnd());
    bars.push({ date, open, high, low, close });
    prevClose = close;
  }
  return bars;
}

const SERIES = {
  rally: () => makeSeries({ seed: 11, drift: 0.004, vol: 0.035, n: 700 }),
  crash: () => makeSeries({ seed: 12, drift: -0.012, vol: 0.05, n: 500, start: 120 }),
  chop: () => makeSeries({ seed: 13, drift: 0, vol: 0.03, n: 800 }),
  whipsaw: () => makeSeries({ seed: 14, drift: 0, vol: 0.09, gapVol: 0.04, jumpProb: 0.05, n: 600 }),
  lowPriced: () => makeSeries({ seed: 15, drift: 0.001, vol: 0.05, n: 600, start: 0.5 }), // many shares -> whole-share branch
  slide: () => makeSeries({ seed: 16, drift: -0.006, vol: 0.06, n: 900, start: 300, jumpProb: 0.02 }),
};

module.exports = { makeSeries, SERIES, mulberry32 };
