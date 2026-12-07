/**
 * better-dsh-session-deletetool — session export renderers.
 *
 * The transcript is read through `sessionQuery.readSession`, the same
 * replay-validated snapshot the usage fold uses: the plugin never parses a
 * compressed log itself and never writes one. Three formats come out of that
 * single read:
 *
 * - **Markdown** — chronological, user text quoted, assistant text as written,
 *   tool calls in a collapsible block with their arguments and result, one
 *   timestamp per message.
 * - **HTML** — the same tree rendered into one self-contained document: no
 *   network fetch, no font, no script, so it opens offline from a USB stick.
 * - **JSON** — the raw logical events, kept whole. Nothing is dropped, and the
 *   fields this plugin adds sit beside them rather than replacing any of them.
 *
 * Redaction is the last step before a file is written. Markdown and HTML are
 * masked as text; JSON is masked as a value tree, so an escaped Windows path is
 * still one backslash when the rules see it. The findings travel back to the
 * caller and never contain a matched value.
 */
import { rename, rm, stat, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { ensureDirectory, exportsRoot, readSettings, validateOutputDirectory } from './plugin-paths.js'
import { readBannedWords } from './banned-words.js'
import { createRedactor, describeFindings, describeResidual } from './redact.js'
import { listDirectoryEntries, writeZip } from './zip-writer.js'

/** An export refusal with a stable code. */
export class ExportError extends Error {
  constructor(code, message, details) {
    super(message)
    this.name = 'ExportError'
    this.code = code
    this.details = details ?? {}
  }
}

/** The metadata this export format version records. */
export const EXPORT_VERSION = 1

/** One Session's display kind from its stored header. */
export function kindOfHeader(header) {
  if (header?.origin === 'subagent') return 'subagent'
  if (typeof header?.parentSession === 'string' && header.parentSession !== '') return 'derived'
  return 'root'
}

/** The label an export prints for one kind. */
const KIND_LABELS = { root: '主会话', subagent: '子智能体', derived: '派生会话' }

/** One title from the last `session/title` event in a log. */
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

/** The first and last event time in a log. */
function spanOfEvents(events) {
  let first = null
  let last = null
  for (const event of events) {
    const time = typeof event?.time === 'number' && event.time > 0 ? event.time : null
    if (time === null) continue
    if (first === null) first = time
    last = time
  }
  return { first, last }
}

/** Format one millisecond timestamp the way the exports print it. */
export function formatTime(value) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return ''
  const date = new Date(value)
  const pad = (part) => String(part).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} `
    + `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

/**
 * Read one Session for export.
 * @param {object} ctx - Host Cordis context.
 * @param {string} sessionId - the Session.
 * @returns {Promise<object>} the transcript model.
 */
export async function loadTranscript(ctx, sessionId) {
  const query = ctx.get('sessionQuery')
  if (query === undefined || typeof query.readSession !== 'function') {
    throw new ExportError('query-unavailable', 'sessionQuery 不可用，读不到会话内容。')
  }
  let snapshot
  try {
    snapshot = await query.readSession(sessionId)
  } catch (error) {
    throw new ExportError('read-failed', `读不到会话 ${sessionId} 的日志：${messageOf(error)}`)
  }
  const events = Array.isArray(snapshot?.events) ? snapshot.events : []
  const header = snapshot?.session ?? await headerOf(ctx, sessionId)
  if (header === undefined || header === null) {
    throw new ExportError('session-not-found', `找不到会话 ${sessionId} 的持久化记录。`)
  }
  const inherited = Number.isInteger(snapshot?.inheritedEventCount) ? snapshot.inheritedEventCount : 0
  const span = spanOfEvents(events)
  return {
    sessionId,
    header,
    events,
    inheritedEventCount: inherited,
    title: titleOfEvents(events) || directoryTitle(header) || sessionId,
    kind: kindOfHeader(header),
    parentId: typeof header.parentSession === 'string' ? header.parentSession : null,
    cwd: typeof header.cwd === 'string' ? header.cwd : null,
    createdAt: typeof header.createdAt === 'number' ? header.createdAt : null,
    span,
  }
}

/** The stored header for a Session the snapshot did not carry. */
async function headerOf(ctx, sessionId) {
  const persistence = ctx.get('sessionPersistence')
  if (persistence === undefined || typeof persistence.stat !== 'function') return undefined
  try {
    const snapshot = await persistence.stat(sessionId)
    return snapshot?.header
  } catch {
    return undefined
  }
}

/** The final segment of a project directory, used when no title exists. */
function directoryTitle(header) {
  if (typeof header?.cwd !== 'string') return ''
  const trimmed = header.cwd.replace(/[\\/]+$/, '')
  return trimmed.slice(Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\')) + 1)
}

/** Visible text of one content block array, as the Session log stores it. */
function visibleContent(content) {
  if (!Array.isArray(content)) return ''
  const parts = []
  for (const block of content) {
    switch (block?.type) {
      case 'text':
        if (typeof block.text === 'string' && block.text !== '') parts.push(block.text)
        break
      case 'image':
        parts.push(`[图片：${attachmentName(block.attachment)}]`)
        break
      case 'file':
        parts.push(`[文件：${attachmentName(block.attachment)}]`)
        break
      default:
        break
    }
  }
  return parts.join('\n\n')
}

/** A label for an attachment, preferring its name. */
function attachmentName(attachment) {
  return typeof attachment?.name === 'string' && attachment.name !== '' ? attachment.name : '未命名附件'
}

/**
 * Group events into turns for rendering.
 *
 * The shape follows the Harness' own Markdown converter: a turn starts at
 * `turn/start`, ends at `turn/end`, and the user message, assistant text and
 * tool calls inside it become segments. Events the log records for bookkeeping
 * (`surfaceOp` other than `append`) are skipped, as are inherited prefixes
 * only when the caller asked for a family view.
 * @param {object[]} events - the logical events.
 * @param {number} fromIndex - where to start (the inherited prefix ends here).
 * @returns {object[]} the turns.
 */
export function collectTurns(events, fromIndex = 0) {
  const turns = []
  let current = null
  const begin = () => {
    current = { segments: [], calls: new Map() }
    turns.push(current)
    return current
  }
  const active = () => current ?? begin()
  for (let index = Math.max(0, fromIndex); index < events.length; index += 1) {
    const event = events[index]
    if (event === null || typeof event !== 'object') continue
    switch (event.type) {
      case 'turn/start':
        begin()
        break
      case 'turn/end':
        current = null
        break
      case 'user/message': {
        if (event.surfaceOp !== 'append') break
        if (event.data?.source?.kind !== 'user') break
        const text = visibleContent(event.data?.content)
        if (text !== '') {
          active().segments.push({ kind: 'user', text, time: event.time ?? null })
        }
        break
      }
      case 'assistant/message': {
        if (event.surfaceOp !== 'append') break
        const message = event.data?.message
        const text = visibleContent(message?.content)
        const toolCalls = Array.isArray(message?.content)
          && message.content.some((block) => block?.type === 'tool-call')
        if (text.trim() !== '') active().segments.push({ kind: 'assistant', text, toolCalls, time: event.time ?? null })
        break
      }
      case 'tool/call': {
        const turn = active()
        const entry = {
          kind: 'tool',
          name: typeof event.data?.name === 'string' ? event.data.name : 'unknown',
          arguments: typeof event.data?.arguments === 'string' ? event.data.arguments : '',
          result: undefined,
          time: event.time ?? null,
        }
        turn.segments.push(entry)
        turn.calls.set(String(event.data?.callId ?? ''), entry)
        break
      }
      case 'tool/result': {
        if (event.surfaceOp !== 'append') break
        const turn = active()
        const callId = String(event.data?.message?.toolCallId ?? '')
        let entry = turn.calls.get(callId)
        if (entry === undefined) {
          entry = { kind: 'tool', name: 'unknown', arguments: '', result: undefined, time: event.time ?? null }
          turn.segments.push(entry)
          turn.calls.set(callId, entry)
        }
        entry.result = {
          text: visibleContent(event.data?.message?.content),
          isError: event.data?.message?.isError === true,
          reason: typeof event.data?.error?.reason === 'string' ? event.data.error.reason : undefined,
        }
        break
      }
      default:
        break
    }
  }
  return turns.filter((turn) => turn.segments.length > 0)
}

/**
 * Render one transcript as Markdown.
 * @param {object} transcript - the loaded transcript.
 * @param {{ includeInherited?: boolean, timestamped?: boolean }} [options] - rendering choices.
 * @returns {string} the Markdown.
 */
export function renderMarkdown(transcript, options = {}) {
  const includeInherited = options.includeInherited === true
  const start = includeInherited ? 0 : Math.max(0, transcript.inheritedEventCount ?? 0)
  const lines = []
  lines.push(`# ${transcript.title}`)
  lines.push('')
  lines.push(`- 会话 ID：\`${transcript.sessionId}\``)
  lines.push(`- 类型：${KIND_LABELS[transcript.kind] ?? transcript.kind}`)
  if (transcript.parentId !== null) lines.push(`- 父会话：\`${transcript.parentId}\``)
  if (transcript.cwd !== null) lines.push(`- 项目目录：\`${transcript.cwd}\``)
  if (transcript.span.first !== null) {
    lines.push(`- 时间范围：${formatTime(transcript.span.first)} — ${formatTime(transcript.span.last)}`)
  }
  lines.push(`- 事件数：${transcript.events.length}${start > 0 ? `（跳过继承前缀 ${start} 条）` : ''}`)
  lines.push('')
  lines.push('---')
  lines.push('')

  for (const turn of collectTurns(transcript.events, start)) {
    for (const segment of turn.segments) {
      const time = options.timestamped === false ? '' : formatTime(segment.time)
      if (segment.kind === 'user') {
        lines.push(`### 用户${time === '' ? '' : ` · ${time}`}`)
        lines.push('')
        lines.push(quoteText(segment.text))
        lines.push('')
        continue
      }
      if (segment.kind === 'assistant') {
        lines.push(`### 助手${time === '' ? '' : ` · ${time}`}`)
        lines.push('')
        lines.push(segment.text.trim())
        lines.push('')
        continue
      }
      lines.push(`### 工具调用 \`${segment.name}\`${time === '' ? '' : ` · ${time}`}`)
      lines.push('')
      if (segment.arguments !== '') lines.push(fenced(prettyJson(segment.arguments), 'json'))
      else lines.push('_没有参数_')
      lines.push('')
      lines.push('<details><summary>调用结果</summary>')
      lines.push('')
      lines.push(renderToolResult(segment.result))
      lines.push('')
      lines.push('</details>')
      lines.push('')
    }
  }
  return `${lines.join('\n').trimEnd()}\n`
}

/** Render one tool result as Markdown body text. */
function renderToolResult(result) {
  if (result === undefined) return '_没有记录结果_'
  if (typeof result.reason === 'string' && result.reason !== '') {
    return `错误：${result.reason}${result.text === '' ? '' : `\n\n${fenced(result.text)}`}`
  }
  if (result.isError === true) return `失败${result.text === '' ? '' : `\n\n${fenced(result.text)}`}`
  if (result.text === '') return '_没有输出_'
  return fenced(result.text)
}

/** Quote one message body the way a transcript reads. */
function quoteText(text) {
  const normalized = String(text).replace(/\r\n?/g, '\n').replace(/\n+$/, '')
  return normalized.split('\n').map((line) => (line === '' ? '>' : `> ${line}`)).join('\n')
}

/** A code fence that does not collide with the content's own backticks. */
function fenced(text, language = '') {
  const content = String(text).replace(/\n+$/, '')
  let longest = 0
  for (const match of content.matchAll(/`+/g)) longest = Math.max(longest, match[0].length)
  const fence = '`'.repeat(Math.max(3, longest + 1))
  return `${fence}${language}\n${content}\n${fence}`
}

/** Pretty-print a tool argument string when it is JSON, else return it. */
function prettyJson(text) {
  try {
    return JSON.stringify(JSON.parse(text), null, 2)
  } catch {
    return text
  }
}

/** Escape text for an HTML text node or attribute. */
function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/**
 * Render one transcript as a self-contained HTML document.
 * @param {object} transcript - the loaded transcript.
 * @param {{ includeInherited?: boolean }} [options] - rendering choices.
 * @returns {string} the HTML.
 */
export function renderHtml(transcript, options = {}) {
  const includeInherited = options.includeInherited === true
  const start = includeInherited ? 0 : Math.max(0, transcript.inheritedEventCount ?? 0)
  const body = []
  body.push('<header class="doc-head">')
  body.push(`<h1>${escapeHtml(transcript.title)}</h1>`)
  body.push('<dl class="meta">')
  body.push(`<dt>会话 ID</dt><dd><code>${escapeHtml(transcript.sessionId)}</code></dd>`)
  body.push(`<dt>类型</dt><dd>${escapeHtml(KIND_LABELS[transcript.kind] ?? transcript.kind)}</dd>`)
  if (transcript.parentId !== null) body.push(`<dt>父会话</dt><dd><code>${escapeHtml(transcript.parentId)}</code></dd>`)
  if (transcript.cwd !== null) body.push(`<dt>项目目录</dt><dd><code>${escapeHtml(transcript.cwd)}</code></dd>`)
  if (transcript.span.first !== null) {
    body.push(`<dt>时间范围</dt><dd>${escapeHtml(formatTime(transcript.span.first))} — ${escapeHtml(formatTime(transcript.span.last))}</dd>`)
  }
  body.push(`<dt>事件数</dt><dd>${transcript.events.length}${start > 0 ? `（跳过继承前缀 ${start} 条）` : ''}</dd>`)
  body.push('</dl>')
  body.push('</header>')

  body.push('<main class="transcript">')
  for (const turn of collectTurns(transcript.events, start)) {
    body.push('<section class="turn">')
    for (const segment of turn.segments) {
      const time = formatTime(segment.time)
      if (segment.kind === 'user') {
        body.push(`<article class="msg user"><div class="msg-head"><span class="who">用户</span>${time === '' ? '' : `<time>${escapeHtml(time)}</time>`}</div><pre class="body">${escapeHtml(segment.text)}</pre></article>`)
        continue
      }
      if (segment.kind === 'assistant') {
        body.push(`<article class="msg assistant"><div class="msg-head"><span class="who">助手</span>${time === '' ? '' : `<time>${escapeHtml(time)}</time>`}</div><pre class="body">${escapeHtml(segment.text)}</pre></article>`)
        continue
      }
      body.push('<article class="msg tool">')
      body.push(`<div class="msg-head"><span class="who">工具 <code>${escapeHtml(segment.name)}</code></span>${time === '' ? '' : `<time>${escapeHtml(time)}</time>`}</div>`)
      if (segment.arguments !== '') body.push(`<pre class="args">${escapeHtml(prettyJson(segment.arguments))}</pre>`)
      body.push(`<details class="result"><summary>调用结果</summary><pre>${escapeHtml(renderToolResultPlain(segment.result))}</pre></details>`)
      body.push('</article>')
    }
    body.push('</section>')
  }
  body.push('</main>')

  return '<!doctype html>\n<html lang="zh-CN">\n<head>\n<meta charset="utf-8">\n'
    + '<meta name="viewport" content="width=device-width, initial-scale=1">\n'
    + `<title>${escapeHtml(transcript.title)}</title>\n`
    + `<style>\n${HTML_STYLE}\n</style>\n</head>\n<body>\n${body.join('\n')}\n</body>\n</html>\n`
}

/** A plain-text rendering of one tool result, for the HTML body. */
function renderToolResultPlain(result) {
  if (result === undefined) return '没有记录结果'
  if (typeof result.reason === 'string' && result.reason !== '') {
    return `错误：${result.reason}${result.text === '' ? '' : `\n\n${result.text}`}`
  }
  if (result.isError === true) return `失败${result.text === '' ? '' : `\n\n${result.text}`}`
  if (result.text === '') return '没有输出'
  return result.text
}

/** The one stylesheet the HTML export carries: no font fetch, no script. */
const HTML_STYLE = `:root{color-scheme:light dark}
*{box-sizing:border-box}
body{margin:0;padding:28px 20px 60px;font:15px/1.7 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;background:#f6f7f9;color:#1f2328}
main,header{max-width:860px;margin:0 auto}
header{background:#fff;border:1px solid #e4e6eb;border-radius:14px;padding:18px 22px;margin-bottom:18px}
h1{font-size:22px;line-height:1.35;margin:0 0 12px;word-break:break-word}
dl.meta{margin:0;display:grid;grid-template-columns:88px 1fr;gap:4px 12px;font-size:13px;color:#57606a}
dl.meta dt{color:#8b949e}
dl.meta dd{margin:0;word-break:break-all}
code{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:12.5px;background:#eef1f4;border-radius:5px;padding:1px 5px}
.turn{border-left:3px solid #e4e6eb;padding-left:14px;margin:0 0 26px}
.msg{margin:0 0 14px}
.msg-head{display:flex;align-items:baseline;gap:10px;font-size:12.5px;margin-bottom:4px}
.who{font-weight:600;color:#0950c4}
.msg.user .who{color:#8a5a00}
.msg.tool .who{color:#5b6b7c}
time{color:#8b949e;font-size:11.5px}
pre.body{margin:0;white-space:pre-wrap;word-break:break-word;background:#fff;border:1px solid #e4e6eb;border-radius:10px;padding:10px 12px;font:inherit}
pre.args{margin:6px 0;white-space:pre-wrap;word-break:break-word;background:#eef1f4;border-radius:8px;padding:8px 10px;font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:12px;max-height:420px;overflow:auto}
details.result{margin-top:6px;border:1px dashed #d5d9e0;border-radius:8px;padding:6px 10px}
details.result summary{cursor:pointer;font-size:12.5px;color:#57606a}
details.result pre{margin:8px 0 2px;white-space:pre-wrap;word-break:break-word;font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:12px;max-height:420px;overflow:auto}
@media (prefers-color-scheme:dark){body{background:#14171b;color:#e6edf3}header{background:#1b1f24;border-color:#2d333b}dl.meta{color:#9da7b3}dl.meta dt{color:#768390}pre.body{background:#1b1f24;border-color:#2d333b}code,pre.args{background:#21262d}.turn{border-color:#2d333b}.msg-head .who{color:#6cb6ff}.msg.user .who{color:#e3b341}.msg.tool .who{color:#9da7b3}details.result{border-color:#2d333b}}`

/**
 * Render one transcript as a JSON export.
 *
 * The events are the log's own objects, untouched. The fields this plugin adds
 * (`meta`, `relation`, `export`) sit beside them; `inheritedEventCount` is
 * reported rather than hidden, so a reader can tell which prefix came from an
 * ancestor.
 * @param {object} transcript - the loaded transcript.
 * @returns {object} the export value.
 */
export function renderJson(transcript) {
  return {
    export: {
      version: EXPORT_VERSION,
      generator: 'better-dsh-session-deletetool',
      exportedAt: new Date().toISOString(),
      note: 'events 为会话日志的原始事件对象，未删减字段。',
    },
    session: {
      id: transcript.sessionId,
      title: transcript.title,
      kind: transcript.kind,
      parentId: transcript.parentId,
      cwd: transcript.cwd,
      createdAt: transcript.createdAt,
      header: transcript.header,
    },
    inheritedEventCount: transcript.inheritedEventCount,
    eventCount: transcript.events.length,
    events: transcript.events,
  }
}

/**
 * Mask one rendered export through one redactor.
 *
 * The redactor is created once per export operation, so the markers a Markdown
 * file uses are the same markers the JSON beside it uses.
 * @param {object} redactor - a `createRedactor` instance.
 * @param {object} payload - `{ format, text?, value? }`.
 * @returns {{ payload: object, findings: object[] }} the masked payload.
 */
export function redactExport(redactor, payload) {
  if (payload.format === 'json') {
    const masked = redactor.redactValue(payload.value)
    return { payload: { ...payload, value: masked.value }, findings: masked.findings, residual: masked.residual, residualCategories: masked.residualCategories }
  }
  const masked = redactor.redactText(payload.text)
  return { payload: { ...payload, text: masked.text }, findings: masked.findings, residual: masked.residual, residualCategories: masked.residualCategories }
}

/** A filesystem-safe file stem from a Session title. */
function fileStem(transcript) {
  const title = String(transcript.title ?? '').replace(/[\\/:*?"<>|\r\n]+/g, ' ').trim()
  const stem = title === '' ? transcript.sessionId : title.slice(0, 60)
  return `${stem}-${transcript.sessionId.slice(-6)}`.replace(/\s+/g, '-')
}

/** A time stamp for an export file name. */
function exportStamp() {
  const date = new Date()
  const pad = (value) => String(value).padStart(2, '0')
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-`
    + `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
}

/**
 * Write one file so a failure never leaves a half-written export on disk: the
 * bytes land in a sibling temporary file, then one rename makes them visible.
 * @param {string} target - the destination.
 * @param {string} content - the text.
 */
async function writeAtomic(target, content) {
  const temporary = `${target}.${randomBytes(4).toString('hex')}.tmp`
  try {
    await writeFile(temporary, content, 'utf8')
    await rename(temporary, target)
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => {})
    throw error
  }
}

/**
 * Render and write one export.
 *
 * `format` decides whether one file or one ZIP is produced:
 *
 * - `markdown` / `html` / `json` write a single file for the first transcript;
 *   a family export in these formats is written as a ZIP instead, because the
 *   one-file formats cannot carry several Sessions.
 * - `zip` writes one archive holding each Session's Markdown, JSON, metadata
 *   and, when `includeFiles` is on, its original artifact directory.
 * @param {Array<object>} transcripts - the loaded transcripts.
 * @param {{ format?: string, directory?: string, redact?: boolean, includeFiles?: boolean, includeInherited?: boolean, signal?: AbortSignal }} [options] - the export choices.
 * @returns {Promise<object>} the written files and the redaction report.
 */
export async function writeExport(transcripts, options = {}) {
  if (!Array.isArray(transcripts) || transcripts.length === 0) {
    throw new ExportError('empty-selection', '没有可导出的会话。')
  }
  const settings = await readSettings()
  const configured = options.directory ?? settings.settings.exportDirectory
  const checked = validateOutputDirectory(configured)
  if (checked.error !== null) throw new ExportError('bad-directory', checked.error)
  const directory = checked.path === null ? exportsRoot() : checked.path
  await ensureDirectory(directory)

  const format = normalizeFormat(options.format ?? settings.settings.exportFormat)
  const redact = options.redact ?? settings.settings.redaction.enabled
  const banned = await readBannedWords()
  const redactor = createRedactor({
    enabled: redact,
    categories: settings.settings.redaction.categories,
    pathMode: settings.settings.redaction.pathMode,
    bannedWords: { text: banned.text, regex: banned.regex },
    customRules: settings.settings.customRedactRules,
  })
  const notes = [...banned.warnings, ...redactor.notes]
  const stamp = exportStamp()
  const written = []
  let residual = 0
  const residualCategories = new Set()

  if (format !== 'zip' && transcripts.length === 1) {
    const transcript = transcripts[0]
    const rendered = renderOne(transcript, format, options)
    const masked = redactExport(redactor, rendered)
    residual = Math.max(residual, masked.residual)
    for (const category of masked.residualCategories ?? []) residualCategories.add(category)
    const extension = format === 'markdown' ? 'md' : format
    const target = join(directory, `${fileStem(transcript)}-${stamp}.${extension}`)
    const content = typeof masked.payload.text === 'string' ? masked.payload.text : `${JSON.stringify(masked.payload.value, null, 2)}\n`
    await writeAtomic(target, content)
    const info = await stat(target)
    written.push({ path: target, bytes: info.size, format })
  } else {
    // Several Sessions, or an explicit ZIP: one archive.
    const target = join(directory, `session-export-${stamp}-${transcripts.length}.zip`)
    const entries = async function* entries() {
      for (const transcript of transcripts) {
        const prefix = `sessions/${transcript.sessionId}`
        const markdown = redactExport(redactor, renderOne(transcript, 'markdown', options))
        residual = Math.max(residual, markdown.residual)
        for (const category of markdown.residualCategories ?? []) residualCategories.add(category)
        yield { name: `${prefix}/transcript.md`, data: markdown.payload.text }
        const json = redactExport(redactor, renderOne(transcript, 'json', options))
        residual = Math.max(residual, json.residual)
        for (const category of json.residualCategories ?? []) residualCategories.add(category)
        yield { name: `${prefix}/transcript.json`, data: `${JSON.stringify(json.payload.value, null, 2)}\n` }
        yield {
          name: `${prefix}/metadata.json`,
          data: `${JSON.stringify({
            id: transcript.sessionId,
            title: transcript.title,
            kind: transcript.kind,
            parentId: transcript.parentId,
            cwd: transcript.cwd,
            inheritedEventCount: transcript.inheritedEventCount,
            eventCount: transcript.events.length,
          }, null, 2)}\n`,
        }
        if (options.includeFiles === true && typeof transcript.directory === 'string') {
          const listed = await listDirectoryEntries(transcript.directory, `${prefix}/files`, {
            onWarning: (message) => notes.push(message),
          })
          for (const entry of listed) yield entry
        }
      }
      yield {
        name: 'manifest.json',
        data: `${JSON.stringify({
          export: { version: EXPORT_VERSION, generator: 'better-dsh-session-deletetool', exportedAt: new Date().toISOString() },
          redacted: redact,
          findings: redactor.report(),
          sessions: transcripts.map((transcript) => ({
            id: transcript.sessionId,
            title: transcript.title,
            kind: transcript.kind,
            parentId: transcript.parentId,
          })),
        }, null, 2)}\n`,
      }
    }
    const archive = await writeZip(target, entries(), { signal: options.signal })
    written.push({ path: archive.path, bytes: archive.bytes, format: 'zip' })
    notes.push(...archive.warnings)
  }

  const findings = redactor.report()
  return {
    ok: true,
    directory,
    format,
    redacted: redact,
    files: written,
    findings,
    notes: [...new Set(notes)].slice(0, 20),
    summary: describeFindings(findings),
    residual,
    residualSummary: describeResidual(residual, [...residualCategories]),
  }
}

/** Merge finding lists that were collected per file. */
function dedupeFindings(findings) {
  const merged = new Map()
  for (const entry of findings) {
    const current = merged.get(entry.id)
    if (current === undefined) merged.set(entry.id, { ...entry })
    else current.count += entry.count
  }
  return [...merged.values()].sort((left, right) => right.count - left.count)
}

/**
 * Normalize a caller's format name.
 * @param {unknown} value - the requested format.
 * @returns {'markdown'|'html'|'json'|'zip'} the format.
 */
export function normalizeFormat(value) {
  const text = typeof value === 'string' ? value.toLowerCase() : ''
  if (text === 'markdown' || text === 'md') return 'markdown'
  if (text === 'html' || text === 'htm') return 'html'
  if (text === 'json') return 'json'
  return 'zip'
}

/** Render one transcript into the requested format's payload shape. */
function renderOne(transcript, format, options) {
  if (format === 'markdown') {
    return { format: 'text', text: renderMarkdown(transcript, options) }
  }
  if (format === 'html') {
    return { format: 'text', text: renderHtml(transcript, options) }
  }
  return { format: 'json', value: renderJson(transcript) }
}

/**
 * Preview what a redacted export of one Session would look like.
 *
 * Only the masked text leaves the Host; the preview never carries the original
 * bytes, so a preview request cannot be used to read a log the UI did not ask
 * for.
 * @param {object} transcript - the loaded transcript.
 * @param {{ limit?: number }} [options] - preview length.
 * @returns {Promise<{ preview: string, findings: object[], summary: string, residual: number, residualSummary: string, redacted: boolean }>} the preview.
 */
export async function previewRedaction(transcript, options = {}) {
  const settings = await readSettings()
  const banned = await readBannedWords()
  const redactor = createRedactor({
    enabled: settings.settings.redaction.enabled,
    categories: settings.settings.redaction.categories,
    pathMode: settings.settings.redaction.pathMode,
    bannedWords: { text: banned.text, regex: banned.regex },
    customRules: settings.settings.customRedactRules,
  })
  const markdown = renderMarkdown(transcript)
  const masked = redactor.redactText(markdown)
  const limit = Number.isInteger(options.limit) ? Math.max(200, options.limit) : 2000
  const sliced = masked.text.length > limit ? `${masked.text.slice(0, limit)}\n\n…（预览已截断，共 ${masked.text.length} 字符）` : masked.text
  return {
    preview: sliced,
    findings: masked.findings,
    summary: describeFindings(masked.findings),
    residual: masked.residual,
    residualSummary: describeResidual(masked.residual, masked.residualCategories ?? []),
    redacted: settings.settings.redaction.enabled,
    notes: [...banned.warnings, ...masked.notes],
  }
}

/** Read one error's text. */
function messageOf(error) {
  return error instanceof Error ? error.message : String(error)
}

/** Names exported for the unit test. */
export const __export = { visibleContent, quoteText, fenced, prettyJson, fileStem, escapeHtml, basename }
