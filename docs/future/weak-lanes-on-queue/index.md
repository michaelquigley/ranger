---
title: weak lanes on queue
state: evaluating
since: 2026-12-24
created: 2026-12-23
tags:
  - story
  - spike
milestone: v0.1.x
---

when using the queue view, the lane separators are very indistinct... they kind of look like noise behind a few blocks of information. we need to figure out how to make those visually stronger.

## Lane headings

Give each lane a larger, bold heading with a quieter monospaced count. Run a thin slate rule from just after the count to the right edge of the table. Leave more space above the heading than below it.

Remove the horizontal lines between items and under the headings. The only rules left in Queue should mark lane boundaries. Keep the row highlight on hover and keyboard focus, the red Git edge and the drop indicator.

Keep the existing item padding. The extra space belongs around the lane headings.
