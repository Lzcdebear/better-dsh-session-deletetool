/**
 * better-dsh-session-deletetool — the redaction engine.
 *
 * One pass, not a chain of replacements. Every enabled rule reports raw spans,
 * the engine resolves overlaps once (higher priority wins, then the longer
 * span), then rewrites **from the end backwards** so an earlier replacement can
 * never move a later span's indices. That is what makes "paths, phones, keys and
 * a user's banned words" one coherent pass instead of five passes that mask each
 * other's output.
 *
 * Placeholders are stable for the life of one redactor: the same value under the
 * same category always becomes the same `<PATH_1>` / `<PHONE_2>` marker, so a
 * transcript remains readable ("this was the same path as above"). The map is
 * held in memory only and dies with the redactor; it is never written to disk, a
 * log line or a report.
 *
 * A **second scan** runs the same rules over the masked output. A hit there is
 * reported as `residual` rather than printed: the engine cannot promise
 * completeness, and the UI has to say so.
 *
 * Structured values are walked as values, not as serialized text, so a JSON
 * export keeps its shape. A field whose *name* is credential-like (`apiKey`,
 * `authorization`, `password`, `token`, …) is masked wholesale even when its
 * value matches no pattern, because a schema is a stronger signal than entropy.
 */
import {
  PLACEHOLDER_NAMES,
  REDACTION_CATEGORIES,
  REDACTION_RULES,
  __rules,
  normalizeText,
} from './redact-rules.js'

/** Fields whose value is a credential by name alone. */
const SENSITIVE_KEYS = /^(?:api[_-]?key|apikey|access[_-]?token|auth[_-]?token|refresh[_-]?token|authorization|password|passwd|pwd|secret|token|client[_-]?secret|private[_-]?key|credential|credentials)$/iu

/** A string longer than this skips the expensive entropy scan. */
const ENTROPY_TEXT_LIMIT = 200_000

/** The default category switches: every category on. */
export function defaultCategorySwitches() {
  const switches = {}
  for (const category of REDACTION_CATEGORIES) switches[category.id] = category.defaultEnabled !== false
  return switches
}

/**
 * Compile the banned-word lists into matchers.
 *
 * Text words match case-insensitively and after NFKC normalization, so `ａｂｃ`
 * and `ABC` hit the same entry. Regular expressions are compiled once and reused.
 * @param {{ text?: string[], regex?: string[] }} lists - the word lists.
 * @returns {{ text: string[], regex: RegExp[], notes: string[] }} the matchers.
 */
export function compileBannedWords(lists = {}) {
  const notes = []
  const text = []
  for (const word of Array.isArray(lists.text) ? lists.text : []) {
    const normalized = normalizeText(String(word)).toLocaleLowerCase().trim()
    if (normalized !== '') text.push(normalized)
  }
  const regex = []
  for (const source of Array.isArray(lists.regex) ? lists.regex : []) {
    const raw = String(source).trim()
    if (raw === '') continue
    try {
      regex.push(new RegExp(raw, 'giu'))
    } catch (error) {
      notes.push(`违禁词正则“${raw}”不是合法正则，已跳过：${error instanceof Error ? error.message : String(error)}`)
    }
  }
  return { text, regex, notes }
}

/** Collect banned-word spans, normalized and case-insensitive. */
function bannedSpans(source, matchers) {
  const spans = []
  const plain = source.toLocaleLowerCase()
  const normalized = normalizeText(source).toLocaleLowerCase()
  const haystack = normalized.length === plain.length ? normalized : plain
  for (const word of matchers.text) {
    let index = haystack.indexOf(word)
    while (index >= 0) {
      spans.push({ start: index, end: index + word.length, category: 'banned', priority: 80 })
      index = haystack.indexOf(word, index + 1)
    }
  }
  for (const regex of matchers.regex) {
    const pattern = new RegExp(regex.source, regex.flags.includes('g') ? regex.flags : `${regex.flags}g`)
    for (const match of source.matchAll(pattern)) {
      if (match[0] === '' || match.index === undefined) continue
      spans.push({ start: match.index, end: match.index + match[0].length, category: 'banned', priority: 80 })
    }
  }
  return spans
}

/** Resolve overlaps: higher priority first, then the longer span, then earlier. */
function resolveSpans(spans) {
  const sorted = [...spans].sort((left, right) => (
    right.priority - left.priority
    || (right.end - right.start) - (left.end - left.start)
    || left.start - right.start
  ))
  const chosen = []
  for (const span of sorted) {
    if (span.end <= span.start) continue
    if (chosen.some((existing) => span.start < existing.end && existing.start < span.end)) continue
    chosen.push(span)
  }
  return chosen.sort((left, right) => right.start - left.start)
}

/**
 * Build one redactor for one export.
 *
 * A redactor owns its placeholder counters, so every format rendered through the
 * same instance agrees about the markers. Create one per export operation and
 * discard it afterwards.
 * @param {object} [options] - switches and word lists.
 * @param {boolean} [options.enabled] - whether redaction runs at all.
 * @param {object} [options.categories] - category id → boolean.
 * @param {'user'|'all'} [options.pathMode] - path masking depth.
 * @param {{ text?: string[], regex?: string[] }} [options.bannedWords] - compiled lists.
 * @param {object[]} [options.customRules] - legacy regex rules.
 * @returns {object} the redactor.
 */
export function createRedactor(options = {}) {
  const enabled = options.enabled !== false
  const categories = { ...defaultCategorySwitches(), ...(options.categories ?? {}) }
  const pathMode = options.pathMode === 'user' ? 'user' : 'all'
  const banned = compileBannedWords(options.bannedWords ?? {})
  const legacy = compileBannedWords({
    regex: Array.isArray(options.customRules) ? options.customRules.map((rule) => (typeof rule?.pattern === 'string' ? rule.pattern : '')).filter(Boolean) : [],
  })
  const notes = [...banned.notes, ...legacy.notes]
  const matchers = { text: banned.text, regex: [...banned.regex, ...legacy.regex] }
  const placeholders = new Map()
  const counters = new Map()
  const findings = new Map()

  const activeRules = REDACTION_RULES.filter((rule) => categories[rule.category] !== false)

  /** One placeholder for one value under one category, stable within this redactor. */
  const placeholderOf = (category, value) => {
    const key = `${category}\u0000${value}`
    const existing = placeholders.get(key)
    if (existing !== undefined) return existing
    const next = (counters.get(category) ?? 0) + 1
    counters.set(category, next)
    const label = PLACEHOLDER_NAMES[category] ?? category.toUpperCase()
    const marker = `<${label}_${next}>`
    placeholders.set(key, marker)
    return marker
  }

  /** Record one masked value under its category. */
  const record = (category, count = 1) => {
    const current = findings.get(category) ?? 0
    findings.set(category, current + count)
  }

  /** Run the enabled rules over one string and resolve their spans. */
  const collect = (text) => {
    const spans = []
    for (const rule of activeRules) {
      if (rule.category === 'credential' && rule.id === 'entropy-secret' && text.length > ENTROPY_TEXT_LIMIT) continue
      if (typeof rule.detect !== 'function') continue
      try {
        for (const span of rule.detect(text, { pathMode })) {
          spans.push({ ...span, priority: rule.priority, category: rule.category })
        }
      } catch {
        // A detector that throws costs its category, never the whole export.
      }
    }
    if (categories.banned !== false) spans.push(...bannedSpans(text, matchers))
    return resolveSpans(spans)
  }

  /** Replace the resolved spans, walking from the last one backwards. */
  const mask = (text) => {
    let result = text
    for (const span of collect(text)) {
      const value = text.slice(span.start, span.end)
      const before = result.slice(0, span.replaceStart ?? span.start)
      const after = result.slice(span.replaceEnd ?? span.end)
      result = before + placeholderOf(span.category, value) + after
      record(span.category)
    }
    return result
  }

  /** The report, ordered by category. */
  const report = () => {
    const rows = []
    for (const category of REDACTION_CATEGORIES) {
      const count = findings.get(category.id)
      if (count === undefined || count <= 0) continue
      rows.push({ id: category.id, label: category.label, count })
    }
    for (const [id, count] of findings) {
      if (REDACTION_CATEGORIES.some((category) => category.id === id)) continue
      if (count > 0) rows.push({ id, label: id, count })
    }
    return rows.sort((left, right) => right.count - left.count)
  }

  /** A second scan of the masked text, reported but never printed. */
  const scanResidual = (text) => {
    const residual = collect(text)
    return {
      residual: residual.length,
      categories: [...new Set(residual.map((span) => span.category))],
    }
  }

  /**
   * Mask one string.
   * @param {string} text - the source.
   * @returns {{ text: string, findings: object[], residual: number, residualCategories: string[], notes: string[] }} the masked text.
   */
  const redactText = (text) => {
    const source = String(text ?? '')
    if (!enabled) return { text: source, findings: [], residual: 0, residualCategories: [], notes }
    const masked = mask(source)
    const scan = scanResidual(masked)
    return {
      text: masked,
      findings: report(),
      residual: scan.residual,
      residualCategories: scan.categories,
      notes,
    }
  }

  /** Walk one value tree, masking strings and credential-named fields. */
  const walk = (value) => {
    if (typeof value === 'string') return mask(value)
    if (Array.isArray(value)) return value.map((item) => walk(item))
    if (value !== null && typeof value === 'object') {
      const output = {}
      for (const [key, item] of Object.entries(value)) {
        if (typeof item === 'string' && SENSITIVE_KEYS.test(key)) {
          output[key] = placeholderOf('credential', item)
          record('credential')
          continue
        }
        output[key] = walk(item)
      }
      return output
    }
    return value
  }

  /**
   * Mask one JSON-shaped value, keeping its structure.
   * @param {unknown} value - the value.
   * @returns {{ value: unknown, findings: object[], residual: number, residualCategories: string[], notes: string[] }} the masked copy.
   */
  const redactValue = (value) => {
    if (!enabled) return { value, findings: [], residual: 0, residualCategories: [], notes }
    const masked = walk(value)
    const scan = scanResidual(JSON.stringify(masked))
    return {
      value: masked,
      findings: report(),
      residual: scan.residual,
      residualCategories: scan.categories,
      notes,
    }
  }

  return { redactText, redactValue, report, scanResidual, notes }
}

/**
 * Mask one string through a one-off redactor.
 * @param {string} text - the source.
 * @param {object} [options] - as `createRedactor`.
 * @returns {{ text: string, findings: object[], residual: number, residualCategories: string[], notes: string[] }} the masked text.
 */
export function redactText(text, options = {}) {
  return createRedactor(options).redactText(text)
}

/**
 * Mask one value through a one-off redactor.
 * @param {unknown} value - the value.
 * @param {object} [options] - as `createRedactor`.
 * @returns {{ value: unknown, findings: object[], residual: number, residualCategories: string[], notes: string[] }} the masked copy.
 */
export function redactValue(value, options = {}) {
  return createRedactor(options).redactValue(value)
}

/** Total hits in a findings list. */
export function totalFindings(findings) {
  return Array.isArray(findings) ? findings.reduce((sum, entry) => sum + (entry?.count ?? 0), 0) : 0
}

/**
 * A short, value-free description of what a pass found, for a dialog line.
 * @param {object[]} findings - the report.
 * @returns {string} a sentence, or an empty string when nothing was masked.
 */
export function describeFindings(findings) {
  if (!Array.isArray(findings) || findings.length === 0) return ''
  return findings.map((entry) => `${entry.label} ${entry.count} 处`).join('、')
}

/**
 * The residual-scan warning line, in the reader's language.
 * @param {number} residual - how many spans a second scan found.
 * @param {string[]} categories - the categories it found.
 * @returns {string} a warning, or an empty string when nothing remained.
 */
export function describeResidual(residual, categories) {
  if (!Number.isFinite(residual) || residual <= 0) return ''
  const names = (Array.isArray(categories) ? categories : [])
    .map((id) => (REDACTION_CATEGORIES.find((category) => category.id === id)?.label ?? id))
  return `二次扫描仍有 ${residual} 处命中${names.length > 0 ? `（${names.join('、')}）` : ''}，请人工复核。`
}

/** Names exported for the unit test. */
export const __engine = { resolveSpans, bannedSpans, SENSITIVE_KEYS, ...__rules }
