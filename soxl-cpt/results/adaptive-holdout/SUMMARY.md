# Why the SOXL switcher lagged and how the revision tested

## Diagnosis

The original selector ranked each separately simulated strategy on past returns, then applied the winning policy to an account with a different cost basis, cash balance and exposure. Selecting fixed mode changed the order formula while carrying forward the shares accumulated by prior policies. The score used short regime samples at some decisions. In the longer run, 14 decisions used fewer than 100 historical sessions. These features reduced how directly the ranking described the live simulated portfolio.

The clearest measured drag came from sustained exposure. In the January 2020 entry test, the selector carried the annual policy through October and November 2026. It averaged 56% and 79% SOXL exposure in those months. Fixed CPT averaged 12% and 11%. The two months accounted for −0.606 in relative log return versus a −0.337 gap over the entire window. Months in which a switch occurred contributed a positive net log-return gap of 0.140 in that run, including the initial selection. The major losses came while holding a policy and its existing positions. The selector ended 98% invested with $941 cash. Fixed CPT ended 14% invested with $59,122 cash. Total commissions and modeled slippage were $917 and $463 respectively. This attribution is descriptive and cannot isolate each effect independently.

## Locked holdout

The revision uses the same CPT execution rules. At month-end, increases to the baseline require a close on or above the 200-session moving average and the proposed baseline is capped at half of current cash. Previously earned baseline increases persist. The cap constrains baseline increases and does not guarantee an ongoing cash reserve. The rule was fixed before the early data were requested. There was one candidate, one locked window, and no sweep or retuning.

Test window covers 1,174 SOXL trading sessions from January 3, 2012 to August 31, 2016, entirely before the prior project's earliest price snapshot. The June 2010 through 2011 bars warm up indicators. Later corporate-action records reconcile the split-normalized prices to share units for each session. The execution and indicator computations stop on August 31, 2016. Daily bars and actions came from Yahoo Finance via yfinance. This is an unused historical holdout from the same fund, chronologically earlier than development, rather than independent forward evidence.

| Strategy | Ending wealth | Total return | Max drawdown | Sharpe | Sortino |
|---|---:|---:|---:|---:|---:|
| Fixed-baseline CPT | $45,726.40 | +128.63% | −25.17% | 0.967 | 1.428 |
| Cash-gated CPT-C | $49,994.24 | +149.97% | −25.91% | 0.947 | 1.387 |

Both accounts started with $20,000. Primary execution charges 5 bps commission and 10 bps modeled slippage per trade. The candidate earned $4,267.84 more, with a drawdown 0.75 percentage points deeper on unrounded values. It failed the prespecified requirement of higher wealth with no deeper drawdown. After 10 bps commission plus 25 bps slippage, ending wealth was $49,809.34 for the candidate and $45,328.66 for fixed CPT. Drawdowns were −25.96% and −25.30%. Both order priorities produced the same performance figures shown. The candidate's baseline rose 13 times under primary costs and ended at $16,260.85.

To reproduce with the pinned dependencies, run `python adaptive_holdout.py` from the project directory. The data hash is checked against the provenance manifest. The 19 regression tests and the holdout accounting checks passed.

[Locked protocol](PROTOCOL.md) · [Monthly attribution](diagnostic_months.csv) · [Holdout metrics](metrics.csv) · [Data provenance](../../data/provenance_extended.json)
