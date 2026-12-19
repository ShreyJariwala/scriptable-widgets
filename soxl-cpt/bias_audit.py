"""Audit paired SOXL histories at the first point the candidate can change trades."""
from dataclasses import replace
from pathlib import Path

import numpy as np
import pandas as pd

from analysis import PRIMARY, drawdown
from engine import BASELINE, prepare_bars, simulate
from iterate import stage_options
from market_data import exchange_calendar, file_hash, verify_snapshot

OUT = Path("results/bias-audit")
SOURCE = Path("data/soxl_inception.csv")
HASH = "2a152e416698de13405d579dbe661b3427edfab5d7d49fa61c6579e0bfcc557c"


def replay(data, calendar):
    bars = prepare_bars(data, calendar)
    trend = data.close.ge(data.close.rolling(200).mean())
    records = pd.read_csv("results/iterations/windows.csv", parse_dates=["actual_start", "actual_end"])
    selected = records.loc[records.stage.eq("2 Slower") & records.priority.eq("buy")]
    rows = []
    for row in selected.itertuples():
        window = bars.loc[row.actual_start:row.actual_end]
        costs = dict(start=str(row.actual_start.date()), commission_bps=row.fee_bps,
                     slippage_bps=row.slip_bps)
        fixed, _ = simulate(window, replace(PRIMARY[1], **costs))
        candidate, _ = simulate(window, replace(PRIMARY[2], **costs),
                                **stage_options(row.stage, trend.loc[window.index]))
        assert np.isclose(candidate.wealth.iloc[-1], row.total_wealth, rtol=0, atol=1e-6)
        assert np.isclose(candidate.wealth.iloc[-1] - fixed.wealth.iloc[-1],
                          row.wealth_delta, rtol=0, atol=1e-6)
        assert candidate.baseline.gt(BASELINE).any()
        first = candidate.baseline.gt(BASELINE).idxmax()
        assert first > 0 and candidate.date[first] == pd.Timestamp(row.first_active)
        np.testing.assert_allclose(candidate.wealth.iloc[:first], fixed.wealth.iloc[:first],
                                   rtol=0, atol=1e-7)
        fixed_dd = drawdown(fixed.wealth.iloc[first-1:]).min()
        candidate_dd = drawdown(candidate.wealth.iloc[first-1:]).min()
        rows.append(dict(start=row.actual_start, end=row.actual_end, fee_bps=row.fee_bps,
                         slip_bps=row.slip_bps, first_active=row.first_active,
                         active_days=len(window)-first, original_pass=row.passed,
                         trough_before_activation=row.trough_date < row.first_active,
                         wealth_delta=row.wealth_delta, fixed_active_dd=fixed_dd,
                         candidate_active_dd=candidate_dd,
                         active_dd_gap_pp=100*(candidate_dd-fixed_dd),
                         active_pass=row.wealth_delta >= 0.01 and candidate_dd >= fixed_dd-1e-12))
    return pd.DataFrame(rows)


def timing_check(data, calendar):
    """Changing later observations must preserve earlier orders, trades, and holdings."""
    def compute(frame):
        bars = prepare_bars(frame, calendar).loc["2022-10-18":]
        trend = frame.close.ge(frame.close.rolling(200).mean()).loc[bars.index]
        config = replace(PRIMARY[2], start="2022-10-18", commission_bps=5, slippage_bps=10)
        return simulate(bars, config, **stage_options("2 Slower", trend))

    daily, ledger = compute(data)
    for cutoff in ("2023-05-31", "2024-12-31", "2026-06-30"):
        prefix, trades = compute(data.loc[:cutoff])
        pd.testing.assert_frame_equal(prefix, daily.loc[daily.date.le(cutoff)],
                                      check_dtype=False, check_exact=True)
        pd.testing.assert_frame_equal(trades, ledger.loc[ledger.date.le(cutoff), trades.columns],
                                      check_dtype=False, check_exact=True)


if __name__ == "__main__":
    if file_hash(SOURCE) != HASH:
        raise ValueError("Audit requires the original inception snapshot")
    frame = pd.read_csv(SOURCE, index_col="date", parse_dates=["date"])
    exchange = exchange_calendar("2010-03-11", "2026-12-18")
    verify_snapshot(frame, exchange)
    timing_check(frame, exchange)
    result = replay(frame, exchange)
    OUT.mkdir(exist_ok=True, parents=True)
    result.to_csv(OUT / "activation_audit.csv", index=False)
    for fee, group in result.groupby("fee_bps"):
        passing = group[group.original_pass]
        print(fee, len(group), len(passing), passing.trough_before_activation.sum(),
              group.active_pass.sum(), passing.active_pass.sum(),
              group.active_dd_gap_pp.median(), group.active_days.median(),
              group.active_dd_gap_pp.lt(-1e-9).sum())
