---
title: tell me when ranger can't confirm a change
tags: [defect]
state: pending
since: 2026-12-23
created: 2026-12-21
milestone: v0.2.x
---

I click Capture and nothing happens. My text is still there. Did Ranger get it? If Ranger created the item but the connection dropped on the way back, clicking Capture again gives me a name collision and leaves an extra draft on disk.

Tell me what to check, right in the dialog.

> Ranger couldn't confirm whether the item was created. Check the Inbox before trying again.

Keep what I typed, refresh the view from disk and let me decide whether to try again. Never resend the change automatically.

## Scope

Reuse the notice and refresh behavior from v2 drags, punchlist clicks and batch edits. Cover the shared Capture dialog, v2 deletion and v1 board drags. Saved filters and defaults in v2 already refresh, but the browser's error alone leaves me guessing whether the change took.

This is a browser fix for a write whose `fetch` rejects. Mega's 502 `outcome_unknown` already supplies a message. [NetworkError on a slow link](../networkerror-on-slow-link/index.md) covers reads.
