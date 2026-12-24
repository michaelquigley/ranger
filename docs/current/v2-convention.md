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

Ranger follows no other symlink in a v2 project. A symlink at `docs/`, `.ranger/` or `version.yaml` is a project error that names the link. A symlinked `order.yaml`, `filters.yaml` or `metadata.yaml` counts as unreadable. Ranger skips symlinked item directories and treats symlinked files and directories inside an item as missing.

## Items

Capture by creating `docs/future/<slug>/index.md`. Make the slug from the title by lowercasing ASCII letters, keeping ASCII letters, digits, spaces and hyphens, turning spaces into hyphens, collapsing hyphen runs and trimming the ends. Pick a directory name by hand if the title produces an empty slug. Use the directory name in commands, the order file and links. After a title edit, the directory name still works and ranger flags a mismatch.

```markdown
---
title: Fullscreen in the client
state: pending
created: 2026-10-15
since: 2026-10-15
tags: [story]
---

Make the fullscreen action work from the client. It needs the
[window handle](../window-handle/index.md) first.
```

`title`, `state` and `created` are required. States are `inbox`, `horizon`, `pending`, `building` and `evaluating`. Set `since` to today's date when you change the state. Write dates as `YYYY-MM-DD`. `tags` is an optional list of strings. Use a tag such as `epic`, `story`, `defect` or `punchlist` where the distinction helps. Other classification goes in the [fields the project declares](#project-fields). `log` is an optional list of `stamp` dates and `note` strings. Item fields validate independently. An unreadable state puts the item in Inbox.

Write requests for the operator as a `needs` list with one request per entry.

The prompt ends at the first `##` heading. A list entry in it that begins with `[ ]` or `[x]` is a task, nested entries included. Ranger counts the tasks, and a click on one in the browser changes that one character in the file. Ranger skips Markdown code blocks, comments and boxes under a `##` heading. Use fenced or indented code for examples. A task-shaped line inside a raw HTML `<pre>` block can count even though the browser shows no box. Checking the last task leaves the item in its lane. To break out a checklist finding, make an item in Pending and link to it from the checked line.

Say how items relate in the prose, with a link: what this gathers, what it depends on, what is holding it up. There are no fields for that. Name an item in another project in words, or link to its URL.

Ranger reads inline Markdown links throughout `index.md`, including in supporting sections. Write `[Fullscreen in the client](../fullscreen-in-the-client/index.md)` to link to a sibling item. A relative path into another visible directory under `docs/future/` identifies that directory's item, even if the link names an attachment there. A missing directory raises a flag on the referring item. An existing directory without `index.md` is ignored. Ranger skips fenced code, inline code and reference-style links. Write the link on the item that asserts the relationship. Ranger shows it from both ends, once in each direction, with the lane the other item is in.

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

## Project fields

Every item can carry `tags`, a free-form list. A project can declare further named fields, called slots, and suggest values for them and for tags. Ranger reads two optional, hand-edited files. The operator's shared vocabulary is `~/.config/ranger/metadata.yaml`, beside the daemon's config.

```yaml
tags: [epic, story, defect, spike, punchlist]
slots:
  subsystem:
    many: [ui, cli, server]
  milestone:
    one: [v0.1.x, v0.2]
```

The project's own is `docs/future/.ranger/metadata.yaml`.

```yaml
slots:
  milestone:
    one: [v0.1.x, v0.2, v0.3]
  source:
    one: []
```

The project adds to the shared vocabulary. Its `tags` list replaces the shared one, and its slot replaces the whole shared declaration of that name. `inherit: false` in the project file leaves the shared file out. Without either file, items still have tags and everything else in this document. Declare a slot in the project when its items or saved filters depend on it, so that it is there on every host.

The slot's name is the key in the item's frontmatter and the name in a filter. Start it with a lowercase letter and continue with lowercase letters, digits or underscores. Names Ranger uses itself are refused, and so are words YAML reads as a value, such as `true` or `yes`. A slot declared `one` holds a string. A slot declared `many` holds a list of strings, even for a single value. The declared values are suggestions in file order, and an item can use others. An empty list suggests nothing.

```yaml
tags: [story, links]
subsystem: [ui, cli]
milestone: v0.2
```

A value in the wrong shape is flagged on its item and counts as absent, so `no:subsystem` finds it. A key no file declares stays in the item, and Ranger neither shows nor filters by it.

Run `ranger metadata` in the project to see the fields its items can use. It prints both files' result in the form above.

Each file reads whole or not at all. Ranger names a file it cannot read and goes on with the other one. An unreadable project file contributes nothing, `inherit: false` included. A YAML document-start marker (`---`) anywhere in either file, including the first line, makes it unreadable. A final document-end marker (`...`) may be followed only by blank lines and comments.

## Filters

A filter is one line of text. The browser takes it above the roadmap and the queue, and the CLI takes it with `--filter`. Both select the same items and show the same fields. A filter hides the rest and changes nothing: the lanes keep their order, and no file is written.

| Example | What it selects |
| --- | --- |
| `audio device` | Both words, anywhere in the title or body |
| `"audio device"` | The phrase |
| `tag:defect subsystem:ui -tag:spike` | UI defects without the spike tag |
| `no:tag -state:inbox` | Work that left the Inbox without a tag |
| `state:inbox OR (tag:epic -tag:spike)` | Every capture, plus epics without the spike tag |
| `has:milestone \| milestone tags` | Items with a milestone, [showing](#fields-to-show) the milestone and the tags |

Words and phrases ignore case and count any run of whitespace as one space. They match inside longer words. Double quotes hold a phrase together. Inside them write `\"` for a quote and `\\` for a backslash.

- `state:`, `tag:` and each slot the project declares, such as `subsystem:`, match a value exactly, case included. For a list, any one entry is enough. Quote a value that holds spaces, parentheses, quotes or a `|`, as in `tag:"C++ & #review"`. A value no item has is not an error and selects nothing.
- `has:` and `no:` ask whether an item has one of those fields with a value ranger can read.
- `state:` matches the lane an item shows in, and an item with a missing or invalid state shows in the Inbox. So `state:inbox` is everything in the Inbox, `state:inbox has:state` is what was put there explicitly, and `no:state` is the items whose state needs repair.
- `has:design`, `has:plan` and `has:flags` read the item's files and flags, and `no:` turns each around. A plan that cannot be read is not a plan. `has:curation` finds items that ask something of you, in any lane: a request on the item or a stage, or a built stage waiting for acceptance. `is:awaiting-acceptance` is the last of those alone. `is:ready` is an item in Building that is ready to hand off.
- `-` excludes the term or group after it. Exclusion binds first, then `AND`, then `OR`, and terms side by side are joined by `AND`. Group with parentheses. The operators are uppercase, and quoted they are ordinary words.

Any other word with a colon is reported as an unknown field, with its place in the line. Quote it to search for the text, as in `"https://example.com"`. These names are on trial with the item fields and may change.

### Fields to show

After the selection, one `|` starts the display list. Write the fields to show beside each title in order, separated by spaces. Lane options can go anywhere in that list.

```
tag:story | tags subsystem
```

The names are `tags`, each slot the project declares, `progress` and `curation`. `progress` is where the plan stands and how much of the prompt's checklist is done. `curation` is what the item asks of you. The list says only what to show. `| milestone` shows every item, and one without a milestone can be just a title. Use `has:milestone | milestone` to leave the others out.

A filter with no `|` shows `tags progress curation`. A `|` with nothing after it shows titles alone. The title and the flags always show, and so does the browser's mark for uncommitted changes. An unknown name, a repeated field or option and a second `|` are each reported with their place in the line. Quote a `|` to search for it.

### Lane visibility

```
state:building OR state:evaluating | tags progress hide:empty hide:inbox
```

- `hide:empty` leaves out lanes with no visible items, except Inbox. Roadmap keeps Inbox even when empty. Queue already omits empty lanes and keeps the Inbox heading when a filter hides its captures.
- `hide:inbox` hides Inbox even when captures match.
- Use both to show just the populated lanes outside Inbox. With only options after the pipe, items show their titles and any flags or Git marks.

These options travel with saved filters. The count above the view still includes all matches. For example, `| tags hide:inbox` hides the lane, while `-state:inbox | tags` removes the captures from the selection. Dragging brings back every lane as a drop target. The CLI already skips empty lanes and honors `hide:inbox` in both views.

### Saved filters

The optional `.ranger/filters.yaml` gives filters names, and says which one each view opens on in the browser.

```yaml
filters:
  Direction: 'tag:epic OR tag:strategic | tags'
  Development: 'tag:story OR tag:defect OR tag:punchlist'
  Triage: 'no:tag -state:inbox | subsystem'
  Compact: '| tags milestone'
defaults:
  roadmap: Direction
  queue: Compact
```

Write one name and its expression per line under `filters:`, in the order they should show. Quote the expression. Single quotes leave the filter's own double quotes alone. An expression can be a list of fields alone, as Compact is. Names are case sensitive, and `Everything` is taken: it is the view with no filter. Under `defaults:`, `roadmap:` and `queue:` each name a filter, or are left out to open on everything. Both views share the names.

An expression ranger cannot read, such as one naming a slot no longer declared, stays in the file and in the browser, to be repaired there. A default that names one, or that names no filter at all, opens on everything with the reason. Anything else ranger cannot read, such as an unknown key, a name written twice, a name over two lines, a bracketed mapping or line endings other than LF and CRLF, makes the saved filters unavailable until it is repaired. Typed filters go on working.

From the terminal, `ranger roadmap --saved Direction` applies a saved filter by name, with the fields it lists. The defaults are the browser's. A bare `ranger roadmap` or `ranger queue` always shows the whole project.

Ranger no longer reads `.ranger/searches.yaml`, which held named searches. An old file is left alone and can be deleted.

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

Ranger shows what a plan and its stages record in every lane, so moving an item to Evaluating keeps its stage evidence in view. An item without a plan shows no progress. A plan with at least one listed stage is complete when all its listed stages are accepted. Once a listed stage has a status or acceptance, the first unaccepted stage is current and supplies its Terminus verdict if posted. Missing or unreadable stage files hold their place in the list. Before any listed stage starts, ranger shows the plan's Mercurius verdict. When that begins with `ready_to_build`, the plan is ready to hand off if the item is in Building, and planned in any other lane. A plan with an empty stage list says no stages listed.

Needs you collects item and stage requests and built stages awaiting acceptance. Flags report malformed items, title slug mismatches, missing local link targets, and order lines that name a missing item. Flags also cover missing, unlisted and unreadable stage files, unreadable plans, and items still in Building after all stages are accepted.

## Use the CLI and the browser

From inside the project, run `ranger roadmap`, `ranger queue`, `ranger needs`, `ranger show <slug>`, `ranger flags` or [`ranger metadata`](#project-fields). Each command reads the files fresh. Narrow the first two with a [filter](#filters), as in `ranger queue --filter 'no:tag -state:inbox'`, or by the name of a [saved one](#saved-filters) with `--saved`. Capture with `ranger` and a title, as in v1, and change a state with `ranger state <slug> <state>`. In the browser, `ranger serve` or the daemon also offers capture, drag, the item editor, and delete. An editor works for all of it too.

Drag a card or row onto the upper half of another to drop it before that item, or the lower half to drop it after. A slate mark shows the edge. Drop on a lane's header or background to change the state and keep the item's rank. Beside an item that has no line yet, ranger ranks the items above the drop too, because the new line alone would put the dropped item first. A drop that leaves the lane as it was writes nothing.

An item page opens on its overview: the requests, the prompt with its tasks, the links, and any other files. The design and the plan each have a tab. The plan lists its stages in order with what each file records, and opens the shared plan or one stage at a time. Each has its own address. The rest of the item's fields, its directory and its Git status are under **details**. On a card, press the request count to read the requests, or a flag to read its reason.

Type a [filter](#filters) above the roadmap or the queue to narrow it. Each view keeps its own while the project is open. Clicking a tag or a slot's value on a card or row adds it to the filter, and an alt-click excludes it. Neither changes the [fields shown](#fields-to-show). Filtering does not change where a drop lands: beside a visible item means beside that item, and hidden items keep their places.

**save** beside the filter keeps it under a name, and a name already taken is replaced. The names then stand above the filter. Choosing one starts the view fresh on it, with its selection in brackets and its fields after them. Type between the two to narrow it, and the brackets fold to the name, as in `[ Direction ] subsystem:ui | tags`. Click the name to see the selection again. A filter that is a list of fields alone has no brackets. Editing inside the brackets, or editing the fields, makes the whole filter ordinary text, and Backspace at the start of the line takes the brackets away and keeps the rest. The brackets are only how the browser shows it. The filter is `(tag:epic OR tag:strategic) subsystem:ui | tags`, and saving it writes that, so a later change to Direction leaves the new filter as it was. The menu beside each name renames it, removes it, or makes it what the roadmap or the queue opens on. **clear** and **Everything** show the whole project, default or not.

To copy items from Queue, hover over a row or give it keyboard focus. Check the box by its title to reveal all the boxes. Shift-click to extend a pick across visible rows. **Copy as markdown** lists titles linked to `docs/future/<slug>/index.md`. **Copy as plain text** lists `docs/future/<slug>/` directories. Both use Queue order and paths relative to the project root. A successful copy, **cancel** or Escape clears the picks.

To change metadata on several items at once, pick them in Queue and press the pencil beside the copy buttons. **Edit metadata** opens a form above the rows. Give each field to change one line, tags or any field the project declares, whether or not the view shows it.

| Field | Starts with | Also offers |
| --- | --- | --- |
| One value, such as `milestone` | Set | Clear |
| A list, `tags` included | Add | Remove, Replace, Clear |

Set gives every pick the same value. Add appends the entries an item lacks, Remove takes out exact matches, and Replace gives every pick the whole list in the order entered. Clear takes the field off, and leaves one that is already empty or blank as written. Values are matched exactly, case included. The suggestions include what the picks already carry and on how many of them.

The picked rows show the result before anything is written, with a plus on what is added and a strike through what goes. An edited field without a column gets one while the form is open. **apply** writes only the items that change, and the filter then decides what still belongs in view, so items given a milestone leave a `no:milestone` view together. **cancel** or Escape goes back to the picks. If a pick changed on disk after the form opened, nothing is written. A field that cannot be read is named, and it has to be repaired on its item first.

Browser capture takes a title and an optional body and puts the item in the Inbox. Set its other fields from the pencil on the item page. The form shows the title, the fields the item has a value for, and the Markdown body. **+ add field** offers tags and the project's other slots. Suggestions open under a field as you enter it, and you can type any other value. In a list, Enter adds a value and × removes one. A value typed but not yet added is still saved. The × at the end of a row removes the field. A value missing from the project's suggestions carries a quiet “item only” label. Saving writes only the fields you changed, and only to the item. If a changed field's declaration was removed or switched between `one` and `many` meanwhile, the save is refused and your draft stays open. A field ranger cannot read, such as `subsystem: ui` where a list is declared, shows as written with the reason, and the form leaves it alone. Fix it with **edit raw markdown**, which opens the whole `index.md`. When the frontmatter cannot be read at all, the pencil opens the raw file directly with the reason. If the file changes on disk while you edit, the save is refused and your draft stays open. In a v1 project, quote a multiword capture title that begins with a command word, for example `ranger "queue follow-up"`. A quoted reserved word on its own still invokes the command.

## Adopting v2 in a project

Change the project's `AGENTS.md` in the same change as the roadmap. Replace any older capture instructions, including paths in the introduction. Keep the project's rules for who can move, rank and retire items. Adopting the file format grants no new permissions.

### A paragraph for AGENTS.md

> This checkout uses [Ranger v2](https://github.com/michaelquigley/ranger/blob/main/docs/current/v2-convention.md). The marker is `docs/future/.ranger/version.yaml`. Read a neighboring item, then capture in a new `docs/future/<slug>/index.md`. The YAML frontmatter needs `title`, `state: inbox` and today's `created` date (`YYYY-MM-DD`). Use optional `tags`, put requests for the operator in a `needs` list and link to siblings as `[title](../other-slug/index.md)`. The old `docs/future/roadmap/` path is ignored. The old `researching` lane is now `pending`. Leave `.ranger/` alone unless the project authorizes an edit.

### First capture

For example, `docs/future/keep-the-draft/index.md` can start with just these lines. Use the day of capture.

```markdown
---
title: keep the draft
state: inbox
created: 2026-12-23
---

Keep my draft when I switch conversations.
```

Check for an existing item before writing. No CLI is required. When available, `ranger metadata` shows project fields and `ranger show keep-the-draft` confirms the capture. Add a design, plan or stages only as the work calls for them.

When switching a project, tell agents already working there to reread its instructions. An agent moving between repositories should check the destination each time. A v2 marker takes precedence over a leftover v1 directory. If `docs/future/.ranger/` exists with a missing or unreadable marker or an unsupported version, report the problem before writing anything. The v1 directory `docs/future/roadmap/.ranger/` is a different path.
