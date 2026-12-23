package document

import (
	"errors"
	"fmt"
	"regexp"
	"slices"
	"strings"

	shared "github.com/michaelquigley/ranger/internal/document"
	"github.com/michaelquigley/ranger/internal/v2/filter"
	"github.com/michaelquigley/ranger/internal/v2/model"
)

// Metadata is one vocabulary file. Inherit is what it says about the shared
// file, and means nothing in the shared file itself.
type Metadata struct {
	model.Vocabulary
	Inherit bool
}

var slotName = regexp.MustCompile(`^[a-z][a-z0-9_]*$`)

// ParseMetadata reads metadata.yaml: one mapping with an optional tags list,
// an optional mapping of slots, and inherit. everything keeps file order. the
// file reads whole or not at all.
func ParseMetadata(raw []byte) (Metadata, error) {
	if err := shared.SingleDocument(raw); err != nil {
		return Metadata{}, err
	}
	// judged whole first, so a file that cannot be read as a mapping says
	// so in its own words, not as frontmatter.
	if _, err := shared.ParseFields(raw, nil, shared.DirectValues); err != nil {
		return Metadata{}, err
	}
	schema := struct {
		Tags    []string
		Slots   map[string]slotSchema
		Inherit bool
	}{Inherit: true}
	b := bindFields(raw, &schema, []string{"tags", "slots", "inherit"}, nil)
	if len(b.diagnostics) > 0 {
		return Metadata{}, errors.New(strings.Join(b.diagnostics, ", "))
	}
	out := Metadata{Inherit: schema.Inherit}
	if b.readable["tags"] {
		out.Tags = model.Suggestion{Declared: true, Values: schema.Tags}
	}
	names, err := shared.MappingKeys(raw, shared.DirectValues, "slots")
	if err != nil {
		return Metadata{}, fmt.Errorf("slots: %w", err)
	}
	for i, name := range names {
		if slices.Contains(names[i+1:], name) {
			return Metadata{}, fmt.Errorf("slots: %s is declared twice", name)
		}
		keys, err := shared.MappingKeys(raw, shared.DirectValues, "slots", name)
		if err != nil {
			return Metadata{}, fmt.Errorf("slots: %s: %w", name, err)
		}
		slot, err := schema.Slots[name].slot(name, keys)
		if err != nil {
			return Metadata{}, fmt.Errorf("slots: %w", err)
		}
		out.Slots = append(out.Slots, slot)
	}
	return out, nil
}

type slotSchema struct {
	One, Many []string
}

// slot checks one declaration against its keys as written.
func (s slotSchema) slot(name string, keys []string) (model.Slot, error) {
	switch {
	case !slotName.MatchString(name):
		return model.Slot{}, fmt.Errorf("%q cannot name a slot; start with a lowercase letter and use lowercase letters, digits and underscores", name)
	case slices.Contains(itemFields, name) || filter.Reserved(name):
		return model.Slot{}, fmt.Errorf("%s is one of Ranger's own names; choose another", name)
	case shared.EmitScalar(name) != name:
		return model.Slot{}, fmt.Errorf("%s is a value to YAML, not a name; choose another", name)
	}
	shapes := slices.DeleteFunc(slices.Clone(keys), func(key string) bool { return key != "one" && key != "many" })
	if len(shapes) != 1 {
		return model.Slot{}, fmt.Errorf("%s: write exactly one of one: and many:", name)
	}
	slot := model.Slot{Name: name, Many: shapes[0] == "many", Values: s.One}
	if slot.Many {
		slot.Values = s.Many
	}
	return slot, nil
}

// FormatMetadata writes a vocabulary as metadata.yaml would declare it.
func FormatMetadata(vocabulary model.Vocabulary) string {
	var out strings.Builder
	list := func(values []string) string {
		written := make([]string, 0, len(values))
		for _, value := range values {
			// these end a plain scalar inside brackets.
			if strings.ContainsAny(value, ",[]{}") {
				written = append(written, shared.EmitQuotedScalar(value))
			} else {
				written = append(written, shared.EmitScalar(value))
			}
		}
		return "[" + strings.Join(written, ", ") + "]"
	}
	if vocabulary.Tags.Declared {
		fmt.Fprintf(&out, "tags: %s\n", list(vocabulary.Tags.Values))
	}
	if len(vocabulary.Slots) > 0 {
		out.WriteString("slots:\n")
	}
	for _, slot := range vocabulary.Slots {
		shape := "one"
		if slot.Many {
			shape = "many"
		}
		fmt.Fprintf(&out, "  %s:\n    %s: %s\n", slot.Name, shape, list(slot.Values))
	}
	return out.String()
}

// CheckDirect refuses proposed index.md content whose frontmatter holds a
// YAML anchor or alias. any other malformation is left for the reader to
// flag, so a raw save can still land it, as it always could.
func CheckDirect(raw []byte) error {
	front, _, err := splitFrontmatter(raw, true)
	if err != nil {
		return nil
	}
	var refused *shared.AliasError
	if _, err := shared.ParseFields(front, nil, shared.DirectValues); errors.As(err, &refused) {
		return fmt.Errorf("frontmatter refused: %w", err)
	}
	return nil
}
