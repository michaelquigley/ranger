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

// Side is the side of its neighbor a placed item lands on.
type Side string

const (
	Before Side = "before"
	After  Side = "after"
)

// Place returns the order with slug ranked on one side of neighbor. lane is
// the full lane as it should read afterwards, slug included. slug's first
// line is lifted byte for byte and its later lines go; an unranked slug gets
// a new line. beside a ranked neighbor that one line is inserted. beside an
// unranked one, the lane's unranked slugs ahead of slug are ranked first, in
// order, and slug's line follows them at the end of the list, so the ones
// behind it still run by date. raw may be empty, for an order file that does
// not exist yet.
func Place(raw []byte, slug string, lane []string, neighbor string, side Side) ([]byte, error) {
	lines, entries, err := blockOrder(raw)
	if err != nil {
		return nil, err
	}
	indent := ""
	if len(entries) > 0 {
		indent = leadingSpace(lines[entries[0].Line-1])
	}
	newLine := func(slug string) string { return indent + "- " + shared.EmitScalar(slug) }

	line := newLine(slug)
	if at := firstLine(entries, slug); at >= 0 {
		line = lines[at]
		if lines, entries, err = reread(removeLines(lines, entries, slug)); err != nil {
			return nil, err
		}
	}
	if at := firstLine(entries, neighbor); at >= 0 {
		if side == After {
			at++
		}
		return []byte(strings.Join(slices.Insert(lines, at, line), "\n")), nil
	}
	var added []string
	for _, ahead := range lane {
		if ahead == slug {
			break
		}
		if firstLine(entries, ahead) < 0 {
			added = append(added, newLine(ahead))
		}
	}
	added = append(added, line)
	return []byte(strings.Join(slices.Insert(lines, listEnd(lines, entries), added...), "\n")), nil
}

// Remove returns the order with every line that names slug taken out.
// comments and every other line survive, and an order that does not name
// slug comes back as it was.
func Remove(raw []byte, slug string) ([]byte, error) {
	lines, entries, err := blockOrder(raw)
	if err != nil {
		return nil, err
	}
	if firstLine(entries, slug) < 0 {
		return raw, nil
	}
	return []byte(strings.Join(removeLines(lines, entries, slug), "\n")), nil
}

func removeLines(lines []string, entries []model.OrderEntry, slug string) []string {
	for i := len(entries) - 1; i >= 0; i-- {
		if entries[i].Slug != slug {
			continue
		}
		at := entries[i].Line - 1
		if at > 0 && at == len(lines)-1 {
			// an unterminated last line. the line above keeps its ending.
			lines[at] = ""
			continue
		}
		lines = slices.Delete(lines, at, at+1)
	}
	return lines
}

// blockOrder returns the order's lines in block form with its entries. a
// flow-style list is rewritten one slug per line on the way, which is the
// one time a write changes lines it was not asked to: the first edit of a
// bracketed list leaves it in the form the convention writes. a comment on
// a line of its own inside the brackets stays where it stood. one trailing
// a rewritten line may be lost.
func blockOrder(raw []byte) ([]string, []model.OrderEntry, error) {
	order, err := ParseOrder(raw)
	if err != nil {
		return nil, nil, err
	}
	lines := strings.Split(string(raw), "\n")
	if !order.Flow {
		return lines, order.Entries, nil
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
	var block []string
	for i := start; i <= end; i++ {
		if strings.HasPrefix(strings.TrimSpace(lines[i]), "#") {
			block = append(block, lines[i])
		}
		for _, entry := range order.Entries {
			if entry.Line == i+1 {
				block = append(block, "- "+shared.EmitScalar(entry.Slug))
			}
		}
	}
	return reread(slices.Replace(lines, start, end+1, block...))
}

func reread(lines []string) ([]string, []model.OrderEntry, error) {
	order, err := ParseOrder([]byte(strings.Join(lines, "\n")))
	if err != nil {
		return nil, nil, fmt.Errorf("order patch produced an unreadable list: %w", err)
	}
	return lines, order.Entries, nil
}

func firstLine(entries []model.OrderEntry, slug string) int {
	for _, entry := range entries {
		if entry.Slug == slug {
			return entry.Line - 1
		}
	}
	return -1
}

// listEnd is the line index that extends the list: after its last entry, so
// trailing comments stay below it, or before the final newline of a file
// with no entries.
func listEnd(lines []string, entries []model.OrderEntry) int {
	switch {
	case len(entries) > 0:
		return entries[len(entries)-1].Line
	case len(lines) > 0 && lines[len(lines)-1] == "":
		return len(lines) - 1
	default:
		return len(lines)
	}
}

func leadingSpace(line string) string {
	return line[:len(line)-len(strings.TrimLeft(line, " \t"))]
}
