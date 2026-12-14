// TapTiming.js — measures what a MockTrade button tap spends its time on, on THIS phone. Not installed by the updater.
// Paste into Scriptable as a new script named "TapTiming" and run it in the app (not in a widget). It changes nothing:
// it only reads files and the Keychain, loads the scripts, and draws the widget once without any tap.
// When it finishes it shows the table and copies it to the clipboard: paste it back into the chat.

const rows = []
const now = () => Date.now()
const note = (name, ms, extra = "") => rows.push(`${name.padEnd(34)} ${String(ms).padStart(5)} ms  ${extra}`)
async function timed(name, fn, extra) {
  const t0 = now(); let out, err
  try { out = await fn() } catch (e) { err = e }
  note(name, now() - t0, err ? "ERROR " + String((err && err.message) || err).slice(0, 50) : (extra ? extra(out) : ""))
  return out
}
async function repeat(name, n, fn) { // median and worst of n tries (one try is noisy)
  const ms = []
  for (let i = 0; i < n; i++) { const t0 = now(); try { await fn() } catch (e) { /* timing only */ } ms.push(now() - t0) }
  ms.sort((a, b) => a - b); note(name, ms[Math.floor(n / 2)], `median of ${n}, worst ${ms[n - 1]} ms`)
}

const ic = (() => { try { return FileManager.iCloud() } catch (e) { return null } })()
const loc = FileManager.local()
const where = f => (ic && ic.fileExists(ic.joinPath(ic.documentsDirectory(), f))) ? ["iCloud", ic] : loc.fileExists(loc.joinPath(loc.documentsDirectory(), f)) ? ["local", loc] : ["missing", null]
const FILES = ["MockTrade.js", "Updater.js", "MockTrade_stable.js", "MockTrade_sandbox.js", "Journal_stable.js", "wk-installed.json", "mocktrade-state.json"]

rows.push("Where the files are:")
for (const f of FILES) {
  const [w, fm] = where(f)
  let size = "", dl = ""
  if (fm) { try { size = fm.readString(fm.joinPath(fm.documentsDirectory(), f)).length + " chars" } catch (e) { size = "unreadable" } if (w === "iCloud") { try { dl = fm.isFileDownloaded(fm.joinPath(fm.documentsDirectory(), f)) ? ", downloaded" : ", NOT downloaded" } catch (e) { /* older iOS */ } } }
  rows.push(`  ${f.padEnd(24)} ${w}${dl}  ${size}`)
}
rows.push("")

const [sw, sfm] = where("wk-installed.json")
await repeat("Keychain.get (wk.owner)", 9, () => { Keychain.contains("wk.owner") && Keychain.get("wk.owner") })
if (sfm) {
  const p = sfm.joinPath(sfm.documentsDirectory(), "wk-installed.json")
  await repeat(`fileExists x10 (${sw})`, 9, () => { for (let i = 0; i < 10; i++) sfm.fileExists(p) })
  await repeat(`readString wk-installed (${sw})`, 9, () => sfm.readString(p))
}
const [dw, dfm] = where("mocktrade-state.json")
if (dfm) { const p = dfm.joinPath(dfm.documentsDirectory(), "mocktrade-state.json"); await repeat(`readString state (${dw})`, 9, () => dfm.readString(p)) }
await repeat("JSON.parse small state", 9, () => JSON.parse('{"a":1,"b":[1,2,3],"c":{"d":"e"}}'))

rows.push("")
const U = await timed("importModule Updater (cold)", () => importModule("Updater"))
const slot = (U && (await timed("Updater.channel()", () => U.channel(), c => `channel ${c && c.name}`))) || { name: "stable" }
if (U) await timed("Updater.heal()", () => U.heal(slot.name))
const app = await timed(`importModule MockTrade_${slot.name} (cold)`, () => importModule(`MockTrade_${slot.name}`))
await timed("importModule Journal (cold)", () => importModule(`Journal_${slot.name}`))

if (app && app.main) { // a refresh-style run: draws the widget, no tap, no network
  for (const fam of ["small", "large"]) {
    await timed(`app.main widget ${fam}`, () => app.main({ config: { runsInWidget: true, widgetFamily: fam }, args: {}, Script, channel: slot.name, sha: slot.sha || "", owner: !!slot.owner, updater: U, notice: "" }), w => w ? "drawn" : "no widget")
  }
}

const text = ["TapTiming " + new Date().toISOString().slice(0, 19), "iOS " + Device.systemVersion() + ", " + Device.model(), ...rows].join("\n")
console.log(text)
try { Pasteboard.copyString(text) } catch (e) { /* clipboard unavailable */ }
const a = new Alert(); a.title = "Tap timing (copied)"; a.message = rows.filter(r => / ms /.test(r)).join("\n"); a.addAction("OK")
await a.present()
Script.complete()
