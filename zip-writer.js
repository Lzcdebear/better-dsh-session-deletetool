/**
 * better-dsh-session-deletetool — a minimal, streaming ZIP writer.
 *
 * The plugin ships no dependencies and has no ZIP package to call, so backups
 * and family archives are written here. Only the two shapes the plugin needs are
 * implemented:
 *
 * - **STORE**, streamed. A file entry is read once, its CRC-32 is folded as the
 *   bytes pass through, and the sizes are declared after the data in a ZIP data
 *   descriptor (`flag` bit 3). That is what keeps a 200 MB session family from
 *   ever being held in memory: the writer holds one chunk at a time.
 *
 * Entries are written UTF-8 (`flag` bit 11), so Chinese session names survive.
 * ZIP64 is not implemented: the archive is refused when an entry or the whole
 * stream would cross 4 GiB, which is far beyond a session log.
 */
import { createReadStream, createWriteStream } from 'node:fs'
import { mkdir, stat } from 'node:fs/promises'
import { dirname } from 'node:path'
import { once } from 'node:events'

/** The stored size a plain ZIP field can hold; ZIP64 would be needed above it. */
const MAX_ENTRY_BYTES = 0xfffffff0

/** One CRC-32 table, shared by every entry. */
const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let index = 0; index < 256; index += 1) {
    let value = index
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1
    }
    table[index] = value >>> 0
  }
  return table
})()

/**
 * Fold one buffer into a running CRC-32.
 * @param {number} crc - the running value, 0 at the start.
 * @param {Buffer} buffer - the bytes.
 * @returns {number} the new running value.
 */
function crc32Update(crc, buffer) {
  let value = crc >>> 0
  for (let index = 0; index < buffer.length; index += 1) {
    value = CRC_TABLE[(value ^ buffer[index]) & 0xff] ^ (value >>> 8)
  }
  return value >>> 0
}

/** Finalize a running CRC-32 into the value a ZIP field stores. */
function crc32Final(crc) {
  return (crc ^ 0xffffffff) >>> 0
}

/**
 * Encode a timestamp in the DOS date/time pair ZIP stores.
 * @param {Date} date - the moment.
 * @returns {{ time: number, date: number }} the two 16-bit fields.
 */
function dosStamp(date) {
  const year = Math.max(1980, date.getFullYear())
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2)
  const day = ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate()
  return { time, date: day }
}

/** Write a chunk, waiting for drain when the stream's buffer is full. */
async function writeChunk(stream, chunk) {
  if (!stream.write(chunk)) await once(stream, 'drain')
}

/**
 * Normalize an entry name into ZIP's forward-slash form.
 * @param {string} name - the relative path.
 * @returns {string} the entry name, without a leading slash.
 */
export function zipEntryName(name) {
  return String(name ?? '').replace(/\\/g, '/').replace(/^\/+/, '')
}

/** Whether a name is safe to write into a ZIP (no absolute root, no traversal). */
function safeEntryName(name) {
  const normalized = zipEntryName(name)
  if (normalized === '' || normalized.endsWith('/')) return null
  const segments = normalized.split('/')
  if (segments.some((segment) => segment === '' || segment === '.' || segment === '..')) return null
  if (/^[A-Za-z]:/.test(normalized)) return null
  return normalized
}

/**
 * Write a ZIP archive to disk.
 *
 * Entries may be given as an array or an async iterable, so a caller can stream
 * a discovered file list instead of materializing it. Each entry is
 * `{ name, path?, data?, size?, mtime? }`: `path` reads from disk, `data` is a
 * Buffer or string.
 * @param {string} targetPath - the archive to create.
 * @param {AsyncIterable<object>|Iterable<object>} entries - the entries.
 * @param {{ signal?: AbortSignal }} [options] - cancellation.
 * @returns {Promise<{ path: string, bytes: number, entries: number, warnings: string[] }>} the report.
 */
export async function writeZip(targetPath, entries, options = {}) {
  await mkdir(dirname(targetPath), { recursive: true })
  const stream = createWriteStream(targetPath, { flags: 'w' })
  const central = []
  const warnings = []
  let offset = 0
  let count = 0
  const truncated = (chunk) => Buffer.from(chunk)

  const write = async (chunk) => {
    const buffer = truncated(chunk)
    await writeChunk(stream, buffer)
    offset += buffer.length
  }

  try {
    for await (const raw of entries) {
      if (options.signal?.aborted === true) throw new Error('导出已取消。')
      const entry = raw ?? {}
      const name = safeEntryName(entry.name)
      if (name === null) {
        warnings.push(`跳过一个非法条目名：${String(entry.name ?? '')}`)
        continue
      }

      let source = entry.data
      let size = 0
      let mtime = new Date()
      if (typeof source === 'string') source = Buffer.from(source, 'utf8')
      if (!Buffer.isBuffer(source)) {
        if (typeof entry.path !== 'string' || entry.path === '') {
          warnings.push(`条目 ${name} 没有内容，已跳过。`)
          continue
        }
        try {
          const info = await stat(entry.path)
          if (!info.isFile()) {
            warnings.push(`条目 ${name} 不是文件，已跳过。`)
            continue
          }
          size = info.size
          mtime = info.mtime
        } catch (error) {
          warnings.push(`读不到 ${name} 对应的文件：${error instanceof Error ? error.message : String(error)}`)
          continue
        }
      } else {
        size = source.length
      }
      if (size > MAX_ENTRY_BYTES) throw new Error(`条目 ${name} 超过 ZIP 单文件上限（4 GiB），无法打包。`)

      const stamp = dosStamp(mtime)
      const flags = 0x0008 | 0x0800
      const nameBuffer = Buffer.from(name, 'utf8')
      const localOffset = offset

      const localHeader = Buffer.alloc(30)
      localHeader.writeUInt32LE(0x04034b50, 0)
      localHeader.writeUInt16LE(20, 4)
      localHeader.writeUInt16LE(flags, 6)
      localHeader.writeUInt16LE(0, 8)
      localHeader.writeUInt16LE(stamp.time, 10)
      localHeader.writeUInt16LE(stamp.date, 12)
      localHeader.writeUInt32LE(0, 14)
      localHeader.writeUInt32LE(0, 18)
      localHeader.writeUInt32LE(0, 22)
      localHeader.writeUInt16LE(nameBuffer.length, 26)
      localHeader.writeUInt16LE(0, 28)
      await write(localHeader)
      await write(nameBuffer)

      const startedAt = offset
      // The CRC-32 register starts pre-seeded with all ones; folding starts from
      // that value and `crc32Final` applies the closing inversion.
      let crc = 0xffffffff
      if (Buffer.isBuffer(source)) {
        crc = crc32Update(crc, source)
        await write(source)
      } else {
        const reader = createReadStream(entry.path)
        for await (const chunk of reader) {
          const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
          crc = crc32Update(crc, buffer)
          await write(buffer)
          if (options.signal?.aborted === true) {
            reader.destroy()
            throw new Error('导出已取消。')
          }
        }
      }
      const finalCrc = crc32Final(crc)
      const written = offset - startedAt

      const descriptor = Buffer.alloc(16)
      descriptor.writeUInt32LE(0x08074b50, 0)
      descriptor.writeUInt32LE(finalCrc, 4)
      descriptor.writeUInt32LE(written, 8)
      descriptor.writeUInt32LE(written, 12)
      await write(descriptor)

      central.push({
        nameBuffer,
        flags,
        stamp,
        crc: finalCrc,
        size: written,
        localOffset,
      })
      count += 1
    }

    const centralStart = offset
    for (const entry of central) {
      const header = Buffer.alloc(46)
      header.writeUInt32LE(0x02014b50, 0)
      header.writeUInt16LE(0x0014, 4)
      header.writeUInt16LE(20, 6)
      header.writeUInt16LE(entry.flags, 8)
      header.writeUInt16LE(0, 10)
      header.writeUInt16LE(entry.stamp.time, 12)
      header.writeUInt16LE(entry.stamp.date, 14)
      header.writeUInt32LE(entry.crc, 16)
      header.writeUInt32LE(entry.size, 20)
      header.writeUInt32LE(entry.size, 24)
      header.writeUInt16LE(entry.nameBuffer.length, 28)
      header.writeUInt16LE(0, 30)
      header.writeUInt16LE(0, 32)
      header.writeUInt16LE(0, 34)
      header.writeUInt16LE(0, 36)
      header.writeUInt32LE(0, 38)
      header.writeUInt32LE(entry.localOffset, 42)
      await write(header)
      await write(entry.nameBuffer)
    }
    const centralSize = offset - centralStart

    const end = Buffer.alloc(22)
    end.writeUInt32LE(0x06054b50, 0)
    end.writeUInt16LE(0, 4)
    end.writeUInt16LE(0, 6)
    end.writeUInt16LE(count, 8)
    end.writeUInt16LE(count, 10)
    end.writeUInt32LE(centralSize, 12)
    end.writeUInt32LE(centralStart, 16)
    end.writeUInt16LE(0, 20)
    await write(end)
  } finally {
    await new Promise((resolve, reject) => {
      stream.end((error) => (error === undefined || error === null ? resolve() : reject(error)))
    })
  }

  const info = await stat(targetPath)
  return { path: targetPath, bytes: info.size, entries: count, warnings }
}

/**
 * List every regular file under one directory, as ZIP entries.
 *
 * Symbolic links are skipped: a link that points at an ancestor would otherwise
 * make the walk infinite, and a link out of the family would leak a foreign
 * file into the archive. A file that cannot be stat-ed is reported through
 * `onWarning` and left out.
 * @param {string} directory - the root directory.
 * @param {string} prefix - the entry-name prefix inside the archive.
 * @param {{ onWarning?: (message: string) => void, skip?: (relative: string) => boolean }} [options] - hooks.
 * @returns {Promise<Array<{ name: string, path: string, size: number }>>} the entries.
 */
export async function listDirectoryEntries(directory, prefix, options = {}) {
  const { readdir, lstat } = await import('node:fs/promises')
  const entries = []
  const walk = async (current, relative) => {
    let items
    try {
      items = await readdir(current, { withFileTypes: true })
    } catch (error) {
      options.onWarning?.(`读不到目录 ${current}：${error instanceof Error ? error.message : String(error)}`)
      return
    }
    for (const item of items) {
      const absolute = `${current}/${item.name}`
      const relativePath = relative === '' ? item.name : `${relative}/${item.name}`
      if (options.skip?.(relativePath) === true) continue
      if (item.isSymbolicLink()) continue
      if (item.isDirectory()) {
        await walk(absolute, relativePath)
        continue
      }
      if (!item.isFile()) continue
      try {
        const info = await lstat(absolute)
        entries.push({ name: `${prefix}/${relativePath}`, path: absolute, size: info.size })
      } catch (error) {
        options.onWarning?.(`读不到文件 ${absolute}：${error instanceof Error ? error.message : String(error)}`)
      }
    }
  }
  await walk(directory, '')
  return entries
}

/** Names exported for the unit test. */
export const __zip = { crc32Update, crc32Final, safeEntryName, dosStamp }
