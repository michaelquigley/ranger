package filter

import (
	"slices"
	"strings"
	"testing"

	"github.com/michaelquigley/ranger/internal/v2/model"
)

func subject(item model.Item, body string, summary model.ItemSummary) Subject {
	return Subject{Item: item, Body: body, Summary: &summary}
}

// declared is a project with slots of both shapes. nothing uses area.
var declared = model.Vocabulary{
	Tags: model.Suggestion{Declared: true, Values: []string{"punchlist", "spike"}},
	Slots: []model.Slot{
		{Name: "subsystem", Many: true, Values: []string{"ui"}}, {Name: "milestone", Values: []string{"v1 (late)", "beta"}},
		{Name: "source"}, {Name: "area", Values: []string{"north"}},
	},
}

// collection covers every field and condition the vocabulary names.
var collection = map[string]Subject{
	"capture": subject(model.Item{Title: "Audio dropouts", Tags: []string{""}}, "The device goes\n  quiet. alpha", model.ItemSummary{}),
	"epic": subject(model.Item{Title: "Playback", State: model.Horizon, Tags: []string{"epic", "strategic", "spike"}, Slots: map[string][]string{"milestone": {"beta"}}},
		"beta OR not", model.ItemSummary{Flags: []model.Flag{{Kind: model.MissingLink}}}),
	"defect": subject(model.Item{Title: `Say "hi"`, State: model.Pending, Tags: []string{"defect", "C++ & #review", " "}, Slots: map[string][]string{"subsystem": {"ui", "viewer"}, "source": {"journal (May)"}, "milestone": {" "}}},
		`C:\audio`, model.ItemSummary{}),
	"ready": subject(model.Item{Title: "Device audio", State: model.Building, Tags: []string{"story"}, HasDesign: true, Plan: &model.Plan{}},
		"", model.ItemSummary{Progress: model.Progress{Position: model.Ready}}),
	"built": subject(model.Item{Title: "Beacon", State: model.Building, Tags: []string{"story", ""}, HasDesign: true, PlanError: "broken"},
		"", model.ItemSummary{Needs: []model.Need{{Request: "look"}, {Acceptance: true}}}),
}

func matching(t *testing.T, expression string) []string {
	t.Helper()
	parsed, err := Parse(expression, declared)
	if err != nil {
		t.Fatalf("%s: %v", expression, err)
	}
	out := []string{}
	for slug, subject := range collection {
		if parsed.Match(subject) {
			out = append(out, slug)
		}
	}
	slices.Sort(out)
	return out
}

func TestSelection(t *testing.T) {
	everything := "built capture defect epic ready"
	for _, tt := range []struct{ expression, want string }{
		{"", everything},
		{" \t ", everything},

		// text: any order across title and body, any case, whitespace folded
		{"audio device", "capture ready"},
		{"DEVICE audio", "capture ready"},
		{`"audio device"`, ""},
		{`"device audio"`, "ready"},
		{`"goes quiet"`, "capture"},
		{"\"goes \t quiet\"", "capture"},
		{`"dropouts the"`, ""}, // a phrase does not run from title into body
		{`"say \"hi\""`, "defect"},
		{`"c:\\audio"`, "defect"},
		{`"c:\audio"`, "defect"},
		{":", "defect"},

		// operators and the same words quoted
		{"alpha OR beta", "capture epic"},
		{`"OR"`, "epic"},
		{"alpha or beta", ""},
		{"not", "epic"},
		{"alpha AND audio", "capture"},

		// fields match exactly, a list by any member
		{"state:inbox", "capture"},
		{"tag:defect", "defect"},
		{"tag:Defect", ""},
		{"tag:nonsense", ""},
		{"tag:spike", "epic"},
		{"tag:strat", ""},
		{`tag:"C++ & #review"`, "defect"},
		{"subsystem:viewer", "defect"},
		{"milestone:beta", "epic"},
		{`source:"journal (May)"`, "defect"},

		// presence needs a value that is not blank
		{"has:tag", "built defect epic ready"},
		{"no:tag", "capture"},
		{"no:milestone", "built capture defect ready"},
		{"no:area", everything},
		{"has:milestone", "epic"},
		{"no:source", "built capture epic ready"},
		{"has:state", "built defect epic ready"},

		// derived
		{"has:design", "built ready"},
		{"no:design", "capture defect epic"},
		{"has:plan", "ready"},
		{"has:flags", "epic"},
		{"is:ready", "ready"},
		{"is:awaiting-acceptance", "built"},
		{"has:curation", "built"},
		{"no:curation", "capture defect epic ready"},

		// precedence: exclusion, then AND, then OR
		{"tag:epic OR tag:story -has:plan", "built epic"},
		{"(tag:epic OR tag:story) -has:plan", "built epic"},
		{"(tag:epic OR tag:story) has:plan", "ready"},
		{"tag:epic OR tag:story has:plan", "epic ready"},
		{"state:inbox OR (tag:epic AND -tag:spike)", "capture"},
		{"-tag:epic -tag:story", "capture defect"},
		{"-(tag:epic OR tag:story)", "capture defect"},
		{`-"audio"`, "built epic"},
		{"tag:story(audio)", "ready"},
	} {
		if got := strings.Join(matching(t, tt.expression), " "); got != tt.want {
			t.Errorf("%s = %q, want %q", tt.expression, got, tt.want)
		}
	}
}

// what is after the | says what to show, and never what to select.
func TestFields(t *testing.T) {
	const everything = "built capture defect epic ready"
	for _, tt := range []struct{ expression, want, fields string }{
		{"", everything, "tags progress curation"},
		{"tag:epic", "epic", "tags progress curation"},
		{"|", everything, ""},
		{" | ", everything, ""},
		{"| milestone", everything, "milestone"},
		{"| hide:inbox", everything, ""},
		{"| hide:empty tags hide:inbox milestone", everything, "tags milestone"},
		{"state:inbox | hide:inbox", "capture", ""},
		{"| curation tags  subsystem", everything, "curation tags subsystem"},
		{"tag:epic|milestone", "epic", "milestone"},
		{`"OR"|`, "epic", ""},
		{"(tag:epic OR tag:defect)| source", "defect epic", "source"},
		{"tag:nonsense | progress", "", "progress"},
		{`"|" | progress`, "", "progress"},
		{`tag:"a|b" OR tag:epic`, "epic", "tags progress curation"},
	} {
		parsed, err := Parse(tt.expression, declared)
		if err != nil {
			t.Fatalf("%s: %v", tt.expression, err)
		}
		if parsed.Fields == nil || strings.Join(parsed.Fields, " ") != tt.fields {
			t.Errorf("%s shows %q, want %s", tt.expression, parsed.Fields, tt.fields)
		}
		if got := strings.Join(matching(t, tt.expression), " "); got != tt.want {
			t.Errorf("%s = %q, want %q", tt.expression, got, tt.want)
		}
	}
	if got := strings.Join(Fields(declared), " "); got != "tags subsystem milestone source area progress curation" {
		t.Errorf("the fields to show are %s", got)
	}
}

// only work in Building is ready to hand off.
func TestReadyIsBuilding(t *testing.T) {
	parsed, err := Parse("is:ready", declared)
	if err != nil {
		t.Fatal(err)
	}
	summary := model.ItemSummary{Progress: model.Progress{Position: model.Ready}}
	for _, state := range []model.State{model.Pending, model.Building, model.Evaluating} {
		if got := parsed.Match(subject(model.Item{State: state}, "", summary)); got != (state == model.Building) {
			t.Errorf("%s = %v", state, got)
		}
	}
}

func TestDiagnosticsNameThePlace(t *testing.T) {
	for _, tt := range []struct {
		expression string
		column     int
		message    string
	}{
		{`audio "device`, 7, "never closed"},
		{`é tag:"device`, 7, "never closed"},
		{"audio (device", 7, "never closed"},
		{"audio) device", 6, "closes nothing"},
		{"()", 1, "nothing between these parentheses"},
		{"(audio OR )", 11, "before this )"},
		{"OR audio", 1, "between two terms"},
		{"audio AND OR device", 11, "between two terms"},
		{"audio OR", 9, "ends where a term should be"},
		{"audio - device", 7, "right after it"},
		{"--filter", 1, "starts with -"},
		{`""`, 1, "nothing between these quotes"},
		{"tag:", 1, "no:tag finds"},
		{"tag: audio", 1, "tag: needs a value"},
		{`tag:""`, 1, "tag: needs a value"},
		{"milestone:", 1, "no:milestone finds"},
		{"é tags:audio", 3, "tags is not a field. the fields are state, tag, subsystem, milestone, source, area"},
		{"https://example.com", 1, "https is not a field"},
		{"kind:epic", 1, "kind is not a field"},
		{"no:kind", 1, "no:kind is not a condition"},
		{"-is:done", 2, "is:done is not a condition. is: takes ready, awaiting-acceptance"},
		{"no:ready", 1, "design, plan, flags"},
		{"audio OR | tags", 10, "ends where a term should be"},
		{"(audio | tags", 1, "never closed"},
		{"tag:|tags", 1, "tag: needs a value"},
		{"é | tags kind", 10, "kind is not a field or lane option. after | write any of tags, subsystem, milestone, source, area, progress, curation"},
		{"| tag", 3, "tag is not a field or lane option"},
		{"| tag:epic", 3, "tag:epic is not a field or lane option"},
		{`| "tags"`, 3, `"tags" is not a field or lane option`},
		{"| (tags)", 3, "( is not a field or lane option"},
		{"| tags OR progress", 8, "OR is not a field or lane option"},
		{"| tags progress tags", 17, "tags is already listed"},
		{"| hide:inbox hide:inbox", 14, "hide:inbox is already listed"},
		{"| hide:pending", 3, "hide:pending is not a field"},
		{"hide:empty | tags", 1, "hide is not a field"},
		{"a | tags | progress", 10, "one |"},
		{"kind:a | nonsense", 1, "kind is not a field"},
	} {
		_, problem := Parse(tt.expression, declared)
		if problem == nil || problem.Column != tt.column || !strings.Contains(problem.Message, tt.message) {
			t.Errorf("%s = %v, want column %d, %s", tt.expression, problem, tt.column, tt.message)
		}
	}
}

// every offered term has to parse, and a value's own has to find its item.
func TestTermsAreReadyToUse(t *testing.T) {
	var items []model.Item
	for _, slug := range []string{"capture", "epic", "defect", "ready", "built"} {
		items = append(items, collection[slug].Item)
	}
	odd := model.Item{State: model.Pending, Tags: []string{`a\b "c"`, `a\b`, "-x", `"`, "a|b"}}
	collection["odd"] = subject(odd, "", model.ItemSummary{})
	defer delete(collection, "odd")
	terms := Terms(append(items, odd), declared)
	for _, want := range []string{
		"state:inbox", "tag:epic", `tag:"C++ & #review"`, `tag:"a\\b \"c\""`, `tag:a\b`, "tag:-x", `tag:"\""`, `tag:"a|b"`,
		"subsystem:ui", `source:"journal (May)"`, "has:tag", "no:design", "is:awaiting-acceptance",
		"has:area", "tag:punchlist", "area:north", `milestone:"v1 (late)"`,
	} {
		if !slices.Contains(terms, want) {
			t.Errorf("terms are missing %s: %q", want, terms)
		}
	}
	suggested := map[string]bool{"tag:punchlist": true, "area:north": true, `milestone:"v1 (late)"`: true}
	for i, term := range terms {
		found := matching(t, term)
		if name, _, _ := strings.Cut(term, ":"); name != "has" && name != "no" && name != "is" && len(found) == 0 && !suggested[term] {
			t.Errorf("%s finds nothing", term)
		}
		if slices.Contains(terms[:i], term) {
			t.Errorf("%s is offered twice", term)
		}
	}
	if len(Terms(nil, model.Vocabulary{})) == 0 {
		t.Error("an empty project still offers the conditions")
	}
}

// a filter is one line, so a value that is not cannot be offered. the item
// still has it, and an expression that holds it whole still matches.
func TestTermsLeaveOutValuesWithLineBreaks(t *testing.T) {
	item := model.Item{Slots: map[string][]string{"source": {"readme\n"}, "milestone": {"beta\rone"}}, Tags: []string{"two\r\nlines", "plain"}}
	terms := Terms([]model.Item{item}, declared)
	if !slices.Contains(terms, "tag:plain") {
		t.Errorf("terms are missing tag:plain: %q", terms)
	}
	for _, term := range terms {
		if strings.ContainsAny(term, "\r\n") {
			t.Errorf("%q is offered", term)
		}
	}
	for _, expression := range []string{"has:source", "has:milestone", "source:\"readme\n\""} {
		parsed, err := Parse(expression, declared)
		if err != nil || !parsed.Match(subject(item, "", model.ItemSummary{})) {
			t.Errorf("%q does not match, %v", expression, err)
		}
	}
}
