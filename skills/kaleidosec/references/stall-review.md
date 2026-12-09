# Stall Review

Use when a path keeps consuming actions without producing new information, and the cheap baseline
plus one cross-check have already been done. This card **generates new hypotheses**; for diagnosing
errors you already made, use `anti-patterns.md` first.

## Five questions

1. Which conclusions have direct evidence, and which are assumptions I never questioned?
2. Did I settle too early on the tech stack, privilege model, entry boundary, or one attack route?
3. Have recent attempts only changed parameters or payloads under the same mechanism?
4. Which entries, identities, business states, parsers or trust boundaries were never examined?
5. What information is missing, leaving me guessing instead of discriminating?

## New hypotheses

Propose at most **three** that differ in mechanism from the current route — not just a new parameter.
For each:

- New evidence that supports it, and how it differs from the old route;
- The smallest action that would confirm or falsify it;
- The actual impact if it holds;
- The condition to continue, or to stop and park.

Pick the best-supported one and run its smallest action. Do not treat a failed attempt as proof the
route is exhausted, and do not turn unbounded fuzzing into "deep research". If no evidence supports
any new hypothesis, record the gap plainly and park with a reactivation condition.

## Evidence discipline

A fingerprint, version string, scanner alert or tool error is not evidence for a new hypothesis.
Information gathered from outside the target (docs, search, source code) is a lead only; return to
the current target to test it.
