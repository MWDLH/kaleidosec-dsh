# kaleidosec-dsh

This is the dsh adapter for [Kaleidosec](https://github.com/MWDLH/kaleidosec); the protocol lives in `MWDLH/kaleidosec`.

It is one npm bundle that registers **one Agent preset** — 「渗透决策模式」 (`kaleidosec-pentest`). The bundle contains no tools, no UI, no database, no JavaScript plugin code. Its only job is to make the Kaleidosec judgment protocol **deterministically enter the context** when you explicitly select the preset.

Development baseline: `@deepseek-ai/dsh` **0.2.2-rc.5**. The `0.1.x` preset API and the `persona.text` field are not supported.

## What it does

```
dsh plugin --profile web add kaleidosec-dsh
  → restart dsh → new session → select 「渗透决策模式」
  → persona.prefix carries the full protocol (no skill tool call required)
  → protocol's `init` instruction drives <cwd>/.kaleidosec/state.json
  → references/ and modes/ cards are read on demand from the bundle's skill directory
```

| Layer | Mechanism | Role |
|---|---|---|
| `persona.prefix` | built at sync time from `generated/persona-prefix.md` | **The only entry into judgment mode.** A-1: deterministic injection, verified text-in/context-out |
| `skills/kaleidosec/` | `customSkillDirs` via `@deepseek-ai/dsh-skill-filesystem` | Second carrier: the complete `references/` tree plus `modes/standard.md` and `modes/deep.md` (protocol §7 and §9 both point at them), for on-demand cards |
| `<cwd>/.kaleidosec/` | protocol's `init` instruction | State and findings, same structure as the Claude Code version; dsh has no SessionStart hook, so state presence is not guaranteed |

The preset inherits the `standard` tool rows **field-for-field** (shell / fs / web / goal / todo / planning / compaction / delegation / skills), with exactly two designed differences: `persona.prefix` (the protocol) and `skill-filesystem.customSkillDirs` (our own skill root). The built-in plan-mode rules are therefore present too. `scripts/verify-bundle.mjs` enforces this parity against the installed dsh's `standard.patch.yml`. It does **not** set `selectedDefault`: ordinary coding sessions get zero injection. It does not create a sqlite storage domain — our state lives in `<cwd>/.kaleidosec/`, which is separate in location, namespace, and writer from `@howmp/dsh-pentest`'s `~/.dsh/storages/pentest-sessions.db` (`u_pentest_*`).

## Install

```bash
# local tarball (offline / first-version testing)
npm pack
dsh plugin --profile web add ./kaleidosec-dsh-0.1.0.tgz

# or from a published package/tarball URL
dsh plugin --profile web add <tarball-url-or-package>
```

Then **restart the dsh web app**, open a **new session**, and choose 「渗透决策模式」 in the Agent preset dropdown. Selection is per session; nothing is injected into other sessions.

### Coexistence

If other pentest presets (for example `@howmp/dsh-pentest`) are still mounted, **do not enable them in the same session**. Their `pentest:protocol` system-prompt section can interfere with this preset's persona. This bundle does not modify, disable, or uninstall them — that decision is yours.

## Single source of truth

```
MWDLH/kaleidosec@v2.3.0 (fixed upstream identity)
  local copy: E:/projects/kaleidosec/SKILL.md + references/ + modes/
  remote:     --remote fallback (experimental, see Limitations)
  ↓ scripts/sync-protocol.sh
generated/persona-prefix.md       minimal identity + protocol body (committed)
skills/kaleidosec/SKILL.md        same body, with front matter (committed)
skills/kaleidosec/SKILL.md.sha256
skills/kaleidosec/references/     entire tree, verbatim (committed)
skills/kaleidosec/modes/          standard.md + deep.md, verbatim (committed)
cordis.patch.yml                  preset row with persona.prefix inlined
generated/MANIFEST.json           sha256 of every generated product (committed)
```

`generated/` and `skills/kaleidosec/` are **committed build artifacts for review**, not hand-editable sources. Never rewrite, translate, or abbreviate the protocol — that would create a second brain. Generated files carry only the fixed upstream ref, never the local path used to fetch it, so local and remote syncs produce identical text.

```bash
bash scripts/sync-protocol.sh                     # local source (default, KALEIDOSEC_SOURCE override)
bash scripts/sync-protocol.sh --source /path     # explicit local main-project root
KALEIDOSEC_TAG=v2.4.0 bash scripts/sync-protocol.sh --remote   # experimental GitHub fallback
bash scripts/sync-protocol.sh --check            # fail on drift, write nothing
node scripts/verify-bundle.mjs                   # offline structural + hash checks
node scripts/verify-bundle.mjs --dump-config <path>   # also verify a composed config tree
```

`scripts/verify-bundle.mjs` is a **local dev tool**: it finds the global dsh install with `npm root -g`; set `DSH_HOME_PACKAGES` if yours is elsewhere. It fails loudly with a setup hint instead of silently passing. `scripts/plan-mode-section.txt` is the built-in `standard.patch.yml` plan-mode rules, vendored verbatim as a tool-surface config so regenerating the patch cannot lose them.

### Limitations of `--remote` (experimental, not a passing check)

**Local source is the supported sync path.** `--remote` downloads ~140 files serially with a 30s per-file timeout, no concurrency and no incremental cache; two full runs on this machine timed out (single raw / tree API probes succeeded). It is kept only as a fallback for machines without the local main project and is **not part of the offline verification pass line**. To target another upstream version, set `KALEIDOSEC_TAG` (the local path must be the same tag's checkout).

When the main project releases a new protocol version, update `KALEIDOSEC_TAG` / the local checkout, run `sync-protocol.sh` and commit the resulting artifacts. The two repositories have independent version numbers.

## Offline verification performed (updated 2026-12-10 after fixlist)

- `dsh --profile web --dump-config --patch ./cordis.patch.yml`: the `kaleidosec-pentest` row appears with §0 and §9 intact; parsed with dsh's own YAML dialect, `persona.prefix` is **byte-identical** to `generated/persona-prefix.md` (10256 chars, no truncation or folding loss).
- `npm pack` + install into an isolated temp profile: the `customSkillDirs` `!!js` expression resolves to `<profile>/node_modules/kaleidosec-dsh/skills/kaleidosec`; `references/failure-recovery.md`, `state-and-findings.md`, and domain `router.md` files are present and readable. The two `modes/` cards are part of the same tree.
- `node scripts/verify-bundle.mjs --dump-config <composed tree>`: **32/32 PASS** — no new tool rows, only the two designed field differences from built-in standard, no `selectedDefault`, no storage/UI rows, no `instructionFileCandidates`, all 11 `references/` cards and both `modes/` cards shipped, 139 reference files, no personal paths in generated products, manifest hashes.
- `bash scripts/sync-protocol.sh --check`: `in sync: 146 products, 139 reference files, 2 mode files, sha256 40807d0c37a6`. The warning about `[safe-delete][SAFE_DELETE_INVALID_PATH]` observed on another machine's environment came from that environment's temp-directory deletion policy, not from this script; three consecutive local runs here printed only the `in sync:` line with exit 0.
- Nothing was installed into `~/.dsh/profiles/web`; that profile was not modified.

**Still requires a human web-GUI test before release**: the headless profile has no `agent-preset-registry`, so "select the preset in the dropdown → protocol is in context" cannot be covered by headless runs. See the acceptance checklist in `E:/projects/kaleidosec-dsh-design-2026-12-08.md` §8 (cases 2, 3, 4, 5, 7, 8). Case 8 (ask the model to read `references/failure-recovery.md` and `references/state-and-findings.md`) verifies the on-demand half that the prefix tests do not cover.

## What this version deliberately does not have

`preset/`, `preset-root.js`, JS plugin code, `web/`, `client/`, `storage-*`, any `.db`, sqlite / docker / scanner dependencies, subagent orchestration for pentesting, keyword or directory heuristics, and `selectedDefault`.

## License

MIT — same as the main project.
