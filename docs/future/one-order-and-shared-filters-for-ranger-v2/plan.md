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

Change the contract in `internal/api/specs/ranger.yml`, run `make generate` and include both generated sides. Carry each contract change through `internal/server/v2_*.go`, `ui/src/api.ts`, the ordinary app and the embedded build. Keep every embedded request under its project. Mega routes that namespace. Its own browser fixtures for the two view files, placement paths and Search will need a coordinated update in Mega. Report those changes to Michael before rollout. Leave Mega's tree alone.

Use disposable checkouts for writes and a scratch binary for hands-on work. At each stage update the affected guides in `docs/current/`, README, checks and Unreleased changelog. Run `make test`, `make checks` and Terminus. Preserve the coverage of unrelated checks as fixtures change. Post build facts, verdict and run ID in the stage file. Michael owns acceptance and commits.

Handle straightforward correctness fixes in a batch. If the existing design or convention settles the answer, make the local fix and check it without waiting for a ruling. Verify the batch together and summarize what changed. Bring Michael the remaining decisions together before adding machinery or complexity, changing the design or vetoing a finding.

## Switching the trial

Ranger is the only v2 project. Try each stage on a copy. In stage 1, sketch a shared order there. Keep deliberate ranks and let dates order the rest.

Stage 1 keeps Search working. Stage 2 is for trying expressions before saving them. Stage 3 starts with fresh named filters. Leave `searches.yaml` untouched and skip conversion. Report any old search URLs or host checks that need updating. Update Ranger's agent instructions and trial paragraph for the switch.

When Michael is ready to switch, compare the proposed order by hand with the live `roadmap.yaml`, `queue.yaml` and current item lanes. Resolve any ordering choices with him before replacing the view files at his direction.
