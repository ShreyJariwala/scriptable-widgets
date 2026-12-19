# SOXL core-position strategy: backtest toolkit

Backtest of the "Complete Core Position Trading System" card on actual SOXL daily history, $100 start.
Node only, no dependencies. Rules are pinned down in [SPEC.md](SPEC.md).

## Status (2026-12-16)

| Item | State |
|---|---|
| Engine, metrics, rolling starts, stress windows, 1,944-run sensitivity grid | Built, 140 tests pass |
| Card's four worked examples | Reproduced exactly (`test/engine.test.js`) |
| Independent second implementation, written from SPEC.md by a pass that never saw `src/` | Done. Agrees with the engine on every fill and daily balance across 18 configs x 6 series, 120 random grid cells, and 3,000 random `planOrders` states. Mutation checks confirm the comparison fails when a bug is injected |
| Dataset builder (merge, repair, split basis, reconcile, provenance) and the format parsers (Nasdaq, Yahoo, Stooq, Alpha Vantage) | Built, tested on synthetic fixtures |
| **SOXL data** | **Full range, provisional.** 4,218 daily bars, 2010-03-11 to 2026-12-15. 2016-12-16 onward is the Nasdaq file (2,512 rows) cross-checked day by day against Yahoo; 2010-03-11 to 2016-12-15 (1,706 bars) comes from **Yahoo alone**. Yahoo is an aggregator, and SEC, Direxion, Stooq and Nasdaq's API could not be reached from the sandbox, so nothing is confirmed against an issuer or exchange document. Both Nasdaq validation errors are repaired from Yahoo. See `data/README.md` |
| Split history | Yahoo reports 4:1 on 2015-05-20 and 15:1 on 2021-03-02. `verify/split_grid_check.js` confirms both ratios and dates from the prices alone (adjusted prices multiplied by 60, 15 and 1 land back on whole cents, changing on exactly those days). Consistent with the splits, not an issuer notice |
| **Other funds** | SOXX, QQQ and TQQQ pulled from Yahoo alone (2010-03-11 to 2026-12-14, price-only, no dividends), built with `data/build_<fund>.json`; the Yahoo downloads, the CSVs converted from them and the clean CSVs are all stored in `data/` and pinned by SHA-256 (next row). Splits (SOXX 3:1 twice, TQQQ eight) pass `verify/split_grid_check.js` except TQQQ's oldest stretch, which is too scaled for the whole-cent test and is marked inconclusive. Provisional for the same reasons as SOXL's first 6.8 years |
| **Pinned input data** | `data/inputs.lock.json` lists the SHA-256, size, row count, date range and origin of every stored price file (12 files: for each of SOXL, SOXX, QQQ and TQQQ the Yahoo JSON as downloaded, the CSV converted from it, and the clean CSV the model reads). Every run checks the file it loads against the lock, refuses a changed file unless told otherwise, and writes the file hash, pin status, engine commit and **every parameter** (marked when changed from default) into `report.md` and `summary.json`. See *Pinned inputs* in `data/README.md` |
| **Independent validation** | A separate Claude session, given only the spec and the data, wrote its own engine and froze 49 hypotheses before testing (`validation/`). Its engine matches this one **bit for bit** (every daily cell and fill) on eight configurations including the card, the compounding and near-high variants, Wilder ATR, whole-share and slippage runs. Findings: mechanics and look-ahead sound; no parameter setting shows an edge over a matched-exposure account, though its own control is biased against variable exposure; scaled-70% results hinge on the 2026 tail and on tiny parameter changes; at $100 fixed costs and fractional-order assumptions dominate. Read `validation/README.md` and `validation/independent/work/deliverables/REPORT.md` |
| **Compounding and harvest options** | Opt-in, default off (the defaults reproduce the card exactly, SOXL still ends at $570.4349). `baselineMode: "scaled"` makes the share target a fixed share of the account instead of fixed dollars; `incomeWhen: "nearHigh"` takes income only when the account is within `incomeHighTol` (5%) of its best. SPEC.md section 9; checked by the independent implementation and a 3,000-config fuzz. Switch them on in the machine room's *Tune the machine* panel (presets included) |
| **Cross-fund study** | `results/fund-comparison/report.md`: 11 machine variants plus buy and hold and share-split controls, on four funds. Summary: a fixed-dollar baseline keeps exposure small, which is why the card's result is linear; compounding lifts the result roughly in line with exposure, but risk-adjusted returns stay near buy and hold's, and no harvest rule tested beat simply holding on most funds. Reproduce with `node tools/compare_funds.js` (below) |
| **Results on real SOXL data** | **Provisional**, full 16.8 years, one source for the first 6.8 of them. See `results/full-history-provisional/report.md`; run it to get `chart.html`, `invest100.html` and `machine.html`. The earlier 10-year-only run stays in `results/nasdaq10y-provisional/` |

## Run it for real: the live planner

`live/` turns the strategy into a daily order plan you can run from an iPhone (Scriptable widget, app and a Shortcuts
notification) and, for free, from Google Apps Script (email) or GitHub Actions (push). It plans orders only; it never
trades. Start with [live/README.md](live/README.md). It reuses the engine exactly (`planNext` in `src/engine.js` is the
backtest's own per-day step), and `test/live.test.js` checks that tomorrow's plan is what the backtest then does.

## Run it

```bash
npm test                                   # 173 tests, about 40 seconds
node tools/lock_inputs.js --check          # are the stored price files still exactly the pinned bytes?

# 1. put raw CSVs in data/raw/, copy data/build.example.json to data/build.json, fill it in
node tools/fetch.js <url> data/raw/<file>.csv --source <name>      # optional: records URL, time, hash
node src/build.js data/build.json          # merge, repair, reconcile; exits 2 if errors remain

# 2. run everything on the clean file
node src/run.js --data data/clean/soxl_daily.csv --out out/soxl

# any other fund: the symbol is read from the file name (or pass --symbol) and only labels the outputs
node src/run.js --data data/clean/soxx_daily.csv --out out/soxx

# a run checks its data file against data/inputs.lock.json first; a changed file is refused
# (--allow-data-change uses it anyway and marks the result "CHANGED since pinned"; --lock <file> picks another lock)

# the cross-fund study (about 25 s)
node tools/compare_funds.js --out results/fund-comparison data/clean/soxl_daily.csv:SOXL data/clean/soxx_daily.csv:SOXX data/clean/qqq_daily.csv:QQQ data/clean/tqqq_daily.csv:TQQQ

# pipeline demo on synthetic data (clearly bannered, NOT SOXL)
node src/run.js --synthetic whipsaw

# checks to run on any real dataset before trusting its report
node verify/reconcile_real.js data/clean/soxl_daily.csv
```

**To learn how the strategy works, open `out/<name>/machine.html` ("the machine room").** It lays the rules out as six stages (what it knows tonight, the anchor, the two traps, the order sizes, the market day, settling the books) and runs them **one trading day at a time** on the real bars: *Step* moves one stage, *Next trade* jumps to the next day something happens, *Play* runs it, and a guided tour stops at the first buy, first sell, first income, a gap, a day both traps fire, a thin-reserve day, the best and worst days. A candlestick chart shows both traps every day, a before/after table shows the books, and "Tune the machine" re-runs the whole history when you move a rule (trade size, trap distances, reserve floor, baseline, income on or off, whole shares). A **scoreboard** card races the machine against buying $100 of SOXL on day one and never trading (and against a no-trade $50 shares + $50 cash split), on a log chart with the verdict in plain numbers: final values, years the machine won, worst falls, and the 1,944-setting and rolling-window results from the full backtest. It runs the engine inside the page, so the numbers are the backtest's (the default run ends at the same figure as `report.md`). It says plainly that this is a replay: nothing in this repository connects to a broker, and a live version would run one cycle per trading day (about 252 a year), not 24/7.

Open `out/<name>/invest100.html` for the plain "what happens to my $100" story. It has a **start-date picker** (type a date, click a preset, or link to `#start=YYYY-MM-DD`): the page carries the price bars and the engine itself and re-runs the strategy from that day with a fresh $100 to the end of the data, entirely in the browser. It shows the **total income** taken out of the account (the harvest: up to half of each sale's proceeds while the cash reserve is at least half full), income year by year, how much of that income is realized profit versus original money coming back, the year-end balances, best and worst moments, and what it takes to trade it. Also open `chart.html` for the analysis charts (equity on a log scale, drawdowns, cash-reserve
health, where the money sits). It is one self-contained file with light and dark mode, range presets,
hover readouts, and the tables underneath.

Outputs in `out/<name>/`: `report.md`, `machine.html`, `invest100.html`, `chart.html`, `equity_curve.csv`, `fills.csv`, `sensitivity_grid.csv`,
`sensitivity_one_at_a_time.csv`, `rolling_windows.csv`, `summary.json`.

## What the data step must still do (handoff steps 1 to 3)

| Step | How |
|---|---|
| Step | State |
|---|---|
| 2010-03-11 to 2016-12-15 history | **Done, from Yahoo only** (1,706 bars). Still wanted: a second source for these years, ideally the issuer's NAV history or an exchange feed. Any CSV you can download works as a `crosscheck` |
| A second independent source over the Nasdaq range | **Done for 2016-12-16 to 2026-12-14.** Yahoo and Nasdaq closes differ by a median 0.000003%; the only large gaps are the flagged bars below. The last bar, 2026-12-15, is Nasdaq only (Yahoo had no prices for it) |
| The four Nasdaq defects | 2023-06-05 (high below open) and 2026-04-20 (flat bar, volume N/A) are repaired from Yahoo, which has valid bars for both. 2026-04-17 keeps Nasdaq's placeholder volume (prices agree with Yahoo; volume is not used). 2026-07-31 is identical in both sources, so it is a real bar |
| Split history | Yahoo's two splits are confirmed from the price data, not from an issuer. **Still open:** read the Direxion notice or SEC filing for 2015-05-20 (4:1) and 2021-03-02 (15:1) and replace the `source` text in `data/build.json` |

## Review findings so far

From the independent implementation and my own review. Details in [verify/independent.notes.md](verify/independent.notes.md).

| Finding | Why it matters |
|---|---|
| At a $50 baseline, trade size T is about $2, so **whole-share rounding almost never lets an order through** once the price is above a few dollars. With synthetic prices around $20 it made 0 trades; at $300 it cannot even make the opening purchase | The "fractional vs whole" grid dimension is mostly "trades vs does not trade". The grid reports zero-trade runs separately. The card's 30-share switch only makes sense for baselines in the thousands, as in its worked examples |
| Sells fire at the open every day while price sits far above E, always for the same dollar size | Looks like the intended mean reversion, but in a long trend it sells a constant slice daily. Worth reading the real fills in the run-up to the 2026 peak |
| Dust trades: with cash nearly exhausted the cash cap shrinks buys to cents, and they still count as buys | 147 of 547 buys are under $0.10. Read the buy count as "buy orders that filled", not as meaningful activity |
| Split-adjusted prices change what "30 shares" means. Before 2015-05-20 a real share was 60 adjusted shares, so $50 looked like 75 shares and tripped the hybrid rule's switch to whole shares | Fixed with a per-bar `shareScale` (SPEC.md): whole-share rounding and the 30-share test count real shares held that day. Hybrid is now exactly fractional on the real series (the most real shares ever held is 3.03). Before the fix, the full-history base case read $561.70 instead of $570.43. Prices and dollars are untouched; the independent implementation was updated and still agrees on all 77,818 real fills |
| Slippage is applied to fills at the limit too, so a fill can be worse than its limit | Conservative for limit fills; realistic only for gap fills at the open |
| The income rule jumps from 0% to 25% of proceeds at exactly H = 50%, compared without a float tolerance | A 0.4999999 vs 0.5 rounding difference flips the whole income. Rare, noted, not changed because the spec says "H < 50%" |
| `equity` includes banked income, which can never fund a buy | Report both; compare `ex-banked` against any reinvesting alternative |

## What the full-history run shows (provisional)

Nasdaq plus Yahoo, 2010-03-11 to 2026-12-15, base case, both Nasdaq errors repaired. Numbers are from `results/full-history-provisional/report.md`.

| Question | Answer on this data |
|---|---|
| Final equity from $100 | Strategy incl. banked income $570.43; buy and hold $4,691.05; static 50/50 (never trades) $2,371.31; cash $100 |
| Is that $570 "account" money? | No. $525.49 of it is income banked outside the account (5.3x the original $100, about $31 a year). The account ended at $44.95 (1.23 shares plus $7.84 cash), down 55% |
| Drawdown | Strategy incl. banked -34.5%; account only -82.5%; buy and hold -90.5% |
| Did any setting beat buy and hold? | None of the 1,944 grid runs. Range $527 to $2,015; the top end is whole-share runs, which at the real 2010 price of about $39 hold one share and almost never trade, so they mostly ride the opening position |
| Did trading beat just holding the opening 50/50? | No, by a wide margin: $570 vs $2,371. Trading cut the worst fall from -89.8% only by counting banked income as safe |
| Rolling 3y / 5y starts | Beat buy and hold in 27% / 21% of windows; never lost money, while buy and hold lost money in 13% of 3y windows |
| Cash reserve | Health below 35% on 16.5% of days and below 50% (no income) on 27.4% |
| Compared with the 10-year-only run | Strategy $407.64 vs buy and hold $729.20 from 2016-12-16. The extra 2010-2016 years add a lot to buy and hold (on this data a $100 buy-and-hold fell to $53 in October 2011 and reached $46,812 in June 2026, so 882x from low to peak) and little to the strategy |

The earlier 10-year-only results are kept in `results/nasdaq10y-provisional/`.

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
src/machine.js       "machine room" page shell          src/machine_calc.js  one day's plan, fills and balances, from the engine (also runs in the page)
src/machine_client.js machine room UI: stages, chart, tour, tuning
src/study.js         variants and controls for the cross-fund study        tools/compare_funds.js  its CLI
src/lock.js          pin check for input files          tools/lock_inputs.js  writes and checks data/inputs.lock.json
validation/          independent engine and report; verify/reconcile_external.js compares two engines cell by cell
live/                the live planner: core.js, scriptable/ (iPhone app), apps-script/, github-actions/, cli.js, dist/ (built bundles)
verify/              independent implementation and its notes
test/                node:test suites; synth.js makes SYNTHETIC series for code-path tests only
tools/fetch.js       download with provenance sidecar     tools/yahoo_to_csv.js  Yahoo JSON to CSV, lossless, with a record
verify/split_grid_check.js  checks split ratios and dates against the prices (whole-cent test)
```
