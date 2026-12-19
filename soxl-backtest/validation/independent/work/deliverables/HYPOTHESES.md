# HYPOTHESES.md (Phase 1: frozen before any strategy ran on a real price series)

This file, `flagged_bars.json` and the two engine files are hashed in `FREEZE.txt`. After that moment this file is never edited. Anything not listed here is exploratory and goes through `AMENDMENTS.md`.

## 0. State of knowledge at freeze (honest disclosure)
* Read: `spec/SPEC.md`, `data/DATA_NOTES.md`, `TASK.md`. Done: the Phase 0 data audit (`DATA_AUDIT.md`), which printed descriptive price statistics (daily returns, ranges, gaps, yearly first/last closes and min/max, SOXL against SOXX). I therefore know that SOXL's split-adjusted close goes 0.66 to 30.14 (a 46-fold rise with an enormous 2026 spike to 302 and collapse), that its worst falls were about -90% twice (2022 and 2026), and that buy-and-hold ends near 100 x 30.14 / 0.6425 = about $4,700 from a fresh $100. I have **not** run any CPT variant, any control or any statistic on a real price series. The engine (`work/code/lib/engine.js`) was tested only on hand-built and synthetic bars; the test script reads no data file.
* Prior beliefs (probabilities are my own, written before testing): fixed-baseline CPT underperforms buy-and-hold in final wealth (90%) and has a much smaller maximum drawdown (95%); its advantage over a constant-exposure control with the same average exposure is zero or negative (65%) and is not significant after multiple-testing adjustment (80%); results are fragile to execution assumptions that remove touch-and-bounce fills (65%); fixed per-trade costs at the $100 scale are damaging (75%); mechanics and look-ahead tests pass (90%).

## 1. Definitions (frozen)
* **Run**: `runBacktest(bars, cfg)` of `work/code/lib/engine.js`, a full pass over the given bars with `shareScale` from the file. Equity `E_t` = end-of-day `N*close + OCR + banked`. `capital` = starting value. `n` = bars used. Daily return `r_t = E_t/E_{t-1} - 1`, with `E_{-1} = capital` (so day 0 includes the opening purchase).
* **Metrics**: final value `E_{n-1}`; CAGR `= (E_{n-1}/capital)^(252/n) - 1`; running peak `P_t = max(capital, E_0..E_t)`; max drawdown `= max_t (P_t - E_t)/P_t`; under water on day t iff `E_t < P_t`, report the share of days and the longest spell in bars; Sharpe `= mean(r)/sd(r) * sqrt(252)`, risk-free 0 (the spec pays no interest on cash; real cash would earn interest, so every Sharpe is flattering to cash-heavy strategies relative to a real alternative); fills `=` buys + sells (init excluded); turnover `= sum(qty*price over fills) / mean(E) / (n/252)`; exposure `x_t = N_t*close_t/E_t`; **matched exposure** `w = mean_t x_t`.
* **Controls** (all frictionless, run on the same bars): CASH (value = capital); BH (all capital in shares at `open[0]`, held); **BHb** (the strategy's own initial split held, no trading: fraction `f = baseline/capital` in shares at `open[0]`, rest cash); **CEw** (daily-rebalanced constant exposure `w`: `r0 = w*(close0/open0 - 1)`, `r_t = w*(close_t/close_{t-1} - 1)`); **BHw** (static fraction `w` bought at `open[0]`); **PLC** (random-timing placebo, below).
* **Primary effect measure AEG** (annual excess growth, log points per year): `AEG = 252 * mean_t [ ln(1+r_t^strategy) - ln(1+r_t^CEw) ]` where CEw is matched to that strategy's own `w`. Positive means the strategy beat a no-skill constant-exposure account with the same average market exposure.
* **Inference**: Politis-Romano stationary bootstrap (circular, geometric block lengths) on the daily series of `d_t = ln(1+r^strat) - ln(1+r^CEw)`, mean block length `b = 20` (primary), sensitivities `b = 5` and `b = 60`; `B = 10,000` resamples; one-sided p for "AEG > 0" is `(1 + #{b: mean*_b - mean >= mean}) / (B+1)` (centred bootstrap), mirrored for "AEG < 0"; two-sided 95% CI by percentile of `mean*_b`. Autocorrelation-corrected effective sample size `ESS = n / (1 + 2*sum_{k=1}^{40} (1-k/41) rho_k)`.
* **Rolling starts**: windows `bars[s .. s+H-1]` for `s = 0, 21, 42, ...` with `s+H <= n`, `H in {252, 756, 1260}`; every window is a fresh run from `capital` (ATR warm-up restarts); window outcome = final value ratio; stationary bootstrap over windows with mean block `H/21` windows; window-level ESS with `K = ceil(H/21)` Bartlett lags.
* **Placebo PLC** for a strategy run: take its numbers of buys `n_b` and sells `n_s` and its dollar notionals in chronological order; draw `n_b` distinct days for buys and `n_s` distinct days for sells uniformly from bars `w+1..n-1`; execute at `open` of the day (sell first if both) with the same dollar amounts, capped by cash and shares; no income banking (it does not change equity). 2,000 draws, p = `(1 + #{placebo final >= actual final})/2001`.
* **Synthetic worlds** (all built from real bars by block resampling of whole bars as (open, high, low, close)/previous close, so gaps and ranges stay realistic; `mu_hat` and `sigma_hat` = mean and sd of the real close-to-close log returns, computed at run time, never tuned): **W-R** resampled bars with real drift kept (stationary bootstrap, mean block 20, 500 paths); **W-D0** log drift forced to 0 by multiplying every field of a bar by `exp(-mean log return of the drawn sample)` (applied once per path as a constant per-day tilt), mean block 1 and 20 (300 paths each); **W-D1** arithmetic drift 0, i.e. log drift `-sigma_hat^2/2`, block 1 and 20 (300 paths each); **W-MR** like W-D1 block 20 but with the close-to-close log returns replaced by an AR(1) series `r_t = phi r_{t-1} + e_t`, `phi = -0.15`, `e_t` drawn from the demeaned real returns rescaled by `sqrt(1-phi^2)`; each bar template is shifted multiplicatively so its close return equals `r_t` (200 paths). Seeds: `20261219 + k`.
* **Scenario data sets**: S0 as given; S1 the 13 rule-A bars of `flagged_bars.json` where the file uses Nasdaq values replaced by the Yahoo values (the 2 already-replaced bars stay); S2 bars from 2016-12-16 on (dual-sourced era; fresh run); S3 perturbation of the 1,706 Yahoo-only bars: each of open/high/low/close is multiplied by `1 + e`, `e` drawn at random (with replacement) from the observed Yahoo/Nasdaq relative differences on the overlap for that field, then `high = max(high, open, close)`, `low = min(low, open, close)`; 200 replications; S4 bars to 2025-12-31 (drop the unverifiable 2026 tail; fresh run); S6 the 28 `union` flagged bars deleted from the series (splice).
* **Run discipline**: every run on real data passes through the invariant checker (`lib/invariants.js`); in large synthetic batches a random 10% is checked and the exact number checked is logged. Every run is appended to `runs/runlog.jsonl`.

## 2. Trial registry (the complete list; counts are known)
**Named configurations** (spec defaults for every key not given). K0 `{}`; K1 `{fillOrder:'buyFirst', slippageBps:10}`; K2 `{baselineMode:'scaled'}`; K3 `{baselineMode:'scaled', baseline:70}`; K4 `{baselineMode:'scaled', baseline:70, incomeWhen:'nearHigh', incomeHighTol:0.05}`; K5 `{capital:10000, baseline:5000}`; K6 `{atrMethod:'wilder', atrWindow:20, M:0.8, buyFactorMode:'plus25', fillOrder:'sellFirst'}`; K7 `{rounding:'whole', incomeMode:'reinvested'}` (identical to reconcile R0..R7). **M4** = {K0, K2, K3, K4}, the four configurations the controls and inference are run on.
**2x2x2 factorial** F8: baseline {50, 70} x baselineMode {fixed, scaled} x incomeWhen {always, nearHigh}, tol 0.05, other keys default (8 runs; includes K0, K2, K3, K4).
**Parameter surface** F1 (fixed baseline, income always; 2,916 configs): `buyAtr {1.5, 2, 2.5}` x `sellAtr {0.25, 0.5, 0.75}` x `M {0.25, 0.5, 1}` x `atrWindow {10, 14, 20}` x `baseline {40, 50, 60}` x `atrMethod {simple, wilder}` x `buyFactorMode {ratio, plus25}` x `fillOrder {nearest, buyFirst, sellFirst}`. F2 = F1 crossed with `{fixed, scaled}` x `{always, nearHigh}` (11,664 configs, includes F1). Nothing is selected from them.
**Execution stress** (applied to each of M4, full sample S0): trade-through margin `m` in {0.25%, 0.5%, 1%, 2%}; fill probability `p` in {0.75, 0.5}, 200 seeds each; partial fill fraction `f` in {0.75, 0.5, 0.25}; one-bar information delay; no gap improvement (gap-through fills at the limit); re-quote after the first fill; fill order in {nearest, buyFirst, sellFirst}; whole-share-only versus hybrid at capital {100, 1,000, 10,000, 100,000} (baseline 50% of capital; K0 and K3 only). Total about 4 x 17 + 2 x 8 = 84 runs plus 1,600 seeded runs.
**Costs**: slippage per side in {0, 5, 10, 25, 50, 100, 250} bps and bisection to find the break-even in [0, 1,000] bps per side against each control; fixed cost per fill in {0, 0.01, 0.05, 0.10, 0.50, 1.00} dollars at capital 100 (and the same amounts scaled by capital/100 at 10,000 and 100,000), break-even by bisection in [0, 10] dollars; capital in {100, 1,000, 10,000, 100,000, 1,000,000} with baseline 50% of capital (K0 rules, hybrid rounding). Applied to M4.
**Rolling starts**: H in {252, 756, 1260}, monthly step 21, each of M4 plus BH, BHb, CEw: about 3 x 4 x 190 = 2,300 runs.
**Out-of-sample**: P1 = bars up to 2016-12-15 (1,706 bars), P2 = from 2016-12-16 (2,512 bars), each a fresh run; F1 surface in each (2 x 2,916 runs); M4 in each. **Supplementary funds** SOXX, QQQ, TQQQ (own `share_scale` columns; they end 2026-12-14): M4 and the F1 surface (3 x (4 + 2,916) runs).
**Synthetic worlds**: W-R 500, W-D0 (2 block lengths) 2 x 300, W-D1 (2) 2 x 300, W-MR 200 paths; each path run with M4, BH, BHb, CEw. G4 size test: 300 W-D1 (block 20) paths, bootstrap B = 400 each.
**Data scenarios**: S1, S2, S3 (200 reps), S4, S6 each with M4 and BH.
**Reconciliation**: R0..R7 on S0 (8 runs), produced before the statistical work and never changed.
**Placebo**: 2,000 draws for each of M4 (S0).
**Multiple-testing accounting**: the surface family for the White reality check, Romano-Wolf and deflated Sharpe has N = 2,916 (F1) and, in a second pass, N = 11,664 (F2). The set of one-sided "positive edge" p-values entering the confirmatory family for Holm adjustment is {G2 x 4, F3 x 4, E2}, 9 p-values, familywise alpha 0.05.

## 3. Hypotheses
Type C = confirmatory (pre-specified rule decides). Type X = exploratory/descriptive (reported, no verdict beyond the stated description). A verdict is **supported** if the stated condition holds, **refuted** if it clearly fails (for interval-based rules: the 95% interval lies wholly on the other side), **inconclusive** otherwise (interval straddles the threshold). Percentages in brackets are my prior probability that the hypothesis is supported.

### A. Mechanics and accounting
| id | statement and predicted direction | metric / data | decision rule | type |
|---|---|---|---|---|
| A1 | The engine reproduces the four worked examples of SPEC section 7. | `planOrders`, `incomeSplit`; hand data | every figure within 0.005 (absolute, displayed to cents) [95%] | C |
| A2 | Accounting and execution invariants hold on every day of every real-data run and on all checked synthetic runs. | `lib/invariants.js` (accounting identity, cash >= 0, shares >= 0, fills in bar range and respecting limits, fills only when touched, one buy and one sell per bar at most, banked never decreases, equity decomposition, income rule, scaled baseline, integer real shares in whole mode, no fill on bars 1..w) | zero violations in every run [90%] | C |
| A3 | A second, independently styled transcription of the spec agrees with the engine. | `lib/engine_ref.js` vs `engine.js`; 600 random synthetic paths and random configs (all options) plus R0..R7 on S0 | max relative difference over all outputs < 1e-10 [90%] | C |
| A4 | Hand-computed small paths (flat, rise, fall, V, gap-through buy and sell, both limits touched in each of the three orders, tie, health 0.5 +- epsilon, whole-share floor boundary, `shareScale` change, scaled baseline, near-high gate on and off, ATR simple vs Wilder, N=0, cash and sell caps) are matched. | `test_mechanics.js` | all assertions pass (tolerance 1e-9 relative) [90%] | C |
| A5 | The income cliff at H = 0.5 is immaterial to the headline: moving `incomeMinHealth` to 0.49 and 0.51 changes final value by less than 2%. | K0 and K2 on S0; also report the share of sells with Hf in [0.45, 0.55) | max abs relative change < 2% [75%] | C |
| A6 | ATR warm-up is correct: no order or fill occurs on bars 1..w; the first possible order is on bar w+1. | all F1 and named runs on S0 | zero fills with 0 < i <= w; ATR[w] equals the mean of TR[1..w] [95%] | C |
| A7 | Scaled baseline and near-high timing use only data through close[i-1]: B[i] and the gate do not change if bar i's prices change. | perturbation of bar i (all four fields), K2 and K4, S0, 100 days | zero change in B[i], gate, limits, order sizes [90%] | C |
| A8 | Share-count handling with `share_scale`: (i) at capital 100 the hybrid rule is fractional on every day; (ii) a split day changes no adjusted share count by itself; (iii) in whole mode every fill is an integer number of real shares (except cash/N clips). | K0, K5, K7 on S0 | (i) whole-flag days = 0 for K0; (ii) |shares_i - shares_{i-1}| = signed sum of that day's fills on 2015-05-20 and 2021-03-02; (iii) zero violations [90%] | C |

### B. Look-ahead and information leakage
| id | statement | metric / data | decision rule | type |
|---|---|---|---|---|
| B1 | A decision on day t does not change when any data after close[t-1] is altered (except the day-t prices the spec lets orders use to fill). | for 200 random days t (stratified by year) alter every field of every bar after t by random factors; compare days 0..t and fills up to t; configs K0, K2, K4, K6, K7 on S0 | byte-identical days and fills for 0..t in all 1,000 perturbations [90%] | C |
| B2 | Orders of day t (limits, quantities) do not depend on day-t high, low or close. | alter day t's high/low (keeping OHLC valid) and close; same 1,000 perturbations | limits and quantities of day t identical [90%] | C |
| B3 | Start-date hindsight: the sign of the K0 advantage over its matched control depends on the start date (the result is not start-date-independent). | rolling starts, H = 756, share of windows with positive window-level excess (K0 final ratio vs CEw final ratio) | share in [0.20, 0.80] [60%] | C |
| B4 | Hindsight in choosing SOXL: the sign of K0's AEG on SOXX and on TQQQ equals the sign on SOXL. | AEG of K0 vs CEw, S0-equivalent full sample of each fund | same sign on both [50%] | C |

### C. Execution assumptions (M4, S0; AEG against the frictionless matched control of the same configuration)
| id | statement | metric | decision rule | type |
|---|---|---|---|---|
| C1 | Requiring price to trade through the limit degrades results monotonically. | AEG at m = 0, 0.25%, 0.5%, 1%, 2% | AEG(m) <= AEG(0) for all m and AEG(2%) <= AEG(0) - 1 pp/yr, for at least 3 of the 4 configurations [70%] | C |
| C2 | A one-bar information delay is nearly harmless. | final value ratio delayed/base | abs change < 5% in all 4 configurations [65%] | C |
| C3 | Probabilistic fills (p = 0.5) lower final value. | mean over 200 seeds of final value / base | mean ratio < 0.95 and 95% interval over seeds excludes 1 for at least 3 of 4 configurations [50%] | C |
| C4 | Half-size partial fills change final value by less than 15%. | ratio (f = 0.5) | abs change < 15% in all 4 [60%] | C |
| C5 | Pricing gap-through fills at the limit instead of the open lowers AEG by at least 0.5 pp/yr. | AEG change | change <= -0.5 pp for at least 3 of 4 [60%] | C |
| C6 | The both-limits-touched convention matters little: spread of final values across nearest/buyFirst/sellFirst is under 3%; re-quoting after the first fill changes final value by under 5%. | (max-min)/mean over three orders; ratio for re-quote | both conditions in all 4 [55%] | C |
| C7 | Whole-share-only trading is infeasible or distorting at $100 and negligible at $100,000. | K0 (and K3) whole-only vs hybrid at capital 100, 1,000, 10,000, 100,000 (baseline 50%) | at 100: fraction of days with zero shares > 50% or final value differs by > 25%; at 100,000: differs by < 5% [70%] | C |

### D. Transaction costs
| id | statement | metric | decision rule | type |
|---|---|---|---|---|
| D1 | At 50 bps per side no configuration in M4 keeps a positive AEG against its matched control. | AEG(slippage 50 bps per side, applied to the strategy only; controls frictionless) | AEG(50) <= 0 for all four [70%]; break-even bps vs CEw, BHb, BH, CASH reported by bisection | C |
| D2 | A fixed cost of $0.05 per fill at $100 capital lowers K0's final value by more than 10%. | final(c=0.05)/final(c=0) - 1 | < -10% [60%]; break-even dollar cost vs BHb reported; mean fill notional reported | C |
| D3 | The result is scale-free in capital under hybrid rounding: K0's final value / capital at capital >= 10,000 is within +-10% of that at 100. | ratios at 1,000 .. 1,000,000 | max abs deviation < 10% for capital >= 10,000 [70%] | C |
| D4 | K0 trades often relative to its size: annual turnover between 0.5x and 5x equity; fills count reported. | turnover, fills, years | in [0.5, 5] [60%] | C |

### E. Overfitting and multiple testing
| id | statement | metric | decision rule | type |
|---|---|---|---|---|
| E1 | The card defaults are not extreme in the surface (consistent with not having been fitted). | percentile of K0 within F1 for Sharpe and for AEG (each config against its own matched control) | both percentiles in (10, 90) [65%] | C |
| E2 | After correcting for the 2,916-config surface there is no demonstrable positive edge over matched controls. | White reality check p and Romano-Wolf step-down (studentised mean AEG, stationary bootstrap b = 20, 2,000 resamples) on F1; second pass on F2 (RC only) | RC p >= 0.05 and zero RW rejections at 0.05 [60%] | C |
| E3 | The best Sharpe in the surface is not significant after deflation for 2,916 trials; neither is K0. | Bailey-Lopez de Prado deflated Sharpe (skew and kurtosis from the daily returns), N = 2,916 | DSR < 0.95 for both [75%] | C |
| E4a | Time out-of-sample: the sign of K0's AEG is the same in P1 (<= 2016-12-15) and P2 (>= 2016-12-16). | AEG per period | same sign [50%] | C |
| E4b | Surface persistence: AEG across the 2,916 configs is positively rank-correlated between P1 and P2. | Spearman rho | rho > 0 [65%] | C |
| E5 | No SOXL-specific tuning signature: the percentile of K0's AEG within F1 on SOXL does not exceed its percentile on SOXX, TQQQ and QQQ by more than 30 points. | percentiles | max (SOXL - other) <= 30 [70%] | C |

### F. Controls and attribution
| id | statement | metric | decision rule | type |
|---|---|---|---|---|
| F1 | Most of K0's shortfall against buy-and-hold in annual log growth is explained by lower exposure, not by trading timing. | (growth K0 - growth BH) split into (CEw - BH) and (K0 - CEw), growth = 252*mean ln(1+r) | |exposure part| / |total gap| > 0.8 [65%] | C |
| F2 | K0's trading P&L (final value minus BHb) is negative: selling into a long rally costs more than buying dips earns. | `E_T(K0) - E_T(BHb)`; also P(negative) over 500 W-R paths; split into buy-fill and sell-fill contributions | negative on S0 and negative in > 50% of W-R paths [65%] | C |
| F3 | Random-timing placebos with the same trade counts and sizes do worse than each of M4 (timing is non-random). Warning written in advance: the limit-fill construction places buys near bar lows and sells near highs, so this test is easy to pass and is weak evidence of skill. | placebo p-value per config | p < 0.05 for each of M4 [70%] | C |
| F4 | Scaled baseline adds exposure but not skill: AEG(K2) - AEG(K0) has a 95% interval containing 0. | stationary bootstrap on the difference of d_t | interval contains 0 [60%] | C |
| F5 | Near-high income gating raises final value: E_T(K4) >= E_T(K3); AEG difference interval reported. | final values, S0 | E_T(K4) >= E_T(K3) [55%] | C |
| F6 | Every M4 configuration ends above cash (final > capital) on S0, and below BH. | final values | both hold for all four [90%] | C |
| F7 | Fresh $100 stakes, with uncertainty: final value, CAGR, max drawdown, under-water share and longest spell, Sharpe, fills, turnover and exposure for M4, BH, BHb, CEw, CASH on S0, with 5/50/95 percentiles over W-R paths and over rolling windows. | table | descriptive | X |

### G. Statistical robustness
| id | statement | metric | decision rule | type |
|---|---|---|---|---|
| G1 | K0 beats buy-and-hold in fewer than half of the 756-bar rolling windows (and report 252 and 1260; also versus BHb and CEw). | share of windows, stationary bootstrap CI, ESS | one-sided bootstrap test of share >= 0.5 rejected at 5% [70%] | C |
| G2 | No M4 configuration demonstrates a positive AEG against its matched control. | one-sided p for AEG > 0 at b = 20 (primary), reported at b = 5, 60; Holm across the confirmatory family | supported if p >= 0.05 at all three b for a configuration; refuted if Holm-adjusted p < 0.05 at all three; else inconclusive [65%] | C |
| G3 | In zero-edge synthetic worlds the mean AEG of K0 is within +-1 pp/yr (execution assumptions create no spurious edge). | mean AEG over W-D0 and W-D1 (block 20) paths with 95% interval over paths | interval within [-1, +1] in both [55%] | C |
| G4 | The one-sided 5% bootstrap test is calibrated: its rejection rate on zero-edge paths (W-D1, block 20, 300 paths) is between 2% and 9%. | rejection rate | in [0.02, 0.09] [60%] | C |
| G5 | Power: in the mean-reverting world W-MR the mean AEG of K0 is positive and the test rejects in more than 50% of paths. | mean AEG; rejection rate (B = 400) | both [50%] | C |
| G6 | K0 draws down more than its matched constant-exposure control (dip buying adds exposure into crashes): MaxDD(K0) / MaxDD(CEw) > 1. Also report CVaR 5%, worst 21-, 63-, 252-bar returns. | ratio on S0 and median over W-R paths | ratio > 1 on S0 and median ratio > 1 [55%] | C |
| G7 | Regimes (trailing 252-bar SOXL return known at t-1: Up > +50%, Down < -30%, else Mid): K0's AEG is negative in Up and positive in Down. | AEG per regime, bootstrap CI | both signs as stated [55%] | C |
| G8 | Overlapping windows carry little independent information: window-level ESS for H = 756 is below 15 (against about 165 windows). | ESS | < 15 [70%] | C |
| G9 | Distribution of final value, CAGR and max drawdown on W-R paths, for the stakes table (F7). | percentiles | descriptive | X |

### H. Data quality sensitivity
| id | statement | metric | decision rule | type |
|---|---|---|---|---|
| H1 | Replacing the 13 Nasdaq-vs-Yahoo conflict bars by Yahoo values (S1) changes final value by under 1% for each of M4. | ratio S1/S0 | abs change < 1% for all four [80%] | C |
| H2 | Deleting the 28 flagged bars (S6) changes final value by under 10% for each of M4. | ratio S6/S0 | abs change < 10% [50%] | C |
| H3 | Perturbing the Yahoo-only years with the empirically observed vendor discrepancies (S3) moves final value by less than 3% (95% range of 200 reps). | percentile range of ratio | 2.5th..97.5th within +-3% for each of M4 [70%] | C |
| H4 | The sign of K0's AEG does not depend on dropping the dual-sourced boundary or the 2026 tail: it equals the S0 sign in S2 (start 2016-12-16) and in S4 (end 2025-12-31). | AEG signs | same in both [55%] | C |

## 4. Rules for deviations
Anything run that is not listed above (including any extra scenario, grid point, metric or fix to a bug found after freeze) is written into `AMENDMENTS.md` with the reason and the time and every result depending on it is labelled exploratory. Bugs found after freeze: fixed and rerun in full, with the old and new numbers both reported. The reconciliation outputs (R0..R7) are produced once, directly after mechanics verification, and are not changed afterwards even if a later bug is found; in that case a separate corrected file set is written next to them and the discrepancy is reported.
