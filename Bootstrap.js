// Bootstrap.js — one-time install (or repair) on an iPhone/iPad.
// Create a new Scriptable script named "Bootstrap", paste this whole file, run it once.
// It installs the two frozen files (Updater.js and the MockTrade.js launcher), then Updater.js pulls everything
// else listed in manifest.json. Run it again any time to repair, or to take a new Updater/launcher.
//
// Owner's phone only: set OWNER = true before running. That turns on the sandbox controls and, on each run, asks
// which branch of this repo the Sandbox should follow (it lists every branch on GitHub). Everyone else leaves
// OWNER = false: no question is asked and the phone follows main only.

const REPO = "ShreyJariwala/scriptable-widgets"
const BRANCH = "main"          // production
const SANDBOX_BRANCH = "dev"   // default Sandbox branch (only used when OWNER is true); the picker below can change it
const OWNER = false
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

// Owner only: list the repo's branches and let the owner choose which one the Sandbox follows.
// Cancelling, a network error or a repo with no other branch keeps the current choice. Production stays on BRANCH.
const validBranch = n => typeof n === "string" && /^[A-Za-z0-9._\/-]+$/.test(n) && !n.includes("..")
async function pickSandboxBranch(current) {
  let names
  try {
    const list = JSON.parse(await get(`https://api.github.com/repos/${REPO}/branches?per_page=100`,
      { "User-Agent": "Scriptable-WidgetKit-Bootstrap", Accept: "application/vnd.github+json" }))
    names = list.map(b => b.name)
  } catch (e) { return { branch: current, note: `Couldn't list branches (${(e && e.message) || e}); the Sandbox keeps following ${current}.` } }
  const options = names.filter(n => n !== BRANCH && validBranch(n))
  if (options.length === 0) return { branch: current, note: `No other branch exists on GitHub; the Sandbox keeps following ${current}.` }
  options.sort((x, y) => (y === current) - (x === current) || (y === "dev") - (x === "dev") || x.localeCompare(y))
  const s = new Alert()
  s.title = "Sandbox branch"
  s.message = `Pick the branch the Sandbox follows (${options.length} on GitHub). Production stays on ${BRANCH}.`
  options.forEach(n => s.addAction((n === current ? "✓ " : "") + n))
  s.addCancelAction(`Keep ${current}`)
  const i = await s.presentSheet()
  return i >= 0 && i < options.length ? { branch: options[i] } : { branch: current }
}

const a = new Alert()
let sandbox = SANDBOX_BRANCH, pickNote = ""
try {
  if (!OWNER && (BRANCH !== "main" || SANDBOX_BRANCH !== "dev")) throw new Error("Only the owner's copy of Bootstrap may use other branches. Set OWNER = true, or restore the defaults.")
  const sha = (await get(`https://api.github.com/repos/${REPO}/commits/${BRANCH}`,
    { "User-Agent": "Scriptable-WidgetKit-Bootstrap", Accept: "application/vnd.github.sha" })).trim()
  if (OWNER) { // start from what this phone already follows, so re-running Bootstrap never loses the choice
    try { const o = JSON.parse(Keychain.contains("wk.branches") ? Keychain.get("wk.branches") : "{}"); if (validBranch(o.sandbox)) sandbox = o.sandbox } catch (e) { /* use the default */ }
    const pick = await pickSandboxBranch(sandbox); sandbox = pick.branch; pickNote = pick.note || ""
  }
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
    if (BRANCH !== "main" || sandbox !== "dev") Keychain.set("wk.branches", JSON.stringify({ stable: BRANCH, sandbox }))
    else reset("wk.branches")
  } else { reset("wk.owner"); reset("wk.branches") }
  const res = await importModule("Updater").update({ force: true, channel: "stable" })
  if (res.error) throw new Error(res.error)
  a.title = "Installed"
  a.message = `Launcher and updater installed (${sha.slice(0, 7)}${OWNER ? ", owner mode" : ""}).\n${OWNER ? `Sandbox follows: ${sandbox}.\n${pickNote ? pickNote + "\n" : ""}` : ""}Downloaded: ${res.changed.join(", ") || "nothing new"}.\nAdd a MockTrade widget, or run WidgetBuilder to start.`
} catch (e) {
  a.title = "Install failed"
  a.message = String((e && e.message) || e)
}
a.addAction("OK")
await a.present()
Script.complete()
