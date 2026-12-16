# Core-position strategy on SOXL daily history

> **PROVISIONAL RESULT: 2 bars that fail validation are included as-is (2023-06-05, 2026-04-20); one data source only, so nothing is cross-checked; the vendor's split adjustment of older prices is unverified; history starts 2016-12-16, not 2010-03-11.**

Generated 2026-12-16T04:20:31.685Z. Price-only model of the card's rules (see SPEC.md). Not financial advice.

## 1. Headline

| Series | Final equity | Total return | CAGR | Max drawdown | Volatility | Sharpe | Sortino | Worst day |
|---|---|---|---|---|---|---|---|---|
| Strategy (incl. banked income) | $407.64 | 307.6% | 15.1% | -27.0% | 20.3% | 0.80 | 1.12 | -9.3% (2020-03-16) |
| Strategy ex-banked | $44.91 | -55.1% | -7.7% | -82.5% | 71.1% | 0.24 | 0.35 | -27.9% (2025-04-03) |
| SOXL buy & hold | $729.20 | 629.2% | 22.0% | -90.5% | 107.5% | 0.73 | 1.04 | -38.7% (2026-11-05) |
| Static 50/50 (no trading) | $414.60 | 314.6% | 15.3% | -88.8% | 88.9% | 0.61 | 0.86 | -36.4% (2026-11-05) |
| Cash | $100.00 | 0.0% | 0.0% | 0.0% | 0.0% | n/a | n/a | 0.0% (2016-12-16) |

"Strategy" counts income banked outside the account at 0% interest. "Strategy ex-banked" is the account alone. "Static 50/50" opens like the strategy and never trades, which isolates what the trading adds.

## 2. Drawdowns

| Series | Depth | Peak | Trough | Recovered | Days peak to trough | Days trough to recovery |
|---|---|---|---|---|---|---|
| Strategy (incl. banked income) | -27.0% | 2020-02-19 | 2020-03-20 | 2020-07-06 | 30 | 108 |
| Strategy ex-banked | -82.5% | 2021-02-16 | 2022-10-14 | 2026-04-23 | 605 | 1287 |
| SOXL buy & hold | -90.5% | 2021-12-27 | 2022-10-14 | 2026-04-10 | 291 | 1274 |
| Static 50/50 (no trading) | -88.8% | 2026-06-22 | 2026-12-15 | not recovered | 176 | n/a |
| Cash | 0.0% | 2016-12-16 | 2016-12-16 | no drawdown | 0 | n/a |

## 3. How the strategy behaved

| Measure | Value |
|---|---|
| Buys / sells | 547 / 644 |
| Shares bought / sold | 46.693 / 57.559 |
| Average / minimum health H | 67.4% / 0.0% |
| Days with H below 35% (buys shrinking) | 18.6% |
| Days with H below 50% (no income) | 29.6% |
| Income banked in total | $362.74 |
| Final shares / cash (OCR) / health | 1.2311 / $7.80 / 15.6% |

## 4. Calendar-year returns

| Year | Strategy (incl. banked income) | Strategy ex-banked | SOXL buy & hold | Static 50/50 (no trading) | Cash |
|---|---|---|---|---|---|
| 2016* | -4.0% | -4.0% | -7.9% | -4.0% | 0.0% |
| 2017 | 51.0% | 7.3% | 141.5% | 67.8% | 0.0% |
| 2018 | -6.6% | -39.2% | -39.6% | -27.3% | 0.0% |
| 2019 | 51.4% | 53.4% | 229.8% | 131.8% | 0.0% |
| 2020 | 28.0% | 10.5% | 69.7% | 56.9% | 0.0% |
| 2021 | 19.6% | -2.9% | 118.7% | 104.8% | 0.0% |
| 2022 | -21.6% | -72.5% | -85.8% | -80.9% | 0.0% |
| 2023 | 25.3% | 199.0% | 224.7% | 157.4% | 0.0% |
| 2024 | 5.0% | -23.8% | -13.0% | -11.5% | 0.0% |
| 2025 | 12.0% | 30.7% | 53.9% | 46.8% | 0.0% |
| 2026* | 12.4% | -46.8% | -28.3% | -25.8% | 0.0% |

`*` partial year.

## 5. Stress windows

Window bounds were picked by the analyst, not read from a data source. Strategy and benchmark returns are inside the window of the full-history run (the account carries whatever state it had entering).

| Window | Covered | SOXL price | Strategy | Buy & hold | Static 50/50 | Strategy max DD in window | Min health | End health | Fills |
|---|---|---|---|---|---|---|---|---|---|
| 2011 summer sell-off | 2011-07-01 to 2011-12-31 | not in data |  |  |  |  |  |  |  |
| 2015-16 sell-off | 2015-06-01 to 2016-02-29 | not in data |  |  |  |  |  |  |  |
| Q4 2018 | 2018-10-01 to 2018-12-31 | -46.1% | -14.7% | -46.1% | -32.9% | -21.1% | 26% | 26% | 25 |
| Covid crash (Feb-Apr 2020) | 2020-02-19 to 2020-04-30 | -56.7% | -9.2% | -56.7% | -47.0% | -27.0% | 13% | 58% | 19 |
| 2022 | 2022-01-03 to 2022-12-30 | -85.8% | -21.6% | -85.8% | -80.9% | -24.9% | 0% | 0% | 154 |
| Apr 2025 tariff shock | 2025-03-03 to 2025-05-30 | -28.9% | -3.6% | -28.9% | -24.4% | -10.9% | 0% | 6% | 39 |
| Jun-Dec 2026 slide | 2026-06-01 to 2026-12-15 (partial) | -86.6% | -12.9% | -86.6% | -85.0% | -16.1% | 16% | 16% | 48 |

## 6. Fill-order and slippage variants

| Fill order | Slippage | Final equity | CAGR | Max DD | Buys | Sells | Banked |
|---|---|---|---|---|---|---|---|
| nearest | 0 bps | $407.64 | 15.1% | -27.0% | 547 | 644 | $362.74 |
| nearest | 10 bps | $406.58 | 15.1% | -27.0% | 549 | 643 | $362.07 |
| nearest | 25 bps | $401.13 | 14.9% | -27.3% | 547 | 633 | $357.47 |
| buyFirst | 0 bps | $407.29 | 15.1% | -27.0% | 542 | 639 | $362.32 |
| buyFirst | 10 bps | $405.96 | 15.0% | -27.0% | 547 | 640 | $361.19 |
| buyFirst | 25 bps | $402.12 | 14.9% | -27.3% | 548 | 634 | $358.21 |
| sellFirst | 0 bps | $407.64 | 15.1% | -27.0% | 547 | 644 | $362.74 |
| sellFirst | 10 bps | $406.58 | 15.1% | -27.0% | 549 | 643 | $362.07 |
| sellFirst | 25 bps | $401.13 | 14.9% | -27.3% | 547 | 633 | $357.47 |

## 7. One-parameter-at-a-time sensitivity

| Parameter | Value | Final equity | vs base | CAGR | Max DD | Sharpe | Buys | Sells | Min H | Banked |
|---|---|---|---|---|---|---|---|---|---|---|
| (base case) |  | $407.64 |  | 15.1% | -27.0% | 0.80 | 547 | 644 | 0% | $362.74 |
| atrMethod | wilder | $400.05 | $-7.59 | 14.9% | -28.2% | 0.78 | 567 | 640 | 0% | $358.63 |
| atrWindow | 10 | $407.20 | $-0.44 | 15.1% | -27.4% | 0.80 | 561 | 649 | 0% | $361.91 |
| atrWindow | 20 | $405.26 | $-2.38 | 15.0% | -27.6% | 0.78 | 534 | 631 | 0% | $358.27 |
| M | 0.25 | $439.58 | +$31.94 | 16.0% | -26.8% | 0.81 | 456 | 1011 | 2% | $360.99 |
| M | 0.75 | $388.28 | $-19.36 | 14.5% | -27.0% | 0.77 | 631 | 490 | 0% | $357.72 |
| buyFactorMode | plus25 | $399.95 | $-7.69 | 14.9% | -27.3% | 0.78 | 424 | 627 | 0% | $354.07 |
| fillOrder | buyFirst | $407.29 | $-0.35 | 15.1% | -27.0% | 0.80 | 542 | 639 | 0% | $362.32 |
| fillOrder | sellFirst | $407.64 | +$0.00 | 15.1% | -27.0% | 0.80 | 547 | 644 | 0% | $362.74 |
| slippageBps | 10 | $406.58 | $-1.07 | 15.1% | -27.0% | 0.80 | 549 | 643 | 0% | $362.07 |
| slippageBps | 25 | $401.13 | $-6.51 | 14.9% | -27.3% | 0.78 | 547 | 633 | 0% | $357.47 |
| rounding | fractional | $407.64 | +$0.00 | 15.1% | -27.0% | 0.80 | 547 | 644 | 0% | $362.74 |
| rounding | whole | $302.19 | $-105.46 | 11.7% | -86.2% | 0.53 | 0 | 5 | 100% | $20.40 |
| incomeMode | reinvested | $437.66 | +$30.02 | 15.9% | -26.7% | 0.83 | 383 | 705 | 98% | $0.00 |

## 8. Full grid (1944 runs)

| Measure | Value |
|---|---|
| Final equity min / p10 / median / p90 / max | $254.77 / $291.32 / $400.00 / $442.53 / $448.48 |
| Max drawdown worst / median / best | -88.7% / -28.2% / -26.4% |
| Share of runs ending above buy & hold | 0% |
| Runs that never traded (opening allocation only) | 36 of 1944 (2%). In whole-share mode a $50 baseline cannot afford an order once the price is more than a few dollars. |
| Share above buy & hold, trading runs only | 0% of 1908 |
| Worst run that traded | $254.77: {"atrMethod":"wilder","atrWindow":20,"M":0.75,"buyFactorMode":"ratio","fillOrder":"nearest","slippageBps":25,"rounding":"whole","incomeMode":"banked"} |
| Best run that traded | $448.48: {"atrMethod":"simple","atrWindow":20,"M":0.25,"buyFactorMode":"plus25","fillOrder":"sellFirst","slippageBps":0,"rounding":"fractional","incomeMode":"reinvested"} |

Per-run rows are in `sensitivity_grid.csv`.

## 9. Rolling starts (quarterly, fresh $100 each time)

| Horizon | Windows | Start dates | Beat buy & hold | Beat static 50/50 | Strategy lost money | Buy & hold lost money | Strategy final (min / median / max) | Buy & hold final (min / median / max) | Ratio vs buy & hold (min / median / max) | Worst DD strategy / B&H |
|---|---|---|---|---|---|---|---|---|---|---|
| 3y | 29 | 2016-12-16 to 2023-10-02 | 41% | 62% | 0% | 21% | $116.16 / $200.87 / $290.40 | $40.82 / $243.52 / $1,391.70 | 0.21 / 0.81 / 3.10 | -74.9% / -90.5% |
| 5y | 21 | 2016-12-16 to 2021-10-01 | 48% | 67% | 0% | 0% | $196.62 / $241.31 / $319.79 | $100.11 / $277.51 / $1,844.60 | 0.17 / 0.92 / 1.99 | -60.1% / -90.5% |

Per-window rows are in `rolling_windows.csv`. Windows overlap heavily, so they are not independent observations.

## 10. Data and provenance

| Item | Value |
|---|---|
| Clean file | `data/clean/soxl_daily.csv` |
| SHA-256 | `cbece40bcc4947597b671561418706e6e40c43bb65a1476646eda5027b124492` |
| Rows / range | 2512 / 2016-12-16 to 2026-12-15 |
| Validation errors / warnings (this run) | 2 / 21 |

**Sources**

| Name | Role | Rows | Range | Retrieved | URL | SHA-256 (first 12) | Splits applied |
|---|---|---|---|---|---|---|---|
| nasdaq | primary | 2512 | 2016-12-16 to 2026-12-15 | 2026-12-16T04:14:39Z (inferred from the epoch-millisecond number in the file name; not recorded by the download) | https://www.nasdaq.com/market-activity/etf/soxl/historical | 0b138ccd14d4 | 0 |

## 11. Assumptions and caveats

- Price-only. SOXL distributions are ignored; prices are used as given on a split-adjusted basis. Back-adjusted prices are not prices anyone could have traded, so whole-share counts and the 30-share rounding switch depend on the adjustment, not on real history.
- One historical path. Results show what these rules would have done on this price series, not what they will do. Rolling windows overlap heavily and are not independent observations.
- Daily bars cannot say which limit was touched first. The default (nearer to the open first) is a convention; the buy-first and sell-first runs bracket it.
- A touched limit is assumed filled in full. Real queues, partial fills, halts and the opening auction are not modelled.
- Slippage is applied to every fill, including fills at the limit price, so it can push a fill past its limit. That overstates cost for fills at the limit and is realistic mainly for fills at the open.
- Orders are static for the bar: sizes and prices are set before the open and not re-quoted after a fill.
- With a $50 baseline, trade size T is about $2 at typical ATR, so whole-share rounding rarely lets an order through. Whole-share runs are mostly the opening allocation held. See the grid note in section 8.
- The income rule has a discontinuity: 0% of proceeds below 50% health, 25% at exactly 50%. Health is compared without a float tolerance there.
- "Strategy" equity includes income banked outside the account at 0% interest. "Strategy ex-banked" is the account alone; compare that one with a strategy that reinvests.
- Stress-window bounds are the analyst's choice and are printed so they can be challenged.
