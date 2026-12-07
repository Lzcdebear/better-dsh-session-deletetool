/**
 * better-dsh-session-deletetool — disk-usage scanning.
 *
 * Two rules decide the shape of this module:
 *
 * - **Exact, not estimated.** A Session's size is the sum of `stat` sizes of the
 *   files under its located directory. No block-size rounding, no "about 1 MB".
 *   The number a user sees before deleting is a number they can check in
 *   Explorer.
 * - **Never one blocking pass.** The Host answers one batch of ids per request
 *   and never folds the whole corpus inside a page open, so the dialog can show
 *   progress, cancel between batches, and keep the UI responsive. Each batch
 *   reuses a size/mtime cache, so a re-open costs one `stat` per Session rather
 *   than a directory walk.
 *
 * A directory the backend cannot locate, or one that vanished, is reported as
 * `incomplete` with a reason instead of failing the request: one unreadable
 * Session must not blank a scan of two hundred.
 */
import { stat } from 'node:fs/promises'
import { dirname } from 'node:path'
import { createHash } from 'node:crypto'
import { backupsUsage } from './backup-store.js'
import { backupsRoot, exportsRoot, readSettings, trashRoot } from './plugin-paths.js'
import { measureDirectory } from './fs-utils.js'
import { listTrash, trashUsage } from './trash-store.js'
import { kindOfHeader } from './export-formats.js'

/** How long one measured Session stays fresh without a re-walk. */
const CACHE_TTL_MS = 10 * 60 * 1000

/** How many Sessions one batch folds at a time. */
const BATCH_CONCURRENCY = 4

/** Session id → `{ signature, at, result }`. */
const CACHE = new Map()

/** How many cached measurements to hold before trimming the oldest half. */
const CACHE_LIMIT = 400

/** Forget every cached measurement. */
export function clearStorageCache() {
  CACHE.clear()
}

/**
 * Read one Session's cached measurement, without touching the disk.
 * @param {string} sessionId - the Session.
 * @returns {object|undefined} the measurement when one is cached.
 */
export function cachedMeasurement(sessionId) {
  return CACHE.get(String(sessionId))?.result
}

/** Trim the cache when it outgrows its limit. */
function trimCache() {
  if (CACHE.size <= CACHE_LIMIT) return
  const remove = CACHE.size - Math.floor(CACHE_LIMIT / 2)
  let index = 0
  for (const key of CACHE.keys()) {
    if (index >= remove) break
    CACHE.delete(key)
    index += 1
  }
}

/**
 * Resolve one Session's artifact directory, without validating existence twice.
 * @param {object} persistence - the mounted persistence service.
 * @param {object} header - the stored header.
 * @returns {string|null} the directory or null.
 */
function locateDirectory(persistence, header) {
  if (typeof persistence?.locate !== 'function') return null
  try {
    const location = persistence.locate(header)
    if (typeof location?.path === 'string' && location.path !== '') return dirname(location.path)
  } catch {
    return null
  }
  return null
}

/** The file identity used to decide whether a cached measurement is still fresh. */
async function signatureOf(persistence, header) {
  const directory = locateDirectory(persistence, header)
  if (directory === null) return null
  try {
    const file = persistence.locate(header)?.path
    if (typeof file !== 'string') return null
    const info = await stat(file)
    return `${info.size}:${Math.trunc(info.mtimeMs)}`
  } catch {
    return null
  }
}

/**
 * Measure one Session.
 * @param {object} ctx - Host Cordis context.
 * @param {string} sessionId - the Session.
 * @param {{ fresh?: boolean, signal?: AbortSignal }} [options] - cache and cancellation.
 * @returns {Promise<object>} the measurement.
 */
async function scanOne(ctx, sessionId, options = {}) {
  const persistence = ctx.get('sessionPersistence')
  if (persistence === undefined || typeof persistence.stat !== 'function') {
    return { id: sessionId, bytes: 0, fileCount: 0, incomplete: true, cached: false, reason: '持久化后端不可用。' }
  }

  let header
  try {
    const snapshot = await persistence.stat(sessionId)
    header = snapshot?.header
  } catch (error) {
    return { id: sessionId, bytes: 0, fileCount: 0, incomplete: true, cached: false, reason: `读不到持久化记录：${messageOf(error)}` }
  }
  if (header === undefined) {
    return { id: sessionId, bytes: 0, fileCount: 0, incomplete: true, cached: false, reason: '这个会话没有持久化记录。' }
  }

  const signature = await signatureOf(persistence, header)
  const cached = CACHE.get(sessionId)
  if (
    options.fresh !== true
    && signature !== null
    && cached !== undefined
    && cached.signature === signature
    && Date.now() - cached.at < CACHE_TTL_MS
  ) {
    return { ...cached.result, cached: true }
  }

  const directory = locateDirectory(persistence, header)
  if (directory === null) {
    const result = {
      id: sessionId,
      bytes: 0,
      fileCount: 0,
      incomplete: true,
      cached: false,
      reason: '当前持久化后端不提供会话目录，无法统计。',
    }
    remember(sessionId, signature, result)
    return result
  }

  const measured = await measureDirectory(directory, { signal: options.signal })
  // "Last used" is the log file's own mtime: a Session is appended to when it is
  // used, while an attachment may have been copied in once and never touched
  // again. A log that cannot be stat-ed falls back to the newest file in the
  // directory, which is still an exact timestamp rather than a guess.
  let lastActivityMs = null
  const logPath = persistence.locate(header)?.path
  if (typeof logPath === 'string' && logPath !== '') {
    try {
      lastActivityMs = (await stat(logPath)).mtimeMs
    } catch {
      lastActivityMs = null
    }
  }
  if (lastActivityMs === null) {
    for (const file of measured.files) {
      if (Number.isFinite(file.mtimeMs) && (lastActivityMs === null || file.mtimeMs > lastActivityMs)) {
        lastActivityMs = file.mtimeMs
      }
    }
  }
  const result = {
    id: sessionId,
    bytes: measured.bytes,
    fileCount: measured.fileCount,
    incomplete: measured.incomplete,
    cached: false,
    directory,
    lastActivityMs,
    warnings: measured.warnings.slice(0, 3),
    ...(measured.incomplete ? { reason: measured.warnings[0] ?? '部分文件无法访问。' } : {}),
  }
  remember(sessionId, signature, result)
  return result
}

/** Store one measurement, keyed by id and file signature. */
function remember(sessionId, signature, result) {
  if (signature === null) return
  CACHE.delete(sessionId)
  CACHE.set(sessionId, { signature, at: Date.now(), result })
  trimCache()
}

/**
 * Measure a batch of Sessions.
 * @param {object} ctx - Host Cordis context.
 * @param {string[]} ids - the Sessions in this batch.
 * @param {{ fresh?: boolean, signal?: AbortSignal }} [options] - cache and cancellation.
 * @returns {Promise<{ results: object[], incomplete: number, bytes: number }>} the batch result.
 */
export async function scanSessionBatch(ctx, ids, options = {}) {
  const unique = [...new Set((Array.isArray(ids) ? ids : []).filter((id) => typeof id === 'string' && id !== ''))]
  const results = []
  let cursor = 0
  let bytes = 0
  let incomplete = 0

  const workers = Array.from({ length: Math.min(BATCH_CONCURRENCY, Math.max(unique.length, 1)) }, async () => {
    for (;;) {
      const index = cursor
      cursor += 1
      if (index >= unique.length) return
      const id = unique[index]
      try {
        const result = await scanOne(ctx, id, options)
        results.push(result)
        bytes += result.bytes
        if (result.incomplete) incomplete += 1
      } catch (error) {
        if (error?.name === 'ScanCancelled') throw error
        incomplete += 1
        results.push({ id, bytes: 0, fileCount: 0, incomplete: true, cached: false, reason: messageOf(error) })
      }
    }
  })
  await Promise.all(workers)
  results.sort((left, right) => unique.indexOf(left.id) - unique.indexOf(right.id))
  return { results, incomplete, bytes }
}

/**
 * The scan's index: which Sessions exist, who owns them, and how big the plugin's
 * own stores are. Deliberately excludes per-Session sizes, which the batch scan
 * fills in.
 * @param {object} ctx - Host Cordis context.
 * @returns {Promise<object>} the plan.
 */
export async function storagePlan(ctx) {
  const warnings = []
  const query = ctx.get('sessionQuery')
  if (query === undefined || typeof query.listSessions !== 'function') {
    return { ok: false, code: 'query-unavailable', message: 'sessionQuery 不可用，读不到会话列表。' }
  }
  const records = await query.listSessions()
  const headers = []
  for (const record of records ?? []) {
    const header = record?.header
    if (header !== undefined && typeof header.id === 'string') headers.push(header)
  }

  const persistence = ctx.get('sessionPersistence')
  const directories = new Map()
  await Promise.all(headers.map(async (header) => {
    directories.set(header.id, locateDirectory(persistence, header))
  }))

  const registry = ctx.get('workspaceRegistry')
  const archived = new Set(
    registry?.archivedSessionIds !== undefined
      ? Array.from(registry.archivedSessionIds, (id) => String(id))
      : [],
  )
  const workspaces = registry !== undefined && typeof registry.list === 'function' ? registry.list() : []
  const ownerOf = new Map()
  const workspaceRank = new Map()
  for (const workspace of workspaces) {
    const id = String(workspace?.id ?? '')
    if (id !== '' && !workspaceRank.has(id)) workspaceRank.set(id, workspaceRank.size)
    for (const sessionId of workspace?.sessionIds ?? []) {
      if (!ownerOf.has(String(sessionId))) ownerOf.set(String(sessionId), id)
    }
  }

  const rows = headers.map((header) => ({
    id: header.id,
    title: typeof header.title === 'string' && header.title !== '' ? header.title : '',
    kind: kindOfHeader(header),
    parentId: typeof header.parentSession === 'string' ? header.parentSession : null,
    cwd: typeof header.cwd === 'string' ? header.cwd : null,
    createdAt: typeof header.createdAt === 'number' ? header.createdAt : 0,
    archived: archived.has(header.id),
    workspaceId: ownerOf.get(header.id) ?? null,
    directoryAvailable: directories.get(header.id) !== null,
  }))

  const workspaceRows = workspaces.map((workspace, index) => ({
    key: String(workspace?.id ?? `workspace-${index}`),
    workspaceId: String(workspace?.id ?? ''),
    title: String(workspace?.title ?? ''),
    path: String(workspace?.path ?? ''),
    rank: workspaceRank.get(String(workspace?.id ?? '')) ?? index,
    sessionCount: rows.filter((row) => row.workspaceId === String(workspace?.id ?? '')).length,
  }))

  const settings = await readSettings()
  const trash = await trashUsage()
  const trashListing = await listTrash({ now: Date.now() })
  const backupDirectory = settings.settings.backupDirectory !== '' ? settings.settings.backupDirectory : backupsRoot()
  const backups = await backupsUsage(backupDirectory)
  const exportDirectory = settings.settings.exportDirectory !== '' ? settings.settings.exportDirectory : exportsRoot()
  const exports = await backupsUsage(exportDirectory)

  return {
    ok: true,
    revision: (await sessionRevision(ctx)).revision,
    sessions: rows,
    workspaces: workspaceRows,
    totals: { sessions: rows.length, workspaces: workspaceRows.length },
    stores: {
      trash: { bytes: trash.bytes, entries: trash.entries, listing: trashListing.totals, incomplete: trash.incomplete },
      backups: { directory: backupDirectory, bytes: backups.bytes, files: backups.files, incomplete: backups.incomplete },
      exports: { directory: exportDirectory, bytes: exports.bytes, files: exports.files, incomplete: exports.incomplete },
      pluginRoot: trashRoot(),
    },
    settings: {
      trashRetentionDays: settings.settings.trashRetentionDays,
      autoCleanup: settings.settings.autoCleanup,
      backupDirectory: settings.settings.backupDirectory,
      exportDirectory: settings.settings.exportDirectory,
      redactEnabled: settings.settings.redactEnabled,
    },
    warnings: [...warnings, ...settings.notes, ...trash.warnings, ...backups.warnings].slice(0, 10),
  }
}

/**
 * A cheap fingerprint of the whole corpus: every Session log's size and mtime.
 *
 * The Client keeps a local copy of the catalog and sizes; comparing this
 * fingerprint on an interval is what makes an automatic refresh cheap — no log
 * is replayed and no directory is walked until the fingerprint actually moves.
 * @param {object} ctx - Host Cordis context.
 * @returns {Promise<{ revision: string, sessions: number, changedBytes: number }>} the fingerprint.
 */
export async function sessionRevision(ctx) {
  const query = ctx.get('sessionQuery')
  const persistence = ctx.get('sessionPersistence')
  if (query === undefined || typeof query.listSessions !== 'function') {
    return { revision: 'unavailable', sessions: 0, changedBytes: 0 }
  }
  const records = await query.listSessions().catch(() => [])
  const headers = []
  for (const record of records ?? []) {
    const header = record?.header
    if (header !== undefined && typeof header.id === 'string') headers.push(header)
  }
  const parts = []
  let changedBytes = 0
  for (const header of headers) {
    let filePath
    try {
      filePath = persistence?.locate(header)?.path
    } catch {
      filePath = undefined
    }
    if (typeof filePath !== 'string' || filePath === '') {
      parts.push(`${header.id}:none`)
      continue
    }
    try {
      const info = await stat(filePath)
      parts.push(`${header.id}:${info.size}:${Math.trunc(info.mtimeMs)}`)
      changedBytes += info.size
    } catch {
      parts.push(`${header.id}:missing`)
    }
  }
  parts.sort()
  const revision = createHash('sha256').update(parts.join('|')).digest('hex').slice(0, 24)
  return { revision, sessions: headers.length, changedBytes }
}

/** Read one error's text. */
function messageOf(error) {
  return error instanceof Error ? error.message : String(error)
}

/** Names exported for the unit test. */
export const __storage = { locateDirectory, signatureOf, CACHE_TTL_MS }
