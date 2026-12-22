---
title: the ranger v2 convention
created: 2026-11-24
---

# the ranger v2 convention

Ranger v2 reads items directly under `docs/future/`. A project adopts the convention by writing `docs/future/.ranger/version.yaml` by hand.

```yaml
version: 2
```

A `.ranger/` directory at that location requires a readable version marker with value `2`. With that marker in place, `docs/future/roadmap/` is treated like any other item directory. Without `docs/future/.ranger/`, the project uses v1.

Write every YAML value directly. Ranger refuses YAML anchors (`&name`) and aliases (`*name`) anywhere in the YAML it reads, including an unused anchor or one under a field ranger does not claim. The rule covers item, plan and stage frontmatter, and `version.yaml`, `order.yaml` and `metadata.yaml` under `.ranger/`. Markdown prose, comments and quoted strings can hold the same characters as ordinary text. Each of these files holds one YAML document. Ranger accepts empty trailing documents and refuses a later document containing data. `...` ends the current document, a trailing `--- # note` can start an empty one, and a leading `---` is fine. `metadata.yaml` forbids a `---` document-start marker. In a block-style order list, omit document markers after the final slug. A refusal names the file and the anchor or alias, and asks for the value to be written directly. A refused version marker fails the project, a refused order leaves every lane in date order, and a refused plan or stage is reported like any unreadable one. A refused item stays available by its directory name, and a raw edit that replaces the anchor and its references with literal values repairs it. V1 still resolves aliases.

`docs/future` can be a symlink to the directory that holds the roadmap, such as `future/` in a separate metadata checkout. Ranger follows that one link, relative or absolute, and reads and writes the convention in its destination. The project keeps its own name, and Git marks come from the checkout that holds the destination. The destination can have any name and depth, and it must be a directory outside Git metadata. A link that cannot be followed is a project error that names it. Ranger leaves the link in place and does not create a roadmap to replace it. The rules below apply inside the destination.

Ranger follows no other symlink in a v2 project. A symlink at `docs/`, `.ranger/` or `version.yaml` is a project error that names the link. A symlinked `order.yaml` counts as unreadable. Ranger skips symlinked item directories and treats symlinked files and directories inside an item as missing.

## Items

Capture by creating `docs/future/<slug>/index.md`. Make the slug from the title by lowercasing ASCII letters, keeping ASCII letters, digits, spaces and hyphens, turning spaces into hyphens, collapsing hyphen runs and trimming the ends. Pick a directory name by hand if the title produces an empty slug. Use the directory name in commands, the order file and links. After a title edit, the directory name still works and ranger flags a mismatch.

```markdown
---
title: Fullscreen in the client
state: pending
created: 2026-10-15
since: 2026-10-15
kind: story
requires:
  - dfw:window-fullscreen
---

Make the fullscreen action work from the client.
```

`title`, `state` and `created` are required. States are `inbox`, `horizon`, `pending`, `building` and `evaluating`. Set `since` to today's date when you change the state. Write dates as `YYYY-MM-DD`. The optional `kind` labels are `epic`, `story`, `defect` and `punchlist`. The v1 fields `tags`, `subsystems`, `source`, `milestone` and `log` carry over. Tags and subsystems are string lists, source and milestone are strings, and log is a list of `stamp` dates and `note` strings. Item fields validate independently. An unreadable state puts the item in Inbox.

Use `includes` for items gathered here, `requires` for dependencies and `blocked_on` for current blockers. Each is a list of directory names. Use `project:slug` for a reference into another project. Ranger shows that reference as written. Write requests for the operator as a `needs` list with one request per entry.

The prompt ends at the first `##` heading. Ranger counts open `[ ]` and checked `[x]` list entries in the prompt. To break out a checklist finding, make an item in Pending and link to it from the checked line.

Ranger reads inline Markdown links throughout `index.md`, including in supporting sections. Write `[Fullscreen in the client](../fullscreen-in-the-client/index.md)` to link to a sibling item. A relative path into another visible directory under `docs/future/` identifies that directory's item, even if the link names an attachment there. A missing directory raises a flag on the referring item. An existing directory without `index.md` is ignored. Ranger skips fenced code, inline code and reference-style links. Write the link where the relationship is asserted. Ranger derives the incoming links.

## Lanes and order

Every item is in both the roadmap and the queue, in the lane its `state` names. Changing `state` and `since` in `index.md` is all it takes to move one. The roadmap lists its lanes in lifecycle order: Inbox, Horizon, Pending, Building, Evaluating. The queue opens with Evaluating, then Building, Pending, Horizon and Inbox, so work ready for evaluation comes first. Within a lane both show the same order.

The optional `.ranger/order.yaml` ranks items across the whole project. Write one directory name per line.

```yaml
- look-and-feel-pass
- fullscreen-in-the-client
```

In every lane, Inbox included, items with a line come first in the file's order. The rest follow by date.

| Lane | Order among items without a line |
| --- | --- |
| Inbox, Horizon, Pending | Oldest `created` first |
| Building, Evaluating | Newest `since` first |

Undated items follow dated ones, and ties go by directory name. What an item needs from you never changes its place.

An item keeps its rank when its state changes, so moving it back restores its old place. Add or move a line only when you have something to say about where the item belongs. If a slug appears twice, the first line counts. Deleting an item by hand leaves its line behind, and ranger flags it.

An absent, empty or comment-only file ranks nothing. Ranger also reads a bracketed list. If the file cannot be read, ranger says so, shows every lane by date and refuses to reorder or delete until it is repaired. State changes still work.

## Project suggestions

A project can suggest tags, subsystems and milestones for the browser's item editor in an optional, hand-edited `.ranger/metadata.yaml`. Write the keys together as one mapping. Each key is optional, and suggestions appear in file order.

```yaml
tags: [spike, documentation]
subsystems: [cli, ui]
milestones: [v0.1.x]
```

A key left out declares no list for that field. An empty list such as `tags: []` declares a list with nothing in it. Without the file, no list is declared. The file only suggests values. Items keep their own `tags`, `subsystems` and singular `milestone` fields, and an item can carry a value the project does not list.

A YAML document-start marker (`---`) anywhere in the file, including the first line, makes the vocabulary unreadable. Ranger names the file and the marker, which you remove to repair it. A final document-end marker (`...`) may be followed only by blank lines and comments. A key after it lies outside the mapping, and ranger says so. Any problem with the file withholds all three lists and leaves items readable and editable.

## Named searches

The browser's **Save search** writes `docs/future/.ranger/searches.yaml`. Commit the file to share the shortcuts across checkouts. It is an optional YAML block mapping in header order, with one name and its inline criteria mapping per line. Use LF or CRLF and omit the `---` document-start marker. Names are unique and case-sensitive, with no surrounding whitespace. The key for a new name must fit YAML's 1,024-character limit after quoting. Comments and blank lines can sit between entries.

```yaml
# Shortcuts used in triage
Hover bugs: {q: hover, kind: defect}
UI for v1: {tag: review, subsystem: ui, milestone: v1}
```

The `q` string holds the query text. The `kind`, `tag`, `subsystem` and `milestone` strings hold the selected values. An omitted key or an empty string (`""`) leaves that criterion unset. `{}` is an unfiltered search. Quote values containing YAML punctuation. A shortcut keeps its criteria even when the checkout has no matching items. Open it from the header to search that checkout.

A missing, empty or comment-only file supplies no shortcuts. Ranger appends a new name after the last shortcut. Saving the same name replaces only the inline criteria mapping, including clearing omitted selections. It preserves the name's spelling, spacing outside the braces, comments and neighboring lines. The write checks the version the browser read. A malformed file withholds shortcuts and disables saving until the file is repaired, while the ordinary Search page still works. As with other v2 files, write values directly and keep the sidecar inside the project.

The × beside a shortcut removes that entry's line under the same version guard. All other lines stay byte for byte, including standalone comments and any final YAML document-end marker. Removing the last shortcut can leave an empty file or just its comments and footer. The current page and Search URL stay in place.

## Designs, plans and stages

Keep the design in `design.md` and the plan's shared setup in `plan.md`. The plan's frontmatter is optional. When posting a Mercurius verdict, include its session. List stages in execution order using the filenames without `.md`.

```yaml
---
mercurius: ready_to_build s_GtmwEX60upbB
stages:
  - file-backed-score-calls
---
```

Write the stage's instructions in `stages/<name>.md`. Put the stage facts in its frontmatter. The implementer posts `status` as `started` or `built` and posts `terminus` with the verdict and run ID. The `needs` list works as it does on an item. The design agent adds an `accepted` date after the operator accepts the stage.

```yaml
---
title: File-backed complete-score calls
status: built
terminus: clean rehearsal-run
needs:
  - Audition the create and replace calls.
---
```

For an item in Building without a plan, ranger shows whether it has a design. A plan with at least one listed stage is complete when all its listed stages are accepted. Once a listed stage has a status or acceptance, the first unaccepted stage is current and supplies its Terminus verdict if posted. Missing or unreadable stage files hold their place in the list. Before any listed stage starts, ranger shows the plan's Mercurius verdict. A verdict beginning with `ready_to_build` means ready to hand off. A plan with an empty stage list says no stages listed.

Needs you collects item and stage requests and built stages awaiting acceptance. Flags report malformed items, title slug mismatches, missing local link targets, and order lines that name a missing item. Flags also cover missing, unlisted and unreadable stage files, unreadable plans, and items still Building after all stages are accepted.

## Use the CLI and the browser

From inside the project, run `ranger roadmap`, `ranger queue`, `ranger needs`, `ranger show <slug>` or `ranger flags`. Each command reads the files fresh. Capture with `ranger` and a title, as in v1, and change a state with `ranger state <slug> <state>`. In the browser, `ranger serve` or the daemon also offers capture, drag, the item editor, and delete. An editor works for all of it too.

Drag a card or row onto the upper half of another to drop it before that item, or the lower half to drop it after. A slate mark shows the edge. Drop on a lane's header or background to change the state and keep the item's rank. Beside an item that has no line yet, ranger ranks the items above the drop too, because the new line alone would put the dropped item first. A drop that leaves the lane as it was writes nothing.

Use **Search** in the project header to look up an item by words in its title or Markdown body, or by kind, tag, subsystem and milestone. The URL keeps the criteria. **Save search** names the current criteria for reuse from the header.

Browser capture takes a title and an optional body and puts the item in the Inbox. Set its other fields from the pencil on the item page. The form shows title, kind, tags, subsystems, milestone and the Markdown body, even when a field is empty. Pick a kind or leave it unset. Pick tags, subsystems and a milestone from the project's suggestions or type your own. A value typed but not yet added with Enter is still saved. A value the project's declared list lacks carries a quiet “item only” label, and the label clears once the list gains it. Saving writes only the fields you changed, and only to the item. A field ranger cannot read, such as `kind: task`, shows as written with the reason, and the form leaves it alone. Fix it with **edit raw markdown**, which opens the whole `index.md`. When the frontmatter cannot be read at all, the pencil opens the raw file directly with the reason. If the file changes on disk while you edit, the save is refused and your draft stays open. In a v1 project, quote a multiword capture title that begins with a command word, for example `ranger "queue follow-up"`. A quoted reserved word on its own still invokes the command.

## Trial project AGENTS.md paragraph

This project uses the [Ranger v2 convention](https://github.com/michaelquigley/ranger/blob/main/docs/current/v2-convention.md). Capture work in `docs/future/<slug>/index.md` with a title, `state: inbox`, and today's `created` date. Design agents may classify and link items, and move them to Horizon or Pending. When breaking out a checklist finding, make its item in Pending and link to it from the checked line. Moves into Building or Evaluating, and retirement, follow the operator's direction. Implementers post facts in their own stage file. Make surgical file edits and leave the working tree for the operator to review and commit.
