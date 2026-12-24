# CHANGELOG

## Unreleased

FEATURE: **Edit metadata on several Queue items at once.** Pick individual rows or filter the Queue and check the box beside **item** to select all visible rows across lanes. Press the pencil beside the copy buttons. Set, add, remove, replace or clear any number of fields together, and see the result in the rows before you apply it. Every item is checked before the first write, so a file that changed in the meantime stops the whole edit.

## v0.2.0

Ranger's [v2 roadmap convention](docs/current/v2-convention.md) gives each item its own directory. A quick note in Inbox can grow into a design and a plan, with each stage of the work recorded alongside it. Existing roadmaps stay on v1 until you [adopt v2](docs/current/v2-convention.md#adopting-v2-in-a-project), one project at a time.

CHANGE: **V1's order file moves on first load.** Ranger moves `docs/future/roadmap/order.yaml` into `docs/future/roadmap/.ranger/` alongside saved filters, keeping the contents intact. Commit the rename and update any scripts that use the old path.

CHANGE: **Six new command names are reserved, even in v1.** If a capture title starts with `roadmap`, `queue`, `needs`, `show`, `flags` or `metadata`, quote the whole title, as in `ranger "queue follow-up"`. A command name on its own still runs the command.

FEATURE: **Roadmap and Queue share one order.** Roadmap shows v2 items on a board, while Queue lists them in a table with Evaluating first. Drag an item beside another in either view and it moves in both, even with a filter active. Drop on a lane heading to change lanes and keep the item's rank.

FEATURE: **Each v2 item lives in `docs/future/<slug>/index.md`.** Edit its fields or the raw Markdown, check off tasks in the opening section and follow links to related items. Ranger shows links in both directions and tells you which lane each item is in.

FEATURE: **Needs you** brings together open requests and stages waiting for your acceptance. Run `ranger needs` to see that list in the terminal or `ranger flags` to find broken links, missing stage files and other problems.

FEATURE: **Saved filters control both the items and the layout.** Try `state:pending | tags hide:empty hide:inbox` to see just Pending and its tags. Set a saved filter as the default for either view, then narrow it without changing the original. Both `ranger roadmap` and `ranger queue` accept the same text with `--filter` or a saved name with `--saved`.

FEATURE: **Queue can copy a list of items** as titled Markdown links or plain directory paths. Shift-click to pick a range.

FEATURE: **Projects can define their own fields** alongside tags. Declare a field such as `milestone` in `docs/future/.ranger/metadata.yaml` or share it across projects in `~/.config/ranger/metadata.yaml`. Run `ranger metadata` to see what's available in the editor and filters.

FEATURE: **Keep a roadmap in a separate checkout** by linking `docs/future` to it. Both v1 and v2 read and write there, and Git marks reflect the checkout that holds the roadmap.

FEATURE: **Other apps can [embed Ranger](docs/current/ui-and-serve.md#embedded-in-a-host).** In Mega, you can work with a v1 board or a v2 project alongside a conversation.

FEATURE: **Serve several projects without a desktop tray** with `ranger serve --config <file>`. For one project, `ranger serve --project <directory>` lets you start Ranger from anywhere.

FIX: Ranger now shows uncommitted roadmap changes when the project sits in a subdirectory of a Git repository.

CHANGE: GitHub Actions now packages Linux amd64 builds for `push feed`. Tagged releases use the same archive.

## v0.1.2

FEATURE: absence filters — typing `no:tags`, `no:subsystems`, or `no:milestone` into the search box narrows the board to cards where that dimension is not specified at all. Absence has no chip to click, so the search box doubles as its keyboard: a complete token leaves the input and becomes ordinary filter state (a dashed `no x` pill in the filter bar; any remaining text stays a plain search), so absence filters compose, save, and highlight exactly like clicked ones. Absence occupies its dimension exclusively — toggling it displaces that dimension's includes and excludes, and any value click displaces it back. Saved filters carry the flags as `no_tags`/`no_subsystems`/`no_milestone` in filters.yaml and `noTags`/`noSubsystems`/`noMilestone` on the wire, present only when true.

FEATURE: saved filters — the active board filter saves under a name and comes back with one click. `save` in the filter bar opens an inline name input; saved filters render as header pills (click applies, `×` deletes, and the pill matching what the board is currently showing carries an accent highlight — derived from the filter state itself, so it clears when the filter is edited past the saved shape), with a same-name save updating in place. The set lives in `docs/future/roadmap/.ranger/filters.yaml` — published with the roadmap so saved lenses travel with the cards — served on the board payload and replaced whole through `PUT /projects/{project}/filters` under a `filtersVersion` hash guard (stale writes are 409 `filters_conflict`). The file is the first tool-rendered document: re-emitted whole on every save by hand-built strings (never a YAML encoder), hand edits honored on read and re-canonicalized on the next save. An unreadable filters.yaml degrades — the board sails on without its pills, never failing over its lens.

FEATURE: "not" filters — alt-clicking a tag chip, subsystem chip, or milestone badge filters it *out*: cards carrying the excluded value drop from the view, and the header pill reads `not x`. Plain click still includes; a value clicked into the opposite polarity flips rather than stacking, the milestone slot stays single-select across both polarities, and excluding a milestone keeps unmilestoned cards. Client-side presentation only, composing with every existing filter and the search box.

CHANGE: the item body has a documented shape — everything above the first `##` heading is the prompt, and supporting material that isn't the prompt (`## why` for justification, `## background` for a longer description) lives in named sections below it. The modal gives the prompt primacy accordingly: the prompt sized a step up, supporting sections a step down behind a rule and under quieter headings. Presentation only — sections are conventional and never validated, nothing parses prose to find them, no frontmatter field was added, and every existing item renders exactly as before.

FEATURE: the board reloads itself — a quiet two-second poll runs the same fresh board-and-index reads a manual refresh runs, so changes from any hand (editor, CLI, agent, another window) appear on their own, dirty markers and project availability included. The poll is visibility-gated (a hidden tab is silent; returning to one triggers an immediate tick), never applies mid-drag, and preserves object identity on unchanged reads so a quiet tick repaints nothing. An open item modal rides the same clock — the fresh board's hash for the item is the change signal, so an edit from any other hand re-renders the open item too, while raw edit, retitle, and delete-confirm are never stomped; an item deleted elsewhere surfaces its 404 plainly. Manual refresh still works and is never required.

FEATURE: dirty git highlights — the board shows what's uncommitted. A card whose file is dirty (modified, staged, or untracked alike) carries a quiet red left-edge accent, the board reports a roadmap-wide verdict (order.yaml and assets included), and the project selector suffixes dirty boards with the git vernacular's `*`, so the open list answers "is everything committed?" across every board at once. The verdict rides three optional wire fields (card, board, and project index), judged by a read-only `git status` scoped to the roadmap directory, fresh per request; where git can't answer — no binary, a root outside any repository — the fields are absent and the UI shows nothing, never a pretended cleanliness. This narrows the never-touches-git rule to never-*writes*-git (a recorded design change): the tool reads status and nothing more — no git library, no staging, no commits, ever.

FEATURE: `ranger desktop integrate` installs the linux launcher surface — a FreeDesktop entry that starts `ranger daemon`, plus the binoculars mark rendered into the hicolor icon theme at four sizes. The id is reverse-DNS (`com.michaelquigley.ranger`), matching the tray AppID and never shadowing the ranger file manager's system entry. `ranger desktop remove` deletes exactly what integrate installed.

## v0.1.1

FEATURE: `ranger daemon` — the tray-resident serving story: one process serving every root named in `~/.config/ranger/config.yaml` (hand-edited, read-only, re-read fresh per request so edits land without a restart), with the binoculars mark in the tray and a two-item menu — `open board` firing the default browser at the board URL, and quit. The board grows a project selector in the header: the project lives in the URL (`/p/{name}`, bare `/` redirecting to the configured default), available projects list by name, unavailable ones stay visible flagged with their diagnostic, and a broken project shows its error in the body region under a live header — never a page-replacing panel — so healthy projects stay one click away. A broken root degrades and heals per request; only the daemon's own config and port fail-fast at startup. `ranger serve` is unchanged in spirit: the same server, synthesized down to one discovered project, no tray. No webview, no CGO — browser windows are the window manager.

CHANGE: the HTTP contract is restructured project-scoped (breaking, absorbed by v0.1.x): every operation moves under `/api/v1/projects/{project}/…`, a new `GET /projects` returns the project index (names, availability with diagnostics, the default), and the asset route becomes `/roadmap/{project}/…` with every containment property intact. `board.project` now carries the *configured* name — slug-shaped everywhere, including serve's synthesized entry, so it changes for any root whose basename isn't already a slug. Project names address everything on the wire; filesystem roots stay config-private. Both sides of the contract are regenerated together; the SPA calls through a project-bound client factory.

FEATURE: item bodies can reference images and attachments relative to the roadmap directory (`images/sketch.png`) and the board displays them — a read-only `/roadmap/` route serves the roadmap directory's files (fresh disk read per request, files only, root-confined: no symlink or dot-prefixed path component is ever served), and the item modal resolves relative markdown urls against it, matching how Obsidian and GitHub read the same links.

FIX: cross-lane drops no longer reshuffle the destination lane after release. Same-lane hover moves only dnd-kit transforms — board state kept the card at its lane-entry slot — so the release frame rendered it mis-placed, then the whole lane animated into position when the server responded. The cross-lane path now repaints the placement synchronously before awaiting the server (`optimisticPlaced`, the twin of the within-lane path's `optimisticRanked`), so the release frame already shows the final arrangement and the response confirms it with nothing left to move.

CHANGE: the binoculars mark is redrawn — the first drawing's solid objective discs read closer to owl face than field glasses. Now a front three-quarter view (ring objectives, barrels receding up-inward to the eyepieces, hinge wheel between), with masked separation gaps so the mark stays crisp on any tab background. Favicon and header mark share the drawing.

CHANGE: the project is renamed vane -> ranger — the vision matured through use into a thinking tool for developing scouting intelligence over a product's territory, and the name follows. Module path `github.com/michaelquigley/ranger`, binary `ranger`, env var `RANGER_EDITOR` (EDITOR fallback unchanged), spec `specs/ranger.yml`, new binoculars mark. Earlier changelog entries keep the old name as history.

CHANGE: the lifecycle ends at evaluating — `done` and `dropped` are retired (a recorded design change from pilot experience). An item is a prompt: realized or declined prompts are deleted via the delete gesture, their information synthesized into the project first; git history keeps the archaeology, and the board never accumulates terminal residue. Existing `state: done`/`dropped` items surface as malformed-flagged cards in inbox for re-triage or deletion.

FEATURE: search — a header search box backed by `GET /search?q=`: case-insensitive substring match over item titles and bodies against a fresh disk read (no index, no store), debounced in the client, with the match set composing with tag/subsystem/milestone filters. Escape clears.

FEATURE: `subsystems:` — a second optional claimed list field naming the parts of the stack an item impacts, for combined projects with distinguishable parts. Rendered as outlined mono chips (visibly a different species from the solid genre tags), AND-filterable like tags and composing with tag and milestone filters; shown in the item modal's metadata block. Schema addition recorded in the grimoire's roadmap-convention note.

CHANGE: the board carries `project` (the discovered root's name), shown in the header beside the mark and in the browser tab title.

FEATURE: item deletion — the operator's curation act given a gesture (a recorded design change from v1's tool-never-deletes rule): `POST /items/{filename}/delete` removes the file and its order.yaml entries in one hash-guarded gesture, surfaced in the item modal behind an inline confirm. Agents still never delete items.

FEATURE: `milestone:` — a new optional claimed frontmatter field (release-train form, e.g. `v0.1.x`), flowing through the whole stack: document schema (duplicate/shape validated like every claimed field), API card, board display (small mono badge on cards), and single-select milestone filtering composing with tag filters. The grimoire's roadmap-convention note carries the schema addition.

CHANGE: the item modal's metadata row of chips became a structured metadata block — labeled rows (state, created, milestone, tags, source, file) in a bordered grid.

FEATURE: tag filtering on the board — clicking a card's tag chip narrows the board to items carrying every selected tag (forge-style AND), with active filters shown in the header for removal; lane counts and ranked boundaries follow the filtered view.

CHANGE: drop placement is anchor-based — the moved card lands directly beside the card it was dropped against in the lane's full order — which makes dragging work under active filters: hidden neighbors stay put, and a drop targeting an unranked card or empty space serializes as end-of-ranked-list.

CHANGE: board presentation tuning — the whole UI scales from the root font size (115%, one number in `style.css`, with px dimensions converted to rem and icons to em), lanes are 25% wider, cards no longer show log stamps on their faces (the item modal keeps them), and tag chips render 10% smaller.

## v0.1.0

CHANGE: the board UI moved to a light theme with the house fonts (Source Serif 4, Source Code Pro, bundled — no CDN), Material Design icon buttons (inlined SVG), and a map-mark logo/favicon.

CHANGE: the item view is now a centered fixed-size modal rendering the body as markdown (react-markdown + GFM), with meta pills, click-the-title retitling, and raw-bytes editing behind an explicit edit mode; the capture modal matches its dimensions.

CHANGE: drags are fully telegraphed — a floating card overlay follows the pointer, cross-lane drags live-open a slot in the destination, and drops apply optimistically with the server's fresh board replacing the preview; gestures always compute against the pre-drag server-truth snapshot, and failed drops restore it.

FEATURE: cards display their tags as colored label chips, sorted for display: the house vocabulary (defect, documentation, enhancement, epic, feature, spike, story, product labels) carries fixed colors matched to the practice's forge boards, and unlisted tags derive stable colors from their text.

FIX: within-lane downward drags landed one position short (dnd-kit's drop index already encodes the final slot); the reorder math moved to `ui/src/reorder.ts` with a vitest table pinning the semantics.

FEATURE: GitHub CI following the terminus shape — vet/test (Go suite, UI vitest, headless-tag compile) on every push and PR, a stamped linux-amd64 build using push's `ci/ldflags.sh` with a verify-stamp gate, and a drafted GitHub release with the tarball (binary + CHANGELOG + docs/current) on `v*` tags.

CHANGE: versioning follows the push pattern (`github.com/michaelquigley/push/build`): figlet `vane version` with ldflags-stamped build detail, `v0.1.x` dev base, and a `make push` depot-vendoring target.

FEATURE: `vane serve` + `ui/` — the localhost board: cobra `serve` (default port 4114, `127.0.0.1` only, startup fail-fast, graceful shutdown) serving the embedded Vite/TypeScript/React 19 board over the ogen API at `/api/v1`, with a `no_ui` build tag for headless binaries. The board renders seven lanes with flag badges, log stamps, and ranked/unranked boundaries; dnd-kit drags express reorder (ranked-prefix PUT, tail drops snap to the boundary) and cross-lane transition-and-place; the item panel edits raw bytes with retitle/rename-to-slug gestures; capture keeps its content through every refusal and shows slug-collision recovery paths. Client types generate from the same OpenAPI spec via openapi-typescript/openapi-fetch; the Makefile follows the archive repo's shape (`build` = npm + `go install`, plus `generate` and `headless` targets).

FEATURE: `internal/api` + `internal/server` — the contract-first API: OpenAPI 3.0.3 spec with committed ogen-generated server code, and handlers implementing the generated interface over a fresh `workspace.Load` per request. Board reads deliver per-card hashes, per-lane `rankedCount`, and `orderVersion` (absence is a version); every mutation carries the guards back and returns a fresh board; the typed 409 family splits `item_conflict`/`order_conflict` from `slug_collision`, which carries structured recovery paths (preserved capture draft, rename source/destination). Guard wire semantics pinned by tests against temp-dir workspaces.

FEATURE: `internal/workspace` — root discovery (roadmap dir, `.git` wall, start-dir fallback), fresh-read snapshots with spec error tiers, and the composite gestures: two-phase capture (draft + no-clobber finalize with four explicit outcomes), transition and transition-and-place with ranked-entry cleanup, reorder, retitle/rename-to-slug with in-place order occurrence replacement, and verbatim content save with effective-lane transition discipline. Every gesture preflights its guard hashes and prunes opportunistically only on order writes; a whole-tree diff suite pins each gesture to exactly its expressing files and lines.

FEATURE: `cmd/vane` — the CLI: `vane [title]` capture through the `VANE_EDITOR`/`EDITOR` cascade, `vane list` (lane-grouped board with ranks and flags), `vane state` transitions, and `vane version`; `-v` re-inits `dl` at debug.

FEATURE: `internal/document` — the byte-shaped layer: two-pass item and order.yaml parsing (yaml.v3 node AST + per-field dd shape validation, claimed/unknown key split, alias resolution), malformed-as-verdict classification, SHA-256 content hashes, surgical line patches for items (`SetState`, `SetTitle`) and order documents (prune, lane rewrite, entry remove/insert, filename replace, fresh-file emission), and guarded writes (`CompareAndWrite` with the absent sentinel, no-clobber `FinalizeLink`). A round-trip fixture suite asserts every patch touches only its expressing lines.

FEATURE: `internal/model` — the pure domain layer: the seven lifecycle states with canonical lane order, the ASCII-mechanical slug rule, card flags (malformed, filename-mismatch), and `ComputeBoard`, implementing the spec's ordering semantics — discard-then-first-occurrence order evaluation, effective-lane handling for unreadable states, inert/prunable entry dispositions, and the created/filename unranked tail sort.
