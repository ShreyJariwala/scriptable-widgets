// Bootstrap-owner-test.js — Bootstrap for testing the sandbox switch on the OWNER's phone only, before anything is released.
// It follows two test branches instead of main and dev, so mama's phone and the production branch are not involved.
// To go back to normal, run the real Bootstrap.js from main (it resets all of this).
//
// Bootstrap.js — one-time install (or repair) on an iPhone/iPad.
// Create a new Scriptable script named "Bootstrap", paste this whole file, run it once.
// It installs the two frozen files (Updater.js and the MockTrade.js launcher), then Updater.js pulls everything
// else listed in manifest.json. Run it again any time to repair, or to take a new Updater/launcher.
//
// Owner's phone only: set OWNER = true before running. That turns on the sandbox controls. Everyone else leaves it false.

const REPO = "ShreyJariwala/scriptable-widgets"
const BRANCH = "design/channels-and-hardening" // TEST ONLY: stands in for production until this is released
const SANDBOX_BRANCH = "design/sandbox-demo"   // TEST ONLY: stands in for dev
const OWNER = true
const FROZEN = ["Updater.js", "MockTrade.js"]

async function get(url, headers) {
  const r = new Request(url)
  r.timeoutInterval = 10
  if (headers) r.headers = headers
  const body = await r.loadString()
  if (r.response.statusCode !== 200) throw new Error(`HTTP ${r.response.statusCode} for ${url}`)
  return body
}
const parses = src => { try { new Function(`return (async () => {\n${src}\n})`); return true } catch (e) { return false } }

// Install next to this script: iCloud Scriptable folder if we're in it, else local.
let fm = FileManager.local()
try {
  const ic = FileManager.iCloud()
  if (ic.fileExists(ic.joinPath(ic.documentsDirectory(), Script.name() + ".js"))) fm = ic
} catch (e) { /* iCloud unavailable */ }

const a = new Alert()
try {
  if (!OWNER && (BRANCH !== "main" || SANDBOX_BRANCH !== "dev")) throw new Error("Only the owner's copy of Bootstrap may use other branches. Set OWNER = true, or restore the defaults.")
  const sha = (await get(`https://api.github.com/repos/${REPO}/commits/${BRANCH}`,
    { "User-Agent": "Scriptable-WidgetKit-Bootstrap", Accept: "application/vnd.github.sha" })).trim()
  const files = {}
  for (const f of FROZEN) {
    files[f] = await get(`https://raw.githubusercontent.com/${REPO}/${sha}/${f}`)
    if (!parses(files[f])) throw new Error(`${f} failed the syntax check; nothing was changed`)
  }
  const dir = fm.documentsDirectory()
  for (const f of FROZEN) {
    const p = fm.joinPath(dir, f)
    if (fm.fileExists(p)) { const old = fm.readString(p); if (old !== files[f]) fm.writeString(p + ".bak", old) }
    fm.writeString(p, files[f])
  }
  // Settings for this phone. Without the owner flag the Updater refuses the sandbox branch altogether.
  const reset = k => { if (Keychain.contains(k)) Keychain.remove(k) }
  reset("wk.channel")
  if (OWNER) {
    Keychain.set("wk.owner", "1")
    if (BRANCH !== "main" || SANDBOX_BRANCH !== "dev") Keychain.set("wk.branches", JSON.stringify({ stable: BRANCH, sandbox: SANDBOX_BRANCH }))
    else reset("wk.branches")
  } else { reset("wk.owner"); reset("wk.branches") }
  const res = await importModule("Updater").update({ force: true, channel: "stable" })
  if (res.error) throw new Error(res.error)
  a.title = "Installed"
  a.message = `Launcher and updater installed (${sha.slice(0, 7)}${OWNER ? ", owner mode" : ""}).\nDownloaded: ${res.changed.join(", ") || "nothing new"}.\nAdd a MockTrade widget, or run WidgetBuilder to start.`
} catch (e) {
  a.title = "Install failed"
  a.message = String((e && e.message) || e)
}
a.addAction("OK")
await a.present()
Script.complete()
