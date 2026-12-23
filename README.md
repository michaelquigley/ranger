# ranger

![the ranger interface](docs/images/ranger.png)

A roadmap that lives in your repository as plain markdown files, plus a Go reader tool — CLI capture, a localhost board, and a tray-resident daemon serving every repo you range across — for working with it. The convention is the product; the tool is a reader. One binary, no database, and it never writes to git.

## The idea

Old-school development had stories. Agentic development has prompts... items of work that get designed, sharpened, and eventually handed to a coding session for execution. ranger is a thinking tool for developing that kind of scouting intelligence over a product's territory: every item on the board is a prompt at some stage of development, from a captured stray thought to a piece of work ready to run, and the operator is the ranger.

The roadmap is files in the working tree because that's where both kinds of collaborator already work. Humans edit items in any editor; agents read and write them with ordinary file operations; review happens in the diff, like everything else. There is no sync, no export, and no second source of truth — git is the judgment gate, and `git diff` before commit is the review surface for every change the tool makes.

## The convention

This section and the next describe v1. v2 is on trial: item directories under `docs/future/`, one optional order file and optional saved filters, read and edited in their own UI. Its convention is in [docs/current/v2-convention.md](docs/current/v2-convention.md).

A roadmap is a directory: `docs/future/roadmap/`, one markdown file per item. An item is YAML frontmatter over a free markdown body:

```markdown
---
title: live board reload
state: researching
created: 2026-07-15
tags: [enhancement, spike]
milestone: v0.1.x
---

the current board implementation surfaces changes on a manual browser
refresh; let's look at upgrading the board implementation to poll or
otherwise self-refresh.
```

`title`, `state`, and `created` are required; `tags`, `subsystems`, and `milestone` are optional. Anything else in the frontmatter is unknown material — ranger skips it, preserves it byte-for-byte, and never promotes it to an error, so items can carry whatever extra metadata your practice wants.

The body is the prompt: everything above the first `##` heading is the instruction, which is why a one-line item is complete as written. Supporting material that isn't the prompt goes in named sections below it — `## why` for the justification, `## background` for a longer description. Sections are a convention, not a schema. Nothing parses them, an item carrying none is perfectly ordinary, and the board just lets the prompt read first.

The filename is the slug of the title (`live board reload` → `live-board-reload.md`), by a mechanical ASCII rule. A file whose name has drifted from its title gets a flag on the board and a one-click repair, not a silent rename.

`state` is one of five lifecycle lanes: **inbox → horizon → researching → building → evaluating**. The lifecycle ends at evaluating — there are no `done` or `dropped` lanes. A realized prompt doesn't park in a trophy lane; it gets deleted, its information synthesized into the project it produced, and the board never accumulates terminal residue.

Ranking is a separate file, `.ranger/order.yaml`, holding each lane's ranked prefix:

```yaml
horizon:
  - cross-repo-aggregation.md
  - richer-log.md
researching:
  - live-board-reload.md
```

Files listed rank in that order at the top of their lane; everything else in the lane is the unranked tail below a visible boundary, sorted by `created` then filename. An item that fails its schema doesn't vanish — it degrades to a flagged card in its lane (or inbox, when the state itself is unreadable) with the diagnostic attached.

## The tool

Capture is the root command. `ranger retry semantics v2` opens your editor (`RANGER_EDITOR`, falling back to `EDITOR`) on a skeleton with the title filled in and `state: inbox`; save, and the item lands in the roadmap under its slug. Cancel, and the draft temp survives inside the working tree — nothing is lost outside the judgment gate.

`ranger daemon` is how the board is meant to live day-to-day: a tray process that knows every root you care about and serves all of them from `http://127.0.0.1:4114`. The config is one hand-edited file, `~/.config/ranger/config.yaml`, naming repository roots; it's re-read fresh on every request that looks up or lists projects, so edits land without a restart. The tray menu is **open board** and quit — every board window is just a browser tab at `/p/{project}`, and a selector in the header switches between projects. A root that moves or breaks degrades to a flagged entry with its error shown plainly, and heals the moment the disk does; the daemon never dies because one repo moved. On linux, `ranger desktop integrate` puts the daemon in your launcher — a desktop entry plus icons — and `ranger desktop remove` takes it back out.

The v1 board itself: five lanes in lifecycle order, embedded in the binary and fully offline (fonts, icons, everything). Dragging a card between lanes patches its `state:` line; dragging within a lane rewrites the ranked prefix; drops are anchor-placed, so reordering works correctly even under active filters. The board filters by tag, subsystem, and milestone — plain click includes, alt-click filters out — saves named filters into the roadmap itself (`.ranger/filters.yaml`, published alongside the cards), searches titles and bodies against a fresh disk read, and opens each item in a modal: rendered markdown with the prompt reading ahead of its supporting sections, in-place retitle, raw-bytes edit, and deletion behind a confirm. The board keeps itself fresh — a quiet two-second poll re-reads the disk (only while the tab is visible, never mid-drag), so changes from any hand — your editor, the CLI, an agent, another window — appear on their own. Cards with uncommitted changes carry a quiet red edge, and the project selector marks dirty boards with the git vernacular's `*` — one glance answers whether everything you range across is committed.

`ranger serve` runs the same server in the foreground without a tray, for one repo discovered upward from `--project` (default the working directory). It serves the v1 board for v1 projects, and the v2 UI, the v2 API and attachments for v2 projects. `ranger serve --config <file>` serves every project in a file of the daemon's format instead, re-read like the daemon's on every request that looks up or lists projects. Press Ctrl-C to stop it. A host that launches serve as a child adds `--announce-json` to get one JSON line on stdout with the bound URL and the build, with logs on stderr. `ranger list` prints the board in the terminal, ranked prefix numbered and flags inline; `ranger state <filename|slug> <state>` transitions an item from the command line. The CLI gestures never consult the daemon's config: in-repo, discovery is the addressing.

## Load-bearing rules

- **The tool never writes git.** All persistence is working-tree file writes, and the operator owns history. Reading is the one exception — a read-only `git status`, run in the worktree that holds the roadmap files, powers the uncommitted highlights — and ranger stays a reader: it never stages, commits, or pushes anything.
- **Parsed reads, hand-patched writes.** ranger reads through a YAML parser but writes by surgical byte-level line patching — never a decode-and-encode cycle. Your comments, spacing, and unknown fields survive every gesture.
- **Guarded gestures.** Every write verifies the file's hash against the snapshot the gesture was computed from; a mismatch is a conflict and a reload, never a blind retry.
- **The convention is primary.** Nothing about the format exists only in the tool's understanding — the files are fully legible, and editable, without ranger present.

## Quick start

```sh
go install github.com/michaelquigley/ranger/cmd/ranger@latest
```

Then, from anywhere inside a v1 repository:

```sh
# capture a prompt
ranger retry semantics v2

# the board, ad-hoc (or `ranger daemon` for the tray over every configured repo)
ranger serve

# terminal views
ranger list
ranger state retry-semantics-v2 horizon
```

In a v2 project, capture lands the item as `docs/future/<slug>/index.md`, `ranger state <item> <state>` sets the state and `since` in that file alone, and `ranger list` refuses. `ranger serve` serves the v2 UI at the address it prints, where capture, drag, raw edit and delete work in the browser, and `ranger roadmap`, `ranger queue`, `ranger needs`, `ranger show <item>` and `ranger flags` print the same surfaces in the terminal. `ranger metadata` prints the fields the project's items can use.

Root discovery walks upward. At each directory, Ranger checks for a symlink at `docs/future`, then `docs/future/roadmap/` and `docs/future/.ranger/`, before checking for a `.git` entry. The first directory that claims the walk becomes the project root, so a nested repository keeps its own items.

`docs/future` can be a symlink to a roadmap kept in another checkout, such as `docs/future -> ../../zrok-meta/future/`. Ranger follows that one link in both conventions. The project keeps its name, every gesture reads and writes the files in the link's destination, and the uncommitted highlights come from the checkout that holds them. A broken link is an error that names it, and Ranger never creates a roadmap to replace it.

## Status

Prototype-first, v0.1.x. The convention is validating through pilot use on real projects — including this one, whose own roadmap under `docs/future/` moved to the v2 convention on 2026-11-30. Hardening comes after the model proves out.

## Development

```sh
make test    # UI build + vitest, then go test ./... + go vet
make build   # UI build (embedded via go:embed) + go install
```

Architecture lives in [`docs/current/`](docs/current/); working memory in [`docs/journal/`](docs/journal/).
