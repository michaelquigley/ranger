---
title: optionally hide empty lanes on roadmap
state: evaluating
since: 2026-12-24
created: 2026-12-23
tags:
  - story
  - spike
milestone: v0.1.x
---

it would be really nice if there were a way to optionally hide empty lanes on the roadmap view.

## Lane visibility

Keep lane visibility with the fields after `|`, so a saved filter remembers both. These options affect presentation only. The same items still match the filter.

- `| tags` keeps the usual layout. Roadmap shows every lane. Queue already omits empty lanes and keeps an Inbox heading when the filter hides its captures.
- `| tags hide:empty` hides lanes with no visible items except Inbox. Roadmap keeps Inbox even when empty.
- `| tags hide:inbox` hides Inbox even when it has visible items. Other lanes keep their usual behavior.
- `| tags hide:empty hide:inbox` shows only populated lanes outside Inbox.

For example, `-state:inbox` excludes captures from the selection. `hide:inbox` after the pipe hides the lane without changing the match count.

Let the remaining Roadmap lanes share the available width. Restore all drop targets during a drag in either view.
