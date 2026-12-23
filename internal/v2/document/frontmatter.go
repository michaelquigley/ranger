// Package document reads the v2 file shapes through the shared document
// primitives and binds each claimed field through dd.
package document

import (
	"errors"
	"fmt"
	"slices"
	"strings"

	"github.com/michaelquigley/df/dd"
	shared "github.com/michaelquigley/ranger/internal/document"
	"github.com/michaelquigley/ranger/internal/v2/model"
)

func splitFrontmatter(raw []byte, required bool) (front []byte, body string, err error) {
	text := string(raw)
	opener, rest, _ := strings.Cut(text, "\n")
	if strings.TrimRight(opener, " \t\r") != "---" {
		if required {
			return nil, text, fmt.Errorf("missing frontmatter fence")
		}
		return nil, text, nil
	}
	offset := 0
	for line := range strings.SplitSeq(rest, "\n") {
		switch strings.TrimRight(line, " \t\r") {
		case "---", "...":
			return []byte(rest[:offset]), rest[min(offset+len(line)+1, len(rest)):], nil
		}
		offset += len(line) + 1
	}
	return nil, text, fmt.Errorf("unterminated frontmatter fence")
}

// bound is what binding a frontmatter mapping found. when the mapping
// cannot be read at all, err is set with one diagnostic and nothing else.
type bound struct {
	readable    map[string]bool
	diagnostics []string
	// problems maps a claimed field to its diagnostic, and sources maps
	// every present claimed field to its text as written.
	problems map[string]string
	sources  map[string]string
	// slots holds each readable slot's values, by name.
	slots map[string][]string
	err   error
}

// bindFields reads raw under v2's direct-values rule and binds each claimed
// field on its own, so one bad field leaves the rest readable. slots are
// claimed too, each in the shape it is declared.
func bindFields(raw []byte, schema any, claimed, required []string, slots ...model.Slot) bound {
	shapes := map[string]model.Slot{}
	claimed = slices.Clone(claimed)
	for _, slot := range slots {
		shapes[slot.Name] = slot
		claimed = append(claimed, slot.Name)
	}
	fields, err := shared.ParseFields(raw, claimed, shared.DirectValues)
	if err != nil {
		var refused *shared.AliasError
		if errors.As(err, &refused) {
			return bound{err: err, diagnostics: []string{fmt.Sprintf("frontmatter refused: %v", err)}}
		}
		return bound{err: err, diagnostics: []string{fmt.Sprintf("frontmatter does not parse: %v", err)}}
	}

	lines := strings.Split(string(raw), "\n")
	counts := map[string]int{}
	b := bound{readable: map[string]bool{}, problems: map[string]string{}, sources: map[string]string{}, slots: map[string][]string{}}
	bind := func(field shared.Field) error {
		if slot, ok := shapes[field.Name]; ok {
			values, err := bindSlot(slot, field.Value)
			if err == nil {
				b.slots[slot.Name] = values
			}
			return err
		}
		return dd.Bind(schema, map[string]any{field.Name: field.Value})
	}
	for _, field := range fields {
		counts[field.Name]++
		if b.sources[field.Name] != "" {
			b.sources[field.Name] += "\n"
		}
		b.sources[field.Name] += fieldSource(lines, field)
	}
	problem := func(name, diagnostic string) {
		b.diagnostics = append(b.diagnostics, diagnostic)
		b.problems[name] = diagnostic
	}
	for _, field := range fields {
		switch {
		case counts[field.Name] > 1:
			continue
		case field.Err != nil:
			problem(field.Name, fmt.Sprintf("%s: %v", field.Name, field.Err))
		case field.Value == nil:
			problem(field.Name, field.Name+": null value")
		default:
			if err := bind(field); err != nil {
				problem(field.Name, fmt.Sprintf("%s: %v", field.Name, err))
			} else {
				b.readable[field.Name] = true
			}
		}
	}
	for _, key := range claimed {
		if counts[key] > 1 {
			problem(key, "duplicate key: "+key)
		}
	}
	for _, key := range required {
		if counts[key] == 0 {
			b.diagnostics = append(b.diagnostics, "missing required field: "+key)
		}
	}
	return b
}

// bindSlot reads value in the shape slot declares.
func bindSlot(slot model.Slot, value any) ([]string, error) {
	if slot.Many {
		var schema struct{ Value []string }
		if err := dd.Bind(&schema, map[string]any{"value": value}); err != nil {
			return nil, errors.New("expected a list of strings, as the project declares it")
		}
		return schema.Value, nil
	}
	var schema struct{ Value string }
	if err := dd.Bind(&schema, map[string]any{"value": value}); err != nil {
		return nil, errors.New("expected one string, as the project declares it")
	}
	return []string{schema.Value}, nil
}

// fieldSource is a field's lines as written, as display context. a line
// that does not begin with the plain key, a flow mapping's or a quoted
// key's, stands in alone; a quoted key's multiline value is then left out,
// which was accepted rather than tracking key columns here.
func fieldSource(lines []string, field shared.Field) string {
	start := field.Span.Start
	if start >= len(lines) {
		return ""
	}
	if !strings.HasPrefix(strings.TrimLeft(lines[start], " \t"), field.Name+":") {
		return lines[start]
	}
	return strings.Join(lines[start:max(start, field.Span.End)+1], "\n")
}
