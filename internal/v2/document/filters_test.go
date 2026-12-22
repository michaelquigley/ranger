package document

import (
	"maps"
	"slices"
	"testing"

	"github.com/michaelquigley/ranger/internal/v2/model"
)

const savedFilters = `# the team's filters
filters: # in display order
  Direction:   'kind:epic OR tag:strategic'   # the long view
  # work in hand
  'Bugs: ours': "kind:defect -tag:\"C++ & #review\""

  Triage: no:kind -state:inbox
defaults:
  # both views
  roadmap: Direction # the long view
  queue: "Direction"
# the end
`

func parseFilters(t *testing.T, raw string) Filters {
	t.Helper()
	filters, err := ParseFilters([]byte(raw))
	if err != nil {
		t.Fatalf("%v, reading %q", err, raw)
	}
	return filters
}

func TestParseFilters(t *testing.T) {
	got := parseFilters(t, savedFilters)
	want := []SavedFilter{
		{"Direction", "kind:epic OR tag:strategic"},
		{"Bugs: ours", `kind:defect -tag:"C++ & #review"`},
		{"Triage", "no:kind -state:inbox"},
	}
	if !slices.Equal(got.Entries, want) {
		t.Fatalf("entries = %#v", got.Entries)
	}
	if defaults := map[model.ViewName]string{"roadmap": "Direction", "queue": "Direction"}; !maps.Equal(got.Defaults, defaults) {
		t.Fatalf("defaults = %v", got.Defaults)
	}
	for _, empty := range []string{"", "# nothing yet\n", "filters:\n", "filters:\n  # none\ndefaults:\n"} {
		if got := parseFilters(t, empty); len(got.Entries) != 0 || len(got.Defaults) != 0 {
			t.Errorf("%q = %#v", empty, got)
		}
	}
}

func TestParseFiltersRefusals(t *testing.T) {
	for _, raw := range []string{
		"- Direction\n",
		"{filters: {Direction: 'kind:epic'}}\n",
		"filters: {Direction: 'kind:epic'}\n",
		"filters:\n  {Direction: 'kind:epic'}\n",
		"filters: 'kind:epic'\n",
		"filter:\n  Direction: 'kind:epic'\n",
		"filters:\n  Direction: 'kind:epic'\nfilters:\n  Other: 'kind:epic'\n",
		"filters:\n  Direction: 'kind:epic'\n  Direction: 'kind:story'\n",
		"filters:\n  Direction:\n    'kind:epic'\n",
		"filters:\n  Direction: 'kind:epic\n    # OR kind:story'\n",
		"filters:\n  Direction: [kind:epic]\n",
		"filters:\n  Direction:\n",
		"filters:\n  Direction: |\n    Triage: 'kind:defect'\n",
		"filters:\n  Everything: 'kind:epic'\n",
		"filters:\n  ' Direction': 'kind:epic'\n",
		"filters:\n  Direction: &a 'kind:epic'\n",
		"defaults:\n  board: Direction\n",
		"filters:\n  Direction: 'kind:epic'\r  Other: 'x'\n",
		"filters:\n  Direction: 'kind:epic'\r# keep this comment\n",
		"filters:\r  Direction: 'kind:epic'\r",
	} {
		if got, err := ParseFilters([]byte(raw)); err == nil {
			t.Errorf("%q was read as %#v", raw, got)
		}
	}
}

func TestFilterEdits(t *testing.T) {
	save := func(name, expression string) func(Filters) ([]byte, error) {
		return func(f Filters) ([]byte, error) { return f.Save(name, expression) }
	}
	rename := func(name, to string) func(Filters) ([]byte, error) {
		return func(f Filters) ([]byte, error) { return f.Rename(name, to) }
	}
	remove := func(name string) func(Filters) ([]byte, error) {
		return func(f Filters) ([]byte, error) { return f.Remove(name) }
	}
	open := func(view model.ViewName, name string) func(Filters) ([]byte, error) {
		return func(f Filters) ([]byte, error) { return f.SetDefault(view, name) }
	}
	for _, test := range []struct {
		name, raw string
		edit      func(Filters) ([]byte, error)
		want      string
	}{
		{"the first filter", "", save("Direction", "kind:epic"), "filters:\n  Direction: 'kind:epic'\n"},
		{"the first filter under a comment without a newline", "# ours", save("Direction", "kind:epic"), "# ours\nfilters:\n  Direction: 'kind:epic'\n"},
		{"a filter in an emptied file", "filters:\ndefaults:\n", save("Direction", "kind:epic"), "filters:\n  Direction: 'kind:epic'\ndefaults:\n"},
		{"replaces in place, keeping spacing and comment",
			"filters:\n  Direction:   'kind:epic'   # long view\n  Other: 'x'\n", save("Direction", `"isn't" OR tag:"C++"`),
			"filters:\n  Direction:   '\"isn''t\" OR tag:\"C++\"'   # long view\n  Other: 'x'\n"},
		{"a new filter goes after the last, at its indent",
			"filters:\r\n    Direction: 'kind:epic'\r\n    # next\r\ndefaults:\r\n    queue: Direction\r\n", save("Bugs: ours", "kind:defect"),
			"filters:\r\n    Direction: 'kind:epic'\r\n    \"Bugs: ours\": 'kind:defect'\r\n    # next\r\ndefaults:\r\n    queue: Direction\r\n"},
		{"a new filter after an unterminated line", "filters:\r\n  Direction: 'kind:epic'", save("Other", "x"),
			"filters:\r\n  Direction: 'kind:epic'\r\n  Other: 'x'\r\n"},
		{"the same expression", "filters:\n  Direction: kind:epic\n", save("Direction", "kind:epic"), "filters:\n  Direction: kind:epic\n"},
		{"a rename moves both defaults",
			"filters:\n  'Série: a':\t'kind:epic' # keep\ndefaults:\n  roadmap: 'Série: a' # keep\n  queue: \"Série: a\"\n", rename("Série: a", "Direction"),
			"filters:\n  Direction:\t'kind:epic' # keep\ndefaults:\n  roadmap: Direction # keep\n  queue: Direction\n"},
		{"a rename keeps the space before the colon",
			"filters:\n  Direction   : 'kind:epic'\n  'Bugs: ours' \t: 'x'\n", rename("Direction", "Triage"),
			"filters:\n  Triage   : 'kind:epic'\n  'Bugs: ours' \t: 'x'\n"},
		{"and after a quoted name", "filters:\n  'Bugs: ours' : 'x'\n", rename("Bugs: ours", "Bugs"), "filters:\n  Bugs : 'x'\n"},
		{"a removal takes its defaults and no comment",
			"# ours\nfilters:\n  # long view\n  Direction: 'kind:epic'\n  Other: 'x'\ndefaults:\n  # both\n  roadmap: Direction\n  queue: Direction\n", remove("Direction"),
			"# ours\nfilters:\n  # long view\n  Other: 'x'\ndefaults:\n  # both\n"},
		{"the last removal", "filters:\r\n  Direction: 'kind:epic'", remove("Direction"), "filters:\r\n"},
		{"the first default", "filters:\n  Direction: 'kind:epic'\n", open("roadmap", "Direction"),
			"filters:\n  Direction: 'kind:epic'\ndefaults:\n  roadmap: Direction\n"},
		{"the other view's default", "defaults:\n  roadmap: Direction\nfilters:\n  Direction: 'kind:epic'\n", open("queue", "Direction"),
			"defaults:\n  roadmap: Direction\n  queue: Direction\nfilters:\n  Direction: 'kind:epic'\n"},
		{"one default changed", "filters:\n  Direction: 'kind:epic'\n  Other: 'x'\ndefaults:\n  roadmap: Direction # a\n  queue: Direction # b\n", open("queue", "Other"),
			"filters:\n  Direction: 'kind:epic'\n  Other: 'x'\ndefaults:\n  roadmap: Direction # a\n  queue: Other # b\n"},
		{"one default cleared", "filters:\n  Direction: 'kind:epic'\ndefaults:\n  roadmap: Direction\n  queue: Direction\n", open("roadmap", ""),
			"filters:\n  Direction: 'kind:epic'\ndefaults:\n  queue: Direction\n"},
		{"a default that was not set", "filters:\n  Direction: 'kind:epic'\n", open("roadmap", ""), "filters:\n  Direction: 'kind:epic'\n"},
	} {
		out, err := test.edit(parseFilters(t, test.raw))
		if err != nil || string(out) != test.want {
			t.Errorf("%s: %v\n got %q\nwant %q", test.name, err, out, test.want)
			continue
		}
		parseFilters(t, string(out))
	}
}

func TestFilterEditRefusals(t *testing.T) {
	filters := parseFilters(t, savedFilters)
	for name, edit := range map[string]func() ([]byte, error){
		"save as Everything":        func() ([]byte, error) { return filters.Save(Everything, "kind:epic") },
		"save with no name":         func() ([]byte, error) { return filters.Save("", "kind:epic") },
		"rename onto another":       func() ([]byte, error) { return filters.Rename("Triage", "Direction") },
		"rename to Everything":      func() ([]byte, error) { return filters.Rename("Triage", Everything) },
		"rename what is not there":  func() ([]byte, error) { return filters.Rename("triage", "Other") },
		"remove what is not there":  func() ([]byte, error) { return filters.Remove("triage") },
		"open on what is not there": func() ([]byte, error) { return filters.SetDefault("queue", "triage") },
		"open another surface":      func() ([]byte, error) { return filters.SetDefault("needs", "Triage") },
	} {
		if out, err := edit(); err == nil {
			t.Errorf("%s wrote %q", name, out)
		}
	}
}

// a file the patcher cannot place a line in is refused, not damaged.
func TestFilterEditsReadBack(t *testing.T) {
	filters := parseFilters(t, "defaults:\n  roadmap: Gone\n... # the end\n")
	if out, err := filters.Save("Direction", "kind:epic"); err == nil {
		t.Fatalf("wrote %q", out)
	}
}
