# Delayed 50% exposure cap on SOXL

The delayed cap beat fixed CPT in ending wealth by $12,940.46, with a maximum drawdown 17.28 percentage points deeper. It failed the locked requirement of both higher ending wealth and no deeper drawdown. Relative to uncapped cash-gated CPT-C, it added $2,566.53 in ending wealth and reduced drawdown by 2.37 percentage points at primary costs.

| Strategy | Ending wealth | Total return | Maximum drawdown | Sharpe |
|---|---:|---:|---:|---:|
| Fixed-baseline CPT | $62,488.76 | +212.44% | −31.92% | 1.127 |
| Cash-gated CPT-C without cap | $72,862.69 | +264.31% | −51.57% | 0.903 |
| Cash-gated CPT-C with delayed 50% cap | $75,429.22 | +277.15% | −49.19% | 0.927 |

Primary costs were 5 bps commission and 10 bps slippage per execution. Under 10 plus 25 bps, fixed CPT finished at $63,155.16 with a 31.71% drawdown. The uncapped version finished at $72,811.22 with a 49.90% drawdown. The delayed cap finished at $73,875.84 with a 51.05% drawdown. Both intraday order priorities matched on the results shown.

A fresh $20,000 position was entered at the October 18, 2022 open. The replay ends at the December 18, 2026 close and covers 1,047 daily SOXL OHLCV sessions from the validated Yahoo Finance snapshot. These dates overlap previous tests. The rule was locked before this replay and was not retuned afterward. A fresh out-of-sample test for this exact past interval is unavailable because the dates were previously studied.

The cap first activated on June 1, 2023, when the baseline first exceeded $10,000. The candidate's daily wealth matched the uncapped control through May 31. It then made 14 opening trims in the primary run. Exposure checks after modeled opening trims and at buy fills passed. Price changes between checks could lift closing exposure above 50%, reaching 52.96% in the primary run and 60.07% under stressed costs. All 22 regression tests passed.

To reproduce, run `python exposure_holdout.py --trailing-50-months` from the project directory with the pinned dependencies installed.

[Locked protocol](PROTOCOL.md) · [Scenario metrics](metrics.csv) · [Daily history](daily.csv) · [Trades](trades.csv)
