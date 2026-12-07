/**
 * better-dsh-session-deletetool — cleanup suggestions.
 *
 * This module never deletes. It answers one question — which Sessions look worth
 * removing — and hands the list to the user, who decides. That is a deliberate
 * boundary: a heuristic that silently removes a conversation is a data-loss bug
 * with a friendly name.
 *
 * The signals are coarse on purpose. Age comes from the newest file mtime, size
 * from the exact byte count, and the relation from the header. No log is
 * replayed, so a suggestion list over two hundred Sessions costs the scan that
 * already ran, not a second pass over every transcript.
 */

/** How long an unused Session must sit before its age counts, in days. */
const DEFAULT_IDLE_DAYS = 60

/** A Session smaller than this is never worth suggesting for age alone. */
const DEFAULT_MIN_BYTES = 1024 * 1024

/** A Session at or above this size is suggested for size alone. */
const DEFAULT_LARGE_BYTES = 50 * 1024 * 1024

/** The suggestion policy every caller starts from. */
export const DEFAULT_CLEANUP_POLICY = {
  idleDays: DEFAULT_IDLE_DAYS,
  minBytes: DEFAULT_MIN_BYTES,
  largeBytes: DEFAULT_LARGE_BYTES,
  includeArchived: true,
  includeOrphans: true,
}

/** One day in milliseconds. */
const DAY = 24 * 60 * 60 * 1000

/** A human-readable byte count for the reason text. */
export function formatBytes(value) {
  const bytes = Number(value)
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let size = bytes
  let unit = 0
  while (size >= 1024 && unit < units.length - 1) {
    size /= 1024
    unit += 1
  }
  const rounded = unit === 0 ? Math.round(size) : Math.round(size * 10) / 10
  return `${rounded} ${units[unit]}`
}

/** Coerce a caller's policy over the defaults. */
export function normalizePolicy(raw) {
  const policy = { ...DEFAULT_CLEANUP_POLICY }
  if (raw === null || typeof raw !== 'object') return policy
  const idle = Number(raw.idleDays)
  if (Number.isFinite(idle) && idle >= 1) policy.idleDays = Math.min(3650, Math.round(idle))
  const minBytes = Number(raw.minBytes)
  if (Number.isFinite(minBytes) && minBytes >= 0) policy.minBytes = Math.trunc(minBytes)
  const largeBytes = Number(raw.largeBytes)
  if (Number.isFinite(largeBytes) && largeBytes >= 0) policy.largeBytes = Math.trunc(largeBytes)
  if (typeof raw.includeArchived === 'boolean') policy.includeArchived = raw.includeArchived
  if (typeof raw.includeOrphans === 'boolean') policy.includeOrphans = raw.includeOrphans
  return policy
}

/**
 * Detect cleanup candidates from measured rows.
 *
 * A row's shape is the scan's: `{ id, title, kind, parentId, bytes, archived,
 * lastActivityMs }`. A row with no reason is never listed, so the result is a
 * short list rather than every Session sorted by size.
 * @param {object[]} rows - the measured rows.
 * @param {{ now?: number, policy?: object }} [options] - the clock and the policy.
 * @returns {{ candidates: object[], totals: object, policy: object, notes: string[] }} the suggestions.
 */
export function detectCleanupCandidates(rows, options = {}) {
  const now = Number.isFinite(options.now) ? options.now : Date.now()
  const policy = normalizePolicy(options.policy)
  const present = new Set((Array.isArray(rows) ? rows : []).map((row) => row?.id).filter(Boolean))
  const candidates = []
  const notes = []

  for (const row of Array.isArray(rows) ? rows : []) {
    if (row === null || typeof row !== 'object' || typeof row.id !== 'string') continue
    const reasons = []
    let score = 0
    const bytes = Number.isFinite(row.bytes) ? row.bytes : 0

    if (policy.includeArchived === true && row.archived === true) {
      reasons.push('已归档')
      score += 20
    }

    if (Number.isFinite(row.lastActivityMs) && row.lastActivityMs > 0) {
      const ageDays = Math.floor((now - row.lastActivityMs) / DAY)
      if (ageDays >= policy.idleDays && bytes >= policy.minBytes) {
        reasons.push(`超过 ${policy.idleDays} 天未更新`)
        score += Math.min(60, 20 + Math.floor(ageDays / 60) * 10)
      }
    }

    if (policy.largeBytes > 0 && bytes >= policy.largeBytes) {
      reasons.push(`占用 ${formatBytes(bytes)}`)
      score += 15
    }

    if (policy.includeOrphans === true && typeof row.parentId === 'string' && present.has(row.parentId) === false) {
      reasons.push('父会话已不存在')
      score += 10
    }

    if (reasons.length === 0) continue
    candidates.push({
      id: row.id,
      title: typeof row.title === 'string' ? row.title : '',
      kind: row.kind ?? 'root',
      bytes,
      parentId: typeof row.parentId === 'string' ? row.parentId : null,
      archived: row.archived === true,
      lastActivityMs: Number.isFinite(row.lastActivityMs) ? row.lastActivityMs : null,
      reasons,
      score,
    })
  }

  candidates.sort((left, right) => right.score - left.score || right.bytes - left.bytes || left.id.localeCompare(right.id))
  if (candidates.length === 0) notes.push('按当前规则没有找到建议清理的会话。')

  return {
    candidates,
    totals: {
      count: candidates.length,
      bytes: candidates.reduce((sum, entry) => sum + entry.bytes, 0),
    },
    policy,
    notes,
  }
}

/** Names exported for the unit test. */
export const __cleanup = { DEFAULT_IDLE_DAYS, DEFAULT_MIN_BYTES, DEFAULT_LARGE_BYTES }
