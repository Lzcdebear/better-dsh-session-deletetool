/**
 * better-dsh-session-deletetool — Plugin-owned storage and settings.
 *
 * Every byte this plugin writes lives under one directory inside the Harness
 * data root, `plugin-data/better-dsh-session-deletetool`, and nowhere else:
 *
 *   trash/<trashId>/          a soft-deleted family, manifest plus payload
 *   backups/<stamp>.zip       a pre-delete or manual archive
 *   exports/<stamp>/          rendered Markdown, HTML and JSON
 *   settings.json             retention, backup and redaction policy
 *
 * Session logs themselves are read through `sessionPersistence.locate`, never
 * through a path rebuilt here, and the only place this module touches a session
 * directory is the move/restore pair the trash store performs on that located
 * path. Settings can point the backup and export directories elsewhere, but a
 * path inside the Harness data root is refused unless it is this plugin's own
 * directory: the point of the Trello-style isolation is that the plugin never
 * sprinkles its own artifacts through DSH's `sessions` tree.
 */
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, join, normalize, resolve, sep } from 'node:path'
import { randomBytes } from 'node:crypto'
import { harnessDataDirectory } from './session-model.js'

/** The plugin's own directory name under `plugin-data`. */
const PLUGIN_DIRECTORY = 'better-dsh-session-deletetool'

/** The largest retention a setting may name, in days. */
export const MAX_RETENTION_DAYS = 3650

/** The default retention, in days. */
export const DEFAULT_RETENTION_DAYS = 30

/**
 * The plugin's data root.
 *
 * `BDSD_DATA_DIR` is read first so a test run can point the whole store at a
 * temporary directory without touching the live profile; otherwise the root is
 * `DSH_HOME/plugin-data/better-dsh-session-deletetool`.
 * @returns {string} an absolute directory.
 */
export function pluginDataRoot() {
  const override = typeof process.env.BDSD_DATA_DIR === 'string' ? process.env.BDSD_DATA_DIR.trim() : ''
  if (override !== '') return resolve(override)
  return join(harnessDataDirectory(), 'plugin-data', PLUGIN_DIRECTORY)
}

/** The soft-delete store: one directory per trash entry. */
export function trashRoot() {
  return join(pluginDataRoot(), 'trash')
}

/** The ZIP backup directory used when no custom directory is configured. */
export function backupsRoot() {
  return join(pluginDataRoot(), 'backups')
}

/** The rendered-export directory used when no custom directory is configured. */
export function exportsRoot() {
  return join(pluginDataRoot(), 'exports')
}

/** The settings file. */
export function settingsFile() {
  return join(pluginDataRoot(), 'settings.json')
}

/** Whether one path lies inside another, on the same platform's rules. */
export function pathInside(child, parent) {
  const relative = normalizePath(child).toLowerCase().startsWith(normalizePath(parent).toLowerCase())
  return relative
}

/** Normalize a path for prefix comparisons: forward slashes, no trailing separator. */
function normalizePath(value) {
  const resolved = resolve(String(value ?? ''))
  const trimmed = resolved.replace(/[\\/]+$/, '')
  return trimmed === '' ? sep : trimmed
}

/**
 * Validate a user-supplied output directory.
 *
 * An empty value means "use the plugin default". A configured value must be
 * absolute and must not sit inside the Harness data root: writing a backup tree
 * into `~/.dsh` would put foreign artifacts beside DSH's own storage, which is
 * exactly what the plugin promises not to do. The plugin's own directory is the
 * one exception, because that is where the default lives.
 * @param {unknown} value - the setting as stored.
 * @returns {{ path: string|null, error: string|null }} the resolved directory.
 */
export function validateOutputDirectory(value) {
  if (typeof value !== 'string' || value.trim() === '') return { path: null, error: null }
  const candidate = value.trim()
  if (!isAbsolute(candidate)) {
    return { path: null, error: `“${candidate}” 不是绝对路径，请填写完整目录。` }
  }
  const normalized = normalize(candidate)
  const dataRoot = normalizePath(harnessDataDirectory())
  const pluginRoot = normalizePath(pluginDataRoot())
  if (pathInside(normalized, dataRoot) && !pathInside(normalized, pluginRoot)) {
    return {
      path: null,
      error: `“${candidate}” 位于 DSH 数据目录内，请选 DSH 数据目录之外的文件夹，避免污染主程序数据。`,
    }
  }
  return { path: normalized, error: null }
}

/** Every redaction category a settings page can switch independently. */
export const REDACTION_CATEGORY_IDS = ['path', 'credential', 'phone', 'email', 'identity', 'ip', 'banned', 'urlSecret']

/** The redaction policy defaults: every category on, whole-path masking. */
export function defaultRedaction() {
  const categories = {}
  for (const id of REDACTION_CATEGORY_IDS) categories[id] = true
  return { enabled: true, categories, pathMode: 'all' }
}

/** The settings shape every reader sees; every field is present. */
export function defaultSettings() {
  return {
    /** How long a trashed family is kept before it may be purged. */
    trashRetentionDays: DEFAULT_RETENTION_DAYS,
    /** Whether expired trash entries are purged automatically when opened. */
    autoCleanup: false,
    /** Whether a delete asks for a ZIP backup first. */
    backupBeforeDelete: false,
    /** A custom backup directory, or empty for the plugin default. */
    backupDirectory: '',
    /** A custom export directory, or empty for the plugin default. */
    exportDirectory: '',
    /** The default export format: markdown, html, json or zip. */
    exportFormat: 'markdown',
    /** The shared redaction policy. */
    redaction: defaultRedaction(),
    /** Legacy on/off flag, kept in step with `redaction.enabled`. */
    redactEnabled: true,
    /** Legacy user rules; they still run as banned-word regexes. */
    customRedactRules: [],
    /** Whether usage folding is enabled (kept here so the Host can honour it). */
    usageEnabled: true,
  }
}

/** One custom redaction rule's stored shape, normalized. */
function normalizeRule(raw, index) {
  if (raw === null || typeof raw !== 'object') return null
  const label = typeof raw.label === 'string' && raw.label.trim() !== '' ? raw.label.trim().slice(0, 60) : `自定义规则 ${index + 1}`
  const pattern = typeof raw.pattern === 'string' ? raw.pattern : ''
  if (pattern === '' || pattern.length > 400) return null
  const replacement = typeof raw.replacement === 'string' ? raw.replacement.slice(0, 120) : '[已脱敏]'
  const flags = typeof raw.flags === 'string' && /^[gimsuy]*$/.test(raw.flags) ? raw.flags : 'g'
  const id = typeof raw.id === 'string' && raw.id !== '' ? raw.id.slice(0, 60) : `custom-${index + 1}`
  return {
    id,
    label,
    pattern,
    replacement,
    flags: flags.includes('g') ? flags : `${flags}g`,
  }
}

/**
 * Coerce a stored settings object into the shape the rest of the plugin trusts.
 * Unknown fields are dropped, out-of-range numbers are clamped, and invalid
 * directories are reported rather than silently accepted.
 * @param {unknown} raw - the parsed settings file.
 * @returns {{ settings: object, notes: string[] }} the normalized settings.
 */
export function normalizeSettings(raw) {
  const base = defaultSettings()
  const notes = []
  if (raw === null || typeof raw !== 'object') return { settings: base, notes }
  const settings = { ...base }

  const days = Number(raw.trashRetentionDays)
  if (Number.isFinite(days) && days >= 1) {
    settings.trashRetentionDays = Math.min(MAX_RETENTION_DAYS, Math.round(days))
  } else if (raw.trashRetentionDays !== undefined) {
    notes.push('回收站保留期限无效，已使用默认 30 天。')
  }

  for (const key of ['autoCleanup', 'backupBeforeDelete', 'usageEnabled']) {
    if (typeof raw[key] === 'boolean') settings[key] = raw[key]
  }

  for (const key of ['backupDirectory', 'exportDirectory']) {
    const checked = validateOutputDirectory(raw[key])
    if (checked.error !== null) notes.push(checked.error)
    else if (checked.path !== null) settings[key] = checked.path
  }

  if (typeof raw.exportFormat === 'string') {
    const format = raw.exportFormat.toLowerCase()
    if (['markdown', 'md', 'html', 'json', 'zip'].includes(format)) {
      settings.exportFormat = format === 'md' ? 'markdown' : format
    } else if (raw.exportFormat !== '') {
      notes.push(`导出格式“${raw.exportFormat}”无法识别，已使用 markdown。`)
    }
  }

  // The redaction policy: the structured field wins, and the legacy on/off flag
  // still turns it off for a settings file written by 0.8.0.
  const redaction = defaultRedaction()
  if (raw.redaction !== null && typeof raw.redaction === 'object') {
    if (typeof raw.redaction.enabled === 'boolean') redaction.enabled = raw.redaction.enabled
    if (raw.redaction.pathMode === 'user' || raw.redaction.pathMode === 'all') {
      redaction.pathMode = raw.redaction.pathMode
    }
    if (raw.redaction.categories !== null && typeof raw.redaction.categories === 'object') {
      for (const id of REDACTION_CATEGORY_IDS) {
        if (typeof raw.redaction.categories[id] === 'boolean') redaction.categories[id] = raw.redaction.categories[id]
      }
    }
  }
  if (typeof raw.redactEnabled === 'boolean') redaction.enabled = raw.redactEnabled
  settings.redaction = redaction
  settings.redactEnabled = redaction.enabled

  if (Array.isArray(raw.customRedactRules)) {
    settings.customRedactRules = raw.customRedactRules
      .slice(0, 50)
      .map(normalizeRule)
      .filter((rule) => rule !== null)
  } else if (raw.customRedactRules !== undefined) {
    notes.push('自定义脱敏规则格式不正确，已忽略。')
  }

  return { settings, notes }
}

/**
 * Read the settings file, falling back to the defaults when it is absent.
 *
 * A missing file is not created here: the plugin reads settings on every delete
 * and a read that writes would turn "open the dialog" into disk traffic. The
 * first write (saving the settings form) creates the file.
 * @returns {Promise<{ settings: object, notes: string[] }>} the settings.
 */
export async function readSettings() {
  return loadSettingsRaw()
}

/**
 * Read the file without any creation side effect.
 * @returns {Promise<{ settings: object, notes: string[] }>} the settings.
 */
async function loadSettingsRaw() {
  const file = settingsFile()
  let text
  try {
    text = await readFile(file, 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') return { settings: defaultSettings(), notes: [] }
    return { settings: defaultSettings(), notes: [`读取设置失败：${messageOf(error)}`] }
  }
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch (error) {
    return { settings: defaultSettings(), notes: [`设置文件不是合法 JSON，已使用默认值：${messageOf(error)}`] }
  }
  return normalizeSettings(parsed)
}

/**
 * Write the settings file atomically, after normalizing the patch over the
 * current values.
 * @param {object} patch - the fields to change.
 * @returns {Promise<{ settings: object, notes: string[] }>} the stored settings.
 */
export async function writeSettings(patch) {
  const current = await loadSettingsRaw()
  const merged = { ...current.settings, ...(patch !== null && typeof patch === 'object' ? patch : {}) }
  const { settings, notes } = normalizeSettings(merged)
  await ensureDirectory(pluginDataRoot())
  const file = settingsFile()
  const temporary = `${file}.${randomBytes(6).toString('hex')}.tmp`
  await writeFile(temporary, `${JSON.stringify(settings, null, 2)}\n`, 'utf8')
  await rename(temporary, file)
  return { settings, notes: [...current.notes, ...notes] }
}

/** Create a directory recursively, tolerating an existing one. */
export async function ensureDirectory(directory) {
  await mkdir(directory, { recursive: true })
  return directory
}

/** Whether a path exists and is a directory. */
export async function isDirectory(directory) {
  try {
    return (await stat(directory)).isDirectory()
  } catch {
    return false
  }
}

/**
 * Write JSON to a file atomically: a sibling temporary file then a rename.
 * @param {string} file - the destination.
 * @param {unknown} value - the JSON value.
 */
export async function atomicWriteJson(file, value) {
  await ensureDirectory(dirname(file))
  const temporary = `${file}.${randomBytes(6).toString('hex')}.tmp`
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
  await rename(temporary, file)
}

/**
 * Read one JSON file, or undefined when it is absent.
 * @param {string} file - the file.
 * @returns {Promise<unknown|undefined>} the parsed value.
 */
export async function readJsonFile(file) {
  try {
    const text = await readFile(file, 'utf8')
    return JSON.parse(text)
  } catch (error) {
    if (error?.code === 'ENOENT') return undefined
    throw error
  }
}

/** Remove a directory or file, ignoring an absent one. */
export async function removePath(target) {
  await rm(target, { recursive: true, force: true, maxRetries: 3 })
}

/** Read one error's text. */
function messageOf(error) {
  return error instanceof Error ? error.message : String(error)
}

/** Names exported for the unit test. */
export const __paths = { PLUGIN_DIRECTORY, normalizePath, normalizeRule }
