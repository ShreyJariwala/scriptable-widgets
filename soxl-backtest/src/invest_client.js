/* Browser logic for invest100.html: start-date control, live re-run of the engine, text, tables, income bars. */
(function () {
  'use strict';
  var calc = __mods.invest_calc;
  var BARS = window.__BARS__.map(function (a) { var b = { date: a[0], open: a[1], high: a[2], low: a[3], close: a[4] }; if (a[5] !== undefined && a[5] !== 1) b.shareScale = a[5]; return b; });
  var CFG = window.__CFG__ || {}, STRESS = window.__STRESS__ || [];
  var MIN_BARS = 40;                                   // need room for ATR to warm up and some trading
  var LAST_START = BARS.length - MIN_BARS;
  var NS = 'http://www.w3.org/2000/svg';
  var $ = function (id) { return document.getElementById(id); };
  var story = null;

  function usd(x) { return '$' + x.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function sgn(x) { return (x < 0 ? '-' : '+') + usd(Math.abs(x)); }
  function pct(x, d) { return (x * 100).toFixed(d === undefined ? 1 : d) + '%'; }
  function h(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  function clear(n) { n.textContent = ''; }
  function niceTop(v) { var s = v >= 2000 ? 1000 : v >= 200 ? 100 : 10; return Math.ceil(v / s) * s; }

  function table(host, caption, head, rows) {
    clear(host);
    var t = h('table'); t.appendChild(h('caption', '', caption));
    var tr = h('tr'); head.forEach(function (x) { var th = h('th', '', x); th.scope = 'col'; tr.appendChild(th); });
    var thead = h('thead'); thead.appendChild(tr); t.appendChild(thead);
    var tb = h('tbody');
    rows.forEach(function (r) {
      var row = h('tr');
      r.forEach(function (c, k) { var cell = h(k === 0 ? 'th' : 'td', '', c); if (k === 0) cell.scope = 'row'; row.appendChild(cell); });
      tb.appendChild(row);
    });
    t.appendChild(tb); host.appendChild(t);
  }

  function card(tagVar, head, big, small) {
    var c = h('section', 'card');
    var p = h('p', 'cardh'); var tag = h('span', 'tag'); tag.style.background = 'var(' + tagVar + ')'; p.appendChild(tag); p.appendChild(document.createTextNode(head)); c.appendChild(p);
    c.appendChild(h('div', 'big', big)); c.appendChild(h('p', 'small', small));
    return c;
  }

  // ----- income by year bars -----
  function drawIncome(host, byYear) {
    clear(host);
    var W = Math.max(320, host.clientWidth), H = 230, m = { l: 48, r: 12, t: 24, b: 28 };
    var svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'Income taken out of the account in each calendar year, in dollars');
    host.appendChild(svg);
    function el(name, attrs) { var e = document.createElementNS(NS, name); for (var k in attrs) e.setAttribute(k, attrs[k]); svg.appendChild(e); return e; }
    var max = 1; byYear.forEach(function (y) { if (y.income > max) max = y.income; });
    var top = niceTop(max * 1.12), pw = W - m.l - m.r, ph = H - m.t - m.b;
    var Y = function (v) { return m.t + ph - (v / top) * ph; };
    [0, 0.25, 0.5, 0.75, 1].forEach(function (f) {
      var v = top * f, y = Y(v);
      el('line', { x1: m.l, x2: W - m.r, y1: y, y2: y, 'class': 'grid' });
      var t = el('text', { x: m.l - 8, y: y + 4, 'class': 'tick', 'text-anchor': 'end' }); t.textContent = '$' + Math.round(v);
    });
    el('line', { x1: m.l, x2: W - m.r, y1: m.t + ph, y2: m.t + ph, 'class': 'axis' });
    var slot = pw / byYear.length, bw = Math.min(54, slot * 0.62);
    byYear.forEach(function (y, k) {
      var cx = m.l + slot * (k + 0.5), bh = Math.max(0, (y.income / top) * ph);
      var r = el('rect', { x: cx - bw / 2, y: m.t + ph - bh, width: bw, height: bh, rx: 3, 'class': 'bar' + (y.partial ? ' partial' : '') });
      var tt = document.createElementNS(NS, 'title'); tt.textContent = y.year + (y.partial ? ' (part of a year)' : '') + ': ' + usd(y.income) + ' taken out'; r.appendChild(tt);
      if (slot > 36) { var v = el('text', { x: cx, y: m.t + ph - bh - 6, 'class': 'tick', 'text-anchor': 'middle' }); v.textContent = '$' + Math.round(y.income); }
      var lb = el('text', { x: cx, y: m.t + ph + 18, 'class': 'tick', 'text-anchor': 'middle' }); lb.textContent = slot > 40 ? y.year + (y.partial ? '*' : '') : y.year.slice(2) + (y.partial ? '*' : '');
    });
  }

  // ----- main render -----
  function render(s) {
    story = s;
    var cap = s.capital, base = s.baseline;
    $('h1date').textContent = s.startDate;
    $('sub').textContent = 'SOXL daily, ' + s.startDate + ' to ' + s.endDate + ', ' + s.bars + ' trading days';
    $('dayone').textContent = s.startDate + ': of your $' + cap + ', $' + base + ' buys ' + s.init.qty.toFixed(2) + ' shares at $' + s.init.price.toFixed(2) + (s.init.shareScale > 1 ? ' (the price then, before later splits)' : '') + ' and $' + (cap - base) +
      ' stays in cash to buy dips with. From then on the rules buy more when price falls about two ATRs below the level where your shares are worth $' + base +
      ', sell a little when it rises half an ATR above it (an ATR is the typical daily price range; for this fund it was about ' + pct(s.atr.p50, 0) + ' of the price, from ' + pct(s.atr.p10, 0) +
      ' in calm stretches to ' + pct(s.atr.p90, 0) + ' in rough ones), and take part of each sale out of the account as income.';

    var yrs = s.years.toFixed(1);
    var cards = $('cards'); clear(cards);
    cards.appendChild(card('--s1', 'The strategy, after ' + yrs + ' years', usd(s.strat.end),
      usd(s.end.account) + ' still in the account (' + s.end.shares.toFixed(2) + ' shares and ' + usd(s.end.cash) + ' cash) plus ' + usd(s.end.banked) + ' taken out as income.'));
    cards.appendChild(card('--s2', 'Just buy SOXL and hold', usd(s.hold.end),
      'It was worth ' + usd(s.hold.peak) + ' on ' + s.hold.peakDate + ', and ' + usd(s.hold.low) + ' at its lowest (' + s.hold.lowDate + ').'));
    cards.appendChild(card('--s4', 'Keep it in cash', usd(cap), 'No growth, no risk, no interest assumed.'));

    // income
    var inc = s.income, pr = s.profit;
    $('income-big').textContent = usd(inc.total);
    $('income-text').textContent = 'That is ' + inc.multipleOfInitial.toFixed(1) + ' times your original $' + cap + ', about ' + usd(inc.perYear) + ' a year, paid out across ' + inc.sellsWithIncome +
      ' sales' + (inc.firstDate ? ' starting ' + inc.firstDate : '') + '. It comes from selling some shares as price rises, not from dividends. Each sale sends up to half its proceeds out of the account, and only while the cash reserve is at least half full.';
    var above = pr.incomeAboveRealized;
    $('income-profit').textContent = 'Is it profit? Profit realized on the shares sold (average cost) was ' + usd(pr.realized) + '. ' +
      (above > 0.005 ? usd(above) + ' of the income is more than that profit, so it is original money coming back rather than profit.' : 'The income is no more than that realized profit.') +
      ' Account against your starting $' + cap + ': ' + sgn(pr.unrealized) + ' paper result on the shares still held, ' + sgn(-above) + ' from income above realized profit, ' + sgn(s.end.account - cap) + ' in total.';
    drawIncome($('p-income'), inc.byYear);

    $('note-strat').textContent = 'Plain dollars, so this is what you would have seen in your account. The scale tops out near ' + usd(niceTop(s.strat.peak)).replace('.00', '') + '. Hover to read any day.';
    $('note-bh').textContent = 'Different scale: this one goes up to ' + usd(niceTop(s.hold.peak)).replace('.00', '') + (s.hold.peak > 3 * s.strat.peak ? ', so the strategy would be a flat line near the bottom' : '') + '. Buy and hold swings much more than the strategy.';

    table($('tbl-years'), 'Dollar value at the last trading day of each year (the first and last rows may be part of a year)', ['Date', 'Strategy total', 'of which in account', 'of which banked so far', 'Income that year', 'Buy and hold', 'Cash'],
      s.yearEnds.map(function (y) { return [y.date, usd(y.total), usd(y.account), usd(y.banked), usd(y.incomeInYear), usd(y.hold), usd(cap)]; }));
    table($('tbl-moments'), 'Best and worst moments', ['Series', 'Best', 'On', 'Worst', 'On', 'End', 'Worst fall from a peak'], [
      ['Strategy, incl. banked income', usd(s.strat.peak), s.strat.peakDate, usd(s.strat.low), s.strat.lowDate, usd(s.strat.end), pct(s.maxDD.strategy)],
      ['Strategy, account only', usd(s.acct.peak), s.acct.peakDate, usd(s.acct.low), s.acct.lowDate, usd(s.acct.end), pct(s.maxDD.account)],
      ['Buy and hold SOXL', usd(s.hold.peak), s.hold.peakDate, usd(s.hold.low), s.hold.lowDate, usd(s.hold.end), pct(s.maxDD.hold)]]);

    var t = s.trades, w = s.whole, ul = $('bullets'); clear(ul);
    function li(bold, text) { var e = h('li'); e.appendChild(h('b', '', bold + ' ')); e.appendChild(document.createTextNode(text)); ul.appendChild(e); }
    li('It trades constantly in tiny amounts.', t.count + ' trades in ' + yrs + ' years, about ' + Math.round(t.perYear) + ' a year. The typical trade is ' + usd(t.medianNotional) + ', the largest ' + usd(t.maxNotional) + ', and ' + t.under10c +
      ' are under 10 cents. That only works with fractional shares and no cost per trade.');
    li('Without fractional shares it barely trades.', w.initQty < 1 ? 'Whole shares only: $' + base + ' would not even buy one share on day one.' :
      'Whole shares only: you would buy ' + w.initQty + (w.initQty === 1 ? ' share' : ' shares') + ' on day one, make ' + w.trades + ' trades in ' + yrs + ' years, and end with ' + usd(w.final) + ' (' + usd(w.account) + ' in the account), with a worst fall of ' + pct(w.maxDD) + '.');
    li('The income is not growth.', usd(inc.total) + ' of the ' + usd(s.strat.end) + ' is cash taken out and left idle at 0% interest. The account itself ranged from ' + usd(s.acct.low) + ' (' + s.acct.lowDate + ') to ' + usd(s.acct.peak) + ' (' + s.acct.peakDate + ') and ends at ' + usd(s.acct.end) + '.');
    li('Not modelled:', 'taxes on each sale, trading costs, dividends, and the chance that a limit order does not fill when price merely touches it.');
    li('One starting date at a time.', 'This is what starting on ' + s.startDate + ' would have done. Change the start date above to see how much the answer moves.');

    var sr = s.series;
    window.__chart.setData({ capital: cap, linear: true, split: true, dates: sr.dates, strat: sr.strat, exb: sr.exb, bh: sr.bh, st: sr.st, pos: sr.pos, ocr: sr.ocr, banked: sr.banked, shares: sr.shares, health: sr.health, stress: sr.stress });
  }

  // ----- start-date control -----
  var inp = $('start'), msg = $('startmsg'), chips = $('chips');
  inp.min = BARS[0].date; inp.max = BARS[LAST_START].date;
  function idxOnOrAfter(d) { for (var i = 0; i < BARS.length; i++) if (BARS[i].date >= d) return i; return -1; }

  var current = null;
  function setStart(dateStr, fromChip) {
    var i = idxOnOrAfter(dateStr), note = '';
    if (dateStr < BARS[0].date) { i = 0; note = 'The data starts on ' + BARS[0].date + ', so this starts there.'; }
    else if (i < 0 || i > LAST_START) {
      msg.textContent = 'Pick a date on or before ' + BARS[LAST_START].date + ' (the strategy needs about ' + MIN_BARS + ' trading days to do anything).';
      if (current) inp.value = current; // keep the box in step with what is on screen
      return;
    }
    var s;
    try { s = calc.computeStory(BARS, i, CFG, STRESS); } catch (e) { msg.textContent = 'Could not run from that date: ' + e.message; if (current) inp.value = current; return; }
    if (!note && !fromChip && BARS[i].date !== dateStr) note = 'No trading on ' + dateStr + ', so this starts on the next trading day, ' + BARS[i].date + '.';
    msg.textContent = note;
    current = BARS[i].date; inp.value = current;
    try { history.replaceState(null, '', '#start=' + current); } catch (e) { /* file:// in some browsers */ }
    render(s);
    Array.prototype.forEach.call(chips.children, function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-date') === current ? 'true' : 'false'); });
  }
  inp.addEventListener('change', function () { if (inp.value) setStart(inp.value, false); });

  var peakIdx = 0; BARS.forEach(function (b, i) { if (b.close > BARS[peakIdx].close) peakIdx = i; });
  var picks = [{ label: 'Start of data', date: BARS[0].date }];
  [2012, 2015, 2018, 2021, 2024].forEach(function (y) { var i = idxOnOrAfter(y + '-01-01'); if (i > 0 && i <= LAST_START) picks.push({ label: 'Jan ' + y, date: BARS[i].date }); });
  if (peakIdx <= LAST_START) picks.push({ label: 'SOXL peak (' + BARS[peakIdx].date + ')', date: BARS[peakIdx].date });
  var yAgo = BARS.length - 1 - 252; if (yAgo > 0 && yAgo <= LAST_START) picks.push({ label: 'One year ago', date: BARS[yAgo].date });
  picks.forEach(function (p) {
    var b = h('button', '', p.label); b.type = 'button'; b.setAttribute('data-date', p.date); b.setAttribute('aria-pressed', 'false');
    b.addEventListener('click', function () { setStart(p.date, true); }); chips.appendChild(b);
  });

  var m = /#start=(\d{4}-\d{2}-\d{2})/.exec(location.hash || '');
  setStart(m ? m[1] : BARS[0].date, false);
  window.addEventListener('hashchange', function () { var h2 = /#start=(\d{4}-\d{2}-\d{2})/.exec(location.hash || ''); if (h2 && h2[1] !== current) setStart(h2[1], false); });
  var rt; window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(function () { if (story) drawIncome($('p-income'), story.income.byYear); }, 80); });
})();
