import unittest

import pandas as pd

from engine import Scenario, simulate
from iterate import stage_options
from test_backtest import bars


class IterationTests(unittest.TestCase):
    def test_open_gap_changes_trim_price_only(self):
        for opening in (150, 240):
            source = bars({}, {"open": opening, "high": 250, "low": 50, "prior_close": 200})
            config = Scenario("preopen", "retain", start="2020-01-29")
            daily, ledger = simulate(source, config, exposure_cap=0.50, preopen_cap=True)
            self.assertEqual(ledger.event.tolist(), ["entry", "exposure_trim"])
            self.assertEqual(ledger.iloc[1].quantity, 25)
            self.assertEqual(ledger.iloc[1].price, opening)
            self.assertEqual(daily.iloc[1].buy_order_quantity, 0)

    def test_limit_size_does_not_expand_on_favorable_gap(self):
        config = Scenario("preopen", "retain", start="2020-01-29", multiplier=8)
        for opening in (60, 80):
            source = bars({}, {"open": opening, "low": 55, "high": 90, "close": 80})
            daily, ledger = simulate(source, config, exposure_cap=0.50, preopen_cap=True)
            self.assertEqual(daily.iloc[1].buy_order_quantity, 12)
            self.assertEqual(ledger.iloc[1].quantity, 12)

    def test_slower_growth_and_prior_close_gate(self):
        source = bars({}, {"open": 3000, "high": 3000, "low": 3000, "close": 3000,
                           "month_end": True}, {}, {"open": 70, "low": 60, "close": 70})
        trend = pd.Series([True, True, False, True], index=source.index)
        config = Scenario("test", "compound", start="2020-01-29", compounding_months=1)
        for stage in ("2 Slower", "3 Trend pause"):
            daily, _ = simulate(source, config, **stage_options(stage, trend))
            self.assertEqual(daily.baseline.tolist(), [10000, 10000, 10500, 10500])
            self.assertGreater(daily.iloc[2].buy_order_quantity, 0)
            self.assertEqual(daily.iloc[3].buy_order_quantity == 0, stage == "3 Trend pause")
