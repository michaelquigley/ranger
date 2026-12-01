---
title: the document layer
created: 2026-07-14
---

# the document layer

`internal/document` owns everything byte-shaped. One discipline governs it: dd/yaml.v3 read, hand-built writes — no ranger write ever passes through a YAML encoder, because a decode-and-encode cycle is exactly the reformat the surgical-edit commitment forbids. Operator-authored files (items, order.yaml) are patched surgically, line by line; the tool-rendered filters file is re-emitted whole, still by hand-built strings. `gopkg.in/yaml.v3` is imported here and nowhere else, for the read-side node pass.

## the two-pass parse

Both document kinds parse the same way. Pass 1 decodes the whole YAML block into a `yaml.Node` AST — purely syntactic, so duplicate keys inside unknown material don't trip it; a failure here is malformed (item) or unreadable (order.yaml). Pass 2 works on that AST, never re-parsed text: top-level keys are walked, duplicates are detected among *claimed* keys only, and each claimed field's value node decodes into plain values — aliases resolve against the full tree, so a `tags:` or lane list aliasing an anchor defined under an ignored key reads exactly as any YAML reader would read it. Scalars decode as their source text (the claimed fields are all string-shaped, and source text is what shape validation must judge); `dd.Bind` validates each field's shape independently. Unknown material is skipped entirely — its duplicates and anchors are never disturbed, and it can never be promoted to malformed.

A hand line-scanner does the one job only it can: the key → line-range map for surgical write spans, trimming trailing blank and comment lines so a rewrite never swallows a neighbor's comment.

## items

`ParseItem` always returns a document — malformed is a verdict, not a blackout. The frontmatter fence splits by hand (`---` open, `---` or `...` close, body preserved verbatim); each claimed field decodes and validates independently, so an item with a valid `state: researching` and broken `tags:` stays in the researching lane, flagged, with title and created intact. A card's state is unreadable only when `state:` itself fails.

Malformed per the spec's table: unparseable frontmatter, a duplicate claimed key, a missing required field, a claimed field violating its shape (state outside the five, dates not `YYYY-MM-DD`, wrong structural types). Diagnostics accumulate rather than short-circuit.

Patches: `SetState` and `SetTitle` replace the field's complete mapped line range — a block-scalar title's continuation lines go with it — preserving indentation and the key line's inline comment, touching nothing else. A duplicated or missing field refuses to patch (repair is a raw edit). Scalar values emit through one shared helper, plain when unambiguously safe, double-quoted otherwise, shared with order entry emission and (later) capture skeletons.

## order documents

`ParseOrder` returns an error for the repository-level tier: YAML syntax failure, a duplicate recognized lane key, a lane that isn't a list of filename strings (shape-validated through dd, like every claimed read), or a lane entry spanning multiple lines — the convention's entries are single lines, and an entry that spans more would strand bytes under every line-targeted op, so it fails loud at parse instead of corrupting on a later write. Duplicate or singular *unknown* keys are ignored per the claimed/unknown split. Unknown-lane blocks are classified prunable — removed on the next opportunistic prune so a misspelled lane heals — with one guard: when any surviving recognized node aliases an anchor in unknown territory, *every* unknown block is kept that write. The guard is deliberately coarse because unknown blocks may alias each other: either all of them go (their cross-references die together) or none do, so a prune can never orphan an alias and render our own write unreadable.

Surgical ops, each returning new bytes: `Prune` (prunable entries and unknown blocks; the one sanctioned multi-line side effect, applied only when the file is already being written), `RewriteLane` (one lane's active entries; inert lines stay in place), `RemoveEntry`, `InsertEntry` (position indexes the ranked list only, skipping inert lines), `ReplaceFilename` (every retained occurrence across all lanes, active and inert alike, positions and inline comments preserved), `NewOrder` (the first-ever ranking). A flow-style lane (`building: [a.md, b.md]`) materializes as block form when an op targets it; everything else survives byte-for-byte.

## filters documents

`.ranger/filters.yaml` is the third document kind and the first that is *tool-rendered*: items and order.yaml are operator-authored bytes the tool patches surgically, but a filters file is born from a board gesture, so `RenderFilters` re-emits the whole document — deterministically, by hand-built strings, never an encoder — on every save. A hand edit is honored on read; the next save re-renders the file in canonical form (flow-style lists, snake_case keys, empty dimensions omitted). Each filter carries include and exclude values per dimension (`tags`/`not_tags`, `subsystems`/`not_subsystems`, `milestone`/`not_milestone`) plus a dimension-level absence flag (`no_tags`, `no_subsystems`, `no_milestone`) — match only cards where the dimension is not specified at all — emitted as `true` or omitted, false being the absent default. `ParseFilters` reads whole or not at all — a filter without a name has no identity to degrade to, and empty or duplicate names refuse for the same reason duplicate lane keys do in order.yaml. Unlike order.yaml, an unreadable filters file is never repository-level: the workspace degrades it to an unknown version and the board sails on.

## guarded writes

`Hash` is SHA-256 lowercase hex — the guard token everywhere. `CompareAndWrite` compares the disk against the hash *carried by the caller* (never a fresh self-comparison) and refuses on mismatch with a typed `ConflictError`; `VersionAbsent` is a legal expected version that creates `O_CREATE|O_EXCL`, so a racing creator wins. `FinalizeLink` is the no-clobber funnel for capture and rename: link then remove, refusing with a typed `CollisionError` carrying both paths while the temp survives. Best-effort detection, no locks — the git gate is the real net.

The fixture suite pins all of it: hand-formatted items and order files with comments, unusual spacing, unknown fields, block/folded scalars, and flow lanes; every patch asserts the exact full-file output, so any byte moved beyond the expressing lines fails the test.

## shared primitives

`primitives.go` exports what both conventions need from the two-pass parse, so that `yaml.v3` stays in this package. `ParseFields` reads the claimed top-level fields of a mapping with each one's line span. `ParseSequence` reads a top-level list of strings with each entry's line. `EmitScalar` applies the shared quoting rule, `ReplaceSpan` swaps a line range and keeps every other byte, and `ValidDate` checks a `YYYY-MM-DD` date.

A field's span is its own only when its key begins its own line. Fields written inside a one-line flow mapping share a line, and a caller that patches has to refuse them.

## v2 documents

`internal/v2/document` reads and patches the v2 files on those primitives, and never imports `yaml.v3`.

- `ParseItem` reads an `index.md`: v1's fields plus `since`, `kind`, `includes`, `requires`, `blocked_on` and `needs`. Each field validates on its own, so a bad one is a diagnostic and the rest still read. It also scans the body, outside fenced code, for two things: checkboxes in the prompt, above the first `##` heading, and inline links whose relative target lands in another item's directory. Reference-style links are not read.
- `ParsePlan` reads a `plan.md`'s optional frontmatter, `mercurius` and the ordered `stages`. `ParseStage` reads a stage file's `title`, `status`, `terminus`, `needs` and `accepted`.
- `ParseView` reads a view file as a list of slugs, one per line or bracketed. An empty or comment-only file is an empty view.

The writes are line patches. `SetState` patches `state` and sets `since`, inserting it directly after `state` when absent, and reports no change when the state is already the one asked for. It refuses a `state` or `since` key that is duplicated or does not begin its own line. `Place` puts a slug's line in a view at an `Anchor`, before or after a named slug or at the end, moving a line the view already holds byte for byte. `Remove` takes out every line that names a slug and leaves comments alone. The first write to a bracketed list rewrites it one slug per line, which is the one time a write changes lines it was not asked to.
