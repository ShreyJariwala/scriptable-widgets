// WidgetKit.js — shared widget library for Scriptable (iPhone + iPad).
// Save next to WidgetBuilder.js in your Scriptable folder. Use it with:
//   const WK = importModule("WidgetKit")
//   await WK.run({ template: "stats", title: "Today", items: ["Steps=8,200"] }, { config, args, Script })
//
// One layout engine draws every template for every widget family
// (small / medium / large / extraLarge for iPad / Lock Screen accessories).
// API names were checked against https://scriptable.app/docs/ (downloaded to ./docs).

const FAMILIES = [
  "small", "medium", "large", "extraLarge", "extraLargePortrait",
  "accessoryCircular", "accessoryRectangular", "accessoryInline",
]

const SIZES = {
  small:              { pad: 14, title: 12, big: 32, sub: 12, row: 12, rows: 3 },
  medium:             { pad: 16, title: 13, big: 40, sub: 13, row: 13, rows: 4 },
  large:              { pad: 18, title: 15, big: 52, sub: 15, row: 15, rows: 9 },
  extraLarge:         { pad: 22, title: 18, big: 68, sub: 18, row: 18, rows: 10 },
  extraLargePortrait: { pad: 22, title: 18, big: 68, sub: 18, row: 18, rows: 14 },
}

const THEMES = {
  auto:     { bg: { light: "#FFFFFF", dark: "#111827" }, fg: { light: "#111827", dark: "#F9FAFB" },
              muted: { light: "#6B7280", dark: "#9CA3AF" }, accent: { light: "#2563EB", dark: "#60A5FA" },
              good: "#16A34A", bad: "#DC2626" },
  midnight: { grad: ["#0F172A", "#1E293B"], fg: "#F8FAFC", muted: "#94A3B8", accent: "#38BDF8", good: "#4ADE80", bad: "#F87171" },
  sunset:   { grad: ["#7C2D12", "#BE185D"], fg: "#FFF7ED", muted: "#FDBA74", accent: "#FDE68A", good: "#BBF7D0", bad: "#FECACA" },
  forest:   { grad: ["#064E3B", "#065F46"], fg: "#ECFDF5", muted: "#6EE7B7", accent: "#FCD34D", good: "#86EFAC", bad: "#FCA5A5" },
  mono:     { grad: ["#000000", "#1C1C1E"], fg: "#FFFFFF", muted: "#8E8E93", accent: "#FFFFFF", good: "#30D158", bad: "#FF453A" },
}

const DEFAULTS = {
  template: "clock", theme: "midnight", refreshMinutes: 15,
  privacy: false, revealMinutes: 5, decimals: 2,
}

// ---------- small helpers ----------

function toColor(v, alpha = 1) {
  if (typeof v === "string") return new Color(v, alpha)
  return Color.dynamic(new Color(v.light, alpha), new Color(v.dark, alpha))
}

function pick(obj, path) {
  if (!path) return obj
  return String(path).split(".").reduce((o, k) => (o == null ? undefined : o[k]), obj)
}

function fmt(v, cfg) {
  const body = typeof v === "number"
    ? v.toLocaleString(undefined, { maximumFractionDigits: cfg.decimals ?? 2 })
    : String(v)
  return `${cfg.prefix || ""}${body}${cfg.suffix || ""}`
}

function greeting(d) {
  const h = d.getHours()
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"
}

function toRows(items) {
  return items.map(it => {
    if (typeof it === "string") {
      const i = it.indexOf("=")
      return i < 0 ? { label: it.trim() } : { label: it.slice(0, i).trim(), value: it.slice(i + 1).trim() }
    }
    const d = it.delta
    return {
      label: String(it.label ?? it.name ?? ""),
      value: it.value == null ? undefined : String(it.value) + (d == null ? "" : ` (${d > 0 ? "+" : ""}${d})`),
      tone: typeof d === "number" ? (d > 0 ? "good" : d < 0 ? "bad" : null) : null,
    }
  })
}

// ---------- network + cache (falls back to last good response when offline) ----------

const fm = () => FileManager.local()

function cachePath(key) {
  let h = 0
  for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) | 0
  return fm().joinPath(fm().documentsDirectory(), `wk-cache-${(h >>> 0).toString(16)}.json`)
}

function authHeaders(cfg) {
  // Keep tokens out of scripts: store one with Keychain.set("name", "token") and put "name" in tokenKey.
  if (cfg.tokenKey && Keychain.contains(cfg.tokenKey)) {
    return { Authorization: `Bearer ${Keychain.get(cfg.tokenKey)}` }
  }
  return undefined
}

async function fetchJSON(url, headers) {
  const p = cachePath(url)
  try {
    const r = new Request(url)
    r.timeoutInterval = 10
    if (headers) r.headers = headers
    const data = await r.loadJSON()
    fm().writeString(p, JSON.stringify(data))
    return { data, stale: false }
  } catch (e) {
    if (fm().fileExists(p)) return { data: JSON.parse(fm().readString(p)), stale: true }
    throw e
  }
}

// ---------- templates: each returns a model the layout engine draws ----------
// model = { title, big, bigDate, sub, rows, progress, stale }

const TEMPLATES = {
  clock: {
    label: "Clock & date", fields: ["title"], sensitive: false,
    async model(cfg) {
      const now = new Date()
      const df = new DateFormatter()
      df.dateFormat = "EEEE, d MMM"
      return { title: cfg.title || greeting(now), bigDate: now, sub: df.string(now) }
    },
  },
  value: {
    label: "Live value (JSON API)", fields: ["title", "url", "path", "label", "prefix", "suffix", "decimals", "tokenKey"],
    async model(cfg) {
      if (!cfg.url) throw new Error("Set a URL")
      const { data, stale } = await fetchJSON(cfg.url, authHeaders(cfg))
      const v = pick(data, cfg.path)
      if (v === undefined) throw new Error(`Nothing at path "${cfg.path || ""}"`)
      return { title: cfg.title || "Value", big: fmt(v, cfg), sub: cfg.label || "", stale }
    },
  },
  stats: {
    label: "Stats list (label = value)", fields: ["title", "items", "url", "path", "tokenKey"],
    async model(cfg) {
      let items = cfg.items || [], stale = false
      if (cfg.url) {
        const r = await fetchJSON(cfg.url, authHeaders(cfg))
        items = pick(r.data, cfg.path)
        stale = r.stale
        if (!Array.isArray(items)) throw new Error("Path must point to an array")
      }
      return { title: cfg.title || "Stats", rows: toRows(items), stale }
    },
  },
  list: {
    label: "Checklist / notes", fields: ["title", "items"],
    async model(cfg) {
      return { title: cfg.title || "List", rows: (cfg.items || []).map(s => ({ label: `• ${s}` })) }
    },
  },
  progress: {
    label: "Progress toward a goal", fields: ["title", "value", "max", "label"],
    async model(cfg) {
      const max = Number(cfg.max) || 100
      const pct = Math.max(0, Math.min(100, (Number(cfg.value) || 0) / max * 100))
      return { title: cfg.title || "Progress", big: `${Math.round(pct)}%`, sub: cfg.label || `${cfg.value || 0} of ${max}`, progress: pct }
    },
  },
}

// ---------- privacy mask (NOT authentication; Scriptable has no Face ID API) ----------
// Values show as •••• until the interactive toggle is tapped (iOS/iPadOS 17+), then re-mask by themselves.

function revealUntil(key) {
  if (!Keychain.contains(key)) return 0
  const t = Number(Keychain.get(key))
  return t > Date.now() ? t : 0
}

function handleAction(args, key, cfg) {
  const a = args && args.widgetAction
  if (!a || a.id !== "reveal") return
  if (a.isOn) Keychain.set(key, String(Date.now() + cfg.revealMinutes * 60000))
  else if (Keychain.contains(key)) Keychain.remove(key)
}

// ---------- layout engine ----------

function addText(parent, s, font, color, lines = 1) {
  const t = parent.addText(String(s))
  t.font = font
  t.textColor = color
  t.lineLimit = lines
  t.minimumScaleFactor = 0.6
  return t
}

function draw(w, m, th, family, cfg, canToggle, revealed) {
  const C = {
    fg: toColor(th.fg), muted: toColor(th.muted), accent: toColor(th.accent),
    good: toColor(th.good), bad: toColor(th.bad),
  }
  const bigText = m.big != null ? m.big : (m.bigDate ? m.bigDate.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "")

  if (family === "accessoryInline") {
    addText(w, `${m.title ? m.title + " " : ""}${bigText}`.trim(), Font.systemFont(14), C.fg)
    return
  }
  if (family === "accessoryCircular") {
    w.addAccessoryWidgetBackground = true
    const s = w.addStack()
    s.centerAlignContent()
    addText(s, bigText || m.title || "—", Font.boldSystemFont(14), C.fg)
    return
  }
  if (family === "accessoryRectangular") {
    if (m.title) addText(w, m.title, Font.semiboldSystemFont(12), C.fg)
    addText(w, bigText || (m.rows && m.rows[0] && `${m.rows[0].label} ${m.rows[0].value ?? ""}`) || "", Font.boldSystemFont(18), C.fg)
    if (m.sub) addText(w, m.sub, Font.systemFont(11), C.muted)
    return
  }

  const sz = SIZES[family] || SIZES.medium
  w.setPadding(sz.pad, sz.pad, sz.pad, sz.pad)
  if (m.title) addText(w, m.title, Font.semiboldSystemFont(sz.title), m.error ? C.bad : C.accent)

  const hasRows = m.rows && m.rows.length > 0
  const hasBig = m.big != null || m.bigDate
  if (hasBig && !hasRows) w.addSpacer(null); else w.addSpacer(4)

  if (m.bigDate) {
    const d = w.addDate(m.bigDate)
    d.applyTimeStyle()
    d.font = Font.boldRoundedSystemFont(sz.big)
    d.textColor = C.fg
    d.minimumScaleFactor = 0.6
  } else if (m.big != null) {
    addText(w, m.big, Font.boldRoundedSystemFont(sz.big), C.fg)
  }
  if (m.sub) addText(w, m.sub, Font.systemFont(sz.sub), m.error ? C.bad : C.muted, 2)

  if (m.progress != null && typeof w.addProgress === "function") {
    w.addSpacer(6)
    w.addProgress(m.progress, { style: "linear", progressColor: C.accent, trackColor: toColor(th.muted, 0.3), thickness: 6 })
  }

  if (hasRows) {
    w.addSpacer(4)
    m.rows.slice(0, sz.rows).forEach(r => {
      const s = w.addStack()
      s.centerAlignContent()
      s.setPadding(2, 0, 2, 0)
      addText(s, r.label, Font.systemFont(sz.row), C.fg)
      if (r.value !== undefined) {
        s.addSpacer(null)
        addText(s, r.value, Font.semiboldSystemFont(sz.row), r.tone ? C[r.tone] : C.fg)
      }
    })
  }

  w.addSpacer(null)
  if (m.stale) addText(w, "offline · showing cached data", Font.systemFont(10), C.muted)
  if (canToggle) {
    w.addToggle(revealed ? "Hide values" : "Show values", revealed, { id: "reveal" })
  }
}

// ---------- public API ----------

async function build(cfg, family, ctx = {}) {
  cfg = { ...DEFAULTS, ...cfg }
  const tpl = TEMPLATES[cfg.template] || TEMPLATES.clock
  const th = THEMES[cfg.theme] || THEMES.auto
  const w = new ListWidget()

  if (th.grad) {
    const g = new LinearGradient()
    g.colors = th.grad.map(h => new Color(h))
    g.locations = [0, 1]
    g.startPoint = new Point(0, 0)
    g.endPoint = new Point(1, 1)
    w.backgroundGradient = g
  } else {
    w.backgroundColor = toColor(th.bg)
  }

  const key = `wk-reveal-${cfg.id || cfg.template}`
  handleAction(ctx.args, key, cfg)
  const until = revealUntil(key)
  const masking = cfg.privacy && tpl.sensitive !== false

  let m
  try {
    m = await tpl.model(cfg)
  } catch (e) {
    m = { title: "Widget error", sub: String(e && e.message || e), error: true }
  }
  if (masking && !until && !m.error) {
    if (m.big != null) m.big = "••••"
    if (m.rows) m.rows = m.rows.map(r => (r.value === undefined ? r : { ...r, value: "••••", tone: null }))
    m.progress = null
  }

  const isAccessory = family.startsWith("accessory")
  const canToggle = masking && !isAccessory && typeof w.addToggle === "function"
  draw(w, m, th, family, cfg, canToggle, !!until)

  const next = Date.now() + cfg.refreshMinutes * 60000
  w.refreshAfterDate = new Date(until ? Math.min(next, until) : next)
  if (cfg.tapUrl) w.url = cfg.tapUrl
  return w
}

const PRESENTERS = {
  small: "presentSmall", medium: "presentMedium", large: "presentLarge",
  extraLarge: "presentExtraLarge", extraLargePortrait: "presentExtraLargePortrait",
  accessoryCircular: "presentAccessoryCircular", accessoryRectangular: "presentAccessoryRectangular",
  accessoryInline: "presentAccessoryInline",
}

async function preview(w, family) {
  const fn = PRESENTERS[family]
  if (!fn || typeof w[fn] !== "function") throw new Error(`Preview for "${family}" is not available on this device`)
  return w[fn]()
}

// The widget parameter can override the saved config: a template name ("stats"), a JSON object, or free text.
function mergeParam(cfg, param) {
  if (param == null || param === "") return cfg
  if (typeof param === "object") return { ...cfg, ...param }
  const s = String(param).trim()
  if (s[0] === "{") { try { return { ...cfg, ...JSON.parse(s) } } catch (e) { /* fall through */ } }
  if (TEMPLATES[s]) return { ...cfg, template: s }
  return { ...cfg, param: s }
}

async function run(cfg, ctx) {
  const { config, args, Script } = ctx
  cfg = mergeParam(cfg, args && args.widgetParameter)
  const family = config.widgetFamily || cfg.previewFamily || "medium"
  const w = await build(cfg, family, { args })
  if (config.runsInWidget || config.runsInAccessoryWidget) Script.setWidget(w)
  else await preview(w, family)
  Script.complete()
}

module.exports = { FAMILIES, THEMES, TEMPLATES, DEFAULTS, build, preview, run, mergeParam }
