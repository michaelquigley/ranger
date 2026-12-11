---
title: Search the project
status: built
terminus: not_clean a30b2cb195cf
accepted: 2026-12-11
---

Add Search to the v2 project header. Search all current project items, including those in neither view. Follow the [story's matching rules](../index.md#matching-and-metadata) for text, result order and excerpts. Let the operator select kind, tag, subsystem and milestone with or without text. Include values already used on items, including hand-entered values.

Keep the text and selected filters in the Search URL. Extend the existing item return trail to carry that URL. Back and reload restore the search. A successful Save or Delete from an item trail that started there returns to current results for the same criteria.

## Hands-on acceptance

From Queue, open Search and look for a phrase remembered from an item's body. Check that the excerpt explains the match. In a disposable project, include a matching item in neither view. Select a metadata filter, open that item and go Back. Reload and check that the text and filter are still there. Open the item again, edit it so it no longer matches, and save. The same search should reopen with the remaining matches. Try a filter on its own as well.

## Build facts

- Search uses the same current project payload as Queue and Roadmap. Each of the four metadata controls takes one exact value from the project’s items. Query changes update results as you type and take one history step per continuous edit.
- Chromium found **Unplaced entry** in neither view using `THRESHOLD Bronze` with Kind set to `defect`. Back, Forward and reload restored the search. Editing its body removed it from the returned results. Saving a second item after following a Markdown link and reloading also returned to the same search. Confirming Delete on another linked item returned there with that match gone.
- A tag-only search kept its selected tag after the editor removed its last use. Clearing it and selecting a tag typed in the editor worked alongside subsystem and milestone filters. A delayed project poll started before Save could not restore a stale match after the return to Search.
- `make test` passed, including 155 frontend tests, the Go suite and `go vet`.

On Ranger’s own roadmap, open **Search** from **Queue**, type `download approval`, and set **Tag** to `spike`. Expect one result, **field notes from mega's roadmap**, with an excerpt about approval to download harness builds.

![Search on Ranger’s roadmap with the query download approval and the spike tag selected](search-the-project.png)

## Terminus

Run `a30b2cb195cf` returned `not_clean` with two blocking findings. Both match earlier operator decisions.

- `delete-removes-nested-git-state` matches the [December 7 deferral](../../../journal/2026-12-07.md#structured-editor-stage-1-terminus-round-3). A confirmed item Delete can remove a nested checkout and its Git history. The recommendation is to keep the `.git` name check in the separate Delete work.
- `metadata-edit-drops-unchanged-entry-comments` matches `comments-in-touched-frontmatter` in [mercurius.yaml](../../../../mercurius.yaml). Changing a tag or subsystem list can remove a comment on a retained entry. Michael accepted comment loss inside the edited field.
