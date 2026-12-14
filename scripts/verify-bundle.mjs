/**
 * Offline verification of the kaleidosec-dsh bundle.
 *
 * No profile installation, no network, no writes to ~/.dsh.
 * Uses the installed dsh's own YAML dialect (js-yaml + app-boot schema) and
 * its built-in standard.patch.yml as the tool-surface baseline. This is a
 * LOCAL DEV TOOL: it locates the global dsh installation via `npm root -g`
 * (or DSH_HOME_PACKAGES) and fails loudly with a setup hint if unavailable.
 * It is not part of the published bundle's runtime.
 *
 *   node scripts/verify-bundle.mjs [--dump-config <path>]
 *
 * With --dump-config, also asserts that the real composed profile tree carries
 * the exact same persona prefix. Without it, checks the patch layer alone.
 */
import { createRequire } from 'node:module'
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..')
function dshInstallRoot() {
  const override = process.env.DSH_HOME_PACKAGES
  if (override) return override
  try {
    return execFileSync('npm', ['root', '-g'], { encoding: 'utf8', shell: process.platform === 'win32' }).trim()
  } catch (error) {
    console.error('ERROR: cannot locate the global dsh install with `npm root -g`.')
    console.error('Set DSH_HOME_PACKAGES to the global node_modules directory that contains @deepseek-ai/dsh.')
    console.error(String(error))
    process.exit(2)
  }
}
const installRoot = dshInstallRoot()
const dshPackage = join(installRoot, '@deepseek-ai', 'dsh', 'package.json')
if (!existsSync(dshPackage)) {
  console.error(`ERROR: no @deepseek-ai/dsh install at ${installRoot}.`)
  console.error('Set DSH_HOME_PACKAGES to the global node_modules directory used by your dsh install.')
  process.exit(2)
}
const require = createRequire(dshPackage)
const yaml = require('js-yaml')
const standardFile = join(installRoot, '@deepseek-ai', 'dsh', 'node_modules', '@deepseek-ai',
  'dsh-web-app', 'presets', 'standard.patch.yml')
if (!existsSync(standardFile)) {
  console.error(`ERROR: built-in standard.patch.yml not found at ${standardFile}.`)
  console.error('Check the dsh version (baseline 0.2.2-rc.5) or set DSH_HOME_PACKAGES.')
  process.exit(2)
}
const JsExpr = new yaml.Type('tag:yaml.org,2002:js', {
  kind: 'scalar', resolve: d => typeof d === 'string', construct: d => ({ __jsExpr: d }),
})
const schema = yaml.JSON_SCHEMA.extend(JsExpr)
const loadYaml = p => yaml.load(readFileSync(p, 'utf8'), { schema })
const read = p => readFileSync(join(repo, p), 'utf8').replace(/\r\n/g, '\n')
const sha = s => createHash('sha256').update(s, 'utf8').digest('hex')
const failures = []
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`)
  if (!ok) failures.push(name)
}

// 1. manifest + single source
const pkg = JSON.parse(read('package.json'))
const manifest = JSON.parse(read('generated/MANIFEST.json'))
const prefix = read('generated/persona-prefix.md')
const skill = read('skills/kaleidosec/SKILL.md')
const protocol = prefix.slice(prefix.indexOf('# Kaleidosec'))
const hashText = read('skills/kaleidosec/SKILL.md.sha256').trim()

check('package declares exactly one bundle patch', pkg.dsh?.bundle?.patch === './cordis.patch.yml')
const depKeys = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies, ...pkg.peerDependencies })
check('no runtime dependencies', depKeys.length === 0, depKeys.join(', ') || 'none')
check('protocol hash matches SKILL.md body', sha(protocol) === hashText, hashText.slice(0, 12))
check('protocol hash matches MANIFEST', sha(protocol) === manifest.protocolSha256)
check('prefix = identity + protocol', prefix.endsWith(protocol))
check('SKILL.md carries the same protocol body', skill.trimEnd().endsWith(protocol.trimEnd()))
check('persona prefix has no template groups', !prefix.includes('{{'))
check('prefix contains section 0 and section 9', prefix.includes('## 0. Hard boundaries') && prefix.includes('## 9. Entering depth'))

// 2. generated products are byte-identical to the manifest
const files = dir => readdirSync(join(repo, dir), { withFileTypes: true }).flatMap(e =>
  e.isDirectory() ? files(join(dir, e.name)) : [relative(repo, join(repo, dir, e.name)).replace(/\\/g, '/')])
const generated = new Set([
  'cordis.patch.yml', 'generated/persona-prefix.md', 'generated/MANIFEST.json',
  'skills/kaleidosec/SKILL.md', 'skills/kaleidosec/SKILL.md.sha256',
  ...files('skills/kaleidosec/references'), ...files('skills/kaleidosec/modes'),
])
const drift = []
for (const [name, expected] of Object.entries(manifest.files)) {
  if (sha(read(name)) !== expected) drift.push(name)
}
check('every generated hash matches MANIFEST', drift.length === 0, drift.join(', ') || `${Object.keys(manifest.files).length} files`)
check('no unmanifested generated files',
  [...generated].every(f => f === 'generated/MANIFEST.json' || f in manifest.files))
check('reference tree is complete', manifest.referenceFiles === files('skills/kaleidosec/references').length,
  `${manifest.referenceFiles} files`)
check('mode cards shipped', manifest.modeFiles === 2 &&
  ['standard.md', 'deep.md'].every(n => generated.has(`skills/kaleidosec/modes/${n}`)),
  `${manifest.modeFiles} files`)
check('no personal paths in generated products',
  !/(?:[A-Za-z]:\\|E:\/projects|[A-Za-z]:\/Users)/.test(JSON.stringify(manifest) + read('cordis.patch.yml').split('\n').slice(0, 8).join('\n')))

// 3. every references/ or modes/ card named in the protocol exists
const mentionedRefs = new Set([...protocol.matchAll(/references\/([\w./-]+)/g)].map(m => m[1]))
const mentionedModes = new Set([...protocol.matchAll(/modes\/([\w./-]+)/g)].map(m => m[1]))
const missingRefs = [...mentionedRefs].filter(m => m.endsWith('.md') && !generated.has('skills/kaleidosec/references/' + m))
const missingModes = [...mentionedModes].filter(m => m.endsWith('.md') && !generated.has('skills/kaleidosec/modes/' + m))
check('all protocol reference cards shipped', missingRefs.length === 0, missingRefs.join(', ') || `${mentionedRefs.size} mentions`)
check('all protocol mode cards shipped', missingModes.length === 0, missingModes.join(', ') || `${mentionedModes.size} mentions: ${[...mentionedModes].join(', ')}`)

// 4. the patch layer itself
const patches = loadYaml(join(repo, 'cordis.patch.yml'))
check('patch is one insert layer', patches.length === 1 && Array.isArray(patches[0].insert) && patches[0].insert.length === 1)
const row = patches[0].insert[0]
check('preset row identity', row.name === '@deepseek-ai/dsh-agent-preset' && row.config.id === 'kaleidosec-pentest')
check('preset display name', row.config.name === '渗透决策模式')
check('no selectedDefault / default override', !('selectedDefault' in row.config) && !('default' in row.config))
const plugins = row.config.plugins
const persona = plugins.find(p => p.id === 'persona')
const skillfs = plugins.find(p => p.id === 'skill-filesystem')
check('persona uses prefix (not text)', persona?.name === '@deepseek-ai/dsh-persona' && typeof persona.config.prefix === 'string' && !('text' in persona.config))
check('patch prefix == generated prefix', persona.config.prefix === prefix)
check('customSkillDirs points inside the bundle',
  skillfs?.config?.customSkillDirs?.[0]?.__jsExpr?.includes("resolve('kaleidosec-dsh/package.json')") &&
  skillfs.config.customSkillDirs[0].__jsExpr.includes("'skills', 'kaleidosec'"))
// One designed extra row: the bundle's own command-level block fallback.
// Registered by name, not merely "allowed": any other extra id still fails.
const GUARD_ID = 'guard'
const GUARD_NAME = 'kaleidosec-dsh/guard'
const standardIds = new Set(loadYaml(standardFile)[0].insert[0].config.plugins.map(e => e.id))
const extraIds = plugins.map(p => p.id).filter(id => !standardIds.has(id))
check('exactly one registered tool row beyond preset-standard',
  extraIds.length === 1 && extraIds[0] === GUARD_ID && plugins.at(-1).id === GUARD_ID,
  extraIds.join(', ') || `${plugins.length} standard rows`)
// Verify the guard row on its own, then compare the remaining 23 rows to the
// built-in standard field-for-field (the walker is index-aligned).
const guardRow = plugins.at(-1)
const comparedPlugins = plugins.slice(0, -1)
check('guard row is the registered block fallback',
  guardRow?.name === GUARD_NAME && !('config' in (guardRow ?? {})) &&
  !/storage-|ui-|preset-root|\.js\b/.test(JSON.stringify(guardRow)),
  guardRow?.name)
const standardPlugins = loadYaml(standardFile)[0].insert[0].config.plugins
const fieldDiffs = []
const walk = (id, x, y, path = '') => {
  if (typeof x !== typeof y || x === null || y === null || typeof x !== 'object') {
    if (x !== y) fieldDiffs.push(`${id}${path}`)
    return
  }
  if (Array.isArray(x)) {
    if (!Array.isArray(y) || x.length !== y.length) { fieldDiffs.push(`${id}${path}[len]`); return }
    x.forEach((v, i) => walk(id, v, y[i], `${path}[${i}]`))
    return
  }
  for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) walk(id, x[k], y[k], `${path}.${k}`)
}
for (let i = 0; i < standardPlugins.length; i++) walk(standardPlugins[i].id, standardPlugins[i], comparedPlugins[i])
const unexpected = fieldDiffs.filter(d => !d.startsWith('persona.config.prefix') && !d.startsWith('skill-filesystem.config.customSkillDirs'))
check('only designed field differences from standard', unexpected.length === 0 && comparedPlugins.length === standardPlugins.length,
  unexpected.join(', ') || `${fieldDiffs.length} designed differences`)
check('guard code and rules are manifested',
  'lib/guard.js' in manifest.files && 'lib/rules.json' in manifest.files &&
  sha(read('lib/guard.js')) === manifest.files['lib/guard.js'] &&
  sha(read('lib/rules.json')) === manifest.files['lib/rules.json'])
check('guard rules are block-only and scoped', (() => {
  const rules = JSON.parse(read('lib/rules.json'))
  return rules.version === 1 && Array.isArray(rules.rules) &&
    rules.rules.length > 0 && rules.rules.length <= 16 &&
    rules.rules.every(r => r.enabled !== false && r.policy === 'block' &&
      typeof r.pattern === 'string' && Array.isArray(r.hit) && Array.isArray(r.miss)) &&
    JSON.stringify(rules.scope) === JSON.stringify(['bash', 'pwsh', 'web_fetch'])
})(), 'block-only, hit/miss table, three-tool scope')
// Adding "exports" makes Node's subpath list closed. The patch's customSkillDirs
// !!js expression resolves 'kaleidosec-dsh/package.json' via createRequire, and
// the guard row resolves 'kaleidosec-dsh/guard'; both must stay exported or the
// whole preset fails to load with ERR_PACKAGE_PATH_NOT_EXPORTED.
check('every bundle subpath used by the patch is exported', (() => {
  const ex = pkg.exports ?? {}
  const used = [...JSON.stringify(row).matchAll(/resolve\('([^']+)'\)/g)].map(m => m[1])
  const names = [GUARD_NAME, ...used]
  return names.every(n => {
    const key = './' + n.slice(n.indexOf('/') + 1)
    return typeof ex[key] === 'string' && existsSync(join(repo, ex[key]))
  })
})(), `exports: ${Object.keys(pkg.exports ?? {}).join(', ')}`)
check('no UI / storage / JS plugin rows', !/storage-|ui-|preset-root|\.js\b/.test(JSON.stringify(row)))

// 5. optional: verify a real `dsh --dump-config --patch ./cordis.patch.yml` tree
const dumpArg = process.argv.indexOf('--dump-config')
if (dumpArg >= 0) {
  const tree = loadYaml(resolve(process.argv[dumpArg + 1]))
  const composed = tree.find(e => e.id === 'preset-kaleidosec-pentest')
  check('composed tree carries the preset', composed?.config?.id === 'kaleidosec-pentest')
  const cp = composed.config.plugins.find(p => p.id === 'persona').config.prefix
  check('composed prefix == generated prefix (no truncation or folding loss)', cp === prefix,
    `${cp.length} chars`)
  check('composed customSkillDirs preserved',
    composed.config.plugins.find(p => p.id === 'skill-filesystem').config.customSkillDirs[0].__jsExpr === skillfs.config.customSkillDirs[0].__jsExpr)
  check('no instructionFileCandidates override', !tree.some(e => JSON.stringify(e).includes('instructionFileCandidates')))
}

console.log(`\n${failures.length ? `FAILED: ${failures.join(', ')}` : 'ALL CHECKS PASSED'}`)
process.exit(failures.length ? 1 : 0)
