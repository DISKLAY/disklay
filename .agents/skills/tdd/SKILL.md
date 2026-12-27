---
name: tdd
description: Use test-driven development for behavior changes and bug fixes: write a failing behavioral test, implement the smallest change, then refactor safely.
---

# Test-Driven Development

Use when changing behavior, fixing a reproducible bug or adding non-trivial logic. Follow Medzo's existing test conventions and the `testing` Skill.

## Red-green-refactor

1. **Choose the seam.** Identify the public interface or user-visible behavior that must remain correct. Prefer existing seams. If a new seam affects architecture or the correct seam is unclear, ask before committing to that design.
2. **Red.** Write one focused test and run it. Confirm failure for the expected reason.
3. **Green.** Implement the smallest change that passes. Do not add speculative behavior.
4. **Refactor.** Improve structure without changing behavior; keep the test green.
5. Repeat for the next vertical slice.

## Test quality

- Assert observable behavior, not private implementation details.
- Use independent expected values; avoid tautological assertions.
- Keep mocks faithful to real dependency contracts.
- Avoid horizontal batches of tests written before implementation is understood.
- Prioritize meaningful risks and critical paths over coverage for its own sake.

## Medzo guidance

- Use Node.js `node:test` patterns in `tests/`.
- Use Playwright for existing browser audits and end-to-end behavior.
- Use temporary PostgreSQL / `npm run test:sql` for relevant SQL behavior.
- Consider Supabase RLS, Edge Functions, PWA cache and offline operation where relevant.
- Never use real user records or production credentials in tests.

For pure documentation, formatting or generated artifacts, explain the chosen verification instead of inventing a test.

Adapted from Matt Pocock: https://github.com/mattpocock/skills/tree/main/skills/engineering/tdd
