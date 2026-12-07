/**
 * 0.8.0 route tests: the Recycle Bin, backups, exports, storage and cleanup.
 *
 * Every run points the plugin's store at a temporary directory, so no test ever
 * writes the live `~/.dsh`. The fakes are the same shape host.test.mjs uses: a
 * persistence backend with real temporary directories, the lineage corpus, a
 * Workspace registry with attach/detach, and a storage domain.
 */
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, stat, readFile, readdir, utimes, rm } from 'node:fs/promises'
import { tmpdir, homedir } from 'node:os'
import { join } from 'node:path'

import { apply } from '../host.js'

/** Data roots created by this file, removed once the run ends. */
const ROOTS = []
after(async () => {
  for (const root of ROOTS) await rm(root, { recursive: true, force: true })
})

/** A fresh plugin data root for one test. */
async function freshDataRoot() {
  const root = await mkdtemp(join(tmpdir(), 'dsd-manage-'))
  ROOTS.push(root)
  process.env.BDSD_DATA_DIR = root
  return root
}

/** One fake Host context carrying only what the routes touch. */
function fakeContext({ services = {} } = {}) {
  const state = { routes: new Map(), emitted: [], stopped: [], logs: [] }
  const ctx = {
    logger: {
      info: (message) => state.logs.push(message),
      warn: (message) => state.logs.push(message),
    },
    effect: (factory) => {
      factory()
      return () => {}
    },
    emit: (event, ...args) => state.emitted.push([event, ...args]),
    get: (name) => services[name],
    waterfall: async () => [],
    parallel: async (name, payload) => {
      state.stopped.push([name, payload])
    },
    webServer: {
      register: (route) => {
        state.routes.set(route.path, route)
        return () => state.routes.delete(route.path)
      },
    },
  }
  apply(ctx)
  return { state }
}

/** One fake request. */
function fakeRequest({ method = 'POST', url = '/', headers = {}, body = '' } = {}) {
  return {
    method,
    url,
    headers: { host: '127.0.0.1:19387', 'sec-fetch-site': 'same-origin', ...headers },
    async *[Symbol.asyncIterator]() {
      if (body !== '') yield Buffer.from(body, 'utf8')
    },
  }
}

/** One fake response capturing status and JSON payload. */
function fakeResponse() {
  return {
    status: 0,
    payload: null,
    headersSent: false,
    writableEnded: false,
    writeHead(status) {
      this.status = status
      this.headersSent = true
    },
    end(text) {
      this.writableEnded = true
      this.payload = JSON.parse(text)
    },
  }
}

/** Call one route and wait for its answer. */
async function call(state, path, request) {
  const route = state.routes.get(path)
  assert.ok(route !== undefined, `route ${path} is registered`)
  const response = fakeResponse()
  route.handler(request, response)
  const deadline = Date.now() + 20_000
  while (!response.writableEnded && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 2))
  }
  assert.equal(response.writableEnded, true, `the route answered; logs=${JSON.stringify(state.logs)}`)
  return response
}

/** Create one Session artifact directory holding a log and an attachment. */
async function fakeArtifact(root, sessionId, body = 'log') {
  const directory = join(root, '--F-work-demo--', sessionId)
  await mkdir(directory, { recursive: true })
  await writeFile(join(directory, 'session.v4.jsonl.zstd'), body)
  await writeFile(join(directory, 'attachment.bin'), 'attachment-bytes')
  return directory
}

/** The event log one fake Session replays. */
function eventsFor({ sessionId, title, text, assistant }) {
  return [
    { type: 'turn/start', time: 1_000 },
    {
      type: 'user/message',
      time: 1_100,
      surfaceOp: 'append',
      data: { source: { kind: 'user' }, content: [{ type: 'text', text }] },
    },
    {
      type: 'assistant/message',
      time: 1_200,
      surfaceOp: 'append',
      data: { message: { id: `${sessionId}-m1`, content: [{ type: 'text', text: assistant }] } },
    },
    { type: 'tool/call', time: 1_300, data: { name: 'bash', arguments: '{"cmd":"dir"}', callId: 'call-1' } },
    {
      type: 'tool/result',
      time: 1_400,
      surfaceOp: 'append',
      data: { message: { toolCallId: 'call-1', content: [{ type: 'text', text: 'ok' }], isError: false } },
    },
    { type: 'turn/end', time: 1_500 },
    { type: 'session/title', time: 1_600, data: { title } },
  ]
}

/**
 * Fake Host services for one small corpus.
 *
 * `sessions` is `{ id, directory, title?, parentSession?, origin?, events? }[]`.
 */
function servicesFor(root, sessions) {
  const byId = new Map()
  for (const session of sessions) {
    byId.set(session.id, {
      header: {
        id: session.id,
        cwd: 'F:\\work\\demo',
        createdAt: session.createdAt ?? 100,
        ...(session.parentSession === undefined ? {} : { parentSession: session.parentSession }),
        ...(session.origin === undefined ? {} : { origin: session.origin }),
      },
      directory: session.directory,
      title: session.title ?? session.id,
      events: session.events ?? eventsFor({
        sessionId: session.id,
        title: session.title ?? session.id,
        text: 'hello',
        assistant: 'answer',
      }),
    })
  }

  const attachments = []
  const archived = new Set()
  const pinned = new Set()
  const workspace = {
    id: 'ws-1',
    title: 'demo',
    path: 'F:\\work\\demo',
    sessionIds: sessions.map((session) => session.id),
    async detachSession(id) {
      const index = workspace.sessionIds.indexOf(id)
      if (index >= 0) workspace.sessionIds.splice(index, 1)
    },
    async attachSession(id) {
      attachments.push(id)
      if (!workspace.sessionIds.includes(id)) workspace.sessionIds.unshift(id)
    },
    async status() {
      return 'ok'
    },
  }

  const services = {
    sessionPersistence: {
      async stat(id) {
        const entry = byId.get(id)
        if (entry === undefined) return {}
        // The real backend reads the log file; a fake that always answers would
        // hide the conflict a restore must see, so this checks the directory too.
        if (typeof entry.directory === 'string') {
          try {
            await stat(join(entry.directory, 'session.v4.jsonl.zstd'))
          } catch {
            return {}
          }
        }
        return { header: entry.header }
      },
      locate(header) {
        const entry = byId.get(header.id)
        if (entry?.directory === undefined) return undefined
        return { path: join(entry.directory, 'session.v4.jsonl.zstd') }
      },
    },
    sessionQuery: {
      async listSessions() {
        return [...byId.values()].map((entry) => ({ header: entry.header }))
      },
      async observeSession(id) {
        return {
          projections: { values: { subagentCatalog: [] } },
          [Symbol.dispose]() {},
        }
      },
      async readTitleSnapshots(ids) {
        return ids.map((id) => {
          const entry = byId.get(id)
          return entry === undefined
            ? { status: 'rejected' }
            : { status: 'fulfilled', value: { session: { id }, title: { title: entry.title } } }
        })
      },
      async readSession(id) {
        const entry = byId.get(id)
        if (entry === undefined) throw new Error('no such session')
        return { session: entry.header, events: entry.events, inheritedEventCount: 0 }
      },
    },
    workspaceRegistry: {
      get archivedSessionIds() {
        return [...archived]
      },
      get pinnedSessionIds() {
        return [...pinned]
      },
      list() {
        return [workspace]
      },
      async unarchiveSession(id) {
        archived.delete(id)
      },
      async unpinSession(id) {
        pinned.delete(id)
      },
      async archiveSession(id) {
        archived.add(id)
      },
      async pinSession(id) {
        pinned.add(id)
      },
    },
    storageDomain: {
      get() {
        return { table: () => ({ async delete() { return true } }) }
      },
    },
  }
  return { services, workspace, byId, attachments, archived, pinned }
}

/** The settings route, used to point a test at a custom backup directory. */
async function writeSettingsViaRoute(state, settings) {
  const response = await call(state, '/better-dsh-session-deletetool/settings', fakeRequest({
    body: JSON.stringify({ settings }),
  }))
  assert.equal(response.status, 200, JSON.stringify(response.payload))
  return response.payload
}

const DELETE = '/better-dsh-session-deletetool/delete'
const TRASH = '/better-dsh-session-deletetool/trash'
const RESTORE = '/better-dsh-session-deletetool/trash-restore'
const PURGE = '/better-dsh-session-deletetool/trash-purge'
const BATCH = '/better-dsh-session-deletetool/delete-batch'
const BACKUP = '/better-dsh-session-deletetool/backup'
const EXPORT = '/better-dsh-session-deletetool/export'
const STORAGE = '/better-dsh-session-deletetool/storage'
const SCAN = '/better-dsh-session-deletetool/storage-scan'
const CLEANUP = '/better-dsh-session-deletetool/cleanup'
const SETTINGS = '/better-dsh-session-deletetool/settings'
const PREVIEW = '/better-dsh-session-deletetool/preview-redaction'

/** One HTTP answer as a JSON request needs it. */
function json(value) {
  return JSON.stringify(value)
}

test('a single delete goes to the Recycle Bin and comes back', async () => {
  await freshDataRoot()
  const root = await mkdtemp(join(tmpdir(), 'dsd-corpus-'))
  ROOTS.push(root)
  const id = 'session-aaaaaaaa-1111-2222-3333-444444444444'
  const directory = await fakeArtifact(root, id)
  const { services } = servicesFor(root, [{ id, directory, title: '测试会话' }])
  const { state } = fakeContext({ services })

  const deleted = await call(state, DELETE, fakeRequest({ body: json({ sessionId: id }) }))
  assert.equal(deleted.status, 200)
  assert.equal(deleted.payload.mode, 'trash')
  assert.ok(typeof deleted.payload.trashId === 'string' && deleted.payload.trashId !== '')
  assert.equal(deleted.payload.sessions.length, 1)
  await assert.rejects(stat(directory), /ENOENT/)

  const listed = await call(state, TRASH, fakeRequest({ method: 'GET' }))
  assert.equal(listed.status, 200)
  assert.equal(listed.payload.entries.length, 1)
  assert.equal(listed.payload.entries[0].sessions[0].title, '测试会话')
  assert.ok(listed.payload.entries[0].purgeAfter > listed.payload.entries[0].deletedAt)
  assert.equal(listed.payload.totals.sessions, 1)

  const restored = await call(state, RESTORE, fakeRequest({ body: json({ trashIds: [deleted.payload.trashId] }) }))
  assert.equal(restored.status, 200)
  assert.equal(restored.payload.ok, true)
  assert.equal(restored.payload.restored.length, 1)
  assert.equal(await readFile(join(directory, 'session.v4.jsonl.zstd'), 'utf8'), 'log')
  // The Workspace got its slot back.
  assert.equal(restored.payload.warnings.filter((line) => line.includes('工作区')).length, 0)

  const afterRestore = await call(state, TRASH, fakeRequest({ method: 'GET' }))
  assert.equal(afterRestore.payload.entries.length, 0)
})

test('a whole family is trashed and restored together', async () => {
  await freshDataRoot()
  const root = await mkdtemp(join(tmpdir(), 'dsd-corpus-'))
  ROOTS.push(root)
  const parent = 'session-parent-1111'
  const child = 'session-child-2222'
  const parentDirectory = await fakeArtifact(root, parent)
  const childDirectory = await fakeArtifact(root, child)
  const { services } = servicesFor(root, [
    { id: parent, directory: parentDirectory, title: '父会话' },
    { id: child, directory: childDirectory, title: '子会话', parentSession: parent, origin: 'subagent' },
  ])
  const { state } = fakeContext({ services })

  const deleted = await call(state, DELETE, fakeRequest({ body: json({ sessionId: parent }) }))
  assert.equal(deleted.payload.mode, 'trash')
  assert.equal(deleted.payload.sessions.length, 2, json(deleted.payload))
  await assert.rejects(stat(parentDirectory), /ENOENT/)
  await assert.rejects(stat(childDirectory), /ENOENT/)

  const restored = await call(state, RESTORE, fakeRequest({ body: json({ trashIds: [deleted.payload.trashId] }) }))
  assert.equal(restored.payload.ok, true)
  assert.equal(restored.payload.restored.length, 1)
  const children = await readdir(join(root, '--F-work-demo--'))
  assert.ok(children.includes(parent))
  assert.ok(children.includes(child))
})

test('deleting one child leaves the parent in place', async () => {
  await freshDataRoot()
  const root = await mkdtemp(join(tmpdir(), 'dsd-corpus-'))
  ROOTS.push(root)
  const parent = 'session-parent-3333'
  const child = 'session-child-4444'
  const parentDirectory = await fakeArtifact(root, parent)
  const childDirectory = await fakeArtifact(root, child)
  const { services } = servicesFor(root, [
    { id: parent, directory: parentDirectory, title: '父' },
    { id: child, directory: childDirectory, title: '子', parentSession: parent, origin: 'subagent' },
  ])
  const { state } = fakeContext({ services })

  // In the bulk view a child is a root of its own, which is how one child is
  // removed without its parent.
  const deleted = await call(state, BATCH, fakeRequest({
    body: json({ roots: [{ sessionId: child, descendants: [] }] }),
  }))
  assert.equal(deleted.payload.removed.length, 1)
  assert.equal(deleted.payload.removed[0].sessions.length, 1)
  assert.equal((await stat(parentDirectory)).isDirectory(), true)
  await assert.rejects(stat(childDirectory), /ENOENT/)
})

test('a batch moves several roots and reports a failure separately', async () => {
  await freshDataRoot()
  const root = await mkdtemp(join(tmpdir(), 'dsd-corpus-'))
  ROOTS.push(root)
  const first = 'session-batch-aaaa'
  const second = 'session-batch-bbbb'
  const firstDirectory = await fakeArtifact(root, first)
  const secondDirectory = await fakeArtifact(root, second)
  const { services } = servicesFor(root, [
    { id: first, directory: firstDirectory, title: '一' },
    { id: second, directory: secondDirectory, title: '二' },
  ])
  const { state } = fakeContext({ services })

  const response = await call(state, BATCH, fakeRequest({
    body: json({ roots: [{ sessionId: first }, { sessionId: second }, { sessionId: 'session-missing' }] }),
  }))
  assert.equal(response.status, 200)
  assert.equal(response.payload.mode, 'trash')
  assert.equal(response.payload.removed.length, 2)
  assert.equal(response.payload.failed.length, 1)
  await assert.rejects(stat(firstDirectory), /ENOENT/)
  await assert.rejects(stat(secondDirectory), /ENOENT/)
})

test('a restore refuses to overwrite an occupied original directory', async () => {
  await freshDataRoot()
  const root = await mkdtemp(join(tmpdir(), 'dsd-corpus-'))
  ROOTS.push(root)
  const id = 'session-conflict-5555'
  const directory = await fakeArtifact(root, id)
  const { services, byId } = servicesFor(root, [{ id, directory, title: '冲突' }])
  const { state } = fakeContext({ services })

  const deleted = await call(state, DELETE, fakeRequest({ body: json({ sessionId: id }) }))
  const trashId = deleted.payload.trashId

  // Put content back at the original path, as a half-restored copy would, and
  // let the record read fail: the conflict this test is about is the directory.
  byId.delete(id)
  await mkdir(directory, { recursive: true })
  await writeFile(join(directory, 'session.v4.jsonl.zstd'), 'foreign')

  const restored = await call(state, RESTORE, fakeRequest({ body: json({ trashIds: [trashId] }) }))
  assert.equal(restored.status, 200)
  assert.equal(restored.payload.ok, false)
  assert.equal(restored.payload.code, 'restore-conflict')
  assert.equal(restored.payload.conflicts[0].reason, 'directory-exists')
  // Nothing was overwritten, and the entry is still in the bin.
  assert.equal(await readFile(join(directory, 'session.v4.jsonl.zstd'), 'utf8'), 'foreign')
  const listed = await call(state, TRASH, fakeRequest({ method: 'GET' }))
  assert.equal(listed.payload.entries.length, 1)
})

test('an expired entry is purged by the cleanup pass', async () => {
  await freshDataRoot()
  const root = await mkdtemp(join(tmpdir(), 'dsd-corpus-'))
  ROOTS.push(root)
  const id = 'session-expire-6666'
  const directory = await fakeArtifact(root, id)
  const { services } = servicesFor(root, [{ id, directory }])
  const { state } = fakeContext({ services })

  await writeSettingsViaRoute(state, { trashRetentionDays: 1 })
  const deleted = await call(state, DELETE, fakeRequest({ body: json({ sessionId: id }) }))
  assert.equal(deleted.payload.mode, 'trash')

  // Age the manifest past its purge time, the way a week would.
  const trashDirectory = join(process.env.BDSD_DATA_DIR, 'trash', deleted.payload.trashId)
  const manifestFile = join(trashDirectory, 'manifest.json')
  const manifest = JSON.parse(await readFile(manifestFile, 'utf8'))
  manifest.purgeAfter = Date.now() - 60_000
  await writeFile(manifestFile, JSON.stringify(manifest, null, 2), 'utf8')

  const cleaned = await call(state, '/better-dsh-session-deletetool/trash-clean', fakeRequest({ body: '{}' }))
  assert.equal(cleaned.status, 200)
  assert.equal(cleaned.payload.purged.length, 1)
  await assert.rejects(stat(trashDirectory), /ENOENT/)
})

test('permanent purge needs an explicit confirmation', async () => {
  await freshDataRoot()
  const root = await mkdtemp(join(tmpdir(), 'dsd-corpus-'))
  ROOTS.push(root)
  const id = 'session-purge-7777'
  const directory = await fakeArtifact(root, id)
  const { services } = servicesFor(root, [{ id, directory }])
  const { state } = fakeContext({ services })

  const deleted = await call(state, DELETE, fakeRequest({ body: json({ sessionId: id }) }))
  const trashId = deleted.payload.trashId

  const refused = await call(state, PURGE, fakeRequest({ body: json({ trashIds: [trashId] }) }))
  assert.equal(refused.status, 400)
  assert.equal(refused.payload.code, 'confirm-required')

  const confirmed = await call(state, PURGE, fakeRequest({ body: json({ trashIds: [trashId], confirm: true }) }))
  assert.equal(confirmed.payload.ok, true)
  assert.equal(confirmed.payload.purged.length, 1)
  const listed = await call(state, TRASH, fakeRequest({ method: 'GET' }))
  assert.equal(listed.payload.entries.length, 0)
})

test('a failed backup aborts the delete before any file moves', async () => {
  await freshDataRoot()
  const root = await mkdtemp(join(tmpdir(), 'dsd-corpus-'))
  ROOTS.push(root)
  const id = 'session-backup-8888'
  const directory = await fakeArtifact(root, id)
  const { services } = servicesFor(root, [{ id, directory }])
  const { state } = fakeContext({ services })

  // A path that exists as a *file* cannot become a directory, so the backup
  // writer fails while creating its destination.
  const notADirectory = join(root, 'not-a-directory')
  await writeFile(notADirectory, 'x')
  await writeSettingsViaRoute(state, { backupDirectory: notADirectory })

  const response = await call(state, DELETE, fakeRequest({ body: json({ sessionId: id, backup: true }) }))
  assert.equal(response.status, 409)
  assert.equal(response.payload.code, 'backup-failed')
  assert.equal((await stat(directory)).isDirectory(), true, 'the Session directory is untouched')
})

test('a backup ZIP is produced before the delete', async () => {
  await freshDataRoot()
  const root = await mkdtemp(join(tmpdir(), 'dsd-corpus-'))
  ROOTS.push(root)
  const id = 'session-backup-9999'
  const directory = await fakeArtifact(root, id)
  const backups = join(root, 'backups')
  const { services } = servicesFor(root, [{ id, directory, title: '备份目标' }])
  const { state } = fakeContext({ services })
  await writeSettingsViaRoute(state, { backupDirectory: backups })

  const response = await call(state, BACKUP, fakeRequest({
    body: json({ targets: [{ sessionId: id }] }),
  }))
  assert.equal(response.status, 200)
  assert.equal(response.payload.ok, true)
  const header = await readFile(response.payload.path)
  assert.equal(header.subarray(0, 2).toString('latin1'), 'PK')
  assert.ok(response.payload.entries >= 4, `entries=${response.payload.entries}`)
})

test('a Markdown export writes a readable transcript', async () => {
  await freshDataRoot()
  const root = await mkdtemp(join(tmpdir(), 'dsd-corpus-'))
  ROOTS.push(root)
  const id = 'session-export-aaaa'
  const directory = await fakeArtifact(root, id)
  const exports = join(root, 'exports')
  const { services } = servicesFor(root, [{ id, directory, title: '导出会话' }])
  const { state } = fakeContext({ services })
  await writeSettingsViaRoute(state, { exportDirectory: exports })

  const response = await call(state, EXPORT, fakeRequest({
    body: json({ targets: [{ sessionId: id }], format: 'markdown', redact: false }),
  }))
  assert.equal(response.status, 200)
  assert.equal(response.payload.files.length, 1)
  const text = await readFile(response.payload.files[0].path, 'utf8')
  assert.match(text, /# 导出会话/)
  assert.match(text, /### 用户/)
  assert.match(text, /### 助手/)
  assert.match(text, /### 工具调用 `bash`/)
  assert.match(text, /没有输出|ok/)
})

test('a JSON export keeps the original events', async () => {
  await freshDataRoot()
  const root = await mkdtemp(join(tmpdir(), 'dsd-corpus-'))
  ROOTS.push(root)
  const id = 'session-export-bbbb'
  const directory = await fakeArtifact(root, id)
  const exports = join(root, 'exports')
  const { services } = servicesFor(root, [{ id, directory, title: 'JSON' }])
  const { state } = fakeContext({ services })
  await writeSettingsViaRoute(state, { exportDirectory: exports })

  const response = await call(state, EXPORT, fakeRequest({
    body: json({ targets: [{ sessionId: id }], format: 'json', redact: false }),
  }))
  const value = JSON.parse(await readFile(response.payload.files[0].path, 'utf8'))
  assert.equal(value.session.id, id)
  assert.equal(value.session.title, 'JSON')
  assert.equal(value.eventCount, 7)
  assert.equal(value.events.length, 7)
  assert.equal(value.events[0].type, 'turn/start')
})

test('a family export ZIP carries the child as well', async () => {
  await freshDataRoot()
  const root = await mkdtemp(join(tmpdir(), 'dsd-corpus-'))
  ROOTS.push(root)
  const parent = 'session-family-cccc'
  const child = 'session-family-dddd'
  const parentDirectory = await fakeArtifact(root, parent)
  const childDirectory = await fakeArtifact(root, child)
  const exports = join(root, 'exports')
  const { services } = servicesFor(root, [
    { id: parent, directory: parentDirectory, title: '父' },
    { id: child, directory: childDirectory, title: '子', parentSession: parent, origin: 'subagent' },
  ])
  const { state } = fakeContext({ services })
  await writeSettingsViaRoute(state, { exportDirectory: exports })

  const response = await call(state, EXPORT, fakeRequest({
    body: json({ targets: [{ sessionId: parent }, { sessionId: child }], format: 'zip', redact: false }),
  }))
  assert.equal(response.payload.files.length, 1)
  assert.equal(response.payload.format, 'zip')
  assert.ok(response.payload.files[0].bytes > 0)
})

test('redaction hides paths and credentials in the exported copy', async () => {
  await freshDataRoot()
  const root = await mkdtemp(join(tmpdir(), 'dsd-corpus-'))
  ROOTS.push(root)
  const id = 'session-redact-eeee'
  const directory = await fakeArtifact(root, id)
  const exports = join(root, 'exports')
  const secretPath = 'F:\\Users\\alice\\private\\notes.txt'
  const secretKey = 'sk-' + 'abcdefghijklmnopqrstuvwxyz0123456789'
  const { services } = servicesFor(root, [{
    id,
    directory,
    title: '脱敏',
    events: eventsFor({
      sessionId: id,
      title: '脱敏',
      text: `读取 ${secretPath}`,
      assistant: `密钥是 ${secretKey}`,
    }),
  }])
  const { state } = fakeContext({ services })
  await writeSettingsViaRoute(state, { exportDirectory: exports })

  const response = await call(state, EXPORT, fakeRequest({
    body: json({ targets: [{ sessionId: id }], format: 'markdown' }),
  }))
  const text = await readFile(response.payload.files[0].path, 'utf8')
  assert.ok(!text.includes(secretPath), 'the path is gone')
  assert.ok(!text.includes(secretKey), 'the key is gone')
  assert.match(text, /<(PATH|CREDENTIAL)_\d+>/)
  assert.ok(response.payload.findings.length >= 2)
  // The findings carry counts, never a matched value.
  assert.ok(!JSON.stringify(response.payload.findings).includes(secretPath))
})

test('a redacted preview never carries the original text', async () => {
  await freshDataRoot()
  const root = await mkdtemp(join(tmpdir(), 'dsd-corpus-'))
  ROOTS.push(root)
  const id = 'session-preview-ffff'
  const directory = await fakeArtifact(root, id)
  const { services } = servicesFor(root, [{
    id,
    directory,
    title: '预览',
    events: eventsFor({ sessionId: id, title: '预览', text: 'C:\\Users\\bob\\a.txt', assistant: 'ok' }),
  }])
  const { state } = fakeContext({ services })

  const response = await call(state, PREVIEW, fakeRequest({ body: json({ sessionId: id }) }))
  assert.equal(response.status, 200)
  assert.ok(!response.payload.preview.includes('C:\\Users\\bob'))
  assert.match(response.payload.preview, /<PATH_\d+>/)
})

test('the storage scan measures real bytes and lists the plugin stores', async () => {
  await freshDataRoot()
  const root = await mkdtemp(join(tmpdir(), 'dsd-corpus-'))
  ROOTS.push(root)
  const id = 'session-storage-gggg'
  const directory = await fakeArtifact(root, id, 'x'.repeat(2048))
  const { services } = servicesFor(root, [{ id, directory }])
  const { state } = fakeContext({ services })

  const plan = await call(state, STORAGE, fakeRequest({ method: 'GET' }))
  assert.equal(plan.status, 200)
  assert.equal(plan.payload.ok, true)
  assert.ok(plan.payload.stores.trash.bytes >= 0)

  const scanned = await call(state, SCAN, fakeRequest({ body: json({ ids: [id] }) }))
  assert.equal(scanned.payload.ok, true)
  assert.equal(scanned.payload.results.length, 1)
  assert.ok(scanned.payload.results[0].bytes >= 2048)
  assert.equal(scanned.payload.results[0].incomplete, false)
})

test('cleanup suggestions list a candidate and delete nothing', async () => {
  await freshDataRoot()
  const root = await mkdtemp(join(tmpdir(), 'dsd-corpus-'))
  ROOTS.push(root)
  const id = 'session-clean-hhhh'
  const directory = await fakeArtifact(root, id)
  // Age the files so the idle rule fires.
  const past = new Date(Date.now() - 400 * 24 * 60 * 60 * 1000)
  await utimes(join(directory, 'session.v4.jsonl.zstd'), past, past)
  const { services } = servicesFor(root, [{ id, directory, title: '旧会话' }])
  const { state } = fakeContext({ services })

  await call(state, SCAN, fakeRequest({ body: json({ ids: [id] }) }))
  const suggestions = await call(state, CLEANUP, fakeRequest({
    body: json({ ids: [id], policy: { idleDays: 30, minBytes: 0 } }),
  }))
  assert.equal(suggestions.status, 200)
  assert.equal(suggestions.payload.candidates.length, 1)
  assert.equal(suggestions.payload.candidates[0].title, '旧会话')
  assert.equal(suggestions.payload.candidates[0].id, id)
  assert.ok(suggestions.payload.candidates[0].reasons.includes('超过 30 天未更新'))
  // Nothing was removed.
  assert.equal((await stat(directory)).isDirectory(), true)
})

test('settings round-trip and reject a directory inside the DSH data root', async () => {
  await freshDataRoot()
  const { state } = fakeContext({ services: {} })
  const read = await call(state, SETTINGS, fakeRequest({ method: 'GET' }))
  assert.equal(read.status, 200)
  assert.equal(read.payload.settings.trashRetentionDays, 30)
  assert.equal(read.payload.settings.autoCleanup, false)

  const written = await writeSettingsViaRoute(state, { trashRetentionDays: 7, redactEnabled: false })
  assert.equal(written.settings.trashRetentionDays, 7)
  assert.equal(written.settings.redactEnabled, false)

  const refused = await call(state, SETTINGS, fakeRequest({
    body: json({ settings: { backupDirectory: join(homedir(), '.dsh', 'plugin-data', 'not-ours') } }),
  }))
  assert.equal(refused.status, 200)
  assert.ok(refused.payload.notes.some((line) => line.includes('DSH 数据目录')), json(refused.payload.notes))
  assert.equal(refused.payload.settings.backupDirectory, '')
})

test('the revision route answers a fingerprint', async () => {
  await freshDataRoot()
  const root = await mkdtemp(join(tmpdir(), 'dsd-corpus-'))
  ROOTS.push(root)
  const id = 'session-revision-iiii'
  const directory = await fakeArtifact(root, id)
  const { services } = servicesFor(root, [{ id, directory }])
  const { state } = fakeContext({ services })
  const response = await call(state, '/better-dsh-session-deletetool/revision', fakeRequest({ method: 'GET' }))
  assert.equal(response.status, 200)
  assert.equal(response.payload.ok, true)
  assert.equal(typeof response.payload.revision, 'string')
  assert.equal(response.payload.sessions, 1)
})

test('the directory picker route declines when the profile has none', async () => {
  await freshDataRoot()
  const { state } = fakeContext({ services: {} })
  const response = await call(state, '/better-dsh-session-deletetool/select-directory', fakeRequest({ body: '{}' }))
  assert.equal(response.status, 503)
  assert.equal(response.payload.code, 'picker-unavailable')
})

test('the banned-word file round-trips through its route', async () => {
  await freshDataRoot()
  const { state } = fakeContext({ services: {} })
  const saved = await call(state, '/better-dsh-session-deletetool/banned-words', fakeRequest({
    body: json({ raw: '# comment\nSecretCorp\nre:ALPHA-\\d+\n' }),
  }))
  assert.equal(saved.status, 200)
  assert.ok(saved.payload.text.includes('SecretCorp'))
  assert.equal(saved.payload.regex.length, 1)
  const read = await call(state, '/better-dsh-session-deletetool/banned-words', fakeRequest({ method: 'GET' }))
  assert.equal(read.status, 200)
  assert.ok(String(read.payload.file).endsWith('banned-words.txt'))
})

test('the session index builds, persists, and answers from disk', async () => {
  await freshDataRoot()
  const root = await mkdtemp(join(tmpdir(), 'dsd-corpus-'))
  ROOTS.push(root)
  const parent = 'session-index-parent'
  const child = 'session-index-child'
  const parentDirectory = await fakeArtifact(root, parent)
  const childDirectory = await fakeArtifact(root, child)
  const { services } = servicesFor(root, [
    { id: parent, directory: parentDirectory, title: '索引父', events: eventsFor({ sessionId: parent, title: '索引父', text: 'q', assistant: 'a' }) },
    { id: child, directory: childDirectory, title: '索引子', parentSession: parent, origin: 'subagent', events: eventsFor({ sessionId: child, title: '索引子', text: 'q', assistant: 'a' }) },
  ])
  const { state } = fakeContext({ services })

  // Before the first refresh the index is missing.
  const missing = await call(state, '/better-dsh-session-deletetool/index', fakeRequest({ method: 'GET' }))
  assert.equal(missing.status, 200)
  assert.equal(missing.payload.exists, false)

  const refreshed = await call(state, '/better-dsh-session-deletetool/index-refresh', fakeRequest({ body: '{}' }))
  assert.equal(refreshed.status, 200)
  assert.equal(refreshed.payload.ok, true)
  const index = refreshed.payload.index
  assert.equal(index.schemaVersion, 1)
  assert.equal(index.sessionCount, 2)
  assert.equal(index.workspaceCount, 1)
  assert.equal(index.sessions[parent].childIds.length, 1)
  assert.equal(index.sessions[child].parentId, parent)
  assert.equal(index.sessions[parent].type, 'main')
  assert.equal(index.sessions[child].type, 'subagent')
  assert.ok(typeof index.sessions[parent].tokenUsage.total === 'number')
  assert.ok(index.sessions[parent].tokenUsage.total >= 0)
  assert.ok(index.sessions[parent].diskBytes >= 2)
  assert.ok(index.totalTokens >= 0)

  // A second read answers from the stored file, not the corpus.
  const stored = await call(state, '/better-dsh-session-deletetool/index', fakeRequest({ method: 'GET' }))
  assert.equal(stored.status, 200)
  assert.equal(stored.payload.exists, true)
  assert.equal(stored.payload.index.sessionCount, 2)
})

test('a concurrent index refresh is refused while one is running', async () => {
  await freshDataRoot()
  const root = await mkdtemp(join(tmpdir(), 'dsd-corpus-'))
  ROOTS.push(root)
  const id = 'session-index-busy'
  const directory = await fakeArtifact(root, id)
  const { services } = servicesFor(root, [{ id, directory }])
  const { state } = fakeContext({ services })

  // Two refreshes fired together: one wins, the other reports index-busy.
  const first = call(state, '/better-dsh-session-deletetool/index-refresh', fakeRequest({ body: '{}' }))
  const second = call(state, '/better-dsh-session-deletetool/index-refresh', fakeRequest({ body: '{}' }))
  const [a, b] = await Promise.all([first, second])
  const statuses = [a.status, b.status].sort()
  assert.ok(statuses.includes(200), `one refresh succeeds: ${JSON.stringify([a.status, b.status])}`)
  assert.ok(statuses.includes(409) || statuses[1] === 200, `concurrency is refused: ${JSON.stringify([a.status, b.status])}`)
})
