# data/

| Folder | What goes there |
|---|---|
| `raw/` | Files exactly as downloaded. Never edited by hand. `tools/fetch.js` writes a `.meta.json` next to each one (URL, UTC time, HTTP status, SHA-256). For a browser download, note the URL and time yourself in `build.json`. |
| `clean/` | Written by `node src/build.js data/build.json`: `soxl_daily.csv`, plus `soxl_daily.build_log.json` (sources, hashes, repairs, reconciliation, validation). |

`build.json` is the configuration actually used: the Nasdaq 10-year file as `primary`, and Yahoo as `["fill", "repair"]` (a source may carry
a list of roles; the primary and a crosscheck source take exactly one). Raw Yahoo data comes from `tools/fetch.js` (JSON, with a
`.meta.json` record of URL, time, status and SHA-256) and `tools/yahoo_to_csv.js` turns it into the CSV layout the builder reads, listing any
rows it skipped in a `.convert.json` record. The Yahoo files, the converted CSVs and the clean CSVs are committed (see *Pinned inputs*). The Nasdaq download behind SOXL is not: it stays local, and its hash is in `soxl_daily.build_log.json`.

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

## Pinned inputs

`inputs.lock.json` is the list of price files the model is allowed to read as pinned inputs. Each entry has the file's SHA-256, size, row
count, first and last date, and where it came from:

| Kind | Files | What the entry records |
|---|---|---|
| `raw-original` | `raw/yahoo_<fund>_chart_*.json` | The Yahoo response exactly as downloaded: URL, UTC retrieval time, HTTP status (from the `.meta.json` next to it) |
| `raw-converted` | `raw/yahoo_<fund>_daily_*.csv` | The CSV `tools/yahoo_to_csv.js` wrote from that JSON, and the hash of the JSON it came from |
| `clean` | `clean/<fund>_daily.csv` | What `src/build.js` produced and the engine reads, and the hash and role of every source it was built from |

So each clean file can be walked back: clean CSV, then the Yahoo CSV it was built from, then the Yahoo JSON that CSV was converted from,
each step naming the next by hash. `test/lock.test.js` checks that chain. SOXL is the one exception at the first step: from 2016-12-16 its
clean file takes rows from a Nasdaq download that is not stored here, so that entry names the Nasdaq file's hash and the rest of the chain is
checkable only on the Yahoo side.

What a run does with it: `node src/run.js --data data/clean/<fund>_daily.csv` hashes the file and compares it with the lock.

| Result | What happens |
|---|---|
| Matches | Runs. `report.md` (section 10) and `summary.json` say *pinned*, with the hash; chart subtitles say `input pinned (sha256 ...)` |
| Same path, different bytes | **Refused**, with the restore command. `--allow-data-change` runs it anyway, and the report and banner say the file is not the pinned one |
| Not in the lock | Runs, and the report and banner say nothing pins it |

Every run also writes the engine's git commit (and whether `src/` had uncommitted edits) and all resolved parameters, so a result carries the data,
the rules and the settings that produced it. `summary.json` has them as `data`, `engine` and `config`.

To change the data on purpose: fetch, convert and build as above, then `node tools/lock_inputs.js` (it prints `CHANGED` for any file whose hash moved and
refuses a file that disagrees with its own `.meta.json`, `.convert.json` or build log), and commit the data and the lock together.
`node tools/lock_inputs.js --check` verifies the files on disk against the lock without writing anything.

`.gitattributes` turns off line-ending conversion under `data/`, so a Windows checkout has the same bytes and the same hashes.

**Terms.** Yahoo Finance's chart endpoint is an unofficial aggregator feed and Yahoo's and Nasdaq's terms limit redistributing their data. This repository
is public, so the stored Yahoo files are visible to anyone. If that is a problem, make the repository private, or remove the files and keep the lock
(a run on a missing file simply fails, and a rebuilt file that differs from the lock is refused). Removing files from a public repository does not remove them from
history.
