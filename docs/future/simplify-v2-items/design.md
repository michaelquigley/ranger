# Simpler v2 items

It takes a title and a few words to get a thought down. A month later the same item might have a design, a plan and three stages. It might still have just the few words. Keep the cost of writing it proportional to what we know.

Roadmap and Queue already show the same collection in one shared order. Let a filter say both which items we want and what we want to see about them. A release pass and a curation pass can each have a useful default without either changing the files they read.

## The file

Keep the [v2 directory and lane convention](../../current/v2-convention.md#items). Browser and terminal capture still supply the state and date. A hand-written capture can be this small.

```markdown
---
title: preview a rename
state: inbox
created: 2026-12-23
---

Show me what would change before I rename an item.
```

Keep `title`, `state`, `created`, `since`, `tags`, `needs` and `log` with their existing meanings. The directory name identifies the item. Drop the built-in `kind`. An epic and a story differ in scale and have the same capabilities. Use tags when that distinction helps.

After some work the frontmatter might also contain these lines.

```yaml
tags: [story, links]
subsystem: [ui, cli]
milestone: v0.2
needs:
  - Should the preview include references in other projects?
```

The values live right on the item. You can read them with no configuration.

## A vocabulary for the project

Keep the common vocabulary in `~/.config/ranger/metadata.yaml`, supplied by the operator's environment. Both files are optional and hand edited. Here's an example of the shared file.

```yaml
tags: [epic, story, defect, spike, punchlist, links]
slots:
  subsystem:
    many: [ui, cli, server]
  milestone:
    one: [v0.1.x, v0.2]
```

The project can replace a field or add one in `docs/future/.ranger/metadata.yaml`.

```yaml
slots:
  milestone:
    one: [v0.1.x, v0.2, v0.3]
  source:
    one: [roadmap review, rehearsal]
```

Here the project keeps the shared tags and subsystem. A local `tags` list replaces the shared one. A local slot replaces the entire declaration of that name. Set `inherit: false` in the project file to start without the shared file. With neither file, free-form tags and the core item still work.

Read each file as a whole. A readable project file with `inherit: false` skips the shared file entirely. Otherwise, report an unreadable file by path and use the readable one. A broken shared file leaves local definitions available. A broken project file contributes nothing, including overrides or an opt-out. If neither can be read, keep the core and free-form tags. A filter naming an unavailable slot gets an unknown-field diagnostic.

`one` takes a string. `many` takes a list of strings, even for a single value. The name is the frontmatter key and the filter name. The suggested values are examples. An empty list offers none. Allow other values and keep the editor's quiet indication for values outside a declared list. Editing an item never edits a vocabulary.

If a project declares `subsystem` as `one` and the item says `subsystem: [ui, cli]`, flag just that field. Show the original line and the reason in the editor for raw repair. Leave its bytes alone when saving other edits. The field has no readable value to display or match, so `no:subsystem` finds the item and `has:subsystem` does not. The same rule applies to a string where a list is expected.

Run `ranger metadata` in the project to see the effective names, multiplicities and suggestions. This is how an agent discovers the same vocabulary the editor and filters see. Projects that depend on a field across environments can declare it locally.

## Reading and editing

Lead with the title, lane, date and tags. Put the prompt and any requests within reach. Keep the remaining metadata, directory name and Git details available under details. Show the item's own prose first. When a design or plan exists, give it a direct link. The plan lists stages in order with their status and review facts. Let a reader go directly to a stage and back, even if the shared plan is missing. Keep access to the source Markdown.

The pencil opens the title and Markdown body with populated fields between them. A fresh capture gets one small **add field** action. Offer tags and the remaining slots. A single value has one input. For a list, Enter adds a value and each value can be removed individually. Offer suggestions as you type. Save includes a value still in the input.

An unused field leaves no line behind. Clearing a populated field removes it. Preserve fields the form doesn't own, including a slot no longer declared, comments on untouched lines and the spelling of unchanged values. Keep lane changes on the existing gestures. Keep **edit raw markdown** for the whole file, including `needs` and `log`. Keep the save, discard or stay choice on the way to raw editing with a dirty form. The side-by-side file preview belonged to the study.

## What the text tells us

**Links.** Write the relationship where it matters. Replace `includes`, `requires` and `blocked_on` with ordinary inline Markdown links in the item body. Keep the [existing discovery rules](../../current/v2-convention.md#items) throughout that body, including supporting sections. Show outgoing items and backlinks with their current lanes. An agent checks incoming references at closeout and updates the prose where appropriate. Flag a missed local target. Disappearance alone says nothing about completion.

**Punchlists.** All task lists before the first `##` heading make one group, even with intervening prose. Exclude later boxes and code examples, both fenced and indented. Count exactly the boxes the item page lets you toggle. Show the checked count on a card and the open count in Queue, each with the same total. Each toggle edits its own marker in the source, even when two tasks have the same wording. Completing the last one leaves the lane alone.

**Curation.** Collect the requests written on the item and its stages and each built stage awaiting acceptance. Use the same facts as Needs you, in every lane. Show each request in full on the item with its source. Link a stage request to that stage. Michael decides when to close work in Evaluating. Sometimes the last test answers the question. Sometimes it takes using the thing for a while.

## One expression, two views

Keep [saved filters and defaults](../../current/v2-convention.md#saved-filters) in their existing file.

```yaml
filters:
  Compact: '| tags milestone'
  Overview: '| tags milestone progress curation'
  Development: 'state:building OR state:evaluating | tags progress curation'
  Releases: 'has:milestone | milestone subsystem progress'
  Curation: 'has:curation | progress curation'
defaults:
  roadmap: Compact
  queue: Overview
```

One unquoted `|` separates the selection from a space-separated list of fields in display order. The title comes first. Keep the red Git edge and flags independent of field choices. Let a reader open a flag to see the reason. Roadmap skips absent values. Queue keeps the corresponding cells empty. With no separator use each view's standard presentation.

- `| milestone` shows every item. A card without a milestone can be just a title.
- `has:milestone | milestone` shows only items with a milestone.
- `no:subsystem -state:inbox | tags` finds work past Inbox that still needs classification.
- `tag:story | tags subsystem` uses the existing singular selector and the plural collection for display.

Named fields support exact matches, `has:` and `no:`. A match on any member of a list suffices. Keep the existing grouping, quoting, negation, text, lane and presence rules. Retire `kind:`. Complete field names and values from the effective vocabulary and readable item values. After the separator offer display fields.

Ranger supplies `progress` and `curation`. Show recorded plan and stage progress and punchlist counts in every lane. Keep the review verdict available in Queue. Moving the same item from Building to Evaluating keeps its stage evidence visible. Only Building items can read “ready to hand off”, match `is:ready` or carry the `still-building` flag. Leave progress empty when there is nothing to report.

`has:curation` selects items with at least one request and `no:curation` selects the rest. Expand the count on a card to read the requests. Show them directly in the Queue column.

Narrow just the selection, whether typing or clicking a value. Alt-click excludes. The browser shows `[ Development ] subsystem:ui | tags progress curation`. Saving that refinement writes `(state:building OR state:evaluating) subsystem:ui | tags progress curation`. The field list occurs once, outside the brackets.

Editing the saved field list works like editing the saved selection. The whole line becomes editable text and can be saved, even with no selection. Choose Compact, change the line to `| progress`, add `tag:story` and remove it again. The line still reads `| progress`. Opening an item and returning keeps it that way. Choosing Compact again restores `| tags milestone` unless you explicitly replaced Compact.

Keep separate working filters, return addresses, explicit Everything and per-view defaults. A filtered drag still moves relative to its visible neighbor.

## Seam census

- **Vocabulary and file.** Resolve the vocabulary once for a project read. The same Go interpretation supplies the CLI, standalone browser and embedded browser. Keep unknown keys intact. Surface an unreadable field locally and let raw editing repair it.
- **Model and presentation.** Go selects items and resolves the ordered field names. The CLI and browser render the same facts for their respective surfaces. Keep wire types at the API boundary. Preserve project-scoped embedded requests.
- **Reading and writing.** Keep the existing workspace guards, dd reads, surgical patches and Git boundary. Change only the selected checkbox marker on a toggle. A stale item refuses the edit and leaves the draft available. Reads, filtering and vocabulary discovery write nothing.

## Trial choices for review

Start the Ranger trial with these choices.

- Use `tags progress curation` when the field list is omitted. A bare separator asks for the title alone. Accept tags, declared slots, progress and curation after the separator. Diagnose an unknown or repeated name in the filter line. Keep literal pipes in quoted text.
- Have both CLI list commands honor explicit field lists in terminal form. A bare command still shows the whole collection. Keep the existing Needs you surface and `ranger needs` during this pass.
- Use simple lowercase slot names that can appear directly in expressions. Reserve core keys, filter operators and built-in field and condition names. Reject a structured edit to a slot whose declaration disappeared or changed shape while the form was open. Keep the draft.

## Trying it here

Rehearse on a copy before the live switch. Fold existing kinds into tags without duplicates. Carry `subsystems` into the `subsystem` list and keep milestone and source values. Translate any typed relationships into sentences. Bring the project's old suggestion lists and affected saved filters along by hand. Check the resulting diff, CLI, both browser views and Mega's embedded use before moving the trial. Keep the v2 marker and shared order. Leave v1 alone.

Declare the slots used by Ranger's saved filters locally so they work on both hosts. Use `polish-pass-over-the-item-view` for a release filter and `v2-in-use-findings` for a punchlist. The live project has no typed relationships or saved filters to convert. In the copy, try converting one local relationship to prose and saving Compact with only a field list.

## Deferred and why

Keep the trial small. One project can make the switch by hand. Wider adoption and migration tooling can wait for evidence from that project. Keep cross-project resolution and automatic link repair separate until local links prove insufficient. Leave richer assignment, timelines and closing rules out of the punchlist. A count cannot decide whether work is finished. Keep one saved foundation until we find a query we cannot express by refining it.
