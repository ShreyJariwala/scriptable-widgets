# SOXL adaptive CPT walk-forward test

The tested switcher finished ahead of dividend-reinvested buy-and-hold in both windows and had smaller maximum drawdowns. Fixed-baseline CPT finished with more wealth, smaller drawdowns, and higher Sharpe and Sortino ratios in both windows. The switcher did not clear the fixed-CPT benchmark.

| Fresh entry through Dec 18, 2026 | Strategy | Ending wealth | Return | Max drawdown | Sharpe |
|---|---|---:|---:|---:|---:|
| Jan 2, 2020 | Adaptive CPT | $49,321 | +146.60% | −67.35% | 0.523 |
| Jan 2, 2020 | Fixed-baseline CPT | $69,102 | +245.51% | −57.85% | 0.655 |
| Jan 2, 2020 | Annual CPT-C | $118,496 | +492.48% | −76.45% | 0.716 |
| Jan 2, 2020 | Buy-and-hold | $49,123 | +145.62% | −90.46% | 0.717 |
| Dec 18, 2025 | Adaptive CPT | $23,940 | +19.70% | −65.26% | 0.674 |
| Dec 18, 2025 | Fixed-baseline CPT | $33,703 | +68.51% | −33.21% | 1.377 |
| Dec 18, 2025 | Annual CPT-C | $33,080 | +65.40% | −36.01% | 1.314 |
| Dec 18, 2025 | Buy-and-hold | $22,632 | +13.16% | −89.97% | 0.922 |

The table uses $20,000 per run and charges 5 bps commission plus 10 bps slippage per execution. The switcher changed modes 22 times after the initial selection in the longer window and four times in the shorter window. At 10 plus 25 bps it still trailed fixed-baseline CPT in both windows. The shorter window overlaps the longer one, so these comparisons count as two start-date checks on one SOXL history.

## Selection rule

At entry and the first trading session of each calendar month, the switcher observes the prior close relative to its 200-session moving average. It also checks Wilder ATR as a fraction of price against the rolling 252-session median of that fraction. It compares paper versions of fixed-baseline and monthly, quarterly and annual CPT-C over up to 504 prior sessions, using matching market conditions when at least 30 matches are available. The score is annualized mean daily log return less 0.75 times annualized downside deviation of those log returns. The new mode must beat the current mode by 0.02 in score. These settings were chosen as an initial rule without a parameter search.

The simulated account carries cash, holdings and average cost through each decision. Fixed mode uses the original $10,000 baseline. The compounding baseline ratchet pauses while fixed mode is active and resumes if the switcher returns to a compounding policy. That ratchet only updates at a relevant period end when compounding is active. Changing policy by itself involves no sale or purchase. Paper portfolios develop their own positions and cash balances, so their past scores only estimate how a strategy might perform on the switcher's holdings. Original CPT and buy-and-hold serve as benchmarks.

Each decision uses completed sessions and is logged with its information cutoff. This is historical walk-forward replay on the same SOXL dataset used to discuss the original strategies. Future or other market data would provide a separate test. Daily OHLC limits execution realism as in the main study.

## Reproduce

Use the project's pinned dependencies and bundled December 18, 2026 snapshot.

```sh
python -m unittest discover -s tests -v
python adaptive.py
```

[Scenario metrics](metrics.csv) · [Selection audit log](decisions.csv) · [Daily portfolios](daily.csv) · [Trade ledger](trades.csv)
