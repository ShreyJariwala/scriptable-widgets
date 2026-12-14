// Updater.js (v2) — keeps the local Scriptable scripts in sync with the GitHub repo, on two channels.
//   const U = importModule("Updater")
//   await U.update()                      // update the current channel
// Never throws from update(): offline or GitHub errors come back as { error } and the scripts keep working.
//
// Channels
//   stable   the "main" branch: production. Every phone follows this one.
//   sandbox  the "dev" branch: test builds. Owner's phone only (Keychain flag "wk.owner"); everywhere else
//            every sandbox function refuses, so a phone without the flag can never read "dev".
//
// What lives where on the phone
//   Updater.js, MockTrade.js   FROZEN. Never written by an update (listed in FROZEN below); only Bootstrap writes them.
//   WidgetKit.js, ...          shared files from "files" in manifest.json; stable channel only.
//   MockTrade_stable.js        the app for each channel, from "apps" in manifest.json (one file per channel).
//   MockTrade_sandbox.js       sandbox build (owner's phone only)
//   MockTrade_stable_prev.js   last known good copy, used if an update breaks
//   wk-installed.json          bookkeeping: installed commit per channel, commits known to be bad, pending switch
//
// How an update works
//  1. Ask GitHub for the branch's head commit (one tiny request) and pin to that SHA, so there is no stale CDN
//     copy and no mixed versions.
//  2. Read manifest.json at that commit; download every file; check the SHA-256 when the manifest gives one
//     and syntax-check everything. Nothing is written until all of it passed.
//  3. Apps are staged, then swapped in: the old copy moves to "_prev", the staged copy moves into place.
//     (FileManager.move refuses to overwrite on the phone, and a kill between the two moves can leave the slot
//     missing; heal() restores it from "_prev".)

const REPO = "ShreyJariwala/scriptable-widgets"
const DEFAULT_BRANCHES = { stable: "main", sandbox: "dev" }
const SELF = "Updater.js"
const STATE_FILE = "wk-installed.json"
const FROZEN = ["Updater.js", "MockTrade.js", "Bootstrap.js"]
const ARM_MS = 60 * 1000          // how long "Confirm" is honoured after tapping Sandbox
const LEASE_MS = 12 * 3600 * 1000 // sandbox returns to stable by itself after this
const UA = { "User-Agent": "Scriptable-WidgetKit-Updater" }
const K_OWNER = "wk.owner", K_CHANNEL = "wk.channel", K_BRANCHES = "wk.branches"

// ---------- SHA-256 (Scriptable has no crypto API; this is checked against known vectors in the tests) ----------
function utf8(str) {
  const out = []
  for (let i = 0; i < str.length; i++) {
    let c = str.charCodeAt(i)
    if (c >= 0xd800 && c < 0xdc00 && i + 1 < str.length) { c = 0x10000 + ((c - 0xd800) << 10) + (str.charCodeAt(++i) - 0xdc00) }
    if (c < 0x80) out.push(c)
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63))
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63))
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63))
  }
  return out
}
const K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]
function sha256(str) {
  const bytes = utf8(str), n = bytes.length
  bytes.push(0x80)
  while (bytes.length % 64 !== 56) bytes.push(0)
  const hi = Math.floor(n / 0x20000000), lo = (n << 3) >>> 0
  bytes.push((hi >>> 24) & 255, (hi >>> 16) & 255, (hi >>> 8) & 255, hi & 255, (lo >>> 24) & 255, (lo >>> 16) & 255, (lo >>> 8) & 255, lo & 255)
  const h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]
  const w = new Array(64)
  for (let i = 0; i < bytes.length; i += 64) {
    for (let t = 0; t < 16; t++) w[t] = (bytes[i + 4 * t] << 24) | (bytes[i + 4 * t + 1] << 16) | (bytes[i + 4 * t + 2] << 8) | bytes[i + 4 * t + 3]
    for (let t = 16; t < 64; t++) {
      const a = w[t - 15], b = w[t - 2]
      const s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3)
      const s1 = ((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10)
      w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0
    }
    let [a, b, c, d, e, f, g, hh] = h
    for (let t = 0; t < 64; t++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))
      const ch = (e & f) ^ (~e & g)
      const t1 = (hh + S1 + ch + K[t] + w[t]) | 0
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))
      const maj = (a & b) ^ (a & c) ^ (b & c)
      const t2 = (S0 + maj) | 0
      hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0
    }
    h[0] = (h[0] + a) | 0; h[1] = (h[1] + b) | 0; h[2] = (h[2] + c) | 0; h[3] = (h[3] + d) | 0
    h[4] = (h[4] + e) | 0; h[5] = (h[5] + f) | 0; h[6] = (h[6] + g) | 0; h[7] = (h[7] + hh) | 0
  }
  return h.map(x => (x >>> 0).toString(16).padStart(8, "0")).join("")
}

// ---------- small helpers ----------

const kget = k => { try { return Keychain.contains(k) ? Keychain.get(k) : null } catch (e) { return null } }
const kset = (k, v) => { try { Keychain.set(k, v) } catch (e) { /* ignore */ } }
const kdel = k => { try { if (Keychain.contains(k)) Keychain.remove(k) } catch (e) { /* ignore */ } }
const isOwner = () => !!kget(K_OWNER)
const now = () => Date.now()

// Same folder this file lives in: the iCloud Scriptable folder if it's there, else the local one.
function folder() {
  try {
    const ic = FileManager.iCloud()
    if (ic.fileExists(ic.joinPath(ic.documentsDirectory(), SELF))) return ic
  } catch (e) { /* iCloud unavailable */ }
  return FileManager.local()
}
function env() { const fm = folder(), dir = fm.documentsDirectory(); return { fm, dir, at: n => fm.joinPath(dir, n) } }

async function getText(url, headers, timeout = 8) {
  const r = new Request(url)
  r.timeoutInterval = timeout
  if (headers) r.headers = headers
  const body = await r.loadString()
  const code = r.response && r.response.statusCode
  if (code !== 200) throw new Error(code === 422 || code === 404 ? `branch or file not found (HTTP ${code})` : `HTTP ${code} for ${url.replace(/^https:\/\//, "")}`)
  return body
}

// Only plain "Name.js" files in the Scriptable folder: no paths, no ".."
function validName(n) {
  return typeof n === "string" && /^[A-Za-z0-9][A-Za-z0-9 _.-]*\.js$/.test(n) && !n.includes("..")
}
const validBase = b => typeof b === "string" && /^[A-Za-z][A-Za-z0-9]*$/.test(b)

// Scripts use top-level await, so parse inside an async wrapper. This only parses, it doesn't run anything.
function parses(src) {
  try { new Function(`return (async () => {\n${src}\n})`); return true } catch (e) { return false }
}

async function readIfExists(e, name) {
  const p = e.at(name)
  if (!e.fm.fileExists(p)) return null
  // Every file in the iCloud folder counts as "stored in iCloud", so only wait for a download when it is really missing
  // locally. Waiting every time made each widget tap slower (v1 did this on every tap).
  const f = e.fm
  if (typeof f.isFileStoredIniCloud === "function" && f.isFileStoredIniCloud(p) && !(typeof f.isFileDownloaded === "function" && f.isFileDownloaded(p))) await f.downloadFileFromiCloud(p)
  return e.fm.readString(p)
}
const exists = (e, name) => e.fm.fileExists(e.at(name))
const remove = (e, name) => { try { if (exists(e, name)) e.fm.remove(e.at(name)) } catch (x) { /* ignore */ } }

// ---------- state ----------

async function loadState(e) {
  let st = {}
  try { st = JSON.parse((await readIfExists(e, STATE_FILE)) || "{}") } catch (x) { /* start fresh */ }
  if (!st || typeof st !== "object") st = {}
  // The first version of this file was flat ({ sha, ... }); that was the stable channel.
  if (!st.stable || typeof st.stable !== "object") st.stable = st.sha ? { sha: st.sha, updatedAt: st.updatedAt, checkedAt: st.checkedAt } : {}
  if (!st.sandbox || typeof st.sandbox !== "object") st.sandbox = {}
  if (!Array.isArray(st.bad)) st.bad = []
  if (!Array.isArray(st.apps) || !st.apps.every(validBase)) st.apps = ["MockTrade"]
  return st
}
function saveState(e, st) {
  st.sha = st.stable.sha || "" // older readers look at the flat field
  e.fm.writeString(e.at(STATE_FILE), JSON.stringify(st))
}
const slotName = (base, channel) => `${base}_${channel}.js`
const prevName = (base, channel) => `${base}_${channel}_prev.js`

// ---------- manifest ----------
// { "files": ["WidgetKit.js", ...] | { "WidgetKit.js": "<sha256>" },
//   "apps": { "MockTrade": "MockTrade_app.js" | { "file": "MockTrade_app.js", "sha256": "..." } } }
function plan(manifest, channel) {
  const out = []
  const add = (dest, repo, hash, app) => {
    if (!validName(dest) || !validName(repo) || FROZEN.includes(dest)) return
    if (hash != null && !/^[0-9a-f]{64}$/.test(hash)) throw new Error(`manifest has a malformed hash for ${repo}`)
    out.push({ dest, repo, hash: hash || null, app })
  }
  const files = manifest && manifest.files
  if (channel === "stable") { // shared libraries do not change with the channel
    if (Array.isArray(files)) files.forEach(n => add(n, n, null, false))
    else if (files && typeof files === "object") Object.keys(files).forEach(n => add(n, n, files[n], false))
  }
  const apps = manifest && manifest.apps
  if (apps && typeof apps === "object") {
    for (const base of Object.keys(apps)) {
      if (!validBase(base)) continue
      const v = apps[base]
      add(slotName(base, channel), typeof v === "string" ? v : v && v.file, v && typeof v === "object" ? v.sha256 : null, true)
    }
  }
  return out
}

// ---------- branches ----------

function branchFor(channel) {
  if (channel !== "stable" && channel !== "sandbox") throw new Error("Unknown channel")
  if (channel === "sandbox" && !isOwner()) throw new Error("Sandbox is not available on this device")
  let b = DEFAULT_BRANCHES[channel]
  if (isOwner()) { // the owner's phone may point a channel at another branch (used for testing before a release)
    try {
      const o = JSON.parse(kget(K_BRANCHES) || "{}")
      if (typeof o[channel] === "string" && /^[A-Za-z0-9._\/-]+$/.test(o[channel]) && !o[channel].includes("..")) b = o[channel]
    } catch (x) { /* use the default */ }
  }
  return b
}
async function headSha(channel, timeout) {
  const sha = (await getText(`https://api.github.com/repos/${REPO}/commits/${branchFor(channel)}`, { ...UA, Accept: "application/vnd.github.sha" }, timeout)).trim()
  if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error("Unexpected answer from GitHub")
  return sha
}

// ---------- channel ----------

// Which channel this device is on. Reading it also ends an expired sandbox lease. Never throws.
async function channel() {
  const e = env()
  const owner = isOwner()
  let name = "stable", leaseEnds = 0, expired = false
  const raw = kget(K_CHANNEL)
  if (raw) {
    try {
      const c = JSON.parse(raw)
      if (owner && c && c.name === "sandbox" && now() < c.leaseEnds) { name = "sandbox"; leaseEnds = c.leaseEnds }
      else { expired = owner && c && c.name === "sandbox"; kdel(K_CHANNEL) }
    } catch (x) { kdel(K_CHANNEL) }
  }
  const st = await loadState(e)
  const base = st.apps[0]
  return { name, owner, leaseEnds, expired, sha: String(st[name].sha || "").slice(0, 7), fullSha: String(st[name].sha || ""), hasPrev: exists(e, prevName(base, name)) }
}

// Owner only. Step 1 of the switch: look up the dev head and remember it for ARM_MS. Nothing is installed yet.
async function armSandbox(opts = {}) {
  try {
    if (!isOwner()) return { error: "Sandbox is not available on this device" }
    const sha = await headSha("sandbox", opts.timeout || 8)
    const e = env(), st = await loadState(e)
    st.arm = { sha, at: now() }
    saveState(e, st)
    return { ok: true, sha }
  } catch (x) { return { error: String((x && x.message) || x) } }
}
// The pending switch, or null once it is older than ARM_MS.
async function armed() {
  try {
    const e = env(), st = await loadState(e)
    if (!st.arm) return null
    const left = ARM_MS - (now() - st.arm.at)
    if (left <= 0 || !isOwner()) { delete st.arm; saveState(e, st); return null }
    return { sha: st.arm.sha, secondsLeft: Math.ceil(left / 1000) }
  } catch (x) { return null }
}
async function cancelArm() {
  try { const e = env(), st = await loadState(e); if (st.arm) { delete st.arm; saveState(e, st) } } catch (x) { /* ignore */ }
  return { ok: true }
}
// Step 2: install exactly the commit that was shown, then flip the channel with a lease.
async function confirmSandbox(opts = {}) {
  try {
    if (!isOwner()) return { error: "Sandbox is not available on this device" }
    const a = await armed()
    if (!a) return { error: "That confirmation expired. Tap Sandbox again." }
    const r = await update({ channel: "sandbox", sha: a.sha, force: true, timeout: opts.timeout || 10 })
    if (r.error) return { error: r.error }
    if (r.bad) return { error: "That commit failed on this phone before. Push a fix first." }
    kset(K_CHANNEL, JSON.stringify({ name: "sandbox", leaseEnds: now() + LEASE_MS, since: now() }))
    await cancelArm()
    return { ok: true, sha: a.sha }
  } catch (x) { return { error: String((x && x.message) || x) } }
}
async function backToStable() {
  kdel(K_CHANNEL)
  await cancelArm()
  return { ok: true }
}

// ---------- known-bad commits and the previous copy ----------

async function markBad(ch, sha) {
  try {
    if (!sha) return
    const e = env(), st = await loadState(e)
    const key = `${ch}:${sha}`
    if (!st.bad.includes(key)) st.bad.push(key)
    st.bad = st.bad.slice(-20)
    saveState(e, st)
  } catch (x) { /* ignore */ }
}
// A kill between the two moves of a swap leaves no app file; put the previous copy back.
async function heal(ch) {
  try {
    const e = env(), st = await loadState(e)
    let healed = false
    for (const base of st.apps) {
      if (!exists(e, slotName(base, ch)) && exists(e, prevName(base, ch))) { e.fm.writeString(e.at(slotName(base, ch)), await readIfExists(e, prevName(base, ch))); healed = true }
    }
    return { healed }
  } catch (x) { return { healed: false, error: String((x && x.message) || x) } }
}
// Go back to the last known good copy and refuse the commit that was replaced.
async function usePrevious(ch) {
  try {
    const e = env(), st = await loadState(e)
    const missing = st.apps.filter(b => !exists(e, prevName(b, ch)))
    if (missing.length === st.apps.length) return { error: "No previous version is stored" }
    for (const base of st.apps) {
      if (!exists(e, prevName(base, ch))) continue
      remove(e, slotName(base, ch))
      e.fm.move(e.at(prevName(base, ch)), e.at(slotName(base, ch)))
    }
    const bad = st[ch].sha
    if (bad && !st.bad.includes(`${ch}:${bad}`)) st.bad.push(`${ch}:${bad}`)
    st.bad = st.bad.slice(-20)
    st[ch].sha = st[ch].prevSha || ""
    st[ch].prevSha = ""
    saveState(e, st)
    return { ok: true }
  } catch (x) { return { error: String((x && x.message) || x) } }
}

// ---------- the update itself ----------

async function update(opts = {}) {
  const e = env()
  let ch = opts.channel
  if (!ch) ch = (await channel()).name
  const st = await loadState(e)
  const mine = st[ch] || (st[ch] = {})

  // Background callers (widgets) pass minHours so they don't hit the network on every refresh.
  const age = mine.checkedAt ? now() - Date.parse(mine.checkedAt) : Infinity
  if (!opts.force && opts.minHours && age < opts.minHours * 3600000) return { updated: false, changed: [], skipped: true, channel: ch }
  const timeout = opts.timeout || 8
  const staged = []
  try {
    branchFor(ch) // throws for a sandbox request on a phone without the owner flag
    // Record the attempt up front so an offline device doesn't retry (and wait on timeouts) at every refresh.
    mine.checkedAt = new Date().toISOString()
    saveState(e, st)

    const sha = opts.sha || await headSha(ch, timeout)
    if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error("Unexpected commit id")
    if (st.bad.includes(`${ch}:${sha}`)) return { updated: false, sha, changed: [], skipped: true, bad: true, channel: ch }

    const base = `https://raw.githubusercontent.com/${REPO}/${sha}/`
    const manifest = JSON.parse(await getText(base + "manifest.json", undefined, timeout))
    const items = plan(manifest, ch)
    if (items.length === 0) throw new Error("manifest.json lists nothing to install")

    const missing = items.some(i => !exists(e, i.dest))
    if (!opts.force && mine.sha === sha && !missing) return { updated: false, sha, changed: [], channel: ch }

    // Download and validate everything first, so a bad commit can't leave you half-updated.
    const fetched = {}
    for (const i of items) {
      const src = await getText(base + i.repo.split("/").map(encodeURIComponent).join("/"), undefined, timeout)
      if (i.hash && sha256(src) !== i.hash) throw new Error(`${i.repo} does not match the hash in manifest.json; nothing was changed`)
      if (!parses(src)) throw new Error(`${i.repo} failed the syntax check; nothing was changed`)
      if (i.app && !/module\.exports|exports\.main/.test(src)) throw new Error(`${i.repo} is not an app module; nothing was changed`)
      fetched[i.dest] = src
    }

    const changed = []
    let appReplaced = false
    for (const i of items) {
      const old = await readIfExists(e, i.dest)
      if (old === fetched[i.dest]) continue
      if (i.app) {
        const stage = i.dest.replace(/\.js$/, ".stage.js")
        remove(e, stage); staged.push(stage)
        e.fm.writeString(e.at(stage), fetched[i.dest])
        if (old !== null) {
          const prev = prevName(i.dest.replace(/_[a-z]+\.js$/, ""), ch)
          remove(e, prev)
          e.fm.move(e.at(i.dest), e.at(prev))
          appReplaced = true
        }
        e.fm.move(e.at(stage), e.at(i.dest))
      } else {
        if (old !== null) e.fm.writeString(e.at(i.dest + ".bak"), old)
        e.fm.writeString(e.at(i.dest), fetched[i.dest])
      }
      changed.push(i.dest)
    }
    const apps = Object.keys((manifest && manifest.apps) || {}).filter(validBase)
    if (apps.length) st.apps = apps
    st[ch] = { sha, prevSha: appReplaced ? mine.sha || "" : mine.prevSha || "", updatedAt: new Date().toISOString(), checkedAt: new Date().toISOString(), files: items.map(i => i.dest) }
    saveState(e, st)
    return { updated: changed.length > 0, sha, changed, channel: ch }
  } catch (x) {
    staged.forEach(n => remove(e, n))
    await heal(ch) // a failure between the two moves of a swap must not leave the app missing
    return { updated: false, changed: [], channel: ch, error: String((x && x.message) || x) }
  }
}

module.exports = { update, channel, armSandbox, armed, cancelArm, confirmSandbox, backToStable, markBad, usePrevious, heal, validName, parses, sha256, REPO, FROZEN, VERSION: 2 }
