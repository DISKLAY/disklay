---
name: implement
description: Implement an approved specification or task set in the current repository branch, preserving scope and verifying each meaningful slice.
---

# Implement

Use after the user approves scope and implementation approach.

## Before editing

1. Read `AGENTS.md` and relevant Skills.
2. Resolve and read the complete spec or ticket references. If ambiguous or inaccessible, ask.
3. Verify branch, base, repository state and project conventions.
4. Identify dependencies and the smallest independently verifiable slices.
5. For behavior changes, consult `tdd`; for difficult failures, consult `diagnosing-bugs`.

## Implementation

- Work only on the approved branch and scope.
- Implement one vertical slice at a time; keep each slice reviewable and verifiable.
- Run targeted tests regularly, then relevant full checks at the end.
- Reuse project dependencies and patterns. Do not assume an issue tracker, subagents or parallel worktrees are configured.
- Do not commit automatically unless the agreed workflow calls for commits.
- If a material decision becomes disputed or a new risk changes scope, stop and ask.

## Finish

Run `code-review`, `repository-audit` and relevant checks from `testing`. Report changed behavior, files, tests, findings, risks and branch/commit information. Never merge or deploy without separate explicit approval.

Adapted from Matt Pocock: https://github.com/mattpocock/skills/tree/main/skills/engineering/implement
