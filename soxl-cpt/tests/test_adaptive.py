import unittest
from dataclasses import replace

import pandas as pd

from adaptive import CADENCES, decision_schedule
from engine import Scenario, simulate
from test_backtest import bars


class AdaptiveTests(unittest.TestCase):
    def test_selection_ignores_current_and_future_returns(self):
        dates = pd.bdate_range("2019-01-01", "2020-08-01")
        returns = pd.DataFrame({0: 0.001, 1: 0.003, 3: -0.001, 12: 0.0}, index=dates)
        regimes = pd.Series("regime", index=dates)
        start = "2020-01-01"
        schedule, decisions = decision_schedule(returns, regimes, start)
        self.assertTrue(schedule.eq(1).all())
        self.assertEqual(decisions.iloc[0].selected_policy, CADENCES[1])
        self.assertTrue((decisions.information_through < decisions.effective_date).all())
        changed = returns.copy()
        changed.loc["2020-05-01":, 0] = 0.10
        changed.loc["2020-05-01":, 1] = -0.10
        changed_regimes = regimes.copy()
        changed_regimes.loc["2020-05-01":] = "new regime"
        other, _ = decision_schedule(changed, changed_regimes, start)
        pd.testing.assert_series_equal(schedule.loc[:"2020-05-01"], other.loc[:"2020-05-01"])
        self.assertEqual(other.loc["2020-08-01":].size, 0)
        self.assertEqual(other.iloc[-1], 0)

    def test_fixed_and_constant_monthly_modes_match_existing_engine(self):
        source = bars({}, {"open": 130, "high": 190, "low": 110, "close": 180, "month_end": True},
                      {"open": 110, "high": 120, "low": 75, "close": 85})
        config = Scenario("same", "compound", start="2020-01-29", compounding_months=1)
        for cadence in (0, 1):
            expected, expected_ledger = simulate(source, replace(config, compounding_months=cadence))
            actual, actual_ledger = simulate(source, config, pd.Series(cadence, index=source.index))
            pd.testing.assert_frame_equal(actual.drop(columns="active_cadence_months"), expected)
            pd.testing.assert_frame_equal(actual_ledger, expected_ledger)

    def test_frozen_compounding_baseline_resumes_without_resetting_holdings(self):
        source = bars({}, {"open": 130, "high": 190, "low": 110, "close": 180, "month_end": True},
                      {}, {})
        config = Scenario("adaptive", "compound", start="2020-01-29", compounding_months=1)
        schedule = pd.Series([1, 1, 0, 1], index=source.index)
        daily, ledger = simulate(source, config, schedule)
        self.assertEqual(daily.baseline.tolist(), [10_000, 10_000, 10_000, 10_520])
        self.assertEqual(daily.iloc[2].shares, daily.iloc[1].shares)
        self.assertEqual(daily.iloc[2].cash, daily.iloc[1].cash)
        self.assertEqual((ledger.event == "entry").sum(), 1)

    def test_cash_cap_and_trend_gate_apply_to_following_session(self):
        source = bars({}, {"open": 3_000, "high": 3_000, "low": 3_000,
                           "close": 3_000, "month_end": True}, {})
        config = Scenario("cash-gated", "compound", start="2020-01-29", compounding_months=1)
        allowed = pd.Series([False, True, False], index=source.index)
        capped, _ = simulate(source, config, increase_allowed=allowed, baseline_cash_fraction=0.50)
        blocked, _ = simulate(source, config, increase_allowed=~allowed, baseline_cash_fraction=0.50)
        self.assertEqual(capped.iloc[1].cash, 22_000)
        self.assertEqual(capped.baseline.tolist(), [10_000, 10_000, 11_000])
        self.assertEqual(blocked.baseline.tolist(), [10_000, 10_000, 10_000])

    def test_stock_cap_trims_opening_gap_and_uses_daily_sell_slot(self):
        source = bars({}, {"open": 200, "high": 220, "low": 190, "close": 215})
        config = Scenario("capped", "retain", start="2020-01-29",
                          commission_bps=5, slippage_bps=10)
        daily, ledger = simulate(source, config, exposure_cap=0.50)
        self.assertEqual(ledger.event.tolist(), ["entry", "exposure_trim"])
        self.assertEqual(ledger.iloc[-1].price, 200)
        self.assertLessEqual(daily.iloc[-1].weight_after_open_cap_check, 0.50)
        self.assertGreater(daily.iloc[-1].position_value / daily.iloc[-1].equity, 0.50)

    def test_stock_cap_reduces_limit_buy_size_at_actual_fill_price(self):
        source = bars({}, {"open": 80, "high": 85, "low": 75, "close": 80})
        config = Scenario("capped", "retain", start="2020-01-29", multiplier=8,
                          commission_bps=5, slippage_bps=10)
        daily, ledger = simulate(source, config, exposure_cap=0.50)
        self.assertGreater(daily.iloc[-1].buy_order_quantity, ledger.iloc[-1].quantity)
        self.assertEqual(ledger.iloc[-1].quantity, 12)
        self.assertLessEqual(daily.iloc[-1].position_value / daily.iloc[-1].equity, 0.50)

    def test_delayed_cap_waits_until_raised_baseline_takes_effect(self):
        source = bars({}, {"open": 3_000, "high": 3_000, "low": 3_000,
                           "close": 3_000, "month_end": True},
                      {"open": 3_000, "high": 3_000, "low": 3_000, "close": 3_000})
        config = Scenario("delayed cap", "compound", start="2020-01-29", compounding_months=1)
        daily, ledger = simulate(source, config, exposure_cap=0.50, cap_after_baseline_rises=True,
                                 baseline_cash_fraction=0.50)
        self.assertEqual(daily.baseline.tolist(), [10_000, 10_000, 11_000])
        self.assertEqual(daily.exposure_cap_active.tolist(), [False, False, True])
        self.assertEqual(ledger.event.tolist(), ["entry", "limit", "exposure_trim"])
        self.assertLessEqual(daily.iloc[-1].weight_after_open_cap_check, 0.50)


if __name__ == "__main__":
    unittest.main()
