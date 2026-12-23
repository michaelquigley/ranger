---
title: structured punchlist?
state: inbox
created: 2026-12-11
---

right now a punchlist is just a markdown body with a number of checked items in it.

would it make sense to provide a richer structure for punchlists?

## Decision

Keep the [existing prompt rule](../../current/v2-convention.md#items). All Markdown task lists before the first `##` heading form one punchlist, even with prose between them. Later checkboxes belong to the supporting text. Any item can have a punchlist without a special kind, tag or extra file.

Checking a box records progress on that line. Checking the last one leaves the item's state alone. When a finding needs its own priority or plan, break it out into a Pending item and link to it from the checked line.

## Proposed presentation

Keep Queue's open count. Show how many entries are checked on the Roadmap card and let the operator toggle them in place on the item page. Consider `has:punchlist` and `no:punchlist` for finding items with or without a list, regardless of how many entries are still open.
