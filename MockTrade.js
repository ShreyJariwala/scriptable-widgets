// MockTrade.js — functional-test widget: pick a symbol, tap Buy / Sell, get a mock order result.
//
// 100% SIMULATION. This script makes no network requests, needs no API key, and is not connected
// to Zerodha, Kite or any trading code. Prices are made-up numbers, not market data. Orders, positions
// and failures exist only in a small file on this device (mocktrade-state.json).
//
// Add a Scriptable widget (small / medium / large), choose "MockTrade". Interactive buttons need
// iOS / iPadOS 17+. Tap anywhere else on the widget, or run the script in Scriptable, for the full ticket.

const STORE = "mocktrade-state.json"
const TICK = 0.05
const QTYS = [1, 5, 10, 25, 50, 100]
const PRODUCTS = ["CNC", "MIS", "NRML"]
const BANNER = "MOCK MODE — nothing is sent to Zerodha"

// Fictional base prices for the simulator.
const SYMBOLS = {
  RELIANCE: 2450, TCS: 3900, INFY: 1550, HDFCBANK: 1650, ICICIBANK: 1100, SBIN: 780,
  ITC: 430, LT: 3500, AXISBANK: 1080, BHARTIARTL: 1500, MARUTI: 11800, NIFTYBEES: 255,
}
const KEYS = Object.keys(SYMBOLS)

const FAILURES = {
  null: "off",
  reject: "Reject next order (OrderException)",
  token: "Session expired (403 TokenException)",
  rate: "Rate limited (429)",
  timeout_placed: "Timeout, but the order WAS placed",
  timeout_lost: "Timeout, order was NOT placed",
}

// ---------- simulated prices ----------

function hash(s) {
  let h = 2166136261
  for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) }
  return (h >>> 0) / 4294967295
}
const tickRound = p => Number((Math.round(p / TICK) * TICK).toFixed(2))

function ltp(sym, t = Date.now()) {
  const m = t / 60000, ph = hash(sym) * 6.283
  const drift = 0.012 * Math.sin(m / 37 + ph) + 0.006 * Math.sin(m / 9 + ph * 2)
  const noise = (hash(sym + Math.floor(m)) - 0.5) * 0.004
  return tickRound(SYMBOLS[sym] * (1 + drift + noise))
}
function changePct(sym) {
  const d = new Date(); d.setHours(0, 0, 0, 0)
  const open = ltp(sym, d.getTime())
  return (ltp(sym) - open) / open * 100
}
const money = n => Number(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })

// ---------- state ----------

function fresh() {
  return { symbol: "RELIANCE", qtyIdx: 2, product: "MIS", orders: [], seq: 0, pending: null, simulate: null, last: null }
}
function load() {
  const fm = FileManager.local(), p = fm.joinPath(fm.documentsDirectory(), STORE)
  let s = fresh()
  try { if (fm.fileExists(p)) s = { ...s, ...JSON.parse(fm.readString(p)) } } catch (e) { /* start fresh */ }
  settle(s)
  return s
}
function save(s) {
  const fm = FileManager.local()
  s.orders = s.orders.slice(-50)
  fm.writeString(fm.joinPath(fm.documentsDirectory(), STORE), JSON.stringify(s))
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
  s.orders.forEach(o => { if (o.status === "OPEN" && crosses(o, ltp(o.params.tradingsymbol))) fill(o, ltp(o.params.tradingsymbol)) })
}
const errBody = (type, message) => ({ status: "error", message, error_type: type, data: null })

function placeOrder(s, { symbol, side, qty, price, product }) {
  const params = {
    variety: "regular", exchange: "NSE", tradingsymbol: symbol, transaction_type: side,
    order_type: price ? "LIMIT" : "MARKET", quantity: qty, product, validity: "DAY", tag: "MOCK",
  }
  if (price) params.price = price
  const sim = s.simulate; s.simulate = null

  let bad = null
  if (!Number.isInteger(qty) || qty <= 0) bad = "quantity must be a positive whole number"
  else if (price && Math.abs(price / TICK - Math.round(price / TICK)) > 1e-6) bad = `price must be a multiple of ${TICK}`
  else if (!PRODUCTS.includes(product)) bad = `product must be one of ${PRODUCTS.join(", ")}`
  if (bad) return { http: 400, body: errBody("InputException", bad), summary: `✕ InputException: ${bad}` }

  if (sim === "token") return { http: 403, body: errBody("TokenException", "Incorrect `api_key` or `access_token`. (simulated)"), summary: "✕ Session expired (403). Nothing placed." }
  if (sim === "rate") return { http: 429, body: errBody("NetworkException", "Too many requests. (simulated)"), summary: "✕ Rate limited (429). Nothing placed." }
  if (sim === "reject") return { http: 400, body: errBody("OrderException", "Insufficient funds. (simulated)"), summary: "✕ Rejected: insufficient funds." }

  const order = {
    order_id: `MOCK-${String(++s.seq).padStart(6, "0")}`, time: new Date().toISOString(), params,
    status: "OPEN", filled_quantity: 0, pending_quantity: qty, average_price: 0,
  }
  if (sim === "timeout_lost") return { http: 0, body: null, summary: "? Timed out: outcome unknown. Check the order book before retrying." }
  s.orders.push(order)
  if (crosses(order, ltp(symbol))) fill(order, ltp(symbol))
  if (sim === "timeout_placed") return { http: 0, body: null, order, summary: "? Timed out: outcome unknown. Check the order book before retrying." }
  const px = order.status === "COMPLETE" ? `@ ${money(order.average_price)} COMPLETE` : `limit ${money(price)} OPEN`
  return { http: 200, body: { status: "success", data: { order_id: order.order_id } }, order, summary: `✓ ${side} ${qty} ${symbol} ${px}` }
}

function positions(s) {
  const book = {}
  s.orders.filter(o => o.status === "COMPLETE").forEach(o => {
    const p = o.params, k = `${p.tradingsymbol}|${p.product}`
    const b = book[k] || (book[k] = { symbol: p.tradingsymbol, product: p.product, qty: 0, avg: 0, realised: 0 })
    const signed = p.transaction_type === "BUY" ? o.filled_quantity : -o.filled_quantity
    if (b.qty === 0 || Math.sign(b.qty) === Math.sign(signed)) {
      b.avg = (b.avg * Math.abs(b.qty) + o.average_price * Math.abs(signed)) / (Math.abs(b.qty) + Math.abs(signed))
      b.qty += signed
    } else {
      const closed = Math.min(Math.abs(signed), Math.abs(b.qty))
      b.realised += (o.average_price - b.avg) * closed * Math.sign(b.qty)
      b.qty += signed
      if (b.qty === 0) b.avg = 0
      else if (Math.sign(b.qty) === Math.sign(signed)) b.avg = o.average_price
    }
  })
  return Object.values(book).map(b => ({ ...b, unrealised: b.qty === 0 ? 0 : (ltp(b.symbol) - b.avg) * b.qty }))
}

// ---------- widget ----------

function applyAction(s, id) {
  const i = KEYS.indexOf(s.symbol)
  if (id === "next" || id === "prev") { s.symbol = KEYS[(i + (id === "next" ? 1 : KEYS.length - 1)) % KEYS.length]; s.pending = null }
  else if (id === "qty+") { s.qtyIdx = Math.min(QTYS.length - 1, s.qtyIdx + 1); s.pending = null }
  else if (id === "qty-") { s.qtyIdx = Math.max(0, s.qtyIdx - 1); s.pending = null }
  else if (id === "buy" || id === "sell") s.pending = { side: id.toUpperCase() }
  else if (id === "cancel") s.pending = null
  else if (id === "confirm" && s.pending) {
    s.last = placeOrder(s, { symbol: s.symbol, side: s.pending.side, qty: QTYS[s.qtyIdx], product: s.product }).summary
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
  const t = (parent, s2, font, color) => { const x = parent.addText(s2); x.font = font; x.textColor = color; x.lineLimit = 1; x.minimumScaleFactor = 0.6; return x }
  const row = () => { const r = w.addStack(); r.centerAlignContent(); return r }

  const head = row()
  t(head, "MOCK", Font.heavySystemFont(10), warn)
  head.addSpacer(null)
  if (!small) t(head, "no real orders", Font.systemFont(10), muted)
  w.addSpacer(4)

  const canButton = typeof w.addButton === "function"
  const symRow = row()
  if (canButton) symRow.addButton("◀", { id: "prev" })
  symRow.addSpacer(6)
  t(symRow, s.symbol, Font.boldRoundedSystemFont(small ? 15 : 18), fg)
  symRow.addSpacer(6)
  if (canButton) symRow.addButton("▶", { id: "next" })
  symRow.addSpacer(null)
  const pct = changePct(s.symbol)
  if (!small) t(symRow, `${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%`, Font.mediumSystemFont(12), new Color(pct >= 0 ? "#4ADE80" : "#F87171"))
  t(w, `₹${money(ltp(s.symbol))}`, Font.boldRoundedSystemFont(small ? 20 : 26), fg)

  if (!canButton) {
    w.addSpacer(null)
    t(w, "Buttons need iOS 17+. Tap to open the ticket.", Font.systemFont(11), muted)
    return w
  }
  w.addSpacer(4)
  if (!small) {
    const q = row()
    q.addButton("−", { id: "qty-" })
    q.addSpacer(8)
    t(q, `Qty ${QTYS[s.qtyIdx]}`, Font.semiboldSystemFont(13), fg)
    q.addSpacer(8)
    q.addButton("+", { id: "qty+" })
    q.addSpacer(null)
    t(q, s.product, Font.systemFont(11), muted)
    w.addSpacer(4)
  }
  const act = row()
  if (s.pending) {
    act.addButton(`Confirm ${s.pending.side} ${QTYS[s.qtyIdx]}`, { id: "confirm" })
    act.addSpacer(10)
    act.addButton("Cancel", { id: "cancel" })
  } else {
    act.addButton("BUY", { id: "buy" })
    act.addSpacer(14)
    act.addButton("SELL", { id: "sell" })
  }
  w.addSpacer(null)
  t(w, s.last || "No mock orders yet", Font.systemFont(small ? 10 : 11), s.last && s.last.startsWith("✕") ? new Color("#F87171") : muted)
  if (family === "large" || family === "extraLarge") {
    s.orders.slice(-4).reverse().forEach(o => t(w, `${o.order_id}  ${o.params.transaction_type} ${o.params.quantity} ${o.params.tradingsymbol}  ${o.status}`, Font.systemFont(11), muted))
  }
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

async function newOrder(s) {
  const i = await sheet("Pick a symbol", KEYS.map(k => `${k}   ₹${money(ltp(k))}`), BANNER)
  if (i < 0) return
  s.symbol = KEYS[i]
  const f = new Alert()
  f.title = `${s.symbol}  ₹${money(ltp(s.symbol))}`
  f.message = `${BANNER}\nLeave price blank for a MARKET order.`
  f.addTextField("Quantity", String(QTYS[s.qtyIdx]))
  f.addTextField("Limit price (blank = market)", "")
  f.addTextField("Product (CNC / MIS / NRML)", s.product)
  f.addAction("BUY"); f.addAction("SELL"); f.addCancelAction("Back")
  const choice = await f.presentAlert()
  if (choice < 0) return
  const req = {
    symbol: s.symbol, side: choice === 0 ? "BUY" : "SELL",
    qty: Number(f.textFieldValue(0).trim()),
    price: f.textFieldValue(1).trim() === "" ? undefined : Number(f.textFieldValue(1).trim()),
    product: f.textFieldValue(2).trim().toUpperCase() || s.product,
  }
  if (PRODUCTS.includes(req.product)) s.product = req.product
  const preview = { variety: "regular", exchange: "NSE", tradingsymbol: req.symbol, transaction_type: req.side, order_type: req.price ? "LIMIT" : "MARKET", quantity: req.qty, product: req.product, ...(req.price ? { price: req.price } : {}) }
  const c = new Alert()
  c.title = "Send mock order?"
  c.message = `${BANNER}\n\nPOST /orders/regular (simulated)\n${JSON.stringify(preview, null, 2)}`
  c.addAction("Send mock order"); c.addCancelAction("Cancel")
  if (await c.presentAlert() < 0) return
  const r = placeOrder(s, req)
  s.last = r.summary
  await note(r.summary, `HTTP ${r.http || "no response"}\n${r.body ? JSON.stringify(r.body, null, 2) : "(request timed out)"}`)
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
  if (!open.length) return note("Nothing to cancel", "There are no open mock orders. Place a LIMIT order away from the price to create one.")
  const i = await sheet("Cancel which order?", open.map(o => `${o.order_id}  ${o.params.transaction_type} ${o.params.quantity} ${o.params.tradingsymbol}`))
  if (i >= 0) { open[i].status = "CANCELLED"; await note("Cancelled", `${open[i].order_id} cancelled (simulated).`) }
}

async function runApp() {
  const s = load()
  while (true) {
    const i = await sheet("Mock trading", [
      "New order…", "Order book", "Positions", "Cancel an open order",
      `Simulate failure: ${FAILURES[s.simulate]}`, "Reset mock data",
    ], `${BANNER}\n${s.symbol}  ₹${money(ltp(s.symbol))}`)
    if (i < 0) break
    if (i === 0) await newOrder(s)
    else if (i === 1) await note("Order book (latest 10)", orderBookText(s))
    else if (i === 2) await note("Positions", positionsText(s))
    else if (i === 3) await cancelOpen(s)
    else if (i === 4) {
      const keys = Object.keys(FAILURES)
      const j = await sheet("Fail the NEXT order with…", keys.map(k => FAILURES[k]), "Applies once, then switches itself off.")
      if (j >= 0) s.simulate = keys[j] === "null" ? null : keys[j]
    } else if (i === 5) {
      const a = new Alert()
      a.title = "Reset mock data?"; a.message = "Clears all mock orders and positions on this device."
      a.addDestructiveAction("Reset"); a.addCancelAction("Cancel")
      if (await a.presentAlert() === 0) { Object.assign(s, fresh()) }
    }
    save(s)
  }
  save(s)
}

// ---------- entry ----------

if (args.widgetAction || config.runsInWidget) {
  const s = load()
  if (args.widgetAction) applyAction(s, args.widgetAction.id)
  save(s)
  Script.setWidget(render(s, config.widgetFamily || "medium"))
} else {
  await runApp()
}
Script.complete()
