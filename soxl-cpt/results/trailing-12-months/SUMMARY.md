# SOXL trailing 12 months

This fresh-entry test starts at the December 18, 2025 open and ends at the December 18, 2026 close. The 252 sessions use Yahoo Finance bars and corporate actions retrieved via yfinance. Earlier bars initialize ATR. The primary comparison uses $20,000, multiplier 0.50, zero costs and buy-first priority for ambiguous intraday fills.

| Strategy | Final portfolio | Total wealth | Return | Max wealth drawdown | Sharpe | Sortino |
|---|---:|---:|---:|---:|---:|---:|
| Original CPT | $15,596.03 | $34,172.87 | +70.86% | −33.46% | 1.413 | 2.064 |
| Fixed-baseline CPT | $34,172.87 | $34,172.87 | +70.86% | −33.46% | 1.413 | 2.064 |
| Monthly CPT-C | $23,350.01 | $23,350.01 | +16.75% | −72.67% | 0.699 | 0.994 |
| Buy and hold | $22,665.85 | $22,665.85 | +13.33% | −89.97% | 0.923 | 1.310 |

Monthly compounding beat buy-and-hold by $684.16 and experienced a shallower maximum drawdown. Buy-and-hold had higher Sharpe and Sortino ratios. Fixed-baseline CPT held $24,386 in cash at the end compared with $72.73 for monthly CPT-C. Original CPT withdrew $18,576.84, and its invested portfolio drew down 62.88%. All four strategies had their deepest drawdown trough on December 15, 2026 and remained below their June 22 peaks at the final close.

Quarterly compounding returned 18.43%, and calendar-year compounding returned 66.08%. The annual variant had one scheduled adjustment in this test, effective in January 2026 after the December 2025 close. Buy-first and sell-first produced the same ending wealth at the cent in the primary tests. Monthly CPT-C returned 32.73% at multiplier 0.25 and 9.80% at 0.75. At 10 bps commission plus 25 bps slippage per execution, monthly CPT-C ended at $22,728.98 and buy-and-hold ended at $22,586.75.

The simulation covered 45 scenarios and the 15 regression tests passed. The validation also independently recalculated the dividend-reinvested benchmark and checked cash, sell quantities and accounting identities across the exported records. Daily OHLC leaves the executable intraday path and liquidity unobserved. Dividends are credited and reinvested at the ex-date close.

## Reproduce

From the project directory with the pinned dependencies installed, run the following.

```sh
python backtest.py --start 2025-12-18 \
  --data data/soxl_through_2026-12-18.csv \
  --manifest data/provenance_through_2026-12-18.json \
  --out results/trailing-12-months
```

[Interactive dashboard](dashboard.html) · [Scenario metrics](performance_metrics.csv) · [Provenance](../../data/provenance_through_2026-12-18.json)
