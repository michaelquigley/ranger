package document

import (
	"strings"
	"testing"

	"github.com/michaelquigley/ranger/internal/v2/model"
)

func TestSetState(t *testing.T) {
	for _, tt := range []struct {
		name, in, want string
	}{
		{
			name: "inserts since directly after state",
			in:   "---\ntitle: a\nstate: inbox # triaged later\ncreated: 2026-11-01\n---\n\nbody\n",
			want: "---\ntitle: a\nstate: pending # triaged later\nsince: 2026-11-30\ncreated: 2026-11-01\n---\n\nbody\n",
		},
		{
			name: "patches since in place after state",
			in:   "---\ntitle: a\nstate: horizon\nsince: 2026-10-01  # kept\ncreated: 2026-11-01\n---\n",
			want: "---\ntitle: a\nstate: pending\nsince: 2026-11-30 # kept\ncreated: 2026-11-01\n---\n",
		},
		{
			name: "patches since in place before state",
			in:   "---\nsince: 2026-10-01\ntitle: a\nstate: horizon\ncreated: 2026-11-01\n---\n",
			want: "---\nsince: 2026-11-30\ntitle: a\nstate: pending\ncreated: 2026-11-01\n---\n",
		},
		{
			name: "replaces an invalid since",
			in:   "---\ntitle: a\nstate: horizon\nsince: soon\ncreated: 2026-11-01\n---\n",
			want: "---\ntitle: a\nstate: pending\nsince: 2026-11-30\ncreated: 2026-11-01\n---\n",
		},
	} {
		t.Run(tt.name, func(t *testing.T) {
			out, changed, err := SetState([]byte(tt.in), model.Pending, "2026-11-30")
			if err != nil || !changed || string(out) != tt.want {
				t.Fatalf("changed = %v, err = %v\n%s", changed, err, out)
			}
		})
	}
}

func TestSetStateSameStateWritesNothing(t *testing.T) {
	in := "---\ntitle: a\nstate: \"pending\"\nsince: 2026-10-01\n---\n"
	out, changed, err := SetState([]byte(in), model.Pending, "2026-11-30")
	if err != nil || changed || string(out) != in {
		t.Fatalf("changed = %v, err = %v\n%s", changed, err, out)
	}
}

func TestSetStateRefusesWhatItCannotPatchAlone(t *testing.T) {
	for name, in := range map[string]string{
		"flow mapping":  "---\n{title: a, state: inbox, created: 2026-11-01}\n---\n",
		"no state":      "---\ntitle: a\ncreated: 2026-11-01\n---\n",
		"duplicate key": "---\ntitle: a\nstate: inbox\nstate: horizon\n---\n",
		"no fence":      "title: a\nstate: inbox\n",
	} {
		t.Run(name, func(t *testing.T) {
			if _, _, err := SetState([]byte(in), model.Pending, "2026-11-30"); err == nil {
				t.Fatal("expected a refusal")
			}
		})
	}
}

// the reproducers from terminus 288d4a14e034 and b578e5ec3411: with since as
// the last key, a commented marker inside the fences, ending the document
// (`...`) or starting an empty next one (`---`), is YAML's, not the fence,
// and the patch must leave it. only the state and since lines change.
func TestSetStateKeepsADocumentEndMarker(t *testing.T) {
	for _, mark := range []string{"... # end of YAML", "--- # note"} {
		in := "---\ntitle: A\nstate: inbox\ncreated: 2026-12-02\nsince: 2026-12-01\n" + mark + "\n---\nbody\n"
		out, changed, err := SetState([]byte(in), model.Horizon, "2026-12-04")
		want := "---\ntitle: A\nstate: horizon\ncreated: 2026-12-02\nsince: 2026-12-04\n" + mark + "\n---\nbody\n"
		if err != nil || !changed || string(out) != want {
			t.Fatalf("%s: changed = %v, err = %v\n%s", mark, changed, err, out)
		}
		before, after := strings.Split(in, "\n"), strings.Split(string(out), "\n")
		if len(before) != len(after) {
			t.Fatalf("%s: line count %d -> %d", mark, len(before), len(after))
		}
		for i := range before {
			if before[i] != after[i] && !strings.HasPrefix(before[i], "state:") && !strings.HasPrefix(before[i], "since:") {
				t.Errorf("%s: line %d changed: %q -> %q", mark, i+1, before[i], after[i])
			}
		}
	}
	// a leading marker before the first key starts the document; it is not
	// an end, and the fields below it still patch.
	leading := "---\n--- # front\ntitle: A\nstate: inbox\nsince: 2026-12-01\n---\n"
	if out, _, err := SetState([]byte(leading), model.Horizon, "2026-12-04"); err != nil ||
		string(out) != "---\n--- # front\ntitle: A\nstate: horizon\nsince: 2026-12-04\n---\n" {
		t.Errorf("leading marker: err = %v\n%s", err, out)
	}
	in := "---\ntitle: A\nstate: inbox\ncreated: 2026-12-02\nsince: 2026-12-01\n... # end of YAML\n---\nbody\n"
	want := "---\ntitle: A\nstate: horizon\ncreated: 2026-12-02\nsince: 2026-12-04\n... # end of YAML\n---\nbody\n"
	bare := strings.Replace(in, "... # end of YAML", "...", 1)
	if out, _, err := SetState([]byte(bare), model.Horizon, "2026-12-04"); err != nil ||
		string(out) != strings.Replace(want, "... # end of YAML", "...", 1) {
		t.Errorf("bare marker closing the fence: err = %v\n%s", err, out)
	}
}

// a `{ ... }` root is refused even when state and since each begin their
// own line: the line patch would drop the commas and the closing brace.
// a bracketed value in a block mapping is not a flow root and still patches.
func TestSetStateJudgesTheRootMappingStyle(t *testing.T) {
	multiline := "---\n{\n  title: A,\n  state: inbox,\n  created: 2026-12-02,\n  since: 2026-12-01\n}\n---\nbody\n"
	if out, _, err := SetState([]byte(multiline), model.Horizon, "2026-12-04"); err == nil ||
		!strings.Contains(err.Error(), "flow mapping") || !strings.Contains(err.Error(), "edit the file by hand") {
		t.Fatalf("multiline flow mapping: err = %v\n%s", err, out)
	}

	block := "---\ntitle: A\ntags: [spike]\nstate: inbox\ncreated: 2026-12-02\n---\n"
	out, changed, err := SetState([]byte(block), model.Horizon, "2026-12-04")
	want := "---\ntitle: A\ntags: [spike]\nstate: horizon\nsince: 2026-12-04\ncreated: 2026-12-02\n---\n"
	if err != nil || !changed || string(out) != want {
		t.Fatalf("block with a bracketed field: changed = %v, err = %v\n%s", changed, err, out)
	}
}

const viewFile = "# ranked by hand\n- alpha\n- beta  # hot\n- gamma\n# trailing note\n"

func TestPlace(t *testing.T) {
	for _, tt := range []struct {
		name   string
		in     string
		slug   string
		anchor Anchor
		want   string
	}{
		{"new line at the end, above a trailing comment", viewFile, "delta", Anchor{},
			"# ranked by hand\n- alpha\n- beta  # hot\n- gamma\n- delta\n# trailing note\n"},
		{"new line before a slug", viewFile, "delta", Anchor{Before: "beta"},
			"# ranked by hand\n- alpha\n- delta\n- beta  # hot\n- gamma\n# trailing note\n"},
		{"new line after a slug", viewFile, "delta", Anchor{After: "gamma"},
			"# ranked by hand\n- alpha\n- beta  # hot\n- gamma\n- delta\n# trailing note\n"},
		{"an existing line moves byte for byte", viewFile, "beta", Anchor{After: "gamma"},
			"# ranked by hand\n- alpha\n- gamma\n- beta  # hot\n# trailing note\n"},
		{"an existing line moves up", viewFile, "gamma", Anchor{Before: "alpha"},
			"# ranked by hand\n- gamma\n- alpha\n- beta  # hot\n# trailing note\n"},
		{"anchored on itself is a no-op", viewFile, "beta", Anchor{Before: "beta"}, viewFile},
		{"an absent file", "", "alpha", Anchor{}, "- alpha\n"},
		{"a comment-only file", "# empty for now\n", "alpha", Anchor{}, "# empty for now\n- alpha\n"},
		{"indentation follows the list", "  - alpha\n", "beta", Anchor{}, "  - alpha\n  - beta\n"},
		{"a flow list becomes one per line", "# keep\n[alpha, beta]\n", "gamma", Anchor{After: "alpha"},
			"# keep\n- alpha\n- gamma\n- beta\n"},
	} {
		t.Run(tt.name, func(t *testing.T) {
			out, err := Place([]byte(tt.in), tt.slug, tt.anchor)
			if err != nil || string(out) != tt.want {
				t.Fatalf("err = %v\n%q\nwant\n%q", err, out, tt.want)
			}
		})
	}
}

func TestPlaceRefusesAnAnchorNotInTheView(t *testing.T) {
	if _, err := Place([]byte(viewFile), "delta", Anchor{Before: "missing"}); err == nil {
		t.Fatal("expected a refusal")
	}
}

func TestRemove(t *testing.T) {
	out, err := Remove([]byte("# c\n- alpha\n- beta\n- alpha # again\n"), "alpha")
	if err != nil || string(out) != "# c\n- beta\n" {
		t.Fatalf("err = %v\n%q", err, out)
	}
	out, err = Remove([]byte("# only comments survive\n- alpha\n"), "alpha")
	if err != nil || string(out) != "# only comments survive\n" {
		t.Fatalf("err = %v\n%q", err, out)
	}
	if _, err := ParseView(out); err != nil {
		t.Fatalf("emptied view does not read: %v", err)
	}
	out, err = Remove([]byte("[alpha, beta]\n"), "alpha")
	if err != nil || strings.TrimSpace(string(out)) != "- beta" {
		t.Fatalf("err = %v\n%q", err, out)
	}
}
