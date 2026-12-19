#!/usr/bin/env python3
"""Diagnose the original selector and execute the locked SOXL holdout protocol."""
import argparse
from dataclasses import replace
import json
from pathlib import Path

import numpy as np
import pandas as pd

from analysis import PRIMARY, metrics
from engine import CAPITAL, prepare_bars, simulate
from market_data import exchange_calendar, file_hash, verify_snapshot

START, END = "2012-01-03", "2016-08-31"
COSTS = ((5, 10), (10, 25))


def diagnose(prior_results, output):
    daily = pd.read_csv(prior_results / "daily.csv", parse_dates=["date"])
    decisions = pd.read_csv(prior_results / "decisions.csv", parse_dates=["effective_date"])
    monthly, summary = [], []
    primary = daily.loc[daily.commission_bps.eq(5) & daily.slippage_bps.eq(10)]
    for entry, data in primary.groupby("entry"):
        adaptive = data.loc[data.scenario.eq("Adaptive CPT")].set_index("date")
        fixed = data.loc[data.scenario.eq("Fixed-baseline CPT")].set_index("date")
        paired = pd.DataFrame({
            "relative_log_return": np.log(adaptive.wealth / adaptive.wealth.shift(fill_value=CAPITAL))
            - np.log(fixed.wealth / fixed.wealth.shift(fill_value=CAPITAL)),
            "adaptive_stock_weight": adaptive.position_value / adaptive.equity,
            "fixed_stock_weight": fixed.position_value / fixed.equity,
        })
        by_month = paired.groupby(paired.index.to_period("M")).agg(
            relative_log_return=("relative_log_return", "sum"),
            avg_adaptive_stock_weight=("adaptive_stock_weight", "mean"),
            avg_fixed_stock_weight=("fixed_stock_weight", "mean"),
        )
        own_decisions = decisions.loc[decisions.entry.eq(entry) & decisions.commission_bps.eq(5)]
        registered = own_decisions.set_index(own_decisions.effective_date.dt.to_period("M"))
        monthly.append(by_month.join(registered[["selected_policy", "scored_sessions", "switched"]])
                       .rename_axis("month").reset_index().assign(entry=entry))
        summary.append({
            "entry": entry, "adaptive_final_cash": adaptive.cash.iloc[-1],
            "fixed_final_cash": fixed.cash.iloc[-1],
            "adaptive_final_stock_weight": paired.adaptive_stock_weight.iloc[-1],
            "fixed_final_stock_weight": paired.fixed_stock_weight.iloc[-1],
            "adaptive_final_baseline": adaptive.baseline.iloc[-1],
            "adaptive_fees_and_slippage": adaptive.cumulative_costs.iloc[-1],
            "fixed_fees_and_slippage": fixed.cumulative_costs.iloc[-1],
            "total_relative_log_return": paired.relative_log_return.sum(),
            "switch_month_relative_log_return": by_month.loc[registered.switched, "relative_log_return"].sum(),
            "months_scored_on_fewer_than_100_sessions": int(registered.scored_sessions.lt(100).sum()),
        })
    pd.concat(monthly, ignore_index=True).to_csv(output / "diagnostic_months.csv", index=False)
    pd.DataFrame(summary).to_csv(output / "diagnostic_summary.csv", index=False)


def holdout(data, output):
    # Keep the full vintage's split factors, then cut all signals and execution at the holdout end.
    calendar = exchange_calendar(str(data.index[0].date()), str(data.index[-1].date()))
    verify_snapshot(data, calendar)
    early = data.loc[:END]
    if early.index[-1] != pd.Timestamp(END):
        raise ValueError("Snapshot lacks the locked holdout end")
    bars = prepare_bars(early, calendar)
    average = early.close.rolling(200).mean().loc[START:]
    if average.empty or average.isna().any() or average.index[0] != pd.Timestamp(START):
        raise ValueError("Snapshot lacks the locked holdout start or indicator warmup")
    trend_gate = early.close.loc[START:].ge(average)
    results, paths, trades = [], [], []
    for fee, slip in COSTS:
        for priority in ("buy", "sell"):
            tags = {"commission_bps": fee, "slippage_bps": slip, "priority": priority}
            fixed = replace(PRIMARY[1], start=START, **tags)
            revised = replace(PRIMARY[2], name="Cash-gated CPT-C", start=START, **tags)
            for config in (fixed, revised):
                kwargs = ({"increase_allowed": trend_gate, "baseline_cash_fraction": 0.50}
                          if config == revised else {})
                daily, ledger = simulate(bars, config, **kwargs)
                results.append({"strategy": config.name, **tags, **metrics(daily, ledger)})
                paths.append(daily.assign(**tags))
                trades.append(ledger.assign(**tags))
    summary = pd.DataFrame(results)
    daily = pd.concat(paths, ignore_index=True)
    ledger = pd.concat(trades, ignore_index=True)
    for name, frame in (("metrics", summary), ("daily", daily), ("trades", ledger)):
        frame.to_csv(output / f"{name}.csv", index=False)
    print(summary[["strategy", "commission_bps", "slippage_bps", "priority", "total_wealth",
                   "total_return", "max_drawdown", "sharpe", "sortino", "final_baseline"]].to_string(index=False))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", type=Path, default=Path("data/soxl_extended.csv"))
    parser.add_argument("--manifest", type=Path, default=Path("data/provenance_extended.json"))
    parser.add_argument("--prior", type=Path, default=Path("results/adaptive"))
    parser.add_argument("--out", type=Path, default=Path("results/adaptive-holdout"))
    args = parser.parse_args()
    if file_hash(args.data) != json.loads(args.manifest.read_text())["snapshot_sha256"]:
        raise ValueError("Historical data checksum differs from its provenance manifest")
    args.out.mkdir(parents=True, exist_ok=True)
    diagnose(args.prior, args.out)
    holdout(pd.read_csv(args.data, index_col="date", parse_dates=["date"]), args.out)


if __name__ == "__main__":
    main()
