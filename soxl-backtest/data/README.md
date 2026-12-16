# data/

| Folder | What goes there |
|---|---|
| `raw/` | Files exactly as downloaded. Never edited by hand. `tools/fetch.js` writes a `.meta.json` next to each one (URL, UTC time, HTTP status, SHA-256). For a browser download, note the URL and time yourself in `build.json`. |
| `clean/` | Written by `node src/build.js data/build.json`: `soxl_daily.csv`, plus `soxl_daily.build_log.json` (sources, hashes, repairs, reconciliation, validation). |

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
Run the build once with empty `splits`, read the reconciliation's "SCALE SHIFTS" section and the
`splitCandidatesAfterAdjusting` entries in the build log, then confirm each date and ratio against the primary documents
before adding it.
