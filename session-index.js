/**
 * better-dsh-session-deletetool — the session index.
 *
 * One JSON file, `<plugin-data>/session-index.json`, holds everything the
 * manager draws: the Workspace groups, every Session's parent/child relation,
 * its own token fold and its measured bytes. The file is written once and read
 * afterwards, so opening the manager costs one `readFile` instead of a log replay
 * per Session and a directory walk per Session.
 *
 * Refresh policy lives in two places on purpose:
 *
 * - **This module** builds the index atomically and refuses concurrent builds:
 *   a second refresh while the first runs answers `index-busy` rather than
 *   racing it. The file is written through a temporary sibling and a rename, so
 *   a crash mid-build leaves the previous index intact.
 * - **The Client** decides *when* to refresh: the first open of a day, or a gap
 *   longer than two hours, refreshes on its own; anything sooner waits for the
 *   manual button. The timestamp it compares is `lastRefreshAt` here.
 *
 * The shape is the one the UI asked for (`schemaVersion`, `generatedAt`,
 * `workspaces`, `sessions`, totals). `schemaVersion` guards a format change: an
 * index written by another build is treated as absent and rebuilt.
 */
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { atomicWriteJson, ensureDirectory, pluginDataRoot } from './plugin-paths.js'
import { emptyUsage, hitRateOf, readSessionStatsMany } from './session-model.js'
import { measureDirectory } from './fs-utils.js'

/** The format this build writes and accepts. */
export const INDEX_SCHEMA_VERSION = 1

/** The index file's name. */
export const INDEX_FILENAME = 'session-index.json'

/** How many Sessions are measured at once while building. */
const MEASURE_CONCURRENCY = 4

/** The build currently running, if any: one writer, never two. */
let inflight = null

/** The index file's absolute path. */
export function indexFile() {
  return join(pluginDataRoot(), INDEX_FILENAME)
}

/** One Session id's display kind from its stored header. */
function kindOfHeader(header) {
  if (header?.origin === 'subagent') return 'subagent'
  if (typeof header?.parentSession === 'string' && header.parentSession !== '') return 'derived'
  return 'main'
}

/**
 * Read the current index without touching the corpus.
 * @returns {Promise<{ ok: boolean, missing: boolean, index: object|null, code?: string }>} the index.
 */
export async function readIndex() {
  let text
  try {
    text = await readFile(indexFile(), 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') return { ok: true, missing: true, index: null }
    return { ok: false, missing: true, index: null, code: 'index-unreadable', message: messageOf(error) }
  }
  let value
  try {
    value = JSON.parse(text)
  } catch (error) {
    return { ok: false, missing: true, index: null, code: 'index-corrupt', message: messageOf(error) }
  }
  if (value === null || typeof value !== 'object' || value.schemaVersion !== INDEX_SCHEMA_VERSION) {
    return { ok: false, missing: true, index: null, code: 'index-stale-schema' }
  }
  return { ok: true, missing: false, index: value }
}

/** A cheap summary of the stored index, for a status line. */
export async function indexStatus() {
  const stored = await readIndex()
  if (stored.index === null) {
    return { ok: true, exists: false, code: stored.code ?? null, schemaVersion: INDEX_SCHEMA_VERSION }
  }
  return {
    ok: true,
    exists: true,
    generatedAt: stored.index.generatedAt ?? null,
    lastRefreshAt: stored.index.lastRefreshAt ?? null,
    sessionCount: stored.index.sessionCount ?? 0,
    workspaceCount: stored.index.workspaceCount ?? 0,
  }
}

/** The last event time in a log, or the header's creation time. */
function lastActivityOf(events, header) {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const time = events[index]?.time
    if (typeof time === 'number' && Number.isFinite(time) && time > 0) return time
  }
  return typeof header?.createdAt === 'number' ? header.createdAt : 0
}

/** The last `session/title` in a log, or an empty string. */
function titleOfEvents(events) {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index]
    if (event?.type === 'session/title' && typeof event.data?.title === 'string') {
      const title = event.data.title.trim()
      if (title !== '') return title
    }
  }
  return ''
}

/** The final segment of a project directory, as the sidebar names a row. */
function directoryTitle(path) {
  if (typeof path !== 'string') return ''
  const trimmed = path.replace(/[\\/]+$/, '')
  return trimmed.slice(Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\')) + 1)
}

/** The artifact directory of one Session, through the persistence backend. */
function locateDirectory(persistence, header) {
  if (typeof persistence?.locate !== 'function') return null
  try {
    const location = persistence.locate(header)
    if (typeof location?.path === 'string' && location.path !== '') {
      const path = location.path
      const separator = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'))
      return separator < 0 ? null : path.slice(0, separator)
    }
  } catch {
    return null
  }
  return null
}

/** Whether the Harness still holds a Session open or running. */
function statusOf(ctx, sessionId) {
  try {
    const agents = ctx.get('agents')
    if (typeof agents?.get === 'function') {
      const live = agents.get(sessionId)
      if (live !== undefined) return live?.status === 'running' ? 'running' : 'open'
    }
  } catch {
    // A service that cannot answer leaves the session closed.
  }
  try {
    const sessions = ctx.get('sessions')
    if (typeof sessions?.get === 'function' && sessions.get(sessionId) !== undefined) return 'open'
  } catch {
    // Same here.
  }
  return 'closed'
}

/** Fold the token buckets into the shape the index stores. */
function tokenUsageOf(usage) {
  return {
    input: usage.cacheMissInputTokens,
    output: usage.outputTokens,
    cacheHit: usage.cacheReadInputTokens,
    cacheWrite: usage.cacheWriteTokens,
    total: usage.totalTokens,
    requests: usage.requestCount,
    hitRate: hitRateOf(usage),
  }
}

/**
 * Build a complete index from the live corpus.
 *
 * The read is deliberately broad — every header, every title, every log's usage
 * fold, every directory's bytes — because this build is what the next several
 * hours of reads will avoid. Sessions are measured with bounded concurrency so
 * a hundred directories do not open at once.
 * @param {object} ctx - Host Cordis context.
 * @param {{ signal?: AbortSignal }} [options] - cancellation.
 * @returns {Promise<object>} the index value.
 */
export async function buildIndex(ctx, options = {}) {
  const query = ctx.get('sessionQuery')
  if (query === undefined || typeof query.listSessions !== 'function') {
    throw new IndexError('query-unavailable', 'sessionQuery 不可用，无法建立索引。')
  }
  const persistence = ctx.get('sessionPersistence')
  const records = await query.listSessions()
  const headers = []
  for (const record of records ?? []) {
    const header = record?.header
    if (header !== undefined && typeof header.id === 'string') headers.push(header)
  }

  const ids = headers.map((header) => header.id)
  const folded = await readSessionStatsMany(ctx, ids)

  // Titles are read in one batch; a Session without one falls back to its
  // directory, matching the sidebar's own naming order.
  const titles = new Map()
  if (typeof query.readTitleSnapshots === 'function') {
    try {
      const results = await query.readTitleSnapshots(ids)
      if (Array.isArray(results)) {
        for (const result of results) {
          if (result?.status !== 'fulfilled') continue
          const id = result.value?.session?.id
          const title = result.value?.title?.title
          if (typeof id === 'string' && typeof title === 'string' && title.trim() !== '') titles.set(id, title)
        }
      }
    } catch {
      // Titles are optional; the directory and the id still name the row.
    }
  }

  const registry = ctx.get('workspaceRegistry')
  const archived = new Set(
    registry?.archivedSessionIds !== undefined ? Array.from(registry.archivedSessionIds, (id) => String(id)) : [],
  )
  const pinned = new Set(
    registry?.pinnedSessionIds !== undefined ? Array.from(registry.pinnedSessionIds, (id) => String(id)) : [],
  )
  const workgroups = registry !== undefined && typeof registry.list === 'function' ? registry.list() : []
  const ownerOf = new Map()
  const workspaces = []
  for (const workspace of workgroups) {
    const id = String(workspace?.id ?? '')
    if (id === '') continue
    const sessionIds = Array.isArray(workspace?.sessionIds) ? workspace.sessionIds.map((entry) => String(entry)) : []
    for (const sessionId of sessionIds) if (!ownerOf.has(sessionId)) ownerOf.set(sessionId, id)
    workspaces.push({
      id,
      name: typeof workspace?.title === 'string' && workspace.title !== '' ? workspace.title : directoryTitle(workspace?.path),
      path: String(workspace?.path ?? ''),
      sessionIds,
    })
  }
  // Sessions no Workspace owns still need a group so the tree has a home.
  const ungrouped = headers.filter((header) => !ownerOf.has(header.id))
  if (ungrouped.length > 0) {
    const id = 'ungrouped'
    workspaces.push({
      id,
      name: '未归类',
      path: '',
      sessionIds: ungrouped.map((header) => header.id),
    })
    for (const header of ungrouped) ownerOf.set(header.id, id)
  }

  const byParent = new Map()
  for (const header of headers) {
    const parent = typeof header.parentSession === 'string' ? header.parentSession : null
    if (parent === null) continue
    if (!byParent.has(parent)) byParent.set(parent, [])
    byParent.get(parent).push(header.id)
  }
  const rootOf = (id) => {
    let current = id
    const guard = new Set()
    for (;;) {
      if (guard.has(current)) return current
      guard.add(current)
      const header = headers.find((entry) => entry.id === current)
      const parent = typeof header?.parentSession === 'string' ? header.parentSession : null
      if (parent === null) return current
      current = parent
    }
  }

  const sessions = {}
  let totalTokens = 0
  let totalDiskBytes = 0
  let measured = 0

  const directories = new Map()
  for (const header of headers) directories.set(header.id, locateDirectory(persistence, header))

  const measure = async (header) => {
    if (options.signal?.aborted === true) throw new IndexError('cancelled', '索引构建已取消。')
    const directory = directories.get(header.id)
    if (directory === null) return { bytes: 0, incomplete: true, directory: null }
    const result = await measureDirectory(directory, { signal: options.signal })
    return { bytes: result.bytes, incomplete: result.incomplete, directory }
  }

  const measurements = new Map()
  let cursor = 0
  const workers = Array.from({ length: Math.min(MEASURE_CONCURRENCY, Math.max(headers.length, 1)) }, async () => {
    for (;;) {
      const index = cursor
      cursor += 1
      if (index >= headers.length) return
      const header = headers[index]
      try {
        measurements.set(header.id, await measure(header))
      } catch (error) {
        if (error instanceof IndexError) throw error
        measurements.set(header.id, { bytes: 0, incomplete: true, directory: null })
      }
    }
  })
  await Promise.all(workers)

  for (const header of headers) {
    const stats = folded.get(header.id)
    const usage = stats !== undefined && stats.ok !== false ? stats.usage : emptyUsage()
    const measuredRow = measurements.get(header.id) ?? { bytes: 0, incomplete: true, directory: null }
    const children = byParent.get(header.id) ?? []
    // The title comes from the batch snapshot first, then the stored header,
    // then the project directory, then the id: the same order the sidebar names
    // a row.
    let title = titles.get(header.id)
    if (title === undefined || title.trim() === '') {
      title = typeof header.title === 'string' && header.title.trim() !== '' ? header.title : ''
    }
    if (title.trim() === '') title = directoryTitle(header.cwd)
    if (title.trim() === '') title = header.id

    sessions[header.id] = {
      id: header.id,
      name: title,
      workspaceId: ownerOf.get(header.id) ?? null,
      parentId: typeof header.parentSession === 'string' ? header.parentSession : null,
      rootId: rootOf(header.id),
      childIds: children,
      depth: 0,
      type: kindOfHeader(header),
      status: statusOf(ctx, header.id),
      archived: archived.has(header.id),
      pinned: pinned.has(header.id),
      cwd: typeof header.cwd === 'string' ? header.cwd : null,
      createdAt: typeof header.createdAt === 'number' ? header.createdAt : 0,
      updatedAt: stats?.lastActivityAt ?? (typeof header.createdAt === 'number' ? header.createdAt : 0),
      tokenUsage: tokenUsageOf(usage),
      diskBytes: measuredRow.bytes,
      diskState: measuredRow.incomplete ? 'partial' : 'ok',
      directory: measuredRow.directory,
      lastScannedAt: Date.now(),
    }
    totalTokens += usage.totalTokens
    totalDiskBytes += measuredRow.bytes
    if (!measuredRow.incomplete) measured += 1
  }

  // Depth is counted from the root so indentation never depends on render order.
  for (const id of Object.keys(sessions)) {
    let depth = 0
    let current = sessions[id]
    const guard = new Set()
    while (current?.parentId !== null && current?.parentId !== undefined && !guard.has(current.parentId)) {
      guard.add(current.parentId)
      const parent = sessions[current.parentId]
      if (parent === undefined) break
      depth += 1
      current = parent
      if (depth > 64) break
    }
    sessions[id].depth = depth
  }

  const now = Date.now()
  const digest = createHash('sha256')
    .update(Object.values(sessions).map((session) => `${session.id}:${session.updatedAt}:${session.diskBytes}`).sort().join('|'))
    .digest('hex')
    .slice(0, 24)

  return {
    schemaVersion: INDEX_SCHEMA_VERSION,
    generatedAt: now,
    lastRefreshAt: now,
    revision: digest,
    sessionCount: headers.length,
    workspaceCount: workspaces.length,
    measuredCount: measured,
    totalTokens,
    totalDiskBytes,
    workspaces,
    sessions,
  }
}

/**
 * Rebuild and store the index, one writer at a time.
 *
 * A second caller while the first build runs receives `index-busy` instead of
 * joining it: the UI needs to say "refreshing" and leave its button disabled, and
 * two writers would race on the same temporary file.
 * @param {object} ctx - Host Cordis context.
 * @returns {Promise<{ ok: boolean, index?: object, code?: string, message?: string }>} the outcome.
 */
export async function refreshIndex(ctx) {
  if (inflight !== null) {
    return { ok: false, code: 'index-busy', message: '索引正在刷新，请等这次完成。' }
  }
  inflight = (async () => {
    await ensureDirectory(pluginDataRoot())
    const index = await buildIndex(ctx)
    await atomicWriteJson(indexFile(), index)
    return index
  })()
  try {
    const index = await inflight
    return { ok: true, index }
  } catch (error) {
    if (error instanceof IndexError) return { ok: false, code: error.code, message: error.message }
    return { ok: false, code: 'index-failed', message: messageOf(error) }
  } finally {
    inflight = null
  }
}

/** Whether a refresh is running right now. */
export function refreshRunning() {
  return inflight !== null
}

/** A refusal with a stable code. */
export class IndexError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'IndexError'
    this.code = code
  }
}

/** Read one error's text. */
function messageOf(error) {
  return error instanceof Error ? error.message : String(error)
}

/** The nightly roll-up of totals used by the UI, without walking the file again. */
export function indexTotals(index) {
  if (index === null || typeof index !== 'object') {
    return { sessionCount: 0, workspaceCount: 0, totalTokens: 0, totalDiskBytes: 0 }
  }
  return {
    sessionCount: index.sessionCount ?? 0,
    workspaceCount: index.workspaceCount ?? 0,
    totalTokens: index.totalTokens ?? 0,
    totalDiskBytes: index.totalDiskBytes ?? 0,
  }
}

/** Names exported for the unit test. */
export const __index = { kindOfHeader, lastActivityOf, directoryTitle, locateDirectory, tokenUsageOf, statusOf }
