/* Browser-side renderer for chart.html. Reads window.__DATA__ (written by src/chart.js). No dependencies. */
(function () {
  'use strict';
  var D = window.__DATA__;
  var N = D.dates.length;
  var NS = 'http://www.w3.org/2000/svg';

  function el(name, attrs, parent) {
    var e = document.createElementNS(NS, name);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  var money = function (v) { return v >= 1000 ? '$' + Math.round(v).toLocaleString('en-US') : v >= 100 ? '$' + v.toFixed(0) : '$' + v.toFixed(2); };
  var pctf = function (v, d) { return (v * 100).toFixed(d === undefined ? 1 : d) + '%'; };

  function ddOf(arr) { var p = D.capital; return arr.map(function (v) { p = Math.max(p, v); return v / p - 1; }); }
  function prep() { D.dd = { strat: ddOf(D.strat), bh: ddOf(D.bh), exb: ddOf(D.exb), st: ddOf(D.st) }; }
  prep();

  var LINES = [
    { key: 'strat', name: 'Strategy (incl. banked income)', short: 'Strategy', cls: 's1' },
    { key: 'bh', name: 'SOXL buy & hold', short: 'Buy & hold', cls: 's2' },
    { key: 'exb', name: 'Strategy ex-banked (account only)', short: 'Account only', cls: 's3' },
    { key: 'st', name: 'Static 50/50, never trades', short: 'Static 50/50', cls: 's4', dash: true }
  ];
  var STACK = [
    { key: 'pos', name: 'Shares held (market value)', cls: 's7' },
    { key: 'ocr', name: 'Cash reserve (OCR)', cls: 's6' },
    { key: 'banked', name: 'Income banked outside the account', cls: 's5' }
  ];

  var range = [0, N - 1];
  var hoverIdx = null;
  var panels = [];
  var tip = document.getElementById('tip');

  // ---------- scales and ticks ----------
  function niceLogTicks(lo, hi) {
    var out = [], e = Math.floor(Math.log10(lo)) - 1;
    for (; Math.pow(10, e) <= hi * 10; e++) {
      [1, 2, 5].forEach(function (m) { var v = m * Math.pow(10, e); if (v >= lo && v <= hi) out.push(v); });
    }
    return out;
  }
  function niceLinTicks(lo, hi, n) {
    var span = hi - lo, step = Math.pow(10, Math.floor(Math.log10(span / n))), err = (span / n) / step;
    step *= err >= 7.5 ? 10 : err >= 3.5 ? 5 : err >= 1.5 ? 2 : 1;
    var out = [];
    for (var v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(Math.abs(v) < 1e-9 ? 0 : v);
    return out;
  }
  function xTicks(i0, i1) {
    var y0 = +D.dates[i0].slice(0, 4), y1 = +D.dates[i1].slice(0, 4), spanY = (i1 - i0) / 252, ticks = [];
    function firstOn(s) { for (var i = i0; i <= i1; i++) if (D.dates[i] >= s) return i; return -1; }
    if (spanY > 3) {
      for (var y = y0; y <= y1 + 1; y++) { var i = firstOn(y + '-01-01'); if (i >= i0 && i <= i1 && i > i0 + 20) ticks.push({ i: i, label: String(y) }); }
    } else {
      var step = spanY > 1.2 ? 3 : 1, mo = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      for (var yy = y0; yy <= y1; yy++) for (var m = 1; m <= 12; m += step) {
        var s = yy + '-' + (m < 10 ? '0' : '') + m + '-01', j = firstOn(s);
        if (j > i0 + 5 && j <= i1) ticks.push({ i: j, label: mo[m - 1] + (m === 1 ? ' ' + yy : '') });
      }
    }
    return ticks;
  }

  // ---------- one panel ----------
  function Panel(cfg) {
    this.cfg = cfg;
    this.host = document.getElementById(cfg.id);
    this.svg = null;
  }
  Panel.prototype.draw = function () {
    var c = this.cfg, host = this.host;
    host.textContent = '';
    var W = Math.max(320, host.clientWidth), H = c.height;
    var narrow = W < 640;
    // same right margin on every panel so the time axes line up and the crosshair reads straight down
    var m = { l: 56, r: narrow ? 70 : 168, t: 16, b: 26 };
    var svg = el('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, role: 'img', 'aria-label': c.title }, host);
    this.svg = svg; this.W = W; this.H = H; this.m = m;
    var i0 = range[0], i1 = range[1], n = i1 - i0;
    var pw = W - m.l - m.r, ph = H - m.t - m.b;
    var X = function (i) { return m.l + (n ? ((i - i0) / n) * pw : 0); };
    this.X = X; this.i0 = i0; this.i1 = i1; this.pw = pw;

    // y domain
    var lo = Infinity, hi = -Infinity, k, i, arrs = c.series.map(function (s) { return c.data(s.key); });
    if (c.stack) {
      lo = 0; for (i = i0; i <= i1; i++) { var t = 0; c.series.forEach(function (s) { t += c.data(s.key)[i]; }); hi = Math.max(hi, t); }
    } else {
      arrs.forEach(function (a) { for (i = i0; i <= i1; i++) { lo = Math.min(lo, a[i]); hi = Math.max(hi, a[i]); } });
      if (c.yMin !== undefined) lo = Math.min(lo, c.yMin);
      if (c.yMax !== undefined) hi = Math.max(hi, c.yMax);
    }
    var log = c.scale === 'log', Y, ticks;
    if (log) {
      lo = Math.min(lo, D.capital) * 0.85; hi = hi * 1.15;
      var a = Math.log(lo), b = Math.log(hi);
      Y = function (v) { return m.t + ph - ((Math.log(v) - a) / (b - a)) * ph; };
      ticks = niceLogTicks(lo, hi);
    } else {
      var pad = (hi - lo) * 0.06 || 1; if (c.yMin === undefined && !c.stack) lo -= pad; hi += pad; if (c.yMax !== undefined) hi = c.yMax;
      Y = function (v) { return m.t + ph - ((v - lo) / (hi - lo)) * ph; };
      ticks = niceLinTicks(lo, hi, 5);
    }
    this.Y = Y;

    // stress bands
    D.stress.forEach(function (s) {
      var a0 = Math.max(i0, s.i0), a1 = Math.min(i1, s.i1);
      if (a1 <= a0) return;
      var x0 = X(a0), x1 = X(a1);
      el('rect', { x: x0, y: m.t, width: x1 - x0, height: ph, class: 'band' }, svg);
      if (c.bandLabels && x1 - x0 > 34) { var tx = el('text', { x: (x0 + x1) / 2, y: m.t + 10, class: 'bandlbl', 'text-anchor': 'middle' }, svg); tx.textContent = s.label; }
    });
    // grid + y labels
    ticks.forEach(function (v) {
      var y = Y(v);
      el('line', { x1: m.l, x2: W - m.r, y1: y, y2: y, class: 'grid' }, svg);
      var t = el('text', { x: m.l - 8, y: y + 4, class: 'tick', 'text-anchor': 'end' }, svg); t.textContent = c.yFmt(v);
    });
    el('line', { x1: m.l, x2: W - m.r, y1: m.t + ph, y2: m.t + ph, class: 'axis' }, svg);
    var lastTickX = -1e9;
    xTicks(i0, i1).forEach(function (tk) {
      var x = X(tk.i);
      if (x - lastTickX < 48) return; // thin crowded labels on narrow screens
      lastTickX = x;
      el('line', { x1: x, x2: x, y1: m.t + ph, y2: m.t + ph + 4, class: 'axis' }, svg);
      var t = el('text', { x: x, y: m.t + ph + 18, class: 'tick', 'text-anchor': 'middle' }, svg); t.textContent = tk.label;
    });
    // reference lines
    (c.refs || []).forEach(function (r) {
      if (r.v < lo || r.v > hi) return;
      var y = Y(r.v);
      el('line', { x1: m.l, x2: W - m.r, y1: y, y2: y, class: 'ref' }, svg);
      var t = el('text', { x: m.l + 6, y: y - 5, class: 'reflbl' }, svg); t.textContent = r.label;
    });
    if (c.shadeBelow !== undefined) {
      var ys = Y(c.shadeBelow);
      el('rect', { x: m.l, y: ys, width: pw, height: m.t + ph - ys, class: 'shade' }, svg);
    }

    // marks
    if (c.stack) {
      var base = []; for (i = i0; i <= i1; i++) base.push(0);
      c.series.forEach(function (s) {
        var arr = c.data(s.key), top = [], pts = [];
        for (i = i0; i <= i1; i++) top.push(base[i - i0] + arr[i]);
        for (i = i0; i <= i1; i++) pts.push(X(i) + ',' + Y(top[i - i0]));
        for (i = i1; i >= i0; i--) pts.push(X(i) + ',' + Y(base[i - i0]));
        el('polygon', { points: pts.join(' '), class: 'area ' + s.cls }, svg);
        base = top;
      });
    } else {
      c.series.forEach(function (s) {
        var arr = c.data(s.key), d = '';
        for (i = i0; i <= i1; i++) d += (i === i0 ? 'M' : 'L') + X(i).toFixed(1) + ' ' + Y(arr[i]).toFixed(1);
        el('path', { d: d, class: 'line ' + s.cls + (s.dash ? ' dash' : '') }, svg);
      });
    }
    // direct labels at the right end, collision-pushed
    if (c.labels && !c.stack) {
      var items = c.series.map(function (s) { var v = c.data(s.key)[i1]; return { s: s, v: v, y: Y(v) }; }).sort(function (p, q) { return p.y - q.y; });
      for (k = 1; k < items.length; k++) if (items[k].y - items[k - 1].y < 14) items[k].y = items[k - 1].y + 14;
      items.forEach(function (it) {
        el('circle', { cx: X(i1), cy: Y(it.v), r: 3.5, class: 'dot ' + it.s.cls }, svg);
        var t = el('text', { x: X(i1) + 9, y: it.y + 4, class: 'endlbl' }, svg);
        t.textContent = narrow ? c.yFmt(it.v) : c.yFmt(it.v) + '  ' + it.s.short;
      });
    }
    // crosshair + hit layer
    this.xh = el('line', { y1: m.t, y2: m.t + ph, class: 'xh', visibility: 'hidden' }, svg);
    var self = this, hit = el('rect', { x: m.l, y: m.t, width: pw, height: ph, fill: 'transparent', tabindex: 0, 'aria-label': c.title + ': use arrow keys to read values' }, svg);
    hit.addEventListener('pointermove', function (e) {
      var r = svg.getBoundingClientRect();
      var px = (e.clientX - r.left) * (W / r.width);
      var idx = Math.round(i0 + ((px - m.l) / pw) * n);
      setHover(Math.max(i0, Math.min(i1, idx)), self, e);
    });
    hit.addEventListener('pointerleave', function () { setHover(null); });
    hit.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      var cur = hoverIdx === null ? i1 : hoverIdx;
      setHover(Math.max(i0, Math.min(i1, cur + (e.key === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 20 : 1))), self, null);
    });
    hit.addEventListener('blur', function () { setHover(null); });
  };
  Panel.prototype.setCross = function (idx) {
    if (!this.xh) return;
    if (idx === null || idx < this.i0 || idx > this.i1) { this.xh.setAttribute('visibility', 'hidden'); return; }
    var x = this.X(idx);
    this.xh.setAttribute('x1', x); this.xh.setAttribute('x2', x); this.xh.setAttribute('visibility', 'visible');
  };

  function setHover(idx, panel, ev) {
    hoverIdx = idx;
    panels.forEach(function (p) { p.setCross(idx); });
    if (idx === null || !panel) { tip.style.display = 'none'; return; }
    var c = panel.cfg;
    tip.textContent = '';
    var h = document.createElement('div'); h.className = 'tipdate'; h.textContent = D.dates[idx]; tip.appendChild(h);
    c.series.forEach(function (s) {
      var row = document.createElement('div'); row.className = 'tiprow';
      var key = document.createElement('span'); key.className = 'tipkey ' + s.cls; row.appendChild(key);
      var v = document.createElement('strong'); v.textContent = c.tipFmt(c.data(s.key)[idx], s.key); row.appendChild(v);
      var nm = document.createElement('span'); nm.className = 'tipname'; nm.textContent = ' ' + s.short; row.appendChild(nm);
      tip.appendChild(row);
    });
    if (c.tipExtra) c.tipExtra(idx).forEach(function (t) { var r = document.createElement('div'); r.className = 'tipextra'; r.textContent = t; tip.appendChild(r); });
    tip.style.display = 'block';
    var host = panel.host.getBoundingClientRect(), x = panel.X(idx) * (host.width / panel.W) + host.left, y = (ev ? ev.clientY : host.top + 40);
    var tw = tip.offsetWidth, left = x + 14; if (left + tw > window.innerWidth - 8) left = x - tw - 14;
    tip.style.left = Math.max(8, left) + window.scrollX + 'px'; tip.style.top = y + window.scrollY - 10 + 'px';
  }

  // ---------- panels ----------
  var LIN = !!D.linear, SPLIT = !!D.split;
  var LINES_MAIN = SPLIT ? [LINES[0], LINES[2], LINES[3]] : LINES;
  var P1 = new Panel({ id: 'p-equity', title: LIN ? 'Value of the original 100 dollars, linear scale' : 'Account value in dollars, log scale, starting at $100', height: 330, scale: LIN ? 'linear' : 'log', yMin: LIN ? 0 : undefined, series: LINES_MAIN, labels: true, bandLabels: true,
    data: function (k) { return D[k]; }, yFmt: money, tipFmt: function (v) { return money(v); }, yLabelW: 56,
    refs: [{ v: 100, label: 'start: $100' }] });
  var P2 = new Panel({ id: 'p-dd', title: 'Drawdown from the running peak', height: 210, series: LINES, labels: true, yMax: 0,
    data: function (k) { return D.dd[k]; }, yFmt: function (v) { return pctf(v, 0); }, tipFmt: function (v) { return pctf(v, 1); } });
  var P3 = new Panel({ id: 'p-health', title: 'Cash reserve health H, cash divided by the 50 dollar target', height: 190, series: [{ key: 'health', name: 'Health H', short: 'Health H', cls: 's1' }],
    data: function () { return D.health; }, yFmt: function (v) { return pctf(v, 0); }, tipFmt: function (v) { return pctf(v, 1); }, yMin: 0, yMax: 1.02,
    refs: [{ v: 0.35, label: 'below 35%: buys shrink' }, { v: 0.5, label: 'below 50%: no income banked' }], shadeBelow: 0.35,
    tipExtra: function (i) { return ['Cash ' + money(D.ocr[i]) + ', shares ' + D.shares[i].toFixed(3)]; } });
  var P4 = new Panel({ id: 'p-stack', title: 'Where the strategy money sits: shares, cash reserve, banked income', height: 250, stack: true, series: STACK,
    data: function (k) { return D[k]; }, yFmt: money, tipFmt: function (v) { return money(v); },
    tipExtra: function (i) { return ['Total ' + money(D.pos[i] + D.ocr[i] + D.banked[i])]; } });
  var P5 = SPLIT ? new Panel({ id: 'p-bh', title: 'Value of the original 100 dollars if you only bought SOXL, linear scale', height: 300, scale: 'linear', yMin: 0, series: [LINES[1], LINES[3]], labels: true, bandLabels: true,
    data: function (k) { return D[k]; }, yFmt: money, tipFmt: function (v) { return money(v); }, refs: [{ v: 100, label: 'start: $100' }] }) : null;
  panels = [P1, P2, P3, P4, P5].filter(function (p) { return p && p.host; });

  function drawAll() { panels.forEach(function (p) { p.draw(); }); }

  // ---------- range presets ----------
  function idxFrom(date) { for (var i = 0; i < N; i++) if (D.dates[i] >= date) return i; return N - 1; }
  function idxTo(date) { for (var i = N - 1; i >= 0; i--) if (D.dates[i] <= date) return i; return 0; }
  var PRESETS = [
    { id: 'all', label: 'All', r: function () { return [0, N - 1]; } },
    { id: '5y', label: 'Last 5 years', r: function () { return [Math.max(0, N - 1 - 5 * 252), N - 1]; } },
    { id: '3y', label: 'Last 3 years', r: function () { return [Math.max(0, N - 1 - 3 * 252), N - 1]; } },
    { id: 'covid', label: 'Covid 2020', r: function () { return [idxFrom('2020-01-02'), idxTo('2020-12-31')]; } },
    { id: '2022', label: '2022', r: function () { return [idxFrom('2022-01-01'), idxTo('2022-12-31')]; } },
    { id: '2026', label: '2026 slide', r: function () { return [idxFrom('2026-05-01'), N - 1]; } }
  ];
  var bar = document.getElementById('presets');
  if (bar) PRESETS.forEach(function (p, k) {
    var b = document.createElement('button'); b.type = 'button'; b.textContent = p.label; b.setAttribute('aria-pressed', k === 0 ? 'true' : 'false');
    b.addEventListener('click', function () {
      range = p.r(); if (range[1] - range[0] < 10) range = [0, N - 1];
      Array.prototype.forEach.call(bar.children, function (x) { x.setAttribute('aria-pressed', 'false'); });
      b.setAttribute('aria-pressed', 'true'); setHover(null); drawAll();
    });
    bar.appendChild(b);
  });

  // legends
  function legend(id, items) {
    var host = document.getElementById(id);
    if (!host) return;
    items.forEach(function (s) {
      var span = document.createElement('span'); span.className = 'lg';
      var k = document.createElement('i'); k.className = 'lgkey ' + s.cls + (s.dash ? ' dash' : ''); span.appendChild(k);
      span.appendChild(document.createTextNode(' ' + s.name)); host.appendChild(span);
    });
  }
  legend('lg-lines', LINES_MAIN); legend('lg-stack', STACK); legend('lg-bh', [LINES[1], LINES[3]]);

  // lets a host page swap in a different dataset (e.g. a new start date) without reloading
  window.__chart = { setData: function (nd) { D = nd; N = D.dates.length; prep(); range = [0, N - 1]; setHover(null); drawAll(); } };

  var rt; window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(drawAll, 80); });
  drawAll();
})();
