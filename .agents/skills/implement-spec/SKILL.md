---
name: implement-spec
description: Implement an approved specification as a dependency-aware set of tasks, keeping each slice verifiable and the integration branch coherent.
---

# Implement Spec

Use when the user has an approved specification and asks for implementation.

## Preconditions

- Read the complete specification and linked tickets.
- Confirm scope and acceptance criteria are approved.
- Check whether an issue tracker is actually configured; do not assume one exists.
- If a material product, data, security or architecture decision is unresolved, stop and ask.

## Process

1. Build a task graph from acceptance criteria. Each task describes an independently verifiable outcome and lists blockers.
2. Identify the frontier: tasks whose blockers are complete.
3. Prefer vertical slices delivering behavior end-to-end. Use expand-migrate-contract for wide mechanical refactors that cannot keep intermediate states compatible.
4. Implement on the approved integration branch. Use worktrees/subagents only if available and allowed; never invent their availability.
5. Apply `tdd` for behavior changes and `diagnosing-bugs` for difficult failures.
6. After each slice, run targeted tests and update task status. Do not mark a task complete without evidence.
7. When complete, run relevant full checks, `code-review` and `repository-audit`.
8. Compare implementation against every acceptance criterion and report gaps.

## Tracker and PR boundaries

Do not create, modify or close tracker issues unless asked and the integration is available. Do not assume labels, parent-child relationships or automation. If no tracker is configured, keep the task graph in the approved spec or a user-approved local planning file. Create a PR only when requested or included in the approved plan. Never merge or deploy.

Adapted from Matt Pocock: https://github.com/mattpocock/skills/tree/main/skills/engineering/implement-spec
