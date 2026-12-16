# Notes on SPEC.md from the independent implementation

Implementation: `verify/independent.js`. Checks: `verify/independent.examples.js` (the four section 7 examples plus 13 invented, hand-checked mini backtests; all pass).

## (a) Ambiguities, gaps, inconsistencies, and the reading I chose

1. **`baseline` appears twice.** Section 6 `planOrders({ baseline, shares, ocr, atr, prevClose }, cfg)` takes `baseline` in the state, and section 2 has `cfg.baseline`. I use `state.baseline` when present, else `cfg.baseline`. `runBacktest` always passes `cfg.baseline`.

2. **`planOrders` return shape when `N <= 0` and when `buyLimit <= 0`.** Step 2 says "if `N <= 0` place no orders"; step 7 says "only if `buyLimit > 0`". Return shape is not stated. For `N <= 0` I return `E`, `buyLimit`, `sellLimit` as `null`, both quantities 0, and still compute `atrPct`, `T`, `H`, `buyFactor`. For `buyLimit <= 0` I return the non-positive `buyLimit` as computed and `buyQty: 0`.

3. **"proceeds = qty * paidPrice" (4.3) is written for a sell.** I read it as the received price `base * (1 - slip)`, i.e. the `price` of the sell fill. Identical at 0 bps, so the worked examples cannot tell the readings apart.

4. **`incomeSplit(H, proceeds, cfg)` versus `incomeMode`.** The contract says "// banked mode". I always evaluate the banked formula and ignore `cfg.incomeMode` inside `incomeSplit`; `runBacktest` simply does not call it in `reinvested` mode. I do not clamp `H` to 1 inside `incomeSplit`; the engine passes `Hf = min(1, OCR/baseline)`.

5. **eps in the floor versus "cash never negative" (5.3 versus 5.4).** `floor(x + eps)` can round up to a count that costs up to about `eps * price` more than the cash (e.g. cash 209.99999999999997, price 42). Section 5.4 says "the order is clipped, not the account" but gives no tolerance. I clip a buy to `floor(cash/price + eps)` (whole) or `cash/price` (fractional), the same eps tolerance as the floor, and then clamp a negative float residue of cash to exactly 0. A strict `cost <= cash` check would drop a whole share on pure float noise, which is what eps exists to prevent. Same treatment for the bar-0 purchase. Sells are clipped strictly to `N` (in `planOrders` and at fill time).

6. **Cap-then-round order and the day's `whole` flag.** Step 7/8 say cap, then round; because of eps the rounded value can slightly exceed the cap (see 5). The `whole` flag is computed once from `N` before the open (step 6) and reused for the cash clip at fill time, not recomputed after an earlier fill changes `N`.

7. **Bar 0 corner cases.** If `baseline > capital` the spec is silent; I clip to what `capital` buys. If the rounded quantity is 0 (e.g. `rounding='whole'` with price above `baseline`), I still emit the `'init'` fill with `qty 0` (step 9 "not placed" is stated for limit orders); `N = 0` means no orders ever follow.

8. **A touched limit with no placed order.** 4.2 says order only matters "when both limits fill the same bar". I count a side as filling only if its order was placed (quantity > 0) and touched, so a touched limit with rounded quantity 0 does not trigger the `nearest` comparison.

9. **Short or empty input; invalid config.** Not covered. `bars.length <= w` means hold only (still one `days` entry per bar); empty `bars` returns `{ days: [], fills: [] }`. I throw on an unknown enum value or an `atrWindow` that is not an integer >= 1. `buyFactorMode: 'ratio'` with `healthFloor <= 0` (division by zero) is treated as `buyFactor = 1`.

10. **Worked examples 2 and 3.** Example 2 gives N = 209 but no OCR; I used `10000 - 9*42 = 9622` (it does not affect E or sellLimit). Example 3's "budget 228.57" I read as `T * buyFactor` (400 * 0.5714).

Everything else (ATR indexing and "orders start at bar `w+1`", TR from `i = 1`, `limit` recorded as the order's limit even when the fill is at the open gap, the `nearest` tie to the buy, income from health at the moment of the sell fill, equity definitions, one `days` entry per bar) was unambiguous.

## (b) Things that look wrong or surprising

1. **Defaults make `whole`/`hybrid` rounding nearly inert.** With `baseline 50`, `M 0.5`, ATR% of, say, 8%, `T = 50 * 0.08 * 0.5 = $2` per order, so with `rounding='whole'` `floor(T/limit)` is 0 for any limit above $2 and no order is ever placed. `hybrid` only turns whole at `N >= 30`, i.e. `E = 50/N` below about $1.67, so under the defaults it is fractional unless the split-adjusted series is that cheap, and then the regime would flip mid-history as `N` crosses 30. `wholeThreshold = 30` only makes sense with a baseline in the thousands, as in the section 7 examples.

2. **Slippage pushes limit fills past the limit (4.1).** A buy at limit L pays `L * (1 + slip)` and a sell at L receives `L * (1 - slip)`. A real limit order cannot fill worse than its limit; this is market-order style slippage applied to limit fills, which overstates cost for fills at the limit price (it is a fair model only for fills at the open). The step-7 cash cap (`buyLimit * (1 + slip)`) is consistent with it.

3. **Income threshold has no eps.** `Hf < incomeMinHealth` (4.3) is the one comparison with a discontinuity (0 to 25%) that has no tolerance, unlike the floors. A float result such as 0.49999999999999994 instead of 0.5 flips the whole income. The spec acknowledges the jump but not the float edge.

4. **Health and income feed back in an asymmetric way.** Only `buyFactor` scales with health; the sell size `T/sellLimit` does not. Income is withheld from OCR only when `Hf >= 0.5`, and the idle cash above `baseline` is invisible (`H = min(1, ...)`), banked income never funds buys. So `equity` (which includes `banked`) mixes spendable and non-spendable money; `equityExBanked` is the one comparable to a strategy that reinvests.

5. **Sells at the open every day when price is far above `E`.** `E = baseline/N` is a reference price, not the market. If the market sits above `E + sellAtr*ATR`, the sell limit is below the open and fills at the open each day, always for the same dollar size `T`, until `N` shrinks enough that `E` catches up; the buy limit is then far below the market and never fills. That looks like the intended reversion mechanism, but the same-size daily sell into a long trend is worth a deliberate look.

6. **Price-only on adjusted data.** "prices are used as given" on a split-adjusted basis. Back-adjusted prices are not prices anyone could have traded, so whole-share counts and the `wholeThreshold` regime depend on the adjustment rather than on real history.
