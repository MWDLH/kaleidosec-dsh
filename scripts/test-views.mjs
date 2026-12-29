/**
 * View derivation regression tests — runnable without a browser or dsh runtime.
 *
 *   node scripts/test-views.mjs
 *
 * Loads the built browser factory from lib/client.js, mocks ctx.remote.workspaceFiles,
 * and drives the registered Panel through a minimal React hook shim. Two fixtures:
 *   A — real state schema (top-level findings[] + scope.hosts + raw evidence)
 *   B — legacy schema (targets[] + findings path inside confirmed[].evidence)
 * Both must derive non-empty findings/assets. This guards the schema fix that made
 * the "findings"/"assets" tabs show real content instead of an empty state.
 *
 * Read-only: no workspace files are touched; fixtures are inlined, never written.
 * The derivation helpers (prefilter/viewMeta) are imported from ../src/client-entry.js,
 * i.e. the same source that build-client inlines into lib/client.js; the built client
 * half is still loaded and exercised through the React shim, and verify-bundle locks
 * the built product strings separately.
 */
import { readFileSync } from 'node:fs'
import { prefilter, pathNodes, assetRows, assetType, assetList, assetDetailOf, overviewOf, viewMeta, findingRows, normalizeRating, ratingFromText, parseReportSeverities, originalAssetOf, vulnPathOf, formatRecorded, extractHttpPacket, extractCommandBlock, extractExpectedBlocks } from '../src/client-entry.js'

const src = readFileSync('lib/client.js', 'utf8')
let factory = null
globalThis.window = { __ModuleLoader__: { load: o => { factory = o.factory } } }
const LS = new Map()
globalThis.localStorage = { getItem: k => (LS.has(k) ? LS.get(k) : null), setItem: (k, v) => { LS.set(k, String(v)) }, removeItem: k => { LS.delete(k) } }
let clipboardText = null
try {
  Object.defineProperty(globalThis, 'navigator', {
    value: { clipboard: { writeText: async t => { clipboardText = String(t) } } },
    configurable: true, writable: true,
  })
} catch (e) { /* leave the host navigator in place */ }
new Function('window', src)(globalThis.window)

const FINDING_HEAD = [
  '- verification: 已触发未利用',
  '- asset: https://www.example.test/api/x',
  '- path: P-001',
  '- facts: CF-001, CF-002',
  '',
  '# 回归夹具发现标题',
].join('\n')

// Fixture A — the schema actually emitted by Kaleidosec state.json.
const realState = {
  engagement_id: 'fixture-real',
  paths: [{ id: 'P-001', title: '路径一', status: 'closed' }],
  confirmed: [
    { id: 'CF-001', path: 'P-001', evidence: '.kaleidosec/raw/r01.body', fact: 'baseline' },
    { id: 'CF-002', path: 'P-001', evidence: '.kaleidosec/raw/r02.body', fact: 'more' },
  ],
  findings: [{ id: 'F-001', title: 'fixture', severity: 'low/informational', file: '.kaleidosec/findings/F-001.md' }],
  scope: { hosts: ['www.example.test'] },
  rejected: [],
  pending: [],
}
// Fixture B — legacy/embedded schema, kept for backward compatibility.
const legacyState = {
  paths: [{ id: 'P-001', title: '路径一', status: 'closed' }],
  targets: ['legacy.example.test'],
  confirmed: [
    { id: 'CF-001', path: 'P-001', evidence: 'findings/F-001.md', fact: 'asset: legacy.example.test' },
  ],
  rejected: [],
  pending: [],
}
// Fixture C — the same F-001 declared in BOTH top-level findings[] and a
// legacy confirmed[].evidence. findingsOf() must dedupe: one finding row, and
// the finding header fetched exactly once.
const dualState = {
  paths: [{ id: 'P-001', title: '路径一', status: 'closed', why: '同构结果一次交叉核验后关闭该面', reqs: ['R01', 'R02'] }],
  targets: [],
  confirmed: [
    { id: 'CF-001', path: 'P-001', evidence: '.kaleidosec/raw/r01.body' },
    { id: 'CF-002', path: 'P-001', evidence: '.kaleidosec/findings/F-001.md' },
  ],
  findings: [
    { id: 'F-001', title: 'State title for F-001', file: '.kaleidosec/findings/F-001.md', severity: 'low/informational' },
  ],
  scope: { hosts: ['www.example.test'] },
  rejected: [],
  pending: [],
}

function boot(stateObj, findingHead = FINDING_HEAD, findingEof = true, opts = {}) {
  const stateText = JSON.stringify(stateObj)
  const readLog = []
  const sid0 = opts.sessionId || 's1'
  const ownBase = '.kaleidosec/tasks/' + sid0 + '/'
  const ctx = {
    sessions: { list: { getSnapshot: () => ({ byId: { s1: {
      retainedBy: { mainView: 1 }, projectionValues: { agentPreset: 'kaleidosec-pentest' },
    } } }) } },
    slots: { inject: (k, cb) => cb(), register: (o, C) => { ctx.Panel = C; return 'r' } },
    // B-1 style injection uses ctx.effect(cb,label). No document in Node, so
    // run it eagerly (it no-ops) but do NOT push into the React effects array —
    // effects[0] must stay the Panel's loader effect.
    effect: (cb, label) => { cb(); return () => {} },
    remote: { workspaceFiles: {
      read: async (sid, path, ropts) => {
        readLog.push(path)
        if (opts.read) { const r = await opts.read(sid, path, ropts); if (r) return r }
        if (path === ownBase + 'state.json') {
          return { ok: true, value: { text: stateText, lines: 90, eof: true } }
        }
        if (path === ownBase + 'findings/F-001.md') {
          return { ok: true, value: { text: findingHead, lines: 6, eof: findingEof } }
        }
        return { ok: false, error: { code: 'workspace-file/not-found' } }
      },
      list: async (sid, path) => {
        if (opts.list) return opts.list(sid, path)
        if (path === '.kaleidosec/tasks') return { ok: true, value: { entries: [{ name: sid0, type: 'directory' }], truncated: false } }
        if (path === '.kaleidosec') return { ok: true, value: { entries: [], truncated: false } }
        return { ok: false, error: { code: 'workspace-file/not-found' } }
      },
      // R-12c: default changes stream stays open without timers; tests can pass
      // opts.changes to drive change frames.
      changes: (sid, path, signal) => opts.changes
        ? opts.changes(sid, path, signal)
        : (async function* () { await new Promise(() => {}) })(),
    } },
  }
  let hookIdx = 0, stateVals = {}
  const effects = []
  const React = {
    useState: v => { const i = hookIdx++; if (!(i in stateVals)) stateVals[i] = v; return [stateVals[i], nv => { stateVals[i] = typeof nv === 'function' ? nv(stateVals[i]) : nv }] },
    useEffect: cb => { effects.push(cb) },
  }
  const jsxRuntime = { jsx: (tag, props) => ({ tag, props }) }
  const mod = factory(n => n === 'react' ? React : n === 'react/jsx-runtime' ? jsxRuntime : (() => { throw new Error('require ' + n) })())
  mod.apply(ctx)
  const render = () => { hookIdx = 0; return ctx.Panel({ sessionId: opts.sessionId || 's1' }) }
  render()
  effects[0]?.()
  return { stateVals, readLog, render, effects, ctx }
}

// Collect all string children in a jsx tree (mock jsx stores props.children).
function strings(node, out = []) {
  if (node == null || node === false) return out
  if (typeof node === 'string') { out.push(node); return out }
  if (Array.isArray(node)) { node.forEach(n => strings(n, out)); return out }
  if (typeof node === 'object' && node.props && 'children' in node.props) strings(node.props.children, out)
  return out
}

// Flatten a jsx tree into its element nodes (for wiring checks).
function walk(node, out = []) {
  if (node == null || typeof node !== 'object') return out
  if (Array.isArray(node)) { node.forEach(n => walk(n, out)); return out }
  out.push(node)
  if (node.props && 'children' in node.props) walk(node.props.children, out)
  return out
}

let failed = 0
function assert(cond, label, detail) {
  if (cond) { console.log('PASS', label) }
  else { console.log('FAIL', label, detail ?? ''); failed++ }
}

async function run() {
  const a = boot(realState)
  await new Promise(r => setTimeout(r, 60))
  const da = Object.values(a.stateVals).find(v => v && typeof v === 'object' && 'findings' in v)
  assert(da?.available === true, 'A real schema: available', JSON.stringify(da))
  assert(Array.isArray(da?.findings) && da.findings.length === 1, 'A real schema: top-level findings[] derived',
    JSON.stringify(da?.findings))
  assert(da?.findings?.[0] === 'findings/F-001.md', 'A real schema: finding path normalized',
    JSON.stringify(da?.findings))
  assert(Array.isArray(da?.assets) && da.assets.includes('www.example.test'), 'A real schema: scope.hosts derived',
    JSON.stringify(da?.assets))
  assert(da?.paths?.length === 1 && da?.confirmed?.length === 2, 'A real schema: paths/confirmed intact',
    `paths=${da?.paths?.length} confirmed=${da?.confirmed?.length}`)
  assert(a.readLog.some(p => /findings\/F-001\.md$/.test(p)), 'A real schema: finding header fetched',
    JSON.stringify(a.readLog))

  const b = boot(legacyState)
  await new Promise(r => setTimeout(r, 60))
  const db = Object.values(b.stateVals).find(v => v && typeof v === 'object' && 'findings' in v)
  assert(Array.isArray(db?.findings) && db.findings.length === 1, 'B legacy schema: confirmed.evidence finding derived',
    JSON.stringify(db?.findings))
  assert(Array.isArray(db?.assets) && db.assets.some(a => a.includes('legacy.example.test')),
    'B legacy schema: targets[]+fact asset derived', JSON.stringify(db?.assets))

  // Head without a level-1 heading (mirrors the real F-001.md, which starts
  // with metadata lines), so title must come from state.findings[].title.
  const noHeading = '- verification: 已触发未利用\n- asset: https://www.example.test/api/x\n- path: P-001\n- facts: CF-001\n\n## 现象\n验证码明文返回（夹具）\n\n## 复现\n### 命令\ncurl -s https://www.example.test/api/x\n\n## 影响与边界\n- 已验证：未授权读取\n\n## 误报检查\n- 环境差异：一致\n\n## 修复方向（不执行）\n- 改成动态验证\n'
  const c = boot(dualState, noHeading)
  await new Promise(r => setTimeout(r, 60))
  const dc = Object.values(c.stateVals).find(v => v && typeof v === 'object' && 'findings' in v)
  assert(Array.isArray(dc?.findings) && dc.findings.length === 1,
    'C dual source: same finding deduped to one', JSON.stringify(dc?.findings))
  const headerReads = c.readLog.filter(p => /findings\/F-001\.md$/.test(p)).length
  assert(headerReads === 1, 'C dual source: finding header fetched exactly once', `reads=${headerReads}`)
  // F-001 fixture head has no level-1 heading; title must fall back to
  // state.findings[].title rather than the raw path.
  c.stateVals[0] = 'findings' // tab hook
  const tree = c.render()
  const texts = strings(tree)
  assert(texts.includes('State title for F-001'), 'C title falls back to state.findings[].title',
    JSON.stringify(texts.filter(t => t.includes('F-001') || t.includes('State title'))))
  // B-2: severity is a state-provided pre-screen hint, surfaced as a colored
  // badge in the same four-tier Chinese vocabulary as the level filter.
  assert(texts.includes('低危'), 'B-2 severity pre-screen badge rendered',
    JSON.stringify(texts.filter(t => t.includes('低危') || t.includes('严重') || t.includes('待确认'))))
  // This fixture is on the findings tab, so the guide text must be the findings one.
  assert(texts.some(t => typeof t === 'string' && t.includes('验证程度')),
    'B-2 per-tab usage guide rendered', JSON.stringify(texts.slice(0, 6)))
  assert(texts.includes('证据强度') && texts.includes('等级') && !texts.includes('人工预筛') && texts.includes('已复现'),
    'R-2 findings column headers merged and friendly strength label rendered', JSON.stringify(texts.slice(0, 16)))

  // Assets tab must render its rows: assetRows carry {value, findings} with no
  // `verification` field, so the old `typeof list[0]?.verification==='string'
  // ? list : []` guard passed [] and left the tab permanently empty.
  c.stateVals[0] = 'assets' // tab hook
  c.stateVals[1] = ''       // level hook (cleared)
  const assetTexts = strings(c.render())
  assert(assetTexts.includes('www.example.test'), 'D assets tab renders its rows',
    JSON.stringify(assetTexts))
  // A level left over from the findings tab must not filter asset rows out.
  c.stateVals[1] = '已触发未利用' // stale level hook
  const assetTextsStale = strings(c.render())
  assert(assetTextsStale.includes('www.example.test'), 'D assets tab ignores stale findings level',
    JSON.stringify(assetTextsStale))

  // P0: pre-screen wiring — placeholder default, per-row override, contextual
  // batch bar (pick -> choose level -> apply), level filter, priority sort.
  c.stateVals[0] = 'findings'
  c.stateVals[1] = ''
  c.stateVals[2] = {}  // per-row marks (id -> level)
  c.stateVals[3] = {}  // picked checkboxes
  c.stateVals[4] = 0   // page
  c.stateVals[5] = {}  // open
  c.stateVals[11] = '' // batchLevel
  const t1 = c.render()
  assert(strings(t1).includes('State title for F-001'), 'P0 findings row rendered')
  assert(!strings(t1).includes('批量设为'), 'P0 contextual batch bar is hidden with zero selection')
  const rowSel = walk(t1).find(n => n.tag === 'button' && String(n.props?.className || '').split(' ').includes('ks-level-sev'))
  assert(rowSel && rowSel.props['data-tone'] === 'low' && strings(rowSel.props.children).includes('低危') &&
    rowSel.props['aria-expanded'] === false &&
    !walk(t1).some(n => n.props?.className === 'ks-sev-cell'),
    'R-2 per-row grade button defaults to auto rating with tone (merged column)', JSON.stringify([rowSel && rowSel.props['data-tone'], rowSel && strings(rowSel.props.children)]))
  rowSel.props.onClick()
  const t1open = c.render()
  const t1opts = walk(t1open).filter(n => n.tag === 'button' && String(n.props?.className || '').includes('ks-level-opt'))
  assert(t1opts.length === 5 && t1opts.map(o => o.props.children).join(',') === '待确认,严重,高危,中危,低危' &&
    t1opts.find(o => o.props.children === '低危').props['aria-selected'] === true,
    'R-5 custom grade listbox opens with 5 centered options and marks current', JSON.stringify(t1opts.map(o => o.props.children)))
  t1opts.find(o => o.props.children === '严重').props.onClick()
  assert(c.stateVals[2]['findings/F-001.md'] === '严重', 'P0 per-row grade override sets UI mark',
    JSON.stringify(c.stateVals[2]))
  const t1b = c.render()
  const chipOf = (root, v) => walk(root).find(n => String(n.props?.className || '').split(' ').includes('ks-chip') && n.props['data-value'] === v)
  const filterChip = chipOf(t1b, '严重')
  assert(filterChip && typeof filterChip.props.onClick === 'function',
    'P0 level filter chips are wired')
  filterChip.props.onClick()
  const t2 = c.render()
  assert(strings(t2).includes('State title for F-001'), 'P0 marked row matches its level filter')
  const filterChip2 = chipOf(t2, '中危')
  assert(filterChip2 && typeof filterChip2.props.onClick === 'function', 'P0 level filter chip switches level')
  filterChip2.props.onClick()
  const t3 = c.render()
  assert(!strings(t3).includes('State title for F-001') && strings(t3).includes('当前筛选条件下无结果'),
    'P0 row with another level is filtered out')

  // Header checkbox selects the current page without any row pre-picked.
  c.stateVals[1] = ''; c.stateVals[2] = {}; c.stateVals[3] = {}; c.stateVals[4] = 0; c.stateVals[11] = ''
  const t4 = c.render()
  const headCb = walk(t4).find(n => n.tag === 'input' && n.props.title === '全选本页')
  assert(headCb && typeof headCb.props.onChange === 'function', 'B-4 header select-all checkbox is wired')
  headCb.props.onChange({ target: { checked: true } })
  assert(c.stateVals[3]['findings/F-001.md'] === true, 'B-4 header select-all checks the current page rows',
    JSON.stringify(c.stateVals[3]))

  // Row checkbox -> contextual bar appears -> choose level -> apply.
  c.stateVals[2] = {}; c.stateVals[3] = {}; c.stateVals[4] = 0; c.stateVals[11] = ''
  const t4b = c.render()
  const rowCb = walk(t4b).find(n => n.tag === 'input' && n.props.title && n.props.title.startsWith('选择用于批量预筛'))
  assert(rowCb && typeof rowCb.props.onChange === 'function', 'P0 row checkbox is wired')
  rowCb.props.onChange({ target: { checked: true } })
  const t5 = c.render()
  const t5s = strings(t5)
  assert(t5s.includes('已选 1 条') && t5s.includes('批量设为'), 'B-4 contextual batch bar appears after selection')
  const batchSel = walk(t5).find(n => n.props?.className === 'ks-batch-select')
  assert(batchSel && typeof batchSel.props.onChange === 'function', 'B-4 batch level select is wired')
  const applyBtn0 = walk(t5).find(n => n.tag === 'button' && n.props.children === '应用')
  assert(applyBtn0 && applyBtn0.props.disabled === true, 'B-4 apply is disabled until a level is chosen')
  batchSel.props.onChange({ target: { value: '高危' } })
  const t5b = c.render()
  const applyBtn = walk(t5b).find(n => n.tag === 'button' && n.props.children === '应用')
  assert(applyBtn && applyBtn.props.disabled === false, 'B-4 apply enables after choosing a level')
  applyBtn.props.onClick()
  assert(c.stateVals[2]['findings/F-001.md'] === '高危' && Object.keys(c.stateVals[3]).length === 0 && c.stateVals[11] === '',
    'B-4 batch apply sets the UI level and clears selection', JSON.stringify([c.stateVals[2], c.stateVals[3], c.stateVals[11]]))
  const t6 = c.render()
  const filterChip3 = chipOf(t6, '高危')
  assert(filterChip3 && typeof filterChip3.props.onClick === 'function', 'P0 level filter chip is wired after batch apply')
  filterChip3.props.onClick()
  const t7 = c.render()
  assert(strings(t7).includes('State title for F-001'), 'P0 batch-marked row matches its level filter')

  // Direct deterministic checks on the derivation helper.
  const sorted = prefilter([
    { id: 'a', priority: 101, placeholder: viewMeta.placeholder },
    { id: 'b', priority: 201, placeholder: viewMeta.placeholder },
  ], '', {}, 0)
  assert(sorted.rows[0].id === 'b', 'P0 prefilter sorts by review priority descending',
    JSON.stringify(sorted.rows.map(r => r.id)))
  assert(prefilter([{ id: 'a', placeholder: viewMeta.placeholder }], '低危', {}, 0).total === 0,
    'P0 unmarked placeholder does not match a severity level')

  // B-3/B-4: search, asset types, path detail fields, asset<->finding links.
  const types = {
    domain: assetType('www.example.test'),
    ip: assetType('10.0.0.1'),
    ipport: assetType('10.0.0.1:8080'),
    cidr: assetType('10.0.0.0/24'),
    hash: assetType('a'.repeat(32)),
    url: assetType('https://example.test/api/x'),
    file: assetType('C:/tmp/a.txt'),
  }
  assert(types.domain === '域名' && types.ip === 'IP' && types.ipport === 'IP:端口' &&
    types.cidr === 'CIDR' && types.hash === '哈希' && types.url === 'URL' && types.file === '路径',
    'B-3 asset type classification is deterministic', JSON.stringify(types))
  const searchRows = [
    { id: 'findings/F-001.md', title: '登录验证码', asset: 'https://www.example.test/api/x', path: 'P-001', facts: 'CF-003', verification: '已触发未利用', priority: 111 },
    { id: 'findings/F-002.md', title: '其他发现', asset: 'https://other.test/api', path: 'P-002', facts: 'CF-009', verification: '完整利用链', priority: 201 },
  ]
  assert(prefilter(searchRows, '', {}, 0, 'www.example').total === 1, 'B-3 finding search matches title/asset')
  assert(prefilter(searchRows, '', {}, 0, 'CF-009').total === 1, 'B-3 finding search matches facts id')
  assert(prefilter(searchRows, '', {}, 0, 'zzz').total === 0, 'B-3 finding search filters out non-matches')

  const pdata = {
    paths: [
      { id: 'P-001', title: '挂起路径', status: 'parked', why: '无区分信号', reactivate: '拿到第二个账号后重开', reqs: ['R01'] },
      { id: 'P-002', title: '已关闭路径', status: 'closed', why: '同构面一次交叉核验后关闭' },
    ],
    confirmed: [{ id: 'CF-001', path: 'P-001', fact: '这是事实' }],
  }
  const pnodes = pathNodes(pdata)
  assert(pnodes[0].parked === true && pnodes[0].reactivate === '拿到第二个账号后重开' &&
    pnodes[0].facts.length === 1 && pnodes[1].homogeneous === true,
    'B-3 path detail derives parked reactivation, facts and homogeneous note', JSON.stringify(pnodes))
  const linkedRows = [{ id: 'findings/F-001.md', title: 't', asset: 'https://www.example.test/api/x', path: 'P-001' }]
  const arows = assetRows({ assets: ['www.example.test', '10.0.0.1'], confirmed: [] }, linkedRows)
  assert(arows[0].type === '域名' && arows[0].findings.includes('findings/F-001.md') &&
    arows[0].paths.includes('P-001') && arows[1].findings.length === 0,
    'B-3 asset row links matched findings and paths', JSON.stringify(arows))
  const a1rows = assetRows({
    assets: ['*.cdn.example.test'],
    confirmed: [{ id: 'CF-005', fact: '*.cdn.example.test 未解析', path: 'P-001' }],
    state: { paths: [{ id: 'P-001', title: '路径一' }] },
  }, [])
  assert(a1rows[0].paths.includes('P-001') && a1rows[0].pathTitles[0].title === '路径一' &&
    a1rows[0].facts[0].text.includes('未解析'),
    'B-4 A1 confirmed-only asset exposes paths and fact text', JSON.stringify(a1rows))
  // R-3 port-qualified asset must not inherit the bare-host alias: 10.0.0.1:8002
  // links only the :8002 finding; the bare host links both.
  const portRows = [
    { id: 'findings/F-001.md', title: '443 finding', asset: 'https://10.0.0.1/openapi.json', path: 'P-001' },
    { id: 'findings/F-002.md', title: '8002 finding', asset: 'http://10.0.0.1:8002/admin', path: 'P-002' },
  ]
  const portAssets = assetRows({ assets: ['10.0.0.1', '10.0.0.1:8002'], confirmed: [], state: { paths: [] } }, portRows)
  const bare = portAssets.find(a => a.value === '10.0.0.1'), withPort = portAssets.find(a => a.value === '10.0.0.1:8002')
  assert(bare && bare.findings.length === 2 && withPort && withPort.findings.length === 1 && withPort.findings[0] === 'findings/F-002.md',
    'R-3 IP:port asset links only findings on that port', JSON.stringify(portAssets.map(a => [a.value, a.findings])))

  // Path tab: collapsed shows title + status only; expanded shows structured
  // detail with no internal ids (CF-xxx / Rxx).
  c.stateVals[0] = 'path'
  c.stateVals[5] = {} // open map
  const collapsed = strings(c.render())
  assert(collapsed.includes('路径一') && !collapsed.includes('处理依据'), 'B-3 path row is collapsed by default',
    JSON.stringify(collapsed))
  c.stateVals[5] = { 'P-001': true }
  const expanded = strings(c.render())
  assert(expanded.some(t => t.includes('同构结果一次交叉核验后关闭该面')) &&
    expanded.some(t => t.includes('同构面只做一次交叉核验')) &&
    expanded.includes('处理依据') && expanded.includes('已确认事实') &&
    expanded.includes('同构结果一次交叉核验后关闭该面') &&
    !expanded.includes('CF-001') && !expanded.includes('R01') && !expanded.includes('关联请求：'),
    'B-4 path details are structured and hide internal ids', JSON.stringify(expanded))
  c.stateVals[5] = {}

  // Asset search empty state.
  c.stateVals[0] = 'assets'
  c.stateVals[6] = 'nomatch-xyz'
  const noAsset = strings(c.render())
  assert(noAsset.includes('没有匹配的资产'), 'B-3 asset search shows a no-match empty state', JSON.stringify(noAsset))
  c.stateVals[6] = ''

  // Finding detail: basic info grid + section aliases + markdown body, no raw header.
  c.stateVals[0] = 'findings'
  c.stateVals[5] = { 0: true }
  const detailTree = c.render()
  const detailTexts = strings(detailTree)
  assert(detailTexts.includes('漏洞名称') && detailTexts.includes('漏洞地址') && detailTexts.includes('关联事实') &&
    detailTexts.includes('漏洞描述') && detailTexts.includes('复现步骤') && detailTexts.includes('验证命令') &&
    detailTexts.includes('影响范围') && detailTexts.includes('误报排除') && detailTexts.includes('修复建议（不执行）') &&
    detailTexts.some(t => t.includes('验证码明文返回（夹具）')) &&
    !detailTexts.some(t => typeof t === 'string' && t.includes('- verification:')),
    'B-4 finding detail is structured with section aliases and no raw header', JSON.stringify(detailTexts.slice(0, 30)))
  assert(!detailTexts.includes('CF-001') && detailTexts.some(t => typeof t === 'string' && t.includes('已用可重放请求复现漏洞存在')),
    'B-4 finding detail hides id and explains evidence strength', JSON.stringify(detailTexts.slice(0, 20)))
  assert(walk(detailTree).some(n => n.props?.title === '/api/x' && n.props.children === 'https://www.example.test/api/x') &&
    detailTexts.includes('www.example.test'),
    'R-8b 漏洞地址 shows full URL with relative path tooltip; 关联资产 keeps original asset', JSON.stringify(detailTexts.filter(t => typeof t === 'string' && (t.includes('example.test') || t.includes('/api/x')))))
  c.stateVals[5] = {}

  // Long finding (eof=false) carries truncation flag and shows a note.
  const longHead = '- verification: 已触发未利用\n- asset: https://www.example.test/api/x\n- path: P-001\n- facts: CF-001\n\n## 现象\n' + 'x'.repeat(200) + '\n'
  const e = boot(dualState, longHead, false)
  await new Promise(r => setTimeout(r, 60))
  const de = Object.values(e.stateVals).find(v => v && typeof v === 'object' && 'findings' in v)
  assert(Array.isArray(de?.truncatedFindings) && de.truncatedFindings.includes('findings/F-001.md'),
    'B-4 truncated finding eof flag is carried on the data', JSON.stringify(de?.truncatedFindings))
  e.stateVals[0] = 'findings'
  e.stateVals[5] = { 0: true }
  assert(strings(e.render()).some(t => t.includes('仅显示前 80 行')), 'B-4 truncated finding shows a truncation note')

  // B-6: page-size aware prefilter (10/20/50/100) — total stays global, slice follows pageSize.
  const many = Array.from({ length: 25 }, (_, i) => ({ id: 'r' + i, placeholder: viewMeta.placeholder }))
  const p10 = prefilter(many, '', {}, 0, '', 10)
  const p10b = prefilter(many, '', {}, 2, '', 10)
  assert(p10.rows.length === 10 && p10.total === 25 && p10.pageSize === 10 && p10b.rows.length === 5,
    'B-6 prefilter honours pageSize and keeps total', JSON.stringify([p10.rows.length, p10.total, p10b.rows.length]))
  assert(JSON.stringify(viewMeta.pageSizes) === JSON.stringify([10, 20, 50, 100]),
    'B-6 page size options are 10/20/50/100', JSON.stringify(viewMeta.pageSizes))

  // B-6: findings count chips reflect human pre-screen dimension (all/待确认/四档).
  c.stateVals[0] = 'findings'; c.stateVals[1] = ''; c.stateVals[2] = {}; c.stateVals[3] = {}; c.stateVals[4] = 0; c.stateVals[5] = {}; c.stateVals[8] = ''; c.stateVals[11] = ''; c.stateVals[12] = 20
  const t8 = c.render()
  const fchips = walk(t8).filter(n => String(n.props?.className || '').split(' ').includes('ks-chip'))
  const fchip = v => fchips.find(n => n.props['data-value'] === v)
  const chipText = n => n ? strings(n.props.children).join(' ') : ''
  assert(fchip('') && chipText(fchip('')) .includes('全部') && chipText(fchip('')).includes('1') &&
    chipText(fchip('待确认')).includes('待确认') && chipText(fchip('待确认')).includes('0') &&
    chipText(fchip('严重')).includes('0') && chipText(fchip('低危')).includes('1'),
    'B-6 findings chips show all/effective-level counts from auto ratings', JSON.stringify(fchips.map(chipText)))
  fchip('严重').props.onClick()
  assert(strings(c.render()).includes('当前筛选条件下无结果'), 'B-6 findings chip filters by effective level')
  chipOf(c.render(), '低危').props.onClick()
  assert(strings(c.render()).includes('State title for F-001'), 'B-6 auto-rated 低危 chip shows the finding')
  c.stateVals[2] = { 'findings/F-001.md': '待确认' }
  chipOf(c.render(), '待确认').props.onClick()
  assert(strings(c.render()).includes('State title for F-001'), 'R-2 manual 待确认 override is filterable')
  c.stateVals[2] = {}
  chipOf(c.render(), '').props.onClick()
  // B-6: pager is always visible for paginated tabs with rows, and exposes page-size select.
  const t9 = c.render()
  const sizeSel = walk(t9).find(n => n.props?.className === 'ks-page-size')
  assert(t9 && strings(t9).includes('共 1 条') && sizeSel && sizeSel.tag === 'select' &&
    sizeSel.props.children.map(o => o.props.children).join(',') === '10,20,50,100',
    'B-6 pager shows total and page-size select 10/20/50/100', JSON.stringify(sizeSel && sizeSel.props.children.map(o => o.props.children)))
  sizeSel.props.onChange({ target: { value: '50' } })
  assert(c.stateVals[12] === 50 && c.stateVals[4] === 0 && Object.keys(c.stateVals[3]).length === 0,
    'B-6 changing page size resets page and clears picked', JSON.stringify([c.stateVals[12], c.stateVals[4], c.stateVals[3]]))
  c.stateVals[12] = 20

  // B-6: asset type chips show 全部 + per-type counts and filter.
  c.stateVals[0] = 'assets'; c.stateVals[6] = ''; c.stateVals[7] = ''; c.stateVals[4] = 0
  const t10 = c.render()
  const achips = walk(t10).filter(n => String(n.props?.className || '').split(' ').includes('ks-chip'))
  const achip = v => achips.find(n => n.props['data-value'] === v)
  const aText = n => n ? strings(n.props.children).join(' ') : ''
  assert(achip('') && aText(achip('')).includes('全部') && aText(achip('')).includes('1') &&
    achip('域名') && aText(achip('域名')).includes('1') &&
    achip('域名').props.className.includes('ks-chip-active') === false,
    'B-6 asset chips show all + type counts', JSON.stringify(achips.map(aText)))
  achip('域名').props.onClick()
  const t11 = c.render()
  const activeAchip = walk(t11).find(n => String(n.props?.className || '').includes('ks-chip-active'))
  assert(activeAchip && activeAchip.props['data-value'] === '域名' && strings(t11).includes('www.example.test'),
    'B-6 asset type chip filters and marks active', JSON.stringify(activeAchip && activeAchip.props['data-value']))
  c.stateVals[7] = ''

  // R-2: merged grade column — auto rating is the default effective level and a
  // manual selection overrides it; selecting the auto value clears the override.
  assert(prefilter([{ id: 'a', severity: '高危', placeholder: viewMeta.placeholder }], '高危', {}, 0).total === 1 &&
    prefilter([{ id: 'a', severity: '高危', placeholder: viewMeta.placeholder }], '待确认', {}, 0).total === 0,
    'R-2 prefilter uses auto severity before placeholder')
  c.stateVals[0] = 'findings'; c.stateVals[1] = ''; c.stateVals[2] = { 'findings/F-001.md': '严重' }; c.stateVals[3] = {}; c.stateVals[4] = 0; c.stateVals[5] = {}; c.stateVals[8] = ''; c.stateVals[11] = ''; c.stateVals[12] = 20
  const r2tree = c.render()
  const r2sel = walk(r2tree).find(n => n.tag === 'button' && String(n.props?.className || '').split(' ').includes('ks-level-sev'))
  assert(r2sel && r2sel.props['data-tone'] === 'critical' && strings(r2sel.props.children).includes('严重'),
    'R-2 manual override changes button value and tone', JSON.stringify([r2sel && r2sel.props['data-tone'], r2sel && strings(r2sel.props.children)]))
  assert(walk(r2tree).some(n => n.props?.className === 'ks-level-wrap' && n.props?.['data-tone'] === 'critical') &&
    walk(r2tree).some(n => n.props?.className === 'ks-level-caret' && n.props.children === '▾'),
    'R-3 grade select is wrapped with a separate caret marker', JSON.stringify(walk(r2tree).filter(n => String(n.props?.className || '').startsWith('ks-level')).map(n => n.props.className)))
  r2sel.props.onClick()
  const optLow = walk(c.render()).find(n => n.tag === 'button' && String(n.props?.className || '').includes('ks-level-opt') && n.props.children === '低危')
  assert(optLow && typeof optLow.props.onClick === 'function', 'R-5 listbox option is clickable')
  optLow.props.onClick()
  assert(!('findings/F-001.md' in c.stateVals[2]), 'R-2 selecting the auto rating clears the override', JSON.stringify(c.stateVals[2]))
  const r2sel2 = walk(c.render()).find(n => n.tag === 'button' && String(n.props?.className || '').split(' ').includes('ks-level-sev'))
  assert(r2sel2 && r2sel2.props['data-tone'] === 'low' && strings(r2sel2.props.children).includes('低危'),
    'R-2 clearing override returns to auto rating', JSON.stringify(strings(r2sel2 && r2sel2.props.children)))
  c.stateVals[2] = {}

  // R-1 real-run fixes: rating parsing from prose/report, parked reason split,
  // and F-id prefix stripped from displayed finding titles.
  assert(normalizeRating('高') === '高危' && normalizeRating('中低') === '中危' &&
    normalizeRating('严重（凭据泄露）') === '严重' && normalizeRating('low/informational') === '低危',
    'R-1 rating words normalize to four levels', JSON.stringify(['高', '中低', '严重', 'low'].map(normalizeRating)))
  assert(ratingFromText('影响说明。评级：高。建议轮换') === '高' &&
    ratingFromText('降低漏洞探测成本。低危。') === '低危',
    'R-1 rating is parsed from finding prose', JSON.stringify([ratingFromText('x。评级：高。'), ratingFromText('x。低危。')]))
  const reportSev = parseReportSeverities([
    '| ID | 标题 | 评级 | 验证级别 | 资产 |',
    '|---|---|---|---|---|',
    '| F-001 | 未授权暴露 OpenAPI | 中低 | 已触发未利用 | https://x |',
    '| F-005 | 配置泄露 | 严重 | 已触发未利用 | http://x:8002 |',
  ].join('\n'))
  assert(reportSev['F-001'] && reportSev['F-001'].norm === '中危' && reportSev['F-001'].raw === '中低' &&
    reportSev['F-005'].norm === '严重' && reportSev['F-005'].raw === '严重',
    'R-1 report findings table provides severity fallback with raw kept', JSON.stringify(reportSev))
  const mkData = (head, extra = {}) => ({
    state: { paths: [], confirmed: [], findings: [] }, findings: ['findings/F-001.md'],
    readFinding: () => head, headerCache: new Map(), ...extra,
  })
  const bodyRow = findingRows(mkData('- verification: 已触发未利用\n- asset: https://x\n\n# F-001 未授权暴露接口\n\n## 影响\n评级：高；建议修复'))
  assert(bodyRow[0].title === '未授权暴露接口' && bodyRow[0].severity === '高危' && bodyRow[0].severityRaw === '高',
    'R-1 finding body rating fills severity and F-id prefix is stripped from title', JSON.stringify([bodyRow[0].title, bodyRow[0].severity, bodyRow[0].severityRaw]))
  const reportRow = findingRows(mkData('- verification: 已触发未利用\n- asset: https://x\n\n# F-001 无评级正文\n\n## 影响\n无', { reportSeverities: { 'F-001': { raw: '中低', norm: '中危' } } }))
  assert(reportRow[0].severity === '中危' && reportRow[0].severityRaw === '中低',
    'R-1 report severity is used when finding prose omits rating (raw preserved)', JSON.stringify([reportRow[0].severity, reportRow[0].severityRaw]))
  const unknownRow = findingRows({
    state: { paths: [], confirmed: [], findings: [{ id: 'F-001', file: '.kaleidosec/findings/F-001.md', severity: 'P2' }] },
    findings: ['findings/F-001.md'], readFinding: () => '- verification: 已触发未利用\n- asset: https://x\n\n# F-001 未知评级\n\n## 影响\n无', headerCache: new Map(),
  })
  assert(unknownRow[0].severity === '' && unknownRow[0].severityRaw === 'P2',
    'R-3 unknown rating words do not break the level select', JSON.stringify([unknownRow[0].severity, unknownRow[0].severityRaw]))
  const parked = pathNodes({ paths: [{ id: 'P-003', title: '认证后测试', status: 'parked', reason: '缺少合法测试账号/API key；重激活条件：客户提供 agent 与 admin 测试账号' }], confirmed: [] })[0]
  assert(parked.why === '缺少合法测试账号/API key' && parked.reactivate === '客户提供 agent 与 admin 测试账号',
    'R-1 parked reason splits reactivation condition from rationale', JSON.stringify([parked.why, parked.reactivate]))
  const pEdge = (reason, explicit) => pathNodes({ paths: [{ id: 'P-9', title: 't', status: 'parked', reason, ...(explicit ? { reactivate: explicit } : {}) }], confirmed: [] })[0]
  const pe1 = pEdge('范围不清; 重激活条件: 客户书面确认; 后续继续其它分支')
  const pe2 = pEdge('重激活条件：提供账号\n其它说明')
  const pe3 = pEdge('普通挂起原因，无标记')
  const pe4 = pEdge('缺账号；重激活条件：给账号', '显式条件优先')
  assert(pe1.why === '范围不清' && pe1.reactivate === '客户书面确认' &&
    pe2.why === '' && pe2.reactivate === '提供账号' &&
    pe3.why === '普通挂起原因，无标记' && pe3.reactivate === '' &&
    pe4.why === '缺账号' && pe4.reactivate === '显式条件优先',
    'R-3 parked split handles trailing text, newline, no marker and explicit reactivate', JSON.stringify([pe1, pe2, pe3, pe4]))

  const dup = boot(dualState, '- verification: 已触发未利用\n- asset: https://x\n\n# F-004 重复标题测试\n\n## 影响\n正文只出现一次。')
  await new Promise(r => setTimeout(r, 60))
  dup.stateVals[0] = 'findings'; dup.stateVals[5] = { 0: true }
  const dupTexts = strings(dup.render())
  assert(!dupTexts.some(t => typeof t === 'string' && t.includes('F-004 重复标题测试')) &&
    !dupTexts.some(t => typeof t === 'string' && t.includes('verification:')) &&
    dupTexts.filter(t => t === '重复标题测试').length === 2 &&
    dupTexts.some(t => t.includes('正文只出现一次')),
    'R-3 finding detail skips leading H1 title and metadata bullets', JSON.stringify(dupTexts.slice(0, 25)))

  assert(originalAssetOf('https://10.0.0.1/api/admin/login', { targets: ['10.0.0.1'] }) === '10.0.0.1' &&
    originalAssetOf('http://10.0.0.1:8002/admin/config', { targets: ['10.0.0.1'] }) === '10.0.0.1' &&
    originalAssetOf('https://10.0.0.1:8443/admin', { targets: ['10.0.0.1:8002'] }) === '10.0.0.1' &&
    vulnPathOf('https://10.0.0.1/api/admin/login', '10.0.0.1') === '/api/admin/login' &&
    vulnPathOf('http://10.0.0.1:8002/admin/config', '10.0.0.1') === ':8002/admin/config' &&
    vulnPathOf('https://10.0.0.1:443', '10.0.0.1') === ':443' &&
    vulnPathOf('https://10.0.0.1/', '10.0.0.1') === '/' &&
    formatRecorded('2026-12-21T14:25:00+08:00') === '2026-12-21 14:25:00',
    'R-7 original asset, vuln path and readable recorded time', JSON.stringify([originalAssetOf('https://10.0.0.1/a', { targets: ['10.0.0.1'] }), vulnPathOf('http://10.0.0.1:8002/a', '10.0.0.1'), formatRecorded('2026-12-21T14:25:00+08:00')]))

  const gs = boot({ paths: [], confirmed: [], findings: [], targets: ['10.9.9.9', '10.9.9.9:8443'], scope: { hosts: [] }, rejected: [], pending: [] })
  await new Promise(r => setTimeout(r, 60))
  gs.stateVals[0] = 'assets'
  const gt = gs.render()
  const gtKids = walk(gt).filter(n => String(n.props?.className || '').split(' ').includes('ks-card-sub'))
  const gToggle = walk(gt).find(n => n.props?.className === 'ks-asset-toggle')
  assert(strings(gt).includes('10.9.9.9') && gtKids.length === 0 && gToggle && gToggle.props['aria-expanded'] === false &&
    walk(gt).some(n => n.props?.className === 'ks-child-count' && n.props.children === '子项 1'),
    'R-8b asset parent is collapsed by default with chevron + child count', JSON.stringify(walk(gt).filter(n => String(n.props?.className || '').includes('ks-')).map(n => n.props.className)))
  gToggle.props.onClick()
  const gt2 = gs.render()
  assert(walk(gt2).some(n => String(n.props?.className || '').split(' ').includes('ks-card-sub')) &&
    strings(gt2).includes('10.9.9.9:8443') &&
    walk(gt2).some(n => n.props?.className === 'ks-asset-children'),
    'R-8b clicking chevron expands the child asset under rail container', JSON.stringify(strings(gt2).slice(0, 30)))
  gs.stateVals[14] = {}
  gs.stateVals[6] = '8443'
  const gt3 = gs.render()
  assert(walk(gt3).some(n => String(n.props?.className || '').split(' ').includes('ks-card-sub')),
    'R-8b search query auto-expands matched child group')
  gs.stateVals[6] = ''
  const gt4 = gs.render()
  assert(!walk(gt4).some(n => String(n.props?.className || '').split(' ').includes('ks-card-sub')),
    'R-8b clearing search query restores collapsed state')

  // R-11a/b: own task only (no dropdown/legacy list), real-shape normalization, stable titles/findings, refresh.
  LS.clear()
  const realShapeState = {
    engagement_id: 'eng-real', session_id: 's1',
    paths: [
      { id: 'P-001', name: 'admin-surface-baseline', status: 'closed', why: '基线、弱口令与权限边界验证完成；用户选择收尾并输出报告。', reactivate: '' },
      { id: 'P-002', name: 'negative-qty-order-test', status: 'closed', why: '用户选择不继续，不创建测试订单；负数量影响未验证。', reactivate: '用户批准生产库单条测试写入，或提供隔离测试环境' },
    ],
    confirmed: [
      { id: 'CF-001', fact: '默认弱口令复测通过', path: 'P-001', evidence: 'findings/F-001.md; 2026-12-21T20:37:04+08:00 复测通过' },
      { id: 'CF-002', fact: '并发探测输出', path: 'P-001', evidence: '2026-12-21T20:30+08:00 并发探测输出' },
      { id: 'CF-003', fact: '原始脚本', path: 'P-001', evidence: 'raw/admin_admin.js' },
    ],
    rejected: [], pending: [], targets: ['www.example.test'], scope: ['https://www.example.test'],
  }
  const REAL_FINDING_HEAD = [
    '# F-001 老板端账号使用默认弱口令',
    '',
    '- verification: 已触发未利用',
    '- asset: https://www.example.test/api/login',
    '- path: P-001',
    '- facts: CF-001',
    '',
    '## 复现',
    '### 请求包',
    '```http',
    'POST /api/login HTTP/1.1',
    'Host: www.example.test',
    '```',
    '',
    '## 影响',
    '- 评级：高',
  ].join('\n')
  const tR = boot(realShapeState, REAL_FINDING_HEAD)
  await new Promise(r => setTimeout(r, 100))
  const realData = tR.stateVals[10]
  const realRows = findingRows(realData)
  const realNodes = pathNodes(realData)
  const rTexts = strings(tR.render())
  assert(realData && realData.available && realRows.length === 1 &&
    realRows[0].id === 'findings/F-001.md' && realRows[0].title === '老板端账号使用默认弱口令' &&
    realRows[0].severity === '高危' && realRows[0].recorded === '' &&
    realNodes[0].title === 'admin-surface-baseline' && realNodes[1].title === 'negative-qty-order-test' &&
    rTexts.every(t => typeof t !== 'string' || !t.includes('本会话任务')) &&
    !rTexts.some(t => typeof t === 'string' && (t.includes('旧任务') || t.includes('engagements/'))),
    'R-11 real-shape fixture: findings from suffix evidence, path name titles, stable display', JSON.stringify([realRows, realNodes.map(n => n.title), rTexts.slice(0, 16)]))
  const rSel = walk(tR.render()).find(n => n.props?.className === 'ks-task-select')
  const rRefresh = walk(tR.render()).find(n => n.tag === 'button' && n.props?.className === 'ks-refresh-btn')
  assert(!rSel && rRefresh && typeof rRefresh.props.onClick === 'function' && LS.size === 0,
    'R-11b task bar removed: guide-row refresh only, no select and no localStorage', JSON.stringify([!!rSel, !!rRefresh, LS.size]))
  const tMis = boot({ ...realShapeState, engagement_id: 'eng-mis', session_id: 's-other' }, REAL_FINDING_HEAD)
  await new Promise(r => setTimeout(r, 100))
  assert(strings(tMis.render()).some(t => typeof t === 'string' && t.includes('本会话任务：eng-mis（目录名与内容不符）')),
    'R-11b own state session_id mismatch is labelled', JSON.stringify(strings(tMis.render()).slice(0, 12)))
  const recRow = findingRows(mkData('- verification: 已触发未利用\n- asset: https://x', { state: { paths: [], confirmed: [], findings: [{ id: 'F-001', title: '状态标题', file: '.kaleidosec/findings/F-001.md', recorded: '2026-12-21T20:37:04+08:00' }], updated_at: '2026-12-21T20:45:00+08:00' } }))
  const recRow2 = findingRows(mkData('- verification: 已触发未利用\n- asset: https://x', { state: { paths: [], confirmed: [], findings: [], updated_at: '2026-12-21T20:45:00+08:00' } }))
  assert(recRow[0].recorded === '2026-12-21T20:37:04+08:00' && recRow2[0].recorded === '',
    'R-11 recorded falls back to state.findings[].recorded only, never state.updated_at', JSON.stringify([recRow[0].recorded, recRow2[0].recorded]))
  const ownMissingOpts = { ready: false }
  ownMissingOpts.read = async (sid, path) => path === '.kaleidosec/tasks/s9/state.json'
    ? (ownMissingOpts.ready
      ? { ok: true, value: { text: JSON.stringify({ ...realShapeState, session_id: 's9', engagement_id: 'eng-own' }), lines: 90, eof: true } }
      : { ok: false, error: { code: 'workspace-file/not-found' } })
    : null
  const tEmpty = boot(realShapeState, FINDING_HEAD, true, { ...ownMissingOpts, sessionId: 's9' })
  await new Promise(r => setTimeout(r, 100))
  const eTexts = strings(tEmpty.render())
  assert(tEmpty.stateVals[10] && tEmpty.stateVals[10].available === false &&
    eTexts.some(t => typeof t === 'string' && t.includes('本会话还没有任务记录')) &&
    !eTexts.some(t => typeof t === 'string' && t.includes('本会话任务')) &&
    !tEmpty.readLog.some(p => p === '.kaleidosec/state.json' || p.includes('/engagements/')),
    'R-11 new session without own task shows empty state and does not read legacy root/engagements', JSON.stringify([tEmpty.stateVals[10], tEmpty.readLog]))
  const reBtn = walk(tEmpty.render()).find(n => n.tag === 'button' && n.props?.className === 'ks-refresh-btn')
  ownMissingOpts.ready = true
  reBtn.props.onClick()
  tEmpty.render(); tEmpty.effects[tEmpty.effects.length - 1]()
  await new Promise(r => setTimeout(r, 100))
  const eAfter = strings(tEmpty.render())
  assert(tEmpty.stateVals[10] && tEmpty.stateVals[10].available && tEmpty.stateVals[10].state.engagement_id === 'eng-own' &&
    !eAfter.some(t => typeof t === 'string' && t.includes('本会话任务')),
    'R-11 refresh loads the own task once it exists', JSON.stringify([tEmpty.stateVals[10] && tEmpty.stateVals[10].state, eAfter.slice(0, 12)]))
  const tSA = boot({ ...realShapeState, session_id: 'sA', engagement_id: 'eng-A' }, FINDING_HEAD, true, { sessionId: 'sA' })
  const tSB = boot({ ...realShapeState, session_id: 'sB', engagement_id: 'eng-B' }, FINDING_HEAD, true, { sessionId: 'sB' })
  await new Promise(r => setTimeout(r, 120))
  assert(tSA.stateVals[10] && tSA.stateVals[10].state.engagement_id === 'eng-A' &&
    tSB.stateVals[10] && tSB.stateVals[10].state.engagement_id === 'eng-B' &&
    !tSA.readLog.some(p => p.includes('/sB/')) && !tSB.readLog.some(p => p.includes('/sA/')),
    'R-11 each session reads only its own task dir', JSON.stringify([tSA.stateVals[10] && tSA.stateVals[10].state.engagement_id, tSB.stateVals[10] && tSB.stateVals[10].state.engagement_id]))

  // R-9b: report heading/table title fallback; final fallback F-00N, never the file path.
  const repHead = parseReportSeverities([
    '### F-001 老板端账号存在默认弱口令 — 评级：中',
    '### F-002 未授权读取接口',
    '| ID | 标题 | 评级 | 验证级别 | 资产 |',
    '|---|---|---|---|---|',
    '| F-003 | 表格标题兜底 | 高 | 已触发未利用 | https://x |',
  ].join('\n'))
  assert(repHead['F-001'] && repHead['F-001'].raw === '中' && repHead['F-001'].norm === '中危' && repHead['F-001'].title === '老板端账号存在默认弱口令' &&
    repHead['F-002'] && repHead['F-002'].title === '未授权读取接口' && !repHead['F-002'].raw &&
    repHead['F-003'] && repHead['F-003'].title === '表格标题兜底' && repHead['F-003'].norm === '高危',
    'R-9b table title fallback is parsed too', JSON.stringify(repHead))
  const noH1 = '- verification: 已触发未利用\n- asset: https://x'
  const headRows = findingRows(mkData(noH1, { reportSeverities: repHead }))
  const bareRows = findingRows(mkData(noH1))
  assert(headRows[0].title === '老板端账号存在默认弱口令' && headRows[0].severity === '中危' && headRows[0].severityRaw === '中' &&
    !headRows[0].title.includes('findings/') &&
    bareRows[0].title === 'F-001' && !bareRows[0].title.includes('findings/'),
    'R-9b report heading gives title fallback and final fallback is F-id', JSON.stringify([headRows[0].title, headRows[0].severity, bareRows[0].title]))

  // R-9c: HTTP request packet extraction, masking, truncation guard, copy button.
  const PACKET_HEAD = [
    '- verification: 已触发未利用',
    '- asset: https://www.example.test/api/admin/config',
    '',
    '# F-001 后台配置越权读取',
    '',
    '## 复现',
    '### 请求包',
    '```http',
    'GET /api/admin/config HTTP/1.1',
    'Host: www.example.test',
    'Cookie: session=topsecretvalue',
    'Authorization: Bearer abcdef123456',
    '',
    '```',
    '',
    '### 命令',
    '```bash',
    'curl -s https://www.example.test/api/admin/config',
    '```',
  ].join('\n')
  const pk = extractHttpPacket(PACKET_HEAD)
  assert(pk.found && pk.complete && pk.raw.includes('GET /api/admin/config HTTP/1.1') &&
    pk.raw.includes('Cookie: session=topsecretvalue') && pk.raw.includes('Authorization: Bearer abcdef123456') &&
    pk.notes === '' && !pk.text.includes('### 请求包') && !pk.text.includes('topsecretvalue') && pk.text.includes('### 命令'),
    'R-9c HTTP request packet extraction and truncation guard', JSON.stringify([pk.found, pk.complete, pk.notes]))
  const cutHead = '- verification: 已触发未利用\n- asset: https://www.example.test/api/x\n\n# F-001 截断请求包\n\n## 复现\n### 请求包\n```http\nGET /api/x HTTP/1.1\nHost: www.example.test\n'
  const cut = extractHttpPacket(cutHead)
  assert(cut.found && !cut.complete && cut.raw.includes('GET /api/x') && !cut.text.includes('### 请求包'),
    'R-9c incomplete request packet is detected as not complete', JSON.stringify([cut.found, cut.complete, cut.raw]))
  clipboardText = null
  const cs = boot(realState, PACKET_HEAD)
  await new Promise(r => setTimeout(r, 80))
  cs.stateVals[0] = 'findings'; cs.stateVals[5] = { 0: true }
  const ctree = cs.render()
  const copyBtn = walk(ctree).find(n => n.tag === 'button' && n.props?.className === 'ks-copy-btn')
  const cdisp = strings(ctree)
  const reproTabs = walk(ctree).filter(n => n.tag === 'button' && String(n.props?.className || '').includes('ks-repro-tab'))
  assert(copyBtn && reproTabs.length === 2 && reproTabs.some(b => b.props.children === '请求报文') && reproTabs.some(b => b.props.children === 'curl') &&
    cdisp.some(t => typeof t === 'string' && t.includes('Cookie: session=topsecretvalue')) &&
    cdisp.some(t => typeof t === 'string' && t.includes('Authorization: Bearer abcdef123456')) &&
    cdisp.indexOf('复现步骤') >= 0 && cdisp.indexOf('复现步骤') < cdisp.indexOf('请求报文') &&
    !cdisp.some(t => typeof t === 'string' && (t.includes('含有效会话凭据') || t.includes('已隐藏'))),
    'R-9c HTTP request packet block renders raw with copy button', JSON.stringify(cdisp.slice(0, 40)))
  copyBtn.props.onClick()
  await new Promise(r => setTimeout(r, 30))
  const cAfter = strings(cs.render())
  assert(clipboardText && clipboardText.includes('Cookie: session=topsecretvalue') &&
    clipboardText.includes('Authorization: Bearer abcdef123456') &&
    cAfter.some(t => typeof t === 'string' && t === '已复制'),
    'R-9c HTTP request packet copy button copies the raw request', JSON.stringify([clipboardText && clipboardText.slice(0, 120), cAfter.filter(t => typeof t === 'string' && t.includes('复制'))]))
  const ts = boot(realState, cutHead, false)
  await new Promise(r => setTimeout(r, 80))
  ts.stateVals[0] = 'findings'; ts.stateVals[5] = { 0: true }
  const ttree = ts.render()
  const tstrings = strings(ttree)
  assert(!walk(ttree).some(n => n.tag === 'button' && n.props?.className === 'ks-copy-btn') &&
    tstrings.some(t => typeof t === 'string' && t.includes('请求包可能被截断，请在工作区查看原始文件。')),
    'R-9c incomplete request packet hides copy button and warns', JSON.stringify(tstrings.filter(t => typeof t === 'string' && t.includes('截断'))))

  // R-12a: 请求报文 / curl tabs inside 复现, notes stay in the step, canonical section order, multi-step order, raw display.
  const TABS_HEAD = [
    '# F-001 多步骤复现样例',
    '',
    '- verification: 已触发未利用',
    '- asset: https://www.example.test/api/login',
    '- path: P-001',
    '- facts: CF-001',
    '',
    '## 请求报文',
    '```http',
    'POST /api/login HTTP/1.1',
    'Host: www.example.test',
    'Content-Type: application/json',
    '',
    '{"username":"u","password":"secretpw"}',
    '```',
    '',
    '凭据来源：测试账号默认口令。',
    '',
    '## 影响',
    '- 影响说明示例',
    '',
    '## 复现',
    '### 前置条件',
    '- 无',
    '',
    '### 命令',
    '```bash',
    "curl -s -X POST 'https://www.example.test/api/login' -d '{\"username\":\"u\",\"password\":\"secretpw\"}'",
    '```',
    '',
    '### 期望输出',
    '- 200',
    '',
    '### 步骤 2：读取数据',
    '先登录，再带会话读取资料。',
    '```bash',
    "curl -s -H 'Cookie: sid=abc123' https://www.example.test/api/me",
    '```',
    '',
    '### 步骤 3：确认',
    '返回 200 即可。',
    '',
    '## 修复建议',
    '- 修改默认口令',
    '',
    '## 误报检查',
    '- 无',
  ].join('\n')
  const cb = extractCommandBlock('## 复现\n### 命令\n```bash\ncurl x\n```\n### 期望输出\n- 200')
  assert(cb.found && cb.complete && cb.raw.includes('curl x') && cb.text.includes('### 期望输出') && !cb.text.includes('### 命令'),
    'R-12a extractCommandBlock pulls the curl command and leaves the rest in order', JSON.stringify(cb))
  const tTabs = boot(realState, TABS_HEAD)
  await new Promise(r => setTimeout(r, 100))
  tTabs.stateVals[0] = 'findings'; tTabs.stateVals[5] = { 0: true }
  const tabTree = tTabs.render()
  const tabStrings = strings(tabTree)
  const tabBtns = walk(tabTree).filter(n => n.tag === 'button' && String(n.props?.className || '').includes('ks-repro-tab'))
  const activePkt = tabBtns.find(b => String(b.props.className).includes('ks-repro-tab-active'))
  assert(tabBtns.length === 2 && activePkt && activePkt.props.children === '请求报文' &&
    tabStrings.indexOf('复现步骤') >= 0 && tabStrings.indexOf('复现步骤') < tabStrings.indexOf('请求报文') &&
    tabStrings.indexOf('请求报文') < tabStrings.indexOf('凭据来源：测试账号默认口令。') &&
    tabStrings.indexOf('凭据来源：测试账号默认口令。') < tabStrings.indexOf('误报排除') &&
    tabStrings.indexOf('误报排除') < tabStrings.indexOf('影响范围') && tabStrings.indexOf('影响范围') < tabStrings.indexOf('修复建议') &&
    tabStrings.some(t => t.includes('"password":"secretpw"')) &&
    !tabStrings.some(t => typeof t === 'string' && (t.includes('含有效会话凭据') || t.includes('已隐藏'))) &&
    tabStrings.indexOf('先登录，再带会话读取资料。') >= 0 && tabStrings.indexOf('先登录，再带会话读取资料。') < tabStrings.indexOf('返回 200 即可。'),
    'R-12a request-message/curl tabs inside 复现, notes in step, canonical section order, multi-step order', JSON.stringify(tabStrings.slice(0, 70)))
  const curlTab = tabBtns.find(b => b.props.children === 'curl')
  curlTab.props.onClick()
  const tabTree2 = tTabs.render()
  const tabStrings2 = strings(tabTree2)
  const activeCurl = walk(tabTree2).find(n => n.tag === 'button' && String(n.props?.className || '').includes('ks-repro-tab') && String(n.props?.className || '').includes('ks-repro-tab-active'))
  assert(activeCurl && activeCurl.props.children === 'curl' &&
    tabStrings2.some(t => t.includes('"password":"secretpw"')) &&
    !tabStrings2.some(t => typeof t === 'string' && t.includes('已隐藏')) &&
    tabStrings2.some(t => t === '复制命令'),
    'R-12a curl tab shows the raw command with a copy button', JSON.stringify(tabStrings2.slice(0, 60)))
  clipboardText = null
  const cbtn = walk(tabTree2).find(n => n.tag === 'button' && n.props?.className === 'ks-copy-btn')
  cbtn.props.onClick()
  await new Promise(r => setTimeout(r, 30))
  assert(clipboardText && clipboardText.includes('"password":"secretpw"') && clipboardText.includes('curl -s -X POST'),
    'R-12a curl copy button copies the raw command', JSON.stringify(clipboardText))

  // R-12c: workspaceFiles.changes stream triggers a silent re-read of the task.
  const stream = (() => {
    const q = []; let waiting = null
    return {
      push(f) { if (waiting) { const r = waiting; waiting = null; r({ value: f, done: false }) } else q.push(f) },
      [Symbol.asyncIterator]() { return { next() { if (q.length) return Promise.resolve({ value: q.shift(), done: false }); return new Promise(res => { waiting = res }) }, return() { return Promise.resolve({ done: true }) } } },
    }
  })()
  let curState = { ...realShapeState, engagement_id: 'eng-before', paths: [{ id: 'P-001', title: '前', status: 'active' }] }
  let watchPath = ''
  const tc = boot(curState, FINDING_HEAD, true, {
    read: async (sid, path) => path === '.kaleidosec/tasks/s1/state.json' ? { ok: true, value: { text: JSON.stringify(curState), lines: 90, eof: true } } : null,
    changes: (sid, path) => { watchPath = path; return stream },
  })
  await new Promise(r => setTimeout(r, 100))
  const beforeEng = tc.stateVals[10] && tc.stateVals[10].state && tc.stateVals[10].state.engagement_id
  curState = { ...curState, engagement_id: 'eng-after', paths: [{ id: 'P-001', title: '后', status: 'closed' }] }
  stream.push({ kind: 'ready' })
  stream.push({ kind: 'change', change: { absolutePath: 'x', version: 'v2' } })
  await new Promise(r => setTimeout(r, 450))
  assert(watchPath === '.kaleidosec/tasks/s1' && beforeEng === 'eng-before' &&
    tc.stateVals[10] && tc.stateVals[10].state.engagement_id === 'eng-after' && tc.stateVals[10].paths[0].title === '后',
    'R-12c changes stream on the task dir triggers a silent reload', JSON.stringify([watchPath, beforeEng, tc.stateVals[10] && tc.stateVals[10].state && tc.stateVals[10].state.engagement_id]))

  // R-14a: asset leaf row has no empty chevron column; parent/child keep hierarchy + 14px SVG chevron.
  const leafBoot = boot({ paths: [], confirmed: [], findings: [], targets: ['leaf.example.test'], scope: { hosts: [] }, rejected: [], pending: [] })
  await new Promise(r => setTimeout(r, 60))
  leafBoot.stateVals[0] = 'assets'
  const leafTree = leafBoot.render()
  const leafCard = walk(leafTree).find(n => String(n.props?.className || '').split(' ').includes('ks-asset-leaf'))
  assert(leafCard && walk(leafTree).filter(n => n.props?.className === 'ks-asset-toggle').length === 0 &&
    strings(leafTree).includes('leaf.example.test'),
    'R-14 asset leaf row drops the empty chevron column', JSON.stringify(walk(leafTree).filter(n => String(n.props?.className || '').includes('ks-')).map(n => n.props.className).slice(0, 20)))
  const grpBoot = boot({ paths: [], confirmed: [], findings: [], targets: ['10.9.9.9', '10.9.9.9:8443'], scope: { hosts: [] }, rejected: [], pending: [] })
  await new Promise(r => setTimeout(r, 60))
  grpBoot.stateVals[0] = 'assets'
  const grpTree = grpBoot.render()
  const grpToggle = walk(grpTree).find(n => n.props?.className === 'ks-asset-toggle')
  const grpChevron = walk(grpTree).find(n => n.props?.className === 'ks-asset-chevron')
  assert(grpToggle && grpToggle.props['aria-expanded'] === false && grpChevron &&
    grpChevron.props.width === 14 && grpChevron.props.height === 14,
    'R-14 parent asset keeps hierarchy and a 14px SVG chevron', JSON.stringify(walk(grpTree).filter(n => String(n.props?.className || '').includes('ks-asset')).map(n => n.props.className).slice(0, 20)))
  grpToggle.props.onClick()
  const grpTree2 = grpBoot.render()
  assert(walk(grpTree2).some(n => String(n.props?.className || '').split(' ').includes('ks-card-sub')) &&
    walk(grpTree2).some(n => n.props?.className === 'ks-asset-children'),
    'R-14 expanded parent still nests child asset under rail container')

  // R-14b: asset detail single/multi values share one aligned block container (no ul/indent, title kept).
  const linkState = {
    paths: [{ id: 'P-001', title: '路径一', status: 'closed' }, { id: 'P-002', title: '路径二', status: 'closed' }],
    confirmed: [
      { id: 'CF-001', path: 'P-001', evidence: 'findings/F-001.md', fact: 'www.example.test 事实一' },
      { id: 'CF-002', path: 'P-002', evidence: 'findings/F-002.md', fact: 'www.example.test 事实二' },
    ],
    findings: [
      { id: 'F-001', title: '发现一', file: '.kaleidosec/findings/F-001.md', severity: '低危' },
      { id: 'F-002', title: '发现二', file: '.kaleidosec/findings/F-002.md', severity: '低危' },
    ],
    targets: ['www.example.test'], scope: { hosts: [] }, rejected: [], pending: [],
  }
  const linkBoot = boot(linkState, FINDING_HEAD, true, {
    read: async (sid, path) => {
      if (path.endsWith('/findings/F-001.md')) return { ok: true, value: { text: '- verification: 已触发未利用\n- asset: https://www.example.test/api/x\n- path: P-001\n- facts: CF-001\n', lines: 4, eof: true } }
      if (path.endsWith('/findings/F-002.md')) return { ok: true, value: { text: '- verification: 已触发未利用\n- asset: https://www.example.test/api/x\n- path: P-002\n- facts: CF-002\n', lines: 4, eof: true } }
      return null
    },
  })
  await new Promise(r => setTimeout(r, 80))
  linkBoot.stateVals[0] = 'assets'; linkBoot.stateVals[5] = { 0: true }
  const linkTree = linkBoot.render()
  const linkLists = walk(linkTree).filter(n => n.props?.className === 'ks-link-list')
  const linkItems = walk(linkTree).filter(n => n.props?.className === 'ks-link-item')
  assert(linkLists.length === 3 && linkItems.length >= 6 &&
    !walk(linkTree).some(n => n.tag === 'ul' && String(n.props?.className || '').includes('ks-link-list')) &&
    linkItems.every(n => typeof n.props.title === 'string' && n.props.title.length > 0),
    'R-14 asset detail linkList aligns single/multi values and keeps title tooltip', JSON.stringify([linkLists.length, linkItems.length, walk(linkTree).filter(n => n.tag === 'ul').length]))

  // R-14c: drifted finding shape (precondition, request, expected, 复现命令(...), expected, no 修复建议)
  const R14_F001 = [
    '# F-001 默认弱口令',
    '',
    '- verification: 已触发未利用',
    '- asset: https://www.example.test/api/login',
    '- path: P-001',
    '- facts: CF-001',
    '',
    '## 复现',
    '',
    '### 前置条件',
    '- 目标可达。',
    '',
    '### 请求报文',
    '```http',
    'POST /api/login HTTP/1.1',
    'Host: www.example.test',
    '',
    '{"username":"u","password":"secretpw"}',
    '```',
    '',
    '### 期望输出',
    '- HTTP 200',
    '- Set-Cookie: sid=...',
    '',
    '### 复现命令（登录后验证会话与数据）',
    '```bash',
    "curl -s -X POST 'https://www.example.test/api/login'",
    '```',
    '',
    '### 期望输出',
    '- login 200',
    '- me 200',
    '',
    '## 误报检查',
    '- 环境差异：一致',
    '',
    '## 影响',
    '- 评级：中',
    '- 影响说明示例',
  ].join('\n')
  const r14 = boot(realState, R14_F001)
  await new Promise(r => setTimeout(r, 80))
  r14.stateVals[0] = 'findings'; r14.stateVals[5] = { 0: true }
  const r14Tree = r14.render()
  const r14Texts = strings(r14Tree)
  const r14Btns = walk(r14Tree).filter(n => n.tag === 'button' && String(n.props?.className || '').includes('ks-repro-tab'))
  const idx = s => r14Texts.indexOf(s)
  assert(r14Btns.length === 2 && r14Btns.some(b => b.props.children === '请求报文') && r14Btns.some(b => b.props.children === 'curl') &&
    idx('复现步骤') >= 0 && idx('复现步骤') < idx('前置条件') && idx('前置条件') < idx('请求报文') &&
    idx('请求报文') < idx('预期结果') && r14Texts.filter(t => t === '预期结果').length === 1 &&
    idx('预期结果') < idx('误报排除') && idx('误报排除') < idx('影响范围') &&
    !r14Texts.includes('修复建议') && !r14Texts.some(t => typeof t === 'string' && t.includes('未记录修复建议')) &&
    r14Texts.includes('curl -s -X POST') === false,
    'R-14 finding detail normalizes drifted shape: precondition, tabs, single expected, fixed order', JSON.stringify(r14Texts.slice(0, 80)))
  const r14Curl = r14Btns.find(b => b.props.children === 'curl')
  r14Curl.props.onClick()
  const r14CurlTexts = strings(r14.render())
  assert(r14CurlTexts.some(t => typeof t === 'string' && t.includes('curl -s -X POST')) && r14CurlTexts.includes('复制命令'),
    'R-14 复现命令(...) is folded into the curl tab', JSON.stringify(r14CurlTexts.slice(0, 60)))

  // R-14d: expected-output extraction + dedupe (different blocks kept, identical lines collapsed).
  const eb = extractExpectedBlocks('## 复现\n### 期望输出\n- a\n- b\n### 复现命令\n```bash\nx\n```\n### 期望输出\n- a\n- c\n## 影响\n- x')
  assert(eb.blocks.length === 2 && !eb.text.includes('期望输出') && eb.blocks[0].includes('- a') && eb.blocks[1].includes('- c'),
    'R-14 extractExpectedBlocks collects all expected blocks and removes their headings', JSON.stringify(eb))
  const dupFixture = R14_F001.replace('### 期望输出\n- HTTP 200\n- Set-Cookie: sid=...', '### 期望输出\n- HTTP 200').replace('### 期望输出\n- login 200\n- me 200', '### 期望输出\n- HTTP 200')
  const dupBoot = boot(realState, dupFixture)
  await new Promise(r => setTimeout(r, 80))
  dupBoot.stateVals[0] = 'findings'; dupBoot.stateVals[5] = { 0: true }
  const dupExpectTexts = strings(dupBoot.render())
  assert(dupExpectTexts.filter(t => t === 'HTTP 200').length === 1 && dupExpectTexts.filter(t => t === '预期结果').length === 1,
    'R-14 duplicate expected-output items render once', JSON.stringify(dupExpectTexts.filter(t => t === 'HTTP 200' || t === '预期结果')))

  // R-14e: remediation aliases share one slot; existing display heading is kept and no placeholder appears.
  const remFixture = R14_F001 + '\n\n## 修复方向（不执行）\n- 修改默认口令\n'
  const remBoot = boot(realState, remFixture)
  await new Promise(r => setTimeout(r, 80))
  remBoot.stateVals[0] = 'findings'; remBoot.stateVals[5] = { 0: true }
  const remTexts = strings(remBoot.render())
  assert(remTexts.includes('修复建议（不执行）') && remTexts.some(t => t.includes('修改默认口令')) &&
    !remTexts.some(t => t.includes('未记录修复建议')) &&
    remTexts.indexOf('影响范围') < remTexts.indexOf('修复建议（不执行）'),
    'R-14 remediation aliases share the fixed slot without duplicate placeholder', JSON.stringify(remTexts.slice(-12)))

  // R-15: copy asset name, remediation fallback from report.md, empty-state copy/alignment.
  clipboardText = null
  const leafCopy = walk(leafTree).find(n => n.tag === 'button' && n.props?.className === 'ks-asset-copy')
  leafCopy.props.onClick()
  await new Promise(r => setTimeout(r, 30))
  const leafTree2 = leafBoot.render()
  const leafCopy2 = walk(leafTree2).find(n => n.tag === 'button' && n.props?.className === 'ks-asset-copy')
  assert(leafCopy && clipboardText === 'leaf.example.test' && leafCopy2 && leafCopy2.props.children === '已复制',
    'R-15 asset row copy button copies the asset name', JSON.stringify([clipboardText, leafCopy2 && leafCopy2.props.children]))
  const repParsed = parseReportSeverities([
    '### F-001 示例一',
    '- 评级：中',
    '- 修复建议：为 example.test 签发覆盖该域名的证书。',
    '',
    '### F-002 示例二',
    '- 评级：低',
    '- 修复建议：',
    '  1. 关闭明文 80 端口',
    '  2. 启用 HSTS',
    '- 复测方法：访问 http 应跳转 https。',
  ].join('\n'))
  assert(repParsed['F-001'] && repParsed['F-001'].remediation.includes('签发覆盖该域名的证书') &&
    repParsed['F-002'] && repParsed['F-002'].remediation.includes('关闭明文 80 端口') &&
    repParsed['F-002'].remediation.includes('启用 HSTS') && !repParsed['F-002'].remediation.includes('复测方法'),
    'R-15 report parser extracts single-line and multiline remediation', JSON.stringify(repParsed))
  const reportFixture = '### F-001 示例\n\n- 评级：中\n- 修复建议：为 example.test 签发覆盖该域名的证书。\n'
  const fbBoot = boot(realState, R14_F001, true, {
    read: async (sid, path) => path.endsWith('/report.md') ? { ok: true, value: { text: reportFixture, lines: 5, eof: true } } : null,
  })
  await new Promise(r => setTimeout(r, 80))
  fbBoot.stateVals[0] = 'findings'; fbBoot.stateVals[5] = { 0: true }
  const fbTexts = strings(fbBoot.render())
  assert(fbTexts.includes('修复建议') && fbTexts.some(t => typeof t === 'string' && t.includes('为 example.test 签发覆盖该域名的证书')) &&
    !fbTexts.some(t => typeof t === 'string' && t.includes('未记录修复建议')) &&
    fbTexts.indexOf('影响范围') < fbTexts.indexOf('修复建议'),
    'R-15 finding detail falls back to report.md remediation and never shows the internal placeholder', JSON.stringify(fbTexts.slice(-12)))
  const emptyBoot = boot({ paths: [], confirmed: [], findings: [], targets: [], scope: { hosts: [] }, rejected: [], pending: [] })
  await new Promise(r => setTimeout(r, 60))
  emptyBoot.stateVals[0] = 'findings'
  const emptyTexts = strings(emptyBoot.render())
  assert(emptyTexts.includes('本次没有达到发现门槛的结论') && emptyTexts.includes('疑点留在 notes/ 与推理路径中') &&
    !emptyTexts.some(t => typeof t === 'string' && t.includes('疑点留在 notes/ 与推理路径中。')),
    'R-15 findings empty-state hint drops the trailing period', JSON.stringify(emptyTexts.slice(0, 20)))

  // ===== R-16 results-first landing, traceability drill-down, scale guards =====
  const r16State = {
    engagement_id: 'eng-r16', session_id: 's1',
    paths: [
      { id: 'P-001', title: '进行中路径', status: 'active' },
      { id: 'P-002', title: '挂起路径', status: 'parked', why: '缺账号', reactivate: '客户提供账号' },
      { id: 'P-003', title: '已关闭路径', status: 'closed', why: '完成' },
    ],
    confirmed: [], findings: [{ id: 'F-001', file: '.kaleidosec/findings/F-001.md' }],
    targets: ['www.example.test'], rejected: [], pending: [{ item: '待确认事项甲', waiting_on: '客户回复' }],
  }
  const r16 = boot(r16State, FINDING_HEAD)
  await new Promise(r => setTimeout(r, 80))
  const r16Tree0 = r16.render()
  const r16Texts0 = strings(r16Tree0)
  const tabBtns16 = walk(r16Tree0).filter(n => n.tag === 'button' && String(n.props?.className || '').split(' ').includes('ks-tab'))
  const tabLabels16 = tabBtns16.map(b => strings(b.props.children).join(''))
  assert(r16.stateVals[0] === 'findings' && JSON.stringify(tabLabels16) === JSON.stringify(['发现', '推理路径', '资产', '报告']),
    'R-16 default landing is findings', JSON.stringify([r16.stateVals[0], tabLabels16]))
  const r16Guide = walk(r16Tree0).find(n => n.props?.className === 'ks-guide')
  assert(r16Guide && walk(r16Guide).some(n => n.props?.className === 'ks-refresh-btn') &&
    !walk(r16Tree0).some(n => String(n.props?.className || '').includes('ks-task')),
    'R-18 refresh button lives on the guide row and no task bar is rendered', JSON.stringify(r16Texts0.slice(0, 10)))
  assert(!r16Texts0.some(t => typeof t === 'string' && (t.includes('资产 1') || t.includes('进行中') || t.includes('完成率'))) &&
    !walk(r16Tree0).some(n => String(n.props?.className || '').includes('ks-overview')),
    'R-16 overview strip removed', JSON.stringify(r16Texts0.slice(0, 20)))
  const subTabBtns0 = walk(r16Tree0).filter(n => n.tag === 'button' && String(n.props?.className || '').split(' ').includes('ks-subtab'))
  assert(!r16Texts0.some(t => String(t).includes('需要你处理：挂起')) &&
    subTabBtns0.map(b => strings(b.props.children).join('')).join('|') === '发现 1|待处理 2' &&
    r16Texts0.some(t => typeof t === 'string' && t.includes('回归夹具发现标题')) && !r16Texts0.some(t => String(t).includes('重开条件：')),
    'R-16 needs-you block replaced by findings/待处理 sub-tabs', JSON.stringify(subTabBtns0.map(b => strings(b.props.children).join(''))))
  const needsTabBtn = subTabBtns0.find(b => strings(b.props.children).join('') === '待处理 2')
  needsTabBtn.props.onClick()
  const r16NeedsTree = r16.render()
  const r16NeedsTexts = strings(r16NeedsTree)
  assert(r16.stateVals[23] === 'needs' &&
    r16NeedsTexts.includes('挂起路径') && r16NeedsTexts.includes('重开条件：客户提供账号') &&
    r16NeedsTexts.includes('待确认事项甲') && r16NeedsTexts.includes('等待：客户回复') &&
    r16NeedsTexts.includes('共 2 条') && !r16NeedsTexts.includes('F-001'),
    'R-16 待处理 sub-tab lists parked and pending with findings list not rendered', JSON.stringify(r16NeedsTexts.filter(t => String(t).includes('重开条件') || String(t).includes('等待：') || String(t).includes('共 '))))
  const parkedBtn = walk(r16NeedsTree).find(n => n.tag === 'button' && n.props?.className === 'ks-needs-row' && strings(n.props.children).join('').includes('挂起路径'))
  assert(parkedBtn && typeof parkedBtn.props.onClick === 'function', 'R-16 needs-you parked row is a button')
  parkedBtn.props.onClick()
  const r16Tree1 = r16.render()
  const r16Texts1 = strings(r16Tree1)
  const focusItems = walk(r16Tree1).filter(n => String(n.props?.className || '').split(' ').includes('ks-timeline-item') && String(n.props?.className || '').split(' ').includes('ks-path-focus'))
  const backBtn = walk(r16Tree1).find(n => n.tag === 'button' && n.props?.className === 'ks-back-btn')
  assert(r16.stateVals[0] === 'path' && r16.stateVals[9] === '' && r16.stateVals[18] === 'P-002' && r16.stateVals[5]['P-002'] === true &&
    focusItems.length === 1 && r16Texts1.includes('处理依据') && r16Texts1.includes('客户提供账号') &&
    r16.stateVals[20] && r16.stateVals[20].tab === 'findings' && backBtn && strings(backBtn.props.children).join('') === '← 返回发现',
    'R-16 待处理 parked row jumps to the path with a return button', JSON.stringify([r16.stateVals[0], r16.stateVals[18], r16.stateVals[5], focusItems.length, r16.stateVals[20]]))
  backBtn.props.onClick()
  const r16BackTree = r16.render()
  assert(r16.stateVals[0] === 'findings' && r16.stateVals[23] === 'needs' && r16.stateVals[20] === null && r16.stateVals[18] === '' &&
    !walk(r16BackTree).some(n => n.props?.className === 'ks-back-btn') && strings(r16BackTree).includes('重开条件：客户提供账号'),
    'R-16 return button restores findings 待处理 sub-tab and clears returnTo', JSON.stringify([r16.stateVals[0], r16.stateVals[23], r16.stateVals[20]]))
  const findingsTabBtn = tabBtns16.find(b => strings(b.props.children).join('') === '发现')
  findingsTabBtn.props.onClick()
  assert(r16.stateVals[0] === 'findings' && r16.stateVals[18] === '', 'R-16 tab switch clears path focus', JSON.stringify([r16.stateVals[0], r16.stateVals[18]]))

  const manyParked = Array.from({ length: 25 }, (_, i) => ({ id: 'P-' + String(i + 1).padStart(3, '0'), title: '挂起' + i, status: 'parked', why: '原因' + i, reactivate: '条件' + i }))
  const manyPending = Array.from({ length: 6 }, (_, i) => ({ item: '事' + i, waiting_on: '等' + i }))
  const manyFindings = Array.from({ length: 25 }, (_, i) => ({ id: 'F-' + String(i + 1).padStart(3, '0'), file: '.kaleidosec/findings/F-' + String(i + 1).padStart(3, '0') + '.md', title: '多发现' + i, severity: '低危' }))
  const np = boot({ engagement_id: 'eng-np', session_id: 's1', paths: manyParked, confirmed: [], findings: manyFindings, targets: [], rejected: [], pending: manyPending }, FINDING_HEAD, true, {
    read: async (sid, path) => /\/findings\/F-\d+\.md$/.test(path) ? { ok: true, value: { text: '- verification: 已触发未利用\n- asset: https://www.example.test/api/x\n- path: P-001\n- facts: CF-001\n', lines: 4, eof: true } } : null,
  })
  await new Promise(r => setTimeout(r, 150))
  const npTexts = strings(np.render())
  const npSub = walk(np.render()).filter(n => n.tag === 'button' && String(n.props?.className || '').split(' ').includes('ks-subtab'))
  assert(npTexts.includes('发现 25') && npTexts.includes('待处理 31') && npSub.length === 2,
    'R-16 needs sub-tab count equals parked plus pending', JSON.stringify(npTexts.slice(0, 14)))
  const npNext1 = walk(np.render()).find(n => n.tag === 'button' && strings(n.props.children).join('') === '下一页')
  npNext1.props.onClick()
  assert(np.stateVals[4] === 1, 'R-16 findings list advances to page 2', JSON.stringify(np.stateVals[4]))
  const npNeeds = walk(np.render()).find(n => n.tag === 'button' && String(n.props?.className || '').includes('ks-subtab') && strings(n.props.children).join('') === '待处理 31')
  npNeeds.props.onClick()
  const npNeedsTree = np.render()
  const npNeedsTexts = strings(npNeedsTree)
  const npRows = walk(npNeedsTree).filter(n => String(n.props?.className || '').split(' ').includes('ks-needs-row'))
  const npNext2 = walk(npNeedsTree).find(n => n.tag === 'button' && strings(n.props.children).join('') === '下一页')
  assert(np.stateVals[23] === 'needs' && npRows.length === 20 && npNeedsTexts.includes('共 31 条') && npNeedsTexts.includes('挂起0') && !npNeedsTexts.includes('挂起20') && npNext2,
    'R-16 待处理 sub-tab paginates like findings', JSON.stringify([npRows.length, npNeedsTexts.filter(t => String(t).includes('条'))]))
  const npChip = v => walk(np.render()).find(n => n.tag === 'button' && String(n.props?.className || '').includes('ks-chip') && n.props['data-value'] === v)
  assert(walk(npNeedsTree).some(n => n.props?.placeholder === '搜索待处理（标题 / 说明）') && npNeedsTexts.includes('全部') && npChip('parked') && npChip('pending'),
    'R-18 待处理 sub-tab has its own filter row', JSON.stringify(npNeedsTexts.slice(0, 20)))
  npChip('parked').props.onClick()
  const npParkedTexts = strings(np.render())
  assert(np.stateVals[25] === 'parked' && npParkedTexts.includes('共 25 条'), 'R-18 待处理 parked chip filters the list', JSON.stringify([np.stateVals[25], npParkedTexts.filter(t => String(t).includes('共 '))]))
  npChip('pending').props.onClick()
  const npPendingTree = np.render()
  const npPendingRows = walk(npPendingTree).filter(n => String(n.props?.className || '').split(' ').includes('ks-needs-row'))
  assert(np.stateVals[25] === 'pending' && npPendingRows.length === 6 && strings(npPendingTree).includes('事0') && !strings(npPendingTree).includes('挂起0'),
    'R-18 待处理 pending chip filters the list', JSON.stringify([np.stateVals[25], npPendingRows.length]))
  walk(np.render()).find(n => n.props?.placeholder === '搜索待处理（标题 / 说明）').props.onChange({ target: { value: '事3' } })
  const npQueryTree = np.render()
  assert(np.stateVals[26] === '事3' && walk(npQueryTree).filter(n => String(n.props?.className || '').split(' ').includes('ks-needs-row')).length === 1 &&
    strings(npQueryTree).includes('共 1 条'),
    'R-18 待处理 search filters the list', JSON.stringify([np.stateVals[26], strings(npQueryTree).filter(t => String(t).includes('共 '))]))
  npChip('').props.onClick()
  walk(np.render()).find(n => n.props?.placeholder === '搜索待处理（标题 / 说明）').props.onChange({ target: { value: '' } })
  npNext2.props.onClick()
  const npNeedsTree2 = np.render()
  assert(np.stateVals[24] === 1 && walk(npNeedsTree2).filter(n => String(n.props?.className || '').split(' ').includes('ks-needs-row')).length === 11 &&
    np.stateVals[4] === 1,
    'R-16 待处理 page is isolated from findings page', JSON.stringify([np.stateVals[24], np.stateVals[4]]))
  const npListBtn = walk(npNeedsTree2).find(n => n.tag === 'button' && String(n.props?.className || '').includes('ks-subtab') && strings(n.props.children).join('') === '发现 25')
  npListBtn.props.onClick()
  const npListTexts = strings(np.render())
  assert(np.stateVals[23] === 'list' && np.stateVals[4] === 1 && np.stateVals[24] === 1 && !npListTexts.includes('挂起0'),
    'R-16 switching back to findings keeps both sub-tab pages', JSON.stringify([np.stateVals[23], np.stateVals[4], np.stateVals[24]]))

  const pagedPaths = Array.from({ length: 25 }, (_, i) => ({ id: 'P-' + String(i + 1).padStart(3, '0'), title: '路径' + (i + 1), status: 'active' }))
  const pagedState = {
    engagement_id: 'eng-pg', session_id: 's1', paths: pagedPaths,
    confirmed: [{ id: 'CF-001', path: 'P-021', evidence: 'findings/F-001.md', fact: '事实甲' }],
    findings: [{ id: 'F-001', file: '.kaleidosec/findings/F-001.md' }],
    targets: ['www.example.test'], rejected: [], pending: [],
  }
  const PG_HEAD = '- verification: 已触发未利用\n- asset: https://www.example.test/api/x\n- path: P-021\n- facts: CF-001\n\n# F-001 跨页定位\n\n## 影响\n- 评级：中'
  const pg = boot(pagedState, PG_HEAD)
  await new Promise(r => setTimeout(r, 80))
  pg.stateVals[5] = { 0: true }
  const pgTree0 = pg.render()
  const pgTexts0 = strings(pgTree0)
  const pathLinkBtn = walk(pgTree0).find(n => n.tag === 'button' && n.props?.className === 'ks-link-item' && strings(n.props.children).join('') === '路径21')
  assert(pgTexts0.includes('关联路径') && pathLinkBtn && !pgTexts0.includes('CF-001'),
    'R-16 finding detail adds clickable 关联路径 without internal fact ids', JSON.stringify(pgTexts0.filter(t => String(t).includes('路径21') || String(t).includes('CF-001'))))
  pathLinkBtn.props.onClick()
  const pgTree1 = pg.render()
  const pgTexts1 = strings(pgTree1)
  const pgItems1 = walk(pgTree1).filter(n => String(n.props?.className || '').split(' ').includes('ks-timeline-item'))
  const pgFocus1 = pgItems1.filter(n => String(n.props?.className || '').split(' ').includes('ks-path-focus'))
  assert(pg.stateVals[0] === 'path' && pg.stateVals[4] === 1 && pg.stateVals[18] === 'P-021' && pg.stateVals[5]['P-021'] === true &&
    pgItems1.length === 5 && pgFocus1.length === 1 && pgTexts1.includes('共 25 条') && pgTexts1.includes('2 / 2') && pgTexts1.includes('处理依据'),
    'R-16 path tab paginates and jumping locates the target page', JSON.stringify([pg.stateVals[0], pg.stateVals[4], pgItems1.length, pgFocus1.length]))
  const prevBtn = walk(pgTree1).find(n => n.tag === 'button' && strings(n.props.children).join('') === '上一页')
  prevBtn.props.onClick()
  assert(pg.stateVals[4] === 0 && pg.stateVals[18] === '', 'R-16 pager clears path focus', JSON.stringify([pg.stateVals[4], pg.stateVals[18]]))

  const factState = {
    engagement_id: 'eng-fact', session_id: 's1',
    paths: [{ id: 'P-001', title: '路径甲', status: 'active' }, { id: 'P-002', title: '路径乙', status: 'closed' }],
    confirmed: [{ id: 'CF-001', path: 'P-001', evidence: 'findings/F-001.md', fact: '事实甲' }, { id: 'CF-002', path: 'P-002', evidence: 'raw/x', fact: '事实乙' }],
    findings: [{ id: 'F-001', file: '.kaleidosec/findings/F-001.md' }], targets: [], rejected: [], pending: [],
  }
  const FACT_HEAD = '- verification: 已触发未利用\n- asset: https://www.example.test/api/x\n- path: P-001\n- facts: CF-001, CF-002\n\n# F-001 事实跳转\n\n## 影响\n- 评级：中'
  const fct = boot(factState, FACT_HEAD)
  await new Promise(r => setTimeout(r, 80))
  fct.stateVals[5] = { 0: true }
  const fctTree = fct.render()
  const factBtn = walk(fctTree).find(n => n.tag === 'button' && n.props?.className === 'ks-link-item' && strings(n.props.children).join('') === '事实乙')
  assert(factBtn && typeof factBtn.props.onClick === 'function' && !strings(fctTree).includes('CF-002'),
    'R-16 finding facts are clickable items without CF ids', JSON.stringify(strings(fctTree).filter(t => String(t).includes('事实'))))
  factBtn.props.onClick()
  assert(fct.stateVals[0] === 'path' && fct.stateVals[18] === 'P-002' && fct.stateVals[5]['P-002'] === true,
    'R-16 clicking a fact jumps to its own path', JSON.stringify([fct.stateVals[0], fct.stateVals[18]]))

  const MISS_HEAD = '- verification: 已触发未利用\n- asset: https://www.example.test/api/x\n- path: P-999\n- facts: CF-001\n\n# F-001 陈旧路径\n\n## 影响\n- 评级：中'
  const miss = boot(factState, MISS_HEAD)
  await new Promise(r => setTimeout(r, 80))
  miss.stateVals[5] = { 0: true }
  const missTree = miss.render()
  const missLink = walk(missTree).find(n => n.tag === 'button' && n.props?.className === 'ks-link-item' && strings(n.props.children).join('') === 'P-999')
  assert(missLink && typeof missLink.props.onClick === 'function', 'R-16 stale path link renders')
  missLink.props.onClick()
  assert(miss.stateVals[0] === 'findings' && !miss.stateVals[18], 'R-16 jump to a missing path is a safe no-op', JSON.stringify([miss.stateVals[0], miss.stateVals[18]]))

  const ajState = {
    engagement_id: 'eng-aj', session_id: 's1',
    paths: [{ id: 'P-001', title: '资产关联路径', status: 'closed' }],
    confirmed: [{ id: 'CF-001', path: 'P-001', evidence: 'raw/x', fact: 'www.example.test 基线' }],
    findings: [], targets: ['www.example.test'], rejected: [], pending: [],
  }
  const aj = boot(ajState)
  await new Promise(r => setTimeout(r, 60))
  aj.stateVals[0] = 'assets'; aj.stateVals[5] = { 0: true }
  const ajTree = aj.render()
  const ajBtn = walk(ajTree).find(n => n.tag === 'button' && n.props?.className === 'ks-link-item' && strings(n.props.children).join('') === '资产关联路径')
  assert(ajBtn && typeof ajBtn.props.onClick === 'function', 'R-16 asset detail path link is clickable')
  ajBtn.props.onClick()
  assert(aj.stateVals[0] === 'path' && aj.stateVals[18] === 'P-001' && aj.stateVals[5]['P-001'] === true,
    'R-16 asset detail path link jumps to the path', JSON.stringify([aj.stateVals[0], aj.stateVals[18]]))

  const manyFacts = Array.from({ length: 25 }, (_, i) => ({ id: 'CF-' + String(i + 1).padStart(3, '0'), path: 'P-001', evidence: 'raw/x', fact: '事实' + (i + 1) }))
  const capState = { engagement_id: 'eng-fc', session_id: 's1', paths: [{ id: 'P-001', title: '多事实路径', status: 'active' }], confirmed: manyFacts, findings: [], targets: [], rejected: [], pending: [] }
  const fc = boot(capState)
  await new Promise(r => setTimeout(r, 60))
  fc.stateVals[0] = 'path'; fc.stateVals[5] = { 'P-001': true }
  const fcTexts = strings(fc.render())
  assert(fcTexts.includes('事实20') && !fcTexts.includes('事实21') && fcTexts.includes('另有 5 条已确认事实未在此展开（完整见 state.json）'),
    'R-16 path detail caps facts at 20 with a remainder hint', JSON.stringify(fcTexts.filter(t => String(t).includes('事实') || String(t).includes('另有'))))

  const eofBoot = boot(realState, FINDING_HEAD, true, {
    read: async (sid, path) => path === '.kaleidosec/tasks/s1/state.json' ? { ok: true, value: { text: JSON.stringify(realState), lines: 10, eof: false } } : null,
  })
  await new Promise(r => setTimeout(r, 60))
  const eofTexts = strings(eofBoot.render())
  assert(eofBoot.stateVals[10] && eofBoot.stateVals[10].stateIncomplete === true && eofTexts.includes('state.json 未完整读取，以下内容可能不完整。'),
    'R-16 state.json eof=false shows a visible notice', JSON.stringify([eofBoot.stateVals[10] && eofBoot.stateVals[10].stateIncomplete, eofTexts.filter(t => String(t).includes('未完整读取'))]))

  const CAP_N = 2100
  const capBigState = {
    engagement_id: 'eng-cap', session_id: 's1', paths: [], confirmed: [],
    findings: Array.from({ length: CAP_N }, (_, i) => ({ id: 'F-' + String(i + 1).padStart(4, '0'), file: '.kaleidosec/findings/F-' + String(i + 1).padStart(4, '0') + '.md', title: '大批发现' + (i + 1), severity: '低危' })),
    targets: [], rejected: [], pending: [],
  }
  const capBoot = boot(capBigState, FINDING_HEAD, true, {
    read: async (sid, path) => /\/findings\/F-\d+\.md$/.test(path) ? { ok: true, value: { text: '- verification: 已触发未利用\n- asset: https://www.example.test/api/x\n- path: \n- facts: \n', lines: 4, eof: true } } : null,
  })
  await new Promise(r => setTimeout(r, 500))
  const capData = capBoot.stateVals[10]
  const capReads = capBoot.readLog.filter(p => /\/findings\/F-\d+\.md$/.test(p)).length
  const capTree = capBoot.render()
  const capTexts = strings(capTree)
  const capCards = walk(capTree).filter(n => String(n.props?.className || '').split(' ').includes('ks-card-findings')).length
  assert(capData && capData.headersTruncated && capData.headersTruncated.read === 2000 && capData.headersTruncated.total === CAP_N &&
    capData.assetsTruncated === true && capReads === 2000 && capCards === 20 &&
    capTexts.some(t => String(t).includes('仅显示前 2000 个发现（共 2100 个）')) && capTexts.some(t => String(t).includes('资产列表可能不完整')) && capTexts.includes('发现 2100'),
    'R-16 header reads are capped at 2000 with notices and total count', JSON.stringify([capReads, capData && capData.headersTruncated, capCards, capTexts.slice(0, 12)]))

  const ovUnit = overviewOf({ state: { paths: [{ status: 'active' }, { status: 'deep_dive' }, { status: 'parked' }, { status: 'closed' }], pending: [{ item: 'a' }] }, assets: ['a', 'b'], findings: ['f1'] })
  assert(ovUnit.assets === 2 && ovUnit.findings === 1 && ovUnit.active === 2 && ovUnit.parked === 1 && ovUnit.pending === 1,
    'R-16 overviewOf counts facts only', JSON.stringify(ovUnit))
  const alUnit = assetList({ assets: ['10.0.0.1', 'www.example.test'] })
  assert(alUnit.length === 2 && alUnit[0].type === 'IP' && alUnit[1].type === '域名' && alUnit[0].searchText.includes('10.0.0.1'),
    'R-16 assetList returns light rows with type', JSON.stringify(alUnit))
  const adUnit = assetDetailOf('www.example.test', { assets: ['www.example.test'], confirmed: [{ id: 'CF-1', path: 'P-1', fact: 'www.example.test 基线' }], state: { paths: [{ id: 'P-1', title: '路径一' }] } }, [])
  assert(adUnit.findings.includes('CF-1') && adUnit.paths.includes('P-1') && adUnit.pathTitles[0].title === '路径一',
    'R-16 assetDetailOf computes one asset detail', JSON.stringify(adUnit))
  const indexedOrder = pathNodes({ paths: [{ id: 'P-1', title: 'a', status: 'active' }], confirmed: [{ id: 'CF-2', path: 'P-1', fact: '二' }, { id: 'CF-1', path: 'P-1', fact: '一' }, { id: 'CF-3', path: 'P-2', fact: '三' }] })
  assert(indexedOrder[0].facts.length === 2 && indexedOrder[0].facts[0].id === 'CF-2' && indexedOrder[0].facts[1].id === 'CF-1',
    'R-16 pathNodes index preserves confirmed order and isolates other paths', JSON.stringify(indexedOrder[0].facts))

  const mkBigState = n => ({
    engagement_id: 'eng-big' + n, session_id: 's1',
    paths: Array.from({ length: n }, (_, i) => ({ id: 'P-' + String(i + 1).padStart(5, '0'), title: '路径' + i, status: ['active', 'deep_dive', 'parked', 'closed'][i % 4], why: '说明' + i, reactivate: i % 4 === 2 ? '条件' + i : '' })),
    confirmed: Array.from({ length: n }, (_, i) => ({ id: 'CF-' + String(i + 1).padStart(5, '0'), fact: '资产' + i + ' 事实', path: 'P-' + String(i + 1).padStart(5, '0'), evidence: 'findings/F-' + String((i % n) + 1).padStart(5, '0') + '.md' })),
    findings: Array.from({ length: n }, (_, i) => ({ id: 'F-' + String(i + 1).padStart(5, '0'), file: '.kaleidosec/findings/F-' + String(i + 1).padStart(5, '0') + '.md', title: '发现' + i, severity: '低危' })),
    targets: Array.from({ length: n }, (_, i) => '10.' + ((i >> 16) & 255) + '.' + ((i >> 8) & 255) + '.' + (i & 255)),
    rejected: [], pending: [],
  })
  const waitLoaded = async (b, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (b.stateVals[10] && b.stateVals[10].available !== undefined) return Date.now() - t0; await new Promise(r => setTimeout(r, 5)) } return -1 }
  for (const n of [100, 1000, 10000]) {
    const st = mkBigState(n)
    const t0 = Date.now()
    const big = boot(st, FINDING_HEAD, true, {
      read: async (sid, path) => /\/findings\/F-\d+\.md$/.test(path) ? { ok: true, value: { text: '- verification: 已触发未利用\n- asset: http://10.0.0.1/x\n- path: P-00001\n- facts: CF-00001\n', lines: 4, eof: true } } : null,
    })
    const waited = await waitLoaded(big)
    const firstMs = Date.now() - t0
    const dataBig = big.stateVals[10]
    const treeF = big.render()
    const cardsF = walk(treeF).filter(n => String(n.props?.className || '').split(' ').includes('ks-card-findings')).length
    const tN0 = Date.now(); pathNodes(dataBig); const deriveMs = Date.now() - tN0
    big.stateVals[0] = 'path'
    const treeP = big.render()
    const itemsP = walk(treeP).filter(n => String(n.props?.className || '').split(' ').includes('ks-timeline-item')).length
    big.stateVals[0] = 'assets'
    const tA0 = Date.now()
    const treeA = big.render()
    const assetMs = Date.now() - tA0
    const cardsA = walk(treeA).filter(n => String(n.props?.className || '').split(' ').includes('ks-card-assets')).length
    big.stateVals[5] = { 0: true }
    const tD0 = Date.now()
    big.render()
    const detailMs = Date.now() - tD0
    const ok = waited >= 0 && dataBig && dataBig.paths.length === n && cardsF === 20 && itemsP === 20 && cardsA === 20 &&
      firstMs < 3000 && deriveMs < 500 && assetMs < 1000 && detailMs < 1000
    assert(ok, `R-16 scale ${n}: first screen and per-tab rows bounded`, JSON.stringify({ n, firstMs, waited, deriveMs, assetMs, detailMs, cardsF, itemsP, cardsA }))
  }

  const npBackNeeds = walk(np.render()).find(n => n.tag === 'button' && String(n.props?.className || '').includes('ks-subtab') && strings(n.props.children).join('') === '待处理 31')
  npBackNeeds.props.onClick()
  const npAssetsTab = walk(np.render()).find(n => n.tag === 'button' && String(n.props?.className || '').split(' ').includes('ks-tab') && strings(n.props.children).join('') === '资产')
  npAssetsTab.props.onClick()
  const npFindingsTab = walk(np.render()).find(n => n.tag === 'button' && String(n.props?.className || '').split(' ').includes('ks-tab') && strings(n.props.children).join('') === '发现')
  npFindingsTab.props.onClick()
  assert(np.stateVals[0] === 'findings' && np.stateVals[23] === 'needs' && np.stateVals[24] === 1 && strings(np.render()).includes('挂起20'),
    'R-18 tab memory restores findings 待处理 sub-tab and its page', JSON.stringify([np.stateVals[0], np.stateVals[23], np.stateVals[24]]))

  // ===== R-18 follow-up: tab memory, return button, cross jumps, parked unification =====
  const memState = {
    engagement_id: 'eng-mem', session_id: 's1',
    paths: [{ id: 'P-001', title: '路径甲', status: 'active' }, { id: 'P-002', title: '路径乙', status: 'closed' }],
    confirmed: [], findings: [{ id: 'F-001', file: '.kaleidosec/findings/F-001.md' }, { id: 'F-002', file: '.kaleidosec/findings/F-002.md' }],
    targets: ['www.example.test'], rejected: [], pending: [],
  }
  const mem = boot(memState, FINDING_HEAD)
  await new Promise(r => setTimeout(r, 80))
  const tabBtnByLabel = (b, label) => walk(b.render()).find(n => n.tag === 'button' && String(n.props?.className || '').split(' ').includes('ks-tab') && strings(n.props.children).join('') === label)
  mem.stateVals[5] = { 0: true }
  const memTreeOpen = mem.render()
  assert(strings(memTreeOpen).includes('漏洞名称') && strings(memTreeOpen).includes('回归夹具发现标题'), 'R-18 finding detail opens before switching tabs')
  tabBtnByLabel(mem, '资产').props.onClick()
  assert(mem.stateVals[0] === 'assets' && !mem.stateVals[5][0], 'R-18 switching tab saves findings state and starts assets clean', JSON.stringify([mem.stateVals[0], mem.stateVals[5]]))
  tabBtnByLabel(mem, '发现').props.onClick()
  const memBackTexts = strings(mem.render())
  assert(mem.stateVals[0] === 'findings' && mem.stateVals[5][0] === true && memBackTexts.includes('回归夹具发现标题') && memBackTexts.includes('漏洞名称'),
    'R-18 switching back restores the findings detail state', JSON.stringify([mem.stateVals[0], mem.stateVals[5]]))
  mem.stateVals[19] = { ...(mem.stateVals[19] || {}), path: { open: { 'P-002': true }, page: 0, picked: {}, levelOpen: {}, batchLevel: '', expandedAssets: {} } }
  const memTree2 = mem.render()
  const pathLinkMem = walk(memTree2).find(n => n.tag === 'button' && n.props?.className === 'ks-link-item' && strings(n.props.children).join('') === '路径甲')
  assert(pathLinkMem, 'R-18 finding detail path link is clickable after restore')
  pathLinkMem.props.onClick()
  const memPathTree = mem.render()
  const memBackBtn = walk(memPathTree).find(n => n.tag === 'button' && n.props?.className === 'ks-back-btn')
  assert(mem.stateVals[0] === 'path' && mem.stateVals[5]['P-001'] === true && mem.stateVals[5]['P-002'] === true &&
    mem.stateVals[20] && mem.stateVals[20].tab === 'findings' && memBackBtn && strings(memBackBtn.props.children).join('') === '← 返回发现',
    'R-18 jump merges target open state and shows return button', JSON.stringify([mem.stateVals[5], mem.stateVals[20]]))
  const memRefresh = walk(memPathTree).find(n => n.tag === 'button' && n.props?.className === 'ks-refresh-btn')
  memRefresh.props.onClick()
  assert(mem.stateVals[20] && mem.stateVals[20].tab === 'findings', 'R-18 refresh keeps returnTo', JSON.stringify(mem.stateVals[20]))
  walk(mem.render()).find(n => n.tag === 'button' && n.props?.className === 'ks-back-btn').props.onClick()
  const memAfterReturn = strings(mem.render())
  assert(mem.stateVals[0] === 'findings' && mem.stateVals[20] === null && mem.stateVals[21] === '' && memAfterReturn.includes('漏洞名称'),
    'R-18 return button goes back and restores findings state', JSON.stringify([mem.stateVals[0], mem.stateVals[20], mem.stateVals[5]]))
  tabBtnByLabel(mem, '资产').props.onClick()
  mem.stateVals[19] = { ...(mem.stateVals[19] || {}), findings: { ...((mem.stateVals[19] || {}).findings || {}), page: 99, open: {}, picked: {}, levelOpen: {}, batchLevel: '', expandedAssets: {}, resultView: 'list', needsPage: 0 } }
  tabBtnByLabel(mem, '发现').props.onClick()
  assert(mem.stateVals[0] === 'findings' && mem.stateVals[4] === 0, 'R-18 restore clamps an out-of-range page to the last page', JSON.stringify(mem.stateVals[4]))

  // finding -> asset jump (top-level and child asset)
  const faState = {
    engagement_id: 'eng-fa', session_id: 's1',
    paths: [{ id: 'P-001', title: '路径甲', status: 'active' }],
    confirmed: [{ id: 'CF-001', path: 'P-001', evidence: 'findings/F-001.md', fact: '事实甲' }],
    findings: [{ id: 'F-001', file: '.kaleidosec/findings/F-001.md' }],
    targets: ['www.example.test', '10.0.0.1', '10.0.0.1:8002'], rejected: [], pending: [],
  }
  const fa = boot(faState, FINDING_HEAD)
  await new Promise(r => setTimeout(r, 80))
  fa.stateVals[5] = { 0: true }
  const faTree = fa.render()
  const assetLinkBtn = walk(faTree).find(n => n.tag === 'button' && n.props?.className === 'ks-link-item' && strings(n.props.children).join('') === 'www.example.test')
  assert(assetLinkBtn, 'R-18 finding detail 关联资产 is clickable')
  assetLinkBtn.props.onClick()
  const faAssTree = fa.render()
  const faFocusCard = walk(faAssTree).find(n => String(n.props?.className || '').includes('ks-card-assets') && String(n.props?.className || '').includes('ks-asset-focus'))
  assert(fa.stateVals[0] === 'assets' && fa.stateVals[5][0] === true && fa.stateVals[22] === 'www.example.test' && faFocusCard &&
    strings(faAssTree).includes('资产类型') && fa.stateVals[20] && fa.stateVals[20].tab === 'findings',
    'R-18 finding 关联资产 jumps to assets and opens/highlights the asset', JSON.stringify([fa.stateVals[0], fa.stateVals[5], fa.stateVals[22]]))
  const CHILD_HEAD = '- verification: 已触发未利用\n- asset: http://10.0.0.1:8002/admin\n- path: P-001\n- facts: CF-001\n\n# F-001 子资产发现\n\n## 影响\n- 评级：中'
  const fc2 = boot(faState, CHILD_HEAD)
  await new Promise(r => setTimeout(r, 80))
  fc2.stateVals[5] = { 0: true }
  fc2.render()
  walk(fc2.render()).find(n => n.tag === 'button' && n.props?.className === 'ks-link-item' && strings(n.props.children).join('') === '10.0.0.1:8002').props.onClick()
  const fc2Tree = fc2.render()
  assert(fc2.stateVals[0] === 'assets' && fc2.stateVals[14]['10.0.0.1'] === true && fc2.stateVals[5]['sub:10.0.0.1:8002'] === true && fc2.stateVals[22] === '10.0.0.1:8002' &&
    walk(fc2Tree).some(n => String(n.props?.className || '').includes('ks-card-sub') && String(n.props?.className || '').includes('ks-asset-focus')),
    'R-18 finding 关联资产 to a child asset expands its parent and opens the child', JSON.stringify([fc2.stateVals[5], fc2.stateVals[14], fc2.stateVals[22]]))

  // asset -> finding jump with page locating and highlight
  const afFindings = Array.from({ length: 25 }, (_, i) => ({ id: 'F-' + String(i + 1).padStart(3, '0'), file: '.kaleidosec/findings/F-' + String(i + 1).padStart(3, '0') + '.md', title: '发现' + String(i + 1), severity: '低危' }))
  const afState = { engagement_id: 'eng-af', session_id: 's1', paths: [{ id: 'P-001', title: '路径一', status: 'active' }], confirmed: [], findings: afFindings, targets: ['www.example.test'], rejected: [], pending: [] }
  const af = boot(afState, FINDING_HEAD, true, {
    read: async (sid, path) => /\/findings\/F-\d+\.md$/.test(path) ? { ok: true, value: { text: '- verification: 已触发未利用\n- asset: https://www.example.test/api/x\n- path: P-001\n- facts: CF-001\n', lines: 4, eof: true } } : null,
  })
  await new Promise(r => setTimeout(r, 120))
  af.stateVals[0] = 'assets'; af.stateVals[5] = { 0: true }
  const afTree = af.render()
  const findLink = walk(afTree).find(n => n.tag === 'button' && n.props?.className === 'ks-link-item' && strings(n.props.children).join('') === '发现21')
  assert(findLink, 'R-18 asset detail 关联发现 is clickable')
  const prevDoc = globalThis.document
  const scrolled = []
  globalThis.document = { querySelector: sel => ({ scrollIntoView: opts => scrolled.push([sel, opts && opts.block]) }) }
  findLink.props.onClick()
  const afBackTree = af.render()
  const afCards = walk(afBackTree).filter(n => String(n.props?.className || '').split(' ').includes('ks-card-findings'))
  const afFocus = afCards.filter(n => String(n.props?.className || '').includes('ks-finding-focus'))
  assert(af.stateVals[0] === 'findings' && af.stateVals[4] === 1 && af.stateVals[5][0] === true && af.stateVals[21] === 'findings/F-021.md' &&
    afCards.length === 5 && afFocus.length === 1 && strings(afFocus[0].props.children).includes('发现21') &&
    af.stateVals[20] && af.stateVals[20].tab === 'assets',
    'R-18 asset 关联发现 jumps to the finding page, opens and highlights it', JSON.stringify([af.stateVals[0], af.stateVals[4], af.stateVals[5], af.stateVals[21], afCards.length, afFocus.length]))
  await new Promise(r => setTimeout(r, 140))
  assert(scrolled.some(x => x[0] === '.ks-finding-focus' && x[1] === 'center'),
    'R-18 asset→finding jump scrolls the focused finding into view', JSON.stringify(scrolled))
  if (prevDoc === undefined) delete globalThis.document
  else globalThis.document = prevDoc

  // parked unification + overview chip
  const pzState = { engagement_id: 'eng-pz', session_id: 's1', paths: [
    { id: 'P-1', title: '甲', status: 'parked' }, { id: 'P-2', title: '乙', status: 'paused' }, { id: 'P-3', title: '丙', status: '挂起' }, { id: 'P-4', title: '丁', status: 'active' }],
    confirmed: [], findings: [], targets: [], rejected: [], pending: [] }
  const pz = boot(pzState)
  await new Promise(r => setTimeout(r, 60))
  const pzData = pz.stateVals[10]
  const pzTexts = strings(pz.render())
  assert(overviewOf(pzData).parked === 3 && pathNodes(pzData).filter(n => n.parked).length === 3 && pzTexts.includes('待处理 3') &&
    !pzTexts.some(t => typeof t === 'string' && t.includes('挂起 3')),
    'R-18 parked/paused/挂起 count unified across overview, paths and 待处理', JSON.stringify([overviewOf(pzData).parked, pathNodes(pzData).filter(n => n.parked).length]))
  const pzNeedsTab = walk(pz.render()).find(n => n.tag === 'button' && String(n.props?.className || '').includes('ks-subtab') && strings(n.props.children).join('') === '待处理 3')
  pzNeedsTab.props.onClick()
  assert(pz.stateVals[23] === 'needs' && strings(pz.render()).includes('共 3 条') && strings(pz.render()).some(t => typeof t === 'string' && t.includes('重开条件：')),
    'R-18 待处理 sub-tab opens from sub-tab button', JSON.stringify([pz.stateVals[23], strings(pz.render()).filter(t => String(t).includes('共 '))]))
  pz.stateVals[0] = 'path'; pz.stateVals[9] = 'parked'
  const pzPathItems = walk(pz.render()).filter(n => String(n.props?.className || '').split(' ').includes('ks-timeline-item'))
  assert(pzPathItems.length === 3, 'R-18 path tab parked filter matches the unified parked set', JSON.stringify(pzPathItems.length))

  const emptyFilterBoot = boot({ ...realState, findings: [{ id: 'F-001', title: 'x', file: '.kaleidosec/findings/F-001.md' }] }, FINDING_HEAD)
  await new Promise(r => setTimeout(r, 60))
  emptyFilterBoot.stateVals[0] = 'findings'; emptyFilterBoot.stateVals[8] = 'zzz'
  const efTexts = strings(emptyFilterBoot.render())
  assert(efTexts.includes('当前筛选条件下无结果') && efTexts.includes('请调整筛选或搜索关键词') &&
    !efTexts.some(t => typeof t === 'string' && t.includes('请调整筛选或搜索关键词。')),
    'R-18 filtered-empty hint has no trailing punctuation', JSON.stringify(efTexts.slice(-6)))

  if (failed > 0) { console.log(`\n${failed} FAILED`); process.exitCode = 1 }
  else console.log('\nALL VIEW TESTS PASSED')
}
run()
