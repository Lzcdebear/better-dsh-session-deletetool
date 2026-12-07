/**
 * better-dsh-session-deletetool — pre-delete backups.
 *
 * A backup is a ZIP of the Sessions' own artifact directories, plus one
 * `manifest.json` that says what the archive holds: original ids, titles, the
 * parent relation, every directory and its file list, and the version of the
 * writer that produced it. Nothing is re-parsed: the Session's files are streamed
 * straight into the archive, so a family of two hundred megabytes is never held
 * in memory and a Session whose log the backend cannot replay still backs up.
 *
 * A backup that fails throws. The caller (the delete path) turns that into a
 * refusal, which is the whole point: a delete that promised a backup must not
 * proceed when the archive is missing.
 */
import { readdir, stat } from 'node:fs/promises'
import { basename, join, relative } from 'node:path'
import { ensureDirectory, readSettings, backupsRoot } from './plugin-paths.js'
import { listDirectoryEntries, writeZip } from './zip-writer.js'
import { measureDirectory } from './fs-utils.js'

/** A backup refusal with a stable code. */
export class BackupError extends Error {
  constructor(code, message, details) {
    super(message)
    this.name = 'BackupError'
    this.code = code
    this.details = details ?? {}
  }
}

/** The manifest version this writer produces. */
export const BACKUP_MANIFEST_VERSION = 1

/** A filename stamp that sorts by time and never collides within a second. */
function stampOf(date) {
  const pad = (value) => String(value).padStart(2, '0')
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`
    + `-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
}

/** One file name safe for a ZIP entry. */
function safeSegment(value) {
  return String(value ?? '').replace(/[^\w.-]/g, '_').slice(0, 120)
}

/**
 * Resolve the directory a backup should be written to.
 * @param {string} configured - the setting's value, already validated.
 * @returns {string} the directory.
 */
export function backupDirectoryOf(configured) {
  return configured !== '' ? configured : backupsRoot()
}

/**
 * Create one ZIP backup.
 *
 * The archive holds three kinds of entry:
 *
 *   manifest.json                       what was backed up and why
 *   sessions/<id>/session-metadata.json the stored header and relation
 *   sessions/<id>/<original files>       the artifact directory, unchanged
 *
 * A Session with no located directory still contributes its metadata and is
 * marked `directoryMissing`, so a backup of a ghost Session is not an empty file.
 * @param {Array<object>} sessions - the Sessions to back up.
 * @param {{ directory?: string, label?: string, signal?: AbortSignal }} [options] - destination and cancellation.
 * @returns {Promise<object>} the backup report.
 */
export async function createBackup(sessions, options = {}) {
  if (!Array.isArray(sessions) || sessions.length === 0) {
    throw new BackupError('empty-selection', '没有可备份的会话。')
  }
  const settings = await readSettings()
  const directory = backupDirectoryOf(options.directory ?? settings.settings.backupDirectory)
  await ensureDirectory(directory)

  const createdAt = new Date()
  const slug = sessions.length === 1 ? safeSegment(sessions[0].sessionId) : `family-${sessions.length}`
  const target = join(directory, `session-backup-${stampOf(createdAt)}-${slug}.zip`)

  const manifest = {
    version: BACKUP_MANIFEST_VERSION,
    createdAt: createdAt.toISOString(),
    createdAtMs: createdAt.getTime(),
    generator: 'better-dsh-session-deletetool',
    label: typeof options.label === 'string' ? options.label.slice(0, 120) : '',
    sessions: [],
  }
  const warnings = []

  const entries = async function* entries() {
    for (const session of sessions) {
      let bytes = 0
      let files = []
      if (typeof session.directory === 'string' && session.directory !== '') {
        const measured = await measureDirectory(session.directory, { maxFiles: 5000 })
        bytes = measured.bytes
        files = measured.files.map((file) => file.path)
        if (measured.incomplete) warnings.push(...measured.warnings.slice(0, 3))
      }
      const record = {
        sessionId: session.sessionId,
        title: typeof session.title === 'string' ? session.title : '',
        kind: session.kind ?? 'root',
        parentId: typeof session.parentId === 'string' ? session.parentId : null,
        cwd: typeof session.header?.cwd === 'string' ? session.header.cwd : null,
        directory: typeof session.directory === 'string' ? session.directory : null,
        directoryMissing: typeof session.directory !== 'string',
        bytes,
        fileCount: files.length,
        files: files.slice(0, 200),
      }
      manifest.sessions.push(record)

      yield {
        name: `sessions/${safeSegment(session.sessionId)}/session-metadata.json`,
        data: `${JSON.stringify({
          session: session.header ?? null,
          relation: { kind: record.kind, parentId: record.parentId },
          backedUpAt: createdAt.toISOString(),
        }, null, 2)}\n`,
      }

      if (typeof session.directory === 'string' && session.directory !== '') {
        const listed = await listDirectoryEntries(session.directory, `sessions/${safeSegment(session.sessionId)}/files`, {
          onWarning: (message) => warnings.push(message),
          skip: (relativePath) => relativePath === 'manifest.json' && session.directory === directory,
        })
        for (const entry of listed) yield entry
      }
    }
    yield { name: 'manifest.json', data: `${JSON.stringify(manifest, null, 2)}\n` }
  }

  try {
    const written = await writeZip(target, entries(), { signal: options.signal })
    return {
      ok: true,
      path: written.path,
      bytes: written.bytes,
      entries: written.entries,
      sessions: manifest.sessions,
      warnings: [...warnings, ...written.warnings].slice(0, 20),
    }
  } catch (error) {
    throw new BackupError('backup-failed', `备份失败，已中止：${messageOf(error)}`, { path: target })
  }
}

/**
 * List the ZIP backups in one directory, newest first.
 *
 * A file that disappears between the listing and the stat is skipped: a backup
 * folder may be on a network drive, and one vanished file must not blank the
 * whole list.
 * @param {{ directory?: string }} [options] - the directory, or the plugin default.
 * @returns {Promise<{ directory: string, items: object[], bytes: number, incomplete: boolean, warnings: string[] }>} the listing.
 */
export async function listBackups(options = {}) {
  const settings = await readSettings()
  const directory = backupDirectoryOf(options.directory ?? settings.settings.backupDirectory)
  const items = []
  const warnings = []
  let bytes = 0
  let names
  try {
    names = await readdir(directory)
  } catch (error) {
    if (error?.code === 'ENOENT') {
      return { directory, items: [], bytes: 0, incomplete: false, warnings }
    }
    return { directory, items: [], bytes: 0, incomplete: true, warnings: [`读不到备份目录：${messageOf(error)}`] }
  }
  for (const name of names) {
    if (!name.toLowerCase().endsWith('.zip')) continue
    try {
      const info = await stat(join(directory, name))
      if (!info.isFile()) continue
      items.push({
        name,
        path: join(directory, name),
        bytes: info.size,
        createdAt: info.mtimeMs,
      })
      bytes += info.size
    } catch (error) {
      warnings.push(`读不到备份 ${name}：${messageOf(error)}`)
    }
  }
  items.sort((left, right) => right.createdAt - left.createdAt)
  return { directory, items, bytes, incomplete: warnings.length > 0, warnings }
}

/** A backup folder's own size, for the storage view. */
export async function backupsUsage(directory) {
  try {
    const measured = await measureDirectory(directory)
    return { directory, bytes: measured.bytes, files: measured.fileCount, incomplete: measured.incomplete, warnings: measured.warnings.slice(0, 5) }
  } catch {
    return { directory, bytes: 0, files: 0, incomplete: false, warnings: [] }
  }
}

/** The label a backup file carries in a list: its name, trimmed. */
export function backupLabel(item) {
  return basename(String(item?.name ?? ''))
}

/** Read one error's text. */
function messageOf(error) {
  return error instanceof Error ? error.message : String(error)
}

/** Names exported for the unit test. */
export const __backup = { stampOf, safeSegment, relative }
