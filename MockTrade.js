// MockTrade.js — the launcher. FROZEN: updates never replace this file (only Bootstrap writes it), so keep it small.
// The widget points at this script. It picks the channel (production or sandbox), updates it, loads that app file
// (MockTrade_stable.js / MockTrade_sandbox.js) and shows the result. If the app fails it falls back instead of
// leaving a blank widget: sandbox -> production -> the previous production copy.
// 100% SIMULATION: no broker, no API key. See MockTrade_app.js for the app itself.

const APP = "MockTrade"
const ORANGE = Color.dynamic(new Color("#FF9500"), new Color("#FF9F0A"))

async function launch() {
  const tap = args.widgetAction ? args.widgetAction.id : null
  const inWidget = !!(config.runsInWidget || args.widgetAction)
  const fast = !!tap && !tap.startsWith("sb-") // an ordinary button tap: do the least possible before drawing
  let U = null
  try { U = importModule("Updater") } catch (e) { /* not installed: run what is on disk */ }
  const call = async (fn, ...a) => { try { return U ? await U[fn](...a) : null } catch (e) { return { error: String((e && e.message) || e) } } }
  let notice = ""

  // The sandbox controls are handled here, not in the app, so a broken sandbox build cannot strand you.
  if (tap === "sb-arm") { const r = await call("armSandbox", { timeout: 8 }); if (!r || !r.ok) notice = "⚠ Sandbox: " + ((r && r.error) || "Updater is not installed") }
  else if (tap === "sb-confirm") { const r = await call("confirmSandbox", { timeout: 10 }); if (!r || !r.ok) notice = "⚠ Sandbox: " + ((r && r.error) || "Updater is not installed") }
  else if (tap === "sb-cancel") await call("cancelArm")
  else if (tap === "sb-back") await call("backToStable")

  if (inWidget && (!tap || tap === "sb-arm")) {
    const a = await call("armed")
    if (a && a.sha) { Script.setWidget(confirmWidget(a)); return }
  }

  const info = async () => { const c = await call("channel"); return c && !c.error ? c : { name: "stable", owner: false, sha: "", expired: false } }
  let ch = await info()
  if (ch.expired) notice = "↻ Sandbox ended after 12 hours: back on production"

  // Refreshes and the app repair an interrupted install first. A button tap skips that (and the second state read):
  // if the app file really is missing, running it fails and the fallback below uses the previous copy.
  if (!fast) await call("heal", ch.name)
  // Never on a button tap (taps must stay instant). Widget refreshes are throttled; the app checks every time it is opened.
  if (!tap) await call("update", { channel: ch.name, ...(inWidget ? { minHours: ch.name === "sandbox" ? 0.15 : 6, timeout: 5 } : {}) })
  if (!fast) ch = await info()

  const brief = e => String((e && e.message) || e).slice(0, 80)
  const run = (slot, name, sha, text) => importModule(`${APP}_${slot}`).main({ config, args, Script, channel: name, sha, owner: ch.owner, updater: U, notice: text })
  let out = null, failure = null
  try { out = await run(ch.name, ch.name, ch.sha, notice) } catch (e) { failure = e }
  if (failure && ch.name === "sandbox") { // a broken test build must never strand the widget
    const why = brief(failure)
    await call("markBad", "sandbox", ch.fullSha)
    await call("backToStable")
    ch = await info(); failure = null
    try { out = await run("stable", "stable", ch.sha, `⚠ Sandbox build failed (${why}). Back on production.`) } catch (e) { failure = e }
  }
  if (failure) { // production failed: run the last known good copy now, and make it the live copy from the next run
    const why = brief(failure)
    try {
      out = await run("stable_prev", "stable", "", `⚠ This update failed (${why}). Running the previous version.`)
      await call("usePrevious", "stable")
    } catch (e) { return fail(brief(e)) }
  }
  if (out && inWidget) Script.setWidget(out)
}

function confirmWidget(a) {
  const w = new ListWidget()
  w.backgroundColor = Color.dynamic(new Color("#FFF1DC"), new Color("#2B1F0D"))
  w.refreshAfterDate = new Date(Date.now() + 60000)
  w.setPadding(14, 14, 14, 14)
  const title = w.addText("Switch to SANDBOX?")
  title.font = Font.boldSystemFont(17); title.textColor = ORANGE
  w.addSpacer(4)
  const body = w.addText(`dev ${a.sha.slice(0, 7)}: test code that may be unfinished. It has its own separate mock data, and returns to production by itself after 12 hours.`)
  body.font = Font.systemFont(12); body.textColor = Color.dynamic(new Color("#3C3C43"), new Color("#EBEBF5"))
  w.addSpacer(null)
  const row = w.addStack(); row.centerAlignContent()
  const button = (label, id, fill, color) => {
    const k = row.addStack(); k.centerAlignContent(); k.size = new Size(0, 34); k.cornerRadius = 17; k.backgroundColor = fill
    try { k.setAction(label, { id }) } catch (e) { /* iOS 16 or older: no buttons */ }
    k.addSpacer(null); const t = k.addText(label); t.font = Font.semiboldSystemFont(14); t.textColor = color; k.addSpacer(null)
  }
  button("Cancel", "sb-cancel", Color.dynamic(new Color("#E5E5EA"), new Color("#3A3A3C")), Color.dynamic(new Color("#000000"), new Color("#FFFFFF")))
  row.addSpacer(8)
  button("Confirm", "sb-confirm", ORANGE, new Color("#FFFFFF"))
  w.addSpacer(4)
  const foot = w.addText("Confirm is honoured for about a minute.")
  foot.font = Font.systemFont(9); foot.textColor = Color.dynamic(new Color("#8E8E93"), new Color("#8E8E93"))
  return w
}

function fail(message) {
  const text = `MockTrade could not start (${message}). Open Scriptable and run Bootstrap again.`
  if (config.runsInWidget || args.widgetAction) {
    const w = new ListWidget(); const t = w.addText(text); t.font = Font.systemFont(12); Script.setWidget(w)
  } else {
    const a = new Alert(); a.title = "MockTrade could not start"; a.message = text; a.addAction("OK"); return a.present()
  }
}

try { await launch() } catch (e) { await fail(String((e && e.message) || e)) }
Script.complete()
