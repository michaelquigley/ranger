---
title: Save searches in the header
status: built
terminus: not_clean 71b9d0153ad0
accepted: 2026-12-21
---

Let the operator name the current search and reopen it from the project header on any v2 page. Save the text and every selected filter. Use the Search page and criteria from stage 1 so a shortcut shows current matches each time it opens.

Store the named searches under `docs/future/.ranger/` with the project. Document the file format in the v2 convention and use Ranger's existing guarded, surgical write pattern.

## Hands-on acceptance

Run the [Hover bugs rehearsal](../index.md#hands-on-acceptance). Also open a second checkout containing the committed saved-search file. The header shortcut there should restore the same text and filters and show matches from that checkout.

Save **Hover bugs** and then a second shortcut. Change the query text, clear the kind filter, and save again as **Hover bugs**. Reopen it and check that it restores the new text and cleared filter. The header should still show one **Hover bugs** in its original position, followed by the second shortcut.

Click × on a shortcut from Queue and check that Queue stays open. Open another shortcut by its name and click its ×. The current query, filters and results should still be visible.

## Build facts

- **Save search** stores the current text and all four filters in `.ranger/searches.yaml`. The file uses one named entry per line in header order. A save checks the file version and revises or appends a single entry. An unreadable file reports its error on Search while live lookup stays available.
- Chromium reopened **Hover bugs** from Queue with `hover` and Kind `defect`. Changing **Hover crash** to `story` returned to the same search with only **Hover lag** left.
- After adding **Keyboard triage**, a same-name save changed **Hover bugs** to `drag` and cleared Kind. It kept one shortcut in the original position and preserved the hand-written key, spacing, comments and neighboring lines byte for byte. Back and Forward restored each shortcut's controls and results. The shortcuts also opened from Roadmap, Queue, Needs you, Flags and an item page.
- A second disposable checkout read the committed shortcuts and found its own **Drag preview** item. **Keyboard triage** restored Tag `triage` even though that checkout had no item with the tag. It showed zero results, and clearing Tag revealed **Focus rings**.
- `make test` passed, including 155 frontend tests, the Go suite and `go vet`. The Go tests also cover stale file versions, multiline criteria, names beyond YAML’s key limit and CRLF preservation.
- Chromium removed a middle shortcut from Queue, the active shortcut from Search, and the last shortcut from the header. Each click kept the URL and browser history in place. The active query, all four filters and the result stayed visible. A concurrent hand edit produced `searches_conflict`, preserved the hand edit and refreshed the header. Removing the final shortcut left an empty file.

On Ranger, open **Search**, enter `download approval` and select Tag `spike`. Use **Save search** and name it **Harness approvals**. Go to Queue and click **Harness approvals** in the header. The text and tag should return with **field notes from mega's roadmap** in the results.

![The two saved shortcuts in the disposable project's header, with Keyboard triage open and all four filters restored](save-searches-in-the-header.png)

## Terminus

Run `4031625cfed1` caught a multiline criteria map that could be split by an append and a same-name update that reformatted the key and spacing. The writer now verifies the criteria on one physical line and patches only their bytes. The client reference now lists `saveSearch`. Run `a014396306dc` was `clean` and caught the YAML key-length limit as an advisory. New names whose quoted keys exceed that limit are refused before anything is written.

Run `a359026d8212` returned `not_clean`. The `v2-line-spans-drop-unrelated-yaml` blocker covers two existing mixed-line-ending cases. The state-change case repeats the [December 7 veto](../../../journal/2026-12-07.md#structured-editor-stage-1-terminus-round-4). Michael deferred the Queue case, where removing the last entry can also remove a standalone comment after a bare carriage return. The reproduction is in the [line-ending follow-up](../../yaml-line-breaks-and-patch-spans-disagree/index.md#queue-reproduction). The capitalization advisory in the saved-search loader comment was corrected after the run.

Run `71b9d0153ad0` reviewed the shortcut removal changes and returned `not_clean` with two repeat findings. `v2-line-spans-drop-unrelated-yaml` is covered by the state-change veto and Queue deferral above. `v2-delete-removes-nested-git-state` repeats the item Delete finding about removing a nested checkout's Git history, which Michael deferred on December 7. [December 7 review notes](../../../journal/2026-12-07.md#structured-editor-stage-1-terminus-round-3)
