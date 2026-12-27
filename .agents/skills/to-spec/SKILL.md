---
name: to-spec
description: Turn an agreed product or engineering request into a clear, testable specification with explicit decisions, acceptance criteria and out-of-scope items.
---

# To Spec

Use when the user asks to turn a conversation, proposal or problem statement into a specification.

## Process

1. Read relevant repository code, docs, tests and established domain terminology.
2. Summarize the problem from the user's perspective.
3. Describe intended outcomes and user-visible behavior without prematurely prescribing implementation.
4. Identify important domain concepts, affected modules and contracts.
5. Define acceptance criteria as observable outcomes.
6. Describe testing strategy, relevant existing test patterns and critical paths.
7. Record implementation decisions only when agreed. Separate confirmed facts from assumptions and open questions.
8. List out-of-scope behavior and unresolved risks.
9. Ask about material disputed decisions before treating the spec as final.
10. Present the complete draft for approval. Save it to an agreed location or existing documentation convention only after approval.

## Suggested structure

- Problem statement
- Goals and non-goals
- User stories / use cases
- Expected behavior
- Domain concepts and constraints
- Implementation considerations
- Testing and acceptance criteria
- Risks, assumptions and open questions
- Out of scope

Do not publish to GitHub Issues, Linear or another tracker unless explicitly requested and the integration is available.

Adapted from Matt Pocock: https://github.com/mattpocock/skills/tree/main/skills/engineering/to-spec
