---
title: Save searches in the header
---

Let the operator name the current search and reopen it from the project header on any v2 page. Save the text and every selected filter. Use the Search page and criteria from stage 1 so a shortcut shows current matches each time it opens.

Store the named searches under `docs/future/.ranger/` with the project. Document the file format in the v2 convention and use Ranger's existing guarded, surgical write pattern.

## Hands-on acceptance

Run the [Hover bugs rehearsal](../index.md#hands-on-acceptance). Also open a second checkout containing the committed saved-search file. The header shortcut there should restore the same text and filters and show matches from that checkout.

Save **Hover bugs** and then a second shortcut. Change the query text, clear the kind filter, and save again as **Hover bugs**. Reopen it and check that it restores the new text and cleared filter. The header should still show one **Hover bugs** in its original position, followed by the second shortcut.
