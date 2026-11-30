---
title: show the reads
status: built
terminus: clean 0154c442fa29
accepted: 2026-11-30
commit: c2f9eb0
---

- `App` reads the index, then renders `ProjectBoard`, unchanged, for a v1 project and the v2 shell for a v2 project. `ProjectSelector` moves to its own module so both use it.
- The v2 shell carries the five surfaces of the spec's table, read-only. The surface is in the URL with no router library: `/p/{name}` is the roadmap, then `/p/{name}/queue`, `/p/{name}/needs`, `/p/{name}/flags` and `/p/{name}/i/{slug}`.
- The item page opens with what needs you: one block under the title listing every request on the item and its stages and every stage awaiting acceptance, worded as the Needs you surface words them, with each stage's line leading to that stage. Nothing is available only in a hover. This came from the second hands-on pass. The page then renders the prompt and its supporting sections as v1's modal does, then the fields, links out and in, the plan with stage facts, the design, plan and stage text fetched from `/future/`, the file list, and the flags. Relative URLs in each rendered file resolve from that file's own directory: `index.md`, `design.md` and `plan.md` against `/future/{project}/{slug}/`, and a stage file against `/future/{project}/{slug}/stages/`. The containment check is `makeRoadmapUrl`'s, confined to the project.
- The live poll is v1's: two seconds, visibility-gated, identity-preserving. An open item page re-reads its detail and the design, plan and stage text it shows on every tick, because those files change while `index.md` does not. It fetches that text with the browser cache bypassed (`cache: "no-store"`), since the asset route sends no cache directive.
- Marks for needs-you, flagged and git.
- The queue table follows the model's lane order and leaves out a lane with no rows. This came from the first hands-on pass: with one lane order for both views, the queue put work in flight below work not yet started.

Placement here is a starting position. Expect a hands-on loop.

Acceptance:

- Vitest covers the new pure helpers.
- A smoke run shows both fixtures on every surface. It then edits only the body of a stage file that predates the run, so a cached copy would show, and sees the open item page update. A stage's link to `../plan.md` opens the plan.
- One daemon serves a v1 project and a v2 project side by side, the v1 board unchanged.
- In the queue, Building sits above Pending, and within Building an item that needs you sits above one that does not. `ranger queue` prints the same order as the page.
- An item that needs you says what it needs at the top of its page, in full, without a hover.

