---
title: review surface for curation changes
kind: epic
state: horizon
since: 2026-11-30
created: 2026-11-30
tags: [spike]
---

Let the operator see what an agent's curation changed before committing it. Read the committed, staged and working-tree versions of `docs/future/`, and show the difference as moves, state changes and new links, not as line diffs.

## why

The file shapes make a plain diff readable, and the first build shows only whether a file has staged or unstaged changes. Mega's change digestion may be the better home for this. It earns its place when reviewing a queue reorder in the IDE stops being enough.
