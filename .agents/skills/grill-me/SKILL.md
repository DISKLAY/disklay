---
name: grill-me
description: Stress-test a plan, product idea or technical design through focused question rounds until material decisions and assumptions are explicit.
---

# Grill Me

Use when the user asks to be grilled, wants an idea stress-tested, or when a complex proposal has unresolved decisions that cannot safely be inferred.

## Principles

- The purpose is shared understanding, not interrogation for its own sake.
- Investigate facts in the repository, documentation and available sources yourself.
- Ask about decisions only the user can make: product intent, trade-offs, priorities and risk tolerance.
- When a decision is materially ambiguous or risky, stop and ask rather than silently guessing.
- Do not ask about obvious, reversible implementation details.

## Question rounds

1. Map the design as a decision tree. Identify dependencies between decisions.
2. Ask only questions whose prerequisites are settled (the current frontier).
3. Number each question, explain why it matters, and provide a recommended answer with its trade-off.
4. Phrase questions so the user can accept the recommendation with a simple confirmation.
5. Wait for answers before asking questions that depend on them.
6. Recompute the decision tree after each round. Do not repeat settled questions.
7. Summarize settled decisions, remaining uncertainties and resulting scope.
8. Do not implement until the user explicitly confirms the shared understanding and plan.

Batch independent questions. If the user delegates judgment, choose conservative options for reversible details but still ask about material risks or irreversible choices. If no material questions remain, return to the normal planning/approval process.

Adapted from Matt Pocock's decision-tree interview approach: https://github.com/mattpocock/skills/tree/main/skills/productivity/grilling
