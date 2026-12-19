'use strict';
const X = require('./exp');
const S = require('./stats');
const { M } = X;
function gridF1() {
  const out = [];
  for (const buyAtr of [1.5, 2, 2.5]) for (const sellAtr of [0.25, 0.5, 0.75]) for (const Mm of [0.25, 0.5, 1]) for (const atrWindow of [10, 14, 20]) for (const baseline of [40, 50, 60]) for (const atrMethod of ['simple', 'wilder']) for (const buyFactorMode of ['ratio', 'plus25']) for (const fillOrder of ['nearest', 'buyFirst', 'sellFirst'])
    out.push({ buyAtr, sellAtr, M: Mm, atrWindow, baseline, atrMethod, buyFactorMode, fillOrder });
  return out;
}
function gridF2() { const g = gridF1(), out = []; for (const bm of ['fixed', 'scaled']) for (const iw of ['always', 'nearHigh']) for (const c of g) out.push(Object.assign({}, c, { baselineMode: bm, incomeWhen: iw, incomeHighTol: 0.05 })); return out; }
// evaluate one config on bars: returns scalar results; keepD retains d-series and daily returns
function evalConfig(bars, cfg, rho, opts = {}) {
  const res = X.E.runBacktest(bars, cfg); X.stats.runs++;
  if (opts.check) { X.stats.checked++; const v = X.checkRun(bars, cfg, res); if (v.length) { X.stats.violations++; console.error('INVARIANT VIOLATION', JSON.stringify(cfg), v.slice(0, 2)); } }
  const capital = X.capitalOf(cfg), st = M.strategyStats(bars, res, capital);
  const rCE = M.ceReturns(rho, st.w); const d = M.dSeries(st.r, rCE);
  let firstFill = null; for (const f of res.fills) if (f.side !== 'init') { firstFill = f.i; break; }
  const o = { final: st.final, sharpe: st.sharpe, w: st.w, aeg: M.aeg(d), maxDD: st.maxDD, fills: st.fills, firstFill, wlen: cfg.atrWindow === undefined ? 14 : cfg.atrWindow, meanDaily: st.meanDaily, sdDaily: st.sdDaily };
  if (opts.keep) { o.d = d; o.r = st.r; }
  return o;
}
function genIdx(n, b, B, rng) { const idx = new Int32Array(B * n), tmp = new Int32Array(n); for (let r = 0; r < B; r++) { S.sbIndices(n, b, rng, tmp); idx.set(tmp, r * n); } return idx; }
function bootMeans(d, idx, n, B) { const bm = new Float64Array(B); for (let r = 0; r < B; r++) { let s = 0; const o = r * n; for (let t = 0; t < n; t++) s += d[idx[o + t]]; bm[r] = s / n; } return bm; }
// White reality check (plain and studentised) + Romano-Wolf stepdown (one-sided, positive). dList: array of Float64Array (same length n)
function realityCheck(dList, B, b, rng, wantRW) {
  const K = dList.length, n = dList[0].length, idx = genIdx(n, b, B, rng);
  const means = new Float64Array(K), sdK = new Float64Array(K);
  let T = -Infinity, V = -Infinity, bestK = -1;
  const maxT = new Float64Array(B).fill(-Infinity), maxV = new Float64Array(B).fill(-Infinity);
  const Tstar = wantRW ? new Float32Array(K * B) : null;
  for (let k = 0; k < K; k++) {
    const d = dList[k]; means[k] = S.mean(d);
    const bm = bootMeans(d, idx, n, B); sdK[k] = S.sd(bm) || 1e-300;
    const tk = means[k] / sdK[k]; if (tk > T) { T = tk; bestK = k; }
    const vk = Math.sqrt(n) * means[k]; if (vk > V) V = vk;
    for (let r = 0; r < B; r++) { const c = bm[r] - means[k]; const ts = c / sdK[k]; if (ts > maxT[r]) maxT[r] = ts; const vs = Math.sqrt(n) * c; if (vs > maxV[r]) maxV[r] = vs; if (Tstar) Tstar[k * B + r] = ts; }
  }
  let geT = 0, geV = 0; for (let r = 0; r < B; r++) { if (maxT[r] >= T) geT++; if (maxV[r] >= V) geV++; }
  const out = { K, B, b, bestK, bestMeanAnnual: 252 * means[bestK], bestT: T, pRC_studentised: (1 + geT) / (B + 1), pRC_white: (1 + geV) / (B + 1) };
  if (wantRW) {
    const order = Array.from({ length: K }, (_, i) => i).sort((a, c) => (means[c] / sdK[c]) - (means[a] / sdK[a]));
    const cur = new Float64Array(B).fill(-Infinity); const padj = new Float64Array(K);
    for (let j = K - 1; j >= 0; j--) { const k = order[j]; for (let r = 0; r < B; r++) { const v = Tstar[k * B + r]; if (v > cur[r]) cur[r] = v; } const tj = means[k] / sdK[k]; let c = 0; for (let r = 0; r < B; r++) if (cur[r] >= tj) c++; padj[j] = (1 + c) / (B + 1); }
    for (let j = 1; j < K; j++) if (padj[j] < padj[j - 1]) padj[j] = padj[j - 1];
    out.rwRejections05 = 0; for (let j = 0; j < K; j++) if (padj[j] < 0.05) out.rwRejections05++;
    out.rwMinAdjP = padj[0]; out.rwTopT = means[order[0]] / sdK[order[0]];
    out.tStats = Array.from(means, (m, k) => m / sdK[k]);
  }
  return out;
}
// Deflated Sharpe ratio (Bailey & Lopez de Prado 2014); SRs are per-period (daily, non-annualised)
function deflatedSharpe(srHat, T, skew, kurt, srVarAcrossTrials, N) {
  const g = 0.5772156649015329;
  const sr0 = N > 1 ? Math.sqrt(srVarAcrossTrials) * ((1 - g) * S.normInv(1 - 1 / N) + g * S.normInv(1 - 1 / (N * Math.E))) : 0;
  const denom = Math.sqrt(1 - skew * srHat + (kurt - 1) / 4 * srHat * srHat);
  return { sr0, dsr: S.normCdf((srHat - sr0) * Math.sqrt(T - 1) / denom) };
}
module.exports = { gridF1, gridF2, evalConfig, realityCheck, deflatedSharpe, genIdx, bootMeans };
