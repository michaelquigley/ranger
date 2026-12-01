---
mercurius: ready_to_build s_Fm1UH1qg9BAU
stages:
  - read-the-files
  - serve-the-reads
  - show-the-reads
  - gestures-below-the-ui
  - gestures-in-the-ui
  - close-out
---

# Ranger v2 plan

Paired with the [design](design.md). Its "The first design" section is the authority on behavior. This document holds the mechanism: where the code goes, in what order, and what each stage has to prove. Each stage has its own file under `stages/`, in the order the frontmatter lists them.

The design and this plan were written as a spec and a work order, and their text still uses those names.

## delivery

Six stages, landed in order. Each stage ends with `make test` green, terminus `clean` (every finding resolved or vetoed by Michael), its behavior synthesized into `docs/current/`, and a `CHANGELOG.md` entry under `## Unreleased`. Then it stops for Michael's review. The operator commits.

The posture is the project's: prototype-first. The format can change during the trial, so build the plain thing. Do not add corner-case hardening the spec does not ask for.

This repository moved to v2 after stage 4, once capture and `ranger state` worked from the command line. Stage 3 alone was not enough: the operator had no way to create or edit an item. Other projects follow stage 5.

One precondition sits outside this repository. Stage 2 widens the status read's scope for v2 projects, and the terminus quality `projects/ranger/no-git-integration` used to sanction it for the roadmap directory only. The quality was amended on 2026-11-24 to allow `docs/future/` for a v2 project from the one invocation site. That amendment has to be committed in terminus-canon before stage 2 is reviewed.

## grounding

What exists, and what v2 builds beside.

- `internal/model` is the pure v1 domain: five states including `researching`, `Slug`, the flags, and `ComputeBoard`. `internal/slug` owns the shared slug rule. `model.Slug` is the compatibility entry point used by v1, `internal/config` and the server.
- `internal/document` is the only package that imports `gopkg.in/yaml.v3`, which the terminus quality `surgical-writes` requires. Its two-pass parse (`parseMapping`, `scanSpans`, `nodeToPlain`), its scalar emission (`emitScalar`) and its span patch are unexported. `Hash`, `CompareAndWrite`, `FinalizeLink`, `VersionAbsent`, `ConflictError` and `CollisionError` are exported.
- `internal/workspace` holds v1's load and gestures against `docs/future/roadmap/`, `DiscoverRoot`, and the program's one `git status` invocation in `gitstatus.go`.
- `internal/server` resolves a project name to a v1 workspace (`Projects.Resolve`), judges availability by a v1 load (`Projects.Index`), and translates model to wire in its handlers. `buildMux` in `cmd/ranger/serve.go` mounts the API, the `/roadmap/` asset route and the SPA.
- `internal/api/specs/ranger.yml` is the contract. `projectStatus` has no convention field. `census_test.go` requires every operation except `GET /projects` to sit under `/projects/{project}`.
- `ui/src`: `App` chooses `ProjectBoard` or `DefaultRedirect` from the URL. There is no router. `ProjectSelector` is a helper inside `App.tsx`. Tests are vitest over pure functions; there are no component tests.
- `cmd/ranger`: the root command is capture, beside `list`, `state`, `serve`, `daemon`, `desktop` and `version`. `discovered()` wraps `DiscoverRoot`.

## shared mechanism

**Packages.** v2 lives in `internal/v2/document`, `internal/v2/model` and `internal/v2/workspace`. `internal/document` gains one new file that exports the convention-neutral primitives v2 needs: the two-pass field parse with write spans, a top-level sequence parse with line numbers, scalar emission, and span replacement. No existing function in `internal/document` changes, and its byte-exact fixture suite passing untouched is the proof. v2 packages never import `yaml.v3`. The slug rule moves to a leaf package of its own. `model.Slug` stays as a pass-through, so no v1 call site or test changes, and `internal/v2/model` imports nothing from `internal/model`.

**Detection.** When `docs/future/.ranger/version.yaml` exists and reads `version: 2` the project is v2. Without a `docs/future/.ranger/` directory it is v1, including the no-roadmap-yet case v1 already handles. A `.ranger/` directory with no `version.yaml`, a `version.yaml` that cannot be read, and any version other than 2 are each a project error naming the file. `version.yaml` wins: in a v2 project a `docs/future/roadmap/` directory is an item when it holds an `index.md`, and is otherwise left alone like anything else there. Ranger never writes `version.yaml`. One function answers this for the CLI and the server. `DiscoverRoot` gains `docs/future/.ranger/` as a claim beside `docs/future/roadmap/`. In a tree without that directory it walks exactly as before, and the `.git` check stays `Lstat` only.

**Reading a project.** Items are the directories directly under `docs/future/` whose name does not begin with `.` and that hold an `index.md`. An item's key is its directory name: views, links and every lookup use it. The slug of the title is used at capture and for the mismatch flag, and nowhere else. For each, read `index.md` (raw bytes, hash, parsed), whether `design.md` exists, `plan.md` if present, the stage files, and the names of its other files. Then read `.ranger/roadmap.yaml` and `.ranger/queue.yaml`. A view file holds one slug per line. A flow-style list is read as well, and becomes one per line when a write targets the file, as v1 does for a flow lane. An absent view file is an empty list with the absent version, and so is an empty or comment-only one with its own version. An unreadable one is that view's error and nothing else's. Every load is a fresh read, and a load writes nothing.

**Symlinks.** The v2 reader follows none. Before it opens or lists anything it checks each project-relative component with `Lstat`, as the asset handler does. A symlink at `docs`, `docs/future`, `.ranger` or `version.yaml` is a project error naming it, and a symlinked view file is that view's error. A symlinked directory under `docs/future` is not an item. A symlinked `index.md`, `design.md`, `plan.md`, `stages` directory or stage file counts as missing. `DiscoverRoot` tests the `.ranger` claim with `Lstat`, so a symlinked one still claims the root and detection reports it. v1's reader does not change. The check is best-effort against the tree as found: a path swapped for a symlink between the check and the open is out of scope, root discovery's existence probes are not reads, and the asset route keeps checking from the directory it serves.

**Item fields.** The claimed keys are v1's plus `since`, `kind`, `includes`, `requires`, `blocked_on` and `needs`. `title`, `state` and `created` stay required. Each field validates independently, as in v1: a bad `kind` is a malformed flag and the item keeps its lane. An unreadable `state` is Inbox. A link entry is `slug` or `project:slug`, split at the first colon.

**The body.** A line scan, with no markdown library. Outside fenced code blocks, a list line starting `[ ]` or `[x]` is a checkbox. Checkboxes are counted in the prompt only, above the first `##` heading. Links are read across the whole body: an inline link with a relative target is judged by the shape of its path. Resolve it lexically from the item's directory. When it lands at `docs/future/<name>/…`, with `<name>` not the item's own directory and not dot-prefixed, the target slug is `<name>`, derived before any existence check. An item named `<name>` makes it a link. No directory named `<name>` makes it a missing target. A directory that is not an item makes it nothing. Reference-style links are not read. Only `index.md` is scanned in this work order.

**Plans and stages.** `plan.md` frontmatter is optional and claims `mercurius` and `stages`. A stage is `stages/<name>.md`, claiming `title`, `status`, `terminus`, `needs` and `accepted`. A listed stage with no file, a stage file that is not listed, and a plan or stage file that does not parse are each a flag on the item.

**The model.** Pure functions over the loaded project.

- **Views.** The roadmap's lanes run Inbox, Horizon, Pending, Building, Evaluating. The queue's run Building, Pending, Evaluating, Horizon, Inbox. The model returns each view's lanes in that view's order, so the CLI and the UI agree. Inbox holds every `inbox` item in both views, whether or not a view file lists it, by `created` then slug. Horizon and Pending hold the view's members in list order. Building and Evaluating hold the view's members with those that need you first, then by `since`, newest first, undated last, then slug. An item needs you when it or one of its stages has a `needs` line, or one of its stages is `built` without `accepted`. The first occurrence of a slug in a view file wins.
- **Links.** Each item's links out, typed and from the body, and its links in.
- **Where an item is in Building, and its verdict.** Progress follows the ordered `stages` list, not the files found. A listed stage that is missing or does not parse holds its position as not started and not accepted. Every verdict carries its broker's name. With a `plan.md`, apply these in order and stop at the first that holds:
    1. **Complete.** The plan lists at least one stage and every listed stage carries a valid `accepted`. The row reads all stages accepted, with no verdict.
    2. **Started.** Any listed stage carries a `status` or an `accepted`. The row reads "stage k of n" for the first stage without `accepted`, with its status and its `terminus` value, empty when it has posted none.
    3. **The plan itself.** Plan in review until `mercurius` begins `ready_to_build`, then ready to hand off, or no stages listed when the list is empty. The verdict is the `mercurius` value, empty when none is posted.

    Without a plan: designing when `design.md` exists, otherwise no design yet.
- **Needs you.** Every `needs` line on an item or a stage, plus every stage that is `built` without `accepted`.
- **Flags.** The spec's list. A flag's owner is an item, or a view line named by its view file and slug. The in-neither-view flag needs both views readable: an absent view file is an empty view, and an unreadable one is unknown. A missing link target, typed or from the body, is flagged on the item that wrote the link. A `project:slug` link is never flagged.

## not in this work order

- Migrating any project. That is a curation session in the trial project, after stage 3, on Michael's word.
- Filters, saved filters and search on the v2 surfaces.
- Everything in the spec's "Deferred, and why".
