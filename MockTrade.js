// MockTrade.js — futures functional-test widget (NSE F&O "NFO" + MCX): pick an underlying, pick a
// contract month, tap Buy / Sell, get a mock order result.
//
// 100% SIMULATION. This script makes no network requests of its own, needs no API key, and is not
// connected to Zerodha, Kite or any trading code. Prices are made-up numbers, not market data. Orders,
// positions and failures exist only in a small file on this device (mocktrade-state.json).
// The one optional exception is the update check at the bottom: if Updater.js is installed (via
// Bootstrap) it asks GitHub for newer copies of these scripts. It never contacts a broker.
//
// Contracts are listed automatically: choose RELIANCE and you get the next three monthly contracts
// (e.g. DEC, JAN, FEB) named the way Kite names them (RELIANCE26DECFUT).
// Lot sizes and expiry rules are illustrative; only the ones marked "checked" below were cross-checked.
//
// Add a Scriptable widget (small / medium / large), choose "MockTrade". Interactive buttons need
// iOS / iPadOS 17+. Tap anywhere else on the widget, or run the script in Scriptable, for the full ticket.

const STORE = "mocktrade-state.json"
const VERSION = 2
const LOTS = [1, 2, 3, 5, 10]
const PRODUCTS = ["MIS", "NRML"] // CNC is for cash equity, not futures
const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"]
const FULL = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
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

function fresh() {
  return { v: VERSION, symbol: "RELIANCE", monthIdx: 0, lotsIdx: 0, product: "NRML", orders: [], seq: 0, pending: null, simulate: null, last: null }
}
function load() {
  const fm = FileManager.local(), p = fm.joinPath(fm.documentsDirectory(), STORE)
  let s = fresh()
  try {
    if (fm.fileExists(p)) {
      const saved = JSON.parse(fm.readString(p))
      if (saved.v === VERSION && INSTRUMENTS[saved.symbol]) s = { ...s, ...saved } // older versions held cash-equity orders: start fresh
    }
  } catch (e) { /* start fresh */ }
  settle(s)
  return s
}
function save(s) {
  const fm = FileManager.local()
  s.orders = s.orders.slice(-50)
  fm.writeString(fm.joinPath(fm.documentsDirectory(), STORE), JSON.stringify(s))
}
const current = s => series(s.symbol)[s.monthIdx]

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

function applyAction(s, id) {
  const i = NAMES.indexOf(s.symbol)
  if (id === "next" || id === "prev") { s.symbol = NAMES[(i + (id === "next" ? 1 : NAMES.length - 1)) % NAMES.length]; s.pending = null }
  else if (id === "xchg") { const other = INSTRUMENTS[s.symbol].ex === "NFO" ? "MCX" : "NFO"; s.symbol = NAMES.find(n => INSTRUMENTS[n].ex === other); s.pending = null }
  else if (/^m[0-2]$/.test(id)) { s.monthIdx = Number(id[1]); s.pending = null }
  else if (id === "lot+") { s.lotsIdx = Math.min(LOTS.length - 1, s.lotsIdx + 1); s.pending = null }
  else if (id === "lot-") { s.lotsIdx = Math.max(0, s.lotsIdx - 1); s.pending = null }
  else if (id === "buy" || id === "sell") s.pending = { side: id.toUpperCase() }
  else if (id === "cancel") s.pending = null
  else if (id === "closeall") s.pending = openPositions(s).length ? { all: true } : null
  else if (id === "confirmall" && s.pending && s.pending.all) { s.last = closeAll(s); s.pending = null }
  else if (id === "confirm" && s.pending && s.pending.side) {
    const c = current(s), lots = LOTS[s.lotsIdx]
    s.last = placeOrder(s, { sym: c.sym, side: s.pending.side, qty: lots * INSTRUMENTS[s.symbol].lot, product: s.product }).summary
    s.pending = null
  }
}

function render(s, family) {
  const w = new ListWidget()
  const g = new LinearGradient()
  g.colors = [new Color("#0F172A"), new Color("#1E293B")]; g.locations = [0, 1]
  w.backgroundGradient = g
  w.url = URLScheme.forRunningScript() // tapping outside a button opens the full ticket in the app
  w.refreshAfterDate = new Date(Date.now() + 60000)
  const small = family === "small"
  w.setPadding(small ? 12 : 14, small ? 12 : 16, small ? 12 : 14, small ? 12 : 16)
  const fg = new Color("#F8FAFC"), muted = new Color("#94A3B8"), warn = new Color("#FB923C")
  const t = (parent, text, font, color) => { const x = parent.addText(text); x.font = font; x.textColor = color; x.lineLimit = 1; x.minimumScaleFactor = 0.6; return x }
  const row = parent => { const r = parent.addStack(); r.centerAlignContent(); return r }

  const inst = INSTRUMENTS[s.symbol], ser = series(s.symbol), c = ser[s.monthIdx]
  const canButton = typeof w.addButton === "function"
  const px = futPrice(s.symbol, c.expiry), pct = changePct(s.symbol, c.expiry)

  const info = parent => {
    const head = row(parent)
    t(head, "MOCK", Font.heavySystemFont(10), warn)
    head.addSpacer(6)
    t(head, exLabel(inst.ex), Font.semiboldSystemFont(10), muted)
    head.addSpacer(null)
    if (!small && canButton) head.addButton(inst.ex === "NFO" ? "→ MCX" : "→ NSE", { id: "xchg" })
    parent.addSpacer(4)
    const symRow = row(parent)
    if (canButton) symRow.addButton("◀", { id: "prev" })
    symRow.addSpacer(6)
    t(symRow, s.symbol, Font.boldRoundedSystemFont(small ? 15 : 18), fg)
    symRow.addSpacer(6)
    if (canButton) symRow.addButton("▶", { id: "next" })
    if (!small) t(parent, c.sym, Font.systemFont(10), muted)
    const priceRow = row(parent)
    t(priceRow, `₹${money(px)}`, Font.boldRoundedSystemFont(small ? 20 : 24), fg)
    if (!small) { priceRow.addSpacer(6); t(priceRow, `${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%`, Font.mediumSystemFont(12), new Color(pct >= 0 ? "#4ADE80" : "#F87171")) }
    t(parent, small ? `exp ${c.expiry.getDate()} ${MONTHS[c.expiry.getMonth()]} · lot ${inst.lot}` : `Lot ${inst.lot} · expires ${fmtDate(c.expiry)} (${daysLeft(c.expiry)}d)`, Font.systemFont(10), muted)
  }

  const controls = (parent, withMonths = true) => {
    if (withMonths) {
      const mrow = row(parent)
      ser.forEach((m, i) => {
        if (i) mrow.addSpacer(6)
        mrow.addButton(`${i === s.monthIdx ? "●" : ""}${MONTHS[m.m]}`, { id: `m${i}` })
      })
      parent.addSpacer(4)
    }
    if (!small) {
      const q = row(parent)
      q.addButton("−", { id: "lot-" })
      q.addSpacer(8)
      const lots = LOTS[s.lotsIdx]
      t(q, `${lots} lot${lots > 1 ? "s" : ""} (${lots * inst.lot})`, Font.semiboldSystemFont(12), fg)
      q.addSpacer(8)
      q.addButton("+", { id: "lot+" })
      parent.addSpacer(4)
    }
    const act = row(parent)
    if (s.pending && s.pending.side) {
      act.addButton(`Confirm ${s.pending.side} ${LOTS[s.lotsIdx]}L`, { id: "confirm" })
      act.addSpacer(8)
      act.addButton("Cancel", { id: "cancel" })
    } else {
      act.addButton("BUY", { id: "buy" })
      act.addSpacer(14)
      act.addButton("SELL", { id: "sell" })
    }
  }

  if (!canButton) {
    info(w)
    w.addSpacer(null)
    t(w, "Buttons need iOS 17+. Tap to open the ticket.", Font.systemFont(11), muted)
    return w
  }
  if (family === "large" || family === "extraLarge" || family === "extraLargePortrait") {
    // Tall widgets: the three contracts are rows you tap, each with its own price and expiry.
    const head = row(w)
    t(head, "MOCK", Font.heavySystemFont(10), warn)
    head.addSpacer(6)
    t(head, exLabel(inst.ex), Font.semiboldSystemFont(10), muted)
    head.addSpacer(null)
    head.addButton(inst.ex === "NFO" ? "→ MCX" : "→ NSE", { id: "xchg" })
    w.addSpacer(4)
    const symRow = row(w)
    symRow.addButton("◀", { id: "prev" })
    symRow.addSpacer(6)
    t(symRow, s.symbol, Font.boldRoundedSystemFont(22), fg)
    symRow.addSpacer(6)
    symRow.addButton("▶", { id: "next" })
    symRow.addSpacer(null)
    t(symRow, `${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%`, Font.mediumSystemFont(12), new Color(pct >= 0 ? "#4ADE80" : "#F87171"))
    t(w, `${c.sym} · lot ${inst.lot} · tick ${inst.tick}`, Font.systemFont(11), muted)
    w.addSpacer(6)
    ser.forEach((m, i) => {
      const on = i === s.monthIdx
      const r = row(w)
      r.backgroundColor = new Color("#38BDF8", on ? 0.22 : 0.07)
      r.cornerRadius = 8
      r.setPadding(7, 10, 7, 10)
      const label = `${on ? "●" : "○"} ${MONTHS[m.m]} ${m.y}`
      if (typeof r.setAction === "function") { // the whole row is the tap target
        r.setAction(`Select ${MONTHS[m.m]} ${m.y} contract`, { id: `m${i}` })
        t(r, label, on ? Font.boldSystemFont(14) : Font.mediumSystemFont(14), on ? fg : muted)
      } else r.addButton(label, { id: `m${i}` })
      r.addSpacer(8)
      t(r, `${fmtDate(m.expiry)} · ${daysLeft(m.expiry)}d`, Font.systemFont(11), muted)
      r.addSpacer(null)
      t(r, `₹${money(futPrice(s.symbol, m.expiry))}`, Font.boldRoundedSystemFont(15), fg)
      if (i < ser.length - 1) w.addSpacer(4)
    })
    w.addSpacer(8)
    controls(w, false)
    // Close all: only when something is open; needs a second tap to confirm, like BUY / SELL.
    const open = openPositions(s)
    if (open.length) {
      w.addSpacer(4)
      const cr = row(w)
      if (s.pending && s.pending.all) {
        cr.addButton(`Confirm close ${open.length}`, { id: "confirmall" })
        cr.addSpacer(8)
        cr.addButton("Cancel", { id: "cancel" })
      } else {
        cr.addButton(`Close all (${open.length})`, { id: "closeall" })
        cr.addSpacer(null)
        const pnl = open.reduce((a, p) => a + p.unrealised, 0)
        t(cr, `P&L ${pnl >= 0 ? "+" : "−"}₹${money(Math.abs(pnl))}`, Font.mediumSystemFont(12), new Color(pnl >= 0 ? "#4ADE80" : "#F87171"))
      }
    }
    w.addSpacer(null)
    t(w, s.last || "No mock orders yet", Font.systemFont(11), s.last && s.last.startsWith("✕") ? new Color("#F87171") : s.last && s.last.startsWith("⚠") ? warn : muted)
    s.orders.slice(-2).reverse().forEach(o => t(w, `${o.order_id}  ${o.params.transaction_type} ${o.params.quantity} ${o.params.tradingsymbol}  ${o.status}`, Font.systemFont(11), muted))
    return w
  }
  if (small) {
    info(w); w.addSpacer(4); controls(w)
  } else {
    const cols = w.addStack()
    const left = cols.addStack(); left.layoutVertically()
    cols.addSpacer(14)
    const right = cols.addStack(); right.layoutVertically()
    info(left); controls(right)
  }
  w.addSpacer(null)
  t(w, s.last || "No mock orders yet", Font.systemFont(small ? 10 : 11), s.last && s.last.startsWith("✕") ? new Color("#F87171") : muted)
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

async function newOrder(s) {
  if (!(await pickContract(s))) return
  const c = current(s), inst = INSTRUMENTS[s.symbol]
  const f = new Alert()
  f.title = `${c.sym}  ₹${money(futPrice(s.symbol, c.expiry))}`
  f.message = `${BANNER}\nLot size ${inst.lot}, tick ${inst.tick}, expires ${fmtDate(c.expiry)}.\nQuantity is in units (a multiple of the lot size). Leave price blank for MARKET.`
  f.addTextField(`Quantity (units; 1 lot = ${inst.lot})`, String(LOTS[s.lotsIdx] * inst.lot))
  f.addTextField("Limit price (blank = market)", "")
  f.addTextField("Product (MIS / NRML)", s.product)
  f.addAction("BUY"); f.addAction("SELL"); f.addCancelAction("Back")
  const choice = await f.presentAlert()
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

async function runApp() {
  const s = load()
  while (true) {
    const c = current(s)
    const i = await sheet("Mock futures trading", [
      "New order…", "Order book", "Positions", "Cancel an open order", "Contracts & expiries",
      `Simulate failure: ${FAILURES[s.simulate]}`, "Reset mock data",
    ], `${BANNER}\n${c.sym}  ₹${money(futPrice(s.symbol, c.expiry))}`)
    if (i < 0) break
    if (i === 0) await newOrder(s)
    else if (i === 1) await note("Order book (latest 10)", orderBookText(s))
    else if (i === 2) await note("Positions", positionsText(s))
    else if (i === 3) await cancelOpen(s)
    else if (i === 4) await note("Contracts & expiries", calendarText() + "\n\nLot sizes and most expiry days are illustrative.")
    else if (i === 5) {
      const keys = Object.keys(FAILURES)
      const j = await sheet("Fail the NEXT order with…", keys.map(k => FAILURES[k]), "Applies once, then switches itself off.")
      if (j >= 0) s.simulate = keys[j] === "null" ? null : keys[j]
    } else if (i === 6) {
      const a = new Alert()
      a.title = "Reset mock data?"; a.message = "Clears all mock orders and positions on this device."
      a.addDestructiveAction("Reset"); a.addCancelAction("Cancel")
      if (await a.presentAlert() === 0) Object.assign(s, fresh())
    }
    save(s)
  }
  save(s)
}

// ---------- entry ----------

// Self-update from the GitHub repo (only if Updater.js is installed; otherwise this does nothing).
// Every run in the Scriptable app; in a widget at most once every 6 hours, so button taps stay instant.
// New code is used from the next run.
try { await importModule("Updater").update(config.runsInApp ? {} : { minHours: 6, timeout: 5 }) } catch (e) { /* offline or no Updater */ }

if (args.widgetAction || config.runsInWidget) {
  const s = load()
  if (args.widgetAction) applyAction(s, args.widgetAction.id)
  save(s)
  Script.setWidget(render(s, config.widgetFamily || "medium"))
} else {
  await runApp()
}
Script.complete()
