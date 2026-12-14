// Updater.js — keeps the local Scriptable scripts in sync with the GitHub repo.
//   const result = await importModule("Updater").update()
// Never throws: if you're offline or GitHub errors, it returns { error } and your scripts keep working.
//
// How it works
//  1. Asks GitHub for the latest commit SHA of the branch (one tiny request).
//  2. Reads manifest.json at that exact commit (pinned by SHA, so no stale CDN copy and no mixed versions).
//  3. Downloads every listed file, syntax-checks all of them, and only then writes them.
//     The previous copy of each changed file is kept as "<name>.js.bak" in the same folder.

const REPO = "ShreyJariwala/scriptable-widgets"
const BRANCH = "main"
const SELF = "Updater.js"
const STATE_FILE = "wk-installed.json"
const UA = { "User-Agent": "Scriptable-WidgetKit-Updater" }

// Same folder this file lives in: the iCloud Scriptable folder if it's there, else the local one.
function folder() {
  try {
    const ic = FileManager.iCloud()
    if (ic.fileExists(ic.joinPath(ic.documentsDirectory(), SELF))) return ic
  } catch (e) { /* iCloud unavailable */ }
  return FileManager.local()
}

async function getText(url, headers) {
  const r = new Request(url)
  r.timeoutInterval = 8
  if (headers) r.headers = headers
  const body = await r.loadString()
  const code = r.response && r.response.statusCode
  if (code !== 200) throw new Error(`HTTP ${code} for ${url.replace(/^https:\/\//, "")}`)
  return body
}

// Only plain "Name.js" files in the Scriptable folder: no paths, no ".."
function validName(n) {
  return typeof n === "string" && /^[A-Za-z0-9][A-Za-z0-9 _.-]*\.js$/.test(n) && !n.includes("..")
}

// Scripts use top-level await, so parse inside an async wrapper. This only parses, it doesn't run anything.
function parses(src) {
  try { new Function(`return (async () => {\n${src}\n})`); return true } catch (e) { return false }
}

async function readIfExists(fm, path) {
  if (!fm.fileExists(path)) return null
  if (typeof fm.isFileStoredIniCloud === "function" && fm.isFileStoredIniCloud(path)) {
    await fm.downloadFileFromiCloud(path)
  }
  return fm.readString(path)
}

async function update(opts = {}) {
  const fm = folder()
  const dir = fm.documentsDirectory()
  const statePath = fm.joinPath(dir, STATE_FILE)
  let state = {}
  try { state = JSON.parse((await readIfExists(fm, statePath)) || "{}") } catch (e) { /* start fresh */ }

  try {
    const sha = (await getText(
      `https://api.github.com/repos/${REPO}/commits/${BRANCH}`,
      { ...UA, Accept: "application/vnd.github.sha" }
    )).trim()
    if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error("Unexpected answer from GitHub")

    const base = `https://raw.githubusercontent.com/${REPO}/${sha}/`
    const manifest = JSON.parse(await getText(base + "manifest.json"))
    const files = (manifest.files || []).filter(validName)
    if (files.length === 0) throw new Error("manifest.json lists no valid files")

    const missing = files.some(f => !fm.fileExists(fm.joinPath(dir, f)))
    if (!opts.force && state.sha === sha && !missing) return { updated: false, sha, changed: [] }

    // Download and validate everything first, so a bad commit can't leave you half-updated.
    const fetched = {}
    for (const f of files) {
      const src = await getText(base + encodeURIComponent(f))
      if (!parses(src)) throw new Error(`${f} failed the syntax check; nothing was changed`)
      fetched[f] = src
    }

    const changed = []
    for (const f of files) {
      const p = fm.joinPath(dir, f)
      const old = await readIfExists(fm, p)
      if (old === fetched[f]) continue
      if (old !== null) fm.writeString(p + ".bak", old)
      fm.writeString(p, fetched[f])
      changed.push(f)
    }
    fm.writeString(statePath, JSON.stringify({ sha, updatedAt: new Date().toISOString(), files }))
    return { updated: changed.length > 0, sha, changed }
  } catch (e) {
    return { updated: false, changed: [], error: String((e && e.message) || e) }
  }
}

module.exports = { update, validName, parses, REPO, BRANCH }
