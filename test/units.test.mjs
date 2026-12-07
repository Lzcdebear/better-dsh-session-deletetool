/**
 * Unit tests for the pure pieces: the redaction pass, the ZIP writer's CRC, the
 * Recycle Bin's rollback path and the cleanup heuristic.
 *
 * These run without a Host context, so they pin the behaviour the routes rely on
 * rather than the route plumbing itself.
 */
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, readFile, stat, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { redactText, redactValue, totalFindings } from '../redact.js'
import { __zip } from '../zip-writer.js'
import { createTrashEntry, __trash } from '../trash-store.js'
import { detectCleanupCandidates, formatBytes, normalizePolicy } from '../cleanup.js'

// Assembled at runtime: the fixture only needs the shape of a key, and a
// literal in the file would trip secret scanners on a false positive.
const FAKE_KEY = 'sk-' + 'abcdefghijklmnopqrstuvwxyz012345'

const ROOTS = []
after(async () => {
  for (const root of ROOTS) await rm(root, { recursive: true, force: true })
})

async function tempRoot(prefix = 'dsd-unit-') {
  const root = await mkdtemp(join(tmpdir(), prefix))
  ROOTS.push(root)
  return root
}

test('CRC-32 matches the canonical check value', () => {
  const buffer = Buffer.from('123456789', 'ascii')
  const crc = __zip.crc32Final(__zip.crc32Update(0xffffffff, buffer))
  assert.equal(crc, 0xcbf43926)
})

test('a ZIP entry name cannot escape the archive', () => {
  assert.equal(__zip.safeEntryName('a/b.txt'), 'a/b.txt')
  assert.equal(__zip.safeEntryName('a\\b.txt'), 'a/b.txt')
  assert.equal(__zip.safeEntryName('../etc/passwd'), null)
  // A leading slash is normalized into a relative entry, which is safe.
  assert.equal(__zip.safeEntryName('/etc/passwd'), 'etc/passwd')
  assert.equal(__zip.safeEntryName('C:/Windows/system32'), null)
  assert.equal(__zip.safeEntryName('a//b'), null)
})

test('redaction masks paths, credentials and addresses with stable placeholders', () => {
  const text = [
    '项目在 F:\\Users\\alice\\work\\demo',
    '密钥 ' + FAKE_KEY,
    'token=abcdef1234567890',
    '联系 bob@example.com 或 13800138000',
    'Linux 路径 /home/carol/app',
  ].join('\n')
  const result = redactText(text)
  assert.ok(!result.text.includes('alice'))
  assert.ok(!result.text.includes(FAKE_KEY))
  assert.ok(!result.text.includes('abcdef1234567890'))
  assert.ok(!result.text.includes('bob@example.com'))
  assert.ok(!result.text.includes('13800138000'))
  assert.ok(!result.text.includes('/home/carol'))
  assert.match(result.text, /<PATH_\d+>/)
  assert.match(result.text, /<CREDENTIAL_\d+>/)
  assert.match(result.text, /<EMAIL_\d+>/)
  assert.match(result.text, /<PHONE_\d+>/)
  const labels = result.findings.map((entry) => entry.label)
  assert.ok(labels.includes('本地文件路径'))
  assert.ok(labels.includes('API Key 与凭证'))
  assert.ok(result.findings.every((entry) => typeof entry.count === 'number' && entry.count > 0))
  assert.equal(totalFindings(result.findings), result.findings.reduce((sum, entry) => sum + entry.count, 0))
})

test('the same value keeps one placeholder inside one redactor', () => {
  const text = 'F:\\Users\\alice\\a.txt 与 F:\\Users\\alice\\a.txt 是同一个路径'
  const result = redactText(text)
  const marks = [...result.text.matchAll(/<PATH_\d+>/gu)].map((match) => match[0])
  assert.equal(marks.length, 2)
  assert.equal(marks[0], marks[1])
})

test('the path rule can keep the structure and hide only the account name', () => {
  const text = 'C:\\Users\\alice\\work\\demo'
  const result = redactText(text, { pathMode: 'user', categories: { path: true, credential: true, phone: false, email: false, identity: false, ip: false, banned: false, urlSecret: false } })
  assert.match(result.text, /^C:\\Users\\<PATH_\d+>/u)
  assert.ok(!result.text.includes('alice'))
})

test('redaction reports counts only, never a matched value', () => {
  const secret = FAKE_KEY
  const result = redactText(`key ${secret}`)
  assert.ok(!JSON.stringify(result.findings).includes(secret))
  assert.ok(!JSON.stringify(result.findings).includes('已隐藏:API Key] '))
  assert.equal(result.findings[0].count, 1)
})

test('redaction of a value tree keeps the JSON shape', () => {
  const value = {
    schema: 'x',
    nested: { path: 'D:\\Users\\dave\\repo', key: 'sk-' + '1234567890abcdefghij' },
    list: ['C:\\Temp\\a.txt', 'plain text'],
  }
  const masked = redactValue(value)
  assert.equal(masked.value.schema, 'x')
  assert.deepEqual(Object.keys(masked.value.nested), ['path', 'key'])
  assert.match(masked.value.nested.path, /<PATH_\d+>/)
  assert.match(masked.value.nested.key, /<CREDENTIAL_\d+>/)
  assert.equal(masked.value.list.length, 2)
  assert.match(masked.value.list[0], /<PATH_\d+>/)
  assert.equal(masked.value.list[1], 'plain text')
})

test('an empty custom rule pattern is skipped with a note', () => {
  const result = redactText('nothing to hide', { customRules: [{ label: '坏规则', pattern: '(' }] })
  assert.ok(result.notes.some((line) => line.includes('不是合法正则')))
})

test('a failed trash move rolls every moved directory back', async () => {
  const root = await tempRoot()
  const dataRoot = await tempRoot('dsd-unit-store-')
  process.env.BDSD_DATA_DIR = dataRoot

  const first = join(root, 'session-first')
  await mkdir(first, { recursive: true })
  await writeFile(join(first, 'session.v4.jsonl.zstd'), 'log')

  const missing = join(root, 'session-missing')

  await assert.rejects(
    createTrashEntry([
      { sessionId: 'session-first', directory: first, title: '一' },
      { sessionId: 'session-missing', directory: missing, title: '二' },
    ], { retentionDays: 30 }),
    (error) => error.code === 'move-failed',
  )

  // The first directory is back where it started, and the entry is gone.
  assert.equal(await readFile(join(first, 'session.v4.jsonl.zstd'), 'utf8'), 'log')
  assert.equal((await readdir(join(dataRoot, 'trash'))).length, 0)
})

test('an entry records the relation, the workspace slot and the file list', async () => {
  const root = await tempRoot()
  const dataRoot = await tempRoot('dsd-unit-store-')
  process.env.BDSD_DATA_DIR = dataRoot

  const directory = join(root, 'session-record')
  await mkdir(directory, { recursive: true })
  await writeFile(join(directory, 'session.v4.jsonl.zstd'), 'log')
  await writeFile(join(directory, 'attachment.bin'), 'x'.repeat(100))

  const entry = await createTrashEntry([{
    sessionId: 'session-record',
    header: { id: 'session-record', cwd: 'F:\\work\\demo', parentSession: 'session-root' },
    title: '记录',
    kind: 'derived',
    parentId: 'session-root',
    directory,
    workspace: { workspaceId: 'ws-1', path: 'F:\\work\\demo', index: 2 },
    archived: true,
    pinned: false,
  }], { retentionDays: 30 })

  const record = entry.manifest.sessions[0]
  assert.equal(record.parentId, 'session-root')
  assert.equal(record.kind, 'derived')
  assert.equal(record.workspace.workspaceId, 'ws-1')
  assert.equal(record.workspace.index, 2)
  assert.equal(record.archived, true)
  assert.equal(record.moved, true)
  assert.ok(record.bytes >= 103)
  assert.ok(record.files.includes('session.v4.jsonl.zstd'))
  assert.equal(entry.manifest.state, 'moved')
})

test('cleanup suggestions explain why and never delete', () => {
  const now = Date.now()
  const old = now - 200 * 24 * 60 * 60 * 1000
  const rows = [
    { id: 'a', title: '旧但小', kind: 'root', parentId: null, bytes: 10 * 1024 * 1024, archived: false, lastActivityMs: old },
    { id: 'b', title: '很旧', kind: 'root', parentId: null, bytes: 2 * 1024 * 1024, archived: false, lastActivityMs: old },
    { id: 'c', title: '新', kind: 'root', parentId: null, bytes: 2 * 1024 * 1024, archived: false, lastActivityMs: now },
    { id: 'd', title: '孤儿', kind: 'subagent', parentId: 'gone', bytes: 1024, archived: false, lastActivityMs: now },
  ]
  const result = detectCleanupCandidates(rows, {
    now,
    policy: { idleDays: 90, minBytes: 1024 * 1024 },
  })
  const ids = result.candidates.map((entry) => entry.id)
  assert.ok(ids.includes('a'))
  assert.ok(ids.includes('b'))
  assert.ok(ids.includes('d'))
  assert.ok(!ids.includes('c'))
  assert.ok(result.candidates.find((entry) => entry.id === 'b').reasons.includes('超过 90 天未更新'))
  assert.ok(result.candidates.find((entry) => entry.id === 'd').reasons.includes('父会话已不存在'))
  assert.ok(result.totals.bytes > 0)
})

test('a cleanup policy is clamped to sane values', () => {
  const policy = normalizePolicy({ idleDays: 0, minBytes: -5, largeBytes: 0, includeArchived: 'yes' })
  assert.equal(policy.idleDays, 60)
  assert.equal(policy.minBytes, 1024 * 1024)
  assert.equal(policy.largeBytes, 0)
  assert.equal(policy.includeArchived, true)
})

test('byte formatting is exact enough for a dialog line', () => {
  assert.equal(formatBytes(0), '0 B')
  assert.equal(formatBytes(1024), '1 KB')
  assert.equal(formatBytes(1024 * 1024 * 3), '3 MB')
  assert.equal(formatBytes(1024 * 1024 * 1024), '1 GB')
})

test('the trash id shape is safe as a directory segment', () => {
  const id = __trash.newTrashId()
  assert.match(id, /^[A-Za-z0-9][A-Za-z0-9_-]{0,120}$/)
  assert.equal(__trash.entryDirectoryOf(id).endsWith(id), true)
  assert.throws(() => __trash.entryDirectoryOf('../etc'), /不合法/)
})

test('the redaction category switches are independent', () => {
  const text = 'F:\\Users\\alice\\a.txt 与 ' + FAKE_KEY
  const masked = redactText(text, { categories: { credential: false } })
  assert.match(masked.text, /<PATH_\d+>/)
  assert.ok(masked.text.includes(FAKE_KEY))
})

test('banned words match text and regular expressions', () => {
  const result = redactText('项目代号 ALPHA-01 与 SecretCorp', {
    bannedWords: { text: ['secretcorp'], regex: ['ALPHA-\\d+'] },
    categories: { path: false, credential: false, phone: false, email: false, identity: false, ip: false, urlSecret: false, banned: true },
  })
  assert.ok(!result.text.includes('SecretCorp'))
  assert.ok(!result.text.includes('ALPHA-01'))
  assert.match(result.text, /<BANNED_\d+>/)
})
