package document

import (
	"fmt"
	"slices"
	"strings"

	shared "github.com/michaelquigley/ranger/internal/document"
	"github.com/michaelquigley/ranger/internal/v2/model"
)

// every function here returns new bytes that differ from the input only in
// the lines that express the change. nothing passes through a YAML encoder:
// values are emitted by the shared scalar rule and lines are spliced in.

// SetState returns index.md with state patched and since set to today, or
// inserted directly after state when absent. changed is false when the
// state is already the one asked for, and the bytes are then the input's.
func SetState(raw []byte, state model.State, today string) (out []byte, changed bool, err error) {
	front, _, err := splitFrontmatter(raw, true)
	if err != nil {
		return nil, false, err
	}
	fields, err := shared.ParseFields(front, []string{"state", "since"}, shared.DirectValues)
	if err != nil {
		return nil, false, fmt.Errorf("frontmatter does not parse: %w", err)
	}
	stateField, err := patchable(front, fields, "state")
	if err != nil {
		return nil, false, fmt.Errorf("%w; edit the file by hand", err)
	}
	if stateField == nil {
		return nil, false, fmt.Errorf("no state: field to patch")
	}
	if current, ok := stateField.Value.(string); ok && current == string(state) {
		return raw, false, nil
	}
	// a key on its own line inside a `{ ... }` root still sits between
	// commas and braces that a line patch would drop, so the root's style
	// is judged, not each key's line.
	flow, err := shared.FlowMapping(front, shared.DirectValues)
	if err != nil {
		return nil, false, fmt.Errorf("frontmatter does not parse: %w", err)
	}
	if flow {
		return nil, false, fmt.Errorf("frontmatter is a flow mapping ({ ... }); edit the file by hand")
	}
	sinceField, err := patchable(front, fields, "since")
	if err != nil {
		return nil, false, fmt.Errorf("%w; edit the file by hand", err)
	}

	// spans count lines of the frontmatter; the opening fence is the file's
	// first line, so a frontmatter line sits one line further down the file.
	stateSpan := offset(stateField.Span, 1)
	stateLine := fieldLine(stateSpan, "state", shared.EmitScalar(string(state)))
	// a date is written bare, as capture writes created:, so both read alike.
	sinceLine := stateSpan.Indent + "since: " + today

	// the later span is spliced first, so the earlier one's line numbers
	// still hold whatever the later replacement does to the line count.
	if sinceField == nil {
		out = shared.ReplaceSpan(raw, shared.LineSpan{Start: stateSpan.End + 1, End: stateSpan.End}, []string{sinceLine})
		return shared.ReplaceSpan(out, stateSpan, []string{stateLine}), true, nil
	}
	sinceSpan := offset(sinceField.Span, 1)
	sinceLine = fieldLine(sinceSpan, "since", today)
	if sinceSpan.Start > stateSpan.Start {
		out = shared.ReplaceSpan(raw, sinceSpan, []string{sinceLine})
		return shared.ReplaceSpan(out, stateSpan, []string{stateLine}), true, nil
	}
	out = shared.ReplaceSpan(raw, stateSpan, []string{stateLine})
	return shared.ReplaceSpan(out, sinceSpan, []string{sinceLine}), true, nil
}

// patchable returns the one field named name, or nil when it is absent. a
// duplicated key, or a key that does not begin its own line, is refused: a
// field written inside a flow mapping shares its line with others, so its
// span cannot be replaced on its own.
func patchable(front []byte, fields []shared.Field, name string) (*shared.Field, error) {
	var found *shared.Field
	for i := range fields {
		if fields[i].Name != name {
			continue
		}
		if found != nil {
			return nil, fmt.Errorf("duplicate key: %s", name)
		}
		found = &fields[i]
	}
	if found == nil {
		return nil, nil
	}
	lines := strings.Split(string(front), "\n")
	if found.Span.Start >= len(lines) || !strings.HasPrefix(strings.TrimLeft(lines[found.Span.Start], " \t"), name+":") {
		return nil, fmt.Errorf("%s: is not on a line of its own", name)
	}
	return found, nil
}

func offset(span shared.LineSpan, lines int) shared.LineSpan {
	span.Start += lines
	span.End += lines
	return span
}

// fieldLine writes one field at its span's indent, keeping the line
// comment. value is already emitted.
func fieldLine(span shared.LineSpan, name, value string) string {
	line := span.Indent + name + ": " + value
	if span.Comment != "" {
		line += " " + span.Comment
	}
	return line
}

// Anchor is where a placed line lands in a view file: directly before one
// slug's line, directly after one, or, with neither set, at the end of the
// list.
type Anchor struct {
	Before string
	After  string
}

// Place returns the view with slug's line at anchor. a line the view
// already holds for slug moves there byte for byte; otherwise a new line is
// written. raw may be empty, for a view file that does not exist yet.
func Place(raw []byte, slug string, anchor Anchor) ([]byte, error) {
	lines, entries, err := blockView(raw)
	if err != nil {
		return nil, err
	}
	if anchor.Before == slug || anchor.After == slug {
		return raw, nil
	}
	line := "- " + shared.EmitScalar(slug)
	if len(entries) > 0 {
		line = leadingSpace(lines[entries[0].Line-1]) + line
	}
	if at := firstLine(entries, slug); at >= 0 {
		line = lines[at]
		lines = slices.Delete(lines, at, at+1)
		if lines, entries, err = reread(lines); err != nil {
			return nil, err
		}
	}
	at, err := anchorIndex(lines, entries, anchor)
	if err != nil {
		return nil, err
	}
	return []byte(strings.Join(slices.Insert(lines, at, line), "\n")), nil
}

// Contains reports whether the view file names slug.
func Contains(raw []byte, slug string) (bool, error) {
	_, entries, err := blockView(raw)
	if err != nil {
		return false, err
	}
	return firstLine(entries, slug) >= 0, nil
}

// Remove returns the view with every line that names slug taken out.
// comments and every other line survive.
func Remove(raw []byte, slug string) ([]byte, error) {
	lines, entries, err := blockView(raw)
	if err != nil {
		return nil, err
	}
	for i := len(entries) - 1; i >= 0; i-- {
		if entries[i].Slug == slug {
			lines = slices.Delete(lines, entries[i].Line-1, entries[i].Line)
		}
	}
	return []byte(strings.Join(lines, "\n")), nil
}

// blockView returns the view's lines in block form with its entries. a
// flow-style list is rewritten one slug per line on the way, which is the
// one time a write changes lines it was not asked to: the first edit of a
// bracketed list leaves it in the form the convention writes.
func blockView(raw []byte) ([]string, []model.ViewEntry, error) {
	view, err := ParseView(raw)
	if err != nil {
		return nil, nil, err
	}
	lines := strings.Split(string(raw), "\n")
	if !view.Flow {
		return lines, view.Entries, nil
	}
	start, end := -1, -1
	for i, line := range lines {
		code, _, _ := strings.Cut(line, "#")
		if start < 0 && strings.HasPrefix(strings.TrimSpace(code), "[") {
			start = i
		}
		if start >= 0 && strings.Contains(code, "]") {
			end = i
		}
	}
	if start < 0 || end < start {
		return nil, nil, fmt.Errorf("cannot find the bracketed list to rewrite")
	}
	block := make([]string, 0, len(view.Entries))
	for _, entry := range view.Entries {
		block = append(block, "- "+shared.EmitScalar(entry.Slug))
	}
	return reread(slices.Replace(lines, start, end+1, block...))
}

func reread(lines []string) ([]string, []model.ViewEntry, error) {
	view, err := ParseView([]byte(strings.Join(lines, "\n")))
	if err != nil {
		return nil, nil, fmt.Errorf("view patch produced an unreadable list: %w", err)
	}
	return lines, view.Entries, nil
}

func firstLine(entries []model.ViewEntry, slug string) int {
	for _, entry := range entries {
		if entry.Slug == slug {
			return entry.Line - 1
		}
	}
	return -1
}

// anchorIndex is the line index a new line is inserted at. the end of the
// list is after its last entry, so trailing comments stay below it; an
// empty list appends before the file's final newline.
func anchorIndex(lines []string, entries []model.ViewEntry, anchor Anchor) (int, error) {
	switch {
	case anchor.Before != "":
		at := firstLine(entries, anchor.Before)
		if at < 0 {
			return 0, fmt.Errorf("%s is not in this view", anchor.Before)
		}
		return at, nil
	case anchor.After != "":
		at := firstLine(entries, anchor.After)
		if at < 0 {
			return 0, fmt.Errorf("%s is not in this view", anchor.After)
		}
		return at + 1, nil
	case len(entries) > 0:
		return entries[len(entries)-1].Line, nil
	case len(lines) > 0 && lines[len(lines)-1] == "":
		return len(lines) - 1, nil
	default:
		return len(lines), nil
	}
}

func leadingSpace(line string) string {
	return line[:len(line)-len(strings.TrimLeft(line, " \t"))]
}
