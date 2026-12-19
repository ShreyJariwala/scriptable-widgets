# SOXL delayed-cap iteration log

Keep fixed CPT as the reference strategy. No stage achieved higher wealth with equal or shallower drawdown in the latest 50 months. Slower baseline growth had the most passes across the historical windows, but these were all drawdown ties at primary costs.

## Repeated comparisons

Each of 48 quarterly starts resets capital to $20,000 and covers 50 months of daily Yahoo Finance SOXL bars. Primary costs are 5 bps commission plus 10 bps modeled slippage per execution. Stress costs are 10 plus 25 bps. Each row compares a stage against fixed CPT with identical costs and dates. A pass requires at least one cent more wealth and no deeper maximum daily closing drawdown. Counts below refer to windows. The windows overlap heavily and reuse previously examined data. They cannot establish an independent success probability.

| Stage | Higher wealth | Equal or smaller drawdown | Both | Both at stress costs | Both at both cost levels | Median wealth difference at primary costs |
|---|---:|---:|---:|---:|---:|---:|
| 0 Original delayed cap | 42 | 17 | 14 | 16 | 14 | +$3,537 |
| 1 Orders sized before open | 39 | 17 | 15 | 16 | 15 | +$2,901 |
| 2 Slower baseline growth | 41 | 25 | 20 | 22 | 19 | +$2,723 |
| 3 Pause downtrend buys | 19 | 38 | 15 | 17 | 15 | −$307 |

## Mechanics and observations

All stages use the project's 14-session Wilder ATR, multiplier 0.50 and prior-close limit calculations. At month-end, the close must reach or exceed its 200-session moving average for a baseline increase. The baseline never declines. The 50% check activates on the first session with a baseline above $10,000. Cash and share holdings carry forward. The previous day's shares are split-adjusted before orders. The one-share minimum and daily order limits remain in force.

1. **Reproduce the original.** Stage 0 sets the baseline to the greater of its current value and the lesser of half of equity and half of cash. It observes the opening price to size trims and assumes an immediate fill at that price. The reproduced latest primary wealth of $75,429.22 matches the prior study. Actual opening execution may differ.
2. **Make quantities known before the open.** Stage 1 uses the previous close to sell enough shares to target 50% after costs, rounded up for whole-share orders. Execute that quantity at the next open and cancel both ordinary orders on trim days. Otherwise reserve capacity for buys at the buy limit, including costs. Overnight gaps can exceed this soft cap. The latest window had ten opening breaches. This stage changes trim timing, trim-day order eligibility and buy sizing together, so the result measures their combined effect.
3. **Slow the baseline increase.** Stage 2 keeps stage 1 execution and replaces half of cash with $10,000 plus one quarter of cash above $20,000. Keep the half-equity ceiling. The largest additional drawdown versus fixed CPT shrank from 19.13 percentage points in stage 1 to 8.77 in stage 2. Only four windows needed opening trims at primary costs. The baseline rule itself reduced exposure. All 20 joint passes had the same maximum drawdown as fixed CPT.
4. **Pause buys in a downtrend.** Stage 3 keeps stage 2 and suspends buys after activation whenever the preceding close falls below its 200-session moving average. Sales continue. Six of its 15 primary passes had strictly shallower drawdowns than fixed CPT. Median wealth fell below fixed CPT and the latest result missed both conditions.

## October 18, 2022 through December 18, 2026

Across 1,047 sessions, both intraday order priorities gave identical results at the precision shown. All cap variants activated on June 1, 2023 under primary costs.

| Stage | Primary wealth | Primary maximum drawdown | Stress wealth | Stress maximum drawdown |
|---|---:|---:|---:|---:|
| Fixed CPT | $62,489 | −31.92% | $63,155 | −31.71% |
| 0 Original | $75,429 | −49.19% | $73,876 | −51.05% |
| 1 Preopen | $76,337 | −51.05% | $74,959 | −49.19% |
| 2 Slower | $68,043 | −40.69% | $68,734 | −41.20% |
| 3 Trend pause | $61,934 | −32.57% | $61,602 | −33.58% |

## Reproduce and audit

With the pinned dependencies installed, run `python iterate.py` from the project directory. Run `python -m unittest discover -s tests -q` for the 25 regression tests. The script checks the input checksum, exchange sessions, matching wealth before activation, cash, monotonic baselines, daily trade limits, buy exposure and conflicting trim-day trades. The latest daily exports independently reconcile to the reported ending wealth and drawdowns. Costs are assessed on each execution. Daily data cannot model order queues, exact intraday sequencing or continuous exposure control.

[Plan recorded before testing](PLAN.md) · [Aggregate counts](aggregate.csv) · [All 490 runs](windows.csv) · [Latest daily positions](latest_daily.csv) · [Latest transactions](latest_trades.csv)
