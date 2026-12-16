'use strict';
// "If you put $100 in" page. Self-contained: embeds the price bars and the engine itself, so picking a
// different start date re-runs the real strategy in the browser. No network, no libraries.
const fs = require('fs');
const path = require('path');
const { CSS, esc, STRESS_LABEL } = require('./chart');
const { STRESS_WINDOWS } = require('./rolling');
const { computeStory } = require('./invest_calc');

const read = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');

const EXTRA = `.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:12px;margin:0 0 14px}
.big{font-size:34px;font-weight:650;line-height:1.1;margin:2px 0 4px;font-variant-numeric:tabular-nums}.cardh{color:var(--ink2);font-size:12.5px;margin:0}.small{color:var(--ink2);font-size:12.5px;margin:0}
.tag{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:6px}ul.pts{margin:6px 0 4px;padding-left:18px}ul.pts li{margin:4px 0}
.picker{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;margin:0 0 6px}.picker label{font-weight:600}
#start{font:inherit;color:var(--ink);background:var(--surface);border:1px solid var(--axis);border-radius:6px;padding:5px 8px}
#chips{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0 4px}
#chips button{font:inherit;font-size:13px;color:var(--ink);background:var(--surface);border:1px solid var(--axis);border-radius:6px;padding:4px 10px;cursor:pointer}
#chips button:hover{background:var(--band)}#chips button[aria-pressed=true]{border-color:var(--s1);box-shadow:inset 0 0 0 1px var(--s1);font-weight:600}
#startmsg{color:var(--warnink);background:var(--warnbg);border-radius:6px;padding:0;font-size:12.5px;margin:4px 0 0}#startmsg:not(:empty){padding:6px 10px}
.bar{fill:var(--s5);stroke:var(--surface);stroke-width:1}.bar.partial{opacity:.55}.incomebig{font-size:40px;font-weight:650;margin:0;font-variant-numeric:tabular-nums}
.incomewrap{display:grid;grid-template-columns:minmax(220px,1fr) 2fr;gap:8px 24px;align-items:start}@media(max-width:760px){.incomewrap{grid-template-columns:1fr}}
.incomewrap p{margin:6px 0}noscript{display:block;background:var(--warnbg);color:var(--warnink);padding:10px;border-radius:8px}`;

function buildInvestHtml({ title, banner, bars, cfg, generatedAt, dataLabel, symbol }) {
  const SYM = symbol || 'SOXL';
  const defs = STRESS_WINDOWS.map((s) => ({ label: STRESS_LABEL[s.name] || s.name, from: s.from, to: s.to }));
  const first = computeStory(bars, 0, cfg, defs);
  const initial = { capital: first.capital, linear: true, split: true, ...first.series };
  const safe = (o) => JSON.stringify(o).replace(/</g, '\\u003c');
  const barsCompact = bars.map((b) => [b.date, b.open, b.high, b.low, b.close, b.shareScale === undefined ? 1 : b.shareScale]);

  // the pure modules, wrapped so `require('./engine')` etc. resolve inside the page
  const bundle = `var __mods={};function __def(n,f){var m={exports:{}};f(m,m.exports,function(r){return __mods[r.replace('./','')];});__mods[n]=m.exports;}
__def('engine',function(module,exports,require){${read('engine.js')}});
__def('metrics',function(module,exports,require){${read('metrics.js')}});
__def('invest_calc',function(module,exports,require){${read('invest_calc.js')}});`;
  const chartClient = read('chart_client.js')
    .replace("name: 'Static 50/50, never trades', short: 'Static 50/50', cls: 's4', dash: true", "name: 'Keep the $100 in cash', short: 'Cash', cls: 's4', dash: true")
    .replace("name: 'Strategy (incl. banked income)', short: 'Strategy'", "name: 'Strategy: account plus banked income', short: 'Strategy'")
    .replace("name: 'Strategy ex-banked (account only)', short: 'Account only'", "name: 'Strategy: money still in the account', short: 'In account'")
    .replace("name: 'SOXL buy & hold', short: 'Buy & hold'", `name: 'Just buy ${SYM} and hold', short: 'Buy & hold'`)
    .split('SOXL').join(SYM);

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>${CSS}${EXTRA}</style></head><body><main>
<h1>If you put $${first.capital} in on <span id="h1date">${esc(first.startDate)}</span></h1>
<p class="sub" id="sub">${esc(dataLabel)} &middot; generated ${esc(generatedAt)}</p>
${banner ? `<div class="banner" role="note"><b>Read first.</b> ${esc(banner)}</div>` : ''}
<noscript>This page runs the strategy in your browser, so it needs JavaScript turned on.</noscript>
<section class="card"><h2>Pick your start date</h2>
<div class="picker"><label for="start">Start date</label><input id="start" type="date"><span class="small">The strategy restarts with a fresh $${first.capital} on that day and runs to the end of the data.</span></div>
<div id="chips" role="group" aria-label="Quick start dates"></div><div id="startmsg" role="status"></div></section>
<section class="card"><h2>Day one</h2><p class="note" id="dayone"></p></section>
<div class="cards" id="cards"></div>
<section class="card"><h2>Income taken out of the account</h2>
<div class="incomewrap"><div><p class="incomebig" id="income-big"></p><p class="small">total income generated from your original $${first.capital}</p></div><div><p id="income-text"></p><p id="income-profit" class="small"></p></div></div>
<h2 style="margin-top:10px">Income taken out, year by year</h2><p class="note">An asterisk marks a part year.</p><div id="p-income"></div></section>
<section class="card"><h2>The strategy: what your $${first.capital} became</h2><p class="note" id="note-strat"></p><div class="legend" id="lg-lines"></div><div id="p-equity"></div></section>
<section class="card"><h2>Just buying ${esc(SYM)}: the same $${first.capital}</h2><p class="note" id="note-bh"></p><div class="legend" id="lg-bh"></div><div id="p-bh"></div></section>
<section class="card"><h2>Where the strategy's money was</h2><p class="note">Purple is shares, green is cash waiting to buy, pink is income already taken out of the account.</p><div class="legend" id="lg-stack"></div><div id="p-stack"></div></section>
<section class="card"><h2>Your $${first.capital} at each year end</h2><div class="tw" id="tbl-years"></div><div class="tw" id="tbl-moments"></div></section>
<section class="card"><h2>Before treating this as a plan</h2><ul class="pts" id="bullets"></ul></section>
<footer>Price-only model of the card's rules; see SPEC.md and report.md. Not financial advice. The data is provisional, see the note at the top. This file contains the price history it was built from.</footer>
</main><div id="tip" role="status"></div>
<script>window.__DATA__=${safe(initial)};window.__BARS__=${safe(barsCompact)};window.__CFG__=${safe(cfg || {})};window.__STRESS__=${safe(defs)};</script>
<script>${chartClient}</script><script>${bundle}</script><script>${read('invest_client.js').split('SOXL').join(SYM)}</script></body></html>`;
}

module.exports = { buildInvestHtml };
