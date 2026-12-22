---
title: Order the collection
status: built
terminus: not_clean 2309cf630fe6
accepted: 2026-12-22
needs:
  - Decide by the switch whether design agents may rank items in the shared order. The trial paragraph doesn't say.
---

## Stage 1

Use the [design's ordering examples](../design.md#moving-work) and the [shared gates](../plan.md#working-agreement). This stage works on the full collection. Keep Search and saved searches working independently until stage 2.

## Read

Replace the two memberships in `internal/v2/model/project.go` and the two view files on `workspace.Snapshot` with a single optional `.ranger/order.yaml`. Reuse the flat sequence reader and patcher in `internal/v2/document`. The first line for a slug sets its rank. Flag missing targets with their order line. Remove membership flags. Every item appears once in each presentation, including malformed items under their effective state. Compute lanes once and retain both lane sequences. Use the design's date and slug rules. Leave needs and stage progress intact.

Report an unreadable order and show all lanes by date. Withhold its version and refuse operations that depend on it. An absent file is a valid empty order. Bring the order diagnostic, version and Git mark through the project response, both CLI views and the browser. Remove the old view file marks and membership controls, including the item page, queue column and related styles.

## Write

Replace view place/remove with a project-scoped v2 order placement. Carry the moved slug, item hash, expected order version and exactly one before/after neighbor. State changes can include the same placement without a view name. Delete checks the item and one order version, removing all lines for that item. Preserve operator confirmation. Capture and bare state changes leave rank alone.

In `internal/v2/workspace/gesture.go` check guards against a fresh load before writing. Require the neighbor in the destination lane. Remove the moved item from the full lane and reinsert it beside the requested neighbor on the chosen side. For a same-lane move, compare the resulting full sequence with the original. If they match, leave the file untouched, duplicates included.

When placing an item, lift its first order line intact and remove any later occurrences of that slug in the same patch. For a new rank, create the line. Insert it once beside a ranked neighbor or append the needed unranked prefix followed by the line. Preserve other slugs' ranks and duplicates, standalone comments and unrelated bytes. Prepare both patches before a combined write, item first. Keep the reload and conflict behavior.

In `V2Drag.tsx` and `v2drag.ts` use one placement rule for both views and all lanes. Use dnd-kit's pointer coordinates and existing target rectangles to identify the item and side. Update the edge indicator even when the pointer crosses the midpoint of the same item. Use that same choice for the write. Keep the drag snapshot, optimistic cleanup, no automatic resend and the lost-answer notice.

Use the 3px inset from the Git mark along the target's top or bottom edge. Round the ends at the card corners or the two outer ends of the whole Queue row. Use Slate (`#46576b` on light backgrounds, `#bed0e1` on dark). Keep the indicator visible over the dragged card and leave the red Git mark on the left.

When the pointer leaves an item for a lane header or background, clear the indicator and discard the previous neighbor. On release over the lane itself, send a bare state change across lanes and no request within the original lane. Derive the original lane from the drag snapshot.

In `gestureFor`, remove the shortcut that skips a placement when the displayed sequence stays the same. Send the explicit neighbor and side even when only hidden items could have changed position. Let the workspace decide whether to write.

## Rehearse

Test missing, partial and malformed order files, equal and missing dates, a ranked Inbox item, and a stage awaiting acceptance that stays in place. Check both CLI views, stale placement and delete, a changed neighbor's lane, first drag, a ranked item moved into the unranked part and a move across lanes. Verify exact bytes, including other lanes. Update linked-directory tests and `checks/embed.mjs`, including its lost-answer checks.

With Alpha, Delta, Bravo, Delta, Charlie in the file and all in Pending, move Delta after Charlie. Verify the file and both reloaded views read Alpha, Bravo, Charlie, Delta. Repeat with a duplicate Bravo and check that both Bravo lines stay intact.

In both views, drag over an item with uncommitted changes. Cross its midpoint and check that the slate accent switches edges while the red accent stays on the left. Keep the browser check that samples the rendered indicator over the dragged card.

Drag over a card and release below the cards in another populated Roadmap lane. Repeat over a row and release on the destination lane's header in Queue. Check that only `state` and `since` change and the order file stays byte-identical. Repeat within the original lane and verify no write request.

Start without an order file. Move a capture to Pending with `ranger state`. Find it in both views. Reproduce the first drag from the design on the board and see it in Queue. Move the item back by editing state alone and confirm the order file stays byte-identical.

## Built

- Terminus ran four times. From `3bf0425ac0e4` and `409e20a63a2f`, the bracketed-list comments, the split list marker, the lost line feed and a wrong claim in `document.md` were fixed. The status index refresh, the ordinary root inside `.git` and the `AGENTS.md` note were vetoed. `1fea616c89e3` has two blockers. `v2-delete-removes-git-metadata` repeats the December 7 veto, which December 21 upheld. `order-line-offsets-drift-on-bare-cr` was vetoed for this stage and deferred to [YAML line breaks and patch spans disagree](../../yaml-line-breaks-and-patch-spans-disagree/index.md). `2309cf630fe6` ran after the slate drop mark went in. It has three blockers, all covered by standing vetoes: `order-patch-line-offset-drift` and `item-delete-removes-nested-git-metadata` repeat that run, and `git-status-inherits-repository-overrides` repeats a December 21 ruling.
- `make test` passes. `checks/embed.mjs` passes 174 of 174 in Chromium and in Firefox, the rehearsals above included.
- The rehearsal copy is `/var/tmp/ranger-stage1/rehearsal/ranger`, with a sketched `order.yaml`. It keeps the order within each old Horizon list and puts the queue's nine ahead of the roadmap's four. Neither old list says how the two groups rank against each other.
- The live view files are unchanged. `AGENTS.md` still describes them and changes with the switch.
- Mega's fixtures for the two view files and its placement calls need an update before rollout.
