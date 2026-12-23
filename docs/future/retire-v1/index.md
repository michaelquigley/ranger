---
title: retire v1
tags: [epic]
state: horizon
since: 2026-11-30
created: 2026-11-30
---

Retire the v1 convention once v2 has soaked. Move the remaining projects, delete v1's packages, and rewrite the grimoire's roadmap convention note to teach v2, with design and plan beside their older names, spec and work order.

## background

- Both conventions use `DiscoverRoot` in `internal/workspace/workspace.go`. Move it out before deleting the v1 workspace package.
- Ranger's terminus qualities still describe v1 in places. The close-out's canon review is in `docs/journal/2026-11-30.md`.
