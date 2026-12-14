/**
 * Command-level block fallback for the kaleidosec-pentest Agent preset.
 *
 * This is a deterministic backstop outside the protocol's judgment: it matches
 * command text with stable destructive signatures before the tool body runs.
 * Section 0 boundary judgment still belongs to the protocol; approval is
 * triggered by §0 through the host's native allowed-once flow, never here.
 *
 * The row is a child plugin of the preset, so its `tools/pre-execute`
 * subscription lives on that Agent's scope and dies with it. Plain sessions
 * (standard / PTC / minimal / creator) never see this listener.
 *
 * Rules ship inside the bundle; there is no user-editable rule file, no panel,
 * and no UI. Changing the rules means shipping a new bundle.
 */
import { readFileSync, existsSync, appendFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { homedir } from 'node:os'

export const name = 'kaleidosec-dsh/guard'
export const inject = ['tools']

/** Only tools whose arguments carry command/URL text with stable signatures. */
const SCOPE = new Set(['bash', 'pwsh', 'web_fetch'])

/** Cache bound (ms) for the shared rule store; a shipped file never changes. */
const CACHE_MS = 1000

/** The shipped rule table, resolved relative to this module (bundle-internal). */
const RULES_FILE = join(dirname(fileURLToPath(import.meta.url)), 'rules.json')

/** Where denial events are appended; the ONE approved write exception. */
const HISTORY_DIR = join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'kaleidosec-dsh')
const HISTORY_FILE = join(HISTORY_DIR, 'guard-history.jsonl')
/** Bounded history: keep the newest MAX_LINES on rollover. */
const MAX_LINES = 2000

let cached
let cachedAt = 0

/** Text from one pending execution that a rule can match. */
function argumentsText(exec) {
  const args = exec?.arguments
  if (typeof args === 'string') return args
  if (args === undefined || args === null) return ''
  if (typeof args === 'object') {
    const parts = []
    for (const key of ['command', 'cmd', 'script', 'url', 'input', 'text']) {
      if (typeof args[key] === 'string') parts.push(args[key])
    }
    if (typeof args.method === 'string') parts.unshift(`-X ${args.method}`)
    if (parts.length) return parts.join(' ')
    try { return JSON.stringify(args) } catch { return '' }
  }
  return String(args)
}

/**
 * Read the built-in table at most once per second. Missing or malformed table
 * is fail-closed: a deny decision rather than an empty policy.
 */
function rules() {
  const now = Date.now()
  if (cached && now - cachedAt < CACHE_MS) return cached
  cachedAt = now
  if (!existsSync(RULES_FILE)) { cached = null; return null }
  try {
    const parsed = JSON.parse(readFileSync(RULES_FILE, 'utf8'))
    if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.rules)) {
      cached = null
      return null
    }
    cached = parsed.rules
      .filter(r => r && typeof r.id === 'string' && r.enabled !== false &&
        typeof r.pattern === 'string' && r.policy === 'block')
      .sort((a, b) => a.priority - b.priority)
      .map(r => ({ ...r, re: new RegExp(r.pattern, 'i') }))
  } catch {
    cached = null
  }
  return cached
}

/** One decision object shared by the live gate and any future dry-run caller. */
export function decide(table, exec) {
  if (table === null) {
    return { kind: 'deny', reason: 'kaleidosec-dsh: built-in block table is missing or malformed; failing closed', ruleId: 'table-missing' }
  }
  if (!SCOPE.has(exec?.name)) return undefined
  const text = argumentsText(exec)
  if (!text) return undefined
  // Ascending priority, first hit wins.
  for (const rule of table) {
    if (rule.re.test(text)) {
      return { kind: 'deny', reason: `kaleidosec-dsh: blocked by rule ${rule.id} (${rule.name}); tool body was not executed`, ruleId: rule.id }
    }
  }
  return undefined
}

/** Append one denial event. Best-effort: a failed audit write never allows a call. */
function record(exec, decision) {
  try {
    mkdirSync(HISTORY_DIR, { recursive: true })
    appendFileSync(HISTORY_FILE, JSON.stringify({
      at: new Date().toISOString(),
      toolName: exec?.name,
      ruleId: decision.ruleId,
      policy: 'block',
      sessionId: exec?.agent?.session?.id,
    }) + '\n', 'utf8')
    // Bounded rollover: only when the file grew past twice the cap.
    const lines = readFileSync(HISTORY_FILE, 'utf8').split('\n').filter(Boolean)
    if (lines.length > MAX_LINES * 2) {
      writeFileSync(HISTORY_FILE, lines.slice(-MAX_LINES).join('\n') + '\n', 'utf8')
    }
  } catch {
    // Auditing is a permitted exception, never a reason to relax the gate.
  }
}

export function apply(ctx) {
  // Load-time existence check: a missing table must not silently become an empty policy.
  rules()
  // ctx.on() already returns a registered disposer that Cordis' effect()
  // collects; wrapping it in another cleanup function would dispose twice.
  ctx.effect(() => ctx.on('tools/pre-execute', (exec, next) => {
    const decision = decide(rules(), exec)
    if (decision === undefined) return next()
    record(exec, decision)
    return decision
  }))
}
