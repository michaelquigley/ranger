---
title: Use the linked directory in both conventions
status: built
terminus: not_clean 747881ae5659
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

## Build facts

- `internal/future` holds the resolver. `Resolve(root)` returns a `Location` with the checkout `Root` and the real `Dir` that stands for `docs/future`. Both workspace packages, the CLI, the API, the project index and both asset routes take a `Location`, so passing a bare root fails to compile. v2 paths are now relative to `Dir`, and `lstatPath` starts by checking `Dir` itself.
- A link that cannot be used is a plain error naming the link, built with `%v`, so it never reads as not-exist and never reaches `Detect`'s v1 fallback. The API answers 500 and the index marks only that project unavailable. Both file routes answer 404.
- `DiscoverRoot` checks `docs/future` with `Lstat` first, so a dangling link claims its project. The nested capture check names the nested link and leaves the parent roadmap untouched.
- `GitScope` walks up from the scoped directory, `docs/future` or its `roadmap`, to the nearest `.git` entry for ordinary and linked projects alike, as finding 2 directed. A project in a subdirectory of its repository now gets marks. A v1 `roadmap` folder that is itself a symlink is still read, but its marks are unknown. `gitstatus.Read` passes `--literal-pathspecs`, and scope `.` strips no prefix.
- Tests: `internal/future`, `internal/gitstatus`, linked layouts in both workspace packages, and `cmd/ranger/linked_test.go`. The last uses the real mux under the mega-style name `67e697f6c8dd470f`, beside a healthy project. It covers v1 and v2 CLI from `zrok/cmd/zrok`, the embedded probe at 400 and 200, both attachment routes, stale saves, guarded deletes, order and legacy-order moves, Queue placement, a saved search and the exact `git status` in zrok-meta. It also covers code-only and out-of-scope changes reading clean, staged marks, a target without Git, the break-and-restore cycle on one server and a project's first capture.
- Mutation checks: making `GitScope` use the code checkout, rooting the file routes at the unresolved path and removing the linked-`roadmap` guard each failed the tests.
- Disposable rehearsal with a scratch binary in `/tmp` sibling checkouts and the real link text. Standalone `serve --project zrok/cmd` served the project as `zrok`. With `serve --config`, under `67e697f6c8dd470f`, the v2 save gave 200, a stale save 409, and the place and search gave 200. zrok-meta showed exactly those three changes, the marks matched them, and zrok stayed clean. With the target moved aside, the index marked only zrok unavailable and the probe returned 500. Both file routes and capture failed, and the CLI named the link. Nothing was created. After the target came back, the same server recovered.
- `make test` passed: 164 frontend tests, the Go suite and `go vet`.
- Not done: hands-on acceptance against the real zrok on twentytwo. Nothing touched it, because a v1 load there can move a legacy `order.yaml`.

## Terminus

`d1670c7fe639` returned `not_clean` with five blocking findings. Michael vetoed `metadata-check-after-resolution`: the destination check is enough, and configured roots are trusted. He took `git-scope-uses-wrong-anchor`. He vetoed `git-status-inherits-repository-overrides`, so the operator's environment is trusted. He deferred `v1-raw-save-follows-metadata-link`, as [an Inbox item](../../v1-writes-follow-a-symlinked-item/index.md), and vetoed it as a blocker here. `v2-delete-removes-nested-git-state` falls under the December 7 veto.

`b828d9ab1db0` returned `not_clean`. Michael took the new `v1-status-uses-link-ancestry`, which made a linked v1 `roadmap` read as unknown. The other three findings repeated vetoed ones.

`747881ae5659` returned `not_clean`, the final verdict. Michael vetoed the new `git-scope-walks-symlink-alias-parents`, a root reached through a link into another checkout's subfolder, as too unusual. `git-status-inherits-repository-overrides` repeated. He called no further rounds.
