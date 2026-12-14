# Research agent brief: safe updates and a sandbox channel for a Scriptable app

You are a read-only research agent. You do not edit files, publish anything or run the app. Your
output is one written report. Put no personal details about the owner (names, emails, accounts,
repository owner) in any search query or request; use generic terms.

## 1. The situation (facts, so you do not need to ask)

- The product is a set of JavaScript scripts for the iOS app **Scriptable** (https://scriptable.app).
  The main one, `MockTrade.js`, draws an interactive widget (iOS 17+ buttons). It is a mock today;
  the pattern may later front a real broker, so treat integrity seriously.
- Scripts live in a **public GitHub repo**. `main` is owner-only (a ruleset blocks everyone but the
  owner). A small script, `Updater.js`, runs on the phone: it asks GitHub for the latest commit SHA
  on `main`, downloads the files listed in `manifest.json` at that SHA, syntax-checks them, writes
  them to the phone, and keeps `.bak` copies. In widgets it checks at most every 6 hours.
- **Two phones run it today**: the owner's, and the owner's mother's ("mama"). Mama must always
  have production-ready code. She is not technical. She must never see a half-built feature,
  never be asked to make a security decision she cannot understand, and never be stuck with a
  broken widget she cannot fix.
- Scriptable limits (read the local docs in
  `...\Trading\scriptable\docs`, e.g. `reference_importmodule.md`, `reference_keychain.md`,
  `reference_filemanager.md`, `reference_data.md`, `reference_listwidget.md`, `reference_widgetstack.md`,
  `reference_urlscheme.md`, `reference_request.md`, `reference_webview.md`):
  a widget cannot show an Alert or a keyboard; widget buttons run the same script and reload; no
  Face ID API; Keychain is plain (no biometric flag); `importModule` can load a path such as
  `/lib/foo` and returns `module.exports`; no built-in hashing in the Data docs.
- Code to read first (same folder one level up): `Updater.js`, `Bootstrap.js`, `MockTrade.js` (see
  the top comment and the entry block at the bottom), `manifest.json`, `SECURITY.md`, `README.md`.

## 2. What the owner wants (the two goals)

**Goal A, hardening.** If the owner's GitHub account were compromised, or a download were
corrupted or half-applied, the phones must not silently run bad code. Wanted: the **most minimalist
and most user-friendly** mechanism (few moving parts, no jargon for mama, almost no taps).

**Goal B, a sandbox channel.** Development happens on a separate branch (`dev`). Mama's phone
follows `main` only. The owner's phone can flip the *same widget* from "production" to "sandbox"
with a button on the widget; the widget then shows whatever is on `dev`, and can flip back. No
second widget is needed unless you find that is clearly better. Mama must not end up in the sandbox
by accident.

## 3. How to work (use these problem-solving techniques, in this order)

1. **Restate the problem** in two sentences and list the constraints that are hard (the Scriptable
   limits above) versus soft (preferences).
2. **ROTI first.** Before researching deeply, write a short table of 3 to 5 candidate approaches per
   goal with: time to build, odds it works in Scriptable, security value, user friction for mama,
   reversibility, and your pick. Always include the **cheapest discriminating test** (a 10 minute
   experiment that would prove or kill an approach) and a **do nothing / reset** option.
3. **Analogies.** Look for how comparable systems solved the same two problems with the least
   machinery: iOS TestFlight (stable vs beta), browser extension channels, F-Droid, Homebrew
   taps, Android A/B slots and atomic switch, npm "minimum release age" cooling-off, Renovate
   release delay, Sigstore/TUF-lite ideas, Scriptable community updaters. Take the idea, not the
   machinery.
4. **Pre-mortem.** Assume the design shipped and failed in each way below, and say what stops it:
   - mama taps the sandbox button by accident;
   - sandbox code throws on render and the widget goes blank;
   - the phone is offline, or GitHub's raw CDN serves a stale file for a few minutes;
   - an update half-applies (one file new, one old);
   - the owner's account is taken over and a hostile commit lands on `main` or `dev`;
   - the owner's phone is lost or borrowed while it is in sandbox mode.
5. **Steelman the simplest option** (for example "one slot, channel = which branch the Updater
   reads") and the most robust one (for example "two slots, a tiny stable shell, atomic switch,
   automatic fallback to stable"), then pick by ROTI, not by taste. Prefer **fewer moving parts**.
6. **Verify claims.** Label every claim **Proven** (read in a primary source this session; cite the
   URL or local doc file), **Inference** (follows from docs), or **Unknown** (and say how to test it
   on a real device in under 10 minutes). Do not answer from memory about Scriptable APIs; read the
   local docs, the Scriptable site, and primary Apple/GitHub documentation.

## 4. Questions to answer

**Integrity (Goal A)**
1. What is the minimum check that catches corrupted or half-applied updates? (All-or-nothing apply,
   per-file SHA-256 listed in the manifest, atomic switch of an "active" pointer.) Which hash
   implementation works in Scriptable (pure JS SHA-256 in about 40 lines, `WebView` + `crypto.subtle`,
   anything else)? Is `crypto.subtle` available in Scriptable's WebView and is that worth the
   complexity?
2. What actually protects against a **compromised GitHub account**? Compare: owner approval of each
   new version on the device; a **cooling-off delay** (adopt a commit only after it is N hours old,
   so the owner can notice and revert); a trust anchor kept only on the device (pinned hashes or a
   pinned public key); signed tags; GitHub immutable releases. For each: what it stops, what it
   does not stop, and what mama has to do.
3. What is the friendliest approval model for two people where one is not technical? Consider:
   the owner approves for mama remotely by promoting `dev` to `main` (the cooling-off delay does the
   rest); an "update ready, tap to apply" card; silent updates with rollback. Recommend one.
4. How should rollback work (last-known-good copy, a one-tap "go back" action, a health check that
   renders the widget once before switching)?

**Channels (Goal B)**
5. Where should the channel choice be stored (local file, Keychain, a query parameter) and how does
   the widget button change it when a widget cannot show a confirmation? Propose a safe two-step
   control.
6. Single-slot versus two-slot installs: does `importModule('/path/file')` let a shell script load
   code from sub-folders, and how does that interact with Scriptable's iCloud versus local folders,
   module caching within a run, and the Updater's file-name rules (`^[A-Za-z0-9][A-Za-z0-9 _.-]*\.js$`)?
7. How does the widget fall back to stable automatically if sandbox code throws, given that a syntax
   error in the active file cannot be caught by that same file? (Look at a shell that loads the app
   inside try/catch.)
8. Branch and release hygiene on GitHub for this setup: protecting `dev` the same way as `main`,
   promoting `dev` to `main` (fast-forward versus pull request), tags, and the raw.githubusercontent
   caching trap (fetch by commit SHA, not by branch name).
9. How should the UI make the environment obvious (banner colour, a "SANDBOX" ribbon, version
   plus commit) so nobody mistakes one for the other, while keeping an Apple-native look?

## 5. Deliverable (under 1500 words)

1. **Problem restatement** (2 sentences).
2. **ROTI tables** for Goal A and Goal B, one pick each, with the cheapest discriminating test.
3. **Recommended minimal design**: a short description plus a bullet list of the moving parts, the
   files it adds or changes on the phone, and the exact user flow for the owner and for mama.
4. **Pre-mortem table**: failure, what stops it, residual risk.
5. **Things that cannot be done in Scriptable**, stated plainly.
6. **Unknowns to test on a real phone** (each a short numbered test).
7. **Sources** (URL or local doc file for every Proven claim).

Do not recommend instruments or trades. Do not propose anything that sends data anywhere except
to GitHub.
