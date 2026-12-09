package document

import (
	"errors"
	"fmt"

	shared "github.com/michaelquigley/ranger/internal/document"
	"github.com/michaelquigley/ranger/internal/v2/model"
)

var itemFields = []string{
	"title", "state", "created", "since", "kind", "tags", "subsystems", "source",
	"milestone", "log", "includes", "requires", "blocked_on", "needs",
}

// editorFields are the optional fields the structured editor offers; each
// present but unreadable one is reported with its source for raw repair.
var editorFields = []string{"kind", "tags", "subsystems", "milestone"}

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
	Title      string
	State      string
	Created    string
	Since      string
	Kind       string
	Tags       []string
	Subsystems []string
	Source     string
	Milestone  string
	Log        []model.LogEntry
	Includes   []string
	Requires   []string
	BlockedOn  []string
	Needs      []string
}

// ParseItem returns the readable fields and the body even when some fields
// fail validation. slug is the directory name used to resolve body links.
func ParseItem(raw []byte, slug string) (model.Item, string) {
	front, body, err := splitFrontmatter(raw, true)
	checklist, targets := scanBody(body, slug)
	item := model.Item{Checklist: checklist, BodyTargets: targets}
	if err != nil {
		item.Diagnostics = []string{err.Error()}
		item.Document = &model.DocumentError{Reason: model.Fence, Message: err.Error()}
		return item, body
	}

	var schema itemSchema
	b := bindFields(front, &schema, itemFields, []string{"title", "state", "created"})
	item.Diagnostics = b.diagnostics
	if b.err != nil {
		item.Document = &model.DocumentError{Reason: documentReason(b.err), Message: b.diagnostics[0]}
		return item, body
	}
	readable := b.readable
	item.Title, item.TitleOK = schema.Title, readable["title"]
	item.Tags, item.Subsystems = schema.Tags, schema.Subsystems
	item.Source, item.Milestone = schema.Source, schema.Milestone
	item.Log, item.Needs = schema.Log, schema.Needs
	if readable["state"] {
		state, ok := model.ParseState(schema.State)
		if !ok {
			item.Diagnostics = append(item.Diagnostics, fmt.Sprintf("invalid state: %q", schema.State))
		}
		item.State = state
	}
	if readable["kind"] {
		kind, ok := model.ParseKind(schema.Kind)
		if !ok {
			diagnostic := fmt.Sprintf("invalid kind: %q", schema.Kind)
			item.Diagnostics = append(item.Diagnostics, diagnostic)
			b.problems["kind"] = diagnostic
		}
		item.Kind = kind
	}
	for _, field := range editorFields {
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
