# DATA_AUDIT.md (Phase 0; no strategy was run on any price series in this phase)

Code: `work/code/audit1.js`, `audit2.js`, `audit3.js`, `audit4.js` (raw outputs are reproduced by `node audit<k>.js ../../data`; copies in `work/scratch/audit*.out`).
All seven input files were hash-checked against `SHA256SUMS.txt` (all OK). Nothing outside this folder was read.

## Verdict in one paragraph
The strategy file `soxl_daily.csv` is internally consistent and matches its two sources exactly as the builder describes. I found **no price error that I can prove**, no calendar gap, and no invalid OHLC row. I did find (i) 1,706 bars (40%) that rest on a single vendor (Yahoo), (ii) 28 bars that are suspicious by pre-stated rules, five of them with a real, unresolved source conflict, (iii) a price-only model that treats an ex-dividend drop as a trading loss, and (iv) a data tail (2026) that is far outside the rest of the sample and that nobody, including me, can verify against a primary source. None of the prices is confirmed against an exchange or issuer document; I could not test that and I did not try to fill anything.

## 1. Claims in DATA_NOTES.md, one by one

| Claim | Result |
|---|---|
| 4,218 bars, 2010-03-11 to 2026-12-15 | **Confirmed.** 4,218 unique ascending dates, first 2010-03-11, last 2026-12-15. |
| All OHLC finite, > 0, low <= min(o,c), high >= max(o,c) | **Confirmed** for every row (0 errors with my validator). Note the validator passes only because two Nasdaq bars were replaced (below). |
| Rows from 2016-12-16 come from Nasdaq; 1,706 earlier bars from Yahoo alone | **Confirmed.** Each row matches a source: 1,706 pre-2016-12-16 rows equal the Yahoo CSV to 1e-12 relative; of 2,512 later rows 1,588 match Nasdaq only, 922 match both vendors, 2 match Yahoo only (2023-06-05, 2026-04-20); none matches neither. |
| Two Nasdaq bars failed validation and were replaced from Yahoo | **Confirmed and explained.** 2023-06-05: Nasdaq high 21.44 is below its own open 21.75 (Yahoo: high 21.75). 2026-04-20: Nasdaq has a placeholder `O=H=L=C=94.68` (the previous close) with volume `N/A`; Yahoo has 95.97/96.93/92.03/95.94. After replacement SOXL's 2026-04-20 move is +1.33% and 3 x SOXX is +1.33%, so the Yahoo bar is plausible. |
| The 2026-12-15 bar is Nasdaq only | **Partly wrong / needs nuance.** The Yahoo CSV lacks it, but the Yahoo JSON contains that day's open 31.385, high 33.13, low 30.12 (close `null`), and `meta` carries `regularMarketPrice` 30.14, day high 33.13, day low 30.12, timestamped one second after the close. So O/H/L/C all agree with a second vendor, although the close is only in the metadata block, not a daily bar. The last bar is therefore corroborated, not single-sourced. |
| Close differences over the overlap: median about 0.000003% | **Confirmed.** Median relative close difference 2.6e-8 (= 0.0000026%); p99 7.7e-6; but the maximum is 1.3% (2026-04-20, the placeholder). Excluding that day the maximum close difference is 8.9e-5. |
| `share_scale` is 60 / 15 / 1 with changes on 2015-05-20 and 2021-03-02; Yahoo reports 4:1 and 15:1 | **Confirmed for the series**; the split dates equal the Yahoo `events.splits` timestamps (4:1 on 2015-05-20, 15:1 on 2021-03-02, both forward). My independent cent-grid test (below) confirms the factors from the prices alone. Not confirmed against an issuer document (none reachable). |
| Prices fit whole cents once multiplied by the factors | **Confirmed, with a precision caveat.** See section 3. |
| Warnings: close equal to prior close on wide-range days; -38.6% on 2020-03-16 | **Confirmed.** 17 bars have close == prior close (ranges 1.6% to 18.7%); in all 17 SOXX moved by less than 0.25%, so they are plausible. 2020-03-16 is -38.59%, but **the worst close-to-close move in the file is 2026-11-05 at -38.71%**, not mentioned in the notes. |
| Volume: unreliable, one 9999999 placeholder | **Confirmed.** The placeholder is on 2026-04-17 (Yahoo has 67,081,400). Volume is not used by the strategy. |

## 2. Structure and calendar
* No weekend bars, no duplicates, no non-ascending dates, no zero-range bars, no bar with o=h=l=c, no identical consecutive bars.
* Calendar: I generated the NYSE calendar from rules (Easter, observed-holiday rules, Juneteenth from 2022, plus ad hoc closures I know of: 2012-10-29/30, 2018-12-05, 2025-01-09). The generated list has 4,218 days and equals the file's dates exactly (0 missing, 0 extra). The only gap over 4 calendar days is 2012-10-26 to 2012-10-31 (Hurricane Sandy). Caveat: any ad hoc closure after my knowledge cutoff could not be encoded; an exact match to 2026-12-15 means none is implied by the data.
* The other three funds have 4,217 bars (they stop at 2026-12-14); all their dates are in the SOXL calendar.

## 3. Splits and `share_scale`
* The series is continuous across both splits: 2015-05-20 close-to-close +0.5%, overnight gap +1.0%; 2021-03-02 overnight gap +0.9%. No jump.
* Cent-grid test (price x factor lands on a whole cent to within 0.02 cent; chance level about 4%): Yahoo-only era before 2015-05-20: factor 60 fits 100% (max error 0.002 cent), factors 1, 4, 15, 3.75 fit 6.1%, 8.9%, 26.7%, 6.6%. 2015-05-20 to 2016-12-15: factor 15 fits 100% (max error 0.0005 cent), factors 1, 4 fit 6.4%. 2016-12-16 to 2021-03-01 (Yahoo 6 dp rows): factor 15 fits 100%, 1 and 4 fit 8.9%. From 2021-03-02: factor 1 fits 100%. So the three eras sit on grids of 1/60, 1/15 and 1 dollar per adjusted share, which is what 60/15/1 means, and both splits are **forward** splits. (The 4-decimal Nasdaq numbers cannot be tested at the same strength: tolerance 0.077 cent, fit 90.8% for 15 versus 8.3% for 1.)
* `share_scale` is 60, 15, 1 and changes only on the two split dates (0 inconsistencies). I could not confirm the split dates or ratios against an issuer or exchange notice.

## 4. Yahoo versus Nasdaq (2,511 common days, 2016-12-16 to 2026-12-14)
| field | median rel. diff | p99 | max | cells > 0.2% apart |
|---|---|---|---|---|
| open | 3.1e-8 | 2.8e-4 | 2.7% | 2 |
| high | 4.3e-8 | 2.4e-4 | 2.3% | 3 |
| low | 3.8e-8 | 2.7e-4 | 2.9% | 2 |
| close | 2.6e-8 | 7.7e-6 | 1.3% | 1 |
15 bars differ by more than 0.05% in some field (list in `flagged_bars.json`, rule A). Large ones: 2026-04-20 (placeholder, above), 2017-10-30 (open and low: Nasdaq 9.486 / 9.4673 against Yahoo 9.2333 / 9.2333; the SOXX cross-check favours Nasdaq: SOXL gap -0.75% vs 3 x SOXX -0.95%), 2023-06-05 (above), 2017-06-12 (high 6.3513 vs 6.2847 = the close), 2017-12-05 (open 8.5333 vs 8.598). The strategy file uses the **Nasdaq** value on 13 of these 15 (the other two are the replaced bars). Volumes agree to 1% (p99). A disagreement between two vendors on a high or an open matters to this strategy because limit fills depend on exactly those values; the number of bars affected is small (see the H tests).

## 5. Outliers and a cross-check against an independent series
SOXL should move about 3x its index; SOXX (a separate Yahoo series) is a rough independent check. Regression of SOXL on SOXX daily returns: close-to-close slope 2.96, R2 0.994 (R2 0.991, 0.990, 0.998 in 2010-16, 2017-21, 2022-26). Overnight-gap R2 is 0.86 in 2010-2016 against 0.98 and 0.996 later, so **the opens of the Yahoo-only years are noticeably noisier** (they decide gap-through fills and the first purchase).
Residual outliers (|residual| more than 10 robust sigma; list in `flagged_bars.json`, rules B and C) are: the March 2020 crash days (2020-03-12, 13, 16, 17), 2010-05-06 (Flash Crash), 2013-02-28, 2014-12-24, 2016-01-06, 2026-06-29, and overnight gaps on 2010-10-15 (this one is a bad **SOXX** open: SOXL and QQQ are normal), 2011-09-16, 2013-04-03. **2016-12-20** (SOXL -1.88% while 3 x SOXX is +2.87%) is explained by an ex-dividend date: Yahoo reports a 0.184267 distribution that day, 4.6% of the price. In a price-only model that drop is booked as a loss. The 2020-03-16 discrepancy (SOXL -38.6%, 3 x SOXX -45.7%, followed by +9.9% against +26.4%) is not explained by anything in the files; both vendors agree on SOXL, so it is flagged, not corrected.
No bar was altered, filled or removed anywhere in this audit.

## 6. Other observations that bear on the strategy
* **Single vendor.** 1,706 bars (2010-03-11 to 2016-12-15) are Yahoo-only; the notes say so and I confirm it. After 2016-12-16 the two vendors agree on 99% of cells to within 0.03%.
* **The 2026 tail.** SOXL goes from 42.03 (2025 close) to a high of 302.00 (June 2026) and back to 30.14 by the last bar (about -90%); SOXX rose about 100% and fell about 40% over the same months, and the SOXL/SOXX relation holds (R2 0.998 for 2022-26), so it is consistent with the second series, but 2026 lies beyond my knowledge and I cannot verify it independently. Five of the twelve largest daily falls, four of the twelve largest daily gains and the largest overnight gap (+45% on 2026-11-23) are in 2026. Any headline result may be driven by this single episode; the report will show results with 2026 removed.
* SOXX had a 3:1 split on 2026-11-05 (its share_scale goes 3 to 1); its file is split-adjusted and SOXL's -38.7% that day is consistent with it (SOXX -12.15%, x 3 = -36.4%).
* Price-only: Yahoo `Adj Close / Close` is 0.909 on the first day, so distributions of about 9% of the first-day price accumulate over the sample (most small; the 2016-12-20 payment is the largest). The spec ignores them by design; it is a bias against share-holding on ex-dates.
* Prices have mixed precision (4 dp from Nasdaq, float32 noise such as 34.439999 from Yahoo): irrelevant at 1e-8 relative.
* Survivorship / hindsight: SOXL was chosen because it survived; its split-adjusted price rose from 0.66 to 30.14 (46-fold, with a 457-fold peak at 302); no SOXL-like fund that closed appears in the data, and the first bar is the fund's first trading day (a thin one-day volume of 3.7M).

## 7. Data scenarios registered for the sensitivity tests (defined now, before any strategy run)
S0 as given. S1 flagged bars (28, `flagged_bars.json` union) the 13 rule-A bars where the file uses Nasdaq are replaced by the Yahoo value; S2 start the series at 2016-12-16 (dual-sourced era); S3 empirical-discrepancy perturbation of the Yahoo-only years (resample the observed Yahoo-minus-Nasdaq relative differences); S4 truncate at 2025-12-31 (drop the unverifiable 2026 tail). Exact definitions are in `HYPOTHESES.md`.
