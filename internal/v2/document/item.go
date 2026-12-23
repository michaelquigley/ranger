package document

import (
	"errors"
	"fmt"

	shared "github.com/michaelquigley/ranger/internal/document"
	"github.com/michaelquigley/ranger/internal/v2/model"
)

// itemFields are the core fields and the typed relationships. a project
// cannot declare a slot with one of these names.
var itemFields = []string{
	"title", "state", "created", "since", "tags", "log", "includes", "requires", "blocked_on", "needs",
}

// documentReason sorts a frontmatter mapping that could not be read.
func documentReason(err error) model.DocumentReason {
	var refused *shared.AliasError
	switch {
	case errors.As(err, &refused):
		return model.Alias
	case errors.Is(err, shared.ErrNotMapping):
		return model.NotMapping
	default:
		return model.Syntax
	}
}

type itemSchema struct {
	Title     string
	State     string
	Created   string
	Since     string
	Tags      []string
	Log       []model.LogEntry
	Includes  []string
	Requires  []string
	BlockedOn []string
	Needs     []string
}

// ParseItem returns the readable fields and the body even when some fields
// fail validation. slug is the directory name used to resolve body links, and
// vocabulary's slots are read beside the core fields.
func ParseItem(raw []byte, slug string, vocabulary model.Vocabulary) (model.Item, string) {
	front, body, err := splitFrontmatter(raw, true)
	checklist, targets := scanBody(body, slug)
	item := model.Item{Checklist: checklist, BodyTargets: targets}
	if err != nil {
		item.Diagnostics = []string{err.Error()}
		item.Document = &model.DocumentError{Reason: model.Fence, Message: err.Error()}
		return item, body
	}

	var schema itemSchema
	b := bindFields(front, &schema, itemFields, []string{"title", "state", "created"}, vocabulary.Slots...)
	item.Diagnostics = b.diagnostics
	if b.err != nil {
		item.Document = &model.DocumentError{Reason: documentReason(b.err), Message: b.diagnostics[0]}
		return item, body
	}
	readable := b.readable
	item.Title, item.TitleOK = schema.Title, readable["title"]
	item.Tags, item.Slots = schema.Tags, b.slots
	item.Log, item.Needs = schema.Log, schema.Needs
	if readable["state"] {
		state, ok := model.ParseState(schema.State)
		if !ok {
			item.Diagnostics = append(item.Diagnostics, fmt.Sprintf("invalid state: %q", schema.State))
		}
		item.State = state
	}
	// each field the editor offers that is there but unreadable is reported
	// with its source, for raw repair.
	offered := []string{"tags"}
	for _, slot := range vocabulary.Slots {
		offered = append(offered, slot.Name)
	}
	for _, field := range offered {
		if problem, ok := b.problems[field]; ok {
			item.FieldErrors = append(item.FieldErrors, model.FieldError{Field: field, Source: b.sources[field], Message: problem})
		}
	}
	if readable["created"] {
		item.Created = itemDate(&item, "created", schema.Created)
	}
	if readable["since"] {
		item.Since = itemDate(&item, "since", schema.Since)
	}
	for _, entry := range item.Log {
		if !shared.ValidDate(entry.Stamp) {
			item.Diagnostics = append(item.Diagnostics, fmt.Sprintf("invalid log stamp: %q", entry.Stamp))
		}
	}
	item.Includes = itemTargets(&item, model.Includes, schema.Includes)
	item.Requires = itemTargets(&item, model.Requires, schema.Requires)
	item.BlockedOn = itemTargets(&item, model.BlockedOn, schema.BlockedOn)
	return item, body
}

func itemDate(item *model.Item, field, value string) string {
	if shared.ValidDate(value) {
		return value
	}
	item.Diagnostics = append(item.Diagnostics, fmt.Sprintf("invalid %s date: %q", field, value))
	return ""
}

func itemTargets(item *model.Item, relation model.Relation, values []string) []model.Target {
	var targets []model.Target
	for _, value := range values {
		target, ok := model.ParseTarget(value)
		if !ok {
			item.Diagnostics = append(item.Diagnostics, fmt.Sprintf("invalid %s target: %q", relation, value))
			continue
		}
		targets = append(targets, target)
	}
	return targets
}
