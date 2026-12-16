# Core-position strategy: executable specification

Source of the rules: the "Complete Core Position Trading System" card, as agreed in the
handoff dated 2026-12-16. This file turns those rules into something two people can implement
independently and get identical numbers. Where the card was silent, the choice made is marked
**[interpretation]**; each one is a place a reviewer should push back.

Price-only model. SOXL distributions are ignored (prices are used as given). No taxes, no
financing, no margin.

## 1. Inputs

`bars`: array of daily bars in **ascending** date order, each
`{ date: 'YYYY-MM-DD', open, high, low, close }`, all finite and > 0, `low <= min(open, close)`,
`high >= max(open, close)`. All prices on one consistent split-adjusted basis. The loader
(`src/data.js`) enforces this; the engine may assume it.

Index `i` is the position in `bars`; `i = 0` is the first bar.

## 2. Configuration (defaults = base case)

| key | default | meaning |
|---|---|---|
| `capital` | 100 | starting account value |
| `baseline` | 50 | B, dollar value of shares to hold; also the OCR target |
| `atrMethod` | `'simple'` | `'simple'` or `'wilder'` |
| `atrWindow` | 14 | ATR window w |
| `M` | 0.5 | trade-size multiplier |
| `buyAtr` | 2 | buy limit = E - buyAtr x ATR |
| `sellAtr` | 0.5 | sell limit = E + sellAtr x ATR |
| `buyFactorMode` | `'ratio'` | `'ratio'`: min(1, H / healthFloor). `'plus25'`: min(1, H + 0.25) |
| `healthFloor` | 0.35 | the 35% in the buy factor |
| `fillOrder` | `'nearest'` | `'nearest'`, `'buyFirst'`, `'sellFirst'` (only matters when both limits fill the same bar) |
| `slippageBps` | 0 | adverse slippage on every fill, in basis points |
| `rounding` | `'hybrid'` | `'hybrid'`, `'fractional'`, `'whole'` |
| `wholeThreshold` | 30 | `hybrid`: whole shares when N >= this, fractional when N < this |
| `incomeMode` | `'banked'` | `'banked'` or `'reinvested'` |
| `incomeMinHealth` | 0.5 | no income when H is below this |
| `incomeMaxShare` | 0.5 | income share of proceeds is at most this |
| `eps` | 1e-9 | tolerance added before every floor (see 5.3) |
| `baselineMode`, `incomeWhen`, `incomeHighTol` | `'fixed'`, `'always'`, 0.05 | opt-in extensions, section 9; defaults are the card |

**Per-bar input `shareScale` (optional, default 1).** The number of split-adjusted shares that make up one
share actually held on that bar's date. Vendor prices are adjusted to today's share basis, so before a split
a real share is `shareScale` adjusted shares (before a 4-for-1 and a 15-for-1, `shareScale = 60`). Prices and
all dollar amounts are unchanged. Only the two share-count rules below use it: the hybrid test compares
`N / shareScale` (real shares) with `wholeThreshold`, and whole-share rounding floors in real shares
(see 5.3). `shareScale` must be positive when present. Without it, all share counts are in the units of the prices.

## 3. Definitions

For `i >= 1`: `TR[i] = max(high[i]-low[i], |high[i]-close[i-1]|, |low[i]-close[i-1]|)`.
`TR[0]` is undefined (no previous close), so the first true range is at `i = 1`.

ATR is available at index `j` (after the close of bar `j`) when `j >= w`:

* `simple`: `ATR[j] = mean(TR[j-w+1 .. j])`
* `wilder`: `ATR[w] = mean(TR[1 .. w])`; for `j > w`: `ATR[j] = (ATR[j-1]*(w-1) + TR[j]) / w`

State: `N` shares, `OCR` cash, `banked` income.
`E = baseline / N`. `H = min(1, OCR / baseline)`.

## 4. Day procedure

**Bar 0.** Market buy at `open[0]`: price `p = open[0] * (1 + slip)` with `slip = slippageBps/1e4`.
`qty = roundQty(baseline / p, rule)` where rule is `hybrid` evaluated on `baseline / p` as if it
were N (fractional when `baseline/p / shareScale[0] < wholeThreshold`). `N = qty`,
`OCR = capital - qty * p`, `banked = 0`. No limit orders on bar 0.
**[interpretation]** the rounding test for the opening purchase uses the share count the purchase would produce.

**Bars 1 .. w.** Hold. Mark to market at the close. (ATR needs `w` true ranges, the first
at `i = 1`, so ATR first exists after bar `w`.)

**Bars `i >= w + 1`.** Before the open, using only data through `close[i-1]`:

1. `A = ATR[i-1]`, `C = close[i-1]`, `atrPct = A / C`.
2. `E = baseline / N` (if `N <= 0` place no orders).
3. `buyLimit = E - buyAtr * A`, `sellLimit = E + sellAtr * A`.
4. `T = baseline * atrPct * M`.
5. `H = min(1, OCR / baseline)`, `bf` per `buyFactorMode` (never above 1, never below 0).
6. `whole` flag for this day, from `N` at this moment: `rounding='whole'` -> true;
   `'fractional'` -> false; `'hybrid'` -> `N / shareScale[i] >= wholeThreshold`.
7. Buy order (only if `buyLimit > 0`):
   `qBuy = T * bf / buyLimit`, then cap by cash: `min(qBuy, OCR / (buyLimit * (1 + slip)))`,
   then round per the day's `whole` flag.
8. Sell order: `qSell = T / sellLimit`, cap at `N`, round per the day's `whole` flag.
   (`sellLimit > 0` always since `E > 0` and `A > 0`.)
9. An order with rounded quantity `<= 0` is not placed.

Order sizes are fixed at this point. Orders live for this bar only.

### 4.1 Fills

* Buy fills if `low[i] <= buyLimit`. Base price: `open[i]` if `open[i] <= buyLimit` (gap
  through), else `buyLimit`. Paid price: `base * (1 + slip)`.
* Sell fills if `high[i] >= sellLimit`. Base price: `open[i]` if `open[i] >= sellLimit`, else
  `sellLimit`. Received price: `base * (1 - slip)`.
* Slippage does not change whether a limit is touched, only the price paid or received.

### 4.2 Both sides fill on the same bar

Order in which the two fills are applied:

* `buyFirst`: buy then sell. `sellFirst`: sell then buy.
* `nearest`: if `open[i] <= buyLimit` the buy goes first (gap-at-open); else if
  `open[i] >= sellLimit` the sell goes first; else compare `open[i] - buyLimit` with
  `sellLimit - open[i]`, the smaller distance goes first, and **ties go to the buy**.

Order sizes are not recomputed between the two fills. Each fill updates `N`, `OCR`, `banked`
(and so `E` and `H`) immediately, which matters for the income test in 4.3 and for the next day.

### 4.3 Income on a sell

At the moment of the sell fill (after any earlier fill that bar, before this sell's proceeds
are added): `Hf = min(1, OCR / baseline)`.

```
incomeShare = Hf < incomeMinHealth ? 0 : min(incomeMaxShare, Hf / 2)
proceeds    = qty * paidPrice
income      = proceeds * incomeShare
```

* `banked`: `banked += income`; `OCR += proceeds - income`.
* `reinvested`: `OCR += proceeds`; `income` recorded as 0.

Note the discontinuity: at `Hf = 0.5` the share jumps from 0 to 25%. That is what the card says.

## 5. Conventions

1. Equity at each close: `N * close[i] + OCR + banked`. `equityExBanked = N * close[i] + OCR`.
2. End-of-day `H = min(1, OCR / baseline)` after all fills.
3. `roundQty(x, whole, scale)`: `whole ? Math.floor(x / scale + eps) * scale : x`, where `scale = shareScale[i]`
   of the bar the order is placed for (1 when absent). Result clamped to `>= 0`. With `scale = 1` this is
   the plain `floor(x + eps)`.
4. Cash never goes negative and `N` never goes negative; if rounding or float error would do
   that, the order is clipped, not the account.

## 6. Output contract (what both implementations must return)

`runBacktest(bars, cfg)` -> `{ days, fills }` (`cfg` may be partial; defaults from section 2):

```
days:  one entry per bar, i = 0..n-1
  { i, date, close, shares, ocr, banked, health, equity, equityExBanked }   // all end-of-day
fills: chronological
  { i, date, side: 'init'|'buy'|'sell', qty, price, limit, income }
  // price = paid/received price including slippage; limit = limit price (null for 'init')
  // income = banked income for a sell fill (0 if none / reinvested), 0 for buys and init
```

Also exported, as pure functions so the worked examples can be checked without bars:

```
planOrders({ baseline, shares, ocr, atr, prevClose }, cfg)
  -> { E, atrPct, T, H, buyFactor, buyLimit, sellLimit, buyQty, sellQty }
  // buyQty / sellQty = quantity after cash cap and rounding (0 if no order); uses steps 1-9 above
incomeSplit(H, proceeds, cfg) -> { income, kept }   // banked mode
```

## 7. Worked examples the engine must reproduce

Exact figures from the card. Display rounding is to cents; compare with a 0.005 tolerance.

| # | State / action | Expected |
|---|---|---|
| 1 | baseline 10,000; N 200; prevClose 50; ATR 4 (8%); M 0.5; OCR 10,000 | E 50; buyLimit 42; sellLimit 52; T 400; buyQty 9; sellQty 7 |
| 2 | after buying 9 at 42: N 209 | E 47.85; sellLimit 49.85 |
| 3 | OCR 2,000 against target 10,000 (H 20%), otherwise as #1 | buyFactor 0.5714; budget 228.57; buyQty 5; sellQty 7; sell income 0 |
| 4 | sell 7 at 52.28, H 100% | proceeds 365.96; income 182.98 (50%) |

## 8. Known simplifications worth challenging

* Orders are static for the bar. A real broker would let you re-quote after the first fill.
* One buy and one sell per bar at most.
* A daily bar cannot say which limit was touched first; section 4.2 is a convention, and the
  grid reruns the other two.
* Limit fills assume you get filled whenever price touches the limit. Real queues do not.
* `ATR%` divides by the previous close, not by `E` or the open.

## 9. Opt-in extensions (not part of the card; defaults reproduce sections 1 to 8 exactly)

Two options let the machine **compound** and choose **when** it harvests. They exist to test the idea that the
card's fixed-dollar baseline is why its result grows only linearly (SPEC section 8 does not list this because the
card never claimed to compound). With both at their defaults nothing below applies.

| Key | Default | Values |
|---|---|---|
| `baselineMode` | `'fixed'` | `'fixed'`: B is `baseline` on every day (the card). `'scaled'`: see 9.1 |
| `incomeWhen` | `'always'` | `'always'`: the card's income rule (4.3). `'nearHigh'`: see 9.2 |
| `incomeHighTol` | 0.05 | used by `nearHigh`; must satisfy `0 <= incomeHighTol < 1` |

### 9.1 `baselineMode = 'scaled'`

The baseline is the same *share of the account* it was at the start: `baselineShare = baseline / capital`.
Define the account value excluding banked income at a close: `V[j] = N * close[j] + OCR` (state at the end of bar `j`).
For every bar `i >= 1` the baseline in force that day is

```
B[i] = baselineShare * V[i-1]        (V[i-1] uses N and OCR as they stood at the end of bar i-1)
B[0] = baseline                       (bar 0's opening purchase is unchanged)
```

Everything in sections 3 and 4 that says `baseline` uses `B[i]` for bar `i`: `E = B[i] / N`, `T = B[i] * atrPct * M`,
`H = min(1, OCR / B[i])` (also the `Hf` of 4.3, evaluated with the same `B[i]`, using OCR at the moment of the fill).
`B[i]` is fixed for the whole day; it is not recomputed after a fill. The end-of-day `health` reported for bar `i`
(convention 5.2) is `min(1, OCR / B[i])`. The output also records `baselineUsed = B[i]` for each day (for bar 0, `baseline`).
`B[i]` can only be non-positive when the account is empty, in which case no orders are placed.

### 9.2 `incomeWhen = 'nearHigh'`

Let `Q[j] = N * close[j] + OCR + banked` (total equity at the close of bar `j`, income included) and
`peak[i-1] = max(Q[0 .. i-1])`. Income is allowed on bar `i` only if `Q[i-1] >= (1 - incomeHighTol) * peak[i-1]`.
On a bar where income is not allowed, every sell fill that bar has `income = 0` and all proceeds go to OCR, exactly as
`incomeMode = 'reinvested'` would treat them. When income is allowed the rule of 4.3 applies unchanged. The test is made
once, before the open, so a bar's two fills (4.2) see the same answer. `incomeMode = 'reinvested'` still means no income ever.
`incomeWhen` has no effect when `incomeMode = 'reinvested'`.

## 10. Planning the next session (`planNext`, used by the live planner in `live/`)

`planNext(bars, run)` takes a finished run on `bars[0..n-1]` and returns what the day procedure (section 4) decides *before the
open of bar `n`*: the baseline `B[n]` (9.1), whether income is allowed (9.2), and the orders of 4.1 and 4.2 from the books at
the close of bar `n-1`. It is the same step the backtest performs for every bar (`prepareDay` in `src/engine.js`), not a
second implementation: a plan computed this way for bar `n` has the same limits and baseline as the fills the backtest later
records on bar `n` (`test/live.test.js`). The share scale used for whole-share rounding is that of the last bar. The result
has `plan = null` during warm-up (fewer than `atrWindow + 1` bars) or when no shares are held.
