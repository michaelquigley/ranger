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

const orderFile = "# ranked by hand\n- alpha\n- beta  # hot\n- gamma\n# trailing note\n"

func TestPlace(t *testing.T) {
	for _, tt := range []struct {
		name     string
		in       string
		slug     string
		lane     []string
		neighbor string
		side     Side
		want     string
	}{
		{"new line before a ranked neighbor", orderFile, "delta", []string{"alpha", "delta", "beta", "gamma"}, "beta", Before,
			"# ranked by hand\n- alpha\n- delta\n- beta  # hot\n- gamma\n# trailing note\n"},
		{"new line after a ranked neighbor, above a trailing comment", orderFile, "delta", []string{"alpha", "beta", "gamma", "delta"}, "gamma", After,
			"# ranked by hand\n- alpha\n- beta  # hot\n- gamma\n- delta\n# trailing note\n"},
		{"an existing line moves byte for byte", orderFile, "beta", []string{"alpha", "gamma", "beta"}, "gamma", After,
			"# ranked by hand\n- alpha\n- gamma\n- beta  # hot\n# trailing note\n"},
		{"unranked items ahead are ranked, and the ones behind are not", orderFile, "delta", []string{"alpha", "one", "two", "delta", "three"}, "three", Before,
			"# ranked by hand\n- alpha\n- beta  # hot\n- gamma\n- one\n- two\n- delta\n# trailing note\n"},
		{"a ranked item moves in among the unranked", orderFile, "alpha", []string{"one", "alpha", "two"}, "one", After,
			"# ranked by hand\n- beta  # hot\n- gamma\n- one\n- alpha\n# trailing note\n"},
		{"the only entry, with no final newline", "- alpha", "alpha", []string{"one", "alpha"}, "one", After, "- one\n- alpha"},
		{"later lines of the slug go, another slug's stay", "- a\n- d # first\n- b\n- d # again\n- b\n- c\n", "d", []string{"a", "b", "c", "d"}, "c", After,
			"- a\n- b\n- b\n- c\n- d # first\n"},
		{"beside the first line of a duplicated neighbor", "- a\n- b\n- c\n- b\n", "d", []string{"a", "b", "d", "c"}, "b", After, "- a\n- b\n- d\n- c\n- b\n"},
		{"an absent file", "", "alpha", []string{"alpha", "beta"}, "beta", Before, "- alpha\n"},
		{"a comment-only file", "# empty for now\n", "alpha", []string{"alpha", "beta"}, "beta", Before, "# empty for now\n- alpha\n"},
		{"indentation follows the list", "  - alpha\n", "beta", []string{"alpha", "one", "beta"}, "one", After, "  - alpha\n  - one\n  - beta\n"},
		{"a flow list becomes one per line", "# keep\n[alpha, beta]\n", "gamma", []string{"alpha", "gamma", "beta"}, "alpha", After,
			"# keep\n- alpha\n- gamma\n- beta\n"},
	} {
		t.Run(tt.name, func(t *testing.T) {
			out, err := Place([]byte(tt.in), tt.slug, tt.lane, tt.neighbor, tt.side)
			if err != nil || string(out) != tt.want {
				t.Fatalf("err = %v\n%q\nwant\n%q", err, out, tt.want)
			}
		})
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
	if _, err := ParseOrder(out); err != nil {
		t.Fatalf("emptied order does not read: %v", err)
	}
	const flow = "[alpha, beta]\n"
	if out, err = Remove([]byte(flow), "gamma"); err != nil || string(out) != flow {
		t.Fatalf("a slug the order does not name: err = %v\n%q", err, out)
	}
	out, err = Remove([]byte(flow), "alpha")
	if err != nil || strings.TrimSpace(string(out)) != "- beta" {
		t.Fatalf("err = %v\n%q", err, out)
	}
}

// expanding a bracketed list keeps the comments that stand on their own
// lines in it, where they stood. a comment that trails a rewritten line may
// go.
func TestBracketedOrderKeepsStandaloneComments(t *testing.T) {
	raw := []byte("# by hand\n[\n  # first up\n  alpha, bravo,\n\n  # waits on the vendor\n  charlie,\n  # nothing after this\n]\n# foot\n")

	placed, err := Place(raw, "delta", []string{"alpha", "bravo", "delta", "charlie"}, "charlie", Before)
	if err != nil {
		t.Fatal(err)
	}
	want := "# by hand\n  # first up\n- alpha\n- bravo\n  # waits on the vendor\n- delta\n- charlie\n  # nothing after this\n# foot\n"
	if string(placed) != want {
		t.Errorf("place:\n%s\nwant:\n%s", placed, want)
	}

	removed, err := Remove(raw, "charlie")
	if err != nil {
		t.Fatal(err)
	}
	want = "# by hand\n  # first up\n- alpha\n- bravo\n  # waits on the vendor\n  # nothing after this\n# foot\n"
	if string(removed) != want {
		t.Errorf("remove:\n%s\nwant:\n%s", removed, want)
	}
	for _, out := range [][]byte{placed, removed} {
		if order, err := ParseOrder(out); err != nil || order.Flow {
			t.Errorf("reads back as %+v, %v", order, err)
		}
	}
}

// a slug that begins with a dash is one entry on one line. with its marker
// on the line above, the slug's own dash is not taken for the marker.
func TestDashedSlugNeedsItsMarkerOnTheSameLine(t *testing.T) {
	split := []byte("-\n  -bravo\n- alpha\n")
	if order, err := ParseOrder(split); err == nil || !strings.Contains(err.Error(), "expected one entry per line") {
		t.Errorf("split entry read as %+v, %v", order, err)
	}
	if out, err := Place(split, "alpha", []string{"alpha", "-bravo"}, "-bravo", Before); err == nil {
		t.Errorf("split entry patched to %q", out)
	}
	if out, err := Remove(split, "-bravo"); err == nil {
		t.Errorf("split entry removed to %q", out)
	}

	for raw, want := range map[string]string{
		"- -bravo\n- alpha\n":     "- alpha\n- -bravo\n",
		"  - -bravo\n  - alpha\n": "  - alpha\n  - -bravo\n",
	} {
		out, err := Place([]byte(raw), "alpha", []string{"alpha", "-bravo"}, "-bravo", Before)
		if err != nil || string(out) != want {
			t.Errorf("place in %q = %q, %v, want %q", raw, out, err, want)
		}
	}
	if out, err := Remove([]byte("- -bravo\n- alpha\n"), "-bravo"); err != nil || string(out) != "- alpha\n" {
		t.Errorf("remove = %q, %v", out, err)
	}
}

// taking out an unterminated last line leaves the line above its own
// ending. a file holding nothing but that line comes out empty.
func TestUnterminatedLastEntryKeepsTheLineAbove(t *testing.T) {
	for raw, want := range map[string]struct{ removed, moved string }{
		"- alpha\n- bravo":          {"- alpha\n", "- bravo\n- alpha\n"},
		"- alpha\r\n- bravo":        {"- alpha\r\n", "- bravo\n- alpha\r\n"},
		"- alpha\n- bravo\n- bravo": {"- alpha\n", "- bravo\n- alpha\n"},
		"- alpha\r\n- bravo\r\n":    {"- alpha\r\n", "- bravo\r\n- alpha\r\n"},
	} {
		if out, err := Remove([]byte(raw), "bravo"); err != nil || string(out) != want.removed {
			t.Errorf("remove from %q = %q, %v, want %q", raw, out, err, want.removed)
		}
		out, err := Place([]byte(raw), "bravo", []string{"bravo", "alpha"}, "alpha", Before)
		if err != nil || string(out) != want.moved {
			t.Errorf("move in %q = %q, %v, want %q", raw, out, err, want.moved)
		}
	}

	if out, err := Remove([]byte("- bravo"), "bravo"); err != nil || len(out) != 0 {
		t.Errorf("remove the only line = %q, %v", out, err)
	}
	if out, err := Place([]byte("- bravo"), "bravo", []string{"alpha", "bravo"}, "alpha", After); err != nil || string(out) != "- alpha\n- bravo" {
		t.Errorf("move the only line = %q, %v", out, err)
	}
}
