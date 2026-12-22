---
title: a symlink to a separate roadmap repository
state: evaluating
since: 2026-12-21
created: 2026-12-21
---

On twentytwo, zrok keeps its roadmap in a separate `zrok-meta` repository. The link in the zrok checkout points to `future/` directly under the root of that repository.

```text
docs/future -> ../../zrok-meta/future/
```

Opening zrok in mega's Ranger pane gives this error.

```text
ranger could not open 67e697f6c8dd470f: lstat /home/michael/Repos/nf/zrok/docs/future: symlink refused
```

Give a project with a linked `docs/future` full use of its roadmap in both conventions. Open zrok, work on its items and see what remains uncommitted in zrok-meta. Keep the existing rules for links inside the roadmap.

## Delivery

The [design](design.md) covers what the link means. The [plan](plan.md) has one stage for the CLI, the server and the files they share.

## What we know

The [November 24 decision](../../journal/2026-11-24.md) scoped symlink refusal to v2 and meant to preserve v1 behavior. But [Detect](../../../internal/v2/workspace/workspace.go) checks the path to `docs/future/.ranger` before it knows which convention applies. [lstatPath](../../../internal/v2/workspace/paths.go) stops at `docs/future`, so even an ordinary v1 board never reaches its reader. The check landed in `69229b0` and the server began using it in `8909dbb`, before the mega integration.

Reproduced with disposable sibling checkouts and the link above. Put a v1 board under `zrok-meta/future/roadmap/` or a v2 marker at `zrok-meta/future/.ranger/version.yaml`. From `zrok`, both `ranger list` for v1 and `ranger roadmap` for v2 refuse the link. Pointing Ranger at `zrok-meta` directly also fails because it looks under `docs/future/` there. An earlier rehearsal with the target at `zrok-meta/docs/future/` missed that distinction.

[Git status](../../../internal/gitstatus/status.go) from the code checkout cannot see changes inside the linked directory. The same command from `zrok-meta`, scoped to `future/roadmap` for v1 or `future` for v2, reported the untracked items and left unrelated files out. Git returns paths relative to the repository root, so the prefix Ranger strips has to match that scope.

The [attachment routes](../../../internal/server/assets.go) look up the configured root independently of convention detection. With a linked `docs/future`, the v1 route served a file through the link and the v2 route returned 404. The link sits above the directory the first route checks and at the root the second route checks.
