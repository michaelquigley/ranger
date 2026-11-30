---
title: gestures below the UI
status: built
terminus: clean 492c8d4638fa
accepted: 2026-11-30
commit: 9067173
---

Each gesture follows v1's shape: load fresh, verify the guards, compute the minimal bytes, write, and report a partial failure plainly.

- **Capture.** `<slug>/index.md` with v1's skeleton, no-clobber on the directory. CLI capture drafts a `.capture-` temp in `.ranger/` and finalizes as v1 does, with the same four outcomes.
- **State.** Patch `state`. Patch `since` to today, or insert it directly after `state` when absent. One file, and never a view file, so a move back to Inbox leaves the item's lines in the view files. Setting the state an item already has writes nothing.
- **View edits.** Add at a position, move, and remove. Remove takes out every line that names the slug. A position is an anchor: before a named slug, after one, or the end. A move within one lane then never reorders another lane's members. One line moves, and comments and every other line survive. An absent view file is created under the absent version.
- **State and place.** A drag across lanes that also places writes the item first and the view second. A drag out of Inbox always places: the item joins the view it was dragged in at the drop position, and a line that view already holds for it moves there. When the destination lane takes no position, as Building and Evaluating do not, a line the view already holds stays where it is and a new one is appended at the end.
- **Save content.** `index.md` verbatim under its hash, with no side effects.
- **Delete.** Remove the item's directory and its lines in both view files, under the `index.md` hash and both view versions. Other items' links are left alone.
- **CLI.** Capture and `ranger state <slug> <state>` work in a v2 project.
- **API.** A mutation for each gesture, carrying the expected hash and view versions and returning the fresh project payload. Conflicts are typed as in v1, with a reason for a view conflict.

Acceptance:

- Composite-gesture tests run against the whole tree: exact bytes for the changed files, everything else byte-identical.
- A state change leaves both view files byte-identical, a move back to Inbox included. Repeating an item's current state on a later day leaves the whole tree byte-identical.
- A drag out of Inbox adds one line to the view it was dragged in and leaves the other view file byte-identical.
- A move changes one line's position and nothing else.
- Removing a view's last entry leaves a file with no entries and its comments intact. A write to a flow-style view leaves it one slug per line.
- A stale hash or version refuses with nothing written.
- Deleting an item that holds a design, a plan, stages and an image removes all of it and nothing outside it.
- No write path passes through a YAML encoder.

