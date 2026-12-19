import json
from pathlib import Path
import unittest
from dataclasses import replace

import numpy as np
import pandas as pd

from analysis import PRIMARY, metrics, peak_trough_recovery, scenarios
from engine import Scenario, prepare_bars, simulate, wilder_atr
from market_data import exchange_calendar, file_hash, valid_ohlcv, verify_snapshot


def bars(*days):
    defaults = {
        "open": 100.0, "high": 100.0, "low": 100.0, "close": 100.0,
        "prior_atr": 10.0, "prior_close": 100.0, "atr_fraction": 0.1,
        "distribution": 0.0, "split_ratio": 1.0, "month_end": False,
    }
    return pd.DataFrame(
        [{**defaults, **day} for day in days],
        index=pd.date_range("2020-01-29", periods=len(days)))


class ExecutionTests(unittest.TestCase):
    def setUp(self):
        self.config = Scenario("test", "retain", start="2020-01-29")

    def test_entry_limits_dual_fill_and_gap_priority(self):
        frame = bars({}, {"open": 109, "high": 112, "low": 75})
        daily, ledger = simulate(frame, self.config)
        self.assertEqual(ledger.side.tolist(), ["buy", "sell", "buy"])
        self.assertEqual(ledger.price.tolist(), [100, 109, 80])
        self.assertEqual(ledger.quantity.tolist(), [100, 4, 6])
        self.assertEqual(ledger.phase.tolist(), ["open", "open", "intraday"])
        self.assertAlmostEqual(daily.iloc[-1].cash, 9_956)
        self.assertEqual(daily.iloc[-1].shares, 102)
        self.assertTrue(daily.iloc[-1].both_orders_filled)

    def test_orders_frozen_and_same_day_sequence_changes_pre_sale_health(self):
        frame = bars({}, {"high": 110, "low": 75})
        config = replace(self.config, strategy="withdraw")
        before, buy_first = simulate(frame, config)
        after, sell_first = simulate(frame, replace(config, priority="sell"))
        self.assertEqual(buy_first.side.tolist(), ["buy", "buy", "sell"])
        self.assertEqual(sell_first.side.tolist(), ["buy", "sell", "buy"])
        self.assertAlmostEqual(buy_first.iloc[-1].pre_sale_health, 0.952)
        self.assertAlmostEqual(before.iloc[-1].withdrawals, 420 * 0.50 * 0.952)
        self.assertAlmostEqual(after.iloc[-1].withdrawals, 420 * 0.50)
        self.assertAlmostEqual(before.iloc[-1].wealth, after.iloc[-1].wealth)
        self.assertAlmostEqual(buy_first.iloc[-1].realized_profit, 420 - (10_480 / 106) * 4)
        self.assertAlmostEqual(sell_first.iloc[1].realized_profit, 20)

    def test_fractional_sizing_last_share_and_nonpositive_buy_limit(self):
        frame = bars({"open": 500, "high": 500, "low": 500, "close": 500},
                     {"open": 502, "high": 503, "low": 400, "close": 500,
                      "prior_atr": 5, "prior_close": 500, "atr_fraction": 0.01})
        daily, ledger = simulate(frame, self.config)
        self.assertAlmostEqual(ledger.loc[1, "quantity"], 50 / 490)
        self.assertAlmostEqual(ledger.loc[2, "quantity"], 50 / 502.5)
        self.assertAlmostEqual(daily.iloc[-1].sell_order_quantity, 50 / 502.5)
        frame = bars({"open": 2_000, "high": 2_000, "low": 2_000, "close": 2_000},
                     {"open": 4_000, "high": 4_000, "low": 1, "close": 2_000,
                      "prior_atr": 1_500, "prior_close": 2_000, "atr_fraction": 0.75})
        daily, ledger = simulate(frame, replace(self.config, multiplier=10.0))
        self.assertLess(daily.iloc[-1].buy_limit, 0)
        self.assertEqual(ledger.side.tolist(), ["buy", "sell"])
        self.assertEqual(daily.iloc[-1].shares, 1)

    def test_current_session_range_does_not_change_order_creation(self):
        quiet, _ = simulate(bars({}, {}), self.config)
        volatile, _ = simulate(bars({}, {"open": 110, "high": 180, "low": 20, "close": 160}),
                               self.config)
        columns = ["buy_limit", "sell_limit", "buy_order_quantity", "sell_order_quantity"]
        pd.testing.assert_series_equal(quiet.iloc[-1][columns], volatile.iloc[-1][columns])
        self.assertFalse(quiet.iloc[-1].both_orders_filled)
        self.assertTrue(volatile.iloc[-1].both_orders_filled)

    def test_costs_apply_to_entry_and_fills(self):
        frame = bars({}, {"open": 75, "high": 110, "low": 75})
        daily, ledger = simulate(frame, replace(self.config, commission_bps=10, slippage_bps=20))
        self.assertAlmostEqual(ledger.iloc[0].cash_after, 10_000)
        self.assertAlmostEqual(ledger.iloc[0].quantity, 100 / 1.003)
        self.assertAlmostEqual(ledger.iloc[1].commission, 0.001 * ledger.iloc[1].gross)
        self.assertAlmostEqual(ledger.iloc[1].slippage, 0.002 * ledger.iloc[1].gross)
        last = daily.iloc[-1]
        self.assertAlmostEqual(last.wealth - 20_000,
                               last.realized_profit + last.unrealized_profit)

    def test_withdrawals_stop_under_half_health_and_buy_is_throttled(self):
        frame = bars({}, {"open": 80, "high": 100, "low": 80, "close": 100},
                     {"open": 2_000, "high": 2_000, "low": 20, "close": 100})
        config = replace(self.config, strategy="withdraw", multiplier=8)
        daily, ledger = simulate(frame, config)
        self.assertAlmostEqual(daily.iloc[1].cash, 2_000)
        last = daily.iloc[2]
        self.assertEqual(last.buy_order_quantity, int(2_000 / last.buy_limit))
        sell = ledger.loc[ledger.side == "sell"].iloc[0]
        self.assertAlmostEqual(sell.pre_sale_health, 0.20)
        self.assertEqual(sell.withdrawal, 0)

    def test_ex_date_entitlement_split_and_reinvestment(self):
        frame = bars({}, {"open": 50, "high": 55, "low": 50, "close": 52,
                          "split_ratio": 2, "distribution": 0.5})
        daily, ledger = simulate(frame, replace(self.config, strategy="hold"))
        self.assertEqual(ledger.event.tolist(), ["entry", "split", "distribution", "reinvestment"])
        self.assertAlmostEqual(daily.iloc[-1].cumulative_distributions, 200)
        self.assertAlmostEqual(daily.iloc[-1].wealth, 21_000)
        self.assertAlmostEqual(daily.iloc[-1].cost_basis, 20_200)
        first_ex_date, _ = simulate(bars({"distribution": 1}), self.config)
        self.assertEqual(first_ex_date.iloc[0].cumulative_distributions, 0)

    def test_compounding_updates_next_session_only_and_never_reduces(self):
        frame = bars({}, {"open": 130, "high": 190, "low": 110, "close": 180, "month_end": True},
                     {"open": 110, "high": 120, "low": 75, "close": 85, "month_end": True},
                     {"open": 80, "high": 95, "low": 70, "close": 85})
        config = replace(self.config, strategy="compound", compounding_months=1)
        daily, _ = simulate(frame, config)
        self.assertEqual(daily.iloc[1].baseline, 10_000)
        self.assertEqual(daily.iloc[1].next_baseline, 10_520)
        self.assertEqual(daily.iloc[2].baseline, 10_520)
        self.assertEqual(daily.iloc[3].baseline, 10_520)
        self.assertAlmostEqual(daily.iloc[2].sell_limit, 10_520 / 96 + 5)


class CalculationTests(unittest.TestCase):
    def test_atr_seed_gap_and_lag_across_split(self):
        cal = exchange_calendar("2020-01-02", "2020-03-01")
        dates = cal.sessions[:17]
        source = pd.DataFrame({"open": 10., "high": 11., "low": 9., "close": 10.,
                               "distribution": 0., "future_split_factor": 1.}, index=dates)
        source.iloc[14, source.columns.get_loc("high")] = 15
        source.iloc[14, source.columns.get_loc("low")] = 13
        source.iloc[:15, source.columns.get_loc("future_split_factor")] = 2
        computed = wilder_atr(source)
        self.assertTrue(np.isnan(computed.iloc[12]))
        self.assertEqual(computed.iloc[13], 2)
        self.assertAlmostEqual(computed.iloc[14], (13 * 2 + 5) / 14)
        result = prepare_bars(source, cal)
        self.assertEqual(result.iloc[14].prior_atr, 4)
        self.assertAlmostEqual(result.iloc[15].prior_atr, (13 * 2 + 5) / 14)
        self.assertAlmostEqual(result.iloc[15].atr_fraction, ((13 * 2 + 5) / 14) / 10)

    def test_calendar_does_not_treat_truncated_month_as_month_end(self):
        cal = exchange_calendar("2020-02-24", "2020-03-02")
        dates = cal.sessions_in_range("2020-02-24", "2020-02-28")
        source = pd.DataFrame({"open": 10., "high": 11., "low": 9., "close": 10.,
                               "volume": 1000, "distribution": 0., "split_ratio": 1.,
                               "future_split_factor": 1.}, index=dates)
        verify_snapshot(source, cal)
        self.assertTrue(prepare_bars(source, cal).iloc[-1].month_end)
        self.assertFalse(prepare_bars(source.iloc[:-1], cal).iloc[-1].month_end)
        with self.assertRaisesRegex(ValueError, "each exchange session"):
            verify_snapshot(source.drop(dates[1]), cal)
        source.loc[dates[-1], "close"] = np.nan
        self.assertFalse(valid_ohlcv(source).iloc[-1])

    def test_recovery_uses_first_revisit_and_open_drawdown_is_reported(self):
        dates = pd.date_range("2020-01-01", periods=5)
        wealth = pd.Series([100, 120, 60, 120, 90], index=dates)
        completed = peak_trough_recovery(wealth)
        self.assertEqual(completed["max_drawdown"], -0.50)
        self.assertEqual(completed["recovery_date"], dates[3])
        self.assertEqual(completed["peak_to_recovery_days"], 2)
        open_drawdown = peak_trough_recovery(wealth.iloc[:3])
        self.assertTrue(pd.isna(open_drawdown["recovery_date"]))
        self.assertEqual(open_drawdown["underwater_days_at_end"], 1)

    def test_wealth_return_and_entry_buy_count(self):
        frame = bars({}, {"open": 100, "high": 110, "low": 99, "close": 110})
        daily, ledger = simulate(frame, Scenario("test", "hold", "2020-01-29"))
        stats = metrics(daily, ledger)
        self.assertAlmostEqual(stats["total_return"], 0.10)
        self.assertEqual(stats["total_buy_trades"], 1)
        self.assertEqual(stats["limit_buys"], 0)
        self.assertEqual(stats["max_drawdown"], 0)

    def test_scenario_grid_has_unique_names_and_requested_dimensions(self):
        configs = list(scenarios())
        self.assertEqual(len(configs), len({c.name for c in configs}))
        self.assertEqual({c.multiplier for c in configs}, {0.25, 0.50, 0.75})
        self.assertEqual({c.compounding_months for c in configs}, {0, 1, 3, 12})
        self.assertEqual({c.priority for c in configs}, {"buy", "sell"})
        self.assertEqual(len({c.start for c in configs}), 5)


class PublishedSnapshotTests(unittest.TestCase):
    def test_single_start_keeps_other_sensitivity_dimensions(self):
        start = "2025-12-18"
        configs = list(scenarios(start))
        self.assertEqual({config.start for config in configs}, {start})
        self.assertEqual(len(configs), len({config.name for config in configs}))
        self.assertEqual({config.multiplier for config in configs}, {0.25, 0.50, 0.75})
        self.assertEqual({config.compounding_months for config in configs}, {0, 1, 3, 12})
        self.assertEqual({config.priority for config in configs}, {"buy", "sell"})
        self.assertEqual(sum(config.group == "primary" for config in configs), 4)

    def test_primary_ending_wealth_and_independent_dividend_benchmark(self):
        root = Path(__file__).resolve().parents[1]
        snapshot = root / "data/historical_soxl.csv"
        manifest = json.loads((root / "data/provenance.json").read_text())
        self.assertEqual(file_hash(snapshot), manifest["snapshot_sha256"])
        source = pd.read_csv(snapshot, index_col="date", parse_dates=["date"])
        calendar = exchange_calendar()
        verify_snapshot(source, calendar)
        self.assertEqual(len(source), 2_586)
        self.assertEqual(str(source.index[-1].date()), "2026-12-15")
        prepared = prepare_bars(source, calendar)
        expected = [82_124.285117, 87_438.118971, 196_573.982901, 160_089.567850]
        for config, wealth in zip(PRIMARY, expected):
            with self.subTest(scenario=config.name):
                daily, _ = simulate(prepared, config)
                self.assertAlmostEqual(daily.iloc[-1].wealth, wealth, places=5)
        period = source.loc[PRIMARY[0].start:]
        multiplier = (1 + period.distribution.iloc[1:] / period.close.iloc[1:]).prod()
        benchmark = 20_000 / period.open.iloc[0] * multiplier * period.close.iloc[-1]
        self.assertAlmostEqual(expected[-1], benchmark, places=5)


if __name__ == "__main__":
    unittest.main()
