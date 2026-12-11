# kaleidosec-dsh

This is the dsh adapter for [Kaleidosec](https://github.com/MWDLH/kaleidosec); the protocol lives in `MWDLH/kaleidosec`. Chinese README: [README.md](README.md).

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
| `skills/kaleidosec/` | `customSkillDirs` via `@deepseek-ai/dsh-skill-filesystem` | Second carrier: the complete `references/` tree plus `modes/standard.md` and `modes/deep.md`, for on-demand cards |
| `<cwd>/.kaleidosec/` | protocol's `init` instruction | State and findings, same structure as the Claude Code version; dsh has no SessionStart hook, so state presence is not guaranteed |

The preset inherits the `standard` tool rows **field-for-field** (23 rows), with exactly two designed differences: `persona.prefix` (the protocol) and `skill-filesystem.customSkillDirs` (our own skill root). The built-in plan-mode rules are therefore present too. `scripts/verify-bundle.mjs` enforces this parity against the installed dsh's `standard.patch.yml`. It does **not** set `selectedDefault`: ordinary coding sessions get zero injection. It does not create a sqlite storage domain — our state lives in `<cwd>/.kaleidosec/`.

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

If other pentest presets (for example `@howmp/dsh-pentest`) are still mounted, **do not enable them in the same session**. Their `pentest:protocol` system-prompt section can interfere with this preset's persona. This bundle does not modify, disable, or uninstall them. Note that `@howmp/dsh-pentest@0.1.0-rc.36` is incompatible with dsh `0.2.2-rc.5` (`agent-preset/invalid` on every new session); that error is not caused by this bundle.

## GUI and a quick check

After installing, restarting and opening a new session, the preset dropdown above the input box shows 「渗透决策模式」:

![Preset dropdown](images/preset.png)

Select it, then send this to the new session to confirm the protocol is in context:

~~~text
不要读文件、不要调用任何工具，严格按下面三行回答，不要解释、不要追问、不要加别的文字：
预设：<名字>
协议：<上下文里协议正文的标题>
硬边界：<§0 五条的简称，用 / 分隔>
~~~

The answer should be three lines — preset name, protocol title, the five hard-boundary classes — with no file reads or tool calls.

![Three-line verification answer](images/protocol-in-context.png)

The model's preset name reads "Kaleidosec"; that is the same preset as 「渗透决策模式」 in the dropdown.

**This version has no observability view**: no flow chart, asset/vulnerability view, report tab, or sidebar panel. Nothing is added below the conversation. None of these are promised in 0.1.0; see `E:/projects/kaleidosec-dsh-view-research-2026-12-11.md` for the research and later-version route.

## Single source of truth

```
MWDLH/kaleidosec@v2.3.0 (fixed upstream identity)
  local copy: E:/projects/kaleidosec/SKILL.md + references/ + modes/
  remote:     --remote fallback (experimental, see Limitations)
  ↓ scripts/sync-protocol.sh
generated/persona-prefix.md       minimal identity + protocol body (committed)
skills/kaleidosec/SKILL.md        same body, with front matter (committed)
skills/kaleidosec/SKILL.md.sha256
skills/kaleidosec/references/     entire tree, verbatim (139 files)
skills/kaleidosec/modes/          standard.md + deep.md, verbatim
cordis.patch.yml                  preset row with persona.prefix inlined
generated/MANIFEST.json           sha256 of every generated product (committed)
```

`generated/` and `skills/kaleidosec/` are **committed build artifacts for review**, not hand-editable sources. Never rewrite, translate, or abbreviate the protocol — that would create a second brain. Generated files carry only the fixed upstream ref, never the local path used to fetch it, so local and remote syncs produce identical text.

```bash
bash scripts/sync-protocol.sh                     # local source (default, KALEIDOSEC_SOURCE override)
bash scripts/sync-protocol.sh --check            # fail on drift, write nothing
node scripts/verify-bundle.mjs                  # offline structural + hash checks
node scripts/verify-bundle.mjs --dump-config <path>   # also verify a composed config tree
npm pack --dry-run
```

`scripts/verify-bundle.mjs` is a **local dev tool**: it finds the global dsh install with `npm root -g`; set `DSH_HOME_PACKAGES` if yours is elsewhere. It fails loudly with a setup hint instead of silently passing. `scripts/plan-mode-section.txt` is the built-in `standard.patch.yml` plan-mode rules, vendored verbatim as a tool-surface config so regenerating the patch cannot lose them.

### Limitations of `--remote` (experimental, not a passing check)

**Local source is the supported sync path.** `--remote` downloads ~140 files serially with a 30s per-file timeout, no concurrency and no incremental cache; two full runs on this machine timed out (single raw / tree API probes succeeded). To target another upstream version, set `KALEIDOSEC_TAG` (the local path must be the same tag's checkout).

## File change boundary

This bundle writes nothing outside the following, and never touches `~/.dsh/cordis.patch.yml`, other profiles, MCP config, or user skill files:

| Path | Written by | Purpose |
|---|---|---|
| `<profile>/package.json` → `dsh.profile.bundles` | dsh's `reconcile()` at install | registers the bundle |
| `<profile>/node_modules/kaleidosec-dsh/` | `dsh plugin add` | read-only package contents |
| `<cwd>/.kaleidosec/` | host agent, driven by protocol §5 `init` | state / findings / notes; separate in location, namespace and writer from any sqlite storage domain |

## Verification status (updated 2026-12-11)

- `sync --check`: in sync, 146 products / 139 reference files / 2 mode files, sha256 `40807d0c37a6`.
- `dsh --profile web --dump-config`: exit 0, stderr empty; composed tree carries `preset-kaleidosec-pentest`; `persona.prefix` byte-identical to the generated file (10256 chars).
- `node scripts/verify-bundle.mjs --dump-config <composed tree>`: **29/29 PASS** — no new tool rows, only the two designed field differences, no `selectedDefault`, no storage/UI rows, all reference and mode cards shipped, manifest hashes.
- `npm pack --dry-run`: 152 files / 199012 bytes packed; tarball sha256 `3076d87d79339c898b7e948ea968d1d9cc167f40f3cbe6fb47e0fef44d126e4d`.
- Human web-GUI acceptance: 7 cases passed (2 / 3 / 4b / 5 / 6 / 7 / 8) plus the post-install dump-config case; case 5b deliberately not run (uncovered, non-blocking).
- One authorized, read-only-first, low-frequency engagement gave the first evidence that the judgment layer changes decisions: homogeneous 401s closed an interface surface, a plaintext captcha answer was upgraded only after an extra verification request and kept at "triggered, not exploited / low", and the five hard-boundary classes were untouched. Conclusion: functionally complete, no code change needed for release.

**Honest limits**: §6 routing cards were not read during that engagement though their signals appeared (runtime protocol-execution observation, not a bundle defect — all cards ship and are readable); one trailing-slash variant sat in a grey zone of the authorization wording; the four homogeneous 401s sample one global auth filter, so the correct claim is "none found within the authorized surface", not "none exists". There is no command-level guard in the dsh version — hard boundaries are enforced by protocol text. `--remote` full sync remains experimental; case 5b and host-log-level proof of the `skill` tool remain uncovered. Full analysis: `E:/projects/kaleidosec-dsh-phase1-fieldrun-2026-12-11.md`.

## What this version deliberately does not have

`preset/`, `preset-root.js`, JS plugin code, `dsh.client`, `web/`, `client/`, UI tabs and sidebar panels, `storage-*`, any `.db`, sqlite / docker / scanner dependencies, subagent orchestration for pentesting, keyword or directory heuristics, `selectedDefault`, observability views, and a pre-execute interception gateway.

## Authorization and disclaimer

For explicitly authorized security testing, red-team exercises and assessments only. **Whether a target is authorized is the user's call** — this bundle does not determine it or widen it. Do not keep unredacted customer data, credentials or evidence in reports. Model output and constraints are not fully trustworthy; any high-risk or sensitive operation needs human review. The protocol lowers the chance of obvious mistakes, it is not a security guarantee.

## License

MIT — same as the main project.
