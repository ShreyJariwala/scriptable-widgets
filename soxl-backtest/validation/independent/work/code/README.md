# Code for the independent SOXL CPT validation

Node 22, CommonJS, no dependencies, no network. Everything is deterministic (fixed seeds, `SEED0 = 20261219`).

Layout of the checkout (the folder that contains `data/`, `spec/` and `work/`):

```
data/                      input files (read only, hashes in data/SHA256SUMS.txt)
spec/SPEC.md               the strategy specification
work/code/                 this folder (run every command from here)
work/deliverables/         reports, frozen hypotheses, results, run log, reconciliation files
work/scratch/              raw console output of each script (not needed to reproduce)
```

The data directory defaults to `../data` relative to `work/` (that is `<checkout>/data`). Override with `CPT_DATA_DIR=/path/to/data`. The run log path defaults to `work/deliverables/runs/runlog.jsonl`; override with `CPT_RUNLOG=/path/file.jsonl` (use this for reproduction runs so the official log is not appended to).

## Library (`lib/`)

| file | purpose |
|---|---|
| `csv.js`, `data.js` | own CSV parser (strict numbers, sha256), loader and OHLC validator |
| `calendar.js` | NYSE trading calendar generated from rules (used only by the data audit) |
| `engine.js` | my implementation of SPEC sections 1-9 (`runBacktest`, `planOrders`, `incomeSplit`, `atrSeries`, `roundQty`) with optional stress hooks in `cfg.x`; without `x` the path is exactly the spec |
| `engine_ref.js` | a second, deliberately differently written transcription of the spec, for differential testing |
| `invariants.js` | independent re-derivation of limits and checks of accounting, fills, income rule and sizing on a finished run |
| `rng.js`, `stats.js`, `metrics.js` | seeded random numbers; stationary bootstrap, ESS and other statistics; equity statistics, controls, AEG |
| `exp.js`, `runlog.js` | shared experiment helpers; append-only run log |
| `surface.js`, `worlds.js` | parameter surfaces, reality check, Romano-Wolf, deflated Sharpe; synthetic worlds from resampled real bars |

## Commands (in the order they were run)

```
# Phase 0: data audit (no strategy is run). Output copies are in ../scratch/audit*.out
node audit1.js ../../data
node audit2.js ../../data
node audit3.js ../../data
node audit4.js ../../data ../deliverables/flagged_bars.json

# Phase 2: mechanics (synthetic and hand-built bars only)
node test_mechanics.js        # 172 assertions, differential test engine vs reference (600 random paths)
node test_mechanics2.js       # 13 supplementary assertions (boundaries, cap-then-floor, huge M)
node mutation_check.js        # injects 20 bugs into a copy of the engine and checks the tests catch them (19/20)

# Reconciliation outputs R0..R7 on the given file (produced once, never changed afterwards)
node reconcile.js ../../data/soxl_daily.csv ../deliverables/reconcile/CONFIGS.json ../deliverables/reconcile

# Phase 3: registered tests (each writes ../deliverables/results/<name>.json and appends to the run log)
node exp_core.js              # stakes, controls, AEG tests, attribution, A5/A6/A8, F8 factorial, tails, regimes
node exp_lookahead.js         # A7, B1, B2
node exp_exec.js              # C1-C7
node exp_costs.js             # D1-D4
node exp_surface.js           # E1-E5, B4, A6 on the 2,916-config surface (about 3 minutes)
node exp_rolling.js           # B3, G1, G8 (first pass)
node exp_rolling_ess.js       # amendment A3: ESS of the registered window outcome
node exp_placebo.js           # F3
node exp_worlds.js            # G3-G6 and the W-R stakes distribution
node exp_data.js              # H1-H4 (data scenarios S1-S6)

# Post-freeze extras (see ../deliverables/AMENDMENTS.md)
node exp_explore.js           # amendment A2: EXPLORATORY decomposition, null calibration, baseline sensitivity
node check_all.js             # amendment A4: invariant checker on every real-data grid configuration
node report_tables.js         # formats results/*.json into results/tables.md and the Holm table (runs no strategy)
```

Reproduction check used for the final report: `CPT_RUNLOG=../scratch/repro/runlog.jsonl node reconcile.js ../../data/soxl_daily.csv ../deliverables/reconcile/CONFIGS.json ../scratch/repro` reproduces all sixteen `R*_days.csv` and `R*_fills.csv` byte for byte.

## Conventions worth knowing

* Share counts in all files are split-adjusted ("adjusted shares"); `share_scale` converts to real shares for the hybrid whole/fractional rule.
* `K0..K7` are the named configurations of `HYPOTHESES.md` section 2 (identical to R0..R7 in `reconcile/CONFIGS.json`); `M4` = K0, K2, K3, K4.
* `AEG` is the annual excess log growth against a daily-rebalanced constant-exposure control matched to the strategy's own average exposure (the registered primary effect measure). It is biased against strategies with time-varying exposure; see REPORT.md, section on the control.
* Result JSON files are the single source for every number in REPORT.md. `results/verdicts.json` does not exist: verdicts were assigned by hand from the frozen decision rules and are listed with evidence in REPORT.md.
