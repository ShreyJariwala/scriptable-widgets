'use strict';
// "If you put $100 in on day one" page: plain-language companion to chart.html.
const fs = require('fs');
const path = require('path');
const { CSS, esc, pct, htmlTable, STRESS_LABEL } = require('./chart');
const { runBacktest, atrSeries } = require('./engine');

const usd = (x) => `$${x.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function extremes(vals, dates) {
  let pi = 0, ti = 0;
  vals.forEach((v, i) => { if (v > vals[pi]) pi = i; if (v < vals[ti]) ti = i; });
  return { peak: vals[pi], peakDate: dates[pi], low: vals[ti], lowDate: dates[ti], end: vals[vals.length - 1] };
}

function buildInvestHtml({ title, banner, bars, res, bh, stress, generatedAt, dataLabel }) {
  const c = res.config, days = res.days, dates = bars.map((b) => b.date);
  const init = res.fills[0], last = days[days.length - 1];
  const st = extremes(days.map((d) => d.equity), dates), ac = extremes(days.map((d) => d.equityExBanked), dates), bhx = extremes(bh.map((d) => d.equity), dates);
  const reg = res.fills.filter((f) => f.side !== 'init');
  const notional = reg.map((f) => f.qty * f.price).sort((a, b) => a - b);
  const years = (bars.length - 1) / 252;
  const whole = runBacktest(bars, { ...(res.userCfg || {}), rounding: 'whole' });
  const wl = whole.days[whole.days.length - 1], wFills = whole.fills.filter((f) => f.side !== 'init').length;

  const atrPct = atrSeries(bars, c.atrWindow, c.atrMethod).map((a, i) => a / bars[i].close).filter(Number.isFinite).sort((a, b) => a - b);
  const q = (p) => `${(atrPct[Math.floor(p * (atrPct.length - 1))] * 100).toFixed(0)}%`;
  const yearEnds = [];
  days.forEach((d, i) => { if (i === days.length - 1 || d.date.slice(0, 4) !== days[i + 1].date.slice(0, 4)) yearEnds.push(i); });
  const yrRows = yearEnds.map((i) => [days[i].date, usd(days[i].equity), usd(days[i].equityExBanked), usd(days[i].banked), usd(bh[i].equity), usd(c.capital)]);
  const momentRows = [
    ['Strategy, incl. banked income', usd(st.peak), st.peakDate, usd(st.low), st.lowDate, usd(st.end)],
    ['Strategy, account only', usd(ac.peak), ac.peakDate, usd(ac.low), ac.lowDate, usd(ac.end)],
    ['Buy and hold SOXL', usd(bhx.peak), bhx.peakDate, usd(bhx.low), bhx.lowDate, usd(bhx.end)],
  ];

  const data = {
    capital: c.capital, linear: true, split: true, dates,
    strat: days.map((d) => +d.equity.toFixed(4)), exb: days.map((d) => +d.equityExBanked.toFixed(4)), bh: bh.map((d) => +d.equity.toFixed(4)),
    st: days.map(() => c.capital), // plotted as the "keep it in cash" line
    pos: days.map((d) => +(d.shares * d.close).toFixed(4)), ocr: days.map((d) => +d.ocr.toFixed(4)), banked: days.map((d) => +d.banked.toFixed(4)),
    shares: days.map((d) => +d.shares.toFixed(6)), health: days.map((d) => +d.health.toFixed(5)),
    stress: stress.filter((s) => s.covered).map((s) => ({ label: STRESS_LABEL[s.name] || s.name, i0: dates.findIndex((d) => d >= s.from), i1: dates.length - 1 - [...dates].reverse().findIndex((d) => d <= s.to) })),
  };
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  const client = fs.readFileSync(path.join(__dirname, 'chart_client.js'), 'utf8')
    .replace("name: 'Static 50/50, never trades', short: 'Static 50/50', cls: 's4', dash: true", "name: 'Keep the $100 in cash', short: 'Cash', cls: 's4', dash: true")
    .replace("name: 'Strategy (incl. banked income)', short: 'Strategy'", "name: 'Strategy: account plus banked income', short: 'Strategy'")
    .replace("name: 'Strategy ex-banked (account only)', short: 'Account only'", "name: 'Strategy: money still in the account', short: 'In account'")
    .replace("name: 'SOXL buy & hold', short: 'Buy & hold'", "name: 'Just buy SOXL and hold', short: 'Buy & hold'");
  const EXTRA = `.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:12px;margin:0 0 14px}
.big{font-size:34px;font-weight:650;line-height:1.1;margin:2px 0 4px;font-variant-numeric:tabular-nums}.cardh{color:var(--ink2);font-size:12.5px;margin:0}.small{color:var(--ink2);font-size:12.5px;margin:0}
.tag{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:6px}ul.pts{margin:6px 0 4px;padding-left:18px}ul.pts li{margin:4px 0}`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>${CSS}${EXTRA}</style></head><body><main>
<h1>${esc(title)}</h1>
<p class="sub">${esc(dataLabel)} &middot; generated ${esc(generatedAt)}</p>
${banner ? `<div class="banner" role="note"><b>Read first.</b> ${esc(banner)}</div>` : ''}
<section class="card"><h2>Day one</h2><p class="note">${esc(days[0].date)}: of your $${c.capital}, $${c.baseline} buys ${init.qty.toFixed(2)} shares at $${init.price.toFixed(2)} and $${(c.capital - c.baseline)} stays in cash to buy dips with. From then on the rules buy more when price falls about two ATRs below the level where your shares are worth $${c.baseline}, sell a little when it rises half an ATR above it (an ATR is the typical daily price range; for this fund it was about ${q(0.5)} of the price, from ${q(0.1)} in calm stretches to ${q(0.9)} in rough ones), and take part of each sale out of the account as income.</p></section>
<div class="cards">
<section class="card"><p class="cardh"><span class="tag" style="background:var(--s1)"></span>The strategy, after ${years.toFixed(1)} years</p><div class="big">${usd(st.end)}</div><p class="small">${usd(ac.end)} still in the account (${last.shares.toFixed(2)} shares and ${usd(last.ocr)} cash) plus ${usd(last.banked)} taken out as income.</p></section>
<section class="card"><p class="cardh"><span class="tag" style="background:var(--s2)"></span>Just buy SOXL and hold</p><div class="big">${usd(bhx.end)}</div><p class="small">It was worth ${usd(bhx.peak)} on ${bhx.peakDate}, and ${usd(bhx.low)} at its lowest (${bhx.lowDate}).</p></section>
<section class="card"><p class="cardh"><span class="tag" style="background:var(--s4)"></span>Keep it in cash</p><div class="big">${usd(c.capital)}</div><p class="small">No growth, no risk, no interest assumed.</p></section>
</div>
<div id="presets" role="group" aria-label="Date range"></div>
<section class="card"><h2>The strategy: what your $100 became</h2><p class="note">Plain dollars, so this is what you would have seen in your account. The scale tops out near ${usd(Math.ceil(st.peak / 100) * 100)}. Hover to read any day.</p><div class="legend" id="lg-lines"></div><div id="p-equity"></div></section>
<section class="card"><h2>Just buying SOXL: the same $100</h2><p class="note">Different scale: this one goes up to ${usd(Math.ceil(bhx.peak / 1000) * 1000)}, so the strategy would be a flat line near the bottom. Buy and hold climbs far higher and falls far further.</p><div class="legend" id="lg-bh"></div><div id="p-bh"></div></section>
<section class="card"><h2>Where the strategy's money was</h2><p class="note">Purple is shares, green is cash waiting to buy, pink is income already taken out of the account.</p><div class="legend" id="lg-stack"></div><div id="p-stack"></div></section>
<section class="card"><h2>Your $100 at each year end</h2><div class="tw">${htmlTable(['Date', 'Strategy total', 'of which in account', 'of which banked', 'Buy and hold', 'Cash'], yrRows, 'Dollar value at the last trading day of each year')}</div>
<div class="tw">${htmlTable(['Series', 'Best', 'On', 'Worst', 'On', 'End'], momentRows, 'Best and worst moments')}</div></section>
<section class="card"><h2>Before treating this as a plan</h2><ul class="pts">
<li><b>It trades constantly in tiny amounts.</b> ${reg.length} trades in ${years.toFixed(1)} years, about ${Math.round(reg.length / years)} a year. The typical trade is ${usd(notional[notional.length >> 1])}, the largest ${usd(notional[notional.length - 1])}, and ${notional.filter((x) => x < 0.1).length} are under 10 cents. That only works with fractional shares and no cost per trade.</li>
<li><b>Without fractional shares it barely trades.</b> Whole shares only: you would buy ${whole.fills[0].qty} shares on day one, make ${wFills} trades in ${years.toFixed(1)} years, and end with ${usd(wl.equity)} (${usd(wl.equityExBanked)} in the account), with a worst fall of ${pct(require('./metrics').computeMetrics(whole.days.map((d) => ({ date: d.date, equity: d.equity })), c.capital).maxDrawdown.depth)}.</li>
<li><b>The income is not growth.</b> ${usd(last.banked)} of the ${usd(st.end)} is cash taken out and left idle at 0% interest. The account itself fell to ${usd(ac.low)} (${ac.lowDate}) and ends at ${usd(ac.end)}.</li>
<li><b>Not modelled:</b> taxes on each sale, trading costs, dividends, and the chance that a limit order does not fill when price merely touches it.</li>
<li><b>One starting date.</b> This is what starting on ${esc(dates[0])} would have done. Another start date gives a different answer; chart.html and report.md show rolling starts.</li>
</ul></section>
<footer>Price-only model of the card's rules; see SPEC.md and report.md. Not financial advice. The data is provisional, see the note at the top.</footer>
</main><div id="tip" role="status"></div>
<script>window.__DATA__=${json};</script><script>${client}</script></body></html>`;
}

module.exports = { buildInvestHtml };
