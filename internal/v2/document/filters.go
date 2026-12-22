package document

import (
	"fmt"
	"maps"
	"slices"
	"strings"

	"github.com/michaelquigley/df/dd"
	shared "github.com/michaelquigley/ranger/internal/document"
	"github.com/michaelquigley/ranger/internal/v2/model"
)

// Everything is the view with no filter. it is reserved, so no saved filter
// can take the name.
const Everything = "Everything"

// SavedFilter is one named expression, as written.
type SavedFilter struct {
	Name, Expression string
}

// Filters is .ranger/filters.yaml: named expressions under filters, in
// display order, and the name each view opens on under defaults. every name
// keeps to one line, so an edit touches only the lines it is about.
type Filters struct {
	Entries  []SavedFilter
	Defaults map[model.ViewName]string

	raw               []byte
	filters, defaults filterBlock
}

// filterBlock is one of the two mappings. key is its own line's index, or -1
// when the file does not have it.
type filterBlock struct {
	key  int
	rows []filterRow
}

// filterRow is where a name and its value are written, as byte offsets in
// one line.
type filterRow struct {
	line                 int
	name, value          string
	nameStart, nameEnd   int
	valueStart, valueEnd int
}

// ParseFilters reads the file's structure. it does not judge an expression,
// or a default that names no filter: both can be repaired from a view.
func ParseFilters(raw []byte) (Filters, error) {
	doc := Filters{
		Defaults: map[model.ViewName]string{}, raw: raw,
		filters: filterBlock{key: -1}, defaults: filterBlock{key: -1},
	}
	// YAML ends a line at each of these, and the splices here do not.
	if strings.ContainsAny(strings.ReplaceAll(string(raw), "\r\n", "\n"), "\r\u0085\u2028\u2029") {
		return Filters{}, fmt.Errorf("use LF or CRLF line endings")
	}
	if err := shared.SingleDocument(raw); err != nil {
		return Filters{}, err
	}
	fields, err := shared.AllFields(raw, shared.DirectValues)
	if err != nil {
		return Filters{}, err
	}
	lines := strings.Split(string(raw), "\n")
	for _, field := range fields {
		block := &doc.filters
		switch field.Name {
		case "filters":
		case "defaults":
			block = &doc.defaults
		default:
			return Filters{}, fmt.Errorf("line %d: expected filters: or defaults:, not %q", field.Span.Start+1, field.Name)
		}
		if block.key >= 0 {
			return Filters{}, fmt.Errorf("line %d: %s: is written twice", field.Span.Start+1, field.Name)
		}
		if *block, err = readFilterBlock(lines, field); err != nil {
			return Filters{}, err
		}
	}
	for _, row := range doc.filters.rows {
		if !validFilterName(row.name) {
			return Filters{}, fmt.Errorf("line %d: %q cannot name a filter", row.line+1, row.name)
		}
		doc.Entries = append(doc.Entries, SavedFilter{Name: row.name, Expression: row.value})
	}
	for _, row := range doc.defaults.rows {
		view := model.ViewName(row.name)
		if view != model.Roadmap && view != model.Queue {
			return Filters{}, fmt.Errorf("line %d: expected roadmap: or queue:, not %q", row.line+1, row.name)
		}
		doc.Defaults[view] = row.value
	}
	return doc, nil
}

// readFilterBlock reads each line under field's key as a mapping of its own,
// which is what holds the file to one name per line.
func readFilterBlock(lines []string, field shared.Field) (filterBlock, error) {
	block := filterBlock{key: field.Span.Start}
	if field.Value == nil && field.Err == nil {
		return block, nil
	}
	if field.ValueLine <= field.Span.Start+1 {
		return block, fmt.Errorf("line %d: write each name under %s: on a line of its own", field.Span.Start+1, field.Name)
	}
	seen := map[string]bool{}
	for i := field.Span.Start + 1; i <= field.Span.End; i++ {
		line := lines[i]
		if text := strings.TrimSpace(line); text == "" || strings.HasPrefix(text, "#") {
			continue
		}
		row, ok := readFilterRow(line)
		if !ok {
			return block, fmt.Errorf("line %d: write a name and its value on one line, as in Defects: 'kind:defect'", i+1)
		}
		if seen[row.name] {
			return block, fmt.Errorf("line %d: %q is written twice", i+1, row.name)
		}
		seen[row.name] = true
		row.line = i
		block.rows = append(block.rows, row)
	}
	// a line can look like a name and be part of the value above it.
	values, _ := field.Value.(map[string]any)
	differs := func(row filterRow) bool { return values[row.name] != row.value }
	if len(values) != len(block.rows) || slices.ContainsFunc(block.rows, differs) {
		return block, fmt.Errorf("line %d: write each name and its value under %s: on one line", field.Span.Start+1, field.Name)
	}
	return block, nil
}

func readFilterRow(line string) (filterRow, bool) {
	fields, err := shared.AllFields([]byte(line), shared.DirectValues)
	if err != nil || len(fields) != 1 {
		return filterRow{}, false
	}
	if flow, err := shared.FlowMapping([]byte(line), shared.DirectValues); err != nil || flow {
		return filterRow{}, false
	}
	field := fields[0]
	if _, ok := field.Value.(string); !ok || field.Err != nil {
		return filterRow{}, false
	}
	var schema struct{ Value string }
	if err := dd.Bind(&schema, map[string]any{"value": field.Value}); err != nil {
		return filterRow{}, false
	}
	// the column counts characters.
	start := len(string([]rune(line)[:field.ValueColumn-1]))
	end := len(line)
	if field.Span.Comment != "" {
		end = strings.LastIndex(line, field.Span.Comment)
	}
	colon := strings.LastIndex(line[:start], ":")
	if colon < 0 || end < start {
		return filterRow{}, false
	}
	return filterRow{
		name: field.Name, value: schema.Value,
		nameStart: len(leadingSpace(line)), nameEnd: len(strings.TrimRight(line[:colon], " \t")),
		valueStart: start, valueEnd: start + len(strings.TrimRight(line[start:end], " \t\r")),
	}, true
}

func validFilterName(name string) bool {
	return name != "" && name == strings.TrimSpace(name) && name != Everything && !strings.ContainsAny(name, "\r\n")
}

// Save writes expression under name, in place when the name is taken and
// after the last filter when it is not.
func (f Filters) Save(name, expression string) ([]byte, error) {
	if err := checkFilterName(name); err != nil {
		return nil, err
	}
	edit := f.edit()
	if i := f.find(name); i >= 0 {
		if f.Entries[i].Expression == expression {
			return f.raw, nil
		}
		edit.entries[i].Expression = expression
		edit.setValue(f.filters.rows[i], shared.EmitScalarPreferSingleQuotes(expression))
	} else {
		edit.entries = append(edit.entries, SavedFilter{Name: name, Expression: expression})
		edit.add(f.filters, "filters", shared.EmitScalar(name)+": "+shared.EmitScalarPreferSingleQuotes(expression))
	}
	return edit.finish()
}

// Rename gives a filter another name, where it stands, and moves the
// defaults that named it.
func (f Filters) Rename(name, to string) ([]byte, error) {
	i := f.find(name)
	switch {
	case i < 0:
		return nil, noFilter(name)
	case name == to:
		return f.raw, nil
	case f.find(to) >= 0:
		return nil, fmt.Errorf("there is already a filter named %q", to)
	}
	if err := checkFilterName(to); err != nil {
		return nil, err
	}
	edit := f.edit()
	edit.entries[i].Name = to
	row := f.filters.rows[i]
	line := edit.lines[row.line]
	edit.lines[row.line] = line[:row.nameStart] + shared.EmitScalar(to) + line[row.nameEnd:]
	for _, row := range f.defaults.rows {
		if row.value == name {
			edit.defaults[model.ViewName(row.name)] = to
			edit.setValue(row, shared.EmitScalar(to))
		}
	}
	return edit.finish()
}

// Remove takes a filter out, with the defaults that named it.
func (f Filters) Remove(name string) ([]byte, error) {
	i := f.find(name)
	if i < 0 {
		return nil, noFilter(name)
	}
	edit := f.edit()
	edit.entries = slices.Delete(edit.entries, i, i+1)
	edit.lines[f.filters.rows[i].line] = ""
	for _, row := range f.defaults.rows {
		if row.value == name {
			delete(edit.defaults, model.ViewName(row.name))
			edit.lines[row.line] = ""
		}
	}
	return edit.finish()
}

// SetDefault opens view on the named filter, or on everything when name is
// empty.
func (f Filters) SetDefault(view model.ViewName, name string) ([]byte, error) {
	if view != model.Roadmap && view != model.Queue {
		return nil, fmt.Errorf("%q is not a view with a default", view)
	}
	if name != "" && f.find(name) < 0 {
		return nil, noFilter(name)
	}
	if f.Defaults[view] == name {
		return f.raw, nil
	}
	edit := f.edit()
	at := slices.IndexFunc(f.defaults.rows, func(row filterRow) bool { return row.name == string(view) })
	switch {
	case name == "":
		delete(edit.defaults, view)
		edit.lines[f.defaults.rows[at].line] = ""
		return edit.finish()
	case at >= 0:
		edit.setValue(f.defaults.rows[at], shared.EmitScalar(name))
	default:
		edit.add(f.defaults, "defaults", string(view)+": "+shared.EmitScalar(name))
	}
	edit.defaults[view] = name
	return edit.finish()
}

func (f Filters) find(name string) int {
	return slices.IndexFunc(f.Entries, func(entry SavedFilter) bool { return entry.Name == name })
}

func noFilter(name string) error { return fmt.Errorf("there is no filter named %q", name) }

func checkFilterName(name string) error {
	if name == Everything {
		return fmt.Errorf("%s is the view with no filter; choose another name", Everything)
	}
	if !validFilterName(name) {
		return fmt.Errorf("a filter needs a name on one line, with no space around it")
	}
	return nil
}

// filterEdit is an edit under way: the lines, each with its own ending, and
// what they should read as afterwards. a line is taken out by emptying it
// and a new one is put on the end of the line before it, so no line's index
// moves.
type filterEdit struct {
	lines    []string
	entries  []SavedFilter
	defaults map[model.ViewName]string
}

func (f Filters) edit() filterEdit {
	return filterEdit{
		lines:   strings.SplitAfter(string(f.raw), "\n"),
		entries: slices.Clone(f.Entries), defaults: maps.Clone(f.Defaults),
	}
}

func (e *filterEdit) setValue(row filterRow, value string) {
	line := e.lines[row.line]
	e.lines[row.line] = line[:row.valueStart] + value + line[row.valueEnd:]
}

// add writes text under block's last line, at its indent, and the block's key
// first when the file does not have it.
func (e *filterEdit) add(block filterBlock, key, text string) {
	eol := "\n"
	if slices.ContainsFunc(e.lines, func(line string) bool { return strings.HasSuffix(line, "\r\n") }) {
		eol = "\r\n"
	}
	at, indent := block.key, "  "
	if len(block.rows) > 0 {
		at = block.rows[len(block.rows)-1].line
		indent = leadingSpace(e.lines[at])
	}
	text = indent + text + eol
	if at < 0 {
		at, text = len(e.lines)-1, key+":"+eol+text
	}
	if above := e.lines[at]; above != "" && !strings.HasSuffix(above, "\n") {
		e.lines[at] += eol
	}
	e.lines[at] += text
}

// finish reads the edit back and refuses one that says anything other than
// what was asked.
func (e *filterEdit) finish() ([]byte, error) {
	out := []byte(strings.Join(e.lines, ""))
	got, err := ParseFilters(out)
	if err != nil {
		return nil, fmt.Errorf("the edited file would not be readable (%w); edit it by hand", err)
	}
	if !slices.Equal(got.Entries, e.entries) || !maps.Equal(got.Defaults, e.defaults) {
		return nil, fmt.Errorf("the edited file would not read as asked; edit it by hand")
	}
	return out, nil
}
