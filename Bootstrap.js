// Bootstrap.js — one-time install on a new iPhone/iPad.
// Create a new Scriptable script named "Bootstrap", paste this whole file, run it once.
// It downloads Updater.js, then Updater.js pulls everything else listed in manifest.json.

const REPO = "ShreyJariwala/scriptable-widgets"
const BRANCH = "main"

async function get(url, headers) {
  const r = new Request(url)
  r.timeoutInterval = 10
  if (headers) r.headers = headers
  const body = await r.loadString()
  if (r.response.statusCode !== 200) throw new Error(`HTTP ${r.response.statusCode} for ${url}`)
  return body
}

// Install next to this script: iCloud Scriptable folder if we're in it, else local.
let fm = FileManager.local()
try {
  const ic = FileManager.iCloud()
  if (ic.fileExists(ic.joinPath(ic.documentsDirectory(), Script.name() + ".js"))) fm = ic
} catch (e) { /* iCloud unavailable */ }

const a = new Alert()
try {
  const sha = (await get(`https://api.github.com/repos/${REPO}/commits/${BRANCH}`,
    { "User-Agent": "Scriptable-WidgetKit-Bootstrap", Accept: "application/vnd.github.sha" })).trim()
  const updater = await get(`https://raw.githubusercontent.com/${REPO}/${sha}/Updater.js`)
  fm.writeString(fm.joinPath(fm.documentsDirectory(), "Updater.js"), updater)
  const res = await importModule("Updater").update({ force: true })
  if (res.error) throw new Error(res.error)
  a.title = "Installed"
  a.message = `Downloaded: ${res.changed.join(", ") || "nothing new"}.\nRun WidgetBuilder to start.`
} catch (e) {
  a.title = "Install failed"
  a.message = String((e && e.message) || e)
}
a.addAction("OK")
await a.present()
Script.complete()
