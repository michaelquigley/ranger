---
title: the API
created: 2026-07-14
---

# the API

Contract-first: `internal/api/specs/ranger.yml` (OpenAPI 3.0.3) is the single source of truth, with the ogen-generated server code (`--clean`) committed beside it in `internal/api`. Hand-written handlers live in `internal/server`, implementing the generated `Handler` interface flo-style: constructor-injected project set, every load fresh from disk — the server holds no snapshot, because files are the truth and other writers never stop. Reads load once; a mutation loads twice, deliberately: once inside the workspace gesture as its guard preflight, and once after the write to build the response board from disk truth rather than from what the mutation thinks it did. Model↔wire translation happens at this edge only. No auth; the binding is localhost-only under both serve and the daemon.

The contract is project-scoped: every operation except the index lives under `/projects/{project}`, and every handler resolves the project name first — through a config source consulted fresh per call — before proceeding against that workspace. An unknown name is a typed 404; a config-source failure is the request's plain error. Project *names* address everything on the wire; filesystem roots stay in the config and route nothing. Paths may still *inform*: error diagnostics and the collision-recovery fields (`tempPath`, `sourcePath`, `destPath`) describe the operator's own disk and stay absolute, because the operator's next move is opening that file. Addressing by name keeps the wire contract stable when a root moves on disk; informative paths keep an error actionable.

## the surface

- `GET /projects` — the project index: each configured project's name and availability (`available` plus an `error` diagnostic for a root that failed its load, judged by a fresh load at request time), its numeric `convention` (1 or 2) when detection succeeds, its `dirty` verdict where git can answer, and which project is the default. This is what the selector renders, and what the bare `/` consults to redirect.
- `GET /projects/{project}/board` — lanes in lifecycle order; each card carries filename, title (empty when unreadable — show the filename), its readable state and created date when they exist, tags/subsystems/milestone/source/log, flags, and its content `hash`; each lane carries `rankedCount`, the boundary between the ranked prefix and the computed unranked tail. The board carries `orderVersion` — `.ranger/order.yaml`'s hash or the `"absent"` sentinel, because absence is a version — and `project`, the configured name (slug-shaped everywhere, serve's synthesized entry included). It also carries the saved-filter set: `savedFilters` (from `.ranger/filters.yaml`, empty included) and `filtersVersion` (its hash or the `"absent"` sentinel); when the file exists but can't be read, both fields are absent — degraded, never a board failure.
- `GET /projects/{project}/search?q=` — case-insensitive substring search over titles and bodies, computed against a fresh disk read per query; returns matching filenames.
- `GET /projects/{project}/items/{filename}` — raw `content` + parsed card + `hash`; 404 for a name that doesn't exist.
- `POST /projects/{project}/items` — capture into inbox. Empty and empty-slug titles are prevalidated to a typed 400 with no draft file written. A fresh-load preflight runs between project resolution and the draft write, so a degraded project refuses capture with its repository error, bytes untouched. A slug collision is a 409 carrying the preserved `.capture-` temp path.
- `PUT /projects/{project}/items/{filename}/content` — raw save; a state-changing save runs the ranked-transition cleanup.
- `POST /projects/{project}/items/{filename}/state` — transition, or transition-and-place with `position`, which indexes the destination lane's ranked list only.
- `PUT /projects/{project}/order/{lane}` — `filenames` is only the resulting ranked prefix, never the whole displayed lane.
- `PUT /projects/{project}/filters` — replace the saved-filter set whole under `expectedVersion`; filters.yaml is tool-rendered, so every mutation is the full resulting set. Empty and duplicate filter names are prevalidated to a typed 400. A filter carries include/exclude values per dimension plus the optional absence flags (`noTags`, `noSubsystems`, `noMilestone` — match only cards where the dimension is unspecified), present on the wire only when true.
- `POST /projects/{project}/items/{filename}/retitle`, `POST /projects/{project}/items/{filename}/rename-to-slug` — the rename gestures; both return the landing filename.
- `POST /projects/{project}/items/{filename}/delete` — the operator's curation gesture: removes the file and its order.yaml entries in one hash-guarded gesture.

Every mutation carries `expectedHash` and/or `expectedOrderVersion` — the order version is required on *every* gesture that can touch order.yaml, never conditional on whether the item happens to be ranked. Every mutation success returns a fresh board, rebuilt from disk truth after the write.

## v2 reads

- `GET /projects/{project}/v2/project` returns `roadmap` and `queue` as ordered lanes of slugs, each view in its own lane order: lifecycle order for the roadmap, most active first with the Inbox last for the queue, with one `items` map keyed by directory slug. Its summaries carry the title, effective state, the `index.md` hash (empty when it cannot be read), kind, dates, tags, typed link targets, checklist counts, Needs you, flags, and Building progress with the posted verdict and its broker. The project payload also carries all requests and flags, including flags owned by a line in a view file.
- `GET /projects/{project}/v2/items/{slug}` returns the raw `index.md`, its hash, the same summary, links in both directions, design presence, and the plan and stage facts. The plan lists stages in order and the stage map reports every file found by name. The sidecar file list uses paths relative to the item directory. The item read returns a 404 when the slug is absent.
  - `document` is present when the frontmatter cannot be read as a mapping. Its `reason` is `fence` for a missing or unterminated fence, `syntax` for YAML that does not parse, `not_mapping` for a root that is not a mapping, or `alias` for YAML refused for an anchor or alias. Its `message` begins with `index.md`. `content` and `hash` stay available for a raw repair.
  - `fieldDiagnostics` lists each `kind`, `tags`, `subsystems` or `milestone` field that is present but unreadable, with its `field`, its `source` and the `message`. `source` is diagnostic context for display, not an exact span to edit. It is usually the field's lines as written. When the key's line does not begin with the plain key, as in a flow mapping or a quoted key, `source` falls back to that one line. For a quoted key with a multiline value, that leaves the value out. An absent field is not listed, and the item's flags are unchanged.
  - `suggestions` carries the project's `tags`, `subsystems` and `milestones` from `.ranger/metadata.yaml`, read fresh with each item read, in file order. A list the file does not declare is absent, and a declared empty list is `[]`. When the file cannot be read, `error` names it and no list is present. The error stays in this response and never fails the project or the item.

Both reads load the files fresh. Each readable view carries the hash of its file or the `"absent"` sentinel when the file is missing. An unreadable view carries its own error and an empty lane array with the version omitted. The other view, item summaries, and detail reads still work. An unreadable item, plan, or stage appears through item flags. An invalid version marker fails convention detection and appears as a project error in the index.

## v2 gestures

Every v2 mutation sits under `/projects/{project}/v2/`, refuses a v1 project with a typed 400 naming both conventions, and answers with the v2 project payload read fresh after the write.

- `POST /projects/{project}/v2/items` — capture into the Inbox as `<slug>/index.md`. Empty and empty-slug titles are prevalidated to a typed 400 with no draft written, and a fresh-load preflight refuses a degraded project before any write. A directory that already exists is a 409 `slug_collision` carrying the preserved draft's `tempPath` and the `destPath`. Success answers with the `slug` and the fresh `project`.
- `POST /projects/{project}/v2/items/{slug}/state` — `state` and `expectedHash`, which a surface takes from the item's summary, with an optional `place` of `view`, `before` or `after`, and `expectedVersion`. The state is written first, the view second.
- `PUT /projects/{project}/v2/items/{slug}/content` — `index.md` verbatim under `expectedHash`. Content whose frontmatter holds a YAML anchor or alias in its first YAML document is a typed 400 that names it, and the file is left as it was. Other malformed content still saves. That includes a second YAML document inside the fences, even one with an anchor, and the item read then reports it as unreadable.
- `POST /projects/{project}/v2/items/{slug}/delete` — under `expectedHash`, `expectedRoadmapVersion` and `expectedQueueVersion`.
- `POST /projects/{project}/v2/views/{view}/place` — `slug`, `before` or `after`, and `expectedVersion`, where `view` is `roadmap` or `queue`.
- `POST /projects/{project}/v2/views/{view}/remove` — `slug` and `expectedVersion`.

A view version is the file's hash, or `"absent"` to create it. A gesture the files cannot express, such as an anchor the view does not hold, a frontmatter key that does not begin its own line, or an unreadable view, is a typed 400 naming why, with nothing written.

## the dirty verdict

Three v1 surfaces carry an optional `dirty` boolean: each card (this item's file is uncommitted), the board (anything under the roadmap directory is uncommitted — items, order.yaml, and assets alike), and each project-index entry (the board's verdict, judged per project at index time). The verdict comes from one read-only `git status --porcelain` shelled out per request, scoped to the roadmap directory; modified, staged, and untracked all count, because every one is work the operator hasn't committed. Where git can't answer — no git binary, a root outside any repository — the field is absent, never `false`: unknown is missing information, not cleanliness. This is the one place the tool consults git, and it only reads (the 2026-07-21 design change that opened it is exactly that narrow); altering git state remains outside the tool's jurisdiction entirely.

In v2 each item and view file carries a `git` object with `unstaged`, `staged`, and `new` booleans when Git answers. Both views and all summaries share one status call scoped to `docs/future/`. Changes accumulate across all paths under an item. An untracked `index.md` marks the item new. Other untracked files add an unstaged mark. An untracked view file is new. Renames mark their destination. The project index runs status once per detected project using its convention's scope. A removed v2 item still dirties the index entry until the deletion is committed.

## the error family

The typed conflict (409) carries a machine-readable `reason`:

- `item_conflict` / `order_conflict` / `filters_conflict` / `view_conflict` — a guard refusal: the view went stale; the client reloads. Split by which file's guard tripped; `view_conflict` is a v2 `roadmap.yaml` or `queue.yaml`.
- `slug_collision` — a no-clobber refusal, carrying structured recovery paths: `tempPath` (capture: the preserved draft), `sourcePath`/`destPath` (retitle, rename-to-slug) — so the collision affordance the workspace guarantees survives to the browser surface.

An unknown `{project}` is a 404 `errorResponse` on every scoped operation. An operation for the other convention returns a typed 400 naming the actual and required conventions before it can load or mutate the project. Refusals that are neither conflicts nor server faults — rename-to-slug against an unreadable or empty-slug title — are typed 400s. Everything else, including partial two-file failure and repository-level errors on a degraded project, lands in the default error response with the server's message verbatim.

## tests

`internal/server` tests run against temp-dir workspaces through project-scoped calls and pin the guard wire semantics: stale item hash → 409 `item_conflict`; stale order version → 409 `order_conflict`; expected-absent against a present order.yaml refuses while the same expectation against a genuinely absent one creates it; partial two-file failure surfaces the plain "…but order.yaml was not updated" report; capture and retitle collisions carry their recovery paths; mutations return boards that reflect the write; an unknown project 404s.

The v2 gestures are tested twice. `internal/v2/workspace` runs each one against a copy of a rehearsal fixture and compares the whole tree before and after: exact bytes for the files that express the gesture, and every other file byte-identical. Stale hashes and versions, and refusals, leave the tree unchanged. `internal/server` drives every v2 mutation through the generated client and router, and pins `view_conflict`, the typed 400s, the capture collision's preserved draft, and the wrong-convention refusal.

The dirty verdict is pinned both ways: a git-backed fixture walks one modified item's flag across card, board, index, and item detail — the untouched sibling staying present-and-clean — and a git-less fixture proves absence on every surface.

Four acceptance checks prove the project scoping rather than assuming it: a contract-path census over the parsed spec (every operation except `GET /projects` under `/projects/{project}`, exactly once); one read and one mutation driven through the generated client and generated router, proving the wire paths compose; cross-project asset assertions (`/roadmap/a/…` can only serve project a's bytes, unknown projects 404, traversal spellings never cross); and the degradation-and-heal story on one server instance — index flags the broken root with its error, its board returns the repository error while the healthy board works, capture refuses byte-for-byte untouched, and an on-disk heal recovers index and board on the next request with no rebuild.
