package filter

import (
	"fmt"
	"slices"
	"strings"

	"github.com/michaelquigley/ranger/internal/v2/model"
)

// what a filter can name is these two tables and the slots the project
// declares. parsing, the messages for a name that is not here, completion and
// the names a slot cannot take all read them, so a new name is one line and
// its test.

// field is metadata a filter can match exactly, as name:value, or ask after
// with has:name and no:name.
type field struct {
	name   string
	values func(model.Item) []string
	// own is what has and no ask after, where values answers for an item
	// that says nothing itself.
	own func(model.Item) []string
	// suggested is what the project offers, whether or not an item has it.
	suggested []string
}

var core = []field{
	{
		name:   "state",
		values: func(i model.Item) []string { return []string{string(i.Lane())} },
		own:    func(i model.Item) []string { return []string{string(i.State)} },
	},
	{name: "tag", values: func(i model.Item) []string { return i.Tags }},
}

// fieldsOf is every field a project's filters can name: the core ones, then
// its slots as they are declared.
func fieldsOf(vocabulary model.Vocabulary) []field {
	fields := slices.Clone(core)
	fields[slices.IndexFunc(fields, func(f field) bool { return f.name == "tag" })].suggested = vocabulary.Tags.Values
	for _, slot := range vocabulary.Slots {
		fields = append(fields, field{
			name: slot.Name, suggested: slot.Values,
			values: func(i model.Item) []string { return i.Slots[slot.Name] },
		})
	}
	return fields
}

// Standard is what a filter with no | shows. one with nothing after its |
// shows no fields at all.
func Standard() []string { return []string{"tags", "progress", "curation"} }

// Fields lists the fields a filter can show after its |, in completion order.
func Fields(vocabulary model.Vocabulary) []string {
	fields := []string{"tags"}
	for _, slot := range vocabulary.Slots {
		fields = append(fields, slot.Name)
	}
	return append(fields, "progress", "curation")
}

// LaneOptions can go anywhere among the fields without adding a column.
func LaneOptions() []string { return []string{"hide:empty", "hide:inbox"} }

// Reserved reports whether a filter already gives name a meaning, so a project cannot declare a slot with it.
func Reserved(name string) bool {
	return slices.Contains([]string{"has", "no", "is", "progress"}, name) ||
		slices.ContainsFunc(core, func(f field) bool { return f.name == name }) ||
		slices.ContainsFunc(conditions, func(c condition) bool { return c.name == name })
}

// condition is a question Ranger answers from an item's files and progress.
// a has condition can also be asked with no.
type condition struct {
	question, name string
	test           func(Subject) bool
}

var conditions = []condition{
	{"has", "design", func(s Subject) bool { return s.Item.HasDesign }},
	{"has", "plan", func(s Subject) bool { return s.Item.Plan != nil }},
	{"has", "flags", func(s Subject) bool { return len(s.Summary.Flags) > 0 }},
	{"has", "curation", func(s Subject) bool { return len(s.Summary.Needs) > 0 }},
	{"is", "ready", func(s Subject) bool {
		return s.Item.Lane() == model.Building && s.Summary.Progress.Position == model.Ready
	}},
	{"is", "awaiting-acceptance", func(s Subject) bool {
		return slices.ContainsFunc(s.Summary.Needs, func(n model.Need) bool { return n.Acceptance })
	}},
}

// lookup is the test for name:value, or what is wrong with it.
func lookup(fields []field, name, value string) (test, string) {
	for _, field := range fields {
		if field.name != name {
			continue
		}
		if value == "" {
			return nil, fmt.Sprintf("%s: needs a value. no:%s finds items without one", name, name)
		}
		return func(t *target) bool { return slices.Contains(field.values(t.Item), value) }, ""
	}
	question, wanted := name, true
	if name == "no" {
		question, wanted = "has", false
	}
	answers := answersTo(fields, question)
	if len(answers) == 0 {
		return nil, fmt.Sprintf("%s is not a field. the fields are %s, with has, no and is. put quotes around the term to search for its text",
			name, strings.Join(names(fields), ", "))
	}
	for _, answer := range answers {
		if answer.name == value {
			return func(t *target) bool { return answer.test(t.Subject) == wanted }, ""
		}
	}
	known := make([]string, 0, len(answers))
	for _, answer := range answers {
		known = append(known, answer.name)
	}
	return nil, fmt.Sprintf("%s:%s is not a condition. %s: takes %s", name, value, name, strings.Join(known, ", "))
}

func names(fields []field) []string {
	out := make([]string, 0, len(fields))
	for _, field := range fields {
		out = append(out, field.name)
	}
	return out
}

// answersTo lists what a question can ask. has asks after every field too: a
// field is there when it holds a value that is not blank.
func answersTo(fields []field, question string) []condition {
	var out []condition
	if question == "has" {
		for _, field := range fields {
			own := field.own
			if own == nil {
				own = field.values
			}
			out = append(out, condition{question, field.name, func(s Subject) bool {
				return slices.ContainsFunc(own(s.Item), filled)
			}})
		}
	}
	for _, condition := range conditions {
		if condition.question == question {
			out = append(out, condition)
		}
	}
	return out
}

func filled(value string) bool {
	return strings.TrimSpace(value) != ""
}

// Terms lists what completion offers for a collection: each field's values,
// suggested or in use, then every condition. a value with a line break is left
// out, since the browser's one line cannot hold it.
func Terms(items []model.Item, vocabulary model.Vocabulary) []string {
	terms := []string{}
	fields := fieldsOf(vocabulary)
	for _, field := range fields {
		values := slices.Clone(field.suggested)
		for _, item := range items {
			values = append(values, field.values(item)...)
		}
		values = slices.DeleteFunc(values, func(value string) bool {
			return !filled(value) || strings.ContainsAny(value, "\r\n")
		})
		slices.Sort(values)
		for _, value := range slices.Compact(values) {
			terms = append(terms, Term(field.name, value))
		}
	}
	for _, question := range []string{"has", "no", "is"} {
		asked := question
		if question == "no" {
			asked = "has"
		}
		for _, answer := range answersTo(fields, asked) {
			terms = append(terms, Term(question, answer.name))
		}
	}
	return terms
}
