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
