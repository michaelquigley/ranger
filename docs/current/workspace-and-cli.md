---
title: the workspace and the CLI
created: 2026-07-14
---

# the workspace and the CLI

`internal/workspace` composes document operations into the spec's gestures against a discovered root. It is stateless — every `Load` is a fresh read, because the working tree is a shared buffer and other writers never stop. `cmd/ranger` is a thin cobra surface over it: the root command is capture, plus `list`, `state`, and `version`.

## root discovery

`DiscoverRoot` walks upward from the start directory. At each step it checks for `docs/future/roadmap/` and then `docs/future/.ranger/`. Either marker claims the root. Otherwise an entry named `.git` claims the root and stops the walk. Ranger checks that entry with `Lstat` only. If no directory claims the walk, Ranger uses the start directory.

## load and the snapshot

`Load` enumerates `roadmap/*.md` flat — skipping directories, non-markdown, and `.capture-` temps — and reads `.ranger/order.yaml`. Error tiers per the spec: a missing or unreadable roadmap directory and an unreadable `order.yaml` are repository-level errors; a single bad item degrades to a flagged card. The snapshot carries each item's raw bytes, guard hash, and parsed document, plus the order document and its version (absence is the `absent` sentinel). `Cards()` classifies everything for `ComputeBoard`, attaching the malformed and filename-mismatch flags.

`Load` also reads `.ranger/filters.yaml` — the saved-filter sidecar, beside the ranking in the same tool-state directory. Its error tier is softer than order.yaml's: an unreadable filters file degrades to an unknown version (`FiltersVersion` empty) rather than failing the board, because a broken lens must not take down the board it views. `SaveFilters` replaces the set whole — a fresh render under the version guard — the one write that is a re-render rather than a patch, because the file is tool-rendered rather than operator-authored. `.ranger/` itself is created by the two writes that put files in it, so a roadmap with neither ranking nor saved filters never grows a directory it has no use for.

## the order migration

`order.yaml` used to live at the roadmap root, beside the items; it moved into `.ranger/` (design change 2026-08-14) once that directory existed and the ranking proved to be a file the operator manipulates through the board rather than by hand. `Load` migrates a legacy one forward in place, once, before it reads. It is a move, never a rewrite — the operator's bytes cross unchanged, comments, spacing, and inert lines all surviving, and git reads the working-tree change as the rename it is. This is the one write ranger performs without being asked for it, and the alternative is worse: a board that silently drops the ranking of every roadmap written before the move. A migration that cannot complete is repository-level, the same tier as an unreadable order.yaml — there is no fallback path that reads the legacy location, so the file has exactly one home at every moment after startup.

The move goes through `FinalizeLink`, the same no-clobber funnel capture and rename use, so a `.ranger/order.yaml` already in place wins by refusal rather than by a hopeful check — the destination is claimed atomically by `link(2)`, never by a check the next syscall can invalidate. A collision leaves the stray legacy file exactly where it sits for the operator to resolve, because past the migration that state can only be hand-made. A collision and a source that vanished under a concurrent loader are both success: the ranking arrived either way. An entry named `order.yaml` that isn't a file is refused by the same primitive and surfaces as a repository-level error rather than being quietly rearranged.

## the gesture discipline

Every gesture follows one shape: load fresh, verify every affected guard token against that fresh read (a mismatch is a typed conflict — reload, don't retry), compute the minimal bytes that express the gesture, then write — item first, order second, any partial failure reported plainly. Opportunistic pruning rides along only when `order.yaml` is already being written. Order writes go through one funnel that creates `.ranger/` first, so a first-ever ranking is never refused for want of a directory rather than for want of a guard match.

- **Capture is two operations**, because the CLI's editor sits between them and may rewrite anything, the title included. `CreateDraft` writes a `.capture-` temp into `roadmap/` (creating the directory on demand) with the skeleton — title from the argument or bare, `state: inbox`, `created:` today. `FinalizeDraft` rereads the saved bytes, recovers the title from them, derives the slug, and no-clobber links the unchanged bytes into place. Four explicit outcomes: finalized, empty title (canceled, temp kept), empty slug (temp kept, rename by hand), collision (temp kept, both paths reported). The temp survives every non-finalized outcome, inside the working tree, never outside the judgment gate.
- **Transition** patches the state line; a ranked item's old-lane entry is removed in the same gesture — leaving a lane always costs your place in it — and a position moves the entry instead (transition-and-place). Position indexes the destination's ranked list only. An absent `.ranger/order.yaml` is created no-clobber when a placement demands it.
- **Reorder** rewrites one lane's ranked prefix, moving existing entry lines byte-for-byte.
- **Retitle** patches the title, renames to the new slug no-clobber, and replaces the old filename in every retained order occurrence — active and inert alike, positions preserved, so a rank held through a transient parse failure survives the rename. A title whose slug is empty patches in place: the existing filename becomes the hand-picked name such titles carry, rank intact. **RenameToSlug** is the one-gesture mismatch repair, refusing when there is no slug to repair toward.
- **Delete** (design change 2026-07-16 — v1 shipped with no tool deletion; this is the operator's curation act given a gesture) removes the item file and every one of its order.yaml entries in one hash-guarded gesture — a deleted file's entries are prunable unconditionally. Under the write model a tracked file's deletion is a reviewable diff; a never-committed file has no net, so the UI confirms first.
- **SaveContent** lands the operator's bytes verbatim. A save that changes state is a transition made through ranger: compared in effective lanes (an unreadable old state is inbox), departing a lane the card was actively ranked in costs that rank, and entries are retained only when the *new* state is unreadable. Renames are never a side effect of a save — a changed title surfaces as the mismatch flag.

The composite-gesture suite asserts each of these against the whole tree: exactly the files that express the gesture change, to exactly the expected bytes, and every other byte survives.

## reading a v2 project

`internal/v2/workspace` reads a v2 project. `Detect` decides the convention for a root: a `docs/future/.ranger/version.yaml` that reads `version: 2` is v2, and it wins over anything else under `docs/future/`, a directory named `roadmap` included. A `.ranger/` directory with no marker, an unreadable marker, or another version is an error naming the file. Ranger never writes the marker.

`Load` reads fresh on every call and writes nothing. An item is a directory directly under `docs/future/` whose name does not begin with `.` and that holds an `index.md`, and the directory name is its key everywhere. For each item it reads `index.md`, notes whether `design.md` exists, reads `plan.md` and the stage files, and lists the other files. The two view files are read independently: an absent one is an empty view with the `absent` version, and an unreadable one carries its own error and leaves the other view and every item intact. The snapshot holds the items, both view files with their bytes and versions, and the `model.Project` computed from them.

The reader refuses symlinks. `lstatPath` checks each component below the project root before anything is opened or listed. A symlink at `docs`, `docs/future`, `.ranger` or the marker is a project error naming it. A symlinked view file is that view's error, a symlinked directory is not an item, and a symlinked file inside an item counts as missing. This is a best-effort refusal of what the tree holds when it is read, not a guarantee against a tree that changes during the read.

`GitStatus` marks each item and view file as having unstaged changes, staged changes, or both, and an item as new when its `index.md` is untracked. It calls `gitstatus.Read`, the program's one git invocation, scoped to `docs/future/`. v1's status read calls the same function scoped to `docs/future/roadmap/`.

## v2 gestures

`internal/v2/workspace` carries the v2 gestures in the same shape: load fresh, verify every guard the gesture touches before the first write, compute the minimal bytes, then write the item first and the view file second, reporting a partial failure plainly. The byte work is in `internal/v2/document`, which splices lines and emits values through the shared scalar rule; nothing passes through a YAML encoder. A guard mismatch is the shared `ConflictError`, and a gesture that cannot mean anything against the files is a `Refusal` naming why.

- **Capture** writes a draft with v1's skeleton into `.ranger/.capture-<random>.md`, then finalizes. Finalizing rereads the draft, derives the slug from its title, claims `docs/future/<slug>/` with `mkdir`, and links the draft in as its `index.md`. A directory that already exists, item or not, is a collision. The four outcomes are v1's: finalized, empty title, empty slug, and collision, and the draft survives all but the first.
- **State** patches `state` and sets `since` to today, patching it in place or inserting it directly after `state`, with indentation and inline comments kept. It writes `index.md` and never a view file, so a move back to the Inbox leaves the item's lines where they are. Setting the state an item already has writes nothing. A `state` or `since` key that does not begin its own line, as in a frontmatter written as one flow mapping, or a duplicated one, is refused; the shared parser's spans cannot patch it alone.
- **State and place** takes an optional placement: a view, an anchor and that view's version. It patches the item, then puts its line in the view at the anchor, moving a line the view already holds. Building and Evaluating take no position: there a held line stays put and a new one goes to the end. A move into the Inbox never places, because the Inbox ignores the view files.
- **Place** puts an item's line in one view at an anchor, moving the line the view already holds byte for byte. An anchor is a slug to land before or after, or neither for the end of the list, which is directly after the last entry so trailing comments stay below it. An anchor slug the view does not hold is refused. An absent view file is created no-clobber under the `absent` version. The first write to a bracketed list rewrites it one slug per line.
- **Remove** takes out every line that names the slug, leaving comments and every other line. A view emptied this way keeps its comments and reads as empty. The slug need not name an item, so a line left by a deleted item can be taken out.
- **Save content** writes `index.md` verbatim under its hash, with no side effects: a state written there is the item's state, and no view file changes.
- **Delete** removes the item's whole directory, sidecars, design, plan, stages and images included, and its lines in both view files. The guards are the `index.md` hash and both view versions, and nothing more; other files in the directory are not hashed. Other items' links are left alone, so they are flagged.

An unreadable view refuses every gesture that would write it, because its lines cannot be found and the read payload carries no version to guard with. The other view, and every gesture that does not touch the broken one, still work.

## the CLI

- `ranger [title words...]` — capture. In a v2 project the draft sits in `.ranger/` and the item lands as `docs/future/<slug>/index.md`, with the same four outcomes. Editor cascade `RANGER_EDITOR` → `EDITOR`; neither set is an error naming the fix. Exit paths print the finalize outcome, the temp path always surviving cancellation.
- `ranger list` — lanes in lifecycle order, ranked prefix numbered, unranked tail dashed, flags marked inline. A plain renderer over the same `ComputeBoard` output the UI will consume.
- `ranger roadmap`, `ranger queue`, `ranger needs`, `ranger show <item>`, `ranger flags` — the v2 reads, each a plain renderer over the same `model.Project` the UI gets. In a v1 project they name the convention and stop, and in a v2 project `ranger list` names `roadmap` and `queue` and stops. The five names are reserved first words in every project; a quoted multiword title still reaches capture.
- `ranger state <filename|slug> <state>` — the transition gesture from the terminal (`.md` optional). No placement; the card lands unranked in its new lane. In a v2 project it takes the directory name and a v2 state, sets `state` and `since` in `index.md`, and touches no view file; an item it takes out of the Inbox is in no view until someone adds it, and the in-neither-view flag says so. Repeating the current state writes nothing.
- `ranger serve` — the ad-hoc localhost board over the discovered root; `ranger daemon` — the tray-resident board over every configured root ([daemon.md](daemon.md)). Serve is the daemon's single-project degenerate case: one server implementation, two entry commands.
- `ranger desktop integrate` / `ranger desktop remove` — install or remove the linux launcher entry and hicolor icons; the entry launches `ranger daemon` ([daemon.md](daemon.md)).
- `ranger version` — build info. `-v/--verbose` re-inits `dl` at debug.

The capture, `list`, and `state` gestures remain cwd-discovery in-repo gestures and never consult the daemon's config — the CLI's create-on-demand capture keeps its directory-creating behavior, because in-repo, discovery *is* the addressing.

ranger's own repo dogfoods the v2 convention: `docs/future/` holds its items, one directory each, with the v2 work itself as an epic carrying its design, plan and stages.
