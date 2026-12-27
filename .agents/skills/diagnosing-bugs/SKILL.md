---
name: diagnosing-bugs
description: Diagnose difficult bugs, intermittent failures and performance regressions using a reproducible feedback loop before changing code.
---

# Diagnosing Bugs

Use for unclear, intermittent, cross-module or performance-related failures. For an obvious typo or isolated deterministic failure, use the normal execution/testing workflow.

## 1. Establish a feedback loop

Create the narrowest safe way to observe the reported symptom:
1. Prefer a regression test at the relevant public interface.
2. Otherwise use a local script, fixture, CLI invocation, browser test or replayable sanitized trace.
3. Make the signal specific, deterministic where possible and fast to repeat.
4. Never use production data or expose credentials. Redact tokens, cookies, personal data and authorization headers.
5. If no safe reproduction is possible, state what is missing and ask for minimum sanitized evidence. Do not invent a root cause.

## 2. Reproduce and minimise

- Confirm the reproduction matches the user's actual symptom.
- Repeat it to assess stability.
- Reduce inputs, configuration and steps one at a time while preserving the failure.
- Preserve the original reproduction for final verification.

## 3. Form falsifiable hypotheses

- For complex bugs, produce 3–5 ranked hypotheses.
- For each, state what observable result would support or disprove it.
- Show material uncertainties to the user; ask if domain knowledge could change the ranking.
- Test one hypothesis at a time with targeted inspection or instrumentation.

## 4. Fix and lock behavior down

- Add a regression test before the fix when a correct seam exists.
- Test public behavior where possible; avoid private implementation coupling.
- If no suitable test seam exists, record that limitation rather than writing a misleading test.
- Apply the smallest demonstrated fix.
- Re-run the regression test and original reproduction, then relevant project checks.

## 5. Cleanup and report

Remove temporary logs and throwaway fixtures. Confirm the original symptom no longer reproduces. Report verified cause, evidence, fix, tests and remaining uncertainty. Never describe an unverified hypothesis as fact.

Adapted from Matt Pocock: https://github.com/mattpocock/skills/tree/main/skills/engineering/diagnosing-bugs
