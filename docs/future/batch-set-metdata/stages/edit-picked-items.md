---
title: Edit metadata on picked Queue items
status: built
terminus: not_clean 1a0932a80839
accepted: 2026-12-24
---

# Stage 1

Implement the [design](../design.md) in v2 Queue, standalone and embedded. The following example is also the hand rehearsal. Start in a disposable project declaring `milestone` as one value and `subsystem` as many.

| Pick | Before | After setting milestone to v0.1.x, adding ui and removing spike |
| --- | --- | --- |
| A | story, spike · v0.1.x | story · v0.1.x · ui |
| B | story · cli | story · v0.1.x · cli, ui |
| C | epic, spike · ui | epic · v0.1.x · ui |

## One preview, one request

In `internal/api/specs/ranger.yml`, add the existing `v2Vocabulary` as required `vocabulary` on `v2Project`. Fill it in `internal/server/v2_handlers.go` with `wireV2Vocabulary` from the same snapshot as the items. In `v2_wire.go` give summaries an optional `unreadableFields` list. When the file or mapping is unreadable (`item.Raw == nil` or `item.Document != nil`), list `tags` and every declared slot. Otherwise list just the names in `item.FieldErrors`. Keep the source and explanations on the detail read. Bring the typed fixtures along.

Add `PATCH /projects/{project}/v2/metadata`. Require an ordered, nonempty array of distinct targets under `items`. Each has a required `slug` and `expectedHash` and the optional `tags`, `one` and `many` of the existing structured save. The example above sends the following, with real opening hashes in place of the short labels.

```json
{
  "items": [
    {"slug":"a","expectedHash":"A","tags":["story"],"many":{"subsystem":["ui"]}},
    {"slug":"b","expectedHash":"B","one":{"milestone":"v0.1.x"},"many":{"subsystem":["cli","ui"]}},
    {"slug":"c","expectedHash":"C","tags":["epic"],"one":{"milestone":"v0.1.x"}}
  ]
}
```

Send every pick in visible Queue order, even one with just its guard. Send only differences. Preserve the distinction between omission and explicit removal (`""` under `one`, `[]` under `many` or for `tags`). No title, body, state or placement in this mutation. Run `make generate` and include both generated sides. Follow `PatchV2Fields` in `internal/server/v2_mutations.go` for project resolution, mapping, errors and the fresh project response. Add the matching call through `makeV2Api` in `ui/src/api.ts`.

## Write the prepared patches

In `internal/v2/workspace`, load once. Reject empty or duplicate targets. Run `verifyItem` and `document.PatchFields` with that snapshot's vocabulary for every pick before writing anything. Use the existing 409 conflict and 400 refusal paths. Keep wire types in the server.

Write just the changed files in request order with `shared.CompareAndWrite` and the opening hashes. On failure stop and wrap the error with the completed slugs and the one that failed. Preserve the message through `v2Outcome`. Leave order alone.

## Wire the pencil into Queue

Share the visible selection from `ui/src/V2Picks.tsx` with `QueueView` in `V2Surfaces.tsx`. Put the pencil in `.pick-controls` beside the copy buttons with the same size and stroke, title and accessible name “Edit metadata”. Style the form and preview in `style.css`.

Keep one draft of the Queue as it opened, picks and hashes included. Use `actions.holdDraft` as the item editor does. Disable changes to picks, filter and drag while editing. Use the normal pane lifetime.

Compute the per-item edits in a pure helper as in `editor.ts`. Reuse the entry controls in `V2Editor.tsx` where practical. Trim free text only. Keep chosen suggestions verbatim and quote padded values for display. Use the same edits for the preview, changed count and submission. Temporarily append missing columns in draft order. Show the actual list order in the preview, including tags, which ordinary `Chips` sorts.

Disable Apply during submission. Only a validation refusal keeps the draft open, with the reason inline. Otherwise close the form, drop the preview, clear picks and pass the result to `actions.apply`. On success keep the rows visible until the active expression answers, including a column list like `| tags milestone`, as a drop does. On conflict, partial failure or a lost reply show the notice and refreshed Queue. A retry starts with fresh picks.

## Prove it

- Use the workspace tree comparisons and generated-client server tests. Check the example, both clear shapes and an untouched neighbor. A stale or unpatchable last pick must leave the whole tree untouched. Give the stale pick just a slug and hash so the test covers an item that needs no edit. Check a partial failure message without racing the filesystem.
- In Vitest compare the preview, count and exact request. Include a no-op, a mixed list, a malformed field and free text. Replace tags with `[story, epic]` and check that order on screen and in the request.
- Extend the Queue picks in `checks/embed.mjs`. Try the example across lanes with a hidden neighbor and a column missing from the view. Check cancel, one Apply and the actual files. Under `no:milestone`, assign B and C a milestone. Both should disappear while an unpicked match stays visible. Exercise a real Apply from a mounted host pane too.
- Update `docs/current/{v2-convention,workspace-and-cli,api,ui-and-serve}.md` and `CHANGELOG.md` under Unreleased. Run `unfurl -i` on each Markdown edit, `make test`, `make checks` and Terminus. Bring findings to Michael under the project's review rules.

## Review

Terminus `1a0932a80839` is `not_clean` on two blocking findings, both vetoed by Michael on 2026-12-24. The review is closed with no further round.

- `batch-list-edit-drops-retained-comments`: the `comments-in-touched-frontmatter` ruling extends to batch edits, including retained list entries.
- `batch-guard-reread-skips-lstat`: the existing best-effort symlink and hash guards stay. No additional checks for filesystem changes during a batch.

## Select all

Michael requested **Select all visible items** while trying the editor. The Queue header now picks across the displayed lanes for both copy and edit. `make test` passed and `make checks` passed all 586 checks in Chromium. The three-item Apply used the header checkbox with Inbox hidden.

Terminus reviewed the follow-up paths only. Reviews `3029829f4445` and `168c080695f2` were clean. The naming and test description advisories were taken. The stage verdict above records the original batch review.
