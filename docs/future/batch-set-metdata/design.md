# Edit metadata in Queue

A release takes shape in Queue. Pick a few stories and an epic, give them a milestone, add `ui` to the subsystems and take off `spike`. The stories stay stories. The epic stays an epic. An item that already had `cli` now has both. Make the three decisions once for the group.

Do all three in one pass. With `no:milestone` in the filter, the first change alone would take the items out of view.

## From a pick to a change

Use the existing v2 Queue picks, including Shift-click across lanes. To work on a filtered set, check **Select all visible items** beside **item** in the header. Keep this box visible above the row boxes. A dash means some are picked. Click to pick the rest across all visible lanes. Click a checked box in the header to clear the picks. Narrowing the filter drops hidden picks. Widening it leaves new rows unpicked.

The pencil comes after the two copy icons and before cancel. Give it the same size and weight as its neighbors, with **Edit metadata** on hover and as its accessible name. One picked item is enough.

Press the pencil to open a small form above the rows. Keep the count and the picked rows in view. The form opens with no changes and the available fields ready to pick. Choosing one adds a row and focuses its input. Use **+ add field** to bring up the remaining choices. Each field gets one row.

```text
3 selected

milestone    set       v0.1.x       ×
subsystem    add       ui           ×
tags         remove    spike        ×

+ add field           3 of 3 will change     cancel    apply
```

Offer `tags` and the project's declared slots, even the ones the view leaves out. Choose the field, the operation and, where it needs one, the value. Changing the field starts that row fresh. A row's × drops the instruction. **Clear** is the explicit way to take a field off the items.

| Field | Starts with | Also offers |
| --- | --- | --- |
| A single value, such as `milestone` | Set | Clear |
| A list, including `tags` | Add | Remove, Replace, Clear |

Set assigns the same value to each pick. Add appends just the missing entries in the order given. Remove takes out every exact match and preserves the rest in place. Replace gives each pick the whole list entered, in that order. Leave an item alone wherever it already says what was asked.

Skip blanks in the choices and in new input, as the filters do. Add and Remove preserve existing blank entries alongside other values. Removing the last nonblank value clears the field. Clear leaves an already empty or all-blank field as written.

Use the item editor's free entry, suggestions and keyboard habits. Include values the picks already have, even ones outside the suggestions. Show how many picks carry a value, counted once per item. Remove offers the values in use among the picks. Enter adds a list entry. Text still in the input counts on Apply. Match case exactly.

## See the result in the rows

Keep the rows in place while editing. Mark removals with a strike and additions with a plus, legible in either palette. For a replacement, show the resulting order. If an edited field has no column, temporarily append it. Drop those extra columns when the form closes. Leave the filter text and saved filters alone.

Count items that will change, once each. Apply stays disabled with an incomplete row, nothing to change or a known problem with a requested field. Name the item and field that need repair. A malformed field elsewhere can stay as it is.

The picks, their values and their file versions stay together from the moment the pencil opens. While the draft is open, hold off changes to the selection, filter and lane order. Escape dismisses a suggestion menu first. Cancel or Escape in the form discards the draft and returns to the picks still visible. In ordinary picking, Escape clears the picks as it does today.

Apply once. On success close the editor, clear the picks, report the number of items updated and let the existing filter show what still belongs. Under `no:milestone`, the newly assigned items disappear together. Under `| tags milestone`, they stay where they were.

## Seam census

- **Queue owns the edit.** Turn each instruction into the values for each item once. The preview and the request share that result. Revisit the split if another client needs to interpret the same instructions.
- **The workspace owns the batch.** One request names the picks explicitly. A filter is only a way to find them. Check every guard and prepare every patch before the first write. Any failure at this point leaves the batch untouched.
- **The document layer owns the bytes.** Use the same structured field patch as an individual edit. All that lands is ordinary v2 frontmatter. The format, order, vocabulary files and Git permissions stay as they are.
- **Report what is known.** If a later write fails, stop, say which writes finished and where it stopped, and refresh. If the answer is lost, say the result is unknown and refresh. Leave the decision to try again to the operator.

## Deferred (and why)

Quick edit saved a click on a single field. It also required keeping a group together through several writes and a filter that could split it up. Build the multiple-field form alone. Queue already has the picks. Leave Roadmap and the CLI alone until there's a reason to do the same work there.

State and rank already have their own gestures. Titles, prose, requests and logs are individual edits. Keep the existing best-effort file guards and working-tree review. Rolling a partial save back could overwrite a later hand edit.

This is a single-operator interface. Finish one edit at a time. If you navigate away during a save, check the files before trying again. Preserving new picks through overlapping requests is outside this trial.
