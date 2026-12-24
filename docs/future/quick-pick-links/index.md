---
title: quick-pick links
state: evaluating
since: 2026-12-24
created: 2026-12-23
tags:
  - story
  - spike
milestone: v0.1.x
---

it would be nice in (at least?) the queue view to have a way to quickly pick a group of cards and copy that as a list of links that could be pasted to a mega agent.

## Picking in Queue

Show a checkbox beside the title on hover or keyboard focus. Picking the first row reveals all the checkboxes and a count of picked items. Click individual boxes or Shift-click to pick a range of visible rows.

Beside the count, use Mega's two copy icons and labels. Copy in visible Queue order, even if the picks were made out of order.

- **Copy as markdown** gives a bulleted list of titled links to the item files, e.g. `- [quick-pick links](docs/future/quick-pick-links/index.md)`.
- **Copy as plain text** gives one directory per line, e.g. `docs/future/quick-pick-links/`.

A successful copy clears the picks. Cancel or Escape clears them without copying.
