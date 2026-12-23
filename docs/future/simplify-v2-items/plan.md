---
mercurius: ready_to_build s_NULjGZ9BkQ6W
stages:
  - project-fields
  - read-the-item
  - choose-the-fields
---

# Simpler v2 items

Try the [design](design.md) on Ranger in three stages. Each stage leaves a working reader and an operator exercise.

1. [Project fields and the editor](stages/project-fields.md). Write a new item by hand, find it by a project field and edit it without disturbing the surrounding file.
2. [Read and act on an item](stages/read-the-item.md). Follow a prose link, check a finding, inspect a stage and see what still needs a decision.
3. [Choose the fields in both views](stages/choose-the-fields.md). Switch between release review and curation with saved filters. Rehearse the switch.

## Working agreement

Use a scratch build, disposable copies and an isolated user configuration. Keep the same v2 marker. The trial data and each stage's reader must agree. Keep v1 working. Leave the live files, installed builds and Mega's tree alone. A screenshot records a placement decision. Follow the design for behavior and keep study controls out of the product.

For each stage, carry contract changes through `internal/api/specs/ranger.yml`, `make generate`, both generated sides, `internal/server/v2_*.go`, `ui/src/api.ts`, standalone and embedded. Preserve the complete project in list responses, the project namespace, polling and the distinction between a filter diagnostic and a 400 convention probe. Keep the current stale-write response and preserve drafts on refusal. Reads never initialize files. Work under the resolved project location, including linked checkouts, with the existing Git boundary.

Update the convention, affected guides in `docs/current/`, CLI help, checks and Unreleased changelog with the behavior delivered. Use `unfurl -i` on edited Markdown. Run `make test`, `make checks` and the Firefox run from `checks/README.md`. Retain coverage of unrelated gestures when changing fixtures. Run Terminus on each stage. Batch routine fixes and recheck. Bring Michael decisions that change the design, add complexity or need a veto. Post status, the actual verdict and run ID in the stage file. Handoff includes how to try the scratch build and what remains for the switch. Michael accepts and commits each stage.

## Trial and switch

Take a fresh copy of the live project for the [trial](design.md#trying-it-here). Stage 1 converts classification, slot keys, vocabulary and selection terms in the copy. Keep typed links for the first build. In stage 2 translate the rehearsal relationship to prose and check the backlink. In stage 3 use the full saved expressions. Keep invented fixtures out of the proposed live diff. No automatic conversion or compatibility reader.

Before rollout, give Michael the proposed data diff, revised agent guidance and the API and fixture changes Mega needs to exercise. Coordinate the reader and trial data switch with him. On fortyfive and twentytwo use the release filter in the intended CLI and in Mega with the updated embedded Ranger. Check that both show `ui` for `polish-pass-over-the-item-view`. An older binary can open the same v2 directory and silently miss the field. Include the CLI path and the build Mega reports with each host's result.
