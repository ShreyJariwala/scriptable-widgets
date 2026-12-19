"""Download, validate and snapshot historical SOXL bars and corporate actions."""
import argparse
from datetime import datetime, timezone
import hashlib
from importlib.metadata import version
import json
from pathlib import Path
import urllib.parse
import urllib.request

import exchange_calendars as xc
import numpy as np
import pandas as pd

START = "2016-12-16"
END = "2026-12-15"
WARMUP = "2016-09-01"
PRICE = ["open", "high", "low", "close"]
OHLCV = [*PRICE, "volume"]
ACTIONS = ["distribution", "split_ratio"]
YF = "Yahoo Finance (yfinance)"
CHART = "Yahoo Finance (chart API)"
NASDAQ = "Nasdaq Historical Quotes"
CHART_URL = "https://query2.finance.yahoo.com/v8/finance/chart/SOXL"
NASDAQ_URL = "https://api.nasdaq.com/api/quote/SOXL/historical"


def exchange_calendar(start=WARMUP, end=END):
    later = pd.Timestamp(end) + pd.Timedelta(days=15)
    return xc.get_calendar("XNYS", start=start, end=later)


def get_json(base, params):
    url = base + "?" + urllib.parse.urlencode(params)
    request = urllib.request.Request(url, headers={
        "User-Agent": "Mozilla/5.0", "Accept": "application/json",
    })
    with urllib.request.urlopen(request, timeout=25) as response:
        return json.load(response)


def local_dates(epoch_seconds):
    return pd.to_datetime(epoch_seconds, unit="s", utc=True).tz_convert(
        "America/New_York").tz_localize(None).normalize()


def yahoo_yfinance(start, end):
    import yfinance as yf

    yf.set_tz_cache_location(str(Path(".yf-cache").resolve()))
    yf.config.debug.hide_exceptions = False
    raw = yf.Ticker("SOXL").history(
        start=start, end=str(end.date()), actions=True, auto_adjust=False,
        back_adjust=False, repair=False, keepna=True, timeout=15)
    if raw.empty:
        raise ValueError("yfinance returned no SOXL bars")
    raw.index = raw.index.tz_localize(None).normalize()
    raw = raw.rename(columns={"Adj Close": "adj_close", "Dividends": "distribution",
                              "Stock Splits": "split_ratio"})
    raw.columns = raw.columns.str.lower()
    if "capital gains" in raw:
        raw["distribution"] += raw["capital gains"]
    raw["split_ratio"] = raw.split_ratio.fillna(0).replace(0, 1)
    raw["distribution"] = raw.distribution.fillna(0)
    return raw[[*OHLCV, "adj_close", *ACTIONS]]


def yahoo_chart(start, end):
    response = get_json(CHART_URL, {
        "period1": int(pd.Timestamp(start, tz="UTC").timestamp()),
        "period2": int(end.tz_localize("UTC").timestamp()), "interval": "1d",
        "events": "div,splits", "includeAdjustedClose": "true",
    })["chart"]
    if response["error"] or not response["result"]:
        raise ValueError(f"Yahoo chart API error: {response['error']}")
    result = response["result"][0]
    if result["meta"]["symbol"] != "SOXL" or result["meta"]["currency"] != "USD":
        raise ValueError("Unexpected chart instrument or currency")
    frame = pd.DataFrame(result["indicators"]["quote"][0],
                         index=local_dates(result["timestamp"]))
    frame["adj_close"] = result["indicators"]["adjclose"][0]["adjclose"]
    frame["distribution"], frame["split_ratio"] = 0.0, 1.0
    events = result.get("events", {})
    for kind in ("dividends", "capitalGains"):
        for action in events.get(kind, {}).values():
            date = local_dates([action["date"]])[0]
            frame.loc[date, "distribution"] += action["amount"]
    for action in events.get("splits", {}).values():
        date = local_dates([action["date"]])[0]
        frame.loc[date, "split_ratio"] = action["numerator"] / action["denominator"]
    return frame


def nasdaq(start, end):
    response = get_json(NASDAQ_URL, {
        "assetclass": "etf", "fromdate": start, "todate": end, "limit": 5000,
    })
    result = response["data"]
    if result["symbol"] != "SOXL":
        raise ValueError("Unexpected Nasdaq instrument")
    data = pd.DataFrame(result["tradesTable"]["rows"])
    data.index = pd.to_datetime(data.pop("date"), format="%m/%d/%Y")
    return data[OHLCV].apply(lambda column: pd.to_numeric(
        column.str.replace(",", "", regex=False).str.replace("$", "", regex=False),
        errors="coerce"))


def valid_ohlcv(data):
    return (np.isfinite(data[OHLCV]).all(axis=1)
            & data[PRICE].gt(0).all(axis=1) & data.volume.gt(0)
            & (data.high >= data[["open", "close", "low"]].max(axis=1) - 1e-8)
            & (data.low <= data[["open", "close"]].min(axis=1) + 1e-8))


def verify_snapshot(data, calendar):
    expected = calendar.sessions_in_range(data.index[0], data.index[-1])
    if not data.index.equals(expected):
        raise ValueError("Historical bars must cover each exchange session exactly once")
    if not valid_ohlcv(data).all():
        raise ValueError("Malformed or missing OHLCV")
    if (not np.isfinite(data[ACTIONS]).all().all()
            or (data.split_ratio <= 0).any() or (data.distribution < 0).any()):
        raise ValueError("Missing or invalid split or distribution information")
    split_factor = data.split_ratio.iloc[::-1].cumprod().iloc[::-1] / data.split_ratio
    if not np.allclose(split_factor, data.future_split_factor):
        raise ValueError("Future split factors do not reconcile to split events")


def file_hash(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def fetch(snapshot, manifest, allow_partial=False, end=END, warmup=WARMUP):
    calendar = exchange_calendar(start=warmup, end=end)
    now = pd.Timestamp(datetime.now(timezone.utc))
    requested = calendar.sessions_in_range(warmup, end)
    expected = requested[calendar.schedule.loc[requested, "close"].le(now)]
    if expected.empty or expected[-1] < pd.Timestamp(START):
        raise ValueError("Requested period has no completed exchange sessions yet")
    stop = expected[-1] + pd.Timedelta(days=1)
    attempts, bars, actions = [], None, None

    for provider, loader in ((YF, yahoo_yfinance), (CHART, yahoo_chart)):
        try:
            received = loader(warmup, stop).sort_index()
            frame = received.reindex(expected)
            valid = valid_ohlcv(frame)
            attempts.append({"provider": provider, "valid_bars": int(valid.sum()),
                             "expected_bars": len(expected),
                             "invalid_or_absent_dates": [str(d.date()) for d in expected[~valid]]})
            if actions is None and not frame[ACTIONS].isna().any().any():
                actions = frame[[*ACTIONS, "adj_close"]].copy()
                action_source = provider
            if bars is None:
                bars = pd.DataFrame(np.nan, index=expected, columns=OHLCV)
                bars["bar_source"] = ""
            use = valid & bars.bar_source.eq("")
            bars.loc[use, OHLCV] = frame.loc[use, OHLCV]
            bars.loc[use, "bar_source"] = provider
            if bars.bar_source.ne("").all() and actions is not None:
                break
        except Exception as exc:
            attempts.append({"provider": provider, "error": f"{type(exc).__name__}: {exc}"})

    if bars is None or bars.bar_source.eq("").any() or actions is None:
        try:
            alternate = nasdaq(warmup, str(expected[-1].date())).sort_index()
            if bars is None:
                bars = pd.DataFrame(np.nan, index=expected, columns=OHLCV)
                bars["bar_source"] = ""
            alternate = alternate.reindex(expected)
            valid = valid_ohlcv(alternate)
            common = valid & bars.bar_source.ne("")
            if common.any():
                differences = (bars.loc[common, PRICE] - alternate.loc[common, PRICE]).abs()
                # Nasdaq displays fewer decimal places for some split-normalized prices.
                max_delta = float(differences.to_numpy().max())
                matching = int((differences.max(axis=1) <= 0.0051).sum())
                if matching / common.sum() < 0.95:
                    raise ValueError("Nasdaq and Yahoo overlap does not reconcile on price scale")
            else:
                max_delta, matching = None, 0
            use = valid & bars.bar_source.eq("")
            bars.loc[use, OHLCV] = alternate.loc[use, OHLCV]
            bars.loc[use, "bar_source"] = NASDAQ
            attempts.append({"provider": NASDAQ, "valid_bars": int(valid.sum()),
                             "bars_used": int(use.sum()), "price_overlap": int(common.sum()),
                             "price_overlap_within_0_0051": matching,
                             "max_overlap_price_difference": max_delta})
        except Exception as exc:
            attempts.append({"provider": NASDAQ, "error": f"{type(exc).__name__}: {exc}"})

    if bars is None or actions is None:
        raise RuntimeError("A complete corporate-action feed and valid prices are required. "
                           + json.dumps(attempts))
    missing = bars.index[bars.bar_source.eq("")]
    if len(missing) and not allow_partial:
        raise RuntimeError("Missing completed historical sessions. " + json.dumps(attempts))
    stop_missing = missing[0] if len(missing) else stop
    data = bars.loc[bars.index < stop_missing].join(actions)
    if data.empty or data.index[-1] < pd.Timestamp(START):
        raise RuntimeError("Insufficient contiguous bars from warmup through entry")
    data["action_source"] = action_source
    data["future_split_factor"] = data.split_ratio.iloc[::-1].cumprod().iloc[::-1] / data.split_ratio
    verify_snapshot(data, calendar)
    snapshot.parent.mkdir(parents=True, exist_ok=True)
    data.to_csv(snapshot, index_label="date")
    info = {
        "symbol": "SOXL", "requested_start": START, "requested_end_inclusive": end,
        "downloaded_utc": now.isoformat(), "first_bar": str(data.index[0].date()),
        "last_bar": str(data.index[-1].date()), "bar_counts": data.bar_source.value_counts().to_dict(),
        "action_source": action_source, "snapshot_sha256": file_hash(snapshot),
        "source_urls": {"Yahoo Finance": CHART_URL, NASDAQ: NASDAQ_URL},
        "provider_attempts": attempts,
        "data_units": "USD; provider split-normalized OHLC and distributions, not dividend-adjusted",
        "versions": {p: version(p) for p in ("yfinance", "pandas", "numpy", "exchange-calendars")},
    }
    manifest.parent.mkdir(parents=True, exist_ok=True)
    manifest.write_text(json.dumps(info, indent=2) + "\n")
    print(json.dumps(info, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=Path("data/historical_soxl.csv"))
    parser.add_argument("--manifest", type=Path, default=Path("data/provenance.json"))
    parser.add_argument("--end", default=END, help="Inclusive cutoff in YYYY-MM-DD format")
    parser.add_argument("--warmup", default=WARMUP, help="First requested history date in YYYY-MM-DD format")
    parser.add_argument("--allow-partial", action="store_true",
                        help="Allow a contiguous prefix if a completed session is unavailable")
    options = parser.parse_args()
    fetch(options.output, options.manifest, options.allow_partial, options.end, options.warmup)
