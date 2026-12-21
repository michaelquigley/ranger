package document

import (
	"slices"
	"strings"
	"testing"

	"github.com/michaelquigley/ranger/internal/v2/model"
)

func TestSavedSearchUpsertKeepsPositionAndNeighborBytes(t *testing.T) {
	const before = "# team searches\r\n" +
		"Hover bugs:  {q: hover, kind: defect, tag: slow, subsystem: ui, milestone: v1}   # keep this note }\r\n" +
		"\r\n# leave next to the following search\r\n" +
		"Second:  {tag: 'review'}   # check every Friday\r\n" +
		"... # end\r\n# footer\r\n"
	doc, err := ParseSavedSearches([]byte(before))
	if err != nil {
		t.Fatal(err)
	}
	want := []model.SavedSearch{
		{Name: "Hover bugs", Criteria: model.SearchCriteria{Q: "hover", Kind: "defect", Tag: "slow", Subsystem: "ui", Milestone: "v1"}},
		{Name: "Second", Criteria: model.SearchCriteria{Tag: "review"}},
	}
	if !slices.Equal(doc.Entries, want) {
		t.Fatalf("entries = %#v, want %#v", doc.Entries, want)
	}
	want[0].Criteria = model.SearchCriteria{Q: "drag, {drop} # open", Subsystem: "ui"}
	out, err := doc.Upsert(want[0])
	if err != nil {
		t.Fatal(err)
	}
	wantText := strings.Replace(before, "{q: hover, kind: defect, tag: slow, subsystem: ui, milestone: v1}",
		`{q: "drag, {drop} # open", subsystem: "ui"}`, 1)
	if string(out) != wantText {
		t.Fatalf("updated file = %q, want %q", out, wantText)
	}
	doc, err = ParseSavedSearches(out)
	if err != nil || !slices.Equal(doc.Entries, want) {
		t.Fatalf("updated entries = %#v, %v, want %#v", doc.Entries, err, want)
	}

	third := model.SavedSearch{Name: `UI: "inbox"`}
	out, err = doc.Upsert(third)
	if err != nil {
		t.Fatal(err)
	}
	wantText = strings.Replace(wantText, "... # end", `"UI: \"inbox\"": {}`+"\r\n... # end", 1)
	if string(out) != wantText {
		t.Fatalf("appended file = %q, want %q", out, wantText)
	}
	doc, err = ParseSavedSearches(out)
	if err != nil || !slices.Equal(doc.Entries, append(want, third)) {
		t.Fatalf("appended entries = %#v, %v", doc.Entries, err)
	}
}

func TestSavedSearchFileRefusals(t *testing.T) {
	for _, raw := range []string{
		"Duplicate: {}\nDuplicate: {}\n",
		"Alias: &value {q: hover}\n",
		"{Flow: {q: hover}}\n",
		"Multiple lines:\n  q: hover\n",
		"First: {q: \"one\n  # two\"}\n",
		"First: {q: \"one}\n  # two\"}\n",
		"Bad filter: {tag: [one, two]}\n",
		"Misspelled filter: {milestones: v1}\n",
	} {
		if _, err := ParseSavedSearches([]byte(raw)); err == nil {
			t.Errorf("read %q without a refusal", raw)
		}
	}
}

func TestSavedSearchUpdatePreservesQuotedNameAndSpacing(t *testing.T) {
	const raw = "'Série: triage':\t{q: 'before # note}'}   # note}\n"
	doc, err := ParseSavedSearches([]byte(raw))
	if err != nil {
		t.Fatal(err)
	}
	out, err := doc.Upsert(model.SavedSearch{Name: "Série: triage", Criteria: model.SearchCriteria{Q: "next"}})
	if want := "'Série: triage':\t{q: \"next\"}   # note}\n"; err != nil || string(out) != want {
		t.Fatalf("updated file = %q, %v, want %q", out, err, want)
	}
}

func TestSavedSearchAppendToCRLFWithoutFinalNewline(t *testing.T) {
	const original = "# shortcut\r\nFirst: {}"
	doc, err := ParseSavedSearches([]byte(original))
	if err != nil {
		t.Fatal(err)
	}
	out, err := doc.Upsert(model.SavedSearch{Name: "Second"})
	if want := original + "\r\n\"Second\": {}\r\n"; err != nil || string(out) != want {
		t.Fatalf("appended file = %q, %v, want %q", out, err, want)
	}
}

func TestSavedSearchRemoveKeepsTheFooterAndLineEndings(t *testing.T) {
	const first = "# shortcuts\r\nFirst: {} # first\r\n"
	const footer = "... # end\r\n# footer\r\n"
	for _, test := range []struct{ raw, name, want string }{
		{first + "Middle: {}\r\n# keep next to last\r\nLast: {}\r\n" + footer, "Middle", first + "# keep next to last\r\nLast: {}\r\n" + footer},
		{first + "Last: {}", "Last", first},
		{"Only: {}\r\n" + footer, "Only", footer},
	} {
		doc, err := ParseSavedSearches([]byte(test.raw))
		if err != nil {
			t.Fatal(err)
		}
		out, err := doc.Remove(test.name)
		if err != nil || string(out) != test.want {
			t.Fatalf("removed %q from %q = %q, %v, want %q", test.name, test.raw, out, err, test.want)
		}
		if _, err := ParseSavedSearches(out); err != nil {
			t.Fatal(err)
		}
	}
	doc, err := ParseSavedSearches([]byte(footer))
	if err != nil {
		t.Fatal(err)
	}
	out, err := doc.Upsert(model.SavedSearch{Name: "New"})
	if want := "\"New\": {}\r\n" + footer; err != nil || string(out) != want {
		t.Fatalf("save after removing the last entry = %q, %v, want %q", out, err, want)
	}
}
