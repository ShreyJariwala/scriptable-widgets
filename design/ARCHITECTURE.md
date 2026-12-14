# Architecture proposal v2: stable and sandbox channels, safer updates

Status: **proposal, nothing implemented.** Branch: `design/channels-and-hardening`.
`main` is untouched, so the owner's and mama's phones keep running exactly what they run today.
v2 folds in the background research report (brief: `design/research-agent-brief.md`).

## 0. What the research changed (v1 to v2)

| v1 said | Research found | v2 does |
| --- | --- | --- |
| Updater and shell come from `main` | **Proven** in `manifest.json`: `Updater.js` is in the manifest, so a hostile `main` could replace the code that checks updates. `Bootstrap.js` also trusts `main` blindly on first install. | `Updater.js` and the shell are **frozen**: removed from the manifest, changed only by re-running Bootstrap on a phone. |
| Versioned file names plus a pointer file | The app is already one self-contained file, so a multi-file apply is not needed. | Single-file unit: stage, check, then swap in with delete-prev, move slot to `_prev`, move stage to slot (`FileManager.move` refuses to overwrite on the phone, **Proven** by probe U5). The shell falls back to `_prev` if the slot is missing. |
| Soak timed from the commit | A commit's date is set by its author, so it cannot be trusted. | Soak runs on the time **this phone first saw** the new head. |
| Developer flag in a plain file | Mama's phone must never be able to enter sandbox. | `wk.owner` flag in the Keychain; without it the button is never drawn and the Updater refuses `dev`. |
| Hashes in the manifest stop attacks | They only stop corruption, stale CDN copies and half-applies. They sit in the same repo, so they do **not** stop a hijacked account. | Said plainly. A signed manifest (Ed25519, key held off GitHub) is a **hard gate before any real-broker code**. |
| (not covered) | Windows line endings (CRLF) would change a file's hash. | `.gitattributes` forces LF, and the hash script reads git blobs, not working files. |

## 1. Goals

1. **Sandbox.** Develop on a separate branch. Mama's phone always runs production-ready code.
   The owner's phone can flip the same widget to whatever is on `dev`, and back.
2. **Hardening.** A corrupted, half-applied or hostile update must not silently run on either phone.
3. **Minimal and friendly.** Mama sees nothing new. The owner needs one button, not a procedure.

## 2. Hard constraints (Scriptable)

- A widget cannot show an Alert or a keyboard. Choices are buttons: arm, then confirm (Proven: `reference_args.md`, `reference_widgetstack.md`).
- Keychain is plain with no biometric flag (Proven: `reference_keychain.md`). No Face ID API.
- No hashing in the Data docs (Proven: `reference_data.md`), so SHA-256 is about 40 lines of JavaScript. `WebView` plus `crypto.subtle` is not worth it (needs a secure context; Unknown in Scriptable).
- There is **no process sandbox**: every script shares Keychain and files. "Sandbox" here means separated state and a separate branch, not a security boundary. A hostile `dev` build could read the Keychain. That is acceptable only while everything is a mock.

## 3. Branch model (GitHub)

| Branch | Purpose | Who follows it |
| --- | --- | --- |
| `main` | Production. Only receives tested commits from `dev`. | Mama's phone. Owner's phone by default. |
| `dev` | Sandbox and integration. | Owner's phone, only while in sandbox mode. |
| `design/*`, `feature/*` | Short-lived work. Merge into `dev`, never straight into `main`. | Nobody. |

- `dev` gets the same owner-only ruleset as `main` (no force push, no deletion).
- **Promote** = `git merge --ff-only dev` into `main`, then tag. `main` is then exactly the commit
  that ran in the sandbox. A pull request adds nothing for a solo owner against an account takeover.
- Rollback = a revert commit on `main`; phones pick it up like any update.

## 4. Phone model: frozen shell, one file per channel

```
              GitHub                                         One phone (flat Scriptable folder)
  main ──┐                      ┌────────────────────────────────────────────────────────────┐
         ├─► Updater.js ──────► │  Updater.js          FROZEN  fetch, hash, soak, stage, move │
  dev ───┘   (fetch by SHA)     │  MockTrade.js        FROZEN  shell, about 30 lines          │
                                │  MockTrade_stable.js         production app                 │
                                │  MockTrade_stable_prev.js    last known good                │
                                │  MockTrade_sandbox.js        dev app (owner's phone only)   │
                                │  wk-installed.json   adopted sha, head and first-seen time, │
                                │                      shas known to be bad                   │
                                │  mocktrade-state.json / mocktrade-sandbox-state.json        │
                                └────────────────────────────────────────────────────────────┘
```

- **Shell** (`MockTrade.js`, the file the widget points at): reads the channel, loads that app
  file with `importModule` inside try/catch, and calls `Script.setWidget` only after the app returns
  a built widget. If the sandbox app throws or will not load, the shell switches back to stable,
  shows a one-line banner and marks that commit bad. If stable itself throws, it restores `_prev`.
  A syntax error in the shell itself is uncatchable, which is why the shell stays tiny and rarely changes.
- **Frozen files**: `Updater.js` and the shell leave `manifest.json`. They change only when you
  re-run Bootstrap on a phone (rare, and deliberate). This closes the hole where a hostile `main`
  replaces the verifier.
- **Slot files** are flat names (`MockTrade_stable.js`), which fit the Updater's current name rule.
- **Separate data**: the sandbox app writes `mocktrade-sandbox-state.json`, so a format change
  there can never damage the stable data.
- **Where the settings live**: `wk.owner` and `wk.channel` are Keychain entries; `wk-installed.json`
  holds the update bookkeeping.

## 5. Switching channels (the sandbox button)

1. The **Sandbox** chip is drawn only when `wk.owner` is set (owner's phone, from the app menu).
   Without it the Updater also refuses to read `dev`. Mama's phone has neither.
2. Tap **Sandbox**: the widget re-renders as *Switch to SANDBOX `1a2b3c4`? [Cancel] [Confirm]*, and
   Confirm is honoured only within 60 seconds. This is the arm-then-confirm pattern already used for Buy.
3. **Confirm**: the Updater fetches `dev` at its commit SHA, verifies and stages it, sets
   `wk.channel = sandbox` with a 12 hour lease, and the widget redraws from `MockTrade_sandbox.js`.
4. Sandbox is unmistakable (text as well as colour): an orange **SANDBOX · dev 1a2b3c4** capsule, a
   tinted background, a test-tube symbol, and a permanent **Back to production** button. Production
   stays calm, with `v1.9.0 · main 86f8e91` in grey. The idea follows TestFlight's explicit beta opt-in.
5. **Auto-return**: the lease ends after 12 hours; a crash in the sandbox app returns to stable at once.
6. App menu gets **Use previous version** (restores `_prev`) for the owner.

## 6. Hardening pipeline

| Step | What it stops |
| --- | --- |
| 1. Read the head SHA, then fetch the manifest **and** the file at that SHA, never by branch name | Mixed versions; raw.githubusercontent branch caching (about 5 minutes, user-reported) |
| 2. Manifest `{version, files: {name: sha256}}`, generated by a PC script from git blobs | Corruption, stale copies |
| 3. Check hash, parse-check, write to a stage file, then swap: delete `_prev`, move slot to `_prev`, move stage to slot. The shell uses `_prev` if the slot is missing | A half-applied update. The swap worked 40 of 40 times, and a real kill mid-swap left the slot missing with `_prev` intact (**Proven**, U5) |
| 4. Any failure is a no-op; a hash mismatch just retries next poll | A flaky network or a bad download |
| 5. **Soak** (mama's stable channel): adopt a `main` head only after this phone has seen it unchanged for 24 hours | A hostile or mistaken push to `main`; a revert inside 24 hours means it is never adopted |
| 6. Owner's phone: **Update now** skips the soak | Waiting for your own release |
| 7. Version counter in the manifest; refuse to go backwards | Rollback to an old vulnerable version (idea from TUF) |

Honest limits (from the research):
- Steps 1 to 4 do **not** stop a hijacked GitHub account: the hashes sit in the same repo. Step 5 only
  helps if you notice and revert within the window.
- Signed commits do not help either: GitHub's "Verified" is checked against keys registered on the
  account, so a hijacker can add their own.
- The only real defence is a key held **off** GitHub. **Phase 2** adds an Ed25519-signed manifest
  with the public key pinned inside the frozen Updater and the private key only on your PC. That is
  a **hard gate before any real-broker code**, and is not needed while the app is a mock. A pure-JS
  verifier is feasible but Unknown until tested (U1, U2).
- GitHub unauthenticated API limit is 60 requests per hour (Proven, GitHub docs). Widgets check at
  most every 6 hours, which is fine; the owner's sandbox polling needs care.

## 7. What mama sees

Nothing changes. Same widget, new versions arriving about a day after you promote them, no
questions. No sandbox button, no approval prompts. If an update fails she keeps the last good one.

## 8. Options considered (ROTI)

**Goal A, integrity**

| Option | Time | Security value | Mama friction | Verdict |
| --- | --- | --- | --- | --- |
| A1 Do nothing | 0 | None | None | Rejected |
| **A2** Hashes, stage, parse-check, switch last, frozen verifier | about 3 h | Corruption, stale CDN, half-apply (not a hijack) | None | **Do now** |
| **A3** A2 plus the 24 hour first-seen soak | +1 h | A window to notice and revert a hostile commit | None | **Do now** |
| A4 A3 plus Ed25519 signed manifest, key off GitHub | about 1 day | Stops an account-only hijack | None | **Hard gate before real-broker code** |
| A5 Owner approves each update on mama's phone | Low | n/a | Impossible for her | Rejected |

**Goal B, channels**

| Option | Time | Safety for mama | Verdict |
| --- | --- | --- | --- |
| B1 One slot; channel = which branch is read | about 1.5 h | Weak: sandbox overwrites production, no fallback | Rejected |
| **B2** Frozen shell, one file per channel, auto-fallback | about 4 h | Strong | **Recommended** |
| B3 Two separate widgets, sandbox script absent on mama's phone | about 2 h | Strongest isolation, but no single-widget switch | Fallback if B2's tests fail |
| B4 Reset: delete the slot files and re-run Bootstrap | 5 min | n/a | The recovery path for everything |

## 9. Pre-mortem

| Failure | What stops it | Residual risk |
| --- | --- | --- |
| Mama taps Sandbox | The chip is not drawn without `wk.owner`; the Updater refuses `dev` | Only if an owner script is run on her phone |
| Sandbox throws or blanks | try/catch, auto-revert, banner, bad-commit list | A syntax error in the shell itself |
| Offline or stale raw file | Failures are no-ops; fetch by SHA | None for mama |
| Half-applied update | Single file, stage then swap, `_prev` kept, shell fallback | Residual: both files missing is not expected from a single kill |
| Hostile commit on `main` | 24 h soak window; Phase 2 signature | Phase 1 stops nothing if you do not notice |
| Hostile commit on `dev` | Only the owner's phone reads it; mock only | No isolation in Scriptable |
| Owner phone lost in sandbox | 12 h lease; a mock holds no secrets | A future broker token would sit in plain Keychain |

## 10a. Phase 0 results so far (owner's phone, Probe v3)

| Test | Result | Effect |
| --- | --- | --- |
| U1 | **Proven**: no `crypto`, no `TextEncoder`, **no `setTimeout`** (use `Timer`); `atob` exists | Pure-JS SHA-256. Build code must never call `setTimeout` |
| U2 | **PASS**: SHA-256 correct, non-ASCII round trip ok, a real 47 KB GitHub download hashes to exactly the git hash; 100 KB in about 50 ms | Hash checking works end to end. Hash from the fetched text, not working files |
| U3 | **PASS**: a throw and a syntax error in an imported file are both caught by try/catch; async `main()` works; a re-import in the same run returns the old version | The shell design holds. New code applies on the next run, which is fine |
| U5 | **PASS**: swap 40 of 40; `move` onto an existing file is **refused** (docs say it replaces); `writeString` over a file works. **Kill test hit the gap**: slot missing, previous copy complete (v914) | Proven: a kill mid-swap really can leave the slot missing, and the `_prev` fallback recovers it. The shell fallback is required, not optional |
| U6 | Needs a second device | Pending |
| U7 | **Proven**: with the same name in both folders, the iCloud copy wins; this phone runs scripts from the iCloud folder | The Updater must write to the folder the scripts live in |
| U9 | **PASS**: API and raw agree, 57 of 60 API calls left; raw by SHA took 4.7 s once; a missing branch answers 422, not 404 | Widget fetches need a generous timeout (8 to 10 s) or must run only when stale; treat 422 as "no such branch" |
| U4 | **PASS**: an imported module's async `main()` runs inside the widget, and 14 button taps re-ran it | The shell can load the app in a widget run, including after a button tap |
| U2 in widget | **PASS**: 40 ms for 100 KB | Re-verifying the app file's hash on every widget run is cheap |
| U8 | **Proven**: a requested 60 s refresh happened every 127 to 202 s (median 202 s) | iOS decides refresh timing. Never rely on a refresh for the 60 s Confirm window or the soak clock: check timestamps when a tap or refresh arrives |
| U10 | **Proven by the owner on one phone**: with iOS "Require Face ID" on the Scriptable app, the widgets stop working (disabled) until the app is unlocked | iOS's app lock is a real lock for the widgets too, with no code. It is all or nothing for the whole app. Not enabled on mama's phone, or her widget would stop. Open: does unlocking the app re-enable widgets, and for how long? |

## 10. Tests to run on a real phone before building (about 10 minutes each, all Unknown today)

- **U1** `typeof crypto` and `crypto.subtle` in Scriptable's JS context.
- **U2** Pure-JS SHA-256 of "abc" matches the known vector and runs inside a widget in time.
- **U3** `importModule` of a file with a syntax error: is the error catchable by the shell?
- **U4** Does an exported async `main()` work in widget runs, including a button tap?
- **U5** Does `FileManager.move` over an existing file survive a mid-write kill (rough check: rapid repeat runs)?
- **U6** Is Keychain device-only, or does it sync through iCloud Keychain? (Decides whether the owner flag could reach mama's phone.)
- **U7** With the folder in iCloud and a stale local copy, which does `importModule` pick? (Docs say iCloud first.)
- **U8** Is a 60 second `refreshAfterDate` honoured (affects the Confirm feel)?
- **U9** Does the API ever lag a fresh push, or a fresh SHA 404 on raw?
- **U10** With Scriptable set to "Require Face ID" (iOS 18), do widget buttons still run?

## 11. Implementation plan (after approval; all on this branch until you test it)

1. **Phase 0, probes (about 1 h on your phone):** a small `Probe.js` for U1 to U9, so the design
   is confirmed before code depends on it. If U3 or U4 fail, fall back to B3.
2. `Sha256.js` (inlined into the Updater) with test vectors in the mock harness; `.gitattributes`
   (`* text eol=lf`); `tools/release.ps1` that builds the manifest from git blobs.
3. Updater v2 (frozen): channels, stage and move, `_prev`, soak, version counter, bad-commit list,
   refuse `dev` without `wk.owner`. Keep reading today's manifest so existing phones migrate cleanly.
4. Shell `MockTrade.js`; the current app becomes `MockTrade_stable.js` (renamed in the manifest);
   state file split for the sandbox.
5. Sandbox UI: owner flag in the app menu, Sandbox chip with arm and confirm, orange capsule,
   Back to production, 12 hour lease, Use previous version.
6. Harness tests for every path: switch, fallback, rollback, interrupted update, soak, tampered file,
   mama's phone without the flag, migration from the flat install.
7. Create `dev` and its ruleset (needs your yes), push to `dev`, test on your phone, then promote.
8. Migration order for the phones, because the Updater and shell are frozen: **you** update first
   and confirm; then mama's phone gets one Bootstrap run, done together in person or on a call.

## 11a. Build status (sandbox switch built, owner test pending)

Built on this branch; `main` and mama's phone are untouched. Tested in the mock harness (app 0-18, channels 1-14, plus mutation checks) and once against the real GitHub test branches from the PC.

| Piece | State |
| --- | --- |
| `Updater.js` v2: stable/sandbox channels, owner flag, optional per-file SHA-256, stage then swap with `_prev`, heal after a kill, bad-commit list, frozen files, arm/confirm/lease | Built |
| `MockTrade.js` launcher: picks the channel, updates, loads the app, falls back sandbox to production to previous copy, owns the sandbox buttons | Built |
| `MockTrade_app.js` (the app, now a module): separate sandbox data file, orange SANDBOX badge, tint, Production button, owner-only chips and menu entries | Built |
| `Bootstrap.js` v2: installs the two frozen files, sets or clears the owner flag, resets the channel | Built |
| `manifest.json` v2: `files` (shared libraries, stable only) and `apps` (one file per channel) | Built |
| Owner test kit: `design/Bootstrap-owner-test.js` follows `design/channels-and-hardening` as stable and `design/sandbox-demo` as sandbox | Built |
| Soak (24 h first-seen), version counter, `tools/release` script that writes the hash manifest, `.gitattributes` | **Not built** (next: hardening) |
| Create `dev` and its owner-only ruleset; promote to `main`; README and SECURITY updates; Bootstrap re-run on mama's phone | **Not done** (needs the owner's yes, after the phone test) |
| Signed manifest (Ed25519) | Deferred until real-broker code |

Because nothing frozen is deployed yet, the Updater and launcher can still change before release. They freeze when promoted.

## 12. Decisions needed from the owner

1. Build **B2 with A2 and A3** now, and leave A4 (signing) until real-broker code? (recommended)
2. Soak 24 hours and sandbox lease 12 hours as proposed?
3. Run **Phase 0 probes** on your phone first (about 1 hour)? (recommended; it can reverse B2 cheaply)
4. Create `dev` on GitHub with the same owner-only ruleset (changes your GitHub settings)?
5. Mama's phone needs one Bootstrap re-run once the frozen Updater exists. OK to do that together?
