// Client-half entry source for the Kaleidosec session views.
// Built into lib/client.js as a platform module-table factory by scripts/build-client.mjs.
// Read-only: no filesystem writer of any kind is imported or called here.

const PRESET_ID = 'kaleidosec-pentest'
const PAGE_SIZE = 20
const LEVELS = ['严重', '高危', '中危', '低危']
const VERIFICATION = ['疑似', '已触发未利用', '完整利用链', '影响证明']

// Fields are derived from the protocol's own state/finding files. No invented data.
function parseState(text) {
  try { return JSON.parse(text) } catch { return null }
}
function pathOf(state, id) {
  return (state?.paths || []).find(p => p.id === id)
}
function pathTitleOf(state, id) {
  const p = pathOf(state, id)
  return (p && (p.title || p.name)) || id || ''
}
// R-18: one parked predicate shared by pathNodes, overviewOf and the path tab
// filter, so the overview count, the "待处理" sub-tab count and the parked
// filter always agree (parked / paused / 挂起).
export function isParkedStatus(value) {
  return /^(parked|paused|挂起)$/.test(String(value == null ? '' : value).trim().toLowerCase())
}
function factListOf(state, factsStr) {
  const ids = String(factsStr || '').split(/[,\s]+/).map(s => s.trim()).filter(Boolean)
  return ids.map(id => {
    const c = (state?.confirmed || []).find(x => x.id === id)
    return { id, fact: c?.fact || '', path: c?.path || '', pathTitle: pathTitleOf(state, c?.path) }
  })
}
// R-11: evidence references can carry a suffix (`findings/F-001.md; 2026-... 复测通过`)
// or a `.kaleidosec/` prefix. Match the relative `findings/F-00N.md` token anywhere
// in the reference and normalize it; non-finding evidence (raw/..., timestamps)
// never contains that token and is ignored.
function findingFileFromRef(ref) {
  const m = /(?:^|[\\/])findings[\\/](F-\d+\.md)(?=$|[;\s,，。)）\]])/.exec(String(ref == null ? '' : ref))
  return m ? 'findings/' + m[1] : ''
}
function findingsOf(state) {
  const out = []
  const seen = new Set()
  const add = p => {
    const f = findingFileFromRef(p)
    if (f && !seen.has(f)) { seen.add(f); out.push(f) }
  }
  // Real state schema: findings are declared in the top-level findings[] array.
  for (const f of state?.findings || []) add(f && (f.file ?? f.path))
  // Legacy/embedded schema: finding paths inside confirmed[].evidence.
  for (const c of state?.confirmed || []) add(c && c.evidence)
  return out
}
// Deterministic normalization for asset <-> finding matching. `asset` and
// `targets[]` are free text (URL, bare host, IP, file path, sample hash), so a
// raw substring match breaks when the same asset is written differently.
// Read-only: this only compares strings, it never rewrites state or finding files.
function normalizeAsset(value) {
  let s = String(value == null ? '' : value).trim().toLowerCase()
  if (!s) return ''
  s = s.replace(/^https?:\/\//, '').replace(/#.*$/, '').replace(/\?.*$/, '')
  s = s.replace(/\/+$/, '')
  // A URL's first path segment is still part of the asset identity, but a
  // trailing filename-only mention should be able to match its host.
  return s
}
function assetAlias(value) {
  const s = normalizeAsset(value)
  if (!s) return []
  const out = new Set([s])
  // Filesystem paths, CIDRs and hashes are not URLs: never split them at a
  // slash or colon into a fake "host" alias.
  if (/^[a-z]:[\\/]/.test(s) || s.startsWith('/') || s.startsWith('./') || s.startsWith('../') || s.includes('\\')) return [...out]
  if (/^(\d{1,3}\.){3}\d{1,3}\/\d{1,2}$/.test(s)) return [...out]
  if (/^[a-f0-9]{32,64}$/.test(s)) return [...out]
  const slash = s.indexOf('/')
  if (slash > 0) out.add(s.slice(0, slash))
  if (s.includes(':')) {
    const host = s.slice(0, s.lastIndexOf(':'))
    const tail = s.slice(s.lastIndexOf(':') + 1)
    // A port-qualified host (IP:port / host:port) must not fall back to the bare
    // host alias: otherwise a :8002 asset matches findings on :443 and vice versa.
    if (!/^\d+$/.test(tail)) out.add(host)
  }
  return [...out]
}
function assetMatches(asset, text) {
  const t = normalizeAsset(text)
  return assetAlias(asset).some(a => a && (t === a || t.startsWith(a + '/') || t.includes(a)))
}
export function assetType(value) {
  const s = String(value == null ? '' : value).trim().toLowerCase()
  if (!s) return '其他'
  if (/^[a-f0-9]{32,64}$/.test(s)) return '哈希'
  if (/^(\d{1,3}\.){3}\d{1,3}\/\d{1,2}$/.test(s) || /^[a-f0-9:]+\/\d{1,3}$/.test(s)) return 'CIDR'
  if (/^(\d{1,3}\.){3}\d{1,3}:\d+$/.test(s) || /^\[[a-f0-9:]+\]:\d+$/.test(s)) return 'IP:端口'
  if (/^(\d{1,3}\.){3}\d{1,3}$/.test(s) || /^[a-f0-9]*:[a-f0-9:]+$/.test(s)) return 'IP'
  if (/^[a-z][a-z0-9+.-]*:\/\//.test(s)) return 'URL'
  if (/^[a-z]:[\\/]/.test(s) || s.startsWith('/') || s.startsWith('./') || s.startsWith('../') || s.includes('\\')) return '路径'
  if (/^[a-z0-9*.-]+(\.[a-z0-9-]+)+$/.test(s)) return '域名'
  if (s.includes('/')) return 'URL'
  return '其他'
}
function assetsOf(state, extra) {
  const found = new Set()
  const add = value => {
    const aliases = assetAlias(value)
    // Prefer the host/root form so "https://a.example/api/config" and
    // "a.example" collapse into one flat-list entry.
    const host = aliases.find(a => !a.includes('/')) || aliases[0]
    if (host) found.add(host)
  }
  for (const target of state?.targets || []) add(target)
  for (const host of state?.scope?.hosts || []) add(host)
  for (const c of state?.confirmed || []) {
    const m = /asset:\s*(\S+)/.exec(c.fact || '')
    if (m) add(m[1])
  }
  for (const a of extra || []) add(a)
  return [...found]
}
// Real-world finding files often carry the rating only in prose (e.g.
// "评级：高" or "低危。") rather than a `- severity:` header, and state.json
// may have no findings[] metadata at all. Normalize flexible rating wording
// into the four-level vocabulary; keep it a pre-screen hint, never a final grade.
export function normalizeRating(v) {
  const s = String(v == null ? '' : v).trim().toLowerCase()
  if (!s) return ''
  if (/critical|严重|致命|极危/.test(s)) return '严重'
  if (/中高|高危|high/.test(s) || /^高/.test(s)) return '高危'
  if (/中低/.test(s)) return '中危'
  if (/中危|medium/.test(s) || /^中/.test(s)) return '中危'
  if (/低危|信息|informational|low/.test(s) || /^低/.test(s)) return '低危'
  return ''
}
export function ratingFromText(text) {
  const s = String(text == null ? '' : text)
  let m = /(?:评级|等级|风险)\s*[:：]\s*(严重|高危|中高|中低|中危|低危|高|中|低)/.exec(s)
  if (m) return m[1]
  m = /(?:^|[。；;！!\n])\s*(严重|高危|中高|中低|中危|低危)(?=[。.；;\s]|$)/.exec(s)
  return m ? m[1] : ''
}
// Report fallback: the report may list findings as a Markdown table
// (`| F-001 | title | rating | ... |`) or as headed sections
// (`### F-001 <title> — 评级：中`). Both the raw rating and the human title are
// collected so a finding file without its own H1/metadata still renders a real
// title instead of its file path. Read-only, display fallback only.
export function parseReportSeverities(text) {
  const out = {}
  const ensure = id => (out[id] = out[id] || {})
  const put = (id, raw, title) => {
    const norm = normalizeRating(raw)
    const t = String(title == null ? '' : title).trim()
    if (!norm && !t) return
    const prev = out[id] || {}
    out[id] = {
      ...prev,
      ...(norm ? { raw: raw || prev.raw || '', norm } : {}),
      ...(t ? { title: prev.title || t } : {}),
    }
  }
  const lines = String(text == null ? '' : text).split(/\r?\n/)
  const headingRe = /^\s{0,3}#{1,4}\s+(.*)$/
  const remRe = /^\s*(?:[-*]\s*)?(?:\*\*)?(?:修复建议|修复方向|修复意见)(?:\*\*)?\s*[:：]\s*(.*)$/
  const metaRe = /^\s*[-*]\s+(?:\*\*)?[^:：\n]{1,16}(?:\*\*)?\s*[:：]/
  let curId = null
  let collect = null
  const flush = () => {
    if (curId && collect) {
      const val = collect.map(s => s.trim()).filter(Boolean).join('\n').trim()
      if (val) ensure(curId).remediation = val
    }
    collect = null
  }
  for (const line of lines) {
    if (/^\s*\|/.test(line)) {
      const cells = line.split('|').map(c => c.trim())
      if (cells.length < 5) continue
      const m = /^(F-\d+)$/.exec(cells[1] || '')
      if (!m) continue
      put(m[1], cells[3] || '', cells[2] || '')
      continue
    }
    const hm = headingRe.exec(line)
    if (hm) {
      flush()
      const fid = /^(F-\d+)(?:[\s.、:：\-—–]+(.*))?$/.exec(hm[1].trim())
      if (fid) {
        const rest = String(fid[2] || '').trim()
        const raw = ratingFromText(rest)
        const title = rest
          .replace(/\s*(?:[—–\-|｜（(]\s*)?(?:评级|等级|风险)\s*[:：].*$/, '')
          .replace(/[\s—–\-|｜]+$/, '')
          .trim()
        put(fid[1], raw, title)
        curId = fid[1]
      } else {
        curId = null
      }
      continue
    }
    if (!curId) continue
    const rm = remRe.exec(line)
    if (rm) {
      flush()
      collect = []
      const first = String(rm[1] || '').trim()
      if (first) collect.push(first)
      continue
    }
    if (collect) {
      if (!line.trim()) continue
      if (metaRe.test(line) && !/^\s+\d+[.)、]/.test(line)) { flush(); continue }
      collect.push(line)
    }
  }
  flush()
  return out
}
function bareHostOf(v) {
  const s = String(v == null ? '' : v).trim()
  const m = /^[a-z][a-z0-9+.-]*:\/\/([^/?#]+)/i.exec(s)
  if (m) return m[1]
  const m2 = /^([^/?#]+)/.exec(s)
  return m2 ? m2[1] : s
}
// The user's original asset (state.targets / scope.hosts) that a finding belongs
// to, e.g. target "192.0.2.10" for finding asset "https://192.0.2.10/api/x".
export function originalAssetOf(asset, state) {
  const s = String(asset == null ? '' : asset).trim()
  if (!s) return ''
  const host = bareHostOf(s), hostNoPort = host.replace(/:\d+$/, '')
  const targets = [...(state?.targets || []), ...(state?.scope?.hosts || [])]
    .map(x => String(x == null ? '' : x).trim()).filter(Boolean)
  let best = ''
  for (const t of targets) {
    const th = bareHostOf(t), thHasPort = /:\d+$/.test(th), thNoPort = th.replace(/:\d+$/, '')
    const match = t === s || th === host || (!thHasPort && (th === hostNoPort || th === host))
    if (match && t.length > best.length) best = t
  }
  return best || hostNoPort || host
}
// The direct vulnerability path relative to the original asset, e.g. "/api/admin/login",
// or ":8002/admin/config" when the finding is on a non-default port.
export function vulnPathOf(asset, original) {
  const s = String(asset == null ? '' : asset).trim()
  if (!s) return '—'
  const m = /^[a-z][a-z0-9+.-]*:\/\/([^/?#]+)([^?#]*)?(\?[^#]*)?/i.exec(s)
  if (!m) return s
  const host = m[1], orig = String(original == null ? '' : original).trim()
  const pm = /:(\d+)$/.exec(host)
  const port = pm && orig && !new RegExp(':' + pm[1] + '$').test(orig) ? ':' + pm[1] : ''
  const path = m[2] || '/'
  return port + (port && path === '/' ? '' : path) + (m[3] || '')
}
export function formatRecorded(v) {
  const s = String(v == null ? '' : v).trim()
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/.exec(s)
  if (!m) return s
  return m[1] + '-' + m[2] + '-' + m[3] + ' ' + m[4] + ':' + m[5] + ':' + (m[6] || '00')
}
function reviewPriority(state, item, confirmedCount) {
  // Deterministic ordering aid only: never a severity value.
  const v = VERIFICATION.indexOf(item.verification)
  let facts = 0
  if (confirmedCount) {
    for (const id of String(item.facts || '').split(/[,\s]+/).map(s => s.trim()).filter(Boolean)) facts += confirmedCount.get(id) || 0
  } else {
    facts = (state?.confirmed || []).filter(c => c.id && (item.facts || '').includes(c.id)).length
  }
  return (v < 0 ? 0 : v) * 100 + facts * 10 + (item.asset ? 1 : 0)
}

function empty() { return { title: '', lines: [], items: [] } }

function derive(sessionId, readFile) {
  const base = `${sessionId}/.kaleidosec`
  const state = parseState(readFile(`${base}/state.json`))
  if (!state) return empty()
  return { state, base, readFile }
}

// Each view returns plain data; the React component renders it. Kept separate so
// the derivation can be checked without a DOM.
export function viewsFor(sessionId, readFile) {
  const d = derive(sessionId, readFile)
  if (!d.state) return { available: false }
  const { state, base } = d
  const findings = findingsOf(state)
  // Finding headers are also an asset source (fixlist P1-4): read their first
  // page from the same cache and feed the normalized asset list.
  const headerAssets = []
  for (const f of findings) {
    const head = readFile(`${base}/${f}`)
    const m = /asset:\s*(\S+)/.exec(head || '')
    if (m) headerAssets.push(m[1])
  }
  const assets = assetsOf(state, headerAssets)
  return {
    available: true,
    preset: PRESET_ID,
    paths: state.paths || [],
    current: state.path || '',
    confirmed: state.confirmed || [],
    rejected: state.rejected || [],
    pending: state.pending || [],
    assets,
    findings,
    state,
    readFinding: f => readFile(`${base}/${f}`),
    report: null, // report generation belongs to a later version
  }
}

export function pathNodes(data) {
  const confirmed = data.confirmed || []
  // Index facts by path once: O(P + C) instead of O(P x C). Order of facts
  // inside one path is unchanged (original confirmed[] order).
  const byPath = new Map()
  for (const c of confirmed) {
    const key = c && c.path
    if (!key) continue
    const arr = byPath.get(key)
    if (arr) arr.push(c)
    else byPath.set(key, [c])
  }
  return (data.paths || []).map(p => {
    const status = String(p?.status || '')
    const parked = isParkedStatus(status)
    const whyRaw = String(p?.why ?? p?.reason ?? '')
    const explicitRe = p?.reactivate ?? p?.reactivation ?? p?.reopen ?? p?.condition
    const rm = /重激活条件\s*[:：]\s*/.exec(whyRaw)
    const why = rm ? whyRaw.slice(0, rm.index).replace(/[；;，,\s]+$/, '') : whyRaw.trim()
    const reFromReason = rm ? whyRaw.slice(rm.index + rm[0].length).split(/[\r\n；;]/)[0].trim() : ''
    const reactivate = parked ? String((explicitRe != null && explicitRe !== '') ? explicitRe : reFromReason) : ''
    const facts = (byPath.get(p.id) || []).map(c => ({ id: c.id, fact: c.fact || '' }))
    return {
      id: p.id, title: p.title || p.name || p.id, status, why, reqs: p.reqs || [],
      evidence: facts.map(f => f.id),
      facts,
      parked,
      reactivate,
      homogeneous: /同构|交叉核验|抽样|non-exhaustive/i.test(whyRaw + ' ' + String(p?.title || '')),
    }
  })
}

// R-16: light asset list for the assets tab (value + type only). Matching every
// asset against every confirmed fact / finding row is O(A x (C + R)); the panel
// now computes that only for the one asset the user opens (assetDetailOf).
export function assetList(data) {
  return (data.assets || []).map(a => ({ value: a, type: assetType(a), searchText: a + ' ' + assetType(a) }))
}
// One asset's linked findings / facts / paths. Same shape assetRows() used to
// return for a row, computed for a single asset on demand.
export function assetDetailOf(value, data, rows) {
  const a = String(value == null ? '' : value)
  const fr = rows || []
  const cf = (data.confirmed || []).filter(c => assetMatches(a, c.fact || ''))
  const matched = fr.filter(r => assetMatches(a, r.asset || ''))
  const findingRows = matched.map(r => ({ id: r.id, title: r.title, path: r.path || '', pathTitle: r.pathTitle || r.path || '' }))
  const findingIds = Array.from(new Set([...cf.map(c => c.id), ...findingRows.map(f => f.id)]))
  const pathIds = Array.from(new Set([...cf.map(c => c.path).filter(Boolean), ...matched.map(r => r.path).filter(Boolean)]))
  return {
    value: a, type: assetType(a),
    findings: findingIds, findingRows,
    paths: pathIds,
    pathTitles: pathIds.map(id => ({ id, title: pathTitleOf(data.state, id) })),
    facts: cf.map(c => ({ id: c.id, text: c.fact || '', path: c.path || '', pathTitle: pathTitleOf(data.state, c.path) })),
  }
}
// Kept for callers/tests: full detail for every asset. The panel no longer
// calls this (use assetList + assetDetailOf); at 10k assets it is O(A x (C + R)).
export function assetRows(data, rows) {
  return (data.assets || []).map(a => assetDetailOf(a, data, rows))
}
// R-16: facts-only overview for the results-first landing: plain counts from
// existing state, no completion rate and no percentage.
export function overviewOf(data) {
  const st = data.state || {}
  const paths = Array.isArray(st.paths) ? st.paths : []
  const stOf = p => String((p && p.status) || '').toLowerCase()
  const active = paths.filter(p => /^(active|running|in_progress|in-progress|deep_dive|deep)$/.test(stOf(p))).length
  const parked = paths.filter(p => isParkedStatus(p && p.status)).length
  return {
    assets: (data.assets || []).length,
    findings: (data.findings || []).length,
    active,
    parked,
    pending: Array.isArray(st.pending) ? st.pending.length : 0,
  }
}

export function findingRows(data) {
  const cache = data.headerCache || (data.headerCache = new Map())
  // Finding files may lack a level-1 heading. Fall back to the human title
  // declared in state.findings[].title before falling back to the raw path.
  // severity is a *pre-screen hint carried by state* only: the UI colors it but
  // never treats it as a final grade (final grading is human, at report time).
  const titleOf = new Map()
  const severityOf = new Map()
  const recordedOf = new Map()
  for (const sf of data.state?.findings || []) {
    const ref = findingFileFromRef(sf?.file ?? sf?.path ?? '')
    if (!ref) continue
    const id = ref.replace(/^findings\//, '')
    if (sf.title) titleOf.set(id, sf.title)
    if (sf.severity) severityOf.set(id, sf.severity)
    if (sf.recorded) recordedOf.set(id, sf.recorded)
  }
  // R-16 scale: precompute lookups once instead of scanning state per row.
  // confirmed/paths/targets are O(10k) in large tasks; the per-row helpers
  // below stay O(1)/O(facts of that row).
  const confirmedById = new Map()
  const confirmedCount = new Map()
  for (const c of data.state?.confirmed || []) {
    if (!c || !c.id) continue
    if (!confirmedById.has(c.id)) confirmedById.set(c.id, c)
    confirmedCount.set(c.id, (confirmedCount.get(c.id) || 0) + 1)
  }
  const pathById = new Map()
  for (const p of data.state?.paths || []) {
    if (p && p.id && !pathById.has(p.id)) pathById.set(p.id, p)
  }
  const pathTitleFor = id => { const p = pathById.get(id); return (p && (p.title || p.name)) || id || '' }
  const factListFor = factsStr => String(factsStr || '').split(/[,\s]+/).map(s => s.trim()).filter(Boolean)
    .map(id => { const c = confirmedById.get(id); return { id, fact: c?.fact || '', path: c?.path || '', pathTitle: pathTitleFor(c?.path) } })
  const byHost = new Map()
  const byNoPort = new Map()
  for (const raw of [...(data.state?.targets || []), ...(data.state?.scope?.hosts || [])]) {
    const t = String(raw == null ? '' : raw).trim()
    if (!t) continue
    const th = bareHostOf(t)
    const prev = byHost.get(th)
    if (prev === undefined || t.length > prev.length) byHost.set(th, t)
    if (!/:\d+$/.test(th)) {
      const np = th.replace(/:\d+$/, '')
      const pv = byNoPort.get(np)
      if (pv === undefined || t.length > pv.length) byNoPort.set(np, t)
    }
  }
  const originalOf = assetUrl => {
    const s = String(assetUrl == null ? '' : assetUrl).trim()
    if (!s) return ''
    const host = bareHostOf(s), hostNoPort = host.replace(/:\d+$/, '')
    let best = ''
    for (const t of [byHost.get(host), byNoPort.get(hostNoPort)]) {
      if (t && t.length > best.length) best = t
    }
    return best || hostNoPort || host
  }
  const rows = (data.findings || []).slice(0, viewMeta.maxFindingHeaders).map(f => {
    let head = cache.get(f)
    if (head === undefined) {
      head = data.readFinding ? data.readFinding(f) : ''
      cache.set(f, head)
    }
    const key = /findings\/(F-\d+\.md)$/.exec(String(f))?.[1]
    const pathId = (/path:\s*(\S+)/.exec(head) || [])[1] || ''
    const factsRaw = ((/facts:\s*([^\n]+)/.exec(head) || [])[1] || '').trim()
    const truncated = !!(data.truncatedFindings && data.truncatedFindings.indexOf(f) >= 0)
    const fid = String(key || '').replace(/\.md$/, '')
    const repSev = data.reportSeverities && data.reportSeverities[fid]
    const repRaw = repSev && typeof repSev === 'object' ? repSev.raw : ''
    const repTitle = repSev && typeof repSev === 'object' ? repSev.title : ''
    const repRemediation = repSev && typeof repSev === 'object' ? (repSev.remediation || '') : ''
    const rawTitle = (/^#\s+(.+)$/m.exec(head) || [])[1] || titleOf.get(key) || repTitle || fid || f
    const severityRaw = (/severity:\s*(\S+)/.exec(head) || [])[1] || severityOf.get(key) || ratingFromText(head) || repRaw || ''
    const assetUrl = (/asset:\s*(\S+)/.exec(head) || [])[1] || ''
    const assetOriginal = originalOf(assetUrl)
    return {
      id: f,
      verification: (/verification:\s*(\S+)/.exec(head) || [])[1] || '',
      asset: assetUrl,
      assetOriginal,
      vulnPath: vulnPathOf(assetUrl, assetOriginal),
      path: pathId,
      pathTitle: pathTitleFor(pathId),
      facts: factsRaw,
      factItems: factListFor(factsRaw),
      recorded: (/recorded:\s*(\S+)/.exec(head) || [])[1] || recordedOf.get(key) || '',
      title: rawTitle.replace(/^F-\d+\s+/, '') || rawTitle,
      severity: normalizeRating(severityRaw),
      severityRaw,
      // Conservative pre-screen default: every finding starts as "待确认".
      // The human may override it in the UI session state; nothing is written.
      placeholder: viewMeta.placeholder,
      // First header page (up to 80 lines) for the read-only detail panel:
      // shows the finding's own reproduction / false-positive sections.
      detail: head,
      reportRemediation: repRemediation,
      truncated,
    }
  })
  return rows.map(r => ({ ...r, priority: reviewPriority(data.state, r, confirmedCount) }))
}

// UI-session-only prefilter state: never persisted. `selected` is the optional
// per-row UI grade map (id -> 严重/高危/中危/低危); an unmarked row reads its
// conservative placeholder. Optional `query` does a case-insensitive substring
// match over the row's derived fields (search assets / findings). Rows sort by
// deterministic review priority (higher first) so stronger-verified findings
// surface first, then filter by effective level, then page.
export function prefilter(rows, level, selected, page, query, pageSize) {
  const q = String(query == null ? '' : query).trim().toLowerCase()
  const eff = r => (selected && selected[r.id]) || r.severity || r.placeholder || ''
  let filtered = rows
  if (q) filtered = filtered.filter(r => [r.id, r.title, r.value, r.asset, r.searchText, r.path, r.facts, r.verification, r.severity, r.severityRaw, r.type].some(v => String(v == null ? '' : v).toLowerCase().includes(q)))
  if (level) filtered = filtered.filter(r => eff(r) === level)
  const sorted = filtered.slice().sort((a, b) => (b.priority || 0) - (a.priority || 0))
  const size = pageSize || PAGE_SIZE
  const start = page * size
  return { total: sorted.length, rows: sorted.slice(start, start + size), page, pageSize: size }
}

// R-9c: pull the optional HTTP request block (`### 请求报文` / legacy `### 请求包`)
// out of the first-page finding detail so the view can render it as a dedicated
// block with raw display, copy and a truncation warning. `complete` is true only
// when the closing fence is present in the loaded text: a missing closing fence
// means the 80-line first page cut the packet, so it must not be copied or replayed.
const HTTP_PACKET_HEADING = /^#{2,4}\s*(?:HTTP\s*)?(?:请求报文|请求包)(?:\s*[（(].*)?\s*$/i
const COMMAND_HEADING = /^#{2,4}\s*(?:复现|验证)?命令(?:\s*[（(].*)?\s*$/i
const HTTP_FENCE = /^\s*`{3,}/
export function extractHttpPacket(detail) {
  const text = String(detail == null ? '' : detail).replace(/\r\n/g, '\n')
  const lines = text.split('\n')
  let h = -1
  for (let i = 0; i < lines.length; i++) {
    if (HTTP_PACKET_HEADING.test(lines[i].trim())) { h = i; break }
  }
  if (h < 0) return { text, raw: '', complete: false, found: false }
  let open = -1
  for (let j = h + 1; j < lines.length; j++) {
    const t = lines[j].trim()
    if (HTTP_FENCE.test(t)) { open = j; break }
    if (/^#{1,4}\s+/.test(t)) break
  }
  if (open < 0) return { text, raw: '', notes: '', complete: false, found: false }
  let close = -1
  for (let k = open + 1; k < lines.length; k++) {
    if (/^\s*`{3,}\s*$/.test(lines[k])) { close = k; break }
  }
  const raw = (close >= 0 ? lines.slice(open + 1, close) : lines.slice(open + 1)).join('\n')
  // R-12 fix: the whole request-message section belongs together. Trailing
  // prose (e.g. 凭据来源) up to the next heading is captured as notes and
  // rendered inside the 复现 widget, instead of leaking above 复现步骤.
  let end = lines.length
  let notes = []
  if (close >= 0) {
    let e = close + 1
    while (e < lines.length && !/^#{1,4}\s+/.test(lines[e].trim())) e++
    end = e
    notes = [...lines.slice(h + 1, open), ...lines.slice(close + 1, end)]
  }
  const rest = close >= 0 ? [...lines.slice(0, h), ...lines.slice(end)] : lines.slice(0, h)
  return { text: rest.join('\n'), raw, notes: notes.join('\n').trim(), complete: close >= 0, found: true }
}
// R-12: the verification command (`### 命令` / `### 验证命令`) under `## 复现`
// is the curl tab counterpart of the raw request message.
export function extractCommandBlock(detail) {
  const text = String(detail == null ? '' : detail).replace(/\r\n/g, '\n')
  const lines = text.split('\n')
  let h = -1
  for (let i = 0; i < lines.length; i++) {
    if (COMMAND_HEADING.test(lines[i].trim())) { h = i; break }
  }
  if (h < 0) return { text, raw: '', complete: false, found: false }
  let open = -1
  for (let j = h + 1; j < lines.length; j++) {
    const t = lines[j].trim()
    if (HTTP_FENCE.test(t)) { open = j; break }
    if (/^#{1,4}\s+/.test(t)) break
  }
  if (open < 0) return { text, raw: '', notes: '', complete: false, found: false }
  let close = -1
  for (let k = open + 1; k < lines.length; k++) {
    if (/^\s*`{3,}\s*$/.test(lines[k])) { close = k; break }
  }
  const raw = (close >= 0 ? lines.slice(open + 1, close) : lines.slice(open + 1)).join('\n')
  let end = lines.length
  let notes = []
  if (close >= 0) {
    let e = close + 1
    while (e < lines.length && !/^#{1,4}\s+/.test(lines[e].trim())) e++
    end = e
    notes = [...lines.slice(h + 1, open), ...lines.slice(close + 1, end)]
  }
  const rest = close >= 0 ? [...lines.slice(0, h), ...lines.slice(end)] : lines.slice(0, h)
  return { text: rest.join('\n'), raw, notes: notes.join('\n').trim(), complete: close >= 0, found: true }
}
// R-14: models sometimes repeat `### 期望输出` after each reproduction block.
// Collect every expected-output block inside `## 复现` and remove them from the
// prose so the renderer can show one consolidated 预期结果 after the steps.
// Headings inside fenced code blocks are ignored.
const EXPECTED_HEADING = /^#{2,4}\s*(?:期望输出|预期结果|预期输出|期望结果)(?:\s*[（(].*)?\s*$/i
export function extractExpectedBlocks(detail) {
  const text = String(detail == null ? '' : detail).replace(/\r\n/g, '\n')
  const lines = text.split('\n')
  const keep = []
  const blocks = []
  let inRepro = false
  let inFence = false
  const topRe = /^##\s+(.+?)\s*$/
  const headRe = /^#{1,4}\s+/
  const fenceRe = /^\s*`{3,}/
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (fenceRe.test(line)) { inFence = !inFence; keep.push(line); continue }
    if (inFence) { keep.push(line); continue }
    const tm = topRe.exec(line.trim())
    if (tm) {
      inRepro = /^(?:复现|复现步骤)$/.test(tm[1].trim())
      keep.push(line)
      continue
    }
    if (inRepro && EXPECTED_HEADING.test(line.trim())) {
      const body = []
      let j = i + 1
      let fence = false
      while (j < lines.length) {
        const l = lines[j]
        if (fenceRe.test(l)) fence = !fence
        else if (!fence && headRe.test(l.trim())) break
        body.push(l)
        j++
      }
      const b = body.join('\n').trim()
      if (b) blocks.push(b)
      i = j - 1
      continue
    }
    keep.push(line)
  }
  return { text: keep.join('\n').replace(/\n{3,}/g, '\n\n').trim(), blocks }
}
export const viewMeta = {
  ids: ['path', 'assets', 'findings', 'report'],
  // Read strategy: one read per file at view open; finding headers are cached
  // in memory for the lifetime of the view. No polling, no incremental scan.
  readStrategy: 'once-per-file-at-view-open',
  maxFindingHeaders: 2000,
  pageSize: PAGE_SIZE,
  pageSizes: [10, 20, 50, 100],
  levels: LEVELS,
  placeholder: '待确认',
  verification: VERIFICATION,
  paginate: ['path', 'assets', 'findings'],
  multiSelect: ['findings'],
  expandable: ['path', 'assets', 'findings'],
}
