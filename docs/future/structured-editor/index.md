---
title: structured editor
state: evaluating
since: 2026-12-10
created: 2026-11-30
kind: story
---

rather than just showing raw yaml frontmatter in the capture interface and the item editor... it would be really helpful if we could offer a structured editor interface... dropdowns for `kind`, etc.

see [improved-capture (metadata)](../improved-capture-metadata/index.md)

## Editing an item

The pencil on the item page opens the structured editor. From there, “Edit raw Markdown” opens the full `index.md`, including its frontmatter and body.

Keep quick capture to a title and an optional body. When the operator edits a new or existing item, show kind, tags, subsystems and milestone even when those fields are empty. Kind offers the four convention values. Tags and subsystems allow several values each. Milestone allows one.

A project can declare suggested tags, subsystems and milestones under `docs/future/.ranger/`. The operator can also type a value directly. For example, if the project lists `cli` and `ui` as subsystems, typing `daemon` saves it on the item and shows a quiet “item only” label in the editor. Adding `daemon` to the project list later clears that label on the next read. Saving an item only updates the item.

Show the label only when the project has declared a list for that field. Projects declare their lists in `docs/future/.ranger/metadata.yaml` under `tags`, `subsystems` and `milestones`.
