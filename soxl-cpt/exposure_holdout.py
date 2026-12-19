#!/usr/bin/env python3
"""Run the locked SOXL exposure-cap studies."""
import argparse
from dataclasses import replace
import json
from pathlib import Path

import pandas as pd

from adaptive_holdout import COSTS
from analysis import PRIMARY, metrics
from engine import prepare_bars, simulate
from market_data import exchange_calendar, file_hash, verify_snapshot

START = "2011-01-03"
END = "2011-12-30"
EXPOSURE_CAP = 0.50


def run(snapshot, manifest, output, *, start=START, end=END, delayed=False):
    if file_hash(snapshot) != json.loads(manifest.read_text())["snapshot_sha256"]:
        raise ValueError("Historical data checksum differs from its provenance manifest")
    data = pd.read_csv(snapshot, index_col="date", parse_dates=["date"])
    calendar = exchange_calendar(str(data.index[0].date()), str(data.index[-1].date()))
    verify_snapshot(data, calendar)
    early = data.loc[:end]
    if early.index[-1] != pd.Timestamp(end):
        raise ValueError("Snapshot lacks the locked holdout end")
    average = early.close.rolling(200).mean().loc[start:]
    if average.empty or average.isna().any() or average.index[0] != pd.Timestamp(start):
        raise ValueError("Snapshot lacks the locked entry or 200-session indicator warmup")
    gate = early.close.loc[start:].ge(average)
    bars = prepare_bars(early, calendar)

    summary, histories, ledgers = [], [], []
    for fee, slip in COSTS:
        for priority in ("buy", "sell"):
            settings = {"commission_bps": fee, "slippage_bps": slip, "priority": priority}
            fixed = replace(PRIMARY[1], start=start, **settings)
            uncapped = replace(PRIMARY[2], name="Cash-gated CPT-C", start=start, **settings)
            suffix = "50% cap after baseline rises" if delayed else "50% cap"
            capped = replace(uncapped, name=f"Cash-gated CPT-C / {suffix}")
            for config in (fixed, uncapped, capped):
                options = {"increase_allowed": gate, "baseline_cash_fraction": 0.50} if config != fixed else {}
                if config == capped:
                    options["exposure_cap"] = EXPOSURE_CAP
                    options["cap_after_baseline_rises"] = delayed
                daily, ledger = simulate(bars, config, **options)
                close_weight = daily.position_value / daily.equity
                daily["closing_stock_weight"] = close_weight
                capped_sessions = daily.loc[daily.exposure_cap_active, "date"] if config == capped else []
                summary.append({"strategy": config.name, **settings, **metrics(daily, ledger),
                                "first_cap_session": min(capped_sessions, default=pd.NaT),
                                "cap_sessions": len(capped_sessions),
                                "opening_trims": int(ledger.event.eq("exposure_trim").sum()),
                                "max_closing_stock_weight": close_weight.max(),
                                "closes_above_50_percent": int(close_weight.gt(EXPOSURE_CAP + 1e-10).sum())})
                histories.append(daily.assign(**settings))
                ledgers.append(ledger.assign(**settings))
    output.mkdir(parents=True, exist_ok=True)
    table = pd.DataFrame(summary)
    for name, records in (("metrics", table), ("daily", pd.concat(histories)),
                          ("trades", pd.concat(ledgers))):
        records.to_csv(output / f"{name}.csv", index=False)
    print(table[["strategy", "commission_bps", "slippage_bps", "priority", "total_wealth",
                 "total_return", "max_drawdown", "sharpe", "opening_trims",
                 "max_closing_stock_weight", "closes_above_50_percent"]].to_string(index=False))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--trailing-50-months", action="store_true",
                        help="Run the locked 50-month replay with delayed activation")
    parser.add_argument("--data", type=Path)
    parser.add_argument("--manifest", type=Path)
    parser.add_argument("--out", type=Path)
    args = parser.parse_args()
    if args.trailing_50_months:
        run(args.data or Path("data/soxl_through_2026-12-18.csv"),
            args.manifest or Path("data/provenance_through_2026-12-18.json"),
            args.out or Path("results/exposure-trigger-50-months"),
            start="2022-10-18", end="2026-12-18", delayed=True)
    else:
        run(args.data or Path("data/soxl_inception.csv"),
            args.manifest or Path("data/provenance_inception.json"),
            args.out or Path("results/exposure-cap"))
