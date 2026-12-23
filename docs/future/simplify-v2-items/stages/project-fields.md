---
title: Project fields and the editor
status: built
terminus: not_clean 4c9bb76a95f9
accepted: 2026-12-23
---

## Stage 1

Deliver [the vocabulary](../design.md#a-vocabulary-for-the-project) and the small editor under the [working agreement](../plan.md#working-agreement). Keep the present selection grammar. Field lists after `|` arrive in stage 3.

## Read the same fields everywhere

In `internal/v2/document/metadata.go` read each file independently using the existing single-document and direct-value checks. Bind declarations and item values through dd. A slot name starts with a lowercase ASCII letter and continues with lowercase letters, digits or underscores. Reject a duplicate, a reserved name or a declaration without exactly one of `one` and `many`. Reserve the core item keys, `tag`, the query operators and condition names, `progress` and `curation`. Keep the existing fixed keys claimed by stage 1's relationship reader unavailable as slots.

Check slot names and declaration keys for duplicates on the source mapping before `internal/document` reduces nested mappings to Go maps. Keep the check local to vocabulary reads. Test two declarations of `subsystem` with different shapes and a repeated `one` key. Each makes that file unreadable.

Move vocabulary resolution from `GetV2Item` into the v2 workspace read before parsing items. Read the local file first. Locate the shared file beside the default daemon config using `os.UserConfigDir`, independent of `--project` or a custom daemon config path. Follow the design's inheritance and fallback rules. Carry the effective definitions and any diagnostics on the snapshot. Avoid a second read for suggestions. Add `ranger metadata` beside the other v2 commands in `cmd/ranger/v2.go`. Print definitions as effective vocabulary YAML, diagnostics separately. Keep the files read-only.

Replace the fixed classification fields in the v2 model and `document/item.go` with tags and named slot values. Keep independent diagnostics, original field source and unreadable fields available to the editor. Extend the existing binding path in `frontmatter.go` to claim dynamic names with their declared shape. Keep capture finalization's title, alias and collision rules. Retire the special handling of kind, subsystems, milestone and source. Preserve unclaimed frontmatter verbatim.

Carry the vocabulary through `internal/v2/filter`, snapshot matching and completion, CLI reads and the API. Include `workspace/filters.go` validation on save, named lookup, and both wire readers for typed and saved expressions. The declarations make a name known even when no item has a value. Keep exact matches, presence and absence consistent with the editor. A removed name gets a diagnostic. Preserve the file and other working saved filters. Update fixtures, help, examples, placeholder text and click gestures from `kind:story` to `tag:story`. Both views can use the existing tag colors and narrowing gestures now.

## Edit

Use the [editor study](editor.png) for title, values, **add field** and body. Replace the study preview control with the existing raw Markdown action. Update `editor.ts`, `V2Editor.tsx` and the item details. Support pending typed values on Save, suggestions on focus, arbitrary values and removal. Keep a bare item bare. A malformed field gets its diagnostic and raw repair action even when it has no usable value.

Send only changed values. Keep title, tags and body explicit. Separate scalar and list edits by name so clearing with an empty string or empty list still carries the original shape. In `workspace.SaveFields` check the current declaration for every edited slot, including clears, before applying anything. Refuse a missing, changed-shape or unclaimed slot and retain the draft. A change of suggestions alone leaves free-form edits valid. Use the same vocabulary during `document.PatchFields` validation and read-back. Reuse the surgical key and body patches, hash guard and all-or-nothing refusal. Never write through a YAML encoder.

## Try it

- With no vocabulary, capture a title and body, add a tag and inspect the bytes. Repeat with the design's shared and local files. Check local replacement, opt-out and each broken file in turn. Isolate the shared file in tests so user settings can't supply a missing field.
- Serve two projects together. Declare `subsystem` as `many` in one and `one` in the other, with different suggestions. Check completion, saved filters and clearing the field in each. Inspect both files after each save.
- Use `subsystem: [ui, cli]`, a single milestone and an unlisted source. Compare `ranger metadata`, the editor, `ranger show`, CLI selection, saved filters and browser completion. Change the project declaration to `one` before opening the editor. Confirm the list survives an unrelated edit and `no:subsystem` finds the item.
- Change or remove a declaration while an edit is open, then try saving a clear and a title change together. Check the refusal and unchanged bytes. Verify a successful edit preserves comments, unknown keys, unchanged empty fields and body line endings. Try raw repair and an independent file edit with the form open.
