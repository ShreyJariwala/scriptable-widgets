(function () {
  'use strict';
  // Browser side of the machine room. All numbers come from __mods.machine_calc, which re-runs the real engine.
  const calc = __mods.machine_calc, EN = __mods.engine, DEF = EN.DEFAULTS;
  const ALL = window.__BARS__.map((a) => { const b = { date: a[0], open: a[1], high: a[2], low: a[3], close: a[4] }; if (a[5] !== undefined && a[5] !== 1) b.shareScale = a[5]; return b; });
  const BASE = window.__CFG__ || {};
  const SYM = window.__SYM__ || 'SOXL';
  const MINBARS = 60;
  const $ = (id) => document.getElementById(id);
  const S = { start: 0, params: {}, M: null, B: null, i: 0, phase: 0, quoted: true, win: 40, timer: null, speed: 'slow', tourIdx: 0, tourOn: true, tourItems: [], F: 1, tradesOnly: false, open: {} };

  // ---------- formatting ----------
  const num = (x, d) => x.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  const usd = (x, d) => (x < 0 ? '-$' : '$') + num(Math.abs(x), d === undefined ? 2 : d);
  const P = (x) => { const v = x * S.F; return usd(v, Math.abs(v) < 1 ? 4 : 2); };      // a price on the display basis
  const shNum = (x) => { const v = x / S.F; return v.toFixed(Math.abs(v) < 1 ? 4 : 3); };
  const Sh = (x) => shNum(x) + (Math.abs(x / S.F - 1) < 5e-5 ? ' share' : ' shares');
  const pc = (x, d) => (x * 100).toFixed(d === undefined ? 1 : d) + '%';
  const sgn = (x, f) => (x >= 0 ? '+' : '-') + f(Math.abs(x));
  const weekday = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
  const buy = (t) => '<span class="k-buy">' + (t || 'BUY') + '</span>';
  const sell = (t) => '<span class="k-sell">' + (t || 'SELL') + '</span>';
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
  const cfgNow = () => Object.assign({}, BASE, S.params);
  const isScaled = () => S.M.config.baselineMode === 'scaled';
  const shareOf = () => S.M.config.baseline / S.M.config.capital;
  // tomorrow's baseline: the card's fixed dollars, or (scaled) the same share of the account at today's close
  const nextBaseline = (d) => (isScaled() ? shareOf() * (d.after.shares * d.bar.close + d.after.ocr) : S.M.config.baseline);
  const val = (k) => (S.params[k] !== undefined ? S.params[k] : BASE[k] !== undefined ? BASE[k] : DEF[k]);
  const withDay = (i, fn) => { const old = S.F; S.F = S.quoted ? S.M.scaleAt(i) : 1; try { return fn(); } finally { S.F = old; } };

  // ---------- model ----------
  function rebuild() {
    const bars = ALL.slice(S.start);
    S.M = calc.buildMachine(bars, cfgNow());
    S.B = Object.keys(S.params).length ? calc.buildMachine(bars, BASE) : S.M;
    S.i = Math.min(S.i, S.M.n - 1);
    $('scrub').max = S.M.n - 1;
    buildTour();
  }

  // ---------- tour ----------
  const TOUR = [
    ['dayOne', 'Day one: the opening purchase', (d) => 'The $' + num(S.M.config.capital, 0) + ' is split in two. At the open the machine spends the baseline (' + usd(S.M.config.baseline) + ') on shares: ' + Sh(d.fills[0].qty) + ' at ' + P(d.fills[0].price) + '. The other ' + usd(S.M.config.capital - S.M.config.baseline) + ' stays as the cash reserve. This is the one day it buys without an order. Press <b>Step</b> to watch the three parts of the day.'],
    ['warmup', 'Warming up: 14 days of just watching', (d) => 'To set its traps the machine needs to know how jumpy the price is, and that takes ' + d.atr.need + ' days of price ranges. Stage 1 shows the ranges collected so far (' + d.atr.have + ' of ' + d.atr.need + '). Until it has all of them, it places no orders.'],
    ['firstOrders', 'The first day with orders', (d) => 'Fourteen ranges are in, so the machine can work out its first pair of orders. Follow the numbers through stages 1 to 4: <b>measure the range</b>, find the <b>anchor</b>, set the <b>traps</b>, choose the <b>sizes</b>. Yesterday\'s close was ' + P(d.prevClose) + '; the buy trap is ' + P(d.plan.buyLimit) + ' and the sell trap ' + P(d.plan.sellLimit) + '.'],
    ['quiet', 'Most days nothing happens', (d) => 'The day\'s range (' + P(d.bar.low) + ' to ' + P(d.bar.high) + ') never reached either trap, so both orders expired unfilled and tomorrow it starts again. Over this run the machine traded on ' + S.M.tradeDays.length + ' of ' + (S.M.n - 1) + ' days. Waiting is the usual state.'],
    ['firstBuy', 'The first buy: a dip into the trap', (d) => { const f = d.fills.find((x) => x.side === 'buy'); return (f.gap ? 'The market opened at ' + P(d.bar.open) + ', already below the buy trap (' + P(f.limit) + '), so the order filled at the open: ' : 'The price fell to the buy trap (' + P(d.plan.buyLimit) + '), so the order filled: ') + Sh(f.qty) + ' for ' + usd(f.usd) + '. Notice how <b>small</b> that is. The order size is only a slice of the baseline, scaled by how jumpy the market is. The machine never bets big on one day.'; }],
    ['firstSell', 'The first sell: a pop into the trap', (d) => { const f = d.fills.find((x) => x.side === 'sell'); return (f.gap ? 'The market opened at ' + P(d.bar.open) + ', already above the sell trap (' + P(f.limit) + '), so the order filled right at the open (a gap).' : 'The price rose to the sell trap (' + P(d.plan.sellLimit) + ').') + ' ' + Sh(f.qty) + ' were sold for ' + usd(f.usd) + '. Selling shrinks the share bucket, so tomorrow\'s anchor (baseline &divide; shares held) is <b>higher</b>: the machine keeps its traps close to where the price is.'; }],
    ['firstIncome', 'Income: part of a sale leaves the account', (d) => { const f = d.fills.find((x) => x.side === 'sell' && x.income > 0); return 'Reserve health was ' + pc(f.healthBefore, 0) + ', at least 50%, so the rule took ' + pc(f.incomeShare, 0) + ' of the ' + usd(f.usd) + ' sale (' + usd(f.income) + ') out of the account as income. The other ' + usd(f.kept) + ' went back to the cash reserve. Income can never fund a buy: it is gone.'; }],
    ['noIncome', 'No income while the reserve is thin', (d) => { const f = d.fills.find((x) => x.side === 'sell' && x.income === 0); return 'Reserve health was only ' + pc(f.healthBefore, 0) + '. Below 50% the machine keeps the whole ' + usd(f.usd) + ' sale as cash to rebuild the reserve. Income switches off until health recovers.'; }],
    ['heldBack', 'Harvest waits for a high', (d) => { const f = d.fills.find((x) => x.side === 'sell'); return 'The reserve was healthy enough (' + pc(f.healthBefore, 0) + ') to take income from the ' + usd(f.usd) + ' sale, but this machine only harvests when the account is within ' + pc(d.incomeGate.tol, 0) + ' of its best value, and it was ' + pc(1 - d.incomeGate.level / d.incomeGate.peak, 0) + ' below. So everything stayed in the account to rebuild.'; }],
    ['both', 'A day both traps could spring', (d) => 'The day\'s range (' + P(d.bar.low) + ' to ' + P(d.bar.high) + ') reached <b>both</b> traps. A daily bar cannot say which came first. The rule used here: the trap nearer to the open goes first (ties go to the buy). Look at stage 5 to see the order they filled in.'],
    ['gapBuy', 'A gap: filled at the open, not at the limit', (d) => { const f = d.fills.find((x) => x.side === 'buy' && x.gap); return 'The market opened at ' + P(d.bar.open) + ', already below the buy trap (' + P(f.limit) + '). A limit order to buy at ' + P(f.limit) + ' fills at the better price on offer: the open. Gaps are why real fills in a crash can land far from the trap.'; }],
    ['shrunkBuy', 'A thin reserve shrinks the buy', (d) => 'Reserve health was ' + pc(d.plan.H, 0) + ', under the ' + pc(S.M.config.healthFloor, 0) + ' floor, so the buy factor is ' + pc(d.plan.buyFactor, 0) + ' and the buy order is cut to that fraction. The machine brakes itself as the cash runs down.'],
    ['noCash', 'Out of cash: the trap is hit but nothing can be bought', (d) => 'The low (' + P(d.bar.low) + ') reached the buy trap (' + P(d.plan.buyLimit) + '), but the cash reserve is ' + usd(d.before.ocr) + ', so there was no buy order to fill. A machine built on cash has nothing to act with once it is spent.'],
    ['crash', 'The worst day', (d) => 'The price closed ' + pc(d.bar.close / d.prevClose - 1) + ' on this day. See what the machine did: ' + (d.fills.length ? d.fills.map((f) => (f.side === 'buy' ? 'bought ' : 'sold ') + Sh(f.qty)).join(' and ') + ' at ' + d.fills.map((f) => P(f.price)).join(' and ') : 'nothing; no trap was reached') + '. It did not see this coming and did not need to: the two traps were already set.'],
    ['rally', 'The best day', (d) => 'The price closed ' + sgn(d.bar.close / d.prevClose - 1, (x) => pc(x)) + ' on this day. ' + (d.fills.length ? 'The machine ' + d.fills.map((f) => (f.side === 'buy' ? 'bought ' : 'sold ') + Sh(f.qty) + ' at ' + P(f.price)).join(' and ') + ', a slice, never the whole position.' : 'It did nothing: no trap was reached.') + ' Because every order is only a slice, it neither catches the whole of a rally nor dodges the whole of a crash.'],
  ];
  // which part of the day shows what a stop is about
  const TOUR_PHASE = { quiet: 1, firstBuy: 1, firstSell: 1, both: 1, gapBuy: 1, crash: 1, rally: 1, firstIncome: 2, noIncome: 2, heldBack: 2 };
  function buildTour() {
    const keep = S.tourItems[S.tourIdx] && S.tourItems[S.tourIdx].key;
    // chronological, so the tour reads like the machine's life story; ties keep the teaching order above
    S.tourItems = TOUR.filter((t) => S.M.moments[t[0]] !== undefined).map((t, k) => ({ key: t[0], title: t[1], text: t[2], i: S.M.moments[t[0]], phase: TOUR_PHASE[t[0]] || 0, k }))
      .sort((a, b) => a.i - b.i || a.k - b.k);
    const k = S.tourItems.findIndex((t) => t.key === keep);
    S.tourIdx = k >= 0 ? k : 0;
  }
  function renderTour() {
    const card = $('tourcard'); card.style.display = S.tourOn ? '' : 'none';
    $('b-tour').setAttribute('aria-pressed', S.tourOn ? 'true' : 'false');
    if (!S.tourOn || !S.tourItems.length) return;
    const t = S.tourItems[S.tourIdx], d = S.M.detail(t.i);
    $('tourtitle').innerHTML = 'Guided tour <span class="tag">stop ' + (S.tourIdx + 1) + ' of ' + S.tourItems.length + ' &middot; ' + d.date + '</span>';
    $('tourbody').innerHTML = '<h3>' + t.title + '</h3><p style="margin:4px 0 8px">' + withDay(t.i, () => t.text(d)) + '</p>';
    $('t-prev').disabled = S.tourIdx === 0; $('t-next').disabled = S.tourIdx === S.tourItems.length - 1;
    $('t-go').style.display = S.i === t.i && S.phase === t.phase ? 'none' : '';
  }
  function goTour(k) { S.tourIdx = Math.max(0, Math.min(S.tourItems.length - 1, k)); pause(); S.i = S.tourItems[S.tourIdx].i; S.phase = S.tourItems[S.tourIdx].phase; render(); }

  // ---------- chart helpers ----------
  function niceTicks(lo, hi, n) {
    const span = hi - lo || Math.abs(hi) * 0.1 || 1, raw = span / n, mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) || 10 * mag;
    const out = []; for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(10));
    return { ticks: out, step };
  }
  const tickFmt = (v, step) => usd(v, step >= 1 ? 0 : step >= 0.1 ? 2 : 3);
  function pushApart(items, minGap, lo, hi) { // items: [{y}] sorted ascending by y; spreads them so labels never overlap
    items.sort((a, b) => a.y - b.y);
    for (let k = 1; k < items.length; k++) if (items[k].y - items[k - 1].y < minGap) items[k].y = items[k - 1].y + minGap;
    const over = items.length ? items[items.length - 1].y - hi : 0;
    if (over > 0) for (let k = items.length - 1; k >= 0; k--) { items[k].y -= over; if (k && items[k].y - items[k - 1].y < minGap) continue; }
    for (let k = 0; k < items.length; k++) if (items[k].y < lo) items[k].y = lo + k * minGap;
    return items;
  }

  // ---------- stage pieces ----------
  function atrChart(d) {
    const need = d.atr.need, win = d.atr.window, W = 280, Hh = 74, bw = (W - 6) / need;
    let mx = 0; win.forEach((t) => { mx = Math.max(mx, t.tr * S.F); }); if (d.atr.value) mx = Math.max(mx, d.atr.value * S.F); mx = mx || 1;
    let s = '<svg viewBox="0 0 ' + W + ' ' + Hh + '" role="img" aria-label="The last ' + win.length + ' daily price ranges">';
    for (let k = 0; k < need; k++) {
      const x = 3 + k * bw;
      if (k < win.length) { const h = Math.max(1, (win[k].tr * S.F / mx) * 36); s += '<rect x="' + (x + 1).toFixed(1) + '" y="' + (56 - h).toFixed(1) + '" width="' + (bw - 2).toFixed(1) + '" height="' + h.toFixed(1) + '" rx="2" fill="var(--ink2)" opacity=".55"><title>' + win[k].date + ': range ' + P(win[k].tr) + '</title></rect>'; }
      else s += '<rect x="' + (x + 1).toFixed(1) + '" y="52" width="' + (bw - 2).toFixed(1) + '" height="4" rx="2" fill="none" stroke="var(--axis)"/>';
    }
    if (d.atr.value) { const y = 56 - (d.atr.value * S.F / mx) * 36; s += '<line x1="3" x2="' + (W - 3) + '" y1="' + y.toFixed(1) + '" y2="' + y.toFixed(1) + '" stroke="var(--s4)" stroke-width="2"/><text x="3" y="9" class="tick" style="fill:var(--ink)"><tspan style="fill:var(--s4);font-weight:700">&#9472;</tspan> average of these bars = ATR ' + P(d.atr.value) + '</text>'; }
    s += '<text x="3" y="70" class="tick">older</text><text x="' + (W - 3) + '" y="70" text-anchor="end" class="tick">yesterday</text></svg>';
    return s;
  }
  function priceScale(levels, top, bot) {
    let lo = Math.min.apply(null, levels), hi = Math.max.apply(null, levels); const pad = (hi - lo || Math.abs(hi) * 0.1 || 1) * 0.15; lo -= pad; hi += pad;
    return (v) => bot - ((v - lo) / (hi - lo)) * (bot - top);
  }
  function ladder(d) {
    const p = d.plan, W = 280, Hh = 138, f = S.F;
    const lv = [{ k: 'sell', v: p.sellLimit * f, t: 'Sell trap' }, { k: 'e', v: p.E * f, t: 'Anchor' }, { k: 'close', v: d.prevClose * f, t: 'Yesterday\'s close' }];
    if (p.buyLimit > 0) lv.push({ k: 'buy', v: p.buyLimit * f, t: 'Buy trap' });
    const y = priceScale(lv.map((x) => x.v), 8, Hh - 8);
    lv.forEach((x) => { x.y = y(x.v); x.ly = x.y; });
    pushApart(lv.map((x) => ({ y: x.ly, ref: x })).sort((a, b) => a.y - b.y), 13, 10, Hh - 6).forEach((o) => { o.ref.ly = o.y; });
    let s = '<svg viewBox="0 0 ' + W + ' ' + Hh + '" role="img" aria-label="Price ladder: sell trap, anchor, yesterday\'s close, buy trap">';
    lv.forEach((x) => {
      const col = x.k === 'sell' ? 'var(--s2)' : x.k === 'buy' ? 'var(--s1)' : 'var(--ink2)';
      if (x.k === 'close') s += '<circle cx="62" cy="' + x.y.toFixed(1) + '" r="5" fill="var(--surface)" stroke="var(--ink)" stroke-width="2"/>';
      else s += '<line x1="10" x2="118" y1="' + x.y.toFixed(1) + '" y2="' + x.y.toFixed(1) + '" stroke="' + col + '" stroke-width="' + (x.k === 'e' ? 1.2 : 2.5) + '"' + (x.k === 'e' ? ' stroke-dasharray="4 3"' : '') + '/>';
      s += '<text x="126" y="' + (x.ly + 4).toFixed(1) + '" class="tick" style="fill:' + (x.k === 'close' || x.k === 'e' ? 'var(--ink2)' : col) + ';font-weight:' + (x.k === 'sell' || x.k === 'buy' ? 600 : 400) + '">' + x.t + ' ' + usd(x.v, Math.abs(x.v) < 1 ? 4 : 2) + '</text>';
    });
    return s + '</svg>';
  }
  function gauge(d) {
    const B = d.baseline, v = d.before.shareValue, mx = Math.max(v, B) * 1.3 || 1, W = 280;
    const xv = (v / mx) * (W - 20) + 4, xb = (B / mx) * (W - 20) + 4, over = v >= B;
    return '<svg viewBox="0 0 ' + W + ' 50" role="img" aria-label="Shares worth ' + usd(v) + ' against a target of ' + usd(B) + '"><rect x="4" y="16" width="' + (W - 20) + '" height="16" rx="3" fill="var(--band)"/><rect x="4" y="16" width="' + Math.max(1, xv - 4).toFixed(1) + '" height="16" rx="3" fill="var(--s7)"/>' +
      '<line x1="' + xb.toFixed(1) + '" x2="' + xb.toFixed(1) + '" y1="13" y2="37" stroke="var(--ink)" stroke-width="2"/><text x="' + xb.toFixed(1) + '" y="48" text-anchor="middle" class="tick" style="fill:var(--ink)">target ' + usd(B) + '</text>' +
      '<text x="' + Math.min(W - 6, xv + 5).toFixed(1) + '" y="10" class="tick" text-anchor="' + (xv > W - 90 ? 'end' : 'start') + '" style="fill:var(--ink)">shares now worth ' + usd(v) + (over ? ' (over)' : ' (under)') + '</text></svg>';
  }
  function thermo(d) {
    const p = d.plan, W = 280, Hh = 150, f = S.F, b = d.bar;
    const lv = [b.low * f, b.high * f, b.open * f, b.close * f];
    if (p) { lv.push(p.sellLimit * f); if (p.buyLimit > 0) lv.push(p.buyLimit * f); }
    // keep the day's range readable: ignore a trap that sits far outside it
    const dayLo = b.low * f, dayHi = b.high * f, rng = dayHi - dayLo || dayHi * 0.02;
    const near = (v) => v >= dayLo - 1.2 * rng && v <= dayHi + 1.2 * rng;
    const keep = [dayLo, dayHi].concat(p ? [p.sellLimit * f, p.buyLimit * f].filter((v) => v > 0 && near(v)) : []);
    const y = priceScale(keep, 10, Hh - 10), clampY = (v) => Math.max(6, Math.min(Hh - 6, y(v)));
    let s = '<svg viewBox="0 0 ' + W + ' ' + Hh + '" role="img" aria-label="The day\'s range against the two traps">';
    const x0 = 70;
    s += '<line x1="' + x0 + '" x2="' + x0 + '" y1="' + y(dayHi).toFixed(1) + '" y2="' + y(dayLo).toFixed(1) + '" stroke="var(--ink2)" stroke-width="2"/>';
    s += '<line x1="' + (x0 - 9) + '" x2="' + x0 + '" y1="' + y(b.open * f).toFixed(1) + '" y2="' + y(b.open * f).toFixed(1) + '" stroke="var(--ink2)" stroke-width="2"/><line x1="' + x0 + '" x2="' + (x0 + 9) + '" y1="' + y(b.close * f).toFixed(1) + '" y2="' + y(b.close * f).toFixed(1) + '" stroke="var(--ink2)" stroke-width="2"/>';
    const lab = [{ y: y(dayHi), t: 'high ' + usd(dayHi, 2), c: 'var(--ink2)' }, { y: y(dayLo), t: 'low ' + usd(dayLo, 2), c: 'var(--ink2)' }];
    if (p) {
      [['sell', p.sellLimit * f, 'var(--s2)', 'sell trap'], ['buy', p.buyLimit * f, 'var(--s1)', 'buy trap']].forEach((q) => {
        if (!(q[1] > 0)) return; const off = !near(q[1]), yy = clampY(q[1]);
        s += '<line x1="6" x2="150" y1="' + yy.toFixed(1) + '" y2="' + yy.toFixed(1) + '" stroke="' + q[2] + '" stroke-width="2.5"/>';
        lab.push({ y: yy, t: q[3] + ' ' + usd(q[1], 2) + (off ? (q[0] === 'buy' ? ' (far below)' : ' (far above)') : ''), c: q[2], bold: true });
      });
    }
    d.fills.forEach((fl) => { if (fl.side === 'init') return; const yy = clampY(fl.price * f); s += fl.side === 'buy' ? '<path class="mk-buy" d="M' + x0 + ' ' + (yy - 6) + 'L' + (x0 - 6) + ' ' + (yy + 5) + 'L' + (x0 + 6) + ' ' + (yy + 5) + 'Z"/>' : '<path class="mk-sell" d="M' + x0 + ' ' + (yy + 6) + 'L' + (x0 - 6) + ' ' + (yy - 5) + 'L' + (x0 + 6) + ' ' + (yy - 5) + 'Z"/>'; });
    const sp = lab.map((l) => ({ y: l.y, l })).sort((a, b2) => a.y - b2.y); pushApart(sp, 13, 8, Hh - 4);
    sp.forEach((o) => { s += '<text x="158" y="' + (o.y + 4).toFixed(1) + '" class="tick" style="fill:' + o.l.c + ';font-weight:' + (o.l.bold ? 600 : 400) + '">' + o.l.t + '</text>'; });
    s += '<text x="' + (x0 - 12) + '" y="' + (Hh - 1) + '" text-anchor="end" class="tick">open</text><text x="' + (x0 + 12) + '" y="' + (Hh - 1) + '" class="tick">close</text></svg>';
    return s;
  }

  function stageHtml(id, n, title, plain, body, why) {
    const open = S.open[id] ? ' open' : '';
    return '<div class="sthead"><span class="num">' + n + '</span><h3>' + title + '</h3></div><p class="plain">' + plain + '</p>' + body + '<details data-id="' + id + '"' + open + '><summary>Why it works this way</summary>' + why + '</details>';
  }
  const kv = (rows) => '<div class="kv">' + rows.map((r) => '<span>' + r[0] + '</span><span>' + r[1] + '</span>').join('') + '</div>';
  const setStage = (id, cls, html) => { const e = $(id); e.className = 'stage' + (cls ? ' ' + cls : ''); e.innerHTML = html; };

  function renderStages(d) {
    const ph = S.phase, B = d.baseline, M = S.M.config.M, p = d.plan, A = d.atr;
    const waitMsg = (t) => '<p class="wait">' + t + '</p>';
    // 1. what it knows
    let b1;
    if (d.kind === 'open') b1 = waitMsg('Day one. There is no history yet, so there is nothing to measure. The machine holds ' + usd(S.M.config.capital) + ' in cash.');
    else b1 = '<div class="viz">' + atrChart(d) + '</div>' + kv([
      ['Yesterday\'s close', P(d.prevClose)],
      ['ATR (14-day average range)', A.value ? P(A.value) + ' (' + pc(A.pct) + ' of price)' : 'not ready: ' + A.have + ' of ' + A.need + ' days'],
      ['Shares held', Sh(d.before.shares) + ' (worth ' + usd(d.before.shareValue) + ')'],
      ['Cash reserve', usd(d.before.ocr)], [isScaled() ? 'Baseline today (' + pc(shareOf(), 0) + ' of the account)' : 'Baseline (target for the shares)', usd(B)]]);
    setStage('st1', '', stageHtml('st1', 1, 'What it knows tonight', 'Only yesterday and before. The machine never looks ahead. The grey bars are each day\'s price range; their average is the ATR, its yardstick for how jumpy the market is.', b1,
      '<p>Using a <b>measured</b> yardstick instead of a fixed percentage means the machine adapts: in a wild market the traps sit further out and the orders are larger; in a calm one they tighten. The numbers it uses are all from the past, so there is nothing to predict.</p>'));
    // 2. anchor
    let b2;
    if (!p) b2 = waitMsg(d.kind === 'open' ? 'Nothing to anchor yet: no shares held.' : d.kind === 'warmup' ? 'Not yet: the machine is still collecting price ranges (stage 1).' : 'No shares held, so there is no anchor.');
    else {
      const gap = d.prevClose * 1 / p.E - 1;
      b2 = '<div class="formula">' + (isScaled() ? 'baseline <b>B</b> = ' + pc(shareOf(), 0) + ' &times; account ' + usd(d.before.account) + ' = <b>' + usd(B) + '</b><br>' : '') + 'anchor <b>E</b> = baseline &divide; shares<br>E = ' + usd(B) + ' &divide; ' + shNum(d.before.shares) + ' = <b>' + P(p.E) + '</b></div><div class="viz">' + gauge(d) + '</div>' +
        '<p class="plain" style="color:var(--ink)">Yesterday\'s close (' + P(d.prevClose) + ') is <b>' + pc(Math.abs(gap)) + (gap >= 0 ? ' above' : ' below') + '</b> the anchor, so the share bucket is ' + (gap >= 0 ? 'worth more than' : 'worth less than') + ' its ' + usd(B) + ' target. ' + (gap >= 0 ? 'The machine leans toward selling.' : 'The machine leans toward buying.') + '</p>';
    }
    setStage('st2', '', stageHtml('st2', 2, 'Find the anchor', 'The price at which the shares it holds are worth exactly the baseline. It is the machine\'s sense of "fair": above it the bucket is over target, below it, under.', b2,
      '<p>This turns "buy low, sell high" into arithmetic. Because E = baseline &divide; shares, every sale raises E (fewer shares) and every buy lowers it (more shares), so the anchor <b>follows</b> the machine\'s own trades. In a long rise it keeps selling slices, which keeps lifting the anchor, which is one reason this approach lags a plain buy-and-hold in a big bull run.</p>'));
    // 3. traps
    let b3;
    if (!p) b3 = waitMsg('Needs an anchor and an ATR first.');
    else b3 = '<div class="formula">' + sell('sell trap') + ' = E + ' + num(S.M.config.sellAtr, 2) + ' &times; ATR<br>= ' + P(p.E) + ' + ' + num(S.M.config.sellAtr, 2) + ' &times; ' + P(A.value) + ' = <b>' + P(p.sellLimit) + '</b><br>' + buy('buy trap') + ' = E &minus; ' + num(S.M.config.buyAtr, 2) + ' &times; ATR<br>= ' + P(p.E) + ' &minus; ' + num(S.M.config.buyAtr, 2) + ' &times; ' + P(A.value) + ' = <b>' + (p.buyLimit > 0 ? P(p.buyLimit) : 'below $0') + '</b></div><div class="viz">' + ladder(d) + '</div>';
    setStage('st3', '', stageHtml('st3', 3, 'Set the two traps', 'Two prices written down before the market opens: sell if it rises to the top one, buy if it falls to the bottom one.', b3,
      '<p>The traps are <b>not symmetric</b>: the sell trap is close to the anchor (0.5 ATR) and the buy trap is far (2 ATR). The machine is eager to take small gains and picky about what counts as a real dip. The price of that eagerness: when the market trends up it sells all the way up.</p><p>It also never has to guess direction: both orders sit there every day, and the market decides which, if either, springs.</p>'));
    // 4. sizes
    let b4;
    if (!p) b4 = waitMsg('Needs the traps first.');
    else {
      const x = d.extra;
      let buyLine;
      if (p.buyQty > 0) buyLine = buy('BUY') + ' up to <b>' + Sh(p.buyQty) + '</b> (about ' + usd(x.buyUsd) + ') at ' + P(p.buyLimit) + ' or lower' + (x.cappedByCash ? '. <i>Capped by the cash that is left.</i>' : p.buyFactor < 1 ? '. <i>Shrunk because the reserve is thin.</i>' : '');
      else buyLine = buy('No buy order tonight') + ': ' + (p.buyLimit <= 0 ? 'the buy trap would be below $0.' : d.before.ocr <= 1e-9 ? 'the cash reserve is empty.' : x.buyRoundedAway ? 'whole-share rounding leaves less than one share.' : 'the size works out to nothing.');
      const sellLine = p.sellQty > 0 ? sell('SELL') + ' <b>' + Sh(p.sellQty) + '</b> (about ' + usd(x.sellUsd) + ') at ' + P(p.sellLimit) + ' or higher' + (x.cappedByShares ? '. <i>Capped by the shares held.</i>' : '') : sell('No sell order tonight') + ': ' + (x.sellRoundedAway ? 'whole-share rounding leaves less than one share.' : 'no shares to sell.');
      b4 = '<div class="formula">trade size <b>T</b> = baseline &times; ATR% &times; M<br>= ' + usd(B) + ' &times; ' + pc(p.atrPct) + ' &times; ' + num(M, 2) + ' = <b>' + usd(p.T) + '</b><br>reserve health <b>H</b> = cash &divide; baseline = ' + usd(d.before.ocr) + ' &divide; ' + usd(B) + ' = <b>' + pc(p.H) + '</b><br>buy factor = min(1, H &divide; ' + pc(S.M.config.healthFloor, 0) + ') = <b>' + pc(p.buyFactor, 0) + '</b></div>' +
        '<p style="margin:6px 0 2px">' + buyLine + '</p><p style="margin:2px 0">' + sellLine + '</p>';
    }
    setStage('st4', ph === 0 ? 'now' : '', stageHtml('st4', 4, 'Decide how much', 'Each order is a small slice of the baseline, sized by how jumpy the market is. The buy is cut further when the cash reserve is running low.', b4,
      '<p>Sizing by volatility means a wild day moves more dollars than a calm one, but never more than a slice. The <b>buy factor</b> is a brake: as the reserve drains, buys shrink (and below 50% health the income stops), so the machine does not spend its last cash on the first dip. When the cash is gone it simply cannot buy.</p>'));
    // 5. market day
    const mk = ph >= 1;
    let b5;
    if (!mk) b5 = waitMsg('The market has not opened. The two orders are waiting at the broker.');
    else if (d.kind === 'open') b5 = '<p style="margin:4px 0">At the open the machine buys ' + buy(Sh(d.fills[0].qty)) + ' at the opening price, <b>' + P(d.fills[0].price) + '</b>, spending about ' + usd(d.fills[0].usd) + '. No limit order today: this is the one market order.</p>';
    else {
      const bb = d.bar, tch = d.touches;
      let chips = '';
      let res = '';
      if (p) {
        chips = '<div class="chips"><span class="chip' + (tch.buy ? ' hit' : '') + '">' + (tch.buy ? '&#10003; ' : '') + 'low ' + P(bb.low) + (d.extra.buyReached ? ' reached' : ' did not reach') + ' the buy trap</span><span class="chip' + (tch.sell ? ' hit sell' : '') + '">' + (tch.sell ? '&#10003; ' : '') + 'high ' + P(bb.high) + (d.extra.sellReached ? ' reached' : ' did not reach') + ' the sell trap</span></div>';
        res = d.fills.length ? '<ul style="margin:4px 0 0;padding-left:18px">' + d.fills.map((f) => '<li>' + (f.side === 'buy' ? buy('Bought') : sell('Sold')) + ' ' + Sh(f.qty) + ' at <b>' + P(f.price) + '</b> (' + usd(f.usd) + ')' + (f.gap ? ' &mdash; the market opened ' + (f.side === 'buy' ? 'below' : 'above') + ' the trap, so it filled at the open' : ' &mdash; filled at the trap price') + '</li>').join('') + '</ul>' + (tch.both ? '<p class="plain">Both traps sprang. ' + (d.fills[0].side === 'buy' ? 'The buy trap is nearer the open, so it went first.' : 'The sell trap is nearer the open, so it went first.') + '</p>' : '') :
          '<p style="margin:4px 0">Nothing filled. ' + (d.extra.buyReached && !p.buyQty ? 'The low did reach the buy trap, but there was no buy order to fill.' : 'Both orders expire at the close.') + '</p>';
      } else res = '<p style="margin:4px 0">No orders were set today, so the market day changes nothing. Closing price ' + P(bb.close) + '.</p>';
      b5 = '<div class="viz">' + thermo(d) + '</div>' + chips + res;
    }
    setStage('st5', ph === 1 ? 'now' : mk ? '' : 'off', stageHtml('st5', 5, 'The market day', 'The market decides. An order fills only if the day\'s price range actually reaches its trap. If the market opens beyond the trap, it fills at the open instead.', b5,
      '<p>A <b>limit order</b> says "buy at this price or better". The machine can never be forced to pay more than its trap. The limit of a daily-bar test: a bar shows the day\'s low and high but not their order, so on a day that reaches both traps the model assumes the trap nearer the open goes first. And "reached" is treated as "filled in full", which is friendlier than real queues.</p>'));
    // 6. settle
    const st = ph >= 2;
    let b6;
    if (!st) b6 = waitMsg('Waiting for the close.');
    else {
      const a = d.after, bf = d.before;
      const rows = [['Shares held', shNum(bf.shares) + ' &rarr; ' + shNum(a.shares)], ['Cash reserve', usd(bf.ocr) + ' &rarr; ' + usd(a.ocr)], ['Income taken out (total)', usd(bf.banked) + ' &rarr; ' + usd(a.banked)], ['Reserve health', pc(bf.health) + ' &rarr; ' + pc(a.health)]];
      let valve = '';
      const sl = d.fills.filter((f) => f.side === 'sell');
      if (sl.length) valve = sl.map((f) => '<div class="formula">sale ' + usd(f.usd) + ' &middot; health at the time ' + pc(f.healthBefore, 0) + '<br>' + (d.incomeGate && !d.incomeGate.ok ? 'the account is ' + pc(1 - d.incomeGate.level / d.incomeGate.peak, 0) + ' below its best, more than the ' + pc(d.incomeGate.tol, 0) + ' allowed &rarr; <b>no income</b>, harvest waits for a high' : f.healthBefore < S.M.config.incomeMinHealth ? 'below ' + pc(S.M.config.incomeMinHealth, 0) + ' &rarr; <b>no income</b>' : 'income share = min(' + pc(S.M.config.incomeMaxShare, 0) + ', H &divide; 2) = <b>' + pc(f.incomeShare, 0) + '</b>') + '<br>&rarr; ' + usd(f.income) + ' leaves the account, ' + usd(f.kept) + ' goes to the cash reserve</div>').join('');
      else if (d.fills.length) valve = '<p class="plain">No sale today, so no income.</p>';
      b6 = kv(rows) + valve + '<p class="plain" style="margin-top:6px">Tomorrow\'s anchor: ' + usd(nextBaseline(d)) + (isScaled() ? ' (' + pc(shareOf(), 0) + ' of the account)' : '') + ' &divide; ' + shNum(a.shares) + ' = <b>' + (a.shares > 0 ? P(nextBaseline(d) / a.shares) : 'n/a') + '</b></p>';
    }
    setStage('st6', ph === 2 ? 'now' : st ? '' : 'off', stageHtml('st6', 6, 'Settle the books', 'Fills change the share count and the cash. Part of any sale\'s proceeds is moved out of the account as income, if the reserve is healthy enough.', b6,
      '<p>The income rule is the "harvest": once the reserve is at least half full, up to half of each sale leaves the account for good. That locks in gains, but it also shrinks the account that keeps trading, and the money sits at 0%. The headline "strategy value" counts income as if it were still invested, while only the account earns anything.</p>'));
  }

  // ---------- chart ----------
  function renderChart(d) {
    const box = $('chart'), W = Math.max(320, box.clientWidth || 900), narrow = W < 640;
    const Hh = narrow ? 300 : 360, L = 54, R = narrow ? 92 : 156, T = 22, Bm = 34;
    const N = S.win, i = S.i, ph = S.phase, F = S.F, M = S.M, bars = M.bars;
    const first = i - N, cw = (W - L - R) / (N + 1);
    const last = ph >= 1 ? i : i - 1;
    const colX = (j) => L + (j - first + 0.5) * cw;
    const p = M.plan(i);
    let lo = Infinity, hi = -Infinity;
    for (let j = Math.max(0, first); j <= last; j++) { lo = Math.min(lo, bars[j].low * F); hi = Math.max(hi, bars[j].high * F); }
    if (!isFinite(lo)) { lo = bars[i].open * F * 0.95; hi = bars[i].open * F * 1.05; }
    const span = hi - lo || hi * 0.1, levels = [];
    const near = (v) => v > 0 && v >= lo - 0.6 * span && v <= hi + 0.6 * span;
    if (p) { [p.sellLimit, p.E, p.buyLimit].forEach((v) => { if (near(v * F)) { lo = Math.min(lo, v * F); hi = Math.max(hi, v * F); } }); }
    const pad = (hi - lo) * 0.07; lo -= pad; hi += pad;
    const y = (v) => T + (1 - (v - lo) / (hi - lo)) * (Hh - T - Bm);
    const yc = (v) => Math.max(T + 4, Math.min(Hh - Bm - 4, y(v)));
    let s = '<svg viewBox="0 0 ' + W + ' ' + Hh + '" width="' + W + '" height="' + Hh + '" role="img" aria-label="Candlestick chart of the last ' + N + ' days with the two traps">';
    const tk = niceTicks(lo, hi, 5);
    tk.ticks.forEach((v) => { s += '<line class="grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v).toFixed(1) + '" y2="' + y(v).toFixed(1) + '"/><text class="tick" x="' + (L - 6) + '" y="' + (y(v) + 4).toFixed(1) + '" text-anchor="end">' + tickFmt(v, tk.step) + '</text>'; });
    s += '<line class="axis" x1="' + L + '" x2="' + (W - R) + '" y1="' + (Hh - Bm) + '" y2="' + (Hh - Bm) + '"/>';
    // today column
    s += '<rect class="cd-today" x="' + (colX(i) - cw / 2).toFixed(1) + '" y="' + T + '" width="' + cw.toFixed(1) + '" height="' + (Hh - T - Bm) + '"/>';
    s += '<text class="tick" x="' + colX(i).toFixed(1) + '" y="' + (T - 7) + '" text-anchor="middle" style="fill:var(--ink)">' + (ph === 0 ? 'today (before the open)' : 'today') + '</text>';
    // x labels
    const stepX = Math.max(1, Math.ceil((N + 1) / (narrow ? 4 : 7)));
    for (let j = Math.max(0, first); j <= i; j += 1) { if (((j - first) % stepX) !== 0 && j !== i) continue; if (j !== i && i - j < stepX * 0.6) continue; const dt = bars[j].date; s += '<text class="tick" x="' + colX(j).toFixed(1) + '" y="' + (Hh - 12) + '" text-anchor="middle">' + dt.slice(5) + (dt.slice(0, 4) !== bars[i].date.slice(0, 4) || j === Math.max(0, first) ? '<tspan x="' + colX(j).toFixed(1) + '" dy="12">' + dt.slice(0, 4) + '</tspan>' : '') + '</text>'; }
    // past trap dashes (the machine re-plans every day)
    for (let j = Math.max(0, first); j < i; j++) {
      const q = M.plan(j); if (!q) continue; const x1 = colX(j) - cw * 0.42, x2 = colX(j) + cw * 0.42;
      [[q.sellLimit, 'trap-sell'], [q.buyLimit, 'trap-buy']].forEach((t) => { const v = t[0] * F; if (v > 0 && v >= lo && v <= hi) s += '<line class="' + t[1] + '" x1="' + x1.toFixed(1) + '" x2="' + x2.toFixed(1) + '" y1="' + y(v).toFixed(1) + '" y2="' + y(v).toFixed(1) + '" stroke-width="1.6" opacity=".55"/>'; });
    }
    // candles
    for (let j = Math.max(0, first); j <= last; j++) {
      const b = bars[j], x = colX(j), bw2 = Math.max(2, cw * 0.55), up = b.close >= b.open;
      const yo = y(b.open * F), ycl = y(b.close * F), top = Math.min(yo, ycl), h = Math.max(1.5, Math.abs(yo - ycl));
      s += '<line class="cd-wick" x1="' + x.toFixed(1) + '" x2="' + x.toFixed(1) + '" y1="' + y(b.high * F).toFixed(1) + '" y2="' + y(b.low * F).toFixed(1) + '"/><rect class="' + (up ? 'cd-up' : 'cd-down') + '" x="' + (x - bw2 / 2).toFixed(1) + '" y="' + top.toFixed(1) + '" width="' + bw2.toFixed(1) + '" height="' + h.toFixed(1) + '" rx="1"/>';
    }
    // today's traps: full-width lines with direct labels
    if (p && ph <= 2) {
      const lines = [{ k: 'sell', v: p.sellLimit * F, t: narrow ? 'Sell ' : 'Sell trap ', c: 'sell' }, { k: 'e', v: p.E * F, t: 'Anchor ', c: 'e' }];
      if (p.buyLimit > 0) lines.push({ k: 'buy', v: p.buyLimit * F, t: narrow ? 'Buy ' : 'Buy trap ', c: 'buy' });
      const lab = [];
      lines.forEach((l) => {
        const off = l.v < lo ? 'down' : l.v > hi ? 'up' : null, yy = yc(l.v);
        s += '<line class="trap-' + (l.k === 'e' ? 'e' : l.k) + '" x1="' + L + '" x2="' + (W - R) + '" y1="' + yy.toFixed(1) + '" y2="' + yy.toFixed(1) + '" stroke-width="' + (l.k === 'e' ? 1.2 : 2.4) + '"' + (l.k === 'e' ? ' stroke-dasharray="5 4"' : '') + '/>';
        lab.push({ y: yy, ref: l, off });
      });
      lab.sort((a, b) => a.y - b.y); pushApart(lab, 14, T + 6, Hh - Bm - 2);
      lab.forEach((o) => { s += '<text class="tr-lbl-' + (o.ref.c) + '" x="' + (W - R + 6) + '" y="' + (o.y + 4).toFixed(1) + '">' + o.ref.t + usd(o.ref.v, Math.abs(o.ref.v) < 1 ? 4 : 2) + (o.off === 'down' ? ' &darr;' : o.off === 'up' ? ' &uarr;' : '') + '</text>'; });
    }
    // fills
    for (let j = Math.max(0, first); j <= last; j++) {
      for (const f of M.detail(j).fills) {
        const x = colX(j), yy = y(f.price * F);
        s += f.side === 'sell' ? '<path class="mk-sell" d="M' + x.toFixed(1) + ' ' + (yy + 7).toFixed(1) + 'L' + (x - 6.5).toFixed(1) + ' ' + (yy - 5).toFixed(1) + 'L' + (x + 6.5).toFixed(1) + ' ' + (yy - 5).toFixed(1) + 'Z"/>' : '<path class="mk-buy" d="M' + x.toFixed(1) + ' ' + (yy - 7).toFixed(1) + 'L' + (x - 6.5).toFixed(1) + ' ' + (yy + 5).toFixed(1) + 'L' + (x + 6.5).toFixed(1) + ' ' + (yy + 5).toFixed(1) + 'Z"/>';
      }
    }
    // hit targets
    for (let j = Math.max(0, first); j <= i; j++) s += '<rect class="hit" data-j="' + j + '" x="' + (colX(j) - cw / 2).toFixed(1) + '" y="' + T + '" width="' + cw.toFixed(1) + '" height="' + (Hh - T - Bm) + '"/>';
    box.innerHTML = s + '</svg>';
    $('chartnote').textContent = 'The last ' + N + ' days. Click a day to jump to it. The short blue and orange ticks are the traps the machine set on each earlier day: they move every day because it re-plans every evening.' + (F > 1 ? ' Prices are shown as quoted on the selected day.' : '');
    box.querySelectorAll('.hit').forEach((r) => {
      r.addEventListener('mousemove', (e) => showTip(e, +r.getAttribute('data-j')));
      r.addEventListener('mouseleave', () => { $('tip').style.display = 'none'; });
      r.addEventListener('click', () => { pause(); S.i = +r.getAttribute('data-j'); S.phase = 2; render(); });
    });
  }
  function dayOutcome(dd, hideToday) {
    if (dd.kind === 'open') return 'Opening purchase: ' + Sh(dd.fills[0].qty) + ' at ' + P(dd.fills[0].price);
    if (hideToday) return 'waiting for the open';
    if (dd.kind === 'warmup') return 'warming up, no orders';
    if (!dd.fills.length) return 'nothing filled';
    return dd.fills.map((f) => (f.side === 'buy' ? 'bought ' : 'sold ') + Sh(f.qty) + ' @ ' + P(f.price) + (f.income > 0 ? ' (income ' + usd(f.income) + ')' : '')).join('; ');
  }
  function showTip(e, j) {
    const dd = S.M.detail(j), q = dd.plan, tip = $('tip'), hide = j === S.i && S.phase === 0;
    tip.innerHTML = '<div class="tipdate"><b>' + dd.date + '</b> &middot; ' + weekday(dd.date) + '</div>' + (hide ? '<div>Today, before the open.</div>' : '<div>open ' + P(dd.bar.open) + ' &middot; high ' + P(dd.bar.high) + '<br>low ' + P(dd.bar.low) + ' &middot; close ' + P(dd.bar.close) + '</div>') +
      (q ? '<div class="tipextra">' + sell('sell trap') + ' ' + P(q.sellLimit) + ' &middot; anchor ' + P(q.E) + '<br>' + buy('buy trap') + ' ' + (q.buyLimit > 0 ? P(q.buyLimit) : 'n/a') + '</div>' : '') + '<div class="tipextra">' + dayOutcome(dd, hide) + '</div>';
    tip.style.display = 'block';
    const w = tip.offsetWidth; tip.style.left = Math.max(8, Math.min(window.innerWidth - w - 8 + window.scrollX, e.pageX + 14)) + 'px'; tip.style.top = (e.pageY + 14) + 'px';
  }
  function renderWindowTable() {
    if (!$('tabledet').open) return;
    const M = S.M, i = S.i; let rows = '';
    for (let j = Math.max(0, i - S.win); j <= i; j++) {
      const dd = M.detail(j), q = dd.plan, hide = j === i && S.phase === 0;
      rows += '<tr><th scope="row">' + dd.date + '</th>' + (hide ? '<td colspan="4">(today, before the open)</td>' : '<td>' + P(dd.bar.open) + '</td><td>' + P(dd.bar.high) + '</td><td>' + P(dd.bar.low) + '</td><td>' + P(dd.bar.close) + '</td>') + '<td>' + (q ? P(q.sellLimit) : '') + '</td><td>' + (q ? P(q.E) : '') + '</td><td>' + (q && q.buyLimit > 0 ? P(q.buyLimit) : '') + '</td><td style="text-align:left">' + dayOutcome(dd, hide) + '</td></tr>';
    }
    $('tbl-window').innerHTML = '<table><caption>The chart\'s days as numbers (' + (S.F > 1 ? 'prices as quoted on the selected day' : 'split-adjusted prices') + ')</caption><thead><tr><th scope="col">Date</th><th scope="col">Open</th><th scope="col">High</th><th scope="col">Low</th><th scope="col">Close</th><th scope="col">Sell trap</th><th scope="col">Anchor</th><th scope="col">Buy trap</th><th scope="col" style="text-align:left">What happened</th></tr></thead><tbody>' + rows + '</tbody></table>';
  }

  // ---------- books ----------
  function renderBooks(d) {
    const ph = S.phase, a = d.after, b = d.before, done = ph >= 2;
    const dlt = (x, f) => '<td class="' + (x > 1e-12 ? 'delta-pos' : x < -1e-12 ? 'delta-neg' : '') + '">' + (Math.abs(x) < 1e-12 ? '&ndash;' : sgn(x, f)) + '</td>';
    const row = (name, bv, av, f, raw) => '<tr><th scope="row">' + name + '</th><td>' + f(bv) + '</td><td>' + (done ? f(av) : '') + '</td>' + (done ? dlt(av - bv, f) : '<td></td>') + '</tr>';
    const tot = (x) => usd(x);
    const maxT = Math.max(b.equity, a.equity, 1e-9);
    const stack = (st, lbl) => { const t = st.shareValue + st.ocr + st.banked; return '<div>' + lbl + '</div><div><div class="stackbar" style="width:' + ((t / maxT) * 100).toFixed(1) + '%" role="img" aria-label="' + lbl + ': shares ' + usd(st.shareValue) + ', cash ' + usd(st.ocr) + ', income ' + usd(st.banked) + '">' +
      [['sh', st.shareValue], ['cs', st.ocr], ['in', st.banked]].map((x) => x[1] > 0 ? '<div class="seg ' + x[0] + '" style="width:' + (x[1] / t * 100).toFixed(2) + '%"></div>' : '').join('') + '</div><span class="hint">shares ' + usd(st.shareValue) + ' &middot; cash ' + usd(st.ocr) + ' &middot; income ' + usd(st.banked) + ' &middot; total ' + usd(t) + '</span></div>'; };
    $('booksbody').innerHTML = '<div class="tw"><table><caption class="sr">Balances before and after the day</caption><thead><tr><th scope="col"></th><th scope="col">Before the day</th><th scope="col">' + (done ? 'After the close' : 'After the close (not yet)') + '</th><th scope="col">Change</th></tr></thead><tbody>' +
      row('Shares held', b.shares, a.shares, (x) => shNum(x)) + row('Share bucket value', b.shareValue, a.shareValue, usd) + row('Cash reserve', b.ocr, a.ocr, usd) + row('Income taken out so far', b.banked, a.banked, usd) +
      '<tr><th scope="row">Total (counting income)</th><td>' + tot(b.equity) + '</td><td>' + (done ? tot(a.equity) : '') + '</td>' + (done ? dlt(a.equity - b.equity, usd) : '<td></td>') + '</tr>' +
      '<tr><th scope="row">Reserve health</th><td>' + pc(b.health) + '</td><td>' + (done ? pc(a.health) : '') + '</td><td></td></tr></tbody></table></div>' +
      '<div class="stack">' + stack(Object.assign({}, b), 'Before') + (done ? stack(a, 'After') : '') + '</div>' +
      '<p class="legend"><span class="lg"><span class="sw" style="background:var(--s7)"></span>Shares</span><span class="lg"><span class="sw" style="background:var(--s6)"></span>Cash reserve</span><span class="lg"><span class="sw" style="background:var(--s5)"></span>Income taken out</span></p>' +
      (d.i === 0 ? '' : '<p class="hint">Shares are valued at the close of the day shown (before: yesterday\'s close; after: today\'s). A price move alone changes the "after" total even on a day with no trade.</p>');
  }

  // ---------- log ----------
  function renderLog() {
    const M = S.M, i = S.i; let rows = '', shown = 0;
    for (let j = i; j >= 0 && shown < 12; j--) {
      const dd = M.detail(j), hide = j === i && S.phase === 0;
      if (S.tradesOnly && !dd.fills.length && j !== i) continue;
      shown++;
      rows += '<tr class="click' + (j === i ? ' sel' : '') + '" data-j="' + j + '"><th scope="row">' + dd.date + '</th>' + (hide ? '<td colspan="4" style="text-align:left">(today: before the open)</td>' : '<td>' + P(dd.bar.open) + '</td><td>' + P(dd.bar.high) + '</td><td>' + P(dd.bar.low) + '</td><td>' + P(dd.bar.close) + '</td>') + '<td>' + (dd.plan && dd.plan.buyLimit > 0 ? P(dd.plan.buyLimit) : '') + '</td><td>' + (dd.plan ? P(dd.plan.sellLimit) : '') + '</td><td style="text-align:left">' + dayOutcome(dd, hide) + '</td></tr>';
    }
    $('logbody').innerHTML = '<table><thead><tr><th scope="col">Date</th><th scope="col">Open</th><th scope="col">High</th><th scope="col">Low</th><th scope="col">Close</th><th scope="col">Buy trap</th><th scope="col">Sell trap</th><th scope="col" style="text-align:left">What happened</th></tr></thead><tbody>' + rows + '</tbody></table>';
    $('logbody').querySelectorAll('tr.click').forEach((r) => r.addEventListener('click', () => { pause(); S.i = +r.getAttribute('data-j'); S.phase = 2; render(); }));
  }

  // ---------- timeline ----------
  function renderTimeline() {
    const box = $('timeline'), W = Math.max(320, box.clientWidth || 900), Hh = 70, n = S.M.n, bars = S.M.bars;
    const lg = bars.map((b) => Math.log(b.close)), mn = Math.min.apply(null, lg), mx = Math.max.apply(null, lg);
    const x = (k) => 4 + (k / (n - 1)) * (W - 8), y = (v) => 6 + (1 - (v - mn) / (mx - mn || 1)) * (Hh - 24);
    const step = Math.max(1, Math.floor(n / (W * 1.2)));
    let path = ''; for (let k = 0; k < n; k += step) path += (path ? 'L' : 'M') + x(k).toFixed(1) + ' ' + y(lg[k]).toFixed(1); path += 'L' + x(n - 1).toFixed(1) + ' ' + y(lg[n - 1]).toFixed(1);
    let s = '<svg viewBox="0 0 ' + W + ' ' + Hh + '" width="' + W + '" height="' + Hh + '" role="img" aria-label="' + SYM + ' price history with the current day marked" style="cursor:pointer"><rect class="passed" x="4" y="4" width="' + Math.max(0, x(S.i) - 4).toFixed(1) + '" height="' + (Hh - 20) + '"/><path class="pricepath" d="' + path + '"/>';
    let lastYear = '';
    bars.forEach((b, k) => { const yr = b.date.slice(0, 4); if (yr !== lastYear) { lastYear = yr; if (+yr % 2 === 0 || n < 800) s += '<text class="tick" x="' + x(k).toFixed(1) + '" y="' + (Hh - 3) + '" text-anchor="middle">' + yr + '</text>'; } });
    s += '<line class="hereline" x1="' + x(S.i).toFixed(1) + '" x2="' + x(S.i).toFixed(1) + '" y1="4" y2="' + (Hh - 16) + '"/><circle class="heredot" cx="' + x(S.i).toFixed(1) + '" cy="' + y(lg[S.i]).toFixed(1) + '" r="5"/><rect id="tlhit" x="0" y="0" width="' + W + '" height="' + Hh + '" fill="transparent"/></svg>';
    box.innerHTML = s;
    $('tlhit').addEventListener('click', (e) => { const r = $('tlhit').getBoundingClientRect(); pause(); S.i = Math.max(0, Math.min(n - 1, Math.round(((e.clientX - r.left) / r.width * W - 4) / (W - 8) * (n - 1)))); render(); });
  }

  // ---------- header / summary ----------
  function summaryHtml(d) {
    const ph = S.phase, p = d.plan, cfg = S.M.config;
    if (d.kind === 'open') {
      if (ph === 0) return 'Day one. The machine owns nothing yet. At the open it will spend the baseline (' + usd(cfg.baseline) + ') on shares and keep the other ' + usd(cfg.capital - cfg.baseline) + ' as cash.';
      if (ph === 1) return 'At the open the machine buys ' + buy(Sh(d.fills[0].qty)) + ' at ' + P(d.fills[0].price) + ' (about ' + usd(d.fills[0].usd) + '). It will place no orders until it has ' + d.atr.need + ' days of price ranges to measure.';
      return 'End of day one: ' + Sh(d.after.shares) + ' (worth ' + usd(d.after.shareValue) + ') and a cash reserve of ' + usd(d.after.ocr) + '. Now it waits.';
    }
    if (d.kind === 'warmup') return ph === 0 ? 'Still watching: ' + d.atr.have + ' of ' + d.atr.need + ' daily ranges collected. No orders tonight.' : ph === 1 ? 'No orders were set, so the market day changes nothing. The price closed at ' + P(d.bar.close) + '.' : 'End of day: nothing traded. Balances are unchanged apart from the shares\' price.';
    if (d.kind === 'idle') return 'No shares are held, so the machine has no anchor and sets no orders.';
    if (ph === 0) {
      const by = p.buyQty > 0 ? buy('BUY') + ' ' + Sh(p.buyQty) + ' (about ' + usd(d.extra.buyUsd) + ') if the price falls to ' + P(p.buyLimit) : buy('no buy') + ' (' + (p.buyLimit <= 0 ? 'the trap is below $0' : d.before.ocr <= 1e-9 ? 'the cash reserve is empty' : 'the size rounds to nothing') + ')';
      const sl = p.sellQty > 0 ? sell('SELL') + ' ' + Sh(p.sellQty) + ' (about ' + usd(d.extra.sellUsd) + ') if it rises to ' + P(p.sellLimit) : sell('no sell') + ' (nothing to sell)';
      return 'Tonight the machine has set two standing orders: ' + by + '; ' + sl + '. Yesterday closed at ' + P(d.prevClose) + '.';
    }
    if (ph === 1) {
      if (!d.fills.length) return 'The price ranged from ' + P(d.bar.low) + ' to ' + P(d.bar.high) + ' and never reached a trap, so <b>nothing happened</b>. Both orders expire; tomorrow it starts again.';
      return d.fills.map((f) => (f.side === 'buy' ? buy('Bought ') : sell('Sold ')) + Sh(f.qty) + ' at ' + P(f.price) + ' (' + usd(f.usd) + ')' + (f.gap ? ', at the open because the market gapped past the trap' : ', when the price reached the trap')).join('. Then ') + '.';
    }
    const dsh = d.after.shares - d.before.shares, dc = d.after.ocr - d.before.ocr, di = d.after.banked - d.before.banked;
    if (!d.fills.length) return 'End of day: no trade, so shares and cash are unchanged. The total moved only because the shares\' price moved (' + sgn(d.after.equity - d.before.equity, usd) + ').';
    return 'End of day: shares ' + sgn(dsh, (x) => shNum(x)) + ', cash reserve ' + sgn(dc, usd) + ', income taken out ' + sgn(di, usd) + '. Tomorrow\'s anchor is ' + P(nextBaseline(d) / d.after.shares) + '.';
  }
  const PHASES = ['Before the open', 'Market day', 'After the close'];
  function renderHead(d) {
    $('dayhead').textContent = d.date;
    $('daymeta').textContent = weekday(d.date) + ' · day ' + num(S.i + 1, 0) + ' of ' + num(S.M.n, 0) + (S.F > 1 ? ' · prices as quoted that day' : '');
    $('phases').innerHTML = PHASES.map((t, k) => '<button type="button" data-ph="' + k + '" aria-pressed="' + (S.phase === k) + '"><span class="n">' + (k + 1) + '</span>' + t + '</button>').join('');
    $('phases').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { pause(); S.phase = +b.getAttribute('data-ph'); render(); }));
    const sm = $('summary'); sm.innerHTML = summaryHtml(d);
    $('scrub').value = S.i; $('scrublbl').textContent = d.date + ' (' + num(S.i + 1, 0) + ' / ' + num(S.M.n, 0) + ')';
    $('b-back').disabled = S.i === 0 && S.phase === 0;
    $('b-step').disabled = S.i === S.M.n - 1 && S.phase === 2;
    $('b-nextday').disabled = S.i === S.M.n - 1;
    $('b-nexttrade').disabled = S.M.nextTrade(S.i, 1) === null; $('b-prevtrade').disabled = S.M.nextTrade(S.i, -1) === null;
  }

  // ---------- tune ----------
  const SLIDERS = [
    { k: 'M', label: 'Trade size (M)', min: 0.1, max: 1.5, step: 0.05, fmt: (x) => x.toFixed(2), help: 'How big each order is, as a multiple of the base slice. Bigger means bolder: more turnover and more reaction to every wiggle.' },
    { k: 'buyAtr', label: 'Buy trap: ATRs below the anchor', min: 0.5, max: 4, step: 0.25, fmt: (x) => x.toFixed(2), help: 'Further down means pickier buying: only deeper dips trigger it.' },
    { k: 'sellAtr', label: 'Sell trap: ATRs above the anchor', min: 0.1, max: 2, step: 0.1, fmt: (x) => x.toFixed(1), help: 'Closer means selling into small rises. Further means waiting for bigger pops.' },
    { k: 'healthFloor', label: 'Reserve health floor', min: 0.1, max: 0.7, step: 0.05, fmt: (x) => pc(x, 0), help: 'Below this level of cash reserve, buys shrink in proportion.' },
    { k: 'baseline', label: 'Share bucket at the start', min: 20, max: 90, step: 5, fmt: (x) => usd(x, 0), help: 'How much of the $100 starts in shares; the rest is the cash reserve. With a target that follows the account, this is the share of the account the machine tries to keep in shares.' },
  ];
  function renderTune() {
    const box = $('tunebody');
    if (!box.firstChild) {
      box.innerHTML = '<div class="crow"><span class="hint">Try a whole idea:</span><button id="p-card">The card</button><button id="p-comp">Compounding, keep everything</button><button id="p-comp70">Compounding at 70% in shares</button><button id="p-harv">Compounding, harvest only near highs</button></div>' + SLIDERS.map((s) => '<div class="row"><label for="sl-' + s.k + '">' + s.label + '</label><input type="range" id="sl-' + s.k + '" min="' + s.min + '" max="' + s.max + '" step="' + s.step + '"><output id="ov-' + s.k + '" for="sl-' + s.k + '"></output><small>' + s.help + '</small></div>').join('') +
        '<div class="row"><label for="s-bmode">What the share target does as the account grows</label><select id="s-bmode"><option value="fixed">Stays at the same dollars (the card)</option><option value="scaled">Follows the account up and down (compounding)</option></select><span></span><small>With a fixed target the machine never owns more than that many dollars of shares, however much the account grows, so winnings cannot compound: results grow in a straight line. A target that follows the account lets them compound.</small></div>' +
        '<div class="row"><label for="s-inwhen">When income may leave the account</label><select id="s-inwhen"><option value="always">Whenever the reserve is healthy (the card)</option><option value="nearHigh">Only when the account is within 5% of its best value</option></select><span></span><small>"Harvest at the right time", in the one way a rule can: take income only near a high, and keep everything while the account is down. Has no effect if sale proceeds all stay in the account (below).</small></div>' +
        '<div class="row"><label for="s-income">What happens to sale proceeds</label><select id="s-income"><option value="banked">Part leaves as income (the card)</option><option value="reinvested">Everything stays in the account</option></select><span></span><small>Income locks gains in but takes money out of the account that keeps trading.</small></div>' +
        '<div class="row"><label for="s-round">Shares</label><select id="s-round"><option value="hybrid">Fractional while under 30 real shares (the card)</option><option value="whole">Whole shares only</option></select><span></span><small>With a $50 baseline each trade is a dollar or two, so whole-share rounding almost never lets an order through and the machine barely trades. The closer it gets to doing nothing, the closer it lands to plain buy-and-hold, which is exactly what you will see.</small></div>';
      let t = null;
      const apply = () => { clearTimeout(t); t = setTimeout(() => { const keepI = S.i; rebuild(); S.i = Math.min(keepI, S.M.n - 1); render(); }, 120); };
      SLIDERS.forEach((s) => { const inp = $('sl-' + s.k); inp.addEventListener('input', () => { const v = +inp.value; S.params[s.k] = v; if (s.k === 'baseline') S.params.capital = Math.max(+(BASE.capital !== undefined ? BASE.capital : DEF.capital), v); $('ov-' + s.k).textContent = s.fmt(v); apply(); }); });
      $('s-income').addEventListener('change', (e) => { S.params.incomeMode = e.target.value; apply(); });
      $('s-bmode').addEventListener('change', (e) => { S.params.baselineMode = e.target.value; apply(); });
      $('s-inwhen').addEventListener('change', (e) => { S.params.incomeWhen = e.target.value; apply(); });
      const preset = (id, p) => $(id).addEventListener('click', () => { clearTimeout(t); S.params = Object.assign({}, p); const keepI = S.i; rebuild(); S.i = Math.min(keepI, S.M.n - 1); render(); });
      preset('p-card', {}); preset('p-comp', { baselineMode: 'scaled', incomeMode: 'reinvested' }); preset('p-comp70', { baselineMode: 'scaled', incomeMode: 'reinvested', baseline: 70 }); preset('p-harv', { baselineMode: 'scaled', incomeWhen: 'nearHigh' });
      $('s-round').addEventListener('change', (e) => { S.params.rounding = e.target.value; apply(); });
      $('t-reset').addEventListener('click', () => { S.params = {}; const keepI = S.i; rebuild(); S.i = Math.min(keepI, S.M.n - 1); render(); });
    }
    SLIDERS.forEach((s) => { $('sl-' + s.k).value = val(s.k); $('ov-' + s.k).textContent = s.fmt(val(s.k)); });
    $('s-income').value = val('incomeMode'); $('s-round').value = val('rounding'); $('s-bmode').value = val('baselineMode'); $('s-inwhen').value = val('incomeWhen');
    const m = S.M.summary, base = S.B.summary, custom = Object.keys(S.params).length > 0;
    $('strip').innerHTML = '<div><b>' + usd(m.final) + '</b><span>' + (custom ? 'with your settings' : 'with the card\'s rules') + ': ' + usd(m.account) + ' still in the account + ' + usd(m.banked) + ' income</span></div>' + (custom ? '<div><b>' + usd(base.final) + '</b><span>with the card\'s rules</span></div>' : '') + '<div><b>' + usd(m.hold) + '</b><span>just buying and holding ' + SYM + '</span></div><div><b>' + num(m.buys + m.sells, 0) + '</b><span>trades (' + num(m.buys, 0) + ' buys, ' + num(m.sells, 0) + ' sells) from ' + S.M.bars[0].date + '</span></div>';
    $('t-reset').disabled = !custom;
  }

  // ---------- scoreboard: the machine vs doing nothing ----------
  const FACTS = window.__FACTS__ || null;
  const signed = (x, d) => (x >= 0 ? '+' : '−') + (Math.abs(x) * 100).toFixed(d === undefined ? 1 : d) + '%';
  // value of a series at the close of the day the page is on (phase 0 = still yesterday's close)
  function nowAt(key) { const idx = S.phase === 0 ? S.i - 1 : S.i; return idx < 0 ? S.M.config.capital : S.M.race.eq[key][idx]; }
  function renderVs() {
    $('vs').innerHTML = '<b>The same day, three ways to hold ' + usd(S.M.config.capital, 0) + ':</b> machine ' + usd(nowAt('machine')) + ' &middot; just holding ' + SYM + ' ' + usd(nowAt('hold')) + ' &middot; 50/50, never trade ' + usd(nowAt('split')) + ' <a href="#score">full scoreboard</a>';
  }
  function logTicks(lo, hi) {
    const out = []; for (let k = Math.floor(Math.log10(lo)); k <= Math.ceil(Math.log10(hi)); k++) [1, 2, 5].forEach((m) => { const v = m * Math.pow(10, k); if (v >= lo && v <= hi) out.push(v); });
    const dec = out.filter((v) => /^10*$/.test(String(Math.round(v)))); return dec.length >= 3 ? dec : out;
  }
  function renderScore() {
    const R = S.M.race, n = S.M.n, bars = S.M.bars, cap = S.M.config.capital, atEnd = $('r-end').checked, m = atEnd ? n - 1 : S.i;
    const sM = R.stat(R.eq.machine, m), sH = R.stat(R.eq.hold, m), sS = R.stat(R.eq.split, m), asof = bars[m].date;
    const acct = R.eq.account[m], income = sM.final - acct;
    const dd = (st) => 'worst fall from a peak ' + signed(st.maxDD, 1);
    const tile = (cls, name, st, extra) => '<div class="tile"><div class="nm"><span class="sw' + (cls === 's' ? ' dash' : '') + '" style="' + (cls === 'm' ? 'background:var(--s3)' : cls === 'h' ? 'background:var(--s4)' : '') + '"></span>' + name + '</div><div class="big">' + usd(sSel(cls).final) + '</div><div class="sm">' + num(sSel(cls).multiple, sSel(cls).multiple < 10 ? 2 : 1) + '&times; the ' + usd(cap, 0) + (m > 0 ? ', ' + signed(sSel(cls).cagr, 1) + ' a year' : '') + '</div><div class="sm">' + dd(sSel(cls)) + '</div>' + (extra ? '<div class="sm">' + extra + '</div>' : '') + '</div>';
    const sSel = (c) => (c === 'm' ? sM : c === 'h' ? sH : sS);
    $('tiles').innerHTML =
      tile('m', 'The machine (counting its income)', sM, usd(acct) + ' still in the account + ' + usd(income) + ' income taken out') +
      tile('h', 'Buy ' + usd(cap, 0) + ' of ' + SYM + ' and hold', sH, 'on ' + asof + (sH.final > 0 ? '; the machine is at ' + pc(sM.final / sH.final, 0) + ' of this' : '')) +
      tile('s', (Math.abs(S.M.config.baseline / cap - 0.5) < 1e-9 ? 'Half shares, half cash' : Math.round(S.M.config.baseline / cap * 100) + '% shares, the rest cash') + ', never trade', sS, usd(S.M.config.baseline, 0) + ' of ' + SYM + ' and ' + usd(cap - S.M.config.baseline, 0) + ' in cash from day one');
    $('scorelegend').innerHTML = '<span class="lg"><span class="sw" style="background:var(--s3)"></span> the machine</span><span class="lg"><span class="sw" style="background:var(--s4)"></span> buy and hold</span><span class="lg"><span class="sw dash"></span> half shares, half cash, no trading</span><span class="lg">log scale: each gridline is 10&times; (or 2&times;, 5&times;) the one below</span>';
    // chart (log scale: the machine and the holder end up an order of magnitude apart)
    const box = $('scorechart'), W = Math.max(320, box.clientWidth || 900), narrow = W < 640, H = narrow ? 250 : 320, L = 56, Rm = narrow ? 84 : 116, T = 14, Bm = 26;
    const all = [].concat(R.eq.machine, R.eq.hold, R.eq.split), lo = Math.min.apply(null, all) * 0.85, hi = Math.max.apply(null, all) * 1.2, llo = Math.log10(lo), lhi = Math.log10(hi);
    const x = (k) => L + (k / Math.max(1, n - 1)) * (W - L - Rm), y = (v) => T + (1 - (Math.log10(Math.max(v, lo)) - llo) / (lhi - llo)) * (H - T - Bm);
    let g = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" role="img" aria-label="Value of the machine, of buy and hold, and of a no-trade half and half split over the whole run, on a log scale">';
    logTicks(lo, hi).forEach((v) => { g += '<line class="grid" x1="' + L + '" x2="' + (W - Rm) + '" y1="' + y(v).toFixed(1) + '" y2="' + y(v).toFixed(1) + '"/><text class="tick" x="' + (L - 6) + '" y="' + (y(v) + 4).toFixed(1) + '" text-anchor="end">' + usd(v, 0) + '</text>'; });
    g += '<line class="axis" x1="' + L + '" x2="' + (W - Rm) + '" y1="' + (H - Bm) + '" y2="' + (H - Bm) + '"/>';
    const yrs = []; let lastY = ''; bars.forEach((b, k) => { const yy = b.date.slice(0, 4); if (yy !== lastY) { lastY = yy; yrs.push([k, yy]); } });
    const stepY = Math.max(1, Math.ceil(yrs.length / (narrow ? 4 : 9)));
    if (yrs.length >= 3) yrs.forEach((t, j) => { if (j % stepY === 0) g += '<text class="tick" x="' + x(t[0]).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle">' + t[1] + '</text>'; });
    else [0, 1, 2, 3, 4].forEach((q) => { const k = Math.round(q * (n - 1) / 4); g += '<text class="tick" x="' + x(k).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle">' + bars[k].date.slice(2) + '</text>'; });
    const path = (arr) => { let d = ''; for (let k = 0; k < n; k++) d += (k ? 'L' : 'M') + x(k).toFixed(1) + ' ' + y(arr[k]).toFixed(1); return d; };
    g += '<path class="ln ln-s" d="' + path(R.eq.split) + '"/><path class="ln ln-h" d="' + path(R.eq.hold) + '"/><path class="ln ln-m" d="' + path(R.eq.machine) + '"/>';
    g += '<line class="sc-here" x1="' + x(m).toFixed(1) + '" x2="' + x(m).toFixed(1) + '" y1="' + T + '" y2="' + (H - Bm) + '"/>';
    const lab = [{ y: y(R.eq.hold[m]), t: 'Hold ' + usd(R.eq.hold[m], 0), c: 'h' }, { y: y(R.eq.machine[m]), t: 'Machine ' + usd(R.eq.machine[m], 0), c: 'm' }, { y: y(R.eq.split[m]), t: '50/50 ' + usd(R.eq.split[m], 0), c: 's' }];
    lab.forEach((l) => { g += '<circle class="dot-' + l.c + '" cx="' + x(m).toFixed(1) + '" cy="' + l.y.toFixed(1) + '" r="4.5"/>'; });
    const sp = lab.map((l) => ({ y: l.y, l: l })).sort((a, b) => a.y - b.y); pushApart(sp, 14, T + 8, H - Bm - 2);
    const onRight = x(m) < W - Rm - 4;
    sp.forEach((o) => { g += '<text class="sc-lbl" x="' + (onRight ? x(m) + 9 : x(m) + 9).toFixed(1) + '" y="' + (o.y + 4).toFixed(1) + '">' + o.l.t + '</text>'; });
    g += '<rect class="schit" x="' + L + '" y="' + T + '" width="' + (W - L - Rm) + '" height="' + (H - T - Bm) + '" fill="transparent" style="cursor:pointer"/></svg>';
    box.innerHTML = g;
    const hit = box.querySelector('.schit'), idxAt = (e) => { const r = hit.getBoundingClientRect(); return Math.max(0, Math.min(n - 1, Math.round(((e.clientX - r.left) / r.width) * (n - 1)))); };
    hit.addEventListener('mousemove', (e) => { const k = idxAt(e), tip = $('tip'); tip.innerHTML = '<div class="tipdate"><b>' + bars[k].date + '</b></div><div>machine ' + usd(R.eq.machine[k]) + '<br>buy and hold ' + usd(R.eq.hold[k]) + '<br>half and half ' + usd(R.eq.split[k]) + '</div><div class="tipextra">click to move the machine to this day</div>'; tip.style.display = 'block'; const w = tip.offsetWidth; tip.style.left = Math.max(8, Math.min(window.innerWidth - w - 8 + window.scrollX, e.pageX + 14)) + 'px'; tip.style.top = (e.pageY + 14) + 'px'; });
    hit.addEventListener('mouseleave', () => { $('tip').style.display = 'none'; });
    hit.addEventListener('click', (e) => { pause(); S.i = idxAt(e); S.phase = 2; render(); });
    $('scorenote').textContent = 'Both start with ' + usd(cap, 0) + ' on ' + bars[0].date + '. The vertical line is ' + asof + (atEnd ? ', the last day of the data' : ', the day you are viewing') + '. Click the chart to move the machine to that day.';

    // facts, all computed from the two runs above
    const ratio = sM.final / sH.final, f = [];
    f.push('<b>The answer for ' + asof + ':</b> holding turned ' + usd(cap, 0) + ' into <b>' + usd(sH.final) + '</b> (' + num(sH.multiple, 1) + '&times;, ' + signed(sH.cagr) + ' a year). The machine turned it into <b>' + usd(sM.final) + '</b> (' + num(sM.multiple, 2) + '&times;, ' + signed(sM.cagr) + ' a year), including ' + usd(income) + ' of income it took out along the way. Holding ' + (sH.final >= sM.final ? 'finished <b>' + num(sH.final / sM.final, 1) + '&times; ahead</b>.' : 'finished behind the machine.'));
    const aheadN = R.eq.machine.slice(0, m + 1).filter((v, k) => v > R.eq.hold[k]).length, tot = m + 1;
    let lastA = -1; for (let k = m; k >= 0; k--) if (R.eq.machine[k] > R.eq.hold[k]) { lastA = k; break; }
    f.push('The machine was ahead of holding on <b>' + num(aheadN, 0) + ' of ' + num(tot, 0) + ' days (' + pc(aheadN / tot, 0) + ')</b>' + (lastA >= 0 && lastA < m ? '; the last time was ' + bars[lastA].date + ' (' + usd(R.eq.machine[lastA]) + ' vs ' + usd(R.eq.hold[lastA]) + ') and holding has led ever since.' : lastA === m ? ' and it is ahead on this day.' : '.'));
    f.push('<b>What holding cost to sit through:</b> a fall of <b>' + signed(sH.maxDD, 1) + '</b> (from ' + usd(R.eq.hold[Math.max(0, sH.ddPeak)]) + ' on ' + bars[Math.max(0, sH.ddPeak)].date + ' to ' + usd(R.eq.hold[sH.ddTrough]) + ' on ' + bars[sH.ddTrough].date + '). The machine\'s worst was ' + signed(sM.maxDD, 1) + (sM.maxDD > sH.maxDD ? ' (counting income)' : '') + '.');
    if (sH.high.i < m && sH.final / sH.high.v - 1 < -0.2) f.push('<b>"Today" depends on the day you look.</b> Holding peaked at ' + usd(sH.high.v) + ' on ' + bars[sH.high.i].date + ' and by ' + asof + ' had given back <b>' + pc(1 - sH.final / sH.high.v, 0) + '</b> of it. The machine peaked at ' + usd(sM.high.v) + ' on ' + bars[sM.high.i].date + '. Move the vertical line (the radio above, or click the chart) to see the gap on other days.');
    // calendar years
    const ye = R.yearEnds.filter((y) => y.i <= m); if (!ye.length || ye[ye.length - 1].i !== m) ye.push({ i: m, date: asof, machine: R.eq.machine[m], hold: R.eq.hold[m], split: R.eq.split[m] }); const rows = []; let pm = cap, ph = cap, ps = cap; const win = [], hl = [], ml = [];
    ye.forEach((y) => { const rm = y.machine / pm - 1, rh = y.hold / ph - 1, rs = y.split / ps - 1; rows.push({ date: y.date, y: y.date.slice(0, 4), m: y.machine, h: y.hold, s: y.split, rm: rm, rh: rh, rs: rs }); if (rm > rh) win.push(y.date.slice(0, 4)); if (rh < 0) hl.push(y.date.slice(0, 4)); if (rm < 0) ml.push(y.date.slice(0, 4)); pm = y.machine; ph = y.hold; ps = y.split; });
    f.push('<b>Where the machine does better:</b> it beat holding in <b>' + win.length + ' of ' + rows.length + ' calendar years' + ' (the first runs from ' + bars[0].date + ', the last to ' + asof + ')' + '</b>' + (win.length ? ': ' + win.join(', ') : '') + '. Holding lost money in ' + (hl.length ? hl.join(', ') : 'no year') + '; the machine lost money in ' + (ml.length ? ml.join(', ') : 'no year') + '.');
    $('scorefacts').innerHTML = f.map((t) => '<li>' + t + '</li>').join('');
    // why
    const shVal = S.M.detail(m).after.shareValue, init = S.M.config.capital - S.M.config.baseline;
    $('scorewhy').innerHTML =
      '<div><b class="wh">1. Half the money never played</b>Only ' + usd(S.M.config.baseline, 0) + ' of the ' + usd(cap, 0) + ' started in shares; ' + usd(init, 0) + ' sat in cash at 0%. The control line does just that, with no trading, and ends at ' + usd(sS.final) + ' (' + pc(sS.final / sH.final, 0) + ' of holding). That is the cost of keeping a reserve.</div>' +
      '<div><b class="wh">2. Then its own trading cost more</b>Against that no-trade split the machine ' + (sM.final < sS.final ? 'ended at ' + usd(sM.final) + ' instead of ' + usd(sS.final) + ' (' + pc(sM.final / sS.final, 0) + ')' : 'ended at ' + usd(sM.final) + ' vs ' + usd(sS.final)) + '. It sells shares into every rise, so only <b>' + usd(shVal) + '</b> of its ' + usd(sM.final) + ' is still in shares on ' + asof + ', and the income it takes out earns nothing (0%).</div>' +
      '<div><b class="wh">3. What it bought: a smoother ride</b>Worst fall ' + signed(sM.maxDD, 0) + ' against ' + signed(sH.maxDD, 0) + ' for holding. The price of that: by ' + asof + ' its cash reserve is down to ' + usd(S.M.detail(m).after.ocr) + ' (health ' + pc(S.M.detail(m).after.health, 0) + '), so in a further fall it would have ' + (S.M.detail(m).after.health < S.M.config.healthFloor ? 'little' : 'only so much') + ' left to buy with. Whether the smoother ride is worth giving up most of the gain is the real question; the rules cannot answer it, you have to.</div>';
    // grid / rolling facts from the full backtest (build time)
    if (FACTS) {
      let t = 'From the full backtest (' + FACTS.from + ' to ' + FACTS.to + ', report.md): ' + num(FACTS.gridRuns, 0) + ' different settings of the machine were tried and <b>' + (FACTS.gridBeat === 0 ? 'none' : pc(FACTS.gridBeat, 0)) + '</b> ended ahead of buy and hold (best ' + usd(FACTS.gridBest, 0) + ', worst ' + usd(FACTS.gridWorst, 0) + ').';
      (FACTS.rolling || []).forEach((r) => { t += ' Starting a fresh ' + usd(S.M.config.capital, 0) + ' at the start of every quarter and stopping ' + r.years + ' years later, the machine beat holding in ' + pc(r.beat, 0) + ' of ' + r.windows + ' windows (median: ' + pc(r.medianRatio, 0) + ' of holding\'s result); holding lost money in ' + pc(r.holdLost, 0) + ' of them and the machine in ' + pc(r.machineLost, 0) + '.'; });
      $('scorebt').innerHTML = t;
    } else $('scorebt').textContent = '';
    // table twin
    if ($('scoredet').open) $('scoretable').innerHTML = '<table><caption>Value at each year end (the last row is ' + asof + ')</caption><thead><tr><th scope="col">Year end</th><th scope="col">Machine</th><th scope="col">Buy and hold</th><th scope="col">Half / half, no trades</th><th scope="col">Machine, that year</th><th scope="col">Holding, that year</th></tr></thead><tbody>' +
      rows.map((r) => '<tr><th scope="row">' + r.date + '</th><td>' + usd(r.m) + '</td><td>' + usd(r.h) + '</td><td>' + usd(r.s) + '</td><td>' + signed(r.rm, 1) + '</td><td>' + signed(r.rh, 1) + '</td></tr>').join('') + '</tbody></table>';
  }

  // ---------- main render ----------
  let raf = 0;
  function render() {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(draw);
  }
  function draw() {
    S.F = S.quoted ? S.M.scaleAt(S.i) : 1;
    const d = S.M.detail(S.i);
    renderHead(d); renderStages(d); renderChart(d); renderBooks(d); renderLog(); renderTimeline(); renderTour(); renderWindowTable(); renderVs(); renderScore(); renderTune();
    $('chartlegend').innerHTML = '<span class="lg"><svg width="14" height="14" aria-hidden="true"><rect class="cd-up" x="3" y="2" width="8" height="10"/></svg> closed higher than it opened</span><span class="lg"><svg width="14" height="14" aria-hidden="true"><rect class="cd-down" x="3" y="2" width="8" height="10"/></svg> closed lower</span><span class="lg"><span class="sw" style="background:var(--s1)"></span>buy trap, <span style="color:var(--s1)">&#9650;</span> a buy</span><span class="lg"><span class="sw" style="background:var(--s2)"></span>sell trap, <span style="color:var(--s2)">&#9660;</span> a sell</span><span class="lg">dashed: the anchor</span>';
  }

  // ---------- navigation ----------
  function pause() { if (S.timer) { clearInterval(S.timer); S.timer = null; } const b = $('b-play'); b.setAttribute('aria-pressed', 'false'); b.innerHTML = '&#9654; Play'; $('summary').setAttribute('aria-live', 'polite'); }
  function stepFwd() { if (S.phase < 2) { S.phase++; return true; } if (S.i < S.M.n - 1) { S.i++; S.phase = 0; return true; } return false; }
  function stepBack() { if (S.phase > 0) { S.phase--; return true; } if (S.i > 0) { S.i--; S.phase = 2; return true; } return false; }
  function setDay(i) { S.i = Math.max(0, Math.min(S.M.n - 1, i)); }
  const SPEEDS = { slow: { ms: 1500, days: 0 }, fast: { ms: 450, days: 0 }, d4: { ms: 250, days: 1 }, d20: { ms: 50, days: 1 }, d100: { ms: 100, days: 10 } };
  function play() {
    if (S.timer) { pause(); return; }
    const sp = SPEEDS[S.speed], b = $('b-play'); b.setAttribute('aria-pressed', 'true'); b.innerHTML = '&#10074;&#10074; Pause'; $('summary').setAttribute('aria-live', 'off');
    if (sp.days && S.phase !== 2) S.phase = 2;
    S.timer = setInterval(() => {
      let ok = true;
      if (sp.days) { if (S.i < S.M.n - 1) setDay(S.i + sp.days); else ok = false; S.phase = 2; } else ok = stepFwd();
      if (!ok) pause(); draw();
    }, sp.ms);
  }

  function setStartDate(str) {
    const idx = ALL.findIndex((b) => b.date >= str), msg = $('startmsg');
    if (str < ALL[0].date) { msg.textContent = 'The data starts on ' + ALL[0].date + ', so the machine starts there.'; S.start = 0; }
    else if (idx < 0 || idx > ALL.length - MINBARS) { msg.textContent = 'Pick a date on or before ' + ALL[ALL.length - MINBARS].date + ' so there are enough days to watch.'; $('startdate').value = ALL[S.start].date; return; }
    else { S.start = idx; msg.textContent = ALL[idx].date !== str ? 'No trading on ' + str + ', so it starts on ' + ALL[idx].date + '.' : ''; }
    $('startdate').value = ALL[S.start].date; pause(); S.i = 0; S.phase = 0; rebuild(); render();
  }

  function wire() {
    $('startdate').min = ALL[0].date; $('startdate').max = ALL[ALL.length - MINBARS].date; $('startdate').value = ALL[0].date;
    $('b-step').addEventListener('click', () => { pause(); stepFwd(); render(); });
    $('b-back').addEventListener('click', () => { pause(); stepBack(); render(); });
    $('b-nextday').addEventListener('click', () => { pause(); setDay(S.i + 1); render(); });
    $('b-nexttrade').addEventListener('click', () => { pause(); const t = S.M.nextTrade(S.i, 1); if (t !== null) S.i = t; render(); });
    $('b-prevtrade').addEventListener('click', () => { pause(); const t = S.M.nextTrade(S.i, -1); if (t !== null) S.i = t; render(); });
    $('b-play').addEventListener('click', play);
    $('s-speed').addEventListener('change', (e) => { S.speed = e.target.value; if (S.timer) { pause(); play(); } });
    $('scrub').addEventListener('input', (e) => { pause(); S.i = +e.target.value; render(); });
    $('startdate').addEventListener('change', (e) => { if (e.target.value) setStartDate(e.target.value); });
    $('c-quoted').addEventListener('change', (e) => { S.quoted = e.target.checked; render(); });
    $('s-win').addEventListener('change', (e) => { S.win = +e.target.value; render(); });
    $('c-trades').addEventListener('change', (e) => { S.tradesOnly = e.target.checked; render(); });
    $('tabledet').addEventListener('toggle', () => render());
    $('scoredet').addEventListener('toggle', () => render());
    $('r-end').addEventListener('change', () => render()); $('r-day').addEventListener('change', () => render());
    $('b-tour').addEventListener('click', () => { S.tourOn = !S.tourOn; render(); });
    $('t-prev').addEventListener('click', () => goTour(S.tourIdx - 1));
    $('t-next').addEventListener('click', () => goTour(S.tourIdx + 1));
    $('t-go').addEventListener('click', () => goTour(S.tourIdx));
    document.addEventListener('toggle', (e) => { const d = e.target; if (d && d.tagName === 'DETAILS' && d.getAttribute('data-id')) S.open[d.getAttribute('data-id')] = d.open; }, true);
    document.addEventListener('keydown', (e) => {
      const t = e.target && e.target.tagName; if (t === 'INPUT' || t === 'SELECT' || t === 'TEXTAREA' || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'ArrowRight') { e.preventDefault(); pause(); if (e.shiftKey) setDay(S.i + 1); else stepFwd(); render(); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); pause(); if (e.shiftKey) setDay(S.i - 1); else stepBack(); render(); }
      else if (e.key === ' ' && t !== 'BUTTON') { e.preventDefault(); play(); }
    });
    let rt; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => render(), 100); });
  }

  rebuild();
  wire();
  const hash = /#day=(\d{4}-\d{2}-\d{2})/.exec(location.hash || '');
  if (hash) { const k = S.M.bars.findIndex((b) => b.date >= hash[1]); if (k >= 0) { S.i = k; S.phase = 2; S.tourOn = false; } }
  else if (S.tourItems.length) { S.tourIdx = 0; S.i = S.tourItems[0].i; S.phase = S.tourItems[0].phase; }
  draw();
  window.__machine = { S: S, render: draw, rebuild: rebuild, goTour: goTour };
})();
