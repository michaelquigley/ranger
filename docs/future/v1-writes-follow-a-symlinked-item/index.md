---
title: v1 writes follow a symlinked item
tags: [defect]
state: inbox
created: 2026-12-21
---

In a v1 roadmap, an item file that is itself a symlink is read and written through the link. A raw save passes the hash guard against the link target's bytes, then `CompareAndWrite` follows the same link to write. With a target inside Git metadata, a board edit overwrites that file.

Terminus raised this as `v1-raw-save-follows-metadata-link` on `d1670c7fe639`, during the linked `docs/future` stage. Michael deferred it and vetoed it as a blocker there, because the behavior predates the stage and the stage keeps v1's write model unchanged. Decide whether v1 mutations should refuse a symlinked item or a destination in Git metadata, without changing v1's reads.
