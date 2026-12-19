"""Build an offline, interactive research dashboard."""
from html import escape

import pandas as pd
import plotly.graph_objects as go
from plotly.offline import get_plotlyjs

from analysis import PRIMARY, with_initial

COLORS = dict(zip((s.name for s in PRIMARY), ("#a24d21", "#3866a1", "#08795f", "#6546a2")))
NAMES = list(COLORS)


def money(value):
    return "—" if pd.isna(value) else f"${value:,.0f}"


def percent(value):
    return "—" if pd.isna(value) else f"{value:.2%}"


def number(value):
    return "—" if pd.isna(value) else f"{value:.3f}"


def table(data, columns):
    headers = "".join(f"<th scope='col'>{escape(label)}</th>" for _, label, _ in columns)
    rows = []
    for _, row in data.iterrows():
        cells = "".join(f"<td>{escape(fmt(row[key]))}</td>" for key, _, fmt in columns)
        rows.append(f"<tr>{cells}</tr>")
    return f"<div class='table-wrap'><table><thead><tr>{headers}</tr></thead><tbody>{''.join(rows)}</tbody></table></div>"


def chart(figure, title, y_title, *, height=420, log=False, dates=True):
    figure.update_layout(
        template="plotly_white", height=height, autosize=True,
        font=dict(family="system-ui, sans-serif", color="#233143", size=13),
        title=dict(text=title, x=0.035, y=0.95),
        margin=dict(l=70, r=28, t=60, b=60),
        legend=dict(orientation="h", x=0, y=-0.16),
        paper_bgcolor="#ffffff", plot_bgcolor="#ffffff",
        yaxis=dict(title=y_title, type="log" if log else "linear", gridcolor="#e3e9e6"),
        xaxis=dict(gridcolor="#edf1ef"),
        hovermode=figure.layout.hovermode or "x unified",
    )
    if dates:
        figure.update_xaxes(type="date")
    return figure.to_html(full_html=False, include_plotlyjs=False,
                          config={"displaylogo": False, "responsive": True})


def lines(series_by_name, column, *, cash=False):
    fig = go.Figure()
    for name, data in series_by_name.items():
        values = data[column]
        fig.add_scatter(x=data.date, y=values, name=name, mode="lines",
                        line=dict(color=COLORS.get(name), width=2.1,
                                  shape="hv" if column == "baseline" else "linear"))
    fig.update_yaxes(rangemode="tozero" if cash else "normal", tickprefix="$")
    return fig


def signal_plot(history, trades):
    chart_data = history.loc[history.scenario == "Monthly CPT-C"]
    fig = go.Figure()
    fig.add_scatter(x=chart_data.date, y=chart_data.normalized_close, name="SOXL close",
                    mode="lines", line={"color": "#43536a", "width": 1.4})
    for i, name in enumerate(NAMES[:3]):
        own = trades.loc[(trades.scenario == name) & trades.event.eq("limit")]
        for side, color, symbol in (("buy", "#08795f", "triangle-up"),
                                    ("sell", "#a24d21", "triangle-down")):
            fills = own.loc[own.side.eq(side)]
            fig.add_scatter(x=fills.date, y=fills.normalized_price, mode="markers",
                            name=side.title(), visible=i == 2,
                            marker=dict(color=color, size=6, symbol=symbol, opacity=0.75),
                            customdata=fills[["quantity", "price", "phase"]],
                            hovertemplate=("%{y:$,.2f} split-normalized<br>"
                                           "%{customdata[0]:.4f} shares at "
                                           "%{customdata[1]:$,.4f}<br>%{customdata[2]}<extra></extra>"))
    buttons = []
    for i, name in enumerate(NAMES[:3]):
        mask = [True] + [j // 2 == i for j in range(6)]
        buttons.append(dict(label=name, method="update", args=[{"visible": mask}]))
    fig.update_layout(updatemenus=[dict(buttons=buttons, active=2, x=1, y=1.12,
                                        xanchor="right", yanchor="bottom")],
                      hovermode="closest")
    return fig


def render(data, manifest, history, ledger, summary, annual, stress, path):
    primary = summary.loc[summary.group == "primary"]
    portfolio = {}
    for name in NAMES:
        group = history.loc[history.scenario == name].copy()
        wealth = with_initial(group.set_index("date").wealth)
        group["drawdown"] = (wealth / wealth.cummax() - 1).to_numpy()[1:]
        portfolio[name] = group
    grouped = go.Figure()
    for name in NAMES:
        returns = annual.loc[annual.scenario == name]
        grouped.add_bar(name=name, x=returns.year.astype(str).to_list(), y=returns["return"],
                        marker_color=COLORS[name], hovertemplate="%{y:.1%}")
    grouped.update_layout(barmode="group")
    grouped.update_xaxes(type="category")
    grouped.update_yaxes(tickformat=".0%")
    drawdown = lines(portfolio, "drawdown")
    drawdown.update_yaxes(tickformat=".0%", tickprefix="")
    cadence = {}
    for name in ("Monthly CPT-C", "Quarterly CPT-C / buy-first", "Annual CPT-C / buy-first"):
        cadence[name] = history.loc[history.scenario == name]
    baseline = lines(cadence, "baseline")
    for trace, color in zip(baseline.data, ("#08795f", "#3866a1", "#a24d21")):
        trace.line.color = color
    history = history.copy()
    ledger = ledger.copy()
    history["normalized_close"] = history.close / history.date.map(data.future_split_factor)
    ledger["normalized_price"] = ledger.price / ledger.date.map(data.future_split_factor)
    signals = signal_plot(history, ledger)

    metric_cols = [
        ("name", "Strategy", str), ("final_portfolio", "Ending portfolio", money),
        ("total_wealth", "Total wealth", money), ("cagr", "CAGR", percent),
        ("max_drawdown", "Max drawdown", percent), ("sharpe", "Sharpe", number),
        ("sortino", "Sortino", number), ("withdrawals", "Withdrawn", money),
    ]
    stress_cols = [
        ("window", "Window", str), ("scenario", "Strategy", str),
        ("window_return", "Return", percent), ("max_drawdown", "Max drawdown", percent),
        ("trough_date", "Trough", date_label), ("recovery_date", "Recovered", date_label),
        ("peak_to_recovery_days", "Days from peak", lambda x: "—" if pd.isna(x) else str(int(x))),
    ]
    display_start = date_label(primary.actual_start.min())
    display_end = date_label(primary.actual_end.max())
    comparison = [
        ("Monthly CPT-C", "Ending wealth", "total_wealth", money),
        ("Buy and hold", "Ending wealth", "total_wealth", money),
        ("Monthly CPT-C", "Maximum drawdown", "max_drawdown", percent),
        ("Buy and hold", "Maximum drawdown", "max_drawdown", percent),
    ]
    cards = "".join(f"<article><span>{name} · {label}</span>"
                    f"<strong>{fmt(primary.set_index('name').loc[name, field])}</strong></article>"
                    for name, label, field, fmt in comparison)
    wealth = lines(portfolio, "wealth")
    equity = lines(portfolio, "equity")
    cash = lines(portfolio, "cash", cash=True)
    sections = {
        "Performance": (
            table(primary, metric_cols)
            + chart(wealth, "Total wealth including withdrawals", "Wealth")
            + chart(equity, "Portfolio equity", "Equity")
            + chart(equity, "Portfolio equity on a logarithmic scale", "Equity", log=True)
            + chart(drawdown, "Drawdown from prior wealth peak", "Drawdown")
            + chart(grouped, "Annual returns", "Return", dates=False)),
        "Positions and trades": (
            chart(baseline, "Active compounding baseline", "Baseline")
            + chart(cash, "Cash held at session close", "Cash")
            + chart(signals, "Executed CPT orders against split-normalized SOXL", "Price",
                    height=490)),
        "Stress windows": (
            "<p>Windows use closing wealth. The recovery column follows each in-window peak"
            " beyond the end of the window when needed.</p>"
            + (table(stress, stress_cols) if not stress.empty else "<p>No complete stress window.</p>")),
        "Sensitivity": "".join(
            f"<h2>{escape(title)}</h2>" + table(summary.loc[summary.group == group], metric_cols)
            for title, group in (
                ("Same-day order sequencing", "order"), ("Compounding cadence", "cadence"),
                ("Commissions and slippage", "cost"), ("Entry dates and multipliers", "starting date / multiplier"))),
    }
    tabs = "".join(f'<button type="button" id="tab-{i}" role="tab" aria-controls="panel-{i}" '
                   f'aria-selected="{str(i == 0).lower()}" tabindex="{0 if i == 0 else -1}">'
                   f'{escape(label)}</button>' for i, label in enumerate(sections))
    panels = "".join(f'<section id="panel-{i}" role="tabpanel" aria-labelledby="tab-{i}"'
                     f'{" hidden" if i else ""}>{content}</section>'
                     for i, content in enumerate(sections.values()))
    sources = ", ".join(f"{source} ({count:,} bars)"
                        for source, count in manifest["bar_counts"].items())
    html = f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>SOXL | Core Position Trading Research</title>
<style>
:root {{ font-family: system-ui, sans-serif; color: #162c26; background: #eff4f1; }}
body {{ margin: 0; }} main {{ max-width: 1220px; margin: auto; padding: 0 24px 38px; }}
header {{ margin: 0 -24px; padding: 42px 24px 52px; background: #142f27; color: white; }}
header p {{ color: #c8dfd4; margin: 8px 0 0; }}
h1 {{ font-size: clamp(1.8rem, 4vw, 3rem); margin: 0; letter-spacing: -.04em; }}
h2 {{ font-size: 1.22rem; margin: 26px 0 12px; }}
.cards {{ display: grid; grid-template-columns: repeat(auto-fit,minmax(180px,1fr)); gap: 12px; margin: -23px 0 20px; }}
article, .table-wrap, .js-plotly-plot {{ background: white; border: 1px solid #d7e4dc; border-radius: 12px; }}
article {{ padding: 14px 16px; }} article span {{ display: block; color: #465c52; font-size: .84rem; }}
article strong {{ display: block; margin-top: 4px; font-size: 1.56rem; font-variant-numeric: tabular-nums; }}
nav {{ display: flex; flex-wrap: wrap; gap: 8px; margin: 20px 0 14px; }}
button {{ border: 1px solid #b8c9bf; padding: 9px 13px; border-radius: 8px; background: #fff; color: #263f34; cursor: pointer; font: inherit; }}
button[aria-selected=true] {{ background: #205742; border-color: #205742; color: #fff; }}
.table-wrap {{ overflow: auto; margin-bottom: 16px; }} table {{ border-collapse: collapse; width: 100%; }}
th, td {{ text-align: right; white-space: nowrap; padding: 10px 13px; border-bottom: 1px solid #e8eeea; }}
th {{ color: #335548; font-size: .83rem; background: #f7faf8; }}
td {{ font-size: .87rem; font-variant-numeric: tabular-nums; }}
th:first-child, td:first-child {{ text-align: left; }} tr:last-child td {{ border-bottom: 0; }}
.js-plotly-plot {{ margin-bottom: 16px; }} footer {{ margin-top: 24px; color: #41564b; font-size: .87rem; }}
@media (max-width: 520px) {{ main {{ padding-left: 12px; padding-right: 12px; }} header {{ margin-left: -12px; margin-right: -12px; }} }}
</style><script>{get_plotlyjs()}</script></head>
<body><main>
<header><h1>SOXL Core Position Trading</h1><p>{display_start} to {display_end} · $20,000 initial capital</p></header>
<div class="cards">{cards}</div>
<nav aria-label="Backtest views" role="tablist">{tabs}</nav>
{panels}
<footer>Historical bars including ATR warmup from {escape(sources)}.
Daily OHLC cannot establish the sequence of intraday fills. Primary CPT scenarios evaluate favorable
opening gaps first, then give a buy priority when both orders touch intraday.</footer></main>
<script>
const tabs = Array.from(document.querySelectorAll('[role="tab"]'));
function select(tab) {{
  for (const candidate of tabs) {{
    const selected = candidate === tab;
    candidate.setAttribute('aria-selected', String(selected));
    candidate.tabIndex = selected ? 0 : -1;
    document.getElementById(candidate.getAttribute('aria-controls')).hidden = !selected;
  }}
  requestAnimationFrame(() => {{
    const panel = document.getElementById(tab.getAttribute('aria-controls'));
    for (const plot of panel.querySelectorAll('.js-plotly-plot')) Plotly.Plots.resize(plot);
  }});
}}
for (const [i, tab] of tabs.entries()) {{
  tab.addEventListener('click', () => select(tab));
  tab.addEventListener('keydown', (event) => {{
    const next = {{ArrowLeft: (i + tabs.length - 1) % tabs.length, ArrowRight: (i + 1) % tabs.length,
                  Home: 0, End: tabs.length - 1}}[event.key];
    if (next === undefined) return;
    event.preventDefault();
    select(tabs[next]);
    tabs[next].focus();
  }});
}}
</script></body></html>"""
    path.write_text(html, encoding="utf-8")


def date_label(date):
    return "—" if pd.isna(date) else pd.Timestamp(date).date().isoformat()
