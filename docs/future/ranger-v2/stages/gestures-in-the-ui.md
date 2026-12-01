---
title: gestures in the UI
status: built
terminus: clean dfcca729374a
accepted: 2026-11-30
commit: b73dbb5
---

- Capture, reusing v1's modal.
- Drag on the roadmap board and the queue: across lanes changes state, out of Inbox also places, and within Horizon or Pending re-ranks. A card dropped into Building or Evaluating shows where the lane's sort puts it; positional drop cues appear only in Horizon and Pending.
- Add to and remove from a view, as a control on the card, the row and the item page.
- Raw edit of `index.md` on the item page. An open raw edit suspends the page's re-read, as v1's modal does.
- Delete behind a confirm that names the file count and the risk for uncommitted work.
- Optimistic apply and conflict handling as v1.

Acceptance:

- Vitest covers the drop arithmetic for flat lists.
- A smoke run exercises each gesture against a fixture and checks the resulting diff.

