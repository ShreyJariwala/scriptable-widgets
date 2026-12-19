# SOXL Core Position Trading backtest

This standalone Python project runs four strategies on daily SOXL bars from December 16, 2016 through December 15, 2026, inclusive. The bundled run covers all 2,512 trading sessions in the requested period plus 74 sessions of ATR warmup, beginning September 1, 2016.

## Reproduce the published run

Use Python 3.12 and run these commands from the project directory.

```sh
python -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
python -m unittest discover -s tests -v
python backtest.py
```

The tests and backtest read the bundled snapshot. The backtest verifies its SHA-256 against the provenance manifest before simulation. Open `results/dashboard.html` in a browser. Its charts and controls work offline. Open [ANALYSIS.md](ANALYSIS.md) for the results and interpretation.

To check for provider revisions while retaining the published snapshot and regression fixtures, refresh to a different path.

```sh
python market_data.py --output data/refreshed.csv --manifest data/refreshed.json
python backtest.py --data data/refreshed.csv --manifest data/refreshed.json --out refreshed-results
```

The downloader records the source of each row and validates the expected exchange sessions. It first uses yfinance, then tries Yahoo’s chart API for gaps and Nasdaq Historical Quotes for still-missing bars. The run used yfinance for 2,585 bars and for distributions and splits. Both Yahoo methods lacked the December 15, 2026 close, so Nasdaq supplied that complete OHLCV row. In the overlap, 2,505 of 2,510 valid Nasdaq and Yahoo bars matched on all four prices within 0.0051 USD. The largest difference was 0.253 USD on the provider’s split-normalized scale. Valid Yahoo rows took precedence. The adjustment-only `adj_close` field is blank on December 15 and is for reference. A download without usable corporate actions fails explicitly. With `--allow-partial`, an unresolved price gap ends the snapshot at the last contiguous session before the gap.

## Model and timing

- **Entry** uses the first trading session on or after the requested start date, at its open. CPT strategies invest $10,000 and retain $10,000 cash. Buy-and-hold invests $20,000. Fractional shares are allowed at entry and in dividend reinvestments. Cost scenarios charge entry costs within those allocations. CPT orders begin the following session.
- **Price and share units** start with provider OHLC prices and cash distributions normalized for splits. The engine converts both back to the units of each trading session and applies share splits before the open. SOXL’s 15-for-1 split took effect on March 2, 2021. This preserves the historical meaning of whole shares and the 30-share threshold. Dollar cost basis stays constant across a split, and provider volume is preserved as published. Adjusted Close is excluded from signals, fills and valuation.
- **Distributions** use entitlement based on shares owned before the ex-date session, after any applicable split. Cash is credited at the ex-date close. Buy-and-hold reinvests at that close and carries fractional shares. CPT strategies retain the cash for subsequent sessions. This approximates reinvestment and liquidity timing because actual distributions settle on the payment date.
- **Signals** use previous-close cash and shares, adjusted for applicable opening splits and previously scheduled baseline changes. Wilder’s 14-session ATR uses a simple initial average of the first 14 true ranges, then Wilder smoothing. The previous session’s ATR and close are converted to the current share units. The engine calculates both limit orders and their quantities before using the current session’s open or range.
- **Fills** give eligible opening gaps priority at the observed open. Remaining orders fill at their limits if the range reaches them. In daily bars where both orders touch intraday, run buy-first and sell-first as alternative sequences. The engine keeps both order sizes fixed throughout the day and caps execution by available cash and sellable shares. Whole-share limit orders apply when starting holdings are at least 30 shares. The engine skips nonpositive limits, permits fractional limit orders below 30 shares, and preserves at least one share after every sell.
- **Withdrawals** use cash immediately before each executed sale to calculate health. At or above 50% health, original CPT withdraws half of net sale proceeds multiplied by that health. The zero-cost principal run uses gross proceeds because gross equals net. Withdrawals remain outside trading equity and earn zero interest in the total-wealth series.
- **Compounding** evaluates `max(B_old, min(equity / 2, cash))` after the final exchange session of each relevant calendar period, including its close and credited distributions. The value takes effect the following session. Buy or sell decisions never change the current session’s baseline. Monthly, quarterly and calendar-year cadences use the same rule.
- **Costs** are per-side basis points of fill notional for commissions and an adverse slippage charge. The recorded fill price respects the limit. Charges reduce proceeds or increase acquisition costs, and buy sizing reserves cash for them. This models slippage as a separate cash charge while keeping the same price-and-touch rule.
- **Execution limits** follow from daily data. Touch-based fills assume sufficient executable volume at the limit. OHLC cannot show the path within a bar, order queue position, bid-ask spreads, partial fills due to liquidity, or the timing of intraday extremes. Reported drawdowns use close marks. Taxes, broker-specific sizing rules, external cash interest and market impact are outside the model.

## Scenarios and metrics

The principal strategy comparison uses (M = 0.50), zero costs and buy-first priority for ambiguous intraday fills. The sensitivity grid varies order priority, monthly versus quarterly versus annual compounding, commissions and slippage at 5/0, 0/10, 5/10 and 10/25 basis points, and all combinations of five entry dates and CPT multipliers of 0.25, 0.50 and 0.75. Each later entry has its own contemporaneous buy-and-hold benchmark. The fixed grid measures sensitivity across plausible choices.

Portfolio equity is share value plus cash. Total wealth adds cumulative withdrawals. Total return, CAGR, calendar-year returns, Sharpe, Sortino and primary drawdown use total wealth. The metrics also include portfolio-only maximum drawdown. First-day returns compare the close to the $20,000 funding value. CAGR uses elapsed calendar days and 365.2425 days per year. Sharpe uses daily arithmetic returns with a 0% risk-free rate and sample volatility. Sortino uses a 0% target and the root mean square of negative daily shortfalls, including zeros on other days. Both ratios use 252 sessions per year.

Drawdown recovery is the first close at or above the pre-drawdown peak. Results give the deepest episode’s peak, trough and recovery dates and the peak-to-recovery duration. Blank recovery fields indicate the peak was still unrecovered at the end. Annual returns chain from the preceding year’s final mark, with partial years at the end of the series or beginning of a run.

Average-cost accounting separates net realized gains from open-position gains and cash distributions. The engine enforces the identity `wealth − initial capital = realized profit + unrealized profit + distributions` at every close. Minimum cash reserve considers recorded transaction states and session closes. Buy counts include the opening investment and, for buy-and-hold, dividend reinvestments. Limit order counts are available separately.

## Files

| File | Contents |
|---|---|
| `market_data.py`, `engine.py`, `analysis.py`, `backtest.py`, `dashboard.py` | Downloader, execution engine, scenario and metrics code, entry point and HTML renderer |
| `data/historical_soxl.csv` | Validated OHLCV, distributions, split ratios, source labels and split factors |
| `data/provenance.json` | Source attempts, download time, software versions and snapshot checksum |
| `results/trade_ledger.csv` | Executed orders, corporate actions, resulting cash and shares, gains and withdrawals in chronological event order within each scenario |
| `results/daily_portfolio_history.csv` | Closing holdings, wealth, cash, baseline, ATR, submitted order sizes and limits for each scenario |
| `results/performance_metrics.csv` | Scenario definitions and full-period statistics |
| `results/annual_returns.csv`, `results/stress_windows.csv` | Calendar-year results and crash and rebound statistics |
| `results/dashboard.html` | Standalone interactive charts and comparison tables |
| `tests/test_backtest.py` | Automated rules, accounting and published-snapshot regression tests |
