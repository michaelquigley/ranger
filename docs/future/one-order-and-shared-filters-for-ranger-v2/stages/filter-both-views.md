---
title: Filter both views
status: built
terminus: clean a657c900dcb7
accepted: 2026-12-22
---

## Stage 2

Deliver [expressions](../design.md#the-expression) through CLI, standalone and embedded views. Follow the [shared gates](../plan.md#working-agreement). Use live expressions only during this stage. Retire the Search page, old saved-search controls, criteria payloads and endpoints together. Leave old files on disk. Report the temporary gap in saving filters at handoff.

## Selection

Give `internal/v2` a pure Go filter package. Parse once per expression and evaluate against each item's model facts, Markdown body and computed summary. Keep file loading and HTTP outside. Expose the searchable names from one vocabulary so completion and diagnostics agree. Use the design's precedence and support quoted field values. Double quotes group a phrase and allow escaped quotes and backslashes. Match text by case-insensitive substring, collapsing whitespace as Search does. Match field values exactly. Uppercase AND and OR are operators, quoted words are literal. Empty input selects everything.

Use effective state and the other fields in the design. A list matches any member. Presence means a usable nonempty value. Use the existing design flag, parsed plan, item flags, ready-to-hand-off progress and acceptance needs for the five derived tests in the design. Add tests before extending that vocabulary. Report a syntax error or unknown field or condition with its location. A known field with no matching value is a valid empty result.

Add `--filter` to roadmap and queue in `cmd/ranger/v2.go`. Filter the lane output after ordering, retaining the whole project for links, flags and progress. Return an error on a bad expression.

## Browser

Add an optional expression to the project GET. Return matching slugs or a filter diagnostic alongside the complete project from the same snapshot. Expose completion choices from the full collection. The embedded convention probe relies on 400 meaning wrong convention. A bad expression must still return the project. Keep the complete lanes and item map for placement, links and details. Filter only the displayed lanes, with visible and total counts. Do not sort by text relevance.

Keep the Inbox heading visible in both views whenever the full Inbox contains items. If the filter hides all five captures, show `Inbox  0 of 5` with no cards or rows. Queue can still omit a genuinely empty Inbox outside a drag.

Carry the active expression through `V2Shell` reads and polling. Reject stale responses across expression changes, writes and newer reads. After a successful mutation with an unfiltered project response, refresh matches for the current expression before showing filtered lanes again. Keep the input mounted through editing. Keep invalid text visible with its diagnostic and withhold stale results. Keep the editor's existing draft protection.

Replace `V2Search.tsx` and its route with a shared plain input on Roadmap and Queue. Offer completion and click or Alt-click on metadata. Group an existing OR before appending a term. Use `filter` in the URL, including an explicit empty value for Everything. Preserve each view's working filter in the mounted project. Direct URLs and history take precedence. Keep one history step per continuous text edit. Carry the full route through `nav.ts`, `where.ts` and the item return trail. Keep host prefixes, hidden polling and project isolation intact.

Scroll restoration is optional. Try keeping offsets in the mounted shell for Queue, the board's horizontal scroll and each lane's vertical scroll. Restore once on return after the matching rows or cards render. If this needs retries, persistent storage or extra coordination with polling, skip it and say so at handoff.

## Rehearse

Compare CLI and browser on the same fixtures for phrases, combined fields, absence, precedence, malformed input, derived conditions and no matches. Check that `"OR"` matches literal text and `alpha OR beta` matches either term.

Give one fixture item `tags: ['C++ & #review']`. Run `ranger queue --filter 'tag:"C++ & #review"'` and enter the same expression in embedded Queue. Check that the host fragment and the project GET both decode to the original expression. Open the match and return with Back. Compare the matching slugs with the CLI before and after the visit.

In both views use real pointer drags to exercise the two filtered drops in the design. For the drop before Charlie, drag Delta over Charlie's lower half, then cross the midpoint without releasing. Check that the indicator moves from the bottom edge to the top. Release there, clear the filter and reload. Expect Alpha, Bravo, Delta, Charlie. Repeat from the original order, dropping after Alpha, and verify the distinct order after reload. Repeat without an order file.

Drop on another lane's background or header with some of its items hidden, then with all hidden. Clear the filter each time and verify the state change preserved the order file byte for byte. Check a state filter that excludes the moved item after the drop.

With five captures in Inbox, apply `-state:inbox` in each view. Verify the Inbox heading shows 0 of 5 without starting a drag. Clear the filter and check that all five captures return.

In each view start with Alpha, Bravo, Charlie. Hide Bravo and drop Charlie on the lower half of Alpha. The visible order stays the same. Clear the filter and reload. Expect Alpha, Charlie, Bravo. Repeat the same placement and verify the order file stays untouched.

Switch views, open a matching item, follow a link and go Back. Change a match and Save, then try Delete in a disposable project. Confirm the same filter and fresh results. Test a late read and a rapid edit. Replace the old Search exercises in the standalone and embedded checks with these workflows. Stage 3 restores saved shortcut coverage.

If restoring scroll, try an overflowing Queue and Roadmap lane on a narrow board. Delay the filter response until after navigation and check the offsets on return.
