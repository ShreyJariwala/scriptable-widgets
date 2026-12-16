# data/

| Folder | What goes there |
|---|---|
| `raw/` | Files exactly as downloaded. Never edited by hand. `tools/fetch.js` writes a `.meta.json` next to each one (URL, UTC time, HTTP status, SHA-256). For a browser download, note the URL and time yourself in `build.json`. |
| `clean/` | Written by `node src/build.js data/build.json`: `soxl_daily.csv`, plus `soxl_daily.build_log.json` (sources, hashes, repairs, reconciliation, validation). |

`build.json` is the configuration actually used: the Nasdaq 10-year file as `primary`, and Yahoo as `["fill", "repair"]` (a source may carry
a list of roles; the primary and a crosscheck source take exactly one). Raw Yahoo data comes from `tools/fetch.js` (JSON, with a
`.meta.json` record of URL, time, status and SHA-256) and `tools/yahoo_to_csv.js` turns it into the CSV layout the builder reads, listing any
rows it skipped in a `.convert.json` record. The vendor files themselves are git-ignored; the records are committed.

`build.example.json` shows the four roles:

| Role | Meaning |
|---|---|
| `primary` | Wins on every date it has. Exactly one. |
| `fill` | Supplies dates the primary lacks (the 2010 to 2016 history). |
| `repair` | Replaces primary rows that fail row-level validation (high below open, flat bar with no volume, and so on). |
| `crosscheck` | Reconciled against the primary and reported. Never merged. |

**Splits.** Each source is put on one price basis by its own `splits` list. Each entry needs a `source`
(the issuer notice or SEC filing it was verified against); an entry without one is refused. This repo does
not contain any SOXL split table, on purpose: the handoff says never to fill gaps from memory.
`ratio` 3 means 3-for-1 forward (earlier prices are divided by 3); `ratio` 0.1 means 1-for-10 reverse.
**Share scale.** Vendors quote history on today's share basis, so before a split one real share is several adjusted shares. The top-level
`shareScale` list in `build.json` (`{ "date", "ratio", "source" }`, evidence required, same as splits) records the splits every source's prices
already reflect. It changes no price. It adds a `share_scale` column to `clean/soxl_daily.csv` (60 before 2015-05-20, 15 until 2021-03-01, then 1)
that the engine uses to count whole-share rounding and the 30-share rule in real shares (SPEC.md, `shareScale`).

**Checking a split without an issuer notice.** `node verify/split_grid_check.js <csv> --splits 2015-05-20:4,2021-03-02:15` multiplies each stretch's
prices by the factor the claimed splits imply and tests whether they land back on whole cents, which an exchange-quoted original must. It reports the
smallest factor that fits, and pins each change point to the day. A wrong ratio, a wrong date or an invented split fails. It needs a source with at least
six decimals (Yahoo's CSV qualifies; Nasdaq's 4-decimal prices do not), and it shows consistency with cent-quoted originals, not an issuer's word.

**`caveats` and `notes`** (top level of `build.json`) are copied into the build log: caveats go in the page banner, notes in the report's data section.

Run the build once with empty `splits`, read the reconciliation's "SCALE SHIFTS" section and the
`splitCandidatesAfterAdjusting` entries in the build log, then confirm each date and ratio against the primary documents
before adding it.
