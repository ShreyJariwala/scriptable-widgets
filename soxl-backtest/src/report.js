'use strict';
// Markdown report. Table-first; every number comes from a computed object, nothing is typed in by hand.

const pct = (x, d = 1) => (Number.isFinite(x) ? `${(x * 100).toFixed(d)}%` : 'n/a');
const usd = (x, d = 2) => (Number.isFinite(x) ? `$${x.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })}` : 'n/a');
const num = (x, d = 2) => (Number.isFinite(x) ? x.toFixed(d) : 'n/a');
const table = (head, rows) => [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n');

function headline(items) {
  const rows = items.map(({ name, m }) => [
    name, usd(m.finalEquity), pct(m.totalReturn), pct(m.cagr), pct(m.maxDrawdown.depth), pct(m.volatility), num(m.sharpe), num(m.sortino),
    `${pct(m.worstDay.ret)} (${m.worstDay.date})`,
  ]);
  return table(['Series', 'Final equity', 'Total return', 'CAGR', 'Max drawdown', 'Volatility', 'Sharpe', 'Sortino', 'Worst day'], rows);
}

function drawdownTable(items) {
  const rows = items.map(({ name, m }) => {
    const d = m.maxDrawdown;
    return [name, pct(d.depth), d.peakDate, d.troughDate, (d.depth === 0 ? 'no drawdown' : d.recoveryDate || 'not recovered'), String(d.calendarDaysPeakToTrough), d.calendarDaysPeakToTrough === 0 && d.depth === 0 ? 'n/a' : d.calendarDaysTroughToRecovery === null ? 'n/a' : String(d.calendarDaysTroughToRecovery)];
  });
  return table(['Series', 'Depth', 'Peak', 'Trough', 'Recovered', 'Days peak to trough', 'Days trough to recovery'], rows);
}

function yearTable(items) {
  const years = items[0].m.calendarYears.map((y) => y.year);
  const rows = years.map((y, k) => {
    const partial = items[0].m.calendarYears[k].partial ? '*' : '';
    return [`${y}${partial}`, ...items.map(({ m }) => pct(m.calendarYears[k].ret))];
  });
  return table(['Year', ...items.map((i) => i.name)], rows);
}

function stressTableMd(rows, symbol) {
  const out = rows.map((r) => r.covered
    ? [r.name, `${r.from} to ${r.to}${r.partial ? ' (partial)' : ''}`, pct(r.priceChange), pct(r.strategy), pct(r.buyHold), pct(r.staticSplit), pct(r.strategyMaxDD), pct(r.minHealth, 0), pct(r.endHealth, 0), String(r.fills)]
    : [r.name, `${r.from} to ${r.to}`, 'not in data', '', '', '', '', '', '', '']);
  return table(['Window', 'Covered', `${symbol || 'SOXL'} price`, 'Strategy', 'Buy & hold', 'Static 50/50', 'Strategy max DD in window', 'Min health', 'End health', 'Fills'], out);
}

function oatTable(rows) {
  const base = rows[0];
  return table(['Parameter', 'Value', 'Final equity', 'vs base', 'CAGR', 'Max DD', 'Sharpe', 'Buys', 'Sells', 'Min H', 'Banked'],
    rows.map((r) => [r.param, String(r.value), usd(r.finalEquity), r === base ? '' : `${r.finalEquity >= base.finalEquity ? '+' : ''}${usd(r.finalEquity - base.finalEquity)}`,
      pct(r.cagr), pct(r.maxDD), num(r.sharpe), String(r.buys), String(r.sells), pct(r.minH, 0), usd(r.banked)]));
}

function rollingTable(sum) {
  return table(['Horizon', 'Windows', 'Start dates', 'Beat buy & hold', 'Beat static 50/50', 'Strategy lost money', 'Buy & hold lost money', 'Strategy final (min / median / max)', 'Buy & hold final (min / median / max)', 'Ratio vs buy & hold (min / median / max)', 'Worst DD strategy / B&H'],
    sum.filter((s) => s.windows).map((s) => [`${s.horizon}y`, String(s.windows), `${s.firstStart} to ${s.lastStart}`, pct(s.beatBuyHold, 0), pct(s.beatStatic, 0), pct(s.lostMoney, 0), pct(s.buyHoldLostMoney, 0),
      `${usd(s.strategyFinal.min)} / ${usd(s.strategyFinal.median)} / ${usd(s.strategyFinal.max)}`,
      `${usd(s.buyHoldFinal.min)} / ${usd(s.buyHoldFinal.median)} / ${usd(s.buyHoldFinal.max)}`,
      `${num(s.ratioVsBuyHold.min)} / ${num(s.ratioVsBuyHold.median)} / ${num(s.ratioVsBuyHold.max)}`,
      `${pct(s.worstDD.strategy)} / ${pct(s.worstDD.buyHold)}`]));
}

function buildReport(R) {
  const L = [];
  const push = (...a) => L.push(...a);
  push(`# ${R.title}`, '');
  if (R.banner) push(`> **${R.banner}**`, '');
  push(`Generated ${R.generatedAt}. Price-only model of the card's rules (see SPEC.md). Not financial advice.`, '');

  push('## 1. Headline', '', headline(R.series), '', '"Strategy" counts income banked outside the account at 0% interest. "Strategy ex-banked" is the account alone. "Static 50/50" opens like the strategy and never trades, which isolates what the trading adds.', '');
  push('## 2. Drawdowns', '', drawdownTable(R.series), '');
  const s = R.stats;
  push('## 3. How the strategy behaved', '', table(['Measure', 'Value'], [
    ['Buys / sells', `${s.buys} / ${s.sells}`],
    ['Shares bought / sold', `${num(s.sharesBought, 3)} / ${num(s.sharesSold, 3)}`],
    ['Average / minimum health H', `${pct(s.avgHealth, 1)} / ${pct(s.minHealth, 1)}`],
    ['Days with H below 35% (buys shrinking)', pct(s.shareDaysHealthBelow35, 1)],
    ['Days with H below 50% (no income)', pct(s.shareDaysHealthBelow50, 1)],
    ['Income banked in total', usd(s.incomeBanked)],
    ['Final shares / cash (OCR) / health', `${num(s.finalShares, 4)} / ${usd(s.finalCash)} / ${pct(s.finalHealth, 1)}`],
  ]), '');
  push('## 4. Calendar-year returns', '', yearTable(R.series), '', '`*` partial year.', '');
  push('## 5. Stress windows', '', 'Window bounds were picked by the analyst, not read from a data source. Strategy and benchmark returns are inside the window of the full-history run (the account carries whatever state it had entering).', '', stressTableMd(R.stress, R.symbol), '');
  push('## 6. Fill-order and slippage variants', '', R.fillTable, '');
  push('## 7. One-parameter-at-a-time sensitivity', '', oatTable(R.oat), '');
  const g = R.gridSummary;
  push(`## 8. Full grid (${g.runs} runs)`, '', table(['Measure', 'Value'], [
    ['Final equity min / p10 / median / p90 / max', `${usd(g.finalEquity.min)} / ${usd(g.finalEquity.p10)} / ${usd(g.finalEquity.median)} / ${usd(g.finalEquity.p90)} / ${usd(g.finalEquity.max)}`],
    ['Max drawdown worst / median / best', `${pct(g.maxDD.worst)} / ${pct(g.maxDD.median)} / ${pct(g.maxDD.best)}`],
    ['Share of runs ending above buy & hold', pct(g.shareBeatingBuyAndHold, 0)],
    ['Runs that never traded (opening allocation only)', `${g.zeroTradeRuns} of ${g.runs} (${pct(g.zeroTradeShare, 0)}). In whole-share mode a $50 baseline cannot afford an order once the price is more than a few dollars.`],
    ['Share above buy & hold, trading runs only', pct(g.shareBeatingBuyAndHoldAmongTrading, 0) + ` of ${g.tradingRuns}`],
    ['Worst run that traded', g.worstRun ? `${usd(g.worstRun.finalEquity)}: ${JSON.stringify(g.worstRun.cfg)}` : 'n/a'],
    ['Best run that traded', g.bestRun ? `${usd(g.bestRun.finalEquity)}: ${JSON.stringify(g.bestRun.cfg)}` : 'n/a'],
  ]), '', 'Per-run rows are in `sensitivity_grid.csv`.', '');
  push('## 9. Rolling starts (quarterly, fresh $100 each time)', '');
  const rs = R.rollingSummary.filter((x) => x.windows);
  if (rs.length) push(rollingTable(R.rollingSummary), '', 'Per-window rows are in `rolling_windows.csv`. Windows overlap heavily, so they are not independent observations.', '');
  else push('No full-length windows: the data is shorter than every horizon tested (3y, 5y).', '');
  push('## 10. Data and provenance', '', R.dataSection, '');
  push('## 11. Assumptions and caveats', '', ...R.caveats.map((c) => `- ${c}`), '');
  return L.join('\n');
}

module.exports = { buildReport, pct, usd, num, table };
