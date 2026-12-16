# SOXL core-position strategy: backtest toolkit

Backtest of the "Complete Core Position Trading System" card on actual SOXL daily history, $100 start.
Node only, no dependencies. Rules are pinned down in [SPEC.md](SPEC.md).

## Status (2026-12-16)

| Item | State |
|---|---|
| Engine, metrics, rolling starts, stress windows, 1,944-run sensitivity grid | Built, 96 tests pass |
| Card's four worked examples | Reproduced exactly (`test/engine.test.js`) |
| Independent second implementation, written from SPEC.md by a pass that never saw `src/` | Done. Agrees with the engine on every fill and daily balance across 18 configs x 6 series, 120 random grid cells, and 3,000 random `planOrders` states. Mutation checks confirm the comparison fails when a bug is injected |
| Dataset builder (merge, repair, split basis, reconcile, provenance) and the format parsers (Nasdaq, Yahoo, Stooq, Alpha Vantage) | Built, tested on synthetic fixtures |
| **SOXL data** | **Partial.** One Nasdaq file (2016-12-16 to 2026-12-15, 2,512 rows) received 2026-12-16; its SHA-256 differs from the one in the handoff, so it is a fresh download. Still missing: 2010-03-11 to 2016-12-15, a second source, and split verification against Direxion/SEC. The sandbox that built this cannot reach those sites |
| **Results on real SOXL data** | **Provisional**, 10-year window only, one source, 2 bad bars left in as-is, split adjustment unverified. See `results/nasdaq10y-provisional/report.md`; run it to get `chart.html` |

## Run it

```bash
npm test                                   # 96 tests, a few seconds

# 1. put raw CSVs in data/raw/, copy data/build.example.json to data/build.json, fill it in
node tools/fetch.js <url> data/raw/<file>.csv --source <name>      # optional: records URL, time, hash
node src/build.js data/build.json          # merge, repair, reconcile; exits 2 if errors remain

# 2. run everything on the clean file
node src/run.js --data data/clean/soxl_daily.csv --out out/soxl

# pipeline demo on synthetic data (clearly bannered, NOT SOXL)
node src/run.js --synthetic whipsaw

# checks to run on any real dataset before trusting its report
node verify/reconcile_real.js data/clean/soxl_daily.csv
```

Open `out/<name>/invest100.html` for the plain "what happens to my $100" story. It has a **start-date picker** (type a date, click a preset, or link to `#start=YYYY-MM-DD`): the page carries the price bars and the engine itself and re-runs the strategy from that day with a fresh $100 to the end of the data, entirely in the browser. It shows the **total income** taken out of the account (the harvest: up to half of each sale's proceeds while the cash reserve is at least half full), income year by year, how much of that income is realized profit versus original money coming back, the year-end balances, best and worst moments, and what it takes to trade it. Also open `chart.html` for the analysis charts (equity on a log scale, drawdowns, cash-reserve
health, where the money sits). It is one self-contained file with light and dark mode, range presets,
hover readouts, and the tables underneath.

Outputs in `out/<name>/`: `report.md`, `invest100.html`, `chart.html`, `equity_curve.csv`, `fills.csv`, `sensitivity_grid.csv`,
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
| Dust trades: with cash nearly exhausted the cash cap shrinks buys to cents, and they still count as buys | 147 of 547 buys are under $0.10. Read the buy count as "buy orders that filled", not as meaningful activity |
| Hybrid rounding never switched to whole shares on the real series (most shares ever held: 12.4) | Hybrid and fractional gave identical results, and in fractional mode the rules are scale-free, so rescaling every price by one factor cannot change them. A wrong factor on only the older part would show as a jump at the splice, and this file has none. Whole shares could matter for 2010 to 2016 if adjusted prices there are tiny |
| Slippage is applied to fills at the limit too, so a fill can be worse than its limit | Conservative for limit fills; realistic only for gap fills at the open |
| The income rule jumps from 0% to 25% of proceeds at exactly H = 50%, compared without a float tolerance | A 0.4999999 vs 0.5 rounding difference flips the whole income. Rare, noted, not changed because the spec says "H < 50%" |
| `equity` includes banked income, which can never fund a buy | Report both; compare `ex-banked` against any reinvesting alternative |

## What the first real run shows (provisional)

Nasdaq 10-year file, base case, no repairs. Numbers are from `results/nasdaq10y-provisional/report.md`.

| Question | Answer on this data |
|---|---|
| Final equity from $100 | Strategy incl. banked income $407.64; buy and hold $729.20; static 50/50 (never trades) $414.60 |
| Is that $407 "account" money? | No. $362.74 of it is income banked outside the account. The account itself ended at $44.91 (1.23 shares plus $7.80 cash), down 55% |
| Drawdown | Strategy incl. banked -27.0%; account only -82.5%; buy and hold -90.5% |
| Did any setting beat buy and hold? | None of the 1,944 grid runs ended above buy and hold. Range $254.77 to $448.48 |
| Did trading beat just holding the opening 50/50? | No: $407.64 vs $414.60, in a window where it cut the drawdown from -88.8% to -27.0% only by counting banked income as safe |
| Rolling 3y / 5y starts | Beat buy and hold in 41% / 48% of windows; never lost money, while buy and hold lost money in 21% of 3y windows |
| Cash reserve | Health below 35% on 18.6% of days and below 0.1% on 89 days; its low was effectively zero (under 0.0001%) on 2023-02-01. 27% of buys are under 10 cents because cash was nearly gone |
| Do the two bad bars matter? | Removing 2026-04-20 changes final equity by +0.72%; removing 2023-06-05 by -0.20%. The engine booked a sale (0.0214 shares at 94.68) on the 2026-04-20 bar, which has no real prices |

## Layout

```
SPEC.md              executable rules, interpretations marked, output contract
src/engine.js        strategy (pure, no I/O)           src/metrics.js     CAGR, drawdown, Sharpe, ...
src/data.js          parse, validate, splits, merge    src/calendar.js    NYSE calendar (rules-based)
src/build.js         dataset builder + provenance      src/reconcile.js   two-source reconciliation
src/sensitivity.js   grid + one-at-a-time              src/rolling.js     rolling starts + stress windows
src/run.js           CLI                               src/report.js      markdown report
src/invest.js        "your $100" page shell             src/invest_calc.js story numbers for any start date (also runs in the page)
src/invest_client.js page logic (picker, income, tables)   src/chart_client.js chart renderer (shared by both pages)
verify/              independent implementation and its notes
test/                node:test suites; synth.js makes SYNTHETIC series for code-path tests only
tools/fetch.js       download with provenance sidecar
```
