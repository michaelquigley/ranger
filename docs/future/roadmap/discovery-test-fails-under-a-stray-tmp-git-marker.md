---
title: discovery test fails under a stray tmp git marker
state: inbox
created: 2026-11-25
tags: [defect]
log:
  - stamp: 2026-11-25
    note: second occurrence, docs/journal/2026-11-25.md; the first is in docs/journal/2026-07-29.md
---

`TestDiscoverRoot/no_markers_falls_back_to_the_start_directory` fails whenever a `.git` entry sits above the test's temp directory. Give root discovery a ceiling so that test never looks above itself. `DiscoverRoot` keeps its name and signature and calls an unexported `discoverRoot(startDir, stopAt)`, which checks `stopAt` and walks no higher, and walks to the filesystem root when `stopAt` is empty. The fragile subtest starts two directories below its temp directory and passes the temp directory as the ceiling. Change nothing else: the one caller and the other three subtests stay as they are, and the `.git` check stays `Lstat` only. It is product code, so take it through terminus as its own change.

## why

An empty `/tmp/.git` has appeared on the development machine twice, in July and in November, from something outside this repository. Each time `make test` went red for a reason unrelated to the work under review, and each time it was worked around with `TMPDIR=/var/tmp` instead of being reported as a red gate.

Skipping the subtest when a marker sits above it was considered and set aside. With the cause below, the skip would fire most days on this machine, the subtest would rarely run here, and plain `make test` does not show a skip.

## background

The source is Codex's Linux sandbox. On 2026-11-25 the directory reappeared at 13:45:41, the same second a `codex-linux-sandbox` process started for a Codex session in `research/roundhouse-fixtures`. That sandbox's permission profile grants write access to `/tmp` (`slash_tmp`), and the sandbox creates `.git` under a writable root as a protected mount point when none exists. Any Codex session on the machine can recreate the directory, so deleting it does not hold while one is running.
