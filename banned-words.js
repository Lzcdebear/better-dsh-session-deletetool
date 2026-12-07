/**
 * better-dsh-session-deletetool — the user's banned-word list.
 *
 * The list lives in one plain-text file the settings page names and opens:
 *
 *   <plugin-data>/banned-words.txt
 *
 * One entry per line. A blank line and a line starting with `#` are ignored.
 * `re:<pattern>` or `/pattern/flags` is a regular expression; anything else is a
 * literal word. Matching is case-insensitive and NFKC-normalized, so `ＡＢＣ`
 * and `abc` hit the same entry. The file is read on every export (it is small),
 * which means an edit takes effect without a restart.
 */
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { ensureDirectory, pluginDataRoot } from './plugin-paths.js'

/** The banned-word file's path. */
export function bannedWordsFile() {
  return join(pluginDataRoot(), 'banned-words.txt')
}

/** The file's starting content, so an empty list still explains itself. */
const TEMPLATE = `# 违禁词列表
# 每行一条。空行和 # 开头的行会被忽略。
# 纯文本：直接写词，例如 某某公司
# 正则：写成 re:模式，或 /模式/flags，例如 re:项目代号\\s*[A-Z]{3}
`

/**
 * Parse one line into a text word or a regular-expression source.
 * @param {string} line - the trimmed line.
 * @returns {{ kind: 'text'|'regex', value: string }|null} the entry.
 */
export function parseBannedLine(line) {
  const trimmed = line.trim()
  if (trimmed === '' || trimmed.startsWith('#')) return null
  if (trimmed.startsWith('re:')) return { kind: 'regex', value: trimmed.slice(3).trim() }
  if (trimmed.startsWith('/')) {
    const closing = trimmed.lastIndexOf('/')
    if (closing > 0) {
      // Flags are normalized by the matcher (always giu), so only the pattern
      // source is kept: a user's `i` flag cannot turn off normalization.
      return { kind: 'regex', value: trimmed.slice(1, closing) }
    }
  }
  return { kind: 'text', value: trimmed }
}

/**
 * Read the banned-word file.
 * @returns {Promise<{ file: string, raw: string, text: string[], regex: string[], warnings: string[] }>} the list.
 */
export async function readBannedWords() {
  const file = bannedWordsFile()
  let raw
  try {
    raw = await readFile(file, 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') return { file, raw: TEMPLATE, text: [], regex: [], warnings: [] }
    return { file, raw: '', text: [], regex: [], warnings: [`读取违禁词文件失败：${messageOf(error)}`] }
  }
  const text = []
  const regex = []
  const warnings = []
  for (const [index, line] of raw.split(/\r?\n/u).entries()) {
    const entry = parseBannedLine(line)
    if (entry === null) continue
    if (entry.kind === 'text') {
      text.push(entry.value)
      continue
    }
    try {
      // Validate here so an export never discovers a broken rule mid-file.
      new RegExp(entry.value, 'giu')
      regex.push(entry.value)
    } catch (error) {
      warnings.push(`第 ${index + 1} 行不是合法正则，已跳过：${messageOf(error)}`)
    }
  }
  return { file, raw, text, regex, warnings }
}

/**
 * Write the banned-word file and return the parsed list.
 * @param {string} raw - the new file content.
 * @returns {Promise<{ file: string, raw: string, text: string[], regex: string[], warnings: string[] }>} the list.
 */
export async function writeBannedWords(raw) {
  await ensureDirectory(pluginDataRoot())
  await writeFile(bannedWordsFile(), String(raw ?? ''), 'utf8')
  return readBannedWords()
}

/**
 * Write the template file when the plugin store is first used, so the settings
 * page always has a path that exists to open.
 * @returns {Promise<string>} the file path.
 */
export async function ensureBannedWordsFile() {
  await ensureDirectory(pluginDataRoot())
  try {
    await readFile(bannedWordsFile(), 'utf8')
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error
    await writeFile(bannedWordsFile(), TEMPLATE, 'utf8')
  }
  return bannedWordsFile()
}

/** Read one error's text. */
function messageOf(error) {
  return error instanceof Error ? error.message : String(error)
}

/** Names exported for the unit test. */
export const __banned = { parseBannedLine, TEMPLATE }
