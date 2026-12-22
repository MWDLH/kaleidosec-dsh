#!/usr/bin/env bash
# Sync the Kaleidosec protocol from the main project into this dsh bundle.
#
# Single source of truth: the main kaleidosec project's SKILL.md (or a GitHub fallback).
# Every generated artifact is a byte-for-byte copy or a deterministic assembly of
# that source. Never hand-edit generated/ or skills/kaleidosec/.
#
# Usage:
#   scripts/sync-protocol.sh                     # local source (default)
#   scripts/sync-protocol.sh --source /path     # explicit local main-project root
#   scripts/sync-protocol.sh --remote           # experimental GitHub fallback (see README)
#   scripts/sync-protocol.sh --check            # verify committed artifacts, write nothing
#   scripts/sync-protocol.sh --check --remote   # verify against remote source
#
# Products:
#   generated/persona-prefix.md          minimal identity + protocol body
#   skills/kaleidosec/SKILL.md           protocol body (on-demand carrier)
#   skills/kaleidosec/SKILL.md.sha256    sha256 of the protocol body
#   skills/kaleidosec/references/        entire reference tree, verbatim
#   skills/kaleidosec/modes/             STANDARD / DEEP cards (protocol §7 and §9 point here)
#   cordis.patch.yml                     preset row with persona.prefix inlined
#   lib/index.js                        inert host half for the package-root entry
#   lib/guard.js, lib/rules.json         bundle-owned command-level block fallback
#   lib/report-format.json              report field format (no report generation)
#   lib/client.js                       browser client-half (built from src/)
#   lib/write-contract.json             declared write exceptions
#
# All products are labeled with the fixed upstream identity PROTOCOL_REF; the
# local path or network path used to fetch it never enters a generated file.
#
# --remote is EXPERIMENTAL: it downloads ~140 files serially and has timed out
# on this machine. Local source is the supported path; see README "Limitations".
#
# Exit 0 = in sync; 1 = drift or missing source; 2 = bad usage.

set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LOCAL_SOURCE="${KALEIDOSEC_SOURCE:-../kaleidosec}"
PROTOCOL_TAG="${KALEIDOSEC_TAG:-v2.3.0}"
PROTOCOL_REF="MWDLH/kaleidosec@${PROTOCOL_TAG}"
REMOTE_BASE="https://raw.githubusercontent.com/MWDLH/kaleidosec/${PROTOCOL_TAG}"
CHECK=0
USE_REMOTE=0
SOURCE=""

while [ $# -gt 0 ]; do
  case "$1" in
    --check) CHECK=1 ;;
    --remote) USE_REMOTE=1 ;;
    --source) [ $# -ge 2 ] || { echo "ERROR: --source needs a path" >&2; exit 2; }; SOURCE="$2"; shift ;;
    -h|--help) sed -n '2,20p' "$0"; exit 0 ;;
    *) echo "ERROR: unknown argument: $1" >&2; exit 2 ;;
  esac
  shift
done

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

# --- 1. fetch the single source, plus the whole references/ tree -------------

if [ "$USE_REMOTE" -eq 1 ]; then
  command -v curl >/dev/null || { echo "ERROR: --remote needs curl" >&2; exit 1; }
  [ -n "$SOURCE" ] && { echo "ERROR: --source and --remote are exclusive" >&2; exit 2; }
  SOURCE="$PROTOCOL_REF"
  fetch() { # fetch <url-path> <destination>
    curl -fsSL --retry 2 --max-time 30 "$REMOTE_BASE/$1" -o "$2" \
      || { echo "ERROR: failed to fetch $REMOTE_BASE/$1" >&2; exit 1; }
  }
  fetch SKILL.md "$WORK/SKILL.md"
  # The GitHub tree API gives the exact tracked reference file list; no guessing.
  curl -fsSL --retry 2 --max-time 30 \
    "https://api.github.com/repos/MWDLH/kaleidosec/git/trees/${PROTOCOL_TAG}?recursive=1" \
    -o "$WORK/tree.json" || { echo "ERROR: failed to fetch GitHub tree" >&2; exit 1; }
  python -I - "$WORK/tree.json" "$WORK/ref-list.txt" <<'PY'
import json, sys
tree = json.load(open(sys.argv[1], encoding='utf-8'))['tree']
paths = [n['path'] for n in tree if n['type'] == 'blob'
         and (n['path'].startswith('references/') or n['path'].startswith('modes/'))]
if not any(p.startswith('references/') for p in paths) or not any(p.startswith('modes/') for p in paths):
    raise SystemExit('ERROR: GitHub tree is missing references/ or modes/ files')
open(sys.argv[2], 'w', encoding='utf-8', newline='\n').write('\n'.join(paths) + '\n')
PY
  mkdir -p "$WORK/references" "$WORK/modes"
  while IFS= read -r rel; do
    mkdir -p "$WORK/$(dirname "$rel")"
    fetch "$rel" "$WORK/$rel"
  done < "$WORK/ref-list.txt"
else
  SOURCE="${SOURCE:-$LOCAL_SOURCE}"
  [ -f "$SOURCE/SKILL.md" ] || { echo "ERROR: no SKILL.md at $SOURCE (try --remote)" >&2; exit 1; }
  [ -d "$SOURCE/references" ] || { echo "ERROR: no references/ tree at $SOURCE" >&2; exit 1; }
  [ -d "$SOURCE/modes" ] && [ -f "$SOURCE/modes/standard.md" ] && [ -f "$SOURCE/modes/deep.md" ] \
    || { echo "ERROR: no modes/{standard,deep}.md at $SOURCE" >&2; exit 1; }
  cp "$SOURCE/SKILL.md" "$WORK/SKILL.md"
  cp -R "$SOURCE/references" "$WORK/references"
  cp -R "$SOURCE/modes" "$WORK/modes"
fi

# Generated files must never depend on which path fetched the same upstream ref.
SOURCE="$PROTOCOL_REF"

# --- 2. normalize line endings, derive products -----------------------------

python -I - "$WORK" "$REPO" "$SOURCE" "$([[ $CHECK -eq 1 ]] && echo --check || echo --write)" <<'PY'
import hashlib
import json
import re
import sys
from pathlib import Path

work, repo, source = Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3]
check_mode = '--check' in sys.argv[4:]
raw = (work / 'SKILL.md').read_bytes().replace(b'\r\n', b'\n')
text = raw.decode('utf-8')
match = re.match(r'^---\n.*?\n---\n', text, re.S)
if not match:
    raise SystemExit('ERROR: SKILL.md has no YAML front matter')
front = match.group(0)
body = text[match.end():].strip('\n') + '\n'
fields = {}
for line in front.splitlines()[1:-1]:
    key, _, value = line.partition(':')
    fields[key.strip()] = value.strip()
if fields.get('name') != 'kaleidosec' or not fields.get('description'):
    raise SystemExit('ERROR: unexpected SKILL.md front matter (name/description)')
if '{{' in body or '}}' in body:
    raise SystemExit('ERROR: protocol body contains {{ }}; dsh persona prefix interpolates it strictly')

IDENTITY = (
    'You are the Kaleidosec penetration-testing decision layer; the host agent is the hands.\n'
    'Judge by evidence, prune dead routes, and let the host execute. '
    'This preset adds no execution tools, no orchestration layer, and no private state store;\n'
    'the host keeps its own tools, and section 7 delegation rules still apply.\n\n'
)
addendum_path = repo / 'lib' / 'persona-addendum.md'
if not addendum_path.is_file():
    raise SystemExit('ERROR: bundle-owned file missing: lib/persona-addendum.md')
addendum = addendum_path.read_bytes().replace(b'\r\n', b'\n').decode('utf-8').strip('\n') + '\n'
if '{{' in addendum or '}}' in addendum:
    raise SystemExit('ERROR: persona addendum contains {{ }}; dsh persona prefix interpolates it strictly')
# R-9: server-side persona marker. A short deterministic tag derived from the
# addendum hash, placed at the top of the generated addendum block. The user can
# ask the model to repeat it after a full dsh restart and compare it with
# MANIFEST.addendumMarker, which proves the server-side persona is the new one
# (a browser-only refresh/HMR updates lib/client.js but not this prefix).
addendum_sha256 = hashlib.sha256(addendum.encode('utf-8')).hexdigest()
addendum_marker = 'ksd-' + addendum_sha256[:12]
addendum_block = f'<!-- adapter addendum marker: {addendum_marker} -->\n' + addendum
products = {
    'generated/persona-prefix.md': IDENTITY + body + '\n---\n\n' + addendum_block,
    'skills/kaleidosec/SKILL.md': front + body,
    'skills/kaleidosec/SKILL.md.sha256': hashlib.sha256(body.encode('utf-8')).hexdigest() + '\n',
    # Bundle-owned code/rules are not generated from the protocol; they are
    # copied verbatim so the MANIFEST and --check can audit them like any product.
}
# Under --check the committed MANIFEST is the baseline for bundle-owned files:
# reading their on-disk bytes there would make the expected hash drift with them.
committed = json.loads((repo / 'generated' / 'MANIFEST.json').read_text(encoding='utf-8'))['files'] if check_mode else {}
for rel in ('lib/index.js', 'lib/guard.js', 'lib/rules.json', 'lib/report-format.json', 'lib/client.js', 'lib/write-contract.json', 'lib/persona-addendum.md'):
    path = repo / rel
    if check_mode:
        # The expected product text is not derivable from a hash. Keep the key
        # present (so --check reports 'missing <rel>') and compare actual bytes
        # against the committed hash in the pass below.
        if rel in committed:
            products[rel] = None
    elif path.is_file():
        products[rel] = path.read_bytes().replace(b'\r\n', b'\n').decode('utf-8')
    else:
        raise SystemExit(f'ERROR: bundle-owned file missing: {rel}')

refs = sorted(p for p in (work / 'references').rglob('*') if p.is_file())
modes = sorted(p for p in (work / 'modes').rglob('*') if p.is_file())
if len(refs) < 100:
    raise SystemExit(f'ERROR: references/ tree looks truncated ({len(refs)} files)')
if len(modes) != 2 or {p.name for p in modes} != {'standard.md', 'deep.md'}:
    raise SystemExit(f'ERROR: modes/ must contain exactly standard.md and deep.md ({len(modes)} found)')
for path in refs + modes:
    rel = path.relative_to(work).as_posix()
    products['skills/kaleidosec/' + rel] = path.read_bytes().replace(b'\r\n', b'\n').decode('utf-8')

# Every card the protocol points at (references/ and modes/) must be shipped.
mentioned = set(re.findall(r'(?:references|modes)/([\w./-]+)', body))
for group, needle in (('references', 'references/'), ('modes', 'modes/')):
    for m in re.findall(needle + r'([\w./-]+)', body):
        if m.endswith('.md') and ('skills/kaleidosec/' + needle + m) not in products:
            raise SystemExit(f'ERROR: protocol points at missing {needle}card: {m}')
if len(mentioned) < 12:
    raise SystemExit('ERROR: protocol card mentions look truncated')

# --- cordis.patch.yml: deterministic YAML block scalar -----------------------
# Indentation is fixed by the surrounding YAML; validate first so no line can
# break the scalar or be reinterpreted as a new key.
prefix = products['generated/persona-prefix.md']
for line in prefix.splitlines():
    if '\t' in line:
        raise SystemExit('ERROR: protocol line cannot be safely inlined as YAML')

prefix_block = '\n'.join('                ' + line if line else '' for line in prefix.splitlines())
# The built-in preset-standard plan-mode rules, vendored verbatim from
# dsh-web-app/presets/standard.patch.yml (tool-surface config, not protocol).
plan_section = (repo / 'scripts' / 'plan-mode-section.txt').read_text(encoding='utf-8').rstrip('\n')
plan_section_block = '\n'.join('                    ' + line if line else '' for line in plan_section.splitlines())
desc = '授权渗透测试的判断层：按证据取舍路径、控制节奏、及时止损；执行交给宿主 Agent。'
skill_dir_expr = (
    "process.getBuiltinModule('node:path').join("
    "process.getBuiltinModule('node:path').dirname("
    "process.getBuiltinModule('node:module').createRequire(baseUrl)"
    ".resolve('kaleidosec-dsh/package.json')), 'skills', 'kaleidosec')"
)
patch = f'''# Generated by scripts/sync-protocol.sh from {source}.
# DO NOT EDIT BY HAND — regenerate with scripts/sync-protocol.sh.
#
# One `@deepseek-ai/dsh-agent-preset` declaration. `persona.prefix` is the
# complete Kaleidosec protocol (A-1: deterministic injection, no skill tool call
# needed). `customSkillDirs` is the second carrier, for on-demand references/.
- insert:
    - id: preset-kaleidosec-pentest
      name: '@deepseek-ai/dsh-agent-preset'
      config:
        id: kaleidosec-pentest
        name: 渗透决策模式
        description: {desc}
        order: 90
        plugins:
          - id: persona
            name: '@deepseek-ai/dsh-persona'
            config:
              prefix: |+
{prefix_block}
          - id: agent-instructions
            name: '@deepseek-ai/dsh-agent-instructions'
            config:
              maxBytes: 65536
          - id: time-context
            name: '@deepseek-ai/dsh-time-context'
          - id: tool-bash
            name: '@deepseek-ai/dsh-tool-bash'
            disabled: !!js process.platform === 'win32'
          - id: tool-pwsh
            name: '@deepseek-ai/dsh-tool-pwsh'
            disabled: !!js process.platform !== 'win32'
          - id: tool-fs
            name: '@deepseek-ai/dsh-tool-fs'
            config:
              applyPatch: false
          - id: tool-fs-search
            name: '@deepseek-ai/dsh-tool-fs-search'
            config:
              sampleOverCapGlobResults: false
          - id: tool-jobs
            name: '@deepseek-ai/dsh-tool-jobs'
          - id: tool-schedule
            name: '@deepseek-ai/dsh-tool-schedule'
          - id: skill-filesystem
            name: '@deepseek-ai/dsh-skill-filesystem'
            config:
              customSkillDirs:
                - !!js {skill_dir_expr}
          - id: tool-skill
            name: '@deepseek-ai/dsh-tool-skill'
          - id: command-goal
            name: '@deepseek-ai/dsh-command-goal'
          - id: tool-goal
            name: '@deepseek-ai/dsh-tool-goal'
          - id: planning
            name: cordis:group
            group: true
            isolate:
              planMode: true
            config:
              - id: plan-mode
                name: '@deepseek-ai/dsh-plan-mode'
                config:
                  section: |
{plan_section_block}
          - id: compaction
            name: cordis:group
            group: true
            isolate:
              compaction: true
              toolResultPruner: true
            config:
              - id: compaction-basic
                name: '@deepseek-ai/dsh-compaction-basic'
              - id: command-compact
                name: '@deepseek-ai/dsh-command-compact'
              - id: tool-result-pruner
                name: '@deepseek-ai/dsh-compaction-tool-result-pruner'
                config:
                  thresholdChars: 8192
                  headChars: 4096
                  tailChars: 1024
          - id: delegation
            name: cordis:group
            group: true
            isolate:
              workflowEngine: true
            config:
              - id: tool-subagent-control
                name: '@deepseek-ai/dsh-tool-subagent-control'
                config:
                  interrupt: false
              - id: tool-subagent
                name: '@deepseek-ai/dsh-tool-subagent'
                config:
                  provider: spawn
                  toolName: subagent
                  modelSelection: true
                  modelDiscovery: true
              - id: tool-subagent-fork
                name: '@deepseek-ai/dsh-tool-subagent'
                config:
                  provider: fork
                  toolName: subagent_fork
              - id: workflow-ptc
                name: '@deepseek-ai/dsh-workflow-ptc'
                config:
                  provider: spawn
              - id: tool-workflow
                name: '@deepseek-ai/dsh-tool-workflow'
          - id: tool-ask-user
            name: '@deepseek-ai/dsh-tool-ask-user'
          - id: tool-todo
            name: '@deepseek-ai/dsh-tool-todo'
            config:
              allowParallelInProgress: true
          - id: tool-web
            name: '@deepseek-ai/dsh-tool-web'
            config:
              fetch: true
              searchTimeoutMs: 60000
          - id: present
            name: '@deepseek-ai/dsh-tool-present'
          - id: tool-office
            name: '@deepseek-ai/dsh-tool-office'
          - id: tool-plugin-manager
            name: '@deepseek-ai/dsh-plugin-manager/tools'
            disabled: !!js "!ctx.get('profileContext')"
          - id: tool-plugin-market
            name: '@deepseek-ai/dsh-plugin-market/tools'
            disabled: true
          # Bundle-owned command-level block fallback. Appended last so the
          # standard-parity walker (verify-bundle.mjs) stays index-aligned.
          - id: guard
            name: 'kaleidosec-dsh/guard'
# Bundle client half. dsh.client is discovered by scanning Loader entries whose
# name is the bare package root, so this row is required for the module graph.
- insert:
    - id: kaleidosec-dsh
      name: kaleidosec-dsh
'''
products['cordis.patch.yml'] = patch

# MANIFEST hashes the EXPECTED product text, not necessarily the on-disk copy,
# so --check reports drift on the exact file that changed (including when a
# bundle-owned source is missing).
# manifest of generated products for --check and for reviewers
products['generated/MANIFEST.json'] = json.dumps({
    'source': source,
    'protocolSha256': hashlib.sha256(body.encode('utf-8')).hexdigest(),
    'identitySha256': hashlib.sha256(IDENTITY.encode('utf-8')).hexdigest(),
    'addendumSha256': addendum_sha256,
    'addendumMarker': addendum_marker,
    'referenceFiles': len(refs),
    'modeFiles': len(modes),
    'files': {k: (committed.get(k) if v is None else hashlib.sha256(v.encode('utf-8')).hexdigest())
              for k, v in sorted(products.items()) if k != 'generated/MANIFEST.json'},
}, ensure_ascii=False, indent=2) + '\n'

if check_mode:
    problems = []
    # Bundle-owned files (value None under --check) are audited by the
    # committed-hash pass below, not by the product-text pass.
    expected = sorted(k for k in products if products[k] is not None)
    for rel in expected:
        target = repo / rel
        if not target.is_file():
            problems.append(f'missing {rel}')
        elif target.read_bytes() != products[rel].encode('utf-8'):
            problems.append(f'drift {rel}')
    # Report the exact bundle-owned file too: the MANIFEST is itself a product,
    # so a changed lib/guard.js otherwise surfaces as 'drift MANIFEST.json' first.
    for rel, digest in json.loads(products['generated/MANIFEST.json'])['files'].items():
        target = repo / rel
        if not target.is_file():
            problems.append(f'missing {rel}')
        elif hashlib.sha256(target.read_bytes()).hexdigest() != digest:
            problems.append(f'drift {rel}')
    extra = sorted((repo / 'skills/kaleidosec/references').rglob('*')) + sorted((repo / 'skills/kaleidosec/modes').rglob('*'))
    wanted = {repo / k for k in products}
    for p in extra:
        if p.is_file() and p not in wanted:
            problems.append('extra ' + p.relative_to(repo).as_posix())
    if problems:
        for item in problems: print('ERROR: ' + item)
        raise SystemExit(1)
    print(f'in sync: {len(products)} products, {len(refs)} reference files, {len(modes)} mode files, sha256 {hashlib.sha256(body.encode()).hexdigest()[:12]}, addendum marker {addendum_marker}')
    raise SystemExit(0)

for rel, content in products.items():
    target = repo / rel
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(content.encode('utf-8'))
print(f'synced from {source}: {len(products)} products, {len(refs)} reference files, {len(modes)} mode files')
print('sha256 ' + hashlib.sha256(body.encode('utf-8')).hexdigest())
print('addendum marker ' + addendum_marker)
PY
