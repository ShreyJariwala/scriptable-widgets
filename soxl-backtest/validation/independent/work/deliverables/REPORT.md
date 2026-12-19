# REPORT: independent validation of the SOXL core-position-trading (CPT) strategies

Author: independent quantitative researcher (Claude), working only from `spec/SPEC.md`, `data/` and `TASK.md`. Date of work: 2026-12-19 (UTC).
Everything is in `work/deliverables/`; the code is in `work/code/` (commands in `work/code/README.md`). Every number below comes from a file in `work/deliverables/results/` and from a logged run (`runs/runlog.jsonl`).

Labels used throughout: **registered** = in the frozen `HYPOTHESES.md` (sha256 9b87c839...fd2d6, frozen 2026-12-19T12:39:31Z, before any strategy ran on a real price). **Exploratory** = decided after seeing registered results (amendment A2) and never used to change a registered verdict.

---

## 1. Summary for a non-specialist (one page)

**What was asked.** Build the trading rules in the specification from scratch, test them on 16.7 years of daily SOXL prices (a leveraged semiconductor fund), and find out whether the rules do anything useful, whether the test machinery is right, and where it can fail. I was given the rules and the prices but no one's results, and I wrote my predictions down and froze them before testing.

**What the rules do.** The strategy aims to hold a target dollar amount of the fund ("baseline"). Each day it places one standing buy order below, and one standing sell order above, a reference price (the price at which the shares it holds would be worth exactly the target), with distances and sizes set by recent volatility. When a sell order fills, up to half the proceeds can go into a "banked income" pot that is never reinvested, depending on how much cash the account holds. The bank pays no interest in the model. Four versions were studied: the card's original fixed-baseline version (K0), and three "scaled" versions in which the target grows or shrinks with the account (K2 baseline 50%; K3 baseline 70%; K4 = K3 plus a rule that only banks income near an equity high).

**What happened to $100 invested from 2010-03-11 to 2026-12-15** (full table in section 3):

| | final value | per year | worst fall from a peak | share of days below the previous peak |
|---|---|---|---|---|
| Buy and hold SOXL | $4,691 | 25.8% | -90.5% | 94% |
| K0 (card, fixed baseline) | $570 | 11.0% | -34.5% | 91% (longest stretch 553 trading days, about 2.2 years) |
| K2 (scaled, 50%) | $281 | 6.4% | -31.9% | 94% |
| K3 (scaled, 70%) | $5,632 | 27.2% | -73.5% | 93% |
| K4 (scaled, 70%, income near highs) | $5,604 | 27.2% | -75.8% | 93% |
| Cash | $100 | 0% | 0% | n/a |

Of K0's $570, $525 is banked income and only about $45 is in the market at the end. K0 held on average only 20% of its account in the fund (K3 and K4: about 65%); that low exposure, not clever timing, explains most of why K0 lags buy-and-hold (88.9% of the growth gap, registered test F1).

**Does it beat just holding the same average amount of the fund?** On the registered measure, no configuration does: all four end below a simple account that holds the same average fraction of the fund every day ($721, $473, $6,998, $7,179 for K0, K2, K3, K4). Correcting for the roughly 2,900 parameter settings I looked at (and 11,664 in a wider family) there is no demonstrable edge. **But that registered yardstick is itself biased** against any strategy whose exposure varies over time. In fake worlds with no edge by construction it already shows -0.5 to -2.7 percentage points per year, and in a world with planted mean reversion it still failed to detect K0 (5.5% rejection, the false-alarm rate). I therefore also ran an exploratory fairer yardstick: it says K0's trading itself adds about nothing (+0.09 points a year, 95% interval -0.06 to +0.24), and that this "nothing" depends on the optimistic assumption that a limit order fills whenever the price merely touches it (if the price must trade 1% through the limit, the effect becomes -0.25 points a year).

**Where it is fragile.** (1) Results depend on one price history that includes a spike from 42 to 302 and a collapse back to 30 in 2026 that I cannot verify; without 2026, K3 ends at $4,844 against buy-and-hold's $6,542, so K3's apparent win over buy-and-hold is a feature of where the sample ends. (2) K3 reacts violently to tiny changes (baseline 68 instead of 70 gives $3,226 instead of $5,632). (3) The model assumes fractional-share limit orders and zero costs. At $100, a fixed cost of 5 cents per trade removes 19% of K0's final value (the average trade is $1.45), and with whole shares only the strategy turns into a different one (K0: $1,533, drawdown 77%). (4) 40% of the price history comes from a single data vendor, with noisier opening prices.

**What the machinery check found.** My implementation matches a second, separately written one exactly on 600 random paths and on the eight reconciliation configurations; accounting checks pass in about 33,000 run-level checks (some configurations are checked twice; the exceptions are four runs of an execution-stress model that is invalid by construction); perturbation tests found no look-ahead. Of 47 hypotheses with a decision rule, 27 were supported, 17 refuted and 3 inconclusive (a "refuted" is often a prediction that the strategy would do *worse*, so these counts do not score the strategy).

**What this does not show.** It does not show that these strategies make money going forward, nor that they cannot. It is one historical path; the intervals around the key effect are wide (K0's registered annual excess growth is -1.4 points with a 95% interval of -6.0 to +3.3); and the benchmark that was registered is flawed. No recommendation to trade is made or implied.

---

## 2. Scope, independence and process

* Read: `TASK.md`, `spec/SPEC.md`, `data/DATA_NOTES.md`, all files under `data/`. Nobody's results were given to me and I did not look for any.
* Order of work: Phase 0 data audit (no strategy run) -> implementation tested only on hand-built and synthetic bars -> **freeze** of `HYPOTHESES.md` (plus the trial registry in its section 2) -> mechanics verification -> reconciliation outputs R0..R7 -> registered tests in the order A, B, C, D, F, G, E, H -> exploratory work (A2) -> this report.
* The run log (`runs/runlog.jsonl`, 414 lines) shows the first strategy run on real prices (reconciliation) at 12:41:46Z, after the freeze at 12:39:31Z. `engine.js`, `engine_ref.js`, `test_mechanics.js`, `HYPOTHESES.md`, `DATA_AUDIT.md` and `flagged_bars.json` still match their frozen hashes; `invariants.js` does not (amendment A1, section 9).
* State of knowledge at freeze (disclosed in `HYPOTHESES.md` section 0): I had seen descriptive price statistics, including that buy-and-hold from a fresh $100 ends near $4,700, but no strategy result.
* Not independent of me: the engine, the second transcription (`engine_ref.js`), the invariant checker and the tests were all written by the same author and share my reading of the spec. Agreement between them proves transcription consistency, not that my reading of the spec is the intended one. Real independence will come only from the planned reconciliation against the other team's engine (section 12).
* Prior beliefs written before testing versus outcomes:

| prior (probability) | outcome |
|---|---|
| CPT underperforms buy-and-hold in final wealth (90%) | K0 and K2 yes; **K3 and K4 end above buy-and-hold** (F6) |
| much smaller max drawdown than buy-and-hold (95%) | K0, K2 yes (35%, 32% vs 90.5%); K3/K4 only modestly (73.5%, 75.8%) |
| no advantage over matched constant exposure (65%), not significant after multiple testing (80%) | yes on the registered measure; the measure is biased (section 6) |
| fragile to removing touch-and-bounce fills (65%) | **wrong for K0** (final changes at most 1.4% with a 2% trade-through margin); true for K3/K4 (-12% to -14%); opposite sign for K2 (+60%) |
| fixed per-trade costs at $100 are damaging (75%) | yes |
| mechanics and look-ahead tests pass (90%) | yes, except the invalid C5 stress model |
| deflated Sharpe fails for the best of the surface (75%, E3) | **wrong**: it passes (0.995) because it mostly tests market exposure |

---

## 3. What the strategies actually did on the real series (F7, descriptive)

Notation. K0, K2, K3, K4: the four configurations (section 1); BH: buy and hold all capital at the first open; BHb: hold the strategy's own opening split (50% or 70% in the fund) with no trading; CEw: account rebalanced daily to a constant fraction w of the fund, w = the strategy's own average exposure; AEG: annual excess log growth of the strategy over CEw, in percentage points a year (negative = the strategy grew less than CEw); S0..S6: data scenarios, S0 is the file as given; P1/P2: before / from 2016-12-16; W-R, W-D0, W-D1, W-MR: synthetic worlds built from resampled real bars (section 6); b: mean bootstrap block length in days; ESS: effective sample size.

**T1. Fresh $100, S0 (2010-03-11 to 2026-12-15, 4,218 bars)**

| row | final $ | CAGR | max DD | days under water | longest spell (bars) | Sharpe | fills | turnover x/yr | avg exposure |
|---|---|---|---|---|---|---|---|---|---|
| K0 | 570.43 | 11.0% | 34.5% | 91% | 553 | 0.66 | 1907 | 0.52 | 19.9% |
| K2 | 280.80 | 6.4% | 31.9% | 94% | 1043 | 0.51 | 1138 | 0.26 | 15.1% |
| K3 | 5632.01 | 27.2% | 73.5% | 93% | 705 | 0.71 | 916 | 1.42 | 65.1% |
| K4 | 5604.43 | 27.2% | 75.8% | 93% | 704 | 0.70 | 914 | 1.56 | 66.9% |
| K1 | 567.13 | 10.9% | 35.0% | 91% | 553 | 0.65 | 1915 | 0.53 | 20.1% |
| K5 (capital $10,000) | 57187.76 (=571.9 x $100) | 11.0% | 34.9% | 91% | 556 | 0.65 | 1716 | 0.47 | 20.5% |
| K6 | 546.05 | 10.7% | 34.0% | 91% | 556 | 0.66 | 1493 | 0.62 | 19.5% |
| K7 | 1532.86 | 17.7% | 76.8% | 95% | 1247 | 0.58 | 52 | 0.08 | 54.8% |
| BH (all in at the first open) | 4691.05 | 25.8% | 90.5% | 94% | 1074 | 0.72 | 0 | 0 | 100% |
| BHb for K0 and K2: 50% of the account held, no trading | 2395.53 | 20.9% | 89.8% | 94% | 1074 | 0.65 | 0 | 0 | |
| BHb for K3 and K4: 70% held, no trading | 3313.74 | 23.3% | 90.2% | 94% | 1074 | 0.69 | 0 | 0 | |
| CEw matched to K0 (w = 19.9%) | 720.85 | 12.5% | 30.2% | 90% | 554 | 0.72 | daily | | 19.9% |
| CEw matched to K2 (w = 15.1%) | 472.95 | 9.7% | 23.5% | 90% | 553 | 0.72 | daily | | 15.1% |
| CEw matched to K3 (w = 65.1%) | 6997.59 | 28.9% | 74.7% | 92% | 669 | 0.72 | daily | | 65.1% |
| CEw matched to K4 (w = 66.9%) | 7179.41 | 29.1% | 75.8% | 92% | 670 | 0.72 | daily | | 66.9% |
| CASH | 100.00 | 0.0% | 0.0% | 0% | 0 | n/a | 0 | 0 | 0% |

Reading guide. "Under water" = the account is below its own previous peak (including the starting $100). K0's banked income sits idle: of K0's final $570.43, $525.49 is banked, $7.8 is cash and $37.1 is stock (1.23 adjusted shares at $30.14). K5 is K0 on a $10,000 account: the result per dollar is the same to 0.3%. K7 (whole shares, income reinvested) makes 52 trades in 16.7 years, none of them purchases.

**Uncertainty.** The real path is one draw. These tables show how much the same rules vary over other plausible paths and over other start dates.

**T2. Uncertainty from 500 W-R paths (stationary bootstrap of whole real bars, mean block 20, real drift kept); 5th / 50th / 95th percentile**

| row | final $ | CAGR | max DD | share of paths with positive AEG | median MaxDD(K)/MaxDD(CEw) |
|---|---|---|---|---|---|
| BH | 21 / 5219 / 1.4M | -9% / 27% / 77% | 83% / 95% / 100% | | |
| K0 | 192 / 531 / 854 | 4.0% / 10.5% / 13.7% | 19% / 36% / 70% | 42% | 1.27 |
| K2 | 104 / 279 / 899 | 0.2% / 6.3% / 14.0% | 21% / 33% / 53% | 26% | 1.67 |
| K3 | 201 / 5191 / 194580 | 4.3% / 26.6% / 57.2% | 64% / 79% / 92% | 1% | 1.00 |
| K4 | 192 / 5881 / 224108 | 4.0% / 27.6% / 58.6% | 65% / 81% / 95% | 1% | 1.00 |
| CEw matched to K0 | 239 / 564 / 1245 | 5.3% / 10.9% / 16.3% | 17% / 28% / 53% | | |
| CEw matched to K2 | 173 / 335 / 1001 | 3.3% / 7.5% / 14.8% | 15% / 20% / 30% | | |
| CEw matched to K3 | 320 / 6903 / 240885 | 7.2% / 28.8% / 59.2% | 63% / 78% / 91% | | |
| CEw matched to K4 | 251 / 7547 / 279276 | 5.7% / 29.5% / 60.6% | 65% / 81% / 94% | | |

**T3. Rolling fresh starts, step 21 bars (5th / 50th / 95th percentile of the final-value ratio and of max drawdown)**

| horizon | windows | K0 ratio | K0 max DD | K3 ratio | K3 max DD | BH ratio | K0 beats BH | K0 beats BHb | K0 beats CEw | K2 beats CEw | K3 beats CEw | K4 beats CEw |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 252 | 189 | 0.78 / 1.35 / 1.87 | 10% / 25% / 55% | 0.62 / 1.41 / 2.73 | 16% / 38% / 67% | 0.38 / 1.55 / 3.93 | 45% (p 0.234) | 59% | 90% | 32% | 10% | 11% |
| 756 | 165 | 1.38 / 1.91 / 2.58 | 19% / 34% / 58% | 1.09 / 2.53 / 4.55 | 36% / 55% / 75% | 0.72 / 3.18 / 6.48 | 30% (p 0.044) | 46% | 73% | 22% | 1% | 2% |
| 1260 | 141 | 1.97 / 2.44 / 3.21 | 20% / 33% / 56% | 1.78 / 3.98 / 10.54 | 46% / 61% / 75% | 1.27 / 4.88 / 20.56 | 25% (p <0.001) | 42% | 72% | 4% | 0% | 0% |

Window-level effective sample size (Bartlett, lags = ceil(H/21)), amendment A3:

| horizon | windows | ESS ln(final ratio): BH / K0 / K2 / K3 / K4 | ESS ln(final ratio / BH): K0 / K2 / K3 / K4 | ESS of ln(K / CEw): K0 / K2 / K3 / K4 | non-overlapping windows that fit |
|---|---|---|---|---|---|
| 252 | 189 | 27.8 / 27.7 / 27.8 / 27.9 / 27.7 | 28.7 / 28.0 / 27.3 / 27.5 | 50.4 / 46.7 / 34.5 / 35.2 | 16 |
| 756 | 165 | 13.9 / 18.9 / 20.0 / 17.6 / 17.9 | 11.9 / 12.5 / 9.7 / 9.3 | 60.6 / 40.0 / 9.9 / 10.3 | 5 |
| 1260 | 141 | 9.5 / 17.7 / 13.1 / 13.6 / 14.2 | 8.0 / 8.6 / 6.1 / 6.0 | 54.1 / 31.2 / 4.7 / 4.9 | 3 |

Reading guide: starting dates matter enormously. A fresh 3-year (756-bar) start in SOXL gives buy-and-hold between 0.72x and 6.5x (5th to 95th percentile). K0 gives 1.4x to 2.6x. K0 beats buy-and-hold in 30% of 3-year windows and 25% of 5-year windows, but beats its matched constant-exposure control in 73% and 72% of them, while on the full sample it is below that control (final $570 vs $721). K3 and K4 beat their matched control in 10-11% of 1-year windows and in at most 2% of 3- and 5-year windows.

---

## 4. All 49 frozen hypotheses: verdict and evidence

Verdict key: **S** supported, **R** refuted, **I** inconclusive; the decision rule is the one frozen in `HYPOTHESES.md` section 3. "Descriptive" = type X, no verdict. Confirmatory total 47: **27 S, 17 R, 3 I**. Several hypotheses predicted that the strategy would do worse, so "supported" is not good news for the strategy and "refuted" is not bad news for it.

| id | statement (short) | rule (short) | verdict | evidence |
|---|---|---|---|---|
| A1 | engine reproduces the four worked examples of SPEC 7 | every figure within 0.005 | **S** | all four examples reproduced (E 50, limits 42/52, T 400, buy 9, sell 7; 47.85/49.85; budget 228.57, buy 5; income 182.98); `test_mechanics.js` |
| A2 | invariants hold in every run | zero violations | **R** (as written) | 0 violations in every spec-faithful run: 20 core + 3,304 sampled surface + 204 rolling + 760 worlds + 240 exec (except C5) + 67 costs + 60 data + 385 exploratory run-level checks, plus the completion run `check_all.js`: all 11,664 F2 configurations on S0 (F1 is inside F2), F1 on each of the two sub-periods and the three other funds (5 x 2,916) and all 1,980 rolling-window runs, 0 violations. **4 violations**, one per M4 config, all in the C5 stress model (fill at the limit even when the open gaps through it, so some fills fall outside the bar's range by construction). The rule says zero, so refuted as written; the engine itself is not at fault. |
| A3 | second transcription agrees | max relative difference < 1e-10 | **S** | 600 random synthetic paths with random options plus 200 huge-M paths: max relative difference 0; R0..R7 on the real file: 0 |
| A4 | hand-computed small paths | all assertions pass | **S** | 172 + 13 assertions pass; mutation test: 19 of 20 injected bugs caught, the survivor ("sell not capped at N") is masked by a fill-time clip (equivalent mutant) |
| A5 | income cliff at H = 0.5 immaterial | moving it to 0.49/0.51 changes final value < 2% | **S** | K0 -0.09% / +0.36%; K2 0.00% (no sell has Hf in [0.45, 0.55)); 77 of 1,093 K0 sells (7.0%) lie in [0.45, 0.55) and 893 pay income |
| A6 | ATR warm-up: first order on bar w+1 | zero fills on bars 1..w | **S** | 0 fills on bars 1..w in 8 named runs and all 2,916 surface configs; first K0 fill on bar 15 (w = 14) |
| A7 | scaled baseline and near-high gate use data through close[i-1] only | zero change when bar i changes | **S** | 1,020 perturbations, 0 differences |
| A8 | share_scale handling | whole-flag days 0; split days; integer real fills | **S** | K0: whole-flag days 0 of 4,217 (max 3.03 real shares held); K5 (10,000): 3,890 days whole; both split days change the share count by exactly the day's fills (0); K7: 0 non-integer real fills in 53 |
| B1 | decisions on day t unchanged by data after close[t-1] | byte-identical days and fills | **S** | 1,020 perturbations (204 days x K0, K2, K4, K6, K7), 0 differences |
| B2 | day-t orders do not depend on day-t high, low, close | limits and sizes identical | **S** | 1,020 perturbations, 0 differences, 260 limit/size comparisons of fill days |
| B3 | sign of K0's advantage over its control depends on start date | share of 756-bar windows with positive excess in [0.20, 0.80] | **S** | 73.3% of 165 windows (95% CI 63-82%); AEG > 0 in 73%; yet the full-sample AEG is -1.40 points |
| B4 | K0's AEG has the same sign on SOXX and TQQQ as on SOXL | same sign on both | **R** | K0 AEG: SOXL -1.40, SOXX -0.49 (same sign), TQQQ +0.19 and QQQ +0.02 (opposite); the magnitudes outside SOXL are small |
| C1 | trade-through margin degrades results monotonically | AEG(2%) <= AEG(0) - 1 point in >= 3 of 4 | **R** | 0 of 4. K0 -0.08, K2 **+2.80**, K3 -0.79, K4 -0.87 points (T6) |
| C2 | one-bar delay is nearly harmless | all within 5% | **S** | final ratios 0.982, 0.994, 0.998, 1.014 |
| C3 | fill probability 0.5 lowers final value | mean ratio < 0.95 and CI excludes 1 in >= 3 of 4 | **R** | mean ratios K0 1.057, K2 **1.618**, K3 0.991, K4 1.002 (200 seeds each) |
| C4 | half-size partial fills change final < 15% | all four | **R** | f = 0.5: K0 1.054, K2 **1.736**, K3 0.978, K4 0.984 |
| C5 | fills at the limit instead of the open on a gap lower AEG >= 0.5 point in >= 3 of 4 | | **R** | K0 -0.57, K2 -0.17, K3 -0.37, K4 +0.02 points (1 of 4). The model is also invalid: 4 invariant violations |
| C6 | both-touched convention matters little | spread < 3% and requote change < 5% in all four | **S** | spread 0.12%, 0.63%, 0%, 0%; requote ratios 1.001, 1.006, 0.954, 0.983 (K3 passes at 4.6%); only 4, 2, 3 and 2 bars out of 1,903, 1,136, 913 and 912 fill days touch both limits; the cash cap never binds (0 of 814, 376, 397 and 400 buys) |
| C7 | whole-share-only is distorting at $100, negligible at $100,000 | at $100: > 25% change or > 50% zero-share days; at $100,000 < 5% | **I** (split) | K0: at $100 whole vs hybrid +169% (1,533 vs 570), $1,000 +63%, $10,000 +3.4%, $100,000 0% (met). K3: $100 -15% (below the 25% line), $1,000 +9%, $10,000 and $100,000 0%. K0 half supported, K3 half not met. K3 was run at a 70% baseline share, not the registered 50% (amendment A4) |
| D1 | no M4 config keeps positive AEG at 50 bps/side | AEG(50) <= 0 for all | **S** | -1.51, -3.36, -2.03, -1.92 points (all four are already negative at 0 bps). Break-even per side: K3 vs buy-and-hold 94 bps, vs BHb 234; K4 96 and 273; K0, K2 are below buy-and-hold, BHb and the matched control at zero cost; all four still beat cash at 1,000 bps per side |
| D2 | $0.05 per fill lowers K0 final by > 10% | | **S** | ratio 0.814 (-18.6%); $0.01: 0.966; $0.10: 0.631; $0.50: 0.086. Mean K0 fill $1.45 on $100. K3/K4 stay above BHb only below about $0.16 per fill and are wiped out at $0.50 |
| D3 | scale-free in capital under hybrid rounding | within +-10% at capital >= 10,000 | **S** | final/capital relative to $100: -0.17% ($1k), +0.25% ($10k), +0.36% ($100k), +0.51% ($1M) |
| D4 | K0 turnover between 0.5x and 5x a year | | **S** (barely) | 0.523x per year; 1,907 fills (814 buys, 1,093 sells) over 16.7 years; mean fill $1.45 (1.5% of the account) |
| E1 | defaults are not extreme in the 2,916-config surface | both percentiles in (10, 90) | **S** | K0 Sharpe percentile 60.9, AEG percentile 69.4 (final value 51.8); all 2,916 configs have negative AEG |
| E2 | no demonstrable positive edge after correcting for the surface | RC p >= 0.05 and 0 Romano-Wolf rejections | **S** | F1: RC p 0.774 (studentised), 0.799 (White), 0 rejections; best config AEG -1.26 points (t -0.45); F2 (11,664): RC p 0.952 / 0.965. Caution: with a biased control no config can show an edge, so this is weak evidence of absence (section 6) |
| E3 | deflated Sharpe < 0.95 for the best config and K0 | N = 2,916 | **R** | DSR 0.995 (best, annual Sharpe 0.69) and 0.993 (K0, 0.66); the 2,916 configs are almost the same exposure so the variance of Sharpe across trials is 1.2e-6 and the deflation is tiny. The test mostly tests market beta. Exploratory X6 (Sharpe of the excess-over-control series): best -0.09 per year, 0% of configs positive, DSR 0.25 |
| E4a | sign of K0's AEG same in P1 (to 2016-12-15) and P2 | | **S** | +0.07 and +0.03 points per year; both indistinguishable from 0, while the full sample is -1.40 |
| E4b | AEG rank-correlated across configs between P1 and P2 | rho > 0 | **R** | Spearman -0.21 (Sharpe -0.19; final-value ratio +0.83) |
| E5 | no SOXL-specific tuning signature | SOXL percentile - others <= 30 | **S** | K0 AEG percentile in F1: SOXL 69.4, SOXX 56.5, QQQ 47.4, TQQQ 46.9 (gaps 12.9, 21.9, 22.5) |
| F1 | shortfall vs buy-and-hold is mostly exposure | exposure part / total gap > 0.8 | **S** | K0 growth 10.4% vs buy-and-hold 23.0%: gap -12.6 points = exposure -11.2 + timing -1.4; share 88.9%. For K3: gap +1.1 = exposure +2.4, timing -1.3 |
| F2 | K0 trading P&L (final - BHb) negative | S0 and > 50% of W-R paths | **S** | -1,825 on S0 (buy fills +17,705, sell fills -19,530 in the identity); negative in 72% of 500 W-R paths. K3: +2,318 |
| F3 | random-timing placebos do worse than each of M4 | p < 0.05 for each | **I** | p: K0 0.0555, K2 0.0005, K3 0.0055, K4 0.0300 (K0 just misses; Holm-adjusted only K2 and K3 survive: 0.0045, 0.044). Pre-warned weak test; also badly scaled for scaled configs (placebo dollar sizes come from a grown account) |
| F4 | scaled baseline adds exposure but not skill | AEG(K2)-AEG(K0) CI contains 0 | **R** | -1.72 points, 95% CI [-3.16, -0.40] (K2 is significantly worse than K0 on this measure; exploratory X1 puts the gap in the exposure-path effect, -3.11 vs -1.49 points, not in fills, -0.01 vs +0.09; section 6) |
| F5 | near-high income gating raises final value | E_T(K4) >= E_T(K3) | **R** (marginal) | 5,604.43 vs 5,632.01 (-0.5%, well inside the path noise of K3: section 7). AEG difference -0.18 points [-1.36, +0.89] |
| F6 | all M4 above cash and below buy-and-hold | both hold for all | **R** | all above cash; K0 570 and K2 281 below buy-and-hold (4,691), **K3 5,632 and K4 5,604 above it** (+20%, +19%) |
| F7 | stakes table with uncertainty | descriptive | n/a | sections 3 (T1-T3) |
| G1 | K0 beats buy-and-hold in fewer than half of 756-bar windows | one-sided bootstrap test rejected at 5% | **S** | 30.3% of 165 windows, p = 0.044 (CI 8%-54%, block 36 windows); H = 252: 45% (p 0.23, not significant); H = 1260: 25% (p 0.0002). Versus BHb 46% (p 0.39). Versus the matched control **73%** (the one-sided test of "share at most half" is rejected at p = 0.0002, i.e. K0 beats its control in a significant majority of start dates) |
| G2 | no M4 config demonstrates positive AEG | p >= 0.05 at b = 5, 20, 60 | **S** (all four) | p(AEG>0) K0 0.72/0.72/0.72, K2 0.91/0.92/0.92, K3 0.90/0.93/0.94, K4 0.97/0.98/0.99. AEG [95% CI, b = 20]: K0 -1.40 [-5.95, +3.29], K2 -3.11 [-7.58, +1.42], K3 -1.30 [-3.04, +0.46], K4 -1.48 [-2.82, -0.30] (K4 significantly negative). The intervals are wide: the data cannot exclude an edge of +3 points a year for K0 |
| G3 | zero-edge worlds: mean K0 AEG within +-1 point | both worlds | **R** | W-D0 b20 -1.00 [-1.26, -0.74]; W-D1 b20 **-2.68** [-3.17, -2.18]; b = 1: -0.47 and -1.49. The registered control is biased |
| G4 | one-sided 5% test is calibrated | rejection rate in [2%, 9%] | **S** (nominal) | 2.3% in 300 W-D1 b20 paths. Not meaningful: the null is not exactly true for the registered AEG, and the opposite-direction test rejects in 15.3% of the same paths |
| G5 | power: mean AEG of K0 > 0 and rejection > 50% in W-MR | both | **R** | mean AEG -1.43 [-2.01, -0.85], rejection 5.5% (the false-alarm rate): the registered test cannot see a planted mean-reversion edge for K0. K4 in W-MR: +6.68 points, 98% of paths positive; K3 +0.70 |
| G6 | K0 draws down more than its control | MaxDD ratio > 1 on S0 and in W-R median | **S** | S0 1.142 (34.5% vs 30.2%); W-R median 1.265 (80% of paths > 1). K0 CVaR(5%) -2.72% a day vs -2.77% control; worst 252-bar return -17.5% vs -24.3% (buy-and-hold -87.4%). K2 1.36, K3 0.98, K4 1.00 |
| G7 | regimes: K0 AEG negative in Up and positive in Down | both | **I** | Up -2.13 [-7.55, +2.94] (2,022 days), Mid -2.88 [-11.1, +4.7] (1,206), Down **-2.93** [-16.4, +11.4] (736): the Down sign is opposite to the prediction but the interval is huge |
| G8 | window-level ESS for H = 756 below 15 | amendment A3 rule: < 15 for all four = S, > 15 for all four = R | **R** | ESS of ln(final ratio): K0 18.9, K2 20.0, K3 17.6, K4 17.9 (165 windows; buy-and-hold 13.9). The alternative readings straddle the line: ESS of ln(ratio vs buy-and-hold) 9.3-12.5; of ln(K/matched control) K0 60.6, K2 40.0, K3 9.9, K4 10.3. Either way the 165 windows carry the information of roughly 10-60 independent ones, and only 5 non-overlapping 756-bar windows exist in 16.7 years |
| G9 | W-R distribution of final value, CAGR, max drawdown | descriptive | n/a | section 3 (T2) |
| H1 | replacing the 13 conflict bars (S1) changes final < 1% | all four | **R** (by 0.006 points) | K0 +0.43%, K2 **+1.006%**, K3 -0.0005%, K4 -0.33% |
| H2 | deleting the 28 flagged bars (S6) changes final < 10% | all four | **S** | +0.28%, +0.77%, -0.97%, -0.43% |
| H3 | perturbing Yahoo-only years by observed vendor discrepancies moves final < 3% | 2.5-97.5 percentile within +-3% for all four | **R** | K0 [0.998, 1.006], K2 [0.982, 1.011], **K3 [0.916, 0.994]**, **K4 [0.938, 1.017]** (K3 median 0.955: a systematic loss, not just noise) |
| H4 | sign of K0's AEG unchanged without the boundary or the 2026 tail | same sign in S2 and S4 | **R** | S0 -1.40, S2 (from 2016-12-16) **+0.03**, S4 (to 2025-12-31) -1.41 points. The S2 value is a tiny positive number around zero |

---

## 5. Findings by dimension

**A. Mechanics and accounting.** Sound. Two differently written transcriptions are identical to the last bit on 800 random paths and on the real data; 185 hand and synthetic assertions pass; the mutation check catches 19 of 20 injected bugs (the 20th is an equivalent mutant); the accounting identity and every fill range check hold in every spec-faithful run. The income cliff at health 0.5 is immaterial to the result (-0.09% / +0.36%). ATR warm-up, the scaled baseline, the near-high gate and the `share_scale` hybrid rounding behave as specified. Weakness: the same person wrote all of it, see section 2.

**B. Look-ahead.** No code-level look-ahead (1,020 perturbation tests for each of A7, B1, B2: 0 differences). Data-level hindsight is real and cannot be removed: SOXL was chosen because it survived and went up 46-fold (a 457-fold peak); the first bar is the fund's first trading day; the sign of K0's effect against its matched control depends on the start date (B3: positive in 73% of 3-year starts, negative on the full sample); K3 and K4 beat buy-and-hold on the full file and from 2016, but in the one truncation tested (sample ending 2025-12-31, without the 2026 spike-and-collapse) buy-and-hold wins, 6,542 vs 4,844 and 5,148. Prices are split-adjusted only (no dividend adjustment), which does not leak future information; the `share_scale` column is derived from the known real split history, which a live trader would also know.

**C. Execution.** The spec's two big assumptions (fills whenever a limit is touched; fills at the open when the bar gaps through the limit) are less important to K0's *final value* than I predicted: a one-bar delay costs 1.8%, requiring a 2% trade-through costs 1.4%. But final value hides what matters: friction that removes fills changes the *exposure*. K2 is under-invested (15%), so friction that blocks its sells (probabilistic fills, partial fills, trade-through margins) raises its final value by 8% to 164% simply by keeping it in a rising asset (its exposure rises from 15% to 22% at a 2% margin). K3 and K4 lose 5% to 14% under margins. The registered AEG(2%) - AEG(0) criterion fails for all four configurations (K2 improves by 2.8 points). Model C5 is invalid (section 7). The spec's convention for bars that touch both limits matters little (spread under 0.7%, 4 of 1,903 K0 fill days). Fractional-share limit orders are an assumption of the spec that I could not test against any broker rule; the whole-share variant is a different strategy at small scale (K0 at $100: +169% final value and a 77% drawdown, because it ends up holding about one real share for years: first trade on bar 2,764).

**D. Costs.** At $100 the strategy is dominated by fixed costs, not spreads: 1,907 fills of mean size $1.45 for K0; $0.05 per fill removes 19%, $0.10 removes 37%, $0.50 removes 91%. Proportional slippage is mild: K0 loses 5% of final value at 100 bps per side. Capital scaling above $10,000 changes nothing (within 0.5%). Break-evens against each control are in section 4 (D1, D2) and T4 and T5: K0 and K2 are below every control except cash before any cost; K3 and K4 stay above buy-and-hold up to about 95 bps per side and above BHb up to about 230-270 bps per side, but are below their matched constant-exposure control from zero cost. Turnover is modest (0.52x a year for K0, 1.4-1.6x for K3 and K4).

**E. Overfitting and multiple testing.** I did not optimise anything; the whole 2,916-configuration surface (11,664 in the wider family) was evaluated and nothing was selected. K0's defaults sit in the middle of the surface (percentiles 61 and 69), consistent with an unfitted card. Every one of the 2,916 configurations has negative AEG (maximum t-statistic -0.45); White's reality check p is 0.77 (0.95 on the wider family) and Romano-Wolf rejects nothing. Deflated Sharpe is not informative here (0.995, section 4 E3). Out-of-sample: K0's AEG has the same sign in both halves (about +0.05 points each) but the surface does not persist (rank correlation of AEG across configs -0.21 between the halves). The other funds give K0 percentiles within 23 points of SOXL's. Count of trials: 11,664 surface configurations on SOXL (F1 is inside F2) + 5,832 (F1 on the two sub-periods) + 8,748 (F1 on the three other funds), 8 factorial, 8 named, several thousand stress, cost and seeded runs, 1,980 rolling runs, 7,600 synthetic-world runs, 8,000 placebo draws.

**F. Controls and attribution.** Against buy-and-hold: K0 and K2 hold too little of the fund (88.9% of K0's growth gap is exposure). Against the matched constant-exposure control (CEw): all four are below it at the end (K0 0.79x, K2 0.59x, K3 0.80x, K4 0.78x of the control's final value). Against the strategy's own opening split held without trading (BHb): K0's trading subtracts $1,825 (it banks gains from sells that a holder would have kept in a rising market) while K3's adds $2,318. Random-timing placebos beat K2, K3, K4 rarely (p 0.0005, 0.0055, 0.030) and K0 at p = 0.0555. The registered warning applies: limit-order construction puts buys near lows and sells near highs by design, so beating random timing is not evidence of skill, and the p-values for the scaled configs rest on a badly scaled placebo.

**G. Statistical robustness.** One path, 16.7 years: the intervals on the key effect are wide (K0 AEG standard error 2.4 points a year; the daily excess series has slightly negative autocorrelation, ESS ratio 1.41, so serial dependence is not what limits precision, daily volatility is). Rolling starts: ESS of window results about 10-60 out of 141-189 windows. Block bootstrap of whole real bars (b = 20; 5 and 60 as sensitivities, which agree). Tail risk: K0's drawdown is deeper than its constant-exposure twin's (ratio 1.14; median 1.27 over resampled paths). Zero-edge and mean-reversion worlds expose that the registered test is not calibrated (G3, G5).

**H. Data quality.** The file is internally consistent (`DATA_AUDIT.md`): 4,218 bars, 0 OHLC errors, the calendar matches the NYSE rule-generated calendar exactly, split factors 60/15/1 fit prices to the cent. Two Nasdaq bars were replaced from Yahoo (2023-06-05: high below open; 2026-04-20: placeholder bar). Fifteen bars have a cross-vendor conflict above 0.05%. Results are insensitive to those bars (S1, S6: under 1.1%) and to vendor noise for K0 (within 0.6%) and K2 (within 1.8%), but not for K3 (median -4.5%, 2.5th percentile -8.4%) and K4 (2.5th percentile -6.2%). The 2026 tail (+620% then -90% within the year) cannot be verified and moves buy-and-hold by -28% and K3 by +16% (T8). The Yahoo-only years (40% of bars) have noisier opens.

---

## 6. The control problem, and what an exploratory fairer measure says

**The problem.** The registered effect measure AEG compares a strategy against a daily-rebalanced account with a constant exposure equal to the strategy's *average* exposure. A strategy whose exposure varies has lower long-run growth than a constant-exposure account with the same mean (a Jensen-inequality penalty of about 0.5 x variance of exposure x variance of returns x 252). For K0 (exposure standard deviation 0.116, mean 0.199) this approximation alone is about -0.6 point a year. The registered tests therefore start with a negative handicap that is hardest on K0 and K2. Evidence that this is real:

* Worlds with no edge by construction (T11, T10): K0's mean AEG is -0.81 (W-R), -1.00 (W-D0 b20), -2.68 (W-D1 b20); K2 -1.4, -1.2, -1.1; K3 -2.0, -2.4, -4.5. K0's real -1.40 is at the 32nd, 40th and 57th percentile of those null distributions: typical of no edge.
* In the mean-reverting world the registered test misses K0's planted edge (rejection 5.5%).
* On real data every one of 11,664 configurations has negative AEG.

**What the registered verdicts therefore mean.** The statements "no demonstrable edge" (E2, G2) are true as registered but are weak evidence of no edge, because the measure cannot show an edge for strategies like these. The statements G3 and G5 (refuted) are the pre-registered check on the measure, and they fail.

**Exploratory measure (amendment A2, X1-X6; all labelled exploratory).** A second control, PCE, applies the strategy's *own* start-of-day exposure path to the day's market return (no fills, no income rule); then total AEG = fill effect (strategy minus PCE: what the limit-order trading itself adds) + exposure-path effect (PCE minus the constant-exposure control).

**T9. Exploratory decomposition of AEG on S0 (pp/yr; fill effect = strategy minus exposure-path control; exposure effect = exposure-path control minus CEw)**

| config | AEG | fill effect [95% CI] | exposure-path effect [95% CI] | Jensen approximation | circular-shift p (exposure timing) |
|---|---|---|---|---|---|
| K0 | -1.40 | 0.09 [-0.06, 0.24] | -1.49 [-6.21, 3.25] | -0.60 | 0.794 |
| K2 | -3.11 | -0.01 [-0.08, 0.07] | -3.11 [-7.55, 1.42] | -0.49 | 0.938 |
| K3 | -1.30 | -0.11 [-0.62, 0.41] | -1.19 [-3.04, 0.70] | -0.05 | 0.972 |
| K4 | -1.48 | -0.23 [-0.74, 0.24] | -1.25 [-2.50, -0.04] | -0.02 | 0.994 |

**T10. Null calibration, mean over synthetic paths (pp/yr) and where the real number falls (percentile within the synthetic distribution)**

| world | config | mean AEG | mean fill effect | mean exposure effect | real AEG percentile | real fill-effect percentile |
|---|---|---|---|---|---|---|
| WR | K0 | -0.81 | 0.06 | -0.86 | 32 | 63 |
| WR | K2 | -1.42 | -0.04 | -1.38 | 25 | 71 |
| WR | K3 | -1.98 | -0.38 | -1.60 | 73 | 86 |
| WR | K4 | -1.37 | -0.46 | -0.91 | 39 | 77 |
| WD0b20 | K0 | -1.00 | 0.05 | -1.05 | 40 | 67 |
| WD0b20 | K2 | -1.23 | -0.03 | -1.19 | 19 | 66 |
| WD0b20 | K3 | -2.35 | -0.37 | -1.98 | 88 | 85 |
| WD0b20 | K4 | -1.41 | -0.44 | -0.97 | 44 | 76 |
| WD1b20 | K0 | -2.68 | 0.02 | -2.69 | 57 | 78 |
| WD1b20 | K2 | -1.11 | -0.03 | -1.08 | 20 | 62 |
| WD1b20 | K3 | -4.49 | -0.28 | -4.21 | 85 | 80 |
| WD1b20 | K4 | -1.40 | -0.43 | -0.97 | 39 | 74 |
| WMR | K0 | -1.43 | 1.14 | -2.57 | 46 | 0 |
| WMR | K2 | -0.13 | 0.90 | -1.03 | 7 | 0 |
| WMR | K3 | 0.70 | 4.70 | -4.00 | 28 | 0 |
| WMR | K4 | 6.68 | 8.00 | -1.31 | 1 | 0 |

Reading: (1) For every config the fill-effect point estimate is between -0.23 and +0.09 points and its interval includes zero, and the exposure-path effect carries nearly all of the shortfall. (2) The exposure-path effect is typical of what the null worlds produce, and its interval is wide (K0 [-6.2, +3.3] points). (3) Circular-shift tests show no exposure-timing skill (p 0.79-0.99), i.e. the exposure path is not better than a random shift of itself against the returns. (4) For K0 the fill effect of +0.09 is at the 63rd-78th percentile of what the null worlds give (+0.02 to +0.06), so nothing remarkable. (5) The fill effect depends on the touch-fill assumption (X3): K0 +0.09 at no margin, -0.08 at 0.5%, -0.25 at 1%, -0.48 at 2%; K3 from -0.11 to -1.27. (6) In the mean-reversion world the same measure sees the planted effect (fill effect K0 +1.14 against +0.02 to +0.06 under the nulls, K3 +4.70 against -0.28 to -0.38, K4 +8.00 against -0.43 to -0.46 points), and the real data show *less* reversal than that world (real fill-effect percentile 0). (7) In 165 rolling 3-year windows K0's mean AEG is +1.44 points (fill +0.27, exposure +1.16), fill effect positive in 67% of windows.

These are exploratory and were chosen after seeing the registered results. The exploratory conclusion, "limit-order trading itself adds approximately nothing, with a small positive point estimate that vanishes under mild fill realism", is a hypothesis for further testing, not a finding.

---

## 7. Failures, bugs, ambiguities, surprises and limitations

Items that make my own work look worse are marked (!).

**Bugs and errors in my own work**
1. (!) Two hand-written slippage tests in `test_mechanics.js` had wrong expectations (I forgot that 100 bps slippage lifts the initial price to 10.1, so E = 10.1 and the buy limit is 6.1, not 6). I fixed the tests, not the engine. The fix was made before the freeze, so the frozen hash is that of the corrected test file.
2. (!) The first mutation check caught only 16 of 20 injected bugs: my tests did not cover exact-touch boundaries (low == limit, high == limit), the near-high boundary (Q == (1-tol) x peak), cap-then-floor ordering and huge multipliers. I added `test_mechanics2.js` (13 assertions); now 19 of 20 are caught.
3. (!) `exp_exec.js` had a syntax error on first run (a property written `p0.5`); fixed.
4. (!) The invariant checker charged the fixed per-fill cost in a different order from the engine and raised a false "income rule" violation (amendment A1). The checker was wrong, not the engine; both D2 and the checker were re-run after the fix.
5. (!) A first draft of `report_tables.js` used guessed field names and crashed; I rewrote it against the real files. No number came from the failed draft.
6. (!) G8's ESS: my rolling script did not compute the ESS of the registered window outcome (final ratio); I noticed this while writing the report, declared the rule in amendment A3 before computing, and report all candidate series. The verdict (refuted) holds under the pre-declared rule but is reversed by the alternative reading (excess vs buy-and-hold: ESS 9-12).
7. (!) The first `AMENDMENTS.md` entry A3 carried a wrong time in its header (13:20Z instead of about 13:00Z); corrected in place with a note.
8. (!) Look-ahead perturbation runs and some other real-data batches were checked by the invariant checker only in part (amendment A4); I added a completion run over all surface and rolling runs (all passed).

**Surprises**
1. (!) The registered control is biased (section 6). I did not foresee this when I froze the hypotheses; several registered thresholds (G3, G5, C1 for K2) are mis-specified as a consequence. I did not change them.
2. (!) The deflated Sharpe prior was wrong; the registered DSR cannot fail on a surface of near-identical exposures.
3. (!) My prior that execution frictions would hurt was wrong for K0 and, in sign, for K2 (frictions help it). Final value comparisons are dominated by exposure, not fill quality.
4. K0 beats its matched control in 73% of 3-year starts but not on the full sample or in S4 (-1.41). I cannot fully explain why both halves are about +0.05 and the whole is -1.40; the full-sample interval [-5.95, +3.29] contains both, so there is no statistical contradiction, but the non-additivity is unexplained. Possible reasons, not tested: the control weight is re-estimated within each sub-sample, and the Jensen term is nonlinear.
5. K3 and K4 beat buy-and-hold (+20%, +19%) in final value while falling below their matched constant-exposure control, and the win is tied to the 2026 tail (S4 reverses it; K3 beats buy-and-hold in 35% of 3-year starts).
6. K4 in the planted mean-reversion world gets +6.7 points a year (98% of paths positive) but K0 gets nothing; I did not investigate this further.
7. The worst daily fall in the file is 2026-11-05 (-38.71%), not 2020-03-16 (-38.59%) as the data notes say.
8. H1 failed by 0.006 points (K2 +1.0056%), F5 by 0.5%, F3 by 0.0055 in p: three registered rules on a knife edge; I report them as the rules decide.

**Spec ambiguities and how I read them**: section 8 lists them; where an alternative reading could not matter on the real data, I did not run it and the table says so.

**Limitations**
* (!) One historical path, 16.7 years, one fund (plus three supplementary funds that move with it); only 5 non-overlapping 3-year windows exist.
* (!) The 2026 tail (42 to 302 to 30) is beyond what I can verify against any source; five of the twelve worst daily falls and the largest gap are in it.
* (!) The Yahoo-only years (1,706 bars, 40%) have a single source, and their opens are noisier (overnight R-squared against 3 x SOXX 0.86, against 0.98 and 0.996 later); gap-through fills and the first purchase depend on them.
* (!) A price-only model: SOXL distributions are ignored. The 2016-12-20 ex-dividend drop (4.6%) is booked as a trading loss. Cash and banked income earn nothing (interest on cash was not modelled); relative to buy-and-hold this understates cash-heavy K0 and K2, relative to the matched control it cancels to first order. No taxes, no financing, no borrowing or short-sale limits, no market impact. I did not quantify these.
* (!) Sharpe ratios use a zero risk-free rate; they flatter cash-heavy strategies relative to a real alternative.
* (!) Path fragility: K3's final value moves from 3,226 (baseline 68) to 4,581 (69), 5,632 (70), 5,471 (71), 5,563 (72); capital 99 gives 5,551 and capital 101 gives 4,959. Hybrid rounding vs pure fractional at $10,000 changes K3 by -9.2% and at $100,000 by -6.7%, although a real share is a tiny fraction of the account. K2 moves from 275 to 318 across baseline 48-52. Final values of K2, K3 and K4 should be read as drawn from a wide distribution around the reported value (X5 is a probe, not a search).
* (!) The C5 model is invalid: it pays the limit price even when the open gaps through it, so some fills fall outside the day's range (4 invariant violations). Its AEG changes (K0 -0.57, K2 -0.17, K3 -0.37, K4 +0.02) are reported but should not be relied on.
* (!) Placebo F3 is weak by construction and badly scaled for K2, K3 and K4.
* (!) The stationary bootstrap tests assume stationarity of the daily excess series; daily volatility here is 6% (96% annualised), with fat tails (a -38.7% day), so intervals depend heavily on a few days.
* (!) Synthetic worlds are built from the same 4,218 bars, so their realism is bounded by the sample; W-D1 (arithmetic drift zero at 96% volatility) is a very harsh null (log drift -46% a year; K3 and K4 lose over 90%).
* (!) The mutation survivor shows my tests cannot see a fill-time clip being the only thing that caps a sell at N.
* (!) My own engine, reference transcription, checker and tests share one author (section 2).
* Not tested: broker-specific rules (can a retail account place fractional limit orders; order types; minimum increments), intraday ordering of highs and lows (only the three fixed conventions), taxes, and any asset other than the four funds in `data/`.

---

## 8. Spec ambiguities, my readings, and whether they could matter

| # | place | my reading | both readings run? |
|---|---|---|---|
| 1 | SPEC 4 bar 0 when `baseline/p` costs more than capital | clip the opening purchase to cash (convention 5.4) | not exercised in any registered config (baseline <= capital in all); not run |
| 2 | SPEC 4.1/4 step 7: cash cap uses the *limit* price, not the (possibly lower) gap-open price | as written | the cap never binds on S0 (0 of 814 K0 buys), so both readings coincide there |
| 3 | health when the baseline `B` is non-positive (scaled mode) | no orders (the spec says so for an empty account) | not exercised |
| 4 | `planOrders` has no `shareScale` argument | I pass `shareScale` through `cfg` | only the signature differs |
| 5 | bar-0 hybrid rounding test | uses the share count the purchase would produce (the spec marks this as an interpretation) | not run as a separate reading; for K0 at $100 the opening purchase is about 1.3 real shares, fractional under either test |
| 6 | hybrid test uses `N / shareScale[i]` at the start of the day, not after the first fill | as written | n/a |
| 7 | floating point: `eps = 1e-9` added before every floor, applied in real-share units | as written | huge-M tests compare two transcriptions with different operation order: identical |
| 8 | `N <= 0` means no orders, ever | as written (N becoming 0 via a full sell ends the strategy) | not exercised on S0 |
| 9 | an `init` fill is recorded even if the opening quantity rounds to 0 | recorded with qty 0 | not exercised in any registered run |
| 10 | income cliff at 0.5 | as written | A5: thresholds 0.49 and 0.51 run, immaterial |
| 11 | both-limits order convention | `nearest` with ties to buy | C6: all three orders and re-quote run, immaterial |
| 12 | ATR: simple vs Wilder, window | K6 uses Wilder 20; the whole surface includes both | yes (E) |

---

## 9. Deviations from the protocol (full list)

1. **A1 (post-freeze):** `lib/invariants.js` changed (fixed-cost ordering); its hash in `FREEZE.txt` is the pre-A1 hash (`9108d72d...`), the current one is `4d6fc479...`. The engine did not change.
2. **A2 (post-freeze):** exploratory analyses X1-X6 added after seeing registered results; all results labelled exploratory.
3. **A3 (post-freeze):** G8's ESS series completed and rule declared before computing.
4. **A4 (post-freeze):** invariant-checker sampling on real-data batches disclosed and completed; look-ahead runs not checked; C7 run for K3 at a 70% baseline share; `CPT_RUNLOG` override added to `lib/runlog.js`; `report_tables.js` formats only.
5. `test_mechanics2.js` and `mutation_check.js` were written after the freeze (they test the engine on synthetic data and changed no engine code); registered hypothesis A4 ("all assertions pass") is evaluated on both test files.
6. The registered B1/B2 design says 200 random days stratified by year and 5 configs = 1,000 perturbations; I ran 204 days = 1,020. Fine in spirit, not literally.
7. Several experiment scripts were run twice (`exp_costs.js` after the amendment-A1 checker fix, `exp_exec.js` after fixing a syntax error; 141 duplicate labels in the run log); the duplicate runs agree on every logged final value (141 of 141), and the second run overwrote the first's result file. The runs are deterministic: at the end I re-ran `exp_core`, `exp_lookahead`, `exp_placebo`, `exp_rolling` and `exp_data` and obtained identical result files apart from timing.
8. Grid runs are logged per batch with an output hash, not per configuration.
9. Synthetic-world runs use `rounding: 'fractional'` (the real data's share-scale tiers are not meaningful on resampled paths).
10. The data audit contains a small grammar glitch in section 7 (S1 sentence); the facts were fixed before hashing. The file is not edited.

---

## 10. Paths outside the folder that I read

None. All reads and writes were inside `/tmp/claude-0/s/649234181369/scratchpad/cleanroom/` (the Node runtime and standard system utilities such as `date` and `sha256sum` were used). I did not read, list, search or run anything under `/home/user/scriptable-widgets/`, any git history, any `.claude` folder or any transcript, and I did not look for anyone's results. No network was used.

---

## 11. What the evidence does not allow anyone to conclude

* That any of these strategies will, or will not, make money after 2026-12-15: this is one path, in one fund with a bubble-like year at the end.
* That K0 (or K3, K4) has a skill-based edge over a no-skill account with the same average exposure, **or** that it has none. The registered test is biased against it and has little power; the exploratory test is exploratory. The measured effect of trading itself is approximately zero under touch-fill assumptions and slightly negative under mild fill realism; its 95% interval for K0 (+0.09, [-0.06, +0.24]) holds only if the touch-fill assumption holds.
* That K3 or K4 "beat buy-and-hold": they did on the full file, they did not when the 2026 tail is removed, and they did not in 65% of 3-year starts.
* That higher final values for the scaled strategies show better risk management: their drawdown is 73.5% and 75.8%, similar to a constant-exposure account with the same exposure (74.7%, 75.8%).
* That a retail investor can run these rules at $100: the specification assumes fractional limit orders, touch fills and zero costs; fixed costs of 5 cents per trade remove 13% to 52% of final value (K0 19%, K2 52%, K3 17%, K4 13%).
* That the parameter defaults are optimal or even robust: they were not fitted, and the surface is flat in AEG terms (all negative), but a flat surface is not a proof of robustness (K3 moves by 43% between baseline 68 and 70).
* That the data are right: 40% of the history rests on one vendor, the last year cannot be verified, and none of the prices was checked against an exchange or issuer document.
* Anything about taxes, dividends, interest on cash, or real brokerage frictions beyond the stress tests described.
* Nothing in this report is a recommendation to trade.

---

## 12. Reconciliation outputs (R0..R7), produced once and not changed

`reconcile/R<k>_days.csv` and `R<k>_fills.csv` for the eight configurations in `reconcile/CONFIGS.json`, from `data/soxl_daily.csv` (sha256 of the file in each run-log line). Reproduced byte for byte in a fresh run on 2026-12-19 (`CPT_RUNLOG=... node reconcile.js ...`). Each has 0 invariant violations and 0 difference against my second transcription.

| config | settings | final equity | exBanked | banked | final shares | buys / sells |
|---|---|---|---|---|---|---|
| R0 | defaults | 570.4349156583941 | 44.945161677279536 | 525.4897539811145 | 1.230938395508912 | 814 / 1,093 |
| R1 | buyFirst, 10 bps | 567.1302557245945 | 43.85063317660855 | 523.2796225479859 | 1.2114349119535635 | 820 / 1,095 |
| R2 | scaled | 280.7998165578368 | 12.673965792504454 | 268.1258507653323 | 0.16591860518265122 | 376 / 762 |
| R3 | scaled, baseline 70 | 5632.0101975581 | 4726.409162579166 | 905.6010349789337 | 81.43647552087879 | 397 / 519 |
| R4 | scaled 70, nearHigh | 5604.42698576775 | 5604.42698576775 | 0 | 98.38419840236466 | 400 / 514 |
| R5 | capital 10,000, baseline 5,000 | 57187.75746958279 | 5219.652814047347 | 51968.10465553545 | 122.10067708679709 | 620 / 1,096 |
| R6 | Wilder 20, M 0.8, plus25, sellFirst | 546.052318301051 | 31.282623829644912 | 514.7696944714061 | 1.031359778146574 | 699 / 794 |
| R7 | whole shares, income reinvested | 1532.8646999999996 | 1532.8646999999996 | 0 | 8 | 0 / 52 |

Choices forced by my reading of the spec for these runs: none beyond section 8. For R7 note that with whole real shares and `shareScale` 60 the first sale occurs on bar 2,764, and there are no buys at all.
When the other engine's files arrive: compare `equity` day by day first, then `shares`, `ocr`, `banked`; the first differing day will identify the rule that differs (the fills files name the side, price and limit). Likely places for disagreement: the `nearest` tie rule, `eps` and floors under `shareScale`, income health `Hf` at the moment of the sell fill, bar-0 rounding, and ATR index off-by-one (first order on bar w+1).

---

## 13. Reproduction

From `work/code`: see `README.md`. Deterministic scripts, fixed seed 20261219. `node test_mechanics.js` (172 passed), `node test_mechanics2.js` (13 passed), `node reconcile.js ...` (byte-identical), and each `exp_*.js` rewrites its `results/*.json`. Supporting tables in `results/tables.md` (T1-T12).

## 14. Supporting tables (also in `results/tables.md`)

**T4. Slippage per side (strategy only; AEG in pp/yr vs its frictionless matched control; final $)**

| config | AEG at 0/10/25/50/100/250 bps | final $ at 0/10/25/50/100/250 bps | break-even bps/side vs BH | vs BHb | vs CEw |
|---|---|---|---|---|---|
| K0 | -1.40 / -1.43 / -1.46 / -1.51 / -1.71 / -2.23 | 570 / 567 / 565 / 560 / 541 / 496 | already below at 0 | already below at 0 | already below at 0 |
| K2 | -3.11 / -3.20 / -3.27 / -3.36 / -3.61 / -4.19 | 281 / 277 / 274 / 270 / 259 / 235 | already below at 0 | already below at 0 | already below at 0 |
| K3 | -1.30 / -1.57 / -1.61 / -2.03 / -2.55 / -4.57 | 5632 / 5381 / 5346 / 4984 / 4568 / 3255 | 94 | 234 | already below at 0 |
| K4 | -1.48 / -1.86 / -1.84 / -1.92 / -2.59 / -3.96 | 5604 / 5258 / 5275 / 5204 / 4651 / 3699 | 96 | 273 | already below at 0 |

Note on T4: the small non-monotonic steps (for example K4: -1.48 at 0 bps, -1.86 at 10 bps, -1.84 at 25 bps) are path noise of the scaled configurations (section 7), not an effect of cost.

**T5. Fixed cost per fill at $100 capital (final-value ratio to zero cost)**

| config | $0.01 | $0.05 | $0.10 | $0.50 | $1.00 | mean fill notional | fills |
|---|---|---|---|---|---|---|---|
| K0 | 0.966 | 0.814 | 0.631 | 0.0856 | 0.0443 | $1.45 | 1907 |
| K2 | 0.893 | 0.484 | 0.306 | 0.149 | 0.0871 | $0.75 | 1138 |
| K3 | 0.945 | 0.829 | 0.637 | 0.0000912 | 0.000148 | $46.08 | 916 |
| K4 | 0.902 | 0.868 | 0.699 | 2.15e-54 | 1.27e-59 | $53.78 | 914 |

Note on T5: for K3 and K4 a fixed cost of $0.50 or more per fill exceeds the cash the strategy moves at a time and the account is effectively wiped out; the 1e-54 entries are numerical zeros.

**T6. Execution stress (final value relative to the spec path; AEG change in pp/yr in brackets where registered)**

| config | trade-through margin 0.25% / 0.5% / 1% / 2% | AEG(2%) - AEG(0) | delay 1 bar | fill prob 0.75 / 0.5 (mean of 200 seeds) | partial fill 0.75 / 0.5 / 0.25 | gap fills at limit (C5) | requote | spread nearest/buy/sell |
|---|---|---|---|---|---|---|---|---|
| K0 | 0.999 / 0.996 / 0.986 / 0.986 | -0.08 | 0.982 | 1.022 / 1.057 | 1.014 / 1.054 / 1.063 | 0.909 (-0.57) | 1.001 | 0.12% |
| K2 | 1.080 / 1.148 / 1.303 / 1.598 | 2.80 | 0.994 | 1.216 / 1.618 | 1.255 / 1.736 / 2.643 | 0.972 (-0.17) | 1.006 | 0.63% |
| K3 | 0.922 / 0.929 / 0.885 / 0.877 | -0.79 | 0.998 | 0.969 / 0.991 | 0.924 / 0.978 / 1.013 | 0.939 (-0.37) | 0.954 | 0.00% |
| K4 | 0.937 / 0.951 / 0.876 / 0.864 | -0.87 | 1.014 | 0.996 / 1.002 | 0.915 / 0.984 / 1.044 | 1.004 (0.02) | 0.983 | 0.00% |

**T7. Whole-share-only versus hybrid rounding by capital (final value of whole / hybrid minus 1; baseline share of capital 50% for K0 and 70% for K3, whereas the registry said 50% for both, see amendment A4)**

| config | $100 | $1,000 | $10,000 | $100,000 | hybrid vs pure fractional at $100 / $1k / $10k / $100k |
|---|---|---|---|---|---|
| K0 | 168.7% | 62.8% | 3.4% | 0.0% | 0.0% / -0.2% / 0.3% / 0.4% |
| K3 | -15.0% | 9.1% | 0.0% | 0.0% | -2.0% / -7.4% / -9.2% / -6.7% |

**T8. Data scenarios (final $; K0 AEG in pp/yr)**

| scenario | BH | K0 | K2 | K3 | K4 | K0 AEG |
|---|---|---|---|---|---|---|
| S0 | 4691 | 570 | 281 | 5632 | 5604 | -1.40 |
| S1 | 4691 | 573 | 284 | 5632 | 5586 | -1.36 |
| S2 | 729 | 408 | 274 | 1157 | 1175 | 0.03 |
| S4 | 6542 | 525 | 273 | 4844 | 5148 | -1.41 |
| S6 | 4691 | 572 | 283 | 5577 | 5580 | -1.32 |

S3 (200 reps of vendor-noise perturbation of the Yahoo-only years): ratio to S0, percentiles [min, 2.5, 50, 97.5, max] (BH: [0.9999, 1.0000, 1.0000, 1.0001, 1.0076]):

| config | ratio percentiles |
|---|---|
| K0 | 0.995, 0.998, 1.003, 1.006, 1.009 |
| K2 | 0.977, 0.982, 0.997, 1.011, 1.021 |
| K3 | 0.874, 0.916, 0.955, 0.994, 1.000 |
| K4 | 0.924, 0.938, 0.991, 1.017, 1.029 |

**T11. Registered synthetic worlds, mean AEG of K0, K2, K3, K4 (pp/yr) [95% interval over paths]**

| world | K0 | K2 | K3 | K4 | K0 rejection rate (one-sided 5%, AEG>0) |
|---|---|---|---|---|---|
| WR (500 paths) | -0.81 [-1.01, -0.61] | -1.42 [-1.61, -1.24] | -1.98 [-2.07, -1.88] | -1.37 [-1.42, -1.32] | n/a |
| WD0b1 (300 paths) | -0.47 [-0.76, -0.19] | -0.77 [-1.09, -0.46] | -1.17 [-1.26, -1.08] | -0.59 [-0.64, -0.54] | n/a |
| WD0b20 (300 paths) | -1.00 [-1.26, -0.74] | -1.23 [-1.48, -0.97] | -2.35 [-2.47, -2.23] | -1.41 [-1.47, -1.35] | n/a |
| WD1b1 (300 paths) | -1.49 [-2.01, -0.98] | -0.41 [-0.71, -0.12] | -3.47 [-3.82, -3.12] | -0.54 [-0.62, -0.47] | n/a |
| WD1b20 (300 paths) | -2.68 [-3.17, -2.18] | -1.11 [-1.38, -0.84] | -4.49 [-4.88, -4.10] | -1.40 [-1.47, -1.32] | 2.3% |
| WMR (200 paths) | -1.43 [-2.01, -0.85] | -0.13 [-0.42, 0.16] | 0.70 [0.18, 1.21] | 6.68 [6.43, 6.93] | 5.5% |

**T12. Holm adjustment of the nine registered "positive edge" p-values (familywise alpha 0.05). Note: F3 is a test that the strategy beats random timing and G2 and E2 test positive AEG; they have opposite meanings of "pass".**

| test | raw p | Holm-adjusted p |
|---|---|---|
| F3 K2 | 0.0005 | 0.0045 |
| F3 K3 | 0.0055 | 0.0440 |
| F3 K4 | 0.0300 | 0.2099 |
| F3 K0 | 0.0555 | 0.3328 |
| G2 K0 (b=20) | 0.7236 | 1.0000 |
| E2 (RC, studentised) | 0.7736 | 1.0000 |
| G2 K2 (b=20) | 0.9197 | 1.0000 |
| G2 K3 (b=20) | 0.9306 | 1.0000 |
| G2 K4 (b=20) | 0.9835 | 1.0000 |
