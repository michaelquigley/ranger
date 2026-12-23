---
title: Read and act on an item
status: built
terminus: not_clean df337d6507ed
accepted: 2026-12-23
---

## Stage 2

Deliver [the item page](../design.md#reading-and-editing), [prose links, punchlists and curation](../design.md#what-the-text-tells-us) under the [working agreement](../plan.md#working-agreement). Make progress and requests available to both views before stage 3 lets a filter choose them.

## Links and documents

Remove v2's built-in `includes`, `requires` and `blocked_on` from item binding, model, wire contract, CLI and browser. Leave the original bytes alone on unrelated writes. Exercise the hand conversion in the trial copy. Keep body discovery in `document/body.go` and incoming links in `model/project.go`. Resolve local targets against the complete project, including items hidden by a filter. Show each linked item with its lane, coalescing repeats within each direction. Keep ordinary prose clickable at every mention. Preserve missing-target flags, file links and the current boundary for other projects.

Use the [item study](item.png) and [stage study](plan.png) for `V2ItemPage.tsx`. Keep the pencil, raw editor and delete confirmation. Put optional metadata under details and actual requests near the title. Open on the overview. Offer Design when present. Keep Plan available for a plan, a plan error or any stage files. Show shared text when available or the selected stage, alongside the ordered list and its review and acceptance facts. Preserve unlisted files and diagnostics. Keep source access read-only for the supporting files. Retain each document's own base for relative links.

Use the existing targets in `markdown.ts` and the item route. Ensure a link into a design, plan or stage selects that document even on initial load. Preserve project prefixes, Back, the item visit's return filter and the selected document across polls. Keep held drafts intact. The studies show earlier data. Use tags and show the current lanes on links.

## Punchlist

Extend the Go prompt scan to return eligible task markers with source positions and checked state. Use those same markers for totals and toggles. Account for the frontmatter and line endings when mapping the Markdown renderer's source lines to the body. Use list context to distinguish an indented subtask from a code example. Ignore indented and fenced code. Match by source position, never by label or by counting rendered checkboxes. Keep examples and supporting checklists outside the gesture.

In the project-scoped v2 API, give the item page the markers from its detail read. A toggle supplies the item hash, the marker's position and the desired checked state. In the workspace verify the item and marker against a fresh read, patch the one byte between brackets and use the existing guarded write. Retain all other bytes, including CRLF. On success stay on the item and refresh its detail and the project. Show a conflict on a stale gesture. Never replay a click against another revision.

## Progress and curation

In `model/project.go` and `progress.go`, derive recorded progress from the ordered plan in any lane. Keep the current stage selection and broker verdict rules. Leave a plain item without a plan or checklist quiet. Drop the “no design yet” placeholder. Gate both `is:ready` in `filter/vocabulary.go` and the still-building flag explicitly on Building. Keep acceptance dates and review verdicts distinct. Carry the result through summary and detail, `ranger show`, list output, `v2.ts` and `V2Surfaces.tsx`.

Use `itemNeeds` for `has:curation`, `no:curation`, the card count, Queue text and item requests. Keep Needs you, `ranger needs` and `is:awaiting-acceptance` working. Link requests and the current stage to their source. Add expandable flag reasons. Make these controls work without starting a drag or navigating to the wrong document.

## Try it

- Link twice to a hidden sibling, including once below a heading. Follow the link and return, then inspect the backlink. Open a plan and a stage directly from the embedded app. Edit the stage on disk and observe the refreshed text with the same document selected.
- Follow the working agreement link at the top of this brief. It must open the shared plan. Landing on the exact heading can wait if it needs a routing change.
- Follow a request to an unlisted stage with no `plan.md`. Expect the selected stage's text and request.
- In a CRLF file put a standalone four-space-indented code example before two identical tasks, with prose between the tasks. Nest a third task four spaces under the second bullet. Include a fenced example and a task under `## Notes`. Expect three toggles and three counted tasks. Click the second and the nested task separately, compare bytes and check both counts. Try a stale click after inserting a line on disk. Complete the last task and check the lane.
- Move an item with a built stage, a verdict and an explicit request from Building to Evaluating. Expect the same progress and requests. Accept the stage on disk. Only the acceptance request goes away. A fully accepted plan gets the still-building flag only in Building.
- Show an unstarted plan with a `ready_to_build` verdict in Pending, then Building. Both show the verdict. Only Building says “ready to hand off” in the CLI and browser and matches `is:ready`. Apply the lane rule when deriving the status so both renderers agree.
