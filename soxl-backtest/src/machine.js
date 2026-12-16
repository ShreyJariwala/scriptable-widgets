'use strict';
// "The machine room": an interactive page that lays the strategy out as a machine and runs it one day at a time.
// Self-contained: embeds the price bars and the engine, so every number on it is computed in the browser by the
// same code the backtest uses. No network, no libraries.
const fs = require('fs');
const path = require('path');
const { CSS, esc } = require('./chart');

const read = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');

const EXTRA = `
main{max-width:1180px}
h3{font-size:14px;margin:0}
.lead{font-size:15px;max-width:78ch}.lead b{font-weight:600}
.bucketsdiag{display:flex;flex-wrap:wrap;align-items:stretch;gap:8px;margin:10px 0 4px}
.bk{border-radius:8px;padding:8px 12px;min-width:150px;border:1px solid var(--ring);background:var(--band)}
.bk b{display:block}.bk span{color:var(--ink2);font-size:12.5px}.bk i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:6px}
.arrow{align-self:center;color:var(--ink2);font-size:12px;text-align:center;max-width:150px}
.ctrl{position:sticky;top:0;z-index:6;padding:10px 12px;box-shadow:0 6px 14px -10px rgba(0,0,0,.35)}
.crow{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;margin:0 0 6px}
.crow:last-child{margin:0}
.opts{padding:8px 12px}
button,select,input[type=date]{font:inherit;color:var(--ink);background:var(--surface);border:1px solid var(--axis);border-radius:6px;padding:5px 10px;cursor:pointer}
button:hover{background:var(--band)}button:focus-visible,select:focus-visible,input:focus-visible,summary:focus-visible{outline:2px solid var(--s1);outline-offset:2px}
button.primary{background:var(--s1);color:#fff;border-color:var(--s1);font-weight:600}button.primary:hover{filter:brightness(1.08)}
button[aria-pressed=true]{border-color:var(--s1);box-shadow:inset 0 0 0 1px var(--s1);font-weight:600}
button[disabled]{opacity:.45;cursor:default}
.scrub{flex:1 1 300px;min-width:200px;accent-color:var(--s1)}.sep{flex:1}
.hint{color:var(--ink2);font-size:12px}
label.chk{display:inline-flex;align-items:center;gap:5px;font-size:12.5px;color:var(--ink2);cursor:pointer}
.tourbox{border-left:4px solid var(--s1)}
.tourbox h2{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 10px}
.tourbox .tag{font-size:12px;color:var(--ink2);font-weight:400}
.tourbox ul{margin:6px 0 8px;padding-left:20px}.tourbox li{margin:3px 0}
.tl svg{height:70px}.tl .pricepath{fill:none;stroke:var(--ink2);stroke-width:1.2}.tl .hereline{stroke:var(--s1);stroke-width:2}.tl .heredot{fill:var(--s1);stroke:var(--surface);stroke-width:2}
.tl .passed{fill:var(--band)}
.dayhead{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 14px}
.dayhead h2{font-size:20px}.dayhead .meta{color:var(--ink2)}
.phases{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0 6px}
.phases button{border-radius:999px;padding:4px 12px;font-size:13px}
.phases button .n{display:inline-block;width:18px;height:18px;line-height:18px;border-radius:50%;background:var(--band);text-align:center;font-size:11px;margin-right:6px}
.phases button[aria-pressed=true] .n{background:var(--s1);color:#fff}
.summary{font-size:15px;margin:4px 0 6px;max-width:90ch}
.flow{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;margin:0 0 14px}
@media(max-width:980px){.flow{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:640px){.flow{grid-template-columns:minmax(0,1fr)}}
.stage{position:relative;background:var(--surface);border:1px solid var(--ring);border-radius:10px;padding:12px;display:flex;flex-direction:column;gap:6px;transition:opacity .2s}
.stage.off{opacity:.5}.stage.now{border-color:var(--s1);box-shadow:0 0 0 1px var(--s1)}
.stage .sthead{display:flex;align-items:center;gap:8px}
.stage .num{flex:none;width:24px;height:24px;border-radius:50%;background:var(--ink);color:var(--surface);display:grid;place-items:center;font-size:12px;font-weight:700}
.stage .plain{margin:0;color:var(--ink2);font-size:12.5px}
.stage .wait{color:var(--ink2);font-style:italic;font-size:13px;margin:8px 0}
.kv{display:grid;grid-template-columns:1fr auto;gap:2px 10px;font-size:13px;margin:2px 0}
.kv span:nth-child(odd){color:var(--ink2)}.kv span:nth-child(even){text-align:right;font-variant-numeric:tabular-nums;font-weight:500}
.formula{font:12px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace;background:var(--band);border-radius:6px;padding:6px 8px;overflow-wrap:anywhere}
.formula b{font-weight:700}
.stage details{margin-top:auto}.stage details summary{padding:2px 0;font-size:12.5px}.stage details p{font-size:12.5px;color:var(--ink2);margin:4px 0}
.viz svg{height:auto}.viz{margin:2px 0}
.chips{display:flex;flex-wrap:wrap;gap:6px;margin:4px 0}
.chip{border-radius:999px;padding:2px 10px;font-size:12px;border:1px solid var(--axis);background:var(--band)}
.chip.hit{border-color:var(--s1);box-shadow:inset 0 0 0 1px var(--s1);font-weight:600}
.chip.hit.sell{border-color:var(--s2);box-shadow:inset 0 0 0 1px var(--s2)}
.k-buy{color:var(--s1);font-weight:600}.k-sell{color:var(--s2);font-weight:600}
.legend svg{display:inline-block;width:14px;height:14px;vertical-align:-2px}.legend .sw{display:inline-block;width:12px;height:12px;vertical-align:-2px;margin-right:4px}
.cd-up{fill:var(--surface);stroke:var(--ink2);stroke-width:1.3}.cd-down{fill:var(--ink2);stroke:var(--ink2);stroke-width:1.3}.cd-wick{stroke:var(--ink2);stroke-width:1.3}
.cd-today{fill:var(--band)}.cd-sel{fill:var(--s1);opacity:.07}
.trap-buy{stroke:var(--s1)}.trap-sell{stroke:var(--s2)}.trap-e{stroke:var(--ink2)}
.tr-lbl-buy{fill:var(--s1);font-size:11.5px;font-weight:600;paint-order:stroke;stroke:var(--surface);stroke-width:3px}
.tr-lbl-sell{fill:var(--s2);font-size:11.5px;font-weight:600;paint-order:stroke;stroke:var(--surface);stroke-width:3px}
.tr-lbl-e{fill:var(--ink2);font-size:11.5px;paint-order:stroke;stroke:var(--surface);stroke-width:3px}
.mk-buy{fill:var(--s1);stroke:var(--surface);stroke-width:2}.mk-sell{fill:var(--s2);stroke:var(--surface);stroke-width:2}
.hit{fill:transparent;cursor:pointer}.hit:hover{fill:var(--band)}
.books table{margin:4px 0}.delta-pos{color:var(--s6)}.delta-neg{color:var(--s2)}
.stack{display:grid;grid-template-columns:90px 1fr;gap:6px 10px;align-items:center;margin:8px 0 4px;font-size:12.5px}
.stackbar{display:flex;height:22px;border-radius:4px;overflow:hidden;gap:2px;background:var(--band)}
.seg{height:100%}.seg.sh{background:var(--s7)}.seg.cs{background:var(--s6)}.seg.in{background:var(--s5)}
tr.sel td,tr.sel th{background:var(--band);font-weight:600}tr.click{cursor:pointer}tr.click:hover td,tr.click:hover th{background:var(--band)}
.tune .row{display:grid;grid-template-columns:minmax(160px,230px) minmax(140px,1fr) 70px;gap:4px 12px;align-items:center;margin:8px 0}
.tune .row small{grid-column:1/-1;color:var(--ink2);font-size:12px;margin-top:-4px}
.tune input[type=range]{width:100%;accent-color:var(--s1)}.tune output{font-variant-numeric:tabular-nums;font-weight:600;text-align:right}
.tune select{max-width:100%;min-width:0}
@media(max-width:640px){.ctrl{position:static}.tune .row{grid-template-columns:minmax(0,1fr) 56px}.tune .row label{grid-column:1/-1}.tune .row small{margin-top:0}}
.strip{display:flex;flex-wrap:wrap;gap:8px 22px;background:var(--band);border-radius:8px;padding:8px 12px;margin:10px 0 4px}
.strip div{min-width:150px}.strip b{display:block;font-size:20px;font-weight:650}.strip span{color:var(--ink2);font-size:12px}
.beat{display:flex;flex-wrap:wrap;gap:0;align-items:stretch;margin:10px 0}
.beat div{flex:1 1 150px;border:1px solid var(--axis);padding:8px 10px;position:relative;background:var(--surface)}
.beat div+div{margin-left:-1px}.beat b{display:block;font-size:13px}.beat span{color:var(--ink2);font-size:12px}.beat .live{border-color:var(--s1);box-shadow:inset 0 0 0 1px var(--s1)}
.gl{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:2px 24px}.gl dt{font-weight:600}.gl dd{margin:2px 0 0;color:var(--ink2);font-size:13px}.gl>div{margin-top:8px}
.note2{background:var(--warnbg);color:var(--warnink);border-radius:8px;padding:8px 12px;font-size:13px;margin:8px 0}
.cols2{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:14px 28px}
noscript{display:block;background:var(--warnbg);color:var(--warnink);padding:10px;border-radius:8px}
#tip .tipdate b{font-weight:600}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
#tip .tipextra{margin-top:4px;color:var(--ink2)}
.vs{margin:2px 0 4px;font-size:13px;color:var(--ink2)}.vs b{color:var(--ink);font-weight:600}.vs a{color:var(--s1)}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:10px;margin:8px 0}
.tile{border:1px solid var(--ring);border-radius:10px;padding:10px 12px;background:var(--surface)}
.tile .nm{display:flex;align-items:center;gap:7px;font-weight:600;font-size:13px}
.tile .big{font-size:28px;font-weight:650;margin:2px 0;font-variant-numeric:tabular-nums}
.tile .sm{color:var(--ink2);font-size:12.5px;margin-top:2px}
.sw{display:inline-block;width:12px;height:12px;border-radius:2px;flex:none}.sw.dash{background:none;border-top:2px dashed var(--ink2);height:0;width:16px;border-radius:0}
.ln{fill:none;stroke-linejoin:round;stroke-linecap:round}.ln-m{stroke:var(--s3);stroke-width:2}.ln-h{stroke:var(--s4);stroke-width:2}.ln-s{stroke:var(--ink2);stroke-width:1.6;stroke-dasharray:5 4}
.sc-here{stroke:var(--ink2);stroke-width:1}.dot-m{fill:var(--s3)}.dot-h{fill:var(--s4)}.dot-s{fill:var(--ink2)}.dot-m,.dot-h,.dot-s{stroke:var(--surface);stroke-width:2}
.sc-lbl{font-size:11.5px;font-weight:600;fill:var(--ink);paint-order:stroke;stroke:var(--surface);stroke-width:3px;font-variant-numeric:tabular-nums}
.facts{margin:8px 0;padding-left:20px}.facts li{margin:4px 0}
.why{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:10px;margin:10px 0}.why>div{background:var(--band);border-radius:8px;padding:8px 12px;font-size:13px}.why .wh{display:block;font-weight:600;margin-bottom:2px}
`;

function buildMachineHtml({ title, banner, bars, cfg, generatedAt, dataLabel, facts, symbol }) {
  const SYM = symbol || 'SOXL';
  const safe = (o) => JSON.stringify(o).replace(/</g, '\\u003c');
  const barsCompact = bars.map((b) => [b.date, b.open, b.high, b.low, b.close, b.shareScale === undefined ? 1 : b.shareScale]);
  const bundle = `var __mods={};function __def(n,f){var m={exports:{}};f(m,m.exports,function(r){return __mods[r.replace('./','')];});__mods[n]=m.exports;}
__def('engine',function(module,exports,require){${read('engine.js')}});
__def('machine_calc',function(module,exports,require){${read('machine_calc.js')}});`;

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>${CSS}${EXTRA}</style></head><body><main>
<h1>The machine room</h1>
<p class="sub">Watch a rules-only investing machine run one trading day at a time, on real ${esc(SYM)} prices. ${esc(dataLabel)} &middot; generated ${esc(generatedAt)}</p>
${banner ? `<div class="banner" role="note"><b>Read first.</b> ${esc(banner)}</div>` : ''}
<noscript>This page runs the strategy in your browser, so it needs JavaScript turned on.</noscript>

<section class="card" id="intro"><h2>The idea in one minute</h2>
<p class="lead">You start with <b>$100</b>. <b>$50</b> goes into shares (the <i>share bucket</i>) and <b>$50</b> stays as cash (the <i>cash reserve</i>). After that nobody decides anything. Every trading day the machine runs the same short routine: it <b>measures how jumpy the price has been</b>, sets <b>two standing orders</b> (a <i>buy</i> a little if the price dips, a <i>sell</i> a little if it pops), and goes to sleep. Over thousands of days that is small, rule-driven buying low and selling high, with part of every sale moved out of the account as <i>income</i>.</p>
<div class="bucketsdiag" aria-label="how money moves">
<div class="bk"><b><i style="background:var(--s7)"></i>Share bucket</b><span>aims to be worth about the baseline, $50</span></div>
<div class="arrow">&larr; buy when the price dips<br>sell when it pops &rarr;</div>
<div class="bk"><b><i style="background:var(--s6)"></i>Cash reserve</b><span>the money that funds the buys</span></div>
<div class="arrow">part of each sale &rarr;<br>(only if the reserve is healthy)</div>
<div class="bk"><b><i style="background:var(--s5)"></i>Income</b><span>moved out of the account, earns 0%</span></div>
</div>
<p class="hint">Want the verdict first? Jump to the <a href="#score">scoreboard: the machine vs just buying and holding</a>. New here? Press <b>Step &rsaquo;</b> in the bar below (or the right-arrow key). Each press moves the machine one stage of one day. The guided tour jumps to the days where each rule shows itself.</p>
</section>

<section class="card ctrl" id="ctrl" aria-label="controls">
<div class="crow">
<button id="b-prevtrade" title="Jump to the previous day with a trade">&laquo; Previous trade</button>
<button id="b-back" title="One step back (left arrow)">&lsaquo; Back</button>
<button id="b-step" class="primary" title="One step forward (right arrow)">Step &rsaquo;</button>
<button id="b-nextday" title="Skip to the next day (shift + right arrow)">Next day &rsaquo;&rsaquo;</button>
<button id="b-nexttrade" title="Jump to the next day with a trade">Next trade &raquo;</button>
<button id="b-play" aria-pressed="false" title="Play / pause (space)">&#9654; Play</button>
<select id="s-speed" aria-label="Play speed"><option value="slow">Each step, slow</option><option value="fast">Each step, fast</option><option value="d4">Whole days, 4 a second</option><option value="d20">Whole days, 20 a second</option><option value="d100">Whole days, 100 a second</option></select>
<span class="sep"></span>
<button id="b-tour" aria-pressed="true">Guided tour</button>
</div>
<div class="crow">
<input id="scrub" class="scrub" type="range" min="0" max="1" value="0" step="1" aria-label="Day">
<span id="scrublbl" class="hint" aria-live="off"></span>
</div>
</section>
<section class="card opts" id="opts" aria-label="display options">
<div class="crow">
<label class="chk" for="startdate">Start the machine with $100 on <input id="startdate" type="date"></label>
<label class="chk"><input id="c-quoted" type="checkbox" checked> Show prices as quoted that day (before later splits)</label>
<label class="chk">Chart shows <select id="s-win" aria-label="Chart window"><option value="20">20 days</option><option value="40" selected>40 days</option><option value="90">90 days</option></select></label>
<span id="startmsg" class="hint" role="status"></span>
</div>
<div class="hint">Keys: <b>&rarr;</b> step, <b>&larr;</b> back, <b>shift + &rarr;</b> next day, <b>space</b> play or pause.</div>
</section>

<section class="card tourbox" id="tourcard"><h2 id="tourtitle">Guided tour</h2><div id="tourbody"></div><div class="crow"><button id="t-prev">&lsaquo; Previous stop</button><button id="t-go">Go to this day</button><button id="t-next" class="primary">Next stop &rsaquo;</button></div></section>

<section class="card tl" id="tlcard"><h2>Where we are in history</h2><p class="note">${esc(SYM)}'s price over the whole run (log scale, shape only). Click anywhere to jump there.</p><div id="timeline"></div></section>

<section class="card" id="daycard" aria-labelledby="dayhead"><div class="dayhead"><h2 id="dayhead"></h2><span class="meta" id="daymeta"></span></div>
<div class="phases" id="phases" role="group" aria-label="Part of the day"></div>
<p class="summary" id="summary"></p>
<p class="vs" id="vs"></p></section>

<div class="flow" id="flow">
<section class="stage" id="st1"></section><section class="stage" id="st2"></section><section class="stage" id="st3"></section>
<section class="stage" id="st4"></section><section class="stage" id="st5"></section><section class="stage" id="st6"></section>
</div>

<section class="card" id="chartcard"><h2>The day on a chart</h2>
<p class="note" id="chartnote"></p>
<div class="legend" id="chartlegend"></div>
<div id="chart"></div>
<details id="tabledet"><summary>Show these numbers as a table</summary><div class="tw" id="tbl-window"></div></details></section>

<section class="card books" id="books"><h2>The books</h2><p class="note">What the machine owned before the day, and after it.</p><div id="booksbody"></div></section>

<section class="card" id="score"><h2>Scoreboard: the machine vs just holding</h2>
<p class="lead" style="margin-top:0">The simplest alternative to all of this: put the whole $100 into ${esc(SYM)} on day one and <b>never touch it</b>. Same start date, same prices, no rules, no cash, no trades. This card runs that side by side with the machine (and with a third control: the same $50 shares + $50 cash split, also never traded).</p>
<div class="crow"><span class="hint">Show values</span><label class="chk"><input type="radio" name="asof" id="r-end" value="end" checked> at the end of the data</label><label class="chk"><input type="radio" name="asof" id="r-day" value="day"> on the day I am viewing above</label></div>
<div class="tiles" id="tiles"></div>
<div class="legend" id="scorelegend"></div>
<div id="scorechart"></div>
<p class="note" id="scorenote"></p>
<ul class="facts" id="scorefacts"></ul>
<div class="why" id="scorewhy"></div>
<p class="hint" id="scorebt"></p>
<details id="scoredet"><summary>Show year-end values as a table</summary><div class="tw" id="scoretable"></div></details>
</section>

<section class="card" id="logcard"><h2>The last few days</h2><label class="chk"><input id="c-trades" type="checkbox"> Only days with a trade</label><div class="tw" id="logbody"></div></section>

<section class="card tune" id="tune"><h2>Tune the machine</h2><p class="note">Change a setting and the whole run is replayed from your start date with it. The day you are looking at stays selected. This is how you learn what each rule is for.</p>
<div id="tunebody"></div><div class="strip" id="strip"></div><button id="t-reset">Back to the card's rules</button></section>

<section class="card" id="heartbeat"><h2>Does it really run by itself, 24/7?</h2>
<p class="lead">Not 24/7, and not by itself yet. Here is the honest version.</p>
<div class="beat" aria-label="one trading day in a live machine">
<div><b>1. After the close (4 pm ET)</b><span>Read today's final prices and what the broker filled.</span></div>
<div><b>2. Evening</b><span>Update shares and cash. Work out tomorrow's anchor, traps and sizes (stages 1 to 4).</span></div>
<div><b>3. Before the open (9:30 am ET)</b><span>Send the two limit orders to the broker.</span></div>
<div class="live"><b>4. Market hours</b><span>The broker fills an order only if the price reaches it (stage 5).</span></div>
<div><b>5. Weekend, holiday</b><span>Nothing happens. About 252 cycles a year, not 8,760 hours.</span></div>
</div>
<div class="cols2"><div>
<h3>What is true</h3>
<ul><li>The rules need no judgment, so a program <b>could</b> run every step with no human decision. That is what "systematic" means: the thinking is done once, in advance, and the machine only executes.</li>
<li>Each day the machine needs only a few numbers: yesterday's prices, how many shares it holds, how much cash it holds.</li></ul>
<h3>What is not true yet</h3>
<ul><li><b>This project only replays history.</b> It never connects to a broker, places an order or moves money. Everything on this page is a simulation inside your browser.</li>
<li>Someone (or a scheduled program with broker access) would have to run the daily cycle, and handle days it fails.</li></ul></div><div>
<h3>What a backtest quietly assumes away</h3>
<ul><li><b>Touching a price is not the same as getting filled.</b> The simulation fills in full whenever the day's range reaches the limit. A real order can sit unfilled or partly filled.</li>
<li><b>Fractional shares.</b> Most trades here are a few cents. That needs a broker that sells fractions with no fee per trade.</li>
<li><b>Costs and taxes.</b> About 100 trades a year, each possibly a taxable sale. None of this is modelled.</li>
<li><b>Moving the income out</b> is a manual or separate transfer.</li>
<li><b>Bad data.</b> This project found two bad price bars in a real feed. A live machine needs checks that stop it from trading on garbage.</li></ul></div></div>
<p class="note2">Systematic does not mean safe. The machine can follow its rules perfectly and still lose money, because rules only decide <i>how</i> you take risk, not whether the risk pays. Nothing here is financial advice.</p>
</section>

<section class="card" id="glossary"><h2>Words used on this page</h2>
<dl class="gl">
<div><dt>Baseline (B)</dt><dd>The dollar value the machine tries to keep in the share bucket. On the card it is a fixed $50 of the $100. In the compounding version it is a fixed <i>share</i> of the account (50% by default), so it grows when the account grows.</dd></div>
<div><dt>Compounding</dt><dd>Letting yesterday's gains raise today's baseline, so the machine owns more shares as the account grows, the way buy and hold does. The card does not do this: its baseline never moves, so its results grow roughly in a straight line. Switch it on in <a href="#tune">Tune the machine</a>.</dd></div>
<div><dt>Harvest</dt><dd>Moving part of a sale's proceeds out of the account as income. The card does it whenever the reserve is healthy. The optional rule here does it only while the account is within 5% of its best value (a high). Harvesting locks gains in and cuts the fall in a crash, but the money taken out no longer compounds.</dd></div>
<div><dt>Anchor price (E)</dt><dd>The share price at which the shares you hold are worth exactly the baseline: E = B &divide; shares held. Price above it means the bucket is over target; below it, under target.</dd></div>
<div><dt>ATR (average true range)</dt><dd>How far the price typically moves in a day, averaged over the last 14 days (counting overnight gaps). A measuring stick for how jumpy the market is.</dd></div>
<div><dt>Limit order</dt><dd>An instruction to buy only at or below a price, or sell only at or above one. Here, the two traps.</dd></div>
<div><dt>Trap (buy and sell)</dt><dd>This page's name for the two limit prices: buy trap = anchor &minus; 2 ATR, sell trap = anchor + 0.5 ATR.</dd></div>
<div><dt>Cash reserve</dt><dd>The cash that funds buys (the card calls it OCR). It starts at $50.</dd></div>
<div><dt>Health (H)</dt><dd>Cash reserve &divide; baseline, capped at 100%. Low health shrinks buys and, below 50%, switches income off.</dd></div>
<div><dt>Income</dt><dd>A share of each sale's proceeds moved out of the account for good (earning 0% here).</dd></div>
<div><dt>Gap</dt><dd>When the price opens beyond a trap, skipping past it. The order then fills at the open, not at its limit.</dd></div>
<div><dt>Backtest</dt><dd>Running rules on past prices to see what they would have done. Informative, not a promise: the future does not repeat the past.</dd></div>
<div><dt>Drawdown</dt><dd>The fall from a previous peak to a later low.</dd></div>
<div><dt>Split-adjusted price</dt><dd>History restated for share splits so old and new prices compare. The checkbox in the bar shows prices as they were quoted that day instead.</dd></div>
</dl></section>

<footer>Price-only model of the card's rules; see SPEC.md and report.md. Not financial advice. The price data is provisional, see the note at the top. This file contains the price history and the engine it runs, so it works offline.</footer>
</main><div id="tip" role="status"></div>
<script>window.__BARS__=${safe(barsCompact)};window.__CFG__=${safe(cfg || {})};window.__FACTS__=${safe(facts || null)};window.__SYM__=${safe(SYM)};</script>
<script>${bundle}</script><script>${read('machine_client.js')}</script></body></html>`;
}

module.exports = { buildMachineHtml };
