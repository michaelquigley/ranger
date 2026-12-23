package document

import (
	"reflect"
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
			item, body := ParseItem([]byte(head+tt.front+"---\nbody\n"), "a", slots)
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
	if item, _ := ParseItem([]byte(lookalikes), "a", slots); item.Document != nil || len(item.Diagnostics) != 0 ||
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
			item, _ := ParseItem([]byte(tt.raw), "a", slots)
			if item.Document == nil || item.Document.Reason != tt.reason || item.Document.Message == "" || len(item.FieldErrors) != 0 {
				t.Errorf("item = %+v, document = %+v", item, item.Document)
			}
		})
	}

	for _, tt := range []struct {
		name, front string
		want        []model.FieldError
	}{
		{"absent subsystem", "milestone: v0.1.x\n", nil},
		{"a list where one is declared", "milestone: [v0.1.x]\nkind: task\n", []model.FieldError{
			{Field: "milestone", Source: "milestone: [v0.1.x]", Message: "milestone: expected one string, as the project declares it"},
		}},
		{"malformed list beside a readable milestone", "tags:\n  - [nested]\n  - ok\nmilestone: v0.1.x\n", []model.FieldError{
			{Field: "tags", Source: "tags:\n  - [nested]\n  - ok"},
		}},
		{"scalar subsystem, null milestone", "subsystem: cli # typo\nmilestone:\n", []model.FieldError{
			{Field: "subsystem", Source: "subsystem: cli # typo", Message: "subsystem: expected a list of strings, as the project declares it"}, {Field: "milestone", Source: "milestone:", Message: "milestone: null value"},
		}},
		{"duplicated source", "source: a\nsource: b\n", []model.FieldError{
			{Field: "source", Source: "source: a\nsource: b", Message: "duplicate key: source"},
		}},
	} {
		t.Run(tt.name, func(t *testing.T) {
			item, _ := ParseItem([]byte(head+tt.front+"---\n"), "a", slots)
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
			if len(tt.want) == 0 && !slices.Equal(item.Slots["milestone"], []string{"v0.1.x"}) {
				t.Errorf("slots = %q", item.Slots)
			}
		})
	}

	line := "{title: A, state: inbox, created: 2026-12-02, subsystem: ui, milestone: v0.1.x}"
	item, _ := ParseItem([]byte("---\n"+line+"\n---\n"), "a", slots)
	if item.Document != nil || item.Slots["milestone"][0] != "v0.1.x" || len(item.FieldErrors) != 1 ||
		item.FieldErrors[0] != (model.FieldError{Field: "subsystem", Source: line, Message: "subsystem: expected a list of strings, as the project declares it"}) {
		t.Errorf("flow mapping: document = %+v, fields = %+v", item.Document, item.FieldErrors)
	}
}

func TestMetadata(t *testing.T) {
	declared := func(values ...string) model.Suggestion {
		return model.Suggestion{Declared: true, Values: append([]string{}, values...)}
	}
	for _, tt := range []struct {
		name, raw string
		want      Metadata
	}{
		{"empty file", "", Metadata{Inherit: true}},
		{"slots in file order", "slots:\n  subsystem:\n    many: [ui, cli]\n  milestone: {one: [v0.2, v0.1.x]}\n  area:\n    one: []\ntags: [spike, documentation]\n", Metadata{
			Inherit: true, Vocabulary: model.Vocabulary{Tags: declared("spike", "documentation"), Slots: []model.Slot{
				{Name: "subsystem", Many: true, Values: []string{"ui", "cli"}},
				{Name: "milestone", Values: []string{"v0.2", "v0.1.x"}},
				{Name: "area", Values: []string{}},
			}},
		}},
		{"opting out, with an empty list", "inherit: false\ntags: []\nx-note: ignored\n", Metadata{Vocabulary: model.Vocabulary{Tags: declared()}}},
		{"quoted marker and commented marker", "# ---\ntags: [\"---\"] # ---\n", Metadata{Inherit: true, Vocabulary: model.Vocabulary{Tags: declared("---")}}},
		{"final end marker", "tags: [spike]\n...\n# trailing comment\n\n", Metadata{Inherit: true, Vocabulary: model.Vocabulary{Tags: declared("spike")}}},
	} {
		t.Run(tt.name, func(t *testing.T) {
			got, err := ParseMetadata([]byte(tt.raw))
			if err != nil || !reflect.DeepEqual(got, tt.want) {
				t.Errorf("metadata = %+v, %v, want %+v", got, err, tt.want)
			}
		})
	}
	for _, tt := range []struct{ name, raw, want string }{
		{"leading start marker", "---\ntags: [spike]\n", "line 1: document-start marker (---)"},
		{"start marker between keys", "tags: [spike]\n---\nslots: {}\n", "line 2: document-start marker (---)"},
		{"key after the end marker", "tags: [spike]\n...\nslots: {}\n", "line 3: slots is outside the mapping"},
		{"anchor", "tags: &t [spike]\nslots: {area: {one: *t}}\n", "&t"},
		{"scalar list", "tags: spike\n", "tags"},
		{"not a mapping", "- spike\n", "not a mapping"},
		{"a word for inherit", "inherit: sometimes\n", "inherit"},
		{"slots as a list", "slots: [area]\n", "slots"},
		{"a slot declared twice", "slots:\n  subsystem:\n    many: [ui]\n  subsystem:\n    one: [ui]\n", "subsystem is declared twice"},
		{"a shape written twice", "slots:\n  subsystem:\n    one: [ui]\n    one: [cli]\n", "subsystem: write exactly one of one: and many:"},
		{"both shapes", "slots:\n  subsystem: {one: [ui], many: [ui]}\n", "exactly one"},
		{"neither shape", "slots:\n  subsystem: {}\n", "exactly one"},
		{"no declaration", "slots:\n  subsystem:\n", "subsystem"},
		{"no list", "slots:\n  subsystem:\n    many:\n", `"subsystem"`},
		{"one suggestion as a string", "slots:\n  subsystem:\n    one: ui\n", "subsystem"},
		{"a capital", "slots: {Area: {one: []}}\n", `"Area" cannot name a slot`},
		{"a hyphen", "slots: {sub-area: {one: []}}\n", `"sub-area" cannot name a slot`},
		{"a word YAML reads as a value", "slots: {\"true\": {one: []}}\n", "true is a value to YAML"},
	} {
		t.Run(tt.name, func(t *testing.T) {
			got, err := ParseMetadata([]byte(tt.raw))
			if err == nil || !strings.Contains(err.Error(), tt.want) || got.Tags.Declared || got.Slots != nil {
				t.Errorf("metadata = %+v, err = %v, want %q", got, err, tt.want)
			}
		})
	}
	for _, name := range strings.Fields("title state created since tags needs log includes requires blocked_on tag has no is design plan flags ready progress curation") {
		if _, err := ParseMetadata([]byte("slots:\n  \"" + name + "\": {one: []}\n")); err == nil || !strings.Contains(err.Error(), name+" is one of Ranger's own names") {
			t.Errorf("a slot named %s = %v", name, err)
		}
	}
}

// what ranger metadata prints reads back as the vocabulary it printed.
func TestFormatMetadataReadsBack(t *testing.T) {
	want := model.Vocabulary{
		Tags: model.Suggestion{Declared: true, Values: []string{"spike", "a, b", "C: #1", "]", "yes", ""}},
		Slots: []model.Slot{
			{Name: "subsystem", Many: true, Values: []string{"ui"}}, {Name: "kind", Values: []string{}}, {Name: "milestone", Values: []string{"v0.1.x"}},
		},
	}
	text := FormatMetadata(want)
	got, err := ParseMetadata([]byte(text))
	if err != nil || !reflect.DeepEqual(got.Vocabulary, want) {
		t.Errorf("%s\nreads as %+v, %v", text, got.Vocabulary, err)
	}
	if text := FormatMetadata(model.Vocabulary{}); text != "" {
		t.Errorf("an empty vocabulary = %q", text)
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
