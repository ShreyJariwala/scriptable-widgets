'use strict';
// Builds a self-contained chart.html (inline SVG drawn by src/chart_client.js, no network, no libraries).
const fs = require('fs');
const path = require('path');

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pct = (x, d = 1) => (Number.isFinite(x) ? `${(x * 100).toFixed(d)}%` : 'n/a');
const usd = (x) => (Number.isFinite(x) ? `$${x.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : 'n/a');
const num = (x) => (Number.isFinite(x) ? x.toFixed(2) : 'n/a');
const htmlTable = (head, rows, cap) => `<table><caption>${esc(cap)}</caption><thead><tr>${head.map((h) => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c, k) => (k === 0 ? `<th scope="row">${esc(c)}</th>` : `<td>${esc(c)}</td>`)).join('')}</tr>`).join('')}</tbody></table>`;

const STRESS_LABEL = { 'Q4 2018': 'Q4 2018', 'Covid crash (Feb-Apr 2020)': 'Covid', '2022': '2022', 'Apr 2025 tariff shock': 'Apr 2025', 'Jun-Dec 2026 slide': '2026 slide', '2011 summer sell-off': '2011', '2015-16 sell-off': '2015-16' };

const CSS = `
:root{color-scheme:light;--surface:#fff;--page:#f9f9f9;--ink:#191919;--ink2:#666;--grid:#e7e7e7;--axis:#c2c2c2;--band:rgba(25,25,25,.045);--shade:rgba(236,70,71,.10);
--s1:#257de0;--s2:#f47230;--s3:#00b894;--s4:#f2a600;--s5:#ee7fac;--s6:#008a17;--s7:#6a4ce2;--warnbg:#fff4d6;--warnink:#5c3d00;--ring:rgba(11,11,11,.10)}
@media (prefers-color-scheme:dark){:root{color-scheme:dark;--surface:#191919;--page:#0b0b0b;--ink:#efefef;--ink2:#9c9c9c;--grid:#303030;--axis:#474747;--band:rgba(255,255,255,.05);--shade:rgba(235,98,99,.16);
--s1:#338ced;--s2:#e76624;--s3:#00a888;--s4:#d28e05;--s5:#e24d8b;--s6:#0aac23;--s7:#9887ef;--warnbg:#3a2e0f;--warnink:#ffd98a;--ring:rgba(255,255,255,.10)}}
*{box-sizing:border-box}body{margin:0;background:var(--page);color:var(--ink);font:14px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:1100px;margin:0 auto;padding:20px 16px 60px}
h1{font-size:20px;margin:0 0 4px}h2{font-size:15px;margin:0 0 2px}.sub{color:var(--ink2);margin:0 0 12px}
.banner{background:var(--warnbg);color:var(--warnink);border-radius:8px;padding:10px 12px;margin:0 0 14px;font-size:13px}
.banner b{font-weight:600}
.card{background:var(--surface);border:1px solid var(--ring);border-radius:10px;padding:14px 12px 8px;margin:0 0 14px}
.card p.note{color:var(--ink2);font-size:12.5px;margin:2px 0 6px}
#presets{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 12px}
#presets button{font:inherit;font-size:13px;color:var(--ink);background:var(--surface);border:1px solid var(--axis);border-radius:6px;padding:4px 10px;cursor:pointer}
#presets button:hover{background:var(--band)}#presets button[aria-pressed=true]{border-color:var(--s1);box-shadow:inset 0 0 0 1px var(--s1);font-weight:600}
.legend{display:flex;flex-wrap:wrap;gap:4px 16px;color:var(--ink2);font-size:12.5px;margin:4px 0 2px}.lg{white-space:nowrap}
.lgkey{display:inline-block;width:18px;height:0;border-top:3px solid;vertical-align:middle;margin-right:2px}
.lgkey.dash{border-top-style:dashed}#lg-stack .lgkey{width:12px;height:12px;border:0;border-radius:2px;vertical-align:-1px}
.lgkey.s1,.tipkey.s1{border-color:var(--s1);background:var(--s1)}.lgkey.s2{border-color:var(--s2);background:var(--s2)}.lgkey.s3{border-color:var(--s3);background:var(--s3)}.lgkey.s4{border-color:var(--s4);background:var(--s4)}
.lgkey.s5{background:var(--s5)}.lgkey.s6{background:var(--s6)}.lgkey.s7{background:var(--s7)}
.lgkey:not(.dash){background:transparent}#lg-stack .lgkey.s5{background:var(--s5)}#lg-stack .lgkey.s6{background:var(--s6)}#lg-stack .lgkey.s7{background:var(--s7)}
.lgkey.dash{background:transparent}
svg{display:block;width:100%;height:auto;overflow:visible}
.grid{stroke:var(--grid);stroke-width:1}.axis{stroke:var(--axis);stroke-width:1}.tick{fill:var(--ink2);font-size:11px;font-variant-numeric:tabular-nums}
.band{fill:var(--band)}.bandlbl{fill:var(--ink2);font-size:10.5px;paint-order:stroke;stroke:var(--surface);stroke-width:3px}.shade{fill:var(--shade)}
.ref{stroke:var(--ink2);stroke-width:1;stroke-dasharray:3 4;opacity:.8}.reflbl{fill:var(--ink2);font-size:10.5px;paint-order:stroke;stroke:var(--surface);stroke-width:3px}
.line{fill:none;stroke-width:2;stroke-linejoin:round;stroke-linecap:round}.line.dash{stroke-dasharray:6 4}
.line.s1{stroke:var(--s1)}.line.s2{stroke:var(--s2)}.line.s3{stroke:var(--s3)}.line.s4{stroke:var(--s4)}
.dot{stroke:var(--surface);stroke-width:2}.dot.s1{fill:var(--s1)}.dot.s2{fill:var(--s2)}.dot.s3{fill:var(--s3)}.dot.s4{fill:var(--s4)}
.endlbl{fill:var(--ink);font-size:11.5px;font-variant-numeric:tabular-nums}
.area{stroke:var(--surface);stroke-width:2;stroke-linejoin:round}.area.s5{fill:var(--s5)}.area.s6{fill:var(--s6)}.area.s7{fill:var(--s7)}
.xh{stroke:var(--ink2);stroke-width:1}rect:focus{outline:2px solid var(--s1);outline-offset:-2px}
#tip{position:absolute;display:none;pointer-events:none;background:var(--surface);color:var(--ink);border:1px solid var(--axis);border-radius:8px;padding:8px 10px;font-size:12.5px;box-shadow:0 4px 14px rgba(0,0,0,.18);z-index:5;min-width:170px}
.tipdate{color:var(--ink2);margin-bottom:4px;font-variant-numeric:tabular-nums}.tiprow{display:flex;align-items:center;gap:6px;white-space:nowrap}
.tipkey{display:inline-block;width:12px;height:3px;border-radius:2px}.tipkey.s2{background:var(--s2)}.tipkey.s3{background:var(--s3)}.tipkey.s4{background:var(--s4)}.tipkey.s5{background:var(--s5)}.tipkey.s6{background:var(--s6)}.tipkey.s7{background:var(--s7)}
.tipname{color:var(--ink2)}.tipextra{color:var(--ink2);margin-top:3px}
table{border-collapse:collapse;width:100%;font-size:12.5px;margin:6px 0 12px;font-variant-numeric:tabular-nums}caption{text-align:left;font-weight:600;padding:6px 0;font-size:13px}
th,td{padding:5px 8px;border-bottom:1px solid var(--grid);text-align:right;white-space:nowrap}th[scope=row],thead th:first-child{text-align:left}thead th{color:var(--ink2);font-weight:500}
.tw{overflow-x:auto}details summary{cursor:pointer;color:var(--ink2);padding:6px 0}
footer{color:var(--ink2);font-size:12px;margin-top:12px}
`;

function buildChartHtml({ title, banner, bars, res, bh, st, series, stress, generatedAt, dataLabel, symbol }) {
  const idxOf = (d, dir) => { // first index on/after d (dir>0) or last index on/before d (dir<0)
    if (dir > 0) { for (let i = 0; i < bars.length; i++) if (bars[i].date >= d) return i; return bars.length - 1; }
    for (let i = bars.length - 1; i >= 0; i--) if (bars[i].date <= d) return i; return 0;
  };
  const round = (a, d = 4) => a.map((v) => +v.toFixed(d));
  const data = {
    capital: res.config.capital,
    dates: bars.map((b) => b.date),
    strat: round(res.days.map((d) => d.equity)), exb: round(res.days.map((d) => d.equityExBanked)),
    bh: round(bh.map((d) => d.equity)), st: round(st.map((d) => d.equity)),
    pos: round(res.days.map((d) => d.shares * d.close)), ocr: round(res.days.map((d) => d.ocr)), banked: round(res.days.map((d) => d.banked)),
    shares: round(res.days.map((d) => d.shares), 6), health: round(res.days.map((d) => d.health), 5),
    stress: stress.filter((s) => s.covered).map((s) => ({ label: STRESS_LABEL[s.name] || s.name, i0: idxOf(s.from, 1), i1: idxOf(s.to, -1) })),
  };
  const headRows = series.map(({ name, m }) => [name, usd(m.finalEquity), pct(m.totalReturn), pct(m.cagr), pct(m.maxDrawdown.depth), pct(m.volatility), num(m.sharpe), `${pct(m.worstDay.ret)} ${m.worstDay.date}`]);
  const years = series[0].m.calendarYears.map((y) => y.year + (y.partial ? '*' : ''));
  const yearRows = years.map((y, k) => [y, ...series.slice(0, 4).map(({ m }) => pct(m.calendarYears[k].ret))]);
  const stressRows = stress.filter((s) => s.covered).map((s) => [s.name, `${s.from} to ${s.to}`, pct(s.priceChange), pct(s.strategy), pct(s.buyHold), pct(s.staticSplit), pct(s.strategyMaxDD), pct(s.minHealth, 0)]);
  const last = res.days[res.days.length - 1];
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  const SYM = symbol || 'SOXL';
  const client = fs.readFileSync(path.join(__dirname, 'chart_client.js'), 'utf8').split('SOXL').join(SYM);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>${CSS}</style></head><body><main>
<h1>${esc(title)}</h1>
<p class="sub">${esc(dataLabel)} &middot; $${data.capital} start, $${res.config.baseline} of shares plus $${data.capital - res.config.baseline} cash reserve &middot; generated ${esc(generatedAt)}</p>
${banner ? `<div class="banner" role="note"><b>Read first.</b> ${esc(banner)}</div>` : ''}
<div id="presets" role="group" aria-label="Date range"></div>
<section class="card"><h2>Account value, $100 start</h2><p class="note">Log scale, so equal slopes mean equal percentage moves. Shaded bands are stress windows. The strategy line counts income banked outside the account; the account-only line does not.</p><div class="legend" id="lg-lines"></div><div id="p-equity"></div></section>
<section class="card"><h2>Drawdown from the running peak</h2><p class="note">How far each line sits below its own best value so far.</p><div id="p-dd"></div></section>
<section class="card"><h2>Cash reserve health</h2><p class="note">H is cash divided by the $${res.config.baseline} target, capped at 100%. Below 35% buys shrink; below 50% no income is banked. At the end: ${pct(last.health, 1)}.</p><div id="p-health"></div></section>
<section class="card"><h2>Where the strategy's money sits</h2><p class="note">Stacked dollars: shares at market value, cash waiting to buy, and income taken out of the account. The top edge is the strategy line above.</p><div class="legend" id="lg-stack"></div><div id="p-stack"></div></section>
<section class="card"><h2>The numbers behind the charts</h2>
<div class="tw">${htmlTable(['Series', 'Final equity', 'Total return', 'CAGR', 'Max drawdown', 'Volatility', 'Sharpe', 'Worst day'], headRows, 'Headline metrics')}</div>
<div class="tw">${htmlTable(['Year', ...series.slice(0, 4).map((s) => s.name)], yearRows, 'Calendar-year returns (* partial year)')}</div>
<div class="tw">${htmlTable(['Window', 'Covered', `${symbol || 'SOXL'} price`, 'Strategy', 'Buy & hold', 'Static 50/50', 'Strategy max DD', 'Min health'], stressRows, 'Stress windows (analyst-chosen bounds)')}</div></section>
<footer>Price-only model of the card's rules; see SPEC.md and report.md for assumptions and caveats. Not financial advice. Hover or focus a chart and use the arrow keys to read exact values.</footer>
</main><div id="tip" role="status"></div>
<script>window.__DATA__=${json};</script><script>${client}</script></body></html>`;
}

module.exports = { buildChartHtml, CSS, esc, pct, usd, num, htmlTable, STRESS_LABEL };
