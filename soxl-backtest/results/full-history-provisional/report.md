# Core-position strategy on SOXL daily history

> **PROVISIONAL RESULT: 2010-03-11 to 2016-12-15 (1706 bars) come from yahoo alone, with no second source; 2026-12-15 (1 bar) comes from nasdaq alone, with no second source; Yahoo is an aggregator, and no issuer or exchange document could be reached from this environment; Yahoo's splits (4:1 on 2015-05-20, 15:1 on 2021-03-02) fit the prices to the day but no issuer notice confirms them.**

Generated 2026-12-16T05:05:07.829Z. Price-only model of the card's rules (see SPEC.md). Not financial advice.

## 1. Headline

| Series | Final equity | Total return | CAGR | Max drawdown | Volatility | Sharpe | Sortino | Worst day |
|---|---|---|---|---|---|---|---|---|
| Strategy (incl. banked income) | $570.43 | 470.4% | 10.9% | -34.5% | 18.2% | 0.66 | 0.97 | -7.7% (2011-08-18) |
| Strategy ex-banked | $44.95 | -55.1% | -4.7% | -82.5% | 61.7% | 0.23 | 0.33 | -27.6% (2025-04-03) |
| SOXL buy & hold | $4,691.05 | 4591.1% | 25.8% | -90.5% | 94.4% | 0.72 | 1.04 | -38.7% (2026-11-05) |
| Static 50/50 (no trading) | $2,371.31 | 2271.3% | 20.8% | -89.8% | 84.0% | 0.65 | 0.93 | -38.3% (2026-11-05) |
| Cash | $100.00 | 0.0% | 0.0% | 0.0% | 0.0% | n/a | n/a | 0.0% (2010-03-11) |

"Strategy" counts income banked outside the account at 0% interest. "Strategy ex-banked" is the account alone. "Static 50/50" opens like the strategy and never trades, which isolates what the trading adds.

## 2. Drawdowns

| Series | Depth | Peak | Trough | Recovered | Days peak to trough | Days trough to recovery |
|---|---|---|---|---|---|---|
| Strategy (incl. banked income) | -34.5% | 2011-02-17 | 2011-08-19 | 2013-05-03 | 183 | 623 |
| Strategy ex-banked | -82.5% | 2021-02-16 | 2022-10-14 | 2026-04-23 | 605 | 1287 |
| SOXL buy & hold | -90.5% | 2021-12-27 | 2022-10-14 | 2026-04-10 | 291 | 1274 |
| Static 50/50 (no trading) | -89.8% | 2026-06-22 | 2026-12-15 | not recovered | 176 | n/a |
| Cash | 0.0% | 2010-03-11 | 2010-03-11 | no drawdown | 0 | n/a |

## 3. How the strategy behaved

| Measure | Value |
|---|---|
| Buys / sells | 814 / 1093 |
| Shares bought / sold | 625.391 / 701.981 |
| Average / minimum health H | 67.1% / 0.0% |
| Days with H below 35% (buys shrinking) | 16.5% |
| Days with H below 50% (no income) | 27.4% |
| Income banked in total | $525.49 |
| Final shares / cash (OCR) / health | 1.2309 / $7.84 / 15.7% |

## 4. Calendar-year returns

| Year | Strategy (incl. banked income) | Strategy ex-banked | SOXL buy & hold | Static 50/50 (no trading) | Cash |
|---|---|---|---|---|---|
| 2010* | 26.7% | -5.9% | 29.7% | 14.7% | 0.0% |
| 2011 | -11.9% | -34.3% | -48.1% | -26.9% | 0.0% |
| 2012 | 10.6% | 8.2% | 3.6% | 1.4% | 0.0% |
| 2013 | 41.3% | 38.3% | 156.7% | 63.6% | 0.0% |
| 2014 | 23.2% | 0.9% | 95.3% | 60.7% | 0.0% |
| 2015 | -1.2% | -19.6% | -20.6% | -15.9% | 0.0% |
| 2016 | 22.2% | 24.4% | 113.3% | 82.8% | 0.0% |
| 2017 | 18.8% | 9.8% | 141.5% | 120.7% | 0.0% |
| 2018 | -3.2% | -38.2% | -39.6% | -36.9% | 0.0% |
| 2019 | 23.5% | 52.6% | 229.8% | 205.6% | 0.0% |
| 2020 | 15.3% | 10.1% | 69.7% | 67.3% | 0.0% |
| 2021 | 12.1% | -3.0% | 118.7% | 116.2% | 0.0% |
| 2022 | -14.3% | -72.5% | -85.8% | -85.0% | 0.0% |
| 2023 | 15.2% | 198.7% | 224.7% | 210.4% | 0.0% |
| 2024 | 3.3% | -23.8% | -13.0% | -12.8% | 0.0% |
| 2025 | 8.1% | 30.0% | 53.9% | 52.6% | 0.0% |
| 2026* | 8.6% | -46.5% | -28.3% | -27.9% | 0.0% |

`*` partial year.

## 5. Stress windows

Window bounds were picked by the analyst, not read from a data source. Strategy and benchmark returns are inside the window of the full-history run (the account carries whatever state it had entering).

| Window | Covered | SOXL price | Strategy | Buy & hold | Static 50/50 | Strategy max DD in window | Min health | End health | Fills |
|---|---|---|---|---|---|---|---|---|---|
| 2011 summer sell-off | 2011-07-01 to 2011-12-30 | -43.3% | -12.6% | -43.3% | -23.3% | -26.5% | 15% | 29% | 49 |
| 2015-16 sell-off | 2015-06-01 to 2016-02-29 | -48.9% | -10.1% | -48.9% | -39.5% | -17.2% | 18% | 37% | 75 |
| Q4 2018 | 2018-10-01 to 2018-12-31 | -46.1% | -7.3% | -46.1% | -43.3% | -10.5% | 26% | 26% | 25 |
| Covid crash (Feb-Apr 2020) | 2020-02-19 to 2020-04-30 | -56.7% | -5.4% | -56.7% | -54.9% | -15.2% | 13% | 54% | 16 |
| 2022 | 2022-01-03 to 2022-12-30 | -85.8% | -14.3% | -85.8% | -85.0% | -16.4% | 0% | 0% | 154 |
| Apr 2025 tariff shock | 2025-03-03 to 2025-05-30 | -28.9% | -2.3% | -28.9% | -28.1% | -7.2% | 0% | 9% | 40 |
| Jun-Dec 2026 slide | 2026-06-01 to 2026-12-15 (partial) | -86.6% | -9.5% | -86.6% | -86.3% | -12.0% | 16% | 16% | 49 |

## 6. Fill-order and slippage variants

| Fill order | Slippage | Final equity | CAGR | Max DD | Buys | Sells | Banked |
|---|---|---|---|---|---|---|---|
| nearest | 0 bps | $570.43 | 10.9% | -34.5% | 814 | 1093 | $525.49 |
| nearest | 10 bps | $567.43 | 10.9% | -35.0% | 820 | 1095 | $522.73 |
| nearest | 25 bps | $564.67 | 10.9% | -35.3% | 826 | 1095 | $520.24 |
| buyFirst | 0 bps | $571.14 | 11.0% | -34.5% | 814 | 1093 | $526.06 |
| buyFirst | 10 bps | $567.13 | 10.9% | -35.0% | 820 | 1095 | $523.28 |
| buyFirst | 25 bps | $563.66 | 10.9% | -35.3% | 821 | 1092 | $520.10 |
| sellFirst | 0 bps | $570.43 | 10.9% | -34.5% | 814 | 1093 | $525.49 |
| sellFirst | 10 bps | $567.43 | 10.9% | -35.0% | 820 | 1095 | $522.73 |
| sellFirst | 25 bps | $564.67 | 10.9% | -35.3% | 826 | 1095 | $520.24 |

## 7. One-parameter-at-a-time sensitivity

| Parameter | Value | Final equity | vs base | CAGR | Max DD | Sharpe | Buys | Sells | Min H | Banked |
|---|---|---|---|---|---|---|---|---|---|---|
| (base case) |  | $570.43 |  | 10.9% | -34.5% | 0.66 | 814 | 1093 | 0% | $525.49 |
| atrMethod | wilder | $560.84 | $-9.60 | 10.8% | -34.3% | 0.66 | 836 | 1086 | 0% | $515.34 |
| atrWindow | 10 | $570.52 | +$0.08 | 10.9% | -34.5% | 0.66 | 825 | 1092 | 0% | $526.35 |
| atrWindow | 20 | $568.10 | $-2.34 | 10.9% | -35.1% | 0.66 | 823 | 1083 | 0% | $518.32 |
| M | 0.25 | $601.20 | +$30.76 | 11.3% | -34.7% | 0.67 | 768 | 1707 | 3% | $523.18 |
| M | 0.75 | $542.72 | $-27.71 | 10.6% | -34.6% | 0.64 | 865 | 815 | 0% | $514.21 |
| buyFactorMode | plus25 | $564.31 | $-6.12 | 10.9% | -34.1% | 0.66 | 726 | 1069 | 0% | $518.98 |
| fillOrder | buyFirst | $571.14 | +$0.70 | 11.0% | -34.5% | 0.66 | 814 | 1093 | 0% | $526.06 |
| fillOrder | sellFirst | $570.43 | +$0.00 | 10.9% | -34.5% | 0.66 | 814 | 1093 | 0% | $525.49 |
| slippageBps | 10 | $567.43 | $-3.00 | 10.9% | -35.0% | 0.65 | 820 | 1095 | 0% | $522.73 |
| slippageBps | 25 | $564.67 | $-5.76 | 10.9% | -35.3% | 0.65 | 826 | 1095 | 0% | $520.24 |
| rounding | fractional | $570.43 | +$0.00 | 10.9% | -34.5% | 0.66 | 814 | 1093 | 0% | $525.49 |
| rounding | whole | $1,532.86 | +$962.43 | 17.7% | -76.8% | 0.58 | 0 | 52 | 100% | $615.15 |
| incomeMode | reinvested | $604.24 | +$33.81 | 11.3% | -34.0% | 0.68 | 656 | 1170 | 80% | $0.00 |

## 8. Full grid (1944 runs)

| Measure | Value |
|---|---|
| Final equity min / p10 / median / p90 / max | $527.01 / $549.48 / $601.21 / $1,944.19 / $2,015.47 |
| Max drawdown worst / median / best | -88.6% / -35.0% / -33.6% |
| Share of runs ending above buy & hold | 0% |
| Runs that never traded (opening allocation only) | 0 of 1944 (0%). In whole-share mode a $50 baseline cannot afford an order once the price is more than a few dollars. |
| Share above buy & hold, trading runs only | 0% of 1944 |
| Worst run that traded | $527.01: {"atrMethod":"wilder","atrWindow":14,"M":0.75,"buyFactorMode":"ratio","fillOrder":"nearest","slippageBps":25,"rounding":"hybrid","incomeMode":"banked"} |
| Best run that traded | $2,015.47: {"atrMethod":"simple","atrWindow":20,"M":0.75,"buyFactorMode":"plus25","fillOrder":"sellFirst","slippageBps":0,"rounding":"whole","incomeMode":"reinvested"} |

Per-run rows are in `sensitivity_grid.csv`.

## 9. Rolling starts (quarterly, fresh $100 each time)

| Horizon | Windows | Start dates | Beat buy & hold | Beat static 50/50 | Strategy lost money | Buy & hold lost money | Strategy final (min / median / max) | Buy & hold final (min / median / max) | Ratio vs buy & hold (min / median / max) | Worst DD strategy / B&H |
|---|---|---|---|---|---|---|---|---|---|---|
| 3y | 56 | 2010-03-11 to 2023-10-02 | 27% | 45% | 0% | 13% | $116.18 / $188.07 / $290.67 | $40.82 / $309.51 / $1,391.70 | 0.21 / 0.61 / 3.13 | -74.9% / -90.5% |
| 5y | 48 | 2010-03-11 to 2021-10-01 | 21% | 42% | 0% | 0% | $181.04 / $244.75 / $332.33 | $100.11 / $498.13 / $2,389.74 | 0.14 / 0.53 / 1.99 | -60.1% / -90.5% |

Per-window rows are in `rolling_windows.csv`. Windows overlap heavily, so they are not independent observations.

## 10. Data and provenance

| Item | Value |
|---|---|
| Clean file | `data/clean/soxl_daily.csv` |
| SHA-256 | `947cd3ea42acf667571f4a380d194d1342a0fe4a3afe6f443d66adf46def493b` |
| Rows / range | 4218 / 2010-03-11 to 2026-12-15 |
| Validation errors / warnings (this run) | 0 / 21 |
| Share basis | Prices are on today's share basis. Whole-share rounding and the 30-share rule count real shares held on each date; one real share was 60 before 2015-05-20, then 15 before 2021-03-02, then 1 adjusted share. |

**Sources**

| Name | Role | Rows | Range | Retrieved | URL | SHA-256 (first 12) | Splits applied |
|---|---|---|---|---|---|---|---|
| nasdaq | primary | 2512 | 2016-12-16 to 2026-12-15 | 2026-12-16T04:14:39Z (inferred from the epoch-millisecond number in the file name; not recorded by the download) | https://www.nasdaq.com/market-activity/etf/soxl/historical | 0b138ccd14d4 | 0 |
| yahoo | fill+repair | 4217 | 2010-03-11 to 2026-12-14 | 2026-12-16T04:51:42Z | https://query1.finance.yahoo.com/v8/finance/chart/SOXL?period1=1268265600&period2=1797465600&interval=1d&events=div%7Csplit&includeAdjustedClose=true | 80aac618fc79 | 0 |

**Repairs (2)**

| Date | Problem | Replaced with |
|---|---|---|
| 2023-06-05 | high_below_open_or_close | yahoo |
| 2026-04-20 | not_a_real_bar | yahoo |

**Bars with only one source**

| Source | From | To | Bars |
|---|---|---|---|
| yahoo | 2010-03-11 | 2016-12-15 | 1706 |
| nasdaq | 2026-12-15 | 2026-12-15 | 1 |

**Caveats**

- Yahoo is an aggregator, and no issuer or exchange document could be reached from this environment.
- Yahoo's splits (4:1 on 2015-05-20, 15:1 on 2021-03-02) fit the prices to the day but no issuer notice confirms them.

**What was checked**

- Split check: Yahoo's prices fit whole cents once multiplied by 60 before 2015-05-20, by 15 from then to 2021-03-01 and by 1 after, with the change on exactly those two days. Reproduce with: node verify/split_grid_check.js data/raw/yahoo_soxl_daily_20100311_20261216.csv --splits 2015-05-20:4,2021-03-02:15. That shows the data is consistent with cent-quoted originals divided by those factors; it is not an issuer notice.
- Agreement: over the 2,511 days both sources cover (2016-12-16 to 2026-12-14) Yahoo and Nasdaq closes differ by a median 0.000003%. The only large gaps are the two Nasdaq bars that fail validation (2023-06-05 high below open; 2026-04-20 flat bar with no volume), which Yahoo repairs. 2026-04-17 keeps Nasdaq's placeholder volume (9999999); prices agree, Yahoo shows 67,081,400. 2026-07-31 is identical in both sources.
- 2026-12-15: Yahoo's bar for that day had no prices when downloaded, so this bar is Nasdaq only.

**Reconciliation: yahoo (fill+repair) vs nasdaq**

```
Reconciliation yahoo vs nasdaq: 2511 aligned days (2016-12-16 to 2026-12-14)
Only in yahoo: 1706 e.g. 2010-03-11, 2010-03-12, 2010-03-15, 2010-03-16, 2010-03-17
Only in nasdaq: 1 e.g. 2026-12-15
field   max%      on          median%    >0.5%  >1%
open      2.6636  2017-10-30   0.00000       3    2
high      2.3764  2026-04-20   0.00000       3    3
low       2.7989  2026-04-20   0.00000       2    2
close     1.3308  2026-04-20   0.00000       1    1
No sustained scale shifts in the close ratio.
```

## 11. Assumptions and caveats

- Price-only. SOXL distributions are ignored; prices are used as given on a split-adjusted basis. Back-adjusted prices are not the prices anyone traded, so share counts are in adjusted shares. Where the data carries a `share_scale` column (see Share basis in section 10), whole-share rounding and the 30-share switch use real shares held on each date; without it they would count adjusted shares and behave differently on years before a split.
- One historical path. Results show what these rules would have done on this price series, not what they will do. Rolling windows overlap heavily and are not independent observations.
- Daily bars cannot say which limit was touched first. The default (nearer to the open first) is a convention; the buy-first and sell-first runs bracket it.
- A touched limit is assumed filled in full. Real queues, partial fills, halts and the opening auction are not modelled.
- Slippage is applied to every fill, including fills at the limit price, so it can push a fill past its limit. That overstates cost for fills at the limit and is realistic mainly for fills at the open.
- Orders are static for the bar: sizes and prices are set before the open and not re-quoted after a fill.
- With a $50 baseline, trade size T is about $2 at typical ATR, so whole-share rounding rarely lets an order through. Whole-share runs are mostly the opening allocation held. See the grid note in section 8.
- The income rule has a discontinuity: 0% of proceeds below 50% health, 25% at exactly 50%. Health is compared without a float tolerance there.
- "Strategy" equity includes income banked outside the account at 0% interest. "Strategy ex-banked" is the account alone; compare that one with a strategy that reinvests.
- Stress-window bounds are the analyst's choice and are printed so they can be challenged.
