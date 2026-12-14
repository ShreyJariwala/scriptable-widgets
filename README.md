# Scriptable widget builder

Widget scripts for Scriptable (iPhone + iPad) that update themselves from this repo.

| File | What it does |
|---|---|
| `Bootstrap.js` | One-time installer. Paste it into Scriptable on a new device and run it once. |
| `Updater.js` | Pulls the latest scripts from this repo into the Scriptable folder. |
| `WidgetKit.js` | Library: 5 templates (clock, live JSON value, stats list, checklist, progress), 5 themes, one layout for small/medium/large, iPad extraLarge and Lock Screen widgets. Caches API data for offline use. |
| `WidgetBuilder.js` | Run in Scriptable: pick template -> fill fields -> preview any size -> save a ready-to-use widget script. |
| `MockTrade.js` | Stand-alone **mock trading** test widget (see below). No network, no API key. |
| `manifest.json` | Lists the files the updater installs. **Add new scripts here or they won't sync.** |
| `docs/` | Scriptable documentation as Markdown, copied from https://scriptable.app/docs/ for reference. Not installed on devices. |

## First install on a device
1. In Scriptable, create a script named `Bootstrap`, paste the contents of `Bootstrap.js`, and run it.
2. Run `WidgetBuilder`, design a widget, and save it. Add a Scriptable widget and pick the saved script.

## How auto-update works
- Running `WidgetBuilder` or any generated widget script checks the latest commit on `main`: every time you run it in the Scriptable app, and at most once every 6 hours when a widget refreshes on its own (5 second network timeout, and a failed or offline attempt also waits 6 hours).
- Scripts you saved with an earlier version of the builder only check when run in the app. Re-save them from `WidgetBuilder` to get the background check.
- If it changed, it downloads every file in `manifest.json` at that exact commit, syntax-checks all of them, and only then replaces your local copies. The old version of each changed file is kept as `<name>.js.bak`.
- Offline or a GitHub error: it skips quietly and your existing scripts keep working.
- New code takes effect on the next run or refresh after it is downloaded, never mid-render.
- If `WidgetBuilder.js` itself was updated, it asks you to run it again.

## Publishing a change (from the PC)
```powershell
git add -A
git commit -m "Describe the change"
git push
```
The next in-app run on your iPhone/iPad picks it up. To roll back, revert the commit and push, or restore the `.bak` file.

## Mock trading test widget (for testers)
`MockTrade.js` lets someone try the pick-a-symbol / Buy / Sell flow without touching Zerodha. It is a **simulation only**: it makes no network requests, asks for no API key or login, and is not connected to Kite or any trading code. Prices are made-up numbers, and everything it records stays in one file on the device (`mocktrade-state.json`).

**Install (one file, no other scripts needed)**
1. On the iPhone/iPad, open `https://raw.githubusercontent.com/ShreyJariwala/scriptable-widgets/main/MockTrade.js` in Safari.
2. Select all, copy, then in Scriptable tap **+**, paste, and name it `MockTrade`. (Or Share -> Save to Files -> iCloud Drive/Scriptable.)
3. Add a Scriptable widget (small, medium or large), edit it, choose `MockTrade`.

**On the widget** (buttons need iOS/iPadOS 17+)
- `◀ ▶` change the symbol, `− +` change the quantity (medium and large).
- **BUY / SELL** arms an order; **Confirm** sends the mock order, **Cancel** disarms it. Changing the symbol or quantity also disarms it, so one tap can never place an order.
- The last result shows at the bottom (`✓ BUY 10 RELIANCE @ 2,451.20 COMPLETE`, or `✕ ...` for a failure).

**In the app** (tap the widget outside a button, or run `MockTrade` in Scriptable)
- New order with quantity, optional limit price (blank = MARKET) and product (CNC/MIS/NRML); it shows the simulated `POST /orders/regular` request and a Kite-style response.
- Order book, positions with P&L, and cancelling open LIMIT orders. A resting LIMIT order fills the next time the script runs and the simulated price crosses it.
- **Simulate failure on the next order**: reject (insufficient funds), 403 session expired, 429 rate limit, or a timeout where the order was or was not placed. Use these to check the tester's error handling.
- **Reset mock data** clears everything.

Testers who install only this file do not get auto-updates; to get them, run `Bootstrap.js` instead (it installs everything in `manifest.json`).

## Notes
- You are running whatever is on `main` of this repo, so keep the repo's access limited to you.
- Put API tokens in Keychain (`Keychain.set("name", "token")`) and enter `name` in the tokenKey field; never commit tokens.
- Privacy mask hides values until you tap Show (iOS/iPadOS 17+) and re-masks after `revealMinutes`. Scriptable has no Face ID/biometric API, so this is not authentication.
- Tested with a Node syntax check and mock renders and updater runs. Not yet run on a real device.
