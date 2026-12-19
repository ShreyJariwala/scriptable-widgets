# 2011 SOXL exposure-cap holdout

The preregistered 50% cap reduced maximum closing drawdown by 1.53 percentage points but finished $582.17 behind fixed-baseline CPT after primary costs. It failed the requirement to earn more with no deeper drawdown.

| Strategy | Ending wealth | Total return | Maximum drawdown | Sharpe |
|---|---:|---:|---:|---:|
| Fixed-baseline CPT | $16,786.94 | −16.07% | −42.98% | −0.104 |
| Cash-gated CPT-C without cap | $16,786.94 | −16.07% | −42.98% | −0.104 |
| Cash-gated CPT-C with 50% cap | $16,204.77 | −18.98% | −41.45% | −0.239 |

Primary costs were 5 bps commission and 10 bps slippage per execution. At 10 plus 25 bps, the capped version finished at $16,101.77 versus $16,736.29 for fixed CPT. Maximum drawdowns were 41.60% and 43.46% respectively. Both order priorities gave the same values. The uncapped candidate never raised its $10,000 baseline in 2011, so the return advantage from the separate 2012–2016 holdout did not appear in this window even before the exposure cap was applied.

The candidate made 69 opening trims under primary costs. The 50% limit held after each opening risk check and each buy on the observed trade prices. During later price moves, closing exposure reached 53.74%. The open trim is modeled at the observed opening price plus costs. Daily OHLC cannot establish execution at that exact price, spread, availability, or the largest intraday exposure.

The holdout spans 252 sessions from January 3 to December 30, 2011. This is the first evaluation of strategy performance for those dates in the project. Part of the window was previously used as indicator warmup for the 2012 entry. The Yahoo Finance snapshot extends back to inception to provide the full 200-session signal history, and the test uses later data only for its split normalization factors. The single rule and primary pass criterion were locked before retrieval and remain unchanged after testing. All 21 regression tests and the exported cash, accounting, order count and exposure checks passed.

From the project directory with pinned dependencies installed, run `python exposure_holdout.py`. The command validates the bundled market snapshot against its manifest.

[Locked protocol](PROTOCOL.md) · [Scenario metrics](metrics.csv) · [Daily history](daily.csv) · [Trade ledger](trades.csv) · [Source provenance](../../data/provenance_inception.json)
