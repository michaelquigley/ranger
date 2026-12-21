package document

import (
	"fmt"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/michaelquigley/df/dd"
	shared "github.com/michaelquigley/ranger/internal/document"
	"github.com/michaelquigley/ranger/internal/v2/model"
)

// SavedSearches is the ordered mapping in .ranger/searches.yaml. each
// shortcut occupies one line, so a replacement never spans its neighbors.
type SavedSearches struct {
	Entries []model.SavedSearch
	raw     []byte
	lines   []savedSearchLine
	endLine int // one-based line of the optional YAML end marker
}

type savedSearchLine struct {
	index      int
	indent     string
	start, end int // criteria byte offsets in the line
}

func ParseSavedSearches(raw []byte) (SavedSearches, error) {
	if strings.ContainsAny(strings.ReplaceAll(string(raw), "\r\n", "\n"), "\r\u0085\u2028\u2029") {
		return SavedSearches{}, fmt.Errorf("use LF or CRLF line endings")
	}
	if err := shared.SingleDocument(raw); err != nil {
		return SavedSearches{}, err
	}
	doc := SavedSearches{raw: raw}
	lines := strings.SplitAfter(string(raw), "\n")
	content := raw
	for i, line := range lines {
		if rest, ok := strings.CutPrefix(strings.TrimRight(line, "\r\n"), "..."); ok &&
			(rest == "" || rest[0] == ' ' || rest[0] == '\t') {
			if rest = strings.TrimSpace(rest); rest != "" && !strings.HasPrefix(rest, "#") {
				return SavedSearches{}, fmt.Errorf("line %d: expected a comment after the document-end marker", i+1)
			}
			// the footer can outlive the final entry. parse the content before it.
			content = []byte(strings.Join(lines[:i], ""))
			doc.endLine = i + 1
			break
		}
	}
	flow, err := shared.FlowMapping(content, shared.DirectValues)
	if err != nil {
		return SavedSearches{}, err
	}
	if flow {
		return SavedSearches{}, fmt.Errorf("write the names as a block mapping, one named search per line")
	}
	fields, err := shared.AllFields(content, shared.DirectValues)
	if err != nil {
		return SavedSearches{}, err
	}
	seen := make(map[string]bool, len(fields))
	for _, field := range fields {
		line := field.Span.Start + 1
		if !validSearchName(field.Name) {
			return SavedSearches{}, fmt.Errorf("line %d: expected a nonempty search name without surrounding whitespace", line)
		}
		if seen[field.Name] {
			return SavedSearches{}, fmt.Errorf("line %d: duplicate search name %q", line, field.Name)
		}
		seen[field.Name] = true
		criteria, err := searchCriteria(field)
		if err != nil {
			return SavedSearches{}, fmt.Errorf("line %d: %s: %w", line, field.Name, err)
		}
		span, ok := criteriaLine(field, strings.TrimSuffix(lines[field.Span.Start], "\n"))
		if !ok {
			return SavedSearches{}, fmt.Errorf("line %d: expected one named search with inline criteria per line", line)
		}
		doc.Entries = append(doc.Entries, model.SavedSearch{Name: field.Name, Criteria: criteria})
		doc.lines = append(doc.lines, span)
	}
	return doc, nil
}

func criteriaLine(field shared.Field, line string) (savedSearchLine, bool) {
	if field.Span.Start != field.Span.End || field.ValueLine != field.Span.Start+1 {
		return savedSearchLine{}, false
	}
	column := field.ValueColumn
	start := 0
	for byteOffset := range line {
		column--
		if column == 0 {
			start = byteOffset
			break
		}
	}
	if column != 0 || line[start] != '{' {
		return savedSearchLine{}, false
	}
	value := line[start:]
	if field.Span.Comment != "" {
		comment := strings.LastIndex(value, field.Span.Comment)
		if comment < 0 {
			return savedSearchLine{}, false
		}
		value = value[:comment]
	}
	value = strings.TrimRight(value, " \t\r")
	if !strings.HasSuffix(value, "}") {
		return savedSearchLine{}, false
	}
	// the field span can trim a quoted continuation that starts with '#'.
	// the criteria must parse on their own before we can splice this line.
	if flow, err := shared.FlowMapping([]byte(value), shared.DirectValues); err != nil || !flow {
		return savedSearchLine{}, false
	}
	return savedSearchLine{index: field.Span.Start, indent: field.Span.Indent, start: start, end: start + len(value)}, true
}

func validSearchName(name string) bool {
	return name != "" && name == strings.TrimSpace(name) && !strings.ContainsAny(name, "\r\n")
}

func searchCriteria(field shared.Field) (model.SearchCriteria, error) {
	var criteria model.SearchCriteria
	if field.Err != nil {
		return criteria, field.Err
	}
	values, ok := field.Value.(map[string]any)
	if !ok {
		return criteria, fmt.Errorf("expected a criteria mapping such as {q: hover, kind: defect}")
	}
	for key, value := range values {
		switch key {
		case "q", "kind", "tag", "subsystem", "milestone":
		default:
			return criteria, fmt.Errorf("unknown search criterion %q", key)
		}
		if _, ok := value.(string); !ok {
			return criteria, fmt.Errorf("expected a string for %q", key)
		}
	}
	if err := dd.Bind(&criteria, values); err != nil {
		return criteria, err
	}
	return criteria, nil
}

// Upsert replaces the named line or inserts a new line after the last
// shortcut, keeping any footer below it.
func (d SavedSearches) Upsert(search model.SavedSearch) ([]byte, error) {
	if !validSearchName(search.Name) {
		return nil, fmt.Errorf("search name must be nonempty and on one line")
	}
	text := string(d.raw)
	lines := strings.Split(text, "\n")
	value := renderSearchCriteria(search.Criteria)
	for i, saved := range d.Entries {
		if saved.Name != search.Name {
			continue
		}
		if saved.Criteria == search.Criteria {
			return d.raw, nil
		}
		entry := d.lines[i]
		line := lines[entry.index]
		patched := line[:entry.start] + value + line[entry.end:]
		span := shared.LineSpan{Start: entry.index, End: entry.index}
		return shared.ReplaceSpan(d.raw, span, []string{patched}), nil
	}

	at := len(lines)
	key := shared.EmitQuotedScalar(search.Name)
	if utf8.RuneCountInString(key) > 1024 {
		return nil, fmt.Errorf("search name exceeds YAML's 1024-character key limit when quoted")
	}
	line := key + ": " + value
	if len(d.lines) > 0 {
		last := d.lines[len(d.lines)-1]
		at = last.index + 1
		line = last.indent + line
	} else if d.endLine > 0 {
		at = d.endLine - 1
	} else if lines[at-1] == "" {
		at--
	}
	eol := "\n"
	if strings.Contains(text, "\r\n") {
		eol = "\r\n"
	}
	if at == len(lines) {
		return []byte(text + eol + line + eol), nil
	}
	return shared.ReplaceSpan(d.raw, shared.LineSpan{Start: at, End: at - 1}, []string{line + strings.TrimSuffix(eol, "\n")}), nil
}

// Remove deletes the named entry's line, including its line ending when present.
func (d SavedSearches) Remove(name string) ([]byte, error) {
	if !validSearchName(name) {
		return nil, fmt.Errorf("search name must be nonempty and on one line")
	}
	for i, saved := range d.Entries {
		if saved.Name == name {
			at := d.lines[i].index
			lines := strings.SplitAfter(string(d.raw), "\n")
			out := []byte(strings.Join(slices.Delete(lines, at, at+1), ""))
			if len(d.Entries) == 1 {
				if _, err := ParseSavedSearches(out); err != nil {
					return nil, fmt.Errorf("removing the last search would leave unreadable YAML: %w", err)
				}
			}
			return out, nil
		}
	}
	return d.raw, nil
}

func renderSearchCriteria(criteria model.SearchCriteria) string {
	var parts []string
	for _, field := range []struct{ key, value string }{
		{"q", criteria.Q}, {"kind", criteria.Kind}, {"tag", criteria.Tag},
		{"subsystem", criteria.Subsystem}, {"milestone", criteria.Milestone},
	} {
		if field.value != "" {
			// commas and braces are structural in a flow mapping.
			parts = append(parts, field.key+": "+shared.EmitQuotedScalar(field.value))
		}
	}
	return "{" + strings.Join(parts, ", ") + "}"
}
