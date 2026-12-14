// Code.gs — the journal API. Paste it into the Apps Script editor of the journal spreadsheet
// (Extensions > Apps Script), then Deploy > New deployment > Web app. See SETUP.md.
//
// It does one job: let the Scriptable app write trades and notes into the "Our Journal" tab, and read the
// headline numbers from "Our Summary". It never touches a broker and has no trading code.
//
// Script properties (Project Settings > Script properties), set by hand, never in this file:
//   TOKEN  a long random string; the app sends it with every request
//   MODE   "live" for the real journal, "test" for the practice copy. The app says whether its data is
//          mock; a request whose mock flag does not match MODE is refused, so mock trades can never
//          reach the live journal.

const SHEET = "Our Journal"
const SUMMARY = "Our Summary"
const FIRST = 5, LAST = 304 // data rows in Our Journal; formulas are pre-filled for these rows

// Journal column numbers (A = 1). Calculated columns are never written.
const COL = {
  side: 3, exchange: 4, currency: 5, ticker: 6, entry_date: 7, entry_price: 8, quantity: 9, stop: 10, target: 11,
  setup: 12, grade: 13, emotion: 14, entry_note: 15, exit_date: 17, exit_price: 18, charges: 19,
  exit_reason: 20, plan_followed: 21, mistake: 22, exit_note: 23, lesson: 24, entry_order_id: 26, exit_order_id: 27,
}
const KEY_COL = COL.entry_order_id
const NUMBERS = ["entry_price", "quantity", "stop", "target", "exit_price", "charges"]
const DATES = ["entry_date", "exit_date"]
const NEW_TRADE_NEEDS = ["side", "ticker", "entry_date", "entry_price", "quantity"]
// Dropdown lists live on Our Summary, the same cells the journal's dropdowns read.
const LISTS = { setup: "A23:A32", mistake: "A36:A45", emotion: "A49:A58", exit_reason: "A62:A67" }
const FIXED = { side: ["LONG", "SHORT"], grade: ["A", "B", "C"], plan_followed: ["Yes", "No"] }
const MAX_TEXT = 1000

function doGet() { return out({ ok: true, service: "journal" }) } // no data, no token needed

function doPost(e) {
  let b
  try { b = JSON.parse(e.postData.contents) } catch (err) { return out({ ok: false, error: "request is not JSON" }) }
  const P = PropertiesService.getScriptProperties()
  const token = P.getProperty("TOKEN"), mode = P.getProperty("MODE")
  if (!token || !sameText(String(b.token || ""), token)) return out({ ok: false, error: "unauthorized" })
  if (mode !== "live" && mode !== "test") return out({ ok: false, error: "set the MODE script property to live or test" })
  if (!!b.mock !== (mode === "test")) return out({ ok: false, error: `this journal is in ${mode} mode; refusing ${b.mock ? "mock" : "real"} data` })
  const lock = LockService.getScriptLock()
  lock.waitLock(20000)
  try {
    if (b.action === "ping") return out({ ok: true, mode })
    if (b.action === "upsert") return out(upsert(b))
    if (b.action === "lists") return out({ ok: true, lists: readLists() })
    if (b.action === "scorecard") return out({ ok: true, rows: scorecard() })
    return out({ ok: false, error: "unknown action" })
  } catch (err) {
    return out({ ok: false, error: String((err && err.message) || err) })
  } finally { lock.releaseLock() }
}

// Create or update one trade. `key` is the entry order id; sending the same fields again changes nothing,
// so the app can safely retry after a bad connection. Empty values never overwrite what is in the sheet.
function upsert(b) {
  const key = String(b.key || "")
  if (!/^[A-Za-z0-9_.:@+-]{3,80}$/.test(key)) return { ok: false, error: "bad trade key" }
  const ss = SpreadsheetApp.getActive()
  const sh = ss.getSheetByName(SHEET)
  const clean = validate(b.fields || {}, ss)
  if (clean.error) return { ok: false, error: clean.error }
  const n = LAST - FIRST + 1
  let i = sh.getRange(FIRST, KEY_COL, n, 1).getValues().map(r => String(r[0])).indexOf(key)
  let created = false
  if (i < 0) {
    const missing = NEW_TRADE_NEEDS.filter(f => clean.v[f] === undefined)
    if (missing.length) return { ok: false, error: `unknown trade ${key}; a new trade needs ${missing.join(", ")}` }
    i = sh.getRange(FIRST, COL.ticker, n, 1).getValues().findIndex(r => r[0] === "")
    if (i < 0) return { ok: false, error: `the journal is full (${n} rows)` }
    created = true
    clean.v.entry_order_id = key
  }
  const row = FIRST + i
  const d = f => clean.v[f] !== undefined ? clean.v[f] : sh.getRange(row, COL[f]).getValue()
  if (d("entry_date") instanceof Date && d("exit_date") instanceof Date && d("exit_date") < d("entry_date")) return { ok: false, error: "exit date is before entry date" }
  Object.keys(clean.v).forEach(f => {
    const cell = sh.getRange(row, COL[f])
    if (NUMBERS.indexOf(f) < 0 && DATES.indexOf(f) < 0) cell.setNumberFormat("@") // text stays text; a note starting with = is never a formula
    cell.setValue(clean.v[f])
  })
  return { ok: true, row, created }
}

function validate(f, ss) {
  const v = {}
  const lists = readLists(ss)
  for (const name of Object.keys(f)) {
    const raw = f[name]
    if (raw === "" || raw === null || raw === undefined) continue
    if (name === "exit_order_id") { v[name] = text(raw, name); continue }
    if (COL[name] === undefined || name === "entry_order_id") return { error: `unknown field ${name}` }
    if (NUMBERS.indexOf(name) >= 0) {
      const x = Number(raw)
      if (!isFinite(x) || x < 0 || ((name === "quantity" || name.indexOf("price") >= 0) && x === 0)) return { error: `${name} must be a positive number` }
      v[name] = x
    } else if (DATES.indexOf(name) >= 0) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(raw))) return { error: `${name} must look like 2026-12-31` }
      v[name] = Utilities.parseDate(String(raw), ss.getSpreadsheetTimeZone(), "yyyy-MM-dd")
    } else {
      const s = text(raw, name)
      const allowed = FIXED[name] || lists[name]
      if (allowed && allowed.indexOf(s) < 0) return { error: `${name} must be one of: ${allowed.join(", ")}` }
      v[name] = s
    }
  }
  return { v }
}

function text(x, name) {
  const s = String(x).trim()
  if (s.length > MAX_TEXT) throw new Error(`${name} is longer than ${MAX_TEXT} characters`)
  return s
}

function readLists(ss) {
  const sh = (ss || SpreadsheetApp.getActive()).getSheetByName(SUMMARY)
  const o = {}
  Object.keys(LISTS).forEach(k => { o[k] = sh.getRange(LISTS[k]).getValues().map(r => String(r[0]).trim()).filter(Boolean) })
  return o
}

// Headline numbers exactly as Our Summary shows them (label and displayed value).
function scorecard() {
  const sh = SpreadsheetApp.getActive().getSheetByName(SUMMARY)
  const rows = []
  ;[["A5:B16"], ["D5:E17"]].forEach(r => sh.getRange(r[0]).getDisplayValues().forEach(x => { if (x[0]) rows.push([x[0], x[1]]) }))
  return rows
}

function sameText(a, b) { // constant-time comparison
  if (a.length !== b.length) return false
  let d = 0
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return d === 0
}
function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON) }
