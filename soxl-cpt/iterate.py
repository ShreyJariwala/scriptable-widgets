"""Replay the staged mechanics defined in results/iterations/PLAN.md."""
import json
from dataclasses import replace
from pathlib import Path

import numpy as np
import pandas as pd

from adaptive_holdout import COSTS
from analysis import PRIMARY, metrics
from engine import BASELINE, prepare_bars, simulate
from market_data import exchange_calendar, file_hash, verify_snapshot

OUT = Path("results/iterations")
STAGES = ("Fixed", "0 Original", "1 Preopen", "2 Slower", "3 Trend pause")


def stage_options(stage, trend):
    if stage == "Fixed":
        return {}
    return dict(increase_allowed=trend, exposure_cap=0.50, cap_after_baseline_rises=True,
                baseline_cash_fraction=0.50, preopen_cap=stage != "0 Original",
                excess_cash_fraction=0.25 if stage in STAGES[3:] else None,
                pause_buys_below_trend=stage == "3 Trend pause")


def run_window(bars, trend, fee, slip, priority, latest):
    reference = None
    for stage in STAGES:
        config = replace(PRIMARY[1 if stage == "Fixed" else 2], name=stage,
                         start=str(bars.index[0].date()), priority=priority,
                         commission_bps=fee, slippage_bps=slip)
        daily, ledger = simulate(bars, config, **stage_options(stage, trend))
        result = metrics(daily, ledger)
        active = daily.baseline.gt(BASELINE)
        if reference is None:
            reference = result
            fixed_path = daily.wealth
        elif not np.allclose(daily.wealth[~active], fixed_path[~active], atol=1e-7, rtol=0):
            raise ArithmeticError("Strategy diverged before activation")
        if not daily.baseline.is_monotonic_increasing or ledger.cash_after.min() < -1e-8:
            raise ArithmeticError("Invalid baseline or cash")
        fills = ledger[ledger.side.isin(["buy", "sell"])]
        if fills.duplicated(["date", "side"]).any():
            raise ArithmeticError("Duplicate order")
        buys = fills[fills.side.eq("buy") & fills.baseline.gt(BASELINE)]
        position = buys.shares_after * buys.price
        if (position > buys.cash_after + 1e-7).any():
            raise ArithmeticError("Buy exceeded cap")
        if stage in STAGES[2:]:
            trims = fills.loc[fills.event.eq("exposure_trim"), "date"]
            if fills.loc[fills.event.eq("limit"), "date"].isin(trims).any():
                raise ArithmeticError("Limit order on trim day")
        tags = dict(stage=stage, fee_bps=fee, slip_bps=slip, priority=priority)
        if latest:
            yield "daily", daily.assign(**tags)
            yield "trades", ledger.assign(**tags)
        gain = result["total_wealth"] - reference["total_wealth"]
        relief = result["max_drawdown"] - reference["max_drawdown"]
        opening = daily.get("weight_after_open_cap_check", pd.Series(dtype=float))
        yield "windows", dict(**tags, **result, sessions=len(daily),
                              activated=bool(active.any()), first_active=daily.date[active].min(),
                              opening_breaches=int((opening > 0.5 + 1e-10).sum()),
                              active_close_breaches=int((active & daily.position_value.gt(daily.cash)).sum()),
                              trims=int(ledger.event.eq("exposure_trim").sum()),
                              wealth_delta=gain, drawdown_relief_pp=100 * relief,
                              higher_wealth=gain >= 0.01, no_deeper=relief >= -1e-12,
                              passed=gain >= 0.01 and relief >= -1e-12)


def main():
    path = Path("data/soxl_inception.csv")
    manifest = json.loads(Path("data/provenance_inception.json").read_text())
    if file_hash(path) != manifest["snapshot_sha256"]:
        raise ValueError("Snapshot hash mismatch")
    data = pd.read_csv(path, index_col="date", parse_dates=["date"])
    cal = exchange_calendar("2010-03-11", "2026-12-18")
    verify_snapshot(data, cal)
    bars = prepare_bars(data, cal)
    average = data.close.rolling(200).mean()
    trend = data.close.ge(average)
    anchors = pd.date_range("2011-01-01", "2022-10-01", freq="QS") + pd.Timedelta(days=17)
    tables = {"windows": [], "daily": [], "trades": []}
    for anchor in anchors:
        end = anchor + pd.DateOffset(months=50)
        window = bars.loc[anchor:end]
        if end > bars.index[-1] or average.loc[window.index].isna().any():
            raise ValueError("Incomplete window")
        latest = anchor == anchors[-1]
        for fee, slip in COSTS:
            for priority in (("buy", "sell") if latest else ("buy",)):
                for key, row in run_window(window, trend.loc[window.index], fee, slip, priority, latest):
                    tables[key].append(row)
    records = pd.DataFrame(tables["windows"])
    selected = records[records.priority.eq("buy") & records.stage.ne("Fixed")]
    aggregate = selected.groupby(["fee_bps", "stage"]).agg(
        windows=("stage", "size"), activated=("activated", "sum"),
        higher_wealth=("higher_wealth", "sum"), no_deeper=("no_deeper", "sum"),
        passed=("passed", "sum"), median_dollars=("wealth_delta", "median"),
        median_relief_pp=("drawdown_relief_pp", "median"),
        worst_relief_pp=("drawdown_relief_pp", "min"),
        median_trims=("trims", "median")).reset_index()
    OUT.mkdir(parents=True, exist_ok=True)
    for name, frame in (("windows", records), ("aggregate", aggregate),
                        ("latest_daily", pd.concat(tables["daily"])),
                        ("latest_trades", pd.concat(tables["trades"]))):
        frame.to_csv(OUT / f"{name}.csv", index=False)
    print(aggregate.round(2).to_string(index=False))
    print(records.tail(20)[["stage","priority","fee_bps","total_wealth","max_drawdown",
                            "opening_breaches","trims","passed"]].round(4).to_string(index=False))


if __name__ == "__main__":
    main()
