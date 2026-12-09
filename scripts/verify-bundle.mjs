/**
 * Offline verification of the kaleidosec-dsh bundle.
 *
 * No profile installation, no network, no writes to ~/.dsh.
 * Uses the installed dsh's own YAML dialect (js-yaml + app-boot schema).
 *
 *   node scripts/verify-bundle.mjs [--dump-config <path>]
 *
 * With --dump-config, also asserts that the real composed profile tree carries
 * the exact same persona prefix. Without it, checks the patch layer alone.
 */
import { createRequire } from 'node:module'
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire('C:/Users/Aquan/AppData/Roaming/npm/node_modules/@deepseek-ai/dsh/package.json')
const yaml = require('js-yaml')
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
  ...files('skills/kaleidosec/references'),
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

// 3. every references/ card named in the protocol exists
const mentioned = new Set([...protocol.matchAll(/references\/([\w./-]+)/g)].map(m => m[1]))
const missing = [...mentioned].filter(m => m.endsWith('.md') && !generated.has('skills/kaleidosec/references/' + m))
check('all protocol reference cards shipped', missing.length === 0, missing.join(', ') || `${mentioned.size} mentions`)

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
const standardFile = 'C:/Users/Aquan/AppData/Roaming/npm/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-web-app/presets/standard.patch.yml'
const standardIds = new Set(loadYaml(standardFile)[0].insert[0].config.plugins.map(e => e.id))
const extraIds = plugins.map(p => p.id).filter(id => !standardIds.has(id))
check('no new tool rows beyond preset-standard', extraIds.length === 0, extraIds.join(', ') || `${plugins.length} standard rows`)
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
