---
title: serve the reads
status: built
terminus: not_clean 2fab13ed1d9f
accepted: 2026-11-25
commit: 8909dbb
---

- Contract: `convention` on `projectStatus`. `GET /projects/{project}/v2/project` returns one payload: both views as lanes of slugs, an item summary carrying everything the spec's Roadmap card and Queue row show, Needs you, the flags, the two view versions, and the git marks. `GET /projects/{project}/v2/items/{slug}` returns the raw `index.md`, its hash, the summary, links out and in, the plan with each stage's facts, and the item's file list. Regenerate both sides with `make generate`.
- Server: resolve a project to its convention. The index judges availability with the right loader, and `ranger serve` fails fast with it. A v1 operation against a v2 project, and the reverse, is a typed 400 naming the convention.
- `/future/{project}/…` serves `docs/future/` read-only through the existing `Assets` handler, its confinement unchanged. Dot-prefixed segments are refused, so `.ranger/` is never served.
- Git: move the one `git status` invocation into a shared function that takes the scope. v1's `GitStatus` keeps its signature and its results, and its body calls the shared function with the roadmap directory. v2 calls it with `docs/future` and reports, per item and per view file, unstaged changes, staged changes, and new. A path maps to the item whose directory holds it, and the marks accumulate across every path under the item. An item is new when its `index.md` is untracked, and any other untracked file under it is an unstaged change. A rename is attributed to its destination path only, as v1's parser reads it. Unknown stays absent, never clean. The program still has exactly one `exec` site, and it runs once per project per request that reports status, as v1 does. Both views read that one result. The project index's dirty verdict for a v2 project is true when that result holds any entry under `docs/future/`, from the same single call per project per index request, so a deleted item still marks the project. v1's verdict and scope are unchanged. Reword the git rule in this repository's `AGENTS.md` for the v2 scope.
- Error tiers as the seam census records them.

Acceptance:

- Server tests through project-scoped calls show the payload reflecting the fixture.
- With one view unreadable, that view carries its error and the other view and every item are intact. A bad item is flagged, never a failed project.
- Wrong-convention calls refuse. The census test still holds.
- The asset route serves neither `.ranger/` nor another project's bytes.
- A git-backed fixture shows each mark, including a tracked file changed and never staged, and a git-less one shows none. An untracked file added to a committed item reads as an unstaged change, not as new. One item with a staged `index.md` and an unstaged `plan.md` shows both marks, and so does an item whose `index.md` is edited again after staging. After a tracked item is deleted, the index marks the project dirty. The status call runs once for a v2 project payload, and once per project for an index request over a v1 and a v2 project. v1's dirty tests pass unmodified.

