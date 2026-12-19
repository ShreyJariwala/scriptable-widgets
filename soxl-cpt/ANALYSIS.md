# SOXL backtest results

Monthly compounding CPT ended with **$196,574**, or **$36,484 more** than dividend-reinvested buy-and-hold. It reduced maximum drawdown from **90.46% to 76.20%** and recovered its deepest drawdown in **729 calendar days**, versus **1,521 days** for buy-and-hold. Buy-and-hold had the higher Sharpe and Sortino ratios. Monthly CPT-C’s risk-adjusted result therefore depends on whether the measure emphasizes drawdown and recovery or daily return variability and downside deviation.

The simulation uses $20,000 of initial capital, actual daily SOXL OHLCV from December 16, 2016 through December 15, 2026 and a separate 74-session warmup. The principal comparison uses (M = 0.50), zero costs and buy-first priority when both limits are touched intraday.

| Strategy | Ending portfolio | Ending wealth | Total return | CAGR | Max drawdown | Sharpe | Sortino |
|---|---:|---:|---:|---:|---:|---:|---:|
| Original CPT | $9,798 | $82,124 | 310.62% | 15.18% | −28.56% | 0.788 | 1.104 |
| Fixed-baseline CPT | $87,438 | $87,438 | 337.19% | 15.90% | −28.56% | 0.815 | 1.148 |
| Monthly CPT-C | $196,574 | $196,574 | 882.87% | 25.69% | −76.20% | 0.678 | 0.986 |
| Buy and hold | $160,090 | $160,090 | 700.45% | 23.13% | −90.46% | 0.740 | 1.057 |

Ending wealth and primary risk statistics count withdrawn cash held aside at zero interest. Original CPT withdrew **$72,326** and had **$70,253** of realized net trading profit. Its invested portfolio alone drew down **81.10%**. Fixed-baseline CPT had the highest Sharpe and Sortino ratios in the four-strategy comparison.

| Strategy | Limit buys / sells | Realized P&L | Unrealized P&L | Cash distributions | Minimum cash | Active baseline at end |
|---|---:|---:|---:|---:|---:|---:|
| Original CPT | 397 / 693 | $70,253 | −$9,022 | $893 | $29.51 | $10,000 |
| Fixed-baseline CPT | 357 / 736 | $75,521 | −$8,986 | $903 | $10,000.00 | $10,000 |
| Monthly CPT-C | 477 / 633 | $523,320 | −$350,239 | $3,493 | $52.18 | $353,542 |
| Buy and hold | 0 / 0 | $0 | $133,904 | $6,186 | $0.00 | — |

The buy-and-hold benchmark made one opening purchase and 30 distribution reinvestments. Each CPT strategy made one opening purchase in addition to the limit buys shown. Monthly CPT-C ended with approximately **$201 cash**. Its active baseline remained above closing wealth because the rule locks in increases even when equity and cash later fall. The contrast between its realized and unrealized P&L shows how much of its realized gain was offset by losses on open shares.

## Crash and recovery windows

Returns measure the change between the listed closes. Recovery dates refer to the first regain of the peak associated with each window’s deepest drawdown. The recovery date may follow the window end.

| Window | Monthly CPT-C | Buy and hold | Monthly / buy-and-hold peak recovery |
|---|---:|---:|---|
| Jan 26–Dec 24, 2018 decline | −34.87% | −62.78% | Mar 21 / Apr 24, 2019 |
| Dec 24, 2018–Dec 31, 2019 rebound | +138.27% | +313.65% | |
| Feb 19–Mar 23, 2020 COVID crash | −52.54% | −78.56% | Jul 20 / Nov 5, 2020 |
| Mar 23–Dec 31, 2020 rebound | +211.90% | +568.33% | |
| Dec 31, 2021–Oct 14, 2022 semiconductor crash | −75.41% | −89.76% | Dec 19, 2023 / Jan 28, 2026 |
| Oct 14, 2022–Dec 31, 2024 rebound | +370.19% | +301.41% | |

Monthly CPT-C fell less in each decline. Buy-and-hold gained more in the 2018 and 2020 rebound windows, while monthly CPT-C gained more in the extended 2022–2024 rebound. From their shared full-period peak on December 27, 2021, monthly CPT-C recovered on December 26, 2023 and buy-and-hold on February 25, 2026. The shared deepest-drawdown trough was October 14, 2022.

## Sensitivity

- **Compounding cadence.** Quarterly compounding ended at $186,797 with a 25.05% CAGR, 0.669 Sharpe and 0.977 Sortino. Annual compounding ended at $258,535 with a 29.18% CAGR, 0.734 Sharpe and 1.088 Sortino. Annual compounding performed best of the three tested frequencies on this price path. The full-period annual baseline ended at $92,409 versus $353,542 for monthly compounding.
- **Entry dates and multiplier.** Monthly CPT-C beat its matching buy-and-hold comparison on four of five start dates at each of 0.25, 0.50 and 0.75. All three monthly settings trailed the January 3, 2023 buy-and-hold entry. At 0.50, that comparison was $49,305 versus $60,572. Of the five starts, monthly CPT-C’s 0.50 Sharpe exceeded buy-and-hold’s only for the December 31, 2021 entry, at approximately 0.492 versus 0.488.
- **Execution sequencing.** Both priorities produced the same primary ending wealth at the cent for each CPT strategy. The primary monthly run filled both sides on one day. For fixed and original CPT, a change in fill sequence can change average cost and the realized-versus-unrealized profit split even when ending wealth matches.
- **Costs.** At 5 bps commission and 10 bps slippage per trade, monthly CPT-C ended at $193,284 versus $159,828 for buy-and-hold. At 10 and 25 bps, it ended at $185,255 versus $159,480, with Sharpe of 0.669 versus 0.740. The 10 bps slippage-only run ended at $211,225 for monthly CPT-C. Charges can change available cash, order sizing and the future compounding path, so this single-path response can be non-monotonic.

The study used 2,585 yfinance bars and one Nasdaq bar, with the final session sourced from Nasdaq because Yahoo lacked a closing price on that row. Prices and cash distributions were normalized consistently for the split, and distribution reinvestment was simulated at the ex-date close. The model fills touched limits at their prices, gives opening gaps their observed opening prices and uses alternative buy-first and sell-first sequences for ambiguous intraday fills. Daily OHLC lacks the intraday order path and executable queue depth. The 85 scenarios, 14 regression tests and full ledgers are included with the project.

[Dashboard](results/dashboard.html) · [Annual returns](results/annual_returns.csv) · [All scenario metrics](results/performance_metrics.csv) · [Crash and recovery windows](results/stress_windows.csv) · [Source provenance](data/provenance.json)
