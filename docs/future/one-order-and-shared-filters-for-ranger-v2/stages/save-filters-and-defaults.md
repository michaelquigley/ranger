---
title: Save filters and defaults
status: built
terminus: not_clean 458f30eea359
accepted: 2026-12-22
---

## Stage 3

Complete [working in a view](../design.md#working-in-a-view) and the [trial conversion rehearsal](../plan.md#switching-the-trial). Start from stage 2's evaluator and URL behavior.

## Files and commands

Use the design's `.ranger/filters.yaml` mapping. Keep one name and one single-line expression per line under `filters`, in display order. Under `defaults` use optional `roadmap` and `queue` keys naming a filter. A missing or empty file has no entries or defaults. Use unique case-sensitive names without surrounding whitespace. Reserve Everything for the implicit clear action. Require a valid expression for a save. A hand-written invalid expression stays editable with its diagnostic. If the default names a missing filter or one with an invalid expression, open Everything and explain the problem. Leave the file untouched.

Use the former named search code in `internal/v2/document` and `workspace` as the reference for guarded save and removal. Adapt it to both nested mappings. Patch only affected lines by hand. Preserve unrelated bytes, spacing and standalone comments. Removing the last child must leave a readable file. A malformed structure disables filter writes with a repair message. Keep ordinary filtering available.

Expose entries, defaults, diagnostics and one file version through the project read. Add guarded project-scoped operations for save, rename, remove and setting or clearing one default. Same-name save replaces in place. Reject a rename collision. Rename updates both referring defaults and removal clears them in the same guarded write. On conflict refresh the definitions and retain the working expression. Add `--saved` to both CLI views, exclusive with `--filter`. Resolve by name, fail clearly on an unusable selection, and leave bare commands unfiltered.

Follow the existing saved-search removal pattern. Send the name and expected version in a POST to `/projects/{project}/v2/filters/remove` under the API base. Mega forwards POST both locally and through central. Neither route forwards DELETE.

## Working state

When the save or rename form opens, keep the version of `filters.yaml` shown at that moment, including the absent-file version. Submit with that version even if a poll has refreshed the definitions. On conflict, keep the working expression and let the operator reopen the form against the refreshed file.

On first open without explicit criteria, resolve the view's default once. Use the URL to retain the effective expression even for Everything. Keep the selected name, original expression and refinements separately while editing. A changed or removed saved definition must leave the operator's current expression intact. If its name no longer describes it, show the ordinary expression. Keep one filter foundation and AND it with the grouped refinements. Save the result as a standalone expression. Use brackets as typography, expand on click, detach on edit. Give each name a menu for rename, removal and independent default choices. Keep saved choices shared between views and the active selection local to each.

## Rehearse

Save Direction, add an extra term and save under a new name. Edit Direction. Verify the new filter still finds the same work. Set both defaults, change one and check the other view's filter. Rename and remove a default used by both views. Exercise a second checkout with different items, a missing default target and an unreadable file. Check exact bytes after each write.

Open Save Filter and type Triage. Add Triage on disk with a different expression. Wait until the browser shows the new entry, then submit the open form. Expect a conflict. Verify the hand-edited file is byte-identical and the operator's expression is still in the filter bar.

In the browser, set Direction as Roadmap's default on a project where it selects only some items.

1. Open the bare Roadmap URL in a fresh tab. Expect Direction and its matches.
2. Clear to Everything and reload the URL with `filter=`. Expect every item, even though Direction remains the default.
3. Hand-edit Direction to contain an invalid expression in valid YAML. Open the bare URL in another fresh tab. Expect Everything and a diagnostic naming Direction. Confirm the expression is still available for repair.

In `checks/host.html` follow Mega's `openRanger` behavior. Remember each project's fragment and `history.state` together. When reopening that project, restore both with `pushState` and dispatch `popstate`. Leave the contents of the saved state to Ranger.

In `checks/embed.mjs` open an item from a view with a saved filter and a refinement. Leave for a conversation mid-edit and reopen the project through the host's button. Save once. Assert that the original view returns with both criteria and fresh results. Show Michael the trial conversion on the copy, the remaining Mega coordination and the [shared gate](../plan.md#working-agreement) results.
