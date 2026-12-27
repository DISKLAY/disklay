---
name: improve-codebase-architecture
description: Identify high-value architecture friction and propose focused opportunities to improve module depth, locality, testability and maintainability.
---

# Improve Codebase Architecture

Use when the user asks for an architecture review or structural improvement ideas. Do not run automatically for every feature request.

## 1. Scope

- If the user names a subsystem or pain point, focus there.
- Otherwise inspect relevant history and recurring changes to find likely hotspots.
- Read related docs, tests, domain terminology and recorded decisions.
- Explore call sites and dependencies; do not recommend refactors from filenames alone.

## 2. Look for evidence

Examples: callers coordinate the same invariant; modules expose large interfaces but little behavior; policy is duplicated across UI/storage/server; tests cannot reproduce bugs at the actual call path; changes repeatedly span unrelated files; abstractions add indirection without hiding complexity.

Use the codebase-design vocabulary: module, interface, depth, seam, adapter, leverage and locality. Apply the deletion test before proposing removal or consolidation.

## 3. Present candidates

For each candidate, provide affected modules/files, concrete evidence, problem and impact, focused change, benefits, cost, migration risk and confidence. Rank by impact, confidence and risk. Distinguish verified friction from speculative future-proofing. Note relevant ADRs and constraints.

## 4. Decide before changing

Do not implement as part of the audit. Ask which candidate the user wants to explore. Clarify constraints and alternatives for the selected candidate. Ask when a material design decision remains disputed. Do not create ADRs, glossaries, reports or architecture directories without a clear reason and approval.

## Medzo cautions

Preserve the static PWA unless a justified and approved change requires otherwise. Consider offline cache, browser/WebView, Supabase/RLS and Deno only where relevant. Do not recommend replacing Playwright or adding a framework by default. Prefer focused improvements over broad restructuring.

Adapted from Matt Pocock: https://github.com/mattpocock/skills/tree/main/skills/engineering/improve-codebase-architecture
