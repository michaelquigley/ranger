---
title: v1 scalar edits on flow-style frontmatter
tags: [defect]
state: inbox
created: 2026-12-21
---

A v1 state change or retitle can delete neighboring fields when an item's frontmatter is a flow mapping. In `{title: example, state: horizon, created: 2026-12-01}` every key shares one line. `patchScalar` in `internal/document/item.go` replaces that whole line with `state: building`, or with `title: …` on a retitle, so a successful gesture deletes the title or state and the creation date. Both v1 callers are affected: `SetState` through the transition gesture and `ranger state`, and `SetTitle` through retitle, in `internal/workspace/gesture.go`. The patch is written without revalidation.

The intended fix is the approach v2 already takes. Refuse structured scalar edits when the frontmatter is a flow mapping, and direct the operator to raw editing. v2's refusal is in `internal/v2/document/write.go` and `fields.go`, built on `shared.FlowMapping`.

Raised by Terminus `5cc59494b97e` as `v1-scalar-patch-overwrites-flow-mapping` during the `serve --config` work. The code dates from `31e46f0`. Vetoed as a blocker for that batch because it predates the change.
