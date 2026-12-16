# Cross-fund study: the machine, compounding versions of it, and plain controls

Generated 2026-12-16 11:36 UTC. **Prices only** (Close, split-adjusted; no dividends), **no fees or taxes**, cash earns **0%**, one fresh $100 on each fund's first day. All data is from Yahoo alone (an aggregator): treat every number as provisional. See `data/build_*.json` for each fund's caveats.

Funds: **SOXL** 2010-03-11 to 2026-12-15, **SOXX** 2010-03-11 to 2026-12-14, **QQQ** 2010-03-11 to 2026-12-14, **TQQQ** 2010-03-11 to 2026-12-14.

## Inputs

Each fund's clean CSV is stored in this repository and pinned by SHA-256 in `data/inputs.lock.json`. "Pinned" means the bytes read for this study are exactly the pinned ones.

| Fund | File | Bars | SHA-256 | Pinned |
|---|---|---|---|---|
| SOXL | `data/clean/soxl_daily.csv` | 4218 | `947cd3ea42acf667571f4a380d194d1342a0fe4a3afe6f443d66adf46def493b` | yes |
| SOXX | `data/clean/soxx_daily.csv` | 4217 | `6ddc8cc60c31a2d79b39f3ec9d2f0629db5cfa1c1aded1efb701e0188b0dfc8a` | yes |
| QQQ | `data/clean/qqq_daily.csv` | 4217 | `f56c3b8b197c98e58164f58425c5053ff2165571fff484bc82f14bada2945360` | yes |
| TQQQ | `data/clean/tqqq_daily.csv` | 4217 | `e7f40b9d2ecbd6cfc943015e8ca5b3cf339a6163ed32d1cf04aa7e68bb38dfed` | yes |

Engine: git 00e67b0e63. Variant settings are listed below and in `summary.json`.

## What was tested

- **The card** (fixed $50 target in shares, up to half of each sale taken out as income) and **the card with income kept in the account**.
- **Compounding versions** (SPEC.md section 9): the share target stays the same *share of the account* (50%, 70% or 90%), so the position grows with the account. Three harvest settings each: none, the card's income rule, and the card's income rule only on days that start within 5% of the best total equity so far ("near a high").
- **Controls**: buy and hold; and 50%, 70%, 90% in the fund held without trading, or reset to that share every quarter.

The set of variants was fixed before any result was seen, and all are shown. With this many variants and four funds, one good-looking cell proves little: read the pattern across funds.

## Across the four funds

"Of hold" = final value as a share of buy and hold's final value on the same fund. "Ahead" = number of funds where the variant ended above buy and hold. Worst fall is the deepest peak-to-trough fall of total value (income counted) on any fund.

| Variant |  | Median of hold | Worst of hold | Ahead | Median worst fall | Worst fall | Median Sharpe |
|---|---|---|---|---|---|---|---|
| Buy and hold | control | 100% | 100% | 0 of 4 | -64% | -91% | 0.78 |
| 50% in the fund, never trade | control | 52% | 50% | 0 of 4 | -62% | -90% | 0.73 |
| 50% in the fund, reset every quarter | control | 27% | 18% | 0 of 4 | -39% | -62% | 0.79 |
| 70% in the fund, never trade | control | 71% | 70% | 0 of 4 | -63% | -90% | 0.76 |
| 70% in the fund, reset every quarter | control | 48% | 44% | 1 of 4 | -50% | -76% | 0.79 |
| 90% in the fund, never trade | control | 90% | 90% | 0 of 4 | -64% | -90% | 0.77 |
| 90% in the fund, reset every quarter | control | 81% | 78% | 1 of 4 | -60% | -87% | 0.78 |
| The card (fixed $50, income taken) |  | 12% | 3% | 0 of 4 | -18% | -34% | 0.78 |
| Fixed $50, income kept in the account |  | 12% | 3% | 0 of 4 | -18% | -34% | 0.79 |
| Compounding 50%, no harvest |  | 26% | 14% | 0 of 4 | -38% | -62% | 0.77 |
| Compounding 50%, harvest by the card's rule |  | 8% | 2% | 0 of 4 | -18% | -32% | 0.73 |
| Compounding 50%, harvest only near a high |  | 15% | 4% | 0 of 4 | -18% | -38% | 0.78 |
| Compounding 70%, no harvest |  | 46% | 37% | 1 of 4 | -49% | -76% | 0.78 |
| Compounding 70%, harvest by the card's rule |  | 46% | 36% | 1 of 4 | -49% | -73% | 0.78 |
| Compounding 70%, harvest only near a high |  | 46% | 37% | 1 of 4 | -49% | -76% | 0.78 |
| Compounding 90%, no harvest |  | 75% | 71% | 1 of 4 | -58% | -85% | 0.78 |
| Compounding 90%, harvest by the card's rule |  | 75% | 71% | 1 of 4 | -58% | -85% | 0.78 |
| Compounding 90%, harvest only near a high |  | 75% | 71% | 1 of 4 | -58% | -85% | 0.78 |

## SOXL

2010-03-11 to 2026-12-15, 4218 trading days. Buy and hold: $100 became **$4,691.05**, worst fall -90.5% (2021-12-27 to 2022-10-14), Sharpe 0.72.

| Variant | Final $ | Of hold | Per year | Worst fall | Sharpe | Income taken out | Avg in fund | Beat hold, 3y windows | Median of hold, 3y |
|---|---|---|---|---|---|---|---|---|---|
| Buy and hold | $4,691 | 100% | 25.8% | -91% | 0.72 |  |  |  |  |
| 50% in the fund, never trade | $2,396 | 51% | 20.9% | -90% | 0.65 |  |  |  |  |
| 50% in the fund, reset every quarter | $4,432 | 94% | 25.4% | -62% | 0.72 |  |  |  |  |
| 70% in the fund, never trade | $3,314 | 71% | 23.2% | -90% | 0.69 |  |  |  |  |
| 70% in the fund, reset every quarter | $7,557 | 161% | 29.4% | -76% | 0.73 |  |  |  |  |
| 90% in the fund, never trade | $4,232 | 90% | 25.0% | -90% | 0.71 |  |  |  |  |
| 90% in the fund, reset every quarter | $6,849 | 146% | 28.7% | -87% | 0.72 |  |  |  |  |
| The card (fixed $50, income taken) | $570 | 12% | 10.9% | -34% | 0.66 | $525 | 61% | 27% | 61% |
| Fixed $50, income kept in the account | $604 | 13% | 11.3% | -34% | 0.68 | $0 | 20% | 27% | 61% |
| Compounding 50%, no harvest | $3,003 | 64% | 22.5% | -62% | 0.68 | $0 | 48% | 27% | 67% |
| Compounding 50%, harvest by the card's rule | $281 | 6% | 6.4% | -32% | 0.51 | $268 | 48% | 21% | 55% |
| Compounding 50%, harvest only near a high | $846 | 18% | 13.6% | -38% | 0.67 | $643 | 48% | 27% | 61% |
| Compounding 70%, no harvest | $5,604 | 119% | 27.1% | -76% | 0.70 | $0 | 67% | 32% | 82% |
| Compounding 70%, harvest by the card's rule | $5,632 | 120% | 27.2% | -73% | 0.71 | $906 | 67% | 30% | 82% |
| Compounding 70%, harvest only near a high | $5,604 | 119% | 27.1% | -76% | 0.70 | $0 | 67% | 32% | 82% |
| Compounding 90%, no harvest | $6,978 | 149% | 28.8% | -85% | 0.72 | $0 | 85% | 43% | 95% |
| Compounding 90%, harvest by the card's rule | $6,978 | 149% | 28.8% | -85% | 0.72 | $0 | 85% | 43% | 95% |
| Compounding 90%, harvest only near a high | $6,978 | 149% | 28.8% | -85% | 0.72 | $0 | 85% | 43% | 95% |

## SOXX

2010-03-11 to 2026-12-14, 4217 trading days. Buy and hold: $100 became **$2,404.46**, worst fall -46.2% (2021-12-27 to 2022-10-14), Sharpe 0.76.

| Variant | Final $ | Of hold | Per year | Worst fall | Sharpe | Income taken out | Avg in fund | Beat hold, 3y windows | Median of hold, 3y |
|---|---|---|---|---|---|---|---|---|---|
| Buy and hold | $2,404 | 100% | 20.9% | -46% | 0.76 |  |  |  |  |
| 50% in the fund, never trade | $1,252 | 52% | 16.3% | -43% | 0.70 |  |  |  |  |
| 50% in the fund, reset every quarter | $602 | 25% | 11.3% | -26% | 0.76 |  |  |  |  |
| 70% in the fund, never trade | $1,713 | 71% | 18.5% | -45% | 0.73 |  |  |  |  |
| 70% in the fund, reset every quarter | $1,097 | 46% | 15.4% | -34% | 0.76 |  |  |  |  |
| 90% in the fund, never trade | $2,174 | 90% | 20.2% | -46% | 0.75 |  |  |  |  |
| 90% in the fund, reset every quarter | $1,880 | 78% | 19.1% | -42% | 0.76 |  |  |  |  |
| The card (fixed $50, income taken) | $291 | 12% | 6.6% | -15% | 0.76 | $216 | 58% | 0% | 74% |
| Fixed $50, income kept in the account | $291 | 12% | 6.6% | -15% | 0.76 | $0 | 31% | 0% | 74% |
| Compounding 50%, no harvest | $566 | 24% | 10.9% | -25% | 0.75 | $0 | 49% | 0% | 76% |
| Compounding 50%, harvest by the card's rule | $249 | 10% | 5.6% | -14% | 0.71 | $179 | 49% | 0% | 74% |
| Compounding 50%, harvest only near a high | $302 | 13% | 6.8% | -15% | 0.75 | $187 | 49% | 0% | 75% |
| Compounding 70%, no harvest | $1,049 | 44% | 15.1% | -34% | 0.76 | $0 | 69% | 0% | 85% |
| Compounding 70%, harvest by the card's rule | $1,049 | 44% | 15.1% | -34% | 0.76 | $7 | 69% | 0% | 85% |
| Compounding 70%, harvest only near a high | $1,049 | 44% | 15.1% | -34% | 0.76 | $0 | 69% | 0% | 85% |
| Compounding 90%, no harvest | $1,760 | 73% | 18.7% | -42% | 0.76 | $0 | 88% | 0% | 94% |
| Compounding 90%, harvest by the card's rule | $1,760 | 73% | 18.7% | -42% | 0.76 | $0 | 88% | 0% | 94% |
| Compounding 90%, harvest only near a high | $1,760 | 73% | 18.7% | -42% | 0.76 | $0 | 88% | 0% | 94% |

## QQQ

2010-03-11 to 2026-12-14, 4217 trading days. Buy and hold: $100 became **$1,342.54**, worst fall -35.6% (2021-11-19 to 2022-12-28), Sharpe 0.85.

| Variant | Final $ | Of hold | Per year | Worst fall | Sharpe | Income taken out | Avg in fund | Beat hold, 3y windows | Median of hold, 3y |
|---|---|---|---|---|---|---|---|---|---|
| Buy and hold | $1,343 | 100% | 16.8% | -36% | 0.85 |  |  |  |  |
| 50% in the fund, never trade | $721 | 54% | 12.5% | -32% | 0.79 |  |  |  |  |
| 50% in the fund, reset every quarter | $402 | 30% | 8.6% | -19% | 0.85 |  |  |  |  |
| 70% in the fund, never trade | $970 | 72% | 14.5% | -34% | 0.82 |  |  |  |  |
| 70% in the fund, reset every quarter | $665 | 50% | 12.0% | -26% | 0.85 |  |  |  |  |
| 90% in the fund, never trade | $1,218 | 91% | 16.1% | -35% | 0.84 |  |  |  |  |
| 90% in the fund, reset every quarter | $1,070 | 80% | 15.2% | -32% | 0.85 |  |  |  |  |
| The card (fixed $50, income taken) | $243 | 18% | 5.4% | -9% | 0.87 | $162 | 56% | 0% | 79% |
| Fixed $50, income kept in the account | $243 | 18% | 5.4% | -9% | 0.87 | $0 | 31% | 0% | 79% |
| Compounding 50%, no harvest | $390 | 29% | 8.5% | -19% | 0.84 | $0 | 50% | 0% | 80% |
| Compounding 50%, harvest by the card's rule | $238 | 18% | 5.3% | -10% | 0.85 | $144 | 50% | 0% | 78% |
| Compounding 50%, harvest only near a high | $246 | 18% | 5.5% | -10% | 0.86 | $139 | 50% | 0% | 78% |
| Compounding 70%, no harvest | $645 | 48% | 11.8% | -26% | 0.85 | $0 | 69% | 0% | 88% |
| Compounding 70%, harvest by the card's rule | $645 | 48% | 11.8% | -26% | 0.85 | $0 | 69% | 0% | 88% |
| Compounding 70%, harvest only near a high | $645 | 48% | 11.8% | -26% | 0.85 | $0 | 69% | 0% | 88% |
| Compounding 90%, no harvest | $1,034 | 77% | 15.0% | -32% | 0.85 | $0 | 89% | 0% | 95% |
| Compounding 90%, harvest by the card's rule | $1,034 | 77% | 15.0% | -32% | 0.85 | $0 | 89% | 0% | 95% |
| Compounding 90%, harvest only near a high | $1,034 | 77% | 15.0% | -32% | 0.85 | $0 | 89% | 0% | 95% |

## TQQQ

2010-03-11 to 2026-12-14, 4217 trading days. Buy and hold: $100 became **$16,329.53**, worst fall -81.8% (2021-11-19 to 2022-12-28), Sharpe 0.81.

| Variant | Final $ | Of hold | Per year | Worst fall | Sharpe | Income taken out | Avg in fund | Beat hold, 3y windows | Median of hold, 3y |
|---|---|---|---|---|---|---|---|---|---|
| Buy and hold | $16,330 | 100% | 35.5% | -82% | 0.81 |  |  |  |  |
| 50% in the fund, never trade | $8,215 | 50% | 30.1% | -81% | 0.75 |  |  |  |  |
| 50% in the fund, reset every quarter | $2,959 | 18% | 22.4% | -52% | 0.82 |  |  |  |  |
| 70% in the fund, never trade | $11,461 | 70% | 32.7% | -82% | 0.78 |  |  |  |  |
| 70% in the fund, reset every quarter | $7,219 | 44% | 29.1% | -66% | 0.82 |  |  |  |  |
| 90% in the fund, never trade | $14,707 | 90% | 34.7% | -82% | 0.80 |  |  |  |  |
| 90% in the fund, reset every quarter | $13,417 | 82% | 33.9% | -77% | 0.81 |  |  |  |  |
| The card (fixed $50, income taken) | $471 | 3% | 9.7% | -21% | 0.80 | $408 | 59% | 18% | 56% |
| Fixed $50, income kept in the account | $480 | 3% | 9.8% | -21% | 0.81 | $0 | 20% | 18% | 56% |
| Compounding 50%, no harvest | $2,348 | 14% | 20.7% | -51% | 0.79 | $0 | 49% | 18% | 62% |
| Compounding 50%, harvest by the card's rule | $392 | 2% | 8.5% | -22% | 0.74 | $344 | 49% | 13% | 52% |
| Compounding 50%, harvest only near a high | $642 | 4% | 11.7% | -21% | 0.81 | $474 | 49% | 18% | 57% |
| Compounding 70%, no harvest | $6,086 | 37% | 27.8% | -65% | 0.80 | $0 | 68% | 20% | 77% |
| Compounding 70%, harvest by the card's rule | $5,948 | 36% | 27.6% | -65% | 0.80 | $118 | 68% | 20% | 76% |
| Compounding 70%, harvest only near a high | $6,086 | 37% | 27.8% | -65% | 0.80 | $0 | 68% | 20% | 77% |
| Compounding 90%, no harvest | $11,612 | 71% | 32.8% | -75% | 0.81 | $0 | 87% | 21% | 91% |
| Compounding 90%, harvest by the card's rule | $11,612 | 71% | 32.8% | -75% | 0.81 | $0 | 87% | 21% | 91% |
| Compounding 90%, harvest only near a high | $11,612 | 71% | 32.8% | -75% | 0.81 | $0 | 87% | 21% | 91% |

## Notes on reading this

- A harvest setting only changes anything while the reserve is at least half the target (the card's income rule needs that). At 70% and 90% in the fund the reserve starts at 30% and 10% of the target, so income rarely or never fires and those rows match their no-harvest rows.
- Compounding versions measure the target against the account **excluding** income already taken out, so income that leaves also shrinks the target.
- Quarterly resets and the trap logic both depend on the path as well as the fund; neighbouring settings (yearly, monthly) can land far apart. Do not read a single cell as a finding.
- Everything here is in-sample on 16 years of mostly rising prices. Nothing was tested out of sample, with costs or with taxes.
