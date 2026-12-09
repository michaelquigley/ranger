// Package document reads the v2 file shapes through the shared document
// primitives and binds each claimed field through dd.
package document

import (
	"errors"
	"fmt"
	"strings"

	"github.com/michaelquigley/df/dd"
	shared "github.com/michaelquigley/ranger/internal/document"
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
	err      error
}

// bindFields reads raw under v2's direct-values rule and binds each claimed
// field on its own, so one bad field leaves the rest readable.
func bindFields(raw []byte, schema any, claimed, required []string) bound {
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
	b := bound{readable: map[string]bool{}, problems: map[string]string{}, sources: map[string]string{}}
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
			if err := dd.Bind(schema, map[string]any{field.Name: field.Value}); err != nil {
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
