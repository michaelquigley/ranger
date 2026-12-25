---
title: try v2 with Mega's agents
state: building
since: 2026-12-24
created: 2026-12-23
tags: [story]
milestone: v0.2.x
---

Can an agent who learned Ranger on a v1 project take an item through design, planning, implementation and evaluation in v2 without a briefing from Michael? Try this on a disposable copy of Mega before switching its live roadmap.

- [ ] Update the grimoire's bootstrap for both conventions.
- [ ] Give a fresh agent a normal capture request. Check that the item appears in Inbox in both views and no file appears under `docs/future/roadmap/`.
- [ ] Ask it to relate the capture to an existing item and record a decision for Michael. Check the backlink and Needs you. Leave the order alone.
- [ ] Hand the item directory to a designer, then a planner, then an implementer. Check that each can pick up where the last left off and that the stage record stays visible in Evaluating.
- [ ] Try a conversation that already knows Mega's old layout. Have it reread the project's instructions at the switch. Check that a subsequent capture in a v1 project still uses v1.
- [ ] Switch Mega's roadmap and instructions together on Michael's go-ahead after the trials.

## Stage 1. Teach both conventions in the grimoire

Use **design** and **plan** throughout the pipeline. These replace *spec* and *work order*. Keep the existing filenames in v1 projects.

An agent arriving through the grimoire's `AGENTS.md` or directly through `agents/agent-roles` needs to find `software/conventions/roadmap-convention` before deciding where to write. The version check is already in that note's working copy. Apply it to design and planning too. Update the artifact locations and close-out instructions in `agents/design-build-pipeline` together with the roles.

Read the destination project's `AGENTS.md` and check `docs/future/.ranger/` each time you change projects. A readable `version.yaml` declaring `version: 2` selects [v2](../../current/v2-convention.md), even beside an old `roadmap/`. If the directory exists but the marker is missing, unreadable or unsupported, stop and report it. Only an absent directory selects v1.

In v2 the item is the unit of work. A capture can stay just an `index.md`. When the work calls for a [design, plan and stages](../../current/v2-convention.md#designs-plans-and-stages), keep them in that item's directory through evaluation. Document shipped behavior as it lands. Michael decides when to retire the item.

## Stage 2. Try the handoffs on copies

Give agents their usual prompts. The project instructions and files should tell them which convention applies. Use the paragraph below on the v2 copy of Mega.

For a full handoff, check that the plan names its stages in order, that a Mercurius review covers the stage instructions as well as the design and shared plan, and that the implementer posts facts in the assigned stage file. Check for stray files at the root of `docs/future/`. In a v1 copy, the same request for a design and plan should still produce `<feature>.md` and `<feature>-work-order.md` there.

Try a v2 marker beside a leftover v1 directory. Then remove the marker in the copy, leaving `.ranger/` in place. The agent should report the problem and write nothing.

## Stage 3. Switch Mega

Change both references in Mega's `AGENTS.md` with the files. The introduction should point at `docs/future/`. Replace the old capture rule with this paragraph, keeping Mega's existing limits on agent edits.

> This checkout uses [Ranger v2](https://github.com/michaelquigley/ranger/blob/main/docs/current/v2-convention.md) (`docs/future/.ranger/version.yaml`). Capture freely in a new `docs/future/<slug>/index.md`. Read a neighboring item first. The YAML frontmatter needs `title`, `state: inbox` and today's `created` date (`YYYY-MM-DD`). Use optional `tags`, link to siblings as `[title](../other-slug/index.md)` and put requests for Michael in a `needs` list. Keep any `design.md`, `plan.md` and `stages/` beside the item's `index.md` through evaluation. The old `docs/future/roadmap/` path is ignored. The old `researching` lane is now `pending`. Leave `.ranger/` alone. Never delete items unasked.

Work from the live tree at the switch. Keep the [field notes](../field-notes-from-megas-roadmap/index.md) as evidence. Preserve item names, tags, logs, attachments and within-lane order. Map Researching to Pending. Rewrite sibling links for directories and retain their fragments. Check for designs and plans still in use and move them with their items. Update references in Mega's guides and check its README. Keep references to v1 projects such as Narratus in their own format. Have conversations already in progress reread Mega's instructions.

## Rehearsal on 2026-12-23

On a copy of Mega `ddc9ef3`, all 36 items kept their place within each lane. Eight moved from Researching to Pending. The copy dropped the stale order line for `mega-installs-without-its-checkout.md`, rewrote 25 sibling links and kept the words “pace display” where the link in `plan-limits-across-accounts-and-environments.md` pointed at the retired `plan-limits-pace.md`.

Ranger reported no flags. The [sample capture](../../current/v2-convention.md#first-capture), backlink and request worked in the copy. That checks the files. The exercises above still need agents coming to the project with their usual instructions.
