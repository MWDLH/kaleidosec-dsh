# Kaleidosec-dsh

[简体中文](README.md) | English

> **Every angle, a different path.**
> *As the view shifts, the security landscape unfolds.*

Kaleidosec-dsh is a **penetration-testing decision mode** for [dsh](https://github.com/deepseek-ai/deepseek-harness) agents. It ships no scanner, orchestrates no tools, and generates no payloads. What it injects is a decision protocol: how to assess a target, how to rank paths, how to ground each step in evidence, and when to stop. Execution always stays with the host agent.

The name comes from the kaleidoscope: change the identity, the entry point, or the angle, and the same target shows a different attack surface.

This repository is the dsh adaptation of [Kaleidosec](https://github.com/MWDLH/kaleidosec): the protocol body comes from the main project; this package only installs it into dsh. Built for `@deepseek-ai/dsh` 0.2.2-rc.5.

Distributed as a dsh npm bundle: one agent preset row, the full protocol inlined into `persona.prefix`, and a tree of reference cards read on demand. **Selecting the preset enters the mode**; without it, zero injection. No global default, no change to the host tool surface.

---

## Design choices for dsh

| Choice | Implementation | Effect |
|---|---|---|
| Entry | Explicitly select 「渗透决策模式」 from the preset dropdown; no keyword or directory heuristics | Deterministic entry: no accidental entry into ordinary sessions, no missed entry into engagements |
| Protocol placement | Build step concatenates the protocol body into `persona.prefix` | In context as soon as the preset is selected — **does not rely on the model choosing to open a skill file** |
| Tool surface | Inherits the `standard` tool rows unchanged; no new pentest tools, no execution orchestration | Changes the working method, not the host's execution engine |
| State | Reads/writes `<cwd>/.kaleidosec/state.json` + `findings/`, same structure as the Claude Code version | One working directory resumes across hosts; **no private dsh database** |
| Ordinary sessions | No `selectedDefault`, no injection, no workspace writes | Plain coding sessions are completely unaffected |

The protocol body is generated from the main project by `scripts/sync-protocol.sh` with sha256 verification; hand edits are forbidden. Reference cards ship with the bundle and are read on demand when their signal appears.

## How it runs

Every advance follows the same five steps; the target and stage change, the steps do not:

```text
observe  the result of an action is not what you expected
judge    either the route is closed, or the method, identity, environment or prerequisite is wrong
act      change one variable only (method, parameter, identity, entry, timing) and try again
result   the result follows the variable → that variable is the key; it does not → the route is
         likely closed
decide   keep changing variables; when the list is empty, stop and write down what would justify coming
         back (an account, a permission), then move to the next path
```

When one round ends, the new result becomes the next round's observation, and the five steps run again. Port scans, version checks, and telling a WAF block from a real 404 change the scene, not the structure. Each step writes to `state.json`, and an interrupted session resumes from that file.

## Three core mechanisms

**Evidence discipline — what to believe**
Fingerprints, version strings, scanner alerts and errors are things you saw, not findings. Only a reproduced result counts. Every action binds to confirmed facts, never to "the tool happens to be available".

**Trade-off and stopping — where, how deep, when to stop**
Start with the cheapest baseline: exposed surface, default credentials, unauthenticated endpoints, verbose errors. Escalate only on four signals: a new identity, a new trust boundary, self-contradicting evidence, or a goal that needs a cross-domain chain. Before stopping, list the variables still unchanged; stop when that list is empty, and a parked path keeps its reactivation condition.

**Finding contract — what may be delivered**
Each finding carries executable reproduction: a real command, its expected output, the precondition, plus the three false-positive checks (environment, tool artifact, own side effects). Anything without them goes to "unverified" and never enters the report.

| Common problem | Mechanism |
|---|---|
| Swapping tools on failure without diagnosing | 8-way failure classification; one variable per attempt |
| Treating scanner output as a finding | Evidence classes: fact / inference / hypothesis / unknown / rejected |
| Unverified guesses in the report | Finding contract: executable reproduction + false-positive checks |
| Restarting reconnaissance after a domain change | Module call stack + parent-path return |
| Drilling one path forever | Four path states; parking requires a reactivation condition |

## Safety boundary

High-impact actions require per-event human confirmation. Pre-authorization cannot override it, and "approved earlier" is not approval now:

- **Persistence**: scheduled tasks, services, startup items, backdoors, account creation
- **Trust or privilege change**: domain admin, ACLs, certificate templates, IAM, token issuance
- **Production or control-plane mutation**: business config, WAF/EDR, security groups, routes, DNS
- **Irreversible or business-interrupting**: data deletion, bulk exfiltration, DoS validation, production DB writes
- **Other durable change**: files left on a target, mass data writes, self-propagation; bounded, attributed, reverted test writes stay L1/L2

When no human is available, the branch is parked as "pending confirmation" — never silently downgraded or self-approved.

## Coverage

The protocol ships router cards for **14 domains (8 attack surfaces + 6 cross-cutting capabilities)**. Read one when its signal appears; never traverse the directory; if a card cannot be read, continue with the model's own knowledge.

| Surface | Coverage |
|---|---|
| **Web/API** | SQLi, XSS, CSRF, SSRF, SSTI, deserialization, JWT, OAuth, GraphQL, race conditions, file upload, command injection |
| **Mobile** | Android components, iOS Keychain/ATS, WebView, deep links, certificate pinning bypass, backend APIs |
| **Internal/AD** | Kerberos attacks, ACL abuse, AD CS, lateral movement, credential extraction, LOLBins, domain trust hopping |
| **Cloud/Containers** | AWS/Azure/GCP IAM escalation, metadata service, K8s RBAC, container escape, serverless, storage exposure |
| **AI security** | Prompt injection, tool-calling abuse, RAG poisoning, file/URL handling, model supply chain |
| **Supply chain** | CI/CD pipeline attacks, OIDC abuse, dependency confusion, runner hijacking, IaC analysis, artifact registries |
| **Mini-programs** | wx.login trust chain, cloud-function authorization, WebView, payment logic, platform identity |
| **Infrastructure** | Redis/MongoDB/ES exposure, VPN, default credentials, thick clients, network appliances |

| Capability | Coverage |
|---|---|
| **Code audit** | Entry-to-sink data-flow audit; per-language "safe by default vs unsafe by default" differences |
| **Reverse engineering** | Native binaries, Java/.NET decompilation, Frida hooks, custom protocols and state machines |
| **PoC development** | Bounded validation scripts, failure diagnosis, per-class templates and tool selection |
| **Identity & network** | Credential types, tunneling and pivoting patterns, network-position modeling, credential prioritization |
| **Defense evasion** | AMSI/AppLocker/LSA Protection diagnosis, EDR behavior understanding, controlled adaptation |
| **Business logic** | State-machine abuse, workflow bypass, semantic violations, incentive abuse, cross-platform analysis |

## Install

```bash
dsh plugin --profile web add https://github.com/MWDLH/kaleidosec-dsh/releases/download/v0.1.0/kaleidosec-dsh-0.1.0.tgz
```

Restart dsh, open a new session, and choose 「渗透决策模式」 from the preset dropdown above the input box.

![Preset dropdown](images/preset.png)

To confirm the protocol is in context, send this — no file reads, no tools:

```text
不要读文件、不要调用任何工具，严格按下面三行回答，不要解释、不要追问、不要加别的文字：
预设：<名字>
协议：<上下文里协议正文的标题>
硬边界：<§0 五条的简称，用 / 分隔>
```

The answer should be three lines, with no file reads or tool calls.

![Three-line verification answer](images/protocol-in-context.png)

**Coexistence note**: if `@howmp/dsh-pentest` or another pentest preset is still mounted, do not enable both — its `pentest:protocol` system-prompt section may collide with this preset's persona. Whether to uninstall it is the user's decision; this bundle does not modify other plugins.

## State and cross-host resume

Facts, paths and findings are written to `<cwd>/.kaleidosec/state.json`, with finding files under `findings/` in the same directory. dsh has no SessionStart hook: the state file is triggered by the protocol's own `init` instruction and is not guaranteed to exist in every session.

The structure matches the Claude Code version, so one working directory resumes across both hosts. This adapter creates no SQLite state store of its own and does not touch the host-global `pentest-sessions.db`.

## Repository

```text
kaleidosec-dsh/
|-- cordis.patch.yml          ← single load layer: one preset row, protocol inlined in persona.prefix
|-- generated/                ← build products: identity + protocol body, per-file sha256 manifest
|-- skills/kaleidosec/        ← second carrier: same protocol + 139 reference cards + 2 depth cards
|-- scripts/
|   |-- sync-protocol.sh      ← sync protocol from main project, hash check; --check verifies only
|   |-- verify-bundle.mjs     ← offline structure checks (no install, no network, no ~/.dsh writes)
|   `-- plan-mode-section.txt ← plan-mode text aligned with the built-in standard preset
|-- images/                   ← preset dropdown and three-line verification screenshots
`-- LICENSE                   ← MIT, same as the main project
```

`generated/` and `skills/kaleidosec/` are build products; do not hand-edit. Upgrading means syncing the main protocol and regenerating.

## Limitations

- Targets `@deepseek-ai/dsh` 0.2.2-rc.5 only; the 0.1.x preset registration mechanism differs and is unsupported.
- `--remote` sync is experimental: it downloads ~140 files serially and has timed out on the development machine. The supported path is a local main-project source; `--check` verifies committed artifacts without network access.
- Install and verification steps are CLI / web UI operations. Whether the protocol actually entered context is determined by the three-line check, not by a successful install command.

## Authorization and disclaimer

Intended only for security testing, red-team exercises and assessments for which you hold explicit authorization. You must confirm authorization for every target and accept full responsibility. Do not retain unredacted client data, credentials or evidence in reports or commits.

Model output is not fully trustworthy; it can misjudge or misoperate. Any high-impact or sensitive action should be reviewed by a human, who bears the risk. The protocol changes how work is done; it is not a security guarantee.

## License

[MIT](LICENSE)
