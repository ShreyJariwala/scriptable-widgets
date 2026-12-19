#!/usr/bin/env python3
"""Run the SOXL CPT study from a verified local historical snapshot."""
import argparse
from dataclasses import asdict
import json
from pathlib import Path

import pandas as pd

from analysis import annual_returns, metrics, scenarios, stress_results
from dashboard import render
from engine import prepare_bars, simulate
from market_data import exchange_calendar, file_hash, verify_snapshot


def main(snapshot, manifest_path, output, start=None):
    manifest = json.loads(manifest_path.read_text())
    if file_hash(snapshot) != manifest["snapshot_sha256"]:
        raise ValueError("Historical data SHA-256 differs from its provenance manifest")
    data = pd.read_csv(snapshot, index_col="date", parse_dates=["date"])
    calendar = exchange_calendar(str(data.index[0].date()), str(data.index[-1].date()))
    verify_snapshot(data, calendar)
    bars = prepare_bars(data, calendar)
    if start and pd.Timestamp(start) > bars.index[-1]:
        raise ValueError("Requested start is after the last verified trading session")
    output.mkdir(parents=True, exist_ok=True)
    daily, ledger, summary, annual, stress = [], [], [], [], []
    for config in scenarios(start):
        if pd.Timestamp(config.start) > bars.index[-1]:
            continue
        history, trades = simulate(bars, config)
        daily.append(history)
        ledger.append(trades)
        summary.append({**asdict(config), **metrics(history, trades)})
        annual.extend({"scenario": config.name, "year": year, "return": result}
                      for year, result in annual_returns(history).items())
        if config.group == "primary":
            stress.extend(stress_results(history))
    daily = pd.concat(daily, ignore_index=True)
    ledger = pd.concat(ledger, ignore_index=True)
    summary, annual, stress = map(pd.DataFrame, (summary, annual, stress))
    for filename, table in (
        ("daily_portfolio_history", daily), ("trade_ledger", ledger),
        ("performance_metrics", summary), ("annual_returns", annual), ("stress_windows", stress),
    ):
        table.to_csv(output / f"{filename}.csv", index=False)
    render(data, manifest, daily, ledger, summary, annual, stress, output / "dashboard.html")
    cols = ["name", "final_portfolio", "total_wealth", "cagr", "max_drawdown", "sharpe", "sortino"]
    print(summary.loc[summary.group == "primary", cols].to_string(index=False))
    print(f"\n{len(summary)} scenarios | {len(daily):,} daily rows | {len(ledger):,} ledger rows")
    print(f"Analysis and dashboard written to {output.resolve()}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", default=Path("data/historical_soxl.csv"), type=Path)
    parser.add_argument("--manifest", default=Path("data/provenance.json"), type=Path)
    parser.add_argument("--out", default=Path("results"), type=Path)
    parser.add_argument("--start", help="Use one fresh entry date in YYYY-MM-DD format")
    args = parser.parse_args()
    main(args.data, args.manifest, args.out, args.start)
