---
title: read the files
status: built
terminus: not_clean 27917457fcd2
accepted: 2026-11-25
commit: 69229b0
---

- The new export file in `internal/document`.
- `internal/v2/document`: the item, plan, stage and view parsers, and the body scan.
- `internal/v2/model`.
- `internal/v2/workspace`: detection, discovery and load.
- The CLI reads: `ranger roadmap`, `ranger queue`, `ranger needs`, `ranger show <item>` and `ranger flags`, each a plain renderer over the model. In a v2 project `list` names `roadmap` and `queue` and stops, and capture and `state` say they are not built yet. In a v1 project the five new commands name the convention and stop. Registering them reserves their names as first words in every project, which the spec records as the one v1 change. A quoted multiword title reaches capture as one argument. A quoted reserved word on its own still invokes the command.
- `docs/current/v2-convention.md`: the convention as built, written for an agent with a text editor, ending with the paragraph a trial project's `AGENTS.md` carries. It shows `version.yaml`, and the one link form ranger reads, with an example.
- Fixtures: the spec's two rehearsals as testdata trees, the BAAB item with its plan and one stage and the Screeningroom punchlist with its broken-out item.

Acceptance:

- Model tests pin the view ordering in every lane, links in both directions, Needs you, each flag, and each position within Building.
- A plan that lists no stages is not complete and raises no still-Building flag. A plan whose listed stage has no file is not complete either.
- A complete plan with no `mercurius` line reads as all stages accepted. A plan whose unstarted stage is listed ahead of an accepted one reads that unstarted stage as current with no verdict, not the plan's.
- A two-stage plan pins the queue's verdict at each step: the plan's verdict before stage 1 starts, stage 1's while it is current, and none once stage 1 is accepted and stage 2 has not started.
- Every CLI read leaves the fixture tree byte-identical, checked by a whole-tree hash before and after.
- An unreadable `queue.yaml` still yields the roadmap view, and the reverse. An item listed only in the unreadable view is not flagged as in neither view.
- The backticked name of a real item produces no link. A link inside a fenced block produces none, and neither does a reference-style link to a real item.
- A `project:slug` link is shown and never flagged.
- A title-only edit leaves the item in its view and its incoming links resolved, with the mismatch flag raised.
- A checkbox under a `##` heading in the Screeningroom fixture does not change the count.
- One fixture removes an item that a body link, a typed link and a view file all name, and asserts each flag: two on the referring item and one on the view line.
- v1's suites pass unmodified, and a v1 fixture project behaves as before under every v1 command.
- In a v1 project, a quoted multiword title that begins with a new command word is captured, and the same words unquoted reach the command.
- A fixture holding only `version.yaml` and Inbox items, with no view files, is read as v2. A v2 fixture with an item named `roadmap` is read as v2, with that item in its lane. A `.ranger/` directory without `version.yaml` errors, naming the file.
- Symlinks are refused, and the fixture is hostile: a symlinked item directory, a symlinked `index.md` and a symlinked view file each point at real content elsewhere, and none of that content or its names reaches any CLI output. A symlinked `.ranger/` or `version.yaml` is a project error naming it.

