---
title: Use the linked directory in both conventions
---

## Stage 1

Use disposable sibling checkouts for all writes. Reproduce the [actual link](../index.md) with the trailing slash and the target directly under `zrok-meta`. Register zrok by its code checkout and leave zrok-meta unregistered. Keep the original project name in standalone serving and use an explicit mega-style name in the config rehearsal.

## Resolve the directory

In `internal/workspace`'s existing `discoverRoot` walk, check `docs/future` with `Lstat` before probing the markers below it. A symlink claims that project root even when its target is missing. Leave target validation to the resolver. An ordinary directory still needs one of the existing markers.

Put one small resolver in a shared leaf package used by both workspace packages and the server. Carry the checkout root and the directory that stands for `docs/future` together. Keep discovery and naming on the checkout. Resolve once per CLI command or per project in an HTTP request, including its response after a write. Keep the CLI draft and its finalization on the same directory across the editor call. Cache nothing between requests.

Check `docs` with `Lstat` before checking `future`. Refuse a linked `docs`. An absent ordinary path keeps the current behavior. For a link at `future`, resolve the link from its containing directory, check the destination is a directory and exclude paths at or inside a `.git` entry before using the destination. A dangling link, cycle or unusable target must fail here with the original link path in the diagnostic. Keep that error out of `Detect`'s absent-marker fallback. Never run link resolution on an item or a requested attachment.

## Carry it through

- In `cmd/ranger`, resolve after `DiscoverRoot` in `discovered` for capture, state and both sets of reads. Keep `serve --project` naming and config bootstrap on the original root. In `internal/server/projects.go`, use the resolver in `detectProject` for both `Resolve` and `Index`. Pass the resulting location through availability, handlers and fresh responses. Keep the configured root in the source.
- In `internal/workspace`, derive `roadmapDir` from the chosen directory plus `roadmap`. That carries item edits, draft files, order migration, ordering and filters with it. Preserve v1's create-on-demand CLI capture and the server's preflight.
- In `internal/v2/workspace`, make paths in `workspace.go`, `gesture.go` and `searches.go` relative to the chosen directory. Start `lstatPath` there, retaining checks on the real directory and each component below it. Include marker detection, optional files, draft checks on return from the editor, view writes and Delete. Keep logical paths in CLI success messages.
- In `internal/server/assets.go`, resolve after `rootFor` on both mounts. Pass the real directory to `Assets` for `/future/` and its `roadmap` child for `/roadmap/`. Keep the handler's root check, `os.OpenRoot`, path checks and files-only behavior. A bad location gives a file request a 404. Preserve existing config errors. Serving a file needs no project load or marker parse.
- Keep single-project startup fail-fast. A bad link under config or daemon serving makes that index entry unavailable and the project API return a 500. The embedded shell uses a 400 from the v2 project read to select v1. Reserve it for a genuine convention mismatch.

## Git marks

Keep ordinary checkout status unchanged. For a linked directory, find the owning worktree by walking up from the resolved directory to the nearest `.git` marker, file or directory, using the existing name-only `Lstat` rule. Do not use `DiscoverRoot`'s roadmap probes or shell out to discover a Git root.

Pass the worktree and the slash-separated path of the convention's directory relative to that worktree to `internal/gitstatus.Read`. Add `--literal-pathspecs` before `status` in its single Git invocation so a directory name like `:future` is taken literally. Strip the unchanged path prefix from the repository-relative porcelain output before the existing v1 and v2 aggregation. If the directory is the worktree root, scope to `.` and keep the returned paths as written. If the root or scope cannot be established or Git fails, return unknown. Never fall back to status in the code checkout.

## Prove the behavior

Extend the workspace, CLI and server tests with the linked layout. Exercise the real handlers and both attachment mounts.

1. Run v1 `list`, capture and state from the code checkout, including a subdirectory. Check the embedded convention probe returns 400, the board loads and an attachment opens. Verify a board edit and order change in zrok-meta. Check v1's legacy order move there.
2. With a valid v2 marker and a `roadmap` directory still present, expect a 200 probe. Read the queue, capture, edit and place an item, save a search and fetch an attachment. Verify the exact changed files in the target. In each convention exercise a stale save and a guarded deletion of a disposable item. Preserve the original link and unrelated bytes.
3. Seed separate Git repositories. A code-only change and a file outside the selected scope in the metadata checkout must leave the roadmap clean. Change a tracked item, stage a change, add an item and edit a v2 view. Check index, board or views, item and detail marks against their convention. Include a target without Git and expect omitted marks.
4. Serve zrok alongside a healthy project. Fetch a file through each attachment route, then move the target aside to break the link. Check that reads and capture fail without creating files. The index should mark only zrok unavailable, the embedded convention probe should return 500 and both file requests should return 404. Open the other project. Restore the target and repeat the checks on the same server. Each should recover on its next request.
5. Cover an absolute link and a different target depth. Exercise a linked `docs`, a destination in Git metadata, a linked v2 marker, item and view, and an attachment link to a readable file. Check the existing refusal or omission for each. Keep ordinary first capture working.
6. Inside a project with a writable roadmap, give a nested project a dangling `docs/future` link and no `.git` of its own. From a subdirectory of the nested project, run `RANGER_EDITOR=true ranger "Nested capture check"`. Expect an error naming the nested link and verify the parent roadmap stays untouched.

For hands-on acceptance, open the configured project under its original name, edit an item and follow an attachment. Compare Ranger's marks with the diff in the metadata checkout. Repeat in both conventions.

Update the workspace, v2 convention, API, serving and daemon references in `docs/current/`, the README and Unreleased changelog. Run `make test` and Terminus, handle findings with Michael and post build facts and the verdict here. Leave acceptance to Michael.
