---
title: filters and search on the v2 pages
kind: story
state: evaluating
since: 2026-12-21
created: 2026-11-30
---

Bring filtering to the v2 roadmap and queue: by kind, tag, subsystem and milestone, a search over titles and bodies, and named searches the operator can reopen from the project header.

## why

v1's board has all of this and the v2 pages have none. It was left out of the first build to see which lenses the two views still need once membership does some of the work.

## Search scope

Searching from Queue or Roadmap looks across every item in the current project by title and body, including items in neither view. An operator can look up an idea without remembering where it was placed.

Search has its own page in the project header. The URL carries the query, for example `/p/ranger/search?q=queue`. Back from an item and reload on the Search page both restore the query. When an item trail starts in Search, a successful Save or Delete returns to that query with fresh results, even after following a link to another item. If an edit removes the matching text or the item is deleted, it drops out of the results.

## Matching and metadata

Text matching ignores case and word order. Every query word must occur in the title or body of the same item. Words can match across the two fields. Show title matches first and include a short excerpt when the body explains the hit.

On the Search page, the operator can also look up items by kind, tag, subsystem and milestone. These filters work on their own or together with text. For example, selecting kind `defect`, subsystem `ui` and milestone `v0.1.x` finds matching items even with an empty search box. Typing `hover` then narrows those results by title and body. Kind covers item types such as `story` and `defect`, while tags cover project labels such as `spike`.

## Saved searches

From Search, give the current search a name to add it to the project header. Selecting that name from any v2 page in the project opens Search with the saved criteria and runs it against the current items.

A named search saves the query text and every selected kind, tag, subsystem and milestone filter. Saving again under the same name replaces the saved criteria in place and keeps the shortcut at its current position in the header. For example, reopening **Hover bugs** restores both the text `hover` and the kind `defect`. Store named searches with the project under `docs/future/.ranger/` so committing them makes the same header shortcuts available in other checkouts.

## Hands-on acceptance

Search for `hover` with kind `defect` and save it as **Hover bugs**. Go to Queue and reopen **Hover bugs** from the header. Check that both the text and the kind are restored. Open a matching item, change its kind to `story`, and save. Search should reopen with the same criteria, and the edited item should drop out of the results.
