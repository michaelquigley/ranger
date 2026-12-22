package filter

import (
	"slices"
	"strings"
	"testing"

	"github.com/michaelquigley/ranger/internal/v2/document"
	"github.com/michaelquigley/ranger/internal/v2/model"
)

func subject(item model.Item, body string, summary model.ItemSummary) Subject {
	return Subject{Item: item, Body: body, Summary: &summary}
}

// collection covers every field and condition the vocabulary names.
var collection = map[string]Subject{
	"capture": subject(model.Item{Title: "Audio dropouts"}, "The device goes\n  quiet. alpha", model.ItemSummary{}),
	"epic": subject(model.Item{Title: "Playback", State: model.Horizon, Kind: model.Epic, Tags: []string{"strategic", "spike"}, Milestone: "beta"},
		"beta OR not", model.ItemSummary{Flags: []model.Flag{{Kind: model.MissingLink}}}),
	"defect": subject(model.Item{Title: `Say "hi"`, State: model.Pending, Kind: model.Defect, Tags: []string{"C++ & #review", " "}, Subsystems: []string{"ui", "viewer"}, Source: "journal (May)"},
		`C:\audio`, model.ItemSummary{}),
	"ready": subject(model.Item{Title: "Device audio", State: model.Building, Kind: model.Story, HasDesign: true, Plan: &model.Plan{}},
		"", model.ItemSummary{Progress: model.Progress{Position: model.Ready}}),
	"built": subject(model.Item{Title: "Beacon", State: model.Building, Kind: model.Story, HasDesign: true, PlanError: "broken", Tags: []string{""}},
		"", model.ItemSummary{Needs: []model.Need{{Request: "look"}, {Acceptance: true}}}),
}

func matching(t *testing.T, expression string) []string {
	t.Helper()
	parsed, err := Parse(expression)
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
		{"kind:defect", "defect"},
		{"kind:Defect", ""},
		{"kind:nonsense", ""},
		{"tag:spike", "epic"},
		{"tag:strat", ""},
		{`tag:"C++ & #review"`, "defect"},
		{"subsystem:viewer", "defect"},
		{"milestone:beta", "epic"},
		{`source:"journal (May)"`, "defect"},

		// presence needs a value that is not blank
		{"has:tag", "defect epic"},
		{"no:tag", "built capture ready"},
		{"no:kind", "capture"},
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

		// precedence: exclusion, then AND, then OR
		{"kind:epic OR kind:story -has:plan", "built epic"},
		{"(kind:epic OR kind:story) -has:plan", "built epic"},
		{"(kind:epic OR kind:story) has:plan", "ready"},
		{"kind:epic OR kind:story has:plan", "epic ready"},
		{"state:inbox OR (kind:epic AND -tag:spike)", "capture"},
		{"-kind:epic -kind:story", "capture defect"},
		{"-(kind:epic OR kind:story)", "capture defect"},
		{`-"audio"`, "built epic"},
		{"kind:story(audio)", "ready"},
	} {
		if got := strings.Join(matching(t, tt.expression), " "); got != tt.want {
			t.Errorf("%s = %q, want %q", tt.expression, got, tt.want)
		}
	}
}

// state:inbox is the lane, where an item with no usable state also shows.
// has:state and no:state ask what the item itself says.
func TestStatePresenceIsTheItemsOwn(t *testing.T) {
	collection := map[string]string{
		"assigned": "state: inbox\n",
		"invalid":  "state: someday\n",
		"missing":  "",
		"pending":  "state: pending\n",
	}
	for _, tt := range []struct{ expression, want string }{
		{"state:inbox", "assigned invalid missing"},
		{"state:inbox has:state", "assigned"},
		{"has:state", "assigned pending"},
		{"no:state", "invalid missing"},
	} {
		parsed, err := Parse(tt.expression)
		if err != nil {
			t.Fatal(err)
		}
		var got []string
		for slug, state := range collection {
			item, body := document.ParseItem([]byte("---\ntitle: "+slug+"\n"+state+"created: 2026-12-22\n---\n"), slug)
			if parsed.Match(subject(item, body, model.ItemSummary{})) {
				got = append(got, slug)
			}
		}
		slices.Sort(got)
		if strings.Join(got, " ") != tt.want {
			t.Errorf("%s = %q, want %q", tt.expression, got, tt.want)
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
		{`kind:""`, 1, "kind: needs a value"},
		{"é tags:audio", 3, "tags is not a field. the fields are state, kind, tag, subsystem, milestone, source"},
		{"https://example.com", 1, "https is not a field"},
		{"-is:done", 2, "is:done is not a condition. is: takes ready, awaiting-acceptance"},
		{"no:ready", 1, "design, plan, flags"},
	} {
		_, problem := Parse(tt.expression)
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
	odd := model.Item{State: model.Pending, Tags: []string{`a\b "c"`, `a\b`, "-x", `"`}}
	collection["odd"] = subject(odd, "", model.ItemSummary{})
	defer delete(collection, "odd")
	terms := Terms(append(items, odd))
	for _, want := range []string{
		"state:inbox", "kind:epic", `tag:"C++ & #review"`, `tag:"a\\b \"c\""`, `tag:a\b`, "tag:-x", `tag:"\""`,
		"subsystem:ui", `source:"journal (May)"`, "has:tag", "no:design", "is:awaiting-acceptance",
	} {
		if !slices.Contains(terms, want) {
			t.Errorf("terms are missing %s: %q", want, terms)
		}
	}
	for i, term := range terms {
		found := matching(t, term)
		if name, _, _ := strings.Cut(term, ":"); name != "has" && name != "no" && name != "is" && len(found) == 0 {
			t.Errorf("%s finds nothing", term)
		}
		if slices.Contains(terms[:i], term) {
			t.Errorf("%s is offered twice", term)
		}
	}
	if len(Terms(nil)) == 0 {
		t.Error("an empty project still offers the conditions")
	}
}

// a filter is one line, so a value that is not cannot be offered. the item
// still has it, and an expression that holds it whole still matches.
func TestTermsLeaveOutValuesWithLineBreaks(t *testing.T) {
	item := model.Item{Source: "readme\n", Milestone: "beta\rone", Tags: []string{"two\r\nlines", "plain"}}
	terms := Terms([]model.Item{item})
	if !slices.Contains(terms, "tag:plain") {
		t.Errorf("terms are missing tag:plain: %q", terms)
	}
	for _, term := range terms {
		if strings.ContainsAny(term, "\r\n") {
			t.Errorf("%q is offered", term)
		}
	}
	for _, expression := range []string{"has:source", "has:milestone", "source:\"readme\n\""} {
		parsed, err := Parse(expression)
		if err != nil || !parsed.Match(subject(item, "", model.ItemSummary{})) {
			t.Errorf("%q does not match, %v", expression, err)
		}
	}
}
