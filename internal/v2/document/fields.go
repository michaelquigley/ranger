package document

import (
	"errors"
	"fmt"
	"maps"
	"reflect"
	"slices"
	"strings"

	shared "github.com/michaelquigley/ranger/internal/document"
	"github.com/michaelquigley/ranger/internal/v2/model"
)

// FieldEdits is a structured save: the fields the operator changed and
// nothing else. a nil field is untouched. One and Many hold declared slots by
// name, in the shape the editor saw, so a clear says which shape it meant. an
// empty string or an empty list clears its key. Body replaces the text after
// the closing fence, an empty string included.
type FieldEdits struct {
	Title *string
	Tags  *[]string
	One   map[string]string
	Many  map[string][]string
	Body  *string
}

// check refuses an edit to a slot the project no longer declares in the
// shape the edit was made in, a clear included.
func (e FieldEdits) check(vocabulary model.Vocabulary) error {
	shape := func(name, edited string, many bool) error {
		slot, ok := vocabulary.Slot(name)
		switch {
		case !ok:
			return fmt.Errorf("the project does not declare %s, so it cannot be edited here; %s", name, rawEdit)
		case slot.Many != many:
			return fmt.Errorf("%s was edited as %s and the project now declares it the other way; open the item again, or %s", name, edited, rawEdit)
		}
		return nil
	}
	for _, name := range slices.Sorted(maps.Keys(e.One)) {
		if err := shape(name, "one value", false); err != nil {
			return err
		}
	}
	for _, name := range slices.Sorted(maps.Keys(e.Many)) {
		if err := shape(name, "a list", true); err != nil {
			return err
		}
	}
	return nil
}

// rawEdit is where every refusal below sends the operator: the whole-file
// editor, which can say what a line patch cannot.
const rawEdit = "edit the raw Markdown"

// keyEdit is one requested key: value is a string, a []string, or nil to
// clear the key.
type keyEdit struct {
	name  string
	value any
}

// keys lists the requested keys in the order an absent one is inserted: the
// title, the tags, then the slots as the vocabulary has them.
func (e FieldEdits) keys(vocabulary model.Vocabulary) []keyEdit {
	var keys []keyEdit
	list := func(name string, values []string) {
		if len(values) == 0 {
			keys = append(keys, keyEdit{name: name})
		} else {
			keys = append(keys, keyEdit{name: name, value: slices.Clone(values)})
		}
	}
	if e.Title != nil {
		keys = append(keys, keyEdit{name: "title", value: *e.Title})
	}
	if e.Tags != nil {
		list("tags", *e.Tags)
	}
	for _, slot := range vocabulary.Slots {
		if values, ok := e.Many[slot.Name]; ok {
			list(slot.Name, values)
		}
		if value, ok := e.One[slot.Name]; ok {
			if value == "" {
				keys = append(keys, keyEdit{name: slot.Name})
			} else {
				keys = append(keys, keyEdit{name: slot.Name, value: value})
			}
		}
	}
	return keys
}

// PatchFields returns index.md with a structured save applied as line
// patches: each changed key's span is replaced or removed, an absent key is
// inserted after the mapping's last entry, and a supplied body replaces the
// text after the closing fence. every other byte is kept, and nothing is
// reserialized. a requested value the file already holds is no change, and
// with no change at all the bytes are the input's.
//
// the save is all or nothing. it is refused when it edits a slot vocabulary
// does not declare in that shape, when the frontmatter cannot be
// read as a mapping, when it asks to change a field the reader reports as
// unreadable, when a changed key sits in a `{ ... }` root or does not begin
// its own line, and when the patched file would read back differently from
// the request anywhere: a neighbor's value, the body, or the edited keys.
func PatchFields(raw []byte, edits FieldEdits, vocabulary model.Vocabulary) (out []byte, changed bool, err error) {
	if edits.Title != nil && strings.TrimSpace(*edits.Title) == "" {
		return nil, false, errors.New("title must not be blank")
	}
	if err := edits.check(vocabulary); err != nil {
		return nil, false, err
	}

	// the reader's own verdicts on the guarded bytes decide what may be
	// patched, so the save refuses exactly what the item read reports.
	item, body := ParseItem(raw, "", vocabulary)
	if item.Document != nil {
		return nil, false, fmt.Errorf("%s; structured editing needs a readable frontmatter mapping, %s", item.Document.Message, rawEdit)
	}
	requested := edits.keys(vocabulary)
	for _, key := range requested {
		for _, problem := range item.FieldErrors {
			if problem.Field == key.name {
				return nil, false, fmt.Errorf("%s cannot be edited here (%s); %s to repair it", key.name, problem.Message, rawEdit)
			}
		}
	}

	front, _, _ := splitFrontmatter(raw, true)
	before, err := shared.AllFields(front, shared.DirectValues)
	if err != nil {
		return nil, false, fmt.Errorf("frontmatter does not parse: %w; %s", err, rawEdit)
	}
	var changes []keyEdit
	for _, key := range requested {
		if !holds(before, key) {
			changes = append(changes, key)
		}
	}
	bodyChanged := edits.Body != nil && *edits.Body != body
	if len(changes) == 0 && !bodyChanged {
		return raw, false, nil
	}

	out = raw
	if len(changes) > 0 {
		if out, err = patchKeys(raw, front, before, changes); err != nil {
			return nil, false, err
		}
	}
	wantBody := body
	if bodyChanged {
		wantBody = *edits.Body
		out = replaceBody(out, wantBody)
	}
	if err := readsBack(out, before, changes, wantBody); err != nil {
		return nil, false, err
	}
	return out, true, nil
}

// holds reports whether the mapping already says what key asks for: absent
// for a clear, or one entry with the same value.
func holds(fields []shared.Field, key keyEdit) bool {
	var found []shared.Field
	for _, field := range fields {
		if field.Name == key.name {
			found = append(found, field)
		}
	}
	if key.value == nil {
		return len(found) == 0
	}
	return len(found) == 1 && found[0].Err == nil && sameValue(found[0].Value, key.value)
}

func sameValue(value, want any) bool {
	switch want := want.(type) {
	case string:
		s, ok := value.(string)
		return ok && s == want
	case []string:
		list, ok := value.([]any)
		if !ok || len(list) != len(want) {
			return false
		}
		for i, entry := range list {
			if s, ok := entry.(string); !ok || s != want[i] {
				return false
			}
		}
		return true
	}
	return false
}

// patchKeys splices the changed keys into raw. absent keys are inserted
// together after the last entry's span, below every span, so they go in
// first; the spans are then replaced from the bottom up, so each splice
// leaves the line numbers of those above it standing.
func patchKeys(raw, front []byte, fields []shared.Field, changes []keyEdit) ([]byte, error) {
	// a key on its own line inside a `{ ... }` root still sits between the
	// mapping's commas and braces, which a line patch would drop.
	flow, err := shared.FlowMapping(front, shared.DirectValues)
	if err != nil {
		return nil, fmt.Errorf("frontmatter does not parse: %w; %s", err, rawEdit)
	}
	if flow {
		return nil, fmt.Errorf("frontmatter is a flow mapping ({ ... }), so %s cannot be patched line by line; %s", names(changes), rawEdit)
	}

	// a CRLF file keeps CRLF on the lines written into it.
	eol := ""
	if first, _, _ := strings.Cut(string(raw), "\n"); strings.HasSuffix(first, "\r") {
		eol = "\r"
	}
	// spans count lines of the frontmatter; the opening fence is the file's
	// first line, so a frontmatter line sits one line further down the file.
	insertAt, indent := 1, ""
	if len(fields) > 0 {
		insertAt, indent = fields[len(fields)-1].Span.End+2, fields[0].Span.Indent
	}
	type splice struct {
		span  shared.LineSpan
		lines []string
	}
	var splices []splice
	var inserted []string
	for _, key := range changes {
		field, err := patchable(front, fields, key.name)
		if err != nil {
			return nil, fmt.Errorf("%w; %s", err, rawEdit)
		}
		if field == nil {
			inserted = append(inserted, keyLines(indent, key, "", eol)...)
			continue
		}
		span := offset(field.Span, 1)
		var lines []string
		if key.value != nil {
			lines = keyLines(span.Indent, key, span.Comment, eol)
		}
		splices = append(splices, splice{span: span, lines: lines})
	}

	out := raw
	if len(inserted) > 0 {
		out = shared.ReplaceSpan(out, shared.LineSpan{Start: insertAt, End: insertAt - 1}, inserted)
	}
	slices.SortFunc(splices, func(a, b splice) int { return b.span.Start - a.span.Start })
	for _, s := range splices {
		out = shared.ReplaceSpan(out, s.span, s.lines)
	}
	return out, nil
}

// keyLines writes one key at indent through the shared scalar rule, keeping
// the key line's comment. a list is always written as a block sequence, one
// entry per line, so punctuation in a value stays literal.
func keyLines(indent string, key keyEdit, comment, eol string) []string {
	if comment != "" {
		comment = " " + comment
	}
	switch value := key.value.(type) {
	case string:
		return []string{indent + key.name + ": " + shared.EmitScalar(value) + comment + eol}
	case []string:
		lines := []string{indent + key.name + ":" + comment + eol}
		for _, entry := range value {
			lines = append(lines, indent+"  - "+shared.EmitScalar(entry)+eol)
		}
		return lines
	}
	return nil
}

func names(changes []keyEdit) string {
	var list []string
	for _, key := range changes {
		list = append(list, key.name)
	}
	return strings.Join(list, ", ")
}

// replaceBody keeps everything through the closing fence and puts body
// after it. a file that ends at its closing fence gets a separating newline
// only when the new body has text to separate.
func replaceBody(raw []byte, body string) []byte {
	_, old, _ := splitFrontmatter(raw, true)
	prefix := string(raw[:len(raw)-len(old)])
	if body != "" && !strings.HasSuffix(prefix, "\n") {
		prefix += "\n"
	}
	return []byte(prefix + body)
}

// readsBack rereads the patched file and refuses it unless it says exactly
// what was asked: every untouched entry decodes as before, in order, each
// edited key holds its new value or is gone, and the body is the one
// wanted. a line patch can disagree with YAML about where a value ends, as
// when a removed line leaves a `|+` scalar above it to keep the blank line
// below; this is where that shows.
func readsBack(out []byte, before []shared.Field, changes []keyEdit, body string) error {
	front, gotBody, err := splitFrontmatter(out, true)
	if err != nil {
		return fmt.Errorf("this edit would break the frontmatter fence (%v); %s", err, rawEdit)
	}
	if gotBody != body {
		return fmt.Errorf("this edit would change the body beyond what was asked; %s", rawEdit)
	}
	after, err := shared.AllFields(front, shared.DirectValues)
	if err != nil {
		return fmt.Errorf("this edit would leave frontmatter that does not parse (%v); %s", err, rawEdit)
	}
	edited := func(field shared.Field) bool {
		return slices.ContainsFunc(changes, func(key keyEdit) bool { return key.name == field.Name })
	}
	untouchedBefore := slices.DeleteFunc(slices.Clone(before), edited)
	untouchedAfter := slices.DeleteFunc(slices.Clone(after), edited)
	for i, was := range untouchedBefore {
		if i >= len(untouchedAfter) || !sameEntry(was, untouchedAfter[i]) {
			return fmt.Errorf("changing %s would also change %s as YAML reads it; %s", names(changes), was.Name, rawEdit)
		}
	}
	if len(untouchedAfter) != len(untouchedBefore) {
		return fmt.Errorf("changing %s would add a key it was not asked to; %s", names(changes), rawEdit)
	}
	for _, key := range changes {
		if !holds(after, key) {
			return fmt.Errorf("%s would not read back as written; %s", key.name, rawEdit)
		}
	}
	return nil
}

func sameEntry(a, b shared.Field) bool {
	return a.Name == b.Name && (a.Err == nil) == (b.Err == nil) && reflect.DeepEqual(a.Value, b.Value)
}
