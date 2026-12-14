// MockTrade_app.js — the app behind the MockTrade launcher. Futures functional-test widget (NSE F&O "NFO" + MCX): pick an underlying, pick a
// contract month, tap Buy / Sell, get a mock order result.
//
// 100% SIMULATION. This script makes no network requests of its own, needs no API key, and is not
// connected to Zerodha, Kite or any trading code. Prices are made-up numbers, not market data. Orders,
// positions and failures exist only in a small file on this device (mocktrade-state.json).
// This file has no network code. Updates and the production/sandbox switch are done by the launcher
// (MockTrade.js) and Updater.js; this file only reads the result from the context it is given. It never
// contacts a broker. Trades are copied to the Google Sheet journal by Journal_<channel>.js (the only other
// network code; it talks to the journal web app and nothing else). Without that file the app works as before.
//
// Contracts are listed automatically: choose RELIANCE and you get the next three monthly contracts
// (e.g. DEC, JAN, FEB) named the way Kite names them (RELIANCE26DECFUT).
// Lot sizes and expiry rules are illustrative; only the ones marked "checked" below were cross-checked.
//
// Add a Scriptable widget (small / medium / large), choose "MockTrade". Interactive controls need
// iOS / iPadOS 17+. The look follows iOS system colours, so it adapts to light and dark mode. Tap anywhere else on the widget, or run the script in Scriptable, for the full ticket.

// What the launcher (MockTrade.js) passes in: which channel is running ("stable" or "sandbox"), the short commit,
// whether this is the owner's phone (shows the sandbox controls), and the Updater module (or null).
let CTX = { channel: "stable", sha: "", owner: false, updater: null, notice: "" }
const STORES = { stable: "mocktrade-state.json", sandbox: "mocktrade-sandbox-state.json" } // the sandbox never touches production data
const store = () => STORES[CTX.channel] || STORES.stable
const isSandbox = () => CTX.channel === "sandbox"
const STATE_VERSION = 2 // saved-data format; bump to discard older saved data
const APP_VERSION = "1.11.0" // shown bottom right of the widget
const LOTS = [1, 2, 3, 5, 10]
const PRODUCTS = ["MIS", "NRML"] // CNC is for cash equity, not futures
const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"]
const FULL = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const MOCK_MODE = true // every order here is simulated; the journal API refuses mock data unless it is a practice (test) journal
const BANNER = "MOCK MODE — nothing is sent to Zerodha"

// ex: "NFO" (Kite's code for NSE futures & options, shown as "NSE") or "MCX" · base: fictional spot price · lot: units per lot · tick: price step
// mult: rupees per price point per unit (gold is quoted per 10 g, so 0.1) · exp: expiry rule
//   lastTue  = last Tuesday of the month (NSE rule, checked)
//   day n    = n-th of the month, moved back to a weekday (crude ~19th, checked; gold mini 5th, disputed)
//   end n    = n-th last weekday of the month (copper last day, checked; natural gas, disputed)
const I = (ex, base, lot, tick, mult, exp) => ({ ex, base, lot, tick, mult, exp, carry: ex === "NFO" ? 0.09 : 0.03 })
const INSTRUMENTS = {
  NIFTY: I("NFO", 24500, 75, 0.05, 1, { t: "lastTue" }),
  RELIANCE: I("NFO", 2450, 500, 0.05, 1, { t: "lastTue" }), // lot 500 checked
  TCS: I("NFO", 3900, 175, 0.05, 1, { t: "lastTue" }),
  INFY: I("NFO", 1550, 400, 0.05, 1, { t: "lastTue" }),
  HDFCBANK: I("NFO", 1650, 550, 0.05, 1, { t: "lastTue" }),
  ICICIBANK: I("NFO", 1100, 700, 0.05, 1, { t: "lastTue" }),
  SBIN: I("NFO", 780, 750, 0.05, 1, { t: "lastTue" }),
  ITC: I("NFO", 430, 1600, 0.05, 1, { t: "lastTue" }),
  LT: I("NFO", 3500, 175, 0.05, 1, { t: "lastTue" }),
  AXISBANK: I("NFO", 1080, 625, 0.05, 1, { t: "lastTue" }),
  BHARTIARTL: I("NFO", 1500, 475, 0.05, 1, { t: "lastTue" }),
  MARUTI: I("NFO", 11800, 50, 0.05, 1, { t: "lastTue" }),
  GOLDM: I("MCX", 78000, 100, 1, 0.1, { t: "day", n: 5 }), // 100 g lot checked
  CRUDEOIL: I("MCX", 6200, 100, 1, 1, { t: "day", n: 19 }), // 100 bbl lot checked
  CRUDEOILM: I("MCX", 6200, 10, 1, 1, { t: "day", n: 19 }), // 10 bbl lot checked
  NATURALGAS: I("MCX", 260, 1250, 0.1, 1, { t: "end", n: 4 }), // 1250 MMBtu lot checked
  COPPER: I("MCX", 880, 2500, 0.05, 1, { t: "end", n: 1 }), // 2500 kg lot checked
}
const NAMES = Object.keys(INSTRUMENTS)
const exLabel = ex => (ex === "NFO" ? "NSE" : ex) // shown to people; the API field stays "NFO" like Kite's

const FAILURES = {
  null: "off",
  reject: "Reject next order (OrderException)",
  token: "Session expired (403 TokenException)",
  rate: "Rate limited (429)",
  timeout_placed: "Timeout, but the order WAS placed",
  timeout_lost: "Timeout, order was NOT placed",
}

// ---------- contracts: automatic monthly series ----------

const weekend = d => d.getDay() === 0 || d.getDay() === 6

function expiryDate(inst, y, m) {
  const e = inst.exp
  let d
  if (e.t === "lastTue") {
    d = new Date(y, m + 1, 0)
    while (d.getDay() !== 2) d.setDate(d.getDate() - 1)
  } else if (e.t === "day") {
    d = new Date(y, m, e.n)
    while (weekend(d)) d.setDate(d.getDate() - 1)
  } else {
    d = new Date(y, m + 1, 0)
    for (let k = e.n; ; d.setDate(d.getDate() - 1)) if (!weekend(d) && --k === 0) break
  }
  if (inst.ex === "NFO") d.setHours(15, 30, 0, 0); else d.setHours(23, 30, 0, 0)
  return d
}
const contractSymbol = (name, y, m) => `${name}${String(y).slice(2)}${MONTHS[m]}FUT` // Kite style: RELIANCE26DECFUT

// The next three monthly contracts that have not expired yet.
function series(name, now = new Date()) {
  const inst = INSTRUMENTS[name], out = []
  let y = now.getFullYear(), m = now.getMonth()
  while (out.length < 3) {
    const expiry = expiryDate(inst, y, m)
    if (expiry > now) out.push({ name, y, m, expiry, sym: contractSymbol(name, y, m) })
    if (++m === 12) { m = 0; y++ }
  }
  return out
}
function parseContract(sym) {
  const x = /^([A-Z]+)(\d{2})([A-Z]{3})FUT$/.exec(sym)
  const inst = x && INSTRUMENTS[x[1]], m = x ? MONTHS.indexOf(x[3]) : -1
  if (!inst || m < 0) return null
  return { name: x[1], inst, expiry: expiryDate(inst, 2000 + Number(x[2]), m) }
}
const fmtDate = d => `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`
const daysLeft = d => Math.max(0, Math.ceil((d.getTime() - Date.now()) / 86400000))

// ---------- simulated prices ----------

function hash(s) {
  let h = 2166136261
  for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) }
  return (h >>> 0) / 4294967295
}
const tickRound = (p, tick) => Number((Math.round(p / tick) * tick).toFixed(2))

function spot(name, t) {
  const m = t / 60000, ph = hash(name) * 6.283
  const drift = 0.012 * Math.sin(m / 37 + ph) + 0.006 * Math.sin(m / 9 + ph * 2)
  const noise = (hash(name + Math.floor(m)) - 0.5) * 0.004
  return INSTRUMENTS[name].base * (1 + drift + noise)
}
// A future trades at spot plus cost of carry for the time left, so later months cost more.
function futPrice(name, expiry, t = Date.now()) {
  const inst = INSTRUMENTS[name]
  const days = Math.max(0, (expiry.getTime() - t) / 86400000)
  return tickRound(spot(name, t) * (1 + inst.carry * days / 365), inst.tick)
}
function ltpOf(sym) { const c = parseContract(sym); return c ? futPrice(c.name, c.expiry) : 0 }
function changePct(name, expiry) {
  const d = new Date(); d.setHours(0, 0, 0, 0)
  const open = futPrice(name, expiry, d.getTime())
  return (futPrice(name, expiry) - open) / open * 100
}
const money = n => Number(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })

// ---------- state ----------

// ---------- simulated chart ----------
// There is no market data in this app. The chart samples the same simulated price model back in time, so the
// last candle always ends on the price shown on the ticket. It tests layout and flow, not the market.

const CHART_DAYS = 30
function history(name, expiry, days = CHART_DAYS, now = Date.now()) {
  const day0 = new Date(now); day0.setHours(0, 0, 0, 0)
  const out = []
  for (let d = days - 1; d >= 0; d--) {
    const start = day0.getTime() - d * 86400000, end = d === 0 ? now : start + 86400000, pts = []
    for (let i = 0; i <= 8; i++) pts.push(futPrice(name, expiry, start + (end - start) * i / 8))
    const hi = Math.max(...pts), lo = Math.min(...pts)
    out.push({ o: pts[0], h: hi, l: lo, c: pts[8], v: Math.round(1000 * (1 + hash(name + start) * 2 + (hi - lo) / pts[0] * 60)) })
  }
  return out
}
function sma(values, n) { return values.map((_, i) => i < n - 1 ? null : values.slice(i - n + 1, i + 1).reduce((a, b) => a + b, 0) / n) }

const CHART = { up: "#30D158", down: "#FF453A", ma1: "#64D2FF", ma2: "#FF9F0A", grid: "#8E8E93", text: "#8E8E93", last: "#0A84FF", entry: "#FF9F0A" }
// opts: w, h (points), mini (sparkline: closes only), refs: [{ p, color, label }] horizontal price lines (last price, your average).
function chartImage(cs, { w, h, mini = false, refs = [] }) {
  const dc = new DrawContext()
  dc.size = new Size(w, h); dc.opaque = false; dc.respectScreenScale = true
  const col = (hex, a = 1) => new Color(hex, a)
  const gutter = mini ? 0 : 46, plotW = w - gutter, volH = mini || h < 48 ? 0 : Math.round(h * 0.2), top = 4, bottom = 3
  const plotH = h - top - bottom - (volH ? volH + 4 : 0)
  const closes = cs.map(c => c.c)
  const all = mini ? closes : cs.flatMap(c => [c.h, c.l]).concat(refs.map(r => r.p))
  let hi = Math.max(...all), lo = Math.min(...all)
  const pad = (hi - lo) * 0.08 || 1; hi += pad; lo -= pad
  const y = p => top + (hi - p) / (hi - lo) * plotH
  const n = cs.length, slot = plotW / n, x = i => slot * (i + 0.5)
  const line = (pts, hex, width, a = 1) => {
    const p = new Path(); pts.forEach((q, i) => i ? p.addLine(new Point(q[0], q[1])) : p.move(new Point(q[0], q[1])))
    dc.addPath(p); dc.setStrokeColor(col(hex, a)); dc.setLineWidth(width); dc.strokePath()
  }
  if (mini) {
    const up = closes[n - 1] >= cs[0].o, hex = up ? CHART.up : CHART.down
    const area = new Path(); area.move(new Point(x(0), top + plotH))
    closes.forEach((c, i) => area.addLine(new Point(x(i), y(c)))); area.addLine(new Point(x(n - 1), top + plotH)); area.closeSubpath()
    dc.addPath(area); dc.setFillColor(col(hex, 0.16)); dc.fillPath()
    line(closes.map((c, i) => [x(i), y(c)]), hex, 1.6)
    return dc.getImage()
  }
  for (let g = 0; g <= 3; g++) line([[0, top + plotH * g / 3], [plotW, top + plotH * g / 3]], CHART.grid, 0.5, 0.25)
  const vmax = Math.max(...cs.map(c => c.v)), bw = Math.max(1.5, slot * 0.62)
  cs.forEach((c, i) => {
    const hex = c.c >= c.o ? CHART.up : CHART.down
    line([[x(i), y(c.h)], [x(i), y(c.l)]], hex, 1)
    const yt = y(Math.max(c.o, c.c)), yb = y(Math.min(c.o, c.c))
    dc.setFillColor(col(hex)); dc.fillRect(new Rect(x(i) - bw / 2, yt, bw, Math.max(1, yb - yt)))
    if (volH) { const vh = Math.max(1, c.v / vmax * volH); dc.setFillColor(col(hex, 0.4)); dc.fillRect(new Rect(x(i) - bw / 2, h - bottom - vh, bw, vh)) }
  })
  ;[[5, CHART.ma1], [20, CHART.ma2]].forEach(([len, hex]) => {
    const pts = sma(closes, len).map((v, i) => v === null ? null : [x(i), y(v)]).filter(Boolean)
    if (pts.length > 1) line(pts, hex, 1.2)
  })
  dc.setFont(Font.systemFont(9)); dc.setTextColor(col(CHART.text))
  refs.forEach(r => {
    const yy = y(r.p)
    for (let sx = 0; sx < plotW; sx += 7) line([[sx, yy], [Math.min(sx + 3.5, plotW), yy]], r.color, 1)
    dc.setFillColor(col(r.color)); dc.fillRect(new Rect(plotW + 2, yy - 7, gutter - 2, 14))
    dc.setTextColor(col("#FFFFFF")); dc.drawText(r.label, new Point(plotW + 5, yy - 6))
  })
  dc.setFont(Font.systemFont(8)); dc.setTextColor(col(CHART.text, 0.8)); dc.drawText("Simulated · 30 days", new Point(3, top))
  dc.setFont(Font.systemFont(9)); dc.setTextColor(col(CHART.text)); ;[[hi - pad, top], [lo + pad, top + plotH - 11]].forEach(([p, yy]) => { if (!refs.some(r => Math.abs(y(r.p) - (yy + 5)) < 12)) dc.drawText(money(p), new Point(plotW + 5, yy)) }) // range labels, unless a price tag sits there
  return dc.getImage()
}
// Entry line = the price an order would fill at now; Average line = your open position in this contract.
function chartFor(s, c, opts) {
  const px = futPrice(s.symbol, c.expiry), pos = openPositions(s).find(p => p.symbol === c.sym)
  const refs = [{ p: px, color: CHART.last, label: money(px) }]
  if (!opts.mini && pos) refs.push({ p: pos.avg, color: CHART.entry, label: money(pos.avg) })
  return chartImage(history(s.symbol, c.expiry), { ...opts, refs })
}

function fresh() {
  return { v: STATE_VERSION, symbol: "RELIANCE", monthIdx: 0, lotsIdx: 0, view: "positions", watch: ["NIFTY", "RELIANCE", "GOLDM"], product: "NRML", orders: [], seq: 0, pending: null, simulate: null, last: null }
}
function load() {
  const fm = FileManager.local(), p = fm.joinPath(fm.documentsDirectory(), store())
  let s = fresh()
  try {
    if (fm.fileExists(p)) {
      const saved = JSON.parse(fm.readString(p))
      if (saved.v === STATE_VERSION && INSTRUMENTS[saved.symbol]) s = { ...s, ...saved, watch: Array.isArray(saved.watch) ? saved.watch.filter(n => INSTRUMENTS[n]) : s.watch } // older versions held cash-equity orders: start fresh
    }
  } catch (e) { /* start fresh */ }
  settle(s)
  return s
}
function save(s) {
  const fm = FileManager.local()
  s.orders = s.orders.slice(-50)
  fm.writeString(fm.joinPath(fm.documentsDirectory(), store()), JSON.stringify(s))
}
const current = s => series(s.symbol)[s.monthIdx]

// ---------- journal (Journal_<channel>.js; optional) ----------

function journalModule() { try { return importModule("Journal_" + CTX.channel) } catch (e) { return null } }
// Local only, no network: queue the trades that opened or closed since last time. Safe in a widget.
function journalIngest(s) { try { const J = journalModule(); if (J) J.ingest(CTX.channel, s.orders) } catch (e) { /* the journal must never break trading */ } }
function journalLine() {
  const J = journalModule()
  if (!J) return "ⓘ Journal is not installed on this phone"
  try { return J.statusLine(CTX.channel) } catch (e) { return "ⓘ Journal unavailable" }
}
// In the app: ask for notes on new trades, then send. Failures are silent; the queue keeps everything.
async function journalAfter(s) {
  journalIngest(s)
  try { const J = journalModule(); if (J) await J.afterOrder(CTX.channel, { mock: MOCK_MODE }) } catch (e) { /* never block the app */ }
}

// ---------- mock order engine (Kite-shaped requests and responses) ----------

function crosses(o, price) {
  const p = o.params
  return p.order_type === "MARKET" || (p.transaction_type === "BUY" ? p.price >= price : p.price <= price)
}
function fill(o, price) {
  const p = o.params
  o.status = "COMPLETE"; o.filled_quantity = p.quantity; o.pending_quantity = 0
  o.average_price = p.order_type === "MARKET" ? price
    : p.transaction_type === "BUY" ? Math.min(p.price, price) : Math.max(p.price, price)
}
// Resting LIMIT orders fill the next time the widget or app runs and the simulated price crosses.
function settle(s) {
  s.orders.forEach(o => {
    const px = ltpOf(o.params.tradingsymbol)
    if (o.status === "OPEN" && px && crosses(o, px)) fill(o, px)
  })
}
const errBody = (type, message) => ({ status: "error", message, error_type: type, data: null })
const inputError = msg => ({ http: 400, body: errBody("InputException", msg), summary: `✕ InputException: ${msg}` })

function placeOrder(s, { sym, side, qty, price, product }) {
  const c = parseContract(sym)
  const params = {
    variety: "regular", exchange: c ? c.inst.ex : "NFO", tradingsymbol: sym, transaction_type: side,
    order_type: price ? "LIMIT" : "MARKET", quantity: qty, product, validity: "DAY", tag: "MOCK",
  }
  if (price) params.price = price
  const sim = s.simulate; s.simulate = null

  if (!c) return inputError(`unknown instrument ${sym}`)
  if (c.expiry.getTime() <= Date.now()) return inputError(`contract ${sym} has expired`)
  if (!PRODUCTS.includes(product)) return inputError(`product ${product} is not valid for ${c.inst.ex} futures (use ${PRODUCTS.join(" or ")})`)
  if (!Number.isInteger(qty) || qty <= 0) return inputError("quantity must be a positive whole number")
  if (qty % c.inst.lot !== 0) return inputError(`quantity must be a multiple of the lot size (${c.inst.lot})`)
  if (price && Math.abs(price / c.inst.tick - Math.round(price / c.inst.tick)) > 1e-6) return inputError(`price must be a multiple of the tick size (${c.inst.tick})`)

  if (sim === "token") return { http: 403, body: errBody("TokenException", "Incorrect `api_key` or `access_token`. (simulated)"), summary: "✕ Session expired (403). Nothing placed." }
  if (sim === "rate") return { http: 429, body: errBody("NetworkException", "Too many requests. (simulated)"), summary: "✕ Rate limited (429). Nothing placed." }
  if (sim === "reject") return { http: 400, body: errBody("OrderException", "Insufficient funds. (simulated)"), summary: "✕ Rejected: insufficient funds." }

  const order = {
    order_id: `MOCK-${String(++s.seq).padStart(6, "0")}`, time: new Date().toISOString(), params,
    status: "OPEN", filled_quantity: 0, pending_quantity: qty, average_price: 0,
  }
  if (sim === "timeout_lost") return { http: 0, body: null, summary: "? Timed out: outcome unknown. Check the order book before retrying." }
  s.orders.push(order)
  if (crosses(order, ltpOf(sym))) fill(order, ltpOf(sym))
  if (sim === "timeout_placed") return { http: 0, body: null, order, summary: "? Timed out: outcome unknown. Check the order book before retrying." }
  const px = order.status === "COMPLETE" ? `@ ${money(order.average_price)} COMPLETE` : `limit ${money(price)} OPEN`
  return { http: 200, body: { status: "success", data: { order_id: order.order_id } }, order, summary: `✓ ${side} ${qty} ${sym} ${px}` }
}

function positions(s) {
  const book = {}
  s.orders.filter(o => o.status === "COMPLETE").forEach(o => {
    const p = o.params, k = `${p.tradingsymbol}|${p.product}`
    const c = parseContract(p.tradingsymbol)
    const mult = c ? c.inst.mult : 1
    const b = book[k] || (book[k] = { symbol: p.tradingsymbol, product: p.product, qty: 0, avg: 0, realised: 0, mult })
    const signed = p.transaction_type === "BUY" ? o.filled_quantity : -o.filled_quantity
    if (b.qty === 0 || Math.sign(b.qty) === Math.sign(signed)) {
      b.avg = (b.avg * Math.abs(b.qty) + o.average_price * Math.abs(signed)) / (Math.abs(b.qty) + Math.abs(signed))
      b.qty += signed
    } else {
      const closed = Math.min(Math.abs(signed), Math.abs(b.qty))
      b.realised += (o.average_price - b.avg) * closed * Math.sign(b.qty) * mult
      b.qty += signed
      if (b.qty === 0) b.avg = 0
      else if (Math.sign(b.qty) === Math.sign(signed)) b.avg = o.average_price
    }
  })
  return Object.values(book).map(b => ({ ...b, unrealised: b.qty === 0 ? 0 : (ltpOf(b.symbol) - b.avg) * b.qty * b.mult }))
}

const openPositions = s => positions(s).filter(p => p.qty !== 0)

// Closes every open mock position with an opposite MARKET order, one by one. A failure on one
// (e.g. a simulated 403) does not stop the rest; the summary says how many closed. Resting LIMIT
// orders are not touched.
function closeAll(s) {
  const open = openPositions(s)
  if (!open.length) return "Nothing to close"
  let ok = 0, unknown = 0
  const failed = []
  open.forEach(p => {
    const r = placeOrder(s, { sym: p.symbol, side: p.qty > 0 ? "SELL" : "BUY", qty: Math.abs(p.qty), product: p.product })
    if (r.http === 200) ok++
    else if (r.http === 0) unknown++
    else failed.push(r.summary.replace(/^✕ /, ""))
  })
  if (ok === open.length) return `✓ Closed ${ok} position${ok > 1 ? "s" : ""}`
  return `⚠ Closed ${ok} of ${open.length}` + (failed.length ? ` · ${failed[0]}` : "") + (unknown ? " · outcome unknown, check order book" : "")
}

// ---------- widget ----------

// Ticket controls only work while the ticket is showing. A tap on a stale render (the widget can lag
// behind the saved state) must never arm or place an order from the Positions home view.
const TICKET_ONLY = /^(next|prev|xchg|m[0-2]|lot[+-]|buy|sell|confirm|star)$/

function applyAction(s, id) {
  if (s.view !== "trade" && TICKET_ONLY.test(id)) return
  if (id.startsWith("pick:") && s.view !== "watchlist") return // only a watchlist row can pick a symbol
  const i = NAMES.indexOf(s.symbol)
  if (id === "next" || id === "prev") { s.symbol = NAMES[(i + (id === "next" ? 1 : NAMES.length - 1)) % NAMES.length]; s.pending = null }
  else if (id === "xchg") { const other = INSTRUMENTS[s.symbol].ex === "NFO" ? "MCX" : "NFO"; s.symbol = NAMES.find(n => INSTRUMENTS[n].ex === other); s.pending = null }
  else if (/^m[0-2]$/.test(id)) { s.monthIdx = Number(id[1]); s.pending = null }
  else if (id === "lot+") { s.lotsIdx = Math.min(LOTS.length - 1, s.lotsIdx + 1); s.pending = null }
  else if (id === "lot-") { s.lotsIdx = Math.max(0, s.lotsIdx - 1); s.pending = null }
  else if (id === "buy" || id === "sell") s.pending = { side: id.toUpperCase() }
  else if (id === "cancel") s.pending = null
  else if (id === "positions") { s.view = "positions"; s.pending = null }
  else if (id === "trade") { s.view = "trade"; s.pending = null }
  else if (id === "watchlist") { s.view = "watchlist"; s.pending = null }
  else if (id === "star") s.watch = s.watch.includes(s.symbol) ? s.watch.filter(n => n !== s.symbol) : [...s.watch, s.symbol]
  else if (id.startsWith("pick:") && INSTRUMENTS[id.slice(5)]) { s.symbol = id.slice(5); s.view = "trade"; s.pending = null }
  else if (id === "journal") s.last = journalLine()
  else if (id === "closeall") s.pending = openPositions(s).length ? { all: true } : null
  else if (id === "confirmall" && s.pending && s.pending.all) { s.last = closeAll(s); s.pending = null }
  else if (id === "confirm" && s.pending && s.pending.side) {
    const c = current(s), lots = LOTS[s.lotsIdx]
    s.last = placeOrder(s, { sym: c.sym, side: s.pending.side, qty: lots * INSTRUMENTS[s.symbol].lot, product: s.product }).summary
    s.pending = null
  }
}

// ---------- native look: iOS system colours (light + dark), SF Symbols, capsule buttons ----------

const dyn = (light, dark, la = 1, da = la) => Color.dynamic(new Color(light, la), new Color(dark, da))
const UI = {
  bg: dyn("#FFFFFF", "#1C1C1E"),            // systemBackground
  card: dyn("#F2F2F7", "#2C2C2E"),          // grouped list card
  label: dyn("#000000", "#FFFFFF"),
  secondary: dyn("#3C3C43", "#EBEBF5", 0.6),
  tertiary: dyn("#3C3C43", "#EBEBF5", 0.3),
  fill: dyn("#787880", "#787880", 0.12, 0.24),
  fillStrong: dyn("#787880", "#787880", 0.2, 0.36),
  segment: dyn("#FFFFFF", "#636366"),       // selected segment
  separator: dyn("#3C3C43", "#545458", 0.29, 0.6),
  blue: dyn("#007AFF", "#0A84FF"),
  green: dyn("#34C759", "#30D158"),
  red: dyn("#FF3B30", "#FF453A"),
  redFill: dyn("#FF3B30", "#FF453A", 0.14, 0.22),
  orange: dyn("#FF9500", "#FF9F0A"),
  orangeFill: dyn("#FF9500", "#FF9F0A", 0.16, 0.24),
  sandboxBg: dyn("#FFF1DC", "#2B1F0D"),           // warm tint: the sandbox must never look like production
  version: dyn("#8E8E93", "#8E8E93"),       // light grey
  white: new Color("#FFFFFF"),
  clear: Color.clear(),
}

// The widget's Update button: force-downloads the current channel (what Bootstrap does, minus the install of the
// launcher). A widget cannot show an alert, so the result goes into the status line.
async function runUpdate(s) {
  const updater = CTX.updater
  if (!updater) { s.last = "✕ Updater.js is not installed. Run Bootstrap in Scriptable once."; return }
  const r = await updater.update({ force: true, timeout: 10, channel: CTX.channel })
  const n = r.changed.length
  s.last = r.error ? `✕ Update failed: ${r.error}` : n ? `↻ Updated ${n} script${n > 1 ? "s" : ""}. Applies on the next refresh.` : r.bad ? "⚠ That commit is marked bad; waiting for a newer one" : "↻ Already up to date"
}

function render(s, family) {
  const w = new ListWidget()
  const sb = isSandbox()
  w.backgroundColor = sb ? UI.sandboxBg : UI.bg
  w.url = URLScheme.forRunningScript() // tapping outside a control opens the full ticket in the app
  w.refreshAfterDate = new Date(Date.now() + 60000)
  const small = family === "small"
  const tall = family === "large" || family === "extraLarge" || family === "extraLargePortrait"
  const pad = small ? 12 : tall ? 16 : 14
  w.setPadding(pad, pad, pad, pad)

  const view = s.view === "trade" ? "trade" : s.view === "watchlist" ? "watchlist" : "positions" // positions = home
  const watch = (Array.isArray(s.watch) ? s.watch : []).filter(n => INSTRUMENTS[n])
  const watched = watch.includes(s.symbol)
  const inst = INSTRUMENTS[s.symbol], ser = series(s.symbol), c = ser[s.monthIdx]
  const px = futPrice(s.symbol, c.expiry), pct = changePct(s.symbol, c.expiry)
  const lots = LOTS[s.lotsIdx], units = lots * inst.lot
  const open = openPositions(s)
  const sha = CTX.sha
  const version = `v${APP_VERSION}${sha ? " · " + (sb ? "dev " : "") + sha : ""}`
  const verColor = sb ? UI.orange : UI.version
  const msg = CTX.notice || s.last // a launcher notice (fallback, lease ended) outranks the last order result
  const statusText = msg || "No mock orders yet"
  const first = msg ? msg[0] : ""
  const statusColor = first === "✓" ? UI.green : first === "✕" ? UI.red : first === "⚠" || first === "?" ? UI.orange : msg ? UI.secondary : UI.tertiary
  const canAct = typeof w.addButton === "function" // iOS / iPadOS 17+: interactive widgets
  // A widget cannot show a text box, so the search field opens the app, where the search runs.
  const base = URLScheme.forRunningScript()
  const appURL = q => base + (base.includes("?") ? "&" : "?") + q

  // ---- building blocks ----
  const t = (parent, text, font, color, right) => { const x = parent.addText(String(text)); x.font = font; x.textColor = color; x.lineLimit = 1; x.minimumScaleFactor = 0.6; if (right) x.rightAlignText(); return x }
  const row = parent => { const r = parent.addStack(); r.centerAlignContent(); return r }
  const icon = (parent, name, size, color) => {
    const sym = SFSymbol.named(name)
    sym.applyFont(Font.semiboldSystemFont(size))
    const im = parent.addImage(sym.image)
    im.imageSize = new Size(size, size); im.tintColor = color
    return im
  }
  // A tappable styled area. The tap target is an outer plain stack so the styling is part of its contents.
  const control = (parent, id, title) => {
    const outer = parent.addStack()
    if (id) outer.setAction(title, { id })
    const k = outer.addStack(); k.centerAlignContent()
    return k
  }
  const badge = parent => {
    const b = parent.addStack(); b.backgroundColor = sb ? UI.orange : UI.orangeFill; b.cornerRadius = 6; b.setPadding(2, 6, 2, 6)
    t(b, sb ? "SANDBOX" : "MOCK", Font.heavySystemFont(10), sb ? UI.white : UI.orange)
  }
  const changePill = parent => {
    const k = parent.addStack(); k.backgroundColor = pct >= 0 ? UI.green : UI.red; k.cornerRadius = 6; k.setPadding(2, 6, 2, 6)
    t(k, `${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%`, Font.semiboldSystemFont(11), UI.white)
  }
  const circle = (parent, symbol, id, title, d, color) => {
    const k = control(parent, id, title)
    k.size = new Size(d, d); k.cornerRadius = d / 2; k.backgroundColor = UI.fill
    k.addSpacer(null); icon(k, symbol, d * 0.46, color || UI.blue); k.addSpacer(null)
  }
  const pill = (parent, label, id, title, fill, color, h) => {
    const k = control(parent, id, title)
    k.size = new Size(0, h); k.cornerRadius = h / 2; k.backgroundColor = fill
    k.addSpacer(null); t(k, label, Font.semiboldSystemFont(h > 30 ? 15 : 13), color); k.addSpacer(null)
  }
  // iOS segmented control: the selected segment is raised, the others are tappable.
  const segmented = (parent, labels, selected, ids, titles, h) => {
    const box = parent.addStack(); box.backgroundColor = UI.fill; box.cornerRadius = 8; box.setPadding(2, 2, 2, 2); box.centerAlignContent()
    labels.forEach((label, i) => {
      if (i) box.addSpacer(2)
      const on = i === selected
      const k = control(box, on ? undefined : ids[i], titles[i])
      k.size = new Size(0, h - 4); k.cornerRadius = 6; k.backgroundColor = on ? UI.segment : UI.clear
      k.addSpacer(null); t(k, label, on ? Font.semiboldSystemFont(11) : Font.mediumSystemFont(11), on ? UI.label : UI.secondary); k.addSpacer(null)
    })
  }
  // Screen switcher at the top of every view: Positions (home) | Watchlist | Trade.
  const NAV = [
    ["positions", "list.bullet", "Positions", "Show positions"],
    ["watchlist", "star", "Watchlist", "Show watchlist"],
    ["trade", "arrow.up.arrow.down", "Trade", "Show the order ticket"],
  ]
  const navBar = (parent, h, width, iconsOnly) => {
    const box = parent.addStack(); box.backgroundColor = UI.fill; box.cornerRadius = 8; box.setPadding(2, 2, 2, 2); box.centerAlignContent()
    const segW = (width - 4 - 2 * (NAV.length - 1)) / NAV.length
    NAV.forEach(([id, sym, label, title], i) => {
      if (i) box.addSpacer(2)
      const on = id === view
      const k = control(box, on ? undefined : id, title)
      k.size = new Size(segW, h - 4); k.cornerRadius = 6; k.backgroundColor = on ? UI.segment : UI.clear
      k.addSpacer(null)
      if (iconsOnly) icon(k, sym, 12, on ? UI.label : UI.secondary)
      else t(k, label, on ? Font.semiboldSystemFont(11) : Font.mediumSystemFont(11), on ? UI.label : UI.secondary)
      k.addSpacer(null)
    })
  }
  const header = () => {
    const top = row(w)
    if (small) { navBar(top, 22, 90, true); top.addSpacer(null); badge(top) }
    else if (tall) { badge(top); top.addSpacer(8); navBar(top, 26, 240, false); top.addSpacer(null) }
    else {
      badge(top); top.addSpacer(8); navBar(top, 24, 108, true); top.addSpacer(null)
      circle(top, "tablecells", "journal", "Sync trading journal to Google Sheets (placeholder)", 24); top.addSpacer(6)
      if (CTX.owner) { circle(top, sb ? "arrow.uturn.backward" : "testtube.2", sb ? "sb-back" : "sb-arm", sb ? "Back to production" : "Switch to the sandbox (test) version", 24, sb ? UI.orange : UI.blue); top.addSpacer(6) }
      circle(top, "arrow.triangle.2.circlepath", "update", "Update the scripts from GitHub", 24)
    }
  }
  // The "search field": it shows the selected symbol and opens the app's search when tapped.
  const searchField = (parent, h, size, withPrice) => {
    const f = parent.addStack(); f.centerAlignContent(); f.backgroundColor = UI.fill; f.cornerRadius = h / 2.6; f.setPadding(0, 10, 0, 10); f.size = new Size(0, h)
    f.url = appURL("search=1")
    icon(f, "magnifyingglass", size - 4, UI.secondary); f.addSpacer(6)
    t(f, s.symbol, Font.boldSystemFont(size), UI.label); f.addSpacer(6)
    t(f, exLabel(inst.ex), Font.semiboldSystemFont(10), UI.secondary)
    f.addSpacer(null)
    if (withPrice) t(f, `₹${money(px)}`, Font.semiboldSystemFont(size), UI.label)
  }
  const star = (parent, d) => circle(parent, watched ? "star.fill" : "star", "star", watched ? "Remove from watchlist" : "Add to watchlist", d, watched ? UI.orange : UI.blue)
  // iOS-style stepper.
  const stepper = (parent, h, width = 0) => {
    const box = parent.addStack(); box.size = new Size(width, h); box.backgroundColor = UI.fill; box.cornerRadius = h / 2.4; box.centerAlignContent()
    const side = (symbol, id, title, enabled) => {
      const k = control(box, enabled ? id : undefined, title)
      k.size = new Size(width ? h - 2 : h + 4, h)
      k.addSpacer(null); icon(k, symbol, 13, enabled ? UI.blue : UI.tertiary); k.addSpacer(null)
    }
    side("minus", "lot-", "Fewer lots", s.lotsIdx > 0)
    box.addSpacer(null)
    t(box, `${lots} lot${lots > 1 ? "s" : ""} · ${units.toLocaleString("en-IN")}`, Font.semiboldSystemFont(12), UI.label)
    box.addSpacer(null)
    side("plus", "lot+", "More lots", s.lotsIdx < LOTS.length - 1)
  }
  const monthSegment = (parent, h) =>
    segmented(parent, ser.map(m => MONTHS[m.m]), s.monthIdx, ser.map((m, i) => `m${i}`), ser.map(m => `Select ${MONTHS[m.m]} ${m.y} contract`), h)
  const tradeRow = (parent, h) => {
    const r = row(parent)
    if (s.pending && s.pending.side) { // armed: confirm or back out
      const buy = s.pending.side === "BUY"
      pill(r, "Cancel", "cancel", "Cancel order", UI.fillStrong, UI.label, h); r.addSpacer(8)
      pill(r, buy ? "Confirm Buy" : "Confirm Sell", "confirm", `Confirm ${s.pending.side} ${lots} lots`, buy ? UI.blue : UI.red, UI.white, h)
    } else {
      pill(r, "Buy", "buy", "Buy", UI.blue, UI.white, h); r.addSpacer(8)
      pill(r, "Sell", "sell", "Sell", UI.red, UI.white, h)
    }
  }
  const chart = (parent, opts) => { // a drawing problem must never take the ticket down: no chart, same buttons
    try {
      const img = chartFor(s, c, opts), r = row(parent); r.size = new Size(0, opts.h)
      const wi = r.addImage(img); wi.resizable = true; wi.applyFittingContentMode()
      return r
    } catch (e) { return null }
  }
  // Large: lots, Buy and Sell share one slim row. Armed: Cancel / Confirm take the whole row.
  const orderRow = (parent, h) => {
    if (s.pending && s.pending.side) return tradeRow(parent, h)
    const r = row(parent)
    stepper(r, h, 124); r.addSpacer(8)
    pill(r, "Buy", "buy", "Buy", UI.blue, UI.white, h); r.addSpacer(6)
    pill(r, "Sell", "sell", "Sell", UI.red, UI.white, h)
  }
  const closeRow = parent => {
    const r = row(parent)
    if (s.pending && s.pending.all) {
      pill(r, "Cancel", "cancel", "Cancel close all", UI.fillStrong, UI.label, 30); r.addSpacer(8)
      pill(r, `Confirm close ${open.length}`, "confirmall", `Confirm close all ${open.length} positions`, UI.red, UI.white, 30)
    } else {
      const k = control(r, "closeall", `Close all ${open.length} position${open.length > 1 ? "s" : ""}`)
      k.size = new Size(0, 30); k.cornerRadius = 15; k.backgroundColor = UI.redFill; k.setPadding(0, 12, 0, 12)
      icon(k, "xmark.circle.fill", 13, UI.red); k.addSpacer(5); t(k, `Close all (${open.length})`, Font.semiboldSystemFont(13), UI.red)
      r.addSpacer(null)
      const pnl = open.reduce((a, p) => a + p.unrealised, 0)
      t(r, "P&L", Font.systemFont(11), UI.secondary); r.addSpacer(4)
      t(r, `${pnl >= 0 ? "+" : "−"}₹${money(Math.abs(pnl))}`, Font.semiboldSystemFont(13), pnl >= 0 ? UI.green : UI.red)
    }
  }
  const updateChip = parent => {
    const u = control(parent, "update", "Update the scripts from GitHub")
    icon(u, "arrow.triangle.2.circlepath", 11, UI.blue); u.addSpacer(4); t(u, "Update", Font.mediumSystemFont(11), UI.blue)
  }
  // Owner's phone only: switch to the test build, or back. The launcher handles these ids, so a broken sandbox can never strand you.
  const sandboxChip = parent => {
    if (!CTX.owner) return
    parent.addSpacer(10)
    const k = control(parent, sb ? "sb-back" : "sb-arm", sb ? "Back to production" : "Switch to the sandbox (test) version")
    icon(k, sb ? "arrow.uturn.backward" : "testtube.2", 11, sb ? UI.orange : UI.blue); k.addSpacer(4); t(k, sb ? "Production" : "Sandbox", Font.mediumSystemFont(11), sb ? UI.orange : UI.blue)
  }
  const journalChip = parent => {
    const j = control(parent, "journal", "Sync trading journal to Google Sheets (placeholder)")
    icon(j, "tablecells", 11, UI.blue); j.addSpacer(4); t(j, "Journal", Font.mediumSystemFont(11), UI.blue)
  }
  const signed = v => `${v >= 0 ? "+" : "−"}₹${money(Math.abs(v))}`
  const pnlColor = v => v >= 0 ? UI.green : UI.red
  const short = sym => sym.replace(/FUT$/, "")
  const lines = p => `${p.qty > 0 ? "Long" : "Short"} ${Math.abs(p.qty).toLocaleString("en-IN")}`
  const totals = (() => {
    const all = positions(s)
    return { unreal: open.reduce((a, p) => a + p.unrealised, 0), real: all.reduce((a, p) => a + p.realised, 0) }
  })()
  const hairline = (card, inset) => {
    const dv = card.addStack(); dv.setPadding(0, inset, 0, 0)
    const line = dv.addStack(); line.size = new Size(0, 0.5); line.backgroundColor = UI.separator; line.addSpacer(null)
  }
  const emptyState = (symbolName, title, hint) => {
    w.addSpacer(null)
    const e = row(w); e.addSpacer(null); icon(e, symbolName, tall ? 28 : 18, UI.tertiary); e.addSpacer(null)
    w.addSpacer(4)
    const m = row(w); m.addSpacer(null); t(m, title, Font.semiboldSystemFont(tall ? 15 : 12), UI.secondary); m.addSpacer(null)
    if (!small) { const h = row(w); h.addSpacer(null); t(h, hint, Font.systemFont(11), UI.tertiary); h.addSpacer(null) }
    w.addSpacer(null)
  }
  const listFooter = () => {
    w.addSpacer(null)
    if (!small) t(w, statusText, Font.systemFont(tall ? 11 : 10), statusColor)
    if (tall) w.addSpacer(4)
    const foot = row(w)
    if (tall) { updateChip(foot); foot.addSpacer(10); journalChip(foot); sandboxChip(foot) }
    if (small) t(foot, statusText, Font.systemFont(9), statusColor)
    foot.addSpacer(null)
    t(foot, small ? `v${APP_VERSION}` : version, Font.systemFont(small ? 9 : 10), verColor)
  }

  // ---- positions view (home) ----
  const positionsView = () => {
    const big = tall
    const maxRows = big ? 4 : small ? 2 : 3
    const shown = open.length > maxRows ? maxRows - 1 : open.length
    const more = open.length - shown
    header()
    w.addSpacer(big ? 8 : 6)
    if (small) {
      t(w, "Open P&L", Font.systemFont(10), UI.secondary)
      t(w, signed(totals.unreal), Font.semiboldSystemFont(20), pnlColor(totals.unreal))
      w.addSpacer(4)
    } else if (big) {
      const sum = w.addStack(); sum.backgroundColor = UI.card; sum.cornerRadius = 12; sum.setPadding(10, 12, 10, 12)
      const col = (label, value, color) => {
        const v = sum.addStack(); v.layoutVertically()
        t(v, label, Font.systemFont(10), UI.secondary); t(v, value, Font.semiboldSystemFont(16), color)
      }
      col("Open P&L", signed(totals.unreal), pnlColor(totals.unreal)); sum.addSpacer(null)
      col("Realised", signed(totals.real), pnlColor(totals.real)); sum.addSpacer(null)
      col("Open", String(open.length), UI.label)
      w.addSpacer(8)
    }
    if (!open.length) emptyState("tray", "No open positions", "Place a mock order from the Trade view")
    else {
      const card = w.addStack(); card.layoutVertically(); card.backgroundColor = UI.card; card.cornerRadius = big ? 12 : 10
      open.slice(0, shown).forEach((p, i) => {
        const r = card.addStack(); r.centerAlignContent(); r.setPadding(big ? 7 : small ? 4 : 5, big ? 12 : 9, big ? 7 : small ? 4 : 5, big ? 12 : 9)
        if (big) {
          const l = r.addStack(); l.layoutVertically()
          t(l, short(p.symbol), Font.semiboldSystemFont(14), UI.label)
          t(l, `${lines(p)} · ${p.product} · avg ${money(p.avg)}`, Font.systemFont(10), UI.secondary)
          r.addSpacer(null)
          const rt = r.addStack(); rt.layoutVertically()
          t(rt, signed(p.unrealised), Font.semiboldSystemFont(14), pnlColor(p.unrealised), true)
          t(rt, `LTP ₹${money(ltpOf(p.symbol))}`, Font.systemFont(10), UI.secondary, true)
        } else {
          t(r, short(p.symbol), Font.semiboldSystemFont(small ? 11 : 12), UI.label); r.addSpacer(null)
          if (!small) { t(r, lines(p), Font.systemFont(11), UI.secondary); r.addSpacer(8) }
          t(r, signed(p.unrealised), Font.semiboldSystemFont(small ? 11 : 12), pnlColor(p.unrealised))
        }
        if (i < shown - 1 || more > 0) hairline(card, big ? 12 : 9)
      })
      if (more > 0) {
        const r = card.addStack(); r.setPadding(4, big ? 12 : 9, 4, big ? 12 : 9)
        t(r, `+${more} more · open the app to see all`, Font.systemFont(10), UI.secondary)
      }
      if (big) { w.addSpacer(8); closeRow(w) }
    }
    listFooter()
    return w
  }

  // ---- watchlist view ----
  const watchlistView = () => {
    const big = tall
    const rows = watch.map(name => {
      const sr = series(name)[0]
      return { name, sym: sr.sym, px: futPrice(name, sr.expiry), pct: changePct(name, sr.expiry), lot: INSTRUMENTS[name].lot, ex: INSTRUMENTS[name].ex }
    })
    const maxRows = big ? 5 : 3
    const shown = rows.length > maxRows ? maxRows - 1 : rows.length
    const more = rows.length - shown
    header()
    w.addSpacer(big ? 8 : 6)
    if (big) {
      const sub = row(w)
      t(sub, "Front-month prices · tap a row to trade", Font.systemFont(11), UI.secondary); sub.addSpacer(null)
      const e = sub.addStack(); e.centerAlignContent(); e.url = appURL("watchlist=1") // editing needs a text box, so it opens the app
      icon(e, "pencil", 11, UI.blue); e.addSpacer(4); t(e, "Edit", Font.mediumSystemFont(11), UI.blue)
      w.addSpacer(6)
    }
    if (!rows.length) emptyState("star", "Your watchlist is empty", "Tap ☆ on the Trade view to add a symbol")
    else {
      const card = w.addStack(); card.layoutVertically(); card.backgroundColor = UI.card; card.cornerRadius = big ? 12 : 10
      rows.slice(0, shown).forEach((r, i) => {
        const k = control(card, `pick:${r.name}`, `Open ${r.name} in the order ticket`)
        k.setPadding(big ? 7 : small ? 4 : 5, big ? 12 : 9, big ? 7 : small ? 4 : 5, big ? 12 : 9)
        if (big) {
          const l = k.addStack(); l.layoutVertically()
          t(l, r.name, Font.semiboldSystemFont(14), UI.label)
          t(l, `${short(r.sym)} · ${exLabel(r.ex)} · lot ${r.lot}`, Font.systemFont(10), UI.secondary)
          k.addSpacer(null)
          const rt = k.addStack(); rt.layoutVertically()
          t(rt, `₹${money(r.px)}`, Font.semiboldSystemFont(14), UI.label, true)
          t(rt, `${r.pct >= 0 ? "+" : ""}${r.pct.toFixed(2)}%`, Font.semiboldSystemFont(11), pnlColor(r.pct), true)
        } else {
          t(k, r.name, Font.semiboldSystemFont(small ? 11 : 12), UI.label); k.addSpacer(null)
          if (!small) { t(k, `₹${money(r.px)}`, Font.systemFont(11), UI.secondary); k.addSpacer(8) }
          t(k, `${r.pct >= 0 ? "+" : ""}${r.pct.toFixed(2)}%`, Font.semiboldSystemFont(small ? 11 : 12), pnlColor(r.pct))
        }
        if (i < shown - 1 || more > 0) hairline(card, big ? 12 : 9)
      })
      if (more > 0) {
        const r = card.addStack(); r.setPadding(4, big ? 12 : 9, 4, big ? 12 : 9)
        t(r, `+${more} more · open the app to see all`, Font.systemFont(10), UI.secondary)
      }
    }
    listFooter()
    return w
  }

  // ---- iOS 16 and older: no interactive controls ----
  if (!canAct) {
    const top = row(w); badge(top); top.addSpacer(null)
    w.addSpacer(6)
    t(w, s.symbol, Font.boldSystemFont(18), UI.label)
    t(w, `₹${money(px)}`, Font.semiboldSystemFont(24), UI.label)
    t(w, c.sym, Font.systemFont(10), UI.secondary)
    w.addSpacer(null)
    t(w, "Interactive controls need iOS 17+. Tap to open the ticket.", Font.systemFont(11), UI.secondary)
    const f = row(w); f.addSpacer(null); t(f, version, Font.systemFont(9), verColor)
    return w
  }

  if (view === "positions") return positionsView()
  if (view === "watchlist") return watchlistView()

  // ---- trade: large / extra large ----
  if (tall) {
    header()
    w.addSpacer(5)
    searchField(w, 30, 16, true)
    w.addSpacer(3)
    const meta = row(w)
    t(meta, `${c.sym} · lot ${inst.lot} · tick ${inst.tick}`, Font.systemFont(11), UI.secondary)
    meta.addSpacer(null)
    changePill(meta); meta.addSpacer(6); star(meta, 22)
    w.addSpacer(4)
    // With open positions the Close-all row takes room, so the chart is shorter (no volume bars) until they are closed.
    chart(w, { w: 306, h: open.length ? 50 : 100 }); w.addSpacer(3)

    const card = w.addStack(); card.layoutVertically(); card.backgroundColor = UI.card; card.cornerRadius = 12
    ser.forEach((m, i) => {
      const on = i === s.monthIdx
      const k = control(card, on ? undefined : `m${i}`, `Select ${MONTHS[m.m]} ${m.y} contract`)
      k.setPadding(open.length ? 4 : 2, 12, open.length ? 4 : 2, 12)
      t(k, `${MONTHS[m.m]} ${m.y}`, on ? Font.semiboldSystemFont(13) : Font.systemFont(13), UI.label)
      k.addSpacer(8)
      t(k, `${m.expiry.getDate()} ${MONTHS[m.expiry.getMonth()]} · ${daysLeft(m.expiry)}d`, Font.systemFont(11), UI.secondary)
      k.addSpacer(null)
      t(k, `₹${money(futPrice(s.symbol, m.expiry))}`, Font.semiboldSystemFont(13), UI.label)
      k.addSpacer(8)
      if (on) icon(k, "checkmark", 12, UI.blue); else k.addSpacer(12)
      if (i < ser.length - 1) hairline(card, 12)
    })

    w.addSpacer(7)
    orderRow(w, 28)
    if (open.length) { w.addSpacer(6); closeRow(w) }
    w.addSpacer(null)
    t(w, statusText, Font.systemFont(11), statusColor)
    w.addSpacer(4)
    const foot = row(w)
    updateChip(foot); foot.addSpacer(10); journalChip(foot); sandboxChip(foot)
    foot.addSpacer(null)
    t(foot, version, Font.systemFont(10), verColor)
    return w
  }

  // ---- trade: small ----
  if (small) {
    header()
    w.addSpacer(5)
    searchField(w, 26, 13, false)
    w.addSpacer(3)
    const pr = row(w)
    t(pr, `₹${money(px)}`, Font.semiboldSystemFont(21), UI.label)
    pr.addSpacer(null)
    chart(pr, { w: 52, h: 22, mini: true })
    w.addSpacer(4)
    monthSegment(w, 22)
    w.addSpacer(5)
    tradeRow(w, 28)
    w.addSpacer(null)
    const foot = row(w)
    t(foot, statusText, Font.systemFont(9), statusColor); foot.addSpacer(null)
    t(foot, `v${APP_VERSION}`, Font.systemFont(9), verColor)
    return w
  }

  // ---- trade: medium, controls on the right ----
  header()
  w.addSpacer(8)
  const cols = w.addStack()
  const left = cols.addStack(); left.layoutVertically()
  cols.addSpacer(14)
  const right = cols.addStack(); right.layoutVertically()
  searchField(left, 28, 15, false)
  left.addSpacer(4)
  t(left, `₹${money(px)}`, Font.semiboldSystemFont(26), UI.label)
  left.addSpacer(3)
  const meta = row(left)
  changePill(meta); meta.addSpacer(6); chart(meta, { w: 50, h: 22, mini: true }); meta.addSpacer(6); star(meta, 22) // the lot size is on the stepper
  monthSegment(right, 24)
  right.addSpacer(6)
  stepper(right, 28)
  right.addSpacer(6)
  tradeRow(right, 30)
  w.addSpacer(null)
  const foot = row(w)
  t(foot, statusText, Font.systemFont(10), statusColor); foot.addSpacer(null)
  t(foot, version, Font.systemFont(10), verColor)
  return w
}

// ---------- in-app ticket ----------

async function sheet(title, options, message) {
  const a = new Alert()
  a.title = title
  if (message) a.message = message
  options.forEach(o => a.addAction(o))
  a.addCancelAction("Back")
  return a.presentSheet()
}
async function note(title, message) {
  const a = new Alert()
  a.title = title; a.message = message; a.addAction("OK")
  await a.present()
}

// Segment -> underlying (with search) -> contract month: the "drop-down" flow.
async function pickContract(s) {
  const e = await sheet("Segment", ["NSE F&O (NFO)", "MCX commodities"], BANNER)
  if (e < 0) return false
  const names = NAMES.filter(n => INSTRUMENTS[n].ex === (e === 0 ? "NFO" : "MCX"))
  const i = await sheet(e === 0 ? "NSE F&O underlyings" : "MCX commodities", ["Search…", ...names.map(n => `${n}   (lot ${INSTRUMENTS[n].lot})`)], BANNER)
  if (i < 0) return false
  let name
  if (i === 0) {
    const f = new Alert()
    f.title = "Search"; f.message = "Type part of a name, e.g. REL"
    f.addTextField("Name", "")
    f.addAction("Search"); f.addCancelAction("Back")
    if (await f.presentAlert() < 0) return false
    const q = f.textFieldValue(0).trim().toUpperCase()
    const hits = names.filter(n => q && n.includes(q))
    if (!hits.length) { await note("No match", `Nothing in this segment matches "${q}".`); return false }
    if (hits.length === 1) name = hits[0]
    else { const h = await sheet("Matches", hits); if (h < 0) return false; name = hits[h] }
  } else name = names[i - 1]
  s.symbol = name
  const ser = series(name)
  const j = await sheet(`${name}: choose a contract`,
    ser.map(c => `${FULL[c.m]} ${c.y}   ₹${money(futPrice(name, c.expiry))}   exp ${fmtDate(c.expiry)}`),
    "The next three monthly contracts, listed automatically.")
  if (j < 0) return false
  s.monthIdx = j
  return true
}

// Search both exchanges by name. Returns a symbol name, or null if cancelled / nothing found.
async function findSymbol(title) {
  const f = new Alert()
  f.title = title; f.message = "Type part of a name, e.g. REL or GOLD. Leave it blank to list everything."
  f.addTextField("Search NSE and MCX futures", "")
  f.addAction("Search"); f.addCancelAction("Cancel")
  if (await f.presentAlert() < 0) return null
  const q = f.textFieldValue(0).trim().toUpperCase()
  const hits = NAMES.filter(n => !q || n.includes(q))
  if (!hits.length) { await note("No match", `Nothing matches "${q}".`); return null }
  if (hits.length === 1) return hits[0]
  const h = await sheet("Matches", hits.map(n => `${n}   ${exLabel(INSTRUMENTS[n].ex)} · lot ${INSTRUMENTS[n].lot}`))
  return h < 0 ? null : hits[h]
}

// Opened from the widget's search field: pick a symbol and leave it selected in the widget's ticket.
async function searchForWidget(s) {
  const n = await findSymbol("Search futures")
  if (!n) return
  s.symbol = n; s.view = "trade"; s.pending = null
  await note(`${n} selected`, "It is now selected on the widget's Trade view. Go back to the Home Screen; the widget refreshes within a minute.")
}

async function watchlistEditor(s) {
  while (true) {
    const i = await sheet("Watchlist", ["Add a symbol…", ...s.watch.map(n => `Remove ${n}`)], s.watch.length ? "Shown on the widget's Watchlist view." : "Empty. Add a symbol to start.")
    if (i < 0) return
    if (i === 0) {
      const n = await findSymbol("Add to watchlist")
      if (n && !s.watch.includes(n)) s.watch.push(n)
    } else s.watch.splice(i - 1, 1)
    save(s)
  }
}

async function newOrder(s) {
  if (!(await pickContract(s))) return
  const c = current(s), inst = INSTRUMENTS[s.symbol]
  let f, choice, typed = [String(LOTS[s.lotsIdx] * inst.lot), "", s.product]
  while (true) {
    f = new Alert()
    f.title = `${c.sym}  ₹${money(futPrice(s.symbol, c.expiry))}`
    f.message = `${BANNER}\nLot size ${inst.lot}, tick ${inst.tick}, expires ${fmtDate(c.expiry)}.\nQuantity is in units (a multiple of the lot size). Leave price blank for MARKET.\nChart = simulated 30-day candles for this contract.`
    f.addTextField(`Quantity (units; 1 lot = ${inst.lot})`, typed[0])
    f.addTextField("Limit price (blank = market)", typed[1])
    f.addTextField("Product (MIS / NRML)", typed[2])
    f.addAction("BUY"); f.addAction("SELL"); f.addAction("Chart"); f.addCancelAction("Back")
    choice = await f.presentAlert()
    if (choice !== 2) break
    typed = [f.textFieldValue(0), f.textFieldValue(1), f.textFieldValue(2)]
    try { await QuickLook.present(chartFor(s, c, { w: 360, h: 300 }), false) } catch (e) { /* chart is optional; the ticket stays usable */ }
  }
  if (choice < 0) return
  const req = {
    sym: c.sym, side: choice === 0 ? "BUY" : "SELL",
    qty: Number(f.textFieldValue(0).trim()),
    price: f.textFieldValue(1).trim() === "" ? undefined : Number(f.textFieldValue(1).trim()),
    product: f.textFieldValue(2).trim().toUpperCase() || s.product,
  }
  if (PRODUCTS.includes(req.product)) s.product = req.product
  const preview = { variety: "regular", exchange: inst.ex, tradingsymbol: req.sym, transaction_type: req.side, order_type: req.price ? "LIMIT" : "MARKET", quantity: req.qty, product: req.product, ...(req.price ? { price: req.price } : {}) }
  const value = (req.price || futPrice(s.symbol, c.expiry)) * req.qty * inst.mult
  const k = new Alert()
  k.title = "Send mock order?"
  k.message = `${BANNER}\n\nPOST /orders/regular (simulated)\n${JSON.stringify(preview, null, 2)}\n\nContract value ≈ ₹${money(Number.isFinite(value) ? value : 0)}`
  k.addAction("Send mock order"); k.addCancelAction("Cancel")
  if (await k.presentAlert() < 0) return
  const r = placeOrder(s, req)
  s.last = r.summary
  await note(r.summary, `HTTP ${r.http || "no response"}\n${r.body ? JSON.stringify(r.body, null, 2) : "(request timed out)"}`)
  save(s) // the journal reads the saved orders; keep them safe before it asks for a note
  await journalAfter(s)
}

function calendarText() {
  return NAMES.map(n => `${n} (${exLabel(INSTRUMENTS[n].ex)}, lot ${INSTRUMENTS[n].lot})\n   ` + series(n).map(c => `${MONTHS[c.m]}${String(c.y).slice(2)} exp ${c.expiry.getDate()} ${MONTHS[c.expiry.getMonth()]}`).join("  ·  ")).join("\n")
}
function orderBookText(s) {
  if (!s.orders.length) return "No mock orders yet."
  return s.orders.slice(-10).reverse().map(o => {
    const p = o.params
    return `${o.order_id}  ${p.transaction_type} ${p.quantity} ${p.tradingsymbol} ${p.order_type}${p.price ? " " + money(p.price) : ""}\n   ${o.status}${o.status === "COMPLETE" ? " @ " + money(o.average_price) : ""}`
  }).join("\n")
}
function positionsText(s) {
  const ps = positions(s)
  if (!ps.length) return "No mock positions yet."
  return ps.map(p => `${p.symbol} ${p.product}  qty ${p.qty}  avg ${money(p.avg)}\n   unrealised ${money(p.unrealised)}   realised ${money(p.realised)}`).join("\n")
}

async function cancelOpen(s) {
  const open = s.orders.filter(o => o.status === "OPEN")
  if (!open.length) return note("Nothing to cancel", "There are no open mock orders. Place a LIMIT order far from the price to create one.")
  const i = await sheet("Cancel which order?", open.map(o => `${o.order_id}  ${o.params.transaction_type} ${o.params.quantity} ${o.params.tradingsymbol}`))
  if (i >= 0) { open[i].status = "CANCELLED"; await note("Cancelled", `${open[i].order_id} cancelled (simulated).`) }
}

// Owner's phone, in the app: the same switch as the widget buttons, with an alert instead of a confirm screen.
async function switchChannel() {
  const U = CTX.updater
  if (!U) return note("Updater missing", "Run Bootstrap in Scriptable once.")
  if (isSandbox()) { await U.backToStable(); return note("Production", "Back on production. Widgets switch at their next refresh; run MockTrade again to open it.") }
  const r = await U.armSandbox({ timeout: 8 })
  if (!r.ok) return note("Sandbox unavailable", r.error)
  const a = new Alert()
  a.title = `Switch to SANDBOX dev ${r.sha.slice(0, 7)}?`
  a.message = "Test code from the dev branch, with its own separate mock data. Production data is not touched. It returns to production by itself after 12 hours."
  a.addAction("Switch to sandbox"); a.addCancelAction("Cancel")
  if (await a.presentAlert() < 0) { await U.cancelArm(); return }
  const c = await U.confirmSandbox({ timeout: 10 })
  await note(c.ok ? "Sandbox on" : "Sandbox failed", c.ok ? `dev ${c.sha.slice(0, 7)} installed. Widgets switch at their next refresh; run MockTrade again to open it.` : c.error)
}
async function previousVersion() {
  const U = CTX.updater
  if (!U) return note("Updater missing", "Run Bootstrap in Scriptable once.")
  const a = new Alert()
  a.title = "Use the previous version?"; a.message = `Replaces the ${CTX.channel} copy with the last known good one and ignores the replaced commit until a newer one arrives.`
  a.addAction("Use previous version"); a.addCancelAction("Cancel")
  if (await a.presentAlert() < 0) return
  const r = await U.usePrevious(CTX.channel)
  await note(r.ok ? "Previous version restored" : "Nothing changed", r.ok ? "Run MockTrade again to use it." : r.error)
}

async function runApp(query) {
  const s = load()
  if (query.search) { await searchForWidget(s); save(s); return } // opened from the widget search field
  if (query.watchlist) { await watchlistEditor(s); save(s); return } // opened from the widget Watchlist "Edit" link
  while (true) {
    const c = current(s)
    journalIngest(s)
    let jp = null
    try { const J = journalModule(); jp = J ? J.pending(CTX.channel) : null } catch (e) { /* menu still works */ }
    const i = await sheet("Mock futures trading", [
      "New order…", "Order book", "Positions", "Watchlist…", "Cancel an open order", "Contracts & expiries",
      `Trading journal…${jp && jp.need ? ` (${jp.need} need a note)` : ""}`, `Simulate failure: ${FAILURES[s.simulate]}`, "Reset mock data",
      ...(CTX.owner ? [isSandbox() ? "Back to production" : "Switch to sandbox…", "Use previous version"] : []),
    ], `${BANNER}\n${c.sym}  ₹${money(futPrice(s.symbol, c.expiry))}\nVersion ${APP_VERSION}${CTX.sha ? " · " + (isSandbox() ? "SANDBOX dev " : "production ") + CTX.sha : ""}`)
    if (i < 0) break
    if (i === 0) await newOrder(s)
    else if (i === 1) await note("Order book (latest 10)", orderBookText(s))
    else if (i === 2) await note("Positions", positionsText(s))
    else if (i === 3) await watchlistEditor(s)
    else if (i === 4) await cancelOpen(s)
    else if (i === 5) await note("Contracts & expiries", calendarText() + "\n\nLot sizes and most expiry days are illustrative.")
    else if (i === 6) {
      save(s); journalIngest(s) // pick up trades the widget or a resting limit order made since the app was last open
      const J = journalModule()
      if (J) await J.menu(CTX.channel, { mock: MOCK_MODE }); else await note("Trading journal", "Journal_" + CTX.channel + ".js is not installed on this phone. Run Bootstrap or the widget's Update button.")
    }
    else if (i === 7) {
      const keys = Object.keys(FAILURES)
      const j = await sheet("Fail the NEXT order with…", keys.map(k => FAILURES[k]), "Applies once, then switches itself off.")
      if (j >= 0) s.simulate = keys[j] === "null" ? null : keys[j]
    } else if (i === 8) {
      const a = new Alert()
      a.title = "Reset mock data?"; a.message = "Clears all mock orders and positions on this device."
      a.addDestructiveAction("Reset"); a.addCancelAction("Cancel")
      if (await a.presentAlert() === 0) Object.assign(s, fresh())
    } else if (i === 9 && CTX.owner) await switchChannel()
    else if (i === 10 && CTX.owner) await previousVersion()
    save(s)
  }
  save(s)
}

// ---------- entry ----------

// Called by the launcher (MockTrade.js): ctx = { config, args, channel, sha, owner, updater, notice }.
// Returns the widget to show when run from a widget; null when run in the Scriptable app.
module.exports = {
  main: async ctx => {
    CTX = { channel: "stable", sha: "", owner: false, updater: null, notice: "", ...ctx }
    const { config, args } = ctx
    if (args.widgetAction || config.runsInWidget) {
      const s = load()
      if (args.widgetAction) { if (args.widgetAction.id === "update") await runUpdate(s); else applyAction(s, args.widgetAction.id) }
      journalIngest(s) // local only: queues trades made by this tap; the app sends them
      save(s)
      return render(s, config.widgetFamily || "medium")
    }
    await runApp(args.queryParameters || {})
    return null
  },
}
