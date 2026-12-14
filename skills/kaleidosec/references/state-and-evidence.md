# State And Evidence Protocol

This is the **optional full schema**, for long engagements that must track scope, authorization
profiles, and module stacks. The default state is the `.kaleidosec/` directory described in
[state-and-findings.md](state-and-findings.md); do not run both for the same engagement.

Persist the full schema in `.pentest_session.json` with `scripts/session_state.py` when those fields
are actually needed.

## Minimum working set

The first action of any engagement is the state directory in the **workspace root**: see
[state-and-findings.md](state-and-findings.md) for the five-field `state.json`, the finding format with
executable reproduction, and the `notes/` rule for suspected items. That file is the default; this one
describes the full schema for long engagements.

The older single-file sentinel still works and is the shortest way to enter:

~~~bash
cat > .kaleidosec <<'EOF'
{"engagement_id": "client-target-YYYYMMDD", "objective": "what proves success", "tier": "QUICK"}
EOF
~~~

When state must survive the session with full structure, initialize the schema file:

~~~bash
python scripts/session_state.py init --path .pentest_session.json \
  --engagement-id client-target-YYYYMMDD \
  --objective "what proves success" --scope-status draft
~~~

A usable file after a few steps, without filling every field:

~~~json
{
  "engagement_id": "client-target-20260101",
  "objective": "prove lateral access from the web tier",
  "observations": {
    "facts": ["dev signing key reused in production", "captcha automation 9/9"],
    "inferences": [],
    "unknowns": ["whether the signed request is replayable"]
  },
  "attack_paths": [
    {"id": "P1", "title": "IDOR on order endpoints", "status": "closed",
     "close_reason": "403 for every tested role"}
  ],
  "blockers": [
    {"id": "B1", "reason": "needs a second account",
     "reactivate_when": "client provides credentials"}
  ],
  "next_decision": {"recommended_action": "validate signed-request replay"}
}
~~~

## Required Structure

~~~json
{
  "schema_version": "2.0",
  "engagement_id": "project-or-generated-id",
  "objective": "current measurable objective",
  "scope": {"status": "confirmed", "assets": [], "exclusions": [], "constraints": []},
  "authorization_profile": {
    "autonomous_levels": ["L0", "L1"],
    "approved_action_classes": [],
    "excluded_actions": [],
    "scale_limits": {},
    "stop_conditions": [],
    "approvals": []
  },
  "context": {"domain": "web-api", "phase": "collection", "current_access": [], "network_position": [], "controls": []},
  "domain_context": {"primary_domain": "web-api", "supporting_domains": [], "transition_reason": "", "return_target": ""},
  "module_stack": [],
  "observations": {"facts": [], "inferences": [], "hypotheses": [], "unknowns": [], "rejected": []},
  "assets": [],
  "credential_refs": [],
  "findings": [],
  "attack_paths": [],
  "actions": [],
  "blockers": [],
  "persistent_changes": [],
  "artifacts": [],
  "next_decision": {},
  "last_updated": "ISO-8601 timestamp"
}
~~~

## Authorization Profile

Apply [action-safety-gates.md](action-safety-gates.md). `autonomous_levels` may contain L0, L1, and explicitly pre-authorized L2. Record specifically approved action classes, exclusions, scale limits, stop conditions, and L3 approval records. An authorization update never expands target scope by itself.

## Evidence Records

A decision-changing record contains an identifier, statement, source or artifact reference, observation time, confidence, and affected assets. Keep raw evidence separate from interpretation.

Use `confirmed` for direct reproducible evidence, `high` for multiple consistent observations, `medium` for plausible inference with incomplete prerequisites, and `low` for weak or unverified signals.

## Attack Paths

Record identifier, title, parent path, status, target outcome, prerequisites, supporting and opposing evidence, unknowns, attempted methods, remaining independent branches, value, blockers, next action, close reason, and reactivation condition. Allowed statuses are `active`, `deep_dive`, `parked`, and `closed`.

`rejected` is an observation class, not a path status. Represent a completed path as `closed` with an explicit completion reason.

## Domain And Module Continuity

Apply [module-continuity.md](module-continuity.md). `domain_context` identifies the primary domain, supporting domains, transition reason, and return target. `module_stack` stores active call frames so a card or capability cannot detach from its parent path.

Push a frame before invoking a technical card or supporting capability. Pop it only after the return contract is merged into shared evidence and affected paths are reranked.

## Credential References

Never persist live secrets by default. Record a reference identifier, type, source, principal, applicable scope, validation status, storage location, and sensitivity. Redact secrets from summaries and reports.

## Resume Rules

- Resume only when engagement identity and objective are compatible.
- Validate the schema before inheriting state.
- Preserve history; mark superseded items instead of rewriting it.
- Ignore or archive mismatched state. Never silently delete it.
- Recheck scope, authorization, access, tools, time window, target state, domain context, and active module frames after resume.

Checkpoint after a material action, finding, identity or privilege change, new network position, asset class, path status change, approval, persistent change, module call or return, or before a long-running step.

A valid empty example is available at [state-example.json](state-example.json).
