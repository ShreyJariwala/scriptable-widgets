// Journal.js — sends trades and notes from the app to the Google Sheet journal ("Our Journal").
// Installed per channel as Journal_stable.js / Journal_sandbox.js (manifest "apps"); the app loads it with importModule.
//
// It talks ONLY to the journal web app (journal/Code.gs) whose address and token sit in the Keychain. It never
// contacts a broker, and no address or token is stored in this repo.
//
// How it works
//   ingest()  Local and instant, safe in a widget. Reads the app's completed orders, works out which one opened a
//             trade and which one closed it, and queues them. Nothing is lost if the phone is offline.
//   flush()   In the app only. Sends the queue. Each item is an "upsert" keyed by the entry order id, so sending
//             twice changes nothing.
//   notes     After a trade, the app asks for the reason (type, or tap the keyboard microphone and speak). Skipping
//             is fine: the trade stays on the "needs a note" list.
// v1 journals a trade that opens from flat and one that closes back to flat. Adding to a position, a partial
// close or a reversal is not journaled and is counted in "skipped".

const FILE = ch => `journal-${ch}.json`
const KEY_URL = ch => `wk.journal.url.${ch}`
const KEY_TOKEN = ch => `wk.journal.token.${ch}`
const DEFAULT_LISTS = {
  setup: ["No setup"],
  mistake: ["None", "Entered early", "Chased entry", "Moved stop", "Oversized", "Exited early", "Held past plan", "Broke the plan", "Revenge trade"],
  emotion: ["Calm", "Confident", "Anxious", "FOMO", "Hesitant", "Frustrated", "Overconfident"],
  exit_reason: ["Target hit", "Stop hit", "Trailing stop", "Time stop", "Discretionary", "Deviated from plan"],
}

// ---------- local state ----------

function fresh() { return { v: 1, seen: {}, book: {}, queue: [], need: [], rejected: [], skipped: 0, lists: null, last: null } }
function load(ch) {
  const fm = FileManager.local(), p = fm.joinPath(fm.documentsDirectory(), FILE(ch))
  try { if (fm.fileExists(p)) return { ...fresh(), ...JSON.parse(fm.readString(p)) } } catch (e) { /* start fresh */ }
  return fresh()
}
function save(ch, st) {
  const fm = FileManager.local()
  st.rejected = st.rejected.slice(-20)
  const seen = Object.keys(st.seen)
  if (seen.length > 500) seen.slice(0, seen.length - 500).forEach(k => delete st.seen[k])
  fm.writeString(fm.joinPath(fm.documentsDirectory(), FILE(ch)), JSON.stringify(st))
}
function enqueue(st, key, fields) {
  const clean = {}
  Object.keys(fields).forEach(k => { if (fields[k] !== undefined && fields[k] !== null && fields[k] !== "") clean[k] = fields[k] })
  const item = st.queue.find(q => q.key === key)
  if (item) Object.assign(item.fields, clean)
  else st.queue.push({ key, fields: clean })
}

// The mock engine restarts its order numbers after a reset, so a mock key also carries the order time.
const keyOf = o => o.order_id.startsWith("MOCK") ? `${o.order_id}@${String(o.time).slice(0, 19)}` : o.order_id
const dateOf = iso => { const d = new Date(iso); const p = n => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}` }
const label = (side, qty, sym, px) => `${side} ${qty} ${sym} @ ${Number(px).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

// ---------- ingest: orders -> journal events (no network) ----------

function ingest(ch, orders) {
  const st = load(ch)
  const done = (orders || []).filter(o => o.status === "COMPLETE").sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : 0))
  let added = 0, changed = false
  for (const o of done) {
    const key = keyOf(o)
    if (st.seen[key]) continue
    st.seen[key] = 1
    changed = true
    const p = o.params, bk = `${p.tradingsymbol}|${p.product}`
    const b = st.book[bk] || { qty: 0, key: null }
    const signed = p.transaction_type === "BUY" ? o.filled_quantity : -o.filled_quantity
    const before = b.qty, after = before + signed
    if (before === 0 && after !== 0) {
      const side = after > 0 ? "LONG" : "SHORT"
      st.book[bk] = { qty: after, key, side }
      enqueue(st, key, { side, exchange: p.exchange, currency: "INR", ticker: p.tradingsymbol, entry_date: dateOf(o.time), entry_price: o.average_price, quantity: Math.abs(after) })
      st.need.push({ id: `entry:${key}`, kind: "entry", key, text: label(p.transaction_type, o.filled_quantity, p.tradingsymbol, o.average_price) })
      added++
    } else if (before !== 0 && after === 0 && b.key) {
      enqueue(st, b.key, { exit_date: dateOf(o.time), exit_price: o.average_price, exit_order_id: key })
      st.need.push({ id: `exit:${b.key}`, kind: "exit", key: b.key, text: label(p.transaction_type, o.filled_quantity, p.tradingsymbol, o.average_price) })
      delete st.book[bk]
      added++
    } else {
      st.book[bk] = { ...b, qty: after, key: Math.sign(before) === Math.sign(after) ? b.key : null } // a reversal ends the journaled trade
      if (after === 0) delete st.book[bk]
      st.skipped++
    }
  }
  if (changed) save(ch, st) // taps call this: no disk write unless an order is new
  return { added }
}

// ---------- network ----------

const configured = ch => Keychain.contains(KEY_URL(ch)) && Keychain.contains(KEY_TOKEN(ch))

async function post(ch, body, timeout) {
  const req = new Request(Keychain.get(KEY_URL(ch)))
  req.method = "POST"
  req.headers = { "Content-Type": "application/json" }
  req.body = JSON.stringify({ token: Keychain.get(KEY_TOKEN(ch)), ...body })
  req.timeoutInterval = timeout || 10
  let text
  try { text = await req.loadString() } catch (e) { return { ok: false, network: true, error: "no connection" } }
  try { return JSON.parse(text) } catch (e) { return { ok: false, error: "the journal address did not answer with data; check the web app is deployed for Anyone" } }
}

// Sends the queue in order. Stops at the first network failure and keeps the rest. A rejected item (the sheet
// refused it) moves to `rejected` so it cannot block the queue, and is shown in the Journal menu.
async function flush(ch, { mock = true, timeout = 10 } = {}) {
  const st = load(ch)
  if (!configured(ch)) return { ok: false, sent: 0, left: st.queue.length, error: "Journal is not set up" }
  let sent = 0
  while (st.queue.length) {
    const item = st.queue[0]
    const r = await post(ch, { action: "upsert", mock, key: item.key, fields: item.fields }, timeout)
    if (r.network) { st.last = { at: Date.now(), ok: false, msg: r.error }; save(ch, st); return { ok: false, sent, left: st.queue.length, error: r.error } }
    st.queue.shift()
    if (r.ok) sent++
    else st.rejected.push({ key: item.key, error: r.error, at: Date.now() })
  }
  st.last = { at: Date.now(), ok: true, msg: `${sent} sent` }
  save(ch, st)
  return { ok: true, sent, left: 0, rejected: st.rejected.length }
}

async function lists(ch, st, timeout) {
  if (configured(ch)) {
    const r = await post(ch, { action: "lists", mock: true }, timeout || 6)
    if (r.ok) { st.lists = r.lists; save(ch, st) }
  }
  return { ...DEFAULT_LISTS, ...(st.lists || {}) }
}

// ---------- status (local, safe in a widget) ----------

function pending(ch) {
  const st = load(ch)
  return { need: st.need.length, queued: st.queue.length, rejected: st.rejected.length, skipped: st.skipped, configured: configured(ch) }
}
function statusLine(ch) {
  const p = pending(ch)
  if (!p.configured) return "ⓘ Journal is not set up. Open MockTrade, then Journal."
  const bits = []
  if (p.need) bits.push(`${p.need} need${p.need === 1 ? "s" : ""} a note`)
  if (p.queued) bits.push(`${p.queued} waiting to send`)
  if (p.rejected) bits.push(`${p.rejected} refused`)
  return bits.length ? `ⓘ Journal: ${bits.join(" · ")}. Open MockTrade, then Journal.` : "✓ Journal is up to date"
}

// ---------- screens (in the app only) ----------

async function pick(title, options) {
  const a = new Alert()
  a.title = title
  options.forEach(o => a.addAction(o))
  a.addCancelAction("Skip")
  const i = await a.presentSheet()
  return i < 0 ? "" : options[i]
}
const num = s => { const x = Number(String(s).replace(/,/g, "").trim()); return String(s).trim() !== "" && isFinite(x) && x > 0 ? x : "" }

// Asks for the note on one trade. Returns true if saved, false if left for later.
async function askNote(ch, st, item, L) {
  const entry = item.kind === "entry"
  const a = new Alert()
  a.title = entry ? "Why this trade?" : "How did it go?"
  a.message = `${item.text}\n\nType, or tap the microphone on the keyboard and speak.`
  a.addTextField(entry ? "Your reason, in your words" : "What happened", "")
  if (entry) { a.addTextField("Stop loss price (optional)", ""); a.addTextField("Target price (optional)", "") }
  else a.addTextField("One lesson (optional)", "")
  a.addAction("Save"); a.addCancelAction("Later")
  if (await a.presentAlert() < 0) return false
  const say = a.textFieldValue(0).trim()
  let f
  if (entry) f = { entry_note: say, stop: num(a.textFieldValue(1)), target: num(a.textFieldValue(2)), setup: await pick("Which setup?", L.setup), grade: await pick("Setup grade", ["A", "B", "C"]), emotion: await pick("How do you feel?", L.emotion) }
  else f = { exit_note: say, lesson: a.textFieldValue(1).trim(), exit_reason: await pick("Why did you exit?", L.exit_reason), plan_followed: await pick("Did you follow your plan?", ["Yes", "No"]), mistake: await pick("Any mistake?", L.mistake) }
  enqueue(st, item.key, f)
  st.need = st.need.filter(n => n.id !== item.id)
  save(ch, st)
  return true
}

async function note(title, message) { const a = new Alert(); a.title = title; a.message = message; a.addAction("OK"); await a.present() }

// Called by the app after an order: ask for notes on any new trades, then send. Silent when nothing is new.
async function afterOrder(ch, { mock = true } = {}) {
  const st = load(ch)
  if (st.need.length) {
    const L = await lists(ch, st, 4)
    for (const item of st.need.slice()) { if (!(await askNote(ch, st, item, L))) break }
  }
  return configured(ch) ? flush(ch, { mock, timeout: 8 }) : null
}

async function setup(ch) {
  const a = new Alert()
  a.title = "Set up the journal"
  a.message = "Paste the web app address and the token from the journal's Apps Script (see journal/SETUP.md). They are kept in this phone's Keychain."
  a.addTextField("Web app address (https://script.google.com/…/exec)", "")
  a.addSecureTextField("Token", "")
  a.addAction("Save and test"); a.addCancelAction("Cancel")
  if (await a.presentAlert() < 0) return
  const url = a.textFieldValue(0).trim(), token = a.textFieldValue(1).trim()
  if (!/^https:\/\/script\.google(usercontent)?\.com\//.test(url) || !token) return note("Not saved", "The address must start with https://script.google.com/ and the token cannot be empty.")
  Keychain.set(KEY_URL(ch), url); Keychain.set(KEY_TOKEN(ch), token)
  const r = await post(ch, { action: "ping", mock: true }, 12)
  await note(r.ok ? "Connected" : "Saved, but the test failed", r.ok ? `The journal answered (mode: ${r.mode}).` : `${r.error}\nCheck the address, the token and that access is set to Anyone.`)
}

async function scorecard(ch) {
  const r = await post(ch, { action: "scorecard", mock: true }, 12)
  if (!r.ok) return note("Scorecard unavailable", r.error)
  await note("Scorecard", r.rows.map(x => `${x[0]}: ${x[1]}`).join("\n"))
}

async function menu(ch, { mock = true } = {}) {
  while (true) {
    const p = pending(ch)
    const a = new Alert()
    a.title = "Trading journal"
    a.message = !p.configured ? "Not set up yet." : `${p.need} need a note · ${p.queued} waiting to send · ${p.rejected} refused · ${p.skipped} skipped (add / partial / reverse trades are not journaled yet)`
    ;["Set up…", "Add notes to trades", "Send now", "Scorecard", "Show refused items"].forEach(x => a.addAction(x))
    a.addCancelAction("Back")
    const i = await a.presentSheet()
    if (i < 0) return
    const st = load(ch)
    if (i === 0) await setup(ch)
    else if (i === 1) {
      if (!st.need.length) { await note("All noted", "Every journaled trade has a note."); continue }
      const L = await lists(ch, st, 4)
      for (const item of st.need.slice()) { if (!(await askNote(ch, st, item, L))) break }
    } else if (i === 2) {
      const r = await flush(ch, { mock, timeout: 12 })
      await note(r.ok ? "Sent" : "Not sent", r.ok ? `${r.sent} item${r.sent === 1 ? "" : "s"} sent.${r.rejected ? ` ${r.rejected} refused: see Show refused items.` : ""}` : `${r.error}. ${r.left} waiting; nothing is lost.`)
    } else if (i === 3) { if (!configured(ch)) await note("Not set up", "Choose Set up first."); else await scorecard(ch) }
    else if (i === 4) await note("Refused by the sheet", st.rejected.length ? st.rejected.map(x => `${x.key}\n  ${x.error}`).join("\n") : "Nothing was refused.")
  }
}

module.exports = { ingest, flush, pending, statusLine, afterOrder, menu, setup, _test: { keyOf, load, enqueue, post, lists, DEFAULT_LISTS } }
