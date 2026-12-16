# SOXL core-position strategy: backtest toolkit

Backtest of the "Complete Core Position Trading System" card on actual SOXL daily history, $100 start.
Node only, no dependencies. Rules are pinned down in [SPEC.md](SPEC.md).

## Status (2026-12-16)

| Item | State |
|---|---|
| Engine, metrics, rolling starts, stress windows, 1,944-run sensitivity grid | Built, 87 tests pass |
| Card's four worked examples | Reproduced exactly (`test/engine.test.js`) |
| Independent second implementation, written from SPEC.md by a pass that never saw `src/` | Done. Agrees with the engine on every fill and daily balance across 18 configs x 6 series, 120 random grid cells, and 3,000 random `planOrders` states. Mutation checks confirm the comparison fails when a bug is injected |
| Dataset builder (merge, repair, split basis, reconcile, provenance) and the format parsers (Nasdaq, Yahoo, Stooq, Alpha Vantage) | Built, tested on synthetic fixtures |
| **SOXL data** | **Not collected.** The cloud sandbox that built this cannot reach Nasdaq or Stooq, gets 403 from SEC and Direxion, and Yahoo rate-limits its IP. The 10-year Nasdaq file is not in this workspace either |
| **Results on real SOXL data** | **None.** Any number in `out/synthetic-demo-*` is random synthetic data and says nothing about SOXL |

## Run it

```bash
npm test                                   # 87 tests, a few seconds

# 1. put raw CSVs in data/raw/, copy data/build.example.json to data/build.json, fill it in
node tools/fetch.js <url> data/raw/<file>.csv --source <name>      # optional: records URL, time, hash
node src/build.js data/build.json          # merge, repair, reconcile; exits 2 if errors remain

# 2. run everything on the clean file
node src/run.js --data data/clean/soxl_daily.csv --out out/soxl

# pipeline demo on synthetic data (clearly bannered, NOT SOXL)
node src/run.js --synthetic whipsaw
```

Outputs in `out/<name>/`: `report.md`, `equity_curve.csv`, `fills.csv`, `sensitivity_grid.csv`,
`sensitivity_one_at_a_time.csv`, `rolling_windows.csv`, `summary.json`.

## What the data step must still do (handoff steps 1 to 3)

| Step | How |
|---|---|
| 2010-03-11 to 2016-12-15 history | Any source whose CSV you can download; list it as `fill` |
| A second independent full-range source | List as `crosscheck` (or `repair`); the build prints max and median difference and days over 0.5% and 1% |
| The four Nasdaq defects | 2026-04-20 (flat bar, volume N/A) and 2023-06-05 (high below open) are validation **errors**; a `repair` source replaces those rows. 2026-04-17 (placeholder volume) and 2026-07-31 (close equals prior close) are **warnings**: kept as-is and listed in the build log, to be resolved by reading the reconciliation against the second source |
| Split history | Confirm dates and ratios against Direxion and SEC EDGAR, then add them to `splits` with a `source` citation. Splits without one are refused |

## Review findings so far

From the independent implementation and my own review. Details in [verify/independent.notes.md](verify/independent.notes.md).

| Finding | Why it matters |
|---|---|
| At a $50 baseline, trade size T is about $2, so **whole-share rounding almost never lets an order through** once the price is above a few dollars. With synthetic prices around $20 it made 0 trades; at $300 it cannot even make the opening purchase | The "fractional vs whole" grid dimension is mostly "trades vs does not trade". The grid reports zero-trade runs separately. The card's 30-share switch only makes sense for baselines in the thousands, as in its worked examples |
| Sells fire at the open every day while price sits far above E, always for the same dollar size | Looks like the intended mean reversion, but in a long trend it sells a constant slice daily. Worth reading the real fills in the run-up to the 2026 peak |
| Slippage is applied to fills at the limit too, so a fill can be worse than its limit | Conservative for limit fills; realistic only for gap fills at the open |
| The income rule jumps from 0% to 25% of proceeds at exactly H = 50%, compared without a float tolerance | A 0.4999999 vs 0.5 rounding difference flips the whole income. Rare, noted, not changed because the spec says "H < 50%" |
| `equity` includes banked income, which can never fund a buy | Report both; compare `ex-banked` against any reinvesting alternative |

## Layout

```
SPEC.md              executable rules, interpretations marked, output contract
src/engine.js        strategy (pure, no I/O)           src/metrics.js     CAGR, drawdown, Sharpe, ...
src/data.js          parse, validate, splits, merge    src/calendar.js    NYSE calendar (rules-based)
src/build.js         dataset builder + provenance      src/reconcile.js   two-source reconciliation
src/sensitivity.js   grid + one-at-a-time              src/rolling.js     rolling starts + stress windows
src/run.js           CLI                               src/report.js      markdown report
verify/              independent implementation and its notes
test/                node:test suites; synth.js makes SYNTHETIC series for code-path tests only
tools/fetch.js       download with provenance sidecar
```
