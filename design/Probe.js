// Probe.js: Phase 0 probes for the stable/sandbox channel design (design/ARCHITECTURE.md, section 10).
//
// Install: paste this file into Scriptable as a script named exactly "Probe". Run it in the app.
// It only writes small files named wk-probe-* in the Scriptable folder, one Keychain entry "wk.probe",
// and makes read-only requests to the public GitHub API. It places no orders and uses no accounts.
// It is not part of the production install: it is not listed in manifest.json and is never on `main`.
//
// What it answers (U numbers match the design document):
//   U1 crypto in Scriptable       U2 SHA-256 correctness and speed   U3 import errors catchable, caching
//   U4 async main() from a widget U5 FileManager.move replace/kill   U6 Keychain synced across devices
//   U7 iCloud vs local import     U8 widget refresh timing           U9 GitHub API/raw behaviour
//   U10 (manual) Face ID on Scriptable vs widget buttons

const REPO = "ShreyJariwala/scriptable-widgets"
const PROBE_VERSION = "4"
// Self-update: Probe pulls its own latest copy from the design branch (never from main, so it can never
// reach the production phone). It fetches by commit SHA, syntax-checks, then overwrites itself.
const SELF_BRANCH = "design/channels-and-hardening", SELF_PATH = "design/Probe.js"

// ---------- SHA-256 (pure JavaScript, no dependencies) ----------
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
const ABC = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
const bigText = n => { let s = ""; const unit = "0123456789abcdef"; while (s.length < n) s += unit; return s.slice(0, n) }

// ---------- file helpers ----------
let fm = FileManager.local()
try { const c = FileManager.iCloud(); if (c.fileExists(c.joinPath(c.documentsDirectory(), "Probe.js"))) fm = c } catch (e) { /* iCloud off */ }
const dir = fm.documentsDirectory()
const P = n => fm.joinPath(dir, n)
const writeFile = (n, s) => fm.writeString(P(n), s)
const readFile = n => fm.fileExists(P(n)) ? fm.readString(P(n)) : null
const readJSON = (n, d) => { try { const raw = readFile(n); return raw === null ? d : JSON.parse(raw) } catch (e) { return d } }
const rm = n => { try { if (fm.fileExists(P(n))) fm.remove(P(n)) } catch (e) { /* ignore */ } }
const sleep = ms => new Promise(r => setTimeout(r, ms))
const OUTER_MODULE = `module.exports = { async main() { const m = importModule("wk-probe-ok"); return "outer>" + await m.main("nested") } }`
const OK_MODULE = n => `module.exports = { version: ${n}, async main(ctx) { await Promise.resolve(); return "ok-" + ctx + "-v${n}" } }`

// Returns { updated, sha, skipped, error }. Never throws. New code runs from the next launch.
async function selfUpdate(opts) {
  const o = Object.assign({ force: false, minMinutes: 0, timeout: 6 }, opts || {})
  const stateFile = "wk-probe-update.json"
  const st = readJSON(stateFile, {})
  try {
    if (!o.force && o.minMinutes && st.checkedAt && Date.now() - st.checkedAt < o.minMinutes * 60000) return { updated: false, sha: st.sha, skipped: "checked recently" }
    st.checkedAt = Date.now(); writeFile(stateFile, JSON.stringify(st)) // stamp attempts so an offline phone does not retry every refresh
    const get = async (url, headers) => {
      const r = new Request(url); r.headers = Object.assign({ "User-Agent": "scriptable-probe" }, headers || {}); r.timeoutInterval = o.timeout
      const body = await r.loadString()
      if (r.response.statusCode !== 200) throw new Error("HTTP " + r.response.statusCode)
      return body
    }
    const sha = (await get(`https://api.github.com/repos/${REPO}/commits/${SELF_BRANCH}`, { Accept: "application/vnd.github.sha" })).trim()
    if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error("unexpected answer from GitHub")
    const mine = readFile("Probe.js")
    if (mine === null) return { updated: false, sha, error: "this script must be named exactly Probe" }
    const next = await get(`https://raw.githubusercontent.com/${REPO}/${sha}/${SELF_PATH}`)
    if (!next.startsWith("// Probe.js")) throw new Error("downloaded file is not Probe.js")
    new Function("return (async () => {\n" + next + "\n})") // syntax check only; nothing runs
    st.sha = sha; st.checkedAt = Date.now()
    if (next === mine) { writeFile(stateFile, JSON.stringify(st)); return { updated: false, sha, skipped: "up to date" } }
    writeFile("Probe.js.bak", mine)
    writeFile("Probe.js", next)
    st.updatedAt = Date.now(); writeFile(stateFile, JSON.stringify(st))
    return { updated: true, sha }
  } catch (e) { return { updated: false, error: String(e && e.message || e) } }
}
const updateNote = u => u.updated ? `updated to ${u.sha.slice(0, 7)}, applies on the next run` : u.error ? "update check failed: " + u.error : "up to date (" + String(u.sha || "").slice(0, 7) + ")"

// ---------- widget mode (U2 in a widget, U4, U8, U10) ----------
async function runWidget() {
  const upd = await selfUpdate({ force: !!(args.widgetAction && args.widgetAction.id === "update"), minMinutes: 10, timeout: 5 })
  const st = readJSON("wk-probe-widget.json", { taps: 0, renders: [], lastLoad: "", lastHashMs: null, lastTapAt: null })
  if (args.widgetAction && args.widgetAction.id === "tap") { st.taps++; st.lastTapAt = Date.now() }
  let loaded = "module missing: run Probe in the app first"
  const t0 = Date.now()
  try { const m = importModule("wk-probe-ok"); loaded = await m.main("widget") } catch (e) { loaded = "ERROR: " + String(e && e.message || e) }
  const loadMs = Date.now() - t0
  let nested = "n/a"
  try { nested = await importModule("wk-probe-outer").main() } catch (e) { nested = "ERROR: " + String(e && e.message || e) }
  st.lastNested = nested
  const h0 = Date.now(); const digest = sha256(bigText(100 * 1024)); st.lastHashMs = Date.now() - h0
  st.renders.push(Date.now()); st.renders = st.renders.slice(-60)
  st.lastLoad = `${loaded} (${loadMs} ms)`
  writeFile("wk-probe-widget.json", JSON.stringify(st))
  const w = new ListWidget()
  w.refreshAfterDate = new Date(Date.now() + 60000)
  const line = (t, size, color) => { const x = w.addText(t); x.font = Font.systemFont(size || 12); if (color) x.textColor = color; x.lineLimit = 2; return x }
  line("Probe widget v" + PROBE_VERSION, 15).font = Font.boldSystemFont(15)
  line(`Renders ${st.renders.length}   Taps ${st.taps}   ${new Date().toLocaleTimeString()}`)
  line(`U4 async main(): ${st.lastLoad}`)
  line(`U2 hash 100 KB: ${st.lastHashMs} ms`)
  line(`U11 module imports module: ${nested}`)
  line(`Trigger: ${args.widgetAction ? "button tap " + args.widgetAction.id : "refresh"}`)
  line(`Update: ${updateNote(upd)}`, 11)
  if (typeof w.addButton === "function") { w.addButton("Tap test", { id: "tap" }); w.addButton("Update Probe", { id: "update" }) }
  else line("Buttons need iOS 17+", 11)
  Script.setWidget(w)
}

// ---------- in-app probes ----------
const results = []
const add = (id, status, text) => results.push({ id, status, text })
const median = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null }

async function stepGuard(name, fn) { // marks a risky step so a hard crash can be reported on the next run
  writeFile("wk-probe-progress.json", JSON.stringify({ step: name }))
  try { return await fn() } finally { rm("wk-probe-progress.json") }
}

async function probeU1() {
  const subtle = typeof crypto !== "undefined" && crypto ? typeof crypto.subtle : "n/a"
  add("U1", "INFO", `crypto: ${typeof crypto}; crypto.subtle: ${subtle}; TextEncoder: ${typeof TextEncoder}; atob: ${typeof atob}; setTimeout: ${typeof setTimeout}; Timer: ${typeof Timer}; Data.fromString: ${typeof Data !== "undefined" && typeof Data.fromString}`)
}

async function probeU2() {
  const abc = sha256("abc")
  const empty = sha256("")
  const emptyOk = empty === "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
  const t0 = Date.now(); sha256(bigText(100 * 1024)); const ms = Date.now() - t0
  const uni = "₹✓😀 café"
  writeFile("wk-probe-uni.txt", uni)
  const back = readFile("wk-probe-uni.txt"); rm("wk-probe-uni.txt")
  const uniOk = back === uni && sha256(back) === "2b4f01240ad3e3bc9bc06004cd5ee1f38819bc8962fab866aa90d75fb94bc614"
  let realOk = "not run", realMs = 0
  try {
    const r = new Request(`https://raw.githubusercontent.com/${REPO}/ac18a0a6a10fb142cb783b3cc30c0adf48a93483/MockTrade.js`); r.timeoutInterval = 10
    const t1 = Date.now(); const txt = await r.loadString(); realMs = Date.now() - t1
    realOk = sha256(txt) === "dc3a7176d895ac0225c077a77b980f8b2df5460b36a899a1e87a307f989c4a86" ? "matches the git hash" : "DIFFERS from the git hash (line endings or decoding)"
  } catch (e) { realOk = "request failed: " + e.message }
  add("U2", abc === ABC && emptyOk && uniOk && /matches/.test(realOk) ? "PASS" : "FAIL", `sha256("abc") ${abc === ABC ? "matches" : "WRONG: " + abc}; empty string ${emptyOk ? "ok" : "WRONG"}; non-ASCII file round trip ${uniOk ? "ok" : "WRONG"}; real 47 KB file downloaded from GitHub ${realOk} (${realMs} ms); 100 KB in ${ms} ms in the app`)
}

async function probeU3() {
  const rows = []
  writeFile("wk-probe-ok.js", OK_MODULE(1))
  try { const m = importModule("wk-probe-ok"); rows.push(`ok module ${await m.main("app") === "ok-app-v1" ? "loads and async main() works" : "loaded but main() returned something else"}`) } catch (e) { rows.push("ok module FAILED: " + e.message) }
  // caching: overwrite and import again in the same run
  writeFile("wk-probe-ok.js", OK_MODULE(2))
  try { const m2 = importModule("wk-probe-ok"); rows.push(`re-import after overwrite returns v${m2.version} (${m2.version === 2 ? "fresh file read" : "CACHED: a newly staged file is not seen until the next run"})`) } catch (e) { rows.push("re-import FAILED: " + e.message) }
  writeFile("wk-probe-ok.js", OK_MODULE(1))
  const risky = [["wk-probe-throws", "throws at load", 'throw new Error("boom at load")'], ["wk-probe-syntax", "syntax error", "const = ;"]]
  let crashed = false
  for (const [file, label, body] of risky) {
    writeFile(file + ".js", body)
    try {
      await stepGuard("U3 " + label, async () => { importModule(file) })
      rows.push(`${label}: NOT thrown (no error at all)`)
    } catch (e) { rows.push(`${label}: caught by try/catch -> "${String(e.message).slice(0, 60)}"`) }
    rm(file + ".js")
  }
  add("U3", rows.some(r => /NOT thrown|FAILED/.test(r)) ? "FAIL" : "PASS", rows.join(" | "))
  return crashed
}

async function probeU11() {
  writeFile("wk-probe-ok.js", OK_MODULE(1)); writeFile("wk-probe-outer.js", OUTER_MODULE)
  try { const out = await importModule("wk-probe-outer").main(); add("U11", out === "outer>ok-nested-v1" ? "PASS" : "FAIL", `a module importing another module (the app loading Journal_<channel>.js): ${out}`) }
  catch (e) { add("U11", "FAIL", "a module cannot import another module: " + String(e && e.message || e)) }
}

async function probeU5() {
  const slot = "wk-probe-slot.txt", stage = "wk-probe-stage.txt", prev = "wk-probe-slot-prev.txt"
  const body = i => `HEAD-${i}\n${bigText(200 * 1024)}\nTAIL-${i}`
  const valid = s => { const m = /^HEAD-(\d+)\n/.exec(s || ""); return !!m && (s || "").endsWith(`\nTAIL-${m[1]}`) }
  const rows = []
  writeFile(slot, body(0)); writeFile(stage, body(1))
  let aErr = null
  try { fm.move(P(stage), P(slot)) } catch (e) { aErr = e.message }
  rows.push(`A move onto an existing file: ${aErr ? "REFUSED (" + aErr.slice(0, 60) + ")" : "replaced it"}`)
  rm(stage)
  writeFile(slot, body(2))
  rows.push(`B writeString over an existing file: ${valid(readFile(slot)) && readFile(slot).startsWith("HEAD-2") ? "ok" : "BAD"}`)
  let bad = 0, err = null; const t0 = Date.now()
  rm(prev)
  for (let i = 1; i <= 40; i++) {
    writeFile(stage, body(i))
    try { rm(prev); fm.move(P(slot), P(prev)); fm.move(P(stage), P(slot)) } catch (e) { err = e.message; break }
    if (!valid(readFile(slot))) bad++
    if (!valid(readFile(prev))) bad++
  }
  rows.push(`C swap (delete prev, move slot to prev, move stage to slot) x40 in ${Date.now() - t0} ms: invalid reads ${bad}; errors ${err || "none"}`)
  add("U5", !err && !bad ? "PASS" : "FAIL", rows.join(" | ") + ". Kill test (menu) still needed for a mid-swap kill")
  rm(slot); rm(stage); rm(prev)
}

async function killTestStart() {
  const slot = "wk-probe-kill-slot.txt", stage = "wk-probe-kill-stage.txt", prev = "wk-probe-kill-prev.txt"
  const body = i => `HEAD-${i}\n${bigText(300 * 1024)}\nTAIL-${i}`
  writeFile(slot, body(0))
  writeFile("wk-probe-kill.json", JSON.stringify({ running: true }))
  const a = new Alert(); a.title = "Kill test running"; a.message = "Now swipe Scriptable away from the app switcher while this runs (it loops for about 60 seconds), then reopen Probe and choose 'Check kill test'."
  a.addAction("Start"); await a.presentAlert()
  const end = Date.now() + 60000
  for (let i = 1; Date.now() < end; i++) { writeFile(stage, body(i)); rm(prev); fm.move(P(slot), P(prev)); fm.move(P(stage), P(slot)) }
  writeFile("wk-probe-kill.json", JSON.stringify({ running: false }))
  const done = new Alert(); done.title = "Finished without a kill"; done.message = "Run again and kill the app while it loops."; done.addAction("OK"); await done.presentAlert()
}
function killTestCheck() {
  const check = n => { const s = readFile(n); if (s === null) return null; const m = /^HEAD-(\d+)\n/.exec(s); return m && s.endsWith(`\nTAIL-${m[1]}`) ? "complete v" + m[1] : "CORRUPT" }
  const slot = check("wk-probe-kill-slot.txt"), prev = check("wk-probe-kill-prev.txt")
  if (slot === null && prev === null) return { status: "INFO", text: "no kill test has been run" }
  const st = readJSON("wk-probe-kill.json", {})
  const good = slot ? slot !== "CORRUPT" : prev === "complete" || (prev || "").startsWith("complete")
  return { status: good ? "PASS" : "FAIL", text: `slot file: ${slot || "MISSING"}; previous copy: ${prev || "missing"}; the run was ${st.running ? "interrupted by a kill" : "not interrupted"}. Rule: PASS if the slot is complete, or the slot is missing and the previous copy is complete (the shell falls back to it)` }
}

async function probeU6() {
  const idFile = readJSON("wk-probe-id.json", null) || (() => { const o = { id: Math.random().toString(36).slice(2, 8) }; writeFile("wk-probe-id.json", JSON.stringify(o)); return o })()
  const mine = idFile.id
  if (Keychain.contains("wk.probe")) {
    const theirs = Keychain.get("wk.probe")
    const same = theirs === mine
    add("U6", same ? "INFO" : "PASS", same ? `Keychain entry was written by THIS device (id ${mine}); run Probe on a second device to learn whether it syncs` : `Keychain entry from ANOTHER device is visible here (theirs ${theirs}, mine ${mine}): Keychain IS shared between your devices`)
  } else {
    Keychain.set("wk.probe", mine)
    add("U6", "INFO", `wrote Keychain entry wk.probe = ${mine}. Run Probe on a second device signed in to the same Apple account; if it reports another id, Keychain syncs`)
  }
}

async function probeU7() {
  let cloudDir = null
  try { const c = FileManager.iCloud(); cloudDir = c.documentsDirectory() } catch (e) { /* none */ }
  const localDir = FileManager.local().documentsDirectory()
  if (!cloudDir || cloudDir === localDir) { add("U7", "INFO", `only one scripts folder in use (${cloudDir ? "same path" : "iCloud not available"}); nothing to compare`); return }
  const L = FileManager.local(), C = FileManager.iCloud()
  const lp = L.joinPath(localDir, "wk-probe-where.js"), cp = C.joinPath(cloudDir, "wk-probe-where.js")
  L.writeString(lp, 'module.exports = "local"'); C.writeString(cp, 'module.exports = "icloud"')
  let got
  try { got = importModule("wk-probe-where") } catch (e) { got = "ERROR " + e.message }
  try { L.remove(lp) } catch (e) { /* ignore */ }
  try { C.remove(cp) } catch (e) { /* ignore */ }
  add("U7", "INFO", `same-named module in both folders: importModule picked "${got}". This script runs from ${fm === FileManager.local() ? "the local folder" : "the iCloud folder"}`)
}

async function probeU9() {
  const rows = []
  const get = async (url, headers) => {
    const r = new Request(url); r.headers = Object.assign({ "User-Agent": "scriptable-probe" }, headers || {}); r.timeoutInterval = 8
    const t0 = Date.now()
    try { const body = await r.loadString(); return { status: r.response.statusCode, ms: Date.now() - t0, body, hdr: r.response.headers || {} } } catch (e) { return { status: 0, ms: Date.now() - t0, body: "", err: e.message, hdr: {} } }
  }
  const head = await get(`https://api.github.com/repos/${REPO}/commits/main`, { Accept: "application/vnd.github.sha" })
  const sha = (head.body || "").trim()
  const remaining = head.hdr["x-ratelimit-remaining"] || head.hdr["X-RateLimit-Remaining"] || "not shown"
  rows.push(`API head ${head.status} in ${head.ms} ms (${sha.slice(0, 7) || head.err}); rate-limit remaining ${remaining}`)
  if (/^[0-9a-f]{40}$/.test(sha)) {
    const bySha = await get(`https://raw.githubusercontent.com/${REPO}/${sha}/manifest.json`)
    const byBranch = await get(`https://raw.githubusercontent.com/${REPO}/main/manifest.json`)
    rows.push(`raw by SHA ${bySha.status} in ${bySha.ms} ms; raw by branch ${byBranch.status} in ${byBranch.ms} ms; bodies ${bySha.body === byBranch.body ? "equal" : "DIFFER (branch copy is stale or different)"}`)
  }
  const dev = await get(`https://api.github.com/repos/${REPO}/commits/dev`, { Accept: "application/vnd.github.sha" })
  rows.push(`branch "dev" ${dev.status === 200 ? "exists (" + (dev.body || "").trim().slice(0, 7) + ")" : "not found, status " + dev.status} (expected 404 or 422 until it is created)`)
  add("U9", head.status === 200 && /^[0-9a-f]{40}$/.test(sha) ? "PASS" : "FAIL", rows.join(" | ") + ". Lag after a fresh push is not testable here; tell me and I will push a test commit")
}

function widgetReport() {
  const st = readJSON("wk-probe-widget.json", null)
  if (!st) return add("U4/U8", "INFO", "no widget run yet: add a Scriptable widget (medium), choose Probe, wait a few minutes, tap 'Tap test' a few times, then rerun")
  const gaps = []
  for (let i = 1; i < st.renders.length; i++) gaps.push(Math.round((st.renders[i] - st.renders[i - 1]) / 1000))
  const refreshGaps = gaps.filter(g => g > 20)
  add("U4", st.taps > 0 && /^ok-widget/.test(st.lastLoad) ? "PASS" : st.lastLoad && /^ok-widget/.test(st.lastLoad) ? "PARTIAL" : "FAIL", `last widget load: ${st.lastLoad}; button taps seen ${st.taps}${st.taps ? "" : " (tap the button on the widget, then rerun)"}`)
  add("U11w", st.lastNested === "outer>ok-nested-v1" ? "PASS" : "FAIL", `a module importing another module inside the widget: ${st.lastNested || "not run yet (rerun the widget once after updating Probe)"}`)
  add("U2w", st.lastHashMs !== null && st.lastHashMs < 500 ? "PASS" : "INFO", `hash of 100 KB inside the widget took ${st.lastHashMs} ms`)
  add("U8", refreshGaps.length ? "INFO" : "INFO", `renders recorded ${st.renders.length}; gaps in seconds between refresh-type runs (excluding quick taps): ${refreshGaps.slice(-8).join(", ") || "none yet"}; median ${median(refreshGaps) === null ? "n/a" : median(refreshGaps) + " s"} (requested 60 s)`)
}

async function cleanup() {
  for (const f of ["wk-probe-ok.js", "wk-probe-outer.js", "wk-probe-throws.js", "wk-probe-syntax.js", "wk-probe-where.js", "wk-probe-slot.txt", "wk-probe-stage.txt", "wk-probe-kill-slot.txt", "wk-probe-kill-stage.txt", "wk-probe-kill-prev.txt", "wk-probe-slot-prev.txt", "wk-probe-uni.txt", "wk-probe-kill.json", "wk-probe-progress.json", "wk-probe-widget.json", "wk-probe-id.json", "wk-probe-results.txt", "wk-probe-update.json", "Probe.js.bak"]) rm(f)
  if (Keychain.contains("wk.probe")) Keychain.remove("wk.probe")
}

async function show(title) {
  const text = results.map(r => `${r.id} ${r.status}: ${r.text}`).join("\n\n")
  writeFile("wk-probe-results.txt", text)
  Pasteboard.copyString(text)
  const a = new Alert(); a.title = title; a.message = text + "\n\n(Copied to the clipboard: paste it into the chat.)"; a.addAction("OK"); await a.presentAlert()
}

async function runInApp() {
// A crash during the previous run leaves a progress marker behind.
const crash = readJSON("wk-probe-progress.json", null)
if (crash) { add("CRASH", "FAIL", `the last run died during "${crash.step}": Scriptable cannot recover from that step`); rm("wk-probe-progress.json"); rm("wk-probe-syntax.js"); rm("wk-probe-throws.js") }

const startUpdate = await selfUpdate({ timeout: 6 })
if (startUpdate.updated) {
  const a = new Alert(); a.title = "Probe updated"; a.message = "Now on " + startUpdate.sha.slice(0, 7) + ". Close this and run Probe again to use the new version. The Probe widget updates itself within about 10 minutes, or tap 'Update Probe' on it."
  a.addAction("OK"); await a.presentAlert(); return
}
const menu = new Alert()
menu.title = "Probe v" + PROBE_VERSION + " (phase 0)"
menu.message = "Run all probes first. Then add the Probe widget (medium), wait a few minutes, tap its button, and choose 'Widget results'."
;["Run all probes", "Widget results", "Kill test for U5", "Check kill test", "Clean up probe files", "Update Probe now"].forEach(x => menu.addAction(x))
menu.addCancelAction("Close")
const choice = await menu.presentAlert()
if (choice === 0) {
  await probeU1(); await probeU2(); await probeU3(); await probeU11(); await probeU5(); await probeU6(); await probeU7(); await probeU9()
  add("U10", "MANUAL", "Phone: Settings > Apps > Scriptable (iOS 18) or long-press the Scriptable icon > Require Face ID. Then tap 'Tap test' on the Probe widget without opening the app. Does the count go up? Tell me yes/no. Undo it afterwards if you like")
  await show("Probe results")
} else if (choice === 1) { widgetReport(); await show("Widget results") }
else if (choice === 2) await killTestStart()
else if (choice === 3) { const k = killTestCheck(); add("U5k", k.status, k.text); await show("Kill test") }
else if (choice === 5) { const u = await selfUpdate({ force: true }); const a = new Alert(); a.title = "Update Probe"; a.message = updateNote(u); a.addAction("OK"); await a.presentAlert() }
else if (choice === 4) { await cleanup(); const a = new Alert(); a.title = "Probe files removed"; a.addAction("OK"); await a.presentAlert() }
}

if (config.runsInWidget || args.widgetAction) await runWidget()
else await runInApp()
Script.complete()
