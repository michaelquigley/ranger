---
title: try v2 with Mega's agents
state: pending
since: 2026-12-23
created: 2026-12-23
tags: [story]
milestone: v0.1.x
---

Can an agent who learned Ranger on a v1 project capture and link work in a v2 checkout without a briefing from Michael? Try this on a disposable copy of Mega before switching its live roadmap.

- [ ] Give a fresh agent a normal capture request. Check that the item appears in Inbox in both views and no file appears under `docs/future/roadmap/`.
- [ ] Ask it to relate the capture to an existing item and record a decision for Michael. Check the backlink and Needs you. Leave the order alone.
- [ ] Try a conversation that already knows Mega's old layout. Have it reread the project's instructions at the switch. Check that a subsequent capture in a v1 project still uses v1.

## What the agent sees

Change both references in Mega's `AGENTS.md` with the files. The introduction should point at `docs/future/`. Replace the old capture rule with this paragraph, keeping Mega's existing limits on agent edits.

> This checkout uses [Ranger v2](https://github.com/michaelquigley/ranger/blob/main/docs/current/v2-convention.md) (`docs/future/.ranger/version.yaml`). Capture freely in a new `docs/future/<slug>/index.md`. Read a neighboring item first. The YAML frontmatter needs `title`, `state: inbox` and today's `created` date (`YYYY-MM-DD`). Use optional `tags`, link to siblings as `[title](../other-slug/index.md)` and put requests for Michael in a `needs` list. The old `docs/future/roadmap/` path is ignored. The old `researching` lane is now `pending`. Leave `.ranger/` alone. Never delete items unasked.

## What the grimoire should say first

The adoption rule in `software/conventions/roadmap-convention.md` currently tells agents to create the v1 directory if it's absent. Put recognition ahead of that instruction.

> Read the target project's `AGENTS.md` and check `docs/future/.ranger/` before creating a roadmap. If its `version.yaml` says `version: 2`, follow the [v2 convention](https://github.com/michaelquigley/ranger/blob/main/docs/current/v2-convention.md) and write `docs/future/<slug>/index.md`. If the directory exists but the marker is missing, unreadable or unsupported, report it and stop. Only when that directory is absent do the v1 instructions below apply.

## What carries over

Keep the [field notes](../field-notes-from-megas-roadmap/index.md) as evidence. Preserve item names, tags, logs, attachments and within-lane order. Map Researching to Pending. Rewrite sibling links for directories and retain their fragments. Update Mega's README and current guides alongside its instructions. Keep references to v1 projects such as Narratus in their own format. Michael decides when to switch.

## Rehearsal on 2026-12-23

On a copy of Mega `ddc9ef3`, all 36 items kept their place within each lane. Eight moved from Researching to Pending. The copy dropped the stale order line for `mega-installs-without-its-checkout.md`, rewrote 25 sibling links and kept the words “pace display” where the link in `plan-limits-across-accounts-and-environments.md` pointed at the retired `plan-limits-pace.md`.

Ranger reported no flags. The [sample capture](../../current/v2-convention.md#first-capture), backlink and request worked in the copy. That checks the files. The exercises above still need agents coming to the project with their usual instructions.
