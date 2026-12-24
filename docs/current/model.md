---
title: the domain model
created: 2026-07-14
---

# the domain model

`internal/model` is ranger's pure domain layer: types and functions with no I/O, no bytes, no rendering, no transport. Everything here is testable as pure functions, and is — the ordering and flag semantics of the convention live entirely in this package's test suite.

## states

`State` covers the five lifecycle states; `LaneOrder` fixes the canonical presentation order: inbox, horizon, researching, building, evaluating. `ParseState` accepts exactly those five strings and nothing else. The lifecycle ends at evaluating — there are no terminal lanes (design change 2026-07-18, retiring v1's `done`/`dropped`): an item is a prompt, and a realized prompt is deleted with its information synthesized into the project, exactly as a realized spec leaves `docs/future/`.

## the slug rule

The rule lives in `internal/slug` as `slug.FromTitle`, shared by both conventions, the config and the server. `model.Slug` is the v1 entry point and passes straight through to it. `Slug(title)` implements the convention's ASCII-mechanical rule over code points: map `A`–`Z` to `a`–`z`; keep `a`–`z`, `0`–`9`, space, hyphen; discard every other code point; spaces become hyphens; hyphen runs collapse; hyphens trim from the ends. The spec's normative vectors — `Retry Semantics (v2)` → `retry-semantics-v2`, and `naïve K-scale` → `nave-scale` with the Kelvin-sign discard asserted — are pinned in the tests. A title that reduces to nothing returns the empty string; the caller decides what that means (hand-picked filenames, capture instructions).

## flags

`Flag` carries a `FlagKind` and a diagnostic: `FlagMalformed` for schema-table failures, `FlagFilenameMismatch` for a filename that isn't the slug of its readable title. `MismatchesSlug(filename, title)` owns the mismatch decision, including the exemption: a title whose slug is empty legitimately carries a hand-picked filename and never flags, under any name.

## the board computation

`ComputeBoard(cards, order)` is the one place the ordering semantics live. Input is a set of `CardInput` classifications (filename, readable state or unreadable, valid created date or absent, title, flags) plus the parsed `order.yaml` lane lists; output is lanes in lifecycle order plus a disposition for every order entry.

The evaluation runs in the spec's fixed order:

1. **Discard invalid entries.** An entry naming a nonexistent file is prunable unconditionally. A lane-mismatch entry is prunable only with positive evidence — the card exists and parses with a valid, *different* state. An entry for an existing card whose state can't be read is retained.
2. **Effective lanes.** An unreadable-state card belongs to inbox for all ordering purposes. Its retained entry in inbox participates normally — it actively ranks the card. Its retained entries in any other lane are *inert*: held on disk, participating in no duplicate resolution, shadowing nothing.
3. **First-occurrence-wins** runs among the surviving, participating entries; later duplicates are prunable.
4. **The unranked tail** — cards in the lane absent from its surviving list — sorts `created` ascending, then filename ascending, with undated cards after every dated card, by filename.

Each lane reports `RankedCount`, so consumers know where the ranked prefix ends without inferring it. The dispositions (`EntryActive` / `EntryInert` / `EntryPrunable`) are a report: the workspace layer uses them for opportunistic pruning on its next order write; the model never decides when to prune.

## the v2 model

`internal/v2/model` is the same kind of package for the v2 convention: pure functions over what the workspace loaded, with no files, rendering or wire types. It imports nothing from `internal/model`.

The states are `inbox`, `horizon`, `pending`, `building` and `evaluating`, and an item whose state cannot be read is in the Inbox. A `Vocabulary` is the suggested tags and the declared `Slot`s, and `Over` lays a project's on the shared one. An item's `Slots` hold its readable values by name, a list whichever shape is declared. Its `Tasks` are the prompt's checkboxes with their places in the file, and `Checklist` counts them. Its `BodyTargets` are the slugs its prose links to. An `ItemSummary` lists the links out of an item and into it by slug, resolved against the whole project.

`ComputeProject` takes the items, the set of directories under `docs/future/`, and the order file's entries. It returns everything both renderers show: the lanes, an `ItemSummary` per item, the Needs you list and the flags.

- **Lanes.** Every item is in the lane of its state, once. The lanes are computed once and presented in two sequences, in `viewLaneOrder`. The roadmap's is lifecycle order, because its lanes are columns. The queue's is evaluating, building, pending, horizon, inbox, so work ready for evaluation appears first. In every lane the ranked items come first, by the first order entry that names each. The rest follow by date: `created` oldest first in Inbox, Horizon and Pending, `since` newest first in Building and Evaluating, undated last, then by slug. Needs and stage progress have no part in it.
- **Progress.** `ItemProgress` says where an item's plan stands, in any lane, as a `Position`: plan in review, planned, ready to hand off, no stages, a current stage with its number and status, or complete. An item without a readable plan has none. A plan whose verdict is `ready_to_build` and whose stages have not started is ready to hand off in Building and planned elsewhere. The lane is read here, so every renderer agrees. It follows the plan's ordered stage list, and a listed stage that is missing or unreadable holds its place as not started. The `Verdict` shown is the plan's `mercurius` value until a stage has started, and the current stage's `terminus` value after.
- **Needs you.** A `Need` is a request line on an item or a stage, or a stage that is built and not accepted.
- **Flags.** A `Flag` belongs to an item or to a line in the order file. The kinds are `malformed`, `slug-mismatch`, `still-building`, `missing-link`, `missing-order-item`, `missing-stage`, `unlisted-stage`, `unreadable-plan` and `unreadable-stage`. `still-building` is raised only in Building.

### filters

`internal/v2/filter` reads a filter expression and tests items against it, with the same rule as the model: no files, no wire types. `Parse` runs once against the project's vocabulary and returns an `Expression` or an `*Error` with a one-based character column. The first `|` outside quotes ends the selection, and the field names after it become `Expression.Fields`, in order. Lane options go in `Expression.Hide` as `empty` or `inbox`. They have no effect on `Match`. With no `|` the fields are `Standard()`, and with nothing after it they are empty but not nil. `Match` takes an item's model facts, its Markdown body and its computed summary.

`vocabulary.go` holds every name Ranger gives a filter. Two tables hold what can be selected by, and the project's slots join them as fields after the core `state` and `tag`. A `field` gives an item's values, and brings `name:value`, `has:name` and `no:name` with it. `state` answers `name:value` from the lane and the other two from the item's own `State`. A `condition` is a `has:` or `is:` question with its test. `Fields` and `LaneOptions` list the fields and lane options that can follow the `|`, and `Standard` the ones shown without it. Those are lists of their own, because what is selected with `tag:` is shown as `tags`. The parser, the messages for an unknown name and the completion list from `Terms` all read from there, and so does `Reserved`, which names what a slot cannot be called. Adding or renaming something to select by is one line and its test. The browser takes its completion lists from the project. It renders the lane options and special fields itself.
