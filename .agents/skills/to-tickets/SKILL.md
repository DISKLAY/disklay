---
name: to-tickets
description: Break an approved plan or specification into dependency-aware, independently verifiable vertical-slice tasks.
---

# To Tickets

Use when the user wants an approved spec or plan decomposed into implementation tasks.

## Process

1. Read the approved spec and repository context. Use the project's domain vocabulary.
2. Identify vertical slices: each task delivers an end-to-end behavior that can be independently demonstrated or verified.
3. List explicit blockers. A task with no blockers is ready to start.
4. Keep each task small enough for one focused implementation and review session.
5. Use expand-migrate-contract for broad mechanical refactors that cannot remain compatible as a single vertical slice.
6. Present the draft graph with title, outcome, acceptance criteria and blockers.
7. Ask whether granularity and dependency edges are correct. Resolve material disagreements before publishing or implementing.
8. Publish to an issue tracker only when explicitly requested and the integration is available. Otherwise keep the breakdown in the spec or an approved planning file.
9. Do not close, rewrite or reparent existing issues unless explicitly requested.

## Ticket quality

Describe observable outcomes, not layer-by-layer coding checklists. Include testable acceptance criteria. Avoid false dependencies, vague tasks and unclear scope.

Adapted from Matt Pocock: https://github.com/mattpocock/skills/tree/main/skills/engineering/to-tickets
