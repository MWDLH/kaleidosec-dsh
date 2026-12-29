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
const addendum = read('lib/persona-addendum.md')
const ADDENDUM_SEP = '\n---\n\n'
const addendumAt = prefix.indexOf(ADDENDUM_SEP)
const protocol = prefix.slice(prefix.indexOf('# Kaleidosec'), addendumAt >= 0 ? addendumAt : undefined)
const addendumBlock = addendumAt >= 0 ? prefix.slice(addendumAt + ADDENDUM_SEP.length) : ''
const hashText = read('skills/kaleidosec/SKILL.md.sha256').trim()

check('package declares exactly one bundle patch', pkg.dsh?.bundle?.patch === './cordis.patch.yml')
const depKeys = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies, ...pkg.peerDependencies })
check('no runtime dependencies', depKeys.length === 0, depKeys.join(', ') || 'none')
check('protocol hash matches SKILL.md body', sha(protocol) === hashText, hashText.slice(0, 12))
check('protocol hash matches MANIFEST', sha(protocol) === manifest.protocolSha256)
check('prefix = identity + protocol + adapter addendum', prefix === (prefix.slice(0, prefix.indexOf('# Kaleidosec')) + protocol + prefix.slice(addendumAt)) && addendumAt > 0 && prefix.endsWith(addendum))
check('addendum hash matches MANIFEST', sha(addendum) === manifest.addendumSha256, String(manifest.addendumSha256 || '').slice(0, 12))
check('R-9 server persona marker is derived from addendumSha256 and printed at the addendum top',
  manifest.addendumMarker === 'ksd-' + String(manifest.addendumSha256 || '').slice(0, 12) &&
  addendumBlock.startsWith('<!-- adapter addendum marker: ' + manifest.addendumMarker + ' -->\n## DSH runtime') &&
  prefix.includes('<!-- adapter addendum marker: ' + manifest.addendumMarker + ' -->\n' + addendum),
  String(manifest.addendumMarker || ''))
check('adapter addendum covers ask-user, MCP tools and rating line', addendum.includes('ask_user_question') && addendum.includes('MCP tools') && addendum.includes('评级：') && addendum.includes('Ask before you park'))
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
// Two insert layers: the preset row, and the bare package-root row that lets
// dsh-client-modules discover our dsh.client declaration. Both are registered
// by exact shape, not merely "allowed".
check('package root has an importable host half', (() => {
  const ex = pkg.exports ?? {}
  const root = ex['.']
  const host = typeof root === 'string' ? root : root?.default
  return pkg.main === 'lib/index.js' && host === './lib/index.js' &&
    existsSync(join(repo, host)) && sha(read('lib/index.js')) === manifest.files['lib/index.js'] &&
    /export function apply\(\)\s*\{\s*\}/.test(read('lib/index.js'))
})(), 'exports ".", main, inert apply, manifested')
check('patch layers are the two registered inserts', patches.length === 2 &&
  patches.every(p => Array.isArray(p.insert) && p.insert.length === 1) &&
  patches[0].insert[0].name === '@deepseek-ai/dsh-agent-preset' &&
  patches[1].insert[0].id === 'kaleidosec-dsh' && patches[1].insert[0].name === 'kaleidosec-dsh' &&
  !('config' in patches[1].insert[0]),
  `${patches.length} layers`)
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
check('client half is registered and read-only', (() => {
  const cl = pkg.dsh?.client
  const src = read('lib/client.js')
  return cl?.platform === 'web' && cl?.immediately === true &&
    Array.isArray(cl.inject) && cl.inject.includes('@deepseek-ai/dsh-client-ui-conversation') &&
    src.startsWith("window.__ModuleLoader__.load({id:'kaleidosec-dsh',") &&
    src.includes("name:'conversation.view',id:'kaleidosec'") &&
    !/\b(writeFile|appendFile|createWriteStream|node:fs|mkdirSync)\b/.test(src) &&
    sha(src) === manifest.files['lib/client.js']
})(), 'factory id = package root, conversation slot declared, no write calls')
check('view entry uses standard props + effect loader (not entry inject)', (() => {
  const src = read('lib/client.js')
  // Design choice, not a renderer limitation: entry inject works in this slot
  // (dsh runtime source verified 2026-12-17); the old blank view came from a
  // factory reading undeclared services. We keep standard props + effect loader
  // and register it as an implementation fact.
  return !src.includes('inject:sessionId=>') &&
    src.includes("name:'conversation.view',id:'kaleidosec'") &&
    src.includes('Entry inject itself is supported in this slot') &&
    src.includes("'This view belongs to the Kaleidosec preset'") &&
    src.includes('async function loadViewData(ctx,sessionId,relBase)')
})(), 'standard props + effect loader by design; no bare entry inject')
check('view data comes from a read-only remote loader', (() => {
  const src = read('lib/client.js')
  // Data layer (A line): all bytes come from workspaceFiles.read; the namespace
  // exposes no write method. Negative: no direct filesystem/ctx.fs reads.
  return     src.includes('const rf=ctx.remote?.workspaceFiles;') &&
    src.includes('rf.read(sessionId,') &&
    src.includes('res&&res.ok?') &&
    src.includes('reason:\'state-unreadable\'') &&
    src.includes('reason:\'state-invalid\'') &&
    src.includes("reason:'load-error'") &&
    !/ctx\.fs/.test(src) &&
    !/\b(writeFile|appendFile|createWriteStream|node:fs|mkdirSync)\b/.test(src)
})(), 'workspaceFiles.read only, RemoteResult checked, no ctx.fs direct read')
check('view loader is preset-gated and effect-scoped', (() => {
  const src = read('lib/client.js')
  return src.includes('if(!isPreset||!sessionId) { setData(undefined); return }') &&
    src.includes('React.useEffect(()=>{') &&
    src.includes("const rel='.kaleidosec/tasks/'+String(sessionId);") &&
    src.includes('loadViewData(ctx,sessionId,rel)') &&
    src.includes('},[sessionId,isPreset,refreshTick]);') &&
    src.includes('once-per-file-at-view-open: no polling') &&
    src.includes("'Kaleidosec view is loading'")
})(), 'no remote read for non-preset sessions, effect-driven, explicit loading state')
check('report format is definition-only', (() => {
  const fmt = JSON.parse(read('lib/report-format.json'))
  return fmt.schema === 1 && JSON.stringify(fmt.levels) === JSON.stringify(['严重', '高危', '中危', '低危']) &&
    fmt.placeholder === '待确认' && fmt.rationale.includes('human') &&
    fmt.upperBound === 'verification' && fmt.sortKey === 'severity' &&
    sha(read('lib/report-format.json')) === manifest.files['lib/report-format.json'] &&
    !existsSync(join(repo, 'lib/report-draft.json'))
})(), 'four levels, placeholder, upper bound, no draft file')
check('view wording and normalization are generalized', (() => {
  const cl = read('lib/client.js')
  const src = read('src/client-entry.js')
  return cl.includes("label:'发现'") && cl.includes('证据强度表示验证程度') &&
    cl.includes('没有达到发现门槛') &&
    src.includes('normalizeAsset') && src.includes('assetMatches') &&
    src.includes('assetMatches(a, c.fact') && src.includes("aliases.find(a => !a.includes('/')) || aliases[0]") &&
    src.includes("readStrategy: 'once-per-file-at-view-open'") &&
    JSON.parse(read('lib/write-contract.json')).readStrategy.includes('one read per file')
})(), 'findings naming, verification-strength note, asset normalization, read strategy')
check('findings/assets derive from real schema and legacy schema', (() => {
  const src = read('src/client-entry.js')
  const cl = read('lib/client.js')
  const t = read('scripts/test-views.mjs')
  // Real state.json declares findings in a top-level findings[].file and hosts
  // in scope.hosts; legacy fixtures embed the finding path in confirmed.evidence
  // and hosts in targets[]. Both sources must stay supported — a prior version
  // read only the legacy shape and rendered empty Findings/Assets tabs.
  return src.includes('function findingFileFromRef(ref)') &&
    src.includes("return m ? 'findings/' + m[1] : ''") &&
    src.includes('findings[\\\\/](F-\\d+\\.md)') &&
    src.includes('for (const f of state?.findings || []) add(f && (f.file ?? f.path))') &&
    src.includes('for (const c of state?.confirmed || []) add(c && c.evidence)') &&
    src.includes('for (const host of state?.scope?.hosts || []) add(host)') &&
    src.includes('for (const target of state?.targets || []) add(target)') &&
    // R-11: refs are normalized to `findings/F-00N.md` and deduped by that key;
    // title/recorded fall back to state.findings[] entries.
    src.includes('if (f && !seen.has(f)) { seen.add(f); out.push(f) }') &&
    src.includes('titleOf.set(id, sf.title)') &&
    src.includes('if (sf.recorded) recordedOf.set(id, sf.recorded)') &&
    src.includes('recordedOf.get(key)') &&
    src.includes("const rawTitle = (/^#\\s+(.+)$/m.exec(head) || [])[1] || titleOf.get(key) || repTitle || fid || f") &&
    cl.includes('function findingFileFromRef(ref)') &&
    cl.includes('for (const f of state?.findings || []) add(f && (f.file ?? f.path))') &&
    cl.includes('for (const host of state?.scope?.hosts || []) add(host)') &&
    cl.includes('titleOf.get(key) || repTitle || fid || f') &&
    t.includes('R-11 real-shape fixture: findings from suffix evidence, path name titles, stable display')
})(), 'top-level findings[]/scope.hosts + legacy sources, deduped, title fallback, built into client')
check('view regression tests are self-contained', (() => {
  const t = read('scripts/test-views.mjs')
  return t.includes('fixture-real') && t.includes('legacy schema') &&
    t.includes('dual source') && t.includes('State title for F-001') &&
    t.includes('www.example.test') && t.includes('legacy.example.test') &&
    !/[A-Za-z]:\\|E:\/projects|[A-Za-z]:\/Users/.test(t) &&
    pkg.scripts?.['test:views'] === 'node scripts/test-views.mjs'
})(), 'real + legacy + dual-source/title-fallback covered, no personal paths')
check('assets tab paginates independently of findings level pre-screen', (() => {
  const cl = read('lib/client.js')
  const t = read('scripts/test-views.mjs')
  return cl.includes("const effectiveLevel=tab==='findings'?level:''") &&
    cl.includes('prefilter(list,effectiveLevel,selected,safePage,query,pageSize)') &&
    !cl.includes("typeof list[0]?.verification==='string'?list:[]") &&
    t.includes('D assets tab renders its rows') &&
    t.includes('D assets tab ignores stale findings level')
})(), 'asset rows render + paginate; stale findings level cannot hide them')
check('findings pre-screen marks, batch actions, filter and priority sort are wired', (() => {
  const src = read('lib/client.js')
  const cl = read('src/client-entry.js')
  const t = read('scripts/test-views.mjs')
  return src.includes('const [picked,setPicked]=React.useState({});') &&
    src.includes('const [batchLevel,setBatchLevel]=React.useState(\'\');') &&
    src.includes('checked:!!picked[r.id],onChange:ev=>setPicked({...picked,[r.id]:!!ev.target.checked})') &&
    src.includes('const setMark=(id,v)=>{') &&
    src.includes('const applyBatch=()=>{') &&
    src.includes("children:'已选 '+pickedCount+' 条'") &&
    src.includes("title:'全选本页'") &&
    src.includes("children:'批量设为'") &&
    src.includes("className:'ks-batch-select'") &&
    src.includes('onClick:applyBatch') &&
    src.includes('disabled:!batchLevel') &&
    src.includes('clearPicked') &&
    src.includes("className:'ks-level ks-level-sev'") &&
    src.includes('onClick:()=>setMark(r.id,o)') &&
    src.includes('function sevLabel(v){') &&
    src.includes('children:sevLabel(lv)') &&
    cl.includes('placeholder: viewMeta.placeholder') &&
    cl.includes('const eff = r => (selected && selected[r.id]) || r.severity || r.placeholder || \'\'') &&
    cl.includes('(b.priority || 0) - (a.priority || 0)') &&
    t.includes('R-2 per-row grade button defaults to auto rating with tone (merged column)') &&
    t.includes('B-4 batch apply sets the UI level and clears selection') &&
    t.includes('P0 prefilter sorts by review priority descending')
})(), 'checkbox + per-row select + contextual batch bar (select -> apply) + level filter + priority sort, UI-only')
check('header select-all checkbox and contextual batch bar are wired', (() => {
  const src = read('lib/client.js')
  const t = read('scripts/test-views.mjs')
  return src.includes('const allPagePicked=') &&
    src.includes('const toggleAllPage=checked=>{') &&
    src.includes('toggleAllPage(!!ev.target.checked)') &&
    src.includes('const goPage=p=>{setPage(p);setPicked({});setBatchLevel(\'\');setLevelOpen({})}') &&
    src.includes('pickedCount>0?h(\'div\',{className:\'ks-batch\'') &&
    src.includes("h('button',{className:'ks-batch-btn',onClick:clearPicked,children:'清空选择'})") &&
    t.includes('B-4 header select-all checkbox is wired') &&
    t.includes('B-4 header select-all checks the current page rows') &&
    t.includes('B-4 contextual batch bar appears after selection') &&
    t.includes('B-4 apply is disabled until a level is chosen')
})(), '当前页全选复选框 + 勾选后出现的上下文操作条；清空/翻页清除 picked')
check('B-1 scoped stylesheet is injected via ctx.effect, token-backed, no externals', (() => {
  const src = read('lib/client.js')
  return src.includes('const KALEIDOSEC_CSS=') &&
    src.includes('function mountKaleidosecStyles(ctx)') &&
    src.includes("ctx.effect(()=>{") &&
    src.includes("const id='kaleidosec-dsh'") &&
    src.includes("style[data-plugin=\"'+id+'\"]") &&
    src.includes("document.createElement('style')") &&
    src.includes('tag.dataset.plugin=id') &&
    src.includes('tag.textContent=KALEIDOSEC_CSS') &&
    src.includes('mountKaleidosecStyles(ctx);') &&
    // native tokens carry a static fallback; no external CSS / @import / url()
    /var\(--dsw-alias-[a-z0-9-]+,[#a-z0-9 .(),]+\)/.test(src) &&
    src.includes('var(--dsw-alias-settings-card-fill,') &&
    src.includes('var(--dsw-alias-interactive-bg-hover,') &&
    !src.includes('@import') &&
    !/url\(\s*['"]?https?:/.test(src)
})(), 'effect mount + dispose, ks- scope, --dsw-alias tokens with fallback, no @import/external url')
check('B-1 render markup is ks- scoped, card head/flags rows, two empty states', (() => {
  const src = read('lib/client.js')
  return src.includes("className:'ks-view'") &&
    src.includes("className:'ks-tabs'") &&
    src.includes("className:'ks-tab'+(v.id===tab?' ks-tab-active':'')") &&
    src.includes("onClick:()=>switchTab(v.id)") &&
    src.includes("className:'ks-filter-row'") &&
    src.includes("className:'ks-note'") &&
    src.includes("className:'ks-list'") &&
    src.includes("className:'ks-card ks-card-findings'") &&
    src.includes("className:'ks-card ks-card-assets'") &&
    // fixed-column head row with labelled columns
    src.includes("className:'ks-card-head'") &&
    src.includes("className:'ks-card-main'") &&
    src.includes("text-align:left") &&
    src.includes("className:'ks-col-head ks-col-head-findings'") &&
    src.includes("className:'ks-col-head ks-col-head-assets'") &&
    src.includes('margin-left:auto') &&
    src.includes("className:'ks-strength-cell'") &&
    src.includes("className:'ks-level ks-level-sev'") &&
    src.includes("className:'ks-type-badge'") &&
    src.includes("className:'ks-detail'") &&
    src.includes("className:'ks-pager'") &&
    // both empty states preserved: filtered-empty vs genuinely-empty
    src.includes('当前筛选条件下无结果') &&
    src.includes('rows.length>0?') &&
    src.includes('没有达到发现门槛')
})(), 'ks- scope, left main + trailing flags row, tab resets open, two distinct empty-state texts')
check('B-2 inline glyphs, timeline path, split severity/strength colors, usage guides', (() => {
  const src = read('lib/client.js')
  return src.includes('const GLYPHS={') &&
    src.includes("path:'M4.5 2.5") && src.includes("assets:'M8 0.75") &&
    src.includes("findings:'M8 1.25") && src.includes("report:'M3.5 1.25") &&
    src.includes("fill:'none',stroke:'currentColor'") &&
    src.includes('function icon(name,size)') &&
    src.includes('className:\'ks-timeline\'') &&
    src.includes('className:\'ks-timeline-node\'') &&
    src.includes('\'data-tone\':statusTone(r.status)') &&
    src.includes('className:\'ks-timeline-heading\'') &&
    src.includes('function sevTone(v)') &&
    src.includes('function strengthLevel(v)') &&
    src.includes('className:\'ks-sev\'') &&
    src.includes('className:\'ks-strength\'') &&
    src.includes('可下拉改档（仅界面态，不落盘），非最终等级') &&
    src.includes('const GUIDES={') &&
    src.includes('className:\'ks-guide\'') &&
    src.includes('className:\'ks-empty-hint\'') &&
    // CSS: colored severity tones + strength dots + timeline rail, all ks- scoped
    src.includes(".ks-sev[data-tone='critical']") &&
    src.includes('.ks-strength-dot') &&
    src.includes('.ks-timeline-rail:after') &&
    src.includes('--ks-crit-fg,#521616')
})(), 'inline SVG glyphs, connected path timeline, severity badge vs 4-dot strength, guide + two-tier empty, scoped tokens, low-sat critical tone')
check('B-3/B-4 path folding, search, asset types, severity colors and finding detail are wired', (() => {
  const src = read('lib/client.js')
  const cl = read('src/client-entry.js')
  const t = read('scripts/test-views.mjs')
  return cl.includes('export function assetType(value)') &&
    cl.includes("if (/^[a-f0-9]{32,64}$/.test(s)) return '哈希'") &&
    cl.includes('for (const a of extra || []) add(a)') &&
    cl.includes('homogeneous: /同构|交叉核验|抽样|non-exhaustive/i.test') &&
    cl.includes('detail: head,') &&
    cl.includes('if (q) filtered = filtered.filter(') &&
    src.includes("className:'ks-timeline-heading'") &&
    src.includes("className:'ks-chevron'") &&
    src.includes("children:open[r.id||i]?'▾':'▸'") &&
    src.includes('const PATH_FILTERS=') &&
    src.includes("className:'ks-search'") &&
    src.includes("type:'search',placeholder:'搜索资产'") &&
    src.includes("type:'search',placeholder:'搜索发现（标题 / 资产 / 编号）'") &&
    src.includes("const tone=sevTone(selected[r.id]||r.severity||'')") &&
    src.includes("className:'ks-basic'") &&
    src.includes('function renderMarkdown(text){') &&
    src.includes('function renderFindingDetail(r,copiedReq,setCopiedReq,reproTab,setReproTab,jumpToPath,jumpToAsset,resolveAsset){') &&
    src.includes('function renderAssetDetail(r,jumpToPath,jumpToFinding){') &&
    src.includes('function renderPathDetail(r){') &&
    src.includes('sectionAlias(hm[2].trim())') &&
    src.includes("h('pre',{key:key++,className:'ks-code'") &&
    src.includes("viewMeta.paginate.includes(tab)&&paged.total>0&&!(tab==='findings'&&resultView==='needs')?h('div',{className:'ks-pager'") &&
    src.includes("className:'ks-page-size'") &&
    src.includes("(viewMeta.pageSizes||[10,20,50,100])") &&
    t.includes('B-3 asset type classification is deterministic') &&
    t.includes('B-3 path row is collapsed by default') &&
    t.includes('B-4 finding detail is structured with section aliases and no raw header')
})(), 'collapsible path rows + status filter, asset/finding search, type tags, structured detail parser, always-on pager with page size')
check('B-4 UX: full-width column with side gutters, low-sat palette, legend, fixed columns, de-id, eof, deep tone', (() => {
  const src = read('lib/client.js')
  const cl = read('src/client-entry.js')
  const t = read('scripts/test-views.mjs')
  return src.includes('width:calc(100% - 40px);max-width:none;margin:20px;padding:0;gap:0;background:var(--ks-panel-bg,#f4f6f8);border:1px solid var(--ks-panel-bd,#dfe4ea);border-radius:16px;overflow:hidden') &&
    !src.includes('max-width:min(100%,var(--dsh-chat-content-width,920px))') &&
    src.includes('--ks-low-fg:#276749') && src.includes('--ks-crit-fg:#521616') &&
    src.includes("--ks-med-bg:#fbf3dc") && src.includes("--ks-high-bg:#f9e7e4") &&
    src.includes(".ks-sev[data-tone='low']{color:var(--ks-low-fg,#276749);background:var(--ks-low-bg,#e6f2ea)") &&
    src.includes("grid-template-columns:20px 18px minmax(0,1fr) 142px 96px") &&
    src.includes('function pathLegend(){') && src.includes("className:'ks-legend'") &&
    src.includes("if(/deep_dive|深入/.test(v)) return 'deep';") &&
    src.includes(".ks-timeline-node[data-tone='deep']") &&
    src.includes('function strengthLabel(v){') &&
    src.includes("if(s==='已触发未利用') return '已复现'") &&
    src.includes("if(s==='完整利用链') return '利用链已验证'") &&
    src.includes("if(s==='影响证明') return '影响已证实'") &&
    src.includes('function strengthHint(v){') &&
    src.includes('漏洞描述') && src.includes('复现步骤') && src.includes('误报排除') &&
    src.includes('修复建议（不执行）') &&
    cl.includes('function factListOf(state, factsStr) {') &&
    cl.includes('function pathTitleOf(state, id) {') &&
    src.includes('pathTitle: pathTitleFor(pathId)') &&
    src.includes('factItems: factListFor(factsRaw)') &&
    cl.includes('truncatedFindings') && cl.includes('truncated,') &&
    src.includes('if(!head.eof) truncated.push') &&
    cl.includes('pathTitles: pathIds.map') && cl.includes('facts: cf.map') &&
    src.includes('function renderPathDetail(r){') &&
    src.includes('仅显示前 80 行') &&
    t.includes('B-4 path details are structured and hide internal ids') &&
    t.includes('B-4 finding detail hides id and explains evidence strength') &&
    t.includes('B-4 A1 confirmed-only asset exposes paths and fact text') &&
    t.includes('B-4 truncated finding eof flag is carried on the data') &&
    t.includes('B-4 truncated finding shows a truncation note')
})(), 'full-width column with side gutter, low-saturation palette, status legend, fixed columns, friendly labels, UI de-id with search ids kept, eof truncation, deep_dive tone')
check('B-5 rounded panel surface, tonal layers and centered column headers', (() => {
  const src = read('lib/client.js')
  return src.includes('--ks-panel-bg:#f4f6f8') &&
    src.includes('--ks-panel-head:#e9edf1') &&
    src.includes('.ks-view>.ks-tabs{padding:4px 16px 0;background:var(--ks-panel-head,#e9edf1);border-bottom:1px solid var(--ks-panel-line,#e1e5ea)}') &&
    src.includes('.ks-view>.ks-guide{margin:14px 16px 0;padding:0;align-items:center;background:transparent;border:0;border-radius:0}') &&
    src.includes('.ks-view>.ks-filter-row{padding:12px 16px;border-bottom:1px solid var(--ks-panel-line,#e1e5ea)}') &&
    src.includes('.ks-view>.ks-col-head{margin:12px 16px 0;padding:7px 12px;min-height:34px;box-sizing:border-box;background:var(--ks-panel-card,#ffffff);border:1px solid var(--ks-panel-line,#e1e5ea);border-radius:10px;color:var(--dsw-alias-label-secondary,#57606a)}') &&
    src.includes('.ks-col-head-findings>span:nth-child(n+4){text-align:center}') &&
    src.includes('.ks-col-head-assets>span:nth-child(3){text-align:center}') &&
    src.includes('.ks-card-findings .ks-strength-cell{justify-content:center}') &&
    src.includes('.ks-card-assets .ks-type-badge{justify-self:center}') &&
    src.includes('.ks-view>.ks-list{margin:8px 16px 0;padding-bottom:16px}') &&
    src.includes('.ks-view>.ks-timeline{margin:6px 16px 0;padding:0 0 16px}') &&
    src.includes('.ks-view>.ks-empty{margin:12px 16px 16px;background:var(--ks-panel-card,#ffffff)}')
})(), 'one rounded panel frames tabs and content, full-width dividers, guide on gray surface, boxed white column headers aligned to rows and centered over their columns')
check('B-6 segmented tabs, count chips and page-size pager', (() => {
  const src = read('lib/client.js')
  const cl = read('src/client-entry.js')
  const t = read('scripts/test-views.mjs')
  return src.includes('const [pageSize,setPageSize]=React.useState(viewMeta.pageSize);') &&
    src.includes("className:'ks-chips'") &&
    src.includes("'data-value':o.value") &&
    src.includes('const levelChips=') && src.includes('const assetChips=') &&
    src.includes("value:viewMeta.placeholder,label:viewMeta.placeholder") &&
    src.includes("className:'ks-pager-total',children:'共 '+paged.total+' 条'") &&
    src.includes("className:'ks-pager-size'") &&
    src.includes("onChange:ev=>{setPageSize(Number(ev.target.value));setPage(0);clearPicked();setPathFocus('')}") &&
    cl.includes('export function prefilter(rows, level, selected, page, query, pageSize)') &&
    cl.includes('const size = pageSize || PAGE_SIZE') &&
    cl.includes('pageSizes: [10, 20, 50, 100]') &&
    src.includes('.ks-tab-active,.ks-tab-active:hover{background:var(--ks-panel-card,#ffffff)') &&
    src.includes('.ks-chips{display:flex;align-items:center;flex-wrap:wrap;gap:6px;flex:1 1 auto;min-width:0}') &&
    src.includes('.ks-chip-active{background:var(--ks-act-bg,#e7eff7);border-color:var(--ks-act-bd,#b9cfe4);color:var(--ks-act-fg,#3c678f);font-weight:600}') &&
    src.includes('.ks-page-size{font:inherit;font-size:12px;height:28px;') &&
    t.includes('B-6 prefilter honours pageSize and keeps total') &&
    t.includes('B-6 findings chips show all/effective-level counts from auto ratings') &&
    t.includes('B-6 pager shows total and page-size select 10/20/50/100') &&
    t.includes('B-6 asset chips show all + type counts')
})(), 'gray tab track with white active pill, asset/finding count chips as the filters, pager with total and 10/20/50/100 page sizes')
check('B-7 empty states are centered vertically and horizontally', (() => {
  const src = read('lib/client.js')
  return src.includes('.ks-empty{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;text-align:center;min-height:132px;box-sizing:border-box}') &&
    src.includes('.ks-empty-title,.ks-empty-hint{margin:0;text-align:center}') &&
    src.includes("className:'ks-empty-title'") && src.includes("className:'ks-empty-hint'") &&
    src.includes("className:'ks-empty'")
})(), 'every empty state (filtered, assets, path, report, loading) uses the same centered flex box')
check('R-1 real-run fixes: ratings from prose/report, parked split, compact asset links, strength wording', (() => {
  const src = read('lib/client.js')
  const cl = read('src/client-entry.js')
  const t = read('scripts/test-views.mjs')
  return cl.includes('export function normalizeRating(v)') &&
    cl.includes('export function ratingFromText(text)') &&
    cl.includes('export function parseReportSeverities(text)') &&
    cl.includes('data.reportSeverities') &&
    cl.includes('severityRaw') &&
    cl.includes("title: rawTitle.replace(/^F-\\d+\\s+/, '') || rawTitle") &&
    cl.includes('重激活条件') &&
    src.includes("await readText('report.md',{limit:240})") &&
    src.includes("const repSev = data.reportSeverities && data.reportSeverities[fid]") &&
    src.includes('function linkList(items,render,onPick){') &&
    src.includes("className:'ks-link-list'") &&
    src.includes('.ks-link-list{margin:0;padding:0;') &&
    src.includes("fn?h('button',{key:i,type:'button',className:'ks-link-item',title:t,onClick:fn,children:t}):h('div',{key:i,className:'ks-link-item',title:t,children:t})") &&
    !src.includes("h('ul',{className:'ks-link-list'") &&
    src.includes("if(s==='已触发未利用') return '已用可重放请求复现漏洞存在，尚未进一步验证影响'") &&
    t.includes('R-1 rating words normalize to four levels') &&
    t.includes('R-1 rating is parsed from finding prose') &&
    t.includes('R-1 report findings table provides severity fallback with raw kept') &&
    t.includes('R-1 finding body rating fills severity and F-id prefix is stripped from title') &&
    t.includes('R-1 report severity is used when finding prose omits rating (raw preserved)') &&
    t.includes('R-1 parked reason splits reactivation condition from rationale')
})(), 'real finding files without severity headers still get a rating (prose or report.md table), parked reason split, asset links as compact list, clearer evidence-strength wording')
check('R-2 merged grade column: one colored select is both displayed level and filter source', (() => {
  const src = read('lib/client.js')
  const cl = read('src/client-entry.js')
  const t = read('scripts/test-views.mjs')
  return src.includes("className:'ks-level ks-level-sev'") &&
    src.includes("const tone=sevTone(selected[r.id]||r.severity||'')") &&
    src.includes("const curLevel=selected[r.id]||r.severity||viewMeta.placeholder;") &&
    src.includes("const opened=!!(levelOpen&&levelOpen[r.id]);") &&
    src.includes('const def=auto||viewMeta.placeholder;') &&
    src.includes('if(!v || v===def) delete nxt[id]; else nxt[id]=v;') &&
    src.includes('if(batchLevel===(auto||viewMeta.placeholder)) delete nxt[id]; else nxt[id]=batchLevel;') &&
    !src.includes('人工预筛') &&
    src.includes('等级初始取自自动评级，可下拉改档（仅界面态，不落盘）') &&
    src.includes('.ks-level-sev{height:30px;font-size:12.5px;font-weight:600;') &&
    src.includes(".ks-level-sev[data-tone='critical']{color:var(--ks-crit-fg,#521616)") &&
    cl.includes("const eff = r => (selected && selected[r.id]) || r.severity || r.placeholder || ''") &&
    t.includes('R-2 findings column headers merged and friendly strength label rendered') &&
    t.includes('R-2 prefilter uses auto severity before placeholder') &&
    t.includes('R-2 manual override changes button value and tone') &&
    t.includes('R-2 selecting the auto rating clears the override') &&
    t.includes('R-2 clearing override returns to auto rating') &&
    t.includes('R-2 manual 待确认 override is filterable')
})(), '等级列与人工预筛合并为单个带色调下拉：默认显示自动评级，人工可改档，顶部芯片与筛选按同一有效等级工作，仅界面态')
check('R-3 visual/wb-review fixes: compact gray-caret grade select, no duplicated finding title, robust parked split, port-accurate asset links', (() => {
  const src = read('lib/client.js')
  const cl = read('src/client-entry.js')
  const t = read('scripts/test-views.mjs')
  return src.includes("className:'ks-level-wrap'") &&
    src.includes("className:'ks-level-caret'") &&
    src.includes('.ks-level-caret{position:absolute;right:6px;top:50%;transform:translateY(-50%);font-size:13px;line-height:1;color:#a0a8b0;pointer-events:none}') &&
    src.includes('.ks-level-wrap .ks-level-sev{display:flex;align-items:center;justify-content:center;width:100%;height:28px;padding:0 24px;margin:0;font:inherit;font-size:12.5px;font-weight:600;line-height:1;border-radius:8px;border:1px solid var(--ks-unk-bd,#d4d9de);background:var(--ks-unk-bg,#eef0f2);color:var(--ks-unk-fg,#5f6b73);cursor:pointer;box-sizing:border-box}') &&
    src.includes('.ks-level-menu{position:absolute;left:0;right:0;top:calc(100% + 4px);z-index:30;display:flex;flex-direction:column;padding:4px;') &&
    src.includes('.ks-level-opt{appearance:none;border:0;background:transparent;font:inherit;font-size:12.5px;line-height:1.4;padding:6px 8px;border-radius:6px;text-align:center;') &&
    src.includes('grid-template-columns:20px 18px minmax(0,1fr) 142px 96px') &&
    src.includes('--ks-crit-fg:#521616') && src.includes('--ks-crit-bg:#e7bcbc') && src.includes('--ks-crit-bd:#c48a8a') &&
    src.includes('function renderMarkdown(text){') &&
    src.includes("if(i<lines.length&&/^#\\s+/.test(lines[i])){ i++; continue; }") &&
    src.includes("(verification|asset|path|facts|recorded)\\s*:/.test(lines[i])") &&
    cl.includes("if (!/^\\d+$/.test(tail)) out.add(host)") &&
    cl.includes("const reFromReason = rm ? whyRaw.slice(rm.index + rm[0].length).split(/[\\r\\n；;]/)[0].trim() : ''") &&
    cl.includes("severity: normalizeRating(severityRaw),") &&
    cl.includes("r.severityRaw, r.type") &&
    t.includes('R-3 parked split handles trailing text, newline, no marker and explicit reactivate') &&
    t.includes('R-3 unknown rating words do not break the level select') &&
    t.includes('R-3 IP:port asset links only findings on that port') &&
    t.includes('R-3 grade select is wrapped with a separate caret marker') &&
    t.includes('R-3 finding detail skips leading H1 title and metadata bullets')
})(), 'findings visual fixes: narrower centered grade select with light-gray caret isolated from tone, distinct deep-red critical vs light-red high, finding detail no longer repeats the title/metadata; wb P1-1/P1-2/P2-2/P3 boundaries')
check('R-5 custom grade listbox replaces native select (centered options)', (() => {
  const src = read('lib/client.js')
  const t = read('scripts/test-views.mjs')
  return src.includes("const [levelOpen,setLevelOpen]=React.useState({});") &&
    src.includes("h('button',{type:'button',className:'ks-level ks-level-sev','data-tone':tone,'aria-haspopup':'listbox','aria-expanded':opened") &&
    src.includes("opened?h('span',{className:'ks-level-menu',role:'listbox'") &&
    src.includes("className:'ks-level-opt'+(curLevel===o?' ks-level-opt-active':'')") &&
    src.includes("onClick:()=>setMark(r.id,o)") &&
    src.includes("setLevelOpen({...levelOpen,[r.id]:!opened})") &&
    src.includes('.ks-card-findings{overflow:visible}') &&
    src.includes('.ks-level-opt-active{background:var(--ks-act-bg,#e7eff7);color:var(--ks-act-fg,#3c678f);font-weight:600}') &&
    src.includes(".ks-level-wrap .ks-level-sev[data-tone='critical']{color:var(--ks-crit-fg,#521616);background:var(--ks-crit-bg,#e7bcbc);border-color:var(--ks-crit-bd,#c48a8a)}") &&
    src.includes(".ks-level-wrap .ks-level-sev[data-tone='high']{color:var(--ks-high-fg,#a13c34)") &&
    src.includes(".ks-level-wrap .ks-level-sev[data-tone='medium']{color:var(--ks-med-fg,#7a5a12)") &&
    src.includes(".ks-level-wrap .ks-level-sev[data-tone='low']{color:var(--ks-low-fg,#276749)") &&
    t.includes('R-5 custom grade listbox opens with 5 centered options and marks current') &&
    t.includes('R-5 listbox option is clickable')
})(), 'native select popup could not be centered; grade is now a button + custom listbox with centered options and tone-colored trigger')
check('R-7 real-run fixes: session snapshots, parent/child assets, original asset + vuln path + time, addendum answer recording', (() => {
  const src = read('lib/client.js')
  const cl = read('src/client-entry.js')
  const t = read('scripts/test-views.mjs')
  const add = read('lib/persona-addendum.md')
  return cl.includes('export function originalAssetOf(asset, state)') &&
    cl.includes('export function vulnPathOf(asset, original)') &&
    cl.includes('export function formatRecorded(v)') &&
    src.includes("label:'关联资产',value:assetResolved?linkList([assetResolved],a=>a,a=>()=>jumpToAsset(a)):(assetVal||'—')") &&
    src.includes("label:'漏洞地址',value:r.asset?h('span',{title:r.vulnPath||'',children:r.asset}):'—'") &&
    src.includes("value:r.recorded?formatRecorded(r.recorded):'—'") &&
    !src.includes("label:'所属路径'") &&
    src.includes('const groupAssets=(list)=>{') &&
    src.includes('_children:kids,searchText') &&
    src.includes("className:'ks-asset-group'") &&
    src.includes("' ks-card-sub'") &&
    add.includes('Session task directory (dsh runtime)') &&
    add.includes('用户选择不继续') &&
    add.includes('Do not leave a path parked with its pre-question reason') &&
    t.includes('R-7 original asset, vuln path and readable recorded time')
})(), 'detail shows original asset + full URL address + readable time, addendum requires recording ask_user answers on every affected path (R-10 layout: per-session task dirs)')
check('R-8b asset folding tree + 漏洞地址', (() => {
  const src = read('lib/client.js')
  const t = read('scripts/test-views.mjs')
  const add = read('lib/persona-addendum.md')
  return src.includes("const [expandedAssets,setExpandedAssets]=React.useState({});") &&
    src.includes("className:'ks-asset-toggle'") &&
    src.includes("'aria-expanded':!!o.expanded") &&
    src.includes("children:'子项 '+o.kids") &&
    src.includes("const expanded=!!expandedAssets[r.value]||!!assetQuery.trim();") &&
    src.includes("className:'ks-asset-children'") &&
    src.includes("setExpandedAssets(mem.expandedAssets||{})") &&
    src.includes("label:'漏洞地址',value:r.asset?h('span',{title:r.vulnPath||'',children:r.asset}):'—'") &&
    src.includes('.ks-col-head-assets{grid-template-columns:18px minmax(0,1fr) 76px 16px}') &&
    src.includes('.ks-col-head-assets>span:nth-child(3){display:flex;justify-content:center;text-align:center}') &&
    src.includes('.ks-view>.ks-col-head.ks-col-head-assets{padding-left:10px;padding-right:10px}') &&
    src.includes('.ks-card-sub .ks-card-head{padding-left:36px}') &&
    src.includes('.ks-card-sub .ks-card-main{padding-left:2px}') &&
    src.includes('.ks-card-assets .ks-card-head{display:grid;grid-template-columns:18px minmax(0,1fr) 76px 16px;align-items:center;gap:10px;min-height:46px;padding:6px 10px}') &&
    src.includes('.ks-asset-children{display:flex;flex-direction:column;gap:8px;min-width:0}') &&
    src.includes(".ks-card-sub:before{content:'';position:absolute;left:21px;top:-8px;height:31px;width:14px;border-left:1px solid var(--ks-panel-line,#cfd6dd);border-bottom:1px solid var(--ks-panel-line,#cfd6dd);border-bottom-left-radius:6px;pointer-events:none}") &&
    src.includes('.ks-card-sub:not(:last-child):after{') &&
    add.includes('full accessible URL') &&
    t.includes('R-8b asset parent is collapsed by default with chevron + child count') &&
    t.includes('R-8b clicking chevron expands the child asset under rail container') &&
    t.includes('R-8b search query auto-expands matched child group') &&
    t.includes('R-8b clearing search query restores collapsed state') &&
    t.includes('R-8b 漏洞地址 shows full URL with relative path tooltip; 关联资产 keeps original asset')
})(), 'same-host children fold under parent by default via chevron, same grid columns + rail/elbow connection, search auto-expands; detail shows full URL 漏洞地址 with relative-path tooltip')
check('R-11b task bar simplified (A): own-task label + refresh only, no dropdown, no legacy/engagements listing, no localStorage', (() => {
  const src = read('lib/client.js')
  const cl = read('src/client-entry.js')
  const t = read('scripts/test-views.mjs')
  const wc = JSON.parse(read('lib/write-contract.json'))
  return src.includes('async function loadViewData(ctx,sessionId,relBase)') &&
    src.includes("const rel='.kaleidosec/tasks/'+String(sessionId);") &&
    src.includes('loadViewData(ctx,sessionId,rel)') &&
    src.includes('},[sessionId,isPreset,refreshTick]);') &&
    src.includes('const [refreshTick,setRefreshTick]=React.useState(0);') &&
    src.includes("className:'ks-refresh-btn'") &&
    src.includes("GUIDES[tab]||''}),refreshBtn]") &&
    src.includes('setRefreshTick(t=>t+1)') &&
    src.includes("'本会话任务：'") &&
    src.includes('本会话还没有任务记录') &&
    src.includes('目录名与内容不符') &&
    src.includes('本会话任务') &&
    !src.includes("className:'ks-taskbar'") &&
    !src.includes('本会话任务：暂无任务') &&
    !src.includes('本会话任务：状态不可读') &&
    !src.includes('listTasks') &&
    !src.includes('taskBaseOf') &&
    !src.includes('ks-task-select') &&
    !src.includes("eng+' · engagements/'") &&
    !src.includes('旧任务 ·') &&
    !src.includes('回到本会话') &&
    !src.includes('localStorage') &&
    !src.includes('staleTask') && !src.includes('rootInfo') && !src.includes('TASK_HINT_PREFIX') &&
    !src.includes('切回当前任务') && !src.includes('工作区当前任务为') && !src.includes('viewCache') &&
    (src.match(/rf\.list\(sessionId,/g) || []).length === 0 &&
    wc.readOnlyViews === true && wc.allowedWrites.length === 2 &&
    wc.uiState === undefined &&
    wc.readStrategy.includes('one read per file') &&
    !wc.readStrategy.includes('capped at 30 tasks') &&
    wc.knownLimits.some(s => s.includes('R-11b withdrew the R-9a legacy view')) &&
    t.includes('R-11b task bar removed: guide-row refresh only, no select and no localStorage') &&
    t.includes('R-11b own state session_id mismatch is labelled') &&
    t.includes('R-11 new session without own task shows empty state and does not read legacy root/engagements') &&
    t.includes('R-11 refresh loads the own task once it exists') &&
    t.includes('R-11 each session reads only its own task dir') &&
    t.includes('R-11 real-shape fixture: findings from suffix evidence, path name titles, stable display') &&
    t.includes('R-11 recorded falls back to state.findings[].recorded only, never state.updated_at')
})(), 'R-11b option A: view reads only .kaleidosec/tasks/<sessionId>/ with a 本会话任务 label + manual refresh; cross-task dropdown, R-9a legacy engagements listing and per-task label reads removed (legacy files disk-only, recorded in write-contract knownLimits); no localStorage/stale notice')
check('R-10a session task directory addendum: DSH_SESSION_ID, new session = new task, same session resumes, legacy read-only, no root helpers', (() => {
  const add = read('lib/persona-addendum.md')
  return add.includes('Session task directory (dsh runtime)') &&
    add.includes('DSH_SESSION_ID') &&
    add.includes('`$env:DSH_SESSION_ID` in PowerShell') &&
    add.includes('`$DSH_SESSION_ID` in bash') &&
    add.includes('`.kaleidosec/tasks/<DSH_SESSION_ID>/`') &&
    add.includes('"session_id": "<DSH_SESSION_ID>"') &&
    add.includes('A new session is a new task') &&
    add.includes("never continue or edit another session's task directory") &&
    add.includes('read-only references') &&
    add.includes('The same session resumes its own task') &&
    add.includes('Do not call protocol helpers that assume the root `.kaleidosec/` paths') &&
    add.includes('Only the main session writes task files') &&
    add.includes('[A-Za-z0-9-]') &&
    !add.includes('Task partition (dsh runtime)') &&
    !add.includes('move the existing root') &&
    !add.includes('Run any protocol helper') &&
    !add.includes('Resolve every') &&
    add.includes('Other task directories, `.kaleidosec/engagements/`, and legacy root `.kaleidosec/` files are read-only references') &&
    (add.match(/engagements\//g) || []).length === 1
})(), 'addendum narrowed to the session file-operation landing point (no protocol-wide path rewrite, no root helper calls); DSH_SESSION_ID task dir, session_id required, new session new task, same session resumes, other tasks/legacy read-only, main session only')
check('R-9a legacy engagements view withdrawn by R-11b (A): legacy data disk-only, no engagements code in client, addendum mentions read-only only', (() => {
  const src = read('lib/client.js')
  const add = read('lib/persona-addendum.md')
  const wc = JSON.parse(read('lib/write-contract.json'))
  const t = read('scripts/test-views.mjs')
  return !src.includes('engagements') &&
    !src.includes('ks-task-select') &&
    wc.knownLimits.some(s => s.includes('R-11b withdrew the R-9a legacy view')) &&
    add.includes('Other task directories, `.kaleidosec/engagements/`, and legacy root `.kaleidosec/` files are read-only references') &&
    (add.match(/engagements\//g) || []).length === 1 &&
    !/writeFile|appendFile|mkdirSync|createWriteStream/.test(src) &&
    t.includes('R-11 new session without own task shows empty state and does not read legacy root/engagements')
})(), 'R-9a legacy compat view is withdrawn by R-11b option A (documented in write-contract knownLimits); the addendum still mentions .kaleidosec/engagements/ only as read-only reference; client has no engagements code')
check('R-9b report heading/table title fallback and F-00N final fallback', (() => {
  const src = read('lib/client.js')
  const cl = read('src/client-entry.js')
  const t = read('scripts/test-views.mjs')
  const add = read('lib/persona-addendum.md')
  return cl.includes('export function parseReportSeverities(text)') &&
    cl.includes('put(fid[1], raw, title)') &&
    cl.includes('const repTitle = repSev') &&
    src.includes('|| titleOf.get(key) || repTitle || fid || f') &&
    add.includes('# F-00N <Chinese title>') &&
    t.includes('R-9b report heading gives title fallback and final fallback is F-id') &&
    t.includes('R-9b table title fallback is parsed too')
})(), 'finding title chain H1 → state.findings[].title → report.md title (### section or table) → F-00N, never the file path; addendum requires the H1 title line')
check('R-9c request message block: extraction, whole-section notes, truncation guard and raw copy', (() => {
  const src = read('lib/client.js')
  const cl = read('src/client-entry.js')
  const t = read('scripts/test-views.mjs')
  const add = read('lib/persona-addendum.md')
  return cl.includes('export function extractHttpPacket(detail)') &&
    cl.includes('HTTP_PACKET_HEADING') &&
    cl.includes("notes: notes.join('\\n').trim()") &&
    src.includes("className:'ks-copy-btn'") &&
    src.includes('ks-repro-pre') &&
    src.includes('ks-repro-notes') &&
    src.includes('navigator.clipboard') &&
    src.includes('navigator.clipboard.writeText(text)') &&
    src.includes('请求包可能被截断，请在工作区查看原始文件。') &&
    !src.includes('maskHttpCredentials') &&
    !src.includes('含有效会话凭据') &&
    !/(writeFile|appendFile|mkdirSync|createWriteStream)/.test(src) &&
    add.includes('### 请求报文') &&
    add.includes('Multi-step reproduction (dsh runtime)') &&
    add.includes('```http fenced block') &&
    add.includes('first 80 lines') &&
    add.includes('state its source (which account/login/session it came from) and its validity') &&
    add.includes('never in `report.md`') &&
    t.includes('R-9c HTTP request packet extraction and truncation guard') &&
    t.includes('R-9c HTTP request packet block renders raw with copy button') &&
    t.includes('R-9c HTTP request packet copy button copies the raw request') &&
    t.includes('R-9c incomplete request packet hides copy button and warns')
})(), 'finding detail extracts ### 请求报文 (or legacy 请求包) with the whole section (incl. trailing notes), requires a closed fence, shows raw content with a raw copy button, warns when the 80-line page cut the block; no display masking (user ruling: pentest-facing view)')
check('R-9d/R-11c runtime-event stop-loss + trigger-only contact bindings (no quotas; keep-moving preserved)', (() => {
  const add = read('lib/persona-addendum.md')
  return add.includes('Runtime events that park a branch (dsh runtime)') &&
    add.includes('Rate limit / lockout / waiting window') &&
    add.includes('`429`') &&
    add.includes("set that path to `parked` in your task's `state.json` with its `reactivate` condition") &&
    add.includes('Credential batches') &&
    add.includes('With no new information, do not send another batch.') &&
    add.includes('the test is always whether the next step can bring new information') &&
    add.includes('the keep-moving rule above still stands') &&
    add.includes('do not sit in a session sleep waiting out the window') &&
    add.includes('Contact the user only on triggering events') &&
    add.includes('Default is silence') &&
    add.includes('as soon as, and only when') &&
    add.includes('call it with concrete options and wait for the answer') &&
    add.includes('Needs something only the user can supply or approve') &&
    add.includes('Mainline or scope change') &&
    add.includes('Environment or network degradation') &&
    add.includes('The user asks about progress or elapsed time') &&
    add.includes('do not run further read-only side branches first') &&
    add.includes('Once you obtain a working credential, first use that identity to verify its read-only core functionality and permission boundary') &&
    add.includes('outside its triggering events, do not stop or ask over generic compliance or permission worries') &&
    !add.includes('Progress is interruptible') &&
    !add.includes('Valid credentials verify the mainline first') &&
    !add.includes('At each phase change, output one short status line') &&
    !/VPN|Japan|日本/.test(add)
})(), 'R-11c trigger-only contact: default silence; whitelist a-d (approval/supply, mainline/scope change, observable environment degradation, user progress question) -> ask_user_question with options; rest of time keep moving; no phase status-line requirement, no clock trigger, no environment-specific wording')
check('R-11c fixed state/finding schema in addendum: paths title, evidence token, finding header lines', (() => {
  const add = read('lib/persona-addendum.md')
  return add.includes('each `paths[]` entry must carry `id`, `title`, `status`') &&
    add.includes('do not substitute `name` for `title`') &&
    add.includes('exact token `findings/F-00N.md`') &&
    add.includes('not appended to the evidence path') &&
    add.includes('`- verification:`, `- asset:`, `- path:`, `- facts:` and `- recorded:`') &&
    add.includes('`- recorded:` (ISO time') &&
    add.includes('# F-00N <Chinese title>') &&
    add.includes('Include a `评级：` line')
})(), 'addendum fixes the state/finding schema so the view display no longer drifts: paths[].title (not name), confirmed[].evidence exact findings/F-00N.md token, finding header lines incl. recorded ISO time')
check('R-12a request-message/curl tabs inside 复现, notes in step, canonical section order, multi-step order', (() => {
  const src = read('lib/client.js')
  const cl = read('src/client-entry.js')
  const t = read('scripts/test-views.mjs')
  const add = read('lib/persona-addendum.md')
  return cl.includes('export function extractCommandBlock(detail)') &&
    cl.includes('请求报文|请求包') &&
    cl.includes("notes: notes.join('\\n').trim()") &&
    !cl.includes('maskHttpCredentials') &&
    src.includes("className:'ks-repro'") &&
    src.includes("className:'ks-repro-tab'") &&
    src.includes("className:'ks-repro-notes'") &&
    src.includes("children:k==='curl'?'curl':'请求报文'") &&
    src.includes("'复制'+label") &&
    src.includes("children:'复现步骤'") &&
    src.includes('function reorderSections(text)') &&
    src.includes("const ordered=reorderSections(command.text||'');") &&
    src.includes("const command=extractCommandBlock(packet.text||'');") &&
    src.includes("const widget=renderReproWidget(r,packet,command,copiedReq,setCopiedReq,reproTab,setReproTab);") &&
    src.includes("{label:'关联发现',value:linkList(findItems") &&
    src.includes("{label:'关联事实',value:linkList(factItems") &&
    src.includes("{label:'关联路径',value:linkList(pathItems") &&
    !src.includes("关联发现'+(findItems.length>1") &&
    add.includes('### 请求报文') &&
    add.includes('Multi-step reproduction (dsh runtime)') &&
    add.includes('text → command (or request) block → next text → next block') &&
    add.includes('adjacent ```bash block in the same step') &&
    t.includes('R-12a extractCommandBlock pulls the curl command and leaves the rest in order') &&
    t.includes('R-12a request-message/curl tabs inside 复现, notes in step, canonical section order, multi-step order') &&
    t.includes('R-12a curl tab shows the raw command with a copy button') &&
    t.includes('R-12a curl copy button copies the raw command')
})(), 'R-12a: 请求报文/curl tabs inside 复现; request-section trailing notes stay inside the step; canonical chapter order (漏洞描述→复现步骤→误报排除→影响范围→修复建议); multi-step text→code→text→code order; raw display (no masking per user); asset detail labels drop redundant counts')
check('R-12b trigger-only contact extended a–g with observable signals, guardrails and immediate record write', (() => {
  const add = read('lib/persona-addendum.md')
  return add.includes('Waiting out a window by any means') &&
    add.includes('filler probes, or polling the same endpoint') &&
    add.includes('Blocked by a future time window') &&
    add.includes('Costly or risky batch, or a real method choice') &&
    add.includes('Mainline converged or stalled') &&
    add.includes('ask-signals, not quotas or time boxes') &&
    add.includes('the first probe measures a per-request round-trip time of roughly 10 s or more') &&
    add.includes('the same tool fails twice in a row for environment reasons') &&
    add.includes('about 10 or more same-endpoint requests in one run') &&
    add.includes('3 consecutive steps add no new `confirmed` fact, no new `rejected` path and no new finding file') &&
    add.includes('One question covers all same-kind pending decisions') &&
    add.includes('do not repeat a question after the user has answered it unless a new observable trigger occurs') &&
    add.includes('Pure technical adaptations need no question') &&
    add.includes('Use a simple valid `ask_user_question` payload') &&
    add.includes('Write the finding file as soon as the finding is verified, and rewrite `state.json` immediately whenever a path state or confirmed fact changes') &&
    add.includes('Default is silence') &&
    add.includes('outside its triggering events, do not stop or ask over generic compliance or permission worries') &&
    !/VPN|Japan|日本/.test(add)
})(), 'R-12b: observable ask-signals (RTT ~10s, tool fails 2x, >=10 same-endpoint requests, un-written finding, 3 stagnant steps) are not quotas; e/f/g triggers added; anti-disturbance guardrails; immediate finding/state write; no environment-specific wording')
check('R-12c event-driven view refresh via workspaceFiles.changes with visible-only 10s poll fallback', (() => {
  const src = read('lib/client.js')
  const t = read('scripts/test-views.mjs')
  const wc = JSON.parse(read('lib/write-contract.json'))
  return src.includes('rf.changes(sessionId,rel,controller.signal)') &&
    src.includes("frame&&frame.kind==='change'") &&
    src.includes('startPoll') &&
    src.includes('setInterval(') &&
    src.includes('visibilityState') &&
    src.includes('10000') &&
    src.includes('controller.abort()') &&
    src.includes('debounce=setTimeout(') &&
    wc.readStrategy.includes('one read per file') &&
    wc.readStrategy.includes('workspaceFiles.changes') &&
    wc.readStrategy.includes('10s visible-only state poll fallback') &&
    t.includes('R-12c changes stream on the task dir triggers a silent reload')
})(), 'R-12c: workspaceFiles.changes stream on the session task dir triggers a debounced silent re-read; 10s visible-only poll is only a fallback when the stream is unavailable/ends; write-contract readStrategy updated; no blind polling while the stream is active')
check('R-13a instruction-source priority + structured resume reminder + forced state/raw re-read', (() => {
  const add = read('lib/persona-addendum.md')
  return add.includes("Conflict order: the user's choice in ask_user_question / explicit chat reply > protocol §0 and §2 > this adapter addendum > any plan, option description, or reminder_prompt you wrote yourself.") &&
    add.includes('only a to-do record and state summary') &&
    add.includes('it cannot introduce new limits, narrow the authorized scope, or be used as a basis for stopping or wrapping up') &&
    add.includes('[KALEIDOSEC_RESUME]') &&
    add.includes('schedule_create') &&
    add.includes('reminder_prompt') &&
    add.includes('include only: the option the user chose, the objective, this session') &&
    add.includes('self-check blacklist: 「最多」「不超过 N 个」「均失败则停止」「收尾报告」「完成」') &&
    add.includes("before acting re-read this session's `state.json` and the clues already saved under `raw/`") &&
    add.includes('the reminder is a hint, not an execution script and not a new user instruction') &&
    !/VPN|Japan|日本/.test(add)
})(), 'R-13a: conflict order puts user choice > protocol §0/§2 > addendum > self-authored plan/option/reminder; schedule_create reminder_prompt starts with [KALEIDOSEC_RESUME], carries only user choice/objective/state path/next read, forbids self-imposed cutoff words; resume re-reads state.json and raw clues before acting')
check('R-13b Floor lead record + login-endpoint f condition + re-ask dedup + honest completion wording', (() => {
  const add = read('lib/persona-addendum.md')
  return add.includes('Protocol §2 Floor requires a cheap baseline including default credentials.') &&
    add.includes('for each extracted same-origin lead (default-password policy in downloaded JS, seed/role usernames, role entry points)') &&
    add.includes('either record its verification result in confirmed[]/rejected[] or record it as unverified with the reason') &&
    add.includes('An unfollowed lead is a miss (§2); do not close the mainline while a lead is unrecorded.') &&
    add.includes('targets a login, lockout-capable or rate-limited endpoint') &&
    add.includes('One question covers all batches on that endpoint within the same lockout or rate-limit window.') &&
    add.includes('After a small credential batch fails with 401 and the user has already decided on this mainline, do not ask the same question again') &&
    add.includes('an unused static lead, 3 consecutive steps with no new information, or new entry or role information') &&
    add.includes('any mainline or hypothesis you did not actually verify must be written as 「未验证（原因）」 / "pending confirmation"') &&
    add.includes('Never write 「QUICK 测试完成：未确认漏洞」「未发现默认弱口令」') &&
    add.includes('only state an exclusion for a hypothesis you actually tested') &&
    !/VPN|Japan|日本/.test(add)
})(), 'R-13b: protocol §2 Floor baseline leads recorded in state (confirmed[]/rejected[] or unverified+reason) before closing mainline; f keeps >=10 threshold and adds login/lockout endpoint condition with one question covering the window; failed small batch does not re-ask without a new observable trigger; untested mainlines reported as 未验证（原因）/pending confirmation, never 完成/未确认漏洞/未发现默认弱口令')
check('R-14 asset tree/detail layout: compact leaf row, 14px SVG chevron, aligned link list', (() => {
  const src = read('lib/client.js')
  const t = read('scripts/test-views.mjs')
  return src.includes('.ks-card-assets.ks-asset-leaf .ks-card-head{display:grid;grid-template-columns:18px minmax(0,1fr) 76px 16px;') &&
    src.includes("' ks-asset-leaf'") &&
    src.includes('.ks-asset-chevron{display:block;width:14px;height:14px}') &&
    src.includes("className:'ks-asset-chevron'") &&
    src.includes('width:14,height:14') &&
    src.includes('.ks-link-list{margin:0;padding:0;') &&
    src.includes("fn?h('button',{key:i,type:'button',className:'ks-link-item',title:t,onClick:fn,children:t}):h('div',{key:i,className:'ks-link-item',title:t,children:t})") &&
    !src.includes("h('ul',{className:'ks-link-list'") &&
    src.includes('.ks-link-item{font-size:12.5px;line-height:1.55;color:var(--dsw-alias-label-secondary,#57606a);white-space:normal;overflow-wrap:anywhere}') &&
    src.includes('.ks-col-head-assets{grid-template-columns:18px minmax(0,1fr) 76px 16px}') &&
    t.includes('R-14 asset leaf row drops the empty chevron column') &&
    t.includes('R-14 parent asset keeps hierarchy and a 14px SVG chevron') &&
    t.includes('R-14 expanded parent still nests child asset under rail container') &&
    t.includes('R-14 asset detail linkList aligns single/multi values and keeps title tooltip')
})(), 'R-14a: leaf parent asset drops the empty toggle column and uses compact 3-col grid; parent-with-children keeps 4-col grid + 14px SVG chevron; child keeps rail indentation; column header position unchanged; asset detail linkList is a no-indent block container with title tooltip and wrapping')
check('R-14 finding detail normalizer + skeleton contract: one expected block, fixed order, remediation slot', (() => {
  const src = read('lib/client.js')
  const cl = read('src/client-entry.js')
  const add = read('lib/persona-addendum.md')
  const t = read('scripts/test-views.mjs')
  return cl.includes('const COMMAND_HEADING = /^#{2,4}\\s*(?:复现|验证)?命令') &&
    cl.includes('export function extractExpectedBlocks(detail)') &&
    cl.includes('EXPECTED_HEADING') &&
    src.includes('function splitSubBlocks(lines){') &&
    src.includes('function splitTopSections(text){') &&
    src.includes('function sectionSlot(alias){') &&
    src.includes('function mergeExpectedBlocks(blocks){') &&
    src.includes('function renderReproBody(section,widget,expected,keyBase){') &&
    src.includes("children:'预期结果'") &&
    src.includes("children:'复现步骤'") &&
    src.includes('reportRemediation') &&
    !src.includes('（finding 文件未记录修复建议）') &&
    src.includes('function reorderSections(text)') &&
    src.includes("const ordered=reorderSections(command.text||'');") &&
    src.includes("const command=extractCommandBlock(packet.text||'');") &&
    src.includes("const widget=renderReproWidget(r,packet,command,copiedReq,setCopiedReq,reproTab,setReproTab);") &&
    add.includes('Finding section skeleton (dsh runtime)') &&
    add.includes('### 复现命令') &&
    add.includes('## 修复建议') &&
    add.includes('one `### 期望输出` after all reproduction blocks') &&
    add.includes('does not override the multi-step alternating text/code rule above') &&
    add.includes('equivalent to the protocol template') &&
    t.includes('R-14 finding detail normalizes drifted shape: precondition, tabs, single expected, fixed order') &&
    t.includes('R-14 复现命令(...) is folded into the curl tab') &&
    t.includes('R-14 extractExpectedBlocks collects all expected blocks and removes their headings') &&
    t.includes('R-14 duplicate expected-output items render once') &&
    t.includes('R-14 remediation aliases share the fixed slot without duplicate placeholder')
})(), 'R-14b: addendum adds the finding section skeleton after the multi-step rule (display fields/order only; 复现命令 == protocol 命令; one 期望输出; required 修复建议); client normalizer recognizes 复现命令(...), merges all 期望输出 into one 预期结果, renders precondition -> widget -> steps -> expected -> fixed top-level order')
check('R-15 asset copy, report.md remediation fallback, empty-state copy', (() => {
  const src = read('lib/client.js')
  const cl = read('src/client-entry.js')
  const t = read('scripts/test-views.mjs')
  return src.includes("className:'ks-asset-title'") &&
    src.includes("className:'ks-asset-copy'") &&
    src.includes("title:'复制资产名称'") &&
    src.includes("const ackKey='asset:'+a.value;") &&
    src.includes('ack===\'ok\'?\'已复制\'') &&
    src.includes('.ks-asset-title{display:flex;align-items:center;gap:6px;min-width:0}') &&
    src.includes('.ks-asset-copy{') &&
    cl.includes('const repRemediation = repSev') &&
    cl.includes('reportRemediation: repRemediation') &&
    cl.includes('ensure(curId).remediation = val') &&
    src.includes("const fb=String(r.reportRemediation||'').trim();") &&
    !src.includes('（finding 文件未记录修复建议）') &&
    src.includes("'疑点留在 notes/ 与推理路径中'") &&
    !src.includes("'疑点留在 notes/ 与推理路径中。'") &&
    src.includes('.ks-empty-title,.ks-empty-hint{margin:0;text-align:center}') &&
    t.includes('R-15 asset row copy button copies the asset name') &&
    t.includes('R-15 report parser extracts single-line and multiline remediation') &&
    t.includes('R-15 finding detail falls back to report.md remediation and never shows the internal placeholder') &&
    t.includes('R-15 findings empty-state hint drops the trailing period')
})(), 'R-15: asset card has a copy button (clipboard + 已复制 state); finding detail fills missing 修复建议 from report.md remediation section (single-line or multiline) and omits the internal placeholder; findings empty-state hint drops trailing period and stays centered')
check('R-16 results-first landing, traceability drill-down, scale guards and notices', (() => {
  const src = read('lib/client.js')
  const cl = read('src/client-entry.js')
  const t = read('scripts/test-views.mjs')
  return cl.includes('export function assetList(data)') &&
    cl.includes('export function assetDetailOf(value, data, rows)') &&
    cl.includes('export function overviewOf(data)') &&
    cl.includes("paginate: ['path', 'assets', 'findings']") &&
    cl.includes('const byPath = new Map()') &&
    src.includes("const [tab,setTab]=React.useState('findings');") &&
    src.includes("const [pathFocus,setPathFocus]=React.useState('');") &&
    src.includes("const VIEWS=[{id:'findings',order:20,label:'发现'}") &&
    !src.includes("className:'ks-overview'") &&
    !src.includes('.ks-overview{') &&
    src.includes("className:'ks-subtabs'") &&
    src.includes("className:'ks-subtab'") &&
    src.includes("' ks-path-focus'") &&
    src.includes("className:'ks-notice'") &&
    src.includes('state.json 未完整读取') &&
    src.includes('仅显示前 ') &&
    src.includes("'另有 '") &&
    src.includes(' 条已确认事实未在此展开') &&
    src.includes("label:'关联路径',value:r.path?linkList(") &&
    src.includes('data.stateIncomplete=true') &&
    src.includes('data.headersTruncated=') &&
    src.includes('data.assetsTruncated=true') &&
    src.includes('const allFindings=findingsOf(state);') &&
    src.includes('.ks-path-focus') &&
    src.includes('button.ks-link-item{') &&
    src.includes('.ks-notice{') &&
    src.includes('.ks-empty-title,.ks-empty-hint{display:block;width:100%;text-align:center}') &&
    src.includes('.ks-detail.ks-detail-solo{padding:12px}') &&
    src.includes('.ks-detail-solo>.ks-basic{margin:0}') &&
    src.includes("className:'ks-detail ks-detail-solo'") &&
    !src.includes('请调整筛选或搜索关键词。') &&
    !src.includes('请调整搜索或类型筛选。') &&
    !src.includes('请调整状态筛选。') &&
    !src.includes('资产来自 state.json 的 targets / scope.hosts 与 finding 头部的 asset。') &&
    src.includes("'请调整筛选或搜索关键词'") &&
    src.includes("'请调整状态筛选'") &&
    src.includes('.ks-subtabs{') &&
    src.includes('ks-card-needs') &&
    src.includes('ks-needs-row') &&
    !src.includes('需要你处理：挂起 ') &&
    !src.includes("className:'ks-needs'") &&
    t.includes('R-16 default landing is findings') &&
    t.includes('R-16 overview strip removed') &&
    t.includes('R-16 needs-you block replaced by findings/待处理 sub-tabs') &&
    t.includes('R-16 path tab paginates and jumping locates the target page')
})(), 'R-16: findings-first default + fact-only overview + findings/待处理 sub-tabs + path pagination + traceability jump/focus + facts cap + bounded header reads and state eof notice')
check('R-18 tab memory, return button, cross jumps and 待处理 sub-tab pagination', (() => {
  const src = read('lib/client.js')
  const cl = read('src/client-entry.js')
  const t = read('scripts/test-views.mjs')
  return cl.includes('export function isParkedStatus(value)') &&
    cl.includes("return /^(parked|paused|挂起)$/.test(String(value == null ? '' : value).trim().toLowerCase())") &&
    src.includes("const [tabMemory,setTabMemory]=React.useState({});") &&
    src.includes("const [returnTo,setReturnTo]=React.useState(null);") &&
    src.includes("const [findingFocus,setFindingFocus]=React.useState('');") &&
    src.includes("const [assetFocus,setAssetFocus]=React.useState('');") &&
    src.includes("const [resultView,setResultView]=React.useState('list');") &&
    src.includes("const [needsPage,setNeedsPage]=React.useState(0);") &&
    src.includes('className:\'ks-back-btn\'') &&
    src.includes("' ks-finding-focus'") &&
    src.includes("' ks-asset-focus'") &&
    src.includes('className:\'ks-subtab\'') &&
    !src.includes('ks-overview') &&
    src.includes('.ks-back-btn{') &&
    src.includes('.ks-card-findings.ks-finding-focus,.ks-card-assets.ks-asset-focus{') &&
    src.includes("setOpen(mem.open||{})") &&
    src.includes("open:{...(base.open||{}),[id]:true}") &&
    src.includes("open:{...(base.open||{}),[key]:true}") &&
    src.includes('const key=idx%pageSize;') &&
    src.includes("const [needsFilter,setNeedsFilter]=React.useState('');") &&
    src.includes("const [needsQuery,setNeedsQuery]=React.useState('');") &&
    src.includes("placeholder:'搜索待处理（标题 / 说明）'") &&
    src.includes('const needsChips=[') &&
    !src.includes("className:'ks-taskbar'") &&
    src.includes("GUIDES[tab]||''}),refreshBtn]") &&
    src.includes("next==='findings'") &&
    t.includes('R-18 tab memory restores findings 待处理 sub-tab and its page') &&
    t.includes('R-18 switching back restores the findings detail state') &&
    t.includes('R-18 jump merges target open state and shows return button') &&
    t.includes('R-18 return button goes back and restores findings state') &&
    t.includes('R-18 restore clamps an out-of-range page to the last page') &&
    t.includes('R-18 finding 关联资产 jumps to assets and opens/highlights the asset') &&
    t.includes('R-18 finding 关联资产 to a child asset expands its parent and opens the child') &&
    t.includes('R-18 asset 关联发现 jumps to the finding page, opens and highlights it') &&
    t.includes('R-18 parked/paused/挂起 count unified across overview, paths and 待处理') &&
    t.includes('R-18 待处理 sub-tab has its own filter row') &&
    t.includes('R-18 待处理 parked chip filters the list') &&
    t.includes('R-18 待处理 search filters the list') &&
    t.includes('R-18 refresh button lives on the guide row and no task bar is rendered') &&
    t.includes('R-18 filtered-empty hint has no trailing punctuation') &&
    t.includes('R-18 asset→finding jump scrolls the focused finding into view') &&
    src.includes('const scrollToSel=(sel)=>{') &&
    src.includes("el.scrollIntoView({block:'center',behavior:'smooth'})") &&
    src.includes("scrollToSel('.ks-finding-focus')") &&
    src.includes("scrollToSel('.ks-asset-focus')") &&
    src.includes("scrollToSel('.ks-path-focus')") &&
    src.includes('.ks-timeline-item.ks-path-focus .ks-timeline-body{background:var(--ks-act-bg,#e7eff7);box-shadow:inset 0 0 0 1px var(--ks-act-bd,#b9cfe4);border-radius:10px;padding:8px 12px 8px 10px}') &&
    src.includes('.ks-basic{margin:2px 0 10px;padding:12px 14px;') &&
    src.includes('[h(\'span\',{className:\'ks-card-icon\',children:icon(\'assets\',15)}),titleCell,h(\'span\',{className:\'ks-type-badge\',children:a.type||\'其他\'}),toggle]') &&
    t.includes('R-16 待处理 page is isolated from findings page') &&
    t.includes('R-18 refresh keeps returnTo')
})(), 'R-18: per-tab memory with page clamp + merged jump state + return button; finding<->asset cross jumps with focus; 待处理 sub-tab paginated, filtered and page-isolated; parked/paused/挂起 unified; guide-row refresh, no task bar')
check('R-17 subagent report and one batched ask per wave (addendum semantic locks)', (() => {
  const add = read('lib/persona-addendum.md')
  return add.includes('Only the main session calls `ask_user_question`') &&
    add.includes('ask ONCE for the whole wave across endpoints and assets') &&
    add.includes("section 0's five per-event approval classes are still asked one by one") &&
    add.includes('After a g question has been answered, g does not fire again for the same stall state') &&
    add.includes('main session only — delegated subagents report to the parent instead') &&
    add.includes('do not rely on a separate `detail` field') &&
    !add.includes('DELEGATED_CALLER') &&
    !/\{\{|\}\}/.test(add)
})(), 'R-17: subagent never asks (reports to parent); main session asks once per wave across endpoints/assets; section 0 approvals stay one-by-one; g re-arm needs new state; detail field not relied on')
check('package version and dsh engines declaration', (() => {
  const pkg = JSON.parse(read('package.json'))
  return pkg.version === '0.2.3' && pkg.engines && pkg.engines.dsh === '^0.2.2-rc.5' &&
    pkg.dsh?.bundle?.patch === './cordis.patch.yml'
})(), '0.2.3; engines.dsh ^0.2.2-rc.5 (only the tested baseline; 0.3.x/0.4.x are rejected until adapted)')
check('zero-write scope for this version',
  !/(writeFile|appendFile|mkdirSync|createWriteStream)/.test(read('lib/client.js')) &&
  !/task_|global-(assets|findings)/.test(read('lib/client.js')) &&
  JSON.parse(read('lib/write-contract.json')).readOnlyViews === true &&
  JSON.parse(read('lib/write-contract.json')).allowedWrites.length === 2 &&
  sha(read('lib/write-contract.json')) === manifest.files['lib/write-contract.json'],
  'no task ledger, no global store, no disk writes, two declared exceptions')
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
