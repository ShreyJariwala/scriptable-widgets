# Scriptable widget builder

Widget scripts for Scriptable (iPhone + iPad) that update themselves from this repo.

| File | What it does |
|---|---|
| `Bootstrap.js` | One-time installer. Paste it into Scriptable on a new device and run it once. |
| `Updater.js` | Pulls the latest scripts from this repo into the Scriptable folder. Written by Bootstrap, not by itself. |
| `WidgetKit.js` | Library: 5 templates (clock, live JSON value, stats list, checklist, progress), 5 themes, one layout for small/medium/large, iPad extraLarge and Lock Screen widgets. Caches API data for offline use. |
| `WidgetBuilder.js` | Run in Scriptable: pick template -> fill fields -> preview any size -> save a ready-to-use widget script. |
| `MockTrade.js` | Small launcher for the **mock trading** test widget. It runs the app file `MockTrade_<channel>.js` that the updater installs. Written by Bootstrap. |
| `MockTrade_app.js` | The mock trading app itself (see below). Installed on the phone as `MockTrade_stable.js`. No network, no API key. |
| `Journal.js`, `journal/` | Optional trading-journal sync to your own Google Sheet (setup in `journal/SETUP.md`). Installed as `Journal_stable.js`. Mock trades only. |
| `manifest.json` | Lists what the updater installs: `files` (copied as they are) and `apps` (installed per channel as `<Name>_<channel>.js`). **Add new scripts here or they won't sync.** |
| `design/` | Architecture notes and the on-device probe script. Not installed on devices. |
| `docs/` | Scriptable documentation as Markdown, copied from https://scriptable.app/docs/ for reference. Not installed on devices. |

## First install on a device
1. In Scriptable, create a script named `Bootstrap`, paste the contents of `Bootstrap.js`, and run it. It installs the launcher, the updater and every file in `manifest.json`.
2. Add a Scriptable widget and pick `MockTrade`, or run `WidgetBuilder`, design a widget, and save it. Add a Scriptable widget and pick the saved script.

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
`MockTrade.js` lets someone try the futures order flow without touching Zerodha: pick an underlying (NSE or MCX), pick a contract month, then Buy / Sell. Choose RELIANCE and the next three monthly contracts are listed automatically (e.g. DEC, JAN, FEB), named the way Kite names them (`RELIANCE26DECFUT`, exchange `NFO` in the API). It is a **simulation only**: it makes no network requests of its own, asks for no API key or login, and is not connected to Kite or any trading code. (The only network use is the optional GitHub update check described below, and only if `Updater.js` is installed.) Prices are made-up numbers, and everything it records stays in one file on the device (`mocktrade-state.json`).

**Install**
1. Run `Bootstrap` (see First install). It writes `MockTrade` (the launcher), `Updater` and the app file.
2. Add a Scriptable widget (small, medium or large), edit it, choose `MockTrade`.
The launcher never contains app logic: every update replaces only the app file, and if a new app file fails to load, the previous copy runs and the widget says so.

**On the widget** (controls need iOS/iPadOS 17+; the look follows iOS system colours and switches between light and dark mode)
- **Three screens**, switched by the control at the top: **Positions** (home), **Watchlist** and **Trade**. Medium and small show icons (list, star, arrows); large shows words. The screen you leave it on is remembered.
- Small and medium: a `DEC | JAN | FEB` segmented control picks the contract. Large and extra-large: the three contracts are a grouped list showing each one's expiry and price (`December 2026   29 DEC · 16d   ₹2,484.20`), with a checkmark on the selected one. Tap a row to select it.
- **Search field (Trade).** Instead of arrows, the ticket has a search field showing the selected symbol (`🔍 RELIANCE NSE`). A widget cannot show a keyboard, so tapping the field opens Scriptable, which asks what to search (both NSE and MCX, e.g. `gold`, `rel`), then selects it for the ticket. Return to the Home Screen; the widget refreshes within a minute.
- **Watchlist.** Front-month price and change for each watched symbol (large 5 rows, medium and small 3, then `+N more`). Tap a row to open the ticket on that symbol. Add or remove symbols with the star beside the price on the ticket, or with **Edit** (large) / **Watchlist…** in the app menu, which opens an editor with search. It starts with NIFTY, RELIANCE and GOLDM. Prices are the same illustrative simulation as everywhere else.
- **Chart before you buy.** The Trade screen shows a **simulated** 30-day daily chart of the selected contract (there is no market data in this app; it is the same price model sampled back in time, so the last candle ends on the ticket price). Small and medium show a sparkline; large shows a tall candle chart (about 100pt) with volume and a last-price tag; the month rows are compact (`DEC 2026`) and lots, Buy and Sell share one slim row so the chart gets the room. It shortens while the Close-all row shows, and then tags your average price. In the app ticket, the **Chart** button opens the full chart with volume, 5- and 20-day averages, the last-price tag and, if you hold the contract, your average price; then the form comes back. It tests layout and flow, not the market.
- The stepper `− 2 lots · 1,000 +` changes the number of lots and shows the units.
- **Buy / Sell** arms an order and turns into **Cancel / Confirm Buy** (or Sell); only Confirm sends the mock order. Changing the symbol, contract or lots also disarms it, so one tap can never place an order.
- Large widgets also show **Close all (N)** and the total P&L whenever mock positions are open. It needs a second tap (**Confirm close N**) and closes each position with an opposite MARKET order. If one fails (for example a simulated 403) the rest still close and the result says `⚠ Closed 1 of 2 · ...`; tap again to retry. Resting LIMIT orders are not touched.
- **Update** (large footer, medium top right) does what `Bootstrap` does: it force-downloads every script in `manifest.json` from GitHub and reports the result in the status line (`↻ Updated 2 scripts`, `↻ Already up to date`, or `✕ Update failed: ...`). Bootstrap itself shows an alert, which a widget cannot, so the button calls the same `Updater.js`. It needs `Updater.js` installed; if it is missing the widget says to run Bootstrap once. New code applies on the next refresh.
- **Positions is the home view.** The widget opens on it. The view you leave it on is remembered. Ticket controls (Buy, Sell, Confirm, lots, months, symbol) are ignored unless the ticket is showing, so a tap on a stale widget image can never place an order. The positions view shows: open P&L, realised P&L and count, then one row per open position (`Long 500 · NRML · avg 2,484.20`, LTP and P&L; green or red). The large widget shows 4 rows, medium 3, small 2, with `+N more` when there are more (the full list is under Positions in the app). The large view also has **Close all**. **Trade** takes you back to the order ticket.
- **Journal** sends your mock orders and positions to your own Google Sheet through an Apps Script web app you deploy (`journal/SETUP.md`). Its address and token are kept in the phone's Keychain, never in this repo. Without that setup it shows `ⓘ Journal is not set up` and nothing is sent.
- The version (`v1.11.0 · 86f8e91`: script version and the last synced commit) is shown bottom right in light grey.
- The status line shows the last result: green for success, red for an error, orange for a warning or unknown outcome.
- The contract list rolls forward by itself as contracts expire.

**In the app** (tap the widget outside a button, or run `MockTrade` in Scriptable)
- New order: segment -> underlying (with search, e.g. type `rel`) -> contract month -> quantity in units, optional limit price (blank = MARKET) and product (MIS/NRML). It shows the simulated `POST /orders/regular` request with the contract value, and a Kite-style response.
- Checks like the real API: quantity must be a multiple of the lot size, price a multiple of the tick, product MIS or NRML (CNC is rejected for futures).
- **Contracts & expiries** lists every instrument's next three contracts with their expiry dates.
- Order book, positions with P&L, and cancelling open LIMIT orders. A resting LIMIT order fills the next time the script runs and the simulated price crosses it.
- **Simulate failure on the next order**: reject (insufficient funds), 403 session expired, 429 rate limit, or a timeout where the order was or was not placed. Use these to check the tester's error handling.
- **Reset mock data** clears everything.

**What is real and what is made up.** Contract naming, NSE's last-Tuesday expiry rule, the RELIANCE lot (500) and the MCX lot sizes for GOLDM, CRUDEOIL, CRUDEOILM, NATURALGAS and COPPER were cross-checked against public sources. Other NSE lot sizes, the gold-mini and natural-gas expiry days (sources disagreed), all prices, and the cost-of-carry pricing between months are illustrative. Real values come from Kite's instrument master, and exchange holidays are not modelled.

**Updates.** If `Updater.js` is installed (run `Bootstrap.js`, which installs everything in `manifest.json`), `MockTrade` checks GitHub itself: every time you run it in the Scriptable app, and at most every 6 hours when the widget refreshes. A new version is used from the next run, and the old one is kept as `MockTrade.js.bak`. Testers who install only `MockTrade.js` get no updates and make no network requests at all.

## Notes
- You are running whatever is on `main` of this repo, so keep the repo's access limited to you.
- Put API tokens in Keychain (`Keychain.set("name", "token")`) and enter `name` in the tokenKey field; never commit tokens.
- Privacy mask hides values until you tap Show (iOS/iPadOS 17+) and re-masks after `revealMinutes`. Scriptable has no Face ID/biometric API, so this is not authentication.
- Tested with a Node syntax check and mock renders and updater runs. Not yet run on a real device.
