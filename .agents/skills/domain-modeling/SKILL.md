---
name: domain-modeling
description: Clarify and maintain Medzo's domain language, concepts and durable domain decisions when terminology or relationships are changing.
---

# Domain Modeling

Use when introducing or changing domain concepts, resolving overloaded terms, documenting domain rules, or checking whether code and product language agree.

## Workflow

1. Read relevant documentation and search for existing terminology before proposing new terms.
2. Distinguish domain concepts from implementation details. Keep glossary definitions free of code mechanics.
3. When a term is vague or overloaded, propose a precise alternative and explain the distinction.
4. Stress-test proposed relationships with concrete scenarios and edge cases.
5. Compare stated domain rules with actual code, tests, database constraints and API contracts. Surface contradictions instead of silently choosing one.
6. If meaning affects user-visible behavior or persisted data and remains disputed, ask before proceeding.
7. Record only stable, reusable terminology and decisions. Do not create a glossary or ADR for every discussion.
8. Propose an ADR only for a durable, non-obvious decision with meaningful trade-offs and future maintenance value.

## Medzo context

Use established terms for topics, questions, learning progress and study modes; verify actual names in code. Do not invent a DDD bounded-context structure or create `GLOSSARY.md` solely to imitate an external repository. Prefer existing `docs/` conventions; propose a new documentation structure before creating one.

Adapted from Matt Pocock: https://github.com/mattpocock/skills/tree/main/skills/engineering/domain-modeling
