# CorePlan: run the strategy for real, from your iPhone and from the cloud

**What it does.** Every evening after the US close it downloads the daily prices, replays the strategy from your start
date with the same engine as the backtest, and tells you the two limit orders to place for the next session:

```
SOXL core plan, as of the close of 2026-12-14 ($30.710)

Tomorrow, place two day limit orders:
  BUY  0.0949 sh, limit $31.708 (about $3.01) fills at the open: the price is already at or below it
  SELL 0.1105 sh, limit $47.990 (about $5.30)
  If the sell fills, keep all of it in the account (the cash reserve is only 20% full (income needs 50%)).
  Anchor $44.734, ATR $6.513 (21.2% of price), reserve health 20%.

Account: 1.1177 sh ($34.33) + cash $9.93 = $44.26; income taken out $0.00; total $44.26.
Since 2026-10-01: -55.7% ($100.00 became $44.26). Worst fall -58.1%. Last session -7.09%.
Buy and hold over the same days: -79.3% ($20.67), worst fall -81.4%. The plan is +114.1% against holding.
```

**What it does not do.** It never places an order. It has no broker connection and asks for no login or key. You place
the two orders yourself. Placing them automatically through a broker's API is a separate step, with its own risks;
`design/ARCHITECTURE.md` (repo root) says what has to be in place before any real-broker code.

**Read this first.** The backtest this is built on trailed buy-and-hold on every fund tested
(`results/fund-comparison/report.md`). The point of running it live is to learn how it behaves with real prices, small
money and real fills, not because the data says it will beat holding.

## How it stays honest: a paper account that mirrors yours

The plan comes from a *paper account*: the engine replays the strategy from your `startDate` on real bars, assuming a
limit order that is touched gets filled (the backtest's rule). The paper account matches your broker only while your
real fills match that assumption. Where they differ (a limit touched but not filled, a different price, a different
rounding), the two drift apart. When that happens, trust your broker's real balances, and reset the paper account by
choosing a new start date on the day your real position equals the paper one (or ask for the "sync to my real
position" feature, which is the next step and is not built yet). Each evening the plan says what the paper account
bought or sold last session so you can compare.

Other things to know:

- **Warm-up.** Like the backtest, no limit orders are placed for the first 14 sessions after the start date (the ATR
  needs history). The first action is only the opening purchase.
- **Opening purchase.** On the start date the paper account buys the baseline at that day's open. Set `startDate` to
  the day you actually buy.
- **Prices** come from Yahoo's unofficial chart service. They are price-only (no dividends), can be late or wrong, and
  Yahoo can change or block the service without notice. The script skips impossible bars and says so.
- **Splits.** Yahoo adjusts old prices. If a split happened in the last 10 sessions the report warns you to check your
  share count at the broker.
- **Whole shares.** If your broker has no fractional shares, choose that in settings. On a small account most orders then
  round to zero shares and the machine barely trades; the report says so instead of showing a blank.
- **No fees, no taxes, cash earns 0%.** Same as the backtest.
- **Small accounts.** An independent validation (`validation/`) found that on a $100 account the strategy's trades average about $1.45, so a fixed cost of 5 cents per fill alone removes about a fifth of the card's modelled final value, and that the plan assumes limit orders in fractional shares, which many brokers do not accept. Check both with your broker before relying on the plan; with whole shares only the strategy behaves very differently (see the *Whole shares* note).

## 1. iPhone (Scriptable)

You can install it two ways.

**A. Installer (after this branch is merged to `main`).** In Scriptable create a script named `CorePlanInstall`, paste
`live/scriptable/CorePlanInstall.js`, run it. It downloads `CorePlan.js` from this repo, checks it is valid and saves it.
Run it again whenever you want a newer version. Nothing updates by itself; your settings are never touched. (To try it
before merging, change `REF` at the top of the installer to this branch's name.) It is deliberately *not* in
`manifest.json`: the Updater would otherwise deliver it to every phone that follows `main`, and a script that informs
money decisions should only change when you choose.

**B. Paste.** Create a script named `CorePlan` and paste the whole of `live/dist/CorePlan.js`.

Then:

1. Open `CorePlan` in Scriptable. First run asks for the symbol, start date, total money, how much starts in shares,
   which version of the strategy (the card, or a compounding version) and whether your broker sells fractions. Change
   them later under **Settings**.
2. Add a Scriptable widget (small, medium, large or Lock Screen) and choose `CorePlan`. It shows **how the plan is
   performing** and tomorrow's two orders. If Yahoo is unreachable it shows the last good result marked OLD.
   - **Small:** total value, return since the start, and how far ahead of or behind simply holding it is.
   - **Medium:** the same plus the worst fall, and a chart of the plan against buy and hold.
   - **Large:** all of that with a bigger chart, the yearly rate once there is a year of history, the last session, income
     taken out, recent fills and warnings.
   - **Lock Screen:** one line of return against hold, and the two orders.
   Direction is shown with a symbol and a sign (▲ +12.3%, ▼ -5.2%), not by colour alone. Performance counts income already
   taken out of the account, so the plan and buy and hold are compared on the same money. The chart has a log scale, so equal
   distances are equal percentage moves; the hairline is your starting money. Tap the widget for the same numbers in
   the app, with the chart and the full list.
3. **Daily notification without any server:** Shortcuts > Automation > + > Time of Day > pick a time after the US close
   (in India that is the early hours of the morning; the US close is 4pm New York) > Daily > Run Script > `CorePlan`,
   with the input text `notify`. Turn off "Ask Before Running". You get one notification per new session; weekends and
   holidays post nothing. Your phone has to be on and the automation has to be allowed to run; iOS decides the exact moment.

The only network traffic is the price download (symbol and dates, nothing about you or your money). Settings and the last
result live in `coreplan-settings.json` and `coreplan-cache.json` in the Scriptable folder on the phone.

## 2. Running online, free: pick one

| | Google Apps Script | GitHub Actions |
|---|---|---|
| Delivers | Email to you | Push notification through the free ntfy app |
| Runs at | A fixed New York time (the schedule knows about daylight saving) | A fixed UTC time (22:17, which is after the close all year), sometimes minutes late |
| Setup | Paste two files, add one property, run `setup()` | Copy one workflow file, add two secrets, install the ntfy app |
| Keeps running | Yes | Scheduled workflows are switched off after 60 days with no activity in the repo |
| Privacy | Your settings stay in your Google account | Secrets are encrypted; in a public repo keep the log quiet (the template does) |
| Recommendation | **Start here** | Fine if you want push notifications and already live in GitHub |

Both run the same code as the phone, so all three always give the same plan.

### Google Apps Script

1. script.google.com > New project. Add a file `CoreLive` and paste `live/dist/CoreLive.gs`. Paste `live/apps-script/Code.gs`
   into the `Code` file.
2. Project Settings > Script properties > add `SETTINGS` =
   `{"symbol":"SOXL","startDate":"2026-12-17","config":{"capital":100,"baseline":50}}`
   (optionally `EMAIL_TO`; the default is your own Google account).
3. Run `previewNow` once and approve the permissions (it talks to Yahoo and can send email as you). It logs the plan.
4. Run `setup`. It creates a daily trigger around 5:30pm New York time and sends a first email.

It emails once per new session. Re-run `setup` after changing settings if you want a fresh email.

### GitHub Actions

1. Copy `live/github-actions/core-plan.yml` to `.github/workflows/core-plan.yml` (GitHub web: Add file > Create new file).
2. Settings > Secrets and variables > Actions > add `CORE_PLAN_SETTINGS` (the same JSON) and `NTFY_TOPIC` (a long random
   name, for example the output of `openssl rand -hex 12`; anyone who knows the topic can read your plan, so treat it as a
   password). Install the ntfy app and subscribe to that topic.
3. Actions tab > Core plan > Run workflow to test. Scheduled runs only run from the default branch.

Run the same thing on your own computer any time: `node live/cli.js --symbol SOXL --start 2026-12-17 --set capital=100`.

## Settings

```json
{ "symbol": "SOXL", "startDate": "2026-12-17",
  "config": { "capital": 100, "baseline": 50, "baselineMode": "fixed", "incomeMode": "banked", "incomeWhen": "always", "rounding": "hybrid" } }
```

`config` accepts any option in `SPEC.md` (unknown ones are refused). The ones you will touch:

| Option | Meaning |
|---|---|
| `capital`, `baseline` | Total money, and how much starts in shares. Use your real amounts. |
| `baselineMode` | `fixed`: the card (a fixed dollar target, which is why it grows in a straight line). `scaled`: the target is a fixed share of the account, so gains compound. |
| `incomeMode` | `banked`: part of each sale leaves the account as income. `reinvested`: everything stays. |
| `incomeWhen` | `always` (the card) or `nearHigh` (income only while the account is within 5% of its best). |
| `rounding` | `hybrid` (fractions under 30 real shares, then whole), `fractional`, or `whole`. |

## What was checked, and what was not

Checked (`test/live.test.js`, 19 tests, plus the existing engine suites):

- Tomorrow's plan equals what the backtest does the next day (limits, baseline, sizes), for every synthetic series and five
  option sets (about 3,450 plan-days), and on sampled days of the real SOXL history. Deliberately breaking the planner makes
  these fail.
- The performance numbers (return, worst fall, the comparison with holding, last session, yearly rate) equal the engine's
  and the repo's own `metrics.js`, and the chart's points always stay inside the picture.
- Yahoo parsing: nulls, repeated dates, impossible bars, an unfinished session, wrong shapes and wrong types, splits.
- The bundled files in `live/dist/` are current, need no `require`, give the same answers as the source, and pass the
  same syntax check the repo's Updater uses.
- The phone app, the Apps Script and the CLI behave correctly against mocks of Scriptable, Apps Script and ntfy.
- End to end on live Yahoo data from SOXL's first day: the pipeline ends within 0.4% of the backtest ($573.56 versus
  $571.21 to the same date). The gap is three days in 2017 where Yahoo and the Nasdaq file disagree; run through the
  engine, the same Yahoo bars give exactly the live answer.

**Not checked:** none of this has run on a real iPhone, in a real Apps Script project, or in a real GitHub Actions run;
the mocks follow the documented APIs but a device can differ (widget layout in particular). Expect to fix small things
the first time. Yahoo from GitHub's servers may be rate limited more than from a phone (the CLI retries; Apps Script too).

## Files

```
live/core.js                 parsing, validation, the report and its wording (no I/O)
live/build.js                bundles the engine + core into live/dist/ (node live/build.js; the tests fail if dist is stale)
live/dist/CoreLive.js|.gs    the standalone core (Node, Apps Script)
live/dist/CorePlan.js        the one script to put in Scriptable
live/scriptable/             CorePlan_app.js (the app, source) and CorePlanInstall.js (installer)
live/apps-script/Code.gs     daily email
live/github-actions/         workflow template
live/cli.js                  command line, and what the Actions job runs
```
