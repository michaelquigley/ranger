---
title: parallel work across worktrees
kind: epic
state: horizon
since: 2026-11-30
created: 2026-11-30
tags: [spike]
---

Work out how two implementations run at once in one project: a coordination checkout, and a record of which agent holds which stage in which worktree, so one queue shows where both stand before either branch returns.

## why

It needs real parallel handoffs to test against. The record names a path on one machine, so it cannot live in the tracked files.
