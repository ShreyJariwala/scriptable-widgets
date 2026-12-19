#!/usr/bin/env python3
"""Walk-forward research test for selecting a SOXL CPT baseline policy."""
import argparse
from dataclasses import replace
import json
from pathlib import Path

import numpy as np
import pandas as pd

from analysis import PRIMARY, metrics
from engine import prepare_bars, simulate, wilder_atr
from market_data import exchange_calendar, file_hash, verify_snapshot

CADENCES = {0: "Fixed-baseline CPT", 1: "Monthly CPT-C",
            3: "Quarterly CPT-C", 12: "Annual CPT-C"}
COSTS = ((5, 10), (10, 25))
STARTS = ("2020-01-02", "2025-12-18")
LOOKBACK = 504
MIN_MATCHES = 30
SWITCH_MARGIN = 0.02
DOWNSIDE_PENALTY = 0.75


def market_regimes(data):
    trend = data.close >= data.close.rolling(200).mean()
    atr_pct = wilder_atr(data) / data.close
    high_volatility = atr_pct > atr_pct.rolling(252, min_periods=63).median()
    return pd.Series(np.where(trend, "above trend", "below trend"), index=data.index).str.cat(
        pd.Series(np.where(high_volatility, "high ATR", "low ATR"), index=data.index), sep=" / ")


def decision_schedule(returns, regimes, start):
    """At each entry or month open, score shadow results through the prior close."""
    selected = returns.index[returns.index >= pd.Timestamp(start)]
    if selected.empty or selected[0] == returns.index[0]:
        raise ValueError("Entry must follow the first shadow return and precede the dataset cutoff")
    schedule = pd.Series(index=selected, dtype=int)
    previous_regimes = regimes.shift().reindex(returns.index)
    decisions = []
    active = 0
    previous_month = None
    for date in selected:
        month = date.to_period("M")
        if month != previous_month:
            location = returns.index.get_loc(date)
            sample = returns.iloc[max(0, location - LOOKBACK):location]
            observed_regime = regimes.iloc[location - 1]
            matched = sample.loc[previous_regimes.reindex(sample.index).eq(observed_regime)]
            training = matched if len(matched) >= MIN_MATCHES else sample
            if len(training) < MIN_MATCHES:
                raise ValueError("Insufficient prior shadow returns to evaluate the entry")
            log_returns = np.log1p(training)
            downside = np.sqrt(log_returns.clip(upper=0).pow(2).mean() * 252)
            scores = log_returns.mean() * 252 - DOWNSIDE_PENALTY * downside
            challenger = int(scores.idxmax())
            prior = active
            if scores[challenger] > scores[active] + SWITCH_MARGIN:
                active = challenger
            decisions.append({
                "effective_date": date, "information_through": sample.index[-1],
                "regime": observed_regime, "regime_matches": len(matched),
                "scored_sessions": len(training), "previous_policy": CADENCES[prior],
                "selected_policy": CADENCES[active], "switched": prior != active,
                **{f"score_{cadence}m": scores[cadence] for cadence in CADENCES},
            })
            previous_month = month
        schedule.loc[date] = active
    return schedule.astype(int), pd.DataFrame(decisions)


def run(data, bars, starts, output):
    output.mkdir(parents=True, exist_ok=True)
    all_daily, all_trades, all_metrics, all_decisions = [], [], [], []
    regimes = market_regimes(data)
    for fee, slip in COSTS:
        base = replace(PRIMARY[2], commission_bps=fee, slippage_bps=slip)
        candidates = {
            cadence: replace(base, name=name, compounding_months=cadence,
                             strategy="compound" if cadence else "retain")
            for cadence, name in CADENCES.items()
        }
        shadow_returns = {}
        for cadence, config in candidates.items():
            history, _ = simulate(bars, config)
            shadow_returns[cadence] = history.set_index("date").wealth.pct_change()
        returns = pd.DataFrame(shadow_returns).dropna()
        for start in starts:
            schedule, decisions = decision_schedule(returns, regimes, start)
            tags = {"entry": start, "commission_bps": fee, "slippage_bps": slip}
            all_decisions.append(decisions.assign(**tags))
            adaptive = replace(base, name="Adaptive CPT", start=start)
            benchmarks = [*candidates.values(), PRIMARY[0], PRIMARY[3]]
            configs = [adaptive, *(replace(config, start=start, commission_bps=fee, slippage_bps=slip)
                                   for config in benchmarks)]
            for config in configs:
                active = schedule if config == adaptive else None
                history, ledger = simulate(bars, config, active)
                all_daily.append(history.assign(**tags))
                all_trades.append(ledger.assign(**tags))
                statistics = metrics(history, ledger)
                statistics["switches"] = int(decisions.switched.iloc[1:].sum()) if active is not None else 0
                all_metrics.append({**tags, "strategy": config.name, **statistics})
    summary = pd.DataFrame(all_metrics)
    for name, table in (("metrics", summary), ("decisions", pd.concat(all_decisions)),
                        ("daily", pd.concat(all_daily)), ("trades", pd.concat(all_trades))):
        table.to_csv(output / f"{name}.csv", index=False)
    print(summary[["entry", "commission_bps", "slippage_bps", "strategy", "total_wealth",
                   "total_return", "max_drawdown", "sharpe", "sortino", "switches"]].to_string(index=False))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", type=Path, default=Path("data/soxl_through_2026-12-18.csv"))
    parser.add_argument("--manifest", type=Path, default=Path("data/provenance_through_2026-12-18.json"))
    parser.add_argument("--start", action="append", help="Override entry dates with one or more YYYY-MM-DD values")
    parser.add_argument("--out", type=Path, default=Path("results/adaptive"))
    args = parser.parse_args()
    if file_hash(args.data) != json.loads(args.manifest.read_text())["snapshot_sha256"]:
        raise ValueError("Historical data checksum differs from its provenance manifest")
    data = pd.read_csv(args.data, index_col="date", parse_dates=["date"])
    calendar = exchange_calendar(str(data.index[0].date()), str(data.index[-1].date()))
    verify_snapshot(data, calendar)
    bars = prepare_bars(data, calendar)
    run(data, bars, args.start or STARTS, args.out)


if __name__ == "__main__":
    main()
