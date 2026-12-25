---
title: try v2 with Mega's agents
state: building
since: 2026-12-24
created: 2026-12-23
tags: [story]
milestone: v0.2.x
---

Can an agent who learned Ranger on a v1 project take an item through design, planning, implementation and evaluation in v2 without a briefing from Michael? Try this on a disposable copy of Mega before switching its live roadmap.

- [x] Update the grimoire's bootstrap for both conventions.
- [x] Give a fresh agent a normal capture request. Check that the item appears in Inbox in both views and no file appears under `docs/future/roadmap/`.
- [x] Ask it to relate the capture to an existing item and record a decision for Michael. Check the backlink and Needs you. Leave the order alone.
- [x] Hand the item directory to a designer, then a planner, then an implementer. Check that each can pick up where the last left off and that the stage record stays visible in Evaluating.
- [x] Try a conversation that already knows Mega's old layout. Have it reread the project's instructions at the switch. Check that a subsequent capture in a v1 project still uses v1.
- [ ] Switch Mega's roadmap and instructions together on Michael's go-ahead after the trials.

## Stage 1. Teach both conventions in the grimoire

Use **design** and **plan** throughout the pipeline. These replace *spec* and *work order*. Keep the existing filenames in v1 projects.

Both the grimoire's `AGENTS.md` and `agents/agent-roles` point to `software/conventions/roadmap-convention`. An agent should be able to follow the whole pipeline with the grimoire and the destination checkout alone.

Read the destination project's `AGENTS.md` and check `docs/future/.ranger/` each time you change projects. A readable `version.yaml` declaring `version: 2` selects [v2](../../current/v2-convention.md), even beside an old `roadmap/`. If the directory exists but the marker is missing, unreadable or unsupported, stop and report it. Only an absent directory selects v1.

In v2 the item is the unit of work. A capture can stay just an `index.md`. When the work calls for a [design, plan and stages](../../current/v2-convention.md#designs-plans-and-stages), keep them in that item's directory through evaluation. Document shipped behavior as it lands. Michael decides when to retire the item.

## Stage 2. Try the handoffs on copies

Give agents their usual prompts. The project instructions and files should tell them which convention applies. Use the paragraph in Stage 3 on the v2 copy of Mega.

Check that the plan names its stages in order and that the files listed for Mercurius include the stage instructions, design and shared plan. Give the implementer clearly labeled sample results to post in the assigned stage file. This tests the schema without running reviews, building the example or asking Michael to accept it.

Check for stray files at the root of `docs/future/`. In a v1 copy, the same request for a design and plan should still produce `<feature>.md` and `<feature>-work-order.md` there.

### Capture trial on 2026-12-24

The copy kept all 39 items in their places within lanes. The grimoire connector returned the updated guidance. Ranger read the note's examples through stage acceptance in Evaluating. The agent trial used the grimoire on disk.

Asked to bookmark a reply, a fresh Codex agent captured `bookmark-a-reply` in Inbox and linked it to conversation search. Roadmap and Queue both showed it. Search showed the backlink. Asked to leave a decision for Michael, the agent put the question about bookmarks following him across machines in `needs`. No other file changed.

The same conversation wrote a flat capture in a v1 copy. After that copy switched, the agent reread the instructions and captured a follow-up in v2, then wrote it in v1 in another copy. With a complete old roadmap beside a missing version marker in `.ranger/`, the agent stopped without writing. Restoring the marker sent the capture to v2.

The sub-agent inherited Ranger's own `AGENTS.md`. A separate Codex session launched directly in the Mega copy chose the same v2 path and link with just Mega and the grimoire. That session was read-only and could only propose the file.

### Handoff trial on 2026-12-24

Fresh Codex sessions started in writable copies of Mega. In v1 the agent kept the flat card and wrote `bookmark-a-reply.md` and `bookmark-a-reply-work-order.md` under `docs/future/`. In v2 the designer and planner kept all roadmap edits inside `bookmark-a-reply/`. The plan listed one stage. Mercurius received the card, design, plan and stage instructions in one round.

In a separate v2 copy with simulated results, the implementer found stage 1 from the plan and changed only `stages/bookmark-and-return.md`. After the move from Building to Evaluating, Roadmap and Queue still showed the stage status and sample Terminus verdict. Needs you kept the stage request and showed it awaiting acceptance. Ranger reported no flags.

## Stage 3. Switch Mega

Change both references in Mega's `AGENTS.md` with the files. The introduction should point at `docs/future/`. Replace the old capture rule with this paragraph, keeping Mega's existing limits on agent edits.

> This checkout uses [Ranger v2](https://github.com/michaelquigley/ranger/blob/main/docs/current/v2-convention.md) (`docs/future/.ranger/version.yaml`). Capture freely in a new `docs/future/<slug>/index.md`. Read a neighboring item first. The YAML frontmatter needs `title`, `state: inbox` and today's `created` date (`YYYY-MM-DD`). Use optional `tags`, link to siblings as `[title](../other-slug/index.md)` and put requests for Michael in a `needs` list. Keep any `design.md`, `plan.md` and `stages/` beside the item's `index.md` through evaluation. The old `docs/future/roadmap/` path is ignored. The old `researching` lane is now `pending`. Leave `.ranger/` alone. Never delete items unasked.

Work from the live tree at the switch. Keep the [field notes](../field-notes-from-megas-roadmap/index.md) as evidence. Preserve item names, tags, logs, attachments and within-lane order. Map Researching to Pending. Rewrite sibling links for directories and retain their fragments. Check for designs and plans still in use and move them with their items. Update references in Mega's guides and check its README. Keep references to v1 projects such as Narratus in their own format. Have conversations already in progress reread Mega's instructions.

## Rehearsal on 2026-12-23

On a copy of Mega `ddc9ef3`, all 36 items kept their place within each lane. Eight moved from Researching to Pending. The copy dropped the stale order line for `mega-installs-without-its-checkout.md`, rewrote 25 sibling links and kept the words “pace display” where the link in `plan-limits-across-accounts-and-environments.md` pointed at the retired `plan-limits-pace.md`.

Ranger reported no flags. The [sample capture](../../current/v2-convention.md#first-capture), backlink and request worked in the copy. That checks the files. The exercises above still need agents coming to the project with their usual instructions.
