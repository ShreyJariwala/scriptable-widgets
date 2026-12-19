### T1. Fresh $100, S0 (2010-03-11 to 2026-12-15, 4,218 bars)

| row | final $ | CAGR | max DD | days under water | longest spell (bars) | Sharpe | fills | turnover x/yr | avg exposure |
|---|---|---|---|---|---|---|---|---|---|
| K0 | 570.43 | 11.0% | 34.5% | 91% | 553 | 0.66 | 1907 | 0.52 | 19.9% |
| K2 | 280.80 | 6.4% | 31.9% | 94% | 1043 | 0.51 | 1138 | 0.26 | 15.1% |
| K3 | 5632.01 | 27.2% | 73.5% | 93% | 705 | 0.71 | 916 | 1.42 | 65.1% |
| K4 | 5604.43 | 27.2% | 75.8% | 93% | 704 | 0.70 | 914 | 1.56 | 66.9% |
| K1 | 567.13 | 10.9% | 35.0% | 91% | 553 | 0.65 | 1915 | 0.53 | 20.1% |
| K5 (capital $10,000) | 57187.76 (=571.9 x $100) | 11.0% | 34.9% | 91% | 556 | 0.65 | 1716 | 0.47 | 20.5% |
| K6 | 546.05 | 10.7% | 34.0% | 91% | 556 | 0.66 | 1493 | 0.62 | 19.5% |
| K7 | 1532.86 | 17.7% | 76.8% | 95% | 1247 | 0.58 | 52 | 0.08 | 54.8% |
| BH (all in at the first open) | 4691.05 | 25.8% | 90.5% | 94% | 1074 | 0.72 | 0 | 0 | 100% |
| BHb for K0 and K2: 50% of the account held, no trading | 2395.53 | 20.9% | 89.8% | 94% | 1074 | 0.65 | 0 | 0 | |
| BHb for K3 and K4: 70% held, no trading | 3313.74 | 23.3% | 90.2% | 94% | 1074 | 0.69 | 0 | 0 | |
| CEw matched to K0 (w = 19.9%) | 720.85 | 12.5% | 30.2% | 90% | 554 | 0.72 | daily | | 19.9% |
| CEw matched to K2 (w = 15.1%) | 472.95 | 9.7% | 23.5% | 90% | 553 | 0.72 | daily | | 15.1% |
| CEw matched to K3 (w = 65.1%) | 6997.59 | 28.9% | 74.7% | 92% | 669 | 0.72 | daily | | 65.1% |
| CEw matched to K4 (w = 66.9%) | 7179.41 | 29.1% | 75.8% | 92% | 670 | 0.72 | daily | | 66.9% |
| CASH | 100.00 | 0.0% | 0.0% | 0% | 0 | n/a | 0 | 0 | 0% |

### T2. Uncertainty from 500 W-R paths (stationary bootstrap of whole real bars, mean block 20, real drift kept); 5th / 50th / 95th percentile

| row | final $ | CAGR | max DD | share of paths with positive AEG | median MaxDD(K)/MaxDD(CEw) |
|---|---|---|---|---|---|
| BH | 21 / 5219 / 1.4M | -9% / 27% / 77% | 83% / 95% / 100% | | |
| K0 | 192 / 531 / 854 | 4.0% / 10.5% / 13.7% | 19% / 36% / 70% | 42% | 1.27 |
| K2 | 104 / 279 / 899 | 0.2% / 6.3% / 14.0% | 21% / 33% / 53% | 26% | 1.67 |
| K3 | 201 / 5191 / 194580 | 4.3% / 26.6% / 57.2% | 64% / 79% / 92% | 1% | 1.00 |
| K4 | 192 / 5881 / 224108 | 4.0% / 27.6% / 58.6% | 65% / 81% / 95% | 1% | 1.00 |
| CEw matched to K0 | 239 / 564 / 1245 | 5.3% / 10.9% / 16.3% | 17% / 28% / 53% | | |
| CEw matched to K2 | 173 / 335 / 1001 | 3.3% / 7.5% / 14.8% | 15% / 20% / 30% | | |
| CEw matched to K3 | 320 / 6903 / 240885 | 7.2% / 28.8% / 59.2% | 63% / 78% / 91% | | |
| CEw matched to K4 | 251 / 7547 / 279276 | 5.7% / 29.5% / 60.6% | 65% / 81% / 94% | | |

### T3. Rolling fresh starts, step 21 bars (5th / 50th / 95th percentile of the final-value ratio and of max drawdown)

| horizon | windows | K0 ratio | K0 max DD | K3 ratio | K3 max DD | BH ratio | K0 beats BH | K0 beats BHb | K0 beats CEw | K2 beats CEw | K3 beats CEw | K4 beats CEw |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 252 | 189 | 0.78 / 1.35 / 1.87 | 10% / 25% / 55% | 0.62 / 1.41 / 2.73 | 16% / 38% / 67% | 0.38 / 1.55 / 3.93 | 45% (p 0.234) | 59% | 90% | 32% | 10% | 11% |
| 756 | 165 | 1.38 / 1.91 / 2.58 | 19% / 34% / 58% | 1.09 / 2.53 / 4.55 | 36% / 55% / 75% | 0.72 / 3.18 / 6.48 | 30% (p 0.044) | 46% | 73% | 22% | 1% | 2% |
| 1260 | 141 | 1.97 / 2.44 / 3.21 | 20% / 33% / 56% | 1.78 / 3.98 / 10.54 | 46% / 61% / 75% | 1.27 / 4.88 / 20.56 | 25% (p <0.001) | 42% | 72% | 4% | 0% | 0% |

Window-level effective sample size (Bartlett, lags = ceil(H/21)), amendment A3:

| horizon | windows | ESS ln(final ratio): BH / K0 / K2 / K3 / K4 | ESS ln(final ratio / BH): K0 / K2 / K3 / K4 | ESS of ln(K / CEw): K0 / K2 / K3 / K4 | non-overlapping windows that fit |
|---|---|---|---|---|---|
| 252 | 189 | 27.8 / 27.7 / 27.8 / 27.9 / 27.7 | 28.7 / 28.0 / 27.3 / 27.5 | 50.4 / 46.7 / 34.5 / 35.2 | 16 |
| 756 | 165 | 13.9 / 18.9 / 20.0 / 17.6 / 17.9 | 11.9 / 12.5 / 9.7 / 9.3 | 60.6 / 40.0 / 9.9 / 10.3 | 5 |
| 1260 | 141 | 9.5 / 17.7 / 13.1 / 13.6 / 14.2 | 8.0 / 8.6 / 6.1 / 6.0 | 54.1 / 31.2 / 4.7 / 4.9 | 3 |

### T4. Slippage per side (strategy only; AEG in pp/yr vs its frictionless matched control; final $)

| config | AEG at 0/10/25/50/100/250 bps | final $ at 0/10/25/50/100/250 bps | break-even bps/side vs BH | vs BHb | vs CEw |
|---|---|---|---|---|---|
| K0 | -1.40 / -1.43 / -1.46 / -1.51 / -1.71 / -2.23 | 570 / 567 / 565 / 560 / 541 / 496 | already below at 0 | already below at 0 | already below at 0 |
| K2 | -3.11 / -3.20 / -3.27 / -3.36 / -3.61 / -4.19 | 281 / 277 / 274 / 270 / 259 / 235 | already below at 0 | already below at 0 | already below at 0 |
| K3 | -1.30 / -1.57 / -1.61 / -2.03 / -2.55 / -4.57 | 5632 / 5381 / 5346 / 4984 / 4568 / 3255 | 94 | 234 | already below at 0 |
| K4 | -1.48 / -1.86 / -1.84 / -1.92 / -2.59 / -3.96 | 5604 / 5258 / 5275 / 5204 / 4651 / 3699 | 96 | 273 | already below at 0 |

### T5. Fixed cost per fill at $100 capital (final-value ratio to zero cost)

| config | $0.01 | $0.05 | $0.10 | $0.50 | $1.00 | mean fill notional | fills |
|---|---|---|---|---|---|---|---|
| K0 | 0.966 | 0.814 | 0.631 | 0.0856 | 0.0443 | $1.45 | 1907 |
| K2 | 0.893 | 0.484 | 0.306 | 0.149 | 0.0871 | $0.75 | 1138 |
| K3 | 0.945 | 0.829 | 0.637 | 0.0000912 | 0.000148 | $46.08 | 916 |
| K4 | 0.902 | 0.868 | 0.699 | 2.15e-54 | 1.27e-59 | $53.78 | 914 |

### T6. Execution stress (final value relative to the spec path; AEG change in pp/yr in brackets where registered)

| config | trade-through margin 0.25% / 0.5% / 1% / 2% | AEG(2%) - AEG(0) | delay 1 bar | fill prob 0.75 / 0.5 (mean of 200 seeds) | partial fill 0.75 / 0.5 / 0.25 | gap fills at limit (C5) | requote | spread nearest/buy/sell |
|---|---|---|---|---|---|---|---|---|
| K0 | 0.999 / 0.996 / 0.986 / 0.986 | -0.08 | 0.982 | 1.022 / 1.057 | 1.014 / 1.054 / 1.063 | 0.909 (-0.57) | 1.001 | 0.12% |
| K2 | 1.080 / 1.148 / 1.303 / 1.598 | 2.80 | 0.994 | 1.216 / 1.618 | 1.255 / 1.736 / 2.643 | 0.972 (-0.17) | 1.006 | 0.63% |
| K3 | 0.922 / 0.929 / 0.885 / 0.877 | -0.79 | 0.998 | 0.969 / 0.991 | 0.924 / 0.978 / 1.013 | 0.939 (-0.37) | 0.954 | 0.00% |
| K4 | 0.937 / 0.951 / 0.876 / 0.864 | -0.87 | 1.014 | 0.996 / 1.002 | 0.915 / 0.984 / 1.044 | 1.004 (0.02) | 0.983 | 0.00% |

### T7. Whole-share-only versus hybrid rounding by capital (final value of whole / hybrid minus 1; baseline share of capital 50% for K0 and 70% for K3, whereas the registry said 50% for both, see amendment A4)

| config | $100 | $1,000 | $10,000 | $100,000 | hybrid vs pure fractional at $100 / $1k / $10k / $100k |
|---|---|---|---|---|---|
| K0 | 168.7% | 62.8% | 3.4% | 0.0% | 0.0% / -0.2% / 0.3% / 0.4% |
| K3 | -15.0% | 9.1% | 0.0% | 0.0% | -2.0% / -7.4% / -9.2% / -6.7% |

### T8. Data scenarios (final $; K0 AEG in pp/yr)

| scenario | BH | K0 | K2 | K3 | K4 | K0 AEG |
|---|---|---|---|---|---|---|
| S0 | 4691 | 570 | 281 | 5632 | 5604 | -1.40 |
| S1 | 4691 | 573 | 284 | 5632 | 5586 | -1.36 |
| S2 | 729 | 408 | 274 | 1157 | 1175 | 0.03 |
| S4 | 6542 | 525 | 273 | 4844 | 5148 | -1.41 |
| S6 | 4691 | 572 | 283 | 5577 | 5580 | -1.32 |

S3 (200 reps of vendor-noise perturbation of the Yahoo-only years): ratio to S0, percentiles [min, 2.5, 50, 97.5, max] (BH: [0.9999, 1.0000, 1.0000, 1.0001, 1.0076]):

| config | ratio percentiles |
|---|---|
| K0 | 0.995, 0.998, 1.003, 1.006, 1.009 |
| K2 | 0.977, 0.982, 0.997, 1.011, 1.021 |
| K3 | 0.874, 0.916, 0.955, 0.994, 1.000 |
| K4 | 0.924, 0.938, 0.991, 1.017, 1.029 |

### T9. Exploratory decomposition of AEG on S0 (pp/yr; fill effect = strategy minus exposure-path control; exposure effect = exposure-path control minus CEw)

| config | AEG | fill effect [95% CI] | exposure-path effect [95% CI] | Jensen approximation | circular-shift p (exposure timing) |
|---|---|---|---|---|---|
| K0 | -1.40 | 0.09 [-0.06, 0.24] | -1.49 [-6.21, 3.25] | -0.60 | 0.794 |
| K2 | -3.11 | -0.01 [-0.08, 0.07] | -3.11 [-7.55, 1.42] | -0.49 | 0.938 |
| K3 | -1.30 | -0.11 [-0.62, 0.41] | -1.19 [-3.04, 0.70] | -0.05 | 0.972 |
| K4 | -1.48 | -0.23 [-0.74, 0.24] | -1.25 [-2.50, -0.04] | -0.02 | 0.994 |

### T10. Null calibration, mean over synthetic paths (pp/yr) and where the real number falls (percentile within the synthetic distribution)

| world | config | mean AEG | mean fill effect | mean exposure effect | real AEG percentile | real fill-effect percentile |
|---|---|---|---|---|---|---|
| WR | K0 | -0.81 | 0.06 | -0.86 | 32 | 63 |
| WR | K2 | -1.42 | -0.04 | -1.38 | 25 | 71 |
| WR | K3 | -1.98 | -0.38 | -1.60 | 73 | 86 |
| WR | K4 | -1.37 | -0.46 | -0.91 | 39 | 77 |
| WD0b20 | K0 | -1.00 | 0.05 | -1.05 | 40 | 67 |
| WD0b20 | K2 | -1.23 | -0.03 | -1.19 | 19 | 66 |
| WD0b20 | K3 | -2.35 | -0.37 | -1.98 | 88 | 85 |
| WD0b20 | K4 | -1.41 | -0.44 | -0.97 | 44 | 76 |
| WD1b20 | K0 | -2.68 | 0.02 | -2.69 | 57 | 78 |
| WD1b20 | K2 | -1.11 | -0.03 | -1.08 | 20 | 62 |
| WD1b20 | K3 | -4.49 | -0.28 | -4.21 | 85 | 80 |
| WD1b20 | K4 | -1.40 | -0.43 | -0.97 | 39 | 74 |
| WMR | K0 | -1.43 | 1.14 | -2.57 | 46 | 0 |
| WMR | K2 | -0.13 | 0.90 | -1.03 | 7 | 0 |
| WMR | K3 | 0.70 | 4.70 | -4.00 | 28 | 0 |
| WMR | K4 | 6.68 | 8.00 | -1.31 | 1 | 0 |

### T11. Registered synthetic worlds, mean AEG of K0, K2, K3, K4 (pp/yr) [95% interval over paths]

| world | K0 | K2 | K3 | K4 | K0 rejection rate (one-sided 5%, AEG>0) |
|---|---|---|---|---|---|
| WR (500 paths) | -0.81 [-1.01, -0.61] | -1.42 [-1.61, -1.24] | -1.98 [-2.07, -1.88] | -1.37 [-1.42, -1.32] | n/a |
| WD0b1 (300 paths) | -0.47 [-0.76, -0.19] | -0.77 [-1.09, -0.46] | -1.17 [-1.26, -1.08] | -0.59 [-0.64, -0.54] | n/a |
| WD0b20 (300 paths) | -1.00 [-1.26, -0.74] | -1.23 [-1.48, -0.97] | -2.35 [-2.47, -2.23] | -1.41 [-1.47, -1.35] | n/a |
| WD1b1 (300 paths) | -1.49 [-2.01, -0.98] | -0.41 [-0.71, -0.12] | -3.47 [-3.82, -3.12] | -0.54 [-0.62, -0.47] | n/a |
| WD1b20 (300 paths) | -2.68 [-3.17, -2.18] | -1.11 [-1.38, -0.84] | -4.49 [-4.88, -4.10] | -1.40 [-1.47, -1.32] | 2.3% |
| WMR (200 paths) | -1.43 [-2.01, -0.85] | -0.13 [-0.42, 0.16] | 0.70 [0.18, 1.21] | 6.68 [6.43, 6.93] | 5.5% |

### T12. Holm adjustment of the nine registered "positive edge" p-values (familywise alpha 0.05). Note: F3 is a test that the strategy beats random timing and G2 and E2 test positive AEG; they have opposite meanings of "pass".

| test | raw p | Holm-adjusted p |
|---|---|---|
| F3 K2 | 0.0005 | 0.0045 |
| F3 K3 | 0.0055 | 0.0440 |
| F3 K4 | 0.0300 | 0.2099 |
| F3 K0 | 0.0555 | 0.3328 |
| G2 K0 (b=20) | 0.7236 | 1.0000 |
| E2 (RC, studentised) | 0.7736 | 1.0000 |
| G2 K2 (b=20) | 0.9197 | 1.0000 |
| G2 K3 (b=20) | 0.9306 | 1.0000 |
| G2 K4 (b=20) | 0.9835 | 1.0000 |
