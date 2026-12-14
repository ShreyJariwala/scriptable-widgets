# Architecture proposal: stable and sandbox channels, safer updates

Status: **proposal, nothing implemented.** Branch: `design/channels-and-hardening`.
`main` is untouched, so the owner's and mama's phones keep running exactly what they run today.
A background research agent is checking this design against how comparable systems do it
(brief: `design/research-agent-brief.md`). This file is updated when its report is in.

## 1. Goals

1. **Sandbox.** Develop on a separate branch. Mama's phone always runs production-ready code.
   The owner's phone can flip the same widget to whatever is on `dev`, and back.
2. **Hardening.** A corrupted, half-applied or hostile update must not silently run on either phone.
3. **Minimal and friendly.** Mama sees nothing new. The owner needs one button, not a procedure.

## 2. Hard constraints (Scriptable)

- A widget cannot show an Alert or a keyboard. Choices must be buttons (arm, then confirm).
- A widget button re-runs the same script. Code is loaded by `importModule` (Proven: `docs/reference_importmodule.md`).
- No hashing in the Data docs (Proven: `docs/reference_data.md`), so SHA-256 must be pure JavaScript.
- No Face ID API. Nothing here claims to be a lock; it is integrity and separation.

## 3. Branch model (GitHub)

| Branch | Purpose | Who follows it |
| --- | --- | --- |
| `main` | Production. Only ever receives tested commits from `dev`. | Mama's phone. Owner's phone by default. |
| `dev` | Sandbox and integration. Every in-progress feature lands here first. | Owner's phone, only while in sandbox mode. |
| `design/*`, `feature/*` | Short-lived work. Merge into `dev`, never straight into `main`. | Nobody. |

- `dev` gets the same owner-only ruleset as `main` (no other writers, no deletion, no force push).
- **Promote** = fast-forward `main` to a commit that has already run in the sandbox, then tag it
  (`v1.9.0`). One command, no rebuild, so what mama gets is byte-for-byte what was tested.
- Rollback = a revert commit on `main`; phones pick it up like any update.

## 4. Phone model: one widget, two slots, a tiny shell

```
                 GitHub                                 One phone
  main ──────────────┐                    ┌─────────────────────────────────────────┐
  (production)       ├─► Updater.js ────► │  MockTrade.js   shell (about 40 lines)    │
  dev  ──────────────┘   (verifies,       │    reads wk-channels.json                 │
  (sandbox)              all-or-nothing)  │    loads the active slot inside try/catch │
                                          │    on any failure: show stable instead    │
                                          │                                           │
                                          │  stable slot  MockTrade.app.<sha>.js      │
                                          │  sandbox slot MockTrade.app.<sha>.js      │
                                          │  wk-channels.json  {channel, slots, ...}  │
                                          │  mocktrade-state.stable.json              │
                                          │  mocktrade-state.sandbox.json             │
                                          └─────────────────────────────────────────┘
```

- **Shell** (`MockTrade.js`, from `main` only): reads the channel, loads that slot's app file with
  `importModule`, renders it. If the sandbox app throws or is missing, it renders the stable app
  and shows a one-line notice. This answers "a syntax error in the active file cannot be caught by
  that same file": the shell is a different file that stays on stable.
- **Slots**: the app code (today's `MockTrade.js`, renamed) is installed as immutable files named
  by commit (`MockTrade.app.a1b2c3d.js`). A small pointer file says which one is active per slot.
  Switching or rolling back flips the pointer; it never rewrites a running file. Keep the last two.
- **Separate data per slot**: `mocktrade-state.stable.json` and `...sandbox.json`. A sandbox
  change to the saved-data format can never damage the stable data.
- **Updater, shell and `Sha256.js` come from `main` only**, regardless of channel. A sandbox
  build can therefore never replace the code that polices updates.
- Flat file names are used on purpose (they fit today's Updater name rule and need no sub-folder
  support). Sub-folders would hide the files; that is **Unknown** until tested (Test T1).

## 5. Switching channels (the sandbox button)

1. The **Sandbox** chip appears only when the device has developer mode on (a flag in
   `wk-channels.json`, set from the app menu). Mama's phone never shows it.
2. Tap **Sandbox**: it arms. The chip becomes *Open sandbox `e4f5g6h`? [Cancel] [Open]*, showing the
   `dev` commit it will run. (Widgets cannot show dialogs, so this is the arm-then-confirm pattern
   already used for Buy and Close all.)
3. **Open**: the Updater fetches `dev` (pinned by commit SHA), verifies it, installs the sandbox
   slot, sets `channel: sandbox` and an expiry, and the widget redraws from the sandbox slot.
4. In sandbox the widget is visibly different: a purple **SANDBOX** ribbon with `dev@e4f5g6h`, a tinted
   background, and a permanent **Back to stable** button. Returning is instant (pointer flip).
5. **Auto-return**: sandbox mode expires after 12 hours and returns to stable by itself. If the
   sandbox app fails to render, the shell returns to stable immediately.

## 6. Hardening pipeline (what the Updater does)

| Step | What it stops |
| --- | --- |
| 1. Resolve the branch head to a commit SHA, then fetch every file **at that SHA** | Mixed versions; stale CDN copies of a branch name |
| 2. Download everything to memory first; syntax-check; all-or-nothing | A half-applied update |
| 3. Check each file's **SHA-256** against the manifest, refuse on mismatch | Corruption in transit or on disk |
| 4. Write new immutable files, then flip the slot pointer last | A crash mid-update leaves the old version live |
| 5. Re-check the active file's hash when loading (hash stored in the pointer) | Local file damage; an edit made outside the Updater |
| 6. **Soak** for `stable`: adopt a `main` commit only after this device has seen it for 24 hours | A hostile or mistaken push to `main` landing on mama's phone at once. A revert within 24 hours means it is never adopted |
| 7. Owner phone only: **Update now** button to skip the soak | Needing to wait for your own releases |

What this does **not** stop: a compromised GitHub account whose bad commit survives the soak
unnoticed, or an attacker who can edit the Scriptable app itself. Both need GitHub 2FA with a passkey
or hardware key (the `SECURITY.md` checklist) and, for anything touching a real broker, no
auto-update at all. This is integrity and separation, not a lock.

## 7. What mama sees

Nothing changes: the same widget, new versions arriving about a day after they are promoted, no
questions asked. No sandbox button, no approval prompts. If something fails she still sees the last
good version.

## 8. Options considered (ROTI)

| Option | Time | Safety for mama | Friction | Reversible | Verdict |
| --- | --- | --- | --- | --- | --- |
| **A. Lite**: one slot; channel = which branch the Updater reads; button flips and re-downloads | about 2 h | Weak: a bad sandbox build can blank the widget and she cannot fix it | Low | Yes | Fallback if B proves too heavy |
| **B. Slots and shell** (this proposal) | about 6 h | Strong: automatic fallback, isolated data, instant switch | Low | Yes | **Recommended** |
| **C. Two widgets**: `MockTrade` and `MockTrade-Sandbox` scripts, installed side by side | about 1 h | Strong (nothing shared) | Owner places a second widget; no single-widget switch | Yes | Not what was asked, but a quick interim |
| Do nothing | 0 | A bad push reaches mama directly | None | n/a | Rejected |

Cheapest discriminating test before choosing B: Test T1 below (can the shell load a versioned
file by name, and does a failure inside it get caught?). Ten minutes on the phone.

## 9. Tests to run on a real phone before building (all Unknown today)

- **T1** A two-file script pair: the shell loads `importModule("Probe.app.abc1234.js")` inside try/catch.
  Does it load, and does a thrown error in the app file get caught by the shell?
- **T2** Does a widget button tap run the shell in under a few seconds with a 100 KB app file?
- **T3** Does `Request` fetch a GitHub commit and 5 files inside a widget run, within the time limit?
- **T4** Is a pure-JS SHA-256 of a 100 KB file fast enough per widget refresh (target under 100 ms)?
- **T5** (iOS 18 lock) With Scriptable set to "Require Face ID", do widget buttons still run?

## 10. Implementation plan (after approval; all on this branch until you test it)

1. `Sha256.js` (about 40 lines) and unit tests in the mock harness.
2. Updater v2: channel/slot model, manifest with hashes, all-or-nothing, pointer flip, soak,
   migration from today's flat install. Keep reading today's manifest so existing phones update cleanly.
3. Shell `MockTrade.js`; app code renamed `MockTrade.app.js`; separate state files per slot.
4. Sandbox UI: developer-mode flag, Sandbox chip (arm and confirm), ribbon, Back to stable, expiry.
5. `tools/release.ps1`: `dev` to `main` fast-forward, tag, hash manifest. Create `dev` and its ruleset.
6. Test: harness for every path (switch, fallback, rollback, interrupted update, soak, tampered file),
   then the phone tests. Publish to `dev` first and test on the owner's phone; promote to `main` only after.

## 11. Decisions needed from the owner

1. Soak length for `main` (proposed 24 hours; shorter means less protection).
2. Sandbox auto-return (proposed 12 hours).
3. Option B (recommended) or A (faster, weaker).
4. Create `dev` on GitHub with the same owner-only ruleset. This changes your GitHub settings, so it
   will not be done without a yes.
