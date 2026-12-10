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

The states are `inbox`, `horizon`, `pending`, `building` and `evaluating`, and an item whose state cannot be read is in the Inbox. A `Kind` is `epic`, `story`, `defect` or `punchlist`, and is a label only. A `Target` is a link's far end: a slug with an optional project, split from `project:slug` at the first colon. A link carries a `Relation`: `includes`, `requires`, `blocked_on`, or `body` for a link found in the prose.

`ComputeProject` takes the items, the set of directories under `docs/future/`, and the two views' memberships. It returns everything both renderers show: each view's lanes, an `ItemSummary` per item, the Needs you list and the flags.

- **Lanes.** Each view has its own lane order, in `viewLaneOrder`. The roadmap's is lifecycle order, because its lanes are columns. The queue's is evaluating, building, pending, horizon, inbox, so work ready for evaluation appears first. Horizon and Pending keep the view file's order. Building and Evaluating put items that need you first, then sort by `since` newest first, undated last, then by slug. The Inbox holds every inbox item in both views, listed or not, by `created` then slug. The first occurrence of a slug in a view wins.
- **Progress.** `BuildingProgress` says where an item's plan stands, as a `Position`: no design, designing, plan in review, ready to hand off, no stages, a current stage with its number and status, or complete. It follows the plan's ordered stage list, and a listed stage that is missing or unreadable holds its place as not started. The `Verdict` shown is the plan's `mercurius` value until a stage has started, and the current stage's `terminus` value after.
- **Needs you.** A `Need` is a request line on an item or a stage, or a stage that is built and not accepted.
- **Flags.** A `Flag` belongs to an item or to a line in a view file. The kinds are `malformed`, `slug-mismatch`, `still-building`, `missing-link`, `missing-view-item`, `in-neither-view`, `missing-stage`, `unlisted-stage`, `unreadable-plan` and `unreadable-stage`. `in-neither-view` is raised only when both views were readable, and a link into another project is never flagged.
