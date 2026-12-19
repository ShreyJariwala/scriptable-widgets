# Data notes (claims made by whoever built these files; verify them, do not assume them)

All prices are daily bars, **price only** (no dividends), on one split-adjusted basis (today's share basis).

| File | What it is |
|---|---|
| `soxl_daily.csv` | The file the strategy reads. Columns `date,open,high,low,close,volume,share_scale`. 4,218 bars, 2010-03-11 to 2026-12-15. |
| `soxl_sources/yahoo_soxl_chart_*.json` | Yahoo Finance chart API response for SOXL exactly as downloaded (includes the split events Yahoo reports). |
| `soxl_sources/yahoo_soxl_daily_*.csv` | The same data converted to CSV (`Date,Open,High,Low,Close,Adj Close,Volume`). The 2026-12-15 row had no prices at download time and is absent. |
| `soxl_sources/nasdaq_soxl_10y_*.csv` | A download of Nasdaq's 10-year SOXL history (about 2016-12-16 onward), MM/DD/YYYY dates, `Close/Last` column. |
| `other_funds/{soxx,qqq,tqqq}_daily.csv` | Other funds from Yahoo alone, same layout. Supplementary: use them for robustness or out-of-sample checks if you wish; they are not the subject. QQQ has no `share_scale` column (no splits). |
| `SHA256SUMS.txt` | Hashes of every file here. |

## What the builder says about `soxl_daily.csv`

* Rows 2016-12-16 onward come from the Nasdaq file; rows before that (1,706 bars, 2010-03-11 to 2016-12-15) come from Yahoo **alone**, so nothing cross-checks them. Two Nasdaq bars that failed row-level validation (2023-06-05, 2026-04-20) were replaced from Yahoo. The 2026-12-15 bar is Nasdaq only.
* Over the days both sources cover, the builder reports closes differ by a median of about 0.000003%.
* `share_scale` is the number of split-adjusted shares that made up one share actually held on that date: 60 before 2015-05-20, 15 from then until 2021-03-01, 1 from 2021-03-02. Yahoo reports splits of 4:1 on 2015-05-20 and 15:1 on 2021-03-02. The builder checked that the prices fit whole cents once multiplied by those factors. No issuer notice or exchange document was reachable, so **neither split nor any price is confirmed against a primary source**.
* The builder logged validation warnings (for example a close equal to the prior close on days with a wide range, and a close-to-close move of -38.6% on 2020-03-16). It reported zero validation errors after the repairs.
* Volume: whatever the sources supplied; it may or may not be split-adjusted and one Nasdaq placeholder (9999999) is kept. The strategy does not use volume.

## What you should do with this

Run your own data audit first (the protocol in `TASK.md` calls it Phase 0): OHLC consistency, gaps against the NYSE trading calendar, split continuity and the `share_scale` series, outliers, Yahoo versus Nasdaq on the overlap, and whether anything above is wrong. Treat the notes above as claims. You may try to cross-check against other public sources if the network allows, but never fill, replace or "correct" a price from memory.
