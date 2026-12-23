package document

import (
	"errors"
	"fmt"
	"slices"
	"strings"

	"github.com/michaelquigley/df/dd"
	"gopkg.in/yaml.v3"
)

// LineSpan is an inclusive, zero-based line range in the parsed input.
type LineSpan struct {
	Start, End int
	Indent     string
	Comment    string
}

// Field holds one claimed mapping entry, including its line span and any
// error converting the value. duplicate entries are returned in file order.
type Field struct {
	Name  string
	Value any
	// ValueLine and ValueColumn are the value's one-based YAML source position.
	ValueLine, ValueColumn int
	// Span is suitable for replacement only when the field occupies its own
	// lines in a block mapping.
	Span LineSpan
	Err  error
}

// ParseFields reads claimed top-level fields from a YAML mapping under rule.
// with ResolveAliases, values resolve aliases against the entire mapping
// before binding; with DirectValues, any anchor or alias in the document is
// an *AliasError, checked before the root's shape.
func ParseFields(raw []byte, claimed []string, rule Rule) ([]Field, error) {
	return parseFields(raw, func(name string) bool { return slices.Contains(claimed, name) }, rule)
}

// AllFields reads every top-level entry of a YAML mapping under rule, as
// ParseFields reads claimed ones. an entry whose key is not a scalar has an
// empty name.
func AllFields(raw []byte, rule Rule) ([]Field, error) {
	return parseFields(raw, func(string) bool { return true }, rule)
}

// MappingKeys lists the keys of the mapping found by following path from the
// root, in file order. a duplicate is listed each time it is written, and a
// key that is not a scalar as an empty name. Field.Value holds a nested
// mapping as a Go map, which keeps neither the order nor the duplicates.
func MappingKeys(raw []byte, rule Rule, path ...string) ([]string, error) {
	entries, err := parseMapping(string(raw), rule)
	for _, name := range path {
		if err != nil {
			return nil, err
		}
		i := slices.IndexFunc(entries, func(e keyEntry) bool { return e.name == name })
		if i < 0 {
			return nil, nil
		}
		entries, err = mappingEntries(entries[i].val)
	}
	if err != nil {
		return nil, err
	}
	keys := make([]string, 0, len(entries))
	for _, entry := range entries {
		keys = append(keys, entry.name)
	}
	return keys, nil
}

func parseFields(raw []byte, keep func(string) bool, rule Rule) ([]Field, error) {
	entries, err := parseMapping(string(raw), rule)
	if err != nil {
		return nil, err
	}
	lines := strings.Split(string(raw), "\n")
	first := 0
	if len(entries) > 0 {
		first = entries[0].key.Line - 1
	}
	spans := scanSpans(lines, entries, -1, documentEnd(lines, first))
	var fields []Field
	for i, entry := range entries {
		if !keep(entry.name) {
			continue
		}
		value, err := nodeToPlain(entry.val, 0)
		span := spans[i]
		fields = append(fields, Field{
			Name: entry.name, Value: value, Err: err, ValueLine: entry.val.Line, ValueColumn: entry.val.Column,
			Span: LineSpan{Start: span.start, End: span.end, Indent: span.indent, Comment: span.comment},
		})
	}
	return fields, nil
}

// FlowMapping reports whether the root of a YAML mapping is written in
// flow style (`{ ... }`). only the root counts: a bracketed value such as
// `tags: [spike]` inside a block mapping is not a flow mapping. a document
// that is not a mapping reports false with ParseFields' error.
func FlowMapping(raw []byte, rule Rule) (bool, error) {
	root, err := unmarshal(raw, rule)
	if err != nil {
		return false, err
	}
	if len(root.Content) == 0 {
		return false, nil
	}
	m := root.Content[0]
	if m.Kind != yaml.MappingNode {
		return false, ErrNotMapping
	}
	return m.Style&yaml.FlowStyle != 0, nil
}

// documentEnd is the index of the last line the mapping can own: the line
// before the first column-0 document marker after the mapping's first key,
// whether it ends this document (`...`) or starts the next (`---`), with or
// without a trailing comment; else the last line. a leading `---` sits
// before the first key and is not an end. without this the final field's
// span would run over the marker, and a patch of that field would delete it.
func documentEnd(lines []string, first int) int {
	for i := first + 1; i < len(lines); i++ {
		line := strings.TrimSuffix(lines[i], "\r")
		if marker(line, "...") || marker(line, "---") {
			return i - 1
		}
	}
	return len(lines) - 1
}

// SequenceEntry is a string entry and its one-based source line.
type SequenceEntry struct {
	Value string
	Line  int
}

// ParseSequence reads a top-level string list in block or flow form under
// rule. block entries occupy one line each. a blank or comment-only document
// is empty.
func ParseSequence(raw []byte, rule Rule) (entries []SequenceEntry, flow bool, err error) {
	root, err := unmarshal(raw, rule)
	if err != nil {
		return nil, false, err
	}
	if len(root.Content) == 0 {
		return nil, false, nil
	}
	list := root.Content[0]
	if list.Kind != yaml.SequenceNode {
		return nil, false, errors.New("document is not a list")
	}

	flow = list.Style&yaml.FlowStyle != 0
	lines := strings.Split(string(raw), "\n")
	for i, node := range list.Content {
		plain, err := nodeToPlain(node, 0)
		if err != nil {
			return nil, false, fmt.Errorf("line %d: %w", node.Line, err)
		}
		if _, ok := plain.(string); !ok {
			return nil, false, fmt.Errorf("line %d: expected a string entry", node.Line)
		}
		var schema struct{ Entry string }
		if err := dd.Bind(&schema, map[string]any{"entry": plain}); err != nil {
			return nil, false, fmt.Errorf("line %d: %w", node.Line, err)
		}
		if !flow {
			start, end := node.Line-1, len(lines)-1
			if i+1 < len(list.Content) {
				end = list.Content[i+1].Line - 2
			}
			end = trimSpanEnd(lines, start, end, -1)
			// the space tells the marker from a slug's own leading dash.
			if end != start || node.Style&(yaml.LiteralStyle|yaml.FoldedStyle) != 0 ||
				!strings.HasPrefix(strings.TrimSpace(lines[start]), "- ") {
				return nil, false, fmt.Errorf("line %d: expected one entry per line", node.Line)
			}
		}
		entries = append(entries, SequenceEntry{Value: schema.Entry, Line: node.Line})
	}
	return entries, flow, nil
}

// EmitScalar emits one YAML scalar using ranger's shared quoting rules.
func EmitScalar(value string) string { return emitScalar(value) }

// ReplaceSpan replaces the given line range with lines, preserving all bytes
// outside the span. the replacement lines do not include newline separators.
func ReplaceSpan(raw []byte, span LineSpan, replacement []string) []byte {
	lines := strings.Split(string(raw), "\n")
	lines = slices.Replace(lines, span.Start, span.End+1, replacement...)
	return []byte(strings.Join(lines, "\n"))
}

// ValidDate reports whether value is a calendar date in YYYY-MM-DD form.
func ValidDate(value string) bool { return validDate(value) }
