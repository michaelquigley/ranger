# A project with its roadmap in another checkout

On twentytwo, Michael opens zrok in mega. The code lives in `zrok` and the work he has in mind for it lives in `zrok-meta`. He already told every editor where to find that work.

```text
zrok/docs/future -> ../../zrok-meta/future/
```

Ranger should need the same information an editor needs. The link at `docs/future` locates the whole tree. Its destination can be any ordinary directory of roadmap files, whatever its name or depth in the other checkout. The convention still starts at `docs/future` as seen from the project.

## Working in zrok

Open the Ranger pane for zrok. With a v1 board, the cards come from `zrok-meta/future/roadmap/`. Capture a card from a terminal in zrok, move it on the board and open an image in its body. The card, its ranking and the image all live in zrok-meta. A change to the card lights up its Git mark even with a clean code checkout. A change to the code alone leaves the board clean.

Adopt v2 by putting the usual marker in `zrok-meta/future/.ranger/version.yaml`. The same project now opens its v2 views. Edit an item, place it in Queue and save a search. Review all three changes in zrok-meta. A directory called `roadmap` still has v2's ordinary meaning once the marker is present.

Michael chose full parity. The link is sufficient intent for every existing operation, including confirmed Delete. Keep the same confirmations, guard checks, draft recovery and reporting of partial writes. A stale edit still conflicts. An item deletion leaves the link itself alone. No additional configuration or permission prompt.

## Where the link is allowed

Only `docs/future` gains this behavior. Keep `docs` a real directory. Follow a relative or absolute link to its directory before deciding which convention applies. Refuse a destination in Git metadata. Inside the directory, keep v1's file behavior, v2's refusal of symlinks and both attachment routes' refusal of symlinks and hidden components. A link to an item or attachment cannot redefine the roadmap's location.

A broken link is a project error. Name it and leave it in place. In particular, capture must never start a local roadmap to cover for a missing checkout. Repair the link and the next request can use it. A directory that has never had a `docs/future` entry keeps the usual first capture.

## Seam census

- **Project identity and storage.** Keep the discovered checkout, configured name and mega ID. Resolve the directory in Ranger's workspace layer so the CLI, API, project index and attachment routes all use the same rule. No change to mega, URLs or file formats.
- **Status and writes.** The working tree that holds the files is where Michael reviews the diff. Keep the one read-only Git status command scoped to those files. If Git cannot answer, omit the marks. The roadmap still works.
- **Failures.** Keep a location failure at the project level. One unavailable checkout must leave other projects usable. Keep malformed markers, view failures and item errors at their existing levels.

## Deferred (and why)

Opening `zrok-meta` directly as a Ranger project would require its own convention layout. The link solves the workflow from zrok. There is no need for another discovery rule, synchronization between repositories or a project registry.

Keep the [November 24](../../journal/2026-11-24.md) best-effort approach to filesystem changes. Resolving the location for each operation is enough for normal use. Changing the target between requests has the same implications as changing a configured root. The existing guards compare file contents and do not identify a checkout.
