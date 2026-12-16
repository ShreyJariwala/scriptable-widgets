// CorePlan: your daily order plan for the Core Position strategy, on iPhone (Scriptable).
//
// Each evening after the US close it fetches the daily bars from Yahoo, replays the strategy from your start date
// with the same engine as the backtest, and tells you the two limit orders to place for the next session.
//
// IT PLANS ORDERS, IT DOES NOT PLACE THEM. It has no broker connection and never asks for a login. The only network
// call is the price download from Yahoo (symbol and dates only). Your settings and the last result stay in two small
// files on this phone (coreplan-settings.json, coreplan-cache.json).
//
// Use it three ways:
//   1. Home Screen widget (small, medium, large, Lock Screen): add a Scriptable widget and choose CorePlan.
//   2. Open it in Scriptable: full plan, settings, copy the plan as text.
//   3. A daily notification with no server: Shortcuts > Automation > Time of Day > Run Script "CorePlan" with the
//      text input  notify  . It posts the plan once per new session.
//
// Everything above this line's generator header is the verified engine plus the live core (see live/README.md).
// Nothing here is financial advice. The backtest this is built on lagged buy-and-hold on every fund tested.

const APP_VERSION = '1.0.0'
const SETTINGS_FILE = 'coreplan-settings.json'
const CACHE_FILE = 'coreplan-cache.json'
const NOTIFIED_FILE = 'coreplan-notified.json'

const fm = FileManager.local()
const docPath = (name) => fm.joinPath(fm.documentsDirectory(), name)
function readJSON(name) {
  try { const p = docPath(name); return fm.fileExists(p) ? JSON.parse(fm.readString(p)) : null } catch (e) { return null }
}
function writeJSON(name, obj) { fm.writeString(docPath(name), JSON.stringify(obj)) }
const brief = (e) => String((e && e.message) || e).slice(0, 140)

const PRESETS = [
  { id: 'card', label: 'The card: fixed dollars, income taken out', config: {} },
  { id: 'comp', label: 'Compounding: share target follows the account, keep all income', config: { baselineMode: 'scaled', incomeMode: 'reinvested' } },
  { id: 'comp70', label: 'Compounding at 70% in shares, keep all income', config: { baselineMode: 'scaled', incomeMode: 'reinvested' }, share: 0.7 },
  { id: 'harvest', label: 'Compounding, take income only near a high', config: { baselineMode: 'scaled', incomeWhen: 'nearHigh' } },
]

// ---------- settings ----------
function loadSettings() {
  const raw = readJSON(SETTINGS_FILE)
  if (!raw) return { ok: false, why: 'not set up yet' }
  try { CoreLive.normalizeSettings(raw); return { ok: true, raw } } catch (e) { return { ok: false, why: brief(e) } }
}
const settingsKey = (raw) => JSON.stringify(raw)
const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }

async function note(title, message) {
  const a = new Alert(); a.title = title; a.message = message; a.addAction('OK'); await a.presentAlert()
}
async function choose(title, message, labels) {
  const a = new Alert(); a.title = title; a.message = message
  labels.forEach((l) => a.addAction(l)); a.addCancelAction('Cancel')
  return a.presentSheet() // index, or -1 when cancelled
}

// Returns the new raw settings, or null if the user cancelled. Re-asks until the values are valid.
async function editSettings(cur) {
  const c = (cur && cur.config) || {}
  let sym = cur ? cur.symbol : 'SOXL', start = cur ? cur.startDate : todayISO()
  let capital = String(c.capital !== undefined ? c.capital : 100), baseline = String(c.baseline !== undefined ? c.baseline : 50)
  for (;;) {
    const a = new Alert()
    a.title = 'CorePlan settings'
    a.message = 'Start date: the day you buy (or will buy) the opening shares. Dollar amounts: total money, and how much of it starts in shares.'
    a.addTextField('Symbol', sym); a.addTextField('Start date YYYY-MM-DD', start)
    a.addTextField('Total money to start with', capital); a.addTextField('Money in shares at the start', baseline)
    a.addAction('Next'); a.addCancelAction('Cancel')
    if ((await a.presentAlert()) === -1) return null
    sym = a.textFieldValue(0).trim(); start = a.textFieldValue(1).trim(); capital = a.textFieldValue(2).trim(); baseline = a.textFieldValue(3).trim()
    const cap = Number(capital), base = Number(baseline)
    if (!(cap > 0) || !(base > 0) || base > cap) { await note('Check the amounts', 'Both amounts must be positive, and the shares part cannot be more than the total.'); continue }
    const p = await choose('Which version of the strategy?', 'You can change this later. "Compounding" lets gains grow the share target; the card keeps it at fixed dollars.', PRESETS.map((x) => x.label))
    if (p === -1) return null
    const preset = PRESETS[p]
    const w = await choose('Does your broker sell fractions of a share?', 'If not, orders are rounded down to whole shares, and on a small account many orders become zero.', ['Yes, fractions are fine (the card\'s default)', 'No, whole shares only'])
    if (w === -1) return null
    const out = { capital: cap, baseline: preset.share ? Math.round(cap * preset.share * 100) / 100 : base }
    Object.assign(out, preset.config)
    if (w === 1) out.rounding = 'whole'
    const raw = { symbol: sym, startDate: start, config: out }
    try { CoreLive.normalizeSettings(raw); return raw } catch (e) { await note('Check the settings', brief(e)) }
  }
}

// ---------- data ----------
async function fetchChart(raw) {
  const req = new Request(CoreLive.yahooUrl(raw.symbol, raw.startDate))
  req.timeoutInterval = 12
  req.headers = { 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15', Accept: 'application/json' }
  let json
  try { json = await req.loadJSON() } catch (e) { throw new Error('could not reach Yahoo: ' + brief(e)) }
  const code = req.response && req.response.statusCode
  if (code !== 200) {
    const d = json && json.chart && json.chart.error && json.chart.error.description
    throw new Error(`Yahoo answered HTTP ${code}${d ? ' (' + d + ')' : ''}`)
  }
  return json
}

// Fresh result if the network works, otherwise the last good one marked stale.
async function getView(raw) {
  const key = settingsKey(raw)
  try {
    const report = CoreLive.run(await fetchChart(raw), raw)
    const view = { report, fetchedAt: new Date().toISOString(), stale: false, error: null, key }
    writeJSON(CACHE_FILE, view)
    return view
  } catch (e) {
    const cached = readJSON(CACHE_FILE)
    if (cached && cached.key === key && cached.report) return Object.assign({}, cached, { stale: true, error: brief(e) })
    return { report: null, fetchedAt: null, stale: true, error: brief(e), key }
  }
}

// ---------- widget ----------
const COL = {
  bg: Color.dynamic(new Color('#FFFFFF'), new Color('#1C1C1E')),
  ink: Color.dynamic(new Color('#000000'), new Color('#FFFFFF')),
  sub: Color.dynamic(new Color('#6C6C70'), new Color('#98989D')),
  buy: Color.dynamic(new Color('#1F6FD6'), new Color('#5AA2FF')),
  sell: Color.dynamic(new Color('#B85700'), new Color('#FF9F0A')),
  warn: Color.dynamic(new Color('#B25E00'), new Color('#FF9F0A')),
}
const money = (x) => (x < 0 ? '-' : '') + '$' + Math.abs(x).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',')

const sgn = (x, d) => (x >= 0 ? '+' : '-') + Math.abs(x * 100).toFixed(d === undefined ? 1 : d).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '%'
const arrow = (x) => (x >= 0 ? '▲ ' : '▼ ') + sgn(x)
const qtyOf = (t, x) => (t.whole ? String(Math.round(x)) : x.toFixed(4).replace(/0+$/, '').replace(/\.$/, ''))

function orderLines(rep) {
  if (!rep) return []
  if (rep.status === 'notStarted') return [{ t: 'Not started', c: COL.sub }, { t: rep.firstAction.text.split(':')[0], c: COL.sub, small: true }]
  if (rep.status === 'warmup') return [{ t: `Warm-up: ${rep.warmupLeft} more session${rep.warmupLeft === 1 ? '' : 's'}`, c: COL.sub }, { t: 'No orders yet', c: COL.sub, small: true }]
  if (rep.status === 'noPosition') return [{ t: 'No position', c: COL.sub }]
  const t = rep.tomorrow
  return [
    t.buy.qty > 0 ? { t: `BUY  ${qtyOf(t, t.buy.qty)} @ ${t.buy.limit.toFixed(2)}`, c: COL.buy, bold: true } : { t: 'BUY  none', c: COL.sub },
    t.sell.qty > 0 ? { t: `SELL ${qtyOf(t, t.sell.qty)} @ ${t.sell.limit.toFixed(2)}`, c: COL.sell, bold: true } : { t: 'SELL none', c: COL.sub },
  ]
}

// How the plan is doing against just holding. Direction is shown with a symbol and a sign, not with red and green.
function perfLines(rep) {
  const p = rep && rep.performance
  if (!p) return {}
  const a = rep.account
  return {
    total: money(p.total),
    since: `${arrow(p.returnPct)} since start`,
    hold: `Hold ${arrow(p.holdReturnPct)}`,
    versus: `${sgn(a.vsHold)} vs hold`,
    fall: `Worst fall ${sgn(p.maxDrawdown, 0)} (hold ${sgn(p.holdMaxDrawdown, 0)})`,
    year: p.cagr === null ? null : `${sgn(p.cagr)} a year`,
    session: p.lastSessionPct === null ? null : `Last session ${sgn(p.lastSessionPct, 2)}`,
  }
}

// Plan against buy and hold, both starting at the same money. Log scale, so equal distances are equal percentage moves.
const LINE = {
  plan: Color.dynamic(new Color('#00A888'), new Color('#00B894')),
  hold: Color.dynamic(new Color('#D28E05'), new Color('#F2A600')),
}
function chartImage(perf, W, H) {
  const dark = Device.isUsingDarkAppearance() // DrawContext does not resolve dynamic colors, so pick the set here
  const planC = new Color(dark ? '#00B894' : '#00A888'), holdC = new Color(dark ? '#F2A600' : '#D28E05')
  const gridC = new Color(dark ? '#3A3A3C' : '#D1D1D6')
  const plan = perf.series.plan, hold = perf.series.hold
  const lg = (v) => Math.log(Math.max(v, 1e-9))
  let lo = Infinity, hi = -Infinity
  for (const v of plan.concat(hold)) { lo = Math.min(lo, lg(v)); hi = Math.max(hi, lg(v)) }
  if (hi - lo < 0.02) { lo -= 0.02; hi += 0.02 }
  const pad = (hi - lo) * 0.08; lo -= pad; hi += pad
  const L = 3, R = 3, T = 3, B = 3
  const X = (i, n) => L + ((W - L - R) * i) / Math.max(1, n - 1)
  const Y = (v) => T + (H - T - B) * (1 - (lg(v) - lo) / (hi - lo))
  const dc = new DrawContext()
  dc.size = new Size(W, H); dc.opaque = false; dc.respectScreenScale = true
  // the starting money, as a hairline
  const g = new Path(); g.move(new Point(L, Y(perf.capital))); g.addLine(new Point(W - R, Y(perf.capital)))
  dc.addPath(g); dc.setStrokeColor(gridC); dc.setLineWidth(1); dc.strokePath()
  const draw = (vals, color) => {
    const p = new Path()
    vals.forEach((v, i) => { const pt = new Point(X(i, vals.length), Y(v)); if (i === 0) p.move(pt); else p.addLine(pt) })
    dc.addPath(p); dc.setStrokeColor(color); dc.setLineWidth(2); dc.strokePath()
    const e = new Point(X(vals.length - 1, vals.length), Y(vals[vals.length - 1]))
    dc.setFillColor(color); dc.fillEllipse(new Rect(e.x - 3, e.y - 3, 6, 6))
  }
  draw(hold, holdC); draw(plan, planC) // the plan on top
  return dc.getImage()
}

function legendRow(parent, size) {
  const row = parent.addStack(); row.centerAlignContent()
  const item = (label, color) => { const d = row.addText('● '); d.font = Font.systemFont(size); d.textColor = color; const t = row.addText(label); t.font = Font.systemFont(size); t.textColor = COL.sub }
  item('Plan', LINE.plan); row.addSpacer(8); item('Hold', LINE.hold); row.addSpacer(8)
  const n = row.addText('log scale'); n.font = Font.systemFont(size - 1); n.textColor = COL.sub
}

function addLine(parent, line, size) {
  const x = parent.addText(line.t)
  x.font = line.bold ? Font.boldMonospacedSystemFont(size) : Font.systemFont(line.small ? size - 2 : size)
  x.textColor = line.c || COL.ink
  x.lineLimit = 2; x.minimumScaleFactor = 0.7
  return x
}
const text = (parent, t, size, color, weight) => {
  const x = parent.addText(t)
  x.font = weight === 'bold' ? Font.boldSystemFont(size) : weight === 'semi' ? Font.semiboldSystemFont(size) : Font.systemFont(size)
  x.textColor = color || COL.ink; x.lineLimit = 1; x.minimumScaleFactor = 0.7
  return x
}

function buildWidget(view, family) {
  const w = new ListWidget()
  w.backgroundColor = COL.bg
  w.refreshAfterDate = new Date(Date.now() + (view.error ? 15 : 30) * 60000)
  try { w.url = URLScheme.forRunningScript() } catch (e) { /* older iOS */ }
  const rep = view.report
  const lock = /^accessory/.test(family || '')
  if (!rep) {
    const t = w.addText(view.error ? 'CorePlan: ' + view.error : 'Open CorePlan in Scriptable to set it up'); t.font = Font.systemFont(12); t.textColor = COL.warn
    return w
  }
  const P = perfLines(rep)
  if (family === 'accessoryInline') { w.addText(rep.performance ? `${rep.symbol} ${sgn(rep.performance.returnPct, 0)} | ${CoreLive.formatShort(rep).split(': ')[1] || ''}` : CoreLive.formatShort(rep)); return w }
  if (lock) {
    const h = w.addText(`${rep.symbol} ${rep.performance ? sgn(rep.performance.returnPct) + ' (hold ' + sgn(rep.performance.holdReturnPct, 0) + ')' : 'plan ' + rep.asOf.slice(5)}`); h.font = Font.semiboldSystemFont(11)
    for (const l of orderLines(rep)) { const x = w.addText(l.t); x.font = Font.systemFont(11) }
    return w
  }
  const big = family === 'large' || family === 'extraLarge'
  const medium = family === 'medium'
  w.setPadding(12, 14, 10, 14)
  const head = w.addStack(); head.centerAlignContent()
  text(head, `${rep.symbol} plan`, 13, COL.ink, 'semi')
  head.addSpacer()
  text(head, `as of ${rep.asOf.slice(5)}${view.stale ? ' · OLD' : ''}`, 10, view.stale ? COL.warn : COL.sub)
  w.addSpacer(5)
  const orders = orderLines(rep)

  if (!P.total) { // not started, warm-up with no account yet
    for (const l of orders) addLine(w, l, 13)
  } else if (!medium && !big) { // small
    text(w, P.total, 22, COL.ink, 'bold')
    text(w, P.since, 12, COL.ink, 'semi')
    text(w, P.versus, 11, COL.sub)
    w.addSpacer(null)
    for (const l of orders) addLine(w, l, 11)
  } else if (medium) {
    const body = w.addStack(); body.layoutHorizontally()
    const left = body.addStack(); left.layoutVertically()
    text(left, P.total, 22, COL.ink, 'bold')
    text(left, P.since, 12, COL.ink, 'semi')
    text(left, P.hold, 11, COL.sub)
    text(left, P.versus, 11, COL.sub)
    text(left, P.fall, 10, COL.sub)
    body.addSpacer()
    const right = body.addStack(); right.layoutVertically()
    const img = right.addImage(chartImage(rep.performance, 150, 62)); img.imageSize = new Size(150, 62)
    right.addSpacer(2)
    legendRow(right, 9)
    w.addSpacer(null)
    const row = w.addStack(); row.layoutHorizontally()
    if (orders.length >= 2 && rep.status === 'active') { addLine(row, orders[0], 13); row.addSpacer(); addLine(row, orders[1], 13) } else for (const l of orders) addLine(row, l, 12)
  } else { // large
    const top = w.addStack(); top.layoutHorizontally()
    const left = top.addStack(); left.layoutVertically()
    text(left, P.total, 26, COL.ink, 'bold')
    text(left, P.since, 13, COL.ink, 'semi')
    text(left, P.hold, 12, COL.sub)
    text(left, P.versus, 12, COL.sub)
    top.addSpacer()
    const right = top.addStack(); right.layoutVertically()
    text(right, P.fall, 11, COL.sub)
    if (P.year) text(right, P.year, 11, COL.sub)
    if (P.session) text(right, P.session, 11, COL.sub)
    text(right, `Income out ${money(rep.account.banked)}`, 11, COL.sub)
    w.addSpacer(6)
    const img = w.addImage(chartImage(rep.performance, 300, 110)); img.imageSize = new Size(300, 110)
    w.addSpacer(2)
    legendRow(w, 10)
    w.addSpacer(8)
    for (const l of orders) { addLine(w, l, 15); w.addSpacer(2) }
    if (rep.recentFills && rep.recentFills.length) {
      w.addSpacer(4)
      text(w, 'Recent fills (the engine\'s)', 11, COL.sub, 'semi')
      for (const f of rep.recentFills.slice(-3)) text(w, `${f.date.slice(5)} ${f.side} ${f.qty.toFixed(3)} @ ${f.price.toFixed(2)}`, 11, COL.ink)
    }
    for (const t of rep.warnings.slice(0, 2)) { const x = w.addText('! ' + t); x.font = Font.systemFont(10); x.textColor = COL.warn; x.lineLimit = 2 }
  }
  if (view.error) { const x = w.addText('! ' + view.error); x.font = Font.systemFont(10); x.textColor = COL.warn; x.lineLimit = 2 }
  if (big || (!medium && !big && !P.total)) { w.addSpacer(null); text(w, 'Plan only: nothing is traded', 9, COL.sub) }
  return w
}

// ---------- notification (Shortcuts automation or the app's test button) ----------
async function notify(rep, force) {
  const last = readJSON(NOTIFIED_FILE)
  const id = `${rep.symbol}|${rep.startDate}|${rep.asOf}`
  if (!force && last && last.id === id) return false
  const n = new Notification()
  n.title = CoreLive.formatShort(rep)
  n.body = rep.text.replace(/\n\n?Plan only:[\s\S]*$/, '').slice(0, 900)
  n.threadIdentifier = 'coreplan'
  try { n.scriptName = Script.name() } catch (e) { /* optional */ }
  await n.schedule()
  writeJSON(NOTIFIED_FILE, { id, at: new Date().toISOString() })
  return true
}

// ---------- the app screen ----------
async function showApp(raw) {
  let view = await getView(raw)
  const table = new UITable()
  table.showSeparators = true
  const add = (title, sub, onSelect) => {
    const row = new UITableRow(); row.height = sub && sub.length > 60 ? 64 : 48
    const cell = row.addText(title, sub); cell.titleFont = Font.semiboldSystemFont(15); cell.subtitleFont = Font.systemFont(12); cell.subtitleColor = COL.sub
    if (onSelect) { row.dismissOnSelect = false; row.onSelect = onSelect; row.addText('›').rightAligned() }
    table.addRow(row)
  }
  const header = (text) => { const row = new UITableRow(); row.isHeader = true; row.backgroundColor = COL.bg; const c = row.addText(text); c.titleFont = Font.boldSystemFont(13); c.titleColor = COL.sub; table.addRow(row) }
  const draw = () => {
    table.removeAllRows()
    const rep = view.report
    if (view.error) add('Could not refresh', view.error + (rep ? ' Showing the last good result.' : ''))
    if (rep) {
      header(`AS OF THE CLOSE OF ${rep.asOf}`)
      if (rep.status === 'active') {
        const t = rep.tomorrow
        const q = (x) => (t.whole ? String(Math.round(x)) : x.toFixed(4).replace(/0+$/, '').replace(/\.$/, ''))
        add(t.buy.qty > 0 ? `BUY ${q(t.buy.qty)} sh, limit $${t.buy.limit.toFixed(2)}` : 'No buy order', t.buy.qty > 0 ? `about ${money(t.buy.usd)}${t.buy.fillsAtOpen ? ' · fills at the open' : ''}` : t.buy.reason)
        add(t.sell.qty > 0 ? `SELL ${q(t.sell.qty)} sh, limit $${t.sell.limit.toFixed(2)}` : 'No sell order', t.sell.qty > 0 ? `about ${money(t.sell.usd)}${t.sell.fillsAtOpen ? ' · fills at the open' : ''}` : t.sell.reason)
        if (t.incomeIfSell) add(t.incomeIfSell.income > 0 ? `If the sell fills: take out ${money(t.incomeIfSell.income)}` : 'If the sell fills: keep it all in the account', t.incomeIfSell.income > 0 ? `${(t.incomeIfSell.share * 100).toFixed(0)}% of the sale leaves the account as income` : t.incomeIfSell.why)
        add('Both are day limit orders for the next session', `Anchor $${t.anchor.toFixed(2)} · ATR $${t.atr.toFixed(2)} (${(t.atrPct * 100).toFixed(1)}%) · reserve health ${(t.health * 100).toFixed(0)}%`)
      } else if (rep.status === 'notStarted') add('Not started', rep.firstAction.text)
      else if (rep.status === 'warmup') add('Warm-up', `No orders yet. The first plan appears after ${rep.warmupLeft} more session${rep.warmupLeft === 1 ? '' : 's'}.`)
      else add('No position', 'Nothing is held, so there is nothing to plan.')
      for (const f of rep.fillsOnLastSession || []) add(`Last session the engine ${f.side === 'buy' ? 'bought' : 'sold'} ${f.qty.toFixed(4)} @ $${f.price.toFixed(2)}`, 'Check your broker did the same. If not, see "About these numbers".')
      if (rep.account) {
        const a = rep.account, p = rep.performance
        header(`PERFORMANCE SINCE ${rep.opening.date}`)
        add(`${arrow(p.returnPct)}: ${money(p.capital)} became ${money(p.total)}`, `Income already taken out is counted${p.cagr !== null ? ' · ' + sgn(p.cagr) + ' a year' : ''}${p.lastSessionPct !== null ? ' · last session ' + sgn(p.lastSessionPct, 2) : ''}`)
        add(`Buy and hold: ${arrow(p.holdReturnPct)} (${money(a.hold)})`, `The plan is ${sgn(a.vsHold)} against holding${p.holdCagr !== null ? ' · hold ' + sgn(p.holdCagr) + ' a year' : ''}`)
        add(`Worst fall ${sgn(p.maxDrawdown)}`, `Buy and hold's worst fall: ${sgn(p.holdMaxDrawdown)}`)
        const img = new UITableRow(); img.height = 170
        const cell = img.addImage(chartImage(p, 330, 150)); cell.centerAligned()
        table.addRow(img)
        const key = new UITableRow(); key.height = 30; const kc = key.addText('\u25CF Plan   \u25CF Hold   log scale: equal distances are equal percentage moves'); kc.titleFont = Font.systemFont(11); kc.titleColor = COL.sub; table.addRow(key)
        header('THE PAPER ACCOUNT')
        add(`Total ${money(a.total)}`, `Account ${money(a.accountValue)} + income taken out ${money(a.banked)}`)
        add(`${a.shares.toFixed(4)} shares worth ${money(a.shareValue)}`, `Cash reserve ${money(a.cash)} · health ${(a.health * 100).toFixed(0)}%`)
      }
      for (const w of rep.warnings) add('! ' + w.slice(0, 60), w.length > 60 ? w : '')
    }
    header('ACTIONS')
    add('Refresh now', 'Fetch the latest prices', async () => { view = await getView(raw); draw(); table.reload() })
    if (rep) {
      add('Copy the plan as text', 'To paste into a note or message', () => { Pasteboard.copyString(rep.text) })
      add('Send me a notification now', 'Test the notification', async () => { await notify(rep, true) })
    }
    add('Settings', `${raw.symbol} from ${raw.startDate}`, async () => {
      const next = await editSettings(raw)
      if (next) { writeJSON(SETTINGS_FILE, next); raw = next; view = await getView(raw); draw(); table.reload() }
    })
    add('Automate the daily notification', 'Shortcuts, no server needed', async () => note('Daily notification on iPhone', 'Open Shortcuts > Automation > + > Time of Day. Pick a time after the US close (for India: early morning). Repeat Daily. Add the action "Run Script", choose CorePlan, set its input text to: notify . Turn off "Ask Before Running". It posts the plan once per new session.'))
    add('About these numbers', 'Read this before you rely on them', async () => note('About these numbers', 'The plan comes from replaying the strategy on Yahoo prices (unofficial, price-only, can be wrong or late). It assumes a limit order that is touched is filled, with no fees, taxes or dividends. Your broker may fill differently, and then your real account drifts from this one. Nothing is placed for you. The backtest this is built on trailed buy-and-hold on every fund tested.'))
    add(`CorePlan ${APP_VERSION}`, 'Plan only. Not financial advice.')
  }
  draw()
  await table.present(false)
}

// ---------- entry ----------
async function main() {
  const s = loadSettings()
  const inWidget = !!config.runsInWidget
  const shortcut = args.shortcutParameter
  if (inWidget) {
    const fam = config.widgetFamily || 'medium'
    const view = s.ok ? await getView(s.raw) : { report: null, error: s.why === 'not set up yet' ? null : s.why, stale: true }
    Script.setWidget(buildWidget(view, fam))
    return
  }
  if (shortcut === 'notify') {
    if (!s.ok) { const m = 'CorePlan is not set up: ' + s.why; Script.setShortcutOutput(m); return }
    const view = await getView(s.raw)
    if (!view.report) { Script.setShortcutOutput('CorePlan: ' + view.error); return }
    const sent = await notify(view.report, false)
    Script.setShortcutOutput(sent ? view.report.text : `No new session since ${view.report.asOf}`)
    return
  }
  let raw = s.ok ? s.raw : null
  if (!raw) {
    if (s.why !== 'not set up yet') await note('Settings need fixing', s.why)
    raw = await editSettings(null)
    if (!raw) return
    writeJSON(SETTINGS_FILE, raw)
  }
  await showApp(raw)
}

try { await main() } catch (e) {
  const msg = 'CorePlan could not run: ' + brief(e)
  if (config.runsInWidget) { const w = new ListWidget(); const t = w.addText(msg); t.font = Font.systemFont(12); Script.setWidget(w) } else await note('CorePlan', msg)
}
Script.complete()
