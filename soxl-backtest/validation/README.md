# Independent validation

An independent Claude session, working only from the strategy specification and the price data, built its own engine, froze 49 hypotheses before
running any strategy on real prices, and tested the strategies against controls. It was never shown this repository's engine, tests, results or
documentation. This folder holds what it was given, what it produced, and how its engine compares with ours.

| Path | What it is |
|---|---|
| `independent/TASK.md`, `independent/spec/SPEC.md`, `independent/data/DATA_NOTES.md` | Exactly what the independent researcher was handed (the spec had one sentence hinting at a result and the live-planner section removed). The price files were `data/clean/*.csv` from this repo plus the SOXL source files (Yahoo JSON and CSV, and the Nasdaq download) |
| `independent/work/deliverables/REPORT.md` | **Start here.** Summary, all 49 verdicts, failures, ambiguities, deviations from its protocol |
| `independent/work/deliverables/HYPOTHESES.md`, `FREEZE.txt`, `AMENDMENTS.md` | The hypotheses and trial registry frozen at 12:39:31Z (SHA-256 `9b87c839...fd2d6`, checked), and every change made after |
| `independent/work/deliverables/runs/runlog.jsonl`, `results/` | 414 logged runs and every result table |
| `independent/work/code/` | Its engine, a second transcription of the spec, invariant checker, tests and experiments (Node, no dependencies) |
| `independent/work/deliverables/reconcile/` | `CONFIGS.json` (the eight configurations) and `SHA256SUMS.txt` of its output files. The CSVs are not stored (4.9 MB); the code regenerates them identically |

## Reconciliation with this repository's engine

Both engines ran the eight configurations in `CONFIGS.json` on `data/clean/soxl_daily.csv` (4,218 bars) and wrote per-day books and every fill.
`verify/reconcile_external.js` compares them cell by cell.

| Config | Settings | Final equity (both engines) | Fills |
|---|---|---|---|
| R0 | the card's defaults | 570.4349156583941 | 1,908 |
| R1 | buy-first, 10 bps slippage | 567.1302557245945 | 1,916 |
| R2 | scaled baseline (50%) | 280.7998165578368 | 1,139 |
| R3 | scaled baseline 70% | 5632.0101975581 | 917 |
| R4 | scaled 70% + income only near highs | 5604.42698576775 | 915 |
| R5 | capital 10,000, baseline 5,000 (real-share rounding) | 57187.75746958279 | 1,717 |
| R6 | Wilder ATR 20, M 0.8, plus25, sell-first | 546.052318301051 | 1,494 |
| R7 | whole shares, income reinvested | 1532.8646999999996 | 53 |

**Result: no difference.** In all eight, every one of the 33,744 daily cells (4,218 days x 8 columns) is bit-for-bit identical, and every fill
(side, quantity, price, limit, income) is identical. The independent engine never saw our results, so reproducing $570.4349... to the last digit
is a real check that the spec is implemented the same way twice, including the `share_scale` rounding, the income cliff, the scaled baseline and the
near-high gate.

What this does and does not show. It shows two separately written programs agree on what the spec says. It does not show the spec is the card:
the four worked examples tie it to the card's own figures, but every place the spec marks an interpretation was shared by both. The independent
author also wrote its own checker and tests, so its report calls the agreement "transcription consistency" and says real independence comes from this
comparison. The researcher is the same model family as the session that wrote our engine and spec, so shared blind spots are possible.

To repeat it:

```sh
sh validation/independent/setup_data.sh                      # copies the pinned data into place, checks hashes
node verify/reconcile_external.js export  --configs validation/independent/work/deliverables/reconcile/CONFIGS.json \
     --data data/clean/soxl_daily.csv --out /tmp/ours
(cd validation/independent/work/code && node reconcile.js ../../data/soxl_daily.csv ../deliverables/reconcile/CONFIGS.json /tmp/theirs)
cp validation/independent/work/deliverables/reconcile/CONFIGS.json /tmp/theirs/
node verify/reconcile_external.js compare --a /tmp/ours --b /tmp/theirs --configs /tmp/theirs/CONFIGS.json
```

## What the independent researcher found (its numbers; read REPORT.md for caveats)

Fresh $100 from 2010-03-11 to 2026-12-15, price-only, no costs:

| | Final value | Per year | Worst fall |
|---|---|---|---|
| Buy and hold | $4,691 | 25.8% | -90.5% |
| The card (K0) | $570 | 11.0% | -34.5% |
| Scaled 50% (K2) | $281 | 6.4% | -31.9% |
| Scaled 70% (K3) | $5,632 | 27.2% | -73.5% |
| Scaled 70%, income near highs (K4) | $5,604 | 27.2% | -75.8% |

- **Mechanics, accounting, look-ahead: sound.** 185 hand and synthetic assertions, a mutation test (19 of 20 injected bugs caught; the 20th is an equivalent mutant), about
  33,000 accounting checks, and 3,060 perturbation tests (days after t changed, decisions through t compared) found no look-ahead. The one invariant failure is its own stress model C5, invalid by construction.
- **Why the card lags buy and hold: exposure.** K0 holds about 20% of its account in SOXL on average; 88.9% of its growth gap to buy and hold is that.
- **No parameter setting shows an edge over a matched constant-exposure account** (all 2,916 settings negative; White's reality check p = 0.77; Romano-Wolf rejects none). **But the researcher found its own registered yardstick is biased**
  against variable-exposure strategies (zero-edge synthetic worlds give the card -0.5 to -2.7 points a year, and it missed a planted mean-reversion edge). A fairer, exploratory measure puts the trading itself at +0.09 points a year
  for the card (interval -0.06 to +0.24), turning negative (-0.25) if a limit must be traded through by 1% to fill. Treat "no edge" and "an edge" as both unproven.
- **The scaled 70% versions beat buy and hold only on the full file.** Without 2026 they lose ($4,844 vs $6,542 for K3), they win in 35% of 3-year starts, and they end below their matched control (and beat it in at most 10% of rolling starts). K3 is erratic: baseline 68 instead of 70 gives $3,226 instead of $5,632.
- **At $100, costs and order types decide everything.** A fixed 5 cents per fill removes 19% of the card's final value (its average fill is $1.45); the card needs fractional limit orders, and with whole shares it becomes a different strategy ($1,533, -77% worst fall).
- **Three weaknesses it ranks highest:** the biased control; one path with an unverifiable 2026 tail and 40% of bars from one vendor; the spec's fractional-limit-order, touch-fill, zero-cost assumptions.

## Checks made here on its claims

- Its freeze hash matches the frozen file, and its run log's first real-price run (12:41:46Z) is after the freeze (12:39:31Z).
- Buy and hold ($4,691.05) and all four matched-exposure controls ($720.85, $472.95, $6,997.59, $7,179.41) were recomputed from `data/clean/soxl_daily.csv` with a few lines of code and agree to the cent.
- **The 2026 tail against SOXX.** Its report notes that the worst day in the file is 2026-11-05 (SOXL -38.71%, a little worse than the 2020-03-16 example in `DATA_NOTES.md`) and that the 2026 tail cannot be verified against a primary source. That date is also when Yahoo reports SOXX's 3-for-1 split, so we checked
  whether it could be a split artefact. It is not: SOXX's split-adjusted move that day was -12.15% (3 x = -36.4%), a gap of 2.3 points, inside SOXL's normal tracking error against 3 x SOXX in 2026 (daily
  standard deviation 0.45%, largest 2.7%). SOXL's 2026 path (42.03 to a 300.77 high on 2026-06-22 to 30.14) is matched by SOXX (100.38 to 218.34 to 129.36). That makes a SOXL-only data error unlikely; both series come from Yahoo, so it is
  still not a primary-source check.
- The largest SOXL-versus-3 x SOXX gaps are 2020-03-16/17 (+7.1 and -16.5 points). Over the two days together SOXL fell 32.5% and daily-reset 3x compounding of SOXX's two moves predicts 31.3%, so the pair reconciles to about 1.1 points.

## Not covered

No price has been compared with an exchange or issuer document. Taxes, dividends, interest on cash and real broker rules (fractional limit orders, minimum increments) were not tested. The Nasdaq download behind SOXL
is not stored in this repository, so the independent data audit (`audit1-4.js`) cannot be rerun from a clone.

`../soxl-cpt/` (a different Python project added to this branch separately) is not part of this validation.
