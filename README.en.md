# Kaleidosec-dsh

[简体中文](README.md) | English

> **Every angle, a different path.**
> *Change the angle, and the attack surface looks different.*

A **penetration-testing decision mode** for dsh agents: no scanner, no tool orchestration and no payload library. It injects a judgment protocol — how to rank paths by evidence, when to stop, and when to ask the user — plus session-scoped read-only views and a deterministic safety gate.

- **It judges**: evidence discipline, four path states, stop/restart conditions and a finding contract; 14 scenario reference cards read on signal.
- **It collaborates**: each session is its own task; on observable conditions such as a rate limit, a missing account, a costly batch or a stalled mainline, it uses dsh's question tool to offer you options instead of idling or running on blindly.
- **It stays visible**: read-only reasoning-path, asset and finding views, request-message and curl tabs, automatic refresh on file changes, and fixed finding-detail chapters.
- **It guards**: five high-impact classes require per-event human confirmation; 9 destructive command rules are deterministically blocked before execution.

---

## What it is / what it is not

| What it is | What it is not |
|---|---|
| A judgment protocol written into dsh's system prompt at build time, plus a dsh runtime supplement, selected via 「渗透决策模式」. Selecting it puts the protocol in context immediately, **without relying on the model to open a skill file**, and **the protocol body is never rewritten**. | Not a scanner, not a payload library, not an automatic attack orchestrator. |
| Execution still belongs to the host agent's tools; the decision layer only ranks paths, decides when to stop and keeps records. | No new tools, no change to the `standard` tool surface, no default preset. |
| Session files live in this session's `.kaleidosec/tasks/<session_id>/` directory. | No global store, no cross-session writes, no automatic deletion or rewriting of old tasks. |
| The safety gate is a deterministic backstop; the views are deterministic read-only derivations. | It does not replace authorization or human review; the simplified `state.json` does not verify scope. |

## Core capabilities

### 1. Penetration decision mode: judging by evidence

Selecting the dsh preset 「渗透决策模式」 puts the full Kaleidosec protocol into context through `persona.prefix` (dsh's fixed system prompt for the preset). Without selecting the preset, nothing is injected. The protocol body comes from the main [Kaleidosec](https://github.com/MWDLH/kaleidosec) project, synced and hash-checked at build time; the adapter only appends its dsh runtime supplement and never edits the protocol body.

**The loop** — every action is a controlled experiment:

| Step | What happens |
|---|---|
| Observe | The result differs from expectation |
| Judge | Is the path closed, or is the method / identity / environment / prerequisite wrong |
| Act | Change one variable and keep everything else fixed |
| Result | Did the result follow the variable |
| Decide | More variables? Keep going. None left? Stop and record a reactivation condition for the parked path |

Every step is written to `state.json`, so an interrupted session can resume from the file.

**Three rules** run through every step:

- **Evidence discipline**: fingerprints, version numbers, scanner alerts and errors are things you observed, not conclusions; only a reproduced result counts, and every action binds to confirmed facts.
- **Trade-off and stopping**: start with the cheapest baseline (exposed surface, default credentials, unauthenticated endpoints, verbose errors), and escalate only on four signals — a new identity, a new trust boundary, self-contradicting evidence, or a goal that needs a cross-domain chain. Before stopping, list the variables still changeable; a parked path keeps its reactivation condition.
- **Finding contract**: every finding carries executable reproduction (a real command, expected output, precondition) and three false-positive checks (environment, tool artefact, own side effects). Anything that cannot produce them goes to "unverified", never into the report.

Paths have four states: active / deep dive / parked / closed. On failure, classify the layer first — execution / environment / access / reachability / method / prerequisite / hypothesis / route value — and retry before changing the approach; when switching domains, carry the existing identity and evidence and return results to the parent path. These strategy details live in the reference cards shipped with the package and are read on demand.

### 2. Sessions are tasks

- dsh gives every session a session ID (`DSH_SESSION_ID`). `state.json`, `findings/`, `notes/`, `raw/` and `report.md` for this session are written under its own `.kaleidosec/tasks/<session_id>/` directory.
- **A new session is a new task**: it may read historical tasks for context, but its output goes to its own directory and never edits an old task. **The same session** (including reopening a historical session) continues its own task.
- Legacy root `.kaleidosec/` and `.kaleidosec/engagements/` tasks stay read-only on disk; they are not listed in the view, moved or rewritten.
- The top of the view shows `本会话任务：<task name>` and a refresh button. When files change, the view follows automatically — if the automatic update channel is unavailable, it refreshes at most about once every 10 seconds while visible, and you can always press refresh.

### 3. Trigger-based contact: ask when it matters, otherwise stay quiet

- During normal progress it stays quiet: no step-by-step status spam and no unnecessary questions.
- It calls dsh's question tool (`ask_user_question`, which shows options for you to choose) and waits for an answer only on observable conditions: it needs an account, key, approval or scope clarification; the mainline or scope changes; the environment or network degrades visibly; you ask about progress; a future time window (429 / rate limit / lockout) blocks it; a costly or risky batch is planned (for example a login/lockout endpoint); or the mainline has converged or stalled for several steps.
- It does not wait out a rate-limit or lockout window by sleeping, repeatedly checking the clock or sending filler probes. If you choose to wait, it resumes through a scheduled reminder and, as its first step, re-reads `state.json` and the clues already saved under `raw/` before deciding what to do next.
- **Priority when instructions conflict**: your choice > the protocol's hard boundaries and stopping rules > this adapter supplement > any plan, option description or scheduled reminder written by the model itself. Text the model wrote itself cannot add new limits such as "try at most N candidates, stop on failure", and cannot be used as a reason to stop.
- Honest wrap-up: a mainline that was not actually verified is recorded as 「未验证（原因）」 / `pending confirmation`; "not tested" must not be written as "not found / completed".

> Note: these are prompt conventions in the adapter supplement; the model can still miss or deviate from them. Only the safety gate and the view normalisation are deterministic.

### 4. Safety gate: human confirmation + command-level interception

High-impact actions require per-event human confirmation. Pre-authorization cannot override it, and "approved earlier" is not approval now:

- **Persistence**: scheduled tasks, services, startup items, backdoors, account creation
- **Trust or privilege change**: domain admin, ACLs, certificate templates, IAM, token issuance
- **Production or control-plane mutation**: business config, WAF/EDR, security groups, routes, DNS
- **Irreversible or business-interrupting**: data deletion, bulk exfiltration, DoS validation, production database writes
- **Other durable change**: files left on a target, mass data writes, self-propagation; bounded, attributed and reverted test writes stay L1/L2

When confirmation is unavailable, the branch is parked as "pending confirmation" — never silently downgraded or self-approved.

Beyond protocol judgment, a deterministic backstop rejects destructive commands with stable text signatures in `bash` / `pwsh` / `web_fetch` before execution, and records each hit in the local audit file `~/.dsh/kaleidosec-dsh/guard-history.jsonl` (bounded recent window with rollover). It only exists in sessions using the preset; ordinary sessions are unaffected.

| Category | Examples |
|---|---|
| Data and disk destruction | DROP / TRUNCATE / FLUSHALL, formatting or wiping `/dev` |
| System and process damage | shutdown/reboot, deleting system paths, process-wide kill |
| Boundary teardown | clearing firewall/route rules (iptables/nft flush) |
| Reverse shells and resource exhaustion | reverse-shell command strings, fork bombs, unlimited resource limits |
| Bulk deletion / clearing | bulk DELETE / clear patterns (`/*`, `/_all`, `/_delete_by_query`) |

It only stops obvious missteps; it does not replace the five human-confirmed classes above, and it does not decide whether an action is authorized.

### 5. Read-only session views

Selecting the preset adds four read-only tabs: Reasoning path / Assets / Findings / Report. They only read this session's task directory, create no ledger and write no files; they refresh automatically when files change.

- **Reasoning path**: decisions in record order, filterable by state (active / deep dive / parked / closed, with a legend); collapsed to one line by default, click to expand rationale, reactivation condition, homogeneity note, confirmed facts and request count.
- **Assets**: derived from this session's records and findings, deduplicated by host. Type chips act as filters (All / Domain / IP / IP:port / CIDR / Path / Hash, etc.), with search and page sizes 10 / 20 / 50 / 100. Same-host port variants fold into parent/child rows (a chevron on the parent, indented children with a connector rail); click an asset name to expand type, related findings, facts and paths; the copy button beside the name copies it.
- **Findings**: only conclusions that meet the discovery threshold. Fixed columns show finding / evidence strength / grade; the 4-dot evidence strength is verification depth, not a severity ladder; the grade column merges the automatic rating with the human pre-screen — **the automatic rating can be changed from a dropdown, UI state only, never persisted**; the formal grade is set by a human at report time. Top chips count and filter by effective grade (All / Unconfirmed / four levels); selecting rows shows a batch pre-screen bar; search matches title, asset, id and facts.
- **Report**: report generation, human final grading and include/export belong to a later version; the report tab is a placeholder today.
- The views **do not verify authorization scope** (the simplified `state.json` has no scope fields; confirm scope against the authorization document before acting). An empty findings view is normal for tasks such as evasion or reverse engineering — suspicions stay in `notes/` and the reasoning path.

### 6. Finding detail and reproduction evidence

Expanding a finding shows Chinese basic info at the top (title, related asset, vulnerability URL, evidence strength, current grade, related facts, recorded time) followed by fixed top-level chapters:

`Description → Reproduction → False-positive checks → Impact → Remediation`

- Inside **Reproduction**, the precondition comes first, then a `请求报文` / `curl` tabbed card (raw display with one-click copy, ready for replay tools; redact before sharing), then the remaining steps and one expected-output block.
- **Remediation**: when the finding file lacks that section, the view automatically reads the matching finding's remediation from the same task's `report.md`; when neither has it, the section is omitted.
- Finding detail is the evidence view for a single finding; the overall report (executive summary, scope, attack chains, human final grading and export) is a separate page planned for a later version. When the first read hits its line limit, the page notes that the original finding file can be viewed in the workspace.
- **Credentials are written only to the local finding file**, never into `report.md`, summaries or chat output.

## Install and verify

```bash
dsh plugin --profile web add https://github.com/MWDLH/kaleidosec-dsh/releases/download/v0.2.2/kaleidosec-dsh-0.2.2.tgz
```

Restart dsh, open a new session, and choose 「渗透决策模式」 from the preset dropdown above the input box:

![Preset dropdown](images/preset.png)

Confirm the protocol is really in context — no file reads and no tool calls; send:

```text
不要读文件、不要调用任何工具，严格按下面三行回答，不要解释、不要追问、不要加别的文字：
预设：<名字>
协议：<上下文里协议正文的标题>
硬边界：<§0 五条的简称，用 / 分隔>
```

The answer should be three lines, with no file reads or tool calls:

![Three-line verification answer](images/protocol-in-context.png)

Whether the protocol is actually in context is determined by this three-line check, not by a successful install command.

## Interface gallery

All screenshots use demo data (`example.test` / documentation-reserved addresses) and do not represent real targets.

**Reasoning path** — states and legend, reactivation condition for a parked path:

![Reasoning path](images/view-paths.png)

**Finding detail** — fixed chapters, request-message/curl tabs and remediation:

![Finding detail](images/view-finding-detail.png)

**Trigger-based question** — options shown on an observable condition, letting you decide the next step:

![Trigger-based question](images/trigger-ask.png)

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
| **Business logic** | State-machine abuse, workflow bypass, semantic violations, incentive abuse, cross-platform logic flaws |

## Limitations and honest boundaries

- Targets `@deepseek-ai/dsh` 0.2.2-rc.5 only; the 0.1.x preset registration mechanism differs and is unsupported.
- Report generation, human final grading and include/export are not shipped yet; the report tab is a placeholder. Remediation fallback in finding detail is described under "Finding detail and reproduction evidence".
- With multiple assets in parallel, the reasoning path is currently a flat list in write order; per-asset grouping, explicit asset filtering and asset→finding jump are deferred to a later version.
- The session view reads only its own task directory; legacy root `.kaleidosec/` and `.kaleidosec/engagements/` are not listed (kept read-only on disk); `notes/` has no view entry yet.
- Trigger-based contact is a prompt convention, not a hard block; only the command gate and view normalisation are deterministic.
- The simplified `state.json` has no scope field, so the view cannot tell whether an asset is in scope; confirm against the authorization document before acting.
- Credentials go only to the local finding file, never into `report.md`, summaries or chat output (see "Finding detail and reproduction evidence").
- `--remote` sync is experimental: it downloads ~140 files serially and can be slow. The supported path is a local main-project source.
- Install and three-line verification are CLI / web UI operations; the three-line check is the criterion for the protocol being in context.

## Repository

```text
kaleidosec-dsh/
|-- cordis.patch.yml          ← single load layer: one preset row, protocol inlined in persona.prefix
|-- generated/                ← build products: identity + protocol body, per-file sha256 manifest
|-- skills/kaleidosec/        ← second carrier: same protocol + 139 reference cards + 2 depth cards
|-- lib/                      ← runtime: command gate, session view client, adapter addendum, report format and write contract
|-- images/                   ← documentation screenshots (demo data)
|-- src/client-entry.js       ← view data-layer source (built into lib/client.js by scripts/build-client.mjs)
|-- scripts/                  ← repository dev / verification tools (not shipped in the npm package)
|   |-- sync-protocol.sh      ← sync protocol from main project, hash check; --check verifies only
|   |-- build-client.mjs      ← builds lib/client.js
|   |-- verify-bundle.mjs     ← offline structure checks (no install, no network)
|   |-- test-views.mjs        ← view data/render regression tests
|   `-- plan-mode-section.txt ← plan-mode text aligned with the built-in standard preset
`-- LICENSE                   ← MIT, same as the main project
```

`generated/` and `skills/kaleidosec/` are build products; do not hand-edit. Upgrading means syncing the main protocol and regenerating. `scripts/` and `src/` are repository dev/verification files and are not included in the npm package; the published package contains only runtime, protocol, docs and screenshots.

Development/verification commands available in the repository (not shipped in the npm package):

```bash
bash scripts/sync-protocol.sh --check
node scripts/verify-bundle.mjs
node scripts/test-views.mjs
```

## Authorization and disclaimer

Intended only for security testing, red-team exercises and assessments for which you hold explicit authorization. You must confirm authorization for every target and accept full responsibility. Do not retain unredacted client data, credentials or evidence in reports or commits.

Model output is not fully trustworthy; it can misjudge or misoperate. Any high-impact or sensitive action should be reviewed by a human, who bears the risk. The protocol changes how work is done; it is not a security guarantee.

## License

[MIT](LICENSE)
