"""Scenario definitions and performance statistics for the SOXL study."""
from dataclasses import replace

import numpy as np
import pandas as pd

from engine import CAPITAL, Scenario

PRIMARY = (
    Scenario("Original CPT", "withdraw"),
    Scenario("Fixed-baseline CPT", "retain"),
    Scenario("Monthly CPT-C", "compound", compounding_months=1),
    Scenario("Buy and hold", "hold"),
)
STRESS = (
    ("2018 decline", "2018-01-26", "2018-12-24"),
    ("2018 rebound", "2018-12-24", "2019-12-31"),
    ("2020 COVID crash", "2020-02-19", "2020-03-23"),
    ("2020 rebound", "2020-03-23", "2020-12-31"),
    ("2022 semiconductor crash", "2021-12-31", "2022-10-14"),
    ("2022–2024 rebound", "2022-10-14", "2024-12-31"),
)
ALTERNATE_STARTS = ("2018-01-26", "2020-02-19", "2021-12-31", "2023-01-03")


def scenarios(start_override=None):
    primary = (tuple(replace(config, start=start_override) for config in PRIMARY)
               if start_override else PRIMARY)
    yield from primary
    for config in primary[:3]:
        yield replace(config, name=f"{config.name} / sell-first", priority="sell",
                      group="order")
    for months, name in ((3, "Quarterly"), (12, "Annual")):
        for priority in ("buy", "sell"):
            yield replace(primary[2], name=f"{name} CPT-C / {priority}-first",
                          compounding_months=months, priority=priority, group="cadence")
    for fee, slip in ((5, 0), (0, 10), (5, 10), (10, 25)):
        for config in primary:
            priorities = ("buy",) if config.strategy == "hold" else ("buy", "sell")
            for priority in priorities:
                yield replace(config, name=f"{config.name} / {fee}+{slip} bps / {priority}-first",
                              priority=priority, commission_bps=fee, slippage_bps=slip,
                              group="cost")
    starts = (start_override,) if start_override else (primary[0].start, *ALTERNATE_STARTS)
    for start in starts:
        for config in primary:
            if config.strategy == "hold":
                if start != config.start:
                    yield replace(config, name=f"{config.name} / {start}", start=start,
                                  group="starting date / multiplier")
                continue
            for multiplier in (0.25, 0.50, 0.75):
                if start == config.start and multiplier == config.multiplier:
                    continue
                yield replace(config, name=f"{config.name} / {start} / M={multiplier:.2f}",
                              start=start, multiplier=multiplier,
                              group="starting date / multiplier")


def with_initial(series, initial=CAPITAL):
    return pd.concat([pd.Series([initial], index=series.index[:1]), series])


def drawdown(series):
    return series / series.cummax() - 1


def peak_trough_recovery(series, anchor_until=None):
    """Find deepest drawdown and its first peak recovery, using position indexing."""
    eligible = series if anchor_until is None else series.loc[:anchor_until]
    dd = drawdown(eligible)
    trough = int(dd.to_numpy().argmin())
    peak = int(eligible.iloc[:trough + 1].to_numpy().argmax())
    if trough == peak:
        recovery = trough
    else:
        recovered = np.flatnonzero(series.iloc[trough + 1:].to_numpy() >= series.iloc[peak])
        recovery = int(trough + 1 + recovered[0]) if len(recovered) else None
    dates = series.index
    return {
        "max_drawdown": dd.iloc[trough],
        "peak_date": dates[peak],
        "trough_date": dates[trough],
        "recovery_date": dates[recovery] if recovery is not None else pd.NaT,
        "peak_to_recovery_days": (dates[recovery] - dates[peak]).days if recovery is not None else np.nan,
        "trough_to_recovery_days": (dates[recovery] - dates[trough]).days if recovery is not None else np.nan,
        "peak_to_recovery_sessions": recovery - peak if recovery is not None else np.nan,
        "underwater_days_at_end": (dates[-1] - dates[peak]).days if recovery is None else 0,
    }


def metrics(history, ledger):
    wealth = history.set_index("date").wealth
    days = (wealth.index[-1] - wealth.index[0]).days
    returns = with_initial(wealth).pct_change().iloc[1:]
    deviation = returns.std(ddof=1)
    downside = np.sqrt(np.mean(returns.clip(upper=0) ** 2))
    limit = ledger.loc[ledger.event == "limit", "side"]
    buys = int((limit == "buy").sum())
    sells = int((limit == "sell").sum())
    last = history.iloc[-1]
    return {
        "actual_start": wealth.index[0], "actual_end": wealth.index[-1],
        "initial_portfolio": CAPITAL, "final_portfolio": last.equity,
        "total_wealth": last.wealth, "total_return": last.wealth / CAPITAL - 1,
        "cagr": (last.wealth / CAPITAL) ** (365.2425 / days) - 1 if days else np.nan,
        **peak_trough_recovery(with_initial(wealth)),
        "portfolio_only_max_drawdown": drawdown(with_initial(history.set_index("date").equity)).min(),
        "sharpe": np.sqrt(252) * returns.mean() / deviation if deviation > 0 else np.nan,
        "sortino": np.sqrt(252) * returns.mean() / downside if downside > 0 else np.nan,
        "limit_buys": buys, "limit_sells": sells, "dual_eligible_days": int(history.both_orders_eligible.sum()),
        "dual_fill_days": int(history.both_orders_filled.sum()),
        "dividend_reinvestments": int((ledger.event == "reinvestment").sum()),
        "total_buy_trades": int((ledger.side == "buy").sum()),
        "total_sell_trades": int((ledger.side == "sell").sum()),
        "realized_profit": last.realized_profit, "unrealized_profit": last.unrealized_profit,
        "distributions": last.cumulative_distributions, "withdrawals": last.withdrawals,
        "transaction_costs": last.cumulative_costs,
        "minimum_cash_reserve": min(history.cash.min(), ledger.cash_after.min()),
        "minimum_close_cash": history.cash.min(), "final_cash": last.cash,
        "initial_baseline": history.iloc[0].baseline, "final_baseline": last.baseline,
        "next_session_baseline": last.next_baseline,
    }


def annual_returns(history):
    wealth = history.set_index("date").wealth
    result = wealth.groupby(wealth.index.year).last()
    return result / result.shift(fill_value=CAPITAL) - 1


def stress_results(history):
    wealth = history.set_index("date").wealth
    rows = []
    for name, start, end in STRESS:
        if wealth.index[0] > pd.Timestamp(start) or wealth.index[-1] < pd.Timestamp(end):
            continue
        window = wealth.loc[start:end]
        later = wealth.loc[window.index[0]:]
        rows.append({
            "scenario": history.scenario.iloc[0], "window": name,
            "from_close": window.index[0], "through_close": window.index[-1],
            "start_wealth": window.iloc[0], "end_wealth": window.iloc[-1],
            "window_return": window.iloc[-1] / window.iloc[0] - 1,
            **peak_trough_recovery(later, window.index[-1]),
        })
    return rows
