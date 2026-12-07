/**
 * better-dsh-session-deletetool — filesystem helpers shared by the trash, the
 * backup writer and the storage scan.
 *
 * Three properties matter here:
 *
 * - **A move never half-happens silently.** `moveDirectory` renames when the two
 *   paths share a volume (the normal case, because both are under the Harness
 *   data root and this plugin's directory) and falls back to a copy-then-remove
 *   across volumes. The caller records each outcome, so a failed move is a
 *   reported failure rather than a missing directory.
 * - **Measuring does not follow links.** A symbolic link is skipped and counted
 *   as a warning, so a link pointing at an ancestor cannot turn a scan into an
 *   unbounded walk, and a link pointing outside the family cannot inflate it.
 * - **A scan can be cancelled between directories.** `signal` is checked at each
 *   directory boundary; a cancelled scan rejects with a stable message instead
 *   of returning a half count as if it were complete.
 */
import { cp, lstat, readdir, rename, rm, stat } from 'node:fs/promises'
import { basename, dirname } from 'node:path'

/** A scan refused to continue because the caller cancelled it. */
export class ScanCancelled extends Error {
  constructor() {
    super('扫描已取消。')
    this.name = 'ScanCancelled'
    this.code = 'scan-cancelled'
  }
}

/** Whether one entry name should be measured; the trash manifest is never content. */
function isSkipped(relative, skip) {
  if (typeof skip !== 'function') return false
  return skip(relative) === true
}

/**
 * Walk one directory and measure it.
 *
 * The result is exact bytes as `stat` reports them, not a block-size estimate:
 * the caller may present it as disk usage, and an estimate would be a lie in the
 * one place the user is deciding what to delete.
 * @param {string} directory - the directory to measure.
 * @param {{ signal?: AbortSignal, skip?: (relative: string) => boolean, maxFiles?: number }} [options] - hooks.
 * @returns {Promise<{ bytes: number, fileCount: number, directoryCount: number, files: Array<{ path: string, size: number, mtimeMs: number }>, incomplete: boolean, warnings: string[] }>} the measurement.
 */
export async function measureDirectory(directory, options = {}) {
  const files = []
  const warnings = []
  let bytes = 0
  let directoryCount = 0
  let incomplete = false
  const maxFiles = Number.isInteger(options.maxFiles) ? options.maxFiles : 50000

  const walk = async (current, relative) => {
    if (options.signal?.aborted === true) throw new ScanCancelled()
    let items
    try {
      items = await readdir(current, { withFileTypes: true })
    } catch (error) {
      incomplete = true
      warnings.push(`读不到目录 ${basename(current) || current}：${messageOf(error)}`)
      return
    }
    for (const item of items) {
      const absolute = `${current}/${item.name}`
      const relativePath = relative === '' ? item.name : `${relative}/${item.name}`
      if (isSkipped(relativePath, options.skip)) continue
      if (item.isSymbolicLink()) {
        incomplete = true
        warnings.push(`跳过符号链接 ${relativePath}`)
        continue
      }
      if (item.isDirectory()) {
        directoryCount += 1
        await walk(absolute, relativePath)
        continue
      }
      if (!item.isFile()) continue
      try {
        const info = await lstat(absolute)
        bytes += info.size
        files.push({ path: relativePath, size: info.size, mtimeMs: info.mtimeMs })
        if (files.length > maxFiles) {
          incomplete = true
          warnings.push(`文件数超过 ${maxFiles}，统计已截断。`)
          return
        }
      } catch (error) {
        incomplete = true
        warnings.push(`读不到文件 ${relativePath}：${messageOf(error)}`)
      }
    }
  }

  try {
    const info = await stat(directory)
    if (!info.isDirectory()) {
      return { bytes: 0, fileCount: 0, directoryCount: 0, files: [], incomplete: true, warnings: [`${directory} 不是目录。`] }
    }
  } catch (error) {
    return {
      bytes: 0,
      fileCount: 0,
      directoryCount: 0,
      files: [],
      incomplete: true,
      warnings: [`目录不存在：${messageOf(error)}`],
    }
  }

  try {
    await walk(directory, '')
  } catch (error) {
    if (error instanceof ScanCancelled) throw error
    incomplete = true
    warnings.push(messageOf(error))
  }
  return { bytes, fileCount: files.length, directoryCount, files, incomplete, warnings }
}

/**
 * Move one directory, renaming when possible and copying across volumes.
 * @param {string} source - the directory to move.
 * @param {string} destination - where it goes; must not exist.
 * @returns {Promise<{ method: 'rename'|'copy', bytes: number }>} how it moved.
 */
export async function moveDirectory(source, destination) {
  const info = await stat(source)
  if (!info.isDirectory()) throw new Error(`${source} 不是目录，无法移动。`)
  try {
    await rename(source, destination)
    return { method: 'rename', bytes: 0 }
  } catch (error) {
    if (error?.code !== 'EXDEV') throw error
    // A different volume cannot be renamed atomically. Copy first; the source is
    // removed only after the copy completed, so a failure leaves the original.
    const measured = await measureDirectory(source)
    await cp(source, destination, {
      recursive: true,
      force: false,
      errorOnExist: true,
      preserveTimestamps: true,
      verbatimSymlinks: true,
    })
    await rm(source, { recursive: true, force: true, maxRetries: 3 })
    return { method: 'copy', bytes: measured.bytes }
  }
}

/**
 * Copy one directory to a destination that must not exist.
 * @param {string} source - the directory.
 * @param {string} destination - the copy.
 */
export async function copyDirectory(source, destination) {
  await cp(source, destination, {
    recursive: true,
    force: false,
    errorOnExist: true,
    preserveTimestamps: true,
    verbatimSymlinks: true,
  })
}

/**
 * Remove a directory, tolerating absence and retrying a file still being closed.
 * @param {string} target - the directory.
 */
export async function removeDirectory(target) {
  await rm(target, { recursive: true, force: true, maxRetries: 4, retryDelay: 50 })
}

/** The parent directory a path sits in, or the path itself when it has none. */
export function parentOf(path) {
  return dirname(path) === path ? path : dirname(path)
}

/** Read one error's text. */
function messageOf(error) {
  return error instanceof Error ? error.message : String(error)
}

/** Names exported for the unit test. */
export const __fs = { isSkipped }
