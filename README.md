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
  → references/ cards are read on demand from the bundle's skill directory
```

| Layer | Mechanism | Role |
|---|---|---|
| `persona.prefix` | built at sync time from `generated/persona-prefix.md` | **The only entry into judgment mode.** A-1: deterministic injection, verified text-in/context-out |
| `skills/kaleidosec/` | `customSkillDirs` via `@deepseek-ai/dsh-skill-filesystem` | Second carrier: the complete `references/` tree for on-demand cards |
| `<cwd>/.kaleidosec/` | protocol's `init` instruction | State and findings, same structure as the Claude Code version; dsh has no SessionStart hook, so state presence is not guaranteed |

The preset inherits the `standard` tool rows unchanged (shell / fs / web / goal / todo / planning / compaction / delegation / skills). It does **not** set `selectedDefault`: ordinary coding sessions get zero injection. It does not create a sqlite storage domain — our state lives in `<cwd>/.kaleidosec/`, which is separate in location, namespace, and writer from `@howmp/dsh-pentest`'s `~/.dsh/storages/pentest-sessions.db` (`u_pentest_*`).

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
E:/projects/kaleidosec/SKILL.md   ← the only protocol source (also GitHub fallback)
  ↓ scripts/sync-protocol.sh
generated/persona-prefix.md       minimal identity + protocol body (committed)
skills/kaleidosec/SKILL.md        same body, with front matter (committed)
skills/kaleidosec/SKILL.md.sha256
skills/kaleidosec/references/     entire tree, verbatim (committed)
cordis.patch.yml                  preset row with persona.prefix inlined
generated/MANIFEST.json           sha256 of every generated product (committed)
```

`generated/` and `skills/kaleidosec/` are **committed build artifacts for review**, not hand-editable sources. Never rewrite, translate, or abbreviate the protocol — that would create a second brain.

```bash
bash scripts/sync-protocol.sh                     # local source (default, KALEIDOSEC_SOURCE override)
bash scripts/sync-protocol.sh --source /path     # explicit local main-project root
bash scripts/sync-protocol.sh --remote           # GitHub v2.3.0 tag fallback (curl required)
bash scripts/sync-protocol.sh --check            # fail on drift, write nothing
node scripts/verify-bundle.mjs                   # offline structural + hash checks
node scripts/verify-bundle.mjs --dump-config <path>   # also verify a composed config tree
```

When the main project releases a new protocol version, run `sync-protocol.sh` and commit the resulting artifacts. The two repositories have independent version numbers.

## Offline verification performed (2026-12-09)

- `dsh --profile web --dump-config --patch ./cordis.patch.yml`: the `kaleidosec-pentest` row appears with §0 and §9 intact; parsed with dsh's own YAML dialect, `persona.prefix` is **byte-identical** to `generated/persona-prefix.md` (10185 chars, no truncation or folding loss).
- `npm pack` + install into an isolated temp profile: the `customSkillDirs` `!!js` expression resolves to `<profile>/node_modules/kaleidosec-dsh/skills/kaleidosec`; `references/failure-recovery.md`, `state-and-findings.md`, and domain `router.md` files are present and readable.
- `node scripts/verify-bundle.mjs --dump-config <composed tree>`: 27/27 checks pass (no new tool rows, no `selectedDefault`, no storage/UI rows, no `instructionFileCandidates`, all 11 protocol reference cards shipped, 139 reference files, manifest hashes).
- Nothing was installed into `~/.dsh/profiles/web`; that profile was not modified.

**Still requires a human web-GUI test before release**: the headless profile has no `agent-preset-registry`, so "select the preset in the dropdown → protocol is in context" cannot be covered by headless runs. See the acceptance checklist in `E:/projects/kaleidosec-dsh-design-2026-12-08.md` §8 (cases 2, 3, 4, 5, 7, 8). Case 8 (ask the model to read `references/failure-recovery.md` and `references/state-and-findings.md`) verifies the on-demand half that the prefix tests do not cover.

## What this version deliberately does not have

`preset/`, `preset-root.js`, JS plugin code, `web/`, `client/`, `storage-*`, any `.db`, sqlite / docker / scanner dependencies, subagent orchestration for pentesting, keyword or directory heuristics, and `selectedDefault`.

## License

MIT — same as the main project.
