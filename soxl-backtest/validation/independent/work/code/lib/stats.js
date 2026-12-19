'use strict';
// Own statistics (no dependencies).
function mean(a) { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]; return s / a.length; }
function variance(a, ddof = 1) { const m = mean(a); let s = 0; for (let i = 0; i < a.length; i++) { const d = a[i] - m; s += d * d; } return s / (a.length - ddof); }
function sd(a, ddof = 1) { return Math.sqrt(variance(a, ddof)); }
function skewKurt(a) { const m = mean(a), n = a.length; let s2 = 0, s3 = 0, s4 = 0; for (let i = 0; i < n; i++) { const d = a[i] - m; s2 += d * d; s3 += d * d * d; s4 += d * d * d * d; } s2 /= n; s3 /= n; s4 /= n; return { skew: s3 / Math.pow(s2, 1.5), kurt: s4 / (s2 * s2) }; }
function quantile(arr, p) { const s = Float64Array.from(arr).sort(); if (!s.length) return NaN; const k = (s.length - 1) * p, lo = Math.floor(k), hi = Math.ceil(k); return s[lo] + (s[hi] - s[lo]) * (k - lo); }
function quantiles(arr, ps) { const s = Float64Array.from(arr).sort(); return ps.map(p => { const k = (s.length - 1) * p, lo = Math.floor(k), hi = Math.ceil(k); return s[lo] + (s[hi] - s[lo]) * (k - lo); }); }
// normal cdf / inverse (Acklam-type rational approximation refined by one Halley step)
function erf(x) { const t = 1 / (1 + 0.3275911 * Math.abs(x)); const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); return x >= 0 ? y : -y; }
function normCdf(x) { // high-accuracy via complementary erf series (W. J. Cody style simplified): use continued fraction for tails
  if (x < -8) return 0; if (x > 8) return 1;
  const sign = x < 0 ? -1 : 1, ax = Math.abs(x) / Math.SQRT2;
  // erfc via Numerical Recipes erfccheb-like Chebyshev
  const z = ax, t = 2 / (2 + z);
  const ty = 4 * t - 2;
  const cof = [-1.3026537197817094, 6.4196979235649026e-1, 1.9476473204185836e-2, -9.561514786808631e-3, -9.46595344482036e-4, 3.66839497852761e-4, 4.2523324806907e-5, -2.0278578112534e-5, -1.624290004647e-6, 1.303655835580e-6, 1.5626441722e-8, -8.5238095915e-8, 6.529054439e-9, 5.059343495e-9, -9.91364156e-10, -2.27365122e-10, 9.6467911e-11, 2.394038e-12, -6.886027e-12, 8.94487e-13, 3.13092e-13, -1.12708e-13, 3.81e-16, 7.106e-15, -1.523e-15, -9.4e-17, 1.21e-16, -2.8e-17];
  let d = 0, dd = 0;
  for (let j = cof.length - 1; j > 0; j--) { const tmp = d; d = ty * d - dd + cof[j]; dd = tmp; }
  const erfc = t * Math.exp(-z * z + 0.5 * (cof[0] + ty * d) - dd);
  return sign > 0 ? 1 - 0.5 * erfc : 0.5 * erfc;
}
function normInv(p) {
  if (p <= 0) return -Infinity; if (p >= 1) return Infinity;
  const a = [-3.969683028665376e+01, 2.209460984245205e+02, -2.759285104469687e+02, 1.383577518672690e+02, -3.066479806614716e+01, 2.506628277459239e+00],
    b = [-5.447609879822406e+01, 1.615858368580409e+02, -1.556989798598866e+02, 6.680131188771972e+01, -1.328068155288572e+01],
    c = [-7.784894002430293e-03, -3.223964580411365e-01, -2.400758277161838e+00, -2.549732539343734e+00, 4.374664141464968e+00, 2.938163982698783e+00],
    d = [7.784695709041462e-03, 3.224671290700398e-01, 2.445134137142996e+00, 3.754408661907416e+00];
  const pl = 0.02425; let x;
  if (p < pl) { const q = Math.sqrt(-2 * Math.log(p)); x = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  else if (p > 1 - pl) { const q = Math.sqrt(-2 * Math.log(1 - p)); x = -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  else { const q = p - 0.5, r = q * q; x = (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1); }
  // one Halley refinement
  const e = normCdf(x) - p, u = e * Math.sqrt(2 * Math.PI) * Math.exp(x * x / 2);
  return x - u / (1 + x * u / 2);
}
// stationary bootstrap indices (Politis-Romano): fills Int32Array idx (length n) for a given rng and mean block length b
function sbIndices(n, b, rng, idx) {
  const p = 1 / b; idx[0] = Math.floor(rng() * n);
  for (let t = 1; t < n; t++) idx[t] = (rng() < p) ? Math.floor(rng() * n) : (idx[t - 1] + 1 === n ? 0 : idx[t - 1] + 1);
  return idx;
}
// bootstrap distribution of the mean of x under the stationary bootstrap
function sbMeans(x, b, B, rng) {
  const n = x.length, idx = new Int32Array(n), out = new Float64Array(B);
  for (let r = 0; r < B; r++) { sbIndices(n, b, rng, idx); let s = 0; for (let t = 0; t < n; t++) s += x[idx[t]]; out[r] = s / n; }
  return out;
}
// one- and two-sided inference on the mean of x
function sbTest(x, b, B, rng) {
  const m = mean(x), means = sbMeans(x, b, B, rng);
  let ge = 0, le = 0; for (let r = 0; r < B; r++) { const c = means[r] - m; if (c >= m) ge++; if (c <= m) le++; }
  const [lo, hi] = quantiles(means, [0.025, 0.975]);
  return { mean: m, pPos: (1 + ge) / (B + 1), pNeg: (1 + le) / (B + 1), ci: [lo, hi], seBoot: sd(means) };
}
function autocorr(x, k) { const m = mean(x), n = x.length; let c0 = 0, ck = 0; for (let t = 0; t < n; t++) { const d = x[t] - m; c0 += d * d; if (t + k < n) ck += d * (x[t + k] - m); } return ck / c0; }
function ess(x, K = 40) { const n = x.length; let s = 0; for (let k = 1; k <= Math.min(K, n - 2); k++) s += (1 - k / (K + 1)) * autocorr(x, k); const f = 1 + 2 * s; return n / Math.max(f, 1e-9); }
function rankArr(a) { const idx = a.map((v, i) => [v, i]).sort((x, y) => x[0] - y[0]); const r = new Array(a.length); let i = 0; while (i < idx.length) { let j = i; while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++; const avg = (i + j) / 2 + 1; for (let k = i; k <= j; k++) r[idx[k][1]] = avg; i = j + 1; } return r; }
function spearman(a, b) { const ra = rankArr(a), rb = rankArr(b), ma = mean(ra), mb = mean(rb); let sab = 0, saa = 0, sbb = 0; for (let i = 0; i < ra.length; i++) { sab += (ra[i] - ma) * (rb[i] - mb); saa += (ra[i] - ma) ** 2; sbb += (rb[i] - mb) ** 2; } return sab / Math.sqrt(saa * sbb); }
function percentileRank(arr, v) { let lt = 0, eq = 0; for (const x of arr) { if (x < v) lt++; else if (x === v) eq++; } return 100 * (lt + 0.5 * eq) / arr.length; }
function bisect(f, lo, hi, iters = 50) { // f(lo) and f(hi) of opposite sign; returns root or null
  let flo = f(lo), fhi = f(hi); if (flo === 0) return lo; if (fhi === 0) return hi; if (flo * fhi > 0) return null;
  for (let i = 0; i < iters; i++) { const mid = 0.5 * (lo + hi), fm = f(mid); if (fm === 0) return mid; if (fm * flo < 0) { hi = mid; fhi = fm; } else { lo = mid; flo = fm; } }
  return 0.5 * (lo + hi);
}
module.exports = { mean, variance, sd, skewKurt, quantile, quantiles, normCdf, normInv, sbIndices, sbMeans, sbTest, autocorr, ess, spearman, rankArr, percentileRank, bisect };
