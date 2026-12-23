---
title: Choose the fields in both views
status: built
terminus: clean 369a98a25f66
accepted: 2026-12-23
---

## Stage 3

Deliver [one expression in both views](../design.md#one-expression-two-views) under the [working agreement](../plan.md#working-agreement). Use the [card](cards.png) and [Queue](rows.png) studies as placement references. Rehearse the [trial switch](../plan.md#trial-and-switch).

## One expression

Extend the existing Go lexer in `internal/v2/filter` to recognize one unquoted pipe, including adjacent to a term. Parse the left side with the existing grammar. An empty selection matches everything. On the right accept space-separated display names in written order. Return a located diagnostic for an unknown name, a duplicate or a second separator. A quoted pipe stays text. Quote values containing pipes in generated terms.

Resolve an omitted list to `tags progress curation` and an explicit empty list to no optional fields. The title, Git edge and flags stay independent. Extend the project response with the available display names and the resolved ordered list for the current answer. Keep these with the matching slugs from the same read. Use the same resolution for unfiltered reads, reloads after writes, CLI and saved expressions. Preserve the existing saved-file shape, defaults and guards. A layout alone is a valid saved filter.

Update both CLI list renderers in `cmd/ranger/v2.go`. Honor the ordered fields in `--filter` and `--saved` and retain lane order, title, slug and flag information. Keep a bare command independent of browser defaults. Retain the shared-order notice.

## Work in a view

Update `expression.ts`, `foundation.ts`, `V2Filter.tsx` and `V2Shell.tsx`. Keep a single editable field list after the selection. Only selection text participates in grouping, brackets, click or Alt-click refinement. Keep completion and diagnostic positions correct on both sides, including a collapsed saved selection. Offer display names after the separator. Quote literal pipes in `termFor`. Go still decides what matches.

When selecting a saved layout with no selection, put its fields on the line with room to type before the pipe. Keep no empty brackets. A field edit makes the joined line ordinary savable text. Preserve the working list when the user removes a narrowing term or returns from an item. Explicit clear resets selection and layout. Keep the expression in the existing `filter` address. Keep each view's working expression and default independent, including in Mega.

In `V2Surfaces.tsx` use the ordered names for cards, their drag overlay, Queue headers, rows and lane spans. Use the existing tags and compact slot values. Keep each list value separately selectable. Display checked counts on cards, open counts in Queue, stage progress where available and the Queue verdict. Expand requests on cards, show them in full in Queue. Keep narrow views, the red Git edge, slate drop indicator and visible-neighbor placement working.

Keep the ordered fields, selection and lanes together in the displayed `Shown` snapshot. Use that snapshot in `useViewDrag` through the overlay and drop, including a second drag while the first awaits filtered results. Preserve the updated item and order guards from a successful write. A delayed answer must never apply a new layout to an old selection.

## Try it

- Compare the design's saved examples across CLI, standalone and embedded views. Check no pipe, a bare pipe, `| milestone`, `| milestone tags`, selection with no matches, hidden Inbox, a repeated field and a missing slot. Change one default and verify the other view's working text survives.
- In the copy declare `source` and give an item the value `review|rehearsal`. Use completion and a click to produce `source:"review|rehearsal"`. Narrow an OR, Alt-click, save and reopen. Verify the literal value, selection and display order all survive the URL and saved file.
- Choose Compact, change only the right side, save under a new name and return to Compact. Repeat without saving, add and remove `tag:story`, visit an item, follow a link, use Back and try Save on a linked item. Check that the working list survives until Compact is selected again. Exercise a late answer and a write while filtered.
- Drag in each view with a hidden neighbor and a reduced field list. Clear the filter and check the full order. Try a card with expanded requests, a single-column Queue and a dirty drop target in both browsers.
- Delay the filtered read after a successful drop with a custom field list. Begin a second drag before releasing that read. Check the same fields and visible rows throughout the drag, then check the second placement on disk.
