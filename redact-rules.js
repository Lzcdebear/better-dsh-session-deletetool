/**
 * better-dsh-session-deletetool — the redaction rule registry.
 *
 * Every category is a set of rules with one shape:
 *
 *   { id, category, priority, label, detect, validate, defaultEnabled }
 *
 * `detect(text, context)` returns raw spans `{ start, end }`; `validate(value,
 * context)` may reject a span a regex matched too eagerly. Adding a category is
 * a matter of registering rules here: the engine in `redact.js` collects spans,
 * resolves overlaps, assigns placeholders and rewrites the text once.
 *
 * Priorities (higher wins an overlap): credentials 100, banned words 80, paths
 * 60, identity 45, phone/email 40, IP 20, URL secrets 10. URL secrets are the
 * lowest because their span sits inside a URL whose parameter name must survive;
 * identity outranks phone because an 18-digit number is never a phone number.
 *
 * Detection is cheap-first: a category runs its literal guard (`guard`) before
 * its regexes, so a conversation that mentions no key never pays for the
 * entropy scan.
 */

/** One day of digits, for the validators. */
const DIGITS = /\d/u

/** NFKC-normalize one string without throwing on odd input. */
export function normalizeText(value) {
  try {
    return String(value).normalize('NFKC')
  } catch {
    return String(value)
  }
}

/** Shannon entropy in bits per character. */
export function entropyOf(value) {
  const text = String(value)
  if (text === '') return 0
  const counts = new Map()
  for (const char of text) counts.set(char, (counts.get(char) ?? 0) + 1)
  let entropy = 0
  for (const count of counts.values()) {
    const probability = count / text.length
    entropy -= probability * Math.log2(probability)
  }
  return entropy
}

/**
 * Whether one string looks like a structured identifier rather than a secret:
 * a UUID, a git commit hash, a pure hex digest, or a dotted version.
 * These are the false positives an entropy detector is expected to reject.
 * @param {string} value - the candidate.
 * @returns {boolean} whether it is conventionally non-secret.
 */
export function looksStructured(value) {
  const text = String(value)
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(text)) return true
  if (/^[0-9a-f]{40}$/iu.test(text)) return true
  if (/^[0-9a-f]{32,}$/iu.test(text)) return true
  if (/^\d+(?:\.\d+){2,}$/u.test(text)) return true
  return false
}

/** The Chinese ID checksum: weights and the residue table. */
const ID_WEIGHTS = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2]
const ID_CHECK = ['1', '0', 'x', '9', '8', '7', '6', '5', '4', '3', '2']

/**
 * Validate an 18-character Chinese resident ID number.
 * @param {string} value - the candidate.
 * @returns {boolean} whether the checksum digit agrees.
 */
export function isValidChineseId(value) {
  const text = String(value).toUpperCase()
  if (!/^\d{17}[\dX]$/u.test(text)) return false
  let sum = 0
  for (let index = 0; index < 17; index += 1) sum += Number(text[index]) * ID_WEIGHTS[index]
  return ID_CHECK[sum % 11] === text[17].toLowerCase()
}

/**
 * Validate a bank card number with the Luhn checksum.
 * @param {string} value - digits only, 13 to 19 of them.
 * @returns {boolean} whether the checksum agrees.
 */
export function isValidLuhn(value) {
  const digits = String(value).replace(/\D/gu, '')
  if (digits.length < 13 || digits.length > 19) return false
  let sum = 0
  let double = false
  for (let index = digits.length - 1; index >= 0; index -= 1) {
    let digit = Number(digits[index])
    if (double) {
      digit *= 2
      if (digit > 9) digit -= 9
    }
    sum += digit
    double = !double
  }
  return sum % 10 === 0
}

/** Walk one regex over a text and turn matches into spans. */
function spansFrom(text, regex, validate, category) {
  const spans = []
  if (!regex.global) regex = new RegExp(regex.source, `${regex.flags}g`)
  for (const match of text.matchAll(regex)) {
    if (match.index === undefined) continue
    const value = match[0]
    if (value === '') continue
    if (typeof validate === 'function' && !validate(value)) continue
    spans.push({ start: match.index, end: match.index + value.length, category })
  }
  return spans
}

/** Whether a text carries any character a credential rule needs. */
function hasAsciiCandidate(text) {
  return /[A-Za-z0-9_+/=.-]{16,}/u.test(text)
}

/** Words that mark a nearby high-entropy string as a secret. */
const SECRET_KEYWORDS = /(?:key|token|secret|password|passwd|pwd|auth|apikey|credential|bearer)/iu

/**
 * The high-entropy credential detector.
 *
 * A candidate is a run of at least 20 token-ish characters whose entropy clears
 * 3.5 bits/char and that is not a UUID, git hash or hex digest. It only counts
 * when a credential keyword appears within 80 characters before it, because a
 * random-looking run without that context is far more often an id or a hash.
 * @param {string} text - the source.
 * @returns {Array<{ start: number, end: number, category: string }>} the spans.
 */
function detectEntropyCredentials(text) {
  const spans = []
  const candidates = /[A-Za-z0-9_+/=.-]{20,}/gu
  for (const match of text.matchAll(candidates)) {
    const value = match[0]
    if (looksStructured(value)) continue
    if (entropyOf(value) < 3.5) continue
    const start = match.index ?? 0
    const window = text.slice(Math.max(0, start - 80), start)
    if (!SECRET_KEYWORDS.test(window)) continue
    spans.push({ start, end: start + value.length, category: 'credential' })
  }
  return spans
}

/** A Windows path candidate: a drive letter, then path characters. */
function detectWindowsPaths(text, mode) {
  const spans = []
  const userPath = /[A-Za-z]:[\\/]+Users[\\/]+[^\\/\s"'<>|,;:*?\r\n]+/giu
  const drivePath = /[A-Za-z]:(?:[\\/][^\s"'<>|,;:*?\r\n]{1,120})+/gu
  const uncPath = /\\\\[^\s\\/]+[\\/][^\s"'<>|,;\r\n]+/gu

  for (const match of text.matchAll(userPath)) {
    const start = match.index ?? 0
    const end = start + match[0].length
    if (mode === 'user') {
      // Keep the structure and hide the account name only: the replacement
      // covers exactly the segment after `Users\`.
      const marker = /[\\/]Users[\\/]/iu.exec(match[0])
      const accountStart = start + (marker === null ? 0 : marker.index + marker[0].length)
      spans.push({ start, end, category: 'path', replaceStart: accountStart, replaceEnd: end })
    } else {
      spans.push({ start, end, category: 'path' })
    }
  }
  if (mode !== 'user') {
    for (const match of text.matchAll(drivePath)) {
      const start = match.index ?? 0
      // A URL never carries a drive letter, but a version-like `2:3` might.
      if (/https?:$/iu.test(text.slice(Math.max(0, start - 8), start))) continue
      spans.push({ start, end: start + match[0].length, category: 'path' })
    }
    for (const match of text.matchAll(uncPath)) {
      const start = match.index ?? 0
      spans.push({ start, end: start + match[0].length, category: 'path' })
    }
  }
  return spans
}

/** POSIX path candidates: home directories and tilde paths. */
function detectPosixPaths(text, mode) {
  const spans = []
  if (mode === 'user') {
    for (const match of text.matchAll(/\/(?:home|Users)\/[^/\s"'<>|,;:()\r\n]+/gu)) {
      const start = match.index ?? 0
      const end = start + match[0].length
      const marker = /\/(?:home|Users)\//u.exec(match[0])
      const accountStart = start + (marker === null ? 0 : marker.index + marker[0].length)
      spans.push({ start, end, category: 'path', replaceStart: accountStart, replaceEnd: end })
    }
    return spans
  }
  for (const match of text.matchAll(/(?<![\w/:.\-])\/(?!\/)(?:[\w.@+\-]+\/)*[\w.@+-]+/gu)) {
    const start = match.index ?? 0
    const before = text.slice(Math.max(0, start - 8), start)
    if (/https?:$/iu.test(before) || before.endsWith('://')) continue
    spans.push({ start, end: start + match[0].length, category: 'path' })
  }
  for (const match of text.matchAll(/~\/[^\s"'<>|,;:()\r\n]+/gu)) {
    const start = match.index ?? 0
    spans.push({ start, end: start + match[0].length, category: 'path' })
  }
  return spans
}

/** IP addresses, IPv4 and IPv6, with a validity check. */
function detectIpAddresses(text) {
  const spans = []
  for (const match of text.matchAll(/(?<![\w.])(?:\d{1,3}\.){3}\d{1,3}(?![\w.])/gu)) {
    const value = match[0]
    if (value.split('.').some((part) => Number(part) > 255)) continue
    const start = match.index ?? 0
    spans.push({ start, end: start + value.length, category: 'ip' })
  }
  for (const match of text.matchAll(/(?<![\w:])(?:[0-9a-f]{1,4}:){2,7}[0-9a-f]{1,4}(?![\w:])/giu)) {
    const start = match.index ?? 0
    spans.push({ start, end: start + match[0].length, category: 'ip' })
  }
  return spans
}

/** URL query parameters whose value is a secret. */
function detectUrlSecrets(text) {
  const spans = []
  const pattern = /([?&](?:token|key|api[_-]?key|secret|password|passwd|access[_-]?token|signature|sig|auth)=)([^&#\s"']+)/giu
  for (const match of text.matchAll(pattern)) {
    const start = (match.index ?? 0) + match[1].length
    spans.push({ start, end: start + match[2].length, category: 'urlSecret' })
  }
  return spans
}

/** Known credential prefixes, as an extensible table. */
const CREDENTIAL_PREFIXES = [
  { name: 'OpenAI', pattern: /\bsk-(?:ant-)?[A-Za-z0-9_-]{16,}/gu },
  { name: 'GitHub', pattern: /\b(?:ghp|gho|ghu|ghs|ghr|github_pat)_[A-Za-z0-9_]{16,}/gu },
  { name: 'AWS', pattern: /\bAKIA[0-9A-Z]{16}\b/gu },
  { name: 'Slack', pattern: /\bxox[bpoa]-[A-Za-z0-9-]{10,}/gu },
  { name: 'Google', pattern: /\bAIza[0-9A-Za-z_-]{30,}/gu },
]

/** A JWT: three base64url segments. */
const JWT_PATTERN = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/gu

/** A bearer token with credible length. */
const BEARER_PATTERN = /\bBearer\s+[A-Za-z0-9._~+/=-]{16,}/giu

/** A private-key block. */
const PRIVATE_KEY_PATTERN = /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----[\s\S]*?-----END (?:[A-Z]+ )?PRIVATE KEY-----/gu

/** Labelled credentials: `password: value`, `"apiKey": "value"`. */
const LABELLED_SECRET_PATTERN = /(?:api[_-]?key|apikey|access[_-]?token|auth[_-]?token|refresh[_-]?token|client[_-]?secret|secret|password|passwd|pwd|token)\s*[:=]\s*["']?([^\s"'`,;}{]{8,})/giu

/**
 * The registry. `detect` receives the text and the options; built-in rules are
 * pure functions of those two, which is what lets a test call each of them.
 */
export const REDACTION_RULES = [
  {
    id: 'private-key',
    category: 'credential',
    priority: 100,
    label: '私钥块',
    defaultEnabled: true,
    detect: (text) => spansFrom(text, new RegExp(PRIVATE_KEY_PATTERN.source, 'gu'), undefined, 'credential'),
  },
  {
    id: 'known-key',
    category: 'credential',
    priority: 100,
    label: '已知前缀凭证',
    defaultEnabled: true,
    detect: (text) => {
      const spans = []
      for (const entry of CREDENTIAL_PREFIXES) {
        for (const match of text.matchAll(new RegExp(entry.pattern.source, entry.pattern.flags))) {
          spans.push({ start: match.index, end: match.index + match[0].length, category: 'credential' })
        }
      }
      return spans
    },
  },
  {
    id: 'jwt',
    category: 'credential',
    priority: 100,
    label: 'JWT',
    defaultEnabled: true,
    detect: (text) => spansFrom(text, new RegExp(JWT_PATTERN.source, 'gu'), undefined, 'credential'),
  },
  {
    id: 'bearer',
    category: 'credential',
    priority: 100,
    label: 'Bearer 令牌',
    defaultEnabled: true,
    detect: (text) => spansFrom(text, new RegExp(BEARER_PATTERN.source, 'giu'), undefined, 'credential'),
  },
  {
    id: 'labelled-secret',
    category: 'credential',
    priority: 100,
    label: '标注式凭据',
    defaultEnabled: true,
    detect: (text) => {
      const spans = []
      const pattern = new RegExp(LABELLED_SECRET_PATTERN.source, 'giu')
      for (const match of text.matchAll(pattern)) {
        const offset = match[0].lastIndexOf(match[1])
        const start = (match.index ?? 0) + offset
        spans.push({ start, end: start + match[1].length, category: 'credential' })
      }
      return spans
    },
  },
  {
    id: 'entropy-secret',
    category: 'credential',
    priority: 100,
    label: '高熵凭证',
    defaultEnabled: true,
    detect: (text) => {
      if (!hasAsciiCandidate(text) || !SECRET_KEYWORDS.test(text)) return []
      return detectEntropyCredentials(text)
    },
  },
  {
    id: 'email',
    category: 'email',
    priority: 40,
    label: '邮箱',
    defaultEnabled: true,
    detect: (text) => spansFrom(text, /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/gu, undefined, 'email'),
  },
  {
    id: 'phone-cn',
    category: 'phone',
    priority: 40,
    label: '中国大陆手机号',
    defaultEnabled: true,
    detect: (text) => {
      const spans = []
      for (const match of text.matchAll(/(?<!\d)(?:\+?86[\s-]?)?(1[3-9]\d{9})(?!\d)/gu)) {
        const start = (match.index ?? 0) + match[0].lastIndexOf(match[1])
        spans.push({ start, end: start + match[1].length, category: 'phone' })
      }
      return spans
    },
  },
  {
    id: 'phone-e164',
    category: 'phone',
    priority: 40,
    label: '国际 E.164 号码',
    defaultEnabled: true,
    detect: (text) => {
      const spans = []
      for (const match of text.matchAll(/(?<![\d\w])\+([1-9]\d{0,2})[\s-]?(\d{6,13})(?!\d)/gu)) {
        const digits = `${match[1]}${match[2]}`
        if (digits.length < 8 || digits.length > 15) continue
        const start = match.index ?? 0
        spans.push({ start, end: start + match[0].length, category: 'phone' })
      }
      return spans
    },
  },
  {
    id: 'id-card',
    category: 'identity',
    priority: 45,
    label: '身份证号',
    defaultEnabled: true,
    detect: (text) => {
      const spans = []
      for (const match of text.matchAll(/(?<![\dA-Za-z])(\d{17}[\dXx])(?![\dA-Za-z])/gu)) {
        if (!isValidChineseId(match[1])) continue
        const start = match.index ?? 0
        spans.push({ start, end: start + match[0].length, category: 'identity' })
      }
      return spans
    },
  },
  {
    id: 'bank-card',
    category: 'identity',
    priority: 45,
    label: '银行卡号',
    defaultEnabled: true,
    detect: (text) => {
      const spans = []
      for (const match of text.matchAll(/(?<![\dA-Za-z])((?:\d[ -]?){13,19})(?![\dA-Za-z])/gu)) {
        const digits = match[1].replace(/\D/gu, '')
        if (!isValidLuhn(digits)) continue
        if (digits.length === 18 && isValidChineseId(digits)) continue
        const start = match.index ?? 0
        spans.push({ start, end: start + match[0].length, category: 'identity' })
      }
      return spans
    },
  },
  {
    id: 'ip-address',
    category: 'ip',
    priority: 20,
    label: 'IP 地址',
    defaultEnabled: true,
    detect: (text) => detectIpAddresses(text),
  },
  {
    id: 'url-secret',
    category: 'urlSecret',
    priority: 10,
    label: '带敏感参数的 URL',
    defaultEnabled: true,
    detect: (text) => detectUrlSecrets(text),
  },
  {
    id: 'windows-path',
    category: 'path',
    priority: 60,
    label: 'Windows 路径',
    defaultEnabled: true,
    detect: (text, context) => detectWindowsPaths(text, context?.pathMode === 'user' ? 'user' : 'all'),
  },
  {
    id: 'posix-path',
    category: 'path',
    priority: 60,
    label: 'POSIX 路径',
    defaultEnabled: true,
    detect: (text, context) => detectPosixPaths(text, context?.pathMode === 'user' ? 'user' : 'all'),
  },
]

/** The categories a settings page can switch independently. */
export const REDACTION_CATEGORIES = [
  {
    id: 'path',
    label: '本地文件路径',
    description: 'Windows、UNC、/home、/Users 与 ~/ 路径。可只替换用户名段，或整段替换。',
    defaultEnabled: true,
  },
  {
    id: 'credential',
    label: 'API Key 与凭证',
    description: '已知前缀（sk-、ghp_、AKIA、xoxb-、AIza）、关键词附近的高熵字符串、JWT、Bearer。',
    defaultEnabled: true,
  },
  {
    id: 'phone',
    label: '手机号',
    description: '中国大陆手机号与国际 E.164 号码。',
    defaultEnabled: true,
  },
  {
    id: 'email',
    label: '邮箱',
    description: '常见的 mail@host.tld 形式。',
    defaultEnabled: true,
  },
  {
    id: 'identity',
    label: '身份证号、银行卡号',
    description: '18 位身份证带校验位验证，13 到 19 位银行卡带 Luhn 验证。',
    defaultEnabled: true,
  },
  {
    id: 'ip',
    label: 'IP 地址',
    description: 'IPv4 与 IPv6 地址。',
    defaultEnabled: true,
  },
  {
    id: 'banned',
    label: '自定义违禁词',
    description: '用户维护的词表，支持纯文本与正则，大小写不敏感，按全半角归一化匹配。',
    defaultEnabled: true,
  },
  {
    id: 'urlSecret',
    label: '带敏感参数的 URL',
    description: 'query 中出现 token、key、secret、password、signature 等参数时只隐藏参数值。',
    defaultEnabled: true,
  },
]

/** The placeholder prefix each category uses. */
export const PLACEHOLDER_NAMES = {
  path: 'PATH',
  credential: 'CREDENTIAL',
  phone: 'PHONE',
  email: 'EMAIL',
  identity: 'IDENTITY',
  ip: 'IP',
  banned: 'BANNED',
  urlSecret: 'SECRET',
}

/** Names exported for the unit test. */
export const __rules = { detectWindowsPaths, detectPosixPaths, detectIpAddresses, detectUrlSecrets, detectEntropyCredentials, CREDENTIAL_PREFIXES, DIGITS }
