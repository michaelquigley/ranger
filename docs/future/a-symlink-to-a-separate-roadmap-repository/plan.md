---
mercurius: ready_to_build s_uFDCoeCvesIO
stages:
  - use-the-linked-directory
---

# A linked roadmap

Deliver the [design](design.md) in [stage 1](stages/use-the-linked-directory.md). Detection, edits, attachments and Git marks all depend on the same directory choice. A board that opens while its uncommitted edits appear clean would be a misleading intermediate release.

## Review boundary

Ranger's `AGENTS.md` and `projects/ranger/no-git-integration.md` in terminus-canon were updated for this stage. The quality's statement, discrimination section and example use the same scope. On twentytwo the two scopes are `future/roadmap` and `future` relative to zrok-meta. The example uses `--literal-pathspecs`.

> Scope the single read-only status command to the project's `docs/future/roadmap/` for v1 or `docs/future/` for v2, expressed relative to the worktree that holds those files. Resolve a link at `docs/future` before applying that scope and the asset root checks. During root discovery, use `.git` as a name only, to find the worktree boundary or refuse a roadmap destination in Git metadata.

Keep the rules below each served root. No migration, new command, wire change or UI work is needed.
