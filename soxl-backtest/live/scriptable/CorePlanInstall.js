// CorePlanInstall: one-time installer (and updater) for CorePlan on iPhone.
// In Scriptable: new script, paste this whole file, run it. It downloads CorePlan.js from this repo, checks that it
// is valid, and saves it next to this script. Run it again any time you want the newest version; your settings and
// history (coreplan-*.json) are never touched. It does not auto-update: nothing changes unless you run it.
//
// REF is the branch or tag to install from. Use "main" once the work is merged.

const REPO = "ShreyJariwala/scriptable-widgets"
const REF = "main"
const PATH = "soxl-backtest/live/dist/CorePlan.js"

async function get(url, headers) {
  const r = new Request(url)
  r.timeoutInterval = 15
  if (headers) r.headers = headers
  const body = await r.loadString()
  if (r.response.statusCode !== 200) throw new Error(`HTTP ${r.response.statusCode} for ${url}`)
  return body
}
const parses = src => { try { new Function(`return (async () => {\n${src}\n})`); return true } catch (e) { return false } }

let fm = FileManager.local()
try {
  const ic = FileManager.iCloud()
  if (ic.fileExists(ic.joinPath(ic.documentsDirectory(), Script.name() + ".js"))) fm = ic
} catch (e) { /* iCloud unavailable */ }

const a = new Alert()
try {
  const sha = (await get(`https://api.github.com/repos/${REPO}/commits/${encodeURIComponent(REF)}`, { "User-Agent": "Scriptable-CorePlan-Install", Accept: "application/vnd.github.sha" })).trim()
  if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error("Unexpected answer from GitHub")
  const src = await get(`https://raw.githubusercontent.com/${REPO}/${sha}/${PATH}`)
  if (!parses(src)) throw new Error("The downloaded file failed the syntax check; nothing was changed")
  if (!src.includes("CorePlan") || !src.includes("const CoreLive")) throw new Error("The downloaded file is not CorePlan; nothing was changed")
  const dest = fm.joinPath(fm.documentsDirectory(), "CorePlan.js")
  if (fm.fileExists(dest)) { const old = fm.readString(dest); if (old !== src) fm.writeString(dest + ".bak", old) }
  fm.writeString(dest, src)
  a.title = "CorePlan installed"
  a.message = `Version from ${REF} (${sha.slice(0, 7)}).\nOpen the script "CorePlan" in Scriptable to set it up, then add a Scriptable widget and choose CorePlan.`
} catch (e) {
  a.title = "Install failed"
  a.message = String((e && e.message) || e)
}
a.addAction("OK")
await a.presentAlert()
Script.complete()
