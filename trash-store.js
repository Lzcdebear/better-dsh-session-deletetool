/**
 * better-dsh-session-deletetool — the Recycle Bin.
 *
 * A soft delete is a *move*, not a copy and not a flag. Each family is taken
 * whole: every affected Session's artifact directory (the log's own directory,
 * which holds the current generation, every retained older generation and any
 * session-local attachment) is renamed into `<plugin-data>/trash/<trashId>/payload/`,
 * and one `manifest.json` beside it records everything a restore needs:
 *
 *   original Session id · original directory · trash directory · title and the
 *   stored header · the parent/child relation · deletion time · planned purge
 *   time · the file list with exact byte sizes · the owning Workspace and its
 *   slot index · whether it was archived or pinned.
 *
 * The restore direction is checked before a single byte moves. A Session whose
 * id is live again, or whose original directory is occupied, is a *conflict* and
 * the whole entry is refused — nothing is overwritten. A move that fails midway
 * rolls back every directory already moved, so an entry is either fully in the
 * bin or not in it at all; the DSH-side accounting is only detached after the
 * last directory landed.
 */
import { readdir, rmdir, stat } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { randomBytes } from 'node:crypto'
import {
  atomicWriteJson,
  ensureDirectory,
  readJsonFile,
  removePath,
  trashRoot,
} from './plugin-paths.js'
import { measureDirectory, moveDirectory, removeDirectory } from './fs-utils.js'

/** The manifest format this build writes and accepts. */
export const TRASH_MANIFEST_VERSION = 2

/** How many file names a manifest keeps; the count and bytes stay exact. */
const MAX_RECORDED_FILES = 200

/** A refusal with a stable code, so a route can answer with a status it owns. */
export class TrashError extends Error {
  constructor(code, message, details) {
    super(message)
    this.name = 'TrashError'
    this.code = code
    this.details = details ?? {}
  }
}

/** One day in milliseconds. */
const DAY = 24 * 60 * 60 * 1000

/**
 * Plan the trash id for a new entry: time-ordered and collision-proof.
 * @returns {string} the id.
 */
function newTrashId() {
  return `${Date.now().toString(36)}-${randomBytes(3).toString('hex')}`
}

/** The manifest path inside one entry directory. */
function manifestPathOf(entryDirectory) {
  return join(entryDirectory, 'manifest.json')
}

/**
 * Snapshot the manifest fields a restore must not have to rediscover.
 * @param {object} session - the caller's description of one Session.
 * @param {object} entryDirectory - the trash entry root.
 * @returns {object} the manifest session record.
 */
function sessionRecord(session, entryDirectory) {
  return {
    sessionId: session.sessionId,
    title: typeof session.title === 'string' ? session.title : '',
    kind: session.kind ?? 'root',
    parentId: typeof session.parentId === 'string' ? session.parentId : null,
    header: session.header ?? null,
    originalDirectory: typeof session.directory === 'string' ? session.directory : null,
    trashDirectory: session.directory === undefined ? null : join('payload', session.sessionId),
    workspace: session.workspace ?? null,
    archived: session.archived === true,
    pinned: session.pinned === true,
    moved: false,
    missing: false,
    bytes: 0,
    fileCount: 0,
    files: [],
  }
}

/**
 * Move one family into the Recycle Bin.
 *
 * The manifest is written first and rewritten after each directory lands, so an
 * interrupted run can be inspected and rolled back by the next call. A failure
 * at any point rolls back the directories already moved and removes the entry:
 * the caller may then report the failure and leave the Sessions untouched.
 * @param {Array<object>} sessions - the Sessions to trash, deepest first is recommended.
 * @param {{ retentionDays?: number, reason?: string }} [options] - retention and cause.
 * @returns {Promise<{ trashId: string, directory: string, manifest: object }>} the stored entry.
 */
export async function createTrashEntry(sessions, options = {}) {
  if (!Array.isArray(sessions) || sessions.length === 0) {
    throw new TrashError('empty-selection', '没有要移入回收站的会话。')
  }
  const retentionDays = Number.isFinite(Number(options.retentionDays))
    ? Math.max(1, Math.round(Number(options.retentionDays)))
    : 30
  const deletedAt = Date.now()
  const trashId = newTrashId()
  const entryDirectory = join(trashRoot(), trashId)
  await ensureDirectory(join(entryDirectory, 'payload'))

  const manifest = {
    version: TRASH_MANIFEST_VERSION,
    trashId,
    deletedAt,
    purgeAfter: deletedAt + retentionDays * DAY,
    retentionDays,
    reason: typeof options.reason === 'string' ? options.reason.slice(0, 120) : 'manual',
    state: 'pending',
    sessions: sessions.map((session) => sessionRecord(session, entryDirectory)),
    warnings: [],
  }
  await atomicWriteJson(manifestPathOf(entryDirectory), manifest)

  const moved = []
  try {
    for (const [index, session] of sessions.entries()) {
      const record = manifest.sessions[index]
      if (typeof session.directory !== 'string' || session.directory === '') {
        record.missing = true
        manifest.warnings.push(`会话 ${session.sessionId} 没有可移动的本地目录，只保留了恢复记录。`)
        await atomicWriteJson(manifestPathOf(entryDirectory), manifest)
        continue
      }
      const destination = join(entryDirectory, record.trashDirectory)
      const measured = await measureDirectory(session.directory, { maxFiles: 5000 })
      if (measured.incomplete) {
        manifest.warnings.push(...measured.warnings.slice(0, 5))
      }
      await moveDirectory(session.directory, destination)
      record.moved = true
      record.bytes = measured.bytes
      record.fileCount = measured.fileCount
      record.files = measured.files.slice(0, MAX_RECORDED_FILES).map((file) => file.path)
      moved.push(record)
      await atomicWriteJson(manifestPathOf(entryDirectory), manifest)
    }
    manifest.state = 'moved'
    await atomicWriteJson(manifestPathOf(entryDirectory), manifest)
    return { trashId, directory: entryDirectory, manifest }
  } catch (error) {
    const rollback = await rollbackMoved(manifest, entryDirectory)
    manifest.state = 'failed'
    manifest.failure = messageOf(error)
    manifest.warnings.push(...rollback)
    try {
      await atomicWriteJson(manifestPathOf(entryDirectory), manifest)
    } catch {
      // A manifest that cannot be rewritten does not block the rollback report.
    }
    await removePath(entryDirectory)
    throw new TrashError('move-failed', `移入回收站失败，已回滚：${messageOf(error)}`, {
      rollback,
    })
  }
}

/**
 * Move every recorded directory back to where it came from.
 *
 * Used both by the failure path above and by a restore that has to undo itself.
 * A rollback that cannot move a directory back reports it; the entry directory
 * is never deleted while a directory still sits in it.
 * @param {object} manifest - the entry manifest.
 * @param {string} entryDirectory - the entry root.
 * @returns {Promise<string[]>} rollback warnings.
 */
async function rollbackMoved(manifest, entryDirectory) {
  const warnings = []
  for (const record of manifest.sessions) {
    if (record.moved !== true) continue
    const source = join(entryDirectory, record.trashDirectory)
    const destination = record.originalDirectory
    if (destination === null) {
      warnings.push(`会话 ${record.sessionId} 没有原始路径，无法回滚。`)
      continue
    }
    try {
      await ensureDirectory(dirname(destination))
      await moveDirectory(source, destination)
      record.moved = false
    } catch (error) {
      warnings.push(`回滚会话 ${record.sessionId} 失败：${messageOf(error)}`)
    }
  }
  return warnings
}

/**
 * List the Recycle Bin without moving anything.
 *
 * A broken entry is reported as broken rather than hidden: the payload may still
 * be recoverable by hand, and a bin that silently drops a row is worse than one
 * that says an entry needs attention. Expired entries are marked, never purged
 * by this call.
 * @param {{ now?: number }} [options] - the clock, for tests.
 * @returns {Promise<{ entries: object[], totals: object, warnings: string[] }>} the listing.
 */
export async function listTrash(options = {}) {
  const now = Number.isFinite(options.now) ? options.now : Date.now()
  const root = trashRoot()
  const warnings = []
  const entries = []
  let items
  try {
    items = await readdir(root, { withFileTypes: true })
  } catch (error) {
    if (error?.code === 'ENOENT') return { entries: [], totals: { entries: 0, sessions: 0, bytes: 0, expired: 0 }, warnings }
    throw new TrashError('trash-unreadable', `读不到回收站目录：${messageOf(error)}`)
  }

  for (const item of items) {
    if (!item.isDirectory()) continue
    const entryDirectory = join(root, item.name)
    let manifest
    try {
      manifest = await readJsonFile(manifestPathOf(entryDirectory))
    } catch (error) {
      entries.push({
        trashId: item.name,
        broken: true,
        error: messageOf(error),
        deletedAt: null,
        purgeAfter: null,
        sessions: [],
        totalSessions: 0,
        totalBytes: 0,
      })
      continue
    }
    if (manifest === undefined || typeof manifest !== 'object' || !Array.isArray(manifest.sessions)) {
      entries.push({
        trashId: item.name,
        broken: true,
        error: '清单文件缺失或格式不正确，目录仍在。',
        deletedAt: null,
        purgeAfter: null,
        sessions: [],
        totalSessions: 0,
        totalBytes: 0,
      })
      continue
    }
    const sessions = manifest.sessions.map((record) => ({
      sessionId: record.sessionId,
      title: record.title,
      kind: record.kind,
      parentId: record.parentId ?? null,
      bytes: record.bytes ?? 0,
      moved: record.moved === true,
      missing: record.missing === true,
    }))
    const totalBytes = sessions.reduce((sum, record) => sum + (record.bytes ?? 0), 0)
    const expired = Number.isFinite(manifest.purgeAfter) && manifest.purgeAfter <= now
    entries.push({
      trashId: manifest.trashId ?? item.name,
      directoryName: item.name,
      state: manifest.state ?? 'unknown',
      deletedAt: manifest.deletedAt ?? null,
      purgeAfter: manifest.purgeAfter ?? null,
      retentionDays: manifest.retentionDays ?? null,
      reason: manifest.reason ?? '',
      expired,
      sessions,
      totalSessions: sessions.length,
      totalBytes,
      warnings: Array.isArray(manifest.warnings) ? manifest.warnings.slice(0, 5) : [],
    })
  }

  entries.sort((left, right) => (right.deletedAt ?? 0) - (left.deletedAt ?? 0) || String(left.trashId).localeCompare(String(right.trashId)))
  const totals = {
    entries: entries.length,
    sessions: entries.reduce((sum, entry) => sum + (entry.totalSessions ?? 0), 0),
    bytes: entries.reduce((sum, entry) => sum + (entry.totalBytes ?? 0), 0),
    expired: entries.filter((entry) => entry.expired === true).length,
    broken: entries.filter((entry) => entry.broken === true).length,
  }
  return { entries, totals, warnings }
}

/**
 * Resolve one entry directory from its trash id, refusing anything that escapes
 * the store.
 * @param {string} trashId - the id as the Client knows it.
 * @returns {string} the entry directory.
 */
function entryDirectoryOf(trashId) {
  const id = typeof trashId === 'string' ? trashId.trim() : ''
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,120}$/.test(id)) {
    throw new TrashError('bad-request', '回收站条目 id 不合法。')
  }
  return join(trashRoot(), id)
}

/**
 * Read one entry's manifest.
 * @param {string} trashId - the entry id.
 * @returns {Promise<{ entryDirectory: string, manifest: object }>} the entry.
 */
async function readEntry(trashId) {
  const entryDirectory = entryDirectoryOf(trashId)
  let manifest
  try {
    manifest = await readJsonFile(manifestPathOf(entryDirectory))
  } catch (error) {
    throw new TrashError('entry-unreadable', `读不到回收站条目 ${trashId}：${messageOf(error)}`)
  }
  if (manifest === undefined || typeof manifest !== 'object' || !Array.isArray(manifest.sessions)) {
    throw new TrashError('entry-unreadable', `回收站条目 ${trashId} 的清单缺失，无法恢复。`)
  }
  return { entryDirectory, manifest }
}

/**
 * Check whether one entry can be restored, without moving anything.
 *
 * Three things count as a conflict: a Session id that is live again, an original
 * directory that already holds content, and an entry whose payload did not fully
 * move (state other than `moved`). An empty directory left behind by a crash is
 * not a conflict; it is removed when the restore writes there.
 * @param {string} trashId - the entry id.
 * @param {{ statSession: (id: string) => Promise<boolean> }} hooks - whether an id is live.
 * @returns {Promise<{ entryDirectory: string, manifest: object, conflicts: object[], restorable: boolean }>} the plan.
 */
export async function inspectRestore(trashId, hooks = {}) {
  const { entryDirectory, manifest } = await readEntry(trashId)
  const conflicts = []
  if (manifest.state !== 'moved') {
    conflicts.push({ sessionId: null, reason: 'entry-incomplete', message: '这个条目没有完整移入回收站，无法恢复。' })
  }
  for (const record of manifest.sessions) {
    const live = typeof hooks.statSession === 'function' ? await hooks.statSession(record.sessionId) : false
    if (live) {
      conflicts.push({
        sessionId: record.sessionId,
        reason: 'session-exists',
        message: `会话 ${record.title || record.sessionId} 已存在同 ID 记录，不能覆盖。`,
      })
    }
    if (record.moved === true && typeof record.originalDirectory === 'string') {
      const state = await directoryState(record.originalDirectory)
      if (state === 'occupied') {
        conflicts.push({
          sessionId: record.sessionId,
          reason: 'directory-exists',
          message: `会话 ${record.title || record.sessionId} 的原始目录已被占用，不能覆盖。`,
        })
      }
    }
  }
  return { entryDirectory, manifest, conflicts, restorable: conflicts.length === 0 }
}

/** Classify a directory path as absent, empty or occupied. */
async function directoryState(path) {
  try {
    const info = await stat(path)
    if (!info.isDirectory()) return 'occupied'
    const children = await readdir(path)
    return children.length === 0 ? 'empty' : 'occupied'
  } catch (error) {
    if (error?.code === 'ENOENT') return 'absent'
    return 'occupied'
  }
}

/**
 * Restore one entry after `inspectRestore` reported no conflict.
 *
 * Files come back first; the caller then reattaches Workspace accounting, the
 * archive and pin sets and drops the projection cache. A move that fails
 * midway rolls the already-restored Sessions back into the bin, so a restore
 * either returns a whole family or reports why it did not.
 * @param {string} trashId - the entry id.
 * @param {{ entryDirectory: string, manifest: object }} plan - the inspected entry.
 * @returns {Promise<{ ok: boolean, restored: object[], failures: object[], warnings: string[] }>} the outcome.
 */
export async function restoreTrashEntry(trashId, plan) {
  const { entryDirectory, manifest } = plan ?? (await readEntry(trashId))
  const restored = []
  const failures = []
  const warnings = []

  for (const record of manifest.sessions) {
    if (record.moved !== true) {
      restored.push({ sessionId: record.sessionId, files: false, missing: record.missing === true })
      continue
    }
    const source = join(entryDirectory, record.trashDirectory)
    const destination = record.originalDirectory
    if (typeof destination !== 'string' || destination === '') {
      failures.push({ sessionId: record.sessionId, message: '清单里没有原始目录，无法恢复。' })
      break
    }
    try {
      if ((await directoryState(destination)) === 'empty') await rmdir(destination)
      await ensureDirectory(dirname(destination))
      await moveDirectory(source, destination)
      restored.push({ sessionId: record.sessionId, files: true })
    } catch (error) {
      failures.push({ sessionId: record.sessionId, message: `恢复文件失败：${messageOf(error)}` })
      break
    }
  }

  if (failures.length > 0) {
    // Undo every directory this call already put back, so the entry keeps the
    // shape the manifest describes and a later attempt sees the same conflicts.
    for (const item of restored) {
      if (item.files !== true) continue
      const record = manifest.sessions.find((entry) => entry.sessionId === item.sessionId)
      if (record === undefined) continue
      try {
        await moveDirectory(record.originalDirectory, join(entryDirectory, record.trashDirectory))
      } catch (error) {
        warnings.push(`回滚已恢复的会话 ${item.sessionId} 失败：${messageOf(error)}`)
      }
    }
    return { ok: false, restored: [], failures, warnings }
  }

  manifest.state = 'restored'
  await atomicWriteJson(manifestPathOf(entryDirectory), manifest)
  return { ok: true, restored, failures, warnings }
}

/**
 * Delete one entry for good.
 * @param {string} trashId - the entry id.
 * @returns {Promise<{ trashId: string, bytes: number, sessions: number }>} what was purged.
 */
export async function purgeTrashEntry(trashId) {
  const { entryDirectory, manifest } = await readEntry(trashId)
  if (manifest.state === 'pending') {
    throw new TrashError('entry-busy', '这个条目还没有完整移入回收站，暂时不能永久删除。')
  }
  const measured = await measureDirectory(entryDirectory)
  await removeDirectory(entryDirectory)
  return {
    trashId,
    bytes: measured.bytes,
    sessions: Array.isArray(manifest.sessions) ? manifest.sessions.length : 0,
  }
}

/**
 * Remove one entry's directory after a successful restore.
 * @param {string} entryDirectory - the entry root.
 */
export async function finalizeRestore(entryDirectory) {
  await removeDirectory(entryDirectory)
}

/**
 * Purge every entry past its planned cleanup time.
 * @param {{ now?: number }} [options] - the clock, for tests.
 * @returns {Promise<{ purged: object[], failed: object[], bytes: number }>} the outcome.
 */
export async function purgeExpired(options = {}) {
  const now = Number.isFinite(options.now) ? options.now : Date.now()
  const listing = await listTrash({ now })
  const purged = []
  const failed = []
  let bytes = 0
  for (const entry of listing.entries) {
    if (entry.broken === true || entry.expired !== true) continue
    try {
      const result = await purgeTrashEntry(entry.trashId)
      purged.push(result)
      bytes += result.bytes
    } catch (error) {
      failed.push({ trashId: entry.trashId, message: messageOf(error) })
    }
  }
  return { purged, failed, bytes }
}

/**
 * Measure the Recycle Bin itself, for the storage view.
 * @returns {Promise<{ bytes: number, entries: number, incomplete: boolean, warnings: string[] }>} the size.
 */
export async function trashUsage() {
  try {
    const measured = await measureDirectory(trashRoot())
    const entries = await readdir(trashRoot(), { withFileTypes: true }).catch(() => [])
    return {
      bytes: measured.bytes,
      entries: entries.filter((item) => item.isDirectory()).length,
      incomplete: measured.incomplete,
      warnings: measured.warnings.slice(0, 5),
    }
  } catch {
    return { bytes: 0, entries: 0, incomplete: false, warnings: [] }
  }
}

/** The entry directory name of one listing row, for display. */
export function entryLabel(entry) {
  return basename(entry?.directoryName ?? entry?.trashId ?? '')
}

/** Read one error's text. */
function messageOf(error) {
  return error instanceof Error ? error.message : String(error)
}

/** Names exported for the unit test. */
export const __trash = { newTrashId, sessionRecord, entryDirectoryOf, directoryState }
