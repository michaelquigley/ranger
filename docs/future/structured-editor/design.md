# Structured editing for v2 items

Quick capture takes a title and an optional body and puts the item in the Inbox. An operator often knows more when they come back to triage it. Opening the pencil on any v2 item should show which fields they can fill in, even on an item captured a moment ago.

## The editor

Offer title, Markdown body, kind, tags, subsystems and milestone. The body includes the prompt and any supporting sections. Kind is optional and offers the four convention values (`epic`, `story`, `defect` and `punchlist`). Tags and subsystems each take several values. Milestone takes one. Each readable optional field can be cleared.

If `index.md` says `kind: task`, show that text beside “Unrecognized kind” and offer **Edit raw Markdown** to repair or remove it. Use the same field-level treatment for malformed tags, subsystems and milestone. The operator can still edit the title, body and other readable fields. Saving those edits preserves the malformed field as written.

The pencil opens this form by default. If the frontmatter fences are broken, the YAML cannot be parsed, or its root is not a mapping, the pencil opens the original file in **Edit raw Markdown** with the reader’s explanation. Structured editing resumes when Ranger can read the repaired mapping. “Edit raw Markdown” opens the whole `index.md`, including fields outside the form. Changing modes must preserve the operator's draft or give them a chance to save or discard it.

## Project suggestions

A project can suggest values before any item uses them. The operator can pick a suggestion or type a value. For example, a project might list `cli` and `ui` as subsystems. Typing `daemon` and saving records it in the item's ordinary `subsystems` field. The editor marks it “item only” while the project's subsystem list omits it. If the project later adds `daemon`, reopening that item shows it alongside the other listed values. Only the item is written when the operator saves the form.

Keep the lists in one optional, hand-edited `docs/future/.ranger/metadata.yaml`. Write the keys together as one mapping. A YAML document-start marker (`---`) anywhere in this file, including at the top, makes the vocabulary unreadable. Ranger names the file and asks the operator to remove the marker. Each key is optional. Suggestions appear in file order.

```yaml
tags: [spike, documentation]
subsystems: [cli, ui]
milestones: [v0.1.x]
```

A project can declare just the lists it wants. With no list for a field, the operator can type values and the editor omits the “item only” label. The file describes suggestions for the editor. Item documents continue to use the singular `milestone` field and the existing v2 convention.

## YAML anchors and aliases

V2 requires values to be written directly. Ranger refuses YAML anchors (`&name`) and aliases (`*name`) anywhere in the YAML it reads, including an unused anchor or one in an unknown field. This covers item, plan and stage frontmatter and the version, roadmap, queue and metadata files under `.ranger/`. Markdown prose, comments and quoted strings can contain the same characters as ordinary text.

A refusal names the file and asks the operator to write the value directly. An affected item stays available by its directory name. The operator can open **Edit raw Markdown**, replace the anchor and its references with literal values, and save the repair. V1 retains its existing YAML behavior.

## Boundaries for the build plan

The reader supplies item values and project suggestions to the editor. The browser owns the draft and the “item only” label. A structured save patches the fields the operator changed under the hash of the item they opened. Changing only a milestone must preserve the item's prose, comments elsewhere, links, stage files and view membership. A title edit keeps the directory name, as it does today. Raw editing keeps its existing whole-file save.

## Deferred and why

A project vocabulary editor can wait until maintaining the lists by hand becomes a recurring chore. Links, operator requests and stage facts already have file conventions, and the first pass addresses the four metadata fields Michael wants to set during triage. Whether the roadmap and queue make a busy project legible remains a separate question for the trial.
