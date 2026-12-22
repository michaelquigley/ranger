package document

import (
	"slices"
	"strings"
	"testing"

	"github.com/michaelquigley/ranger/internal/v2/model"
)

const head = "---\ntitle: A\nstate: inbox\ncreated: 2026-12-02\n"

// every v2 YAML read refuses an anchor or alias anywhere in the tree, and
// names it; the same characters in comments, quoted strings and Markdown
// are ordinary text.
func TestAnchorsAndAliasesAreRefused(t *testing.T) {
	for _, tt := range []struct{ name, front, ref string }{
		{"unused anchor", "x-unused: &spare value\n", "&spare"},
		{"anchor and alias in unclaimed fields", "x-pool: &pool [a]\nx-copy: *pool\n", "&pool"},
		{"anchored sequence value", "tags: &t [spike]\n", "&t"},
		{"anchored mapping value", "x-meta: &m\n  a: b\nlog:\n  - stamp: 2026-12-02\n    note: n\n", "&m"},
		{"anchor on a key", "&k x-key: value\n", "&k"},
		{"alias with no anchor", "tags: *missing\n", "*missing"},
	} {
		t.Run(tt.name, func(t *testing.T) {
			item, body := ParseItem([]byte(head+tt.front+"---\nbody\n"), "a")
			if item.Document == nil || item.Document.Reason != model.Alias ||
				!strings.Contains(item.Document.Message, tt.ref) || !strings.Contains(item.Document.Message, "write the value directly") {
				t.Fatalf("document = %+v", item.Document)
			}
			if len(item.Diagnostics) != 1 || item.TitleOK || len(item.FieldErrors) != 0 || body != "body\n" {
				t.Errorf("item = %+v, body = %q", item, body)
			}
		})
	}

	lookalikes := head + "# &comment *comment\nx-quoted: \"&a *b\"\nx-single: '*c'\ntags: [\"&d\"]\n---\nMarkdown & prose with *emphasis* and &amp; *alias\n"
	if item, _ := ParseItem([]byte(lookalikes), "a"); item.Document != nil || len(item.Diagnostics) != 0 ||
		!slices.Equal(item.Tags, []string{"&d"}) {
		t.Errorf("lookalikes read as anchors: %+v", item)
	}

	if _, err := ParsePlan([]byte("---\nstages: &s [one]\n---\n")); err == nil || !strings.Contains(err.Error(), "&s") {
		t.Errorf("plan error = %v", err)
	}
	if _, err := ParseStage([]byte("---\ntitle: s\nx: *gone\n---\n")); err == nil || !strings.Contains(err.Error(), "*gone") {
		t.Errorf("stage error = %v", err)
	}
	if _, err := ParseOrder([]byte("- &first one\n- *first\n")); err == nil || !strings.Contains(err.Error(), "&first") {
		t.Errorf("order error = %v", err)
	}
	if order, err := ParseOrder([]byte("# &not *anchors\n- \"&quoted\"\n")); err != nil || order.Entries[0].Slug != "&quoted" {
		t.Errorf("order lookalikes = %+v, %v", order, err)
	}
	if _, _, err := SetState([]byte(head+"x: &a b\n---\n"), model.Horizon, "2026-12-02"); err == nil || !strings.Contains(err.Error(), "&a") {
		t.Errorf("state change on an anchored item = %v", err)
	}
}

// a raw save checks only the anchor rule, so a clean replacement repairs a
// refused file and unrelated malformed content still lands.
func TestCheckDirect(t *testing.T) {
	if err := CheckDirect([]byte(head + "tags: *missing\n---\n")); err == nil || !strings.Contains(err.Error(), "*missing") {
		t.Errorf("alias left in the proposal = %v", err)
	}
	for _, ok := range []string{
		head + "tags: [spike]\n---\nbody with *stars* and &amp;\n",
		"no fences at all\n",
		head + "tags: [\n---\n",
		"---\n- a sequence\n---\n",
	} {
		if err := CheckDirect([]byte(ok)); err != nil {
			t.Errorf("CheckDirect(%q) = %v", ok, err)
		}
	}
}

// the four ways the frontmatter is unreadable as a mapping are told apart
// from one malformed field.
func TestDocumentAndFieldDiagnostics(t *testing.T) {
	for _, tt := range []struct {
		name, raw string
		reason    model.DocumentReason
	}{
		{"missing fence", "title: A\n", model.Fence},
		{"unterminated fence", head + "body\n", model.Fence},
		{"invalid YAML", "---\ntitle: [A\n---\n", model.Syntax},
		{"sequence root", "---\n- title\n---\n", model.NotMapping},
	} {
		t.Run(tt.name, func(t *testing.T) {
			item, _ := ParseItem([]byte(tt.raw), "a")
			if item.Document == nil || item.Document.Reason != tt.reason || item.Document.Message == "" || len(item.FieldErrors) != 0 {
				t.Errorf("item = %+v, document = %+v", item, item.Document)
			}
		})
	}

	for _, tt := range []struct {
		name, front string
		want        []model.FieldError
	}{
		{"absent kind", "milestone: v0.1.x\n", nil},
		{"invalid kind", "kind: task # typo\nmilestone: v0.1.x\n", []model.FieldError{
			{Field: "kind", Source: "kind: task # typo", Message: `invalid kind: "task"`},
		}},
		{"malformed list beside a readable milestone", "tags:\n  - [nested]\n  - ok\nmilestone: v0.1.x\n", []model.FieldError{
			{Field: "tags", Source: "tags:\n  - [nested]\n  - ok"},
		}},
		{"scalar subsystems, null milestone", "subsystems: cli\nmilestone:\n", []model.FieldError{
			{Field: "subsystems", Source: "subsystems: cli"}, {Field: "milestone", Source: "milestone:", Message: "milestone: null value"},
		}},
		{"duplicated kind", "kind: epic\nkind: story\n", []model.FieldError{
			{Field: "kind", Source: "kind: epic\nkind: story", Message: "duplicate key: kind"},
		}},
	} {
		t.Run(tt.name, func(t *testing.T) {
			item, _ := ParseItem([]byte(head+tt.front+"---\n"), "a")
			if item.Document != nil || len(item.FieldErrors) != len(tt.want) {
				t.Fatalf("document = %+v, fields = %+v", item.Document, item.FieldErrors)
			}
			for i, want := range tt.want {
				got := item.FieldErrors[i]
				if got.Field != want.Field || got.Source != want.Source || got.Message == "" ||
					want.Message != "" && got.Message != want.Message {
					t.Errorf("field %d = %+v, want %+v", i, got, want)
				}
			}
			if len(tt.want) == 0 && item.Milestone != "v0.1.x" {
				t.Errorf("milestone = %q", item.Milestone)
			}
		})
	}

	line := "{title: A, state: inbox, created: 2026-12-02, kind: task, milestone: v0.1.x}"
	item, _ := ParseItem([]byte("---\n"+line+"\n---\n"), "a")
	if item.Document != nil || item.Milestone != "v0.1.x" || len(item.FieldErrors) != 1 ||
		item.FieldErrors[0] != (model.FieldError{Field: "kind", Source: line, Message: `invalid kind: "task"`}) {
		t.Errorf("flow mapping: document = %+v, fields = %+v", item.Document, item.FieldErrors)
	}
}

func TestMetadata(t *testing.T) {
	declared := func(values ...string) model.Suggestion { return model.Suggestion{Declared: true, Values: values} }
	for _, tt := range []struct {
		name, raw string
		want      model.Vocabulary
	}{
		{"empty file", "", model.Vocabulary{}},
		{"ordered values", "subsystems: [ui, cli]\nmilestones:\n  - v0.2\n  - v0.1.x\ntags: [spike, documentation]\n", model.Vocabulary{
			Tags: declared("spike", "documentation"), Subsystems: declared("ui", "cli"), Milestones: declared("v0.2", "v0.1.x"),
		}},
		{"partial with an empty list", "tags: []\nx-note: ignored\n", model.Vocabulary{Tags: declared()}},
		{"quoted marker and commented marker", "# ---\ntags: [\"---\"] # ---\n", model.Vocabulary{Tags: declared("---")}},
		{"final end marker", "tags: [spike]\n...\n# trailing comment\n\n", model.Vocabulary{Tags: declared("spike")}},
	} {
		t.Run(tt.name, func(t *testing.T) {
			got, err := ParseMetadata([]byte(tt.raw))
			if err != nil {
				t.Fatal(err)
			}
			for _, pair := range [][2]model.Suggestion{{got.Tags, tt.want.Tags}, {got.Subsystems, tt.want.Subsystems}, {got.Milestones, tt.want.Milestones}} {
				if pair[0].Declared != pair[1].Declared || !slices.Equal(pair[0].Values, pair[1].Values) {
					t.Errorf("vocabulary = %+v, want %+v", got, tt.want)
				}
			}
		})
	}
	for _, tt := range []struct{ name, raw, want string }{
		{"leading start marker", "---\ntags: [spike]\n", "line 1: document-start marker (---)"},
		{"start marker between keys", "tags: [spike]\n---\nsubsystems: [cli]\n", "line 2: document-start marker (---)"},
		{"key after the end marker", "tags: [spike]\n...\nsubsystems: [cli]\n", "line 3: subsystems is outside the mapping"},
		{"anchor", "tags: &t [spike]\nsubsystems: *t\n", "&t"},
		{"scalar list", "tags: spike\nsubsystems: [cli]\n", "tags"},
		{"not a mapping", "- spike\n", "not a mapping"},
	} {
		t.Run(tt.name, func(t *testing.T) {
			got, err := ParseMetadata([]byte(tt.raw))
			if err == nil || !strings.Contains(err.Error(), tt.want) || got.Tags.Declared || got.Subsystems.Declared {
				t.Errorf("vocabulary = %+v, err = %v, want %q", got, err, tt.want)
			}
		})
	}
}

// v2 reads the whole YAML stream: a second document in an order file is refused,
// so no anchor can hide in one, and a leading `---` still reads as one
// document. the list's own span check already refuses any marker after its
// last entry; the stream-level acceptance of a trailing `---` or comments
// after `...` is pinned on version.yaml in the workspace tests.
func TestOneYAMLDocument(t *testing.T) {
	for _, raw := range []string{
		"- alpha\n---\n- &b beta\n",
		"- alpha\n...\n- beta\n",
	} {
		if _, err := ParseOrder([]byte(raw)); err == nil || !strings.Contains(err.Error(), "ranger reads one document") {
			t.Errorf("ParseOrder(%q) = %v", raw, err)
		}
	}
	for _, raw := range []string{"---\n- alpha\n", "--- # ranked\n- alpha\n"} {
		if order, err := ParseOrder([]byte(raw)); err != nil || len(order.Entries) != 1 || order.Entries[0].Slug != "alpha" {
			t.Errorf("ParseOrder(%q) = %+v, %v", raw, order, err)
		}
	}
}
