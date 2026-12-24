---
title: "v2 in use: findings"
tags: [punchlist]
state: building
since: 2026-11-30
created: 2026-11-30
---

Add a line when something gets in the way on Ranger's own roadmap. Break it out into an item when it needs its own design.

- [ ] A stage can show both `accepted` and `not_clean` without saying why. For example, the first two stages of the simpler item model needed the December 23 journal to explain the vetoes. Try a sentence in the stage itself the next time this happens.
- [x] Broke out the [agent trial for Mega](../try-v2-with-megas-agents/index.md). A hand-written v1 capture in `docs/future/roadmap/` still goes missing from both v2 views without a warning.
- [x] Queue no longer says “no design yet” on items without a plan.
- [x] Open a flag on a Roadmap card or Queue row to read the reasons in place.

## Grouping

An epic and its stories can still sort apart. The tags `epic` and `story` say nothing about which stories belong to which epic. Prose links show related items and their lanes, and the shared order can put them together by hand. Revisit automatic grouping if a real group proves hard to follow.

## Deferred

The Windows asset path finding (`asset-windows-path-components`) concerns backslashes as path separators. Michael vetoed it as a blocker for the original v2 stage 2 on 2026-11-25. The December 23 review was on Linux.
