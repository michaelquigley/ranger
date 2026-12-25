# AGENTS.md — ranger

ranger is a roadmap-as-files convention plus a Go reader tool (CLI capture + localhost board). The convention is the product; the tool is a reader. Repo: `github.com/michaelquigley/ranger`.

## How to arrive

1. **`docs/journal/`** — agent memory, dated entries, newest first. Read the recent entries before anything else; write freely as you work.
2. **`docs/current/`** — built behavior: the domain model, the document layer, workspace + CLI, the API, and the UI/serve surface. This is the authority on what exists.
3. **`docs/future/`** — ranger's own roadmap, kept in ranger's v2 convention (dogfooding). Each item has its own directory. Roadmap and Queue show every item and share `docs/future/.ranger/order.yaml`. Optional saved filters and per-view defaults live in `docs/future/.ranger/filters.yaml`. The project's fields and suggested values are declared in `docs/future/.ranger/metadata.yaml`. `docs/current/v2-convention.md` is the agent-facing description. The v1 convention is in the grimoire at `software/conventions/roadmap-convention.md`.
4. The originating spec and work order were realized and removed 2026-07-15 (v1 complete, all five stages terminus-gated); git history keeps the archaeology. Their settled normative rules — slug algorithm, malformed semantics, `order.yaml` evaluation order, the hash guard, root discovery — now live in the code, its tests, and `docs/current/`. v2's design, plan and six stages were realized and retired the same way on 2026-11-30; the epic `docs/future/ranger-v2/` remains while v2 is evaluated in use.

## Posture

Prototype-first. v1 exists to validate the model and the approach; hardening comes after the model proves out. Corner-case defensiveness was explicitly vetoed in review (see the `settled_decisions` guards in `mercurius.yaml` for the genre) — do not re-introduce it in code, and do not gold-plate. The write model plus the git judgment gate is the accepted safety net.

## Load-bearing rules

- **The tool never writes git.** The one allowed read is a single `git status` shell-out scoped to `docs/future/roadmap/` for v1 or `docs/future/` for v2, expressed relative to the worktree that holds those files. Resolve a link at `docs/future` before applying the literal scope and the asset root checks. If git cannot answer, status is unknown. Only root discovery uses the name `.git`, to locate a worktree boundary by `Lstat` or refuse a roadmap destination in git metadata. No git library imports anywhere, nothing opens `.git` internals, and any invocation that alters git state (add, commit, push, index, refs, hooks, config) is an automatic review finding.
- **dd reads, hand-patched writes.** `df/dd` is the read/validate path only; every write is surgical byte-level line patching. A write path through any YAML encoder is a review finding.
- **The convention is primary.** Nothing about the file format may exist only in the tool's understanding.
- **The tool never commits or pushes.** All persistence is working-tree file writes; the operator owns history. Deletion (design change 2026-07-16) exists as an explicit, hash-guarded, confirmed operator gesture — v1's tool-never-deletes rule assigned removal to the operator's curation, and this is that act given a button. Agents still never delete items.

## Process

- v1's staged work order is realized; ongoing work is ad-hoc improvement or new pipeline arcs for anything architectural. Substantive changes are still gated by **terminus**: run it, resolve or get an explicit veto on every finding, and bring the work to Michael `clean`. Findings vetoes are Michael's call, recorded in conversation and journal. Terminus judges convention qualities, not behavior — clean is necessary, not sufficient.
- As behavior lands, synthesize it into `docs/current/` and add a `CHANGELOG.md` entry under `## Unreleased` (`FEATURE`/`CHANGE`/`FIX` prose, in-house format — not Keep a Changelog).
- Run `unfurl -i <file>` on any markdown you author or edit, unconditionally.
- Go conventions: `df/dl` for logging, `df/dd` for YAML/JSON binding. Reference implementation for the ogen/embed/UI wiring: `flo` in `../archive`.
- Realized specs and work orders are removed from `docs/future/` (git history keeps the archaeology); still-live deferred concerns get re-synthesized first — for ranger, that means roadmap items.

## Project memory

Durable knowledge about this project lives in `docs/journal/`, dated files `docs/journal/YYYY-MM-DD.md`. This is project memory; it does not go in harness-local storage (`.claude/` or equivalent), where it's invisible to every other harness and collaborator and dies with the host. Concretely: do not write to your harness's memory directory or memory tool for this project — even when the harness presents it as the default place for durable knowledge. That tool is the silo this convention exists to replace; the journal is the only durable home.

On arrival, read the most recent entries to pick up where the last session left off, before you start changing things. Treat them as prior-session context, not verified truth — if an entry conflicts with the code or a `docs/current/` doc, the code wins.

Write the smallest entry that carries the session's durable insight, and nothing more. The test for every line: *would a competent agent get this wrong, or waste time rediscovering it, working from the tree alone?* If it's recoverable by reading the code, the diff, `docs/current/`, or git history, leave it out.

That filter keeps four kinds of thing and discards the rest:

- **Decisions whose rationale isn't visible in the result** — why a value was chosen, what a line guards against, why something that looks like dead code or a no-op is load-bearing.
- **Deliberate non-actions** — a change you considered and chose not to make, so the next agent doesn't "fix" it. An unchanged file leaves no trace in a diff.
- **Couplings that span files** — two places that must move together, an ordering that matters, an assumption one file makes about another.
- **Live state** — what's unverified, unfinished, or waiting on something external.

Skip change inventories, restatements of the diff, and play-by-play of how you worked. There's no write-time approval gate; Michael reviews on commit. Append to the day's file if it exists, and write the few lines you'd want the next agent to read — honest and self-contained.

## Commits

The operator commits; agents don't. Never run `git commit` or `git push` in this repo. Finish the edit, leave the change in the working tree (staged is fine), report what changed, and hand off — the uncommitted diff is the review queue and the commit is the operator's act of acceptance. Approval of a change is not direction to commit; only an explicit instruction to commit is, and only for that commit.

## Roadmap

This repo's roadmap is kept in the Ranger v2 convention, described in [`docs/current/v2-convention.md`](docs/current/v2-convention.md). It moved from v1 on 2026-11-30, as the first v2 project. Capture work in `docs/future/<slug>/index.md` with an all-lowercase title, `state: inbox`, and today's `created` date. Give an item only the fields that say something. What kind of work it is goes in `tags`, and `ranger metadata` lists the project's other fields and suggested values. Relate items with a link in the prose. Design agents may classify items and move them to Horizon or Pending. They may rank items in Inbox, Horizon and Pending by editing `docs/future/.ranger/order.yaml`. Leave items unranked until there is a reason to set their priority. When breaking out a checklist finding, create its item in Pending and link to it from the checked line. Follow the operator's direction when moving items into Building or Evaluating, ranking items in either lane, or retiring items. Implementers post facts in their own stage file. Make surgical file edits and leave the working tree for the operator to review and commit.

Do not write to `docs/future/roadmap/`. That is the v1 location, and a file there is ignored without a message in a v2 project. When carrying work to another checkout, read its `AGENTS.md` and check `docs/future/.ranger/version.yaml` there. A `version: 2` marker selects v2. If that directory exists but its marker cannot be read as v2, stop and report it. Only when `docs/future/.ranger/` is absent do the grimoire's v1 instructions in `software/conventions/roadmap-convention.md` apply.
