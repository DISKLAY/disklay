---
name: codebase-design
description: Design module interfaces and test seams that concentrate behavior, reduce caller complexity and improve maintainability in Medzo.
---

# Codebase Design

Use when designing a module, changing an interface, restructuring a subsystem or deciding where behavior and tests should live.

## Shared vocabulary

- **Module:** code with an interface and implementation, from a function to a larger slice.
- **Interface:** everything a caller must know, including types, invariants, ordering, errors, configuration and performance expectations.
- **Implementation:** behavior hidden behind the interface.
- **Depth:** useful behavior exposed per unit of interface a caller must understand.
- **Seam:** the point where behavior can be substituted or observed without editing the implementation there.
- **Adapter:** a concrete implementation satisfying an interface at a seam.
- **Leverage:** capability callers gain from a stable interface.
- **Locality:** how much a change, bug or verification can be understood and contained in one place.

## Design principles

1. Prefer a small, stable interface hiding cohesive behavior over a thin pass-through module.
2. Apply the deletion test: if removing a module makes complexity disappear, it may be needless indirection; if complexity spreads across callers, it may be earning its place.
3. Treat the public interface as the primary test surface. Internal seams may support focused tests, but private structure should not be the only way to verify important behavior.
4. Do not introduce abstractions solely because they can be mocked. A seam is justified when behavior genuinely varies or isolation materially improves testing.
5. Prefer dependencies passed through a clear interface over hidden infrastructure construction inside domain logic.
6. Keep related behavior and invariants local; avoid scattering policy across UI, storage, network and database callers.

## Medzo constraints

Preserve the static PWA architecture unless a broader change is justified and approved. Consider browser/WebView, Telegram, offline cache, Supabase/RLS and Deno only when relevant. Prefer existing conventions. Ask when a proposed design changes persisted data, security boundaries, public contracts or migration strategy and a material trade-off remains unresolved.

Adapted from Matt Pocock: https://github.com/mattpocock/skills/tree/main/skills/engineering/codebase-design
