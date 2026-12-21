---
title: YAML line breaks and patch spans disagree
state: horizon
since: 2026-12-09
created: 2026-12-07
---

yaml.v3 and ranger's patch spans can disagree about where a line ends. When they do, a successful v2 state change can rewrite bytes outside the `state` and `since` lines it was asked to change.

## Reproduction

yaml.v3 treats a bare carriage return (`\r` with no `\n` after it) as a line break. The shared span scanner in `internal/document` splits lines on `\n` only. Take frontmatter that is otherwise LF, with one bare `\r` between the final field and a YAML document marker inside the fences:

```text
---
title: A
state: inbox
created: 2026-12-02
since: 2026-12-01\r... # end of YAML
---
body
```

YAML reads `since: 2026-12-01` and `... # end of YAML` as two lines. The patcher sees one. `SetState` to `horizon` succeeds and writes `since: 2026-12-04`, deleting the marker and its comment. A file with bare carriage returns throughout fails earlier, at the fence. Ordinary LF and CRLF files are unaffected.

Raised by Terminus `45c07bdbf30a` as `state-patch-drops-marker-after-bare-cr` during structured-editor stage 1. The patcher dates from v2 stage 4, `9067173`.

## Queue reproduction

Write `# keep header\n- alpha\r# keep after alpha\n` as the bytes of `queue.yaml`, with `alpha` in Pending. The view reads and shows `alpha`. Removing that entry from Queue succeeds and leaves `# keep header\n`. The bare `\r` makes YAML see the second comment as its own line, while the patcher removes it with the slug.

Terminus `a359026d8212` raised this as part of `v2-line-spans-drop-unrelated-yaml` during named search stage 2. Michael deferred the Queue case to this item on 2026-12-11.

## For later consideration

Structured-editor stage 2 builds structured saves on the same spans and can consider this item then. It is not a prerequisite for stage 2. One option is to refuse a patch when the frontmatter holds a bare `\r` and point the operator to raw editing. That keeps the file untouched, as the canon allows for YAML a gesture cannot patch safely.
