"""Daily CPT execution and bookkeeping, with prices in session-native share units."""
from dataclasses import dataclass
from math import ceil, floor, isclose

import numpy as np
import pandas as pd

CAPITAL = 20_000.0
BASELINE = 10_000.0
EPS = 1e-8


@dataclass(frozen=True)
class Scenario:
    name: str
    strategy: str
    start: str = "2016-12-16"
    multiplier: float = 0.50
    priority: str = "buy"
    commission_bps: float = 0.0
    slippage_bps: float = 0.0
    compounding_months: int = 0
    group: str = "primary"


def wilder_atr(data, length=14):
    """Seed with the mean of the first 14 true ranges; use Wilder smoothing."""
    previous = data.close.shift()
    ranges = pd.concat([data.high - data.low, (data.high - previous).abs(),
                        (data.low - previous).abs()], axis=1).max(axis=1)
    result = pd.Series(np.nan, index=data.index)
    if len(data) >= length:
        result.iloc[length - 1] = atr = ranges.iloc[:length].mean()
        for i in range(length, len(data)):
            atr += (ranges.iloc[i] - atr) / length
            result.iloc[i] = atr
    return result


def prepare_bars(data, calendar):
    """Calculate lagged indicators on split-normalized prices, then convert units."""
    bars = data.copy()
    bars["prior_atr"] = wilder_atr(data).shift() * data.future_split_factor
    bars["prior_close"] = data.close.shift() * data.future_split_factor
    bars["atr_fraction"] = bars.prior_atr / bars.prior_close
    for column in ("open", "high", "low", "close", "distribution"):
        bars[column] *= data.future_split_factor
    next_dates = pd.DatetimeIndex([calendar.next_session(d) for d in bars.index])
    bars["month_end"] = bars.index.month != next_dates.month
    return bars


def fill_for(side, limit, bar):
    if limit <= 0:
        return None
    favorable = bar.open <= limit if side == "buy" else bar.open >= limit
    if favorable:
        return 0, bar.open
    touched = bar.low <= limit if side == "buy" else bar.high >= limit
    return (1, limit) if touched else None


def constrained_quantity(quantity, cap, fractional):
    quantity = max(0.0, min(quantity, cap))
    return quantity if fractional else floor(quantity)


def simulate(bars, scenario, cadences=None, *, increase_allowed=None, baseline_cash_fraction=1.0,
             exposure_cap=None, cap_after_baseline_rises=False, preopen_cap=False,
             excess_cash_fraction=None, pause_buys_below_trend=False):
    """Run one scenario and return daily and transaction records."""
    if (scenario.strategy not in {"withdraw", "retain", "compound", "hold"}
            or scenario.priority not in {"buy", "sell"}
            or scenario.compounding_months not in {0, 1, 3, 12}
            or not 0 < baseline_cash_fraction <= 1
            or (exposure_cap is not None
                and (not 0 < exposure_cap < 1 or scenario.strategy not in {"retain", "compound"}))
            or (cap_after_baseline_rises and (exposure_cap is None or scenario.strategy != "compound"))
            or (preopen_cap and exposure_cap is None)
            or (excess_cash_fraction is not None and not 0 < excess_cash_fraction <= 1)
            or (pause_buys_below_trend and (increase_allowed is None or not cap_after_baseline_rises))
            or not 0 <= scenario.multiplier < float("inf")
            or not 0 <= scenario.commission_bps + scenario.slippage_bps < 10_000
            or min(scenario.commission_bps, scenario.slippage_bps) < 0):
        raise ValueError(f"Invalid scenario {scenario}")
    selected = bars.loc[scenario.start:]
    if selected.empty or not np.isfinite(selected.iloc[0].prior_atr):
        raise ValueError(f"{scenario.name} has no entry or insufficient ATR warmup")
    if cadences is not None:
        if scenario.strategy != "compound" or not cadences.index.equals(selected.index):
            raise ValueError("Adaptive cadences require one decision per compounding session")
        if not cadences.isin([0, 1, 3, 12]).all():
            raise ValueError("Invalid adaptive compounding cadence")
        session_cadences = cadences.tolist()
    else:
        session_cadences = [scenario.compounding_months] * len(selected)
    if increase_allowed is not None:
        if not increase_allowed.index.equals(selected.index) or not increase_allowed.isin([True, False]).all():
            raise ValueError("Baseline gate requires one boolean per simulated session")
        permitted_increases = increase_allowed.tolist()
    else:
        permitted_increases = [True] * len(selected)
    cash, shares, basis = CAPITAL, 0.0, 0.0
    withdrawals = realized = distributions = costs = 0.0
    hold = scenario.strategy == "hold"
    baseline = None if hold else BASELINE
    pending_baseline = baseline
    history, ledger = [], []
    fee_rate = scenario.commission_bps / 10_000
    slip_rate = scenario.slippage_bps / 10_000
    cost_rate = fee_rate + slip_rate
    open_weights = []

    def trade(side, quantity, price, kind, limit=None, health=None, phase=None):
        nonlocal cash, shares, basis, withdrawals, realized, costs
        gross = quantity * price
        fee, slippage = gross * fee_rate, gross * slip_rate
        cost = fee + slippage
        withdrawn = gain = 0.0
        cash_before, shares_before, basis_before = cash, shares, basis
        if side == "buy":
            cash -= gross + cost
            shares += quantity
            basis += gross + cost
        else:
            released = basis * quantity / shares
            net = gross - cost
            gain = net - released
            if scenario.strategy == "withdraw" and health >= 0.50:
                withdrawn = net * 0.50 * health
            cash += net - withdrawn
            shares -= quantity
            basis -= released
        if -EPS <= cash < 0.0:
            cash = 0.0
        costs += cost
        realized += gain
        withdrawals += withdrawn
        ledger.append({
            "scenario": scenario.name, "date": bar.Index,
            "event": kind, "side": side, "phase": phase,
            "quantity": quantity, "price": price, "limit": limit,
            "gross": gross, "commission": fee, "slippage": slippage,
            "realized_profit": gain, "withdrawal": withdrawn,
            "pre_sale_health": health, "baseline": baseline,
            "cash_before": cash_before, "cash_after": cash,
            "shares_before": shares_before, "shares_after": shares,
            "basis_before": basis_before, "basis_after": basis,
        })

    def corporate_action(kind, cash_before, shares_before, amount=0.0, ratio=None):
        ledger.append({
            "scenario": scenario.name, "date": bar.Index,
            "event": kind, "phase": "before_open" if ratio else "close",
            "distribution_cash": amount, "split_ratio": ratio, "baseline": baseline,
            "cash_before": cash_before, "cash_after": cash,
            "shares_before": shares_before, "shares_after": shares,
            "basis_before": basis, "basis_after": basis,
        })

    for i, bar in enumerate(selected.itertuples()):
        cadence = session_cadences[i]
        baseline = BASELINE if cadences is not None and not cadence else pending_baseline
        active_cap = exposure_cap if not cap_after_baseline_rises or pending_baseline > BASELINE else None
        if shares and bar.split_ratio != 1:
            shares_before = shares
            shares *= bar.split_ratio
            corporate_action("split", cash, shares_before, ratio=bar.split_ratio)
        entitled = shares
        buy_limit = sell_limit = buy_quantity = sell_quantity = health = target = None
        both_eligible = both_filled = False
        if i == 0:
            allocation = CAPITAL if hold else BASELINE
            if active_cap is not None:
                allocation = min(allocation, CAPITAL * active_cap)
            trade("buy", allocation / (bar.open * (1 + fee_rate + slip_rate)),
                  bar.open, "entry", phase="open")
            if exposure_cap is not None:
                open_weights.append(shares * bar.open / (cash + shares * bar.open)
                                    if active_cap is not None else np.nan)
        elif not hold:
            fractional = shares < 30
            equilibrium = baseline / shares
            buy_limit = equilibrium - 2 * bar.prior_atr
            sell_limit = equilibrium + 0.5 * bar.prior_atr
            target = baseline * bar.atr_fraction * scenario.multiplier
            health = min(1.0, cash / baseline)
            budget = min(cash, target * min(1.0, health / 0.35))
            buy_quantity = (constrained_quantity(
                budget / buy_limit, cash / (buy_limit * (1 + fee_rate + slip_rate)),
                fractional) if buy_limit > 0 else 0.0)
            sell_quantity = (constrained_quantity(target / sell_limit, shares - 1, fractional)
                             if sell_limit > 0 else 0.0)
            if active_cap is not None and pause_buys_below_trend and not permitted_increases[i - 1]:
                buy_quantity = 0.0
            trimmed = False
            if active_cap is not None:
                reference = bar.prior_close if preopen_cap else bar.open
                position = shares * reference
                excess = position - active_cap * (cash + position)
                if excess > EPS:
                    required = excess / (reference * (1 - active_cap * cost_rate))
                    quantity = required if fractional else ceil(required)
                    quantity = constrained_quantity(quantity, shares - 1, fractional)
                    if quantity > EPS:
                        trade("sell", quantity, bar.open, "exposure_trim", phase="open")
                        trimmed = True
                if preopen_cap and trimmed:
                    buy_quantity = sell_quantity = 0.0
                elif preopen_cap and buy_quantity > 0:
                    # At a lower fill price the post-buy equity weight can only decrease.
                    position = shares * buy_limit
                    room = active_cap * (cash + position) - position
                    max_buy = room / (buy_limit * (1 + active_cap * cost_rate))
                    buy_quantity = constrained_quantity(buy_quantity, max_buy, fractional)
            if exposure_cap is not None:
                open_weights.append(shares * bar.open / (cash + shares * bar.open)
                                    if active_cap is not None else np.nan)
            candidates = []
            for side, limit, quantity in (("buy", buy_limit, buy_quantity),
                                          ("sell", sell_limit, sell_quantity)):
                fill = fill_for(side, limit, bar) if quantity > EPS and not (trimmed and side == "sell") else None
                if fill:
                    candidates.append((fill[0], side != scenario.priority,
                                       side, fill[1], limit, quantity))
            both_eligible = len(candidates) == 2
            fill_count = 0
            for timing, _, side, price, limit, quantity in sorted(candidates):
                cap = (cash / (price * (1 + fee_rate + slip_rate)) if side == "buy"
                       else shares - 1)
                if side == "buy" and active_cap is not None and not preopen_cap:
                    position = shares * price
                    room = active_cap * (cash + position) - position
                    cap = min(cap, room / (price * (1 + active_cap * cost_rate)))
                quantity = constrained_quantity(quantity, cap, fractional)
                if quantity > EPS:
                    pre_sale_health = min(1.0, cash / baseline) if side == "sell" else None
                    trade(side, quantity, price, "limit", limit, pre_sale_health,
                          "open" if timing == 0 else "intraday")
                    fill_count += 1
            both_filled = fill_count == 2

        dividend = entitled * bar.distribution
        if dividend:
            cash_before = cash
            cash += dividend
            distributions += dividend
            corporate_action("distribution", cash_before, shares, amount=dividend)
            if hold:
                trade("buy", dividend / (bar.close * (1 + fee_rate + slip_rate)),
                      bar.close, "reinvestment", phase="close")
        value = cash + shares * bar.close
        wealth = value + withdrawals
        unrealized = shares * bar.close - basis
        if (cash < -EPS or shares <= 0
                or not isclose(wealth - CAPITAL, realized + unrealized + distributions,
                               rel_tol=1e-9, abs_tol=1e-7)):
            raise ArithmeticError(f"Accounting failure on {bar.Index} in {scenario.name}")
        if cadence and bar.month_end and bar.Index.month % cadence == 0 and permitted_increases[i]:
            cash_target = baseline_cash_fraction * cash
            if excess_cash_fraction is not None:
                cash_target = BASELINE + excess_cash_fraction * max(0, cash - CAPITAL)
            pending_baseline = max(baseline, min(value / 2, cash_target))
        next_cadence = session_cadences[min(i + 1, len(selected) - 1)]
        next_baseline = BASELINE if cadences is not None and not next_cadence else pending_baseline
        history.append({
            "scenario": scenario.name, "date": bar.Index, "close": bar.close,
            "shares": shares, "cash": cash, "position_value": shares * bar.close,
            "equity": value, "withdrawals": withdrawals, "wealth": wealth,
            "cost_basis": basis, "realized_profit": realized, "unrealized_profit": unrealized,
            "distribution": dividend, "cumulative_distributions": distributions,
            "cumulative_costs": costs, "baseline": baseline, "next_baseline": next_baseline,
            "health_before_orders": health, "atr": bar.prior_atr, "previous_close": bar.prior_close,
            "target_trade": target, "buy_limit": buy_limit, "sell_limit": sell_limit,
            "buy_order_quantity": buy_quantity, "sell_order_quantity": sell_quantity,
            "both_orders_eligible": both_eligible, "both_orders_filled": both_filled,
        })
    daily = pd.DataFrame(history)
    if cadences is not None:
        daily["active_cadence_months"] = session_cadences
    if exposure_cap is not None:
        daily["weight_after_open_cap_check"] = open_weights
        daily["exposure_cap_active"] = daily.weight_after_open_cap_check.notna()
    return daily, pd.DataFrame(ledger)
