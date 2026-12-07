/**
 * better-dsh-session-deletetool — the one session-management service.
 *
 * Every destructive path in the plugin funnels through this module, so a delete
 * started from the single dialog, the bulk dialog or the cleanup suggestions
 * cannot disagree about what a delete *is*:
 *
 * - `trashSessions` moves a validated family into the Recycle Bin, then detaches
 *   the Workspace account, the archive and pin membership and the projection
 *   checkpoint. Files first: if the move fails, no DSH record has changed.
 * - `restoreTrash` checks every conflict before moving a byte, then reattaches
 *   the Workspace, the archive and pin state and drops the stale cache so DSH
 *   rebuilds its fold on next read.
 * - `purgeTrash` removes an entry for good.
 * - `backupSessions` writes a ZIP before a delete; the caller aborts when it
 *   throws.
 * - `exportSessions` renders Markdown, HTML, JSON or a family ZIP, with the
 *   shared redaction pass applied to every format.
 *
 * The DSH-side writes here are the same calls the delete route has always made
 * (`detachSession`, `unarchiveSession`, `unpinSession`, `storageDomain`,
 * `api-session/removed`); what changes is *when* they run relative to the files.
 */
import { dirname } from 'node:path'
import {
  createBackup,
} from './backup-store.js'
import { detectCleanupCandidates, normalizePolicy } from './cleanup.js'
import {
  ExportError,
  loadTranscript,
  previewRedaction,
  writeExport,
} from './export-formats.js'
import { clearStorageCache, cachedMeasurement, scanSessionBatch, storagePlan } from './storage-scan.js'
import { readSettings } from './plugin-paths.js'
import {
  createTrashEntry,
  finalizeRestore,
  inspectRestore,
  listTrash,
  purgeExpired,
  purgeTrashEntry,
  restoreTrashEntry,
  TrashError,
} from './trash-store.js'

/** A refusal carrying a stable code and the HTTP status a route may use. */
export class ServiceError extends Error {
  constructor(status, code, message, details) {
    super(message)
    this.name = 'ServiceError'
    this.status = status
    this.code = code
    this.details = details ?? {}
  }
}

/** The Workspace a Session is accounted in, plus its registry-wide flags. */
function workspaceIndexOf(registry) {
  const map = new Map()
  if (registry === undefined || typeof registry.list !== 'function') return map
  const archived = new Set(
    registry.archivedSessionIds !== undefined ? Array.from(registry.archivedSessionIds, (id) => String(id)) : [],
  )
  const pinned = new Set(
    registry.pinnedSessionIds !== undefined ? Array.from(registry.pinnedSessionIds, (id) => String(id)) : [],
  )
  for (const workspace of registry.list()) {
    const ids = Array.isArray(workspace?.sessionIds) ? workspace.sessionIds : []
    for (const id of ids) {
      const key = String(id)
      if (map.has(key)) continue
      map.set(key, {
        workspaceId: String(workspace?.id ?? ''),
        path: String(workspace?.path ?? ''),
        index: ids.findIndex((entry) => String(entry) === key),
        archived: archived.has(key),
        pinned: pinned.has(key),
      })
    }
  }
  // A Session may be archived or pinned without a Workspace slot; its flags
  // still matter to a restore, so they are recorded on their own.
  for (const id of archived) {
    if (!map.has(id)) map.set(id, { workspaceId: '', path: '', index: -1, archived: true, pinned: false })
    else map.get(id).archived = true
  }
  for (const id of pinned) {
    if (!map.has(id)) map.set(id, { workspaceId: '', path: '', index: -1, archived: false, pinned: true })
    else map.get(id).pinned = true
  }
  return map
}

/** The artifact directory of one Session, through the persistence backend. */
function locateDirectory(persistence, header) {
  if (typeof persistence?.locate !== 'function') return undefined
  try {
    const location = persistence.locate(header)
    if (typeof location?.path === 'string' && location.path !== '') return dirname(location.path)
  } catch {
    return undefined
  }
  return undefined
}

/** Read a Session's header, or undefined when persistence holds none. */
async function headerOf(persistence, sessionId) {
  if (persistence === undefined || typeof persistence.stat !== 'function') return undefined
  try {
    const snapshot = await persistence.stat(sessionId)
    return snapshot?.header
  } catch {
    return undefined
  }
}

/**
 * Move a validated family into the Recycle Bin.
 *
 * The caller has already gathered the family and asked every Session about
 * running work: this step assumes the selection is safe to act on. Files move
 * first, DSH records second. Each Session is recorded with its header, its
 * located directory and its Workspace slot, so a restore can put the tree back
 * exactly where it was.
 * @param {object} ctx - Host Cordis context.
 * @param {Array<{ sessionId: string, kind?: string, parentId?: string, title?: string }>} targets - deepest first.
 * @param {{ retentionDays?: number, reason?: string, cleanCache?: boolean }} [options] - policy.
 * @returns {Promise<object>} the trash report.
 */
export async function trashSessions(ctx, targets, options = {}) {
  if (!Array.isArray(targets) || targets.length === 0) {
    throw new ServiceError(400, 'empty-selection', '没有要移入回收站的会话。')
  }
  const persistence = ctx.get('sessionPersistence')
  if (persistence === undefined || typeof persistence.stat !== 'function') {
    throw new ServiceError(503, 'persistence-unavailable', 'sessionPersistence is not mounted in this profile')
  }
  const settings = await readSettings()
  const registry = ctx.get('workspaceRegistry')
  const workspaces = workspaceIndexOf(registry)

  const records = []
  const refused = []
  for (const target of targets) {
    const header = await headerOf(persistence, target.sessionId)
    if (header === undefined) {
      refused.push({ sessionId: target.sessionId, message: '没有持久化记录，无法移入回收站。' })
      continue
    }
    const directory = locateDirectory(persistence, header)
    if (directory === undefined) {
      // A ghost Session has no directory to move; the entry still records it so
      // the DSH-side records can be restored later.
      records.push({
        sessionId: target.sessionId,
        header,
        title: target.title,
        kind: target.kind,
        parentId: target.parentId,
        directory: undefined,
        workspace: workspaces.get(target.sessionId) ?? null,
        archived: workspaces.get(target.sessionId)?.archived === true,
        pinned: workspaces.get(target.sessionId)?.pinned === true,
      })
      continue
    }
    records.push({
      sessionId: target.sessionId,
      header,
      title: target.title,
      kind: target.kind,
      parentId: target.parentId,
      directory,
      workspace: workspaces.get(target.sessionId) ?? null,
      archived: workspaces.get(target.sessionId)?.archived === true,
      pinned: workspaces.get(target.sessionId)?.pinned === true,
    })
  }

  if (refused.length > 0 && records.length === 0) {
    throw new ServiceError(409, 'nothing-trashable', '这些会话都没有持久化记录，无法移入回收站。', { refused })
  }

  let entry
  try {
    entry = await createTrashEntry(records, {
      retentionDays: options.retentionDays ?? settings.settings.trashRetentionDays,
      reason: options.reason,
    })
  } catch (error) {
    if (error instanceof TrashError) {
      throw new ServiceError(500, error.code, error.message, error.details)
    }
    throw error
  }

  // Files are already inside the bin. Everything below is a DSH-side record
  // change; a failure here leaves the Session recoverable and is reported, never
  // silently swallowed.
  const warnings = [...entry.manifest.warnings, ...refused.map((item) => `${item.sessionId}: ${item.message}`)]
  for (const record of entry.manifest.sessions) {
    await detachFromWorkspaces(ctx, record.sessionId, warnings)
    if (options.cleanCache !== false) await dropProjectionCheckpoint(ctx, record.sessionId, warnings)
    try {
      ctx.emit('api-session/removed', record.sessionId)
    } catch {
      // An event bus that refuses a removal event is not a failed delete.
    }
  }

  return {
    ok: true,
    mode: 'trash',
    trashId: entry.trashId,
    directory: entry.directory,
    purgeAfter: entry.manifest.purgeAfter,
    sessions: entry.manifest.sessions.map((record) => ({
      sessionId: record.sessionId,
      title: record.title,
      kind: record.kind,
      bytes: record.bytes,
      fileCount: record.fileCount,
      moved: record.moved,
      missing: record.missing,
    })),
    refused,
    warnings,
  }
}

/**
 * Remove every Workspace account and archive/pin membership for one Session.
 * @param {object} ctx - Host Cordis context.
 * @param {string} sessionId - the Session.
 * @param {string[]} warnings - collector.
 */
async function detachFromWorkspaces(ctx, sessionId, warnings) {
  const registry = ctx.get('workspaceRegistry')
  if (registry === undefined) {
    warnings.push('workspaceRegistry 未挂载，工作区记录没有改动。')
    return
  }
  try {
    if (typeof registry.list === 'function') {
      for (const workspace of registry.list()) {
        if (typeof workspace?.detachSession !== 'function') continue
        await workspace.detachSession(sessionId)
      }
    }
    if (typeof registry.unarchiveSession === 'function') await registry.unarchiveSession(sessionId)
    if (typeof registry.unpinSession === 'function') await registry.unpinSession(sessionId)
  } catch (error) {
    warnings.push(`清理工作区记录失败：${messageOf(error)}`)
  }
}

/**
 * Drop one Session's projection-cache record.
 * @param {object} ctx - Host Cordis context.
 * @param {string} sessionId - the Session.
 * @param {string[]} warnings - collector.
 * @returns {Promise<boolean>} whether a record was dropped.
 */
async function dropProjectionCheckpoint(ctx, sessionId, warnings) {
  const storageDomain = ctx.get('storageDomain')
  if (typeof storageDomain?.get !== 'function') return false
  try {
    const domain = storageDomain.get('session_projcache')
    const table = typeof domain?.table === 'function' ? domain.table('sessions') : undefined
    if (typeof table?.delete !== 'function') return false
    return (await table.delete(sessionId)) === true
  } catch (error) {
    warnings.push(`清理投影缓存失败：${messageOf(error)}`)
    return false
  }
}

/**
 * Restore one or more Recycle Bin entries.
 *
 * Every conflict is checked before the first move; a single conflict refuses the
 * whole request unless `force` is set, and even then nothing is overwritten —
 * `force` means "restore the entries that are not in conflict", not "overwrite".
 * @param {object} ctx - Host Cordis context.
 * @param {string[]} trashIds - the entries.
 * @param {{ force?: boolean }} [options] - conflict policy.
 * @returns {Promise<object>} the restore report.
 */
export async function restoreTrash(ctx, trashIds, options = {}) {
  if (!Array.isArray(trashIds) || trashIds.length === 0) {
    throw new ServiceError(400, 'empty-selection', '没有要恢复的回收站条目。')
  }
  const persistence = ctx.get('sessionPersistence')
  if (persistence === undefined || typeof persistence.stat !== 'function') {
    throw new ServiceError(503, 'persistence-unavailable', 'sessionPersistence is not mounted in this profile')
  }

  const plans = []
  const conflicts = []
  for (const trashId of trashIds) {
    let plan
    try {
      plan = await inspectRestore(trashId, {
        statSession: async (id) => (await headerOf(persistence, id)) !== undefined,
      })
    } catch (error) {
      conflicts.push({ trashId, sessionId: null, reason: 'unreadable', message: messageOf(error) })
      continue
    }
    if (plan.conflicts.length > 0) {
      conflicts.push(...plan.conflicts.map((entry) => ({ trashId, ...entry })))
      continue
    }
    plans.push(plan)
  }

  if (conflicts.length > 0 && options.force !== true) {
    return { ok: false, code: 'restore-conflict', conflicts, restored: [] }
  }

  const restored = []
  const warnings = []
  for (const plan of plans) {
    const outcome = await restoreTrashEntry(plan.manifest.trashId, plan)
    warnings.push(...outcome.warnings)
    if (!outcome.ok) {
      conflicts.push(...outcome.failures.map((entry) => ({
        trashId: plan.manifest.trashId,
        sessionId: entry.sessionId,
        reason: 'move-failed',
        message: entry.message,
      })))
      continue
    }
    for (const record of plan.manifest.sessions) {
      await reattachSession(ctx, plan.manifest, record, warnings)
    }
    await finalizeRestore(plan.entryDirectory)
    restored.push({
      trashId: plan.manifest.trashId,
      sessions: plan.manifest.sessions.map((record) => ({
        sessionId: record.sessionId,
        title: record.title,
        files: record.moved === true,
      })),
    })
  }

  if (restored.length === 0 && conflicts.length > 0) {
    return { ok: false, code: 'restore-failed', conflicts, restored, warnings }
  }
  return { ok: true, restored, conflicts, warnings }
}

/**
 * Put one restored Session back into its Workspace and archive/pin state.
 *
 * The files are already in place: the Session's header is readable again, so
 * `attachSession` can validate its cwd against the Workspace it came from. A
 * Workspace that no longer exists, or one whose path moved, is reported instead
 * of being recreated.
 * @param {object} ctx - Host Cordis context.
 * @param {object} manifest - the entry manifest.
 * @param {object} record - the manifest's per-Session record.
 * @param {string[]} warnings - collector.
 */
async function reattachSession(ctx, manifest, record, warnings) {
  const registry = ctx.get('workspaceRegistry')
  if (registry === undefined) return
  const workspaceInfo = record.workspace
  if (workspaceInfo !== null && typeof workspaceInfo?.workspaceId === 'string' && workspaceInfo.workspaceId !== '') {
    try {
      const workspaces = typeof registry.list === 'function' ? registry.list() : []
      const workspace = workspaces.find((entry) => String(entry?.id ?? '') === workspaceInfo.workspaceId)
      if (workspace === undefined) {
        warnings.push(`会话 ${record.sessionId} 原来的工作区已不存在，恢复后可能显示为未归类。`)
      } else if (typeof workspace.attachSession === 'function') {
        await workspace.attachSession(record.sessionId)
      }
    } catch (error) {
      warnings.push(`把会话 ${record.sessionId} 挂回工作区失败：${messageOf(error)}`)
    }
  }
  if (record.archived === true && typeof registry.archiveSession === 'function') {
    try {
      await registry.archiveSession(record.sessionId)
    } catch (error) {
      warnings.push(`恢复会话 ${record.sessionId} 的归档状态失败：${messageOf(error)}`)
    }
  } else if (record.pinned === true && typeof registry.pinSession === 'function') {
    try {
      await registry.pinSession(record.sessionId)
    } catch (error) {
      warnings.push(`恢复会话 ${record.sessionId} 的置顶状态失败：${messageOf(error)}`)
    }
  }
  // The cached fold was written for the old path/state; dropping it makes DSH
  // rebuild the projection on its next read instead of trusting a stale row.
  await dropProjectionCheckpoint(ctx, record.sessionId, warnings)
}

/**
 * Delete Recycle Bin entries permanently.
 * @param {object} ctx - Host Cordis context.
 * @param {string[]} trashIds - the entries.
 * @returns {Promise<object>} the purge report.
 */
export async function purgeTrash(ctx, trashIds) {
  if (!Array.isArray(trashIds) || trashIds.length === 0) {
    throw new ServiceError(400, 'empty-selection', '没有要永久删除的回收站条目。')
  }
  const purged = []
  const failed = []
  for (const trashId of trashIds) {
    try {
      purged.push(await purgeTrashEntry(trashId))
    } catch (error) {
      failed.push({ trashId, code: error instanceof TrashError ? error.code : 'purge-failed', message: messageOf(error) })
    }
  }
  return { ok: failed.length === 0, purged, failed }
}

/**
 * List the Recycle Bin without deleting anything.
 *
 * Opening the bin never purges. The answer carries the entries, the number that
 * are already past their retention (`upcomingCount`), and a short list of those
 * entries, so the Cleanup tab can say what *would* go and the bin can offer one
 * explicit "purge expired" press. This is the fix for the 0.8.0 behaviour where
 * opening the bin ran the purge and then reported its partial failures as an
 * HTTP 200 with an error line.
 * @param {object} ctx - Host Cordis context.
 * @param {{ autoCleanup?: boolean }} [options] - override the setting for display.
 * @returns {Promise<object>} the listing plus the upcoming set.
 */
export async function trashOverview(ctx, options = {}) {
  const settings = await readSettings()
  let listing
  try {
    listing = await listTrash()
  } catch (error) {
    throw new ServiceError(500, error?.code ?? 'trash-unreadable', messageOf(error))
  }
  const autoCleanup = options.autoCleanup ?? settings.settings.autoCleanup
  const upcoming = listing.entries
    .filter((entry) => entry.broken !== true && entry.expired === true)
    .map((entry) => ({
      trashId: entry.trashId,
      title: entry.sessions?.[0]?.title ?? entry.trashId,
      deletedAt: entry.deletedAt,
      purgeAfter: entry.purgeAfter,
      totalBytes: entry.totalBytes,
      totalSessions: entry.totalSessions,
    }))
  return {
    ok: true,
    ...listing,
    retentionDays: settings.settings.trashRetentionDays,
    autoCleanup,
    upcoming,
    upcomingCount: upcoming.length,
    settingsNotes: settings.notes,
  }
}

/**
 * Purge every expired entry now, on the user's explicit press.
 * @returns {Promise<{ ok: boolean, purged: object[], failed: object[], bytes: number }>} the outcome.
 */
export async function purgeExpiredTrash() {
  return purgeExpired()
}

/**
 * Write a ZIP backup for a delete that has not started yet.
 * @param {object} ctx - Host Cordis context.
 * @param {Array<{ sessionId: string, title?: string, kind?: string, parentId?: string }>} targets - the Sessions.
 * @param {{ directory?: string, label?: string }} [options] - destination.
 * @returns {Promise<object>} the backup report.
 */
export async function backupSessions(ctx, targets, options = {}) {
  if (!Array.isArray(targets) || targets.length === 0) {
    throw new ServiceError(400, 'empty-selection', '没有要备份的会话。')
  }
  const persistence = ctx.get('sessionPersistence')
  if (persistence === undefined || typeof persistence.stat !== 'function') {
    throw new ServiceError(503, 'persistence-unavailable', 'sessionPersistence is not mounted in this profile')
  }
  const sessions = []
  for (const target of targets) {
    const header = await headerOf(persistence, target.sessionId)
    if (header === undefined) {
      throw new ServiceError(404, 'session-not-found', `找不到会话 ${target.sessionId} 的持久化记录，备份无法完成。`)
    }
    sessions.push({
      sessionId: target.sessionId,
      header,
      title: target.title,
      kind: target.kind,
      parentId: target.parentId,
      directory: locateDirectory(persistence, header),
    })
  }
  return createBackup(sessions, { directory: options.directory, label: options.label })
}

/**
 * Export one or more Sessions in the requested format.
 * @param {object} ctx - Host Cordis context.
 * @param {Array<{ sessionId: string }>} targets - the Sessions, parent first.
 * @param {{ format?: string, redact?: boolean, includeFiles?: boolean, directory?: string }} [options] - export choices.
 * @returns {Promise<object>} the written files and the redaction report.
 */
export async function exportSessions(ctx, targets, options = {}) {
  if (!Array.isArray(targets) || targets.length === 0) {
    throw new ServiceError(400, 'empty-selection', '没有要导出的会话。')
  }
  const transcripts = []
  for (const target of targets) {
    try {
      const transcript = await loadTranscript(ctx, target.sessionId)
      const header = transcript.header
      transcript.directory = locateDirectory(ctx.get('sessionPersistence'), header)
      transcripts.push(transcript)
    } catch (error) {
      if (error instanceof ExportError) throw new ServiceError(404, error.code, error.message)
      throw error
    }
  }
  const settings = await readSettings()
  const redact = options.redact ?? settings.settings.redaction.enabled
  try {
    return await writeExport(transcripts, {
      format: options.format,
      directory: options.directory,
      redact,
      includeFiles: options.includeFiles,
    })
  } catch (error) {
    if (error instanceof ExportError) throw new ServiceError(500, error.code, error.message)
    throw error
  }
}

/**
 * Preview a redacted export of one Session.
 * @param {object} ctx - Host Cordis context.
 * @param {string} sessionId - the Session.
 * @returns {Promise<object>} the preview.
 */
export async function previewSessionRedaction(ctx, sessionId) {
  let transcript
  try {
    transcript = await loadTranscript(ctx, sessionId)
  } catch (error) {
    throw new ServiceError(404, error.code ?? 'read-failed', messageOf(error))
  }
  return previewRedaction(transcript)
}

/**
 * The storage view: the index plus the plugin's own store sizes.
 * @param {object} ctx - Host Cordis context.
 * @returns {Promise<object>} the plan.
 */
export async function storageOverview(ctx) {
  const plan = await storagePlan(ctx)
  if (plan.ok !== true) throw new ServiceError(503, 'query-unavailable', plan.message ?? '读不到会话列表。')
  return plan
}

/**
 * Measure one batch of Sessions.
 * @param {object} ctx - Host Cordis context.
 * @param {string[]} ids - this batch.
 * @param {{ fresh?: boolean }} [options] - refresh the cache.
 * @returns {Promise<object>} the batch result.
 */
export async function storageBatch(ctx, ids, options = {}) {
  return scanSessionBatch(ctx, ids, { fresh: options.fresh === true })
}

/** Forget every cached measurement. */
export function refreshStorage() {
  clearStorageCache()
}

/**
 * Cleanup suggestions over measured rows, without deleting anything.
 *
 * Rows come from the scan the storage view already ran; a Session that was never
 * measured is listed as `needsScan` rather than guessed at.
 * @param {object} ctx - Host Cordis context.
 * @param {string[]} ids - the Sessions to consider.
 * @param {{ policy?: object }} [options] - the suggestion policy.
 * @returns {Promise<object>} the suggestions.
 */
export async function cleanupSuggestions(ctx, ids, options = {}) {
  const query = ctx.get('sessionQuery')
  if (query === undefined || typeof query.listSessions !== 'function') {
    throw new ServiceError(503, 'query-unavailable', 'sessionQuery 不可用。')
  }
  const registry = ctx.get('workspaceRegistry')
  const archived = new Set(
    registry?.archivedSessionIds !== undefined
      ? Array.from(registry.archivedSessionIds, (id) => String(id))
      : [],
  )
  const wanted = Array.isArray(ids) && ids.length > 0 ? new Set(ids.map((id) => String(id))) : null
  const records = await query.listSessions()
  const headers = []
  for (const record of records ?? []) {
    const header = record?.header
    if (header === undefined || typeof header.id !== 'string') continue
    if (wanted !== null && !wanted.has(header.id)) continue
    headers.push(header)
  }
  // Titles come from the same snapshots the sidebar reads; without this the
  // cleanup list named every candidate by its raw Session id.
  const titles = new Map()
  if (typeof query.readTitleSnapshots === 'function') {
    try {
      const results = await query.readTitleSnapshots(headers.map((header) => header.id))
      for (const result of results ?? []) {
        if (result?.status !== 'fulfilled') continue
        const id = result.value?.session?.id
        const title = result.value?.title?.title
        if (typeof id === 'string' && typeof title === 'string' && title.trim() !== '') titles.set(id, title.trim())
      }
    } catch {
      // A profile without title snapshots still has the header and the directory.
    }
  }
  const rows = []
  const needsScan = []
  for (const header of headers) {
    const measured = cachedMeasurement(header.id)
    if (measured === undefined) {
      needsScan.push(header.id)
      continue
    }
    const titled = titles.get(header.id) ?? (typeof header.title === 'string' ? header.title.trim() : '')
    rows.push({
      id: header.id,
      title: titled !== '' ? titled : directoryNameOf(header.cwd),
      kind: header.origin === 'subagent' ? 'subagent' : typeof header.parentSession === 'string' ? 'derived' : 'root',
      parentId: typeof header.parentSession === 'string' ? header.parentSession : null,
      bytes: measured.bytes,
      archived: archived.has(header.id),
      lastActivityMs: measured.lastActivityMs ?? null,
    })
  }
  const result = detectCleanupCandidates(rows, { policy: options.policy })
  return {
    ...result,
    needsScan,
    policy: normalizePolicy(options.policy),
  }
}

/** The last segment of a project directory, used when a Session has no title. */
function directoryNameOf(path) {
  if (typeof path !== 'string' || path === '') return ''
  const parts = path.split(/[\\/]/).filter((part) => part !== '')
  return parts.length === 0 ? '' : parts[parts.length - 1]
}

/** Read one error's text. */
function messageOf(error) {
  return error instanceof Error ? error.message : String(error)
}

/** Names exported for the unit test. */
export const __service = { workspaceIndexOf, locateDirectory, headerOf }
