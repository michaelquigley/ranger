---
mercurius: ready_to_build s_tQIBgHTOViuE
stages:
  - order-the-collection
  - filter-both-views
  - save-filters-and-defaults
---

# One order and shared filters

Deliver the [design](design.md) in three stages. Michael tries each stage before the next handoff.

1. [Order the collection](stages/order-the-collection.md) and remove admission to the views.
2. [Filter both views](stages/filter-both-views.md) with one evaluator and retire Search.
3. [Save filters and defaults](stages/save-filters-and-defaults.md) and exercise the full round trip in the embedded module.

## Working agreement

Keep the v2 marker during the trial. Change v2's CLI, Go server and bundled clients together. Keep v1 intact. Work under the resolved `future.Location`, including a linked checkout. Keep v2's direct YAML values, dd reads, hand patches, absence and hash guards, partial failure reporting and single scoped Git status read. No new startup writes.

Change the contract in `internal/api/specs/ranger.yml`, run `make generate` and include both generated sides. Carry each contract change through `internal/server/v2_*.go`, `ui/src/api.ts`, the ordinary app and the embedded build. Keep every embedded request under its project. Mega routes that namespace. Coordinate the [trial switch](#switching-the-trial) with Michael. Leave Mega's tree alone.

Use disposable checkouts for writes and a scratch binary for hands-on work. At each stage update the affected guides in `docs/current/`, README, checks and Unreleased changelog. Run `make test`, `make checks` and Terminus. Preserve the coverage of unrelated checks as fixtures change. Post build facts, verdict and run ID in the stage file. Michael owns acceptance and commits.

Handle straightforward correctness fixes in a batch. If the existing design or convention settles the answer, make the local fix and check it without waiting for a ruling. Verify the batch together and summarize what changed. Bring Michael the remaining decisions together before adding machinery or complexity, changing the design or vetoing a finding.

## Switching the trial

Ranger is the only v2 project. Michael chose to start with an empty `docs/future/.ranger/order.yaml`. Let each lane run by date until the item review gives us a reason to rank something. Carry over no ranks from the old lists or the rehearsal copies.

Mega verified Ranger `f19bc05` against Mega `9012e15` in Chromium and Firefox. The pane restored the saved filter and its 20 matches after an edit and a conversation switch. Placement worked locally and through central. The v1 Search checks still pass. Mega needs no production changes.

Next, [prepare Ranger's GitHub builds for Push](../feed-ranger-ci-builds-to-push/index.md). Verify the first eligible build reaches the depot before relying on it for the update. A green run on the `v2` branch only verifies the build.

At the switch, replace `roadmap.yaml` and `queue.yaml` with the empty order file, update Ranger's agent instructions and trial paragraph, and check which build the shell and Mega each run. Leave `searches.yaml` untouched. Start with no saved filters or defaults.

Design agents may rank items in Inbox, Horizon and Pending. Ranking items in Building or Evaluating requires Michael's direction.
