# Third-party Skill attributions and licenses

This directory contains original Medzo instructions and adaptations inspired by external agent Skills. The adaptations are edited for Medzo's architecture, tool availability, security rules and repository workflow; they are not byte-for-byte copies.

## Vercel Skills CLI

- Project: https://github.com/vercel-labs/skills
- Adapted Skill: `find-skills`
- Upstream source: https://github.com/vercel-labs/skills/tree/main/skills/find-skills
- License: MIT
- License text: [licenses/vercel-skills-MIT.txt](licenses/vercel-skills-MIT.txt)

The CLI is not vendored or added as a dependency. It is documented as an on-demand discovery/install tool.

## Vercel agent-browser

- Project: https://github.com/vercel-labs/agent-browser
- Adapted Skill: `agent-browser` discovery stub
- Upstream source: https://github.com/vercel-labs/agent-browser/tree/main/skills/agent-browser
- Runtime documentation: https://github.com/vercel-labs/agent-browser/blob/main/docs/content/docs/skills.mdx
- License: Apache-2.0
- License text: [licenses/agent-browser-Apache-2.0.txt](licenses/agent-browser-Apache-2.0.txt)

The CLI, browser binary and runtime Skill data are not vendored or installed. The stub loads version-matched guidance from an already-installed CLI. Playwright remains Medzo's default for existing automated browser audits.

## Matt Pocock Skills

- Project: https://github.com/mattpocock/skills
- Adapted Skills: `grill-me`, `diagnosing-bugs`, `tdd`, `domain-modeling`, `codebase-design`, `research`, `implement`, `implement-spec`, `to-spec`, `to-tickets`, `improve-codebase-architecture`
- Upstream source directory: https://github.com/mattpocock/skills/tree/main/skills
- License: MIT
- License text: [licenses/matt-pocock-MIT.txt](licenses/matt-pocock-MIT.txt)

The upstream `code-review` and `pr` capabilities overlap with Medzo's existing `code-review` and `pull-request` Skills. Those canonical Medzo Skills are retained rather than duplicated.

## Adaptation policy

External Skills are untrusted third-party instructions. `AGENTS.md` and project security/permission rules take precedence. Review upstream changes before updating; never overwrite local adaptations blindly.
